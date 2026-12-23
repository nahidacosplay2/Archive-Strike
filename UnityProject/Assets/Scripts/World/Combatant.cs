using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.World
{
    /// <summary>
    /// Shared combatant entity for local player, bots and remote players.
    /// Implements the fast Quake/Ultrakill-style movement: bunny-hop, air-strafe,
    /// dash, flight (Arisu Armored), and radial explosion knockback / rocket jumps.
    /// </summary>
    public class Combatant : MonoBehaviour
    {
        public string Id, Name;
        public SkinEntry Skin;
        public int Team;
        public bool IsLocal, IsBot, Alive = true;
        public float Hp, Shield, MaxHp;
        public int Ammo, Kills, Deaths, Score, Streak;
        public float DamageDone;
        public Vector3 Pos, Vel;
        public float Yaw, Pitch;
        public bool Grounded;
        public float BhopTimer, DashTimer, SpeedBoost, Fuel = 100f;
        public float FireCooldown, CdSecondary, CdAbility, CdEx, ReloadTimer;
        public bool Reloading, LaserActive;
        public float LaserCharge;
        public float RespawnTimer;

        protected MatchController match;
        public MatchController Match { get { return match; } }
        protected GameObject visual;
        public void SetVisible(bool visible) { if (visual != null) visual.SetActive(visible); }
        public void SetScale(float s) { if (visual != null) visual.transform.localScale = Vector3.one * s; }
        protected Animation anim;
        protected string currentClip;
        private Vector3 wish;

        public static Combatant Create(MatchController m, string id, string name, SkinEntry skin, int team, Vector3 spawn, bool local, bool bot)
        {
            var go = new GameObject("Combatant_" + name);
            var c = go.AddComponent<Combatant>();
            c.Init(m, id, name, skin, team, spawn, local, bot);
            return c;
        }

        public void Init(MatchController m, string id, string name, SkinEntry skin, int team, Vector3 spawn, bool local, bool bot)
        {
            match = m; Id = id; Name = name; Skin = skin; Team = team;
            IsLocal = local; IsBot = bot; Pos = spawn;
            MaxHp = skin.Hp; Hp = MaxHp;
            Shield = skin.HasPerk("Щит") ? 35f : 0f;
            Ammo = skin.Mag; Alive = true;
            var loader = ModelLoader.Instance;
            if (loader != null)
            {
                loader.LoadAsync(skin.File).ContinueWith(t =>
                {
                    if (t.IsFaulted || t.Result == null) return;
                    UnityMainThreadDispatcher.Enqueue(() => AttachVisual(t.Result));
                });
            }
        }

        void AttachVisual(GameObject template)
        {
            if (this == null || !Alive) return;
            visual = Instantiate(template, transform);
            visual.transform.localPosition = Vector3.zero;
            visual.transform.localRotation = Quaternion.identity;
            visual.transform.localScale = Vector3.one;
            anim = visual.GetComponentInChildren<Animation>(true);
            if (anim != null && anim.clip != null) PlayClip(anim.clip.name);
        }

        public void PlayClip(string clip)
        {
            if (anim == null || string.IsNullOrEmpty(clip) || currentClip == clip) return;
            anim.Play(clip);
            currentClip = clip;
        }

        public void Animate(string state)
        {
            if (anim == null || ModelLoader.Instance == null) return;
            string clip = null;
            if (state == "ex") clip = ModelLoader.Instance.FindClip(Skin.File, "exs", "ex_cutin", "ex");
            else if (state == "attack") clip = ModelLoader.Instance.FindClip(Skin.File, "normal_attack_ing", "normal_attack", "attack");
            else if (state == "move") clip = ModelLoader.Instance.FindClip(Skin.File, "normal_walk", "normal_run", "walk");
            else clip = ModelLoader.Instance.FindClip(Skin.File, "normal_idle", "formation_idle", "idle");
            if (clip != null) PlayClip(clip);
        }

        public Vector3 Eye { get { return Pos + Vector3.up * GeneratedContent.EyeHeight; } }
        public Vector3 AimDir
        {
            get
            {
                float cp = Mathf.Cos(Pitch * Mathf.Deg2Rad);
                return new Vector3(Mathf.Sin(Yaw * Mathf.Deg2Rad) * cp,
                    Mathf.Sin(Pitch * Mathf.Deg2Rad),
                    Mathf.Cos(Yaw * Mathf.Deg2Rad) * cp).normalized;
            }
        }
        public Vector3 ForwardFlat { get { return new Vector3(Mathf.Sin(Yaw * Mathf.Deg2Rad), 0, Mathf.Cos(Yaw * Mathf.Deg2Rad)); } }
        public Vector3 RightFlat { get { return new Vector3(Mathf.Cos(Yaw * Mathf.Deg2Rad), 0, -Mathf.Sin(Yaw * Mathf.Deg2Rad)); } }

        public void ApplyImpulse(Vector3 impulse)
        {
            Vel += impulse;
            Grounded = false;
            if (impulse.magnitude > 2f) BhopTimer = GeneratedContent.BhopWindow;
        }

        public void TakeDamage(float dmg, Combatant source, string kind)
        {
            if (!Alive || dmg <= 0) return;
            if (source != null) source.DamageDone += dmg;
            if (Shield > 0)
            {
                float absorb = Mathf.Min(Shield, dmg);
                Shield -= absorb;
                dmg -= absorb;
            }
            Hp -= dmg;
            if (IsLocal && match != null) match.OnLocalDamaged();
            if (Hp <= 0) Die(source, kind);
        }

        public void Die(Combatant source, string kind)
        {
            if (!Alive) return;
            Alive = false; Deaths++; Streak = 0;
            RespawnTimer = (match != null && match.ModeDef.id == "blitz") ? 999f : 2.4f;
            if (visual != null) visual.SetActive(false);
            if (match != null)
            {
                match.Combat.Explosion(Pos + Vector3.up * 0.8f, 3.2f, 0f, 0f, Skin.Accent, this, false);
                match.OnKilled(this, source, kind);
            }
        }

        public void Respawn(Vector3 spawn)
        {
            Alive = true; Hp = MaxHp; Ammo = Skin.Mag;
            Shield = Skin.HasPerk("Щит") ? 35f : 0f;
            Vel = Vector3.zero; Pos = spawn; Fuel = 100f;
            Reloading = false; FireCooldown = 0; CdAbility = 0; CdSecondary = 0; CdEx = 0;
            BhopTimer = 0; Streak = 0;
            if (visual != null) visual.SetActive(true);
        }

        /// <summary>Physics step. input: forward, right, jump, dash, slide.</summary>
        public void Move(float dt, Vector2 move, bool jumpHeld, bool dashPressed, bool slideHeld)
        {
            if (!Alive || match == null || match.Map == null) return;
            var map = match.Map;

            float speedCap = Mathf.Min(GeneratedContent.MaxBhopSpeed,
                GeneratedContent.MaxGroundSpeed + BhopTimer * 40f + (SpeedBoost > 0 ? 3.2f : 0f));
            float accel = Grounded ? GeneratedContent.GroundAccel : GeneratedContent.AirAccel;
            float mult = SpeedBoost > 0 ? 1.28f : 1f;
            wish = ForwardFlat * move.y + RightFlat * move.x;
            if (wish.sqrMagnitude > 1f) wish.Normalize();

            if (Grounded && DashTimer <= 0)
            {
                float sp = Mathf.Sqrt(Vel.x * Vel.x + Vel.z * Vel.z);
                if (sp > 0.01f)
                {
                    float drop = Mathf.Max(sp, 2.4f) * GeneratedContent.Friction * dt;
                    float k = Mathf.Max(0f, sp - drop) / sp;
                    Vel.x *= k; Vel.z *= k;
                }
            }
            else
            {
                Vel.x *= (1f - GeneratedContent.AirFriction * dt);
                Vel.z *= (1f - GeneratedContent.AirFriction * dt);
            }

            float current = Vel.x * wish.x + Vel.z * wish.z;
            float add = speedCap * mult - current;
            if (add > 0 && wish.sqrMagnitude > 0.01f)
            {
                float aSpeed = Mathf.Min(accel * dt * mult, add);
                Vel.x += wish.x * aSpeed;
                Vel.z += wish.z * aSpeed;
            }

            if (slideHeld && Grounded && VelocitySpeed > 5f) SpeedBoost = Mathf.Max(SpeedBoost, 0.3f);

            if (jumpHeld && Grounded)
            {
                Vel.y = Skin.Jump;
                Grounded = false;
                BhopTimer = GeneratedContent.BhopWindow;
                Audio.VoiceManager.Instance.Sfx("jump");
            }
            if (dashPressed && CdAbility <= 0.05f)
            {
                var d = wish.sqrMagnitude > 0.1f ? wish.normalized : ForwardFlat;
                ApplyImpulse(d * (GeneratedContent.DashSpeed - VelocitySpeed * 0.3f));
                DashTimer = 0.18f; CdAbility = 1.4f;
                Audio.VoiceManager.Instance.Sfx("dash");
            }

            bool canFly = Skin.Flight || Skin.HasPerk("Полёт");
            if (canFly && jumpHeld && !Grounded && Fuel > 0)
            {
                Vel.y += 26f * dt;
                Fuel = Mathf.Max(0, Fuel - 28f * dt);
                Vel += new Vector3(AimDir.x, 0, AimDir.z) * (6f * dt);
            }
            else if (Grounded) Fuel = Mathf.Min(100f, Fuel + 45f * dt);

            Vel.y -= GeneratedContent.Gravity * (match.ChaosLowGrav ? 0.42f : 1f) * dt;
            Vel.y = Mathf.Max(-42f, Vel.y);

            float radius = GeneratedContent.PlayerRadius;
            float height = GeneratedContent.PlayerHeight;
            Grounded = false;
            MoveAxis(0, Vel.x * dt, radius, height, jumpHeld);
            MoveAxis(1, Vel.y * dt, radius, height, jumpHeld);
            MoveAxis(2, Vel.z * dt, radius, height, jumpHeld);

            foreach (var p in map.JumpPads)
            {
                if (Vector2.Distance(new Vector2(Pos.x, Pos.z), new Vector2(p.Pos.x, p.Pos.z)) < 1.5f &&
                    Mathf.Abs(Pos.y - p.Pos.y) < 0.8f && Vel.y < 4f)
                {
                    Vel.y = p.Power; Grounded = false; BhopTimer = 0.14f;
                    Audio.VoiceManager.Instance.Sfx("jump");
                }
            }
            if (Pos.y < -13f) TakeDamage(9999f, null, "void");

            BhopTimer = Mathf.Max(0, BhopTimer - dt);
            DashTimer = Mathf.Max(0, DashTimer - dt);
            SpeedBoost = Mathf.Max(0, SpeedBoost - dt);
            FireCooldown = Mathf.Max(0, FireCooldown - dt);
            CdSecondary = Mathf.Max(0, CdSecondary - dt);
            CdAbility = Mathf.Max(0, CdAbility - dt);
            CdEx = Mathf.Max(0, CdEx - dt);
            if (Reloading)
            {
                ReloadTimer -= dt;
                if (ReloadTimer <= 0) { Reloading = false; Ammo = Skin.Mag; }
            }
            transform.position = Pos;
            if (visual != null) visual.transform.rotation = Quaternion.Euler(0, Yaw, 0);
        }

        public float VelocitySpeed { get { return Mathf.Sqrt(Vel.x * Vel.x + Vel.z * Vel.z); } }

        void MoveAxis(int axis, float delta, float radius, float height, bool jumpHeld)
        {
            var cols = match.Map.Colliders;
            Vector3 prev = Pos;
            if (axis == 0) Pos.x += delta;
            else if (axis == 1) Pos.y += delta;
            else Pos.z += delta;

            for (int i = 0; i < cols.Count; i++)
            {
                var b = cols[i];
                if (Pos.x + radius <= b.min.x || Pos.x - radius >= b.max.x) continue;
                if (Pos.z + radius <= b.min.z || Pos.z - radius >= b.max.z) continue;
                if (Pos.y + height <= b.min.y || Pos.y >= b.max.y) continue;

                if (axis != 1 && b.max.y - Pos.y <= 0.36f && b.max.y - Pos.y > 0f)
                {
                    Pos.y = b.max.y + 0.001f;
                    Grounded = true;
                    continue;
                }
                if (axis == 1)
                {
                    if (Vel.y <= 0 && prev.y >= b.max.y - 0.12f)
                    {
                        Pos.y = b.max.y;
                        if (!Grounded && BhopTimer > 0 && jumpHeld)
                        {
                            float h = Mathf.Sqrt(Vel.x * Vel.x + Vel.z * Vel.z);
                            if (h > 2f) { float k = Mathf.Min(1.08f, (h + 0.55f) / h); Vel.x *= k; Vel.z *= k; }
                            Vel.y = Skin.Jump; BhopTimer = GeneratedContent.BhopWindow;
                            Audio.VoiceManager.Instance.Sfx("jump");
                        }
                        else { Vel.y = 0; Grounded = true; }
                    }
                    else if (Vel.y > 0 && prev.y + height <= b.min.y + 0.12f)
                    {
                        Pos.y = b.min.y - height - 0.001f; Vel.y = 0;
                    }
                }
                else if (axis == 0)
                {
                    Pos.x = Vel.x > 0 ? b.min.x - radius - 0.001f : b.max.x + radius + 0.001f;
                    Vel.x = 0;
                }
                else
                {
                    Pos.z = Vel.z > 0 ? b.min.z - radius - 0.001f : b.max.z + radius + 0.001f;
                    Vel.z = 0;
                }
            }
        }

        public virtual void Tick(float dt) { }
    }
}
