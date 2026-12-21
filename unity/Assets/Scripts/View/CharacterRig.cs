using System.Collections.Generic;
using UnityEngine;

namespace WallRally.View
{
    public enum Bone { Hips, Spine, Chest, Neck, Head, UpperArmL, ForearmL, HandL, UpperArmR, ForearmR, HandR, ThighL, ShinL, FootL, ThighR, ShinR, FootR }

    /// <summary>
    /// A low-poly player built in code: one skinned mesh bound rigidly to a humanoid skeleton, racket in the right hand.
    /// Root sits on the floor under the hips and faces +Z; the skeleton is posed each frame from a <see cref="Pose"/>.
    /// </summary>
    public sealed partial class CharacterRig
    {
        const int BoneCount = 17;
        /// <summary>Head size relative to a realistic head, so faces and hair read at match distance.</summary>
        const float HeadScale = 1.2f;
        /// <summary>Height of the base skeleton below, top of hair included.</summary>
        const float BaseHeight = 1.77f;
        /// <summary>Racket geometry in hand-bone space: the grip starts at the wrist and the head centre (sweet spot) lies along -Y.</summary>
        public const float SweetSpot = 0.49f;
        const float HeadA = 0.115f, HeadB = 0.155f;
        const int HeadSegments = 10, HeadRings = 6;
        /// <summary>Eye block in head space (before character scale): centre offset from the head centre, size along the face (width, height) and depth.</summary>
        const float EyeX = 0.055f, EyeY = 0.003f, EyeW = 0.028f, EyeH = 0.038f, EyeDepth = 0.012f, EyeSink = 0.004f;
        static readonly Color EyeColor = new Color(0.07f, 0.07f, 0.1f);

        static readonly int[] Parent = { -1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15 };
        static readonly Dictionary<string, Mesh> MeshCache = new Dictionary<string, Mesh>();

        public readonly Transform root;
        public readonly Transform[] bones = new Transform[BoneCount];
        public readonly Vector3[] bind = new Vector3[BoneCount];
        public readonly Transform sweet;
        public readonly SkinnedMeshRenderer skin;
        public readonly float scale, width;
        public readonly float upperArm, foreArm, thigh, shin;

        public Transform this[Bone b] => bones[(int)b];

        public CharacterRig(CharacterLook look, Transform parent, Material material)
        {
            scale = look.height / BaseHeight;
            width = look.build;
            Skeleton(scale, width, bind);
            root = new GameObject("Rig-" + look.id).transform;
            root.SetParent(parent, false);
            for (int i = 0; i < BoneCount; i++)
            {
                var t = new GameObject(((Bone)i).ToString()).transform;
                t.SetParent(Parent[i] < 0 ? root : bones[Parent[i]], false);
                t.localPosition = bind[i] - (Parent[i] < 0 ? Vector3.zero : bind[Parent[i]]);
                bones[i] = t;
            }
            sweet = new GameObject("SweetSpot").transform;
            sweet.SetParent(this[Bone.HandR], false);
            sweet.localPosition = new Vector3(0, -SweetSpot, 0);

            var body = new GameObject("Body");
            body.transform.SetParent(root, false);
            skin = body.AddComponent<SkinnedMeshRenderer>();
            skin.sharedMesh = MeshOf(look, scale, width, bind);
            skin.bones = bones;
            skin.rootBone = bones[(int)Bone.Hips];
            skin.quality = SkinQuality.Bone1;
            skin.sharedMaterial = material;
            skin.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            skin.receiveShadows = false;
            skin.localBounds = new Bounds(Vector3.zero, new Vector3(4, 4, 4));

            upperArm = Dist(Bone.UpperArmR, Bone.ForearmR);
            foreArm = Dist(Bone.ForearmR, Bone.HandR);
            thigh = Dist(Bone.ThighR, Bone.ShinR);
            shin = Dist(Bone.ShinR, Bone.FootR);
        }

        float Dist(Bone a, Bone b) => Vector3.Distance(bind[(int)a], bind[(int)b]);

