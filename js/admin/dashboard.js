/* ============================================================
   PLAYMONA — admin/dashboard.js
   The admin portal's first page: how PlayMona is doing as a
   business, at a glance.
   - What needs you (maintenance on, sandbox payments, payments
     waiting, features switched off for players)
   - Money in for the period, with its trend, orders, average
     order and players with Plus
   - Growth: active players, sign-ups, games played, visitors
   - The funnel from visitor to paying player
   - Right now: open rooms, today's daily game, the announcement
   - Recent orders and the most played games
   Every card loads on its own, so a slow source never holds up
   the rest. Money comes from the PlayMona server (FF.Billing);
   with device-only test accounts those cards say so instead.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var K = function () { return FF.AdminKit; };
  var D = function () { return FF.AdminData; };
  var B = function () { return FF.Billing; };
  var C = function () { return FF.AdminCharts; };
  function el(tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); }
  function icon(k) { return FF.Icons.icon(k); }

  var state = { range: 7 };

  /* ---------- Small pieces ---------- */

  function greeting() {
    var h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  }

  function moneyReady() { return !!(FF.AdminFinance && FF.AdminFinance.serverReady()); }
  function money(cents) { return B().money(Math.round(cents || 0)); }

  // "▲ 12%" / "▼ 4%", coloured, with the comparison spelt out for screen readers.
  function delta(now, prev, range) {
    if (prev == null) return null;
    var cls = 'adash-delta', text, iconKey = null;
    if (!prev && !now) { text = 'No change'; }
    else if (!prev) { text = 'New'; cls += ' is-up'; iconKey = 'trend-up'; }
    else {
      var pct = Math.round(((now - prev) / prev) * 100);
      text = (pct > 0 ? '+' : '') + pct + '%';
      if (pct > 0) { cls += ' is-up'; iconKey = 'trend-up'; }
      else if (pct < 0) { cls += ' is-down'; iconKey = 'trend-down'; }
    }
    var s = el('span', { class: cls });
    if (iconKey) s.appendChild(icon(iconKey));
    s.appendChild(FF.ui.span('', text));
    s.appendChild(FF.ui.span('sr-only', ' compared with the ' + range + ' days before'));
    return s;
  }

  function cardHead(iconKey, title, tone, linkTo, linkLabel) {
    var h = el('div', { class: 'adash-card__head' });
    var ic = el('span', { class: 'adash-ic adash-ic--' + (tone || 'blue') });
    ic.appendChild(icon(iconKey));
    h.appendChild(ic);
    h.appendChild(el('h2', { class: 'adash-card__title' }, title));
    if (linkTo) {
      var a = el('a', { class: 'adash-link', href: '#' + linkTo });
      a.appendChild(FF.ui.span('', linkLabel || 'Open'));
      a.appendChild(icon('arrow-up-right'));
      h.appendChild(a);
    }
    return h;
  }

  function dashCard(cls) { return el('section', { class: 'adash-card ' + (cls || '') }); }

  // Grey shapes while a card loads.
  function skeleton(lines) {
    var s = el('div', { class: 'adash-skel', 'aria-hidden': 'true' });
    for (var i = 0; i < (lines || 3); i++) s.appendChild(el('span', { class: 'adash-skel__bar' }));
    return s;
  }
  function busy(target, lines) {
    target.setAttribute('aria-busy', 'true');
    var s = skeleton(lines);
    target.appendChild(s);
    return function () { target.removeAttribute('aria-busy'); if (s.parentNode) s.parentNode.removeChild(s); };
  }
  function oops(target, done, text) {
    done();
    target.appendChild(el('p', { class: 'adash-muted' }, text || 'Could not load this. Check the connection and refresh.'));
  }

  /* ---------- What needs you ---------- */

  function attention(box, cfg, fin) {
    FF.ui.clear(box);
    var site = (cfg && cfg.site) || {};
    var items = [];
    if (site.maintenance) items.push({ tone: 'danger', icon: 'warning', text: 'Maintenance mode is on: players cannot play.', to: 'site', go: 'Turn off' });
    if (fin && fin.gatewayMode && fin.gatewayMode !== 'live') items.push({ tone: 'warn', icon: 'warning', text: 'Payments use the Linkwa sandbox, so no real money is taken.', to: 'providers', go: 'Payments' });
    if (fin && fin.pending > 0) items.push({ tone: 'info', icon: 'clock', text: fin.pending + (fin.pending === 1 ? ' payment is' : ' payments are') + ' waiting to be confirmed.', to: 'orders', go: 'Orders' });
    if (!site.payments) items.push({ tone: 'info', icon: 'crown', text: 'PlayMona Plus is hidden from players.', to: 'providers', go: 'Show it' });
    var off = (FF.GameConfig.FEATURES || []).filter(function (k) { return site.features && site.features[k] === false; });
    if (off.length) {
      var names = { rooms: 'Play with friends', liveMatch: 'Live match', celebrations: 'Celebrations', watch: 'Watch live', daily: 'Daily challenge', challenge: 'Challenges', leaderboard: 'Leaderboards' };
      items.push({ tone: 'info', icon: 'toggle', text: 'Off for players: ' + off.map(function (k) { return names[k] || k; }).join(', ') + '.', to: 'features', go: 'Features' });
    }
    if (!items.length) items.push({ tone: 'good', icon: 'check-circle', text: 'All clear. Nothing needs you right now.' });
    items.forEach(function (it) {
      var row = el(it.to ? 'a' : 'div', { class: 'adash-alert adash-alert--' + it.tone });
      if (it.to) row.setAttribute('href', '#' + it.to);
      row.appendChild(icon(it.icon));
      row.appendChild(FF.ui.span('adash-alert__text', it.text));
      if (it.go) {
        var g = FF.ui.span('adash-alert__go', it.go);
        g.appendChild(icon('chevron-right'));
        row.appendChild(g);
      }
      box.appendChild(row);
    });
  }

  /* ---------- Money ---------- */

  function revenueCard(card, fin, keys, prevKeys) {
    var range = keys.length;
    var byDay = {};
    (fin.days || []).forEach(function (d) { byDay[d.day] = d; });
    function sum(list, f) { return list.reduce(function (s, k) { return s + ((byDay[k] || {})[f] || 0); }, 0); }
    var cents = sum(keys, 'cents'), orders = sum(keys, 'orders');
    var prevKnown = prevKeys.every(function (k) { return k >= ((fin.days || [])[0] || {}).day; });
    var prevCents = prevKnown ? sum(prevKeys, 'cents') : null;

    var top = el('div', { class: 'adash-revenue__top' });
    var big = el('div', { class: 'adash-big' });
    big.appendChild(el('span', { class: 'adash-big__label' }, 'Last ' + range + ' days'));
    var valueRow = el('div', { class: 'adash-big__row' });
    valueRow.appendChild(el('strong', { class: 'adash-big__value' }, money(cents)));
    var dl = delta(cents, prevCents, range);
    if (dl) valueRow.appendChild(dl);
    big.appendChild(valueRow);
    top.appendChild(big);

    var mini = el('dl', { class: 'adash-mini' });
    function stat(label, value) { mini.appendChild(el('div', { class: 'adash-mini__item' }, [el('dt', {}, label), el('dd', {}, value)])); }
    stat('Paid orders', K().num(orders));
    stat('Average order', orders ? money(cents / orders) : '—');
    stat('Today', money(fin.today && fin.today.cents));
    stat('All time', money(fin.all && fin.all.cents));
    top.appendChild(mini);
    card.appendChild(top);

    var chart = el('div', { class: 'chart-box adash-chart' });
    card.appendChild(chart);
    C().line(chart, keys.map(function (k) {
      var d = byDay[k] || {};
      return { key: k, label: K().shortDate(k), title: K().shortDate(k) + ' · ' + (d.orders || 0) + ' paid', value: (d.cents || 0) / 100 };
    }), { label: 'Money in per day', height: 200, format: function (v) { return money(v * 100); } });
    return { cents: cents, orders: orders };
  }

  function plusCard(card, fin) {
    var body = el('div', { class: 'adash-plus' });
    body.appendChild(el('strong', { class: 'adash-big__value' }, K().num(fin.activePlus)));
    body.appendChild(el('span', { class: 'adash-muted' }, 'players have Plus now (paid or given)'));
    card.appendChild(body);
    var mini = el('dl', { class: 'adash-mini adash-mini--two' });
    mini.appendChild(el('div', { class: 'adash-mini__item' }, [el('dt', {}, 'Paying players'), el('dd', {}, K().num(fin.buyers))]));
    mini.appendChild(el('div', { class: 'adash-mini__item' }, [el('dt', {}, 'Not completed, 30 days'), el('dd', {}, K().num(fin.failed30))]));
    card.appendChild(mini);
    if (fin.byProduct && fin.byProduct.length) {
      var best = fin.byProduct.slice().sort(function (a, b) { return b.cents - a.cents; })[0];
      card.appendChild(el('p', { class: 'adash-note' }, [icon('sparkle'), FF.ui.span('', 'Best seller: ' + B().productName(best.product) + ', ' + money(best.cents) + ' all time')]));
    }
  }

  function noMoney(card) {
    var p = el('div', { class: 'adash-empty' });
    p.appendChild(icon('coins'));
    p.appendChild(el('p', {}, 'Money shows here on playmona.com. Device-only test accounts have no payments.'));
    card.appendChild(p);
  }

  /* ---------- Growth ---------- */

  function kpi(label, iconKey, tone, value, prev, range, series, to) {
    var t = el('a', { class: 'adash-kpi', href: '#' + (to || 'usage') });
    var head = el('div', { class: 'adash-kpi__head' });
    var ic = el('span', { class: 'adash-ic adash-ic--' + tone });
    ic.appendChild(icon(iconKey));
    head.appendChild(ic);
    head.appendChild(el('span', { class: 'adash-kpi__label' }, label));
    t.appendChild(head);
    var row = el('div', { class: 'adash-kpi__row' });
    row.appendChild(el('strong', { class: 'adash-kpi__value' }, C().compact(value || 0)));
    var dl = delta(value, prev, range);
    if (dl) row.appendChild(dl);
    t.appendChild(row);
    var sp = el('div', { class: 'adash-kpi__spark' });
    t.appendChild(sp);
    C().spark(sp, series, { tone: '--dash-' + tone });
    return t;
  }

  function funnel(card, steps) {
    var top = steps[0].value || 0;
    var list = el('ol', { class: 'adash-funnel' });
    steps.forEach(function (s, i) {
      var li = el('li', { class: 'adash-funnel__step' });
      var label = el('div', { class: 'adash-funnel__label' });
      label.appendChild(el('span', {}, s.label));
      label.appendChild(el('strong', {}, K().num(s.value)));
      li.appendChild(label);
      var track = el('div', { class: 'adash-funnel__track' });
      var bar = el('span', { class: 'adash-funnel__bar' });
      bar.style.width = (top ? Math.max(2, Math.min(100, (s.value / top) * 100)) : 0) + '%';
      track.appendChild(bar);
      li.appendChild(track);
      if (i > 0) {
        var before = steps[i - 1].value || 0;
        li.appendChild(el('span', { class: 'adash-funnel__rate' }, before ? Math.round((s.value / before) * 100) + '% of ' + steps[i - 1].short : '—'));
      }
      list.appendChild(li);
    });
    card.appendChild(list);
  }

  /* ---------- Right now ---------- */

  function liveRooms(all) {
    var now = Date.now();
    var rooms = 0, players = 0;
    Object.keys(all || {}).forEach(function (code) {
      var r = all[code] || {}, meta = r.meta || {}, ps = r.players || {};
      var online = Object.keys(ps).filter(function (u) { return ps[u] && ps[u].online; }).length;
      if (online > 0 && (!meta.expiresAt || meta.expiresAt > now)) { rooms++; players += online; }
    });
    return { rooms: rooms, players: players };
  }

  function nowRow(list, iconKey, tone, label, value, to) {
    var li = el('li', {});
    var row = el(to ? 'a' : 'div', { class: 'adash-now__row' });
    if (to) row.setAttribute('href', '#' + to);
    var ic = el('span', { class: 'adash-ic adash-ic--' + tone });
    ic.appendChild(icon(iconKey));
    row.appendChild(ic);
    var tx = el('span', { class: 'adash-now__text' });
    tx.appendChild(el('span', { class: 'adash-now__label' }, label));
    tx.appendChild(el('strong', { class: 'adash-now__value' }, value));
    row.appendChild(tx);
    if (to) row.appendChild(icon('chevron-right'));
    li.appendChild(row);
    list.appendChild(li);
  }

  /* ---------- Recent orders ---------- */

  function initials(name) {
    return String(name || 'P').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'P';
  }

  function ordersList(card, rows) {
    if (!rows.length) {
      card.appendChild(el('div', { class: 'adash-empty' }, [icon('receipt'), el('p', {}, 'No orders yet.')]));
      return;
    }
    var list = el('ul', { class: 'adash-orders' });
    rows.forEach(function (o) {
      var li = el('li', {});
      var b = el('button', { type: 'button', class: 'adash-order', 'aria-label': 'Open order: ' + (o.buyerName || 'Player') + ', ' + B().productName(o.product) });
      b.appendChild(el('span', { class: 'adash-order__ava', 'aria-hidden': 'true' }, initials(o.buyerName)));
      var tx = el('span', { class: 'adash-order__text' });
      tx.appendChild(el('strong', {}, o.buyerName || 'Player'));
      tx.appendChild(el('span', {}, B().productName(o.product) + ' · ' + K().ago(o.paidAt || o.createdAt)));
      b.appendChild(tx);
      var right = el('span', { class: 'adash-order__right' });
      right.appendChild(el('strong', { class: 'adash-order__amount' }, B().money(o.amountCents, o.currency)));
      right.appendChild(B().statusBadge(o));
      b.appendChild(right);
      b.addEventListener('click', function () { FF.AdminFinance.openOrder(o); });
      li.appendChild(b);
      list.appendChild(li);
    });
    card.appendChild(list);
  }

  /* ================= The page ================= */

  function dashboard(main) {
    var me = (FF.Auth.user() || {}).displayName || '';
    var head = el('div', { class: 'adash-head' });
    var text = el('div', { class: 'adash-head__text' });
    text.appendChild(el('p', { class: 'adash-eyebrow' }, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })));
    text.appendChild(el('h1', { class: 'page-title adash-title' }, greeting() + (me ? ', ' + me.split(' ')[0] : '')));
    text.appendChild(el('p', { class: 'page-sub' }, 'Here is how PlayMona is doing. Days are UTC dates.'));
    head.appendChild(text);
    head.appendChild(FF.UI.segmented({
      label: 'Time range', value: state.range, compact: true,
      options: [{ label: '7 days', value: 7 }, { label: '30 days', value: 30 }],
      onChange: function (v) { state.range = v; draw(); }
    }));
    main.appendChild(head);
    var body = el('div', { class: 'dash' });
    main.appendChild(body);

    function draw() {
      FF.ui.clear(body);
      var n = state.range;
      var keys = K().lastDays(n), prevKeys = K().lastDays(n, n);

      var alerts = el('div', { class: 'adash-alerts', 'aria-label': 'What needs you', role: 'region' });
      body.appendChild(alerts);

      // Row 1: money in, and Plus.
      var row1 = el('div', { class: 'adash-row adash-row--money' });
      var rev = dashCard('adash-revenue');
      rev.appendChild(cardHead('coins', 'Money in', 'green', 'finance', 'Money'));
      var plus = dashCard('adash-pluscard');
      plus.appendChild(cardHead('crown', 'PlayMona Plus', 'gold', 'plans', 'Plans'));
      row1.appendChild(rev);
      row1.appendChild(plus);
      body.appendChild(row1);

      // Row 2: growth.
      var kpis = el('div', { class: 'adash-kpis', role: 'group', 'aria-label': 'Growth' });
      body.appendChild(kpis);
      var kpiDone = busy(kpis, 1);

      // Row 3: funnel and right now.
      var row3 = el('div', { class: 'adash-row' });
      var fun = dashCard('adash-funcard');
      fun.appendChild(cardHead('funnel', 'From visitor to paying', 'purple'));
      fun.appendChild(el('p', { class: 'adash-muted adash-card__sub' }, 'Last ' + n + ' days. Each step as a share of the one before.'));
      var live = dashCard('adash-nowcard');
      live.appendChild(cardHead('pulse', 'Right now', 'pink', 'rooms', 'Live rooms'));
      row3.appendChild(fun);
      row3.appendChild(live);
      body.appendChild(row3);

      // Row 4: recent orders and top games.
      var row4 = el('div', { class: 'adash-row' });
      var ord = dashCard('adash-ordcard');
      ord.appendChild(cardHead('receipt', 'Recent orders', 'blue', 'orders', 'All orders'));
      var games = dashCard('adash-gamescard');
      games.appendChild(cardHead('trophy', 'Most played', 'orange', 'games', 'Games'));
      games.appendChild(el('p', { class: 'adash-muted adash-card__sub' }, 'Last ' + n + ' days.'));
      row4.appendChild(ord);
      row4.appendChild(games);
      body.appendChild(row4);

      var revDone = busy(rev, 4), plusDone = busy(plus, 3), funDone = busy(fun, 4), liveDone = busy(live, 3), ordDone = busy(ord, 4), gamesDone = busy(games, 4);

      // Money (server), shared by several cards.
      var finP = moneyReady()
        ? FF.AdminFinance.loadCatalog().then(function () { return B().api('GET', '/admin/finance/summary?mode=live'); }).then(function (s) {
          if (s && s.productNames) B().setProductNames(s.productNames);
          return s;
        })
        : Promise.resolve(null);
      var cfgP = D().config().catch(function () { return {}; });
      var usageP = D().daysFrom(prevKeys[0]);

      Promise.all([cfgP, finP.catch(function () { return null; })]).then(function (r) { attention(alerts, r[0], r[1]); });

      var periodP = finP.then(function (fin) {
        revDone(); plusDone();
        if (!fin) { noMoney(rev); noMoney(plus); return null; }
        var out = revenueCard(rev, fin, keys, prevKeys);
        plusCard(plus, fin);
        return out;
      }, function (e) { oops(rev, revDone, e && e.message); oops(plus, plusDone, e && e.message); return null; });

      usageP.then(function (days) {
        days = days || {};
        var now = K().summarise(days, keys), prev = K().summarise(days, prevKeys);
        kpiDone();
        var series = function (fn) { return keys.map(function (k) { return fn(days[k] || {}, k); }); };
        kpis.appendChild(kpi('Active players', 'users', 'blue', now.active, prev.active, n, series(function (d, k) { return K().activeOn(days, k); })));
        kpis.appendChild(kpi('New sign-ups', 'user', 'green', now.signups, prev.signups, n, series(function (d) { return d.signups || 0; })));
        kpis.appendChild(kpi('Games played', 'game-controller', 'purple', now.plays, prev.plays, n, series(function (d) { return d.plays || 0; })));
        kpis.appendChild(kpi('Visitors', 'eye', 'orange', now.visitorCount, prev.visitorCount, n, series(function (d, k) { return K().visitorsOn(days, k); })));

        // Most played.
        gamesDone();
        var rows = Object.keys(now.games).map(function (id) { return { label: K().gameName(id), value: now.games[id] }; })
          .sort(function (a, b) { return b.value - a.value; }).slice(0, 6);
        if (rows.length) { var bx = el('div', {}); games.appendChild(bx); C().bars(bx, rows, { unit: 'plays' }); }
        else games.appendChild(el('div', { class: 'adash-empty' }, [icon('game-controller'), el('p', {}, 'No games played in this period yet.')]));

        // Funnel, once money is in (or known to be missing).
        periodP.then(function (money) {
          funDone();
          var steps = [
            { label: 'Visitors', short: 'visitors', value: now.visitorCount },
            { label: 'Played or opened the app', short: 'players', value: now.active },
            { label: 'Made an account', short: 'sign-ups', value: now.signups }
          ];
          if (money) steps.push({ label: 'Paid orders', short: 'orders', value: money.orders });
          funnel(fun, steps);
        });
      }).catch(function (e) {
        kpiDone();
        oops(kpis, function () {}, null);
        oops(games, gamesDone);
        oops(fun, funDone);
      });

      // Right now.
      var today = K().lastDays(1)[0];
      Promise.all([
        D().rooms().catch(function () { return {}; }),
        D().get('dailyMeta/' + today).catch(function () { return null; }),
        cfgP
      ]).then(function (r) {
        liveDone();
        var lr = liveRooms(r[0]);
        var list = el('ul', { class: 'adash-now' });
        nowRow(list, 'wifi', 'blue', 'Open rooms', lr.rooms ? lr.rooms + (lr.rooms === 1 ? ' room · ' : ' rooms · ') + lr.players + (lr.players === 1 ? ' player' : ' players') : 'None right now', 'rooms');
        var dm = r[1] || {};
        nowRow(list, 'calendar', 'purple', 'Today’s daily game', dm.game ? K().gameName(dm.game) : 'Picked when someone opens it', 'daily');
        var site = (r[2] && r[2].site) || {};
        nowRow(list, 'megaphone', 'orange', 'Announcement', site.announcement ? '“' + site.announcement + '”' : 'None showing', 'site');
        var off = (FF.GameConfig.FEATURES || []).filter(function (k) { return site.features && site.features[k] === false; }).length;
        var total = (FF.GameConfig.FEATURES || []).length;
        nowRow(list, 'toggle', 'green', 'Online features', (total - off) + ' of ' + total + ' on for players', 'features');
        live.appendChild(list);
      });

      // Recent orders.
      if (moneyReady()) {
        B().api('GET', '/admin/finance/orders?mode=live&status=all&page=1').then(function (r) {
          ordDone();
          ordersList(ord, (r.orders || []).slice(0, 5));
        }, function (e) { oops(ord, ordDone, e && e.message); });
      } else {
        ordDone();
        noMoney(ord);
      }
    }
    draw();
  }

  FF.AdminPages = FF.AdminPages || {};
  FF.AdminPages.overview = dashboard;
})();
