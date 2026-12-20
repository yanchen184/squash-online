using System;
using System.Collections.Generic;
using System.Linq;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public enum Difficulty { Easy, Normal, Hard }

    public sealed class AiProfile
    {
        public double reaction, noise, duty, timingErr, tactics, variants, read, clear, corners;
    }

    /// <summary>What a person watching the court can see.</summary>
    public sealed class CourtView
    {
        public Phase phase;
        public Vec3 p, v;
        public Spin spin;
        public double heat;
        public int lastHitter;
        public bool needFront;
        public int floorBounces;
        public ShotType? shot;
        public bool loose;
        public Variant variant;
        public ServeKind serveKind;
        public double meX, meZ, meMomentum, meStamina, meStaminaMax, meTopSpeed;
        public bool meSwinging;
        public double oppX, oppZ, oppStamina, oppStaminaMax;
        public bool oppActive;
        public int server;
        public bool practice;
    }

    public sealed class AiMemory
    {
        public RngBox rng;
        public AiProfile profile;
        public int seenHitter = 2;
        public bool seenNeedFront;
        public double reactAt;
        public int ticks;
        public double aimX, aimZ;
        public double swingErr;
        public int plan = -1;
        public int reachKey;
        public double serveAt = -1;
        public int lastBits;
        public List<ShotType> oppShots = new List<ShotType>();
        public List<ServeKind> oppServes = new List<ServeKind>();
        public List<ServeKind> myServes = new List<ServeKind>();
        public int clearCooldown;
    }

    public struct Intercept
    {
        public int k;
        public Vec3 ball;
    }

    public struct ReachZone
    {
        public double radius, maxY;
        public ReachZone(double r, double y) { radius = r; maxY = y; }
    }

    /// <summary>Port of src/sim/ai.ts.</summary>
    public static class Ai
    {
        public const double TIRED_SHARE = 0.35;
        public const double CLEAR_RADIUS = 1.8;

        public static readonly AiProfile Easy = new AiProfile { reaction = 16, noise = 0.4, duty = 0.7, timingErr = 5.5, tactics = 0.25, variants = 0.05, read = 0.2, clear = 0.25, corners = 0 };
        public static readonly AiProfile Normal = new AiProfile { reaction = 12, noise = 0.25, duty = 0.8, timingErr = 3.6, tactics = 0.55, variants = 0.2, read = 0.5, clear = 0.55, corners = 0.5 };
        public static readonly AiProfile Hard = new AiProfile { reaction = 8, noise = 0.14, duty = 0.88, timingErr = 2.2, tactics = 0.85, variants = 0.55, read = 0.85, clear = 0.85, corners = 0.85 };
        public static readonly AiProfile HumanProxy = new AiProfile { reaction = 14, noise = 0.3, duty = 0.8, timingErr = 4.6, tactics = 0.3, variants = 0.1, read = 0.3, clear = 0.4, corners = 0.2 };

        public static AiProfile ProfileOf(Difficulty d) => d == Difficulty.Easy ? Easy : d == Difficulty.Hard ? Hard : Normal;

        public static readonly ReachZone NormalZone = new ReachZone(REACH, REACH_MAX_Y);
        public static readonly ReachZone LungeZone = new ReachZone(LUNGE_REACH, LUNGE_MAX_Y);
        public static readonly ReachZone DiveZone = new ReachZone(DIVE_REACH, DIVE_MAX_Y);

        public static CourtView ViewFor(MatchState s, int side)
        {
            var me = s.players[side];
            var opp = s.players[side == 0 ? 1 : 0];
            var b = s.ball;
            return new CourtView
            {
                phase = s.phase, p = b.p, v = b.v, spin = b.spin, heat = b.heat, lastHitter = b.lastHitter,
                needFront = b.needFront, floorBounces = b.floorBounces, shot = b.shot, loose = b.loose,
                variant = b.variant, serveKind = b.serveKind,
                meX = me.x, meZ = me.z, meSwinging = me.swingT >= 0, meMomentum = me.momentum, meStamina = me.stamina,
                meStaminaMax = Stamina.MaxOf(me.style), meTopSpeed = Stamina.TopSpeed(me.style, me.stamina),
                oppX = opp.x, oppZ = opp.z, oppActive = opp.active, oppStamina = opp.stamina, oppStaminaMax = Stamina.MaxOf(opp.style),
                server = s.score.server, practice = s.mode == Mode.Practice,
            };
        }

        public static AiMemory Create(uint seed, AiProfile profile) => new AiMemory { rng = new RngBox(seed), profile = profile };

        [ThreadStatic] static List<Contact> scratch;
        static List<Contact> Scratch() { if (scratch == null) scratch = new List<Contact>(4); scratch.Clear(); return scratch; }

        public static Intercept? PredictIntercept(CourtView view, double fromX, double fromZ, double topSpeed, int maxTicks = 150)
        {
            Vec3 p = view.p, v = view.v; Spin spin = view.spin;
            bool needFront = view.needFront;
            int bounces = view.floorBounces;
            Intercept? best = null;
            double bestScore = double.PositiveInfinity;
            for (int k = 1; k <= maxTicks; k++)
            {
                var cs = Scratch();
                Physics.IntegrateBall(ref p, ref v, ref spin, view.heat, cs);
                foreach (var c in cs)
                {
                    if (c.kind == Wall.Front) needFront = false;
                    else if (c.kind == Wall.Floor && !needFront) bounces += 1;
                }
                if (bounces >= 2) break;
                if (needFront || p.y < 0.3 || p.y > 1.45) continue;
                double dx = p.x - fromX, dz = p.z - fromZ;
                double run = Math.Max(0, Math.Sqrt(dx * dx + dz * dz) - REACH * 0.55);
                double ticksNeeded = (run / topSpeed) * TICK_RATE + 6;
                double slack = k - ticksNeeded;
                double score = slack >= 0 ? k + (bounces == 0 ? 25 : 0) : 1000 - slack;
                if (score < bestScore) { bestScore = score; best = new Intercept { k = k, ball = p }; }
            }
            return best;
        }

        public static Intercept? PredictIntercept(CourtView view, double fromX, double fromZ) =>
            PredictIntercept(view, fromX, fromZ, view.meTopSpeed);

        public static int TicksUntilReach(CourtView view, double px, double pz, int maxTicks, ReachZone zone)
        {
            Vec3 p = view.p, v = view.v; Spin spin = view.spin;
            bool needFront = view.needFront;
            int bounces = view.floorBounces;
            for (int k = 1; k <= maxTicks; k++)
            {
                var cs = Scratch();
                Physics.IntegrateBall(ref p, ref v, ref spin, view.heat, cs);
                foreach (var c in cs)
                {
                    if (c.kind == Wall.Front) needFront = false;
                    else if (c.kind == Wall.Floor && !needFront) bounces += 1;
                }
                if (bounces >= 2) return -1;
                if (needFront) continue;
                double dx = p.x - px, dz = p.z - pz;
                if (dx * dx + dz * dz <= zone.radius * zone.radius && p.y >= REACH_MIN_Y && p.y <= zone.maxY) return k;
            }
            return -1;
        }

        public static int MoveBits(double fx, double fz, double tx, double tz, double dead)
        {
            int bits = 0;
            if (tx - fx > dead) bits |= In.RIGHT; else if (fx - tx > dead) bits |= In.LEFT;
            if (tz - fz > dead) bits |= In.BACK; else if (fz - tz > dead) bits |= In.FORWARD;
            return bits;
        }

        static bool IsShort(ShotType t) => t == ShotType.Drop || t == ShotType.Kill || t == ShotType.Boast || t == ShotType.Rboast || t == ShotType.Bwboast;

        static double ShareOf<T>(List<T> list, T item, int n)
        {
            var recent = list.Skip(Math.Max(0, list.Count - n)).ToList();
            return recent.Count == 0 ? 0 : recent.Count(x => EqualityComparer<T>.Default.Equals(x, item)) / (double)recent.Count;
        }

        static void Remember<T>(List<T> list, T item)
        {
            list.Add(item);
            if (list.Count > 6) list.RemoveAt(0);
        }

        static Spot WaitSpot(CourtView view, AiMemory mem)
        {
            var recent = mem.oppShots.Skip(Math.Max(0, mem.oppShots.Count - 4)).ToList();
            double sh = recent.Count == 0 ? 0 : recent.Count(IsShort) / (double)recent.Count;
            double lean = (sh - 0.4) * mem.profile.read;
            var t = new Spot(Court.T_X, Court.T_Z - lean * 1.4);
            if (!view.oppActive) return t;
            double dx = view.meX - view.oppX, dz = view.meZ - view.oppZ;
            double d = Court.Hypot(dx, dz);
            if (d >= CLEAR_RADIUS || d < 1e-6) return t;
            return new Spot(view.meX + (dx / d) * 1.5, view.meZ + (dz / d) * 1.5);
        }

        static int PickWeighted(RngBox rng, (int bits, double w)[] options)
        {
            double total = 0;
            foreach (var o in options) total += o.w;
            double r = rng.Next() * total;
            foreach (var o in options) { r -= o.w; if (r <= 0) return o.bits; }
            return options[options.Length - 1].bits;
        }

        static int CornerShot(CourtView view, AiMemory mem)
        {
            if (!view.oppActive) return -1;
            int away = view.oppX < COURT_W / 2 ? In.RIGHT : In.LEFT;
            if (view.oppZ > Court.T_Z) return mem.rng.Next() < 0.7 ? In.DROP | away : In.BOAST;
            return mem.rng.Next() < 0.6 ? In.SWING | In.BACK | away : In.LOB | away;
        }

        static int ChooseShot(CourtView view, AiMemory mem, Vec3 contact)
        {
            bool tired = view.meStamina < view.meStaminaMax * TIRED_SHARE;
            if (tired && !view.loose && mem.rng.Next() < mem.profile.tactics)
                return In.LOB | (view.oppX < COURT_W / 2 ? In.RIGHT : In.LEFT);
            if (!view.loose && mem.rng.Next() < mem.profile.corners)
            {
                int corner = CornerShot(view, mem);
                if (corner >= 0) return corner;
            }
            int crossDir = contact.x < COURT_W / 2 ? In.RIGHT : In.LEFT;
            int straightDir = contact.x < COURT_W / 2 ? In.LEFT : In.RIGHT;
            bool tactical = mem.rng.Next() < mem.profile.tactics;
            bool oppDeep = view.oppActive && view.oppZ > 6.4;
            bool oppFront = view.oppActive && view.oppZ < 4.8;
            bool frontCourt = contact.z < 5.2;
            bool deepCourt = contact.z > 7.6;
            int drive = In.SWING;
            int cross = In.SWING | crossDir;
            int backBoast = In.BOAST | In.BACK | crossDir;
            (int, double)[] options;
            if (tactical && view.loose && !deepCourt)
                options = new[] { (In.KILL, 3.0), (In.DROP | straightDir, 3.0), (In.KILL | crossDir, 1.5), (cross, 1.5), (In.BOAST, 1.0) };
            else if (tactical && oppDeep)
                options = new[] { (In.DROP, 3.0), (In.DROP | crossDir, 1.2), (In.BOAST, deepCourt ? 2.2 : 1), (In.KILL, frontCourt ? 2 : 0.8),
                    (In.RBOAST, frontCourt ? 0.6 : 0.2), (backBoast, deepCourt ? 0.8 : 0), (cross, 1.4), (drive, 1.4) };
            else if (tactical && oppFront)
                options = new[] { (In.LOB, frontCourt ? 3 : 1.6), (In.LOB | crossDir, 1.2), (drive | In.BACK, 2.4), (cross, 2.4) };
            else if (deepCourt)
                options = new[] { (drive, 3.0), (cross, 2.4), (In.LOB, 1.6), (In.BOAST, 1.4), (backBoast, 0.6), (In.DROP, 0.6) };
            else if (frontCourt)
                options = new[] { (drive, 2.0), (cross, 1.8), (In.LOB, 2.0), (In.DROP, 1.6), (In.KILL, 1.0), (In.RBOAST, 0.7), (In.BOAST, 0.5) };
            else
                options = new[] { (drive, 3.0), (cross, 2.6), (In.DROP, 1.4), (In.LOB, 1.2), (In.KILL, 1.0), (In.BOAST, 0.9), (In.RBOAST, 0.3) };
            return PickWeighted(mem.rng, options);
        }

        static Variant? VariantForKey(int key)
        {
            switch (key)
            {
                case In.SWING: case In.KILL: return Variant.Slice;
                case In.DROP: return Variant.Disguise;
                case In.LOB: case In.BOAST: case In.RBOAST: return Variant.Deception;
                default: return null;
            }
        }

        static int MaybeVariant(int plan, CourtView view, AiMemory mem, Vec3 contact)
        {
            if (mem.rng.Next() >= mem.profile.variants) return plan;
            int key = plan & (In.SWING | In.DROP | In.LOB | In.KILL | In.BOAST | In.RBOAST);
            Variant? v = contact.y >= 1.45 && (key == In.SWING || key == In.KILL) ? Variant.Smash : VariantForKey(key);
            if (!v.HasValue || view.meMomentum < Shots.VariantCost(v.Value)) return plan;
            return plan | In.VARIANT;
        }

        static int ServeKeyOf(ServeKind k)
        {
            switch (k)
            {
                case ServeKind.Lob: return In.LOB;
                case ServeKind.Hard: return In.SWING;
                case ServeKind.Slice: return In.DROP;
                case ServeKind.Body: return In.KILL;
                default: return In.BOAST;
            }
        }

        static int ChooseServe(AiMemory mem)
        {
            ServeKind? last = mem.myServes.Count > 0 ? mem.myServes[mem.myServes.Count - 1] : (ServeKind?)null;
            var bas = new[] { (ServeKind.Lob, 3.0), (ServeKind.Hard, 2.0), (ServeKind.Slice, 1.6), (ServeKind.Body, 1.4), (ServeKind.Angle, 1.2) };
            var weights = bas.Select(x => (x.Item1, last.HasValue && x.Item1 == last.Value ? x.Item2 * (1 - mem.profile.tactics * 0.8) : x.Item2)).ToArray();
            double total = weights.Sum(x => x.Item2);
            double r = mem.rng.Next() * total;
            ServeKind kind = ServeKind.Lob;
            foreach (var w in weights) { r -= w.Item2; if (r <= 0) { kind = w.Item1; break; } }
            Remember(mem.myServes, kind);
            double side = mem.rng.Next();
            int lateral = side < 0.25 ? In.LEFT : side < 0.5 ? In.RIGHT : 0;
            int depth = mem.rng.Next() < 0.2 ? In.BACK : 0;
            return ServeKeyOf(kind) | lateral | depth;
        }

        static int Emit(AiMemory mem, int bits, int press)
        {
            int o = (press & mem.lastBits) != 0 ? bits & ~press : bits | press;
            mem.lastBits = o & In.EDGE_BITS;
            return o;
        }

        static void StartAnswer(CourtView view, AiMemory mem)
        {
            var p = mem.profile;
            double repeat = view.serveKind != ServeKind.None
                ? ShareOf(mem.oppServes, view.serveKind, 3)
                : !view.shot.HasValue ? 0 : ShareOf(mem.oppShots, view.shot.Value, 3);
            if (view.lastHitter >= 0 && !view.practice)
            {
                if (view.serveKind != ServeKind.None) Remember(mem.oppServes, view.serveKind);
                else if (view.shot.HasValue) Remember(mem.oppShots, view.shot.Value);
            }
            bool disguised = view.variant == Variant.Deception || view.variant == Variant.Disguise;
            double reaction = p.reaction * (1 - 0.45 * p.read * repeat) + (disguised ? 9 : 0);
            mem.reactAt = mem.ticks + JsMath.Round(reaction);
            double n = p.noise * (disguised ? 1.8 : 1);
            mem.aimX = mem.rng.Range(-n, n);
            mem.aimZ = mem.rng.Range(-n, n);
            mem.swingErr = JsMath.Round(mem.rng.Range(-p.timingErr, p.timingErr));
            mem.plan = -1;
            mem.reachKey = 0;
        }

        static int ServeInput(CourtView view, int side, AiMemory mem)
        {
            mem.seenHitter = 2;
            if (view.server != side) return Emit(mem, 0, 0);
            if (mem.serveAt < 0) mem.serveAt = mem.ticks + 35 + Math.Floor(mem.rng.Next() * 40);
            if (mem.ticks < mem.serveAt) return Emit(mem, 0, 0);
            mem.serveAt = -1;
            int serve = ChooseServe(mem);
            int key = serve & In.EDGE_BITS;
            return Emit(mem, serve & ~In.EDGE_BITS, key);
        }

        static int WaitInput(CourtView view, AiMemory mem)
        {
            mem.seenHitter = 2;
            if (mem.clearCooldown > 0) mem.clearCooldown -= 1;
            bool crowding = view.oppActive && Court.Hypot(view.meX - view.oppX, view.meZ - view.oppZ) < CLEAR_RADIUS * 0.8;
            if (crowding && mem.clearCooldown == 0 && mem.rng.Next() < mem.profile.clear * 0.1)
            {
                mem.clearCooldown = 40;
                return Emit(mem, 0, In.LUNGE);
            }
            if (mem.rng.Next() > mem.profile.duty) return Emit(mem, 0, 0);
            var w = WaitSpot(view, mem);
            return Emit(mem, MoveBits(view.meX, view.meZ, w.x, w.z, 0.25), 0);
        }

        static (int k, int key)? ReachKeyFor(CourtView view, Intercept target, double swingAt)
        {
            int kn = TicksUntilReach(view, view.meX, view.meZ, 60, NormalZone);
            if (kn >= 0) return (kn, 0);
            double dx = target.ball.x - view.meX, dz = target.ball.z - view.meZ;
            double run = Math.Max(0, Court.Hypot(dx, dz) - REACH);
            double ticksToRun = (run / view.meTopSpeed) * TICK_RATE;
            int kl = TicksUntilReach(view, view.meX, view.meZ, 60, LungeZone);
            if (kl >= 0) return kl <= swingAt && ticksToRun > kl ? (kl, In.LUNGE) : ((int, int)?)null;
            int kd = TicksUntilReach(view, view.meX, view.meZ, 60, DiveZone);
            if (kd >= 0 && kd <= swingAt && ticksToRun > kd) return (kd, In.DIVE);
            return null;
        }

        /// <summary>One tick of AI input for `side`. Reads only the CourtView.</summary>
        public static int Input(CourtView view, int side, AiMemory mem)
        {
            mem.ticks += 1;
            if (view.phase == Phase.Serve) return ServeInput(view, side, mem);
            mem.serveAt = -1;
            if (view.phase != Phase.Rally) return Emit(mem, 0, 0);
            bool myTurn = view.practice || view.lastHitter != side;
            if (!myTurn) return WaitInput(view, mem);
            if (mem.seenHitter != view.lastHitter || (view.practice && view.needFront && !mem.seenNeedFront))
            {
                mem.seenHitter = view.lastHitter;
                StartAnswer(view, mem);
            }
            mem.seenNeedFront = view.needFront;
            if (mem.ticks < mem.reactAt) return Emit(mem, 0, 0);
            var target = PredictIntercept(view, view.meX, view.meZ);
            if (!target.HasValue) return Emit(mem, MoveBits(view.meX, view.meZ, Court.T_X, Court.T_Z, 0.3), 0);
            var t = target.Value;
            if (mem.plan == -1)
            {
                double dx = t.ball.x - view.meX, dz = t.ball.z - view.meZ;
                double need = (Math.Sqrt(dx * dx + dz * dz) / view.meTopSpeed) * TICK_RATE;
                double pressure = Math.Max(0, Math.Min(1, (need - t.k * 0.5) / Math.Max(1, t.k)));
                double extra = pressure * mem.profile.timingErr * 2.2;
                mem.swingErr += JsMath.Round(mem.rng.Range(-extra, extra));
                mem.plan = -2;
            }
            if (view.meSwinging) return Emit(mem, mem.plan >= 0 ? mem.plan & ~In.EDGE_BITS : 0, 0);
            double standX = t.ball.x + (t.ball.x < COURT_W / 2 ? 0.5 : -0.5) + mem.aimX;
            double standZ = t.ball.z + 0.3 + mem.aimZ;
            int move = mem.rng.Next() <= mem.profile.duty ? MoveBits(view.meX, view.meZ, standX, standZ, 0.08) : 0;
            double swingAt = SWING_SWEET + mem.swingErr;
            var reach = ReachKeyFor(view, t, swingAt);
            if (reach.HasValue && reach.Value.k <= swingAt && reach.Value.k >= SWING_ACTIVE_FROM)
            {
                if (mem.plan < 0) mem.plan = MaybeVariant(ChooseShot(view, mem, t.ball), view, mem, t.ball);
                mem.reachKey = reach.Value.key;
                return Emit(mem, mem.plan & ~In.EDGE_BITS, (mem.plan & In.EDGE_BITS) | reach.Value.key);
            }
            return Emit(mem, move, 0);
        }
    }

    /// <summary>Port of src/sim/autochase.ts.</summary>
    public static class AutoChase
    {
        public const double SPEED_FACTOR = 0.6;
        public const int REACT_TICKS = 24;
        public const double DEAD = 0.2;
        const double LOOKAHEAD = 0.13;
        public static readonly double STAND_OFF = REACH * 0.6;
        public static Spot TSpot => new Spot(Court.T_X, Court.T_Z);

        public static Spot? Target(MatchState s, int side)
        {
            if (s.phase != Phase.Rally) return null;
            var pl = s.players[side];
            bool incoming = s.mode == Mode.Practice || s.ball.lastHitter != side;
            if (!incoming) return TSpot;
            var view = Ai.ViewFor(s, side);
            var hit = Ai.PredictIntercept(view, pl.x, pl.z, view.meTopSpeed * SPEED_FACTOR);
            if (!hit.HasValue) return TSpot;
            var b = hit.Value.ball;
            double dx = pl.x - b.x, dz = pl.z - b.z;
            double d = Court.Hypot(dx, dz);
            if (d <= STAND_OFF) return new Spot(pl.x, pl.z);
            return new Spot(b.x + (dx / d) * STAND_OFF, b.z + (dz / d) * STAND_OFF);
        }

        static int AxisBit(double delta, double v, int plus, int minus)
        {
            if (Math.Abs(delta) < DEAD) return 0;
            if (v * delta > 0 && Math.Abs(delta) <= Math.Abs(v) * LOOKAHEAD) return 0;
            return delta > 0 ? plus : minus;
        }

        public static int Bits(double x, double z, double vx, double vz, Spot target) =>
            AxisBit(target.x - x, vx, In.RIGHT, In.LEFT) | AxisBit(target.z - z, vz, In.BACK, In.FORWARD);
    }
}
