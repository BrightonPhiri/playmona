'use strict';
const { loadFF, test, assertEqual } = require('./harness');

function boot() {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/gameUI.js']);
  FF.Storage.init();
  return FF;
}

test('gameUI: setupOrReplay replays a sanitized saved setup, else shows setup', function () {
  const FF = boot();
  const sanitize = function (s) { return { rounds: Math.min(6, s.rounds || 4) }; };
  let played = null, shown = 0;
  const play = function (cfg) { played = cfg; };
  const show = function (go) { shown++; assertEqual(go, play); };

  FF.Storage.set('game:setup', { rounds: 99 });
  FF.GameUI.setupOrReplay({ config: { replay: true } }, { key: 'game:setup', sanitize: sanitize, show: show, play: play });
  assertEqual([played, shown], [{ rounds: 6 }, 0]);

  played = null;
  FF.GameUI.setupOrReplay({ config: { replay: false } }, { key: 'game:setup', sanitize: sanitize, show: show, play: play });
  assertEqual([played, shown], [null, 1]);

  FF.Storage.remove('game:setup');
  FF.GameUI.setupOrReplay({ config: { replay: true } }, { key: 'game:setup', sanitize: sanitize, show: show, play: play });
  assertEqual([played, shown], [null, 2]);
});

test('util: secondsOr keeps a whole number of seconds from 0 to 600, else the fallback', function () {
  const FF = boot();
  assertEqual([FF.util.secondsOr(0, 20), FF.util.secondsOr('15', 20), FF.util.secondsOr(12.6, 20), FF.util.secondsOr(-1, 20),
    FF.util.secondsOr('x', 20), FF.util.secondsOr(undefined, 20), FF.util.secondsOr(9999, 20)], [0, 15, 13, 20, 20, 20, 600]);
  assertEqual(FF.util.DEFAULT_TIMER, 20);
});

test('gameUI: rightLine reads "n/m right", then best streak and fastest when they are worth saying', function () {
  const FF = boot();
  assertEqual(FF.GameUI.rightLine(5, 5, 3, 1900), '5/5 right · best streak 3 · fastest 1.9s');
  assertEqual(FF.GameUI.rightLine(2, 5, 1, null), '2/5 right');
  assertEqual(FF.GameUI.rightLine(0, 0), '0/0 right');
});

test('gameUI: roomLines keys each room row by uid and clamps missing counts to zero', function () {
  const FF = boot();
  const lines = FF.GameUI.roomLines([{ uid: 'a', right: 8, best: 5 }, { uid: 'b', best: 1 }], 10);
  assertEqual(lines, { a: '8/10 right · best streak 5', b: '0/10 right' });
});

test('gameUI: quizPlayerParts gives one player stat tiles and several players a line each', function () {
  const FF = boot();
  const st = { a: { right: 5, played: 5, best: 3, fastest: 1900 }, b: { right: 2, played: 5, best: 1, fastest: null } };
  const solo = FF.GameUI.quizPlayerParts([{ id: 'a' }], st);
  assertEqual(solo.stats.map(function (x) { return x.label + '=' + x.value; }), ['Best streak=3', 'Fastest=1.9 s']);
  assertEqual(solo.lines, undefined);
  assertEqual(FF.GameUI.quizPlayerParts([{ id: 'b' }], st).stats, undefined);
  const two = FF.GameUI.quizPlayerParts([{ id: 'a' }, { id: 'b' }], st);
  assertEqual(two.lines, { a: '5/5 right · best streak 3 · fastest 1.9s', b: '2/5 right' });
  assertEqual(two.stats, undefined);
});

test('gameUI: breakdownRows draws one row per category, busiest first, with a badge, a meter and the count', function () {
  const FF = boot();
  const body = FF.ui.div('');
  const byId = { jobs: { c: 1, a: 2 }, food: { c: 4, a: 5 } };
  FF.GameUI.breakdownRows(body, byId, function (id) { const b = FF.ui.span('badge'); b.textContent = id; return b; }, function (id) { return id.toUpperCase(); });
  const rows = body.children[0].children;
  assertEqual(rows.length, 2);
  assertEqual(rows.map(function (r) { return r.children[0].textContent; }), ['food', 'jobs'], 'most played first');
  assertEqual(rows.map(function (r) { const n = r.children[2]; return n.textContent || (n.children[0] && n.children[0].textContent); }), ['4/5', '1/2']);
  assertEqual(rows[0].children[1].getAttribute('aria-label'), 'FOOD');
  assertEqual(rows[0].children[1].getAttribute('aria-valuenow'), '80');
  assertEqual(Object.keys(byId), ['jobs', 'food'], 'the caller\'s totals are not reordered');
});

test('gameUI: quizStats turns a game\'s per-player counts into the shape the end screen helpers read', function () {
  const FF = boot();
  const api = { scoring: { record: function (id) { return id === 'a' ? { bestStreak: 3 } : null; } } };
  const out = FF.GameUI.quizStats(api, [{ id: 'a' }, { id: 'b' }], { a: { c: 5, a: 5, fastest: 1.9 }, b: { c: 2, a: 5, fastest: null } });
  assertEqual(out.a, { right: 5, played: 5, best: 3, fastest: 1900 });
  assertEqual(out.b, { right: 2, played: 5, best: undefined, fastest: null });
  assertEqual(FF.GameUI.quizStats({ scoring: {} }, [{ id: 'a' }], { a: { c: 0, a: 0, fastest: null } }).a.best, undefined, 'a game with no record still works');
});

/* quizStats runs inside a game's finish(), after the run is over and before api.end. A throw in
   there strands the player on the game screen with no end screen and no buttons, so a scorer the
   game never counted must come back as zeroes. */
test('gameUI: quizStats gives a scorer with no counts of its own zeroes, never a throw', function () {
  const FF = boot();
  const api = { scoring: { record: function () { return { bestStreak: 2 }; } } };
  const out = FF.GameUI.quizStats(api, [{ id: 'a' }, { id: 'ghost' }], { a: { c: 1, a: 2, fastest: null } });
  assertEqual(out.ghost, { right: 0, played: 0, best: 2, fastest: null });
  assertEqual(FF.GameUI.quizStats(api, [{ id: 'a' }], null).a, { right: 0, played: 0, best: 2, fastest: null }, 'no counts at all is still safe');
});

test('gameUI: timerFor reads the host\'s lobby clock in a room and the game\'s setup outside one', function () {
  const FF = boot();
  const room = function (timer) { return { config: { room: true, timer: timer } }; };
  const solo = function (timer) { return { config: { room: false, timer: timer } }; };
  assertEqual(FF.GameUI.timerFor(room(45), { timer: 10 }, 20), 45, 'in a room the lobby timer wins');
  assertEqual(FF.GameUI.timerFor({ config: { room: true } }, { timer: 10 }, 20), 20, 'in a room with no lobby timer it falls back, not to the setup');
  assertEqual(FF.GameUI.timerFor(solo(45), { timer: 10 }, 20), 10, 'outside a room the setup timer wins');
  assertEqual(FF.GameUI.timerFor(solo(45), {}, 20), 20, 'outside a room with none, the fallback');
  assertEqual(FF.GameUI.timerFor(solo(45), null, 20), 20, 'no setup at all');
  assertEqual(FF.GameUI.timerFor(room(0), { timer: 10 }, 20), 0, '0 is off in a room');
  assertEqual(FF.GameUI.timerFor(solo(45), { timer: 0 }, 20), 0, '0 is off outside a room');
});
