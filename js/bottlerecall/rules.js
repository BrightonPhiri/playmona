/* ============================================================
   PLAYMONA — bottlerecall/rules.js
   Everything Bottle Recall decides, with no DOM in it: what a check
   answers, what a finished stage is worth in stars, what a solved
   board is worth in the timed challenge, and whether a stage config
   is usable at all.

   The one rule that matters: a check answers two numbers for the
   whole drawer and never says which bottle or which slot.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  FF.BottleRecall = FF.BottleRecall || {};

  var TIME_MULT = { three: 1, two: 1.5, one: 2.5 };

  /* Timed challenge: what one solved board pays, on the platform's small scale. */
  var TIMED_BASE = [
    { upTo: 4, points: 5 },
    { upTo: 6, points: 7 },
    { upTo: 99, points: 8 }
  ];
  var TIMED_MAX = 10;        // the platform caps any one award at ten points
  var TIMED_SPEED_BONUS = 2;
  var TIMED_MISTAKE_COST = 1;
  var TIMED_MIN = 1;
  var TIMED_PAR_PER_CHECK = 6;      // seconds a check is expected to take
  var TIMED_FIRST_SLOTS = 3;
  var TIMED_MAX_SLOTS = 7;
  var TIMED_BOARDS_PER_STEP = 2;

  function data() {
    var d = FF.data && FF.data.bottleRecallStages;
    return d && d.stages && d.stages.length ? d.stages : [];
  }

  /* ---------- a check ---------- */

  /* The tray holds exactly the bottles the drawer wants, so every bottle is in
     there somewhere and the only question is where. A check marks each place
     right or wrong:

       marks: true for a bottle in exactly the right place
       right: how many of those there are

     A bottle marked wrong is never said to belong anywhere in particular. */
  function check(answer, guess) {
    var marks = [];
    var right = 0;
    for (var i = 0; i < answer.length; i++) {
      var hit = !!guess[i] && guess[i] === answer[i];
      marks.push(hit);
      if (hit) right++;
    }
    return { right: right, marks: marks, solved: right === answer.length };
  }

  /* ---------- stars ---------- */

  function stars(stage, mistakes, seconds) {
    if (!stage || !stage.stars) return 0;
    var caps = stage.stars;
    var expected = stage.expectedSeconds || 60;
    var order = [['three', 3], ['two', 2], ['one', 1]];
    for (var i = 0; i < order.length; i++) {
      var tier = order[i][0];
      if (mistakes <= caps[tier] && seconds <= expected * TIME_MULT[tier]) return order[i][1];
    }
    return 0;
  }

  /* What the player has to beat for the next star up, for the results screen. */
  function nextStarUp(stage, got) {
    if (!stage || !stage.stars || got >= 3) return null;
    var tier = got === 2 ? 'three' : (got === 1 ? 'two' : 'one');
    return {
      mistakes: stage.stars[tier],
      seconds: Math.round((stage.expectedSeconds || 60) * TIME_MULT[tier])
    };
  }

  /* ---------- stages ---------- */

  function count() { return data().length; }

  function stage(id) {
    var all = data();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function bands() {
    var all = data();
    var out = [];
    var cur = null;
    all.forEach(function (s) {
      if (!cur || cur.band !== s.band) {
        cur = { band: s.band, difficulty: s.difficulty, slots: s.slots, from: s.id, to: s.id };
        out.push(cur);
      } else cur.to = s.id;
    });
    return out;
  }

  /* A stage the game can actually run. Used by the test and before every play. */
  function validate(s) {
    var Lib = FF.BottleRecall.Library;
    if (!s || typeof s.id !== 'number') return 'no id';
    if (!(s.slots > 0)) return 'no slots';
    if (!s.pool || s.pool.length !== s.slots) return 'the tray must hold exactly what the drawer wants';
    if (!s.answer || s.answer.length !== s.slots) return 'answer does not fill the drawer';
    var seen = {};
    var i;
    for (i = 0; i < s.pool.length; i++) {
      if (Lib && !Lib.has(s.pool[i])) return 'unknown bottle ' + s.pool[i];
      if (seen[s.pool[i]]) return 'tray repeats ' + s.pool[i];
      seen[s.pool[i]] = true;
    }
    for (i = 0; i < s.answer.length; i++) {
      if (!seen[s.answer[i]]) return 'answer uses ' + s.answer[i] + ', not in the tray';
    }
    var a = {};
    for (i = 0; i < s.answer.length; i++) {
      if (a[s.answer[i]]) return 'answer repeats ' + s.answer[i];
      a[s.answer[i]] = true;
    }
    if (!s.stars || !(s.stars.three <= s.stars.two && s.stars.two <= s.stars.one)) return 'star thresholds out of order';
    if (!(s.expectedSeconds > 0)) return 'no expected time';
    return null;
  }

  /* ---------- timed challenge ---------- */

  /* Thresholds for a dealt board, taken from whichever stage uses that size,
     so a timed board of six is judged the same way stage 40 is. */
  var sizeCache = null;
  function sizeInfo(slots) {
    if (!sizeCache) {
      sizeCache = {};
      data().forEach(function (s) { if (!sizeCache[s.slots]) sizeCache[s.slots] = s.stars; });
    }
    return sizeCache[slots] || { three: slots, two: slots * 2, one: slots * 3 };
  }

  function timedSlots(solved) {
    var n = TIMED_FIRST_SLOTS + Math.floor(solved / TIMED_BOARDS_PER_STEP);
    return Math.min(TIMED_MAX_SLOTS, n);
  }

  function timedPar(slots) { return sizeInfo(slots).three * TIMED_PAR_PER_CHECK; }

  function timedPoints(slots, mistakes, seconds) {
    var base = 10;
    for (var i = 0; i < TIMED_BASE.length; i++) {
      if (slots <= TIMED_BASE[i].upTo) { base = TIMED_BASE[i].points; break; }
    }
    var over = Math.max(0, mistakes - sizeInfo(slots).three);
    var points = base - over * TIMED_MISTAKE_COST;
    if (seconds <= timedPar(slots)) points += TIMED_SPEED_BONUS;
    return Math.max(TIMED_MIN, Math.min(TIMED_MAX, points));
  }

  /* Deals one timed board from the room/daily seed, never Math.random. */
  function dealBoard(random, solved) {
    var Lib = FF.BottleRecall.Library;
    var slots = timedSlots(solved);
    var bag = random.shuffle ? random.shuffle(Lib.ids.slice()) : Lib.ids.slice();
    var pool = bag.slice(0, slots);
    var order = random.shuffle ? random.shuffle(pool.slice()) : pool.slice();
    return {
      slots: slots,
      pool: pool.slice().sort(),
      answer: order.slice(0, slots),
      stars: sizeInfo(slots),
      expectedSeconds: timedPar(slots)
    };
  }

  FF.BottleRecall.Rules = {
    check: check,
    stars: stars,
    nextStarUp: nextStarUp,
    count: count,
    stage: stage,
    bands: bands,
    validate: validate,
    timedSlots: timedSlots,
    timedPar: timedPar,
    timedPoints: timedPoints,
    dealBoard: dealBoard,
    DURATIONS: [30, 60, 120],
    RANKED_DURATION: 60,
    TIME_MULT: TIME_MULT
  };
})();
