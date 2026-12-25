// Archive Strike — интерфейс: меню в стиле Blue Archive, лобби, HUD
import * as THREE from 'three';
import { Game } from './game.js';
import { CHARS, charById, MAPS, MODES, FORMATS, formatById, BOSSES, bossById, DIFFICULTIES, diffById } from './data.js';
import { Net, fakeRooms } from './net.js';
import { sfx } from './audio.js';

const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const canvas=$('gl');
const G=new Game(canvas); window.AS=G; window.AS_GAME=G;
const net=new Net(); G.net=net; window.AS_NET=net;

let selectedChar=localStorage.getItem('as_char')||'arisu_armed';
if(!charById(selectedChar)) selectedChar='arisu_armed';
let playerName=localStorage.getItem('as_name')||'Сэнсэй';
let lastCfg=null; let lobbyFmt='3v3', lobbyMode='tdm'; let botsAlly=2, botsEnemy=3;
let bossId='binah', bossDiffId='veryhard';
const secretUnlocked=()=>{ try{ return localStorage.getItem('as_unlock_secret')==='1'||localStorage.getItem('as_kill_decagram')==='1'; }catch(e){ return false; } };
const scoreDefaults={tdm:30,ffa:15,ctf:3,dom:120,king:60,train:30};
const fmtDefaultBots=()=>{ const f=formatById(lobbyFmt); botsAlly=f.ffa?0:Math.max(0,f.per-1); botsEnemy=f.ffa?f.teams-1:f.per; refreshBotLabels(); };

function toast(msg,ms=3400){ const t=$('toast'); t.textContent=msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.add('hidden'),ms); }
function showScreen(name){
  for(const s of ['main','lobby','how']) $('screen-'+s).classList.toggle('hidden', s!==name);
  $('ui').classList.remove('hidden');
}
function initials(name){ const p=name.replace(/[^A-Za-zА-Яа-яЁё ]/g,'').split(/\s+/).filter(Boolean);
  return ((p[0]?.[0]||'A')+(p[1]?.[0]||'')).toUpperCase(); }

// ---------- персонажи ----------
function renderCharStrip(){
  const strip=$('charStrip'); strip.innerHTML='';
  for(const ch of CHARS){
    const d=document.createElement('div'); d.className='charCard'+(ch.id===selectedChar?' sel':'');
    d.style.setProperty('--acc',ch.accent);
    d.innerHTML=`<div class="halo" style="color:${ch.accent};text-shadow:0 0 10px ${ch.accent}">◎</div>
      <div class="nm">${ch.name.split(' ').slice(-1)[0]} ${ch.style.includes('Armed')?'·ARMED':''}</div>
      <div class="st">${ch.style}</div>`;
    d.title=`${ch.name} (${ch.style}) — ${ch.weapon.name}`;
    d.onclick=()=>selectChar(ch.id);
    strip.appendChild(d);
  }
  $('charCount').textContent=`· ${CHARS.length} бойцов, у каждого свой стиль`;
}
function statBar(label,val,max,color='#57c8ff'){ const p=clamp(val/max*100,4,100);
  return `<div class="statRow"><span style="width:58px">${label}</span><div class="track"><div class="fill" style="width:${p}%;background:${color}"></div></div><span>${Math.round(val*10)/10}</span></div>`; }
function renderCharInfo(){
  const ch=charById(selectedChar);
  $('charInfo').innerHTML=`
    <span class="styleTag">${ch.style.toUpperCase()}</span>
    <h1>${ch.name}</h1>
    <div class="weapon">◆ ${ch.weapon.name}</div>
    <div class="desc">${ch.desc}</div>
    <div class="abLine"><b>Q · ${ch.ability.name}</b> — ${ch.ability.desc}</div>
    <div class="abLine"><b>X · EX: ${ch.ex.name}</b> — ${ch.ex.desc}</div>
    ${statBar('HP',ch.hp,340,'#51ff7e')}
    ${statBar('Скорость',ch.speed,1.25)}
    ${statBar('Прыжок',ch.jump,1.25,'#ff7eb0')}
    ${statBar('Огонь',Math.min(120,ch.weapon.dmg*ch.weapon.rof*(ch.weapon.pellets||1)),120,'#ffd76e')}
    ${ch.flight?'<div class="abLine" style="color:#7fe9ff"><b>✈ ПОЛЁТ:</b> удерживай ПРОБЕЛ в воздухе</div>':''}`;
}
async function selectChar(id){
  selectedChar=id; localStorage.setItem('as_char',id);
  renderCharStrip(); renderCharInfo();
  $('plateInitials').textContent=initials(charById(id).name);
  $('plateFace').style.background=`linear-gradient(160deg, ${charById(id).accent}, #123f8f)`;
  sfx.ui();
  if(G.mode==='menu') await G.showPreview(id);
}

