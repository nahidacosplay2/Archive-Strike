using UnityEngine;
using UnityEngine.AI;

namespace ArchiveStrike
{
    /// <summary>
    /// Бот: NavMesh-путь к цели/точке/флагу, стрейф в бою, банни-хоп на скорости,
    /// использование способностей и EX. Зеркало web-версии (botThink).
    /// </summary>
    [RequireComponent(typeof(NavMeshAgent))]
    [RequireComponent(typeof(BhopPlayer))]
    public class BotAI : MonoBehaviour
    {
        public int Difficulty = 1; // 0 прогулка, 1 стандарт, 2 без пощады
        public float ReactionTime = 0.38f;

        NavMeshAgent _agent;
        BhopPlayer _player;
        WeaponController _weapon;
        FighterHealth _health;
        float _repath, _strafeT, _seenFor;
        int _strafe = 1;
        Transform _target;

        void Awake()
        {
            _agent = GetComponent<NavMeshAgent>();
            _agent.updateRotation = false;
            _player = GetComponent<BhopPlayer>();
            _weapon = GetComponent<WeaponController>();
            _health = GetComponent<FighterHealth>();
        }

        void Update()
        {
            if (!_health.Alive) return;
            _repath -= Time.deltaTime;
            _strafeT -= Time.deltaTime;
            if (_strafeT <= 0f) { _strafeT = Random.Range(0.7f, 1.8f); _strafe = Random.value < 0.5f ? -1 : 1; }

            _target = FindVisibleEnemy();
            Vector3 goal = _target != null ? _target.position : PatrolPoint();

            if (_repath <= 0f)
            {
                _repath = Random.Range(1.1f, 1.9f);
                _agent.SetDestination(goal);
            }

            // направление из NavMesh-пути -> wishDir для BhopPlayer (общий шаг движения)
            Vector3 toNext = _agent.steeringTarget - transform.position;
            toNext.y = 0f;
            Vector3 wish = toNext.sqrMagnitude > 0.01f ? toNext.normalized : Vector3.zero;
            bool jump = _player.Grounded && Random.value < Time.deltaTime * 2.2f && _agent.velocity.magnitude > 5.5f;
            bool fly = _player.Char.Flight && _target != null && _target.position.y > transform.position.y + 3f;
            _player.StepMovement(wish, jump, fly, _target == null, Time.deltaTime);

            if (_target != null)
            {
                // поворот корпусом к врагу
                Vector3 toT = _target.position - transform.position;
                float yaw = Mathf.Atan2(toT.x, toT.z) * Mathf.Rad2Deg;
                transform.rotation = Quaternion.Euler(0f, yaw, 0f);
                _seenFor += Time.deltaTime;
                float d = toT.magnitude;
                if (_seenFor > ReactionTime && d < _weapon.C.Range)
                {
                    if (_weapon.C.Weapon == WeaponType.Explosive && d < 7f) { /* не стрелять в упор из ракетницы */ }
                    else _weapon.TryFire();
                }
                if (_player.Energy >= 100f && Random.value < Time.deltaTime * 0.6f) _player.UseEx();
            }
            else _seenFor = 0f;
        }

        Transform FindVisibleEnemy()
        {
            Transform best = null; float bd = 46f;
            foreach (var f in FindObjectsOfType<FighterHealth>())
            {
                if (f == _health || !f.Alive) continue;
                if (MatchManager.Instance != null && !MatchManager.Instance.IsFfa && f.Team == _health.Team) continue;
                float d = Vector3.Distance(transform.position, f.transform.position);
                if (d >= bd) continue;
                Vector3 eye = transform.position + Vector3.up * 1.5f;
                if (Physics.Linecast(eye, f.transform.position + Vector3.up * 1.1f, out _)) continue;
                best = f.transform; bd = d;
            }
            return best;
        }

        Vector3 _patrol;
        Vector3 PatrolPoint()
        {
            if (_patrol == Vector3.zero || Vector3.Distance(transform.position, _patrol) < 3f)
            {
                var center = MatchManager.Instance != null ? MatchManager.Instance.MapCenter : transform.position;
                _patrol = center + new Vector3(Random.Range(-20f, 20f), 0f, Random.Range(-20f, 20f));
            }
            return _patrol;
        }
    }
}
