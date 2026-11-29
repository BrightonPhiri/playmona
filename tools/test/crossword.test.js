'use strict';
/* Mini Crossword: the pure rules (js/crossword/rules.js) - standard numbering, the public
   shape with no letters, checking words and grids, settings, the seeded pick and scoring -
   and the cursor helpers the game screen uses (js/games/crossword.js). */
const { loadFF, test, assert, assertEqual } = require('./harness');

let cached = null;
const app = () => cached || (cached = loadFF(['js/core.js', 'js/crossword/rules.js']));

const P = {
  id: 'tst-e-001', level: 'easy', pack: 'animals', size: 5, kind: 'dense',
  rows: ['CAMEL', 'O#A#I', 'WHZEO', 'L#E#N', 'STARE'],
  clues: { '1A': 'Desert animal', '1D': 'Farm animals', '2D': 'A puzzle', '3D': 'Big cat', '4A': 'Odd row', '5A': 'Look hard' }
};

/* ---------- numbering ---------- */

test('crossword build numbers a 5x5 the standard way', function () {
  const R = app().CrosswordRules;
  const b = R.build(P);
  assertEqual(b.words.map((w) => w.id), ['1A', '1D', '2D', '3D', '4A', '5A']);
  assertEqual(b.size, 5);
  assertEqual(b.num[0][0], 1);
  assertEqual(b.num[0][2], 2);
  assertEqual(b.num[2][0], 4);
  assertEqual(b.num[1][0], 0);
  assert(b.block[1][1] && !b.block[0][1], 'blocks read from #');
  assertEqual(b.at['2,1'].across, '4A');
  assertEqual(b.at['2,1'].down, null);
  assertEqual(b.at['0,4'].down, '3D');
  const d1 = b.words.filter((w) => w.id === '1D')[0];
  assertEqual(d1.cells, [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]);
  assertEqual(d1.len, 5);
  assertEqual(d1.clue, 'Farm animals');
  assertEqual(R.answer(P, '1D'), 'COWLS');
});

test('crossword build skips one-letter runs (no number for a lone square)', function () {
  const R = app().CrosswordRules;
  const b = R.build({ size: 5, rows: ['CAT##', 'A####', 'TOP##', '#####', '#####'], clues: {} });
  assertEqual(b.words.map((w) => w.id), ['1A', '1D', '2A']);
});

/* ---------- shape ---------- */

