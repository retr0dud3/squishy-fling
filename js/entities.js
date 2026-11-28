'use strict';
/* ============================================================
   Squishy Fling — entities.js
   Active Squishy (σχήμα+υφή), Target Rings (σταθεροί/κινούμενοι/
   διπλοί/πολλαπλασιαστές), Bonus stars, Bounce pads, Particles,
   Shockwaves, Popups + spawn κύματος.
   ============================================================ */

function makeSquishy(shapeIdx, textureIdx) {
  const sh = SHAPES[shapeIdx];
  return {
    shapeIdx, textureIdx,
    x: LAUNCHER.x, y: LAUNCHER.y - sh.r,
    vx: 0, vy: 0, angV: 0, angle: 0,
    r: sh.r,
    squash: { x: 1, y: 1 }, squashV: { x: 0, y: 0 }, squashTarget: null, squashRot: 0,
    trail: [],
    state: 'idle',          // idle | flight
    restT: 0, flightT: 0,
    combo: 1,
    ringsRef: null
  };
}

// ---------- spawn κύματος ----------
function spawnWave(wave, mods) {
  const rings = [], pads = [], bonuses = [];
  const n = WAVES.ringCount(wave);
  const placed = [];
  let guard = 0;
  while (rings.length < n && guard++ < 400) {
    const x = 70 + Math.random() * (W - 140);
    const y = 170 + Math.random() * 500;
    if (Math.abs(x - LAUNCHER.x) < 110 && y > 700) continue;      // μακριά από εκτοξευτή
    let ok = true;
    for (const p of placed) if (dist2(x, y, p.x, p.y) < 135 * 135) { ok = false; break; }
    if (!ok) continue;
    placed.push({ x, y });

    const moving = Math.random() < WAVES.movingChance(wave);
    const gold = !moving && Math.random() < WAVES.goldChance(wave);
    const dbl = !gold && Math.random() < WAVES.doubleChance(wave);
    const R = (44 + Math.random() * 14) * mods.ringScale * (gold ? 1.1 : 1);
    rings.push({
      x, y, baseX: x, baseY: y,
      move: moving ? {
        axis: Math.random() < 0.5 ? 'x' : 'y',
        amp: 40 + Math.random() * 55,
        speed: 0.8 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2
      } : null,
      angle: (Math.random() - 0.5) * 0.9 + (Math.random() < 0.3 ? Math.PI / 2 : 0),
      R, hole: R * 0.60,
      mult: dbl ? 2 : 1,
      gold,
      passed: false, flash: 0, phase: Math.random() * Math.PI * 2
    });
  }
  // pads
  const np = WAVES.padCount(wave);
  guard = 0;
  while (pads.length < np && guard++ < 200) {
    const x = 90 + Math.random() * (W - 180);
    const y = 300 + Math.random() * 380;
    let ok = true;
    for (const p of placed) if (dist2(x, y, p.x, p.y) < 120 * 120) { ok = false; break; }
    if (!ok) continue;
    placed.push({ x, y });
    pads.push({ x, y, r: 26, phase: Math.random() * Math.PI * 2 });
  }
  // bonus stars
  guard = 0;
  while (bonuses.length < WAVES.bonusCount && guard++ < 200) {
    const x = 60 + Math.random() * (W - 120);
    const y = 150 + Math.random() * 520;
    let ok = true;
    for (const p of placed) if (dist2(x, y, p.x, p.y) < 90 * 90) { ok = false; break; }
    if (!ok) continue;
    placed.push({ x, y });
    bonuses.push({ x, y, r: 15, taken: false, phase: Math.random() * Math.PI * 2 });
  }
  return { rings, pads, bonuses };
}

function updateRingMotion(ring, t) {
  if (!ring.move) return;
  const m = ring.move;
  const off = Math.sin(t * m.speed + m.phase) * m.amp;
  if (m.axis === 'x') ring.x = clamp(ring.baseX + off, ring.R + 8, W - ring.R - 8);
  else ring.y = clamp(ring.baseY + off, ring.R + 8, H - 220);
}

// ---------- particles ----------
function spawnParticles(arr, x, y, n, color, speed, life, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = speed * (0.3 + Math.random() * 0.7);
    arr.push({
      x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - speed * 0.25,
      r: rMin + Math.random() * (rMax - rMin),
      life: life * (0.6 + Math.random() * 0.4), maxLife: life,
      c: color
    });
  }
}
function updateParticles(arr, dt) {
  for (let i = arr.length - 1; i >= 0; i--) {
    const p = arr[i];
    p.life -= dt;
    if (p.life <= 0) { arr.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 500 * dt; p.vx *= (1 - 1.6 * dt);
  }
}

// ---------- shockwaves ----------
function spawnShockwave(arr, x, y, c, r1) {
  arr.push({ x, y, r0: 10, r1: r1 || 120, life: 0.45, maxLife: 0.45, c });
}
function updateShockwaves(arr, dt) {
  for (let i = arr.length - 1; i >= 0; i--) {
    arr[i].life -= dt;
    if (arr[i].life <= 0) arr.splice(i, 1);
  }
}

// ---------- popups ----------
function spawnPopup(arr, x, y, text, c, size) {
  arr.push({ x, y, text, c: c || '#fff', size: size || 34, life: 1.0, maxLife: 1.0 });
}
function updatePopups(arr, dt) {
  for (let i = arr.length - 1; i >= 0; i--) {
    arr[i].life -= dt * 0.9;
    if (arr[i].life <= 0) arr.splice(i, 1);
  }
}

// ---------- ambient dust στο φόντο ----------
function makeDust(n) {
  const arr = [];
  const cols = ['#ffffff', '#aef4ff', '#ffd7f2', '#fff3b0'];
  for (let i = 0; i < n; i++) {
    arr.push({
      x: Math.random() * W, y: Math.random() * H,
      r: 1 + Math.random() * 2.6,
      sp: 8 + Math.random() * 22,
      ph: Math.random() * Math.PI * 2,
      a: 0.25 + Math.random() * 0.5,
      c: cols[i % cols.length]
    });
  }
  return arr;
}
function updateDust(arr, dt) {
  for (const p of arr) {
    p.y -= p.sp * dt;
    p.x += Math.sin(p.y * 0.01 + p.ph) * 8 * dt;
    if (p.y < -6) { p.y = H + 6; p.x = Math.random() * W; }
  }
}
