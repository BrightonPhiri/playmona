'use strict';
/* Blink & Remember (js/games/blinkRemember.js): settings, the shared deal,
   the picker's choices, scoring, and its place in rooms and on
   leaderboards. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadFF, test, assert, assertEqual, ROOT } = require('./harness');

function load() {
  const FF = loadFF(['js/core.js', 'js/data/memoryDecks.js']);
  FF.__defs = [];
  FF.registerGame = function (def) { FF.__defs.push(def); };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/games/blinkRemember.js'), 'utf8'), FF.__sandbox, { filename: 'blinkRemember.js' });
  return FF;
}

function seeded(FF, seed, fn) {
  FF.Random.seed(seed);
  try { return fn(FF._rand); } finally { FF.Random.unseed(); }
}

function ids(list) { return list.map(function (c) { return c.id; }); }

test('blink & remember: settings keep to the offered values', function () {
  const B = load().BlinkRemember;
  assertEqual(JSON.stringify(B.sanitize({})), JSON.stringify(B.STANDARD));
  assertEqual(B.STANDARD.boxes, 6);
  assertEqual(B.STANDARD.seconds, 2, 'two seconds a box by default');
  const s = B.sanitize({ boxes: '12', seconds: 9, deck: 'mix' });
  assertEqual(s.boxes, 12, 'a string number is read');
  assertEqual(s.seconds, 2, 'more than 6 s falls back');
  assertEqual(s.deck, 'mix');
  assertEqual(B.sanitize({ seconds: 1 }).seconds, 1, 'one second is allowed');
  assertEqual(B.sanitize({ seconds: 6 }).seconds, 6, 'six seconds is allowed');
  assertEqual(B.sanitize({ boxes: 5 }).boxes, 6, 'only 3, 6, 9 or 12 boxes');
  assertEqual(B.sanitize({ difficulty: 'easy' }).boxes, 3);
  assertEqual(B.sanitize({ difficulty: 'hard' }).boxes, 9);
  assert(B.isStandard({}), 'defaults are standard');
  assert(!B.isStandard({ seconds: 4 }), 'a change is not standard');
});

test('blink & remember: every box picture is in the picker, with decoys', function () {
  const FF = load();
  const B = FF.BlinkRemember;
  B.BOXES.forEach(function (n) {
    B.DECKS.forEach(function (deck) {
      for (let k = 0; k < 20; k++) {
        const d = B.deal(B.sanitize({ boxes: n, deck: deck }), Math.random);
        assertEqual(d.boxes.length, n, n + ' boxes');
        assertEqual(d.choices.length, B.choicesFor(n), 'choices for ' + n);
        assertEqual(new Set(ids(d.boxes)).size, n, 'box pictures differ');
        assertEqual(new Set(ids(d.choices)).size, d.choices.length, 'choices differ');
        d.boxes.forEach(function (c) { assert(ids(d.choices).indexOf(c.id) !== -1, c.id + ' can be picked'); });
        assert(d.choices.every(function (c) { return c.name; }), 'every picture has a name');
      }
    });
  });
  assertEqual(B.choicesFor(3), 6);
  assertEqual(B.choicesFor(6), 12);
  assertEqual(B.choicesFor(9), 12);
  assertEqual(B.choicesFor(12), 16);
  const one = B.deal(B.sanitize({ boxes: 12, deck: 'surprise' }), Math.random);
  const deck = FF.MemoryDecks.filter(function (dk) { return dk.cards.some(function (c) { return c[0] === one.choices[0].id; }); })[0];
  assert(one.choices.every(function (c) { return deck.cards.some(function (r) { return r[0] === c.id; }); }), 'a surprise deck keeps to one deck');
});

test('blink & remember: the same seed deals the same boxes on every phone', function () {
  [{}, { boxes: 12, deck: 'mix' }, { boxes: 3, seconds: 1 }].forEach(function (s) {
    function deal(FF) {
      const B = FF.BlinkRemember;
      return JSON.stringify(seeded(FF, 'room|blinkRemember|1', function (r) {
        const d = B.deal(B.sanitize(s), r);
        return { boxes: ids(d.boxes), choices: ids(d.choices) };
      }));
    }
    assertEqual(deal(load()), deal(load()), JSON.stringify(s));
  });
  const FF = load();
  const a = seeded(FF, 'room|blinkRemember|1', function (r) { return ids(FF.BlinkRemember.deal(FF.BlinkRemember.STANDARD, r).boxes).join(); });
  const b = seeded(FF, 'room|blinkRemember|2', function (r) { return ids(FF.BlinkRemember.deal(FF.BlinkRemember.STANDARD, r).boxes).join(); });
  assert(a !== b, 'another round, other boxes');
});

test('blink & remember: more right scores more, and all right earns a bonus', function () {
  const B = load().BlinkRemember;
  assertEqual(B.points(0, 6, 1000, 1), 0, 'nothing right, nothing scored');
  assert(B.points(4, 6, 20000, 1) > B.points(3, 6, 20000, 1), 'more right');
  assert(B.points(6, 6, 20000, 1) - B.points(5, 6, 20000, 1) >= 10, 'all-right bonus');
  assert(B.points(6, 6, 2000, 1) > B.points(6, 6, 25000, 1), 'quicker answers');
  assertEqual(B.points(6, 6, 999999, 1), 40, '6 x 5 + 10 bonus, no speed bonus');
  const boxes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assertEqual(B.score(boxes, ['a', 'c', 'b']), 1);
  assertEqual(B.score(boxes, ['a', 'b', null]), 2, 'an empty box is wrong');
  assert(B.roomSeconds(B.sanitize({ boxes: 12, seconds: 6 })) > 12 * 6 + 12 * 4, 'a room round has time to watch and answer');
});

test('blink & remember: registers for solo, pass and play, rooms and leaderboards', function () {
  const FF = load();
  const def = FF.__defs.filter(function (d) { return d.id === 'blinkRemember'; })[0];
  assert(def, 'registered');
  assertEqual(def.name, 'Blink & Remember');
  assertEqual(def.category, 'memory');
  assert(def.modes.indexOf('solo') !== -1 && def.modes.indexOf('turn') !== -1, 'solo and pass and play');
  assert(def.room && def.room.fields && def.room.sanitize && def.room.summary, 'lobby settings');
  assertEqual(def.room.fields({}).map(function (f) { return f.key; }).join(','), 'boxes,seconds,deck');
  const read = function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); };
  assert(/'blinkRemember'/.test(read('js/net/roomUI.js')), 'listed in ONLINE_GAMES');
  assert(/'blinkRemember'/.test(read('api/lib/Crew.php')), 'the crew can play it');
  assert(/'blinkRemember'/.test(read('api/lib/Leaderboards.php')), 'on the leaderboards');
  assert(/"blinkRemember"/.test(read('js/icons.js')), 'has an icon');
  ['play.html', 'admin.html', 'tools/load-check.js', 'tools/test-seed.html'].forEach(function (f) {
    assert(read(f).indexOf('js/games/blinkRemember.js') !== -1, f + ' loads the game');
  });
  assert(/"blinkRemember"/.test(read('js/data/assetManifest.js')), 'has a cover');
});

/* ---------------- One end screen, one settings screen ---------------- */

