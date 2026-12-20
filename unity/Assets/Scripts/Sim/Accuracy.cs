using System;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    /// <summary>Port of src/sim/accuracy.ts; constants copied verbatim.</summary>
    public static class Accuracy
    {
        public const double SPREAD_BASE = 0.08;
        public const double SPREAD_MIN = 0.06;
        public const double SPREAD_MAX = 1.3;
        const double SWEET_DISTANCE = 0.65;
        const double TIRED_SPREAD = 0.7;
        public const double RUN_SPREAD = 1;

        public static double SpreadControl(PlayStyle s)
        {
            switch (s)
            {
                case PlayStyle.Power: return 1.15;
                case PlayStyle.Speed: return 1.05;
                case PlayStyle.Control: return 0.7;
                default: return 1;
            }
        }

        public static int WobbleOf(int bits) => (bits >> In.WOBBLE_SHIFT) & 3;

        public static double RunShare(PlayStyle style, double speed) =>
            Math.Max(0, Math.Min(1, speed / (PLAYER_SPEED * Stamina.Style(style).speed)));

        public static double SpreadRadius(PlayStyle style, double stamina, double offset, double distance, Reach reach, double wobble, double speed)
        {
            double timing = Math.Pow(Math.Min(1, Math.Abs(offset)), 2) * 6;
            double dist = Math.Abs(distance / REACH - SWEET_DISTANCE) * 1.2;
            double stretch = reach == Reach.Dive ? 1.2 : reach == Reach.Lunge ? 0.5 : 0;
            double wob = Math.Max(0, Math.Min(3, wobble)) * 1.2;
            double max = Stamina.Style(style).max;
            double fatigue = 1 + TIRED_SPREAD * (1 - Math.Max(0, Math.Min(max, stamina)) / max);
            double run = 1 + RUN_SPREAD * RunShare(style, speed);
            double r = SPREAD_BASE * (1 + timing + dist + stretch + wob) * SpreadControl(style) * fatigue * run;
            return Math.Max(SPREAD_MIN, Math.Min(SPREAD_MAX, r));
        }

        public static Scatter ScatterIn(double radius, double u1, double u2)
        {
            double r = radius * Math.Sqrt(u1);
            double a = u2 * Math.PI * 2;
            return new Scatter(r * Math.Cos(a), r * Math.Sin(a));
        }
    }
}
