/* ============================================================
   PLAYMONA — lazy.js
   FF.Lazy: big data files that only one game needs are not on the
   page. They load when that game opens, so the first visit on
   mobile data is smaller.

   GAMES lists each game's files, in the order they must run. Every
   way into a game waits for them:
   - FF.GameFlow.launch (home, daily, challenges, rooms, Celebrations)
   - the room lobby, which starts fetching as soon as a game is picked
     and waits before the host's phone starts a game (WordShift deals
     its puzzles there)
   - old quiz challenges (FF.QuizRun), which use QUIZ_RUN.
   js/offline.js saves a game's files with the game.

   Files get the same ?v= stamp as the page's own scripts (the deploy
   adds it), so a new deploy is fetched fresh, and an offline copy of
   the page asks for exactly the files it saved.

   The server's referees (api/crew) read these files from disk, so
   nothing changes for them.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  /* Each file, and the FF path it fills in when it has run. */
  var FILES = {
    'js/data/wordshiftPuzzles.js': 'data.wordshift',
    'js/data/quiz.js': 'data.quiz',
    'js/data/countries.js': 'data.countries',
    'js/data/crosswords.js': 'data.crosswords',
    'js/data/bible.js': 'data.bible',
    'js/data/bibleQuiz.js': 'data.bibleQuiz',
    'js/data/sayings.js': 'data.sayings',
    'js/data/visual.js': 'data.visual.animals',
    'js/data/visual2.js': 'data.visual.sports',
    'js/data/logos.js': 'data.logos',
    'js/data/logoFiles.js': 'data.logoFiles',
    'js/data/guessIt.js': 'data.guessIt',
    'js/data/spotDifference.js': 'data.spotDifference',
    'js/data/bottleRecallStages.js': 'data.bottleRecallStages',
    'js/data/missionTrailMaps.js': 'data.missionTrailMaps',
    'js/data/missionTrailStages.js': 'data.missionTrail',
    'js/data/missionTrailRooms.js': 'data.missionTrailRooms'
  };

  var BIBLE = ['js/data/bible.js'];
  var QUIZ_RUN = ['js/data/quiz.js', 'js/data/countries.js'];
  var GAMES = {
    wordShift: ['js/data/wordshiftPuzzles.js'],
    familyQuiz: ['js/data/quiz.js'],
    guessWho: ['js/data/quiz.js'],
    miniCrossword: ['js/data/crosswords.js'],
    bibleWhoAmI: BIBLE,
    bibleVerseRush: BIBLE,
    bibleBooks: BIBLE,
    bibleQuiz: ['js/data/bibleQuiz.js'],
    sayWhat: ['js/data/sayings.js'],
    pictureRush: ['js/data/visual.js', 'js/data/visual2.js'],
    logoRush: ['js/data/logos.js', 'js/data/logoFiles.js'],
    guessIt: ['js/data/guessIt.js'],
    spotDifference: ['js/data/spotDifference.js'],
    bottleRecall: ['js/data/bottleRecallStages.js'],
    missionTrail: ['js/data/missionTrailMaps.js', 'js/data/missionTrailStages.js', 'js/data/missionTrailRooms.js']
  };

  // The deploy's ?v= stamp, read from this script's own address.
  var stamp = '';
  (function () {
    var me = typeof document !== 'undefined' && document.currentScript;
    var m = me && me.src ? /[?&]v=([^&#]+)/.exec(me.src) : null;
    stamp = m ? m[1] : '';
  })();

  function url(file) { return stamp ? file + '?v=' + stamp : file; }

  function present(file) {
    var path = FILES[file];
    if (!path) return false;
    var at = FF;
    var parts = path.split('.');
    for (var i = 0; i < parts.length; i++) {
      if (!at || at[parts[i]] == null) return false;
      at = at[parts[i]];
    }
    return true;
  }

  var loading = {};   // file -> promise

  /* Runs one file. Resolves true once it is in, false if it could not load. */
  function loadFile(file) {
    if (present(file)) return Promise.resolve(true);
    if (loading[file]) return loading[file];
    if (typeof document === 'undefined') return Promise.resolve(false);
    loading[file] = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = url(file);
      s.async = false;   // keeps the order files were asked for (visual2 adds to visual)
      s.onload = function () { resolve(present(file)); };
      s.onerror = function () {
        delete loading[file];
        if (s.parentNode) s.parentNode.removeChild(s);
        resolve(false);
      };
      document.head.appendChild(s);
    });
    return loading[file];
  }

  function loadAll(files) {
    return Promise.all((files || []).map(loadFile)).then(function (oks) {
      return oks.every(Boolean);
    });
  }

  FF.Lazy = {
    FILES: FILES,
    GAMES: GAMES,
    QUIZ_RUN: QUIZ_RUN,

    /* A game's files as written in GAMES (no stamp). */
    files: function (id) { return (GAMES[id] || []).slice(); },
    /* A game's files as the page asks for them (with the deploy stamp). */
    urls: function (id) { return this.files(id).map(url); },
    url: url,

    /* True when everything the game needs is already on the page. */
    ready: function (id) { return this.files(id).every(present); },

    /* Loads what the game needs. Resolves true when it is all in. */
    forGame: function (id) { return loadAll(GAMES[id]); },

    /* Loads any of the listed files. */
    load: function (files) { return loadAll(files); }
  };
})();
