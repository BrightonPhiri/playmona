# PlayMona — Development Contract (READ ME FIRST)

You are implementing part of **PlayMona**, a game hub for everyone. The app already has a
complete engine (shell, scoring, timers, audio, themes, TV navigation, accounts).
Your job is to add content data and/or games that plug into that engine.

## Hard constraints (violating these breaks the app)

1. **Classic scripts only.** No `import`, no `export`, no ES modules, no `require`.
2. **No network in games.** No `fetch`, no `XMLHttpRequest`, no `<link>`/`<img>` to remote URLs.
   Games must work offline and from `file://` (`play.html`). Only `js/net/`, `auth.js` and
   `sync.js` talk to Firebase.
3. **Global namespace `window.FF`.** Everything you define lives under `FF.data` (data)
   or registers via `FF.registerGame(...)` (games).
4. **ES2017 or older.** No optional chaining `?.`, no nullish coalescing `??`, no
   `Array.prototype.flat/flatMap/at`, no `String.replaceAll`, no BigInt, no top-level await.
   `const/let`, arrow functions, template literals, `Array.from`, `Object.assign`,
   `Array.prototype.find/filter/map/reduce/some/every/includes` are all fine.
5. **Every file is an IIFE**: `(function(){ 'use strict'; ... })();` and sets
   `window.FF = window.FF || {};` at the top if it defines a new `FF.*` namespace.
6. **No external libraries.** Only vanilla JS + the existing `FF.*` helpers.
7. **No placeholders.** Every game must be fully playable start-to-finish. No "coming soon".

## File you are producing

Write exactly ONE file (see your task). Do not touch other files.

---

## PART A — DATA FILES (`js/data/*.js`)

Data files attach to `window.FF.data`. Use this pattern:

```js
window.FF = window.FF || {};
(function () {
  'use strict';
  FF.data = FF.data || {};
  FF.data.quiz = { ... };
})();
```

Use `FF.data` exactly — other files depend on these exact property names.

### Big data that only one game needs: load it when the game opens

`play.html` does not load every data file up front: players on mobile data pay for each byte
of the first visit. A data file that only one game (or one family of games) reads is listed in
`js/lazy.js` instead of getting a `<script>` tag on `play.html`:

1. Add the file to `FILES` with the `FF` path it fills in (for example `'data.sayings'`), and to
   `GAMES` under the game's id, in the order the files must run.
2. Remove its `<script>` tag from `play.html`. `admin.html`, `tools/test-seed.html` and
   `tools/load-check.js` keep loading it up front.
3. Read the data inside functions, never at load time, and do not cache a result built before
   the data arrived (see `rowById` in js/saywhat/rules.js).

`FF.GameFlow.launch` fetches a game's files before it opens (rooms fetch them as soon as the game
is picked), offline downloads (js/offline.js) save them with the game, and
`tools/test/lazy.test.js` checks the lists. The server's referees (api/crew) read the files from
disk and need nothing. Small files and data shared by many games stay on `play.html`.

---

## PART B — GAME FILES (`js/games/*.js`)

A game file registers one or more games:

```js
window.FF = window.FF || {};
(function () {
  'use strict';

  FF.registerGame({
    id: 'letterRush',            // unique, camelCase
    name: 'Letter Rush',         // display name
    description: 'Make as many words as you can before time runs out.',
    category: 'words',           // words | quiz | bible | visual | memory | reaction | creative | numbers | party | world
    icon: '🔤',                  // legacy fallback only; the UI uses FF.Icons.game[id]
    players: [1, 8],             // [min, max] players
    difficulty: 'Easy',          // Easy | Normal | Hard (label shown on cards)
    duration: 5,                 // approximate minutes (number)
    tags: ['quick'],             // optional
    modes: ['solo', 'turn', 'team', 'everyone', 'host'], // supported modes
    defaultMode: 'turn',
    // leaderboard: false,      // optional: see "Daily challenge and leaderboards" below
    howToPlay: [
      'Look at the letters on screen.',
      'Make as many words as you can.',
      'Each valid word earns points.',
      'Highest score wins.'
    ],
    start: function (api) { /* your game logic */ }
  });
})();
```

### The `api` object passed to `start(api)`

- `api.def` — the game definition above.
- `api.config` — `{ players: [player...], teams: [team...]|null, scorers: [entity...], mode,
  difficulty ('easy'|'normal'|'hard'), length, timer (0|10|20|30|60), sound, music,
  animations, randomOrder, randomQuestions, round, tournament }`.
  - `api.config.scorers` are the entities that receive points (players, or teams in team mode).
  - `api.config.players` are the individual players (always present).
  - A `team` entity looks like `{ id, name, avatar:'👥', color, players:[playerId...] }`.
