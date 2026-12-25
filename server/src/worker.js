// Cardshark online: one Worker routing requests, and three kinds of Durable Objects:
//  Table    – one per table: seats, the live match (Runner), turn timers, bot takeover
//  Lobby    – the list of open tables
//  Registry – player records (name, rating, wins/losses per game)
import runnerMod from './runner.js';
const { Runner } = runnerMod;
import prefMod from './pref.js';
import ultiMod from './ulti.js';
import snapsMod from './snaps.js';
import pileMod from './pile.js';

const LEVELS = ['novice', 'average', 'pro', 'cardshark'];
// strength of each level per game (Elo). Average keeps the rating new players start at; the steps to Novice, Pro and
// Cardshark come from bot-vs-bot matches (v140: one seat or pair a level up against the rest, 600 to 20,000 matches a pairing,
// win share turned into a rating gap with the same formula the ratings use below; steps capped at 400)
const TIER = {
  b: { novice: 1005, average: 1134, pro: 1250, cardshark: 1335 },
  t: { novice: 995, average: 1144, pro: 1405, cardshark: 1540 },
  h: { novice: 1010, average: 1109, pro: 1260, cardshark: 1325 },
  p: { novice: 690, average: 1080, pro: 1155, cardshark: 1240 },
  r: { novice: 680, average: 1080, pro: 1150, cardshark: 1235 },
  g: { novice: 845, average: 1080, pro: 1115, cardshark: 1145 },   // Gin (game r, variant gin): rated on its own
  l: { novice: 890, average: 1080, pro: 1130, cardshark: 1175 },
  a: { novice: 800, average: 1200, pro: 1345, cardshark: 1410 },
  c: { novice: 850, average: 1250, pro: 1650, cardshark: 1720 },
  f: { novice: 995, average: 1100, pro: 1190, cardshark: 1320 },
  i: { novice: 1010, average: 1100, pro: 1140, cardshark: 1175 },
  n: { novice: 960, average: 1200, pro: 1600, cardshark: 1650 },
  w: { novice: 1000, average: 1000, pro: 1000, cardshark: 1000 },   // War is all luck: not rated
  j: { novice: 1000, average: 1150, pro: 1300, cardshark: 1420 },
};
// the key a game is rated under: Gin runs as game r but keeps its own rating
const rateKey = (game, o) => game === 'r' && o && o.variant === 'gin' ? 'g' : game;
const PAUSE_ASK_MS = 30000;    // how long the others have to answer a request to pause
let TURN_MS = 30000;          // time to play before the bot takes the turn (env TURN_MS overrides, for testing)
const STALE_MS = 30 * 60e3;   // waiting tables disappear after 30 minutes

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
// first letters [hr, en] of each bot name, per level (same order as BOT_NAMES in index.html)
const BOT_INITIALS = {"novice": [["Z", "H"], ["K", "R"], ["H", "H"], ["V", "S"], ["M", "M"], ["P", "D"], ["K", "T"], ["P", "S"], ["J", "L"], ["L", "F"]], "average": [["J", "D"], ["K", "H"], ["K", "G"], ["Z", "Z"], ["Ž", "G"], ["B", "B"], ["L", "M"], ["K", "K"], ["J", "B"], ["D", "B"]], "pro": [["L", "F"], ["R", "L"], ["K", "M"], ["L", "W"], ["V", "O"], ["S", "F"], ["J", "H"], ["S", "O"], ["G", "C"], ["H", "H"]], "cardshark": [["L", "L"], ["T", "T"], ["V", "W"], ["M", "B"], ["O", "O"], ["J", "J"], ["L", "L"], ["P", "P"], ["K", "C"], ["O", "E"]]};
// bots in one match get names with first letters that differ from each other and from the humans (in Croatian and English)
function pickBotIndexes(botSeats, humanInitials) {
  const hr = new Set(humanInitials.map(h => h[0])), en = new Set(humanInitials.map(h => h[1]));
  const out = {};
  const place = k => {
    if (k === botSeats.length) return true;
    const { s, lv } = botSeats[k];
    const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5);
    for (const i of order) {
      const [h, e] = BOT_INITIALS[lv][i];
      if (hr.has(h) || en.has(e)) continue;
      hr.add(h); en.add(e); out[s] = i;
      if (place(k + 1)) return true;
      hr.delete(h); en.delete(e); delete out[s];
    }
    return false;
  };
  if (!place(0)) for (const { s, lv } of botSeats) out[s] = Math.floor(Math.random() * 10); // cannot happen with 10 names per level
  return out;
}
// player names: no markup characters, and never the '@level:n' form the app reads as a bot name
const clean = s => String(s || '').replace(/[<>&"'`]/g, '').replace(/^[@\s]+/, '').trim().slice(0, 16) || 'Player';
// table options: only the known settings, with values from the allowed set (anything else is dropped)
const TARGETS = { b: [2, 3, 4], t: [21, 31, 41], h: [501, 701, 1001] };
const DEF_TARGET = { b: 3, t: 41, h: 1001 };
const B_MODES = { p4: { players: 4, activeSeats: [0, 1, 2, 3] }, s4: { players: 4, solo: true, activeSeats: [0, 1, 2, 3] }, s3: { players: 3, activeSeats: [0, 1, 3] }, d2: { players: 2, double: true, activeSeats: [0, 2] } };
// the host may fix the strength of the bots at the table ('auto' = follow the humans' ratings)
// seconds a player may sit idle before a bot plays for them; 0 = never (capped at five minutes so a table cannot hang), default as before
const TAKEOVER = [5, 10, 15, 20, 25, 30];
const takeoverOpt = v => (v === 0 || v === '0' || v === 'never') ? 0 : TAKEOVER.includes(+v) ? +v : 30;
const botLevel = (game, v) => TIER[game] && Object.keys(TIER[game]).includes(v) ? v : 'auto';
function cleanOpts(game, o) {
  const base = cleanOptsGame(game, o), src = o && typeof o === 'object' ? o : {};
  return { ...base, oppLevel: botLevel(game, src.oppLevel), partnerLevel: botLevel(game, src.partnerLevel), takeover: takeoverOpt(src.takeover) };
}
function cleanOptsGame(game, o) {
  o = o && typeof o === 'object' ? o : {};
  if (game === 'p') {
    const players = Math.max(2, Math.min(6, Math.floor(+o.players) || 6));
    return { players, activeSeats: Array.from({ length: players }, (_, s) => s), variant: o.variant === 'draw' ? 'draw' : 'holdem', blinds: o.blinds === 'fast' ? 'fast' : 'slow' };
  }
  if (game === 'r' && o.variant === 'gin') return { players: 2, activeSeats: [0, 1], variant: 'gin', target: +o.target === 50 ? 50 : 100 };
  if (game === 'r') {
    const players = Math.max(2, Math.min(6, Math.floor(+o.players) || 4));
    return { players, activeSeats: Array.from({ length: players }, (_, s) => s), target: [0, 501, 1001].includes(+o.target) ? +o.target : 501 };
  }
  if (game === 'f') return { ...prefMod.cleanOpts(o), activeSeats: [0, 1, 2] };
  if (game === 'i') return { ...ultiMod.cleanOpts(o), activeSeats: [0, 1, 2] };
  if (game === 'n') return { ...snapsMod.cleanOpts(o), activeSeats: [0, 1] };
  if (game === 'w' || game === 'j') { const c = pileMod.cleanOpts(game, o); return { ...c, activeSeats: Array.from({ length: c.players }, (_, s) => s) }; }
  if (game === 'c') return { players: 4, activeSeats: [0, 1, 2, 3] };
  if (game === 'a') {
    const players = [2, 3, 4].includes(Math.floor(+o.players)) ? Math.floor(+o.players) : 2;
    return { players, activeSeats: Array.from({ length: players }, (_, s) => s), target: [51, 101].includes(+o.target) ? +o.target : 101 };
  }
  if (game === 'l') {
    const players = Math.max(2, Math.min(6, Math.floor(+o.players) || 4));
    const flag = (k, d) => typeof o[k] === 'boolean' ? o[k] : d;
    const variant = ['flip', 'nomercy'].includes(o.variant) ? o.variant : 'classic';
    return { players, activeSeats: Array.from({ length: players }, (_, s) => s), variant,
      target: [0, 250, 500].includes(+o.target) ? +o.target : 500,
      stack: variant === 'nomercy' || flag('stack', false), sevenO: variant === 'classic' && flag('sevenO', false),
      jumpIn: variant === 'classic' && flag('jumpIn', false), drawUntil: variant !== 'nomercy' && flag('drawUntil', false),
      pace: ['slow', 'normal', 'fast'].includes(o.pace) ? o.pace : 'normal' };
  }
  const target = TARGETS[game].includes(+o.target) ? +o.target : DEF_TARGET[game];
  if (game === 'b') return { ...(B_MODES[o.mode] || B_MODES.p4), mode: B_MODES[o.mode] ? o.mode : 'p4', target };
  if (game === 'h') return { players: 4, activeSeats: [0, 1, 2, 3], target };
  const players = +o.players === 2 ? 2 : 4;
  const activeSeats = players === 2 ? [0, 2] : [0, 1, 2, 3];
  const flag = (k, d) => typeof o[k] === 'boolean' ? o[k] : d;
  return { players, activeSeats, target, akuze: flag('akuze', true), longNap: flag('longNap', false), nameMiss: flag('nameMiss', false), thirdsToLast: flag('thirdsToLast', false), signals: flag('signals', true), clockwise: flag('clockwise', false) };
}
const nearestLevel = (g, r) => LEVELS.reduce((a, b) => Math.abs(TIER[g][b] - r) < Math.abs(TIER[g][a] - r) ? b : a);

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const lobby = env.LOBBY.get(env.LOBBY.idFromName('lobby'));
    const registry = env.REGISTRY.get(env.REGISTRY.idFromName('registry'));
    if (p === '/api/tables' && req.method === 'GET') return lobby.fetch('https://do/list');
    if (p === '/api/tables' && req.method === 'POST') {
      const b = await req.json().catch(() => ({}));
      if (!['b', 't', 'h', 'p', 'r', 'l', 'a', 'c', 'f', 'i', 'n', 'w', 'j'].includes(b.game)) return json({ error: 'game' }, 400);
      const pid = String(b.pid || ''); if (!/^[a-f0-9]{8,64}$/.test(pid)) return json({ error: 'pid' }, 400);
      const id = rid();
      const t = env.TABLE.get(env.TABLE.idFromName(id));
      const r = await t.fetch('https://do/init', { method: 'POST', body: JSON.stringify({ id, game: b.game, opts: cleanOpts(b.game, b.opts), host: pid, hostName: clean(b.name) }) });
      return json(await r.json());
    }
    let m = p.match(/^\/api\/table\/([a-z0-9]{4})\/ws$/);
    if (m) return env.TABLE.get(env.TABLE.idFromName(m[1])).fetch(req);
    m = p.match(/^\/api\/player\/([a-f0-9]{8,64})$/);
    if (m && req.method === 'GET') return registry.fetch('https://do/get?pid=' + m[1]);
    if (p === '/api/health') return json({ ok: true });
    return json({ error: 'not found' }, 404);
  },
};