test('crossword shape hides every letter', function () {
  const R = app().CrosswordRules;
  const s = R.shape(P);
  assert(/^[.#\/]+$/.test(s.blocks), 'blocks only dots and #: ' + s.blocks);
  assertEqual(s.blocks, '...../.#.#./...../.#.#./.....');
  assertEqual(s.clues, P.clues);
  assert(!('rows' in s), 'no rows');
  assertEqual(R.build(Object.assign({}, s, { rows: s.blocks.split('/') })).words.length, 6, 'shape still builds');
});

/* ---------- checking ---------- */

test('crossword checkWord ignores case and wrongCells finds the bad and empty squares', function () {
  const R = app().CrosswordRules;
  assert(R.checkWord(P, '1A', 'camel'));
  assert(!R.checkWord(P, '1A', 'CAMEO'));
  assert(!R.checkWord(P, '9A', 'CAMEL'), 'unknown word');
  assertEqual(R.wrongCells(P, P.rows.slice()), []);
  const g = P.rows.slice(); g[4] = 'STARX';
  assertEqual(R.wrongCells(P, g), [[4, 4]]);
  const e = P.rows.slice(); e[0] = 'CA.EL';
  assertEqual(R.wrongCells(P, e), [[0, 2]], 'empty counts as wrong');
});

/* ---------- settings ---------- */

test('crossword sanitize falls back to the standard settings', function () {
  const R = app().CrosswordRules;
  assertEqual(R.sanitize({ level: 'master', pack: 'cars', checking: 'x', play: 'y' }), R.STANDARD);
  assertEqual(R.sanitize(null), R.STANDARD);
  assertEqual(R.sanitize({ level: 'hard', pack: 'bible', checking: 'expert', play: 'coop' }),
    { level: 'hard', pack: 'bible', checking: 'expert', play: 'coop' });
  assertEqual(R.STANDARD, { level: 'normal', pack: 'mixed', checking: 'on', play: 'race' });
  assertEqual(R.PACKS, ['animals', 'food', 'home', 'sport', 'music', 'geography', 'bible', 'nature', 'mixed']);
});

/* ---------- pick ---------- */

function fixture() {
  const list = [];
  for (let i = 0; i < 20; i++) list.push({ id: 'p' + i, level: 'normal', pack: i % 2 ? 'food' : 'animals', size: 5, rows: P.rows, clues: P.clues });
  list.push({ id: 'h0', level: 'hard', pack: 'food', size: 7, rows: [], clues: {} });
  return list;
}

test('crossword pool filters by level and pack (mixed takes every pack)', function () {
  const R = app().CrosswordRules;
  const list = fixture();
  assertEqual(R.pool(list, { level: 'normal', pack: 'food' }).length, 10);
  assertEqual(R.pool(list, { level: 'normal', pack: 'mixed' }).length, 20);
  assertEqual(R.pool(list, { level: 'hard', pack: 'mixed' }).map((p) => p.id), ['h0']);
});

test('crossword pick is deterministic per seed and spreads over seeds', function () {
  const R = app().CrosswordRules;
  const list = fixture();
  const s = { level: 'normal', pack: 'mixed' };
  assertEqual(R.pick(list, s, 12345).id, R.pick(list, s, 12345).id);
  const seen = {};
  for (let i = 0; i < 50; i++) seen[R.pick(list, s, i * 7919 + 1).id] = 1;
  assert(Object.keys(seen).length >= 5, 'spread: ' + Object.keys(seen).length);
});

test('crossword pick avoids recent ids unless the deal is shared', function () {
  const R = app().CrosswordRules;
  const list = fixture();
  const avoid = list.slice(0, 19).map((p) => p.id);
  for (let i = 0; i < 10; i++) assertEqual(R.pick(list, { level: 'normal', pack: 'mixed' }, i, avoid).id, 'p19');
  const shared = { level: 'normal', pack: 'mixed', sharedDeal: true };
  assertEqual(R.pick(list, shared, 99, avoid).id, R.pick(list, shared, 99).id);
  const all = list.slice(0, 20).map((p) => p.id);
  assert(R.pick(list, { level: 'normal', pack: 'mixed' }, 3, all), 'everything avoided still picks one');
});

/* ---------- score ---------- */

test('crossword score rewards speed and no help; Expert scores the same', function () {
  const R = app().CrosswordRules;
  const none = { letter: 0, word: 0, check: 0 };
  const a = R.score({ level: 'normal', ms: 120000, help: none, expert: false });
  assertEqual(a, { points: 10 + 6, stars: 3 });
  const slow = R.score({ level: 'normal', ms: 400000, help: none, expert: false });
  assertEqual(slow.points, 10);
  const helped = R.score({ level: 'normal', ms: 120000, help: { letter: 1, word: 0, check: 0 }, expert: false });
  assert(helped.points < a.points, 'help costs');
  assertEqual(helped.stars, 2);
  assertEqual(R.score({ level: 'normal', ms: 120000, help: { letter: 0, word: 1, check: 0 }, expert: false }).stars, 2);
  assertEqual(R.score({ level: 'normal', ms: 120000, help: { letter: 1, word: 1, check: 0 }, expert: false }).stars, 1);
  assertEqual(R.score({ level: 'normal', ms: 120000, help: none, expert: true }).points, 10 + 6);
  assertEqual(R.score({ level: 'easy', ms: 999999, help: { letter: 0, word: 9, check: 0 }, expert: false }).points, 1, 'floor');
  assertEqual(R.score({ level: 'hard', ms: 0, help: none, expert: false }).points, 10 + 10);
});

/* ---------- cursor (js/crossword/cursor.js) ---------- */

let cur = null;
const curApp = () => cur || (cur = loadFF(['js/core.js', 'js/crossword/rules.js', 'js/crossword/cursor.js']));
function fillOf(map) { return Object.assign({}, map); }

test('crossword cursor: typing skips filled squares in the word', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  // 1A CAMEL: C typed at 0,0; A and M already there -> next empty is 0,3
  const filled = fillOf({ '0,0': 'C', '0,1': 'A', '0,2': 'M' });
  assertEqual(F.CrosswordCursor.next(b, filled, { r: 0, c: 0 }, 'across'), { r: 0, c: 3, dir: 'across' });
});

test('crossword cursor: an empty square earlier in the word comes before leaving it', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  const filled = fillOf({ '0,0': 'C', '0,2': 'M', '0,3': 'E', '0,4': 'L' });
  assertEqual(F.CrosswordCursor.next(b, filled, { r: 0, c: 4 }, 'across'), { r: 0, c: 1, dir: 'across' });
});

