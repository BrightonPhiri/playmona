/* PlayMona — medals on screen (docs/superpowers/specs/2026-12-17-medals-design.md).
   The medal picture, the new-medal cards on the end screen, the top banner for medals earned
   outside a game, and the medal pop-up. The rules live in js/medals.js. */
(function () {
  'use strict';
  var FF = window.FF = window.FF || {};

  function t(key, fallback, vars) { return FF.t ? FF.t(key, fallback, vars) : fallback; }
  function icon(key) { return FF.Icons && FF.Icons.icon ? FF.Icons.icon(key) : FF.ui.span('', ''); }
  function animate() {
    return !!(FF.Settings && FF.Settings.get && FF.Settings.get('animations') && !FF.Settings.get('reduceMotion'));
  }

  // Ladder rims: bronze, silver, gold.
  var RIMS = { 1: '#c97a3d', 2: '#b9c1d3', 3: '#f5b301' };
  var STEP_NAMES = { 1: ['mdBronze', 'Bronze'], 2: ['mdSilver', 'Silver'], 3: ['mdGold', 'Gold'] };
  var KIND_NAMES = {
    back: ['mdKindBack', 'Coming back'], skill: ['mdKindSkill', 'Skill'],
    explore: ['mdKindExplore', 'Exploring'], others: ['mdKindOthers', 'With others']
  };

  function name(m) { return t(m.name[0], m.name[1]); }
  function how(m) { return t(m.how[0], m.how[1]); }
  function stepName(step) { var s = STEP_NAMES[step]; return s ? t(s[0], s[1]) : ''; }
  // "50 games" for a ladder step.
  function stepLine(m, step) {
    var target = FF.Medals.stepsOf(m)[step - 1];
    return m.unit ? t(m.unit[0], m.unit[1], { n: target }) : String(target);
  }
  function dateText(at) {
    if (!at) return t('mdEarnedBefore', 'Earned before December 2026');
    try { return new Date(at).toLocaleDateString(FF.I18n && FF.I18n.lang ? FF.I18n.lang() : undefined, { day: 'numeric', month: 'short', year: 'numeric' }); }
    catch (e) { return new Date(at).toDateString(); }
  }
  // The art exists only when the asset manifest lists it (no manifest entry, no request).
  function hasArt(m) {
    var man = FF.AssetManifest;
    return !!(man && man.medals && man.medals[m.art]);
  }

  var UI = FF.MedalsUI = {
    RIMS: RIMS,

    /* A medal picture: the Codex art when it exists, else the icon on the medal's colour.
       step colours the rim (ladders); size is 'sm' | 'md' | 'lg'. Earned is the default look. */
    picture: function (id, step, size, locked) {
      var m = FF.Medals.find(id);
      var el = FF.ui.span('medal-pic medal-pic--' + (size || 'md') + (locked ? ' is-locked' : ''));
      if (!m) return el;
      el.style.setProperty('--medal', m.color);
      if (step && RIMS[step]) el.style.setProperty('--rim', RIMS[step]);
      if (locked) {
        el.appendChild(FF.ui.span('medal-pic__icon', [icon('lock')]));
      } else if (hasArt(m) && FF.Assets) {
        el.appendChild(FF.ui.el('img', { class: 'medal-pic__img', src: FF.Assets.artPath('medals', m.art), alt: '', loading: 'lazy' }));
      } else {
        el.appendChild(FF.ui.span('medal-pic__icon', [icon(m.iconKey)]));
      }
      return el;
    },

    // One new medal on the end screen: tap it for the pop-up.
    card: function (nm) {
      var m = FF.Medals.find(nm.id);
      if (!m) return null;
      var b = FF.ui.el('button', { type: 'button', class: 'medal-new' + (animate() ? ' is-shine' : '') });
      b.appendChild(UI.picture(m.id, nm.step, 'md'));
      var txt = FF.ui.div('medal-new__text');
      txt.appendChild(FF.ui.span('medal-new__kicker', nm.step ? t('mdNewStep', 'New medal · {step}', { step: stepName(nm.step) }) : t('mdNew', 'New medal')));
      txt.appendChild(FF.ui.span('medal-new__name', name(m)));
      txt.appendChild(FF.ui.span('medal-new__how', m.steps && nm.step ? stepLine(m, nm.step) : how(m)));
      b.appendChild(txt);
      b.addEventListener('click', function () { UI.popup(m.id); });
      return b;
    },

    // The end screen's medal section, or null when nothing is new.
    endCards: function (list) {
      list = (list || []).filter(function (nm) { return nm && FF.Medals.find(nm.id); });
      if (!list.length) return null;
      var box = FF.ui.el('section', { class: 'end-medals', 'aria-label': t('mdNewMedals', 'New medals') });
      list.forEach(function (nm) { box.appendChild(UI.card(nm)); });
      if (FF.Audio && FF.Audio.play) FF.Audio.play('streak');
      return box;
    },

    /* The top banner for medals earned outside a game: 4 seconds, tap to open.
       One medal names it; several say how many and open the medals page. */
    banner: function (list) {
      list = (list || []).filter(function (nm) { return nm && FF.Medals.find(nm.id); });
      if (!list.length || typeof document === 'undefined') return null;
      var host = document.getElementById('ff-toasts');
      if (!host) {
        host = FF.ui.div('toast-host');
        host.id = 'ff-toasts';
        document.body.appendChild(host);
      }
      var one = list.length === 1 ? FF.Medals.find(list[0].id) : null;
      var el = FF.ui.el('button', { type: 'button', class: 'toast medal-toast' });
      el.appendChild(UI.picture(list[0].id, list[0].step, 'sm'));
      var txt = FF.ui.div('medal-toast__text');
      txt.appendChild(FF.ui.span('medal-toast__kicker', one ? t('mdNew', 'New medal') : t('mdNewMedals', 'New medals')));
      var line = one ? name(one) : t('mdNNew', '{n} new medals', { n: list.length });
      txt.appendChild(FF.ui.span('medal-toast__name', line));
      el.appendChild(txt);
      el.addEventListener('click', function () {
        if (one) UI.popup(one.id);
        else if (FF.Nav && FF.Nav.go) FF.Nav.go('medals');
      });
      host.appendChild(el);
      if (FF.UI && FF.UI.announce) FF.UI.announce(t('mdNew', 'New medal') + ': ' + line);
      if (FF.Audio && FF.Audio.play) FF.Audio.play('streak');
      setTimeout(function () {
        if (el.classList) el.classList.add('toast--out');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
      }, 4000);
      return el;
    },

    // The medals closest to their next step (some progress, not done), closest first.
    nearest: function (max) {
      var out = [];
      FF.Medals.LIST.forEach(function (m) {
        var p = FF.Medals.progress(m.id);
        if (!p.target || !(p.value > 0)) return;
        out.push({ m: m, p: p, f: Math.min(1, p.value / p.target) });
      });
      out.sort(function (a, b) { return b.f - a.f; });
      return out.slice(0, max || 3);
    },

    // One medal tile on the medals page: earned shows the picture (+ ladder dots), locked a padlock.
    tile: function (m) {
      var have = FF.Medals.earned()[m.id];
      var step = have && m.steps ? have.step : null;
      var li = FF.ui.el('li', { class: 'medals-item' + (have ? '' : ' is-locked') });
      var b = FF.ui.el('button', { type: 'button', class: 'medals-item__btn', 'aria-label': name(m) + ', ' + (have ? t('unlocked', 'Unlocked') : t('locked', 'Not yet')) });
      b.appendChild(UI.picture(m.id, step, 'md', !have));
      b.appendChild(FF.ui.span('medals-item__name', name(m)));
      if (m.steps) {
        var dots = FF.ui.span('medals-item__dots');
        [1, 2, 3].forEach(function (k) {
          var d = FF.ui.span('medals-dot' + (step >= k ? ' is-on' : ''));
          d.style.setProperty('--rim', RIMS[k]);
          dots.appendChild(d);
        });
        b.appendChild(dots);
      }
      if (!have) b.appendChild(FF.ui.span('medals-item__how', m.steps ? stepLine(m, 1) : how(m)));
      b.addEventListener('click', function () { UI.popup(m.id); });
      li.appendChild(b);
      return li;
    },

    /* The dashboard's medal strip: earned medals first (up to 8), then a See all link. */
    strip: function () {
      var e = FF.Medals.earned();
      var list = FF.Medals.LIST.slice().sort(function (a, b) { return (e[b.id] ? 1 : 0) - (e[a.id] ? 1 : 0); }).slice(0, 8);
      var box = FF.ui.div('medals-strip');
      var row = FF.ui.el('ul', { class: 'medals-strip__row' });
      list.forEach(function (m) {
        var have = e[m.id];
        var li = FF.ui.el('li', {});
        var b = FF.ui.el('button', { type: 'button', class: 'medals-strip__btn', title: name(m), 'aria-label': name(m) + ', ' + (have ? t('unlocked', 'Unlocked') : t('locked', 'Not yet')) });
        b.appendChild(UI.picture(m.id, have && m.steps ? have.step : null, 'sm', !have));
        b.addEventListener('click', function () { UI.popup(m.id); });
        li.appendChild(b);
        row.appendChild(li);
      });
      box.appendChild(row);
      var all = FF.ui.el('button', { type: 'button', class: 'btn btn-sm medals-strip__all' }, t('mdSeeAll', 'See all medals'));
      all.addEventListener('click', function () { if (FF.Nav && FF.Nav.go) FF.Nav.go('medals'); });
      box.appendChild(all);
      return box;
    },

    views: {
      /* The medals page: how many are earned, "Almost there", then the four kinds. */
      medals: function (main) {
        var tot = FF.Medals.total();
        var head = FF.ui.el('header', { class: 'medals-head' });
        head.appendChild(FF.ui.el('h1', { class: 'medals-head__title' }, t('medals', 'Medals')));
        head.appendChild(FF.ui.el('p', { class: 'medals-head__count' }, t('mdEarnedOf', '{n} of {max} earned', { n: tot.earned, max: tot.max })));
        var bar = FF.ui.el('div', { class: 'medal-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(tot.max), 'aria-valuenow': String(tot.earned) });
        bar.appendChild(FF.ui.el('span', { class: 'medal-bar__fill', style: { width: Math.round(tot.earned / tot.max * 100) + '%' } }));
        head.appendChild(bar);
        main.appendChild(head);

        var near = UI.nearest(3);
        if (near.length) {
          var ns = FF.ui.el('section', { class: 'medals-near-wrap' });
          ns.appendChild(FF.ui.el('h2', { class: 'section-title' }, t('mdAlmost', 'Almost there')));
          var ul = FF.ui.el('ul', { class: 'medals-near' });
          near.forEach(function (x) {
            var li = FF.ui.el('li', {});
            var b = FF.ui.el('button', { type: 'button', class: 'medals-near__card' });
            b.appendChild(UI.picture(x.m.id, x.m.steps ? Math.min(3, x.p.step + 1) : null, 'sm'));
            var tx = FF.ui.div('medals-near__text');
            tx.appendChild(FF.ui.span('medals-near__name', name(x.m)));
            tx.appendChild(FF.ui.span('medals-near__left', t('mdOfTarget', '{n} of {max}', { n: x.p.value, max: x.p.target })));
            var mini = FF.ui.el('span', { class: 'medal-bar medal-bar--mini' });
            mini.appendChild(FF.ui.el('span', { class: 'medal-bar__fill', style: { width: Math.round(x.f * 100) + '%' } }));
            tx.appendChild(mini);
            b.appendChild(tx);
            b.addEventListener('click', function () { UI.popup(x.m.id); });
            li.appendChild(b);
            ul.appendChild(li);
          });
          ns.appendChild(ul);
          main.appendChild(ns);
        }

        var e = FF.Medals.earned();
        FF.Medals.KINDS.forEach(function (kind) {
          var list = FF.Medals.LIST.filter(function (m) { return m.kind === kind; });
          var max = 0, got = 0;
          list.forEach(function (m) { max += m.steps ? 3 : 1; if (e[m.id]) got += m.steps ? (e[m.id].step || 0) : 1; });
          var sec = FF.ui.el('section', { class: 'medals-kind' });
          var h = FF.ui.div('medals-kind__head');
          h.appendChild(FF.ui.el('h2', { class: 'medals-kind__title' }, t(KIND_NAMES[kind][0], KIND_NAMES[kind][1])));
          h.appendChild(FF.ui.span('medals-kind__count', t('mdOfTarget', '{n} of {max}', { n: got, max: max })));
          sec.appendChild(h);
          var grid = FF.ui.el('ul', { class: 'medals-grid' });
          list.forEach(function (m) { grid.appendChild(UI.tile(m)); });
          sec.appendChild(grid);
          main.appendChild(sec);
        });
      }
    },

    /* The medal pop-up: picture, kind, how to earn it, when it was earned, and for a ladder
       its three steps and the way to the next one. Returns the FF.UI.dialog handle. */
    popup: function (id) {
      var m = FF.Medals.find(id);
      if (!m) return null;
      var have = FF.Medals.earned()[id];
      var p = FF.Medals.progress(id);
      var body = FF.ui.div('medal-pop');
      body.appendChild(UI.picture(id, m.steps ? p.step : null, 'lg', !have));
      var kind = KIND_NAMES[m.kind];
      body.appendChild(FF.ui.el('p', { class: 'medal-pop__kind' }, kind ? t(kind[0], kind[1]) : ''));
      body.appendChild(FF.ui.el('p', { class: 'medal-pop__how' }, how(m)));
      if (m.steps) {
        var steps = FF.ui.el('ol', { class: 'medal-steps' });
        [1, 2, 3].forEach(function (k) {
          var done = p.step >= k;
          var li = FF.ui.el('li', { class: 'medal-step' + (done ? ' is-done' : '') });
          li.style.setProperty('--rim', RIMS[k]);
          li.appendChild(FF.ui.span('medal-step__dot'));
          li.appendChild(FF.ui.span('medal-step__name', stepName(k)));
          li.appendChild(FF.ui.span('medal-step__line', stepLine(m, k)));
          var when = done && have && have.steps ? have.steps[k] : null;
          li.appendChild(FF.ui.span('medal-step__state', done ? '✓ ' + dateText(when) : t('locked', 'Not yet')));
          steps.appendChild(li);
        });
        body.appendChild(steps);
      } else if (have) {
        body.appendChild(FF.ui.el('p', { class: 'medal-pop__when' }, dateText(have.at)));
      }
      if (p.target) {
        var bar = FF.ui.el('div', { class: 'medal-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(p.target), 'aria-valuenow': String(Math.min(p.value, p.target)) });
        bar.appendChild(FF.ui.el('span', { class: 'medal-bar__fill', style: { width: Math.round(Math.min(1, p.value / p.target) * 100) + '%' } }));
        body.appendChild(bar);
        body.appendChild(FF.ui.el('p', { class: 'medal-pop__left' }, t('mdOfTarget', '{n} of {max}', { n: Math.min(p.value, p.target), max: p.target })));
      } else if (!have) {
        body.appendChild(FF.ui.el('p', { class: 'medal-pop__when' }, t('locked', 'Not yet')));
      }
      return FF.UI.dialog({ title: name(m), body: body, className: 'medal-dialog', actions: [{ label: t('close', 'Close') }] });
    }
  };
})();
