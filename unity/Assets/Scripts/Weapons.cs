using System.Collections;
using UnityEngine;

namespace ArchiveStrike
{
    /// <summary>
    /// Оружие: hitscan / снаряды / взрывы / лучи. У Arisu (Armed) базовое оружие — огромный
    /// лазерный луч с плечевых пушек, EX — мега-луч на 2.2 сек по всей линии прицела.
    /// </summary>
    public class WeaponController : MonoBehaviour
    {
        public Transform Muzzle;
        public float Ammo;
        public bool Reloading { get; private set; }

        BhopPlayer _player;
        CharacterData C => _player.Char;
        float _nextShot;
        float _reloadEnd;
        LineRenderer _beamLine;
        GameObject _beamCore;

        void Awake()
        {
            _player = GetComponent<BhopPlayer>();
            Ammo = C.Mag;
            // линия луча для Arisu/Toki
            var go = new GameObject("LaserBeam");
            _beamLine = go.AddComponent<LineRenderer>();
            _beamLine.startWidth = 0.55f; _beamLine.endWidth = 0.55f;
            _beamLine.material = new Material(Shader.Find("Unlit/Color")) { color = C.Accent };
            _beamLine.enabled = false;
            go.transform.SetParent(transform, false);
        }

        void Update()
        {
            if (Reloading && Time.time >= _reloadEnd) { Reloading = false; Ammo = C.Mag; }
        }

        public void StartReload()
        {
            if (Reloading || Ammo >= C.Mag) return;
            Reloading = true; _reloadEnd = Time.time + C.ReloadTime;
        }

        public void TryFire()
        {
            if (Reloading || Time.time < _nextShot) return;
            if (Ammo <= 0) { StartReload(); return; }
            _nextShot = Time.time + 1f / C.Rof;
            Ammo--;

            Transform cam = _player.ViewCamera != null ? _player.ViewCamera.transform : transform;
            Vector3 dir = cam.forward;
            Vector3 origin = Muzzle != null ? Muzzle.position : cam.position;

            switch (C.Weapon)
            {
                case WeaponType.Hitscan:
                    for (int i = 0; i < C.Pellets; i++)
                    {
                        var d = dir + Random.insideUnitSphere * C.Spread;
                        if (Physics.Raycast(origin, d, out var hit, C.Range))
                            Hit(hit.collider, hit.point, false);
                    }
                    break;
                case WeaponType.Beam:
                    FireBeam(origin, dir, C.Range, C.Damage, C.Aoe, 0.16f);
                    break;
                case WeaponType.Projectile:
                case WeaponType.Explosive:
                    SpawnProjectile(origin, dir * C.ProjSpeed, C);
                    break;
            }
            if (Ammo <= 0) StartReload();
        }

        public void ThrowGrenade()
        {
            var fake = ScriptableObject.CreateInstance<CharacterData>();
            fake.Weapon = WeaponType.Explosive; fake.Damage = 55f; fake.Aoe = 3.1f; fake.ProjSpeed = 34f;
            Vector3 dir = (_player.ViewCamera != null ? _player.ViewCamera.transform.forward : transform.forward) + Vector3.up * 0.15f;
            SpawnProjectile(Muzzle.position, dir.normalized * 34f, fake);
            Destroy(fake);
        }

        public void UseEx(BhopPlayer owner)
        {
            switch (C.Ex)
            {
                case ExKind.MegaBeam:
                    StartCoroutine(MegaBeamRoutine(2.2f, C.Damage + 220f, 1.15f));
                    break;
                case ExKind.MegaBeamBig:
                    StartCoroutine(MegaBeamRoutine(3f, 190f, 0.6f));
                    break;
                case ExKind.RailStrike:
                    // удар из неба в точку прицела
                    if (Physics.Raycast(transform.position, transform.forward, out var h, 130f))
                        Explode(h.point, 150f, 4.5f);
                    break;
                case ExKind.Volley:
                    for (int i = 0; i < 5; i++)
                        SpawnProjectile(Muzzle.position + Vector3.up * 0.4f, (transform.forward + Random.insideUnitSphere * 0.25f).normalized * 52f, C);
                    break;
                // SpearRain / GrenadeRain / Emp / MassHeal / Overdrive / Drone / Nova —
                // реализуются по аналогии с web/js/game.js (useEX switch).
            }
        }

