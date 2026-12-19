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

    /* What each switchable feature is, for the break page: its name, icon and
       what players can do there once it is back. */
    INFO: {
      rooms: { icon: 'users', name: 'Play with friends', what: [
        'Make a private room and share the code',
        'Play at the same time, each on your own phone',
        'Keep live scores, chat by voice and ask for rematches'] },
      liveMatch: { icon: 'globe', name: 'Live match', what: [
        'Get matched with people who are online right now',
        'Pick a game, or take any game',
        'Race them for the top score in real time'] },
      celebrations: { icon: 'confetti', name: 'Celebrations', plural: true, what: [
        'Play team games at birthdays, weddings and graduations',
        'Put your own photos in the games and fill a Wall of Love',
        'Show live scores on the TV for the whole room'] },
      watch: { icon: 'eye', name: 'Watch live', what: [
        'Watch public games as they are played',
        'See every answer and score change live',
        'Watch without an account'] },
      daily: { icon: 'calendar', name: 'Daily challenge', what: [
        'Answer 10 questions, the same for everyone',
        'Have one try a day',
        'Top the daily leaderboard'] },
      challenge: { icon: 'swords', name: 'Challenge a friend', what: [
        'Set a score and send a link',
        'Let your friend play the same questions whenever they like',
        'See who wins'] },
      leaderboard: { icon: 'trophy', name: 'Leaderboards', plural: true, what: [
        'See the weekly and all-time top scores for every game',
        'Find where you rank against other players',
        'Climb with your best runs'] }
    },

    /* The "taking a break" page for a switched-off feature: the same design in the
       app, on event pages and on the watch page.
       opts: { onGames, onHome } run in the app (links to /play otherwise);
             onOpen: admins only, opens the feature anyway. */
    breakPage: function (key, opts) {
      opts = opts || {};
      var info = this.INFO[key] || { icon: 'sparkle', name: t('featureThisPart', 'This part of PlayMona'), what: [] };
      var name = t('feature_' + key, info.name);
      function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
      }
      function icon(k) {
        if (FF.Icons && FF.Icons.icon) { try { return FF.Icons.icon(k); } catch (e) {} }
        return el('span', '', '');
      }
      function button(label, iconKey, cls, onClick, href) {
        var b = el(href ? 'a' : 'button', 'btn btn-lg ' + (cls || ''));
        if (href) b.href = href; else b.type = 'button';
        if (iconKey) b.appendChild(icon(iconKey));
        b.appendChild(el('span', '', label));
        if (onClick) b.addEventListener('click', function (e) { if (!href) e.preventDefault(); onClick(); });
        return b;
      }
      var play = FF.page ? FF.page('play') : '/play';

      var page = el('section', 'break-page');
      page.setAttribute('aria-labelledby', 'break-title');
      var card = el('div', 'break-card');
      page.appendChild(card);

      var art = el('div', 'break-card__art');
      art.setAttribute('aria-hidden', 'true');
      var ring = el('span', 'break-card__icon');
      ring.appendChild(icon(info.icon));
      art.appendChild(ring);
      var moon = el('span', 'break-card__moon');
      moon.appendChild(icon('moon'));
      art.appendChild(moon);
      ['a', 'b', 'c'].forEach(function (s) { art.appendChild(el('span', 'break-card__star break-card__star--' + s)); });
      card.appendChild(art);

      card.appendChild(el('p', 'break-card__pill', t('breakPill', 'Back soon')));
      var h = el('h1', 'break-card__title', (info.plural ? t('breakTitlePlural', '{name} are taking a short break') : t('breakTitle', '{name} is taking a short break')).replace('{name}', name));
      h.id = 'break-title';
      card.appendChild(h);
      card.appendChild(el('p', 'break-card__text', t('breakText', 'It is resting for now and will be back soon. Your games, scores and medals are all safe, and every game is ready to play in the meantime.')));

      if (info.what.length) {
        var box = el('div', 'break-card__what');
        box.appendChild(el('h2', 'break-card__what-title', t('breakWhat', 'When it is back, you can')));
        var ul = el('ul', 'break-card__list');
        info.what.forEach(function (line, i) {
          var li = el('li', '');
          li.appendChild(icon('check-circle'));
          li.appendChild(el('span', '', t('break_' + key + '_' + i, line)));
          ul.appendChild(li);
        });
        box.appendChild(ul);
        card.appendChild(box);
      }

      var acts = el('div', 'break-card__actions');
      acts.appendChild(button(t('breakPlay', 'Play games'), 'game-controller', 'btn-primary', opts.onGames || null, opts.onGames ? null : play));
      acts.appendChild(button(t('navHome', 'Home'), 'house', '', opts.onHome || null, opts.onHome ? null : (FF.page ? FF.page('home') : './')));
      card.appendChild(acts);

      if (opts.onOpen) {
        var admin = el('div', 'break-card__admin');
        admin.appendChild(el('span', '', t('breakAdmin', 'Off for players. As an admin you can still open it to test.')));
        var open = el('button', 'link-btn', t('breakOpen', 'Open anyway'));
        open.type = 'button';
        open.addEventListener('click', opts.onOpen);
        admin.appendChild(open);
        card.appendChild(admin);
      }
      return page;
    },

    /* Replace a page's content with the break page (event and watch pages). */
    showBreak: function (root, key) {
      while (root.firstChild) root.removeChild(root.firstChild);
      root.appendChild(this.breakPage(key));
    },

    /* Older pages: "Not available right now", now the break page. */
    offMessage: function (root, cls, title, text, key) {
      this.showBreak(root, key || '');
    }
  };
})();
