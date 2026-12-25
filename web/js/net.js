// Archive Strike — сеть: комнаты через WebSocket-релей (server/server.js).
// Если сервер не задан — игра полностью локальная с ботами (список «комнат» тогда демо-локальный).
export class Net {
  constructor(){
    this.url = localStorage.getItem('as_server') || new URLSearchParams(location.search).get('server') || '';
    this.ws=null; this.id=null; this.room=null; this.connected=false;
    this.onRooms=()=>{}; this.onState=()=>{}; this.onEvent=()=>{}; this.onSync=()=>{}; this.onJoined=()=>{}; this.onConn=()=>{};
    this._poll=null;
  }
  setUrl(u){ this.url=u.trim(); if(this.url) localStorage.setItem('as_server',this.url); else localStorage.removeItem('as_server'); this.disconnect(); if(this.url) this.connect(); }
  connect(){
    if(!this.url || this.ws) return;
    try{ this.ws=new WebSocket(this.url); }catch(e){ this.onConn(false,'bad url'); return; }
    this.ws.onopen=()=>{ this.connected=true; this.onConn(true); this.send({t:'hello',name:localStorage.getItem('as_name')||'Сэнсэй'}); this.requestRooms(); };
    this.ws.onclose=()=>{ this.connected=false; this.ws=null; this.onConn(false); this.schedule(); };
    this.ws.onerror=()=>{ try{this.ws.close();}catch(e){} };
    this.ws.onmessage=ev=>{ let m; try{m=JSON.parse(ev.data);}catch(e){return;}
      if(m.t==='welcome'){ this.id=m.id; }
      else if(m.t==='rooms'){ this.onRooms(m.rooms||[]); }
      else if(m.t==='joined'){ this.room=m.room; this.onJoined(m); }
      else if(m.t==='state'){ this.onState(m); }
      else if(m.t==='event'){ this.onEvent(m); }
      else if(m.t==='sync'){ this.onSync(m); }
      else if(m.t==='left'){ this.room=null; }
    };
  }
  schedule(){ if(this._poll) return; this._poll=setTimeout(()=>{ this._poll=null; if(this.url) this.connect(); },4000); }
  disconnect(){ if(this.ws){ try{this.ws.close();}catch(e){} this.ws=null; } this.connected=false; this.room=null; }
  send(o){ if(this.ws && this.ws.readyState===1) this.ws.send(JSON.stringify(o)); }
  requestRooms(){ this.send({t:'rooms'}); }
  createRoom(cfg){ this.send({t:'create',cfg}); }
  joinRoom(code,info){ this.send({t:'join',code:(code||'').toUpperCase().trim(),char:info?.char||null,name:info?.name||null}); }
  leaveRoom(){ this.send({t:'leave'}); this.room=null; }
  sendState(s){ if(this.room) this.send({t:'state',s}); }
  sendEvent(e){ if(this.room) this.send({t:'event',e}); }
  sendSync(s){ if(this.room) this.send({t:'sync',s}); }
}
// Локальный (офлайн) список комнат — чтобы лобби жило и без сервера
const FAKE_NAMES=['Сэнсэй','ArisuFan','MikaTop','HoshinoSleep','NoaChan','YuukaMath','SerikaGO','KarinCalc'];
export function fakeRooms(){
  const modes=['tdm','dom','ctf','ffa','king'], fmts=['2v2','3v3','5v5','1v1','ffa4'];
  const out=[]; const now=Date.now();
  for(let i=0;i<5;i++){ const rnd=(a,b)=>a+Math.random()*((b-a));
    out.push({ code:'KB-'+(1000+((Math.random()*9000)|0)), name:'Комната '+(FAKE_NAMES[(Math.random()*FAKE_NAMES.length)|0]),
      mode:modes[(Math.random()*modes.length)|0], format:fmts[(Math.random()*fmts.length)|0],
      players:1+((Math.random()*4)|0), max:2+(Math.random()*9|0), priv:Math.random()<0.3, host:FAKE_NAMES[(Math.random()*FAKE_NAMES.length)|0], fake:true, ts:now-i*7000 }); }
  return out;
}