function loadI18n() {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/data/memoryDecks.js']);
  FF.__defs = [];
  FF.registerGame = function (def) { FF.__defs.push(def); };
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/games/blinkRemember.js'), 'utf8'), FF.__sandbox, { filename: 'blinkRemember.js' });
  return FF;
}

test('blinkRemember: endSummary carries what the old results screen showed', function () {
  const FF = loadI18n();
  const B = FF.BlinkRemember;
  const cfg = B.sanitize(B.STANDARD);
  const run = function (id, name, right, place) { return { who: { id: id, name: name }, place: place, st: { points: right * 5, right: right, boxes: 6 } }; };
  const s = B.endSummary(cfg, [run('me', 'Ben', 4, 1)], { me: { value: 40 } });
  assertEqual([s.kicker, s.headline], [B.summary(cfg), '4 of 6 right']);
  assertEqual(s.stats, [{ icon: 'check-circle', label: 'Right', value: '4/6' }]);
  assertEqual(s.best, { value: 40 });
  assertEqual(B.endSummary(cfg, [run('me', 'Ben', 6, 1)], {}).headline, 'Perfect recall!');
  const m = B.endSummary(cfg, [run('a', 'Amy', 6, 1), run('b', 'Ben', 4, 2)], { b: { isNew: true } });
  assertEqual([m.headline, m.lines.a, m.lines.b], ['Amy wins!', 'Every box right', '4 of 6 right · personal best']);
});

