/* PlayMona — headless load check.
   Loads every JS file in a Node vm with a minimal browser-like global,
   verifying: no load-time errors, all games register, data shapes valid.
   Run:  node tools/load-check.js
*/
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ORDER = [
  'js/install.js',
  'js/core.js',
  'js/lazy.js',
  'js/ui-kit.js',
  'js/storage.js',
  'js/i18n.js',
  'js/theme.js',
  'js/audio.js',
  'js/timer.js',
  'js/confetti.js',
  'js/scoring.js',
  'js/data/avatars.js',
  'js/avatars.js',
  'js/players.js',
  'js/data/assetManifest.js',
  'js/assets.js',
  'js/flagrenderer.js',
  'js/icons.js',
  'js/icons-custom.js',
  'js/registry.js',
  'js/offline.js',
  'js/navigation.js',
  'js/gameUI.js',
  'js/endScreen.js',
  'js/answerMatch.js',
  'js/spellTiles.js',
  'js/gameLength.js',
  'js/quizRun.js',
  'js/auth.js',
  'js/sync.js',
  'js/authUI.js',
  'js/cloud.js',
  'js/lbFill.js',
  'js/leaderboards.js',
  'js/social.js',
  'js/data/quiz.js',
  'js/data/words.js',
  'js/data/wordlist.js',
  'js/words.js',
  'js/data/countries.js',
  'js/data/charadesDecks.js',
  'js/charades/rules.js',
  'js/data/visual.js',
  'js/data/visual2.js',
  'js/data/pictureRush.js',
  'js/data/spotDifference.js',
  'js/data/hiddenObject.js',
  'js/data/bottleRecallStages.js',
  'js/data/missionTrailMaps.js',
  'js/data/missionTrailStages.js',
  'js/data/missionTrailRooms.js',
  'js/data/memoryDecks.js',
  'js/data/animals.js',
  'js/data/bible.js',
  'js/data/bibleQuiz.js',
  'js/data/bibleAliases.js',
  'js/data/worldFlags.js',
  'js/data/guessIt.js',
  'js/data/countryAliases.js',
  'js/games/letterRush.js',
  'js/games/stacoend.js',
  'js/games/wordGames.js',
  'js/data/crosswords.js',
  'js/crossword/rules.js',
  'js/crossword/cursor.js',
  'js/crossword/keyboard.js',
  'js/games/crossword.js',
  'js/crossword/client.js',
  'js/crossword/online.js',
  'js/games/quizMix.js',
  'js/games/quizGames.js',
  'js/games/memoryGames.js',
  'js/data/memoryAliases.js',
  'js/whatsmissing/rules.js',
  'js/whatsmissing/client.js',
  'js/games/whatsMissing.js',
  'js/games/reactionGames.js',
  'js/games/numberRush.js',
  'js/games/sequence.js',
  'js/games/blinkRemember.js',
  'js/games/pictureRush.js',
  'js/games/spotDifference.js',
  'js/games/charades.js',
  'js/games/hiddenObject.js',
  'js/bottlerecall/library.js',
  'js/bottlerecall/rules.js',
  'js/bottlerecall/progress.js',
  'js/bottlerecall/board.js',
  'js/bottlerecall/screens.js',
  'js/games/bottleRecall.js',
  'js/missiontrail/rules.js',
  'js/missiontrail/score.js',
  'js/missiontrail/progress.js',
  'js/missiontrail/engine.js',
  'js/missiontrail/assets.js',
  'js/missiontrail/render.js',
  'js/missiontrail/search.js',
  'js/missiontrail/screens.js',
  'js/games/missionTrail.js',
  'js/games/bibleQuiz.js',
  'js/games/guessCountry.js',
  'js/games/guessIt.js',
  'js/games/bibleGames.js',
  'js/imposters/rules.js',
  'js/imposters/client.js',
  'js/games/imposters.js',
  'js/wordflow/rules.js',
  'js/wordflow/client.js',
  'js/games/wordFlow.js',
  'js/ballswap/rules.js',
  'js/ballswap/client.js',
  'js/games/ballSwap.js',
  'js/sortrush/rules.js',
  'js/sortrush/client.js',
  'js/games/sortRush.js',
  'js/geospin/places.js',
  'js/geospin/facts.js',
  'js/geospin/rules.js',
  'js/geospin/globe.js',
  'js/geospin/client.js',
  'js/games/geoSpin.js',
  'js/numberchallenge/rules.js',
  'js/numberchallenge/client.js',
  'js/games/numberChallenge.js',
  'js/data/logos.js',
  'js/data/logoFiles.js',
  'js/logorush/rules.js',
  'js/logorush/client.js',
  'js/games/logoRush.js',
  'js/data/sketches.js',
  'js/data/sketchFiles.js',
  'js/sketchback/rules.js',
  'js/sketchback/pad.js',
  'js/sketchback/client.js',
  'js/games/sketchBack.js',
  'js/data/sayings.js',
  'js/saywhat/rules.js',
  'js/saywhat/client.js',
  'js/games/sayWhat.js',
  'js/data/wordshiftPuzzles.js',
  'js/wordshift/rules.js',
  'js/wordshift/board.js',
  'js/wordshift/api.js',
  'js/games/wordShift.js',
  'js/wordshift/client.js',
  'js/wordshift/online.js'
];

