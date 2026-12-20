using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>
    /// Play camera behind the back glass: playPose from src/render/camera.ts, auto zoom from
    /// src/render/autoCamera.ts (desiredZoom + ZoomRig, capped by FitZoom so both players and the ball stay on screen), and screen shake.
    /// </summary>
    public sealed class CameraRig
    {
        public enum Kick { Hit, Save, Point, Kill }
        static readonly float[] KickAmp = { 0.05f, 0.1f, 0.09f, 0.16f };
        static readonly float[] KickDur = { 0.35f, 0.45f, 0.6f, 0.55f };
        const float FitMargin = 0.95f, BodyHalfWidth = 0.45f, BodyHeight = 1.9f;
        const float FrameOmega = 3, OutRate = 2, NearZ = 5, FarZ = 9, LobFrom = 2.4f, LobFull = 5;

        readonly Camera cam;
        float camX = (float)C.CENTER_X;
        float logFrame, vel, kickAmp, kickDur = 1, kickT = 1, zoom = 1;
        float shakeAmp, shakeDur, shakeT;
        float fitAspect = -1;
        PortraitFit fit;
        /// <summary>Screen height fraction (from the bottom) below the page HUD, where the front wall top is framed in portrait.</summary>
        const float PortraitTop = 0.86f;
        /// <summary>Screen height fraction (from the bottom) the court floor may reach in portrait.</summary>
        const float PortraitBottom = 0.07f;

        /// <summary>Portrait camera placement at zoom 1: height, distance behind the back wall, pitch and vertical half-angle tangent.</summary>
        public struct PortraitFit { public float height, back, pitch, halfTan, top, bottom; }
        public float Zoom => zoom;

        public CameraRig(Camera cam) { this.cam = cam; }

        bool Portrait => cam.aspect < 1;
        float MinZ => Portrait ? 0.84f : 0.88f;
        float MaxZ => Portrait ? 1.26f : 1.14f;
        float Punch => Portrait ? 1f : 0.6f;
        float Rate => Portrait ? 0.45f : 0.35f;

        public void Reset() { logFrame = 0; vel = 0; kickT = kickDur; zoom = 1; shakeT = shakeDur; camX = (float)C.CENTER_X; }

        public void DoKick(Kick k)
        {
            float now = kickAmp * Envelope(kickT / kickDur);
            if (now >= KickAmp[(int)k]) return;
            kickAmp = KickAmp[(int)k]; kickDur = KickDur[(int)k]; kickT = 0;
        }

        /// <summary>Starts a shake of amplitude amp (metres) for ms milliseconds unless a stronger one is running.</summary>
        public void Shake(float amp, float ms)
        {
            float left = shakeDur > 0 ? 1 - Mathf.Clamp01(shakeT / shakeDur) : 0;
            if (shakeAmp * left * left >= amp) return;
            shakeAmp = amp; shakeDur = ms / 1000f; shakeT = 0;
        }

        public void Update(float dt, Player me, Player them, Vec3? ball)
        {
            float step = Mathf.Clamp(dt, 0, 0.1f);
            camX += ((float)C.CENTER_X + ((float)me.x - (float)C.CENTER_X) * 0.45f - camX) * Mathf.Min(1, dt * 4);

            bool portrait = Portrait;
            if (portrait && cam.aspect != fitAspect) { fitAspect = cam.aspect; fit = FitPortrait(fitAspect); }
            var pos = World.Of(camX, portrait ? fit.height : 5.1, C.COURT_L + (portrait ? fit.back : 3.9));
            var target = World.Of(C.CENTER_X + (camX - C.CENTER_X) * 0.5, 0.9, portrait ? 3.6 : 3.2);
            float halfTan;
            if (portrait)
            {
                halfTan = fit.halfTan;
                var flat = new Vector3(target.x - pos.x, 0, target.z - pos.z).normalized;
                target = pos + flat + Vector3.down * Mathf.Tan(fit.pitch);
            }
            else
            {
                float baseFov = cam.aspect >= 1.2f ? 50 : Mathf.Min(82, 50 * Mathf.Pow(1.2f / cam.aspect, 0.75f));
                halfTan = Mathf.Tan(baseFov * Mathf.Deg2Rad / 2);
            }
            var rot = Quaternion.LookRotation(target - pos, Vector3.up);

            float lo = MinZ, hi = MaxZ;
            float rear = Mathf.Max((float)me.z, (float)them.z);
            if (ball.HasValue && ball.Value.y < LobFrom) rear = Mathf.Max(rear, (float)ball.Value.z);
            float near = hi + (1 - hi) * Smooth((rear - NearZ) / (FarZ - NearZ));
            float lob = ball.HasValue ? Smooth(((float)ball.Value.y - LobFrom) / (LobFull - LobFrom)) : 0;
            float frame = near + (lo - near) * lob;
            frame = Mathf.Min(frame, FitZoom(pos, rot, halfTan, portrait, me, them, ball));

            float goal = Mathf.Log(Mathf.Clamp(frame, lo, hi));
            float accel = FrameOmega * FrameOmega * (goal - logFrame) - 2 * FrameOmega * vel;
            vel = Mathf.Clamp(vel + accel * step, -Rate * OutRate, Rate);
            logFrame = Mathf.Clamp(logFrame + vel * step, Mathf.Log(lo), Mathf.Log(hi));
            kickT = Mathf.Min(kickDur, kickT + step);
            float env = kickAmp * Punch * Envelope(kickT / kickDur);
            zoom = Mathf.Exp(logFrame) * (1 + env);
            cam.fieldOfView = 2 * Mathf.Atan(halfTan / zoom) * Mathf.Rad2Deg;

            if (shakeT < shakeDur)
            {
                shakeT += dt;
                float k = 1 - Mathf.Clamp01(shakeT / shakeDur);
                float a = shakeAmp * k * k;
                var off = new Vector3(Random.Range(-a, a), Random.Range(-a, a), 0);
                pos += off; target += off;
            }
            cam.transform.position = pos;
            cam.transform.rotation = rot;
        }

        /// <summary>
        /// Largest zoom at which both players (feet to head, half a body width each side) and the ball stay inside
        /// FitMargin of the screen; in portrait the top edge is PortraitTop, below the page HUD.
        /// </summary>
        float FitZoom(Vector3 pos, Quaternion rot, float halfTan, bool portrait, Player me, Player them, Vec3? ball)
        {
            var inv = Quaternion.Inverse(rot);
            float top = portrait ? 2 * PortraitTop - 1 : 1, bottom = portrait ? 1 - 2 * PortraitBottom : 1;
            float cap = float.MaxValue;
            void Limit(Vector3 world)
            {
                var v = inv * (world - pos);
                if (v.z <= 0.1f) return;
                float sx = Mathf.Abs(v.x / v.z), sy = v.y / v.z;
                if (sx > 1e-4f) cap = Mathf.Min(cap, halfTan * cam.aspect * FitMargin / sx);
                if (sy > 1e-4f) cap = Mathf.Min(cap, halfTan * top * FitMargin / sy);
                else if (sy < -1e-4f) cap = Mathf.Min(cap, halfTan * bottom * FitMargin / -sy);
            }
            void LimitBody(Player p)
            {
                for (int side = -1; side <= 1; side += 2)
                {
                    Limit(World.Of(p.x + side * BodyHalfWidth, 0, p.z));
                    Limit(World.Of(p.x + side * BodyHalfWidth, BodyHeight, p.z));
                }
            }
            LimitBody(me);
            LimitBody(them);
            if (ball.HasValue) Limit(World.Of(ball.Value.x, ball.Value.y, ball.Value.z));
            return cap;
        }

        /// <summary>
        /// Portrait framing at zoom 1. Searches camera height, distance behind the back wall and pitch for the placement
        /// whose court (front wall top corners, front floor corners, floor near the back wall) fits the screen width and
        /// spans the most screen height between PortraitBottom and PortraitTop; ties go to the narrower field of view.
        /// </summary>
        public static PortraitFit FitPortrait(float aspect)
        {
            double w = C.COURT_W, l = C.COURT_L, cx = C.CENTER_X, back = l - 0.8, inset = 0.4;
            var pts = new[]
            {
                new Vector3(0, 0, 0), new Vector3((float)w, 0, 0),
                new Vector3(0, (float)C.FRONT_OUT, 0), new Vector3((float)w, (float)C.FRONT_OUT, 0),
                new Vector3((float)inset, 0, (float)back), new Vector3((float)(w - inset), 0, (float)back),
                new Vector3((float)cx, 0, (float)l),
            };
            float topNdc = 2 * PortraitTop - 1, bottomNdc = 1 - 2 * PortraitBottom;
            var best = new PortraitFit { height = 6.2f, back = 4.6f, pitch = 0.6f, halfTan = 1 };
            float bestSpan = -1;
            for (int hi = 0; hi <= 28; hi++)
            for (int bi = 0; bi <= 24; bi++)
            {
                float h = 5 + hi * 0.25f, camZ = (float)l + bi * 0.25f;
                for (int pi = 20; pi <= 170; pi++)
                {
                    float p = pi * 0.5f * Mathf.Deg2Rad, cos = Mathf.Cos(p), sin = Mathf.Sin(p), need = 0, lo = float.MaxValue, up = float.MinValue;
                    bool seen = true;
                    foreach (var q in pts)
                    {
                        float dx = q.x - (float)cx, dy = q.y - h, dz = camZ - q.z;
                        float zc = dz * cos - dy * sin, yc = dy * cos + dz * sin;
                        if (zc <= 0.1f) { seen = false; break; }
                        float t = yc / zc;
                        need = Mathf.Max(need, Mathf.Abs(dx / zc) / aspect, t > 0 ? t / topNdc : -t / bottomNdc);
                        lo = Mathf.Min(lo, t); up = Mathf.Max(up, t);
                    }
                    if (!seen) continue;
                    float span = (up - lo) / need;
                    bool better = span > bestSpan + 0.01f || (span > bestSpan - 0.01f && need < best.halfTan);
                    if (!better) continue;
                    bestSpan = Mathf.Max(bestSpan, span);
                    best = new PortraitFit { height = h, back = bi * 0.25f, pitch = p, halfTan = need, top = (up / need + 1) / 2, bottom = (lo / need + 1) / 2 };
                }
            }
            return best;
        }

        static float Smooth(float u) { float c = Mathf.Clamp01(u); return c * c * (3 - 2 * c); }

        static float Envelope(float u)
        {
            if (u <= 0 || u >= 1) return 0;
            if (u < 0.25f) { float k = u / 0.25f; return k * k * (3 - 2 * k); }
            float q = (u - 0.25f) / 0.75f;
            return 1 - q * q * (3 - 2 * q);
        }
    }
}
