'use strict';
/* Medals on screen (docs/superpowers/specs/2026-12-17-medals-design.md): the new-medal cards on
   the end screen, the top banner, the medal pop-up and the medals page. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const FILES = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/assets.js', 'js/gameUI.js',
  'js/scoring.js', 'js/medals.js', 'js/endScreen.js', 'js/medalsUI.js'];

function boot() {
  const FF = loadFF(FILES);
  FF.Storage.set('stats', FF.Stats.defaultStats());
  FF.Medals.migrate();   // as at sign-in
  FF.AssetManifest = {};
  return FF;
}
function textOf(el) {
  if (!el) return '';
  let s = el.textContent || '';
  (el.children || []).forEach(function (c) { s += ' ' + (typeof c === 'string' ? c : textOf(c)); });
  return s;
}
function allClass(el, cls, out) {
  out = out || [];
  if (!el || typeof el === 'string') return out;
  if (String(el.className || '').split(/\s+/).indexOf(cls) !== -1) out.push(el);
  (el.children || []).forEach(function (c) { allClass(c, cls, out); });
  return out;
}
function page(FF) {
  const c = FF.__sandbox.document.createElement('div');
  FF.__sandbox.document.body.appendChild(c);
  return c;
}

test('medals UI: the end screen shows one card per new medal, Play again still first', function () {
  const FF = boot();
  const root = page(FF);
  FF.EndScreen.render(root, {
    kind: 'normal', ranked: [{ id: 'me', name: 'Me', points: 9, isMe: true }],
    newMedals: [{ id: 'winner', step: 1 }, { id: 'fastest', step: null }, { id: 'collector', step: 3 }],
    actions: [{ id: 'playAgain', label: 'Play again', primary: true, onClick: function () {} }, { id: 'home', label: 'Home', onClick: function () {} }]
  });
  const cards = allClass(root, 'medal-new');
  assertEqual(cards.length, 3);
  const kickers = cards.map(function (c) { return textOf(allClass(c, 'medal-new__kicker')[0]).trim(); });
  assertEqual(kickers.join('|'), 'New medal · Bronze|New medal|New medal · Gold');
  assert(textOf(cards[1]).indexOf('Fastest Finger') !== -1, 'names the medal');
  const actions = allClass(root, 'end-actions')[0];
  assertEqual(actions.children[0].dataset.action, 'playAgain');
});

test('medals UI: no new medals, no medal cards', function () {
  const FF = boot();
  const root = page(FF);
  FF.EndScreen.render(root, { kind: 'normal', ranked: [{ id: 'me', name: 'Me', points: 9 }], newMedals: [], actions: [] });
  assertEqual(allClass(root, 'medal-new').length, 0);
});

test('medals UI: the pop-up shows the three steps and the way to the next one', function () {
  const FF = boot();
  const s = FF.Stats.get(); s.gamesPlayed = 34; FF.Stats.save(s); FF.Medals.check();
  const dlg = FF.MedalsUI.popup('collector');
  const txt = textOf(dlg.el);
  ['Game Collector', '10 games', '50 games', '200 games', '34 of 50'].forEach(function (w) { assert(txt.indexOf(w) !== -1, 'shows ' + w); });
  assertEqual(allClass(dlg.el, 'medal-step').length, 3);
  assertEqual(allClass(dlg.el, 'medal-step is-done').length + allClass(dlg.el, 'is-done').length > 0, true);
  dlg.close();
});

test('medals UI: an old medal says it was earned before December 2026', function () {
  const FF = boot();
  const s = FF.Stats.get(); s.medals = { kind_world: { at: 0 } }; FF.Stats.save(s);
  const dlg = FF.MedalsUI.popup('kind_world');
  assert(textOf(dlg.el).indexOf('Earned before December 2026') !== -1, textOf(dlg.el));
  dlg.close();
});

test('medals UI: a picture falls back to the icon until the art exists, with the ladder rim', function () {
  const FF = boot();
  const pic = FF.MedalsUI.picture('collector', 2);
  assertEqual(allClass(pic, 'medal-pic__img').length, 0);
  assert(allClass(pic, 'medal-pic__icon').length === 1, 'icon fallback');
  assertEqual(pic.style.getPropertyValue ? pic.style.getPropertyValue('--rim') : pic.style['--rim'], '#b9c1d3');
  FF.AssetManifest = { medals: { collector: 'abc' } };
  assertEqual(allClass(FF.MedalsUI.picture('collector', 1), 'medal-pic__img').length, 1);
});

test('medals UI: one new medal outside a game gets a banner with its name', function () {
  const FF = boot();
  const el = FF.MedalsUI.banner([{ id: 'challenger', step: null }]);
  assert(textOf(el).indexOf('Challenger') !== -1, textOf(el));
  const many = FF.MedalsUI.banner([{ id: 'challenger', step: null }, { id: 'topTen', step: null }]);
  assert(textOf(many).indexOf('2 new medals') !== -1, textOf(many));
});

/* ---------- Task 8: the medals page and the dashboard strip ---------- */
test('medals page: four kinds in order, counts adding up to 50', function () {
  const FF = boot();
  const main = page(FF);
  FF.MedalsUI.views.medals(main, {});
  const heads = allClass(main, 'medals-kind__title').map(function (h) { return textOf(h).trim(); });
  assertEqual(heads.join('|'), 'Coming back|Skill|Exploring|With others');
  const max = allClass(main, 'medals-kind__count').map(function (c) { return +textOf(c).trim().split(' of ')[1]; });
  assertEqual(max.reduce(function (a, b) { return a + b; }, 0), 50);
  assert(textOf(main).indexOf('0 of 50 earned') !== -1, 'total line');
});

