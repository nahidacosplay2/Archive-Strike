import * as THREE from 'three';
import { CHARACTERS, CHAR_BY_ID, MAPS, MODES, FORMATS, BOT_NAMES, TEAM_CSS, suggestMapId } from './data.js';
import { MapBuilder, buildMenuStage } from './world.js';
import { Game, emptyInput, forwardVec } from './sim.js';
import { BotAI } from './bot.js';
import { Avatar, preloadCharacter } from './avatar.js';
import { FX } from './fx.js';
import { GameAudio } from './audio.js';
import { RoomTransport, randomRoomCode, quickPlayCode } from './net.js';

const $=id=>document.getElementById(id);
const clamp=THREE.MathUtils.clamp;
const CHAR_ICONS={arisu_armed:'🤖',arisu_maid:'🍰',arisu:'🎮',hoshino_battle:'🛡️',hoshino_swim:'🌊',shiroko:'🐺',shiroko_terror:'🌑',yuuka:'🧮',yuuka_sport:'🎾',mika:'🪽',mika_swim:'🏖️',hina:'💣',hina_dress:'👑',tsurugi:'🥷'};
const ABILITY_ICONS={flight:'🚀',dash_heal:'🍰',blink:'✨',shield:'🛡️',splashdash:'🌊',tripledash:'🐺',shadowstep:'🌑',turret:'🤖',superjump:'🎾',glide:'🪽',featherdash:'🏖️',smokeblink:'💨',perfectdodge:'👑',iaido:'⚔️'};
const MODE_BY_ID=Object.fromEntries(MODES.map(m=>[m.id,m]));
const FORMAT_BY_ID=Object.fromEntries(FORMATS.map(f=>[f.id,f]));
const MAP_BY_ID=Object.fromEntries(MAPS.map(m=>[m.id,m]));
function hexCss(n){ return '#'+n.toString(16).padStart(6,'0'); }
function fmtTime(s){
  if(s===undefined||s===null||s<0) return '∞';
  s=Math.max(0,Math.ceil(s));
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}

// ---------- настройки ----------
const defaultSettings={name:'Сэнсей',sens:1,fov:100,volume:50,mute:false,models:true,shadows:true,wsUrl:'',favChar:'arisu_armed'};
let settings={...defaultSettings};
try{ const raw=localStorage.getItem('archive-strike-settings'); if(raw) settings={...defaultSettings,...JSON.parse(raw)}; }catch(e){}
function saveSettings(){ try{ localStorage.setItem('archive-strike-settings',JSON.stringify(settings)); }catch(e){} }

// ---------- состояние ----------
const S={
  screen:'menu', // menu | lobby | match
  role:null, // offline | host | client
  transport:null,
  myId:'me',
  lobby:null, // {code,mode,formatId,mapId,timeLimit,scoreLimit,password,botDiff,dummies,slots:[{team,kind,id,name,charId,ready,diff}]}
  peerToSlot:new Map(), // peerId -> slotId (host)
  slotToPeer:new Map(),
  inputsByPeer:new Map(), // peer -> {inp,seq,lastSeq}
  rejectedPeers:new Set(),
  humanSeq:1,
  quickStartAt:0,
  joining:false,
  match:{game:null,mapData:null,config:null,roster:[]},
  paused:false, endShown:false,
  pendingEndAt:0,
  chatLog:[],
  clientDeathAt:0,
  lobbyDirtyAt:0,
};
let nameById=new Map();

// ---------- three ----------
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x8fd4ff);
const camera=new THREE.PerspectiveCamera(settings.fov,innerWidth/innerHeight,0.08,600);
camera.rotation.order='YXZ';
scene.add(camera);
const renderer=new THREE.WebGLRenderer({antialias:true});
renderer.setSize(innerWidth,innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=settings.shadows;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.08;
$('gameWrap').appendChild(renderer.domElement);
const hemi=new THREE.HemisphereLight(0xcfe8ff,0xffe0b8,0.95); scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffffff,1.9);
sun.position.set(34,52,22); sun.castShadow=settings.shadows;
sun.shadow.mapSize.set(2048,2048); sun.shadow.bias=-0.0006;
scene.add(sun); scene.add(sun.target);
const fx=new FX(scene);
const audio=new GameAudio();

let stageData=null, stageGroup=null, showcaseAvatar=null, showcaseCharId=settings.favChar in CHAR_BY_ID?settings.favChar:'arisu_armed';
function applyMapAtmosphere(meta){
  scene.background=new THREE.Color(meta.sky);
  if(scene.fog) scene.fog.dispose();
  scene.fog=new THREE.Fog(meta.fog,55,175);
  hemi.color.setHex(meta.sky).lerp(new THREE.Color(0xffffff),0.35);
  const sc=meta.tier>=3?62:meta.tier===2?50:38;
  sun.shadow.camera.left=-sc; sun.shadow.camera.right=sc; sun.shadow.camera.top=sc; sun.shadow.camera.bottom=-sc;
  sun.shadow.camera.near=5; sun.shadow.camera.far=160;
  sun.shadow.camera.updateProjectionMatrix();
  sun.intensity=meta.id==='gehenna'?1.35:1.9;
}
function clearGroup(g){
  if(!g) return;
  g.traverse(o=>{ if(o.isMesh){ if(o.geometry)o.geometry.dispose(); }});
  scene.remove(g);
}
function buildStage(mapId){
  clearGroup(stageGroup);
  const meta=MAP_BY_ID[mapId]||MAPS[2];
  stageData=buildMenuStage(mapId);
  stageGroup=stageData.group;
  scene.add(stageGroup);
  applyMapAtmosphere(meta);
  rebuildShowcaseAvatar();
}
function rebuildShowcaseAvatar(){
  if(showcaseAvatar){ scene.remove(showcaseAvatar.outer); showcaseAvatar=null; }
  const ch=CHAR_BY_ID[showcaseCharId];
  showcaseAvatar=new Avatar(ch.id,ch.accent,settings.models);
  showcaseAvatar.outer.position.set(0,1.2,0);
  scene.add(showcaseAvatar.outer);
  $('showcaseModelNote').textContent=settings.models?'3D-модель из репозитория · процедурная — пока грузится':'Быстрые аватары (3D-модели выключены)';
  preloadCharacter(ch.id);
}
function updateShowcaseUI(){
  const ch=CHAR_BY_ID[showcaseCharId];
  $('showcaseIcon').textContent=CHAR_ICONS[ch.id]||'♪';
  $('showcaseRole').textContent=ch.role;
  $('showcaseName').textContent=ch.base;
  $('showcaseCostume').textContent=ch.costume+' · '+ch.title;
  $('showcaseDesc').textContent=ch.desc;
  $('showcaseWeapon').textContent=ch.weapon.name+' — '+describeWeapon(ch.weapon);
  $('showcaseAbility').textContent=ch.ability.name+' (Q): '+ch.ability.desc;
  $('showcaseUlt').textContent=ch.ult.name+' (E): '+ch.ult.desc;
  $('showcasePassive').textContent=ch.passive;
  const idx=CHARACTERS.findIndex(c=>c.id===ch.id);
  $('showCounter').textContent=(idx+1)+' / '+CHARACTERS.length;
  const hpPct=Math.round(ch.hp/180*100), spPct=Math.round(ch.speed/1.25*100);
  const dmgEst=Math.round(ch.weapon.dmg*(ch.weapon.pellets||1)*(ch.weapon.kind==='projectile'?1:ch.weapon.rof)/10);
  const dmgPct=clamp(dmgEst*6,8,100);
  $('showcaseStats').innerHTML=
    statRow('❤️ Здоровье',hpPct,ch.hp)+
    statRow('🏃 Скорость',spPct,ch.speed.toFixed(2)+'×')+
    statRow('🔥 Темп огня',clamp(ch.weapon.rof/12*100,6,100),ch.weapon.rof+'/с')+
    statRow('💥 Мощь',dmgPct,ch.weapon.dmg+(ch.weapon.pellets>1?'×'+ch.weapon.pellets:''));
}
function statRow(label,pct,val){ return `<div class="statRow"><span>${label}</span><div class="statBar"><div style="width:${clamp(pct,3,100)}%"></div></div><span>${val}</span></div>`; }
function describeWeapon(w){
  if(w.kind==='projectile') return `снаряды · урон ${w.dmg} · взрыв ${w.blast}м`;
  if(w.chargeTime>0) return `заряжаемый · до ${Math.round(w.dmg*1.65)} урона`;
  if(w.pellets>1) return `${w.pellets} дробины · ${w.dmg} каждая`;
  if(w.pierce) return `пробивает врагов · ${w.dmg} урона`;
  return `${w.dmg} урона · магазин ${w.mag}`;
}

// ---------- тосты / анонсы ----------
let toastTimer=null;
function toast(msg,ms=3200){
  const t=$('toast'); t.textContent=msg; t.classList.remove('hidden');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.add('hidden'),ms);
}
let annTimer=null;
function announce(main,sub='',dur=2400){
  $('announceMain').textContent=main; $('announceSub').textContent=sub;
  $('announce').classList.remove('hidden');
  clearTimeout(annTimer); annTimer=setTimeout(()=>$('announce').classList.add('hidden'),dur);
}
function announceSub(text,dur=2100){
  $('announceMain').textContent=''; $('announceSub').textContent=text;
  $('announce').classList.remove('hidden');
  clearTimeout(annTimer); annTimer=setTimeout(()=>$('announce').classList.add('hidden'),dur);
}

// ---------- экраны ----------
function setScreen(name){
  S.screen=name;
  $('menuScreen').classList.toggle('hidden',name!=='menu');
  $('lobbyScreen').classList.toggle('hidden',name!=='lobby');
  $('hud').classList.toggle('hidden',name!=='match');
  if(name!=='match'){ $('pauseMenu').classList.add('hidden'); }
}
function openPanel(id){
  ['panelCreate','panelJoin','panelTrain','panelHelp','panelSettings'].forEach(p=>$(p).classList.toggle('hidden',p!==id));
  $('panelLayer').classList.remove('hidden');
  audio.init(); audio.ui();
}
function closePanels(){ $('panelLayer').classList.add('hidden'); }

// ---------- имя ----------
function myName(){ return ($('playerName').value||'Сэнсей').trim().slice(0,16)||'Сэнсей'; }
function syncNameInputs(from){
  const n=myName();
  if(from!=='name'){ $('setName').value=n; }
  if(from!=='player'){ $('playerName').value=n; }
  settings.name=n; saveSettings();
}

