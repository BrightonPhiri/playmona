'use strict';
/* Medals on screen (docs/superpowers/specs/2026-12-17-medals-design.md): the new-medal cards on
   the end screen, the top banner, the medal pop-up and the medals page. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const FILES = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/icons.js', 'js/ui-kit.js', 'js/assets.js', 'js/gameUI.js',
  'js/scoring.js', 'js/medals.js', 'js/endScreen.js', 'js/medalsUI.js'];

function boot() {
  const FF = loadFF(FILES);
  FF.Storage.set('stats', FF.Stats.defaultStats());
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