// ------------------------------------------------------------------ Lobby
export class Lobby {
  constructor(state) { this.state = state; }
  async fetch(req) {
    const url = new URL(req.url);
    let tables = (await this.state.storage.get('tables')) || {};
    const now = Date.now();
    for (const id in tables) if (now - tables[id].updated > (tables[id].status === 'waiting' ? STALE_MS : 4 * 3600e3)) delete tables[id];
    if (url.pathname === '/upsert') { const t = await req.json(); tables[t.id] = { ...t, updated: now }; }
    else if (url.pathname === '/remove') { const t = await req.json(); delete tables[t.id]; }
    await this.state.storage.put('tables', tables);
    if (url.pathname === '/list') return json({ tables: Object.values(tables).filter(t => t.status === 'waiting').sort((a, b) => b.updated - a.updated) });
    return json({ ok: true });
  }
}

// ------------------------------------------------------------------ Registry (player records)
export class Registry {
  constructor(state) { this.state = state; }
  blank(name) { const zero = () => Object.fromEntries(Object.keys(TIER).map(g => [g, 0])); return { name, r: { ...Object.fromEntries(Object.entries(TIER).map(([g, t]) => [g, t.average])) }, w: zero(), l: zero() }; }
  normalize(record, name = 'Player') {
    const base = this.blank(record && record.name || name);
    if (!record) return base;
    return { ...base, ...record, r: { ...base.r, ...(record.r || {}) }, w: { ...base.w, ...(record.w || {}) }, l: { ...base.l, ...(record.l || {}) } };
  }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/get') {
      const pid = url.searchParams.get('pid');
      return json(this.normalize(await this.state.storage.get('p:' + pid)));
    }
    if (url.pathname === '/many') {           // ratings for a table
      const { pids } = await req.json(); const out = {};
      for (const pid of pids) out[pid] = this.normalize(await this.state.storage.get('p:' + pid));
      return json(out);
    }
    if (url.pathname === '/result') {         // { game, teams: [[pid...],[pid...]], botR: [r0, r1] per team for bot seats, winner, names }
      const b = await req.json(), g = b.game, K = 24;
      const recs = {};
      for (const team of b.teams) for (const s of team) if (s.pid) recs[s.pid] = this.normalize(await this.state.storage.get('p:' + s.pid), s.name);
      const teamR = b.teams.map(team => team.reduce((x, s) => x + (s.pid ? recs[s.pid].r[g] : s.r), 0) / team.length);
      const changes = {};
      if (b.teams.length > 2) {
        // each player's chance to be the one winner: 10^(r/400) shared out over the table (equal players get 1/n each);
        // up to v139 it averaged two-player chances, which put an equal player at 1/2 and drained everyone's rating
        const pow = teamR.map(r => Math.pow(10, r / 400)), sum = pow.reduce((x, y) => x + y, 0);
        b.teams.forEach((team, i) => {
          const exp = pow[i] / sum;
          const score = b.winner === i ? 1 : 0;
          for (const s of team) if (s.pid) {
            const rec = recs[s.pid], d = Math.round(K * (score - exp));
            rec.r[g] += d; if (score) rec.w[g]++; else rec.l[g]++;
            changes[s.pid] = { d, r: rec.r[g] };
          }
        });
        for (const pid in recs) await this.state.storage.put('p:' + pid, recs[pid]);
        return json(changes);
      }
      b.teams.forEach((team, i) => {
        const exp = 1 / (1 + Math.pow(10, (teamR[1 - i] - teamR[i]) / 400)), score = b.winner === i ? 1 : 0;
        for (const s of team) if (s.pid) {
          const rec = recs[s.pid]; rec.name = s.name;
          const d = Math.round(K * (score - exp));
          rec.r[g] += d; if (score) rec.w[g]++; else rec.l[g]++;
          changes[s.pid] = { d, r: rec.r[g] };
        }
      });
      for (const pid in recs) await this.state.storage.put('p:' + pid, recs[pid]);
      return json(changes);
    }
    return json({ error: 'not found' }, 404);
  }
}

