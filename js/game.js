'use strict';
/* ============================================================
   Squishy Mold — game.js
   Main loop με σταθερό dt, pointer press/drag/release (τοπική
   παραμόρφωση squishy), match με καλούπι-στόχο & snap, timer
   χαλαρού ρυθμού, 3-card upgrade draft ανάμεσα στα κύματα,
   Game Over / instant retry, HUD, leaderboard glue.
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const G = {
  state: 'menu',            // menu | play | snap | clear | draft | over
  t: 0,
  wave: 1, score: 0, tries: 0, combo: 1,
  best: 0,
  mods: null,
  sq: null, mold: null, stars: [],
  timer: 0, match: 0,
  dragging: false,
  pointer: { x: W / 2, y: H / 2 },
  snapT: 0, snapFrom: null, snapTo: null,
  clearT: 0,
  particles: [], shockwaves: [], popups: [],
  dust: makeDust(42),
  draftCards: [], cardRects: [],
  lbTop: [],
  textureIdx: 0,
  lastTickSec: -1,
  muteRect: { x: W - 52, y: 10, w: 42, h: 42 },
  chipRects: []
};

function freshMods() {
  return {
    grabR: 1, grabPower: 1,
    threshold: WAVES.threshold, overflowPenalty: 0.55,
    kMul: 1, dampMul: 1, matchGain: 1,
    timeBonus: 0, comboBonus: 0
  };
}
try { G.best = JSON.parse(localStorage.getItem(SAVE_KEY) || '{"best":0}').best || 0; } catch (e) { G.best = 0; }

// ---------- canvas sizing ----------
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

// ---------- run / wave ----------
function newRun() {
  G.wave = 1; G.score = 0; G.combo = 1; G.mods = freshMods();
  G.particles.length = 0; G.shockwaves.length = 0; G.popups.length = 0;
  LB.submitted = false;
  startWave();
  G.state = 'play';
}
function startWave() {
  G.tries = WAVES.baseTries;
  resetAttempt();
  sndSetWave(G.wave);
  spawnPopup(G.popups, W / 2, 130, 'ΚΥΜΑ ' + G.wave, '#7ef0ff', 44);
}
function resetAttempt() { // ίδιο κύμα, νέα προσπάθεια (νέο καλούπι, μηδενικό timer)
  const w = spawnWave(G.wave, G.mods);
  G.sq = w.sq;
  G.sq.textureIdx = G.textureIdx;
  G.mold = w.mold;
  G.stars = w.stars;
  G.timer = waveTime(G.wave) + G.mods.timeBonus;
  G.match = 0; G.lastTickSec = -1;
  G.dragging = false;
  G.state = 'play';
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

// ---------- snap & clear ----------
function startSnap() {
  G.state = 'snap';
  G.snapT = 0;
  G.snapFrom = new Float64Array(G.sq.mesh.r);
  G.snapTo = snapTargets(G.sq, G.mold);
  G.dragging = false;
  sndStretchStop();
  sndSnap(G.combo);
  G.mold.flash = 1;
  spawnShockwave(G.shockwaves, G.mold.x, G.mold.y, '#aef4ff', G.mold.scale * 1.6);
  spawnParticles(G.particles, G.mold.x, G.mold.y, 40, '#aef4ff', 420, 0.9, 2, 6);
}
function finishSnap() {
  const pts = Math.round(SCORE.mold * (G.combo + G.mods.comboBonus));
  G.score += pts;
  spawnPopup(G.popups, G.mold.x, G.mold.y - 40, 'SNAP! +' + pts, '#7dffd4', 40);
  if (G.combo > 1) spawnPopup(G.popups, G.mold.x, G.mold.y - 86, 'MOLD COMBO x' + G.combo, '#ffe066', 26);
  G.combo = Math.min(SCORE.maxCombo, G.combo + 1);
  G.state = 'clear'; G.clearT = 1.3;
  sndWaveClear();
  spawnShockwave(G.shockwaves, G.mold.x, G.mold.y, '#ffffff', G.mold.scale * 2.2);
  spawnParticles(G.particles, G.mold.x, G.mold.y, 50, '#ffd7f2', 520, 1.1, 2, 6);
}

// ---------- draft ----------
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
}

// ---------- input ----------
function inRect(p, r) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  audioInit();
  const p = toLogical(e);
  G.pointer = p;

  if (inRect(p, G.muteRect)) { sndToggleMute(); sndTap(); return; }

  if (G.state === 'menu') { sndTap(); newRun(); return; }
  if (G.state === 'over') { sndTap(); newRun(); return; }
  if (G.state === 'draft') {
    for (let i = 0; i < G.cardRects.length; i++) if (inRect(p, G.cardRects[i])) { pickCard(i); return; }
    return;
  }
  if (G.state === 'play') {
    // texture chip κάτω αριστερά
    for (const chip of G.chipRects) {
      if (inRect(p, chip.rect)) {
        G.textureIdx = (G.textureIdx + 1) % TEXTURES.length;
        if (G.sq) G.sq.textureIdx = G.textureIdx;
        sndTap();
        return;
      }
    }
    G.dragging = true;
    sndStretchStart();
  }
}, { passive: false });

canvas.addEventListener('pointermove', e => {
  e.preventDefault();
  G.pointer = toLogical(e);
}, { passive: false });

function releasePointer(e) {
  if (e) { try { e.preventDefault(); } catch (err) {} G.pointer = toLogical(e); }
  if (G.dragging) { G.dragging = false; sndStretchStop(); }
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
  if (G.mold && G.mold.flash > 0) G.mold.flash = Math.max(0, G.mold.flash - dt * 2);

  const sq = G.sq;
  if (!sq) return;
  const tx = TEXTURES[sq.textureIdx];

  if (G.state === 'play') {
    // timer
    G.timer -= dt;
    const sec = Math.ceil(G.timer);
    if (sec <= 5 && sec >= 1 && sec !== G.lastTickSec) { G.lastTickSec = sec; sndTick(); }
    if (G.timer <= 0) {
      G.timer = 0;
      G.tries--;
      G.combo = 1;
      sndFail();
      spawnPopup(G.popups, W / 2, H * 0.4, 'ΧΡΟΝΟΣ!', '#ff8fa0', 40);
      if (G.tries <= 0) { gameOver(); return; }
      resetAttempt();
      return;
    }
    // soft-body
    stepMesh(sq, dt, G.mods, tx, G.pointer, G.dragging);
    sndStretch(deformationLevel(sq));
    // match με το καλούπι
    G.match = computeMatch(sq, G.mold, G.mods);
    // συλλογή αστεριών
    for (const s of G.stars) {
      if (!s.taken && pointInSquishy(sq, s.x, s.y)) {
        s.taken = true;
        const pts = Math.round(SCORE.star * G.combo);
        G.score += pts;
        sndStar();
        spawnParticles(G.particles, s.x, s.y, 14, '#ffe066', 260, 0.55, 2, 4);
        spawnPopup(G.popups, s.x, s.y - 16, '+' + pts, '#ffe066', 24);
      }
    }
    // κούμπωμα!
    if (G.match * G.mods.matchGain >= G.mods.threshold) startSnap();
  } else if (G.state === 'snap') {
    G.snapT += dt;
    const k = clamp(G.snapT / 0.35, 0, 1);
    const ease = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2); // easeOutBack-ish
    for (let i = 0; i < MESH_N; i++) {
      G.sq.mesh.r[i] = lerp(G.snapFrom[i], G.snapTo[i], clamp(ease, 0, 1.15));
      G.sq.mesh.rv[i] = 0;
    }
    const c = meshCenter(G.sq);
    G.sq.cx += (G.mold.x - c.x) * Math.min(1, dt * 10);
    G.sq.cy += (G.mold.y - c.y) * Math.min(1, dt * 10);
    if (k >= 1) finishSnap();
  }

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

  if (G.mold) drawMold(ctx, G.mold, G.state === 'play' ? G.match : (G.state === 'snap' || G.state === 'clear' ? 1 : G.match), G.t);
  for (const s of G.stars) if (!s.taken) drawStarToken(ctx, s, G.t);
  if (G.sq) drawSquishy(ctx, G.sq, G.t);
  if (G.dragging && G.state === 'play') drawGrabRipple(ctx, G.pointer, G.t);

  for (const p of G.particles) drawParticle(ctx, p);
  for (const s of G.shockwaves) drawShockwave(ctx, s);
  for (const p of G.popups) drawPopup(ctx, p);

  drawHUD();
  if (G.state === 'clear') drawCenterText('ΤΕΛΕΙΟ ΤΑΙΡΙΑΞΕ!', W / 2, H * 0.2, '#7dffd4', 42);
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

  // wave + combo
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(15,8,35,0.7)';
  const wtxt = 'ΚΥΜΑ ' + G.wave + (G.combo > 1 ? '  •  COMBO x' + G.combo : '');
  ctx.strokeText(wtxt, W / 2, 14); ctx.fillStyle = G.combo > 1 ? '#ffe066' : '#7ef0ff'; ctx.fillText(wtxt, W / 2, 14);

  // timer bar
  const total = waveTime(G.wave) + G.mods.timeBonus;
  const bw = 200, bx = W / 2 - bw / 2, by = 44;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  rr(ctx, bx, by, bw, 10, 5); ctx.fill();
  const tf = clamp(G.timer / total, 0, 1);
  ctx.fillStyle = tf > 0.3 ? '#7dffd4' : (tf > 0.15 ? '#ffe066' : '#ff8fa0');
  rr(ctx, bx, by, bw * tf, 10, 5); ctx.fill();

  // tries
  ctx.textAlign = 'right';
  for (let i = 0; i < WAVES.baseTries; i++) {
    ctx.beginPath();
    ctx.arc(W - 22 - i * 20, 26, 6, 0, TAU);
    ctx.fillStyle = i < G.tries ? '#ffe066' : 'rgba(255,255,255,0.22)';
    ctx.fill();
  }

  // match % (μικρό, κάτω από το wave)
  if (G.state === 'play' && G.mold) {
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const pct = Math.round(G.match * 100);
    ctx.fillStyle = pct >= Math.round(G.mods.threshold * 100) ? '#7dffd4' : 'rgba(255,255,255,0.75)';
    ctx.fillText('ΤΑΙΡΙΑΖΕΙ ' + pct + '%', W / 2, 62);
  }

  // mute
  const m = G.muteRect;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  rr(ctx, m.x, m.y, m.w, m.h, 10); ctx.fill();
  ctx.font = '22px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(SND.muted ? '🔇' : '🔊', m.x + m.w / 2, m.y + m.h / 2 + 1);

  // texture chip (μόνο στο play)
  G.chipRects = [];
  if (G.state === 'play') {
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const label = TEXTURES[G.textureIdx].name;
    const rect = { x: 14, y: H - 64, w: ctx.measureText(label).width + 44, h: 36 };
    G.chipRects.push({ rect });
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, rect.x, rect.y, rect.w, rect.h, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ff9ad5';
    ctx.beginPath(); ctx.arc(rect.x + 20, rect.y + 18, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, rect.x + 42, rect.y + 19);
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
  // demo squishy που αναπνέει
  const demo = makeSquishy(0, 0);
  demo.cy = H * 0.54;
  // ήπια παραμόρφωση για το menu
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU;
    demo.mesh.r[i] = demo.mesh.r0[i] * (1 + Math.sin(G.t * 2.2 + a * 3) * 0.06);
  }
  drawSquishy(ctx, demo, G.t);
  drawCenterText('SQUISHY MOLD', W / 2, H * 0.28, '#ffe066', 50);
  drawCenterText('Ζούλα & πλάσε το στο καλούπι!', W / 2, H * 0.70, '#ffffff', 22);
  drawCenterText('Πάτα για να παίξεις', W / 2, H * 0.82 + Math.sin(G.t * 4) * 5, '#7dffd4', 26);
  if (G.best > 0) drawCenterText('ΡΕΚΟΡ: ' + G.best, W / 2, H * 0.90, 'rgba(255,255,255,0.75)', 18);
}

function drawDraft() {
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,26,0.72)';
  ctx.fillRect(0, 0, W, H);
  drawCenterText('ΔΙΑΛΕΞΕ ΜΙΑ ΚΑΡΤΑ!', W / 2, 300, '#ffe066', 34);
  for (let i = 0; i < G.draftCards.length; i++) {
    const card = G.draftCards[i], r = G.cardRects[i];
    const bob = Math.sin(G.t * 3 + i) * 5;
    ctx.save();
    ctx.translate(0, bob);
    const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    g.addColorStop(0, '#3b2a6e'); g.addColorStop(1, '#241a4a');
    ctx.fillStyle = g;
    rr(ctx, r.x, r.y, r.w, r.h, 18); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#8f6bff'; ctx.stroke();
    ctx.font = '44px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(card.icon, r.x + r.w / 2, r.y + 56);
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = '#7ef0ff';
    wrapText(card.title, r.x + r.w / 2, r.y + 112, r.w - 20, 19);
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
  drawCenterText('ΤΕΛΟΣ ΠΑΙΧΝΙΔΙΟΥ!', W / 2, H * 0.22, '#ff8fa0', 40);
  drawCenterText('Πόντοι: ' + G.score, W / 2, H * 0.30, '#ffffff', 30);
  drawCenterText('Έφτασες στο κύμα ' + G.wave, W / 2, H * 0.35, '#7ef0ff', 20);
  if (G.score >= G.best && G.score > 0) drawCenterText('ΝΕΟ ΡΕΚΟΡ!', W / 2, H * 0.40, '#ffe066', 24);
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
  drawCenterText('Πάτα οπουδήποτε για ξανά!', W / 2, H * 0.86 + Math.sin(G.t * 4) * 5, '#7dffd4', 24);
  ctx.restore();
}

// ---------- boot ----------
lbInit();
lbRefresh(arr => { G.lbTop = arr; });
requestAnimationFrame(frame);
