/* ============================================================
   PLAYMONA — bottlerecall/board.js
   The two drawers and the tray: the only part of Bottle Recall the
   player touches.

   The solving drawer on top carries the slots. The hidden drawer
   underneath shows a "?" panel and holds nothing in the DOM until
   reveal() is called, so the answer cannot be found by looking at
   the page.

   After a check, setMarks() puts a tick or a cross under each place.
   A mark belongs to the bottle that earned it: move that bottle and
   the mark goes with it, because it no longer says anything true.

   Bottles move by drag or by tap-then-tap; neither is a fallback for
   the other. A long press enlarges a bottle, which is how a twelve
   slot board stays readable on a phone.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  FF.BottleRecall = FF.BottleRecall || {};

  var DRAG_SLOP = 8;        // px before a press becomes a drag
  var HOLD_MS = 420;        // press and hold to enlarge

  function t(key, fallback, vars) { return FF.t ? FF.t(key, fallback, vars) : fallback; }
  function el(tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); }
  function sound(name) { if (FF.Audio && FF.Audio.play) FF.Audio.play(name); }

  function lib() { return FF.BottleRecall.Library; }

  function bottleImg(id, cls) {
    return el('img', {
      class: 'br-bottle__img' + (cls ? ' ' + cls : ''),
      src: lib().src(id),
      alt: '',
      draggable: 'false',
      loading: 'eager'
    });
  }

  /* Columns per line. A wide board wraps on a narrow phone; that is layout
     only, and the counts still cover the whole drawer. */
  function columns(slots) {
    return { wide: slots, narrow: slots <= 6 ? slots : Math.ceil(slots / 2) };
  }

  function create(opts) {
    var slots = opts.slots;
    var pool = opts.pool.slice();
    var row = new Array(slots);            // bottle id per slot, or undefined
    var selected = null;                   // bottle id picked up by tapping
    var locked = false;
    var drag = null;
    var holdTimer = null;
    var zoom = null;
    var booted = false;          // the first paint happens before create() returns
    var marks = [];              // true, false or undefined per slot, from the last check
    var markedFor = [];          // the bottle each mark was given for

    var cols = columns(slots);
    var root = el('div', {
      class: 'br-board',
      style: {
        '--br-cols': String(cols.wide),
        '--br-cols-narrow': String(cols.narrow),
        '--br-tray-size': (pool.length >= 12 ? 44 : pool.length >= 9 ? 48 : 54) + 'px'
      }
    });

    /* ---------- the drawers ---------- */

    var slotNodes = [];
    var slotRow = el('div', { class: 'br-slots' });
    for (var i = 0; i < slots; i++) slotRow.appendChild(makeSlot(i));

    var solveDrawer = el('div', { class: 'br-drawer br-drawer--solve' }, [
      slotRow,
      el('div', { class: 'br-drawer__body' }, el('div', { class: 'br-drawer__ridges' }))
    ]);

    var hiddenBack = el('div', { class: 'br-slots br-slots--reveal' });
    var hiddenDrawer = el('div', { class: 'br-drawer br-drawer--hidden' }, [
      el('div', { class: 'br-flip' }, [
        el('div', { class: 'br-face br-face--front' }, [
          el('div', { class: 'br-drawer__ridges' }),
          el('span', { class: 'br-face__mark', 'aria-hidden': 'true' },
            FF.Icons ? FF.Icons.icon('question') : '?')
        ]),
        el('div', { class: 'br-face br-face--back' }, hiddenBack)
      ])
    ]);
    hiddenDrawer.setAttribute('aria-label', t('brHiddenDrawer', 'The hidden drawer, closed'));

    root.appendChild(el('div', { class: 'br-drawers' }, [solveDrawer, hiddenDrawer]));

    /* ---------- the tray ---------- */

    var trayNodes = {};
    var tray = el('div', { class: 'br-tray', role: 'group', 'aria-label': t('brTray', 'Bottles to choose from') });
    pool.forEach(function (id) {
      var node = makeTrayBottle(id);
      trayNodes[id] = node;
      tray.appendChild(node);
    });
    root.appendChild(tray);

    /* ---------- building blocks ---------- */

    /* An empty slot is drawn as the outline of a bottle with its position
       number in it, so it reads as somewhere to put one. */
    function slotInner(index) {
      var kids = [
        el('span', { class: 'br-slot__ghost', 'aria-hidden': 'true' },
          el('span', { class: 'br-slot__num' }, String(index + 1))),
        el('span', { class: 'br-slot__hole', 'aria-hidden': 'true' })
      ];
      if (row[index]) kids.push(el('span', { class: 'br-slot__bottle' }, bottleImg(row[index])));
      var mark = markFor(index);
      if (mark !== undefined) {
        kids.push(el('span', { class: 'br-mark ' + (mark ? 'is-right' : 'is-wrong'), 'aria-hidden': 'true' },
          FF.Icons ? FF.Icons.icon(mark ? 'check' : 'close') : (mark ? '✓' : '✗')));
      }
      return kids;
    }

    /* A mark only stands while the bottle that earned it is still in that place. */
    function markFor(index) {
      if (marks[index] === undefined) return undefined;
      if (!row[index] || markedFor[index] !== row[index]) return undefined;
      return marks[index];
    }

    function clearMarks() {
      marks = [];
      markedFor = [];
    }

    function makeSlot(index) {
      var node = el('button', {
        type: 'button',
        class: 'br-slot',
        dataset: { slot: String(index) },
        'aria-label': slotLabel(index)
      }, slotInner(index));
      node.addEventListener('click', function (e) {
        e.preventDefault();
        if (locked) return;
        onSlotTap(index);
      });
      slotNodes.push(node);
      return node;
    }

    function makeTrayBottle(id) {
      var node = el('button', {
        type: 'button',
        class: 'br-bottle br-bottle--tray',
        dataset: { bottle: id },
        'aria-label': lib().label(id)
      }, bottleImg(id));
      node.addEventListener('click', function (e) {
        e.preventDefault();
        if (locked || node.classList.contains('is-used')) return;
        onTrayTap(id);
      });
      return node;
    }

    function slotLabel(index) {
      var id = row[index];
      if (!id) return t('brSlotEmpty', 'Position {n}, empty', { n: index + 1 });
      var mark = markFor(index);
      if (mark === true) {
        return t('brSlotRight', 'Position {n}, {bottle}, right place',
          { n: index + 1, bottle: lib().label(id) });
      }
      if (mark === false) {
        return t('brSlotWrong', 'Position {n}, {bottle}, wrong place',
          { n: index + 1, bottle: lib().label(id) });
      }
      return t('brSlotFull', 'Position {n}, {bottle}', { n: index + 1, bottle: lib().label(id) });
    }

    /* ---------- drawing ---------- */

    function paint() {
      for (var i = 0; i < slots; i++) {
        var node = slotNodes[i];
        var id = row[i] || '';
        var mark = markFor(i);
        var key = id + '|' + (mark === undefined ? '' : mark);
        if (node.getAttribute('data-holds') !== key) {
          node.setAttribute('data-holds', key);
          FF.ui.clear(node);
          slotInner(i).forEach(function (k) { node.appendChild(k); });
        }
        node.classList.toggle('is-filled', !!id);
        node.classList.toggle('is-target', !id && !!selected);
        node.setAttribute('aria-label', slotLabel(i));
      }
      pool.forEach(function (id) {
        var used = row.indexOf(id) !== -1;
        var node = trayNodes[id];
        node.classList.toggle('is-used', used);
        node.classList.toggle('is-picked', selected === id);
        node.disabled = used || locked;
        node.setAttribute('aria-pressed', selected === id ? 'true' : 'false');
      });
      if (booted && opts.onChange) opts.onChange(filledCount());
    }

    function filledCount() {
      var n = 0;
      for (var i = 0; i < slots; i++) if (row[i]) n++;
      return n;
    }

    /* ---------- placing ---------- */

    function place(id, index) {
      var from = row.indexOf(id);
      var displaced = row[index];
      if (from === index) return;
      if (from !== -1) row[from] = displaced;        // slot to slot: the two swap
      else if (displaced) row[index] = undefined;    // tray to full slot: the old one goes back
      row[index] = id;
      selected = null;
      sound('tap');
      paint();
      var node = slotNodes[index];
      node.classList.remove('br-pop');
      void node.offsetWidth;
      if (!opts.reduceMotion) node.classList.add('br-pop');
    }

    function unplace(index) {
      if (!row[index]) return;
      row[index] = undefined;
      selected = null;
      sound('flip');
      paint();
    }

    function onTrayTap(id) {
      if (selected === id) { selected = null; paint(); return; }
      selected = id;
      sound('select');
      var empty = row.indexOf(undefined);
      paint();
      if (empty !== -1) slotNodes[empty].focus();
    }

    function onSlotTap(index) {
      if (selected) { place(selected, index); return; }
      if (row[index]) {
        selected = row[index];
        unplace(index);
        selected = null;
        paint();
      }
    }

    /* ---------- drag ---------- */

    function pointerDown(e) {
      if (locked || e.button === 1 || e.button === 2) return;
      var trayNode = e.target.closest ? e.target.closest('.br-bottle--tray') : null;
      var slotNode = e.target.closest ? e.target.closest('.br-slot') : null;
      var id = null;
      var fromSlot = -1;
      if (trayNode && !trayNode.classList.contains('is-used')) id = trayNode.dataset.bottle;
      else if (slotNode) {
        fromSlot = Number(slotNode.dataset.slot);
        id = row[fromSlot];
      }
      if (!id) return;
      drag = { id: id, fromSlot: fromSlot, x: e.clientX, y: e.clientY, moved: false, ghost: null, over: null,
        from: trayNode || slotNode };
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        if (drag && !drag.moved) { showZoom(drag.id); drag = null; }
      }, HOLD_MS);
    }

    function pointerMove(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!drag.moved && dx * dx + dy * dy < DRAG_SLOP * DRAG_SLOP) return;
      if (!drag.moved) {
        drag.moved = true;
        clearTimeout(holdTimer);
        selected = null;
        drag.ghost = el('div', { class: 'br-ghost' }, bottleImg(drag.id));
        document.body.appendChild(drag.ghost);
        root.classList.add('is-dragging');
        if (drag.fromSlot >= 0) slotNodes[drag.fromSlot].classList.add('is-lifting');
        paint();
      }
      e.preventDefault();
      drag.ghost.style.transform = 'translate(' + (e.clientX - 34) + 'px,' + (e.clientY - 56) + 'px)';
      var under = document.elementFromPoint(e.clientX, e.clientY);
      var slotNode = under && under.closest ? under.closest('.br-slot') : null;
      if (drag.over && drag.over !== slotNode) drag.over.classList.remove('is-over');
      drag.over = slotNode;
      if (slotNode) slotNode.classList.add('is-over');
    }

    function pointerUp(e) {
      clearTimeout(holdTimer);
      if (!drag) return;
      var d = drag;
      drag = null;
      root.classList.remove('is-dragging');
      if (d.fromSlot >= 0) slotNodes[d.fromSlot].classList.remove('is-lifting');
      if (d.over) d.over.classList.remove('is-over');
      if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
      var under = document.elementFromPoint(e.clientX, e.clientY);
      var slotNode = under && under.closest ? under.closest('.br-slot') : null;
      /* A flick so quick the browser reported no move still counts as a drop
         when it ends somewhere else; a press that ends where it began is a tap,
         and the click handler deals with that. */
      if (!d.moved) {
        if (slotNode && slotNode !== d.from) place(d.id, Number(slotNode.dataset.slot));
        return;
      }
      if (slotNode) place(d.id, Number(slotNode.dataset.slot));
      else if (d.fromSlot >= 0) unplace(d.fromSlot);   // dragged out of the drawer
      else paint();
    }

    root.addEventListener('pointerdown', pointerDown);
    window.addEventListener('pointermove', pointerMove, { passive: false });
    window.addEventListener('pointerup', pointerUp);
    window.addEventListener('pointercancel', pointerUp);

    /* ---------- press and hold to enlarge ---------- */

    function showZoom(id) {
      hideZoom();
      zoom = el('div', { class: 'br-zoom', role: 'presentation' }, [
        bottleImg(id, 'br-zoom__img'),
        el('span', { class: 'br-zoom__name' }, lib().label(id))
      ]);
      document.body.appendChild(zoom);
      if (FF.UI && FF.UI.announce) FF.UI.announce(lib().label(id));
      setTimeout(hideZoom, 1400);
    }

    function hideZoom() {
      if (zoom && zoom.parentNode) zoom.parentNode.removeChild(zoom);
      zoom = null;
    }

    /* ---------- the reveal ---------- */

    function reveal(answer, done) {
      locked = true;
      paint();
      hiddenDrawer.setAttribute('aria-label', t('brHiddenDrawerOpen', 'The hidden drawer, open'));
      FF.ui.clear(hiddenBack);
      answer.forEach(function (id) {
        hiddenBack.appendChild(el('div', { class: 'br-slot is-filled is-revealed' }, [
          el('span', { class: 'br-slot__hole', 'aria-hidden': 'true' }),
          el('span', { class: 'br-slot__bottle' }, bottleImg(id))
        ]));
      });
      root.classList.add('is-solved');
      sound('winner');
      if (opts.reduceMotion) {
        root.classList.add('is-open', 'no-spin');
        if (done) setTimeout(done, 300);
        return;
      }
      setTimeout(function () {
        root.classList.add('is-open');
        sound('flip');
        /* A short burst as the drawer comes round — the one celebration the
           gameplay area gets, and only once the answer is already shown. */
        if (FF.Confetti && FF.Confetti.burst) setTimeout(function () { FF.Confetti.burst(60); }, 650);
        if (done) setTimeout(done, 1500);
      }, 420);
    }

    function destroy() {
      clearTimeout(holdTimer);
      hideZoom();
      if (drag && drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
      drag = null;
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
      window.removeEventListener('pointercancel', pointerUp);
    }

    paint();
    booted = true;

    return {
      node: root,
      getRow: function () { return row.slice(); },
      setRow: function (ids, savedMarks) {
        for (var i = 0; i < slots; i++) row[i] = ids && ids[i] && pool.indexOf(ids[i]) !== -1 ? ids[i] : undefined;
        if (savedMarks && savedMarks.length) {
          marks = savedMarks.slice();
          markedFor = row.slice();
        } else clearMarks();
        selected = null;
        paint();
      },
      full: function () { return filledCount() === slots; },
      clear: function () {
        for (var i = 0; i < slots; i++) row[i] = undefined;
        clearMarks();
        selected = null;
        sound('flip');
        paint();
      },
      /* Puts a tick or a cross under each place, from the check just made. */
      setMarks: function (list) {
        marks = (list || []).slice();
        markedFor = row.slice();
        paint();
      },
      marks: function () { return marks.slice(); },
      shake: function () {
        if (opts.reduceMotion) return;
        root.classList.remove('br-shake');
        void root.offsetWidth;
        root.classList.add('br-shake');
      },
      lock: function () { locked = true; paint(); },
      unlock: function () { locked = false; paint(); },
      reveal: reveal,
      destroy: destroy
    };
  }

  FF.BottleRecall.Board = { create: create };
})();
