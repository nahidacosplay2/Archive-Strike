using UnityEngine;
using ArchiveStrike.Data;
using ArchiveStrike.World;

namespace ArchiveStrike.Core
{
    /// <summary>First-person input, mouse look, viewmodel and ability keys.</summary>
    public class LocalPlayer : MonoBehaviour
    {
        public Combatant Actor;
        public Transform CameraRig;
        public bool ThirdPerson;
        public bool Paused;
        public float Sensitivity = 2.2f;
        private GameObject viewmodel;
        private Vector2 look;

        public void Init(Combatant c)
        {
            Actor = c;
            var cam = Camera.main;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.fieldOfView = 88f;
            cam.nearClipPlane = 0.05f;
            Cursor.lockState = CursorLockMode.Locked;
            Cursor.visible = false;
            BuildViewmodel(cam.transform);
        }

        void BuildViewmodel(Transform cam)
        {
            viewmodel = new GameObject("Viewmodel");
            viewmodel.transform.SetParent(cam, false);
            viewmodel.transform.localPosition = new Vector3(0.34f, -0.28f, 0.56f);
            var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
            body.transform.SetParent(viewmodel.transform, false);
            body.transform.localScale = new Vector3(0.11f, 0.13f, 0.52f);
            Object.Destroy(body.GetComponent<Collider>());
            var mat = new Material(Shader.Find("Standard")) { color = Actor.Skin.Accent };
            body.GetComponent<Renderer>().material = mat;
            var barrel = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            barrel.transform.SetParent(viewmodel.transform, false);
            barrel.transform.localScale = new Vector3(0.05f, 0.44f, 0.05f);
            barrel.transform.localRotation = Quaternion.Euler(90f, 0, 0);
            barrel.transform.localPosition = new Vector3(0, 0.01f, 0.42f);
            Object.Destroy(barrel.GetComponent<Collider>());
            barrel.GetComponent<Renderer>().material = new Material(Shader.Find("Standard")) { color = Color.white };
        }

        void Update()
        {
            var a = Actor;
            if (a == null || a.Match == null) return;

            if (Input.GetKeyDown(KeyCode.Escape))
            {
                Paused = !Paused;
                Cursor.lockState = Paused ? CursorLockMode.None : CursorLockMode.Locked;
                Cursor.visible = Paused;
                a.Match.UI.ShowPause(Paused);
                return;
            }
            if (Paused) return;

            look.x += Input.GetAxisRaw("Mouse X") * Sensitivity;
            look.y -= Input.GetAxisRaw("Mouse Y") * Sensitivity;
            a.Yaw = look.x;
            a.Pitch = Mathf.Clamp(look.y, -85f, 85f);

            var move = new Vector2(Input.GetAxisRaw("Horizontal"), Input.GetAxisRaw("Vertical"));
            bool jump = Input.GetKey(KeyCode.Space);
            bool dash = Input.GetKeyDown(KeyCode.LeftShift) || Input.GetKeyDown(KeyCode.RightShift);
            bool slide = Input.GetKey(KeyCode.LeftControl);
            a.Move(Time.deltaTime, move, jump, dash, slide);
            a.Animate(a.Grounded ? (move.sqrMagnitude > 0.1f ? "move" : "idle") : "move");

            if (Input.GetKey(KeyCode.Mouse0)) a.Match.Combat.FirePrimary(a);
            if (Input.GetKey(KeyCode.Mouse1))
            {
                bool hyper = a.Skin.Flight && a.Skin.Ex.IndexOf("ЛАЗЕР", System.StringComparison.OrdinalIgnoreCase) >= 0;
                if (hyper)
                {
                    if (a.LaserCharge <= 0 && a.CdEx <= 0)
                    {
                        a.LaserCharge = 0.7f;
                        Audio.VoiceManager.Instance.Sfx("laser");
                        a.Match.Voice(a, "Lobby_2_3");
                        a.Match.Toast("✦ ХИПЕР-ЛАЗЕР ЗАРЯЖАЕТСЯ…");
                    }
                    else if (a.LaserCharge > 0)
                    {
                        a.LaserCharge -= Time.deltaTime;
                        if (a.LaserCharge <= 0)
                        {
                            a.LaserActive = true;
                            Audio.VoiceManager.Instance.Sfx("laser");
                            a.Match.Shake(0.55f);
                        }
                    }
                    else if (a.LaserActive) a.Match.Combat.GiantLaser(a, Time.deltaTime);
                }
                else if (a.CdEx <= 0 && Input.GetKeyDown(KeyCode.Mouse1)) a.Match.Combat.FireEx(a);
            }
            else if (Input.GetKeyUp(KeyCode.Mouse1)) { a.LaserActive = false; a.LaserCharge = 0; }

            if (Input.GetKeyDown(KeyCode.Q)) a.Match.Combat.UseAbility(a);
            if (Input.GetKeyDown(KeyCode.E)) a.Match.Combat.FireSecondary(a);
            if (Input.GetKeyDown(KeyCode.R)) { a.Reloading = true; a.ReloadTimer = a.Skin.Reload; Audio.VoiceManager.Instance.Sfx("ui"); }
            if (Input.GetKeyDown(KeyCode.V)) a.Match.Combat.Explosion(a.Eye + a.AimDir * 1.5f, 3.2f, 18f,
                13f * a.Skin.Knockback, a.Skin.Accent, a);
            if (Input.GetKeyDown(KeyCode.T))
            {
                ThirdPerson = !ThirdPerson;
                if (viewmodel != null) viewmodel.SetActive(!ThirdPerson);
                a.Match.Toast(ThirdPerson ? "Вид от 3-го лица: твоя моделька!" : "Вид от первого лица");
            }
            if (Input.GetKeyDown(KeyCode.M))
            {
                var vm = Audio.VoiceManager.Instance;
                vm.Muted = !vm.Muted;
                a.Match.Toast(vm.Muted ? "Звук выключен" : "Звук включён");
            }

            if (a.LaserActive && a.CdEx >= 0.05f) { a.LaserActive = false; a.CdEx = 6f; }

            // Camera
            var cam = Camera.main.transform;
            if (ThirdPerson)
            {
                cam.position = a.Eye - a.ForwardFlat * 3.2f + Vector3.up * 0.55f;
                cam.LookAt(a.Eye + a.AimDir * 4f);
                a.SetVisible(true);
            }
            else
            {
                cam.position = a.Eye;
                cam.rotation = Quaternion.Euler(a.Pitch, a.Yaw, 0f);
                a.SetVisible(false);
                if (viewmodel != null)
                {
                    float bob = Mathf.Sin(Time.time * 10f) * Mathf.Min(0.012f, a.VelocitySpeed * 0.0012f);
                    viewmodel.transform.localPosition = new Vector3(0.34f + bob, -0.28f + bob * 0.6f, 0.56f);
                }
            }
            a.Match.ApplyShake(cam);

            // Send 20 Hz snapshot
            if (Net.WebSocketClient.Instance.IsConnected && Time.frameCount % 3 == 0)
                Net.WebSocketClient.Instance.Send(new NetMessage
                {
                    t = "state",
                    p = new[] { a.Pos.x, a.Pos.y, a.Pos.z },
                    v = new[] { a.Vel.x, a.Vel.y, a.Vel.z },
                    y = a.Yaw, pt = a.Pitch, hp = a.Hp, al = a.Alive,
                });
        }
    }
}
