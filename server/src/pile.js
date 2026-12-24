// ===================== WAR and SLAPJACK (2–4 players, French 52-card deck): rules, bots, views and the online match loop =====================
// War (Rat): the deck is dealt out face down. Everyone turns up the top card of their pile; the highest card (ace high) takes all of
// them to the bottom of its pile. A tie for highest is a war: the tied players put 1 or 3 cards face down (option) and turn up another;
// the highest of those takes everything on the table. A player short of cards keeps one for the face-up card, and with none left their
// last face-up card stands. A player with no cards is out; the last player with cards wins (option: after 100 or 50 rounds, most cards wins).
// Slapjack: the deck is dealt out face down. In turn (starting left of the dealer) each player turns the top card of their pile onto the
// centre pile. When a jack shows (option: also two cards of the same rank in a row), the first player to slap the pile takes it all to the
// bottom of their pile and plays next. Slapping anything else costs a card, given to the player who turned the top card. A player with no
// cards stays in until the next jack: slap it first to get back in, or go out. The last player in wins.
// The first dealer is drawn at random; the deal moves one seat to the left every new game.
// Pure module (no I/O): the server and the app both run it. Online, Slapjack's slap race is judged by each player's own reaction time
// (measured on their phone from the moment the card showed), checked against the time the slap took to reach the server.
const Pile = (() => {
  // ---------------------------------------------------------------- shared
  const SUITS = ['S', 'H', 'D', 'C'], RN = { 11: 'j', 12: 'q', 13: 'k', 14: 'a' };
  const key = c => c.s + (RN[c.r] || c.r);
  const makeDeck = () => { const d = []; for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push({ s, r }); return d; };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // one card at a time, starting with the player left of the dealer (piles: index 0 is the top card)
  function dealOut(n, dealer) { const d = shuffle(makeDeck()), piles = Array.from({ length: n }, () => []); let s = (dealer + 1) % n; for (const c of d) { piles[s].push(c); s = (s + 1) % n; } return piles; }

  // ---------------------------------------------------------------- War rules (pure)
  const War = {
    cleanOpts(o) { o = o || {}; return { players: [2, 3, 4].includes(+o.players) ? +o.players : 2, down: +o.down === 1 ? 1 : 3, len: [100, 50].includes(+o.len) ? +o.len : 0 }; },
    newMatch(opts, dealer) {
      opts = War.cleanOpts(opts); const n = opts.players;
      return { g: 'w', n, opts, dealer, piles: dealOut(n, dealer), table: Array.from({ length: n }, () => []), cont: null, round: 0, out: Array(n).fill(false), over: false, winner: -1, last: null };
    },
    alive: st => st.piles.map((p, s) => s).filter(s => !st.out[s]),
    upCard: (st, s) => { const t = st.table[s]; for (let i = t.length - 1; i >= 0; i--) if (t[i].up) return t[i].c; return null; },
    // everyone in the battle turns up a card; in a war, the tied players first put cards face down
    flip(st) {
      const war = !!st.cont, who = st.cont || War.alive(st);
      if (!war) st.round++;
      for (const s of who) {
        const p = st.piles[s];
        if (war) { const k = Math.min(st.opts.down, Math.max(0, p.length - 1)); for (let i = 0; i < k; i++) st.table[s].push({ c: p.shift(), up: false }); }
        if (p.length) st.table[s].push({ c: p.shift(), up: true });
      }
      st.cont = who;
      return { war, who };
    },
    // the highest card takes the table; a tie starts (or continues) a war
    resolve(st) {
      const who = st.cont, val = s => (War.upCard(st, s) || { r: 0 }).r, hi = Math.max(...who.map(val));
      let tied = who.filter(s => val(s) === hi);
      if (tied.length > 1 && tied.some(s => st.piles[s].length)) {
        // a tied player with no cards left keeps their face-up card; if every tied player is out of cards, the war is drawn by lot
        st.cont = tied; return { war: true, tied };
      }
      const w = tied[Math.floor(Math.random() * tied.length)], cards = [];
      for (const t of st.table) for (const x of t) cards.push(x.c);
      st.piles[w].push(...shuffle(cards));
      st.table = st.table.map(() => []); st.cont = null; st.last = { winner: w, n: cards.length };
      for (let s = 0; s < st.n; s++) if (!st.piles[s].length) st.out[s] = true;
      const alive = War.alive(st);
      if (alive.length === 1) { st.over = true; st.winner = alive[0]; }
      else if (st.opts.len && st.round >= st.opts.len) {
        const most = Math.max(...st.piles.map(p => p.length)), top = st.piles.map((p, s) => s).filter(s => st.piles[s].length === most);
        st.over = true; st.winner = top.length === 1 ? top[0] : -1;
      }
      return { war: false, winner: w, n: cards.length };
    },
  };

  // ---------------------------------------------------------------- Slapjack rules (pure)
  const LEVELS = ['novice', 'average', 'pro', 'cardshark'];
  // bot reaction time to a slappable card (ms) and how often a bot slaps a queen or king by mistake
  const BOT = { novice: { lo: 950, hi: 1500, miss: 0.12 }, average: { lo: 680, hi: 1050, miss: 0.05 }, pro: { lo: 420, hi: 650, miss: 0.015 }, cardshark: { lo: 270, hi: 430, miss: 0 } };
  const Slap = {
    cleanOpts(o) { o = o || {}; return { players: [2, 3, 4].includes(+o.players) ? +o.players : 2, pairs: o.pairs === 'on' || o.pairs === true ? 'on' : 'off' }; },
    newMatch(opts, dealer) {
      opts = Slap.cleanOpts(opts); const n = opts.players;
      return { g: 'j', n, opts, dealer, piles: dealOut(n, dealer), center: [], turn: (dealer + 1) % n, out: Array(n).fill(false), over: false, winner: -1, seq: 0 };
    },
    nextTurn(st, s) { for (let i = 1; i <= st.n; i++) { const t = (s + i) % st.n; if (!st.out[t] && st.piles[t].length) return t; } return -1; },
    slappable(st) {
      const c = st.center, a = c[c.length - 1], b = c[c.length - 2];
      return !!a && (a.c.r === 11 || (st.opts.pairs === 'on' && !!b && b.c.r === a.c.r));
    },
    flip(st, s) {
      const c = st.piles[s].shift(); st.center.push({ c, by: s, rot: Math.round(Math.random() * 36 - 18) }); st.seq++;
      st.turn = Slap.nextTurn(st, s); if (st.turn < 0 && !st.out[s] && st.piles[s].length) st.turn = s;
      return c;
    },
    endCheck(st) { const alive = st.piles.map((p, s) => s).filter(s => !st.out[s]); if (alive.length === 1) { st.over = true; st.winner = alive[0]; } },
    slap(st, s) {
      if (st.over || st.out[s] || !st.center.length) return null;
      if (Slap.slappable(st)) {
        const cards = st.center.map(x => x.c); st.center = []; st.piles[s].push(...shuffle(cards)); st.seq++;
        for (let t = 0; t < st.n; t++) if (t !== s && !st.out[t] && !st.piles[t].length) st.out[t] = true;   // missed the jack with no cards
        st.turn = s; Slap.endCheck(st);
        return { ok: true, n: cards.length };
      }
      const top = st.center[st.center.length - 1];
      if (!st.piles[s].length) { st.out[s] = true; Slap.endCheck(st); if (st.turn === s || st.turn < 0) st.turn = Slap.nextTurn(st, s); return { ok: false, out: true }; }
      const c = st.piles[s].shift(), to = top.by;
      if (to === s || st.out[to]) st.center.unshift({ c, by: s, rot: Math.round(Math.random() * 36 - 18) }); else st.piles[to].push(c);
      if (st.turn >= 0 && !st.piles[st.turn].length) st.turn = Slap.nextTurn(st, st.turn);
      return { ok: false, to: to === s || st.out[to] ? -1 : to };
    },
    // nobody left to turn a card (cannot happen with four jacks in play, but never stall): the pile goes to a player still in
    unstick(st) {
      const alive = st.piles.map((p, s) => s).filter(s => !st.out[s]), w = alive[Math.floor(Math.random() * alive.length)];
      st.piles[w].push(...shuffle(st.center.map(x => x.c))); st.center = []; st.turn = w; st.seq++;
    },
    botWants(st, lv) { const P = BOT[lv] || BOT.average, top = st.center[st.center.length - 1]; if (Slap.slappable(st)) return true; return !!top && top.c.r >= 12 && Math.random() < P.miss; },
    // drawn afresh for every card: most reactions sit in the middle of the level's range, and about one in ten is a slow one (distracted)
    reaction: lv => { const P = BOT[lv] || BOT.average, u = (Math.random() + Math.random()) / 2; return P.lo + u * (P.hi - P.lo) + (Math.random() < 0.1 ? 250 + Math.random() * 450 : 0); },
  };


  // ---------------------------------------------------------------- views (every player sits at seat 0 on their own screen)
  function view(st, me) {
    const n = st.n, rel = s => typeof s === 'number' && s >= 0 ? (s - me + n) % n : s, rot = a => a.map((_, k) => a[(me + k) % n]);
    const v = { g: st.g, n, opts: st.opts, dealer: rel(st.dealer), over: st.over, winner: rel(st.winner), out: rot(st.out), piles: rot(st.piles.map(p => Array(p.length).fill(0))) };
    if (st.g === 'w') {
      v.round = st.round; v.cont = st.cont ? st.cont.map(rel) : null; v.last = st.last ? { winner: rel(st.last.winner), n: st.last.n } : null;
      v.table = rot(st.table.map(t => t.map(x => x.up ? { c: x.c, up: true } : { c: null, up: false })));
    } else {
      v.center = st.center.map(x => ({ c: x.c, by: rel(x.by), rot: x.rot })); v.turn = rel(st.turn); v.seq = st.seq;
    }
    return v;
  }
  function rotEvent(ev, me, st) {
    const n = st.n, rel = s => typeof s === 'number' && s >= 0 ? (s - me + n) % n : s, r = { ...ev };
    for (const k of ['seat', 'winner', 'to']) if (k in r) r[k] = rel(r[k]);
    for (const k of ['who', 'tied', 'out']) if (Array.isArray(r[k])) r[k] = r[k].map(rel);
    return r;
  }
  function cleanOpts(g, o) { return g === 'w' ? War.cleanOpts(o) : Slap.cleanOpts(o); }

  // ---------------------------------------------------------------- the online match (h: the server's Runner)
  async function run(h) {
    const g = h.game; let st;
    if (h.saved) { st = h.st = JSON.parse(h.saved.st); h.saved = null; }
    else { const o = cleanOpts(g, h.opts); st = h.st = (g === 'w' ? War : Slap).newMatch(o, Math.floor(Math.random() * o.players)); }
    h.turn = null; h.emit({ k: 'start' });
    const w = g === 'w' ? await warRun(h, st) : await slapRun(h, st);
    h.turn = null; h.emit({ k: 'matchEnd', winner: st.winner });
    return w;
  }
  const humanHere = (h, s) => h.io.isHuman(s) && !(h.io.away && h.io.away(s));
  // War: every human still in taps their pile (all at once); then the cards turn, and wars play out by themselves
  async function warRun(h, st) {
    while (!st.over) {
      if (!st.cont) {
        await h.checkpoint('round');
        const seats = War.alive(st), hum = seats.filter(s => h.io.isHuman(s));
        h.emit({ k: 'ready' });
        if (hum.length) await Promise.all(hum.map(s => h.io.ask(s, { kind: 'flip' }))); else await h.io.sleep(700);
      }
      const f = War.flip(st); h.emit({ k: 'flip', war: f.war, who: f.who }); await h.io.sleep(900);
      const r = War.resolve(st);
      if (r.war) { h.emit({ k: 'war', tied: r.tied }); await h.io.sleep(1100); continue; }
      h.emit({ k: 'take', winner: r.winner, n: r.n }); await h.io.sleep(800);
    }
    return st.winner;
  }
  // Slapjack: turns go round; after each card, the slaps of every player are gathered and the fastest reaction takes the pile
  async function slapRun(h, st) {
    const rtt = {}, pings = {}; let pingN = 0, flips = 0;
    const ping = () => { for (let s = 0; s < st.n; s++) if (h.io.isHuman(s)) { const id = ++pingN; pings[id] = { s, at: Date.now() }; h.io.send(s, { t: 'ping', id }); } };
    let race = null, timers = [], settled = null;
    const clearTimers = () => { for (const x of timers) clearTimeout(x); timers = []; };
    const lagOf = s => Math.min(700, (rtt[s] === undefined ? 300 : rtt[s]) + 150);
    // the pile is given once no faster slap can still be on its way: the best time so far plus the slowest connection's delay
    const judge = () => {
      if (!race || race.done) return;
      const best = race.cands.reduce((a, b) => b.rt < a.rt ? b : a);
      const lag = Math.max(0, ...Array.from({ length: st.n }, (_, s) => s).filter(s => humanHere(h, s) && !st.out[s] && !race.cands.some(c => c.s === s)).map(lagOf));
      const wait = race.at + best.rt + lag - Date.now();
      clearTimeout(race.timer);
      if (wait > 0) { race.timer = setTimeout(judge, wait); return; }
      race.done = true; clearTimers();
      const wasOut = st.out.slice(), r = Slap.slap(st, best.s);
      if (!r) return;
      const out = wasOut.map((o, s) => !o && st.out[s] ? s : -1).filter(s => s >= 0);
      const second = race.cands.filter(c => c.s !== best.s).reduce((a, b) => !a || b.rt < a.rt ? b : a, null);
      h.emit({ k: 'slap', seat: best.s, ok: true, n: r.n, out, ms: Math.round(best.rt), by: second ? Math.round(second.rt - best.rt) : null });
      if (settled) { const f = settled; settled = null; f(); }
    };
    const candidate = (s, rt) => { if (!race || race.done || race.cands.some(c => c.s === s) || st.out[s]) return; race.cands.push({ s, rt }); judge(); };
    const wrong = s => {
      const wasOut = st.out.slice(), r = Slap.slap(st, s); if (!r) return;
      const out = wasOut.map((o, k) => !o && st.out[k] ? k : -1).filter(k => k >= 0);
      if (st.turn !== h.turn && h.turn !== null && h.io.cancel) h.io.cancel(h.turn);
      h.emit({ k: 'slap', seat: s, ok: false, to: r.out ? -1 : r.to, out });
    };
    h.actHandler = (s, m) => {
      if (m.act === 'pong') { const p = pings[m.id]; if (p && p.s === s) { const d = Date.now() - p.at; rtt[s] = rtt[s] === undefined ? d : 0.7 * rtt[s] + 0.3 * d; delete pings[m.id]; } return; }
      if (m.act !== 'slap' || st.over || st.out[s] || !st.center.length || m.seq !== st.seq) return;
      if (!Slap.slappable(st)) { wrong(s); return; }
      // the reaction the phone measured, never more than the time the slap took to arrive, nor less than that minus the connection's delay
      const el = Date.now() - race.at, rt = Math.max(120, el - lagOf(s) - 100, Math.min(+m.rt || el, el));
      candidate(s, rt);
    };
    const arm = () => {
      clearTimers(); race = { seq: st.seq, at: Date.now(), cands: [], done: false, timer: 0 };
      if (!st.center.length) return;
      const hot = Slap.slappable(st);
      for (let s = 0; s < st.n; s++) {
        if (st.out[s] || humanHere(h, s)) continue;
        const lv = h.io.level(s) || 'average';
        if (!hot && !Slap.botWants(st, lv)) continue;
        const rt = Slap.reaction(lv), seq = st.seq;
        timers.push(setTimeout(() => { if (st.seq !== seq || st.over) return; if (Slap.slappable(st)) candidate(s, rt); else wrong(s); }, rt));
      }
    };
    ping(); setTimeout(ping, 1500);
    if (Slap.slappable(st)) arm();
    while (!st.over) {
      if (Slap.slappable(st)) {
        if (!race || race.seq !== st.seq) arm();
        await Promise.race([new Promise(res => { settled = res; }), h.io.sleep(9000)]); settled = null;
        if (Slap.slappable(st)) { clearTimers(); Slap.unstick(st); h.emit({ k: 'unstick' }); }
        await h.io.sleep(600); continue;
      }
      const s = st.turn;
      if (s < 0) { Slap.unstick(st); h.emit({ k: 'unstick' }); continue; }
      h.turn = s; h.emit({ k: 'turn', seat: s }); await h.checkpoint('turn');
      if (h.io.isHuman(s)) await h.io.ask(s, { kind: 'flip' }); else await h.io.sleep(650 + Math.random() * 200);
      h.turn = null;
      if (st.over || st.turn !== s || Slap.slappable(st) || !st.piles[s].length) continue;
      Slap.flip(st, s); arm(); h.emit({ k: 'flip', seat: s });
      if (++flips % 8 === 0) ping();
      await h.io.sleep(Slap.slappable(st) ? 50 : 250);
    }
    clearTimers();
    return st.winner;
  }

  return { War, Slap, LEVELS, BOT, key, makeDeck, view, rotEvent, cleanOpts, run };
})();
if (typeof module !== 'undefined') module.exports = Pile;
