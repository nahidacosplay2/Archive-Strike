import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CHAR_BY_ID } from './data.js';

const MODEL_ROT_Y = 0; // модели BlueArchiveModels экспортированы лицом к +Z
const modelCache=new Map(); // charId -> Promise<scene|null>
const loadQueue=[]; let activeLoads=0;
const loader=new GLTFLoader();

function enqueueLoad(char){
  return new Promise((resolve)=>{
    loadQueue.push({char,resolve});
    pumpLoadQueue();
  });
}
function pumpLoadQueue(){
  while(activeLoads<2 && loadQueue.length){
    const {char,resolve}=loadQueue.shift();
    activeLoads++;
    loadGLB(char).then(t=>{ activeLoads--; resolve(t); pumpLoadQueue(); });
  }
}
function loadGLB(char){
  const candidates=[
    'models/'+encodeURI(char.model),
    encodeURI('BlueArchiveModels-main/'+char.model),
  ];
  return new Promise((resolve)=>{
    let idx=0;
    const tryNext=()=>{
      if(idx>=candidates.length){ resolve(null); return; }
      const url=candidates[idx++];
      loader.load(url,(gltf)=>{
        try{
          const scene=gltf.scene;
          scene.updateMatrixWorld(true);
          const box=new THREE.Box3().setFromObject(scene);
          const size=new THREE.Vector3(); box.getSize(size);
          const center=new THREE.Vector3(); box.getCenter(center);
          const h=(size.y>0.1?size.y:1.6);
          const s=1.62/h;
          const wrap=new THREE.Group();
          scene.scale.setScalar(s);
          scene.position.set(-center.x*s, -box.min.y*s, -center.z*s);
          scene.rotation.y=MODEL_ROT_Y;
          scene.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=false; /* skinned shadows ok */ }});
          wrap.add(scene);
          resolve(wrap);
        }catch(e){ resolve(null); }
      }, undefined, ()=>tryNext());
    };
    tryNext();
  });
}

function std(color,opts={}){ return new THREE.MeshStandardMaterial({color,roughness:opts.r??0.75,metalness:opts.m??0.05,emissive:opts.e?new THREE.Color(opts.e):new THREE.Color(0),emissiveIntensity:opts.ei??0.8,transparent:!!opts.t,opacity:opts.o??1,side:opts.ds?THREE.DoubleSide:THREE.FrontSide}); }
function bx(w,h,d,color,opts){ const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),std(color,opts)); m.castShadow=true; return m; }
function sph(r,color,opts){ const m=new THREE.Mesh(new THREE.SphereGeometry(r,14,12),std(color,opts)); m.castShadow=true; return m; }

