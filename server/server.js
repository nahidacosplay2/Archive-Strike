/**
 * ARCHIVE STRIKE — free WebSocket room/match relay server.
 * Deploy on Render (render.yaml) or Fly.io (fly.toml) free tier; also runs locally.
 * Protocol is shared with UnityProject/Assets/Scripts/Net/WebSocketClient.cs
 * and web/src/net.js. See shared/protocol.md.
 */
const http = require('http');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 8787);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
const clients = new Map(); // ws -> {id, name, room, skin, state}
const quickQueue = [];
let nextId = 1;

const randCode = () => Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
function uniqueCode() {
  let c; do { c = randCode(); } while (rooms.has(c));
  return c;
}
function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}
function broadcast(obj, except = null) {
  const s = JSON.stringify(obj);
  for (const ws of clients.keys()) if (ws !== except && ws.readyState === WebSocket.OPEN) ws.send(s);
}
function roomInfo(r) {
  return {
    code: r.code, private: !!r.cfg.private, hasPassword: !!r.cfg.password,
    cfg: r.cfg, status: r.status, max: r.max,
    players: [...r.players].map(p => ({ id: p.id, name: p.name, skin: p.skin, team: p.team })),
  };
}
function roomList() {
  return [...rooms.values()].filter(r => !r.cfg.private && r.status === 'lobby').map(roomInfo);
}
function leaveRoom(ws) {
  const c = clients.get(ws);
  if (!c || !c.room) return;
  const r = rooms.get(c.room);
  c.room = null;
  if (!r) return;
  r.players = r.players.filter(p => p.ws !== ws);
  if (r.host === c.id) {
    const next = r.players[0];
    if (next) r.host = next.id;
    else { rooms.delete(r.code); broadcast({ t: 'rooms', rooms: roomList() }); return; }
  }
  for (const p of r.players) send(p.ws, { t: 'room_update', room: roomInfo(r) });
  send(ws, { t: 'room_left' });
  broadcast({ t: 'rooms', rooms: roomList() });
}

const server = http.createServer((req, res) => {
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, game: 'ARCHIVE STRIKE', rooms: rooms.size, players: clients.size }));
  } else {
    res.writeHead(404); res.end();
  }
});
const wss = new WebSocketServer({ server, maxPayload: 256 * 1024 });

