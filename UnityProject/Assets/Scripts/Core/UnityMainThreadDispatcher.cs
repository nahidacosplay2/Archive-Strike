using System;
using System.Collections.Concurrent;
using UnityEngine;

namespace ArchiveStrike
{
    /// <summary>Queues Actions from async/background tasks onto the Unity main thread.</summary>
    public class UnityMainThreadDispatcher : MonoBehaviour
    {
        private static UnityMainThreadDispatcher instance;
        private static readonly ConcurrentQueue<Action> queue = new ConcurrentQueue<Action>();

        public static void Enqueue(Action action)
        {
            if (action != null) queue.Enqueue(action);
            if (instance == null)
            {
                var go = new GameObject("AS_MainThreadDispatcher");
                instance = go.AddComponent<UnityMainThreadDispatcher>();
                DontDestroyOnLoad(go);
            }
        }

        void Awake()
        {
            instance = this;
            DontDestroyOnLoad(gameObject);
        }
        void Update()
        {
            while (queue.TryDequeue(out var a))
            {
                try { a(); } catch (Exception e) { Debug.LogWarning("AS dispatch: " + e); }
            }
        }
    }
}
