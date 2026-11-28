'use strict';
/* ============================================================
   Squishy Mold — graphics.js
   Procedural vector-glow rendering πάνω σε soft-body mesh:
   αναγνωρίσιμα σχήματα (καρπούζι/μπανάνα/αστέρι/ψωμί) που
   παραμορφώνονται τοπικά μέσω radial mapping (a,f) στο mesh,
   φωτεινό καλούπι-στόχος με progress, αστέρια, particles,
   shockwaves, popups, vignette.
   ============================================================ */

// ---------- helpers ----------
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function wrapAngle(a) { while (a < 0) a += TAU; while (a >= TAU) a -= TAU; return a; }

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- vignette (cached) ----------
let _vig = null, _vigW = 0, _vigH = 0;
function vignette(ctx) {
  if (!_vig || _vigW !== W || _vigH !== H) {
    _vigW = W; _vigH = H;
    _vig = document.createElement('canvas');
    _vig.width = W; _vig.height = H;
    const c = _vig.getContext('2d');
    const g = c.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(8,4,24,0.42)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  ctx.drawImage(_vig, 0, 0);
}

// ---------- φόντο ----------
function drawBackground(ctx, t, pal, dust) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, pal.top); g.addColorStop(0.55, pal.mid); g.addColorStop(1, pal.bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const blobs = [
    { x: W * 0.22 + Math.sin(t * 0.31) * 60, y: H * 0.24 + Math.cos(t * 0.23) * 45, r: 190, c: pal.glow1 },
    { x: W * 0.80 + Math.cos(t * 0.27) * 55, y: H * 0.52 + Math.sin(t * 0.19) * 50, r: 220, c: pal.glow2 },
    { x: W * 0.45 + Math.sin(t * 0.17 + 2) * 70, y: H * 0.82 + Math.cos(t * 0.29) * 40, r: 240, c: pal.glow1 }
  ];
  for (const b of blobs) {
    const rg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    rg.addColorStop(0, b.c + '55'); rg.addColorStop(1, b.c + '00');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(t * 2 + p.ph));
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.restore();

  const gg = ctx.createLinearGradient(0, H - 96, 0, H);
  gg.addColorStop(0, pal.ground); gg.addColorStop(1, '#120b28');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.moveTo(0, H - 78);
  ctx.quadraticCurveTo(W / 2, H - 108, W, H - 78);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
}

// ---------- mesh helpers ----------
// local center του σχήματος σε world coords
function meshCenter(sq) {
  const sh = SHAPES[sq.shapeIdx];
  return { x: sq.cx + sh.center[0] * sq.r, y: sq.cy + sh.center[1] * sq.r };
}
// world contour points από το mesh
function contourWorld(sq) {
  const c = meshCenter(sq), pts = new Array(MESH_N);
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU;
    pts[i] = [c.x + Math.cos(a) * sq.mesh.r[i], c.y + Math.sin(a) * sq.mesh.r[i]];
  }
  return pts;
}
// ομαλή κλειστή καμπύλη από σημεία
function contourPath(ctx, pts) {
  const n = pts.length;
  ctx.beginPath();
  let mx = (pts[0][0] + pts[n - 1][0]) / 2, my = (pts[0][1] + pts[n - 1][1]) / 2;
  ctx.moveTo(mx, my);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}
// radial mapping: γωνία a & κλάσμα f (0..1 του περιγράμματος) → world
function mapAF(sq, a, f) {
  const c = meshCenter(sq);
  const r = rAt(sq, a) * f;
  return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r];
}