// ---------- лобби: построение слотов ----------
function formatSlots(formatId){
  const f=FORMAT_BY_ID[formatId]||FORMAT_BY_ID.t2;
  const slots=[];
  if(f.kind==='ffa'){ for(let i=0;i<f.count;i++) slots.push({team:i,kind:'empty',id:null,name:'',charId:'arisu',ready:false,diff:1}); }
  else { for(let i=0;i<f.per;i++) slots.push({team:0,kind:'empty',id:null,name:'',charId:'arisu',ready:false,diff:1});
         for(let i=0;i<f.per;i++) slots.push({team:1,kind:'empty',id:null,name:'',charId:'arisu',ready:false,diff:1}); }
  return slots;
}
function blankLobby(over={}){
  const lobby={
    code:over.code||randomRoomCode(), mode:over.mode||'tdm', formatId:over.formatId||'t2',
    mapId:over.mapId||'auto', timeLimit:over.timeLimit!==undefined?over.timeLimit:300,
    scoreLimit:over.scoreLimit!==undefined?over.scoreLimit:30, password:over.password||'',
    botDiff:over.botDiff!==undefined?over.botDiff:1, dummies:over.dummies||0,
    slots:over.slots||formatSlots(over.formatId||'t2'),
  };
  return lobby;
}
function ensureMySlot(lobby){
  let s=lobby.slots.find(x=>x.kind==='human'&&x.id===S.myId);
  if(!s){ s=lobby.slots.find(x=>x.kind==='empty'); if(s){ s.kind='human'; s.id=S.myId; s.name=myName(); s.charId=settings.favChar; s.ready=false; } }
  else { s.name=myName(); }
  return s;
}
function mySlot(){ return S.lobby?S.lobby.slots.find(x=>x.kind==='human'&&x.id===S.myId):null; }
function isHostRole(){ return S.role==='host'||S.role==='offline'; }
function publicLobby(lobby){
  const {password, ...rest}=lobby;
  return JSON.parse(JSON.stringify(rest));
}
function broadcastLobby(){
  if(!S.lobby) return;
  const pub=publicLobby(S.lobby);
  if(S.role==='host'&&S.transport){ S.transport.broadcast({type:'lobbyState',lobby:pub}); }
  renderLobby();
}
function addChat(from,text,system=false){
  S.chatLog.push({from,text,system});
  if(S.chatLog.length>60)S.chatLog.shift();
  renderChat();
}
function renderChat(){
  const el=$('lobbyChatLog'); if(!el) return;
  el.innerHTML=S.chatLog.map(c=>system? `<div style="color:#ffd166">${escapeHtml(c.text)}</div>`:`<div><span class="chatName">${escapeHtml(c.from)}:</span> ${escapeHtml(c.text)}</div>`).join('');
  el.scrollTop=el.scrollHeight;
}
function escapeHtml(s){ return String(s||'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
function botName(){
  for(let i=0;i<20;i++){ const n=BOT_NAMES[Math.floor(Math.random()*BOT_NAMES.length)]; if(!S.lobby.slots.some(s=>s.name===n)) return n; }
  return 'Бот-'+Math.floor(Math.random()*900+100);
}
function randomCharId(excludeTeam=null){
  return CHARACTERS[Math.floor(Math.random()*CHARACTERS.length)].id;
}
function addBotToSlot(slot,diff){
  if(!slot||slot.kind!=='empty') return false;
  slot.kind='bot'; slot.id='bot'+Math.random().toString(36).slice(2,8);
  slot.name=botName(); slot.charId=randomCharId(); slot.diff=diff!==undefined?diff:S.lobby.botDiff; slot.ready=true;
  return true;
}
function firstEmptySlot(team=null){
  return S.lobby.slots.find(s=>s.kind==='empty'&&(team===null||s.team===team));
}
function rebuildSlotsForFormat(newFormatId){
  const old=S.lobby;
  const humans=old.slots.filter(s=>s.kind==='human').map(s=>({...s}));
  const bots=old.slots.filter(s=>s.kind==='bot').map(s=>({...s}));
  const slots=formatSlots(newFormatId);
  // люди занимают слоты по порядку (в командном сохраняем команду, если есть место)
  const f=FORMAT_BY_ID[newFormatId];
  for(const h of humans){
    let target=null;
    if(f.kind==='team') target=slots.find(s=>s.kind==='empty'&&s.team===h.team);
    if(!target) target=slots.find(s=>s.kind==='empty');
    if(target) Object.assign(target,h);
  }
  for(const b of bots){
    let target=null;
    if(f.kind==='team') target=slots.find(s=>s.kind==='empty'&&s.team===b.team);
    if(!target) target=slots.find(s=>s.kind==='empty');
    if(target) Object.assign(target,b);
  }
  old.slots=slots; old.formatId=newFormatId;
}
function fixModeFormat(mode,formatId){
  const m=MODE_BY_ID[mode], f=FORMAT_BY_ID[formatId];
  if(m&&!m.ffa&&f&&f.kind==='ffa') return {mode,formatId:'t2',changed:'Для этого режима нужен командный формат — выбран 2×2.'};
  if(m&&m.teams&&false) {}
  if(f&&f.kind==='team'&&mode==='dm') return {mode:'tdm',formatId,changed:'«Бой насмерть» — это FFA. Автопереключил в командный бой.'};
  return {mode,formatId,changed:null};
}

// ---------- рендер лобби ----------
function renderLobby(){
  const L=S.lobby; if(!L) return;
  const f=FORMAT_BY_ID[L.formatId];
  $('lobbyTitle').textContent=(S.role==='offline'?'🎪 Локальный матч с ботами':S.role==='host'?'🎪 Комната · вы хост':'🎪 Комната · ожидание хоста');
  $('lobbySub').textContent=MODE_BY_ID[L.mode].desc;
  $('lobbyCodeText').textContent=S.role==='offline'?'ЛОКАЛЬ':L.code;
  $('btnCopyCode').classList.toggle('hidden',S.role==='offline');
  // контролы
  const host=isHostRole();
  const setVal=(id,v)=>{ const el=$(id); if(el.value!=String(v)) el.value=String(v); el.disabled=!host; };
  setVal('lbMode',L.mode); setVal('lbFormat',L.formatId); setVal('lbMap',L.mapId); setVal('lbTime',L.timeLimit); setVal('lbScore',L.scoreLimit);
  ['lbMode','lbFormat','lbMap','lbTime','lbScore'].forEach(id=>{ $(id).disabled=!host; });
  const planned=L.slots.filter(s=>s.kind!=='empty').length;
  const autoMap=S.lobby.mapId==='auto';
  const resolvedMap=autoMap?MAP_BY_ID[suggestMapId(Math.max(2,planned||2),L.mode)]:MAP_BY_ID[L.mapId];
  $('lobbyNote').innerHTML=`🗺️ Карта: <b>${autoMap?'Авто → ':''}${resolvedMap?resolvedMap.name:''}</b>${resolvedMap?` (${resolvedMap.size}, ${resolvedMap.players})`:''} · ⏱️ ${L.timeLimit?fmtTime(L.timeLimit):'без лимита'} · 🎯 лимит ${L.scoreLimit||'∞'}${L.password?' · 🔒 закрытая':''}`;
  // слоты игроков
  const wrap=$('lobbyPlayers'); wrap.innerHTML='';
  const teamLabel=(t)=>{
    if(f.kind==='ffa') return `<span class="teamHeader" style="background:${TEAM_CSS[t%TEAM_CSS.length]}">Игрок ${t+1}</span>`;
    return `<span class="teamHeader" style="background:${TEAM_CSS[t%TEAM_CSS.length]}">${t===0?'🔵 Синяя команда':'🔴 Красная команда'}</span>`;
  };
  const mkRow=(s)=>{
    const ch=CHAR_BY_ID[s.charId]||CHAR_BY_ID.arisu;
    const row=document.createElement('div');
    row.className='slotRow'+(s.id===S.myId?' mine':'');
    if(s.kind==='empty'){
      row.innerHTML=`<div class="avatarDot" style="background:repeating-linear-gradient(45deg,#bcd9ff,#bcd9ff 6px,#e3f0ff 6px,#e3f0ff 12px)">?</div>
        <div class="slotInfo"><div class="slotName" style="color:#7a93b8">Пустой слот</div><div class="slotChar">Друг может занять его по коду — или добавьте бота ниже</div></div>`;
    } else {
      const isMe=s.id===S.myId;
      const diffLabel=s.kind==='bot'?(['🌱 лёгкий','⭐ обычный','🔥 хардкор'][s.diff]||''):'';
      row.innerHTML=`<div class="avatarDot" style="background:linear-gradient(160deg,${hexCss(ch.accent)},${hexCss(ch.halo)})">${CHAR_ICONS[ch.id]||'♪'}</div>
        <div class="slotInfo"><div class="slotName">${escapeHtml(s.name)}${isMe?' (Вы)':''}</div><div class="slotChar">${escapeHtml(ch.base)} · ${escapeHtml(ch.costume)} — ${escapeHtml(ch.weapon.name)}</div></div>
        <div class="slotMeta">${s.kind==='bot'?`<span class="botTag">🤖 ${diffLabel}</span>`:`<span class="readyBadge ${s.ready?'ok':''}">${s.ready?'✅ Готов':'⏳ Не готов'}</span>`}
        ${host&&s.kind==='bot'?'<button class="removeBotBtn" title="Убрать бота">✕</button>':''}</div>`;
      if(host&&s.kind==='bot'){
        row.querySelector('.removeBotBtn').addEventListener('click',()=>{ s.kind='empty'; s.id=null; s.ready=false; broadcastLobby(); audio.ui(); });
      }
    }
    return row;
  };
  if(f.kind==='team'){
    [0,1].forEach(t=>{
      const h=document.createElement('div'); h.innerHTML=teamLabel(t); wrap.appendChild(h);
      L.slots.filter(s=>s.team===t).forEach(s=>wrap.appendChild(mkRow(s)));
    });
  } else {
    L.slots.forEach(s=>{ const h=document.createElement('div'); h.innerHTML=teamLabel(s.team); wrap.appendChild(h); wrap.appendChild(mkRow(s)); });
  }
  // кнопки ботов
  const bb=$('botAddButtons'); bb.innerHTML='';
  const mkBotBtn=(label,team)=>{
    const b=document.createElement('button'); b.className='smallBtn'; b.textContent=label; b.disabled=!host;
    b.addEventListener('click',()=>{ const s=firstEmptySlot(team); if(s&&addBotToSlot(s)){ broadcastLobby(); audio.ui(); } else toast('Нет свободных слотов в этой команде'); });
    bb.appendChild(b);
  };
  if(f.kind==='team'){ mkBotBtn('+ 🔵 Синяя',0); mkBotBtn('+ 🔴 Красная',1); }
  else mkBotBtn('+ 🤖 Бот');
  $('btnFillBots').disabled=!host; $('btnClearBots').disabled=!host; $('lobbyBotDiff').disabled=!host;
  // персонажи
  renderCharGrid();
  // готовность / старт
  const me=mySlot();
  const rb=$('btnReady');
  rb.textContent=me&&me.ready?'↩️ Снять готовность':'✅ Я готов';
  rb.classList.toggle('readyOn',!!(me&&me.ready));
  $('btnStartMatch').style.display=host?'':'none';
  $('btnStartMatch').textContent=S.role==='offline'?'🚀 Начать матч с ботами':'🚀 Начать матч';
  renderChat();
}
function renderCharGrid(){
  const grid=$('charGrid'); if(!grid) return;
  const me=mySlot();
  const myChar=me?me.charId:settings.favChar;
  grid.innerHTML='';
  for(const ch of CHARACTERS){
    const card=document.createElement('button');
    card.className='charCard'+(ch.id===myChar?' selected':'');
    card.style.setProperty('--acc',hexCss(ch.accent));
    card.innerHTML=`<div class="ccHalo"></div><div class="ccIcon">${CHAR_ICONS[ch.id]||'♪'}</div>
      <div class="ccName">${escapeHtml(ch.base)}</div><div class="ccCostume">${escapeHtml(ch.costume)}</div>
      <div class="ccWeapon">${escapeHtml(ch.weapon.name)}</div><span class="ccRole">${escapeHtml(ch.role.split('·')[0])}</span>`;
    card.addEventListener('click',()=>selectChar(ch.id));
    grid.appendChild(card);
  }
  const ch=CHAR_BY_ID[myChar];
  $('charDetail').innerHTML=`<h4>${CHAR_ICONS[ch.id]||'♪'} ${escapeHtml(ch.base)} <span class="cdCostume">(${escapeHtml(ch.costume)} · ${escapeHtml(ch.title)})</span></h4>
    <p>${escapeHtml(ch.desc)}</p>
    <div class="cdSkills">
      <div><b>🔫 ${escapeHtml(ch.weapon.name)}</b><br>${escapeHtml(describeWeapon(ch.weapon))}</div>
      <div><b>✨ ${escapeHtml(ch.ability.name)} (Q)</b><br>${escapeHtml(ch.ability.desc)}</div>
      <div><b>🌟 ${escapeHtml(ch.ult.name)} (E)</b><br>${escapeHtml(ch.ult.desc)}</div>
      <div><b>💡 Пассивка</b><br>${escapeHtml(ch.passive)} · ❤️${ch.hp} · 🏃×${ch.speed}</div>
    </div>`;
}
function selectChar(charId){
  settings.favChar=charId; showcaseCharId=charId; saveSettings();
  preloadCharacter(charId);
  audio.init();
  if(charId==='arisu_armed') audio.playGacha();
  else audio.ui();
  rebuildShowcaseAvatar(); updateShowcaseUI();
  const me=mySlot();
  if(me){ me.charId=charId; }
  if(S.role==='client'&&S.transport){ S.transport.sendTo('host',{type:'selectChar',charId,name:myName()}); }
  renderCharGrid();
  // хост/офлайн: слот уже обновлён локально
  if(isHostRole()&&S.screen==='lobby') broadcastLobby();
}
// изменение настроек лобби (только хост)
function lobbyConfigChanged(){
  if(!isHostRole()) return;
  const L=S.lobby;
  let mode=$('lbMode').value, formatId=$('lbFormat').value;
  const fix=fixModeFormat(mode,formatId);
  if(fix.changed) toast(fix.changed);
  mode=fix.mode; formatId=fix.formatId;
  if(formatId!==L.formatId){ rebuildSlotsForFormat(formatId); ensureMySlot(L); }
  L.mode=mode; L.mapId=$('lbMap').value; L.timeLimit=parseInt($('lbTime').value,10); L.scoreLimit=parseInt($('lbScore').value,10);
  broadcastLobby();
}

// ---------- сеть: хост ----------
function makeTransportHandlers(isHost){
  return {
    onReady:(id)=>{
      if(S.role==='client'&&S.joining){
        // клиент подключился к PeerJS-хосту; ждём welcome
        setLobbyStatus('Подключено к хосту, получаю комнату…');
      }
    },
    onPeerConnected:(peerId)=>{ /* ждём hello */ },
    onPeerDisconnected:(peerId)=>{
      if(S.role==='host') hostPeerGone(peerId);
      else if(S.role==='client'){ toast('Хост отключился. Возвращаем в меню…'); leaveAll(true); }
    },
    onError:(msg)=>{
      handleTransportError(msg);
    },
    onMessage:(from,payload)=>{
      if(!payload||typeof payload!=='object') return;
      if(S.role==='host') hostOnMessage(from,payload);
      else if(S.role==='client') clientOnMessage(payload);
    }
  };
}
function setLobbyStatus(text){ const el=$('lobbyStatus'); if(el) el.textContent=text; }
function setJoinStatus(text){ const el=$('joinStatus'); if(el) el.textContent=text; }
function handleTransportError(msg){
  console.warn('[net]',msg);
  if(S.screen==='lobby'||S.joining){ setJoinStatus(msg); setLobbyStatus(msg); }
  if(msg.includes('уже занят')&&S._quickTryingHost){
    // быстрая игра: код занят — подключаемся как клиент
    S._quickTryingHost=false;
    const code=S.lobby?S.lobby.code:quickPlayCode();
    startClientTransport(code,'',{quick:true});
    return;
  }
  if(S._creating){
    S._creating=false;
    toast(msg,4200);
    if(S.transport){ S.transport.close(); S.transport=null; }
    if(S.role==='host'){
      S.role=null;
      if(S.screen==='lobby'&&!S._quickTryingHost) setScreen('menu');
    }
  } else if(S.joining){
    S.joining=false;
    toast(msg,4200);
    if(S.screen==='lobby'){ setScreen('menu'); }
  } else if(S.screen==='match'||S.screen==='lobby'){
    // обрыв посреди игры
    if(!msg.includes('Комната не найдена')) toast(msg,4200);
  }
}
function hostPeerGone(peerId){
  const slotId=S.peerToSlot.get(peerId);
  S.peerToSlot.delete(peerId); S.slotToPeer.delete(slotId); S.inputsByPeer.delete(peerId);
  if(S.lobby&&slotId){
    const wasInMatch=S.screen==='match';
    const slot=S.lobby.slots.find(s=>s.id===slotId);
    if(slot){
      if(wasInMatch&&S.match.game){
        const p=S.match.game.playersById.get(slotId);
        if(p&&!p.isBot){ p.isBot=true; p.name=slot.name+' (бот)'; if(!p.bot) p.bot=new BotAI(S.match.game,p); addChat('Система',`${slot.name} отключился — заменён ботом`,true); }
      } else {
        slot.kind='empty'; slot.id=null; slot.ready=false;
        addChat('Система',`${slot.name} покинул комнату`,true);
        broadcastLobby();
      }
    }
  }
}
function hostOnMessage(from,payload){
  if(S.rejectedPeers.has(from)) return;
  switch(payload.type){
    case 'hello': {
      const L=S.lobby; if(!L) return;
      if(L.password&&String(payload.password||'')!==L.password){
        S.rejectedPeers.add(from);
        S.transport.sendTo(from,{type:'error',msg:'Неверный пароль комнаты.'});
        return;
      }
      let slot=S.lobby.slots.find(s=>s.kind==='human'&&s.id===S.peerToSlot.get(from));
      let isNew=false;
      if(!slot){
        slot=S.lobby.slots.find(s=>s.kind==='empty');
        if(!slot){ S.transport.sendTo(from,{type:'error',msg:'Комната полна.'}); S.rejectedPeers.add(from); return; }
        isNew=true;
        S.humanSeq++; slot.id='h'+S.humanSeq;
        slot.kind='human'; slot.name=String(payload.name||'Сэнсей').slice(0,16); slot.charId=CHAR_BY_ID[payload.charId]?payload.charId:'arisu';
        slot.ready=false;
      }
      S.peerToSlot.set(from,slot.id); S.slotToPeer.set(slot.id,from);
      if(payload.name) slot.name=String(payload.name).slice(0,16);
      if(CHAR_BY_ID[payload.charId]) slot.charId=payload.charId;
      if(payload.autoReady) slot.ready=true;
      S.transport.sendTo(from,{type:'welcome',yourId:slot.id,lobby:publicLobby(L)});
      if(isNew){ addChat('Система',`${slot.name} присоединился (${L.code})`,true); }
      broadcastLobby();
      break;
    }
    case 'input': {
      const slotId=S.peerToSlot.get(from); if(!slotId) return;
      S.inputsByPeer.set(from,{inp:payload.inp,seq:payload.seq||0,lastSeq:-1,at:performance.now()});
      break;
    }
    case 'selectChar': {
      const slotId=S.peerToSlot.get(from); if(!slotId) return;
      const slot=S.lobby.slots.find(s=>s.id===slotId); if(!slot) return;
      if(CHAR_BY_ID[payload.charId]) slot.charId=payload.charId;
      if(payload.name) slot.name=String(payload.name).slice(0,16);
      broadcastLobby();
      break;
    }
    case 'setName': {
      const slotId=S.peerToSlot.get(from); if(!slotId) return;
      const slot=S.lobby.slots.find(s=>s.id===slotId); if(slot){ slot.name=String(payload.name||slot.name).slice(0,16); broadcastLobby(); }
      break;
    }
    case 'ready': {
      const slotId=S.peerToSlot.get(from); if(!slotId) return;
      const slot=S.lobby.slots.find(s=>s.id===slotId); if(slot){ slot.ready=!!payload.ready; broadcastLobby(); }
      break;
    }
    case 'chat': {
      const slotId=S.peerToSlot.get(from);
      const slot=slotId?S.lobby.slots.find(s=>s.id===slotId):null;
      const fromName=slot?slot.name:'Игрок';
      const text=String(payload.text||'').slice(0,140);
      if(!text) return;
      addChat(fromName,text);
      S.transport.broadcast({type:'chat',from:fromName,text},from);
      break;
    }
    case 'leave': {
      hostPeerGone(from);
      break;
    }
    case 'rematch': {
      if(S.screen==='match'&&S.match.game&&S.match.game.finished&&isHostRole()){ startMatchFromLobby(); }
      break;
    }
  }
}
function clientOnMessage(payload){
  switch(payload.type){
    case 'welcome': {
      S.joining=false; S.myId=payload.yourId;
      S.lobby=payload.lobby;
      const me=mySlot();
      if(!me){ toast('Хост не нашёл ваш слот. Попробуйте ещё раз.'); leaveAll(true); return; }
      setScreen('lobby'); renderLobby();
      setLobbyStatus('Вы в комнате! Выберите персонажа и нажмите «Я готов». Матч начнёт хост.');
      if(S._quickClient){ S._quickClient=false; me.ready=true; S.transport.sendTo('host',{type:'ready',ready:true}); renderLobby(); }
      break;
    }
    case 'lobbyState': {
      S.lobby=payload.lobby;
      if(S.screen==='lobby') renderLobby();
      // имя хоста в таблице имён
      syncNamesFromLobby();
      break;
    }
    case 'chat': addChat(payload.from,payload.text); break;
    case 'error': toast(payload.msg,4200); setJoinStatus(payload.msg); setLobbyStatus(payload.msg); if(S.joining){ S.joining=false; } break;
    case 'matchStart': {
      const roster=payload.roster.map(r=>({...r,isLocal:r.id===S.myId}));
      startMatchLocal(payload.config,roster,false,S.myId,{lock:false});
      break;
    }
    case 'snap': {
      if(S.screen!=='match'||!S.match.game) return;
      S.match.game.syncSnapshot(payload);
      if(payload.fx&&payload.fx.length) handleGameEvents(payload.fx);
      break;
    }
    case 'hostLeft': toast('Хост покинул матч. Возвращаем в меню…'); leaveAll(true); break;
    case 'lobbyBack': {
      cleanupMatch();
      buildStage(showcaseMapId());
      setScreen('lobby'); renderLobby();
      break;
    }
  }
}
function syncNamesFromLobby(){
  if(!S.lobby) return;
  nameById=new Map();
  for(const s of S.lobby.slots){ if(s.name&&s.id) nameById.set(s.id,s.name); }
}

// ---------- старт транспорта ----------
function enterHostLobby(code,config){
  S.role='host'; S.myId='me';
  S.lobby=blankLobby({code,...config});
  ensureMySlot(S.lobby);
  // если слоты уже были (быстрая игра создаёт заранее) — ensureMySlot оставит
  setScreen('lobby');
  S.chatLog=[];
  addChat('Система',`Комната ${code} создана. Дайте код друзьям — или добавьте ботов и играйте сейчас.`,true);
  renderLobby();
  setLobbyStatus('Ожидаем друзей… или нажмите «Заполнить все слоты» и «Начать матч».');
}
function startHostTransport(code,config,onReadyCb){
  S._creating=true;
  const handlers=makeTransportHandlers(true);
  const wsUrl=settings.wsUrl||null;
  const tr=new RoomTransport({
    code,isHost:true,wsUrl,
    onMessage:handlers.onMessage,onPeerConnected:handlers.onPeerConnected,onPeerDisconnected:handlers.onPeerDisconnected,
    onError:handlers.onError,
    onReady:(id)=>{ S._creating=false; onReadyCb&&onReadyCb(id); }
  });
  S.transport=tr; tr.start();
}
function startClientTransport(code,password,opts={}){
  S.role='client'; S.joining=true;
  if(opts.quick) S._quickClient=true;
  setScreen('lobby');
  S.lobby=blankLobby({code,mode:'dm',formatId:'ffa2'});
  S.lobby.code=code;
  renderLobby();
  setLobbyStatus('Подключение к комнате '+code+'…');
  const handlers=makeTransportHandlers(false);
  const wsUrl=settings.wsUrl||null;
  const tr=new RoomTransport({
    code,isHost:false,wsUrl,
    onMessage:handlers.onMessage,onPeerConnected:handlers.onPeerConnected,onPeerDisconnected:handlers.onPeerDisconnected,
    onError:handlers.onError,
    onReady:(id)=>{
      tr.sendTo('host',{type:'hello',name:myName(),charId:settings.favChar,password:password||'',autoReady:!!opts.quick});
      setLobbyStatus('Привет хосту отправлен, ждём комнату…');
    }
  });
  S.transport=tr; tr.start();
  S._joinStartedAt=performance.now();
}
function readCreateConfig(){
  return {
    mode:$('cfMode').value, formatId:$('cfFormat').value, mapId:$('cfMap').value,
    timeLimit:parseInt($('cfTime').value,10), scoreLimit:parseInt($('cfScore').value,10),
    botDiff:parseInt($('cfBotDiff').value,10),
    password:$('cfPrivate').checked?$('cfPassword').value.trim():''
  };
}
function applyModeFormatFix(cfg){
  const fix=fixModeFormat(cfg.mode,cfg.formatId);
  if(fix.changed) toast(fix.changed);
  return {...cfg,mode:fix.mode,formatId:fix.formatId};
}
function scoreDefaultForMode(mode){
  return {dm:20,tdm:30,dom:100,ctf:10,orb:50,train:0}[mode]||20;
}

// ---------- матч ----------
function buildRosterFromLobby(){
  const L=S.lobby;
  const f=FORMAT_BY_ID[L.formatId];
  const roster=[];
  const teamCounters={0:0,1:0};
  let botN=0;
  L.slots.forEach((s,slotIdx)=>{
    if(s.kind==='empty') return;
    const isBot=s.kind==='bot';
    let team=s.team;
    let spawnIndex;
    if(f.kind==='team'){ spawnIndex=teamCounters[s.team]++; team=s.team; }
    else { team=slotIdx; spawnIndex=roster.length; }
    roster.push({
      id:isBot?('bot'+(++botN)):s.id,
      name:s.name||'Бот',
      charId:s.charId||'arisu',
      team, spawnIndex,
      isBot, botDiff:isBot?(s.diff!==undefined?s.diff:L.botDiff):1,
      isDummy:false, isLocal:!isBot&&s.id===S.myId,
    });
  });
  // манекены для тренировки
  if(L.mode==='train'&&L.dummies>0){
    const meSlot=L.slots.find(s=>s.id===S.myId);
    for(let i=0;i<L.dummies;i++){
      roster.push({
        id:'dummy'+i, name:'Манекен', charId:CHARACTERS[i%CHARACTERS.length].id,
        team:f.kind==='team'?(meSlot?(1-meSlot.team):1):90+i, spawnIndex:i,
        isBot:true, botDiff:0, isDummy:true, isLocal:false,
      });
    }
  }
  return roster;
}
function resolveConfig(){
  const L=S.lobby;
  const f=FORMAT_BY_ID[L.formatId];
  const roster=buildRosterFromLobby();
  const mapId=L.mapId==='auto'?suggestMapId(roster.length,L.mode):L.mapId;
  return {
    config:{mode:L.mode,formatKind:f.kind,timeLimit:L.timeLimit,scoreLimit:L.scoreLimit,mapId},
    roster,
  };
}
function validateLobbyForStart(){
  const L=S.lobby;
  const rosterCount=L.slots.filter(s=>s.kind!=='empty').length;
  if(rosterCount<1){ toast('В лобби никого нет — добавьте бота.'); return false; }
  const f=FORMAT_BY_ID[L.formatId];
  if(f.kind==='team'){
    const has0=L.slots.some(s=>s.kind!=='empty'&&s.team===0), has1=L.slots.some(s=>s.kind!=='empty'&&s.team===1);
    if(!has0){ const s=firstEmptySlot(0); if(s&&addBotToSlot(s)) toast('Добавил бота в синюю команду — без соперника играть не с кем.'); }
    if(!has1){ const s=firstEmptySlot(1); if(s&&addBotToSlot(s)) toast('Добавил бота в красную команду.'); }
    if(!isHostRole()) broadcastLobby();
  } else if(L.mode==='dm'&&rosterCount<2&&!(L.mode==='train'&&L.dummies>0)){
    const s=firstEmptySlot(); if(s&&addBotToSlot(s)) toast('Добавил бота-соперника: в одиночку FFA не стартует.');
    if(S.role==='host') broadcastLobby();
  }
  return true;
}
function startMatchFromLobby(){
  if(!isHostRole()) return;
  if(!validateLobbyForStart()) return;
  audio.init();
  const {config,roster}=resolveConfig();
  // команды для клиентов: без isDummy-особенностей всё в roster
  if(S.role==='host'&&S.transport){
    S.transport.broadcast({type:'matchStart',config,roster,yourId:null});
    // каждому клиенту свой yourId докинем отдельным сообщением ниже нельзя одним broadcast —
    // поэтому шлём персонально после: хост в клиенте берёт yourId из welcome, а roster содержит id слотов
  }
  startMatchLocal(config,roster,S.role!=='client',S.myId,{lock:true});
  if(S.role==='host'&&S.transport){
    // персональный yourId для каждого гостя
    for(const [slotId,peerId] of S.slotToPeer){ S.transport.sendTo(peerId,{type:'yourId',yourId:slotId}); }
  }
}
function hideStageForMatch(){
  if(stageGroup) scene.remove(stageGroup);
  if(showcaseAvatar) scene.remove(showcaseAvatar.outer);
}
function startMatchLocal(config,roster,authoritative,localId,opts={}){
  cleanupMatch(true);
  hideStageForMatch();
  S.match.config=config; S.match.roster=roster;
  const meta=MAP_BY_ID[config.mapId]||MAPS[2];
  const mapData=new MapBuilder(meta).build();
  S.match.mapData=mapData;
  scene.add(mapData.group);
  applyMapAtmosphere(meta);
  // гарантируем локального игрока
  roster.forEach(r=>{ r.isLocal=r.id===localId; });
  const game=new Game(scene,fx,mapData,config,roster,{authoritative,localId:localId,BotAI,useModels:settings.models});
  S.match.game=game;
  nameById=new Map(roster.map(r=>[r.id,r.name]));
  if(S.lobby) syncNamesFromLobby();
  roster.forEach(r=>nameById.set(r.id,r.name));
  S.paused=false; S.endShown=false; S.pendingEndAt=0;
  setScreen('match');
  $('endScreen').classList.add('hidden');
  $('pauseMenu').classList.add('hidden');
  buildViewmodel(game.localPlayer?game.localPlayer.char:CHAR_BY_ID[settings.favChar]);
  setAbilityIcons(game.localPlayer);
  buildPlates(game);
  $('modeLabel').textContent=(MODE_BY_ID[config.mode]?.short||'')+' · '+meta.name;
  announce(MODE_BY_ID[config.mode].name.toUpperCase(),meta.name+' · матч начался!',2600);
  audio.init(); audio.startMusic();
  if(config.mode==='train'||settings.favChar==='arisu_armed') audio.playGacha();
  if(opts.lock&&authoritative){ lockPointer(); }
  updateHUDStatic();
  if(game.localPlayer&&game.localPlayer.char.id==='arisu_armed') announceSub('🚀 Арису Armed: Q — полёт, E — ГИПЕРЛАЗЕР',3200);
}
function cleanupMatch(silent){
  const m=S.match;
  if(m.game){ m.game.destroy(); m.game=null; }
  if(m.mapData){ clearGroup(m.mapData.group); m.mapData=null; }
  fx.clear();
  removeViewmodel();
  clearPlates();
  document.exitPointerLock&&document.pointerLockElement&&document.exitPointerLock();
  if(!silent){ S.paused=false; }
}
function leaveToMenu(){
  // уведомить сеть
  if(S.transport){
    try{
      if(S.role==='client') S.transport.sendTo('host',{type:'leave'});
      else if(S.role==='host') S.transport.broadcast({type:'hostLeft'});
    }catch(e){}
    S.transport.close(); S.transport=null;
  }
  S.role=null; S.lobby=null; S.joining=false; S._quickTryingHost=false; S._creating=false;
  S.peerToSlot.clear(); S.slotToPeer.clear(); S.inputsByPeer.clear(); S.rejectedPeers.clear();
  S.chatLog=[];
  cleanupMatch();
  buildStage(showcaseMapId());
  setScreen('menu');
  audio.stopMusic();
}
function leaveAll(silent){ leaveToMenu(); }
function showcaseMapId(){ return 'millennium'; }
function exitMatchToLobby(){
  const role=S.role;
  cleanupMatch();
  buildStage(showcaseMapId());
  audio.stopMusic();
  if(role==='client'){
    // остаёмся подключены, показываем лобби (состояние последнее)
    setScreen('lobby'); renderLobby();
  } else {
    setScreen('lobby'); renderLobby();
    if(S.lobby) broadcastLobby();
  }
}

// ---------- вьюмодель оружия ----------
let viewmodel=null, muzzleFlash=null, muzzleLight=null, vmGlow=null, vmKick=0, chargeGlowMesh=null;
function buildViewmodel(ch){
  removeViewmodel();
  const g=new THREE.Group();
  g.position.set(0.44,-0.42,-0.72);
  const w=ch.weapon;
  const bodyMat=new THREE.MeshStandardMaterial({color:ch.outfit,roughness:0.45,metalness:0.35});
  const darkMat=new THREE.MeshStandardMaterial({color:0x232b3d,roughness:0.4,metalness:0.6});
  const accMat=new THREE.MeshBasicMaterial({color:w.tracer});
  const isProj=w.kind==='projectile';
  const body=new THREE.Mesh(new THREE.BoxGeometry(0.13,0.17,isProj?0.95:0.72),bodyMat); g.add(body);
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(isProj?0.085:0.038,isProj?0.095:0.045,isProj?0.7:0.5,12),darkMat);
  barrel.rotation.x=Math.PI/2; barrel.position.set(0,0.035,isProj?-0.72:-0.55); g.add(barrel);
  const tip=new THREE.Mesh(new THREE.CylinderGeometry(isProj?0.1:0.055,isProj?0.1:0.055,0.1,12),accMat);
  tip.rotation.x=Math.PI/2; tip.position.set(0,0.035,isProj?-1.1:-0.82); g.add(tip);
  const strip=new THREE.Mesh(new THREE.BoxGeometry(0.02,0.045,0.34),accMat); strip.position.set(0.066,0.06,-0.12); g.add(strip);
  const strip2=strip.clone(); strip2.position.x=-0.066; g.add(strip2);
  const sight=new THREE.Mesh(new THREE.BoxGeometry(0.045,0.1,0.09),darkMat); sight.position.set(0,0.13,-0.08); g.add(sight);
  const mag=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.24,0.13),darkMat); mag.position.set(0,-0.18,-0.06); mag.rotation.x=0.22; g.add(mag);
  const grip=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.2,0.11),darkMat); grip.position.set(0,-0.16,0.26); grip.rotation.x=-0.35; g.add(grip);
  // руки
  const handMat=new THREE.MeshStandardMaterial({color:ch.skin,roughness:0.7});
  const handR=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.1,0.2),handMat); handR.position.set(0.02,-0.15,0.27); g.add(handR);
  const handL=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.1,0.22),handMat); handL.position.set(-0.03,-0.13,-0.32); handL.rotation.y=0.3; g.add(handL);
  if(ch.accessory==='cannons'){
    const fin1=new THREE.Mesh(new THREE.BoxGeometry(0.03,0.18,0.3),accMat); fin1.position.set(0.09,0.16,0.18); fin1.rotation.z=-0.4; g.add(fin1);
    const fin2=fin1.clone(); fin2.position.x=-0.09; fin2.rotation.z=0.4; g.add(fin2);
  }
  if(w.chargeTime>0){
    chargeGlowMesh=new THREE.Mesh(new THREE.SphereGeometry(0.09,12,10),new THREE.MeshBasicMaterial({color:0xffd166,transparent:true,opacity:0}));
    chargeGlowMesh.position.set(0,0.035,-0.85); g.add(chargeGlowMesh);
  } else chargeGlowMesh=null;
  muzzleFlash=new THREE.Group();
  const mfMat=new THREE.MeshBasicMaterial({color:0xffdd88,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending,depthWrite:false});
  const mf1=new THREE.Mesh(new THREE.ConeGeometry(0.11,0.42,6),mfMat); mf1.rotation.x=-Math.PI/2; mf1.position.z=-0.2; muzzleFlash.add(mf1);
  const mf2=new THREE.Mesh(new THREE.SphereGeometry(0.1,8,6),mfMat); muzzleFlash.add(mf2);
  muzzleFlash.position.set(0,0.035,isProj?-1.18:-0.9);
  muzzleFlash.visible=false; g.add(muzzleFlash);
  muzzleLight=new THREE.PointLight(0xffcc66,0,7,1.8); muzzleLight.position.copy(muzzleFlash.position); g.add(muzzleLight);
  vmGlow=accMat;
  viewmodel=g;
  camera.add(g);
}
function removeViewmodel(){
  if(viewmodel){ camera.remove(viewmodel); viewmodel=null; }
  muzzleFlash=null; muzzleLight=null; chargeGlowMesh=null;
}
let muzzleUntil=0;
function triggerMuzzle(){
  if(viewmodel&&muzzleFlash){ muzzleFlash.visible=true; muzzleFlash.rotation.z=Math.random()*Math.PI; muzzleUntil=performance.now()+45; if(muzzleLight)muzzleLight.intensity=14; }
}
let vmBobPhase=0, landDip=0, prevGrounded=true, prevVelY=0;
function updateViewmodel(dt,localPlayer,inp){
  if(!viewmodel||!localPlayer) return;
  const hs=Math.hypot(localPlayer.vel.x,localPlayer.vel.z);
  if(localPlayer.grounded&&hs>0.8) vmBobPhase+=dt*hs*1.35;
  const bobY=Math.sin(vmBobPhase*2)*0.016*clamp(hs/7,0,1.4);
  const bobX=Math.cos(vmBobPhase)*0.012*clamp(hs/7,0,1.4);
  vmKick+=(0-vmKick)*Math.min(1,dt*11);
  const reloading=localPlayer.reloadT>0;
  const chargeP=localPlayer.char.weapon.chargeTime>0&&localPlayer.charging?clamp(localPlayer.chargeT/localPlayer.char.weapon.chargeTime,0,1):0;
  viewmodel.position.set(0.44+bobX,-0.42+bobY+(reloading?-0.09:0)+landDip*0.12,-0.72+vmKick);
  viewmodel.rotation.set(reloading?0.55:vmKick*1.8+chargeP*0.12,bobX*1.4,chargeP*0.2);
  if(chargeGlowMesh){
    chargeGlowMesh.material.opacity=chargeP*0.95;
    const s=0.5+chargeP*1.5; chargeGlowMesh.scale.set(s,s,s);
    chargeGlowMesh.material.color.setHex(chargeP>=1?0xff5ad2:0xffd166);
  }
  if(muzzleFlash&&performance.now()>muzzleUntil){ muzzleFlash.visible=false; if(muzzleLight)muzzleLight.intensity=0; }
  if(muzzleLight&&muzzleLight.intensity>0) muzzleLight.intensity*=Math.exp(-dt*22);
  void inp;
}

