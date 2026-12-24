// ===================== ŠNAPS (Croatian 66 / Austrian Schnapsen, 2 players) =====================
// 20 German-suited cards (the Hungarian pack's A X K O U in four suits). Card points: A 11, X 10, K 4, O (over) 3, U (under) 2; 120 in all.
// Deal: 5 cards each, the next card face up under the stock shows trumps; the stock is the other 9 cards. The dealer changes every deal (the
// first dealer is drawn at random), and the dealer's opponent leads the first trick.
// While the stock is open: any card may be played; the winner of a trick draws the top card, then the loser (the last draw takes the face-up trump).
// The player on lead may first: exchange the trump under (U) for the face-up trump, and/or close the stock (at least 2 cards left in it).
// A king + over of one suit (a marriage) is shown when one of them is led: 20, or 40 in trumps. It counts once its owner has won a trick.
// Once the stock is closed or used up: follow suit and win the trick if you can; with no card of the suit led, trump if you can.
// A player with 66 or more ends the deal ("66!"): 3 game points if the opponent has no trick, 2 if the opponent has under 33 points, else 1.
// The closer is scored by the opponent's tricks and points when the stock was closed; a closer who does not make 66 (or is beaten to it) gives
// the opponent 2 game points, or 3 if the opponent had no trick at the time of closing. When the stock ran out and nobody made 66, the winner
// of the last trick scores 1. A false claim (option: claims by hand) gives the opponent 2, or 3 if the opponent has no trick. 7 game points win.
// Pure module (no I/O): the server and the app both run it.
const Snaps = (() => {
  const RANKS = ['U', 'O', 'K', '10', 'A'];
  const RK = { U: 0, O: 1, K: 2, '10': 3, A: 4 };
  const PT = { U: 2, O: 3, K: 4, '10': 10, A: 11 };
  const other = s => 1 - s;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const makeDeck = () => { const d = []; for (let s = 0; s < 4; s++) for (const r of RANKS) d.push({ id: s + r, s, r }); return d; };
  const CARD = {}; for (const c of makeDeck()) CARD[c.id] = c;
  const fail = rule => { const e = new Error(rule); e.rule = rule; throw e; };
  const sortCards = (a, b) => a.s - b.s || RK[b.r] - RK[a.r];

  // ---------------------------------------------------------------- options
  const SCHEMA = [
    { k: 'target', vals: [7, 11], def: 7 },
    { k: 'claim', vals: ['auto', 'manual'], def: 'auto' },
  ];
  function cleanOpts(raw) {
    raw = raw && typeof raw === 'object' ? raw : {}; const o = {};
    for (const f of SCHEMA) { const v = raw[f.k], m = f.vals.find(x => String(x) === String(v)); o[f.k] = m === undefined ? f.def : m; }
    return o;
  }

  // ---------------------------------------------------------------- state
  function newMatch(opts) {
    return { game: 'n', n: 2, opts: cleanOpts(opts), deal: 0, dealer: 0, scores: [0, 0], matchOver: false, winner: -1, result: null, phase: 'play', turn: 0, hands: null };
  }
  function newDeal(st) {
    st.deal++; if (st.deal > 1) st.dealer = other(st.dealer);
    const d = shuffle(makeDeck()), fh = other(st.dealer);
    const hands = [[], []]; hands[fh] = d.splice(0, 3); hands[st.dealer] = d.splice(0, 3);
    const tc = d.splice(0, 1)[0]; hands[fh].push(...d.splice(0, 2)); hands[st.dealer].push(...d.splice(0, 2));
    for (const h of hands) h.sort(sortCards);
    Object.assign(st, { phase: 'play', hands, stock: d, trumpCard: tc, trump: tc.s, closed: null, trick: [], leader: fh, turn: fh,
      won: [0, 0], pts: [0, 0], mpts: [0, 0], pend: [0, 0], decl: [], shown: [[], []], voids: [{}, {}], played: [], last: null, lastWin: -1, result: null });
  }
  const stockN = st => st.stock.length + (st.trumpCard ? 1 : 0);
  const strict = st => !!st.closed || stockN(st) === 0;
  const total = (st, s) => st.pts[s] + st.mpts[s];
  const onLead = (st, s) => st.turn === s && !st.trick.length && !st.result;
  const canSwap = (st, s) => onLead(st, s) && !st.closed && !!st.trumpCard && st.stock.length >= 1 && st.hands[s].some(c => c.s === st.trump && c.r === 'U');
  const canClose = (st, s) => onLead(st, s) && !st.closed && stockN(st) >= 2;
  const canClaim = (st, s) => st.opts.claim === 'manual' && st.turn === s && !st.result;
  const partnerOf = (hand, c) => (c.r === 'K' || c.r === 'O') ? hand.find(x => x.s === c.s && x.r === (c.r === 'K' ? 'O' : 'K')) : null;

  // ---------------------------------------------------------------- play rules
  function legalPlays(st, seat) {
    const hand = st.hands[seat];
    if (!st.trick.length || !strict(st)) return hand.slice();
    const lc = st.trick[0].card, same = hand.filter(c => c.s === lc.s);
    if (same.length) { const hi = same.filter(c => RK[c.r] > RK[lc.r]); return hi.length ? hi : same; }
    const tr = hand.filter(c => c.s === st.trump);
    return tr.length ? tr : hand.slice();
  }
  const beats = (a, b, T) => a.s === b.s ? RK[a.r] > RK[b.r] : a.s === T;
  const trickWinner = (trick, T) => beats(trick[1].card, trick[0].card, T) ? trick[1].seat : trick[0].seat;

  function drawOne(st, s) {
    if (st.stock.length) { const c = st.stock.shift(); st.hands[s].push(c); return c; }
    const c = st.trumpCard; st.trumpCard = null; st.hands[s].push(c); st.shown[s].push(c.id); return c;
  }
  // one card into the state (the real game and the bots' simulations); a led king or over with its partner in hand is a marriage
  function applyPlay(st, seat, card) {
    const hand = st.hands[seat]; let decl = null;
    if (!st.trick.length) {
      const p = partnerOf(hand, card);
      if (p) {
        decl = { seat, suit: card.s, pts: card.s === st.trump ? 40 : 20 }; st.decl.push(decl);
        if (st.won[seat]) st.mpts[seat] += decl.pts; else st.pend[seat] += decl.pts;
        if (!st.shown[seat].includes(p.id)) st.shown[seat].push(p.id);
      }
    } else if (strict(st)) {
      const lead = st.trick[0].card.s;
      if (card.s !== lead) { st.voids[seat][lead] = true; if (card.s !== st.trump) st.voids[seat][st.trump] = true; }
    }
    hand.splice(hand.findIndex(c => c.id === card.id), 1);
    const si = st.shown[seat].indexOf(card.id); if (si >= 0) st.shown[seat].splice(si, 1);
    st.trick.push({ seat, card }); st.played.push(card.id);
    if (st.trick.length < 2) { st.turn = other(seat); return { decl, trick: null }; }
    const w = trickWinner(st.trick, st.trump), tr = st.trick;
    st.won[w]++; st.pts[w] += PT[tr[0].card.r] + PT[tr[1].card.r];
    if (st.pend[w]) { st.mpts[w] += st.pend[w]; st.pend[w] = 0; }
    st.last = { winner: w, trick: tr.map(x => ({ seat: x.seat, card: x.card })) };
    st.trick = []; st.leader = w; st.turn = w;
    let trumpTo = null, drew = false;
    if (!st.closed && stockN(st)) { drew = true; drawOne(st, w); if (!st.stock.length && st.trumpCard) trumpTo = other(w); drawOne(st, other(w)); for (const h of st.hands) h.sort(sortCards); }
    if (!st.hands[0].length && !st.hands[1].length) st.lastWin = w;
    return { decl, trick: { winner: w, drew, trumpTo } };
  }

  // ---------------------------------------------------------------- scoring
  function finishDeal(st, winner, game, why) {
    st.phase = 'done'; st.turn = -1;
    st.result = { winner, game, why, pts: [total(st, 0), total(st, 1)], won: st.won.slice(), closedBy: st.closed ? st.closed.by : -1, decl: st.decl.slice() };
    st.scores[winner] += game;
    if (st.scores[winner] >= st.opts.target) { st.matchOver = true; st.winner = winner; }
  }
  const gameFor = (won, pts) => won === 0 ? 3 : pts < 33 ? 2 : 1;
  function claim(st, c) {
    const o = other(c), k = st.closed;
    if (total(st, c) < 66) return finishDeal(st, o, st.won[o] === 0 ? 3 : 2, 'false');
    if (k && k.by === o) return finishDeal(st, c, k.oppWon === 0 ? 3 : 2, 'closeFail');
    if (k && k.by === c) return finishDeal(st, c, gameFor(k.oppWon, k.oppPts), 'close');
    finishDeal(st, c, gameFor(st.won[o], total(st, o)), 'claim');
  }
  function endOfCards(st) {
    const w = st.lastWin, k = st.closed;
    if (total(st, w) >= 66) return claim(st, w);
    if (k) return finishDeal(st, other(k.by), k.oppWon === 0 ? 3 : 2, 'closeFail');
    finishDeal(st, w, 1, 'last');
  }
  // a card played, then the end checks; auto: a player who reaches 66 says so at once (bots always count right)
  function playCard(st, seat, card, auto) {
    const r = applyPlay(st, seat, card);
    if (auto && r.decl && st.won[seat] && total(st, seat) >= 66) claim(st, seat);
    else if (r.trick && auto && total(st, r.trick.winner) >= 66) claim(st, r.trick.winner);
    else if (r.trick && !st.hands[0].length && !st.hands[1].length) endOfCards(st);
    return r;
  }

  // ---------------------------------------------------------------- one action
  function act(st, seat, a) {
    if (st.result || seat !== st.turn) fail('turn');
    const kind = a && (a.act || a.action);
    if (kind === 'swap') {
      if (!canSwap(st, seat)) fail('swap');
      const h = st.hands[seat], j = h.find(c => c.s === st.trump && c.r === 'U'), up = st.trumpCard;
      h.splice(h.indexOf(j), 1); h.push(up); h.sort(sortCards); st.shown[seat].push(up.id); st.trumpCard = j;
      return { act: 'swap', card: up, jack: j };
    }
    if (kind === 'close') {
      if (!canClose(st, seat)) fail('close');
      st.closed = { by: seat, oppWon: st.won[other(seat)], oppPts: total(st, other(seat)) };
      return { act: 'close' };
    }
    if (kind === 'claim') {
      if (!canClaim(st, seat)) fail('bad');
      claim(st, seat); return { act: 'claim' };
    }
    if (kind === 'play') {
      const card = st.hands[seat].find(c => c.id === a.card); if (!card) fail('bad');
      if (!legalPlays(st, seat).some(c => c.id === card.id)) fail('follow');
      const r = playCard(st, seat, card, st.opts.claim !== 'manual');
      return { act: 'play', card, decl: r.decl, trick: r.trick };
    }
    fail('bad');
  }

  // ---------------------------------------------------------------- bots
  const LV = { novice: { w: 0, rnd: 0.35 }, average: { w: 0, rnd: 0 }, pro: { w: 16, solve: false }, cardshark: { w: 40, solve: true } };
  const lvOf = lv => LV[lv] || LV.average;
  const fork = st => ({ ...st, hands: st.hands.map(h => h.slice()), stock: st.stock.slice(), trick: st.trick.slice(), won: st.won.slice(), pts: st.pts.slice(),
    mpts: st.mpts.slice(), pend: st.pend.slice(), decl: st.decl.slice(), shown: st.shown.map(x => x.slice()), voids: st.voids.map(v => ({ ...v })), played: st.played.slice(),
    scores: st.scores.slice(), result: null, opts: st.opts });

  // the highest card of its suit still out (cards played, in my hand, or the trump card turned down under a closed stock are gone)
  function master(st, me, c) {
    const gone = id => st.played.includes(id) || st.hands[me].some(x => x.id === id) || (st.closed && st.trumpCard && st.trumpCard.id === id);
    return RANKS.filter(r => RK[r] > RK[c.r]).every(r => gone(c.s + r));
  }
  // heuristic card choice: reads only my own hand and what is public
  function hPlay(st, me) {
    const L = legalPlays(st, me); if (L.length === 1) return L[0];
    const T = st.trump, hand = st.hands[me], tr = st.trick, sp = strict(st), isT = c => c.s === T, v = c => PT[c.r];
    const mar = c => !!partnerOf(hand, c);
    const minBy = (a, f) => a.reduce((x, y) => f(y) < f(x) ? y : x), maxBy = (a, f) => minBy(a, c => -f(c));
    const cost = c => v(c) + (isT(c) ? 12 + RK[c.r] : 0) + (mar(c) ? 15 : 0);
    if (!tr.length) {
      const m = L.filter(c => c.r === 'O' && mar(c)); if (m.length) return maxBy(m, c => isT(c) ? 1 : 0);
      if (sp) {
        const ms = L.filter(c => master(st, me, c));
        if (ms.length) { const tm = ms.filter(isT); return tm.length && hand.filter(isT).length >= 2 ? maxBy(tm, v) : maxBy(ms, c => v(c) - (isT(c) ? 20 : 0)); }
        return minBy(L, cost);
      }
      const aceOut = s => !st.played.includes(s + 'A') && !hand.some(c => c.id === s + 'A');
      return minBy(L, c => cost(c) + (c.r === '10' && aceOut(c.s) ? 8 : 0));
    }
    const lc = tr[0].card, win = L.filter(c => beats(c, lc, T)), lose = L.filter(c => !beats(c, lc, T));
    if (sp) {
      if (win.length) return minBy(win, c => RK[c.r] + (isT(c) ? 10 : 0));
      return minBy(lose, cost);
    }
    if (win.length) {
      const same = win.filter(c => c.s === lc.s && !mar(c)); if (same.length) return maxBy(same, v);
      const tw = win.filter(c => isT(c) && !mar(c));
      if (v(lc) >= 10 && tw.length) return minBy(tw, c => RK[c.r]);
    }
    const ls = lose.filter(c => !mar(c));
    return minBy(ls.length ? ls : L, cost);
  }

  // a full deal consistent with what `me` has seen: the opponent's unseen cards and the stock's order dealt at random
  function makeWorld(st, me) {
    const o = other(me), w = fork(st), oh = st.hands[o];
    const known = new Set(st.hands[me].map(c => c.id).concat(st.played));
    if (st.trumpCard) known.add(st.trumpCard.id);
    const sure = st.shown[o].filter(id => oh.some(c => c.id === id)); for (const id of sure) known.add(id);
    const pool = shuffle(makeDeck().filter(c => !known.has(c.id))), need = oh.length - sure.length;
    const hand = sure.map(id => CARD[id]), rest = [];
    for (const c of pool) { if (hand.length < sure.length + need && !st.voids[o][c.s]) hand.push(c); else rest.push(c); }
    while (hand.length < oh.length) hand.push(rest.shift());
    w.hands[o] = hand.sort(sortCards); w.stock = rest.slice(0, st.stock.length);
    return w;
  }
  const outVal = (st, me) => (st.result.winner === me ? 1 : -1) * st.result.game + (total(st, me) - total(st, other(me))) * 0.002;
  // perfect play once nothing is hidden (stock closed or used up, every card known in this world)
  function solve(st, me, alpha = -1e9, beta = 1e9) {
    if (st.result) return outVal(st, me);
    const s = st.turn, L = legalPlays(st, s), mx = s === me;
    let best = mx ? -1e9 : 1e9;
    for (const c of L) {
      const x = fork(st); playCard(x, s, x.hands[s].find(y => y.id === c.id), true);
      const val = solve(x, me, alpha, beta);
      if (mx) { if (val > best) best = val; if (best > alpha) alpha = best; } else { if (val < best) best = val; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  }
  function playout(st, me, exact) {
    while (!st.result) {
      if (exact && strict(st)) return solve(st, me);
      const s = st.turn; if (canSwap(st, s)) act(st, s, { act: 'swap' });
      playCard(st, s, hPlay(st, s), true);
    }
    return outVal(st, me);
  }
  // sampled deals: every card (and closing first, then every card) played out; returns the best move
  function mcMove(st, me, P) {
    const L = legalPlays(st, me), cl = canClose(st, me), cands = L.map(c => ({ c, close: false, v: 0 }));
    if (cl) for (const c of L) cands.push({ c, close: true, v: 0 });
    if (cands.length === 1) return cands[0];
    for (let i = 0; i < P.w; i++) {
      const w = makeWorld(st, me);
      for (const k of cands) {
        const x = fork(w); if (k.close) x.closed = { by: me, oppWon: x.won[other(me)], oppPts: total(x, other(me)) };
        playCard(x, me, x.hands[me].find(y => y.id === k.c.id), true);
        k.v += playout(x, me, P.solve);
      }
    }
    const h = hPlay(st, me); let best = cands.find(k => !k.close && k.c.id === h.id);
    for (const k of cands) if (k.v > best.v + 1e-9) best = k;
    return best;
  }
  function bot(st, me, lv) {
    const P = lvOf(lv);
    if (canClaim(st, me) && total(st, me) >= 66) return { act: 'claim' };
    if (canSwap(st, me)) return { act: 'swap' };
    if (P.rnd && Math.random() < P.rnd) { const L = legalPlays(st, me); return { act: 'play', card: L[Math.floor(Math.random() * L.length)].id }; }
    if (!P.w) return { act: 'play', card: hPlay(st, me).id };
    const m = mcMove(st, me, P);
    return m.close ? { act: 'close' } : { act: 'play', card: m.c.id };
  }

  // ---------------------------------------------------------------- views (every player sits at seat 0 on their own screen)
  const rel = (s, me) => s === null || s === undefined || s < 0 ? s : (s + 2 - me) % 2;
  const perm = (a, me) => Array.isArray(a) ? [a[me], a[other(me)]] : a;
  function view(st, me) {
    const o = other(me), mine = st.turn === me && st.hands;
    return {
      game: 'n', n: 2, opts: st.opts, deal: st.deal, dealer: rel(st.dealer, me), phase: st.phase,
      hand: st.hands && st.hands[me] ? st.hands[me].slice() : [], counts: st.hands ? perm(st.hands.map(h => h.length), me) : [0, 0],
      stockN: st.stock ? st.stock.length : 0, trumpCard: st.trumpCard || null, trump: st.trump === undefined ? null : st.trump,
      closed: st.closed ? { by: rel(st.closed.by, me) } : null, strict: !!st.hands && strict(st),
      trick: (st.trick || []).map(x => ({ seat: rel(x.seat, me), card: x.card })), won: perm(st.won || [0, 0], me), scores: perm(st.scores, me),
      leader: rel(st.leader, me), decl: (st.decl || []).map(m => ({ ...m, seat: rel(m.seat, me) })),
      my: st.hands && st.opts.claim !== 'manual' ? total(st, me) : null, myPend: st.pend ? st.pend[me] : 0,
      can: mine ? { swap: canSwap(st, me), close: canClose(st, me), claim: canClaim(st, me) } : { swap: false, close: false, claim: false },
      last: st.last ? { winner: rel(st.last.winner, me), trick: st.last.trick.map(x => ({ seat: rel(x.seat, me), card: x.card })) } : null,
      oppShown: st.shown ? st.shown[o].slice() : [],
    };
  }
  function rotEvent(ev, me) {
    const r = { ...ev };
    for (const k of ['seat', 'winner', 'trumpTo']) if (typeof r[k] === 'number' && r[k] >= 0) r[k] = rel(r[k], me);
    if (r.decl) r.decl = { ...r.decl, seat: rel(r.decl.seat, me) };
    if (r.result) { const x = { ...r.result }; for (const k of ['pts', 'won']) x[k] = perm(x[k], me); x.winner = rel(x.winner, me); x.closedBy = rel(x.closedBy, me); x.decl = (x.decl || []).map(m => ({ ...m, seat: rel(m.seat, me) })); r.result = x; }
    if (Array.isArray(r.scores)) r.scores = perm(r.scores, me);
    return r;
  }

  // ---------------------------------------------------------------- the match loop (same flow offline and online)
  async function run(h) {
    let st, cont = null;
    if (h.saved) { st = h.st = JSON.parse(h.saved.st); cont = h.saved.at === 'turn' ? 'turn' : null; h.saved = null; }
    else { st = h.st = newMatch(h.opts); st.dealer = Math.floor(Math.random() * 2); }
    while (true) {
      if (cont === null) { newDeal(st); h.turn = null; h.emit({ k: 'deal', deal: st.deal }); await h.io.sleep(800); }
      cont = null;
      while (!st.result) {
        const seat = st.turn; h.turn = seat;
        h.emit({ k: 'turn', seat }); await h.checkpoint('turn');
        const req = { kind: 'play', swap: canSwap(st, seat), close: canClose(st, seat), claim: canClaim(st, seat) };
        const botMove = () => bot(st, seat, h.io.level(seat) || 'average');
        let a = await h.getAction(seat, req, botMove), r;
        try { r = act(st, seat, a); }
        catch (e) {
          if (h.fromHuman) { h.io.send(seat, { t: 'reject', rule: String(e && e.rule || 'bad') }); continue; }
          a = botMove(); r = act(st, seat, a);
        }
        if (r.act === 'play') {
          h.emit({ k: 'play', seat, card: r.card, decl: r.decl });
          if (r.trick) { await h.io.sleep(900); h.emit({ k: 'trick', winner: r.trick.winner, drew: r.trick.drew, trumpTo: r.trick.trumpTo }); await h.io.sleep(r.trick.trumpTo !== null ? 900 : 300); }
          else await h.io.sleep(r.decl ? 900 : 350);
        } else {
          h.emit({ k: 'act', seat, act: r.act, card: r.card || null, jack: r.jack || null });
          await h.io.sleep(r.act === 'claim' ? 300 : 700);
        }
      }
      h.turn = null;
      h.emit({ k: 'handEnd', result: st.result, scores: st.scores.slice(), deal: st.deal, over: st.matchOver });
      if (st.matchOver) { h.emit({ k: 'matchEnd', winner: st.winner, scores: st.scores.slice() }); return st.winner; }
      await h.checkpoint('handEnd');
      await h.io.waitNext(15000);
    }
  }

  return { SCHEMA, cleanOpts, makeDeck, sortCards, newMatch, newDeal, act, bot, view, rotEvent, run, legalPlays, trickWinner, canSwap, canClose, canClaim, total, strict, hPlay, playCard, PT, RK };
})();
if (typeof module !== 'undefined') module.exports = Snaps;
