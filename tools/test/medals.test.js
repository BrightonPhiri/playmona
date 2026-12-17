'use strict';
/* Medals (docs/superpowers/specs/2026-12-17-medals-design.md): 50 medals in four kinds,
   one checker in js/medals.js. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const BASE = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/scoring.js', 'js/medals.js'];
// An account as it is after sign-in: default stats, already migrated (js/auth.js runs FF.Medals.migrate()).
function fresh() { const FF = old(); FF.Medals.migrate(); return FF; }
// An account from before the medals update: not migrated yet.
function old() { const FF = loadFF(BASE); FF.Storage.set('stats', FF.Stats.defaultStats()); return FF; }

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
  const got = game(FF, [{ id: 'me', points: 9, bestStreak: 10, fastest: 0.8 }, { id: 'tk', points: 3 }]);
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

/* ---------- Task 3: migration and sync ---------- */
test('medals: migration keeps old medals and back-fills quietly, once', function () {
  const FF = old(); const s = FF.Stats.get();
  s.achievements = ['firstWin', 'streak10', 'explorer']; s.gamesPlayed = 60; s.myWins = 12; FF.Stats.save(s);
  assertEqual(FF.Medals.migrate(), true);
  const e = FF.Medals.earned();
  assertEqual([e.winner.step, e.hotStreak.step, !!e.kind_world, e.collector.step].join(), '2,2,true,2');
  assertEqual(e.kind_world.at, 0);
  assertEqual(FF.Medals.migrate(), false);
});

test('medals: migration back-fills days in a row and daily games', function () {
  const FF = old(); const s = FF.Stats.get();
  s.daily = { '2026-12-01': 1, '2026-12-02': 2, '2026-12-03': 1, '2026-12-04': 1, '2026-12-06': 1 }; FF.Stats.save(s);
  FF.Storage.set('dailyLog', { '2026-12-01': { score: 4 }, '2026-12-02': { score: 2 } });
  FF.Medals.migrate();
  const after = FF.Stats.get();
  assertEqual([after.bestDayRun, Object.keys(after.dailyDone).length].join(), '4,2');
  assertEqual([FF.Medals.earned().onARoll.step, FF.Medals.earned().daily.step].join(), '1,1');
});

test('medals: two devices keep both sets of medals', function () {
  const FF = fresh();
  const a = { gamesPlayed: 5, medals: { winner: { at: 300, step: 1, steps: { 1: 300 } } } };
  const b = { gamesPlayed: 9, medals: { winner: { at: 100, step: 1, steps: { 1: 100 } }, collector: { at: 200, step: 2, steps: { 1: 150, 2: 200 } } } };
  const m = FF.Medals.mergeStats(a, b);
  assertEqual(m.gamesPlayed, 9);
  assertEqual([m.medals.winner.at, m.medals.collector.step, m.medals.collector.steps[1]].join(), '100,2,150');
  assert(FF.Medals.sameStats(m, FF.Medals.mergeStats(b, a)), 'same either way round');
});

test('medals: a reset on one device is not undone by the other device', function () {
  const FF = fresh();
  const old = { gamesPlayed: 40, medals: { collector: { at: 1, step: 1, steps: { 1: 1 } } } };
  const reset = { gamesPlayed: 0, resetAt: 5000, medals: {} };
  assert(FF.Medals.sameStats(FF.Medals.mergeStats(old, reset), reset), 'reset wins from the server');
  assert(FF.Medals.sameStats(FF.Medals.mergeStats(reset, old), reset), 'reset wins from this device');
});

/* ---------- Task 5: games report facts on my row ---------- */
test('scoring: a wrong answer ends the streak', function () {
  const FF = fresh();
  FF.Scoring.init([{ id: 'me', name: 'Me' }]);
  [true, true, false, true].forEach(function (ok) { FF.Scoring.add('me', ok ? 2 : 0, ok ? { correct: true } : { wrong: true }); });
  const row = FF.Scoring.results().results[0];
  assertEqual([row.bestStreak, row.correct, row.wrong].join(), '2,3,1');
});

