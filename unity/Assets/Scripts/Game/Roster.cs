using System;
using WallRally.Sim;

namespace WallRally.Game
{
    public sealed class Character
    {
        public string id, name, styleLabel, color;
        public PlayStyle style;
    }

    /// <summary>The four characters and their 1-10 ratings; port of src/game/characters.ts and src/game/ratings.ts.</summary>
    public static class Roster
    {
        public static readonly Character[] All =
        {
            new Character { id = "baobo", name = "包柏", style = PlayStyle.Speed, styleLabel = "速度型", color = "#B6F23A" },
            new Character { id = "dada", name = "達達", style = PlayStyle.Allround, styleLabel = "全能型", color = "#F5C21B" },
            new Character { id = "jimmy", name = "吉米", style = PlayStyle.Control, styleLabel = "控球型", color = "#3FC4E8" },
            new Character { id = "xiaobai", name = "小白", style = PlayStyle.Power, styleLabel = "力量型", color = "#FF5A1F" },
        };

        public static Character Of(string id) => Array.Find(All, c => c.id == id) ?? All[1];

        static double PowerScale(PlayStyle s) =>
            s == PlayStyle.Power ? 1.25 : s == PlayStyle.Speed ? 0.9 : s == PlayStyle.Control ? 0.85 : 1;

        static int Score(double ratio, double gain) =>
            (int)Math.Max(1, Math.Min(10, Math.Round(6 + gain * (ratio - 1), MidpointRounding.AwayFromZero)));

        /// <summary>速度, 力量, 準度, 體力.</summary>
        public static int[] Ratings(PlayStyle s)
        {
            var st = Stamina.Style(s);
            return new[]
            {
                Score(st.speed, 20),
                Score(PowerScale(s) / st.heavyHit, 6),
                Score(1 / Accuracy.SpreadControl(s), 6),
                Score(st.max / C.STAMINA_MAX * st.regen / st.runDrain, 8),
            };
        }
    }
}
