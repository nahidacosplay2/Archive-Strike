using System.Collections.Generic;
using UnityEngine;
using ArchiveStrike.Data;
using ArchiveStrike.World;

namespace ArchiveStrike.Combat
{
    public class Projectile
    {
        public Combatant Owner;
        public Vector3 Pos, Vel;
        public float Damage, Radius, Impulse, Age, Life;
        public bool Homing, Explosive;
        public Color Color;
        public GameObject Go;
    }
    public struct Vfx
    {
        public GameObject Go;
        public float Life, MaxLife, Grow;
    }

    /// <summary>Weapons, giant Arisu laser, projectiles, explosions and radial knockback.</summary>
    public class CombatSystem
    {
        private readonly MatchController match;
        private readonly GameObject fxRoot;
        private readonly List<Projectile> projectiles = new List<Projectile>();
        private readonly List<Vfx> vfx = new List<Vfx>();
        private GameObject beamGo;
        private LineRenderer beam;
        private float beamTimer;

        public CombatSystem(MatchController m)
        {
            match = m;
            fxRoot = new GameObject("CombatFX");
        }

        public void Clear()
        {
            foreach (var p in projectiles) if (p.Go != null) Object.Destroy(p.Go);
            foreach (var v in vfx) if (v.Go != null) Object.Destroy(v.Go);
            projectiles.Clear(); vfx.Clear();
            if (fxRoot != null) Object.Destroy(fxRoot);
        }

        public void Update(float dt)
        {
            // Projectiles
            for (int i = projectiles.Count - 1; i >= 0; i--)
            {
                var p = projectiles[i];
                p.Age += dt;
                if (p.Homing)
                {
                    Combatant best = null; float bd = 30f;
                    foreach (var a in match.Combatants)
                    {
                        if (!a.Alive || a == p.Owner || match.IsFriendly(p.Owner, a)) continue;
                        float d = Vector3.Distance(a.Pos + Vector3.up * 0.9f, p.Pos);
                        if (d < bd) { bd = d; best = a; }
                    }
                    if (best != null)
                    {
                        var dir = (best.Pos + Vector3.up * 0.9f - p.Pos).normalized;
                        p.Vel = (p.Vel + dir * (34f * dt)).normalized * Mathf.Max(24f, p.Vel.magnitude);
                    }
                }
                p.Vel.y -= (p.Homing ? 2.5f : 9f) * dt;
                Vector3 prev = p.Pos;
                p.Pos += p.Vel * dt;
                if (p.Go != null) p.Go.transform.position = p.Pos;
                SpawnLine(prev, p.Pos, p.Color, 0.045f, 0.1f);

                float wall = match.Map.Raycast(prev, (p.Pos - prev).normalized, Vector3.Distance(prev, p.Pos) + 0.25f);
                bool boom = wall < Vector3.Distance(prev, p.Pos) + 0.22f;
                if (!boom)
                    foreach (var a in match.Combatants)
                        if (a.Alive && a != p.Owner && !match.IsFriendly(p.Owner, a) &&
                            Vector3.Distance(a.Pos + Vector3.up * 0.85f, p.Pos) < 0.85f) { boom = true; break; }

                if (boom || p.Age > p.Life || p.Pos.y < -20f)
                {
                    if (p.Explosive && boom) Explosion(p.Pos, p.Radius, p.Damage, p.Impulse, p.Color, p.Owner);
                    if (p.Go != null) Object.Destroy(p.Go);
                    projectiles.RemoveAt(i);
                }
            }
            // VFX lifetime
            for (int i = vfx.Count - 1; i >= 0; i--)
            {
                var v = vfx[i];
                v.Life -= dt;
                if (v.Go != null && v.Grow > 0)
                {
                    float t = Mathf.Clamp01(1f - v.Life / Mathf.Max(0.01f, v.MaxLife));
                    v.Go.transform.localScale = Vector3.one * (1f + t * v.Grow);
                }
                if (v.Life <= 0)
                {
                    if (v.Go != null) Object.Destroy(v.Go);
                    vfx.RemoveAt(i);
                }
            }
            if (beamTimer > 0)
            {
                beamTimer -= dt;
                if (beamTimer <= 0 && beamGo != null) beamGo.SetActive(false);
            }
        }

