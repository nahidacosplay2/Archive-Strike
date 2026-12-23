using System;
using UnityEngine;

namespace ArchiveStrike.Data
{
    [Serializable]
    public struct SkinEntry
    {
        public string Id, File, Character, Style, Display, Role, Tier, Color;
        public float Hp, Speed, Jump, Damage, Rate, Spread, Reload, ProjectileSpeed, Knockback;
        public int Mag, Pellets;
        public string Fire, Weapon, Ability, AbilityDesc, Secondary, Ex, ExDesc, VoiceKey, ModelPath;
        public bool Flight;
        public string[] Perks;

        public SkinEntry(string id, string file, string character, string style, string display, string role,
            string tier, string color, float hp, float speed, float jump, float damage, string fire, string weapon,
            float rate, float spread, int mag, float reload, int pellets, float projectileSpeed,
            string ability, string abilityDesc, string secondary, string ex, string exDesc, string voiceKey,
            bool flight, float knockback, string[] perks, string modelPath)
        {
            Id = id; File = file; Character = character; Style = style; Display = display; Role = role;
            Tier = tier; Color = color; Hp = hp; Speed = speed; Jump = jump; Damage = damage;
            Fire = fire; Weapon = weapon; Rate = rate; Spread = spread; Mag = mag; Reload = reload;
            Pellets = pellets; ProjectileSpeed = projectileSpeed; Ability = ability; AbilityDesc = abilityDesc;
            Secondary = secondary; Ex = ex; ExDesc = exDesc; VoiceKey = voiceKey; Flight = flight;
            Knockback = knockback; Perks = perks; ModelPath = modelPath;
        }