test('crossword cursor: a finished word jumps to the next unfinished clue (across first, then down)', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  // 1A full; 4A (row 2) is next across
  const filled = fillOf({ '0,0': 'C', '0,1': 'A', '0,2': 'M', '0,3': 'E', '0,4': 'L' });
  assertEqual(F.CrosswordCursor.next(b, filled, { r: 0, c: 4 }, 'across'), { r: 2, c: 0, dir: 'across' });
  // 4A and 5A also full -> first unfinished down (1D) at its first empty square
  ['2,0', '2,1', '2,2', '2,3', '2,4', '4,0', '4,1', '4,2', '4,3', '4,4'].forEach((k) => { filled[k] = 'X'; });
  assertEqual(F.CrosswordCursor.next(b, filled, { r: 4, c: 4 }, 'across'), { r: 1, c: 0, dir: 'down' });
});

test('crossword cursor: when every clue is finished the cursor stays put', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  const filled = {};
  P.rows.forEach((row, r) => row.split('').forEach((ch, c) => { if (ch !== '#') filled[r + ',' + c] = ch; }));
  assertEqual(F.CrosswordCursor.next(b, filled, { r: 2, c: 2 }, 'down'), { r: 2, c: 2, dir: 'down' });
});

test('crossword cursor: prev steps back, and from a word start into the previous clue', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  assertEqual(F.CrosswordCursor.prev(b, {}, { r: 0, c: 3 }, 'across'), { r: 0, c: 2, dir: 'across' });
  // 4A starts at 2,0; the clue before it is 1A, whose last square is 0,4
  assertEqual(F.CrosswordCursor.prev(b, {}, { r: 2, c: 0 }, 'across'), { r: 0, c: 4, dir: 'across' });
  // 1D starts at 0,0; the clue before it is the last across, 5A, ending at 4,4
  assertEqual(F.CrosswordCursor.prev(b, {}, { r: 0, c: 0 }, 'down'), { r: 4, c: 4, dir: 'across' });
});

test('crossword cursor: nextClue moves in clue-list order and wraps', function () {
  const F = curApp();
  const b = F.CrosswordRules.build(P);
  const C = F.CrosswordCursor;
  assertEqual(C.order(b), ['1A', '4A', '5A', '1D', '2D', '3D']);
  assertEqual(C.nextClue(b, {}, '1A', 1), { r: 2, c: 0, dir: 'across' });
  assertEqual(C.nextClue(b, {}, '1A', -1), { r: 0, c: 4, dir: 'down' });
  assertEqual(C.nextClue(b, {}, '3D', 1), { r: 0, c: 0, dir: 'across' });
  // a finished 4A is skipped while unfinished clues remain
  const filled = { '2,0': 'W', '2,1': 'H', '2,2': 'Z', '2,3': 'E', '2,4': 'O' };
  assertEqual(C.nextClue(b, filled, '1A', 1), { r: 4, c: 0, dir: 'across' });
});

/* ---------- take turns on one device ---------- */

test('crossword turns: a word scores for whoever solved it and passes the turn', function () {
  const T = curApp().CrosswordTurns;
  let s = { order: ['a', 'b', 'c'], cur: 0, points: {} };
  s = T.afterWord(s, '1A', 'a', 30);
  assertEqual(s, { order: ['a', 'b', 'c'], cur: 1, points: { a: 30 } });
  s = T.afterWrong(s);
  assertEqual(s.cur, 2);
  assertEqual(s.points, { a: 30 });
  s = T.afterWord(s, '4A', 'c', 20);
  assertEqual(s.cur, 0, 'wraps round');
  assertEqual(s.points, { a: 30, c: 20 });
});

/* ---------- one end screen, one settings screen ---------- */