// ------------------------------------------------------------------ Table
export class Table {
  constructor(state, env) {
    this.state = state; this.env = env; if (env.TURN_MS) TURN_MS = +env.TURN_MS;
    this.info = null;            // { id, game, opts, host, status, seats: [{pid,name}|null x4] }
    this.socks = new Map();      // pid -> ws
    this.asks = new Map();       // seat -> { resolve, timer, req }
    this.away = new Set();       // seats whose player timed out (bot plays until they act again)
    this.levels = {};            // seat -> bot level
    this.nextVotes = null; this.runner = null; this.ratings = {};
    this.gate = null;            // set while the match is paused: { p: Promise, open() }
    this.pauseReq = null;        // a pause someone asked for: { by, need: [seats], yes: Set, timer, deadline }
  }
  lobby() { return this.env.LOBBY.get(this.env.LOBBY.idFromName('lobby')); }
  registry() { return this.env.REGISTRY.get(this.env.REGISTRY.idFromName('registry')); }
  async load() { if (!this.info) this.info = (await this.state.storage.get('info')) || null; }
  async save() { await this.state.storage.put('info', this.info); }
  publicInfo() { const i = this.info; return { id: i.id, game: i.game, opts: i.opts, activeSeats: i.opts.activeSeats || [0, 1, 2, 3], hostName: i.hostName, status: i.status, seats: i.seats.map(s => s ? { name: s.name, bot: !!s.bot, level: s.level || null, host: !!s.pid && s.pid === i.host } : null) }; }
  seatMod() { return ['p', 'r', 'l', 'a', 'f', 'i', 'n', 'w', 'j'].includes(this.info.game) ? this.info.seats.length : 4; }
  async announce() {
    await this.save();
    const info = this.publicInfo();
    for (const [pid, ws] of this.socks) this.sendWs(ws, { t: 'table', info, mySeat: this.seatOf(pid), isHost: pid === this.info.host });
    await this.lobby().fetch('https://do/upsert', { method: 'POST', body: JSON.stringify({ id: info.id, game: info.game, opts: info.opts, hostName: info.hostName, status: info.status, seats: info.seats.map(s => s && s.name) }) });
  }
  seatOf(pid) { return this.info.seats.findIndex(s => s && s.pid === pid); }
  sendWs(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch (e) { } }
  sendSeat(seat, msg) { const s = this.info.seats[seat]; if (!s || !s.pid) return; const ws = this.socks.get(s.pid); if (ws) this.sendWs(ws, msg); }

