using System;
using System.Globalization;
using UnityEngine;
using EventType = WallRally.Sim.EventType;
using WallRally.Control;
using WallRally.Sim;
using WallRally.View;

namespace WallRally.Game
{
    /// <summary>
    /// Runs one match against the computer at 60 Hz and draws it. The page sends setup and pointer
    /// messages (SendMessage "Director"); results go back through WebBridge.
    /// </summary>
    public sealed class GameDirector : MonoBehaviour
    {
        public Mats mats;
        public Camera cam;

        const int Me = 0, Them = 1;
        MatchState s;
        AiMemory ai, autoAi;
        SimpleControls controls;
        PullTracker tracker;
        bool pulling, running, finished, autoplay;
        float acc, speed = 1;
        int hitStop;
        int shotKey = -1;
        float downNx, downNy;

        PlayerView[] players;
        BallView ball;
        ShotGuide aimGuide, mineGuide, theirGuide;
        MoveMarker marker;
        CameraRig rig;
        Material shadowMat;
        Mesh disc;

        void Start()
        {
            Application.targetFrameRate = 60;
            if (cam == null) cam = Camera.main;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = CourtArt.Background;
            cam.nearClipPlane = 0.1f; cam.farClipPlane = 80;
            CourtArt.Build(mats, transform);
            shadowMat = mats.Clear(new Color(0, 0, 0, 0.32f), 1);
            disc = Meshes.Disc(28);
            players = new PlayerView[2];
            for (int i = 0; i < 2; i++)
            {
                var go = new GameObject("Player" + i);
                go.transform.SetParent(transform, false);
                players[i] = go.AddComponent<PlayerView>();
            }
            ball = new BallView(mats, transform);
            aimGuide = new ShotGuide(mats, transform, ShotGuide.Mine, Color.white, "AimGuide");
            mineGuide = new ShotGuide(mats, transform, ShotGuide.Mine, Color.white, "MyShot");
            theirGuide = new ShotGuide(mats, transform, ShotGuide.Theirs, ShotGuide.Theirs, "TheirShot");
            var mk = new GameObject("MoveMarker");
            mk.transform.SetParent(transform, false);
            marker = mk.AddComponent<MoveMarker>();
            marker.Init(mats);
            rig = new CameraRig(cam);
            Setup("dada", "jimmy", Difficulty.Normal, 1);
            WebBridge.Send("{\"type\":\"ready\",\"roster\":" + RosterJson() + "}");
        }

        static string RosterJson()
        {
            var sb = new System.Text.StringBuilder("[");
            for (int i = 0; i < Roster.All.Length; i++)
            {
                var c = Roster.All[i];
                var r = Roster.Ratings(c.style);
                if (i > 0) sb.Append(',');
                sb.Append("{\"id\":").Append(WebBridge.Q(c.id)).Append(",\"name\":").Append(WebBridge.Q(c.name))
                  .Append(",\"style\":").Append(WebBridge.Q(c.styleLabel)).Append(",\"color\":").Append(WebBridge.Q(c.color))
                  .Append(",\"stats\":[").Append(string.Join(",", r)).Append("]}");
            }
            return sb.Append(']').ToString();
        }

        // ---- messages from the page ----

        /// <summary>"me,them,difficulty,seed[,auto]" e.g. "baobo,xiaobai,normal,42".</summary>
        public void StartMatch(string arg)
        {
            var a = arg.Split(',');
            var diff = a.Length > 2 && a[2] == "easy" ? Difficulty.Easy : a.Length > 2 && a[2] == "hard" ? Difficulty.Hard : Difficulty.Normal;
            uint seed = a.Length > 3 && uint.TryParse(a[3], out var sd) ? sd : (uint)Environment.TickCount;
            autoplay = a.Length > 4 && a[4] == "1";
            Setup(a[0], a.Length > 1 ? a[1] : "jimmy", diff, seed);
        }

        /// <summary>Starts the clock after the page's countdown.</summary>
        public void Go(string _) { running = true; }

        public void SetSpeed(string v) { if (float.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out var f)) speed = Mathf.Clamp(f, 0.25f, 8); }

        public void SetAutoplay(string v) { autoplay = v == "1"; }