// ---------- painters ανά σχήμα (ζωγραφίζουν με mapAF πάνω στο παραμορφωμένο mesh) ----------
function paintWatermelon(ctx, sq, c) {
  const pts = contourWorld(sq), lc = meshCenter(sq);
  // φλούδα
  contourPath(ctx, pts);
  let g = ctx.createRadialGradient(lc.x - sq.r * 0.3, lc.y - sq.r * 0.35, sq.r * 0.1, lc.x, lc.y, sq.r * 1.05);
  g.addColorStop(0, '#4fd06e'); g.addColorStop(0.7, c.rind); g.addColorStop(1, c.rindDark);
  ctx.fillStyle = g; ctx.fill();
  // ριγέ φλούδας = γωνιακοί τομείς (παραμορφώνονται σωστά με το mesh)
  ctx.save();
  contourPath(ctx, pts); ctx.clip();
  ctx.fillStyle = c.rindDark;
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * TAU + 0.3;
    const w = 0.055;
    ctx.beginPath();
    ctx.moveTo(lc.x, lc.y);
    const p1 = mapAF(sq, a - w, 1.6), p2 = mapAF(sq, a + w, 1.6);
    ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
    ctx.closePath(); ctx.fill();
  }
  // λευκός φλοιός
  ctx.strokeStyle = c.ring; ctx.lineWidth = sq.r * 0.075;
  contourPath(ctx, contourWorldScaled(sq, 0.90)); ctx.stroke();
  // σάρκα
  contourPath(ctx, contourWorldScaled(sq, 0.845));
  g = ctx.createRadialGradient(lc.x - sq.r * 0.2, lc.y - sq.r * 0.25, sq.r * 0.05, lc.x, lc.y, sq.r * 0.9);
  g.addColorStop(0, c.fleshHi); g.addColorStop(0.55, c.flesh); g.addColorStop(1, c.fleshDark);
  ctx.fillStyle = g; ctx.fill();
  // κουκούτσια
  ctx.fillStyle = c.seed;
  const seeds = [[-90, 0.42], [-140, 0.28], [-40, 0.28], [-165, 0.05], [-15, 0.05], [-115, -0.28] , [-65, -0.28], [-90, 0.02], [-90, -0.18]];
  for (const [ad, f] of seeds) {
    const p = mapAF(sq, ad * D2R, f);
    const s = sq.r * 0.05;
    ctx.beginPath(); ctx.ellipse(p[0], p[1], s * 0.7, s, ad * D2R, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function contourWorldScaled(sq, f) { // περίγραμμα σε κλάσμα f (για εσωτερικούς δακτυλίους)
  const c = meshCenter(sq), pts = new Array(MESH_N);
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU;
    pts[i] = [c.x + Math.cos(a) * sq.mesh.r[i] * f, c.y + Math.sin(a) * sq.mesh.r[i] * f];
  }
  return pts;
}

function paintBanana(ctx, sq, c) {
  const pts = contourWorld(sq);
  contourPath(ctx, pts);
  const g = ctx.createLinearGradient(0, sq.cy - sq.r, 0, sq.cy + sq.r);
  g.addColorStop(0, c.peelHi); g.addColorStop(0.45, c.peel); g.addColorStop(1, c.peelDark);
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = sq.r * 0.05; ctx.strokeStyle = c.peelDark; ctx.stroke();
  // ράχη στο μέσο του υλικού
  const ridge = [];
  for (let i = 0; i <= 40; i++) {
    const a = (210 - i * 240 / 40) * D2R; // τόξο από άκρη σε άκρη
    ridge.push(mapAF(sq, a, 0.5));
  }
  ctx.beginPath();
  ctx.moveTo(ridge[0][0], ridge[0][1]);
  for (let i = 1; i < ridge.length; i++) ctx.lineTo(ridge[i][0], ridge[i][1]);
  ctx.strokeStyle = 'rgba(160,110,20,0.55)'; ctx.lineWidth = sq.r * 0.055; ctx.lineCap = 'round'; ctx.stroke();
  // άκρες
  ctx.fillStyle = c.tip;
  for (const ad of [-130, -50]) {
    const p = mapAF(sq, ad * D2R, 1.0);
    ctx.beginPath(); ctx.arc(p[0], p[1], sq.r * 0.085, 0, TAU); ctx.fill();
  }
}

function paintStar(ctx, sq, c) {
  const pts = contourWorld(sq), lc = meshCenter(sq);
  contourPath(ctx, pts);
  const g = ctx.createRadialGradient(lc.x - sq.r * 0.25, lc.y - sq.r * 0.3, sq.r * 0.1, lc.x, lc.y, sq.r);
  g.addColorStop(0, c.goldHi); g.addColorStop(0.6, c.gold); g.addColorStop(1, c.goldDark);
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = sq.r * 0.045; ctx.strokeStyle = c.goldDark; ctx.stroke();
  // εσωτερικό ανάγλυφο αστέρι
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  const inner = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    inner.push(mapAF(sq, a, i % 2 === 0 ? 0.55 : 0.26));
  }
  ctx.beginPath(); ctx.moveTo(inner[0][0], inner[0][1]);
  for (let i = 1; i < 10; i++) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath(); ctx.fill();
  // προσωπάκι
  ctx.fillStyle = 'rgba(120,70,0,0.75)';
  for (const ad of [-125, -55]) {
    const p = mapAF(sq, ad * D2R, 0.16);
    ctx.beginPath(); ctx.arc(p[0], p[1], sq.r * 0.05, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(120,70,0,0.75)'; ctx.lineWidth = sq.r * 0.045; ctx.lineCap = 'round';
  const s1 = mapAF(sq, -140 * D2R, 0.02), s2 = mapAF(sq, -90 * D2R, 0.14), s3 = mapAF(sq, -40 * D2R, 0.02);
  ctx.beginPath(); ctx.moveTo(s1[0], s1[1]); ctx.quadraticCurveTo(s2[0], s2[1], s3[0], s3[1]); ctx.stroke();
}

function paintBread(ctx, sq, c) {
  const pts = contourWorld(sq), lc = meshCenter(sq);
  contourPath(ctx, pts);
  const g = ctx.createLinearGradient(0, lc.y - sq.r * 0.75, 0, lc.y + sq.r * 0.75);
  g.addColorStop(0, c.crustHi); g.addColorStop(0.45, c.crust); g.addColorStop(1, c.crustDark);
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = sq.r * 0.05; ctx.strokeStyle = c.crustDark; ctx.stroke();
  // κοψίματα στην κρούστα
  ctx.strokeStyle = 'rgba(255,240,200,0.85)'; ctx.lineWidth = sq.r * 0.06; ctx.lineCap = 'round';
  for (const ad of [-125, -90, -55]) {
    const a = ad * D2R;
    const p1 = mapAF(sq, a - 0.10, 0.42), p2 = mapAF(sq, a, 0.72), p3 = mapAF(sq, a + 0.10, 0.55);
    ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.quadraticCurveTo(p2[0], p2[1], p3[0], p3[1]); ctx.stroke();
  }
  // κυψέλες
  ctx.fillStyle = c.hole;
  for (const [ad, f] of [[-160, -0.05], [-95, -0.28], [-30, -0.08], [-125, 0.22], [-60, 0.2]]) {
    const p = mapAF(sq, ad * D2R, f);
    ctx.beginPath(); ctx.ellipse(p[0], p[1], sq.r * 0.055, sq.r * 0.04, ad * D2R, 0, TAU); ctx.fill();
  }
  // μαλακή ψίχα κάτω
  ctx.strokeStyle = 'rgba(249,231,189,0.5)'; ctx.lineWidth = sq.r * 0.09;
  contourPath(ctx, contourWorldScaled(sq, 0.82)); ctx.stroke();
}

const PAINTERS = { watermelon: paintWatermelon, banana: paintBanana, star: paintStar, bread: paintBread };

// ---------- squishy με gloss & glow ----------
function drawSquishy(ctx, sq, t) {
  const sh = SHAPES[sq.shapeIdx], tx = TEXTURES[sq.textureIdx];
  const lc = meshCenter(sq);
  ctx.save();
  // glow
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(lc.x, lc.y, sq.r * 0.4, lc.x, lc.y, sq.r * 1.6);
  gg.addColorStop(0, 'rgba(255,255,255,0.16)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(lc.x, lc.y, sq.r * 1.6, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  PAINTERS[sh.id](ctx, sq, sh.c);
  // γυαλιστερό highlight
  if (tx.gloss > 0) {
    ctx.save();
    ctx.globalAlpha = tx.gloss;
    const hp = mapAF(sq, -135 * D2R, 0.55);
    const hg = ctx.createRadialGradient(hp[0], hp[1], 0, hp[0], hp[1], sq.r * 0.5);
    hg.addColorStop(0, 'rgba(255,255,255,0.85)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(hp[0], hp[1], sq.r * 0.28, sq.r * 0.15, -0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ---------- καλούπι-στόχος ----------
function moldContour(mold) { // world pts του καλουπιού
  const pts = new Array(MESH_N);
  for (let i = 0; i < MESH_N; i++) {
    const a = i / MESH_N * TAU + mold.rot;
    const r = mold.profile[i] * mold.scale;
    pts[i] = [mold.x + Math.cos(a) * r, mold.y + Math.sin(a) * r];
  }
  return pts;
}
function drawMold(ctx, mold, match, t) {
  const pts = moldContour(mold);
  const pulse = 1 + Math.sin(t * 3) * 0.02;
  const hue = lerp(190, 140, clamp(match, 0, 1)); // γαλάζιο → πράσινο όσο γεμίζει
  ctx.save();
  ctx.translate(mold.x, mold.y); ctx.scale(pulse, pulse); ctx.translate(-mold.x, -mold.y);
  // glow
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(mold.x, mold.y, mold.scale * 0.3, mold.x, mold.y, mold.scale * 1.5);
  gg.addColorStop(0, `hsla(${hue},100%,70%,0.30)`); gg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(mold.x, mold.y, mold.scale * 1.5, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // γέμισμα όσο ταιριάζει
  contourPath(ctx, pts);
  ctx.fillStyle = `hsla(${hue},100%,65%,${0.08 + match * 0.22})`;
  ctx.fill();
  // περίγραμμα
  ctx.lineWidth = 5; ctx.strokeStyle = `hsl(${hue},100%,72%)`;
  ctx.setLineDash([16, 10]); ctx.lineDashOffset = -t * 40;
  ctx.stroke(); ctx.setLineDash([]);
  // progress arc
  ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.strokeStyle = `hsl(${hue},100%,80%)`;
  ctx.beginPath(); ctx.arc(mold.x, mold.y, mold.scale * 1.18, -Math.PI / 2, -Math.PI / 2 + clamp(match, 0, 1) * TAU); ctx.stroke();
  // ετικέλα σχήματος-στόχου
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(15,8,35,0.8)';
  const label = SHAPES[mold.shapeIdx].name.toUpperCase();
  ctx.strokeText(label, mold.x, mold.y - mold.scale * 1.28);
  ctx.fillStyle = `hsl(${hue},100%,85%)`;
  ctx.fillText(label, mold.x, mold.y - mold.scale * 1.28);
  ctx.restore();
}

// ---------- κρυμμένο αστέρι στόχου ----------
function starPath(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.5;
    const a = -Math.PI / 2 + rot + i * Math.PI / 5;
    const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}
function drawStarToken(ctx, s, t) {
  const sc = 1 + Math.sin(t * 5 + s.phase) * 0.12;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, s.r * 2.6);
  gg.addColorStop(0, 'rgba(255,240,150,0.7)'); gg.addColorStop(1, 'rgba(255,240,150,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(0, 0, s.r * 2.6, 0, TAU); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(-s.r * 0.3, -s.r * 0.3, 1, 0, 0, s.r * sc);
  g.addColorStop(0, '#fffbe0'); g.addColorStop(0.6, '#ffe066'); g.addColorStop(1, '#f0a500');
  ctx.fillStyle = g;
  starPath(ctx, 0, 0, s.r * sc, t * 2 + s.phase); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.restore();
}

// ---------- grab ripple ----------
function drawGrabRipple(ctx, p, t) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  const r = GRAB.radius * 0.35 + Math.sin(t * 6) * 4;
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
  ctx.restore();
}

// ---------- particles / shockwaves / popups ----------
function drawParticle(ctx, p) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = p.c;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.life / p.maxLife), 0, TAU); ctx.fill();
  ctx.restore();
}
function drawShockwave(ctx, s) {
  const k = 1 - s.life / s.maxLife;
  ctx.save();
  ctx.globalAlpha = s.life / s.maxLife;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 6 * (1 - k) + 1;
  ctx.strokeStyle = s.c;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r0 + (s.r1 - s.r0) * k, 0, TAU); ctx.stroke();
  ctx.restore();
}
function drawPopup(ctx, p) {
  const k = p.life / p.maxLife;
  ctx.save();
  ctx.globalAlpha = Math.min(1, k * 2);
  ctx.translate(p.x, p.y - (1 - k) * 46);
  ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
  ctx.font = 'bold ' + p.size + 'px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(20,8,40,0.8)';
  ctx.strokeText(p.text, 0, 0);
  ctx.fillStyle = p.c;
  ctx.fillText(p.text, 0, 0);
  ctx.restore();
}
