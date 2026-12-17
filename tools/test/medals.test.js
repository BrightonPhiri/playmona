'use strict';
/* Medals (docs/superpowers/specs/2026-12-17-medals-design.md): 50 medals in four kinds,
   one checker in js/medals.js. */
const { loadFF, test, assert, assertEqual } = require('./harness');

const BASE = ['js/core.js', 'js/storage.js', 'js/i18n.js', 'js/scoring.js', 'js/medals.js'];
function fresh() { const FF = loadFF(BASE); FF.Storage.set('stats', FF.Stats.defaultStats()); return FF; }

test('medals: 50 medals, 34 pictures, four kinds', function () {
  const FF = fresh();
  assertEqual(FF.Medals.total().max, 50);
  const arts = {}; FF.Medals.LIST.forEach(function (m) { arts[m.art] = 1; });
  assertEqual(Object.keys(arts).length, 34);
  const per = {}; FF.Medals.LIST.forEach(function (m) { per[m.kind] = (per[m.kind] || 0) + (m.steps ? 3 : 1); });
  assertEqual(JSON.stringify(per), JSON.stringify({ back: 12, skill: 12, explore: 13, others: 13 }));
});

test('medals: Game Collector steps at 10, 50, 200 and a jump saves every step', function () {
  const FF = fresh(); const s = FF.Stats.get(); s.gamesPlayed = 9; FF.Stats.save(s);
  assertEqual(FF.Medals.check().filter(function (m) { return m.id === 'collector'; }).length, 0);
  s.gamesPlayed = 200; FF.Stats.save(s);
  const got = FF.Medals.check().filter(function (m) { return m.id === 'collector'; });
  assertEqual(JSON.stringify(got), JSON.stringify([{ id: 'collector', step: 3 }]));
  assertEqual(Object.keys(FF.Medals.earned().collector.steps).length, 3);
  assertEqual(FF.Medals.check().length, 0, 'never twice');
});

test('medals: Night Owl 22:00-02:59, Early Bird 05:00-06:59', function () {
  const FF = fresh();
  function at(h, m) { const d = new Date(2026, 11, 17, h, m); return { at: d.getTime(), gameId: 'quizMix', kind: 'quiz' }; }
  function owl(f) { return FF.Medals.find('nightOwl').feat(f, FF.Stats.get()); }
  function bird(f) { return FF.Medals.find('earlyBird').feat(f, FF.Stats.get()); }
  assertEqual([owl(at(23, 30)), owl(at(2, 30)), owl(at(3, 0)), owl(at(21, 59))].join(), 'true,true,false,false');
  assertEqual([bird(at(5, 0)), bird(at(6, 59)), bird(at(7, 0))].join(), 'true,true,false');
});

test('medals: progress gives the next target', function () {
  const FF = fresh(); const s = FF.Stats.get(); s.gamesPlayed = 34; FF.Stats.save(s); FF.Medals.check();
  assertEqual(JSON.stringify(FF.Medals.progress('collector')), JSON.stringify({ step: 1, value: 34, target: 50 }));
});
