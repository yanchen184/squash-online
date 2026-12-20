using UnityEngine;

namespace WallRally.View
{
    /// <summary>Four 3D arrows pointing at the move target; port of src/render/moveMarker.ts.</summary>
    public sealed class MoveMarker : MonoBehaviour
    {
        const float In = 0.2f, Out = 0.24f, OutR = 0.8f, RestR = 0.34f, GoneR = 0.2f, Depth = 0.08f, FloorY = 0.012f;
        readonly Transform[] arrows = new Transform[4];
        Material top, side;
        float age, fade = -1;
        bool shown;

        public void Init(Mats mats)
        {
            top = mats.Clear(CourtArt.Hex(0xa6ff4d), 5);
            side = mats.Clear(CourtArt.Hex(0x4f9a1c), 5);
            var mesh = Meshes.ArrowPrism(Depth);
            for (int i = 0; i < 4; i++)
            {
                var go = new GameObject("arrow" + i);
                go.transform.SetParent(transform, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                go.AddComponent<MeshRenderer>().sharedMaterials = new[] { top, side };
                arrows[i] = go.transform;
            }
            gameObject.SetActive(false);
        }

        /// <summary>Shows the marker at a new spot, restarting the inward animation.</summary>
        public void Place(Vector3 world)
        {
            transform.position = new Vector3(world.x, FloorY, world.z);
            age = 0; fade = -1; shown = true;
            gameObject.SetActive(true);
        }

        /// <summary>Starts the fade-out; it hides itself when done.</summary>
        public void Release()
        {
            if (shown && fade < 0) fade = 0;
        }

        public void Tick(float dt)
        {
            if (!shown) return;
            age += dt;
            float inT = Ease(age / In);
            float r = OutR + (RestR - OutR) * inT, a = inT;
            if (fade >= 0)
            {
                fade += dt;
                float outT = Ease(fade / Out);
                r += (GoneR - r) * outT;
                a *= 1 - outT;
                if (outT >= 1) { shown = false; gameObject.SetActive(false); return; }
            }
            for (int i = 0; i < 4; i++)
            {
                float ang = i * 90f;
                arrows[i].localRotation = Quaternion.Euler(0, -ang, 0);
                arrows[i].localPosition = Quaternion.Euler(0, -ang, 0) * new Vector3(r, 0, 0);
            }
            SetAlpha(top, a); SetAlpha(side, a);
        }

        static void SetAlpha(Material m, float a) { var c = m.color; c.a = a; m.color = c; }

        static float Ease(float t) { float c = Mathf.Clamp01(t); return 1 - (1 - c) * (1 - c) * (1 - c); }
    }
}