// ---------- лобби ----------
function isBossLobby(){ return lobbyMode==='boss'||lobbyMode==='bossrush'; }
function setLobbyMode(id){
  lobbyMode=id;
  document.querySelectorAll('#modeChips .chip').forEach((x,i)=>x.classList.toggle('sel', MODES[i]&&MODES[i].id===id));
  $('scoreLim').value=scoreDefaults[id]||30;
  refreshLobbyModeUI();
}
function refreshLobbyModeUI(){
  const b=isBossLobby();
  $('bossSelWrap').classList.toggle('hidden', lobbyMode!=='boss');
  $('bossDiffWrap').classList.toggle('hidden', !b);
  $('lobbyForm').classList.toggle('bossmode', b);
  if(b) buildBossPicker();
}
function refreshBossHint(){
  const d=diffById(bossDiffId), bd=bossById(bossId);
  $('diffMultHint').textContent=`· очки в конце боя ×${d.score}`;
  $('bossHint').textContent= bd? (bd.desc||'') : '';
}
function buildBossPicker(){
  const grid=$('bossGrid'); if(!grid) return;
  grid.innerHTML='';
  const unb=secretUnlocked();
  for(const d of BOSSES.filter(x=>!x.hidden)){
    const locked=d.secret&&!unb;
    const c=document.createElement('div');
    c.className='bossCard'+(d.id===bossId?' sel':'')+(d.trio?' trio':'')+(d.secret?' secret':'')+(locked?' locked':'');
    c.style.setProperty('--bacc',d.accent);
    c.innerHTML=`<div class="bName">${d.secret&&locked?'🔒 ???':d.name}</div>
      <div class="bSub">${locked?'откроется после Decagrammaton / босс-раша':(d.sub||'')}</div>
      <div class="bDesc">${d.desc||''}</div>`;
    c.onclick=()=>{
      if(d.secret&&!unb){ toast('🔒 Секретный рейд откроется после победы над Decagrammaton или прохождения Босс-раша!'); return; }
      bossId=d.id; buildBossPicker(); sfx.ui();
    };
    grid.appendChild(c);
  }
  const dc=$('bossDiffChips'); dc.innerHTML='';
  DIFFICULTIES.forEach((d,i)=>{
    const ch=document.createElement('div');
    ch.className='chip diffSel'+(d.id===bossDiffId?' sel':'');
    ch.style.setProperty('--dh', String(210-i*27));
    ch.textContent=`${d.name} ×${d.score}`;
    ch.title=`HP ×${d.hp} · урон ×${d.dmg} · очки ×${d.score}`;
    ch.onclick=()=>{ bossDiffId=d.id; buildBossPicker(); sfx.ui(); };
    dc.appendChild(ch);
  });
  refreshBossHint();
}
function buildLobby(){
  const fc=$('fmtChips'); fc.innerHTML='';
  for(const f of FORMATS){ const d=document.createElement('div'); d.className='chip'+(f.id===lobbyFmt?' sel':''); d.textContent=f.name;
    d.onclick=()=>{ lobbyFmt=f.id; [...fc.children].forEach(x=>x.classList.remove('sel')); d.classList.add('sel'); fmtDefaultBots(); sfx.ui(); }; fc.appendChild(d); }
  const mc=$('modeChips'); mc.innerHTML='';
  for(const m of MODES){ const d=document.createElement('div'); d.className='chip'+(m.id===lobbyMode?' sel':''); d.textContent=m.name; d.title=m.desc;
    d.onclick=()=>{ setLobbyMode(m.id); sfx.ui(); }; mc.appendChild(d); }
  const ms=$('mapSel'); ms.innerHTML='<option value="auto">Авто ▸ по числу игроков</option>';
  for(const m of MAPS){ const o=document.createElement('option'); o.value=m.id;
    o.textContent=`${m.name} · ${m.minP}–${m.maxP} игр.`; ms.appendChild(o); }
  document.querySelectorAll('.pm').forEach(b=>b.onclick=()=>{
    const k=b.dataset.k, d=parseInt(b.dataset.d);
    if(k==='ally') botsAlly=clamp(botsAlly+d,0,5); else botsEnemy=clamp(botsEnemy+d,0,5);
    refreshBotLabels(); sfx.ui(); });
  $('privChk').onchange=()=>{ genCode(); };
  genCode(); fmtDefaultBots();
}
function refreshBotLabels(){ $('allyN').textContent=botsAlly; $('enemyN').textContent=botsEnemy; }
function genCode(){ const priv=$('privChk')?.checked;
  $('roomCode').textContent= priv? 'KB-'+(1000+((Math.random()*9000)|0)) : '—'; }
