'use strict';
const { loadFF, test, assert, assertEqual } = require('./harness');

test('exiting a room game returns to the room lobby', function () {
  const FF = loadFF(['js/core.js', 'js/registry.js']);
  let destination = null;
  FF.Room = { current: function () { return {}; } };
  FF.GameFlow.current = { config: { room: true } };
  FF.GameFlow.close = function (view) { destination = view; };

  FF.GameFlow.exitToHome();

  assertEqual(destination, 'online');
});

test('exiting a local game still returns home', function () {
  const FF = loadFF(['js/core.js', 'js/registry.js']);
  let destination = null;
  FF.GameFlow.current = { config: { room: false } };
  FF.GameFlow.close = function (view) { destination = view; };

  FF.GameFlow.exitToHome();

  assertEqual(destination, 'home');
});

test('room results are matched to the game start that launched this client', function () {
  const FF = loadFF(['js/core.js', 'js/registry.js']);
  FF.Room = {
    current: function () { return { meta: { startAt: 200 } }; }
  };
  const oldGame = {
    def: { id: 'familyQuiz' },
    config: { room: true, roomStartAt: 100 }
  };

  assertEqual(FF.GameFlow._roomSnapshotMatches({
    gameId: 'familyQuiz',
    startAt: 100
  }, oldGame), true);
  assertEqual(FF.GameFlow._roomSnapshotMatches({
    gameId: 'familyQuiz',
    startAt: 200
  }, oldGame), false);
});

test('room results list everyone who played, even with 0 points and a late heartbeat', function () {
  const FF = loadFF(['js/core.js', 'js/registry.js']);
  const rounds = { 0: { answers: { me: { correct: true }, crew1: { correct: false } } } };
  FF.Race = { scores: function () { return { me: 100, crew1: 0, oldVisitor: 0 }; } };
  FF.Room = {
    current: function () { return { uid: 'me', meta: { mode: 'players' }, rounds: rounds }; },
    racePlayers: function () {
      return [
        { uid: 'me', name: 'Me', online: true },
        { uid: 'crew1', name: 'Tariro', online: false },     // heartbeat looked late
        { uid: 'oldVisitor', name: 'Gone', online: false }   // in the saved room, not this game
      ];
    }
  };
  const ranked = FF.GameFlow._rankRoomScores(rounds);
  assertEqual(ranked.map(function (r) { return r.uid + ':' + r.points; }).join(','), 'me:100,crew1:0');
  assertEqual(ranked.map(function (r) { return !!r.isMe; }), [true, false], 'this phone’s own row is marked');
});

/* The end screen keys its "you" highlight off row.isMe. Room rows travel between devices in the
   room's saved results, so the mark belongs to the phone that draws them, not the host that wrote them. */
test('room results mark the row of whoever is looking, in teams too, and never a stale one', function () {
  const FF = loadFF(['js/core.js', 'js/registry.js']);
  FF.Room = { current: function () { return { uid: 'guest', meta: { mode: 'players' } }; } };
  const fromHost = [{ uid: 'host', points: 9, isMe: true }, { uid: 'guest', points: 4 }];
  assertEqual(FF.GameFlow._markMe(fromHost).map(function (r) { return !!r.isMe; }), [false, true], 'the host’s mark does not travel');

  FF.Room = {
    current: function () { return { uid: 'u2', meta: { mode: 'teams' } }; },
    scorers: function () { return [{ id: 'red', players: ['u1'] }, { id: 'blue', players: ['u2', 'u3'] }]; }
  };
  assertEqual(FF.GameFlow._markMe([{ id: 'red', points: 9 }, { id: 'blue', points: 4 }]).map(function (r) { return !!r.isMe; }),
    [false, true], 'a team row is mine when I am on that team');

  FF.Room = { current: function () { return null; } };
  assertEqual(FF.GameFlow._markMe([{ uid: 'a', isMe: true }])[0].isMe, undefined, 'no room, no mark');
  assertEqual(FF.GameFlow._markMe(null), [], 'no rows is not a throw');
});

/* ---------------- One end screen (FF.EndScreen) ---------------- */

function endFlow() {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/storage.js', 'js/registry.js']);
  FF.Storage.init();
  const screen = FF.__sandbox.document.createElement('div');
  FF.ui.$ = function () { return screen; };
  FF.Audio = { play: function () {}, unlock: function () {} };
  FF.Nav = { focusFirst: function () {} };
  const seen = { data: null, places: null };
  FF.EndScreen = { render: function (el, data) { seen.data = data; return { setPlaces: function (p) { seen.places = p; } }; } };
  return { FF: FF, seen: seen };
}
function ids(list) { return list.map(function (a) { return a.id; }); }

test('end screen: normal actions with and without setup and challenge', function () {
  const { FF } = endFlow();
  const full = FF.GameFlow._endActions('normal', { hasSetup: true, canChallenge: true });
  assertEqual(ids(full), ['playAgain', 'changeSettings', 'challenge', 'otherGame', 'home']);
  assertEqual(ids(FF.GameFlow._endActions('normal', { hasSetup: false, canChallenge: false })), ['playAgain', 'otherGame', 'home']);
  assertEqual(full.filter(function (a) { return a.primary; }).map(function (a) { return a.id; }), ['playAgain']);
});

