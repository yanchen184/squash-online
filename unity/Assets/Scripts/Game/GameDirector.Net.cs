using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;
using WallRally.Control;
using WallRally.Sim;

namespace WallRally.Game
{
    /// <summary>
    /// Online match: the page owns the WebSocket. Local inputs run through the predictor and go to the page as
    /// "input" messages; server snapshots arrive through NetState. Score, points and the result come from snapshots.
    /// </summary>
    public sealed partial class GameDirector
    {
        /// <summary>Same as MAX_INPUT_BATCH in src/net/protocol.ts.</summary>
        const int MaxInputBatch = 12;
        /// <summary>Seconds for a drawn correction to shrink to 1/e.</summary>
        const float CorrectionDecay = 0.09f;
        /// <summary>Corrections longer than this (metres), or across a phase or point change, are applied at once.</summary>
        const double SnapDistance = 8;
        /// <summary>Fastest a drawn correction shrinks, in metres per second.</summary>
        const double BallCorrectionSpeed = 12, PlayerCorrectionSpeed = 6;

        bool online, netPaused, resultSent;
        Predictor pred;
        int[] shownPoints;
        int announced = -1;
        Vec3 ballOff;
        readonly double[] offX = new double[2], offZ = new double[2];
        MatchState held;
        bool holding;
        readonly NetStats stats = new NetStats();
        readonly List<int> batch = new List<int>();

        /// <summary>"seat,char0,char1[,auto]": seat is this player's side, char0/char1 the characters by seat.</summary>
        public void NetStart(string arg)
        {
            var a = arg.Split(',');
            if (a.Length < 3) return;
            int seat = a[0] == "1" ? 1 : 0;
            var c0 = Roster.Of(a[1]);
            var c1 = Roster.Of(a[2]);
            online = true;
            me = seat; them = 1 - seat;
            meChar = seat == 0 ? c0 : c1;
            themChar = seat == 0 ? c1 : c0;
            autoplay = a.Length > 3 && a[3] == "1";
            autoAi = Ai.Create((uint)Environment.TickCount, Ai.ProfileOf(Difficulty.Hard));
            controls = new SimpleControls(me, PullTune.Default) { snap = PullTune.Default.SnapFor(Difficulty.Normal) };
            pred = new Predictor(seat);
            InitViews(c0.id, c1.id);
            s = null; held = null; shownPoints = null; announced = -1; resultSent = false; netPaused = true;
            ClearOffsets(); stats.Reset();
            speed = 1;
            running = true;
        }

        /// <summary>One server "state" message as JSON: {ack:[n,n], last:[n,n], paused, state}.</summary>
        public void NetState(string json)
        {
            if (!online) return;
            var o = (Dictionary<string, object>)Json.Parse(json);
            var ack = (List<object>)o["ack"];
            var last = (List<object>)o["last"];
            var st = StateJson.State((Dictionary<string, object>)o["state"]);
            var before = pred.State;
            pred.Snapshot(st, (int)(double)ack[me], (int)(double)last[them]);
            netPaused = (bool)o["paused"];
            s = pred.State;
            if (before != null) KeepDrawnPosition(before, s);
            AnnounceOpponentShot(st);
            OnAuthoritative(st);
        }

        /// <summary>After a reconnect the server numbers inputs from its acknowledged sequence again.</summary>
        public void NetReset(string _) { pred?.Reset(); }

        public void NetEnd(string _) { EndOnline(); }

        void EndOnline()
        {
            online = false; pred = null; netPaused = false;
            me = 0; them = 1;
            running = false;
            batch.Clear();
        }

        void NetUpdate(float dt)
        {
            if (running && s != null && !netPaused && !finished)
            {
                acc += dt;
                int first = -1, guard = 0;
                while (acc >= C.DT && guard++ < 16)
                {
                    acc -= (float)C.DT;
                    if (hitStop > 0) hitStop--;
                    int bits = autoplay
                        ? Ai.Input(Ai.ViewFor(s, me), me, autoAi)
                        : controls.Read(s) | (pulling ? 0 : In.AUTO);
                    int seq = pred.Local(bits);
                    if (seq < 0) { acc = 0; break; }
                    if (first < 0) first = seq;
                    batch.Add(bits);
                    s = pred.State;
                    if (controls.Target == null) marker.Release();
                    foreach (var e in s.events) OnEvent(e);
                    if (batch.Count == MaxInputBatch) { SendInput(first); first = -1; }
                }
                if (batch.Count > 0) SendInput(first);
            }
            else acc = 0;
            Render(dt);
        }

        void SendInput(int first)
        {
            var sb = new StringBuilder("{\"type\":\"input\",\"seq\":").Append(first).Append(",\"bits\":[");
            for (int i = 0; i < batch.Count; i++) { if (i > 0) sb.Append(','); sb.Append(batch[i]); }
            WebBridge.Send(sb.Append("]}").ToString());
            batch.Clear();
        }

        void ClearOffsets()
        {
            ballOff = default;
            offX[0] = offX[1] = offZ[0] = offZ[1] = 0;
            held = null; holding = false;
        }