function roomCfgFromForm(){
  const f=formatById(lobbyFmt);
  return { name:$('roomName').value||'Комната', mode: f.ffa&&lobbyMode==='tdm'?'ffa':lobbyMode,
    modeName:(MODES.find(m=>m.id===lobbyMode)||{}).name, format:lobbyFmt,
    mapId:$('mapSel').value, timeMin:parseInt($('timeSel').value), scoreLimit:Math.max(1,parseInt($('scoreLim').value)||30),
    difficulty:parseInt($('diffSel').value), allyBots:botsAlly, enemyBots:isBossLobby()?0:botsEnemy,
    localChar:selectedChar, localName:playerName, private:$('privChk').checked,
    bossId: isBossLobby()? bossId : undefined, bossDiffId: isBossLobby()? bossDiffId : undefined,
    code:$('privChk').checked? $('roomCode').textContent : 'KB-'+(1000+((Math.random()*9000)|0)) };
}
let serverRooms=[];
function renderRooms(){
  const list=$('roomsList'); list.innerHTML='';
  const useServer=net.connected&&serverRooms.length;
  $('roomsNetTag').textContent= net.connected? 'онлайн':'локальные';
  const rows= useServer? serverRooms : fakeRooms();
  if(!rows.length){ list.innerHTML='<div style="color:#9fd4ff;font-size:14px">Комнат пока нет. Создай первую!</div>'; return; }
  for(const r of rows){
    const mode=(MODES.find(m=>m.id===r.mode)||{}).name||r.mode;
    const fmt=(FORMATS.find(f=>f.id===r.format)||{}).name||r.format;
    const d=document.createElement('div'); d.className='roomRow';
    d.innerHTML=`<div class="rn"><b>${r.name} ${r.priv?'<span class="lock">[PRIVATE]</span>':''}</b>
      <span>${mode} · ${fmt} · игроков ${r.players}/${r.max} · хост ${r.host||''}</span></div>
      <span class="code">${r.code}</span>`;
    const btn=document.createElement('button'); btn.className='miniBtn'; btn.textContent='ВОЙТИ';
    btn.onclick=()=>joinRoom(r); d.appendChild(btn); list.appendChild(d);
  }
}
function joinRoom(r){
  sfx.ui();
  if(net.connected&&!r.fake){
    net.joinRoom(r.code,{char:selectedChar,name:playerName});
    toast('Входим в комнату '+r.code+'…');
    return;
  }
  if(r.fake){
    toast(`Комната «${r.name}» сейчас недоступна онлайн — ты создал точную копию с ботами. Подключи сервер, чтобы играть с живыми людьми.`);
    const f=formatById(r.format||'3v3');
    const cfg={ name:r.name, mode:r.mode||'tdm', modeName:(MODES.find(m=>m.id===r.mode)||{}).name,
      format:r.format||'3v3', mapId:'auto', timeMin:5, scoreLimit:scoreDefaults[r.mode]||30,
      difficulty:1, allyBots:Math.max(0,f.per-1), enemyBots:f.per, localChar:selectedChar, localName:playerName };
    startLocal(cfg);
  }
}

// ---------- старт матчей ----------
async function startLocal(cfg){
  lastCfg=cfg;
  $('loading').classList.remove('hidden'); $('loadText').textContent=`Загружаем «${cfg.name||'матч'}»… модели из репозитория…`;
  try{
    const res=await G.startMatch(cfg,selectedChar,playerName);
    G.onHudText(`${res.map.name} · ${cfg.modeName||cfg.mode}`,'start');
  }catch(err){ console.error(err); toast('Не удалось начать матч: '+err.message); }
  $('loading').classList.add('hidden');
  enterMatchUI();
}
function enterMatchUI(){
  $('ui').classList.add('hidden'); $('hud').classList.remove('hidden');
  $('pause').classList.add('hidden'); $('matchEnd').classList.add('hidden');
  const ch=charById(selectedChar);
  $('plateName').textContent=`${ch.name} · ${ch.style}`;
  $('plateInitials').textContent=initials(ch.name);
  $('plateFace').style.background=`linear-gradient(160deg, ${ch.accent}, #123f8f)`;
  $('weaponName').textContent=ch.weapon.name;
  document.querySelector('#abQ span').textContent=ch.ability.name.split(' ')[0];
  document.querySelector('#abX span').textContent='EX: '+ch.ex.name.split(' ')[0];
  $('flyWrap').classList.toggle('hidden',!ch.flight);
  if(!G.shotMode) setTimeout(()=>{ if(G.mode==='match') G.lockPointer(); },60);
}
function exitToMenu(){
  G.toMenu();
  $('hud').classList.add('hidden'); $('pause').classList.add('hidden'); $('matchEnd').classList.add('hidden');
  $('ui').classList.remove('hidden');
  showScreen('main'); G.showPreview(selectedChar);
  if(net.room) net.leaveRoom();
  renderRooms();
}
function quickCfg(){
  const fmts=['3v3','2v2','ffa4','5v5','1v1','ffa3','4v4'];
  const fid=fmts[(Math.random()*fmts.length)|0]; const f=formatById(fid);
  const modes=f.ffa?['ffa','ffa','king']:['tdm','tdm','dom','ctf','king'];
  const mid=modes[(Math.random()*modes.length)|0];
  return { name:'Быстрая игра', mode:mid, modeName:(MODES.find(m=>m.id===mid)||{}).name, format:fid,
    mapId:'auto', timeMin:5, scoreLimit:scoreDefaults[mid]||30, difficulty:1,
    allyBots:Math.max(0,f.per-1), enemyBots:f.per, localChar:selectedChar, localName:playerName };
}

