import * as THREE from 'three';

// Лёгкие процедурныe эффекты: частицы, трассеры, лучи, взрывы, кольца.
export class FX {
  constructor(scene){
    this.scene=scene;
    this.particles=[]; this.tracers=[]; this.beams=[]; this.rings=[]; this.flashes=[];
    this.pointsPool=[];
    // Единый Points-пул на 4000 частиц
    const MAX=4000;
    this.MAX=MAX;
    const pos=new Float32Array(MAX*3), col=new Float32Array(MAX*3), siz=new Float32Array(MAX);
    for(let i=0;i<MAX;i++){ pos[i*3+1]=-999; }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
    geo.setAttribute('color', new THREE.BufferAttribute(col,3));
    geo.setAttribute('size', new THREE.BufferAttribute(siz,1));
    const mat=new THREE.ShaderMaterial({
      transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, vertexColors:true,
      uniforms:{},
      vertexShader:`attribute float size; varying vec3 vC; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*(220.0/max(1.0,-mv.z)); gl_Position=projectionMatrix*mv; }`,
      fragmentShader:`varying vec3 vC; void main(){ vec2 uv=gl_PointCoord-0.5; float d=length(uv); float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(vC,a); }`
    });
    this.points=new THREE.Points(geo,mat); this.points.frustumCulled=false;
    this.pData=[]; for(let i=0;i<MAX;i++) this.pData.push({life:0,max:1,vx:0,vy:0,vz:0,g:0,size:1});
    this.pCursor=0;
    scene.add(this.points);
    const cGeo=new THREE.CylinderGeometry(1,1,1,8,1,true); cGeo.rotateX(Math.PI/2); cGeo.translate(0,0,0.5);
    this.cylGeo=cGeo;
    const sph=new THREE.SphereGeometry(1,18,14);
    this.flashGeo=sph;
  }
  burst(p, color, count=14, speed=6, life=0.5, size=0.16, gravity=-9, spreadUp=0.3){
    const posAttr=this.points.geometry.attributes.position, colAttr=this.points.geometry.attributes.color, sizAttr=this.points.geometry.attributes.size;
    const c=new THREE.Color(color);
    for(let k=0;k<count;k++){
      const i=this.pCursor; this.pCursor=(this.pCursor+1)%this.MAX;
      const th=Math.random()*Math.PI*2, ph=Math.acos(2*Math.random()-1), sp=speed*(0.3+Math.random()*0.9);
      const d=this.pData[i];
      d.life=d.max=life*(0.5+Math.random()*0.8); d.g=gravity; d.size=size*(0.6+Math.random());
      d.vx=Math.sin(ph)*Math.cos(th)*sp; d.vz=Math.sin(ph)*Math.sin(th)*sp; d.vy=Math.cos(ph)*sp+speed*spreadUp*Math.random();
      posAttr.setXYZ(i,p.x,p.y,p.z);
      const jitter=0.75+Math.random()*0.45;
      colAttr.setXYZ(i,c.r*jitter,c.g*jitter,c.b*jitter);
      sizAttr.setX(i,d.size);
    }
    posAttr.needsUpdate=true; colAttr.needsUpdate=true; sizAttr.needsUpdate=true;
  }
  trail(p,color,count=4,speed=1.2,life=0.35,size=0.14){
    this.burst(p,color,count,speed,life,size,2,0);
  }
  tracer(a,b,color,width=0.05,life=0.09){
    const dir=new THREE.Vector3().subVectors(b,a); const len=dir.length(); if(len<0.05) return;
    const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.9, blending:THREE.AdditiveBlending, depthWrite:false});
    const m=new THREE.Mesh(this.cylGeo,mat);
    m.position.copy(a); m.lookAt(b);
    m.scale.set(width,width,len);
    this.scene.add(m);
    this.tracers.push({m,life,max:life});
  }
  beam(a,b,color,width=0.4,life=0.25){
    const dir=new THREE.Vector3().subVectors(b,a); const len=dir.length(); if(len<0.05) return;
    const grp=new THREE.Group();
    const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.85, blending:THREE.AdditiveBlending, depthWrite:false});
    const core=new THREE.Mesh(this.cylGeo,new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:0.95, blending:THREE.AdditiveBlending, depthWrite:false}));
    const outer=new THREE.Mesh(this.cylGeo,mat);
    outer.scale.set(width,width,len); core.scale.set(width*0.4,width*0.4,len);
    grp.add(outer,core); grp.position.copy(a); grp.lookAt(b);
    this.scene.add(grp);
    this.beams.push({m:grp,life,max:life, mats:[mat,core.material]});
  }
  // Постоянный луч (ульт Арису) — создаётся один раз, обновляется каждый кадр
  makeBeam(color=0x6fd3ff){
    const grp=new THREE.Group();
    const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.7, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide});
    const core=new THREE.Mesh(this.cylGeo,new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:0.95, blending:THREE.AdditiveBlending, depthWrite:false}));
    const outer=new THREE.Mesh(this.cylGeo,mat);
    grp.add(outer,core); grp.visible=false; this.scene.add(grp);
    return {grp, outer, core, set(a,b,w){
      const len=a.distanceTo(b); grp.position.copy(a); grp.lookAt(b);
      outer.scale.set(w,w,len); core.scale.set(w*0.38,w*0.38,len); grp.visible=true;
    }, hide(){ grp.visible=false; }};
  }
  ring(p,color=0xffffff,maxR=4,life=0.45){
    const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.9, blending:THREE.AdditiveBlending, depthWrite:false, side:THREE.DoubleSide});
    const m=new THREE.Mesh(new THREE.RingGeometry(0.85,1,40),mat);
    m.rotation.x=-Math.PI/2; m.position.copy(p); m.position.y+=0.15;
    this.scene.add(m); this.rings.push({m,life,max:life,maxR});
  }
  flash(p,color=0xffaa33,radius=3,life=0.22){
    const mat=new THREE.MeshBasicMaterial({color, transparent:true, opacity:0.95, blending:THREE.AdditiveBlending, depthWrite:false});
    const m=new THREE.Mesh(this.flashGeo,mat); m.position.copy(p); this.scene.add(m);
    this.flashes.push({m,life,max:life,radius});
    const L=new THREE.PointLight(color, 60, 18, 1.8); L.position.copy(p); this.scene.add(L);
    this.flashes[this.flashes.length-1].light=L;
  }
  explosion(p,color=0xff9a3d,radius=4,big=false){
    this.flash(p,color,radius*0.9,big?0.35:0.22);
    this.burst(p,0xffdd88,big?42:24, radius*2.2, 0.55,0.22,-6);
    this.burst(p,color,big?36:18, radius*1.4, 0.8,0.28,-4);
    this.burst(p,0x555566,big?18:10, radius*0.7, 1.0,0.4,3);
    this.ring(p,color,radius*1.6,0.4);
  }
  healSparkle(p){
    this.burst(p,0x7dff9a,16,2.5,0.7,0.16,5,0.8);
  }
  update(dt){
    // particles
    const posAttr=this.points.geometry.attributes.position, sizAttr=this.points.geometry.attributes.size;
    let any=false;
    for(let i=0;i<this.MAX;i++){
      const d=this.pData[i]; if(d.life<=0) continue; any=true;
      d.life-=dt;
      if(d.life<=0){ posAttr.setY(i,-999); sizAttr.setX(i,0); continue; }
      d.vy+=d.g*dt;
      posAttr.setXYZ(i, posAttr.getX(i)+d.vx*dt, posAttr.getY(i)+d.vy*dt, posAttr.getZ(i)+d.vz*dt);
      if(posAttr.getY(i)<0.05 && d.vy<0){ posAttr.setY(i,0.05); d.vy*=-0.4; d.vx*=0.7; d.vz*=0.7; }
      sizAttr.setX(i, d.size*Math.max(0.15,d.life/d.max));
    }
    if(any){ posAttr.needsUpdate=true; sizAttr.needsUpdate=true; }
    for(let i=this.tracers.length-1;i>=0;i--){ const t=this.tracers[i]; t.life-=dt; const k=Math.max(0,t.life/t.max); t.m.material.opacity=0.9*k; if(t.life<=0){ this.scene.remove(t.m); t.m.material.dispose(); this.tracers.splice(i,1);} }
    for(let i=this.beams.length-1;i>=0;i--){ const t=this.beams[i]; t.life-=dt; const k=Math.max(0,t.life/t.max); t.mats.forEach(m=>m.opacity=0.85*k); if(t.life<=0){ this.scene.remove(t.m); t.mats.forEach(m=>m.dispose()); this.beams.splice(i,1);} }
    for(let i=this.rings.length-1;i>=0;i--){ const t=this.rings[i]; t.life-=dt; const k=1-Math.max(0,t.life/t.max); const s=0.2+t.maxR*k; t.m.scale.set(s,s,s); t.m.material.opacity=0.9*(1-k); if(t.life<=0){ this.scene.remove(t.m); t.m.geometry.dispose(); t.m.material.dispose(); this.rings.splice(i,1);} }
    for(let i=this.flashes.length-1;i>=0;i--){ const t=this.flashes[i]; t.life-=dt; const k=Math.max(0,t.life/t.max); const s=t.radius*(1.4-0.4*k); t.m.scale.set(s,s,s); t.m.material.opacity=0.95*k; if(t.light) t.light.intensity=60*k; if(t.life<=0){ this.scene.remove(t.m); if(t.light) this.scene.remove(t.light); t.m.material.dispose(); this.flashes.splice(i,1);} }
  }
  clear(){
    [...this.tracers,...this.beams,...this.rings,...this.flashes].forEach(t=>{ try{this.scene.remove(t.m);}catch(e){} });
    this.tracers.length=this.beams.length=this.rings.length=this.flashes.length=0;
    const posAttr=this.points.geometry.attributes.position;
    for(let i=0;i<this.MAX;i++){ this.pData[i].life=0; posAttr.setY(i,-999); }
    posAttr.needsUpdate=true;
  }
}
