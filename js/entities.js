'use strict';
/* ============================================================
   Squishy Mold v2.1 — entities.js
   Moldable Squishy (σχήμα-πρωταγωνιστής + υφή + spring mesh),
   φωτεινοί στόχοι-αστέρια γύρω του, Particles, Shockwaves,
   Popups + spawn κύματος.
   ============================================================ */

function makeSquishy(shapeIdx, textureIdx) {
  const sh = SHAPES[shapeIdx];
  return {
    shapeIdx, textureIdx,
    cx: ARENA.cx, cy: ARENA.cy,   // αγκυρωμένο κέντρο
    r: sh.r,
    mesh: makeMesh(sh, sh.r),
    state: 'idle'
  };
}

// ---------- στόχοι γύρω από το κέντρο ----------
function targetPos(placed) {
  for (let tries = 0; tries < 60; tries++) {
    const a = Math.random() * TAU;
    const d = WAVES.targetDistMin + Math.random() * (WAVES.targetDistMax - WAVES.targetDistMin);
    const x = clamp(ARENA.cx + Math.cos(a) * d, ARENA.minX, ARENA.maxX);
    const y = clamp(ARENA.cy + Math.sin(a) * d, ARENA.minY, ARENA.maxY);
    let ok = true;
    for (const p of placed) if (dist2(x, y, p.x, p.y) < 95 * 95) { ok = false; break; }
    if (ok) return { x, y };
  }
  return { x: ARENA.cx + 220, y: ARENA.cy - 200 };
}
function makeTarget(placed) {
  const { x, y } = targetPos(placed);
  const t = { x, y, r: WAVES.targetR, phase: Math.random() * TAU };
  placed.push(t);
  return t;
}

// ---------- spawn κύματος ----------
function spawnWave(wave, mods, shapeIdx, textureIdx) {
  const sq = makeSquishy(shapeIdx, textureIdx);
  const n = WAVES.activeTargets(wave) + (mods.extraTargets || 0);
  const placed = [];
  const targets = [];
  for (let i = 0; i < n; i++) targets.push(makeTarget(placed));
  return { sq, targets, needed: WAVES.targetsPerWave(wave) };
}

// ---------- particles ----------
function spawnParticles(arr, x, y, n, color, speed, life, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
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

// ---------- ambient dust ----------
function makeDust(n) {
  const arr = [];
  const cols = ['#ffffff', '#aef4ff', '#ffd7f2', '#fff3b0'];
  for (let i = 0; i < n; i++) {
    arr.push({
      x: Math.random() * W, y: Math.random() * H,
      r: 1 + Math.random() * 2.6,
      sp: 8 + Math.random() * 22,
      ph: Math.random() * TAU,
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
