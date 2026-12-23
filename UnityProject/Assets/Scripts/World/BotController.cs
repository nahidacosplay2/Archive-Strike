using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.World
{
    /// <summary>Adaptive bot AI: bunny-hops, strafes, throws explosive rockets, uses EX.</summary>
    public class BotController : MonoBehaviour
    {
        public Combatant Actor;
        public int Difficulty = 1;
        private float strafeDir = 1f, strafeTimer, jumpTimer, abilityTimer;

        public static BotController Attach(Combatant c, int difficulty)
        {
            var b = c.gameObject.AddComponent<BotController>();
            b.Actor = c; b.Difficulty = difficulty;
            b.abilityTimer = 1f + Random.Range(0, 2f);
            return b;
        }

        void Update()
        {
            var a = Actor;
            if (a == null || !a.Alive || a.Match == null) return;
            float dt = Time.deltaTime;
            strafeTimer -= dt; jumpTimer -= dt; abilityTimer -= dt;
            if (strafeTimer <= 0) { strafeDir = -strafeDir; strafeTimer = 0.8f + Random.Range(0, 1.5f); }

            Combatant target = null;
            float bestDist = 1e9f;
            foreach (var other in a.Match.Combatants)
            {
                if (!other.Alive || other == a || a.Match.IsFriendly(a, other)) continue;
                float d = Vector3.Distance(a.Pos, other.Pos);
                if (d < bestDist) { bestDist = d; target = other; }
            }

            Vector3 goal = target != null ? target.Pos : a.Match.Map.Spawn(a.Match.Map.SpawnFfa, a.Team, true);
            var obj = a.Match.ModeController.ObjectiveForBot(a, target);
            if (obj.HasValue) goal = obj.Value;

            Vector3 to = goal - a.Pos;
            Vector3 flat = new Vector3(to.x, 0, to.z);
            float dist = flat.magnitude;
            if (flat.sqrMagnitude > 0.01f)
            {
                float desiredYaw = Mathf.Atan2(flat.x, flat.z) * Mathf.Rad2Deg;
                float diff = Mathf.DeltaAngle(a.Yaw, desiredYaw);
                a.Yaw += diff * Mathf.Min(1f, dt * (4f + Difficulty * 1.5f));
            }
            if (target != null && bestDist < 55f)
            {
                var aim = (target.Pos + Vector3.up - a.Eye).normalized;
                float err = (3 - Difficulty) * 0.025f + (bestDist > 25f ? 0.02f : 0f);
                aim += new Vector3(Random.Range(-err, err), Random.Range(-err, err), Random.Range(-err, err));
                a.Yaw = Mathf.Atan2(aim.x, aim.z) * Mathf.Rad2Deg;
                a.Pitch = Mathf.Asin(Mathf.Clamp(aim.y, -1f, 1f)) * Mathf.Rad2Deg;
            }

            float forward = dist > 4.5f ? 1f : (dist < 2.2f ? -0.4f : 0f);
            float right = strafeDir * 0.85f;
            bool jump = false;
            if (jumpTimer <= 0 && (forward > 0 || a.Skin.Flight))
            {
                jump = true; jumpTimer = 0.35f + Random.Range(0, 0.5f);
            }
            if (a.Skin.Flight && a.Fuel > 20f && a.Pos.y < 5f) jump = true;

            a.Move(dt, new Vector2(right, forward), jump, false, false);
            a.Animate(a.Grounded ? (forward > 0 ? "move" : "idle") : "move");

            if (target != null && bestDist < 55f && a.FireCooldown <= 0)
                a.Match.Combat.FirePrimary(a);
            if (a.Reloading == false && a.Ammo <= 0)
            { a.Reloading = true; a.ReloadTimer = a.Skin.Reload; }

            if (abilityTimer <= 0 && target != null)
            {
                abilityTimer = 2.2f + Random.Range(0, 2.5f);
                if (a.CdEx <= 0 && bestDist < 24f && Random.value < 0.45f) a.Match.Combat.FireEx(a);
                else if (a.CdSecondary <= 0 && bestDist < 28f && Random.value < 0.55f) a.Match.Combat.FireSecondary(a);
                else if (a.CdAbility <= 0) a.Match.Combat.UseAbility(a);
            }
        }
    }
}
