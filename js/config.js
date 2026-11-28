'use strict';
/* ============================================================
   Squishy Fling — config.js
   Όλες οι σταθερές: φυσική, squish, σχήματα, υφές, κάρτες
   αναβάθμισης, κύματα, παλέτες χρωμάτων, Firebase config.
   ============================================================ */

const W = 540, H = 960;        // λογικό πεδίο 9:16

// ---------- Φυσική (σταθερό dt στο physics.js) ----------
const PHYS = {
  gravity: 2400,               // px/s^2
  maxPull: 210,                // μέγιστο κράτημα-τράβηγμα σε px
  maxSpeed: 1500,              // μέγιστη ταχύτητα εκτόξευσης px/s
  wallRest: 0.72,              // αναπήδηση σε τοίχους / ταβάνι
  drag: 0.10,                  // ελαφριά αεροδυναμική
  stopSpeed: 70,               // κάτω από αυτό = ακίνητο
  stopTime: 0.35,              // χρόνος κάτω από stopSpeed πριν το τέλος βολής
  maxFlight: 12,               // μέγιστος χρόνος πτήσης (s)
  magnetRadius: 100,           // ακτίνα Combo Magnet
  magnetAccel: 1500
};

// ---------- Squish / παραμόρφωση ----------
const SQUISH = {
  holdSquash: 0.55,            // ζούληγμα στον άξονα του τραβήγματος (στο max pull)
  holdBulge: 0.40,             // φούσκωμα κάθετα στον άξονα
  releaseStretch: 0.38,        // τέντωμα κατά την εκτόξευση
  springK: 95,                 // σκληρότητα ελατηρίου επαναφοράς σχήματος
  springDamp: 11,              // απόσβεση
  bounceSquash: 0.45           // στιγμιαίο ζούληγμα στην αναπήδηση
};

// ---------- Εκτοξευτής ----------
const LAUNCHER = { x: W / 2, y: 868, r: 42 };

// ---------- Αναγνωρίσιμα σχήματα ----------
const SHAPES = [
  { id: 'watermelon', name: 'Καρπούζι', r: 37, mass: 1.00, bounce: 1.00, ringBonus: 1.00,
    c: { rind: '#2fae4f', rindDark: '#1c7a37', flesh: '#ff5d73', fleshHi: '#ff8fa0', fleshDark: '#e23a5c', seed: '#2b2030' } },
  { id: 'banana', name: 'Μπανάνα', r: 34, mass: 0.75, bounce: 0.92, ringBonus: 1.00,
    c: { peel: '#ffd93b', peelHi: '#fff0a0', peelDark: '#e8a90c', tip: '#7a4a21' } },
  { id: 'star', name: 'Αστέρι', r: 37, mass: 0.85, bounce: 0.95, ringBonus: 1.35,
    c: { gold: '#ffd23f', goldHi: '#fff3b0', goldDark: '#f09c00' } },
  { id: 'bread', name: 'Ψωμί', r: 38, mass: 1.25, bounce: 1.12, ringBonus: 1.00,
    c: { crust: '#d99a4e', crustHi: '#f2c078', crustDark: '#a5652a', crumb: '#f9e7bd', hole: '#c98d45' } }
];

// ---------- Υφές squishy ----------
const TEXTURES = [
  { id: 'jelly', name: 'Jelly',     wobble: 1.00, gloss: 0.95, soft: 1.0 },
  { id: 'mochi', name: 'Mochi/Foam', wobble: 0.55, gloss: 0.45, soft: 0.75 }
];

// ---------- Κάρτες αναβάθμισης (draft 3 ανάμεσα στα κύματα) ----------
const CARDS = [
  { id: 'power',  icon: '💥', title: 'Extra Squish Power', desc: '+18% ταχύτητα εκτόξευσης',
    apply: m => { m.launchMul *= 1.18; } },
  { id: 'rings',  icon: '⭕', title: 'Wider Rings', desc: '+22% ακτίνα δακτυλίων',
    apply: m => { m.ringScale *= 1.22; } },
  { id: 'bounce', icon: '🌀', title: 'Bouncy Core', desc: 'πιο ζωηρή αναπήδηση',
    apply: m => { m.wallRest = Math.min(0.92, m.wallRest + 0.10); m.padBoost += 0.18; } },
  { id: 'magnet', icon: '🧲', title: 'Combo Magnet', desc: 'έλξη προς τους δακτυλίους',
    apply: m => { m.magnet = true; } },
  { id: 'tries',  icon: '⭐', title: 'Extra Tries', desc: '+2 βολές ανά κύμα',
    apply: m => { m.triesBonus += 2; } }
];

// ---------- Κύματα ----------
const WAVES = {
  baseTarget: 500,             // πόντοι-στόχος κύματος 1
  targetPerWave: 380,          // +ανά κύμα
  baseTries: 5,                // βολές ανά κύμα
  ringCount:  w => Math.min(3 + Math.floor((w - 1) / 2) + (w >= 4 ? 1 : 0), 7),
  movingChance: w => Math.min(0.22 + w * 0.07, 0.80),
  doubleChance: w => Math.min(0.12 + w * 0.05, 0.55),
  goldChance:   w => Math.min(0.10 + w * 0.04, 0.45),
  padCount:     w => (w % 3 === 0) ? 2 : (w % 2 === 0 ? 1 : 0),
  bonusCount:   2
};
function waveTarget(w) { return WAVES.baseTarget + (w - 1) * WAVES.targetPerWave; }
function waveTries(w)  { return WAVES.baseTries; }

// ---------- Παλέτες φόντου ανά κύμα (hue shift) ----------
const PALETTES = [
  { top: '#141b4d', mid: '#5b3fb8', bot: '#ff7ab8', glow1: '#54e0ff', glow2: '#ffb3ec', ground: '#241a4a' },
  { top: '#0f2f4a', mid: '#2b6f9e', bot: '#ffd27a', glow1: '#7dffd4', glow2: '#8ecbff', ground: '#16324a' },
  { top: '#3a1440', mid: '#8f3d8a', bot: '#ff9d6f', glow1: '#ffe066', glow2: '#ff7ad9', ground: '#421c4d' },
  { top: '#0d3a2a', mid: '#1f7a5c', bot: '#c6ff7a', glow1: '#8affc1', glow2: '#e2ff8a', ground: '#14432f' },
  { top: '#40200f', mid: '#a05a2c', bot: '#ffc46b', glow1: '#ffd166', glow2: '#ff8e72', ground: '#4d2a16' }
];
function paletteFor(wave) { return PALETTES[(wave - 1) % PALETTES.length]; }

// ---------- Βαθμολογία ----------
const SCORE = { ring: 100, ringRepeat: 25, bonus: 150, maxCombo: 8 };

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
  scoreBase: 1000000,        // score = wave*scoreBase + πόντοι
  enabled: !!FIREBASE_CONFIG.apiKey
};

// ---------- Αποθήκευση τοπικά ----------
const SAVE_KEY = 'squishyfling_save_v1';
