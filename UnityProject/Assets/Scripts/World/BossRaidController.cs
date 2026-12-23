using System;
using System.Collections.Generic;
using UnityEngine;
using ArchiveStrike.Data;
using ArchiveStrike.Core;

namespace ArchiveStrike.World
{
    /// <summary>
    /// Decagrammaton Boss Battle & Boss Rush for the Unity client.
    /// All 11 mecha bosses, Ein/Sof/Ohr trio, secret Arisu [Armored] + Tendou Kei phase 2,
    /// 8 raid difficulties with score multiplier shown at the results screen.
    /// </summary>
    public class BossRaidController
    {
        public readonly MatchController Match;
        public readonly MatchConfig Config;
        public readonly DifficultyDef Diff;
        public readonly bool Rush;
        public readonly List<string> Queue = new List<string>();
        public readonly List<Combatant> Units = new List<Combatant>();
        public BossFightDef Fight;
        public int Index, BossesDefeated;
        public float BaseScore, Intermission, AttackTimer = 2f, Elapsed;
        public bool Phase2Spawned, Finished;
        public int FinalScore;
        private readonly Dictionary<Combatant, BossUnitDef> unitDefs = new Dictionary<Combatant, BossUnitDef>();
        private readonly Dictionary<Combatant, float> attackTimers = new Dictionary<Combatant, float>();
        private float phaseCounter;

        public BossRaidController(MatchController match, MatchConfig cfg)
        {
            Match = match; Config = cfg;
            Diff = GeneratedContent.FindDifficulty(cfg.difficulty);
            Rush = cfg.mode == "bossrush";
            if (Rush) foreach (var b in GeneratedContent.BossFights) Queue.Add(b.Id);
            else Queue.Add(string.IsNullOrEmpty(cfg.bossFight) ? "binah" : cfg.bossFight);
            StartFight();
        }

        void StartFight()
        {
            Fight = GeneratedContent.FindBoss(Queue[Mathf.Clamp(Index, 0, Queue.Count - 1)]);
            Units.Clear(); unitDefs.Clear(); attackTimers.Clear();
            Phase2Spawned = false; AttackTimer = 2.2f;
            int n = Fight.Bosses != null ? Fight.Bosses.Length : 0;
            for (int i = 0; i < n; i++)
            {
                float off = n == 1 ? 0f : (i - (n - 1) / 2f) * 5.5f;
                SpawnUnit(Fight.Bosses[i], off);
            }
            Match.Banner(Fight.Name.ToUpper(), Fight.Subtitle + " · " + Diff.Name + " ×" + Diff.Mult.ToString("0.0"));
            Match.Toast("Сложность: " + Diff.Name + " · множитель очков ×" + Diff.Mult.ToString("0.0"));
        }

        Combatant SpawnUnit(BossUnitDef u, float xOff)
        {
            var skin = new SkinEntry(
                "boss_" + u.Name.Replace(" ", "_"), u.File, u.Name.Substring(0, 1), "Boss", u.Name,
                u.Role, "BOSS", u.Color, u.Hp * Diff.HpMult, u.Speed, 7.6f,
                u.Damage * Diff.DmgMult, "projectile", u.Weapon, u.Rate, 0f, 999, 0.1f, 1, 22f,
                "Boss Attack", u.Role, "Shockwave", "Decagrammaton Protocol", Fight.Lore,
                "Arisu", u.Flight, 2f, new string[0], u.File);
            var spawn = new Vector3(xOff, u.Flight ? 2.4f : 0f, -6f);
            var c = Combatant.Create(Match, "boss-" + Guid.NewGuid().ToString("N").Substring(0, 8),
                u.Name, skin, 1, spawn, false, false);
            c.SetScale(u.Scale);
            Match.Combatants.Add(c);
            Units.Add(c);
            unitDefs[c] = u;
            attackTimers[c] = 1.5f + UnityEngine.Random.Range(0f, 1f);
            return c;
        }

        public void OnKill(Combatant victim)
        {
            if (!unitDefs.ContainsKey(victim)) return;
            BaseScore += Fight.Score;
            BossesDefeated++;
            Match.Banner("БОСС ПОВЕРЖЕН", victim.Name + " · +" + Fight.Score + " базовых очков");
            Match.Toast("Очко босса: +" + Fight.Score);
        }