// ---------- сеть ----------
net.onConn=(ok)=>{
  $('servStatus').classList.toggle('on',!!ok);
  $('servStatus').innerHTML= ok? '<span class="dotOff"></span>ОНЛАЙН' : '<span class="dotOff"></span>ЛОКАЛЬНО';
  if(ok){ $('lobbyStatus').textContent='Ты онлайн! Создавай комнату или входи в существующие. Друзья подключаются по коду.'; net.requestRooms(); }
  renderRooms();
};
net.onRooms=(rooms)=>{ serverRooms=rooms; renderRooms(); };
net.onState=(m)=>{ if(G.mode==='match'&&m.s.id!==G.local?.id) G.applyRemoteState(m.s); };
net.onEvent=(m)=>{ if(G.mode==='match') G.applyRemoteEvent(m.e); };
net.onSync=(m)=>{ if(G.mode!=='match') return;
  const s=m.s;
  if(s.roster){ for(const r of s.roster){
    if(r.pid&&r.pid===net.id){ if(G.local){ G.local.id=r.id; G.local.pid=r.pid; } continue; }
    if(!G.entities.find(e=>e.id===r.id||e.pid===r.pid)) G.addRemoteEntity(r);
  } }
  G.applySync(s);
};
G.onRemoteJoin=(s)=>{ G.addRemoteEntity(s); };
net.onJoined=async (m)=>{
  const room=m.room; if(!room) return;
  const cfg=room.cfg; toast(`Комната ${room.code}: ${room.members?.length||1} игрок(а)`);
  if(!cfg) return;
  cfg.online=true;
  const fmt=formatById(cfg.format||'3v3'); const per=fmt.per; const isHost=room.hostId===net.id;
  cfg.isHost=isHost;
  const roster=[];
  const members=room.members||[];
  if(isHost){
    // хост: люди + боты до полных составов
    let t0=0,t1=0;
    members.forEach((mb,i)=>{
      const team= fmt.ffa? i : (i<per?0:1);
      const entry={name:mb.name,charId:mb.char||'shiroko',team,pid:mb.id,remote:mb.id!==net.id,local:mb.id===net.id};
      if(entry.local) t0++; else if(team===0) t0++; else t1++;
      roster.push(entry);
    });
    if(fmt.ffa){ for(let t=roster.filter(r=>!r.local).length; t<fmt.teams; t++) roster.push({name:'Бот',charId:pickBotChar(),team:t,bot:true}); }
    else { while(t0<per){ roster.push({name:'Бот',charId:pickBotChar(),team:0,bot:true}); t0++; }
      while(t1<per){ roster.push({name:'Бот',charId:pickBotChar(),team:1,bot:true}); t1++; } }
    roster.forEach((r,v)=>{ if(r.local){ r.charId=cfg.localChar||selectedChar; r.name=cfg.localName||playerName; } });
  } else {
    roster.push({name:playerName,charId:selectedChar,team:0,local:true,pid:net.id});
  }
  cfg.roster=roster;
  lastCfg=cfg;
  $('loading').classList.remove('hidden'); $('loadText').textContent='Подключение к матчу…';
  try{ await G.startMatch(cfg,selectedChar,playerName); }catch(e){ console.error(e); }
  $('loading').classList.add('hidden');
  enterMatchUI();
};
function pickBotChar(){ const pool=CHARS.filter(c=>c.id!==selectedChar); return pool[(Math.random()*pool.length)|0].id; }

