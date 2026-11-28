'use strict';
/* ============================================================
   Squishy Mold — physics.js
   2D soft-body radial spring mesh με σταθερό dt: τοπική
   παραμόρφωση/τράβηγμα όσο κρατάς & σέρνεις, ελαστική
   επαναφορά με ταλάντωση στο άφημα, υπολογισμός ποσοστού
   ταιριάσματος (coverage/overflow) με το καλούπι-στόχο.
   ============================================================ */

const DT = 1 / 120;

// ---------- mesh ----------
function makeMesh(shape, r) {
  const m = { r: new Float64Array(MESH_N), rv: new Float64Array(MESH_N), r0: new Float64Array(MESH_N) };
  for (let i = 0; i < MESH_N; i++) { m.r[i] = m.r0[i] = shape.profile[i] * r; }
  return m;
}

// ακτίνα του mesh στη γωνία a (γραμμική παρεμβολή)
function rAt(sq, a) {
  a = wrapAngle(a);
  const x = a / TAU * MESH_N, i0 = Math.floor(x) % MESH_N, i1 = (i0 + 1) % MESH_N;
  return lerp(sq.mesh.r[i0], sq.mesh.r[i1], x - Math.floor(x));
}
// ακτίνα καλουπιού σε world γωνία a
function moldRAt(mold, a) {
  a = wrapAngle(a - mold.rot);
  const x = a / TAU * MESH_N, i0 = Math.floor(x) % MESH_N, i1 = (i0 + 1) % MESH_N;
  return lerp(mold.profile[i0], mold.profile[i1], x - Math.floor(x)) * mold.scale;
}

// ---------- ένα βήμα του soft-body ----------
// sq: {cx,cy,mesh}, pointer: {x,y} ή null
function stepMesh(sq, dt, mods, tx, pointer, dragging) {
  const sh = SHAPES[sq.shapeIdx];
  const lc = meshCenter(sq);
  const k = SPRING.k * mods.kMul * tx.kMul;
  const damp = SPRING.damp * mods.dampMul * tx.dampMul;
  const grabR = GRAB.radius * mods.grabR;
  const grabP = GRAB.power * mods.grabPower;

  // το σώμα ακολουθεί απαλά τον δείκτη (με όρια αρένας)
  if (dragging && pointer) {
    const txp = clamp(pointer.x, ARENA.minX, ARENA.maxX);
    const typ = clamp(pointer.y, ARENA.minY, ARENA.maxY);
    sq.cx += (txp - sq.cx) * Math.min(1, dt * 5);
    sq.cy += (typ - sq.cy) * Math.min(1, dt * 5);
  }

  const m = sq.mesh;
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU, dx = Math.cos(a), dy = Math.sin(a);
    const avg = (m.r[(i - 1 + MESH_N) % MESH_N] + m.r[(i + 1) % MESH_N]) / 2;
    let acc = -k * (m.r[i] - m.r0[i]) - damp * m.rv[i] + SPRING.couple * (avg - m.r[i]);
    // τοπική παραμόρφωση από τον δείκτη
    if (dragging && pointer) {
      const px = lc.x + dx * m.r[i], py = lc.y + dy * m.r[i];
      const d = Math.hypot(px - pointer.x, py - pointer.y);
      if (d < grabR) {
        const infl = Math.pow(1 - d / grabR, 2);
        // στόχος: προβολή του διανύσματος center→pointer πάνω στη διεύθυνση του σημείου
        let rt = (pointer.x - lc.x) * dx + (pointer.y - lc.y) * dy;
        rt = clamp(rt, m.r0[i] * SPRING.minFrac, m.r0[i] * SPRING.maxFrac);
        acc += grabP * (rt - m.r[i]) * infl;
      }
    }
    m.rv[i] += acc * dt;
    m.r[i] += m.rv[i] * dt;
    m.r[i] = clamp(m.r[i], m.r0[i] * SPRING.minFrac, m.r0[i] * SPRING.maxFrac);
  }
}

// πόσο παραμορφωμένο είναι τώρα (0..1) — για ήχο stretch & juice
function deformationLevel(sq) {
  const m = sq.mesh;
  let s = 0;
  for (let i = 0; i < MESH_N; i++) s += Math.abs(m.r[i] - m.r0[i]) / m.r0[i];
  return clamp(s / MESH_N * 4, 0, 1);
}

// ---------- containment ----------
function pointInSquishy(sq, x, y) {
  const lc = meshCenter(sq);
  const dx = x - lc.x, dy = y - lc.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  return d <= rAt(sq, Math.atan2(dy, dx)) + 2;
}
function moldContains(mold, x, y) {
  const dx = x - mold.x, dy = y - mold.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  return d <= moldRAt(mold, Math.atan2(dy, dx)) + 2;
}

// ---------- ποσοστό ταιριάσματος squishy vs καλούπι ----------
// coverage: πόσα σημεία του περιγράμματος του καλουπιού καλύπτονται από το squishy
// overflow: πόσα σημεία του squishy βγαίνουν έξω από το καλούπι
function computeMatch(sq, mold, mods) {
  let covered = 0;
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU + mold.rot;
    const r = moldRAt(mold, a);
    if (pointInSquishy(sq, mold.x + Math.cos(a) * r, mold.y + Math.sin(a) * r)) covered++;
  }
  const coverage = covered / MESH_N;
  const pts = contourWorld(sq);
  let outside = 0;
  for (const p of pts) if (!moldContains(mold, p[0], p[1])) outside++;
  const overflow = outside / MESH_N;
  return clamp(coverage - overflow * mods.overflowPenalty, 0, 1);
}

// στόχοι για το snap: ακτίνες mesh = καλούπι (μετά το κούμπωμα)
function snapTargets(sq, mold) {
  const t = new Float64Array(MESH_N);
  for (let i = 0; i < MESH_N; i++) t[i] = moldRAt(mold, i / MESH_N * TAU);
  return t;
}
