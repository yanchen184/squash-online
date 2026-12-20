namespace WallRally.Sim
{
    /// <summary>Port of src/sim/input.ts.</summary>
    public static class In
    {
        public const int FORWARD = 1, BACK = 2, LEFT = 4, RIGHT = 8, SWING = 16, DROP = 32, LOB = 64, KILL = 128;
        public const int BOAST = 256, RBOAST = 512, VARIANT = 1024, LUNGE = 2048, DIVE = 4096;
        public const int WOBBLE_SHIFT = 13;
        public const int WOBBLE = 3 << WOBBLE_SHIFT;
        public const int AUTO = 32768, GLIDE = 65536, MASK = 131071;
        public const int DIRS = FORWARD | BACK | LEFT | RIGHT;
        public const int SHOT_KEYS = SWING | DROP | LOB | KILL | BOAST | RBOAST;
        public const int EDGE_BITS = SHOT_KEYS | LUNGE | DIVE;

        static readonly ShotKey[] KeyOrder = { ShotKey.Drive, ShotKey.Drop, ShotKey.Lob, ShotKey.Kill, ShotKey.Boast, ShotKey.Rboast };

        public static int KeyBit(ShotKey k)
        {
            switch (k)
            {
                case ShotKey.Drive: return SWING;
                case ShotKey.Drop: return DROP;
                case ShotKey.Lob: return LOB;
                case ShotKey.Kill: return KILL;
                case ShotKey.Boast: return BOAST;
                default: return RBOAST;
            }
        }

        public static ShotKey? PressedShotKey(int bits, int prevBits)
        {
            int rising = bits & ~prevBits & SHOT_KEYS;
            if (rising == 0) return null;
            foreach (var k in KeyOrder) if ((rising & KeyBit(k)) != 0) return k;
            return null;
        }

        public static bool Pressed(int bits, int prevBits, int bit) => (bits & bit) != 0 && (prevBits & bit) == 0;
    }
}
