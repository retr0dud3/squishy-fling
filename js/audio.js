'use strict';
/* ============================================================
   Squishy Fling — audio.js
   Web Audio API: ξεκλείδωμα στο 1ο tap, generative χαρούμενη
   μουσική (chord pads + bass + delayed arp + drums) και
   procedural SFX (squish, boing/whoosh, ring με ανεβαίνουσα
   νότα στο combo, bounce, star, card, wave clear, game over).
   ============================================================ */

const SND = {
  ctx: null, master: null, musicBus: null, sfxBus: null,
  muted: false, hold: null,
  noiseBuf: null,
  mus: { step: 0, nextT: 0, timer: null, bpm: 96, intensity: 0 }
};

try { SND.muted = localStorage.getItem('sf_mute') === '1'; } catch (e) {}

function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

// ---------- init στο πρώτο tap ----------
function audioInit() {
  if (SND.ctx) { if (SND.ctx.state === 'suspended') SND.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = SND.ctx = new AC();

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 22; comp.ratio.value = 8;
  comp.attack.value = 0.004; comp.release.value = 0.24;
  comp.connect(ctx.destination);

  SND.master = ctx.createGain();
  SND.master.gain.value = SND.muted ? 0 : 0.9;
  SND.master.connect(comp);

  SND.musicBus = ctx.createGain(); SND.musicBus.gain.value = 0.40; SND.musicBus.connect(SND.master);
  SND.sfxBus = ctx.createGain();   SND.sfxBus.gain.value = 0.95;  SND.sfxBus.connect(SND.master);

  // shared noise buffer
  const len = ctx.sampleRate * 1.2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  SND.noiseBuf = buf;

  startMusic();
  document.addEventListener('visibilitychange', () => {
    if (!SND.ctx) return;
    if (document.hidden) SND.ctx.suspend(); else SND.ctx.resume();
  });
}

function sndSetMuted(m) {
  SND.muted = m;
  try { localStorage.setItem('sf_mute', m ? '1' : '0'); } catch (e) {}
  if (SND.master) SND.master.gain.setTargetAtTime(m ? 0 : 0.9, SND.ctx.currentTime, 0.02);
}
function sndToggleMute() { sndSetMuted(!SND.muted); return SND.muted; }

// ============================================================
//  ΜΟΥΣΙΚΗ — generative engine (lookahead scheduler, 16 steps/bar)
// ============================================================
const CHORDS = [ // C major progression, midi
  [60, 64, 67, 71],  // Cmaj7
  [57, 60, 64, 67],  // Am7
  [53, 57, 60, 64],  // Fmaj7
  [55, 59, 62, 64]   // G6
];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19]; // για ring notes (A minor pentatonic πάνω από A5)

function startMusic() {
  if (!SND.ctx || SND.mus.timer) return;
  SND.mus.nextT = SND.ctx.currentTime + 0.06;
  SND.mus.timer = setInterval(() => {
    const ctx = SND.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const stepDur = 60 / SND.mus.bpm / 4; // 16th
    while (SND.mus.nextT < ctx.currentTime + 0.18) {
      scheduleStep(SND.mus.step, SND.mus.nextT, stepDur);
      SND.mus.step = (SND.mus.step + 1) % 64; // 4 bars
      SND.mus.nextT += stepDur;
    }
  }, 25);
}

