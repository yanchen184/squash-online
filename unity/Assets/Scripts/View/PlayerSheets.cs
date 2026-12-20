using System;
using System.Collections.Generic;
using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    [Serializable]
    public sealed class SheetStateMeta
    {
        public string name;
        public int frames;
        public int fps;
        public bool loop;
        public string[] rows;
    }

    [Serializable]
    public sealed class SheetMeta
    {
        public int cellWidth;
        public int cellHeight;
        public float anchorX;
        public float anchorY;
        public float pixelsPerMeter;
        public SheetStateMeta[] states;
    }

    /// <summary>One frame to draw: the sprite and whether it is mirrored from the opposite side.</summary>
    public readonly struct FrameRef
    {
        public readonly Sprite sprite;
        public readonly bool mirrored;
        public FrameRef(Sprite sprite, bool mirrored) { this.sprite = sprite; this.mirrored = mirrored; }
    }

    /// <summary>A character's sprite sheets loaded from Resources/Players/&lt;id&gt; (written by tools/art/convert.py).</summary>
    public sealed class PlayerSheets
    {
        public static readonly string[] StateNames = { "idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected" };

        readonly Dictionary<string, SheetStateMeta> meta = new Dictionary<string, SheetStateMeta>();
        readonly Dictionary<string, Sprite[]> sprites = new Dictionary<string, Sprite[]>();
        public readonly SheetMeta table;

        public PlayerSheets(string id)
        {
            var json = Resources.Load<TextAsset>("Players/" + id);
            if (json == null) throw new InvalidOperationException("Missing sprite table Players/" + id);
            table = JsonUtility.FromJson<SheetMeta>(json.text);
            foreach (var st in table.states)
            {
                var tex = Resources.Load<Texture2D>("Players/" + id + "/" + st.name);
                if (tex == null) throw new InvalidOperationException("Missing sheet Players/" + id + "/" + st.name);
                meta[st.name] = st;
                var pivot = new Vector2(table.anchorX / table.cellWidth, 1f - table.anchorY / table.cellHeight);
                for (int r = 0; r < st.rows.Length; r++)
                {
                    var frames = new Sprite[st.frames];
                    for (int i = 0; i < st.frames; i++)
                    {
                        var rect = new Rect(i * table.cellWidth, tex.height - (r + 1) * table.cellHeight, table.cellWidth, table.cellHeight);
                        frames[i] = Sprite.Create(tex, rect, pivot, table.pixelsPerMeter, 0, SpriteMeshType.FullRect);
                    }
                    sprites[st.name + "/" + st.rows[r]] = frames;
                }
            }
        }

        public SheetStateMeta State(string name) => meta[name];

        /// <summary>The frame for a state and facing; a missing left or right row mirrors the other side.</summary>
        public FrameRef Frame(string state, string facing, int index)
        {
            if (sprites.TryGetValue(state + "/" + facing, out var row)) return new FrameRef(row[Mathf.Clamp(index, 0, row.Length - 1)], false);
            string other = facing == "left" ? "right" : facing == "right" ? "left" : "back";
            if (sprites.TryGetValue(state + "/" + other, out row)) return new FrameRef(row[Mathf.Clamp(index, 0, row.Length - 1)], other != "back");
            return new FrameRef(sprites["idle/back"][0], false);
        }

        public static string NameOf(AnimState a) => StateNames[(int)a];
    }
}
