'use strict';
/* ============================================================
   Squishy Mold v2.1 — config.js
   Γεωμετρία σχημάτων (outline + radial profile), σταθερές
   ελατηρίου/παραμόρφωσης, σχήματα-πρωταγωνιστές, υφές,
   στόχοι/κύματα, κάρτες αναβάθμισης, Firebase config.
   ============================================================ */

const W = 540, H = 960;        // λογικό πεδίο 9:16
const MESH_N = 72;             // σημεία περιγράμματος soft-body

// ---------- Soft-body spring mesh ----------
const SPRING = {
  k: 55,          // σκληρότητα επαναφοράς στο rest profile
  damp: 7.5,      // απόσβεση
  couple: 30,     // ζεύξη με γειτονικά σημεία (ομαλή καμπύλη)
  minFrac: 0.22,  // ελάχιστο r ως κλάσμα του rest (όριο ζουλήγματος)
  maxFrac: 2.3    // μέγιστο r ως κλάσμα του rest (όριο τεντώματος — φτάνει τους στόχους)
};
const GRAB = { radius: 160, power: 34 };  // ακτίνα & δύναμη αρπάγματος δείκτη

// ---------- Υφές squishy ----------
const TEXTURES = [
  { id: 'jelly', name: 'Jelly', kMul: 1.00, dampMul: 0.75, wobble: 1.00, gloss: 0.95 },
  { id: 'mochi', name: 'Mochi', kMul: 0.70, dampMul: 1.30, wobble: 0.55, gloss: 0.45 }
];

// ---------- Βοηθητικά γεωμετρίας (screen coords, y κάτω) ----------
const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
function arcPts(cx, cy, R, a0deg, a1deg, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (a0deg + (a1deg - a0deg) * i / n) * D2R;
    pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
  }
  return pts;
}
function circleOutline(n, r) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * TAU; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  return pts;
}
function starOutline(points, rOut, rIn) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = -Math.PI / 2 + i * Math.PI / points;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}
function ellipseOutline(n, rx, ry) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * TAU; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
  return pts;
}
function bananaOutline() { // crescent: τομή δύο δίσκων, κέρατα πάνω
  const outer = arcPts(0, 0.20, 1.00, 210, -30, 44);
  const inner = arcPts(0, 2.77, 2.42, -73.2, -106.8, 30);
  return outer.concat(inner);
}
function polygonArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}
function rayProfile(pts, cx, cy, n) {
  const prof = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, dx = Math.cos(a), dy = Math.sin(a);
    let best = Infinity;
    for (let j = 0; j < pts.length; j++) {
      const [x1, y1] = pts[j], [x2, y2] = pts[(j + 1) % pts.length];
      const ex = x2 - x1, ey = y2 - y1;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x1 - cx) * ey - (y1 - cy) * ex) / den;
      const u = ((x1 - cx) * dy - (y1 - cy) * dx) / den;
      if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
    }
    prof[i] = best === Infinity ? 0.5 : best;
  }
  return prof;
}

// ---------- Αναγνωρίσιμα σχήματα-πρωταγωνιστές ----------
function buildShapes() {
  const defs = [
    { id: 'watermelon', name: 'Καρπούζι', r: 112, outline: circleOutline(56, 1), center: [0, 0],
      c: { rind: '#2fae4f', rindDark: '#1c7a37', ring: '#c9f2c7', flesh: '#ff5d73', fleshHi: '#ff8fa0', fleshDark: '#e23a5c', seed: '#2b2030' } },
    { id: 'banana', name: 'Μπανάνα', r: 112, outline: bananaOutline(), center: [0, 0.8],
      c: { peel: '#ffd93b', peelHi: '#fff0a0', peelDark: '#e8a90c', tip: '#7a4a21' } },
    { id: 'star', name: 'Αστέρι', r: 116, outline: starOutline(5, 1, 0.47), center: [0, 0],
      c: { gold: '#ffd23f', goldHi: '#fff3b0', goldDark: '#f09c00' } },
    { id: 'bread', name: 'Ψωμί', r: 118, outline: ellipseOutline(56, 1, 0.72), center: [0, 0.02],
      c: { crust: '#d99a4e', crustHi: '#f2c078', crustDark: '#a5652a', crumb: '#f9e7bd', hole: '#c98d45' } }
  ];
  for (const s of defs) {
    s.area = polygonArea(s.outline);
    s.profile = rayProfile(s.outline, s.center[0], s.center[1], MESH_N);
  }
  return defs;
}
const SHAPES = buildShapes();

