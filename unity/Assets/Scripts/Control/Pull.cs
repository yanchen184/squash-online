using System;
using System.Collections.Generic;
using WallRally.Sim;

namespace WallRally.Control
{
    public enum PullHeight { Low, Mid, High }
    public enum PullPace { Slow, Mid, Fast }

    /// <summary>Port of src/game/pulltune.ts (DEFAULT_TUNE, curves, snapping).</summary>
    public sealed class PullTune
    {
        public double deadPx = 14, lengthGamma = 0.8, speedDead = 0.6, speedK = 6;
        public double midPower = 0.21, fastPower = 0.6, midLength = 0.45, highLength = 0.75;
        public double snapDeg = 10, snapEasy = 1, snapNormal = 0.6, snapHard = 0.25, bufferMs = 150;

        public static readonly PullTune Default = new PullTune();
        static readonly double[] SnapLines = { 0, 35, -35, 80, -80 };

        public double SnapFor(Difficulty d) => d == Difficulty.Easy ? snapEasy : d == Difficulty.Hard ? snapHard : snapNormal;

        public double LengthCurve(double dist, double radius)
        {
            double span = Math.Max(1, radius - deadPx);
            double x = Math.Max(0, Math.Min(1, (dist - deadPx) / span));
            return Math.Pow(x, lengthGamma);
        }

        public double PowerCurve(double speedR)
        {
            double x = Math.Max(0, speedR - speedDead);
            return 1 - Math.Exp(-x / Math.Max(0.1, speedK));
        }

        public double SnapAngle(double angle, double strength)
        {
            double best = angle, bestGap = double.PositiveInfinity;
            foreach (var line in SnapLines)
            {
                double gap = Math.Abs(angle - line);
                if (gap <= snapDeg && gap < bestGap) { bestGap = gap; best = line; }
            }
            double k = Math.Max(0, Math.Min(1, strength));
            return angle + (best - angle) * k;
        }

        public double SpeedForPower(double power) => speedDead - speedK * Math.Log(1 - Math.Min(0.999, power));
        public int BufferTicks => (int)JsMath.Round(bufferMs / 1000 * C.TICK_RATE);
    }

    public struct Pull
    {
        public double dx, dy, speed;
        public int wobble;
        public Pull(double dx, double dy, double speed, int wobble = 0) { this.dx = dx; this.dy = dy; this.speed = speed; this.wobble = wobble; }
    }

    public sealed class PullShot
    {
        public ShotKey key;
        public int bits;
        public PullHeight height;
        public PullPace pace;
        public double length, power, angle;
        public bool cross, back;
    }

    /// <summary>Port of src/game/pull.ts: drag direction, length and speed to a shot key and input bits.</summary>
    public static class PullModel
    {
        const double SIDE_ANGLE = 60, LATERAL_ANGLE = 15, BACK_ANGLE = 120;

        static bool TowardNearWall(double dx, double ballX) => ballX < C.CENTER_X ? dx < 0 : dx > 0;

        static ShotKey KeyFor(bool side, bool nearWall, PullHeight h, PullPace pace)
        {
            if (side) return nearWall ? ShotKey.Boast : ShotKey.Rboast;
            if (h == PullHeight.High) return pace == PullPace.Fast ? ShotKey.Kill : ShotKey.Lob;
            if (h == PullHeight.Low && pace == PullPace.Slow) return ShotKey.Drop;
            return ShotKey.Drive;
        }

