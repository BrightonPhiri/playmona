'use strict';
/* Word Scramble, Who Am I? (Bible), Verse Rush, Bible Quiz and Guess It! (photos and flags) in a room:
   each game runs headless on two devices sharing a room seed, against a
   stand-in race layer, and both must deal exactly the same rounds. */
const fs = require('fs');
const path = require('path');
const { loadFF, test, assert, assertEqual } = require('./harness');

const ROOT = path.join(__dirname, '..', '..');

const BASE = ['js/core.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/gameLength.js'];
// Not in the deal-parity loops: Quiz Mix loads its question bank asynchronously.
const EXTRA = { familyQuiz: ['js/data/quiz.js', 'js/games/quizMix.js'] };
const FILES = {
  wordScramble: ['js/data/words.js', 'js/games/wordGames.js'],
  bibleWhoAmI: ['js/data/bible.js', 'js/games/bibleGames.js'],
  bibleVerseRush: ['js/data/bible.js', 'js/games/bibleGames.js'],
  bibleQuiz: ['js/data/bibleQuiz.js', 'js/games/bibleQuiz.js'],
  guessCountry: ['js/data/worldFlags.js', 'js/games/guessCountry.js'],
  guessIt: ['js/data/animals.js', 'js/data/guessIt.js', 'js/answerMatch.js', 'js/spellTiles.js', 'js/games/guessIt.js']
};

/* One device in a room. `uid` plays; the room seed decides every deal. */
function device(gameId, uid, seed) {
  const FF = loadFF(BASE);
  const defs = {};
  FF.registerGame = function (def) { defs[def.id] = def; };
  FF.Games = { register: FF.registerGame };
  const sandbox = FF.__sandbox;
  (FILES[gameId] || EXTRA[gameId]).forEach(function (rel) {
    require('vm').runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
  });

  const log = { described: [], begun: [], submitted: [], opts: null };
  let settle = null;
  FF.Room = { current: function () { return { uid: uid, meta: { seed: seed } }; } };
  FF.Race = {
    active: function () { return true; },
    plan: function (fallback) { return fallback; },
    roundText: function (n, total) { return n + '/' + total; },
    msSinceOpen: function () { return 500; },
    submit: function (choice, correct, ms) { log.submitted.push({ choice: choice, correct: correct, ms: ms }); return Promise.resolve(); },
    forGame: function (api, opts) {
      log.opts = opts;
      return {
        beginRound: function (n) {
          log.begun.push(n);
          FF.Random.seed(FF.Random.roundSeed(seed, gameId, n));
          return Promise.resolve();
        },
        describe: function (screen, answer) { log.described.push({ screen: screen, answer: answer }); },
        gate: function (onOpen) { if (onOpen) onOpen(); return function () {}; },
        submit: function (choice, correct, ms, extra) { log.submitted.push({ choice: choice, correct: correct, extra: extra || null }); return Promise.resolve(); },
        onSettle: function (cb) { settle = cb; return function () { settle = null; }; },
        // Between rounds the app draws other random things; unseeding here
        // makes any deal drawn before beginRound differ between devices.
        showResult: function (payload, o) { log.lastResult = o; FF.Random.unseed(); },
        isLastRound: function (n, total) { return n + 1 >= total; },
        over: function () { return false; },
        end: function () { log.ended = true; }
      };
    }
  };
  FF.Audio = { play: function () {} };
  FF.Nav = { focusFirst: function () {}, focus: function () {} };
  FF.Advance = { button: function (label, fn) { return FF.ui.button(label, { onClick: fn }); } };
  FF.GameFlow = { current: true };

  const root = FF.ui.div('root');
  let ended = null;
  const api = {
    // Flags play inside Guess It!, so its rounds are seeded under that id.
    def: gameId === 'guessCountry' ? { id: 'guessIt' } : defs[gameId],
    config: {
      players: [{ id: 'u1', name: 'Ann' }, { id: 'u2', name: 'Ben' }],
      scorers: [{ id: 'u1', name: 'Ann' }, { id: 'u2', name: 'Ben' }],
      mode: 'turn', difficulty: 'normal', timer: 0
    },
    shell: {
      root: root,
      setTimer: function () {}, hideTimer: function () {}, updateScores: function () {},
      setTitle: function () {}, toast: function () {}, setOnTick: function () {}
    },
    ui: FF.ui,
    util: FF.util,
    random: FF.Random,
    audio: FF.Audio,
    scoring: {
      add: function () {}, subtract: function () {}, markAnswer: function () {}, resetStreak: function () {},
      record: function () { return { streak: 0, bestStreak: 0 }; },
      ranked: function () { return []; },
      results: function () { return { results: [], winnerId: null }; }
    },
    end: function (res) { ended = res || {}; }
  };
  return {
    FF: FF, api: api, log: log,
    start: function () { if (gameId === 'guessCountry') FF.GuessCountry.startFlags(api); else defs[gameId].start(api); },
    // Settle the current round and go on to the next one.
    settleRound: function () {
      settle({ winnerId: null, reason: 'exhausted' });
      log.lastResult.onNext();
    },
    ended: function () { return ended; }
  };
}

async function playRounds(gameId, uid, seed, rounds) {
  const d = device(gameId, uid, seed);
  d.start();
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
    await Promise.resolve();
    if (i < rounds - 1) d.settleRound();
  }
  return d;
}

