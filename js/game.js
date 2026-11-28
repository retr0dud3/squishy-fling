'use strict';
/* ============================================================
   Squishy Fling — game.js
   Main loop με σταθερό dt, input Hold-Squish & Drag-Aim &
   Release-Fling, εναλλαγή σχήματος/υφής, κύματα & δακτύλιοι,
   draft 3 καρτών αναβάθμισης ανάμεσα στα κύματα, Game Over /
   1-tap retry, HUD, menu, leaderboard glue.
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const G = {
  state: 'menu',            // menu | play | clear | draft | over
  t: 0,
  wave: 1, score: 0, tries: 0,
  best: 0,
  mods: null,
  sq: null,
  rings: [], pads: [], bonuses: [],
  particles: [], shockwaves: [], popups: [],
  dust: makeDust(42),
  aiming: false,
  pointer: { x: 0, y: 0 },
  pull: { x: 0, y: 0 },
  clearT: 0,
  draftCards: [], cardRects: [],
  lbTop: [],
  shapeIdx: 0, textureIdx: 0,
  muteRect: { x: W - 52, y: 10, w: 42, h: 42 },
  chipRects: []
};

function freshMods() {
  return { launchMul: 1, ringScale: 1, wallRest: PHYS.wallRest, padBoost: 1, magnet: false, triesBonus: 0 };
}
try { G.best = JSON.parse(localStorage.getItem(SAVE_KEY) || '{"best":0}').best || 0; } catch (e) { G.best = 0; }

// ---------- canvas sizing (9:16 fit + DPR) ----------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const pad = 8;
  const vw = window.innerWidth - pad * 2, vh = window.innerHeight - pad * 2;
  const s = Math.min(vw / W, vh / H);
  canvas.style.width = (W * s) + 'px';
  canvas.style.height = (H * s) + 'px';
}
window.addEventListener('resize', resize);
resize();

function toLogical(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}

// ---------- run / wave setup ----------
function newRun() {
  G.wave = 1; G.score = 0; G.mods = freshMods();
  G.shapeIdx = Math.floor(Math.random() * SHAPES.length);
  G.textureIdx = Math.floor(Math.random() * TEXTURES.length);
  G.sq = makeSquishy(G.shapeIdx, G.textureIdx);
  G.particles.length = 0; G.shockwaves.length = 0; G.popups.length = 0;
  LB.submitted = false;
  startWave();
  G.state = 'play';
}
function startWave() {
  G.tries = waveTries(G.wave) + G.mods.triesBonus;
  const w = spawnWave(G.wave, G.mods);
  G.rings = w.rings; G.pads = w.pads; G.bonuses = w.bonuses;
  if (G.sq) { G.sq.ringsRef = G.rings; G.sq.combo = 1; }
  sndSetWave(G.wave);
  spawnPopup(G.popups, W / 2, H * 0.42, 'ΚΥΜΑ ' + G.wave, '#7ef0ff', 52);
}
function respawnSquishy() {
  const sq = G.sq;
  sq.x = LAUNCHER.x; sq.y = LAUNCHER.y - sq.r;
  sq.vx = 0; sq.vy = 0; sq.angV = 0; sq.angle = 0;
  sq.squash.x = 1; sq.squash.y = 1; sq.squashV.x = 0; sq.squashV.y = 0;
  sq.squashTarget = null;
  sq.trail.length = 0;
  sq.state = 'idle'; sq.restT = 0; sq.flightT = 0; sq.combo = 1;
}

// ---------- ring / bonus events ----------
function handleRing(ring, at) {
  const sq = G.sq;
  ring.flash = 1;
  const sh = SHAPES[sq.shapeIdx];
  let pts, first = !ring.passed;
  if (first) {
    ring.passed = true;
    pts = Math.round(SCORE.ring * sq.combo * ring.mult * sh.ringBonus);
    sq.combo = Math.min(SCORE.maxCombo, sq.combo + 1);
  } else {
    pts = SCORE.ringRepeat;
  }
  G.score += pts;
  sndRing(sq.combo);
  spawnShockwave(G.shockwaves, ring.x, ring.y, ring.gold ? '#ffd23f' : '#7ef0ff', ring.R * 2.2);
  spawnParticles(G.particles, at.x, at.y, 16, ring.gold ? '#ffd23f' : '#aef4ff', 320, 0.6, 2, 5);
  spawnPopup(G.popups, at.x, at.y - 20, '+' + pts, '#ffffff', 30);
  if (first && sq.combo > 1) spawnPopup(G.popups, at.x, at.y - 58, 'COMBO x' + sq.combo, '#ffe066', 26);
}
function handleBonus(b) {
  const sq = G.sq;
  const pts = Math.round(SCORE.bonus * sq.combo);
  G.score += pts;
  sndStar();
  spawnParticles(G.particles, b.x, b.y, 14, '#ffe066', 260, 0.55, 2, 4);
  spawnPopup(G.popups, b.x, b.y - 16, '+' + pts, '#ffe066', 24);
}

// ---------- fling lifecycle ----------
function endFling() {
  const sq = G.sq;
  sq.state = 'idle';
  if (G.score >= waveTarget(G.wave)) {
    // καθάρισμα κύματος!
    sq.x = LAUNCHER.x; sq.y = LAUNCHER.y - sq.r; sq.vx = 0; sq.vy = 0; sq.trail.length = 0;
    G.state = 'clear'; G.clearT = 1.4;
    sndWaveClear();
    spawnShockwave(G.shockwaves, W / 2, H / 2, '#ffffff', 420);
    spawnParticles(G.particles, W / 2, H / 2, 60, '#ffd7f2', 520, 1.1, 2, 6);
    spawnPopup(G.popups, W / 2, H * 0.4, 'ΚΥΜΑ ' + G.wave + ' ΟΚ!', '#7dffd4', 46);
  } else {
    G.tries--;
    if (G.tries <= 0) { gameOver(); return; }
    respawnSquishy();
  }
}

function gameOver() {
  G.state = 'over';
  sndGameOver();
  if (G.score > G.best) {
    G.best = G.score;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ best: G.best })); } catch (e) {}
  }
  lbSubmit(G.wave, G.score);
  lbRefresh(arr => { G.lbTop = arr; });
}

// ---------- draft 3 καρτών ----------
function openDraft() {
  const pool = CARDS.slice();
  G.draftCards = [];
  for (let i = 0; i < 3; i++) G.draftCards.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  G.cardRects = [];
  const cw = 156, ch = 236, gap = 18, y = 400;
  const x0 = (W - (cw * 3 + gap * 2)) / 2;
  for (let i = 0; i < 3; i++) G.cardRects.push({ x: x0 + i * (cw + gap), y, w: cw, h: ch });
  G.state = 'draft';
}
function pickCard(i) {
  const card = G.draftCards[i];
  if (!card) return;
  card.apply(G.mods);
  sndCard();
  spawnParticles(G.particles, G.cardRects[i].x + 78, G.cardRects[i].y + 118, 24, '#aef4ff', 300, 0.7, 2, 5);
  G.wave++;
  startWave();
  respawnSquishy();
  G.state = 'play';
}

// ---------- input ----------
function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  audioInit();
  const p = toLogical(e);
  G.pointer = p;

  // mute button (όλες τις οθόνες)
  if (inRect(p, G.muteRect)) { sndToggleMute(); sndTap(); return; }

  if (G.state === 'menu') { sndTap(); newRun(); return; }
  if (G.state === 'over') { sndTap(); newRun(); return; }
  if (G.state === 'draft') {
    for (let i = 0; i < G.cardRects.length; i++) if (inRect(p, G.cardRects[i])) { pickCard(i); return; }
    return;
  }
  if (G.state === 'play') {
    // chips κάτω: σχήμα / υφή
    for (const chip of G.chipRects) {
      if (inRect(p, chip.rect)) {
        if (chip.kind === 'shape') { G.shapeIdx = (G.shapeIdx + 1) % SHAPES.length; G.sq = makeSquishy(G.shapeIdx, G.textureIdx); G.sq.ringsRef = G.rings; }
        else { G.textureIdx = (G.textureIdx + 1) % TEXTURES.length; G.sq.textureIdx = G.textureIdx; }
        sndTap();
        return;
      }
    }
    // grab στο squishy
    if (G.sq.state === 'idle' && dist2(p.x, p.y, G.sq.x, G.sq.y) < 130 * 130) {
      G.aiming = true;
      sndSquishStart();
    }
  }
}, { passive: false });

canvas.addEventListener('pointermove', e => {
  e.preventDefault();
  G.pointer = toLogical(e);
}, { passive: false });

function releasePointer(e) {
  if (e) { try { e.preventDefault(); } catch (err) {} G.pointer = toLogical(e); }
  if (!G.aiming) return;
  G.aiming = false;
  const sq = G.sq;
  const len = Math.hypot(G.pull.x, G.pull.y);
  const power = clamp(len / PHYS.maxPull, 0, 1);
  sndSquishStop();
  if (power < 0.09 || sq.state !== 'idle') { respawnSquishy(); return; }
  // slingshot: εκτόξευση αντίθετα από το τράβηγμα
  const dirx = -G.pull.x / len, diry = -G.pull.y / len;
  const speed = Math.max(280, power * PHYS.maxSpeed * G.mods.launchMul);
  sq.vx = dirx * speed; sq.vy = diry * speed;
  sq.angV = (Math.random() - 0.5) * 6;
  sq.angle = Math.atan2(sq.vy, sq.vx);
  sq.squash.x = 1 + SQUISH.releaseStretch; sq.squash.y = 1 - SQUISH.releaseStretch * 0.65;
  sq.squashV.x = -8; sq.squashV.y = 5;
  sq.state = 'flight'; sq.flightT = 0; sq.restT = 0; sq.combo = 1;
  sq.trail.length = 0;
  sndRelease(power);
  spawnParticles(G.particles, sq.x, sq.y, 10, '#ffffff', 200, 0.4, 2, 4);
}
canvas.addEventListener('pointerup', releasePointer, { passive: false });
canvas.addEventListener('pointercancel', releasePointer, { passive: false });
window.addEventListener('contextmenu', e => e.preventDefault());

// ---------- fixed-dt loop ----------
let lastT = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let frameDt = (now - lastT) / 1000;
  lastT = now;
  if (frameDt > 0.1) frameDt = 0.1;
  acc += frameDt;
  while (acc >= DT) { step(DT); acc -= DT; }
  render();
}

function step(dt) {
  G.t += dt;
  updateDust(G.dust, dt);
  updateParticles(G.particles, dt);
  updateShockwaves(G.shockwaves, dt);
  updatePopups(G.popups, dt);
  for (const ring of G.rings) { updateRingMotion(ring, G.t); if (ring.flash > 0) ring.flash = Math.max(0, ring.flash - dt * 2.2); }

  const sq = G.sq;
  if (!sq) return;
  const tx = TEXTURES[sq.textureIdx];

  if (G.state === 'play' && G.aiming) {
    // τράβηγμα από το pointer
    let dx = G.pointer.x - sq.x, dy = G.pointer.y - sq.y;
    const len = Math.hypot(dx, dy);
    if (len > PHYS.maxPull) { dx = dx / len * PHYS.maxPull; dy = dy / len * PHYS.maxPull; }
    G.pull.x = dx; G.pull.y = dy;
    const power = clamp(len / PHYS.maxPull, 0, 1);
    sq.angle = Math.atan2(dy, dx);
    sq.squashTarget = { x: 1 - SQUISH.holdSquash * power, y: 1 + SQUISH.holdBulge * power };
    sndSquish(power);
  } else if (G.state === 'play' && sq.state === 'idle') {
    // idle breathing
    sq.squashTarget = { x: 1 + Math.sin(G.t * 3) * 0.05, y: 1 - Math.sin(G.t * 3) * 0.05 };
  }

  if (G.state === 'play' && sq.state === 'flight') {
    sq.flightT += dt;
    const events = [];
    const sub = 2; // 2 υποβήματα ανά DT για smooth ring detection
    for (let s = 0; s < sub; s++) {
      const h = dt / sub;
      const prev = integrateSquishy(sq, h, G.mods);
      collideWalls(sq, sq.r, G.mods.wallRest * SHAPES[sq.shapeIdx].bounce, events);
      collidePads(sq, G.pads, G.mods, events);
      for (const ring of G.rings) {
        const hit = segmentRingPass(prev.px, prev.py, sq.x, sq.y, ring);
        if (hit) handleRing(ring, hit);
      }
      collectBonuses(sq, G.bonuses, events);
    }
    for (const ev of events) {
      if (ev.type === 'bounce') { sndBounce(ev.power); spawnParticles(G.particles, ev.x, ev.y, 6, '#aef4ff', 160, 0.35, 1.5, 3); }
      else if (ev.type === 'pad') { sndBounce(0.6 + ev.power * 0.4); spawnShockwave(G.shockwaves, ev.x, ev.y, '#ff7ad9', 90); spawnParticles(G.particles, ev.x, ev.y, 14, '#ff7ad9', 300, 0.5, 2, 4); }
      else if (ev.type === 'bonus') handleBonus(G.bonuses.find(b => b.x === ev.x && b.y === ev.y));
    }
    // trail
    sq.trail.push({ x: sq.x, y: sq.y });
    if (sq.trail.length > 16) sq.trail.shift();
    // ευθυγράμμιση γωνίας με την ταχύτητα + stretch
    const sp = Math.hypot(sq.vx, sq.vy);
    if (sp > 60) {
      const targetA = Math.atan2(sq.vy, sq.vx);
      let da = targetA - sq.angle;
      while (da > Math.PI) da -= 2 * Math.PI;
      while (da < -Math.PI) da += 2 * Math.PI;
      sq.angle += da * Math.min(1, dt * 10);
      const k = clamp(sp / PHYS.maxSpeed, 0, 1) * 0.30;
      sq.squashTarget = { x: 1 + k, y: 1 - k * 0.6 };
    }
    // τέλος βολής
    const fell = sq.y > H + 90;
    if (sp < PHYS.stopSpeed && !fell) sq.restT += dt; else sq.restT = 0;
    if (fell || sq.restT > PHYS.stopTime || sq.flightT > PHYS.maxFlight) endFling();
  }

  squishSpring(sq, dt, tx);

  if (G.state === 'clear') {
    G.clearT -= dt;
    if (G.clearT <= 0) openDraft();
  }
}

// ---------- render ----------
function render() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pal = paletteFor(G.wave);
  drawBackground(ctx, G.t, pal, G.dust);

  if (G.state === 'menu') { drawMenu(); vignette(ctx); return; }

  // pads, bonuses, rings
  for (const pad of G.pads) drawPad(ctx, pad, G.t);
  for (const b of G.bonuses) if (!b.taken) drawBonus(ctx, b, G.t);
  for (const ring of G.rings) drawRing(ctx, ring, G.t);

  // launcher + squishy + trail + aim
  const sq = G.sq;
  if (G.state !== 'draft') drawLauncher(ctx, sq, G.aiming, G.pull);
  if (sq.state === 'flight') drawTrail(ctx, sq);
  drawSquishy(ctx, sq, G.t);
  if (G.aiming && G.state === 'play') {
    const len = Math.hypot(G.pull.x, G.pull.y);
    if (len > 4) drawAim(ctx, sq, { x: -G.pull.x / len, y: -G.pull.y / len }, clamp(len / PHYS.maxPull, 0, 1));
  }

  // effects
  for (const p of G.particles) drawParticle(ctx, p);
  for (const s of G.shockwaves) drawShockwave(ctx, s);
  for (const p of G.popups) drawPopup(ctx, p);

  drawHUD();
  if (G.state === 'clear') drawCenterText('ΚΥΜΑ ' + G.wave + ' ΟΛΟΚΛΗΡΩΘΗΚΕ!', H * 0.42, '#7dffd4', 40);
  if (G.state === 'draft') drawDraft();
  if (G.state === 'over') drawOver();

  vignette(ctx);
}

// ---------- HUD ----------
function drawHUD() {
  ctx.save();
  ctx.textBaseline = 'top';
  // score
  ctx.textAlign = 'left';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(15,8,35,0.7)';
  ctx.strokeText(String(G.score), 16, 12);
  ctx.fillStyle = '#ffffff'; ctx.fillText(String(G.score), 16, 12);
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText('ΡΕΚΟΡ ' + G.best, 18, 52);

  // wave + progress
  const target = waveTarget(G.wave);
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(15,8,35,0.7)';
  const wtxt = 'ΚΥΜΑ ' + G.wave;
  ctx.strokeText(wtxt, W / 2, 14); ctx.fillStyle = '#7ef0ff'; ctx.fillText(wtxt, W / 2, 14);
  const bw = 190, bx = W / 2 - bw / 2, by = 42;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  rr(ctx, bx, by, bw, 10, 5); ctx.fill();
  ctx.fillStyle = '#7dffd4';
  rr(ctx, bx, by, bw * clamp(G.score / target, 0, 1), 10, 5); ctx.fill();

  // tries (τελείες)
  ctx.textAlign = 'right';
  for (let i = 0; i < waveTries(G.wave) + G.mods.triesBonus; i++) {
    ctx.beginPath();
    ctx.arc(W - 22 - i * 20, 26, 6, 0, Math.PI * 2);
    ctx.fillStyle = i < G.tries ? '#ffe066' : 'rgba(255,255,255,0.22)';
    ctx.fill();
  }

  // mute
  const m = G.muteRect;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  rr(ctx, m.x, m.y, m.w, m.h, 10); ctx.fill();
  ctx.font = '22px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(SND.muted ? '🔇' : '🔊', m.x + m.w / 2, m.y + m.h / 2 + 1);

  // chips: σχήμα & υφή (μόνο στο play)
  G.chipRects = [];
  if (G.state === 'play') {
    const chips = [
      { kind: 'shape', label: SHAPES[G.shapeIdx].name, x: 14, y: H - 64 },
      { kind: 'texture', label: TEXTURES[G.textureIdx].name, x: 14, y: H - 108 }
    ];
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const c of chips) {
      ctx.font = 'bold 15px system-ui, sans-serif';
      const wTxt = ctx.measureText(c.label).width;
      const rect = { x: c.x, y: c.y, w: wTxt + 44, h: 36 };
      G.chipRects.push({ kind: c.kind, rect });
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      rr(ctx, rect.x, rect.y, rect.w, rect.h, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
      // mini εικονίδιο σχήματος
      ctx.save();
      ctx.translate(rect.x + 20, rect.y + 18);
      ctx.scale(0.32, 0.32);
      if (c.kind === 'shape') PAINTERS[SHAPES[G.shapeIdx].id](ctx, 34, SHAPES[G.shapeIdx].c);
      else {
        ctx.fillStyle = '#ff9ad5';
        ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = '#fff';
      ctx.fillText(c.label, rect.x + 42, rect.y + 19);
    }
  }
  ctx.restore();
}

// ---------- οθόνες ----------
function drawCenterText(text, y, c, size) {
  ctx.save();
  ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(15,8,35,0.8)';
  ctx.strokeText(text, W / 2, y);
  ctx.fillStyle = c;
  ctx.fillText(text, W / 2, y);
  ctx.restore();
}

function drawMenu() {
  // bouncing demo squishy
  const demo = { x: W / 2, y: H * 0.52 + Math.sin(G.t * 2.4) * 14, angle: Math.sin(G.t * 2.4) * 0.12,
    squash: { x: 1 - Math.max(0, Math.sin(G.t * 2.4)) * 0.18, y: 1 + Math.max(0, Math.sin(G.t * 2.4)) * 0.14 },
    squashV: { x: 0, y: 0 }, squashRot: 0, shapeIdx: 0, textureIdx: 0, trail: [], r: 37 };
  drawSquishy(ctx, demo, G.t);
  drawCenterText('SQUISHY FLING', H * 0.30, '#ffe066', 52);
  drawCenterText('Ζούληξέ το • Σημάδεψε • Πέτα το!', H * 0.68, '#ffffff', 22);
  drawCenterText('Πάτα για να παίξεις', H * 0.80 + Math.sin(G.t * 4) * 5, '#7dffd4', 26);
  if (G.best > 0) drawCenterText('ΡΕΚΟΡ: ' + G.best, H * 0.88, 'rgba(255,255,255,0.75)', 18);
}

function drawDraft() {
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,26,0.72)';
  ctx.fillRect(0, 0, W, H);
  drawCenterText('ΔΙΑΛΕΞΕ ΜΙΑ ΚΑΡΤΑ!', 300, '#ffe066', 34);
  for (let i = 0; i < G.draftCards.length; i++) {
    const card = G.draftCards[i], r = G.cardRects[i];
    const bob = Math.sin(G.t * 3 + i) * 5;
    ctx.save();
    ctx.translate(0, bob);
    // κάρτα
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, '#3b2a6e'); g.addColorStop(1, '#241a4a');
    ctx.fillStyle = g;
    rr(ctx, r.x, r.y, r.w, r.h, 18); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#8f6bff'; ctx.stroke();
    // εικονίδιο
    ctx.font = '44px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(card.icon, r.x + r.w / 2, r.y + 56);
    // τίτλος
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#7ef0ff';
    wrapText(card.title, r.x + r.w / 2, r.y + 112, r.w - 20, 19);
    // περιγραφή
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    wrapText(card.desc, r.x + r.w / 2, r.y + 158, r.w - 20, 17);
    ctx.restore();
  }
  ctx.restore();
}
function wrapText(text, cx, y, maxW, lh) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, cx, yy); line = w; yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, cx, yy);
}

function drawOver() {
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,26,0.78)';
  ctx.fillRect(0, 0, W, H);
  drawCenterText('ΤΕΛΟΣ ΠΑΙΧΝΙΔΙΟΥ!', H * 0.22, '#ff8fa0', 40);
  drawCenterText('Πόντοι: ' + G.score, H * 0.30, '#ffffff', 30);
  drawCenterText('Έφτασες στο κύμα ' + G.wave, H * 0.35, '#7ef0ff', 20);
  if (G.score >= G.best && G.score > 0) drawCenterText('ΝΕΟ ΡΕΚΟΡ!', H * 0.40, '#ffe066', 24);
  // top 5
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = '#aef4ff';
  ctx.fillText('🏆 TOP ΠΑΙΚΤΕΣ', W / 2, H * 0.47);
  ctx.font = '16px system-ui, sans-serif';
  const top = (G.lbTop && G.lbTop.length ? G.lbTop : []).slice(0, 5);
  if (!top.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText('—', W / 2, H * 0.47 + 30);
  }
  top.forEach((e, i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? '#ffe066' : '#ffffff';
    ctx.fillText((i + 1) + '. ' + String(e.name).slice(0, 12), W / 2 - 110, H * 0.47 + 28 + i * 26);
    ctx.textAlign = 'right';
    ctx.fillText(String(e.score), W / 2 + 110, H * 0.47 + 28 + i * 26);
  });
  drawCenterText('Πάτα οπουδήποτε για ξανά!', H * 0.86 + Math.sin(G.t * 4) * 5, '#7dffd4', 24);
  ctx.restore();
}

// ---------- boot ----------
lbInit();
lbRefresh(arr => { G.lbTop = arr; });
G.sq = makeSquishy(0, 0); // demo squishy για το menu
requestAnimationFrame(frame);