        /// <summary>Sets the offsets so the drawn ball and players stay at <paramref name="drawn"/> while the state moves to <paramref name="now"/>.</summary>
        void KeepDrawn(MatchState drawn, MatchState now)
        {
            bool reset = drawn.phase != now.phase || drawn.score.points[0] + drawn.score.points[1] != now.score.points[0] + now.score.points[1];
            var b = new Vec3(drawn.ball.p.x - now.ball.p.x, drawn.ball.p.y - now.ball.p.y, drawn.ball.p.z - now.ball.p.z);
            bool snapBall = reset || Math.Sqrt(b.x * b.x + b.y * b.y + b.z * b.z) > SnapDistance;
            ballOff = snapBall ? default : b;
            if (snapBall && !reset) stats.snaps++;
            for (int i = 0; i < 2; i++)
            {
                double dx = drawn.players[i].x - now.players[i].x, dz = drawn.players[i].z - now.players[i].z;
                bool snap = reset || Math.Sqrt(dx * dx + dz * dz) > SnapDistance;
                if (snap && !reset) stats.snaps++;
                offX[i] = snap ? 0 : dx;
                offZ[i] = snap ? 0 : dz;
            }
        }

        /// <summary>Carries the drawn ball and players over a snapshot correction, then lets the gap shrink in NetView.</summary>
        void KeepDrawnPosition(MatchState before, MatchState after)
        {
            if (holding) return;
            KeepDrawn(Offset(before), after);
        }

        MatchState Offset(MatchState x)
        {
            var v = x.Clone();
            v.ball.p = new Vec3(v.ball.p.x + ballOff.x, Math.Max(0, v.ball.p.y + ballOff.y), v.ball.p.z + ballOff.z);
            for (int i = 0; i < 2; i++)
            {
                var p = v.players[i].Clone();
                p.x += offX[i]; p.z += offZ[i];
                v.players[i] = p;
            }
            return v;
        }

        /// <summary>The predicted state with the remaining correction offsets; held still during hit-stop, then eased back.</summary>
        MatchState NetView(float dt)
        {
            if (hitStop > 0 && held != null) { holding = true; return held; }
            if (holding) { holding = false; KeepDrawn(held, s); }
            double k = Math.Exp(-dt / CorrectionDecay);
            double kb = Shrink(Math.Sqrt(ballOff.x * ballOff.x + ballOff.y * ballOff.y + ballOff.z * ballOff.z), k, BallCorrectionSpeed * dt);
            ballOff = new Vec3(ballOff.x * kb, ballOff.y * kb, ballOff.z * kb);
            for (int i = 0; i < 2; i++)
            {
                double kp = Shrink(Math.Sqrt(offX[i] * offX[i] + offZ[i] * offZ[i]), k, PlayerCorrectionSpeed * dt);
                offX[i] *= kp; offZ[i] *= kp;
            }
            var v = Offset(s);
            stats.Frame(held, v, them, dt);
            if (stats.frames >= 60) { WebBridge.Send(stats.Json()); stats.Reset(); }
            held = v;
            return v;
        }

        /// <summary>Scale for an offset of length <paramref name="len"/>: exponential decay, shrinking by at most <paramref name="maxStep"/>.</summary>
        static double Shrink(double len, double k, double maxStep) => len <= 1e-9 ? 0 : Math.Max(k, 1 - maxStep / len);

        static int ShotKeyOf(MatchState x) => (x.score.points[0] + x.score.points[1]) * 1000 + x.shotsThisRally;

        /// <summary>Calls the opponent's shot name when it reached us only through a snapshot.</summary>
        void AnnounceOpponentShot(MatchState st)
        {
            if (st.phase != Phase.Rally || st.ball.lastHitter != them || !st.ball.shot.HasValue || st.ball.shot == ShotType.Serve) return;
            int key = ShotKeyOf(st);
            if (key <= announced) return;
            announced = key;
            var text = Feel.CallText(st.ball.shot.Value, st.ball.variant);
            if (text != null) SendCall(text, them, Feel.CallHeavy(st.ball.shot.Value, st.ball.variant), st.players[them]);
        }

        void OnAuthoritative(MatchState st)
        {
            var pts = st.score.points;
            if (shownPoints != null && (pts[0] != shownPoints[0] || pts[1] != shownPoints[1]) && st.lastRally != null)
            {
                WebBridge.Send("{\"type\":\"point\",\"winner\":" + (st.lastRally.winner == me ? 0 : 1)
                    + ",\"reason\":" + WebBridge.Q(st.lastRally.reason.ToString()) + "}");
            }
            if (shownPoints == null || pts[0] != shownPoints[0] || pts[1] != shownPoints[1] || st.score.server != shownServer)
            {
                shownPoints = new[] { pts[0], pts[1] };
                shownServer = st.score.server;
                SendScore(st);
            }
            if (Match.IsOver(st) && !resultSent)
            {
                resultSent = true;
                finished = true;
                SendResult(st);
            }
        }

        int shownServer = -1;
    }
}
