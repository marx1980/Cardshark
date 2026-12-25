// ===================== COLOUR-MATCHING GAMES: classic, Flip and No Mercy =====================
// Classic: 108 cards – per colour one 0, two each of 1–9, Skip, Reverse, Draw Two; 4 Wild, 4 Wild Draw Four.
// Flip: 112 double-sided cards – light side: per colour two each of 1–9, Draw One, Reverse, Skip, Flip; 4 Wild, 4 Wild Draw Two;
//       dark side: per colour two each of 1–9, Draw Five, Reverse, Skip Everyone, Flip; 4 Wild, 4 Wild Draw Colour.
// Match the top card by colour, number or symbol; first to empty the hand scores the cards left in the other hands.
// One copy for both sides: the app embeds this file (tools/embed.py) and the online server requires it (runner.js, view.js, unicobot.js).
const Uno = (() => {
  const COLORS = { L: ['r', 'y', 'g', 'b'], D: ['p', 't', 'o', 'v'] };
  const POINTS = { n: null, skip: 20, rev: 20, d2: 20, d4: 20, wild: 50, wd4: 50, wr4: 50, wd6: 50, wd10: 50, roulette: 50, d1: 10, flip: 20, wd2: 50, d5: 20, skipall: 30, wdc: 60, discardall: 30 };
  const FLIP_POINTS = { wild: 40 };
  const DRAWS = { d2: 2, d4: 4, d1: 1, d5: 5, wd4: 4, wr4: 4, wd2: 2, wd6: 6, wd10: 10 };          // wdc: until the named colour
  const isWild = f => f.c === null;
  const isDrawWild = f => ['wd4', 'wd2', 'wdc', 'wr4', 'wd6', 'wd10', 'roulette'].includes(f.k);
  function shuffle(a, rng = Math.random) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function makeDeck(variant) {
    const out = []; let id = 0;
    if (variant === 'classic') {
      for (const c of COLORS.L) {
        out.push({ id: id++, L: { c, k: 'n', n: 0 } });
        for (let n = 1; n <= 9; n++) for (let x = 0; x < 2; x++) out.push({ id: id++, L: { c, k: 'n', n } });
        for (const k of ['skip', 'rev', 'd2']) for (let x = 0; x < 2; x++) out.push({ id: id++, L: { c, k } });
      }
      for (let x = 0; x < 4; x++) { out.push({ id: id++, L: { c: null, k: 'wild' } }); out.push({ id: id++, L: { c: null, k: 'wd4' } }); }
      return out;
    }
    if (variant === 'nomercy') {
      for (const c of COLORS.L) {
        out.push({ id: id++, L: { c, k: 'n', n: 0 } });
        for (let n = 1; n <= 9; n++) for (let x = 0; x < 2; x++) out.push({ id: id++, L: { c, k: 'n', n } });
        for (const k of ['skip', 'rev', 'd2', 'd4', 'discardall', 'skipall']) for (let x = 0; x < 3; x++) out.push({ id: id++, L: { c, k } });
      }
      for (const k of ['wild', 'wr4', 'wd6', 'wd10', 'roulette']) for (let x = 0; x < 4; x++) out.push({ id: id++, L: { c: null, k } });
      return out;
    }
    const side = (cols, acts, wilds) => {
      const f = [];
      for (const c of cols) { for (let n = 1; n <= 9; n++) for (let x = 0; x < 2; x++) f.push({ c, k: 'n', n }); for (const k of acts) for (let x = 0; x < 2; x++) f.push({ c, k }); }
      for (const k of wilds) for (let x = 0; x < 4; x++) f.push({ c: null, k });
      return f;
    };
    const L = side(COLORS.L, ['d1', 'rev', 'skip', 'flip'], ['wild', 'wd2']);
    const D = shuffle(side(COLORS.D, ['d5', 'rev', 'skipall', 'flip'], ['wild', 'wdc']));
    return L.map((f, i) => ({ id: i, L: f, D: D[i] }));     // each physical card: a light face and a random dark face
  }
  const face = (st, card) => card[st.side];
  const other = (st, card) => st.variant === 'flip' ? card[st.side === 'L' ? 'D' : 'L'] : null;
  const top = st => face(st, st.discard[st.discard.length - 1]);
  const cardPoints = (st, card) => { const f = face(st, card); if (f.k === 'n') return f.n; if (st.variant === 'nomercy' && ['skipall', 'discardall'].includes(f.k)) return 20; return (st.variant === 'flip' && FLIP_POINTS[f.k]) || POINTS[f.k]; };
  const nextSeat = (st, p, steps = 1) => {
    if (!st.eliminated) return ((p + st.dir * steps) % st.n + st.n) % st.n;
    let seat = p, dir = Math.sign(steps), count = Math.abs(steps);
    while (count-- > 0) { do { seat = (seat + st.dir * dir + st.n) % st.n; } while (st.eliminated[seat] && seat !== p); }
    return seat;
  };

  function newMatch(opts) {
    opts = opts || {};
    const n = Math.max(2, Math.min(6, Math.floor(+opts.players) || 4));
    const variant = ['flip', 'nomercy'].includes(opts.variant) ? opts.variant : 'classic';
    const target = [0, 250, 500].includes(+opts.target) ? +opts.target : 500;
    const stack = variant === 'nomercy' || !!opts.stack;
    return { game: 'l', variant, n, opts: { sevenO: false, jumpIn: false, drawUntil: false, ...opts, variant, target, stack, sevenO: variant === 'classic' && !!opts.sevenO, jumpIn: variant === 'classic' && !!opts.jumpIn },
      scores: Array(n).fill(0), dealer: Math.floor(Math.random() * n), round: 0, log: [] };
  }
  // a new round: deal 7 each, turn the first card (classic: action starters take effect; draw-wilds go back)
  function newRound(st, rng = Math.random) {
    st.n = Math.max(2, Math.min(6, Math.floor(+st.n) || 4));
    st.side = 'L'; st.dir = 1; st.round++;
    st.draw = shuffle(makeDeck(st.variant), rng);
    st.hands = Array.from({ length: st.n }, () => []);
    for (let r = 0; r < 7; r++) for (let p = 0; p < st.n; p++) st.hands[p].push(st.draw.pop());
    st.discard = []; st.pending = 0; st.pendingKind = null; st.pendingFrom = null; st.uno = {}; st.winner = null; st.eliminated = Array(st.n).fill(false); st.knockouts = Array(st.n).fill(0); st.lastPlay = null; st.mustChooseColor = null; st.pendingChallenge = null;
    st.voids = Array.from({ length: st.n }, () => ({})); st.named = {};     // colours a player was seen not to hold
    let c;
    while (true) {
      c = st.draw.pop();
      const f = face(st, c);
      if (['wd4', 'wd2', 'wdc', 'wr4', 'wd6', 'wd10', 'roulette', 'flip'].includes(f.k)) { st.draw.splice(Math.floor(rng() * st.draw.length), 0, c); continue; }
      break;
    }
    st.discard.push(c);
    const f = face(st, c);
    st.color = f.c;
    st.turn = nextSeat(st, st.dealer);
    st.start = { k: f.k, p: st.turn, n: DRAWS[f.k] || 0 };   // a draw card turned first hits the first player
    if (f.k === 'rev') { st.dir = -1; st.turn = st.n === 2 ? nextSeat(st, st.dealer, 1) : st.dealer; }
    else if (f.k === 'skip') st.turn = nextSeat(st, st.turn);
    else if (DRAWS[f.k]) { st.hands[st.turn].push(...takeCards(st, DRAWS[f.k])); st.turn = nextSeat(st, st.turn); }
    else if (f.k === 'wild') st.mustChooseColor = st.turn;          // first player names the colour
    return st;
  }
  function takeCards(st, k) {
    const out = [];
    for (let i = 0; i < k; i++) {
      if (!st.draw.length) refill(st);
      if (!st.draw.length) break;
      out.push(st.draw.pop());
    }
    return out;
  }
  function refill(st) {
    if (st.discard.length < 2) return;
    const keep = st.discard.pop();
    st.draw = shuffle(st.discard); st.discard = [keep];
  }
  function matches(st, card) {
    const f = face(st, card), t = top(st);
    if (st.pending) return st.variant === 'nomercy' ? (DRAWS[f.k] || 0) >= st.pendingKind : st.opts.stack && f.k === st.pendingKind;       // only the same draw card stacks
    if (isWild(f)) return true;
    if (f.c === st.color) return true;
    if (f.k === 'n' && t.k === 'n' && f.n === t.n) return true;
    if (f.k !== 'n' && f.k === t.k) return true;
    return false;
  }
  const legal = (st, p) => st.hands[p].filter(c => matches(st, c));
  // a Wild Draw card is honest only if its player holds no card of the current colour
  const honestDrawWild = (st, p, except) => st.variant === 'nomercy' || !st.hands[p].some(c => c !== except && face(st, c).c === st.color);

  // ---- play a card (the card or its id). returns the effects for the screen: { skipped:[], drew:{p:n}, flipped, reversed, again }
  // sevenTarget: whom a 7 swaps hands with (7-0 and No Mercy); else st.sevenTarget, else the smallest hand
  function play(st, p, card, color, sevenTarget) {
    const h = st.hands[p];
    if (!card || typeof card !== 'object') card = h.find(c => c.id === card);
    const tgt = Number.isInteger(sevenTarget) ? sevenTarget : st.sevenTarget; st.sevenTarget = undefined;
    const fx = { p, card, face: face(st, card), skipped: [], drew: {}, flipped: false, reversed: false, again: false };
    st.stuck = 0;
    h.splice(h.indexOf(card), 1);
    const f = face(st, card);
    fx.honest = !isDrawWild(f) || honestDrawWild(st, p, card);
    if (isDrawWild(f)) { st.lastDrawWild = { p, honest: fx.honest, color: st.color }; }
    st.discard.push(card);
    st.color = isWild(f) ? color : f.c;
    if (isWild(f)) { st.named = st.named || {}; st.named[p] = st.color; } else if (st.named && st.named[p] && st.named[p] !== f.c) st.named[p] = null;
    if (f.c && st.voids && st.voids[p]) st.voids[p][f.c] = false;
    if (isWild(f) && !color) st.color = bestColor(st, p);
    st.lastPlay = { p, id: card.id };
    let next = nextSeat(st, p);
    const draw = k => {
      if (st.variant === 'nomercy') {
        for (let i = 0; i < k && st.winner === null; i++) {
          const c = takeCards(st, 1)[0]; if (!c) break;
          st.hands[next].push(c); fx.drew[next] = (fx.drew[next] || 0) + 1;
          if (st.hands[next].length >= 25) { st.eliminated[next] = true; st.hands[next] = []; st.knockouts[p]++; (fx.eliminated || (fx.eliminated = [])).push(next); mercyCheck(st, p, fx); break; }
        }
      } else { const cs = takeCards(st, k); st.hands[next].push(...cs); fx.drew[next] = (fx.drew[next] || 0) + cs.length; }
    };
    if (f.k === 'wr4') { st.dir *= -1; fx.reversed = true; next = st.n === 2 ? p : nextSeat(st, p); }
    switch (f.k) {
      case 'skip': fx.skipped.push(next); next = nextSeat(st, next); break;
      case 'skipall': fx.again = true; next = p; break;
      case 'rev':
        st.dir *= -1; fx.reversed = true;
        next = st.n === 2 ? p : nextSeat(st, p);          // with two players a reverse works like a skip
        break;
      case 'd2': case 'd4': case 'd1': case 'd5': case 'wd4': case 'wr4': case 'wd2': case 'wd6': case 'wd10':
        if (st.variant === 'nomercy' || (st.opts.stack && (!isDrawWild(f) || f.k === 'wd4'))) { st.pending += DRAWS[f.k]; st.pendingKind = st.variant === 'nomercy' ? DRAWS[f.k] : f.k; if (st.variant === 'nomercy') st.pendingFrom = p; }   // stacking house rule
        else if (isDrawWild(f)) st.pendingChallenge = { from: p, to: next, k: DRAWS[f.k], honest: fx.honest };
        else { draw(DRAWS[f.k]); fx.skipped.push(next); next = nextSeat(st, next); }
        break;
      case 'wdc':
        st.pendingChallenge = { from: p, to: next, k: 'color', honest: fx.honest };
        break;
      case 'roulette':
        while (st.winner === null) {
          const c = takeCards(st, 1)[0]; if (!c) break;
          st.hands[next].push(c); fx.drew[next] = (fx.drew[next] || 0) + 1;
          if (st.hands[next].length >= 25) { st.eliminated[next] = true; st.hands[next] = []; st.knockouts[p]++; (fx.eliminated || (fx.eliminated = [])).push(next); mercyCheck(st, p, fx); break; }
          if (face(st, c).c === st.color) break;
        }
        fx.skipped.push(next); next = nextSeat(st, next); break;
      case 'flip':
        st.side = st.side === 'L' ? 'D' : 'L'; fx.flipped = true;
        st.discard.reverse(); st.draw.reverse();
        { const t = top(st); st.color = t.c; if (t.c === null) st.color = bestColor(st, p); }
        break;
      case 'n':
        if ((st.opts.sevenO && st.variant === 'classic' || st.variant === 'nomercy') && f.n === 7 && h.length) { const b = Number.isInteger(tgt) && tgt !== p && tgt >= 0 && tgt < st.n && !st.eliminated[tgt] ? tgt : fewest(st, p); [st.hands[p], st.hands[b]] = [st.hands[b], st.hands[p]]; fx.swap = { a: p, b }; mercyCheck(st, p, fx); }
        if ((st.opts.sevenO && st.variant === 'classic' || st.variant === 'nomercy') && f.n === 0 && h.length) { const hs = st.hands.slice(); for (let i = 0; i < st.n; i++) if (!st.eliminated[i]) st.hands[nextSeat(st, i)] = hs[i]; fx.rotate = true; mercyCheck(st, p, fx); }
        break;
      case 'discardall':
        if (st.variant === 'nomercy') {
          const dropped = h.filter(c => face(st, c).c === f.c);
          for (const c of dropped) { h.splice(h.indexOf(c), 1); st.discard.push(c); }
          fx.shed = dropped.length;
        }
        break;
    }
    if (st.winner !== null) return fx;
    if (!st.hands[p].length) {
      // going out: a draw card still hits the next player first
      if (st.pendingChallenge) resolveChallenge(st, false, fx);
      if (st.pending) { const t = nextSeat(st, p); if (st.variant === 'nomercy') draw(st.pending); else { const cs = takeCards(st, st.pending); st.hands[t].push(...cs); fx.drew[t] = (fx.drew[t] || 0) + cs.length; } st.pending = 0; if (st.winner !== null) return fx; }
      st.winner = p; fx.out = true; endRound(st, fx); return fx;
    }
    if (!st.pendingChallenge) st.turn = next;
    else st.turn = st.pendingChallenge.to;
    sweepUno(st);
    return fx;
  }
  // the player hit by a Wild Draw card accepts it, or challenges (the player is checked for holding the old colour)
  function resolveChallenge(st, challenge, fx = { drew: {}, skipped: [] }) {
    const c = st.pendingChallenge; if (!c) return fx;
    st.pendingChallenge = null;
    const giveTo = (p, k) => {
      let cs = [];
      if (k === 'color') { while (true) { const x = takeCards(st, 1); if (!x.length) break; cs.push(x[0]); if (face(st, x[0]).c === st.color) break; } }
      else cs = takeCards(st, k);
      st.hands[p].push(...cs); fx.drew[p] = (fx.drew[p] || 0) + cs.length;
    };
    fx.challenged = challenge;
    if (challenge && !c.honest) { giveTo(c.from, c.k); fx.caught = c.from; st.turn = c.to; st.bluffed = st.bluffed || {}; st.bluffed[c.from] = (st.bluffed[c.from] || 0) + 1; }   // remembered: bluffs caught this match                 // bluff caught: the player takes the cards, challenger plays on
    else if (challenge) { giveTo(c.to, c.k); giveTo(c.to, 2); fx.skipped.push(c.to); st.turn = nextSeat(st, c.to); }   // honest: challenger takes them plus 2
    else { giveTo(c.to, c.k); fx.skipped.push(c.to); st.turn = nextSeat(st, c.to); }
    return fx;
  }
  // draw instead of playing (or pick up a stacked penalty). returns { cards, playable }
  function drawTurn(st, p) {
    if (st.pending) {
      const cause = st.pendingFrom, cs = [];
      for (let i = 0; i < st.pending; i++) {
        const c = takeCards(st, 1)[0]; if (!c) break; cs.push(c); st.hands[p].push(c);
        if (st.variant === 'nomercy' && st.hands[p].length >= 25) { st.eliminated[p] = true; st.hands[p] = []; if (Number.isInteger(cause) && cause !== p) st.knockouts[cause]++; break; }
      }
      st.pending = 0; st.pendingKind = null; st.pendingFrom = null;
      if (st.variant === 'nomercy' && st.eliminated[p]) mercyCheck(st, cause, { drew: {} });
      st.turn = nextSeat(st, p); return { cards: cs, penalty: true, playable: null, ended: st.winner !== null };
    }
    if (st.color) st.voids[p][st.color] = true;
    const cs = [];
    while (true) {
      const x = takeCards(st, 1); if (!x.length) break;
      cs.push(x[0]); st.hands[p].push(x[0]);
      if (st.variant === 'nomercy' && st.hands[p].length >= 25) { st.eliminated[p] = true; st.hands[p] = []; break; }
      if (matches(st, x[0]) || !st.opts.drawUntil) break;
    }
    if (st.variant === 'nomercy' && st.eliminated[p]) { mercyCheck(st, p, { drew: {} }); st.turn = nextSeat(st, p); return { cards: cs, playable: null, ended: st.winner !== null }; }
    const last = cs[cs.length - 1];
    const playable = last && matches(st, last) ? last : null;
    if (!playable) st.turn = nextSeat(st, p);
    // no cards left anywhere and nobody can play: after a full round of passes the smallest hand wins the round
    if (!cs.length) { st.stuck = (st.stuck || 0) + 1; if (st.stuck >= st.n) { const pts = h => h.reduce((x, c) => x + cardPoints(st, c), 0); st.winner = st.hands.reduce((b, h, i) => pts(h) < pts(st.hands[b]) ? i : b, 0); const fx = { drew: {}, skipped: [] }; endRound(st, fx); return { cards: cs, playable: null, ended: true, points: fx.points }; } }
    else st.stuck = 0;
    return { cards: cs, playable };
  }
  const passAfterDraw = (st, p) => { st.turn = nextSeat(st, p); };
  function endRound(st, fx) {
    let pts = 0;
    for (let i = 0; i < st.n; i++) if (i !== st.winner) for (const c of st.hands[i]) pts += cardPoints(st, c);
    st.stuck = 0;
    st.scores[st.winner] += pts;
    for (let i = 0; i < st.n; i++) st.scores[i] += (st.knockouts && st.knockouts[i] || 0) * 250;
    if (fx) fx.points = pts;
    st.result = { winner: st.winner, points: pts };
    st.matchOver = st.opts.target === 0 || st.scores.some(score => score >= st.opts.target);
    st.dealer = nextSeat({ ...st, dir: 1 }, st.dealer);
  }
  function mercyCheck(st, cause, fx) {
    if (st.variant !== 'nomercy') return;
    for (let i = 0; i < st.n; i++) if (!st.eliminated[i] && st.hands[i].length >= 25) {
      st.eliminated[i] = true; st.hands[i] = []; if (Number.isInteger(cause) && cause !== i) st.knockouts[cause]++; (fx.eliminated || (fx.eliminated = [])).push(i);
    }
    const active = st.eliminated.map((out, i) => out ? -1 : i).filter(i => i >= 0);
    if (active.length === 1) { st.winner = active[0]; endRound(st, fx); if (fx) fx.out = true; }
  }
  // UNO: a player down to one card who did not call it can be caught for 2 cards
  // a call only counts while the hand is down to one card: whoever has picked cards up again must call afresh
  function sweepUno(st) { for (const k in st.uno) if (st.hands[k].length !== 1) st.uno[k] = false; }
  function callUno(st, p) { st.uno[p] = true; }
  const vulnerable = (st, p) => st.hands[p].length === 1 && !st.uno[p];
  function catchUno(st, p) { if (!vulnerable(st, p)) throw Error('uno'); const cs = takeCards(st, 2); st.hands[p].push(...cs); st.uno[p] = false; return cs; }
  function jumpInCards(st, p) {
    if (!st.opts.jumpIn || st.variant !== 'classic' || st.pending || st.pendingChallenge) return [];
    const t = top(st); if (isWild(t)) return [];
    return st.hands[p].filter(c => { const f = face(st, c); return f.c === t.c && f.k === t.k && (f.k !== 'n' || f.n === t.n); });
  }

  // ---------------------------------------------------------------- bots
  function fewest(st, p) { let b = -1; for (let i = 0; i < st.n; i++) if (i !== p && !(st.eliminated && st.eliminated[i]) && (b < 0 || st.hands[i].length < st.hands[b].length)) b = i; return b; }
  function bestColor(st, p, except) {
    const cnt = {}; for (const c of st.hands[p]) { if (c === except) continue; const f = face(st, c); if (f.c) cnt[f.c] = (cnt[f.c] || 0) + 1 + (f.k !== 'n' ? 0.5 : 0); }
    const cols = COLORS[st.side];
    return cols.reduce((a, b) => (cnt[b] || 0) > (cnt[a] || 0) ? b : a, cols[0]);
  }
  // pick a card (or null = draw) and a colour for wilds
  function botPlay(st, p, level, avoid) {
    let L = legal(st, p);
    if (!L.length) return null;
    if (avoid && L.some(c => !avoid(c))) L = L.filter(c => !avoid(c));
    if (level === 'novice') { const c = L[Math.floor(Math.random() * L.length)]; return { card: c, color: Math.random() < 0.5 ? COLORS[st.side][Math.floor(Math.random() * 4)] : bestColor(st, p) }; }
    const next = nextSeat(st, p), nextN = st.hands[next].length;
    const minOpp = Math.min(...st.hands.map((h, i) => i === p || st.eliminated?.[i] ? 99 : h.length));   // a knocked-out player's empty hand is no threat
    const strong = level === 'pro' || level === 'cardshark';
    const honest = c => !isDrawWild(face(st, c)) || honestDrawWild(st, p, c);
    let cands = L.filter(honest); if (!cands.length) cands = L;   // wild draws only when allowed
    let best = null, bv = -Infinity;
    for (const c of cands) {
      const f = face(st, c);
      let v = 0;
      // keep wilds for when they are needed
      if (isWild(f)) v -= strong ? (st.hands[p].length > 3 ? 12 : 2) : 6;
      else v += 5;
      // shed points early
      v += (f.k === 'n' ? f.n : 10) * (strong ? 0.35 : 0.15);
      // stay in a colour I hold a lot of
      if (f.c) v += st.hands[p].filter(x => face(st, x).c === f.c).length * (strong ? 1.2 : 0.6);
      // attack the next player when they are close to going out
      if (['skip', 'd2', 'd4', 'd1', 'd5', 'wd4', 'wr4', 'wd2', 'wd6', 'wd10', 'roulette', 'wdc', 'skipall'].includes(f.k)) v += nextN <= 2 ? 14 : strong ? 1 : 3;
      if (f.k === 'rev' && strong && st.n > 2) v += st.hands[nextSeat(st, p, -1)].length > nextN ? 4 : -3;
      // strong players: keep a draw card for the player about to go out; flip only when the other side looks better for me
      if (strong && f.k === 'flip' && st.variant === 'flip') {
        const mine = st.hands[p].reduce((x, c2) => x + (isWild(other(st, c2)) ? 3 : 0) - (other(st, c2).k === 'n' ? other(st, c2).n * 0.2 : 0), 0);
        v += mine > 0 ? 5 : -5;
        if (minOpp <= 2) v += 6;
      }
      if (strong && st.voids[next][f.c]) v += 6;         // next player has shown they lack this colour
      if (level === 'cardshark' && isWild(f) && minOpp <= 1) v += 10;
      v += Math.random() * (level === 'average' ? 3 : 1);
      if (v > bv) { bv = v; best = c; }
    }
    let color = bestColor(st, p);
    if (strong) {
      // name a colour the next player is known to lack, if I hold some of it
      const cols = COLORS[st.side].filter(c => st.hands[p].some(x => x !== best && face(st, x).c === c));
      const hit = cols.find(c => st.voids[next][c]); if (hit) color = hit;
    }
    // in 7-0, swap with the smallest hand
    if (st.opts.sevenO || st.variant === 'nomercy') st.sevenTarget = fewest(st, p);
    return { card: best, color };
  }
  // play the drawn card? (always if it is not a wild worth saving)
  function botPlayDrawn(st, p, card, level) { const f = face(st, card); return !(isWild(f) && st.hands[p].length > 4 && level !== 'novice'); }
  function botChallenge(st, p, level) {
    const c = st.pendingChallenge; if (!c) return false;
    const fromN = st.hands[c.from].length;
    const r = Math.random();
    if (level === 'novice') return r < 0.15;
    if (level === 'average') return r < 0.25;
    if (level === 'cardshark') {
      // never when the player has shown they lack the old colour (they drew on it since last playing it);
      // often against a player caught bluffing earlier in the match, else rarely (a challenge that fails costs 2 cards)
      const old = st.lastDrawWild && st.lastDrawWild.color;
      if (old && st.voids[c.from] && st.voids[c.from][old]) return false;
      return r < (st.bluffed && st.bluffed[c.from] ? 0.6 : 0.08);
    }
    // Pro: challenge more when the player kept many cards (more likely to hold the colour)
    return r < Math.min(0.6, 0.12 + fromN * 0.05);
  }
  const botCallsUno = level => Math.random() < ({ novice: 0.6, average: 0.85, pro: 0.97, cardshark: 1 })[level];
  const botCatches = level => Math.random() < ({ novice: 0.2, average: 0.5, pro: 0.8, cardshark: 0.95 })[level];
  const botJumpIn = level => Math.random() < ({ novice: 0.2, average: 0.5, pro: 0.85, cardshark: 1 })[level];

  // ---- Cardshark: a weighted version of the Pro rules, with weights tuned by self-play
  const CSW = { wildBig: 12, wildSmall: 2, shed: 0.35, colorCnt: 1.2, attackNear: 14, attack: 1, rev: 4, void: 6, switchTo: 0, lastWild: 0, sameNum: 0, wildNear: 10, named: 0, nameVoid: 1, nextPts: 0 };
  // tuned by self-play against three Pros (round wins: classic 27.6%, flip 26.8%; fair share 25%)
  const CSW_V = {
    classic: { ...CSW, shed: -0.1, colorCnt: 2.2, attack: -2, switchTo: -0.5, sameNum: 1.5, wildNear: 6, nameVoid: 2 },
    flip: { ...CSW, switchTo: 1 }
  };
  function csHeur(st, p, W = CSW_V[st.variant] || CSW, avoid) {
    let L = legal(st, p);
    if (!L.length) return null;
    if (avoid && L.some(c => !avoid(c))) L = L.filter(c => !avoid(c));
    const next = nextSeat(st, p), nextN = st.hands[next].length, prev = nextSeat(st, p, -1);
    const minOpp = Math.min(...st.hands.map((h, i) => i === p || st.eliminated?.[i] ? 99 : h.length));   // a knocked-out player's empty hand is no threat
    const honest = c => !isDrawWild(face(st, c)) || honestDrawWild(st, p, c);
    let cands = L.filter(honest); if (!cands.length) cands = L;
    const cnt = {}; for (const c of st.hands[p]) { const f = face(st, c); if (f.c) cnt[f.c] = (cnt[f.c] || 0) + 1; }
    let best = null, bv = -Infinity;
    for (const c of cands) {
      const f = face(st, c);
      let v = 0;
      if (isWild(f)) v -= st.hands[p].length > 3 ? W.wildBig : W.wildSmall; else v += 5;
      v += (f.k === 'n' ? f.n : 10) * W.shed;
      if (f.c) v += (cnt[f.c] - 1) * W.colorCnt;
      if (f.c && f.c !== st.color) v += ((cnt[f.c] - 1) - (cnt[st.color] || 0)) * W.switchTo;
      if (['skip', 'd2', 'd4', 'd1', 'd5', 'wd4', 'wr4', 'wd2', 'wd6', 'wd10', 'roulette', 'wdc', 'skipall'].includes(f.k)) v += nextN <= 2 ? W.attackNear : W.attack;
      if (f.k === 'rev' && st.n > 2) v += (st.hands[prev].length > nextN ? 1 : -1) * W.rev;
      if (f.k === 'flip' && st.variant === 'flip') {
        const mine = st.hands[p].reduce((x, c2) => x + (isWild(other(st, c2)) ? 3 : 0) - (other(st, c2).k === 'n' ? other(st, c2).n * 0.2 : 0), 0);
        v += mine > 0 ? 5 : -5; if (minOpp <= 2) v += 6;
      }
      if (f.c && st.voids[next][f.c]) v += W.void;
      if (isWild(f) && minOpp <= 1) v += W.wildNear;
      if (st.hands[p].length === 2 && !isWild(f) && st.hands[p].some(x => x !== c && isWild(face(st, x)))) v += W.lastWild;
      if (f.k === 'n') v += (st.hands[p].filter(x => x !== c && face(st, x).k === 'n' && face(st, x).n === f.n).length) * W.sameNum;
      if (f.c && st.named && st.named[next] === f.c) v -= W.named;
      v += Math.random() * 0.5;
      if (v > bv) { bv = v; best = c; }
    }
    // colour: most held, preferring one the next player lacks and avoiding one they just named
    const cols = COLORS[st.side];
    const cc = {}; for (const c of st.hands[p]) { if (c === best) continue; const f = face(st, c); if (f.c) cc[f.c] = (cc[f.c] || 0) + 1 + (f.k !== 'n' ? 0.5 : 0); }
    let color = cols[0], cv = -Infinity;
    for (const col of cols) { let v = (cc[col] || 0) + (cc[col] && st.voids[next][col] ? W.nameVoid : 0) - (st.named && st.named[next] === col ? W.named : 0); if (v > cv) { cv = v; color = col; } }
    if (st.opts.sevenO || st.variant === 'nomercy') st.sevenTarget = fewest(st, p);
    return { card: best, color };
  }
  // Cardshark: the Pro rules with 2–3 players, csHeur with more (its weights were tuned at 4). On top of either:
  // with hand swaps (7-0, No Mercy) it plays a 7 or a 0 that gets it a smaller hand and holds one that would get it a bigger hand;
  // it bluffs a Wild Draw card while still holding the colour when the next player is down to one card and its choice would not stop them
  function csMove(st, p) {
    const swaps = st.opts.sevenO && st.variant === 'classic' || st.variant === 'nomercy', h = st.hands[p].length;
    const gain = c => {          // cards fewer after the swap, or null for a card that swaps nothing
      const f = face(st, c); if (!swaps || f.k !== 'n' || h <= 1) return null;
      if (f.n === 7) { const t = fewest(st, p); return t < 0 ? null : (h - 1) - st.hands[t].length; }
      if (f.n === 0) return (h - 1) - st.hands[nextSeat(st, p, -1)].length;
      return null;
    };
    if (swaps && !st.pending) {
      let best = null, bg = 0;
      for (const c of legal(st, p)) { const g = gain(c); if (g !== null && g > bg) { bg = g; best = c; } }
      if (best) return { card: best, color: null };
    }
    const avoid = swaps ? c => { const g = gain(c); return g !== null && g < 0; } : null;
    const ch = st.eliminated.filter(x => !x).length <= 3 ? botPlay(st, p, 'pro', avoid) : csHeur(st, p, undefined, avoid);
    if (st.pending || st.hands[nextSeat(st, p)].length > 1) return ch;
    if (ch && (isDrawWild(face(st, ch.card)) || ['skip', 'd2', 'd1', 'd5', 'skipall', 'rev'].includes(face(st, ch.card).k))) return ch;
    const dw = st.hands[p].find(c => isDrawWild(face(st, c)) && matches(st, c));
    return dw ? { card: dw, color: bestColor(st, p, dw) } : ch;
  }
  function botMove(st, p, level) { return level === 'cardshark' ? csMove(st, p) : botPlay(st, p, level); }


  // ---- online server only
  // the server's entry point for a human's move: refuses an illegal one instead of playing it
  function playChecked(st, p, id, color, sevenTarget) {
    if (p !== st.turn || st.winner !== null) throw Error('turn');
    const h = st.hands[p], card = h.find(c => c.id === id);
    if (!card || !matches(st, card)) throw Error('card');
    const f = face(st, card);
    if (isWild(f) && !COLORS[st.side].includes(color)) throw Error('color');
    if ((st.opts.sevenO || st.variant === 'nomercy') && f.k === 'n' && f.n === 7 && h.length > 1 &&
        (!Number.isInteger(sevenTarget) || sevenTarget < 0 || sevenTarget >= st.n || sevenTarget === p || st.eliminated[sevenTarget])) throw Error('target');
    return play(st, p, card, color, sevenTarget);
  }
  // what a player may see, rotated so that seat 0 is the viewer
  function view(st, me) {
    const rot = i => (i - me + st.n) % st.n, at = (arr, k) => arr[(me + k) % st.n], seats = f => Array.from({ length: st.n }, (_, k) => f(k));
    const visibleCard = c => ({ id: c.id, [st.side]: { ...face(st, c) } });
    const hands = seats(k => k ? at(st.hands, k).map(() => ({ id: 'x', hidden: true })) : at(st.hands, k).map(visibleCard));
    return { game: 'l', variant: st.variant, n: st.n, opts: st.opts, scores: seats(k => at(st.scores, k)),
      dealer: rot(st.dealer), turn: rot(st.turn), side: st.side, dir: st.dir, hands, handCounts: seats(k => at(st.hands, k).length), eliminated: seats(k => !!(st.eliminated || [])[(me + k) % st.n]),
      discard: st.discard.map(visibleCard), top: st.discard.length ? visibleCard(st.discard[st.discard.length - 1]) : null, color: st.color,
      draw: st.draw.map(() => ({ id: 'x', hidden: true })), drawCount: st.draw.length, pending: st.pending, pendingKind: st.pendingKind, uno: seats(k => !!st.uno[(me + k) % st.n]),
      winner: st.winner === null ? null : rot(st.winner), result: st.result && { ...st.result, winner: rot(st.result.winner) },
      matchOver: st.matchOver, round: st.round, mustChooseColor: st.mustChooseColor == null ? null : rot(st.mustChooseColor),
      pendingChallenge: st.pendingChallenge && { from: rot(st.pendingChallenge.from), to: rot(st.pendingChallenge.to), k: st.pendingChallenge.k },
      start: st.start && { ...st.start, p: rot(st.start.p) }, voids: seats(k => ({ ...at(st.voids, k) })) };
  }

  return { CSW, csHeur, botMove, COLORS, newMatch, newRound, face, other, top, legal, matches, play, playChecked, drawTurn: (st, p) => { const r = drawTurn(st, p); sweepUno(st); return r; }, passAfterDraw, resolveChallenge, callUno, catchUno, vulnerable, jumpInCards, cardPoints, nextSeat, isWild, isDrawWild, honestDrawWild, takeCards, endRound, fewest, botPlay, botPlayDrawn, botChallenge, botCallsUno, botCatches, botJumpIn, bestColor, makeDeck, view };
})();
if (typeof module !== 'undefined') module.exports = Uno;
