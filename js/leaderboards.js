/* ============================================================
   PLAYMONA — leaderboards.js
   Global leaderboards and the "you're in the top 20" moment.

   - Which games count: every game that can be played solo, except
     party and creative games (people judge those). A game opts in
     or out with  leaderboard: true / false  in registerGame, and the
     admin portal can switch one out (config/games/<id>/ranked).
   - Which results count: any solo game by the signed-in account, on
     any settings. Rooms and Game Night do not count. (Challenges still
     need the standard settings, so both players play the same game.)
   - Boards: the daily challenge (daily/<date>) and, per game, this
     week, this month and all time (leaderboards/<game>/s1/week/<week>,
     /s1/month/<YYYY-MM>, /s1/all). Each keeps a player's best score.
     Season 1 (s1) began with the smaller points (no award above 10);
     every row it writes carries v: 2, and the old boards are read-only.
   - All games: lbTotals/s1/<period> adds up each player's bests in
     every game for that period.
   - Placeholder scores (js/lbFill.js) fill empty boards and make way
     as real players join; the admin portal can switch them off.
   - After a counted result, a player in the top N (Site >
     Leaderboards in the admin portal, 20 by default) gets confetti
     and a link to their place on the Leaderboard page.

   FF.Leaderboards.views.leaderboard is the Leaderboard page.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var t = function (k, f, v) {
    if (FF.t) return FF.t(k, f, v);
    return String(f).replace(/\{(\w+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; });
  };
  var icon = function (k) { return FF.Icons.icon(k); };
  var fmt = function (n) { return FF.util.formatNumber(n || 0); };

  var EXCLUDED = ['party', 'creative'];
  var MAX_SCORE = 1000;          // a game's points (no single award is above 10)
  var MAX_TOTAL = 100000;        // the All games board: bests added up
  var SEASON = 's1';
  var PERIODS = ['week', 'month', 'all'];
  // The day the smaller points went live (UTC). From this day on, a daily
  // board row without v: 2 was scored the old way and is left off.
  var SEASON_START_DAY = '2026-11-27';
  var ALL_GAMES = 'all';         // the game picker's "All games" choice
  var TOTALS_SYNC_MS = 6 * 3600 * 1000;

  /* Daily boards from launch day on keep only rows scored the new way. */
  function seasonFiltered(path) {
    var m = /^(daily|wordshiftDaily)\/(\d{4}-\d{2}-\d{2})$/.exec(path || '');
    return !!m && m[2] >= SEASON_START_DAY;
  }
  function seasonRows(path, rows) {
    if (!seasonFiltered(path)) return rows;
    return (rows || []).filter(function (r) { return r && r.v === 2; });
  }
  var BOARD_SIZE = 50;
  var FEATURED_SIZE = 10;
  var REPEAT_DAYS = 14;
  var CELEBRATE_DEFAULT = 20;
  // Shown until the server has counted a week of plays (api/cron.php).
  var DEFAULT_FEATURED = ['familyQuiz', 'guessIt', 'wordScramble', 'quickTap', 'memoryMatch',
    'sortRush', 'letterRush'];

  function utcKey(d) { return (d || new Date()).toISOString().slice(0, 10); }
  function monthKey(d) { return (d || new Date()).toISOString().slice(0, 7); }

  // ISO week (Monday start, UTC): "2026-W45". 29 Dec 2025 is in 2026-W01.
  function weekKey(d) {
    d = d || new Date();
    var day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var dow = day.getUTCDay() || 7;
    day.setUTCDate(day.getUTCDate() + 4 - dow);
    var yearStart = new Date(Date.UTC(day.getUTCFullYear(), 0, 1));
    var week = Math.ceil(((day - yearStart) / 86400000 + 1) / 7);
    return day.getUTCFullYear() + '-W' + (week < 10 ? '0' : '') + week;
  }
  function periodKey(period, d) { return period === 'week' ? weekKey(d) : period === 'month' ? monthKey(d) : ''; }

  // Small string hash (FNV-1a), so a date always picks the same game.
  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function me() {
    var p = (FF.Auth && FF.Auth.profile && FF.Auth.profile()) || {};
    var u = FF.Auth && FF.Auth.user && FF.Auth.user();
    return { uid: u ? u.uid : null, name: p.displayName || t('player', 'Player'), avatar: p.avatar || null };
  }

  function gameName(id) {
    if (id === ALL_GAMES) return t('lbAllGames', 'All games');
    var g = FF.Games.get(id);
    return g ? (FF.t ? FF.t('game_' + id, g.name) : g.name) : id;
  }

  function sortRows(rows) {
    return rows.filter(function (r) { return r && typeof r.score === 'number'; }).sort(function (a, b) {
      return (b.score - a.score) || ((a.ms || 0) - (b.ms || 0)) || ((a.t || 0) - (b.t || 0));
    });
  }

  /* Ranked list: rows [{ key, name, avatar, score, meta }].
     opts: { meta(row), highlight, start (rank of the first row minus 1) } */
  function board(rows, myUid, opts) {
    opts = opts || {};
    var start = opts.start || 0;
    var list = FF.ui.el('ol', { class: 'lb', start: String(start + 1) });
    rows.forEach(function (r, j) {
      var i = start + j;
      var mine = !!myUid && r.key === myUid;
      var li = FF.ui.el('li', { class: 'lb__row' + (mine ? ' is-me' : '') + (i < 3 ? ' lb__row--top' : '') + (mine && opts.highlight ? ' is-highlight' : '') });
      if (mine) li.id = 'lb-me';
      var rank = FF.ui.span('lb__rank');
      if (i < 3) { rank.classList.add('rank-medal', 'rank-medal--' + (i + 1)); rank.appendChild(icon('medal')); rank.appendChild(FF.ui.span('sr-only', String(i + 1))); }
      else rank.textContent = String(i + 1);
      li.appendChild(rank);
      li.appendChild(FF.Players.avatarEl({ name: r.name, avatar: r.avatar }, 'lb__ava'));
      var who = FF.ui.span('lb__name');
      who.appendChild(FF.ui.span('lb__name-text', r.name || t('player', 'Player')));
      if (mine) who.appendChild(FF.ui.span('lb__you', t('you', 'You')));
      li.appendChild(who);
      var meta = opts.meta ? opts.meta(r) : null;
      if (meta) li.appendChild(FF.ui.span('lb__meta', meta));
      li.appendChild(FF.ui.span('lb__score', fmt(r.score)));
      list.appendChild(li);
    });
    return list;
  }

  /* The top three on a bright card: 2, 1, 3 from the left. */
  function podium(rows, myUid) {
    var box = FF.ui.el('div', { class: 'lb-podium', role: 'list', 'aria-label': t('lbTopThree', 'Top three') });
    var order = rows.length >= 3 ? [1, 0, 2] : rows.length === 2 ? [1, 0] : [0];
    order.forEach(function (i) {
      var r = rows[i];
      if (!r) return;
      var mine = !!myUid && r.key === myUid;
      var step = FF.ui.el('div', { class: 'lb-podium__step lb-podium__step--' + (i + 1) + (mine ? ' is-me' : ''), role: 'listitem' });
      if (mine) step.id = 'lb-me';
      step.appendChild(FF.Players.avatarEl({ name: r.name, avatar: r.avatar }, 'lb-podium__face'));
      var name = FF.ui.span('lb-podium__name', r.name || t('player', 'Player'));
      step.appendChild(name);
      if (mine) step.appendChild(FF.ui.span('lb__you', t('you', 'You')));
      step.appendChild(FF.ui.span('lb-podium__pts', fmt(r.score)));
      var block = FF.ui.div('lb-podium__block');
      block.appendChild(FF.ui.el('span', { class: 'lb-podium__place', 'aria-label': t('place', 'Place {n}', { n: i + 1 }) }, String(i + 1)));
      step.appendChild(block);
      box.appendChild(step);
    });
    return box;
  }

  var LB = {
    MAX_SCORE: MAX_SCORE,
    MAX_TOTAL: MAX_TOTAL,
    SEASON: SEASON,
    PERIODS: PERIODS,
    ALL_GAMES: ALL_GAMES,
    SEASON_START_DAY: SEASON_START_DAY,
    seasonRows: seasonRows,
    BOARD_SIZE: BOARD_SIZE,
    DEFAULT_FEATURED: DEFAULT_FEATURED,
    REPEAT_DAYS: REPEAT_DAYS,
    utcKey: utcKey,
    weekKey: weekKey,
    monthKey: monthKey,
    periodKey: periodKey,
    sortRows: sortRows,
    board: board,
    podium: podium,
    gameName: gameName,

    /* ---------- Which games and results count ---------- */

    // The game itself can be on leaderboards (ignores admin switches).
    eligible: function (def) {
      if (!def || def.leaderboard === false) return false;
      if (def.leaderboard === true) return true;
      if (EXCLUDED.indexOf(def.category) !== -1) return false;
      return FF.Games.allowsSolo(def);
    },

    // Eligible, switched on, and not taken off leaderboards in the admin portal.
    active: function (def) {
      if (!this.eligible(def)) return false;
      if (!FF.GameConfig) return true;
      var c = FF.GameConfig.game(def.id);
      return c.enabled !== false && c.ranked !== false;
    },

    games: function () {
      var self = this;
      return FF.Games.all().filter(function (g) { return self.active(g); });
    },

    // The standard settings: what a challenge's two players both play with.
    standard: function () {
      var d = FF.Settings.defaults;
      return { difficulty: d.difficulty, length: d.length, timer: d.timer, clock: 0 };
    },

    // The run moved off the standard settings (the game page's or the game's own setup screen).
    offStandard: function (config) {
      if (!config) return true;
      var s = this.standard();
      if (config.difficulty !== s.difficulty || config.length !== s.length || Number(config.timer) !== s.timer || config.clock) return true;
      return !!config.customRules;
    },

    /* Why this result does not count, or null when it counts. Any settings count. */
    unrankedReason: function (config) {
      if (!config || !config.def) return 'none';
      if (!this.active(config.def)) return 'game';
      if (config.room || config.tournament || config.variation === 'display') return 'mode';
      var scorers = config.scorers || [];
      if (scorers.length !== 1 || !(scorers[0].isMe || scorers[0].id === 'me')) return 'players';
      if (!FF.Cloud || !FF.Cloud.available()) return 'account';
      return null;
    },
    ranked: function (config) { return this.unrankedReason(config) === null; },

    /* A run that can become a friend challenge: solo, on the standard settings, so the friend
       plays exactly the same game. No account needed here; sending one checks the account. */
    challengeable: function (config) {
      var why = this.unrankedReason(config);
      if (why !== null && why !== 'account') return false;
      return !this.offStandard(config);
    },

    // One line for the game details screen, or null for games that never count.
    detailsNote: function (def, config) {
      if (!this.active(def)) return null;
      var why = this.unrankedReason(config);
      if (!why) return t('lbCounts', 'This game counts for the leaderboard.');
      if (why === 'account') return t('lbNeedsAccount', 'Sign up free to get your scores on the leaderboard.');
      return t('lbSoloOnly', 'Solo games count for the leaderboard.');
    },

    /* ---------- Settings from the admin portal ---------- */

    threshold: function () {
      var s = (FF.GameConfig && FF.GameConfig.site().leaderboard) || {};
      var n = Math.round(Number(s.celebrateTop));
      return isFinite(n) && n >= 3 ? Math.min(100, n) : CELEBRATE_DEFAULT;
    },

    // "top 10" up to 10th place, otherwise "top N" (N is the admin's number).
    tier: function (rank, n) {
      n = n || this.threshold();
      if (!rank || rank > n) return 0;
      return rank <= 10 && n > 10 ? 10 : n;
    },

    /* The 10 games with the most plays this week (the server counts them), admin picks first. */
    featured: function () {
      var self = this;
      var pinned = ((FF.GameConfig && FF.GameConfig.site().leaderboard) || {}).pinned || [];
      var load = FF.Cloud && FF.Cloud.shared && FF.Cloud.shared()
        ? FF.Cloud.publicGet('leaderboards/featured').catch(function () { return null; })
        : Promise.resolve(null);
      return load.then(function (list) {
        var out = [];
        function add(id) {
          if (out.length >= FEATURED_SIZE || out.indexOf(id) !== -1) return;
          var def = FF.Games.get(id);
          if (def && self.active(def)) out.push(id);
        }
        pinned.forEach(add);
        (Array.isArray(list) ? list : []).forEach(add);
        DEFAULT_FEATURED.forEach(add);
        self.games().forEach(function (g) { add(g.id); });
        return out;
      });
    },

    /* ---------- The daily challenge's game ---------- */

    /* The same game for a date on every device: not one of `recent`, from `ids`. */
    pickDaily: function (dateKey, ids, recent) {
      var all = ids.slice().sort();
      if (!all.length) return null;
      var fresh = all.filter(function (id) { return (recent || []).indexOf(id) === -1; });
      var pool = fresh.length ? fresh : all;
      return pool[hash('daily|' + dateKey) % pool.length];
    },

    /* How many days back a game may not come again: two weeks, or less when the pool is
       small (2 games alternate, 1 game repeats). */
    repeatDays: function (poolSize) {
      return Math.max(0, Math.min(REPEAT_DAYS, (poolSize || 0) - 1));
    },

    /* Games the daily challenge may pick: on leaderboards, with the admin portal's Daily
       switch on (FF.GameConfig DAILY_DEFAULT until it is set). None on: every active game. */
    dailyPool: function () {
      var all = this.games();
      var pool = all.filter(function (g) { return !FF.GameConfig || FF.GameConfig.game(g.id).daily; });
      return (pool.length ? pool : all).map(function (g) { return g.id; });
    },

    // Games used in the `days` days (REPEAT_DAYS by default) before dateKey, from dailyMeta.
    recentDaily: function (meta, dateKey, days) {
      var out = [];
      var d = new Date(dateKey + 'T00:00:00Z');
      var n = days == null ? REPEAT_DAYS : days;
      for (var i = 1; i <= n; i++) {
        d.setUTCDate(d.getUTCDate() - 1);
        var m = meta && meta[utcKey(d)];
        if (m && m.game) out.push(m.game);
      }
      return out;
    },

    /* Today's game: the server picks it ahead (api/cron.php); if it has not, the first
       device picks with the same rule and saves it once, so everyone agrees. */
    dailyGame: function (dateKey) {
      var self = this;
      var cached = FF.Storage.get('dailyGame', null);
      if (cached && cached.day === dateKey && FF.Games.get(cached.game)) return Promise.resolve(cached.game);
      function keep(id) {
        if (id) FF.Storage.set('dailyGame', { day: dateKey, game: id });
        return id;
      }
      var pool = self.dailyPool();
      if (!FF.Cloud || !FF.Cloud.shared || !FF.Cloud.shared()) {
        return Promise.resolve(self.pickDaily(dateKey, pool, []));
      }
      return FF.Cloud.publicGet('dailyMeta').catch(function () { return null; }).then(function (meta) {
        var saved = meta && meta[dateKey] && meta[dateKey].game;
        if (saved) return keep(saved);
        var pick = self.pickDaily(dateKey, pool, self.recentDaily(meta, dateKey, self.repeatDays(pool.length)));
        if (!pick || !FF.Cloud.available()) return pick;
        return FF.Cloud.transaction('dailyMeta/' + dateKey, function (cur) {
          if (cur && cur.game) return undefined;   // someone saved it first: use theirs
          return { game: pick, by: 'device', t: Date.now() };
        }).then(function (r) {
          return keep((r.value && r.value.game) || pick);
        }, function () {
          // Lost the race to another device, or offline: read what is saved.
          return FF.Cloud.publicGet('dailyMeta/' + dateKey).then(function (m) { return keep((m && m.game) || pick); }, function () { return pick; });
        });
      });
    },

    // What was played on other days (for "Yesterday: ...").
    dailyGameOn: function (dateKey) {
      if (!FF.Cloud || !FF.Cloud.shared || !FF.Cloud.shared()) return Promise.resolve(null);
      return FF.Cloud.publicGet('dailyMeta/' + dateKey).then(function (m) { return (m && m.game) || null; }, function () { return null; });
    },

    /* ---------- Per-game boards ---------- */

    // key: the week ("2026-W48") or month ("2026-12"); today's by default.
    path: function (gameId, period, key) {
      var base = 'leaderboards/' + gameId + '/' + SEASON + '/';
      if (period === 'all') return base + 'all';
      if (period === 'month') return base + 'month/' + (key || monthKey());
      return base + 'week/' + (key || weekKey());
    },

    // The All games board for a period.
    totalsPath: function (period, key) {
      var base = 'lbTotals/' + SEASON + '/';
      if (period === 'all') return base + 'all';
      if (period === 'month') return base + 'month/' + (key || monthKey());
      return base + 'week/' + (key || weekKey());
    },

    // The real rows of a board, best first.
    top: function (path, n) {
      n = n || BOARD_SIZE;
      // A daily board on or after launch day may still hold old-points rows: read extra, then drop them.
      var filtered = seasonFiltered(path);
      return FF.Cloud.top(path, 'score', filtered ? Math.max(100, n * 2) : n).then(function (rows) {
        return sortRows(seasonRows(path, rows || [])).slice(0, n);
      });
    },

    /* What a board is: { kind: 'game' | 'totals' | 'daily', game, period, key } or null. */
    describe: function (path) {
      var m;
      if ((m = /^leaderboards\/([^/]+)\/s1\/(week|month)\/([^/]+)$/.exec(path))) return { kind: 'game', game: m[1], period: m[2], key: m[3] };
      if ((m = /^leaderboards\/([^/]+)\/s1\/all$/.exec(path))) return { kind: 'game', game: m[1], period: 'all', key: '' };
      if ((m = /^lbTotals\/s1\/(week|month)\/([^/]+)$/.exec(path))) return { kind: 'totals', period: m[1], key: m[2] };
      if (/^lbTotals\/s1\/all$/.test(path)) return { kind: 'totals', period: 'all', key: '' };
      if ((m = /^daily\/(\d{4}-\d{2}-\d{2})$/.exec(path))) return { kind: 'daily', period: 'daily', key: m[1] };
      return null;
    },

    /* The board players see: the real rows, with placeholders (js/lbFill.js) filling the rest.
       Resolves the top n, best first. ctx.game names a daily board's game when it is known. */
    rows: function (path, n, ctx) {
      var self = this;
      n = n || BOARD_SIZE;
      ctx = ctx || {};
      return this.top(path, n).then(function (real) {
        var Fill = FF.LbFill;
        var b = self.describe(path);
        if (!Fill || !Fill.enabled() || !b) return real;
        if (b.kind === 'game') return Fill.merge(real, Fill.game(b.game, b.period, b.key, real.length), n);
        if (b.kind === 'totals') return Fill.merge(real, Fill.totals(self.games().map(function (g) { return g.id; }), b.period, b.key, real.length), n);
        var withGame = ctx.game ? Promise.resolve(ctx.game)
          : (real[0] && real[0].game) ? Promise.resolve(real[0].game)
          : self.dailyGameOn(b.key);
        return withGame.then(function (game) {
          return game ? Fill.merge(real, Fill.game(game, 'daily', b.key, real.length), n) : real;
        }, function () { return real; });
      });
    },

    // 1-based place of uid in the top n of a board (placeholders included), or 0.
    rankIn: function (path, uid, n) {
      return this.rows(path, n).then(function (rows) {
        for (var i = 0; i < rows.length; i++) if (rows[i].key === uid) return i + 1;
        return 0;
      });
    },

    /* Adds `delta` to the player's All games total for a period. */
    addTotal: function (period, key, delta) {
      var who = me();
      if (!who.uid || !(delta > 0)) return Promise.resolve();
      var at = this.totalsPath(period, key) + '/' + who.uid;
      return FF.Cloud.get(at).catch(function () { return null; }).then(function (cur) {
        var was = cur && typeof cur.score === 'number' ? cur.score : 0;
        return FF.Cloud.set(at, { name: who.name, avatar: who.avatar, score: Math.min(MAX_TOTAL, was + Math.round(delta)), t: Date.now(), v: 2 });
      }).catch(function () {});
    },

    /* Brings the player's All games totals up to their bests (a best saved before the All games
       board existed, or from another device). At most every few hours on a device. */
    syncTotals: function (force) {
      var self = this;
      var who = me();
      if (!who.uid || !FF.Cloud || !FF.Cloud.available()) return Promise.resolve();
      var mark = FF.Storage.get('lbTotalsSync', null);
      if (!force && mark && mark.uid === who.uid && Date.now() - mark.t < TOTALS_SYNC_MS) return Promise.resolve();
      FF.Storage.set('lbTotalsSync', { uid: who.uid, t: Date.now() });
      var ids = this.games().map(function (g) { return g.id; });
      return Promise.all(PERIODS.map(function (period) {
        var key = periodKey(period);
        return Promise.all(ids.map(function (id) {
          return FF.Cloud.get(self.path(id, period, key) + '/' + who.uid).then(function (r) {
            return r && typeof r.score === 'number' ? r.score : 0;
          }, function () { return 0; });
        })).then(function (scores) {
          var sum = Math.min(MAX_TOTAL, scores.reduce(function (a, b) { return a + b; }, 0));
          if (!sum) return null;
          var at = self.totalsPath(period, key) + '/' + who.uid;
          return FF.Cloud.get(at).catch(function () { return null; }).then(function (cur) {
            if (cur && typeof cur.score === 'number' && cur.score >= sum) return null;
            return FF.Cloud.set(at, { name: who.name, avatar: who.avatar, score: sum, t: Date.now(), v: 2 });
          });
        }).catch(function () { return null; });
      }));
    },

    /* Saves a counted score on the game's week, month and all-time boards when it beats the
       player's best there, and adds the gain to the All games board.
       Resolves [{ period, rank, best }] for each board it improved. */
    submitGame: function (gameId, score) {
      var self = this;
      var who = me();
      score = Math.max(0, Math.min(MAX_SCORE, Math.round(Number(score) || 0)));
      if (!who.uid || !score) return Promise.resolve([]);
      var n = this.threshold();
      var now = new Date();
      var jobs = PERIODS.map(function (period) {
        var key = periodKey(period, now);
        var board = self.path(gameId, period, key);
        var at = board + '/' + who.uid;
        return FF.Cloud.get(at).catch(function () { return null; }).then(function (cur) {
          var was = cur && typeof cur.score === 'number' ? cur.score : 0;
          if (was >= score) return null;
          return FF.Cloud.set(at, { name: who.name, avatar: who.avatar, score: score, t: Date.now(), v: 2 }).then(function () {
            return self.addTotal(period, key, score - was);
          }).then(function () {
            return self.rankIn(board, who.uid, n).then(function (rank) {
              return { period: period, rank: rank, best: score };
            });
          });
        }).catch(function () { return null; });
      });
      return Promise.all(jobs).then(function (r) { return r.filter(Boolean); });
    },

    /* Called by GameFlow.end for every finished game outside rooms. */
    afterGame: function (cur, results) {
      if (!cur || !cur.config || cur.config.daily || !this.ranked(cur.config)) return Promise.resolve([]);
      // A serverScored game (WordShift) puts its own runs on the boards through the server.
      if (cur.def && cur.def.serverScored) return Promise.resolve([]);
      var mine = (results.results || []).filter(function (r) { return r.isMe || r.id === 'me'; })[0] || (results.results || [])[0];
      if (!mine) return Promise.resolve([]);
      var self = this;
      var id = cur.def.id;
      var ORDER = { all: 0, month: 1, week: 2 };
      return this.submitGame(id, mine.points).then(function (places) {
        var lines = places.filter(function (p) { return p.rank; }).sort(function (a, b) { return (ORDER[a.period] || 0) - (ORDER[b.period] || 0); });
        lines.forEach(function (p) { self.remember(id + ':' + p.period, { rank: p.rank, game: id, period: p.period }); });
        // The end screen shows these (FF.EndScreen); no pop-up after a game.
        return lines;
      });
    },

    /* ---------- My placings (for the strip on the Leaderboard page) ---------- */

    remember: function (boardKey, place) {
      var all = FF.Storage.get('lbPlaces', {}) || {};
      all[boardKey] = Object.assign({ t: Date.now(), week: weekKey(), month: monthKey(), day: utcKey() }, place);
      FF.Storage.set('lbPlaces', all);
    },
    places: function () {
      var all = FF.Storage.get('lbPlaces', {}) || {};
      var week = weekKey(), month = monthKey(), day = utcKey();
      return Object.keys(all).map(function (k) { return all[k]; }).filter(function (p) {
        if (p.period === 'week') return p.week === week;
        if (p.period === 'month') return p.month === month;
        if (p.period === 'daily') return p.day === day;
        return true;
      }).sort(function (a, b) { return a.rank - b.rank; });
    },

    /* ---------- The celebration ---------- */

    // The words for one board: "You're in the top 10 globally for Quick Tap this week."
    placeLine: function (p, gameId, n) {
      var tier = this.tier(p.rank, n);
      var game = gameName(gameId);
      if (p.period === 'daily') return t('lbTierDaily', 'You’re in the top {n} globally in today’s daily challenge ({game}).', { n: tier, game: game });
      if (p.period === 'all') return t('lbTierAll', 'You’re in the top {n} globally of all time for {game}.', { n: tier, game: game });
      if (p.period === 'month') return t('lbTierMonth', 'You’re in the top {n} globally for {game} this month.', { n: tier, game: game });
      return t('lbTierWeek', 'You’re in the top {n} globally for {game} this week.', { n: tier, game: game });
    },

    /* opts: { game, places: [{ period, rank }] } — best board first.
       Kept for a future caller: nothing calls it since the end screen took over summary.places,
       and its .lb-celebrate CSS was swept with the rest of the dead rules, so a caller that
       brings it back needs those styles back too. */
    celebrate: function (opts) {
      var self = this;
      var n = this.threshold();
      var first = opts.places[0];
      if (!first || !first.rank) return null;
      var body = FF.ui.div('lb-celebrate');
      var badge = FF.ui.div('lb-celebrate__badge');
      badge.appendChild(icon('trophy'));
      body.appendChild(badge);
      body.appendChild(FF.ui.el('p', { class: 'lb-celebrate__rank' }, t('lbYoureRank', 'You’re #{n} in the world.', { n: first.rank })));
      opts.places.forEach(function (p) {
        body.appendChild(FF.ui.el('p', { class: 'lb-celebrate__line' }, self.placeLine(p, opts.game, n)));
      });
      if (FF.Audio) FF.Audio.play('winner');
      if (FF.Confetti && FF.Settings.get('animations') && !FF.Settings.get('reduceMotion')) {
        FF.Confetti.burst(200);
        if (FF.Confetti.sideCannons) FF.Confetti.sideCannons();
      }
      FF.UI.announce(t('lbYoureRank', 'You’re #{n} in the world.', { n: first.rank }));
      var dlg = FF.UI.dialog({
        title: t('lbCongrats', 'Congratulations!'),
        body: body,
        actions: [
          { label: t('lbNotNow', 'Not now') },
          { label: t('lbSeePosition', 'See my position'), primary: true, icon: 'trophy', onClick: function () {
            var params = { tab: first.period === 'daily' ? 'daily' : 'games', game: opts.game, period: first.period === 'daily' ? 'week' : first.period, highlight: true };
            if (FF.GameFlow && FF.GameFlow.current) FF.GameFlow.close('leaderboard', params);
            else FF.Nav.go('leaderboard', params);
          } }
        ]
      });
      return dlg;
    }
  };

  /* =======================================================
     The Leaderboard page
     ======================================================= */
  var state = { tab: 'daily', game: ALL_GAMES, period: 'week', day: 'today' };

  function coverOf(id) {
    var el = FF.ui.span('lbp-thumb');
    if (!id || id === ALL_GAMES || !FF.Games.get(id)) {
      el.classList.add('lbp-thumb--all');
      el.appendChild(icon('trophy'));
      return el;
    }
    var def = FF.Games.get(id);
    if (FF.Assets && FF.Assets.artUrl) el.style.setProperty('--art', FF.Assets.artUrl('covers', id));
    if (FF.Assets && FF.Assets.wash) el.style.setProperty('--wash', FF.Assets.wash(def.category || 'quiz'));
    return el;
  }

  function guestNote() {
    var n = FF.ui.div('social-note');
    n.appendChild(icon('user'));
    n.appendChild(FF.ui.span('social-note__text', t('lbGuest', 'Create a free account to see the leaderboard and get your name on it.')));
    n.appendChild(FF.UI.button(t('createAccount', 'Create account'), { class: 'btn-sm btn-primary', onClick: function () { FF.App.openAccount('signup'); } }));
    return n;
  }

  function offlineNote() {
    var n = FF.ui.div('social-note');
    n.appendChild(icon('wifi'));
    n.appendChild(FF.ui.span('social-note__text', t('lbOffline', 'The leaderboard could not load. Check your connection and try again.')));
    return n;
  }

  function scrollToMe(holder) {
    var row = holder.querySelector('#lb-me');
    if (row && row.scrollIntoView) setTimeout(function () { try { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { row.scrollIntoView(); } }, 60);
  }

  // A board: a loading row, then the top three on a podium and the rest in a list, or a note.
  function drawBoard(holder, path, opts) {
    FF.ui.clear(holder);
    holder.appendChild(FF.UI.loading(t('loading', 'Loading…')));
    var who = me();
    var ask = (holder._lbAsk = (holder._lbAsk || 0) + 1);   // a newer draw wins over a slow one
    return LB.rows(path, BOARD_SIZE, { game: opts.game }).then(function (rows) {
      if (holder._lbAsk !== ask) return;
      FF.ui.clear(holder);
      if (!rows.length) {
        var empty = FF.ui.div('lb-empty');
        empty.appendChild(icon('trophy'));
        empty.appendChild(FF.ui.el('p', {}, opts.empty));
        holder.appendChild(empty);
        return;
      }
      holder.appendChild(podium(rows.slice(0, 3), who.uid));
      if (rows.length > 3) holder.appendChild(board(rows.slice(3), who.uid, { start: 3, highlight: opts.highlight }));
      var mine = rows.some(function (r) { return r.key === who.uid; });
      if (mine) { if (opts.highlight) scrollToMe(holder); return; }
      FF.Cloud.get(path + '/' + who.uid).then(function (own) {
        if (!own || typeof own.score !== 'number' || holder._lbAsk !== ask) return;
        var you = FF.ui.div('lb-you');
        you.appendChild(FF.Players.avatarEl({ name: who.name, avatar: who.avatar }, 'lb__ava'));
        var text = FF.ui.span('lb-you__text');
        text.appendChild(FF.ui.span('lb-you__label', t('lbYourBest', 'Your best')));
        text.appendChild(FF.ui.span('lb-you__note', t('lbNotTopN', 'Not in the top {n} yet. Keep going!', { n: BOARD_SIZE })));
        you.appendChild(text);
        you.appendChild(FF.ui.span('lb-you__score', fmt(own.score)));
        holder.appendChild(you);
      }).catch(function () {});
    }).catch(function () {
      if (holder._lbAsk !== ask) return;
      FF.ui.clear(holder);
      holder.appendChild(offlineNote());
    });
  }

  function placesStrip() {
    var places = LB.places();
    if (!places.length) return null;
    var strip = FF.ui.el('ul', { class: 'lb-places', 'aria-label': t('lbYourPlaces', 'Your places') });
    places.slice(0, 6).forEach(function (p) {
      var li = FF.ui.el('li', {});
      var b = FF.ui.el('button', { type: 'button', class: 'lb-place' });
      b.appendChild(FF.ui.el('strong', { class: 'lb-place__rank' }, '#' + p.rank));
      var label = p.period === 'daily' ? t('lbDailyToday', 'Daily challenge') : gameName(p.game);
      var when = p.period === 'all' ? t('lbAllTime', 'All time') : p.period === 'month' ? t('lbThisMonth', 'This month') : p.period === 'daily' ? t('today', 'Today') : t('lbThisWeek', 'This week');
      var text = FF.ui.span('lb-place__text');
      text.appendChild(FF.ui.span('lb-place__name', label));
      text.appendChild(FF.ui.span('lb-place__when', when));
      b.appendChild(text);
      b.addEventListener('click', function () {
        FF.Nav.go('leaderboard', { tab: p.period === 'daily' ? 'daily' : 'games', game: p.game, period: p.period === 'daily' ? 'week' : p.period, highlight: true });
      });
      li.appendChild(b);
      strip.appendChild(li);
    });
    return strip;
  }

  /* The game picker: a button that opens a searchable list (a pop-over on wide screens,
     a sheet from the bottom on phones). opts: { value, featured: [ids], onChange(id) } */
  function gamePicker(opts) {
    var value = opts.value || ALL_GAMES;
    var wrap = FF.ui.div('lbp');
    var listId = 'lbp-list-' + Math.floor(Math.random() * 1e6);
    var btn = FF.ui.el('button', { type: 'button', class: 'lbp-btn', 'aria-haspopup': 'listbox', 'aria-expanded': 'false', 'aria-controls': listId });
    var thumbSlot = FF.ui.span('lbp-btn__thumb');
    var text = FF.ui.span('lbp-btn__text');
    text.appendChild(FF.ui.span('lbp-btn__kicker', t('lbGame', 'Game')));
    var name = FF.ui.span('lbp-btn__name', '');
    text.appendChild(name);
    btn.appendChild(thumbSlot);
    btn.appendChild(text);
    var chev = icon('chevron-down');
    if (chev.classList) chev.classList.add('lbp-btn__chev');
    btn.appendChild(chev);
    wrap.appendChild(btn);

    var backdrop = FF.ui.div('lbp-backdrop');
    var panel = FF.ui.el('div', { class: 'lbp-panel', role: 'dialog', 'aria-label': t('lbPickGame', 'Pick a game') });
    var head = FF.ui.div('lbp-panel__head');
    head.appendChild(FF.ui.el('strong', { class: 'lbp-panel__title' }, t('lbPickGame', 'Pick a game')));
    head.appendChild(FF.UI.iconButton('x', t('close', 'Close'), function () { close(true); }, 'lbp-close'));
    panel.appendChild(head);
    var search = FF.ui.el('input', { type: 'search', class: 'input lbp-search', placeholder: t('lbSearchGames', 'Search games'), 'aria-label': t('lbSearchGames', 'Search games'), autocomplete: 'off' });
    panel.appendChild(search);
    var list = FF.ui.el('div', { class: 'lbp-list', role: 'listbox', id: listId, 'aria-label': t('lbGames', 'Games') });
    panel.appendChild(list);
    wrap.appendChild(backdrop);
    wrap.appendChild(panel);

    var all = LB.games().map(function (g) { return g.id; }).sort(function (a, b) { return gameName(a).localeCompare(gameName(b)); });
    var featured = (opts.featured || []).filter(function (id) { return all.indexOf(id) !== -1; }).slice(0, 6);

    function option(id) {
      var o = FF.ui.el('button', { type: 'button', class: 'lbp-opt' + (id === value ? ' is-on' : ''), role: 'option', 'aria-selected': id === value ? 'true' : 'false', 'data-id': id });
      o.appendChild(coverOf(id));
      o.appendChild(FF.ui.span('lbp-opt__name', gameName(id)));
      if (id === value) { var ck = icon('check'); if (ck.classList) ck.classList.add('lbp-opt__check'); o.appendChild(ck); }
      o.addEventListener('click', function () { pick(id); });
      return o;
    }
    function fill(q) {
      FF.ui.clear(list);
      q = (q || '').trim().toLowerCase();
      if (q) {
        var hits = all.filter(function (id) { return gameName(id).toLowerCase().indexOf(q) !== -1; });
        if (gameName(ALL_GAMES).toLowerCase().indexOf(q) !== -1) hits.unshift(ALL_GAMES);
        if (!hits.length) list.appendChild(FF.ui.el('p', { class: 'lbp-none' }, t('lbNoGames', 'No games match.')));
        hits.forEach(function (id) { list.appendChild(option(id)); });
        return;
      }
      list.appendChild(option(ALL_GAMES));
      if (featured.length) {
        list.appendChild(FF.ui.el('p', { class: 'lbp-group' }, t('lbMostPlayedShort', 'Most played')));
        featured.forEach(function (id) { list.appendChild(option(id)); });
      }
      list.appendChild(FF.ui.el('p', { class: 'lbp-group' }, t('lbEveryGame', 'Every game')));
      all.forEach(function (id) { list.appendChild(option(id)); });
    }
    function options() { return Array.prototype.slice.call(list.querySelectorAll('.lbp-opt')); }
    function show() {
      FF.ui.clear(thumbSlot);
      thumbSlot.appendChild(coverOf(value));
      name.textContent = gameName(value);
    }
    function onDoc(e) { if (!wrap.contains(e.target)) close(false); }
    function open() {
      search.value = '';
      fill('');
      wrap.classList.add('is-open');
      btn.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', onDoc, true);
      var phone = window.matchMedia && window.matchMedia('(max-width: 599px)').matches;
      setTimeout(function () {
        var on = list.querySelector('.lbp-opt.is-on');
        if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
        (phone ? (on || options()[0]) : search).focus();
      }, 30);
    }
    function close(refocus) {
      if (!wrap.classList.contains('is-open')) return;
      wrap.classList.remove('is-open');
      btn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onDoc, true);
      if (refocus) btn.focus();
    }
    function pick(id) {
      var changed = id !== value;
      value = id;
      show();
      close(true);
      if (changed && opts.onChange) opts.onChange(id);
    }
    btn.addEventListener('click', function () { if (wrap.classList.contains('is-open')) close(true); else open(); });
    backdrop.addEventListener('click', function () { close(true); });
    search.addEventListener('input', function () { fill(search.value); });
    panel.addEventListener('keydown', function (e) {
      var opts2 = options();
      var at = opts2.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); (opts2[at + 1] || opts2[0] || search).focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (at <= 0) search.focus(); else opts2[at - 1].focus(); }
      else if (e.key === 'Enter' && document.activeElement === search && opts2.length) { e.preventDefault(); pick(opts2[0].getAttribute('data-id')); }
    });
    show();
    return { el: wrap, close: close };
  }

  function dailyTab(box, highlight) {
    var D = FF.Daily;
    var card = FF.ui.div('lb-day');
    var thumb = FF.ui.span('lb-day__thumb');
    var text = FF.ui.div('lb-day__text');
    var kicker = FF.ui.span('lb-day__kicker', '');
    var title = FF.ui.el('strong', { class: 'lb-day__name' }, '');
    text.appendChild(kicker);
    text.appendChild(title);
    card.appendChild(thumb);
    card.appendChild(text);
    var cta = D && !D.played() ? FF.UI.button(t('lbPlayDaily', 'Play'), { class: 'btn-primary lb-day__play', icon: 'play', onClick: function () { D.start(); } }) : null;
    if (cta) card.appendChild(cta);
    box.appendChild(card);
    box.appendChild(FF.UI.segmented({
      label: t('lbWhichDay', 'Which day'), value: state.day,
      options: [{ label: t('today', 'Today'), value: 'today' }, { label: t('yesterday', 'Yesterday'), value: 'yesterday' }],
      onChange: function (v) { state.day = v; draw(false); }
    }));
    var holder = FF.ui.div('social-board lb-board');
    box.appendChild(holder);
    function draw(hl) {
      var d = new Date();
      if (state.day === 'yesterday') d.setUTCDate(d.getUTCDate() - 1);
      var key = utcKey(d);
      kicker.textContent = state.day === 'today' ? t('lbTodaysGame', 'Today’s game') : t('lbYesterdaysGame', 'Yesterday’s game');
      title.textContent = '';
      FF.ui.clear(thumb);
      var gameP = state.day === 'today' ? LB.dailyGame(key) : LB.dailyGameOn(key);
      gameP.then(function (id) {
        title.textContent = id ? gameName(id) : t('lbDailyQuizName', 'Daily quiz');
        FF.ui.clear(thumb);
        thumb.appendChild(coverOf(id));
        var after = state.day === 'today' && D ? D.submit().catch(function () {}) : Promise.resolve();
        return after.then(function () {
          drawBoard(holder, 'daily/' + key, {
            highlight: hl, game: id,
            empty: state.day === 'today' ? t('lbEmpty', 'No scores yet today. Be the first.') : t('lbEmptyDay', 'Nobody played that day.')
          });
        });
      });
    }
    draw(highlight);
  }

  function gamesTab(box, highlight) {
    var holder = FF.ui.div('social-board lb-board');
    var slot = FF.ui.div('lb-pick');
    box.appendChild(slot);
    box.appendChild(FF.UI.segmented({
      label: t('lbPeriod', 'Period'), value: state.period,
      options: [
        { label: t('lbThisWeek', 'This week'), value: 'week' },
        { label: t('lbThisMonth', 'This month'), value: 'month' },
        { label: t('lbAllTime', 'All time'), value: 'all' }
      ],
      onChange: function (v) { state.period = v; draw(false); }
    }));
    box.appendChild(holder);

    function draw(hl) {
      var path = state.game === ALL_GAMES ? LB.totalsPath(state.period) : LB.path(state.game, state.period);
      var empty = state.period === 'week' ? t('lbEmptyWeek', 'No scores this week yet. Be the first.')
        : state.period === 'month' ? t('lbEmptyMonth', 'No scores this month yet. Be the first.')
        : t('lbEmptyAll', 'No scores yet. Be the first.');
      var before = state.game === ALL_GAMES ? LB.syncTotals().catch(function () {}) : Promise.resolve();
      before.then(function () { drawBoard(holder, path, { highlight: hl, empty: empty }); });
    }
    if (state.game !== ALL_GAMES && !FF.Games.get(state.game)) state.game = ALL_GAMES;
    LB.featured().then(function (ids) {
      slot.appendChild(gamePicker({
        value: state.game, featured: ids,
        onChange: function (id) { state.game = id; draw(false); }
      }).el);
      draw(highlight);
    });
  }

  function soonRow() {
    var row = FF.ui.el('section', { class: 'lb-soon', 'aria-label': t('comingSoon', 'Coming soon') });
    [['shield', t('leagues', 'Leagues')], ['trophy', t('tournaments', 'Tournaments')]].forEach(function (s) {
      var c = FF.ui.div('lb-soon__item');
      var ic = FF.ui.span('lb-soon__icon');
      ic.appendChild(icon(s[0]));
      c.appendChild(ic);
      c.appendChild(FF.ui.el('strong', { class: 'lb-soon__title' }, s[1]));
      c.appendChild(FF.ui.span('lb-soon__badge', t('comingSoon', 'Coming soon')));
      row.appendChild(c);
    });
    return row;
  }

  LB.views = {
    leaderboard: function (main, params) {
      params = params || {};
      if (params.tab === 'daily' || params.tab === 'games') state.tab = params.tab;
      if (params.game) state.game = params.game;
      if (PERIODS.indexOf(params.period) !== -1) state.period = params.period;
      if (params.tab === 'daily') state.day = 'today';
      var highlight = !!params.highlight;
      if (FF.App._currentParams) FF.App._currentParams = {};   // a refresh should not scroll again

      main.appendChild(FF.App.pageBanner(t('leaderboards', 'Leaderboards'),
        t('lbLeadShort', 'See how you rank against players everywhere.'),
        FF.Assets.artUrl('ui', 'gamenight')));

      if (!FF.Cloud.available()) { main.appendChild(guestNote()); return; }

      var page = FF.ui.div('lb-page');
      main.appendChild(page);

      var strip = placesStrip();
      if (strip) page.appendChild(strip);

      var tabs = FF.ui.div('lb-tabs');
      tabs.appendChild(FF.UI.segmented({
        label: t('leaderboards', 'Leaderboards'), value: state.tab,
        options: [
          { label: t('lbDailyToday', 'Daily challenge'), value: 'daily', icon: 'calendar' },
          { label: t('lbGames', 'Games'), value: 'games', icon: 'game-controller' }
        ],
        onChange: function (v) { state.tab = v; drawTab(false); }
      }));
      page.appendChild(tabs);
      var box = FF.ui.div('lb-panel');
      page.appendChild(box);
      page.appendChild(soonRow());

      function drawTab(hl) {
        FF.ui.clear(box);
        if (state.tab === 'daily') dailyTab(box, hl);
        else gamesTab(box, hl);
      }
      drawTab(highlight);
    }
  };

  FF.Leaderboards = LB;
})();
