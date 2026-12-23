// Procedural WebAudio SFX + Blue Archive Wiki ogg voicelines (free fan-game use).
let ctx = null;
const voiceCache = new Map();
let muted = false;

export function audioCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function setMuted(v) { muted = v; }
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', gain = 0.12, slide = 0, delay = 0) {
  if (muted) return;
  const c = audioCtx();
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, gain = 0.18, filterFreq = 1200) {
  if (muted) return;
  const c = audioCtx();
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(c.destination);
  src.start();
}

export const sfx = {
  ui() { tone(680, 0.07, 'triangle', 0.07, 260); },
  shoot(fire) {
    if (fire === 'beam') { tone(520, 0.1, 'sawtooth', 0.06, -180); }
    else if (fire === 'pierce') { tone(900, 0.2, 'sawtooth', 0.11, -600); noise(0.12, 0.1, 3000); }
    else if (fire === 'projectile' || fire === 'homing') { tone(300, 0.14, 'square', 0.08, -140); }
    else { noise(0.055, 0.11, 2600); tone(220, 0.06, 'square', 0.06, -100); }
  },
  laserCharge() { tone(180, 0.68, 'sawtooth', 0.09, 900); },
  laserFire() { tone(110, 0.35, 'sawtooth', 0.16, 480); noise(0.3, 0.13, 4000); },
  explosion() { noise(0.42, 0.28, 850); tone(110, 0.35, 'sine', 0.22, -70); },
  hit() { tone(1100, 0.05, 'triangle', 0.09, -300); },
  kill() { tone(660, 0.1, 'triangle', 0.1); tone(990, 0.16, 'triangle', 0.1, 0, 0.08); },
  jump() { tone(320, 0.1, 'sine', 0.06, 220); },
  dash() { noise(0.12, 0.1, 2200); tone(460, 0.1, 'sine', 0.06, 260); },
  damage() { tone(160, 0.16, 'sawtooth', 0.13, -60); },
  reload() { tone(400, 0.05, 'square', 0.05); tone(600, 0.05, 'square', 0.05, 0, 0.12); },
  objective() { tone(523, 0.12, 'triangle', 0.1); tone(659, 0.12, 'triangle', 0.1, 0, 0.1); tone(784, 0.22, 'triangle', 0.1, 0, 0.2); },
};

/** Play a wiki ogg voiceline if available; otherwise cute synthesized chime + subtitle. */
export async function playVoice(catalog, voiceKey, lineName = 'Gachaget', onSubtitle) {
  const lines = (catalog.voices && catalog.voices[voiceKey]) || (catalog.voices && catalog.voices['Arisu']) || [];
  const line = lines.find(l => l.name === lineName) || lines[0];
  if (onSubtitle) onSubtitle(line ? line.en : '「アリス、行きます！」');
  if (!line || muted) return;
  if (!voiceCache.has(line.url)) {
    voiceCache.set(line.url, new Promise(res => {
      const a = new Audio(line.url);
      a.preload = 'auto';
      a.addEventListener('canplaythrough', () => res(a), { once: true });
      a.addEventListener('error', () => res(null), { once: true });
      setTimeout(() => res(null), 4000);
    }));
  }
  const audio = await voiceCache.get(line.url);
  if (audio) {
    try { audio.currentTime = 0; await audio.play(); return; } catch (_) {}
  }
  // Bundled local ogg fallback (Arisu Battle Gachaget is checked into the repo)
  if (voiceKey === 'Arisu (Battle)' || voiceKey === 'Arisu') {
    const local = new Audio('./Arisu_(Battle)_Gachaget.ogg');
    try { await local.play(); return; } catch (_) {}
  }
  // Final fallback: cute vocal-like arpeggio + speech synthesis if browser supports it
  tone(620, 0.09, 'sine', 0.06); tone(780, 0.09, 'sine', 0.06, 0, 0.09); tone(930, 0.14, 'sine', 0.05, 0, 0.18);
  if ('speechSynthesis' in window) {
    try {
      const u = new SpeechSynthesisUtterance(line.en);
      u.lang = 'en-US'; u.rate = 1.15; u.pitch = 1.35; u.volume = 0.55;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  }
}
