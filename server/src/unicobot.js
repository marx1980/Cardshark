// ===================== L'UNICO! BOTS (online) =====================
// The online server's answers for a bot seat, in the runner's message shape. The bots themselves are the app's
// (unico.js: botPlay, csHeur, botChallenge...), so the four levels play the same online and offline.
const UnicoAI = (() => {
  const U = require('./unico.js');
  const LEVELS = ['novice', 'average', 'pro', 'cardshark'];
  const lv = level => LEVELS.includes(level) ? level : 'average';
  // a card the bot plays: its id, the colour for a wild, whom a 7 swaps with, and whether it calls its last card
  function playOut(st, p, card, color, level) {
    const f = U.face(st, card), out = { action: 'play', card: card.id, color: U.isWild(f) ? color || U.bestColor(st, p, card) : undefined };
    if ((st.opts.sevenO || st.variant === 'nomercy') && f.k === 'n' && f.n === 7 && st.hands[p].length > 1) out.sevenTarget = U.fewest(st, p);
    if (st.hands[p].length === 2 && U.botCallsUno(level)) out.uno = true;
    return out;
  }
  // the bot's turn: { action: 'play', card: id, color, sevenTarget, uno } or { action: 'draw' }
  function move(st, p, level) {
    level = lv(level);
    const ch = U.botMove(st, p, level);
    st.sevenTarget = undefined;            // the bots note a swap target on the state; the answer carries it instead
    return ch ? playOut(st, p, ch.card, ch.color, level) : { action: 'draw' };
  }
  // play the card just drawn? (always, unless it is a wild worth saving)
  function playDrawn(st, p, card, level) {
    level = lv(level);
    return U.botPlayDrawn(st, p, card, level) ? playOut(st, p, card, null, level) : { action: 'pass' };
  }
  const challenge = (st, p, level) => U.botChallenge(st, p, lv(level));
  const catches = level => U.botCatches(lv(level));
  const catchMs = level => ({ novice: 1500, average: 1100, pro: 800, cardshark: 650 })[lv(level)];
  return { LEVELS, move, playDrawn, challenge, bestColor: U.bestColor, callsUno: level => U.botCallsUno(lv(level)), catches, catchMs, jumps: level => U.botJumpIn(lv(level)) };
})();
module.exports = UnicoAI;
