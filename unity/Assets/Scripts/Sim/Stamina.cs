using System;
using static WallRally.Sim.C;

namespace WallRally.Sim
{
    public enum HitWeight { Heavy, Medium, Light }

    public sealed class StaminaStyle
    {
        public double max, speed, runDrain, regen, heavyHit, lightHit;
    }

    /// <summary>Port of src/sim/stamina.ts.</summary>
    public static class Stamina
    {
        static readonly StaminaStyle Allround = new StaminaStyle { max = STAMINA_MAX, speed = 1, runDrain = 1, regen = 1, heavyHit = 1, lightHit = 1 };
        static readonly StaminaStyle PowerS = new StaminaStyle { max = 115, speed = 0.9, runDrain = 1, regen = 1, heavyHit = 0.85, lightHit = 1 };
        static readonly StaminaStyle SpeedS = new StaminaStyle { max = STAMINA_MAX, speed = 1.1, runDrain = 1.12, regen = 1, heavyHit = 1, lightHit = 1 };
        static readonly StaminaStyle ControlS = new StaminaStyle { max = STAMINA_MAX, speed = 1, runDrain = 1, regen = 1.12, heavyHit = 1, lightHit = 0.88 };

        public static StaminaStyle Style(PlayStyle s)
        {
            switch (s)
            {
                case PlayStyle.Power: return PowerS;
                case PlayStyle.Speed: return SpeedS;
                case PlayStyle.Control: return ControlS;
                default: return Allround;
            }
        }

        public static double MaxOf(PlayStyle s) => Style(s).max;

        static double Legs(double stamina, double atZero)
        {
            if (stamina >= STAMINA_LOW) return 1;
            return atZero + (1 - atZero) * Math.Max(0, stamina) / STAMINA_LOW;
        }

        public static double SpeedFactor(double stamina) => Legs(stamina, STAMINA_SPEED_AT_ZERO);
        public static double Accel(double stamina) => Legs(stamina, STAMINA_ACCEL_AT_ZERO);
        public static double Window(double stamina) => Legs(stamina, STAMINA_WINDOW_AT_ZERO);
        public static double TopSpeed(PlayStyle style, double stamina) => PLAYER_SPEED * Style(style).speed * SpeedFactor(stamina);

        public static double RallyDelta(PlayStyle style, double speed, double x, double z)
        {
            var st = Style(style);
            if (speed < STAMINA_REST_SPEED)
            {
                bool onT = Court.Hypot(x - Court.T_X, z - Court.T_Z) <= STAMINA_T_RADIUS;
                return STAMINA_RALLY_REGEN * st.regen * (onT ? STAMINA_T_BONUS : 1);
            }
            double reference = PLAYER_SPEED * LATERAL_SPEED_FACTOR * st.speed;
            double f = Math.Min(1.5, speed / reference);
            return -STAMINA_RUN_DRAIN * st.runDrain * f;
        }

        public static double RestGain(PlayStyle style, double stamina)
        {
            double missing = Math.Max(0, MaxOf(style) - stamina);
            return (STAMINA_REST_REGEN + STAMINA_REST_RECOVER * missing) * Style(style).regen;
        }

        public static HitWeight WeightOf(ShotType type, bool overhead, Variant variant)
        {
            if (type == ShotType.Kill || overhead || variant == Variant.Smash) return HitWeight.Heavy;
            if (type == ShotType.Drop || type == ShotType.Lob || type == ShotType.Boast || type == ShotType.Rboast || type == ShotType.Bwboast || type == ShotType.Serve) return HitWeight.Light;
            return HitWeight.Medium;
        }

        public static double ShotCost(PlayStyle style, HitWeight weight, double power = 1)
        {
            var st = Style(style);
            double b = weight == HitWeight.Heavy ? STAMINA_HIT_HEAVY * st.heavyHit
                : weight == HitWeight.Light ? STAMINA_HIT_LIGHT * st.lightHit
                : STAMINA_HIT_MEDIUM;
            return b * Math.Max(0, power);
        }
    }
}
