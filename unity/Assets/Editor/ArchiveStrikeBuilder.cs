#if UNITY_EDITOR
using System;
using System.IO;
using System.Threading.Tasks;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace ArchiveStrike.Editor
{
    /// <summary>
    /// Билдер сцен: меню Archive Strike ▸ Build Preview / Build Duel Map / Build Academy Map.
    /// Карты повторяют web/js/data.js (boxes/spawns/pads/barrels), модели берутся из
    /// BlueArchiveModels-main/ репозитория через glTFast.
    /// </summary>
    public static class ArchiveStrikeBuilder
    {
        static string RepoModelsDir =>
            Path.GetFullPath(Path.Combine(Application.dataPath, "../../BlueArchiveModels-main"));

        [MenuItem("Archive Strike/Build Preview Scene (Arisu Armed)")]
        public static async void BuildPreview()
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            scene.name = "Preview_ArisuArmed";

            var podium = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            podium.name = "Podium";
            podium.transform.localScale = new Vector3(4.8f, 0.5f, 4.8f);
            podium.transform.position = new Vector3(0f, 0.25f, 0f);

            var light = new GameObject("Sun").AddComponent<Light>();
            light.type = LightType.Directional;
            light.transform.rotation = Quaternion.Euler(50f, -30f, 0f);

            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            var cam = camGo.AddComponent<Camera>();
            cam.transform.position = new Vector3(0f, 1.6f, 4.6f);
            cam.transform.LookAt(new Vector3(0f, 1.3f, 0f));

            await ImportCharacter("Arisu (Battle).glb", new Vector3(0f, 0.5f, 0f), "ArisuArmed_Preview");
            EditorSceneManager.MarkSceneDirty(scene);
            Debug.Log("[ArchiveStrike] Preview scene built. Save: File > Save Scene.");
        }

        [MenuItem("Archive Strike/Build Duel Map (1v1..FFA4)")]
        public static void BuildDuel() => BuildMap("Duel_WhiteHall", 40, DuelBoxes());

        [MenuItem("Archive Strike/Build Academy Map (2v2..5v5)")]
        public static void BuildAcademy() => BuildMap("Academy_Millennium", 60, AcademyBoxes());

        static async Task ImportCharacter(string file, Vector3 pos, string goName)
        {
            try
            {
                var path = Path.Combine(RepoModelsDir, file);
                var uri = new Uri(path);
                var import = new GLTFast.GltfImport();
                import.Load(uri);
                var root = new GameObject(goName);
                root.transform.position = pos;
                await import.InstantiateSceneAsync(root.transform);
                // нормализация по высоте ~1.66 (как в веб-версии: CPU-скининг границы)
                var renderer = root.GetComponentInChildren<Renderer>();
                if (renderer != null)
                {
                    var b = renderer.bounds;
                    float s = 1.66f / Mathf.Max(0.2f, b.size.y);
                    root.transform.localScale = Vector3.one * s;
                }
            }
            catch (Exception e)
            {
                Debug.LogWarning($"[ArchiveStrike] Не удалось импортировать {file}: {e.Message}. Положи GLB в BlueArchiveModels-main/.");
            }
        }

        static void BuildMap(string sceneName, float size, (float x, float z, float w, float d, float h)[] boxes)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            scene.name = sceneName;

            var ground = GameObject.CreatePrimitive(PrimitiveType.Cube);
            ground.name = "Ground";
            ground.transform.localScale = new Vector3(size, 1f, size);
            ground.transform.position = new Vector3(0f, -0.5f, 0f);

            var sun = new GameObject("Sun").AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.transform.rotation = Quaternion.Euler(55f, -35f, 0f);
            sun.shadows = LightShadows.Soft;

            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            camGo.AddComponent<Camera>().transform.SetPositionAndRotation(new Vector3(0f, 30f, 30f), Quaternion.Euler(45f, 0f, 0f));

            foreach (var b in boxes)
            {
                var box = GameObject.CreatePrimitive(PrimitiveType.Cube);
                box.transform.position = new Vector3(b.x, b.h / 2f, b.z);
                box.transform.localScale = new Vector3(b.w, b.h, b.d);
                var nav = box.AddComponent<UnityEngine.AI.NavMeshModifier>();
                nav.ignoreFromBuild = false;
            }

            BuildSpawns(size);
            BuildPads(size);
            EditorSceneManager.MarkSceneDirty(scene);
            Debug.Log("[ArchiveStrike] Map built. Bake NavMesh: Navigation window > Bake (или AI > Bake).");
        }

        static void BuildSpawns(float size)
        {
            float t = size / 2f - 6f;
            for (int i = 0; i < 5; i++)
            {
                float z = 5 > 1 ? -t + 2 * t * (i / 4f) : 0f;
                MakeSpawn(new Vector3(-t, 0.6f, z), Quaternion.Euler(0f, 90f, 0f), 0);
                MakeSpawn(new Vector3(t, 0.6f, z), Quaternion.Euler(0f, -90f, 0f), 1);
            }
        }
        static void MakeSpawn(Vector3 pos, Quaternion rot, int team)
        {
            var go = new GameObject($"Spawn_T{team}");
            go.transform.SetPositionAndRotation(pos, rot);
            go.AddComponent<SpawnPoint>().Team = team;
        }

        static void BuildPads(float size)
        {
            float t = size / 2f - 8f;
            foreach (var (x, z) in new[] { (0f, -t), (0f, t), (-t, 0f), (t, 0f) })
            {
                var pad = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                pad.name = "JumpPad";
                pad.tag = "JumpPad";
                pad.transform.position = new Vector3(x, 0.15f, z);
                pad.transform.localScale = new Vector3(3f, 0.3f, 3f);
                var mat = new Material(Shader.Find("Standard"));
                mat.color = new Color(0.1f, 0.5f, 1f);
                pad.GetComponent<Renderer>().material = mat;
            }
        }

        // Те же раскладки, что в web/js/data.js
        static (float, float, float, float, float)[] DuelBoxes() => new[]
        {
            (0f,0f,10f,10f,1.2f), (0f,0f,6f,6f,2.4f),
            (-9f,-9f,8f,8f,3f), (9f,9f,8f,8f,3f), (-9f,9f,8f,8f,3f), (9f,-9f,8f,8f,3f),
            (-14f,0f,1.6f,10f,2.6f), (14f,0f,1.6f,10f,2.6f), (0f,-14f,10f,1.6f,2.6f), (0f,14f,10f,1.6f,2.6f),
            (-5f,-5f,3f,3f,1.2f), (5f,5f,3f,3f,1.2f), (-5f,5f,3f,3f,1.2f), (5f,-5f,3f,3f,1.2f),
        };

        static (float, float, float, float, float)[] AcademyBoxes() => new[]
        {
            (0f,0f,12f,12f,2f), (0f,0f,7f,7f,4f),
            (-16f,-16f,14f,10f,6f), (16f,16f,14f,10f,6f), (-16f,16f,14f,10f,6f), (16f,-16f,14f,10f,6f),
            (-16f,0f,10f,6f,4f), (16f,0f,10f,6f,4f), (0f,-16f,10f,6f,4f), (0f,16f,10f,6f,4f),
            (-8f,-8f,4f,4f,1.4f), (8f,8f,4f,4f,1.4f), (-8f,8f,4f,4f,1.4f), (8f,-8f,4f,4f,1.4f),
        };
    }
}
#endif