        public Vector3 BindDir(Bone from, Bone to) => (bind[(int)to] - bind[(int)from]).normalized;

        /// <summary>Joint positions in root space for a character of the given scale and build, standing upright, arms down.</summary>
        static void Skeleton(float k, float w, Vector3[] b)
        {
            Vector3 P(float x, float y, float z) => new Vector3(x * k * w, y * k, z * k);
            b[(int)Bone.Hips] = P(0, 0.93f, 0);
            b[(int)Bone.Spine] = P(0, 1.04f, 0);
            b[(int)Bone.Chest] = P(0, 1.22f, 0);
            b[(int)Bone.Neck] = P(0, 1.43f, 0);
            b[(int)Bone.Head] = P(0, 1.50f, 0);
            for (int side = -1; side <= 1; side += 2)
            {
                bool right = side > 0;
                b[(int)(right ? Bone.UpperArmR : Bone.UpperArmL)] = P(side * 0.185f, 1.41f, 0);
                b[(int)(right ? Bone.ForearmR : Bone.ForearmL)] = P(side * 0.215f, 1.13f, -0.01f);
                b[(int)(right ? Bone.HandR : Bone.HandL)] = P(side * 0.225f, 0.875f, 0.01f);
                b[(int)(right ? Bone.ThighR : Bone.ThighL)] = P(side * 0.095f, 0.91f, 0);
                b[(int)(right ? Bone.ShinR : Bone.ShinL)] = P(side * 0.097f, 0.50f, 0.01f);
                b[(int)(right ? Bone.FootR : Bone.FootL)] = P(side * 0.095f, 0.09f, 0);
            }
        }

        static Mesh MeshOf(CharacterLook look, float k, float w, Vector3[] bind)
        {
            if (MeshCache.TryGetValue(look.id, out var cached)) return cached;
            var kit = new MeshKit();
            Body(kit, look, k, w);
            Head(kit, look, k);
            Racket(kit, look, bind[(int)Bone.HandR]);
            var poses = new Matrix4x4[BoneCount];
            for (int i = 0; i < BoneCount; i++) poses[i] = Matrix4x4.Translate(-bind[i]);
            var mesh = kit.ToMesh("Player-" + look.id, poses);
            MeshCache[look.id] = mesh;
            return mesh;
        }

