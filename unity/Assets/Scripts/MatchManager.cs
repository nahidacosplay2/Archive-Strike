using System.Collections;
using System.Collections.Generic;
using UnityEngine;
#if UNITY_NETCODE
using Unity.Netcode;
#endif

namespace ArchiveStrike
{
    public enum MatchMode { TeamDeathmatch, FreeForAll, CaptureTheFlag, Domination, KingOfTheHill, Training }

    /// <summary>
    /// Режимы и счёт + лобби комнат (код, приватность, быстрые матчи).
    /// Онлайн: Unity Netcode for GameObjects (хост авторитетен по ботам/скору —
    /// как в веб-версии, где хост шлёт sync; гости шлют состояния и события урона).
    /// Форматы: 1v1, FFA 2/3/4, 2v2..5v5 — см. web/js/data.js FORMATS.
    /// </summary>
#if UNITY_NETCODE
    public class MatchManager : NetworkBehaviour
#else
    public class MatchManager : MonoBehaviour
#endif
    {
        public static MatchManager Instance { get; private set; }
        public MatchMode Mode = MatchMode.TeamDeathmatch;
        public bool IsFfa => Mode == MatchMode.FreeForAll;
        public Vector3 MapCenter = Vector3.zero;
        public int ScoreLimit = 30;
        public float TimeLimit = 300f;

        public Dictionary<int, int> TeamScores = new Dictionary<int, int>();

        void Awake() => Instance = this;

        public void OnKill(GameObject killer, GameObject victim, bool headshot)
        {
            if (killer == null) return;
            var kh = killer.GetComponent<FighterHealth>();
            if (kh == null) return;
            if (IsFfa)
            {
                // личный счёт — на компоненте игрока (PlayerScore)
            }
            else
            {
                TeamScores[kh.Team] = (TeamScores.TryGetValue(kh.Team, out var s) ? s : 0) + 1;
                if (TeamScores[kh.Team] >= ScoreLimit) EndMatch($"Победа команды {kh.Team}");
            }
            StartCoroutine(Respawn(victim));
        }

        IEnumerator Respawn(GameObject victim)
        {
            yield return new WaitForSeconds(Mode == MatchMode.Training ? 1.2f : 2.6f);
            var f = victim.GetComponent<FighterHealth>();
            if (f == null) yield break;
            f.ResetFighter();
            var spawns = FindObjectsOfType<SpawnPoint>();
            if (spawns.Length > 0)
            {
                var sp = spawns[Random.Range(0, spawns.Length)];
                victim.transform.position = sp.transform.position;
                victim.transform.rotation = sp.transform.rotation;
            }
        }

        public void EndMatch(string result)
        {
            Debug.Log($"[Match] {result}");
            // TODO: показать таблицу результатов (UI), как в веб-версии (#matchEnd)
        }

        /// <summary>Генератор кода закрытой комнаты в стиле KB-4821.</summary>
        public static string GenerateRoomCode() => "KB-" + Random.Range(1000, 9999);

        /// <summary>
        /// Быстрый матч: случайный режим/формат. Карта подбирается по числу игроков
        /// (autoMap в веб-версии): дуэльные малые карты для 1v1, большие для 5v5.
        /// </summary>
        public static MatchMode QuickPlayMode()
        {
            var modes = new[] { MatchMode.TeamDeathmatch, MatchMode.Domination, MatchMode.CaptureTheFlag, MatchMode.KingOfTheHill };
            return modes[Random.Range(0, modes.Length)];
        }
    }

    /// <summary>Точка спауна (ставится билдером карт).</summary>
    public class SpawnPoint : MonoBehaviour { public int Team = -1; }
}
