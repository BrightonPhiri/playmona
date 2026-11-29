'use strict';
/* Bottle Recall: the 100 stages, the two numbers a check answers, the stars and
   the timed scoring. The point of most of this is the promise that no stage is
   a brute-force slog — the generator measures that with a reference player and
   writes the result into the data, and the last test here replays that player
   on a sample so the claim keeps being checked. */
const { loadFF, test, assert, assertEqual } = require('./harness');

function load() {
  return loadFF([
    'js/core.js',
    'js/storage.js',
    'js/i18n.js',
    'js/bottlerecall/library.js',
    'js/data/bottleRecallStages.js',
    'js/bottlerecall/rules.js',
    'js/bottlerecall/progress.js'
  ]);
}

const FF = load();
const Lib = FF.BottleRecall.Library;
const R = FF.BottleRecall.Rules;
const P = FF.BottleRecall.Progress;
const STAGES = FF.data.bottleRecallStages.stages;

/* ---------------- the library ---------------- */

test('br library: seventeen bottles, all distinct, magenta left out', function () {
  assertEqual(Lib.ids.length, 17);
  assertEqual(new Set(Lib.ids).size, 17);
  assert(!Lib.has('magenta'), 'magenta is not dealt');
  Lib.all.forEach(function (b) {
    assert(b.family, b.id + ' has a family');
    assert(Lib.label(b.id).length > 2, b.id + ' has a name for screen readers');
    assert(Lib.src(b.id).indexOf('bottleRecall/bottles/' + b.id) !== -1, b.id + ' has a picture');
  });
});

test('br library: look-alike pairs are counted per family', function () {
  assertEqual(Lib.lookAlikePairs(['blue', 'sky']), 1);
  assertEqual(Lib.lookAlikePairs(['blue', 'sky', 'teal']), 3);
  assertEqual(Lib.lookAlikePairs(['blue', 'green', 'red']), 0);
});

/* ---------------- the stages ---------------- */

test('br stages: a hundred of them, every one usable', function () {
  assertEqual(STAGES.length, 100);
  STAGES.forEach(function (s, i) {
    assertEqual(s.id, i + 1, 'stage ' + (i + 1) + ' is in order');
    assertEqual(R.validate(s), null, 'stage ' + s.id + ': ' + R.validate(s));
  });
});

test('br stages: the tray always has two spare bottles, and no stage repeats', function () {
  const seen = new Set();
  STAGES.forEach(function (s) {
    assertEqual(s.pool.length, Math.min(Lib.ids.length, s.slots + 2), 'stage ' + s.id + ' tray size');
    const key = s.pool.join(',') + '|' + s.answer.join(',');
    assert(!seen.has(key), 'stage ' + s.id + ' repeats an earlier tray and order');
    seen.add(key);
  });
});

test('br stages: the ladder climbs and never jumps backwards', function () {
  let slots = 0;
  let three = 0;
  STAGES.forEach(function (s) {
    assert(s.slots >= slots, 'stage ' + s.id + ' has no fewer slots than the one before');
    assert(s.stars.three >= three, 'stage ' + s.id + ' is no easier than the one before');
    slots = s.slots;
    three = s.stars.three;
  });
  assertEqual(STAGES[0].slots, 3);
  assertEqual(STAGES[99].slots, 12);
});

test('br stages: harder bands put more look-alike bottles in the tray', function () {
  const early = Lib.lookAlikePairs(STAGES[0].pool);
  const late = Lib.lookAlikePairs(STAGES[99].pool);
  assert(late > early, 'the master tray is more confusing than the first one');
});

/* ---------------- a check ---------------- */

test('br check: counts the right places and the right bottles in wrong places', function () {
  const answer = ['blue', 'green', 'red'];
  assertEqual(R.check(answer, ['blue', 'green', 'red']), { right: 3, near: 0, solved: true });
  assertEqual(R.check(answer, ['blue', 'red', 'green']), { right: 1, near: 2, solved: false });
  assertEqual(R.check(answer, ['green', 'red', 'blue']), { right: 0, near: 3, solved: false });
  assertEqual(R.check(answer, ['white', 'silver', 'black']), { right: 0, near: 0, solved: false });
  assertEqual(R.check(answer, ['blue', 'white', 'red']), { right: 2, near: 0, solved: false });
});

test('br check: a check never says which bottle or which slot', function () {
  const out = R.check(['blue', 'green', 'red'], ['green', 'blue', 'white']);
  assertEqual(Object.keys(out).sort().join(), 'near,right,solved');
});

/* ---------------- stars ---------------- */

