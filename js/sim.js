import * as THREE from 'three';
import { CHAR_BY_ID, TEAM_COLORS } from './data.js';
import { rayVsBoxes } from './world.js';
import { Avatar } from './avatar.js';

export const GRAV=27, JUMP_V=11.2, AIR_JUMP_V=9.8;
export function emptyInput(){ return {fwd:0,strafe:0,yaw:0,pitch:0,jump:false,jumpPressed:false,fire:false,fireReleased:false,ability:false,ult:false,melee:false,dash:false,down:false,fireHeldNow:false}; }
export function forwardVec(yaw,pitch,out=new THREE.Vector3()){
  const cp=Math.cos(pitch);
  return out.set(-Math.sin(yaw)*cp, Math.sin(pitch), -Math.cos(yaw)*cp);
}
export function rightVec(yaw,out=new THREE.Vector3()){ return out.set(Math.cos(yaw),0,-Math.sin(yaw)); }
export function yawPitchFromDir(dir){
  const h=Math.hypot(dir.x,dir.z);
  return {yaw:Math.atan2(-dir.x,-dir.z), pitch:Math.atan2(dir.y,h)};
}
export function angleWrap(a){ while(a>Math.PI)a-=Math.PI*2; while(a<-Math.PI)a+=Math.PI*2; return a; }

const _v1=new THREE.Vector3(), _v2=new THREE.Vector3(), _v3=new THREE.Vector3(), _v4=new THREE.Vector3();
const projGeoCache={};
function projMesh(type,color){
  let g=projGeoCache[type];
  if(!g){
    if(type==='grenade') g=new THREE.SphereGeometry(0.22,12,10);
    else if(type==='rocket') g=new THREE.ConeGeometry(0.20,0.62,10);
    else if(type==='bolt') g=new THREE.OctahedronGeometry(0.24);
    else g=new THREE.SphereGeometry(0.2,12,10);
    projGeoCache[type]=g;
  }
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color}));
  if(type==='rocket') m.rotation.x=Math.PI/2;
  return m;
}

let SEQ=1;

export class Player {
  constructor(rosterItem, opts={}){
    this.id=rosterItem.id;
    this.name=rosterItem.name||('Игрок '+this.id);
    this.charId=rosterItem.charId;
    this.char=CHAR_BY_ID[this.charId]||CHAR_BY_ID.arisu;
    this.team=rosterItem.team??0;
    this.isBot=!!rosterItem.isBot;
    this.isDummy=!!rosterItem.isDummy;
    this.botDiff=rosterItem.botDiff??1;
    this.isLocal=!!rosterItem.isLocal;
    this.spawnIndex=rosterItem.spawnIndex??0;
    this.pos=new THREE.Vector3(0,0.2,0);
    this.vel=new THREE.Vector3();
    this.yaw=rosterItem.yaw||0; this.pitch=0;
    this.radius=0.45; this.height=1.7;
    this.maxHp=this.char.hp; this.hp=this.maxHp;
    this.alive=true; this.respawnT=0;
    this.grounded=false; this.airJumps=1; this.prevJump=false;
    this.ammo=this.char.weapon.mag; this.reloadT=0; this.fireCd=0;
    this.charging=false; this.chargeT=0;
    this.abilityCd=0; this.dashCdT=0; this.meleeCd=0;
    this.ultEnergy=rosterItem.startUlt||0; this.wasUltFull=false;
    this.shieldHp=0; this.shieldT=0;
    this.flyT=0; this.glideT=0; this.laserT=0; this.meteorT=0; this.meteorDir=null;
    this.iaidoT=0; this.iaidoHits=new Set();
    this.dashCharges=3; this.dashChargeT=0;
    this.buffDamageT=0; this.buffSpeedT=0; this.invulnT=0; this.resistT=0; this.thrillT=0; this.railBuffT=0; this.eleganceT=0; this.jumpBuffT=0;
    this.lastDamageT=99; this.lastAttackerId=null;
    this.kills=0; this.deaths=0; this.score=0; this.damageDealt=0; this.assists=0;
    this.carryingFlag=null; this.carryingOrb=false;
    this.padCdT=0;
    this.netPos=null; this.netYaw=0; this.netPitch=0;
    this.recoil=0;
    this.avatar=new Avatar(this.charId, TEAM_COLORS[this.team%TEAM_COLORS.length]??0xffffff, opts.useModels!==false);
    this.beamMesh=null; this.shieldBubble=null;
    this.bot=null;
  }
  eye(out=new THREE.Vector3()){ return out.set(this.pos.x, this.pos.y+1.58, this.pos.z); }
  torso(out=new THREE.Vector3()){ return out.set(this.pos.x, this.pos.y+0.95, this.pos.z); }
  forward(out=new THREE.Vector3()){ return forwardVec(this.yaw,this.pitch,out); }
  isEnemyOf(other){
    if(!other||other===this) return false;
    if(this._ffa) return true;
    return this.team!==other.team;
  }
}

