// Транспорт комнат: PeerJS (WebRTC, работает с любого статического хостинга, напр. GitHub Pages)
// или WebSocket-релей (свой бесплатный сервер из папки server/).
// Интерфейс одинаковый: host раздаёт снапшоты, клиенты шлют инпуты хосту.

const PEER_PREFIX='archive-strike-';

export class RoomTransport {
  constructor(opts){
    this.code=opts.code.toUpperCase();
    this.isHost=opts.isHost;
    this.wsUrl=opts.wsUrl||null;
    this.onMessage=opts.onMessage||(()=>{});
    this.onPeerConnected=opts.onPeerConnected||(()=>{});
    this.onPeerDisconnected=opts.onPeerDisconnected||(()=>{});
    this.onReady=opts.onReady||(()=>{});
    this.onError=opts.onError||(()=>{});
    this.mode=this.wsUrl?'ws':'peer';
    this.peer=null; this.ws=null; this.conns=new Map();
    this.myId=null; this.readyFired=false;
    this.closed=false;
  }
  start(){
    if(this.mode==='ws') this.startWs(); else this.startPeer();
  }
  fireReady(id){ if(!this.readyFired){ this.readyFired=true; this.myId=id; this.onReady(id); } }
  // ---------- PeerJS ----------
  startPeer(){
    if(typeof Peer==='undefined'){ this.onError('PeerJS не загрузился (нет интернета?)'); return; }
    if(this.isHost){
      const id=PEER_PREFIX+this.code.toLowerCase();
      this.peer=new Peer(id,{debug:0});
      this.peer.on('open',()=>this.fireReady(id));
      this.peer.on('connection',(conn)=>{
        this.conns.set(conn.peer,conn);
        conn.on('open',()=>this.onPeerConnected(conn.peer));
        conn.on('data',(data)=>{ if(!this.closed) this.onMessage(conn.peer,data); });
        conn.on('close',()=>{ this.conns.delete(conn.peer); if(!this.closed) this.onPeerDisconnected(conn.peer); });
        conn.on('error',()=>{});
      });
      this.peer.on('error',(e)=>{
        if(e&&e.type==='unavailable-id') this.onError('Код комнаты уже занят. Попробуйте другой код или нажмите «Подключиться».');
        else if(e&&e.type==='network'||e&&e.type==='server-error') this.onError('Сеть PeerJS недоступна. Проверьте интернет или укажите свой WS-сервер в настройках.');
        else this.onError('Ошибка сети: '+(e&&e.type?e.type:'unknown'));
      });
    } else {
      this.peer=new Peer({debug:0});
      this.peer.on('open',()=>{
        const hostId=PEER_PREFIX+this.code.toLowerCase();
        const conn=this.peer.connect(hostId,{reliable:true});
        this.hostConn=conn;
        conn.on('open',()=>{ this.fireReady(conn.peer); this.onPeerConnected(hostId); });
        conn.on('data',(data)=>{ if(!this.closed) this.onMessage(hostId,data); });
        conn.on('close',()=>{ if(!this.closed){ this.onPeerDisconnected(hostId); this.onError('Соединение с хостом закрыто.'); } });
        conn.on('error',()=>{ this.onError('Не удалось подключиться к хосту.'); });
      });
      this.peer.on('error',(e)=>{
        if(e&&e.type==='peer-unavailable') this.onError('Комната с таким кодом не найдена. Проверьте код (хост мог ещё не создать её).');
        else if(e&&e.type==='network'||e&&e.type==='server-error') this.onError('Сеть PeerJS недоступна. Проверьте интернет.');
      });
    }
  }
  peerSend(conn,payload){ try{ if(conn.open) conn.send(payload); }catch(e){} }
  // ---------- WebSocket relay ----------
  startWs(){
    let ws;
    try{ ws=new WebSocket(this.wsUrl); }catch(e){ this.onError('Неверный адрес WS-сервера.'); return; }
    this.ws=ws;
    ws.onopen=()=>{
      if(this.isHost) ws.send(JSON.stringify({t:'host',code:this.code}));
      else ws.send(JSON.stringify({t:'join',code:this.code}));
    };
    ws.onmessage=(ev)=>{
      let msg; try{ msg=JSON.parse(ev.data); }catch(e){ return; }
      if(this.closed) return;
      if(msg.t==='hosted'){ this.fireReady('host'); }
      else if(msg.t==='joined'){ this.fireReady(msg.id); this.onPeerConnected('host'); }
      else if(msg.t==='peer'){ this.onPeerConnected(msg.id); }
      else if(msg.t==='peer-left'){ this.onPeerDisconnected(msg.id); }
      else if(msg.t==='msg'){ this.onMessage(msg.from, msg.payload); if(msg.from==='host'&&!this.isHost) this.onPeerConnected('host'); }
      else if(msg.t==='error'){ this.onError(msg.msg||'Ошибка WS-сервера'); }
    };
    ws.onerror=()=>{ if(!this.readyFired) this.onError('Не удалось подключиться к WS-серверу.'); };
    ws.onclose=()=>{ if(!this.closed && this.readyFired) this.onError('WS-соединение закрыто.'); };
  }
  wsSend(obj){ try{ if(this.ws&&this.ws.readyState===1) this.ws.send(JSON.stringify(obj)); }catch(e){} }
  // ---------- Общий интерфейс ----------
  sendTo(id,payload){
    if(this.closed) return;
    if(this.mode==='peer'){
      if(this.isHost){ const c=this.conns.get(id); if(c) this.peerSend(c,payload); }
      else { if(this.hostConn) this.peerSend(this.hostConn,payload); }
    } else {
      this.wsSend({t:'msg',to:id,payload});
    }
  }
  broadcast(payload, excludeId=null){
    if(this.closed) return;
    if(this.mode==='peer'){
      if(this.isHost){ for(const [id,c] of this.conns){ if(id!==excludeId) this.peerSend(c,payload); } }
      else if(this.hostConn) this.peerSend(this.hostConn,payload);
    } else {
      this.wsSend({t:'broadcast',payload,exclude:excludeId});
    }
  }
  close(){
    this.closed=true;
    try{ this.peer&&this.peer.destroy(); }catch(e){}
    try{ this.ws&&this.ws.close(); }catch(e){}
    this.conns.clear();
  }
}

export function randomRoomCode(){
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s=''; for(let i=0;i<5;i++) s+=chars[Math.floor(Math.random()*chars.length)];
  return s;
}
// Код для «быстрой игры»: бакет по времени (10 минут) + слот — первый игрок становится хостом,
// остальные с тем же бакетом получают unavailable-id и подключаются к нему как клиенты.
export function quickPlayCode(){
  const bucket=Math.floor(Date.now()/(10*60*1000));
  const slot=Math.floor(Math.random()*4);
  let n=bucket*4+slot;
  const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s='Q';
  for(let i=0;i<4;i++){ s+=chars[n%chars.length]; n=Math.floor(n/chars.length); }
  return s;
}
