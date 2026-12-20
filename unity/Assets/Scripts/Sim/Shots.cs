using System;
using System.Collections.Generic;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public struct Launch
    {
        public Vec3 v;
        public Spin spin;
    }

    public sealed class ShotPlan
    {
        public ShotType type;
        public double offset;
        public Quality quality = Quality.Good;
        public int bits;
        public Variant variant = Variant.None;
        public Scatter? scatter;
    }

    /// <summary>Port of src/sim/shots.ts.</summary>
    public static class Shots
    {
        public static readonly double BACK_BOAST_FROM = SHORT_LINE;
        public const double BEHIND_Z = 0.35;
        public const double OVERHEAD_Y = 1.45;
        public const double GOOD_FACTOR = 2.4;
        public const double TIGHT_DIST = 0.4, TIGHT_FACTOR = 0.65, CORNER_DIST = 1.2, CORNER_FACTOR = 0.5;
        const double BACK_BOAST_PACE = 17;
        public const double SCATTER_HEIGHT = 0.5;
        public const double AIM_CLEARANCE = 0.1;

        static int Lateral(int bits) => ((bits & In.RIGHT) != 0 ? 1 : 0) - ((bits & In.LEFT) != 0 ? 1 : 0);
        public static int LiftOf(int bits) => ((bits & In.BACK) != 0 ? 1 : 0) - ((bits & In.FORWARD) != 0 ? 1 : 0);

        public static bool IsCross(int bits, double ballX)
        {
            int l = Lateral(bits);
            if (l == 0) return false;
            return ballX < CENTER_X ? l > 0 : l < 0;
        }

        public static ShotType TypeOf(ShotKey k)
        {
            switch (k)
            {
                case ShotKey.Drop: return ShotType.Drop;
                case ShotKey.Lob: return ShotType.Lob;
                case ShotKey.Kill: return ShotType.Kill;
                case ShotKey.Boast: return ShotType.Boast;
                case ShotKey.Rboast: return ShotType.Rboast;
                default: return ShotType.Drive;
            }
        }

        public static ShotType ShotTypeFor(ShotKey key, int bits, Vec3 ball, double playerZ)
        {
            if (key == ShotKey.Boast && (bits & In.BACK) != 0 && ball.z >= BACK_BOAST_FROM) return ShotType.Bwboast;
            if (ball.z > playerZ + BEHIND_Z) return ShotType.Retrieve;
            if (key == ShotKey.Drive) return IsCross(bits, ball.x) ? ShotType.Cross : ShotType.Drive;
            return TypeOf(key);
        }

        struct Spec { public double aimX, aimZ, frontY; public Spec(double x, double z, double y) { aimX = x; aimZ = z; frontY = y; } }

        static double NearWallX(double ballX, double inset) => ballX < CENTER_X ? inset : COURT_W - inset;
        static double FarWallX(double ballX, double inset) => ballX < CENTER_X ? COURT_W - inset : inset;

        static Spec SpecOf(ShotType type, Vec3 ball, bool cross)
        {
            switch (type)
            {
                case ShotType.Cross: return new Spec(FarWallX(ball.x, 0.75), SHORT_LINE + 1.3, 1.2);
                case ShotType.Drop: return new Spec(cross ? FarWallX(ball.x, 0.6) : NearWallX(ball.x, 0.45), 2.0, 0.72);
                case ShotType.Lob: return new Spec(cross ? FarWallX(ball.x, 1.3) : NearWallX(ball.x, 1.0), COURT_L - 1.9, 2.2);
                case ShotType.Kill: return new Spec(cross ? FarWallX(ball.x, 0.4) : NearWallX(ball.x, 0.3), 3.4, 0.66);
                case ShotType.Boast: return new Spec(FarWallX(ball.x, 1.2), 3.4, 0.95);
                case ShotType.Rboast: return new Spec(NearWallX(ball.x, 1.3), 3.6, 1.05);
                case ShotType.Retrieve: return new Spec(CENTER_X + (ball.x < CENTER_X ? 0.5 : -0.5), 6.2, 2.1);
                case ShotType.Bwboast: return new Spec(CENTER_X, 5.4, 1.5);
                default: return new Spec(NearWallX(ball.x, 0.45), SHORT_LINE + 1.5, 1.2);
            }
        }

        static (double late, double early) HeightError(ShotType t)
        {
            switch (t)
            {
                case ShotType.Serve: return (0.6, 0.45);
                case ShotType.Drive: case ShotType.Cross: return (0.95, 0.55);
                case ShotType.Drop: return (0.6, 0.5);
                case ShotType.Lob: return (0.6, 2.6);
                case ShotType.Kill: return (0.45, 0.6);
                case ShotType.Boast: return (0.95, 0.6);
                case ShotType.Rboast: return (0.8, 0.6);
                case ShotType.Bwboast: return (0.5, 0.6);
                default: return (0.6, 0.8);
            }
        }

        public static double PerfectWindow(ShotType t)
        {
            switch (t)
            {
                case ShotType.Serve: return 1;
                case ShotType.Drive: return 0.3;
                case ShotType.Cross: return 0.27;
                case ShotType.Lob: case ShotType.Retrieve: return 0.32;
                case ShotType.Boast: case ShotType.Bwboast: return 0.24;
                case ShotType.Rboast: return 0.2;
                case ShotType.Drop: return 0.16;
                default: return 0.14;
            }
        }

        public static double PlacementFactor(Vec3 ball)
        {
            bool tight = Math.Min(ball.x, COURT_W - ball.x) < TIGHT_DIST;
            if (!tight) return 1;
            bool corner = ball.z < CORNER_DIST || ball.z > COURT_L - CORNER_DIST;
            return corner ? CORNER_FACTOR : TIGHT_FACTOR;
        }

        public static Quality QualityOf(double offset, double window)
        {
            double q = Math.Abs(offset);
            if (q <= window) return Quality.Perfect;
            if (q <= window * GOOD_FACTOR) return Quality.Good;
            return Quality.Loose;
        }

        static double LooseLift(ShotType t) => t == ShotType.Lob ? 0 : t == ShotType.Drop || t == ShotType.Kill ? 0.15 : 0.45;

        public static Quality Loosen(Quality q) => q == Quality.Perfect ? Quality.Good : Quality.Loose;

        public static double VariantCost(Variant v)
        {
            switch (v)
            {
                case Variant.Slice: return 20;
                case Variant.Disguise: return 25;
                case Variant.Smash: return 30;
                case Variant.Deception: return 35;
                default: return 0;
            }
        }

        public static Variant VariantFor(ShotType type, bool overhead)
        {
            if (type == ShotType.Retrieve || type == ShotType.Serve) return Variant.None;
            bool driveLike = type == ShotType.Drive || type == ShotType.Cross || type == ShotType.Kill;
            if (overhead && driveLike) return Variant.Smash;
            if (driveLike) return Variant.Slice;
            if (type == ShotType.Drop) return Variant.Disguise;
            return Variant.Deception;
        }

        static double FrontWallX(Vec3 ball, double aimX, double aimZ) => ball.x + ((aimX - ball.x) * ball.z) / (ball.z + aimZ);

        public static Spin ShotSpin(ShotType t)
        {
            switch (t)
            {
                case ShotType.Serve: case ShotType.Retrieve: return new Spin(0.1, 0);
                case ShotType.Drive: case ShotType.Cross: return new Spin(0.2, 0);
                case ShotType.Drop: return new Spin(-0.8, 0);
                case ShotType.Lob: return new Spin(0.15, 0);
                case ShotType.Kill: return new Spin(-0.4, 0);
                case ShotType.Boast: case ShotType.Rboast: return new Spin(-0.3, 0);
                default: return new Spin(0, 0);
            }
        }

        [ThreadStatic] static List<Contact> scratch;
        static List<Contact> Scratch() { if (scratch == null) scratch = new List<Contact>(4); scratch.Clear(); return scratch; }

        public static double FirstBounceDepth(Vec3 from, Vec3 v, Spin spin, double heat = 0)
        {
            Vec3 p = from;
            bool front = false, back = false;
            for (int i = 0; i < 400; i++)
            {
                var cs = Scratch();
                Physics.IntegrateBall(ref p, ref v, ref spin, heat, cs);
                foreach (var c in cs)
                {
                    if (c.kind == Wall.Front) front = true;
                    else if (c.kind == Wall.Back && front) back = true;
                    else if (c.kind == Wall.Floor) return !front ? -1 : back ? 2 * COURT_L - c.z : c.z;
                }
            }
            return p.z;
        }

        public static Vec3 LaunchForDepth(Vec3 from, double frontX, double frontY, double depth, Spin spin, double heat = 0, double maxSpeed = SHOT_MAX_SPEED)
        {
            var target = new Vec3(frontX, frontY, BALL_RADIUS);
            double lo = 3, hi = maxSpeed;
            for (int i = 0; i < 18; i++)
            {
                double mid = (lo + hi) / 2;
                double d = FirstBounceDepth(from, Physics.SolveLaunch(from, target, mid), spin, heat);
                if (d < 0 || d < depth) lo = mid; else hi = mid;
            }
            return Physics.SolveLaunch(from, target, (lo + hi) / 2);
        }

        struct WallPath { public bool hasFront; public double fx, fy; }

        static WallPath PathOf(Vec3 from, Vec3 v, Spin spin, double heat)
        {
            Vec3 p = from;
            for (int i = 0; i < 400; i++)
            {
                var cs = Scratch();
                Physics.IntegrateBall(ref p, ref v, ref spin, heat, cs);
                foreach (var c in cs)
                {
                    if (c.kind == Wall.Back) continue;
                    if (c.kind == Wall.Front) return new WallPath { hasFront = true, fx = c.x, fy = c.y };
                    if (c.kind == Wall.Floor || c.kind == Wall.Ceiling) return new WallPath();
                }
            }
            return new WallPath();
        }

        public static Vec3 LaunchOffBackWall(Vec3 from, double frontX, double frontY, double pace, Spin spin, double heat = 0)
        {
            double toBack = Math.Max(0.2, COURT_L - from.z);
            double spread = Math.Max(0.4, toBack * 1.2);
            double lowX = Math.Max(0.3, from.x - spread);
            double highX = Math.Min(COURT_W - 0.3, from.x + spread);
            Func<double, double> clampAim = x => Math.Max(lowX, Math.Min(highX, x));
            double gain = toBack / (toBack + COURT_L);
            double aimX = clampAim(from.x + (frontX - from.x) * gain);
            Func<double, Vec3> launch = vy =>
            {
                double dx = aimX - from.x;
                double len = Court.Hypot(dx, toBack);
                return new Vec3((dx / len) * pace, vy, (toBack / len) * pace);
            };
            double lo = -2, hi = 14;
            for (int i = 0; i < 16; i++)
            {
                double mid = (lo + hi) / 2;
                var path = PathOf(from, launch(mid), spin, heat);
                if (path.hasFront) aimX = clampAim(aimX + (frontX - path.fx) * gain);
                if (!path.hasFront || path.fy < frontY) lo = mid; else hi = mid;
            }
            return launch((lo + hi) / 2);
        }

        static double ShotSpeed(ShotType t) => t == ShotType.Kill ? 23 : t == ShotType.Retrieve ? 15 : SHOT_MAX_SPEED;

        static Spec Shaped(ShotType type, Vec3 ball, ShotPlan plan)
        {
            bool cross = IsCross(plan.bits, ball.x);
            var s = SpecOf(type, ball, cross);
            int lift = LiftOf(plan.bits);
            double aimX = s.aimX, aimZ = s.aimZ, frontY = s.frontY;
            if (type != ShotType.Lob && type != ShotType.Retrieve) frontY += AIM_CLEARANCE;
            if (type != ShotType.Retrieve)
            {
                frontY += lift > 0 ? 0.35 : lift < 0 ? -0.18 : 0;
                aimZ += lift * (type == ShotType.Drop || type == ShotType.Kill ? 0.4 : 0.7);
            }
            double towardWall = aimX < CENTER_X ? -1 : 1;
            if (plan.quality == Quality.Perfect && type != ShotType.Retrieve) aimX += towardWall * 0.2;
            if (plan.variant == Variant.Slice) { frontY -= type == ShotType.Kill ? 0.06 : 0.16; aimX += towardWall * 0.12; }
            else if (plan.variant == Variant.Disguise) { aimX += towardWall * 0.1; frontY -= 0.04; }
            else if (plan.variant == Variant.Smash) { frontY = 0.8; aimZ = 4.6; aimX = NearWallX(ball.x, 0.35); }
            if (plan.quality == Quality.Loose)
            {
                aimX += (CENTER_X - aimX) * 0.65;
                aimZ += (5.9 - aimZ) * 0.6;
                frontY += LooseLift(type);
            }
            if (plan.scatter.HasValue)
            {
                aimX += plan.scatter.Value.dx;
                aimZ += plan.scatter.Value.dz;
                frontY += plan.scatter.Value.dz * SCATTER_HEIGHT;
            }
            aimX = Math.Max(0.25, Math.Min(COURT_W - 0.25, aimX));
            aimZ = Math.Max(1.2, Math.Min(COURT_L - 0.4, aimZ));
            return new Spec(aimX, aimZ, frontY);
        }

        /// <summary>Launch velocity for a shot (planShot in shots.ts). `plan.type` and `plan.offset` must be set.</summary>
        public static Launch PlanShot(ShotPlan plan, Vec3 ball, double heat = 0)
        {
            var type = plan.type;
            double raw = Math.Max(-1, Math.Min(1, plan.offset));
            double o = plan.quality == Quality.Perfect ? raw * 0.25 : raw;
            double q = Math.Abs(o);
            double power = (q < 0.18 ? 1.05 : 1 - 0.3 * q) * (plan.quality == Quality.Loose ? 0.9 : 1);
            var he = HeightError(type);
            double heightShift = o > 0 ? -he.late * q : he.early * q;
            double angleShift = o * 0.95;
            var s = Shaped(type, ball, plan);
            double depth = s.aimZ * power;
            var spin = ShotSpin(type);
            if (plan.variant == Variant.Slice) spin.top = -0.5;
            if (plan.quality == Quality.Loose) spin.top = Math.Max(spin.top, 0);
            double top = (plan.variant == Variant.Smash ? 25 : ShotSpeed(type)) * power;
            if (type == ShotType.Bwboast)
            {
                int lateralAim = Lateral(plan.bits);
                int side = lateralAim != 0 ? lateralAim : ball.x < CENTER_X ? 1 : -1;
                double fx = CENTER_X + side * 1.1 + angleShift * 0.4 + (plan.scatter.HasValue ? plan.scatter.Value.dx : 0);
                double fy = s.frontY + heightShift * 0.6 + (plan.quality == Quality.Loose ? 0.4 : 0);
                double clampedX = Math.Max(0.4, Math.Min(COURT_W - 0.4, fx));
                return new Launch { v = LaunchOffBackWall(ball, clampedX, fy, BACK_BOAST_PACE * power, spin, heat), spin = spin };
            }
            if (type == ShotType.Boast || type == ShotType.Rboast)
            {
                double reach = Math.Max(0.3, (type == ShotType.Boast ? 0.9 : 0.7) + angleShift * 0.3);
                bool nearLeft = ball.x < CENTER_X;
                bool leftWall = type == ShotType.Boast ? nearLeft : !nearLeft;
                double mirrored = leftWall ? -reach : COURT_W + reach;
                return new Launch { v = LaunchForDepth(ball, mirrored, s.frontY + heightShift, depth, spin, heat, top), spin = spin };
            }
            double fx2 = Math.Max(0.3, Math.Min(COURT_W - 0.3, FrontWallX(ball, s.aimX, depth) + angleShift));
            return new Launch { v = LaunchForDepth(ball, fx2, s.frontY + heightShift, depth, spin, heat, top), spin = spin };
        }

        public static ServeKind ServeKindFor(ShotKey key)
        {
            switch (key)
            {
                case ShotKey.Lob: return ServeKind.Lob;
                case ShotKey.Drop: return ServeKind.Slice;
                case ShotKey.Kill: return ServeKind.Body;
                case ShotKey.Boast: case ShotKey.Rboast: return ServeKind.Angle;
                default: return ServeKind.Hard;
            }
        }

        public static Launch PlanServe(BoxSide box, Vec3 from, ServeKind kind, double heat = 0, int bits = 0)
        {
            double far = box == BoxSide.R ? 0 : COURT_W;
            Func<double, double> sx = inset => box == BoxSide.R ? far + inset : far - inset;
            double aimX, aimZ, frontY; Spin spin; double? frontX = null;
            switch (kind)
            {
                case ServeKind.Lob: aimX = sx(1.35); aimZ = COURT_L - 1.3; frontY = 4.0; spin = new Spin(0.1, 0); break;
                case ServeKind.Slice: aimX = sx(0.55); aimZ = SHORT_LINE + 2.4; frontY = SERVICE_LINE + 0.55; spin = new Spin(-0.35, 0); break;
                case ServeKind.Body: aimX = sx(1.75); aimZ = SHORT_LINE + 1.3; frontY = SERVICE_LINE + 0.4; spin = new Spin(0.2, 0); break;
                case ServeKind.Angle:
                    aimX = sx(0.9); aimZ = SHORT_LINE + 0.7; frontY = SERVICE_LINE + 0.75; spin = new Spin(0, 0);
                    frontX = from.x + (box == BoxSide.R ? -1.4 : 1.4); break;
                default: aimX = sx(1.35); aimZ = SHORT_LINE + 1.5; frontY = SERVICE_LINE + 0.45; spin = new Spin(0.1, 0); break;
            }
            int l = Lateral(bits);
            int lift = LiftOf(bits);
            double ax = Math.Max(0.3, Math.Min(COURT_W - 0.3, aimX + l * 0.35));
            double az = Math.Max(SHORT_LINE + 0.35, Math.Min(COURT_L - 0.5, aimZ + lift * 0.6));
            double fX = frontX.HasValue ? frontX.Value + l * 0.25 : FrontWallX(from, ax, az);
            return new Launch { v = LaunchForDepth(from, fX, frontY, az, spin, heat), spin = spin };
        }
    }
}