// ---------- управление ----------
const keys=new Set();
let mouseFire=false;
let pending={jumpPressed:false,fireReleased:false,ability:false,ult:false,melee:false,dash:false};
let yaw=0,pitch=0, recoilYaw=0;
let pointerLocked=false;
function lockPointer(){
  try{ const p=renderer.domElement.requestPointerLock({unadjustedMovement:true}); if(p&&p.catch)p.catch(()=>{ try{renderer.domElement.requestPointerLock();}catch(e){} }); }
  catch(e){ try{ renderer.domElement.requestPointerLock(); }catch(e2){} }
}
document.addEventListener('pointerlockchange',()=>{
  pointerLocked=document.pointerLockElement===renderer.domElement;
  if(!pointerLocked){
    mouseFire=false;
    if(S.screen==='match'&&!S.endShown&&S.match.game&&!S.match.game.finished&&S._wasLocked){
      openPause();
    }
  } else {
    S._wasLocked=true;
    if(S.screen==='match'){ $('pauseMenu').classList.add('hidden'); S.paused=false; }
  }
});
renderer.domElement.addEventListener('click',()=>{
  audio.init();
  if(S.screen==='match'&&!pointerLocked&&!S.endShown) lockPointer();
});
document.addEventListener('mousemove',(e)=>{
  if(!pointerLocked||S.screen!=='match') return;
  const s=0.0021*settings.sens;
  yaw-=e.movementX*s;
  pitch-=e.movementY*s;
  pitch=clamp(pitch,-1.45,1.45);
});
document.addEventListener('mousedown',(e)=>{
  if(S.screen!=='match'||S.paused) return;
  if(!pointerLocked) return;
  if(e.button===0){ mouseFire=true; }
  else if(e.button===2){ pending.ability=true; }
});
document.addEventListener('mouseup',(e)=>{
  if(e.button===0){ if(mouseFire){ pending.fireReleased=true; } mouseFire=false; }
});
document.addEventListener('contextmenu',e=>{ if(S.screen==='match') e.preventDefault(); });
addEventListener('keydown',(e)=>{
  if(e.target&&(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)&&e.code!=='Escape')) return;
  keys.add(e.code);
  if(S.screen==='match'){
    if(['Space','KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(e.code)) e.preventDefault();
    if(!e.repeat){
      if(e.code==='Space') pending.jumpPressed=true;
      if(e.code==='KeyQ') pending.ability=true;
      if(e.code==='KeyE') pending.ult=true;
      if(e.code==='KeyF') pending.melee=true;
      if(e.code==='ShiftLeft'||e.code==='ShiftRight') pending.dash=true;
      if(e.code==='KeyR'){ const p=S.match.game&&S.match.game.localPlayer; if(p&&S.match.game.authoritative){ /* перезарядка вызывается ниже через inp */ S._reloadPressed=true; } else S._reloadPressed=true; }
    }
  }
});
addEventListener('keyup',(e)=>{ keys.delete(e.code); });
addEventListener('blur',()=>{ keys.clear(); mouseFire=false; });
function buildLocalInput(){
  const inp=emptyInput();
  if(S.paused||S.screen!=='match'){ return inp; }
  inp.fwd=(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0);
  inp.strafe=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0);
  inp.jump=keys.has('Space');
  inp.jumpPressed=pending.jumpPressed;
  inp.down=keys.has('KeyC')||keys.has('ControlLeft');
  inp.fire=mouseFire;
  inp.fireReleased=pending.fireReleased;
  inp.fireHeldNow=mouseFire;
  inp.ability=pending.ability;
  inp.ult=pending.ult;
  inp.melee=pending.melee;
  inp.dash=pending.dash;
  inp.reload=!!S._reloadPressed; S._reloadPressed=false;
  inp.yaw=yaw; inp.pitch=pitch;
  pending={jumpPressed:false,fireReleased:false,ability:false,ult:false,melee:false,dash:false};
  return inp;
}
function consumeHostInput(rec){
  if(!rec) return emptyInput();
  const inp={...rec.inp};
  if(rec.seq!==rec.lastSeq){
    rec.lastSeq=rec.seq;
  } else {
    inp.jumpPressed=false; inp.fireReleased=false; inp.ability=false; inp.ult=false; inp.melee=false; inp.dash=false;
  }
  return inp;
}

