// WebSocket multiplayer client — speaks the same JSON protocol as the Unity client.
import * as THREE from 'three';
const LS_KEY = 'archive_strike_server';
const NAME_KEY = 'archive_strike_name';

export class NetClient {
  constructor(game) {
    this.game = game;
    this.ws = null;
    this.id = null;
    this.connected = false;
    this.rooms = [];
    this.serverUrl = localStorage.getItem(LS_KEY) || 'ws://localhost:8787';
    this.playerName = localStorage.getItem(NAME_KEY) || ('Sensei-' + Math.floor(100 + Math.random() * 899));
    this.reconnectTimer = null;
  }

  setServer(url) {
    this.serverUrl = url.trim();
    localStorage.setItem(LS_KEY, this.serverUrl);
    this.disconnect();
    this.connect();
  }
  setName(name) {
    this.playerName = name.trim() || this.playerName;
    localStorage.setItem(NAME_KEY, this.playerName);
    if (this.connected) this.send({ t: 'rename', name: this.playerName });
  }
  get isOnline() { return this.connected && !!this.ws; }

  connect() {
    if (!this.serverUrl) return;
    try {
      const ws = new WebSocket(this.serverUrl);
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        this.send({ t: 'hello', name: this.playerName, version: '1.0.0' });
        this.game.onNetStatus(true);
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch (_) { return; }
        this.onMessage(msg);
      };
      ws.onclose = () => {
        this.connected = false;
        this.game.onNetStatus(false);
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; this.connect(); }, 6000);
        }
      };
      ws.onerror = () => { try { ws.close(); } catch (_) {} };
    } catch (_) {
      this.connected = false;
      this.game.onNetStatus(false);
    }
  }
  disconnect() {
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws) { try { this.ws.close(); } catch (_) {} }
    this.ws = null; this.connected = false;
  }
  send(obj) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj));
  }

  onMessage(msg) {
    const g = this.game;
    switch (msg.t) {
      case 'welcome':
        this.id = msg.id;
        this.rooms = msg.rooms || [];
        g.toast('Подключено к серверу Кивотоса · ID ' + msg.id);
        break;
      case 'rooms':
        this.rooms = msg.rooms || [];
        break;
      case 'room_created':
      case 'room_joined':
        g.startRoomMatch(msg.room, msg.self);
        break;
      case 'room_left':
        g.toast('Вы покинули комнату');
        break;
      case 'match_start':
        g.startRoomMatch(msg.room, msg.self);
        break;
      case 'snapshot':
        g.applySnapshot(msg);
        break;
      case 'boom':
        g.combat.spawnExplosion(new THREE.Vector3(...msg.p), msg.r, msg.c);
        break;
      case 'kill':
        g.addKillFeed(`${msg.killer} ✕ ${msg.victim}`);
        break;
      case 'chat':
        g.toast(msg.text);
        break;
      case 'error':
        g.toast('Ошибка: ' + msg.msg);
        break;
    }
  }

  createRoom(cfg) { this.send({ t: 'create_room', cfg }); }
  joinRoom(code, password) { this.send({ t: 'join_room', code, password }); }
  leaveRoom() { this.send({ t: 'leave_room' }); }
  quickplay(cfg) { this.send({ t: 'quickplay', cfg }); }
  cancelQuickplay() { this.send({ t: 'cancel_quickplay' }); }
  updateRoom(cfg) { this.send({ t: 'update_room', cfg }); }
  startMatch() { this.send({ t: 'start_match' }); }
}