        public void FirePrimary(Combatant a)
        {
            if (!a.Alive || a.Ammo <= 0 || a.Reloading || a.FireCooldown > 0) return;
            var s = a.Skin;
            bool forced = match.ModeDef.id == "launch";
            a.Ammo--;
            a.FireCooldown = s.Rate;
            a.Animate("attack");
            Audio.VoiceManager.Instance.Sfx(forced ? "shoot" : (s.Fire == "pierce" || s.Fire == "beam" ? "rail" : "shoot"));

            var dir = a.AimDir;
            float dmgMult = match.ModeDef.id == "chaos" ? 1.15f : 1f;

            if (forced || s.Fire == "projectile" || s.Fire == "homing")
            {
                var d = Spread(dir, forced ? 0.01f : s.Spread);
                SpawnProjectile(a, a.Eye + d * 0.7f, d * (forced ? 32f : Mathf.Max(18f, s.ProjectileSpeed)),
                    (forced ? 48f : s.Damage) * dmgMult, forced ? 6.5f : 3f, forced ? 15f : 9f,
                    s.Fire == "homing", true, s.Accent);
            }
            else if (s.Fire == "beam")
            {
                Hitscan(a, dir, s.Damage * dmgMult, s.Spread, false, 1.1f);
                Beam(a.Eye + dir * 0.6f, a.Eye + dir * 45f, s.Accent, 0.06f, 0.09f);
            }
            else if (s.Fire == "pierce")
            {
                Hitscan(a, dir, s.Damage * dmgMult, s.Spread, true, 1.35f);
                Beam(a.Eye + dir * 0.6f, a.Eye + dir * 60f, s.Accent, 0.13f, 0.2f);
                a.ApplyImpulse(-dir * 3.2f); // railgun recoil jump
            }
            else
            {
                for (int i = 0; i < s.Pellets; i++) Hitscan(a, dir, s.Damage * dmgMult, s.Spread, false, s.Knockback);
                if (s.Pellets >= 6) a.ApplyImpulse(-dir * 2f);
            }
            if (a.IsLocal)
                Net.WebSocketClient.Instance.Send(new NetMessage { t = "fire", d = new[] { dir.x, dir.y, dir.z }, a = a.Ammo });
        }

        static Vector3 Spread(Vector3 dir, float spread)
        {
            if (spread <= 0) return dir;
            return (dir + new Vector3(Random.Range(-spread, spread), Random.Range(-spread, spread), Random.Range(-spread, spread))).normalized;
        }

        public void Hitscan(Combatant actor, Vector3 dir, float damage, float spread, bool pierce, float knockback)
        {
            var origin = actor.Eye;
            var d = Spread(dir, spread);
            float wallDist = match.Map.Raycast(origin, d, 120f);
            var hits = new List<KeyValuePair<Combatant, float>>();
            foreach (var target in match.Combatants)
            {
                if (target == actor || !target.Alive || match.IsFriendly(actor, target)) continue;
                float t = RayActor(origin, d, target, wallDist);
                if (t > 0) hits.Add(new KeyValuePair<Combatant, float>(target, t));
            }
            hits.Sort((x, y) => x.Value.CompareTo(y.Value));
            int limit = pierce ? hits.Count : Mathf.Min(1, hits.Count);
            for (int i = 0; i < limit; i++)
            {
                var h = hits[i];
                h.Key.TakeDamage(damage * (pierce ? (1f - i * 0.1f) : 1f), actor, "shot");
                h.Key.ApplyImpulse(d * (2.4f * knockback * actor.Skin.Knockback));
                Burst(origin + d * h.Value, actor.Skin.Accent, 0.55f);
                if (actor.IsLocal) match.OnHitMarker();
            }
            SpawnLine(origin + d * 0.5f, origin + d * wallDist, actor.Skin.Accent, pierce ? 0.06f : 0.025f, 0.08f);
        }

        public static float RayActor(Vector3 origin, Vector3 dir, Combatant a, float maxDist, float radius = 0.55f)
        {
            Vector3 center = a.Pos + Vector3.up * 0.9f;
            Vector3 oc = origin - center;
            float b = 2f * Vector3.Dot(oc, dir);
            float c = Vector3.Dot(oc, oc) - radius * radius;
            float disc = b * b - 4f * c;
            if (disc < 0) return -1;
            float t = (-b - Mathf.Sqrt(disc)) * 0.5f;
            if (t < 0 || t > maxDist) return -1;
            float y = origin.y + dir.y * t;
            if (y < a.Pos.y - 0.1f || y > a.Pos.y + 1.8f) return -1;
            return t;
        }

        public void FireSecondary(Combatant a)
        {
            if (!a.Alive || a.CdSecondary > 0) return;
            a.CdSecondary = a.Skin.Knockback > 1.3f ? 3.2f : 4.5f;
            var dir = a.AimDir;
            SpawnProjectile(a, a.Eye + dir * 0.8f, dir * 22f + Vector3.up * 3f, 42f, 6f,
                14f * a.Skin.Knockback, false, true, a.Skin.Accent);
            Audio.VoiceManager.Instance.Sfx("shoot");
            Net.WebSocketClient.Instance.Send(new NetMessage { t = "secondary", id = a.Id });
        }

