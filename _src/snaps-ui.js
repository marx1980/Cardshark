// ===================== ŠNAPS UI (offline vs a bot and online, one screen) =====================
const SnapsUI = (() => {
  const N = Snaps;
  let api, root = null, cur = null, mode = null, st = null, askRes = null, chain = Promise.resolve(), tok = 0, levels = [], offNames = [], ctx = null,
    myReq = null, idleTimer = 0, nextRes = null, shownTrick = null;
  class Abort extends Error {}
  const hsw = { on: false };   // on while the hint asks the bot for my move: every seat reads as Cardshark level
  const TX = {
    hr: { name: 'Šnaps', you: 'Ti', swap: 'Zamijeni aduta', close: 'Zatvori', claim: '66!', closed: 'Zatvoreno', yourTurn: 'Tvoj potez', playing: n => `${n} igra…`,
      next: 'Dalje', won: 'Pobjeda!', lost: 'Poraz', again: 'Nova igra', home: 'Početna', tricks: 'Štihovi', points: 'Bodovi', games: 'Igre', total: 'Ukupno', deal: n => `Dijeljenje ${n}`,
      swapped: 'Zamjena', closes: 'Zatvaram!', takesTrump: 'uzima aduta', stock: 'Talon', to: n => `do ${n}`,
      why: { claim: n => `${n}: 66`, close: n => `${n}: zatvoreno i 66`, closeFail: n => `${n}: zatvaranje nije uspjelo`, last: n => `${n}: zadnji štih`, false: n => `${n}: kriva prijava 66` },
      err: { bad: 'Ne ide', follow: 'Poštuj boju i uzmi štih ako možeš', turn: 'Nisi na redu', swap: 'Zamjena nije moguća', close: 'Zatvaranje nije moguće' },
      f: { target: 'Igra do', claim: 'Prijava 66' }, v: { auto: 'Automatski', manual: 'Ručno' }, declT: 'Zvanja', noDecl: 'Nema zvanja' },
    en: { name: 'Schnapsen', you: 'You', swap: 'Exchange trump', close: 'Close', claim: '66!', closed: 'Closed', yourTurn: 'Your turn', playing: n => `${n} is playing…`,
      next: 'Next', won: 'You won!', lost: 'You lost', again: 'New game', home: 'Home', tricks: 'Tricks', points: 'Points', games: 'Game points', total: 'Total', deal: n => `Deal ${n}`,
      swapped: 'Exchange', closes: 'Closed!', takesTrump: 'takes the trump', stock: 'Stock', to: n => `to ${n}`,
      why: { claim: n => `${n}: 66`, close: n => `${n}: closed and made 66`, closeFail: n => `${n}: the close failed`, last: n => `${n}: last trick`, false: n => `${n}: false claim of 66` },
      err: { bad: 'Not allowed', follow: 'Follow suit and win the trick if you can', turn: 'Not your turn', swap: 'You can’t exchange now', close: 'You can’t close now' },
      f: { target: 'Match to', claim: 'Calling 66' }, v: { auto: 'Automatic', manual: 'By hand' }, declT: 'Marriages', noDecl: 'No marriages' }
  };
  const tx = () => TX[api.S.lang === 'hr' ? 'hr' : 'en'];
  const PFX = 'sn_';
  // settings rows: [{k, label, vals:[[value,label]], cur}]
  function rows(get) {
    const t = tx(), raw = {}; for (const f of N.SCHEMA) raw[f.k] = get(PFX + f.k);
    const c = N.cleanOpts(raw);
    return N.SCHEMA.map(f => ({ k: PFX + f.k, label: t.f[f.k], vals: f.vals.map(x => [x, f.k === 'target' ? String(x) : t.v[x]]), cur: c[f.k] }));
  }
  const optsFrom = get => { const raw = {}; for (const f of N.SCHEMA) raw[f.k] = get(PFX + f.k); return N.cleanOpts(raw); };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const $ = s => root.querySelector(s);
  const mul = () => api.S.speed === 'slow' ? 1.6 : api.S.speed === 'fast' ? 0.55 : 1;
  const sleep = ms => { const t = tok; return new Promise((res, rej) => setTimeout(() => t === tok ? res() : rej(new Abort()), ms * mul())); };
  const face = c => Cards.face('h', c);
  const suitI = (s, n = 16) => s === null || s === undefined ? '' : `<span class="ulsu">${Cards.suitIcon('h', s, n)}</span>`;
  function init(a) { api = a; }
  const nameOf = i => i === 0 ? tx().you : mode === 'net' ? api.botName((ctx.names || {})[i] || '') : api.botName(offNames[i] || '');

  function show() {
    root = document.querySelector('#snaps');
    showScreen(root); root.style.setProperty('--rr', Cards.ratio('h'));
    root.innerHTML = `<header class="ubar"><button class="ib" id="snHome" aria-label="${api.L().sol.home}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button>
      <div class="chip score" id="snScore"></div>
      <button class="ib" id="snLast" aria-label="${api.L().lastTrick}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/></svg></button>
      <button class="ib" id="snRules" aria-label="${api.L().rules}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/></svg></button>
      <button class="ib" id="snSet" aria-label="${api.L().settings}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button></header>
      <div class="brctr" id="snCtr"></div>
      <div class="brboard"><div class="brseats" id="snSeats"></div><div class="snstock" id="snStock"></div><div class="brtrick sntrick" id="snTrick"></div></div>
      <div class="tbstatus" id="snStatus"></div><div class="brbox" id="snBox"></div><div class="brhand snhand" id="snHand"></div>`;
    landSplit(root, '.tbstatus,.brbox,.brhand');
    $('#snHome').onclick = leave; $('#snRules').onclick = () => api.showRules('n'); $('#snLast').onclick = lastTrickSheet; $('#snSet').onclick = () => api.showOpts('n');
    $('#snCtr').onclick = () => { if (cur && cur.decl && cur.decl.length) declSheet(); };
    $('#snHand').onclick = e => { const el = e.target.closest('.tbc'); if (el) handTap(el.dataset.id); };
    $('#snBox').onclick = e => { const b = e.target.closest('button'); if (b && myReq) submit({ act: b.dataset.a }); };
  }
  function leave() {
    api.hint.off();
    tok++; clearTimeout(idleTimer); const a = document.querySelector('#awayPill'); if (a) a.remove();
    if (root) root.hidden = true;
    if (mode === 'net' && ctx) ctx.leave(); else api.showHome();
    mode = null;
  }

  // ---------------------------------------------------------------- moves
  // the cards seat 0 may play now (the view has everything the rule needs)
  function legalIds(v) {
    const h = v.hand;
    if (!v.trick.length || !v.strict) return h.map(c => c.id);
    const lc = v.trick[0].card, same = h.filter(c => c.s === lc.s);
    if (same.length) { const hi = same.filter(c => N.RK[c.r] > N.RK[lc.r]); return (hi.length ? hi : same).map(c => c.id); }
    const tr = h.filter(c => c.s === v.trump);
    return (tr.length ? tr : h).map(c => c.id);
  }
  function handTap(id) {
    if (!myReq || !cur) return;
    if (!legalIds(cur).includes(id)) { api.toast(tx().err.follow); return; }
    submit({ act: 'play', card: id });
  }
  // hint: the card to play, or swap the trump jack, close the stock or claim 66
  function hintShow(a) {
    if (a.act === 'play') return { sel: [`#snHand [data-id="${a.card}"]`] };
    return { sel: [`#snBox [data-a="${a.act}"]`] };
  }
  function submit(mv) {
    myReq = null; clearTimeout(idleTimer);
    if (mode === 'net') ctx.send({ a: 'move', ...mv });
    else if (askRes) { const r = askRes; askRes = null; r(mv); }
    render();
  }

  // ---------------------------------------------------------------- drawing
  addEventListener('resize', () => { if (root && !root.hidden) render(); });
  function render() {
    { const s = root && root.querySelector('#snSet'); if (s) s.style.display = mode === 'net' ? 'none' : ''; }
    { const l = root && root.querySelector('#snLast'); if (l) l.style.display = api.S['last_n'] === false ? 'none' : ''; }
    if (!cur || !root) return;
    const t = tx(), v = cur;
    $('#snScore').innerHTML = `<span>${t.you}</span><b>${v.scores[0]}</b><span>:</span><b>${v.scores[1]}</b><small>${t.to(v.opts.target)}</small>`;
    const mar = i => (v.decl || []).filter(m => m.seat === i).map(m => ` <span class="zv">${suitI(m.suit, 12)} ${m.pts}</span>`).join('');
    const mine = v.my === null || v.my === undefined ? '' : `<span>${t.points} <b>${v.my}</b>${v.myPend ? ` <small>(+${v.myPend})</small>` : ''}</span>`;
    $('#snCtr').innerHTML = `${suitI(v.trump, 18)}${mine}${[0, 1].map(i => `<span>${i === 0 ? t.you : esc(nameOf(i))} <b>${v.won[i]}</b>${mar(i)}</span>`).join('')}`;
    $('#snCtr').style.cursor = v.decl && v.decl.length ? 'pointer' : '';
    // the opponent at the top: cards they are known to hold (a marriage partner, the trump they took) face up, the rest face down
    const seats = $('#snSeats'), n = v.counts[1], known = (v.oppShown || []).map(id => N.makeDeck().find(c => c.id === id)).filter(Boolean);
    const backs = Array.from({ length: n }, () => `<span class="tbback">${Cards.back('h')}</span>`).join('');
    const kn = known.length ? `<div class="snkn">${known.map(c => `<div class="tbc">${face(c)}</div>`).join('')}</div>` : '';
    seats.innerHTML = `<div class="brseat top${v.turn === 1 ? ' turn' : ''}" data-s="1"><div class="tbcnt">${backs}</div><b class="tbnm">${esc(nameOf(1))}</b><small>${t.tricks}: ${v.won[1]}</small>${kn}</div>`;
    // the stock with the trump card under it (turned across when the stock is closed)
    const sk = $('#snStock');
    if (v.stockN || v.trumpCard) {
      sk.innerHTML = `${v.trumpCard ? `<div class="tbc sntc${v.closed ? ' down' : ''}">${face(v.trumpCard)}</div>` : ''}${v.stockN ? `<div class="tbc snpile">${Cards.back('h')}</div><span class="sncnt">${v.stockN}</span>` : ''}${v.closed ? `<span class="sncl">${t.closed}</span>` : ''}`;
      sk.hidden = false;
    } else { sk.innerHTML = v.closed ? `<span class="sncl">${t.closed}</span>` : ''; sk.hidden = !v.closed; }
    const trick = shownTrick || v.trick;
    $('#snTrick').innerHTML = trick.map(x => `<div class="brt ${x.seat === 0 ? 'b' : 't'}"><div class="tbc" data-id="${x.card.id}">${face(x.card)}</div></div>`).join('');
    const hand = $('#snHand'), mh = v.hand, W = hand.clientWidth || root.clientWidth || 360, k = mh.length, ov = 0.72;
    const cw = Math.max(30, Math.min(84, Math.floor((W - 16) / (1 + ov * Math.max(0, k - 1)))));
    hand.style.setProperty('--cw', cw + 'px'); hand.style.height = `calc(var(--cw) * var(--rr) + 16px)`;
    const tot = cw + Math.max(0, k - 1) * cw * ov, left = (W - tot) / 2, legal = myReq ? legalIds(v) : null;
    hand.innerHTML = mh.map((c, i) => `<div class="tbc${legal && !legal.includes(c.id) ? ' dim' : ''}${legal && legal.includes(c.id) ? ' ok' : ''}" data-id="${c.id}" style="left:${left + i * cw * ov}px">${face(c)}</div>`).join('');
    const sEl = $('#snStatus');
    sEl.className = `tbstatus${myReq ? ' yt' : ''}`;
    sEl.textContent = myReq ? t.yourTurn : v.turn === 1 && v.phase === 'play' ? t.playing(nameOf(1)) : '';
    const box = $('#snBox'), c = myReq ? (v.can || myReq) : null;
    const btns = c ? [c.swap ? `<button class="ubtn" data-a="swap">${t.swap}</button>` : '', c.close ? `<button class="ubtn" data-a="close">${t.close}</button>` : '', c.claim ? `<button class="ubtn pri" data-a="claim">${t.claim}</button>` : ''].join('') : '';
    box.innerHTML = btns ? `<div class="brpx">${btns}</div>` : ''; box.hidden = !btns;
  }
  const rectOf = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  function fly(html, from, to, ms) {
    const el = document.createElement('div'); el.className = 'tbfly'; el.innerHTML = html;
    el.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`; document.body.appendChild(el);
    const s = to.width / from.width, dx = to.left - from.left, dy = to.top - from.top;
    const an = el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: .95 }], { duration: ms * mul(), easing: 'ease-in-out', fill: 'forwards' });
    return an.finished.catch(() => { }).then(() => el.remove());
  }
  function bubble(seat, html, ms = 1500) {
    const el = root.querySelector(seat === 0 ? '#snHand' : `.brseat[data-s="${seat}"]`); const b = document.createElement('div'); b.className = 'brbub'; b.innerHTML = html;
    const r = el ? rectOf(el) : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    b.style.left = r.left + r.width / 2 + 'px'; b.style.top = (seat === 0 ? r.top - 18 : r.top + r.height + 4) + 'px'; document.body.appendChild(b);
    setTimeout(() => b.remove(), ms * mul());
  }
  function lastTrickSheet() {
    const l = cur && cur.last, html = l
      ? `<h3>${api.L().lastTrick}</h3><div class="lasttr">${l.trick.map(x => `<div class="tbc">${face(x.card)}</div>`).join('')}</div><p class="muted">${esc(nameOf(l.winner))}</p>`
      : `<h3>${api.L().lastTrick}</h3><p>${api.L().noLast}</p>`;
    api.openSheet(`${html}<div class="btns"><button class="pri" id="lx">${api.L().close}</button></div>`, v => v.querySelector('#lx').onclick = api.closeSheet);
  }
  function declSheet() {
    const t = tx(), deck = N.makeDeck(), byId = id => deck.find(c => c.id === id);
    const rows = (cur.decl || []).map(m => `<div class="zseat"><div class="zname">${esc(nameOf(m.seat))}</div><div class="zgroups"><span style="display:flex;align-items:center;gap:8px"><span class="zcards">${['K', 'O'].map(r => `<span class="svgc">${face(byId(m.suit + r))}</span>`).join('')}</span><span class="zv">${m.pts}</span></span></div></div>`).join('');
    api.openSheet(`<h3>${t.declT}</h3><div class="zlist">${rows || `<p class="muted">${t.noDecl}</p>`}</div><div class="btns"><button class="pri" id="lx">${api.L().close}</button></div>`,
      v => { v.querySelector('#lx').onclick = api.closeSheet; v.onclick = e => { if (e.target === v) api.closeSheet(); }; });
  }

  // ---------------------------------------------------------------- events (queued)
  const enqueue = fn => { const t = tok; chain = chain.then(() => t === tok ? fn() : null).catch(e => { if (!(e instanceof Abort)) console.error(e); }); return chain; };
  async function handle(ev, v) {
    if (!root || root.hidden) return;
    const t = tx();
    if (ev.k === 'deal') { shownTrick = null; myReq = null; cur = v; render(); return; }
    if (ev.k === 'turn') { cur = v; render(); return; }
    if (ev.k === 'act') {
      cur = v; render();
      if (ev.act === 'swap') bubble(ev.seat, `${t.swapped} ${suitI(v.trump, 16)}`, 1500);
      else if (ev.act === 'close') bubble(ev.seat, t.closes, 1500);
      else if (ev.act === 'claim') bubble(ev.seat, t.claim, 1300);
      return;
    }
    if (ev.k === 'play') return onPlay(ev, v);
    if (ev.k === 'trick') return onTrick(ev, v);
    if (ev.k === 'handEnd') { cur = v; shownTrick = null; render(); if (!ev.over) await handEndSheet(ev, v); return; }
    if (ev.k === 'matchEnd') return matchEnd(ev, v);
    cur = v; render();
  }
  async function onPlay(ev, v) {
    const before = cur || v, c = ev.card, pos = ev.seat === 0 ? 'b' : 't';
    const srcEl = ev.seat === 0 ? root.querySelector(`#snHand [data-id="${c.id}"]`) : root.querySelector(`.brseat[data-s="1"]`);
    const from = srcEl ? rectOf(srcEl) : { left: innerWidth / 2, top: 100, width: 30, height: 45 };
    shownTrick = before.trick.concat([{ seat: ev.seat, card: c }]);
    cur = v; render();
    if (ev.decl) bubble(ev.seat, `${suitI(ev.decl.suit, 16)} ${ev.decl.pts}`, 1700);
    const el = root.querySelector(`#snTrick .brt.${pos} .tbc`);
    if (el) { el.style.visibility = 'hidden'; await fly(el.innerHTML, from, rectOf(el), 300); el.style.visibility = ''; }
    if (v.trick.length !== 0) shownTrick = null;
  }
  async function onTrick(ev, v) {
    await sleep(450);
    const els = [...root.querySelectorAll('#snTrick .tbc')], to = ev.winner === 0 ? rectOf($('#snHand')) : rectOf(root.querySelector('.brseat[data-s="1"]') || $('#snHand'));
    const rects = els.map(rectOf), htmls = els.map(e => e.innerHTML); els.forEach(e => e.style.visibility = 'hidden');
    await Promise.all(rects.map((r, i) => fly(htmls[i], r, { left: to.left + to.width / 2 - 8, top: to.top + to.height / 2 - 12, width: 16, height: 24 }, 320 + i * 30)));
    shownTrick = null;
    if (ev.trumpTo !== null && ev.trumpTo !== undefined) {   // the last draw: the face-up trump goes to the loser of the trick
      const tc = root.querySelector('#snStock .sntc'), dst = ev.trumpTo === 0 ? $('#snHand') : root.querySelector('.brseat[data-s="1"]');
      if (tc && dst) { const r = rectOf(tc), d = rectOf(dst), html = tc.innerHTML; tc.style.visibility = 'hidden'; bubble(ev.trumpTo, `${esc(nameOf(ev.trumpTo))} ${tx().takesTrump}`, 1500); await fly(html, r, { left: d.left + d.width / 2 - r.width / 2, top: d.top, width: r.width, height: r.height }, 520); }
    }
    cur = v; render();
  }
  function resultHTML(ev) {
    const t = tx(), r = ev.result, w = r.winner;
    const body = [0, 1].map(i => `<tr${i === w ? ' class="w"' : ''}><td>${i === 0 ? t.you : esc(nameOf(i))}</td><td>${r.won[i]}</td><td>${r.pts[i]}</td><td>${i === w ? '+' + r.game : ''}</td><td><b>${ev.scores[i]}</b></td></tr>`).join('');
    return `<h3>${esc(nameOf(w))} +${r.game}</h3><p class="muted">${t.why[r.why](esc(nameOf(r.why === 'closeFail' || r.why === 'false' ? 1 - w : w)))}</p>
      <table class="pis utab"><thead><tr><th></th><th>${t.tricks}</th><th>${t.points}</th><th></th><th>${t.total}</th></tr></thead><tbody>${body}</tbody></table>`;
  }
  function handEndSheet(ev) {
    const t = tx(), html = resultHTML(ev);
    api.openSheet(`${html}<div class="btns"><button class="pri" id="snNext">${t.next}</button></div>`, s => {
      s.querySelector('#snNext').onclick = () => {
        if (mode === 'net') { ctx.send({ a: 'next' }); const b = s.querySelector('#snNext'); b.disabled = true; b.textContent = api.L().waitOthers(Math.max(1, ctx.nextN || 0), ctx.nextOf || 2); }
        else { api.closeSheet(); if (nextRes) { const r = nextRes; nextRes = null; r(); } }
      };
    });
  }
  async function matchEnd(ev) {
    const t = tx(), won = ev.winner === 0, sc = ev.scores, order = ev.winner === 0 ? [0, 1] : [1, 0];
    const html = `<h3>${won ? t.won : t.lost}</h3><table class="pis utab"><thead><tr><th></th><th>${t.games}</th></tr></thead><tbody>${order.map(i => `<tr${i === ev.winner ? ' class="w"' : ''}><td>${i === 0 ? t.you : esc(nameOf(i))}</td><td><b>${sc[i]}</b></td></tr>`).join('')}</tbody></table>`;
    if (mode === 'net') { if (ctx.matchDone) ctx.matchDone(); } else { clearSave(); record(won); }
    await api.fx(won, { cards: won ? [] : [...root.querySelectorAll('#snHand .tbc')], stats: html });
    const btns = mode === 'net'
      ? `<button class="sec" id="snX">${t.home}</button><button class="sec" id="snT">${api.L().tables}</button><button class="pri" id="snA">${api.L().playAgain}</button>`
      : `<button class="sec" id="snX">${t.home}</button><button class="pri" id="snA">${t.again}</button>`;
    api.openSheet(`${html}<p class="muted" id="ratingLine">${ctx && ctx.rating ? `${api.L().rating} ${ctx.rating.r} (${ctx.rating.d >= 0 ? '+' : ''}${ctx.rating.d})` : ''}</p><div class="btns">${btns}</div>`, s => {
      s.querySelector('#snX').onclick = () => { api.closeSheet(); leave(); };
      const T2 = s.querySelector('#snT'); if (T2) T2.onclick = () => { api.closeSheet(); leave(); ctx.lobby('n'); };
      s.querySelector('#snA').onclick = () => {
        if (mode === 'net') { ctx.send({ a: 'again' }); const b = s.querySelector('#snA'); b.disabled = true; b.textContent = api.L().waitOthers(1, ctx.againOf || 1); }
        else { api.closeSheet(); start(); }
      };
    });
  }

  // ---------------------------------------------------------------- offline match
  const ckpt = at => { if (!st) return; api.S.snapsSave = { st: JSON.stringify(st), at, levels, names: offNames, t: Date.now() }; api.save(); };
  const clearSave = () => { if (api.S.snapsSave) { api.S.snapsSave = null; api.save(); } };
  const hasSaved = () => !!(api && api.S.snapsSave);
  function record(won) { const S = api.S; S.snapsStats = S.snapsStats || {}; const r = S.snapsStats[levels[1]] = S.snapsStats[levels[1]] || [0, 0]; r[won ? 0 : 1]++; api.save(); }
  function makeHost(opts, saved) {
    const h = {
      opts, saved, st: null, turn: null, fromHuman: false,
      io: { sleep: ms => sleep(ms), level: s => hsw.on ? 'cardshark' : levels[s], send: (seat, m) => { if (m.t === 'reject') api.toast(tx().err[m.rule] || tx().err.bad); }, waitNext: () => new Promise(res => { nextRes = res; }) },
      emit(ev) { const v = N.view(h.st, 0); v.turn = h.turn === null ? null : h.turn; enqueue(() => handle(ev, v)); },
      checkpoint: async at => ckpt(at),
      async getAction(seat, req, bot) {
        h.fromHuman = false;
        if (seat === 0) {
          await chain;
          const tk = (+api.S.takeover || 0) * 1000, my = tok;
          const a = await new Promise(res => {
            askRes = res; myReq = req; cur = N.view(h.st, 0); cur.turn = 0; render();
            api.hint.offer(root, { compute: () => api.hint.asCardshark(hsw, bot), show: hintShow });
            const arm = () => { clearTimeout(idleTimer); if (tk) idleTimer = setTimeout(() => { if (askRes === res) { askRes = null; myReq = null; render(); res(null); } }, tk); };
            arm(); root.onpointerdown = arm;
          });
          api.hint.off();
          if (my !== tok) throw new Abort();
          if (a) { h.fromHuman = true; return a; }
          return bot();
        }
        await sleep(600 + Math.random() * 400);
        return bot();
      }
    };
    Object.defineProperty(h, 'st', { get() { return st; }, set(v) { st = v; } });
    return h;
  }
  function begin(saved) {
    api.closeSheet(); show(); mode = 'off'; chain = Promise.resolve(); cur = null; tok++; myReq = null; shownTrick = null;
    const S = api.S;
    if (!saved) {
      clearSave();
      const lv = S.nLevel || 'cardshark'; levels = [lv, lv];
      const pn = api.pickBotNames({ 1: lv }); offNames = [null, pn[1]];
      st = null;
    } else { levels = saved.levels; offNames = saved.names; }
    const opts = saved ? JSON.parse(saved.st).opts : optsFrom(k => S[k]);
    N.run(makeHost(opts, saved ? { st: saved.st, at: saved.at } : null)).catch(e => { if (!(e instanceof Abort)) console.error(e); });
  }
  const start = () => begin(null);
  const resume = () => begin(api.S.snapsSave);

  // ---------------------------------------------------------------- online
  function onNet(m, c) {
    ctx = c; mode = 'net';
    if (m.t === 'start') { show(); chain = Promise.resolve(); cur = null; myReq = null; shownTrick = null; tok++; if (m.names) ctx.names = m.names; api.closeSheet(); return; }
    if (!root || root.hidden) { if (m.t === 'state' || m.t === 'ev') show(); else return; }
    if (m.names) ctx.names = m.names;
    if (m.t === 'state') { cur = m.view; shownTrick = null; render(); return; }
    if (m.t === 'ev') { if (m.ev.k === 'deal') { api.closeSheet(); ctx.nextN = 0; } const v = m.view; enqueue(() => handle(m.ev, v)); return; }
    if (m.t === 'ask') { const req = m.req; enqueue(() => { const a = document.querySelector('#awayPill'); if (a) a.remove(); myReq = req; if (cur) cur.can = { swap: !!req.swap, close: !!req.close, claim: !!req.claim }; render(); }); return; }
    if (m.t === 'away') { myReq = null; render(); showAway(); return; }
    if (m.t === 'reject') { api.toast(tx().err[m.rule] || tx().err.bad); return; }
    if (m.t === 'bots') { ctx.botSeats = m.seats; return; }
    if (m.t === 'rating') { ctx.rating = m.change; const el = document.querySelector('#ratingLine'); if (el && m.change) el.textContent = `${api.L().rating} ${m.change.r} (${m.change.d >= 0 ? '+' : ''}${m.change.d})`; return; }
    if (m.t === 'next') { ctx.nextN = m.n; ctx.nextOf = m.of; const b = document.querySelector('#snNext'); if (b && b.disabled) b.textContent = api.L().waitOthers(m.n, m.of); return; }
    if (m.t === 'again') { ctx.againOf = m.of; const b = document.querySelector('#snA'); if (b && b.disabled) b.textContent = api.L().waitOthers(m.n, m.of); return; }
    if (m.t === 'error') { api.toast(String(m.msg || 'error')); return; }
  }
  function showAway() {
    let el = document.querySelector('#awayPill');
    if (!el) { el = document.createElement('button'); el.id = 'awayPill'; root.appendChild(el); }
    el.innerHTML = `<span class="ap-s">${api.L().botPlays}</span><b>${api.L().takeOver}</b>`;
    el.onclick = () => { ctx.send({ a: 'back' }); el.remove(); };
  }
  return { init, start, resume, hasSaved, onNet, tx, TX, rows, optsFrom, PFX, get state() { return st; } };
})();
if (typeof module !== 'undefined') module.exports = SnapsUI;