function scheduleStep(step, t, stepDur) {
  const ctx = SND.ctx, bar = Math.floor(step / 16) % 4, s16 = step % 16;
  const chord = CHORDS[bar], inten = SND.mus.intensity;

  // pad στην αρχή κάθε bar (2 detuned saws, αργό attack)
  if (s16 === 0) {
    chord.forEach(m => {
      [ -6, 6 ].forEach(cents => {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = cents;
        f.type = 'lowpass'; f.frequency.value = 900 + inten * 500; f.Q.value = 0.4;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.028, t + stepDur * 6);
        g.gain.linearRampToValueAtTime(0.0001, t + stepDur * 17);
        o.connect(f); f.connect(g); g.connect(SND.musicBus);
        o.start(t); o.stop(t + stepDur * 18);
      });
    });
    // sub
    const sub = ctx.createOscillator(), sg = ctx.createGain();
    sub.type = 'sine'; sub.frequency.value = mtof(chord[0] - 12);
    sg.gain.setValueAtTime(0.05, t); sg.gain.linearRampToValueAtTime(0.0001, t + stepDur * 16);
    sub.connect(sg); sg.connect(SND.musicBus); sub.start(t); sub.stop(t + stepDur * 16);
  }
  // bass στα beats
  if (s16 === 0 || s16 === 8) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(chord[0] - 24);
    g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 7);
    o.connect(g); g.connect(SND.musicBus); o.start(t); o.stop(t + stepDur * 8);
  }
  // wandering arp με feedback delay
  if (s16 % 2 === 0 && Math.random() < 0.55 + inten * 0.4) {
    const m = chord[Math.floor(Math.random() * chord.length)] + 12 * (Math.random() < 0.3 ? 2 : 1);
    pluck(mtof(m), t, 0.05, 0.16);
  }
  // kick + hat (από intensity και μετά)
  if (inten > 0.15 && s16 % 4 === 0) kick(t);
  if (inten > 0.45 && s16 % 2 === 1) hat(t, 0.018);
}

let delaySend = null;
function pluck(freq, t, vol, dur) {
  const ctx = SND.ctx;
  if (!delaySend) {
    const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain();
    dl.delayTime.value = 0.27; fb.gain.value = 0.34; wet.gain.value = 0.30;
    dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(SND.musicBus);
    delaySend = dl;
  }
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(SND.musicBus); g.connect(delaySend);
  o.start(t); o.stop(t + dur + 0.05);
}
function kick(t) {
  const ctx = SND.ctx, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11);
  g.gain.setValueAtTime(0.16, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  o.connect(g); g.connect(SND.musicBus); o.start(t); o.stop(t + 0.2);
}
function hat(t, vol) {
  const ctx = SND.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  src.buffer = SND.noiseBuf; f.type = 'highpass'; f.frequency.value = 7000;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  src.connect(f); f.connect(g); g.connect(SND.musicBus); src.start(t); src.stop(t + 0.06);
}
// ένταση / tempo ανά κύμα
function sndSetWave(w) {
  SND.mus.bpm = Math.min(92 + w * 3, 132);
  SND.mus.intensity = Math.min(0.2 + w * 0.12, 1);
}

// ============================================================
//  SFX
// ============================================================
function env(g, t, a, peak, dec) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}

// --- squish όσο κρατάς πατημένο (pitch πέφτει με το τράβηγμα) ---
function sndSquishStart() {
  if (!SND.ctx || SND.hold) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = 170;
  f.type = 'lowpass'; f.frequency.value = 500;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + 0.05);
  const n = ctx.createBufferSource(); n.buffer = SND.noiseBuf; n.loop = true;
  const ng = ctx.createGain(); ng.gain.value = 0.035;
  const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 400; nf.Q.value = 2;
  o.connect(f); f.connect(g); g.connect(SND.sfxBus);
  n.connect(nf); nf.connect(ng); ng.connect(SND.sfxBus);
  o.start(t); n.start(t);
  SND.hold = { o, g, n, ng, f };
}
function sndSquish(p) { // p 0..1
  if (!SND.hold || !SND.ctx) return;
  const t = SND.ctx.currentTime, h = SND.hold;
  h.o.frequency.setTargetAtTime(170 - 95 * p, t, 0.03);
  h.f.frequency.setTargetAtTime(500 + 900 * p, t, 0.03);
  h.g.gain.setTargetAtTime(0.05 + 0.05 * p, t, 0.03);
}
function sndSquishStop() {
  if (!SND.hold || !SND.ctx) return;
  const t = SND.ctx.currentTime, h = SND.hold;
  h.g.gain.setTargetAtTime(0.0001, t, 0.03); h.ng.gain.setTargetAtTime(0.0001, t, 0.03);
  h.o.stop(t + 0.15); h.n.stop(t + 0.15);
  SND.hold = null;
}

