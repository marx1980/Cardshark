// ===================== L'UNICO! BOTS (online) =====================
// The same four levels as the app's bots (index.html, the Uno module: botPlay, csHeur, botChallenge...),
// written against the server's rules in unico.js. Keep the two in step when tuning either.
// Novice: any legal card, often a random colour. Average: sheds points, stays in its colour, attacks a player about to go out.
// Pro: also saves wilds, uses the colours the next player has shown they lack, reverses away from a short hand.
// Cardshark: the Pro rules with weights tuned by self-play.
const UnicoAI = (() => {
  const U = require('./unico.js');
  const { COLORS, face, other, legal, nextSeat, isWild, isDrawWild, honestDrawWild } = U;
  const LEVELS = ['novice', 'average', 'pro', 'cardshark'];
  const ATTACK = ['skip', 'd2', 'd4', 'd1', 'd5', 'wd4', 'wr4', 'wd2', 'wd6', 'wd10', 'roulette', 'wdc', 'skipall'];
  const lv = level => LEVELS.includes(level) ? level : 'average';

  function fewest(st, p) { let b = -1; for (let i = 0; i < st.n; i++) if (i !== p && !(st.eliminated && st.eliminated[i]) && (b < 0 || st.hands[i].length < st.hands[b].length)) b = i; return b; }
  function bestColor(st, p, except) {
    const cnt = {}; for (const c of st.hands[p]) { if (c === except) continue; const f = face(st, c); if (f.c) cnt[f.c] = (cnt[f.c] || 0) + 1 + (f.k !== 'n' ? 0.5 : 0); }
    const cols = COLORS[st.side];
    return cols.reduce((a, b) => (cnt[b] || 0) > (cnt[a] || 0) ? b : a, cols[0]);
  }
  const honestOnly = (st, p, L) => { const h = L.filter(c => !isDrawWild(face(st, c)) || honestDrawWild(st, p, c)); return h.length ? h : L; };

  // Novice, Average, Pro: a card (or null = draw) and a colour for wilds
  function botPlay(st, p, level) {
    const L = legal(st, p);
    if (!L.length) return null;
    if (level === 'novice') { const c = L[Math.floor(Math.random() * L.length)]; return { card: c, color: Math.random() < 0.5 ? COLORS[st.side][Math.floor(Math.random() * 4)] : bestColor(st, p, c) }; }
    const next = nextSeat(st, p), nextN = st.hands[next].length;
    const minOpp = Math.min(...st.hands.map((h, i) => i === p || (st.eliminated && st.eliminated[i]) ? 99 : h.length));
    const strong = level === 'pro' || level === 'cardshark';
    let best = null, bv = -Infinity;
    for (const c of honestOnly(st, p, L)) {
      const f = face(st, c);
      let v = 0;
      if (isWild(f)) v -= strong ? (st.hands[p].length > 3 ? 12 : 2) : 6;   // keep wilds for when they are needed
      else v += 5;
      v += (f.k === 'n' ? f.n : 10) * (strong ? 0.35 : 0.15);                // shed points early
      if (f.c) v += st.hands[p].filter(x => face(st, x).c === f.c).length * (strong ? 1.2 : 0.6);
      if (ATTACK.includes(f.k)) v += nextN <= 2 ? 14 : strong ? 1 : 3;
      if (f.k === 'rev' && strong && st.n > 2) v += st.hands[nextSeat(st, p, -1)].length > nextN ? 4 : -3;
      if (strong && f.k === 'flip' && st.variant === 'flip') {
        const mine = st.hands[p].reduce((x, c2) => x + (isWild(other(st, c2)) ? 3 : 0) - (other(st, c2).k === 'n' ? other(st, c2).n * 0.2 : 0), 0);
        v += mine > 0 ? 5 : -5;
        if (minOpp <= 2) v += 6;
      }
      if (strong && f.c && st.voids[next][f.c]) v += 6;
      if (level === 'cardshark' && isWild(f) && minOpp <= 1) v += 10;
      v += Math.random() * (level === 'average' ? 3 : 1);
      if (v > bv) { bv = v; best = c; }
    }
    let color = bestColor(st, p, best);
    if (strong) {
      const cols = COLORS[st.side].filter(c => st.hands[p].some(x => x !== best && face(st, x).c === c));
      const hit = cols.find(c => st.voids[next][c]); if (hit) color = hit;
    }
    return { card: best, color };
  }

  // Cardshark: the Pro rules, weighted (tuned in the app by self-play against three Pros)
  const CSW = { wildBig: 12, wildSmall: 2, shed: 0.35, colorCnt: 1.2, attackNear: 14, attack: 1, rev: 4, void: 6, switchTo: 0, lastWild: 0, sameNum: 0, wildNear: 10, named: 0, nameVoid: 1 };
  const CSW_V = {
    classic: { ...CSW, shed: -0.1, colorCnt: 2.2, attack: -2, switchTo: -0.5, sameNum: 1.5, wildNear: 6, nameVoid: 2 },
    flip: { ...CSW, switchTo: 1 }
  };
  function csHeur(st, p, W = CSW_V[st.variant] || CSW) {
    const L = legal(st, p);
    if (!L.length) return null;
    const next = nextSeat(st, p), nextN = st.hands[next].length, prev = nextSeat(st, p, -1);
    const minOpp = Math.min(...st.hands.map((h, i) => i === p || (st.eliminated && st.eliminated[i]) ? 99 : h.length));
    const cnt = {}; for (const c of st.hands[p]) { const f = face(st, c); if (f.c) cnt[f.c] = (cnt[f.c] || 0) + 1; }
    let best = null, bv = -Infinity;
    for (const c of honestOnly(st, p, L)) {
      const f = face(st, c);
      let v = 0;
      if (isWild(f)) v -= st.hands[p].length > 3 ? W.wildBig : W.wildSmall; else v += 5;
      v += (f.k === 'n' ? f.n : 10) * W.shed;
      if (f.c) v += (cnt[f.c] - 1) * W.colorCnt;
      if (f.c && f.c !== st.color) v += ((cnt[f.c] - 1) - (cnt[st.color] || 0)) * W.switchTo;
      if (ATTACK.includes(f.k)) v += nextN <= 2 ? W.attackNear : W.attack;
      if (f.k === 'rev' && st.n > 2) v += (st.hands[prev].length > nextN ? 1 : -1) * W.rev;
      if (f.k === 'flip' && st.variant === 'flip') {
        const mine = st.hands[p].reduce((x, c2) => x + (isWild(other(st, c2)) ? 3 : 0) - (other(st, c2).k === 'n' ? other(st, c2).n * 0.2 : 0), 0);
        v += mine > 0 ? 5 : -5; if (minOpp <= 2) v += 6;
      }
      if (f.c && st.voids[next][f.c]) v += W.void;
      if (isWild(f) && minOpp <= 1) v += W.wildNear;
      if (st.hands[p].length === 2 && !isWild(f) && st.hands[p].some(x => x !== c && isWild(face(st, x)))) v += W.lastWild;
      if (f.k === 'n') v += st.hands[p].filter(x => x !== c && face(st, x).k === 'n' && face(st, x).n === f.n).length * W.sameNum;
      if (f.c && st.named && st.named[next] === f.c) v -= W.named;
      v += Math.random() * 0.5;
      if (v > bv) { bv = v; best = c; }
    }
    // colour: most held, preferring one the next player lacks and avoiding one they just named
    const cols = COLORS[st.side], cc = {};
    for (const c of st.hands[p]) { if (c === best) continue; const f = face(st, c); if (f.c) cc[f.c] = (cc[f.c] || 0) + 1 + (f.k !== 'n' ? 0.5 : 0); }
    let color = cols[0], cv = -Infinity;
    for (const col of cols) { const v = (cc[col] || 0) + (cc[col] && st.voids[next][col] ? W.nameVoid : 0) - (st.named && st.named[next] === col ? W.named : 0); if (v > cv) { cv = v; color = col; } }
    return { card: best, color };
  }

  // the server's move for a bot's turn: { action: 'play', card: id, color, sevenTarget, uno } or { action: 'draw' }
  function move(st, p, level) {
    level = lv(level);
    if (st.pending && !legal(st, p).length) return { action: 'draw' };
    const ch = level === 'cardshark' ? csHeur(st, p) : botPlay(st, p, level);
    if (!ch) return { action: 'draw' };
    const f = face(st, ch.card), out = { action: 'play', card: ch.card.id, color: isWild(f) ? ch.color : undefined };
    if ((st.opts.sevenO || st.variant === 'nomercy') && f.k === 'n' && f.n === 7 && st.hands[p].length > 1) out.sevenTarget = fewest(st, p);
    if (st.hands[p].length === 2 && callsUno(level)) out.uno = true;
    return out;
  }
  // play the card just drawn? (always, unless it is a wild worth saving)
  function playDrawn(st, p, card, level) {
    level = lv(level);
    const f = face(st, card);
    if (isWild(f) && st.hands[p].length > 4 && level !== 'novice') return { action: 'pass' };
    const out = { action: 'play', card: card.id, color: isWild(f) ? bestColor(st, p, card) : undefined };
    if ((st.opts.sevenO || st.variant === 'nomercy') && f.k === 'n' && f.n === 7 && st.hands[p].length > 1) out.sevenTarget = fewest(st, p);
    if (st.hands[p].length === 2 && callsUno(level)) out.uno = true;
    return out;
  }
  function challenge(st, p, level) {
    level = lv(level);
    const c = st.pendingChallenge; if (!c) return false;
    const r = Math.random();
    if (level === 'novice') return r < 0.15;
    if (level === 'average') return r < 0.25;
    return r < Math.min(0.6, 0.12 + st.hands[c.from].length * 0.05);   // more often when the player kept many cards
  }
  const callsUno = level => Math.random() < ({ novice: 0.6, average: 0.85, pro: 0.97, cardshark: 1 })[lv(level)];
  const catches = level => Math.random() < ({ novice: 0.2, average: 0.5, pro: 0.8, cardshark: 0.95 })[lv(level)];
  const catchMs = level => ({ novice: 1500, average: 1100, pro: 800, cardshark: 650 })[lv(level)];
  return { LEVELS, move, playDrawn, challenge, bestColor, callsUno, catches, catchMs, botPlay, csHeur, fewest };
})();
module.exports = UnicoAI;
