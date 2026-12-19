'use strict';
/* Account sync between devices (js/sync.js): two devices share one fake database.
   A change on one, such as "Reset stats and players", must reach the other while it is open. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const FILES = ['js/core.js', 'js/storage.js', 'js/scoring.js', 'js/medals.js', 'js/sync.js'];

// A tiny stand-in for the Realtime Database: one account's /users/u1/data, with live events.
function fakeServer() {
  const data = {};
  const listeners = [];
  const copy = function (v) { return v == null ? null : JSON.parse(JSON.stringify(v)); };
  function ref(path) {
    const key = path.split('/')[3];
    return {
      once: function () {
        return Promise.resolve({ val: function () { return key ? copy(data[key]) : (Object.keys(data).length ? copy(data) : null); } });
      },
      update: function (obj) {
        Object.keys(obj).forEach(function (k) {
          const type = k in data ? 'child_changed' : 'child_added';
          data[k] = copy(obj[k]);
          listeners.slice().forEach(function (l) {
            if (l.type === type) l.fn({ key: k, val: function () { return copy(data[k]); } });
          });
        });
        return Promise.resolve();
      },
      on: function (type, fn) {
        listeners.push({ type: type, fn: fn });
        if (type === 'child_added') Object.keys(data).forEach(function (k) { fn({ key: k, val: function () { return copy(data[k]); } }); });
        return fn;
      },
      off: function (type, fn) {
        const i = listeners.findIndex(function (l) { return l.type === type && l.fn === fn; });
        if (i !== -1) listeners.splice(i, 1);
      }
    };
  }
  return { data: data, listeners: listeners, firebase: { database: function () { return { ref: ref }; } } };
}

async function device(server) {
  const FF = loadFF(FILES);
  FF.Storage.init();
  FF.Storage.setScope('u1');
  let redraws = 0;
  FF.App = { onSynced: function () { redraws++; } };
  await FF.Sync.start('u1', server.firebase);
  return { FF: FF, redraws: function () { return redraws; } };
}
const tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms || 0); }); };

test('sync: the second device gets the first one\'s stats and bests when it starts', async function () {
  const server = fakeServer();
  const a = await device(server);
  a.FF.Storage.set('stats', Object.assign(a.FF.Stats.defaultStats(), { gamesPlayed: 7, xp: 140 }));
  a.FF.Storage.set('quickTapBest', { me: { normal: 230 } });
  a.FF.Sync.flush();
  const b = await device(server);
  assertEqual(b.FF.Stats.get().gamesPlayed, 7);
  assertEqual(b.FF.Storage.get('quickTapBest', null), { me: { normal: 230 } });
  a.FF.Sync.stop(); b.FF.Sync.stop();
});

test('sync: a reset on one device reaches another device that is already open', async function () {
  const server = fakeServer();
  const a = await device(server);
  a.FF.Storage.set('stats', Object.assign(a.FF.Stats.defaultStats(), { gamesPlayed: 9, xp: 300 }));
  a.FF.Storage.set('numberRush:best', { x: 40 });
  a.FF.Sync.flush();
  const b = await device(server);
  assertEqual(b.FF.Stats.get().gamesPlayed, 9);
  await tick(5);
  // The laptop resets: stats start again and bests are cleared.
  a.FF.Storage.set('stats', Object.assign(a.FF.Stats.defaultStats(), { resetAt: Date.now() }));
  a.FF.Storage.set('numberRush:best', null);
  a.FF.Sync.flush();
  await tick(300);
  assertEqual(b.FF.Stats.get().gamesPlayed, 0, 'the phone shows the reset without restarting');
  assertEqual(b.FF.Stats.get().xp, 0);
  assertEqual(b.FF.Storage.get('numberRush:best', 'kept'), null, 'bests clear too');
  assert(b.redraws() >= 1, 'the open screen redraws');
  a.FF.Sync.stop(); b.FF.Sync.stop();
});

test('sync: a device\'s own changes coming back from the server change nothing', async function () {
  const server = fakeServer();
  const a = await device(server);
  const before = a.redraws();
  a.FF.Storage.set('favorites', ['memoryMatch']);
  a.FF.Sync.flush();
  await tick(300);
  assertEqual(a.redraws(), before, 'no redraw for an echo');
  assertEqual(a.FF.Storage.get('favorites', null), ['memoryMatch']);
  a.FF.Sync.stop();
});

test('sync: stopping (signing out) stops listening', async function () {
  const server = fakeServer();
  const a = await device(server);
  assert(server.listeners.length >= 2, 'listening while signed in');
  a.FF.Sync.stop();
  assertEqual(server.listeners.length, 0);
});

test('sync: personal bests, free plays and music volume follow the account', function () {
  const FF = loadFF(FILES);
  ['quickTapBest', 'numberRush:best', 'ballSwap:best', 'blinkRemember:best', 'rememberSequence:best', 'stacoend:best',
    'sortRush:best', 'crossword:best', 'whatsMissing:endlessBest', 'lbPlaces', 'freePlays', 'chUnlocks', 'musicVolume'].forEach(function (k) {
    assert(FF.Sync.KEYS.indexOf(k) !== -1, k + ' is synced');
  });
});
