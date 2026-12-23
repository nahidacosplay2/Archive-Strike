using System.Collections.Generic;
using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.World
{
    public struct BarrelState
    {
        public GameObject Go;
        public Vector3 Pos;
        public bool Alive;
    }
    public struct PadState
    {
        public Vector3 Pos;
        public float Power;
        public GameObject Ring;
    }
    public struct ControlState
    {
        public Vector3 Pos;
        public float Radius, Progress;
        public int Owner;
        public GameObject Ring;
    }
    public struct FlagState
    {
        public Vector3 Home;
        public int Team;
        public GameObject Go;
        public bool AtHome;
    }

    /// <summary>Builds one of the 12 catalog maps and provides collision / objective data.</summary>
    public class MapBuilder : MonoBehaviour
    {
        public MapDef Def;
        public readonly List<Bounds> Colliders = new List<Bounds>();
        public readonly List<BarrelState> Barrels = new List<BarrelState>();
        public readonly List<PadState> JumpPads = new List<PadState>();
        public readonly List<ControlState> ControlPoints = new List<ControlState>();
        public readonly List<FlagState> Flags = new List<FlagState>();
        private GameObject root;
        private readonly List<Material> materials = new List<Material>();

        public void Build(MapDef def)
        {
            Def = def;
            root = new GameObject("Map_" + def.Id);
            root.transform.SetParent(transform, false);

            RenderSettings.fog = true;
            RenderSettings.fogColor = ParseColor(def.Sky);
            RenderSettings.fogStartDistance = 45f;
            RenderSettings.fogEndDistance = 165f;
            Camera.main.backgroundColor = ParseColor(def.Sky);

            var sky = new GameObject("SkyLight");
            sky.transform.SetParent(root.transform, false);
            var hemi = sky.AddComponent<Light>();
            hemi.type = LightType.Directional;
            hemi.color = new Color(1f, 0.97f, 0.9f);
            hemi.intensity = 1.15f;
            hemi.transform.rotation = Quaternion.Euler(48f, -35f, 0f);
            hemi.shadows = LightShadows.Soft;
            var ambient = sky.AddComponent<Light>();
            ambient.type = LightType.Point;
            ambient.range = 200f;
            ambient.intensity = 1.1f;
            ambient.color = ParseColor(def.Sky);
            ambient.transform.position = new Vector3(0, 45, 0);

            var accent = ParseColor(def.Accent);
            for (int i = 0; i < def.Boxes.Length; i++)
            {
                var b = def.Boxes[i];
                bool isDecor = b.Kind == "decor" || b.Kind == "banner" || b.Kind == "window" ||
                               b.Kind == "lantern" || b.Kind == "stripe" || b.Kind == "sign";
                bool isWall = b.Kind == "wall";
                var go = GameObject.CreatePrimitive(PrimitiveType.Cube);
                go.name = "Box_" + i;
                go.transform.SetParent(root.transform, false);
                go.transform.position = new Vector3(b.X, b.Y, b.Z);
                go.transform.localScale = new Vector3(b.W, b.H, b.D);
                var col = ParseColor(b.Color);
                float glow = isDecor ? (b.Kind == "window" || b.Kind == "lantern" ? 1.6f : 0.7f) : 0f;
                var mat = MakeMat(col, isDecor ? 0.25f : (isWall ? 0.45f : 0.72f), glow > 0 ? col * glow : Color.black);
                go.GetComponent<Renderer>().material = mat;
                Object.Destroy(go.GetComponent<Collider>()); // custom physics handles movement
                if (!isDecor)
                    Colliders.Add(new Bounds(new Vector3(b.X, b.Y, b.Z), new Vector3(b.W, b.H, b.D)));

                if (!isDecor && !isWall && b.W >= 5f && b.D >= 5f && b.H >= 0.9f)
                {
                    var rim = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    rim.transform.SetParent(root.transform, false);
                    rim.transform.position = new Vector3(b.X, b.Y + b.H / 2f + 0.02f, b.Z);
                    rim.transform.localScale = new Vector3(b.W + 0.12f, 0.1f, b.D + 0.12f);
                    rim.GetComponent<Renderer>().material = MakeMat(accent, 0.3f, accent * 0.5f);
                    Object.Destroy(rim.GetComponent<Collider>());
                }
            }

            if (def.JumpPads != null)
                foreach (var p in def.JumpPads)
                {
                    var disc = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    disc.transform.SetParent(root.transform, false);
                    disc.transform.position = new Vector3(p[0], p[1] + 0.09f, p[2]);
                    disc.transform.localScale = new Vector3(3.1f, 0.18f, 3.1f);
                    disc.GetComponent<Renderer>().material = MakeMat(new Color(0.32f, 0.84f, 1f), 0.25f, new Color(0.2f, 0.7f, 1f));
                    Object.Destroy(disc.GetComponent<Collider>());
                    JumpPads.Add(new PadState { Pos = new Vector3(p[0], p[1], p[2]), Power = p[3], Ring = disc });
                }

            if (def.Barrels != null)
                foreach (var b in def.Barrels)
                {
                    var go = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    go.transform.SetParent(root.transform, false);
                    go.transform.position = new Vector3(b[0], b[1] + 0.6f, b[2]);
                    go.transform.localScale = new Vector3(0.84f, 1.1f, 0.84f);
                    go.GetComponent<Renderer>().material = MakeMat(new Color(1f, 0.45f, 0.3f), 0.3f, new Color(0.9f, 0.2f, 0.05f));
                    Object.Destroy(go.GetComponent<Collider>());
                    Barrels.Add(new BarrelState { Go = go, Pos = new Vector3(b[0], b[1] + 0.6f, b[2]), Alive = true });
                }

            if (def.ControlPoints != null)
                foreach (var cp in def.ControlPoints)
                {
                    var ring = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    ring.transform.SetParent(root.transform, false);
                    ring.transform.position = new Vector3(cp[0], cp[1] + 0.08f, cp[2]);
                    ring.transform.localScale = new Vector3(cp[3] * 2f, 0.14f, cp[3] * 2f);
                    ring.GetComponent<Renderer>().material = MakeMat(new Color(0.49f, 0.82f, 1f), 0.2f, new Color(0.24f, 0.64f, 1f));
                    Object.Destroy(ring.GetComponent<Collider>());
                    ControlPoints.Add(new ControlState { Pos = new Vector3(cp[0], cp[1], cp[2]), Radius = cp[3], Owner = -1, Ring = ring });
                }

            if (def.Flags != null)
                for (int i = 0; i < def.Flags.Length; i++)
                {
                    var f = def.Flags[i];
                    var go = new GameObject("Flag_" + i);
                    go.transform.SetParent(root.transform, false);
                    go.transform.position = new Vector3(f[0], f[1] - 1f, f[2]);
                    var pole = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    pole.transform.SetParent(go.transform, false);
                    pole.transform.localPosition = new Vector3(0, 1.3f, 0);
                    pole.transform.localScale = new Vector3(0.12f, 2.6f, 0.12f);
                    Object.Destroy(pole.GetComponent<Collider>());
                    var cloth = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    cloth.transform.SetParent(go.transform, false);
                    cloth.transform.localPosition = new Vector3(0.45f, 2.2f, 0);
                    cloth.transform.localScale = new Vector3(0.9f, 0.55f, 0.06f);
                    cloth.GetComponent<Renderer>().material = MakeMat(i == 0 ? new Color(0.17f, 0.61f, 1f) : new Color(1f, 0.38f, 0.6f), 0.3f, accent * 0.4f);
                    Object.Destroy(cloth.GetComponent<Collider>());
                    Flags.Add(new FlagState { Home = new Vector3(f[0], f[1], f[2]), Team = i, Go = go, AtHome = true });
                }
        }

        public Vector3 Spawn(float[][] list, int team, bool ffa)
        {
            var arr = ffa ? Def.SpawnFfa : (team == 0 ? Def.SpawnA : Def.SpawnB);
            if (arr == null || arr.Length == 0) arr = Def.SpawnFfa;
            var p = arr[Random.Range(0, arr.Length)];
            return new Vector3(p[0] + Random.Range(-1f, 1f), p[1], p[2] + Random.Range(-1f, 1f));
        }

        public static Color ParseColor(string hex)
        {
            Color c;
            return ColorUtility.TryParseHtmlString(hex, out c) ? c : new Color(0.85f, 0.93f, 1f);
        }
        Material MakeMat(Color col, float roughness, Color emissive)
        {
            var m = new Material(Shader.Find("Standard"));
            m.color = col;
            m.SetFloat("_Glossiness", 1f - roughness);
            m.EnableKeyword("_EMISSION");
            m.SetColor("_EmissionColor", emissive * 0.35f);
            materials.Add(m);
            return m;
        }

        /// <summary>Ray vs AABB map; returns distance or maxDist.</summary>
        public float Raycast(Vector3 origin, Vector3 dir, float maxDist)
        {
            float best = maxDist;
            foreach (var b in Colliders)
            {
                float tmin = 0, tmax = best;
                bool hit = true;
                for (int a = 0; a < 3; a++)
                {
                    float o = a == 0 ? origin.x : a == 1 ? origin.y : origin.z;
                    float d = a == 0 ? dir.x : a == 1 ? dir.y : dir.z;
                    float mn = a == 0 ? b.min.x : a == 1 ? b.min.y : b.min.z;
                    float mx = a == 0 ? b.max.x : a == 1 ? b.max.y : b.max.z;
                    if (Mathf.Abs(d) < 1e-6f) { if (o < mn || o > mx) { hit = false; break; } }
                    else
                    {
                        float t1 = (mn - o) / d, t2 = (mx - o) / d;
                        if (t1 > t2) { float tmp = t1; t1 = t2; t2 = tmp; }
                        tmin = Mathf.Max(tmin, t1); tmax = Mathf.Min(tmax, t2);
                        if (tmin > tmax) { hit = false; break; }
                    }
                }
                if (hit && tmin < best && tmin >= 0) best = tmin;
            }
            return best;
        }

        void OnDestroy()
        {
            if (root != null) Destroy(root);
            foreach (var m in materials) if (m != null) Destroy(m);
        }
    }
}
