using System.Collections.Generic;
using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.World
{
    public class ModeController
    {
        private readonly MatchController match;
        public ModeDef Def;
        public int ScoreA, ScoreB;
        public float TimeLeft;
        public int ScoreLimit;
        public int Round = 1;
        public float MutationTimer = 20f;
        public string Mutation = "";
        public bool Finished;
        public readonly Dictionary<string, int> FlagCarriers = new Dictionary<string, int>();
        public readonly bool[] FlagAtHome = { true, true };

        public ModeController(MatchController m, ModeDef def, MatchConfig cfg)
        {
            match = m; Def = def;
            ScoreLimit = cfg.score > 0 ? cfg.score : def.DefaultScore;
            TimeLeft = cfg.time > 0 ? cfg.time : 9999f;
        }

        public Vector3? ObjectiveForBot(Combatant a, Combatant enemy)
        {
            if (Def.id == "ctf")
            {
                int home = a.Team == 0 ? 0 : 1;
                if (FlagCarriers.TryGetValue(a.Id, out int carried))
                    return match.Map.Flags[home].Home;
                var enemyFlag = match.Map.Flags[1 - home];
                if (enemyFlag.AtHome) return enemyFlag.Home;
            }
            if (Def.id == "control" && match.Map.ControlPoints.Count > 0)
                return match.Map.ControlPoints[0].Pos;
            return null;
        }

        public void OnKill(Combatant killer, Combatant victim, string kind)
        {
            if (Finished) return;
            switch (Def.id)
            {
                case "tdm":
                    if (killer != null) { if (killer.Team == 0) ScoreA++; else if (killer.Team == 1) ScoreB++; }
                    else if (victim.Team == 0) ScoreB++; else if (victim.Team == 1) ScoreA++;
                    CheckScore(); break;
                case "ffa": case "chaos": case "training":
                    CheckPlayerScore(); break;
                case "launch":
                    if (killer != null) killer.Score += (kind == "void" ? 2 : 1);
                    if (kind == "void") match.Toast("СБРОС В БЕЗДНУ! +2");
                    CheckPlayerScore(); break;
                case "blitz":
                    int aliveA = 0, aliveB = 0;
                    foreach (var a in match.Combatants)
                    {
                        if (!a.Alive) continue;
                        if (a.Team == 0) aliveA++; else if (a.Team == 1) aliveB++;
                    }
                    if (aliveA == 0 || aliveB == 0)
                    {
                        int winner = aliveA > 0 ? 0 : 1;
                        if (winner == 0) ScoreA++; else ScoreB++;
                        Round++;
                        match.Banner(winner == 0 ? "РАУНД: КОМАНДА A" : "РАУНД: КОМАНДА B", "Счёт " + ScoreA + " : " + ScoreB);
                        Audio.VoiceManager.Instance.Sfx("objective");
                        CheckScore();
                    }
                    break;
            }
        }

        void CheckScore()
        {
            if (ScoreA >= ScoreLimit || ScoreB >= ScoreLimit)
                match.Finish(ScoreA >= ScoreB ? 0 : 1, null);
        }
        void CheckPlayerScore()
        {
            if (ScoreLimit <= 0) return;
            Combatant top = null;
            foreach (var a in match.Combatants) if (top == null || a.Score > top.Score) top = a;
            if (top != null && top.Score >= ScoreLimit) match.Finish(top.Team, top.Name);
        }

        public void Update(float dt)
        {
            if (Finished) return;
            if (TimeLeft < 9000f)
            {
                TimeLeft = Mathf.Max(0f, TimeLeft - dt);
                if (TimeLeft <= 0)
                {
                    if (Def.id == "tdm" || Def.id == "blitz") match.Finish(ScoreA >= ScoreB ? 0 : 1, null);
                    else
                    {
                        Combatant top = null;
                        foreach (var a in match.Combatants) if (top == null || a.Score > top.Score) top = a;
                        match.Finish(top != null ? top.Team : -1, top != null ? top.Name : null);
                    }
                    return;
                }
            }
            if (Def.id == "training" && match.Local != null)
            {
                match.Local.Ammo = match.Local.Skin.Mag;
                match.Local.Reloading = false;
            }
            if (Def.id == "chaos")
            {
                MutationTimer -= dt;
                if (MutationTimer <= 0)
                {
                    MutationTimer = 20f;
                    match.ChaosLowGrav = false; match.ChaosKnockback = false; match.ChaosRapid = false;
                    switch (Random.Range(0, 4))
                    {
                        case 0: Mutation = "Низкая гравитация"; match.ChaosLowGrav = true; break;
                        case 1: Mutation = "Отброс x2"; match.ChaosKnockback = true; break;
                        case 2: Mutation = "Турбо-перезарядка"; match.ChaosRapid = true; break;
                        default: Mutation = "МЕГА-ВЗРЫВЫ"; match.ChaosKnockback = true; match.ChaosRapid = true; break;
                    }
                    match.Banner("МУТАЦИЯ: " + Mutation.ToUpper(), "Арена перегружена");
                    Audio.VoiceManager.Instance.Sfx("objective");
                }
            }
            if (Def.id == "control")
            {
                for (int i = 0; i < match.Map.ControlPoints.Count; i++)
                {
                    var cp = match.Map.ControlPoints[i];
                    int aCount = 0, bCount = 0;
                    foreach (var a in match.Combatants)
                    {
                        if (!a.Alive) continue;
                        if (Vector2.Distance(new Vector2(a.Pos.x, a.Pos.z), new Vector2(cp.Pos.x, cp.Pos.z)) < cp.Radius &&
                            Mathf.Abs(a.Pos.y - cp.Pos.y) < 5f)
                        {
                            if (a.Team == 0) aCount++; else if (a.Team == 1) bCount++;
                        }
                    }
                    int prev = cp.Owner;
                    if (aCount > bCount) cp.Progress = Mathf.Min(1f, cp.Progress + dt * 0.5f);
                    else if (bCount > aCount) cp.Progress = Mathf.Max(-1f, cp.Progress - dt * 0.5f);
                    if (cp.Progress >= 1f) cp.Owner = 0;
                    else if (cp.Progress <= -1f) cp.Owner = 1;
                    if (cp.Owner != prev && cp.Owner >= 0)
                        match.Toast("Точка захвачена: " + (cp.Owner == 0 ? "КОМАНДА A" : "КОМАНДА B"));
                    if (cp.Owner == 0) ScoreA += (int)(dt * 3f);
                    if (cp.Owner == 1) ScoreB += (int)(dt * 3f);
                    cp.Ring.GetComponent<Renderer>().material.color =
                        cp.Owner == 0 ? Color.blue : cp.Owner == 1 ? new Color(1f, 0.38f, 0.6f) : new Color(0.49f, 0.82f, 1f);
                }
                CheckScore();
            }
            if (Def.id == "ctf")
            {
                var flags = match.Map.Flags;
                foreach (var a in match.Combatants)
                {
                    if (!a.Alive) continue;
                    bool carrying = FlagCarriers.TryGetValue(a.Id, out int carried);
                    if (carrying)
                    {
                        var home = flags[1 - carried].Home;
                        if (Vector2.Distance(new Vector2(a.Pos.x, a.Pos.z), new Vector2(home.x, home.z)) < 3.2f)
                        {
                            FlagCarriers.Remove(a.Id);
                            FlagAtHome[carried] = true;
                            if (a.Team == 0) ScoreA++; else ScoreB++;
                            a.Score++;
                            match.Banner("ФЛАГ ДОСТАВЛЕН!", a.Name);
                            Audio.VoiceManager.Instance.Sfx("objective");
                            CheckScore();
                        }
                    }
                    else
                    {
                        for (int fi = 0; fi < flags.Count; fi++)
                        {
                            var f = flags[fi];
                            if (fi == a.Team)
                            {
                                if (!FlagAtHome[fi] && Vector3.Distance(a.Pos, f.Home) < 2.2f)
                                {
                                    FlagAtHome[fi] = true;
                                    var remove = new List<string>();
                                    foreach (var kv in FlagCarriers) if (kv.Value == fi) remove.Add(kv.Key);
                                    foreach (var k in remove) FlagCarriers.Remove(k);
                                }
                            }
                            else if (FlagAtHome[fi] && Vector3.Distance(a.Pos, f.Home) < 2.2f)
                            {
                                FlagAtHome[fi] = false;
                                FlagCarriers[a.Id] = fi;
                                match.Toast(a.Name + " взял(а) флаг!");
                                Audio.VoiceManager.Instance.Sfx("objective");
                            }
                        }
                    }
                }
                for (int i = 0; i < flags.Count; i++)
                {
                    var f = flags[i];
                    if (FlagAtHome[i]) f.Go.transform.position = f.Home - Vector3.up;
                }
                foreach (var kv in FlagCarriers)
                {
                    var a = match.Find(kv.Key);
                    if (a != null) flags[kv.Value].Go.transform.position = a.Pos + Vector3.up * 2.1f;
                }
            }
        }
    }
}
