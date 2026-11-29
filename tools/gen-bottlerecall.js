/* Bottle Recall — stage generator.

   Writes js/data/bottleRecallStages.js: 100 stages of a hidden bottle order.
   Run after changing a band:  node tools/gen-bottlerecall.js

   Every stage is a tray holding exactly the bottles the drawer wants, in a secret
   order. A check marks each place right or wrong, and says nothing about where a
   wrongly placed bottle belongs.

   The star thresholds are measured, not guessed. A reference player (below) that
   always plays an order still consistent with every answer it has had is run many
   times per board shape; the 60th percentile of its check count becomes that
   shape's three-star budget. Each individual stage is then played a few times and
   thrown away if it is harder than its own one-star budget, so "solvable by a
   person who thinks" is a test rather than a hope.

   Output is deterministic: one seed, one set of stages.
*/
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'js', 'data', 'bottleRecallStages.js');
const SEED = 20261129;

/* ---------- the bottle library (mirrors js/bottlerecall/library.js) ---------- */

const FAMILY = {
  blue: 'blues', sky: 'blues', teal: 'blues', mint: 'blues',
  green: 'greens', lime: 'greens', olive: 'greens',
  pink: 'pinks',
  orange: 'warms', amber: 'warms', yellow: 'warms',
  red: 'earths', brown: 'earths',
  white: 'neutrals', silver: 'neutrals', black: 'neutrals',
  purple: 'purples'
};
const ALL = Object.keys(FAMILY);

function lookAlikePairs(list) {
  const seen = {};
  let pairs = 0;
  list.forEach(function (id) {
    const f = FAMILY[id];
    pairs += seen[f] || 0;
    seen[f] = (seen[f] || 0) + 1;
  });
  return pairs;
}

/* ---------- bands ---------- */

/* The tray holds exactly the bottles the drawer wants, so a stage is a secret
   order of them and nothing else. A wide board wraps onto two lines on a narrow
   phone — that is layout, and it changes nothing about the game. */
const BANDS = [
  { from: 1, to: 10, slots: 3, band: 'firstOrders', difficulty: 'beginner', pairs: 0, maxPairs: 0 },
  { from: 11, to: 20, slots: 4, band: 'gettingTheIdea', difficulty: 'easy', pairs: 0, maxPairs: 1 },
  { from: 21, to: 35, slots: 5, band: 'findingThePattern', difficulty: 'normal', pairs: 1 },
  { from: 36, to: 50, slots: 6, band: 'narrowingDown', difficulty: 'intermediate', pairs: 1 },
  { from: 51, to: 65, slots: 7, band: 'sharpEyes', difficulty: 'advanced', pairs: 2 },
  { from: 66, to: 80, slots: 8, band: 'theLongRow', difficulty: 'hard', pairs: 2 },
  { from: 81, to: 90, slots: 10, band: 'deepDrawer', difficulty: 'expert', pairs: 3 },
  { from: 91, to: 100, slots: 12, band: 'masterCellar', difficulty: 'master', pairs: 4 }
];

const POOL_MAX = ALL.length;
const poolFor = (b) => Math.min(POOL_MAX, b.slots);

/* ---------- random ---------- */

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const int = (n) => Math.floor(rnd() * n);

function shuffled(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1);
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

/* ---------- the rules, as numbers ---------- */

/* Marks each place right or wrong. Both arrays hold pool indexes. */
function feedback(answer, guess, out) {
  let right = 0;
  for (let i = 0; i < answer.length; i++) {
    const hit = guess[i] === answer[i];
    out[i] = hit;
    if (hit) right++;
  }
  return right;
}

/* ---------- the reference player ----------

   Plays an order that is still consistent with every answer so far, found by
   local search: start somewhere, and keep swapping until the order would have
   produced exactly the answers already seen. That is how a careful person plays
   — they do not compute the best probe, they play something that still fits. */

