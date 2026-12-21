using System.IO;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using WallRally.Game;
using WallRally.View;

namespace WallRally.EditorTools
{
    /// <summary>Writes Assets/Scenes/Main.unity: camera plus the GameDirector with its material templates.</summary>
    public static class SceneBuilder
    {
        public const string ScenePath = "Assets/Scenes/Main.unity";
        const string MatDir = "Assets/Materials";

        [MenuItem("Wall Rally/Rebuild Main Scene")]
        public static void RebuildMainScene()
        {
            Directory.CreateDirectory(MatDir);
            Directory.CreateDirectory(Path.GetDirectoryName(ScenePath));
            var mats = new Mats
            {
                textured = MaterialAsset("Textured", "WallRally/Opaque"),
                color = MaterialAsset("Color", "WallRally/Opaque"),
                transparent = MaterialAsset("Transparent", "WallRally/Clear"),
                character = MaterialAsset("Character", "WallRally/Character"),
            };

            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 50;
            RenderSettings.ambientLight = Color.white;

            var director = new GameObject("Director").AddComponent<GameDirector>();
            director.mats = mats;
            director.cam = cam;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        static Material MaterialAsset(string name, string shader)
        {
            string path = $"{MatDir}/{name}.mat";
            var sh = Shader.Find(shader);
            if (sh == null) throw new System.Exception("Shader not found: " + shader);
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m == null)
            {
                m = new Material(sh);
                AssetDatabase.CreateAsset(m, path);
            }
            else m.shader = sh;
            return m;
        }
    }

    /// <summary>Court textures: repeat wrap.</summary>
    public sealed class ArtImporter : AssetPostprocessor
    {
        void OnPreprocessTexture()
        {
            var ti = (TextureImporter)assetImporter;
            if (assetPath.StartsWith("Assets/Resources/Court/"))
            {
                ti.wrapMode = TextureWrapMode.Repeat;
                ti.mipmapEnabled = true;
                ti.filterMode = FilterMode.Bilinear;
            }
        }
    }
}
