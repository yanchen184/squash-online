using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>Builds the club court: textured floor and walls, red lines, tin, back glass.</summary>
    public static class CourtArt
    {
        const float WallH = 5.6f;
        const float GlassH = 2.8f;
        const float LineW = (float)C.LINE_W;
        static readonly Color Line = Hex(0xd8342c);
        static readonly Color WallTint = Hex(0xfff6e8);
        static readonly Color GlassTint = new Color(0.81f, 0.91f, 0.95f, 0.12f);
        public static readonly Color Background = Hex(0x2a1d16);

        public static GameObject Build(Mats mats, Transform parent)
        {
            var root = new GameObject("Court");
            root.transform.SetParent(parent, false);
            float w = (float)C.COURT_W, l = (float)C.COURT_L;
            var floorTex = Resources.Load<Texture2D>("Court/club-floor");
            var wallTex = Resources.Load<Texture2D>("Court/club-wall");
            var floor = mats.Textured(floorTex, new Vector2(2, 3), Color.white);
            var wall = mats.Textured(wallTex, new Vector2(2, 1), WallTint);
            var sideWall = mats.Textured(wallTex, new Vector2(3, 1), WallTint * 0.88f);
            var line = mats.Solid(Line);

            Plane(root, "floor", floor, P(0, 0, 0), P(w, 0, 0), P(w, 0, l), P(0, 0, l));
            Plane(root, "front-wall", wall, P(0, 0, 0), P(w, 0, 0), P(w, WallH, 0), P(0, WallH, 0));
            Plane(root, "left-wall", sideWall, P(0, 0, l), P(0, 0, 0), P(0, WallH, 0), P(0, WallH, l));
            Plane(root, "right-wall", sideWall, P(w, 0, 0), P(w, 0, l), P(w, WallH, l), P(w, WallH, 0));

            float s = (float)C.SHORT_LINE, box = (float)C.BOX, cx = (float)C.CENTER_X;
            FloorLine(root, line, 0, s, w, s);
            FloorLine(root, line, cx, s, cx, l);
            FloorLine(root, line, box, s, box, s + box);
            FloorLine(root, line, w - box, s, w - box, s + box);
            FloorLine(root, line, 0, s + box, box, s + box);
            FloorLine(root, line, w - box, s + box, w, s + box);

            float tin = (float)C.TIN;
            Plane(root, "tin", mats.Solid(Hex(0x8a2420)), P(0, 0, 0.004f), P(w, 0, 0.004f), P(w, tin, 0.004f), P(0, tin, 0.004f));
            WallLine(root, line, tin - LineW, 0.006f);
            WallLine(root, line, (float)C.SERVICE_LINE - LineW, 0.006f);
            WallLine(root, line, (float)C.FRONT_OUT, 0.006f);
            SideOut(root, line, 0.006f);
            SideOut(root, line, w - 0.006f);

            var glass = mats.Clear(GlassTint, -10);
            Plane(root, "back-glass", glass, P(0, 0, l), P(w, 0, l), P(w, GlassH, l), P(0, GlassH, l));
            Plane(root, "back-out", mats.Clear(new Color(Line.r, Line.g, Line.b, 0.6f), -9),
                P(0, (float)C.BACK_OUT, l - 0.006f), P(w, (float)C.BACK_OUT, l - 0.006f),
                P(w, (float)C.BACK_OUT + LineW, l - 0.006f), P(0, (float)C.BACK_OUT + LineW, l - 0.006f));
            return root;
        }

        static Vector3 P(float x, float y, float z) => World.Of(x, y, z);

        static void FloorLine(GameObject root, Material m, float x0, float z0, float x1, float z1)
        {
            float hx = x0 == x1 ? LineW / 2 : 0, hz = z0 == z1 ? LineW / 2 : 0;
            const float y = 0.004f;
            Plane(root, "line", m, P(x0 - hx, y, z0 - hz), P(x1 + hx, y, z0 - hz), P(x1 + hx, y, z1 + hz), P(x0 - hx, y, z1 + hz));
        }

        static void WallLine(GameObject root, Material m, float bottom, float z)
        {
            float w = (float)C.COURT_W;
            Plane(root, "line", m, P(0, bottom, z), P(w, bottom, z), P(w, bottom + LineW, z), P(0, bottom + LineW, z));
        }

        static void SideOut(GameObject root, Material m, float x)
        {
            float l = (float)C.COURT_L, f = (float)C.FRONT_OUT, b = (float)C.BACK_OUT;
            Plane(root, "line", m, P(x, f, 0), P(x, b, l), P(x, b + LineW, l), P(x, f + LineW, 0));
        }

        static void Plane(GameObject root, string name, Material m, Vector3 a, Vector3 b, Vector3 c, Vector3 d)
        {
            var go = new GameObject(name);
            go.transform.SetParent(root.transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = Meshes.Quad(a, b, c, d, Vector2.one);
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = m;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            r.receiveShadows = false;
        }

        public static Color Hex(int rgb) =>
            new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, 1);
    }
}
