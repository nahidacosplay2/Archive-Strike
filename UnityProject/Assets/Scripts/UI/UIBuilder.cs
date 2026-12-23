using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.EventSystems;
using ArchiveStrike.Data;
using ArchiveStrike.Core;
using ArchiveStrike.Net;
using ArchiveStrike.World;

namespace ArchiveStrike
{
    /// <summary>
    /// Programmatic Blue Archive–styled UGUI: cute blue gradients, rounded panels,
    /// 289-skin character picker with live 3D preview, room browser, setup, HUD & results.
    /// </summary>
    public class UIBuilder : MonoBehaviour
    {
        public static UIBuilder Instance { get; private set; }
        public ArchiveStrikeApp App;
        public MatchConfig Config = new MatchConfig();
        public int SelectedSkinIndex = 0; // Arisu (Battle)
        public SkinEntry SelectedSkin { get { return GeneratedCatalog.Skins[Mathf.Clamp(SelectedSkinIndex, 0, GeneratedCatalog.Skins.Length - 1)]; } }

        private Canvas canvas;
        private Transform screenRoot, hudRoot, overlayRoot;
        private Sprite roundSprite, pillSprite;
        private readonly Color blue = new Color(0.24f, 0.64f, 1f);
        private readonly Color blueDark = new Color(0.04f, 0.23f, 0.48f);
        private readonly Color blueSoft = new Color(0.90f, 0.96f, 1f);
        private readonly Color pink = new Color(1f, 0.48f, 0.74f);
        private readonly Color white = new Color(1f, 1f, 1f, 0.96f);

        private Text hpText, ammoText, scoreAText, scoreBText, timerText, speedText, subtitleText, weaponText;
        private Image hpFill, shieldFill, cdQ, cdE, cdEx, damageOverlay;
        private Text hitMarkerText;
        public System.Action RoomsRefresh;
        private Transform killFeed;
        private GameObject toastGo, bannerGo, pauseGo;
        private float toastUntil, bannerUntil;

        public void Init(ArchiveStrikeApp app)
        {
            Instance = this;
            App = app;
            DontDestroyOnLoad(gameObject);
            roundSprite = MakeRoundedSprite(128, 22);
            pillSprite = MakeRoundedSprite(128, 64);

            var go = new GameObject("AS_Canvas");
            go.transform.SetParent(transform, false);
            canvas = go.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 10;
            var scaler = go.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1600, 900);
            scaler.matchWidthOrHeight = 0.5f;
            go.AddComponent<GraphicRaycaster>();

            var es = new GameObject("AS_EventSystem");
            es.transform.SetParent(transform, false);
            es.AddComponent<EventSystem>();
            es.AddComponent<StandaloneInputModule>();

            screenRoot = Node(go.transform, "Screen");
            overlayRoot = Node(go.transform, "Overlay");
            hudRoot = Node(go.transform, "HUD");
            hudRoot.gameObject.SetActive(false);

            // Persistent toast / banner / subtitle / damage flash
            toastGo = TextNode(hudRoot, "Toast", "", 20, blueDark, TextAnchor.MiddleCenter);
            toastGo.GetComponent<RectTransform>().anchoredPosition = new Vector2(0, -320);
            toastGo.SetActive(false);
            bannerGo = Node(overlayRoot, "Banner");
            var bText = TextNode(bannerGo, "BannerText", "", 52, white, TextAnchor.MiddleCenter);
            bText.GetComponent<Text>().fontStyle = FontStyle.Bold;
            bannerGo.GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 140);
            bannerGo.SetActive(false);
            subtitleText = TextNode(hudRoot, "VoiceSubtitle", "", 19, blueDark, TextAnchor.MiddleCenter);
            subtitleText.GetComponent<RectTransform>().anchoredPosition = new Vector2(0, -235);
            var dmg = ImageNode(hudRoot, "DamageFlash", new Color(1f, 0.25f, 0.45f, 0.4f));
            Stretch(dmg);
            damageOverlay = dmg.GetComponent<Image>();
            damageOverlay.color = new Color(1f, 0.25f, 0.45f, 0f);
            var hm = Node(hudRoot, "HitMarker");
            var hmt = TextNode(hm, "X", "✕", 36, pink, TextAnchor.MiddleCenter);
            hmt.GetComponent<Text>().fontStyle = FontStyle.Bold;
            hm.SetActive(false);
            hitMarkerText = hmt.GetComponent<Text>();
            hitMarkerText.color = new Color(1f, 0.45f, 0.74f, 0f);

