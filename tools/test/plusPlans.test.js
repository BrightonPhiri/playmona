'use strict';
/* Plus is upgrade-only while it runs (FF.Plus.planState in plus.js): the plan bought is
   active, shorter plans are greyed out, longer ones are upgrades. */
const { loadFF, test, assertEqual } = require('./harness');

function boot() {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/plus.js']);
  FF.Storage.init();
  return FF;
}
const day = { id: 'plus_day', days: 1 }, week = { id: 'plus_week', days: 7 }, month = { id: 'plus_month', days: 30 };

test('plans: without Plus every plan is a plain buy', function () {
  const FF = boot();
  assertEqual([day, week, month].map(function (p) { return FF.Plus.planState(p, 0); }).join(','), 'buy,buy,buy');
});

test('plans: on a week, the week is active, the day greyed out and the month an upgrade', function () {
  const FF = boot();
  assertEqual([day, week, month].map(function (p) { return FF.Plus.planState(p, 7); }).join(','), 'shorter,active,upgrade');
});

test('plans: a plan length no longer on sale still greys out shorter ones', function () {
  const FF = boot();
  assertEqual([day, week, month].map(function (p) { return FF.Plus.planState(p, 14); }).join(','), 'shorter,shorter,upgrade');
});
