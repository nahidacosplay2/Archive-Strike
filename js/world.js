import * as THREE from 'three';
import { MAPS } from './data.js';

const matCache = new Map();
function mat(color, opts={}){
  const key=color+'|'+(opts.e||0)+'|'+(opts.o??1)+'|'+(opts.r??0.85);
  if(matCache.has(key)) return matCache.get(key);
  const m=new THREE.MeshStandardMaterial({color, roughness:opts.r??0.85, metalness:opts.m??0.05,
    emissive:opts.e?new THREE.Color(opts.e):new THREE.Color(0x000000), emissiveIntensity:opts.ei??0.7,
    transparent:(opts.o??1)<1, opacity:opts.o??1});
  matCache.set(key,m); return m;
}
function signTexture(text,color){
  const c=document.createElement('canvas'); c.width=512; c.height=128;
  const g=c.getContext('2d');
  g.fillStyle='rgba(10,20,45,0.85)'; g.fillRect(0,0,512,128);
  g.strokeStyle=color; g.lineWidth=6; g.strokeRect(8,8,496,112);
  g.font='bold 52px Arial'; g.textAlign='center'; g.textBaseline='middle';
  g.fillStyle=color; g.shadowColor=color; g.shadowBlur=18;
  g.fillText(text,256,68);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

export class MapBuilder {
  constructor(meta){
    this.meta=meta;
    this.group=new THREE.Group();
    this.boxes=[]; // THREE.Box3 colliders
    this.pickups=[]; this.barrels=[]; this.pads=[];
    this.spawnsTeam=[[],[]]; this.spawnsFFA=[];
    this.points=[]; this.flags={0:null,1:null}; this.orbSpawn=null;
    this.size=meta.tier===0?36:meta.tier===1?52:meta.tier===2?62:72;
    if(meta.id==='trinity') this.size=46;
    if(meta.id==='millennium') this.size=58;
    if(meta.id==='redwinter') this.size=70;
    this.half=this.size/2;
    this.decoAnimated=[];
  }
  box(cx,cy,cz,sx,sy,sz,color,opts={}){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz), opts.material||mat(color,opts));
    mesh.position.set(cx,cy,cz);
    if(opts.rotY) mesh.rotation.y=opts.rotY;
    mesh.castShadow=opts.noShadow?false:true; mesh.receiveShadow=true;
    this.group.add(mesh);
    if(opts.collide!==false && !opts.rotY){
      this.boxes.push(new THREE.Box3(new THREE.Vector3(cx-sx/2,cy-sy/2,cz-sz/2), new THREE.Vector3(cx+sx/2,cy+sy/2,cz+sz/2)));
    }
    return mesh;
  }
  // крыша/платформа с опорой: верх на topY
  platform(cx,topY,cz,sx,sz,color,opts={}){
    return this.box(cx,topY-0.4,cz,sx,0.8,sz,color,opts);
  }
  crate(x,z,s=2.2,h=2.2,color=0xffffff,baseY=0){
    return this.box(x,baseY+h/2,z,s,h,s,color);
  }
  wallX(cx,cz,len,h=3,color){ return this.box(cx,h/2,cz,len,h,1.2,color); }
  wallZ(cx,cz,len,h=3,color){ return this.box(cx,h/2,cz,1.2,h,len,color); }
  stairs(x,z,dirX,dirZ,steps=5,stepH=0.9,width=4,color){
    // дробим на микро-ступени <=0.55м, чтобы игрок поднимался шагом (step-up в физике)
    const totalH=steps*stepH, totalLen=steps*1.6;
    const nSub=Math.max(steps,Math.ceil(totalH/0.55));
    for(let i=0;i<nSub;i++){
      const h=(i+1)*totalH/nSub, d=totalLen/nSub;
      const along=(i+0.5)*d - totalLen/2;
      const cx=x+dirX*along, cz=z+dirZ*along;
      this.box(cx,h/2,cz, dirX?d:width, h, dirZ?d:width, color);
    }
    const topX=x+dirX*(totalLen/2-0.8), topZ=z+dirZ*(totalLen/2-0.8);
    return {x:topX,z:topZ,y:totalH};
  }
  tower(x,z,h=7,color,topColor){
    const s=4;
    this.box(x,h/2,z,s,h,s,color);
    this.platform(x,h,z,s+2.4,s+2.4,topColor||color);
    // зубцы
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([a,b])=>this.box(x+a*(s/2+0.7),h+1,z+b*(s/2+0.7),1.4,2,1.4,topColor||color));
    return h;
  }
  tree(x,z,s=1,color=0x4caf7d,trunk=0x8a5a3b){
    const g=new THREE.Group(); g.position.set(x,0,z);
    const t=new THREE.Mesh(new THREE.CylinderGeometry(0.25*s,0.4*s,2.2*s,7),mat(trunk)); t.position.y=1.1*s; t.castShadow=true; g.add(t);
    const c1=new THREE.Mesh(new THREE.ConeGeometry(1.8*s,3.2*s,8),mat(color)); c1.position.y=3.4*s; c1.castShadow=true; g.add(c1);
    const c2=new THREE.Mesh(new THREE.ConeGeometry(1.3*s,2.4*s,8),mat(color)); c2.position.y=5*s; c2.castShadow=true; g.add(c2);
    this.group.add(g);
    this.boxes.push(new THREE.Box3(new THREE.Vector3(x-0.4*s,0,z-0.4*s),new THREE.Vector3(x+0.4*s,3*s,z+0.4*s)));
    return g;
  }
  lamp(x,z,color=0xffe9a8){
    const g=new THREE.Group(); g.position.set(x,0,z);
    const p=new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.18,4,6),mat(0x3a4356)); p.position.y=2; p.castShadow=true; g.add(p);
    const s=new THREE.Mesh(new THREE.SphereGeometry(0.42,10,8),new THREE.MeshBasicMaterial({color})); s.position.y=4.2; g.add(s);
    this.group.add(g);
    return g;
  }
  sign(x,y,z,text,color='#7fd4ff',rotY=0,w=10){
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,w*0.25), new THREE.MeshBasicMaterial({map:signTexture(text,color), transparent:false}));
    m.position.set(x,y,z); m.rotation.y=rotY; this.group.add(m); return m;
  }
  barrel(x,z,y=0){
    const g=new THREE.Group(); g.position.set(x,y,z);
    const b=new THREE.Mesh(new THREE.CylinderGeometry(0.65,0.65,1.5,12),mat(0xff5a3d,{e:0xff3300,ei:0.25}));
    b.position.y=0.75; b.castShadow=true; g.add(b);
    const stripe=new THREE.Mesh(new THREE.CylinderGeometry(0.68,0.68,0.35,12),new THREE.MeshBasicMaterial({color:0xffdd33}));
    stripe.position.y=0.95; g.add(stripe);
    this.group.add(g);
    const col=new THREE.Box3(new THREE.Vector3(x-0.65,y,z-0.65),new THREE.Vector3(x+0.65,y+1.5,z+0.65));
    this.boxes.push(col);
    const rec={pos:new THREE.Vector3(x,y,z), mesh:g, collider:col, hp:24, alive:true, radius:0.65};
    this.barrels.push(rec); return rec;
  }
  pad(x,z,y=0.2,power=15){
    const m=new THREE.Mesh(new THREE.CylinderGeometry(1.6,1.9,0.35,20),new THREE.MeshBasicMaterial({color:0x33e8ff}));
    m.position.set(x,y,z); this.group.add(m);
    const arrow=new THREE.Mesh(new THREE.ConeGeometry(0.7,1.1,4),new THREE.MeshBasicMaterial({color:0xffffff}));
    arrow.position.set(x,y+0.9,z); arrow.rotation.x=Math.PI; this.group.add(arrow);
    this.decoAnimated.push((t)=>{ arrow.position.y=y+0.9+Math.sin(t*3+x)*0.18; arrow.rotation.y=t*2; });
    this.pads.push({pos:new THREE.Vector3(x,y,z), power, radius:1.9});
  }
  pickup(type,x,z,y=1.2){
    this.pickups.push({type,pos:new THREE.Vector3(x,y,z),alive:true,timer:0});
  }
  baseShell(){
    const H=this.half, C=this.meta.buildings, A=this.meta.accent;
    // земля
    this.box(0,-0.51,0,this.size+24,1,this.size+24,this.meta.ground,{noShadow:true});
    // стены по периметру (с воротами-декором)
    const wh=5;
    this.box(0,wh/2,-H-0.6,this.size+2,wh,1.2,this.meta.buildings);
    this.box(0,wh/2,H+0.6,this.size+2,wh,1.2,this.meta.buildings);
    this.box(-H-0.6,wh/2,0,1.2,wh,this.size+2,this.meta.buildings);
    this.box(H+0.6,wh/2,0,1.2,wh,this.size+2,this.meta.buildings);
    // верхняя кромка акцент
    this.box(0,wh+0.15,-H-0.6,this.size+2.4,0.3,1.5,A,{e:A,ei:0.5});
    this.box(0,wh+0.15,H+0.6,this.size+2.4,0.3,1.5,A,{e:A,ei:0.5});
    // горы/декор снаружи
    for(let i=0;i<10;i++){
      const ang=i/10*Math.PI*2+0.3;
      const r=H+18+ (i%3)*6;
      const cone=new THREE.Mesh(new THREE.ConeGeometry(10+(i%4)*3,16+(i%5)*3,6), mat(this.meta.ground,{r:1}));
      cone.position.set(Math.cos(ang)*r,6,Math.sin(ang)*r); this.group.add(cone);
    }
    // облака
    for(let i=0;i<8;i++){
      const g=new THREE.Group();
      for(let j=0;j<3;j++){ const s=new THREE.Mesh(new THREE.SphereGeometry(2.5-j*0.5,10,8),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.85})); s.position.set(j*2.4-2.4,0,(j%2)*1.2); s.scale.y=0.55; g.add(s);}
      g.position.set(-H+ i*9, 26+ (i%3)*4, -H+ (i%4)*14);
      this.group.add(g);
      this.decoAnimated.push((t,dt)=>{ g.position.x+=dt*0.7; if(g.position.x>H+14) g.position.x=-H-14; });
    }
  }
  spawnRing(x,z,y=0){
    const m=new THREE.Mesh(new THREE.RingGeometry(1.4,1.9,24),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.5,side:THREE.DoubleSide}));
    m.rotation.x=-Math.PI/2; m.position.set(x,y+0.06,z); this.group.add(m);
  }
  finishSpawns(teamSpawns, ffaSpawns){
    teamSpawns.forEach((arr,i)=>{ this.spawnsTeam[i]=arr.map(p=>new THREE.Vector3(p[0],0.15,p[1])); });
    this.spawnsFFA=ffaSpawns.map(p=>new THREE.Vector3(p[0],0.15,p[1]));
    this.spawnsTeam.forEach(arr=>arr.forEach(p=>this.spawnRing(p.x,p.z)));
    this.spawnsFFA.forEach(p=>this.spawnRing(p.x,p.z));
  }
  dome(){ // купол-невидимка сверху для прыжков выше стен
    this.boxes.push(new THREE.Box3(new THREE.Vector3(-this.half-2,26,-this.half-2),new THREE.Vector3(this.half+2,27,this.half+2)));
  }
  build(){
    const id=this.meta.id;
    this.baseShell();
    if(id==='duel') this.buildDuel();
    else if(id==='trinity') this.buildTrinity();
    else if(id==='millennium') this.buildMillennium();
    else if(id==='gehenna') this.buildGehenna();
    else if(id==='abyss') this.buildAbydos();
    else if(id==='redwinter') this.buildRedWinter();
    this.dome();
    return {
      meta:this.meta, group:this.group, boxes:this.boxes,
      spawnsTeam:this.spawnsTeam, spawnsFFA:this.spawnsFFA,
      points:this.points, flags:this.flags, orbSpawn:this.orbSpawn,
      pickups:this.pickups, barrels:this.barrels, pads:this.pads,
      decoAnimated:this.decoAnimated, half:this.half
    };
  }
  centerPlaza(color,accent){
    const c=new THREE.Mesh(new THREE.CylinderGeometry(5,5.6,0.5,24),mat(color)); c.position.set(0,0.25,0); c.castShadow=true; c.receiveShadow=true; this.group.add(c);
    this.boxes.push(new THREE.Box3(new THREE.Vector3(-5,0,-5),new THREE.Vector3(5,0.5,5)));
    const ring=new THREE.Mesh(new THREE.TorusGeometry(3.2,0.18,8,32),new THREE.MeshBasicMaterial({color:accent}));
    ring.rotation.x=Math.PI/2; ring.position.set(0,1.6,0); this.group.add(ring);
    this.decoAnimated.push((t)=>{ ring.position.y=1.6+Math.sin(t*1.6)*0.25; ring.rotation.z=t*0.7; });
  }
  buildDuel(){
    const C=this.meta.buildings,A=this.meta.accent;
    this.centerPlaza(0xeaf2ff,A);
    this.platform(0,3.2,0,7,7,0xffffff);
    this.tower(-13,-13,6,C,A); this.tower(13,13,6,C,A);
    this.tower(-13,13,5,C,A); this.tower(13,-13,5,C,A);
    // укрытия симметрично
    [[-8,0],[8,0],[0,-8],[0,8]].forEach(([x,z])=>{ this.crate(x,z,2.4,2.2,0xdceaff); if(Math.abs(x)>Math.abs(z)) this.crate(x,z,1.6,3.6,0xffffff); });
    [[-5,-5],[5,5],[-5,5],[5,-5]].forEach(([x,z])=>this.box(x,1,z,2.6,2,1.2,0xcfe2ff));
    this.stairs(-9,0,1,0,3,0.9,3.5,C); this.stairs(9,0,-1,0,3,0.9,3.5,C);
    this.sign(0,4.4,-this.half+0.2,'SCHALE ARENA','#7fd4ff',0,14);
    this.lamp(-10,-10); this.lamp(10,10); this.lamp(-10,10); this.lamp(10,-10);
    this.barrel(-4.5,4.5); this.barrel(4.5,-4.5);
    this.pickup('health',0,8,4.4); this.pickup('damage',8,0,4.4); this.pickup('speed',-8,0,4.4); this.pickup('health',0,-8,4.4);
    this.orbSpawn=new THREE.Vector3(0,3.8,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,0.5,0),radius:6}];
    this.flags={0:new THREE.Vector3(-13,6.4,-13),1:new THREE.Vector3(13,6.4,13)};
    this.finishSpawns(
      [[[-15,-15],[-15,-10],[0,-15]],[[15,15],[15,10],[0,15]]],
      [[-15,-15],[15,15],[-15,15],[15,-15],[0,-15],[0,15]]);
  }
  buildTrinity(){
    const C=this.meta.buildings,A=this.meta.accent;
    // фонтан
    const f=new THREE.Mesh(new THREE.CylinderGeometry(3.6,4,1.1,20),mat(0xffffff)); f.position.set(0,0.55,0); f.castShadow=true; this.group.add(f);
    this.boxes.push(new THREE.Box3(new THREE.Vector3(-3.6,0,-3.6),new THREE.Vector3(3.6,1.1,3.6)));
    const w=new THREE.Mesh(new THREE.CylinderGeometry(3.1,3.1,0.2,20),new THREE.MeshBasicMaterial({color:0x7fd4ff})); w.position.set(0,1.05,0); this.group.add(w);
    const sp=new THREE.Mesh(new THREE.SphereGeometry(0.8,12,10),mat(0xffffff,{e:A,ei:0.4})); sp.position.set(0,1.9,0); sp.castShadow=true; this.group.add(sp);
    this.decoAnimated.push((t)=>{ sp.position.y=1.9+Math.sin(t*2.2)*0.15; });
    // изгороди-лабиринт
    const hedge=0x5fae7a;
    this.wallX(-10,-10,10,2.2,hedge); this.wallX(10,12,10,2.2,hedge);
    this.wallZ(-12,8,10,2.2,hedge); this.wallZ(12,-8,10,2.2,hedge);
    this.wallX(0,-14,12,2.2,hedge); this.wallX(0,14,12,2.2,hedge);
    // терраса-крыша
    this.platform(-16,3.4,-16,10,10,C); this.stairs(-16,-9,0,-1,4,0.85,4,C);
    this.platform(16,3.4,16,10,10,C); this.stairs(16,9,0,1,4,0.85,4,C);
    this.tower(0,-19,6,C,A); this.tower(0,19,6,C,A);
    [[-7,-7],[7,7],[-7,7],[7,-7]].forEach(([x,z])=>this.tree(x,z,1));
    [[-18,0],[18,0],[0,-18],[0,18],[-14,14],[14,-14]].forEach(([x,z])=>this.tree(x,z,1.15));
    this.sign(0,4.5,-this.half+0.15,'TRINITY','#ffb6d5',0,12);
    this.sign(0,4.5,this.half-0.15,'TRINITY','#ffb6d5',Math.PI,12);
    this.barrel(-6,0); this.barrel(6,0); this.barrel(0,6,3.4);
    this.pickup('health',0,0,2.6); this.pickup('armor',-16,-16,4.6); this.pickup('armor',16,16,4.6);
    this.pickup('damage',-10,-14,1.4); this.pickup('damage',10,14,1.4);
    this.pad(0,-8,0.2,17); this.pad(0,8,0.2,17);
    this.orbSpawn=new THREE.Vector3(0,2.2,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,1,0),radius:7},{id:'B',pos:new THREE.Vector3(-16,3.4,-16),radius:5.5},{id:'C',pos:new THREE.Vector3(16,3.4,16),radius:5.5}];
    this.flags={0:new THREE.Vector3(-16,3.8,-16),1:new THREE.Vector3(16,3.8,16)};
    this.finishSpawns(
      [[[-20,-20],[-20,-14],[-14,-20],[0,-20]],[[20,20],[20,14],[14,20],[0,20]]],
      [[-20,-20],[20,20],[-20,20],[20,-20],[0,-20],[0,20],[-20,0],[20,0]]);
  }
  buildMillennium(){
    const C=this.meta.buildings,A=this.meta.accent;
    this.centerPlaza(0xdceaff,A);
    // кварталы зданий по углам
    const block=(x,z,w,d,h,col)=>{ this.box(x,h/2,z,w,h,d,col); this.box(x,h+0.3,z,w+0.6,0.6,d+0.6,A,{e:A,ei:0.55}); };
    block(-19,-19,14,12,8,C); block(19,-19,14,12,10,C); block(-19,19,14,12,10,C); block(19,19,14,12,8,C);
    block(-19,0,10,8,6,C); block(19,0,10,8,6,C);
    // крыши-ступени на угловых зданиях
    this.platform(-19,8,-19,10,8,0xffffff); this.platform(19,10,19,10,8,0xffffff);
    this.stairs(-19,-11,0,-1,5,1.1,4,C); this.stairs(19,11,0,1,5,1.1,4,C);
    // торговые ряды в центре улиц
    [[-9,-9],[9,-9],[-9,9],[9,9]].forEach(([x,z])=>{ this.crate(x,z,2.6,2.4,0xffd9ec); this.crate(x + (x<0?1.9:-1.9),z,1.7,1.7,0xdceaff); });
    this.wallX(-12,0,7,2.6,0xbcd4ff); this.wallX(12,0,7,2.6,0xbcd4ff);
    this.wallZ(0,-12,7,2.6,0xbcd4ff); this.wallZ(0,12,7,2.6,0xbcd4ff);
    // вышки
    this.tower(0,-22,8,C,A); this.tower(0,22,8,C,A);
    // декор улицы
    for(let i=-2;i<=2;i++){ if(i===0) continue; this.lamp(i*8,-6); this.lamp(i*8,6); }
    [[-14,-14],[14,14],[-14,14],[14,-14]].forEach(([x,z])=>this.tree(x,z,0.9));
    this.sign(-19,11,-25.2,'MILLENNIUM','#7fd4ff',0,16);
    this.sign(19,9,25.2,'MALL','#7fd4ff',Math.PI,10);
    this.barrel(-7,3); this.barrel(7,-3); this.barrel(0,-18); this.barrel(0,18);
    this.pickup('health',0,0,3.2); this.pickup('health',-19,0,1.4); this.pickup('health',19,0,1.4);
    this.pickup('damage',0,-22,9.4); this.pickup('damage',0,22,9.4);
    this.pickup('speed',-12,-12,1.4); this.pickup('speed',12,12,1.4);
    this.pad(-12,0,0.2,16); this.pad(12,0,0.2,16);
    this.orbSpawn=new THREE.Vector3(0,2.6,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,0.5,0),radius:7},{id:'B',pos:new THREE.Vector3(-19,8,-19),radius:6},{id:'C',pos:new THREE.Vector3(19,8,19),radius:6}];
    this.flags={0:new THREE.Vector3(-19,8.6,-19),1:new THREE.Vector3(19,8.6,19)};
    this.finishSpawns(
      [[[-24,-24],[-24,-16],[0,-25],[-16,-24],[-25,0]],[[24,24],[24,16],[0,25],[16,24],[25,0]]],
      [[-24,-24],[24,24],[-24,24],[24,-24],[0,-25],[0,25],[-25,0],[25,0]]);
  }
  buildGehenna(){
    const C=this.meta.buildings,A=this.meta.accent;
    // ночной город: плиты-крыши на разной высоте
    const roof=(x,z,w,d,y,col)=>{ this.box(x,y/2,z,w,y,d,col); this.platform(x,y,z,w+1,d+1,0x454b78); };
    roof(-18,-18,14,12,5,C); roof(18,18,14,12,5,C);
    roof(-18,18,14,12,8,C); roof(18,-18,14,12,8,C);
    roof(0,-20,12,10,6,C); roof(0,20,12,10,6,C);
    // мосты между крышами
    this.box(-11,5.2,18,8,0.7,3,0x59629c); this.box(11,5.2,-18,8,0.7,3,0x59629c);
    this.box(-18,8.2,11,3,0.7,8,0x59629c); this.box(18,8.2,-11,3,0.7,8,0x59629c);
    // центр — неоновая башня-арена
    this.tower(0,0,9,0x2c2f4d,A);
    this.centerPlaza(0x454b78,A);
    // улицы-низины с укрытиями
    [[-9,0],[9,0],[0,-9],[0,9],[-9,-9],[9,9]].forEach(([x,z])=>this.crate(x,z,2.8,2.6,0x59629c));
    for(let i=-2;i<=2;i++){ this.lamp(i*10,-13+i%2); this.lamp(i*10,13-(i%2)); }
    this.sign(-18,10.5,-24,'GEHENNA','#ff4d9d',0,15);
    this.sign(18,8.5,24,'NEON','#4dd8ff',Math.PI,11);
    this.sign(0,8,-10.6,'NO FUTURE','#ff4d9d',Math.PI,12);
    // трамплины на крыши
    this.pad(0,-13,0.2,26); this.pad(0,13,0.2,26); this.pad(-13,0,0.2,24); this.pad(13,0,0.2,24);
    this.barrel(-6,6); this.barrel(6,-6); this.barrel(0,15,6.4); this.barrel(-15,15,8.4);
    this.pickup('health',0,0,10.4); this.pickup('health',-18,18,9.4); this.pickup('health',18,-18,9.4);
    this.pickup('damage',0,-20,7.4); this.pickup('damage',0,20,7.4); this.pickup('speed',-9,9,1.4); this.pickup('speed',9,-9,1.4);
    this.orbSpawn=new THREE.Vector3(0,10.5,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,9,0),radius:7},{id:'B',pos:new THREE.Vector3(-18,8.4,18),radius:6},{id:'C',pos:new THREE.Vector3(18,8.4,-18),radius:6}];
    this.flags={0:new THREE.Vector3(-18,5.6,-18),1:new THREE.Vector3(18,5.6,18)};
    this.finishSpawns(
      [[[-25,-25],[-25,-17],[0,-26],[-17,-25],[-26,0]],[[25,25],[25,17],[0,26],[17,25],[26,0]]],
      [[-25,-25],[25,25],[-25,25],[25,-25],[0,-26],[0,26],[-26,0],[26,0]]);
  }
  buildAbydos(){
    const C=this.meta.buildings,A=this.meta.accent;
    // дюны (ступенчатые холмы из плит)
    const dune=(x,z,w,d,h)=>{ this.box(x,h/2,z,w,h,d,0xf7ddad); this.box(x,h+0.5,z,w*0.6,1,d*0.6,0xffe9c4); };
    dune(-14,-14,12,10,2.4); dune(14,14,12,10,2.4); dune(-14,14,12,10,3.4); dune(14,-14,12,10,3.4);
    dune(0,-18,14,8,2); dune(0,18,14,8,2);
    // оазис в центре
    const water=new THREE.Mesh(new THREE.CylinderGeometry(5.5,5.5,0.3,24),new THREE.MeshBasicMaterial({color:0x37c8e8})); water.position.set(0,0.35,0); this.group.add(water);
    const island=new THREE.Mesh(new THREE.CylinderGeometry(2.4,2.8,1,16),mat(0xf3cf96)); island.position.set(0,0.5,0); island.castShadow=true; this.group.add(island);
    this.boxes.push(new THREE.Box3(new THREE.Vector3(-2.4,0,-2.4),new THREE.Vector3(2.4,1,2.4)));
    this.tree(-4,-4,1.2,0x63b06b); this.tree(4,4,1.2,0x63b06b); this.tree(4,-5,1,0x63b06b);
    // базы по краям: форты с флагштоками + башни
    const fort=(x,z,flip)=>{
      this.wallX(x,z-7*flip,12,3.4,0xffe0ae); // задняя стена handled by border anyway visual
      this.platform(x,4.5,z,12,9,C);
      this.tower(x-5,z-3*flip,7,C,A); this.tower(x+5,z-3*flip,7,C,A);
      this.stairs(x,z+4*flip,0,-flip,5,0.9,5,C);
    };
    fort(-28,-28,1); fort(28,28,-1);
    // скалы-укрытия и кактусы
    [[-8,8],[8,-8],[-20,4],[20,-4],[0,10],[0,-10]].forEach(([x,z])=>this.crate(x,z,3,2.4,0xe8c48a));
    [[-10,-2],[10,2],[-4,16],[4,-16],[-22,-10],[22,10]].forEach(([x,z])=>this.tree(x,z,0.8,0x7bbf6e,0x9a7a48));
    this.sign(0,5,-this.half+0.2,'ABYDOS','#ffb020',0,14);
    this.sign(0,5,this.half-0.2,'ABYDOS','#ffb020',Math.PI,14);
    this.pad(-10,0,0.2,20); this.pad(10,0,0.2,20);
    this.barrel(-6,-6); this.barrel(6,6); this.barrel(-20,20,3); this.barrel(20,-20,3);
    this.pickup('health',0,0,2.4); this.pickup('health',-14,-14,4); this.pickup('health',14,14,4);
    this.pickup('damage',-28,-28,5.9); this.pickup('damage',28,28,5.9);
    this.pickup('speed',0,-18,3.4); this.pickup('speed',0,18,3.4);
    this.orbSpawn=new THREE.Vector3(0,2.4,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,1,0),radius:8},{id:'B',pos:new THREE.Vector3(-28,4.5,-28),radius:6},{id:'C',pos:new THREE.Vector3(28,4.5,28),radius:6}];
    this.flags={0:new THREE.Vector3(-28,5.2,-28),1:new THREE.Vector3(28,5.2,28)};
    this.finishSpawns(
      [[[-31,-31],[-31,-22],[-22,-31],[0,-31],[-31,0]],[[31,31],[31,22],[22,31],[0,31],[31,0]]],
      [[-31,-31],[31,31],[-31,31],[31,-31],[0,-31],[0,31],[-31,0],[31,0]]);
  }
  buildRedWinter(){
    const C=this.meta.buildings,A=this.meta.accent;
    // центральный холм
    this.box(0,1,0,18,2,18,0xeaf3ff);
    this.box(0,2.6,0,12,3.2,12,0xf4f9ff);
    this.box(0,4.1,0,6,1.8,6,0xffffff);
    this.stairs(-12,0,1,0,4,0.9,5,0xeaf3ff); this.stairs(12,0,-1,0,4,0.9,5,0xeaf3ff);
    this.stairs(0,-12,0,1,4,0.9,5,0xeaf3ff); this.stairs(0,12,0,-1,4,0.9,5,0xeaf3ff);
    // вышки по углам
    this.tower(-24,-24,9,C,A); this.tower(24,24,9,C,A); this.tower(-24,24,7,C,A); this.tower(24,-24,7,C,A);
    // окопы: низкие стены с проходами
    this.wallX(-12,-12,9,1.6,0xdfe9f5); this.wallX(12,-12,9,1.6,0xdfe9f5);
    this.wallX(-12,12,9,1.6,0xdfe9f5); this.wallX(12,12,9,1.6,0xdfe9f5);
    this.wallZ(-12,0,5,1.6,0xdfe9f5); this.wallZ(12,0,5,1.6,0xdfe9f5);
    // снежные ёлки и склады
    [[-16,-6],[16,6],[-6,16],[6,-16],[-20,12],[20,-12]].forEach(([x,z])=>this.tree(x,z,1,0x7fb8a8,0x6b4a35));
    [[-8,-8],[8,8],[-8,8],[8,-8]].forEach(([x,z])=>this.crate(x,z,2.6,2.4,0xe6eef8));
    this.box(-20,2,0,8,4,6,C); this.box(20,2,0,8,4,6,C);
    this.sign(0,7.5,-this.half+0.2,'RED WINTER','#ff7a7a',0,16);
    this.sign(0,7.5,this.half-0.2,'RED WINTER','#ff7a7a',Math.PI,16);
    this.pad(-14,0,0.2,20); this.pad(14,0,0.2,20);
    this.barrel(-5,-14); this.barrel(5,14); this.barrel(0,-6,5); this.barrel(18,18,9.4);
    this.pickup('health',0,0,6.2); this.pickup('health',-20,0,5.4); this.pickup('health',20,0,5.4);
    this.pickup('damage',-24,-24,10.4); this.pickup('damage',24,24,10.4);
    this.pickup('armor',0,-14,1.4); this.pickup('armor',0,14,1.4);
    this.orbSpawn=new THREE.Vector3(0,6.4,0);
    this.points=[{id:'A',pos:new THREE.Vector3(0,5,0),radius:8},{id:'B',pos:new THREE.Vector3(-24,9,-24),radius:6},{id:'C',pos:new THREE.Vector3(24,9,24),radius:6}];
    this.flags={0:new THREE.Vector3(-24,9.6,-24),1:new THREE.Vector3(24,9.6,24)};
    this.finishSpawns(
      [[[-29,-29],[-29,-18],[0,-29],[-18,-29],[-29,0]],[[29,29],[29,18],[0,29],[18,29],[29,0]]],
      [[-29,-29],[29,29],[-29,29],[29,-29],[0,-29],[0,29],[-29,0],[29,0]]);
  }
}

