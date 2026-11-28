'use strict';
/* ============================================================
   Squishy Fling — graphics.js
   High-end procedural vector-glow rendering: φόντα με glow &
   σωματίδια, αναγνωρίσιμα σχήματα (καρπούζι/μπανάνα/αστέρι/ψωμί)
   με squash & stretch, δακτύλιοι στόχων, pads, bonuses,
   particles, shockwaves, popups, trail, vignette.
   ============================================================ */

// ---------- helpers ----------
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

function rr(ctx, x, y, w, h, r) { // rounded rect path
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------- vignette (cached ανά μέγεθος) ----------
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

  // drifting glow blobs
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const blobs = [
    { x: W * 0.22 + Math.sin(t * 0.31) * 60, y: H * 0.24 + Math.cos(t * 0.23) * 45, r: 190, c: pal.glow1 },
    { x: W * 0.80 + Math.cos(t * 0.27) * 55, y: H * 0.52 + Math.sin(t * 0.19) * 50, r: 220, c: pal.glow2 },
    { x: W * 0.45 + Math.sin(t * 0.17 + 2) * 70, y: H * 0.80 + Math.cos(t * 0.29) * 40, r: 240, c: pal.glow1 }
  ];
  for (const b of blobs) {
    const rg = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    rg.addColorStop(0, b.c + '55'); rg.addColorStop(1, b.c + '00');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // dust particles (αργή άνοδος)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of dust) {
    ctx.globalAlpha = p.a * (0.6 + 0.4 * Math.sin(t * 2 + p.ph));
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  // έδαφος
  const gg = ctx.createLinearGradient(0, H - 96, 0, H);
  gg.addColorStop(0, pal.ground); gg.addColorStop(1, '#120b28');
  ctx.fillStyle = gg;
  ctx.beginPath();
  ctx.moveTo(0, H - 78);
  ctx.quadraticCurveTo(W / 2, H - 108, W, H - 78);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
}

// ---------- εκτοξευτής (slingshot) ----------
function drawLauncher(ctx, sq, holding, pull) {
  const L = LAUNCHER;
  // βάση
  ctx.save();
  ctx.fillStyle = '#3b2a6e';
  ctx.strokeStyle = '#6b4fd8'; ctx.lineWidth = 3;
  rr(ctx, L.x - 46, L.y + 18, 92, 26, 12); ctx.fill(); ctx.stroke();
  // πιρούνια
  ctx.strokeStyle = '#8f6bff'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(L.x - 26, L.y + 22); ctx.lineTo(L.x - 34, L.y - 26); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(L.x + 26, L.y + 22); ctx.lineTo(L.x + 34, L.y - 26); ctx.stroke();
  // λάστιχο mentre κρατάς
  if (holding && pull) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(L.x - 34, L.y - 26); ctx.lineTo(sq.x, sq.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(L.x + 34, L.y - 26); ctx.lineTo(sq.x, sq.y); ctx.stroke();
  }
  ctx.restore();
}

// ---------- aim arrow ----------
function drawAim(ctx, sq, dir, power) {
  if (power <= 0.02) return;
  const len = 60 + power * 190;
  const x2 = sq.x + dir.x * len, y2 = sq.y + dir.y * len;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.setLineDash([14, 12]);
  ctx.lineDashOffset = -performance.now() / 30;
  ctx.beginPath(); ctx.moveTo(sq.x + dir.x * (sq.r + 12), sq.y + dir.y * (sq.r + 12)); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.setLineDash([]);
  // arrowhead
  const a = Math.atan2(dir.y, dir.x);
  ctx.beginPath();
  ctx.moveTo(x2 + Math.cos(a) * 18, y2 + Math.sin(a) * 18);
  ctx.lineTo(x2 + Math.cos(a + 2.5) * 16, y2 + Math.sin(a + 2.5) * 16);
  ctx.lineTo(x2 + Math.cos(a - 2.5) * 16, y2 + Math.sin(a - 2.5) * 16);
  ctx.closePath(); ctx.fill();
  // power pips
  for (let i = 0; i < 10; i++) {
    ctx.globalAlpha = i / 10 < power ? 1 : 0.22;
    ctx.beginPath();
    ctx.arc(sq.x - 90 + i * 18, sq.y + sq.r + 34, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================
//  ΣΧΗΜΑΤΑ — ζωγραφίζονται κεντραρισμένα στο (0,0) με ακτίνα r
// ============================================================
function paintWatermelon(ctx, r, c) {
  // φλούδα
  let g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#4fd06e'); g.addColorStop(0.7, c.rind); g.addColorStop(1, c.rindDark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  // ριγέ φλούδας
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = c.rindDark; ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.42, -r);
    ctx.quadraticCurveTo(i * r * 0.42 + (i % 2 ? 10 : -10), 0, i * r * 0.42, r);
    ctx.stroke();
  }
  // σάρκα
  g = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.05, 0, 0, r * 0.84);
  g.addColorStop(0, c.fleshHi); g.addColorStop(0.55, c.flesh); g.addColorStop(1, c.fleshDark);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2); ctx.fill();
  // κουκούτσια
  ctx.fillStyle = c.seed;
  const seeds = [[0, -0.45], [-0.28, -0.28], [0.28, -0.28], [-0.42, 0.05], [0.42, 0.05], [-0.22, 0.32], [0.22, 0.32], [0, 0.05], [0, -0.08]];
  for (const [sx, sy] of seeds) {
    ctx.beginPath();
    ctx.ellipse(sx * r, sy * r, r * 0.045, r * 0.075, sx * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function paintBanana(ctx, r, c) {
  // καμπύλη μπανάνα: εξωτερικό τόξο - εσωτερικό τόξο
  const R1 = r * 1.02, R2 = r * 0.52, off = r * 0.30;
  ctx.beginPath();
  ctx.arc(0, -off, R1, Math.PI * 0.15, Math.PI * 0.85, false);
  ctx.arc(0, -off, R2, Math.PI * 0.85, Math.PI * 0.15, true);
  ctx.closePath();
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, c.peelDark); g.addColorStop(0.35, c.peel); g.addColorStop(0.7, c.peelHi); g.addColorStop(1, c.peelDark);
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = r * 0.05; ctx.strokeStyle = c.peelDark; ctx.stroke();
  // ράχη
  ctx.beginPath();
  ctx.arc(0, -off, (R1 + R2) / 2, Math.PI * 0.2, Math.PI * 0.8);
  ctx.strokeStyle = 'rgba(160,110,20,0.55)'; ctx.lineWidth = r * 0.06; ctx.stroke();
  // άκρες
  ctx.fillStyle = c.tip;
  const a1 = Math.PI * 0.15, a2 = Math.PI * 0.85;
  ctx.beginPath(); ctx.arc(Math.cos(a1) * R1, -off + Math.sin(a1) * R1, r * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(Math.cos(a2) * R1, -off + Math.sin(a2) * R1, r * 0.09, 0, Math.PI * 2); ctx.fill();
}

function starPath(ctx, r, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
function paintStar(ctx, r, c) {
  const g = ctx.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r);
  g.addColorStop(0, c.goldHi); g.addColorStop(0.6, c.gold); g.addColorStop(1, c.goldDark);
  ctx.fillStyle = g;
  starPath(ctx, r, 0.46); ctx.fill();
  ctx.lineWidth = r * 0.05; ctx.strokeStyle = c.goldDark; ctx.stroke();
  // εσωτερικό ανάγλυφο
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  starPath(ctx, r * 0.55, 0.5); ctx.fill();
  // προσωπάκι για χαρακτήρα
  ctx.fillStyle = 'rgba(120,70,0,0.75)';
  ctx.beginPath(); ctx.arc(-r * 0.18, -r * 0.08, r * 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(r * 0.18, -r * 0.08, r * 0.06, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,0,0.75)'; ctx.lineWidth = r * 0.05; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, r * 0.08, r * 0.22, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
}

function paintBread(ctx, r, c) {
  const w = r * 1.85, h = r * 1.28;
  ctx.beginPath();
  ctx.moveTo(-w / 2, h * 0.32);
  ctx.lineTo(-w / 2, -h * 0.05);
  ctx.quadraticCurveTo(-w / 2, -h / 2, 0, -h / 2);
  ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h * 0.05);
  ctx.lineTo(w / 2, h * 0.32);
  ctx.quadraticCurveTo(w / 2, h * 0.5, 0, h * 0.5);
  ctx.quadraticCurveTo(-w / 2, h * 0.5, -w / 2, h * 0.32);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, c.crustHi); g.addColorStop(0.45, c.crust); g.addColorStop(1, c.crustDark);
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = r * 0.05; ctx.strokeStyle = c.crustDark; ctx.stroke();
  // κοψίματα στην κρούστα
  ctx.strokeStyle = 'rgba(255,240,200,0.85)'; ctx.lineWidth = r * 0.07; ctx.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.45 - r * 0.12, -h * 0.30);
    ctx.quadraticCurveTo(i * r * 0.45, -h * 0.12, i * r * 0.45 + r * 0.12, -h * 0.26);
    ctx.stroke();
  }
  // κυψέλες
  ctx.fillStyle = c.hole;
  [[-0.5, 0.18], [0.1, 0.28], [0.48, 0.12], [-0.15, 0.05]].forEach(([hx, hy]) => {
    ctx.beginPath(); ctx.ellipse(hx * r, hy * r * 0.8 + h * 0.1, r * 0.06, r * 0.04, 0.4, 0, Math.PI * 2); ctx.fill();
  });
}

