'use strict';
/* Payment history and buying wait for Firebase to restore the sign-in after a page load
   (firebase.auth().currentUser is null until then), instead of failing at once. */
const { loadFF, test, assertEqual } = require('./harness');

function boot() {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/plus.js']);
  FF.Storage.init();
  FF.__sandbox.location.protocol = 'https:';
  FF.Auth = { mode: function () { return 'firebase'; }, isGuest: function () { return false; } };
  const auth = { currentUser: null, listeners: [], restored: false };
  // Like Firebase: a listener added after the sign-in was restored is called at once.
  auth.onAuthStateChanged = function (fn) {
    if (auth.restored) { setTimeout(function () { fn(auth.currentUser); }, 0); return function () {}; }
    auth.listeners.push(fn);
    return function () { auth.listeners = auth.listeners.filter(function (f) { return f !== fn; }); };
  };
  auth.restore = function (u) { auth.currentUser = u; auth.restored = true; auth.listeners.slice().forEach(function (fn) { fn(u); }); };
  FF.Net = { ensureFirebase: function () { return Promise.resolve({ auth: function () { return auth; } }); } };
  const calls = [];
  FF.__sandbox.fetch = function (url, opts) {
    calls.push({ url: url, auth: opts && opts.headers && opts.headers.Authorization });
    return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ orders: [] }); } });
  };
  return { FF: FF, auth: auth, calls: calls };
}

test('plus: payment history waits for the sign-in to be restored after a page load', async function () {
  const w = boot();
  const asked = w.FF.Plus.me();
  await new Promise(function (r) { setTimeout(r, 10); });
  w.auth.restore({ uid: 'u1', isAnonymous: false, getIdToken: function () { return Promise.resolve('tok1'); } });
  const data = await asked;
  assertEqual(JSON.stringify(data), JSON.stringify({ orders: [] }));
  assertEqual(w.calls.length, 1);
  assertEqual(w.calls[0].url, '/api/me');
  assertEqual(w.calls[0].auth, 'Bearer tok1');
});

test('plus: signed out after the restore still says to sign in', async function () {
  const w = boot();
  const asked = w.FF.Plus.me().then(function () { return 'ok'; }, function (e) { return e.message; });
  w.auth.restore(null);
  assertEqual(await asked, 'Please sign in again to buy.');
  assertEqual(w.calls.length, 0);
});
