using UnityEngine;

namespace WallRally.View
{
    /// <summary>
    /// Skeleton targets in rig-root space (metres, +Z forward, +X racket side). Torso joints are rotations; limbs are
    /// end targets solved with IK by <see cref="CharacterRig.Solve"/>.
    /// </summary>
    public struct Pose
    {
        public Vector3 hips;
        public Quaternion hipsRot, spine, chest, neck;
        public Vector3 footL, footR;
        /// <summary>Foot yaw (degrees, + turns toes right) and toe pitch (degrees, + lifts the heel).</summary>
        public float yawL, yawR, toeL, toeR;
        /// <summary>Right wrist and the unit direction from wrist to racket head.</summary>
        public Vector3 wrist, racket;
        public Vector3 handL;
        /// <summary>Where the sweet spot is pulled to (ball or contact point) and how strongly (0..1).</summary>
        public Vector3 sweet;
        public float sweetW;

        public static Pose Lerp(in Pose a, in Pose b, float t)
        {
            var o = new Pose
            {
                hips = Vector3.Lerp(a.hips, b.hips, t),
                hipsRot = Quaternion.Slerp(a.hipsRot, b.hipsRot, t),
                spine = Quaternion.Slerp(a.spine, b.spine, t),
                chest = Quaternion.Slerp(a.chest, b.chest, t),
                neck = Quaternion.Slerp(a.neck, b.neck, t),
                footL = Vector3.Lerp(a.footL, b.footL, t),
                footR = Vector3.Lerp(a.footR, b.footR, t),
                yawL = Mathf.Lerp(a.yawL, b.yawL, t),
                yawR = Mathf.Lerp(a.yawR, b.yawR, t),
                toeL = Mathf.Lerp(a.toeL, b.toeL, t),
                toeR = Mathf.Lerp(a.toeR, b.toeR, t),
                wrist = Vector3.Lerp(a.wrist, b.wrist, t),
                racket = Vector3.Slerp(a.racket, b.racket, t).normalized,
                handL = Vector3.Lerp(a.handL, b.handL, t),
                sweet = b.sweet,
                sweetW = b.sweetW,
            };
            return o;
        }

        /// <summary>Moves the whole body (hips, feet, hands) by a root-space offset.</summary>
        public void Shift(Vector3 d)
        {
            hips += d; footL += d; footR += d; wrist += d; handL += d;
        }
    }

    /// <summary>Key poses and swing paths for a character of scale k (height / 1.77) and build w.</summary>
    public static class Poses
    {
        public const float AnkleY = 0.09f;
        public const float HipsY = 0.93f;
        /// <summary>Swing progress (0..1) at which the racket meets the ball in the key paths below.</summary>
        public const float ContactU = 0.45f;

        struct Key
        {
            public float u, yaw;
            public Vector3 wrist, dir;
            public Key(float u, Vector3 wrist, Vector3 dir, float yaw) { this.u = u; this.wrist = wrist; this.dir = dir.normalized; this.yaw = yaw; }
        }

        static readonly Key[] Fore =
        {
            new Key(0f, new Vector3(0.38f, 1.35f, -0.10f), new Vector3(0.25f, 0.75f, -0.6f), 35),
            new Key(0.25f, new Vector3(0.42f, 1.15f, -0.05f), new Vector3(0.5f, 0.2f, -0.85f), 20),
            new Key(ContactU, new Vector3(0.35f, 0.95f, 0.25f), new Vector3(0.85f, -0.2f, 0.45f), 0),
            new Key(0.7f, new Vector3(0.05f, 1.15f, 0.45f), new Vector3(-0.6f, 0.55f, 0.55f), -30),
            new Key(1f, new Vector3(-0.25f, 1.35f, 0.15f), new Vector3(-0.5f, 0.75f, -0.4f), -40),
        };

        static readonly Key[] Back =
        {
            new Key(0f, new Vector3(-0.2f, 1.35f, -0.05f), new Vector3(-0.3f, 0.7f, -0.65f), -45),
            new Key(0.25f, new Vector3(-0.15f, 1.1f, 0f), new Vector3(-0.6f, 0.1f, -0.8f), -35),
            new Key(ContactU, new Vector3(-0.25f, 0.95f, 0.35f), new Vector3(-0.85f, -0.15f, 0.5f), -15),
            new Key(0.7f, new Vector3(0.15f, 1.2f, 0.4f), new Vector3(0.5f, 0.7f, 0.5f), 5),
            new Key(1f, new Vector3(0.35f, 1.45f, 0.05f), new Vector3(0.3f, 0.9f, -0.2f), 15),
        };

