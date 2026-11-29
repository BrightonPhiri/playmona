/* ============================================================
   PLAYMONA — bottlerecall/library.js
   The eighteen PlayMona bottles Bottle Recall deals from, cut from
   the three supplied collages into assets/images/games/bottleRecall/
   bottles/<id>.webp by `python tools/cut-art-sheets.py bottleRecall`.

   The collages hold eighteen; magenta is left out of play because it
   reads as pink at board size, so seventeen are dealt.

   Bottles differ only by the colour of the drink: that is the game.
   `family` groups the ones that are hard to tell apart, so the stage
   generator can ask a band for trays with more look-alikes in them.
   Nothing is printed on a bottle; the name is there for screen
   readers and never says where a bottle belongs.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  FF.BottleRecall = FF.BottleRecall || {};

  var ART = 'games/bottleRecall/bottles';

  /* family: bottles inside one family are the ones that look alike. */
  var BOTTLES = [
    { id: 'blue',    key: 'brBottleBlue',    name: 'Blue',    family: 'blues' },
    { id: 'sky',     key: 'brBottleSky',     name: 'Sky',     family: 'blues' },
    { id: 'teal',    key: 'brBottleTeal',    name: 'Teal',    family: 'blues' },
    { id: 'mint',    key: 'brBottleMint',    name: 'Mint',    family: 'blues' },
    { id: 'green',   key: 'brBottleGreen',   name: 'Green',   family: 'greens' },
    { id: 'lime',    key: 'brBottleLime',    name: 'Lime',    family: 'greens' },
    { id: 'olive',   key: 'brBottleOlive',   name: 'Olive',   family: 'greens' },
    { id: 'pink',    key: 'brBottlePink',    name: 'Pink',    family: 'pinks' },
    { id: 'orange',  key: 'brBottleOrange',  name: 'Orange',  family: 'warms' },
    { id: 'amber',   key: 'brBottleAmber',   name: 'Amber',   family: 'warms' },
    { id: 'yellow',  key: 'brBottleYellow',  name: 'Yellow',  family: 'warms' },
    { id: 'red',     key: 'brBottleRed',     name: 'Red',     family: 'earths' },
    { id: 'brown',   key: 'brBottleBrown',   name: 'Brown',   family: 'earths' },
    { id: 'white',   key: 'brBottleWhite',   name: 'White',   family: 'neutrals' },
    { id: 'silver',  key: 'brBottleSilver',  name: 'Silver',  family: 'neutrals' },
    { id: 'black',   key: 'brBottleBlack',   name: 'Black',   family: 'neutrals' },
    { id: 'purple',  key: 'brBottlePurple',  name: 'Purple',  family: 'purples' }
  ];

  var byId = {};
  var ids = [];
  BOTTLES.forEach(function (b) { byId[b.id] = b; ids.push(b.id); });

  function t(key, fallback) { return FF.t ? FF.t(key, fallback) : fallback; }

  FF.BottleRecall.Library = {
    all: BOTTLES,
    ids: ids,

    get: function (id) { return byId[id] || null; },

    has: function (id) { return !!byId[id]; },

    /* What a screen reader says for one bottle. Never a position. */
    label: function (id) {
      var b = byId[id];
      if (!b) return t('brBottleUnknown', 'Bottle');
      return t(b.key, b.name + ' bottle');
    },

    src: function (id) {
      return FF.Assets ? FF.Assets.artPath(ART, id) : 'assets/images/' + ART + '/' + id + '.webp';
    },

    family: function (id) {
      var b = byId[id];
      return b ? b.family : null;
    },

    /* How many look-alike pairs a tray holds — the generator's difficulty dial. */
    lookAlikePairs: function (list) {
      var counts = {};
      var pairs = 0;
      (list || []).forEach(function (id) {
        var f = byId[id] && byId[id].family;
        if (!f) return;
        pairs += counts[f] || 0;
        counts[f] = (counts[f] || 0) + 1;
      });
      return pairs;
    }
  };
})();
