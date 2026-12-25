// Archive Strike — процедурный звук (WebAudio) + BGM из репозитория
export class SFX {
  constructor(){ this.ctx=null; this.master=null; this.vol=parseFloat(localStorage.getItem('as_vol')||'0.7'); this.muted=false;
    this.bgm = new Audio('Arisu_(Battle)_Gachaget.ogg'); this.bgm.loop=true; this.bgm.volume=0.35*this.vol;
    this.bgm.addEventListener('error',()=>{ if(!this.bgm.src.includes('../')) this.bgm.src='../Arisu_(Battle)_Gachaget.ogg'; },true); }
  ensure(){ if(!this.ctx){ const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
      this.ctx=new AC(); this.master=this.ctx.createGain(); this.master.gain.value=this.vol; this.master.connect(this.ctx.destination); }
    if(this.ctx.state==='suspended') this.ctx.resume(); }
  setVol(v){ this.vol=v; localStorage.setItem('as_vol',String(v)); if(this.master) this.master.gain.value=v; this.bgm.volume=0.35*v; }
  bgmPlay(on){ if(on){ this.ensure(); this.bgm.play().catch(()=>{}); } else this.bgm.pause(); }
  tone(f0,f1,dur,type='square',vol=0.15,when=0){ if(!this.ctx||this.muted) return; const t=this.ctx.currentTime+when;
    const o=this.ctx.createOscillator(), g=this.ctx.createGain(); o.type=type;
    o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
    g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t+dur+0.02); }
  noise(dur,vol=0.2,freq=1200,when=0){ if(!this.ctx||this.muted) return; const t=this.ctx.currentTime+when;
    const len=Math.max(1,(dur*this.ctx.sampleRate)|0), buf=this.ctx.createBuffer(1,len,this.ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(1-i/len);
    const s=this.ctx.createBufferSource(); s.buffer=buf;
    const f=this.ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=freq;
    const g=this.ctx.createGain(); g.gain.value=vol; s.connect(f); f.connect(g); g.connect(this.master); s.start(t); }
  shot(type){ this.ensure(); if(!this.ctx) return;
    if(type==='beam'){ this.tone(1400,180,0.28,'sawtooth',0.20); this.noise(0.22,0.12,5000); }
    else if(type==='expl'){ this.tone(220,40,0.22,'square',0.22); this.noise(0.2,0.25,2400); }
    else if(type==='sniper'){ this.noise(0.3,0.3,3500); this.tone(160,50,0.25,'square',0.18); }
    else { this.noise(0.09,0.16,4200); this.tone(700,180,0.07,'square',0.08); } }
  reload(){ this.ensure(); this.tone(300,200,0.06,'square',0.1); this.tone(450,300,0.06,'square',0.1,0.18); }
  hit(){ this.ensure(); this.tone(1200,900,0.05,'sine',0.10); }
  headshot(){ this.ensure(); this.tone(1600,800,0.09,'square',0.14); }
  kill(){ this.ensure(); [660,880,1320].forEach((f,i)=>this.tone(f,f,0.09,'square',0.12,i*0.06)); }
  hurt(){ this.ensure(); this.tone(180,90,0.12,'sawtooth',0.12); }
  boom(big){ this.ensure(); this.noise(big?0.9:0.5,big?0.5:0.32,big?700:1100); this.tone(big?90:120,25,big?0.8:0.45,'sine',0.4); }
  jump(){ this.ensure(); this.tone(280,420,0.08,'sine',0.05); }
  dash(){ this.ensure(); this.noise(0.18,0.14,2600); this.tone(500,900,0.14,'sine',0.07); }
  pickup(){ this.ensure(); this.tone(880,1320,0.12,'sine',0.12); this.tone(1320,1760,0.12,'sine',0.10,0.08); }
  ui(){ this.ensure(); this.tone(900,700,0.05,'sine',0.08); }
  exReady(){ this.ensure(); [523,659,784,1046].forEach((f,i)=>this.tone(f,f,0.12,'triangle',0.12,i*0.07)); }
  flag(){ this.ensure(); [392,523,659].forEach((f,i)=>this.tone(f,f,0.14,'triangle',0.14,i*0.09)); }
}
export const sfx = new SFX();