  async fetch(req) {
    await this.load();
    const url = new URL(req.url);
    if (url.pathname === '/init') {
      const b = await req.json();
      const nSeats = Math.max(...(b.opts.activeSeats || [0, 1, 2, 3])) + 1;
      this.info = { id: b.id, game: b.game, opts: b.opts, host: b.host, hostName: b.hostName, status: 'waiting', seats: Array(nSeats).fill(null), created: Date.now() };
      await this.announce();
      return json({ id: b.id });
    }
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected websocket' }, 400);
    if (!this.info) return json({ error: 'no such table' }, 404);
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    server.accept();
    let pid = null;
    server.addEventListener('message', ev => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } this.onMsg(server, m, p => { pid = p; }, () => pid).catch(() => { }); });
    server.addEventListener('close', () => { if (pid && this.socks.get(pid) === server) this.socks.delete(pid); this.onLeave(pid).catch(() => { }); });
    return new Response(null, { status: 101, webSocket: client });
  }

  async onMsg(ws, m, setPid, getPid) {
    const i = this.info;
    if (m.a === 'hello') {
      const pid = String(m.pid || '').slice(0, 64); if (!/^[a-f0-9]{8,64}$/.test(pid)) return;
      setPid(pid); this.socks.set(pid, ws);
      const seat = this.seatOf(pid);
      if (seat >= 0) { i.seats[seat].name = clean(m.name); this.away.delete(seat); this.pushBots(); }
      if (i.status === 'playing' && !this.runner) await this.resume();
      this.sendWs(ws, { t: 'table', info: this.publicInfo(), mySeat: seat, isHost: pid === i.host });
      if (i.status === 'playing' && seat >= 0 && this.runner) {
        const view = this.runner.snapshot(seat);
        if (view) this.sendWs(ws, { t: 'state', view, names: this.namesFor(seat) });
        const a = this.asks.get(seat); if (a && !this.gate) this.sendWs(ws, { t: 'ask', req: a.req, ms: Math.max(0, a.deadline - Date.now()) });
        if (this.gate) this.sendWs(ws, { t: 'pause', state: 'paused', by: this.pauseName(i.paused && i.paused.by) });
        else if (this.pauseReq) {
          const r = this.pauseReq, ms = Math.max(0, r.deadline - Date.now());
          if (r.by === seat) this.sendWs(ws, { t: 'pause', state: 'asking', n: r.yes.size, of: r.need.length, ms });
          else if (r.need.includes(seat) && !r.yes.has(seat)) this.sendWs(ws, { t: 'pause', state: 'ask', by: this.pauseName(r.by), ms });
        }
      }
      return;
    }
    const pid = getPid(); if (!pid) return;
    const seat = this.seatOf(pid);
    // seat changes are cheap to send and costly to broadcast: at most a few per second per socket
    if (m.a === 'sit' || m.a === 'stand') { const now = Date.now(); ws.recent = (ws.recent || []).filter(t => now - t < 2000); if (ws.recent.length >= 6) return; ws.recent.push(now); }
    if (m.a === 'sit' && i.status === 'waiting') {
      const s = m.seat | 0; if (!(i.opts.activeSeats || [0, 1, 2, 3]).includes(s) || i.seats[s]) return;
      if (seat >= 0) i.seats[seat] = null;
      i.seats[s] = { pid, name: clean(m.name) };
      await this.announce(); return;
    }
    if (m.a === 'stand' && i.status === 'waiting' && seat >= 0) { i.seats[seat] = null; await this.announce(); return; }
    if (m.a === 'start' && i.status === 'waiting' && pid === i.host && seat >= 0) { await this.start(); return; }
    if (seat < 0) return;
    if (m.a === 'pause') { await this.askPause(seat, ws); return; }
    if (m.a === 'pauseVote') { await this.pauseVote(seat, m.yes === true); return; }
    if (m.a === 'pauseCancel') { if (this.pauseReq && this.pauseReq.by === seat) this.endPauseReq('cancelled', seat); return; }
    if (m.a === 'resume') { await this.unpause(seat); return; }
    if (m.a === 'move' && this.gate) return;   // paused: nobody moves until it is resumed
    if (m.a === 'move') { if (this.away.delete(seat)) this.pushBots(); const a = this.asks.get(seat); if (a) { clearTimeout(a.timer); this.asks.delete(seat); a.resolve(m); } return; }
    if (m.a === 'back') { this.away.delete(seat); this.pushBots(); return; }
    if (m.a === 'act') { if (this.away.delete(seat)) this.pushBots(); if (this.runner && !this.gate) this.runner.onAct(seat, m); return; }
    if (m.a === 'next' && this.nextVotes) { this.nextVotes.add(seat); this.checkNext(); return; }
    if (m.a === 'again' && i.status === 'over') { (this.againVotes = this.againVotes || new Set()).add(seat); await this.checkAgain(); return; }
  }
  async onLeave(pid) {
    const i = this.info; if (!i || !pid) return;
    const seat = this.seatOf(pid);
    if (i.status === 'waiting' && seat >= 0) {
      i.seats[seat] = null;
      // nobody left at a waiting table: take it off the list
      if (!this.humanSeats().length && !this.socks.size) { i.status = 'done'; await this.save(); await this.lobby().fetch('https://do/remove', { method: 'POST', body: JSON.stringify({ id: i.id }) }); }
      else await this.announce();
    }
    if (i.status === 'playing' && seat >= 0) { const a = this.asks.get(seat); if (a) { clearTimeout(a.timer); this.asks.delete(seat); a.resolve(null); } this.pushBots(); }
    if (i.status === 'over' && this.againVotes && this.againVotes.size) await this.checkAgain();
    if (this.nextVotes) this.checkNext();
    if (this.pauseReq) await this.checkPause();
  }

  // ---- pause: a player asks, every other human still at the table agrees, and the match waits until someone resumes it
  pauseName(seat) { const s = this.info.seats[seat]; return s && !s.bot ? s.name || '' : ''; }
  // the humans who must agree: connected, and not left to a bot because they stopped answering
  pauseVoters(except) { return this.humanSeats().filter(s => s !== except && this.socks.has(this.info.seats[s].pid) && !this.away.has(s)); }
  async askPause(seat, ws) {
    if (this.info.status !== 'playing' || !this.runner || this.gate || this.pauseReq) return;
    const now = Date.now(); if (ws.pauseAt && now - ws.pauseAt < 15000) return;   // no stream of popups for the others
    ws.pauseAt = now;
    const need = this.pauseVoters(seat);
    if (!need.length) { await this.pause(seat); return; }
    const ms = PAUSE_ASK_MS;
    this.pauseReq = { by: seat, need, yes: new Set(), deadline: now + ms, timer: setTimeout(() => this.endPauseReq('timeout', -1), ms) };
    for (const s of need) this.sendSeat(s, { t: 'pause', state: 'ask', by: this.pauseName(seat), ms });
    this.sendSeat(seat, { t: 'pause', state: 'asking', n: 0, of: need.length, ms });
  }
  async pauseVote(seat, yes) {
    const r = this.pauseReq; if (!r || !r.need.includes(seat)) return;
    if (!yes) { this.endPauseReq('declined', seat); return; }
    r.yes.add(seat); await this.checkPause();
  }
  async checkPause() {
    const r = this.pauseReq; if (!r) return;
    if (!this.humanSeats().includes(r.by) || !this.socks.has(this.info.seats[r.by].pid)) { this.endPauseReq('cancelled', r.by); return; }
    r.need = r.need.filter(s => this.socks.has(this.info.seats[s].pid));   // someone who left cannot answer
    if (r.need.every(s => r.yes.has(s))) { clearTimeout(r.timer); this.pauseReq = null; await this.pause(r.by); return; }
    this.sendSeat(r.by, { t: 'pause', state: 'asking', n: r.yes.size, of: r.need.length, ms: Math.max(0, r.deadline - Date.now()) });
  }
  endPauseReq(why, seat) {
    const r = this.pauseReq; if (!r) return;
    clearTimeout(r.timer); this.pauseReq = null;
    const msg = { t: 'pause', state: why, by: seat >= 0 ? this.pauseName(seat) : '' };
    for (const s of [r.by, ...r.need]) this.sendSeat(s, msg);
  }
  // stop the clock: turn timers keep the time that was left, and the runner waits at its next step
  async pause(by) {
    if (this.gate || this.info.status !== 'playing') return;
    let open; const p = new Promise(r => { open = r; });
    this.gate = { p, open };
    const now = Date.now();
    for (const a of this.asks.values()) { clearTimeout(a.timer); a.left = Math.max(0, a.deadline - now); }
    if (this.nextVotes) { clearTimeout(this.nextTimer); this.nextLeft = Math.max(0, this.nextDeadline - now); }
    this.info.paused = { by }; await this.save();
    const msg = { t: 'pause', state: 'paused', by: this.pauseName(by) };
    for (const s of this.humanSeats()) this.sendSeat(s, msg);
  }
  async unpause(seat) {
    if (!this.gate) return;
    const g = this.gate; this.gate = null; this.info.paused = null;
    const now = Date.now();
    // everyone gets a fair moment to look at the table again before a turn can run out
    for (const [s, a] of this.asks) {
      const ms = Math.max(a.left || 0, 10000); a.deadline = now + ms; a.timer = setTimeout(a.fire, ms);
      this.sendSeat(s, { t: 'ask', req: a.req, ms });
    }
    if (this.nextVotes) { const ms = Math.max(this.nextLeft || 0, 5000); this.nextDeadline = now + ms; this.nextTimer = setTimeout(() => this.doneNext(), ms); }
    await this.save();
    const msg = { t: 'pause', state: 'resumed', by: this.pauseName(seat) };
    for (const s of this.humanSeats()) this.sendSeat(s, msg);
    g.open();
  }
  async hold() { while (this.gate) await this.gate.p; }
  // a finished table plays again, same seats and options, once every connected player has asked for it
  async checkAgain() {
    const i = this.info; if (!this.againVotes) return;
    const need = this.humanSeats().filter(s => this.socks.has(i.seats[s].pid));
    const n = need.filter(s => this.againVotes.has(s)).length;
    for (const s of need) this.sendSeat(s, { t: 'again', n, of: need.length });
    if (!need.length || n < need.length) return;
    this.againVotes = null; this.away.clear(); this.asks.clear(); this.runner = null; this.nextVotes = null;
    // bots are picked afresh; players who left the table give their seat to a bot
    for (const s of (i.opts.activeSeats || [0, 1, 2, 3])) { const x = i.seats[s]; if (x && (x.bot || !this.socks.has(x.pid))) i.seats[s] = null; }
    await this.start();
  }
  botted() { return this.humanSeats().filter(s => this.away.has(s) || !this.socks.has(this.info.seats[s].pid)); }
  pushBots() {
    if (!this.info || this.info.status !== 'playing') return;
    const b = this.botted();
    for (const s of this.humanSeats()) this.sendSeat(s, { t: 'bots', seats: b.map(x => ((x - s) % this.seatMod() + this.seatMod()) % this.seatMod()) });
  }
  namesFor(me) { const n = {}, mod = this.seatMod(); for (let s = 0; s < this.info.seats.length; s++) { const x = this.info.seats[s]; n[((s - me) % mod + mod) % mod] = x ? x.name : ''; } return n; }
  humanSeats() { return (this.info.opts.activeSeats || [0, 1, 2, 3]).filter(s => this.info.seats[s] && this.info.seats[s].pid); }

  // bot level: the level closest to the average rating of the humans it plays against
  levelFor(seat) {
    const g = rateKey(this.info.game, this.info.opts), hum = this.humanSeats();
    const individual = ['p', 'r', 'g', 'l', 'f', 'i', 'n', 'w', 'j'].includes(g) || (g === 'a' && this.info.opts.players !== 4) || (g === 'b' && (this.info.opts.solo || this.info.opts.players === 3)) || ((g === 'b' || g === 't') && this.info.opts.players === 2);
    const o = this.info.opts, partner = !individual && hum.some(h => h % 2 === seat % 2);
    const fixed = partner ? o.partnerLevel : o.oppLevel;
    if (fixed && fixed !== 'auto' && TIER[g][fixed]) return fixed;
    const opp = hum.filter(s => individual ? s !== seat : s % 2 !== seat % 2), pool = opp.length ? opp : hum;
    if (!pool.length) return 'average';
    const avg = pool.reduce((x, s) => x + (this.ratings[this.info.seats[s].pid]?.r?.[g] ?? TIER[g].average), 0) / pool.length;
    return nearestLevel(g, avg);
  }
  async start() {
    const i = this.info;
    i.status = 'playing';
    const pids = this.humanSeats().map(s => i.seats[s].pid);
    this.ratings = await (await this.registry().fetch('https://do/many', { method: 'POST', body: JSON.stringify({ pids }) })).json();
    const seats = i.opts.activeSeats || [0, 1, 2, 3], botSeats = [];
    for (const s of seats) {
      this.levels[s] = this.levelFor(s);
      if (!i.seats[s]) botSeats.push({ s, lv: this.levels[s] });
    }
    const humanInitials = seats.filter(s => i.seats[s] && !i.seats[s].bot).map(s => { const c = String(i.seats[s].name || 'P').trim().charAt(0).toUpperCase() || 'P'; return [c, c]; });
    const idx = pickBotIndexes(botSeats, humanInitials);
    // the app turns '@level:n' into an animal name for that level (herbivores up to apex predators)
    for (const { s, lv } of botSeats) i.seats[s] = { bot: true, name: '@' + lv + ':' + idx[s], level: lv };
    await this.announce();
    for (const s of (i.opts.activeSeats || [0, 1, 2, 3])) this.sendSeat(s, { t: 'start', names: this.namesFor(s) });
    i.levels = { ...this.levels }; await this.save(); await this.state.storage.delete('game');
    this.runner = new Runner(i.game, i.opts, this.makeIo());
    this.runner.run().then(w => this.finish(w)).catch(e => this.crashed(e));
  }
  makeIo() {
    const i = this.info;
    return {
      // every step of a match goes through sleep, ask or waitNext: a pause holds the match at the next one
      sleep: async ms => { await sleep(ms); await this.hold(); },
      send: (seat, msg) => this.sendSeat(seat, { ...msg, names: undefined }),
      isHuman: seat => !!(i.seats[seat] && i.seats[seat].pid),
      level: seat => this.levels[seat],
      name: seat => i.seats[seat] && i.seats[seat].name,
      ask: async (seat, req) => { await this.hold(); return this.ask(seat, req); },
      askQuick: async (seat, req, ms) => { await this.hold(); return this.askQuick(seat, req, ms); },
      waitNext: async ms => { await this.waitNext(ms); await this.hold(); },
      save: data => this.state.storage.put('game', data),
      away: seat => this.away.has(seat) || !(i.seats[seat] && i.seats[seat].pid && this.socks.has(i.seats[seat].pid)),
      cancel: seat => { const a = this.asks.get(seat); if (a) { clearTimeout(a.timer); this.asks.delete(seat); a.resolve(null); } },
    };
  }
  crashed(e) { this.runner = null; for (const ws of this.socks.values()) this.sendWs(ws, { t: 'error', msg: String(e && e.message) }); }
  // the server restarted mid-match (a deploy, or the platform moving the table): carry on from the last checkpoint
  async resume() {
    if (this.runner) return;
    if (!this.resuming) this.resuming = (async () => {
      const i = this.info, saved = await this.state.storage.get('game');
      if (!saved) { i.status = 'done'; await this.save(); return; }
      this.levels = i.levels || {};
      if (i.paused && !this.gate) { let open; const p = new Promise(r => { open = r; }); this.gate = { p, open }; }   // it was paused when the server went away
      this.runner = new Runner(i.game, i.opts, this.makeIo(), saved);
      this.runner.run().then(w => this.finish(w)).catch(e => this.crashed(e));
    })().finally(() => { this.resuming = null; });
    await this.resuming;
  }
  // the creator's takeover time for this table
  turnMs() { const v = this.info.opts && this.info.opts.takeover; return v === 0 ? 300000 : v ? v * 1000 : TURN_MS; }
  ask(seat, req) {
    const s = this.info.seats[seat], ws = s && s.pid && this.socks.get(s.pid);
    if (!ws || this.away.has(seat)) return sleep(800).then(() => null);   // away: the bot plays this turn
    const ms = this.turnMs();
    return new Promise(resolve => {
      const deadline = Date.now() + ms;
      const fire = () => { this.asks.delete(seat); this.away.add(seat); this.sendSeat(seat, { t: 'away' }); this.pushBots(); resolve(null); };
      const timer = setTimeout(fire, ms);
      this.asks.set(seat, { resolve, timer, req, deadline, fire });
      this.sendWs(ws, { t: 'ask', req, ms });
    });
  }
  askQuick(seat, req, ms) {
    const s = this.info.seats[seat], ws = s && s.pid && this.socks.get(s.pid);
    if (!ws || this.away.has(seat)) return Promise.resolve(null);
    return new Promise(resolve => {
      const deadline = Date.now() + ms;
      const fire = () => { this.asks.delete(seat); resolve(null); };
      const timer = setTimeout(fire, ms);
      this.asks.set(seat, { resolve, timer, req, deadline, fire });
      this.sendWs(ws, { t: 'ask', req, ms });
    });
  }
  // between hands: everyone reads the result; the next hand starts when all players still here are ready,
  // at most 5 s after the first one is (a locked phone would otherwise hold the table up), or after ms anyway
  waitNext(ms) {
    return new Promise(resolve => {
      this.nextVotes = new Set(); this.nextResolve = resolve; this.nextDeadline = Date.now() + ms;
      this.nextTimer = setTimeout(() => this.doneNext(), ms);
      this.checkNext();
    });
  }
  checkNext() {
    if (!this.nextVotes) return;
    const need = this.humanSeats().filter(s => this.socks.has(this.info.seats[s].pid) && !this.away.has(s));
    const ready = need.filter(s => this.nextVotes.has(s)).length;
    if (need.every(s => this.nextVotes.has(s))) { this.doneNext(); return; }
    for (const s of need) this.sendSeat(s, { t: 'next', n: ready, of: need.length });
    if (ready && Date.now() + 5000 < this.nextDeadline) { clearTimeout(this.nextTimer); this.nextDeadline = Date.now() + 5000; this.nextTimer = setTimeout(() => this.doneNext(), 5000); }
  }
  doneNext() { if (!this.nextVotes) return; clearTimeout(this.nextTimer); this.nextVotes = null; const r = this.nextResolve; this.nextResolve = null; r(); }
  async finish(winner) {
    const i = this.info, g = rateKey(i.game, i.opts);
    const active = i.opts.activeSeats || [0, 1, 2, 3];
    let groups;
    if (['p', 'r', 'l', 'f', 'i', 'n', 'w', 'j'].includes(i.game) || (i.game === 'a' && i.opts.players !== 4)) {
      groups = active.map(s => [s]);
    } else if (i.game === 'a') {
      groups = [[0, 2], [1, 3]];
    } else if (i.game === 'b' && (i.opts.solo || i.opts.players === 3)) {
      // each for themselves: the winner against the rest, so the winner is the first group
      const winnerSeat = this.runner.st.seats[winner];
      groups = [[winnerSeat], active.filter(s => s !== winnerSeat)];
      winner = 0;
    } else if ((i.game === 'b' || i.game === 't') && i.opts.players === 2) groups = [[0], [2]];
    else groups = [[0, 2], [1, 3]];
    const teams = groups.map(team => team.map(s => i.seats[s].pid ? { pid: i.seats[s].pid, name: i.seats[s].name } : { r: TIER[g][this.levels[s]] }));
    let changes = {};
    if (this.humanSeats().length && g !== 'w') changes = await (await this.registry().fetch('https://do/result', { method: 'POST', body: JSON.stringify({ game: g, teams, winner }) })).json();
    for (const s of this.humanSeats()) this.sendSeat(s, { t: 'rating', change: changes[i.seats[s].pid] || null });
    if (this.pauseReq) this.endPauseReq('cancelled', -1);
    i.status = 'over'; this.againVotes = new Set(); await this.save(); await this.state.storage.delete('game');
    await this.lobby().fetch('https://do/remove', { method: 'POST', body: JSON.stringify({ id: i.id }) });
  }
}