test('medals page: Almost there shows the closest medals first', function () {
  const FF = boot();
  const s = FF.Stats.get(); s.gamesPlayed = 34; s.bestDayRun = 5; FF.Stats.save(s); FF.Medals.check();
  const main = page(FF);
  FF.MedalsUI.views.medals(main, {});
  const names = allClass(allClass(main, 'medals-near')[0], 'medals-near__name').map(function (n) { return textOf(n).trim(); });
  assertEqual(names.slice(0, 2).sort().join('|'), 'Game Collector|On a Roll');
  assert(names.length <= 3, 'at most three');
});

test('medals page: locked medals show a padlock and how to earn them', function () {
  const FF = boot();
  const main = page(FF);
  FF.MedalsUI.views.medals(main, {});
  const night = allClass(main, 'medals-item').filter(function (el) { return textOf(el).indexOf('Night Owl') !== -1; })[0];
  assert(night && String(night.className).indexOf('is-locked') !== -1, 'locked');
  assertEqual(allClass(night, 'is-locked').length >= 1, true);
});

test('medals strip: earned first and a See all link to the medals page', function () {
  const FF = boot();
  let went = null;
  FF.Nav = { go: function (v) { went = v; } };
  const s = FF.Stats.get(); s.gamesPlayed = 12; FF.Stats.save(s); FF.Medals.check();
  const strip = FF.MedalsUI.strip();
  const first = allClass(strip, 'medal-pic')[0];
  assert(first && String(first.className).indexOf('is-locked') === -1, 'an earned medal comes first');
  const all = allClass(strip, 'medals-strip__all')[0];
  all.dispatch('click');
  assertEqual(went, 'medals');
});

test('medal pictures: every cut picture is in the asset manifest and named after a medal', function () {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '..', '..', 'assets', 'images', 'medals');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(function (f) { return /\.webp$/.test(f); }) : [];
  const FF = loadFF(FILES.concat(['js/data/assetManifest.js']));
  const man = (FF.AssetManifest && FF.AssetManifest.medals) || {};
  const arts = FF.Medals.LIST.map(function (m) { return m.art; });
  files.forEach(function (f) {
    const id = f.replace(/\.webp$/, '');
    assert(arts.indexOf(id) !== -1, f + ' is a medal');
    assert(man[id], f + ' is in the manifest');
  });
  assertEqual(Object.keys(man).length, files.length, 'no manifest entry without a file');
});