- `api.shell` — the game chrome:
  - `api.shell.root` — the content `<div>` you render your game into.
  - `api.shell.setTimer(seconds, onFinish)` — start the shared header countdown (0/omitted hides it).
  - `api.shell.hideTimer()`, `api.shell.pauseTimer()`, `api.shell.resumeTimer()`.
  - `api.shell.updateScores(activeId?)` — refresh the score chips (pass the active entity id to highlight it).
  - `api.shell.setTitle(text)`, `api.shell.toast(msg, cls?)`.
- `api.ui` — DOM helpers (see below).
- `api.scoring` — `FF.Scoring` (see below).
- `api.audio` — `FF.Audio`; call `api.audio.play('click'|'select'|'countdown'|'correct'|'wrong'|'roundStart'|'roundEnd'|'winner'|'warning'|'tap'|'flip'|'streak')`.
- `api.util` — `FF.util` (shuffle, sample, pick, int, clamp, formatTime, formatNumber, normalize, lettersOnly, plural, uid, escapeHtml).
- `api.random` — `FF.Random`; use `new api.random.Bag(items)` for an anti-repeat random source with `.next()`.
- `api.timer` — `FF.Timer`; use `api.timer.create({onTick, onFinish, onWarning, warningAt})` for local timers (start/pause/resume/stop).
- `api.assets` — `FF.Assets` (`illustration(svg, cls, alt)` renders an inline SVG; `img({src, svg, alt, cls})`).
- `api.flags` — `FF.Flags` (`render(flag, {cls, alt})` returns a DOM node for a flag svg; `svg(flag)`).
- `api.end(results)` — **call exactly once when the game finishes.** See "Ending a game".

### DOM building with `api.ui`

- `api.ui.el(tag, attrs, children)` — create element. `attrs` supports `class`, `html`, `text`,
  `value`, `checked`, `disabled`, `style` (object), `dataset`, `onclick`/`oninput`/etc (functions),
  and any string attribute. `children` is a string, node, or array (nested arrays allowed).
- `api.ui.div(cls, children)`, `api.ui.span(cls, children)`, `api.ui.button(label, {class, primary, onClick, dataset, ariaLabel})`.
- `api.ui.clear(node)`.
- Interactive elements: use real `<button>` so keyboard/Enter and the TV focus system work.
  For a clickable `<div>`, add `tabindex: 0` and `'data-focusable': 'true'`.
- Common CSS classes already exist: `btn`, `btn-primary`, `btn-lg`, `icon-btn`, `seg`, `seg__btn`,
  `seg__btn active`, `panel`, `meta-chip`, `results__row`, `score-chip`, `hint`.

### Building game screens with `FF.GameUI` (js/gameUI.js, css/games.css)

Every game builds its screens from these helpers. **Do not hand-style
games with inline `style` objects or hex colours**, and never inject
`<style>` tags. Inline styles are only for values computed at run time
(positions, sizes, colours that come from data).

- `FF.GameUI.stage({ wide, center })`: the centred column for one screen.
- `FF.GameUI.turnBar(entity, roundText)`: whose turn plus the round pill. It shows
  "Everyone races" automatically in online rooms and hides the turn pill in solo play.
- `FF.GameUI.prompt(text, 'sm'|'md'|'xl')`, `kicker(text)`, `sub(text)`, `note(text)`.
- `FF.GameUI.options({ columns: 1|2|'auto' })` plus `option(label, onClick, index)`:
  answer buttons with A/B/C/D markers. `markOption(btn, 'correct'|'wrong'|'dim')`
  adds a ✓/✗ icon and screen-reader text, so results never rely on colour alone.
- `FF.GameUI.duo()` plus `duoButton(label, onClick, 'yes'|'no'|'up'|'down', iconKey)`:
  big two-way choices.
- `FF.GameUI.feedback('good'|'bad'|'info'|'tip', text)`: an announced result line.
  `FF.GameUI.correctText(points)` gives the standard "Correct! +N points".
- `FF.GameUI.inputRow({ placeholder, onSubmit })`, `tiles(letters)`, `meter(fraction)`,
  `media(node)`, `action(label, onClick, { icon })`.