const fs = require('fs');
const pathMod = require('path');
function loadGame() {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/crossword/rules.js', 'js/crossword/cursor.js', 'js/crossword/keyboard.js']);
  FF.__defs = [];
  FF.registerGame = function (def) { FF.__defs.push(def); };
  require('vm').runInContext(fs.readFileSync(pathMod.join(__dirname, '..', '..', 'js/games/crossword.js'), 'utf8'), FF.__sandbox, { filename: 'crossword.js' });
  return FF;
}

test('crossword: endSummary carries what the old finish screen showed', function () {
  const FF = loadGame();
  const G = FF.CrosswordGame;
  const base = { cfg: { level: 'easy', pack: 'animals', checking: 'on' }, pack: 'animals', mode: 'solo', ms: 125000, res: { points: 16, stars: 3 }, rows: P.rows };
  const s = G.endSummary(Object.assign({ best: { isNew: true } }, base));
  assertEqual([s.kicker, s.headline], ['Animals · Easy', 'Solved!']);
  assertEqual(s.stats.map((x) => x.label + '=' + x.value), ['Time=2:05', 'Points=16', 'Stars=3/3']);
  assertEqual(s.best, { isNew: true });
  assertEqual([typeof s.panel.draw, s.panel.title], ['function', 'Your grid']);
  const mine = { value: 99000 };
  const slow = G.endSummary(Object.assign({ best: mine }, base));
  assertEqual(slow.best.value, 99000);
  assertEqual(slow.best.text, 'Your best time: 1:39');
  assertEqual(mine.text, undefined, 'endSummary is pure: the caller’s best is not written to');
  const ex = G.endSummary(Object.assign({}, base, { cfg: { level: 'hard', pack: 'mixed', checking: 'expert' }, pack: 'mixed' }));
  assertEqual(ex.kicker, 'Mixed · Hard · Expert');
  const turn = G.endSummary(Object.assign({}, base, { mode: 'turn', words: 6 }));
  assertEqual(turn.stats.map((x) => x.label + '=' + x.value), ['Time=2:05', 'Words=6', 'Stars=3/3']);
  const body = FF.ui.div('');
  s.panel.draw(body);
  assert(body.children.length > 0, 'the panel draws something');
});

test('crossword: roomEndSummary names the winner, the team words and each player\'s line', function () {
  const FF = loadGame();
  const G = FF.CrosswordGame;
  const name = (uid) => ({ a: 'Amy', b: 'Ben' })[uid];
  const rows = [{ uid: 'a', place: 1, ms: 61000, points: 10 }, { uid: 'b', place: 2, words: 3, points: 4 }];
  const race = G.roomEndSummary({ rows: rows, winners: ['a'], answers: 'CAMEL/O#A#I' }, { play: 'race', level: 'easy', checking: 'on' }, { uid: 'b', total: 6, nameOf: name });
  assertEqual([race.kicker, race.headline], ['Race · Easy', 'Amy wins!']);
  assertEqual(race.lines, { a: '1:01', b: '3 words' });
  assertEqual(typeof race.panel.draw, 'function');
  const coop = G.roomEndSummary({ rows: rows, winners: [], solved: true, answers: 'CAMEL' }, { play: 'coop', level: 'easy', checking: 'on' }, { uid: 'a', total: 6, nameOf: name });
  assertEqual(coop.headline, 'Solved together!');
  assertEqual(coop.note, '3 of 6 words solved');
});

/* One phone playing a run: no setup screen, the grid on the page. Reveal every letter with the
   help button and the game finishes the puzzle itself. */
