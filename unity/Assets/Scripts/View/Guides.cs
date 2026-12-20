using System.Collections.Generic;
using UnityEngine;
using WallRally.Control;

namespace WallRally.View
{
    /// <summary>One side's shot guide: landing circle, front-wall point and flight arc (src/render/guides.ts, tin cells omitted).</summary>
    public sealed class ShotGuide
    {
        const float MinRadius = 0.08f;
        readonly GameObject circle, wall;
        readonly LineRenderer arc;

        public ShotGuide(Mats mats, Transform parent, Color mark, Color arcColor, string name)
        {
            var root = new GameObject(name).transform;
            root.SetParent(parent, false);
            circle = new GameObject("circle");
            circle.transform.SetParent(root, false);
            Child(circle, "fill", Meshes.Disc(40), mats.Clear(new Color(mark.r, mark.g, mark.b, 0.22f), 4));
            Child(circle, "rim", Meshes.Ring(0.88f, 48), mats.Clear(new Color(mark.r, mark.g, mark.b, 0.9f), 5));
            wall = new GameObject("wall-point");
            wall.transform.SetParent(root, false);
            var dot = Child(wall, "dot", Meshes.Disc(20), mats.Clear(new Color(mark.r, mark.g, mark.b, 0.85f), 5));
            dot.transform.localRotation = Quaternion.Euler(-90, 0, 0);
            dot.transform.localScale = Vector3.one * 0.09f;
            var go = new GameObject("arc");
            go.transform.SetParent(root, false);
            arc = go.AddComponent<LineRenderer>();
            arc.sharedMaterial = mats.Clear(new Color(arcColor.r, arcColor.g, arcColor.b, 0.55f), 4);
            arc.widthMultiplier = 0.025f;
            arc.numCapVertices = 2;
            arc.useWorldSpace = true;
            Show(null);
        }

        /// <summary>The landing circle on the floor, when shown.</summary>
        public bool Shown => circle.activeSelf;
        public Vector3 Center => circle.transform.position;
        public float Radius => circle.transform.localScale.x;

        public void Show(AimPreview p)
        {
            circle.SetActive(p != null);
            wall.SetActive(p != null && p.hasWall);
            arc.enabled = p != null && p.arc.Count > 1;
            if (p == null) return;
            float r = Mathf.Max((float)p.radius, MinRadius);
            circle.transform.position = World.Of(p.x, 0.022, p.z);
            circle.transform.localScale = new Vector3(r, 1, r);
            if (p.hasWall) wall.transform.position = World.Of(p.wallX, p.wallY, 0.03);
            if (arc.enabled)
            {
                arc.positionCount = p.arc.Count;
                for (int i = 0; i < p.arc.Count; i++) arc.SetPosition(i, World.Of(p.arc[i]));
            }
        }

        static GameObject Child(GameObject parent, string name, Mesh mesh, Material m)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent.transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = m;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            return go;
        }

        public static readonly Color Mine = CourtArt.Hex(0x40e0ff);
        public static readonly Color Theirs = CourtArt.Hex(0xff6a13);
    }

    /// <summary>The ball and its floor shadow.</summary>
    public sealed class BallView
    {
        readonly Transform ball, shadow;

        public BallView(Mats mats, Transform parent)
        {
            var go = new GameObject("ball");
            go.transform.SetParent(parent, false);
            go.transform.localScale = Vector3.one * (float)(Sim.C.BALL_RADIUS * 2 * 1.4);
            go.AddComponent<MeshFilter>().sharedMesh = Meshes.Sphere();
            go.AddComponent<MeshRenderer>().sharedMaterial = mats.Solid(new Color(0.07f, 0.07f, 0.08f));
            ball = go.transform;
            var sh = new GameObject("ball-shadow");
            sh.transform.SetParent(parent, false);
            sh.AddComponent<MeshFilter>().sharedMesh = Meshes.Disc(20);
            sh.AddComponent<MeshRenderer>().sharedMaterial = mats.Clear(new Color(0, 0, 0, 0.35f), 1);
            shadow = sh.transform;
        }

        public bool Shown => ball.gameObject.activeSelf;
        public Vector3 Position => ball.position;
        public float Radius => ball.localScale.x / 2;

        public void Show(Sim.Vec3 p, bool visible)
        {
            ball.gameObject.SetActive(visible);
            shadow.gameObject.SetActive(visible);
            if (!visible) return;
            ball.position = World.Of(p);
            float s = Mathf.Lerp(0.12f, 0.05f, Mathf.Clamp01((float)p.y / 4f));
            shadow.position = World.Of(p.x, 0.006, p.z);
            shadow.localScale = new Vector3(s, 1, s);
        }
    }
}