- `FF.GameUI.exitCard(api, title, text)`: the friendly screen when data is missing.
- Text goes through `FF.t(key, 'English fallback', { vars })`, in sentence case.
  Never write ALL CAPS, and never put emoji in buttons. Pass an icon instead:
  `FF.UI.button(label, { icon: 'check', class: 'btn-lg btn-primary', onClick })`.
- Never label an image with the answer (`alt`/`aria-label`); use a neutral label
  such as `FF.t('pictureToGuess', 'Picture to guess')`.

### App-level components (`FF.UI`, js/ui-kit.js)

`FF.UI.dialog/sheet/confirm` (focus-trapped, Esc to close), `FF.UI.toast`,
`FF.UI.announce` (screen readers), `FF.UI.switchRow`, `FF.UI.segmented`,
`FF.UI.settingRow`, `FF.UI.chip`, `FF.UI.iconButton(icon, label, onClick)` and
`FF.UI.emptyState`. Design tokens (colour, type, spacing, motion) live in
`css/tokens.css`. After changing colours, run `node tools/contrast-check.js`.
After adding cover or category art, run `node tools/gen-asset-manifest.js`.

Game art is generated in Codex from a prompt pack (`docs/art/<gameId>-prompts.md`)
into `assets/playmona_assets/<game>/` (git-ignored), then cropped and compressed by
`python tools/process-game-art.py <gameId>` using `tools/art/<gameId>.json`. Covers are
3:4 (1086×1448); cards show the middle band, and the wide details banner shows a
thin slice, so a game can set `coverFocus: 'center 32%'` to place its subject there.
The manifest stores a fingerprint of each picture and `FF.Assets.artPath` adds it to
the address (`?v=…`), so a redrawn cover can keep its file name and still show at once.

