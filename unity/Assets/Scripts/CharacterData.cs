using System.Collections.Generic;
using UnityEngine;

namespace ArchiveStrike
{
    public enum WeaponType { Hitscan, Projectile, Explosive, Beam }
    public enum AbilityKind { Dash, Dash2, Shield, ShieldBig, Heal, Turret, PingReveal, Blink, SuperJump, SlowNova }
    public enum ExKind { MegaBeam, MegaBeamBig, RailStrike, SpearRain, GrenadeRain, Emp, MassHeal, HealNova, Overdrive, Volley, Drone, Nova }

    /// <summary>Данные бойца — зеркало web/js/data.js (14 персонажей, варианты Arisu Armed/Maid и др.).</summary>
    [CreateAssetMenu(menuName = "Archive Strike/Character")]
    public class CharacterData : ScriptableObject
    {
        public string Id;
        public string DisplayName;
        public string Style;              // "Armed ver.", "Maid ver.", "Original"...
        public string ModelFile;          // имя GLB в BlueArchiveModels-main/ репозитория
        public Color Accent = Color.cyan;
        public float MaxHp = 200;
        public float SpeedMul = 1f;
        public float JumpMul = 1f;
        public bool Flight;               // Arisu (Armed): полёт на реактивной тяге

        [Header("Weapon")]
        public WeaponType Weapon = WeaponType.Hitscan;
        public float Damage = 20f;
        public float Rof = 4f;            // выстрелов в секунду
        public int Mag = 30;
        public float ReloadTime = 1.4f;
        public float Range = 80f;
        public float Spread = 0.02f;
        public int Pellets = 1;
        public float ProjSpeed = 46f;
        public float Aoe = 0f;

        public AbilityKind Ability = AbilityKind.Dash;
        public float AbilityCd = 5f;
        public ExKind Ex = ExKind.MegaBeam;

        public static CharacterData Make(string id, string name, string style, string model, string accent,
            float hp, float spd, float jmp, WeaponType wt, float dmg, float rof, int mag, float range,
            AbilityKind ab, float abCd, ExKind ex, bool flight = false, float aoe = 0f, int pellets = 1, float spread = 0.02f, float projSpeed = 46f)
        {
            var c = CreateInstance<CharacterData>();
            c.Id = id; c.DisplayName = name; c.Style = style; c.ModelFile = model;
            if (ColorUtility.TryParseHtmlString(accent, out var col)) c.Accent = col;
            c.MaxHp = hp; c.SpeedMul = spd; c.JumpMul = jmp; c.Weapon = wt; c.Damage = dmg; c.Rof = rof; c.Mag = mag;
            c.Range = range; c.Ability = ab; c.AbilityCd = abCd; c.Ex = ex; c.Flight = flight; c.Aoe = aoe;
            c.Pellets = pellets; c.Spread = spread; c.ProjSpeed = projSpeed;
            return c;
        }

        /// <summary>Весь ростер (тот же, что в веб-версии: web/js/data.js).</summary>
        public static List<CharacterData> Catalog()
        {
            return new List<CharacterData>
            {
                Make("arisu_armed","Tendou Arisu","Armed ver.","Arisu (Battle).glb","#57C8FF",230,1.02f,1.0f,WeaponType.Beam,36,2.0f,6,120,AbilityKind.Dash,3.5f,ExKind.MegaBeam,true,1.6f),
                Make("arisu_maid","Tendou Arisu","Maid ver.","Arisu (Maid).glb","#FFD1E8",180,1.06f,1.0f,WeaponType.Hitscan,10,1.25f,6,32,AbilityKind.Shield,7f,ExKind.HealNova,false,0,7,0.09f),
                Make("shiroko","Sunaookami Shiroko","Original","Shiroko.glb","#9FD8FF",170,1.16f,1.05f,WeaponType.Hitscan,11,10f,42,55,AbilityKind.Dash2,4f,ExKind.Drone,false,0,1,0.035f),
                Make("hina","Sorasaki Hina","Original","Hina.glb","#C9A7FF",180,0.98f,1.0f,WeaponType.Hitscan,98,0.72f,5,160,AbilityKind.PingReveal,9f,ExKind.RailStrike,false,0,1,0.002f),
                Make("hoshino","Takanashi Hoshino","Battle","Hoshino (Battle).glb","#FFB65C",330,0.90f,0.95f,WeaponType.Hitscan,12,1.05f,6,30,AbilityKind.ShieldBig,10f,ExKind.Nova,false,0,8,0.08f),
                Make("yuuka","Hayase Yuuka","Original","Yuuka.glb","#7EE0FF",200,1.05f,1.0f,WeaponType.Hitscan,26,3.2f,16,80,AbilityKind.Turret,11f,ExKind.Emp,false,0,1,0.014f),
                Make("mika","Misono Mika","Original","Mika.glb","#FFD76E",190,1.08f,1.15f,WeaponType.Projectile,30,3.4f,14,90,AbilityKind.SuperJump,5f,ExKind.SpearRain,false,2.2f,1,0.01f,55f),
                Make("serika","Kuromi Serika","Original","Serika.glb","#A8FFB0",160,1.14f,1.2f,WeaponType.Hitscan,13,8.5f,28,48,AbilityKind.Dash,4.5f,ExKind.Overdrive,false,0,1,0.04f),
                Make("karin","Kakudate Karin","Original","Karin.glb","#B8C4FF",175,1.0f,1.0f,WeaponType.Hitscan,82,0.95f,6,150,AbilityKind.Blink,6f,ExKind.RailStrike,false,0,1,0.003f),
                Make("midori_maid","Midorima Momoi & Midori","Maid","Midori.glb","#FFB3D9",185,1.07f,1.0f,WeaponType.Hitscan,12,8f,36,50,AbilityKind.Heal,8f,ExKind.MassHeal,false,0,1,0.045f),
                Make("momoi_maid","Midorima Momoi","Maid","Momoi.glb","#FF9ECB",185,1.03f,1.05f,WeaponType.Explosive,68,0.85f,4,110,AbilityKind.SuperJump,4f,ExKind.Volley,false,3.4f,1,0.01f,46f),
                Make("yuzu_maid","Saiba Yuzu","Maid","Yuzu.glb","#C8F7FF",170,1.09f,1.1f,WeaponType.Explosive,54,1.2f,5,90,AbilityKind.Dash,5f,ExKind.GrenadeRain,false,3.0f,1,0.02f,38f),
                Make("toki_battle","Toki","Battle","Toki (Battle).glb","#8EFFD2",210,1.04f,1.0f,WeaponType.Beam,95,0.8f,5,160,AbilityKind.Dash,3f,ExKind.MegaBeamBig,false,0.55f),
                Make("iori","Shiromi Iori","Original","Iori.glb","#FFA27E",195,1.02f,1.02f,WeaponType.Hitscan,44,2.6f,10,110,AbilityKind.SlowNova,9f,ExKind.SpearRain,false,0,1,0.008f),
            };
        }

        public static CharacterData ById(string id)
        {
            foreach (var c in Catalog()) if (c.Id == id) return c;
            return Catalog()[0];
        }
    }
}
