using System;
using System.Collections.Generic;
using WallRally.Sim;

namespace WallRally.Control
{
    public sealed class AimPreview
    {
        public double x, z, radius;
        public bool hasWall;
        public double wallX, wallY;
        public List<Vec3> arc = new List<Vec3>();
    }

    /// <summary>Port of src/game/aim.ts (landing prediction, reach bits); the tin-cell overlay is not ported.</summary>
    public static class Aim
    {
        public const double SERVE_RADIUS = 0.2;
        const int ARC_EVERY = 3, PREVIEW_TICKS = 90;
        [ThreadStatic] static List<Contact> scratch;
        static List<Contact> Scratch => scratch ?? (scratch = new List<Contact>());

        public static Spot? LandingOf(Vec3 from, Vec3 v, Spin spin, double heat)
        {
            var p = from; bool front = false; var list = Scratch;
            for (int i = 0; i < 400; i++)
            {
                list.Clear();
                Physics.IntegrateBall(ref p, ref v, ref spin, heat, list);
                foreach (var c in list)
                {
                    if (c.kind == Wall.Front) front = true;
                    else if (c.kind == Wall.Floor) return front ? new Spot(c.x, c.z) : (Spot?)null;
                }
            }
            return null;
        }

        static bool WallPoint(Contact c, out Vec3 at)
        {
            switch (c.kind)
            {
                case Wall.Front: at = new Vec3(c.x, c.y, 0); return true;
                case Wall.Back: at = new Vec3(c.x, c.y, C.COURT_L); return true;
                case Wall.Left: at = new Vec3(0, c.y, c.z); return true;
                case Wall.Right: at = new Vec3(C.COURT_W, c.y, c.z); return true;
                default: at = default; return false;
            }
        }

        public static AimPreview FlightOf(Vec3 from, Vec3 v, Spin spin, double heat, int bounces = 1)
        {
            var p = from; var list = Scratch;
            var outp = new AimPreview();
            outp.arc.Add(from);
            bool landed = false;
            for (int i = 0; i < 400; i++)
            {
                list.Clear();
                Physics.IntegrateBall(ref p, ref v, ref spin, heat, list);
                foreach (var c in list)
                {
                    if (WallPoint(c, out var bend)) outp.arc.Add(bend);
                    if (c.kind == Wall.Front) { if (!outp.hasWall) { outp.hasWall = true; outp.wallX = c.x; outp.wallY = c.y; } }
                    else if (c.kind == Wall.Floor)
                    {
                        if (!outp.hasWall) return null;
                        outp.arc.Add(new Vec3(c.x, 0, c.z));
                        if (!landed) { landed = true; outp.x = c.x; outp.z = c.z; }
                        bounces -= 1;
                        if (bounces <= 0) return outp;
                    }
                }
                if (i % ARC_EVERY == 0) outp.arc.Add(p);
            }
            return landed ? outp : null;
        }

        /// <summary>The circle of the shot in flight: centred on the aimed landing, radius = the strike spread.</summary>
        public static AimPreview StrikePreview(Ball ball)
        {
            var st = ball.strike;
            if (st == null || ball.shot == null || ball.shot == ShotType.Serve)
            {
                var f = FlightOf(ball.p, ball.v, ball.spin, ball.heat, 2);
                if (f != null) f.radius = SERVE_RADIUS;
                return f;
            }
            var sent = Shots.PlanShot(new ShotPlan { type = ball.shot.Value, offset = st.offset, quality = st.quality, bits = st.bits, variant = ball.variant, scatter = st.scatter }, st.contact, ball.heat);
            var real = FlightOf(st.contact, sent.v, sent.spin, ball.heat, 2);
            if (real == null) return null;
            var aimed = Shots.PlanShot(new ShotPlan { type = ball.shot.Value, offset = st.offset, quality = st.quality, bits = st.bits, variant = ball.variant }, st.contact, ball.heat);
            var centre = LandingOf(st.contact, aimed.v, aimed.spin, ball.heat);
            if (centre != null) { real.x = centre.Value.x; real.z = centre.Value.z; }
            real.radius = st.spread;
            return real;
        }

        /// <summary>Runs the sim forward with the pull pressed to find where it would land and how wide the circle is.</summary>
        public static AimPreview PredictLanding(MatchState s, int me, PullShot shot, int bufferTicks, Spot? heading)
        {
            if (s.phase != Phase.Rally) return null;
            var press = Press.New(In.KeyBit(shot.key), shot.bits, bufferTicks);
            var st = s;
            for (int i = 0; i < PREVIEW_TICKS && press != null; i++)
            {
                var tick = Press.Tick(st, me, press, heading);
                press = tick.press;
                st = me == 0 ? Match.Step(st, tick.bits, 0) : Match.Step(st, 0, tick.bits);
                foreach (var e in st.events)
                {
                    if (e.type == EventType.Hit && e.side == me)
                    {
                        var b = st.ball;
                        var aimed = Shots.PlanShot(new ShotPlan { type = e.shot, offset = e.offset, quality = e.quality, bits = tick.bits, variant = e.variant }, b.p, b.heat);
                        var f = FlightOf(b.p, aimed.v, aimed.spin, b.heat);
                        if (f != null) f.radius = e.spread;
                        return f;
                    }
                    if (e.type == EventType.RallyEnd) return null;
                }
            }
            return null;
        }

        public static int TicksToContact(MatchState s, int me, int maxTicks = 60)
        {
            var view = Ai.ViewFor(s, me);
            var pl = s.players[me];
            int normal = Ai.TicksUntilReach(view, pl.x, pl.z, maxTicks, Ai.NormalZone);
            int lunge = Ai.TicksUntilReach(view, pl.x, pl.z, maxTicks, Ai.LungeZone);
            if (normal < 0) return lunge;
            if (lunge < 0) return normal;
            return Math.Min(normal, lunge);
        }

        public static int ReachBits(MatchState s, int me)
        {
            var view = Ai.ViewFor(s, me);
            var pl = s.players[me];
            int left = (int)Math.Max(0, C.SWING_ACTIVE_TO - pl.swingT);
            if (Ai.TicksUntilReach(view, pl.x, pl.z, left, Ai.NormalZone) >= 0) return 0;
            if (Ai.TicksUntilReach(view, pl.x, pl.z, left, Ai.LungeZone) >= 0) return In.LUNGE;
            return In.LUNGE | In.DIVE;
        }
    }
}
