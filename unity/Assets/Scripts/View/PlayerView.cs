using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>Draws one sim player as a skinned low-poly character with a ground shadow.</summary>
    public sealed class PlayerView : MonoBehaviour
    {
        /// <summary>Body alpha while it covers the ball or a landing circle behind it, and how fast alpha follows (per second).</summary>
        const float FadedAlpha = 0.4f, FadeRate = 8f;
        const float DepthMargin = 0.4f, FeetShare = 0.2f;
        const int OpaqueQueue = 2000, FadedQueue = 3050;
        static readonly int AlphaId = Shader.PropertyToID("_Alpha");

        Transform model, shadow;
        CharacterRig rig;
        CharacterAnimator animator;
        Material material;
        string id;
        bool lastHit;
        Vector3 toss;
        float alpha = 1;

        public CharacterRig Rig => rig;
        /// <summary>How far the sweet spot ended from its target on the last frame (metres; 0 when it had none).</summary>
        public float SweetError { get; private set; }

        public void Init(string characterId, Material characterMaterial, Material shadowMaterial, Mesh disc)
        {
            if (shadow == null)
            {
                var sh = new GameObject("Shadow");
                sh.transform.SetParent(transform, false);
                sh.AddComponent<MeshFilter>().sharedMesh = disc;
                sh.AddComponent<MeshRenderer>().sharedMaterial = shadowMaterial;
                sh.transform.localScale = new Vector3(0.84f, 1f, 0.46f);
                sh.transform.localPosition = new Vector3(0, 0.008f, 0);
                shadow = sh.transform;
                model = new GameObject("Model").transform;
                model.SetParent(transform, false);
                material = new Material(characterMaterial);
            }
            if (id != characterId)
            {
                if (rig != null) Destroy(rig.root.gameObject);
                id = characterId;
                rig = new CharacterRig(CharacterLook.Of(characterId), model, material);
            }
            animator = new CharacterAnimator(rig.scale, rig.width);
            lastHit = false;
            SetAlpha(1);
        }

        /// <summary>
        /// Fades the body while the screen position of any given spot lies on it (posed bounds minus the bottom
        /// FeetShare) and the spot is more than DepthMargin metres farther from the camera; otherwise it stays opaque.
        /// </summary>
        public void Occlude(Camera cam, Vector3[] spots, int count, float dt)
        {
            bool covers = false;
            if (count > 0 && rig != null)
            {
                var b = rig.PosedBounds();
                float depth = cam.WorldToViewportPoint(transform.position).z;
                Vector2 min = new Vector2(float.MaxValue, float.MaxValue), max = new Vector2(float.MinValue, float.MinValue);
                for (int i = 0; i < 8; i++)
                {
                    var c = cam.WorldToViewportPoint(new Vector3((i & 1) == 0 ? b.min.x : b.max.x, (i & 2) == 0 ? b.min.y : b.max.y, (i & 4) == 0 ? b.min.z : b.max.z));
                    min = Vector2.Min(min, c); max = Vector2.Max(max, c);
                }
                min.y += (max.y - min.y) * FeetShare;
                for (int i = 0; i < count && !covers; i++)
                {
                    var v = cam.WorldToViewportPoint(spots[i]);
                    if (v.z <= depth + DepthMargin) continue;
                    covers = v.x > min.x && v.x < max.x && v.y > min.y && v.y < max.y;
                }
            }
            SetAlpha(Mathf.MoveTowards(alpha, covers ? FadedAlpha : 1, FadeRate * dt));
        }

        void SetAlpha(float a)
        {
            alpha = a;
            if (material == null) return;
            material.SetFloat(AlphaId, a);
            material.renderQueue = a >= 0.999f ? OpaqueQueue : FadedQueue;
        }

        /// <summary>Places and poses the player for this frame; dt is sim time elapsed (0 during hit-stop).</summary>
        public void Show(MatchState s, int side, float dt)
        {
            var p = s.players[side];
            transform.position = World.Of(p.x, 0, p.z);
            model.rotation = Quaternion.Euler(0, (float)p.facing * Mathf.Rad2Deg, 0);
            bool waiting = s.phase == Phase.Serve && s.score.server == side && p.swingT < 0;
            if (s.phase == Phase.Serve && s.score.server == side) toss = World.Of(s.ball.p);
            bool hit = p.swingHit && !lastHit && s.ball.lastHitter == side;
            lastHit = p.swingHit;
            var contact = p.serving || s.ball.strike == null ? toss : World.Of(s.ball.strike.contact);
            var input = new AnimInput
            {
                anim = p.anim,
                animT = p.animT,
                swingT = p.swingT,
                fore = p.fore,
                velocity = Local(World.Of(p.vx, 0, p.vz), false),
                reachable = PlayerSim.ReachFor(p, s.ball.p).HasValue && Match.CanHit(s, side),
                ball = Local(World.Of(s.ball.p), true),
                hit = hit,
                contact = Local(contact, true),
                serveReady = waiting,
                toss = Local(toss, true),
                dt = dt,
            };
            var pose = animator.Update(input);
            SweetError = rig.Solve(pose);
        }

        Vector3 Local(Vector3 world, bool point) => point ? rig.root.InverseTransformPoint(world) : rig.root.InverseTransformDirection(world);
    }
}