        static void Body(MeshKit kit, CharacterLook c, float k, float w)
        {
            Vector3 P(float x, float y, float z) => new Vector3(x * k * w, y * k, z * k);
            Vector2 R(float rx, float rz) => new Vector2(rx * k * w, rz * k * Mathf.Lerp(1, w, 0.6f));
            Vector2 L(float r) => new Vector2(r * k * w, r * k * w);
            var sole = c.shoes.grayscale > 0.6f ? new Color(0.25f, 0.25f, 0.28f) : new Color(0.95f, 0.95f, 0.95f);
            for (int side = -1; side <= 1; side += 2)
            {
                bool right = side > 0;
                int thighB = (int)(right ? Bone.ThighR : Bone.ThighL), shinB = (int)(right ? Bone.ShinR : Bone.ShinL), footB = (int)(right ? Bone.FootR : Bone.FootL);
                int upB = (int)(right ? Bone.UpperArmR : Bone.UpperArmL), foreB = (int)(right ? Bone.ForearmR : Bone.ForearmL), handB = (int)(right ? Bone.HandR : Bone.HandL);
                float s = side;
                kit.Prism(P(s * 0.092f, 0.95f, 0), P(s * 0.10f, 0.70f, 0), L(0.09f), L(0.082f), 8, c.shorts, thighB);
                kit.Prism(P(s * 0.10f, 0.71f, 0.005f), P(s * 0.097f, 0.50f, 0.01f), L(0.066f), L(0.054f), 7, c.skin, thighB);
                kit.Ellipsoid(P(s * 0.097f, 0.50f, 0.012f), Vector3.one * (0.056f * k * w), 7, 4, c.skin, shinB);
                kit.Prism(P(s * 0.097f, 0.50f, 0.01f), P(s * 0.095f, 0.17f, 0), L(0.056f), L(0.04f), 7, c.skin, shinB);
                kit.Prism(P(s * 0.095f, 0.19f, 0), P(s * 0.095f, 0.075f, 0), L(0.045f), L(0.043f), 7, c.socks, shinB);
                kit.Box(P(s * 0.095f, 0.05f, 0.045f), new Vector3(0.1f * k * w, 0.075f * k, 0.26f * k), Quaternion.identity, c.shoes, footB);
                kit.Box(P(s * 0.095f, 0.012f, 0.045f), new Vector3(0.106f * k * w, 0.024f * k, 0.27f * k), Quaternion.identity, sole, footB);

                bool sleeve = c.longSleeves;
                var armTop = c.shirt;
                kit.Ellipsoid(P(s * 0.18f, 1.40f, 0), new Vector3(0.072f, 0.068f, 0.072f) * (k * w), 7, 4, armTop, upB);
                kit.Prism(P(s * 0.185f, 1.41f, 0), P(s * 0.198f, 1.25f, -0.005f), L(0.07f), L(0.064f), 7, armTop, upB);
                kit.Prism(P(s * 0.196f, 1.27f, -0.005f), P(s * 0.215f, 1.13f, -0.01f), L(sleeve ? 0.06f : 0.05f), L(sleeve ? 0.052f : 0.043f), 7, sleeve ? c.shirt : c.skin, upB);
                kit.Ellipsoid(P(s * 0.215f, 1.13f, -0.01f), Vector3.one * ((sleeve ? 0.051f : 0.043f) * k * w), 6, 4, sleeve ? c.shirt : c.skin, foreB);
                kit.Prism(P(s * 0.215f, 1.13f, -0.01f), P(s * 0.225f, 0.885f, 0.01f), L(sleeve ? 0.05f : 0.043f), L(sleeve ? 0.042f : 0.034f), 7, sleeve ? c.shirt : c.skin, foreB);
                if (c.wristband || sleeve) kit.Prism(P(s * 0.224f, 0.935f, 0.006f), P(s * 0.225f, 0.89f, 0.01f), L(0.044f), L(0.043f), 7, c.accent, foreB);
                kit.Ellipsoid(P(s * 0.225f, 0.84f, 0.012f), new Vector3(0.04f * w, 0.055f, 0.045f) * k, 6, 4, c.skin, handB);
                Trim(kit, c, s, upB, foreB, P, L);
            }
            kit.Prism(P(0, 1.0f, 0), P(0, 0.80f, 0), R(0.16f, 0.115f), R(0.175f, 0.12f), 8, c.shorts, (int)Bone.Hips);
            kit.Prism(P(0, 0.97f, 0), P(0, 1.22f, 0), R(0.15f, 0.1f), R(0.165f, 0.105f), 8, c.shirt, (int)Bone.Spine);
            kit.Prism(P(0, 1.19f, 0), P(0, 1.44f, 0), R(0.17f, 0.11f), R(0.2f, 0.1f), 8, c.shirt, (int)Bone.Chest);
            kit.Prism(P(0, 1.40f, 0), P(0, 1.54f, 0), L(0.05f), L(0.047f), 7, c.skin, (int)Bone.Neck);
            TorsoTrim(kit, c, P, R, L);
        }

        delegate Vector3 Pt(float x, float y, float z);
        delegate Vector2 Rad(float r);
        delegate Vector2 Rad2(float rx, float rz);

        static void Trim(MeshKit kit, CharacterLook c, float s, int upB, int foreB, Pt P, Rad L)
        {
            switch (c.trim)
            {
                case TrimStyle.ZipJacket:
                    kit.Box(P(s * 0.252f, 1.33f, 0), new Vector3(0.014f, 0.16f, 0.034f) * (P(1, 1, 1).y), Quaternion.Euler(0, 0, s * 5), c.accent, upB);
                    break;
                case TrimStyle.SleeveStripes:
                    kit.Box(P(s * 0.25f, 1.27f, 0), new Vector3(0.012f, 0.27f, 0.026f) * P(1, 1, 1).y, Quaternion.Euler(0, 0, s * 5), c.accent, upB);
                    kit.Box(P(s * 0.262f, 1.01f, 0), new Vector3(0.012f, 0.22f, 0.024f) * P(1, 1, 1).y, Quaternion.Euler(0, 0, s * 2), c.accent, foreB);
                    break;
                case TrimStyle.Collar:
                    kit.Prism(P(s * 0.198f, 1.27f, -0.005f), P(s * 0.199f, 1.25f, -0.005f), L(0.067f), L(0.066f), 7, c.accent, upB);
                    break;
            }
        }

