using UnityEngine;

namespace WallRally.View
{
    /// <summary>Poses the skeleton: forward kinematics for the torso, two-bone IK for limbs, racket aimed at its target.</summary>
    public sealed partial class CharacterRig
    {
        const int ReachPasses = 4;
        const float MaxStep = 0.4f, MaxDrop = 0.45f, MaxRise = 0.12f, MaxBend = 40f;
        static readonly Vector3 KneePole = new Vector3(0, 0, 1);
        static readonly Vector3 ElbowPoleR = new Vector3(0.6f, -0.4f, -0.7f);
        static readonly Vector3 ElbowPoleL = new Vector3(-0.6f, -0.4f, -0.7f);

        public float ArmLength => upperArm + foreArm;

        /// <summary>Sets every bone from the pose. Returns the distance the sweet spot is left short of its target.</summary>
        public float Solve(Pose p)
        {
            Torso(p);
            if (p.sweetW > 0) Reach(ref p);
            Leg(Bone.ThighL, p.footL, p.yawL, p.toeL);
            Leg(Bone.ThighR, p.footR, p.yawR, p.toeR);
            Arm(Bone.UpperArmL, p.handL, ElbowPoleL);
            this[Bone.HandL].rotation = this[Bone.ForearmL].rotation;
            return RacketArm(p);
        }

        void Torso(in Pose p)
        {
            var hips = this[Bone.Hips];
            hips.localPosition = p.hips;
            hips.localRotation = p.hipsRot;
            this[Bone.Spine].localRotation = p.spine;
            this[Bone.Chest].localRotation = p.chest;
            this[Bone.Neck].localRotation = Quaternion.Slerp(Quaternion.identity, p.neck, 0.4f);
            this[Bone.Head].localRotation = Quaternion.Slerp(Quaternion.identity, p.neck, 0.6f);
        }

        /// <summary>
        /// When the sweet-spot target is beyond arm plus racket, steps the hips toward it (the near foot follows),
        /// drops or raises them, then bends the trunk; each by up to its limit and scaled by the pose weight.
        /// </summary>
        void Reach(ref Pose p)
        {
            float reach = ArmLength * 0.98f + SweetSpot;
            Vector3 target = root.TransformPoint(p.sweet);
            Vector3 step = Vector3.zero;
            float rise = 0;
            for (int i = 0; i < ReachPasses; i++)
            {
                var d = target - this[Bone.UpperArmR].position;
                float need = d.magnitude - reach;
                if (need <= 0.001f) return;
                var move = root.InverseTransformDirection(d.normalized * need * p.sweetW);
                var flat = Vector3.ClampMagnitude(step + new Vector3(move.x, 0, move.z), MaxStep * scale) - step;
                float dy = Mathf.Clamp(rise + move.y, -MaxDrop * scale, MaxRise * scale) - rise;
                step += flat; rise += dy;
                p.hips += flat + Vector3.up * dy;
                bool rightSide = Vector3.Dot(flat, Vector3.right) >= 0;
                if (rightSide) { p.footR += flat * 1.3f; p.footL += flat * 0.4f; }
                else { p.footL += flat * 1.3f; p.footR += flat * 0.4f; }
                this[Bone.Hips].localPosition = p.hips;
                need = (target - this[Bone.UpperArmR].position).magnitude - reach;
                if (need > 0.001f && i >= 1) Bend(target, need * p.sweetW);
            }
        }

        void Bend(Vector3 target, float need)
        {
            var spine = this[Bone.Spine];
            var lever = this[Bone.UpperArmR].position - spine.position;
            var toward = target - spine.position;
            var axis = Vector3.Cross(lever, toward);
            if (axis.sqrMagnitude < 1e-8f) return;
            float bent = Quaternion.Angle(Quaternion.identity, spine.localRotation);
            float angle = Mathf.Min(need / Mathf.Max(lever.magnitude, 0.1f) * Mathf.Rad2Deg, Mathf.Max(0, MaxBend - bent));
            spine.rotation = Quaternion.AngleAxis(angle, axis.normalized) * spine.rotation;
        }

        void Leg(Bone thigh, Vector3 foot, float yaw, float toe)
        {
            int t = (int)thigh;
            var ankle = root.TransformPoint(foot);
            Chain(t, ankle, root.TransformDirection(KneePole), KneePole);
            bones[t + 2].rotation = root.rotation * Quaternion.Euler(toe, yaw, 0);
        }

        void Arm(Bone upper, Vector3 hand, Vector3 pole)
        {
            Chain((int)upper, root.TransformPoint(hand), root.TransformDirection(pole), new Vector3(0, 0, -1));
        }