        IEnumerator MegaBeamRoutine(float duration, float dpsTotal, float radius)
        {
            float until = Time.time + duration;
            Transform cam = _player.ViewCamera != null ? _player.ViewCamera.transform : transform;
            _beamLine.enabled = true;
            while (Time.time < until)
            {
                Vector3 o = Muzzle.position;
                Vector3 d = cam.forward;
                float t = Physics.Raycast(o, d, out var hit, 150f) ? hit.distance : 150f;
                Vector3 end = o + d * t;
                _beamLine.SetPosition(0, o);
                _beamLine.SetPosition(1, end);
                _beamLine.startWidth = radius; _beamLine.endWidth = radius;
                // все враги в цилиндре радиуса radius вдоль луча
                foreach (var target in FindObjectsOfType<FighterHealth>())
                {
                    if (target == null || target.Team == _player.GetComponent<FighterHealth>()?.Team) continue;
                    Vector3 toT = target.transform.position + Vector3.up * 1.1f - o;
                    float along = Vector3.Dot(toT, d);
                    if (along < 0f || along > t) continue;
                    Vector3 perp = toT - d * along;
                    if (perp.magnitude < radius + 0.5f)
                        target.TakeDamage(dpsTotal * 0.28f * Time.deltaTime * 10f, gameObject, false);
                }
                yield return null;
            }
            _beamLine.enabled = false;
        }

        void FireBeam(Vector3 origin, Vector3 dir, float range, float dmg, float aoe, float showTime)
        {
            float t = Physics.Raycast(origin, dir, out var hit, range) ? hit.distance : range;
            _beamLine.SetPosition(0, origin);
            _beamLine.SetPosition(1, origin + dir * t);
            _beamLine.startWidth = Mathf.Max(0.18f, aoe * 0.4f);
            _beamLine.endWidth = _beamLine.startWidth;
            _beamLine.enabled = true;
            CancelInvoke(nameof(HideBeam));
            Invoke(nameof(HideBeam), showTime);
            Debug.Log($"[Beam] {C.Id} dmg={dmg} aoe={aoe} len={t:F1}");
        }
        void HideBeam() { if (_beamLine) _beamLine.enabled = false; }

        void SpawnProjectile(Vector3 pos, Vector3 vel, CharacterData w)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.transform.position = pos;
            go.transform.localScale = Vector3.one * (w.Weapon == WeaponType.Explosive ? 0.44f : 0.28f);
            var rb = go.AddComponent<Rigidbody>();
            rb.velocity = vel;
            if (w.Weapon == WeaponType.Explosive) rb.mass = 0.01f;
            var p = go.AddComponent<Projectile>();
            p.Damage = w.Damage; p.Aoe = w.Aoe; p.Explosive = w.Weapon == WeaponType.Explosive;
            p.Owner = gameObject;
            Destroy(go, 5f);
        }

        void Hit(Collider col, Vector3 point, bool head)
        {
            var hp = col.GetComponentInParent<FighterHealth>();
            if (hp != null && hp.gameObject != gameObject) hp.TakeDamage(C.Damage, gameObject, head);
            // бочки: FighterHealth на бочке или тег Barrel — взрыв в MatchManager/Barrel
        }

        public static void Explode(Vector3 pos, float dmg, float aoe)
        {
            // урон + отброс всем в радиусе (rocket jump!)
            foreach (var f in FindObjectsOfType<FighterHealth>())
            {
                Vector3 c = f.transform.position + Vector3.up;
                float dist = Vector3.Distance(c, pos);
                float R = aoe + 1.1f;
                if (dist > R) continue;
                float fall = 1f - dist / R;
                Vector3 dir = (c - pos).normalized;
                var bp = f.GetComponent<BhopPlayer>();
                if (bp != null) bp.AddImpulse(dir * (6f + 15f * fall) + Vector3.up * 5f * fall);
                f.TakeDamage(dmg * fall * (0.45f + 0.55f * fall), null, false);
            }
        }
    }

    public class Projectile : MonoBehaviour
    {
        public float Damage, Aoe;
        public bool Explosive;
        public GameObject Owner;
        void OnCollisionEnter(Collision col)
        {
            if (Explosive) WeaponController.Explode(transform.position, Damage, Aoe);
            else
            {
                var hp = col.collider.GetComponentInParent<FighterHealth>();
                if (hp != null && hp.gameObject != Owner) hp.TakeDamage(Damage, Owner, false);
            }
            Destroy(gameObject);
        }
    }

    /// <summary>Здоровье бойца (и бочек — с тегом Barrel и большим уроном от взрывов).</summary>
    public class FighterHealth : MonoBehaviour
    {
        public float MaxHp = 200f;
        public int Team;
        public float Hp { get; private set; }
        public bool Alive { get; private set; } = true;
        void Awake() => Hp = MaxHp;
        public void TakeDamage(float dmg, GameObject attacker, bool headshot)
        {
            if (!Alive) return;
            Hp -= dmg * (headshot ? 2f : 1f);
            if (Hp <= 0)
            {
                Alive = false;
                if (MatchManager.Instance != null) MatchManager.Instance.OnKill(attacker, gameObject, headshot);
            }
        }
        public void ResetFighter() { Hp = MaxHp; Alive = true; }
    }
}