export function buildMenuStage(metaId='millennium'){
  const meta=MAPS.find(m=>m.id===metaId)||MAPS[2];
  const b=new MapBuilder(meta);
  b.baseShell();
  b.centerPlaza(0xdceaff,0x2f7bff);
  b.platform(0,1.2,0,7,7,0xffffff);
  b.tower(-14,-14,7,b.meta.buildings,b.meta.accent);
  b.tower(14,14,7,b.meta.buildings,b.meta.accent);
  b.crate(-7,5,2.6,2.4,0xffd9ec); b.crate(7,-5,2.6,2.4,0xdceaff);
  b.tree(-10,-6,1.1); b.tree(10,7,1.1);
  b.lamp(-6,-9); b.lamp(6,9);
  b.sign(0,5,-22,'ARCHIVE STRIKE','#7fd4ff',0,18);
  b.pickup('health',0,0,2.4);
  b.dome();
  return {meta, group:b.group, boxes:b.boxes, spawnsTeam:[[],[]], spawnsFFA:[], points:[], flags:{}, orbSpawn:new THREE.Vector3(0,2,0), pickups:b.pickups, barrels:b.barrels, pads:b.pads, decoAnimated:b.decoAnimated, half:b.half};
}

// helpers для физики/рейкаста
export function rayVsBoxes(origin, dir, boxes, maxDist=200){
  let best=null, bestT=maxDist;
  const o=origin, d=dir;
  for(const b of boxes){
    let tmin=0, tmax=maxDist, ok=true;
    const axes=['x','y','z'];
    for(const ax of axes){
      const mn=b.min[ax], mx=b.max[ax], oo=o[ax], dd=d[ax];
      if(Math.abs(dd)<1e-8){ if(oo<mn||oo>mx){ ok=false; break; } }
      else{
        let t1=(mn-oo)/dd, t2=(mx-oo)/dd;
        if(t1>t2){ const tmp=t1; t1=t2; t2=tmp; }
        if(t1>tmin) tmin=t1; if(t2<tmax) tmax=t2;
        if(tmin>tmax){ ok=false; break; }
      }
    }
    if(ok && tmin>0.001 && tmin<bestT){ bestT=tmin; best=b; }
  }
  if(!best) return null;
  return {point:new THREE.Vector3(o.x+d.x*bestT,o.y+d.y*bestT,o.z+d.z*bestT), dist:bestT, box:best};
}