Object.keys(FILES).forEach(function (gameId) {
  test(gameId + ': every device in a room deals the same rounds', async function () {
    const a = await playRounds(gameId, 'u1', 'room42', 4);
    const b = await playRounds(gameId, 'u2', 'room42', 4);
    assertEqual(a.log.begun, [0, 1, 2, 3], 'each round begins before it is drawn');
    assertEqual(a.log.described.length, 4, 'every round is described for people watching');
    assertEqual(JSON.stringify(b.log.described), JSON.stringify(a.log.described), 'same screens on both devices');
    const c = await playRounds(gameId, 'u1', 'other7', 4);
    assert(JSON.stringify(c.log.described) !== JSON.stringify(a.log.described), 'another room deals differently');
  });
});

test('race modes: a typed or picked answer is first, a guess or a build is ranked', function () {
  assertEqual(device('wordScramble', 'u1', 's').log.opts, null, 'nothing joins the race before start');
  const modes = {};
  Object.keys(FILES).forEach(function (id) {
    const d = device(id, 'u1', 's');
    d.start();
    modes[id] = d.log.opts.mode || 'first';
  });
  assertEqual(modes, { wordScramble: 'first', bibleWhoAmI: 'first', bibleVerseRush: 'ranked', bibleQuiz: 'first', guessCountry: 'first', guessIt: 'first' });
});

test('verse rush: online points by finishing place', function () {
  const d = device('bibleVerseRush', 'u1', 's');
  d.start();
  const pts = d.log.opts.pointsFor;
  assertEqual([pts({}, 1), pts({}, 2), pts({}, 3)], [15, 13, 10]);
});

test('word scramble and who am I send what the answer was worth', function () {
  const ws = fs.readFileSync(path.join(ROOT, 'js/games/wordGames.js'), 'utf8');
  assert(/race\.submit\(correct \? word : null, correct, null, \{ value: correct \? /.test(ws), 'scramble sends its value (less a hint), and nothing for a skip');
  const bible = fs.readFileSync(path.join(ROOT, 'js/games/bibleGames.js'), 'utf8');
  assert(/race\.submit\(chosenName, isCorrect, null, \{ value: /.test(bible), 'who am I sends its clue value');
});

test('the three race games are offered in online rooms', function () {
  const src = fs.readFileSync(path.join(ROOT, 'js/net/roomUI.js'), 'utf8');
  const list = /ONLINE_GAMES = \[([\s\S]*?)\];/.exec(src)[1];
  ['wordScramble', 'bibleWhoAmI', 'bibleVerseRush'].forEach(function (id) {
    assert(list.indexOf("'" + id + "'") !== -1, id + ' is online');
  });
});

/* ---------- a room ends on this phone's own tiles ---------- */

function findAll(node, cls, out) {
  out = out || [];
  if (node && String(node.className || '').split(/\s+/).indexOf(cls) !== -1) out.push(node);
  ((node && node.children) || []).forEach(function (c) { findAll(c, cls, out); });
  return out;
}

['bibleQuiz', 'guessCountry', 'guessIt'].forEach(function (gameId) {
  test(gameId + ': the online end carries this phone\'s own answers, not the room\'s rounds', async function () {
    const d = device(gameId, 'u1', 'room42');
    d.start();
    const cls = d.log.opts.optionSelector.replace('.', '');
    let answered = 0, right = 0;
    for (let i = 0; i < 40 && !d.ended(); i++) {
      await Promise.resolve();
      await Promise.resolve();
      const opts = findAll(d.api.shell.root, cls);
      // Only the first two rounds are answered; the others pass with no answer from this phone.
      if (i < 2 && opts.length) {
        opts[0].dispatch('click');
        answered++;
        if (d.log.submitted[d.log.submitted.length - 1].correct) right++;
      }
      d.settleRound();
    }
    const end = d.ended();
    assert(end && end.summary, 'the end carries a summary');
    assertEqual(end.quizAnswered, answered, 'only the answers this phone gave count');
    assertEqual(end.quizCorrect, right);
    // In a room the platform's headline names the winner; this phone's own line is the note.
    assert(!end.summary.headline, 'the headline names the winner, not this phone');
    assertEqual(end.summary.note.indexOf(right + ' of ' + answered) === 0, true, end.summary.note);
    assert(!end.summary.places, 'the room ranks the rows');
  });
});

test('familyQuiz: a second tap after a room answer changes nothing', async function () {
  const d = device('familyQuiz', 'u1', 'room42');
  d.FF.QuizBankData = { items: [] };   // the built-in questions are enough; no script to fetch
  d.FF.__sandbox.document.body.appendChild(d.api.shell.root);
  d.FF.__sandbox.document.body.contains = function (n) { return n.isConnected; };
  d.start();
  let opts = [];
  for (let i = 0; i < 40 && !opts.length; i++) {
    await new Promise(function (r) { setTimeout(r, 10); });
    opts = findAll(d.api.shell.root, 'qm-opt');
  }
  assert(opts.length >= 2, 'the first question is on screen');
  opts[0].dispatch('click');
  assertEqual(d.log.submitted.length, 1, 'one answer sent');
  assert(opts.every(function (b) { return b.disabled; }), 'every option locks until the round settles');
  opts[0].dispatch('click');
  opts[1].dispatch('click');
  assertEqual(d.log.submitted.length, 1, 'taps after the answer send nothing more');
  for (let i = 0; i < 40 && !d.ended(); i++) { d.settleRound(); await Promise.resolve(); await Promise.resolve(); await new Promise(function (r) { setTimeout(r, 5); }); }
  const end = d.ended();
  assert(end && end.summary, 'the room end carries a summary');
  assertEqual(end.quizAnswered, 1, 'one answered question, however often it was tapped');
  assert(end.quizCorrect <= 1);
});
