'use strict';
/* Past daily challenges (js/social.js FF.Daily): the last 5 days can be played again, as often as
   you like, never on a board; the end screen says where the score would have placed. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const FILES = ['js/core.js', 'js/storage.js', 'js/scoring.js', 'js/data/avatars.js', 'js/avatars.js', 'js/players.js',
  'js/registry.js', 'js/auth.js', 'js/cloud.js', 'js/gameConfig.js', 'js/leaderboards.js', 'js/social.js'];

function boot() {
  const FF = loadFF(FILES);
  FF.__sandbox.crypto = require('crypto').webcrypto;
  FF.__sandbox.TextEncoder = TextEncoder;
  FF.Storage.init();
  FF.Storage.set('devAuth', true);
  return FF;
}
async function signedIn(FF, name) {
  await FF.Auth.init();
  await FF.Auth.signUp({ email: name + '@example.com', username: name, password: 'password1', displayName: name, avatar: 'nia' });
  return FF;
}
function daysAgo(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); }

test('daily past: today and the 5 days before it, with plain date labels', function () {
  const FF = boot();
  const days = FF.Daily.days();
  assertEqual(days.length, 6);
  assertEqual(days[0], FF.Daily.key());
  assertEqual(days[5], daysAgo(5));
  assertEqual(FF.Daily.dayLabel('2026-12-10'), '10 Dec 2026');
});

test('daily past: a day caught up on later never builds the streak', function () {
  const FF = boot();
  FF.Daily._save(daysAgo(1), { done: true, game: 'quickTap', score: 10 });
  FF.Daily._save(daysAgo(2), { late: true, game: 'quickTap', best: 50, tries: 1 });
  FF.Daily._save(daysAgo(3), { done: true, game: 'quickTap', score: 10 });
  assertEqual(FF.Daily.streak(), 1, 'the late day breaks the run');
});

test('daily past: replays keep the best score, and the game launches with that day\'s seed', async function () {
  const FF = await signedIn(boot(), 'pat');
  FF.Games.register({ id: 'quickTap', name: 'Quick Tap', category: 'reaction', players: [1, 8], modes: ['solo'] });
  const launched = [];
  FF.GameFlow.launch = function (id, o) { launched.push([id, o]); };
  const day = daysAgo(2);
  FF.Daily.startPast(day, 'quickTap');
  assertEqual(launched[0], ['quickTap', { daily: day, dailyPast: true, skipIntro: true }]);
  let r = await FF.Daily.finishPast(day, 'quickTap', 80);
  assertEqual([r.score, r.best], [80, 80]);
  FF.Daily.startPast(day, 'quickTap');
  r = await FF.Daily.finishPast(day, 'quickTap', 30);
  assertEqual([r.score, r.best], [30, 80], 'a lower replay keeps the best');
  r = await FF.Daily.finishPast(day, 'quickTap', 999);
  assertEqual(r.best, 80, 'a second finish of the same run (leaving after the end) counts once');
  assertEqual(FF.Daily.pastEntry(day), { played: true, best: 80, live: false, tries: 2 });
  assertEqual(FF.Daily.today(), null, 'today is untouched');
});

test('daily past: the would-be place counts higher scores, skips my own row, and never writes', async function () {
  const FF = await signedIn(boot(), 'sam');
  const uid = FF.Auth.user().uid;
  const day = daysAgo(1);
  assertEqual(await FF.Daily.wouldBeRank(day, 50), 1, 'an empty board: first');
  await FF.Cloud.set('daily/' + day + '/a', { name: 'A', score: 90, t: 1, game: 'quickTap', v: 2 });
  await FF.Cloud.set('daily/' + day + '/b', { name: 'B', score: 50, t: 1, game: 'quickTap', v: 2 });
  await FF.Cloud.set('daily/' + day + '/c', { name: 'C', score: 70, t: 1, game: 'quickTap', v: 2 });
  await FF.Cloud.set('daily/' + day + '/' + uid, { name: 'Sam', score: 99, t: 1, game: 'quickTap', v: 2 });
  assertEqual(await FF.Daily.wouldBeRank(day, 50), 3, 'two above, a tie is not above, my own row left out');
  FF.Daily._save(day, { late: true, game: 'quickTap', tries: 1, t0: Date.now() });
  const r = await FF.Daily.finishPast(day, 'quickTap', 75);
  assertEqual(r.rank, 2);
  assertEqual((await FF.Cloud.get('daily/' + day + '/' + uid)).score, 99, 'the board row is not touched');
  assertEqual(FF.Daily.pastLine(75, 2), 'Your score is 75. You would have been number 2 on the leaderboard.');
  assertEqual(FF.Daily.pastLine(75, null), 'Your score is 75.');
});

test('daily past: dailyPast only rides along with a daily date', function () {
  const FF = boot();
  FF.Games.register({ id: 'quickTap', name: 'Quick Tap', category: 'reaction', players: [1, 8], modes: ['solo'] });
  const def = FF.Games.get('quickTap');
  const a = FF.GameFlow.buildConfig(def, { daily: '2026-12-10', dailyPast: true });
  assertEqual([a.daily, a.dailyPast, a.sharedDeal], ['2026-12-10', true, true]);
  assertEqual(FF.GameFlow.buildConfig(def, { dailyPast: true }).dailyPast, false);
});
