'use strict';
/* ============================================================
   Squishy Mold — entities.js
   Moldable Squishy (σχήμα + υφή + spring mesh), Target Mold /
   Silhouette, κρυμμένα αστέρια-στόχοι, Particles, Shockwaves,
   Popups + spawn κύματος.
   ============================================================ */

function makeSquishy(shapeIdx, textureIdx) {
  const sh = SHAPES[shapeIdx];
  return {
    shapeIdx, textureIdx,
    cx: ARENA.cx, cy: ARENA.cy,
    r: sh.r,
    mesh: makeMesh(sh, sh.r),
    state: 'idle'
  };
}

// καλούπι-στόχος: διαφορετικό σχήμα από το squishy, ίδιου εμβαδού
function makeMold(wave, squishyShapeIdx) {
  let ti;
  do { ti = Math.floor(Math.random() * SHAPES.length); } while (ti === squishyShapeIdx);
  const target = SHAPES[ti], cur = SHAPES[squishyShapeIdx];
  const scale = cur.r * Math.sqrt(cur.area / target.area) * 0.98;
  return {
    shapeIdx: ti,
    x: ARENA.cx + (Math.random() - 0.5) * 30,
    y: ARENA.cy + (Math.random() - 0.5) * 30,
    scale,
    rot: (Math.random() - 0.5) * 2 * WAVES.moldRot,
    profile: target.profile,
    flash: 0
  };
}

// κρυμμένα αστέρια μέσα στο καλούπι
function makeStars(mold, count) {
  const stars = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU;
    const f = 0.3 + Math.random() * 0.45;
    const r = moldRAt(mold, a) * f;
    stars.push({
      x: mold.x + Math.cos(a + mold.rot) * r,
      y: mold.y + Math.sin(a + mold.rot) * r,
      r: 16, taken: false, phase: Math.random() * TAU
    });
  }
  return stars;
}

// ---------- spawn κύματος ----------
function spawnWave(wave, mods) {
  const shapeIdx = (wave - 1) % SHAPES.length;      // το squishy αλλάζει κάθε κύμα
  const textureIdx = (typeof G !== 'undefined' && G) ? G.textureIdx : 0;
  const sq = makeSquishy(shapeIdx, textureIdx);
  const mold = makeMold(wave, shapeIdx);
  const stars = makeStars(mold, WAVES.starCount(wave));
  return { sq, mold, stars };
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
