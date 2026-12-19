/* ============================================================
   PLAYMONA — lbFill.js
   Placeholder scores, so a new player never opens an empty board.

   - Made on the device from a fixed seed, never saved: every phone
     shows the same names and scores for a board, and switching them
     off (admin portal: Daily & leaderboards > Placeholder scores)
     removes them everywhere at once.
   - Each game has its own crowd of 20 to 100 people. A placeholder's
     score is always below 70% of what a strong run of that game is
     worth (BEST below), so a good real player beats them all.
   - They make way: every real player on a board pushes one out, in a
     fixed order, until none are left.
   - The same made-up person keeps one name and picture everywhere; the
     All games board adds up their best 2 (week), 3 (month) or 4 games.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var CAP = 0.7;           // never at or above 70% of a game's best run
  var MIN_CROWD = 20;
  var MAX_CROWD = 100;
  var LATE = 9e15;         // their time: a real player with the same score ranks first

  /* About what a very strong standard run of each game scores (Season 1 points). Placeholders stay
     under 70% of this. A game missing here uses DEFAULT_BEST. */
  var BEST = {
    bibleQuiz: 180, bibleWhoAmI: 140, bibleVerseRush: 180, bibleBooks: 160,
    letterRush: 150, memoryMatch: 60, whatsMissing: 150, rememberSequence: 60, blinkRemember: 120,
    numberChallenge: 150, numberRush: 80,
    pictureRush: 100, spotDifference: 100, hiddenObject: 90, sortRush: 120,
    guessWho: 100, familyQuiz: 150, quickTap: 100,
    guessIt: 200, geoSpin: 200, logoRush: 200, sketchBack: 80, sayWhat: 200, wordShift: 25,
    bottleRecall: 100,
    wordScramble: 100, stacoend: 150, wordChain: 80, miniCrossword: 40
  };
  var DEFAULT_BEST = 100;

  /* Display names: a mix of the names and styles real players pick. */
  var NAMES = ('Tendai,Rudo,Kuda,Chipo,Tatenda,Nyasha,Farai,Tafadzwa,Rumbi,Tino,Simba,Anesu,Ruvimbo,Tanaka,Kudzai,' +
    'Vimbai,Panashe,Takudzwa,Ropafadzo,Shamiso,Tapiwa,Munashe,Nokutenda,Fadzai,Blessing,Precious,Memory,Gift,' +
    'Thandi,Sipho,Lerato,Thabo,Zanele,Bongani,Naledi,Ayanda,Lindiwe,Musa,Nomsa,Kagiso,Palesa,Zodwa,' +
    'Amara,Chidi,Ngozi,Emeka,Ifeoma,Tunde,Yemi,Funmi,Seun,Bisi,Kemi,Dayo,Ada,Obinna,' +
    'Wanjiru,Kamau,Achieng,Otieno,Njeri,Baraka,Zawadi,Juma,Amani,Neema,Imani,Kofi,Ama,Kwame,Abena,Yaw,Akosua,' +
    'Mulenga,Chanda,Bwalya,Mwila,Thoko,Chikondi,Kondwani,Mphatso,Tiwonge,Grace,Faith,Hope,Joy,Mercy,Patience,' +
    'Emma,Olivia,Ava,Sophia,Mia,Amelia,Ella,Chloe,Lily,Grace,Hannah,Zoe,Ruby,Isla,Freya,Evie,Poppy,' +
    'Liam,Noah,Oliver,Elijah,James,Lucas,Mason,Ethan,Leo,Jack,Henry,Theo,Oscar,Arthur,Finn,Max,Sam,Ben,' +
    'Daniel,David,Joshua,Caleb,Nathan,Isaac,Gabriel,Samuel,Michael,Joseph,Ruth,Esther,Naomi,Miriam,Deborah,Sarah,Rebecca,' +
    'Priya,Aarav,Ananya,Rohan,Kavya,Arjun,Meera,Ishaan,Diya,Vikram,Mei,Wei,Jun,Hana,Yuki,Kenji,Sora,Min,Ji-woo,' +
    'Sofia,Mateo,Lucia,Diego,Valentina,Carlos,Camila,Javier,Isabela,Luis,Ana,Pedro,Maria,Joao,Ines,' +
    'Fatima,Omar,Layla,Yusuf,Aisha,Zain,Noor,Hamza,Mariam,Ali,Sara,Karim,Leila,Rami,' +
    'Nana,Gogo,Uncle T,Auntie Bee,Mama Rudo,Baba Tino,Granny Liz,Coach Mike,Teacher Ann,Pastor Joe').split(',');
  var TAGS = ['', '', '', '', ' M.', ' K.', ' T.', ' S.', ' N.', ' D.', ' C.', ' B.', ' R.', ' J.', ' P.', ' Z.'];
  var STYLES = [
    function (n, tag) { return n + tag; },
    function (n, tag) { return n + tag; },
    function (n, tag) { return n + tag; },
    function (n, tag, r) { return n + (10 + Math.floor(r * 89)); },
    function (n, tag, r) { return n + (r < 0.5 ? '_plays' : '_zw'); },
    function (n, tag, r) { return n + ' ' + 'ABCDEFGHJKLMNPRSTWZ'.charAt(Math.floor(r * 19)) + '.'; }
  ];
  var PEOPLE = 400;

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // Small seeded generator (mulberry32): the same seed gives the same numbers on every device.
  function rng(seed) {
    var a = hash(String(seed));
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(list, seed) {
    var r = rng(seed), out = list.slice();
    for (var i = out.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var x = out[i]; out[i] = out[j]; out[j] = x; }
    return out;
  }

  var avatarIds = null;
  function avatars() {
    if (avatarIds) return avatarIds;
    var list = FF.AVATAR_LIST || [];
    avatarIds = (Array.isArray(list) ? list : []).map(function (a) { return a && (a.id || a); }).filter(function (id) { return typeof id === 'string'; });
    return avatarIds;
  }

  // Person n (0..PEOPLE-1): always the same name and picture.
  var people = {};
  function person(n) {
    if (people[n]) return people[n];
    var r = rng('person|' + n);
    var base = NAMES[Math.floor(r() * NAMES.length)];
    var tag = TAGS[Math.floor(r() * TAGS.length)];
    var style = /\s/.test(base) ? function (x) { return x; } : STYLES[Math.floor(r() * STYLES.length)];   // 'Uncle T' stays as it is
    var ids = avatars();
    var p = { n: n, name: style(base, tag, r()).slice(0, 24), avatar: ids.length ? ids[Math.floor(r() * ids.length)] : null };
    people[n] = p;
    return p;
  }

  function best(gameId) { return BEST[gameId] || DEFAULT_BEST; }
  function crowd(seed) { return MIN_CROWD + (hash('crowd|' + seed) % (MAX_CROWD - MIN_CROWD + 1)); }

  // A share of the best run, under CAP: most land in the middle, a few low, a few near the cap.
  function share(r) {
    var u = (r() + r() + r()) / 3;            // bell-ish, 0..1
    return 0.06 + u * (CAP - 0.07);           // 0.06 .. 0.69
  }
  function capScore(gameId, x) {
    var top = Math.ceil(best(gameId) * CAP) - 1;   // strictly below 70%
    return Math.max(1, Math.min(top, Math.floor(x)));
  }

  /* A game's all-time crowd: [{ n, score }] for 20 to 100 people, best first. */
  var crowds = {};
  function gameCrowd(gameId) {
    if (crowds[gameId]) return crowds[gameId];
    var size = crowd(gameId);
    var r = rng('all|' + gameId);
    var who = shuffled(range(PEOPLE), 'pick|' + gameId).slice(0, size);
    var list = who.map(function (n) { return { n: n, score: capScore(gameId, best(gameId) * share(r)) }; });
    crowds[gameId] = list.sort(function (a, b) { return b.score - a.score; });
    return crowds[gameId];
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }

  /* One board's placeholders before any make way: [{ n, score }].
     period: 'all' | 'month' (key YYYY-MM) | 'week' (key YYYY-Www) | 'daily' (key YYYY-MM-DD). */
  function crowdFor(gameId, period, key) {
    if (period === 'daily') {
      var size = crowd('daily|' + key);
      var r = rng('daily|' + key + '|' + gameId);
      var who = shuffled(range(PEOPLE), 'dpick|' + key).slice(0, size);
      return who.map(function (n) { return { n: n, score: capScore(gameId, best(gameId) * share(r)) }; });
    }
    var all = gameCrowd(gameId);
    if (period === 'all') return all;
    // Fewer people play in a week or a month, and their best there is at most their all-time best.
    var part = period === 'week' ? 0.5 : 0.75;
    var keep = Math.max(MIN_CROWD, Math.round(all.length * part));
    var rp = rng(period + '|' + key + '|' + gameId);
    return shuffled(all, period + '|' + key + '|' + gameId).slice(0, Math.min(all.length, keep)).map(function (p) {
      var low = period === 'week' ? 0.55 : 0.75;
      return { n: p.n, score: Math.max(1, Math.floor(p.score * (low + rp() * (1 - low)))) };
    });
  }

  /* Placeholders left after `real` real players took their places: the crowd loses people in a
     fixed order (not just the weakest), so the board keeps its spread. */
  function makeWay(list, real, seed) {
    var drop = Math.max(0, Math.min(list.length, real || 0));
    if (!drop) return list.slice();
    var gone = {};
    shuffled(list.map(function (p) { return p.n; }), 'way|' + seed).slice(0, drop).forEach(function (n) { gone[n] = true; });
    return list.filter(function (p) { return !gone[p.n]; });
  }

  function rows(list) {
    return list.map(function (p) {
      var who = person(p.n);
      return { key: 'ph:' + p.n, name: who.name, avatar: who.avatar, score: p.score, t: LATE, placeholder: true };
    });
  }

  var Fill = {
    CAP: CAP,
    BEST: BEST,
    MIN_CROWD: MIN_CROWD,
    MAX_CROWD: MAX_CROWD,

    // Switched on unless the admin portal turned them off.
    enabled: function () {
      var s = (FF.GameConfig && FF.GameConfig.site && FF.GameConfig.site().leaderboard) || {};
      return s.placeholders !== false;
    },

    best: best,
    person: person,

    /* Placeholder rows for one game board. real: how many real players are on it. */
    game: function (gameId, period, key, real) {
      if (!gameId) return [];
      var seed = gameId + '|' + period + '|' + (key || '');
      return rows(makeWay(crowdFor(gameId, period, key), real, seed));
    },

    /* The All games board: each made-up person's best few game scores added up for the period. */
    totals: function (gameIds, period, key, real) {
      // Only each person's best few games count, so a new player who plays a handful can reach the board.
      var few = period === 'week' ? 2 : period === 'month' ? 3 : 4;
      var byPerson = {};
      (gameIds || []).forEach(function (id) {
        crowdFor(id, period, key).forEach(function (p) { (byPerson[p.n] = byPerson[p.n] || []).push(p.score); });
      });
      var sum = {};
      Object.keys(byPerson).forEach(function (n) {
        sum[n] = byPerson[n].sort(function (a, b) { return b - a; }).slice(0, few).reduce(function (a, b) { return a + b; }, 0);
      });
      // A crowd of 20 to 100 picked at random (not the strongest), so the board has a natural spread.
      var list = shuffled(Object.keys(sum).sort(), 'tpick|' + period + '|' + (key || ''))
        .slice(0, crowd('total|' + period + '|' + (key || '')))
        .map(function (n) { return { n: Number(n), score: sum[n] }; })
        .sort(function (a, b) { return b.score - a.score; });
      return rows(makeWay(list, real, 'total|' + period + '|' + (key || '')));
    },

    /* Real rows plus placeholders, best first, with no more than `n` rows. */
    merge: function (real, fill, n) {
      var all = (real || []).concat(fill || []);
      var sort = FF.Leaderboards && FF.Leaderboards.sortRows ? FF.Leaderboards.sortRows : function (r) { return r; };
      all = sort(all);
      return n ? all.slice(0, n) : all;
    }
  };

  FF.LbFill = Fill;
})();
