'use strict';
/* ============================================================
   Squishy Fling — physics.js
   2D squishy & projectile physics με σταθερό dt: βαρύτητα,
   ελαστική αναπήδηση σε τοίχους/pads, ανίχνευση περάσματος
   από δακτυλίους (segment vs ring plane), μαγνήτης, squash spring.
   ============================================================ */

const DT = 1 / 120; // σταθερό βήμα προσομοίωσης

// --- ελατήριο squash & stretch: sq.squash -> (1,1) με wobble ---
function squishSpring(sq, dt, tx) {
  const k = SQUISH.springK * tx.wobble, d = SQUISH.springDamp * (2 - tx.wobble * 0.5);
  for (const ax of ['x', 'y']) {
    const s = sq.squash[ax], v = sq.squashV[ax];
    const target = sq.squashTarget ? sq.squashTarget[ax] : 1;
    const a = -k * (s - target) - d * v;
    sq.squashV[ax] = v + a * dt;
    sq.squash[ax] = s + sq.squashV[ax] * dt;
  }
  // περιστροφική παραμόρφωση από wobble
  sq.squashRot = clamp(sq.squashV.x * 0.06, -0.25, 0.25);
}

// --- ένα βήμα κίνησης του squishy ---
function integrateSquishy(sq, dt, mods) {
  // βαρύτητα + drag
  sq.vy += PHYS.gravity * dt * (2 - SHAPES[sq.shapeIdx].mass); // ελαφρύτερα = λίγο πιο επιπτάμενα
  const dragK = 1 - PHYS.drag * dt;
  sq.vx *= dragK; sq.vy *= dragK;
  // combo magnet
  if (mods.magnet && sq.ringsRef) {
    for (const ring of sq.ringsRef) {
      if (ring.passed) continue;
      const d2 = dist2(sq.x, sq.y, ring.x, ring.y);
      if (d2 < PHYS.magnetRadius * PHYS.magnetRadius) {
        const d = Math.sqrt(d2) || 1;
        const f = PHYS.magnetAccel * (1 - d / PHYS.magnetRadius) * dt;
        sq.vx += (ring.x - sq.x) / d * f;
        sq.vy += (ring.y - sq.y) / d * f;
      }
    }
  }
  const px = sq.x, py = sq.y;
  sq.x += sq.vx * dt;
  sq.y += sq.vy * dt;
  sq.angle += sq.angV * dt;
  return { px, py };
}

// --- τοίχοι / ταβάνι: ελαστική αναπήδηση ---
function collideWalls(sq, r, rest, events) {
  rest = Math.min(rest, 0.95); // ποτέ >1 (αλλιώς παίρνει ενέργεια)
  let hit = 0;
  if (sq.x < r) { sq.x = r; if (sq.vx < 0) { sq.vx = -sq.vx * rest; hit = 1; } }
  else if (sq.x > W - r) { sq.x = W - r; if (sq.vx > 0) { sq.vx = -sq.vx * rest; hit = 1; } }
  if (sq.y < r) { sq.y = r; if (sq.vy < 0) { sq.vy = -sq.vy * rest; hit = 1; } }
  if (hit) {
    const sp = Math.hypot(sq.vx, sq.vy) / PHYS.maxSpeed;
    const b = clamp(SQUISH.bounceSquash * (0.4 + sp), 0, 0.6);
    sq.squashTarget = null;
    sq.squash.x = 1 - b; sq.squash.y = 1 + b * 0.7;
    sq.squashV.x = 0; sq.squashV.y = -6;
    events.push({ type: 'bounce', x: sq.x, y: sq.y, power: sp });
  }
}

// --- bounce pads: ανάκλαση με boost ---
function collidePads(sq, pads, mods, events) {
  for (const pad of pads) {
    const d2 = dist2(sq.x, sq.y, pad.x, pad.y);
    const rr = sq.r + pad.r;
    if (d2 < rr * rr) {
      let dx = sq.x - pad.x, dy = sq.y - pad.y;
      let d = Math.sqrt(d2) || 0.001;
      dx /= d; dy /= d;
      // τοποθέτηση έξω από το pad
      sq.x = pad.x + dx * rr; sq.y = pad.y + dy * rr;
      const vn = sq.vx * dx + sq.vy * dy;
      if (vn < 0) {
        const boost = (1 + 0.55 * mods.padBoost);
        sq.vx = (sq.vx - 2 * vn * dx) * boost;
        sq.vy = (sq.vy - 2 * vn * dy) * boost;
        const b = clamp(SQUISH.bounceSquash * 1.2, 0, 0.65);
        sq.squash.x = 1 + b; sq.squash.y = 1 - b;
        sq.squashV.x = 5; sq.squashV.y = 0;
        events.push({ type: 'pad', x: pad.x, y: pad.y, power: clamp(Math.abs(vn) / PHYS.maxSpeed, 0, 1) });
      }
    }
  }
}

// --- πέρασμα μέσα από δακτύλιο: segment (p0→p1) vs επίπεδο δακτυλίου ---
// ring: {x,y,angle,R,hole} — pass αν το segment διασχίζει τη διάμετρο
// εντός της τρύπας (|along| < hole).
function segmentRingPass(p0x, p0y, p1x, p1y, ring) {
  const tx = Math.cos(ring.angle), ty = Math.sin(ring.angle);   // άξονας δακτυλίου
  const nx = -ty, ny = tx;                                        // κάθετος (plane normal)
  const d0 = (p0x - ring.x) * nx + (p0y - ring.y) * ny;
  const d1 = (p1x - ring.x) * nx + (p1y - ring.y) * ny;
  if (d0 * d1 >= 0) return null;                                  // ίδια πλευρά
  const t = d0 / (d0 - d1);
  const cx = p0x + (p1x - p0x) * t, cy = p0y + (p1y - p0y) * t;   // σημείο διασταύρωσης
  const along = (cx - ring.x) * tx + (cy - ring.y) * ty;
  if (Math.abs(along) < ring.hole) return { x: cx, y: cy };
  return null;
}

// --- συλλογή bonus ---
function collectBonuses(sq, bonuses, events) {
  for (const b of bonuses) {
    if (b.taken) continue;
    const rr = sq.r + b.r + 6;
    if (dist2(sq.x, sq.y, b.x, b.y) < rr * rr) {
      b.taken = true;
      events.push({ type: 'bonus', x: b.x, y: b.y });
    }
  }
}
