'use strict';
/* Lazy game data (js/lazy.js): big data files that only one game needs are not on play.html.
   They load when the game opens, in order, and offline downloads save them with the game. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadFF, test, assert, assertEqual } = require('./harness');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function load() { return loadFF(['js/core.js', 'js/lazy.js']); }

/* Runs every script the loader added to the page, as a browser would, then fires its onload. */
function runAdded(FF) {
  const head = FF.__sandbox.document.head;
  const added = head.children.slice();
  head.children.length = 0;
  added.forEach(function (s) {
    const file = String(s.src).split('?')[0];
    vm.runInContext(read(file), FF.__sandbox, { filename: file });
    s.onload();
  });
  return added.map(function (s) { return s.src; });
}

test('lazy: every lazy file exists and is not a script tag on play.html', function () {
  const FF = load();
  const html = read('play.html');
  Object.keys(FF.Lazy.FILES).forEach(function (f) {
    assert(fs.existsSync(path.join(ROOT, f)), 'missing ' + f);
    assert(html.indexOf('src="' + f) === -1, 'play.html must not load ' + f + ' up front');
  });
});

test('lazy: play.html loads js/lazy.js before the registry', function () {
  const html = read('play.html');
  const a = html.indexOf('src="js/lazy.js"');
  const b = html.indexOf('src="js/registry.js"');
  assert(a !== -1 && a < b, 'js/lazy.js comes before js/registry.js');
});

test('lazy: every game listed is registered, and every file belongs to a game', function () {
  const FF = load();
  const games = fs.readdirSync(path.join(ROOT, 'js/games')).map(function (f) { return read('js/games/' + f); }).join('\n');
  const used = {};
  Object.keys(FF.Lazy.GAMES).forEach(function (id) {
    assert(new RegExp("id:\\s*'" + id + "'").test(games), id + ' should be a registered game');
    FF.Lazy.files(id).forEach(function (f) { assert(FF.Lazy.FILES[f], id + ': ' + f + ' is not in FILES'); used[f] = true; });
  });
  FF.Lazy.QUIZ_RUN.forEach(function (f) { used[f] = true; });
  Object.keys(FF.Lazy.FILES).forEach(function (f) { assert(used[f], f + ' is not used by any game'); });
});

test('lazy: each file fills in the path the loader checks', function () {
  const FF = load();
  Object.keys(FF.Lazy.GAMES).forEach(function (id) { assertEqual(FF.Lazy.ready(id), false, id + ' not ready before loading'); });
  Object.keys(FF.Lazy.FILES).forEach(function (f) { vm.runInContext(read(f), FF.__sandbox, { filename: f }); });
  Object.keys(FF.Lazy.GAMES).forEach(function (id) { assertEqual(FF.Lazy.ready(id), true, id + ' ready after loading'); });
});

test('lazy: a game loads its files once, in order, and is then ready', function () {
  const FF = load();
  const first = FF.Lazy.forGame('pictureRush');
  const again = FF.Lazy.forGame('pictureRush');
  const srcs = runAdded(FF);
  assertEqual(srcs.join(','), 'js/data/visual.js,js/data/visual2.js', 'visual2 adds to visual, so it runs second');
  return Promise.all([first, again]).then(function (oks) {
    assertEqual(oks.join(','), 'true,true');
    assertEqual(FF.Lazy.ready('pictureRush'), true);
    return FF.Lazy.forGame('pictureRush');
  }).then(function (ok) {
    assertEqual(ok, true);
    assertEqual(FF.__sandbox.document.head.children.length, 0, 'nothing fetched twice');
  });
});

test('lazy: a file that fails to load says false and can be tried again', function () {
  const FF = load();
  const p = FF.Lazy.forGame('sayWhat');
  const head = FF.__sandbox.document.head;
  const s = head.children[0];
  s.onerror();
  return p.then(function (ok) {
    assertEqual(ok, false);
    const retry = FF.Lazy.forGame('sayWhat');
    runAdded(FF);
    return retry;
  }).then(function (ok) { assertEqual(ok, true); });
});

test('lazy: files carry the deploy stamp the page loaded js/lazy.js with', function () {
  const FF = loadFF(['js/core.js']);
  FF.__sandbox.document.currentScript = { src: 'https://playmona.com/js/lazy.js?v=abc1234' };
  vm.runInContext(read('js/lazy.js'), FF.__sandbox, { filename: 'js/lazy.js' });
  assertEqual(FF.Lazy.urls('sayWhat').join(','), 'js/data/sayings.js?v=abc1234');
  FF.Lazy.forGame('sayWhat');
  assertEqual(FF.__sandbox.document.head.children[0].src, 'js/data/sayings.js?v=abc1234', 'the page asks for the stamped file');
  // Local copies have no stamp.
  assertEqual(load().Lazy.urls('sayWhat').join(','), 'js/data/sayings.js');
});

test('lazy: the deploy stamps js/lazy.js like every other script', function () {
  const yml = read('.github/workflows/deploy.yml');
  assert(yml.indexOf('s#((src|href)=\\"(js|css)/[^\\"?]+\\.(js|css))\\"#\\1?v=${GITHUB_SHA::7}\\"#g') !== -1, 'deploy.yml stamps the pages\' scripts');
  // The same rewrite, in JavaScript.
  const html = read('play.html').replace(/((src|href)="(js|css)\/[^"?]+\.(js|css))"/g, '$1?v=abc1234"');
  assert(html.indexOf('src="js/lazy.js?v=abc1234"') !== -1, 'play.html\'s js/lazy.js gets the stamp');
});

test('lazy: games not listed are always ready', function () {
  const FF = load();
  assertEqual(FF.Lazy.ready('memoryMatch'), true);
  return FF.Lazy.forGame('memoryMatch').then(function (ok) { assertEqual(ok, true); });
});

test('lazy: an offline download of Quiz Mix saves its questions', function () {
  const FF = loadFF(['js/core.js', 'js/lazy.js', 'js/storage.js', 'js/data/assetManifest.js', 'js/assets.js', 'js/offline.js']);
  assert(FF.Offline.paths('familyQuiz').indexOf('js/data/quiz.js') !== -1, 'Quiz Mix saves js/data/quiz.js');
  FF.Offline.GAMES.forEach(function (id) {
    FF.Lazy.files(id).forEach(function (f) {
      assert(FF.Offline.paths(id).indexOf(f) !== -1, id + ' saves ' + f);
    });
  });
});

test('lazy: launching a game waits for its data', function () {
  const src = read('js/registry.js');
  assert(/if \(!this\._lazyReady\(id, overrides\)\) return;/.test(src), 'GameFlow.launch checks FF.Lazy');
  const room = read('js/net/roomUI.js');
  assert(/FF\.Lazy\.forGame\(pick\.gameId\)/.test(room), 'the room lobby fetches the picked game');
});