// ---------- события игры -> эффекты ----------
function V3(o){ if(!o) return new THREE.Vector3(); if(o.isVector3) return o; return new THREE.Vector3(o.x||0,o.y||0,o.z||0); }
function localPlayerObj(){ return S.match.game?(S.match.game.localPlayer||S.match.game.playersById.get(S.myId)):null; }
function nameOf(id){ return nameById.get(id)||id||'—'; }
function distToLocal(pos){
  const lp=localPlayerObj(); if(!lp) return 999;
  return lp.eye(new THREE.Vector3()).distanceTo(V3(pos));
}
let dmgFlash=0, shakeAmt=0, hitmarkTimer=null;
function handleGameEvents(events){
  const lp=localPlayerObj();
  const localId=S.myId;
  for(const ev of events){
    switch(ev.type){
      case 'tracer': fx.tracer(V3(ev.a),V3(ev.b),ev.color,ev.width,ev.life); break;
      case 'shot': {
        const mine=ev.pid===localId;
        if(mine){ triggerMuzzle(); vmKick+=0.045; if(lp) lp.recoil=Math.min(0.07,(lp.recoil||0)+0.011); audio.shoot(ev.kind==='hitscan'?(lp&&lp.char.weapon.tracerW>0.09?'rail':'hitscan'):ev.kind,true); }
        else if(distToLocal(ev.pos)<38) audio.shoot(ev.kind,false);
        break;
      }
      case 'explosion': {
        const p=V3(ev.pos); fx.explosion(p,ev.color,ev.radius,ev.big);
        const d=distToLocal(p);
        audio.explosion(ev.big,d<30);
        if(d<20) shakeAmt+=clamp(1-d/20,0,1)*(ev.big?0.55:0.32);
        break;
      }
      case 'trail': fx.trail(V3(ev.pos),ev.color,2,0.9,0.32,0.13); break;
      case 'spark': fx.burst(V3(ev.pos),ev.color,6,3.2,0.3,0.10,-4); break;
      case 'jump': if(ev.pid===localId) audio.jump(); break;
      case 'jumpPad': { const p=V3(ev.pos); fx.ring(p,0x33e8ff,3,0.4); if(ev.pid===localId) audio.dash(); } break;
      case 'dashFx': fx.burst(V3(ev.pos),0x9fd8ff,10,3.5,0.35,0.13,0); if(ev.pid===localId) audio.dash(); else if(distToLocal(ev.pos)<25) audio.dash(); break;
      case 'blinkFx': fx.burst(V3(ev.from),0xff7ac8,16,4,0.45,0.15,0); fx.burst(V3(ev.to),0x7fd4ff,16,4,0.45,0.15,0); if(ev.pid===localId) audio.blink(); break;
      case 'smoke': fx.burst(V3(ev.pos),0xbfc8d8,20,2.6,0.85,0.32,1.5); break;
      case 'abilityFx': {
        const p=ev.pos?V3(ev.pos):(lp?lp.torso(new THREE.Vector3()):new THREE.Vector3());
        fx.burst(p,0xffd166,12,3.4,0.45,0.14,0);
        if(ev.pid===localId) audio.dash();
        break;
      }
      case 'waveFx': { const p=V3(ev.pos); fx.ring(p,ev.color||0x5fe8ff,7,0.5); fx.burst(p,ev.color||0x5fe8ff,22,7,0.5,0.18,0); if(ev.pid===localId) audio.explosion(true,true); } break;
      case 'beamStrike': { const p=V3(ev.pos); fx.beam(new THREE.Vector3(p.x,p.y+17,p.z),p.clone(),ev.color,ev.width,0.3); } break;
      case 'slashFx': fx.burst(V3(ev.pos),0xff7ac8,16,5,0.4,0.16,0); if(distToLocal(ev.pos)<25) audio.dash(); break;
      case 'zoneSpawn': { const p=V3(ev.pos); fx.ring(p,ev.kind==='blackout'?0x7a3cff:0x4dc3ff,ev.radius,0.7); } break;
      case 'zoneDie': fx.burst(V3(ev.pos),0x9fd8ff,14,4,0.5,0.16,0); break;
      case 'turretSpawn': fx.burst(V3(ev.pos),0x7fd4ff,14,3,0.5,0.14,2); if(ev.pid===localId||ev.ownerId===localId) audio.pickup(); break;
      case 'turretDie': fx.explosion(V3(ev.pos),0x7fd4ff,2.4,false); break;
      case 'shieldBreak': fx.burst(V3(ev.pos),0x6fd3ff,16,4.5,0.45,0.15,0); if(ev.pid===localId) audio.hit(); break;
      case 'chargeStart': if(ev.pid===localId) audio.chargeShot(); break;
      case 'reloadStart': if(ev.pid===localId) audio.reload(); break;
      case 'reloadDone': if(ev.pid===localId) audio.tone(660,0.08,'square',0.12); break;
      case 'meleeSwing': if(ev.pid===localId) audio.noise(0.12,0.12,2400); break;
      case 'hit': {
        if(ev.attackerId===localId&&ev.victimId!==localId){
          const hm=$('hitmarker');
          hm.classList.remove('show','kill'); void hm.offsetWidth;
          if(ev.killed) hm.classList.add('kill');
          hm.classList.add('show');
          clearTimeout(hitmarkTimer); hitmarkTimer=setTimeout(()=>hm.classList.remove('show'),260);
          if(ev.killed) audio.kill(); else audio.hit();
        }
        if(ev.victimId===localId){
          dmgFlash=Math.min(1,dmgFlash+0.55);
          shakeAmt+=0.12;
          audio.hurt();
        }
        break;
      }
      case 'heal': fx.healSparkle(V3(ev.pos)); if(ev.pid===localId) audio.pickup(); break;
      case 'pickup': {
        fx.burst(V3(ev.pos),0xffd166,18,4,0.55,0.16,3);
        if(ev.pid===localId){ audio.pickup(); const names={health:'❤️ +Здоровье',armor:'🛡️ +Броня',damage:'⚔️ Урон ×1.5!',speed:'💨 Скорость ×1.35!'}; announceSub(names[ev.kind]||'Бонус!',1400); }
        break;
      }
      case 'kill': {
        addFeed(`${escapeHtml(nameOf(ev.killerId))} <span class="wpn">[${escapeHtml(ev.weaponName||'')}]</span> ➜ ${escapeHtml(nameOf(ev.victimId))}`,ev.suicide);
        if(ev.killerId===localId&&!ev.suicide){ announceSub('💥 Фраг!',1200); }
        break;
      }
      case 'pointCapture': {
        const teamName=S.match.config.formatKind==='ffa'?'':(ev.team===0?'🔵 Синяя команда':ev.team===1?'🔴 Красная команда':'');
        announce(`ТОЧКА ${ev.pointId} — ${ev.team===0?'СИНИЕ':ev.team===1?'КРАСНЫЕ':'?'}`,teamName+' захватила точку · +5 очков',2400);
        audio.capture(); fx.ring(V3(ev.pos),ev.team===0?0x2f7bff:0xff4d6d,7,0.8);
        break;
      }
      case 'flagPickup': {
        if(ev.pid===localId) announce('🏴 ВЫ НЕСЁТЕ ФЛАГ!', 'Донесите его на свою базу!',2600);
        else announceSub(`🏴 ${nameOf(ev.pid)} украл флаг!`,2000);
        audio.alarm();
        break;
      }
      case 'flagCapture': {
        announce(ev.team===(lp?lp.team:-1)?'🏆 ФЛАГ ДОСТАВЛЕН! +2':'Флаг доставлен врагам',nameOf(ev.pid),2600);
        audio.capture();
        break;
      }
      case 'flagReturn': announceSub(`🏴 Флаг команды ${ev.team===0?'🔵':'🔴'} возвращён на базу`,1800); audio.pickup(); break;
      case 'flagDrop': fx.ring(V3(ev.pos),0xffe14d,3,0.5); break;
      case 'orbPickup': {
        if(ev.pid===localId) announce('🔮 ЯДРО У ВАС!','+1 очко в секунду. Покажите всем!',2400);
        else announceSub(`🔮 ${nameOf(ev.pid)} держит Ядро!`,1800);
        audio.alarm();
        break;
      }
      case 'orbDrop': announceSub('🔮 Ядро выпало!',1500); break;
      case 'ultReady': if(ev.pid===localId){ audio.ultReady(); announceSub('🌟 УЛЬТИМЕЙТ ГОТОВ — нажмите E!',2600); } break;
      case 'ultCast': {
        if(ev.pid===localId) audio.ultCast();
        const p=S.match.game?S.match.game.playersById.get(ev.pid):null;
        if(p&&(ev.pid===localId||distToLocal(p.pos)<45)) announceSub(`🌟 ${escapeHtml(p.name)}: ${escapeHtml(p.char.ult.name)}`,2200);
        break;
      }
      case 'matchEnd': {
        S.pendingEndAt=performance.now()+1500;
        break;
      }
    }
  }
}
let feedTimerMap=new WeakMap();
function addFeed(html,suicide){
  const feed=$('killfeed');
  const item=document.createElement('div');
  item.className='feedItem';
  item.innerHTML=suicide?`💀 ${html}`:html;
  feed.prepend(item);
  while(feed.children.length>6) feed.removeChild(feed.lastChild);
  setTimeout(()=>{ item.style.opacity='0.35'; },3600);
  setTimeout(()=>{ item.remove(); },5600);
}

