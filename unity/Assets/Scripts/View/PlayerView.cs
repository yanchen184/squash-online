using System;
using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>Draws one sim player as a camera-facing pixel sprite with a ground shadow (port of render/spritePlayer.ts timing).</summary>
    public sealed class PlayerView : MonoBehaviour
    {
        const float FacingHysteresis = 0.17f;
        const float ContactFrame = 5.5f;
        const float MinRate = 0.3f, MaxRate = 1.6f;
        /// <summary>Sprite alpha while it covers the ball or a landing circle behind it, and how fast alpha follows (per second).</summary>
        const float FadedAlpha = 0.4f, FadeRate = 8f;

        static readonly (string facing, float center)[] Sectors =
        {
            ("back", 0f), ("right", Mathf.PI / 2), ("front", Mathf.PI), ("left", -Mathf.PI / 2),
        };

        SpriteRenderer body;
        Transform shadow;
        PlayerSheets sheets;
        string facing;
        AnimState lastState = AnimState.Idle;
        float cycles;
        float alpha = 1;

        public void Init(PlayerSheets sheets, Material shadowMaterial, Mesh disc)
        {
            this.sheets = sheets;
            if (body == null)
            {
                var sprite = new GameObject("Sprite");
                sprite.transform.SetParent(transform, false);
                body = sprite.AddComponent<SpriteRenderer>();
                var sh = new GameObject("Shadow");
                sh.transform.SetParent(transform, false);
                sh.AddComponent<MeshFilter>().sharedMesh = disc;
                sh.AddComponent<MeshRenderer>().sharedMaterial = shadowMaterial;
                sh.transform.localScale = new Vector3(0.84f, 1f, 0.46f);
                sh.transform.localPosition = new Vector3(0, 0.008f, 0);
                shadow = sh.transform;
            }
            facing = null;
            cycles = 0;
            SetAlpha(1);
        }

        /// <summary>
        /// Fades the sprite while it covers, on screen, any of the given spots (world position and radius) that lie
        /// farther from the camera than the player; otherwise it stays opaque.
        /// </summary>
        public void Occlude(Camera cam, (Vector3 at, float radius)[] spots, int count, float dt)
        {
            bool covers = false;
            if (count > 0 && body.sprite != null)
            {
                var b = body.bounds;
                float depth = cam.WorldToViewportPoint(transform.position).z;
                Vector2 min = new Vector2(float.MaxValue, float.MaxValue), max = new Vector2(float.MinValue, float.MinValue);
                for (int i = 0; i < 8; i++)
                {
                    var c = cam.WorldToViewportPoint(new Vector3((i & 1) == 0 ? b.min.x : b.max.x, (i & 2) == 0 ? b.min.y : b.max.y, (i & 4) == 0 ? b.min.z : b.max.z));
                    min = Vector2.Min(min, c); max = Vector2.Max(max, c);
                }
                float tanHalf = Mathf.Tan(cam.fieldOfView * Mathf.Deg2Rad / 2);
                for (int i = 0; i < count && !covers; i++)
                {
                    var v = cam.WorldToViewportPoint(spots[i].at);
                    if (v.z <= depth) continue;
                    float ry = spots[i].radius / (2 * v.z * tanHalf), rx = ry / cam.aspect;
                    covers = v.x + rx > min.x && v.x - rx < max.x && v.y + ry > min.y && v.y - ry < max.y;
                }
            }
            SetAlpha(Mathf.MoveTowards(alpha, covers ? FadedAlpha : 1, FadeRate * dt));
        }

        void SetAlpha(float a)
        {
            alpha = a;
            if (body != null) body.color = new Color(1, 1, 1, a);
        }

        /// <summary>Places the sprite at the sim player and picks its frame; dt is the real frame time in seconds.</summary>
        public void Show(Player p, Camera cam, float dt)
        {
            transform.position = World.Of(p.x, 0, p.z);
            body.transform.rotation = cam.transform.rotation;
            facing = FacingFromAngle((float)p.facing, facing);
            string state = PlayerSheets.NameOf(p.anim);
            var meta = sheets.State(state);
            float speed = Mathf.Sqrt((float)(p.vx * p.vx + p.vz * p.vz));
            int index = FrameIndex(p, meta, speed, dt);
            var frame = sheets.Frame(state, facing, index);
            body.sprite = frame.sprite;
            body.flipX = frame.mirrored;
            lastState = p.anim;
        }

        int FrameIndex(Player p, SheetStateMeta meta, float speed, float dt)
        {
            float? once = OneShot(p.anim, p.animT, meta.frames);
            if (once.HasValue) return Mathf.FloorToInt(once.Value * meta.frames);
            if (!IsGait(p.anim) || !IsGait(lastState)) { if (p.anim != lastState) cycles = 0; }
            cycles += dt * meta.fps * Rate(p.anim, speed) / meta.frames;
            int raw = Mathf.FloorToInt(cycles * meta.frames + 1e-6f);
            return meta.loop ? raw % meta.frames : Math.Min(raw, meta.frames - 1);
        }

        static bool IsGait(AnimState a) => a == AnimState.Idle || a == AnimState.Run || a == AnimState.Shuffle;

        static float Rate(AnimState a, float speed)
        {
            float reference = a == AnimState.Run ? 2.5f : a == AnimState.Shuffle ? 1f : 0f;
            return reference == 0f ? 1f : Mathf.Clamp(speed / reference, MinRate, MaxRate);
        }

        static float? OneShot(AnimState a, int ticks, int frames)
        {
            float t = Mathf.Max(0, ticks);
            float end = (frames - 0.001f) / frames;
            if (a == AnimState.SwingFore || a == AnimState.SwingBack || a == AnimState.Serve)
            {
                float sweet = (float)C.SWING_SWEET, total = (float)C.SWING_TICKS;
                float f = t < sweet ? t / sweet * ContactFrame : ContactFrame + (t - sweet) / (total - sweet) * (frames - ContactFrame);
                return Mathf.Min(end, f / frames);
            }
            if (a == AnimState.Lunge) return Mathf.Min(end, t / (float)C.LUNGE_RECOVER_TICKS);
            if (a == AnimState.Dive) return Mathf.Min(end, t / (float)C.DIVE_RECOVER_TICKS);
            return null;
        }

        static float AngleDiff(float a, float b)
        {
            float twoPi = 2 * Mathf.PI;
            float d = ((a - b) % twoPi + 3 * Mathf.PI) % twoPi;
            return d - Mathf.PI;
        }

        public static string FacingFromAngle(float angle, string prev)
        {
            var nearest = Sectors[0];
            foreach (var s in Sectors) if (Mathf.Abs(AngleDiff(angle, s.center)) < Mathf.Abs(AngleDiff(angle, nearest.center))) nearest = s;
            if (prev == null || prev == nearest.facing) return nearest.facing;
            foreach (var s in Sectors)
                if (s.facing == prev) return Mathf.Abs(AngleDiff(angle, s.center)) <= Mathf.PI / 4 + FacingHysteresis ? prev : nearest.facing;
            return nearest.facing;
        }
    }
}
