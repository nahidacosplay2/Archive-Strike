// Archive Strike — бесплатный relay-сервер комнат (WebSocket).
// Деплоится бесплатно на Render / Railway / Fly.io / Glitch (Node 18+).
// Сервер ничего не симулирует: он только связывает хоста комнаты и клиентов по коду.
// Игра живёт на GitHub Pages (статика), а этот сервер можно указать в Настройках игры:
// поле «Свой WS-сервер» = wss://ваш-домен/
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const rooms = new Map(); // code -> {host: ws, members: Map<id, ws>}
let memberSeq = 0;

const httpServer = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, app: 'archive-strike-relay', rooms: rooms.size }));
  } else { res.writeHead(404); res.end('not found'); }
});

const wss = new WebSocketServer({ server: httpServer });
function send(ws, obj){ try{ if(ws.readyState===1) ws.send(JSON.stringify(obj)); }catch(e){} }

wss.on('connection', (ws) => {
  ws._role = null; ws._code = null; ws._id = null;
  ws.on('message', (data) => {
    let msg; try { msg = JSON.parse(data.toString()); } catch(e){ return; }
    if (msg.t === 'host') {
      const code = String(msg.code||'').toUpperCase().slice(0,12);
      if (!code) return send(ws,{t:'error',msg:'Нет кода комнаты'});
      let room = rooms.get(code);
      if (room && room.host && room.host.readyState===1) return send(ws,{t:'error',msg:'Код комнаты уже занят'});
      if (!room){ room={host:null,members:new Map()}; rooms.set(code,room); }
      room.host = ws; ws._role='host'; ws._code=code; ws._id='host';
      send(ws,{t:'hosted',code});
      // оповестить уже подключившихся клиентов (если были)
      for (const id of room.members.keys()) send(ws,{t:'peer',id});
    } else if (msg.t === 'join') {
      const code = String(msg.code||'').toUpperCase().slice(0,12);
      const room = rooms.get(code);
      if (!room || !room.host || room.host.readyState!==1) return send(ws,{t:'error',msg:'Комната не найдена. Хост ещё не создал её?'});
      const id = 'c'+(++memberSeq);
      room.members.set(id, ws); ws._role='member'; ws._code=code; ws._id=id;
      send(room.host,{t:'peer',id});
      send(ws,{t:'joined',code,id});
    } else if (msg.t === 'msg') {
      const room = rooms.get(ws._code); if(!room) return;
      if (ws._role==='host'){
        const target = room.members.get(msg.to);
        if (target) send(target,{t:'msg',from:'host',payload:msg.payload});
      } else if (ws._role==='member'){
        if (room.host) send(room.host,{t:'msg',from:ws._id,payload:msg.payload});
      }
    } else if (msg.t === 'broadcast') {
      const room = rooms.get(ws._code); if(!room || ws._role!=='host') return;
      for (const [id,m] of room.members){ if(id!==msg.exclude) send(m,{t:'msg',from:'host',payload:msg.payload}); }
    }
  });
  ws.on('close', () => {
    const room = rooms.get(ws._code); if(!room) return;
    if (ws._role==='host'){ room.host=null; for(const id of room.members.keys()){/* clients notice by close timers */} if(room.members.size===0) rooms.delete(ws._code); }
    else if (ws._role==='member'){ room.members.delete(ws._id); if(room.host) send(room.host,{t:'peer-left',id:ws._id}); if(!room.host && room.members.size===0) rooms.delete(ws._code); }
  });
});

httpServer.listen(PORT, '0.0.0.0', () => console.log('Archive Strike relay on port', PORT));
