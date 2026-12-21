using UnityEngine;

namespace WallRally.View
{
    public enum HairStyle { Messy, Short, Bowl, SideSwept }
    public enum TrimStyle { ZipJacket, ChestBand, SleeveStripes, Collar }

    /// <summary>Body proportions and colours of one roster character, read off its pixel-art sheet (assets/art/players at the repo root).</summary>
    public sealed class CharacterLook
    {
        public string id;
        /// <summary>Standing height to the top of the hair, metres.</summary>
        public float height;
        /// <summary>Width multiplier for torso, hips and limbs.</summary>
        public float build;
        public HairStyle hairStyle;
        public TrimStyle trim;
        public bool longSleeves, glasses, wristband;
        public Color skin, hair, shirt, accent, shorts, socks, shoes, racket;

        public static CharacterLook Of(string id)
        {
            switch (id)
            {
                case "baobo":
                    return new CharacterLook
                    {
                        id = id, height = 1.72f, build = 0.94f, hairStyle = HairStyle.Messy, trim = TrimStyle.ZipJacket, glasses = true,
                        skin = Hex(0xeebb88), hair = Hex(0x17161f), shirt = Hex(0xaea2ae), accent = Hex(0xc8e82a),
                        shorts = Hex(0x3a3448), socks = Hex(0xf0f0f0), shoes = Hex(0xc8e82a), racket = Hex(0xc8e82a),
                    };
                case "jimmy":
                    return new CharacterLook
                    {
                        id = id, height = 1.74f, build = 0.95f, hairStyle = HairStyle.Bowl, trim = TrimStyle.SleeveStripes, longSleeves = true,
                        skin = Hex(0xf2c48a), hair = Hex(0x16151e), shirt = Hex(0x22386a), accent = Hex(0x22b4d4),
                        shorts = Hex(0x232326), socks = Hex(0xe6e6e6), shoes = Hex(0x2a66b8), racket = Hex(0x22b4d4),
                    };
                case "xiaobai":
                    return new CharacterLook
                    {
                        id = id, height = 1.80f, build = 1.16f, hairStyle = HairStyle.SideSwept, trim = TrimStyle.Collar, wristband = true,
                        skin = Hex(0xdfa060), hair = Hex(0x101018), shirt = Hex(0x2c2c30), accent = Hex(0xd8601a),
                        shorts = Hex(0x2e2e26), socks = Hex(0xf0e0c0), shoes = Hex(0xd8601a), racket = Hex(0xe07020),
                    };
                default:
                    return new CharacterLook
                    {
                        id = "dada", height = 1.78f, build = 1.04f, hairStyle = HairStyle.Short, trim = TrimStyle.ChestBand, wristband = true,
                        skin = Hex(0xe2a664), hair = Hex(0x15141f), shirt = Hex(0xf2f2ee), accent = Hex(0xf2d232),
                        shorts = Hex(0x4a4a58), socks = Hex(0xf0f0f0), shoes = Hex(0xe8e4c8), racket = Hex(0xf2d232),
                    };
            }
        }

        static Color Hex(int rgb) => new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f);
    }
}
