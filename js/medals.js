/* PlayMona — medals (docs/superpowers/specs/2026-12-17-medals-design.md).
   One checker for every medal. Games report facts; this file decides
   which medals they earn. Earned medals live in stats.medals:
     { <id>: { at: ms, step?: 1|2|3, steps?: { 1: ms, 2: ms, 3: ms } } }
   A ladder (bronze, silver, gold) counts as three medals and shares one picture. */
(function () {
  'use strict';
  var FF = window.FF = window.FF || {};

  function n(x) { return typeof x === 'number' && isFinite(x) ? x : 0; }
  function size(o) { return o && typeof o === 'object' ? Object.keys(o).length : 0; }
  function cat(s, k) { return n((s.byCategory || {})[k]); }
  function hour(facts) { return new Date((facts && facts.at) || Date.now()).getHours(); }

  // Ids of the games in the library right now, or null when the registry is not loaded.
  function listedGames() {
    if (!FF.Games || !FF.Games.all) return null;
    return FF.Games.all().map(function (g) { return g.id; });
  }
  function gamesTried(s) {
    var by = s.byGame || {};
    var ids = listedGames();
    if (!ids) return size(by);
    return ids.filter(function (id) { return by[id]; }).length;
  }
  // "Every game" is the library as it is now, and always more than the silver step.
  function everyGame() {
    var ids = listedGames();
    return ids && ids.length > 15 ? ids.length : 30;
  }

  // Games that score every wrong answer with { wrong: true } as well as right ones: only there does
  // "no wrong answers" mean a Perfect Round.
  var PERFECT_GAMES = ['guessWho', 'familyQuiz', 'bibleQuiz', 'bibleWhoAmI', 'bibleVerseRush', 'bibleBooks',
    'guessIt', 'sayWhat', 'logoRush', 'geoSpin', 'whatsMissing', 'numberChallenge'];

  // My row in a game's results: the row marked isMe (rooms, teams) or the one with my id.
  function myRow(rows, meId) {
    return (rows || []).filter(function (r) { return r && (r.isMe || (meId != null && r.id === meId)); })[0] || null;
  }
  // I won: alone on top with points, against at least one other row (the myWins rule).
  function iWon(rows, me) {
    rows = rows || [];
    return !!me && rows.length > 1 && rows[0] === me && n(me.points) > 0 && n(rows[1].points) !== n(me.points);
  }
  function dayBefore(key) {
    var p = key.split('-');
    var d = new Date(+p[0], +p[1] - 1, +p[2], 12);
    d.setDate(d.getDate() - 1);
    return FF.Stats.dayKey(d);
  }

  function M(id, kind, color, iconKey, name, how, more) {
    var m = { id: id, kind: kind, art: id, color: color, iconKey: iconKey,
      name: ['md_' + id, name], how: ['md_' + id + '_how', how] };
    Object.keys(more || {}).forEach(function (k) { m[k] = more[k]; });
    return m;
  }
  function kindMedal(id, kinds, color, iconKey, name, label) {
    return M('kind_' + id, 'explore', color, iconKey, name, 'Play 10 ' + label + ' games.', {
      need: 10, count: function (s) { return kinds.reduce(function (a, k) { return a + cat(s, k); }, 0); }
    });
  }

  var LIST = [
    /* ---------- Coming back (12) ---------- */
    M('welcome', 'back', '#2ec84b', 'sparkle', 'Welcome Aboard', 'Finish your first game.',
      { need: 1, count: function (s) { return n(s.gamesPlayed); } }),
    M('collector', 'back', '#1e7bff', 'game-controller', 'Game Collector', 'Play lots of games.',
      { steps: [10, 50, 200], unit: ['md_unitGames', '{n} games'], count: function (s) { return n(s.gamesPlayed); } }),
    M('onARoll', 'back', '#ff8a1f', 'fire', 'On a Roll', 'Play on days in a row.',
      { steps: [3, 7, 30], unit: ['md_unitDays', '{n} days in a row'], count: function (s) { return n(s.bestDayRun); } }),
    M('levelUp', 'back', '#8b3cf7', 'star', 'Level Up', 'Reach higher levels.',
      { steps: [5, 10, 25], unit: ['md_unitLevel', 'Level {n}'], count: function (s) { return FF.Stats.level(s.xp).level; } }),
    M('earlyBird', 'back', '#ffc83d', 'sun', 'Early Bird', 'Finish a game between 5 and 7 in the morning.',
      { feat: function (f) { var h = hour(f); return h >= 5 && h < 7; } }),
    M('nightOwl', 'back', '#3b4cc0', 'moon', 'Night Owl', 'Finish a game between 10 at night and 3 in the morning.',
      { feat: function (f) { var h = hour(f); return h >= 22 || h < 3; } }),

    /* ---------- Skill (12) ---------- */
    M('winner', 'skill', '#f59e0b', 'trophy', 'Winner', 'Win games against other players.',
      { steps: [1, 10, 50], unit: ['md_unitWins', '{n} wins'], count: function (s) { return n(s.myWins); } }),
    M('hotStreak', 'skill', '#ef4444', 'fire', 'Hot Streak', 'Get answers right in a row in one game.',
      { steps: [5, 10, 20], unit: ['md_unitStreak', '{n} in a row'], count: function (s) { return n(s.myBestStreak); } }),
    M('fastest', 'skill', '#eab308', 'lightning', 'Fastest Finger', 'Give a right answer in under 1 second.',
      // Rows keep the fastest right answer in seconds. Reaction games time taps, not answers.
      { feat: function (f) { return !!f.me && f.kind !== 'reaction' && n(f.me.fastest) > 0 && f.me.fastest < 1; } }),
    M('perfect', 'skill', '#10b981', 'target', 'Perfect Round', 'Finish a game with no wrong answers.',
      { feat: function (f) { return !!f.me && PERFECT_GAMES.indexOf(f.gameId) !== -1 && n(f.me.wrong) === 0 && n(f.me.correct) >= 5; } }),
    M('wordMaster', 'skill', '#8b5cf6', 'text-aa', 'Word Master', 'Find 15 words in one game.',
      { feat: function (f) { return !!f.me && n(f.me.words) >= 15; } }),
    M('brainBox', 'skill', '#3b82f6', 'brain', 'Brain Box', 'Get 10 quiz answers right in one game.',
      { feat: function (f) { return !!f.me && (f.kind === 'quiz' || f.kind === 'bible') && n(f.me.correct) >= 10; } }),
    M('topTen', 'skill', '#06b6d4', 'list-numbers', 'Top Ten', 'Get into the top 10 of a leaderboard.',
      { need: 1, count: function (s) { return s.bestBoardRank > 0 && s.bestBoardRank <= 10 ? 1 : 0; } }),
    M('numberOne', 'skill', '#f5b301', 'medal', 'Number One', 'Top a leaderboard.',
      { need: 1, count: function (s) { return s.bestBoardRank === 1 ? 1 : 0; } }),

    /* ---------- Exploring (13) ---------- */
    M('curious', 'explore', '#14b8a6', 'magnifying-glass', 'Curious', 'Try different games.',
      { steps: [5, 15, 'all'], unit: ['md_unitTried', '{n} games tried'], count: gamesTried }),
    kindMedal('words', ['word', 'words'], '#8b5cf6', 'text-aa', 'Word Wizard', 'word'),
    kindMedal('quiz', ['quiz'], '#3b82f6', 'question', 'Quiz Whiz', 'quiz'),
    kindMedal('memory', ['memory'], '#f97316', 'cards', 'Memory Keeper', 'memory'),
    kindMedal('numbers', ['numbers'], '#06b6d4', 'calculator', 'Number Cruncher', 'number'),
    kindMedal('reaction', ['reaction'], '#ef4444', 'hand-tap', 'Quick Reflexes', 'reaction'),
    kindMedal('visual', ['visual'], '#10b981', 'eye', 'Sharp Eyes', 'picture'),
    kindMedal('bible', ['bible'], '#9333ea', 'heart', 'Bible Scholar', 'Bible'),
    kindMedal('world', ['world'], '#14b8a6', 'globe-hemisphere-west', 'Globe Trotter', 'world'),
    kindMedal('party', ['party'], '#eab308', 'confetti', 'Party Starter', 'party'),
    kindMedal('creative', ['creative'], '#ec4899', 'paint-brush', 'Creative Genius', 'creative'),

    /* ---------- Playing with others (13) ---------- */
    M('rooms', 'others', '#1e7bff', 'users-three', 'Room Regular', 'Finish games in online rooms.',
      { steps: [1, 10, 50], unit: ['md_unitRooms', '{n} room games'], count: function (s) { return n(s.roomGames); } }),
    M('host', 'others', '#8b3cf7', 'house', 'Host', 'Finish a game in a room you host.',
      { need: 1, count: function (s) { return n(s.hostedGames); } }),
    M('liveWinner', 'others', '#ff2f8f', 'globe', 'Live Winner', 'Win a Live match.',
      { need: 1, count: function (s) { return n(s.liveWins); } }),
    M('challenger', 'others', '#ff8a1f', 'flag', 'Challenger', 'Send a challenge.',
      { need: 1, count: function (s) { return n(s.challengesSent); } }),
    M('goldenTicket', 'others', '#f5b301', 'star', 'Golden Ticket', 'Play a challenge a friend sent you.',
      { need: 1, count: function (s) { return n(s.challengesPlayed); } }),
    M('challengeBeaten', 'others', '#2ec84b', 'trophy', 'Challenge Beaten', "Beat the score on a friend's challenge.",
      { need: 1, count: function (s) { return n(s.challengesBeaten); } }),
    M('daily', 'others', '#19c3f0', 'timer', 'Daily Player', 'Play the daily game on different days.',
      { steps: [1, 7, 30], unit: ['md_unitDaily', '{n} daily games'], count: function (s) { return size(s.dailyDone); } }),
    M('champion', 'others', '#f59e0b', 'crown', 'Game Night Champion', 'Win a full Game Night.',
      { feat: function (f) { return !!f.gameNight && !!f.won; } }),
    M('partyTime', 'others', '#ff2f8f', 'confetti', 'Party Time', 'Play a game at a Celebration.',
      { need: 1, count: function (s) { return n(s.celebrationGames); } })
  ];

  var BY_ID = {};
  LIST.forEach(function (m) { BY_ID[m.id] = m; });

  // The 11 medals from before December 2026: [new id, ladder step or null].
  var OLD_IDS = {
    firstWin: ['winner', 1], tenGames: ['collector', 1], streak5: ['hotStreak', 1], streak10: ['hotStreak', 2],
    fastest: ['fastest', null], wordMaster: ['wordMaster', null], brainBox: ['brainBox', null],
    explorer: ['kind_world', null], creative: ['kind_creative', null], perfect: ['perfect', null], champion: ['champion', null]
  };

  // Gives medal id (up to step, for a ladder) dated at, keeping anything already there.
  function give(s, id, step, at) {
    var have = s.medals[id];
    if (!step) { if (!have) s.medals[id] = { at: at }; return; }
    var rec = have || { at: at, step: 0, steps: {} };
    rec.steps = rec.steps || {};
    for (var i = n(rec.step) + 1; i <= step; i++) rec.steps[i] = at;
    rec.step = Math.max(n(rec.step), step);
    s.medals[id] = rec;
  }

  // One medal from two devices: the highest step and the earliest date of each step.
  function joinMedal(x, y) {
    if (!x) return y;
    if (!y) return x;
    var out = { at: Math.min(n(x.at), n(y.at)) };
    if (x.step || y.step) {
      out.step = Math.max(n(x.step), n(y.step));
      out.steps = {};
      var sx = x.steps || {}, sy = y.steps || {};
      Object.keys(Object.assign({}, sx, sy)).sort().forEach(function (k) {
        out.steps[k] = sx[k] == null ? sy[k] : sy[k] == null ? sx[k] : Math.min(sx[k], sy[k]);
      });
    }
    return out;
  }

  // Medal counters that only ever grow (kept at the higher value when two devices sync).
  var MAX_KEYS = ['bestDayRun', 'roomGames', 'hostedGames', 'liveWins', 'challengesSent', 'challengesPlayed',
    'challengesBeaten', 'celebrationGames', 'myBestStreak'];

  // JSON with sorted keys, for comparing two copies.
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  }

  // Counts one event outside a game on the stats. False when the event is unknown.
  var EVENT_COUNTERS = { challengeSent: 'challengesSent', challengePlayed: 'challengesPlayed',
    challengeBeaten: 'challengesBeaten', celebrationGame: 'celebrationGames' };
  function bump(event, data) {
    var s = FF.Stats.get();
    if (EVENT_COUNTERS[event]) {
      s[EVENT_COUNTERS[event]] = n(s[EVENT_COUNTERS[event]]) + 1;
    } else if (event === 'boardPlace') {
      var r = data && data.rank;
      if (!(r > 0)) return false;
      if (!s.bestBoardRank || r < s.bestBoardRank) s.bestBoardRank = r;
    } else {
      return false;
    }
    FF.Stats.save(s);
    return true;
  }

  function stepsOf(m) { return m.steps.map(function (x) { return x === 'all' ? everyGame() : x; }); }

  function reachedStep(m, s) {
    var v = m.count(s);
    var reached = 0;
    stepsOf(m).forEach(function (target, i) { if (v >= target) reached = i + 1; });
    return reached;
  }

  FF.Medals = {
    KINDS: ['back', 'skill', 'explore', 'others'],
    LIST: LIST,
    PERFECT_GAMES: PERFECT_GAMES,

    find: function (id) { return BY_ID[id] || null; },
    stepsOf: stepsOf,

    earned: function () { return FF.Stats.get().medals || {}; },

    // Gives every medal the stats (and this game's facts, when given) now qualify for.
    // Returns one { id, step } per medal that is new, at its highest new step.
    check: function (facts) {
      var s = FF.Stats.get();
      s.medals = s.medals || {};
      var at = (facts && facts.at) || Date.now();
      var out = [];
      LIST.forEach(function (m) {
        var have = s.medals[m.id];
        if (m.steps) {
          var reached = reachedStep(m, s);
          var cur = have ? n(have.step) : 0;
          if (reached <= cur) return;
          var rec = have || { at: at, step: 0, steps: {} };
          rec.steps = rec.steps || {};
          for (var i = cur + 1; i <= reached; i++) rec.steps[i] = at;
          rec.step = reached;
          s.medals[m.id] = rec;
          out.push({ id: m.id, step: reached });
          return;
        }
        if (have) return;
        var ok = m.count ? m.count(s) >= (m.need || 1) : !!(facts && m.feat && m.feat(facts, s));
        if (!ok) return;
        s.medals[m.id] = { at: at };
        out.push({ id: m.id, step: null });
      });
      if (out.length) FF.Stats.save(s);
      return out;
    },

    /* One finished game, after FF.Stats.recordGamePlayed / recordResult have saved.
       facts = { gameId, kind, at, room, host, live, daily, celebration, gameNight, results, meId }.
       Bumps the medal counters, then checks every medal. */
    recordGame: function (facts) {
      // A synced copy that was never converted (a new phone) is converted first, quietly.
      this.migrate();
      facts = Object.assign({}, facts || {});
      facts.at = facts.at || Date.now();
      var rows = facts.results || [];
      facts.me = myRow(rows, facts.meId);
      facts.won = iWon(rows, facts.me);
      var s = FF.Stats.get();
      if (facts.gameId && !facts.gameNight) {
        s.byGame = s.byGame || {};
        s.byGame[facts.gameId] = n(s.byGame[facts.gameId]) + 1;
      }
      var today = FF.Stats.dayKey(new Date(facts.at));
      if (s.lastDay !== today) {
        s.dayRunNow = s.lastDay && s.lastDay === dayBefore(today) ? n(s.dayRunNow) + 1 : 1;
        s.lastDay = today;
        s.bestDayRun = Math.max(n(s.bestDayRun), s.dayRunNow);
      }
      if (facts.room) s.roomGames = n(s.roomGames) + 1;
      if (facts.room && facts.host) s.hostedGames = n(s.hostedGames) + 1;
      if (facts.live && facts.won) s.liveWins = n(s.liveWins) + 1;
      if (facts.daily) { s.dailyDone = s.dailyDone || {}; s.dailyDone[facts.daily] = 1; }
      if (facts.celebration) s.celebrationGames = n(s.celebrationGames) + 1;
      if (facts.me) s.myBestStreak = Math.max(n(s.myBestStreak), n(facts.me.bestStreak));
      FF.Stats.save(s);
      return this.check(facts);
    },

    /* Something outside a game that can earn a medal:
       challengeSent, challengePlayed, challengeBeaten, celebrationGame, boardPlace { rank }.
       Shows the top banner for anything new (js/medalsUI.js) and returns the new medals. */
    note: function (event, data) {
      this.migrate();
      if (!bump(event, data)) return [];
      var got = this.check();
      if (got.length && FF.MedalsUI && FF.MedalsUI.banner) FF.MedalsUI.banner(got);
      return got;
    },

    // Celebration phone games (event.html, no FF.Stats there) leave notes in the device key
    // medalInbox; the app turns them into medals for whoever is signed in here.
    drainInbox: function () {
      if (!FF.Storage) return [];
      var list = FF.Storage.get('medalInbox', []) || [];
      if (!list.length) return [];
      this.migrate();
      FF.Storage.set('medalInbox', []);
      var any = false;
      list.forEach(function (e) { if (e && e.type === 'celebrationGame' && bump('celebrationGame')) any = true; });
      if (!any) return [];
      var got = this.check();
      if (got.length && FF.MedalsUI && FF.MedalsUI.banner) FF.MedalsUI.banner(got);
      return got;
    },

    // Rooms this phone entered through Live match (the last 20): games there count as Live.
    markLiveRoom: function (code) {
      if (!code || !FF.Storage) return;
      var list = (FF.Storage.get('liveRooms', []) || []).filter(function (c) { return c !== code; });
      list.push(String(code));
      FF.Storage.set('liveRooms', list.slice(-20));
    },
    isLiveRoom: function (code) {
      if (!code || !FF.Storage) return false;
      return (FF.Storage.get('liveRooms', []) || []).indexOf(String(code)) !== -1;
    },

    /* Once per account (flag medalsV1, like FF.PointsV2): old medal ids carry over (date 0 =
       "before December 2026"), days-in-a-row and daily games are read from saved history, and
       every medal the stats already qualify for is given. Quiet: nothing is shown. */
    migrate: function () {
      if (!FF.Stats) return false;
      var s = FF.Stats.get();
      // The flag lives in stats, so it syncs: a new phone converts the server copy's old medals.
      if (s.medalsV1) return false;
      s.medals = s.medals || {};
      (s.achievements || []).forEach(function (old) {
        var to = OLD_IDS[old];
        if (to) give(s, to[0], to[1], 0);
      });
      var days = Object.keys(s.daily || {}).filter(function (k) { return s.daily[k]; }).sort();
      var run = 0, prev = null;
      days.forEach(function (k) {
        run = prev && dayBefore(k) === prev ? run + 1 : 1;
        prev = k;
        s.bestDayRun = Math.max(n(s.bestDayRun), run);
      });
      if (prev && !s.lastDay) { s.lastDay = prev; s.dayRunNow = run; }
      var log = FF.Storage.get('dailyLog', {}) || {};
      s.dailyDone = s.dailyDone || {};
      Object.keys(log).forEach(function (k) { s.dailyDone[k] = 1; });
      s.medalsV1 = true;
      FF.Stats.save(s);
      this.check();
      return true;
    },

    /* Sync: the copy with more games played wins for every stat, and the medals of both
       copies are combined (highest step, earliest date), so no device loses a medal. */
    mergeStats: function (local, remote) {
      if (!local || typeof local !== 'object') return remote;
      if (!remote || typeof remote !== 'object') return local;
      // "Reset stats" clears every device: the copy reset last wins outright.
      if (n(local.resetAt) !== n(remote.resetAt)) return n(local.resetAt) > n(remote.resetAt) ? local : remote;
      // Equal counts: this device's copy, which may hold a migration the server has not seen yet.
      var base = n(remote.gamesPlayed) > n(local.gamesPlayed) ? remote : local;
      var out = Object.assign({}, base);
      // Medal counters only grow, so both devices' progress is kept.
      MAX_KEYS.forEach(function (k) {
        if (k in local || k in remote) out[k] = Math.max(n(local[k]), n(remote[k]));
      });
      ['dailyDone', 'byGame'].forEach(function (k) {
        if (!local[k] && !remote[k]) return;
        var a = local[k] || {}, b = remote[k] || {}, o = {};
        Object.keys(Object.assign({}, a, b)).sort().forEach(function (id) { o[id] = Math.max(n(a[id]), n(b[id])); });
        out[k] = o;
      });
      var ranks = [local.bestBoardRank, remote.bestBoardRank].filter(function (r) { return r > 0; });
      if (ranks.length) out.bestBoardRank = Math.min.apply(null, ranks);
      var later = String(remote.lastDay || '') > String(local.lastDay || '') ? remote : local;
      if (later.lastDay) { out.lastDay = later.lastDay; out.dayRunNow = n(later.dayRunNow); }
      var a = local.medals || {}, b = remote.medals || {};
      var medals = {};
      Object.keys(Object.assign({}, a, b)).sort().forEach(function (id) {
        medals[id] = joinMedal(a[id], b[id]);
      });
      out.medals = medals;
      return out;
    },
    // Same content, whatever order the keys were added in.
    sameStats: function (x, y) { return stable(x) === stable(y); },

    // How far along a medal is: { step: 0..3, value, target } (target null when done or a one-off).
    progress: function (id) {
      var m = BY_ID[id];
      var s = FF.Stats.get();
      var have = (s.medals || {})[id];
      if (!m) return { step: 0, value: 0, target: null };
      if (m.steps) {
        var step = have ? n(have.step) : 0;
        var st = stepsOf(m);
        return { step: step, value: m.count(s), target: step < st.length ? st[step] : null };
      }
      if (m.count) return { step: have ? 1 : 0, value: m.count(s), target: have ? null : (m.need || 1) };
      return { step: have ? 1 : 0, value: have ? 1 : 0, target: null };
    },

    // Medals earned and the most there are, a ladder counting as three.
    total: function () {
      var e = this.earned();
      var max = 0, got = 0;
      LIST.forEach(function (m) {
        max += m.steps ? m.steps.length : 1;
        if (e[m.id]) got += m.steps ? n(e[m.id].step) : 1;
      });
      return { earned: got, max: max };
    }
  };
})();