export class Game {
  constructor(scene, fx, mapData, config, roster, opts={}){
    this.scene=scene; this.fx=fx; this.map=mapData; this.config=config;
    this.authoritative=opts.authoritative!==false;
    this.localId=opts.localId||null;
    this.BotAI=opts.BotAI||null;
    this.mode=config.mode; this.formatKind=config.formatKind; // 'ffa'|'team'
    this.scoreLimit=config.scoreLimit||0;
    this.timeLimit=config.timeLimit||0; this.timeLeft=this.timeLimit;
    this.elapsed=0; this.finished=false; this.winner=null; // {team} or {id} or {draw}
    this.events=[];
    this.projectiles=[]; this.turrets=[]; this.zones=[]; this.scheduled=[];
    this.teamScore=[0,0]; this.pointsTickT=0; this.orbTickT=0;
    this.group=new THREE.Group(); scene.add(this.group);
    this.boxes=mapData.boxes;
    this.half=mapData.half||30;
    // игроки
    this.players=[];
    this.playersById=new Map();
    roster.forEach((r)=>{
      const p=new Player(r,{useModels:opts.useModels!==false});
      p._ffa=(this.formatKind==='ffa');
      scene.add(p.avatar.outer);
      if(this.BotAI && p.isBot && !p.isDummy) p.bot=new this.BotAI(this,p);
      if(this.BotAI && p.isDummy) p.bot=new this.BotAI(this,p);
      this.players.push(p); this.playersById.set(p.id,p);
      const beam=fx.makeBeam(this.charAccent(p));
      p.beamMesh=beam;
      const bubble=new THREE.Mesh(new THREE.SphereGeometry(1.55,18,14),new THREE.MeshBasicMaterial({color:0x6fd3ff,transparent:true,opacity:0.22,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      bubble.visible=false; p.avatar.tilt.add(bubble); p.shieldBubble=bubble;
    });
    this.spawnAll();
    // пикапы
    this.pickups=mapData.pickups.map(pk=>{
      const mesh=this.buildPickupMesh(pk.type);
      mesh.position.copy(pk.pos); this.group.add(mesh);
      this.spawnRingAt(pk.pos.x,pk.pos.z,pk.pos.y-1.0,pk.type);
      return {type:pk.type,pos:pk.pos.clone(),alive:true,timer:0,mesh,baseY:pk.pos.y};
    });
    // бочки
    this.barrels=mapData.barrels.map(b=>({...b, alive:true, timer:0, fuseT:0, fuseOwner:null, basePos:b.pos.clone()}));
    // точки
    this.points=(mapData.points||[]).map((pt,i)=>{
      const ring=new THREE.Mesh(new THREE.TorusGeometry(pt.radius,0.16,8,40),new THREE.MeshBasicMaterial({color:0x9aa7bd}));
      ring.rotation.x=Math.PI/2; ring.position.set(pt.pos.x,pt.pos.y+0.15,pt.pos.z); this.group.add(ring);
      const pillar=new THREE.Mesh(new THREE.CylinderGeometry(pt.radius*0.92,pt.radius*0.92,9,24,1,true),new THREE.MeshBasicMaterial({color:0x9aa7bd,transparent:true,opacity:0.13,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
      pillar.position.set(pt.pos.x,pt.pos.y+4.5,pt.pos.z); this.group.add(pillar);
      const letter=this.makePointLetter(pt.id,pt.pos);
      // стартовые владельцы для B/C
      let owner=-1;
      if(this.formatKind==='team' && i===1) owner=0;
      if(this.formatKind==='team' && i===2) owner=1;
      return {...pt, owner, capTeam:-1, cap:0, ring, pillar, letter, tickT:0};
    });
    // флаги
    this.flags=[0,1].map(team=>{
      const home=mapData.flags&&mapData.flags[team]?mapData.flags[team].clone():new THREE.Vector3(team===0?-10:10,1,team===0?-10:10);
      const grp=new THREE.Group();
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,3.2,8),new THREE.MeshBasicMaterial({color:0xffffff})); pole.position.y=1.6; grp.add(pole);
      const cloth=new THREE.Mesh(new THREE.BoxGeometry(1.5,0.9,0.06),new THREE.MeshBasicMaterial({color:TEAM_COLORS[team]})); cloth.position.set(0.78,2.55,0); grp.add(cloth);
      const ball=new THREE.Mesh(new THREE.SphereGeometry(0.22,10,8),new THREE.MeshBasicMaterial({color:TEAM_COLORS[team]})); ball.position.y=3.3; grp.add(ball);
      const pillar=new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.55,14,12,1,true),new THREE.MeshBasicMaterial({color:TEAM_COLORS[team],transparent:true,opacity:0.30,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})); pillar.position.y=5; grp.add(pillar);
      grp.position.copy(home); this.group.add(grp);
      return {team,home,grp,cloth,carrierId:null,state:'home',dropPos:home.clone()};
    });
    // столб света носителя флага — один на флаг, двигается в updateVisuals
    // ядро
    this.orb={carrierId:null, pos:mapData.orbSpawn?mapData.orbSpawn.clone():new THREE.Vector3(0,2,0), home:mapData.orbSpawn?mapData.orbSpawn.clone():new THREE.Vector3(0,2,0)};
    {
      const grp=new THREE.Group();
      const core=new THREE.Mesh(new THREE.IcosahedronGeometry(0.6,1),new THREE.MeshBasicMaterial({color:0xffd166})); grp.add(core);
      const inner=new THREE.Mesh(new THREE.SphereGeometry(0.3,12,10),new THREE.MeshBasicMaterial({color:0xffffff})); grp.add(inner);
      const pillar=new THREE.Mesh(new THREE.CylinderGeometry(0.8,0.8,16,12,1,true),new THREE.MeshBasicMaterial({color:0xffd166,transparent:true,opacity:0.30,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide})); pillar.position.y=6; grp.add(pillar);
      const light=new THREE.PointLight(0xffd166,30,16,1.8); grp.add(light);
      grp.position.copy(this.orb.pos); this.group.add(grp);
      this.orb.grp=grp; this.orb.core=core; this.orb.pillar=pillar; this.orb.light=light;
    }
    this.localPlayer=this.localId?this.playersById.get(this.localId):null;
  }
  charAccent(p){ return p.char.accent; }
  makePointLetter(id,pos){
    const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
    g.font='bold 92px Arial'; g.textAlign='center'; g.textBaseline='middle';
    g.fillStyle='#ffffff'; g.shadowColor='#2f7bff'; g.shadowBlur=16; g.fillText(id,64,68);
    const tex=new THREE.CanvasTexture(c);
    const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
    spr.scale.set(2.2,2.2,1); spr.position.set(pos.x,pos.y+3.4,pos.z); this.group.add(spr);
    return spr;
  }
  spawnRingAt(x,z,y,type){
    const colors={health:0xff5a7a,armor:0xb46bff,damage:0xff9a3d,speed:0x2fd4e8};
    const m=new THREE.Mesh(new THREE.RingGeometry(0.9,1.25,24),new THREE.MeshBasicMaterial({color:colors[type]||0xffffff,transparent:true,opacity:0.8,side:THREE.DoubleSide}));
    m.rotation.x=-Math.PI/2; m.position.set(x,y+0.1,z); this.group.add(m);
  }
  buildPickupMesh(type){
    const g=new THREE.Group();
    if(type==='health'){
      const box=new THREE.Mesh(new THREE.BoxGeometry(0.85,0.6,0.85),new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.4})); g.add(box);
      const c1=new THREE.Mesh(new THREE.BoxGeometry(0.55,0.18,0.2),new THREE.MeshBasicMaterial({color:0xff3355})); c1.position.set(0,0,0.32); g.add(c1);
      const c2=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.5,0.2),new THREE.MeshBasicMaterial({color:0xff3355})); c2.position.set(0,0,0.32); g.add(c2);
    } else if(type==='armor'){
      const s=new THREE.Mesh(new THREE.IcosahedronGeometry(0.48,0),new THREE.MeshStandardMaterial({color:0xb46bff,emissive:0xb46bff,emissiveIntensity:0.7,roughness:0.3})); g.add(s);
    } else if(type==='damage'){
      const cone=new THREE.Mesh(new THREE.ConeGeometry(0.42,1.0,6),new THREE.MeshStandardMaterial({color:0xff9a3d,emissive:0xff6600,emissiveIntensity:0.8})); cone.rotation.x=Math.PI; g.add(cone);
    } else { // speed
      const b1=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.6,0.22),new THREE.MeshBasicMaterial({color:0x2fd4e8})); b1.position.set(0.12,0.18,0); b1.rotation.z=0.5; g.add(b1);
      const b2=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.6,0.22),new THREE.MeshBasicMaterial({color:0x2fd4e8})); b2.position.set(-0.14,-0.18,0); b2.rotation.z=0.5; g.add(b2);
    }
    return g;
  }
  // ---------- спавн ----------
  pickSpawn(p){
    let list=[];
    if(this.formatKind==='team' && this.map.spawnsTeam&&this.map.spawnsTeam[p.team]) list=this.map.spawnsTeam[p.team];
    else if(this.map.spawnsFFA&&this.map.spawnsFFA.length) list=this.map.spawnsFFA;
    if(!list.length) list=[new THREE.Vector3(0,0.2,0)];
    if(this.formatKind==='team'&&list.length){ return list[p.spawnIndex%list.length].clone(); }
    // FFA / fallback: самая далёкая от врагов точка из первых предложенных
    let best=list[p.spawnIndex%list.length].clone(), bestScore=-1;
    for(const cand of list){
      let minD=1e9;
      for(const o of this.players){ if(o!==p&&o.alive){ const d=cand.distanceTo(o.pos); if(d<minD)minD=d; } }
      if(minD>bestScore){ bestScore=minD; best=cand.clone(); }
    }
    return best;
  }
  faceCenter(p){
    p.yaw=Math.atan2(p.pos.x,p.pos.z); // forward = (-sin,-cos): yaw смотрит к центру когда atan2(x,z)... проверим: хочу dir=(-x,-z)/n; -sin(yaw)=dx => sin=-dx; -cos=dz => cos=-dz; yaw=atan2(-dx,-dz)=atan2(x,z). ок
    p.pitch=0;
  }
  spawnAll(){ for(const p of this.players){ this.placeAtSpawn(p); } }
  placeAtSpawn(p){
    p.pos.copy(this.pickSpawn(p));
    p.vel.set(0,0,0); this.faceCenter(p);
    p.hp=p.maxHp; p.alive=true; p.ammo=p.char.weapon.mag; p.reloadT=0; p.fireCd=0;
    p.charging=false; p.chargeT=0; p.abilityCd=0; p.dashCdT=0; p.meleeCd=0;
    p.shieldHp=0; p.shieldT=0; p.flyT=0; p.glideT=0; p.laserT=0; p.meteorT=0; p.iaidoT=0;
    p.buffDamageT=p.buffSpeedT=p.resistT=p.thrillT=p.railBuffT=p.eleganceT=p.jumpBuffT=0;
    p.invulnT=1.2; p.airJumps=1; p.carryingFlag=null; p.carryingOrb=false;
    p.avatar.tilt.rotation.set(0,0,0); p.avatar.tilt.position.y=0;
  }
  respawn(p){
    this.placeAtSpawn(p);
    this.events.push({type:'respawn',pid:p.id,pos:p.pos.clone()});
  }
  // ---------- утилиты ----------
  pointInBoxes(pt,pad=0){
    for(const b of this.boxes){
      if(pt.x>b.min.x-pad&&pt.x<b.max.x+pad&&pt.y>b.min.y-pad&&pt.y<b.max.y+pad&&pt.z>b.min.z-pad&&pt.z<b.max.z+pad) return b;
    }
    return null;
  }
  rayWorld(origin,dir,maxDist){
    return rayVsBoxes(origin,dir,this.boxes,maxDist);
  }
  hasLOS(a,b){
    _v1.subVectors(b,a); const d=_v1.length(); if(d<0.01) return true; _v1.divideScalar(d);
    const hit=this.rayWorld(a,_v1,d-0.4);
    return !hit;
  }
  enemiesOf(p){ return this.players.filter(o=>o.alive&&o!==p&&p.isEnemyOf(o)); }
  schedule(delay,fn){ this.scheduled.push({t:delay,fn}); }
  // ---------- урон ----------
  damageMult(attacker){
    if(!attacker) return 1;
    let m=1;
    if(attacker.buffDamageT>0) m*=1.5;
    if(attacker.thrillT>0) m*=1.6;
    return m;
  }
  applyDamage(victim, raw, attacker, opts={}){
    if(!victim.alive||this.finished) return 0;
    if(victim.invulnT>0 && !(opts.force)) return 0;
    let dmg=raw;
    if(attacker && attacker!==victim) dmg*=this.damageMult(attacker);
    if(victim.resistT>0) dmg*=0.4;
    if(opts.isExplosion && victim.char.id==='hoshino_battle') dmg*=0.7;
    if(attacker===victim && opts.isExplosion) dmg*=0.45;
    let absorbed=0;
    if(victim.shieldHp>0 && !opts.ignoreShield){ absorbed=Math.min(victim.shieldHp,dmg); victim.shieldHp-=absorbed; dmg-=absorbed; if(victim.shieldHp<=0){ this.events.push({type:'shieldBreak',pid:victim.id,pos:victim.torso(new THREE.Vector3())}); } }
    victim.hp-=dmg;
    victim.lastDamageT=0; victim.lastAttackerId=attacker?attacker.id:null;
    if(attacker && attacker!==victim){
      attacker.damageDealt+=dmg;
      attacker.ultEnergy=Math.min(100,attacker.ultEnergy+dmg*0.055);
    }
    const killed=victim.hp<=0;
    this.events.push({type:'hit',victimId:victim.id,attackerId:attacker?attacker.id:null,dmg,headshot:!!opts.headshot,killed,pos:victim.torso(new THREE.Vector3())});
    if(killed) this.die(victim,attacker,opts.weaponName);
    return dmg;
  }
  heal(p,amount){
    if(!p.alive) return;
    const before=p.hp; p.hp=Math.min(p.maxHp,p.hp+amount);
    if(p.hp>before) this.events.push({type:'heal',pid:p.id,pos:p.torso(new THREE.Vector3()),amount:p.hp-before});
  }
  die(victim,killer,weaponName){
    victim.alive=false; victim.hp=0; victim.respawnT=victim.isDummy?1.6:2.6;
    victim.vel.set(0,0,0); victim.laserT=0; victim.flyT=0; victim.glideT=0; victim.meteorT=0; victim.iaidoT=0;
    victim.deaths++;
    // дроп флага/ядра
    if(victim.carryingFlag!==null&&victim.carryingFlag!==undefined){
      const f=this.flags[victim.carryingFlag];
      if(f&&f.carrierId===victim.id){ f.state='dropped'; f.dropPos.set(victim.pos.x,Math.max(0.4,victim.pos.y),victim.pos.z); f.carrierId=null; this.events.push({type:'flagDrop',team:f.team,pos:f.dropPos.clone()}); }
      victim.carryingFlag=null;
    }
    if(victim.carryingOrb){ victim.carryingOrb=false; this.orb.carrierId=null; this.orb.pos.set(victim.pos.x,victim.pos.y+1.2,victim.pos.z); this.events.push({type:'orbDrop',pid:victim.id,pos:this.orb.pos.clone()}); }
    const suicide=!killer||killer===victim;
    if(!suicide&&killer){
      killer.kills++; killer.ultEnergy=Math.min(100,killer.ultEnergy+25);
      if(this.mode==='dm'){ killer.score++; }
      else if(this.formatKind==='team'){ this.teamScore[killer.team]++; killer.score=killer.kills; }
      else killer.score=killer.kills;
    }
    this.events.push({type:'kill',killerId:killer?killer.id:null,victimId:victim.id,weaponName:weaponName||(killer?killer.char.weapon.name:'—'),suicide});
    this.checkWin();
  }
  checkWin(){
    if(this.finished||this.mode==='train'||!this.scoreLimit) return;
    if(this.formatKind==='ffa'){
      const w=this.players.find(p=>p.score>=this.scoreLimit);
      if(w){ this.finished=true; this.winner={id:w.id}; this.events.push({type:'matchEnd',winner:this.winner}); }
    } else {
      for(let t=0;t<2;t++){ if(this.teamScore[t]>=this.scoreLimit){ this.finished=true; this.winner={team:t}; this.events.push({type:'matchEnd',winner:this.winner}); break; } }
    }
  }
  finishByTime(){
    if(this.finished) return;
    this.finished=true;
    if(this.formatKind==='ffa'){
      let best=null;
      for(const p of this.players){ if(!best||p.score>best.score) best=p; }
      // при равенстве на вершине — ничья
      const tied=best&&this.players.some(p=>p!==best&&p.score===best.score);
      this.winner=tied?{draw:true}:{id:best?best.id:null};
    } else {
      this.winner=this.teamScore[0]===this.teamScore[1]?{draw:true}:{team:this.teamScore[0]>this.teamScore[1]?0:1};
    }
    this.events.push({type:'matchEnd',winner:this.winner});
  }
  addScoreTeam(team,pts){ if(this.formatKind==='team'){ this.teamScore[team]+=pts; this.checkWin(); } }
  // ---------- физика ----------
  speedBase(p){
    let s=7.4*p.char.speed;
    if(p.buffSpeedT>0) s*=1.35;
    if(p.thrillT>0) s*=1.3;
    if(p.eleganceT>0) s*=1.45;
    const zoneSlow=this.zoneSlowFor(p); s*=zoneSlow;
    return s;
  }
  zoneSlowFor(p){
    let m=1;
    for(const z of this.zones){ if(z.kind==='blackout'&&p.team!==z.team&&this.formatKind==='team'){ if(p.pos.distanceTo(z.pos)<z.radius) m*=0.45; } if(z.kind==='domain'&&p.team!==z.team&&this.formatKind==='team'){ if(p.pos.distanceTo(z.pos)<z.radius) m*=0.55; } }
    if(this.formatKind==='ffa'){ for(const z of this.zones){ if(z.ownerId!==p.id&&p.pos.distanceTo(z.pos)<z.radius){ if(z.kind==='blackout')m*=0.45; if(z.kind==='domain')m*=0.55; } } }
    return m;
  }
  playerAABB(p,x,y,z){
    return {minX:x-p.radius,maxX:x+p.radius,minY:y,maxY:y+p.height,minZ:z-p.radius,maxZ:z+p.radius};
  }
  overlapsAny(p,x,y,z,ignore=null){
    const a=this.playerAABB(p,x,y,z);
    for(const b of this.boxes){
      if(b===ignore) continue;
      if(a.maxX>b.min.x&&a.minX<b.max.x&&a.maxY>b.min.y&&a.minY<b.max.y&&a.maxZ>b.min.z&&a.minZ<b.max.z) return b;
    }
    return null;
  }
  physicsStep(p,inp,dt){
    const flying=p.flyT>0;
    const gliding=p.glideT>0&&p.vel.y<-2.2;
    // метео-рывок Сироко
    if(p.meteorT>0){
      p.meteorT-=dt;
      if(p.meteorDir){ p.vel.copy(p.meteorDir).multiplyScalar(27); p.vel.y=Math.max(p.vel.y,-2); }
      this.movePlayer(p,dt);
      if(Math.random()<0.7) this.events.push({type:'trail',pos:p.torso(new THREE.Vector3()),color:0xffd166});
      if(p.meteorT<=0){ p.meteorDir=null; this.explosionDamage(p.torso(new THREE.Vector3()),4.2,75,p,{color:0xffd166,push:20}); }
      p.yaw=inp.yaw; p.pitch=inp.pitch;
      return;
    }
    if(p.iaidoT>0){ p.iaidoT-=dt; }
    p.yaw=inp.yaw; p.pitch=inp.pitch;
    const fwd=_v1.set(-Math.sin(p.yaw),0,-Math.cos(p.yaw));
    const right=_v2.set(Math.cos(p.yaw),0,-Math.sin(p.yaw));
    const wish=_v3.set(0,0,0).addScaledVector(fwd,inp.fwd).addScaledVector(right,inp.strafe);
    const wishLen=wish.length();
    if(wishLen>0.001) wish.divideScalar(wishLen);
    const wishSpeed=this.speedBase(p)*(flying?1.5:1);
    const hSpeed=Math.hypot(p.vel.x,p.vel.z);
    if(p.grounded&&!flying){
      // трение
      const fr = inp.down&&hSpeed>6 ? Math.exp(-1.2*dt) : Math.exp(-7.5*dt);
      // скольжение (C): меньше трения, сохраняем инерцию
      if(!(inp.down&&hSpeed>5)){ p.vel.x*=fr; p.vel.z*=fr; }
      // ускорение по земле
      const accel=11;
      p.vel.x+=wish.x*wishSpeed*accel*dt*0.55;
      p.vel.z+=wish.z*wishSpeed*accel*dt*0.55;
      // жёсткий кап на земле только если не распрыгнут
      const hs=Math.hypot(p.vel.x,p.vel.z);
      if(hs>wishSpeed*1.9&&wishLen<0.01){ const k=wishSpeed*1.9/hs; p.vel.x*=k; p.vel.z*=k; }
    } else {
      // воздух: Quake accelerate — позволяет набрать скорость распрыжкой
      const accel=flying?4.5:2.6;
      const curProj=p.vel.x*wish.x+p.vel.z*wish.z;
      const addSpeed=wishSpeed-curProj;
      if(addSpeed>0){
        const acc=Math.min(accel*wishSpeed*dt,addSpeed);
        p.vel.x+=wish.x*acc; p.vel.z+=wish.z*acc;
      }
      if(gliding){
        p.vel.x+=wish.x*22*dt; p.vel.z+=wish.z*22*dt;
        const hs=Math.hypot(p.vel.x,p.vel.z);
        if(hs>13){ const k=13/hs; p.vel.x*=k; p.vel.z*=k; }
      }
    }
    // прыжок / распрыжка (удерживание = автоподпрыгивание при приземлении)
    const jumpHeld=inp.jump;
    if(flying){
      const up=(inp.jump?7:0)+(inp.down?-7:0);
      p.vel.y+=(up-p.vel.y)*Math.min(1,10*dt);
      p.airJumps=0;
    } else {
      p.vel.y-=GRAV*dt*(gliding?0.18:1);
      if(gliding&&p.vel.y<-3) p.vel.y=-3+Math.sin(this.elapsed*3+p.id)*0.4;
      if(p.vel.y<-40) p.vel.y=-40;
      if(p.grounded&&jumpHeld){
        p.vel.y=JUMP_V;
        p.grounded=false;
        if(p.isLocal) this.events.push({type:'jump',pid:p.id});
      } else if(!p.grounded&&inp.jumpPressed){
        const maxAir=1+(p.jumpBuffT>0?1:0);
        if(p.airJumps<maxAir||p.airJumps>0&&p.airJumps<=maxAir){
          if(p.airJumps>0){ p.vel.y=AIR_JUMP_V; p.airJumps--; this.events.push({type:'jump',pid:p.id,double:true}); }
        }
      }
      if(p.grounded) p.airJumps=1+(p.jumpBuffT>0?1:0);
    }
    p.prevJump=jumpHeld;
    this.movePlayer(p,dt);
    if(flying){ p.airJumps=0; }
  }
  movePlayer(p,dt){
    // подшаги для высоких скоростей
    const steps=Math.max(1,Math.min(4,Math.ceil(Math.hypot(p.vel.x,p.vel.z)*dt/0.5)));
    const sdt=dt/steps;
    for(let s=0;s<steps;s++){
      const wasGrounded=p.grounded;
      // X
      p.pos.x+=p.vel.x*sdt;
      this.resolveAxis(p,'x');
      // Z
      p.pos.z+=p.vel.z*sdt;
      this.resolveAxis(p,'z');
      // Y
      p.pos.y+=p.vel.y*sdt;
      p.grounded=false;
      this.resolveAxis(p,'y');
      if(p.grounded&&p.vel.y<0) p.vel.y=0;
      if(p.pos.y<0){ p.pos.y=0; p.vel.y=0; p.grounded=true; }
      // iaido-урон по пути
      if(p.iaidoT>0){
        for(const o of this.players){ if(o.alive&&o!==p&&p.isEnemyOf(o)&&!p.iaidoHits.has(o.id)){ if(p.pos.distanceTo(o.pos)<2.0){ p.iaidoHits.add(o.id); this.applyDamage(o,38,p,{weaponName:'Iaido Slash'}); o.vel.x+=p.vel.x*0.25; o.vel.z+=p.vel.z*0.25; o.vel.y+=5; } } }
      }
    }
    const lim=this.half+3;
    p.pos.x=THREE.MathUtils.clamp(p.pos.x,-lim,lim);
    p.pos.z=THREE.MathUtils.clamp(p.pos.z,-lim,lim);
    void wasGroundedUnused();
    function wasGroundedUnused(){}
  }
  resolveAxis(p,axis){
    const a=this.playerAABB(p,p.pos.x,p.pos.y,p.pos.z);
    for(let iter=0;iter<2;iter++){
      let resolved=false;
      for(const b of this.boxes){
        if(!(a.maxX>b.min.x&&a.minX<b.max.x&&a.maxY>b.min.y&&a.minY<b.max.y&&a.maxZ>b.min.z&&a.minZ<b.max.z)) continue;
        // step-up для горизонтальных осей
        if(axis!=='y'){
          const stepH=b.max.y-p.pos.y;
          if(stepH>0.01&&stepH<=0.68&&p.vel.y<=2.5){
            const testY=b.max.y+0.001;
            if(!this.overlapsAny(p,p.pos.x,testY,p.pos.z,b)){ p.pos.y=testY; if(axis==='x')p.pos.x+=p.vel.x*0.016; a.minY=p.pos.y; a.maxY=p.pos.y+p.height; resolved=true; continue; }
          }
        }
        if(axis==='x'){
          if(p.vel.x>0) p.pos.x=b.min.x-p.radius-0.001; else if(p.vel.x<0) p.pos.x=b.max.x+p.radius+0.001; else p.pos.x=(a.maxX-b.min.x<a.minX-b.min.x||(p.pos.x-b.min.x)<(b.max.x-p.pos.x))?b.min.x-p.radius-0.001:b.max.x+p.radius+0.001;
          p.vel.x=0;
        } else if(axis==='z'){
          if(p.vel.z>0) p.pos.z=b.min.z-p.radius-0.001; else if(p.vel.z<0) p.pos.z=b.max.z+p.radius+0.001; else p.pos.z=(p.pos.z-b.min.z)<(b.max.z-p.pos.z)?b.min.z-p.radius-0.001:b.max.z+p.radius+0.001;
          p.vel.z=0;
        } else { // y
          if(p.vel.y<=0){ p.pos.y=b.max.y+0.001; p.vel.y=0; p.grounded=true; }
          else { p.pos.y=b.min.y-p.height-0.001; p.vel.y=0; }
        }
        a.minX=p.pos.x-p.radius; a.maxX=p.pos.x+p.radius; a.minY=p.pos.y; a.maxY=p.pos.y+p.height; a.minZ=p.pos.z-p.radius; a.maxZ=p.pos.z+p.radius;
        resolved=true;
      }
      if(!resolved) break;
    }
  }
  // ---------- оружие ----------
  fireDir(p,spread){
    const dir=p.forward(new THREE.Vector3());
    if(spread>0){
      const right=rightVec(p.yaw,new THREE.Vector3());
      const up=new THREE.Vector3().crossVectors(dir,right).normalize();
      dir.addScaledVector(right,(Math.random()*2-1)*spread).addScaledVector(up,(Math.random()*2-1)*spread).normalize();
    }
    return dir;
  }
  rayPlayer(origin,dir,p){
    // торс (сфера) и голова
    let best=null;
    const tests=[[p.pos.x,p.pos.y+0.95,p.pos.z,0.62,false],[p.pos.x,p.pos.y+1.62,p.pos.z,0.36,true]];
    for(const [cx,cy,cz,r,head] of tests){
      const ox=origin.x-cx,oy=origin.y-cy,oz=origin.z-cz;
      const b=ox*dir.x+oy*dir.y+oz*dir.z;
      const c=ox*ox+oy*oy+oz*oz-r*r;
      const disc=b*b-c;
      if(disc<0) continue;
      const sq=Math.sqrt(disc);
      let t=-b-sq; if(t<0)t=-b+sq; if(t<0)continue;
      if(!best||t<best.t) best={t,head,point:new THREE.Vector3(origin.x+dir.x*t,origin.y+dir.y*t,origin.z+dir.z*t)};
    }
    return best;
  }
  weaponsStep(p,inp,dt){
    const w=p.char.weapon;
    if(inp.reload&&p.ammo<w.mag){ this.startReload(p); }
    if(p.reloadT>0) return;
    if(p.fireCd>0) return;
    if(w.chargeTime>0){
      if(inp.fire&&!p.charging){ p.charging=true; p.chargeT=0; this.events.push({type:'chargeStart',pid:p.id}); }
      if(p.charging){
        p.chargeT+=dt;
        if(inp.fireReleased||!inp.fire){
          const power=Math.min(1,p.chargeT/w.chargeTime);
          p.charging=false; p.chargeT=0;
          this.doFire(p,power);
        }
      }
      return;
    }
    if(inp.fire) this.doFire(p,1);
  }
  doFire(p,power){
    const w=p.char.weapon;
    if(p.ammo<=0){ this.startReload(p); return; }
    const frMult=p.eleganceT>0?2:1;
    p.fireCd=1/(w.rof*frMult);
    p.ammo--;
    p.recoil=Math.min(0.06,p.recoil+w.kick*(w.chargeTime?0.4+power:1));
    const origin=p.eye(new THREE.Vector3());
    this.events.push({type:'shot',pid:p.id,kind:w.kind,charge:power,pos:origin.clone()});
    if(w.kind==='hitscan'){
      for(let pel=0;pel<w.pellets;pel++){
        const dir=this.fireDir(p,w.spread*(w.chargeTime?(1.3-power*1.2):1));
        const start=origin.clone().addScaledVector(dir,0.7);
        const worldHit=this.rayWorld(start,dir,w.range);
        const worldDist=worldHit?worldHit.dist:w.range;
        const end=worldHit?worldHit.point:start.clone().addScaledVector(dir,w.range);
        // попадания по игрокам
        const hits=[];
        for(const o of this.players){
          if(!o.alive||o===p||o.isDummy===false&&false) continue;
          if(!p.isEnemyOf(o)) continue;
          const h=this.rayPlayer(start,dir,o);
          if(h&&h.t<=worldDist&&h.t<w.range) hits.push({o,h});
        }
        hits.sort((a,b)=>a.h.t-b.h.t);
        if(!w.pierce&&hits.length) hits.length=1;
        for(const {o,h} of hits){
          let dmg=w.dmg;
          if(w.chargeTime) dmg*= (0.35+power*1.05);
          if(p.railBuffT>0) dmg*=2.4;
          if(h.head) dmg*=2;
          if(power>=1&&w.chargeTime) dmg*=1.3;
          // спад на дистанции
          const fall=h.t>30?Math.max(0.55,1-(h.t-30)/220):1;
          dmg*=fall;
          const knock=dir.clone().multiplyScalar(w.push? (w.push) : 1.6);
          if(w.chargeTime&&power>=1) knock.multiplyScalar(2.2);
          o.vel.add(knock);
          this.applyDamage(o,dmg,p,{headshot:h.head,weaponName:w.name});
        }
        let tracerEnd=end;
        if(hits.length&&!w.pierce) tracerEnd=hits[0].h.point;
        else if(hits.length&&w.pierce) tracerEnd=hits[hits.length-1].h.point;
        this.events.push({type:'tracer',pid:p.id,a:start.clone(),b:tracerEnd.clone(),color:p.railBuffT>0?0xff5ad2:w.tracer,width:w.tracerW*(w.chargeTime?0.6+power*0.9:1)*(p.railBuffT>0?1.8:1),life:w.chargeTime&&power>=1?0.22:0.09});
        if(worldHit&&(!hits.length||worldDist<hits[0].h.t)) this.events.push({type:'spark',pos:worldHit.point.clone(),color:0xffe9a8});
      }
    } else if(w.kind==='projectile'){
      const dir=this.fireDir(p,w.spread);
      const start=origin.clone().addScaledVector(dir,0.9); start.y-=0.15;
      const vel=dir.multiplyScalar(w.projSpeed).addScaledVector(p.vel,0.25);
      this.spawnProjectile(p,start,vel,w.projType,w.dmg,w.blast,w.tracer,{bounce:w.bounce||0,grav:w.projType==='grenade'?20:2});
    }
    if(p.ammo<=0) this.startReload(p);
  }
  startReload(p){
    const w=p.char.weapon;
    if(p.reloadT>0) return;
    p.reloadT=w.reload; p.charging=false; p.chargeT=0;
    this.events.push({type:'reloadStart',pid:p.id});
  }
  spawnProjectile(owner,pos,vel,type,dmg,blast,color,opts={}){
    const mesh=projMesh(type,color);
    mesh.position.copy(pos);
    if(type==='rocket') mesh.lookAt(_v1.copy(pos).add(vel));
    this.scene.add(mesh);
    const pr={id:SEQ++,ownerId:owner.id,pos:pos.clone(),vel:vel.clone(),type,dmg,blast,color,bounce:opts.bounce||0,grav:opts.grav||0,life:5,mesh,age:0,trailT:0,visualOnly:!!opts.visualOnly};
    this.projectiles.push(pr);
    if(!opts.visualOnly) this.events.push({type:'projSpawn',id:pr.id,ownerId:owner.id,pos:pos.clone(),vel:vel.clone(),projType:type,color,dmg,blast});
    return pr;
  }
  spawnVisualProjectile(data){
    const pr=this.spawnProjectile({id:data.ownerId},data.pos.clone(),data.vel.clone(),data.projType,data.dmg,data.blast,data.color,{bounce:data.projType==='grenade'?2:0,grav:data.projType==='grenade'?20:2,visualOnly:true});
    return pr;
  }
  explosionDamage(pos,radius,dmg,owner,opts={}){
    const color=opts.color||0xff9a3d;
    this.events.push({type:'explosion',pos:pos.clone(),color,radius,big:radius>4.5});
    for(const o of this.players){
      if(!o.alive) continue;
      const center=o.torso(new THREE.Vector3());
      const d=center.distanceTo(pos);
      const R=radius+1.1;
      if(d>R) continue;
      const fall=Math.max(0,1-d/R);
      const isSelf=owner===o;
      const isAlly=owner&&this.formatKind==='team'&&owner.team===o.team&&!isSelf;
      // отброс всем (включая союзников — буст тиммейтов это весело)
      const dir=_v1.subVectors(center,pos);
      if(dir.lengthSq()<0.01) dir.set(0,1,0); dir.normalize();
      if(dir.y<0.35) dir.y=0.35;
      dir.normalize();
      const push=(opts.push||17)*fall*(isSelf?1.2:1);
      o.vel.addScaledVector(dir,push);
      o.vel.y+=3.5*fall;
      o.grounded=false;
      if(!isAlly){
        const direct=d<radius?dmg*(0.35+0.65*fall):dmg*fall*0.6;
        this.applyDamage(o,direct,owner,{isExplosion:true,weaponName:owner?owner.char.weapon.name:'Взрыв'});
      }
    }
    // цепочка по бочкам
    for(const b of this.barrels){
      if(b.alive&&b.basePos.distanceTo(pos)<radius+1.4&&b.fuseT<=0){ b.fuseT=0.1+Math.random()*0.15; b.fuseOwner=owner; }
    }
  }
  projectilesStep(dt){
    for(let i=this.projectiles.length-1;i>=0;i--){
      const pr=this.projectiles.splice(i,1)[0];
      // временно убираем — вернём обратно в массив если жив
      pr.age+=dt; pr.life-=dt;
      pr.vel.y-=pr.grav*dt;
      pr.trailT-=dt;
      if(pr.trailT<=0){ pr.trailT=0.035; this.events.push({type:'trail',pos:pr.pos.clone(),color:pr.color}); }
      let dead=false;
      const steps=Math.max(1,Math.ceil(pr.vel.length()*dt/0.4));
      const sdt=dt/steps;
      for(let s=0;s<steps&&!dead;s++){
        pr.pos.addScaledVector(pr.vel,sdt);
        // мир
        const boxHit=this.pointInBoxes(pr.pos,0.16);
        if(boxHit){
          if(pr.bounce>0){
            // отражение по минимальной оси проникновения
            const pens=[Math.abs(pr.pos.x-boxHit.min.x),Math.abs(boxHit.max.x-pr.pos.x),Math.abs(pr.pos.y-boxHit.min.y),Math.abs(boxHit.max.y-pr.pos.y),Math.abs(pr.pos.z-boxHit.min.z),Math.abs(boxHit.max.z-pr.pos.z)];
            const mi=pens.indexOf(Math.min(...pens));
            if(mi===0){pr.pos.x=boxHit.min.x-0.18;pr.vel.x*=-0.55;} else if(mi===1){pr.pos.x=boxHit.max.x+0.18;pr.vel.x*=-0.55;}
            else if(mi===2){pr.pos.y=boxHit.min.y-0.18;pr.vel.y*=-0.5;} else if(mi===3){pr.pos.y=boxHit.max.y+0.18;pr.vel.y*=-0.45;}
            else if(mi===4){pr.pos.z=boxHit.min.z-0.18;pr.vel.z*=-0.55;} else {pr.pos.z=boxHit.max.z+0.18;pr.vel.z*=-0.55;}
            pr.vel.multiplyScalar(0.86); pr.bounce--;
            this.events.push({type:'spark',pos:pr.pos.clone(),color:pr.color});
          } else { dead=true; this.detonate(pr); }
          break;
        }
        if(pr.pos.y<0.16){
          if(pr.bounce>0){ pr.pos.y=0.16; pr.vel.y*=-0.5; pr.vel.x*=0.8; pr.vel.z*=0.8; pr.bounce--; this.events.push({type:'spark',pos:pr.pos.clone(),color:pr.color}); }
          else { pr.pos.y=0.16; dead=true; this.detonate(pr); break; }
        }
        // игроки (не владелец в первые 0.12 сек)
        if(!pr.visualOnly){
          const owner=this.playersById.get(pr.ownerId);
          for(const o of this.players){
            if(!o.alive) continue;
            if(owner&&o===owner&&pr.age<0.15) continue;
            if(owner&&!owner.isEnemyOf(o)&&owner.formatKind!=='x') { /* союзники не триггерят */ if(this.formatKind==='team'&&owner.team===o.team) continue; }
            const c=o.torso(_v2);
            if(pr.pos.distanceTo(c)<0.75){ dead=true; this.detonate(pr); break; }
          }
          if(dead) break;
        }
      }
      if(pr.life<=0&&!dead){ this.detonate(pr); dead=true; }
      if(dead){ this.scene.remove(pr.mesh); }
      else { this.projectiles.push(pr); pr.mesh.position.copy(pr.pos); if(pr.type==='rocket'){ _v3.copy(pr.pos).add(pr.vel); pr.mesh.lookAt(_v3);} }
    }
  }
  detonate(pr){
    if(pr.visualOnly) return; // хост пришлёт explosion-событие
    const owner=this.playersById.get(pr.ownerId)||null;
    this.explosionDamage(pr.pos.clone(),pr.blast,pr.dmg,owner,{color:pr.color});
  }
  // ---------- способности ----------
  tryDash(p,power=17,inp=null){
    if(p.dashCdT>0) return false;
    _v1.copy(p.forward()); // с pitch — можно дэшиться вверх
    if(inp&&(inp.fwd||inp.strafe)){
      const fwd=_v2.set(-Math.sin(p.yaw),0,-Math.cos(p.yaw));
      const right=_v3.set(Math.cos(p.yaw),0,-Math.sin(p.yaw));
      _v1.copy(fwd).multiplyScalar(inp.fwd).addScaledVector(right,inp.strafe);
      if(_v1.lengthSq()<0.01)_v1.copy(fwd);
      _v1.normalize();
      _v1.y+=Math.sin(p.pitch)*0.55; _v1.normalize();
    }
    const hs=Math.hypot(p.vel.x,p.vel.z);
    p.vel.x=_v1.x*power; p.vel.z=_v1.z*power;
    p.vel.y=Math.max(p.vel.y,_v1.y*power*0.6);
    if(hs>power){ /* распрыжка быстрее дэша — не режем */ }
    p.dashCdT=1.15; p.grounded=false;
    this.events.push({type:'dashFx',pid:p.id,pos:p.torso(new THREE.Vector3())});
    return true;
  }
  blinkPlayer(p,dist){
    const from=p.pos.clone();
    const dir=p.forward(new THREE.Vector3());
    const eye=p.eye(new THREE.Vector3());
    const hit=this.rayWorld(eye,dir,dist+1);
    const travel=hit?Math.max(0.5,hit.dist-1.2):dist;
    const target=p.pos.clone().addScaledVector(dir,travel);
    // не проваливаемся в боксы: проверяем торс
    let ok=false;
    for(let d=travel;d>0.5;d-=0.5){
      _v1.copy(p.pos).addScaledVector(dir,d);
      if(!this.pointInBoxes(new THREE.Vector3(_v1.x,_v1.y+1.0,_v1.z),0.3)){ target.copy(_v1); ok=true; break; }
    }
    if(!ok) return false;
    p.pos.copy(target);
    if(p.pos.y<0)p.pos.y=0;
    this.events.push({type:'blinkFx',pid:p.id,from,to:p.pos.clone()});
    return true;
  }
  abilityStep(p,inp,dt){
    const ab=p.char.ability;
    // перезарядка triple dash
    if(ab.type==='tripledash'){
      if(p.dashCharges<3){ p.dashChargeT+=dt; if(p.dashChargeT>=(ab.cd)/3){ p.dashChargeT=0; p.dashCharges++; } }
      if(inp.ability&&p.dashCharges>0&&p.dashCdT<=0){ p.dashCharges--; this.tryDash(p,18,inp); this.events.push({type:'abilityFx',pid:p.id,kind:ab.type}); }
      return;
    }
    if(p.abilityCd>0) return;
    if(!inp.ability) return;
    const cd=ab.cd;
    let used=false;
    switch(ab.type){
      case 'flight': p.flyT=6; used=true; this.events.push({type:'abilityFx',pid:p.id,kind:'flight'}); break;
      case 'dash_heal': if(this.tryDash(p,16,inp)){ this.heal(p,35); p.buffSpeedT=Math.max(p.buffSpeedT,2); used=true; } break;
      case 'blink': used=this.blinkPlayer(p,9); break;
      case 'shield': p.shieldHp=Math.max(p.shieldHp,160); p.shieldT=4; used=true; this.events.push({type:'abilityFx',pid:p.id,kind:'shield',pos:p.torso(new THREE.Vector3())}); break;
      case 'splashdash': { const d=p.forward(new THREE.Vector3()); p.vel.x=d.x*15; p.vel.z=d.z*15; p.vel.y=Math.max(p.vel.y,d.y*13+8.5); p.grounded=false; used=true; this.events.push({type:'dashFx',pid:p.id,pos:p.torso(new THREE.Vector3())}); } break;
      case 'shadowstep': {
        let best=null,bd=42;
        for(const o of this.players){ if(o.alive&&p.isEnemyOf(o)){ const d=p.pos.distanceTo(o.pos); if(d<bd){bd=d;best=o;} } }
        if(best){ const from=p.pos.clone(); const fwd=best.forward(new THREE.Vector3()); p.pos.copy(best.pos).addScaledVector(fwd,-1.4); p.pos.y=best.pos.y; p.yaw=Math.atan2(-fwd.x,-fwd.z)*-1; p.yaw=yawPitchFromDir(fwd).yaw; this.events.push({type:'blinkFx',pid:p.id,from,to:p.pos.clone()}); used=true; }
        else used=this.blinkPlayer(p,10);
      } break;
      case 'turret': { const dir=p.forward(new THREE.Vector3()); const at=p.pos.clone().addScaledVector(dir,1.6); at.y=p.pos.y+1.1; this.spawnTurret(p,at); used=true; } break;
      case 'superjump': { const d=p.forward(new THREE.Vector3()); p.vel.y=17.5; p.vel.x+=d.x*8; p.vel.z+=d.z*8; p.grounded=false; used=true; this.events.push({type:'abilityFx',pid:p.id,kind:'superjump'}); } break;
      case 'glide': p.glideT=4; used=true; this.events.push({type:'abilityFx',pid:p.id,kind:'glide'}); break;
      case 'featherdash': if(this.tryDash(p,16,inp)){ this.heal(p,20); this.schedule(0.18,()=>{ if(p.alive){ p.dashCdT=0; this.tryDash(p,16,inp);} }); used=true; } break;
      case 'smokeblink': used=this.blinkPlayer(p,10); this.events.push({type:'smoke',pos:p.torso(new THREE.Vector3())}); break;
      case 'perfectdodge': if(this.tryDash(p,17,inp)){ p.resistT=2; used=true; } break;
      case 'iaido': { const d=p.forward(new THREE.Vector3()); p.vel.x=d.x*26; p.vel.z=d.z*26; p.vel.y=Math.max(p.vel.y,1.5); p.iaidoT=0.30; p.iaidoHits=new Set(); p.grounded=false; used=true; this.events.push({type:'abilityFx',pid:p.id,kind:'iaido'}); } break;
      default: if(this.tryDash(p,16,inp)) used=true;
    }
    if(used){ p.abilityCd=cd; this.events.push({type:'abilityUsed',pid:p.id}); }
  }
  meleeStep(p,inp){
    if(!inp.melee||p.meleeCd>0) return;
    p.meleeCd=0.55;
    this.events.push({type:'meleeSwing',pid:p.id});
    const dir=p.forward(new THREE.Vector3());
    const eye=p.eye(new THREE.Vector3());
    for(const o of this.players){
      if(!o.alive||o===p||!p.isEnemyOf(o)) continue;
      const to=o.torso(new THREE.Vector3()).sub(eye);
      const d=to.length();
      if(d<3.0&&to.normalize().dot(dir)>0.45){
        const dmg=p.char.id==='tsurugi'?55:38;
        o.vel.addScaledVector(dir,11); o.vel.y+=4.5;
        this.applyDamage(o,dmg,p,{weaponName:p.char.id==='tsurugi'?'Катана':'Ближний бой'});
        this.events.push({type:'meleeHit',pid:p.id,victimId:o.id});
      }
    }
  }
  // ---------- ультимейты ----------
  ultStep(p,inp){
    if(!inp.ult||p.ultEnergy<100||p.laserT>0) return;
    p.ultEnergy=0; p.wasUltFull=false;
    const type=p.char.ult.type;
    this.events.push({type:'ultCast',pid:p.id,kind:type});
    const eye=p.eye(new THREE.Vector3());
    const dir=p.forward(new THREE.Vector3());
    switch(type){
      case 'laser': p.laserT=3; p.affected=new Set(); break;
      case 'barrage': {
        for(let i=0;i<8;i++){
          const d=this.fireDir(p,0.16); d.y+=0.35; d.normalize();
          const st=eye.clone().addScaledVector(d,1.2);
          this.spawnProjectile(p,st,d.multiplyScalar(30), 'grenade',48,3.8,0xffd166,{bounce:1,grav:20});
        }
      } break;
      case 'volley': {
        for(let i=0;i<7;i++){
          const yawOff=(i-3)*0.09;
          const d=dir.clone(); const ry=yawOff;
          const cos=Math.cos(ry),sin=Math.sin(ry);
          const nx=d.x*cos - d.z*sin, nz=d.x*sin + d.z*cos;
          const nd=new THREE.Vector3(nx,d.y+0.28,nz).normalize();
          const st=eye.clone().addScaledVector(nd,1.2);
          this.spawnProjectile(p,st,nd.multiplyScalar(36),'grenade',55,4.2,0xffd166,{bounce:2,grav:20});
        }
      } break;
      case 'railburst': p.railBuffT=5; this.events.push({type:'abilityFx',pid:p.id,kind:'railburst'}); break;
      case 'buff': p.thrillT=6; p.invulnT=Math.max(p.invulnT,6); p.expectedHeal=null; this.events.push({type:'abilityFx',pid:p.id,kind:'thrill'}); break;
      case 'elegance': p.eleganceT=6; p.invulnT=Math.max(p.invulnT,1.2); this.events.push({type:'abilityFx',pid:p.id,kind:'elegance'}); break;
      case 'wave': {
        this.events.push({type:'waveFx',pid:p.id,pos:eye.clone(),dir:dir.clone()});
        for(const o of this.players){
          if(!o.alive||o===p||!p.isEnemyOf(o)) continue;
          const to=o.torso(new THREE.Vector3()).sub(eye); const d=to.length();
          if(d<14&&to.normalize().dot(dir)>0.35){
            o.vel.addScaledVector(dir,20); o.vel.y+=6; o.grounded=false;
            this.applyDamage(o,55,p,{weaponName:'BIG WAVE'});
          }
        }
      } break;
      case 'meteor': {
        const d=new THREE.Vector3(dir.x,Math.max(-0.15,dir.y*0.4),dir.z).normalize();
        p.meteorDir=d; p.meteorT=0.55; p.grounded=false;
        this.events.push({type:'abilityFx',pid:p.id,kind:'meteor'});
      } break;
      case 'blackout': this.spawnZone(p,'blackout',p.torso(new THREE.Vector3()),11,5); break;
      case 'domain': {
        this.spawnZone(p,'domain',p.torso(new THREE.Vector3()),13,6);
        for(const o of this.players){ if(o.alive&&(this.formatKind==='ffa'?o===p:o.team===p.team)){ o.shieldHp=Math.min(120,o.shieldHp+70); this.events.push({type:'abilityFx',pid:o.id,kind:'domainShield'}); } }
      } break;
      case 'healnova': {
        this.events.push({type:'waveFx',pid:p.id,pos:eye.clone(),dir:dir.clone(),color:0x7dff9a});
        for(const o of this.players){ if(o.alive&&(this.formatKind==='ffa'?o===p:o.team===p.team)&&o.pos.distanceTo(p.pos)<15){ this.heal(o,60); o.buffSpeedT=Math.max(o.buffSpeedT,5); } }
      } break;
      case 'judgment': {
        const targets=this.enemiesOf(p).sort((a,b)=>p.pos.distanceTo(a.pos)-p.pos.distanceTo(b.pos)).slice(0,4);
        targets.forEach((t,i)=>{
          const tp=t.torso(new THREE.Vector3());
          this.schedule(0.25*i+0.3,()=>{
            this.events.push({type:'beamStrike',pos:tp.clone(),color:0xffb6d5,width:1.1});
            this.explosionDamage(tp.clone(),3.2,65,p,{color:0xff9ecd,push:10});
          });
        });
        if(!targets.length){ const tp=eye.clone().addScaledVector(dir,18); this.schedule(0.3,()=>{ this.events.push({type:'beamStrike',pos:tp.clone(),color:0xffb6d5,width:1.1}); this.explosionDamage(tp,3.4,65,p,{color:0xff9ecd,push:10}); }); }
      } break;
      case 'bombardment': {
        const hit=this.rayWorld(eye,dir,70);
        const center=hit?hit.point.clone():eye.clone().addScaledVector(dir,35);
        for(let i=0;i<6;i++){
          const off=new THREE.Vector3((Math.random()*2-1)*7,0,(Math.random()*2-1)*7);
          const tp=center.clone().add(off); tp.y=Math.max(0.6,center.y+1);
          this.schedule(0.35*i+0.4,()=>{
            this.events.push({type:'beamStrike',pos:tp.clone(),color:0xff9a3d,width:0.8});
            this.explosionDamage(tp.clone(),4.4,70,p,{color:0xff9a3d,push:16});
          });
        }
      } break;
      case 'thousand': {
        let strikes=0;
        const doStrike=()=>{
          if(!p.alive||strikes>=5) return;
          strikes++;
          const foes=this.enemiesOf(p).filter(o=>o.pos.distanceTo(p.pos)<34);
          if(foes.length){
            const t=foes[Math.floor(Math.random()*foes.length)];
            const from=p.pos.clone();
            const fwd=t.forward(new THREE.Vector3());
            p.pos.copy(t.pos).addScaledVector(fwd,-1.6); p.pos.y=t.pos.y;
            p.vel.set(0,3,0);
            p.yaw=yawPitchFromDir(fwd).yaw; p.pitch=0;
            this.applyDamage(t,42,p,{weaponName:'Тысяча клинков'});
            this.events.push({type:'blinkFx',pid:p.id,from,to:p.pos.clone()});
            this.events.push({type:'slashFx',pos:t.torso(new THREE.Vector3())});
          } else {
            this.tryDash(p,22,null);
          }
          if(strikes<5) this.schedule(0.16,doStrike);
        };
        doStrike();
      } break;
    }
  }
  spawnZone(owner,kind,pos,radius,dur){
    const color=kind==='blackout'?0x7a3cff:0x4dc3ff;
    const mesh=new THREE.Mesh(new THREE.SphereGeometry(radius,22,16),new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.16,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    mesh.position.copy(pos); this.group.add(mesh);
    const z={id:SEQ++,kind,pos:pos.clone(),radius,t:dur,ownerId:owner.id,team:owner.team,mesh,tickAcc:0};
    this.zones.push(z);
    this.events.push({type:'zoneSpawn',id:z.id,kind,pos:pos.clone(),radius,ownerId:owner.id,team:owner.team,dur});
    return z;
  }
  spawnTurret(owner,at){
    // старый дрон владельца заменяем
    for(let i=this.turrets.length-1;i>=0;i--){ if(this.turrets[i].ownerId===owner.id){ this.scene.remove(this.turrets[i].mesh); this.turrets.splice(i,1); } }
    const grp=new THREE.Group(); grp.position.copy(at);
    const body=new THREE.Mesh(new THREE.SphereGeometry(0.42,14,12),new THREE.MeshStandardMaterial({color:0xeaf2ff,emissive:owner.char.accent,emissiveIntensity:0.5,roughness:0.35})); body.castShadow=true; grp.add(body);
    const eye=new THREE.Mesh(new THREE.SphereGeometry(0.18,10,8),new THREE.MeshBasicMaterial({color:0xff3355})); eye.position.set(0,0.08,0.32); grp.add(eye);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.7,8),new THREE.MeshBasicMaterial({color:0x39415e})); barrel.rotation.x=Math.PI/2; barrel.position.set(0,-0.05,0.55); grp.add(barrel);
    const rotor=new THREE.Mesh(new THREE.TorusGeometry(0.55,0.05,6,20),new THREE.MeshBasicMaterial({color:owner.char.accent})); rotor.rotation.x=Math.PI/2; rotor.position.y=0.42; grp.add(rotor);
    this.group.add(grp);
    const t={id:SEQ++,ownerId:owner.id,pos:at.clone(),yaw:owner.yaw,pitch:0,life:12,fireCd:0,mesh:grp,rotor,visualOnly:false};
    this.turrets.push(t);
    this.events.push({type:'turretSpawn',id:t.id,ownerId:owner.id,pos:at.clone()});
    return t;
  }
  addTurretVisual(id,ownerId,pos){
    if(this.turrets.some(t=>t.id===id)) return;
    const owner=this.playersById.get(ownerId);
    const at=pos.clone();
    const t=this.spawnTurret(owner||{id:ownerId,char:CHAR_BY_ID.arisu,accent:0x7fd4ff,yaw:0},at);
    t.id=id; t.visualOnly=true; t.life=999;
  }
  turretsStep(dt){
    for(let i=this.turrets.length-1;i>=0;i--){
      const t=this.turrets[i];
      if(t.rotor) t.rotor.rotation.z+=dt*14;
      if(t.visualOnly) continue;
      t.life-=dt; t.fireCd-=dt;
      const owner=this.playersById.get(t.ownerId);
      let target=null,bd=28;
      if(owner){ for(const o of this.players){ if(o.alive&&owner.isEnemyOf(o)){ const d=t.pos.distanceTo(o.torso(_v1)); if(d<bd&&this.hasLOS(t.pos,o.torso(new THREE.Vector3()))){bd=d;target=o;} } } }
      if(target){
        const tp=target.torso(new THREE.Vector3());
        const dir=tp.sub(t.pos).normalize();
        const want=yawPitchFromDir(dir);
        t.yaw+=angleWrap(want.yaw-t.yaw)*Math.min(1,10*dt);
        t.pitch+=(want.pitch-t.pitch)*Math.min(1,10*dt);
        if(t.fireCd<=0){
          t.fireCd=0.34;
          const from=t.pos.clone(); from.y+=0.1;
          const d=this.fireDirForTurret(t,target);
          const hit=this.rayWorld(from,d,60);
          const end=hit?hit.point:from.clone().addScaledVector(d,60);
          const th=this.rayPlayer(from,d,target);
          this.events.push({type:'tracer',pid:t.ownerId,a:from.clone(),b:th?th.point:end.clone(),color:0x7fd4ff,width:0.05,life:0.08});
          this.events.push({type:'shot',pid:t.ownerId,kind:'hitscan',pos:from.clone(),quiet:true});
          if(th&&(!hit||th.t<hit.dist)) this.applyDamage(target,9,owner,{weaponName:'Sentry Drone'});
        }
      }
      if(t.mesh){ t.mesh.rotation.y=t.yaw+Math.PI; t.mesh.position.y=t.pos.y+Math.sin(this.elapsed*3+t.id)*0.06; }
      if(t.life<=0){ this.events.push({type:'turretDie',id:t.id,pos:t.pos.clone()}); this.group.remove(t.mesh); this.turrets.splice(i,1); }
    }
  }
  fireDirForTurret(t,target){
    const from=t.pos.clone();
    const tp=target.torso(new THREE.Vector3()).addScaledVector(target.vel,0.12);
    const d=tp.sub(from).normalize();
    d.x+=(Math.random()*2-1)*0.02; d.y+=(Math.random()*2-1)*0.02; d.z+=(Math.random()*2-1)*0.02;
    return d.normalize();
  }
  // ---------- главный шаг хоста ----------
  step(dt, inputs){
    if(this.finished) return;
    this.elapsed+=dt;
    if(this.timeLimit>0){ this.timeLeft-=dt; if(this.timeLeft<=0){ this.timeLeft=0; this.finishByTime(); } }
    // запланированные действия
    for(let i=this.scheduled.length-1;i>=0;i--){ this.scheduled[i].t-=dt; if(this.scheduled[i].t<=0){ const s=this.scheduled.splice(i,1)[0]; try{s.fn();}catch(e){} } }
    for(const p of this.players){
      if(!p.alive){ p.respawnT-=dt; if(p.respawnT<=0) this.respawn(p); continue; }
      let inp;
      if(p.bot) inp=p.bot.update(dt);
      else inp=(inputs&&inputs[p.id])||emptyInput();
      if(p.isDummy){ inp=emptyInput(); inp.yaw=p.yaw+=dt*0.4; }
      this.tickTimers(p,inp,dt);
      this.physicsStep(p,inp,dt);
      this.weaponsStep(p,inp,dt);
      this.abilityStep(p,inp,dt);
      this.meleeStep(p,inp);
      if(inp.dash) this.tryDash(p,17,inp);
      this.ultStep(p,inp);
      if(p.laserT>0) this.laserTick(p,dt);
    }
    this.projectilesStep(dt);
    this.turretsStep(dt);
    this.zonesStep(dt);
    this.pickupsStep(dt);
    this.barrelsStep(dt);
    this.padsStep(dt);
    this.objectivesStep(dt);
  }
  laserTick(p,dt){
    p.laserT-=dt;
    const dir=p.forward(new THREE.Vector3());
    const origin=p.eye(new THREE.Vector3()).addScaledVector(dir,1.0);
    const hit=this.rayWorld(origin,dir,95);
    const end=hit?hit.point:origin.clone().addScaledVector(dir,95);
    p.laserA=origin; p.laserB=end;
    if(!p.affected) p.affected=new Set();
    for(const o of this.players){
      if(!o.alive||o===p||!p.isEnemyOf(o)) continue;
      const h=this.rayPlayer(origin,dir,o);
      if(h&&h.t<origin.distanceTo(end)+1){
        const key=o.id;
        // непрерывный урон + сильный отброс
        o.vel.addScaledVector(dir,26*dt*3);
        this.applyDamage(o,175*dt,p,{weaponName:'HERO OF LIGHT',headshot:h.head});
        if(!p.affected.has(key)){ p.affected.add(key); }
      }
    }
    if(Math.random()<0.5) this.events.push({type:'trail',pos:end.clone(),color:0x6fd3ff});
    if(p.laserT<=0){ p.laserA=null; p.laserB=null; }
  }
  tickTimers(p,inp,dt){
    p.fireCd-=dt; p.abilityCd-=dt; p.dashCdT-=dt; p.meleeCd-=dt; p.padCdT-=dt;
    p.lastDamageT+=dt;
    if(p.reloadT>0){ p.reloadT-=dt; if(p.reloadT<=0){ p.ammo=p.char.weapon.mag; this.events.push({type:'reloadDone',pid:p.id}); } }
    const timers=['buffDamageT','buffSpeedT','invulnT','resistT','thrillT','railBuffT','eleganceT','jumpBuffT','flyT','glideT','shieldT'];
    for(const k of timers){ if(p[k]>0) p[k]-=dt; if(p[k]!==undefined&&p[k]<0)p[k]=0; }
    if(p.shieldT<=0&&p.shieldHp>0&&p.maxHp>0){ /* щит от брони остаётся до расхода; барьерный щит гаснет по таймеру отдельно */ if(p._barrier){ p.shieldHp=0; p._barrier=false; } }
    if(p.char.ability.type==='shield'&&p.shieldT>0) p._barrier=true;
    if(p.flyT>0&&p.char.id==='arisu_armed'){ p.airJumps=0; }
    // ульт-энергия от времени
    const rate=this.mode==='train'?6:1.7;
    const before=p.ultEnergy;
    p.ultEnergy=Math.min(100,p.ultEnergy+rate*dt);
    if(before<100&&p.ultEnergy>=100&&!p.wasUltFull){ p.wasUltFull=true; this.events.push({type:'ultReady',pid:p.id}); }
    // реген вне боя
    if(p.lastDamageT>5&&p.hp<p.maxHp){ p.hp=Math.min(p.maxHp,p.hp+6*dt); }
    if(p.char.id==='shiroko_terror'&&p.lastDamageT>3) p.hp=Math.min(p.maxHp,p.hp+3*dt);
    if(p.char.id==='mika_swim'&&p.lastDamageT>4) p.hp=Math.min(p.maxHp,p.hp+2*dt);
    void inp;
  }
  zonesStep(dt){
    for(let i=this.zones.length-1;i>=0;i--){
      const z=this.zones[i]; z.t-=dt; z.tickAcc+=dt;
      if(z.tickAcc>0.5){
        z.tickAcc=0;
        for(const p of this.players){
          if(!p.alive||p.pos.distanceTo(z.pos)>z.radius) continue;
          const owner=this.playersById.get(z.ownerId);
          const isAlly=this.formatKind==='team'?(owner&&p.team===owner.team):(p.id===z.ownerId);
          if(z.kind==='blackout'&&!isAlly&&owner){ this.applyDamage(p,9,owner,{weaponName:'DARK DEN'}); }
          if(z.kind==='domain'&&isAlly){ p.shieldHp=Math.min(120,p.shieldHp+8); }
          if(z.kind==='domain'&&!isAlly&&owner){ this.applyDamage(p,4,owner,{weaponName:'Math Domain'}); }
        }
      }
      if(z.t<=0){ this.events.push({type:'zoneDie',id:z.id}); this.group.remove(z.mesh); z.mesh.geometry.dispose(); this.zones.splice(i,1); }
    }
  }
  pickupsStep(dt){
    for(const pk of this.pickups){
      if(!pk.alive){ pk.timer-=dt; if(pk.timer<=0){ pk.alive=true; pk.mesh.visible=true; } continue; }
      for(const p of this.players){
        if(!p.alive) continue;
        const d=p.torso(_v1).distanceTo(pk.pos);
        if(d<1.7){
          let used=true;
          if(pk.type==='health'){ if(p.hp>=p.maxHp) used=false; else this.heal(p,55); }
          else if(pk.type==='armor'){ p.shieldHp=Math.min(120,p.shieldHp+60); }
          else if(pk.type==='damage'){ p.buffDamageT=6; }
          else if(pk.type==='speed'){ p.buffSpeedT=6; }
          if(used){
            pk.alive=false; pk.timer=12; pk.mesh.visible=false;
            p.ultEnergy=Math.min(100,p.ultEnergy+8);
            this.events.push({type:'pickup',pid:p.id,kind:pk.type,pos:pk.pos.clone()});
            break;
          }
        }
      }
    }
  }
  barrelsStep(dt){
    for(const b of this.barrels){
      if(!b.alive){ b.timer-=dt; if(b.timer<=0){ b.alive=true; b.mesh.visible=true; if(!this.boxes.includes(b.collider)) this.boxes.push(b.collider); } continue; }
      if(b.fuseT>0){
        b.fuseT-=dt;
        if(b.fuseT<=0){
          b.alive=false; b.timer=20; b.mesh.visible=false;
          const bi=this.boxes.indexOf(b.collider); if(bi>=0) this.boxes.splice(bi,1);
          const center=b.basePos.clone(); center.y+=0.8;
          this.explosionDamage(center,4.6,85,b.fuseOwner||null,{color:0xff9a3d,push:19});
          b.fuseOwner=null;
        }
      }
    }
  }
  explodeBarrelAt(center,owner){
    this.explosionDamage(center,4.6,85,owner,{color:0xff9a3d,push:19});
  }
  padsStep(dt){
    void dt;
    for(const p of this.players){
      if(!p.alive||p.padCdT>0) continue;
      for(const pad of this.map.pads||[]){
        const dx=p.pos.x-pad.pos.x, dz=p.pos.z-pad.pos.z;
        if(dx*dx+dz*dz<pad.radius*pad.radius&&Math.abs(p.pos.y-pad.pos.y)<1.6){
          p.vel.y=pad.power; p.vel.x*=1.25; p.vel.z*=1.25; p.grounded=false; p.padCdT=0.6;
          this.events.push({type:'jumpPad',pid:p.id,pos:pad.pos.clone()});
          break;
        }
      }
    }
  }
  objectivesStep(dt){
    // точки
    if(this.mode==='dom'){
      for(const pt of this.points){
        let c0=0,c1=0;
        for(const p of this.players){
          if(!p.alive) continue;
          const d=Math.hypot(p.pos.x-pt.pos.x,p.pos.z-pt.pos.z);
          if(d<pt.radius&&Math.abs(p.pos.y-pt.pos.y)<5){ if(p.team===0)c0++; else if(p.team===1)c1++; }
        }
        if(c0>0&&c1===0){ if(pt.owner!==0){ pt.capTeam=0; pt.cap+=dt*(0.45+c0*0.18); if(pt.cap>=1){ pt.owner=0; pt.cap=0; pt.capTeam=-1; this.events.push({type:'pointCapture',pointId:pt.id,team:0,pos:pt.pos.clone()}); this.addScoreTeam(0,5); } } }
        else if(c1>0&&c0===0){ if(pt.owner!==1){ pt.capTeam=1; pt.cap+=dt*(0.45+c1*0.18); if(pt.cap>=1){ pt.owner=1; pt.cap=0; pt.capTeam=-1; this.events.push({type:'pointCapture',pointId:pt.id,team:1,pos:pt.pos.clone()}); this.addScoreTeam(1,5); } } }
        else if(c0===0&&c1===0){ pt.cap=Math.max(0,pt.cap-dt*0.25); if(pt.capTeam>=0&&pt.cap<=0)pt.capTeam=-1; }
        if(pt.owner>=0){ pt.tickT+=dt; if(pt.tickT>=5){ pt.tickT=0; this.addScoreTeam(pt.owner,4); this.events.push({type:'pointTick',pointId:pt.id,team:pt.owner}); } }
      }
    }
    // флаги
    if(this.mode==='ctf'&&this.formatKind==='team'){
      for(const f of this.flags){
        const enemyTeam=1-f.team;
        // подбор
        if(f.state==='home'){
          for(const p of this.players){
            if(!p.alive||p.team!==enemyTeam||p.carryingFlag!==null) continue;
            if(p.pos.distanceTo(_v1.set(f.home.x,f.home.y,p.pos.z))<2.2&&Math.abs(p.pos.y-f.home.y)<4){
              // дистанция по XZ
              if(Math.hypot(p.pos.x-f.home.x,p.pos.z-f.home.z)<2.0){ f.state='carried'; f.carrierId=p.id; p.carryingFlag=f.team; this.events.push({type:'flagPickup',team:f.team,pid:p.id}); break; }
            }
          }
        } else if(f.state==='dropped'){
          for(const p of this.players){
            if(!p.alive) continue;
            if(Math.hypot(p.pos.x-f.dropPos.x,p.pos.z-f.dropPos.z)<2.0&&Math.abs(p.pos.y-f.dropPos.y)<3.5){
              if(p.team===f.team){ f.state='home'; f.carrierId=null; this.events.push({type:'flagReturn',team:f.team,pid:p.id}); }
              else if(p.carryingFlag===null){ f.state='carried'; f.carrierId=p.id; p.carryingFlag=f.team; this.events.push({type:'flagPickup',team:f.team,pid:p.id}); }
              break;
            }
          }
        }
        // сдача
        if(f.state==='carried'&&f.carrierId){
          const c=this.playersById.get(f.carrierId);
          if(c&&c.alive){
            const ownHome=this.flags[c.team].home;
            if(Math.hypot(c.pos.x-ownHome.x,c.pos.z-ownHome.z)<2.6&&Math.abs(c.pos.y-ownHome.y)<4.5&&this.flags[c.team].state==='home'){
              this.teamScore[c.team]+=2; c.score+=2;
              this.events.push({type:'flagCapture',team:c.team,pid:c.id});
              c.carryingFlag=null; f.state='home'; f.carrierId=null;
              this.checkWin();
            }
          }
        }
      }
    }
    // ядро
    if(this.mode==='orb'){
      if(!this.orb.carrierId){
        for(const p of this.players){
          if(!p.alive) continue;
          if(p.pos.distanceTo(_v1.set(this.orb.pos.x,this.orb.pos.y-1,p.pos.z))<3&&Math.abs(p.pos.y-this.orb.pos.y)<3.5){
            if(Math.hypot(p.pos.x-this.orb.pos.x,p.pos.z-this.orb.pos.z)<1.9){
              this.orb.carrierId=p.id; p.carryingOrb=true;
              this.events.push({type:'orbPickup',pid:p.id});
              break;
            }
          }
        }
      } else {
        const c=this.playersById.get(this.orb.carrierId);
        if(c&&c.alive){
          this.orb.pos.set(c.pos.x,c.pos.y+2.5,c.pos.z);
          this.orbTickT+=dt;
          if(this.orbTickT>=1){
            this.orbTickT-=1;
            if(this.formatKind==='team'){ this.teamScore[c.team]++; c.score++; this.checkWin(); }
            else { c.score++; this.checkWin(); }
            this.events.push({type:'orbTick',pid:c.id});
          }
        }
      }
    }
  }
  // ---------- клиент: предсказание и синхронизация ----------
  clientStep(dt,inp){
    const p=this.localPlayer;
    if(!p||!p.alive) return;
    this.tickTimers(p,inp,dt);
    this.physicsStep(p,inp,dt);
    this.padsStep(dt);
    // локальный заряд для вьюмодели
    const w=p.char.weapon;
    if(w.chargeTime>0){
      if(inp.fire&&!p.charging){ p.charging=true; p.chargeT=0; }
      if(p.charging){ p.chargeT+=dt; if(inp.fireReleased||!inp.fire){ p.charging=false; p.chargeT=0; } }
    }
  }
  syncSnapshot(snap){
    this.timeLeft=snap.timeLeft??this.timeLeft;
    this.elapsed=snap.elapsed??this.elapsed;
    this.finished=!!snap.finished; this.winner=snap.winner||null;
    if(snap.teamScore) this.teamScore=snap.teamScore;
    for(const sp of snap.players||[]){
      const p=this.playersById.get(sp.id); if(!p) continue;
      if(!p.netPos) p.netPos=new THREE.Vector3();
      p.netPos.set(sp.x,sp.y,sp.z);
      p.netYaw=sp.yaw; p.netPitch=sp.pitch;
      if(sp.vx!==undefined) p.vel.set(sp.vx,sp.vy,sp.vz);
      p.hp=sp.hp; p.maxHp=sp.max||p.maxHp; p.shieldHp=sp.shield||0;
      p.alive=sp.alive; p.ultEnergy=sp.ult||0; p.abilityCd=sp.acd||0; p.dashCdT=sp.dcd||0;
      p.ammo=sp.ammo; p.reloadT=sp.reload||0; p.fireCd=sp.fcd||0;
      p.kills=sp.kills||0; p.deaths=sp.deaths||0; p.score=sp.score||0;
      p.flyT=sp.fly?1:0; p.glideT=sp.glide?1:0; p.laserT=sp.laser?0.2:0;
      p.buffSpeedT=sp.spd?1:0; p.buffDamageT=sp.dmg?1:0; p.invulnT=sp.inv?1:0; p.thrillT=sp.thrill?1:0;
      p._clientLaser=sp.laser?{a:new THREE.Vector3(sp.lax||0,sp.lay||0,sp.laz||0),b:new THREE.Vector3(sp.lbx||0,sp.lby||0,sp.lbz||0)}:null;
      // локального игрока не телепортируем агрессивно — reconciler в updateVisuals
      if(p.isLocal){ p._serverPos=p.netPos.clone(); p._serverVel=p.vel.clone(); p._serverYaw=sp.yaw; p._serverPitch=sp.pitch; }
    }
    // точки
    (snap.points||[]).forEach((sp,i)=>{ const pt=this.points[i]; if(pt){ pt.owner=sp.owner; pt.capTeam=sp.capTeam; pt.cap=sp.cap; } });
    (snap.flags||[]).forEach((sf,i)=>{ const f=this.flags[i]; if(f){ f.state=sf.state; f.carrierId=sf.carrier; f.dropPos.set(sf.x,sf.y,sf.z); } });
    if(snap.orb){ this.orb.carrierId=snap.orb.carrier; this.orb.pos.set(snap.orb.x,snap.orb.y,snap.orb.z); }
    (snap.pickups||[]).forEach((alive,i)=>{ const pk=this.pickups[i]; if(pk){ pk.mesh.visible=alive; } });
    (snap.barrels||[]).forEach((alive,i)=>{ const b=this.barrels[i]; if(b){ b.mesh.visible=alive; } });
    // турели и зоны визуально
    const seenT=new Set();
    for(const st of snap.turrets||[]){ seenT.add(st.id); this.addTurretVisual(st.id,st.ownerId,new THREE.Vector3(st.x,st.y,st.z)); const t=this.turrets.find(x=>x.id===st.id); if(t){ t.yaw=st.yaw||0; } }
    for(let i=this.turrets.length-1;i>=0;i--){ if(!seenT.has(this.turrets[i].id)){ this.group.remove(this.turrets[i].mesh); this.turrets.splice(i,1); } }
    const seenZ=new Set();
    for(const sz of snap.zones||[]){
      seenZ.add(sz.id);
      if(!this.zones.some(z=>z.id===sz.id)){
        const owner=this.playersById.get(sz.ownerId)||{id:sz.ownerId,team:sz.team,char:CHAR_BY_ID.arisu};
        const z=this.spawnZone(owner,sz.kind,new THREE.Vector3(sz.x,sz.y,sz.z),sz.radius,9999);
        z.id=sz.id; z.t=9999;
      }
    }
    for(let i=this.zones.length-1;i>=0;i--){ if(!seenZ.has(this.zones[i].id)){ this.group.remove(this.zones[i].mesh); this.zones.splice(i,1); } }
  }
  buildSnapshot(fxEvents){
    const r2=v=>Math.round(v*100)/100;
    const players=this.players.map(p=>({
      id:p.id, x:r2(p.pos.x),y:r2(p.pos.y),z:r2(p.pos.z), vx:r2(p.vel.x),vy:r2(p.vel.y),vz:r2(p.vel.z),
      yaw:r2(p.yaw), pitch:r2(p.pitch), hp:Math.ceil(p.hp), max:p.maxHp, shield:Math.ceil(p.shieldHp),
      alive:p.alive, ult:Math.round(p.ultEnergy), acd:r2(Math.max(0,p.abilityCd)), acdMax:p.char.ability.cd,
      dcd:r2(Math.max(0,p.dashCdT)), ammo:p.ammo, reload:r2(Math.max(0,p.reloadT)), fcd:r2(Math.max(0,p.fireCd)),
      kills:p.kills, deaths:p.deaths, score:p.score,
      fly:p.flyT>0, glide:p.glideT>0, laser:p.laserT>0,
      lax:p.laserA?r2(p.laserA.x):0, lay:p.laserA?r2(p.laserA.y):0, laz:p.laserA?r2(p.laserA.z):0,
      lbx:p.laserB?r2(p.laserB.x):0, lby:p.laserB?r2(p.laserB.y):0, lbz:p.laserB?r2(p.laserB.z):0,
      spd:p.buffSpeedT>0, dmg:p.buffDamageT>0, inv:p.invulnT>0, thrill:p.thrillT>0,
    }));
    return {
      t:'snap', timeLeft:this.timeLimit>0?r2(Math.max(0,this.timeLeft)):-1, elapsed:r2(this.elapsed),
      finished:this.finished, winner:this.winner, teamScore:this.teamScore,
      players,
      points:this.points.map(pt=>({owner:pt.owner,capTeam:pt.capTeam,cap:r2(pt.cap)})),
      flags:this.flags.map(f=>({state:f.state,carrier:f.carrierId,x:r2(f.carrierId?(this.playersById.get(f.carrierId)?.pos.x||0):(f.state==='dropped'?f.dropPos.x:f.home.x)),y:r2(f.state==='dropped'?f.dropPos.y:f.home.y),z:r2(f.state==='dropped'?f.dropPos.z:f.home.z)})),
      orb:{carrier:this.orb.carrierId,x:r2(this.orb.pos.x),y:r2(this.orb.pos.y),z:r2(this.orb.pos.z)},
      pickups:this.pickups.map(p=>p.alive),
      barrels:this.barrels.map(b=>b.alive),
      turrets:this.turrets.map(t=>({id:t.id,ownerId:t.ownerId,x:r2(t.pos.x),y:r2(t.pos.y),z:r2(t.pos.z),yaw:r2(t.yaw)})),
      zones:this.zones.map(z=>({id:z.id,kind:z.kind,x:r2(z.pos.x),y:r2(z.pos.y),z:r2(z.pos.z),radius:z.radius,ownerId:z.ownerId,team:z.team})),
      fx:fxEvents||[],
    };
  }
  // ---------- визуал ----------
  updateVisuals(dt,tNow){
    // аватары и позиции
    for(const p of this.players){
      if(!this.authoritative&&!p.isLocal&&p.netPos){
        const d=p.pos.distanceTo(p.netPos);
        if(d>10){ p.pos.copy(p.netPos); }
        else { p.pos.lerp(p.netPos,Math.min(1,dt*14)); }
        p.yaw+=angleWrap(p.netYaw-p.yaw)*Math.min(1,dt*16);
        p.pitch+=(p.netPitch-p.pitch)*Math.min(1,dt*16);
      }
      if(!this.authoritative&&p.isLocal&&p._serverPos){
        // мягкая коррекция предсказания
        const diff=_v1.subVectors(p._serverPos,p.pos);
        const dist=diff.length();
        if(dist>3.5){ p.pos.copy(p._serverPos); p.vel.copy(p._serverVel||p.vel); }
        else if(dist>0.15){ p.pos.addScaledVector(diff,dt*3.2); }
      }
      const av=p.avatar;
      av.outer.position.copy(p.pos);
      const hs=Math.hypot(p.vel.x,p.vel.z);
      let faceYaw;
      if(hs>1.2) faceYaw=Math.atan2(p.vel.x,p.vel.z);
      else { const f=p.forward(_v4); faceYaw=Math.atan2(f.x,f.z); }
      // плавный поворот
      let cur=av.outer.rotation.y;
      av.outer.rotation.y=cur+angleWrap(faceYaw-cur)*Math.min(1,dt*14);
      av.update(dt,{speed:hs,grounded:p.grounded,firing:false,flying:p.flyT>0,dead:!p.alive,t:tNow+p.id*0.37});
      // щит-пузырь
      if(p.shieldBubble){ const show=p.shieldT>0||p._barrier===true; p.shieldBubble.visible=show&&p.alive; if(show){ p.shieldBubble.material.color.setHex(0x6fd3ff); } }
      // луч
      if(p.beamMesh){
        let a=null,b=null,w=0.5;
        if(this.authoritative&&p.laserT>0&&p.laserA){ a=p.laserA; b=p.laserB; w=0.85; }
        else if(!this.authoritative&&p._clientLaser){ a=p._clientLaser.a; b=p._clientLaser.b; w=0.85; }
        if(a&&b) p.beamMesh.set(a,b,w); else p.beamMesh.hide();
      }
    }
    // снаряды визуально уже двигаются в projectilesStep (клиент) — на клиенте вызываем visual step
    if(!this.authoritative) this.visualProjectilesStep(dt);
    // пикапы
    for(const pk of this.pickups){
      if(!pk.mesh.visible) continue;
      pk.mesh.rotation.y+=dt*2.2;
      pk.mesh.position.y=pk.baseY+Math.sin(tNow*2.4+pk.pos.x)*0.14;
    }
    // точки цвета
    for(const pt of this.points){
      let col=0x9aa7bd;
      if(pt.owner>=0) col=TEAM_COLORS[pt.owner%TEAM_COLORS.length];
      else if(pt.capTeam>=0) col=TEAM_COLORS[pt.capTeam%TEAM_COLORS.length];
      pt.ring.material.color.setHex(col);
      pt.pillar.material.color.setHex(pt.capTeam>=0&&pt.owner!==pt.capTeam?col:col);
      pt.pillar.material.opacity=pt.owner>=0?0.20:0.10;
      const s=1+Math.sin(tNow*2.5)*0.03; pt.ring.scale.set(s,s,s);
      if(pt.letter){ pt.letter.position.y=pt.pos.y+3.4+Math.sin(tNow*2+pt.pos.x)*0.15; }
    }
    // флаги
    for(const f of this.flags){
      if(f.carrierId){
        const c=this.playersById.get(f.carrierId);
        if(c){
          const fwd=c.forward(_v1); fwd.y=0; fwd.normalize();
          f.grp.position.set(c.pos.x-fwd.x*0.6,c.pos.y+0.4,c.pos.z-fwd.z*0.6);
          f.grp.rotation.y=Math.atan2(fwd.x,fwd.z)+Math.PI/2;
        }
      } else if(f.state==='dropped'){
        f.grp.position.set(f.dropPos.x,Math.max(0.2,f.dropPos.y)+Math.sin(tNow*3)*0.1,f.dropPos.z);
        f.cloth.material.color.setHex(0xffe14d);
      } else {
        f.grp.position.copy(f.home); f.grp.position.y=f.home.y+Math.sin(tNow*2+f.team)*0.06;
        f.cloth.material.color.setHex(TEAM_COLORS[f.team]);
      }
      f.cloth.rotation.y=Math.sin(tNow*5+f.team*2)*0.18;
    }
    // ядро
    {
      const o=this.orb;
      if(o.grp){
        o.grp.position.copy(o.pos);
        o.core.rotation.y+=dt*3; o.core.rotation.x+=dt*1.7;
        const hue=(tNow*0.25)%1;
        o.core.material.color.setHSL(hue,0.9,0.62);
        o.pillar.material.color.setHSL(hue,0.9,0.62);
        if(o.light) o.light.color.setHSL(hue,0.9,0.62);
      }
    }
    // зоны пульс
    for(const z of this.zones){ if(z.mesh){ z.mesh.material.opacity=0.13+Math.sin(tNow*3+z.id)*0.045; z.mesh.rotation.y+=dt*0.4; } }
    // турели визуал (хост обновляет в turretsStep, клиент — тут)
    if(!this.authoritative){
      for(const t of this.turrets){ if(t.rotor)t.rotor.rotation.z+=dt*14; if(t.mesh){ t.mesh.rotation.y=(t.yaw||0)+Math.PI; } }
    }
    // декаор карты анимируется в main через map.decoAnimated
  }
  visualProjectilesStep(dt){
    for(let i=this.projectiles.length-1;i>=0;i--){
      const pr=this.projectiles[i];
      if(!pr.visualOnly) continue;
      pr.age+=dt; pr.life-=dt;
      pr.vel.y-=pr.grav*dt;
      pr.pos.addScaledVector(pr.vel,dt);
      pr.mesh.position.copy(pr.pos);
      if(pr.type==='rocket'){ _v3.copy(pr.pos).add(pr.vel); pr.mesh.lookAt(_v3); }
      pr.trailT-=dt;
      if(pr.trailT<=0){ pr.trailT=0.04; this.fx.trail(pr.pos,pr.color,2,0.8,0.3,0.15); }
      const hitW=this.pointInBoxes(pr.pos,0.16)||pr.pos.y<0.16;
      if(hitW||pr.life<=0){ this.scene.remove(pr.mesh); this.projectiles.splice(i,1); }
    }
  }
  drainEvents(){
    const e=this.events; this.events=[];
    return e;
  }
  destroy(){
    this.scene.remove(this.group);
    for(const p of this.players){
      this.scene.remove(p.avatar.outer);
      if(p.beamMesh) this.scene.remove(p.beamMesh.grp);
    }
    for(const pr of this.projectiles) this.scene.remove(pr.mesh);
    this.projectiles.length=0;
  }
}
