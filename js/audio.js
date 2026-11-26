// Einfache Sounds, direkt im Browser erzeugt (Web Audio) – keine Audiodateien.
// iOS: Der Ton startet erst nach einem Tippen (unlock) und ist bei aktivem Lautlos-Schalter stumm.
import { CONFIG, STORAGE_KEYS } from './config.js';
import { loadJSON, saveJSON, clamp } from './util.js';

let ctx = null, master = null, noiseBuffer = null;
let engine = null;
let muted = loadJSON(STORAGE_KEYS.muted, false);

export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  saveJSON(STORAGE_KEYS.muted, m);
  applyVolume();
}
function applyVolume() {
  if (master) master.gain.setTargetAtTime(muted ? 0 : CONFIG.soundVolume, ctx.currentTime, 0.05);
}

// Muss in einem Tap-/Klick-Handler aufgerufen werden
export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : CONFIG.soundVolume;
    master.connect(ctx.destination);
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    engine = createEngine();
  }
  if (ctx.state === 'suspended') ctx.resume();
  // iOS: kurzer stiller Puffer schaltet die Ausgabe frei
  const src = ctx.createBufferSource();
  src.buffer = ctx.createBuffer(1, 1, 22050);
  src.connect(master);
  src.start();
}

function createEngine() {
  const out = ctx.createGain();
  out.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 380;
  filter.Q.value = 2;
  const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
  const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.7;
  const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 27.5;
  const subGain = ctx.createGain(); subGain.gain.value = 0.6;
  o1.connect(filter); o2.connect(filter); sub.connect(subGain); subGain.connect(filter);
  filter.connect(out); out.connect(master);
  o1.start(); o2.start(); sub.start();
  return { out, filter, o1, o2, sub };
}

// Triebwerk: Tonhöhe und Helligkeit folgen dem Tempo
let lastVolume = CONFIG.soundVolume;
export function updateEngine(active, speedMult, lateral) {
  if (!ctx || !engine) return;
  if (lastVolume !== CONFIG.soundVolume) { lastVolume = CONFIG.soundVolume; applyVolume(); }
  const t = ctx.currentTime;
  const boost = clamp((speedMult - 1) / Math.max(CONFIG.boostMultiplier - 1, 0.01), 0, 1);
  const base = 52 + boost * 30 + lateral * 6;
  engine.o1.frequency.setTargetAtTime(base, t, 0.08);
  engine.o2.frequency.setTargetAtTime(base * 1.013, t, 0.08);
  engine.sub.frequency.setTargetAtTime(base / 2, t, 0.08);
  engine.filter.frequency.setTargetAtTime(340 + boost * 1100 + lateral * 200, t, 0.08);
  engine.out.gain.setTargetAtTime(active ? 0.09 + boost * 0.05 : 0, t, active ? 0.15 : 0.08);
}

function tone(freq, duration, { type = 'sine', volume = 0.25, slideTo = null, delay = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + duration + 0.02);
}

function noise(duration, { volume = 0.3, from = 3000, to = 200, type = 'lowpass', delay = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + duration);
  const g = ctx.createGain();
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t); src.stop(t + duration + 0.02);
}

export const sfx = {
  gate()       { tone(660, 0.12, { volume: 0.18 }); },
  perfect()    { tone(880, 0.1, { volume: 0.2 }); tone(1320, 0.18, { volume: 0.2, delay: 0.07 }); },
  miss()       { tone(220, 0.25, { type: 'square', volume: 0.08, slideTo: 110 }); },
  boostStart() { noise(0.5, { volume: 0.25, from: 400, to: 4000, type: 'bandpass' }); },
  tunnel()     { noise(0.8, { volume: 0.2, from: 2500, to: 300, type: 'bandpass' }); },
  checkpoint() { tone(990, 0.1, { volume: 0.15 }); tone(1480, 0.2, { volume: 0.15, delay: 0.09 }); },
  crash()      { noise(0.9, { volume: 0.6, from: 2000, to: 80 }); tone(90, 0.5, { type: 'sine', volume: 0.5, slideTo: 35 }); },
  respawn()    { tone(440, 0.15, { volume: 0.15, slideTo: 880 }); },
  finish()     { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { volume: 0.18, delay: i * 0.09 })); },
  star(i)      { tone(1047 * Math.pow(1.26, i), 0.25, { volume: 0.18 }); },
  click()      { tone(1200, 0.04, { volume: 0.08 }); }
};
