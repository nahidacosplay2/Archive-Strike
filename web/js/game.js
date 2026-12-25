// Archive Strike — движок: распрыжка, оружие, боты, режимы, эффекты
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { CHARS, charById, MAPS, mapById, autoMap, formatById, BOSSES, bossById, diffById, RUSH_ORDER } from './data.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { sfx } from './audio.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), lerp=(a,b,t)=>a+(b-a)*t;
const rand=(a=1,b)=> b===undefined? Math.random()*a : a+Math.random()*(b-a);
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const BOT_NAMES=['Hoshino','Shiroko','Yuuka','Serika','Karin','Mika','Hina','Iori','Momoi','Yuzu','Toki','Midori','Noa','Akane','Himari','Mashiro'];

function groundTexture(base,line){
  const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d');
  g.fillStyle=base; g.fillRect(0,0,256,256);
  g.strokeStyle=line; g.lineWidth=3; g.strokeRect(0,0,256,256);
  g.fillStyle='rgba(255,255,255,0.05)'; for(let i=0;i<40;i++) g.fillRect(rand(256),rand(256),3,3);
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=THREE.SRGBColorSpace; return t;
}
function letterSprite(txt,color){
  const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
  g.font='900 90px Arial'; g.textAlign='center'; g.textBaseline='middle';
  g.shadowColor=color; g.shadowBlur=18; g.fillStyle=color; g.fillText(txt,64,68);
  const m=new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false});
  const s=new THREE.Sprite(m); s.scale.set(3,3,1); return s;
}
const hexCss=h=>'#'+h.toString(16).padStart(6,'0');

let _glowTex=null;
function glowTexture(){ if(_glowTex) return _glowTex;
  const c=document.createElement('canvas'); c.width=c.height=128;
  const x=c.getContext('2d'); const gr=x.createRadialGradient(64,64,2,64,64,64);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.4,'rgba(255,255,255,0.45)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=gr; x.fillRect(0,0,128,128);
  _glowTex=new THREE.CanvasTexture(c); return _glowTex; }
