/* ============================================================
   PLAYMONA — games/bottleRecall.js
   Bottle Recall: a drawer holds a row of bottles in a secret order.
   Fill the drawer above it, tap Check Order, and the only thing you
   are told is how many bottles are in the right place and how many
   are in the drawer but somewhere else. Work out the rest. The
   hidden drawer turns round when you have it exactly right.

   One visit plays many stages or a timed run; the flow lives in
   FF.BottleRecall.Screens.run and api.end fires once, on Done.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  function t(key, fallback) { return FF.t ? FF.t(key, fallback) : fallback; }

  function start(api) {
    var BR = FF.BottleRecall;
    if (!BR || !BR.Screens || !BR.Rules || !BR.Rules.count()) {
      FF.GameUI.exitCard(api, t('brName', 'Bottle Recall'),
        t('needsData', 'This game needs its stages, which could not be found. Please try again later.'));
      return;
    }
    FF.safe(function () { BR.Screens.run(api); }, function () {
      FF.GameUI.exitCard(api, t('brName', 'Bottle Recall'),
        t('somethingWrong', 'Something went wrong. Please try again.'));
    });
  }

  FF.registerGame({
    id: 'bottleRecall',
    name: 'Bottle Recall',
    description: 'Work out the secret order of the bottles in the hidden drawer.',
    category: 'memory',
    icon: '🧴',
    players: [1, 1],
    difficulty: 'Normal',
    duration: 5,
    tags: ['logic', 'deduction', 'puzzle'],
    modes: ['solo'],
    defaultMode: 'solo',
    leaderboard: true,
    coverFocus: 'center 30%',
    howToPlay: [
      'A drawer under the counter holds bottles in a secret order. You never see it.',
      'Fill the drawer on top: drag a bottle from the tray, or tap one and then tap a slot.',
      'Tap Check order. You are told how many bottles are in the right place, and how many are in the drawer but in the wrong place — never which ones.',
      'Change what you think is wrong and check again. Every check that is not right counts as a mistake.',
      'Get the whole row right and the hidden drawer turns round. Fewer mistakes and less time earn more stars.'
    ],
    start: start
  });
})();