function phone() {
  const FF = loadGame();
  FF.Settings = { get: function () { return false; } };
  // The grid sizes itself off layout the stub document has none of.
  FF.__sandbox.getComputedStyle = function () { return { fontSize: '16px', paddingTop: '0px', paddingBottom: '0px' }; };
  FF.Audio = { play: function () {} };
  FF.Nav = { focusFirst: function () {}, focus: function () {} };
  FF.Players = { avatarEl: function () { return FF.ui.span('ava'); } };
  FF.data = { crosswords: [P, Object.assign({}, P, { id: 'tst-e-002' })] };
  FF.GameUI = Object.assign({}, FF.GameUI || {}, { setupOrReplay: function (a, o) { o.play({ level: 'easy', pack: 'animals', checking: 'on' }); } });
  const root = FF.ui.div('root');
  FF.__sandbox.document.body.appendChild(root);
  const log = { ended: null };
  const scores = {};
  const api = {
    def: FF.__defs[0],
    config: { players: [{ id: 'p1', name: 'Ann' }], scorers: [{ id: 'p1', name: 'Ann' }], mode: 'solo' },
    shell: { root: root, setTimer: function () {}, hideTimer: function () {}, updateScores: function () {}, setOnTick: function () {}, toast: function () {} },
    ui: FF.ui, util: FF.util, audio: FF.Audio,
    scoring: {
      add: function (id, pts) { scores[id] = (scores[id] || 0) + pts; },
      get: function (id) { return scores[id] || 0; },
      results: function () { return { results: [{ id: 'p1', name: 'Ann', points: scores.p1 || 0 }], winnerId: 'p1' }; }
    },
    end: function (res) { log.ended = res; }
  };
  FF.__defs[0].start(api);
  return { FF: FF, root: root, log: log };
}

function every(node, pred, out) {
  out = out || [];
  (node.children || []).forEach(function (c) { if (c && c.tagName) { if (pred(c)) out.push(c); every(c, pred, out); } });
  return out;
}
function label(n) { return (n.textContent || '') + (n.children || []).map(label).join(' '); }
function buttonSaying(root, re) { return every(root, function (c) { return c.tagName === 'BUTTON' && re.test(label(c)); })[0]; }

/* A between-puzzle card is not an end screen: the run spans puzzles and run.solved counts them,
   so one all-time leaderboard entry covers the whole run. */
test('crossword: Next puzzle keeps one run going, and the run reports every puzzle solved', async function () {
  const p = phone();
  function solve() {
    for (let i = 0; i < 300; i++) {
      const letter = buttonSaying(p.root, /^ ?Letter /);
      if (!letter) break;
      letter.dispatch('click');
    }
  }
  solve();
  await new Promise(function (r) { setTimeout(r, 120); });
  assertEqual(p.log.ended, null, 'the first puzzle does not end the run');
  const next = buttonSaying(p.root, /Next puzzle/);
  assert(next, 'the solve card offers Next puzzle');
  next.dispatch('click');
  solve();
  await new Promise(function (r) { setTimeout(r, 120); });
  assertEqual(p.log.ended, null, 'nor does the second');
  buttonSaying(p.root, /See results/).dispatch('click');
  assertEqual(p.log.ended && p.log.ended.quizCorrect, 2, 'a two-puzzle run reports both');
  assertEqual(p.log.ended.quizAnswered, 2);
  assertEqual(typeof p.log.ended.summary.panel.draw, 'function', 'the shared end screen ends the whole run');
});

test('crossword: the online end leaves the winner sound to the shared end screen', function () {
  const src = fs.readFileSync(pathMod.join(__dirname, '..', '..', 'js/crossword/online.js'), 'utf8');
  const at = src.indexOf('roomEndSummary');
  const body = src.slice(src.lastIndexOf('function resultCard', at), at);
  assert(at > 0 && body.indexOf('api.audio.play') === -1, 'no sound of its own before finish(): ' + body);
});

test('crossword: a daily puzzle is the whole run, with no Next puzzle', function () {
  const FF = loadGame();
  const src = fs.readFileSync(pathMod.join(__dirname, '..', '..', 'js/games/crossword.js'), 'utf8');
  assert(/var shared = fixed \|\| !!config\.sharedDeal;/.test(src), 'a fixed or shared deal is one puzzle');
  assert(/if \(shared\) \{ end\(summary\); return; \}/.test(src), 'a shared deal goes straight to the end screen');
  assert(FF, 'the game loads');
});

test('crossword: has its own setup and replays the saved one', function () {
  const FF = loadGame();
  assertEqual(FF.__defs[0].setup, true);
  let seen = null;
  FF.GameUI = Object.assign({}, FF.GameUI || {}, { setupOrReplay: function (a, o) { seen = o; } });
  FF.data = { crosswords: [P] };
  FF.__defs[0].start({ config: {}, shell: {} });
  assertEqual([seen && seen.key, seen && seen.sanitize === FF.CrosswordRules.sanitize], ['crossword:setup', true]);
});
