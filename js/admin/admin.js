/* ============================================================
   PLAYMONA — admin/admin.js
   Boots the admin portal (playmona.com/admin): signs in with the
   PlayMona account already on this device, checks it is an admin,
   then shows the pages in js/admin/pages.js.

   Making someone an admin (once, by hand): Firebase console →
   Realtime Database → add  admins / <their uid> : true
   Everyone else just sees "No access". To find a new admin's uid,
   they open /admin#setup while signed in.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  /* Every page, grouped the way the menus show them (js/admin/shell.js draws the menus).
     The id is the address (#orders). 'overview' stays the dashboard's id so old links work. */
  var GROUPS = [
    { id: 'home', label: 'Dashboard', icon: 'house', pages: [
      { id: 'overview', label: 'Dashboard', icon: 'house', desc: 'Money, players and what needs you' }
    ] },
    { id: 'people', label: 'Players', icon: 'users', pages: [
      { id: 'users', label: 'Players', icon: 'users', desc: 'Accounts, guests, Plus and bans' },
      { id: 'rooms', label: 'Live rooms', icon: 'wifi', desc: 'Rooms open now and Watch live' },
      { id: 'crew', label: 'Crew', icon: 'users-three', desc: 'Server players who fill empty seats' },
      { id: 'usage', label: 'Usage', icon: 'chart-line', desc: 'Visitors, plays, sign-ups and installs' }
    ] },
    { id: 'content', label: 'Content', icon: 'game-controller', pages: [
      { id: 'games', label: 'Games', icon: 'game-controller', desc: 'On or off, guests, Plus and badges' },
      { id: 'daily', label: 'Daily & leaderboards', icon: 'trophy', desc: 'The game of the day and the boards' },
      { id: 'music', label: 'Music', icon: 'music', desc: 'Songs players can play, in order' }
    ] },
    { id: 'money', label: 'Money', icon: 'coins', pages: [
      { id: 'finance', label: 'Overview', icon: 'coins', desc: 'Takings, balance and best sellers' },
      { id: 'orders', label: 'Orders', icon: 'receipt', desc: 'Every checkout and its invoice' },
      { id: 'plans', label: 'Plus plans', icon: 'crown', desc: 'Prices, sales and plan pictures' },
      { id: 'providers', label: 'Payments', icon: 'credit-card', desc: 'Linkwa, Nardopay and showing Plus' }
    ] },
    { id: 'settings', label: 'Settings', icon: 'gear', pages: [
      { id: 'site', label: 'General', icon: 'megaphone', desc: 'Announcement and maintenance' },
      { id: 'features', label: 'Online features', icon: 'toggle', desc: 'Switch features off for players' },
      { id: 'guests', label: 'Guests', icon: 'user', desc: 'What guests can use without an account' }
    ] }
  ];
  var PAGES = [];
  GROUPS.forEach(function (g) { g.pages.forEach(function (p) { p.group = g; PAGES.push(p); }); });
  // Old addresses from before the pages were split.
  var MOVED = { dashboard: 'overview', finances: 'finance' };

  var el = function (tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); };
  function main() { return document.getElementById('admin-main'); }

  function message(title, body, actions) {
    var m = FF.ui.clear(main());
    var box = el('section', { class: 'locked-panel' });
    var ic = FF.ui.span('locked-panel__icon');
    ic.appendChild(FF.Icons.icon('shield'));
    box.appendChild(ic);
    box.appendChild(el('h1', { class: 'page-title' }, title));
    if (typeof body === 'string') box.appendChild(el('p', { class: 'page-sub' }, body));
    else if (body) box.appendChild(body);
    if (actions) box.appendChild(el('div', { class: 'btn-stack locked-panel__actions' }, actions));
    m.appendChild(box);
  }

  function signInLink() {
    var a = el('a', { class: 'btn btn-lg btn-primary', href: FF.page('play') });
    a.appendChild(FF.Icons.icon('arrow-right'));
    a.appendChild(FF.ui.span('', 'Sign in to PlayMona'));
    return a;
  }

  // What a signed-in non-admin sees: nothing about how admin works.
  function noAccess() {
    var home = el('a', { class: 'btn btn-lg btn-primary', href: FF.page('play') });
    home.appendChild(FF.Icons.icon('arrow-right'));
    home.appendChild(FF.ui.span('', 'Go to PlayMona'));
    message('No access', 'This page is not available for your account.', [home]);
  }

  // /admin#setup: shows the account id to add as an admin in the Firebase console.
  function notAdmin() {
    var uid = FF.AdminData.uid() || '';
    var body = el('div', {});
    body.appendChild(el('p', { class: 'page-sub' }, 'This account is not an admin. To make it one, open the Firebase console → Realtime Database, and add admins → this account id → true.'));
    var code = el('input', { class: 'input admin-uid', readonly: true, value: uid, 'aria-label': 'Account id' });
    code.addEventListener('focus', function () { code.select(); });
    body.appendChild(code);
    message('Admins only', body, [
      FF.UI.button('Copy account id', { class: 'btn-lg', icon: 'copy', onClick: function () {
        try { navigator.clipboard.writeText(uid).then(function () { FF.UI.toast('Copied'); }); } catch (e) { code.focus(); }
      } }),
      FF.UI.button('Check again', { class: 'btn-lg btn-primary', icon: 'arrow-right', onClick: function () { window.location.reload(); } })
    ]);
  }

  function me() {
    var box = FF.ui.clear(document.getElementById('admin-me'));
    FF.AdminShell.account(box);   // avatar button with the account menu (js/admin/shell.js)
  }

  function current() {
    var id = (window.location.hash || '').replace('#', '');
    id = MOVED[id] || id;
    return PAGES.some(function (p) { return p.id === id; }) ? id : 'overview';
  }
  function page(id) { return PAGES.filter(function (p) { return p.id === id; })[0]; }

  // Menus in the header on wide screens, bottom bar on phones (js/admin/shell.js).
  function nav() { FF.AdminShell.nav(GROUPS, current()); }

  function show() {
    nav();
    var id = current();
    var m = FF.ui.clear(main());
    if (FF.AdminData.mode() === 'local') {
      m.appendChild(el('p', { class: 'notice notice--info admin-devnote' }, 'Test mode: showing this browser\'s own test data (device-only accounts), not the live site.'));
    }
    var p = page(id);
    // The other pages in this group, as tabs above the page.
    if (p.group.pages.length > 1) m.appendChild(FF.AdminShell.subnav(p.group, id));
    FF.safe(function () { FF.AdminPages[id](m); });
    document.title = (p.group.pages.length > 1 && p.label !== p.group.label ? p.group.label + ' · ' + p.label : p.label) + ' · Admin · PlayMona';
    window.scrollTo(0, 0);
    m.focus({ preventScroll: true });
  }

  function boot() {
    FF.Storage.init();
    if (FF.i18n) FF.i18n.init();
    FF.Theme.init();
    FF.Auth.init().then(function () {
      return FF.AdminData.connect();
    }).then(function (result) {
      if (result === 'signed-out') {
        message('Sign in', 'Sign in to PlayMona to continue.', [signInLink()]);
        return;
      }
      if (result === 'not-admin') {
        if (window.location.hash === '#setup') notAdmin(); else noAccess();
        return;
      }
      me();
      // Admins count as active too, and get their own entry in the player list.
      if (FF.Track) FF.Track.seen();
      window.addEventListener('hashchange', show);
      FF.Admin = { reload: show, groups: GROUPS };
      show();
    }).catch(function () {
      message('Could not connect', 'Check the internet connection and try again.', [
        FF.UI.button('Try again', { class: 'btn-lg btn-primary', onClick: function () { window.location.reload(); } })
      ]);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
