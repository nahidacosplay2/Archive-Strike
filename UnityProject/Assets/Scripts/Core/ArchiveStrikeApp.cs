using UnityEngine;
using ArchiveStrike.Data;
using ArchiveStrike.World;
using ArchiveStrike.Net;

namespace ArchiveStrike.Core
{
    /// <summary>
    /// Single bootstrap MonoBehaviour placed on the scene's root GameObject.
    /// Creates camera, lighting, UI, audio, model loader, network client and menu model preview.
    /// Press Play in Bootstrap.unity — everything else is built at runtime.
    /// </summary>
    public class ArchiveStrikeApp : MonoBehaviour
    {
        public static ArchiveStrikeApp Instance { get; private set; }
        public UIBuilder UI;
        public MatchController Match;
        public WebSocketClient Net;
        private GameObject previewRoot, currentPreview;
        private SkinEntry previewSkin;
        private float previewYaw;

        void Awake()
        {
            Instance = this;
            DontDestroyOnLoad(gameObject);
            Application.targetFrameRate = 144;
            QualitySettings.vSyncCount = 0;
            SetupScene();
            UnityMainThreadDispatcher.Enqueue(() => { });
        }

        void SetupScene()
        {
            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.74f, 0.90f, 1f);
            cam.fov = 70f;
            cam.nearClipPlane = 0.05f;
            cam.farClipPlane = 400f;
            camGo.AddComponent<AudioListener>();
            camGo.transform.position = new Vector3(0f, 1.3f, 4.2f);
            camGo.transform.LookAt(new Vector3(0f, 0.95f, 0f));

            var lightGo = new GameObject("Sun");
            var sun = lightGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = new Color(1f, 0.97f, 0.9f);
            sun.intensity = 1.25f;
            sun.shadows = LightShadows.Soft;
            lightGo.transform.rotation = Quaternion.Euler(48f, -35f, 0f);
            var hemiGo = new GameObject("Hemi");
            var hemi = hemiGo.AddComponent<Light>();
            hemi.type = LightType.Point;
            hemi.intensity = 1.1f;
            hemi.range = 120f;
            hemi.color = new Color(0.8f, 0.93f, 1f);
            hemiGo.transform.position = new Vector3(0f, 12f, 3f);
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.72f, 0.84f, 0.98f);

            var audioGo = new GameObject("AS_Audio");
            audioGo.transform.SetParent(transform, false);
            audioGo.AddComponent<Audio.VoiceManager>();
            var modelGo = new GameObject("AS_ModelLoader");
            modelGo.transform.SetParent(transform, false);
            modelGo.AddComponent<ModelLoader>();
            var netGo = new GameObject("AS_Network");
            netGo.transform.SetParent(transform, false);
            Net = netGo.AddComponent<WebSocketClient>();
            Net.OnMessage += OnNetMessage;
            Net.OnConnectionChanged += OnNetStatus;

            var uiGo = new GameObject("AS_UI");
            uiGo.transform.SetParent(transform, false);
            UI = uiGo.AddComponent<UIBuilder>();
            UI.Init(this);

