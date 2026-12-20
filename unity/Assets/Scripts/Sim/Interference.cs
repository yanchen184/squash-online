using System;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    /// <summary>Port of src/sim/interference.ts.</summary>
    public static class Interference
    {
        public static readonly double CONTACT_DIST = PLAYER_RADIUS * 2 + 0.1;
        public const double SWING_SPACE = 0.85;
        public const double CLEAR_SPEED = 1.2;
        public static readonly double LINE_DIST = PLAYER_RADIUS + 0.15;
        public const int REACH_SLACK = 10;

        static double Dist(double ax, double az, double bx, double bz) => Court.Hypot(ax - bx, az - bz);

        static Spot Unit(double dx, double dz)
        {
            double d = Court.Hypot(dx, dz);
            return d > 1e-6 ? new Spot { x = dx / d, z = dz / d } : new Spot();
        }

        static Spot InputDir(int bits)
        {
            int dx = ((bits & In.RIGHT) != 0 ? 1 : 0) - ((bits & In.LEFT) != 0 ? 1 : 0);
            int dz = ((bits & In.BACK) != 0 ? 1 : 0) - ((bits & In.FORWARD) != 0 ? 1 : 0);
            return Unit(dx, dz);
        }

        static (double d, double t) ToSegment(Spot p, Spot a, Spot b)
        {
            double abx = b.x - a.x, abz = b.z - a.z;
            double len2 = abx * abx + abz * abz;
            if (len2 == 0) len2 = 1;
            double t = ((p.x - a.x) * abx + (p.z - a.z) * abz) / len2;
            double c = Math.Max(0, Math.Min(1, t));
            return (Court.Hypot(p.x - (a.x + abx * c), p.z - (a.z + abz * c)), t);
        }

        public static bool OnShotLine(Spot opp, Spot contact)
        {
            var fronts = new[] { new Spot { x = contact.x, z = 0 }, new Spot { x = CENTER_X, z = 0 } };
            foreach (var front in fronts)
            {
                var r = ToSegment(opp, contact, front);
                if (r.t > 0.06 && r.t < 1 && r.d < LINE_DIST) return true;
            }
            return false;
        }

        static bool IsClearing(Player opp, Player striker)
        {
            var away = Unit(opp.x - striker.x, opp.z - striker.z);
            return opp.vx * away.x + opp.vz * away.z >= CLEAR_SPEED;
        }

        static DecisionReason? Trigger(Player striker, Player opp, int bits, Vec3 toward)
        {
            double d = Dist(striker.x, striker.z, opp.x, opp.z);
            if (striker.swingT == 0 && !striker.serving && d < SWING_SPACE) return DecisionReason.SwingSpace;
            if (d >= CONTACT_DIST) return null;
            var toOpp = Unit(opp.x - striker.x, opp.z - striker.z);
            var move = InputDir(bits);
            var toBall = Unit(toward.x - striker.x, toward.z - striker.z);
            bool pushing = move.x * toOpp.x + move.z * toOpp.z > 0.5;
            bool inTheWay = toBall.x * toOpp.x + toBall.z * toOpp.z > 0.3;
            return pushing && inTheWay ? DecisionReason.BlockedPath : (DecisionReason?)null;
        }

        static Decision Decide(Call call, int striker, DecisionReason reason) =>
            new Decision { call = call, striker = striker, reason = reason };

        public static Decision Judge(MatchState s, int in0, int in1)
        {
            if (s.mode != Mode.Match || s.phase != Phase.Rally || s.ball.lastHitter == -1) return null;
            if (s.judgedShot == s.shotsThisRally) return null;
            int strikerSide = Court.Other(s.ball.lastHitter);
            var striker = s.players[strikerSide];
            var opp = s.players[s.ball.lastHitter];
            if (!striker.active || !opp.active) return null;
            if (Dist(striker.x, striker.z, opp.x, opp.z) >= Math.Max(CONTACT_DIST, SWING_SPACE)) return null;

            var intercept = Ai.PredictIntercept(Ai.ViewFor(s, strikerSide), striker.x, striker.z);
            Vec3 contact = intercept.HasValue ? intercept.Value.ball : s.ball.p;
            var kind = Trigger(striker, opp, strikerSide == 0 ? in0 : in1, contact);
            if (!kind.HasValue) return null;

            if (!CanReach(striker, intercept, s.ball.p)) return Decide(Call.NoLet, strikerSide, DecisionReason.Unreachable);
            if (IsClearing(opp, striker)) return Decide(Call.NoLet, strikerSide, DecisionReason.Cleared);
            if (OnShotLine(new Spot { x = opp.x, z = opp.z }, new Spot { x = contact.x, z = contact.z }))
                return Decide(Call.Stroke, strikerSide, DecisionReason.OnShotLine);
            return Decide(Call.Let, strikerSide, kind.Value);
        }

        static bool CanReach(Player striker, Intercept? intercept, Vec3 ball)
        {
            if (PlayerSim.ReachFor(striker, ball).HasValue) return true;
            if (!intercept.HasValue) return false;
            var ib = intercept.Value.ball;
            double run = Math.Max(0, Dist(striker.x, striker.z, ib.x, ib.z) - REACH * 0.55);
            double ticksNeeded = (run / Stamina.TopSpeed(striker.style, striker.stamina)) * TICK_RATE;
            return ticksNeeded <= intercept.Value.k + REACH_SLACK;
        }
    }
}
