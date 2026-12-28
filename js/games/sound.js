// Game sounds, made by the browser (Web Audio), so there are no sound files to load.
let ac = null; let out = null; let noiseBuf = null; let musicTimer = 0; let step = 0; let tense = false;
let on = true;
export const soundOn = () => on;
export function setSound(v) { on = v; if (out) out.gain.setTargetAtTime(v ? 0.55 : 0, ac.currentTime, 0.02); }

// Browsers allow sound only after a click or tap: call this from one.
export function wake() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  if (!ac) {
    ac = new AC(); out = ac.createGain(); out.gain.value = on ? 0.55 : 0;
    const comp = ac.createDynamicsCompressor(); out.connect(comp).connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume();
}
function tone(f, t = 0, len = 0.2, { type = 'sine', vol = 0.3, to = null, attack = 0.005 } = {}) {
  if (!ac) return; const at = ac.currentTime + t; const o = ac.createOscillator(); const g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.05);
}
function noise(t = 0, len = 0.3, { vol = 0.3, freq = 1200, to = null, q = 1, type = 'bandpass' } = {}) {
  if (!ac) return; const at = ac.currentTime + t; const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + len);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  s.connect(f).connect(g).connect(out); s.start(at); s.stop(at + len + 0.05);
}
export const play = {
  click: () => tone(700, 0, 0.06, { type: 'square', vol: 0.08 }),
  pop: () => tone(300, 0, 0.14, { to: 900, vol: 0.3 }),
  tick: () => tone(1200, 0, 0.04, { type: 'square', vol: 0.07 }),
  hurry: () => { tone(70, 0, 0.16, { vol: 0.7, to: 45 }); tone(70, 0.2, 0.16, { vol: 0.5, to: 45 }); tone(1500, 0, 0.05, { type: 'square', vol: 0.1 }); },
  timeup: () => { tone(220, 0, 0.6, { type: 'sawtooth', vol: 0.25 }); tone(233, 0, 0.6, { type: 'sawtooth', vol: 0.25 }); },
  question: () => [392, 523, 659].forEach((f, i) => tone(f, i * 0.09, 0.25, { type: 'triangle', vol: 0.25 })),
  drum: () => { for (let i = 0; i < 16; i++) noise(i * 0.05, 0.06, { vol: 0.08 + i * 0.015, freq: 220, q: 2 }); },
  right: () => [523, 659, 784, 1047].forEach((f, i) => { tone(f, i * 0.08, 0.35, { type: 'triangle', vol: 0.3 }); tone(f * 2, i * 0.08, 0.2, { vol: 0.08 }); }),
  wrong: () => { [311, 294, 277, 208].forEach((f, i) => tone(f, i * 0.12, i === 3 ? 0.4 : 0.14, { type: 'triangle', vol: 0.22, to: i === 3 ? 150 : null })); },
  green: () => [660, 880].forEach((f, i) => tone(f, i * 0.12, 0.2, { type: 'square', vol: 0.12 })),
  red: () => { tone(130, 0, 0.7, { type: 'sawtooth', vol: 0.35, to: 90 }); noise(0, 0.3, { freq: 300, vol: 0.3 }); },
  zap: () => { tone(1800, 0, 0.35, { type: 'sawtooth', vol: 0.25, to: 120 }); noise(0, 0.4, { freq: 3000, to: 400, vol: 0.4 }); },
  hop: () => tone(330, 0, 0.18, { to: 720, vol: 0.25 }),
  chime: () => [1319, 1976].forEach((f, i) => tone(f, i * 0.06, 0.7, { vol: 0.16 })),
  glass: () => { noise(0, 0.5, { type: 'highpass', freq: 3000, vol: 0.5 }); for (let i = 0; i < 9; i++) tone(2000 + Math.random() * 3500, Math.random() * 0.35, 0.2, { vol: 0.12 }); },
  fall: () => tone(1100, 0, 1.1, { to: 110, vol: 0.25 }),
  splash: () => noise(0, 0.7, { freq: 900, to: 200, vol: 0.6, q: 0.7 }),
  pull: () => { noise(0, 0.35, { freq: 160, vol: 0.6, q: 2 }); tone(110, 0, 0.4, { type: 'sawtooth', vol: 0.2, to: 160 }); },
  scratch: () => { for (let i = 0; i < 6; i++) noise(i * 0.12, 0.09, { freq: 4000, vol: 0.25, q: 3 }); },
  crack: () => { noise(0, 0.12, { freq: 1800, vol: 0.7 }); noise(0.13, 0.1, { freq: 1200, vol: 0.5 }); },
  blast: () => { noise(0, 1.2, { freq: 300, to: 900, vol: 0.55, q: 0.6 }); tone(60, 0, 1, { type: 'sawtooth', vol: 0.2, to: 170 }); },
  whoosh: () => noise(0, 0.45, { freq: 500, to: 2600, vol: 0.4, q: 1.2 }),
  boing: () => { tone(160, 0, 0.45, { to: 520, vol: 0.35, type: 'triangle' }); tone(520, 0.2, 0.35, { to: 130, vol: 0.25, type: 'triangle' }); },
  growl: () => { tone(75, 0, 0.8, { type: 'sawtooth', vol: 0.4, to: 48 }); tone(79, 0, 0.8, { type: 'square', vol: 0.14, to: 50 }); noise(0, 0.6, { freq: 180, vol: 0.3 }); },
  buzz: () => { tone(196, 0, 0.4, { type: 'square', vol: 0.25 }); tone(392, 0, 0.4, { type: 'sawtooth', vol: 0.15 }); },
  pass: () => { tone(500, 0, 0.12, { type: 'triangle', vol: 0.25, to: 700 }); tone(700, 0.12, 0.16, { type: 'triangle', vol: 0.25, to: 950 }); },
  coin: () => { tone(988, 0, 0.07, { type: 'square', vol: 0.1 }); tone(1319, 0.07, 0.25, { type: 'square', vol: 0.1 }); },
  boom: () => { noise(0, 0.6, { freq: 200, to: 60, vol: 0.7, q: 0.6 }); tone(90, 0, 0.5, { to: 35, vol: 0.6 }); },
  win: () => {
    [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => { const t = [0, 0.13, 0.26, 0.4, 0.62, 0.84, 0.98, 1.12][i]; tone(f, t, i === 7 ? 1.2 : 0.22, { type: 'triangle', vol: 0.2 }); tone(f / 2, t, i === 7 ? 1.2 : 0.22, { type: 'triangle', vol: 0.3 }); });
    noise(1.1, 1.8, { type: 'highpass', freq: 2500, vol: 0.14 });
  },
};
// Quiet background beat; faster and higher in the last seconds.
const LINE = [0, null, 7, null, 3, null, 8, 7, 0, null, 7, null, 10, 8, 7, 3];
function beat() {
  if (!ac || !on) return; const n = LINE[step % 16]; const base = tense ? 146.8 : 110;
  if (step % 4 === 0) tone(60, 0, 0.12, { vol: 0.35, to: 40 });
  if (step % 2) noise(0, 0.03, { type: 'highpass', freq: 6000, vol: 0.05 });
  if (n !== null) tone(base * 2 ** (n / 12), 0, 0.22, { type: 'triangle', vol: 0.13 });
  step += 1;
}
export function music(mode) {   // 'calm' | 'tense' | null
  clearInterval(musicTimer); musicTimer = 0; tense = mode === 'tense';
  if (mode) musicTimer = setInterval(beat, tense ? 130 : 210);
}
