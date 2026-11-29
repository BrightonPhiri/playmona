'use strict';
/* Quick Tap (js/games/reactionGames.js): what its end screen carries. */
const fs = require('fs');
const path = require('path');
const { loadFF, test, assert, assertEqual } = require('./harness');

const GAME = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/registry.js', 'js/games/reactionGames.js'];
const entry = (id, name, points, times) => ({ id: id, name: name, points: points, times: times });

test('quickTap: endSummary carries what the old results screen showed', () => {
  const QT = loadFF(GAME).QuickTap;
  const solo = QT.endSummary([entry('me', 'Ben', 30, [150, 240, null, 300, 200])]);
  assertEqual(solo.kicker, 'Your reflexes');
  assertEqual(solo.headline, 'Lightning');
  assertEqual(solo.stats.map((x) => x.label + '=' + x.value), ['Best=150 ms', 'Average=223 ms', 'Taps=4/5']);
  assertEqual(solo.rounds.map((r) => r.label), ['Round 1', 'Round 2', 'Round 3', 'Round 4', 'Round 5']);
  assertEqual(solo.rounds.map((r) => r.mark), ['right', 'right', 'wrong', 'right', 'right']);
  assertEqual(solo.rounds[0].note, '150 ms · Lightning');
  assertEqual(solo.rounds[2].note, 'No time');
  assert(!solo.lines && !solo.panel, 'one player: no per-player lines');
  assertEqual(QT.endSummary([entry('me', 'Ben', 0, [null, null])]).headline, 'Try again');
  const two = QT.endSummary([entry('a', 'Amy', 12, [300, 340]), entry('b', 'Ben', 30, [200, 250])]);
  assertEqual(two.headline, 'Ben wins!');
  assertEqual(two.stats.map((x) => x.label + '=' + x.value), ['Fastest=200 ms']);
  assertEqual(two.lines, { b: 'best 200 ms · average 225 ms', a: 'best 300 ms · average 320 ms' });
  assert(!two.rounds, 'a table of players has no one list of rounds');
});

test('quickTap: no results screen of its own is left behind', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'js/games/reactionGames.js'), 'utf8');
  assert(src.indexOf('function finalScreen') === -1 && src.indexOf('qt-podium') === -1 && src.indexOf('qt-step') === -1, 'old results code is gone');
  assert(!/def\.setup|setup:\s*true/.test(src), 'Quick Tap stays without a setup screen');
});

test('quickTap: the online end gives every player a line, not only this phone', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'js/games/reactionGames.js'), 'utf8');
  assert(src.indexOf('summary: entries.length ? endSummary(entries)') !== -1, "the room end passes every racer's entry");
  assert(src.indexOf('endSummary([mine])') === -1, 'not just this phone');
});