// ---------- HUD ----------
function setAbilityIcons(lp){
  if(!lp) return;
  $('abQ').querySelector('.abIcon').textContent=ABILITY_ICONS[lp.char.ability.type]||'✨';
  $('abQ').querySelector('.abName').textContent=lp.char.ability.name;
  $('abUlt').querySelector('.abName').textContent=lp.char.ult.name;
  $('weaponName').textContent='🔫 '+lp.char.weapon.name;
  $('pcAvatar').textContent=CHAR_ICONS[lp.char.id]||'♪';
  $('pcName').textContent=lp.name;
}
function updateHUDStatic(){ /* заполняется в updateHUD каждый кадр */ }
let platesMap=new Map();
function buildPlates(game){
  clearPlates();
  const cont=$('plates');
  for(const p of game.players){
    if(p.id===S.myId) continue;
    const el=document.createElement('div');
    el.className='nameplate';
    el.innerHTML=`<div class="npName"></div><div class="npBar"><div class="npFill"></div></div><div class="npDist"></div>`;
    cont.appendChild(el);
    platesMap.set(p.id,el);
  }
}
function clearPlates(){ platesMap.forEach(el=>el.remove()); platesMap.clear(); const c=$('plates'); if(c)c.innerHTML=''; }
function updateHUD(dt){
  const game=S.match.game; if(!game) return;
  const lp=game.localPlayer||game.playersById.get(S.myId);
  if(!lp) return;
  $('pcName').textContent=lp.name;
  $('pcAvatar').textContent=CHAR_ICONS[lp.char.id]||'♪';
  const hpPct=clamp(lp.hp/lp.maxHp*100,0,100);
  const hpFill=$('hpFill');
  hpFill.style.width=hpPct+'%';
  hpFill.classList.toggle('low',hpPct<35);
  $('shieldFill').style.width=clamp(lp.shieldHp/lp.maxHp*100,0,60)+'%';
  $('hpText').textContent=Math.max(0,Math.ceil(lp.hp))+(lp.shieldHp>2?` +${Math.ceil(lp.shieldHp)}`:'');
  // оружие
  const w=lp.char.weapon;
  $('ammoText').textContent=lp.reloadT>0?'——':String(lp.ammo);
  $('ammoText').classList.toggle('low',lp.ammo<=Math.max(1,w.mag*0.25)||lp.reloadT>0);
  $('reloadHint').classList.toggle('hidden',!(lp.reloadT>0));
  $('weaponName').textContent='🔫 '+w.name;
  // способности
  const qCd=clamp((lp.abilityCd||0)/lp.char.ability.cd*100,0,100);
  $('abQ').querySelector('.abCd').style.height=qCd+'%';
  $('abQ').classList.toggle('ready',!(lp.abilityCd>0));
  const dCd=clamp((lp.dashCdT||0)/1.15*100,0,100);
  $('abDash').querySelector('.abCd').style.height=dCd+'%';
  $('abDash').classList.toggle('ready',!(lp.dashCdT>0));
  const uPct=clamp(lp.ultEnergy,0,100);
  const ultBox=$('abUlt');
  ultBox.querySelector('.ultFill').style.height=uPct+'%';
  ultBox.querySelector('.abCd').style.height='0%';
  ultBox.classList.toggle('full',uPct>=100);
  ultBox.classList.toggle('ready',uPct>=100);
  $('abMelee').style.opacity=(lp.meleeCd>0)?0.45:1;
  // бафы
  const buffs=[];
  if(lp.buffDamageT>0)buffs.push('⚔️ Урон');
  if(lp.buffSpeedT>0)buffs.push('💨 Скорость');
  if(lp.thrillT>0)buffs.push('🔥 THRILL');
  if(lp.railBuffT>0)buffs.push('⚡ Рейл+');
  if(lp.eleganceT>0)buffs.push('👑 Элегантность');
  if(lp.flyT>0)buffs.push('🚀 Полёт');
  if(lp.glideT>0)buffs.push('🪽 Глайд');
  if(lp.laserT>0)buffs.push('🌈 ГИПЕРЛАЗЕР');
  $('buffs').innerHTML=buffs.map(b=>`<span class="buffChip">${b}</span>`).join('');
  // таймер и счёт
  const tl=game.timeLimit>0?game.timeLeft:-1;
  $('matchTimer').textContent=fmtTime(tl);
  $('matchTimer').classList.toggle('low',tl>=0&&tl<31);
  let leftTxt='',rightTxt='',obj='';
  if(game.formatKind==='team'){
    leftTxt=game.teamScore[0]; rightTxt=game.teamScore[1];
    const lpTeam=lp.team;
    $('scoreLeft').style.background=lpTeam===0?'':'linear-gradient(180deg,#5ea8ff,#2f7bff)';
    if(game.mode==='dom'){
      obj=game.points.map(pt=>`${pt.id}:${pt.owner===0?'🔵':pt.owner===1?'🔴':'⚪'}${pt.capTeam>=0&&pt.owner!==pt.capTeam?'('+Math.round(pt.cap*100)+'%)':''}`).join(' ');
    } else if(game.mode==='ctf'){
      obj=game.flags.map(f=>f.state==='home'?`🏴 ${f.team===0?'🔵':'🔴'} на базе`:f.state==='carried'?`🏴 ${f.team===0?'🔵':'🔴'} у ${nameOf(f.carrierId)}`:`🏴 ${f.team===0?'🔵':'🔴'} выронен`).join(' · ');
    } else if(game.mode==='orb'){
      obj=game.orb.carrierId?`🔮 держит ${nameOf(game.orb.carrierId)}`:'🔮 Ядро свободно';
    }
  } else {
    leftTxt=lp.score;
    const leader=[...game.players].sort((a,b)=>b.score-a.score)[0];
    rightTxt=leader&&leader.id!==lp.id?leader.score:lp.score;
    if(game.mode==='orb') obj=game.orb.carrierId?`🔮 держит ${nameOf(game.orb.carrierId)}`:'🔮 Ядро свободно';
    else if(game.mode==='dm') obj=leader?`👑 лидирует ${leader.name}`:'';
  }
  $('scoreLeft').textContent=leftTxt;
  $('scoreRight').textContent=rightTxt;
  $('objectiveText').textContent=obj;
  // носитель
  const badge=$('carrierBadge');
  if(lp.carryingFlag!==null&&lp.carryingFlag!==undefined){ badge.textContent='🏴 Несите флаг на свою базу!'; badge.classList.remove('hidden'); }
  else if(lp.carryingOrb){ badge.textContent='🔮 Вы держите Ядро · +1/сек'; badge.classList.remove('hidden'); }
  else badge.classList.add('hidden');
  // прицел и спред
  const hs=Math.hypot(lp.vel.x,lp.vel.z);
  const sp=7+hs*0.55+(lp.fireCd>0.05?4:0)-(lp.charging?3:0);
  $('crosshair').style.setProperty('--sp',clamp(sp,5,20)+'px');
  // заряд
  const ring=$('chargeRing');
  if(w.chargeTime>0&&lp.charging){
    const power=clamp(lp.chargeT/w.chargeTime,0,1);
    ring.style.opacity=1;
    $('chargeCircle').style.strokeDashoffset=String(163.4*(1-power));
    $('chargeCircle').style.stroke=power>=1?'#ff5ad2':'#ffd166';
  } else ring.style.opacity=0;
  // респаун
  const ro=$('respawnOverlay');
  if(!lp.alive){
    ro.classList.remove('hidden');
    let rt=lp.respawnT;
    if(!game.authoritative){ const since=(performance.now()-S.clientDeathAt)/1000; rt=Math.max(0,2.6-since); }
    $('respawnTimer').textContent=Math.ceil(rt);
  } else ro.classList.add('hidden');
  // эффекты скорости/урона
  dmgFlash=Math.max(0,dmgFlash-dt*1.8);
  const lowHp=lp.alive&&lp.hp/lp.maxHp<0.35?(0.35+Math.sin(performance.now()/180)*0.12):0;
  $('dmgVignette').style.opacity=clamp(dmgFlash*0.85+lowHp,0,1);
  $('speedFx').style.opacity=clamp((hs-12)/16,0,0.85);
  // миникарта + таблички (раз в кадр — ок)
  drawMinimap(game,lp);
  updatePlates(game,lp);
}
function drawMinimap(game,lp){
  const cv=$('minimap'); if(!cv) return;
  const ctx=cv.getContext('2d');
  const W=cv.width,H=cv.height;
  ctx.clearRect(0,0,W,H);
  const half=game.half||30;
  const sx=W/(half*2), sz=H/(half*2);
  const X=x=>(x+half)*sx, Z=z=>(z+half)*sz;
  ctx.fillStyle='rgba(127,212,255,0.13)';
  for(const b of game.boxes){
    if(b.min.y<0) continue;
    const h=b.max.y-b.min.y;
    ctx.fillStyle=h>4?'rgba(255,255,255,0.28)':'rgba(255,255,255,0.13)';
    ctx.fillRect(X(b.min.x),Z(b.min.z),(b.max.x-b.min.x)*sx,(b.max.z-b.min.z)*sz);
  }
  // точки
  ctx.font='bold 13px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
  for(const pt of game.points||[]){
    ctx.fillStyle=pt.owner===0?'#5ea8ff':pt.owner===1?'#ff7d9c':'#ffffff';
    ctx.beginPath(); ctx.arc(X(pt.pos.x),Z(pt.pos.z),9,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#123a7a'; ctx.fillText(pt.id,X(pt.pos.x),Z(pt.pos.z)+0.5);
  }
  // флаги и ядро
  for(const f of game.flags||[]){
    const pos=f.state==='carried'?(game.playersById.get(f.carrierId)?.pos):(f.state==='dropped'?f.dropPos:f.home);
    if(!pos) continue;
    ctx.fillStyle=f.state==='dropped'?'#ffd166':(f.team===0?'#5ea8ff':'#ff7d9c');
    ctx.beginPath(); ctx.arc(X(pos.x),Z(pos.z),5,0,Math.PI*2); ctx.fill();
  }
  if(game.mode==='orb'){
    ctx.fillStyle=`hsl(${Math.floor(performance.now()/30)%360} 95% 65%)`;
    ctx.beginPath(); ctx.arc(X(game.orb.pos.x),Z(game.orb.pos.z),5.5,0,Math.PI*2); ctx.fill();
  }
  // игроки
  for(const p of game.players){
    if(!p.alive) continue;
    const me=p.id===lp.id;
    const ally=game.formatKind==='team'?(p.team===lp.team):me;
    ctx.fillStyle=me?'#ffd166':ally?'#5ea8ff':'#ff5a7a';
    ctx.beginPath(); ctx.arc(X(p.pos.x),Z(p.pos.z),me?5:4,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,.85)'; ctx.lineWidth=1.4; ctx.stroke();
  }
  // направление взгляда
  const fwd=forwardVec(lp.yaw,0,new THREE.Vector3());
  ctx.strokeStyle='#ffd166'; ctx.lineWidth=2.5;
  ctx.beginPath(); ctx.moveTo(X(lp.pos.x),Z(lp.pos.z));
  ctx.lineTo(X(lp.pos.x)+fwd.x*16,Z(lp.pos.z)+fwd.z*16); ctx.stroke();
}
const _projV=new THREE.Vector3();
function updatePlates(game,lp){
  for(const p of game.players){
    const el=platesMap.get(p.id); if(!el) continue;
    if(!p.alive){ el.style.opacity=0; continue; }
    _projV.set(p.pos.x,p.pos.y+2.35,p.pos.z).project(camera);
    const dist=p.pos.distanceTo(lp.pos);
    if(_projV.z>1||_projV.z<-1||dist>60||dist<2.2){ el.style.opacity=0; continue; }
    const x=(_projV.x*0.5+0.5)*innerWidth, y=(-_projV.y*0.5+0.5)*innerHeight;
    el.style.opacity=clamp(1.3-dist/70,0.25,1);
    el.style.left=x+'px'; el.style.top=y+'px';
    const ally=game.formatKind==='team'&&p.team===lp.team;
    el.className='nameplate '+(ally?'ally':'foe');
    el.querySelector('.npName').textContent=nameOf(p.id);
    el.querySelector('.npFill').style.width=clamp(p.hp/p.maxHp*100,0,100)+'%';
    el.querySelector('.npDist').textContent=Math.round(dist)+'м';
  }
}

// ---------- пауза / финал ----------
function openPause(){
  S.paused=true;
  $('pauseSub').textContent=S.role==='host'?'Онлайн-матч: пауза остановит игру для всех':'Archive Strike · '+(S.match.config?(MODE_BY_ID[S.match.config.mode]?.name||''):'');
  $('pauseMenu').classList.remove('hidden');
}
function closePause(){
  S.paused=false;
  $('pauseMenu').classList.add('hidden');
}
function showEndScreen(){
  const game=S.match.game; if(!game) return;
  S.endShown=true;
  document.exitPointerLock&&document.exitPointerLock();
  audio.stopMusic();
  const lp=localPlayerObj();
  let title='МАТЧ ОКОНЧЕН', cls='', sub='';
  const w=game.winner;
  if(!w||w.draw){ title='НИЧЬЯ!'; sub='Силы оказались равны — сэнсеи, реванш?'; }
  else if(w.team!==undefined){
    const myTeam=lp?lp.team:-1;
    if(w.team===myTeam){ title='ПОБЕДА!'; sub='🎉 Ваша команда — чемпионы Шале!'; audio.win(); audio.playGacha(); }
    else { title='ПОРАЖЕНИЕ'; cls='lose'; sub='В следующий раз повезёт, сэнсей. Реванш?'; audio.lose(); }
    sub+=` Счёт ${game.teamScore[0]} : ${game.teamScore[1]}`;
  } else if(w.id){
    const winner=game.playersById.get(w.id);
    if(w.id===S.myId){ title='ПОБЕДА!'; sub='👑 Вы — чемпион(ка) арены!'; audio.win(); audio.playGacha(); }
    else { title='ПОБЕДИЛ '+((winner?winner.name:'—')).toUpperCase(); cls='lose'; sub='Попробуйте реванш — вдруг повезёт?'; audio.lose(); }
  }
  const nm=$('endTitle'); nm.textContent=title; nm.className=cls;
  $('endSubtitle').textContent=sub;
  const sorted=[...game.players].sort((a,b)=>(b.score-a.score)||(b.kills-a.kills)||a.deaths-b.deaths);
  const tbody=$('endScores'); tbody.innerHTML='';
  sorted.forEach((p,i)=>{
    const tr=document.createElement('tr');
    if(p.id===S.myId) tr.className='me';
    if((w&&w.id===p.id)||(w&&w.team!==undefined&&p.team===w.team&&game.formatKind==='team')) tr.classList.add('winnerRow');
    const ch=p.char;
    tr.innerHTML=`<td>${i+1}</td><td>${escapeHtml(p.name)}${p.isBot?' 🤖':''}${p.id===S.myId?' (Вы)':''}</td><td>${CHAR_ICONS[ch.id]||'♪'} ${escapeHtml(ch.base)} · ${escapeHtml(ch.costume)}</td><td>${p.kills}</td><td>${p.deaths}</td><td>${p.score}</td>`;
    tbody.appendChild(tr);
  });
  $('btnRematch').style.display=isHostRole()?'':'none';
  $('btnRematch').textContent=S.role==='offline'?'🔁 Ещё матч':'🔁 Реванш';
  $('endScreen').classList.remove('hidden');
  S._wasLocked=false;
}

// ---------- главный цикл ----------
const clock=new THREE.Clock();
let hostAcc=0, snapshotT=0, inputSendT=0, inputSeq=0;
let pendingNetFx=[];
let fovKick=0;
const HOST_STEP=1/60;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(0.05,clock.getDelta());
  const t=clock.elapsedTime;
  // таймаут подключения клиента
  if(S.joining&&S._joinStartedAt&&performance.now()-S._joinStartedAt>14000){
    S.joining=false; S._joinStartedAt=0;
    toast('Не удалось подключиться к комнате. Проверьте код и что хост ещё в игре.',4500);
    setJoinStatus('Таймаут: комната не ответила.');
    if(S.screen==='lobby') setScreen('menu');
    if(S.transport){ S.transport.close(); S.transport=null; S.role=null; }
  }
  // быстрая игра: автостарт хоста
  if(S.role==='host'&&S.screen==='lobby'&&S.quickStartAt&&performance.now()>S.quickStartAt&&!S._quickStarted){
    S._quickStarted=true;
    for(const s of S.lobby.slots){ if(s.kind==='empty') addBotToSlot(s,S.lobby.botDiff); }
    broadcastLobby();
    toast('⚡ Быстрая игра: добираем ботов и стартуем!');
    startMatchFromLobby();
  }
  if(S.screen==='match'&&S.match.game){
    const game=S.match.game;
    const lp=game.localPlayer||game.playersById.get(S.myId);
    if(!S.paused){
      if(game.authoritative){
        hostAcc+=dt;
        // строим инпут только когда будет шаг симуляции, иначе на 120+ Гц «съедались» бы нажатия
        if(hostAcc>=HOST_STEP){
          const inp=buildLocalInput();
          const inputs={};
          if(lp) inputs[lp.id]=inp;
          if(S.role==='host'){
            for(const [slotId,peerId] of S.slotToPeer){
              const rec=S.inputsByPeer.get(peerId);
              if(rec) inputs[slotId]=consumeHostInput(rec);
            }
          }
          let guard=0;
          while(hostAcc>=HOST_STEP&&guard++<5){
            game.step(HOST_STEP,inputs);
            hostAcc-=HOST_STEP;
            const evs=game.drainEvents();
            if(evs.length){ handleGameEvents(evs); if(S.role==='host') pendingNetFx.push(...evs); }
          }
          if(hostAcc>HOST_STEP*5) hostAcc=0;
        }
        // синхронизация вида локального игрока (хост может быть и ботом? нет)
        if(lp){ yaw=lp.yaw; pitch=lp.pitch; }
        // снапшот клиентам 15 Гц
        if(S.role==='host'&&S.transport){
          snapshotT+=dt;
          if(snapshotT>=1/15){
            snapshotT=0;
            const snap=game.buildSnapshot(pendingNetFx);
            pendingNetFx=[];
            S.transport.broadcast(snap);
          }
        }
      } else {
        // клиент: предсказание + отправка инпутов
        const inp=buildLocalInput();
        // yaw/pitch клиента — источник правды для его же локального игрока
        if(lp){ lp.yaw=yaw; lp.pitch=pitch; }
        game.clientStep(Math.min(dt,0.033),inp);
        if(lp){ /* не затираем yaw хостом — клиентский обзор важнее */ }
        inputSendT+=dt;
        if(inputSendT>=1/30&&S.transport){
          inputSendT=0; inputSeq++;
          S.transport.sendTo('host',{type:'input',inp,seq:inputSeq});
        }
        // локальные события предсказания (прыжок и т.д.)
        const evs=game.drainEvents();
        if(evs.length) handleGameEvents(evs);
      }
    }
    // конец матча
    if(game.finished&&!S.endShown&&!S.pendingEndAt) S.pendingEndAt=performance.now()+1400;
    if(S.pendingEndAt&&performance.now()>=S.pendingEndAt&&!S.endShown){
      S.pendingEndAt=0; showEndScreen();
    }
    // смерть клиента — запомнить момент
    if(lp&&!lp.alive&&game.authoritative===false&&!S._wasDead){ S._wasDead=true; S.clientDeathAt=performance.now(); }
    if(lp&&lp.alive) S._wasDead=false;
    // визуал мира
    if(!S.paused) game.updateVisuals(dt,t);
    if(S.match.mapData&&S.match.mapData.decoAnimated){ for(const fn of S.match.mapData.decoAnimated){ try{fn(t,dt);}catch(e){} } }
    fx.update(dt);
    // камера
    if(lp){
      const groundedNow=lp.grounded;
      if(!prevGrounded&&groundedNow){ landDip=Math.min(1,Math.abs(prevVelY)*0.05); audio.noise(0.08,0.10,500); }
      prevGrounded=groundedNow;
      if(lp.vel.y!==undefined) prevVelY=lp.vel.y;
      landDip*=Math.exp(-dt*7);
      const hs=Math.hypot(lp.vel.x,lp.vel.z);
      if(lp.grounded&&hs>1) vmBobPhase+=dt*hs*1.3;
      const headBob=lp.grounded?Math.sin(vmBobPhase*2)*0.035*clamp(hs/8,0,1.3):0;
      const slideLower=keys.has('KeyC')&&lp.grounded&&hs>4?-0.32:0;
      const eyeY=lp.pos.y+1.58+headBob+slideLower-landDip*0.14;
      if(lp.alive||game.finished){
        camera.position.set(lp.pos.x,eyeY,lp.pos.z);
        const usePitch=pitch+(lp.recoil||0);
        camera.rotation.set(usePitch,yaw+(lp.recoilYaw||0),clamp(-(keys.has('KeyA')?1:0)+(keys.has('KeyD')?1:0),-1,1)*-0.012);
        if(lp.recoil) lp.recoil*=Math.exp(-dt*9);
      } else {
        // камера смерти: круг над телом
        const a=t*0.7;
        camera.position.set(lp.pos.x+Math.sin(a)*7,lp.pos.y+4.5,lp.pos.z+Math.cos(a)*7);
        camera.lookAt(lp.pos.x,lp.pos.y+0.8,lp.pos.z);
      }
      // FOV-кик от скорости/дэша
      const targetFov=settings.fov+clamp((hs-11)*0.9,0,9)+(lp.dashCdT>1.0?3:0);
      if(Math.abs(camera.fov-targetFov)>0.05){ camera.fov+=(targetFov-camera.fov)*Math.min(1,dt*8); camera.updateProjectionMatrix(); }
      updateViewmodel(dt,lp,buildLocalInputPeek());
      if(viewmodel) viewmodel.visible=lp.alive&&!game.finished;
    }
    updateHUD(dt);
    renderer.render(scene,camera);
    return;
  }
  // меню / лобби: орбитальная сцена-витрина
  const ang=t*0.14;
  const R=9.2;
  camera.position.set(Math.sin(ang)*R,3.4+Math.sin(t*0.35)*0.5,Math.cos(ang)*R);
  camera.lookAt(0,1.75,0);
  if(Math.abs(camera.fov-settings.fov)>0.1){ camera.fov=settings.fov; camera.updateProjectionMatrix(); }
  if(showcaseAvatar){
    showcaseAvatar.outer.position.set(0,1.2,0);
    showcaseAvatar.outer.rotation.y=Math.atan2(camera.position.x,camera.position.z)+Math.sin(t*0.6)*0.12;
    showcaseAvatar.update(dt,{speed:0,t});
  }
  if(stageData&&stageData.decoAnimated){ for(const fn of stageData.decoAnimated){ try{fn(t,dt);}catch(e){} } }
  fx.update(dt);
  renderer.render(scene,camera);
}
function buildLocalInputPeek(){ return emptyInput(); }