test('br stars: both the mistakes and the clock have to be met', function () {
  const s = { stars: { three: 3, two: 5, one: 8 }, expectedSeconds: 60 };
  assertEqual(R.stars(s, 0, 10), 3);
  assertEqual(R.stars(s, 3, 60), 3);
  assertEqual(R.stars(s, 3, 61), 2, 'a slow clean run drops a tier');
  assertEqual(R.stars(s, 4, 30), 2, 'extra mistakes drop a tier even when fast');
  assertEqual(R.stars(s, 5, 90), 2);
  assertEqual(R.stars(s, 8, 150), 1);
  assertEqual(R.stars(s, 9, 10), 0, 'past the one-star mistakes is no stars');
  assertEqual(R.stars(s, 0, 151), 0, 'past the one-star time is no stars');
});

test('br stars: the next tier up is reported in both numbers', function () {
  const s = { stars: { three: 3, two: 5, one: 8 }, expectedSeconds: 60 };
  assertEqual(R.nextStarUp(s, 2), { mistakes: 3, seconds: 60 });
  assertEqual(R.nextStarUp(s, 1), { mistakes: 5, seconds: 90 });
  assertEqual(R.nextStarUp(s, 3), null);
});

/* ---------------- timed challenge ---------------- */

test('br timed: boards grow, and no single award is over ten', function () {
  assertEqual([0, 1, 2, 3, 20].map(R.timedSlots), [3, 3, 4, 4, 7]);
  for (let slots = 3; slots <= 7; slots++) {
    for (let m = 0; m <= 20; m++) {
      const fast = R.timedPoints(slots, m, 0);
      const slow = R.timedPoints(slots, m, 9999);
      assert(fast >= 1 && fast <= 10, slots + ' slots, ' + m + ' mistakes, fast: ' + fast);
      assert(slow >= 1 && slow <= 10, slots + ' slots, ' + m + ' mistakes, slow: ' + slow);
      assert(fast >= slow, 'being quick is never worth less');
    }
  }
  assert(R.timedPoints(7, 0, 0) > R.timedPoints(3, 0, 0), 'a bigger board pays more');
  assert(R.timedPoints(5, 0, 0) > R.timedPoints(5, 12, 0), 'mistakes cost');
});

test('br timed: a dealt board is a usable stage', function () {
  const seeded = { shuffle: function (a) { return a.slice().reverse(); } };
  for (let solved = 0; solved < 8; solved++) {
    const b = R.dealBoard(seeded, solved);
    assertEqual(R.validate({
      id: 1, slots: b.slots, pool: b.pool, answer: b.answer,
      stars: b.stars, expectedSeconds: b.expectedSeconds
    }), null, 'board after ' + solved);
  }
});

/* ---------------- saved progress ---------------- */

test('br progress: a replay never lowers a saved star rating or best', function () {
  let p = P.empty();
  p = P.record(p, 1, { done: true, stars: 3, ms: 20000, mistakes: 1 }, 'a');
  p = P.record(p, 1, { done: true, stars: 1, ms: 90000, mistakes: 9 }, 'b');
  assertEqual(p.stages['1'].stars, 3);
  assertEqual(p.stages['1'].bestMs, 20000);
  assertEqual(p.stages['1'].bestMistakes, 1);
  assertEqual(p.stages['1'].plays, 2);
});

test('br progress: one attempt id only counts once', function () {
  let p = P.empty();
  p = P.record(p, 1, { done: true, stars: 2, ms: 1000, mistakes: 0 }, 'same');
  p = P.record(p, 1, { done: true, stars: 2, ms: 1000, mistakes: 0 }, 'same');
  assertEqual(p.stages['1'].plays, 1);
});

test('br progress: finishing a stage unlocks the next one and nothing further', function () {
  let p = P.empty();
  assertEqual([P.state(p, 1), P.state(p, 2)], ['open', 'locked']);
  p = P.record(p, 1, { done: true, stars: 1, ms: 1000, mistakes: 2 }, 'a');
  assertEqual([P.state(p, 1), P.state(p, 2), P.state(p, 3)], ['done', 'open', 'locked']);
  assertEqual(P.next(p, [1, 2, 3]), 2);
});