        static void TorsoTrim(MeshKit kit, CharacterLook c, Pt P, Rad2 R, Rad L)
        {
            int chest = (int)Bone.Chest, spine = (int)Bone.Spine;
            float k = P(1, 1, 1).y;
            switch (c.trim)
            {
                case TrimStyle.ZipJacket:
                    kit.Box(P(0, 1.1f, 0.103f), new Vector3(0.018f, 0.24f, 0.02f) * k, Quaternion.identity, c.accent, spine);
                    kit.Box(P(0, 1.32f, 0.106f), new Vector3(0.018f, 0.22f, 0.02f) * k, Quaternion.identity, c.accent, chest);
                    for (int s = -1; s <= 1; s += 2)
                        kit.Box(P(s * 0.12f, 1.44f, 0), new Vector3(0.15f, 0.018f, 0.04f) * k, Quaternion.Euler(0, 0, -s * 8), c.accent, chest);
                    kit.Prism(P(0, 1.42f, 0), P(0, 1.48f, 0), L(0.075f), L(0.068f), 8, c.shirt, chest);
                    break;
                case TrimStyle.ChestBand:
                    kit.Prism(P(0, 1.27f, 0), P(0, 1.32f, 0), R(0.187f, 0.115f), R(0.19f, 0.114f), 8, c.accent, chest);
                    break;
                case TrimStyle.SleeveStripes:
                    kit.Prism(P(0, 1.29f, 0), P(0, 1.325f, 0), R(0.19f, 0.114f), R(0.193f, 0.113f), 8, c.accent, chest);
                    kit.Prism(P(0, 1.40f, 0), P(0, 1.50f, 0), L(0.068f), L(0.062f), 8, c.shirt, chest);
                    break;
                case TrimStyle.Collar:
                    kit.Prism(P(0, 1.41f, 0), P(0, 1.47f, 0), R(0.095f, 0.08f), R(0.075f, 0.068f), 8, c.accent, chest);
                    kit.Box(P(0, 1.37f, 0.104f), new Vector3(0.05f, 0.1f, 0.014f) * k, Quaternion.identity, c.accent, chest);
                    break;
            }
        }

        static void Head(MeshKit kit, CharacterLook c, float k)
        {
            int head = (int)Bone.Head;
            var h = new Vector3(0, 1.615f * k, 0.005f * k);
            var r = new Vector3(0.105f, 0.12f, 0.11f) * (HeadScale * k);
            kit.Ellipsoid(h, r, HeadSegments, HeadRings, c.skin, head);
            for (int s = -1; s <= 1; s += 2)
            {
                kit.Ellipsoid(h + new Vector3(s * r.x * 0.97f, -0.008f * k, -0.006f * k), new Vector3(0.02f, 0.034f, 0.026f) * k, 5, 3, c.skin, head);
                Eye(kit, h, r, k, s);
            }
            kit.Box(h + new Vector3(0, -0.03f * k, r.z * 0.97f), new Vector3(0.024f, 0.04f, 0.03f) * k, Quaternion.identity, c.skin * 0.9f, head);
            kit.Box(h + new Vector3(0, -0.075f * k, r.z * 0.84f), new Vector3(0.04f, 0.01f, 0.02f) * k, Quaternion.identity, new Color(0.45f, 0.2f, 0.18f), head);
            if (c.glasses) Glasses(kit, h, r, k);
            Hair(kit, c, h, r, k);
        }

