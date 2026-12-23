using System.Collections.Generic;
using UnityEngine;
using ArchiveStrike.Data;
using ArchiveStrike.World;
using ArchiveStrike.Combat;
using ArchiveStrike.Net;

namespace ArchiveStrike.Core
{
    /// <summary>Match lifecycle: builds map, spawns players/bots, drives modes & networking.</summary>
    public class MatchController : MonoBehaviour
    {
        public MatchConfig Config;
        public MapDef MapDef;
        public ModeDef ModeDef;
        public FormatDef FormatDef;
        public MapBuilder Map;
        public CombatSystem Combat;
        public ModeController ModeController;
        public BossRaidController Raid;
        public LocalPlayer LocalInput;
        public UIBuilder UI;
        public Combatant Local;
        public readonly List<Combatant> Combatants = new List<Combatant>();
        public bool ChaosLowGrav, ChaosKnockback, ChaosRapid;
        public RoomInfo Room;
        private float shake;
        private float hudTimer;
        private bool ended;

        public void StartMatch(MatchConfig cfg, RoomInfo room)
        {
            Config = cfg; Room = room;
            if (cfg.mode == "boss" || cfg.mode == "bossrush")
            {
                cfg.map = "millennium_lab";
                cfg.bots = 0;
            }
            MapDef = GeneratedContent.FindMap(cfg.map);
            ModeDef = GeneratedContent.FindMode(cfg.mode);
            FormatDef = GeneratedContent.FindFormat(cfg.format);
            MapDef = PickMapForFormat(MapDef, FormatDef);

            var root = new GameObject("Arena");
            root.transform.SetParent(transform, false);
            Map = root.AddComponent<MapBuilder>();
            Map.Build(MapDef);
            Combat = new CombatSystem(this);
            ModeController = new ModeController(this, ModeDef, cfg);
            ended = false;

            // Find skin (Arisu Armored by default to showcase the giant laser!)
            SkinEntry skin = GeneratedCatalog.FindSkin("Arisu (Battle).glb");
            foreach (var s in GeneratedCatalog.Skins) if (s.Id == cfg.skin) { skin = s; break; }

            bool ffa = FormatDef.Teams == 0 || !ModeDef.TeamBased || cfg.mode == "ffa" || cfg.mode == "chaos" || cfg.mode == "launch";
            var spawn = Map.Spawn(Map.SpawnA, 0, ffa);
            Local = Combatant.Create(this, WebSocketClient.Instance.ClientId ?? "local", WebSocketClient.Instance.PlayerName,
                skin, 0, spawn, true, false);
            Combatants.Add(Local);
            var localGo = new GameObject("LocalInput");
            localGo.transform.SetParent(transform, false);
            LocalInput = localGo.AddComponent<LocalPlayer>();
            LocalInput.Init(Local);

            // Remote room players
            if (room != null && room.players != null)
            {
                int idx = 0;
                foreach (var rp in room.players)
                {
                    if (rp.id == WebSocketClient.Instance.ClientId) continue;
                    SkinEntry rskin = GeneratedCatalog.FindSkin("Arisu (Maid).glb");
                    foreach (var s in GeneratedCatalog.Skins) if (s.Id == rp.skin) { rskin = s; break; }
                    var c = Combatant.Create(this, rp.id, rp.name, rskin, rp.team,
                        Map.Spawn(Map.SpawnB, rp.team, ffa), false, false);
                    Combatants.Add(c);
                    idx++;
                }
            }

            // Bots (can be added to ally team, enemy team, or split)
            for (int i = 0; i < cfg.bots; i++)
            {
                int team;
                if (cfg.botTeam == "ally") team = 0;
                else if (cfg.botTeam == "enemy") team = ffa ? i + 1 : 1;
                else team = i % 2;
                int pick = (i * 37 + Random.Range(0, 60)) % GeneratedCatalog.Skins.Length;
                // Prefer small light models for snappy bot spawning
                SkinEntry bs = GeneratedCatalog.Skins[pick];
                var bot = Combatant.Create(this, "bot-" + i, "Бот " + bs.Character, bs, team,
                    Map.Spawn(team == 0 ? Map.SpawnA : Map.SpawnB, team, ffa), false, true);
                Combatants.Add(bot);
                BotController.Attach(bot, cfg.botDifficulty);
            }

            Raid = (cfg.mode == "boss" || cfg.mode == "bossrush") ? new BossRaidController(this, cfg) : null;

            Voice(Local, "Gachaget");
            if (UI != null) { UI.HideMenus(); UI.BuildHud(this); UI.ShowBanner("ARCHIVE STRIKE", MapDef.Name + " · " + ModeDef.Name); }
            Audio.VoiceManager.Instance.Sfx("objective");
            Toast("Арена: " + MapDef.Name + " · " + ModeDef.Name);
        }

        static MapDef PickMapForFormat(MapDef wanted, FormatDef fmt)
        {
            if (wanted.MaxPlayers >= fmt.Max && wanted.MinPlayers <= fmt.Max) return wanted;
            foreach (var m in GeneratedContent.Maps)
                if (m.MinPlayers <= fmt.Max && m.MaxPlayers >= fmt.Max) return m;
            foreach (var m in GeneratedContent.Maps)
                if (m.MinPlayers <= fmt.Max && m.MaxPlayers >= Mathf.Min(fmt.Max, 3)) return m;
            return wanted;
        }