// ---------- HUD ----------
let centerMsgTimer=null;
G.onHudText=(txt,kind)=>{
  const c=$('centerMsg');
  if(kind==='respawn'){ c.textContent=txt; c.classList.remove('hidden'); return; }
  if(!txt) return;
  c.textContent=txt; c.classList.remove('hidden');
  clearTimeout(centerMsgTimer); centerMsgTimer=setTimeout(()=>{ if(!G.local?.alive) c.classList.remove('hidden'); else c.classList.add('hidden'); },2300);
  const s=$('subMsg'); s.textContent= kind==='flag0'?'ФЛАГ У СИНИХ': kind==='flag1'?'ФЛАГ У РОЗОВЫХ': kind==='cap'?'Захват!': kind==='ping'?'Метки на миникарте красные — враги подсвечены!':'';
  if(s.textContent) setTimeout(()=>s.textContent='',2600);
};
G.onKillFeed=({killer,victim,head,killerTeam,victimTeam,localKill})=>{
  const kf=$('killfeed'); const d=document.createElement('div');
  d.className= killerTeam===0?'k0':killerTeam===1?'k1':'';
  d.innerHTML=`${killer} <span style="color:#ffd76e">▸</span> ${victim} ${head?'<span class="hs">HEADSHOT!</span>':''} ${localKill?'· +100':''}`;
  kf.prepend(d); while(kf.children.length>6) kf.lastChild.remove();
  setTimeout(()=>{ d.style.opacity='0.35'; },3400); setTimeout(()=>d.remove(),5200);
};
G.onMatchEnd=(title,rows)=>{
  $('hud').classList.remove('hidden');
  $('pause').classList.add('hidden');
  $('endTitle').textContent=title;
  const sorted=[...rows].sort((a,b)=>(b.score||0)-(a.score||0)||b.kills-a.kills);
  $('endBody').innerHTML=sorted.map(r=>`<tr class="${r.local?'me':''}"><td>${r.name}</td><td>${r.char}</td><td>${r.kills}</td><td>${r.deaths}</td><td>${r.score}</td></tr>`).join('');
  const br=$('bossResult');
  if(G.bossResult){ const r=G.bossResult; br.classList.remove('hidden');
    br.innerHTML=`<div class="brRank rank${r.rank}">RANK ${r.rank}</div>
      <div class="brLines">
        <div><span>Очки за рейд (база)</span><b>${r.base.toLocaleString('ru-RU')}</b></div>
        <div><span>Сложность рейда: ${r.diffName}</span><b>×${r.mult}</b></div>
        <div class="brTotal"><span>ИТОГО ОЧКОВ</span><b>${r.total.toLocaleString('ru-RU')}</b></div>
        <div><span>Смертей (штраф −1500)</span><b>${r.deaths}</b></div>
        <div><span>Время боя</span><b>${fmtTime(r.timeSec)}</b></div>
        ${r.killed?`<div><span>Повержено</span><b>${r.killed}</b></div>`:''}
        ${r.isBest?'<div class="brBest">★ НОВЫЙ РЕКОРД! ★</div>':''}
      </div>`;
  } else br.classList.add('hidden');
  $('matchEnd').classList.remove('hidden');
  sfx.flag();
};
const mm=$('minimap').getContext('2d');
let lastSbBuild=0, hudT=0;
function fmtTime(s){ s=Math.max(0,Math.ceil(s)); return `${(s/60)|0}:${String(s%60).padStart(2,'0')}`; }
function updateHUD(dt){
  if(G.mode!=='match'&&G.mode!=='over') return;
  const L=G.local; if(!L) return;
  hudT-=dt;
  const ch=L.char, w=ch.weapon;
  $('hpFill').style.width=clamp(L.hp/L.maxHp*100,0,100)+'%';
  $('hpFill').classList.toggle('low',L.hp<L.maxHp*0.3);
  $('hpText').textContent=`${Math.max(0,Math.round(L.hp))} / ${L.maxHp}`;
  $('shFill').style.width=clamp(L.shield/100*100,0,100)+'%';
  $('exFill').style.width=L.energy+'%';
  $('exPct').textContent=Math.round(L.energy)+'%';
  $('exRow').classList.toggle('full',L.energy>=100);
  if(! $('flyWrap').classList.contains('hidden')) $('flyFill').style.width=L.flyEnergy+'%';
  $('ammo').textContent=L.ammo;
  $('reloadHint').textContent= L.reloading? 'ПЕРЕЗАРЯДКА…': (w.type==='beam'?'лучей':(L.ammo===0?'[R]':''));
  const setCd=(id,cd,max)=>{ const box=$(id); const el=box.querySelector('.cd');
    el.style.height=clamp(cd/max*100,0,100)+'%'; box.classList.toggle('ready',cd<=0); };
  setCd('abQ',L.cdAbility,ch.ability.cd||5); setCd('abE',L.cdGadget,4);
  const abx=$('abX'); abx.classList.toggle('ready',L.energy>=100);
  abx.querySelector('.cd').style.height=(100-L.energy)+'%';
  // босс-рейд: полоса босса
  const bossMode=G.cfg.mode==='boss'||G.cfg.mode==='bossrush';
  const bb=$('bossBar');
  if(bossMode){
    bb.classList.remove('hidden');
    const alive=G.bosses.filter(b=>b.alive);
    const primary=alive[0]||G.bosses[G.bosses.length-1];
    if(primary){
      $('bossHpFill').style.width=(clamp(primary.hp/primary.maxHp,0,1)*100)+'%';
      bb.style.setProperty('--bacc', primary.bossDef.accent);
      $('bossName').textContent= alive.length>1? `${primary.name} +${alive.length-1}` : primary.name;
      $('bossPhase').textContent= primary.hp>0? `PHASE ${['I','II','III'][primary.bossPhase-1]||'I'}` : 'DEFEATED';
      $('bossDiffTag').textContent=`${G.bossDiff.name.toUpperCase()} ×${G.bossDiff.score}`;
      const seg=$('bossHpSeg');
      if(alive.length>1){ seg.style.display='flex';
        seg.innerHTML=alive.map(b=>`<span style="flex:${clamp(b.hp/b.maxHp,0.001,1)};background:${b.bossDef.accent}"></span>`).join(''); }
      else seg.style.display='none';
    }
    $('bossScoreNow').textContent=(G.bossScore||0).toLocaleString('ru-RU');
    $('bossDeathsNow').textContent=G.bossDeaths||0;
    $('hudScores').style.display='none';
  } else { bb.classList.add('hidden'); $('hudScores').style.display=''; }
  // верх
  const ffa=formatById(G.cfg.format).ffa||G.cfg.mode==='ffa';
  if(ffa){ const lead=[...G.entities].sort((a,b)=>b.score-a.score)[0];
    $('scoreBlue').textContent=lead?lead.score:0; $('scorePink').textContent='FRAGS';
    $('hudScores').firstElementChild.title=lead?lead.name:''; }
  else { $('scoreBlue').textContent=G.scores[0]||0; $('scorePink').textContent=G.scores[1]||0; }
  $('hudTimer').textContent= bossMode? fmtTime(G.modeTime||0)+' · РЕЙД' : (G.cfg.mode==='train'? '∞ ТРЕНИРОВКА': fmtTime(G.timeLeft));
  // цель / подсказки
  let obj='';
  if(G.cfg.mode==='ctf'&&G.flags){
    const my=G.flags[L.team], foe=G.flags[1-L.team];
    if(L.carryFlagT!==undefined&&L.carryFlagT>=0) obj='► Неси флаг на свою базу!';
    else if(foe.state==='carried') obj='! Враг унёс ваш флаг!';
    else if(my.state==='dropped') obj='► Ваш флаг уронили — верни его!';
    else obj='Возьми флаг врага и принеси к себе';
  } else if(G.cfg.mode==='dom'&&G.points){
    obj=G.points.map((p,i)=>`${String.fromCharCode(65+i)}:${p.owner===0?'[СИНИЕ]':p.owner===1?'[РОЗОВЫЕ]':'[нейтральна]'}`).join('  ');
  } else if(G.cfg.mode==='king'&&G.points&&G.points[0]){
    const p=G.points[0]; obj=`★ Корона: ${p.owner===0?'Синие':p.owner===1?'Розовые':'нейтральна'} · переезд через ${Math.max(0,Math.ceil(G.king.until))}с`;
  } else if(bossMode){
    obj= G.cfg.mode==='bossrush'? `Босс-раш ${Math.min((G.rushIdx||0)+1,11)}/11 · ${G.bossDiff.name} ×${G.bossDiff.score} очков`
      : `Рейд на ${bossById(G.cfg.bossId||'binah').name} · ${G.bossDiff.name} ×${G.bossDiff.score}`;
  } else if(G.cfg.mode==='train') obj='Тренировка: боты-мишени, прыжки и лазеры. Пробел — распрыжка!';
  $('hudObj').textContent=obj;
  $('flagHint').textContent= (L.carryFlagT!==undefined&&L.carryFlagT>=0)? '► У тебя флаг врага!':'';
  // смерть
  const cm=$('centerMsg');
  if(!L.alive){ cm.textContent=`Вы выбыли! Возрождение через ${Math.max(0,Math.ceil(L.respawnT))}…`; cm.classList.remove('hidden'); }
  else if(cm.textContent.startsWith('Вы выбыли')) cm.classList.add('hidden');
  // виньетки
  $('hurtVig').style.opacity=clamp(G.hurtFlash||0,0,1);
  $('lowVig').style.opacity= L.alive&&L.hp/L.maxHp<0.3? (0.55+0.35*Math.sin(performance.now()/180)) : 0;
  // прицел по скорости
  const sp2=Math.hypot(L.vel.x,L.vel.z);
  document.getElementById('crosshair').style.setProperty('--sp',(7+clamp(sp2-6,0,9)*1.3+(L.reloading?5:0))+'px');
  // миникарта раз в 120мс
  if(hudT<=0){ hudT=0.12; drawMinimap(); }
  // таблица по Tab строится при открытии
  document.querySelector('#scoreboard').classList.toggle('hidden',!window.__tabDown);
}
function drawMinimap(){
  const L=G.local; if(!L||!G.map) return;
  const S=168, size=G.map.size, k=S/size;
  mm.clearRect(0,0,S,S);
  mm.save(); mm.translate(S/2,S/2); mm.rotate(-L.yaw); mm.translate(-S/2,-S/2);
  const px=x=>(x+size/2)*k;
  // точки
  if(G.points) for(const p of G.points){ if(!p.active&&G.cfg.mode==='king') {} 
    mm.fillStyle= p.owner===0?'#37b6ff':p.owner===1?'#ff5f9e':'#8899aa';
    mm.beginPath(); mm.arc(px(p.x),px(p.z),6,0,7); mm.fill(); }
  if(G.flags) for(const f of G.flags){ if(f.state==='carried') continue;
    mm.fillStyle= f.team===0?'#37b6ff':'#ff5f9e';
    mm.fillRect(px(f.pos.x)-3,px(f.pos.z)-3,6,6); }
  for(const e of G.entities){
    if(e===L||!e.alive) continue;
    const marked=e.markT>0;
    const firing=G.time-e.lastShot<1.6;
    if(e.isBoss){ mm.fillStyle='#ff3355'; mm.beginPath(); mm.arc(px(e.pos.x),px(e.pos.z),5,0,7); mm.fill(); continue; }
    const ally= !formatById(G.cfg.format).ffa && e.team===L.team;
    if(ally){ mm.fillStyle='#7fe9ff'; }
    else if(marked){ mm.fillStyle='#ff2038'; }
    else if(firing){ mm.fillStyle='#ff8a5f'; }
    else if(e.isBot&&G.cfg.mode==='train'){ mm.fillStyle='#ffd76e'; }
    else continue;
    mm.globalAlpha= marked?1:0.85;
    mm.beginPath(); mm.arc(px(e.pos.x),px(e.pos.z),marked?4:3,0,7); mm.fill();
    mm.globalAlpha=1;
  }
  // игрок в центре-себе (карта крутится вокруг него — маркер сверху центра)
  mm.restore();
  mm.fillStyle='#fff'; mm.beginPath();
  mm.moveTo(S/2,S/2-7); mm.lineTo(S/2-5,S/2+5); mm.lineTo(S/2+5,S/2+5); mm.closePath(); mm.fill();
}
function buildScoreboard(){
  const rows=G.entities.filter(e=>e.team!==99).sort((a,b)=>(b.score||0)-(a.score||0)||b.kills-a.kills);
  $('sbBody').innerHTML=rows.map(e=>`<tr class="${e.isLocal?'me':''}"><td>${e.name}${e.isBot?' (бот)':e.isRemote?' (игрок)':''}</td><td>${e.char.name} ${e.char.style}</td><td>${e.kills}</td><td>${e.deaths}</td><td>${e.score||0}</td></tr>`).join('');
}
window.__tabDown=false;
addEventListener('keydown',e=>{ if(e.code==='Tab'){ e.preventDefault(); window.__tabDown=true; buildScoreboard(); } });
addEventListener('keyup',e=>{ if(e.code==='Tab'){ window.__tabDown=false; } });
document.addEventListener('as-unlock',()=>{
  if(G.mode==='match'&&!G.over&&!G.shotMode&&!$('matchEnd').classList.contains('hidden')===false){}
  if(G.mode==='match'&&!G.over&&!G.shotMode) $('pause').classList.remove('hidden');
});
canvas.addEventListener('click',()=>{ if(G.mode==='match'&&!document.pointerLockElement&&$('pause').classList.contains('hidden')) G.lockPointer(); });

