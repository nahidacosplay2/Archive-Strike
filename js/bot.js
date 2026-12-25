import * as THREE from 'three';
import { emptyInput, forwardVec, yawPitchFromDir, angleWrap } from './sim.js';

const _v=new THREE.Vector3(), _v2=new THREE.Vector3(), _v3=new THREE.Vector3();

export class BotAI {
  constructor(game, p){
    this.game=game; this.p=p;
    this.thinkT=Math.random()*0.15;
    this.target=null; this.targetPos=new THREE.Vector3();
    this.strafeDir=1; this.strafeT=0;
    this.burstT=0; this.burstOn=false; this.reactionT=0;
    this.aimNoise={x:0,y:0}; this.noiseT=0;
    this.stuckT=0; this.lastPos=p.pos.clone();
    this.jumpHeldT=0;
    this.abilityChanceT=1;
    this.wanderYaw=p.yaw;
    this.slideT=0;
  }
  diffParams(){
    const d=this.p.botDiff;
    return d===0?{turn:3.2,noise:0.14,reaction:0.35,burst:[0.5,1.1],pause:[0.5,1.1],bhop:0.45,accelErr:0.35}
      : d===2?{turn:11,noise:0.035,reaction:0.05,burst:[1.2,2.6],pause:[0.05,0.3],bhop:0.95,accelErr:0.05}
      : {turn:6.5,noise:0.07,reaction:0.16,burst:[0.8,1.8],pause:[0.2,0.7],bhop:0.8,accelErr:0.14};
  }
  preferredRange(){
    const w=this.p.char.weapon;
    if(w.kind==='projectile') return 15;
    if(w.pellets>1) return 9;
    if(w.range>150) return 34;
    if(w.range>90) return 22;
    return 15;
  }
  pickGoal(){
    const g=this.game, p=this.p;
    const mode=g.mode;
    // флаги
    if(mode==='ctf'&&g.formatKind==='team'){
      const myFlag=g.flags[p.team], foeFlag=g.flags[1-p.team];
      if(p.carryingFlag!==null&&p.carryingFlag!==undefined) return {pos:myFlag.home.clone(),target:null};
      if(myFlag.state==='carried'&&myFlag.carrierId){ const c=g.playersById.get(myFlag.carrierId); if(c) return {pos:c.pos.clone(),target:c}; }
      if(foeFlag.state==='dropped') return {pos:foeFlag.dropPos.clone(),target:null};
      return {pos:foeFlag.home.clone(),target:null};
    }
    if(mode==='orb'){
      if(g.orb.carrierId===p.id){
        // убегаем от ближайшего врага, оставаясь не у стены
        let foe=null,bd=1e9;
        for(const o of g.enemiesOf(p)){ const d=p.pos.distanceTo(o.pos); if(d<bd){bd=d;foe=o;} }
        if(foe){ _v.copy(p.pos).sub(foe.pos); _v.y=0; _v.normalize().multiplyScalar(10); _v.add(p.pos); _v.x=THREE.MathUtils.clamp(_v.x,-g.half+4,g.half-4); _v.z=THREE.MathUtils.clamp(_v.z,-g.half+4,g.half-4); return {pos:_v.clone(),target:foe}; }
        return {pos:new THREE.Vector3(0,p.pos.y,0),target:null};
      }
      if(g.orb.carrierId){ const c=g.playersById.get(g.orb.carrierId); if(c) return {pos:c.pos.clone(),target:c}; }
      return {pos:g.orb.pos.clone(),target:null};
    }
    if(mode==='dom'&&g.formatKind==='team'){
      let best=null,bs=1e9;
      for(const pt of g.points){
        if(pt.owner===p.team&&pt.capTeam!==1-p.team) continue;
        const d=p.pos.distanceTo(pt.pos);
        if(d<bs){bs=d;best=pt;}
      }
      if(best) return {pos:new THREE.Vector3(best.pos.x,p.pos.y,best.pos.z),target:null,point:best};
      return {pos:new THREE.Vector3(0,p.pos.y,0),target:null};
    }
    // бой: ближайший враг (включая манекенов)
    let best=null,bd=1e9;
    for(const o of g.players){
      if(!o.alive||o===p) continue;
      if(mode==='train'&&o.isDummy){ const d=p.pos.distanceTo(o.pos); if(d<bd){bd=d;best=o;} continue; }
      if(!p.isEnemyOf(o)) continue;
      const d=p.pos.distanceTo(o.pos); if(d<bd){bd=d;best=o;}
    }
    if(best) return {pos:best.pos.clone(),target:best};
    return {pos:new THREE.Vector3(0,p.pos.y,0),target:null};
  }
  update(dt){
    const inp=emptyInput();
    const p=this.p, g=this.game;
    const par=this.diffParams();
    if(p.isDummy) return inp;
    this.thinkT-=dt; this.strafeT-=dt; this.noiseT-=dt; this.burstT-=dt; this.reactionT-=dt; this.abilityChanceT-=dt;
    if(this.strafeT<=0){ this.strafeT=0.8+Math.random()*1.6; if(Math.random()<0.7) this.strafeDir*=-1; if(Math.random()<0.5) this.strafeDir=Math.random()<0.5?-1:1; }
    if(this.noiseT<=0){ this.noiseT=0.25+Math.random()*0.2; this.aimNoise.x=(Math.random()*2-1)*par.noise; this.aimNoise.y=(Math.random()*2-1)*par.noise*0.7; }
    let goal=this._goal;
    if(this.thinkT<=0){
      this.thinkT=0.15;
      goal=this.pickGoal(); this._goal=goal;
      const newTarget=goal.target;
      if(newTarget&&(!this.target||this.target.id!==newTarget.id)) this.reactionT=par.reaction;
      this.target=newTarget;
    }
    if(!goal) goal=this._goal||{pos:new THREE.Vector3(0,0,0),target:null};
    const target=this.target&&this.target.alive?this.target:null;
    const eye=p.eye(new THREE.Vector3());
    let hasLOS=false, distToTarget=999;
    if(target){
      distToTarget=p.pos.distanceTo(target.pos);
      hasLOS=g.hasLOS(eye,target.torso(new THREE.Vector3()));
    }
    // --- направление движения ---
    const goalPos=goal.pos.clone();
    let wantMove=new THREE.Vector3();
    const toGoal=_v.copy(goalPos).sub(p.pos); toGoal.y=0;
    const distGoal=toGoal.length();
    const w=p.char.weapon;
    if(target&&hasLOS){
      const pref=this.preferredRange();
      const radial=_v2.copy(target.pos).sub(p.pos); radial.y=0; radial.normalize();
      const perp=_v3.set(-radial.z,0,radial.x).multiplyScalar(this.strafeDir);
      if(distToTarget>pref+5) wantMove.copy(radial).addScaledVector(perp,0.45);
      else if(distToTarget<pref-4) wantMove.copy(radial).multiplyScalar(-0.7).addScaledVector(perp,0.8);
      else wantMove.copy(perp);
      wantMove.y=0;
    } else if(distGoal>1.2){
      wantMove.copy(toGoal).normalize();
    }
    // избегание стен: проба впереди
    if(wantMove.lengthSq()>0.01){
      _v2.copy(p.pos).addScaledVector(wantMove,2.6); _v2.y=p.pos.y+1.0;
      if(g.pointInBoxes(_v2,0.55)){
        const perp=_v3.set(-wantMove.z,0,wantMove.x);
        wantMove.addScaledVector(perp,this.strafeDir>=0?1:-1);
        wantMove.normalize();
        if(p.grounded&&Math.random()<0.5) inp.jump=true;
      }
      // если цель выше/ниже — прыгаем к ней
      if(Math.abs(goalPos.y-p.pos.y)>1.6&&distGoal<7&&p.grounded) inp.jump=true;
    }
    // stuck-детект
    if(wantMove.lengthSq()>0.01){
      if(p.pos.distanceTo(this.lastPos)<dt*1.2) this.stuckT+=dt; else this.stuckT=0;
      this.lastPos.copy(p.pos);
      if(this.stuckT>0.6){ inp.jump=true; this.strafeDir*=-1; this.stuckT=0; this.wanderYaw+= (Math.random()*2-1)*1.6; }
    }
    // --- прицеливание ---
    let desiredYaw=p.yaw, desiredPitch=p.pitch;
    if(target&&(hasLOS||distToTarget<26)){
      const aimPos=target.torso(new THREE.Vector3());
      if(w.kind==='projectile'){
        const tof=distToTarget/Math.max(1,w.projSpeed);
        aimPos.addScaledVector(target.vel,tof*0.9);
        if(w.projType==='grenade') aimPos.y+= distToTarget*0.06;
      } else {
        aimPos.addScaledVector(target.vel,distToTarget*0.018);
      }
      _v.copy(aimPos).sub(eye);
      if(_v.lengthSq()>0.01){
        const yp=yawPitchFromDir(_v.normalize());
        desiredYaw=yp.yaw+this.aimNoise.x;
        desiredPitch=yp.pitch+this.aimNoise.y;
      }
    } else if(wantMove.lengthSq()>0.01){
      desiredYaw=yawPitchFromDir(wantMove).yaw;
      desiredPitch=0;
    } else {
      desiredYaw=this.wanderYaw;
    }
    const turnStep=par.turn*dt;
    p.yaw+=THREE.MathUtils.clamp(angleWrap(desiredYaw-p.yaw),-turnStep,turnStep);
    p.pitch+=THREE.MathUtils.clamp(desiredPitch-p.pitch,-turnStep,turnStep);
    p.pitch=THREE.MathUtils.clamp(p.pitch,-1.35,1.35);
    inp.yaw=p.yaw; inp.pitch=p.pitch;
    // --- локальная ось движения относительно yaw ---
    const fwd={x:-Math.sin(p.yaw),z:-Math.cos(p.yaw)};
    const right={x:Math.cos(p.yaw),z:-Math.sin(p.yaw)};
    inp.fwd=wantMove.x*fwd.x+wantMove.z*fwd.z;
    inp.strafe=wantMove.x*right.x+wantMove.z*right.z;
    const il=Math.hypot(inp.fwd,inp.strafe);
    if(il>1){ inp.fwd/=il; inp.strafe/=il; }
    // --- прыжки / распрыжка ---
    if(p.grounded&&wantMove.lengthSq()>0.01){
      if(Math.random()<par.bhop*dt*6) inp.jump=true;
      if(Math.random()<dt*0.7) inp.jump=true;
    }
    if(inp.jump) inp.jumpPressed=true;
    // --- огонь ---
    let wantFire=false;
    if(target&&hasLOS&&this.reactionT<=0&&distToTarget<w.range*0.95&&p.ammo>0&&p.reloadT<=0){
      if(this.burstT<=0){ this.burstOn=!this.burstOn; this.burstT=this.burstOn?par.burst[0]+Math.random()*(par.burst[1]-par.burst[0]):par.pause[0]+Math.random()*(par.pause[1]-par.pause[0]); }
      wantFire=this.burstOn;
    } else { this.burstOn=false; }
    if(w.chargeTime>0){
      if(wantFire){
        inp.fire=true;
        if(p.charging&&p.chargeT>=w.chargeTime*(p.botDiff===0?0.65:0.95)){ inp.fireReleased=true; inp.fire=false; }
      } else if(p.charging){ inp.fireReleased=true; inp.fire=false; }
    } else {
      inp.fire=wantFire;
    }
    // --- способности ---
    if(p.abilityCd<=0&&this.abilityChanceT<=0){
      this.abilityChanceT=0.8+Math.random()*1.4;
      const ab=p.char.ability.type;
      let use=false;
      if(ab==='shield'&&p.hp<p.maxHp*0.65&&target&&distToTarget<30) use=true;
      else if(ab==='flight'&&target&&distToTarget>14&&Math.random()<0.6) use=true;
      else if(ab==='turret'&&target&&distToTarget>18) use=true;
      else if(ab==='blink'&&target&&distToTarget>13&&distToTarget<34) use=true;
      else if(ab==='dash_heal'&&p.hp<p.maxHp*0.55) use=true;
      else if(ab==='smokeblink'&&p.hp<p.maxHp*0.45) use=true;
      else if(ab==='shadowstep'&&target&&distToTarget>6&&distToTarget<30) use=true;
      else if(ab==='iaido'&&target&&distToTarget<20) use=true;
      else if(ab==='glide'&&!p.grounded&&p.vel.y<-2) use=true;
      else if(ab==='tripledash'&&Math.hypot(p.vel.x,p.vel.z)<6&&wantMove.lengthSq()>0.01) use=true;
      else if(ab==='perfectdodge'&&target&&distToTarget<24&&Math.random()<0.5) use=true;
      if(use) inp.ability=true;
    }
    // дэш (Shift) — для распрыжки и ухода от огня
    if(p.dashCdT<=0&&Math.random()<dt*0.35&&(distToTarget<20)) inp.dash=true;
    // мили в упор
    if(target&&distToTarget<2.6&&p.meleeCd<=0) inp.melee=true;
    // ульт
    if(p.ultEnergy>=100&&target&&hasLOS&&distToTarget<44&&Math.random()<dt*1.2) inp.ult=true;
    if(p.ultEnergy>=100&&p.char.ult.type==='buff'&&Math.random()<dt*0.8) inp.ult=true;
    // слайд при смене направления на скорости
    if(p.grounded&&Math.hypot(p.vel.x,p.vel.z)>7&&Math.random()<dt*0.5) inp.down=true;
    return inp;
  }
}
