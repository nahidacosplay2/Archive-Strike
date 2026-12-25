// Archive Strike — релейный сервер комнат (Node.js + ws). Деплой: Render/Railway/Fly бесплатно.
// Протокол: hello/rooms/create/join/leave + прозрачный релей state/event/sync внутри комнаты.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, rooms: rooms.size })); }
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Archive Strike relay server. WebSocket endpoint: ws://your-host/');
});
const wss = new WebSocketServer({ server });

const MAXP = { '1v1': 2, 'ffa2': 2, 'ffa3': 3, 'ffa4': 4, '2v2': 4, '3v3': 6, '4v4': 8, '5v5': 10 };
const rooms = new Map(); // code -> {code,cfg,hostId,members:[{id,name,char}], sockets:Map<id,ws>}
let seq = 0;
const newId = () => 'p' + (++seq) + Math.random().toString(36).slice(2, 6);
const genCode = () => 'KB-' + (1000 + ((Math.random() * 9000) | 0));

function roomPublic(r) {
  return {
    code: r.code, name: (r.cfg && r.cfg.name) || 'Комната',
    mode: (r.cfg && r.cfg.mode) || 'tdm', format: (r.cfg && r.cfg.format) || '3v3',
    players: r.members.length, max: MAXP[(r.cfg && r.cfg.format)] || 6,
    priv: !!(r.cfg && r.cfg.private),
    host: (r.members.find(m => m.id === r.hostId) || {}).name || '',
  };
}
function send(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }
function broadcastRooms() { const list = [...rooms.values()].map(roomPublic); for (const c of wss.clients) send(c, { t: 'rooms', rooms: list }); }
function roomFull(r) { return r.members.length >= (MAXP[r.cfg.format] || 6); }
function joinedPayload(r) { return { t: 'joined', room: { code: r.code, cfg: r.cfg, hostId: r.hostId, members: r.members, max: MAXP[r.cfg.format] || 6 } }; }
function leaveRoom(ws) {
  const code = ws._room; if (!code) return;
  const r = rooms.get(code); ws._room = null; if (!r) return;
  r.members = r.members.filter(m => m.id !== ws._uid);
  r.sockets.delete(ws._uid);
  if (ws._uid === r.hostId || !r.members.length) rooms.delete(code);
  broadcastRooms();
}

wss.on('connection', (ws) => {
  ws._uid = newId(); ws._room = null;
  send(ws, { t: 'welcome', id: ws._uid });
  ws.on('message', (data) => {
    let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
    if (m.t === 'rooms') { send(ws, { t: 'rooms', rooms: [...rooms.values()].map(roomPublic) }); return; }
    if (m.t === 'create') {
      leaveRoom(ws);
      let code = ((m.cfg && m.cfg.code) || '').toUpperCase().trim();
      if (!/^KB-\d{4}$/.test(code) || rooms.has(code)) { do { code = genCode(); } while (rooms.has(code)); }
      const cfg = m.cfg || {};
      const r = { code, cfg, hostId: ws._uid, members: [{ id: ws._uid, name: cfg.localName || 'Сэнсэй', char: cfg.localChar || 'arisu_armed' }], sockets: new Map([[ws._uid, ws]]) };
      rooms.set(code, r); ws._room = code;
      send(ws, joinedPayload(r)); broadcastRooms(); return;
    }
    if (m.t === 'join') {
      const code = (m.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) { send(ws, { t: 'error', msg: 'Комната не найдена' }); return; }
      if (roomFull(r)) { send(ws, { t: 'error', msg: 'Комната полна' }); return; }
      leaveRoom(ws);
      const member = { id: ws._uid, name: m.name || 'Игрок', char: m.char || 'shiroko' };
      r.members.push(member); r.sockets.set(ws._uid, ws); ws._room = code;
      send(ws, joinedPayload(r));
      const host = r.sockets.get(r.hostId);
      if (host && host !== ws) send(host, { t: 'event', e: { k: 'member', member } });
      broadcastRooms(); return;
    }
    if (m.t === 'leave') { leaveRoom(ws); send(ws, { t: 'left' }); return; }
    if (m.t === 'state' || m.t === 'event' || m.t === 'sync') {
      const code = ws._room; const r = code && rooms.get(code); if (!r) return;
      const out = { t: m.t, s: m.s, e: m.e };
      for (const [id, sock] of r.sockets) if (sock !== ws) send(sock, out);
      return;
    }
  });
  ws.on('close', () => leaveRoom(ws));
});

server.listen(PORT, '0.0.0.0', () => console.log('Archive Strike relay on :' + PORT));
