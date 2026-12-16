/* ============================================================
   PLAYMONA — admin/shell.js
   The admin portal's frame: the account button with its menu,
   the grouped menus in the header (tablets and computers), the
   bottom bar on phones (a group opens a sheet of its pages), tabs
   for the pages of a group, and quick search (Ctrl K).
   admin.js decides which pages exist and calls these.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var el = function (tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); };

  /* ---------- Account button and menu ---------- */

  function chip() { return document.getElementById('admin-account'); }

  function closeMenu(returnFocus) {
    var m = document.getElementById('admin-account-menu');
    if (!m) return;
    if (m._cleanup) m._cleanup();
    m.parentNode.removeChild(m);
    var c = chip();
    if (c) {
      c.setAttribute('aria-expanded', 'false');
      if (returnFocus) c.focus();
    }
  }

  // My profile lives in the app: tell /play to open it (the app reads this on start).
  function openProfile() {
    var s = FF.Auth.user() || {};
    try {
      sessionStorage.setItem('playmona:lastView', JSON.stringify({ uid: s.uid || null, view: 'profile', params: {} }));
    } catch (e) {}
    window.location.assign(FF.page('play'));
  }

  function signOut() {
    FF.UI.confirm({
      title: 'Sign out of PlayMona?',
      body: 'You will need to sign in again to use the admin portal.',
      confirmLabel: 'Sign out',
      onConfirm: function () {
        Promise.resolve(FF.Auth.signOut()).then(function () { window.location.reload(); });
      }
    });
  }

  function openMenu(anchor) {
    var s = FF.Auth.user() || {};
    var menu = el('div', { class: 'acct-menu admin-acct-menu', id: 'admin-account-menu' });

    var head = FF.ui.div('acct-menu__head');
    var ava = FF.ui.div('acct-menu__ava');
    if (s.avatar && FF.Avatars) ava.appendChild(FF.Avatars.img(s.avatar, 'acct-menu__img'));
    head.appendChild(ava);
    var who = FF.ui.div('acct-menu__who');
    who.appendChild(el('strong', { class: 'acct-menu__name' }, s.displayName || 'Admin'));
    if (s.email) who.appendChild(FF.ui.span('acct-menu__user', s.email));
    else if (s.username) who.appendChild(FF.ui.span('acct-menu__user', '@' + s.username));
    head.appendChild(who);
    menu.appendChild(head);

    var list = el('div', { class: 'acct-menu__list', role: 'menu', 'aria-label': 'Account' });
    function item(iconKey, label, onClick, opts) {
      opts = opts || {};
      var b = el('button', { type: 'button', class: 'acct-menu__item' + (opts.cls ? ' ' + opts.cls : ''), role: opts.role || 'menuitem' });
      if (opts.checked != null) b.setAttribute('aria-checked', opts.checked ? 'true' : 'false');
      b.appendChild(FF.Icons.icon(iconKey));
      b.appendChild(FF.ui.span('acct-menu__label', label));
      if (opts.switch) b.appendChild(FF.ui.span('acct-menu__switch'));
      b.addEventListener('click', function () {
        if (!opts.keepOpen) closeMenu();
        onClick(b);
      });
      list.appendChild(b);
      return b;
    }
    function divider() { list.appendChild(el('div', { class: 'acct-menu__sep', role: 'separator' })); }

    item('play', 'Open app', function () { window.location.assign(FF.page('play')); });
    item('user', 'My profile', openProfile);
    divider();
    var dark = FF.Theme.resolvedTheme() === 'dark';
    item(dark ? 'moon' : 'sun', 'Dark mode', function (b) {
      var nowDark = FF.Theme.resolvedTheme() !== 'dark';
      FF.Theme.setTheme(nowDark ? 'dark' : 'light');
      b.setAttribute('aria-checked', nowDark ? 'true' : 'false');
      var ic = b.querySelector('.icon-svg');
      if (ic) b.replaceChild(FF.Icons.icon(nowDark ? 'moon' : 'sun'), ic);
    }, { role: 'menuitemcheckbox', checked: dark, keepOpen: true, switch: true, cls: 'acct-menu__item--toggle' });
    divider();
    item('sign-out', 'Sign out', signOut, { cls: 'acct-menu__item--danger' });
    menu.appendChild(list);

    document.body.appendChild(menu);
    anchor.setAttribute('aria-expanded', 'true');

    // Under the avatar, right-aligned with it.
    var r = anchor.getBoundingClientRect();
    menu.style.top = Math.round(r.bottom + 8) + 'px';
    menu.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';

    var items = function () { return FF.ui.$$('.acct-menu__item', menu); };
    menu.addEventListener('keydown', function (e) {
      var all = items();
      var i = all.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); return; }
      if (e.key === 'Tab') { closeMenu(); return; }
      var next = null;
      if (e.key === 'ArrowDown') next = all[(i + 1) % all.length];
      else if (e.key === 'ArrowUp') next = all[(i - 1 + all.length) % all.length];
      else if (e.key === 'Home') next = all[0];
      else if (e.key === 'End') next = all[all.length - 1];
      if (next) { e.preventDefault(); next.focus(); }
    });
    var outside = function (e) { if (!menu.contains(e.target) && !anchor.contains(e.target)) closeMenu(); };
    var onResize = function () { closeMenu(); };
    setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
    window.addEventListener('resize', onResize);
    menu._cleanup = function () {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', onResize);
    };
    var first = items()[0];
    if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) {} }, 0);
  }

  // Fills the header's right side: name (wide screens), "Open app", avatar button.
  function account(box) {
    FF.ui.clear(box);
    var s = FF.Auth.user() || {};
    box.appendChild(searchButton());
    box.appendChild(el('span', { class: 'admin-me__name' }, s.displayName || ''));
    var app = el('a', { class: 'btn btn-sm btn-ghost admin-me__app', href: FF.page('play') });
    app.appendChild(FF.Icons.icon('play'));
    app.appendChild(FF.ui.span('', 'Open app'));
    box.appendChild(app);
    var b = el('button', {
      type: 'button', class: 'account-chip admin-me__chip', id: 'admin-account',
      'aria-label': 'Account menu: ' + (s.displayName || 'admin'),
      'aria-haspopup': 'menu', 'aria-expanded': 'false'
    });
    if (s.avatar && FF.Avatars) b.appendChild(FF.Avatars.img(s.avatar, 'account-chip__ava'));
    else b.appendChild(FF.Icons.icon('user'));
    b.addEventListener('click', function () {
      if (document.getElementById('admin-account-menu')) closeMenu();
      else openMenu(b);
    });
    box.appendChild(b);
  }

  /* ---------- Section navigation ----------
     groups: [{ id, label, icon, pages: [{ id, label, icon, desc }] }] from admin.js.
     Wide screens: a menu bar, one dropdown per group (a one-page group is a plain link).
     Phones: a bottom bar with one button per group; a group opens a sheet of its pages.
     Every page with siblings also gets tabs above it (subnav). */

  var groups = [];
  var currentId = 'overview';

  function link(p, cur, cls) {
    var a = el('a', { class: cls + (p.id === cur ? ' is-active' : ''), href: '#' + p.id });
    if (p.id === cur) a.setAttribute('aria-current', 'page');
    return a;
  }

  // A page in a menu or sheet: icon tile, name and one line on what it is for.
  function pageItem(p, cur, cls) {
    var a = link(p, cur, cls);
    var ic = FF.ui.span(cls + '__icon');
    ic.appendChild(FF.Icons.icon(p.icon));
    a.appendChild(ic);
    var tx = FF.ui.span(cls + '__text');
    tx.appendChild(el('strong', {}, p.label));
    if (p.desc) tx.appendChild(el('span', {}, p.desc));
    a.appendChild(tx);
    return a;
  }

  function setOpen(d, on, focusFirst) {
    d.classList.toggle('is-open', on);
    var b = d.querySelector('.admin-drop__btn');
    var panel = d.querySelector('.admin-drop__panel');
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    panel.hidden = !on;
    if (on && focusFirst) {
      var first = panel.querySelector('a');
      if (first) first.focus();
    }
  }
  function closeDrops(except) {
    FF.ui.$$('.admin-drop.is-open').forEach(function (d) { if (d !== except) setOpen(d, false); });
  }
  document.addEventListener('pointerdown', function (e) {
    if (!(e.target.closest && e.target.closest('.admin-drop'))) closeDrops();
  }, true);

  function topNav(n, cur) {
    FF.ui.clear(n);
    n.hidden = false;
    groups.forEach(function (g) {
      var active = g.pages.some(function (p) { return p.id === cur; });
      if (g.pages.length === 1) {
        var a = link(g.pages[0], cur, 'admin-nav__item');
        a.appendChild(FF.Icons.icon(g.icon));
        a.appendChild(FF.ui.span('', g.label));
        n.appendChild(a);
        return;
      }
      var d = el('div', { class: 'admin-drop' });
      var pid = FF.UI.uid('menu');
      var b = el('button', { type: 'button', class: 'admin-nav__item admin-drop__btn' + (active ? ' is-active' : ''), 'aria-expanded': 'false', 'aria-controls': pid });
      b.appendChild(FF.Icons.icon(g.icon));
      b.appendChild(FF.ui.span('', g.label));
      b.appendChild(FF.Icons.icon('caret-down', '', 'admin-drop__caret'));
      var panel = el('div', { class: 'admin-drop__panel', id: pid, role: 'group', 'aria-label': g.label });
      panel.hidden = true;
      g.pages.forEach(function (p) {
        var it = pageItem(p, cur, 'admin-menu-item');
        it.addEventListener('click', function () { setOpen(d, false); });
        panel.appendChild(it);
      });
      b.addEventListener('click', function () {
        var on = !d.classList.contains('is-open');
        closeDrops(d);
        setOpen(d, on, on && FF.Nav && FF.Nav.modality === 'keyboard');
      });
      // Like a menu bar: with one menu open, pointing at another opens that one.
      b.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse' || d.classList.contains('is-open') || !document.querySelector('.admin-drop.is-open')) return;
        closeDrops(d);
        setOpen(d, true);
      });
      b.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowDown') { e.preventDefault(); closeDrops(d); setOpen(d, true, true); }
      });
      panel.addEventListener('keydown', function (e) {
        var items = FF.ui.$$('a', panel);
        var i = items.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); setOpen(d, false); b.focus(); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
        else if (e.key === 'Tab' && ((e.shiftKey && i === 0) || (!e.shiftKey && i === items.length - 1))) setOpen(d, false);
      });
      d.appendChild(b);
      d.appendChild(panel);
      n.appendChild(d);
    });
  }

  function tabItem(node, iconKey, label) {
    var ic = FF.ui.span('tabbar__icon');
    ic.appendChild(FF.Icons.icon(iconKey));
    node.appendChild(ic);
    node.appendChild(FF.ui.span('tabbar__label', label));
    return node;
  }

  // Phones: a group's pages in a sheet from the bottom.
  function openGroup(g, cur) {
    var body = el('nav', { class: 'admin-more', 'aria-label': g.label });
    var sheet;
    g.pages.forEach(function (p) {
      var a = pageItem(p, cur, 'admin-menu-item');
      a.addEventListener('click', function () { if (sheet) sheet.close(); });
      body.appendChild(a);
    });
    sheet = FF.UI.sheet({ title: g.label, body: body, className: 'admin-group-sheet' });
  }

  function tabBar(cur) {
    var bar = document.getElementById('admin-tabbar');
    if (!bar) {
      bar = el('nav', { class: 'tabbar admin-tabbar', id: 'admin-tabbar', 'aria-label': 'Admin sections' });
      document.body.appendChild(bar);
      document.body.classList.add('has-admin-tabbar');
    }
    FF.ui.clear(bar);
    groups.forEach(function (g) {
      var active = g.pages.some(function (p) { return p.id === cur; });
      if (g.pages.length === 1) {
        bar.appendChild(tabItem(link(g.pages[0], cur, 'tabbar__item'), g.icon, g.label));
        return;
      }
      var b = el('button', { type: 'button', class: 'tabbar__item' + (active ? ' is-active' : ''), 'aria-haspopup': 'dialog' });
      if (active) b.setAttribute('aria-current', 'page');
      tabItem(b, g.icon, g.label);
      b.addEventListener('click', function () { openGroup(g, cur); });
      bar.appendChild(b);
    });
  }

  /* Tabs for the pages of one group, above the page. */
  function subnav(g, cur) {
    var n = el('nav', { class: 'admin-subnav', 'aria-label': g.label + ' pages' });
    g.pages.forEach(function (p) {
      var a = link(p, cur, 'admin-subnav__item');
      a.appendChild(FF.Icons.icon(p.icon));
      a.appendChild(FF.ui.span('', p.label));
      n.appendChild(a);
    });
    return n;
  }

  /* ---------- Quick search (Ctrl K, Cmd K or /) ---------- */

  function actions() {
    var dark = FF.Theme.resolvedTheme() === 'dark';
    return [
      { label: 'Open the app', icon: 'play', desc: 'PlayMona as players see it', run: function () { window.location.assign(FF.page('play')); } },
      { label: dark ? 'Light mode' : 'Dark mode', icon: dark ? 'sun' : 'moon', desc: 'Change how the portal looks', run: function () { FF.Theme.setTheme(dark ? 'light' : 'dark'); } },
      { label: 'Sign out', icon: 'sign-out', desc: 'Leave the admin portal', run: signOut }
    ];
  }

  function closePalette() {
    var p = document.getElementById('admin-palette');
    if (!p) return;
    if (p._back && p._back.focus) { try { p._back.focus(); } catch (e) {} }
    p.parentNode.removeChild(p);
    document.body.classList.remove('admin-palette-open');
  }

  function openPalette() {
    if (document.getElementById('admin-palette')) return;
    closeMenu();
    closeDrops();
    var items = [];
    groups.forEach(function (g) {
      g.pages.forEach(function (p) {
        items.push({ label: p.label, icon: p.icon, desc: (g.pages.length > 1 ? g.label + ' · ' : '') + p.desc, run: function () { window.location.hash = p.id; } });
      });
    });
    items = items.concat(actions());

    var back = document.activeElement;
    var wrap = el('div', { class: 'admin-palette', id: 'admin-palette' });
    var box = el('div', { class: 'admin-palette__box', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search the admin portal' });
    var listId = FF.UI.uid('pal');
    var field = el('div', { class: 'admin-palette__field' });
    field.appendChild(FF.Icons.icon('magnifying-glass'));
    var input = el('input', {
      type: 'text', class: 'admin-palette__input', placeholder: 'Go to a page or do something…',
      role: 'combobox', 'aria-expanded': 'true', 'aria-controls': listId, 'aria-autocomplete': 'list', autocomplete: 'off', spellcheck: 'false'
    });
    field.appendChild(input);
    field.appendChild(el('kbd', { class: 'admin-kbd' }, 'Esc'));
    box.appendChild(field);
    var list = el('ul', { class: 'admin-palette__list', id: listId, role: 'listbox', 'aria-label': 'Results' });
    box.appendChild(list);
    wrap.appendChild(box);
    wrap._back = back;
    document.body.appendChild(wrap);
    document.body.classList.add('admin-palette-open');

    var shown = [], sel = 0;
    function pick(it) { closePalette(); it.run(); }
    function draw() {
      var words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      shown = items.filter(function (it) {
        var hay = (it.label + ' ' + it.desc).toLowerCase();
        return words.every(function (w) { return hay.indexOf(w) !== -1; });
      });
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      FF.ui.clear(list);
      if (!shown.length) { list.appendChild(el('li', { class: 'admin-palette__empty' }, 'Nothing matches that.')); input.removeAttribute('aria-activedescendant'); return; }
      shown.forEach(function (it, i) {
        var li = el('li', { class: 'admin-palette__item' + (i === sel ? ' is-sel' : ''), role: 'option', id: listId + '-' + i, 'aria-selected': i === sel ? 'true' : 'false' });
        var ic = FF.ui.span('admin-palette__icon');
        ic.appendChild(FF.Icons.icon(it.icon));
        li.appendChild(ic);
        var tx = FF.ui.span('admin-palette__text');
        tx.appendChild(el('strong', {}, it.label));
        tx.appendChild(el('span', {}, it.desc));
        li.appendChild(tx);
        li.addEventListener('pointermove', function () { if (sel !== i) { sel = i; mark(); } });
        li.addEventListener('click', function () { pick(it); });
        list.appendChild(li);
      });
      mark();
    }
    function mark() {
      FF.ui.$$('.admin-palette__item', list).forEach(function (li, i) {
        li.classList.toggle('is-sel', i === sel);
        li.setAttribute('aria-selected', i === sel ? 'true' : 'false');
        if (i === sel && li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
      });
      input.setAttribute('aria-activedescendant', listId + '-' + sel);
    }
    input.addEventListener('input', function () { sel = 0; draw(); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (shown.length) { sel = (sel + 1) % shown.length; mark(); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (shown.length) { sel = (sel - 1 + shown.length) % shown.length; mark(); } }
      else if (e.key === 'Enter') { e.preventDefault(); if (shown[sel]) pick(shown[sel]); }
      else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
      else if (e.key === 'Tab') e.preventDefault();
    });
    wrap.addEventListener('pointerdown', function (e) { if (e.target === wrap) closePalette(); });
    draw();
    setTimeout(function () { input.focus(); }, 0);
  }

  document.addEventListener('keydown', function (e) {
    if (!groups.length) return;
    var typing = e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); openPalette(); }
    else if (e.key === '/' && !typing && !document.querySelector('.ff-dialog')) { e.preventDefault(); openPalette(); }
    else if (e.key === 'Escape') {
      var open = document.querySelector('.admin-drop.is-open');
      if (open) { setOpen(open, false); open.querySelector('.admin-drop__btn').focus(); }
    }
  });

  function searchButton() {
    var mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
    var b = el('button', { type: 'button', class: 'admin-search', 'aria-label': 'Search the admin portal', title: 'Search (' + (mac ? 'Cmd' : 'Ctrl') + ' K)' });
    b.appendChild(FF.Icons.icon('magnifying-glass'));
    b.appendChild(FF.ui.span('admin-search__text', 'Search'));
    b.appendChild(el('kbd', { class: 'admin-kbd admin-search__kbd' }, mac ? '⌘K' : 'Ctrl K'));
    b.addEventListener('click', openPalette);
    return b;
  }

  /* ---------- Phones: tables become stacked cards ----------
     Each cell gets its column's name (data-label); css/admin.css shows it beside the value
     on narrow screens, so no table needs scrolling sideways. */
  function labelTables(root) {
    FF.ui.$$('table.admin-table', root).forEach(function (t) {
      var heads = FF.ui.$$('thead th', t).map(function (th) { return th.textContent.trim(); });
      if (!heads.length) return;
      t.classList.add('admin-table--stack');
      FF.ui.$$('tbody tr', t).forEach(function (tr) {
        Array.prototype.forEach.call(tr.children, function (c, i) {
          if (!c.hasAttribute('data-label')) c.setAttribute('data-label', heads[i] || '');
        });
      });
    });
  }
  var labelTimer = null;
  function watchTables() {
    var m = document.getElementById('admin-main');
    if (!m || m._tablesWatched || !window.MutationObserver) return;
    m._tablesWatched = true;
    new MutationObserver(function () {
      clearTimeout(labelTimer);
      labelTimer = setTimeout(function () { labelTables(m); }, 30);
    }).observe(m, { childList: true, subtree: true });
  }

  function nav(list, cur) {
    groups = list;
    currentId = cur;
    closeMenu();
    closeDrops();
    closePalette();
    topNav(document.getElementById('admin-nav'), cur);
    tabBar(cur);
    watchTables();
  }

  FF.AdminShell = { account: account, nav: nav, subnav: subnav, palette: openPalette, closeMenu: closeMenu, searchButton: searchButton };
})();
