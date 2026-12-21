using System.IO;
using UnityEditor;
using UnityEngine;
using WallRally.Game;
using WallRally.Sim;
using WallRally.View;

namespace WallRally.EditorTools
{
    /// <summary>
    /// Renders each roster character standing idle: a close row (front, three-quarter, side, back) and a far row (front and
    /// back at 1440, then at 390) where the head covers about as many pixels as in the match camera (raw render scaled up 4x, nearest).
    /// Entry point: Unity.exe -batchmode -quit -executeMethod WallRally.EditorTools.FaceReport.CommandLine -reportDir DIR
    /// </summary>
    public static class FaceReport
    {
        const int Cell = 360;
        const int Upscale = 4;
        /// <summary>Head height in screen pixels to emulate, read off match screenshots: near player at 1440x900 and at 390x844.</summary>
        static readonly int[] FarHeadPixels = { 28, 14 };
        static readonly float[] CloseYaw = { 0, -35, 90, 180 };
        static readonly float[] FarYaw = { 0, 180 };

        public static void CommandLine()
        {
            var args = System.Environment.GetCommandLineArgs();
            int at = System.Array.IndexOf(args, "-reportDir");
            string dir = at >= 0 && at + 1 < args.Length ? args[at + 1] : "Logs/face-report";
            Directory.CreateDirectory(dir);
            var mat = AssetDatabase.LoadAssetAtPath<Material>("Assets/Materials/Character.mat");
            foreach (var c in Roster.All) Render(c.id, mat, Path.Combine(dir, $"face-{c.id}.png"));
            Debug.Log("FaceReport written to " + dir);
        }

        static void Render(string id, Material mat, string file)
        {
            var go = new GameObject("Face-" + id);
            var v = go.AddComponent<PlayerView>();
            var shadow = new Material(Shader.Find("WallRally/Clear")) { color = new Color(0, 0, 0, 0.32f) };
            v.Init(id, mat, shadow, Meshes.Disc(12));
            var me = Roster.Of(id);
            var s = Match.Create(1, 1, 1, me.style, me.style);
            for (int i = 0; i < 30; i++) v.Show(s, 0, 1f / 60f);

            var mesh = new Mesh();
            v.Rig.skin.BakeMesh(mesh, true);
            var baked = new GameObject("Baked");
            baked.transform.SetPositionAndRotation(v.Rig.skin.transform.position, v.Rig.skin.transform.rotation);
            baked.AddComponent<MeshFilter>().sharedMesh = mesh;
            baked.AddComponent<MeshRenderer>().sharedMaterial = mat;
            v.Rig.skin.enabled = false;

            var head = v.Rig[Bone.Head].position + Vector3.up * 0.1f;
            var rot = v.Rig.root.rotation;
            var sheet = new Texture2D(Cell * CloseYaw.Length, Cell * 2, TextureFormat.RGB24, false);
            var cam = new GameObject("FaceCam").AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.78f, 0.82f, 0.86f);

            cam.fieldOfView = 24;
            for (int i = 0; i < CloseYaw.Length; i++)
            {
                var dir = rot * (Quaternion.Euler(0, CloseYaw[i], 0) * new Vector3(0, 0.12f, 1).normalized);
                Shoot(cam, head, dir, 1.4f, Cell, Cell, 1, sheet, i * Cell, Cell);
            }
            for (int i = 0; i < FarHeadPixels.Length; i++)
                for (int j = 0; j < FarYaw.Length; j++)
                {
                    int raw = Cell / Upscale;
                    float half = 0.3f * v.Rig.scale * raw / FarHeadPixels[i] / 2;
                    cam.fieldOfView = 2 * Mathf.Atan(half / 8f) * Mathf.Rad2Deg;
                    var dir = rot * (Quaternion.Euler(0, FarYaw[j], 0) * new Vector3(0, 0.35f, 1).normalized);
                    Shoot(cam, head - Vector3.up * 0.2f, dir, 8f, raw, raw, Upscale, sheet, (i * FarYaw.Length + j) * Cell, 0);
                }
            File.WriteAllBytes(file, sheet.EncodeToPNG());
            Object.DestroyImmediate(cam.gameObject);
            Object.DestroyImmediate(baked);
            Object.DestroyImmediate(go);
        }

        static void Shoot(Camera cam, Vector3 target, Vector3 dir, float dist, int w, int h, int scale, Texture2D sheet, int x, int y)
        {
            var rt = new RenderTexture(w, h, 24) { antiAliasing = 1 };
            cam.targetTexture = rt;
            cam.transform.position = target + dir * dist;
            cam.transform.LookAt(target);
            cam.Render();
            RenderTexture.active = rt;
            var tex = new Texture2D(w, h, TextureFormat.RGB24, false);
            tex.ReadPixels(new Rect(0, 0, w, h), 0, 0);
            RenderTexture.active = null;
            for (int py = 0; py < h * scale; py++)
                for (int px = 0; px < w * scale; px++)
                    sheet.SetPixel(x + px, y + py, tex.GetPixel(px / scale, py / scale));
            cam.targetTexture = null;
            rt.Release();
            Object.DestroyImmediate(tex);
        }
    }
}