        public void UseAbility(Combatant a)
        {
            if (!a.Alive || a.CdAbility > 0) return;
            a.CdAbility = 3.2f;
            var flat = a.ForwardFlat;
            if (a.Skin.Flight)
            {
                a.Vel.y = Mathf.Max(a.Vel.y, 10.5f);
                a.ApplyImpulse(flat * 11f);
                a.Fuel = Mathf.Min(100f, a.Fuel + 45f);
                Burst(a.Pos + Vector3.up * 0.4f, new Color(0.49f, 0.89f, 1f), 1.4f);
            }
            else if (a.Skin.HasPerk("Лечен") || a.Skin.HasPerk("Ремонт") || a.Skin.HasPerk("Аур"))
            {
                a.Hp = Mathf.Min(a.MaxHp, a.Hp + 32f);
                a.Shield = Mathf.Min(60f, a.Shield + 25f);
                Burst(a.Pos + Vector3.up * 0.8f, new Color(0.54f, 1f, 0.82f), 1.6f);
            }
            else if (a.Skin.HasPerk("Телепорт"))
            {
                a.Pos += flat * 8f;
                Explosion(a.Pos, 3f, 12f, 7f, a.Skin.Accent, a);
            }
            else
            {
                a.ApplyImpulse(flat * 16f);
                a.Vel.y = Mathf.Max(a.Vel.y, 2.2f);
                Burst(a.Pos + Vector3.up * 0.5f, a.Skin.Accent, 1.1f);
            }
            Audio.VoiceManager.Instance.Sfx("dash");
            Net.WebSocketClient.Instance.Send(new NetMessage { t = "ability", id = a.Id });
        }

        public void FireEx(Combatant a)
        {
            if (!a.Alive || a.CdEx > 0) return;
            a.CdEx = 8.5f;
            a.Animate("ex");
            Audio.VoiceManager.Instance.Sfx("objective");
            var s = a.Skin;
            bool hyper = s.Ex.IndexOf("ЛАЗЕР", System.StringComparison.OrdinalIgnoreCase) >= 0;
            if (hyper)
            {
                // Hold-RMB giant laser — handled continuously in LocalPlayer & MatchController tick
                a.LaserCharge = 0.7f;
                Audio.VoiceManager.Instance.Sfx("laser");
                return;
            }
            if (s.Ex.IndexOf("Чайный") >= 0 || s.Ex.IndexOf("перерыв") >= 0 || s.Ex.IndexOf("Овации") >= 0)
            {
                a.Hp = Mathf.Min(a.MaxHp, a.Hp + 45f);
                a.SpeedBoost = 5f;
                Explosion(a.Pos + Vector3.up * 0.8f, 6f, 22f, 13f * s.Knockback, s.Accent, a);
            }
            else if (s.Ex.IndexOf("залп") >= 0 || s.Ex.IndexOf("Рой") >= 0 || s.Ex.IndexOf("дождь") >= 0)
            {
                var dir = a.AimDir;
                for (int i = 0; i < 6; i++)
                {
                    var d = Spread(dir, 0.3f);
                    SpawnProjectile(a, a.Eye + d * 0.7f, d * 30f, 34f, 4.5f, 11f * s.Knockback, true, true, s.Accent);
                }
                a.ApplyImpulse(-dir * 7f);
            }
            else if (s.Ex.IndexOf("Сквозной") >= 0 || s.Ex.IndexOf("Пробой") >= 0)
            {
                var dir = a.AimDir;
                Beam(a.Eye, a.Eye + dir * 100f, s.Accent, 0.55f, 0.55f);
                Hitscan(a, dir, 130f, 0f, true, 2.2f);
                a.ApplyImpulse(-dir * 6f);
            }
            else Explosion(a.Pos + Vector3.up * 0.5f, 8.5f, 65f, 17f * s.Knockback, s.Accent, a);
            Net.WebSocketClient.Instance.Send(new NetMessage { t = "ex", id = a.Id });
        }

        /// <summary>Arisu [Armored] continuous giant piercing laser beam.</summary>
        public void GiantLaser(Combatant a, float dt)
        {
            var dir = a.AimDir;
            var origin = a.Eye + dir * 0.8f;
            float wall = match.Map.Raycast(origin, dir, 110f);
            Beam(origin, origin + dir * wall, new Color(0.37f, 0.88f, 1f), 1.05f, 0.07f);
            Beam(origin, origin + dir * wall, Color.white, 0.42f, 0.07f);
            foreach (var target in match.Combatants)
            {
                if (!target.Alive || target == a || match.IsFriendly(a, target)) continue;
                float t = RayActor(origin, dir, target, wall, 1.15f);
                if (t > 0)
                {
                    target.TakeDamage(165f * dt, a, "laser");
                    target.ApplyImpulse(dir * (19f * dt * 6f) + Vector3.up * (2f * dt * 6f));
                    if (a.IsLocal) match.OnHitMarker();
                }
            }
            a.ApplyImpulse(-dir * (2.8f * dt));
            a.CdEx = Mathf.Max(a.CdEx, 0.05f);
            if (a.IsLocal && Random.value < 0.25f)
                Net.WebSocketClient.Instance.Send(new NetMessage { t = "laser", d = new[] { dir.x, dir.y, dir.z } });
        }