test('blinkRemember: the time per box lives in its own setup', function () {
  const FF = load();
  const B = FF.BlinkRemember;
  assertEqual([B.sanitize({}).timer, B.sanitize({ timer: 0 }).timer, B.STANDARD.timer], [20, 0, 20]);
  assertEqual(B.isStandard(Object.assign({}, B.STANDARD, { timer: 0 })), false);
  assertEqual(B.isStandard(B.STANDARD), true);
  assertEqual(FF.__defs[0].setup, true);
  let seen = null;
  FF.GameUI = Object.assign({}, FF.GameUI || {}, { setupOrReplay: function (a, o) { seen = o; } });
  FF.__defs[0].start({ config: {}, shell: {} });
  assertEqual([seen && seen.key, seen && seen.sanitize === B.sanitize], ['blinkRemember:setup', true]);
});

/* The four games that share this pattern (Stacoend, Number Rush, Blink & Remember and
   Remember the Sequence) all used to stay quiet on a first-ever run, because only a run with a
   best before it was marked new. results() is not exported, so this reads the bookkeeping. */
test('blinkRemember: a first run reports its personal best, unless it scored nothing', function () {
  const src = fs.readFileSync(path.join(ROOT, 'js/games/blinkRemember.js'), 'utf8');
  const sets = src.slice(src.indexOf('var bestsNow'), src.indexOf('api.end(', src.indexOf('var bestsNow')));
  assert(sets.indexOf('if (had || r.st.points > 0) bestsNow[r.who.id] = { isNew: true };') !== -1,
    'a first run that scored marks a new best; one that scored nothing does not');
  assert(sets.indexOf('if (had) bestsNow') === -1, 'a first-ever best is no longer skipped');
});

/* ---------- The boxes, through the stub DOM (a fake clock drives the flashes) ---------- */

const HOOK_GAME = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js', 'js/registry.js',
  'js/data/memoryDecks.js', 'js/games/blinkRemember.js'];

function allEls(node, pred, out) {
  out = out || [];
  if (!node) return out;
  if (pred(node)) out.push(node);
  (node.children || []).forEach(function (c) { allEls(c, pred, out); });
  return out;
}
function hasClass(n, c) { return typeof n.className === 'string' && n.className.split(/\s+/).indexOf(c) !== -1; }

