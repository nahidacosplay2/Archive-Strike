using UnityEngine;

namespace ArchiveStrike
{
    /// <summary>
    /// Движение в духе Quake/CS: инерционное ускорение, стрейф-распрыжка (bunny hop),
    /// сохранение скорости в воздухе, реактивный полёт Arisu (Armed), взрывы подбрасывают (rocket jump).
    /// Полный паритет с веб-версией (web/js/game.js :: stepEntity).
    /// </summary>
    [RequireComponent(typeof(CharacterController))]
    [RequireComponent(typeof(WeaponController))]
    public class BhopPlayer : MonoBehaviour
    {
        public CharacterData Char;
        public float Gravity = 24f;
        public float JumpSpeed = 8.8f;
        public float BaseSpeed = 7.4f;
        public float FlyEnergy = 100f;
        public float Energy = 35f;               // шкала EX (0..100)
        public float CooldownAbility;
        public float CooldownGadget;
        public bool IsLocal = true;
        public bool IsBot;

        public Vector3 Velocity { get; private set; }
        public bool Grounded => _cc.isGrounded;
        public bool Flying { get; private set; }

        CharacterController _cc;
        WeaponController _weapon;
        public Camera ViewCamera;
        float _yaw, _pitch;

        void Awake()
        {
            _cc = GetComponent<CharacterController>();
            _weapon = GetComponent<WeaponController>();
            if (Char == null) Char = CharacterData.ById("arisu_armed");
        }

        void Update()
        {
            if (!IsLocal && !IsBot) return;
            if (IsLocal) HandleLocalInput();
            CooldownAbility = Mathf.Max(0f, CooldownAbility - Time.deltaTime);
            CooldownGadget = Mathf.Max(0f, CooldownGadget - Time.deltaTime);
            Energy = Mathf.Clamp(Energy + 2.4f * Time.deltaTime, 0f, 100f);
        }

        void HandleLocalInput()
        {
            _yaw -= Input.GetAxis("Mouse X") * 2.4f;
            _pitch = Mathf.Clamp(_pitch - Input.GetAxis("Mouse Y") * 2.4f, -82f, 82f);
            transform.rotation = Quaternion.Euler(0f, _yaw, 0f);
            if (ViewCamera != null)
            {
                ViewCamera.transform.localRotation = Quaternion.Euler(_pitch, 0f, 0f);
            }
            if (Input.GetKeyDown(KeyCode.Q)) UseAbility();
            if (Input.GetKeyDown(KeyCode.X)) UseEx();
            if (Input.GetKeyDown(KeyCode.E)) UseGadget();
            if (Input.GetKeyDown(KeyCode.R)) _weapon.StartReload();
            if (Input.GetMouseButton(0)) _weapon.TryFire();
        }

        /// <summary>Единый шаг движения (локальный игрок и боты подают сюда wishDir).</summary>
        public void StepMovement(Vector3 wishDir, bool jump, bool fly, bool sprint, float dt)
        {
            float speed = BaseSpeed * Char.SpeedMul * (sprint ? 1.16f : 1f);
            Vector3 wish = wishDir.normalized;

            // Quake accelerate: в воздухе сохраняем и наращиваем скорость стрейфом (распрыжка)
            float accel = (_cc.isGrounded ? 13f : 3.4f) * dt;
            Vector3 hv = new Vector3(Velocity.x, 0f, Velocity.z);
            float proj = Vector3.Dot(hv, wish);
            float add = Mathf.Min(accel * speed, Mathf.Max(0f, speed - proj));
            hv += wish * add;
            Velocity = new Vector3(hv.x, Velocity.y, hv.z);

            if (_cc.isGrounded)
            {
                if (wishDir.sqrMagnitude < 0.01f)
                {
                    float f = Mathf.Max(0f, 1f - 11f * dt);
                    Velocity.x *= f; Velocity.z *= f;
                }
                if (jump) // удержание пробела = автоподпрыжка на приземлении (bunny hop)
                {
                    Velocity.y = JumpSpeed * Char.JumpMul;
                }
            }

            Flying = Char.Flight && fly && FlyEnergy > 0f && !_cc.isGrounded;
            if (Flying)
            {
                FlyEnergy = Mathf.Max(0f, FlyEnergy - 34f * dt);
                Velocity.y = Mathf.Lerp(Velocity.y, 6.5f, Mathf.Min(1f, 10f * dt));
            }
            else
            {
                Velocity.y -= Gravity * dt;
                if (Velocity.y < -38f) Velocity.y = -38f;
                FlyEnergy = Mathf.Clamp(FlyEnergy + (_cc.isGrounded ? 65f : 13f) * dt, 0f, 100f);
            }

            _cc.Move(Velocity * dt);
            if (_cc.isGrounded && Velocity.y <= 0f) Velocity.y = 0f;
        }

        /// <summary>Взрывной импульс (свои же ракеты/бочки подбрасывают — rocket jump).</summary>
        public void AddImpulse(Vector3 impulse) { Velocity += impulse; }

        public void UseAbility()
        {
            if (CooldownAbility > 0f) return;
            CooldownAbility = Char.AbilityCd;
            switch (Char.Ability)
            {
                case AbilityKind.Dash:
                case AbilityKind.Dash2:
                    Velocity += transform.forward * 16f + Vector3.up * 3.2f;
                    break;
                case AbilityKind.SuperJump:
                    Velocity.y = 14.5f * Char.JumpMul;
                    break;
                case AbilityKind.Blink:
                    _cc.enabled = false;
                    transform.position += transform.forward * 11f;
                    _cc.enabled = true;
                    break;
                // Shield / Heal / Turret / PingReveal / SlowNova — см. SpellSystem в веб-версии,
                // в Unity реализуются спавном префабов и баффами на этом компоненте.
            }
        }

        public void UseGadget() // E — граната
        {
            if (CooldownGadget > 0f) return;
            CooldownGadget = 4f;
            _weapon.ThrowGrenade();
        }

        public void UseEx()
        {
            if (Energy < 100f) return;
            Energy = 0f;
            _weapon.UseEx(this);
        }

        /// <summary>Поле прыжкового пада (синяя площадка на картах).</summary>
        void OnControllerColliderHit(ControllerColliderHit hit)
        {
            if (hit.gameObject.CompareTag("JumpPad"))
            {
                Velocity.y = 17.5f;
                Velocity += transform.forward * 4f;
            }
        }
    }
}
