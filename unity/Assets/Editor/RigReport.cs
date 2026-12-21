using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEngine;
using WallRally.Game;
using WallRally.Sim;
using WallRally.View;

namespace WallRally.EditorTools
{
    /// <summary>
    /// Batch check of the skinned characters against the sim: plays AI-vs-AI matches one tick per frame and records,
    /// per animation state, the distance between the racket sweet spot and the ball at every contact, plus the
    /// vertical head travel while running. Also renders one contact sheet per character.
    /// Entry point: Unity.exe -batchmode -quit -executeMethod WallRally.EditorTools.RigReport.CommandLine -reportDir DIR
    /// </summary>
    public static class RigReport
    {
        const int Seeds = 3;
        const int MaxTicks = 60 * 60 * 6;
        const float Dt = 1f / 60f;
        const int Cell = 300;

        sealed class Stats
        {
            public readonly Dictionary<AnimState, List<float>> hits = new Dictionary<AnimState, List<float>>();
            public readonly List<float> runBob = new List<float>();
            public readonly HashSet<AnimState> shots = new HashSet<AnimState>();
            public Sheet sheet;
        }

        public static void CommandLine()
        {
            var args = System.Environment.GetCommandLineArgs();
            int at = System.Array.IndexOf(args, "-reportDir");
            string dir = at >= 0 && at + 1 < args.Length ? args[at + 1] : "Logs/rig-report";
            Directory.CreateDirectory(dir);
            var mats = AssetDatabase.LoadAssetAtPath<Material>("Assets/Materials/Character.mat");
            var sb = new StringBuilder();
            foreach (var c in Roster.All)
            {
                var st = new Stats();
                st.sheet = new Sheet();
                for (int seed = 1; seed <= Seeds; seed++) Play(c.id, Roster.All[(seed + 1) % Roster.All.Length].id, (uint)seed, mats, st);
                Write(sb, c.id, st);
                st.sheet.Save(Path.Combine(dir, $"rig-{c.id}.png"));
            }
            File.WriteAllText(Path.Combine(dir, "rig-report.txt"), sb.ToString());
            Debug.Log("RigReport\n" + sb);
        }

        static void Play(string id, string rival, uint seed, Material mat, Stats st)
        {
            var me = Roster.Of(id); var them = Roster.Of(rival);
            var s = Match.Create(1, seed, (int)(seed % 2), me.style, them.style);
            var ai0 = Ai.Create(seed * 17 + 5, Ai.Hard);
            var ai1 = Ai.Create(seed * 31 + 7, Ai.Hard);
            var view = NewView(id, mat);
            var other = NewView(rival, mat);
            float runLo = float.MaxValue, runHi = float.MinValue; int runTicks = 0;
            var entered = new Dictionary<AnimState, int>();
            AnimState last = AnimState.Idle;
            for (int t = 0; t < MaxTicks && !Match.IsOver(s); t++)
            {
                s = Match.Step(s, Ai.Input(Ai.ViewFor(s, 0), 0, ai0), Ai.Input(Ai.ViewFor(s, 1), 1, ai1));
                view.Show(s, 0, Dt);
                other.Show(s, 1, Dt);
                var p = s.players[0];

                if (p.anim != last) { entered[p.anim] = t; last = p.anim; }
                int since = t - (entered.TryGetValue(p.anim, out var e) ? e : t);

                if (Contact(view, s, 0, out float err))
                {
                    var kind = p.anim;
                    if (!st.hits.TryGetValue(kind, out var list)) st.hits[kind] = list = new List<float>();
                    list.Add(err);
                    if (st.shots.Add(kind)) st.sheet.Capture(view, s, kind);
                }
                else if (!st.shots.Contains(p.anim) && since == Sample(p.anim) && !Swing(p.anim) && st.shots.Add(p.anim))
                    st.sheet.Capture(view, s, p.anim);

                if (p.anim == AnimState.Run && since >= 12)
                {
                    float y = view.Rig[Bone.Head].position.y;
                    runLo = Mathf.Min(runLo, y); runHi = Mathf.Max(runHi, y); runTicks++;
                }
                else
                {
                    if (runTicks >= 30) st.runBob.Add(runHi - runLo);
                    runLo = float.MaxValue; runHi = float.MinValue; runTicks = 0;
                }
            }
            Object.DestroyImmediate(view.gameObject);
            Object.DestroyImmediate(other.gameObject);
        }

        static bool Swing(AnimState a) => a == AnimState.SwingFore || a == AnimState.SwingBack || a == AnimState.Serve || a == AnimState.Lunge || a == AnimState.Dive;

        static int Sample(AnimState a) => a == AnimState.Celebrate || a == AnimState.Dejected ? 40 : a == AnimState.Idle ? 30 : 14;

        static readonly Dictionary<PlayerView, bool> lastHit = new Dictionary<PlayerView, bool>();

        /// <summary>True on the frame this side's swing connected; err = sweet spot to ball contact centre (metres).</summary>
        static bool Contact(PlayerView v, MatchState s, int side, out float err)
        {
            var p = s.players[side];
            lastHit.TryGetValue(v, out bool before);
            lastHit[v] = p.swingHit;
            err = 0;
            if (!p.swingHit || before || s.ball.lastHitter != side) return false;
            var contact = p.serving || s.ball.strike == null ? World.Of(Match.TossPoint(s)) : World.Of(s.ball.strike.contact);
            err = Vector3.Distance(v.Rig.sweet.position, contact);
            return true;
        }

