/* ============================================================
   PLAYMONA — sync.js
   Keeps account data the same on every device the player signs in on.

   Local first: every change is saved on the device immediately (so
   play works offline) and pushed to /users/{uid}/data when online.
   On sign-in the newer copy of each item wins (last write wins). While
   online, each device also listens: a change made on another device
   (a reset on the laptop, a new best on the phone) arrives in seconds,
   and the app checks again when it comes back to the screen.

   Never synced: photos (they stay on the device that took them) and
   device settings such as theme and language.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var SYNC_KEYS = [
    'players', 'teams', 'favorites', 'recents', 'stats',
    'difficulty', 'length', 'timer', 'sound', 'music', 'volume', 'animations',
    'randomOrder', 'randomQuestions', 'displaySeconds', 'autoAdvanceMs',
    'dailyLog', 'challenges', 'savedRooms', 'hidePhotoPublic', 'missionTrail',
    'bottleRecall', 'musicVolume',
    // Today's free plays and challenge unlocks: the daily limits count on every device.
    'freePlays', 'chUnlocks',
    // Personal bests and leaderboard places, so progress follows the player.
    'lbPlaces', 'quickTapBest', 'numberRush:best', 'ballSwap:best', 'blinkRemember:best',
    'rememberSequence:best', 'stacoend:best', 'sortRush:best', 'crossword:best', 'whatsMissing:endlessBest'
  ];

  // Keys whose two copies are combined instead of the newer one winning,
  // so progress made on two devices is never lost. Each returns the
  // combined value, or null when its module is not loaded (then the
  // newer copy wins as usual).
  var MERGE = {
    // Mission Trail keeps each stage's best from both copies (js/missiontrail/progress.js).
    missionTrail: {
      merge: function (local, remote) {
        return FF.MissionTrail && FF.MissionTrail.Progress ? FF.MissionTrail.Progress.merge(local, remote) : null;
      },
      same: function (a, b) { return FF.MissionTrail.Progress.same(a, b); }
    },
    // Stats: the copy with more games played wins, and medals from both are kept (js/medals.js).
    stats: {
      merge: function (local, remote) {
        return FF.Medals && FF.Medals.mergeStats ? FF.Medals.mergeStats(local, remote) : null;
      },
      same: function (a, b) { return FF.Medals.sameStats(a, b); }
    },
    // Bottle Recall keeps each stage's best stars and each timed best (js/bottlerecall/progress.js).
    bottleRecall: {
      merge: function (local, remote) {
        return FF.BottleRecall && FF.BottleRecall.Progress ? FF.BottleRecall.Progress.merge(local, remote) : null;
      },
      same: function (a, b) { return FF.BottleRecall.Progress.same(a, b); }
    }
  };
  var PUSH_DELAY = 1500;

  var state = { uid: null, db: null, dirty: {}, timer: null, off: null, onlineHandler: null };

  function meta() { return FF.Storage.get('syncMeta', {}) || {}; }
  function saveMeta(m) { FF.Storage.set('syncMeta', m, { silent: true }); }

  // Photos are data URLs: keep them on this device only.
  function outgoing(key, value) {
    if (key === 'players' && Array.isArray(value)) {
      return value.map(function (p) { var c = Object.assign({}, p); delete c.photo; return c; });
    }
    if (key === 'teams' && value && Array.isArray(value.teams)) {
      return Object.assign({}, value, { teams: value.teams.map(function (tm) { var c = Object.assign({}, tm); delete c.photo; return c; }) });
    }
    return value;
  }

  // Keep this device's photos when another device's roster arrives.
  function incoming(key, value) {
    if (key === 'players' && Array.isArray(value)) {
      var local = FF.Storage.get('players', []) || [];
      var photos = {};
      local.forEach(function (p) { if (p && p.photo) photos[p.id] = p.photo; });
      return value.map(function (p) { return photos[p.id] ? Object.assign({}, p, { photo: photos[p.id] }) : p; });
    }
    return value;
  }

  function ref(key) { return state.db.ref('users/' + state.uid + '/data' + (key ? '/' + key : '')); }

  function push() {
    state.timer = null;
    if (!state.db || !state.uid || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    var keys = Object.keys(state.dirty);
    if (!keys.length) return;
    var m = meta();
    var update = {};
    keys.forEach(function (key) {
      update[key] = { v: JSON.stringify(outgoing(key, FF.Storage.get(key, null))), t: m[key] || Date.now() };
    });
    state.dirty = {};
    ref().update(update).catch(function () {
      keys.forEach(function (k) { state.dirty[k] = true; });   // retry later
    });
  }

  /* One item from the server against this device's copy. Updates m (sync times) and
     state.dirty (items to send back). True when this device's copy changed. */
  function applyItem(key, r, m) {
    var localT = m[key] || 0;
    var hasLocal = FF.Storage.get(key, undefined) !== undefined;
    if (r && hasLocal && MERGE[key]) {
      try {
        var mine = FF.Storage.get(key, null);
        var theirs = JSON.parse(r.v);
        var merged = MERGE[key].merge(mine, theirs);
        if (merged) {
          var changed = false;
          // Redraw only when this device's copy changed; write only when the server's did.
          var toServer = !MERGE[key].same(merged, theirs);
          if (!MERGE[key].same(merged, mine)) {
            FF.Storage.set(key, merged, { silent: true });
            changed = true;
            if (!toServer) m[key] = r.t;
          }
          if (toServer) {
            m[key] = Date.now();
            state.dirty[key] = true;   // send the combined copy back
          }
          return changed;
        }
      } catch (e) { /* a damaged copy: fall back to the newer one */ }
    }
    if (r && r.t > localT) {
      try {
        FF.Storage.set(key, incoming(key, JSON.parse(r.v)), { silent: true });
        m[key] = r.t;
        return true;
      } catch (e) { return false; /* ignore a damaged item */ }
    }
    if (hasLocal && (!r || localT > r.t)) {
      if (!m[key]) m[key] = Date.now();
      state.dirty[key] = true;
    }
    return false;
  }

  // Redraw the screen (never in the middle of a game: FF.App.onSynced checks). Live changes
  // come in bursts, so they wait a moment and redraw once; a full pull redraws at once.
  function redrawNow() {
    if (FF.Audio && FF.Audio.reloadAccount) FF.Audio.reloadAccount();
    if (FF.App && FF.App.onSynced) FF.App.onSynced();
  }
  function redraw(now) {
    if (state.redrawTimer) clearTimeout(state.redrawTimer);
    state.redrawTimer = null;
    if (now) { redrawNow(); return; }
    state.redrawTimer = setTimeout(function () { state.redrawTimer = null; redrawNow(); }, 250);
  }

  function schedule(key) {
    if (SYNC_KEYS.indexOf(key) === -1) return;
    var m = meta();
    m[key] = Date.now();
    saveMeta(m);
    state.dirty[key] = true;
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(push, PUSH_DELAY);
  }

  FF.Sync = {
    KEYS: SYNC_KEYS,

    start: function (uid, firebase) {
      if (state.uid === uid && state.db) return Promise.resolve();
      this.stop();
      state.uid = uid;
      state.db = firebase.database();
      state.off = FF.Storage.onChange(function (key, val, scopeUid) {
        if (scopeUid === state.uid) schedule(key);
      });
      // Back online: send what changed here, then fetch what changed elsewhere.
      state.onlineHandler = function () { push(); FF.Sync.pull(); };
      window.addEventListener('online', state.onlineHandler);
      // Back on screen (an app or tab that slept): check for changes from other devices.
      state.visibleHandler = function () { if (document.visibilityState === 'visible') FF.Sync.pull(); };
      document.addEventListener('visibilitychange', state.visibleHandler);
      var self = this;
      return this.pull().then(function () { self._listen(); });
    },

    /* Live: apply each item another device changes while this one is open. Our own
       pushes come back too; their time equals ours, so they change nothing. */
    _listen: function () {
      if (!state.db || state.live) return;
      var uid = state.uid;
      var live = ref();
      if (typeof live.on !== 'function') return;
      var onItem = function (snap) {
        if (uid !== state.uid || SYNC_KEYS.indexOf(snap.key) === -1) return;
        var m = meta();
        var changed = applyItem(snap.key, snap.val(), m);
        saveMeta(m);
        if (Object.keys(state.dirty).length && !state.timer) state.timer = setTimeout(push, PUSH_DELAY);
        if (changed) redraw();
      };
      live.on('child_added', onItem);
      live.on('child_changed', onItem);
      state.live = function () { live.off('child_added', onItem); live.off('child_changed', onItem); };
    },

    // Merge the server copy with this device's copy, newest item wins.
    pull: function () {
      if (!state.db) return Promise.resolve();
      var uid = state.uid;
      return ref().once('value').then(function (snap) {
        if (uid !== state.uid) return;
        var remote = snap.val() || {};
        var m = meta();
        var changed = false;
        SYNC_KEYS.forEach(function (key) {
          if (applyItem(key, remote[key], m)) changed = true;
        });
        saveMeta(m);
        push();
        if (changed) redraw(true);
      }).catch(function () { /* offline: try again when back online */ });
    },

    flush: function () { if (state.timer) { clearTimeout(state.timer); } push(); },

    stop: function () {
      if (state.timer) { clearTimeout(state.timer); push(); }
      if (state.off) state.off();
      if (state.live) state.live();
      if (state.onlineHandler) window.removeEventListener('online', state.onlineHandler);
      if (state.visibleHandler) document.removeEventListener('visibilitychange', state.visibleHandler);
      if (state.redrawTimer) clearTimeout(state.redrawTimer);
      state = { uid: null, db: null, dirty: {}, timer: null, off: null, onlineHandler: null };
    }
  };
})();