// ---------- кнопки меню ----------
document.addEventListener('click',e=>{ if(e.target.closest('.bigBtn,.miniBtn,.chip,.charCard')) sfx.ui(); });
$('btnQuick').onclick=()=>startLocal(quickCfg());
$('btnBoss').onclick=()=>{ showScreen('lobby'); setLobbyMode('boss'); renderRooms(); };
$('btnTrain').onclick=()=>startLocal({name:'Тренировка',mode:'train',modeName:'Тренировка',format:'2v2',mapId:'duel',timeMin:5,scoreLimit:30,difficulty:1,allyBots:0,enemyBots:3,trainTargets:true,localChar:selectedChar,localName:playerName});
$('btnCreate').onclick=()=>{ showScreen('lobby'); renderRooms(); };
$('btnHow').onclick=()=>showScreen('how');
$('btnHowBack').onclick=()=>showScreen('main');
$('btnBackMain').onclick=()=>showScreen('main');
$('btnPlayRoom').onclick=()=>{
  const cfg=roomCfgFromForm();
  if(cfg.mode==='boss'||cfg.mode==='bossrush'){
    if(net.connected) toast('Босс-рейды пока локальные — твои боты-союзники идут с тобой!');
    startLocal(cfg); return;
  }
  if(net.connected){ cfg.localChar=selectedChar; cfg.localName=playerName;
    net.createRoom(cfg); toast('Создаём комнату '+cfg.code+'…'); return; }
  startLocal(cfg);
};
$('btnRefreshRooms').onclick=()=>{ if(net.connected) net.requestRooms(); renderRooms(); toast('Список обновлён'); };
$('btnJoinCode').onclick=()=>{
  const code=$('joinCode').value.trim().toUpperCase(); if(!code) return;
  if(net.connected){ net.joinRoom(code,{char:selectedChar,name:playerName}); toast('Входим по коду '+code+'…'); }
  else { const f=fakeRooms().find(r=>r.code===code);
    if(f) joinRoom(f); else toast('Комната не найдена локально. Для онлайн-игр укажи сервер в главном меню (см. README → бесплатный хостинг). Код: '+code); }
};
$('btnResume').onclick=()=>{ $('pause').classList.add('hidden'); G.lockPointer(); };
$('btnExitMatch').onclick=exitToMenu;
$('btnEndMenu').onclick=exitToMenu;
$('btnRematch').onclick=()=>{ if(lastCfg){ const cfg={...lastCfg}; delete cfg.roster; delete cfg.online; startLocal(cfg); } };
const sensSync=()=>{ G.sens=0.0022*parseFloat($('sensRange').value); };
$('sensRange').oninput=sensSync; sensSync();
const volSync=v=>{ sfx.setVol(v); $('volRange').value=v; $('volRange2').value=v; };
$('volRange').oninput=e=>volSync(parseFloat(e.target.value));
$('volRange2').oninput=e=>volSync(parseFloat(e.target.value));
volSync(parseFloat(localStorage.getItem('as_vol')||'0.7'));

