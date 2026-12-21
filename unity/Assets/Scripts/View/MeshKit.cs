using System;
using System.Collections.Generic;
using UnityEngine;

namespace WallRally.View
{
    /// <summary>Builds a flat-shaded, vertex-coloured mesh where every vertex is bound rigidly to one bone.</summary>
    public sealed class MeshKit
    {
        readonly List<Vector3> verts = new List<Vector3>();
        readonly List<Vector3> normals = new List<Vector3>();
        readonly List<Color> colors = new List<Color>();
        readonly List<BoneWeight> weights = new List<BoneWeight>();
        readonly List<int> tris = new List<int>();

        public int VertexCount => verts.Count;

        /// <summary>Adds one triangle, flipping its winding so the face points away from <paramref name="inside"/>.</summary>
        public void Tri(Vector3 a, Vector3 b, Vector3 c, Color col, int bone, Vector3 inside)
        {
            var n = Vector3.Cross(b - a, c - a);
            if (n.sqrMagnitude < 1e-12f) return;
            if (Vector3.Dot(n, (a + b + c) / 3f - inside) < 0) { (b, c) = (c, b); n = -n; }
            Raw(a, b, c, n.normalized, col, bone);
        }

        /// <summary>Adds a triangle facing both ways, for thin parts such as strings.</summary>
        public void TwoSided(Vector3 a, Vector3 b, Vector3 c, Color col, int bone)
        {
            var n = Vector3.Cross(b - a, c - a).normalized;
            Raw(a, b, c, n, col, bone);
            Raw(a, c, b, -n, col, bone);
        }

        void Raw(Vector3 a, Vector3 b, Vector3 c, Vector3 n, Color col, int bone)
        {
            var w = new BoneWeight { boneIndex0 = bone, weight0 = 1 };
            int i = verts.Count;
            verts.Add(a); verts.Add(b); verts.Add(c);
            for (int k = 0; k < 3; k++) { normals.Add(n); colors.Add(col); weights.Add(w); tris.Add(i + k); }
        }

        public void Quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color col, int bone, Vector3 inside)
        {
            Tri(a, b, c, col, bone, inside);
            Tri(a, c, d, col, bone, inside);
        }

        /// <summary>Elliptic prism from a to b; radii are (across u, across v) at each end, u being the hint projected off the axis.</summary>
        public void Prism(Vector3 a, Vector3 b, Vector2 ra, Vector2 rb, int sides, Color col, int bone, Vector3? hint = null)
        {
            var d = (b - a).normalized;
            var u = Vector3.ProjectOnPlane(hint ?? Vector3.right, d);
            if (u.sqrMagnitude < 1e-6f) u = Vector3.ProjectOnPlane(Vector3.forward, d);
            u.Normalize();
            var v = Vector3.Cross(d, u);
            var inside = (a + b) / 2f;
            var ringA = new Vector3[sides];
            var ringB = new Vector3[sides];
            for (int i = 0; i < sides; i++)
            {
                float t = (i + 0.5f) / sides * Mathf.PI * 2;
                float cs = Mathf.Cos(t), sn = Mathf.Sin(t);
                ringA[i] = a + u * (cs * ra.x) + v * (sn * ra.y);
                ringB[i] = b + u * (cs * rb.x) + v * (sn * rb.y);
            }
            for (int i = 0; i < sides; i++)
            {
                int j = (i + 1) % sides;
                Quad(ringA[i], ringA[j], ringB[j], ringB[i], col, bone, inside);
                if (ra.x > 0) Tri(a, ringA[i], ringA[j], col, bone, inside + d * 0.001f);
                if (rb.x > 0) Tri(b, ringB[i], ringB[j], col, bone, inside - d * 0.001f);
            }
        }

        /// <summary>Lat-long ellipsoid. lowest(longitude) gives the lowest latitude kept (radians), so it can make caps.</summary>
        public void Ellipsoid(Vector3 center, Vector3 radii, int segments, int rings, Color col, int bone, Func<float, float> lowest = null, Vector3? inside = null)
        {
            var c = inside ?? center;
            var grid = new Vector3[segments, rings + 1];
            for (int s = 0; s < segments; s++)
            {
                float lon = (s + 0.5f) / segments * Mathf.PI * 2;
                float low = lowest == null ? -Mathf.PI / 2 : lowest(lon);
                for (int r = 0; r <= rings; r++)
                {
                    float lat = Mathf.PI / 2 - (Mathf.PI / 2 - low) * r / rings;
                    float cl = Mathf.Cos(lat);
                    grid[s, r] = center + new Vector3(Mathf.Sin(lon) * cl * radii.x, Mathf.Sin(lat) * radii.y, Mathf.Cos(lon) * cl * radii.z);
                }
            }
            for (int s = 0; s < segments; s++)
            {
                int n = (s + 1) % segments;
                for (int r = 0; r < rings; r++)
                {
                    if (r == 0) Tri(grid[s, 0], grid[s, 1], grid[n, 1], col, bone, c);
                    else Quad(grid[s, r], grid[s, r + 1], grid[n, r + 1], grid[n, r], col, bone, c);
                }
            }
        }

        public void Box(Vector3 center, Vector3 size, Quaternion rot, Color col, int bone)
        {
            var h = size / 2;
            var p = new Vector3[8];
            for (int i = 0; i < 8; i++)
                p[i] = center + rot * new Vector3((i & 1) == 0 ? -h.x : h.x, (i & 2) == 0 ? -h.y : h.y, (i & 4) == 0 ? -h.z : h.z);
            Quad(p[0], p[1], p[3], p[2], col, bone, center);
            Quad(p[4], p[5], p[7], p[6], col, bone, center);
            Quad(p[0], p[1], p[5], p[4], col, bone, center);
            Quad(p[2], p[3], p[7], p[6], col, bone, center);
            Quad(p[0], p[2], p[6], p[4], col, bone, center);
            Quad(p[1], p[3], p[7], p[5], col, bone, center);
        }

        public Mesh ToMesh(string name, Matrix4x4[] bindposes)
        {
            var m = new Mesh { name = name };
            m.SetVertices(verts);
            m.SetNormals(normals);
            m.SetColors(colors);
            m.boneWeights = weights.ToArray();
            m.SetTriangles(tris, 0);
            m.bindposes = bindposes;
            m.RecalculateBounds();
            return m;
        }
    }
}