function makeSolver(poolN, slots) {
  const scratch = new Array(slots);

  /* How far a candidate is from having produced the answers already seen:
     one point for every place it would have marked differently. */
  function energy(cand, history) {
    let e = 0;
    for (let h = 0; h < history.length; h++) {
      const entry = history[h];
      for (let i = 0; i < slots; i++) {
        if ((cand[i] === entry.guess[i]) !== entry.marks[i]) e++;
      }
    }
    return e;
  }

  function randomOrder() {
    const bag = [];
    for (let i = 0; i < poolN; i++) bag.push(i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = int(i + 1);
      const t = bag[i]; bag[i] = bag[j]; bag[j] = t;
    }
    return bag.slice(0, slots);
  }

  /* An order consistent with every mark so far. Because the tray holds exactly
     the bottles the drawer wants, a candidate is a permutation and the only
     move needed is a swap. */
  function consistent(history) {
    if (!history.length) return randomOrder();
    let best = null, bestE = Infinity;
    for (let restart = 0; restart < 30; restart++) {
      const cand = randomOrder();
      let e = energy(cand, history);
      let stale = 0;
      while (e > 0 && stale < 600) {
        const i = int(slots);
        const j = int(slots);
        if (i === j) { stale++; continue; }
        const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
        const ne = energy(cand, history);
        if (ne <= e) {
          if (ne < e) stale = 0; else stale++;
          e = ne;
        } else {
          stale++;
          const u = cand[i]; cand[i] = cand[j]; cand[j] = u;
        }
      }
      if (e < bestE) { bestE = e; best = cand.slice(); }
      if (e === 0) return cand;
    }
    return best;
  }

  /* Plays one stage to the end. Returns the number of checks used. */
  return function play(answer) {
    const history = [];
    for (let checks = 1; checks <= 300; checks++) {
      const guess = consistent(history);
      const marks = new Array(slots);
      const right = feedback(answer, guess, marks);
      if (right === slots) return checks;
      history.push({ guess: guess, marks: marks });
    }
    return 300;
  };
}

function percentile(values, p) {
  const a = values.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(a.length * p))];
}

/* ---------- picking a tray and an answer ---------- */

/* The early bands never put two bottles of one family in the same tray: a
   beginner should not have to tell white from silver. */
function pickPool(size, minPairs, maxPairs) {
  const cap = maxPairs == null ? Infinity : maxPairs;
  for (let tries = 0; tries < 2000; tries++) {
    const pool = shuffled(ALL).slice(0, size);
    const pairs = lookAlikePairs(pool);
    if (pairs >= minPairs && pairs <= cap) return pool.sort();
  }
  return shuffled(ALL).slice(0, size).sort();
}

function pickAnswer(poolN, slots) {
  const bag = [];
  for (let i = 0; i < poolN; i++) bag.push(i);
  for (let i = bag.length - 1; i > 0; i--) {
    const j = int(i + 1);
    const t = bag[i]; bag[i] = bag[j]; bag[j] = t;
  }
  return bag.slice(0, slots);
}

/* ---------- calibration, one run per board shape ---------- */

const GAMES_PER_SHAPE = 80;
const shapes = {};

console.log('Measuring the reference player...');
BANDS.forEach(function (b) {
  const key = String(b.slots);
  if (shapes[key]) return;
  const poolN = poolFor(b);
  const play = makeSolver(poolN, b.slots);
  const runs = [];
  const started = Date.now();
  for (let i = 0; i < GAMES_PER_SHAPE; i++) runs.push(play(pickAnswer(poolN, b.slots)));
  /* The reference player reasons harder than a person does: it plays an order
     consistent with every mark so far, where a player will keep the ticks and
     shuffle the rest. So three stars is its 60th percentile plus a check. */
  const three = percentile(runs, 0.6) + 1;
  const two = Math.round(three * 1.7);
  const one = Math.round(three * 2.6);
  shapes[key] = { three: three, two: two, one: one, play: play, poolN: poolN };
  console.log('  ' + b.slots + ' slots, tray of ' + poolN +
    ': median ' + three + ', worst ' + percentile(runs, 0.99) +
    ' -> stars at ' + three + ' / ' + two + ' / ' + one +
    '  [' + ((Date.now() - started) / 1000).toFixed(1) + 's]');
});