        public Color Accent
        {
            get
            {
                Color c;
                return ColorUtility.TryParseHtmlString(Color, out c) ? c : new Color(0.31f, 0.64f, 1f);
            }
        }
        public bool HasPerk(string needle)
        {
            if (Perks == null) return false;
            foreach (var p in Perks) if (p != null && p.IndexOf(needle, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            return false;
        }
    }

    [Serializable]
    public struct MapBox
    {
        public float X, Y, Z, W, H, D;
        public string Color, Kind;
        public MapBox(float x, float y, float z, float w, float h, float d, string color, string kind)
        { X = x; Y = y; Z = z; W = w; H = h; D = d; Color = color; Kind = kind; }
    }

    [Serializable]
    public class MapDef
    {
        public string Id, Name, Subtitle, Sky, Ground, Accent;
        public int MinPlayers, MaxPlayers;
        public float[][] SpawnA, SpawnB, SpawnFfa;
        public MapBox[] Boxes;
        public float[][] JumpPads, Barrels, Flags, ControlPoints;

        public MapDef(string id, string name, string subtitle, string sky, string ground, string accent,
            int minPlayers, int maxPlayers, float[][] spawnA, float[][] spawnB, float[][] spawnFfa,
            MapBox[] boxes, float[][] jumpPads, float[][] barrels, float[][] flags, float[][] controlPoints)
        {
            Id = id; Name = name; Subtitle = subtitle; Sky = sky; Ground = ground; Accent = accent;
            MinPlayers = minPlayers; MaxPlayers = maxPlayers; SpawnA = spawnA; SpawnB = spawnB;
            SpawnFfa = spawnFfa; Boxes = boxes; JumpPads = jumpPads; Barrels = barrels;
            Flags = flags; ControlPoints = controlPoints;
        }
    }

    [Serializable]
    public class ModeDef
    {
        public string Id, Name, Subtitle, Icon, Desc;
        public bool TeamBased;
        public int DefaultScore, DefaultTime;
        public ModeDef(string id, string name, string subtitle, string icon, string desc, bool teamBased, int score, int time)
        { Id = id; Name = name; Subtitle = subtitle; Icon = icon; Desc = desc; TeamBased = teamBased; DefaultScore = score; DefaultTime = time; }
    }

    [Serializable]
    public class FormatDef
    {
        public string Id, Name, Size;
        public int Teams, PerTeam, Max;
        public FormatDef(string id, string name, int teams, int perTeam, int max, string size)
        { Id = id; Name = name; Teams = teams; PerTeam = perTeam; Max = max; Size = size; }
    }

    [Serializable]
    public class VoiceLine
    {
        public string VoiceKey, Name, Jp, En, Url;
        public VoiceLine(string voiceKey, string name, string jp, string en, string url)
        { VoiceKey = voiceKey; Name = name; Jp = jp; En = en; Url = url; }
    }

    [Serializable]
    public class DifficultyDef
    {
        public string Id, Name, Color;
        public float Mult, HpMult, DmgMult, RateMult;
        public DifficultyDef(string id, string name, string color, float mult, float hp, float dmg, float rate)
        { Id = id; Name = name; Color = color; Mult = mult; HpMult = hp; DmgMult = dmg; RateMult = rate; }
    }

    [Serializable]
    public class BossUnitDef
    {
        public string Name, File, Role, Weapon, Color;
        public float Hp, Damage, Rate, Speed, Scale, Phase2At;
        public bool Flight;
        public string[] Attacks;
        public BossUnitDef(string name, string file, string role, string weapon, string color,
            float hp, float damage, float rate, float speed, float scale, bool flight, float phase2At, string[] attacks)
        {
            Name = name; File = file; Role = role; Weapon = weapon; Color = color;
            Hp = hp; Damage = damage; Rate = rate; Speed = speed; Scale = scale;
            Flight = flight; Phase2At = phase2At; Attacks = attacks;
        }
    }

    [Serializable]
    public class BossFightDef
    {
        public string Id, Name, Subtitle, Lore, Color, Accent;
        public int Score;
        public bool Secret;
        public BossUnitDef[] Bosses;
        public BossUnitDef Phase2Boss;
        public float Phase2At;
        public BossFightDef(string id, string name, string subtitle, string lore, string color, string accent,
            int score, bool secret, BossUnitDef[] bosses, BossUnitDef phase2Boss, float phase2At)
        {
            Id = id; Name = name; Subtitle = subtitle; Lore = lore; Color = color; Accent = accent;
            Score = score; Secret = secret; Bosses = bosses; Phase2Boss = phase2Boss; Phase2At = phase2At;
        }
    }

    [Serializable]
    public class MatchConfig
    {
        public string mode = "tdm";
        public string format = "2v2";
        public string map = "gehenna_square";
        public string skin = "012";
        public string bossFight = "binah";
        public string difficulty = "normal";
        public int time = 420;
        public int score = 30;
        public int bots = 3;
        public string botTeam = "enemy";
        public int botDifficulty = 1;
        public bool @private = false;
        public string password = "";
    }

    [Serializable]
    public class RoomPlayer
    {
        public string id, name, skin;
        public int team;
    }

    [Serializable]
    public class RoomInfo
    {
        public string code;
        public bool @private;
        public bool hasPassword;
        public RoomConfig cfg;
        public string status;
        public int max;
        public RoomPlayer[] players;
    }

    [Serializable]
    public class RoomConfig
    {
        public string mode, format, map, skin, botTeam, password, bossFight, difficulty;
        public bool @private;
        public int time, score, bots, botDifficulty;
    }

    [Serializable]
    public class SelfInfo { public string id; public string skin; }
    [Serializable]
    public class WelcomeMsg { public string id; public RoomInfo[] rooms; }
    [Serializable]
    public class RoomsMsg { public RoomInfo[] rooms; }
    [Serializable]
    public class RoomMsg { public RoomInfo room; public SelfInfo self; }
    [Serializable]
    public class ErrorMsg { public string msg; }
    [Serializable]
    public class ChatMsg { public string text; }
    [Serializable]
    public class PlayerSnapshot
    {
        public string id, name, skin;
        public int team, hp;
        public bool al;
        public float[] p, v;
        public float y, pt;
        public bool fx;
    }
    [Serializable]
    public class SnapshotMsg { public PlayerSnapshot[] players; public int[] scores; }
    [Serializable]
    public class NetMessage
    {
        public string t, id, name, code, password, text, msg, killer, victim, c;
        public float[] p, v, d;
        public float r, y, pt, hp;
        public bool al, fx, @private;
        public int a, team;
        public MatchConfig cfg;
        public RoomInfo room;
        public SelfInfo self;
        public RoomInfo[] rooms;
        public PlayerSnapshot[] players;
        public int[] scores;
    }
}