        /// <summary>"cssX,cssY,timeMs,nx,ny" where nx, ny are 0..1 from the canvas top-left.</summary>
        public void PointerDown(string v)
        {
            if (!Parse(v, out var x, out var y, out var t, out var nx, out var ny)) return;
            tracker = new PullTracker(x, y, t);
            pulling = false;
            downNx = (float)nx; downNy = (float)ny;
        }

        public void PointerMove(string v)
        {
            if (tracker == null || !Parse(v, out var x, out var y, out var t, out _, out _)) return;
            tracker.Add(x, y, t);
            if (!pulling && Dist(x, y) >= PullTune.Default.deadPx) pulling = true;
            if (pulling && s.phase != Phase.MatchOver) controls.Hold(s, tracker.Read(t));
        }

        public void PointerUp(string v)
        {
            if (tracker == null || !Parse(v, out var x, out var y, out var t, out _, out _)) return;
            tracker.Add(x, y, t);
            if (pulling)
            {
                if (Dist(x, y) >= PullTune.Default.deadPx)
                {
                    var shot = controls.Release(s, tracker.Read(t));
                    WebBridge.Send("{\"type\":\"pull\",\"label\":" + WebBridge.Q(PullModel.Label(shot)) + "}");
                }
                else controls.CancelAim();
            }
            else Tap(downNx, downNy);
            tracker = null;
            pulling = false;
        }

        public void PointerCancel(string _) { tracker = null; pulling = false; controls?.CancelAim(); }

