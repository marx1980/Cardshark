// ===================== WAR and SLAPJACK (offline, 2–4 players, French 52-card deck) =====================
// War (Rat): the deck is dealt out face down. Everyone turns up the top card of their pile; the highest card (ace high) takes all of
// them to the bottom of its pile. A tie for highest is a war: the tied players put 1 or 3 cards face down (option) and turn up another;
// the highest of those takes everything on the table. A player short of cards keeps one for the face-up card, and with none left their
// last face-up card stands. A player with no cards is out; the last player with cards wins (option: after 100 or 50 rounds, most cards wins).
// Slapjack: the deck is dealt out face down. In turn (starting left of the dealer) each player turns the top card of their pile onto the
// centre pile. When a jack shows (option: also two cards of the same rank in a row), the first player to slap the pile takes it all to the
// bottom of their pile and plays next. Slapping anything else costs a card, given to the player who turned the top card. A player with no
// cards stays in until the next jack: slap it first to get back in, or go out. The last player in wins.
// The first dealer is drawn at random; the deal moves one seat to the left every new game.
const PileUI = (() => {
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

  // ---------------------------------------------------------------- texts
  const TX = {
    hr: { w: 'Rat', j: 'Slapjack', you: 'Ti', round: 'Runda', cards: n => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'karta' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'karte' : 'karata'}`,
      tapPile: 'Dodirni svoj špil', war: 'RAT!', auto: 'Automatski', takes: n => `+${n}`, slap: 'Pljas!', wrong: 'Krivo! −1', jack: 'Dečko! Pljesni!', pair: 'Par! Pljesni!',
      yourTurn: 'Tvoj red: dodirni svoj špil', noCards: 'Nemaš karata: pljesni sljedećeg dečka', out: 'ispada', dealer: 'Djelitelj', tapHint: 'Kad se pojavi dečko, dodirni hrpu',
      won: 'Pobjeda!', lost: 'Poraz', draw: 'Neriješeno', again: 'Nova igra', home: 'Početna',
      f: { players: 'Igrači', down: 'U ratu licem dolje', len: 'Trajanje', pairs: 'Pljesni i par' }, v: { all: 'Do kraja', r100: '100 rundi', r50: '50 rundi', on: 'Da', off: 'Ne' } },
    en: { w: 'War', j: 'Slapjack', you: 'You', round: 'Round', cards: n => `${n} card${n === 1 ? '' : 's'}`,
      tapPile: 'Tap your pile', war: 'WAR!', auto: 'Auto', takes: n => `+${n}`, slap: 'Slap!', wrong: 'Wrong! −1', jack: 'Jack! Slap!', pair: 'Pair! Slap!',
      yourTurn: 'Your turn: tap your pile', noCards: 'No cards: slap the next jack', out: 'is out', dealer: 'Dealer', tapHint: 'When a jack shows, tap the pile',
      won: 'You won!', lost: 'You lost', draw: 'Draw', again: 'New game', home: 'Home',
      f: { players: 'Players', down: 'Face down in a war', len: 'Length', pairs: 'Slap pairs too' }, v: { all: 'To the end', r100: '100 rounds', r50: '50 rounds', on: 'Yes', off: 'No' } }
  };

  // ---------------------------------------------------------------- screen state
  let api, root = null, g = null, st = null, names = [], level = 'average', tok = 0, auto = false, flipRes = null, slapRes = null, idle = 0, lockUntil = 0, botTimers = [], hinted = false;
  class Abort extends Error {}
  const tx = () => TX[api.S.lang === 'hr' ? 'hr' : 'en'];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const $ = s => root.querySelector(s);
  const mul = () => api.S.speed === 'slow' ? 1.6 : api.S.speed === 'fast' ? 0.55 : 1;
  const sleep = (ms, raw) => { const t = tok; return new Promise((res, rej) => setTimeout(() => t === tok ? res() : rej(new Abort()), raw ? ms : ms * mul())); };
  const face = c => Cards.frFace(key(c), api.S.fDeck), back = () => Cards.frBack(api.S.fDeck, api.S.fBack);
  const nameOf = s => s === 0 ? tx().you : api.botName(names[s] || '');
  const SAVE = { w: 'warSave', j: 'slapSave' }, STATS = { w: 'warStats', j: 'slapStats' };
  function init(a) { api = a; }

  // ---------------------------------------------------------------- options sheet (opened from the home tile's settings and the in-game gear)
  const optsFrom = (gg, S) => gg === 'w' ? War.cleanOpts({ players: S.wPlayers, down: S.wDown, len: S.wLen }) : Slap.cleanOpts({ players: S.jPlayers, pairs: S.jPairs });
  function sheet(gg) {
    const t = tx(), L = api.L(), S = api.S, o = optsFrom(gg, S);
    if (!S.jLevel) S.jLevel = 'average';
    const seg = (k, vals, cur) => `<div class="seg dark${k === 'jLevel' ? ' levels' : ''}" role="group">${vals.map(([v, lab]) => `<button data-k="${k}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${lab}</button>`).join('')}</div>`;
    const pl = seg(gg === 'w' ? 'wPlayers' : 'jPlayers', [[2, '2'], [3, '3'], [4, '4']], o.players);
    const body = gg === 'w'
      ? `<div class="glab">${t.f.players}</div>${pl}<div class="glab">${t.f.down}</div>${seg('wDown', [[1, '1'], [3, '3']], o.down)}<div class="glab">${t.f.len}</div>${seg('wLen', [[0, t.v.all], [100, t.v.r100], [50, t.v.r50]], o.len)}`
      : `<div class="glab">${L.level}</div>${seg('jLevel', LEVELS.map(l => [l, L.lv[l]]), S.jLevel)}<div class="gsep"></div><div class="glab">${t.f.players}</div>${pl}<div class="glab">${t.f.pairs}</div>${seg('jPairs', [['off', t.v.off], ['on', t.v.on]], o.pairs)}`;
    api.openSheet(`<div class="gsh"><h3>${t[gg]}</h3><button class="link" id="gRules">${L.rules}</button></div><div class="gsegs">${body}</div>
      <div class="btns"><button class="sec" id="gClose">${L.close}</button><button class="play wide" id="gPlay">${L.sol.newGame}</button></div>`, v => {
      v.onclick = e => { if (e.target === v) api.closeSheet(); };
      v.querySelector('#gClose').onclick = api.closeSheet;
      v.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
        S[b.dataset.k] = isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v; api.save();
        b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
      });
      v.querySelector('#gRules').onclick = () => api.showRules(gg);
      v.querySelector('#gPlay').onclick = () => { api.closeSheet(); start(gg); };
    });
  }

  // ---------------------------------------------------------------- drawing
  // opponents sit in a row at the top, in turn order from your left
  function show() {
    root = document.querySelector('#pile');
    for (const id of ['#home', '#table', '#sol', '#uno', '#poker', '#remi', '#tablic', '#gin', '#bridge', '#pref', '#ulti', '#snaps']) { const el = document.querySelector(id); if (el) el.hidden = true; }
    root.hidden = false; root.style.setProperty('--rr', Cards.frRatio(api.S.fDeck));
    const L = api.L();
    root.innerHTML = `<header class="ubar"><button class="ib" id="plHome" aria-label="${L.sol.home}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="chip score" id="plScore"></div>
      <button class="ib" id="plRules" aria-label="${L.rules}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/></svg></button>
      <button class="ib" id="plSet" aria-label="${L.settings}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button></header>
      <div class="plboard"><div class="plseats" id="plSeats"></div><div class="plmid" id="plMid"></div></div>
      <div class="tbstatus" id="plStatus"></div>
      <div class="plme"><button class="plpile" id="plPile" aria-label="${tx().tapPile}"></button><div class="plbox" id="plBox"></div></div>`;
    $('#plHome').onclick = leave; $('#plRules').onclick = () => api.showRules(g); $('#plSet').onclick = () => sheet(g);
    $('#plPile').onclick = () => { if (flipRes) { const r = flipRes; flipRes = null; r(true); } };
    $('#plMid').onpointerdown = e => { if (g === 'j') { e.preventDefault(); humanSlap(); } };
    $('#plBox').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.a === 'auto') { auto = !auto; api.S.wAuto = auto; api.save(); render(); if (auto && flipRes) { const r = flipRes; flipRes = null; r(true); } } };
  }
  function leave() { tok++; clearBots(); clearTimeout(idle); flipRes = null; slapRes = null; if (root) root.hidden = true; api.showHome(); }
  if (typeof addEventListener === 'function') addEventListener('resize', () => { if (root && !root.hidden && st) render(); });

  const backs = n => Array.from({ length: Math.min(3, n) }, (_, i) => `<span class="plb" style="--i:${i}">${back()}</span>`).join('');
  function stackHTML(s) {
    const t = st.table[s].slice(-9);
    return t.map((x, i) => `<div class="tbc${x.up ? '' : ' down'}${x.fresh ? ' pin' : ''}" style="--i:${i}">${x.up ? face(x.c) : back()}</div>`).join('');
  }
  function render() {
    if (!root || !st) return;
    const t = tx(), n = st.n;
    $('#plSet').style.display = '';
    $('#plScore').innerHTML = g === 'w' ? `<span>${t.round}</span><b>${st.round}</b>${st.opts.len ? `<small>/ ${st.opts.len}</small>` : ''}` : `<b>${t.j}</b><small>${t.cards(st.center.length)}</small>`;
    const opp = []; for (let s = 1; s < n; s++) opp.push(s);
    $('#plSeats').style.setProperty('--n', opp.length);
    $('#plSeats').innerHTML = opp.map(s => {
      const k = st.piles[s].length, turn = g === 'j' && st.turn === s && !st.over;
      return `<div class="plcol" data-s="${s}"><div class="brseat plseat${turn ? ' turn' : ''}${st.out[s] ? ' out' : ''}" data-s="${s}">
        <div class="plmini">${k ? backs(k) : ''}</div><b class="tbnm">${esc(nameOf(s))}${st.dealer === s ? ` <i class="pld" title="${t.dealer}">D</i>` : ''}</b><small>${st.out[s] ? '—' : t.cards(k)}</small></div>
</div>`;
    }).join('');
    const mid = $('#plMid');
    if (g === 'j') {
      const c = st.center.slice(-6), hot = Slap.slappable(st);
      mid.innerHTML = `<div class="plcenter${hot ? ' hot' : ''}">${c.map((x, i) => `<div class="tbc${i === c.length - 1 && x.fresh ? ' pin' : ''}" style="transform:translate(-50%,-50%) rotate(${x.rot}deg)">${face(x.c)}</div>`).join('')}${st.center.length ? '' : `<div class="plempty"></div>`}</div>${!hinted ? `<div class="plhint">${t.tapHint}</div>` : ''}`;
    } else mid.innerHTML = `<div class="plwar"><div class="plrow" style="--n:${opp.length}">${opp.map(s => `<div class="plstack" data-s="${s}">${stackHTML(s)}</div>`).join('')}</div><div class="plrow me"><div class="plstack" data-s="0">${stackHTML(0)}</div></div></div>`;
    const mk = st.piles[0].length, myTurn = !!flipRes;
    const pile = $('#plPile');
    pile.className = `plpile${myTurn ? ' go' : ''}${st.out[0] ? ' out' : ''}`;
    pile.innerHTML = `<span class="plbacks">${mk ? backs(mk) : '<span class="plb empty"></span>'}</span><span class="plcnt">${mk}</span>${st.dealer === 0 ? `<i class="pld" title="${t.dealer}">D</i>` : ''}`;
    const sEl = $('#plStatus'); let msg = '', yt = false;
    if (g === 'w') { if (myTurn && !auto) { msg = t.tapPile; yt = true; } }
    else if (!st.over) {
      if (Slap.slappable(st)) { const a = st.center[st.center.length - 1]; msg = a.c.r === 11 ? t.jack : t.pair; yt = true }
      else if (myTurn) { msg = t.yourTurn; yt = true; }
      else if (!mk && !st.out[0]) msg = t.noCards;
    }
    sEl.className = `tbstatus${yt ? ' yt' : ''}`; sEl.textContent = msg;
    $('#plBox').innerHTML = g === 'w' ? `<button class="ubtn${auto ? ' on' : ''}" data-a="auto" aria-pressed="${auto}">${t.auto}</button>` : '';
    for (const tb of st.table || []) for (const x of tb) delete x.fresh;
    for (const x of st.center || []) delete x.fresh;
  }
  const rectOf = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  function fly(html, from, to, ms) {
    const el = document.createElement('div'); el.className = 'tbfly'; el.innerHTML = html;
    el.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`; document.body.appendChild(el);
    const s = to.width / from.width, dx = to.left - from.left, dy = to.top - from.top;
    const an = el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: .9 }], { duration: ms * mul(), easing: 'ease-in-out', fill: 'forwards' });
    return an.finished.catch(() => { }).then(() => el.remove());
  }
  const seatEl = s => s === 0 ? $('#plPile') : root.querySelector(`.plseat[data-s="${s}"]`);
  function bubble(s, html, ms = 1200) {
    const el = seatEl(s); if (!el) return; const b = document.createElement('div'); b.className = 'brbub'; b.innerHTML = html;
    const r = rectOf(el); b.style.left = r.left + r.width / 2 + 'px'; b.style.top = (s === 0 ? r.top - 30 : r.top + r.height + 4) + 'px'; document.body.appendChild(b);
    setTimeout(() => b.remove(), ms * mul());
  }
  function sweep(els, s, ms = 380) {
    const dst = seatEl(s); if (!dst || !els.length) return Promise.resolve();
    const d = rectOf(dst), to = { left: d.left + d.width / 2 - 10, top: d.top + d.height / 2 - 14, width: 20, height: 28 };
    const rs = els.map(rectOf), hs = els.map(e => e.innerHTML); els.forEach(e => e.style.visibility = 'hidden');
    return Promise.all(rs.map((r, i) => fly(hs[i], r, to, ms + i * 12)));
  }

  // ---------------------------------------------------------------- saving
  const ckpt = () => { if (st && !st.over) { api.S[SAVE[g]] = { st: JSON.stringify(st), names, level, t: Date.now() }; api.save(); } };
  const clearSave = gg => { if (api.S[SAVE[gg]]) { api.S[SAVE[gg]] = null; api.save(); } };
  const hasSaved = gg => !!(api && api.S[SAVE[gg]]);
  function record(won) {
    const S = api.S, k = g === 'w' ? st.n : level; S[STATS[g]] = S[STATS[g]] || {};
    const r = S[STATS[g]][k] = S[STATS[g]][k] || [0, 0]; r[won ? 0 : 1]++; api.save();
  }

  // ---------------------------------------------------------------- your move: a tap on your pile (or, past the takeover time, a bot)
  function waitFlip(autoMs) {
    return new Promise(res => {
      flipRes = res; render();
      const tk = (+api.S.takeover || 0) * 1000, ms = autoMs || tk;
      clearTimeout(idle); if (ms) idle = setTimeout(() => { if (flipRes === res && (auto || !autoMs)) { flipRes = null; res(true); } }, ms);
    });
  }

  // ---------------------------------------------------------------- War
  async function warLoop() {
    const t = tx();
    while (!st.over) {
      if (st.out[0]) break;
      if (!st.cont) { ckpt(); const my = tok; await waitFlip(auto ? 450 * mul() : 0); if (my !== tok) throw new Abort(); }
      const f = War.flip(st);
      for (const s of f.who) for (const x of st.table[s].slice(f.war ? -1 - st.opts.down : -1)) x.fresh = true;
      render(); await sleep(f.war ? 650 : 550);
      const r = War.resolve(st);
      if (r.war) { for (const s of r.tied) bubble(s, t.war, 900); await sleep(900); continue; }
      bubble(r.winner, t.takes(r.n), 800); await sleep(350);
      const els = [...root.querySelectorAll('#plMid .plstack .tbc')];
      await sweep(els, r.winner, 360);
      render();
    }
    finish();
  }

  // ---------------------------------------------------------------- Slapjack
  function clearBots() { for (const x of botTimers) clearTimeout(x); botTimers = []; }
  // every bot still in decides at once whether to slap this card, then reacts after its own delay
  function armBots() {
    clearBots(); if (st.over || !st.center.length) return;
    const seq = st.seq;
    for (let s = 1; s < st.n; s++) {
      if (st.out[s] || !Slap.botWants(st, level)) continue;
      botTimers.push(setTimeout(() => { if (st && st.seq === seq && g === 'j') doSlap(s); }, Slap.reaction(level)));
    }
  }
  function humanSlap() {
    if (!st || st.over || st.out[0] || performance.now() < lockUntil) return;
    hinted = true; api.S.slapHinted = true;
    doSlap(0);
  }
  function doSlap(s) {
    const t = tx(), topEl = root.querySelector('#plMid .plcenter .tbc:last-of-type'), was = st.center.length;
    const els = [...root.querySelectorAll('#plMid .plcenter .tbc')];
    const wasOut = st.out.slice();
    const r = Slap.slap(st, s); if (!r) return;
    if (r.ok) {
      clearBots(); bubble(s, `${t.slap} +${was}`, 1000);
      sweep(els, s, 340).then(() => render());
      for (let k = 0; k < st.n; k++) if (st.out[k] && !wasOut[k]) setTimeout(() => bubble(k, `${esc(nameOf(k))} ${t.out}`, 1400), 400);
      if (slapRes) { const f = slapRes; slapRes = null; f(); }
    } else {
      if (s === 0) lockUntil = performance.now() + 700;
      bubble(s, r.out ? `${esc(nameOf(s))} ${t.out}` : t.wrong, 1000);
      if (!r.out && r.to >= 0 && topEl) { const a = seatEl(s), b = seatEl(r.to); if (a && b) { const ra = rectOf(a); fly(back(), { left: ra.left + ra.width / 2 - 14, top: ra.top, width: 28, height: 40 }, { ...rectOf(b), width: 28, height: 40 }, 360); } }
    }
    if (flipRes && st.turn !== 0) { const f = flipRes; flipRes = null; f(false); }
    render(); ckpt();
    if (st.over || st.out[0]) { clearBots(); if (flipRes) { const f = flipRes; flipRes = null; f(false); } if (slapRes) { const f = slapRes; slapRes = null; f(); } }
  }
  async function slapLoop() {
    hinted = !!api.S.slapHinted;
    if (Slap.slappable(st)) armBots();
    while (!st.over && !st.out[0]) {
      if (Slap.slappable(st)) {   // wait for someone to take the pile (bots always do)
        const my = tok; await Promise.race([new Promise(res => { slapRes = res; }), sleep(6000, true)]); slapRes = null; if (my !== tok) throw new Abort();
        if (Slap.slappable(st)) { clearBots(); Slap.unstick(st); render(); }
        await sleep(500); continue;
      }
      let s = st.turn;
      if (s < 0) { Slap.unstick(st); render(); continue; }
      if (s === 0) { const my = tok; const ok = await waitFlip(0); if (my !== tok) throw new Abort(); if (!ok) continue; if (st.turn !== 0 || st.over) continue; }
      else { await sleep(620 + Math.random() * 180); if (st.turn !== s || st.over || Slap.slappable(st)) continue; }
      const src = seatEl(s), from = src ? rectOf(src) : null;
      Slap.flip(st, s); st.center[st.center.length - 1].fresh = true;
      render();
      const el = root.querySelector('#plMid .plcenter .tbc:last-of-type');
      if (el && from) { const to = rectOf(el); el.style.visibility = 'hidden'; await fly(face(st.center[st.center.length - 1].c), { left: from.left + from.width / 2 - to.width / 2, top: from.top, width: to.width, height: to.height }, to, 220).catch(() => { }); el.style.visibility = ''; }
      armBots(); ckpt();
    }
    finish();
  }

  // ---------------------------------------------------------------- match end
  async function finish() {
    clearBots(); clearTimeout(idle); flipRes = null;
    const t = tx(), my = tok, won = st.winner === 0, draw = g === 'w' && st.over && st.winner === -1;
    clearSave(g); if (!draw) record(won);
    render();
    const order = st.piles.map((p, s) => s).sort((a, b) => st.piles[b].length - st.piles[a].length);
    const html = `<h3>${won ? t.won : draw ? t.draw : t.lost}</h3><table class="pis utab"><tbody>${order.map(s => `<tr${s === st.winner ? ' class="w"' : ''}><td>${s === 0 ? t.you : esc(nameOf(s))}</td><td><b>${t.cards(st.piles[s].length)}</b></td></tr>`).join('')}</tbody></table>`;
    await api.fx(won, { cards: [], stats: html });
    if (my !== tok) return;
    api.openSheet(`${html}<div class="btns"><button class="sec" id="plX">${t.home}</button><button class="pri" id="plA">${t.again}</button></div>`, s => {
      s.querySelector('#plX').onclick = () => { api.closeSheet(); leave(); };
      s.querySelector('#plA').onclick = () => { api.closeSheet(); start(g); };
    });
  }

  // ---------------------------------------------------------------- start / resume
  function begin(gg, saved) {
    api.closeSheet(); tok++; clearBots(); clearTimeout(idle); flipRes = null; slapRes = null; g = gg; show();
    const S = api.S;
    auto = gg === 'w' && !!S.wAuto;
    if (saved) { st = JSON.parse(saved.st); names = saved.names || []; level = saved.level || 'average'; }
    else {
      clearSave(gg);
      const o = optsFrom(gg, S), n = o.players, dk = gg + 'Dealer';
      level = gg === 'j' ? (LEVELS.includes(S.jLevel) ? S.jLevel : 'average') : 'average';
      const prev = S[dk], dealer = typeof prev === 'number' ? (prev + 1) % n : Math.floor(Math.random() * n);
      S[dk] = dealer; api.save();
      st = gg === 'w' ? War.newMatch(o, dealer) : Slap.newMatch(o, dealer);
      const lv = {}; for (let s = 1; s < n; s++) lv[s] = level; const pn = api.pickBotNames(lv); names = [null]; for (let s = 1; s < n; s++) names.push(pn[s]);
    }
    render();
    (gg === 'w' ? warLoop() : slapLoop()).catch(e => { if (!(e instanceof Abort)) console.error(e); });
  }
  const start = gg => begin(gg, null);
  const resume = gg => begin(gg, api.S[SAVE[gg]]);

  return { init, start, resume, hasSaved, sheet, tx, TX, War, Slap, LEVELS, get state() { return st; } };
})();
if (typeof module !== 'undefined') module.exports = PileUI;
