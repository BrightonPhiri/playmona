/* ============================================================
   PLAYMONA — bottlerecall/screens.js
   Bottle Recall's screens and the flow between them. One visit can
   play many stages or a timed run; api.end fires once, when the
   player taps Done.

     landing      what you have done, and the two ways in
     picker       100 stages in bands, locked ones greyed
     play         the drawers, the tray, Check Order and the history
     results      stars, mistakes, time, best, and where to go next
     timed setup  30 / 60 / 120 seconds, with your best for each
     timed run    board after board until the clock stops
     timed result total, boards, mistakes, and whether it is a record

   Nothing on this page carries the answer until the drawer turns.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';
  FF.BottleRecall = FF.BottleRecall || {};

  function t(key, fallback, vars) {
    if (FF.t) return FF.t(key, fallback, vars);
    return String(fallback).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? vars[k] : m; });
  }
  function el(tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); }
  function div(cls, kids) { return el('div', cls ? { class: cls } : null, kids); }
  function span(cls, kids) { return el('span', cls ? { class: cls } : null, kids); }
  function icon(key) { return (FF.Icons && FF.Icons.icon) ? FF.Icons.icon(key) : span('', ''); }
  function button(label, opts) { return FF.UI && FF.UI.button ? FF.UI.button(label, opts) : FF.ui.button(label, opts); }
  function sound(name) { if (FF.Audio && FF.Audio.play) FF.Audio.play(name); }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function clock(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }
  function mount(root, node) { FF.ui.clear(root); root.appendChild(node); return node; }

  function starRow(got, cls) {
    var wrap = span(cls || 'br-stage__stars');
    for (var i = 1; i <= 3; i++) {
      var s = icon('star');
      if (s && s.classList && i > got) s.classList.add('is-off');
      wrap.appendChild(s);
    }
    wrap.appendChild(span('sr-only', t('brStarsOf', '{n} of 3 stars', { n: got })));
    return wrap;
  }

  var BAND_NAMES = {
    firstOrders: 'First orders',
    gettingTheIdea: 'Getting the idea',
    findingThePattern: 'Finding the pattern',
    narrowingDown: 'Narrowing down',
    sharpEyes: 'Sharp eyes',
    theLongRow: 'The long row',
    deepDrawer: 'Deep drawer',
    masterCellar: 'Master cellar'
  };
  function bandName(key) { return t('brBand_' + key, BAND_NAMES[key] || key); }

  /* ============================================================ */

  function run(api) {
    var P = FF.BottleRecall.Progress;
    var R = FF.BottleRecall.Rules;
    var Lib = FF.BottleRecall.Library;
    var root = api.shell.root;
    var player = (api.config.scorers && api.config.scorers[0]) || { id: 'me', name: t('you', 'You') };
    var reduceMotion = api.config.animations === false ||
      (FF.Settings && FF.Settings.get && FF.Settings.get('reduceMotion'));

    var progress = P.load();
    var visit = { stars: 0, completed: 0, points: 0, ended: false, freePlayed: false, timedRuns: 0, ranked: null };
    var live = null;      // the stage or timed run in hand
    var ticker = null;

    if (!R.count()) {
      FF.GameUI.exitCard(api, t('brName', 'Bottle Recall'),
        t('needsData', 'This game needs its stages, which could not be found. Please try again later.'));
      return;
    }

    api.shell.setTitle(t('brName', 'Bottle Recall'));

    function stopLive() {
      if (ticker) { clearInterval(ticker); ticker = null; }
      if (live && live.board) live.board.destroy();
      if (live && live.timer) live.timer.stop();
      api.shell.hideTimer();
      live = null;
    }

    function reload() { progress = P.load(); }

    /* ---------- leaving ---------- */

    function done() {
      if (visit.ended) return;
      visit.ended = true;
      stopLive();
      /* Only a plain 60-second timed run, with no free play alongside it, means
         the same thing for everybody, so only that one is ranked. */
      var ranked = visit.ranked === R.RANKED_DURATION && visit.timedRuns === 1 && !visit.freePlayed;
      if (!ranked) api.config.customRules = true;
      /* The score is always what the visit was worth; customRules is what keeps
         an unranked visit off the boards, so there is no reason to show a zero. */
      var cap = (FF.Leaderboards && FF.Leaderboards.MAX_SCORE) || 1000;
      var points = Math.min(cap, visit.points + Math.min(10, visit.stars));
      api.end({
        results: [{
          id: player.id, name: player.name, avatar: player.avatar, color: player.color,
          photo: player.photo, points: points, correct: visit.completed
        }],
        winnerId: player.id,
        summary: {
          kicker: t('brName', 'Bottle Recall'),
          headline: visit.completed === 1
            ? t('brVisitDoneOne', 'One drawer opened!')
            : visit.completed
              ? t('brVisitDone', '{n} drawers opened!', { n: visit.completed })
              : t('brVisitNone', 'The drawers are still locked.'),
          stats: [
            { icon: 'check', label: t('brOpened', 'Drawers opened'), value: String(visit.completed) },
            { icon: 'star', label: t('brNewStars', 'New stars'), value: String(visit.stars) }
          ]
        }
      });
    }

    /* ---------- landing ---------- */

    function landing() {
      stopLive();
      reload();
      var tot = P.totals(progress);
      var nextId = P.next(progress, allIds());
      var resume = P.loadRun();

      var stage = FF.GameUI.stage({ center: true });
      stage.appendChild(FF.GameUI.kicker(t('brName', 'Bottle Recall')));
      stage.appendChild(FF.GameUI.prompt(t('brTagline', 'Work out the secret order.'), 'md'));
      stage.appendChild(FF.GameUI.note(t('brHowShort',
        'Fill the drawer, tap Check Order, and use the two numbers to work out what goes where.')));

      stage.appendChild(div('br-summary', [
        chip('star', t('brStars', 'Stars'), tot.stars + ' / ' + (R.count() * 3)),
        chip('check', t('brDone', 'Finished'), tot.completed + ' / ' + R.count()),
        chip('flag', t('brFurthest', 'Furthest'), t('brStageN', 'Stage {n}', { n: Math.min(R.count(), tot.highest) }))
      ]));

      var acts = div('br-actions');
      if (resume && R.stage(resume.stage)) {
        acts.appendChild(button(t('brResume', 'Carry on with stage {n}', { n: resume.stage }),
          { icon: 'play', class: 'btn-lg btn-primary', onClick: function () { playStage(resume.stage); } }));
      } else {
        acts.appendChild(button(t('brKeepPlaying', 'Play stage {n}', { n: nextId }),
          { icon: 'play', class: 'btn-lg btn-primary', onClick: function () { playStage(nextId); } }));
      }
      acts.appendChild(button(t('brAllStages', 'All stages'), { icon: 'squares-four', class: 'btn-lg', onClick: picker }));
      stage.appendChild(acts);

      var acts2 = div('br-actions');
      acts2.appendChild(button(t('brTimed', 'Timed challenge'), { icon: 'timer', class: 'btn-lg', onClick: timedSetup }));
      acts2.appendChild(button(t('done', 'Done'), { icon: 'check', class: 'btn-lg', onClick: done }));
      stage.appendChild(acts2);

      mount(root, stage);
    }

    function chip(ic, label, value) {
      return span('meta-chip', [icon(ic), span('', label + ' '), el('b', null, value)]);
    }

    function allIds() {
      var out = [];
      for (var i = 1; i <= R.count(); i++) out.push(i);
      return out;
    }

    /* ---------- stage picker ---------- */

    function picker() {
      stopLive();
      reload();
      var stage = FF.GameUI.stage({ wide: true });
      stage.appendChild(FF.GameUI.kicker(t('brAllStages', 'All stages')));

      var bands = div('br-bands');
      R.bands().forEach(function (b) {
        var grid = div('br-band__grid');
        for (var id = b.from; id <= b.to; id++) grid.appendChild(stageButton(id));
        bands.appendChild(div('panel', [
          el('h3', { class: 'br-band__name' }, bandName(b.band) + ' · ' +
            t('brNBottles', '{n} bottles', { n: b.slots })),
          grid
        ]));
      });
      stage.appendChild(bands);

      stage.appendChild(div('br-actions', [
        button(t('back', 'Back'), { icon: 'home', class: 'btn-lg', onClick: landing }),
        button(t('done', 'Done'), { icon: 'check', class: 'btn-lg', onClick: done })
      ]));
      mount(root, stage);
    }

    function stageButton(id) {
      var state = P.state(progress, id);
      var saved = P.clean(progress).stages[String(id)];
      var node = el('button', {
        type: 'button',
        class: 'br-stage is-' + state,
        disabled: state === 'locked',
        'aria-label': state === 'locked'
          ? t('brStageLocked', 'Stage {n}, locked', { n: id })
          : t('brStageOpen', 'Stage {n}, {s} of 3 stars', { n: id, s: (saved && saved.stars) || 0 })
      }, [span('', String(id)), starRow((saved && saved.stars) || 0)]);
      if (state !== 'locked') node.addEventListener('click', function () { playStage(id); });
      return node;
    }

    /* ---------- playing one stage ---------- */

    function playStage(id) {
      stopLive();
      reload();
      var stage = R.stage(id);
      var bad = stage ? R.validate(stage) : 'no stage';
      if (bad) {
        FF.GameUI.exitCard(api, t('brName', 'Bottle Recall'),
          t('needsData', 'This game needs its stages, which could not be found. Please try again later.'));
        return;
      }
      if (P.state(progress, id) === 'locked') { picker(); return; }

      var saved = P.loadRun();
      var resume = saved && saved.stage === id ? saved : null;
      if (!resume) P.clearRun();

      var state = {
        id: id,
        mistakes: resume ? resume.mistakes : 0,
        history: resume ? resume.history.slice() : [],
        elapsed: resume ? resume.ms : 0,
        startedAt: Date.now(),
        finished: false
      };

      var screen = buildPlay(stage, state, null);
      live = { board: screen.board, stage: stage, state: state };
      if (resume) screen.board.setRow(resume.slots);
      mount(root, screen.node);
      screen.renderHistory();
      startClock(screen, state);
    }

    function startClock(screen, state) {
      if (ticker) clearInterval(ticker);
      ticker = setInterval(function () {
        if (state.finished) { clearInterval(ticker); ticker = null; return; }
        screen.setClock(state.elapsed + (Date.now() - state.startedAt));
      }, 500);
      screen.setClock(state.elapsed);
    }

    /* Builds the play screen. `timed` is null for Free Play, or the run state. */
    function buildPlay(stage, state, timed) {
      var checkBtn = null;          // made below; the board paints itself while it is still null
      var board = FF.BottleRecall.Board.create({
        slots: stage.slots,
        pool: stage.pool,
        reduceMotion: reduceMotion,
        onChange: function (filled) {
          if (checkBtn) checkBtn.disabled = filled !== stage.slots;
          if (!timed) saveRun();
        }
      });

      var clockPill = span('br-hud__pill', [icon('timer'), el('b', null, '0:00')]);
      var missPill = span('br-hud__pill', [icon('x-circle'), span('', t('brMistakes', 'Mistakes') + ' '), el('b', null, '0')]);
      var titlePill = span('br-hud__pill br-hud__pill--gold', [
        el('b', null, timed
          ? t('brBoardN', 'Board {n}', { n: timed.boards + 1 })
          : t('brStageN', 'Stage {n}', { n: stage.id }))
      ]);
      var hud = div('br-hud', timed ? [titlePill, missPill] : [titlePill, missPill, clockPill]);

      checkBtn = button(t('brCheck', 'Check order'), {
        icon: 'check', class: 'btn-lg btn-primary', onClick: onCheck
      });
      checkBtn.disabled = !board.full();
      var clearBtn = button(t('brClear', 'Clear drawer'), {
        icon: 'shuffle', class: 'btn-lg', onClick: function () { board.clear(); }
      });

      var historyList = div('br-history__list');
      var history = div('br-history', [
        div('br-history__title', t('brYourChecks', 'Your checks')),
        div('br-key', [
          span('', [el('i', { class: 'right' }), t('brKeyRight', 'in the right place')]),
          span('', [el('i', { class: 'near' }), t('brKeyNear', 'in the drawer, wrong place')])
        ]),
        historyList
      ]);

      var actions = div('br-actions', [clearBtn, checkBtn]);
      var arena = div('br-arena', [hud, board.node, actions, history]);
      var wrap = FF.GameUI.stage({ wide: stage.slots > 6 });
      wrap.appendChild(arena);
      wrap.appendChild(div('br-actions', [
        button(timed ? t('brGiveUp', 'End run') : t('brLeaveStage', 'Leave stage'),
          { icon: 'home', class: 'btn', onClick: function () { timed ? endTimed(timed) : landing(); } })
      ]));

      function saveRun() {
        if (timed || state.finished) return;
        P.saveRun({
          stage: state.id,
          slots: board.getRow(),
          history: state.history,
          mistakes: state.mistakes,
          ms: state.elapsed + (Date.now() - state.startedAt)
        });
      }

      function renderHistory() {
        FF.ui.clear(historyList);
        state.history.forEach(function (h, i) {
          var row = div('br-attempt__row');
          h.guess.forEach(function (id) {
            row.appendChild(span('br-chip', el('img', { src: Lib.src(id), alt: '' })));
          });
          historyList.appendChild(el('div', {
            class: 'br-attempt',
            'aria-label': t('brAttemptSays', 'Check {n}: {r} in the right place, {k} in the drawer but elsewhere',
              { n: state.history.length - i, r: h.right, k: h.near })
          }, [
            span('br-attempt__no', String(state.history.length - i)),
            row,
            div('br-attempt__counts', [
              span('br-count br-count--right', String(h.right)),
              span('br-count br-count--near', String(h.near))
            ])
          ]));
        });
      }

      function onCheck() {
        if (state.finished || !board.full()) return;
        var guess = board.getRow();
        var res = R.check(stage.answer, guess);
        state.history.unshift({ guess: guess, right: res.right, near: res.near });
        renderHistory();
        if (FF.UI && FF.UI.announce) {
          FF.UI.announce(t('brAttemptSays', 'Check {n}: {r} in the right place, {k} in the drawer but elsewhere',
            { n: state.history.length, r: res.right, k: res.near }));
        }
        if (res.solved) {
          state.finished = true;
          state.solvedAt = Date.now();        // the clock stops here, not when the player moves on
          checkBtn.disabled = true;
          clearBtn.disabled = true;
          /* Saved the moment it is right, not when the player taps through:
             walking away after the reveal must not lose the stage. */
          if (!timed) state.result = recordSolve(stage, state);
          board.reveal(stage.answer, function () {
            if (timed) { boardSolved(timed, stage, state); return; }
            /* Free Play: the two rows stay side by side for as long as the
               player wants to look at them. */
            FF.ui.clear(actions);
            actions.appendChild(FF.GameUI.feedback('good', t('brMatches', 'That is the order. The hidden drawer agrees.')));
            actions.appendChild(button(t('brSeeStars', 'See your stars'), {
              icon: 'star', class: 'btn-lg btn-primary',
              onClick: function () { stageResults(stage, state.result); }
            }));
          });
          return;
        }
        state.mistakes += 1;
        missPill.querySelector('b').textContent = String(state.mistakes);
        board.shake();
        sound('wrong');
        saveRun();
      }

      return {
        node: wrap,
        board: board,
        renderHistory: renderHistory,
        setClock: function (ms) { clockPill.querySelector('b').textContent = clock(ms); }
      };
    }

    /* ---------- a finished stage ---------- */

    /* Works out the stars and writes them down. Returns what the results
       screen shows. */
    function recordSolve(stage, state) {
      if (ticker) { clearInterval(ticker); ticker = null; }
      var ms = state.elapsed + ((state.solvedAt || Date.now()) - state.startedAt);
      var got = R.stars(stage, state.mistakes, ms / 1000);
      var before = P.clean(progress).stages[String(stage.id)] || null;
      progress = P.record(progress, stage.id, { done: true, stars: got, ms: ms, mistakes: state.mistakes },
        'br-' + stage.id + '-' + state.startedAt);
      P.save(progress);
      P.clearRun();
      visit.completed += 1;
      visit.stars += got;
      visit.freePlayed = true;
      return { stars: got, ms: ms, mistakes: state.mistakes, before: before };
    }

    function stageResults(stage, res) {
      stopLive();
      if (res.stars > 0) sound('winner');
      var wrap = FF.GameUI.stage({ center: true });
      wrap.appendChild(FF.GameUI.kicker(t('brStageN', 'Stage {n}', { n: stage.id })));
      wrap.appendChild(FF.GameUI.prompt(
        res.stars === 3 ? t('brPerfect', 'Perfect order!') :
          res.stars ? t('brSolved', 'Drawer open!') : t('brSolvedSlow', 'You got there.'), 'xl'));
      wrap.appendChild(div('br-stars--big', starRow(res.stars, 'br-stage__stars')));

      wrap.appendChild(div('br-summary', [
        chip('x-circle', t('brMistakes', 'Mistakes'), String(res.mistakes)),
        chip('timer', t('brTime', 'Time'), clock(res.ms)),
        chip('star', t('brBest', 'Best'), res.before && res.before.done
          ? t('brStarsOf', '{n} of 3 stars', { n: Math.max(res.before.stars, res.stars) })
          : t('brFirstTime', 'First time'))
      ]));

      var up = R.nextStarUp(stage, res.stars);
      if (up) {
        wrap.appendChild(FF.GameUI.note(t('brNextStar',
          'For one more star: {m} mistakes or fewer, inside {s}.',
          { m: up.mistakes, s: clock(up.seconds * 1000) })));
      }

      var acts = div('br-actions');
      if (stage.id < R.count()) {
        acts.appendChild(button(t('brNextStage', 'Next stage'), {
          icon: 'play', class: 'btn-lg btn-primary', onClick: function () { playStage(stage.id + 1); }
        }));
      }
      acts.appendChild(button(t('brAgain', 'Play again'), {
        icon: 'shuffle', class: 'btn-lg', onClick: function () { playStage(stage.id); }
      }));
      acts.appendChild(button(t('brAllStages', 'All stages'), { icon: 'squares-four', class: 'btn-lg', onClick: picker }));
      wrap.appendChild(acts);
      mount(root, wrap);
    }

    /* ---------- timed challenge ---------- */

    function timedSetup() {
      stopLive();
      reload();
      var saved = P.clean(progress).timed;
      var wrap = FF.GameUI.stage({ center: true });
      wrap.appendChild(FF.GameUI.kicker(t('brTimed', 'Timed challenge')));
      wrap.appendChild(FF.GameUI.prompt(t('brTimedWhat', 'Open as many drawers as you can.'), 'md'));
      wrap.appendChild(FF.GameUI.note(t('brTimedNote',
        'Boards start small and grow. Only the 60 second run goes on the leaderboard.')));

      var acts = div('br-actions');
      R.DURATIONS.forEach(function (d) {
        var best = saved[String(d)] && saved[String(d)].best;
        acts.appendChild(button(
          t('brSeconds', '{n} seconds', { n: d }) + (best ? ' · ' + t('brBestN', 'best {n}', { n: best }) : ''),
          {
            icon: 'timer',
            class: 'btn-lg' + (d === R.RANKED_DURATION ? ' btn-primary' : ''),
            onClick: function () { timedRun(d); }
          }));
      });
      wrap.appendChild(acts);
      wrap.appendChild(div('br-actions', [
        button(t('back', 'Back'), { icon: 'home', class: 'btn-lg', onClick: landing })
      ]));
      mount(root, wrap);
    }

    function timedRun(duration) {
      stopLive();
      var random = api.random || FF.Random;
      var run = { duration: duration, boards: 0, points: 0, mistakes: 0, over: false, random: random };
      live = { timedRun: run };
      visit.timedRuns += 1;
      visit.ranked = duration;
      nextBoard(run);
      api.shell.setTimer(duration, function () { endTimed(run); });
    }

    function nextBoard(run) {
      if (run.over) return;
      var deal = R.dealBoard(run.random, run.boards);
      var stage = {
        id: run.boards + 1,
        slots: deal.slots,
        pool: deal.pool,
        answer: deal.answer,
        stars: deal.stars,
        expectedSeconds: deal.expectedSeconds
      };
      var state = { id: stage.id, mistakes: 0, history: [], elapsed: 0, startedAt: Date.now(), finished: false };
      if (live && live.board) live.board.destroy();
      var screen = buildPlay(stage, state, run);
      live = { board: screen.board, timedRun: run, state: state };
      mount(root, screen.node);
      screen.renderHistory();
    }

    function boardSolved(run, stage, state) {
      if (run.over) return;
      var seconds = ((state.solvedAt || Date.now()) - state.startedAt) / 1000;
      var pts = R.timedPoints(stage.slots, state.mistakes, seconds);
      run.points += pts;
      run.mistakes += state.mistakes;
      run.boards += 1;
      sound('correct');
      api.shell.toast(t('brBoardPoints', 'Drawer open, +{n}', { n: pts }), 'good');
      nextBoard(run);
    }

    function endTimed(run) {
      if (run.over) return;
      run.over = true;
      api.shell.hideTimer();
      if (live && live.board) { live.board.lock(); live.board.destroy(); }
      reload();
      var before = P.clean(progress).timed[String(run.duration)];
      var bestBefore = (before && before.best) || 0;
      progress = P.recordTimed(progress, run.duration,
        { points: run.points, boards: run.boards, mistakes: run.mistakes },
        'brt-' + run.duration + '-' + Date.now());
      P.save(progress);
      visit.points += run.points;
      visit.completed += run.boards;
      timedResults(run, bestBefore);
    }

    function timedResults(run, bestBefore) {
      stopLive();
      var record = run.points > bestBefore;
      var wrap = FF.GameUI.stage({ center: true });
      wrap.appendChild(FF.GameUI.kicker(t('brTimed', 'Timed challenge')));
      wrap.appendChild(FF.GameUI.prompt(
        record ? t('brNewBest', 'New best score!') : t('brTimeUp', 'Time!'), 'xl'));
      wrap.appendChild(div('br-summary', [
        chip('star', t('brScore', 'Score'), String(run.points)),
        chip('check', t('brDrawers', 'Drawers'), String(run.boards)),
        chip('x-circle', t('brMistakes', 'Mistakes'), String(run.mistakes)),
        chip('timer', t('brBest', 'Best'), String(Math.max(bestBefore, run.points)))
      ]));
      if (run.duration !== R.RANKED_DURATION) {
        wrap.appendChild(FF.GameUI.note(t('brNotRanked',
          'Only the 60 second run counts towards the leaderboard.')));
      }
      wrap.appendChild(div('br-actions', [
        button(t('brAgain', 'Play again'), {
          icon: 'shuffle', class: 'btn-lg btn-primary', onClick: function () { timedRun(run.duration); }
        }),
        button(t('brTimed', 'Timed challenge'), { icon: 'timer', class: 'btn-lg', onClick: timedSetup }),
        button(t('done', 'Done'), { icon: 'check', class: 'btn-lg', onClick: done })
      ]));
      mount(root, wrap);
    }

    /* ---------- in we go ---------- */

    if (api.config.daily) timedRun(R.RANKED_DURATION);
    else landing();
  }

  FF.BottleRecall.Screens = { run: run, bandName: bandName };
})();