test('end screen: daily, challenge, celebration and room actions', function () {
  const { FF } = endFlow();
  assertEqual(ids(FF.GameFlow._endActions('daily', {})), ['dailyBoard', 'home']);
  assertEqual(ids(FF.GameFlow._endActions('challenge', {})), ['seeWhoWon', 'home']);
  assertEqual(ids(FF.GameFlow._endActions('celebration', {})), ['backToParty']);
  assertEqual(ids(FF.GameFlow._endActions('room', { isHost: true })), ['playAgain', 'backToRoom']);
  assertEqual(ids(FF.GameFlow._endActions('room', { isHost: false })), ['backToRoom']);
});

test('end screen: play again replays, change settings does not', function () {
  const { FF } = endFlow();
  const calls = [];
  FF.GameFlow.current = { def: { id: 'stacoend', setup: true }, config: {} };
  FF.GameFlow.launch = function (id, o) { calls.push([id, o]); };
  const acts = FF.GameFlow._endActions('normal', { hasSetup: true });
  acts.filter(function (a) { return a.id === 'playAgain'; })[0].onClick();
  acts.filter(function (a) { return a.id === 'changeSettings'; })[0].onClick();
  assertEqual(calls[0][0], 'stacoend');
  assertEqual([calls[0][1].skipIntro, calls[0][1].replay], [true, true]);
  assertEqual([calls[1][1].skipIntro, calls[1][1].replay === true], [true, false]);
});

test('end screen: buildConfig carries the replay flag', function () {
  const { FF } = endFlow();
  FF.Players = { get: function () { return [{ id: 'me', name: 'Me' }]; }, entities: function () { return [{ id: 'me', name: 'Me' }]; }, me: function () { return null; } };
  FF.Teams = { enabled: function () { return false; }, get: function () { return { teams: [] }; }, entities: function () { return []; } };
  const def = { id: 'x', modes: ['solo'] };
  assertEqual(FF.GameFlow.buildConfig(def, { replay: true }).replay, true);
  assertEqual(FF.GameFlow.buildConfig(def, {}).replay, false);
});

test('end screen: a room end keeps the room places and this phone summary', function () {
  const { FF, seen } = endFlow();
  FF.Room = { current: function () { return { isHost: true }; }, offAll: function () {}, on: function () {} };
  FF.GameFlow.current = { def: { id: 'sayWhat' }, config: { room: true } };
  const roomRanked = [{ id: 'u1', name: 'Amy', points: 30 }, { id: 'u2', name: 'Ben', points: 20 }];
  FF.GameFlow.showResults({ results: roomRanked, room: true, summary: { headline: 'Mine', stats: [{ label: 'Right', value: '3' }] } });
  assertEqual(seen.data.ranked, roomRanked);
  assertEqual(seen.data.summary.headline, 'Mine');
  assertEqual(seen.data.kind, 'room');
});

test('end screen: XP gained is the difference recordResult made', function () {
  const { FF, seen } = endFlow();
  let xp = 100;
  FF.Stats = {
    get: function () { return { xp: xp }; },
    recordGamePlayed: function () {},
    recordResult: function () { xp = 116; },
    unlock: function () {}
  };
  FF.Recents = { add: function () {} };
  FF.GameFlow.current = { def: { id: 'stacoend', name: 'Word Hooks', category: 'words' }, config: { mode: 'solo' } };
  FF.GameFlow.end({ results: [{ id: 'me', name: 'Me', points: 32, isMe: true }] });
  assertEqual(seen.data.xp, { gained: 16, total: 116 });
});

/* ---------------- One settings screen ---------------- */

test('details: setup games show no options, others do', function () {
  const { FF } = endFlow();
  assertEqual(FF.GameFlow._detailsSections({ setup: true, modes: ['solo'] }, {}), ['howto', 'players', 'sound']);
  assertEqual(FF.GameFlow._detailsSections({ modes: ['solo'] }, {}), ['howto', 'players', 'options']);
});

test('details: a setup game gets the standard difficulty, length, timer and no clock', function () {
  const { FF } = endFlow();
  FF.Players = { get: function () { return [{ id: 'me', name: 'Me' }]; }, entities: function () { return [{ id: 'me', name: 'Me' }]; }, me: function () { return null; } };
  FF.Teams = { enabled: function () { return false; }, get: function () { return { teams: [] }; }, entities: function () { return []; } };
  FF.Settings.set('difficulty', 'hard');
  FF.Settings.set('timer', 40);
  FF.Settings.set('length', 'long');
  const setupCfg = FF.GameFlow.buildConfig({ id: 'x', setup: true, modes: ['solo'] }, { clock: 1200 });
  assertEqual([setupCfg.difficulty, setupCfg.length, setupCfg.timer, setupCfg.clock],
    ['normal', FF.Settings.defaults.length, FF.Settings.defaults.timer, 0]);
  const plain = FF.GameFlow.buildConfig({ id: 'y', modes: ['solo'] }, {});
  assertEqual([plain.difficulty, plain.timer], ['hard', 40]);
});

