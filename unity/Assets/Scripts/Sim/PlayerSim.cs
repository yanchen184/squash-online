using System;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public struct Spot
    {
        public double x, z;
        public Spot(double x, double z) { this.x = x; this.z = z; }
    }

    /// <summary>What a player knows about the court this tick besides its own input.</summary>
    public struct MoveContext
    {
        public bool myTurn;
        public bool hasOpp;
        public Spot opp;
        public bool rally;
        public Spot? auto;
        public static MoveContext None => new MoveContext { myTurn = true };
    }

    public enum Collide { None, Hard, Brush }

    /// <summary>Port of src/sim/player.ts.</summary>
    public static class PlayerSim
    {
        public static Player Idle(double x, double z, bool active, PlayStyle style = PlayStyle.Allround) =>
            new Player { x = x, z = z, active = active, fore = true, stamina = Stamina.MaxOf(style), style = style };

        public static double SpeedOf(Player pl) => Math.Sqrt(pl.vx * pl.vx + pl.vz * pl.vz);

        static double AngleOf(double dx, double dz) => Math.Atan2(dx, -dz);

        public static double WrapAngle(double a)
        {
            double d = a;
            while (d > Math.PI) d -= 2 * Math.PI;
            while (d < -Math.PI) d += 2 * Math.PI;
            return d;
        }

        static double TurnToward(double from, double to)
        {
            double d = WrapAngle(to - from);
            double o = from + Math.Max(-TURN_RATE, Math.Min(TURN_RATE, d));
            return Math.Atan2(Math.Sin(o), Math.Cos(o));
        }

        public static bool BallOnForehand(Player pl, Vec3 ball)
        {
            double rx = Math.Cos(pl.facing), rz = Math.Sin(pl.facing);
            return (ball.x - pl.x) * rx + (ball.z - pl.z) * rz >= 0;
        }

        static void SteerClear(Player pl, MoveContext ctx)
        {
            Spot from = ctx.hasOpp ? ctx.opp : new Spot(pl.x, pl.z + 1);
            double dx = pl.x - from.x, dz = pl.z - from.z;
            double d = Court.Hypot(dx, dz);
            if (d < 1e-6) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
            pl.vx += (dx * CLEAR_MOVE_SPEED - pl.vx) * 0.45;
            pl.vz += (dz * CLEAR_MOVE_SPEED - pl.vz) * 0.45;
        }

        static void Glide(Player pl, double tx, double tz, double accel, double brake)
        {
            double sp = SpeedOf(pl);
            double want = Court.Hypot(tx, tz);
            double heading = Math.Atan2(pl.vz, pl.vx);
            double err = WrapAngle(Math.Atan2(tz, tx) - heading);
            double step = Math.Max(-GLIDE_TURN, Math.Min(GLIDE_TURN, err));
            double left = Math.Abs(err - step);
            double corner = Math.Min(want, GLIDE_CORNER_SPEED);
            double goal = left < Math.PI / 2 ? Math.Max(corner, want * Math.Cos(left)) : corner;
            double next = sp + (goal - sp) * (goal < sp ? brake : accel);
            pl.vx = Math.Cos(heading + step) * next;
            pl.vz = Math.Sin(heading + step) * next;
        }

        static void Steer(Player pl, int bits, bool locked, MoveContext ctx, double pace)
        {
            if (pl.clearT > 0 && pl.swingT < 0) { pl.skid = 0; SteerClear(pl, ctx); return; }
            if (pl.reach == Reach.Dive && pl.recover > 0) { pl.vx = 0; pl.vz = 0; pl.skid = 0; return; }
            int dx = locked ? 0 : ((bits & In.RIGHT) != 0 ? 1 : 0) - ((bits & In.LEFT) != 0 ? 1 : 0);
            int dz = locked ? 0 : ((bits & In.BACK) != 0 ? 1 : 0) - ((bits & In.FORWARD) != 0 ? 1 : 0);
            bool gliding = (bits & In.GLIDE) != 0 && (dx != 0 || dz != 0);
            if (pl.skid > 0 && !gliding)
            {
                pl.skid -= 1;
                pl.vx *= 1 - SKID_BRAKE * Stamina.Accel(pl.stamina);
                pl.vz *= 1 - SKID_BRAKE * Stamina.Accel(pl.stamina);
                return;
            }
            if (gliding) pl.skid = 0;
            double diag = dx != 0 && dz != 0 ? Math.Sqrt(0.5) : 1;
            double slow = pace * (pl.swingT >= 0 ? SWING_MOVE_FACTOR : 1) * (pl.recover > 0 ? LUNGE_RECOVER_SPEED : 1)
                * Stamina.SpeedFactor(pl.stamina) * Stamina.Style(pl.style).speed;
            double legs = Stamina.Accel(pl.stamina);
            double tx = dx * PLAYER_SPEED * LATERAL_SPEED_FACTOR * slow * diag;
            double tz = dz * PLAYER_SPEED * slow * diag;
            double accel = Math.Min(0.6, PLAYER_ACCEL * (pl.split > 0 ? pl.splitBoost : 1)) * legs;
            bool braking = (dx == 0 && dz == 0) || tx * pl.vx + tz * pl.vz < 0;
            if (gliding && braking && SpeedOf(pl) >= GLIDE_MIN_SPEED) { Glide(pl, tx, tz, accel, SKID_BRAKE * legs); return; }
            if (braking && !gliding && SpeedOf(pl) > SKID_SPEED)
            {
                pl.skid = (int)SKID_TICKS - 1;
                pl.vx *= 1 - SKID_BRAKE * legs;
                pl.vz *= 1 - SKID_BRAKE * legs;
                return;
            }
            double k = braking ? PLAYER_BRAKE * legs : accel;
            pl.vx += (tx - pl.vx) * k;
            pl.vz += (tz - pl.vz) * k;
        }

        static void AdvanceSwing(Player pl, int bits, Vec3 ball)
        {
            var key = In.PressedShotKey(bits, pl.prevBits);
            bool grounded = pl.reach == Reach.Dive && pl.recover > 0;
            if (pl.swingT >= 0)
            {
                pl.swingT += 1;
                if (pl.swingT > SWING_TICKS) { pl.swingT = -1; pl.serving = false; pl.cooldown = (int)SWING_COOLDOWN; }
            }
            else if (pl.cooldown > 0) pl.cooldown -= 1;
            else if (key.HasValue && !grounded)
            {
                pl.swingT = 0;
                pl.key = key.Value;
                pl.variantHeld = (bits & In.VARIANT) != 0;
                pl.swingHit = false;
                pl.serving = false;
                pl.fore = BallOnForehand(pl, ball);
            }
        }

        static bool FootworkKeys(Player pl, int bits, MoveContext ctx)
        {
            bool cleared = false;
            if (In.Pressed(bits, pl.prevBits, In.LUNGE))
            {
                if (ctx.myTurn) pl.lungeArm = (int)LUNGE_ARM_TICKS;
                else if (ctx.rally && pl.clearT == 0 && pl.recover == 0)
                {
                    pl.clearT = (int)CLEAR_TICKS;
                    pl.stamina = Math.Max(0, pl.stamina - STAMINA_CLEAR_COST);
                    cleared = true;
                }
            }
            if (In.Pressed(bits, pl.prevBits, In.DIVE) && ctx.myTurn) pl.diveArm = (int)DIVE_ARM_TICKS;
            return cleared;
        }

        static void UpdateTimers(Player pl, MoveContext ctx)
        {
            if (pl.recover > 0) pl.recover -= 1;
            if (pl.lungeArm > 0) pl.lungeArm -= 1;
            if (pl.diveArm > 0) pl.diveArm -= 1;
            if (pl.clearT > 0) pl.clearT -= 1;
            if (pl.split > 0) pl.split -= 1;
            double speed = SpeedOf(pl);
            pl.settle = speed < SETTLE_SPEED ? Math.Min((int)SETTLE_FULL, pl.settle + 1) : 0;
            if (!ctx.rally) return;
            double next = pl.stamina + Stamina.RallyDelta(pl.style, speed, pl.x, pl.z);
            pl.stamina = Math.Max(0, Math.Min(Stamina.MaxOf(pl.style), next));
        }

        public static void SplitStep(Player pl)
        {
            if (pl.settle < SETTLE_MIN) return;
            double t = (pl.settle - SETTLE_MIN) / Math.Max(1, SETTLE_FULL - SETTLE_MIN);
            pl.split = (int)SPLIT_TICKS;
            pl.splitBoost = 1 + (SPLIT_MAX_BOOST - 1) * Math.Max(0, Math.Min(1, 0.4 + 0.6 * t));
        }

        static bool TookControl(Player pl, int bits, MoveContext ctx)
        {
            if ((bits & In.DIRS) != 0 && pl.swingT < 0) return true;
            if ((bits & ~pl.prevBits & In.SHOT_KEYS) != 0) return true;
            return ctx.myTurn && (In.Pressed(bits, pl.prevBits, In.LUNGE) || In.Pressed(bits, pl.prevBits, In.DIVE));
        }

        static int AutoInput(Player pl, int bits, bool locked, MoveContext ctx)
        {
            if (pl.autoWait > 0) pl.autoWait -= 1;
            if (locked || pl.autoOff || pl.autoWait > 0 || (bits & In.AUTO) == 0 || (bits & In.DIRS) != 0 || !ctx.auto.HasValue) return 0;
            return AutoChase.Bits(pl.x, pl.z, pl.vx, pl.vz, ctx.auto.Value);
        }

        /// <summary>One tick of footwork, facing and swing timing. Returns true when the lunge key started a clear-away.</summary>
        public static bool Move(Player pl, int bits, bool locked, Vec3 ball, MoveContext ctx)
        {
            if (TookControl(pl, bits, ctx)) pl.autoOff = true;
            bool cleared = locked ? false : FootworkKeys(pl, bits, ctx);
            int auto = AutoInput(pl, bits, locked, ctx);
            Steer(pl, bits | auto, locked, ctx, auto != 0 ? AutoChase.SPEED_FACTOR : 1);
            UpdateTimers(pl, ctx);
            pl.x = Math.Max(PLAYER_RADIUS, Math.Min(COURT_W - PLAYER_RADIUS, pl.x + pl.vx * DT));
            pl.z = Math.Max(0.6, Math.Min(COURT_L - PLAYER_RADIUS, pl.z + pl.vz * DT));
            bool moving = SpeedOf(pl) > 0.15 && pl.swingT < 0;
            double target = moving ? AngleOf(pl.vx, pl.vz) : AngleOf(ball.x - pl.x, ball.z - pl.z);
            pl.facing = TurnToward(pl.facing, target);
            AdvanceSwing(pl, bits, ball);
            pl.prevBits = bits;
            return cleared;
        }

        public static Collide Separate(Player a, Player b)
        {
            if (!a.active || !b.active) return Collide.None;
            double dx = b.x - a.x, dz = b.z - a.z;
            double d = Math.Sqrt(dx * dx + dz * dz);
            double min = PLAYER_RADIUS * 2;
            if (d >= min) return Collide.None;
            double nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
            double push = (min - d) / 2;
            a.x -= nx * push; a.z -= nz * push;
            b.x += nx * push; b.z += nz * push;
            double closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
            bool hard = closing > COLLIDE_HARD_SPEED;
            double f = hard ? COLLIDE_HARD_FACTOR : COLLIDE_BRUSH_FACTOR;
            foreach (var p in new[] { a, b })
            {
                p.vx *= f; p.vz *= f;
                if (hard) p.stamina = Math.Max(0, p.stamina - STAMINA_COLLIDE_COST);
            }
            return hard ? Collide.Hard : Collide.Brush;
        }

        public static Reach? ReachFor(Player pl, Vec3 ball) => ReachFor(pl.x, pl.z, ball);

        public static Reach? ReachFor(double px, double pz, Vec3 ball)
        {
            double dx = ball.x - px, dz = ball.z - pz;
            double d = Math.Sqrt(dx * dx + dz * dz);
            if (ball.y < REACH_MIN_Y) return null;
            if (d <= REACH && ball.y <= REACH_MAX_Y) return Reach.Normal;
            if (d <= LUNGE_REACH && ball.y <= LUNGE_MAX_Y) return Reach.Lunge;
            if (d <= DIVE_REACH && ball.y <= DIVE_MAX_Y) return Reach.Dive;
            return null;
        }

        public static void CommitReach(Player pl, Vec3 ball, Reach reach)
        {
            pl.reach = reach;
            if (reach == Reach.Normal) return;
            double dx = ball.x - pl.x, dz = ball.z - pl.z;
            double d = Math.Sqrt(dx * dx + dz * dz);
            if (d == 0) d = 1;
            double step = reach == Reach.Dive ? DIVE_STEP : LUNGE_STEP;
            pl.x = Math.Max(PLAYER_RADIUS, Math.Min(COURT_W - PLAYER_RADIUS, pl.x + (dx / d) * step));
            pl.z = Math.Max(0.6, Math.Min(COURT_L - PLAYER_RADIUS, pl.z + (dz / d) * step));
            pl.vx = 0; pl.vz = 0; pl.skid = 0;
            pl.recover = (int)(reach == Reach.Dive ? DIVE_RECOVER_TICKS : LUNGE_RECOVER_TICKS);
            pl.stamina = Math.Max(0, pl.stamina - (reach == Reach.Dive ? STAMINA_DIVE_COST : STAMINA_LUNGE_COST));
            pl.lungeArm = 0; pl.diveArm = 0;
        }

        public static Reach? AllowedReach(Player pl, Vec3 ball, int bits)
        {
            var r = ReachFor(pl, ball);
            if (r == Reach.Lunge) return pl.lungeArm > 0 || pl.diveArm > 0 || (bits & (In.LUNGE | In.DIVE)) != 0 ? Reach.Lunge : (Reach?)null;
            if (r == Reach.Dive) return pl.diveArm > 0 || (bits & In.DIVE) != 0 ? Reach.Dive : (Reach?)null;
            return r;
        }
    }
}