        public void Explosion(Vector3 pos, float radius, float damage, float impulse, Color color, Combatant owner, bool net = true)
        {
            Audio.VoiceManager.Instance.Sfx("boom");
            match.Shake(Mathf.Min(1f, radius / 9f));
            Burst(pos, color, radius * 1.35f);
            // Chain barrels
            foreach (var b in match.Map.Barrels)
            {
                if (b.Alive && Vector3.Distance(b.Pos, pos) < radius * 1.15f)
                {
                    match.Map.Barrels[match.Map.Barrels.IndexOf(b)] = new BarrelState { Go = b.Go, Pos = b.Pos, Alive = false };
                    if (b.Go != null) b.Go.SetActive(false);
                    Explosion(b.Pos, 7.2f, 55f, 16f, new Color(1f, 0.42f, 0.29f), owner, false);
                }
            }
            foreach (var a in match.Combatants)
            {
                if (!a.Alive) continue;
                Vector3 delta = (a.Pos + Vector3.up * 0.85f) - pos;
                float dist = Mathf.Max(0.25f, delta.magnitude);
                if (dist > radius) continue;
                float f = 1f - dist / radius;
                var dir = delta.normalized;
                if (dir.sqrMagnitude < 0.01f) dir = Vector3.up;
                float kb = impulse * f * (match.ChaosKnockback ? 2f : 1f) * (owner != null ? owner.Skin.Knockback : 1f);
                a.ApplyImpulse(dir * kb + Vector3.up * (2.4f * f));
                if (a != owner || dist > 1.2f)
                    a.TakeDamage(damage * f * (match.ModeDef.id == "chaos" ? 1.2f : 1f), owner, "explosion");
            }
            if (net && Net.WebSocketClient.Instance.IsConnected)
                Net.WebSocketClient.Instance.Send(new NetMessage { t = "boom", p = new[] { pos.x, pos.y, pos.z }, r = radius, c = "#" + ColorUtility.ToHtmlStringRGB(color) });
        }

        void SpawnProjectile(Combatant owner, Vector3 pos, Vector3 vel, float damage, float radius, float impulse,
            bool homing, bool explosive, Color color)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.transform.SetParent(fxRoot.transform, false);
            go.transform.localScale = Vector3.one * 0.42f;
            go.transform.position = pos;
            Object.Destroy(go.GetComponent<Collider>());
            var mat = new Material(Shader.Find("Unlit/Color")) { color = color };
            go.GetComponent<Renderer>().material = mat;
            projectiles.Add(new Projectile
            {
                Owner = owner, Pos = pos, Vel = vel, Damage = damage, Radius = radius,
                Impulse = impulse, Homing = homing, Explosive = explosive, Color = color,
                Life = 3f, Go = go,
            });
        }

        void SpawnLine(Vector3 a, Vector3 b, Color color, float width, float life)
        {
            var go = new GameObject("Line");
            go.transform.SetParent(fxRoot.transform, false);
            var lr = go.AddComponent<LineRenderer>();
            lr.material = new Material(Shader.Find("Sprites/Default")) { color = color };
            lr.startWidth = width; lr.endWidth = width * 0.4f;
            lr.positionCount = 2;
            lr.SetPosition(0, a); lr.SetPosition(1, b);
            vfx.Add(new Vfx { Go = go, Life = life, MaxLife = life });
        }

        public void Beam(Vector3 a, Vector3 b, Color color, float width, float life)
        {
            SpawnLine(a, b, color, width, life);
            SpawnLine(a, b, Color.white, width * 0.35f, life);
        }

        void Burst(Vector3 pos, Color color, float size)
        {
            var go = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            go.transform.SetParent(fxRoot.transform, false);
            go.transform.position = pos;
            go.transform.localScale = Vector3.one * 0.4f;
            Object.Destroy(go.GetComponent<Collider>());
            var mat = new Material(Shader.Find("Sprites/Default")) { color = new Color(color.r, color.g, color.b, 0.8f) };
            go.GetComponent<Renderer>().material = mat;
            vfx.Add(new Vfx { Go = go, Life = 0.34f, MaxLife = 0.34f, Grow = size });
        }
    }
}
