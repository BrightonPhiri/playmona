'use strict';
/* FF.Automation (js/core.js): the Content Studio hook. It must do nothing for players
   and must never change how a game plays. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const GAME = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/registry.js', 'js/games/letterRush.js'];

test('automation: off by default, every call is a no-op', () => {
  const FF = loadFF(['js/core.js']);
  assertEqual(FF.Automation.enabled(), false);
  FF.Automation.emit('x', { a: 1 });
  FF.Automation.provide('g', function () { return { a: 1 }; });
  assertEqual(FF.Automation.state(), null);
  assertEqual(FF.Automation.seed(), null);
});

test('automation: records events, streams them and exposes state when the studio is on', () => {
  const FF = loadFF(['js/core.js']);
  const streamed = [];
  const sb = FF.__sandbox;
  sb.__pmStudio = { events: [], seed: 'abc123' };
  sb.__pmEmit = function (s) { streamed.push(JSON.parse(s)); };
  FF.Automation.emit('lr.accept', { word: 'plane' });
  assertEqual(sb.__pmStudio.events.length, 1);
  assertEqual(sb.__pmStudio.events[0].type, 'lr.accept');
  assertEqual(sb.__pmStudio.events[0].data, { word: 'plane' });
  assert(typeof sb.__pmStudio.events[0].t === 'number' && sb.__pmStudio.events[0].t > 1e12, 'epoch-ms timestamp');
  assertEqual(streamed.map((e) => e.type), ['lr.accept']);
  FF.Automation.provide('letterRush', function () { return { score: 5 }; });
  assertEqual(FF.Automation.state(), { score: 5, game: 'letterRush' });
  FF.Automation.provide('letterRush', null);
  assertEqual(FF.Automation.state(), null);
  assertEqual(FF.Automation.seed(), 'abc123');
});

test('automation: a throwing stream or state never reaches the game', () => {
  const FF = loadFF(['js/core.js']);
  const sb = FF.__sandbox;
  sb.__pmStudio = { events: [] };
  sb.__pmEmit = function () { throw new Error('boom'); };
  FF.Automation.emit('x');
  FF.Automation.provide('g', function () { throw new Error('bad'); });
  assertEqual(FF.Automation.state(), null);
});

test('automation: the studio seed is used for a challengeable run', () => {
  const FF = loadFF(GAME);
  const sb = FF.__sandbox;
  FF.Leaderboards = { challengeable: function () { return true; } };
  const def = { id: 'letterRush' };
  const off = {};
  FF.GameFlow._seedFor(def, off);
  assert(off.challengeSeed && off.challengeSeed !== 'studio42', 'normal runs get a fresh seed');
  sb.__pmStudio = { events: [], seed: 'studio42' };
  const on = {};
  const seed = FF.GameFlow._seedFor(def, on);
  assertEqual(on.challengeSeed, 'studio42');
  assertEqual(seed, 'ch|studio42|letterRush|init');
});

/* ---- Letter Rush played through the stub DOM, with the studio off and on ---- */

const RACK = { letters: 'planets'.split(''), key: 'planets', words: ['plane', 'plant', 'planets', 'slate', 'tale', 'pale'] };

function find(node, pred) {
  if (!node) return null;
  if (pred(node)) return node;
  for (const c of node.children || []) { const hit = find(c, pred); if (hit) return hit; }
  return null;
}
function hasClass(el, c) { return el && el.classList && el.classList.contains(c) || (el && typeof el.className === 'string' && el.className.split(' ').indexOf(c) !== -1); }

