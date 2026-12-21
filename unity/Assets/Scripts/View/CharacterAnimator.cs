using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>What the animator needs from the sim for one frame, with positions in rig-root space.</summary>
    public struct AnimInput
    {
        public AnimState anim;
        public int animT, swingT;
        public bool fore;
        public Vector3 velocity;
        public bool reachable;
        public Vector3 ball;
        /// <summary>True on the frame the sim reports this player's hit; contact is where the racket met the ball.</summary>
        public bool hit;
        public Vector3 contact;
        /// <summary>Waiting to serve with the ball held at the toss point.</summary>
        public bool serveReady;
        public Vector3 toss;
        public float dt;
    }

    /// <summary>
    /// Turns sim state into a skeleton pose: legs from a stride cycle (or the lunge, dive and pause poses), racket arm
    /// from the swing path timed by swingT so the sweet spot meets the ball on the hit tick, cross-faded on state changes.
    /// </summary>
    public sealed class CharacterAnimator
    {
        const float FadeTime = 0.12f;
        const float Uc = Poses.ContactU;
        const float FollowDecay = 0.25f;
        static readonly float Sweet = (float)C.SWING_SWEET, Total = (float)C.SWING_TICKS, ActiveTo = (float)C.SWING_ACTIVE_TO;

        readonly float k, w;
        float phase, clock;
        AnimState last = AnimState.Idle;
        bool lastServeReady;
        int lastSwingT = -1, hitTick = -1;
        Vector3 contact, reachDir = Vector3.forward;
        Pose shown, fadeFrom;
        float fade = 1;
        bool started;

        public CharacterAnimator(float k, float w) { this.k = k; this.w = w; }

        public Pose Update(in AnimInput i)
        {
            clock += i.dt;
            if (i.swingT < 0 || i.swingT < lastSwingT) hitTick = -1;
            if (i.hit) { hitTick = Mathf.Max(0, i.swingT); contact = i.contact; }
            if (i.anim != last && (i.anim == AnimState.Lunge || i.anim == AnimState.Dive)) reachDir = Flat(hitTick >= 0 ? contact : i.ball);
            var pose = Body(i);
            if (i.serveReady && i.swingT < 0) ServeHold(ref pose, i);
            if (i.swingT >= 0) SwingArm(ref pose, i);
            Blend(ref pose, i);
            last = i.anim;
            lastServeReady = i.serveReady;
            lastSwingT = i.swingT;
            return pose;
        }

        void Blend(ref Pose pose, in AnimInput i)
        {
            bool changed = started && (Group(i.anim) != Group(last) || i.serveReady != lastServeReady);
            if (changed) { fadeFrom = shown; fade = 0; }
            fade = Mathf.Min(1, fade + i.dt / FadeTime);
            if (fade < 1) pose = Pose.Lerp(fadeFrom, pose, Mathf.SmoothStep(0, 1, fade));
            shown = pose;
            started = true;
        }

        /// <summary>Gait states share one group so idle, shuffle and run hand over through stride size, not a fade.</summary>
        static int Group(AnimState a)
        {
            switch (a)
            {
                case AnimState.Idle: case AnimState.Run: case AnimState.Shuffle: return 0;
                case AnimState.SwingFore: case AnimState.SwingBack: case AnimState.Serve: return 1;
                default: return 2 + (int)a;
            }
        }

        static Vector3 Flat(Vector3 v)
        {
            v.y = 0;
            return v.sqrMagnitude > 1e-4f ? v.normalized : Vector3.forward;
        }

        Pose Body(in AnimInput i)
        {
            switch (i.anim)
            {
                case AnimState.Celebrate: return Poses.Celebrate(k, w, i.animT / (float)C.TICK_RATE);
                case AnimState.Dejected: return Poses.Dejected(k, w, i.animT / (float)C.TICK_RATE);
                case AnimState.Lunge: return Poses.Lunge(k, w, reachDir, Mathf.Clamp01(i.animT / (float)C.LUNGE_RECOVER_TICKS));
                case AnimState.Dive: return Poses.Dive(k, w, reachDir, Mathf.Clamp01(i.animT / (float)C.DIVE_RECOVER_TICKS));
                default: return Gait(i);
            }
        }

        Pose Gait(in AnimInput i)
        {
            var p = Poses.Ready(k, w);
            var v = i.velocity;
            v.y = 0;
            float speed = v.magnitude;
            float m = Mathf.SmoothStep(0, 1, (speed - 0.05f) / 0.6f);
            if (m <= 0)
            {
                p.hips.y += 0.006f * k * Mathf.Sin(2 * Mathf.PI * 0.6f * clock);
                p.wrist.y += 0.008f * k * Mathf.Sin(2 * Mathf.PI * 0.6f * clock + 0.6f);
                return p;
            }
            bool run = speed >= C.RUN_SPEED;
            var d = v / speed;
            float stride = (run ? Mathf.Clamp(0.5f + 0.35f * speed, 0.6f, 1.45f) : Mathf.Clamp(0.35f + 0.4f * speed, 0.35f, 0.55f)) * k * m;
            float duty = run ? 0.4f : 0.55f;
            float lift = (run ? 0.12f : 0.06f) * k * m;
            phase = Mathf.Repeat(phase + speed * i.dt * duty / Mathf.Max(stride, 0.05f * k), 1);
            float narrow = run ? m : 0;
            p.footL = Step(Vector3.Lerp(p.footL, new Vector3(-0.1f * k * w, p.footL.y, 0), narrow), d, stride, lift, duty, phase, out float liftL);
            p.footR = Step(Vector3.Lerp(p.footR, new Vector3(0.1f * k * w, p.footR.y, 0), narrow), d, stride, lift, duty, phase + 0.5f, out float liftR);
            p.toeL = liftL * 18; p.toeR = liftR * 18;
            if (run)
            {
                float yaw = Mathf.Atan2(d.x, d.z) * Mathf.Rad2Deg;
                p.yawL = Mathf.Lerp(p.yawL, yaw, m);
                p.yawR = Mathf.Lerp(p.yawR, yaw, m);
            }
            float amp = (run ? 0.016f : 0.01f) * k * m;
            p.hips.y = (Poses.HipsY - (run ? 0.06f : 0.08f)) * k - amp * Mathf.Cos(4 * Mathf.PI * (phase - duty / 2));
            p.hips += d * 0.03f * k * m;
            p.hipsRot = Poses.Lean(d, (run ? 10 : 3) * m) * p.hipsRot;
            float swing = Mathf.Sin(2 * Mathf.PI * phase) * m;
            Poses.Twist(ref p, (run ? 8 : 3) * swing);
            p.handL += d * (run ? 0.16f : 0.05f) * k * swing;
            if (run) p.wrist = Vector3.Lerp(p.wrist, new Vector3(0.25f, 1.0f, 0.15f) * k, m) - d * 0.06f * k * swing;
            return p;
        }

        /// <summary>Foot on a stride cycle: linear slide back on the floor during stance, smooth arc forward in swing.</summary>
        static Vector3 Step(Vector3 home, Vector3 d, float stride, float lift, float duty, float ph, out float up)
        {
            ph = Mathf.Repeat(ph, 1);
            float along, y;
            if (ph < duty)
            {
                along = Mathf.Lerp(stride / 2, -stride / 2, ph / duty);
                y = 0;
                up = 0;
            }
            else
            {
                float s = (ph - duty) / (1 - duty);
                along = Mathf.Lerp(-stride / 2, stride / 2, Mathf.SmoothStep(0, 1, s));
                up = Mathf.Sin(Mathf.PI * s);
                y = lift * up;
            }
            return home + d * along + Vector3.up * y;
        }

        void ServeHold(ref Pose p, in AnimInput i)
        {
            var hold = Poses.ServeReady(k, w, i.toss, (float)C.BALL_RADIUS);
            p.wrist = hold.wrist;
            p.racket = hold.racket;
            p.handL = hold.handL;
            p.hipsRot = hold.hipsRot;
            p.spine = hold.spine;
            p.chest = hold.chest;
            p.neck = hold.neck;
            p.hips.y = Mathf.Min(p.hips.y, hold.hips.y);
        }

        /// <summary>
        /// Swing progress u: before the hit it reaches the contact key at the sweet tick; after a hit on tick h it runs
        /// from the contact key to the end over the remaining ticks. The sweet spot is pulled to the ball while the ball
        /// is in reach, locked on the contact point on the hit frame, then released during the follow-through.
        /// </summary>
        void SwingArm(ref Pose p, in AnimInput i)
        {
            float t = i.swingT;
            float u;
            if (hitTick >= 0 && t > hitTick) u = Uc + (t - hitTick) / Mathf.Max(1, Total - hitTick) * (1 - Uc);
            else if (hitTick >= 0) u = Uc;
            else u = t < Sweet ? t / Sweet * Uc : Uc + (t - Sweet) / (Total - Sweet) * (1 - Uc);
            var (wrist, dir, yaw) = Poses.Swing(i.fore, u, k);
            p.wrist = wrist;
            p.racket = dir;
            Poses.Twist(ref p, yaw);
            if (i.anim == AnimState.Serve) p.handL = Vector3.Lerp(i.toss, p.handL, Mathf.SmoothStep(0, 1, u * 2));
            if (hitTick >= 0)
            {
                p.sweet = contact;
                p.sweetW = 1 - Mathf.SmoothStep(0, 1, (u - Uc) / FollowDecay);
            }
            else if (i.reachable && t <= ActiveTo)
            {
                p.sweet = i.ball;
                float pre = Mathf.SmoothStep(0, 1, (u - Uc * 0.35f) / (Uc * 0.65f));
                p.sweetW = pre * (1 - Mathf.SmoothStep(0, 1, (u - Uc) / FollowDecay));
            }
        }
    }
}