// ник и сервер
$('nickInput').value=playerName;
$('profName').textContent=playerName;
$('nickInput').onchange=e=>{ playerName=e.target.value.trim()||'Сэнсэй'; localStorage.setItem('as_name',playerName); $('profName').textContent=playerName; sfx.ui(); };
$('serverInput').value=net.url||'';
$('btnServer').onclick=()=>{
  const u=$('serverInput').value.trim(); net.setUrl(u);
  if(!u){ toast('Локальный режим: играем с ботами. Онлайн-комнаты появятся, когда подключишь сервер.'); renderRooms(); return; }
  toast('Подключаемся к '+u+' …');
  setTimeout(()=>{ if(net.connected){ toast('Сервер онлайн! Список комнат обновлён.'); } else { toast('Не удалось подключиться. Проверь адрес (нужен wss://) или что сервер запущен.'); } renderRooms(); },2500);
};
if(net.url){ net.connect(); }

// ---------- HUD цикл ----------
let lastT=performance.now();
function hudLoop(now){
  requestAnimationFrame(hudLoop);
  const dt=Math.min(0.1,(now-lastT)/1000); lastT=now;
  if(G.mode==='match'||G.mode==='over') updateHUD(dt);
}
requestAnimationFrame(hudLoop);

// ---------- init ----------
renderCharStrip(); renderCharInfo(); buildLobby(); renderRooms();
$('plateInitials').textContent=initials(charById(selectedChar).name);
G.showPreview(selectedChar);
setInterval(()=>{ if(net.connected) net.requestRooms(); },6000);