/* One solo game of `boxes` boxes at 1 s each, no answer clock. */
function playHooked(studioOn, boxes) {
  if (studioOn === undefined) studioOn = true;
  const FF = loadFF(HOOK_GAME);
  const sb = FF.__sandbox;
  // A fake clock: the game's timers run only when the test moves time on.
  let now = 0, seq = 0;
  let queue = [];
  sb.setTimeout = function (fn, ms) { const id = ++seq; queue.push({ id: id, at: now + (ms || 0), fn: fn }); return id; };
  sb.clearTimeout = function (id) { queue = queue.filter(function (q) { return q.id !== id; }); };
  function tick(ms) {
    const until = now + ms;
    for (;;) {
      queue.sort(function (a, b) { return a.at - b.at || a.id - b.id; });
      const next = queue[0];
      if (!next || next.at > until) break;
      queue.shift();
      now = next.at;
      next.fn();
    }
    now = until;
  }
  if (studioOn) sb.__pmStudio = { events: [] };
  FF.Storage.set('blinkRemember:setup', { boxes: boxes || 3, seconds: 1, deck: 'surprise', timer: 0 });
  const def = FF.Games.get('blinkRemember');
  const root = sb.document.createElement('div');
  sb.document.body.appendChild(root);
  const api = {
    def: def,
    config: { replay: true, scorers: [{ id: 'me', name: 'Me' }], players: [{ id: 'me', name: 'Me' }], mode: 'solo' },
    ui: FF.ui, util: FF.util,
    shell: {
      root: root, el: sb.document.createElement('div'),
      hideTimer: function () {}, setTitle: function () {}, updateScores: function () {}, setTimer: function () {}
    },
    scoring: { add: function () {}, resetStreak: function () {}, results: function () { return { results: [], winnerId: null }; } },
    audio: { play: function () {} },
    end: function () {}
  };
  FF.Random.seed('bk-hooks');
  try { def.start(api); } finally { FF.Random.unseed(); }
  const boxEls = function () { return allEls(root, (n) => hasClass(n, 'bk-box')); };
  return {
    FF, sb, root, tick, boxEls,
    state: function () { return FF.Automation.state(); },
    types: () => sb.__pmStudio.events.map((e) => e.type),
    events: (type) => sb.__pmStudio.events.filter((e) => e.type === type)
  };
}

test('blink & remember: every box is shut by two sliding doors', function () {
  const g = playHooked(false, 6);
  const boxes = g.boxEls();
  assertEqual(boxes.length, 6);
  boxes.forEach(function (b) {
    const lid = allEls(b, (n) => hasClass(n, 'bk-box__lid'))[0];
    assert(lid, 'a lid');
    assertEqual(allEls(lid, (n) => hasClass(n, 'bk-box__door')).map((d) => d.className), ['bk-box__door bk-box__door--l', 'bk-box__door bk-box__door--r']);
  });
});

/* ---------- Content Studio hooks (FF.Automation) ---------- */

test('blink & remember hooks: off without the studio', function () {
  const g = playHooked(false, 3);
  g.tick(60000);
  assertEqual(g.state(), null);
  assertEqual(g.sb.__pmStudio, undefined);
});

test('blink & remember hooks: the view shows a picture only while its box is open', function () {
  const g = playHooked(true, 3);
  let s = g.state();
  assertEqual([s.game, s.n, s.seconds, s.online, s.open, s.shown], ['blinkRemember', 3, 1, false, -1, null]);
  const seen = [];
  for (let t = 0; t < 12000; t += 50) {
    g.tick(50);
    s = g.state();
    if (s.phase === 'watch') {
      if (s.open === -1) assertEqual(s.shown, null, 'nothing shows between boxes');
      else { assert(typeof s.shown === 'string', 'an open box shows its picture'); seen[s.open] = s.shown; }
    }
    if (s.phase === 'answer') break;
  }
  assertEqual(s.phase, 'answer');
  assertEqual([s.open, s.shown], [-1, null]);
  assertEqual(g.events('bk.flash').map((e) => e.data.i), [0, 1, 2]);
  assertEqual(g.events('bk.flash').map((e) => e.data.id), seen);
  assertEqual(g.events('bk.start')[0].data, { n: 3, seconds: 1, online: false, deck: 'surprise' });
  assertEqual(g.events('bk.answer').length, 1);
  assertEqual(s.picks, [null, null, null]);
  assertEqual(s.choices.length, 6);
  assert(s.choices.every((c) => typeof c.id === 'string' && typeof c.name === 'string'), 'choices carry id and name');
  assertEqual(JSON.stringify(s).indexOf('"pic"'), -1, 'no card objects in the view');
});

