/* ============================================================
   PLAYMONA — admin/icons.js
   A few line icons only the admin portal uses (money, orders,
   trends, menus). Same 24x24 stroke style as icons-custom.js;
   added to FF.Icons.custom only when the app has no icon of
   that name, so the app's own icons always win.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  if (!FF.Icons || !FF.Icons.custom) return;

  function ico(inner) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }

  var extra = {
    'coins': ico('<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v4c0 1.66 2.69 3 6 3s6-1.34 6-3V7"/><path d="M9 14v4c0 1.66 2.69 3 6 3s6-1.34 6-3v-4c0-1.66-2.69-3-6-3"/><path d="M3 11v3"/>'),
    'receipt': ico('<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    'credit-card': ico('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>'),
    'warning': ico('<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17h.01"/>'),
    'bell': ico('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
    'trend-up': ico('<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>'),
    'trend-down': ico('<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>'),
    'caret-down': ico('<path d="M6 9l6 6 6-6"/>'),
    'wallet': ico('<path d="M4 7a2 2 0 0 1 2-2h11v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h2"/>'),
    'toggle': ico('<rect x="2" y="7" width="20" height="10" rx="5"/><circle cx="16" cy="12" r="3"/>'),
    'funnel': ico('<path d="M3 5h18l-7 8v6l-4-2v-4L3 5Z"/>'),
    'pulse': ico('<path d="M3 12h4l3-7 4 14 3-7h4"/>'),
    'arrow-up-right': ico('<path d="M7 17 17 7"/><path d="M8 7h9v9"/>'),
    'command': ico('<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6Z"/>')
  };
  Object.keys(extra).forEach(function (k) {
    if (FF.Icons.custom[k] == null && !(FF.Icons.set && FF.Icons.set[k])) FF.Icons.custom[k] = extra[k];
  });
})();
