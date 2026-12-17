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

/* ---- On-board celebrations: the rush banner, the +points pop and the 10 seconds warning ---- */

function txt(el) { return el.textContent ? String(el.textContent) : (el.children || []).map((c) => (typeof c === 'string' ? c : txt(c))).join(''); }
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
function hasCls(el, c) { return !!(el && typeof el.className === 'string' && el.className.split(' ').indexOf(c) !== -1); }
function all(node, c, out) {
  out = out || [];
  if (!node) return out;
  if (hasCls(node, c)) out.push(node);
  (node.children || []).forEach((n) => all(n, c, out));
  return out;
}

function playBoard(animations, seconds) {
  const FF = loadFF(GAME);
  const sb = FF.__sandbox;
  const WORDS = ['plane', 'plant', 'planets', 'slate', 'tale', 'pale'];
  const words = {};
  WORDS.forEach((w) => { words[w] = true; });
  FF.Words = {
    ready: function () { return true; },
    rack: function () { return { letters: 'planets'.split(''), key: 'planets', words: WORDS.slice() }; },
    isWord: function (w) { return !!words[w]; },
    tier: function () { return 1; }
  };
  FF.Players = FF.Players || { avatarEl: function () { return sb.document.createElement('span'); } };
  FF.Nav = FF.Nav || {};
  FF.Nav.focusFirst = function () {};
  const root = sb.document.createElement('div');
  sb.document.body.appendChild(root);
  let tick = null;
  const api = {
    def: FF.Games.get('letterRush'),
    config: { players: [{ id: 'me', name: 'Me' }], scorers: [{ id: 'me', name: 'Me' }], mode: 'solo', difficulty: 'normal', length: 'normal', timer: seconds || 0, animations: animations },
    shell: {
      root: root, el: sb.document.createElement('div'),
      hideTimer: function () {}, setTitle: function () {}, setTimer: function () {}, setOnTick: function (fn) { tick = fn; },
      getTimer: function () { return { getRemaining: function () { return 0; } }; },
      updateScores: function () {}
    },
    scoring: { add: function () {}, results: function () { return { results: [], winnerId: 'me' }; } },
    audio: { play: function () {} },
    end: function () {}
  };
  api.def.start(api);
  const tiles = all(root, 'lr-tile');
  const enter = all(root, 'lr-ctrl--enter')[0];
  function spell(w) {
    const used = {};
    w.split('').forEach((ch) => {
      const up = ch.toUpperCase();
      let k = tiles.findIndex((t, i) => !used[i] && (t.textContent === up || (t.children && t.children[0] === up)));
      if (k === -1) k = tiles.findIndex((t, i) => !used[i] && t.getAttribute('aria-label') === up);
      used[k] = true;
      tiles[k].dispatch('click');
    });
    enter.dispatch('click');
  }
  return { root, spell, tick: (rem) => tick && tick(rem), api };
}

test('letterRush: a found word rises as +points, the rush word gets a banner', async () => {
  const g = playBoard(true);
  const fx = all(g.root, 'lr-fx')[0];
  assert(fx, 'a layer for celebrations');
  assertEqual(fx.getAttribute('aria-hidden'), 'true');
  g.spell('plane');
  const pops = all(g.root, 'lr-pop');
  assertEqual(pops.length, 1);
  assertEqual(txt(pops[0]), '+5');
  assert(hasCls(pops[0].parentNode, 'lr-stat'), 'it floats off the Points counter');
  assertEqual(all(fx, 'lr-banner').length, 0, 'no banner for an ordinary word');
  await wait(600);
  g.spell('planets');
  const banners = all(fx, 'lr-banner');
  assertEqual(banners.length, 1);
  assertEqual(txt(all(banners[0], 'lr-banner__word')[0]), 'PLANETS');
  assertEqual(txt(all(banners[0], 'lr-banner__pts')[0]), '+14');
  assertEqual(all(g.root, 'lr-pop').length, 1, 'the rush word gets the banner, not a pop as well');
});

test('letterRush: with animations off there is no pop, the banner still says it without motion', async () => {
  const g = playBoard(false);
  g.spell('plane');
  await wait(600);
  g.spell('planets');
  assertEqual(all(g.root, 'lr-pop').length, 0);
  const b = all(g.root, 'lr-banner');
  assertEqual(b.length, 1);
  assert(hasCls(b[0], 'is-still'), 'still version');
});

test('letterRush: ten seconds left is said once on the board, only on a timed turn', () => {
  const g = playBoard(true, 60);
  g.tick(30);
  assertEqual(all(g.root, 'lr-warn').length, 0);
  g.tick(10);
  g.tick(9);
  g.tick(8);
  assertEqual(all(g.root, 'lr-warn').length, 1, 'shown once');
  const untimed = playBoard(true, 0);
  untimed.tick(10);
  assertEqual(all(untimed.root, 'lr-warn').length, 0);
});

test('letterRush: celebrations never take a tap', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'css/games.css'), 'utf8');
  assert(/\.lr-fx \{[^}]*pointer-events: none/.test(css), 'the layer lets taps through');
  assert(/prefers-reduced-motion[^@]*\.lr-pop \{ display: none; \}/.test(css), 'reduced motion drops the pop');
});

function findText(node, text) {
  if (!node) return null;
  if (typeof node !== 'string' && node.tagName === 'BUTTON' && txt(node).indexOf(text) !== -1) return node;
  const kids = node.children || [];
  for (let i = 0; i < kids.length; i++) { const f = typeof kids[i] === 'string' ? null : findText(kids[i], text); if (f) return f; }
  return null;
}

test('letterRush: each player row carries the words found (Word Master medal)', async () => {
  const g = playBoard(false, 60);
  let ended = null;
  g.api.scoring.results = function () { return { results: [{ id: 'me', name: 'Me', points: 10 }], winnerId: 'me' }; };
  g.api.end = function (r) { ended = r; };
  g.spell('plane');
  await wait(50);
  g.spell('slate');
  await wait(50);
  all(g.root, 'lr-done')[0].dispatch('click');
  await wait(50);
  const btn = findText(g.root, 'See results');
  assert(btn, 'a See results button after time is up');
  btn.dispatch('click');
  assert(ended, 'the game ended');
  assertEqual(ended.results[0].words, 2);
});
