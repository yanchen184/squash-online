using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace WallRally.EditorTools
{
    public static class BuildWebGL
    {
        public const string OutputPath = "Build/WebGL";
        const string TemplateName = "PROJECT:WallRally";

        [MenuItem("Wall Rally/Build WebGL")]
        public static void BuildFromMenu() => Run(exitOnFinish: false);

        // Entry point for: Unity.exe -batchmode -quit -buildTarget WebGL -executeMethod WallRally.EditorTools.BuildWebGL.CommandLine
        public static void CommandLine() => Run(exitOnFinish: true);

        static void Run(bool exitOnFinish)
        {
            int exitCode;
            try
            {
                SceneBuilder.RebuildMainScene();
                ApplyWebGLSettings();
                exitCode = Build() ? 0 : 1;
            }
            catch (Exception e)
            {
                Debug.LogException(e);
                exitCode = 1;
            }

            if (exitOnFinish) EditorApplication.Exit(exitCode);
        }

        public static void ApplyWebGLSettings()
        {
            var target = NamedBuildTarget.WebGL;

            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = false;
            PlayerSettings.WebGL.nameFilesAsHashes = true;
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.None;
            PlayerSettings.WebGL.template = TemplateName;

            PlayerSettings.stripEngineCode = true;
            PlayerSettings.SetManagedStrippingLevel(target, ManagedStrippingLevel.High);
            PlayerSettings.SetIl2CppCodeGeneration(target, Il2CppCodeGeneration.OptimizeSize);
            PlayerSettings.SetScriptingBackend(target, ScriptingImplementation.IL2CPP);

            PlayerSettings.runInBackground = false;
            PlayerSettings.SplashScreen.show = false;
            EditorUserBuildSettings.development = false;
        }

        static bool Build()
        {
            if (Directory.Exists(OutputPath)) Directory.Delete(OutputPath, recursive: true);

            var options = new BuildPlayerOptions
            {
                scenes = new[] { SceneBuilder.ScenePath },
                locationPathName = OutputPath,
                target = BuildTarget.WebGL,
                options = BuildOptions.None,
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            BuildSummary summary = report.summary;
            Debug.Log($"[BuildWebGL] result={summary.result} totalSize={summary.totalSize} bytes " +
                      $"time={summary.totalTime} errors={summary.totalErrors} output={Path.GetFullPath(OutputPath)}");
            return summary.result == BuildResult.Succeeded;
        }
    }
}