        /// <summary>Wrist, racket direction and chest yaw (degrees) along the forehand or backhand path.</summary>
        public static (Vector3 wrist, Vector3 dir, float yaw) Swing(bool fore, float u, float k)
        {
            var keys = fore ? Fore : Back;
            u = Mathf.Clamp01(u);
            int i = 0;
            while (i < keys.Length - 2 && u > keys[i + 1].u) i++;
            var a = keys[i];
            var b = keys[i + 1];
            float t = Mathf.SmoothStep(0, 1, (u - a.u) / (b.u - a.u));
            return (Vector3.Lerp(a.wrist, b.wrist, t) * k, Vector3.Slerp(a.dir, b.dir, t).normalized, Mathf.Lerp(a.yaw, b.yaw, t));
        }

        /// <summary>Ready position: knees bent, racket up in front, weight forward.</summary>
        public static Pose Ready(float k, float w)
        {
            return new Pose
            {
                hips = new Vector3(0, (HipsY - 0.07f) * k, -0.02f * k),
                hipsRot = Quaternion.Euler(6, 0, 0),
                spine = Quaternion.Euler(5, 0, 0),
                chest = Quaternion.Euler(4, 0, 0),
                neck = Quaternion.Euler(-8, 0, 0),
                footL = new Vector3(-0.17f * k * w, AnkleY * k, -0.04f * k),
                footR = new Vector3(0.17f * k * w, AnkleY * k, 0.05f * k),
                yawL = -14, yawR = 12,
                wrist = new Vector3(0.28f, 1.02f, 0.3f) * k,
                racket = new Vector3(0.12f, 0.8f, 0.55f).normalized,
                handL = new Vector3(-0.2f, 1.04f, 0.28f) * k,
            };
        }

        /// <summary>Applies torso yaw (degrees) spread over hips, spine and chest on top of their current rotation.</summary>
        public static void Twist(ref Pose p, float yaw)
        {
            p.hipsRot = Quaternion.Euler(0, yaw * 0.35f, 0) * p.hipsRot;
            p.spine = Quaternion.Euler(0, yaw * 0.3f, 0) * p.spine;
            p.chest = Quaternion.Euler(0, yaw * 0.35f, 0) * p.chest;
            p.neck = Quaternion.Euler(0, -yaw * 0.6f, 0) * p.neck;
        }

        /// <summary>Pitch (degrees, + leans forward) about the horizontal axis right of root-space direction f.</summary>
        public static Quaternion Lean(Vector3 f, float degrees)
        {
            var right = new Vector3(f.z, 0, -f.x);
            return right.sqrMagnitude < 1e-6f ? Quaternion.identity : Quaternion.AngleAxis(degrees, right.normalized);
        }

        /// <summary>Serve ready: left hand holds the ball at the toss point, racket drawn back behind it.</summary>
        public static Pose ServeReady(float k, float w, Vector3 toss, float ballRadius)
        {
            var p = Ready(k, w);
            p.hips.y = (HipsY - 0.04f) * k;
            p.handL = toss - new Vector3(0, ballRadius + 0.03f * k, 0);
            bool fore = toss.x >= 0;
            var (wrist, dir, yaw) = Swing(fore, 0.12f, k);
            p.wrist = wrist;
            p.racket = dir;
            Twist(ref p, yaw);
            return p;
        }

        public static Pose Celebrate(float k, float w, float t)
        {
            var p = Ready(k, w);
            float hop = 0.06f * k * Mathf.Abs(Mathf.Sin(2 * Mathf.PI * 1.6f * t));
            p.hips = new Vector3(0, (HipsY - 0.02f) * k, 0);
            p.hipsRot = Quaternion.identity;
            p.spine = Quaternion.Euler(-4, 0, 0);
            p.chest = Quaternion.Euler(-6, 0, 0);
            p.neck = Quaternion.Euler(-12, 0, 0);
            p.footL = new Vector3(-0.12f * k * w, AnkleY * k, 0);
            p.footR = new Vector3(0.12f * k * w, AnkleY * k, 0);
            p.yawL = -8; p.yawR = 8;
            p.wrist = new Vector3(0.25f, 1.75f, 0.05f) * k;
            p.racket = new Vector3(0.1f, 1f, 0.05f).normalized;
            p.handL = new Vector3(-0.3f, 1.5f + 0.1f * Mathf.Sin(2 * Mathf.PI * 1.6f * t), 0.1f) * k;
            p.Shift(new Vector3(0, hop, 0));
            return p;
        }

        public static Pose Dejected(float k, float w, float t)
        {
            var p = Ready(k, w);
            p.hips = new Vector3(0, (HipsY - 0.03f) * k, 0);
            p.hipsRot = Quaternion.Euler(4, 0, 0);
            p.spine = Quaternion.Euler(15, 0, 0);
            p.chest = Quaternion.Euler(10, 0, 0);
            p.neck = Quaternion.Euler(20 + 3 * Mathf.Sin(t * 1.3f), 0, 0);
            p.footL = new Vector3(-0.13f * k * w, AnkleY * k, 0);
            p.footR = new Vector3(0.14f * k * w, AnkleY * k, 0.04f * k);
            p.yawL = -6; p.yawR = 10;
            p.wrist = new Vector3(0.25f, 0.85f, 0.08f) * k;
            p.racket = new Vector3(0.1f, -1f, 0.15f).normalized;
            p.handL = new Vector3(-0.16f, 0.66f, 0.15f) * k;
            return p;
        }