export class Game {
  constructor(canvas){
    this.canvas=canvas;
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    this.renderer.shadowMap.enabled=true; this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure=1.05;
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(78,1,0.08,600);
    this.scene.add(this.camera);
    this.hemi=new THREE.HemisphereLight(0xbfe3ff,0x3a4a6a,0.95); this.scene.add(this.hemi);
    this.sun=new THREE.DirectionalLight(0xfff2d8,2.2); this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048); this.sun.shadow.bias=-0.0004;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.flashLight=new THREE.PointLight(0xffcc66,0,26,1.6); this.scene.add(this.flashLight);
    this.loader=new GLTFLoader(); this.modelCache=new Map();
    this.keys=new Set(); this.mode='menu'; this.entities=[]; this.projectiles=[]; this.effects=[];
    this.turrets=[]; this.time=0;
    this.bossCache=new Map(); this.bosses=[]; this.blackholes=[]; this.bossTimers=[]; this.bossDiff=diffById('veryhard'); this.bossScore=0; this.bossDeaths=0; this.bossResult=null; this.rushIdx=0; this.rushDoneNames=[]; this.world=new THREE.Group(); this.scene.add(this.world);
    this.entGroup=new THREE.Group(); this.scene.add(this.entGroup);
    this.cfg=null; this.local=null; this.shotMode=false;
    this.onKillFeed=()=>{}; this.onMatchEnd=()=>{}; this.onHudText=()=>{};
    this.mouseDX=0; this.mouseDY=0; this.recoil=0; this.bobT=0; this.lastHud=0; this.netSendT=0; this.syncT=0;
    this.menuGroup=new THREE.Group(); this.scene.add(this.menuGroup);
    this.bindInput(); this.resize();
    addEventListener('resize',()=>this.resize());
    this.clock=new THREE.Clock(); this.loop();
    this._tmp=new THREE.Vector3(); this._tmp2=new THREE.Vector3(); this._tmp3=new THREE.Vector3();
    this.setupMenuBackdrop(); this.buildViewmodel('arisu_armed');
  }
  resize(){ const w=innerWidth,h=innerHeight; this.renderer.setSize(w,h,false); this.camera.aspect=w/h; this.camera.updateProjectionMatrix(); }
  // ---------- ввод ----------
  bindInput(){
    addEventListener('keydown',e=>{ this.keys.add(e.code);
      if(this.mode==='match' && !e.repeat){
        if(e.code==='KeyQ') this.useAbility(this.local);
        if(e.code==='KeyX') this.useEX(this.local);
        if(e.code==='KeyE') this.useGadget(this.local);
        if(e.code==='KeyR') this.startReload(this.local);
        if(['Space','KeyW','KeyA','KeyS','KeyD'].includes(e.code)) e.preventDefault();
      }});
    addEventListener('keyup',e=>this.keys.delete(e.code));
    addEventListener('mousemove',e=>{ if(document.pointerLockElement===this.canvas){ this.mouseDX+=e.movementX; this.mouseDY+=e.movementY; } });
    addEventListener('mousedown',e=>{ if(e.button===0) this.mouseDown=true; });
    addEventListener('mouseup',e=>{ if(e.button===0) this.mouseDown=false; });
    document.addEventListener('pointerlockchange',()=>{ if(this.mode==='match' && document.pointerLockElement!==this.canvas && !this.shotMode){ document.dispatchEvent(new CustomEvent('as-unlock')); } });
  }
  lockPointer(){ if(!this.shotMode) this.canvas.requestPointerLock?.(); }
  // ---------- модели ----------
  modelUrls(file){
    const f=encodeURIComponent(file).replace(/%28/g,'(').replace(/%29/g,')');
    return [`models/${f}`, `../BlueArchiveModels-main/${f}`];
  }
  loadChar(charId){
    if(this.modelCache.has(charId)) return this.modelCache.get(charId);
    const ch=charById(charId);
    const p=(async()=>{
      const urls=this.modelUrls(ch.model);
      for(const u of urls){
        try{ const gltf=await this.loader.loadAsync(u); return this.normalizeModel(gltf,ch); }
        catch(e){ /* пробуем следующий путь */ }
      }
      return this.fallbackModel(ch);
    })();
    this.modelCache.set(charId,p); return p;
  }
  normalizeModel(gltf,ch){
    const root=gltf.scene;
    root.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=false; o.frustumCulled=false;
      if(o.material){ o.material=o.material.clone(); } } });
    // Настоящие границы — через CPU-скининг с перцентилями (Box3 и выбросы врут)
    root.updateMatrixWorld(true);
    const pts=[];
    const v=new THREE.Vector3();
    root.traverse(o=>{
      if(o.isSkinnedMesh && o.skeleton){
        o.skeleton.update();
        const pos=o.geometry.getAttribute('position'); if(!pos) return;
        const fn=o.applyBoneTransform||o.boneTransform; if(!fn) return;
        const step=Math.max(1, Math.floor(pos.count/240));
        for(let i=0;i<pos.count;i+=step){
          v.fromBufferAttribute(pos,i);
          fn.call(o,i,v);
          o.localToWorld(v);
          pts.push([v.x,v.y,v.z]);
        }
      }});
    let mn,mx;
    if(pts.length>20){
      const ys=pts.map(p=>p[1]).sort((a,b)=>a-b);
      const xs=pts.map(p=>p[0]).sort((a,b)=>a-b);
      const zs=pts.map(p=>p[2]).sort((a,b)=>a-b);
      const q=(arr,f)=>arr[clamp(Math.floor(arr.length*f),0,arr.length-1)];
      mn={x:q(xs,0.01),y:q(ys,0.005),z:q(zs,0.01)};
      mx={x:q(xs,0.99),y:q(ys,0.995),z:q(zs,0.99)};
      mn.x=q(xs,0.5); mn.z=q(zs,0.5); // центр по медиане
      mx.x=mn.x; mx.z=mn.z;
    } else { const box=new THREE.Box3().setFromObject(root); mn=box.min; mx=box.max; }
    const sizeY=clamp(mx.y-mn.y,0.2,8);
    const sc=clamp(1.66/sizeY,0.35,5);
    root.scale.setScalar(sc);
    root.position.set(-mn.x*sc, -mn.y*sc, -mn.z*sc);
    const wrap=new THREE.Group(); wrap.add(root);
    wrap.rotation.y=Math.PI; // GLB-модели фронтально смотрят в +Z, а сущности игры — в −Z: разворачиваем
    // кольцо-хало над головой + тим-цветной ореол
    const halo=new THREE.Mesh(new THREE.TorusGeometry(0.34,0.045,10,28), new THREE.MeshBasicMaterial({color:new THREE.Color(ch.accent)}));
    halo.rotation.x=Math.PI/2; halo.position.y=1.78; halo.name='__halo'; wrap.add(halo);
    const disc=new THREE.Mesh(new THREE.CircleGeometry(0.55,24), new THREE.MeshBasicMaterial({color:new THREE.Color(ch.accent),transparent:true,opacity:0.35}));
    disc.rotation.x=-Math.PI/2; disc.position.y=0.03; disc.name='__disc'; wrap.add(disc);
    wrap.userData.anims=gltf.animations||[];
    return wrap;
  }
  fallbackModel(ch){
    const g=new THREE.Group();
    const mat=new THREE.MeshLambertMaterial({color:new THREE.Color(ch.accent)});
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(0.34,0.85,4,10),mat); body.position.y=0.95; body.castShadow=true; g.add(body);
    const halo=new THREE.Mesh(new THREE.TorusGeometry(0.34,0.05,10,28),new THREE.MeshBasicMaterial({color:0x66d9ff}));
    halo.rotation.x=Math.PI/2; halo.position.y=1.78; g.add(halo);
    const disc=new THREE.Mesh(new THREE.CircleGeometry(0.55,24),new THREE.MeshBasicMaterial({color:new THREE.Color(ch.accent),transparent:true,opacity:0.4}));
    disc.rotation.x=-Math.PI/2; disc.position.y=0.03; g.add(disc);
    g.userData.anims=[]; return g;
  }
  async instantiate(charId){
    const tpl=await this.loadChar(charId);
    const obj=SkeletonUtils.clone(tpl);
    const anims=(tpl.userData.anims||[]).map(a=>{ const c=a.clone();
      // BA-клипы содержат scale-треки (0.001 и т.п.) — они сплющивают модель. Вырезаем.
      c.tracks=c.tracks.filter(t=>!t.name.endsWith('.scale'));
      return c; });
    let mixer=null, actions={};
    if(anims.length){ mixer=new THREE.AnimationMixer(obj);
      for(const a of anims){ const act=mixer.clipAction(a); actions[a.name]=act; }
    }
    obj.traverse(o=>{ if(o.isMesh) o.castShadow=true; });
    return {obj,mixer,actions};
  }
  pickAnim(actions,speed,air){
    const names=Object.keys(actions); if(!names.length) return null;
    const find=(arr)=>{ for(const n of arr){ const k=names.find(x=>x.toLowerCase().includes(n)); if(k) return actions[k]; } return null; };
    if(speed>0.8) return find(['walk','run','move']) || find(['cafe_walk']);
    return find(['formation_idle','idle','normal_idle']) || actions[names[0]];
  }
  // ---------- превью в меню ----------
  setupMenuBackdrop(){
    this.scene.background=new THREE.Color(0x06142e);
    this.scene.fog=new THREE.FogExp2(0x081a38,0.016);
    const B=this.backdrop=new THREE.Group(); this.scene.add(B);
    const spin=[];
    // --- небо: градиентная сфера с горячим пятном за героем
    const skyC=document.createElement('canvas'); skyC.width=1024; skyC.height=512;
    { const x=skyC.getContext('2d');
      const g=x.createLinearGradient(0,0,0,512);
      g.addColorStop(0,'#02060f'); g.addColorStop(0.36,'#0a2150'); g.addColorStop(0.53,'#1256a8'); g.addColorStop(0.6,'#2f9fe8'); g.addColorStop(0.68,'#0d2f66'); g.addColorStop(1,'#030a1c');
      x.fillStyle=g; x.fillRect(0,0,1024,512);
      const rg=x.createRadialGradient(512,295,10,512,295,330);
      rg.addColorStop(0,'rgba(190,240,255,0.95)'); rg.addColorStop(0.35,'rgba(90,200,255,0.5)'); rg.addColorStop(1,'rgba(90,200,255,0)');
      x.fillStyle=rg; x.fillRect(0,0,1024,512); }
    const skyTex=new THREE.CanvasTexture(skyC); skyTex.colorSpace=THREE.SRGBColorSpace;
    B.add(new THREE.Mesh(new THREE.SphereGeometry(140,32,20), new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,fog:false})));
    // --- пол: тёмный диск + техно-кольца
    const flC=document.createElement('canvas'); flC.width=flC.height=1024;
    { const x=flC.getContext('2d'); x.clearRect(0,0,1024,1024);
      for(let r=70;r<510;r+=52){ x.beginPath(); x.arc(512,512,r,0,6.283); x.strokeStyle=`rgba(94,225,255,${0.5-(r/512)*0.32})`; x.lineWidth=2; x.stroke(); }
      x.strokeStyle='rgba(94,225,255,0.13)'; x.lineWidth=2;
      for(let i=0;i<24;i++){ const a=i/24*6.283; x.beginPath(); x.moveTo(512+Math.cos(a)*70,512+Math.sin(a)*70); x.lineTo(512+Math.cos(a)*505,512+Math.sin(a)*505); x.stroke(); } }
    const floorTex=new THREE.CanvasTexture(flC); floorTex.colorSpace=THREE.SRGBColorSpace;
    const floor=new THREE.Mesh(new THREE.CircleGeometry(70,48), new THREE.MeshStandardMaterial({color:0x0d2140,roughness:0.42,metalness:0.55}));
    floor.rotation.x=-Math.PI/2; floor.position.y=-0.02; floor.receiveShadow=true; B.add(floor);
    const rings=new THREE.Mesh(new THREE.CircleGeometry(15,48), new THREE.MeshBasicMaterial({map:floorTex,transparent:true,opacity:0.9,depthWrite:false}));
    rings.rotation.x=-Math.PI/2; rings.position.y=0.006; B.add(rings);
    // --- подиум + светящиеся кромки
    const podium=new THREE.Mesh(new THREE.CylinderGeometry(2.3,2.75,0.5,48), new THREE.MeshStandardMaterial({color:0x0d2145,roughness:0.32,metalness:0.65,emissive:0x0a2a55,emissiveIntensity:0.7}));
    podium.position.y=0.25; podium.receiveShadow=true; podium.castShadow=true; B.add(podium); this.menuPodium=podium;
    const lip=new THREE.Mesh(new THREE.TorusGeometry(2.34,0.045,10,72), new THREE.MeshBasicMaterial({color:0x5ee1ff}));
    lip.rotation.x=Math.PI/2; lip.position.y=0.5; B.add(lip);
    const lip2=new THREE.Mesh(new THREE.TorusGeometry(2.8,0.035,10,72), new THREE.MeshBasicMaterial({color:0x2b9fe8}));
    lip2.rotation.x=Math.PI/2; lip2.position.y=0.07; B.add(lip2);
    // --- луч света над подиумом
    const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.7,3.1,10,32,1,true), new THREE.MeshBasicMaterial({color:0x7fdcff,transparent:true,opacity:0.04,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false}));
    beam.position.y=5.4; B.add(beam);
    // --- портал-кольцо за героем
    const portal=new THREE.Group(); portal.position.set(0,2.15,-2.7); B.add(portal);
    const ring1=new THREE.Mesh(new THREE.TorusGeometry(2.7,0.06,12,80), new THREE.MeshBasicMaterial({color:0x5ee1ff}));
    const ring2=new THREE.Mesh(new THREE.TorusGeometry(2.34,0.03,10,72), new THREE.MeshBasicMaterial({color:0xff5d8f}));
    const disc=new THREE.Mesh(new THREE.CircleGeometry(2.55,48), new THREE.MeshBasicMaterial({map:glowTexture(),color:0x3f9fe8,transparent:true,opacity:0.45,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}));
    portal.add(ring1,ring2,disc);
    spin.push({o:ring1,ax:'z',sp:0.22},{o:ring2,ax:'z',sp:-0.34});
    // --- наклонные техно-кольца вокруг героя
    const tech=new THREE.Mesh(new THREE.TorusGeometry(2.05,0.028,8,72), new THREE.MeshBasicMaterial({color:0x9fe8ff}));
    tech.position.y=2.3; tech.rotation.x=1.25; B.add(tech);
    const tech2=new THREE.Mesh(new THREE.TorusGeometry(2.45,0.02,8,72), new THREE.MeshBasicMaterial({color:0xff8fb3}));
    tech2.position.y=2.55; tech2.rotation.x=1.42; tech2.rotation.y=0.6; B.add(tech2);
    spin.push({o:tech,ax:'y',sp:0.6},{o:tech2,ax:'y',sp:-0.45});
    // --- парящие осколки-обломки
    const shardMat=new THREE.MeshStandardMaterial({color:0x182c48,roughness:0.35,metalness:0.7,emissive:0x1b6fd0,emissiveIntensity:0.4});
    const shardGeo=new THREE.OctahedronGeometry(0.16);
    for(let i=0;i<16;i++){ const a=i/16*Math.PI*2+rand(-0.12,0.12); const rr=rand(2.7,4.6); const y=rand(0.7,3.6);
      const sh=new THREE.Mesh(shardGeo,shardMat);
      sh.position.set(Math.cos(a)*rr,y,Math.sin(a)*rr-0.7); sh.scale.setScalar(rand(0.6,2.0)); sh.rotation.set(rand(0,3),rand(0,3),0);
      B.add(sh); spin.push({o:sh,ax:'y',sp:rand(0.4,1.3)*(i%2?1:-1),bob:rand(0.1,0.28),ph:rand(0,6.28),y0:y}); }
    // --- пыль-частицы в луче
    const PN=420, ppos=new Float32Array(PN*3), pcol=new Float32Array(PN*3), pvel=new Float32Array(PN);
    const cA=new THREE.Color(0xaee6ff), cB=new THREE.Color(0xffffff), cC=new THREE.Color(0xffb3d1);
    for(let i=0;i<PN;i++){ const a=rand(0,6.283), rr=Math.sqrt(rand(0,1))*5;
      ppos[i*3]=Math.cos(a)*rr; ppos[i*3+1]=rand(0.1,6); ppos[i*3+2]=Math.sin(a)*rr-0.5;
      const cc=i%7===0?cC:(i%3===0?cB:cA); pcol[i*3]=cc.r; pcol[i*3+1]=cc.g; pcol[i*3+2]=cc.b;
      pvel[i]=rand(0.08,0.4); }
    const pgeo=new THREE.BufferGeometry();
    pgeo.setAttribute('position',new THREE.BufferAttribute(ppos,3));
    pgeo.setAttribute('color',new THREE.BufferAttribute(pcol,3));
    B.add(new THREE.Points(pgeo,new THREE.PointsMaterial({map:glowTexture(),size:0.06,vertexColors:true,transparent:true,opacity:0.8,blending:THREE.AdditiveBlending,depthWrite:false,sizeAttenuation:true})));
    this._menuPts={geo:pgeo,vel:pvel};
    // --- свет: тёплый ключ с тенями (sun), контровый циан+розовый, спот сверху, мягкий фронт
    this.sun.position.set(4.5,8,5); this.sun.intensity=1.15;
    const sc=this.sun.shadow.camera; sc.left=-7; sc.right=7; sc.top=8; sc.bottom=-4; sc.far=32; sc.updateProjectionMatrix();
    this.sun.target.position.set(0,1.1,0);
    this.hemi.intensity=0.5;
    const rimC=new THREE.DirectionalLight(0x35d6ff,3.4); rimC.position.set(-6,3.5,-6.5); rimC.target.position.set(0,1.4,0); B.add(rimC,rimC.target);
    const rimP=new THREE.DirectionalLight(0xff4d8d,1.8); rimP.position.set(6.5,1.1,-5); rimP.target.position.set(0,1.2,0); B.add(rimP,rimP.target);
    const spot=new THREE.SpotLight(0xcfeeff,260,34,0.45,0.65,1.7); spot.position.set(0.5,9.5,3.5); spot.target.position.set(0,1,0); B.add(spot,spot.target);
    const fill=new THREE.PointLight(0x2b7fff,16,16,1.8); fill.position.set(0,1.4,3.4); B.add(fill);
    this._menuSpin=spin; this._menuT=0;
    this.camera.position.set(0,1.62,4.35); this.camera.lookAt(0,1.32,0.2);
  }
  _menuParticles(dt){
    this._menuT=(this._menuT||0)+dt; const t=this._menuT;
    this.camera.position.set(Math.sin(t*0.13)*0.85, 1.6+Math.sin(t*0.09)*0.17, 4.35-Math.abs(Math.sin(t*0.06))*0.5);
    this.camera.lookAt(0,1.32,0.2);
    if(this.menuGroup) this.menuGroup.rotation.y=Math.sin(t*0.11)*0.4;
    for(const s of this._menuSpin||[]){ s.o.rotation[s.ax]+=dt*s.sp; if(s.bob) s.o.position.y=s.y0+Math.sin(t*0.9+s.ph)*s.bob; }
    const mp=this._menuPts;
    if(mp){ const pos=mp.geo.attributes.position; const a=pos.array;
      for(let i=0;i<mp.vel.length;i++){ a[i*3+1]+=mp.vel[i]*dt; a[i*3]+=Math.sin(t*0.7+i)*0.02*dt;
        if(a[i*3+1]>6.2) a[i*3+1]=0.08; }
      pos.needsUpdate=true; }
  }
  async showPreview(charId){
    while(this.menuGroup.children.length) this.menuGroup.remove(this.menuGroup.children[0]);
    const ch=charById(charId);
    const {obj,mixer,actions}=await this.instantiate(charId);
    obj.position.y=0.5; obj.rotation.y=Math.PI; // в меню модель должна смотреть на камеру (+Z)
    this.menuGroup.add(obj);
    this.menuMixer=mixer; this.menuActions=actions;
    const idle=this.pickAnim(actions,0,false); if(idle){ idle.play(); }
    // декоративные крылья/пушки для Armed
    if(charId==='arisu_armed'){
      const wing=new THREE.Group();
      const m1=new THREE.MeshBasicMaterial({color:0x7fd8ff,transparent:true,opacity:0.3,side:THREE.DoubleSide});
      for(const s of [-1,1]){ const p=new THREE.Mesh(new THREE.PlaneGeometry(1.7,0.36),m1); p.position.set(s*1.12,1.55,-0.35); p.rotation.y=s*0.35; wing.add(p);
        const gun=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.09,1.25,10),new THREE.MeshLambertMaterial({color:0xa9c2de}));
        gun.rotation.x=Math.PI/2-0.25; gun.position.set(s*0.5,1.72,-0.5); wing.add(gun); }
      obj.add(wing);
    }
    this.camera.position.set(0,1.55,4.4); this.camera.lookAt(0,1.3,0);
    if(this.dbgCam) this.dbgCam=null;
  }
  // ---------- карта ----------
  buildMap(map){
    this.map=map; this.colliders=[];
    while(this.world.children.length){ const c=this.world.children[0]; this.world.remove(c); }
    this.scene.background=new THREE.Color(map.sky); this.scene.fog=new THREE.Fog(map.fog,60,240);
    this.sun.intensity = map.theme==='neon'?1.5:2.2; this.hemi.intensity=0.95;
    const s=map.size;
    const gtex=groundTexture(hexCss(map.ground), map.theme==='desert'?'rgba(120,85,40,.35)':'rgba(40,80,140,.30)');
    gtex.repeat.set(s/6,s/6);
    const ground=new THREE.Mesh(new THREE.PlaneGeometry(s,s), new THREE.MeshLambertMaterial({map:gtex}));
    ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; this.world.add(ground);
    const mats=map.pal.map(([side,top])=>[
      new THREE.MeshLambertMaterial({color:side}), new THREE.MeshLambertMaterial({color:side}),
      new THREE.MeshLambertMaterial({color:top}), new THREE.MeshLambertMaterial({color:side}),
      new THREE.MeshLambertMaterial({color:side}), new THREE.MeshLambertMaterial({color:side}) ]);
    const boxGeo=new THREE.BoxGeometry(1,1,1);
    this.edgeMat=new THREE.LineBasicMaterial({color:0x9fe8ff,transparent:true,opacity:0.28});
    for(const b of map.boxes){
      const [x,z,w,d,top,pal=0,y0=0]=b; const h=top-y0;
      const m=new THREE.Mesh(boxGeo,mats[pal%mats.length]); m.scale.set(w,h,d); m.position.set(x,y0+h/2,z);
      m.castShadow=true; m.receiveShadow=true; this.world.add(m);
      if(h>=1.8 && map.theme!=='desert'){ const e=new THREE.LineSegments(new THREE.EdgesGeometry(boxGeo),this.edgeMat);
        e.scale.copy(m.scale).multiplyScalar(1.003); e.position.copy(m.position); this.world.add(e); }
      this.colliders.push({x,z,w,d,y0,y1:top});
    }
    // солнце/тень и камера тени по размеру карты
    const sc=this.sun.shadow.camera; sc.left=-s/2-6; sc.right=s/2+6; sc.top=s/2+6; sc.bottom=-s/2-6; sc.far=260; sc.updateProjectionMatrix();
    this.sun.position.set(s*0.55,s*0.85,s*0.35); this.sun.target.position.set(0,0,0);
    // падды (прыжковые)
    this.pads=[];
    for(const [x,z,y] of (map.pads||[])){
      const pad=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.7,0.3,24), new THREE.MeshLambertMaterial({color:0x0e4d8f,emissive:0x22b8ff}));
      pad.position.set(x,(y||0)+0.15,z); pad.receiveShadow=true; this.world.add(pad);
      const ring=new THREE.Mesh(new THREE.TorusGeometry(1.55,0.07,8,32), new THREE.MeshBasicMaterial({color:0x7fe9ff}));
      ring.rotation.x=Math.PI/2; ring.position.set(x,(y||0)+0.32,z); this.world.add(ring);
      this.pads.push({x,z,y:y||0,ring});
    }
    // бочки
    this.barrels=[];
    const bGeo=new THREE.CylinderGeometry(0.55,0.55,1.2,14);
    const bMat=new THREE.MeshLambertMaterial({color:0xe83a4a,emissive:0x5a0a12});
    for(const [x,z] of (map.barrels||[])){
      const y=this.groundHeightAt(x,z,10);
      const m=new THREE.Mesh(bGeo,bMat); m.position.set(x,y+0.6,z); m.castShadow=true; this.world.add(m);
      this.barrels.push({x,z,y,hp:20,mesh:m,alive:true});
    }
    // подборы
    this.pickups=[];
    const pkDef={ hp:{c:0x51ff7e,label:'+'}, shield:{c:0x57c8ff,label:'S'}, od:{c:0xffcf4d,label:'OD!'}, boots:{c:0xff8ff2,label:'J!'} };
    for(const [type,x,z] of (map.pickups||[])){
      const def=pkDef[type]||pkDef.hp; const y=this.groundHeightAt(x,z,10);
      const g=new THREE.Group();
      const orb=new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshBasicMaterial({color:def.c}));
      orb.position.y=1.1; g.add(orb);
      const sp=letterSprite(def.label,hexCss(def.c)); sp.scale.set(1.5,1.5,1); sp.position.y=1.95; g.add(sp);
      g.position.set(x,y,z); this.world.add(g);
      this.pickups.push({type,x,z,y,group:g,orb,alive:true,t:rand(9)});
    }
    this.buildNavGrid(map);
  }
  groundHeightAt(x,z,fromY=1e9){
    let g=0;
    for(const b of this.colliders){
      if(Math.abs(x-b.x)<=b.w/2 && Math.abs(z-b.z)<=b.d/2){
        if(b.y1<=fromY+0.6 && b.y1>g) g=b.y1;
      }
    }
    return g;
  }
  blockedAt(x,z,y){
    for(const b of this.colliders){
      if(Math.abs(x-b.x)<b.w/2 && Math.abs(z-b.z)<b.d/2 && y+0.5>b.y0 && y<b.y1-0.35) return true;
    } return false;
  }
  losBlocked(a,b){
    const steps=10;
    for(let i=1;i<steps;i++){ const t=i/steps;
      const x=lerp(a.x,b.x,t), y=lerp(a.y,b.y,t), z=lerp(a.z,b.z,t);
      for(const c of this.colliders){ if(Math.abs(x-c.x)<=c.w/2 && Math.abs(z-c.z)<=c.d/2 && y>c.y0+0.15 && y<c.y1-0.1) return true; }
    } return false;
  }
  buildNavGrid(map){
    const cell=2, n=Math.ceil(map.size/cell); this.nav={cell,n,h:new Float32Array(n*n),blocked:new Uint8Array(n*n)};
    for(let j=0;j<n;j++) for(let i=0;i<n;i++){
      const x=-map.size/2+(i+0.5)*cell, z=-map.size/2+(j+0.5)*cell;
      const gh=this.groundHeightAt(x,z,1e9); const idx=j*n+i; this.nav.h[idx]=gh;
      this.nav.blocked[idx]= this.blockedAt(x,z,gh+0.4)?1:0;
    }
  }
  findPath(sx,sz,tx,tz){
    const {cell,n,h,blocked}=this.nav; if(!n) return [];
    const clampI=v=>clamp(v,0,n-1);
    const si=clampI(Math.floor((sx+this.map.size/2)/cell)), sj=clampI(Math.floor((sz+this.map.size/2)/cell));
    const ti=clampI(Math.floor((tx+this.map.size/2)/cell)), tj=clampI(Math.floor((tz+this.map.size/2)/cell));
    const start=sj*n+si, goal=tj*n+ti;
    if(start===goal) return [V3(tx,this.groundHeightAt(tx,tz),tz)];
    const open=[start], came=new Int32Array(n*n).fill(-1), gs=new Float32Array(n*n).fill(1e9), fs=new Float32Array(n*n).fill(1e9);
    gs[start]=0; const gi=ti,gj=tj;
    const heur=idx=>{ const i=idx%n,j=(idx/n)|0; return Math.abs(i-gi)+Math.abs(j-gj); };
    fs[start]=heur(start); let iter=0;
    while(open.length && iter++<4000){
      let bi=0; for(let k=1;k<open.length;k++) if(fs[open[k]]<fs[open[bi]]) bi=k;
      const cur=open.splice(bi,1)[0];
      if(cur===goal){ const path=[]; let c=cur;
        while(c!==-1){ const i=c%n,j=(c/n)|0; const x=-this.map.size/2+(i+0.5)*cell, z=-this.map.size/2+(j+0.5)*cell;
          path.unshift(V3(x,h[c],z)); c=came[c]; }
        return path; }
      const ci=cur%n, cj=(cur/n)|0;
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const ni=ci+di,nj=cj+dj; if(ni<0||nj<0||ni>=n||nj>=n) continue;
        const ni2=nj*n+ni; if(blocked[ni2]) continue;
        if(Math.abs(h[ni2]-h[cur])>1.1) continue;
        const ng=gs[cur]+Math.hypot(di,dj);
        if(ng<gs[ni2]){ gs[ni2]=ng; fs[ni2]=ng+heur(ni2); came[ni2]=cur; open.push(ni2); }
      }
    }
    return [V3(tx,this.groundHeightAt(tx,tz),tz)];
  }
  // ---------- вьюмодель ----------
  buildViewmodel(charId){
    if(this.vm) this.camera.remove(this.vm);
    const ch=charById(charId); const col=new THREE.Color(ch.accent);
    const g=new THREE.Group();
    const dark=new THREE.MeshLambertMaterial({color:0x22334d});
    const accent=new THREE.MeshLambertMaterial({color:col,emissive:col.clone().multiplyScalar(0.35)});
    const body=new THREE.Mesh(new THREE.BoxGeometry(0.09,0.13,0.52),dark); g.add(body);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.022,0.026,0.34,10),dark);
    barrel.rotation.x=Math.PI/2; barrel.position.set(0,0.03,-0.4); g.add(barrel);
    const tip=new THREE.Mesh(new THREE.CylinderGeometry(0.035,0.035,0.06,10),accent);
    tip.rotation.x=Math.PI/2; tip.position.set(0,0.03,-0.58); g.add(tip);
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(0.095,0.03,0.4),accent); stripe.position.set(0,0.045,-0.05); g.add(stripe);
    const grip=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.16,0.09),dark); grip.position.set(0,-0.12,0.14); grip.rotation.x=0.3; g.add(grip);
    const mag=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.16,0.1),dark); mag.position.set(0,-0.13,-0.1); mag.rotation.x=-0.15; g.add(mag);
    if(ch.weapon.type==='beam'){ for(const s of [-1,1]){ const w=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.042,0.62,10),accent);
      w.rotation.x=Math.PI/2; w.position.set(s*0.11,0.05,-0.35); g.add(w); } }
    if(ch.weapon.type==='expl'){ const tube=new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,0.4,12),accent);
      tube.rotation.x=Math.PI/2; tube.position.set(0,0.03,-0.2); g.add(tube); }
    // рука-перчатка (милое дополнение)
    const hand=new THREE.Mesh(new THREE.SphereGeometry(0.055,10,8),new THREE.MeshLambertMaterial({color:0xffe3d0}));
    hand.position.set(0,-0.1,0.08); g.add(hand);
    const flash=new THREE.Mesh(new THREE.PlaneGeometry(0.3,0.3), new THREE.MeshBasicMaterial({color:0xffd76e,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    flash.position.set(0,0.03,-0.66); flash.name='__flash'; g.add(flash);
    g.position.set(0.24,-0.22,-0.45); g.rotation.y=0.02;
    this.camera.add(g); this.vm=g; this.vmFlash=flash;
  }
  // ---------- матч ----------
  async startMatch(cfg, localCharId, localName){
    this.cfg=cfg; this.mode='loading';
    const isBossMode = cfg.mode==='boss'||cfg.mode==='bossrush';
    const fmt = isBossMode? formatById('1v1') : formatById(cfg.format);
    if(isBossMode){ this.bossDiff=diffById(cfg.bossDiffId||'veryhard'); this.bossScore=0; this.bossDeaths=0; this.bossResult=null; this.rushIdx=0; this.rushDoneNames=[]; }
    const total=cfg.roster?cfg.roster.length:fmt.players;
    const map= cfg.mapId && cfg.mapId!=='auto'? mapById(cfg.mapId) : autoMap(total);
    if(this.backdrop) this.backdrop.visible=false;
    this.buildMap(map);
    // сущности
    while(this.entGroup.children.length) this.entGroup.remove(this.entGroup.children[0]);
    this.entities=[]; this.bosses=[]; this.projectiles=[]; this.turrets=[]; this.effects.forEach(e=>this.scene.remove(e.obj)); this.effects=[]; this.blackholes.forEach(h=>this.scene.remove(h.mesh)); this.blackholes=[]; this.bossTimers=[];
    const roster=cfg.roster||(isBossMode? this.buildBossRoster(cfg) : this.buildRoster(cfg,fmt));
    const uniq=[...new Set(roster.map(r=>r.charId))];
    if(cfg.bossId==='secret') for(const cid of ['arisu_armed','kei']) if(!uniq.includes(cid)) uniq.push(cid);
    await Promise.all(uniq.map(id=>this.loadChar(id)));
    let spawnIdx={};
    for(const r of roster){
      const e=await this.spawnEntity(r,map,fmt);
      this.entities.push(e); this.entGroup.add(e.group);
      if(r.local){ this.local=e; this.buildViewmodel(r.charId); }
    }
    if(isBossMode) await this.spawnBossFight(cfg,map);
    this.shotMode=!!cfg.shotMode;
    if(this.shotMode&&this.local&&this.local.modelRoot) this.local.modelRoot.visible=true;
    if(this.local && !cfg.roster?.[0]?.remote){ /* локальный игрок всегда первый слот по умолчанию */ }
    // режим
    this.scores={}; this.timeLeft= (cfg.mode==='train'||isBossMode)? 0 : (cfg.timeMin||5)*60; this.modeTime=0;
    this.scoreLimit=cfg.scoreLimit|| (cfg.mode==='ffa'?15: cfg.mode==='ctf'?3: cfg.mode==='dom'?120: 30);
    this.flags=null; this.points=null; this.king=null; this.over=false; this.endTimer=0;
    if(cfg.mode==='ctf'){
      this.flags=[0,1].map(t=>{ const sp=map.spawns[t][0]; const m=this.makeFlagMesh(t);
        m.group.position.set(sp[0],this.groundHeightAt(sp[0],sp[1]),sp[1]); this.world.add(m.group);
        return {team:t,home:V3(sp[0],0,sp[1]),pos:V3(sp[0],0,sp[1]),state:'home',carrier:null,dropT:0,...m}; });
    }
    if(cfg.mode==='dom'||cfg.mode==='king'){
      const pts=(cfg.mode==='king'? [map.points[1]||map.points[0]] : map.points);
      this.points=pts.map(([x,z],i)=>{ const y=this.groundHeightAt(x,z,1e9);
        const g=new THREE.Group();
        const cyl=new THREE.Mesh(new THREE.CylinderGeometry(6,6,0.24,36), new THREE.MeshBasicMaterial({color:0x8899aa,transparent:true,opacity:0.35}));
        cyl.position.y=0.12; g.add(cyl);
        const beam=new THREE.Mesh(new THREE.CylinderGeometry(1.4,2.4,26,20,1,true), new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.13,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
        beam.position.y=13; g.add(beam);
        const sp=letterSprite(cfg.mode==='king'?'★':String.fromCharCode(65+i),'#ffffff'); sp.position.y=5.2; g.add(sp);
        g.position.set(x,y,z); this.world.add(g);
        return {x,z,y,owner:-1,prog:0,capTeam:-1,group:g,cyl,beam,idx:i,active:cfg.mode!=='king'}; });
      if(cfg.mode==='king'){ this.king={idx:0,until:40}; this.points[0].active=true; }
    }
    this.mode='match'; this.time=0; this.mouseDown=false;
    this.onHudText(`${map.name} · ${cfg.modeName||''}`,'match');
    sfx.bgmPlay(true);
    if(!this.shotMode) this.lockPointer();
    return {map,roster};
  }
  buildRoster(cfg,fmt){
    const roster=[]; const diff=cfg.difficulty??1;
    const shuffled=[...CHARS].sort(()=>Math.random()-0.5);
    let ci=0; const nextChar=()=> shuffled[(ci++)%shuffled.length].id;
    const localChar=cfg.localChar||'arisu_armed';
    const pool=BOT_NAMES.filter(n=>n!==cfg.localName);
    const pickName=()=>pool[(Math.random()*pool.length)|0];
    if(fmt.ffa){
      roster.push({name:cfg.localName||'Сэнсэй',charId:localChar,team:0,local:true});
      for(let t=1;t<fmt.teams;t++) roster.push({name:pickName(),charId:nextChar(),team:t,bot:true});
    } else {
      roster.push({name:cfg.localName||'Сэнсэй',charId:localChar,team:0,local:true});
      const ally=cfg.allyBots??(fmt.per-1), foe=cfg.enemyBots??fmt.per;
      for(let i=0;i<ally;i++) roster.push({name:pickName(),charId:nextChar(),team:0,bot:true});
      for(let i=0;i<foe;i++) roster.push({name:pickName(),charId:nextChar(),team:1,bot:true});
    }
    if(cfg.mode==='train'&&cfg.trainTargets){ roster.forEach(r=>{ if(!r.local) r.passive=true; }); }
    roster.forEach(r=>r.difficulty=diff);
    return roster;
  }
  async spawnEntity(r,map,fmt){
    const ch=charById(r.charId);
    const {obj,mixer,actions}=await this.instantiate(r.charId);
    const group=new THREE.Group(); group.add(obj);
    const sp=this.spawnPos(r,map,fmt);
    // щит-бабл
    const bubble=new THREE.Mesh(new THREE.SphereGeometry(1.15,18,12), new THREE.MeshBasicMaterial({color:0x66d9ff,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));
    bubble.position.y=0.95; group.add(bubble);
    // флаг на спине
    const carryFlag=this.makeFlagMesh(1); carryFlag.group.scale.setScalar(0.55); carryFlag.group.visible=false; carryFlag.group.position.set(0,1.15,-0.3); group.add(carryFlag.group);
    const nameSp=this.makeNameSprite(r.name, r.team===0? '#7fe9ff': r.team===1? '#ff9ecb':'#ffffff');
    nameSp.position.y=2.25; group.add(nameSp);
    const e={
      id:'e'+Math.random().toString(36).slice(2,8), name:r.name, char:ch, charId:r.charId, team:r.team,
      isBot:!!r.bot, isLocal:!!r.local, isRemote:!!r.remote, passive:!!r.passive, difficulty:r.difficulty??1, pid:r.pid||null,
      group, modelRoot:obj, mixer, actions, curAnim:null, bubble, carryFlag:carryFlag.group, nameSp,
      pos:V3(sp.x,sp.groundY,sp.z), vel:V3(), yaw:sp.yaw, pitch:0, grounded:true,
      hp:ch.hp, maxHp:ch.hp, shield:0, alive:true, respawnT:0,
      ammo:ch.weapon.mag, reloading:false, reloadEnd:0, lastShot:-9, energy:35, exWasFull:false,
      cdAbility:0, cdGadget:0, dashCharges: ch.ability.kind==='dash2'?2:1,
      flyEnergy:100, odT:0, slowT:0, bootsT:0, shieldT:0, markT:0, invulnT:0, jetpack:!!ch.flight,
      score:0, kills:0, deaths:0, dmgDone:0, hits:0, shots:0,
      bot:{path:[],pathI:0,repathT:0,target:null,thinkT:rand(0.2),strafe:1,strafeT:0,jumpT:0,fireHold:0,wp:null},
      spawnYaw:sp.yaw, spawnIdx:0, remotePos:null, remoteYaw:0, remotePitch:0, lastPosSync:V3()
    };
    group.position.copy(e.pos);
    if(e.isLocal) obj.visible=false;
    return e;
  }
  spawnPos(r,map,fmt){
    const list= fmt&&fmt.ffa? map.spawns.ffa : map.spawns[r.team]||map.spawns[0];
    const idx=(r.slot??Math.floor(rand(list.length)))%list.length;
    const [x,z,yaw]=list[idx];
    return {x:x+rand(-1.5,1.5), z:z+rand(-1.5,1.5), yaw:(yaw||0)+rand(-0.3,0.3), groundY:this.groundHeightAt(x,z,1e9), idx};
  }
  respawn(e){
    const map=this.map, fmt=formatById(this.cfg.format);
    const sp=this.spawnPos({team:e.team,slot:e.spawnIdx++},map,fmt);
    e.pos.set(sp.x,sp.groundY+0.05,sp.z); e.vel.set(0,0,0); e.yaw=sp.yaw; e.pitch=0;
    e.hp=e.maxHp; e.shield=0; e.alive=true; e.ammo=e.char.weapon.mag; e.reloading=false;
    e.energy=Math.max(e.energy,25); e.odT=0; e.slowT=0; e.flyEnergy=100; e.invulnT=1.2;
    if(e.carryFlagT!==undefined){ this.dropFlag(e,true); }
    if(e.isLocal){ e.group.visible=true; if(e.modelRoot) e.modelRoot.visible=false; }
    else if(e.modelRoot) e.modelRoot.visible=true;
    e.group.visible=true; e.group.rotation.set(0,e.yaw,0);
    e.bot.path=[]; e.bot.repathT=0;
  }
  makeNameSprite(name,color){
    const c=document.createElement('canvas'); c.width=256; c.height=56; const g=c.getContext('2d');
    g.font='700 30px Arial'; g.textAlign='center'; g.textBaseline='middle';
    g.shadowColor='rgba(0,0,0,.8)'; g.shadowBlur=6; g.fillStyle=color; g.fillText(name,128,28);
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));
    s.scale.set(2.1,0.46,1); return s;
  }
  makeFlagMesh(team){
    const col= team===0?0x37b6ff: team===1?0xff5f9e:0xffd76e;
    const g=new THREE.Group();
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,3.4,10),new THREE.MeshLambertMaterial({color:0xeaf4ff}));
    pole.position.y=1.7; pole.castShadow=true; g.add(pole);
    const fl=new THREE.Mesh(new THREE.PlaneGeometry(1.5,0.85),new THREE.MeshBasicMaterial({color:col,side:THREE.DoubleSide}));
    fl.position.set(0.78,2.85,0); fl.name='__flagcloth'; g.add(fl);
    const glow=letterSprite(team===1?'B':'A',hexCss(col)); glow.scale.set(1.6,1.6,1); glow.position.y=3.9; g.add(glow);
    const base=new THREE.Mesh(new THREE.CylinderGeometry(1,1.2,0.25,20),new THREE.MeshLambertMaterial({color:col,emissive:col}));
    base.position.y=0.12; g.add(base);
    return {group:g,cloth:fl};
  }
  endMatch(winnerText){
    if(this.over) return; this.over=true; this.mode='over'; this.endTimer=0;
    sfx.bgmPlay(false); sfx.flag();
    document.exitPointerLock?.();
    this.onMatchEnd(winnerText, this.entities.filter(x=>x.team!==99).map(e=>({name:e.name,char:e.char.name+' '+e.char.style,team:e.team,kills:e.kills,deaths:e.deaths,score:e.score,local:e.isLocal})));
  }
  // ---------- физика ----------
  stepEntity(e,dt,inp){
    if(!e.alive) return;
    const ch=e.char;
    const sin=Math.sin(e.yaw), cos=Math.cos(e.yaw);
    // wishdir: inp.mz вперёд(+), inp.mx вправо(+)
    let wx = (-sin*inp.mz + cos*inp.mx), wz = (-cos*inp.mz - sin*inp.mx);
    const wl=Math.hypot(wx,wz); if(wl>0.001){ wx/=wl; wz/=wl; }
    const slowMul= e.slowT>0?0.55:1, odMul=e.odT>0?1.12:1;
    const speed=7.4*ch.speed*slowMul*odMul*(e.bootsT>0?1.28:1)*(inp.sprint?1.16:1);
    const accel=(e.grounded?13:3.4)*dt;
    const acc=(vx,vz,ax,az)=>{ const proj=vx*ax+vz*az; const add=Math.min(accel*speed, Math.max(0,speed-proj)); return [vx+ax*add, vz+az*add]; };
    [e.vel.x,e.vel.z]=acc(e.vel.x,e.vel.z,wx,wz);
    if(e.grounded){
      if(wl<0.01){ const f=Math.max(0,1-11*dt); e.vel.x*=f; e.vel.z*=f; e.vel.y=0; }
      if(inp.jump){ e.vel.y=8.8*ch.jump*(e.bootsT>0?1.3:1); e.grounded=false; if(e.isLocal) sfx.jump();
        e.spawnJumpFx?.(); }
    }
    const flying = e.jetpack && inp.fly && e.flyEnergy>0 && !e.grounded;
    if(flying){
      e.flyEnergy=Math.max(0,e.flyEnergy-34*dt);
      e.vel.y=lerp(e.vel.y, inp.mz>0.1? 7.5 : 5.5, Math.min(1,10*dt));
      if(this.time%0.05<0.016 && e.isBot) this.spawnPuff(e.pos.clone());
    } else {
      e.vel.y-=24*dt; if(e.vel.y<-38) e.vel.y=-38;
      e.flyEnergy=Math.min(100,e.flyEnergy+(e.grounded?65:13)*dt);
    }
    e.flying=flying;
    const prevY=e.pos.y, prevX=e.pos.x, prevZ=e.pos.z;
    e.pos.x+=e.vel.x*dt; e.pos.z+=e.vel.z*dt; e.pos.y+=e.vel.y*dt;
    // горизонтальные столкновения со стенами (высокие коробки)
    for(const b of this.colliders){
      const top=b.y1, bot=b.y0;
      if(e.pos.y>=top-0.55) continue;              // можно запрыгнуть/шагнуть
      if(e.pos.y+1.65<=bot) continue;              // под платформой
      const dx=e.pos.x-b.x, dz=e.pos.z-b.z, hw=b.w/2+0.42, hd=b.d/2+0.42;
      if(Math.abs(dx)<hw && Math.abs(dz)<hd){
        const px=hw-Math.abs(dx), pz=hd-Math.abs(dz);
        if(px<pz){ e.pos.x=b.x+(dx>0?hw:-hw); e.vel.x*= pz<0.6?0:0.0; if(Math.abs(e.vel.x)<0.01) e.vel.x=0; }
        else { e.pos.z=b.z+(dz>0?hd:-hd); if(Math.abs(e.vel.z)<0.01) e.vel.z=0; }
      }
    }
    // вертикаль / земля
    const gh=this.groundHeightAt(e.pos.x,e.pos.z,prevY+0.65);
    if(e.pos.y<=gh){ 
      if(!e.grounded && e.vel.y<-14 && e.isLocal) this.landFx(e);
      e.pos.y=gh; e.vel.y=0; e.grounded=true;
    } else if(e.pos.y>gh+0.02) e.grounded=false;
    // потолок платформ
    for(const b of this.colliders){ if(b.y0>0.4 && Math.abs(e.pos.x-b.x)<=b.w/2 && Math.abs(e.pos.z-b.z)<=b.d/2){
      if(prevY< b.y0 && e.pos.y>=b.y0 && e.vel.y>0){ e.pos.y=b.y0-0.01; e.vel.y=0; } } }
    // границы
    const hl=this.map.size/2-1.2; e.pos.x=clamp(e.pos.x,-hl,hl); e.pos.z=clamp(e.pos.z,-hl,hl);
    // пады
    for(const p of this.pads){
      const d=Math.hypot(e.pos.x-p.x,e.pos.z-p.z);
      if(d<1.7 && Math.abs(e.pos.y-p.y)<1.4 && e.vel.y<=1){ e.vel.y=17.5; e.grounded=false;
        e.vel.x+= -Math.sin(e.yaw)*4; e.vel.z+= -Math.cos(e.yaw)*4;
        if(e.isLocal) sfx.dash(); }
    }
    // таймеры
    e.slowT=Math.max(0,e.slowT-dt); e.odT=Math.max(0,e.odT-dt); e.bootsT=Math.max(0,e.bootsT-dt);
    e.invulnT=Math.max(0,e.invulnT-dt); e.markT=Math.max(0,e.markT-dt);
    if(e.shieldT>0){ e.shieldT-=dt; if(e.shieldT<=0) e.shield=0; }
    e.energy=clamp(e.energy+2.4*dt,0,100);
    if(e.isLocal && e.energy>=100 && !e.exWasFull){ e.exWasFull=true; sfx.exReady(); }
    if(e.energy<100) e.exWasFull=false;
    if(e.reloading && this.time>=e.reloadEnd){ e.reloading=false; e.ammo=e.char.weapon.mag; if(e.isLocal) sfx.reload(); }
  }
  landFx(e){ this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.1),0x9fe8ff,2.2,0.35); }
  // ---------- боевые действия ----------
  eyePos(e,out){ return out.set(e.pos.x, e.pos.y+1.52, e.pos.z); }
  aimDir(e,out){ const cp=Math.cos(e.pitch); return out.set(-Math.sin(e.yaw)*cp, Math.sin(e.pitch), -Math.cos(e.yaw)*cp).normalize(); }
  rayWall(o,d,maxT){
    let best=maxT;
    for(const b of this.colliders){
      // slab test
      let tmin=0,tmax=best, ok=true;
      const axes=[[o.x,b.x-b.w/2,b.x+b.w/2,d.x],[o.y,b.y0,b.y1,d.y],[o.z,b.z-b.d/2,b.z+b.d/2,d.z]];
      for(const [oo,lo,hi,dd] of axes){
        if(Math.abs(dd)<1e-8){ if(oo<lo||oo>hi){ ok=false; break; } }
        else { let t1=(lo-oo)/dd, t2=(hi-oo)/dd; if(t1>t2)[t1,t2]=[t2,t1];
          tmin=Math.max(tmin,t1); tmax=Math.min(tmax,t2); if(tmin>tmax){ ok=false; break; } }
      }
      if(ok && tmin<best) best=tmin;
    }
    if(o.y+d.y*best<0) { const t=(0-o.y)/d.y; if(t>0&&t<best) best=t; }
    return best;
  }
  rayHitEnemy(o,d,range,e){
    // сегмент тела [feet+0.15 .. feet+1.68]
    const a=this._tmp.set(e.pos.x,e.pos.y+(e.hitY0??0.15),e.pos.z), b=this.eyePos(e,this._tmp2); b.y=e.pos.y+(e.hitH1??1.68);
    // расстояние от луча до сегмента: сэмплируем ближайшую точку тела по параметру
    const ab=this._tmp3.copy(b).sub(a);
    const ao=this._tmp.clone().copy(o).multiplyScalar(-1).add(a); // a-o
    const dDotAb=d.dot(ab), abLen2=ab.lengthSq()||1e-6;
    // простая итерация: перебираем t тела 0..1 грубо, затем уточняем
    let bestT=1e9,bestD=1e9,bestY=0;
    for(let i=0;i<=8;i++){ const tt=i/8;
      const px=a.x+ab.x*tt, py=a.y+ab.y*tt, pz=a.z+ab.z*tt;
      const vx=px-o.x, vy=py-o.y, vz=pz-o.z;
      const t=vx*d.x+vy*d.y+vz*d.z; if(t<0||t>range) continue;
      const cx=o.x+d.x*t, cy=o.y+d.y*t, cz=o.z+d.z*t;
      const dist=Math.hypot(px-cx,py-cy,pz-cz);
      if(dist<bestD){ bestD=dist; bestT=t; bestY=py; }
    }
    void ao; void dDotAb; void abLen2;
    if(bestD<(e.hitR??0.62)) return {t:bestT, head: bestY>e.pos.y+(e.hitHeadY??1.42), dist:bestD};
    return null;
  }
  canTarget(shooter,victim){
    if(!victim.alive || shooter===victim) return false;
    const ffa = formatById(this.cfg.format).ffa || this.cfg.mode==='ffa';
    return ffa? true : shooter.team!==victim.team;
  }
  tryFire(e){
    if(!e.alive||e.reloading||this.over) return;
    const w=e.char.weapon, now=this.time;
    const rofMul=e.odT>0?1.55:1;
    if(now-e.lastShot < 1/(w.rof*rofMul)) return;
    if(e.ammo<=0){ this.startReload(e); return; }
    e.lastShot=now; e.ammo--; e.shots++;
    const o=this.eyePos(e,V3()); const d=this.aimDir(e,V3());
    const right=V3(Math.cos(e.yaw),0,-Math.sin(e.yaw));
    const muzzle=o.clone().addScaledVector(right,0.22).addScaledVector(d,0.55); muzzle.y-=0.12;
    if(e.isLocal){ sfx.shot(w.type); this.vmKick(w); }
    else if(this.local && e.pos.distanceTo(this.local.pos)<28) sfx.shot(w.type);
    // онлайн: виртуальные выстрелы шлём событием
    if(e.isLocal && this.net?.room) this.net.sendEvent({k:'shotfx',from:e.id,type:w.type,o:muzzle.toArray(),yaw:e.yaw,pitch:e.pitch});
    const dmgMul=e.odT>0?2:1;
    if(w.type==='hit'||w.type==='beam'){
      const pellets=w.pellets||1;
      for(let p=0;p<pellets;p++){
        const dd=d.clone();
        if(w.spread){ dd.x+=rand(-w.spread,w.spread); dd.y+=rand(-w.spread,w.spread)*0.7; dd.z+=rand(-w.spread,w.spread); dd.normalize(); }
        const wallT=this.rayWall(o,dd,w.range);
        let hitT=wallT, hitE=null, head=false;
        for(const en of this.entities){ if(!this.canTarget(e,en)) continue;
          const h=this.rayHitEnemy(o,dd,w.range,en);
          if(h && h.t<hitT){ hitT=h.t; hitE=en; head=h.head; } }
        const end=o.clone().addScaledVector(dd,hitT);
        if(w.type==='beam') this.spawnBeamFx(muzzle,end,Math.max(0.12,(w.aoe||0.7)*0.4),e.char.accent,0.16);
        else this.spawnTracer(muzzle,end,e.char.accent);
        if(hitE){
          let dmg=w.dmg*dmgMul*(head?2:1);
          this.applyDamage(hitE,dmg,e,head);
          e.hits++; e.energy=clamp(e.energy+dmg*0.28,0,100);
          if(w.type==='beam'&&(w.aoe||0)>0.8){ // широкий луч бьёт и соседей
            for(const en of this.entities){ if(en===hitE||!this.canTarget(e,en)) continue;
              const h=this.rayHitEnemy(o,dd,w.range,en);
              if(h&&Math.abs(h.t-hitT)<1.2) this.applyDamage(en,w.dmg*0.6*dmgMul,e,false); }
          }
        } else if(wallT<w.range) this.spawnImpact(end,e.char.accent);
      }
      if(w.type==='beam') this.flash(muzzle,0xff66aa,14);
    } else {
      // снаряд
      const dir=d.clone(); if(w.spread){ dir.x+=rand(-w.spread||0,w.spread||0); dir.normalize(); }
      this.spawnProjectile(e,muzzle,dir.clone().multiplyScalar(w.projSpeed||46),w);
    }
    if(e.ammo<=0) this.startReload(e);
  }
  startReload(e){ if(e.reloading||!e.alive) return; e.reloading=true; e.reloadEnd=this.time+e.char.weapon.reload; if(e.isLocal) sfx.reload(); }
  spawnProjectile(owner,pos,vel,w,homing){
    const col=new THREE.Color(w.type==='expl'||owner.char.id.startsWith('momoi')||owner.char.id.startsWith('yuzu')?0xffa03c:owner.char.accent);
    const m=new THREE.Mesh(new THREE.SphereGeometry(w.type==='expl'?0.22:0.14,12,10),new THREE.MeshBasicMaterial({color:col}));
    m.position.copy(pos); this.scene.add(m);
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:col,transparent:true,opacity:0.7,blending:THREE.AdditiveBlending,depthWrite:false}));
    glow.scale.set(1.3,1.3,1); m.add(glow);
    this.projectiles.push({mesh:m,vel:vel.clone(),owner,dmg:w.dmg*(owner.odT>0?2:1),aoe:w.aoe||0,type:w.type==='expl'?'expl':'proj',grav:w.gravityProj?14:0,life:5,homing:homing||null,trailT:0});
    if(owner.isLocal && this.net?.room) this.net.sendEvent({k:'proj',from:owner.id,o:pos.toArray(),v:vel.toArray(),type:w.type,aoe:w.aoe||0,dmg:w.dmg});
  }
  applyDamage(victim,amount,attacker,head){
    if(!victim.alive||victim.invulnT>0||this.over) return;
    // сетевой путь: урон по чужому игроку применяет его клиент; по боту — хост
    if(this.net?.room && this.cfg?.online){
      if(victim.isRemote && attacker?.isLocal){ this.net.sendEvent({k:'dmg',target:victim.id,amt:Math.round(amount),by:attacker.id}); return; }
      if(victim.isBot && attacker?.isLocal && !this.cfg.isHost){ this.net.sendEvent({k:'dmg',target:victim.id,amt:Math.round(amount),by:attacker.id}); return; }
    }
    let dmg=amount;
    if(victim.isBoss&&attacker&&attacker!==victim){
      if(victim.bossDef.id==='malkuth'){
        if(this.entities.some(x=>x.isMinionOf===victim.id&&x.alive)) dmg*=0.5;
        if(this.time<(victim.bossState.groggyEnd||0)) dmg*=1.7;
      }
      if(victim.bossKind==='ein'||victim.bossKind==='ohr'){
        if(this.bosses.find(b=>b.bossKind==='sof'&&b.alive)) dmg*=0.75;
      }
    }
    if(attacker && attacker!==victim){ attacker.dmgDone+=dmg; if(attacker.isLocal&&victim.isBoss) this.bossScore=(this.bossScore||0)+Math.round(Math.min(dmg,Math.max(0,victim.hp))*2); }
    if(victim.shield>0){ const absorbed=Math.min(victim.shield,dmg); victim.shield-=absorbed; dmg-=absorbed; }
    victim.hp-=dmg;
    if(attacker){ attacker.energy=clamp(attacker.energy+(amount*0.12),0,100); }
    if(attacker?.isLocal){ this.showHitmarker(head); sfx.hit(); if(head) sfx.headshot(); }
    if(victim.isLocal){ sfx.hurt(); this.hurtFlash=Math.min(1,(this.hurtFlash||0)+0.45); }
    // вспышка модели
    if(victim.modelRoot) victim.modelRoot.traverse(o=>{ if(o.isMesh&&o.material&&o.material.emissive){ o.userData._e=o.material.emissive.getHex(); o.material.emissive.setHex(0x661111); setTimeout(()=>o.material&&o.material.emissive&&o.material.emissive.setHex(o.userData._e||0),60); } });
    if(victim.hp<=0) this.kill(victim,attacker,head);
  }
  kill(victim,attacker,head){
    victim.alive=false; victim.hp=0;
    if(victim.isBoss){
      victim.deaths=1;
      if(attacker){ attacker.kills++; attacker.energy=clamp(attacker.energy+16,0,100);
        if(attacker.isLocal) sfx.kill();
        this.onKillFeed({killer:attacker.name,victim:'☠ '+victim.name,head:!!head,killerTeam:attacker.team,victimTeam:99,localKill:attacker.isLocal});
        if(attacker.isLocal) this.bossScore=(this.bossScore||0)+(victim.bossDef.score||10000); }
      if(attacker&&this.net?.room) this.net.sendEvent({k:'kill',by:attacker.id,victim:victim.id,head:!!head});
      this.onBossDown(victim);
      return;
    }
    victim.deaths++;
    if(victim.isLocal&&(this.cfg.mode==='boss'||this.cfg.mode==='bossrush')) this.bossDeaths=(this.bossDeaths||0)+1;
    victim.respawnT= this.cfg.mode==='train'?1.2:2.6;
    const killerName=attacker?attacker.name:'???';
    if(attacker){ attacker.kills++; attacker.energy=clamp(attacker.energy+16,0,100);
      if(attacker.isLocal) sfx.kill();
      this.onKillFeed({killer:killerName,victim:victim.name,head:!!head,killerTeam:attacker.team,victimTeam:victim.team,localKill:attacker.isLocal});
    }
    // флаг выпадает
    if(victim.carryFlagT!==undefined&&victim.carryFlagT>=0) this.dropFlag(victim,false);
    victim.group.rotation.x=-Math.PI/2*0.9; victim.group.position.y=victim.pos.y+0.25;
    if(victim.isLocal){ this.onHudText('Вы выбыли! Возрождение…','respawn'); }
    if(attacker&&this.net?.room) this.net.sendEvent({k:'kill',by:attacker.id,victim:victim.id,head:!!head});
    // скоринг
    const mode=this.cfg.mode;
    if(attacker){
      if(mode==='ffa'){ attacker.score+=100; }
      else if(mode==='tdm'){ this.scores[attacker.team]=(this.scores[attacker.team]||0)+1; attacker.score+=100; }
    }
    this.checkWin();
  }
  checkWin(){
    if(this.over) return;
    const mode=this.cfg.mode, lim=this.scoreLimit;
    if(mode==='ffa'){ const lead=[...this.entities].sort((a,b)=>b.score-a.score)[0];
      if(lead&&lead.score>=lim*100) this.endMatch(`Победитель: ${lead.name} (${lead.char.name})`); }
    else if(mode==='tdm'){ for(const t of [0,1]) if((this.scores[t]||0)>=lim) this.endMatch(t===0?'Победа Синей команды!':'Победа Розовой команды!'); }
    else if(mode==='ctf'){ for(const t of [0,1]) if((this.scores[t]||0)>=lim) this.endMatch(t===0?'Синие захватили 3 флага! Победа!':'Розовые захватили 3 флага! Победа!'); }
    else if(mode==='dom'){ for(const t of [0,1]) if((this.scores[t]||0)>=lim) this.endMatch(t===0?'Синие доминируют! Победа!':'Розовые доминируют! Победа!'); }
    else if(mode==='king'){ for(const t of [0,1]) if((this.scores[t]||0)>=lim) this.endMatch(t===0?'Корона у Синих! Победа!':'Корона у Розовых! Победа!'); }
  }
  // ---------- способности ----------
  useAbility(e){
    if(!e||!e.alive||e.cdAbility>0) return;
    const ab=e.char.ability; e.cdAbility=ab.cd||5;
    const f=V3(-Math.sin(e.yaw),0,-Math.cos(e.yaw));
    const doDash=(pow=17)=>{ e.vel.x+=f.x*pow; e.vel.z+=f.z*pow; e.vel.y=Math.max(e.vel.y,3.2); e.grounded=false;
      if(e.isLocal) sfx.dash(); this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.9),e.char.accent,2.6,0.3); };
    switch(ab.kind){
      case 'dash': doDash(ab.name.includes('двигатели')?19:16); break;
      case 'dash2': doDash(13); e.dashCharges=1; setTimeout(()=>{ if(e.alive) e.dashCharges=1; },2600); break;
      case 'shield': e.shield=Math.min(80,e.shield+60); e.shieldT=4; break;
      case 'shieldBig': e.shield=Math.min(160,e.shield+140); e.shieldT=5; break;
      case 'heal': { e.hp=Math.min(e.maxHp,e.hp+70);
        const ally=this.entities.filter(x=>x.alive&&x.team===e.team&&x!==e).sort((a,b)=>a.pos.distanceTo(e.pos)-b.pos.distanceTo(e.pos))[0];
        if(ally) ally.hp=Math.min(ally.maxHp,ally.hp+70);
        this.spawnParticles(e.pos.clone().setY(e.pos.y+1),0x51ff7e,18,3,0.7); if(e.isLocal) sfx.pickup(); break; }
      case 'turret': this.spawnTurret(e,false); break;
      case 'ping': for(const en of this.entities) if(this.canTarget(e,en)) en.markT=6;
        if(e.isLocal) sfx.exReady(); this.onHudText(e.isLocal?'Враги отмечены!':'',e.isLocal?'ping':''); break;
      case 'blink': { const dest=e.pos.clone().addScaledVector(f,11); dest.y=this.groundHeightAt(dest.x,dest.z,e.pos.y+1);
        if(!this.blockedAt(dest.x,dest.z,dest.y+0.4)){ e.pos.copy(dest); } else { e.pos.addScaledVector(f,4); }
        this.spawnParticles(e.pos.clone().setY(e.pos.y+1),0xb8c4ff,22,4,0.5); if(e.isLocal) sfx.dash(); break; }
      case 'jump': e.vel.y=14.5* e.char.jump; e.grounded=false; if(e.isLocal){ sfx.dash(); } break;
      case 'slowNova': for(const en of this.entities) if(this.canTarget(e,en)&&en.pos.distanceTo(e.pos)<10) en.slowT=3;
        this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.4),0x9fe8ff,8,0.5); break;
      default: doDash(15);
    }
    if(e.isLocal && this.net?.room) this.net.sendEvent({k:'ability',from:e.id,kind:ab.kind});
  }
  useGadget(e){ // E — граната (взрывной отброс!)
    if(!e||!e.alive||e.cdGadget>0) return; e.cdGadget=4;
    const o=this.eyePos(e,V3()), d=this.aimDir(e,V3());
    const w={type:'expl',dmg:55,aoe:3.1,projSpeed:34,gravityProj:true};
    this.spawnProjectile(e,o.addScaledVector(d,0.6),d.multiplyScalar(34).add(V3(0,4,0)),w);
    if(e.isLocal) sfx.shot('expl');
  }
  useEX(e){
    if(!e||!e.alive||e.energy<100) return;
    const ex=e.char.ex, kind=ex.kind; e.energy=0;
    if(e.isLocal){ sfx.exReady(); this.onHudText('EX '+ex.name+'!','ex'); }
    const o=this.eyePos(e,V3()), d=this.aimDir(e,V3());
    const aimPoint=()=>{ const t=this.rayWall(o,d,130); return o.clone().addScaledVector(d,t); };
    switch(kind){
      case 'megaBeam': case 'megaBeamBig': {
        e.exBeam={until:this.time+(kind==='megaBeamBig'?3:2.2), dmg: kind==='megaBeamBig'?190:260, next:0};
        if(e.isLocal) sfx.shot('beam'); break; }
      case 'railStrike': { const p=aimPoint(); this.strikeFromSky(p,0xbfd9ff,150,4.5,e); break; }
      case 'spearRain': case 'grenadeRain': { const p=aimPoint(); p.y=Math.max(0,this.groundHeightAt(p.x,p.z,1e9));
        e.rain={pos:p,until:this.time+1.5,next:0,col: kind==='spearRain'?0xfff2a8:0xffa03c,dmg:110,aoe:3.4}; break; }
      case 'emp': for(const en of this.entities) if(this.canTarget(e,en)&&en.pos.distanceTo(e.pos)<26){ en.shield=0; en.slowT=4; this.applyDamage(en,18,e,false); }
        this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.5),0x9fe8ff,20,0.6); sfx.boom(false); break;
      case 'massHeal': for(const en of this.entities) if(en.alive&&en.team===e.team){ en.hp=Math.min(en.maxHp,en.hp+95); this.spawnParticles(en.pos.clone().setY(en.pos.y+1),0x51ff7e,14,3,0.6); } break;
      case 'healNova': this.useAbilityHealNova(e); break;
      case 'overdrive': e.odT=8; break;
      case 'volley': { const targets=this.entities.filter(x=>this.canTarget(e,x)).sort((a,b)=>a.pos.distanceTo(e.pos)-b.pos.distanceTo(e.pos));
        const tw={type:'expl',dmg:46,aoe:2.8,projSpeed:52};
        for(let i=0;i<5;i++){ const tgt=targets[i%Math.max(1,targets.length)];
          const from=o.clone(); from.y+=0.4;
          const dir=tgt? tgt.pos.clone().setY(tgt.pos.y+1).sub(from).normalize() : d.clone();
          dir.x+=rand(-0.2,0.2); dir.normalize();
          this.spawnProjectile(e,from,dir.multiplyScalar(52).add(V3(0,6,0)),tw,tgt||null); }
        break; }
      case 'drone': this.spawnTurret(e,true); break;
      case 'nova': this.explode(e.pos.clone().setY(e.pos.y+1),e,70,5.5,true); break;
      default: this.explode(aimPoint(),e,90,4,false);
    }
    if(e.isLocal && this.net?.room) this.net.sendEvent({k:'ex',from:e.id,kind});
  }
  useAbilityHealNova(e){
    for(const en of this.entities) if(en.alive&&en.team===e.team&&en.pos.distanceTo(e.pos)<11){ en.hp=Math.min(en.maxHp,en.hp+120); en.shield=Math.min(60,en.shield+40); en.shieldT=3; }
    this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.5),0xffb3d9,9,0.6);
  }
  strikeFromSky(p,col,dmg,aoe,owner){
    const from=p.clone().setY(p.y+46);
    this.spawnBeamFx(p.clone().setY(p.y+0.2),from,aoe*0.55,col,0.5,true);
    this.flash(p,0xbfd9ff,30); sfx.boom(true);
    setTimeout(()=>{},0);
    this.explodeAt(p,owner,dmg,aoe,col);
  }
  spawnTurret(owner,flying){
    const g=new THREE.Group();
    const col=new THREE.Color(owner.char.accent);
    const base=new THREE.Mesh(new THREE.CylinderGeometry(0.34,0.46,0.7,14),new THREE.MeshLambertMaterial({color:col,emissive:col.clone().multiplyScalar(0.3)}));
    base.position.y=flying?2.3:0.35; base.castShadow=true; g.add(base);
    const head=new THREE.Mesh(new THREE.BoxGeometry(0.4,0.3,0.55),new THREE.MeshLambertMaterial({color:0x22334d}));
    head.position.y=base.position.y+0.45; g.add(head);
    const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.55,10),new THREE.MeshLambertMaterial({color:0x88aacc}));
    barrel.rotation.x=Math.PI/2; barrel.position.set(0,head.position.y,0.45); g.add(barrel);
    g.position.copy(owner.pos); g.rotation.y=owner.yaw; this.scene.add(g);
    this.turrets.push({group:g,head,owner,until:this.time+(flying?20:18),nextShot:0,flying,baseY:g.position.y});
    if(owner.isLocal) sfx.pickup();
  }
  // ---------- взрывы и снаряды ----------
  explode(pos,owner,dmg,aoe,noSelf){
    this.explodeAt(pos,owner,dmg,aoe,owner?owner.char.accent:'#ffa03c',noSelf);
  }
  explodeAt(pos,owner,dmg,aoe,col,noSelf){
    sfx.boom(aoe>3.4);
    this.spawnParticles(pos,col,34,11,0.75);
    this.spawnParticles(pos,0xffd76e,18,7,0.5);
    this.spawnRingFx(pos.clone().setY(Math.max(0.1,pos.y)),col,aoe*1.5,0.45);
    this.flash(pos,0xffaa44,44);
    // бочки цепляются
    for(const b of this.barrels){ if(b.alive&&Math.hypot(b.x-pos.x,b.z-pos.z)<aoe+1&&Math.abs(b.y-pos.y)<5){ b.alive=false; b.mesh.visible=false;
      setTimeout(()=>this.explodeAt(V3(b.x,b.y+0.6,b.z),owner,85,4.4,0xffa03c),120); } }
    for(const en of this.entities){
      if(!en.alive) continue;
      if(en.isBoss){ if(en!==owner){ const cy=clamp(pos.y,en.pos.y,en.pos.y+(en.hitH1||1.8));
        const dd=Math.hypot(pos.x-en.pos.x,pos.y-cy,pos.z-en.pos.z); const RR=aoe+(en.hitR||0.7);
        if(dd<RR){ const fall=clamp(1-dd/RR,0.3,1); this.applyDamage(en,dmg*fall,owner,false); } }
        continue; }
      const c=en.pos.clone().setY(en.pos.y+1); const dist=c.distanceTo(pos);
      const R=aoe+1.1; if(dist>R) continue;
      const fall=1-dist/R;
      const dir=c.sub(pos).normalize();
      // отброс — главный приём мобильности!
      const imp=(6+15*fall)*(en===owner?1.25:1);
      en.vel.x+=dir.x*imp; en.vel.z+=dir.z*imp; en.vel.y+=dir.y*imp*0.7+5*fall; en.grounded=false;
      const isEnemy=this.canTarget(owner,en);
      const isSelf=en===owner;
      if(isSelf&&noSelf) continue;
      if(isEnemy||en.isBot||true){
        let d0=dmg*fall*(isSelf?0.45:1)*(headSafe(fall));
        if(!isEnemy&&!isSelf) d0*=0.35; // дружественный огонь режет, но отброс был
        if(d0>1) this.applyDamage(en,d0,owner,false);
      }
    }
    function headSafe(f){ return 0.45+0.55*f; }
  }
  updateProjectiles(dt){
    for(let i=this.projectiles.length-1;i>=0;i--){
      const p=this.projectiles[i];
      if(p.homing&&p.homing.alive){ const tp=p.homing.pos.clone().setY(p.homing.pos.y+1);
        const cur=p.vel.clone().normalize(), want=tp.sub(p.mesh.position).normalize();
        p.vel.copy(cur.lerp(want,Math.min(1,4*dt)).multiplyScalar(p.vel.length())); }
      p.vel.y-=p.grav*dt;
      const prev=p.mesh.position.clone();
      p.mesh.position.addScaledVector(p.vel,dt);
      p.life-=dt; p.trailT-=dt;
      if(p.trailT<=0){ p.trailT=0.03; this.spawnParticles(p.mesh.position,p.type==='expl'?0xffa03c:0x9fe8ff,2,1.2,0.3); }
      let boom=false;
      const mp=p.mesh.position;
      if(mp.y<this.groundHeightAt(mp.x,mp.z,prev.y+1)+0.12) boom=true;
      if(!boom) for(const b of this.colliders){ if(Math.abs(mp.x-b.x)<=b.w/2&&Math.abs(mp.z-b.z)<=b.d/2&&mp.y>=b.y0&&mp.y<=b.y1){ boom=true; break; } }
      if(!boom) for(const en of this.entities){ if(!en.alive||en===p.owner) continue;
        if(Math.hypot(mp.x-en.pos.x,mp.z-en.pos.z)<(en.hitR??0.75)&&mp.y>en.pos.y-0.2&&mp.y<en.pos.y+(en.hitH1??1.85)){ boom=true; break; } }
      if(boom||p.life<=0){
        if(p.type==='expl') this.explodeAt(mp.clone(),p.owner,p.dmg,p.aoe,p.owner?p.owner.char.accent:'#ffa03c');
        else { this.spawnImpact(mp,0x9fe8ff);
          for(const en of this.entities){ if(en.alive&&en!==p.owner&&this.canTarget(p.owner,en)){
          const dy=clamp(mp.y-en.pos.y,-0.3,(en.hitH1??1.8)+0.3);
          const cy=en.pos.y+dy; const dd=Math.hypot(mp.x-en.pos.x,mp.y-cy,mp.z-en.pos.z);
          if(dd<(en.hitR??0.75)+0.45) this.applyDamage(en,p.dmg,p.owner,false); } } }
        this.scene.remove(p.mesh); this.projectiles.splice(i,1);
      }
    }
  }
  updateTurrets(dt){
    for(let i=this.turrets.length-1;i>=0;i--){
      const t=this.turrets[i];
      if(this.time>t.until){ this.scene.remove(t.group); this.turrets.splice(i,1); continue; }
      if(t.flying) t.group.position.y=t.baseY+Math.sin(this.time*3)*0.25;
      t.head.rotation.y+=Math.sin(this.time*0.7)*0.002;
      if(this.time<t.nextShot) continue;
      const o=t.group.position.clone().setY(t.group.position.y+(t.flying?2.7:0.8));
      let best=null,bd=1e9;
      for(const en of this.entities){ if(!this.canTarget(t.owner,en)) continue;
        const d=en.pos.distanceTo(o); if(d<32&&d<bd&&!this.losBlocked(o,en.pos.clone().setY(en.pos.y+1))){ best=en; bd=d; } }
      if(best){ t.nextShot=this.time+0.34;
        const end=best.pos.clone().setY(best.pos.y+1.1);
        if(t.flying){ this.spawnProjectile(t.owner,o,end.clone().sub(o).normalize().multiplyScalar(44),{type:'expl',dmg:26,aoe:2.2,projSpeed:44}); }
        else { this.spawnTracer(o,end,0xffd76e); this.applyDamage(best,9,t.owner,false); }
        t.group.rotation.y=Math.atan2(-(end.x-o.x),-(end.z-o.z));
      }
    }
  }
  // ---------- эффекты ----------
  spawnTracer(a,b,col){
    const dir=b.clone().sub(a); const len=dir.length(); if(len<0.1) return;
    const geo=new THREE.CylinderGeometry(0.016,0.016,len,6);
    const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(col),transparent:true,opacity:0.75,blending:THREE.AdditiveBlending,depthWrite:false});
    const m=new THREE.Mesh(geo,mat); m.position.copy(a).addScaledVector(dir,0.5);
    m.quaternion.setFromUnitVectors(V3(0,1,0),dir.normalize());
    this.scene.add(m); this.effects.push({obj:m,t:0,life:0.07,mat});
  }
  spawnBeamFx(a,b,radius,col,life=0.2,vertical){
    const dir=b.clone().sub(a); const len=dir.length(); if(len<0.1) return;
    const g=new THREE.Group();
    const outer=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,len,12,1,true),
      new THREE.MeshBasicMaterial({color:new THREE.Color(col),transparent:true,opacity:0.35,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    const inner=new THREE.Mesh(new THREE.CylinderGeometry(radius*0.4,radius*0.4,len,10,1,true),
      new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.85,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
    for(const m of [outer,inner]){ m.position.copy(a).addScaledVector(dir,0.5); m.quaternion.setFromUnitVectors(V3(0,1,0),dir.clone().normalize()); g.add(m); }
    this.scene.add(g); this.effects.push({obj:g,t:0,life,mat:outer.material,mat2:inner.material});
    this.spawnParticles(b,col,16,7,0.5);
  }
  spawnParticles(pos,colHex,n,speed,life,size=0.16){
    const geo=new THREE.BufferGeometry();
    const arr=new Float32Array(n*3), vel=[];
    for(let i=0;i<n;i++){ arr[i*3]=pos.x; arr[i*3+1]=pos.y; arr[i*3+2]=pos.z;
      const th=rand(Math.PI*2), ph=Math.acos(rand(-1,1)), sp=speed*rand(0.3,1);
      vel.push(V3(Math.sin(ph)*Math.cos(th)*sp, Math.cos(ph)*sp+speed*0.25, Math.sin(ph)*Math.sin(th)*sp)); }
    geo.setAttribute('position',new THREE.BufferAttribute(arr,3));
    const mat=new THREE.PointsMaterial({color:new THREE.Color(colHex),size,transparent:true,opacity:0.95,blending:THREE.AdditiveBlending,depthWrite:false});
    const pts=new THREE.Points(geo,mat); this.scene.add(pts);
    this.effects.push({obj:pts,t:0,life,vel,mat,points:true});
  }
  spawnPuff(pos){ this.spawnParticles(pos,0xbfe8ff,2,2,0.35,0.22); }
  spawnRingFx(pos,colHex,maxR,life){
    const geo=new THREE.RingGeometry(0.82,1,40);
    const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(colHex),transparent:true,opacity:0.8,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide});
    const m=new THREE.Mesh(geo,mat); m.rotation.x=-Math.PI/2; m.position.copy(pos); this.scene.add(m);
    this.effects.push({obj:m,t:0,life,mat,ring:true,maxR});
  }
  spawnImpact(pos,col){ this.spawnParticles(pos,col,6,4,0.3,0.1); }
  flash(pos,col,intensity){ this.flashLight.position.copy(pos); this.flashLight.color.setHex(col); this.flashLight.intensity=intensity; }
  updateEffects(dt){
    for(let i=this.effects.length-1;i>=0;i--){ const e=this.effects[i]; e.t+=dt; const k=e.t/e.life;
      let dead=k>=1;
      if(e.points&&e.vel){ const attr=e.obj.geometry.getAttribute('position');
        for(let j=0;j<e.vel.length;j++){ const v=e.vel[j]; v.y-=9*dt;
          attr.setXYZ(j,attr.getX(j)+v.x*dt,attr.getY(j)+v.y*dt,attr.getZ(j)+v.z*dt); }
        attr.needsUpdate=true; e.mat.opacity=0.95*(1-k); }
      else if(e.ring){ const s=0.4+ (e.maxR)* (1-Math.pow(1-k,2)); e.obj.scale.set(s,s,s); e.mat.opacity=0.8*(1-k); }
      else if(e.mat2){ e.mat.opacity=0.35*(1-k); e.mat2.opacity=0.85*(1-k); }
      else if(e.mat){ e.mat.opacity=0.75*(1-k); }
      if(dead){ this.scene.remove(e.obj); e.obj.traverse?.(o=>{ o.geometry?.dispose?.(); });
        this.effects.splice(i,1); }
    }
    this.flashLight.intensity*=Math.pow(0.0001,dt*3);
    if(this.vmFlash){ this.vmFlash.material.opacity*=Math.pow(0.001,dt*6); }
  }
  vmKick(w){
    this.recoil=Math.min(1,this.recoil+ (w.type==='beam'||w.type==='sniper'?0.9:0.45));
    if(this.vmFlash){ this.vmFlash.material.opacity=0.95; this.vmFlash.rotation.z=rand(6.28); }
  }
  // ---------- боты ----------
  botThink(e,dt){
    const b=e.bot; b.thinkT-=dt; b.repathT-=dt; b.strafeT-=dt;
    if(b.strafeT<=0){ b.strafeT=rand(0.7,1.8); b.strafe=Math.random()<0.5?-1:1; }
    const eye=this.eyePos(e,V3());
    // выбор цели/точки
    let goal=null, enemy=null;
    const vis=[];
    for(const en of this.entities){ if(!this.canTarget(e,en)||e.passive&&en.isLocal) continue;
      const d=en.pos.distanceTo(e.pos);
      const seen= d<46 && !this.losBlocked(eye,en.pos.clone().setY(en.pos.y+1.2));
      if(seen) vis.push({en,d}); }
    vis.sort((a,b2)=>a.d-b2.d);
    if(vis.length) enemy=vis[0].en;
    const mode=this.cfg.mode;
    if(e.passive){ goal=null; }
    else if(mode==='ctf'&&this.flags){
      const myFlag=this.flags[e.team], foeFlag=this.flags[1-e.team];
      if(e.carryFlagT!==undefined&&e.carryFlagT>=0){ goal=myFlag.home; }
      else if(foeFlag.state==='home'||foeFlag.state==='dropped'){ goal=foeFlag.pos; }
      else { enemy=enemy||vis[0]?.en; goal=enemy?enemy.pos.clone():myFlag.pos; }
    } else if((mode==='dom'||mode==='king')&&this.points){
      let bestP=null,bestS=1e9;
      for(const p of this.points){ if(!p.active) continue;
        const d=Math.hypot(p.x-e.pos.x,p.z-e.pos.z);
        const need= p.owner!==e.team? -30: 30;
        if(d+need<bestS){ bestS=d+need; bestP=p; } }
      goal=bestP? V3(bestP.x,bestP.y,bestP.z):null;
      if(enemy&&enemy.pos.distanceTo(e.pos)>26) goal=enemy.pos.clone();
    } else if(enemy) goal=enemy.pos.clone();
    else { const near=this.entities.filter(x=>this.canTarget(e,x)).sort((a,c)=>a.pos.distanceTo(e.pos)-c.pos.distanceTo(e.pos))[0];
      if(near) goal=near.pos.clone(); }
    if(!goal){ // патруль к случайной точке
      if(!b.wp||e.pos.distanceTo(b.wp)<3) b.wp=V3(rand(-this.map.size/2+6,this.map.size/2-6),0,rand(-this.map.size/2+6,this.map.size/2-6));
      goal=b.wp.clone(); goal.y=this.groundHeightAt(goal.x,goal.z,1e9);
    }
    // путь
    if(b.repathT<=0||!b.path.length){
      b.repathT=rand(1.1,1.9);
      b.path=this.findPath(e.pos.x,e.pos.z,goal.x,goal.z);
      b.pathI= Math.min(1,b.path.length-1);
    }
    let moveTarget=goal;
    if(b.path.length&&b.pathI<b.path.length){
      moveTarget=b.path[b.pathI];
      if(e.pos.distanceTo(moveTarget)<2.2) b.pathI++;
      b.pathI=Math.min(b.pathI,b.path.length-1);
    }
    // направление движения
    let dx=moveTarget.x-e.pos.x, dz=moveTarget.z-e.pos.z;
    const distXZ=Math.hypot(dx,dz)||1; dx/=distXZ; dz/=distXZ;
    if(enemy&&vis.length){
      // стрейф вокруг врага
      const toE=enemy.pos.clone().sub(e.pos); const el=toE.length(); toE.normalize();
      const sid=Math.abs(Math.sin(this.time*1.3+e.id.length))>0.5?1:-1;
      const perp=V3(-toE.z,0,toE.x);
      dx=toE.x*0.55+perp.x*b.strafe*0.75; dz=toE.z*0.55+perp.z*b.strafe*0.75;
      if(el<9){ dx=-toE.x*0.8+perp.x*b.strafe*0.6; dz=-toE.z*0.8+perp.z*b.strafe*0.6; }
      if(sid&&Math.random()<dt*0.4) b.strafe*=-1;
    }
    // yaw/pitch
    const diff=e.difficulty;
    let wantYaw=e.yaw, wantPitch=0;
    if(enemy&&vis.length){
      const aimP=enemy.pos.clone().setY(enemy.pos.y+1.15);
      const lead=enemy.vel.clone().multiplyScalar(aimP.distanceTo(eye)/(e.char.weapon.type==='hit'?900:46)* (e.char.weapon.type==='hit'?0.15:0.8));
      aimP.add(lead);
      const err=[0.055,0.034,0.02][diff]||0.034;
      aimP.x+=rand(-err,err)*aimP.distanceTo(eye)*0.35; aimP.y+=rand(-err,err)*aimP.distanceTo(eye)*0.22;
      wantYaw=Math.atan2(-(aimP.x-e.pos.x),-(aimP.z-e.pos.z));
      wantPitch=Math.atan2(aimP.y-eye.y, Math.hypot(aimP.x-e.pos.x,aimP.z-e.pos.z));
    } else if(distXZ>0.5){ wantYaw=Math.atan2(-dx,-dz); }
    const turnSpeed=[5,8,13][diff]||8;
    let dy=wantYaw-e.yaw; while(dy>Math.PI)dy-=2*Math.PI; while(dy<-Math.PI)dy+=2*Math.PI;
    e.yaw+=clamp(dy,-turnSpeed*dt,turnSpeed*dt);
    e.pitch=lerp(e.pitch,wantPitch,Math.min(1,turnSpeed*dt*0.8));
    // вход движения в локальных координатах
    const sin=Math.sin(e.yaw),cos=Math.cos(e.yaw);
    const fwd=(-sin)*dx+(-cos)*dz, right=(cos)*dx+(-sin)*dz;
    const blocked=!e.grounded?false:(Math.hypot(e.vel.x,e.vel.z)<1.2&&Math.hypot(fwd,right)>0.4);
    let jump=false;
    if(e.grounded){
      const speed2=Math.hypot(e.vel.x,e.vel.z);
      if(blocked&&Math.random()<dt*6) jump=true;
      else if(speed2>5.5&&Math.random()<dt*2.2) jump=true; // банни-хоп бота
      else if(moveTarget.y>e.pos.y+0.7&&distXZ<4) jump=true;
    }
    if(e.jetpack&&enemy&&enemy.pos.y>e.pos.y+4) { /* полёт к цели */ }
    const inp={ mx:clamp(right,-1,1), mz:clamp(fwd,-1,1), jump, sprint:distXZ>8||!!enemy, fly: e.jetpack&&( (enemy&&enemy.pos.y>e.pos.y+3) || (goal.y>e.pos.y+5&&distXZ<14) ) };
    if(e.jetpack&&inp.fly) inp.jump=false;
    // огонь
    let fire=false;
    if(enemy&&vis.length&&!e.passive){
      const react=[0.55,0.38,0.24][diff]||0.38;
      b.fireHold+=dt;
      const d=enemy.pos.distanceTo(e.pos);
      const rangeOk=d< (e.char.weapon.range||60);
      fire= rangeOk && b.fireHold>react && Math.abs(dy)<0.35;
      if(e.char.weapon.type==='expl'&&d<7) fire=false; // не самоубиваться в упор
    } else b.fireHold=0;
    // способности
    if(e.cdAbility<=0){
      if(e.char.ability.kind==='dash'&&enemy&&vis[0]&&vis[0].d>16&&Math.random()<dt*0.5) this.useAbility(e);
      if((e.char.ability.kind==='shield'||e.char.ability.kind==='shieldBig')&&e.hp<e.maxHp*0.45) this.useAbility(e);
      if(e.char.ability.kind==='jump'&&blocked) this.useAbility(e);
      if(e.char.ability.kind==='heal'&&e.hp<e.maxHp*0.6) this.useAbility(e);
      if(e.char.ability.kind==='turret'&&enemy&&Math.random()<dt*0.3) this.useAbility(e);
      if(e.char.ability.kind==='ping'&&enemy) this.useAbility(e);
    }
    if(e.energy>=100&&enemy&&Math.random()<dt*0.6) this.useEX(e);
    if(e.cdGadget<=0&&enemy&&vis[0]&&vis[0].d>10&&vis[0].d<26&&Math.random()<dt*0.25) this.useGadget(e);
    if(e.ammo<=e.char.weapon.mag*0.3&&!e.reloading&&Math.random()<dt*2) this.startReload(e);
    return {inp,fire};
  }
  // ---------- режимы ----------
  dropFlag(e,home){
    if(!this.flags||e.carryFlagT===undefined||e.carryFlagT<0) return;
    const f=this.flags[e.carryFlagT]; e.carryFlagT=-1; e.carryFlag.visible=false;
    if(home){ f.state='home'; f.carrier=null; f.pos.copy(f.home); f.group.position.set(f.home.x,this.groundHeightAt(f.home.x,f.home.z,1e9),f.home.z); f.group.visible=true; }
    else { f.state='dropped'; f.carrier=null; f.pos.set(e.pos.x,0,e.pos.z); f.dropT=12;
      f.group.position.set(e.pos.x,this.groundHeightAt(e.pos.x,e.pos.z,1e9),e.pos.z); f.group.visible=true; }
  }
  updateModes(dt){
    if(this.over||this.mode!=='match') return;
    if(this.cfg.mode!=='train'&&this.timeLeft>0){ this.timeLeft-=dt; if(this.timeLeft<=0){ this.timeLeft=0;
      let txt='Время вышло! Ничья.';
      if(this.cfg.mode==='ffa'){ const lead=[...this.entities].sort((a,b)=>b.score-a.score)[0]; txt=`Время вышло! Победа: ${lead.name}`; }
      else { const a=this.scores[0]||0,b=this.scores[1]||0; txt= a===b?'Время вышло! Ничья.':(a>b?'Победа Синей команды!':'Победа Розовой команды!'); }
      this.endMatch(txt); } }
    if(this.cfg.mode==='ctf'&&this.flags){
      for(const f of this.flags){
        if(f.state==='dropped'){ f.dropT-=dt; if(f.dropT<=0){ f.state='home'; f.pos.copy(f.home); f.group.position.set(f.home.x,this.groundHeightAt(f.home.x,f.home.z,1e9),f.home.z); } }
        f.cloth.rotation.y+=dt*2;
      }
      for(const e of this.entities){
        if(!e.alive) continue;
        // подбор чужого флага
        const foe=this.flags[1-e.team];
        if(foe&&(foe.state==='home'||foe.state==='dropped')&&(e.carryFlagT===undefined||e.carryFlagT<0)){
          if(Math.hypot(e.pos.x-foe.pos.x,e.pos.z-foe.pos.z)<2.4&&Math.abs(e.pos.y-this.groundHeightAt(foe.pos.x,foe.pos.z,1e9))<3){
            foe.state='carried'; foe.carrier=e; e.carryFlagT=1-e.team; e.carryFlag.visible=true;
            foe.group.visible=false; if(e.isLocal) sfx.flag();
            this.onHudText(e.isLocal?`Флаг врага у тебя! Беги к базе!`:`${e.name} взял флаг!`,'flag'+e.team); } }
        // возврат своего флага касанием
        const my=this.flags[e.team];
        if(my&&my.state==='dropped'&&Math.hypot(e.pos.x-my.pos.x,e.pos.z-my.pos.z)<2.4){
          my.state='home'; my.pos.copy(my.home); my.group.position.set(my.home.x,this.groundHeightAt(my.home.x,my.home.z,1e9),my.home.z);
          if(e.isLocal) this.onHudText('Твой флаг возвращён!','ok'); }
        // сдача флага
        if(e.carryFlagT!==undefined&&e.carryFlagT>=0&&my&&my.state==='home'){
          if(Math.hypot(e.pos.x-my.pos.x,e.pos.z-my.pos.z)<3.4){
            this.scores[e.team]=(this.scores[e.team]||0)+1; e.score+=500;
            const foe=this.flags[e.carryFlagT]; e.carryFlagT=-1; e.carryFlag.visible=false;
            foe.state='home'; foe.carrier=null; foe.pos.copy(foe.home);
            foe.group.position.set(foe.home.x,this.groundHeightAt(foe.home.x,foe.home.z,1e9),foe.home.z); foe.group.visible=true;
            if(e.isLocal){ sfx.flag(); this.onHudText('ФЛАГ ДОСТАВЛЕН!','cap'); }
            else this.onHudText(`${e.name} доставил флаг!`,''); 
            this.checkWin(); } }
      }
    }
    if((this.cfg.mode==='dom'||this.cfg.mode==='king')&&this.points){
      for(const p of this.points){
        if(!p.active&&this.cfg.mode==='king') continue;
        const inside={}; let any=false;
        for(const e of this.entities){ if(!e.alive) continue;
          if(Math.hypot(e.pos.x-p.x,e.pos.z-p.z)<6&&Math.abs(e.pos.y-p.y)<4){ inside[e.team]=(inside[e.team]||0)+1; any=true; } }
        const teams=Object.keys(inside).map(Number);
        if(teams.length===1){
          const t=teams[0];
          if(p.owner!==t){ p.capTeam=t; p.prog+=dt*(this.cfg.mode==='king'?1.4:1)*(0.7+0.3*inside[t]);
            if(p.prog>=2.2){ p.owner=t; p.prog=0; if(this.local?.isLocal){} this.onHudText(`Точка ${this.cfg.mode==='king'?'Короны':String.fromCharCode(65+p.idx)} — ${t===0?'Синие':'Розовые'}!`,''); } }
        } else p.prog=Math.max(0,p.prog-dt*0.4);
        const col= p.owner===0?0x37b6ff: p.owner===1?0xff5f9e:0x8899aa;
        p.cyl.material.color.setHex(col); p.beam.material.color.setHex(col);
        p.beam.material.opacity= any?0.22:0.1;
      }
      // тик очков доминации
      if(this.cfg.mode==='dom'){ this._domTick=(this._domTick||0)+dt;
        if(this._domTick>=1){ this._domTick-=1;
          for(const p of this.points) if(p.owner>=0){ this.scores[p.owner]=(this.scores[p.owner]||0)+1; }
          for(const t of [0,1]) (this.scores[t]=this.scores[t]||0);
          this.checkWin(); } }
      if(this.cfg.mode==='king'){ this._kingTick=(this._kingTick||0)+dt;
        const p=this.points[0];
        if(p&&p.owner>=0){ this._kingTick+=0; if(this._kingTick>=1){ this._kingTick-=1; this.scores[p.owner]=(this.scores[p.owner]||0)+1; this.checkWin(); } }
        if(this.king){ this.king.until-=dt;
          if(this.king.until<=0){ // переезд точки
            const spots=this.map.points; const cur=this.points[0];
            let np=spots[(Math.random()*spots.length)|0];
            if(Math.hypot(np[0]-cur.x,np[1]-cur.z)<4) np=spots[(spots.indexOf(np)+1)%spots.length];
            cur.x=np[0]; cur.z=np[1]; cur.y=this.groundHeightAt(cur.x,cur.z,1e9); cur.owner=-1; cur.prog=0;
            cur.group.position.set(cur.x,cur.y,cur.z); this.king.until=40;
            this.onHudText('Корона переехала!',''); } }
      }
    }
  }
  // ---------- подборы/бочки ----------
  updatePickups(dt){
    for(const p of this.pickups){
      if(!p.alive){ p.t-=dt; if(p.t<=0){ p.alive=true; p.group.visible=true; } continue; }
      p.orb.rotation.y+=dt*2.4; p.orb.position.y=1.1+Math.sin(this.time*3+p.x)*0.15;
      for(const e of this.entities){
        if(!e.alive) continue;
        if(Math.hypot(e.pos.x-p.x,e.pos.z-p.z)<1.5&&Math.abs(e.pos.y-p.y)<2.2){
          let used=true;
          if(p.type==='hp'){ if(e.hp>=e.maxHp) continue; e.hp=Math.min(e.maxHp,e.hp+60); }
          else if(p.type==='shield'){ e.shield=Math.min(100,e.shield+60); e.shieldT=6; }
          else if(p.type==='od'){ e.odT=12; }
          else if(p.type==='boots'){ e.bootsT=15; }
          else used=false;
          if(used){ p.alive=false; p.group.visible=false; p.t=20;
            this.spawnParticles(V3(p.x,p.y+1.1,p.z),0xffffff,10,3,0.4);
            if(e.isLocal) sfx.pickup();
            break; }
        }
      }
    }
    for(const b of this.barrels){ if(b.alive&&b.hp<=0){ b.alive=false; b.mesh.visible=false;
      this.explodeAt(V3(b.x,b.y+0.6,b.z),null,85,4.4,0xffa03c); } }
  }
  damageBarrels(pos,dmg){
    for(const b of this.barrels){ if(b.alive&&Math.hypot(b.x-pos.x,b.z-pos.z)<1.2&&Math.abs(b.y-pos.y)<2.2) b.hp-=dmg; }
  }
  // ---------- HUD helpers (вызываются из main через колбэки/прямой доступ) ----------
  showHitmarker(head){ const el=document.getElementById('hitmarker'); if(!el) return;
    el.classList.toggle('head',!!head); el.classList.add('show'); clearTimeout(this._hmT); this._hmT=setTimeout(()=>el.classList.remove('show'),130); }
  // ---------- главный цикл ----------
  loop(){
    requestAnimationFrame(()=>this.loop());
    const dt=Math.min(0.05,this.clock.getDelta());
    if(this.vm) this.vm.visible=false;
    if(this.mode==='menu'||this.mode==='loading'){
      if(this.menuMixer) this.menuMixer.update(dt);
      this._menuParticles(dt);
      this.renderer.render(this.scene,this.camera);
      return;
    }
    if(this.mode==='over'){ this.renderer.render(this.scene,this.camera); return; }
    if(this.mode!=='match'){ this.renderer.render(this.scene,this.camera); return; }
    if(this.vm) this.vm.visible=true;
    this.time+=dt; this.modeTime+=dt;
    const L=this.local;
    // ввод локального
    if(L&&L.alive){
      L.yaw-=this.mouseDX*(this.sens||0.0022); L.pitch-=this.mouseDY*(this.sens||0.0022);
      L.pitch=clamp(L.pitch,-1.45,1.45);
    }
    this.mouseDX=0; this.mouseDY=0;
    const kd=c=>this.keys.has(c);
    const localInp={ mx:(kd('KeyD')?1:0)-(kd('KeyA')?1:0), mz:(kd('KeyW')?1:0)-(kd('KeyS')?1:0),
      jump:kd('Space'), fly:kd('Space'), sprint:kd('ShiftLeft')||kd('ShiftRight') };
    for(const e of this.entities){
      if(!e.alive){ if(e.respawnT>0&&!e.isBoss){ e.respawnT-=dt; if(e.respawnT<=0&&!this.over){ this.respawn(e); } } continue; }
      e.cdAbility=Math.max(0,e.cdAbility-dt); e.cdGadget=Math.max(0,e.cdGadget-dt);
      if(e.isLocal){ this.stepEntity(e,dt,localInp);
        // автоперезарядка
        if(this.mouseDown) this.tryFire(e);
        if(L===e){ e.group.position.copy(e.pos); }
      } else if(e.isBot){
        if(!this.freezeAll){ const {inp,fire}=this.botThink(e,dt);
          this.stepEntity(e,dt,inp);
          if(fire) this.tryFire(e); }
      } else if(e.isRemote){
        // позиция приходит по сети
        if(e.remotePos){ e.pos.lerp(e.remotePos,Math.min(1,dt*14)); e.yaw+=( ((e.remoteYaw-e.yaw+Math.PI*3)%(Math.PI*2))-Math.PI)*Math.min(1,dt*14); e.vel.copy(e.remotePos).sub(e.pos).multiplyScalar(0); }
      }
      // EX-луч по времени
      if(e.exBeam&&this.time<e.exBeam.until){
        const o=this.eyePos(e,V3()), d=this.aimDir(e,V3());
        const t=this.rayWall(o,d,150); const end=o.clone().addScaledVector(d,t);
        this.spawnBeamFx(o,end,e.char.id==='toki_battle'?0.55:1.15,e.char.accent,0.12);
        if(this.time>=e.exBeam.next){ e.exBeam.next=this.time+0.28;
          for(const en of this.entities){ if(!this.canTarget(e,en)) continue;
            // расстояние от луча до врага
            const c=en.pos.clone().setY(en.pos.y+1); const rel=c.clone().sub(o);
            const tt=rel.dot(d); if(tt<0||tt>t+3) continue;
            const perp=c.clone().sub(o.clone().addScaledVector(d,tt));
            if(perp.length()<2.4) this.applyDamage(en,e.exBeam.dmg*0.28*(e.odT>0?2:1),e,false); } }
        if(e.isLocal) this.flash(end,0xff66cc,26);
      } else if(e.exBeam) e.exBeam=null;
      // дождь EX
      if(e.rain&&this.time<e.rain.until){
        if(this.time>=e.rain.next){ e.rain.next=this.time+0.13;
          const p=e.rain.pos.clone(); p.x+=rand(-8,8); p.z+=rand(-8,8); p.y=this.groundHeightAt(p.x,p.z,1e9)+0.3;
          const from=p.clone(); from.y+=34;
          this.spawnBeamFx(p,from,0.7,e.rain.col,0.3,true);
          this.explodeAt(p,e,e.rain.dmg,e.rain.aoe,e.rain.col); }
      } else if(e.rain) e.rain=null;
      // модель
      e.group.position.copy(e.pos);
      if(!e.isLocal){ e.group.rotation.set(0,e.yaw,0);
        if(e.isBoss) e.group.rotation.x=0; else if(e.flying) e.group.rotation.x=-0.35; else if(!e.grounded) e.group.rotation.x=0.12; else e.group.rotation.x=0; }
      if(e.shield>0&&e.bubble) e.bubble.material.opacity=lerp(e.bubble.material.opacity,0.16,dt*8);
      else if(e.bubble) e.bubble.material.opacity=lerp(e.bubble.material.opacity,0,dt*8);
      // анимации
      if(!e.isLocal&&!e.isBoss&&e.mixer){ const sp2=Math.hypot(e.vel.x,e.vel.z);
        const want=this.pickAnim(e.actions,sp2,!e.grounded);
        if(want&&want!==e.curAnim){ if(e.curAnim) e.curAnim.fadeOut(0.12); want.reset().fadeIn(0.12).play(); e.curAnim=want; }
        e.mixer.update(dt); }
      if(e.isLocal&&!this.shotMode){ e.group.visible=false; }
      // имя/метка — скрываем имя через стены? оставляем всегда, но меньше для врагов помеченных
      if(e.nameSp) e.nameSp.visible = !(e.isLocal);
      if(e.markT>0&&e.modelRoot){ /* метка на миникарте обрабатывается в HUD */ }
    }
    // турели, снаряды, эффекты
    this.updateTurrets(dt); this.updateProjectiles(dt); this.updateEffects(dt);
    this.updateModes(dt); this.updatePickups(dt); this.updateBosses(dt);
    // очки за убийства в королевском режиме уже в kill()
    // камера локального игрока
    if(L){
      const ch=L.char;
      const crouch=kd('KeyC')||kd('ControlLeft');
      const eyeY=L.pos.y+1.52-(crouch?0.34:0);
      this.camera.position.set(L.pos.x,eyeY,L.pos.z);
      const bobSpeed=Math.hypot(L.vel.x,L.vel.z);
      if(L.grounded&&bobSpeed>1) this.bobT+=dt*bobSpeed*1.4;
      const bobY=Math.sin(this.bobT*2)*0.035*Math.min(1,bobSpeed/7);
      const bobX=Math.cos(this.bobT)*0.025*Math.min(1,bobSpeed/7);
      this.camera.rotation.order='YXZ';
      this.camera.rotation.y=L.yaw; this.camera.rotation.x=L.pitch+this.recoil*0.05; this.camera.rotation.z=0;
      this.camera.position.y+=bobY;
      const targetFov=78+clamp((bobSpeed-8)*0.9,0,9)+(L.odT>0?3:0);
      if(Math.abs(this.camera.fov-targetFov)>0.1){ this.camera.fov=lerp(this.camera.fov,targetFov,dt*6); this.camera.updateProjectionMatrix(); }
      this.recoil*=Math.pow(0.00001,dt*4);
      if(this.vm){ this.vm.position.set(0.24+bobX*0.4,-0.22+bobY*0.5-this.recoil*0.03,-0.45+this.recoil*0.09);
        this.vm.rotation.x=this.recoil*0.12; }
      if(L.flying&&this.time%0.06<dt) this.spawnPuff(L.pos.clone().setY(L.pos.y+0.2));
      if(this.hurtFlash>0){ this.hurtFlash=Math.max(0,this.hurtFlash-dt*1.6); }
      if(this.dbgCam){ const dc=this.dbgCam;
        this.camera.position.set(dc.x,dc.y,dc.z);
        this.camera.rotation.order='YXZ'; this.camera.rotation.y=dc.yaw; this.camera.rotation.x=dc.pitch; this.camera.rotation.z=0;
        if(this.vm) this.vm.visible=false; }
    }
    // сеть: отправить состояние
    if(this.net?.room&&(this.cfg?.online)){
      this.netSendT-=dt;
      if(this.netSendT<=0&&L){ this.netSendT=1/15;
        this.net.sendState({id:L.id,p:[+L.pos.x.toFixed(2),+L.pos.y.toFixed(2),+L.pos.z.toFixed(2)],yaw:+L.yaw.toFixed(3),pitch:+L.pitch.toFixed(3),hp:Math.round(L.hp),dead:!L.alive,char:L.charId,team:L.team,name:L.name,ammo:L.ammo});
        // хост синкает ботов+скоры
        if(this.cfg.isHost){
          const bots=this.entities.filter(e=>e.isBot).map(e=>({id:e.id,p:[+e.pos.x.toFixed(2),+e.pos.y.toFixed(2),+e.pos.z.toFixed(2)],yaw:+e.yaw.toFixed(3),pitch:+e.pitch.toFixed(3),hp:Math.max(0,Math.round(e.hp)),dead:!e.alive,char:e.charId,team:e.team,name:e.name}));
          this.syncT+=1/15;
          if(this.syncT>0.5){ this.syncT=0;
            const roster=this.entities.map(x=>({id:x.id,pid:x.pid,name:x.name,charId:x.charId,team:x.team}));
            this.net.sendSync({bots,roster,scores:this.scores,teamScores:this.scores,timeLeft:this.timeLeft,
              flags:this.flags?this.flags.map(f=>({s:f.state,c:f.carrier?.id||null,p:f.pos.toArray()})):null,
              points:this.points?this.points.map(p=>({o:p.owner,pr:p.prog,x:p.x,z:p.z})):null}); }
        }
      }
    }
    this.renderer.render(this.scene,this.camera);
  }
  // ---------- сеть: входящее ----------
  async addRemoteEntity(s){
    if(this.entities.find(x=>x.id===s.id||(s.pid&&x.pid===s.pid))) return;
    if(!s.charId&&!s.char) return;
    const fmt=s.team!==undefined?formatById(this.cfg.format):formatById('3v3');
    const e=await this.spawnEntity({name:s.name||'Игрок',charId:s.charId||s.char||'shiroko',team:s.team??1,remote:true,pid:s.pid||null},this.map,fmt);
    if(s.id) e.id=s.id;
    if(s.p){ e.pos.set(s.p[0],s.p[1],s.p[2]); e.remotePos=e.pos.clone(); }
    if(typeof s.yaw==='number'){ e.yaw=s.yaw; e.remoteYaw=s.yaw; }
    this.entities.push(e); this.entGroup.add(e.group);
    e.group.position.copy(e.pos);
  }
  applyRemoteState(s){
    let e=this.entities.find(x=>x.id===s.id||(s.pid&&x.pid===s.pid));
    if(!e){ // новый игрок — появится асинхронно в main через pendingRemotes
      if(this.onRemoteJoin) this.onRemoteJoin(s);
      return; }
    e.remotePos=V3(s.p[0],s.p[1],s.p[2]); e.remoteYaw=s.yaw; e.remotePitch=s.pitch;
    if(s.dead&&e.alive){ e.alive=false; e.respawnT=999; e.group.rotation.x=-Math.PI/2*0.9; }
    if(!s.dead&&!e.alive){ e.alive=true; e.group.rotation.x=0; }
    if(typeof s.hp==='number') e.hp=s.hp;
    e.vel.set(0,0,0);
    // скорость для анимации из дельты
    const d=e.pos.distanceTo(e.remotePos); e._remoteSpeed=d*15;
  }
  applyRemoteEvent(ev){
    const by=this.entities.find(x=>x.id===ev.from);
    if(ev.k==='shotfx'&&by){
      const o=V3(...ev.o); const d=V3(-Math.sin(ev.yaw)*Math.cos(ev.pitch),Math.sin(ev.pitch),-Math.cos(ev.yaw)*Math.cos(ev.pitch));
      const t=this.rayWall(o,d,140); const end=o.clone().addScaledVector(d,t);
      const w=by.char.weapon;
      if(w.type==='beam') this.spawnBeamFx(o,end,(w.aoe||0.7)*0.4,by.char.accent,0.16); else this.spawnTracer(o,end,by.char.accent);
    } else if(ev.k==='proj'&&by){
      this.spawnProjectile(by,V3(...ev.o),V3(...ev.v),{type:ev.type,dmg:ev.dmg,aoe:ev.aoe});
    } else if(ev.k==='kill'){
      const v=this.entities.find(x=>x.id===ev.victim); const k=this.entities.find(x=>x.id===ev.by);
      if(v&&v.alive) this.kill(v,k,ev.head);
    } else if(ev.k==='dmg'){
      const v=this.entities.find(x=>x.id===ev.target); const a=this.entities.find(x=>x.id===ev.by);
      if(v) this.applyDamage(v,ev.amt,a,false);
    } else if(ev.k==='ability'&&by){ /* визуально — пропуск для простоты */ }
    else if(ev.k==='ex'&&by){ /* EX визуал придёт через shotfx/proj события */ by.energy=100; }
  }
  applySync(s){
    if(s.scores) this.scores=s.scores;
    if(typeof s.timeLeft==='number') this.timeLeft=s.timeLeft;
    if(s.bots) for(const b of s.bots) this.applyRemoteState({...b,bot:true});
    if(s.flags&&this.flags) s.flags.forEach((fs,i)=>{ const f=this.flags[i]; if(!f) return;
      f.state=fs.s; f.pos.set(fs.p[0],fs.p[1],fs.p[2]);
      const carrier=this.entities.find(x=>x.id===fs.c);
      if(fs.s==='carried'&&carrier){ f.carrier=carrier; carrier.carryFlagT=1-carrier.team; carrier.carryFlag.visible=true; f.group.visible=false; }
      else if(fs.s!=='carried'){ f.group.visible=true; f.group.position.set(fs.p[0],this.groundHeightAt(fs.p[0],fs.p[2],1e9),fs.p[2]); } });
    if(s.points&&this.points) s.points.forEach((ps,i)=>{ const p=this.points[i]; if(p){ p.owner=ps.o; p.prog=ps.pr; } });
  }
  // ---------- меню / отладка ----------
  toMenu(){ this.blackholes?.forEach(h=>this.scene.remove(h.mesh)); this.blackholes=[]; this.bossTimers=[]; this.bosses=[];
    this.mode='menu'; this.cfg=null; this.local=null;
    while(this.entGroup.children.length) this.entGroup.remove(this.entGroup.children[0]);
    while(this.world.children.length) this.world.remove(this.world.children[0]);
    for(const p of this.projectiles) this.scene.remove(p.mesh);
    for(const t of this.turrets) this.scene.remove(t.group);
    for(const e of this.effects) this.scene.remove(e.obj);
    this.projectiles=[]; this.turrets=[]; this.effects=[]; this.entities=[];
    if(this.backdrop) this.backdrop.visible=true;
    this.scene.fog=new THREE.FogExp2(0x081a38,0.016); this.scene.background=new THREE.Color(0x06142e);
    this.sun.intensity=1.15; this.hemi.intensity=0.5; this.sun.position.set(4.5,8,5); this.sun.target.position.set(0,1.1,0);
    { const sc=this.sun.shadow.camera; sc.left=-7; sc.right=7; sc.top=8; sc.bottom=-4; sc.far=32; sc.updateProjectionMatrix(); }
    document.exitPointerLock?.(); sfx.bgmPlay(false);
    this.camera.fov=70; this.camera.updateProjectionMatrix();
    this.setupMenuBackdropCamera();
  }
  setupMenuBackdropCamera(){ this.camera.position.set(0,1.55,4.4); this.camera.lookAt(0,1.3,0); }
  // ---------- БОСС-РЕЙДЫ: загрузка моделей, спавн, ИИ ----------
  buildBossRoster(cfg){
    const roster=[{name:cfg.localName||'Сэнсэй',charId:cfg.localChar||'arisu_armed',team:0,local:true}];
    const shuffled=[...CHARS].sort(()=>Math.random()-0.5); let ci=0;
    const ally=cfg.allyBots??0;
    for(let i=0;i<ally;i++) roster.push({name:BOT_NAMES[(Math.random()*BOT_NAMES.length)|0],charId:shuffled[(ci++)%shuffled.length].id,team:0,bot:true });
    roster.forEach(r=>r.difficulty=cfg.difficulty??1);
    return roster;
  }
  bossUrls(def){
    const f=def.fbx.split('/').map(encodeURIComponent).join('/');
    return [`boss/${f}`, `../BlueArchiveModels-boss/${f}`];
  }
  async loadBossFBX(def){
    if(!this.bossCache.has(def.id)){
      const p=(async()=>{
        for(const u of this.bossUrls(def)){
          try{ const r=await fetch(u); if(!r.ok) continue;
            const buf=await r.arrayBuffer();
            return { buf, dir:u.slice(0,u.lastIndexOf('/')+1) }; }catch(e){}
        }
        return null;
      })();
      this.bossCache.set(def.id,p);
    }
    const got=await this.bossCache.get(def.id);
    if(!got) return { obj:this.fallbackBossModel(def), actions:{}, hitR:def.hitR||2, height:def.height||5 };
    return this.parseBossFBX(def,got);
  }
  parseBossFBX(def,{buf,dir}){
    const grp=new FBXLoader().parse(buf,dir);
    grp.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.frustumCulled=false; } });
    // Текстуры: FBXLoader может подхватить _Mask.png вместо диффуза — насильно ставим диффузные PNG босса
    const texLoader=new THREE.TextureLoader();
    const files=def.texFiles&&def.texFiles.length?def.texFiles:[def.tex].filter(Boolean);
    const texCache=new Map();
    const getTex=(f)=>{ if(!texCache.has(f)){ try{ const t=texLoader.load(dir+f);
        t.colorSpace=THREE.SRGBColorSpace; t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
        texCache.set(f,t); }catch(e){ texCache.set(f,null); } } return texCache.get(f); };
    const pickTex=(m)=>{
      if(!files.length) return null;
      const nm=(m.name||'').toLowerCase();
      for(const f of files){
        const parts=f.replace(/\.(png|jpg|jpeg)$/i,'').toLowerCase().split('_');
        const key=parts[parts.length-1];
        if(key&&key.length>2&&['body','face','hair','weapon','eyemouth','halo'].includes(key)&&nm.includes(key)) return f;
      }
      return def.tex||files[0];
    };
    grp.traverse(o=>{ if(o.isMesh){ const ms=Array.isArray(o.material)?o.material:[o.material];
      ms.forEach(m=>{ if(m){ const f=pickTex(m); const t=f?getTex(f):null;
        if(t){ m.map=t; if(m.color) m.color.setHex(0xffffff); m.needsUpdate=true; } } }); } });
    grp.updateMatrixWorld(true);
    let box=new THREE.Box3().setFromObject(grp);
    const size=box.getSize(V3());
    const wrap=new THREE.Group(); wrap.add(grp);
    if(size.y<size.z*0.9&&size.y<size.x){ // модель «лёжа» (Z-up) — поднять
      grp.rotation.x=-Math.PI/2; grp.updateMatrixWorld(true);
      box=new THREE.Box3().setFromObject(grp); box.getSize(size);
    }
    const hTarget=def.height||5.5;
    const sc=hTarget/Math.max(0.5,size.y);
    const cen=box.getCenter(V3());
    grp.scale.setScalar(sc);
    grp.position.set(-cen.x*sc,-box.min.y*sc,-cen.z*sc);
    const hitR=clamp(Math.max(size.x,size.z)*sc*0.34,0.9,3.4);
    const anims=(grp.animations||[]).map(a=>{ const c=a.clone();
      // .scale-треки у BA часто мусорные; у Hod кости щупалец ломают скининг (неравномерный масштаб в иерархии FBX) — их не анимируем
      c.tracks=c.tracks.filter(t=>!t.name.endsWith('.scale') && !(def.noTentacleAnim&&/tentacle/i.test(t.name))); return c; });
    const actions={}; anims.forEach(a=>actions[a.name]=a);
    wrap.rotation.y=Math.PI; // FBX-модели смотрят в +Z, а сущности игры — в −Z
    return { obj:wrap, actions, hitR, height:hTarget };
  }
  fallbackBossModel(def){
    const g=new THREE.Group(); const H=def.height||5;
    const mat=new THREE.MeshStandardMaterial({color:new THREE.Color(def.accent),roughness:0.5,metalness:0.4,flatShading:true});
    const core=new THREE.Mesh(new THREE.OctahedronGeometry(H*0.3),mat);
    core.position.y=H*0.5; core.castShadow=true; g.add(core);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(H*0.36,0.1,8,32),
      new THREE.MeshStandardMaterial({color:0x222233,emissive:new THREE.Color(def.accent),emissiveIntensity:0.9,roughness:0.4,metalness:0.6}));
    ring.rotation.x=Math.PI/2.3; ring.position.y=H*0.55; g.add(ring);
    return g;
  }
  buildDaath(){
    const g=new THREE.Group();
    const M=(c,r=0.55,mt=0.45,e=0,ei=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:mt,flatShading:true,emissive:e,emissiveIntensity:ei});
    const dark=M(0x1a1426), purp=M(0x3a2456,0.5,0.5,0x5a2bd0,0.3), gold=M(0xd8b25c,0.35,0.85,0x8a6a20,0.35);
    const add=(mesh,x,y,z,rx=0,ry=0,rz=0)=>{ mesh.position.set(x,y,z); mesh.rotation.set(rx,ry,rz); mesh.castShadow=true; g.add(mesh); return mesh; };
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.42,0.95,2.6,8),dark),0,2.5,0);                 // торс
    add(new THREE.Mesh(new THREE.OctahedronGeometry(0.85),purp),0,3.7,0).scale.set(1,1.25,1);      // грудь-кристалл
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.95,0.3,1.9,8),dark),0,0.85,0);                    // «юбка» к низу
    add(new THREE.Mesh(new THREE.SphereGeometry(0.42,16,12),dark),0,4.62,0);                        // голова
    const eye=add(new THREE.Mesh(new THREE.SphereGeometry(0.15,12,10),M(0x8a5cff,0.3,0.2,0x8a5cff,2.2)),0,4.66,-0.34);
    void eye;
    const halo1=add(new THREE.Mesh(new THREE.TorusGeometry(1.45,0.07,8,40),gold),0,5.55,0,Math.PI/2.4,0,0.3);
    const halo2=add(new THREE.Mesh(new THREE.TorusGeometry(1.15,0.055,8,32,4.4),gold),0,5.75,0,Math.PI/1.8,0,2.1);
    void halo1; void halo2;
    for(const sx of [-1,1]) for(let i=0;i<2;i++){                                                      // крылья-клинки
      const w=add(new THREE.Mesh(new THREE.BoxGeometry(0.14,3.1,0.72),purp),sx*(0.75+i*0.35),3.6-i*0.5,0.55,0.35,0,sx*(0.55+i*0.28));
      void w;
      add(new THREE.Mesh(new THREE.BoxGeometry(0.05,2.7,0.1),M(0x8a5cff,0.4,0.3,0x8a5cff,1.2)),sx*(0.95+i*0.42),3.6-i*0.5,0.28,0.35,0,sx*(0.55+i*0.28));
    }
    const orbit=new THREE.Group(); orbit.name='__orbit'; orbit.position.y=3.1; g.add(orbit);
    for(let i=0;i<6;i++){ const a=i/6*Math.PI*2;
      const s=new THREE.Mesh(new THREE.OctahedronGeometry(0.17),i%2?gold:purp);
      s.position.set(Math.cos(a)*1.75,Math.sin(a*2)*0.3,Math.sin(a)*1.75); s.castShadow=true; orbit.add(s); }
    const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:0x8a5cff,transparent:true,opacity:0.5,blending:THREE.AdditiveBlending,depthWrite:false}));
    glow.scale.set(3.2,3.2,1); glow.position.set(0,4.6,-0.4); g.add(glow);
    g.userData.spinParts=[orbit];
    return g;
  }
  buildProphet(kind){
    const conf={
      ein:{ trim:0xd8b25c, cloth:0xf5ead2, dark:0x2b2118, hair:0xf2ede2 },
      sof:{ trim:0x7fe3ff, cloth:0xeef4fb, dark:0x27313d, hair:0xf7f4ec },
      ohr:{ trim:0xd8b25c, cloth:0xe8e2d4, dark:0x171310, hair:0xf3efe6 },
    }[kind]||{ trim:0xd8b25c, cloth:0xf5ead2, dark:0x2b2118, hair:0xf2ede2 };
    const g=new THREE.Group();
    const M=(c,r=0.7,mt=0.15,e=0,ei=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:mt,flatShading:true,emissive:e,emissiveIntensity:ei});
    const cloth=M(conf.cloth,0.85,0.05), dark=M(conf.dark,0.6,0.35), trim=M(conf.trim,0.35,0.8,conf.trim,0.55), hairM=M(conf.hair,0.9,0.02), skin=M(0xf6e3d3,0.7,0.02);
    const floatG=new THREE.Group(); floatG.name='__float'; g.add(floatG);
    const add=(parent,mesh,x,y,z,rx=0,ry=0,rz=0)=>{ mesh.position.set(x,y,z); mesh.rotation.set(rx,ry,rz); mesh.castShadow=true; parent.add(mesh); return mesh; };
    // мантия
    add(floatG,new THREE.Mesh(new THREE.CylinderGeometry(0.34,0.95,2.1,10),cloth),0,1.15,0);
    add(floatG,new THREE.Mesh(new THREE.CylinderGeometry(0.98,0.6,0.55,10),dark),0,0.32,0);
    add(floatG,new THREE.Mesh(new THREE.BoxGeometry(0.8,0.85,0.5),cloth),0,2.38,0);
    add(floatG,new THREE.Mesh(new THREE.BoxGeometry(0.52,0.5,0.07),dark),0,2.3,-0.27);
    add(floatG,new THREE.Mesh(new THREE.ConeGeometry(0.13,0.3,8),dark),-0.12,2.78,-0.3,Math.PI/2,0,0.5);   // бант
    add(floatG,new THREE.Mesh(new THREE.ConeGeometry(0.13,0.3,8),dark),0.12,2.78,-0.3,Math.PI/2,0,-0.5);
    // голова
    const head=new THREE.Group(); head.position.set(0,3.08,0); if(kind==='ohr') head.rotation.x=0.18; floatG.add(head);
    add(head,new THREE.Mesh(new THREE.SphereGeometry(0.34,18,14),skin),0,0,0);
    add(head,new THREE.Mesh(new THREE.SphereGeometry(0.375,18,12,0,Math.PI*2,0,Math.PI*0.56),hairM),0,0.04,0.03);
    if(kind==='ein'){
      for(const sx of [-1,1]){
        add(head,new THREE.Mesh(new THREE.ConeGeometry(0.16,1.75,8),hairM),sx*0.36,-0.62,0.08,Math.PI,0,sx*0.22);      // двойные хвосты
        add(head,new THREE.Mesh(new THREE.BoxGeometry(0.14,0.85,0.3),hairM),sx*0.33,-0.28,-0.05);                        // пряди у лица
        add(floatG,new THREE.Mesh(new THREE.BoxGeometry(0.42,0.5,0.55),dark),sx*0.66,2.8,0.05);                         // наплечные пушки
        add(floatG,new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.09,0.55,10),trim),sx*0.66,2.78,-0.42,Math.PI/2);
        add(floatG,new THREE.Mesh(new THREE.CylinderGeometry(0.12,0.12,0.16,10),dark),sx*0.66,2.78,-0.18,Math.PI/2);
      }
      add(head,new THREE.Mesh(new THREE.BoxGeometry(0.42,0.27,0.1),dark),0,-0.16,-0.28);                                  // маска
      for(const sx of [-1,1]) add(head,new THREE.Mesh(new THREE.SphereGeometry(0.05,8,8),M(0xffc94d,0.4,0.2,0xffc94d,2)),sx*0.13,0.06,-0.3);
    } else if(kind==='sof'){
      add(head,new THREE.Mesh(new THREE.CylinderGeometry(0.4,0.46,0.55,14,1,true),hairM),0,-0.12,0.02);                   // боб
      add(head,new THREE.Mesh(new THREE.TorusGeometry(0.4,0.045,8,20,Math.PI),trim),0,0.1,0,0,0,0);                       // гарнитура
      add(head,new THREE.Mesh(new THREE.CylinderGeometry(0.11,0.11,0.09,12),dark),0.4,-0.02,0,0,0,Math.PI/2);             // наушник
      add(head,new THREE.Mesh(new THREE.TorusGeometry(0.11,0.03,8,16),trim),0.46,-0.02,0,0,Math.PI/2,0);
      add(head,new THREE.Mesh(new THREE.SphereGeometry(0.052,8,8),M(0xffc94d,0.4,0.2,0xffc94d,2)),-0.13,0.05,-0.3);        // глаз
      add(head,new THREE.Mesh(new THREE.SphereGeometry(0.04,8,8),dark),0.13,0.05,-0.31);
      add(floatG,new THREE.Mesh(new THREE.SphereGeometry(0.17,14,10),M(conf.trim,0.3,0.3,conf.trim,1.6)),0,2.02,-0.52);   // светящаяся сфера в руках
      const gl2=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color:conf.trim,transparent:true,opacity:0.55,blending:THREE.AdditiveBlending,depthWrite:false}));
      gl2.scale.set(1.6,1.6,1); gl2.position.set(0,2.02,-0.52); floatG.add(gl2);
    } else { // ohr
      add(head,new THREE.Mesh(new THREE.BoxGeometry(0.88,2.5,0.1),hairM),0,-0.85,0.3);                                     // длинные волосы сзади
      for(const sx of [-1,1]) add(head,new THREE.Mesh(new THREE.BoxGeometry(0.11,1.95,0.46),hairM),sx*0.37,-0.6,0.02);
      add(head,new THREE.Mesh(new THREE.BoxGeometry(0.58,0.17,0.07),dark),0,0.03,-0.32);                                  // повязка на глаза
      for(const dx of [-0.13,0,0.13]) add(head,new THREE.Mesh(new THREE.SphereGeometry(0.038,8,8),M(0xffc94d,0.4,0.2,0xffc94d,2.2)),dx,0.03,-0.37);
    }
    // руки (рукава + перчатки) — лицо модели смотрит в −Z
    const arm=(sx,raised)=>{
      const sh=new THREE.Group(); sh.position.set(sx*0.46,2.62,0); floatG.add(sh);
      const sleeve=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.13,0.72,8),cloth);
      if(raised){ sleeve.position.set(sx*0.1,0.3,-0.18); sleeve.rotation.set(-0.7,0,sx*0.5); }
      else { sleeve.position.set(sx*0.08,-0.28,-0.14); sleeve.rotation.set(-0.5,0,sx*0.35); }
      sleeve.castShadow=true; sh.add(sleeve);
      const glove=new THREE.Mesh(new THREE.SphereGeometry(0.1,10,8),dark);
      glove.position.copy(sleeve.position).multiplyScalar(1.9); glove.castShadow=true; sh.add(glove);
    };
    arm(-1,false); arm(1,kind==='ohr');
    if(kind==='sof'){ arm.length; } // руки уже согнуты к сфере
    // звёздное гало Пророков
    const star=new THREE.Group(); star.name='__star'; star.position.y=3.95; floatG.add(star);
    add(star,new THREE.Mesh(new THREE.BoxGeometry(1.45,0.085,0.085),trim),0,0,0);
    add(star,new THREE.Mesh(new THREE.BoxGeometry(0.085,1.45,0.085),trim),0,0,0);
    add(star,new THREE.Mesh(new THREE.BoxGeometry(1.05,0.06,0.06),trim),0,0,0,0,0,Math.PI/4);
    add(star,new THREE.Mesh(new THREE.BoxGeometry(1.05,0.06,0.06),trim),0,0,0,0,0,-Math.PI/4);
    add(star,new THREE.Mesh(new THREE.SphereGeometry(0.09,10,8),trim),0,0,0);
    // парящие осколки
    const orbit=new THREE.Group(); orbit.name='__orbit'; orbit.position.y=1.25; floatG.add(orbit);
    for(let i=0;i<5;i++){ const a=i/5*Math.PI*2;
      const s=new THREE.Mesh(new THREE.OctahedronGeometry(0.11),i%2?trim:cloth);
      s.position.set(Math.cos(a)*1.15,Math.sin(a*2)*0.35,Math.sin(a)*1.15); s.castShadow=true; orbit.add(s); }
    g.userData.spinParts=[star,orbit];
    g.userData.floatG=floatG;
    return g;
  }
  async spawnBoss(def,posOpt){
    const diff=this.bossDiff;
    let obj, mixer=null, actions={}, hitR=def.hitR||1.6, height=def.height||3.4;
    if(def.charId){
      const inst=await this.instantiate(def.charId);
      obj=inst.obj; mixer=inst.mixer; actions=inst.actions;
    } else if(def.proc){
      obj=def.proc==='daath'? this.buildDaath() : this.buildProphet(def.proc);
    } else {
      const loaded=await this.loadBossFBX(def);
      obj=loaded.obj; actions=loaded.actions||{}; hitR=loaded.hitR; height=loaded.height;
      if(Object.keys(actions).length){ mixer=new THREE.AnimationMixer(obj);
        for(const k in actions) actions[k]=mixer.clipAction(actions[k]); }
    }
    const nameSp=this.makeNameSprite(def.name,'#ffd76e');
    nameSp.scale.set(4.4,0.98,1); nameSp.position.y=height+1.15;
    const disc=new THREE.Mesh(new THREE.CircleGeometry(Math.max(1.1,hitR*1.35),28),
      new THREE.MeshBasicMaterial({color:new THREE.Color(def.accent),transparent:true,opacity:0.42}));
    disc.rotation.x=-Math.PI/2; disc.position.y=0.07; disc.name='__bossdisc'; obj.add(disc);
    const group=new THREE.Group(); group.add(obj); group.add(nameSp);
    const basePos=posOpt? posOpt.clone() : V3(rand(-6,6),0,rand(-6,6)-4);
    const gy=this.groundHeightAt(basePos.x,basePos.z,1e9);
    const hp=Math.round(def.hp*diff.hp);
    const fakeChar={ id:'boss_'+def.id, name:def.name, style:def.sub||'DECAGRAMMATON', accent:def.accent,
      hp, speed:1, jump:1, flight:!!def.fly,
      weapon:{ name:'Рейд-арсенал Пророков', type:'proj', dmg:20, rof:1, mag:999, reload:1, range:90, projSpeed:34, aoe:2 },
      ability:{ name:'—', kind:'none', cd:5 }, ex:{ name:'—', kind:'none' } };
    return {
      id:'b'+Math.random().toString(36).slice(2,8), name:def.name, char:fakeChar, charId:fakeChar.id, team:99,
      isBoss:true, isBot:false, isLocal:false, isRemote:false, passive:false, difficulty:1, pid:null,
      bossDef:def, bossKind:def.kind||'mech', group, modelRoot:obj, mixer, actions, curAnim:null, bubble:null, carryFlag:null, nameSp,
      pos:V3(basePos.x,gy+(def.hover||1.2),basePos.z), vel:V3(), yaw:Math.PI, pitch:0, grounded:false,
      hp, maxHp:hp, shield:0, alive:true, respawnT:0,
      ammo:999, reloading:false, reloadEnd:0, lastShot:-9, energy:0, exWasFull:false,
      cdAbility:0, cdGadget:0, dashCharges:1, flyEnergy:100, odT:0, slowT:0, bootsT:0, shieldT:0, markT:0, invulnT:0, jetpack:false,
      score:0, kills:0, deaths:0, dmgDone:0, hits:0, shots:0,
      bot:{ path:[],pathI:0,repathT:0,target:null,thinkT:0,strafe:1,strafeT:0,jumpT:0,fireHold:0,wp:null },
      spawnYaw:Math.PI, spawnIdx:0, remotePos:null, remoteYaw:0, remotePitch:0, lastPosSync:V3(),
      hitY0:0, hitH1:height, hitHeadY:height*0.84, hitR,
      bossPhase:1, bossCd:rand(1.4,2.4), bossState:{}, orbitA:rand(Math.PI*2),
    };
  }
  async spawnBossFight(cfg,map){
    const diff=this.bossDiff;
    const spawnOne=async(def,pos)=>{
      const e=await this.spawnBoss(def,pos);
      this.entities.push(e); this.entGroup.add(e.group); this.bosses.push(e);
      e.group.position.copy(e.pos);
      this.spawnParticles(e.pos.clone().setY(e.pos.y+e.hitH1*0.5),new THREE.Color(def.accent).getHex(),44,9,0.9);
      this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.25),new THREE.Color(def.accent).getHex(),Math.max(3,e.hitR*2.2),0.7);
      return e;
    };
    if(cfg.mode==='bossrush'){
      const def=bossById(RUSH_ORDER[0]);
      await spawnOne(def);
      this.onHudText(`БОСС-РАШ · ${diff.name} ×${diff.score} · 1/${RUSH_ORDER.length}: ${def.name}`,'boss');
      return;
    }
    const id=cfg.bossId||'binah';
    if(id==='eintrio'){
      const c=(map.points&&map.points[0])||[0,0];
      const defs=[bossById('ein'),bossById('sof'),bossById('ohr')];
      for(let i=0;i<3;i++){ const a=i/3*Math.PI*2+Math.PI/2;
        await spawnOne(defs[i],V3(c[0]+Math.cos(a)*11,0,c[1]+Math.sin(a)*11)); }
      this.onHudText('EIN · SOF · OHR — триединство Пророков!','boss');
    } else if(id==='secret'){
      await spawnOne(bossById('arisu_boss'),V3(0,0,-6));
      this.onHudText('СЕКРЕТНЫЙ РЕЙД: ARISU (ARMED)!!','boss'); sfx.boom(true);
    } else {
      const def=bossById(id);
      await spawnOne(def);
      this.onHudText(`${def.name.toUpperCase()} · ${diff.name} ×${diff.score}`,'boss');
    }
  }
  async spawnKeiPhase(arisu){
    const def=bossById('kei_boss');
    const e=await this.spawnBoss(def,arisu.pos.clone().add(V3(7,0,7)));
    this.entities.push(e); this.entGroup.add(e.group); this.bosses.push(e); e.group.position.copy(e.pos);
    this.spawnParticles(e.pos.clone().setY(e.pos.y+1),0xffd76e,50,8,0.8);
    this.onHudText('⚠ TENDOU KEI вступила в бой! Двойной рейд! ⚠','boss');
    sfx.boom(true);
  }
  async spawnMinion(owner,charId,count=1){
    for(let n=0;n<count;n++){
      const mins=this.entities.filter(x=>x.isMinionOf===owner.id&&x.alive).length;
      if(mins>=5) return;
      const r={ name:(owner.bossDef.id==='malkuth'?'Midrash':'Страж'), charId:charId||'shiroko', team:99, bot:true, difficulty:1 };
      const e=await this.spawnEntity(r,this.map,formatById('1v1'));
      e.isMinionOf=owner.id; e.isSummon=true;
      const px=clamp(owner.pos.x+rand(-5,5),-this.map.size/2+3,this.map.size/2-3);
      const pz=clamp(owner.pos.z+rand(-5,5),-this.map.size/2+3,this.map.size/2-3);
      e.pos.set(px,this.groundHeightAt(px,pz,1e9),pz);
      e.group.position.copy(e.pos);
      this.entities.push(e); this.entGroup.add(e.group);
      this.spawnParticles(e.pos.clone().setY(e.pos.y+1),0xffffff,16,4,0.5);
    }
  }
  onBossDown(e){
    const def=e.bossDef;
    const c=e.pos.clone().setY(e.pos.y+e.hitH1*0.5);
    this.spawnParticles(c,0xffffff,60,13,1.1);
    this.spawnParticles(c,new THREE.Color(def.accent).getHex(),50,10,0.9);
    this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.3),0xffd76e,e.hitR*3.2,0.8);
    this.flash(c,0xffcc66,60); sfx.boom(true);
    e.group.visible=false;
    try{ if(def.id==='decagrammaton') localStorage.setItem('as_kill_decagram','1'); }catch(err){}
    if(e.bossKind==='arisu'&&!e.bossState.keiSpawned){
      e.bossState.keiSpawned=true;
      this.later(()=>this.spawnKeiPhase(e),0.2);
      return;
    }
    if(this.cfg.mode==='bossrush'){
      this.rushDoneNames.push(def.name);
      if(this.rushIdx>=RUSH_ORDER.length-1){
        try{ localStorage.setItem('as_unlock_secret','1'); }catch(err){}
        this.finishBossRun(true); return;
      }
      this.rushIdx++;
      const nd=bossById(RUSH_ORDER[this.rushIdx]);
      this.onHudText(`☠ ${def.name} повержен! Следующий: ${nd.name} (${this.rushIdx+1}/${RUSH_ORDER.length})`,'boss');
      if(this.local&&this.local.alive){
        this.local.hp=Math.min(this.local.maxHp,this.local.hp+this.local.maxHp*0.5);
        this.local.shield=Math.min(80,this.local.shield+40); this.local.shieldT=5;
      }
      this.later(async()=>{
        if(this.over) return;
        const ne=await this.spawnBoss(nd);
        this.entities.push(ne); this.entGroup.add(ne.group); this.bosses.push(ne);
        ne.group.position.copy(ne.pos);
        this.spawnParticles(ne.pos.clone().setY(ne.pos.y+ne.hitH1*0.5),new THREE.Color(nd.accent).getHex(),44,9,0.9);
        this.onHudText(`${nd.name.toUpperCase()} · ${this.bossDiff.name} ×${this.bossDiff.score}`,'boss');
        sfx.boom(true);
      },2.6);
    } else {
      if(this.bosses.every(b=>!b.alive)) this.finishBossRun(true);
    }
  }
  finishBossRun(victory){
    if(this.over) return;
    const diff=this.bossDiff;
    const timeSec=Math.round(this.modeTime||this.time||0);
    const base=Math.max(0,Math.round((this.bossScore||0)-(this.bossDeaths||0)*1500));
    const total=Math.round(base*diff.score);
    const rank=total>=1500000?'SSS':total>=700000?'SS':total>=350000?'S':total>=180000?'A':total>=80000?'B':total>=30000?'C':'D';
    let isBest=false;
    try{
      const key=this.cfg.mode==='bossrush'? `as_best_rush_${diff.id}` : `as_best_${this.cfg.bossId||'boss'}_${diff.id}`;
      const prev=parseInt(localStorage.getItem(key)||'0');
      if(total>prev){ localStorage.setItem(key,''+total); isBest=total>0; }
      if(victory&&this.cfg.mode==='boss') localStorage.setItem('as_unlock_secret',localStorage.getItem('as_unlock_secret')||'');
    }catch(err){}
    this.bossResult={ victory, base, mult:diff.score, diffName:diff.name, total, rank,
      deaths:this.bossDeaths||0, timeSec, isBest,
      killed:this.rushDoneNames.length? this.rushDoneNames.join(' · ') : (bossById(this.cfg.bossId||'binah').name||'') };
    this.endMatch(victory? `ПОБЕДА! Рейд пройден · Ранг ${rank}` : 'Рейд провален');
  }
  later(fn,delay){ this.bossTimers.push({ at:this.time+delay, fn }); }
  bossMuzzle(e){
    const c=e.pos.clone(); c.y+=e.hitH1*0.55;
    return c.addScaledVector(V3(-Math.sin(e.yaw),0,-Math.cos(e.yaw)),e.hitR*0.7);
  }
  bossAim(e,target,leadK=0.35){
    const from=this.bossMuzzle(e);
    const tp=target.pos.clone().setY(target.pos.y+1.1);
    if(target.vel) tp.addScaledVector(target.vel,leadK*tp.distanceTo(from)/42);
    return { from, dir:tp.sub(from).normalize() };
  }
  bossShoot(e,from,dir,o={}){
    const w={ type:o.type||'proj', dmg:(o.dmg||20)*this.bossDiff.dmg, aoe:o.aoe||0, projSpeed:o.speed||34 };
    this.spawnProjectile(e,from.clone(),dir.clone().multiplyScalar(o.speed||34),w,o.homing||null);
  }
  bossSlam(e,x,z,dmg,aoe,delay=0.9){
    const y=this.groundHeightAt(x,z,1e9);
    const p=V3(x,y+0.5,z);
    this.spawnRingFx(p.clone(),new THREE.Color(e.bossDef.accent).getHex(),aoe,delay);
    this.later(()=>{ if(e.alive) this.explodeAt(p.clone(),e,dmg,aoe,e.bossDef.accent); },delay);
  }
  spawnBlackhole(e,pos){
    const g=new THREE.Group();
    const core=new THREE.Mesh(new THREE.SphereGeometry(0.55,18,12),new THREE.MeshBasicMaterial({color:0x050208}));
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.05,0.09,8,28),new THREE.MeshBasicMaterial({color:new THREE.Color(e.bossDef.accent)}));
    ring.rotation.x=Math.PI/2.4; g.add(core); g.add(ring); g.position.copy(pos);
    this.scene.add(g);
    this.blackholes.push({ pos:pos.clone(), t:2.8, dmg:26*this.bossDiff.dmg, owner:e, mesh:g });
  }
  bossPlayClip(e,sub){
    if(!e.actions||!Object.keys(e.actions).length) return;
    const k=Object.keys(e.actions).find(n=>n.toLowerCase().includes(sub));
    if(!k) return;
    const act=e.actions[k];
    e.bossState.attackAct=act; e.bossState.attackUntil=this.time+0.9;
    if(e.curAnim&&e.curAnim!==act) e.curAnim.fadeOut(0.1);
    act.reset().fadeIn(0.08).play(); e.curAnim=act;
  }
  bossAnim(e,dt){
    if(!e.mixer||!e.actions||!Object.keys(e.actions).length) return;
    let want=null;
    const find=(subs)=>{ for(const s of subs){ const k=Object.keys(e.actions).find(n=>n.toLowerCase().includes(s)); if(k) return e.actions[k]; } return null; };
    if(e.bossState.attackUntil&&this.time<e.bossState.attackUntil) want=e.bossState.attackAct;
    if(!want){
      const sp=Math.hypot(e.vel.x,e.vel.z);
      want=(e.bossKind==='arisu'||e.bossKind==='kei')
        ? (find(['formation_idle','idle'])||find(['move','walk']))
        : (sp>0.9? (find(['move_ing','move','walk','run'])||find(['idle'])) : (find(['idle'])||find(['move_ing','move'])));
    }
    if(want&&want!==e.curAnim){
      if(e.curAnim) e.curAnim.fadeOut(0.18);
      want.reset().fadeIn(0.18).play(); e.curAnim=want;
    }
  }
  bossAttack(e,kind,target){
    const def=e.bossDef, st=e.bossState, diff=this.bossDiff;
    const aliveT=()=>target&&target.alive;
    switch(kind){
      case 'volley': case 'keiVolley': {
        const n=kind==='keiVolley'? 8 : 4+e.bossPhase*2;
        const step=kind==='keiVolley'? 0.07 : 0.13;
        const dmg=kind==='keiVolley'? 11 : 20;
        const speed=kind==='keiVolley'? 46 : 36;
        for(let i=0;i<n;i++) this.later(()=>{ if(!e.alive||!aliveT()) return;
          const a=this.bossAim(e,target,0.3);
          const d=a.dir.clone(); d.x+=rand(-0.05,0.05); d.y+=rand(-0.04,0.04); d.normalize();
          this.bossShoot(e,a.from,d,{ dmg, speed }); }, i*step);
        this.bossPlayClip(e,'normal_attack'); break; }
      case 'shards': {
        const a0=this.bossAim(e,target,0.25);
        for(let i=-4;i<=4;i++){ const base=Math.atan2(a0.dir.x,a0.dir.z)+i*0.09;
          const d=V3(Math.sin(base),-0.05,Math.cos(base)).normalize();
          d.y+=rand(-0.03,0.03); d.normalize();
          this.bossShoot(e,a0.from,d,{ dmg:15, speed:32 }); }
        this.bossPlayClip(e,'normal_attack'); break; }
      case 'missiles': {
        for(let i=0;i<4;i++) this.later(()=>{ if(!e.alive||!aliveT()) return;
          const from=this.bossMuzzle(e); from.y+=1.6;
          const d=V3(rand(-0.5,0.5),0.75,rand(-0.5,0.5)).normalize();
          this.bossShoot(e,from,d,{ type:'expl', dmg:26, aoe:2.6, speed:25, homing:target }); }, i*0.18);
        this.bossPlayClip(e,'exs'); break; }
      case 'arisuBeam': {
        this.bossPlayClip(e,'exs');
        for(let i=0;i<3;i++) this.later(()=>{ if(!e.alive||!aliveT()) return;
          const from=this.bossMuzzle(e);
          const tp=target.pos.clone().setY(target.pos.y+1.1);
          const dir=tp.clone().sub(from); const len=dir.length(); dir.normalize();
          const wallT=this.rayWall(from,dir,Math.max(len,len+4));
          const end=from.clone().addScaledVector(dir,Math.min(len,wallT));
          this.spawnBeamFx(from,end,0.42,def.accent,0.22);
          this.flash(tp,0x66d9ff,20); sfx.shot('beam');
          for(const en of this.entities){ if(en.isBoss||!en.alive||en.team===99) continue;
            const c=en.pos.clone().setY(en.pos.y+1); const rel=c.clone().sub(from);
            const tt=rel.dot(dir); if(tt<0||tt>len+1) continue;
            const perp=c.clone().sub(from.clone().addScaledVector(dir,tt));
            if(perp.length()<1.25) this.applyDamage(en,26*diff.dmg,e,false); } }, i*0.5);
        break; }
      case 'rail': {
        st.rail=true; this.bossPlayClip(e,'normal_attack');
        this.later(()=>{ st.rail=null; if(!e.alive||!aliveT()) return;
          const from=this.bossMuzzle(e);
          const tp=target.pos.clone().setY(target.pos.y+1);
          if(this.losBlocked(from,tp)) return;
          this.spawnBeamFx(from,tp,0.4,def.accent,0.25);
          this.flash(tp,0xffcc66,22); sfx.shot('beam');
          this.applyDamage(target,30*diff.dmg,e,false); },0.8);
        break; }
      case 'curtain': {
        const a0=this.bossAim(e,target,0.1);
        const baseA=Math.atan2(a0.dir.x,a0.dir.z);
        for(let i=0;i<13;i++){ const a=baseA+(i-6)*0.085;
          const d=V3(Math.sin(a),-0.03,Math.cos(a)).normalize();
          this.bossShoot(e,a0.from,d,{ dmg:14, speed:30 }); }
        this.bossPlayClip(e,'normal_attack'); break; }
      case 'spiral': {
        st.spiralUntil=this.time+2.6; st.spiralA=rand(Math.PI*2); st.spiralT=0;
        this.bossPlayClip(e,'exs'); break; }
      case 'emp': {
        this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.4),0x9fe8ff,e.hitR*4.5,0.7);
        this.spawnParticles(e.pos.clone().setY(e.pos.y+e.hitH1*0.5),0x9fe8ff,40,9,0.7);
        sfx.boom(true);
        for(const en of this.entities){ if(en.isBoss||!en.alive||en.team===99) continue;
          if(en.pos.distanceTo(e.pos)<16){ en.slowT=2.6; this.applyDamage(en,12*diff.dmg,e,false); } }
        this.bossPlayClip(e,'exs'); break; }
      case 'flame': {
        st.flameUntil=this.time+1.3; st.flameTick=0;
        this.bossPlayClip(e,'normal_attack'); break; }
      case 'charge': {
        st.charge={ x:target.pos.x, z:target.pos.z, until:this.time+1.7, hit:new Set() };
        this.bossPlayClip(e,'move_start'); break; }
      case 'slam': {
        this.bossSlam(e,target.pos.x,target.pos.z,34*diff.dmg,3.4,0.95);
        this.bossPlayClip(e,'normal_attack'); break; }
      case 'frostRain': {
        for(let i=0;i<6;i++){ const a=rand(Math.PI*2), r=rand(0,7.5);
          this.later(()=>{ if(e.alive) this.bossSlam(e,target.pos.x+Math.cos(a)*r,target.pos.z+Math.sin(a)*r,20*diff.dmg,2.4,0.75); }, i*0.16); }
        this.bossPlayClip(e,'exs'); break; }
      case 'rain': {
        for(let i=0;i<8;i++){ const a=rand(Math.PI*2), r=rand(0,9);
          this.later(()=>{ if(e.alive) this.bossSlam(e,target.pos.x+Math.cos(a)*r,target.pos.z+Math.sin(a)*r,24*diff.dmg,3.0,0.8); }, i*0.18); }
        this.bossPlayClip(e,'exs'); break; }
      case 'gravity': case 'blackhole': {
        this.spawnBlackhole(e,target.pos.clone().setY(target.pos.y+1.6));
        const a0=this.bossAim(e,target,0.2);
        for(let i=0;i<3;i++){ const d=a0.dir.clone(); d.x+=rand(-0.12,0.12); d.z+=rand(-0.12,0.12); d.normalize();
          this.bossShoot(e,a0.from,d,{ dmg:16, speed:24 }); }
        this.bossPlayClip(e,'exs'); break; }
      case 'beam': case 'voidBeam': {
        const from=this.bossMuzzle(e);
        const yaw0=Math.atan2(-(target.pos.x-from.x),-(target.pos.z-from.z));
        st.beam={ t0:this.time, dur:2.1, teleUntil:this.time+0.7, until:this.time+2.1,
          yaw0, sign:Math.random()<0.5?-1:1, sweep:0.85,
          pitchDrop:clamp((target.pos.y+1)-from.y,-7,2), nextHit:0, deep:kind==='voidBeam' };
        this.bossPlayClip(e,'exs'); break; }
      case 'blink': {
        this.spawnParticles(e.pos.clone().setY(e.pos.y+e.hitH1*0.5),def.accent,30,7,0.6);
        e.orbitA+=rand(2.4,4.4);
        const range=def.range||20, hl=this.map.size/2-3;
        const nx=clamp(target.pos.x+Math.cos(e.orbitA)*range,-hl,hl);
        const nz=clamp(target.pos.z+Math.sin(e.orbitA)*range,-hl,hl);
        e.pos.set(nx,this.groundHeightAt(nx,nz,1e9)+(def.hover||1.8),nz);
        this.spawnParticles(e.pos.clone().setY(e.pos.y+e.hitH1*0.5),def.accent,30,7,0.6);
        sfx.dash(); break; }
      case 'summon': case 'split': {
        const chars=['shiroko','hoshino','yuuka','mika','serika'];
        const n=kind==='split'? 3 : 2;
        for(let i=0;i<n;i++) this.spawnMinion(e,chars[(Math.random()*chars.length)|0],1);
        this.bossPlayClip(e,'exs'); break; }
      case 'drones': case 'keiDrones': {
        this.spawnMinion(e,'shiroko',kind==='keiDrones'?2:2);
        this.bossPlayClip(e,'exs'); break; }
      case 'midrash': {
        const chars=['hoshino','yuuka','mika','serika'];
        for(const c of chars) this.spawnMinion(e,c,1);
        this.onHudText('MIDRASH ПРИБЫЛИ! Броня Malkuth усилена — разбей их всех!','boss');
        this.bossPlayClip(e,'exs'); break; }
      case 'bombard': {
        st.bombardUntil=this.time+3.2; st.bombardDone=true; st.bombardT=0;
        e.invulnT=Math.max(e.invulnT,3.2);
        this.onHudText('MALKUTH ВЗЛЕТАЕТ! Бомбардировка — не стой на месте!','boss');
        sfx.boom(true);
        this.bossPlayClip(e,'exs'); break; }
      default: {
        const a=this.bossAim(e,target,0.3);
        this.bossShoot(e,a.from,a.dir,{ dmg:20, speed:36 }); }
    }
  }
  bossStatesTick(e,dt,target){
    const st=e.bossState, def=e.bossDef;
    if(st.spiralUntil&&this.time<st.spiralUntil){
      st.spiralT=(st.spiralT||0)-dt;
      if(st.spiralT<=0){ st.spiralT=0.09; st.spiralA=(st.spiralA||0)+0.55;
        const from=this.bossMuzzle(e);
        for(const off of [0,Math.PI]){
          const d=V3(Math.cos(st.spiralA+off),-0.1,Math.sin(st.spiralA+off)).normalize();
          this.bossShoot(e,from,d,{ dmg:11, speed:25 }); } }
    }
    if(st.beam){
      const b=st.beam;
      const t01=clamp((this.time-b.t0)/b.dur,0,1);
      const yaw=b.yaw0+b.sign*t01*b.sweep;
      const from=this.bossMuzzle(e);
      const dir=V3(-Math.sin(yaw),0,-Math.cos(yaw));
      const end=from.clone().addScaledVector(dir,48); end.y=from.y+b.pitchDrop;
      const tele=this.time<b.teleUntil;
      this.spawnBeamFx(from,end,tele?0.09:0.5,0xa06bff,0.08);
      if(b.deep) for(const off of [-1.4,1.4]){
        const perp=V3(-dir.z,0,dir.x);
        this.spawnBeamFx(from.clone().addScaledVector(perp,off),end.clone().addScaledVector(perp,off),tele?0.07:0.32,def.accent,0.08); }
      if(!tele&&this.time>=b.nextHit){
        b.nextHit=this.time+0.22;
        const seg=end.clone().sub(from); const segLen=seg.length(); const segDir=seg.clone().normalize();
        for(const en of this.entities){ if(en.isBoss||!en.alive||en.team===99) continue;
          const c=en.pos.clone().setY(en.pos.y+1);
          const tt=clamp(c.clone().sub(from).dot(segDir),0,segLen);
          if(c.distanceTo(from.clone().addScaledVector(segDir,tt))<1.05)
            this.applyDamage(en,13*this.bossDiff.dmg,e,false); }
      }
      if(this.time>b.until) st.beam=null;
    }
    if(st.flameUntil&&this.time<st.flameUntil&&target&&target.alive){
      const from=this.bossMuzzle(e);
      const tp=target.pos.clone().setY(target.pos.y+1);
      const dir=tp.clone().sub(from); const len=Math.min(dir.length(),13); dir.normalize();
      const grow=clamp(1-(st.flameUntil-this.time)/1.3,0.25,1);
      this.spawnBeamFx(from,from.clone().addScaledVector(dir,len),0.35+0.85*grow,0xff8a3c,0.09);
      st.flameTick=(st.flameTick||0)-dt;
      if(st.flameTick<=0){ st.flameTick=0.2;
        for(const en of this.entities){ if(en.isBoss||!en.alive||en.team===99) continue;
          const c=en.pos.clone().setY(en.pos.y+1);
          const tt=c.clone().sub(from).dot(dir);
          if(tt>0&&tt<len){
            const perp=c.clone().sub(from.clone().addScaledVector(dir,tt));
            if(perp.length()<1.7) this.applyDamage(en,9*this.bossDiff.dmg,e,false); } } }
    }
    if(st.rail&&target&&target.alive){
      const from=this.bossMuzzle(e);
      this.spawnBeamFx(from,target.pos.clone().setY(target.pos.y+1),0.08,def.accent,0.06);
    }
    if(st.charge&&this.time<st.charge.until){
      for(const en of this.entities){ if(en.isBoss||!en.alive||en.team===99) continue;
        if(st.charge.hit.has(en.id)) continue;
        if(Math.hypot(en.pos.x-e.pos.x,en.pos.z-e.pos.z)<e.hitR+1.2&&Math.abs(en.pos.y-e.pos.y)<e.hitH1+1){
          st.charge.hit.add(en.id);
          const d=en.pos.clone().sub(e.pos); d.y=0; d.normalize();
          en.vel.x+=d.x*15; en.vel.z+=d.z*15; en.vel.y+=6; en.grounded=false;
          this.applyDamage(en,22*this.bossDiff.dmg,e,false); sfx.boom(false); } }
    }
    if(st.bombardUntil&&this.time<st.bombardUntil&&target&&target.alive){
      st.bombardT=(st.bombardT||0)-dt;
      if(st.bombardT<=0){ st.bombardT=0.32;
        const px=target.pos.x+rand(-8,8), pz=target.pos.z+rand(-8,8);
        const py=this.groundHeightAt(px,pz,1e9);
        const p=V3(px,py+0.4,pz);
        this.spawnRingFx(p.clone(),new THREE.Color(def.accent).getHex(),3,0.35);
        this.later(()=>{ if(e.alive) this.explodeAt(p.clone(),e,20*this.bossDiff.dmg,2.9,def.accent); },0.35); }
    }
    if(def.id==='malkuth'){
      const mins=this.entities.filter(x=>x.isMinionOf===e.id&&x.alive).length;
      if(mins>0) st.hadMidrash=true;
      if(st.hadMidrash&&mins===0&&this.time>(st.groggyEnd||0)){
        st.hadMidrash=false; st.groggyEnd=this.time+5;
        this.onHudText('MIDRASH УНИЧТОЖЕНЫ! MALKUTH ОГЛУШЛЁН — АТАКУЙ!','boss');
        sfx.exReady();
        this.spawnParticles(e.pos.clone().setY(e.pos.y+2),0xffd76e,60,8,0.8);
      }
    }
    if(e.bossKind==='ohr'&&target&&this.time>(st.nextBlink||0)){
      st.nextBlink=this.time+rand(4.5,7.5);
      this.bossAttack(e,'blink',target);
    }
    if(e.bossKind==='sof'){
      for(const b of this.bosses) if(b!==e&&b.alive)
        b.hp=Math.min(b.maxHp,b.hp+b.maxHp*0.008*dt);
    }
  }
  updateBosses(dt){
    for(let i=this.bossTimers.length-1;i>=0;i--){
      const t=this.bossTimers[i];
      if(this.time>=t.at){ this.bossTimers.splice(i,1); try{ t.fn(); }catch(err){ console.warn('boss timer',err); } }
    }
    for(let i=this.blackholes.length-1;i>=0;i--){
      const h=this.blackholes[i]; h.t-=dt;
      h.mesh.rotation.y+=dt*7; h.mesh.rotation.x+=dt*3.5;
      for(const en of this.entities){ if(en.isBoss||!en.alive) continue;
        const d=en.pos.distanceTo(h.pos);
        if(d<8.5&&d>0.05){ const dir=h.pos.clone().sub(en.pos); dir.y*=0.25; dir.normalize();
          const pull=(1-d/8.5)*34*dt;
          en.vel.x+=dir.x*pull; en.vel.z+=dir.z*pull; en.vel.y+=pull*0.35; } }
      if(h.t<=0){ this.scene.remove(h.mesh); this.blackholes.splice(i,1);
        this.explodeAt(h.pos.clone(),h.owner,h.dmg,3.4,0x8a5cff); }
    }
    if(this.freezeAll){ for(const e of this.bosses) if(e.alive&&e.mixer) e.mixer.update(dt); return; }
    const diff=this.bossDiff;
    for(const e of this.bosses){
      if(!e.alive) continue;
      if(e.mixer) e.mixer.update(dt);
      let target=null,bd=1e9;
      for(const en of this.entities){
        if(en.isBoss||!en.alive||en.team===99) continue;
        const d=en.pos.distanceTo(e.pos); if(d<bd){ bd=d; target=en; }
      }
      const def=e.bossDef, st=e.bossState;
      const frac=e.hp/e.maxHp;
      const ph=frac>0.66?1:frac>0.33?2:3;
      if(ph!==e.bossPhase){
        e.bossPhase=ph;
        this.onHudText(`⚠ ${def.name} — ФАЗА ${ph===2?'II':ph===3?'III · ЯРОСТЬ!':'I'}!`,'boss');
        this.spawnParticles(e.pos.clone().setY(e.pos.y+e.hitH1*0.5),0xff5f5f,50,10,0.9);
        this.spawnRingFx(e.pos.clone().setY(e.pos.y+0.3),0xff5f5f,e.hitR*3,0.7);
        sfx.boom(true);
        if(e.bossKind==='arisu'&&ph>=2&&!st.keiSpawned){ st.keiSpawned=true; this.spawnKeiPhase(e); }
        if(def.id==='malkuth'&&ph===3&&!st.bombardDone){ st.bombardDone=true; this.bossAttack(e,'bombard',target); }
      }
      e.orbitA+=dt*(0.09+0.05*ph);
      let mx=e.pos.x, my=e.pos.y, mz=e.pos.z;
      if(target){
        const range=def.range||20;
        mx=target.pos.x+Math.cos(e.orbitA)*range;
        mz=target.pos.z+Math.sin(e.orbitA)*range;
        const hl=this.map.size/2-3; mx=clamp(mx,-hl,hl); mz=clamp(mz,-hl,hl);
        my=this.groundHeightAt(mx,mz,1e9)+(def.hover||1.2)+Math.sin(this.time*1.8+e.orbitA*9)*0.3;
        if(st.bombardUntil&&this.time<st.bombardUntil) my+=8.5;
      }
      let spd=(def.moveSpeed||3)*(ph===3?1.35:ph===2?1.15:1);
      if(st.charge&&this.time<st.charge.until){ spd*=3.6; mx=st.charge.x; mz=st.charge.z; my=e.pos.y; }
      const dx=mx-e.pos.x, dy=my-e.pos.y, dz=mz-e.pos.z, dl=Math.hypot(dx,dy,dz)||1;
      const step=Math.min(dl,spd*dt);
      e.pos.x+=dx/dl*step; e.pos.y+=dy/dl*step; e.pos.z+=dz/dl*step;
      e.vel.set(dx/dl*spd,dy/dl*spd,dz/dl*spd);
      if(target){
        const wantYaw=Math.atan2(-(target.pos.x-e.pos.x),-(target.pos.z-e.pos.z));
        let dyw=wantYaw-e.yaw; while(dyw>Math.PI)dyw-=2*Math.PI; while(dyw<-Math.PI)dyw+=2*Math.PI;
        e.yaw+=clamp(dyw,-2.6*dt,2.6*dt);
      }
      if(e.modelRoot&&e.modelRoot.userData.spinParts)
        for(const p of e.modelRoot.userData.spinParts) p.rotation.y+=dt*(p.name==='__star'?0.9:1.5);
      if(e.modelRoot&&e.modelRoot.userData.floatG)
        e.modelRoot.userData.floatG.position.y=Math.sin(this.time*2.1+e.orbitA*9)*0.13;
      e.bossCd-=dt;
      const groggy=this.time<(st.groggyEnd||0);
      if(target&&e.bossCd<=0&&!groggy&&!(st.bombardUntil&&this.time<st.bombardUntil)){
        const pool=def.attacks&&def.attacks.length?def.attacks:['volley'];
        const list=ph===1?pool.slice(0,Math.min(2,pool.length)):pool;
        this.bossAttack(e,list[(Math.random()*list.length)|0],target);
        e.bossCd=rand(2.1,3.3)*diff.cd*(ph===3?0.72:ph===2?0.88:1);
      }
      this.bossStatesTick(e,dt,target);
      this.bossAnim(e,dt);
    }
  }
  debugSetCam(x,y,z,yaw,pitch){ this.dbgCam={x,y,z,yaw,pitch};
    this.camera.position.set(x,y,z); this.camera.rotation.order='YXZ'; this.camera.rotation.y=yaw; this.camera.rotation.x=pitch; }
  debugShootLocal(){ if(this.local){ this.local.energy=100; this.useEX(this.local); } }
}