        /// <summary>A flat dark block lying on the head facet in front of (side * EyeX, EyeY), aligned with that facet.</summary>
        static void Eye(MeshKit kit, Vector3 h, Vector3 r, float k, int side)
        {
            var point = HeadFacet(h, r, side * EyeX * k, EyeY * k, out var normal);
            var up = Vector3.ProjectOnPlane(Vector3.up, normal).normalized;
            float depth = EyeDepth * k;
            kit.Box(point + normal * (depth / 2 - EyeSink * k), new Vector3(EyeW, EyeH, EyeDepth) * k, Quaternion.LookRotation(normal, up), EyeColor, (int)Bone.Head);
        }

        /// <summary>
        /// Where the +Z ray through head-space (x, y) meets the low-poly head ellipsoid (same grid as <see cref="MeshKit.Ellipsoid"/>),
        /// with that facet's outward normal.
        /// </summary>
        static Vector3 HeadFacet(Vector3 h, Vector3 r, float x, float y, out Vector3 normal)
        {
            float ux = x / r.x, uy = y / r.y;
            float lon = Mathf.Atan2(ux, Mathf.Sqrt(Mathf.Max(0, 1 - ux * ux - uy * uy)));
            float lat = Mathf.Asin(Mathf.Clamp(uy, -1, 1));
            float step = Mathf.PI * 2 / HeadSegments, ringStep = Mathf.PI / HeadRings;
            int s0 = Mathf.FloorToInt(lon / step - 0.5f);
            int r0 = Mathf.Clamp(Mathf.FloorToInt((Mathf.PI / 2 - lat) / ringStep), 0, HeadRings - 1);
            Vector3 G(int s, int ring)
            {
                float lo = (s + 0.5f) * step, la = Mathf.PI / 2 - ring * ringStep, cl = Mathf.Cos(la);
                return h + new Vector3(Mathf.Sin(lo) * cl * r.x, Mathf.Sin(la) * r.y, Mathf.Cos(lo) * cl * r.z);
            }
            Vector3 a = G(s0, r0), b = G(s0, r0 + 1), d = G(s0 + 1, r0);
            normal = Vector3.Cross(b - a, d - a).normalized;
            if (Vector3.Dot(normal, a - h) < 0) normal = -normal;
            var origin = new Vector3(h.x + x, h.y + y, h.z);
            float t = Vector3.Dot(a - origin, normal) / normal.z;
            return origin + Vector3.forward * t;
        }

        static void Glasses(MeshKit kit, Vector3 h, Vector3 r, float k)
        {
            int head = (int)Bone.Head;
            var frame = new Color(0.12f, 0.12f, 0.15f);
            float y = h.y + 0.004f * k, z = h.z + r.z * 0.95f;
            for (int s = -1; s <= 1; s += 2)
            {
                kit.Box(new Vector3(s * 0.045f * k, y + 0.022f * k, z), new Vector3(0.056f, 0.011f, 0.012f) * k, Quaternion.Euler(0, s * 20, 0), frame, head);
                kit.Box(new Vector3(s * 0.045f * k, y - 0.022f * k, z - 0.002f * k), new Vector3(0.05f, 0.008f, 0.012f) * k, Quaternion.Euler(0, s * 20, 0), frame, head);
                kit.Box(new Vector3(s * r.x * 0.99f, y + 0.02f * k, h.z + r.z * 0.25f), new Vector3(0.008f * k, 0.009f * k, r.z * 1.3f), Quaternion.identity, frame, head);
            }
            kit.Box(new Vector3(0, y + 0.012f * k, z + 0.004f * k), new Vector3(0.03f, 0.008f, 0.01f) * k, Quaternion.identity, frame, head);
        }

