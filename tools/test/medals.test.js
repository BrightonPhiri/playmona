'use strict';
/* Medals (docs/superpowers/specs/2026-12-17-medals-design.md): 50 medals in four kinds,
   one checker in js/medals.js. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const BASE = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/scoring.js', 'js/medals.js'];
function fresh() { const FF = loadFF(BASE); FF.Storage.set('stats', FF.Stats.defaultStats()); return FF; }

test('medals: 50 medals, 34 pictures, four kinds', function () {
  const FF = fresh();
  assertEqual(FF.Medals.total().max, 50);
  const arts = {}; FF.Medals.LIST.forEach(function (m) { arts[m.art] = 1; });
  assertEqual(Object.keys(arts).length, 34);
  const per = {}; FF.Medals.LIST.forEach(function (m) { per[m.kind] = (per[m.kind] || 0) + (m.steps ? 3 : 1); });
  assertEqual(JSON.stringify(per), JSON.stringify({ back: 12, skill: 12, explore: 13, others: 13 }));
});

test('medals: Game Collector steps at 10, 50, 200 and a jump saves every step', function () {
  const FF = fresh(); const s = FF.Stats.get(); s.gamesPlayed = 9; FF.Stats.save(s);
  assertEqual(FF.Medals.check().filter(function (m) { return m.id === 'collector'; }).length, 0);
  s.gamesPlayed = 200; FF.Stats.save(s);
  const got = FF.Medals.check().filter(function (m) { return m.id === 'collector'; });
  assertEqual(JSON.stringify(got), JSON.stringify([{ id: 'collector', step: 3 }]));
  assertEqual(Object.keys(FF.Medals.earned().collector.steps).length, 3);
  assertEqual(FF.Medals.check().length, 0, 'never twice');
});

test('medals: Night Owl 22:00-02:59, Early Bird 05:00-06:59', function () {
  const FF = fresh();
  function at(h, m) { const d = new Date(2026, 11, 17, h, m); return { at: d.getTime(), gameId: 'quizMix', kind: 'quiz' }; }
  function owl(f) { return FF.Medals.find('nightOwl').feat(f, FF.Stats.get()); }
  function bird(f) { return FF.Medals.find('earlyBird').feat(f, FF.Stats.get()); }
  assertEqual([owl(at(23, 30)), owl(at(2, 30)), owl(at(3, 0)), owl(at(21, 59))].join(), 'true,true,false,false');
  assertEqual([bird(at(5, 0)), bird(at(6, 59)), bird(at(7, 0))].join(), 'true,true,false');
});

test('medals: progress gives the next target', function () {
  const FF = fresh(); const s = FF.Stats.get(); s.gamesPlayed = 34; FF.Stats.save(s); FF.Medals.check();
  assertEqual(JSON.stringify(FF.Medals.progress('collector')), JSON.stringify({ step: 1, value: 34, target: 50 }));
});

/* ---------- Task 2: recording a game ---------- */
function game(FF, rows, extra) {
  FF.Stats.recordGamePlayed('guessIt', 'Guess It!', 'visual');
  FF.Stats.recordResult({ results: rows, meId: 'me' });
  return FF.Medals.recordGame(Object.assign({ gameId: 'guessIt', kind: 'visual', at: new Date(2026, 11, 17, 15).getTime(), results: rows, meId: 'me' }, extra || {}));
}
const ids = function (list) { return list.map(function (m) { return m.id + (m.step ? ':' + m.step : ''); }).sort().join(); };

test('medals: someone else winning on my phone gives me no skill medal', function () {
  const FF = fresh();
  const got = game(FF, [{ id: 'tk', points: 9, bestStreak: 12 }, { id: 'me', points: 3, bestStreak: 2 }]);
  assertEqual(ids(got), 'welcome');
});

test('medals: my own win and streak count', function () {
  const FF = fresh();
  const got = game(FF, [{ id: 'me', points: 9, bestStreak: 10, fastest: 800 }, { id: 'tk', points: 3 }]);
  assertEqual(ids(got), 'fastest,hotStreak:2,welcome,winner:1');
});

test('medals: no row for me means playing medals only', function () {
  const FF = fresh();
  assertEqual(ids(game(FF, [{ id: 'teamA', points: 9, bestStreak: 20 }])), 'welcome');
});

test('medals: a room team row marked isMe counts as my win', function () {
  const FF = fresh();
  const rows = [{ id: 'teamRed', isMe: true, points: 9 }, { id: 'teamBlue', points: 4 }];
  FF.Stats.recordGamePlayed('quizMix', 'Quiz Mix', 'quiz');
  FF.Stats.recordResult({ results: rows, meId: 'uid-1' });
  const got = FF.Medals.recordGame({ gameId: 'quizMix', kind: 'quiz', at: new Date(2026, 11, 17, 15).getTime(), results: rows, meId: 'uid-1', room: true });
  assert(ids(got).indexOf('winner:1') !== -1, ids(got));
});

test('medals: room, host and daily counters', function () {
  const FF = fresh();
  game(FF, [{ id: 'me', points: 1 }], { room: true, host: true, daily: '2026-12-17' });
  const s = FF.Stats.get();
  assertEqual([s.roomGames, s.hostedGames, Object.keys(s.dailyDone).length].join(), '1,1,1');
  assert(FF.Medals.earned().rooms && FF.Medals.earned().host && FF.Medals.earned().daily);
});

test('medals: day run counts days in a row and resets after a gap', function () {
  const FF = fresh();
  [15, 16, 17, 19].forEach(function (d) { game(FF, [{ id: 'me', points: 1 }], { at: new Date(2026, 11, d, 12).getTime() }); });
  const s = FF.Stats.get();
  assertEqual([s.bestDayRun, s.dayRunNow].join(), '3,1');
  assertEqual(FF.Medals.earned().onARoll.step, 1);
});

test('medals: Perfect Round only in games that log wrong answers', function () {
  const FF = fresh();
  FF.Medals.PERFECT_GAMES.length = 0; FF.Medals.PERFECT_GAMES.push('bibleQuiz');
  const row = { id: 'me', points: 5, correct: 6, wrong: 0 };
  assertEqual(ids(game(FF, [row], { gameId: 'guessIt' })).indexOf('perfect'), -1);
  assert(ids(game(FF, [row], { gameId: 'bibleQuiz' })).indexOf('perfect') !== -1);
});

test('medals: Game Night Champion needs me on top', function () {
  const FF = fresh();
  const lost = FF.Medals.recordGame({ gameId: 'gameNight', gameNight: true, results: [{ id: 'tk', points: 9 }, { id: 'me', points: 4 }], meId: 'me' });
  assertEqual(ids(lost).indexOf('champion'), -1);
  const won = FF.Medals.recordGame({ gameId: 'gameNight', gameNight: true, results: [{ id: 'me', points: 9 }, { id: 'tk', points: 4 }], meId: 'me' });
  assert(ids(won).indexOf('champion') !== -1);
});
