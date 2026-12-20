using System;
using System.Collections.Generic;
using WallRally.Control;
using WallRally.Sim;

/// <summary>Port of playHuman in scripts/feel/simhuman.ts, limited to return rate, misses and rally length.</summary>
sealed class HumanModel
{
    public double reactLo, reactHi, angleErr, speedJitter, lengthJitter, timingErr, tapErr, wobbleLo, wobbleHi;
    public static readonly HumanModel Novice = new HumanModel { reactLo = 12, reactHi = 21, angleErr = 15, speedJitter = 0.2, lengthJitter = 0.2, timingErr = 9, tapErr = 0.3, wobbleLo = 0, wobbleHi = 2 };
    public static readonly HumanModel Expert = new HumanModel { reactLo = 9, reactHi = 9, angleErr = 7.5, speedJitter = 0.1, lengthJitter = 0.1, timingErr = 4.5, tapErr = 0.15, wobbleLo = 0, wobbleHi = 1 };
}

sealed class HumanResult
{
    public int points, won, shots, legalReturns, turnLosses;
    public readonly Dictionary<string, int> misses = new Dictionary<string, int>();
    public double ReturnRate => legalReturns / (double)Math.Max(1, legalReturns + turnLosses);
}

static class HumanSim
{
    const double RADIUS = 120;
    static readonly (string key, double w)[] Mix = { ("drive", 0.4), ("lob", 0.15), ("drop", 0.15), ("kill", 0.1), ("boast", 0.1), ("rboast", 0.1) };
    static readonly Dictionary<string, (double length, double power)> Shape = new Dictionary<string, (double, double)>
    {
        ["drive"] = (0.58, 0.57), ["lob"] = (0.92, 0.5), ["drop"] = (0.2, 0.08), ["kill"] = (0.92, 0.88),
        ["boast"] = (0.58, 0.57), ["rboast"] = (0.58, 0.57), ["backwall"] = (0.58, 0.57),
    };

    static Pull PullOf(double angleDeg, double lengthPx, double speedR, int wobble = 0)
    {
        double a = angleDeg * Math.PI / 180;
        return new Pull(Math.Sin(a) * lengthPx, -Math.Cos(a) * lengthPx, speedR * RADIUS, wobble);
    }

    static double PxForLength(double length, PullTune t)
    {
        double lo = 0, hi = RADIUS;
        for (int i = 0; i < 30; i++)
        {
            double mid = (lo + hi) / 2;
            if (t.LengthCurve(mid, RADIUS) < length) lo = mid; else hi = mid;
        }
        return hi;
    }

    static string PickIntent(RngBox rng, double ballZ)
    {
        double total = 0;
        foreach (var m in Mix) total += m.w;
        double r = rng.Next() * total;
        foreach (var m in Mix)
        {
            if (r < m.w) return m.key == "backwall" && ballZ < C.SHORT_LINE ? "boast" : m.key;
            r -= m.w;
        }
        return Mix[Mix.Length - 1].key;
    }

    static double IntentAngle(string key, double ballX, RngBox rng)
    {
        double far = ballX < C.CENTER_X ? 1 : -1;
        switch (key)
        {
            case "backwall": return rng.Next() < 0.5 ? 180 : far * 150;
            case "boast": return -far * 80;
            case "rboast": return far * 80;
            case "drive":
            case "lob": return rng.Next() < 0.5 ? 0 : far * 35;
            default: return 0;
        }
    }

    static Pull IntendedPull(string key, double ballX, HumanModel m, RngBox rng, PullTune t)
    {
        var shape = Shape[key];
        double angle = IntentAngle(key, ballX, rng) + rng.Range(-m.angleErr, m.angleErr);
        double px = PxForLength(shape.length, PullTune.Default) * (1 + rng.Range(-m.lengthJitter, m.lengthJitter));
        double speed = PullTune.Default.SpeedForPower(shape.power) * (1 + rng.Range(-m.speedJitter, m.speedJitter));
        int wobble = (int)Math.Floor(rng.Range(m.wobbleLo, m.wobbleHi + 1 - 1e-9));
        return PullOf(angle, Math.Min(RADIUS * 1.2, px), Math.Max(0, speed), wobble);
    }

