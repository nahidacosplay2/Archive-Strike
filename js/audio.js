// Синтезированные звуки и лёгкий чиптюн. Без внешних файлов (кроме джингла Арису).
export class GameAudio {
  constructor(){ this.ctx=null; this.master=null; this.musicGain=null; this.musicTimer=null; this.muted=false; this.started=false; }
  init(){
    if(this.ctx) { if(this.ctx.state==='suspended') this.ctx.resume(); return; }
    try{
      this.ctx = new (window.AudioContext||window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
    }catch(e){ /* no audio */ }
  }
  setMuted(m){ this.muted=m; if(this.master) this.master.gain.value = m?0:0.5; }
  tone(freq, dur=0.12, type='square', vol=0.2, slideTo=null, when=0, dest=null){
    if(!this.ctx||this.muted) return;
    const t=this.ctx.currentTime+when;
    const o=this.ctx.createOscillator(), g=this.ctx.createGain();
    o.type=type; o.frequency.setValueAtTime(freq,t);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo), t+dur);
    g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(g); g.connect(dest||this.master); o.start(t); o.stop(t+dur+0.02);
  }
  noise(dur=0.2, vol=0.3, freq=1200, when=0){
    if(!this.ctx||this.muted) return;
    const t=this.ctx.currentTime+when;
    const len=Math.max(1,(dur*this.ctx.sampleRate)|0);
    const buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate);
    const d=buf.getChannelData(0); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
    const src=this.ctx.createBufferSource(); src.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=freq;
    const g=this.ctx.createGain(); g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  }
  shoot(kind='hitscan', local=true){
    const v=local?0.16:0.06;
    if(kind==='projectile'){ this.tone(300,0.18,'sawtooth',v,90); this.noise(0.12,v,900); }
    else if(kind==='shotgun'){ this.noise(0.18,v+0.05,700); this.tone(140,0.12,'square',v,60); }
    else if(kind==='laser'){ this.tone(880,0.14,'sawtooth',v,220); }
    else if(kind==='rail'){ this.tone(1400,0.16,'sawtooth',v,200); this.noise(0.08,v,2500); }
    else { this.tone(520+Math.random()*120,0.07,'square',v,180); this.noise(0.05,v*0.7,3000); }
  }
  chargeShot(){ this.tone(400,0.25,'sine',0.12,1200); }
  explosion(big=false, local=true){ const v=local?(big?0.5:0.35):0.12; this.noise(big?0.7:0.4,v,big?500:800); this.tone(big?90:120,big?0.6:0.35,'sine',v,35); }
  hit(){ this.tone(900,0.05,'square',0.10,700); }
  kill(){ this.tone(660,0.09,'square',0.16); this.tone(990,0.14,'square',0.16,null,0.07); }
  hurt(){ this.tone(200,0.12,'sawtooth',0.18,90); }
  jump(){ this.tone(300,0.08,'sine',0.07,520); }
  dash(){ this.noise(0.18,0.14,1800); this.tone(500,0.16,'sine',0.08,1100); }
  blink(){ this.tone(1200,0.12,'sine',0.14,300); }
  pickup(){ this.tone(740,0.08,'sine',0.14); this.tone(1100,0.14,'sine',0.14,null,0.06); }
  ui(){ this.tone(800,0.05,'sine',0.10,1000); }
  uiBack(){ this.tone(600,0.06,'sine',0.10,400); }
  reload(){ this.tone(280,0.06,'square',0.10); this.tone(420,0.06,'square',0.10,null,0.12); }
  ultReady(){ [523,659,784,1046].forEach((f,i)=>this.tone(f,0.16,'triangle',0.16,null,i*0.08)); }
  ultCast(){ this.tone(200,0.5,'sawtooth',0.2,1400); this.noise(0.4,0.15,2000); }
  capture(){ [587,880,1174].forEach((f,i)=>this.tone(f,0.2,'triangle',0.15,null,i*0.09)); }
  alarm(){ this.tone(440,0.15,'square',0.14); this.tone(440,0.15,'square',0.14,null,0.2); }
  win(){ [523,659,784,1046,1318].forEach((f,i)=>this.tone(f,0.35,'triangle',0.18,null,i*0.12)); }
  lose(){ [392,329,261,196].forEach((f,i)=>this.tone(f,0.3,'triangle',0.16,null,i*0.14)); }
  playGacha(){
    try{ const a=new Audio(encodeURI('Arisu_(Battle)_Gachaget.ogg')); a.volume=0.5; a.play().catch(()=>{}); }catch(e){}
  }
  startMusic(){
    if(!this.ctx||this.musicTimer) return;
    const bass=[261.6,329.6,392,523.2,392,329.6,293.7,392];
    const lead=[523.2,659.3,783.9,1046.5,783.9,659.3,587.3,659.3,523.2,659.3,783.9,880,783.9,659.3,587.3,523.2];
    let step=0;
    const tick=()=>{
      if(this.muted) return;
      const b=bass[(step>>1)%bass.length], l=lead[step%lead.length];
      this.tone(b,0.22,'triangle',0.35,null,0,this.musicGain);
      if(step%2===0) this.tone(l,0.16,'square',0.10,null,0,this.musicGain);
      if(step%4===2) this.noiseMusic();
      step++;
    };
    const noiseMusic=()=>{ if(!this.ctx) return; const t=this.ctx.currentTime; const len=(0.05*this.ctx.sampleRate)|0; const buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate); const d=buf.getChannelData(0); for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*0.3; const s=this.ctx.createBufferSource(); s.buffer=buf; const f=this.ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value=5000; const g=this.ctx.createGain(); g.gain.value=0.05; s.connect(f); f.connect(g); g.connect(this.musicGain); s.start(t); };
    this.noiseMusic=noiseMusic;
    this.musicTimer=setInterval(tick, 240);
  }
  stopMusic(){ if(this.musicTimer){ clearInterval(this.musicTimer); this.musicTimer=null; } }
}