/* ---------------- Medals (docs/superpowers/specs/2026-12-17-medals-design.md) ---------------- */

function medalFlow() {
  const FF = loadFF(['js/core.js', 'js/i18n.js', 'js/storage.js', 'js/scoring.js', 'js/medals.js', 'js/registry.js']);
  FF.Storage.init();
  FF.Storage.set('stats', FF.Stats.defaultStats());
  FF.Medals.migrate();   // as at sign-in
  const screen = FF.__sandbox.document.createElement('div');
  FF.ui.$ = function () { return screen; };
  FF.Audio = { play: function () {}, unlock: function () {} };
  FF.Nav = { focusFirst: function () {} };
  const seen = { data: null };
  FF.EndScreen = { render: function (el, data) { seen.data = data; return { setPlaces: function () {} }; } };
  return { FF: FF, seen: seen };
}
function medalIds(list) { return (list || []).map(function (m) { return m.id; }).sort().join(); }

test('medals flow: a local game I win hands its new medals to the end screen', function () {
  const { FF, seen } = medalFlow();
  FF.GameFlow.current = { def: { id: 'quizMix', name: 'Quiz Mix', category: 'quiz' }, config: { mode: 'solo' } };
  FF.GameFlow.end({ results: [{ id: 'me', name: 'Me', points: 8 }, { id: 'p2', name: 'Tanaka', points: 3 }] });
  const got = medalIds(seen.data.newMedals);
  assert(got.indexOf('welcome') !== -1 && got.indexOf('winner') !== -1, got);
});

test('medals flow: a room game sends room, host and my uid to the checker', async function () {
  const { FF, seen } = medalFlow();
  let facts = null;
  FF.Medals.recordGame = function (f) { facts = f; return [{ id: 'rooms', step: 1 }]; };
  FF.Room = { current: function () { return { uid: 'u1', code: 'ABCD', isHost: true, meta: {} }; }, offAll: function () {}, on: function () {} };
  FF.GameFlow.current = { def: { id: 'quizMix', name: 'Quiz Mix', category: 'quiz' }, config: { room: true } };
  FF.GameFlow._completeRoomResults = function () { return Promise.resolve({ ranked: [{ id: 'u1', uid: 'u1', points: 5 }, { id: 'u2', uid: 'u2', points: 2 }] }); };
  FF.GameFlow.end({});
  await new Promise(function (r) { setTimeout(r, 0); });
  assertEqual([facts.room, facts.host, facts.meId, facts.gameId].join(), 'true,true,u1,quizMix');
  assertEqual(medalIds(seen.data.newMedals), 'rooms');
});

test('medals flow: Game Night gives champion only when I win it', function () {
  const { FF, seen } = medalFlow();
  FF.GameNight.state = { players: [{ id: 'tk', name: 'Tanaka' }, { id: 'me', name: 'Me' }], totals: { tk: 9, me: 4 } };
  FF.GameNight.finish();
  assertEqual(medalIds(seen.data.newMedals).indexOf('champion'), -1);
  FF.GameNight.state = { players: [{ id: 'tk', name: 'Tanaka' }, { id: 'me', name: 'Me' }], totals: { tk: 2, me: 7 } };
  FF.GameNight.finish();
  assert(medalIds(seen.data.newMedals).indexOf('champion') !== -1, medalIds(seen.data.newMedals));
});

test('medals flow: room rows carry each player\'s right, wrong, streak and fastest from the rounds', function () {
  const { FF } = medalFlow();
  FF.Room = { current: function () { return { uid: 'u1', rounds: {} }; }, racePlayers: function () { return [{ uid: 'u1', name: 'Me', online: true }, { uid: 'u2', name: 'Tk', online: true }]; } };
  FF.Race = { scores: function () { return { u1: 9, u2: 2 }; } };
  const rounds = {
    0: { answers: { u1: { correct: true, ms: 1800 }, u2: { correct: false, ms: 900 } } },
    1: { answers: { u1: { correct: true, ms: 700 } } },
    2: { answers: { u1: { correct: false, ms: 2000 }, u2: { correct: true, ms: 1500 } } },
    3: { answers: { u1: { correct: true, ms: 1200 } } }
  };
  const rows = FF.GameFlow._rankRoomScores(rounds);
  const me = rows.filter(function (r) { return r.uid === 'u1'; })[0];
  assertEqual([me.correct, me.wrong, me.bestStreak, me.fastest].join(), '3,1,2,0.7');
});

test('medals flow: a Game Night round shows its new medals as a banner', function () {
  const { FF } = medalFlow();
  let shown = null;
  FF.MedalsUI = { banner: function (list) { shown = list; } };
  FF.GameNight.state = { players: [{ id: 'me', name: 'Me' }], totals: { me: 0 }, index: 0, schedule: [{}, {}] };
  FF.GameNight.showRoundResults = function () {};
  FF.GameNight.onGameEnd({ results: [{ id: 'me', points: 3 }], newMedals: [{ id: 'fastest', step: null }] });
  assertEqual(JSON.stringify(shown), JSON.stringify([{ id: 'fastest', step: null }]));
});
