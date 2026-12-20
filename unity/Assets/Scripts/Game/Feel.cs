using WallRally.Sim;

namespace WallRally.Game
{
    public struct Impact
    {
        public int stopFrames;
        public float shake, shakeMs;
        public Impact(int f, float s, float ms) { stopFrames = f; shake = s; shakeMs = ms; }
    }

    /// <summary>Hit-stop, shake and callouts; ports of src/render/impact.ts and src/game/shotcall.ts.</summary>
    public static class Feel
    {
        public const int MaxStopFrames = 7;
        public const double FrontHardSpeed = 16;
        public static readonly Impact Front = new Impact(0, 0.02f, 110);

        public enum Stroke { Kill, Overhead, Drive, Boast, Rboast, Volley, Lob, Drop }

        public static Stroke StrokeOf(ShotKey key, SimEvent e)
        {
            if (e.overhead) return Stroke.Overhead;
            if (e.volley) return Stroke.Volley;
            switch (key)
            {
                case ShotKey.Kill: return Stroke.Kill;
                case ShotKey.Boast: return Stroke.Boast;
                case ShotKey.Rboast: return Stroke.Rboast;
                case ShotKey.Lob: return Stroke.Lob;
                case ShotKey.Drop: return Stroke.Drop;
                default: return Stroke.Drive;
            }
        }

        public static bool Heavy(Stroke s) => s == Stroke.Kill || s == Stroke.Overhead;

        static Impact Base(Stroke s)
        {
            switch (s)
            {
                case Stroke.Kill: return new Impact(6, 0.08f, 180);
                case Stroke.Overhead: return new Impact(5, 0.07f, 170);
                case Stroke.Drive: return new Impact(3, 0.035f, 140);
                case Stroke.Boast:
                case Stroke.Rboast: return new Impact(2, 0.025f, 120);
                case Stroke.Volley:
                case Stroke.Lob: return new Impact(1, 0, 0);
                default: return new Impact(0, 0, 0);
            }
        }

        public static Impact HitImpact(SimEvent e, Stroke stroke, int me)
        {
            if (e.shot == ShotType.Serve) return default;
            var b = Base(stroke);
            int bonus = e.quality == Quality.Perfect ? 1 : e.quality == Quality.Loose ? -2 : 0;
            int reach = e.reach == Reach.Dive ? -1 : 0;
            int frames = b.stopFrames == 0 ? 0 : System.Math.Max(0, System.Math.Min(MaxStopFrames, b.stopFrames + bonus + reach));
            float scale = (e.quality == Quality.Loose ? 0.5f : 1f) * (e.side == me ? 1f : 0.6f);
            return new Impact(frames, b.shake * scale, b.shakeMs);
        }

        public static string CallText(ShotType shot, Variant v)
        {
            switch (v)
            {
                case Variant.Slice: return "切削！";
                case Variant.Disguise: return "假短球！";
                case Variant.Smash: return "跳殺！";
                case Variant.Deception: return "欺敵！";
            }
            switch (shot)
            {
                case ShotType.Serve: return null;
                case ShotType.Drop: return "短球！";
                case ShotType.Lob: return "高球！";
                case ShotType.Kill: return "殺球！";
                case ShotType.Boast: return "反角！";
                case ShotType.Rboast: return "逆反角！";
                case ShotType.Bwboast: return "後牆！";
                case ShotType.Retrieve: return "救球！";
                default: return "抽球！";
            }
        }

        public static bool CallHeavy(ShotType shot, Variant v) => shot == ShotType.Kill || v == Variant.Smash;
    }
}
