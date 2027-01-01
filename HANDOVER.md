# Cardshark — handover (25 Oct 2026, live: v63)

Live: GitHub Pages from `marx1980/Cardshark` `main` (the repo was renamed from `cardshark`; GitHub redirects, but push to `https://github.com/marx1980/Cardshark.git`).

## Shipped this session

| Ver | What |
|---|---|
| v45 | **Hint button** (lightbulb, bottom-right of the felt, only on your turn, local games only, not online/rated). Asks the Cardshark player which card to play for seat 0 and outlines that card [...] |
| v46 | **Uno table**: opponents seated around the table in play order (next player on your left, then top, then right). Played cards fly from the thrower's seat and land on the discard tilted [...] |
| v47 | **Hint explains itself (hybrid)**: line 1 = a play rule, only when it truly applies to the chosen card; line 2 = what actually decided it (simulation result: deals simulated + margin over [...] |
| v121 | **Ulti** (Hungarian 3-player game, code `i`): rules/bots in `server/src/ulti.js`, UI in `_src/ulti-ui.js` (both embedded via `tools/embed.py`). Offline + online. Option toggles: deals, kontra (off/one/full), Piros double, four aces, silent bonuses, open betli/durchmars, must-overtake, hold-7. Half-hand bidding not implemented. |

Shipped in parallel by another session (only their commit messages are summarised here; see the git log):
- **v48**: continue an offline game after leaving it (all card games, Uno, Poker); merged with v45–v47.
- **v49**: online: clearer seat colours when joining, host shown at the top, the table no longer turns when you sit, host id no longer sent to other players.
- **v50**: online: the next hand starts at most 5 s after the first player is ready, and the Next button shows who is ready.

Shipped since v50:
- **v51**: renamed the existing color-matching game from **Boje / Colours** to **L'Unico!** in Croatian and English, including its rules heading.
- **v52**: recolored the home tiles: Briškula to Adriatic teal, Bela to a stronger red, and Poker to dark brown.
- **v53**: reordered the home tiles to Briškula, Trešeta, Solitaire, Bela, Poker, then L'Unico!, and adjusted several tile colors for more even tones.
- **v54**: added **slow / normal / fast opponent reaction speed** to L'Unico!. Moved the wild-card color picker to the action row above the hand so it no longer hides the cards.
- **v55**: changed home tiles to start a game immediately with the saved settings, or resume that game if a save exists. Moved game options to an in-game settings button.
- **v56**: **security/stability:** allow-listed online table options and constrained values; cleaned player names and prevented names from using the bot-name prefix; tightened bot-name parsing; rate-limited seat changes; and rechecked next-hand readiness when a player leaves. **Mobile/UI:** hid the trump text on narrow phones, changed the home layout for landscape, and enlarged icon buttons. Leaving an offline game now returns home without a confirmation because the game is saved.
- **v57**: added **Remi**, Croatian rummy, playable against bots at four levels. The game supports 2–6 players, two decks plus four jokers, a 51-point opening, laying off cards, and swapping jokers.
- **v58**: online-table UI polish: show localized trump suit names on narrow phones, distinguish you/partner/opponents/free seats in the waiting table, and highlight available tables and host names in the lobby. No game logic or networking changes.
- **v59**: stabilized hints by caching each result and choosing the cheapest card among close simulation results; localized English game names as **Briscola**, **Tressette**, **Belote**, and **Rummy**; added a confirmation sheet before leaving a waiting-room table. No game logic or networking changes.
- **v60**: moved home-tile launch arrows above game names with space from card art; tuned the Trešeta close-hint margin to 0.2 points (matching the displayed tenths); and verified the Briškula face-up hint with a targeted state check.
- **v61**: matched Remi’s opponents and visible card backs to Poker’s around-the-table seating layout. Online table creation now offers all offline Briškula formats (including 2-player double hand) and 2-player / 4-player Trešeta; server seats, bot fill, view rotation, and ratings follow those choices.
- **v62**: added server-authoritative online Poker (Hold’em / five-card draw), Remi, and L’Unico! (Classic / Flip and house rules), including 2–6 player tables, private player views, validated moves, bot turns, ratings, and matching localized lobby/table UI. All Briškula and Trešeta online formats remain available; Solitaire is the only offline-only game.
- **v63**: branded match-result animations (`matchResultFx` in the main UI script, using `icons/mark.svg` only). Win: six dancing sharks (bottom-centre one 20% bigger with maracas) under fireworks and YOU WON!/POBJEDA!. Loss: the final trick is put back on the felt, a shark swallows the cards and swims off, revealing YOU LOST!/PORAZ!. Tap skips. Wired into Briškula, Trešeta, Bela, Uno, Poker, Remi and online matches; no game logic changes. Strings `youWon`/`youLost` in `STR`. Tested by playing Briškula to a lost match; Trešeta/Bela/Uno/Poker/Remi paths only load-tested.
- **v67**: Briškula (offline and online): when the last draw gives the face-up trump to a player, the trump flies from the stock to that player with a “takes the trump” bubble and a pause. Online, the server's `collect` event carries `trumpTo` and the runner waits longer before continuing.
- **v68**: Briškula: explicitly gate the trump pickup animation, announcement, and longer pause on the final card being drawn from an emptying stock; all other trick collections keep their normal timing.

- **v89**: added **Tablić** (2, 3 or 4 players; pairs at four; to 101 or 51) and **Contract Bridge** (rubber, four players in two partnerships), each with an offline game against bots at four levels and an online version (tables, seats, bot fill, ratings, bot takeover). Both are self-contained modules instead of branches of the old shared UI:
  - `server/src/tablic.js`, `server/src/bridge.js`: pure rules + bots + the match loop (`run(host)`), shared by the server and the app. `_src/tablic-ui.js`, `_src/bridge-ui.js`: the screens (one screen for offline and online). **`python3 tools/embed.py` copies these four files into `index.html` as `<script>` blocks; edit the sources, not the blocks, and run the tool.**
  - A game with its own screen plugs in through `MODS` in `server/src/runner.js` (it provides `view`, `rotEvent`, `run`) and `AUX` in the app's `handleNet` (the module takes every server message). Rules are in `RULES.<lang>.a / .c`, strings are in the UI modules (`TX`).
  - Tablić: capture is any set of table cards (or several groups) adding up to the played card; the last capturer takes what is left; tabla +1 except on the very last play. Bots: novice (random), average (greedy), pro (avoids leaving captures for the next player), cardshark (expected best reply of the opponents' whole hand).
  - Bridge: seat + 1 is on your left (clockwise), no honours, rubber ends the match. Bidding is natural and simple (`firstCall` + `ladder`); card play is a heuristic policy (average) or sampled perfect-information search (pro 8 worlds, cardshark 40). The declarer plays the dummy: the server asks the declarer with `req.for = dummy seat`. Strength (rubbers, head to head): average beat novice 40/40, pro beat average 38/40, cardshark beat pro 26/40.
  - Not yet: hints, Bridge claims/concessions, Tablić/Bridge-specific online spectating.

The service-worker cache version is `cardshark-v89` at `sw.js:2`.

## How the hint works (index.html, main UI script)

- `showHint()` mirrors the Cardshark player exactly: Bela → `AI.hRules()` first (if it returns `pick`, that's the move and `rule` names it), otherwise `AI.cardshark(g, G, 0, { timeMs: 1200, with[...]
- It never peeks: the AI re-deals every hidden hand from what seat 0 can know (`determinize`).
- `hintWhy(card, legal, res)` builds the text. Rule detectors, checked in order:
  - Bela rules by name, from `hRules`: `pull` (partner called, lead K/O of trumps for partner's jack), `pad` (10 on partner's plain ace), `bank` (partner's trick safe, drop your top card of a suit[...]
  - `only` / `last`: one legal card.
  - `unload`: partner is winning, nobody still to play can beat that card, and the chosen card carries points.
  - `faceUp`: Briškula pairs, the trick before the last draw (`AI.faceUpStake(G) > 0`), an opponent is winning and you could win but don't. The side that loses draws the face-up trump.
  - `take`: you play last, win, there are points on the table, and the chosen card is the cheapest winner.
  - `cantWin`: no legal card wins, and the chosen card is the cheapest.
- The rules **explain, they don't force**. If a rule applies but the simulation picks another card, the simulation line is shown instead. Only the Bela `hRules` actually force the move, and that w[...]
- Strings live in `STR.hr.why` / `STR.en.why` (`hrBod(n)` gives Croatian bod/boda/bodova). The second line uses `short(n, d)`; `d === null` means nearly a tie. Tie thresholds: Briškula < 1 point,[...]

### Adding Marko's next rules
1. Add a detector branch in `hintWhy` (keep it a statement that is literally true from public info only).
2. Add `why.<key>` strings in both languages.
3. Optional, if a rule should also **drive play** (bots too): put it in the AI module like `hRules` and run a simulation match before shipping. The Bela rules were tested that way; `AI.EXTRA` hold[...]

## Remi structure (v57 addition)

Remi is a 2–6 player rummy game (Croatian: Remi, sometimes spelled Remmi). It is fully playable offline against AI opponents at four difficulty levels.

- **Engine**: `Remi` object and API at `index.html:3913–3922` (shuffle, new match, play move, scoring). Full rules and state logic at `4055–4085`.
- **AI levels**: novice (opens when it sees 51, lays down what it notices, throws almost at random), average (finds the best melds, keeps pairs and near-runs, sheds high cards), pro (avoids throwing cards the next player could use, takes discards that help, plans lay-offs and joker swaps), cardshark (pro + remembers what each player has picked and keeps those cards away). Levels defined at `4120–4128`; AI decision logic at `4130–4380`.
- **Home tile and start**: tile descriptor at `5022`; game sheet (player count, target score, level) and handlers at `5098–5117`; tile click and resume logic at `5034`.
- **UI**: Remi display container `#remi` at `470–490`; opponent panel layout at `473–479`; table of visible melds at `481–485`. Card face rendering and save/checkpoint functions at `4387–4400`.
- **Save and resume**: checkpoint saves to `S.remiSave` on every action (`4392`); resume checks `hasSaved()` and restores state (`4394`). Clearing a save at `4393`.

## Codebase notes
- Everything is in `index.html` (~5.2k lines, no build). Sections are separate `<script>` blocks: ENGINE (`Engine`, aliased `E`), AI TIERS (`AI`), deck art, `Cards`, Solitaire, Uno + `UnoUI`, Poker + `PokerUI`, Remi + `RemiUI`, Bela/Briškula/Trešeta, online `net`, `STR` (strings, hr/en), main UI.
- Function names repeat across modules (e.g. two `showHint`, two `build();` lines). Match unique context when patching.
- Version bump on every release: `${t.credit} · vNN` in `index.html` and `const V = 'cardshark-vNN'` in `sw.js` (the service worker cache).
- Since v134 the service worker serves every file from the cache (opening the app fetches only `sw.js`). Phones get a new release only when `V` in `sw.js` changes: the new worker downloads `index.html` and keeps unchanged files (304), and the page reloads into it on the home screen. A new file the app needs must go in `SHELL`.
- Online play: `server/` (Cloudflare Worker, `deploy-server.yml`). The hint is hidden when `G.online`.

## Testing that worked
Headless Chromium at `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` with Python Playwright. Serve the repo with `python3 -m http.server`, set `localStorage['stih.v1']` to `{speed:'fast', l[...]
- trick games: if `#bHint` is visible → click it, wait for `.hc.hint`, read `#action` text, click `.hc.hint`; click `#overlay [data-go="next"]` between hands; Bela bidding → `#action .bid butt[...]
- Uno: click `#uHand.myturn .ucard.ok`, else `[data-a="pass"]` or `#uDraw`; colour sheet `#overlay [data-c]`; challenge `#uAcc`. Wrap clicks in try/except (re-renders detach elements).
- Remi: click `#remi [data-go="new"]`, set level to `@cardshark`, players to 4, target to 501; meld region `#remi .rmeld`, discard button `[data-a="discard"]`, lay-off button `[data-a="layoff"]`, next turn `#overlay [data-go="next"]`.

Check at 375×667 and 390×780/844. The only expected console error is Google Fonts being blocked in the sandbox.

## Open items
- **More play rules from Marko** for the hint; this needs the rule descriptions before implementation.
- Commits for v45–v47 were made under Marko's email, so GitHub shows them as Unverified. They weren't rewritten, because that needs a force-push to `main`. From now on, commit as `Claude <norepl[...]
- Hint stays offline only, to keep online ratings fair. Revisit if Marko wants it in online play.
- Online play supports all multiplayer games; Solitaire remains offline-only because it is single-player.

## v97 – Gin Rummy (variant of Rummy)
- Rules/bots/view/run in server/src/gin.js, screen in _src/gin-ui.js (both embedded by tools/embed.py). Game code stays 'r'; `opts.variant === 'gin'` selects it (runner.js picks Gin as `mod`, worker.js cleanOptsGame forces 2 players, target 50/100).
- Client: `S.rVar` ('remi'|'gin'), `S.gTarget`; lobby `S.onRVar`/`S.onGTarget`; saves `S.ginSave`, stats `S.ginStats`; AUX 'r' returns GinUI only when table opts.variant is gin. Rules key 'g'.

## v98 – Preferans (game code 'f')
- Rules/bots/view/run in server/src/pref.js, screen in _src/pref-ui.js (embedded by tools/embed.py). 3 players, bidding 6–10 + misère, talon, whist/pass, raspasy; match = 6 or 12 deals, highest total wins. runner MODS f, worker: TIER f, cleanOptsGame f ({deals}), individual rating.
- Client: `S.fLevel`, `S.fDeals`, lobby `S.onFDeals`, saves `S.prefSave`, stats `S.prefStats`, last-trick toggle `last_f`, rules key 'f'.

## v99 – Preferans pool & mountain
- `opts.scoring` 'simple'|'pool', `opts.pool` 6|10 (pref.js `settle`): made contract fills pool, failure/raspasy go to mountain, whists written against declarer; match ends when two pools are full (cap 30 deals); `st.scores` is the running settlement vs table average. Client `S.fScoring`, `S.fPool`, lobby `S.onFScoring`/`S.onFPool`.

## v99 options – Preferans pool end and limit
- `opts.poolEnd` 'two' (default) | 'three' (match ends when two or all three pools are full); `opts.poolCap` 'cap' (default, pool stops at target) | 'open'. Client `S.fPoolEnd`, `S.fPoolCap`; lobby `S.onFPoolEnd`, `S.onFPoolCap`.

## v101 – English names
- English home tiles/lists: Tablanette (a), Preference (f).

## v102 – Preferans in three versions (Russian, Austrian, Balkan)
- `opts.version` 'russian' (default, the old game, unchanged) | 'austrian' | 'balkan'. `Pref.SCHEMA[version]` lists every option with `vals`, `def` and `vis` (when it applies); `Pref.cleanOpts(raw)` normalises them (worker `cleanOptsGame` 'f' uses it) and `Pref.bidsFor(opts)` builds the contract list (indices are what `bid`/`declare` actions carry).
- Austrian/Balkan share the generic engine in pref.js (`actG`, `advanceG`, `toDef`, `afterDef`, `afterInv`, `toPlay`, `startPlayG`, `endDealG`, `scoreA`, `scoreB`, `botG`); phases: bid, talon, declare, whist (defender: whist=play / pass=drop out / kontra), kontra, invite, solo (Austrian declarer may drop), noaces, play, done. Trick size = number of active players.
- Austrian options: hand, open (misère/slam), nt, drop, invite, mult, prefGame, aces4, aces0, deals. Balkan: scoring bula|pot|swabian, bula 30|50, deals, top sans|sansUno|slam, pref, igra, step, same, refa, drop, invite, kontra off|two|four, two normal|kontra|serbia|slovenia, lead left|right.
- Client: `S.fVersion`; options stored flat as `S.fa_<k>` / `S.fb_<k>` (lobby `S.onFV`, `S.onfa_<k>`, `S.onfb_<k>`); `PrefUI.rows/optsFrom` build the segmented rows for the sheet and lobby; rules keys 'f' (Russian), 'fa', 'fb'.
- Sources: en.wikipedia Préférence (Austrian, Balkan), pagat Croatian/Serbian/Slovenian Preference; en.wikipedia Preferans = Russian. hr.wikipedia Preferans could not be fetched.

## v103 — Rummy table layout + card backs
- Opponent tiles (`.ropp`) now sit in one row at a fixed `top:78px` (offline `SPOTS` in the Remi module, online `REMI_SPOTS` used by `renderNetRemi`; `NET_SPOTS` is still shared by poker). 5 opponents get `--w:72px`. `.rtable` padding-top is 132px so melds start below the tiles; the score chip no longer collides.
- All card backs (bots' `.rback`, `netFaceNode` fallbacks) use `Cards.frBack(S.fDeck, S.fBack)`, so they match the draw pile and the setting. The `.net-card-back` green stripe CSS is now unused.

## v104 — Home tile order
- Default home order swaps Bridge and Tablić (B,T,U,H,P,R,C,F,A,S, keys = `.go` id minus "go"). Players can long-press (450ms) a tile and drag it onto another to move it; order saved per device in `S.homeOrder`. Implemented right after the home innerHTML in the home render (pointer events, click suppressed after a drag).

## v105 — System/Android back button
- `popstate` handler (just before the `Solitaire.init` block): a spare history entry `{buf:1}` is re-armed on every click; back closes an open sheet, else clicks the visible game's home button (`#bHome,#sHome,#uHome,#pHome,#rHome,#tbHome,#brHome,#gnHome,#prHome`), else (on the main page) does nothing so the next back exits the app.

## v106/v107 — Bottom strip under game screens
- The strip below the fixed game sections is outside the page (iOS), body colour #243B42; it can't be painted or covered (v106's 100lvh made the screens run under it and was reverted in v107, along with the html-background sync). Fix: each game section has a `::after` (z-index:-1, 64px) fading its backdrop to #243B42 at the bottom edge so there is no seam. Not verified on a real iPhone.

## v108 — Per-game theme colour
- `meta[name=theme-color]` follows the visible game section's outer backdrop colour (last colour in its gradient), and resets to #243B42 on the home screen. Observer on the section `hidden` attributes, placed before `Solitaire.init`. Not verified on a real iPhone.

## v109 — Bottom strip colour (attempt)
- Previous theme-colour sync only changed the status bar; the strip still showed the body colour. The sync now also sets `<html>` to the game's solid colour (last gradient colour, or the plain background) and makes `<body>` transparent while a game is visible; both cleared on home. Not verified on a real iPhone — if the strip still shows #243B42, the body/html background isn't what iOS paints there.

## v110 — Remove bottom fade
- Removed the 64px `::after` fade on game sections; the root background colour (v109) covers the strip instead.

## v111 — Gradient bottom edges match the strip
- Radial gradients of the game screens now use a vertical radius that reaches the outer colour exactly at the bottom of the screen (120% 90% → 120% 65%; Solitaire 30% → 70%), so the bottom edge equals the root colour set in v109. Measured in a desktop browser: within 2–3 RGB levels for all games; Uno was already solid.

## v112 — Home header: icon + transparent wordmark
- `icons/wordmark.png` is the shark-fin wordmark with its dark background keyed out (transparent), self-hosted instead of the GitHub attachment URL; it replaces the `h1` in `.hbar`. The shark icon (`.logo`) is back to its left with a transparent background (no felt box), 46px; wordmark shrinks (`flex:0 1 300px`) to fit beside the two buttons. `cardshark-logo.svg` (other agent's file) still has the dark background and is unused. App/home-screen icons (`icons/icon-*.png`) are unchanged.

## v113 — Header icon vertical alignment
- Shark icon offset `top:-4.5px` so its visual middle matches the wordmark's middle (measured in a desktop browser at 390px, within 0.5px).

## v114 — Header spacing
- Icon raised further (`top:-7px`, its visual weight sits low). Wordmark nudged with `margin:0 3.2px 0 -3.2px` so the visible gaps icon→wordmark and wordmark→settings/stats buttons are equal (~12.6px at 390px, measured in a desktop browser). Removed the `#goStats{margin-left:auto}` rule.

## v115 — Solitaire zoom
- Footer "Zoom" button (`#sZoom`) toggles 2x (`ZOOM`); the board content lives in `#sInner` (`scale(z) translate(-pan)`), layout/geometry stays unscaled. Pan: drag the empty felt; while dragging a card near a board edge the view auto-scrolls (`edgeLoop`); double-tap felt toggles zoom. Drag math uses `dragXY()` (screen delta / zoom + pan delta). Setting persisted in `S.solZoom`. After an auto-move the view is not re-centred.

## v116 — Solitaire zoom tweaks
- Tap auto-moves and "Finish" (auto-finish) zoom back out to 1x (`setZoom(false,false)`, not persisted). Zoom is no longer remembered by default: new "Remember zoom" toggle (`S.solZoomKeep`, hr "Zapamti zoom") in the Solitaire settings sheet; `start()` only restores zoom when it's on.

## v117 — Solitaire zoom keeps its view position
- `panX`/`panY` are no longer reset when zoom goes off (button, auto-move, finish); they're only placed (centred) on the first zoom-in of a session (`panX` null) and reset on `start()`. Zooming back in returns to the same left/right area, clamped to the board edges. `applyZoom` leaves the position untouched at 1x.

## v118 — Solitaire double-tap zoom centres on the tap
- Double-tapping the felt at 1x zooms in centred on the tapped spot (`zoomAt`: pan = tap × (1 − 1/zoom), clamped). The Zoom button still keeps the last view position; double-tap at zoom keeps zooming out as before.

## v119 — Solitaire zoom starts at the top
- `zoomAt` (double-tap zoom) sets `panY = 0`, so the top row (stock, waste, foundations) and the top of the tapped column stay visible; horizontal position still centres on the tap, clamped to the board edges.

## v120 — Solitaire zoom: four columns, snapped windows
- `ZOOM` is computed in `layout()` so four columns fit (`W / (4·cw + 3·gap + 2·pad)`, ≈1.73 on a 390px phone). Double-tap zoom (`zoomAt`) snaps to a window of four whole columns around the tapped column (start = clamp(round(col−1.5), 0, 3)): left tap → columns 1–4, right → 4–7, middle → the four around it; always from the top. The Zoom button still keeps the last view.

## v122 — Trešeta bot card play (Marko's rules)
- `Engine.tSane(st, seat, legal)` filters the legal cards for every bot above Novice (`tAI`, `tAverage`, `pro`/`cardshark`, so also the hint and the players Cardshark imagines): no ace lead while the 3 or 2 of that suit is unplayed and not in hand (unless every opponent is void there); never play an ace that does not win onto the opponents' trick; last to play with ≥3 thirds on the opponents' trick, play a winning card. `Engine.setTRules(false)` turns it off for simulations.
- Head to head (1,500 hands, Cardshark vs Cardshark, rules on vs off): 9,814 vs 9,884 points, within noise.

## v123 – sideways phones, match-end fixes, random dealer
- **Landscape**: `manifest.webmanifest` orientation is `any`. On a sideways phone (`(orientation:landscape) and (max-height:540px)`) the Briškula/Trešeta/Bela table is a grid: bar across the top, felt on the left, turn line and hand on the right (`renderHand` caps the card width by the column height). Every other game screen calls `landSplit(root, sideSelector)` right after building its markup: it wraps the table part in `.lmain` and the player's own part in `.lside`; upright both are `display:contents`, so portrait is unchanged. Each module now re-renders on `resize`, so turning the phone mid-game works.
- **Win animation** (`winFx`): drawn inside the felt/board rect (sized to fit), with a soft backdrop; the maraca shark's arms sit behind its body, so they no longer cover its face. Skipping the loss animation hides the final-trick cards.
- **Match end**: Briškula's match sheet (offline and online) now has the per-hand table (`bTable`). Online, the top-bar score is redrawn on `handEnd`/`matchEnd`, so it matches the result sheet.
- **Thirds**: `fracPts(x)` (top of the ENGINE script) prints Trešeta points as `2/3`, `1 1/3`; used by the last-trick sheet and the Trešeta hint margins (now rounded to thirds).
- **Dealer**: offline Briškula/Trešeta/Bela pick a random first dealer (every other game and the server already did); the deal then passes to the next player each hand.
- Testing tip: the main UI is inside an IIFE, so for Playwright tests make a throwaway copy of `index.html` that adds `window.__T = { matchResultFx, startGame, ... }` before the final `})();`.

## v124 — Online fixes: free-for-all Briškula, Trešeta draws
- Briškula for 3, or 4 each for themselves (`server/src/runner.js` `briskulaHand`): the side with the most points takes the hand (a tie at the top gives it to nobody) and the match goes to the side with the most hands won, for any number of sides. Before, only sides 0 and 1 were compared.
- Ratings (`server/src/worker.js` `finish`): free-for-all Briškula groups the winner against the rest, and now passes the winner as group 0. Before, a win by side 1 credited the losers, and a win by side 2 or 3 credited nobody.
- The app's online hand result for those formats names every player (`sideLabels()`, seat 0 is "You"/"Ti") and says who took the hand, as offline does.
- Trešeta for two: the server's `collect` event carries `shown: [{ seat, card }]` (the cards drawn from the stock, public by the rules; `rotEvent` rotates the seats) and pauses 800 ms; the app shows the other player's card in a "Drew" bubble, as offline.
- Tested: 300 bot matches per Briškula format through `Runner` (every side now wins hands and matches), the rating path through `Table.finish` + `Registry`, and full online games in headless Chromium against `wrangler dev` on localhost (3-player and 4-solo Briškula hand sheets in English and Croatian, Trešeta draw bubbles on every draw).

## v125 — Trešeta signals only with four players online
- The server (`tresetaHand`) offers and records Knock/Slide/Last-card only when four play; the app also ignores a signal in a two-player game. Offline already did both.

## v127 — second full review: seven fixes
- **Win/loss animation**: `#fx` is now `z-index:80`, above every game screen (they are 20) and their flying cards, so it shows in every game; it runs about 50% longer (win ≈6 s: 13 bursts; loss: every step ×1.5). With reduced motion the result text stays up as long instead of 0.12 s. Online L'Unico, Poker and Remi now play it too (the shark eats the top discard / the board cards on a loss).
- **One result sheet**: `statsThenFx` no longer opens the button-less preview; the animation plays first and the caller then opens the full match sheet once (offline, online and every module through `api.fx(..., { stats })`).
- **Solitaire sideways**: when the top row would leave the tableau no room (`H − tabY − ch < 1.2·ch`), `layout()` puts stock over waste in a side column and the foundations two by two in the other (`G.side`, `G.y`), the tableau starts at the top, and draw-three fans downwards; sideways CSS moves the bottom buttons to a column on the right.
- **L'Unico**: the +4/+? challenge and seven-swap sheets (`askSheet`) are answered by a bot after the takeover time (challenge as Average, swap with the fewest cards), so a bot playing for you never stalls there.
- **Pop-up notes** (`toast`): in a `#toasts` stack under the top bar instead of above the hand; several at once stack downwards.
- **Trešeta** (`tSane`, both copies): when the partner is winning but an opponent still to play, not known void, may hold a higher card of the suit, bots keep their aces (unless the ace is the top card left of the suit). Pro: 24 such aces in 250 hands before (9 lost), 0 after; 4,000 hands rule on vs off: 64,119 vs 63,881 thirds (noise).
- **Online Briškula**: `server/src/ai.js` `pro()` got the app's rule against opening with a plain ace or three while the stock has 8+ cards (Pro opened so in 15% of early leads, Cardshark 7%; now 0).
- **Poker sideways**: `PokerUI.spotsFor(n)` gives sideways seat spots held against the table edges (`.pseat.el/.er`) and the top edge, with smaller middle cards, so no seat touches the board or pot; upright 4–6 player side seats moved down to 57%. Online Poker uses the same spots.

## v129 — Trešeta: keep master cards when out of the led suit
- `tSane` (both copies): when a bot can't follow suit it discards a card that is neither a master (a 3, or a 2/ace whose higher cards are all played or in its hand) nor, onto the opponents' trick, an ace. With no such card the player chooses as before. `Engine.setTDiscard(false)` turns it off for simulations.
- Before: Cardshark threw a master in 18% of such discards. Head to head on top of v127's rules, on vs off: Cardshark 29,572 vs 29,295 points (4,500 hands), Pro 20,011 vs 19,327 (3,000 hands).

## v130 — win animation: real maraca shark, canvas fireworks
- **Lead dancer** (`DANCER`, bottom centre, `.fxs.big` = 1.4×`--s`): a full-body shark without the card fan (belly, grin, wagging tail). Each arm, its maraca and its fist are one SVG group (`.fxarm`, swings from the shoulder); the maraca also flicks round the fist (`.fxwr`), so it never leaves the hand. Arms sit behind the body, so the face stays clear; the right arm is the left one mirrored. Two music notes (`NOTE`) rise from the maracas. The other five keep `MARK` and dance in mirrored pairs (`fxdance`/`fxdancem`), the top middle one hops (`fxjump`).
- **Fireworks** (`fxFireworks(fx, { box, durationMs })`, helpers `FW_*`/`fw*`): one canvas as the first child of `#fx`, behind the title and sharks. Rockets with glitter trails; peony, chrysanthemum, ring, willow, crossette, palm, crackle/strobe, multicolour and card-suit shells; a glow per burst, a navy veil (~0.5) and a finale at 4.2–5.4 s; gone by 6.2 s. Stars are pre-drawn sprites (no `shadowBlur`), at most ~1,800 particles, and it draws fewer stars when frames run slow. It stops when `#fx` is removed (tap to skip); `winFx` also races it against a 7.4 s timer in case the browser stops drawing frames. With reduced motion it never runs.
- Tested in headless Chromium only (Briscola, Tressette, Belote at 393×852, 375×667, 844×390, 1024×768): sharks, maracas and notes stay inside the felt, the whole animation takes about 6.2 s, a tap ends it at once, and there are no page errors. Not tried on a real iPhone yet.

## v131 — declarations can be checked at any time
- **Trešeta**: the top-bar chip shows a gold pill (`akShort` "Ak."/"Decl." plus the hand's akuže total, hidden when akuže are off); tapping it opens `showAkuze()`: each player who declared (you first, with Mi/Oni in fours), napolitana and four-of-a-kind with their cards, three of a kind by name only (the engine doesn't record the missing suit, and the app's rules don't announce it). Works online unchanged: every Trešeta view carries all seats' `akuze`.
- **Bela**: the zvanja sheet (tap the trump chip) got its title (`zvTitle`).
- **Ulti** (`_src/ulti-ui.js`): marriages stay in the contract strip as pills next to each player's tricks; tapping the strip in play opens `declSheet()` with each player's K + felső and 20/40.
- **Preferans** (`_src/pref-ui.js`): an announced "No aces" stays in the strip as a badge.
- **Bridge** (`_src/bridge-ui.js`): once there's a contract the strip ends with a "Lic."/"Bids" pill; tapping the strip opens the whole auction (`auctionSheet`, same grid as during bidding via `aucGrid`). CSS: `.sheet .brgrid` for the light sheet, and `.brgrid span b` so suit symbols inside bids keep their size and red colour (they were 12px and grey on every bid grid).

## v132 — Trešeta: three of a kind can name its missing suit
- Local rule `nameMiss` (settings: "Tri iste: boja koja fali" / "Three of a kind: missing suit", `S.tNameMiss`, off by default). When on, `tFindAkuze` (both copies) adds `miss` (the missing suit) to a three-of-a-kind akuža; the bubble and the declarations sheet say "tri asa (fale Kupe)" / "three aces (no Cups)" (`akuzaLabel`), and the sheet shows the three cards. Off, the object has no `miss`, so online views don't carry it either.
- Bots and the hint use it: `determinize` (both copies) puts the three named cards in the declarer's hand, like four of a kind and napolitana.
- Online: `worker.js` allows the `nameMiss` flag and `runner.js` passes it to `tNew`; the app sends `S.tNameMiss` when creating a table.

## v133 — Ulti: anticlockwise play, face-down discards
- **Direction**: Ulti is played anticlockwise (deal, bidding, play; the first bidder sits on the dealer's right). The engine's `next(s)` is unchanged; `_src/ulti-ui.js` now draws seat +1 on the **right** and seat +2 on the left (`POS`, `TPOS`), so turns run me → right → left. Rules text in both languages says so.
- **Discards**: the views carry `talonN` (cards in the talon while nobody holds it; everyone gets it). During bidding the trick area shows that many card backs (`#ulTalon`, `.ultalon`); the player who discarded them (`v.talon` is filled for them only) can tap the pile to turn them face up and back (`peek`, reset on every deal, take and bid). The declarer also finds "Your discards" in `declSheet()` during play. Everyone still sees the talon in the hand result.
- Online needs the server redeployed for `talonN`; until then online tables show no pile (as before).

## v136 – stronger Cardshark (and Pro) bots in Preferans and Rummy
- Preferans (`server/src/pref.js`): Pro and Cardshark choose each card by dealing the unseen cards many ways (`sampleWorld`: cards played, suits a player showed out of, open hands, a Balkan talon everyone saw) and playing every legal card out to the end of the deal with the plain policy (`searchPlay`, Pro 10 deals, Cardshark 40). Cardshark also simulates its bids, contract choice, invite, solo and no-aces decisions, and the Russian whist (`searchDecision`, 24 deals); Austrian/Balkan whist and kontra stay with the plain rules. Sampled deals are weighted to fit what each player's bids and whists said (`misfit`): without that, simulated kontras were far too bold. The engine now records `st.gone`, `st.voids`, `st.discarded` (Russian too).
- Rummy (`server/src/remibot.js`, copied by hand into index.html's RemiAI block): Cardshark no longer sheds high cards before it has opened (`uval: 0`).
- Bot-vs-bot test: `Runner(game, opts, io)` with a fake io (see testing notes); one seat at the higher level, seat rotated per match.

## v137 — Šnaps / Schnapsen (game code `n`)
- Rules, bots, views and the match loop in `server/src/snaps.js`, screen in `_src/snaps-ui.js` (both embedded by `tools/embed.py`). Offline against one bot at four levels, and online (2 seats, individual rating, TIER `n`). English name Schnapsen.
- Variant: Austrian two-handed Schnapsen as on pagat.com (20 cards A X K O U, 66, game points 1/2/3, 7 to win). Marriages are shown automatically when a king or over is led with its partner in hand. Exchange of the trump under and closing need at least 2 cards in the stock (trump card included). Options: `target` 7|11, `claim` auto (the deal ends as soon as someone has 66) | manual (66! button on your turn, points hidden, false call gives the opponent 2 or 3).
- Bots: novice (heuristic, 35% random), average (heuristic `hPlay`, never closes), pro (16 sampled deals with heuristic play-outs, may close), cardshark (40 sampled deals, exact search once the stock is closed or used up). Bot-vs-bot: average beat novice 80% of 200 matches, pro beat average 93% of 200; cardshark beat pro in 57% of 120 matches (and 57% of 300 single deals).
- Client keys: `S.nLevel`, `S.sn_target`, `S.sn_claim`, saves `S.snapsSave`, stats `S.snapsStats`, last-trick toggle `last_n`, rules key `n`. Online needs the server redeployed.

## v138 – War (Rat) and Slapjack (offline and online)
- Rules, bots, views and the online match loop in `server/src/pile.js` (`Pile`, one module for both games, `MODS.w`/`MODS.j` in runner.js); the screen in `_src/pile-ui.js` (`PileUI`, offline loops plus `onNet`). Both embedded by tools/embed.py (pile.js must come before pile-ui.js). Game codes `w`, `j`.
- Options: War `players` 2–4, `down` 1|3 face-down cards in a war, `len` 0 (to the end) | 100 | 50 rounds; app `S.wAuto` Auto button. Slapjack `players` 2–4, `pairs` off|on; offline level `S.jLevel`. Lobby keys `S.onW*`, `S.onJ*`.
- Dealer: random first, then one seat on each new offline game (`S.wDealer`, `S.jDealer`); online the first dealer is random each match. Saves `S.warSave` / `S.slapSave`; stats `S.warStats` by player count, `S.slapStats` by level. Online War is not rated (TIER w is flat and `finish` skips the registry).
- Slapjack bot levels are reaction times (novice 950–1500 ms … cardshark 270–430 ms, drawn afresh per card, middle-weighted, about 1 in 10 slower by 250–700 ms) plus a chance of slapping a queen or king by mistake (12%, 5%, 1.5%, 0).
- Online slap race: a slap is a new table message `{a:'act', act:'slap', seq, rt}` (Table.onMsg → `Runner.onAct` → the module's `h.actHandler`). `rt` is the reaction the phone measured from drawing the card. The server clamps it to at most the time the slap took to arrive and at least that minus the player's measured delay (`ping`/`pong` round trips) minus 100 ms, then waits until no faster slap can still be in flight (best time + slowest connection's delay, capped 700 ms) and gives the pile to the lowest time. Bots enter the race with their drawn reaction time. Away players are slapped for by a bot. Tested with one player on +250 ms each way: the faster reaction won every jack in both directions.

## v139 – fixes from the v137 consistency check
- Online Briškula, Trešeta and Bela: the offline bot-takeover timer in `humanPick` / `humanBid` no longer runs online. It called the bot with the offline levels (`G.lv`), which online games don't have, threw, and left the hand frozen until the table's own timer played. Online the server's timer (the host's takeover setting) plays for an idle player, as in every other game.
- Online Poker and L'Unico (`server/src/runner.js`): an illegal move from a person is refused (`{t:'reject'}`) and the turn is asked again, as Rummy and the newer games do; only a bot's own bad move falls back (Poker now to the levelled `pokerBot`, then the old `Poker.bot`).
- Offline L'Unico No Mercy: Pro and Cardshark no longer count a knocked-out player's empty hand as an opponent about to go out (`minOpp` in `botPlay` / `csHeur`). Statistics now has a No Mercy column (`S.unoStats.nomercy` was saved but never shown).
- One screen switcher: `showScreen(el)` (first script block) shows one `#app > section` and hides the rest. It replaces the hard-coded hide list in every game screen (the older lists lacked the newer games), Home and the online screens. The theme-colour watcher derives its list from the sections too.
- Gin is rated on its own online: rating key `g` (`rateKey` in worker.js; Gin still runs as game `r` with `variant: 'gin'`). TIER `g` starts as Rummy's numbers. Player records gain `g` automatically (`blank()` builds the win/loss maps from TIER's keys).
- The lobby line for Trešeta lists the host's local rules where they differ from the usual ones (e.g. "Declarations (akuže): off · Long napolitana"); new text key `rOff`.
- Same result-sheet words everywhere: title "You won!" / "You lost" (Pobjeda! / Poraz), buttons Home and New game (Početna, Nova igra). L'Unico and Rummy show the winner under a lost title, Poker the place.
- Solitaire: after its card bounce, the same shark win animation as every other game, then the result sheet.

## v140 – one copy of each game, stronger bots, measured ladder, smaller app file
- One copy of each game's rules and bots: the app embeds `server/src/engine.js` + `ai.js` (Briškula, Trešeta, Bela), `remi.js` + `remibot.js` (Rummy), `poker.js` and `unico.js` (L'Unico) through `tools/embed.py`, instead of its own copies. Edit the server file and run `python3 tools/embed.py`. The server's dealer is now random at the start, as in the app.
- L'Unico: `unico.js` is the app's engine plus the server's entry points (`playChecked` refuses an illegal move, `view`). `unicobot.js` is now a thin adapter over the app's bots, so online and offline levels play alike. Fixed on the way: online Wild Draw Colour made the player draw to the old colour, not the named one; a refused online jump-in left the turn with the jumper; a 7 could reuse a stale swap target. The unused Cardshark search code (`csPlay`, rollouts) is gone.
- L'Unico Cardshark (`csMove`): Pro rules with 2–3 players (csHeur's weights were tuned at 4 and lost to Pro at 2–3), csHeur with more; with hand swaps (7-0, No Mercy) it plays a 7 or 0 that gets it a smaller hand and holds one that would get it a bigger hand; it bluffs a Wild Draw card while holding the colour when the next player is down to one card; it challenges rarely (8%), never a player known to lack the old colour, often (60%) one caught bluffing earlier (`st.bluffed`). Against three Pros, matches to 500: classic 29.7%, Flip 27.6%, No Mercy 31.8%, 7-0 37.8% (fair 25%); 2 players 59%, 3 players 38%.
- Ulti Average samples 3 deals per card (`LV.average.w`), so it now beats Novice (46% vs fair 33%, was 35%); Pro vs Average 39%. Gin Cardshark takes an unmelded discard only for a gain of 6+ (54.5% vs Pro over 2,000 matches, was 53.8%).
- Online ladder (`TIER`, worker.js): each game's Average stays where it was (new players start there); Novice, Pro and Cardshark sit at the measured gaps, capped at 400. Rating formula for 3+ separate players: a player's expected score is 10^(r/400) over the table's total (equal players 1/n). Up to v139 it averaged two-player chances, so an equal player was expected to win half the time and lost rating on average in Poker, Rummy, L'Unico, Preferans and Ulti; ratings already lost that way stay as they are.
- The Kennard deck (344 KB of SVG) moved out of index.html into `cards/kennard.js`, which the service worker caches with the other card files, so app updates no longer download it again. Removed the unused drawn Triestine and Mađarice cards (only their suit symbols are used, for suit icons). index.html is 1.04 MB, was 1.41 MB.

## v141 – hints in every game with choices
- Hint button (lightbulb) on the own-screen games: L'Unico, Poker, Rummy, Gin, Tablić, Bridge, Preferans, Ulti and Šnaps. Offline only, like the trick games' hint. It sits in the top bar and shows only while the game waits for your move.
- Shared code: `HintKit` in index.html (passed to the module UIs as `api.hint`). A game calls `api.hint.offer(root, { compute, show })` when it asks for a move and `api.hint.off()` when the move is made or the game is left. `compute` asks the Cardshark-level bot for seat 0 (module games flip `io.level` to 'cardshark' through `api.hint.asCardshark(hsw, bot)`; L'Unico, Poker and Rummy run their bots on a JSON copy of the state). `show(move)` returns `{ sel, text, apply }`: selectors to light up (CSS rules, so they survive re-drawing), a short label, and a step that pre-selects cards, a bid level or the Ulti bid so only the confirm button is left. Pre-selected cards are shown selected, not lit, since tapping a lit card would undo the selection.
- Rummy hints one step at a time (draw, each meld or lay-off, then the discard) and is offered again after every step.
- No hint in Slapjack (only reaction speed) or War (no choices).
- Bots used for hints were checked not to change the game state (node, 6 module games, ~390 hint calls).

## v146 – Trešeta, 2 players: keep the 3 and 2 for the ace
- `tSane` (engine.js, so every bot level and the players Cardshark imagines): with 2 players, when the opponent leads a king or lower of a suit whose ace is still out (not seen, not in my hand) and I hold a lower card of that suit, I follow with that and keep my 3 and 2 of the suit for the ace.
- Measured bot-vs-bot, the same deals played both ways: Cardshark +0.17 ± 0.05 points a hand (3,000 deals), Pro +0.25 (6,000), Average +0.22 (6,000). Applying it only to the chosen card, not to the imagined players, gave nothing (+0.03), and letting a 2 cover while holding the 3 was weaker (+0.08).
- With 4 players the same rule loses (Cardshark −0.21 a hand; −0.12 when it is still allowed last to play, 1,500 deals each), so it stays 2-player only. Cardshark there covers such a lead with a 3 or 2 in about 40% of these spots.

## v147 – Trešeta, 4 players: the second player keeps a lone 3 or 2 for the ace
- `tKeep32` (ai.js, on the card Pro and Cardshark play, not in their lookahead): second to play, an opponent leads a king or lower of a suit whose ace is still out, and I hold one of its 3 and 2 (not both) plus a lower card: follow low.
- Measured by playing the same position both ways and finishing the hand (Cardshark everywhere): second seat, king or lower led, 2,008 spots: saving +0.73 ± 0.08 points; a king led early in the suit's first round, 845 spots: +0.37 ± 0.12. It gains most when the leader holds the ace (+1.3), least when the saver's partner does (+0.25). Holding both 3 and 2, covering with the 2 is as good (no rule).
- Full games on the same deals: Cardshark +0.07 ± 0.04 a hand (4,500), Pro +0.04 ± 0.04 (5,000); the bots already saved in about 70% of these spots. The same rule inside the lookahead gained nothing (−0.03), and extending it to third and last seat lost (v146 notes).
- Checked: the leader's partner never drops the ace on an opponent's winning 3 or 2 (0 of 485), and a last player holding the ace wins a trick led with a king or lower (lookahead 628 of 628, Cardshark 31 of 34).