Games that need many small pictures (Memory Match's 192 cards) have them drawn as
sheets of 12 in a 4×3 grid, listed under `sheets` in `tools/art/<gameId>.json`.
`python tools/cut-art-sheets.py <gameId>` removes the background (transparent, or
white flood-filled from the edges), cuts one object per cell, saves 256 px WebP
cards of about 10 KB, flags objects that spill into a neighbouring cell, and
refreshes the manifest. Memory Match shows a card's emoji until its picture is in
the manifest, so the deck ids in `js/data/memoryDecks.js` must match the sheets
(`tools/test/memoryMatch.test.js` checks this).

### Game length (`FF.GameLength`, js/gameLength.js)

Every game gets its round count from `FF.GameLength.rounds(api, usual, available)` and
its round label from `FF.GameLength.roundText(n, total)`. Never read `config.length` or
hard-code a count. Normal plays `usual`; Quick, Short and Long scale it (×0.6, ×0.8, ×1.5).
In a room it follows the host's room settings (`FF.Race.plan`). With a game clock
(`config.clock` seconds, set on the setup screen: 5–30 min or any number of minutes),
it returns 200, and the clock in the game header ends the game at the next screen change
once time is up. A game that wants to end itself (for example after everyone has had the
same number of turns) calls `FF.GameLength.manual()` and checks `FF.GameLength.timeUp()`.

### Quiz questions (`FF.QuizBank`, js/games/quizMix.js)

`FF.QuizBank.all()` is the hand-written set in js/data/quiz.js plus the Open Trivia DB
bank in js/data/quizbank.js (loaded by `FF.QuizBank.load()`), as
`{ id, q, options, answer, topic, difficulty, explanation, tf }`. `pool(topics, difficulty)`
filters by the 15 topics in `FF.QuizBank.TOPICS`. To rebuild the bank, see the header of
`tools/gen-quizbank.js`.

### Word bank (`FF.Words`, js/words.js)

Every word game shares one bank of about 113,000 English words (SCOWL, British and
American spellings, rude words removed), in `js/data/lexicon.js`. It loads on demand:
`FF.Words.load()` returns a promise (the game flow starts it when a word game opens).
Tiers: 1 everyday, 2 common, 3 known, 4 rare. Deal and show answers from tiers 1–2;
accept any tier when a player types a word.

- `FF.Words.isWord(w)`, `tier(w)`, `isQuiet(w)` (real but rude-sounding: accept, never show)
- `FF.Words.wordsFrom(letters, { min, maxTier })`: every word those letters make
- `FF.Words.random({ min, max, maxTier, test })` and `rack({ length, minWords, maxWords, ... })`
  (follow the room's seeded random, so every device deals the same)
- `FF.Words.define(w)`: meaning from the Free Dictionary API, or null offline

`FF.data.words.isWord` (Word Chain, Word Builder) also checks the bank once it has
loaded. To rebuild the bank, see the header of `tools/gen-lexicon.js`.

### Scoring (`api.scoring`)

- Already initialised with `api.config.scorers`. `api.scoring.record(id)` returns `{ points, correct,
  wrong, streak, bestStreak, fastest, ... }`.
- `api.scoring.add(id, points, {correct:true|false, fastest:ms})` — award points (handles streaks when `correct`).
- `api.scoring.subtract(id, points)`, `api.scoring.get(id)`, `api.scoring.set(id, points)`.
- `api.scoring.markAnswer(id, correct, timeMs)` — record a correct/wrong answer (updates streak & fastest).
- `api.scoring.resetStreak(id)`.
- `api.scoring.leaderboard()` — entities sorted by points.
- Apply a difficulty bonus: `easy ×1`, `normal ×1.5`, `hard ×2` (round the result). Example base points:
  quiz correct = 100, plus a speed bonus up to +50 when fast.

### Ending a game

```js
api.end({
  results: [ { id, name, avatar, color, points, correct, bestStreak, fastest } ], // sorted best-first
  winnerId: 'p1',
  bestStreak: 7,          // optional, number
  fastest: 0.382,         // optional, seconds (number)
  mostWords: 12,          // optional
  quizCorrect: 9,         // optional
  quizAnswered: 10,       // optional
  achievements: ['wordMaster'] // optional array of achievement ids
});
```

If you call `api.end({})`, results are built automatically from scoring. Always call `api.end`
when done — never leave the game stuck. Provide the full ranked `results` array when a game has
custom scoring (e.g. per-round totals) so the winner screen shows correct numbers.

Always call `api.shell.updateScores()` after any score change, and call `api.audio.play(...)` for feedback.

### Daily challenge and leaderboards

A new game joins the daily challenge and the leaderboards by itself when it can be played solo
and is not a `party` or `creative` game (those are judged by people). Set `leaderboard: false`
to keep a game off, or `leaderboard: true` to put a party game on. Then:

- Add or remove its id in `Leaderboards::GAMES` (api/lib/Leaderboards.php). A test fails until the
  server's list matches, because the server picks each day's game.
- Deal content with `FF.Random` / `api.random`, never `Math.random`. The daily challenge seeds
  `FF.Random` so everyone plays the same rounds that day.
- Points must mean the same for everyone on the standard settings (normal difficulty and length,
  the usual timer). Only those results count. The score cap is 1,000,000.
- **Server-scored games** (`serverScored: true`, e.g. WordShift) post their own results: the server
  replays the run and writes the boards, so `FF.Leaderboards.afterGame` and the Daily submit skip
  the phone write. The database rules refuse a phone write for those games.

### Robustness

- Wrap fragile code in `FF.safe(fn, fallbackFn)`.
- If required data is missing/empty (e.g. `FF.data.quiz` not loaded), show a friendly message and an
  "Exit" button rather than throwing.
- Support 1 player (solo) gracefully and multiplayer. Honour `api.config.timer` when the game has a timer.

---

## Content data contracts (exact shapes — DO NOT rename these)

These are the shapes the games will read. Match them exactly.

### `FF.data.quiz` (js/data/quiz.js)
```js
FF.data.quiz = {
  questions: [ { q, options:[4 strings], answer: index, explanation, difficulty:'easy'|'normal'|'hard', category } ],  // aim 400+ total
  trueFalse: [ { q, answer: true|false, explanation, difficulty } ],  // 120+
  guessWho:  [ { answer, clues:[3-4 strings], category, difficulty } ],  // 60+
};
```
Categories for `questions` should include at least: General Knowledge, Geography, Science,
History, Animals, Sports, Food, Movies, Music, Technology, Kids, Africa, Zimbabwe, Everyday Life.
Include many `kids` + `easy` questions.

### `FF.data.words` (js/data/words.js)
```js
FF.data.words = {
  dictionary: [ 'apple', 'banana', ... ],  // 2000+ common English words, 3-9 letters, lowercase, deduplicated, no proper nouns
  scramble:   [ { word, clue, difficulty } ],  // 120+
  categories: [ { category, items:[...] , difficulty } ],  // 15+ categories, 8-20 items each
  missingLetters: [ { word, hint, difficulty } ]  // 60+
};
```

### `FF.data.crosswords` (js/data/crosswords.js, generated)
Mini Crossword puzzles: `{ id, level, pack, size, kind: 'dense'|'open', rows: ['CAMEL', 'O#A#I', ...], clues: { '1A': ..., '2D': ... } }`.
`#` is a black square; numbers follow standard crossword numbering (`FF.CrosswordRules.build`).
Never edit this file by hand: edit the clue banks in `tools/crossword/bank/` (format and clue rules in
its README), then run `node tools/gen-crossword.js`. It fills the grids, checks every puzzle and the
coverage (200+ puzzles, 40+ per level, 2+ per pack and level; the generator now makes about 213) and variety (no repeated grid, no two
puzzles at a level sharing half their answers, an answer at most 3 times per level, 4 if it has 3 letters, and
the same clue for an answer at most twice per level) and only writes when everything passes.
A clue field may hold alternatives, `First clue ~ Second clue`: a word that comes back gets the least-used one.
`--needs` lists fill words with no clue (add them to `general.txt`); `--variants` lists words that need another
` ~ ` alternative. Levels can run in parallel: `CW_LEVEL=easy node tools/gen-crossword.js --part easy.json` for
each level, then `node tools/gen-crossword.js --merge easy.json normal.json hard.json`.
Online Race and Co-op: `js/crossword/referee.js` on the crew runner (`crosswordRuns/<id>`), `api/lib/Crossword.php`,
phones read `rooms/<code>/cw` and write `cwInbox` (`js/crossword/client.js`, `online.js`).

### `FF.data.wordshift` (js/data/wordshiftPuzzles.js, generated)
WordShift puzzles: `{ v: 1, puzzles: [{ id, s, t, n, lv, p }] }` (start, target, shortest number of moves,
level easy/normal/hard/expert, and `p`: the words in between on one shortest path, shown only once a
puzzle is over). The keyboard shows all 26 letters. (`FF.WordShiftRules.keyLetters(puzzle)`, a smaller key set of the
target's and path's letters plus vowels, is kept but no longer used: it limited the words players could try.)
Each letter is checked as it is typed (no Enter); a refused one-letter try (not a word, or used) still
counts as a move (`FF.WordShiftRules.counts`), on the phone, in the server replay and in the referee. Never edit by hand: run `node tools/gen-wordshift.js` (a few minutes).
It builds a graph of everyday words (tiers 1-2) per length, checks every puzzle's shortest path, and
also writes the server's copies, `api/data/wordshift-puzzles.json` and `api/data/wordshift-words.txt`
(the accepted words, tiers 1-4). Words in `FF.WordShiftRules.AVOID` are never in a puzzle and never
played by crew; the generator's `ODD` list keeps archaic or stilted words from being a start or target.
Solo and Daily runs are checked by `api/lib/WordShift.php` (`/wordshift/begin` gives a ticket kept at
`wordshiftTickets/<id>`; `/wordshift/finish` replays every counted try, refused ones included, counts the refused ones itself and writes the boards). The Daily board
is `wordshiftDaily/<day>/<uid>`.
Online Race: `js/wordshift/referee.js` on the crew runner (`wordshiftRuns/<id>`), phones read
`rooms/<code>/ws` (counts only) and write their moves to `wordshiftInbox/<code>/<uid>/<id>`
(`js/wordshift/client.js`, `online.js`). Moves and a player's own words (`wordshiftMine/<code>/<uid>`)
live outside the room because any signed-in player can read a room; phones can never read the inbox.
The referee takes each command once (`state.handled`), in the order sent. Only Classic on a Normal
puzzle reaches the week and all-time boards; a Daily counts its one try when it starts
(`wordshiftDailyTries`). The `wordshiftInbox` and `wordshiftMine` rules are hand-added to `database.rules.json`.

### `FF.data.countries` (js/data/countries.js)
```js
FF.data.countries = [
  { id, name, capital, continent, region, flag: { svg: '<svg ...>' }, facts: [..], neighbors:[country names], landmarks:[landmark names], food:[food names] }
  // 60+ countries. Each flag.svg is a complete, valid SVG string with viewBox="0 0 300 200".
];
```
Flags: accurate colours and layout, sharp at 4K. Use simple shapes (rects/circles/polygons). For
complex emblems approximate recognisably (e.g. Zimbabwe's star + bird simplified, USA stripes + canton
with stars, UK Union Jack simplified, South Africa's Y-shape, etc.). Include a broad world set PLUS
strong coverage of Africa and Zimbabwe. NO external image references — inline SVG only.
Also include `FF.data.capitals = [ { country, capital, options:[4], answer } ]` (80+) if convenient,
else capital data can be derived from `countries` (each has name + capital). `neighbors` enables the
"Country Neighbours" game.

### `FF.data.visual` (js/data/visual.js)
```js
FF.data.visual = {
  animals: [ { name, svg, fact, category } ],   // 30+ (category: Mammals/Birds/Reptiles/Fish/Insects/Marine)
  food: [ { name, svg, origin, fact } ],        // 30+ (include Sadza, Jollof rice, etc.)
  landmarks: [ { name, country, city, fact, svg } ],  // 20+ (Victoria Falls, Eiffel Tower, Pyramids, Taj Mahal, ...)
  objects: [ { name, svg, fact } ],             // 30+ (household objects)
  sports: [ { name, svg } ],                    // 16+
  vehicles: [ { name, svg } ],                  // 20+
};
```
SVG illustrations: viewBox `"0 0 200 200"`, flat vector style, suitable for all ages, high contrast,
recognisable silhouette, 2-6 colours, NO text, NO watermark. Keep each SVG under ~2KB. A
simple-but-clear illustration is better than an elaborate broken one. Example skeleton:
`'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#e0f2fe"/>...shapes...</svg>'`.
Prefer a light rounded background so illustrations look good in dark mode.

---

## Checklist before you finish

- [ ] File parses (`node --check`), uses only the global `FF` namespace.
- [ ] No fetch/import/export/require, no remote URLs, no `?.`/`??`.
- [ ] Data shapes match the contracts above exactly (property names and casing).
- [ ] Games register with a valid `start` and call `api.end(...)`.
- [ ] Family-friendly, non-explicit content throughout.
- [ ] No "TODO"/"placeholder"/"coming soon" text.
- [ ] Screens use `FF.GameUI` and design tokens: no hardcoded hex colours, no injected `<style>`,
      no emoji in buttons, no ALL CAPS, and every user-facing string goes through `FF.t()`.
- [ ] Works at 360 px wide with no horizontal scrolling, and every control is at least 44 px.

Write the file now. Be complete and generous with content — quality and quantity both matter.

## Games with secrets (server-run, like Imposters)

Most room games deal the same content on every phone from the room seed, and anyone in the room
can read everything under `rooms/<code>`. A game with **hidden information** (a secret word per
player) cannot work that way. Imposters is the pattern to copy:

- **The server starts it.** `def.room.start(room, pick)` calls `POST /api/imposters/start`
  (`api/lib/Imposters.php`), which checks the host, the ready check, the player count and the
  settings, then hands the match to the referee through the server-only `imposterRuns/<id>`.
- **One referee per match** (`js/imposters/referee.js`) runs in the crew runner as the service
  account. It deals, runs every phase on its own clock, checks every command, counts votes and
  writes the results. Phones never decide anything.
- **Public view vs. secrets.** The referee writes `rooms/<code>/imp` (no secrets until the end)
  and `imposterSecrets/<code>/<uid>` (readable only by that player). Neither has a client write rule.
- **Commands** go to `rooms/<code>/impInbox/<uid>/<id>`, once each, with the current `phaseId` and a
  server timestamp. The referee drops stale, replayed or out-of-phase commands, and runs them one
  at a time, so nothing happens twice.
- **Content that would give the game away stays on the server** (the word pairs are in
  `api/lib/ImposterWords.php`, never shipped to phones).
- **A new mode** is a module in `js/imposters/modes/` implementing the interface described at the
  top of `modes/word.js`. The lobby, voting, wins and AI seats work unchanged.
- **Game-specific lobby settings:** a def's `room` object (`minPlayers`, `defaults`, `fields(gs, {players})`,
  `sanitize(settings, n)`, `summary`, `refitText`, `start`, `findPlayers`) is drawn by `js/net/roomUI.js`.
- **Dev rooms** have no server: `js/imposters/dev.js` runs the same referee in the host's tab
  (secrets are not private there).

## Players, avatars and accounts (for game code)

- Read players with `api.config.players` (the people **in** this game, as `FF.Players.get()`). Never
  call `FF.Players.save()` with that list: it is a subset of the saved roster.
- Show a player's picture with `FF.Players.avatarEl(player, 'your-class')`, and give that
  class a size in CSS. Never print `player.avatar` as text: it is a character id like `fox`.
- No emoji in UI text (status lines, buttons, banners). Use `FF.Icons.icon(name)`.
- Account data is per user: `FF.Storage.get/set` is already scoped to the signed-in account.