wss.on('connection', ws => {
  const id = 'p' + (nextId++);
  clients.set(ws, { id, name: 'Sensei-' + Math.floor(100 + Math.random() * 899), room: null, skin: '012', state: null, lastSeen: Date.now() });
  send(ws, { t: 'welcome', id, rooms: roomList(), stats: { models: 289 } });
  broadcast({ t: 'rooms', rooms: roomList() }, ws);

  ws.on('pong', () => { const c = clients.get(ws); if (c) c.lastSeen = Date.now(); });
  ws.on('close', () => {
    leaveRoom(ws);
    const qi = quickQueue.indexOf(ws);
    if (qi >= 0) quickQueue.splice(qi, 1);
    clients.delete(ws);
    broadcast({ t: 'rooms', rooms: roomList() });
  });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch (_) { return; }
    const c = clients.get(ws);
    if (!c) return;
    c.lastSeen = Date.now();

    switch (m.t) {
      case 'hello': {
        if (m.name) c.name = String(m.name).slice(0, 24);
        if (m.skin) c.skin = String(m.skin);
        send(ws, { t: 'welcome', id: c.id, rooms: roomList() });
        break;
      }
      case 'rename':
        c.name = String(m.name || c.name).slice(0, 24);
        if (c.room) {
          const r = rooms.get(c.room);
          const p = r && r.players.find(x => x.ws === ws);
          if (p) p.name = c.name;
          for (const x of r.players) send(x.ws, { t: 'room_update', room: roomInfo(r) });
        }
        break;
      case 'create_room': {
        leaveRoom(ws);
        const cfg = m.cfg || {};
        const code = uniqueCode();
        const format = String(cfg.format || '2v2');
        const perTeam = Number((format.match(/^(\d+)v/) || [])[1] || 0);
        const max = perTeam > 0 ? perTeam * 2 : 10;
        const r = {
          code, host: c.id, cfg: { ...cfg, private: !!cfg.private, password: cfg.password || '' },
          status: 'lobby', max, created: Date.now(), players: [],
        };
        rooms.set(code, r);
        c.room = code;
        r.players.push({ ws, id: c.id, name: c.name, skin: cfg.skin || c.skin, team: 0 });
        send(ws, { t: 'room_created', room: roomInfo(r), self: { id: c.id } });
        broadcast({ t: 'rooms', rooms: roomList() });
        break;
      }
      case 'join_room': {
        const code = String(m.code || '').trim().toUpperCase();
        const r = rooms.get(code);
        if (!r) { send(ws, { t: 'error', msg: 'Комната не найдена' }); return; }
        if (r.cfg.password && r.cfg.password !== (m.password || '')) {
          send(ws, { t: 'error', msg: 'Неверный пароль' }); return;
        }
        if (r.status !== 'lobby') { send(ws, { t: 'error', msg: 'Матч уже идёт' }); return; }
        if (r.players.length >= r.max) { send(ws, { t: 'error', msg: 'Комната заполнена' }); return; }
        leaveRoom(ws);
        c.room = code;
        const team = assignTeam(r);
        r.players.push({ ws, id: c.id, name: c.name, skin: c.skin, team });
        send(ws, { t: 'room_joined', room: roomInfo(r), self: { id: c.id } });
        for (const p of r.players) send(p.ws, { t: 'room_update', room: roomInfo(r) });
        broadcast({ t: 'rooms', rooms: roomList() });
        break;
      }
      case 'update_room': {
        const r = c.room && rooms.get(c.room);
        if (!r || r.host !== c.id) return;
        r.cfg = { ...r.cfg, ...(m.cfg || {}) };
        for (const p of r.players) send(p.ws, { t: 'room_update', room: roomInfo(r) });
        broadcast({ t: 'rooms', rooms: roomList() });
        break;
      }
      case 'start_match': {
        const r = c.room && rooms.get(c.room);
        if (!r || r.host !== c.id) return;
        r.status = 'playing';
        for (const p of r.players) send(p.ws, { t: 'match_start', room: roomInfo(r), self: { id: p.id, skin: p.skin } });
        broadcast({ t: 'rooms', rooms: roomList() });
        break;
      }
      case 'leave_room': leaveRoom(ws); break;
      case 'quickplay': {
        leaveRoom(ws);
        c.quickCfg = m.cfg || {};
        quickQueue.push(ws);
        send(ws, { t: 'chat', text: 'Поиск матча… подбираем игроков или заполняем ботами' });
        if (quickQueue.length >= 2) {
          const a = quickQueue.shift(), b = quickQueue.shift();
          const ca = clients.get(a), cb = clients.get(b);
          if (!ca || !cb) return;
          const cfg = { ...(ca.quickCfg || {}), ...(cb.quickCfg || {}) };
          cfg.private = false;
          const code = uniqueCode();
          const r = { code, host: ca.id, cfg, status: 'playing', max: 10, created: Date.now(), players: [] };
          rooms.set(code, r);
          ca.room = code; cb.room = code;
          r.players.push({ ws: a, id: ca.id, name: ca.name, skin: cfg.skin || ca.skin, team: 0 });
          r.players.push({ ws: b, id: cb.id, name: cb.name, skin: cfg.skin || cb.skin, team: 1 });
          for (const p of r.players) send(p.ws, { t: 'match_start', room: roomInfo(r), self: { id: p.id } });
          broadcast({ t: 'rooms', rooms: roomList() });
        } else {
          // solo quickplay -> create room with bots (client adds bots locally if needed)
          const cfg = { ...(c.quickCfg || {}), private: false };
          const code = uniqueCode();
          const r = { code, host: c.id, cfg, status: 'playing', max: 10, created: Date.now(), players: [] };
          rooms.set(code, r);
          c.room = code;
          r.players.push({ ws, id: c.id, name: c.name, skin: cfg.skin || c.skin, team: 0 });
          send(ws, { t: 'match_start', room: roomInfo(r), self: { id: c.id } });
          broadcast({ t: 'rooms', rooms: roomList() });
        }
        break;
      }
      case 'cancel_quickplay': {
        const qi = quickQueue.indexOf(ws);
        if (qi >= 0) quickQueue.splice(qi, 1);
        break;
      }
      case 'state': {
        c.state = m;
        const r = c.room && rooms.get(c.room);
        if (!r) return;
        // Relay snapshot to other room members
        const snap = {
          t: 'snapshot',
          players: [...r.players].filter(p => p.ws !== ws && clients.get(p.ws)?.state)
            .map(p => ({ id: p.id, name: p.name, skin: p.skin, team: p.team, ...clients.get(p.ws).state })),
        };
        send(ws, snap);
        for (const p of r.players) {
          if (p.ws === ws) continue;
          send(p.ws, {
            t: 'snapshot',
            players: [{ id: c.id, name: c.name, skin: c.skin, team: c.room ? (r.players.find(x => x.id === c.id)?.team || 0) : 0, ...m }],
          });
        }
        break;
      }
      case 'fire': case 'ability': case 'secondary': case 'ex': case 'laser': {
        const r = c.room && rooms.get(c.room);
        if (!r) return;
        for (const p of r.players) if (p.ws !== ws) send(p.ws, { ...m, id: c.id });
        break;
      }
      case 'boom': {
        const r = c.room && rooms.get(c.room);
        if (!r) return;
        for (const p of r.players) if (p.ws !== ws) send(p.ws, m);
        break;
      }
      case 'kill': {
        const r = c.room && rooms.get(c.room);
        if (!r) return;
        for (const p of r.players) send(p.ws, m);
        break;
      }
      case 'chat': {
        const text = String(m.text || '').slice(0, 180);
        broadcast({ t: 'chat', text: `${c.name}: ${text}` });
        break;
      }
    }
  });
});

// Assign balanced teams based on format
function assignTeam(r) {
  const fmt = String(r.cfg.format || '2v2');
  const per = Number((fmt.match(/^(\d+)v/) || [])[1] || 0);
  if (per === 0) return r.players.length; // FFA
  if (fmt.startsWith('1v1v1')) return r.players.length % (per === 1 ? (fmt.split('v').length) : 2);
  const counts = {};
  for (const p of r.players) counts[p.team] = (counts[p.team] || 0) + 1;
  return counts[0] <= counts[1] ? 0 : 1;
}

// Keepalive ping
setInterval(() => {
  for (const ws of clients.keys()) {
    if (Date.now() - (clients.get(ws)?.lastSeen || 0) > 45000) { ws.terminate(); continue; }
    if (ws.readyState === WebSocket.OPEN) ws.ping();
  }
}, 20000);

server.listen(PORT, '0.0.0.0', () => console.log(`ARCHIVE STRIKE relay listening on 0.0.0.0:${PORT}`));