        static PlayerView NewView(string id, Material mat)
        {
            var go = new GameObject("Report-" + id);
            var v = go.AddComponent<PlayerView>();
            var shadow = new Material(Shader.Find("WallRally/Clear")) { color = new Color(0, 0, 0, 0.32f) };
            v.Init(id, mat, shadow, Meshes.Disc(12));
            return v;
        }

        static void Write(StringBuilder sb, string id, Stats st)
        {
            sb.AppendLine($"== {id}");
            foreach (var kv in st.hits.OrderBy(k => k.Key))
            {
                var l = kv.Value; l.Sort();
                sb.AppendLine($"  hit {kv.Key,-10} n={l.Count,4} median={l[l.Count / 2] * 100:F1}cm p95={l[(int)(l.Count * 0.95f)] * 100:F1}cm max={l[l.Count - 1] * 100:F1}cm");
            }
            if (st.runBob.Count > 0)
            {
                var b = st.runBob; b.Sort();
                sb.AppendLine($"  run head bob n={b.Count} median={b[b.Count / 2] * 100:F1}cm max={b[b.Count - 1] * 100:F1}cm");
            }
            sb.AppendLine("  posed states: " + string.Join(",", st.shots.OrderBy(k => k)));
        }

        /// <summary>One contact sheet per character: each state from a three-quarter front view above a side view.</summary>
        sealed class Sheet
        {
            const int Cols = 5, Rows = 2;
            readonly RenderTexture rt = new RenderTexture(Cols * Cell, Rows * Cell * 2, 24);
            readonly Camera cam;
            readonly GameObject ball, marker;

            public Sheet()
            {
                cam = new GameObject("ReportCam").AddComponent<Camera>();
                cam.targetTexture = rt; cam.fieldOfView = 30; cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = new Color(0.78f, 0.82f, 0.86f);
                ball = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                ball.transform.localScale = Vector3.one * (float)(C.BALL_RADIUS * 2);
                ball.GetComponent<Renderer>().sharedMaterial = new Material(Shader.Find("WallRally/Opaque")) { color = Color.yellow };
                marker = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                marker.transform.localScale = Vector3.one * 0.05f;
                marker.GetComponent<Renderer>().sharedMaterial = new Material(Shader.Find("WallRally/Opaque")) { color = Color.red };
                cam.pixelRect = new Rect(0, 0, rt.width, rt.height);
                cam.backgroundColor = Color.gray; cam.Render();
                cam.backgroundColor = new Color(0.78f, 0.82f, 0.86f);
            }

            public void Capture(PlayerView v, MatchState s, AnimState state)
            {
                int i = (int)state;
                var p = s.players[0];
                ball.transform.position = p.serving || s.ball.strike == null ? World.Of(Match.TossPoint(s)) : World.Of(s.ball.strike.contact);
                ball.SetActive(Swing(state) || s.phase == Phase.Serve);
                marker.transform.position = v.Rig.sweet.position;
                var baked = Bake();
                var target = v.transform.position + Vector3.up * 0.95f;
                for (int view = 0; view < 2; view++)
                {
                    var dir = v.Rig.root.rotation * (view == 0 ? new Vector3(0.55f, 0.35f, 1f) : new Vector3(1f, 0.25f, 0.15f)).normalized;
                    cam.transform.position = target + dir * 6.2f;
                    cam.transform.LookAt(target);
                    cam.pixelRect = new Rect((i % Cols) * Cell, ((Rows - 1 - i / Cols) * 2 + (1 - view)) * Cell, Cell, Cell);
                    cam.Render();
                }
                foreach (var b in baked) { b.Key.enabled = true; Object.DestroyImmediate(b.Value); }
            }

            /// <summary>Batch mode has no player loop to refresh skinning, so draw a baked copy of every skinned body.</summary>
            static List<KeyValuePair<SkinnedMeshRenderer, GameObject>> Bake()
            {
                var list = new List<KeyValuePair<SkinnedMeshRenderer, GameObject>>();
                foreach (var smr in Object.FindObjectsByType<SkinnedMeshRenderer>(FindObjectsSortMode.None))
                {
                    var mesh = new Mesh();
                    smr.BakeMesh(mesh, true);
                    var go = new GameObject("Baked");
                    go.transform.SetPositionAndRotation(smr.transform.position, smr.transform.rotation);
                    go.AddComponent<MeshFilter>().sharedMesh = mesh;
                    go.AddComponent<MeshRenderer>().sharedMaterial = smr.sharedMaterial;
                    smr.enabled = false;
                    list.Add(new KeyValuePair<SkinnedMeshRenderer, GameObject>(smr, go));
                }
                return list;
            }

            public void Save(string file)
            {
                RenderTexture.active = rt;
                var tex = new Texture2D(rt.width, rt.height, TextureFormat.RGB24, false);
                tex.ReadPixels(new Rect(0, 0, rt.width, rt.height), 0, 0);
                File.WriteAllBytes(file, tex.EncodeToPNG());
                RenderTexture.active = null;
                Object.DestroyImmediate(cam.gameObject); Object.DestroyImmediate(ball); Object.DestroyImmediate(marker); rt.Release();
            }
        }
    }
}
