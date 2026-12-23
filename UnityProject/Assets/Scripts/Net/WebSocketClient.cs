using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using ArchiveStrike.Data;

namespace ArchiveStrike.Net
{
    /// <summary>
    /// WebSocket JSON client compatible with server/server.js and web/src/net.js.
    /// Runs the socket on background tasks and dispatches parsed messages on the Unity main thread.
    /// </summary>
    public class WebSocketClient : MonoBehaviour
    {
        public static WebSocketClient Instance { get; private set; }
        public string ServerUrl = "ws://localhost:8787";
        public string PlayerName = "Sensei";
        public string ClientId { get; private set; }
        public bool IsConnected { get; private set; }
        public RoomInfo[] Rooms { get; private set; } = new RoomInfo[0];

        private ClientWebSocket ws;
        private readonly ConcurrentQueue<NetMessage> incoming = new ConcurrentQueue<NetMessage>();
        private readonly ConcurrentQueue<string> outgoing = new ConcurrentQueue<string>();
        private readonly SemaphoreSlim sendLock = new SemaphoreSlim(1, 1);
        private CancellationTokenSource cts;
        private float reconnectAt;

        public event Action<NetMessage> OnMessage;
        public event Action<bool> OnConnectionChanged;

        void Awake()
        {
            Instance = this;
            DontDestroyOnLoad(gameObject);
            ServerUrl = PlayerPrefs.GetString("as_server", "ws://localhost:8787");
            PlayerName = PlayerPrefs.GetString("as_name", "Sensei-" + UnityEngine.Random.Range(100, 999));
        }

        void Start() { Connect(); }

        public void SetServer(string url)
        {
            ServerUrl = string.IsNullOrWhiteSpace(url) ? "ws://localhost:8787" : url.Trim();
            PlayerPrefs.SetString("as_server", ServerUrl);
            Disconnect();
            Connect();
        }
        public void SetName(string name)
        {
            PlayerName = string.IsNullOrWhiteSpace(name) ? PlayerName : name.Trim();
            PlayerPrefs.SetString("as_name", PlayerName);
            Send(new NetMessage { t = "rename", name = PlayerName });
        }

        public void Connect()
        {
            Disconnect();
            cts = new CancellationTokenSource();
            _ = ConnectLoop(cts.Token);
        }

        async Task ConnectLoop(CancellationToken token)
        {
            try
            {
                using (var socket = new ClientWebSocket())
                {
                    ws = socket;
                    await socket.ConnectAsync(new Uri(ServerUrl), token);
                    IsConnected = true;
                    OnConnectionChanged?.Invoke(true);
                    Send(new NetMessage { t = "hello", name = PlayerName, version = "1.0.0" });
                    var buffer = new byte[65536];
                    while (!token.IsCancellationRequested && socket.State == WebSocketState.Open)
                    {
                        var seg = new ArraySegment<byte>(buffer);
                        var res = await socket.ReceiveAsync(seg, token);
                        if (res.MessageType == WebSocketMessageType.Close) break;
                        var text = Encoding.UTF8.GetString(buffer, 0, res.Count);
                        try
                        {
                            var msg = JsonUtility.FromJson<NetMessage>(text);
                            if (msg != null) incoming.Enqueue(msg);
                        }
                        catch (Exception e) { Debug.LogWarning("AS net parse: " + e.Message); }
                    }
                }
            }
            catch (Exception)
            {
                // Offline / server unavailable — game remains fully playable locally with bots.
            }
            finally
            {
                IsConnected = false;
                ws = null;
                OnConnectionChanged?.Invoke(false);
                reconnectAt = Time.realtimeSinceStartup + 6f;
            }
        }

        public void Disconnect()
        {
            if (cts != null) { try { cts.Cancel(); } catch { } cts.Dispose(); cts = null; }
            if (ws != null) { try { ws.Abort(); } catch { } ws = null; }
            IsConnected = false;
        }

        public void Send(NetMessage msg)
        {
            if (!IsConnected) return;
            outgoing.Enqueue(JsonUtility.ToJson(msg));
        }

        void Update()
        {
            while (incoming.TryDequeue(out var msg))
            {
                if (msg.t == "welcome")
                {
                    ClientId = msg.id;
                    if (msg.rooms != null) Rooms = msg.rooms;
                }
                else if (msg.t == "rooms" && msg.rooms != null) Rooms = msg.rooms;
                OnMessage?.Invoke(msg);
            }

            if (outgoing.TryDequeue(out var json) && IsConnected)
                _ = SendLoop(json);

            if (!IsConnected && reconnectAt > 0 && Time.realtimeSinceStartup >= reconnectAt)
            {
                reconnectAt = 0;
                Connect();
            }
        }

        async Task SendLoop(string json)
        {
            var socket = ws;
            if (socket == null || socket.State != WebSocketState.Open) return;
            await sendLock.WaitAsync();
            try
            {
                var bytes = Encoding.UTF8.GetBytes(json);
                await socket.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None);
            }
            catch { }
            finally { sendLock.Release(); }
        }

        void OnDestroy() { Disconnect(); }
    }
}