const sandbox = {
  console: console,
  setTimeout: setTimeout, clearTimeout: clearTimeout,
  setInterval: setInterval, clearInterval: clearInterval,
  requestAnimationFrame: function () { return 0; },
  cancelAnimationFrame: function () {},
  navigator: { userAgent: 'node', maxTouchPoints: 0 },
  matchMedia: function () { return { matches: false, addEventListener: function () {}, addListener: function () {} }; },
  localStorage: (function () {
    const m = {}; return {
      getItem: function (k) { return m[k] != null ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
      key: function () { return null; }, get length() { return 0; }
    };
  })(),
  addEventListener: function () {},
  document: { readyState: 'complete', addEventListener: function () {}, createElement: function () { return { style: {}, setAttribute: function () {}, appendChild: function () {}, getContext: function () { return null; } }; } },
  AudioContext: undefined, webkitAudioContext: undefined
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

let errors = 0, missing = 0, loaded = 0;
for (const rel of ORDER) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) { missing++; console.log('MISSING  ' + rel); continue; }
  const code = fs.readFileSync(p, 'utf8');
  try {
    vm.runInContext(code, sandbox, { filename: rel });
    loaded++;
    console.log('OK       ' + rel);
  } catch (e) {
    errors++;
    console.log('ERROR    ' + rel + '  ->  ' + e.message);
  }
}

// Verification
console.log('\n--- summary ---');
console.log('loaded ' + loaded + ', missing ' + missing + ', errors ' + errors);

try {
  if (sandbox.FF && sandbox.FF.Games) {
    const games = sandbox.FF.Games.all();
    console.log('games registered: ' + games.length);
    const ids = games.map(function (g) { return g.id; }).sort();
    console.log(ids.join(', '));
    const bad = games.filter(function (g) { return !g.id || !g.name || typeof g.start !== 'function' || !g.category || !g.icon; });
    if (bad.length) console.log('INCOMPLETE DEFS: ' + bad.map(function (g) { return g.id; }).join(', '));
    const dupes = ids.filter(function (v, i) { return ids.indexOf(v) !== i; });
    if (dupes.length) console.log('DUPLICATE IDS: ' + [...new Set(dupes)].join(', '));
    if (sandbox.FF.Icons && sandbox.FF.Icons.game) {
      const custom = sandbox.FF.Icons.custom || {};
      const missingIcons = games.filter(function (g) {
        const key = sandbox.FF.Icons.game[g.id];
        return !key || !(sandbox.FF.Icons.set[key] || custom[key]);
      }).map(function (g) { return g.id; });
      console.log('icons: set=' + Object.keys(sandbox.FF.Icons.set).length + ' nav=' + Object.keys(sandbox.FF.Icons.nav).length + ' category=' + Object.keys(sandbox.FF.Icons.category).length + ' game=' + Object.keys(sandbox.FF.Icons.game).length);
      if (missingIcons.length) console.log('MISSING ICONS: ' + missingIcons.join(', '));
    }
  }
  if (sandbox.FF && sandbox.FF.data) {
    console.log('data namespaces: ' + Object.keys(sandbox.FF.data).join(', '));
    const d = sandbox.FF.data;
    if (d.quiz) console.log('quiz: questions=' + (d.quiz.questions || []).length + ' trueFalse=' + (d.quiz.trueFalse || []).length + ' guessWho=' + (d.quiz.guessWho || []).length);
    if (d.words) console.log('words: dictionary=' + (d.words.dictionary || []).length + ' scramble=' + (d.words.scramble || []).length + ' categories=' + (d.words.categories || []).length + ' missingLetters=' + (d.words.missingLetters || []).length);
    console.log('crosswords: ' + (d.crosswords || []).length);
    if (d.countries) console.log('countries: ' + d.countries.length);
    if (d.visual) console.log('visual keys: ' + Object.keys(d.visual).map(function (k) { return k + '=' + (d.visual[k] || []).length; }).join(' '));
  }
} catch (e) {
  console.log('verify error: ' + e.message);
}
process.exitCode = (errors || missing) ? 1 : 0;