test('blink & remember hooks: picks, a moved picture, the check and the reveal', function () {
  const g = playHooked(true, 3);
  g.tick(12000);
  const truth = g.events('bk.flash').map((e) => e.data.id);
  const choose = function (box, id) {
    g.boxEls()[box].dispatch('click');
    assertEqual(g.state().sheet, box);
    const btn = allEls(g.sb.document.body, (n) => hasClass(n, 'bk-choice')).filter(function (b) {
      return (b.attributes['aria-label'] || b.ariaLabel || '').indexOf(g.state().choices.find((c) => c.id === id).name) === 0;
    }).pop();   // the newest sheet (the stub DOM keeps closed ones)
    assert(btn, 'a choice button for ' + id);
    btn.dispatch('click');
  };
  choose(0, truth[0]);
  choose(1, truth[0]);                      // moves box 0's picture to box 1
  assertEqual(g.events('bk.pick').map((e) => [e.data.i, e.data.id, e.data.moved]), [[0, truth[0], -1], [1, truth[0], 0]]);
  assertEqual(g.state().picks, [null, truth[0], null]);
  assertEqual(g.state().sheet, -1);
  choose(0, truth[1]);
  choose(2, truth[2]);
  allEls(g.root, (n) => hasClass(n, 'bk-check'))[0].dispatch('click');
  assertEqual(g.events('bk.check')[0].data, { filled: 3 });
  g.tick(5000);
  assertEqual(g.events('bk.reveal').map((e) => [e.data.i, e.data.ok]), [[0, false], [1, false], [2, true]]);
  const d = g.events('bk.done')[0].data;
  assertEqual([d.right, d.n], [1, 3]);
  assert(d.points > 0, 'points for one right');
  const s = g.state();
  assertEqual([s.phase, s.right, s.points, s.revealed], ['done', 1, d.points, 3]);
});

test('blink & remember hooks: a room round stopped by the clock no longer reads as answering', function () {
  const g = playHooked(true, 3);
  // The same game as a room round: FF.Parallel hands back the round's start/stop.
  let round = null;
  g.FF.Parallel = {
    active: function () { return true; },
    run: function (api, o) { round = o.play(1, { live: null, roundText: 'Round 1 of 3', done: function () {} }); }
  };
  g.FF.Games.get('blinkRemember').start({
    def: g.FF.Games.get('blinkRemember'), config: {}, ui: g.FF.ui, util: g.FF.util,
    shell: { root: g.root, el: g.sb.document.createElement('div'), hideTimer: function () {}, setTitle: function () {}, updateScores: function () {}, setTimer: function () {} },
    scoring: { add: function () {}, resetStreak: function () {}, results: function () { return { results: [], winnerId: null }; } },
    audio: { play: function () {} }, end: function () {}
  });
  round.start();
  g.tick(20000);   // a room plays the standard 6 boxes at 2 s
  assertEqual([g.state().phase, g.state().online], ['answer', true]);
  round.stop();
  assertEqual(g.state().phase, 'over', 'time-up ends the answering');
});

test('blink & remember: the "?" badge is dark enough on every deck colour', function () {
  const css = fs.readFileSync(path.join(ROOT, 'css/games.css'), 'utf8');
  const rule = css.slice(css.indexOf('.bk-grid.is-answering .bk-box:not(.is-filled) .bk-box__lid::after'));
  const color = rule.slice(rule.indexOf('color:'), rule.indexOf(';', rule.indexOf('color:')));
  assert(/#0b1030/.test(color) && !/#000\)/.test(color), 'the glyph mixes towards the dark navy, not towards a light deck colour: ' + color);
});

test('blink & remember: doors close without overshooting the seam', function () {
  const css = fs.readFileSync(path.join(ROOT, 'css/games.css'), 'utf8');
  const door = css.slice(css.indexOf('.bk-box__door {'), css.indexOf('}', css.indexOf('.bk-box__door {')));
  assert(door.indexOf('cubic-bezier(.3, 1.25') === -1, 'closing uses a curve that does not overshoot');
  assert(/is-open \.bk-box__door[^{]*\{[^}]*cubic-bezier\(\.3, 1\.25/.test(css.replace(/\r/g, '')) || /\.bk-box\.is-open \.bk-box__door,[^{]*\{ transition-timing-function: cubic-bezier\(\.3, 1\.25/.test(css), 'opening keeps the small bounce');
});