        static void Hair(MeshKit kit, CharacterLook c, Vector3 h, Vector3 r, float k)
        {
            int head = (int)Bone.Head;
            float front, back, grow;
            switch (c.hairStyle)
            {
                case HairStyle.Messy: front = 0.22f; back = -0.95f; grow = 1.12f; break;
                case HairStyle.Bowl: front = 0.16f; back = -0.4f; grow = 1.11f; break;
                case HairStyle.SideSwept: front = 0.42f; back = -0.5f; grow = 1.07f; break;
                default: front = 0.4f; back = -0.5f; grow = 1.07f; break;
            }
            float Lowest(float lon)
            {
                float f = (1 + Mathf.Cos(lon)) / 2;
                return Mathf.Lerp(back, front, c.hairStyle == HairStyle.Bowl ? f : f * f);
            }
            kit.Ellipsoid(h + new Vector3(0, 0.014f, -0.008f) * k, r * grow, 12, 5, c.hair, head, Lowest, h);
            if (c.hairStyle == HairStyle.Messy)
            {
                var tufts = new[] { new Vector3(0.05f, 0.13f, -0.02f), new Vector3(-0.06f, 0.12f, -0.04f), new Vector3(0.0f, 0.11f, -0.09f), new Vector3(0.08f, 0.06f, -0.08f), new Vector3(-0.08f, 0.05f, -0.09f), new Vector3(0.02f, 0.14f, 0.05f) };
                foreach (var t in tufts) kit.Ellipsoid(h + t * (HeadScale * k), new Vector3(0.045f, 0.035f, 0.045f) * k, 5, 2, c.hair, head, null, h);
            }
            else if (c.hairStyle == HairStyle.SideSwept)
                kit.Ellipsoid(h + new Vector3(-0.035f, 0.135f, 0.06f) * (HeadScale * k), new Vector3(0.09f, 0.035f, 0.07f) * k, 7, 3, c.hair, head, null, h);
        }

        static void Racket(MeshKit kit, CharacterLook c, Vector3 wrist)
        {
            int hand = (int)Bone.HandR;
            var grip = new Color(0.15f, 0.15f, 0.18f);
            Vector3 W(float x, float y) => wrist + new Vector3(x, y, 0);
            kit.Prism(W(0, 0.02f), W(0, -0.25f), new Vector2(0.018f, 0.015f), new Vector2(0.016f, 0.013f), 6, grip, hand);
            for (int s = -1; s <= 1; s += 2)
                kit.Prism(W(0, -0.24f), W(s * 0.062f, -0.36f), new Vector2(0.011f, 0.011f), new Vector2(0.011f, 0.011f), 4, c.racket, hand, Vector3.forward);
            var centre = W(0, -SweetSpot);
            const int segments = 14;
            Vector3 Rim(int i)
            {
                float t = i * Mathf.PI * 2 / segments;
                return centre + new Vector3(Mathf.Sin(t) * HeadA, -Mathf.Cos(t) * HeadB, 0);
            }
            for (int i = 0; i < segments; i++)
                kit.Prism(Rim(i), Rim(i + 1), new Vector2(0.016f, 0.012f), new Vector2(0.016f, 0.012f), 4, c.racket, hand, Vector3.forward);
            var str = new Color(0.93f, 0.93f, 0.9f);
            const float half = 0.0035f;
            foreach (float x in new[] { -0.075f, -0.025f, 0.025f, 0.075f })
            {
                float y = HeadB * Mathf.Sqrt(1 - x * x / (HeadA * HeadA));
                Strand(kit, centre + new Vector3(x - half, -y, 0), centre + new Vector3(x + half, -y, 0), centre + new Vector3(x + half, y, 0), centre + new Vector3(x - half, y, 0), str, hand);
            }
            foreach (float y in new[] { -0.1f, -0.05f, 0f, 0.05f, 0.1f })
            {
                float x = HeadA * Mathf.Sqrt(1 - y * y / (HeadB * HeadB));
                Strand(kit, centre + new Vector3(-x, y - half, 0), centre + new Vector3(x, y - half, 0), centre + new Vector3(x, y + half, 0), centre + new Vector3(-x, y + half, 0), str, hand);
            }
        }

        static void Strand(MeshKit kit, Vector3 a, Vector3 b, Vector3 c, Vector3 d, Color col, int bone)
        {
            kit.TwoSided(a, b, c, col, bone);
            kit.TwoSided(a, c, d, col, bone);
        }
    }
}
