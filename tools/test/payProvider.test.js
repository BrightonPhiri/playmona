'use strict';
/* Which payment provider the Plus page uses (FF.Plus.pickProvider in plus.js). The server decides
   what is allowed (api/lib/PayRouting.php); the page shows the choice and remembers it. */
const { loadFF, test, assertEqual } = require('./harness');

function boot() {
  const FF = loadFF(['js/core.js', 'js/storage.js', 'js/plus.js']);
  FF.Storage.init();
  return FF;
}

test('pay: Zimbabwe gets Linkwa only, even if Nardopay was chosen before', function () {
  const FF = boot();
  FF.Storage.set('payProvider', 'nardopay');
  assertEqual(JSON.stringify(FF.Plus.pickProvider({ options: ['linkwa'], default: 'linkwa' }, false)),
    JSON.stringify({ options: ['linkwa'], chosen: 'linkwa' }));
});

test('pay: elsewhere Nardopay comes first, and a chosen Linkwa is remembered', function () {
  const FF = boot();
  const pay = { options: ['nardopay', 'linkwa'], default: 'nardopay' };
  assertEqual(FF.Plus.pickProvider(pay, false).chosen, 'nardopay');
  FF.Plus.setProvider('linkwa');
  assertEqual(FF.Storage.get('payProvider'), 'linkwa');
  assertEqual(FF.Plus.pickProvider(pay, false).chosen, 'linkwa');
  FF.Plus.setProvider('paypal');
  assertEqual(FF.Storage.get('payProvider'), 'linkwa', 'unknown providers are not saved');
});

test('pay: admins can pick either one anywhere', function () {
  const FF = boot();
  const r = FF.Plus.pickProvider({ options: ['linkwa'], default: 'linkwa' }, true);
  assertEqual(r.options.join(','), 'linkwa,nardopay');
  assertEqual(r.chosen, 'linkwa');
});

test('pay: without an answer from the server the server picks', function () {
  const FF = boot();
  assertEqual(JSON.stringify(FF.Plus.pickProvider(null, false)), JSON.stringify({ options: [], chosen: null }));
  assertEqual(JSON.stringify(FF.Plus.pickProvider({ options: [], default: null }, false)), JSON.stringify({ options: [], chosen: null }));
});
