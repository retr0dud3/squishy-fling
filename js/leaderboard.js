'use strict';
/* ============================================================
   Squishy Fling — leaderboard.js
   Global leaderboard στο shared Firebase RTDB (node από config).
   Προαιρετικό: αν λείπει το SDK το game τρέει με local cache.
   ============================================================ */

const LB = { entries: [], enabled: false, db: null, submitted: false, error: null };

function lbInit() {
  LB.enabled = LEADERBOARD.enabled && typeof firebase !== 'undefined';
  if (!LB.enabled) { LB.entries = lbLocalCache(); return; }
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    LB.db = firebase.database().ref(LEADERBOARD.node);
  } catch (e) { LB.enabled = false; LB.error = String((e && e.message) || e); LB.entries = lbLocalCache(); }
}

function lbLocalCache() {
  try { return JSON.parse(localStorage.getItem('sf_lb') || '[]'); } catch (e) { return []; }
}
function lbSaveLocal(entries) {
  try { localStorage.setItem('sf_lb', JSON.stringify(entries.slice(0, LEADERBOARD.topN))); } catch (e) {}
}

// score = wave * scoreBase + πόντοι → ενιαίο numeric κλειδί για orderBy
function lbScore(wave, score) { return wave * LEADERBOARD.scoreBase + Math.max(0, Math.min(score, LEADERBOARD.scoreBase - 1)); }

function lbName() {
  try { return (localStorage.getItem('sf_name') || 'PLAYER').slice(0, 12) || 'PLAYER'; } catch (e) { return 'PLAYER'; }
}

// submit στο game over (μία φορά ανά run)
function lbSubmit(wave, score) {
  if (LB.submitted) return;
  LB.submitted = true;
  const entry = { name: lbName(), wave, score, total: lbScore(wave, score), ts: Date.now() };
  if (!LB.enabled || !LB.db) { // local fallback
    const arr = lbLocalCache(); arr.push(entry); arr.sort((a, b) => b.total - a.total);
    lbSaveLocal(arr); LB.entries = arr.slice(0, LEADERBOARD.topN); return;
  }
  try { LB.db.push({ name: entry.name, score: entry.total, wave, ts: entry.ts }); } catch (e) {}
  try { // prune πέρα από maxStored
    LB.db.orderByChild('score').limitToLast(LEADERBOARD.maxStored + 1).once('value', snap => {
      const keys = [];
      snap.forEach(c => { keys.push(c.key); return false; });
      keys.slice(0, Math.max(0, keys.length - LEADERBOARD.maxStored)).forEach(k => {
        try { LB.db.child(k).remove(); } catch (e) {}
      });
    });
  } catch (e) {}
  lbRefresh();
}

function lbRefresh(cb) {
  if (!LB.enabled || !LB.db) { if (cb) cb(LB.entries); return; }
  try {
    LB.db.orderByChild('score').limitToLast(LEADERBOARD.topN).once('value', snap => {
      const arr = [];
      snap.forEach(c => { const v = c.val(); arr.push({ name: v.name, score: v.score, wave: v.wave || 0 }); return false; });
      arr.reverse();
      LB.entries = arr; lbSaveLocal(arr);
      if (cb) cb(arr);
    }, () => { if (cb) cb(LB.entries); });
  } catch (e) { if (cb) cb(LB.entries); }
}
