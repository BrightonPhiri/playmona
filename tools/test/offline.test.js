'use strict';
/* Offline games (js/offline.js): the five games that can be downloaded, their files, and the
   service worker and storage rules that keep a download working after a deploy. */
const fs = require('fs');
const path = require('path');
const { loadFF, test, assert, assertEqual } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function load() {
  return loadFF(['js/core.js', 'js/lazy.js', 'js/storage.js', 'js/data/assetManifest.js', 'js/assets.js', 'js/offline.js']);
}

test('offline: five games can be downloaded', function () {
  const FF = load();
  assertEqual(FF.Offline.GAMES.slice().sort().join(','), 'familyQuiz,hiddenObject,letterRush,memoryMatch,sortRush');
});

test('offline: every offline game is a registered game that plays solo with no server', function () {
  const FF = load();
  const games = fs.readdirSync(path.join(ROOT, 'js/games')).map(function (f) { return read('js/games/' + f); }).join('\n');
  FF.Offline.GAMES.forEach(function (id) {
    assert(new RegExp("id:\\s*'" + id + "'").test(games), id + ' should be registered');
  });
});

test('offline: every file a game downloads exists', function () {
  const FF = load();
  FF.Offline.GAMES.forEach(function (id) {
    FF.Offline.paths(id).forEach(function (p) {
      const file = p.split('?')[0];
      assert(fs.existsSync(path.join(ROOT, file)), id + ': missing ' + file);
    });
  });
  assert(FF.Offline.paths('memoryMatch').length >= 20, 'Memory Match saves its pictures');
  assert(FF.Offline.paths('hiddenObject').length >= 10, 'Hidden Object saves its scenes');
  assert(FF.Offline.paths('letterRush').indexOf('js/data/lexicon.js') !== -1, 'Letter Rush saves the word bank');
  assert(FF.Offline.paths('familyQuiz').indexOf('js/data/quizbank.js') !== -1, 'Quiz Mix saves the question bank');
  assert(FF.Offline.paths('familyQuiz').indexOf('js/data/quiz.js') !== -1, 'Quiz Mix saves its built-in questions (loaded when it opens)');
});

test('offline: the saved list belongs to the device, not the account', function () {
  const FF = load();
  assert(FF.Storage.isDeviceKey('offlineGames'), 'offlineGames must be a device key (it must not sync to other devices)');
});

test('offline: the service worker keeps downloads across deploys', function () {
  const sw = read('sw.js');
  assert(/var OFFLINE = 'playmona-offline';/.test(sw), 'sw.js names the offline cache');
  assert(/k !== CACHE && k !== OFFLINE/.test(sw), 'activate must not delete the offline cache');
  assert(/CACHE = 'playmona-offline'/.test(read('js/offline.js')), 'offline.js uses the same cache name');
});

test('offline: the page loads the module before the app', function () {
  const html = read('play.html');
  const a = html.indexOf('js/offline.js');
  const b = html.indexOf('js/app.js');
  assert(a !== -1 && a < b, 'play.html loads js/offline.js before js/app.js');
});

test('offline: unsupported places (no service worker) say no and never throw', function () {
  const FF = load();
  assertEqual(FF.Offline.supports('memoryMatch'), false);
  return FF.Offline.status('memoryMatch').then(function (s) { assertEqual(s, 'none'); });
});