test('medals: Fastest Finger is a right answer under 1 second (rows keep seconds), not in reaction games', function () {
  const FF = fresh();
  const f = FF.Medals.find('fastest').feat;
  assertEqual([f({ kind: 'quiz', me: { fastest: 0.8 } }), f({ kind: 'quiz', me: { fastest: 1.2 } }), f({ kind: 'reaction', me: { fastest: 0.3 } })].join(), 'true,false,false');
});

test('medals: Perfect Round games are the answer games that log wrong answers', function () {
  const FF = fresh();
  assertEqual(FF.Medals.PERFECT_GAMES.slice().sort().join(), ['bibleBooks', 'bibleQuiz', 'bibleVerseRush', 'bibleWhoAmI', 'familyQuiz', 'geoSpin', 'guessIt', 'guessWho', 'logoRush', 'numberChallenge', 'sayWhat', 'whatsMissing'].join());
});

test('medals: Word Master reads my own words', function () {
  const FF = fresh();
  const f = FF.Medals.find('wordMaster').feat;
  assertEqual([f({ me: { words: 15 } }), f({ me: { words: 14 } })].join(), 'true,false');
});

/* ---------- Task 6: medals earned outside a game ---------- */
test('medals: sending a challenge earns Challenger', function () {
  const FF = fresh();
  assertEqual(ids(FF.Medals.note('challengeSent')), 'challenger');
  assertEqual(FF.Medals.note('challengeSent').length, 0);
});

test('medals: a leaderboard place earns Top Ten, then 1st earns Number One', function () {
  const FF = fresh();
  assertEqual(ids(FF.Medals.note('boardPlace', { rank: 7 })), 'topTen');
  assertEqual(ids(FF.Medals.note('boardPlace', { rank: 1 })), 'numberOne');
  FF.Medals.note('boardPlace', { rank: 40 });
  assertEqual(FF.Stats.get().bestBoardRank, 1, 'keeps the best place');
});

test('medals: a Celebration game on this phone earns Party Time once the app opens', function () {
  const FF = fresh();
  FF.Storage.set('medalInbox', [{ type: 'celebrationGame', at: 1000 }]);
  assertEqual(ids(FF.Medals.drainInbox()), 'partyTime');
  assertEqual(FF.Storage.get('medalInbox', []).length, 0);
  assertEqual(FF.Stats.get().celebrationGames, 1);
});

test('medals: Live match rooms are remembered on this phone', function () {
  const FF = fresh();
  FF.Medals.markLiveRoom('ABCD');
  assertEqual([FF.Medals.isLiveRoom('ABCD'), FF.Medals.isLiveRoom('WXYZ'), FF.Medals.isLiveRoom(null)].join(), 'true,false,false');
});

test('medals: Celebration phones leave one note per finished run', function () {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/celebrate/common.js']);
  FF.Celebrate.medalPlayed('run1');
  FF.Celebrate.medalPlayed('run1');
  FF.Celebrate.medalPlayed('run2');
  assertEqual(FF.Storage.get('medalInbox', []).length, 2);
});

function social() {
  const FF = loadFF(BASE.concat(['js/registry.js', 'js/social.js']));
  FF.Storage.set('stats', FF.Stats.defaultStats());
  FF.Cloud = { available: function () { return false; } };
  return FF;
}

test('medals: making a challenge from a game run counts as sending it', function () {
  const FF = social();
  FF.Challenge.fromRun({ def: { id: 'quickTap' }, config: { challengeSeed: 'abc12345' } }, { results: [{ id: 'me', points: 6 }] });
  assert(FF.Medals.earned().challenger, 'Challenger');
});

test('medals: playing and beating a friend challenge', function () {
  const FF = social();
  FF.Challenge._incoming.c1 = { id: 'c1', v: 2, game: 'quickTap', seed: 's', from: { name: 'Tanaka', score: 5 } };
  FF.Challenge.finishRun({ config: { challenge: { id: 'c1' } } }, 7, {});
  const e = FF.Medals.earned();
  assert(e.goldenTicket && e.challengeBeaten, JSON.stringify(Object.keys(e)));
});

