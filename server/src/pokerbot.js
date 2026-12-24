// ===================== POKER BOTS =====================
// Novice: plays by feel – calls too much, rarely raises, never bluffs.
// Average: simulates its winning chances against random hands and compares them with the price of a call.
// Pro: narrows each opponent's possible hands by how they have bet, plays position, bluffs and semi-bluffs, shoves short stacks.
// Cardshark: Pro, plus a running read of each opponent (how often they play and raise) used to tighten or widen their ranges.
const PokerAI = (() => {
  const P = typeof Poker !== 'undefined' ? Poker : require('./poker.js');
  const LEVELS = ['novice', 'average', 'pro', 'cardshark'];
  const CFG = {
    novice: { samples: 0, ranges: false, bluff: 0, semi: 0, loose: 0.12, raiseAt: 0.82, size: 0.5, push: false },
    average: { samples: 120, ranges: false, bluff: 0.03, semi: 0.1, loose: 0.03, raiseAt: 0.42, size: 0.6, push: false },
    pro: { samples: 260, ranges: true, bluff: 0.09, semi: 0.45, loose: 0, raiseAt: 0.36, size: 0.7, push: true },
    cardshark: { samples: 420, ranges: true, model: true, adv: true, board: true, bluff: 0.11, semi: 0.55, loose: 0, raiseAt: 0.34, size: 0.72, push: true }
  };

  // ---- preflop strength (Chen formula) as a percentile 0..1
  function chen(a, b) {
    const hi = Math.max(a.r, b.r), lo = Math.min(a.r, b.r);
    let v = hi === 14 ? 10 : hi === 13 ? 8 : hi === 12 ? 7 : hi === 11 ? 6 : hi / 2;
    if (hi === lo) v = Math.max(5, v * 2);
    if (a.s === b.s) v += 2;
    const gap = hi - lo - 1;
    if (hi !== lo) { v -= gap <= 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5; if (gap <= 1 && hi < 12) v += 1; }
    return Math.ceil(v);
  }
  // fraction of starting hands a Chen score beats (precomputed over all 1326 combos)
  const CHEN_PCT = (() => {
    const d = P.FULL, sc = [];
    for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) sc.push(chen(d[i], d[j]));
    sc.sort((x, y) => x - y);
    const pct = {}; for (let v = -2; v <= 20; v++) { let k = 0; while (k < sc.length && sc[k] < v) k++; pct[v] = k / sc.length; }
    return pct;
  })();
  const pre = (a, b) => CHEN_PCT[Math.max(-2, Math.min(20, chen(a, b)))];

  // ---- five-card draw: which cards to throw (standard play)
  function drawChoice(hand) {
    const sc = P.evaluate(hand), cat = P.category(sc);
    if (cat >= 4) return [];                                         // straight or better: stand pat
    const cnt = {}; hand.forEach(c => cnt[c.r] = (cnt[c.r] || 0) + 1);
    const idxNot = keep => hand.map((c, k) => k).filter(k => !keep(hand[k]));
    if (cat === 3) return idxNot(c => cnt[c.r] === 3);
    if (cat === 2) return idxNot(c => cnt[c.r] === 2);
    // four to a flush
    const bySuit = {}; hand.forEach(c => bySuit[c.s] = (bySuit[c.s] || 0) + 1);
    const fs = Object.keys(bySuit).find(s => bySuit[s] === 4);
    if (fs && cat === 0) return idxNot(c => c.s === fs);
    // four to an open straight
    const rs = [...new Set(hand.map(c => c.r))].sort((a, b) => a - b);
    for (let lo = 2; lo <= 10; lo++) { const need = [lo, lo + 1, lo + 2, lo + 3]; if (need.every(r => rs.includes(r)) && cat === 0) { let used = new Set(); return idxNot(c => { if (need.includes(c.r) && !used.has(c.r)) { used.add(c.r); return true; } return false; }); } }
    if (cat === 1) return idxNot(c => cnt[c.r] === 2);
    // nothing: keep an ace (and draw four) or the two highest cards
    const order = hand.map((c, k) => k).sort((a, b) => hand[b].r - hand[a].r);
    if (hand[order[0]].r === 14) return order.slice(1);
    return order.slice(2);
  }

  // ---- what each opponent has shown this hand: how tight their range is (0 = any two cards)
  function tightness(st, j, model, boardAwareT) {
    const s = st.seats[j]; let t = 0;
    const acts = s.history || [];
    const pre_ = boardAwareT ? (st.seats[j].history || []).slice(0, (st.seats[j].history || []).length - (st.seats[j].post || []).length) : acts;
    for (const a of pre_) {
      if (a === 'raise' || a === 'bet' || a === 'allin') t += a === 'allin' ? 0.45 : 0.3;
      else if (a === 'call') t += 0.12;
    }
    if (model && model[j]) { const m = model[j]; if (m.hands >= 6) { const vpip = m.vp / m.hands, agg = m.raise / Math.max(1, m.vp); t = t * (0.55 + (1 - vpip)) + (agg > 0.6 ? -0.08 : 0); } }
    return Math.max(0, Math.min(0.88, t));
  }

  // how a Hold'em hand fits the board: 0 nothing, 1 a draw, 2 a pair, 3 two pair or better
  function fit(h, board) {
    const v = P.evaluate(h.concat(board)), cat = P.category(v);
    if (cat >= 2) {
      // a pair on the board does not count for the hand
      const bc = P.category(P.evaluate(board.length >= 5 ? board : board.concat([]))), bcat = board.length >= 2 ? bc : 0;
      return cat > bcat ? 3 : 2;
    }
    if (cat === 1) { const pr = h.some(c => board.some(b => b.r === c.r)) || h[0].r === h[1].r; return pr ? 2 : 0; }
    if (board.length < 5) {
      const all = h.concat(board), sc = {}; all.forEach(c => sc[c.s] = (sc[c.s] || 0) + 1);
      if (h.some(c => sc[c.s] >= 4)) return 1;
      const rs = new Set(all.map(c => c.r)); if (rs.has(14)) rs.add(1);
      for (let lo = 1; lo <= 11; lo++) if ([0, 1, 2, 3].every(k => rs.has(lo + k)) && h.some(c => c.r >= lo && c.r <= lo + 3)) return 1;
    }
    return 0;
  }
  // chance a sampled hand fits what the opponent did after the flop
  function postOk(st, j, h, board, loose = 0) {
    const post = st.seats[j].post || []; if (!post.length) return true;
    const aggr = post.filter(a => a === 'bet' || a === 'raise' || a === 'allin').length, calls = post.filter(a => a === 'call').length;
    if (!aggr && !calls) return true;
    const f = fit(h, board);
    if (aggr >= 2) return f >= 3 || (f === 2 && Math.random() < 0.45) || Math.random() < 0.08;
    if (aggr === 1) return f >= 2 || (f === 1 && Math.random() < 0.6) || Math.random() < 0.15;
    if (calls >= 2) return f >= 2 || (f === 1 && Math.random() < 0.5) || Math.random() < 0.1;
    return f >= 1 || Math.random() < 0.3;
  }
  // five-card draw: does a final hand fit the betting after the draw?
  function drawPostOk(st, j, h) {
    const post = (st.seats[j].post || []).filter((a, k, arr) => true);
    const after = st.street === 'bet2' ? post : [];
    if (!after.length) return true;
    const aggr = after.filter(a => a === 'bet' || a === 'raise' || a === 'allin').length, calls = after.filter(a => a === 'call').length;
    const cat = P.category(P.evaluate(h));
    if (aggr >= 2) return cat >= 3 || Math.random() < 0.1;
    if (aggr === 1) return cat >= 2 || (cat === 1 && Math.random() < 0.35) || Math.random() < 0.12;
    if (calls) return cat >= 1 || Math.random() < 0.3;
    return true;
  }
  const vpipOf = (model, j) => model && model[j] && model[j].hands >= 6 ? model[j].vp / model[j].hands : null;
  // ---- winning chances by simulation
  function equity(st, i, samples, useRanges, model, boardAware) {
    const me = st.seats[i], opps = [];
    for (let j = 0; j < st.n; j++) if (j !== i && P.inHand(st, j)) opps.push(j);
    const seen = new Set(me.hand.concat(st.board || []).map(P.key));
    const unseen = P.FULL.filter(c => !seen.has(P.key(c)));
    const tight = opps.map(j => useRanges ? tightness(st, j, model, boardAware && st.variant === 'holdem') : 0);
    let win = 0;
    const draw = st.variant === 'draw', preDraw = draw && (st.street === 'bet1' || st.street === 'draw');
    for (let k = 0; k < samples; k++) {
      const d = unseen.slice(); let p = d.length;
      const take = () => { const r = Math.floor(Math.random() * p); const c = d[r]; d[r] = d[--p]; return c; };
      const hands = [];
      for (let o = 0; o < opps.length; o++) {
        const drew = st.seats[opps[o]].drew;
        let h;
        for (let tries = 0; tries < 12; tries++) {
          h = draw ? [take(), take(), take(), take(), take()] : [take(), take()];
          const last = tries === 11;
          if (!draw) {
            const preOk = tight[o] === 0 || pre(h[0], h[1]) >= tight[o] - 0.1 * Math.random();
            if (last || (preOk && (!boardAware || !st.board.length || postOk(st, opps[o], h, st.board)))) break;
          } else if (!preDraw && drew !== null && drew !== undefined) {
            // after the draw: a hand that would have drawn as many cards as they did, then their new cards
            const dc = drawChoice(h);
            if (dc.length === drew || last) {
              const thrown = dc.map(x => h[x]);
              for (const x of dc) h[x] = take();
              if (last || !boardAware || drawPostOk(st, opps[o], h)) break;
              for (let q = 0; q < h.length; q++) d[p++] = h[q];
              for (const c of thrown) d[p++] = c;
              continue;
            }
          } else {
            const need = tight[o] > 0.5 ? 2 : tight[o] > 0.2 ? 1 : 0;
            if (last || P.category(P.evaluate(h)) >= need || Math.random() < 0.15) { if (preDraw) for (const x of drawChoice(h)) h[x] = take(); break; }
          }
          for (let q = 0; q < h.length; q++) d[p++] = h[q];      // put the cards back and try again
        }
        hands.push(h);
      }
      let mine = me.hand;
      if (preDraw && st.seats[i].drew === null) { mine = mine.slice(); for (const x of drawChoice(mine)) mine[x] = take(); }
      let board = st.board || [];
      if (!draw && board.length < 5) { board = board.slice(); while (board.length < 5) board.push(take()); }
      const my = P.evaluate(draw ? mine : mine.concat(board));
      let best = true, ties = 1;
      for (const h of hands) { const v = P.evaluate(draw ? h : h.concat(board)); if (v > my) { best = false; break; } if (v === my) ties++; }
      if (best) win += 1 / ties;
    }
    return win / samples;
  }

  // a quick feel for the hand, for the Novice
  function feel(st, i) {
    const s = st.seats[i];
    if (st.variant === 'holdem' && !st.board.length) return pre(s.hand[0], s.hand[1]);
    const v = P.evaluate(st.variant === 'holdem' ? s.hand.concat(st.board) : s.hand), cat = P.category(v);
    return Math.min(0.98, [0.22, 0.5, 0.72, 0.82, 0.88, 0.9, 0.95, 0.98, 0.99][cat] + Math.random() * 0.1);
  }

  // ---- the decision
  function decide(st, i, level, model) {
    const c = CFG[level] || CFG.average, s = st.seats[i];
    const o = P.options(st, i), toCall = o.call || 0, potNow = P.pot(st);
    const opps = st.seats.filter((x, j) => j !== i && P.inHand(st, j)).length;
    const bb = st.bb, stackBB = (s.chips + s.bet) / bb;
    const preflop = st.street === 'pre' || st.street === 'bet1';
    let e = c.samples ? equity(st, i, c.samples, c.ranges, c.model ? model : null, c.board) : feel(st, i);
    const fair = 1 / (opps + 1);
    // relative strength: 0 = as weak as an average hand would be, 1 = certain winner
    const rel = (e - fair) / (1 - fair);
    const potOdds = toCall / (potNow + toCall);
    const raiseTo = mult => {
      if (o.minTo === undefined) return null;
      const limpers = st.seats.filter((x, j) => j !== i && j !== st.bbSeat && P.inHand(st, j) && x.bet >= bb).length;
      let to = preflop && st.currentBet <= bb ? bb * (2.5 + limpers) : st.currentBet + (potNow + toCall) * mult;
      if (st.currentBet > bb && preflop) to = st.currentBet * 3;
      to = Math.max(o.minTo, Math.min(o.maxTo, Math.round(to / (bb / 2)) * (bb / 2)));
      if (o.maxTo - to < potNow * 0.35 || to > o.maxTo * 0.6) to = o.maxTo;   // nothing worth keeping behind
      return { a: 'raise', to };
    };
    const call = () => ({ a: o.check ? 'check' : 'call' });
    const fold = () => o.check ? { a: 'check' } : { a: 'fold' };
    // Cardshark, Hold'em before the flop: opening ranges by position, 3-bets and calls by hand rank
    const tableV = (() => { const vs = st.seats.map((x, j) => j).filter(j => j !== i && P.inHand(st, j)).map(j => vpipOf(model, j)).filter(v => v !== null); return vs.length ? vs.reduce((x, y) => x + y, 0) / vs.length : null; })();
    if (c.adv && st.street === 'pre' && stackBB > 11 && !(tableV !== null && tableV > 0.45)) {
      const pct = pre(s.hand[0], s.hand[1]);
      const behind = st.seats.filter((x, j) => j !== i && P.inHand(st, j) && !x.acted && !x.allin).length;
      const unraised = st.currentBet <= bb;
      if (unraised) {
        let open = behind >= 4 ? 0.16 : behind === 3 ? 0.2 : behind === 2 ? 0.27 : behind === 1 ? 0.4 : 0.5;
        if (pct >= 1 - open && o.minTo !== undefined) return raiseTo(0);
        return o.check ? { a: 'check' } : fold();
      }
      // facing a raise: how loose is the raiser?
      const r = st.lastRaiser, m = model && model[r];
      const loose = m && m.hands >= 8 ? Math.max(0, m.raise / m.hands - 0.25) : 0;
      const big = toCall > s.chips * 0.4;
      if (pct >= 0.95 - loose * 0.3 && o.minTo !== undefined && !big) return raiseTo(0);
      if (big) return e > potOdds + 0.04 ? call() : fold();
      if (pct >= 0.8 - loose * 0.4 && toCall <= (s.chips + s.bet) * 0.15) return call();
      if (o.check) return { a: 'check' };
      return fold();
    }
    // Cardshark: continuation bet on the flop after raising before it
    if (c.adv && st.variant === 'holdem' && st.street === 'flop' && toCall === 0 && st.lastRaiser === i && opps <= 2 && o.minTo !== undefined && (rel > 0.05 || Math.random() < 0.65)) return raiseTo(0.5);
    // short stack (Pro and up): all in or fold
    if (c.push && stackBB <= 11 && o.minTo !== undefined) {
      const need = preflop ? 0.28 + 0.05 * opps - (stackBB < 6 ? 0.12 : 0) : 0.45;
      if (rel >= need - 0.25 * (toCall === 0 ? 1 : 0) || e > Math.max(0.5, potOdds + 0.05) && toCall >= s.chips * 0.5) return { a: 'raise', to: o.maxTo };
      if (toCall > 0 && e > potOdds * 1.05 && toCall < s.chips * 0.25) return call();
      return fold();
    }
    // Cardshark: how loose is the table? bluff less and bet bigger against players who call a lot
    let bluffK = 1, sizeK = 0;
    if (c.model && model) {
      const vs = st.seats.map((x, j) => j).filter(j => j !== i && P.inHand(st, j) && model[j] && model[j].hands >= 6).map(j => model[j].vp / model[j].hands);
      if (vs.length) { const v = vs.reduce((x, y) => x + y, 0) / vs.length; if (v > 0.45) { bluffK = 0.3; sizeK = 0.25; } else if (v < 0.22) { bluffK = 1.5; sizeK = -0.1; } }
    }
    // value raise
    if (rel > c.raiseAt + (toCall > 0 ? 0.08 : 0) && o.minTo !== undefined) {
      if (level === 'novice' && Math.random() < 0.5) return call();
      return raiseTo((rel > 0.75 ? c.size + 0.25 : c.size) + sizeK) || call();
    }
    // semi-bluff with a draw (Hold'em flop/turn): decent equity but not ahead
    if (st.variant === 'holdem' && (st.street === 'flop' || st.street === 'turn') && e > 0.3 && rel < c.raiseAt && Math.random() < c.semi * 0.5 * bluffK && o.minTo !== undefined && opps <= 2) return raiseTo(0.6) || call();
    // bluff when checked to with few opponents
    const lateStreet = st.street === 'turn' || st.street === 'river' || st.street === 'bet2';
    if (toCall === 0 && o.minTo !== undefined && opps <= 2 && !preflop && Math.random() < c.bluff * bluffK * (opps === 1 ? 1.6 : 1) * (lateStreet ? c.lateBluff || 1 : 1)) return raiseTo(c.bluffSize || 0.55);
    if (toCall === 0) return { a: 'check' };
    // call when the price is right (a little implied value for draws before the river)
    const implied = st.variant === 'holdem' && (st.street === 'flop' || st.street === 'turn') ? 0.03 : 0;
    if (e + implied + c.loose >= potOdds) return call();
    if (level === 'novice' && Math.random() < 0.12) return call();
    return fold();
  }
  // five-card draw: which cards to throw
  function discards(st, i, level) {
    const h = st.seats[i].hand;
    if (level === 'novice') { const d = drawChoice(h); if (Math.random() < 0.25) { const k = Math.floor(Math.random() * 3); return [0, 1, 2, 3, 4].sort(() => Math.random() - 0.5).slice(0, k); } return d; }
    // strong players sometimes stand pat or draw one on a bluff
    if ((level === 'pro' || level === 'cardshark') && P.category(P.evaluate(h)) === 0 && Math.random() < 0.06) return [];
    return drawChoice(h);
  }
  // per-opponent read kept across hands (Cardshark)
  function observe(model, st, j, a, preflop) {
    const m = model[j] = model[j] || { hands: 0, vp: 0, raise: 0, seen: -1 };
    if (m.seen !== st.handNo) { m.seen = st.handNo; m.hands++; m.vpThis = false; }
    if (preflop && (a === 'call' || a === 'raise' || a === 'allin' || a === 'bet') && !m.vpThis) { m.vp++; m.vpThis = true; }
    if (a === 'raise' || a === 'bet' || a === 'allin') m.raise++;
  }
  return { LEVELS, CFG, decide, discards, drawChoice, equity, pre, chen, observe };
})();
if (typeof module !== 'undefined') module.exports = PokerAI;
