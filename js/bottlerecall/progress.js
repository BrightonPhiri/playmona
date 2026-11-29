/* ============================================================
   PLAYMONA — bottlerecall/progress.js
   What Bottle Recall remembers, in two account keys.

   'bottleRecall' — finished work, synced to the account by FF.Sync,
   which merges two copies with merge() below:

     { v: 1, highest: 4, last: '<attempt id>',
       stages: { '3': { stars, bestMs, bestMistakes, done, plays } },
       timed:  { '60': { best, boards, mistakes, plays } } }

   A replay only ever raises stars and lowers bestMs / bestMistakes.

   'bottleRecallRun' — the stage in hand, with the ticks and crosses
   from the last check, so a reload or a phone that goes to sleep does
   not throw away minutes of working-out. Written on every check,
   cleared when the stage ends. Never synced: it is this device's
   unfinished business.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  FF.BottleRecall = FF.BottleRecall || {};

  var KEY = 'bottleRecall';
  var RUN_KEY = 'bottleRecallRun';
  var DURATIONS = ['30', '60', '120'];

  function empty() { return { v: 1, stages: {}, timed: {}, highest: 1 }; }

  function num(n, d) { return typeof n === 'number' && isFinite(n) ? n : d; }

  function minOf(a, b) {
    if (a === null || a === undefined) return b === undefined ? null : b;
    if (b === null || b === undefined) return a;
    return Math.min(a, b);
  }

  function cleanStage(s) {
    s = s && typeof s === 'object' ? s : {};
    return {
      stars: Math.max(0, Math.min(3, num(s.stars, 0) | 0)),
      bestMs: typeof s.bestMs === 'number' && isFinite(s.bestMs) ? s.bestMs : null,
      bestMistakes: typeof s.bestMistakes === 'number' && isFinite(s.bestMistakes) ? s.bestMistakes : null,
      done: !!s.done,
      plays: Math.max(0, num(s.plays, 0) | 0)
    };
  }

  function cleanTimed(t) {
    t = t && typeof t === 'object' ? t : {};
    return {
      best: Math.max(0, num(t.best, 0) | 0),
      boards: Math.max(0, num(t.boards, 0) | 0),
      mistakes: Math.max(0, num(t.mistakes, 0) | 0),
      plays: Math.max(0, num(t.plays, 0) | 0)
    };
  }

  function clean(p) {
    if (!p || typeof p !== 'object' || !p.stages || typeof p.stages !== 'object') return empty();
    var out = { v: 1, stages: {}, timed: {}, highest: Math.max(1, num(p.highest, 1) | 0) };
    Object.keys(p.stages).forEach(function (id) {
      if (/^\d+$/.test(id)) out.stages[id] = cleanStage(p.stages[id]);
    });
    var timed = p.timed && typeof p.timed === 'object' ? p.timed : {};
    DURATIONS.forEach(function (d) { if (timed[d]) out.timed[d] = cleanTimed(timed[d]); });
    if (typeof p.last === 'string') out.last = p.last;
    return out;
  }

  /* One finished stage. `done` false (gave up, walked away) counts as a play only. */
  function record(prog, stageId, result, attemptId) {
    var p = clean(prog);
    if (attemptId && p.last === attemptId) return p;
    var id = String(stageId);
    var s = p.stages[id] || cleanStage(null);
    s.plays += 1;
    if (result && result.done) {
      s.done = true;
      s.stars = Math.max(s.stars, result.stars | 0);
      s.bestMs = minOf(s.bestMs, num(result.ms, null));
      s.bestMistakes = minOf(s.bestMistakes, num(result.mistakes, null));
      p.highest = Math.max(p.highest, (stageId | 0) + 1);
    }
    p.stages[id] = s;
    if (attemptId) p.last = attemptId;
    return p;
  }

  /* One finished timed run. */
  function recordTimed(prog, duration, result, attemptId) {
    var p = clean(prog);
    if (attemptId && p.last === attemptId) return p;
    var key = String(duration);
    if (DURATIONS.indexOf(key) === -1) return p;
    var t = p.timed[key] || cleanTimed(null);
    t.plays += 1;
    t.best = Math.max(t.best, num(result && result.points, 0) | 0);
    t.boards = Math.max(t.boards, num(result && result.boards, 0) | 0);
    t.mistakes = Math.max(t.mistakes, num(result && result.mistakes, 0) | 0);
    p.timed[key] = t;
    if (attemptId) p.last = attemptId;
    return p;
  }

  function merge(a, b) {
    var x = clean(a);
    var y = clean(b);
    var out = { v: 1, stages: {}, timed: {}, highest: Math.max(x.highest, y.highest) };
    Object.keys(x.stages).concat(Object.keys(y.stages)).forEach(function (id) {
      if (out.stages[id]) return;
      var s = x.stages[id];
      var t = y.stages[id];
      if (!s || !t) { out.stages[id] = cleanStage(s || t); return; }
      out.stages[id] = {
        stars: Math.max(s.stars, t.stars),
        bestMs: minOf(s.bestMs, t.bestMs),
        bestMistakes: minOf(s.bestMistakes, t.bestMistakes),
        done: s.done || t.done,
        plays: Math.max(s.plays, t.plays)
      };
    });
    DURATIONS.forEach(function (d) {
      var s = x.timed[d];
      var t = y.timed[d];
      if (!s && !t) return;
      if (!s || !t) { out.timed[d] = cleanTimed(s || t); return; }
      out.timed[d] = {
        best: Math.max(s.best, t.best),
        boards: Math.max(s.boards, t.boards),
        mistakes: Math.max(s.mistakes, t.mistakes),
        plays: Math.max(s.plays, t.plays)
      };
    });
    if (x.last) out.last = x.last;
    return out;
  }

  function same(a, b) {
    var x = clean(a);
    var y = clean(b);
    delete x.last;
    delete y.last;
    return JSON.stringify(x) === JSON.stringify(y);
  }

  function totals(prog) {
    var p = clean(prog);
    var stars = 0;
    var completed = 0;
    Object.keys(p.stages).forEach(function (id) {
      var s = p.stages[id];
      if (s.done) { completed += 1; stars += s.stars; }
    });
    return { stars: stars, completed: completed, highest: p.highest };
  }

  function state(prog, stageId) {
    var p = clean(prog);
    var s = p.stages[String(stageId)];
    if (s && s.done) return 'done';
    if (stageId === 1 || stageId <= p.highest) return 'open';
    return 'locked';
  }

  /* Where "Keep playing" goes: the first open stage not yet done. */
  function next(prog, stageIds) {
    var ids = stageIds || [];
    for (var i = 0; i < ids.length; i++) if (state(prog, ids[i]) === 'open') return ids[i];
    for (var j = ids.length - 1; j >= 0; j--) if (state(prog, ids[j]) !== 'locked') return ids[j];
    return ids[0];
  }

  function load() { return clean(FF.Storage ? FF.Storage.get(KEY, null) : null); }

  function save(prog) { if (FF.Storage) FF.Storage.set(KEY, clean(prog)); }

  /* ---------- the stage in hand ---------- */

  function loadRun() {
    var r = FF.Storage ? FF.Storage.get(RUN_KEY, null) : null;
    if (!r || typeof r !== 'object') return null;
    if (!(r.stage > 0) || !Array.isArray(r.slots)) return null;
    return {
      stage: r.stage | 0,
      slots: r.slots,
      marks: Array.isArray(r.marks) ? r.marks : [],
      mistakes: Math.max(0, num(r.mistakes, 0) | 0),
      ms: Math.max(0, num(r.ms, 0))
    };
  }

  function saveRun(run) { if (FF.Storage) FF.Storage.set(RUN_KEY, run); }

  function clearRun() { if (FF.Storage) FF.Storage.remove(RUN_KEY); }

  FF.BottleRecall.Progress = {
    KEY: KEY,
    RUN_KEY: RUN_KEY,
    empty: empty,
    clean: clean,
    record: record,
    recordTimed: recordTimed,
    merge: merge,
    same: same,
    totals: totals,
    state: state,
    next: next,
    load: load,
    save: save,
    loadRun: loadRun,
    saveRun: saveRun,
    clearRun: clearRun
  };
})();