        public static PullShot ShotFromPull(Pull pull, double ballX, double radius, PullTune t, double snap)
        {
            double length = t.LengthCurve(Math.Sqrt(pull.dx * pull.dx + pull.dy * pull.dy), radius);
            double power = t.PowerCurve(pull.speed / radius);
            double angle = t.SnapAngle(Math.Atan2(pull.dx, -pull.dy) * 180 / Math.PI, snap);
            bool side = Math.Abs(angle) > SIDE_ANGLE;
            double dx = Math.Sin(angle * Math.PI / 180);
            bool nearWall = Math.Abs(dx) < 0.01 || TowardNearWall(dx, ballX);
            var height = length < t.midLength ? PullHeight.Low : length < t.highLength ? PullHeight.Mid : PullHeight.High;
            var pace = power < t.midPower ? PullPace.Slow : power < t.fastPower ? PullPace.Mid : PullPace.Fast;
            int wobble = Math.Max(0, Math.Min(3, pull.wobble)) << In.WOBBLE_SHIFT;
            if (Math.Abs(angle) > BACK_ANGLE)
            {
                int lean = 180 - Math.Abs(angle) > LATERAL_ANGLE ? (dx > 0 ? In.RIGHT : In.LEFT) : 0;
                return new PullShot { key = ShotKey.Boast, bits = lean | In.BACK | wobble, height = height, pace = pace, length = length, power = power, angle = angle, back = true };
            }
            var key = KeyFor(side, nearWall, height, pace);
            int lateral = !side && Math.Abs(angle) > LATERAL_ANGLE ? (dx > 0 ? In.RIGHT : In.LEFT) : 0;
            return new PullShot { key = key, bits = lateral | wobble, height = height, pace = pace, length = length, power = power, angle = angle, cross = lateral != 0 && !TowardNearWall(dx, ballX) };
        }

        static readonly string[] KeyText = { "抽球", "短球", "高球", "殺球", "反角", "逆反角" };
        static readonly string[] HeightText = { "低", "中", "高" };
        static readonly string[] PaceText = { "慢", "中速", "快" };

        public static string Label(PullShot s)
        {
            string name = s.back ? "後牆球" : s.key == ShotKey.Drive && s.cross ? "斜線抽球" : KeyText[(int)s.key];
            return name + "．" + HeightText[(int)s.height] + "．" + PaceText[(int)s.pace];
        }
    }

    /// <summary>Port of PullTracker / wobbleLevel in src/game/pull.ts; times in milliseconds.</summary>
    public sealed class PullTracker
    {
        const double SPEED_WINDOW_MS = 90, WOBBLE_MIN_PX = 24;
        const int PATH_MAX = 64;
        static readonly double[] WobbleSteps = { 0.1, 0.2, 0.32 };

        struct Sample { public double x, y, t; }
        readonly List<Sample> samples = new List<Sample>();
        readonly List<(double x, double y)> path = new List<(double x, double y)>();
        public readonly double x0, y0;

        public PullTracker(double x0, double y0, double t0)
        {
            this.x0 = x0; this.y0 = y0;
            samples.Add(new Sample { x = x0, y = y0, t = t0 });
            path.Add((x0, y0));
        }

        public IReadOnlyList<(double x, double y)> Points => path;

        public void Add(double x, double y, double t)
        {
            samples.RemoveAll(s => t - s.t > SPEED_WINDOW_MS * 2);
            samples.Add(new Sample { x = x, y = y, t = t });
            if (path.Count >= PATH_MAX)
            {
                var kept = new List<(double x, double y)>();
                for (int i = 0; i < path.Count; i += 2) kept.Add(path[i]);
                path.Clear();
                path.AddRange(kept);
            }
            path.Add((x, y));
        }

        public static int WobbleLevel(IReadOnlyList<(double x, double y)> p)
        {
            if (p.Count == 0) return 0;
            var a = p[0]; var b = p[p.Count - 1];
            double len = Math.Sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
            if (len < WOBBLE_MIN_PX) return 0;
            double nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, stray = 0;
            foreach (var q in p) stray = Math.Max(stray, Math.Abs((q.x - a.x) * nx + (q.y - a.y) * ny));
            double share = stray / len;
            int n = 0;
            foreach (var step in WobbleSteps) if (share >= step) n++;
            return n;
        }

        public Pull Read(double t)
        {
            var last = samples[samples.Count - 1];
            int fi = samples.FindIndex(s => last.t - s.t <= SPEED_WINDOW_MS);
            var from = fi < 0 ? last : samples[fi];
            bool still = t - last.t > SPEED_WINDOW_MS || fi < 0 || fi == samples.Count - 1;
            double speed = still ? 0 : Math.Sqrt((last.x - from.x) * (last.x - from.x) + (last.y - from.y) * (last.y - from.y)) * 1000 / Math.Max(16, last.t - from.t);
            return new Pull(last.x - x0, last.y - y0, speed, WobbleLevel(path));
        }
    }
}