        /// <summary>Lunge toward root-space direction f; tau runs 0..1 over the recovery.</summary>
        public static Pose Lunge(float k, float w, Vector3 f, float tau)
        {
            var p = Ready(k, w);
            float lw = tau < 0.35f ? Mathf.SmoothStep(0, 1, tau / 0.12f) : 1 - Mathf.SmoothStep(0, 1, (tau - 0.35f) / 0.65f);
            var r = new Vector3(f.z, 0, -f.x);
            float fyaw = Mathf.Atan2(f.x, f.z) * Mathf.Rad2Deg;
            p.footR = Vector3.Lerp(p.footR, (f * 0.55f + r * 0.1f) * k + Vector3.up * AnkleY * k, lw);
            p.footL = Vector3.Lerp(p.footL, (-f * 0.45f - r * 0.12f) * k + Vector3.up * AnkleY * k, lw);
            p.yawR = Mathf.Lerp(p.yawR, fyaw, lw);
            p.yawL = Mathf.Lerp(p.yawL, fyaw - 40, lw);
            p.toeL = 35 * lw;
            p.hips = Vector3.Lerp(p.hips, f * 0.12f * k + Vector3.up * (HipsY - 0.32f) * k, lw);
            p.hipsRot = Quaternion.Slerp(p.hipsRot, Lean(f, 20), lw);
            p.spine = Quaternion.Slerp(p.spine, Quaternion.Euler(10, 0, 0), lw);
            p.handL = Vector3.Lerp(p.handL, (-f * 0.35f - r * 0.35f) * k + Vector3.up * 0.95f * k, lw);
            return p;
        }

        /// <summary>Dive toward root-space direction f: stretch, slide on the floor, kneel, stand. tau 0..1.</summary>
        public static Pose Dive(float k, float w, Vector3 f, float tau)
        {
            var r = new Vector3(f.z, 0, -f.x);
            float fyaw = Mathf.Atan2(f.x, f.z) * Mathf.Rad2Deg;
            var ready = Ready(k, w);
            var stretch = Ready(k, w);
            stretch.hips = f * 0.45f * k + Vector3.up * 0.45f * k;
            stretch.hipsRot = Lean(f, 65);
            stretch.spine = Quaternion.Euler(5, 0, 0);
            stretch.chest = Quaternion.Euler(0, 0, 0);
            stretch.neck = Quaternion.Euler(-35, 0, 0);
            stretch.footR = (f * 0.05f + r * 0.12f) * k + Vector3.up * AnkleY * k;
            stretch.footL = (-f * 0.35f - r * 0.12f) * k + Vector3.up * 0.2f * k;
            stretch.yawL = stretch.yawR = fyaw;
            stretch.toeL = 40; stretch.toeR = 30;
            stretch.handL = (f * 0.55f - r * 0.2f) * k + Vector3.up * 0.25f * k;

            var slide = stretch;
            slide.hips = f * 0.5f * k + Vector3.up * 0.3f * k;
            slide.hipsRot = Lean(f, 75);
            slide.footR = (-f * 0.4f + r * 0.12f) * k + Vector3.up * AnkleY * k;
            slide.footL = (-f * 0.5f - r * 0.12f) * k + Vector3.up * AnkleY * k;
            slide.toeL = slide.toeR = 70;
            slide.handL = (f * 0.65f - r * 0.22f) * k + Vector3.up * 0.06f * k;

            var kneel = ready;
            kneel.hips = f * 0.1f * k + Vector3.up * 0.55f * k;
            kneel.hipsRot = Lean(f, 15);
            kneel.footR = (f * 0.3f + r * 0.12f) * k + Vector3.up * AnkleY * k;
            kneel.footL = (-f * 0.3f - r * 0.12f) * k + Vector3.up * AnkleY * k;
            kneel.yawL = kneel.yawR = fyaw;
            kneel.toeL = 60;
            kneel.handL = (f * 0.25f - r * 0.25f) * k + Vector3.up * 0.55f * k;

            if (tau < 0.15f) return Pose.Lerp(ready, stretch, Mathf.SmoothStep(0, 1, tau / 0.15f));
            if (tau < 0.45f) return Pose.Lerp(stretch, slide, Mathf.SmoothStep(0, 1, (tau - 0.15f) / 0.3f));
            if (tau < 0.75f) return Pose.Lerp(slide, kneel, Mathf.SmoothStep(0, 1, (tau - 0.45f) / 0.3f));
            return Pose.Lerp(kneel, ready, Mathf.SmoothStep(0, 1, (tau - 0.75f) / 0.25f));
        }
    }
}
