namespace WallRally.Sim
{
    /// <summary>mulberry32, same bit operations as src/sim/rng.ts.</summary>
    public static class Rng
    {
        public static double Next(ref uint state)
        {
            uint s = unchecked(state + 0x6d2b79f5u);
            uint t = s;
            t = unchecked((t ^ (t >> 15)) * (t | 1u));
            t ^= unchecked(t + (t ^ (t >> 7)) * (t | 61u));
            state = s;
            return (t ^ (t >> 14)) / 4294967296.0;
        }

        public static double Range(ref uint state, double min, double max) => min + (max - min) * Next(ref state);
    }
}

namespace WallRally.Sim
{
    /// <summary>Mutable wrapper, same as the Rng class in src/sim/rng.ts.</summary>
    public sealed class RngBox
    {
        public uint state;
        public RngBox(uint seed) { state = seed; }
        public double Next() => Rng.Next(ref state);
        public double Range(double min, double max) => min + (max - min) * Next();
    }

    public static class JsMath
    {
        /// <summary>JavaScript Math.round: halves round toward +infinity.</summary>
        public static double Round(double x) => System.Math.Floor(x + 0.5);
    }
}
