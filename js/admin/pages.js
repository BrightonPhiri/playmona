/* ============================================================
   PLAYMONA — admin/pages.js
   The admin portal's pages: Usage, Games, Players, Live rooms,
   Daily & leaderboards, and the Settings pages (General, Online
   features, Guests). The dashboard is js/admin/dashboard.js.
   Each page is a function (main) that draws into the main area
   and loads its own data.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var D = function () { return FF.AdminData; };
  var C = function () { return FF.AdminCharts; };
  var el = function (tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); };
  var icon = function (k) { return FF.Icons.icon(k); };

  /* ---------- Small helpers ---------- */
  function dayKey(d) { return d.toISOString().slice(0, 10); }
  function lastDays(n, offset) {
    var out = [];
    var now = new Date();
    for (var i = n - 1 + (offset || 0); i >= (offset || 0); i--) {
      var d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      out.push(dayKey(d));
    }
    return out;
  }
  function shortDate(key) {
    var d = new Date(key + 'T00:00:00Z');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }
  function longDate(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function ago(ts) {
    if (!ts) return '—';
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    if (s < 86400 * 30) return Math.round(s / 86400) + ' days ago';
    return longDate(ts);
  }
  function num(n) { return (n || 0).toLocaleString(); }
  function catName(c) { return c ? c.charAt(0).toUpperCase() + c.slice(1) : ''; }
  function gameName(id) { var g = FF.Games.get(id); return g ? g.name : id; }
  function allGames() { return FF.Games._order.map(function (id) { return FF.Games.get(id); }); }

  function head(title, sub, actions) {
    var h = el('div', { class: 'admin-page-head' });
    var text = el('div', {});
    text.appendChild(el('h1', { class: 'page-title' }, title));
    if (sub) text.appendChild(el('p', { class: 'page-sub' }, sub));
    h.appendChild(text);
    if (actions) h.appendChild(actions);
    return h;
  }
  function card(title, sub) {
    var c = el('section', { class: 'admin-card' });
    if (title) c.appendChild(el('h2', { class: 'admin-card__title' }, title));
    if (sub) c.appendChild(el('p', { class: 'admin-card__sub' }, sub));
    return c;
  }
  function loading(target) { target.appendChild(FF.UI.loading('Loading…')); }
  function failed(target, e) {
    FF.ui.clear(target);
    var msg = (e && e.code === 'PERMISSION_DENIED') || /permission/i.test(e && e.message)
      ? 'The database refused this. Publish the latest database.rules.json, then try again.'
      : 'Could not load this. Check the connection and try again.';
    target.appendChild(el('p', { class: 'admin-error' }, msg));
  }
  function saved(ok) {
    FF.UI.toast(ok === false ? 'Not saved. Check the connection and try again.' : 'Saved', ok === false ? { type: 'error' } : null);
  }
  function selectBox(label, options, value, onChange) {
    var s = el('select', { class: 'input admin-select', 'aria-label': label });
    options.forEach(function (o) {
      var opt = el('option', { value: o.value }, o.label);
      if (String(o.value) === String(value)) opt.selected = true;
      s.appendChild(opt);
    });
    s.addEventListener('change', function () { onChange(s.value); });
    return s;
  }
  function miniSwitch(label, on, onChange) {
    var sw = el('button', { type: 'button', class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': label });
    sw.appendChild(FF.ui.div('switch__knob', ''));
    sw.addEventListener('click', function () {
      var next = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', next ? 'true' : 'false');
      sw.classList.toggle('on', next);
      onChange(next, sw);
    });
    return sw;
  }
  function setSwitch(sw, on) { sw.setAttribute('aria-checked', on ? 'true' : 'false'); sw.classList.toggle('on', on); }

  /* ---------- Sums over a set of days ---------- */
  var COUNTERS = ['plays', 'onlinePlays', 'guestPlays', 'signups', 'installs', 'rooms', 'watchers'];
  function summarise(days, keys) {
    var sum = { accounts: {}, guests: {}, games: {}, visitors: {}, landingOnly: 0 };
    COUNTERS.forEach(function (c) { sum[c] = 0; });
    keys.forEach(function (k) {
      var d = days[k] || {};
      COUNTERS.forEach(function (c) { sum[c] += typeof d[c] === 'number' ? d[c] : 0; });
      Object.keys(d.active || {}).forEach(function (u) { (d.active[u] === 'g' ? sum.guests : sum.accounts)[u] = true; });
      Object.keys(d.games || {}).forEach(function (g) { sum.games[g] = (sum.games[g] || 0) + (d.games[g] || 0); });
      Object.keys(d.visitors || {}).forEach(function (v) { sum.visitors[v] = true; });
    });
    sum.visitorCount = Object.keys(sum.visitors).length;
    sum.activeAccounts = Object.keys(sum.accounts).length;
    sum.activeGuests = Object.keys(sum.guests).length;
    sum.active = sum.activeAccounts + sum.activeGuests;
    return sum;
  }
  function activeOn(days, k) { return Object.keys((days[k] || {}).active || {}).length; }
  function visitorsOn(days, k) { return Object.keys((days[k] || {}).visitors || {}).length; }

  /* A stat tile. With onOpen it becomes a button that opens the details. */
  function tile(label, value, prev, note, onOpen) {
    var t = onOpen
      ? el('button', { type: 'button', class: 'kpi-tile kpi-tile--link', 'aria-haspopup': 'dialog', title: 'Show details' })
      : el('div', { class: 'kpi-tile' });
    var top = el('span', { class: 'kpi-tile__label' }, label);
    if (onOpen) {
      top.appendChild(icon('chevron-right'));
      t.addEventListener('click', onOpen);
    }
    t.appendChild(top);
    t.appendChild(el('strong', { class: 'kpi-tile__value' }, FF.AdminCharts.compact(value || 0)));
    if (prev != null) {
      var delta;
      if (!prev && !value) delta = el('span', { class: 'kpi-tile__delta' }, 'No change');
      else if (!prev) delta = el('span', { class: 'kpi-tile__delta is-up' }, 'New this period');
      else {
        var pct = Math.round(((value - prev) / prev) * 100);
        delta = el('span', { class: 'kpi-tile__delta ' + (pct > 0 ? 'is-up' : pct < 0 ? 'is-down' : '') },
          (pct > 0 ? '▲ +' : pct < 0 ? '▼ ' : '') + pct + '% vs previous');
      }
      t.appendChild(delta);
    }
    if (note) t.appendChild(el('span', { class: 'kpi-tile__note' }, note));
    return t;
  }

  function dailyTable(keys, days) {
    var det = el('details', { class: 'admin-table-toggle' });
    det.appendChild(el('summary', {}, 'Show the numbers by day'));
    var wrap = el('div', { class: 'admin-table-wrap' });
    var tbl = el('table', { class: 'admin-table admin-table--num' });
    tbl.appendChild(el('thead', {}, [el('tr', {}, ['Day', 'Visitors', 'Active', 'Games played', 'Online', 'Guest plays', 'Sign-ups', 'Installs', 'Rooms'].map(function (h) { return el('th', { scope: 'col' }, h); }))]));
    var body = el('tbody');
    keys.slice().reverse().forEach(function (k) {
      var d = days[k] || {};
      body.appendChild(el('tr', {}, [
        el('th', { scope: 'row' }, shortDate(k)),
        el('td', {}, num(visitorsOn(days, k))),
        el('td', {}, num(activeOn(days, k))),
        el('td', {}, num(d.plays)), el('td', {}, num(d.onlinePlays)), el('td', {}, num(d.guestPlays)),
        el('td', {}, num(d.signups)), el('td', {}, num(d.installs)), el('td', {}, num(d.rooms))
      ]));
    });
    tbl.appendChild(body);
    wrap.appendChild(tbl);
    det.appendChild(wrap);
    return det;
  }

  /* Site > Leaderboards: who gets the "top N" celebration, games shown first, and the daily
     challenge's game for the next 7 days (js/leaderboards.js, api/lib/Leaderboards.php). */
  function leaderboardCard(site) {
    var LB = FF.Leaderboards;
    var cfg = Object.assign({ celebrateTop: 20, pinned: [] }, site.leaderboard || {});
    var c = card('Leaderboards', 'Players in the top N of a board get confetti and a link to their place. Every solo game counts, on any settings. Switch games off the leaderboards on the Games page.');

    // Placeholder scores (js/lbFill.js): saved the moment the switch moves.
    c.appendChild(FF.UI.switchRow({
      label: 'Placeholder scores',
      description: 'Made-up players fill each board (20 to 100 a game, always under 70% of a top score) so new players never see an empty board. Each real player pushes one out. Switch off to remove them from every board at once.',
      checked: cfg.placeholders !== false,
      onChange: function (on) {
        D().setPlaceholders(on).then(function () {
          cfg.placeholders = on;
          site.leaderboard = Object.assign({}, site.leaderboard || {}, { placeholders: on });
          saved();
        }, function () { saved(false); });
      }
    }));
    var id = FF.UI.uid('f');
    var top = el('input', { id: id, type: 'number', class: 'input', min: 3, max: 100, step: 1, value: String(cfg.celebrateTop) });
    c.appendChild(el('div', { class: 'field' }, [el('label', { class: 'field__label', for: id }, 'Celebrate the top'), top,
      el('span', { class: 'field__hint' }, '3 to 100. Places 1 to 10 are told "top 10", the rest "top N".')]));

    var games = LB.games().slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    var options = [{ label: 'None', value: '' }].concat(games.map(function (g) { return { label: g.name, value: g.id }; }));
    var pinBox = el('div', { class: 'admin-pins' });
    var pins = [];
    for (var i = 0; i < 3; i++) {
      var s = selectBox('Game shown first, number ' + (i + 1), options, (cfg.pinned || [])[i] || '', function () {});
      pins.push(s);
      pinBox.appendChild(s);
    }
    c.appendChild(el('div', { class: 'field' }, [el('span', { class: 'field__label' }, 'Games shown first'), pinBox,
      el('span', { class: 'field__hint' }, 'Up to three. The rest are the most played games this week, counted by the server.')]));
    var acts = el('div', { class: 'admin-actions' });
    acts.appendChild(FF.UI.button('Save leaderboards', { class: 'btn-primary', icon: 'check', onClick: function () {
      var list = pins.map(function (p) { return p.value; }).filter(function (v, j, all) { return v && all.indexOf(v) === j; });
      D().saveLeaderboard(top.value, list, cfg.placeholders).then(function (out) {
        site.leaderboard = out;
        top.value = String(out.celebrateTop);
        saved();
      }, function () { saved(false); });
    } }));
    c.appendChild(acts);

    // The next 7 days of daily challenge games.
    c.appendChild(el('h3', { class: 'admin-card__title' }, 'Daily challenge'));
    c.appendChild(el('p', { class: 'admin-card__sub' }, 'One game a day for everyone (UTC days). The server picks each day ahead and avoids repeats within two weeks. Today is fixed once it has started.'));
    var sched = el('div', { class: 'admin-table-wrap' });
    c.appendChild(sched);
    loading(sched);
    D().get('dailyMeta').then(function (meta) {
      meta = meta || {};
      FF.ui.clear(sched);
      var tbl = el('table', { class: 'admin-table' });
      tbl.appendChild(el('thead', {}, [el('tr', {}, ['Day', 'Game', 'Picked by'].map(function (h) { return el('th', { scope: 'col' }, h); }))]));
      var body = el('tbody');
      lastDays(7, -6).forEach(function (day, i) {
        var m = meta[day] || {};
        var who = el('td', {}, m.game ? ({ server: 'PlayMona', device: 'First player', admin: 'An admin' }[m.by] || '—') : 'Not picked yet');
        var cell = el('td', {});
        if (i === 0) {
          cell.appendChild(el('span', { class: 'admin-game__name' }, m.game ? gameName(m.game) : 'Picked when someone opens it'));
        } else {
          cell.appendChild(selectBox('Daily challenge game on ' + shortDate(day), [{ label: 'Let PlayMona pick', value: '' }].concat(options.slice(1)), m.game || '', function (v) {
            D().setDailyGame(day, v).then(function () { who.textContent = v ? 'An admin' : 'Not picked yet'; saved(); }, function () { saved(false); });
          }));
        }
        body.appendChild(el('tr', {}, [el('th', { scope: 'row' }, (i === 0 ? 'Today · ' : '') + shortDate(day)), cell, who]));
      });
      tbl.appendChild(body);
      sched.appendChild(tbl);
    }).catch(function (e) { failed(sched, e); });
    return c;
  }

  var state = { range: 7, userSort: 'lastSeen', userKind: 'accounts' };

  // Shared with js/admin/details.js.
  FF.AdminKit = {
    el: el, icon: icon, card: card, tile: tile, loading: loading, failed: failed,
    shortDate: shortDate, longDate: longDate, ago: ago, num: num, catName: catName, gameName: gameName,
    head: head, saved: saved, lastDays: lastDays, summarise: summarise, activeOn: activeOn, visitorsOn: visitorsOn
  };

  FF.AdminPages = {
    /* ================= Overview ================= */
    /* ================= Players: Usage (visitors, plays, sign-ups) ================= */
    usage: function (main) {
      var range = FF.UI.segmented({
        label: 'Time range', value: state.range,
        options: [{ label: '7 days', value: 7 }, { label: '30 days', value: 30 }, { label: '90 days', value: 90 }],
        onChange: function (v) { state.range = v; draw(); }
      });
      main.appendChild(head('Usage', 'How PlayMona is being used. Days are UTC dates.', range));
      var body = el('div', { class: 'admin-stack' });
      main.appendChild(body);

      function draw() {
        FF.ui.clear(body);
        loading(body);
        var n = state.range;
        var keys = lastDays(n);
        var prevKeys = lastDays(n, n);
        Promise.all([
          D().daysFrom(prevKeys[0]),
          D().get('stats/totals'),
          // Accounts that finished sign-up (each has a username). Not the public counter,
          // which only goes up, so deleted accounts would stay in it.
          D().accounts().then(function (a) { return a.length; })
        ]).then(function (res) {
          var days = res[0] || {}, totals = res[1] || {}, players = res[2] || 0;
          var now = summarise(days, keys), prev = summarise(days, prevKeys);
          FF.ui.clear(body);

          // What the detail windows need (js/admin/details.js).
          var ctx = { range: n, keys: keys, prevKeys: prevKeys, days: days, now: now, prev: prev };
          var open = function (kind) { return function () { FF.AdminDetails.open(kind, ctx); }; };

          var tiles = el('div', { class: 'kpi-grid' });
          tiles.appendChild(tile('Visitors', now.visitorCount, prev.visitorCount, 'Devices that opened PlayMona, played or not', open('visitors')));
          tiles.appendChild(tile('Active players', now.active, prev.active, num(now.activeAccounts) + ' with accounts, ' + num(now.activeGuests) + ' guests', open('active')));
          tiles.appendChild(tile('Games played', now.plays, prev.plays, num(now.onlinePlays) + ' online, ' + num(now.guestPlays) + ' by guests', open('games')));
          tiles.appendChild(tile('New sign-ups', now.signups, prev.signups, null, open('signups')));
          tiles.appendChild(tile('App installs', now.installs, prev.installs, null, open('installs')));
          tiles.appendChild(tile('Rooms created', now.rooms, prev.rooms, null, open('rooms')));
          tiles.appendChild(tile('Watch views', now.watchers, prev.watchers, 'Times someone opened a game to watch'));
          body.appendChild(tiles);

          var all = card('All time');
          var allRow = el('div', { class: 'kpi-grid kpi-grid--quiet' });
          allRow.appendChild(tile('Registered players', players, null, 'Open the player list', function () { window.location.hash = 'users'; }));
          allRow.appendChild(tile('Games played', totals.plays || 0));
          allRow.appendChild(tile('Online games', totals.onlinePlays || 0));
          allRow.appendChild(tile('App installs', totals.installs || 0));
          all.appendChild(allRow);
          all.appendChild(el('p', { class: 'admin-card__sub' }, 'Counting started on 23 Oct 2026 (visitors later that day); registered players are accounts that finished sign-up.'));

          var points = function (fn) { return keys.map(function (k) { return { key: k, label: shortDate(k), value: fn(k) }; }); };
          var visitCard = card('Visitors per day', 'Each device counts once a day, whether or not it played.');
          var c0 = el('div', { class: 'chart-box' });
          visitCard.appendChild(c0);
          var activeCard = card('Active players per day', 'Opened the app signed in or as a guest. Each person counts once a day.');
          var c2 = el('div', { class: 'chart-box' });
          activeCard.appendChild(c2);
          body.appendChild(el('div', { class: 'admin-grid-2' }, [visitCard, activeCard]));
          var playsCard = card('Games played per day');
          var c1 = el('div', { class: 'chart-box' });
          playsCard.appendChild(c1);
          C().line(c0, points(function (k) { return visitorsOn(days, k); }), { label: 'Visitors per day' });
          C().line(c2, points(function (k) { return activeOn(days, k); }), { label: 'Active players per day' });

          var top = card('Most played games', 'In the last ' + n + ' days.');
          var rows = Object.keys(now.games).map(function (id) {
            var g = FF.Games.get(id);
            return { label: gameName(id), sub: g ? catName(g.category) : '', value: now.games[id] };
          }).sort(function (a, b) { return b.value - a.value; }).slice(0, 10);
          if (rows.length) { var c3 = el('div'); top.appendChild(c3); C().bars(c3, rows, { unit: 'plays' }); }
          else top.appendChild(el('p', { class: 'admin-empty' }, 'No games played in this period yet.'));

          body.appendChild(el('div', { class: 'admin-grid-2' }, [playsCard, top]));
          C().columns(c1, points(function (k) { return (days[k] || {}).plays || 0; }), { label: 'Games played per day' });
          body.appendChild(all);
          body.appendChild(dailyTable(keys, days));
        }).catch(function (e) { failed(body, e); });
      }
      draw();
    },

    /* ================= Games ================= */
    games: function (main) {
      main.appendChild(head('Games', 'Switch games on or off, choose what guests can play, which games the daily challenge picks from, and set badges. Players get changes the next time they open PlayMona.'));
      var tools = el('div', { class: 'admin-tools' });
      var search = el('input', { class: 'input', type: 'search', placeholder: 'Find a game', 'aria-label': 'Find a game' });
      tools.appendChild(search);
      var counts = el('span', { class: 'admin-tools__note' });
      tools.appendChild(counts);
      main.appendChild(tools);
      var box = el('div', { class: 'admin-table-wrap' });
      main.appendChild(box);
      loading(box);

      Promise.all([D().config(), D().daysFrom(lastDays(7)[0])]).then(function (res) {
        var games = (res[0] && res[0].games) || {};
        FF.GameConfig._set({ games: games, site: (res[0] && res[0].site) || {} });
        var week = summarise(res[1] || {}, lastDays(7));
        FF.ui.clear(box);

        var tbl = el('table', { class: 'admin-table admin-games' });
        tbl.appendChild(el('thead', {}, [el('tr', {}, ['Game', 'Plays (7 days)', 'On', 'Guests', 'Leaderboards', 'Daily', 'Access', 'Free plays', 'Badge'].map(function (h) { return el('th', { scope: 'col' }, h); }))]));
        var tbody = el('tbody');
        var rows = [];

        function updateCounts() {
          var list = allGames();
          var on = list.filter(function (g) { return FF.GameConfig.game(g.id).enabled; }).length;
          var guest = list.filter(function (g) { var c = FF.GameConfig.game(g.id); return c.enabled && c.guest; }).length;
          counts.textContent = on + ' of ' + list.length + ' on · ' + guest + ' open to guests';
        }

        allGames().forEach(function (g) {
          var cfg = FF.GameConfig.game(g.id);
          var tr = el('tr', { dataset: { name: (g.name + ' ' + g.category).toLowerCase() } });
          function save(patch) {
            var cur = FF.GameConfig.game(g.id);
            var next = Object.assign({}, cur, patch);
            if (!next.badge) delete next.badge;
            games[g.id] = next;
            FF.GameConfig._set({ games: games, site: (res[0] && res[0].site) || {} });
            updateCounts();
            tr.classList.toggle('is-off', !next.enabled);
            return D().saveGame(g.id, next).then(function () { saved(); }, function () { saved(false); });
          }
          tr.classList.toggle('is-off', !cfg.enabled);
          var nameCell = el('th', { scope: 'row' });
          nameCell.appendChild(el('span', { class: 'admin-game__name' }, g.name));
          nameCell.appendChild(el('span', { class: 'admin-game__cat' }, catName(g.category)));
          tr.appendChild(nameCell);
          tr.appendChild(el('td', { class: 'num' }, num(week.games[g.id])));
          tr.appendChild(el('td', {}, [miniSwitch('Show ' + g.name + ' to players', cfg.enabled, function (on) { save({ enabled: on }); })]));
          tr.appendChild(el('td', {}, [miniSwitch('Guests can play ' + g.name, cfg.guest, function (on) { save({ guest: on }); })]));
          // Party and creative games never count (people judge them), so they have no switch.
          tr.appendChild(el('td', {}, FF.Leaderboards && FF.Leaderboards.eligible(g)
            ? [miniSwitch(g.name + ' on the daily challenge and leaderboards', cfg.ranked !== false, function (on) { save({ ranked: on }); })]
            : [el('span', { class: 'admin-game__cat', title: 'Party and creative games are not on leaderboards' }, '—')]));
          // The daily challenge picks only from these: switch a game on once the Content Studio makes its videos.
          tr.appendChild(el('td', {}, FF.Leaderboards && FF.Leaderboards.eligible(g)
            ? [miniSwitch(g.name + ' in the daily challenge', cfg.daily, function (on) { save({ daily: on }); })]
            : [el('span', { class: 'admin-game__cat', title: 'Party and creative games are not in the daily challenge' }, '—')]));
          var free = el('input', { class: 'input admin-num', type: 'number', min: 0, max: 100, value: cfg.freePlays, 'aria-label': 'Free plays a day for ' + g.name });
          free.disabled = cfg.tier !== 'limited';
          free.addEventListener('change', function () { save({ freePlays: Math.max(0, Math.min(100, parseInt(free.value, 10) || 0)) }); });
          tr.appendChild(el('td', {}, [selectBox('Access for ' + g.name, [
            { label: 'Free', value: 'free' }, { label: 'Free plays, then Plus', value: 'limited' }, { label: 'Plus only', value: 'premium' }
          ], cfg.tier, function (v) { free.disabled = v !== 'limited'; save({ tier: v }); })]));
          tr.appendChild(el('td', {}, [free]));
          tr.appendChild(el('td', {}, [selectBox('Badge for ' + g.name, [
            { label: 'None', value: '' }, { label: 'New', value: 'new' }, { label: 'Hot', value: 'hot' }
          ], cfg.badge || '', function (v) { save({ badge: v || null }); })]));
          rows.push(tr);
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        box.appendChild(tbl);
        box.appendChild(el('p', { class: 'admin-card__sub' }, 'Access and free plays are saved now and take effect when payments arrive (phase 2). Guests can play only the games marked for guests.'));
        updateCounts();
        search.addEventListener('input', function () {
          var q = search.value.trim().toLowerCase();
          rows.forEach(function (r) { r.hidden = !!q && r.dataset.name.indexOf(q) === -1; });
        });
      }).catch(function (e) { failed(box, e); });
    },

    /* ================= Players: accounts and guests ================= */
    users: function (main) {
      main.appendChild(head('Players', 'Everyone with an account, and guests who play without one.'));
      var kindSwitch = FF.UI.segmented({
        label: 'Show', value: state.userKind,
        options: [{ label: 'Accounts', value: 'accounts', icon: 'user' }, { label: 'Guests', value: 'guests', icon: 'users' }],
        onChange: function (v) { state.userKind = v; state.userSort = 'lastSeen'; FF.AdminPages.users(FF.ui.clear(main)); }
      });
      main.appendChild(el('div', { class: 'admin-tools' }, [kindSwitch]));
      var guests = state.userKind === 'guests';
      var root = guests ? 'guestIndex' : 'userIndex';

      var summary = el('div', { class: 'kpi-grid kpi-grid--quiet' });
      main.appendChild(summary);
      var tools = el('div', { class: 'admin-tools' });
      var search = el('input', { class: 'input', type: 'search', placeholder: guests ? 'Search guests, e.g. Guest012' : 'Search by username', 'aria-label': guests ? 'Search guests' : 'Search by username' });
      tools.appendChild(search);
      tools.appendChild(FF.UI.segmented({
        label: 'Sort players', value: state.userSort, compact: true,
        options: [
          { label: 'Recently active', value: 'lastSeen' },
          { label: guests ? 'Newest' : 'Newest', value: guests ? 'firstSeen' : 'createdAt' },
          { label: 'Most games', value: 'plays' }
        ],
        onChange: function (v) { state.userSort = v; search.value = ''; list(); }
      }));
      main.appendChild(tools);
      var box = el('div', { class: 'admin-table-wrap' });
      main.appendChild(box);
      var bans = {};
      var todayKey = lastDays(1)[0];

      function activeToday(days, kind) {
        var a = ((days || {})[todayKey] || {}).active || {};
        return Object.keys(a).filter(function (u) { return a[u] === kind; }).length;
      }

      // Accounts from before the list existed are added first, so the list matches the total.
      var ready = guests ? Promise.resolve(null) : D().fillPlayerList().catch(function () { return null; });

      ready.then(function (accountCount) {
        return Promise.all([
          guests ? D().get('stats/guestSeq') : Promise.resolve(accountCount),
          D().daysFrom(todayKey)
        ]);
      }).then(function (res) {
        if (guests) {
          summary.appendChild(tile('Guests so far', res[0] || 0, null, 'Each device that played as a guest'));
          summary.appendChild(tile('Guests active today', activeToday(res[1], 'g')));
        } else {
          summary.appendChild(tile('Registered players', res[0] || 0));
          summary.appendChild(tile('Active today', activeToday(res[1], 'u')));
        }
      }).catch(function () {});

      function seen(ts) { return ts ? ago(ts) : 'Before 23 Oct'; }

      function suspendButton(r, label, rows) {
        var banned = !!bans[r.key];
        return FF.UI.button(banned ? 'Restore' : 'Suspend', { class: 'btn-sm ' + (banned ? '' : 'btn-ghost'), onClick: function () {
          if (banned) {
            D().unban(r.key).then(function () { delete bans[r.key]; saved(); render(rows); }, function () { saved(false); });
            return;
          }
          FF.UI.confirm({
            title: 'Suspend ' + label + '?',
            body: 'They can still open PlayMona, but cannot save progress, join rooms or post scores until you restore them.',
            confirmLabel: 'Suspend', danger: true,
            onConfirm: function () {
              D().ban(r.key, 'Suspended from the admin portal').then(function () { bans[r.key] = { t: Date.now() }; saved(); render(rows); }, function () { saved(false); });
            }
          });
        } });
      }

      // Takes down a profile photo; the player gets a character instead.
      function photoButton(r, label, rows) {
        return FF.UI.button('Remove photo', { class: 'btn-sm btn-ghost', icon: 'trash', onClick: function () {
          FF.UI.confirm({
            title: 'Remove ' + label + '’s photo?',
            body: 'The photo is deleted and they get a character instead. They can upload a new photo later; suspend them if they keep posting bad ones.',
            confirmLabel: 'Remove photo', danger: true,
            onConfirm: function () {
              FF.Billing.api('POST', '/admin/avatar/remove', { uid: r.key }).then(function (data) {
                r.avatar = data.avatar;
                saved();
                render(rows);
              }, function (e) {
                saved(false);
                FF.UI.toast(e.message, { type: 'error' });
              });
            }
          });
        } });
      }

      function render(rows) {
        FF.ui.clear(box);
        if (!rows.length) {
          box.appendChild(el('p', { class: 'admin-empty' }, search.value ? 'Nobody matches that.' :
            (guests ? 'No guests yet. Guests appear here the first time they play without an account.' : 'No accounts yet.')));
          return;
        }
        var tbl = el('table', { class: 'admin-table' });
        var cols = guests ? ['Guest', 'First seen', 'Last seen', 'Games', 'App', 'Status', ''] : ['Player', 'Joined', 'Last seen', 'Games', 'App', 'Status', ''];
        tbl.appendChild(el('thead', {}, [el('tr', {}, cols.map(function (h) { return el('th', { scope: 'col' }, h); }))]));
        var tbody = el('tbody');
        rows.forEach(function (r) {
          var banned = !!bans[r.key];
          var who = el('th', { scope: 'row', class: 'admin-user' });
          if (r.avatar && FF.Avatars) who.appendChild(FF.Avatars.img(r.avatar, 'admin-user__ava'));
          var names = el('span', { class: 'admin-user__names' });
          var label;
          if (guests) {
            label = r.name || 'Guest';
            names.appendChild(el('span', { class: 'admin-user__name' }, label));
            var numberName = r.number ? FF.Track.guestName(r.number) : '';
            names.appendChild(el('span', { class: 'admin-user__handle' }, numberName && numberName !== label ? numberName : 'Guest'));
          } else {
            label = r.displayName || 'Player';
            names.appendChild(el('span', { class: 'admin-user__name' }, label));
            names.appendChild(el('span', { class: 'admin-user__handle' }, r.username ? '@' + r.username : (r.provider || '')));
          }
          who.appendChild(names);
          tbody.appendChild(el('tr', {}, [who,
            el('td', {}, guests ? longDate(r.firstSeen) : (r.createdAt ? longDate(r.createdAt) : '—')),
            el('td', {}, seen(r.lastSeen)),
            el('td', { class: 'num' }, num(r.plays)),
            el('td', {}, r.installed ? 'Installed' : '—'),
            el('td', {}, banned ? [el('span', { class: 'badge badge--danger' }, 'Suspended')] : '—'),
            el('td', { class: 'admin-row-actions' }, (guests || !FF.AdminPremium ? [] : [
              FF.UI.button('Premium', { class: 'btn-sm btn-ghost', icon: 'crown', onClick: function () { FF.AdminPremium.open(r.key, label); } })
            ]).concat(!guests && FF.Avatars && FF.Avatars.isPhoto(r.avatar) && FF.Billing ? [photoButton(r, label, rows)] : [], [
              suspendButton(r, label, rows)
            ]))
          ]));
        });
        tbl.appendChild(tbody);
        box.appendChild(tbl);
        if (rows.length >= 50 && !search.value) box.appendChild(el('p', { class: 'admin-card__sub admin-table-note' }, 'Showing 50. Search to find someone else.'));
      }

      function list() {
        FF.ui.clear(box);
        loading(box);
        var q = search.value.trim();
        // After the fill-in, so accounts from before the list existed are included.
        ready.then(function () {
          var rows = q ? (guests ? D().searchGuests(q) : D().searchUsers(q)) : D().usersBy(state.userSort, 50, root);
          return Promise.all([rows, D().bans()]);
        }).then(function (res) {
          bans = res[1] || {};
          render(res[0] || []);
        }).catch(function (e) { failed(box, e); });
      }
      var timer = null;
      search.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(list, 300); });
      list();
    },

    /* ================= Live rooms ================= */
    rooms: function (main) {
      var refresh = FF.UI.button('Refresh', { class: 'btn-sm', icon: 'arrows-left-right', onClick: function () { draw(); } });
      main.appendChild(head('Live rooms', 'Online rooms open right now, whether they are on Watch live, and how many people are watching.', refresh));
      var box = el('div', { class: 'admin-stack' });
      main.appendChild(box);

      function draw() {
        FF.ui.clear(box);
        loading(box);
        D().rooms().then(function (all) {
          FF.ui.clear(box);
          var now = Date.now();
          var codes = Object.keys(all || {});
          var live = codes.map(function (code) {
            var r = all[code] || {}, meta = r.meta || {}, players = r.players || {};
            var ids = Object.keys(players);
            return {
              code: code, meta: meta,
              total: ids.length,
              online: ids.filter(function (u) { return players[u] && players[u].online; }).length,
              host: (players[meta.hostUid] || {}).name || '—',
              voice: Object.keys(r.voice || {}).length,
              delisted: !!(r.admin && r.admin.delisted)
            };
          }).filter(function (r) { return r.online > 0 && (!r.meta.expiresAt || r.meta.expiresAt > now); })
            .sort(function (a, b) { return (b.meta.createdAt || 0) - (a.meta.createdAt || 0); });

          var tiles = el('div', { class: 'kpi-grid kpi-grid--quiet' });
          tiles.appendChild(tile('Open rooms', live.length));
          tiles.appendChild(tile('Players in rooms', live.reduce(function (s, r) { return s + r.online; }, 0)));
          tiles.appendChild(tile('Old rooms stored', codes.length - live.length, null, 'Finished or expired'));
          box.appendChild(tiles);

          if (!live.length) { box.appendChild(el('p', { class: 'admin-empty' }, 'No rooms are open right now.')); return; }
          box._live = live;
          var watchCodes = live.map(function (r) { return r.meta.watchCode; }).filter(Boolean);
          D().watcherCounts(watchCodes).then(function (counts) { drawTable(counts); }, function () { drawTable({}); });
        }).catch(function (e) { failed(box, e); });

        function drawTable(counts) {
          var live = box._live;
          var wrap = el('div', { class: 'admin-table-wrap' });
          var tbl = el('table', { class: 'admin-table' });
          tbl.appendChild(el('thead', {}, [el('tr', {}, ['Room', 'Game', 'Status', 'Players', 'Host', 'Voice', 'Watch live', 'Watching', 'Opened', ''].map(function (h) { return el('th', { scope: 'col' }, h); }))]));
          var tbody = el('tbody');
          live.forEach(function (r) {
            tbody.appendChild(el('tr', {}, [
              el('th', { scope: 'row' }, [el('code', {}, r.code)]),
              el('td', {}, r.meta.gameId ? gameName(r.meta.gameId) : 'Choosing a game'),
              el('td', {}, catName(r.meta.status || '')),
              el('td', { class: 'num' }, r.online + (r.total > r.online ? ' of ' + r.total : '')),
              el('td', {}, r.host),
              el('td', { class: 'num' }, r.voice ? r.voice + ' talking' : '—'),
              el('td', {}, r.delisted ? 'Removed' : (r.meta.public === true ? 'Public' : 'Private')),
              el('td', { class: 'num' }, r.meta.watchCode ? String(counts[r.meta.watchCode] || 0) : '—'),
              el('td', {}, ago(r.meta.createdAt)),
              el('td', {}, (r.meta.public === true && !r.delisted) ? FF.UI.button('Take off Watch live', { class: 'btn-sm btn-danger-soft', onClick: function () { delist(r); } }) : '')
            ]));
          });
          tbl.appendChild(tbody);
          wrap.appendChild(tbl);
          box.appendChild(wrap);
        }
      }

      function delist(r) {
        FF.UI.confirm({
          title: 'Take this room off Watch live?',
          body: 'The host can\u2019t make it public again. Its watch link keeps working.',
          confirmLabel: 'Take it off', danger: true,
          onConfirm: function () {
            D().delistRoom(r.code, r.meta.watchCode).then(function () { saved(); draw(); }, function () { saved(false); });
          }
        });
      }
      draw();
    },

    /* ================= Settings: General ================= */
    site: function (main) {
      withSite(main, 'General', 'What every player sees: the message on the home screen, and maintenance mode.', function (box, site, save) {
        var ann = card('Announcement', 'A short message at the top of the home screen, for news like a new game. Leave it empty to hide it.');
        var text = el('textarea', { class: 'input admin-textarea', maxlength: 200, rows: 3, 'aria-label': 'Announcement' });
        text.value = site.announcement || '';
        ann.appendChild(text);
        var count = el('span', { class: 'admin-count', 'aria-live': 'polite' });
        function counted() { count.textContent = text.value.length + ' / 200'; }
        text.addEventListener('input', counted);
        counted();
        var annActs = el('div', { class: 'admin-actions' });
        annActs.appendChild(FF.UI.button('Save announcement', { class: 'btn-primary', icon: 'megaphone', onClick: function () { site.announcement = text.value.trim(); save(); } }));
        annActs.appendChild(FF.UI.button('Clear', { class: 'btn-ghost', onClick: function () { text.value = ''; counted(); site.announcement = ''; save(); } }));
        annActs.appendChild(count);
        ann.appendChild(annActs);
        box.appendChild(ann);

        var maint = card('Maintenance');
        maint.appendChild(FF.UI.switchRow({
          label: 'Maintenance mode',
          description: 'Players see "Back in a moment" instead of the app. This portal keeps working, so you can switch it off here.',
          checked: !!site.maintenance,
          onChange: function (on) {
            if (!on) { site.maintenance = false; save(); return; }
            FF.UI.confirm({
              title: 'Turn on maintenance mode?', body: 'Everyone who opens PlayMona will see the maintenance screen until you turn it off.',
              confirmLabel: 'Turn on', danger: true,
              onConfirm: function () { site.maintenance = true; save(); },
              onCancel: function () { FF.Admin.reload(); }
            });
          }
        }));
        box.appendChild(maint);
      });
    },

    /* ================= Settings: Online features ================= */
    features: function (main) {
      withSite(main, 'Online features', 'Switch a feature off to hide it from every player: its card, buttons and links go away. You still see it, marked “Off for players”, so you can test it.', function (box, site, save) {
        var feats = card('Features', 'Players pick up a change the next time they open PlayMona or come back to it.');
        [
          { key: 'rooms', label: 'Play with friends', desc: 'Private rooms with a code, and room invite links.' },
          { key: 'liveMatch', label: 'Live match', desc: 'Play with people who are online right now.' },
          { key: 'celebrations', label: 'Celebrations', desc: 'Birthdays, weddings and other events, with the wall of love and TV screen.',
            warn: 'Celebration links already shared (guest, TV and MC pages) will say it is not available until you turn it back on.' },
          { key: 'watch', label: 'Watch live', desc: 'Watching public games being played, and watch links.' },
          { key: 'daily', label: 'Daily challenge', desc: 'The game of the day and its leaderboard.' },
          { key: 'challenge', label: 'Challenge a friend', desc: 'Sending and opening score challenges.' },
          { key: 'leaderboard', label: 'Leaderboards', desc: 'The Leaderboard tab.' }
        ].forEach(function (f) {
          feats.appendChild(FF.UI.switchRow({
            label: f.label, description: f.desc, checked: site.features[f.key] !== false,
            onChange: function (on) {
              if (on || !f.warn) { site.features[f.key] = on; save(); return; }
              FF.UI.confirm({
                title: 'Turn off ' + f.label + '?', body: f.warn,
                confirmLabel: 'Turn off', danger: true,
                onConfirm: function () { site.features[f.key] = false; save(); },
                onCancel: function () { FF.Admin.reload(); }
              });
            }
          }));
        });
        box.appendChild(feats);

        var lim = Object.assign({}, D().WATCH_DEFAULTS, site.watch || {});
        var watchCard = card('Watch live: viewer limits', 'How many people can watch games at once. Firebase’s free plan allows 100 connections in total. Raise these after moving to the Blaze plan.');
        var fields = el('div', { class: 'admin-fields' });
        function numberField(label, value, max) {
          var id = FF.UI.uid('f');
          var input = el('input', { id: id, type: 'number', class: 'input', min: 1, max: max, step: 1, value: String(value) });
          fields.appendChild(el('div', { class: 'field' }, [el('label', { class: 'field__label', for: id }, label), input]));
          return input;
        }
        var perRoom = numberField('Viewers per room', lim.room, 1000);
        var perSite = numberField('Viewers across the site', lim.site, 100000);
        watchCard.appendChild(fields);
        var limActs = el('div', { class: 'admin-actions' });
        limActs.appendChild(FF.UI.button('Save limits', { class: 'btn-primary', icon: 'check', onClick: function () {
          D().saveWatchLimits(perRoom.value, perSite.value).then(function () {
            return D().get('config/site/watch');
          }).then(function (w) {
            site.watch = w;
            perRoom.value = String(w.room); perSite.value = String(w.site);
            saved();
          }, function () { saved(false); });
        } }));
        watchCard.appendChild(limActs);
        box.appendChild(watchCard);
      });
    },

    /* ================= Settings: Guests ================= */
    guests: function (main) {
      withSite(main, 'Guests', 'Guests play without an account. Each locked feature invites them to sign up free. Choose guest games on the Games page.', function (box, site, save) {
        var guests = card('What guests can use');
        [
          { key: 'online', label: 'Play online with friends', desc: 'Create and join rooms.' },
          { key: 'daily', label: 'Daily challenge', desc: 'The daily game and its leaderboard.' },
          { key: 'challenge', label: 'Challenge a friend', desc: 'Send and accept score challenges.' },
          { key: 'gameNight', label: 'Game night', desc: 'Tournaments of several games.' }
        ].forEach(function (f) {
          guests.appendChild(FF.UI.switchRow({
            label: f.label, description: f.desc, checked: !!site.guest[f.key],
            onChange: function (on) { site.guest[f.key] = on; save(); }
          }));
        });
        var go = el('a', { class: 'btn btn-ghost btn-sm', href: '#games' });
        go.appendChild(icon('game-controller'));
        go.appendChild(FF.ui.span('', 'Choose guest games'));
        guests.appendChild(el('div', { class: 'admin-actions' }, [go]));
        box.appendChild(guests);
      });
    },

    /* ================= Content: Daily & leaderboards ================= */
    daily: function (main) {
      withSite(main, 'Daily & leaderboards', 'The game of the day for everyone, and who gets celebrated on the boards. Choose which games the daily can pick on the Games page (Daily switch).', function (box, site) {
        if (FF.Leaderboards) box.appendChild(leaderboardCard(site));
      });
    }
  };

  /* Loads the site settings, then lets a Settings page draw its cards. save() writes every
     site setting back, so one page never drops what another page saved. */
  function withSite(main, title, sub, build) {
    if (title) main.appendChild(head(title, sub));
    var box = el('div', { class: 'admin-stack' });
    main.appendChild(box);
    loading(box);
    D().config().then(function (cfg) {
      FF.ui.clear(box);
      var site = Object.assign({ maintenance: false, announcement: '' }, cfg.site || {});
      site.guest = Object.assign({}, FF.GameConfig.GUEST_FEATURES, site.guest || {});
      var features = {};
      FF.GameConfig.FEATURES.forEach(function (k) { features[k] = !(site.features && site.features[k] === false); });
      site.features = features;
      function save() {
        var clean = { maintenance: !!site.maintenance, payments: !!site.payments, guest: site.guest, features: site.features };
        // Keep the viewer limits and leaderboard settings (saved on their own).
        if (site.watch) clean.watch = site.watch;
        if (site.leaderboard) clean.leaderboard = site.leaderboard;
        if (site.announcement) clean.announcement = site.announcement;
        return D().saveSite(clean).then(function () { saved(); }, function () { saved(false); });
      }
      build(box, site, save);
    }).catch(function (e) { failed(box, e); });
  }
  FF.AdminKit.withSite = withSite;
})();