function playLetterRush(studioOn) {
  const FF = loadFF(GAME);
  const sb = FF.__sandbox;
  if (studioOn) sb.__pmStudio = { events: [] };
  const words = {};
  RACK.words.forEach((w) => { words[w] = true; });
  FF.Words = {
    ready: function () { return true; },
    rack: function () { return { letters: RACK.letters.slice(), key: RACK.key, words: RACK.words.slice() }; },
    isWord: function (w) { return !!words[w] || w === 'pets'; },
    tier: function () { return 1; }
  };
  FF.Players = FF.Players || { avatarEl: function () { return sb.document.createElement('span'); } };
  FF.Nav = FF.Nav || {};
  FF.Nav.focusFirst = function () {};
  const def = FF.Games.get('letterRush');
  const root = sb.document.createElement('div');
  sb.document.body.appendChild(root);
  const added = [];
  let ended = null;
  const api = {
    def: def,
    config: { players: [{ id: 'me', name: 'Me' }], scorers: [{ id: 'me', name: 'Me' }], mode: 'solo', difficulty: 'normal', length: 'normal', timer: 0, animations: false },
    shell: {
      root: root, el: sb.document.createElement('div'),
      hideTimer: function () {}, setTitle: function () {}, setTimer: function () {}, setOnTick: function () {},
      getTimer: function () { return { getRemaining: function () { return 0; } }; },
      updateScores: function () {}
    },
    scoring: { add: function (id, pts) { added.push(pts); }, results: function () { return { results: [], winnerId: 'me' }; } },
    audio: { play: function () {} },
    end: function (r) { ended = r; }
  };
  def.start(api);
  const tiles = [];
  (function walk(n) { if (!n) return; if (hasClass(n, 'lr-tile')) tiles.push(n); (n.children || []).forEach(walk); })(root);
  const enter = find(root, (n) => hasClass(n, 'lr-ctrl--enter'));
  function spell(w) {
    const used = {};
    w.split('').forEach((ch) => {
      const i = tiles.findIndex((t, k) => !used[k] && t.textContent === ch.toUpperCase() || (!used[k] && t.children && t.children[0] === ch.toUpperCase()));
      const k = i === -1 ? tiles.findIndex((t, k2) => !used[k2] && t.getAttribute('aria-label') === ch.toUpperCase()) : i;
      used[k] = true;
      tiles[k].dispatch('click');
    });
    enter.dispatch('click');
  }
  return { FF, sb, tiles, enter, spell, added, getEnded: () => ended };
}

test('automation: Letter Rush plays the same with the studio off and on, and reports each moment', async () => {
  const runs = [false, true].map(playLetterRush);
  for (const r of runs) {
    assertEqual(r.tiles.length, 7, 'seven tiles');
    assert(r.enter, 'enter button');
  }
  // plane (good), pl (too short), xyz-free nonsense "tsp" (not a word), planets (rush)
  const sequence = ['plane', 'pl', 'tsp', 'planets'];
  for (const w of sequence) {
    for (const r of runs) r.spell(w);
    await new Promise((res) => setTimeout(res, 600));   // let the result flash clear
  }
  assertEqual(runs[0].added, [5, 14]);
  assertEqual(runs[1].added, runs[0].added, 'same points with the studio on');
  const ev = runs[1].sb.__pmStudio.events;
  const types = ev.map((e) => e.type);
  assert(types.indexOf('lr.turnStart') === 0, 'turn start first: ' + types.slice(0, 3).join(','));
  assertEqual(ev[0].data.letters, 'planets');
  assertEqual(ev[0].data.rush, ['planets']);
  const accepts = ev.filter((e) => e.type === 'lr.accept').map((e) => [e.data.word, e.data.points, e.data.rush]);
  assertEqual(accepts, [['plane', 5, false], ['planets', 14, true]]);
  const rejects = ev.filter((e) => e.type === 'lr.reject').map((e) => [e.data.word, e.data.reason]);
  assertEqual(rejects, [['pl', 'short'], ['tsp', 'notWord']]);
  assertEqual(types.filter((t) => t === 'lr.pick').length, 5 + 2 + 3 + 7);
  const st = runs[1].FF.Automation.state();
  assertEqual([st.game, st.phase, st.letters, st.score, st.found], ['letterRush', 'play', 'planets', 19, ['plane', 'planets']]);
  assertEqual(runs[0].FF.Automation.state(), null, 'nothing exposed without the studio');
});