        public void Update(float dt)
        {
            if (Finished) return;
            Elapsed += dt;
            if (Intermission > 0f)
            {
                Intermission -= dt;
                if (Intermission <= 0f)
                {
                    Index++;
                    if (Index >= Queue.Count) Finish();
                    else StartFight();
                }
                return;
            }
            var local = Match.Local;
            if (local == null) return;

            float phase = 1f + (Diff.RateMult - 1f);
            for (int i = Units.Count - 1; i >= 0; i--)
            {
                var c = Units[i];
                if (!c.Alive || !unitDefs.TryGetValue(c, out var u)) continue;
                bool enraged = c.Hp < c.MaxHp * 0.5f;
                float rate = Diff.RateMult * (enraged ? 1.45f : 1f);
                Vector3 to = local.Pos - c.Pos;
                Vector3 flat = new Vector3(to.x, 0f, to.z);
                float dist = flat.magnitude;
                if (dist > 0.1f)
                {
                    Vector3 dir = flat.normalized;
                    float move = dist > 10f ? 1f : dist < 6f ? -0.5f : 0f;
                    Vector3 strafe = new Vector3(-dir.z, 0f, dir.x) * Mathf.Sin(Elapsed * 0.9f + i) * 0.5f;
                    c.Vel = dir * (move * u.Speed) + strafe;
                    c.Pos += c.Vel * dt;
                    c.Yaw = Mathf.Atan2(-to.x, -to.z) * Mathf.Rad2Deg;
                }
                float hoverY = u.Flight ? 2.4f + Mathf.Sin(Elapsed * 1.7f + i) * 0.4f : 0f;
                c.Pos.y = Mathf.Lerp(c.Pos.y, hoverY, Mathf.Min(1f, dt * 3f));

                float t = attackTimers[c] - dt * rate;
                attackTimers[c] = t;
                if (t <= 0f)
                {
                    AttackTimer = (enraged ? 1.5f : 2.2f) + UnityEngine.Random.Range(0f, 0.7f);
                    attackTimers[c] = AttackTimer;
                    phaseCounter++;
                    Color col = ColorUtility.TryParseHtmlString(u.Color, out var cc) ? cc : Color.cyan;
                    string kind = u.Attacks != null && u.Attacks.Length > 0
                        ? u.Attacks[Mathf.FloorToInt(phaseCounter) % u.Attacks.Length] : "nova";
                    float dmg = u.Damage * Diff.DmgMult * (enraged ? 1.25f : 1f);
                    if (kind == "beam")
                    {
                        Match.Combat.Beam(c.Eye, local.Eye, col, enraged ? 1.4f : 1.0f, 0.4f);
                        local.TakeDamage(dmg * 1.3f, c, "beam");
                        Match.Shake(0.45f);
                    }
                    else
                    {
                        Vector3 target = local.Pos + (kind == "meteor" ? new Vector3(UnityEngine.Random.Range(-3f, 3f), 0f, UnityEngine.Random.Range(-3f, 3f)) : Vector3.zero);
                        Match.Combat.Explosion(target + Vector3.up * 0.7f, kind == "nova" ? 9f : 5.5f,
                            dmg, 22f, col, c);
                        Match.Shake(0.35f);
                    }
                    Audio.VoiceManager.Instance.Sfx("objective");
                }
            }

            // Secret phase 2: Tendou Kei joins Arisu [Armored] below 50% HP
            if (Fight.Phase2Boss != null && !Phase2Spawned && Units.Count > 0 && Units[0].Alive &&
                Units[0].Hp <= Units[0].MaxHp * Fight.Phase2At)
            {
                Phase2Spawned = true;
                var kei = SpawnUnit(Fight.Phase2Boss, 5f);
                Match.Banner("ФАЗА 2 · TENDOU KEI", "Помощница присоединилась к Арис [Armored]!");
                Match.Toast("СЕКРЕТНАЯ ФАЗА: " + kei.Name + " на арене!");
            }

            if (Units.Count > 0)
            {
                bool allDead = true;
                foreach (var c in Units) if (c.Alive) { allDead = false; break; }
                if (allDead)
                {
                    Match.Banner("ПОБЕДА В БОЮ", Fight.Name + " · очищено!");
                    Intermission = 2.6f;
                }
            }
        }

        public void Finish()
        {
            if (Finished) return;
            Finished = true;
            int killBonus = Match.Local != null ? Match.Local.Kills * 12 : 0;
            int timeBonus = Mathf.Max(0, Mathf.RoundToInt(600f - Elapsed * 1.2f));
            int noDeath = Match.Local != null && Match.Local.Deaths == 0 ? Mathf.RoundToInt(BaseScore * 0.15f) : 0;
            FinalScore = Mathf.RoundToInt((BaseScore + killBonus + timeBonus + noDeath) * Diff.Mult);
            Match.Banner(Rush ? "БОССРАШ ПРОЙДЕН!" : "БОСС ПОВЕРЖЕН!",
                "ИТОГОВЫЙ СЧЁТ: " + FinalScore + " · " + Diff.Name + " ×" + Diff.Mult.ToString("0.0"));
            Match.Finish(0, null);
        }
    }
}