// ---------- скриншот-режим (?shot=fight|laser|menu) ----------
const params=new URLSearchParams(location.search);
window.__AS={G,net,startLocal,selectChar,exitToMenu,quickCfg};
if(params.get('shot')){
  const mode=params.get('shot');
  if(mode==='boss'){
    (async()=>{
      await new Promise(r=>setTimeout(r,600));
      const cfg={name:'Скриншот босса',mode:'boss',modeName:'Битва с боссом',format:'1v1',mapId:params.get('map')||'duel',timeMin:5,scoreLimit:30,difficulty:1,allyBots:0,enemyBots:0,localChar:selectedChar,localName:playerName,bossId:params.get('boss')||'binah',bossDiffId:params.get('diff')||'insane',shotMode:true};
      G.shotMode=true;
      await G.startMatch(cfg,selectedChar,playerName);
      $('ui').classList.add('hidden'); $('hud').classList.remove('hidden');
      G.freezeAll=true;
      const L=G.local;
      if(L&&G.bosses.length){
        const bs=G.bosses;
        bs.forEach((b,i)=>{
          const n=bs.length;
          const a=-Math.PI/2+0.7+(n>1? i/n*Math.PI*2 : Math.PI/2);
          const r=n>1?6.5:0;
          const bx=Math.cos(a)*r, bz=-3+Math.sin(a)*r;
          b.pos.set(bx, G.groundHeightAt(bx,bz,1e9)+(b.bossDef.hover||1.2), bz);
          b.group.position.copy(b.pos);
        });
        const boss=bs[0];
        const cen=bs.reduce((a,b)=>a.add(b.pos),new THREE.Vector3()).multiplyScalar(1/bs.length);
        const maxH=Math.max(...bs.map(b=>b.hitH1||4));
        const dist= bs.length>1? 16 : clamp(maxH*1.15+4.5,7.5,17);
        const cx=cen.x+dist*0.58, cz=cen.z+dist*0.8;
        bs.forEach(b=>{ b.yaw=Math.atan2(-(cx-b.pos.x),-(cz-b.pos.z)); b.group.rotation.y=b.yaw; });
        L.pos.set(1.5,0,10); L.pos.y=G.groundHeightAt(1.5,10,1e9); L.vel.set(0,0,0); L.grounded=true;
        const dx=boss.pos.x-L.pos.x, dz=boss.pos.z-L.pos.z;
        L.yaw=Math.atan2(-dx,-dz); L.pitch=0.3;
        G.debugSetCam(cx, cen.y+maxH*0.4+1.3, cz, Math.atan2(-(cen.x-cx),-(cen.z-cz)), -0.05);
        bs.forEach(b=>{ if(b.mixer&&b.actions){ const k=Object.keys(b.actions).find(n=>/move_ing/i.test(n))||Object.keys(b.actions).find(n=>/idle/i.test(n)); if(k){ b.actions[k].reset().play(); b.curAnim=b.actions[k]; } } });
        G.tryFire(L);
      }
      window.__SHOT_READY=true;
    })();
  }
  if(mode==='fight'||mode==='laser'||mode==='menu-fight'){
    (async()=>{
      await new Promise(r=>setTimeout(r,600));
      const cfg={name:'Скриншот-матч',mode:'tdm',modeName:'Командный бой',format:'3v3',mapId:'duel',timeMin:5,scoreLimit:30,difficulty:1,allyBots:2,enemyBots:3,localChar:selectedChar,localName:playerName,shotMode:true};
      G.shotMode=true;
      await G.startMatch(cfg,selectedChar,playerName);
      $('ui').classList.add('hidden'); $('hud').classList.remove('hidden');
      G.freezeAll=true;
      const L=G.local;
      // расстановка для кадра: игрок на возвышении, враги перед ним, союзник слева
      L.pos.set(0,0,10); L.yaw=0.03; L.pitch=-0.02; L.vel.set(0,0,0); L.grounded=true;
      let placed=0;
      for(const e of G.entities){ if(e===L) continue;
        if(e.team===1&&placed<3){ e.pos.set(-2.4+placed*2.4,0,2.2-Math.abs(placed-1)*0.8); e.yaw=Math.PI; placed++; }
        else if(e.team===0){ e.pos.set(-3.2,0,12); e.yaw=0.35; }
        e.group.position.copy(e.pos); }
      for(const e of G.entities){ e.pos.y=G.groundHeightAt(e.pos.x,e.pos.z,1e9); e.group.position.copy(e.pos); }
      G.debugSetCam(4.2,3.4,13.8,0.36,-0.15);
      if(mode==='laser'){ L.energy=100; G.debugShootLocal(); L.yaw=0.05; L.pitch=-0.03; }
      else { G.tryFire(L); }
      window.__SHOT_READY=true;
    })();
  }
}
