'use strict';
const { loadFF, test, assert, assertEqual } = require('./harness');

function bank() {
  return loadFF(['js/core.js', 'js/i18n.js', 'js/registry.js', 'js/gameLength.js', 'js/data/quiz.js', 'js/games/quizMix.js', 'js/data/quizbank.js']);
}

test('Quiz Mix has thousands of questions across its topics', function () {
  const FF = bank();
  const all = FF.QuizBank.all();
  assert(all.length > 4500, 'expected 4,500+ questions, got ' + all.length);
  const counts = FF.QuizBank.counts();
  ['general', 'science', 'geography', 'history', 'sport', 'music', 'africa'].forEach(function (id) {
    assert(counts[id] > 20, id + ' has questions');
  });
});

test('every question is well formed', function () {
  const FF = bank();
  FF.QuizBank.all().forEach(function (q) {
    const n = q.tf ? 2 : 4;
    assertEqual(q.options.length, n, 'options for: ' + q.q);
    assert(q.answer >= 0 && q.answer < n, 'answer in range: ' + q.q);
    assert(q.q.length > 5 && !/%[0-9A-F]{2}|&quot;|&#039;/.test(q.q), 'decoded text: ' + q.q);
    assert(['easy', 'normal', 'hard'].indexOf(q.difficulty) !== -1, 'difficulty: ' + q.q);
  });
});

test('topics and difficulty narrow the pool', function () {
  const FF = bank();
  const geo = FF.QuizBank.pool(['geography'], 'normal');
  assert(geo.length > 100 && geo.every(function (q) { return q.topic === 'geography'; }), 'geography only');
  const easy = FF.QuizBank.pool([], 'easy');
  assert(easy.every(function (q) { return q.difficulty !== 'hard'; }), 'easy leaves out hard questions');
});

test('the built-in questions still play without the big bank', function () {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/registry.js', 'js/gameLength.js', 'js/data/quiz.js', 'js/games/quizMix.js']);
  assert(FF.QuizBank.all().length > 600, 'built-in multiple choice + true or false');
});

/* ---------- one end screen ---------- */

test('quizMix: endSummary carries what the old results screen showed', function () {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/gameUI.js', 'js/registry.js', 'js/gameLength.js', 'js/data/quiz.js', 'js/games/quizMix.js']);
  const G = FF.QuizMixGame;
  const solo = [{ id: 'me', name: 'Ben' }];
  const totals = { c: 7, a: 10, topics: { science: { c: 4, a: 5 }, history: { c: 3, a: 5 } } };
  const mine = { right: 7, played: 10, best: 4, fastest: 2300, topics: { science: { c: 4, a: 5 }, history: { c: 3, a: 5 } } };
  const s = G.endSummary(totals, solo, { me: mine });
  assertEqual(s.headline, '7 of 10 right');
  assertEqual(s.ring, { value: 0.7, label: 'Right' });
  assertEqual(s.stats.map(function (x) { return x.label + '=' + x.value; }), ['Best streak=4', 'Fastest=2.3 s', 'Best topic=Science & nature']);
  assert(s.stats.length <= 3, 'a ring leaves room for three stats');
  assertEqual([typeof s.panel.draw, s.panel.title], ['function', 'By topic']);
  assert(!s.lines, 'one player has no per-player lines');
  const none = G.endSummary({ c: 0, a: 0, topics: {} }, solo, { me: { right: 0, played: 0, best: 0, fastest: null, topics: {} } });
  assertEqual(none.ring.value, 0);
  assert(!none.panel && !none.stats, 'nothing played: nothing to add');
  const two = G.endSummary(totals, [{ id: 'a', name: 'Amy' }, { id: 'b', name: 'Ben' }], {
    a: { right: 5, played: 5, best: 3, fastest: 1900, topics: { history: { c: 5, a: 5 } } },
    b: { right: 2, played: 5, best: 1, fastest: null, topics: { science: { c: 1, a: 1 } } }
  });
  assertEqual(two.lines.a, '5/5 right · best streak 3 · fastest 1.9s · best at History');
  assertEqual(two.lines.b, '2/5 right', 'one answer is too few to name a best topic');
  assert(!two.stats, 'several players have lines, not stat tiles');
  // In a room the podium may be topped by someone else, so this phone's line is a note.
  const room = G.endSummary(totals, solo, { me: mine }, true);
  assert(!room.headline, 'a room headline names the winner, not this phone');
  assertEqual(room.note, '7 of 10 right');
});

test('quizMix: a scorer with no stats entry still gets a line', function () {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/gameUI.js', 'js/registry.js', 'js/gameLength.js', 'js/data/quiz.js', 'js/games/quizMix.js']);
  const G = FF.QuizMixGame;
  const s = G.endSummary({ c: 0, a: 0, topics: {} }, [{ id: 'a', name: 'Amy' }, { id: 'b', name: 'Ben' }], { a: { right: 1, played: 2, best: 1, fastest: null, topics: {} } });
  assertEqual(s.lines.b, '0/0 right', 'the missing player still gets a line');
});
