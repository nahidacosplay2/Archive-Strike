using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.EditorTools
{
    /// <summary>Editor tools: import all 289 original GLB models into StreamingAssets and build.</summary>
    public static class ProjectSetup
    {
        const string ScenePath = "Assets/Scenes/Bootstrap.unity";

        [MenuItem("Archive Strike/1. Import All 289 Models + Voices")]
        public static void ImportModels()
        {
            string repoRoot = Path.GetFullPath(Path.Combine(Application.dataPath, "..", ".."));
            string source = Path.Combine(repoRoot, "BlueArchiveModels-main");
            string dest = Path.Combine(Application.streamingAssetsPath, "BlueArchiveModels-main");
            if (!Directory.Exists(source))
            {
                EditorUtility.DisplayDialog("Archive Strike", "Папка BlueArchiveModels-main не найдена рядом с UnityProject: " + source, "OK");
                return;
            }
            Directory.CreateDirectory(dest);
            var files = Directory.GetFiles(source, "*.glb");
            for (int i = 0; i < files.Length; i++)
            {
                string target = Path.Combine(dest, Path.GetFileName(files[i]));
                if (!File.Exists(target) || new FileInfo(target).Length != new FileInfo(files[i]).Length)
                    File.Copy(files[i], target, true);
                if (i % 10 == 0) EditorUtility.DisplayProgressBar("Archive Strike", "Импорт моделей " + i + "/" + files.Length, (float)i / files.Length);
            }
            // Generated Decagrammaton & NPC (Ein/Sof/Ohr) boss models
            string bossSrc = Path.Combine(repoRoot, "GeneratedBosses");
            string bossDest = Path.Combine(Application.streamingAssetsPath, "GeneratedBosses");
            int bossCount = 0;
            if (Directory.Exists(bossSrc))
            {
                Directory.CreateDirectory(bossDest);
                foreach (var bf in Directory.GetFiles(bossSrc, "*.glb"))
                {
                    File.Copy(bf, Path.Combine(bossDest, Path.GetFileName(bf)), true);
                    bossCount++;
                }
            }
            string ogg = Path.Combine(repoRoot, GeneratedContent.BundledVoice);
            if (File.Exists(ogg)) File.Copy(ogg, Path.Combine(Application.streamingAssetsPath, GeneratedContent.BundledVoice), true);
            EditorUtility.ClearProgressBar();
            AssetDatabase.Refresh();
            Debug.Log("[Archive Strike] Imported " + files.Length + " GLB models + " + bossCount + " boss models into StreamingAssets.");
            EditorUtility.DisplayDialog("Archive Strike", "Импортировано " + files.Length + " твоих GLB-моделей и " + bossCount + " моделей боссов!\nТеперь можно жать Play.", "Отлично!");
        }

        [MenuItem("Archive Strike/2. Configure Project")]
        public static void Configure()
        {
            PlayerSettings.productName = "ARCHIVE STRIKE";
            PlayerSettings.companyName = "Archive Strike Fan Project";
            PlayerSettings.defaultScreenWidth = 1600;
            PlayerSettings.defaultScreenHeight = 900;
            PlayerSettings.runInBackground = true;
            PlayerSettings.colorSpace = ColorSpace.Linear;
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
            Debug.Log("[Archive Strike] Project configured. Scene: " + ScenePath);
        }

        [MenuItem("Archive Strike/3. Build Standalone (Windows/Linux/Mac)")]
        public static void BuildStandalone()
        {
            Configure();
            string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Builds"));
            Directory.CreateDirectory(folder);
            var report = BuildPipeline.BuildPlayer(new[] { ScenePath },
                Path.Combine(folder, "ArchiveStrike"), BuildTarget.StandaloneWindows64, BuildOptions.None);
            Debug.Log("[Archive Strike] Build: " + report.summary.result + " (" + report.summary.totalSize / 1048576 + " MB)");
        }

        [MenuItem("Archive Strike/4. Build WebGL")]
        public static void BuildWebGL()
        {
            Configure();
            string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "Builds", "WebGL"));
            Directory.CreateDirectory(folder);
            var report = BuildPipeline.BuildPlayer(new[] { ScenePath }, folder, BuildTarget.WebGL, BuildOptions.None);
            Debug.Log("[Archive Strike] WebGL: " + report.summary.result);
        }
    }
}
