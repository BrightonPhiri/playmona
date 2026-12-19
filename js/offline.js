window.FF = window.FF || {};
/* ============================================================
   PLAYMONA — offline.js
   "Download for offline": saves a few games, and the app itself,
   so they open and play with no internet.

   Files go into their own cache (CACHE below). The service worker
   (sw.js) never deletes it on a deploy, and serves from it whenever
   the network fails. The app's own shell (pages, scripts, styles,
   fonts, pictures it shows everywhere) is saved with the first game
   and topped up on each online visit, so the offline copy follows
   new versions of the site.

   Only the games in GAMES can be downloaded: they play solo with no
   server, and every file they need is listed in PACKS.
   ============================================================ */
(function () {
  'use strict';

  var CACHE = 'playmona-offline';
  var KEY = 'offlineGames';
  var t = function (k, f, v) { return FF.t ? FF.t(k, f, v) : f; };

  /* Each game's own files beyond the app shell. Images come from the asset
     manifest, so new or redrawn pictures are picked up automatically. */
  function folder(name) {
    var m = FF.AssetManifest && FF.AssetManifest[name];
    return m ? Object.keys(m).map(function (id) { return FF.Assets.artPath(name, id); }) : [];
  }
  var PACKS = {
    memoryMatch: function () { return folder('games/memoryMatch'); },
    letterRush: function () { return ['js/data/lexicon.js']; },
    familyQuiz: function () { return ['js/data/quizbank.js']; },
    sortRush: function () { return []; },
    hiddenObject: function () { return folder('games/hiddenObject'); }
  };
  var GAMES = Object.keys(PACKS);

  /* A game's pack plus the data files the app loads when it opens (js/lazy.js). */
  function pack(id) {
    var list = PACKS[id] ? PACKS[id]() : [];
    return PACKS[id] && FF.Lazy ? list.concat(FF.Lazy.urls(id)) : list;
  }

  function supported() {
    return typeof window !== 'undefined' && 'caches' in window && 'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  }
  function online() { return typeof navigator === 'undefined' || navigator.onLine !== false; }
  function abs(u) { try { return new URL(u, location.href).href; } catch (e) { return null; } }
  function sameOrigin(u) { return u.indexOf(location.origin + '/') === 0; }

  function saved() { var l = FF.Storage.get(KEY, []); return Array.isArray(l) ? l.filter(function (id) { return PACKS[id]; }) : []; }
  function setSaved(list) { FF.Storage.set(KEY, list); }

  /* Everything the app needs to open at all: this page, its scripts and
     styles, every file its stylesheets point at (fonts, backgrounds), the
     covers and category art, avatars, and the sign-in library. */
  function coreUrls() {
    var out = ['play', 'manifest.webmanifest', 'assets/brand/mark-256.webp', 'assets/brand/icon-192.png'];
    [].forEach.call(document.querySelectorAll('script[src]'), function (s) { out.push(s.src); });
    [].forEach.call(document.querySelectorAll('link[href]'), function (l) {
      if (/stylesheet|icon|manifest/.test(l.rel)) out.push(l.href);
    });
    [].forEach.call(document.styleSheets, function (sheet) {
      var rules;
      try { rules = sheet.cssRules; } catch (e) { return; }
      var base = sheet.href || location.href;
      [].forEach.call(rules || [], function walk(r) {
        if (r.cssRules) [].forEach.call(r.cssRules, walk);
        var text = r.cssText || '';
        text.replace(/url\(["']?([^"')]+)["']?\)/g, function (m, u) {
          if (!/^data:/.test(u)) { try { out.push(new URL(u, base).href); } catch (e) {} }
          return m;
        });
      });
    });
    // Every cover (the game list looks right offline), category and UI picture, and the medals games award.
    ['covers', 'categories', 'ui', 'medals'].forEach(function (f) { out = out.concat(folder(f)); });
    if (FF.Avatars && FF.Avatars.all) FF.Avatars.all().forEach(function (a) { out.push(FF.Avatars.url(a.id)); });
    if (FF.Net && FF.Net.SDK_URLS && FF.Net.sdkConfigured && FF.Net.sdkConfigured()) out = out.concat(FF.Net.SDK_URLS);
    return unique(out);
  }

  function unique(list) {
    var seen = {}, out = [];
    list.forEach(function (u) {
      var a = abs(u);
      // The API, songs and uploads never work offline anyway.
      if (!a || seen[a] || /\/api\//.test(a) || /\/assets\/music\//.test(a) || /\/uploads\//.test(a)) return;
      seen[a] = true;
      out.push(a);
    });
    return out;
  }

  function gameUrls(id) { return unique(pack(id)); }

  function open() { return caches.open(CACHE); }

  /* Saves the urls not saved yet. onProgress(done, total). Fails if any file fails. */
  function store(cache, urls, onProgress, force) {
    var done = 0, total = urls.length, failed = [];
    var queue = urls.slice();
    function one(u) {
      return (force ? Promise.resolve(null) : cache.match(u)).then(function (hit) {
        if (hit) return;
        // Other sites (the sign-in library) send CORS headers; a plain no-cors copy would count as ~7 MB of storage.
        var opts = sameOrigin(u) ? { cache: 'no-cache', credentials: 'same-origin' } : { mode: 'cors', credentials: 'omit' };
        return fetch(u, opts).catch(function (e) { if (sameOrigin(u)) throw e; return fetch(u, { mode: 'no-cors' }); }).then(function (res) {
          if (!res || !(res.ok || res.type === 'opaque')) throw new Error(String(res && res.status));
          return cache.put(u, res);
        });
      }).catch(function () { failed.push(u); }).then(function () {
        done++;
        if (onProgress) onProgress(done, total);
      });
    }
    function worker() { return queue.length ? one(queue.shift()).then(worker) : Promise.resolve(); }
    var workers = [];
    for (var i = 0; i < 6; i++) workers.push(worker());
    return Promise.all(workers).then(function () {
      if (failed.length) { var e = new Error('Some files did not download.'); e.failed = failed; throw e; }
    });
  }

  function has(cache, urls) {
    return Promise.all(urls.map(function (u) { return cache.match(u).then(function (r) { return !!r; }); }))
      .then(function (all) { return all.every(Boolean); });
  }

  var busy = {};
  var listeners = [];
  function changed(id) { listeners.slice().forEach(function (fn) { try { fn(id); } catch (e) {} }); }

  FF.Offline = {
    GAMES: GAMES,
    CACHE: CACHE,
    supported: supported,
    supports: function (id) { return supported() && !!PACKS[id]; },
    saved: saved,
    isSaved: function (id) { return saved().indexOf(id) !== -1; },
    busy: function (id) { return busy[id] || null; },
    onChange: function (fn) { listeners.push(fn); return function () { var i = listeners.indexOf(fn); if (i !== -1) listeners.splice(i, 1); }; },
    coreUrls: coreUrls,
    gameUrls: gameUrls,
    /* A game's own files as the app writes them (relative), for tests and tools. */
    paths: function (id) { return pack(id); },

    /* 'ready' when the game and the app are saved, else 'none'. */
    status: function (id) {
      if (!supported() || !PACKS[id]) return Promise.resolve('none');
      return open().then(function (cache) {
        return has(cache, gameUrls(id).concat([abs('play')]));
      }).then(function (ok) { return ok ? 'ready' : 'none'; }).catch(function () { return 'none'; });
    },

    /* Downloads one game (and the app, if it is not saved yet). */
    download: function (id, onProgress) {
      if (!supported() || !PACKS[id]) return Promise.reject(new Error('Offline play is not available here.'));
      if (busy[id]) return busy[id].promise;
      var state = { done: 0, total: 0 };
      var report = function (d, n) { state.done = d; state.total = n; if (onProgress) onProgress(d, n); changed(id); };
      var urls = unique(coreUrls().concat(gameUrls(id)));
      state.promise = open().then(function (cache) {
        // The page itself is always refreshed, so the offline copy is the newest version.
        return store(cache, [abs('play')], null, true).then(function () { return store(cache, urls, report); });
      }).then(function () {
        var list = saved();
        if (list.indexOf(id) === -1) { list.push(id); setSaved(list); }
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      }).then(function () { delete busy[id]; changed(id); }, function (e) { delete busy[id]; changed(id); throw e; });
      busy[id] = state;
      changed(id);
      return state.promise;
    },

    /* Removes a game's own files. The app shell goes when no game is left. */
    remove: function (id) {
      var list = saved().filter(function (x) { return x !== id; });
      setSaved(list);
      if (!supported()) return Promise.resolve();
      if (!list.length) return caches.delete(CACHE).then(function () { changed(id); });
      var keep = {};
      list.forEach(function (g) { gameUrls(g).forEach(function (u) { keep[u] = true; }); });
      return open().then(function (cache) {
        return Promise.all(gameUrls(id).filter(function (u) { return !keep[u]; }).map(function (u) { return cache.delete(u); }));
      }).then(function () { changed(id); });
    },

    /* On an online visit: top up the saved app shell (a deploy changes the
       script addresses) and drop old copies of scripts and styles. */
    refresh: function () {
      var list = saved();
      if (!supported() || !list.length || !online()) return Promise.resolve(false);
      var urls = coreUrls();
      list.forEach(function (id) { urls = urls.concat(gameUrls(id)); });
      urls = unique(urls);
      return open().then(function (cache) {
        return store(cache, [abs('play')], null, true).then(function () { return store(cache, urls); }).then(function () {
          var want = {};
          urls.forEach(function (u) { want[u] = true; });
          want[abs('play')] = true;
          return cache.keys().then(function (keys) {
            return Promise.all(keys.filter(function (req) {
              // Only versioned scripts and styles go: pictures seen before stay useful.
              return !want[req.url] && /\/(js|css)\/[^?]+\.(js|css)\?v=/.test(req.url);
            }).map(function (req) { return cache.delete(req); }));
          });
        });
      }).then(function () { return true; }).catch(function () { return false; });
    },

    /* ---------------- Screens ---------------- */

    /* The row on a game's page: Download for offline / Ready offline · Remove. */
    detailsRow: function (def) {
      var box = FF.ui.div('details__section offline-row');
      var off = null;
      function render() {
        FF.ui.clear(box);
        var b = busy[def.id];
        var head = FF.ui.div('offline-row__text');
        if (b) {
          head.appendChild(FF.ui.el('strong', {}, t('offlineDownloading', 'Downloading for offline…')));
          head.appendChild(FF.ui.span('details__note', b.total ? Math.round(b.done / b.total * 100) + '%' : ''));
          box.appendChild(FF.Icons.icon('download'));
          box.appendChild(head);
          return;
        }
        FF.Offline.status(def.id).then(function (st) {
          if (busy[def.id]) return;
          FF.ui.clear(box);
          var ready = st === 'ready' && FF.Offline.isSaved(def.id);
          box.appendChild(FF.Icons.icon(ready ? 'check-circle' : 'download'));
          var txt = FF.ui.div('offline-row__text');
          txt.appendChild(FF.ui.el('strong', {}, ready ? t('offlineReady', 'Ready to play offline') : t('offlinePlay', 'Play without internet')));
          txt.appendChild(FF.ui.span('details__note', ready
            ? t('offlineReadyNote', 'This game works with no internet on this device.')
            : t('offlineNote', 'Download it once and play anywhere, even with no data.')));
          box.appendChild(txt);
          if (ready) {
            box.appendChild(FF.UI.button(t('remove', 'Remove'), { class: 'btn-sm', icon: 'trash', onClick: function () { FF.Offline.remove(def.id); } }));
          } else if (!online()) {
            box.appendChild(FF.ui.span('details__note', t('offlineNeedNet', 'Connect to download')));
          } else {
            box.appendChild(FF.UI.button(t('download', 'Download'), { class: 'btn-sm btn-primary', icon: 'download', onClick: function () {
              FF.Offline.download(def.id).then(function () {
                if (FF.UI.toast) FF.UI.toast(t('offlineDone', '{name} is ready to play offline.', { name: def.name }));
              }, function () {
                if (FF.UI.toast) FF.UI.toast(t('offlineFailed', 'The download did not finish. Check your connection and try again.'));
              });
            } }));
          }
        });
      }
      off = FF.Offline.onChange(function (id) {
        // The page was left: stop listening.
        if (!box.isConnected) { if (off) off(); off = null; return; }
        if (id === def.id) render();
      });
      render();
      return box;
    },

    /* Settings > Offline: every game that can be saved, and a Download all. */
    settingsPanel: function (panel) {
      var off = null;
      var wrap = FF.ui.div('');
      panel.appendChild(wrap);
      var drawn = 0;
      function render() {
        if (!wrap.isConnected && off) { off(); off = null; return; }
        if (!supported()) {
          FF.ui.clear(wrap);
          FF.App.settingsSection(wrap, 'download', t('offlineGames', 'Offline games'), [
            FF.ui.el('p', { class: 'details__note' }, t('offlineUnsupported', 'This browser cannot save games for offline play. Open PlayMona in Chrome, Edge, Safari or Firefox.'))
          ]);
          return;
        }
        // Every status first, then one redraw: no flicker while a download reports progress.
        var mine = ++drawn;
        Promise.all(GAMES.map(function (id) { return FF.Offline.status(id); })).then(function (states) {
          if (mine !== drawn) return;
          draw(states);
        });
      }
      function draw(states) {
        FF.ui.clear(wrap);
        var rows = [FF.ui.el('p', { class: 'details__note' }, t('offlineIntro', 'Save these games on this device and play them with no internet. Download while you are online; they then work anywhere.'))];
        var missing = [];
        GAMES.forEach(function (id, i) {
          var def = FF.Games.get(id);
          if (!def) return;
          var row = FF.ui.div('offline-game');
          row.appendChild(FF.ui.el('span', { class: 'offline-game__cover', style: { backgroundImage: FF.Assets.artUrl('covers', id) } }));
          var txt = FF.ui.div('offline-game__text');
          txt.appendChild(FF.ui.el('strong', {}, def.name));
          var note = FF.ui.span('details__note', '');
          txt.appendChild(note);
          row.appendChild(txt);
          var act = FF.ui.div('offline-game__act');
          row.appendChild(act);
          rows.push(row);
          var b = busy[id];
          if (b) { note.textContent = t('offlineDownloading', 'Downloading for offline…') + (b.total ? ' ' + Math.round(b.done / b.total * 100) + '%' : ''); return; }
          if (FF.Access && FF.Access.canPlay && !FF.Access.canPlay(id)) {
            note.textContent = t('offlineLocked', 'Create a free account to play this one.');
            return;
          }
          if (states[i] === 'ready' && FF.Offline.isSaved(id)) {
            note.textContent = t('offlineReady', 'Ready to play offline');
            act.appendChild(FF.UI.button(t('play', 'Play'), { class: 'btn-sm btn-primary', icon: 'play', onClick: function () { FF.GameFlow.launch(id); } }));
            act.appendChild(FF.UI.iconButton('trash', t('removeNamed', 'Remove {name}', { name: def.name }), function () { FF.Offline.remove(id); }));
          } else {
            missing.push(id);
            note.textContent = online() ? t('offlineNotSaved', 'Not downloaded') : t('offlineNeedNet', 'Connect to download');
            if (online()) act.appendChild(FF.UI.button(t('download', 'Download'), { class: 'btn-sm', icon: 'download', onClick: function () { dl([id]); } }));
          }
        });
        // Nothing left to download (or a download running): no Download all.
        if (missing.length && online() && !GAMES.some(function (id) { return busy[id]; })) {
          var all = FF.UI.button(t('offlineAll', 'Download all'), { class: 'btn-primary', icon: 'download', onClick: function () { dl(missing.slice()); } });
          all.classList.add('offline-all');
          rows.push(all);
        }
        FF.App.settingsSection(wrap, 'download', t('offlineGames', 'Offline games'), rows);
      }
      function dl(ids) {
        // One at a time: the shared app files are saved once.
        ids.reduce(function (p, id) { return p.then(function () { return FF.Offline.download(id).catch(function () { failed = true; }); }); }, Promise.resolve())
          .then(function () {
            if (FF.UI.toast) FF.UI.toast(failed ? t('offlineFailed', 'The download did not finish. Check your connection and try again.') : t('offlineAllDone', 'Your offline games are ready.'));
            failed = false;
          });
      }
      var failed = false;
      var pending = false;
      off = FF.Offline.onChange(function () {
        // Progress comes fast: redraw at most a few times a second.
        if (pending) return;
        pending = true;
        setTimeout(function () { pending = false; render(); }, 250);
      });
      render();
    },

    /* Home, when there is no internet: say so and offer the saved games. */
    offlineBanner: function () {
      if (online()) return null;
      var list = saved().filter(function (id) { return FF.Games.get(id); });
      var b = FF.ui.el('div', { class: 'notice notice--info offline-banner', role: 'status' });
      b.appendChild(FF.Icons.icon('wifi'));
      var txt = FF.ui.div('notice__text');
      txt.appendChild(document.createTextNode(list.length
        ? t('offlineHome', 'You are offline. These games are saved on this device:')
        : t('offlineHomeNone', 'You are offline. Next time you are online, download games in Settings > Offline games to play them anywhere.')));
      if (list.length) {
        var chips = FF.ui.div('offline-banner__games');
        list.forEach(function (id) {
          var def = FF.Games.get(id);
          chips.appendChild(FF.UI.button(def.name, { class: 'btn-sm', icon: 'play', onClick: function () { FF.GameFlow.launch(id); } }));
        });
        txt.appendChild(chips);
      }
      b.appendChild(txt);
      return b;
    },

    init: function () {
      if (!supported() || FF.Offline._inited) return;
      FF.Offline._inited = true;
      // A quiet top-up a few seconds after an online start, and when the connection comes back.
      var later = function () { setTimeout(function () { FF.Offline.refresh(); }, 4000); };
      if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
      window.addEventListener('online', later);
    }
  };

  FF.Offline.init();
})();