        /// <summary>Two-bone IK from bones[b] through bones[b+1] to bones[b+2]; returns where the end lands.</summary>
        Vector3 Chain(int b, Vector3 target, Vector3 pole, Vector3 bindPole)
        {
            var s = bones[b].position;
            float l1 = Vector3.Distance(bind[b], bind[b + 1]);
            float l2 = Vector3.Distance(bind[b + 1], bind[b + 2]);
            var joint = Joint(s, target, l1, l2, pole);
            Aim(b, joint - s, pole, bindPole);
            Aim(b + 1, target - joint, pole, bindPole);
            return bones[b + 2].position;
        }

        static Vector3 Joint(Vector3 s, Vector3 t, float l1, float l2, Vector3 pole)
        {
            var d = t - s;
            float len = d.magnitude;
            var dir = len > 1e-5f ? d / len : Vector3.down;
            float dist = Mathf.Clamp(len, Mathf.Abs(l1 - l2) + 1e-3f, (l1 + l2) * 0.9999f);
            float a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
            float h = Mathf.Sqrt(Mathf.Max(0, l1 * l1 - a * a));
            var bend = Vector3.ProjectOnPlane(pole, dir);
            if (bend.sqrMagnitude < 1e-8f) bend = Vector3.ProjectOnPlane(Vector3.forward, dir);
            return s + dir * a + bend.normalized * h;
        }

        /// <summary>Rotates bone b so its bind direction (to its child) points along dir, twisted so its bind pole follows pole.</summary>
        void Aim(int b, Vector3 dir, Vector3 pole, Vector3 bindPole)
        {
            var bindDir = bind[b + 1] - bind[b];
            if (dir.sqrMagnitude < 1e-10f) return;
            bones[b].rotation = Quaternion.LookRotation(dir, pole) * Quaternion.Inverse(Quaternion.LookRotation(bindDir, bindPole));
        }

        /// <summary>
        /// Puts the right wrist where the pose wants it, or, when the sweet spot is pulled to a target, on the sphere of
        /// racket length around that target as close to the posed wrist as the arm allows.
        /// </summary>
        float RacketArm(in Pose p)
        {
            var shoulder = this[Bone.UpperArmR].position;
            var dir = root.TransformDirection(p.racket).normalized;
            var wrist = root.TransformPoint(p.wrist);
            var posed = wrist + dir * SweetSpot;
            var goal = Vector3.Lerp(posed, root.TransformPoint(p.sweet), p.sweetW);
            var want = goal - dir * SweetSpot;
            float arm = ArmLength * 0.995f;
            if ((want - shoulder).magnitude > arm) want = OnReach(shoulder, goal, arm, want);
            var landed = Chain((int)Bone.UpperArmR, want, root.TransformDirection(ElbowPoleR), new Vector3(0, 0, -1));
            var aim = goal - landed;
            dir = aim.sqrMagnitude > 1e-6f ? aim.normalized : dir;
            var face = Vector3.ProjectOnPlane(root.forward, dir);
            if (face.sqrMagnitude < 1e-4f) face = Vector3.ProjectOnPlane(Vector3.up, dir);
            this[Bone.HandR].rotation = Quaternion.LookRotation(face.normalized, -dir);
            return p.sweetW > 0 ? Vector3.Distance(sweet.position, goal) : 0;
        }

        /// <summary>Point within arm reach of the shoulder and racket length from the goal, nearest to the preferred wrist.</summary>
        static Vector3 OnReach(Vector3 shoulder, Vector3 goal, float arm, Vector3 preferred)
        {
            var d = goal - shoulder;
            float len = d.magnitude;
            if (len < 1e-5f) return preferred;
            var axis = d / len;
            if (len >= arm + SweetSpot) return shoulder + axis * arm;
            if (len <= Mathf.Abs(arm - SweetSpot)) return preferred;
            float a = (arm * arm - SweetSpot * SweetSpot + len * len) / (2 * len);
            float h = Mathf.Sqrt(Mathf.Max(0, arm * arm - a * a));
            var side = Vector3.ProjectOnPlane(preferred - shoulder, axis);
            if (side.sqrMagnitude < 1e-8f) side = Vector3.ProjectOnPlane(Vector3.up, axis);
            return shoulder + axis * a + side.normalized * h;
        }

        /// <summary>World-space box around the posed body and racket.</summary>
        public Bounds PosedBounds()
        {
            var b = new Bounds(bones[0].position, Vector3.zero);
            foreach (var t in bones) b.Encapsulate(t.position);
            b.Encapsulate(sweet.position);
            b.Encapsulate(this[Bone.Head].position + Vector3.up * 0.28f * scale);
            b.Expand(new Vector3(0.24f, 0.05f, 0.24f) * scale);
            return b;
        }
    }
}
