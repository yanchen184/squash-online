using System;
using System.Collections.Generic;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    /// <summary>Port of src/sim/match.ts (match mode).</summary>
    public static class Match
    {
        static Ball RestBall(double heat = 0) => new Ball
        {
            p = new Vec3(CENTER_X, BALL_RADIUS, 3),
            v = new Vec3(0, 0, 0),
            heat = heat,
        };

        public static MatchState Create(int bestOf, uint seed, int firstServer = 0, PlayStyle style0 = PlayStyle.Allround, PlayStyle style1 = PlayStyle.Allround)
        {
            var s = new MatchState
            {
                mode = Mode.Match,
                phase = Phase.Serve,
                rng = seed,
                ball = RestBall(),
                players = new[] { PlayerSim.Idle(CENTER_X, 6.2, true, style0), PlayerSim.Idle(CENTER_X, -3, true, style1) },
                score = Scoring.NewScore(bestOf, firstServer),
                judgedShot = -1,
            };
            SetupServe(s);
            return s;
        }

        static void SetupServe(MatchState s, bool newGame = false)
        {
            int server = s.score.server;
            var spot = Court.BoxCenter(s.score.box);
            var recv = Court.ReceiverSpot(s.score.box);
            var sp = s.players[server];
            s.players[server] = CarryOver(PlayerSim.Idle(spot.x, spot.z, true, sp.style), sp, newGame);
            int r = Court.Other(server);
            var rp = s.players[r];
            s.players[r] = CarryOver(PlayerSim.Idle(recv.x, recv.z, true, rp.style), rp, newGame);
            var ball = RestBall(newGame ? 0 : s.ball.heat);
            ball.p = TossPoint(s);
            s.ball = ball;
            s.phase = Phase.Serve;
            s.phaseT = 0;
            s.shotsThisRally = 0;
            s.judgedShot = -1;
        }

        static Player CarryOver(Player fresh, Player prev, bool newGame)
        {
            fresh.prevBits = prev.prevBits;
            fresh.stamina = newGame ? Math.Min(Stamina.MaxOf(prev.style), prev.stamina + STAMINA_GAME_REGEN) : prev.stamina;
            fresh.momentum = prev.momentum;
            return fresh;
        }

        public static Vec3 TossPoint(MatchState s)
        {
            var p = s.players[s.score.server];
            double towardCentre = p.x > CENTER_X ? -0.45 : 0.45;
            return new Vec3(p.x + towardCentre, 1.05, p.z - 0.25);
        }

        static double Random(MatchState s) => Rng.Next(ref s.rng);

        static void MovePlayers(MatchState s, int[] inputs)
        {
            bool rally = s.phase == Phase.Rally;
            for (int side = 0; side < 2; side++)
            {
                var pl = s.players[side];
                if (!pl.active) continue;
                bool locked = s.phase == Phase.Serve && s.score.server == side;
                var opp = s.players[Court.Other(side)];
                bool myTurn = !rally || s.ball.lastHitter != side;
                bool wantsAuto = (inputs[side] & In.AUTO) != 0 && !pl.autoOff && pl.autoWait <= 1;
                var ctx = new MoveContext
                {
                    myTurn = myTurn,
                    hasOpp = opp.active,
                    opp = new Spot(opp.x, opp.z),
                    rally = rally,
                    auto = wantsAuto ? AutoChase.Target(s, side) : null,
                };
                bool cleared = PlayerSim.Move(pl, inputs[side], locked, s.ball.p, ctx);
                if (cleared) s.events.Add(new SimEvent { type = EventType.Clear, side = side });
                if (!rally) pl.stamina = Math.Min(Stamina.MaxOf(pl.style), pl.stamina + Stamina.RestGain(pl.style, pl.stamina));
            }
            if (PlayerSim.Separate(s.players[0], s.players[1]) == Collide.Hard)
                s.events.Add(new SimEvent { type = EventType.Collide, hard = true });
        }

        static void RearmAuto(MatchState s)
        {
            foreach (var pl in s.players)
            {
                pl.autoOff = false;
                pl.autoWait = AutoChase.REACT_TICKS;
            }
        }

        static void AddMomentum(Player pl, double n) => pl.momentum = Math.Max(0, Math.Min(MOMENTUM_MAX, pl.momentum + n));

        static void EndRally(MatchState s, int winner, RallyEndReason reason)
        {
            s.lastRally = new RallyResult { winner = winner, reason = reason, shots = s.shotsThisRally };
            if (s.shotsThisRally >= LONG_RALLY_WIN) AddMomentum(s.players[winner], MOMENTUM_RALLY_WIN);
            s.events.Add(new SimEvent { type = EventType.RallyEnd, winner = winner, reason = reason });
            var o = Scoring.AwardPoint(s.score, winner);
            s.score = o.score;
            s.phaseT = 0;
            if (o.matchWinner != -1)
            {
                s.events.Add(new SimEvent { type = EventType.Game, winner = o.matchWinner });
                s.events.Add(new SimEvent { type = EventType.Match, winner = o.matchWinner });
                s.phase = Phase.MatchOver;
            }
            else if (o.gameWinner != -1)
            {
                s.events.Add(new SimEvent { type = EventType.Game, winner = o.gameWinner });
                s.phase = Phase.GameOver;
            }
            else s.phase = Phase.Point;
        }

        static void ApplyDecision(MatchState s, int[] inputs)
        {
            var d = Interference.Judge(s, inputs[0], inputs[1]);
            if (d == null) return;
            s.judgedShot = s.shotsThisRally;
            s.decision = d;
            s.events.Add(new SimEvent { type = EventType.Decision, call = d.call, striker = d.striker, decisionReason = d.reason });
            if (d.call == Call.Stroke) EndRally(s, d.striker, RallyEndReason.Stroke);
            else if (d.call == Call.Let)
            {
                s.lastRally = null;
                s.lets += 1;
                s.phase = Phase.Point;
                s.phaseT = 0;
            }
        }

        static void FaultBy(MatchState s, int side, RallyEndReason reason)
        {
            int loser = side == -1 ? 0 : side;
            EndRally(s, Court.Other(loser), reason);
        }

        static void LineOut(MatchState s, Wall wall, Vec3 at)
        {
            int side = s.ball.lastHitter == -1 ? 0 : s.ball.lastHitter;
            s.events.Add(new SimEvent { type = EventType.Out, wall = wall, side = side, x = at.x, y = at.y, z = at.z });
            FaultBy(s, s.ball.lastHitter, RallyEndReason.Out);
        }

        [ThreadStatic] static List<Contact> contactsScratch;

        static void ApplyContacts(MatchState s)
        {
            var ball = s.ball;
            if (contactsScratch == null) contactsScratch = new List<Contact>(4);
            var contacts = contactsScratch;
            contacts.Clear();
            Physics.IntegrateBall(ref ball.p, ref ball.v, ref ball.spin, ball.heat, contacts);
            foreach (var c in contacts)
            {
                if (s.phase != Phase.Rally) return;
                switch (c.kind)
                {
                    case Wall.Front:
                    {
                        s.events.Add(new SimEvent { type = EventType.Wall, wall = Wall.Front, speed = c.speed });
                        if (!ball.needFront) break;
                        var call = Court.WallCall(Wall.Front, c.y);
                        if (call == LineCall.Tin)
                        {
                            s.events.Add(new SimEvent { type = EventType.Tin, x = c.x, y = c.y });
                            FaultBy(s, ball.lastHitter, RallyEndReason.Tin);
                        }
                        else if (call == LineCall.Out) LineOut(s, Wall.Front, new Vec3(c.x, c.y, 0));
                        else if (ball.serve && (!Court.AboveServiceLine(c.y) || ball.sideBeforeFront)) FaultBy(s, ball.lastHitter, RallyEndReason.ServeFault);
                        else
                        {
                            ball.needFront = false;
                            ball.floorBounces = 0;
                        }
                        break;
                    }
                    case Wall.Left:
                    case Wall.Right:
                        s.events.Add(new SimEvent { type = EventType.Wall, wall = c.kind, speed = c.speed });
                        if (Court.WallCall(c.kind, c.y, c.z) == LineCall.Out) LineOut(s, c.kind, new Vec3(c.kind == Wall.Left ? 0 : COURT_W, c.y, c.z));
                        else if (ball.needFront) ball.sideBeforeFront = true;
                        break;
                    case Wall.Back:
                        s.events.Add(new SimEvent { type = EventType.Wall, wall = Wall.Back, speed = c.speed });
                        if (Court.WallCall(Wall.Back, c.y) == LineCall.Out) LineOut(s, Wall.Back, new Vec3(c.x, c.y, COURT_L));
                        break;
                    case Wall.Ceiling:
                        LineOut(s, Wall.Ceiling, ball.p);
                        break;
                    case Wall.Floor:
                        s.events.Add(new SimEvent { type = EventType.Floor, x = c.x, z = c.z, speed = c.speed });
                        if (ball.needFront)
                        {
                            FaultBy(s, ball.lastHitter, RallyEndReason.NotFront);
                            break;
                        }
                        ball.floorBounces += 1;
                        if (ball.serve && ball.floorBounces == 1 && !Court.InServeQuarter(s.score.box, c.x, c.z))
                            FaultBy(s, ball.lastHitter, RallyEndReason.ServeFault);
                        else if (ball.floorBounces >= 2)
                            EndRally(s, ball.lastHitter == -1 ? 1 : ball.lastHitter, RallyEndReason.Double);
                        break;
                }
            }
            if (s.phase == Phase.Rally && ball.p.y <= BALL_RADIUS + 1e-6 && ball.v.y == 0)
            {
                if (ball.needFront) FaultBy(s, ball.lastHitter, RallyEndReason.NotFront);
                else EndRally(s, ball.lastHitter == -1 ? 1 : ball.lastHitter, RallyEndReason.Double);
            }
        }

        public static bool InReach(Player pl, Ball ball)
        {
            double dx = ball.p.x - pl.x, dz = ball.p.z - pl.z;
            return dx * dx + dz * dz <= REACH * REACH && ball.p.y >= REACH_MIN_Y && ball.p.y <= REACH_MAX_Y;
        }

        public static double SwingOffset(int swingT)
        {
            double o = swingT < SWING_SWEET
                ? (swingT - SWING_SWEET) / (SWING_SWEET - SWING_ACTIVE_FROM)
                : (swingT - SWING_SWEET) / (SWING_ACTIVE_TO - SWING_SWEET);
            return Math.Max(-1, Math.Min(1, o));
        }

        public static bool CanHit(MatchState s, int side)
        {
            var ball = s.ball;
            if (s.phase != Phase.Rally || ball.needFront) return false;
            return ball.lastHitter != side;
        }

        public static double TimingWindow(ShotType type, Vec3 ball, double stamina) =>
            Shots.PerfectWindow(type) * Shots.PlacementFactor(ball) * Stamina.Window(stamina);

        static Quality Stretched(Quality q, Player pl)
        {
            if (pl.reach == Reach.Dive) return Quality.Loose;
            var o = q;
            if (pl.reach == Reach.Lunge) o = Shots.Loosen(o);
            if (pl.stamina < STAMINA_SPENT) o = Shots.Loosen(o);
            return o;
        }

        static void TryHits(MatchState s, int[] inputs)
        {
            for (int side = 0; side < 2; side++)
            {
                var pl = s.players[side];
                if (!pl.active || pl.swingT < SWING_ACTIVE_FROM || pl.swingT > SWING_ACTIVE_TO || pl.swingHit) continue;
                if (!CanHit(s, side)) continue;
                int bits = inputs[side];
                var reachN = PlayerSim.AllowedReach(pl, s.ball.p, bits);
                if (!reachN.HasValue) continue;
                var reach = reachN.Value;
                double speed = PlayerSim.SpeedOf(pl);
                var contact = s.ball.p;
                var shot = Shots.ShotTypeFor(pl.key, bits, contact, pl.z);
                double distance = Court.Hypot(contact.x - pl.x, contact.z - pl.z);
                PlayerSim.CommitReach(pl, contact, reach);
                double offset = SwingOffset(pl.swingT);
                double window = TimingWindow(shot, contact, pl.stamina);
                var quality = Stretched(Shots.QualityOf(offset, window), pl);
                bool volley = s.ball.floorBounces == 0;
                bool overhead = contact.y >= Shots.OVERHEAD_Y;
                var variant = pl.variantHeld ? Shots.VariantFor(shot, overhead) : Variant.None;
                bool denied = false;
                if (variant != Variant.None && pl.momentum < Shots.VariantCost(variant))
                {
                    variant = Variant.None;
                    denied = true;
                }
                if (variant != Variant.None) AddMomentum(pl, -Shots.VariantCost(variant));
                pl.stamina = Math.Max(0, pl.stamina - Stamina.ShotCost(pl.style, Stamina.WeightOf(shot, overhead, variant)));
                AddMomentum(pl, quality == Quality.Perfect ? MOMENTUM_PERFECT : quality == Quality.Good ? MOMENTUM_GOOD : 0);
                if (s.shotsThisRally >= LONG_RALLY_FROM) AddMomentum(pl, MOMENTUM_RALLY);
                double heat = Math.Min(1, s.ball.heat + HEAT_PER_HIT);
                double spread = Accuracy.SpreadRadius(pl.style, pl.stamina, offset, distance, reach, Accuracy.WobbleOf(bits), speed);
                double u1 = Random(s), u2 = Random(s);
                var point = Accuracy.ScatterIn(spread, u1, u2);
                var scatter = shot == ShotType.Boast || shot == ShotType.Rboast ? new Scatter(0, point.dz) : point;
                var launch = Shots.PlanShot(new ShotPlan { type = shot, offset = offset, quality = quality, bits = bits, variant = variant, scatter = scatter }, contact, heat);
                pl.swingHit = true;
                var ball = s.ball.Clone();
                ball.v = launch.v;
                ball.spin = launch.spin;
                ball.heat = heat;
                ball.lastHitter = side;
                ball.needFront = true;
                ball.floorBounces = 0;
                ball.serve = false;
                ball.sideBeforeFront = false;
                ball.shot = shot;
                ball.variant = variant;
                ball.loose = quality == Quality.Loose;
                ball.serveKind = ServeKind.None;
                ball.strike = new Strike { contact = contact, offset = offset, quality = quality, bits = bits, spread = spread, scatter = scatter };
                s.ball = ball;
                s.shotsThisRally += 1;
                RearmAuto(s);
                PlayerSim.SplitStep(s.players[Court.Other(side)]);
                s.events.Add(new SimEvent
                {
                    type = EventType.Hit, side = side, shot = shot, offset = offset, reach = reach, quality = quality, window = window,
                    variant = variant, denied = denied, volley = volley, overhead = overhead, spread = spread, scatter = scatter,
                });
                return;
            }
        }

        static void DoServe(MatchState s, int bits)
        {
            int server = s.score.server;
            var pl = s.players[server];
            if (pl.swingT < 0) pl.swingT = 0;
            pl.swingHit = true;
            pl.serving = true;
            pl.reach = Reach.Normal;
            var from = TossPoint(s);
            pl.fore = PlayerSim.BallOnForehand(pl, from);
            double heat = Math.Min(1, s.ball.heat + HEAT_PER_HIT);
            var kind = pl.swingT == 0 ? Shots.ServeKindFor(pl.key) : ServeKind.Lob;
            var launch = Shots.PlanServe(s.score.box, from, kind, heat, bits);
            var ball = RestBall(heat);
            ball.p = from;
            ball.v = launch.v;
            ball.spin = launch.spin;
            ball.lastHitter = server;
            ball.needFront = true;
            ball.serve = true;
            ball.shot = ShotType.Serve;
            ball.serveKind = kind;
            s.ball = ball;
            s.shotsThisRally = 1;
            s.phase = Phase.Rally;
            s.phaseT = 0;
            RearmAuto(s);
            PlayerSim.SplitStep(s.players[Court.Other(server)]);
            s.events.Add(new SimEvent
            {
                type = EventType.Hit, side = server, shot = ShotType.Serve, offset = 0, reach = Reach.Normal, quality = Quality.Good, window = 1,
                variant = Variant.None, serveKind = kind,
            });
        }

        /// <summary>Advances the match by one tick. Returns a new state; `state` is left untouched.</summary>
        public static MatchState Step(MatchState state, int in0, int in1)
        {
            var s = state.Clone();
            var inputs = new[] { in0, in1 };
            s.tick += 1;
            s.phaseT += 1;
            s.events = new List<SimEvent>();
            MovePlayers(s, inputs);
            switch (s.phase)
            {
                case Phase.Serve:
                {
                    int server = s.score.server;
                    var pl = s.players[server];
                    s.ball.p = TossPoint(s);
                    if (pl.swingT == 0 || s.phaseT >= SERVE_TIMEOUT_TICKS) DoServe(s, inputs[server]);
                    break;
                }
                case Phase.Rally:
                    ApplyContacts(s);
                    if (s.phase == Phase.Rally) ApplyDecision(s, inputs);
                    if (s.phase == Phase.Rally) TryHits(s, inputs);
                    break;
                case Phase.Point:
                    if (s.phaseT >= POINT_PAUSE_TICKS) SetupServe(s);
                    break;
                case Phase.GameOver:
                    if (s.phaseT >= GAME_PAUSE_TICKS) SetupServe(s, true);
                    break;
            }
            Anim.Update(s);
            return s;
        }

        public static bool IsOver(MatchState s) => s.phase == Phase.MatchOver;
    }
}