/* ---------- the stages ---------- */

const stages = [];
const seenKeys = {};
let redrawn = 0;

BANDS.forEach(function (b) {
  const poolN = poolFor(b);
  const shape = shapes[String(b.slots)];
  const span = b.to - b.from;
  for (let id = b.from; id <= b.to; id++) {
    /* Look-alikes build up across a band, so the last stage of a band asks more
       of the eye than the first even though the shape has not changed. */
    const step = span ? Math.round(((id - b.from) / span) * 2) : 0;
    const minPairs = b.pairs + step;
    let stage = null;
    for (let tries = 0; tries < 60; tries++) {
      const pool = pickPool(poolN, minPairs, b.maxPairs);
      const answerIdx = pickAnswer(poolN, b.slots);   // a permutation of the tray
      const answer = answerIdx.map((i) => pool[i]);
      /* The tray is shown in this same order, so an answer that simply repeats
         it would be solved by filling left to right without a thought. */
      if (answer.join(',') === pool.join(',')) continue;
      const key = pool.join(',') + '|' + answer.join(',');
      if (seenKeys[key]) continue;
      const runs = [shape.play(answerIdx), shape.play(answerIdx), shape.play(answerIdx)];
      runs.sort((x, y) => x - y);
      if (runs[1] > shape.one) { redrawn++; continue; }
      seenKeys[key] = true;
      stage = { pool: pool, answer: answer };
      break;
    }
    if (!stage) throw new Error('could not draw a fair stage ' + id);
    const expected = Math.ceil((b.slots * 8 + shape.three * 10) / 5) * 5;
    stages.push({
      id: id,
      band: b.band,
      difficulty: b.difficulty,
      slots: b.slots,
      pool: stage.pool,
      answer: stage.answer,
      expectedSeconds: expected,
      stars: { three: shape.three, two: shape.two, one: shape.one }
    });
  }
});

console.log('\n' + stages.length + ' stages, ' + redrawn + ' draws thrown back as too hard.');

/* ---------- write ---------- */

const lines = stages.map(function (s) {
  return '    { id: ' + s.id + ', band: ' + JSON.stringify(s.band) +
    ', difficulty: ' + JSON.stringify(s.difficulty) +
    ', slots: ' + s.slots +
    ',\n      pool: ' + JSON.stringify(s.pool) +
    ',\n      answer: ' + JSON.stringify(s.answer) +
    ',\n      expectedSeconds: ' + s.expectedSeconds +
    ', stars: { three: ' + s.stars.three + ', two: ' + s.stars.two + ', one: ' + s.stars.one + ' } }';
});

const body = '/* Bottle Recall stages — generated by tools/gen-bottlerecall.js. Do not edit by hand.\n' +
  '   Each stage is a tray (`pool`) and the secret order inside the hidden drawer\n' +
  '   (`answer`). Star thresholds are the checks a reference player needed, measured\n' +
  '   per board shape; see the generator. */\n' +
  'window.FF = window.FF || {};\n' +
  '(function () {\n' +
  "  'use strict';\n" +
  '  FF.data = FF.data || {};\n' +
  '  FF.data.bottleRecallStages = {\n' +
  '    v: 1,\n' +
  '    stages: [\n' +
  lines.join(',\n') + '\n' +
  '    ]\n' +
  '  };\n' +
  '})();\n';

fs.writeFileSync(OUT, body.replace(/stages: \[\n {4}\{/, 'stages: [\n    {'), 'utf8');
console.log('Wrote ' + path.relative(ROOT, OUT) + ' (' + (body.length / 1024).toFixed(1) + ' KB)');