            Audio.VoiceManager.Instance.OnSubtitle = (speaker, text) => UI.SetSubtitle(speaker, text);
            BuildMenuPreview();
        }

        void BuildMenuPreview()
        {
            previewRoot = new GameObject("MenuPreview");
            previewRoot.transform.SetParent(transform, false);
            var pedestal = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            pedestal.transform.SetParent(previewRoot.transform, false);
            pedestal.transform.position = new Vector3(2.8f, -0.08f, 0f);
            pedestal.transform.localScale = new Vector3(1.9f, 0.16f, 1.9f);
            pedestal.GetComponent<Renderer>().material = new Material(Shader.Find("Standard"))
            { color = new Color(0.4f, 0.76f, 1f), enableInstancing = false };
        }

        public void ShowPreviewModel(SkinEntry skin)
        {
            previewSkin = skin;
            previewYaw = 0f;
            if (currentPreview != null) Destroy(currentPreview);
            var loader = ModelLoader.Instance;
            if (loader == null) return;
            loader.LoadAsync(skin.File).ContinueWith(t =>
            {
                if (t.IsFaulted || t.Result == null) return;
                UnityMainThreadDispatcher.Enqueue(() =>
                {
                    if (previewSkin.File != skin.File || previewRoot == null) return;
                    currentPreview = Instantiate(t.Result, previewRoot.transform);
                    currentPreview.transform.localPosition = new Vector3(2.8f, 0f, 0f);
                    currentPreview.transform.localScale = Vector3.one * 1.55f;
                    var anim = currentPreview.GetComponentInChildren<Animation>(true);
                    if (anim != null)
                    {
                        string clip = loader.FindClip(skin.File, "normal_idle", "formation_idle", "idle");
                        if (clip != null) anim.Play(clip);
                    }
                });
            });
        }

        void Update()
        {
            if (Match == null && currentPreview != null)
            {
                previewYaw += Time.deltaTime * 26f;
                currentPreview.transform.Rotate(0f, Time.deltaTime * 26f, 0f);
                var cam = Camera.main;
                cam.transform.position = new Vector3(Mathf.Sin(Time.time * 0.15f) * 0.35f, 1.25f, 4.1f);
                cam.transform.LookAt(new Vector3(2.8f, 0.9f, 0f));
            }
        }

        public void StartMatch(MatchConfig cfg, RoomInfo room)
        {
            StopMatch();
            if (previewRoot != null) previewRoot.SetActive(false);
            var go = new GameObject("AS_Match");
            go.transform.SetParent(transform, false);
            Match = go.AddComponent<MatchController>();
            Match.UI = UI;
            Match.StartMatch(cfg, room);
        }
        public void StopMatch()
        {
            if (Match != null)
            {
                if (Match.Combat != null) Match.Combat.Clear();
                Destroy(Match.gameObject);
                Match = null;
            }
            if (previewRoot != null) previewRoot.SetActive(true);
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
        }

        void OnNetStatus(bool online)
        {
            if (UI != null) UI.Toast(online ? "Подключено к серверу Кивотоса" : "Локальный режим (сервер не найден)");
        }

        void OnNetMessage(NetMessage msg)
        {
            switch (msg.t)
            {
                case "rooms":
                    if (UI != null && UI.RoomsRefresh != null) UI.RoomsRefresh();
                    break;
                case "room_created":
                case "room_joined":
                case "match_start":
                    if (msg.room != null && msg.room.cfg != null)
                    {
                        var cfg = new MatchConfig
                        {
                            mode = msg.room.cfg.mode ?? "tdm",
                            format = msg.room.cfg.format ?? "2v2",
                            map = msg.room.cfg.map ?? "kivotos_rooftop",
                            skin = msg.self != null ? msg.self.skin : UI.SelectedSkin.Id,
                            time = msg.room.cfg.time,
                            score = msg.room.cfg.score,
                            bots = msg.room.cfg.bots,
                            botTeam = msg.room.cfg.botTeam ?? "enemy",
                            botDifficulty = msg.room.cfg.botDifficulty,
                        };
                        StartMatch(cfg, msg.room);
                    }
                    break;
                case "snapshot":
                    if (Match != null)
                    {
                        var snap = new SnapshotMsg { players = msg.players, scores = msg.scores };
                        Match.ApplySnapshot(snap);
                    }
                    break;
                case "boom":
                    if (Match != null && Match.Combat != null && msg.p != null && msg.p.Length >= 3)
                        Match.Combat.Explosion(new Vector3(msg.p[0], msg.p[1], msg.p[2]), msg.r,
                            0f, 0f, MapBuilder.ParseColor(msg.c ?? "#ff9b5c"), null, false);
                    break;
                case "error":
                    if (UI != null) UI.Toast("Ошибка: " + msg.msg);
                    break;
                case "chat":
                    if (UI != null) UI.Toast(msg.text);
                    break;
            }
        }
    }
}