            BuildHud();
            BuildMainMenu();
        }

        // ------------------------------------------------------------ primitives
        static Transform Node(Transform parent, string name)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            return go.transform;
        }
        static GameObject ImageNode(Transform parent, string name, Color color, Sprite sprite = null)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.color = color;
            if (sprite != null) img.sprite = sprite;
            return go;
        }
        static void Stretch(GameObject go)
        {
            var r = go.GetComponent<RectTransform>();
            r.anchorMin = Vector2.zero; r.anchorMax = Vector2.one;
            r.offsetMin = Vector2.zero; r.offsetMax = Vector2.zero;
        }
        static GameObject TextNode(Transform parent, string name, string text, int size, Color color, TextAnchor anchor = TextAnchor.MiddleLeft)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var t = go.AddComponent<Text>();
            t.text = text; t.font = Resources.GetBuiltinResource<Font>("Arial.ttf");
            t.fontSize = size; t.color = color; t.alignment = anchor;
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            return go;
        }
        static GameObject Panel(Transform parent, string name, Color color, Sprite sprite)
        {
            var go = ImageNode(parent, name, color, sprite);
            return go;
        }
        GameObject Button(Transform parent, string label, Action onClick, Color bg, int size = 20, Color? fg = null)
        {
            var go = ImageNode(parent, "Btn_" + label, bg, roundSprite);
            var btn = go.AddComponent<Button>();
            btn.targetGraphic = go.GetComponent<Image>();
            btn.onClick.AddListener(() => { Audio.VoiceManager.Instance.Sfx("ui"); onClick(); });
            var colors = btn.colors;
            colors.highlightedColor = new Color(1f, 1f, 1f);
            colors.pressedColor = new Color(0.78f, 0.88f, 1f);
            btn.colors = colors;
            var t = TextNode(go.transform, "Label", label, size, fg ?? (bg.b > bg.r ? white : blueDark), TextAnchor.MiddleCenter);
            Stretch(t);
            var tr = t.GetComponent<RectTransform>();
            tr.offsetMin = new Vector2(6, 2); tr.offsetMax = new Vector2(-6, -2);
            return go;
        }
        InputField Input(Transform parent, string placeholder, string initial, int size = 18)
        {
            var go = ImageNode(parent, "Input", white, roundSprite);
            var field = go.AddComponent<InputField>();
            var t = TextNode(go.transform, "Text", initial, size, blueDark);
            Stretch(t);
            t.GetComponent<RectTransform>().offsetMin = new Vector2(12, 2);
            t.GetComponent<RectTransform>().offsetMax = new Vector2(-12, -2);
            field.textComponent = t.GetComponent<Text>();
            field.placeholder = TextNode(go.transform, "Placeholder", placeholder, size, new Color(0.5f, 0.65f, 0.8f)).GetComponent<Text>();
            Stretch(field.placeholder.gameObject);
            field.placeholder.GetComponent<RectTransform>().offsetMin = new Vector2(12, 2);
            field.placeholder.GetComponent<RectTransform>().offsetMax = new Vector2(-12, -2);
            field.text = initial;
            return field;
        }
        static Sprite MakeRoundedSprite(int size, int radius)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            var px = new Color[size * size];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    int dx = Mathf.Max(radius - x, x - (size - 1 - radius), 0);
                    int dy = Mathf.Max(radius - y, y - (size - 1 - radius), 0);
                    float alpha = (dx * dx + dy * dy <= radius * radius) ? 1f : 0f;
                    float grad = 0.96f + 0.04f * ((float)y / size);
                    px[y * size + x] = new Color(grad, grad, grad, alpha);
                }
            tex.SetPixels(px); tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f));
        }
        static Sprite MakeGradientSprite(int size)
        {
            var tex = new Texture2D(4, size, TextureFormat.RGBA32, false);
            var px = new Color[4 * size];
            for (int y = 0; y < size; y++)
            {
                float t = (float)y / size; // 0 bottom -> 1 top
                Color c = t > 0.52f && t < 0.57f
                    ? new Color(0.55f, 0.86f, 1f)
                    : Color.Lerp(new Color(0.48f, 0.72f, 0.94f), new Color(0.90f, 0.97f, 1f), Mathf.Clamp01((t - 0.5f) * 2f));
                if (t <= 0.5f) c = Color.Lerp(new Color(0.72f, 0.89f, 1f), new Color(0.48f, 0.72f, 0.94f), t * 2f);
                for (int x = 0; x < 4; x++) px[y * 4 + x] = c;
            }
            tex.SetPixels(px); tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, 4, size), new Vector2(0.5f, 0.5f));
        }
        static Sprite MakeAngledSprite(int size)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            var px = new Color[size * size];
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    float maxX = 1f - 0.12f * (1f - (float)y / size);
                    px[y * size + x] = (x / (float)size <= maxX) ? new Color(1, 1, 1, 1) : new Color(1, 1, 1, 0);
                }
            tex.SetPixels(px); tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f));
        }
        static void Place(GameObject go, float x, float y, float w, float h)
        {
            var r = go.GetComponent<RectTransform>();
            r.anchorMin = new Vector2(0.5f, 0.5f);
            r.anchorMax = new Vector2(0.5f, 0.5f);
            r.sizeDelta = new Vector2(w, h);
            r.anchoredPosition = new Vector2(x, y);
        }
        static void PlaceAt(Transform t, float x, float y, float w, float h)
        {
            var r = t.GetComponent<RectTransform>();
            r.anchorMin = new Vector2(0.5f, 0.5f);
            r.anchorMax = new Vector2(0.5f, 0.5f);
            r.sizeDelta = new Vector2(w, h);
            r.anchoredPosition = new Vector2(x, y);
        }
        void ClearOverlay()
        {
            for (int i = overlayRoot.childCount - 1; i >= 0; i--)
                if (overlayRoot.GetChild(i).name != "Banner") Destroy(overlayRoot.GetChild(i).gameObject);
        }
        public void HideMenus()
        {
            screenRoot.gameObject.SetActive(false);
            ClearOverlay();
            hudRoot.gameObject.SetActive(true);
            if (pauseGo != null) { Destroy(pauseGo); pauseGo = null; }
        }
        public void ShowMainScreen()
        {
            hudRoot.gameObject.SetActive(false);
            screenRoot.gameObject.SetActive(true);
            ClearOverlay();
            BuildMainMenu();
        }

        // ------------------------------------------------------------ Main menu
        public void BuildMainMenu()
        {
            for (int i = screenRoot.childCount - 1; i >= 0; i--) Destroy(screenRoot.GetChild(i).gameObject);
            var sky = ImageNode(screenRoot, "SkyBG", new Color(0.85f, 0.95f, 1f), MakeGradientSprite(128));
            Stretch(sky);
            var horizon = ImageNode(screenRoot, "Horizon", new Color(1f, 1f, 1f, 0.75f));
            Place(horizon, 0, 0, 1600, 3);
            var x1 = TextNode(screenRoot, "CyanX1", "✕", 180, new Color(0.35f, 0.88f, 1f, 0.65f));
            Place(x1, -640, 250, 220, 220);
            var x2 = TextNode(screenRoot, "CyanX2", "✕", 240, new Color(0.35f, 0.88f, 1f, 0.35f));
            Place(x2, 620, -230, 260, 260);
            var ring = TextNode(screenRoot, "HaloRing", "◯", 420, new Color(0.45f, 0.90f, 1f, 0.38f), TextAnchor.MiddleCenter);
            Place(ring, 40, 20, 420, 420);

            // Angled top-left logo badge
            var badge = ImageNode(screenRoot, "BrandBadge", new Color(0.04f, 0.24f, 0.52f), MakeAngledSprite(128));
            Place(badge, -575, 390, 440, 76);
            var stripe = ImageNode(badge.transform, "CyanStripe", new Color(0.20f, 0.85f, 1f));
            Place(stripe, -210, 0, 8, 76);
            var brand = TextNode(badge.transform, "Brand", "AS   ARCHIVE STRIKE", 28, white);
            Place(brand, -30, 10, 350, 38);
            brand.GetComponent<Text>().fontStyle = FontStyle.Bold;
            var tag = TextNode(badge.transform, "Tag", "KIVOTOS BATTLEGROUND  ·  MUI-4", 12, new Color(0.62f, 0.92f, 1f));
            Place(tag, -20, -20, 350, 24);

            // Top-right floating glass icon dock
            var dockTop = Panel(screenRoot, "TopDock", new Color(1f, 1f, 1f, 0.88f), pillSprite);
            Place(dockTop, 560, 392, 440, 56);
            Button(dockTop.transform, "✦ Персонажи", () => BuildCharacterSelect(), new Color(0.90f, 0.96f, 1f, 0.9f), 15, blueDark);
            Place(dockTop.transform.Find("Btn_✦ Персонажи").gameObject, -110, 0, 190, 40);
            Button(dockTop.transform, "🚪", () => BuildRooms(), new Color(0.90f, 0.96f, 1f, 0.9f), 19, blueDark);
            Place(dockTop.transform.Find("Btn_🚪").gameObject, 30, 0, 52, 40);
            Button(dockTop.transform, "⚙", () => BuildSettings(), new Color(0.90f, 0.96f, 1f, 0.9f), 19, blueDark);
            Place(dockTop.transform.Find("Btn_⚙").gameObject, 95, 0, 52, 40);
            Button(dockTop.transform, "♪", () => Audio.VoiceManager.Instance.PlayVoice(SelectedSkin.VoiceKey, "Gachaget"),
                new Color(0.90f, 0.96f, 1f, 0.9f), 19, blueDark);
            Place(dockTop.transform.Find("Btn_♪").gameObject, 160, 0, 52, 40);
            var net = TextNode(screenRoot, "NetStatus", WebSocketClient.Instance.IsConnected ? "● ОНЛАЙН · Сервер Кивотоса" : "● ЛОКАЛЬНО · Игра с ботами", 15, blue);
            Place(net, 570, 345, 400, 28);
            net.GetComponent<Text>().alignment = TextAnchor.MiddleRight;

            // Left glass command deck
            var left = Panel(screenRoot, "LeftPanel", new Color(1f, 1f, 1f, 0.82f), roundSprite);
            Place(left, -360, -10, 700, 690);
            var accent = ImageNode(left.transform, "NeonTrim", new Color(0.20f, 0.85f, 1f));
            Place(accent, 0, 340, 660, 4);
            var title = TextNode(left.transform, "Title", "✦ КОМАНДНЫЙ ЦЕНТР", 24, blueDark);
            Place(title, -160, 295, 340, 40);
            title.GetComponent<Text>().fontStyle = FontStyle.Bold;
            var sub = TextNode(left.transform, "Sub", "ULTRAKILL × KIVOTOS BATTLEGROUND", 12, blue);
            Place(sub, 185, 300, 250, 28);
            sub.GetComponent<Text>().alignment = TextAnchor.MiddleRight;

            var s = SelectedSkin;
            var hero = Panel(left.transform, "HeroCard", blueSoft, roundSprite);
            Place(hero, 0, 180, 650, 160);
            var swatch = ImageNode(hero.transform, "Swatch", s.Accent, roundSprite);
            Place(swatch, -255, 0, 106, 106);
            var initial = TextNode(swatch.transform, "Initial", s.Character.Length > 0 ? s.Character.Substring(0, 1) : "A", 48, white, TextAnchor.MiddleCenter);
            Stretch(initial);
            var hName = TextNode(hero.transform, "HeroName", s.Display + "  [" + s.Tier + "]", 22, blueDark);
            Place(hName, 80, 45, 430, 36);
            hName.GetComponent<Text>().fontStyle = FontStyle.Bold;
            var hRole = TextNode(hero.transform, "HeroRole", s.Role + "\n" + s.Weapon + " · " + s.Ex, 14, blue);
            Place(hRole, 85, -15, 430, 68);
            Button(hero.transform, "Сменить", () => BuildCharacterSelect(), blue, 15);
            Place(hero.transform.Find("Btn_Сменить").gameObject, 250, -52, 120, 36);

            var quick = Button(left.transform, "⚡ БЫСТРАЯ ИГРА · РАНДОМ", () => QuickPlay(), blue, 23);
            Place(quick, 0, 35, 650, 76);
            var setup = Button(left.transform, "⚔ Настроить матч", () => BuildSetup(), new Color(0.55f, 0.81f, 1f), 20, blueDark);
            Place(setup, -160, -65, 320, 72);
            var rooms = Button(left.transform, "🚪 Комнаты по коду", () => BuildRooms(), pink, 20);
            Place(rooms, 160, -65, 320, 72);
            var local = Button(left.transform, "💻 Локально с ботами", () => StartLocal(), new Color(0.63f, 0.86f, 1f), 19, blueDark);
            Place(local, -160, -158, 320, 70);
            var train = Button(left.transform, "◈ Тренировка", () => StartTraining(), new Color(0.77f, 0.90f, 1f), 19, blueDark);
            Place(train, 160, -158, 320, 70);
            var chars = Button(left.transform, "✦ Выбор из " + GeneratedCatalog.ModelCount + " моделей и стилей →", () => BuildCharacterSelect(), blueSoft, 16, blueDark);
            Place(chars, 0, -228, 650, 42);
            var bossBtn = Button(left.transform, "👑 Битва с боссами", () => BuildBossSelect(), new Color(1f, 0.78f, 0.45f), 17, blueDark);
            Place(bossBtn, -160, -278, 320, 46);
            var rushBtn = Button(left.transform, "🔥 БОССРАШ", () => { Config.mode = "bossrush"; Config.map = "millennium_lab"; Config.bots = 0; App.StartMatch(Config, null); }, pink, 17);
            Place(rushBtn, 160, -278, 320, 46);
            var stats = TextNode(left.transform, "Stats", GeneratedCatalog.ModelCount + " GLB  ·  " + GeneratedContent.CharacterCount +
                " героев  ·  " + GeneratedContent.Maps.Length + " карт  ·  " + GeneratedContent.Modes.Length +
                " режимов  ·  " + GeneratedContent.BossFights.Length + " босс-боёв", 13, blue);
            Place(stats, 0, -325, 650, 26);
            stats.GetComponent<Text>().alignment = TextAnchor.MiddleCenter;

            // Right floating character emblem + Game Mode card
            var emblem = ImageNode(screenRoot, "HeroEmblem", s.Accent, roundSprite);
            Place(emblem, 255, 285, 98, 98);
            var emText = TextNode(emblem.transform, "Initial", s.Character.Length > 0 ? s.Character.Substring(0, 1) : "A", 38, white, TextAnchor.MiddleCenter);
            Stretch(emText);
            var emTag = TextNode(emblem.transform, "Tag", "EXPERIENCE · " + s.Tier, 10, white, TextAnchor.MiddleCenter);
            Place(emTag, 0, -58, 170, 20);
            var gm = Button(screenRoot, "🎮 GAME MODE", () => BuildSetup(), blue, 22);
            Place(gm, 365, 130, 260, 145);
            var gmNum = TextNode(gm.transform, "Count", GeneratedContent.Modes.Length + "\n" + GeneratedContent.Maps.Length + " КАРТ · 1v1 → 5v5", 17, white, TextAnchor.MiddleCenter);
            Place(gmNum, 0, -30, 240, 74);

            // Right info panel (cute futuristic glass)
            var right = Panel(screenRoot, "RightPanel", new Color(1f, 1f, 1f, 0.78f), roundSprite);
            Place(right, 400, -65, 540, 570);
            var rTrim = ImageNode(right.transform, "NeonTrim", new Color(0.20f, 0.85f, 1f));
            Place(rTrim, 0, 280, 500, 4);
            var info = TextNode(right.transform, "Info",
                "🚀 ДВИЖЕНИЕ\n" +
                "SPACE на приземлении = распрыжка (bhop) до 17.5 м/с · Shift рывок · Ctrl скольжение. " +
                "Взрывы (E, бочки, ракеты) отталкивают тебя и врагов — ракетный прыжок и полёт по арене!\n\n" +
                "⚡ АРИС [ARMORED] — ДИСБАЛАНС\n" +
                "Полёт: зажми SPACE в воздухе. Удерживай ПКМ: зарядка 0.7с → ОГРОМНЫЙ сквозной лазер " +
                "160 урона/сек, пробивает стены и отбрасывает всех. Арис [Горничная] — тройной рывок и рельсовая пика!\n\n" +
                "🎮 УПРАВЛЕНИЕ\n" +
                "WASD · Мышь · ЛКМ огонь · ПКМ EX · Q рывок · E взрыв · V удар-отброс · R перезарядка · " +
                "T вид от 3-го лица (твоя моделька!) · M звук · ESC пауза\n\n" +
                "🌐 ОНЛАЙН БЕСПЛАТНО\n" +
                "Node.js WebSocket-ретранслятор на Render/Fly.io + GitHub Pages. Unity и браузер играют в одной комнате. Без сервера — локально с ботами.\n\n" +
                "Фан-игра, бесплатна. Все " + GeneratedCatalog.ModelCount + " GLB из BlueArchiveModels-main. Голоса: bluearchive.wiki (ogg).",
                15, blueDark, TextAnchor.UpperLeft);
            Place(info, 0, 10, 495, 500);

            // Frosted "update available" badge
            var upd = Panel(screenRoot, "UpdateCard", new Color(0.05f, 0.25f, 0.52f, 0.80f), roundSprite);
            Place(upd, -620, -330, 320, 92);
            var updTop = TextNode(upd.transform, "Upd1", "✦ UPDATE AVAILABLE", 12, new Color(0.56f, 0.91f, 1f));
            Place(updTop, -20, 22, 270, 24);
            var updVer = TextNode(upd.transform, "Upd2", "MUI-4 · v2.0   (" + GeneratedContent.Maps.Length + " карт)", 19, white);
            Place(updVer, -20, -10, 270, 32);
            updVer.GetComponent<Text>().fontStyle = FontStyle.Bold;

            // Bottom rounded dock
            var dock = Panel(screenRoot, "BottomDock", new Color(1f, 1f, 1f, 0.92f), roundSprite);
            Place(dock, 0, -405, 1520, 66);
            Button(dock.transform, "▶ Играть", () => QuickPlay(), blue, 17);
            Place(dock.transform.Find("Btn_▶ Играть").gameObject, -490, 0, 200, 48);
            Button(dock.transform, "⚔ Матч", () => BuildSetup(), blueSoft, 17, blueDark);
            Place(dock.transform.Find("Btn_⚔ Матч").gameObject, -250, 0, 190, 48);
            Button(dock.transform, "✦ Персонажи", () => BuildCharacterSelect(), blueSoft, 17, blueDark);
            Place(dock.transform.Find("Btn_✦ Персонажи").gameObject, 0, 0, 210, 48);
            Button(dock.transform, "🚪 Комнаты", () => BuildRooms(), blueSoft, 17, blueDark);
            Place(dock.transform.Find("Btn_🚪 Комнаты").gameObject, 250, 0, 200, 48);
            Button(dock.transform, "⚙ Настройки", () => BuildSettings(), blueSoft, 17, blueDark);
            Place(dock.transform.Find("Btn_⚙ Настройки").gameObject, 490, 0, 210, 48);
            var ver = TextNode(dock.transform, "Version", "ARCHIVE STRIKE · MUI-4 2.0.0", 10, new Color(0.42f, 0.56f, 0.72f), TextAnchor.MiddleRight);
            Place(ver, 690, -46, 260, 18);
        }

        void QuickPlay()
        {
            var m = GeneratedContent.Modes[UnityEngine.Random.Range(0, 5)];
            var f = GeneratedContent.Formats[UnityEngine.Random.Range(0, 8)];
            Config.mode = m.Id; Config.format = f.Id;
            Config.map = SuggestMaps(f)[UnityEngine.Random.Range(0, SuggestMaps(f).Length)].Id;
            Config.skin = SelectedSkin.Id;
            Config.time = m.DefaultTime; Config.score = m.DefaultScore;
            Config.bots = f.Id == "1v1" ? 1 : Mathf.Min(4, f.Max - 1);
            if (WebSocketClient.Instance.IsConnected) WebSocketClient.Instance.Send(new NetMessage { t = "quickplay", cfg = Config });
            StartLocal();
        }
        void StartLocal()
        {
            Config.skin = SelectedSkin.Id;
            if (Config.score <= 0) Config.score = GeneratedContent.FindMode(Config.mode).DefaultScore;
            if (Config.time <= 0) Config.time = GeneratedContent.FindMode(Config.mode).DefaultTime;
            App.StartMatch(Config, null);
        }
        void StartTraining()
        {
            Config.mode = "training"; Config.format = "training";
            Config.skin = SelectedSkin.Id; Config.bots = Mathf.Max(2, Config.bots);
            Config.botTeam = "enemy"; Config.time = 0; Config.score = 0;
            App.StartMatch(Config, null);
        }

        // --------------------------------------------------- Character select
        public void BuildCharacterSelect()
        {
            ClearOverlay();
            var bg = ImageNode(overlayRoot, "CharBG", new Color(0.74f, 0.90f, 1f));
            Stretch(bg);
            var head = TextNode(overlayRoot, "CharHead", "✦ ВЫБОР ПЕРСОНАЖА И СТИЛЯ  ·  " + GeneratedCatalog.ModelCount + " МОДЕЛЕЙ", 28, blueDark);
            Place(head, 0, 400, 1100, 44);
            var back = Button(overlayRoot, "← Назад", () => BuildMainMenu(), blueSoft, 18, blueDark);
            Place(back, -650, 400, 160, 44);
            var go = Button(overlayRoot, "В бой с этим персонажем →", () => { Config.skin = SelectedSkin.Id; BuildSetup(); }, blue, 20);
            Place(go, 640, 400, 280, 44);

            var listPanel = Panel(overlayRoot, "ListPanel", white, roundSprite);
            Place(listPanel, -520, -10, 420, 720);
            var search = Input(listPanel.transform, "Поиск: Arisu, Maid, Armored, Swimsuit…", "");
            Place(search.gameObject, 0, 300, 380, 44);
            var scrollGo = new GameObject("Scroll");
            scrollGo.transform.SetParent(listPanel.transform, false);
            var scroll = scrollGo.AddComponent<ScrollRect>();
            Place(scrollGo, 0, -60, 385, 660);
            var viewport = ImageNode(scrollGo.transform, "Viewport", new Color(1, 1, 1, 0));
            Stretch(viewport);
            var mask = viewport.AddComponent<Mask>(); mask.showMaskGraphic = false;
            var content = Node(viewport.transform, "Content");
            var fit = content.gameObject.AddComponent<ContentSizeFitter>();
            fit.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            var layout = content.gameObject.AddComponent<VerticalLayoutGroup>();
            layout.spacing = 6; layout.padding = new RectOffset(4, 4, 4, 4);
            layout.childControlHeight = true; layout.childForceExpandHeight = false;
            scroll.viewport = viewport.GetComponent<RectTransform>();
            scroll.content = content.GetComponent<RectTransform>();

            var detail = Panel(overlayRoot, "DetailPanel", white, roundSprite);
            Place(detail, 165, -10, 560, 720);
            var previewName = TextNode(overlayRoot, "PreviewLabel", "", 24, blueDark, TextAnchor.MiddleCenter);
            Place(previewName, 560, 345, 500, 40);
            previewName.GetComponent<Text>().fontStyle = FontStyle.Bold;

            Action refresh = null;
            Action refreshDetail = () =>
            {
                var s = SelectedSkin;
                previewName.text = "✦ " + s.Display + "   [" + s.Tier + "]";
                for (int i = detail.childCount - 1; i >= 0; i--) Destroy(detail.GetChild(i).gameObject);
                var txt = TextNode(detail.transform, "Stats",
                    "Модель: " + s.File + "\n" +
                    "Роль: " + s.Role + "\n\n" +
                    "❤ HP: " + s.Hp + "     ⚡ Скорость: " + s.Speed + " м/с\n" +
                    "🔫 " + s.Weapon + "  ·  Урон " + s.Damage + "\n" +
                    "💥 Отброс: ×" + s.Knockback + (s.Flight ? "  ·  ✦ ПОЛЁТ" : "") + "\n\n" +
                    "Q · " + s.Ability + "\n" + s.AbilityDesc + "\n\n" +
                    "ПКМ · " + s.Ex + "\n" + s.ExDesc + "\n\n" +
                    "Бонусы: " + string.Join(" · ", s.Perks),
                    17, blueDark, TextAnchor.UpperLeft);
                Place(txt, 0, 0, 510, 590);
                var vb = Button(detail.transform, "♪ Голос", () =>
                    Audio.VoiceManager.Instance.PlayVoice(s.VoiceKey, "Gachaget"), pink, 18);
                Place(vb, -120, -315, 230, 44);
                var pb = Button(detail.transform, "▶ Играть", () => StartLocal(), blue, 20);
                Place(pb, 120, -315, 230, 44);
            };
            Action<string> filter = null;
            refresh = () =>
            {
                for (int i = content.childCount - 1; i >= 0; i--) Destroy(content.GetChild(i).gameObject);
                string q = search.text.ToLowerInvariant();
                int shown = 0;
                for (int i = 0; i < GeneratedCatalog.Skins.Length && shown < 160; i++)
                {
                    var sk = GeneratedCatalog.Skins[i];
                    if (q.Length > 0 && (sk.Display + " " + sk.File + " " + sk.Role).ToLowerInvariant().IndexOf(q) < 0) continue;
                    shown++;
                    int idx = i;
                    var item = ImageNode(content, "Item_" + i, idx == SelectedSkinIndex ? blueSoft : white, roundSprite);
                    var rt = item.GetComponent<RectTransform>();
                    rt.sizeDelta = new Vector2(360, 54);
                    var sw = ImageNode(item.transform, "Sw", sk.Accent, roundSprite);
                    Place(sw, -150, 0, 34, 34);
                    var label = TextNode(item.transform, "Name", sk.Display + "  [" + sk.Tier + "]", 14, blueDark);
                    Place(label, 24, 8, 290, 24);
                    var sub = TextNode(item.transform, "Sub", sk.Weapon, 11, blue);
                    Place(sub, 24, -13, 290, 20);
                    var btn = item.AddComponent<Button>();
                    btn.onClick.AddListener(() =>
                    {
                        Audio.VoiceManager.Instance.Sfx("ui");
                        SelectedSkinIndex = idx;
                        App.ShowPreviewModel(SelectedSkin);
                        refreshDetail(); refresh();
                    });
                }
            };
            search.onValueChanged.AddListener(_ => refresh());
            refresh();
            refreshDetail();
            App.ShowPreviewModel(SelectedSkin);
        }

        // ---------------------------------------------------- Boss raid select
        public void BuildBossSelect()
        {
            ClearOverlay();
            var bg = ImageNode(overlayRoot, "BossBG", new Color(0.78f, 0.91f, 1f, 0.98f));
            Stretch(bg);
            var head = TextNode(overlayRoot, "BossHead", "👑 DECAGRAMMATON · БОССЫ И БОССРАШ", 28, blueDark);
            Place(head, 0, 400, 900, 44);
            var back = Button(overlayRoot, "← Назад", () => BuildMainMenu(), blueSoft, 18, blueDark);
            Place(back, -650, 400, 160, 44);

            var listPanel = Panel(overlayRoot, "BossList", white, roundSprite);
            Place(listPanel, -490, 0, 480, 700);
            TextNode(listPanel.transform, "BL", "ВСЕ " + GeneratedContent.BossFights.Length + " БОСС-БОЁВ", 18, blueDark);
            var detailPanel = Panel(overlayRoot, "BossDetail", white, roundSprite);
            Place(detailPanel, 100, 0, 540, 700);

            string chosenBoss = string.IsNullOrEmpty(Config.bossFight) ? "binah" : Config.bossFight;
            string chosenDiff = string.IsNullOrEmpty(Config.difficulty) ? "normal" : Config.difficulty;
            System.Action rebuild = null;
            rebuild = () =>
            {
                for (int i = listPanel.childCount - 1; i >= 0; i--)
                    if (listPanel.GetChild(i).name != "BL") Destroy(listPanel.GetChild(i).gameObject);
                for (int i = detailPanel.childCount - 1; i >= 0; i--) Destroy(detailPanel.GetChild(i).gameObject);

                var fight = GeneratedContent.FindBoss(chosenBoss);
                var diff = GeneratedContent.FindDifficulty(chosenDiff);
                for (int i = 0; i < GeneratedContent.BossFights.Length; i++)
                {
                    var bf = GeneratedContent.BossFights[i];
                    string cap = bf.Id;
                    var b = Button(listPanel.transform, (bf.Secret ? "🔒 " : "👑 ") + bf.Name + "  +" + bf.Score,
                        () => { chosenBoss = cap; Config.bossFight = cap; rebuild(); },
                        cap == chosenBoss ? blue : blueSoft, 15, cap == chosenBoss ? (Color?)white : blueDark);
                    Place(b, 0, 290 - i * 48, 440, 42);
                }
                var title = TextNode(detailPanel.transform, "DT", (bf.Secret ? "🔒 " : "👑 ") + fight.Name, 26, blueDark);
                Place(title, 0, 290, 490, 40);
                var sub = TextNode(detailPanel.transform, "DS", fight.Subtitle, 14, blue);
                Place(sub, 0, 245, 490, 30);
                var lore = TextNode(detailPanel.transform, "DL", fight.Lore +
                    "\n\nБоссов: " + (fight.Bosses != null ? fight.Bosses.Length : 0) +
                    (fight.Phase2Boss != null ? " + фаза 2: " + fight.Phase2Boss.Name : ""), 15, blueDark, TextAnchor.UpperLeft);
                Place(lore, 0, 90, 490, 270);

                var dTitle = TextNode(detailPanel.transform, "DiffTitle", "СЛОЖНОСТЬ · МНОЖИТЕЛЬ ОЧКОВ", 15, blueDark);
                Place(dTitle, 0, -65, 490, 28);
                for (int i = 0; i < GeneratedContent.Difficulties.Length; i++)
                {
                    var d = GeneratedContent.Difficulties[i];
                    string cap = d.Id;
                    var b = Button(detailPanel.transform, d.Name + "  ×" + d.Mult.ToString("0.0"),
                        () => { chosenDiff = cap; Config.difficulty = cap; rebuild(); },
                        cap == chosenDiff ? blue : blueSoft, 14, cap == chosenDiff ? (Color?)white : blueDark);
                    Place(b, (i % 2 == 0 ? -125 : 125), -110 - (i / 2) * 46, 230, 38);
                }
                var start = Button(detailPanel.transform, "⚔ В БОЙ: " + fight.Name, () =>
                {
                    Config.mode = "boss"; Config.bossFight = chosenBoss; Config.difficulty = chosenDiff;
                    Config.map = "millennium_lab"; Config.bots = 0; Config.time = 600; Config.score = 0;
                    App.StartMatch(Config, null);
                }, blue, 20);
                Place(start, 0, -285, 470, 56);
                var rush = Button(detailPanel.transform, "🔥 БОССРАШ · все " + GeneratedContent.BossFights.Length + " боёв ×" + diff.Mult.ToString("0.0"),
                    () =>
                    {
                        Config.mode = "bossrush"; Config.difficulty = chosenDiff;
                        Config.map = "millennium_lab"; Config.bots = 0; Config.time = 1800; Config.score = 0;
                        App.StartMatch(Config, null);
                    }, pink, 18);
                Place(rush, 0, -330, 470, 48);
            };
            rebuild();
        }

        // -------------------------------------------------------- Match setup
        string[] SuggestMaps(FormatDef f)
        {
            var list = new List<string>();
            foreach (var m in GeneratedContent.Maps)
                if (m.MinPlayers <= f.Max && m.MaxPlayers >= f.Max) list.Add(m.Id);
            if (list.Count == 0)
                foreach (var m in GeneratedContent.Maps)
                    if (m.MinPlayers <= f.Max && m.MaxPlayers >= Mathf.Min(f.Max, 3)) list.Add(m.Id);
            return list.ToArray();
        }

        public void BuildSetup()
        {
            ClearOverlay();
            var bg = ImageNode(overlayRoot, "SetupBG", new Color(0.74f, 0.90f, 1f));
            Stretch(bg);
            var head = TextNode(overlayRoot, "SetupHead", "✦ НАСТРОЙКА МАТЧА", 28, blueDark);
            Place(head, 0, 400, 600, 44);
            var back = Button(overlayRoot, "← Назад", () => BuildMainMenu(), blueSoft, 18, blueDark);
            Place(back, -650, 400, 160, 44);

            var modePanel = Panel(overlayRoot, "Modes", white, roundSprite);
            Place(modePanel, -520, 0, 410, 700);
            TextNode(modePanel.transform, "MT", "РЕЖИМ (" + GeneratedContent.Modes.Length + ")", 19, blueDark).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 315);
            var formatPanel = Panel(overlayRoot, "Formats", white, roundSprite);
            Place(formatPanel, -90, 0, 410, 700);
            TextNode(formatPanel.transform, "FT", "ФОРМАТ (1v1 → 5v5)", 19, blueDark).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 315);
            var mapPanel = Panel(overlayRoot, "Maps", white, roundSprite);
            Place(mapPanel, 340, 0, 410, 700);
            TextNode(mapPanel.transform, "MPT", "КАРТА", 19, blueDark).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 315);
            var optPanel = Panel(overlayRoot, "Options", white, roundSprite);
            Place(optPanel, 650, 0, 290, 700);

            Action rebuild = null;
            rebuild = () =>
            {
                for (int i = modePanel.childCount - 1; i >= 0; i--) if (modePanel.GetChild(i).name != "MT") Destroy(modePanel.GetChild(i).gameObject);
                for (int i = formatPanel.childCount - 1; i >= 0; i--) if (formatPanel.GetChild(i).name != "FT") Destroy(formatPanel.GetChild(i).gameObject);
                for (int i = mapPanel.childCount - 1; i >= 0; i--) if (mapPanel.GetChild(i).name != "MPT") Destroy(mapPanel.GetChild(i).gameObject);
                for (int i = 0; i < GeneratedContent.Modes.Length; i++)
                {
                    var m = GeneratedContent.Modes[i];
                    bool active = Config.mode == m.Id;
                    string capture = m.Id;
                    var b = Button(modePanel.transform, m.Icon + " " + m.Name, () =>
                    {
                        Config.mode = capture; Config.time = m.DefaultTime; Config.score = m.DefaultScore;
                        rebuild();
                    }, active ? blue : blueSoft, 16, active ? (Color?)white : blueDark);
                    Place(b, 0, 250 - i * 58, 370, 50);
                }
                for (int i = 0; i < GeneratedContent.Formats.Length; i++)
                {
                    var f = GeneratedContent.Formats[i];
                    bool active = Config.format == f.Id;
                    string capture = f.Id;
                    var b = Button(formatPanel.transform, f.Name, () => { Config.format = capture; rebuild(); },
                        active ? blue : blueSoft, 18, active ? (Color?)white : blueDark);
                    Place(b, 0, 255 - i * 62, 370, 52);
                }
                var fm = GeneratedContent.FindFormat(Config.format);
                var maps = SuggestMaps(fm);
                for (int i = 0; i < maps.Length; i++)
                {
                    var md = GeneratedContent.FindMap(maps[i]);
                    bool active = Config.map == md.Id;
                    string capture = md.Id;
                    var b = Button(mapPanel.transform, "◈ " + md.Name, () => { Config.map = capture; rebuild(); },
                        active ? blue : blueSoft, 16, active ? (Color?)white : blueDark);
                    Place(b, 0, 250 - i * 60, 370, 52);
                    var sub = TextNode(b.transform, "Sub", md.Subtitle, 10, active ? white : blue);
                    Place(sub, 0, -13, 340, 18);
                }
            };
            rebuild();

            var tIn = Input(optPanel.transform, "Время (0 = ∞)", Config.time.ToString(), 16);
            Place(tIn.gameObject, 0, 260, 250, 40);
            var sIn = Input(optPanel.transform, "Лимит очков", Config.score.ToString(), 16);
            Place(sIn.gameObject, 0, 195, 250, 40);
            var bIn = Input(optPanel.transform, "Ботов", Config.bots.ToString(), 16);
            Place(bIn.gameObject, 0, 130, 250, 40);
            var teamIn = Input(optPanel.transform, "Боты: enemy / ally / mixed", Config.botTeam, 16);
            Place(teamIn.gameObject, 0, 65, 250, 40);
            var priv = Button(optPanel.transform, "🔒 Закрытая: НЕТ", () =>
            {
                Config.@private = !Config.@private;
                priv.GetComponentInChildren<Text>().text = Config.@private ? "🔒 Закрытая: ДА" : "🔒 Закрытая: НЕТ";
            }, blueSoft, 15, blueDark);
            Place(priv, 0, -10, 250, 40);
            var pw = Input(optPanel.transform, "Пароль (необязательно)", Config.password, 15);
            Place(pw.gameObject, 0, -75, 250, 40);
            var diffBtn = Button(optPanel.transform, "Сложность боса: " + GeneratedContent.FindDifficulty(Config.difficulty).Name +
                " ×" + GeneratedContent.FindDifficulty(Config.difficulty).Mult.ToString("0.0"), () =>
            {
                var ds = GeneratedContent.Difficulties;
                int idx = 0;
                for (int i = 0; i < ds.Length; i++) if (ds[i].Id == Config.difficulty) { idx = (i + 1) % ds.Length; break; }
                Config.difficulty = ds[idx].Id;
                diffBtn.GetComponentInChildren<Text>().text = "Сложность боса: " + ds[idx].Name + " ×" + ds[idx].Mult.ToString("0.0");
                if (Config.mode == "boss" || Config.mode == "bossrush") Config.map = "millennium_lab";
            }, blueSoft, 13, blueDark);
            Place(diffBtn, 0, -130, 250, 40);

            Action sync = () =>
            {
                int.TryParse(tIn.text, out Config.time);
                int.TryParse(sIn.text, out Config.score);
                int.TryParse(bIn.text, out Config.bots);
                Config.botTeam = teamIn.text;
                Config.password = pw.text;
                Config.skin = SelectedSkin.Id;
            };
            var play = Button(optPanel.transform, "▶ ЛОКАЛЬНО / С БОТАМИ", () => { sync(); StartLocal(); }, blue, 17);
            Place(play, 0, -190, 250, 56);
            var room = Button(optPanel.transform, "🚪 СОЗДАТЬ ОНЛАЙН-КОМНАТУ", () =>
            {
                sync();
                if (WebSocketClient.Instance.IsConnected)
                    WebSocketClient.Instance.Send(new NetMessage { t = "create_room", cfg = Config });
                else { Toast("Сервер не подключён — запускаю локально"); StartLocal(); }
            }, pink, 15);
            Place(room, 0, -265, 250, 56);
        }

        // ------------------------------------------------------- Room browser
        public void BuildRooms()
        {
            ClearOverlay();
            var bg = ImageNode(overlayRoot, "RoomsBG", new Color(0.74f, 0.90f, 1f));
            Stretch(bg);
            var head = TextNode(overlayRoot, "RoomsHead", "🚪 КОМНАТЫ КИВОТОСА", 28, blueDark);
            Place(head, 0, 400, 600, 44);
            var back = Button(overlayRoot, "← Назад", () => BuildMainMenu(), blueSoft, 18, blueDark);
            Place(back, -650, 400, 160, 44);
            var code = Input(overlayRoot, "КОД КОМНАТЫ (6 символов)", "", 24);
            Place(code.gameObject, -370, 220, 340, 60);
            var pw = Input(overlayRoot, "Пароль (если закрытая)", "", 16);
            Place(pw.gameObject, -370, 140, 340, 46);
            var join = Button(overlayRoot, "Войти по коду", () =>
                WebSocketClient.Instance.Send(new NetMessage { t = "join_room", code = code.text.ToUpperInvariant(), password = pw.text }), blue, 20);
            Place(join, -370, 60, 340, 56);
            var create = Button(overlayRoot, "✦ Создать комнату (карта / режим / время)", () => BuildSetup(), pink, 18);
            Place(create, -370, -40, 340, 56);
            var quick = Button(overlayRoot, "⚡ Быстрая игра", () => QuickPlay(), blueSoft, 18, blueDark);
            Place(quick, -370, -120, 340, 50);

            var list = Panel(overlayRoot, "RoomList", white, roundSprite);
            Place(list, 260, 10, 720, 650);
            TextNode(list.transform, "RT", "ОТКРЫТЫЕ КОМНАТЫ", 20, blueDark).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 290);
            var scrollGo = new GameObject("RoomScroll");
            scrollGo.transform.SetParent(list.transform, false);
            var scroll = scrollGo.AddComponent<ScrollRect>();
            Place(scrollGo, 0, -40, 670, 560);
            var vp = ImageNode(scrollGo.transform, "VP", new Color(1, 1, 1, 0)); Stretch(vp);
            vp.AddComponent<Mask>().showMaskGraphic = false;
            var content = Node(vp.transform, "Content");
            content.gameObject.AddComponent<ContentSizeFitter>().verticalFit = ContentSizeFitter.FitMode.PreferredSize;
            var lg = content.gameObject.AddComponent<VerticalLayoutGroup>();
            lg.spacing = 8; lg.padding = new RectOffset(4, 4, 4, 4);
            scroll.viewport = vp.GetComponent<RectTransform>();
            scroll.content = content.GetComponent<RectTransform>();

            Action refresh = () =>
            {
                for (int i = content.childCount - 1; i >= 0; i--) Destroy(content.GetChild(i).gameObject);
                var rooms = WebSocketClient.Instance.Rooms;
                if (rooms == null || rooms.Length == 0)
                {
                    var empty = TextNode(content, "Empty", "Открытых комнат пока нет. Создай свою или играй локально с ботами!", 16, blue);
                    empty.GetComponent<RectTransform>().sizeDelta = new Vector2(620, 80);
                    return;
                }
                foreach (var r in rooms)
                {
                    var row = ImageNode(content, "Room", blueSoft, roundSprite);
                    row.GetComponent<RectTransform>().sizeDelta = new Vector2(640, 66);
                    string rc = r.code;
                    var t = TextNode(row.transform, "T", "КОД " + rc + "  ·  " + (r.cfg != null ? r.cfg.mode + " / " + r.cfg.format + " / " + r.cfg.map : "") +
                        "  ·  " + (r.players != null ? r.players.Length : 0) + "/" + r.max, 15, blueDark);
                    Place(t, -130, 0, 350, 40);
                    var b = Button(row.transform, "Войти", () =>
                        WebSocketClient.Instance.Send(new NetMessage { t = "join_room", code = rc }), blue, 15);
                    Place(b, 240, 0, 120, 40);
                }
            };
            refresh();
            RoomsRefresh = refresh;
        }

        // ----------------------------------------------------------- Settings
        public void BuildSettings()
        {
            ClearOverlay();
            var bg = ImageNode(overlayRoot, "SetBG", new Color(0.74f, 0.90f, 1f)); Stretch(bg);
            var head = TextNode(overlayRoot, "SetHead", "⚙ НАСТРОЙКИ", 28, blueDark);
            Place(head, 0, 380, 500, 44);
            var panel = Panel(overlayRoot, "SetPanel", white, roundSprite);
            Place(panel, 0, 0, 760, 620);
            var name = Input(panel.transform, "Имя игрока", WebSocketClient.Instance.PlayerName, 20);
            Place(name.gameObject, 0, 180, 660, 54);
            var server = Input(panel.transform, "WebSocket сервер (Render / Fly.io / ws://localhost:8787)", WebSocketClient.Instance.ServerUrl, 18);
            Place(server.gameObject, 0, 85, 660, 54);
            var save = Button(panel.transform, "Сохранить и подключиться", () =>
            {
                WebSocketClient.Instance.SetName(name.text);
                WebSocketClient.Instance.SetServer(server.text);
                BuildMainMenu();
            }, blue, 20);
            Place(save, 0, -10, 660, 56);
            var help = TextNode(panel.transform, "Help",
                "Без сервера игра работает локально: боты в любую команду, все режимы и карты.\n\n" +
                "Управление: WASD · SPACE bhop/полёт · Shift рывок · Ctrl скольжение · ЛКМ огонь · " +
                "ПКМ EX (у Арис Armored удерживать для гигантского лазера) · Q способность · E взрыв · " +
                "V удар-отброс · R перезарядка · T 3-е лицо · M звук · ESC пауза.\n\n" +
                "Бесплатный хостинг: GitHub Pages (web/public) + Render/Fly.io (server/).",
                16, blueDark, TextAnchor.UpperLeft);
            Place(help, 0, -220, 660, 300);
            var back = Button(panel.transform, "← Назад", () => BuildMainMenu(), blueSoft, 18, blueDark);
            Place(back, 0, -400, 240, 44);
        }

        // ---------------------------------------------------------------- HUD
        public void BuildHud()
        {
            for (int i = hudRoot.childCount - 1; i >= 0; i--)
                if (hudRoot.GetChild(i).name != "Toast" && hudRoot.GetChild(i).name != "VoiceSubtitle" &&
                    hudRoot.GetChild(i).name != "DamageFlash" && hudRoot.GetChild(i).name != "HitMarker")
                    Destroy(hudRoot.GetChild(i).gameObject);

            var top = Panel(hudRoot, "ScoreBar", white, roundSprite);
            Place(top, 0, 405, 460, 70);
            scoreAText = TextNode(top.transform, "SA", "0", 30, blue);
            Place(scoreAText, -150, 0, 70, 48);
            scoreAText.GetComponent<Text>().fontStyle = FontStyle.Bold;
            scoreBText = TextNode(top.transform, "SB", "0", 30, pink);
            Place(scoreBText, 150, 0, 70, 48);
            scoreBText.GetComponent<Text>().fontStyle = FontStyle.Bold;
            timerText = TextNode(top.transform, "Timer", "07:00", 22, blueDark, TextAnchor.MiddleCenter);
            Place(timerText, 0, 12, 190, 34);
            var modeLbl = TextNode(top.transform, "Mode", "TEAM DEATHMATCH", 11, blue, TextAnchor.MiddleCenter);
            Place(modeLbl, 0, -16, 220, 20);

            var ch = TextNode(hudRoot, "Crosshair", "+", 34, white, TextAnchor.MiddleCenter);
            Place(ch, 0, 0, 40, 40);
            ch.GetComponent<Text>().fontStyle = FontStyle.Bold;

            var hint = TextNode(hudRoot, "Hint",
                "WASD · SPACE bhop" + " · ЛКМ огонь · ПКМ EX · Q рывок · E взрыв · V удар · R перезарядка · T 3-е лицо · ESC пауза",
                13, blueDark);
            Place(hint, -430, 395, 650, 40);

            killFeed = Node(hudRoot, "KillFeed");
            Place(killFeed, 590, 300, 380, 260);

            var bottom = Panel(hudRoot, "BottomBar", white, roundSprite);
            Place(bottom, 0, -375, 980, 105);
            hpText = TextNode(bottom.transform, "HP", "100", 24, blueDark);
            Place(hpText, -390, 18, 100, 36);
            hpText.GetComponent<Text>().fontStyle = FontStyle.Bold;
            var hpBg = ImageNode(bottom.transform, "HPBg", new Color(0.86f, 0.93f, 1f), pillSprite);
            Place(hpBg, -240, 18, 250, 14);
            hpFill = ImageNode(hpBg.transform, "HPFill", blue, pillSprite).GetComponent<Image>();
            Place(hpFill.gameObject, 0, 0, 244, 10);
            var shBg = ImageNode(bottom.transform, "ShBg", new Color(0.86f, 0.93f, 1f), pillSprite);
            Place(shBg, -240, -2, 250, 7);
            shieldFill = ImageNode(shBg.transform, "ShFill", new Color(0.71f, 0.49f, 1f), pillSprite).GetComponent<Image>();
            Place(shieldFill.gameObject, 0, 0, 244, 5);

            var ammoBg = ImageNode(bottom.transform, "AmmoBg", blueDark, roundSprite);
            Place(ammoBg, 270, 0, 170, 74);
            weaponText = TextNode(ammoBg.transform, "Weapon", "", 10, new Color(0.62f, 0.85f, 1f), TextAnchor.MiddleCenter);
            Place(weaponText, 0, 20, 160, 18);
            ammoText = TextNode(ammoBg.transform, "Ammo", "30", 28, white, TextAnchor.MiddleCenter);
            Place(ammoText, 0, -12, 160, 36);
            ammoText.GetComponent<Text>().fontStyle = FontStyle.Bold;

            cdQ = CountdownSlot(bottom.transform, "Q", -40);
            cdE = CountdownSlot(bottom.transform, "E", 45);
            cdEx = CountdownSlot(bottom.transform, "EX", 130);
            speedText = TextNode(hudRoot, "Speed", "", 14, blueDark);
            Place(speedText, -590, -390, 240, 30);
        }

        Image CountdownSlot(Transform parent, string label, float x)
        {
            var slot = ImageNode(parent, "Slot_" + label, blueSoft, roundSprite);
            Place(slot, x, 0, 70, 68);
            var k = TextNode(slot.transform, "Key", label, 13, blueDark, TextAnchor.MiddleCenter);
            Place(k, 0, 14, 64, 22);
            var bg = ImageNode(slot.transform, "CdBg", new Color(0.84f, 0.92f, 1f), pillSprite);
            Place(bg, 0, -18, 54, 8);
            return ImageNode(bg.transform, "CdFill", blue, pillSprite).GetComponent<Image>();
        }

        public void UpdateHud(MatchController m)
        {
            var a = m.Local;
            if (a == null) return;
            hpText.text = Mathf.Max(0, Mathf.CeilToInt(a.Hp)).ToString();
            hpFill.rectTransform.sizeDelta = new Vector2(244f * Mathf.Clamp01(a.Hp / a.MaxHp), 10f);
            shieldFill.rectTransform.sizeDelta = new Vector2(244f * Mathf.Clamp01(a.Shield / 60f), 5f);
            ammoText.text = a.Reloading ? "⟳" : a.Ammo.ToString();
            weaponText.text = a.Skin.Weapon;
            scoreAText.text = m.ModeController.ScoreA.ToString();
            scoreBText.text = m.ModeController.ScoreB.ToString();
            float t = m.ModeController.TimeLeft;
            timerText.text = t > 9000f ? "∞" : string.Format("{0:00}:{1:00}", Mathf.FloorToInt(t / 60f), Mathf.FloorToInt(t % 60f));
            cdQ.rectTransform.sizeDelta = new Vector2(54f * (1f - Mathf.Clamp01(a.CdAbility / 3.2f)), 6f);
            cdE.rectTransform.sizeDelta = new Vector2(54f * (1f - Mathf.Clamp01(a.CdSecondary / 4.5f)), 6f);
            cdEx.rectTransform.sizeDelta = new Vector2(54f * (1f - Mathf.Clamp01(a.CdEx / 8.5f)), 6f);
            speedText.text = string.Format("СКОРОСТЬ {0:0.0} м/с", a.VelocitySpeed) +
                (a.Skin.Flight ? " · ТОПЛИВО " + Mathf.RoundToInt(a.Fuel) + "%" : "");
        }
        public void FlashDamage() { damageOverlay.color = new Color(1f, 0.25f, 0.45f, 0.42f); CancelInvoke("FadeDamage"); Invoke("FadeDamage", 0.15f); }
        void FadeDamage() { damageOverlay.color = new Color(1f, 0.25f, 0.45f, 0f); }
        public void FlashHitMarker() { hitMarkerText.color = new Color(1f, 0.45f, 0.74f, 0.95f); CancelInvoke("FadeHit"); Invoke("FadeHit", 0.09f); }
        void FadeHit() { hitMarkerText.color = new Color(1f, 0.45f, 0.74f, 0f); }
        public void AddKillFeed(string text)
        {
            if (killFeed == null) return;
            var t = TextNode(killFeed, "KF", text, 15, blueDark, TextAnchor.UpperRight);
            Place(t, 0, -killFeed.childCount * 28, 360, 26);
            Destroy(t, 4.5f);
        }
        public void Toast(string text)
        {
            if (toastGo == null) return;
            toastGo.GetComponent<Text>().text = text;
            toastGo.SetActive(true);
            toastUntil = Time.realtimeSinceStartup + 3.2f;
            CancelInvoke("TickToast"); InvokeRepeating("TickToast", 0.1f, 0.1f);
        }
        void TickToast() { if (Time.realtimeSinceStartup > toastUntil) { toastGo.SetActive(false); CancelInvoke("TickToast"); } }
        public void ShowBanner(string main, string sub)
        {
            if (bannerGo == null) return;
            bannerGo.GetComponentInChildren<Text>().text = main + "\n<size=20>" + sub + "</size>";
            bannerGo.SetActive(true);
            bannerUntil = Time.realtimeSinceStartup + 1.8f;
            CancelInvoke("TickBanner"); InvokeRepeating("TickBanner", 0.1f, 0.1f);
        }
        void TickBanner() { if (Time.realtimeSinceStartup > bannerUntil) { bannerGo.SetActive(false); CancelInvoke("TickBanner"); } }
        public void SetSubtitle(string speaker, string text)
        {
            if (subtitleText != null) subtitleText.text = "✦ " + speaker + "  «" + text + "»";
        }
        public void ShowPause(bool show)
        {
            if (pauseGo != null) { Destroy(pauseGo); pauseGo = null; }
            if (!show) return;
            pauseGo = ImageNode(overlayRoot, "Pause", new Color(0.04f, 0.18f, 0.38f, 0.55f));
            Stretch(pauseGo);
            var card = Panel(pauseGo.transform, "Card", white, roundSprite);
            Place(card, 0, 0, 440, 430);
            TextNode(card.transform, "PT", "⏸ ПАУЗА", 32, blueDark, TextAnchor.MiddleCenter).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 155);
            var resume = Button(card.transform, "Продолжить", () => { App.Match.LocalInput.Paused = false; Cursor.lockState = CursorLockMode.Locked; Cursor.visible = false; ShowPause(false); }, blue, 20);
            Place(resume, 0, 75, 360, 54);
            var change = Button(card.transform, "Сменить персонажа", () => { App.StopMatch(); ShowMainScreen(); BuildCharacterSelect(); }, blueSoft, 18, blueDark);
            Place(change, 0, 5, 360, 50);
            var mute = Button(card.transform, "Звук вкл/выкл", () => Audio.VoiceManager.Instance.Muted = !Audio.VoiceManager.Instance.Muted, blueSoft, 18, blueDark);
            Place(mute, 0, -60, 360, 50);
            var quit = Button(card.transform, "Выйти в меню", () => { App.StopMatch(); ShowMainScreen(); }, blueDark, 18);
            Place(quit, 0, -130, 360, 50);
        }
        public void ShowResults(MatchController m, string winner)
        {
            ShowBanner("МАТЧ ОКОНЧЕН", winner);
            var card = Panel(overlayRoot, "Results", white, roundSprite);
            Place(card, 0, -40, 560, 320);
            TextNode(card.transform, "W", "✦ " + winner, 28, blueDark, TextAnchor.MiddleCenter).GetComponent<RectTransform>().anchoredPosition = new Vector2(0, 105);
            var stats = TextNode(card.transform, "Stats",
                "Убийства: " + (m.Local != null ? m.Local.Kills : 0) +
                "   Смерти: " + (m.Local != null ? m.Local.Deaths : 0) +
                "   Урон: " + (m.Local != null ? Mathf.RoundToInt(m.Local.DamageDone) : 0), 18, blue);
            Place(stats, 0, 35, 500, 40);
            var again = Button(card.transform, "Ещё раз", () => { Destroy(card); App.StartMatch(m.Config, m.Room); }, blue, 20);
            Place(again, -130, -70, 240, 54);
            var menu = Button(card.transform, "Главное меню", () => { Destroy(card); App.StopMatch(); ShowMainScreen(); }, blueSoft, 18, blueDark);
            Place(menu, 130, -70, 240, 54);
        }
    }
}