// --- release: whoosh + boing (ανάλογα με τη δύναμη) ---
function sndRelease(p) {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  sndSquishStop();
  // whoosh
  const n = ctx.createBufferSource(); n.buffer = SND.noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
  f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
  const g = ctx.createGain(); env(g, t, 0.02, 0.20 * (0.4 + 0.6 * p), 0.24);
  n.connect(f); f.connect(g); g.connect(SND.sfxBus); n.start(t); n.stop(t + 0.3);
  // boing
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(240 + 120 * p, t); o.frequency.exponentialRampToValueAtTime(520 + 260 * p, t + 0.16);
  env(og, t, 0.005, 0.22 * (0.4 + 0.6 * p), 0.22);
  o.connect(og); og.connect(SND.sfxBus); o.start(t); o.stop(t + 0.3);
}

// --- πέρασμα από δακτύλιο: ανεβαίνουσα νότα ανάλογα με το combo ---
function sndRing(combo) {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const idx = Math.min(combo - 1, PENTA.length - 1);
  const freq = mtof(81 + PENTA[idx]); // A5 + pentatonic
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  env(g, t, 0.004, 0.20, 0.30);
  o.connect(g); g.connect(SND.sfxBus); o.start(t); o.stop(t + 0.4);
  const o2 = ctx.createOscillator(), g2 = ctx.createGain();
  o2.type = 'sine'; o2.frequency.value = freq * 2;
  env(g2, t, 0.004, 0.08, 0.20);
  o2.connect(g2); g2.connect(SND.sfxBus); o2.start(t); o2.stop(t + 0.3);
}

// --- soft bounce ---
function sndBounce(power) {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(200 + 60 * power, t);
  o.frequency.exponentialRampToValueAtTime(120, t + 0.12);
  env(g, t, 0.004, 0.14 * (0.5 + 0.5 * power), 0.14);
  o.connect(g); g.connect(SND.sfxBus); o.start(t); o.stop(t + 0.2);
}

// --- bonus star ---
function sndStar() {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  [1318.5, 1760].forEach((fr, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = fr;
    env(g, t + i * 0.05, 0.004, 0.12, 0.18);
    o.connect(g); g.connect(SND.sfxBus); o.start(t + i * 0.05); o.stop(t + i * 0.05 + 0.25);
  });
}

// --- επιλογή κάρτας ---
function sndCard() {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  [72, 76, 79].forEach((m, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(m);
    env(g, t + i * 0.045, 0.005, 0.14, 0.25);
    o.connect(g); g.connect(SND.sfxBus); o.start(t + i * 0.045); o.stop(t + i * 0.045 + 0.35);
  });
}

// --- καθάρισμα κύματος: μικρό fanfare ---
function sndWaveClear() {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  [72, 76, 79, 84].forEach((m, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = mtof(m);
    env(g, t + i * 0.09, 0.005, 0.10, 0.30);
    o.connect(g); g.connect(SND.sfxBus); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.4);
  });
}

// --- game over: απαλή κατηφόρα ---
function sndGameOver() {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  [64, 60, 57, 52].forEach((m, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(m);
    env(g, t + i * 0.22, 0.01, 0.12, 0.35);
    o.connect(g); g.connect(SND.sfxBus); o.start(t + i * 0.22); o.stop(t + i * 0.22 + 0.5);
  });
}

function sndTap() {
  if (!SND.ctx) return;
  const ctx = SND.ctx, t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.value = 880;
  env(g, t, 0.003, 0.08, 0.07);
  o.connect(g); g.connect(SND.sfxBus); o.start(t); o.stop(t + 0.12);
}