const PAINTERS = { watermelon: paintWatermelon, banana: paintBanana, star: paintStar, bread: paintBread };

// ---------- squishy με squash & stretch + gloss ----------
function drawSquishy(ctx, sq, t) {
  const sh = SHAPES[sq.shapeIdx], tx = TEXTURES[sq.textureIdx];
  ctx.save();
  ctx.translate(sq.x, sq.y);
  ctx.rotate(sq.angle + sq.squashRot);
  const wob = Math.sin(t * 14) * (sq.squashV.x * 0.02 + sq.squashV.y * 0.02) * tx.wobble;
  ctx.rotate(wob);
  ctx.scale(sq.squash.x, sq.squash.y);
  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, 0, sh.r * 0.4, 0, 0, sh.r * 1.7);
  gg.addColorStop(0, 'rgba(255,255,255,0.20)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(0, 0, sh.r * 1.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // σώμα
  PAINTERS[sh.id](ctx, sh.r, sh.c);
  // γυαλιστερό highlight
  if (tx.gloss > 0) {
    ctx.save();
    ctx.globalAlpha = tx.gloss;
    const hg = ctx.createRadialGradient(-sh.r * 0.35, -sh.r * 0.45, 0, -sh.r * 0.35, -sh.r * 0.45, sh.r * 0.55);
    hg.addColorStop(0, 'rgba(255,255,255,0.85)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.ellipse(-sh.r * 0.32, -sh.r * 0.42, sh.r * 0.30, sh.r * 0.17, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// ---------- motion trail ----------
function drawTrail(ctx, sq) {
  if (sq.trail.length < 2) return;
  const sh = SHAPES[sq.shapeIdx];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < sq.trail.length; i++) {
    const p = sq.trail[i], a = (i / sq.trail.length) * 0.30;
    ctx.globalAlpha = a;
    ctx.fillStyle = sh.c.flesh || sh.c.peel || sh.c.gold || sh.c.crust || '#fff';
    ctx.beginPath(); ctx.arc(p.x, p.y, sh.r * (0.35 + 0.55 * i / sq.trail.length), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------- δακτύλιοι στόχων ----------
function drawRing(ctx, ring, t) {
  const pulse = 1 + Math.sin(t * 3 + ring.phase) * 0.04;
  const R = ring.R * pulse;
  ctx.save();
  ctx.translate(ring.x, ring.y);
  ctx.rotate(ring.angle);
  // glow
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, 0, R * 0.4, 0, 0, R * 1.5);
  gg.addColorStop(0, ring.gold ? 'rgba(255,210,63,0.35)' : 'rgba(126,240,255,0.30)');
  gg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.ellipse(0, 0, R * 1.5, R * 1.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // σώμα δακτυλίου (έλλειψη = προοπτική)
  const ry = R * 0.42;
  const grad = ctx.createLinearGradient(0, -ry, 0, ry);
  if (ring.gold) { grad.addColorStop(0, '#ffe98a'); grad.addColorStop(0.5, '#ffd23f'); grad.addColorStop(1, '#c98a00'); }
  else { grad.addColorStop(0, '#a8f4ff'); grad.addColorStop(0.5, '#54e0ff'); grad.addColorStop(1, '#2a8fd8'); }
  ctx.lineWidth = R * 0.20;
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.ellipse(0, 0, R, ry, 0, 0, Math.PI * 2); ctx.stroke();
  // εσωτερική λάμψη
  ctx.lineWidth = R * 0.06;
  ctx.strokeStyle = ring.passed ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(0, 0, R * 0.88, ry * 0.88, 0, 0, Math.PI * 2); ctx.stroke();
  // διπλός δακτύλιος
  if (ring.mult > 1) {
    ctx.lineWidth = R * 0.10;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(0, 0, R * 0.62, ry * 0.62, 0, 0, Math.PI * 2); ctx.stroke();
  }
  // flash όταν περνάς
  if (ring.flash > 0) {
    ctx.globalAlpha = ring.flash;
    ctx.lineWidth = R * 0.22;
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, 0, R * (1.05 + (1 - ring.flash) * 0.3), ry * (1.05 + (1 - ring.flash) * 0.3), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // ετικέλα πολλαπλασιαστή
  if (ring.mult > 1 && !ring.gold) {
    ctx.rotate(-ring.angle);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('x' + ring.mult, 0, -R - 12);
  }
  ctx.restore();
}

// ---------- bounce pad ----------
function drawPad(ctx, pad, t) {
  const p = 1 + Math.sin(t * 4 + pad.phase) * 0.06;
  ctx.save();
  ctx.translate(pad.x, pad.y);
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, pad.r * 2);
  gg.addColorStop(0, 'rgba(255,122,216,0.5)'); gg.addColorStop(1, 'rgba(255,122,216,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(0, 0, pad.r * 2, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(-pad.r * 0.3, -pad.r * 0.3, 2, 0, 0, pad.r * p);
  g.addColorStop(0, '#ffd7f2'); g.addColorStop(0.6, '#ff7ad9'); g.addColorStop(1, '#c2339b');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, pad.r * p, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke();
  ctx.restore();
}

// ---------- bonus star ----------
function drawBonus(ctx, b, t) {
  const s = 1 + Math.sin(t * 5 + b.phase) * 0.12;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(Math.sin(t * 2 + b.phase) * 0.3);
  ctx.scale(s, s);
  ctx.globalCompositeOperation = 'lighter';
  const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, b.r * 2.4);
  gg.addColorStop(0, 'rgba(255,240,150,0.7)'); gg.addColorStop(1, 'rgba(255,240,150,0)');
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.arc(0, 0, b.r * 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  const g = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.3, 1, 0, 0, b.r);
  g.addColorStop(0, '#fffbe0'); g.addColorStop(0.6, '#ffe066'); g.addColorStop(1, '#f0a500');
  ctx.fillStyle = g;
  starPath(ctx, b.r, 0.5); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.restore();
}

// ---------- particles / shockwaves / popups ----------
function drawParticle(ctx, p) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = p.c;
  ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (p.life / p.maxLife), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawShockwave(ctx, s) {
  const k = 1 - s.life / s.maxLife;
  ctx.save();
  ctx.globalAlpha = s.life / s.maxLife;
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineWidth = 6 * (1 - k) + 1;
  ctx.strokeStyle = s.c;
  ctx.beginPath(); ctx.arc(s.x, s.y, s.r0 + (s.r1 - s.r0) * k, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
function drawPopup(ctx, p) {
  const k = p.life / p.maxLife; // 1 → 0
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
