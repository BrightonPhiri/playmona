/* Is an online feature switched on? For the pages outside the app (event, watch) that
   do not load FF.GameConfig. The switches are the admin portal's Site > Online features,
   saved at config/site/features/<name> (public to read). Anything that goes wrong counts
   as on, so a slow or broken read never closes a page by mistake. */
(function () {
  'use strict';
  var FF = window.FF = window.FF || {};

  function t(k, f) { return FF.t ? FF.t(k, f) : f; }

  // Test mode (devAuth): the admin portal saved its switches in this browser.
  function localValue(key) {
    var tree = FF.Storage ? FF.Storage.get('devCloud', null) : null;
    var f = tree && tree.config && tree.config.site && tree.config.site.features;
    return f ? f[key] : undefined;
  }

  FF.FeatureSwitch = {
    on: function (key) {
      if (FF.Storage && FF.Storage.get('devAuth', false)) return Promise.resolve(localValue(key) !== false);
      var c = FF.FirebaseConfig;
      if (!c || !c.databaseURL || !window.fetch) return Promise.resolve(true);
      var url = String(c.databaseURL).replace(/\/+$/, '') + '/config/site/features/' + encodeURIComponent(key) + '.json';
      var read = window.fetch(url, { cache: 'no-store' }).then(function (res) { return res.ok ? res.json() : null; });
      var wait = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, 6000); });
      return Promise.race([read, wait]).then(function (v) { return v !== false; }, function () { return true; });
    },

    /* "Not available right now", in a page's own card class. */
    offMessage: function (root, cls, title, text) {
      while (root.firstChild) root.removeChild(root.firstChild);
      var box = document.createElement('section');
      box.className = cls;
      var h = document.createElement('h1');
      h.textContent = title || t('featureOffTitle', 'Not available right now');
      box.appendChild(h);
      var p = document.createElement('p');
      p.textContent = text || t('featureOffPage', 'This page is taking a break. Please check back later.');
      box.appendChild(p);
      var a = document.createElement('a');
      a.className = 'btn btn-primary';
      a.href = FF.page ? FF.page('play') : '/play';
      a.textContent = t('playGames', 'Play games on PlayMona');
      box.appendChild(a);
      root.appendChild(box);
    }
  };
})();