        void Update()
        {
            if (ended || Map == null || Combat == null) return;
            float dt = Mathf.Min(0.05f, Time.deltaTime);
            foreach (var a in Combatants)
            {
                if (!a.Alive && a.Match != null)
                {
                    a.RespawnTimer -= dt;
                    if (a.RespawnTimer <= 0 && ModeDef.id != "blitz")
                        a.Respawn(Map.Spawn(a.Team == 0 ? Map.SpawnA : Map.SpawnB, a.Team,
                            FormatDef.Teams == 0 || !ModeDef.TeamBased));
                }
            }
            Combat.Update(dt);
            if (Raid != null)
            {
                if (!Raid.Finished) Raid.Update(dt);
            }
            else ModeController.Update(dt);
            hudTimer += dt;
            if (hudTimer >= 0.05f)
            {
                hudTimer = 0;
                if (UI != null) UI.UpdateHud(this);
            }
        }

        public Combatant Find(string id)
        {
            foreach (var a in Combatants) if (a.Id == id) return a;
            return null;
        }
        public bool IsFriendly(Combatant a, Combatant b)
        {
            if (a == null || b == null || a == b) return false;
            if (!ModeDef.TeamBased) return false;
            return a.Team == b.Team;
        }
        public void ApplyShake(Transform cam)
        {
            if (shake <= 0.001f) return;
            cam.position += new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 1f), 0) * shake * 0.3f;
            shake = Mathf.Max(0, shake - Time.deltaTime * 2.6f);
        }
        public void Shake(float amount) { shake = Mathf.Min(1.25f, shake + amount); }
        public void OnLocalDamaged()
        {
            Audio.VoiceManager.Instance.Sfx("dash");
            if (UI != null) UI.FlashDamage();
        }
        public void OnHitMarker()
        {
            Audio.VoiceManager.Instance.Sfx("hit");
            if (UI != null) UI.FlashHitMarker();
        }
        public void Voice(Combatant a, string line)
        {
            if (a == null || !a.IsLocal) return;
            Audio.VoiceManager.Instance.PlayVoice(a.Skin.VoiceKey, line);
        }
        public void OnKilled(Combatant victim, Combatant killer, string kind)
        {
            if (killer != null && killer != victim)
            {
                killer.Kills++; killer.Streak++; killer.Score++;
                if (killer.IsLocal)
                {
                    Audio.VoiceManager.Instance.Sfx("kill");
                    Banner("ЕЛИМИНАЦИЯ", victim.Name + (killer.Streak >= 3 ? " · СЕРИЯ x" + killer.Streak + "!" : ""));
                }
                if (UI != null) UI.AddKillFeed(killer.Name + " ✕ " + victim.Name);
            }
            else if (UI != null) UI.AddKillFeed(victim.Name + " вылетел(а)");

            ModeController.OnKill(killer, victim, kind);
            if (Raid != null) Raid.OnKill(victim);
            if (WebSocketClient.Instance.IsConnected)
                WebSocketClient.Instance.Send(new NetMessage { t = "kill", killer = killer != null ? killer.Name : "", victim = victim.Name });
        }
        public void Toast(string text) { if (UI != null) UI.Toast(text); }
        public void Banner(string main, string sub) { if (UI != null) UI.ShowBanner(main, sub); }

        public void Finish(int team, string playerName)
        {
            if (ended) return;
            ended = true;
            Cursor.lockState = CursorLockMode.None;
            Cursor.visible = true;
            string winner = Raid != null
                ? ((Raid.Rush ? "БОССРАШ ПРОЙДЕН!" : "БОСС ПОВЕРЖЕН!") +
                   " · СЧЁТ " + Raid.FinalScore + " · " + Raid.Diff.Name + " ×" + Raid.Diff.Mult.ToString("0.0"))
                : (playerName != null ? "ПОБЕДИТЕЛЬ: " + playerName
                : team == 0 ? "ПОБЕДА КОМАНДЫ A" : team == 1 ? "ПОБЕДА КОМАНДЫ B" : "НИЧЬЯ");
            if (UI != null) UI.ShowResults(this, winner);
        }

        public void ApplySnapshot(SnapshotMsg snap)
        {
            if (snap == null || snap.players == null) return;
            foreach (var ps in snap.players)
            {
                if (ps.id == WebSocketClient.Instance.ClientId || ps.id == "local") continue;
                var a = Find(ps.id);
                if (a == null)
                {
                    SkinEntry skin = GeneratedCatalog.FindSkin("Arisu (Maid).glb");
                    foreach (var s in GeneratedCatalog.Skins) if (s.Id == ps.skin) { skin = s; break; }
                    a = Combatant.Create(this, ps.id, ps.name, skin, ps.team,
                        ps.p != null && ps.p.Length >= 3 ? new Vector3(ps.p[0], ps.p[1], ps.p[2]) : Map.Spawn(Map.SpawnB, ps.team, false), false, false);
                    Combatants.Add(a);
                }
                if (ps.p != null && ps.p.Length >= 3) a.Pos.Set(ps.p[0], ps.p[1], ps.p[2]);
                if (ps.v != null && ps.v.Length >= 3) a.Vel.Set(ps.v[0], ps.v[1], ps.v[2]);
                a.Yaw = ps.y; a.Pitch = ps.pt; a.Hp = ps.hp; a.Alive = ps.al;
                a.SetVisible(ps.al);
                a.transform.position = a.Pos;
                if (ps.fx)
                {
                    a.Animate("attack");
                    Combat.Beam(a.Eye, a.Eye + a.AimDir * 40f, a.Skin.Accent, 0.03f, 0.08f);
                }
            }
        }
    }
}