test('br progress: two devices merge to the better of each', function () {
  let a = P.record(P.empty(), 1, { done: true, stars: 3, ms: 9000, mistakes: 0 }, 'a');
  let b = P.record(P.empty(), 2, { done: true, stars: 1, ms: 50000, mistakes: 7 }, 'b');
  b = P.record(b, 1, { done: true, stars: 2, ms: 4000, mistakes: 4 }, 'c');
  a = P.recordTimed(a, 60, { points: 40, boards: 5, mistakes: 3 }, 'd');
  b = P.recordTimed(b, 60, { points: 25, boards: 7, mistakes: 9 }, 'e');
  const m = P.merge(a, b);
  assertEqual(m.stages['1'].stars, 3);
  assertEqual(m.stages['1'].bestMs, 4000);
  assertEqual(m.stages['2'].stars, 1);
  assertEqual(m.highest, 3);
  assertEqual(m.timed['60'].best, 40);
  assertEqual(m.timed['60'].boards, 7);
  assert(P.same(m, P.merge(b, a)), 'merging either way round gives the same thing');
});

test('br progress: the stage in hand survives a reload and is thrown away when it ends', function () {
  FF.Storage.setScope('alice');
  P.clearRun();
  assertEqual(P.loadRun(), null);
  P.saveRun({ stage: 7, slots: ['blue', 'red'], history: [{ guess: ['blue', 'red'], right: 1, near: 0 }], mistakes: 1, ms: 32000 });
  const back = P.loadRun();
  assertEqual(back.stage, 7);
  assertEqual(back.mistakes, 1);
  assertEqual(back.history.length, 1);
  assertEqual(back.ms, 32000);
  P.clearRun();
  assertEqual(P.loadRun(), null);
});

test('br progress: rubbish in storage never crashes the game', function () {
  assertEqual(P.clean(null).stages, {});
  assertEqual(P.clean({ stages: { x: 1, '3': { stars: 99 } } }).stages['3'].stars, 3);
  assertEqual(P.clean({ stages: {}, highest: -4 }).highest, 1);
  FF.Storage.set(P.RUN_KEY, { stage: 'no' });
  assertEqual(P.loadRun(), null);
  FF.Storage.remove(P.RUN_KEY);
});

/* ---------------- the promise that stages are solvable ---------------- */

/* The same reference player tools/gen-bottlerecall.js calibrates with: keep
   playing an order that is still consistent with every answer so far. If a
   stage needs far more checks than its data claims, the data is wrong. */
function solve(stage, rounds) {
  const pool = stage.pool;
  const slots = stage.slots;
  let seed = 7 + stage.id * 31;
  function rand() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
  function randomOrder() {
    const bag = pool.slice();
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = bag[i]; bag[i] = bag[j]; bag[j] = t;
    }
    return bag.slice(0, slots);
  }
  function energy(cand, history) {
    let e = 0;
    for (let h = 0; h < history.length; h++) {
      const got = R.check(cand, history[h].guess);
      e += Math.abs(got.right - history[h].right) + Math.abs(got.near - history[h].near);
    }
    return e;
  }
  function consistent(history) {
    if (!history.length) return randomOrder();
    for (let restart = 0; restart < 30; restart++) {
      const cand = randomOrder();
      let e = energy(cand, history);
      let stale = 0;
      while (e > 0 && stale < 700) {
        const i = Math.floor(rand() * slots);
        const j = Math.floor(rand() * slots);
        let k = -1;
        let old = null;
        if (rand() < 0.3) {
          const spare = pool.filter(function (id) { return cand.indexOf(id) === -1; });
          if (!spare.length) { stale++; continue; }
          k = Math.floor(rand() * spare.length);
          old = cand[i];
          cand[i] = spare[k];
        } else {
          if (i === j) { stale++; continue; }
          const t = cand[i]; cand[i] = cand[j]; cand[j] = t;
        }
        const ne = energy(cand, history);
        if (ne <= e) { if (ne < e) stale = 0; else stale++; e = ne; } else {
          stale++;
          if (k >= 0) cand[i] = old;
          else { const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
        }
      }
      if (e === 0) return cand;
    }
    return randomOrder();
  }
  const counts = [];
  for (let g = 0; g < rounds; g++) {
    const history = [];
    let checks = 0;
    for (checks = 1; checks <= 120; checks++) {
      const guess = consistent(history);
      const got = R.check(stage.answer, guess);
      if (got.solved) break;
      history.push({ guess: guess, right: got.right, near: got.near });
    }
    counts.push(checks);
  }
  counts.sort(function (a, b) { return a - b; });
  return counts[Math.floor(counts.length / 2)];
}

test('br stages: a player who thinks beats every band inside its one-star budget', function () {
  [1, 15, 28, 44, 58, 72, 85, 100].forEach(function (id) {
    const s = R.stage(id);
    const median = solve(s, 3);
    assert(median <= s.stars.one,
      'stage ' + id + ' (' + s.slots + ' slots) took ' + median + ' checks, past its one-star budget of ' + s.stars.one);
  });
});
