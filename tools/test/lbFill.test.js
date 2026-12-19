'use strict';
/* Placeholder scores (js/lbFill.js): 20 to 100 made-up players a board, always under 70% of a
   game's best run, the same on every device, making way for real players, and off with one switch. */
const fs = require('fs');
const path = require('path');
const { loadFF, test, assert, assertEqual, ROOT } = require('./harness');

const FILES = ['js/core.js', 'js/storage.js', 'js/scoring.js', 'js/data/avatars.js', 'js/avatars.js', 'js/players.js',
  'js/registry.js', 'js/auth.js', 'js/cloud.js', 'js/gameConfig.js', 'js/lbFill.js', 'js/leaderboards.js', 'js/social.js'];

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
function serverGames() {
  const php = fs.readFileSync(path.join(ROOT, 'api/lib/Leaderboards.php'), 'utf8');
  return php.match(/public const GAMES = \[([\s\S]*?)\];/)[1].match(/'([A-Za-z]+)'/g).map(function (s) { return s.replace(/'/g, ''); });
}

test('placeholders: every leaderboard game has a best-run estimate', function () {
  const FF = boot();
  serverGames().forEach(function (id) { assert(FF.LbFill.BEST[id] > 0, 'BEST.' + id + ' in js/lbFill.js'); });
});

test('placeholders: 20 to 100 a board, every score above 0 and under 70% of the best run', function () {
  const Fill = boot().LbFill;
  serverGames().forEach(function (id) {
    const cap = Fill.best(id) * 0.7;
    [['all', ''], ['month', '2026-12'], ['week', '2026-W51'], ['daily', '2026-12-19']].forEach(function (pk) {
      const rows = Fill.game(id, pk[0], pk[1], 0);
      assert(rows.length >= 20 && rows.length <= 100, id + ' ' + pk[0] + ' size ' + rows.length);
      rows.forEach(function (r) {
        assert(r.score >= 1 && r.score < cap, id + ' ' + pk[0] + ' score ' + r.score + ' under ' + cap);
        assert(r.placeholder === true && /^ph:\d+$/.test(r.key), 'marked as a placeholder');
        assert(typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 24, 'a name');
      });
    });
  });
});

test('placeholders: the same board looks the same on every device', function () {
  const a = boot().LbFill.game('guessIt', 'week', '2026-W51', 3);
  const b = boot().LbFill.game('guessIt', 'week', '2026-W51', 3);
  assertEqual(JSON.stringify(a), JSON.stringify(b));
  const c = boot().LbFill.game('guessIt', 'week', '2026-W52', 3);
  assert(JSON.stringify(a) !== JSON.stringify(c), 'a new week has new scores');
});

test('placeholders: a week or month is a part of the all-time crowd, never above their all-time best', function () {
  const Fill = boot().LbFill;
  const all = {};
  Fill.game('bibleQuiz', 'all', '', 0).forEach(function (r) { all[r.key] = r.score; });
  ['week', 'month'].forEach(function (p) {
    const rows = Fill.game('bibleQuiz', p, p === 'week' ? '2026-W51' : '2026-12', 0);
    assert(rows.length <= Object.keys(all).length, p + ' crowd is smaller');
    rows.forEach(function (r) { assert(all[r.key] != null && r.score <= all[r.key], p + ': ' + r.key + ' ' + r.score + ' <= ' + all[r.key]); });
  });
});

test('placeholders: each real player pushes one out, until none are left', function () {
  const Fill = boot().LbFill;
  const full = Fill.game('quickTap', 'all', '', 0).length;
  assertEqual(Fill.game('quickTap', 'all', '', 5).length, full - 5);
  assertEqual(Fill.game('quickTap', 'all', '', full).length, 0);
  assertEqual(Fill.game('quickTap', 'all', '', full + 40).length, 0);
  // The ones that stay keep their names and scores.
  const before = {};
  Fill.game('quickTap', 'all', '', 0).forEach(function (r) { before[r.key] = r.name + r.score; });
  Fill.game('quickTap', 'all', '', 7).forEach(function (r) { assertEqual(before[r.key], r.name + r.score); });
});

test('placeholders: one made-up person has one name and picture on every board', function () {
  const Fill = boot().LbFill;
  const seen = {};
  ['guessIt', 'geoSpin', 'quickTap', 'bibleQuiz'].forEach(function (id) {
    Fill.game(id, 'all', '', 0).forEach(function (r) {
      const who = r.name + '|' + r.avatar;
      if (seen[r.key]) assertEqual(seen[r.key], who, r.key);
      seen[r.key] = who;
    });
  });
});

test('placeholders: the All games board has 20 to 100 made-up totals', function () {
  const Fill = boot().LbFill;
  const ids = serverGames();
  ['week', 'month', 'all'].forEach(function (p) {
    const rows = Fill.totals(ids, p, p === 'all' ? '' : 'k', 0);
    assert(rows.length >= 20 && rows.length <= 100, p + ' size ' + rows.length);
    for (let i = 1; i < rows.length; i++) assert(rows[i - 1].score >= rows[i].score, 'best first');
  });
});

test('placeholders: boards mix them in, a strong real score ranks first, and the admin switch removes them', async function () {
  const FF = await signedIn(boot(), 'alice');
  FF.Games.register({ id: 'guessIt', name: 'Guess It!', category: 'quiz', players: [1, 8], modes: ['solo'] });
  const LB = FF.Leaderboards;
  const uid = FF.Auth.user().uid;
  const places = await LB.submitGame('guessIt', 150);   // above 70% of 200
  assertEqual(places.map(function (p) { return p.rank; }), [1, 1, 1]);
  const rows = await LB.rows(LB.path('guessIt', 'all'), 50);
  const crowd = FF.LbFill.game('guessIt', 'all', '', 0).length;
  assertEqual(rows.length, Math.min(50, crowd), 'the crowd, one of them made way');
  assertEqual(rows[0].key, uid);
  assertEqual(rows.filter(function (r) { return r.placeholder; }).length, Math.min(50, crowd) - 1);

  const low = await signedIn(boot(), 'bob');
  low.Games.register({ id: 'guessIt', name: 'Guess It!', category: 'quiz', players: [1, 8], modes: ['solo'] });
  await low.Leaderboards.submitGame('guessIt', 2);
  assertEqual(await low.Leaderboards.rankIn(low.Leaderboards.path('guessIt', 'week'), low.Auth.user().uid, 200) > 1, true, 'a low score sits among them');

  FF.GameConfig._set({ games: {}, site: { leaderboard: { placeholders: false } } });
  assertEqual(FF.LbFill.enabled(), false);
  const off = await LB.rows(LB.path('guessIt', 'all'), 50);
  assertEqual(off.map(function (r) { return r.key; }), [uid], 'switched off: real players only');
});

test('placeholders: the daily board fills with the day\'s game, under its cap', async function () {
  const FF = await signedIn(boot(), 'alice');
  FF.Games.register({ id: 'letterRush', name: 'Letter Rush', category: 'words', players: [1, 8], modes: ['solo'] });
  const key = FF.Daily.key();
  await FF.Cloud.set('dailyMeta/' + key, { game: 'letterRush', by: 'server', t: 1 });
  const rows = await FF.Daily.board(key);
  assert(rows.length >= 20, 'filled: ' + rows.length);
  rows.forEach(function (r) { assert(r.score < FF.LbFill.best('letterRush') * 0.7, 'under the cap'); });
});