test('medals: playing a challenge without beating it is only Golden Ticket', function () {
  const FF = social();
  FF.Challenge._incoming.c2 = { id: 'c2', v: 2, game: 'quickTap', seed: 's', from: { name: 'Tanaka', score: 9 } };
  FF.Challenge.finishRun({ config: { challenge: { id: 'c2' } } }, 3, {});
  const e = FF.Medals.earned();
  assert(e.goldenTicket && !e.challengeBeaten, JSON.stringify(Object.keys(e)));
});

/* ---------- Final review fixes ---------- */
test('review: the first sync after migrating keeps the back-filled history', function () {
  const FF = old(); const s = FF.Stats.get();
  s.gamesPlayed = 40; s.daily = { '2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1, '2026-12-04': 1 }; FF.Stats.save(s);
  const server = JSON.parse(JSON.stringify(FF.Stats.get()));   // this device's last push, before the update
  FF.Storage.set('dailyLog', { '2026-12-01': {}, '2026-12-02': {} });
  FF.Medals.migrate();
  const merged = FF.Medals.mergeStats(FF.Stats.get(), server);
  assertEqual([merged.bestDayRun, Object.keys(merged.dailyDone || {}).length, !!merged.medalsV1].join(), '4,2,true');
});

test('review: medal counters from both devices are kept', function () {
  const FF = fresh();
  const a = { gamesPlayed: 9, roomGames: 2, liveWins: 1, bestBoardRank: 4, dailyDone: { d1: 1 }, byGame: { quizMix: 3 }, lastDay: '2026-12-10', dayRunNow: 2, bestDayRun: 6 };
  const b = { gamesPlayed: 12, roomGames: 1, liveWins: 0, bestBoardRank: 9, dailyDone: { d2: 1 }, byGame: { quizMix: 1, guessIt: 2 }, lastDay: '2026-12-12', dayRunNow: 4, bestDayRun: 4 };
  const m = FF.Medals.mergeStats(a, b);
  assertEqual([m.gamesPlayed, m.roomGames, m.liveWins, m.bestBoardRank, Object.keys(m.dailyDone).sort().join('+'), m.byGame.quizMix, m.byGame.guessIt, m.lastDay, m.dayRunNow, m.bestDayRun].join(),
    '12,2,1,4,d1+d2,3,2,2026-12-12,4,6');
});

test('review: a new phone converts old medals from the server copy, quietly', function () {
  const FF = fresh();
  FF.Medals.migrate();                                    // runs on this phone's empty stats at sign-in
  const server = Object.assign(FF.Stats.defaultStats(), { gamesPlayed: 60, myWins: 3, achievements: ['perfect', 'champion'] });
  FF.Stats.save(FF.Medals.mergeStats(FF.Stats.get(), server));
  FF.Stats.recordGamePlayed('guessIt', 'Guess It!', 'visual');
  const got = FF.Medals.recordGame({ gameId: 'guessIt', kind: 'visual', at: new Date(2026, 11, 17, 15).getTime(), results: [{ id: 'me', points: 1 }], meId: 'me' });
  const e = FF.Medals.earned();
  assert(e.perfect && e.champion && e.collector && e.collector.step === 2, JSON.stringify(Object.keys(e)));
  assertEqual(ids(got).indexOf('collector'), -1, 'old progress is not shown as new');
  assertEqual(ids(got).indexOf('perfect'), -1);
});

test('review: the same stats in another key order are the same', function () {
  const FF = fresh();
  assert(FF.Medals.sameStats({ a: 1, medals: { winner: { at: 1, step: 1 }, collector: { at: 2 } } },
    { medals: { collector: { at: 2 }, winner: { step: 1, at: 1 } }, a: 1 }), 'key order does not matter');
  assert(!FF.Medals.sameStats({ a: 1 }, { a: 2 }), 'values do');
});
