using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using GLTFast;
using UnityEngine;

namespace ArchiveStrike.World
{
    /// <summary>
    /// Runtime GLB model loader using official glTFast. Loads the user's 289 original
    /// BlueArchiveModels-main/*.glb files with full skeletal meshes, textures & animations.
    /// The models are Z-up; they are rotated -90 on X and scaled to ~1.62 m human height.
    /// </summary>
    public class ModelLoader : MonoBehaviour
    {
        public static ModelLoader Instance { get; private set; }
        private readonly Dictionary<string, GameObject> templates = new Dictionary<string, GameObject>();
        private readonly Dictionary<string, string[]> clipNames = new Dictionary<string, string[]>();
        private readonly Dictionary<string, Task<GameObject>> pending = new Dictionary<string, Task<GameObject>>();
        private Transform cacheRoot;
        public int LoadedCount { get { return templates.Count; } }

        void Awake()
        {
            Instance = this;
            DontDestroyOnLoad(gameObject);
            cacheRoot = new GameObject("ModelCache").transform;
            cacheRoot.SetParent(transform, false);
            cacheRoot.gameObject.SetActive(false);
        }

        static readonly HashSet<string> GeneratedBossFiles = new HashSet<string>(new[] {
            "Ein.glb", "Sof.glb", "Ohr.glb", "Binah.glb", "Chesed.glb", "Hod.glb", "Kether.glb",
            "Geburah.glb", "Chokmah.glb", "Tiphareth.glb", "Yesod.glb", "Daath.glb",
            "Malkuth.glb", "Decagrammaton.glb"
        });
        public static bool IsGeneratedYUp(string fileName) { return GeneratedBossFiles.Contains(fileName); }

        public static string ResolvePath(string fileName)
        {
            bool gen = IsGeneratedYUp(fileName);
            string folder = gen ? "GeneratedBosses" : "BlueArchiveModels-main";
            string streaming = Path.Combine(Application.streamingAssetsPath, folder, fileName);
            if (Application.isEditor || Application.platform == RuntimePlatform.WindowsPlayer ||
                Application.platform == RuntimePlatform.OSXPlayer || Application.platform == RuntimePlatform.LinuxPlayer)
            {
                if (File.Exists(streaming)) return streaming;
                string repo = Path.Combine(Application.dataPath, "..", "..", folder, fileName);
                if (File.Exists(repo)) return repo;
                string repo2 = Path.Combine(Application.dataPath, "..", folder, fileName);
                if (File.Exists(repo2)) return repo2;
            }
            return streaming;
        }

        public Task<GameObject> Load(string fileName) { return LoadAsync(fileName); }

        public async Task<GameObject> LoadAsync(string fileName)
        {
            if (templates.TryGetValue(fileName, out var existing)) return existing;
            if (pending.TryGetValue(fileName, out var active)) return await active;
            var task = LoadInternal(fileName);
            pending[fileName] = task;
            var result = await task;
            pending.Remove(fileName);
            return result;
        }

        async Task<GameObject> LoadInternal(string fileName)
        {
            string path = ResolvePath(fileName);
            if (!File.Exists(path))
            {
                Debug.LogWarning("AS model missing: " + path + " (run Editor → Archive Strike → Import All Models)");
                var proxy = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                proxy.GetComponent<Renderer>().material.color = new Color(0.35f, 0.75f, 1f);
                proxy.transform.SetParent(cacheRoot, false);
                templates[fileName] = proxy;
                clipNames[fileName] = new string[0];
                return proxy;
            }

            var loaderGo = new GameObject("gltf_" + fileName);
            var asset = loaderGo.AddComponent<GltfAsset>();
            asset.LoadOnStartup = false;
            bool ok = await asset.Load("file://" + path);
            if (!ok)
            {
                Destroy(loaderGo);
                var fallback = GameObject.CreatePrimitive(PrimitiveType.Capsule);
                fallback.transform.SetParent(cacheRoot, false);
                templates[fileName] = fallback;
                clipNames[fileName] = new string[0];
                return fallback;
            }

            // Normalize Z-up -> Y-up, scale to ~1.62 m, feet at y=0
            var root = new GameObject("Model_" + fileName);
            root.transform.SetParent(cacheRoot, false);
            foreach (Transform child in loaderGo.transform)
                child.SetParent(root.transform, true);
            // User GLBs are Z-up; generated Decagrammaton/NPC GLBs are standard Y-up glTF
            root.transform.localRotation = IsGeneratedYUp(fileName)
                ? Quaternion.identity : Quaternion.Euler(-90f, 180f, 0f);
            root.transform.localScale = Vector3.one;
            var bounds = new Bounds(root.transform.position, Vector3.zero);
            bool hasBounds = false;
            foreach (var r in root.GetComponentsInChildren<Renderer>(true))
            {
                if (!hasBounds) { bounds = new Bounds(r.bounds.center, r.bounds.size); hasBounds = true; }
                else bounds.Encapsulate(r.bounds);
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            }
            if (hasBounds && bounds.size.y > 0.05f)
            {
                float scale = Mathf.Clamp(1.62f / bounds.size.y, 0.45f, 2.2f);
                root.transform.localScale = Vector3.one * scale;
                // Re-measure and place feet at y = 0
                var b2 = new Bounds();
                bool first = true;
                foreach (var r in root.GetComponentsInChildren<Renderer>(true))
                {
                    if (first) { b2 = new Bounds(r.bounds.center, r.bounds.size); first = false; }
                    else b2.Encapsulate(r.bounds);
                }
                root.transform.position -= Vector3.up * b2.min.y;
            }

            var names = new List<string>();
#if UNITY_ANIMATION
            var anim = asset.SceneInstance != null ? asset.SceneInstance.LegacyAnimation : null;
            if (anim != null)
            {
                foreach (AnimationState st in anim) names.Add(st.name);
            }
#endif
            clipNames[fileName] = names.ToArray();
            Destroy(loaderGo);
            templates[fileName] = root;
            return root;
        }

        public GameObject Instantiate(string fileName, Transform parent)
        {
            if (templates.TryGetValue(fileName, out var tpl) && tpl != null)
            {
                var go = Instantiate(tpl, parent);
                go.transform.localPosition = Vector3.zero;
                go.transform.localRotation = Quaternion.identity;
                go.transform.localScale = Vector3.one;
                return go;
            }
            _ = LoadAsync(fileName);
            return null;
        }

        public string FindClip(string fileName, params string[] patterns)
        {
            if (!clipNames.TryGetValue(fileName, out var names)) return null;
            foreach (var pat in patterns)
                foreach (var n in names)
                    if (n.IndexOf(pat, System.StringComparison.OrdinalIgnoreCase) >= 0) return n;
            return names.Count > 0 ? names[0] : null;
        }
    }
}