// ---------- UI: привязки ----------
function populateSelects(){
  const mapOpts=MAPS.map(m=>`<option value="${m.id}">${escapeHtml(m.name)} — ${escapeHtml(m.sub)} (${escapeHtml(m.size)})</option>`).join('');
  $('cfMap').innerHTML='<option value="auto">✨ Авто — под число игроков</option>'+mapOpts;
  $('tfMap').innerHTML='<option value="auto">✨ Авто</option>'+mapOpts;
  $('lbMap').innerHTML='<option value="auto">✨ Авто</option>'+mapOpts;
  $('lbMode').innerHTML=MODES.map(m=>`<option value="${m.id}">${escapeHtml(modeIcon(m.id))} ${escapeHtml(m.name)}</option>`).join('');
  $('lbFormat').innerHTML=FORMATS.map(f=>`<option value="${f.id}">${escapeHtml(f.label)}</option>`).join('');
}
function modeIcon(id){ return {dm:'💀',tdm:'🤝',dom:'🚩',ctf:'🏴',orb:'🔮',train:'🎯'}[id]||'🎮'; }

function bindUI(){
  // имя
  $('playerName').value=settings.name; $('setName').value=settings.name;
  $('playerName').addEventListener('input',()=>{ syncNameInputs('player'); const me=mySlot(); if(me){ me.name=myName(); if(S.role==='client'&&S.transport) S.transport.sendTo('host',{type:'setName',name:myName()}); else if(isHostRole()) broadcastLobby(); } });
  $('playerName').addEventListener('change',()=>{ const me=mySlot(); if(me&&isHostRole()){ me.name=myName(); broadcastLobby(); } });
  // верхние кнопки
  $('btnMenuSettings').addEventListener('click',()=>openPanel('panelSettings'));
  $('btnMenuHelp').addEventListener('click',()=>openPanel('panelHelp'));
  document.querySelectorAll('.panelBack').forEach(b=>b.addEventListener('click',()=>{ closePanels(); audio.uiBack(); }));
  $('btnSettingsClose').addEventListener('click',()=>{ saveSettingsFromUI(); closePanels(); });
  // витрина
  $('showPrev').addEventListener('click',()=>cycleShowcase(-1));
  $('showNext').addEventListener('click',()=>cycleShowcase(1));
  // навигация меню
  $('btnQuick').addEventListener('click',()=>{ audio.init(); audio.ui(); quickPlay(); });
  $('btnCreateOpen').addEventListener('click',()=>{ $('createPanelTitle').textContent='🎪 Создать комнату'; $('btnCreateOnline').classList.remove('hidden'); openPanel('panelCreate'); });
  $('btnLocalOpen').addEventListener('click',()=>{ $('createPanelTitle').textContent='🤖 Матч с ботами (локально)'; openPanel('panelCreate'); });
  $('btnJoinOpen').addEventListener('click',()=>{ setJoinStatus(''); openPanel('panelJoin'); setTimeout(()=>$('jfCode').focus(),60); });
  $('btnTrainOpen').addEventListener('click',()=>openPanel('panelTrain'));
  $('tfBots').addEventListener('input',e=>{ $('tfBotsVal').textContent=e.target.value; });
  $('cfPrivate').addEventListener('change',e=>{ $('cfPassword').disabled=!e.target.checked; });
  $('cfPassword').disabled=true;
  // создать онлайн
  $('btnCreateOnline').addEventListener('click',()=>{
    const cfg=applyModeFormatFix(readCreateConfig());
    const code=($('cfCode').value.trim().toUpperCase()||randomRoomCode());
    audio.init();
    closePanels();
    S.role='host'; S.myId='me'; S.quickStartAt=0; S._quickStarted=false;
    S.lobby=blankLobby({code,...cfg});
    ensureMySlot(S.lobby);
    const me=mySlot(); if(me) me.charId=settings.favChar;
    toast('🌐 Создаём комнату '+code+'…');
    startHostTransport(code,cfg,()=>{
      S.chatLog=[]; addChat('Система',`Комната ${code} создана! Дайте код друзьям.`,true);
      setScreen('lobby'); renderLobby();
      setLobbyStatus('Вы хост. Друзья войдут по коду '+code+' — или добавьте ботов и начинайте.');
      audio.playGacha();
    });
    // экран ожидания до готовности
    setScreen('lobby'); renderLobby(); setLobbyStatus('Создаём комнату…');
  });
  $('btnCreateLocal').addEventListener('click',()=>{
    const cfg=applyModeFormatFix(readCreateConfig());
    audio.init();
    closePanels();
    S.role='offline'; S.myId='me'; S.transport=null;
    S.lobby=blankLobby({code:randomRoomCode(),...cfg});
    ensureMySlot(S.lobby);
    const me=mySlot(); if(me) me.charId=settings.favChar;
    // автозаполнение ботами по выбору cfBots нет поля — добавляется кнопками лобби; для удобства добавим половину слотов
    setScreen('lobby');
    S.chatLog=[]; addChat('Система','Локальный матч: добавьте ботов в нужные команды кнопками ниже и нажмите «Начать».',true);
    renderLobby();
    audio.playGacha();
  });
  $('btnJoinConnect').addEventListener('click',()=>{
    const code=$('jfCode').value.trim().toUpperCase();
    if(code.length<3){ setJoinStatus('Введите код комнаты (буквы/цифры с карточки хоста).'); return; }
    audio.init(); closePanels();
    startClientTransport(code,$('jfPassword').value.trim());
  });
  $('jfCode').addEventListener('keydown',e=>{ if(e.key==='Enter') $('btnJoinConnect').click(); });
  // тренировка
  $('btnTrainStart').addEventListener('click',()=>{
    audio.init(); closePanels();
    const mode=$('tfMode').value;
    let formatId='ffa4';
    if(mode==='tdm') formatId='t2';
    if(mode==='orb') formatId='ffa4';
    if(mode==='dm') formatId='ffa4';
    S.role='offline'; S.myId='me';
    S.lobby=blankLobby({code:randomRoomCode(),mode,formatId,mapId:$('tfMap').value,timeLimit:mode==='train'?0:300,scoreLimit:mode==='train'?0:scoreDefaultForMode(mode),botDiff:parseInt($('tfDiff').value,10),dummies:$('tfDummies').checked?4:0});
    ensureMySlot(S.lobby);
    const me=mySlot(); if(me) me.charId=settings.favChar;
    const bots=parseInt($('tfBots').value,10);
    for(let i=0;i<bots;i++){ const s=firstEmptySlot(); if(s) addBotToSlot(s,S.lobby.botDiff); }
    setScreen('lobby');
    S.chatLog=[]; addChat('Система',mode==='train'?'Тренировка создана: манекены и боты готовы. Нажмите «Начать».':'Тренировочный матч с ботами готов.',true);
    renderLobby();
    audio.playGacha();
  });
  // лобби контролы
  ['lbMode','lbFormat','lbMap','lbTime','lbScore'].forEach(id=>{
    $(id).addEventListener('change',lobbyConfigChanged);
  });
  $('lobbyBotDiff').addEventListener('change',e=>{ if(S.lobby) S.lobby.botDiff=parseInt(e.target.value,10); });
  $('btnFillBots').addEventListener('click',()=>{
    if(!isHostRole())return;
    const d=parseInt($('lobbyBotDiff').value,10);
    for(const s of S.lobby.slots){ if(s.kind==='empty') addBotToSlot(s,d); }
    broadcastLobby(); audio.ui();
  });
  $('btnClearBots').addEventListener('click',()=>{
    if(!isHostRole())return;
    for(const s of S.lobby.slots){ if(s.kind==='bot'){ s.kind='empty'; s.id=null; s.ready=false; } }
    broadcastLobby(); audio.uiBack();
  });
  $('btnReady').addEventListener('click',()=>{
    const me=mySlot(); if(!me) return;
    me.ready=!me.ready;
    if(S.role==='client'&&S.transport) S.transport.sendTo('host',{type:'ready',ready:me.ready});
    if(isHostRole()) broadcastLobby(); else renderLobby();
    audio.ui();
  });
  $('btnStartMatch').addEventListener('click',()=>{ audio.init(); startMatchFromLobby(); });
  $('btnLeaveLobby').addEventListener('click',()=>{ leaveToMenu(); });
  $('btnCopyCode').addEventListener('click',()=>{
    const code=S.lobby?S.lobby.code:'';
    if(navigator.clipboard) navigator.clipboard.writeText(code).then(()=>toast('📋 Код '+code+' скопирован!'),()=>toast(code));
    else toast(code);
  });
  $('btnChatSend').addEventListener('click',sendLobbyChat);
  $('lobbyChatInput').addEventListener('keydown',e=>{ if(e.key==='Enter') sendLobbyChat(); });
  // пауза
  $('btnResume').addEventListener('click',()=>{ closePause(); lockPointer(); });
  $('btnPauseSettings').addEventListener('click',()=>openPanel('panelSettings'));
  $('btnLeaveMatch').addEventListener('click',()=>{ closePause(); leaveToMenu(); });
  // финал
  $('btnRematch').addEventListener('click',()=>{
    audio.ui();
    if(isHostRole()){ $('endScreen').classList.add('hidden'); S.endShown=false; startMatchFromLobby(); }
    else if(S.transport){ S.transport.sendTo('host',{type:'rematch'}); toast('Запрос реванша отправлен хосту'); }
  });
  $('btnEndLobby').addEventListener('click',()=>{ $('endScreen').classList.add('hidden'); S.endShown=false; exitMatchToLobby(); });
  $('btnEndMenu').addEventListener('click',()=>{ $('endScreen').classList.add('hidden'); S.endShown=false; leaveToMenu(); });
  // настройки
  const bindRange=(id,valId,fmt,onchange)=>{
    const el=$(id);
    const upd=()=>{ $(valId).textContent=fmt(parseFloat(el.value)); onchange&&onchange(parseFloat(el.value)); };
    el.addEventListener('input',upd);
  };
  $('setSens').value=settings.sens; $('setSensVal').textContent=Number(settings.sens).toFixed(1);
  $('setFov').value=settings.fov; $('setFovVal').textContent=settings.fov;
  $('setVolume').value=settings.volume; $('setVolVal').textContent=settings.volume+'%';
  $('setMute').checked=settings.mute; $('setModels').checked=settings.models; $('setShadows').checked=settings.shadows;
  $('setWsUrl').value=settings.wsUrl||'';
  bindRange('setSens','setSensVal',v=>Number(v).toFixed(1),v=>{ settings.sens=v; });
  bindRange('setFov','setFovVal',v=>Math.round(v),v=>{ settings.fov=v; camera.fov=v; camera.updateProjectionMatrix(); });
  bindRange('setVolume','setVolVal',v=>Math.round(v)+'%',v=>{ settings.volume=v; applyVolume(); });
  $('setMute').addEventListener('change',e=>{ settings.mute=e.target.checked; applyVolume(); });
  $('setModels').addEventListener('change',e=>{ settings.models=e.target.checked; toast(settings.models?'3D-модели включатся для новых аватаров (перезайдите в матч/лобби при смене персонажа)':'Включены быстрые процедурные аватары'); rebuildShowcaseAvatar(); });
  $('setShadows').addEventListener('change',e=>{ settings.shadows=e.target.checked; renderer.shadowMap.enabled=settings.shadows; sun.castShadow=settings.shadows; scene.traverse(o=>{ if(o.isMesh&&o.material){ const ms=Array.isArray(o.material)?o.material:[o.material]; ms.forEach(m=>m.needsUpdate=true); } }); });
  $('setWsUrl').addEventListener('change',e=>{ settings.wsUrl=e.target.value.trim(); saveSettings(); });
  $('setName').addEventListener('input',()=>{ $('playerName').value=$('setName').value; syncNameInputs('name'); const me=mySlot(); if(me){ me.name=myName(); if(S.role==='client'&&S.transport) S.transport.sendTo('host',{type:'setName',name:myName()}); else if(isHostRole()) broadcastLobby(); } });
  applyVolume();
  // сообщить о WS
  if(settings.wsUrl){ const el=$('menuStatus'); if(el) el.innerHTML='● Свой WS-сервер: '+escapeHtml(settings.wsUrl)+' · комнаты через него надёжнее PeerJS'; }
}
function applyVolume(){
  if(audio.master) audio.master.gain.value=settings.mute?0:(settings.volume/100)*0.9;
  audio.muted=settings.mute;
}
function saveSettingsFromUI(){
  settings.name=myName();
  settings.sens=parseFloat($('setSens').value);
  settings.fov=parseFloat($('setFov').value);
  settings.volume=parseFloat($('setVolume').value);
  settings.mute=$('setMute').checked;
  settings.models=$('setModels').checked;
  settings.shadows=$('setShadows').checked;
  settings.wsUrl=$('setWsUrl').value.trim();
  saveSettings(); applyVolume();
  toast('💾 Настройки сохранены');
}
function sendLobbyChat(){
  const inp=$('lobbyChatInput'); const text=inp.value.trim(); if(!text) return;
  inp.value='';
  addChat(myName(),text);
  if(S.role==='host'&&S.transport) S.transport.broadcast({type:'chat',from:myName(),text});
  else if(S.role==='client'&&S.transport) S.transport.sendTo('host',{type:'chat',text});
}
function cycleShowcase(dir){
  const idx=CHARACTERS.findIndex(c=>c.id===showcaseCharId);
  const next=CHARACTERS[(idx+dir+CHARACTERS.length)%CHARACTERS.length];
  showcaseCharId=next.id; settings.favChar=next.id; saveSettings();
  preloadCharacter(next.id);
  rebuildShowcaseAvatar(); updateShowcaseUI(); audio.ui();
  const me=mySlot(); if(me&&S.screen==='lobby'){ me.charId=next.id; if(S.role==='client'&&S.transport) S.transport.sendTo('host',{type:'selectChar',charId:next.id,name:myName()}); if(isHostRole()) broadcastLobby(); else renderCharGrid(); }
}
function quickPlay(){
  // случайная конфигурация
  const formatId=['ffa2','ffa4','t2','t3','t3','t4'][Math.floor(Math.random()*6)];
  const f=FORMAT_BY_ID[formatId];
  const mode=f.kind==='ffa'?['dm','dm','orb'][Math.floor(Math.random()*3)]:['tdm','tdm','dom','ctf','orb'][Math.floor(Math.random()*5)];
  const cfg={mode,formatId,mapId:'auto',timeLimit:300,scoreLimit:scoreDefaultForMode(mode),botDiff:1,password:''};
  const code=quickPlayCode();
  S.myId='me';
  S.lobby=blankLobby({code,...cfg});
  ensureMySlot(S.lobby);
  const me=mySlot(); if(me){ me.charId=settings.favChar; me.ready=true; }
  S._quickTryingHost=true; S._quickStarted=false;
  S.role='host';
  toast('⚡ Быстрая игра: ищем матч '+code+'…');
  setScreen('lobby'); renderLobby(); setLobbyStatus('Создаём публичную комнату быстрой игры…');
  startHostTransport(code,cfg,()=>{
    S._quickTryingHost=false;
    S.chatLog=[]; addChat('Система','Быстрая игра: вы хост. Матч начнётся через 10 секунд (слоты добьём ботами), если придёт соперник — раньше не нужно ждать.',true);
    setScreen('lobby'); renderLobby();
    S.quickStartAt=performance.now()+10000;
    audio.playGacha();
  });
  // запасной план: если за 6 секунд хост не поднялся и не переключился в клиента — обычный локальный матч
  const startedLobby=S.lobby;
  setTimeout(()=>{
    if(S._quickTryingHost&&S.screen==='lobby'&&S.lobby){
      S._quickTryingHost=false;
      const dead=S.role!=='host'||!S.transport||(S.transport.peer&&S.transport.peer.destroyed);
      if(dead){
        toast('⚡ Быстрый онлайн недоступен — играем локально с ботами!');
        if(S.transport){ S.transport.close(); S.transport=null; }
        S.role='offline'; S.myId='me';
        ensureMySlot(S.lobby);
        for(const s of S.lobby.slots){ if(s.kind==='empty') addBotToSlot(s,1); }
        renderLobby();
        startMatchFromLobby();
      }
    }
  },6000);
}
function initSettingsUI(){
  $('playerName').value=settings.name||'Сэнсей';
  $('setName').value=settings.name||'Сэнсей';
  $('setSens').value=settings.sens; $('setSensVal').textContent=Number(settings.sens).toFixed(1);
  $('setFov').value=settings.fov; $('setFovVal').textContent=settings.fov;
  $('setVolume').value=settings.volume; $('setVolVal').textContent=settings.volume+'%';
  $('setMute').checked=settings.mute; $('setModels').checked=settings.models; $('setShadows').checked=settings.shadows;
  $('setWsUrl').value=settings.wsUrl||'';
}
addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});

// ---------- старт ----------
populateSelects();
bindUI();
initSettingsUI();
buildStage('millennium');
updateShowcaseUI();
CHARACTERS.slice(0,3).forEach(c=>preloadCharacter(c.id));
animate();
// из адресной строки можно передать ?code=XXXX и ?server=wss://...
try{
  const q=new URLSearchParams(location.search);
  if(q.get('server')){ settings.wsUrl=q.get('server'); $('setWsUrl').value=settings.wsUrl; saveSettings(); }
  if(q.get('code')){ $('jfCode').value=q.get('code').toUpperCase(); openPanel('panelJoin'); }
}catch(e){}