export class Avatar {
  constructor(charId, teamColor=0x2f7bff, useModels=true){
    this.char=CHAR_BY_ID[charId]||CHAR_BY_ID.arisu;
    this.outer=new THREE.Group();
    this.tilt=new THREE.Group(); this.outer.add(this.tilt);
    this.teamColor=teamColor;
    this.phase=Math.random()*10;
    this.flames=[];
    this.proc=this.buildProcedural();
    this.tilt.add(this.proc);
    // кольцо команды под ногами
    this.ring=new THREE.Mesh(new THREE.RingGeometry(0.55,0.78,24),new THREE.MeshBasicMaterial({color:teamColor,transparent:true,opacity:0.85,side:THREE.DoubleSide}));
    this.ring.rotation.x=-Math.PI/2; this.ring.position.y=0.07; this.outer.add(this.ring);
    this.modelWrap=null; this.modelLoading=false; this.hasModel=false;
    this.flames=[];
    if(useModels) this.tryLoadModel();
  }
  setTeamColor(c){ this.teamColor=c; if(this.ring) this.ring.material.color.setHex(c); }
  tryLoadModel(){
    if(this.modelLoading||this.hasModel) return;
    this.modelLoading=true;
    const charId=this.char.id;
    if(!modelCache.has(charId)) modelCache.set(charId, enqueueLoad(this.char));
    modelCache.get(charId).then(template=>{
      if(!template) return;
      try{
        const clone=SkeletonUtils.clone(template);
        clone.traverse(o=>{ if(o.isMesh){ o.castShadow=true; }});
        this.modelWrap=clone;
        this.tilt.add(clone);
        if(this.proc) this.proc.visible=false;
        this.hasModel=true;
      }catch(e){ /* остаёмся с процедурной */ }
    });
  }
  buildProcedural(){
    const ch=this.char;
    const g=new THREE.Group();
    const parts={};
    // ноги (пивоты в бёдрах)
    const mkLeg=(side)=>{
      const pivot=new THREE.Group(); pivot.position.set(0.15*side,0.98,0);
      const leg=bx(0.20,0.82,0.24,ch.skin===0?0xffffff:0xf2f2f2); leg.position.y=-0.42; pivot.add(leg);
      const sock=bx(0.21,0.22,0.25,0xffffff); sock.position.y=-0.72; pivot.add(sock);
      const shoe=bx(0.22,0.12,0.36,ch.accent); shoe.position.set(0,-0.92,0.05); pivot.add(shoe);
      g.add(pivot); return pivot;
    };
    parts.legL=mkLeg(-1); parts.legR=mkLeg(1);
    // юбка / подол
    if(ch.accessory==='dress' || ch.id.includes('maid') || ch.id.includes('mika') || ch.id.includes('hina')){
      const skirt=new THREE.Mesh(new THREE.ConeGeometry(ch.accessory==='dress'?0.62:0.5,0.55,14,1,true),std(ch.outfit,{ds:true}));
      skirt.position.y=0.95; skirt.castShadow=true; g.add(skirt);
    }
    // торс
    const torso=bx(0.52,0.62,0.34,ch.outfit); torso.position.y=1.28; g.add(torso);
    const belt=bx(0.54,0.12,0.36,ch.accent); belt.position.y=1.02; g.add(belt);
    const chest=bx(0.46,0.2,0.38,ch.accent,{e:ch.accent,ei:0.15}); chest.position.set(0,1.45,0.01); g.add(chest);
    // руки (пивоты в плечах), правая держит оружие вперёд
    const mkArm=(side,isGun)=>{
      const pivot=new THREE.Group(); pivot.position.set(0.34*side,1.52,0);
      const arm=bx(0.17,0.58,0.19,ch.skin); arm.position.y=-0.28; pivot.add(arm);
      const sleeve=bx(0.20,0.24,0.22,ch.outfit); sleeve.position.y=-0.08; pivot.add(sleeve);
      pivot.rotation.x=isGun?-1.35:-0.35;
      pivot.rotation.z=side*0.12;
      g.add(pivot); return pivot;
    };
    parts.armL=mkArm(-1,false); parts.armR=mkArm(1,true);
    // оружие в правой руке
    const gun=new THREE.Group();
    gun.position.set(0,-0.55,0.28); gun.rotation.x=1.35; // компенсируем поворот руки: ствол вперёд +Z
    const w=ch.weapon;
    const bodyLen=w.kind==='projectile'?0.85:0.7;
    const body=bx(0.13,0.18,bodyLen,ch.outfit===0xffffff?0x39415e:ch.outfit); gun.add(body);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(w.tracerW*0.9,w.tracerW*0.9,bodyLen*0.65,8),std(0x222831,{m:0.6,m:0.6}));
    barrel.rotation.x=Math.PI/2; barrel.position.set(0,0.03,bodyLen*0.55); barrel.castShadow=true; gun.add(barrel);
    const glow=bx(0.05,0.05,0.3,w.tracer,{e:w.tracer,ei:1.6}); glow.position.set(0,0.11,0.1); gun.add(glow);
    const grip=bx(0.1,0.24,0.12,0x222831); grip.position.set(0,-0.18,-0.05); gun.add(grip);
    if(w.kind==='projectile'){
      const tube=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.16,1.0,10),std(ch.accent,{m:0.3})); tube.rotation.x=Math.PI/2; tube.position.z=0.15; gun.add(tube);
    }
    parts.armR.add(gun); parts.gun=gun;
    // голова
    const head=new THREE.Group(); head.position.y=1.78;
    const face=sph(0.27,ch.skin); face.scale.set(0.95,1.05,0.92); head.add(face);
    // глаза (лицо смотрит на +Z)
    [-0.1,0.1].forEach(x=>{ const eye=bx(0.05,0.09,0.02,0x26304a); eye.position.set(x,0.0,0.24); head.add(eye); });
    const mouth=bx(0.08,0.025,0.02,0xc46a7a); mouth.position.set(0,-0.13,0.24); head.add(mouth);
    // волосы
    const hairTop=sph(0.30,ch.hair); hairTop.scale.set(1.02,0.82,1.0); hairTop.position.set(0,0.10,-0.03); head.add(hairTop);
    const hairBack=bx(0.46,0.55,0.14,ch.hair); hairBack.position.set(0,-0.18,-0.22); head.add(hairBack);
    if(ch.id==='arisu_armed'){
      [-1,1].forEach(s=>{ const tw=new THREE.Mesh(new THREE.ConeGeometry(0.10,0.55,8),std(ch.hair)); tw.position.set(0.30*s,-0.12,-0.05); tw.rotation.z=s*0.5; head.add(tw); });
    }
    if(ch.accessory==='wolfears'){
      [-1,1].forEach(s=>{ const ear=new THREE.Mesh(new THREE.ConeGeometry(0.10,0.26,6),std(ch.hair)); ear.position.set(0.17*s,0.30,0); head.add(ear);
        const inner=new THREE.Mesh(new THREE.ConeGeometry(0.05,0.16,6),std(ch.accent)); inner.position.set(0.17*s,0.29,0.05); head.add(inner); });
      const tail=new THREE.Mesh(new THREE.ConeGeometry(0.12,0.6,8),std(ch.hair)); tail.position.set(0,-0.35,-0.3); tail.rotation.x=2.4; head.add(tail);
    }
    if(ch.accessory==='antenna'){
      const a=new THREE.Mesh(new THREE.CylinderGeometry(0.02,0.02,0.42,6),std(0x9aa7bd,{m:0.7})); a.position.set(0.12,0.42,0); a.rotation.z=-0.3; head.add(a);
      const tip=sph(0.05,ch.accent,{e:ch.accent,ei:1.2}); tip.position.set(0.19,0.62,0); head.add(tip);
    }
    if(ch.accessory==='maid'){
      const band=new THREE.Mesh(new THREE.TorusGeometry(0.21,0.055,8,18),std(0xffffff)); band.rotation.x=Math.PI/2.3; band.position.set(0,0.24,0.05); head.add(band);
    }
    g.add(head); parts.head=head;
    // гало
    const halo=new THREE.Mesh(new THREE.TorusGeometry(0.30,0.045,10,28),new THREE.MeshBasicMaterial({color:ch.halo}));
    halo.rotation.x=Math.PI/2.6; halo.position.y=2.22; g.add(halo); parts.halo=halo;
    const halo2=new THREE.Mesh(new THREE.TorusGeometry(0.22,0.03,8,24),new THREE.MeshBasicMaterial({color:ch.halo,transparent:true,opacity:0.7}));
    halo2.rotation.x=Math.PI/2.2; halo2.position.y=2.30; halo2.rotation.z=0.7; g.add(halo2); parts.halo2=halo2;
    // аксессуары тела
    if(ch.accessory==='cannons'){
      const pack=bx(0.55,0.7,0.28,0xf4f8ff); pack.position.set(0,1.35,-0.36); g.add(pack);
      [-1,1].forEach(s=>{
        const cannon=new THREE.Group(); cannon.position.set(0.42*s,1.72,-0.18);
        const tube=new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.14,1.0,10),std(0xdfe9f5,{m:0.5})); tube.rotation.x=Math.PI/2.4; tube.castShadow=true; cannon.add(tube);
        const tip=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.11,0.18,10),new THREE.MeshBasicMaterial({color:0x6fd3ff})); tip.rotation.x=Math.PI/2.4; tip.position.set(0,0.18,0.48); cannon.add(tip);
        const fin=bx(0.06,0.5,0.7,0x2f7bff,{e:0x2f7bff,ei:0.3}); fin.position.set(0.18*s,0.25,-0.35); fin.rotation.z=s*0.4; cannon.add(fin);
        g.add(cannon);
        const flame=new THREE.Mesh(new THREE.ConeGeometry(0.16,0.7,8),new THREE.MeshBasicMaterial({color:0x6fd3ff,transparent:true,opacity:0.85,blending:THREE.AdditiveBlending,depthWrite:false}));
        flame.position.set(0.2*s,0.75,-0.5); flame.rotation.x=Math.PI; flame.visible=false; g.add(flame); this.flames.push(flame);
      });
    }
    if(ch.accessory==='shield'){
      const shield=bx(0.08,1.05,0.85,0x7fd4ff,{t:true,o:0.55,e:0x2f7bff,ei:0.5}); shield.position.set(-0.45,1.15,0.25); shield.rotation.y=0.15; g.add(shield); parts.shieldPlate=shield;
    }
    if(ch.accessory==='wings'){
      [-1,1].forEach(s=>{
        const wing=bx(0.65,0.9,0.05,0xfff2fa); wing.position.set(0.42*s,1.45,-0.30); wing.rotation.z=s*0.55; wing.rotation.y=s*0.4; g.add(wing);
      });
    }
    if(ch.accessory==='katana'){
      const sheath=bx(0.07,0.07,0.95,0x22304d); sheath.position.set(-0.15,1.25,-0.35); sheath.rotation.set(0.4,0.2,0.5); g.add(sheath);
      const handle=bx(0.06,0.06,0.28,0x7fd4ff,{e:0x7fd4ff,ei:0.4}); handle.position.set(0.12,1.52,-0.42); handle.rotation.copy(sheath.rotation); g.add(handle);
    }
    this.parts=parts;
    return g;
  }
  update(dt, opts={}){
    const {speed=0, grounded=true, firing=false, flying=false, dead=false, t=0, ads=false}=opts;
    this.phase+=dt*(2+speed*1.6);
    const p=this.parts;
    if(this.proc && this.proc.visible && p){
      const swing=THREE.MathUtils.clamp(speed/6,0,1.4)*0.85;
      if(grounded && !flying){
        p.legL.rotation.x=Math.sin(this.phase)*swing;
        p.legR.rotation.x=Math.sin(this.phase+Math.PI)*swing;
      } else if(!grounded){
        p.legL.rotation.x=0.5+Math.sin(this.phase*0.6)*0.15;
        p.legR.rotation.x=-0.3+Math.cos(this.phase*0.6)*0.15;
      }
      if(!firing){ p.armR.rotation.x=-1.35+Math.sin(this.phase)*swing*0.25; }
      else { p.armR.rotation.x=-1.35; }
      p.armL.rotation.x=flying?0.6:(-0.35+Math.sin(this.phase+Math.PI)*swing*0.6);
      if(p.halo){ p.halo.rotation.z=t*1.7; p.halo.position.y=2.22+Math.sin(t*2.4)*0.03; }
      if(p.halo2){ p.halo2.rotation.z=-t*2.3; }
      if(p.head){ p.head.rotation.x=flying?0.25:0; }
      this.flames.forEach((f,i)=>{ f.visible=flying; if(flying){ const s=0.8+Math.sin(t*31+i*2)*0.35; f.scale.set(s,1+Math.sin(t*27)*0.4,s);} });
    }
    // наклон/покачивание всего тела
    if(dead){
      this.tilt.rotation.x=THREE.MathUtils.lerp(this.tilt.rotation.x,-Math.PI/2+0.12,dt*10);
      this.tilt.position.y=THREE.MathUtils.lerp(this.tilt.position.y,0.25,dt*10);
    } else if(this.hasModel){
      this.tilt.rotation.x=THREE.MathUtils.lerp(this.tilt.rotation.x, flying?0.35:Math.min(0.16,speed*0.016), dt*8);
      this.tilt.position.y=grounded?Math.abs(Math.sin(this.phase))*0.05*(speed>0.5?1:0):0;
      this.tilt.rotation.z=THREE.MathUtils.lerp(this.tilt.rotation.z, flying?0.12:0, dt*6);
    } else {
      this.tilt.rotation.x=THREE.MathUtils.lerp(this.tilt.rotation.x, flying?0.3:0.05, dt*8);
      this.tilt.position.y=0;
      this.tilt.rotation.z=0;
    }
    if(this.ring){ this.ring.material.opacity=dead?0.15:0.85; const s=1+Math.sin(t*3.2)*0.05; this.ring.scale.set(s,s,s); }
  }
  dispose(scene){
    if(scene){ scene.remove(this.outer); }
  }
}
export function preloadCharacter(charId){
  const ch=CHAR_BY_ID[charId]; if(!ch) return;
  if(!modelCache.has(charId)) modelCache.set(charId, enqueueLoad(ch));
}