// ---------- Κάρτες αναβάθμισης (draft 3 ανάμεσα στα κύματα) ----------
const CARDS = [
  { id: 'stretch', icon: '🖐️', title: 'Deep Stretch', desc: '+40% εμβέλεια & δύναμη τραβήγματος',
    apply: m => { m.grabR *= 1.4; m.grabPower *= 1.3; } },
  { id: 'tempo', icon: '⚡', title: 'Spring Tempo', desc: 'πιο ζωντανό ζελέ & γρηγορότερη επαναφορά',
    apply: m => { m.kMul *= 1.25; m.dampMul *= 0.85; } },
  { id: 'shower', icon: '🌟', title: 'Star Shower', desc: '+1 φωτεινός στόχος ταυτόχρονα',
    apply: m => { m.extraTargets += 1; } },
  { id: 'time', icon: '⏳', title: 'Extra Time', desc: '+8 δευτερόλεπτα ανά κύμα',
    apply: m => { m.timeBonus += 8; } },
  { id: 'surge', icon: '🔥', title: 'Combo Surge', desc: '+1 πολλαπλασιαστής στο combo',
    apply: m => { m.comboBonus += 1; } }
];

// ---------- Κύματα / στόχοι ----------
const WAVES = {
  baseTime: 55,          // δευτερόλεπτα κύματος 1 (άνετα)
  timePerWave: -1,
  minTime: 30,
  baseTries: 3,          // προσπάθειες (timeout) πριν το game over
  targetsPerWave: w => Math.min(5 + w, 12),      // 6..12 στόχοι ανά κύμα
  activeTargets:  w => Math.min(2 + Math.floor((w - 1) / 2), 4), // 2..4 ταυτόχρονοι στόχοι
  targetDistMin: 170,    // απόσταση στόχων από το κέντρο
  targetDistMax: 240,
  targetR: 24
};
function waveTime(w) { return Math.max(WAVES.minTime, WAVES.baseTime + (w - 1) * WAVES.timePerWave); }

// ---------- Βαθμολογία ----------
const SCORE = { target: 50, waveBonus: 100, maxCombo: 8 };

// ---------- Πεδίο ----------
const ARENA = { cx: W / 2, cy: H * 0.55, minX: 70, maxX: W - 70, minY: 180, maxY: H - 150 };

// ---------- Παλέτες φόντου ανά κύμα ----------
const PALETTES = [
  { top: '#1c1250', mid: '#6a3fc0', bot: '#ff7ab8', glow1: '#54e0ff', glow2: '#ffb3ec', ground: '#2a1a55' },
  { top: '#102a4d', mid: '#2b6f9e', bot: '#ffd27a', glow1: '#7dffd4', glow2: '#8ecbff', ground: '#16324a' },
  { top: '#3d1547', mid: '#8f3d8a', bot: '#ff9d6f', glow1: '#ffe066', glow2: '#ff7ad9', ground: '#421c4d' },
  { top: '#0e3a2b', mid: '#1f7a5c', bot: '#c6ff7a', glow1: '#8affc1', glow2: '#e2ff8a', ground: '#14432f' },
  { top: '#42210f', mid: '#a05a2c', bot: '#ffc46b', glow1: '#ffd166', glow2: '#ff8e72', ground: '#4d2a16' }
];
function paletteFor(wave) { return PALETTES[(wave - 1) % PALETTES.length]; }

// ---------- Global leaderboard (Firebase RTDB, προαιρετικό) ----------
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA8bzihS8lLrt-yB8kilb9Ibdm71yrVCIg",
  authDomain: "retrodude-games.firebaseapp.com",
  databaseURL: "https://retrodude-games-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "retrodude-games",
  appId: "1:362610082498:web:ed1254ad7df4e9aa06715b"
};
const LEADERBOARD = {
  node: 'games/squishyfing/scores',
  topN: 20,
  maxStored: 100,
  scoreBase: 1000000,
  enabled: !!FIREBASE_CONFIG.apiKey
};

// ---------- Αποθήκευση τοπικά ----------
const SAVE_KEY = 'squishymold_save_v1';
