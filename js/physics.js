'use strict';
/* ============================================================
   Squishy Mold v2.1 — physics.js
   2D soft-body radial spring mesh με σταθερό dt, αγκυρωμένο
   κέντρο: τοπικό τράβηγμα/ζούληγμα όσο κρατάς & σέρνεις πάνω στο
   squishy, ελαστική επαναφορά με ταλάντωση στο άφημα,
   ανίχνευση αφής τεντωμένου άκρου με στόχο.
   ============================================================ */

const DT = 1 / 120;

// ---------- mesh ----------
function makeMesh(shape, r) {
  const m = { r: new Float64Array(MESH_N), rv: new Float64Array(MESH_N), r0: new Float64Array(MESH_N) };
  for (let i = 0; i < MESH_N; i++) { m.r[i] = m.r0[i] = shape.profile[i] * r; }
  return m;
}

function rAt(sq, a) { // ακτίνα mesh στη γωνία a
  a = wrapAngle(a);
  const x = a / TAU * MESH_N, i0 = Math.floor(x) % MESH_N, i1 = (i0 + 1) % MESH_N;
  return lerp(sq.mesh.r[i0], sq.mesh.r[i1], x - Math.floor(x));
}

// ---------- ένα βήμα του soft-body (κέντρο αγκυρωμένο) ----------
function stepMesh(sq, dt, mods, tx, pointer, dragging) {
  const lc = meshCenter(sq);
  const k = SPRING.k * mods.kMul * tx.kMul;
  const damp = SPRING.damp * mods.dampMul * tx.dampMul;
  const grabR = GRAB.radius * mods.grabR;
  const grabP = GRAB.power * mods.grabPower;

  const m = sq.mesh;
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU, dx = Math.cos(a), dy = Math.sin(a);
    const avg = (m.r[(i - 1 + MESH_N) % MESH_N] + m.r[(i + 1) % MESH_N]) / 2;
    let acc = -k * (m.r[i] - m.r0[i]) - damp * m.rv[i] + SPRING.couple * (avg - m.r[i]);
    let grabbed = false;
    if (dragging && pointer) {
      const px = lc.x + dx * m.r[i], py = lc.y + dy * m.r[i];
      const d = Math.hypot(px - pointer.x, py - pointer.y);
      if (d < grabR) {
        const infl = Math.pow(1 - d / grabR, 2);
        let rt = (pointer.x - lc.x) * dx + (pointer.y - lc.y) * dy; // προβολή center→pointer
        rt = clamp(rt, m.r0[i] * SPRING.minFrac, m.r0[i] * SPRING.maxFrac);
        // κινηματικό τράβηγμα: το σημείο ακολουθεί τον δείκτη (το ζελέ «δίνει» όσο σέρνεις)
        const follow = clamp(grabP * infl * dt * 2.5, 0, 0.92);
        const rOld = m.r[i];
        m.r[i] = lerp(m.r[i], rt, follow);
        m.rv[i] = (m.r[i] - rOld) / dt; // ταχύτητα για ταλάντωση στο άφημα
        m.r[i] = clamp(m.r[i], m.r0[i] * SPRING.minFrac, m.r0[i] * SPRING.maxFrac);
        grabbed = true;
      }
    }
    if (!grabbed) {
      m.rv[i] += acc * dt;
      m.r[i] += m.rv[i] * dt;
      m.r[i] = clamp(m.r[i], m.r0[i] * SPRING.minFrac, m.r0[i] * SPRING.maxFrac);
    }
  }
}

// πόσο παραμορφωμένο είναι τώρα (0..1) — για ήχο stretch & juice
function deformationLevel(sq) {
  const m = sq.mesh;
  let s = 0;
  for (let i = 0; i < MESH_N; i++) s += Math.abs(m.r[i] - m.r0[i]) / m.r0[i];
  return clamp(s / MESH_N * 4, 0, 1);
}

function pointInSquishy(sq, x, y) {
  const lc = meshCenter(sq);
  const dx = x - lc.x, dy = y - lc.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return true;
  return d <= rAt(sq, Math.atan2(dy, dx)) + 2;
}

// ---------- αν το τεντωμένο άκρο αγγίξει στόχο ----------
function tipTouches(sq, tgt) {
  const pts = contourWorld(sq);
  const rr = tgt.r + 8;
  for (let i = 0; i < MESH_N; i += 2) {
    if (dist2(pts[i][0], pts[i][1], tgt.x, tgt.y) < rr * rr) return true;
  }
  return false;
}