        /// <summary>Pull radius in CSS px and snap for the chosen difficulty, sent by the page on resize.</summary>
        public void SetPullRadius(string v)
        {
            if (controls != null && double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out var r)) controls.radiusPx = r;
        }

        double Dist(double x, double y) => Math.Sqrt((x - tracker.x0) * (x - tracker.x0) + (y - tracker.y0) * (y - tracker.y0));

        static bool Parse(string v, out double x, out double y, out double t, out double nx, out double ny)
        {
            x = y = t = nx = ny = 0;
            var a = v.Split(',');
            if (a.Length < 5) return false;
            var c = CultureInfo.InvariantCulture;
            return double.TryParse(a[0], NumberStyles.Float, c, out x) && double.TryParse(a[1], NumberStyles.Float, c, out y)
                && double.TryParse(a[2], NumberStyles.Float, c, out t) && double.TryParse(a[3], NumberStyles.Float, c, out nx)
                && double.TryParse(a[4], NumberStyles.Float, c, out ny);
        }

        void Tap(float nx, float ny)
        {
            var ray = cam.ViewportPointToRay(new Vector3(nx, 1 - ny, 0));
            if (Mathf.Abs(ray.direction.y) < 1e-4f) return;
            float k = -ray.origin.y / ray.direction.y;
            if (k <= 0) return;
            var hit = ray.origin + ray.direction * k;
            controls.MoveTo(World.SpotOf(hit));
            if (controls.Target.HasValue) marker.Place(World.Of(controls.Target.Value.x, 0, controls.Target.Value.z));
        }

        // ---- match ----

        Character meChar, themChar;
        Difficulty difficulty;

        void Setup(string me, string them, Difficulty diff, uint seed)
        {
            meChar = Roster.Of(me); themChar = Roster.Of(them); difficulty = diff;
            s = Match.Create(1, seed, 0, meChar.style, themChar.style);
            ai = Ai.Create(seed * 17 + 5, Ai.ProfileOf(diff));
            autoAi = Ai.Create(seed * 31 + 7, Ai.ProfileOf(Difficulty.Hard));
            controls = new SimpleControls(Me, PullTune.Default) { snap = PullTune.Default.SnapFor(diff) };
            players[0].Init(new PlayerSheets(meChar.id), shadowMat, disc);
            players[1].Init(new PlayerSheets(themChar.id), shadowMat, disc);
            running = false; finished = false; acc = 0; hitStop = 0; shotKey = -1; tracker = null; pulling = false;
            rig.Reset();
            marker.Release();
            Render(0);
            SendScore();
        }

        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            if (running && !finished)
            {
                acc += dt * speed;
                int guard = 0;
                while (acc >= C.DT && guard++ < 64)
                {
                    acc -= (float)C.DT;
                    if (hitStop > 0) { hitStop--; continue; }
                    Tick();
                    if (finished) break;
                }
            }
            Render(dt);
        }

        void Tick()
        {
            int in0 = autoplay
                ? Ai.Input(Ai.ViewFor(s, Me), Me, autoAi)
                : controls.Read(s) | (pulling ? 0 : In.AUTO);
            int in1 = Ai.Input(Ai.ViewFor(s, Them), Them, ai);
            s = Match.Step(s, in0, in1);
            if (controls.Target == null) marker.Release();
            foreach (var e in s.events) OnEvent(e);
            if (Match.IsOver(s) && !finished)
            {
                finished = true;
                WebBridge.Send("{\"type\":\"result\",\"winner\":" + s.score.winner + ",\"me\":" + s.score.points[0] + ",\"them\":" + s.score.points[1] + "}");
            }
        }

        void OnEvent(SimEvent e)
        {
            switch (e.type)
            {
                case EventType.Hit:
                    if (e.shot == ShotType.Serve) break;
                    var stroke = Feel.StrokeOf(s.players[e.side].key, e);
                    var imp = Feel.HitImpact(e, stroke, Me);
                    hitStop = Math.Max(hitStop, imp.stopFrames);
                    if (imp.shake > 0) rig.Shake(imp.shake, imp.shakeMs);
                    if (Feel.Heavy(stroke) && e.quality != Quality.Loose) rig.DoKick(CameraRig.Kick.Kill);
                    else if (e.reach == Reach.Dive) rig.DoKick(CameraRig.Kick.Save);
                    else if (e.side == Me) rig.DoKick(CameraRig.Kick.Hit);
                    var text = Feel.CallText(e.shot, e.variant);
                    if (text != null)
                    {
                        var p = s.players[e.side];
                        var sp = cam.WorldToViewportPoint(World.Of(p.x, 2.1, p.z));
                        WebBridge.Send("{\"type\":\"call\",\"text\":" + WebBridge.Q(text) + ",\"side\":" + (e.side == Me ? "\"me\"" : "\"opp\"")
                            + ",\"heavy\":" + (Feel.CallHeavy(e.shot, e.variant) ? "true" : "false")
                            + ",\"x\":" + F(sp.x) + ",\"y\":" + F(1 - sp.y) + "}");
                    }
                    break;
                case EventType.Wall:
                    if (e.wall == Wall.Front && e.speed >= Feel.FrontHardSpeed) rig.Shake(Feel.Front.shake, Feel.Front.shakeMs);
                    break;
                case EventType.RallyEnd:
                    rig.DoKick(CameraRig.Kick.Point);
                    WebBridge.Send("{\"type\":\"point\",\"winner\":" + e.winner + ",\"reason\":" + WebBridge.Q(e.reason.ToString()) + "}");
                    SendScore();
                    break;
            }
        }

        void SendScore()
        {
            WebBridge.Send("{\"type\":\"score\",\"me\":" + s.score.points[0] + ",\"them\":" + s.score.points[1] + ",\"server\":" + s.score.server
                + ",\"meId\":" + WebBridge.Q(meChar.id) + ",\"themId\":" + WebBridge.Q(themChar.id) + "}");
        }

        static string F(float v) => v.ToString("0.###", CultureInfo.InvariantCulture);

        void Render(float dt)
        {
            float step = hitStop > 0 ? 0 : dt * speed;
            for (int i = 0; i < 2; i++) players[i].Show(s.players[i], cam, step);
            bool ballShown = s.phase == Phase.Serve || s.phase == Phase.Rally || s.phase == Phase.Point;
            ball.Show(s.ball.p, ballShown);
            aimGuide.Show(pulling ? controls.Preview : null);
            UpdateShotGuide();
            marker.Tick(dt);
            rig.Update(dt, s.players[Me], s.players[Them], ballShown ? s.ball.p : (Vec3?)null);
        }

        void UpdateShotGuide()
        {
            int striker = s.ball.lastHitter;
            int key = s.phase == Phase.Rally && striker != -1 ? s.shotsThisRally : -1;
            if (key == shotKey) return;
            shotKey = key;
            var p = key != -1 ? Aim.StrikePreview(s.ball) : null;
            mineGuide.Show(striker == Me ? p : null);
            theirGuide.Show(striker == Them ? p : null);
        }
    }
}
