using UnityEngine;
using WallRally.Sim;

namespace WallRally.View
{
    /// <summary>
    /// Play camera behind the back glass: playPose from src/render/camera.ts, auto zoom from
    /// src/render/autoCamera.ts (desiredZoom + ZoomRig; fitZoom is not ported), and screen shake.
    /// </summary>
    public sealed class CameraRig
    {
        public enum Kick { Hit, Save, Point, Kill }
        static readonly float[] KickAmp = { 0.05f, 0.1f, 0.09f, 0.16f };
        static readonly float[] KickDur = { 0.35f, 0.45f, 0.6f, 0.55f };
        const float FrameOmega = 3, OutRate = 2, NearZ = 5, FarZ = 9, LobFrom = 2.4f, LobFull = 5;

        readonly Camera cam;
        float camX = (float)C.CENTER_X;
        float logFrame, vel, kickAmp, kickDur = 1, kickT = 1, zoom = 1;
        float shakeAmp, shakeDur, shakeT;
        float fitAspect = -1, fitPitch, fitHalfTan;
        const float PortraitHeight = 6.2f, PortraitBack = 4.6f;
        /// <summary>Screen height fraction (from the bottom) below the page HUD, where the front wall top is framed in portrait.</summary>
        const float PortraitTop = 0.86f;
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

            float lo = MinZ, hi = MaxZ;
            float rear = Mathf.Max((float)me.z, (float)them.z);
            if (ball.HasValue && ball.Value.y < LobFrom) rear = Mathf.Max(rear, (float)ball.Value.z);
            float near = hi + (1 - hi) * Smooth((rear - NearZ) / (FarZ - NearZ));
            float lob = ball.HasValue ? Smooth(((float)ball.Value.y - LobFrom) / (LobFull - LobFrom)) : 0;
            float frame = near + (lo - near) * lob;

            float goal = Mathf.Log(Mathf.Clamp(frame, lo, hi));
            float accel = FrameOmega * FrameOmega * (goal - logFrame) - 2 * FrameOmega * vel;
            vel = Mathf.Clamp(vel + accel * step, -Rate * OutRate, Rate);
            logFrame = Mathf.Clamp(logFrame + vel * step, Mathf.Log(lo), Mathf.Log(hi));
            kickT = Mathf.Min(kickDur, kickT + step);
            float env = kickAmp * Punch * Envelope(kickT / kickDur);
            zoom = Mathf.Exp(logFrame) * (1 + env);

            bool portrait = Portrait;
            var pos = World.Of(camX, portrait ? PortraitHeight : 5.1, C.COURT_L + (portrait ? PortraitBack : 3.9));
            var target = World.Of(C.CENTER_X + (camX - C.CENTER_X) * 0.5, 0.9, portrait ? 3.6 : 3.2);
            float halfTan;
            if (portrait)
            {
                if (cam.aspect != fitAspect) { fitAspect = cam.aspect; FitPortrait(fitAspect, out fitPitch, out fitHalfTan); }
                halfTan = fitHalfTan;
                var flat = new Vector3(target.x - pos.x, 0, target.z - pos.z).normalized;
                target = pos + flat + Vector3.down * Mathf.Tan(fitPitch);
            }
            else
            {
                float baseFov = cam.aspect >= 1.2f ? 50 : Mathf.Min(82, 50 * Mathf.Pow(1.2f / cam.aspect, 0.75f));
                halfTan = Mathf.Tan(baseFov * Mathf.Deg2Rad / 2);
            }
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
            cam.transform.rotation = Quaternion.LookRotation(target - pos, Vector3.up);
        }

        /// <summary>
        /// Portrait framing at zoom 1: the pitch and the smallest vertical half-angle tangent that keep the front wall
        /// top below the HUD (screen fraction PortraitTop from the bottom) and the floor near the back wall inside the
        /// screen width and above the bottom edge.
        /// </summary>
        static void FitPortrait(float aspect, out float pitch, out float halfTan)
        {
            double w = C.COURT_W, l = C.COURT_L, cx = C.CENTER_X, back = l - 0.8, inset = 0.4;
            var pts = new[]
            {
                new Vector3(0, 0, 0), new Vector3((float)w, 0, 0),
                new Vector3(0, (float)C.FRONT_OUT, 0), new Vector3((float)w, (float)C.FRONT_OUT, 0),
                new Vector3((float)inset, 0, (float)back), new Vector3((float)(w - inset), 0, (float)back),
                new Vector3((float)cx, 0, (float)l),
            };
            float topNdc = 2 * PortraitTop - 1, camZ = (float)(l + PortraitBack);
            pitch = 0.6f; halfTan = 1;
            for (int i = 100; i < 850; i++)
            {
                float p = i / 10f * Mathf.Deg2Rad, cos = Mathf.Cos(p), sin = Mathf.Sin(p), need = 0;
                foreach (var q in pts)
                {
                    float dx = q.x - (float)cx, dy = q.y - PortraitHeight, dz = camZ - q.z;
                    float zc = dz * cos - dy * sin, yc = dy * cos + dz * sin;
                    if (zc <= 0.1f) { need = float.MaxValue; break; }
                    need = Mathf.Max(need, Mathf.Abs(dx / zc) / aspect, yc > 0 ? yc / zc / topNdc : -yc / zc);
                }
                if (need < halfTan || i == 100) { halfTan = need; pitch = p; }
            }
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
