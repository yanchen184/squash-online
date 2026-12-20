using UnityEngine;

namespace WallRally.View
{
    /// <summary>Procedural meshes used by the court and markers.</summary>
    public static class Meshes
    {
        /// <summary>A flat disc of radius 1 in the XZ plane.</summary>
        public static Mesh Disc(int segments = 32)
        {
            var v = new Vector3[segments + 1];
            var t = new int[segments * 3];
            for (int i = 0; i < segments; i++)
            {
                float a = i * Mathf.PI * 2 / segments;
                v[i + 1] = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a));
                t[i * 3] = 0; t[i * 3 + 1] = (i + 1) % segments + 1; t[i * 3 + 2] = i + 1;
            }
            return Build(v, t);
        }

        /// <summary>A UV sphere of radius 0.5 centred on the origin.</summary>
        public static Mesh Sphere(int rings = 10, int segments = 16)
        {
            var v = new Vector3[(rings + 1) * (segments + 1)];
            for (int r = 0; r <= rings; r++)
            {
                float lat = Mathf.PI * r / rings;
                for (int s = 0; s <= segments; s++)
                {
                    float lon = Mathf.PI * 2 * s / segments;
                    v[r * (segments + 1) + s] = 0.5f * new Vector3(Mathf.Sin(lat) * Mathf.Cos(lon), Mathf.Cos(lat), Mathf.Sin(lat) * Mathf.Sin(lon));
                }
            }
            var t = new int[rings * segments * 6];
            int k = 0;
            for (int r = 0; r < rings; r++)
                for (int s = 0; s < segments; s++)
                {
                    int a = r * (segments + 1) + s, b = a + segments + 1;
                    t[k++] = a; t[k++] = a + 1; t[k++] = b;
                    t[k++] = a + 1; t[k++] = b + 1; t[k++] = b;
                }
            return Build(v, t);
        }

        /// <summary>A flat ring between radius inner and 1 in the XZ plane.</summary>
        public static Mesh Ring(float inner, int segments = 48)
        {
            var v = new Vector3[segments * 2];
            var t = new int[segments * 6];
            for (int i = 0; i < segments; i++)
            {
                float a = i * Mathf.PI * 2 / segments;
                var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a));
                v[i * 2] = d * inner; v[i * 2 + 1] = d;
                int n = (i + 1) % segments;
                int o = i * 6;
                t[o] = i * 2; t[o + 1] = n * 2; t[o + 2] = i * 2 + 1;
                t[o + 3] = i * 2 + 1; t[o + 4] = n * 2; t[o + 5] = n * 2 + 1;
            }
            return Build(v, t);
        }

        /// <summary>A quad through four corners given in order; both sides are drawn.</summary>
        public static Mesh Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector2 uvScale)
        {
            var m = new Mesh();
            m.vertices = new[] { a, b, c, d };
            m.uv = new[] { new Vector2(0, 0), new Vector2(uvScale.x, 0), new Vector2(uvScale.x, uvScale.y), new Vector2(0, uvScale.y) };
            m.triangles = new[] { 0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2 };
            m.RecalculateBounds();
            return m;
        }

        /// <summary>
        /// One arrow, tip at the origin pointing toward -x, extruded up by depth.
        /// Submesh 0 is the top face, submesh 1 the sides.
        /// </summary>
        public static Mesh ArrowPrism(float depth)
        {
            var outline = new[]
            {
                new Vector2(0, 0), new Vector2(0.2f, 0.17f), new Vector2(0.2f, 0.07f), new Vector2(0.38f, 0.07f),
                new Vector2(0.38f, -0.07f), new Vector2(0.2f, -0.07f), new Vector2(0.2f, -0.17f),
            };
            var v = new System.Collections.Generic.List<Vector3>();
            foreach (var o in outline) v.Add(new Vector3(o.x, depth, o.y));
            var top = new System.Collections.Generic.List<int> { 0, 1, 6, 0, 6, 1, 2, 3, 4, 2, 4, 5, 2, 4, 3, 2, 5, 4, 1, 2, 5, 1, 5, 6, 1, 5, 2, 1, 6, 5 };
            var sides = new System.Collections.Generic.List<int>();
            int n = outline.Length;
            for (int i = 0; i < n; i++)
            {
                var a = outline[i]; var b = outline[(i + 1) % n];
                int k = v.Count;
                v.Add(new Vector3(a.x, depth, a.y)); v.Add(new Vector3(b.x, depth, b.y));
                v.Add(new Vector3(b.x, 0, b.y)); v.Add(new Vector3(a.x, 0, a.y));
                sides.AddRange(new[] { k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2 });
            }
            var m = new Mesh { vertices = v.ToArray(), subMeshCount = 2 };
            m.SetTriangles(top, 0);
            m.SetTriangles(sides, 1);
            m.RecalculateBounds();
            return m;
        }

        static Mesh Build(Vector3[] v, int[] t)
        {
            var m = new Mesh { vertices = v, triangles = t };
            m.RecalculateBounds();
            return m;
        }
    }
}
