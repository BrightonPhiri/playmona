'use strict';
/* Letter Rush (js/games/letterRush.js): what its end screen carries. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const GAME = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/registry.js', 'js/games/letterRush.js'];

/* A finished turn in the shape the game keeps: the words found, the score and the rack that was dealt. */
function turn(words, score, rushFound) {
  const letters = 'planets'.split('');
  const all = ['plane', 'plant', 'planets', 'slate'];
  const target = {};
  all.forEach((w) => { target[w] = true; });
  return { words: words, score: score, rack: { letters: letters, words: all, target: target, total: 40, key: 'planets' } };
}

test('letterRush: endSummary carries what the old results screen showed', () => {
  const FF = loadFF(GAME);
  const solo = [{ id: 'me', name: 'Ben' }];
  const s = FF.LetterRush.endSummary(solo, { me: turn(['plane', 'planets'], 21) });
  assertEqual(s.headline, 'Amazing');
  assertEqual(s.stats.map((x) => x.label + '=' + x.value), ['Words=2/4', 'Best word=PLANETS', 'Rush word=Found']);
  assert(s.stats.length <= 6 && !s.ring);
  assert(!s.lines && !s.rounds && !s.panel, 'one player: no per-player lines, nothing listed again');
  const missed = FF.LetterRush.endSummary(solo, { me: turn(['plane'], 5) });
  assertEqual(missed.headline, 'Good start');
  assertEqual(missed.stats[2].value, 'Missed');
  const none = FF.LetterRush.endSummary(solo, { me: turn([], 0) });
  assertEqual([none.headline, none.stats[1].value], ['Warming up', '—']);
  const two = [{ id: 'a', name: 'Amy' }, { id: 'b', name: 'Ben' }];
  const m = FF.LetterRush.endSummary(two, { a: turn(['plane', 'plant', 'slate'], 12), b: turn(['plane'], 5) });
  assert(!m.headline, 'several players: the platform names the winner, not a standings label');
  assertEqual(m.stats.map((x) => x.label + '=' + x.value), ['Most words=3', 'Best word=PLANE']);
  assertEqual(m.lines, { a: '3 words · best: PLANE', b: '1 word · best: PLANE' });
  assert(!m.places, 'the room ranks the rows, never the summary');
  // In a room the podium may be topped by someone else, so this phone's rank is a note.
  const room = FF.LetterRush.endSummary(solo, { me: turn(['plane', 'planets'], 21) }, true);
  assert(!room.headline, 'a room headline names the winner, not this phone');
  assertEqual(room.note, 'Amazing');
  assertEqual(room.stats.map((x) => x.label + '=' + x.value), ['Words=2/4', 'Best word=PLANETS', 'Rush word=Found']);
});

test('letterRush: no results screen of its own is left behind', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'js/games/letterRush.js'), 'utf8');
  assert(src.indexOf('lr-end') === -1 && src.indexOf('function standings') === -1 && src.indexOf('function finishGame') === -1, 'old results code is gone');
});