    static bool InRescueReach(MatchState s, int me)
    {
        var pl = s.players[me]; var b = s.ball.p;
        double d = Math.Sqrt((b.x - pl.x) * (b.x - pl.x) + (b.z - pl.z) * (b.z - pl.z));
        return (d <= C.LUNGE_REACH && b.y >= C.REACH_MIN_Y && b.y <= C.LUNGE_MAX_Y) || (d <= C.DIVE_REACH && b.y <= C.DIVE_MAX_Y);
    }

    sealed class Turn { public int shot, reactAt, nextTap, releaseErr, swungAt = -1, reachFrom = -1, reachTo = -1; public bool released; }

    static void Miss(HumanResult r, string k) => r.misses[k] = (r.misses.TryGetValue(k, out var n) ? n : 0) + 1;

    public static HumanResult Play(int points, Difficulty opponent, HumanModel model, uint seed, PullTune tune, double snap)
    {
        const int me = 0;
        var s = Match.Create(3, seed);
        var ai = Ai.Create(seed * 17 + 5, Ai.ProfileOf(opponent));
        var rng = new RngBox(seed * 101 + 3);
        var controls = new SimpleControls(me, tune) { radiusPx = RADIUS, snap = snap };
        var r = new HumanResult();
        Turn turn = null;
        int recoverShot = -1, recoverAt = -1;
        bool hasRecover = false;
        int serveAt = -1; bool serveReleased = false;
        int tick = 0, guard = 0;
        bool flight = false, flightFront = false;

        void Legal() { r.legalReturns += 1; }

        while (r.points < points && guard++ < points * 4000)
        {
            tick += 1;
            var pl = s.players[me];
            if (s.phase == Phase.Serve && s.score.server == me)
            {
                if (serveAt < 0) serveAt = tick + (int)JsMath.Round(rng.Range(30, 70));
                if (tick == serveAt && !serveReleased)
                {
                    var p = PullOf(rng.Range(-model.angleErr, model.angleErr), rng.Range(0.5, 1) * RADIUS, rng.Range(3, 7));
                    controls.Release(s, p);
                    serveReleased = true;
                }
            }
            else if (s.phase == Phase.Rally && s.ball.lastHitter != me)
            {
                if (turn == null || turn.shot != s.shotsThisRally)
                {
                    int reactAt = tick + (int)JsMath.Round(rng.Range(model.reactLo, model.reactHi));
                    turn = new Turn { shot = s.shotsThisRally, reactAt = reactAt, nextTap = reactAt, releaseErr = (int)JsMath.Round(rng.Range(-model.timingErr, model.timingErr)) };
                }
                if (InRescueReach(s, me)) { if (turn.reachFrom < 0) turn.reachFrom = tick; turn.reachTo = tick; }
                if (tick >= turn.reactAt)
                {
                    var target = Ai.PredictIntercept(Ai.ViewFor(s, me), pl.x, pl.z);
                    if (target != null && tick >= turn.nextTap)
                    {
                        var tb = target.Value.ball;
                        double side = tb.x < C.CENTER_X ? 0.5 : -0.5;
                        double x = tb.x + side + rng.Range(-model.tapErr, model.tapErr);
                        double z = tb.z + 0.3 + rng.Range(-model.tapErr, model.tapErr);
                        controls.MoveTo(new Spot(x, z));
                        turn.nextTap = tick + 24;
                    }
                    int contact = Aim.TicksToContact(s, me);
                    int arriving = contact >= 0 ? contact : target?.k ?? -1;
                    if (arriving >= 0 && !turn.released && arriving - C.SWING_SWEET <= turn.releaseErr)
                    {
                        string intent = PickIntent(rng, s.ball.p.z);
                        controls.Release(s, IntendedPull(intent, s.ball.p.x, model, rng, tune));
                        turn.released = true;
                    }
                }
            }
            else if (s.phase == Phase.Rally && s.ball.lastHitter == me)
            {
                if (!hasRecover || recoverShot != s.shotsThisRally)
                {
                    hasRecover = true; recoverShot = s.shotsThisRally;
                    recoverAt = tick + (int)JsMath.Round(rng.Range(model.reactLo, model.reactHi));
                }
                if (tick == recoverAt)
                {
                    double x = Court.T_X + rng.Range(-model.tapErr, model.tapErr);
                    double z = Court.T_Z + rng.Range(-model.tapErr, model.tapErr);
                    controls.MoveTo(new Spot(x, z));
                }
            }
            if (s.phase != Phase.Serve) { serveAt = -1; serveReleased = false; }

            int in0 = controls.Read(s);
            int in1 = Ai.Input(Ai.ViewFor(s, 1), 1, ai);
            var before = s;
            s = Match.Step(s, in0, in1);
            bool swingStarted = before.players[me].swingT < 0 && s.players[me].swingT >= 0;
            if (swingStarted && turn != null && before.phase == Phase.Rally) turn.swungAt = tick;

            foreach (var e in s.events)
            {
                if (e.type == EventType.Hit && e.side == me && e.serveKind == ServeKind.None) { flight = true; flightFront = false; }
                else if (e.type == EventType.Hit)
                {
                    if (flight && e.side != me) Legal();
                    flight = false;
                }
                if (flight && e.type == EventType.Wall && e.wall == Wall.Front) flightFront = true;
                if (flight && e.type == EventType.Floor && flightFront) { Legal(); flight = false; }
                if (e.type != EventType.RallyEnd) continue;
                r.points += 1;
                r.shots += s.lastRally?.shots ?? 0;
                bool myFlight = flight;
                flight = false;
                var t = turn; turn = null;
                if (e.winner == me) { if (myFlight) Legal(); r.won += 1; continue; }
                bool lastByMe = before.ball.lastHitter == me;
                if (e.reason == RallyEndReason.ServeFault) Miss(r, "serveFault");
                else if ((e.reason == RallyEndReason.Tin || e.reason == RallyEndReason.Out || e.reason == RallyEndReason.NotFront) && lastByMe)
                {
                    Miss(r, e.reason == RallyEndReason.Tin ? "tin" : "out");
                    if ((s.lastRally?.shots ?? 0) > 1) r.turnLosses += 1;
                }
                else if (e.reason == RallyEndReason.Double && t != null)
                {
                    r.turnLosses += 1;
                    Miss(r, t.reachFrom < 0 ? "unreached" : t.swungAt < 0 || t.swungAt > t.reachTo ? "late" : "early");
                }
                else Miss(r, "other");
            }
            if (s.phase == Phase.MatchOver) { uint keep = s.rng; s = Match.Create(3, keep); s.rng = keep; }
        }
        return r;
    }

    static readonly uint[] GapSeeds = { 11, 23, 37, 41, 53, 67 };

    public static void Run(int points)
    {
        var tune = PullTune.Default;
        foreach (var (name, model) in new[] { ("novice", HumanModel.Novice), ("expert", HumanModel.Expert) })
        {
            double sum = 0;
            foreach (var seed in GapSeeds)
            {
                var res = Play(points, Difficulty.Easy, model, seed, tune, tune.snapEasy);
                sum += res.ReturnRate;
                Console.WriteLine($"{name} seed {seed}: returnRate {res.ReturnRate:F6} points {res.points} won {res.won} avgShots {res.shots / (double)Math.Max(1, res.points):F4} legal {res.legalReturns} losses {res.turnLosses}");
            }
            Console.WriteLine($"{name} mean returnRate {sum / GapSeeds.Length:F6}");
        }
    }
}
