/* ============================================================
   PLAYMONA — registry.js
   Game registry, universal settings, game shell (intro / how to
   play / settings / pause / results), and Game Night tournament.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  /* ================= Universal settings ================= */
  FF.Settings = {
    defaults: {
      difficulty: 'normal',
      length: 'normal',
      timer: FF.util.DEFAULT_TIMER,
      sound: true,
      music: true,
      volume: 0.7,
      musicVolume: 1,
      animations: true,
      reduceMotion: false,
      randomOrder: true,
      randomQuestions: true,
      displaySeconds: 60,
      gameClock: 0,          // seconds; 0 = play the usual number of rounds
      autoAdvanceMs: 2000
    },
    get: function (key) { return FF.Storage.get(key, this.defaults[key]); },
    set: function (key, val) { FF.Storage.set(key, val); },
    getAll: function () {
      const out = {};
      for (const k in this.defaults) out[k] = this.get(k);
      return out;
    },
    reset: function () {
      for (const k in this.defaults) FF.Storage.remove(k);
    }
  };

  /* ================= Game registry ================= */
  FF.Games = {
    _registry: {},
    _order: [],
    // Old game ids folded into another game (guessFood -> Guess It! on Food),
    // so saved favourites, old links and old challenges still open something.
    _moved: {},

    register: function (def) {
      if (!def || !def.id) return;
      if (!def.howToPlay) def.howToPlay = [];
      if (!def.modes) def.modes = ['turn'];
      if (!def.tags) def.tags = [];
      if (!def.defaultMode) def.defaultMode = def.modes[0];
      this._registry[def.id] = def;
      if (this._order.indexOf(def.id) === -1) this._order.push(def.id);
    },

    get: function (id) {
      var reg = FF.Games._registry;
      if (Object.prototype.hasOwnProperty.call(reg, id)) return reg[id];
      var moved = FF.Games.movedTo(id);
      return moved && Object.prototype.hasOwnProperty.call(reg, moved.id) ? reg[moved.id] : null;
    },

    /* oldId now lives inside newId; opts are the challenge options that replay it (e.g. its topic). */
    alias: function (oldId, newId, opts) { this._moved[oldId] = { id: newId, opts: opts || null }; },
    movedTo: function (id) {
      if (Object.prototype.hasOwnProperty.call(FF.Games._registry, id)) return null;
      return Object.prototype.hasOwnProperty.call(FF.Games._moved, id) ? FF.Games._moved[id] : null;
    },
    // Games switched off in the admin portal are left out of every list.
    all: function () {
      var list = this._order.map(function (id) { return FF.Games._registry[id]; });
      if (!FF.GameConfig) return list;
      return list.filter(function (g) { return FF.GameConfig.enabled(g.id); });
    },

    byCategory: function (cat) {
      return this.all().filter(function (g) { return g.category === cat; });
    },

    minPlayers: function (def) {
      return (def && def.players && def.players[0] != null) ? def.players[0] : 1;
    },
    maxPlayers: function (def) {
      return (def && def.players && def.players[1] != null) ? def.players[1] : 8;
    },
    allowsSolo: function (def) {
      if (!def) return true;
      if (this.minPlayers(def) <= 1) return true;
      return !!(def.modes && def.modes.indexOf('solo') !== -1);
    },

    categories: function () {
      const seen = [];
      this.all().forEach(function (g) {
        if (seen.indexOf(g.category) === -1) seen.push(g.category);
      });
      return seen;
    }
  };

  // Convenience alias used by game modules.
  FF.registerGame = function (def) { FF.Games.register(def); };

  /* ================= Settings UI helpers ================= */
  FF.SettingsUI = {
    // Duration picker: preset buttons + custom minutes/seconds inputs.
    // onChange(seconds) is invoked on every change the player makes, never while the picker is being
    // built: a setup screen's onChange often refreshes controls that are made after the picker, and
    // calling it during the build crashed Bible Quiz. Pass { allowOff: true }
    // to include an Off (0) preset for per-game timers.
    duration: function (currentSeconds, onChange, opts) {
      opts = opts || {};
      const allowOff = !!opts.allowOff;
      const given = currentSeconds;   // as passed, so a missing or out-of-range value still reaches the owner
      if (currentSeconds == null || isNaN(currentSeconds)) currentSeconds = allowOff ? 0 : 60;
      const wrap = FF.ui.div('duration-picker');
      const presets = opts.presets || (allowOff
        ? [
            { label: 'Off', value: 0 },
            { label: '10s', value: 10 },
            { label: '15s', value: 15 },
            { label: '30s', value: 30 },
            { label: '1m', value: 60 },
            { label: '2m', value: 120 },
            { label: '3m', value: 180 },
            { label: '5m', value: 300 }
          ]
        : [
            { label: '30s', value: 30 },
            { label: '1m', value: 60 },
            { label: '2m', value: 120 },
            { label: '3m', value: 180 },
            { label: '5m', value: 300 },
            { label: '10m', value: 600 }
          ]);
      const segWrap = FF.ui.div('seg');
      if (opts.label) segWrap.setAttribute('aria-label', opts.label);
      let minInput, secInput, custom;

      function apply(total, quiet) {
        total = Math.round(total || 0);
        if (allowOff && total <= 0) total = 0;
        else total = Math.max(1, Math.min(3600, total));
        currentSeconds = total;
        if (onChange && !quiet) onChange(total);
        FF.ui.$$('.seg__btn', segWrap).forEach(function (b) {
          b.classList.toggle('active', parseInt(b.dataset.secs, 10) === total);
        });
        if (custom) custom.classList.toggle('is-off', allowOff && total === 0 && !opts.alwaysCustom);
        if (minInput) minInput.value = Math.floor(total / 60);
        if (secInput) secInput.value = total % 60;
      }

      presets.forEach(function (p) {
        segWrap.appendChild(FF.ui.button(p.label, {
          class: 'seg__btn',
          dataset: { secs: p.value },
          onClick: function () { apply(p.value); }
        }));
      });
      wrap.appendChild(segWrap);

      custom = FF.ui.div('duration-picker__custom');
      custom.appendChild(FF.ui.span('duration-picker__label', FF.t('customColon', 'Custom:')));
      minInput = FF.ui.el('input', {
        type: 'number', class: 'num-input', min: 0, max: 60,
        value: Math.floor(currentSeconds / 60), 'aria-label': 'Minutes',
        oninput: function () {
          const m = parseInt(minInput.value, 10) || 0;
          const s = parseInt(secInput.value, 10) || 0;
          apply(m * 60 + s);
        }
      });
      secInput = FF.ui.el('input', {
        type: 'number', class: 'num-input', min: 0, max: 59,
        value: currentSeconds % 60, 'aria-label': 'Seconds',
        oninput: function () {
          const m = parseInt(minInput.value, 10) || 0;
          const s = parseInt(secInput.value, 10) || 0;
          apply(m * 60 + s);
        }
      });
      custom.appendChild(minInput);
      custom.appendChild(FF.ui.span('', 'min'));
      custom.appendChild(secInput);
      custom.appendChild(FF.ui.span('', 'sec'));
      wrap.appendChild(custom);

      apply(currentSeconds, true);
      // A stored value outside the range was pulled into it: tell the owner once the build is done.
      if (onChange && currentSeconds !== given) setTimeout(function () { onChange(currentSeconds); }, 0);
      return wrap;
    },

    /* A number with quick choices and a Custom box, in the duration picker's
       style. opts: { presets: [{ label, value }], min, max, unit, label }.
       A preset value of 0 means "the game's usual number". */
    count: function (current, onChange, opts) {
      opts = opts || {};
      const min = opts.min || 1;
      const max = opts.max || 100;
      const given = current;
      current = Number(current) || 0;
      const wrap = FF.ui.div('duration-picker');
      const segWrap = FF.ui.div('seg');
      if (opts.label) segWrap.setAttribute('aria-label', opts.label);
      let input = null;

      function apply(v, fromInput, quiet) {
        v = Math.round(Number(v) || 0);
        if (v !== 0) v = Math.max(min, Math.min(max, v));
        current = v;
        if (onChange && !quiet) onChange(v);
        FF.ui.$$('.seg__btn', segWrap).forEach(function (b) {
          b.classList.toggle('active', parseInt(b.dataset.value, 10) === v);
        });
        if (input && !fromInput) input.value = v > 0 ? v : '';
      }

      (opts.presets || []).forEach(function (p) {
        segWrap.appendChild(FF.ui.button(p.label, {
          class: 'seg__btn',
          dataset: { value: p.value },
          onClick: function () { apply(p.value); }
        }));
      });
      wrap.appendChild(segWrap);

      const custom = FF.ui.div('duration-picker__custom');
      custom.appendChild(FF.ui.span('duration-picker__label', FF.t('customColon', 'Custom:')));
      input = FF.ui.el('input', {
        type: 'number', class: 'num-input', min: min, max: max, inputmode: 'numeric',
        value: current > 0 ? current : '', placeholder: String(opts.placeholder || ''),
        'aria-label': opts.label ? opts.label + ', ' + FF.t('custom', 'custom') : FF.t('custom', 'Custom'),
        oninput: function () { if (input.value !== '') apply(input.value, true); }
      });
      custom.appendChild(input);
      if (opts.unit) custom.appendChild(FF.ui.span('', opts.unit));
      wrap.appendChild(custom);

      // Quiet on build, like duration(): onChange is for the player's changes.
      apply(current, false, true);
      if (onChange && current !== given) setTimeout(function () { onChange(current); }, 0);
      return wrap;
    }
  };

  /* ================= Game shell ================= */
  function buildShell(def, config, api) {
    const screen = FF.ui.$('#game-screen');
    FF.ui.clear(screen);
    screen.className = 'game-screen';

    const shell = FF.ui.el('div', { class: 'game-shell' });

    const bar = FF.ui.el('header', { class: 'game-shell__bar' });
    const exitBtn = FF.UI.iconButton('close', FF.t('exitGame', 'Exit game'), function () { FF.GameFlow.confirmExit(); }, 'shell-btn exit');
    const title = FF.ui.div('game-shell__title');
    title.appendChild(FF.Icons.icon(FF.Icons.game[def.id] || (FF.Categories[def.category] || {}).iconKey, def.icon));
    const titleText = FF.ui.el('h1', { class: 'game-shell__title-text', style: { font: 'inherit' } }, def.name);
    title.appendChild(titleText);
    if (config.round) title.appendChild(FF.ui.span('game-shell__round', FF.t('roundOf', 'Round {n} of {total}', { n: config.round.index, total: config.round.total })));
    const timerEl = FF.ui.el('div', { class: 'game-shell__timer hidden', role: 'timer', 'aria-label': FF.t('timeLeft', 'Time left') }, '');
    const pauseBtn = FF.UI.iconButton('pause', FF.t('pause', 'Pause'), function () { FF.GameFlow.pause(); }, 'shell-btn');

    bar.appendChild(exitBtn);
    bar.appendChild(title);
    bar.appendChild(timerEl);

    if (FF.Voice && (FF.Voice.isActive() || (config.room && FF.Voice.isSupported()))) {
      const voiceBtn = FF.ui.el('button', { type: 'button', class: 'shell-btn voice-btn' });
      const syncVoiceBtn = function () {
        FF.ui.clear(voiceBtn);
        const active = FF.Voice.isActive();
        const muted = active && FF.Voice.isMuted();
        voiceBtn.appendChild(FF.Icons.icon(muted ? 'mic-off' : 'mic'));
        voiceBtn.classList.toggle('voice-active', active && !muted);
        voiceBtn.classList.toggle('muted', muted);
        voiceBtn.setAttribute('aria-pressed', active && !muted ? 'true' : 'false');
        const label = !active ? FF.t('joinVoice', 'Join voice chat') : (muted ? FF.t('micUnmute', 'Unmute microphone') : FF.t('micMute', 'Mute microphone'));
        voiceBtn.setAttribute('aria-label', label);
        voiceBtn.title = label;
      };
      const joinVoice = function () {
        FF.Voice.join().then(syncVoiceBtn).catch(function (e) {
          FF.MicHelp.handle(e, joinVoice);
        });
      };
      voiceBtn.addEventListener('click', function () {
        if (!FF.Voice.isActive()) {
          joinVoice();
        } else {
          FF.Voice.toggleMute();
          syncVoiceBtn();
        }
      });
      syncVoiceBtn();
      // One listener per game bar, removed when the game closes (they used to pile up).
      const offVoice = FF.Voice.on('change', function () {
        if (voiceBtn.isConnected) { voiceBtn.dataset.mounted = '1'; syncVoiceBtn(); }
        else if (voiceBtn.dataset.mounted) offVoice();
      });
      bar.appendChild(voiceBtn);
    }
    bar.appendChild(pauseBtn);

    const scoreBar = FF.ui.el('div', { class: 'game-shell__scores', role: 'list', 'aria-label': FF.t('scores', 'Scores') });
    if (config.variation === 'display') scoreBar.classList.add('hidden');
    const content = FF.ui.el('main', { class: 'game-shell__content', id: 'game-content' });

    shell.appendChild(bar);
    shell.appendChild(scoreBar);
    shell.appendChild(content);
    screen.appendChild(shell);

    let extraTick = null;
    const shellTimer = FF.Timer.create({
      onTick: function (remaining) {
        timerEl.textContent = FF.util.formatTime(remaining);
        if (remaining <= 5 && remaining > 0) timerEl.classList.add('warning');
        else timerEl.classList.remove('warning');
        if (remaining === 10 || remaining === 5) FF.UI.announce(FF.t('secondsLeft', '{n} seconds left', { n: remaining }));
        if (extraTick) extraTick(remaining);
      },
      onFinish: function () {
        timerEl.textContent = FF.t('timeUpShort', 'Time!');
        timerEl.classList.remove('warning');
        FF.UI.announce(FF.t('timeUpLong', 'Time is up'));
        FF.Audio.play('roundEnd');
        if (shellTimer.onFinish) shellTimer.onFinish();
      }
    });

    // Kept for older games that reach for api.shell.host; no longer shown.
    const host = FF.ui.el('div', { class: 'host-panel hidden' });

    let lastActive = null;
    const shellObj = {
      def: def,
      config: config,
      root: content,
      el: shell,
      timerEl: timerEl,
      scoreBar: scoreBar,
      timer: shellTimer,
      host: host,

      setTitle: function (text) { titleText.textContent = text; },

      setOnTick: function (fn) { extraTick = fn; },
      displayMode: config.variation === 'display',

      setTimer: function (seconds, onFinish) {
        if (!seconds || seconds <= 0) { this.hideTimer(); return; }
        timerEl.classList.remove('hidden');
        shellTimer.onFinish = onFinish || null;
        shellTimer.start(seconds);
      },
      hideTimer: function () { timerEl.classList.add('hidden'); shellTimer.stop(); },
      pauseTimer: function () { shellTimer.pause(); },
      resumeTimer: function () { shellTimer.resume(); },
      getTimer: function () { return shellTimer; },

      updateScores: function (activeId) {
        FF.ui.clear(scoreBar);
        if (this.displayMode) return;
        const scorers = FF.Scoring._entities;
        const lb = FF.Scoring.leaderboard();
        const many = scorers.length > 1;
        scorers.forEach(function (e) {
          const r = FF.Scoring.record(e.id);
          const pts = r ? r.points : 0;
          const isActive = many && activeId === e.id;
          const isSpk = FF.Voice && FF.Voice.isSpeaking(e.id);
          const chip = FF.ui.el('div', {
            class: 'score-chip' + (isActive ? ' active' : '') + (lb[0] && lb[0].id === e.id && pts > 0 ? ' leader' : '') + (isSpk ? ' speaking' : ''),
            role: 'listitem',
            dataset: { uid: e.id },
            style: { '--chip-color': e.color || '#8b5cf6' },
            'aria-label': e.name + ', ' + FF.t('pointsN', '{n} points', { n: FF.util.formatNumber(pts) }) + (isActive ? ', ' + FF.t('theirTurn', 'their turn') : '')
          });
          chip.appendChild(FF.Players.avatarEl(e, 'score-chip__avatar'));
          chip.appendChild(FF.ui.el('span', { class: 'score-chip__name' }, e.name));
          chip.appendChild(FF.ui.el('span', { class: 'score-chip__points' }, FF.util.formatNumber(pts)));
          if (isActive) chip.appendChild(FF.ui.el('span', { class: 'score-chip__turn', 'aria-hidden': 'true' }, FF.t('turn', 'Turn')));
          scoreBar.appendChild(chip);
          if (isActive && chip.scrollIntoView) {
            try { chip.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (err) {}
          }
        });
        if (many && activeId && activeId !== lastActive) {
          const who = scorers.filter(function (s) { return s.id === activeId; })[0];
          if (who) FF.UI.announce(FF.t('turnOf', '{name}’s turn', { name: who.name }));
        }
        if (activeId) lastActive = activeId;
      },

      highlight: function (activeId) { this.updateScores(activeId); },

      toast: function (msg, cls) {
        let type = 'info';
        if (cls === 'error' || cls === 'bad' || cls === 'wrong') type = 'error';
        else if (cls === 'good' || cls === 'success' || cls === 'correct') type = 'success';
        FF.UI.toast(msg, { type: type, duration: 1600 });
      }
    };
    return shellObj;
  }

  // Big round icon at the top of result screens. tone: gold | blue | purple | orange
  function resultBadge(iconKey, tone, cls) {
    const b = FF.ui.el('div', { class: (cls || 'results__crown') + ' result-badge result-badge--' + (tone || 'gold'), 'aria-hidden': 'true' });
    b.appendChild(FF.Icons.icon(iconKey));
    return b;
  }
  /* ================= Game flow ================= */
  FF.GameFlow = {
    current: null,

    buildConfig: function (def, overrides) {
      overrides = overrides || {};
      // standard: started from the challenge picker, so the run can become a challenge.
      // celebration: a library game at a celebration, the same seeded run on every group's phone.
      if (overrides.daily || overrides.challenge || overrides.standard || overrides.celebration) {
        const std = FF.Leaderboards ? FF.Leaderboards.standard() : { difficulty: 'normal', length: 'normal', timer: FF.Settings.defaults.timer };
        const meP = FF.Players.me() || FF.Players.get()[0];
        overrides = Object.assign({}, overrides, { mode: 'solo', difficulty: std.difficulty, length: std.length, timer: std.timer, clock: 0, variation: 'standard', soloPlayer: meP });
      }
      // A game with its own setup screen (def.setup) asks for its own level, time and length,
      // so the game page's hidden choices must not change how it plays or whether it is ranked.
      // Rooms keep what the host chose in the lobby.
      if (def.setup && !overrides.room) {
        const d = FF.Settings.defaults;
        const stdS = FF.Leaderboards ? FF.Leaderboards.standard() : { difficulty: d.difficulty, length: d.length, timer: d.timer, clock: 0 };
        overrides = Object.assign({}, overrides, { difficulty: stdS.difficulty, length: stdS.length, timer: stdS.timer, clock: 0 });
      }
      const players = overrides.soloPlayer ? [overrides.soloPlayer] : FF.Players.get();
      const teamsEnabled = FF.Teams.enabled();
      const teams = FF.Teams.get();

      let mode = overrides.mode || def.defaultMode || 'turn';
      if (!overrides.mode) {
        if (teamsEnabled && !overrides.forceSolo && def.modes.indexOf('team') !== -1 && players.length >= 2) mode = 'team';
        else if (players.length <= 1 && def.modes.indexOf('solo') !== -1) mode = 'solo';
      } else if (players.length <= 1 && def.modes.indexOf('solo') !== -1) {
        mode = 'solo';
      }

      const scorers = overrides.soloPlayer ? [overrides.soloPlayer] : (mode === 'team') ? FF.Teams.entities() : FF.Players.entities();

      // In a room the scoreboard is the connected devices, not the
      // players configured locally on this one.
      const inRoom = !!(overrides.room && FF.Room && FF.Room.current());
      const roomScorers = inRoom ? FF.Room.scorers() : null;

      const config = {
        def: def,
        players: players,
        teams: teamsEnabled ? teams.teams : null,
        scorers: (roomScorers && roomScorers.length) ? roomScorers : scorers,
        mode: mode,
        difficulty: overrides.difficulty || FF.Settings.get('difficulty'),
        length: overrides.length || FF.Settings.get('length'),
        timer: overrides.timer != null ? overrides.timer : FF.Settings.get('timer'),
        clock: overrides.clock || 0,   // game clock in seconds (FF.GameLength)
        sound: FF.Settings.get('sound'),
        music: FF.Settings.get('music'),
        animations: FF.Settings.get('animations') && !FF.Settings.get('reduceMotion'),
        randomOrder: FF.Settings.get('randomOrder'),
        randomQuestions: FF.Settings.get('randomQuestions'),
        variation: overrides.variation || 'standard',   // 'standard' | 'display'
        displaySeconds: overrides.displaySeconds != null ? overrides.displaySeconds : (FF.Settings.get('displaySeconds') || 60),
        round: overrides.round || null,
        tournament: !!overrides.tournament,
        daily: overrides.daily || null,       // the daily challenge's date (FF.Daily)
        dailyPast: !!(overrides.daily && overrides.dailyPast),   // a past day played again: never on a board
        // A friend's challenge being played: { id, seed }. A celebration's run shows up here too
        // (marked celebration: true), so games skip their setup screens and play the standard deal.
        challenge: overrides.challenge || (overrides.celebration
          ? { id: 'cel-' + overrides.celebration.runId, seed: overrides.celebration.seed, opts: null, celebration: true } : null),
        celebration: overrides.celebration || null, // a celebration's run: { cid, runId, game, seed, uid, back } (FF.CelebrateLibraryRun)
        challengeSeed: null,                  // set in start() when this run can become a challenge
        standard: !!overrides.standard,       // started from the challenge picker
        replay: !!overrides.replay,           // Play again: a game with its own setup replays the saved one
        onEnd: overrides.onEnd || null,
        room: inRoom,
        roomStartAt: inRoom ? (overrides.roomStartAt || null) : null
      };
      // A shared deal gives every phone the same content from the seed alone
      // (games skip this phone's history and saved choices when it is set). Rooms
      // already share their deal through FF.Race / FF.Parallel.
      config.sharedDeal = !!(config.daily || config.challenge || config.celebration);
      if (config.sharedDeal) config.randomOrder = false;
      return config;
    },

    /* An old game id opens the game it moved into; an old challenge for it replays its topic. */
    _resolveLaunch: function (id, overrides) {
      var moved = FF.Games.movedTo(id);
      if (!moved) return { id: id, overrides: overrides };
      var o = overrides ? Object.assign({}, overrides) : overrides;
      if (o && o.challenge && !o.challenge.opts && moved.opts) o.challenge = Object.assign({}, o.challenge, { opts: moved.opts });
      return { id: moved.id, overrides: o };
    },

    /* True when the game's data is on the page. Otherwise fetches it, opens the game
       when it arrives (only the newest launch, if a player tapped again), and says false. */
    _lazyReady: function (id, overrides) {
      // Any launch replaces one still waiting for its data.
      const ticket = this._lazyTicket = (this._lazyTicket || 0) + 1;
      if (!FF.Lazy || FF.Lazy.ready(id)) return true;
      const flow = this;
      const view = FF.Nav ? FF.Nav.current : null;   // a player who moves on meanwhile keeps their page
      const slow = setTimeout(function () {
        if (flow._lazyTicket === ticket && FF.UI && FF.UI.toast) FF.UI.toast(FF.t('lazyLoading', 'Getting the game ready…'), { duration: 1800 });
      }, 400);
      FF.Lazy.forGame(id).then(function (ok) {
        clearTimeout(slow);
        if (flow._lazyTicket !== ticket || (FF.Nav && FF.Nav.current !== view)) return;
        if (ok) { flow.launch(id, overrides); return; }
        if (FF.UI && FF.UI.toast) FF.UI.toast(FF.t('lazyFailed', 'This game did not load. Check your connection and try again.'), { type: 'error' });
      });
      return false;
    },

    launch: function (id, overrides) {
      if (FF.Advance) FF.Advance.cancelAll();
      const to = FF.GameFlow._resolveLaunch(id, overrides);
      id = to.id;
      overrides = to.overrides;
      const def = FF.Games.get(id);
      if (!def) { FF.Nav.go('home'); return; }
      // Room games follow the host; everything else checks the switches, guest access and the paywall.
      // The daily challenge's game is free to play that day, whatever its tier, and a
      // friend's challenge unlocks its game for that one run.
      if (FF.Access && this._checksAccess(overrides) && !FF.Access.canPlay(id)) {
        FF.Access.explain(id);
        return;
      }
      // A game's big data file (js/lazy.js) is fetched the first time it opens.
      if (!this._lazyReady(id, overrides)) return;
      // Word games share the big word bank: start fetching it while the intro shows.
      if (def.category === 'words' && FF.Words) FF.Words.load();
      const config = this.buildConfig(def, overrides);
      this.current = { def: def, config: config };

      const screen = FF.ui.$('#game-screen');
      screen.classList.remove('hidden');
      document.body.classList.add('game-active');

      FF.Audio.unlock();
      FF.Scoring.init(config.scorers, config.mode);

      if (overrides && overrides.skipIntro) {
        this.start(def, config);
      } else {
        this.showIntro(def, config);
      }
    },

    // One screen to understand a game, check who is playing, adjust
    // options and start. Replaces the old Intro → Settings modal pair.
    // opts.open: 'howto' | 'players' | 'options'
    showDetails: function (def, config, opts) {
      opts = opts || {};
      const screen = FF.ui.$('#game-screen');
      const flow = this;
      const t = FF.t;
      const cat = FF.Categories.meta ? FF.Categories.meta(def.category) : { name: def.category, iconKey: 'game-controller', color: '#8b5cf6' };

      config.variation = config.variation || 'standard';
      if (config.displaySeconds == null) config.displaySeconds = FF.Settings.get('displaySeconds') || 60;
      if (config.timer == null) config.timer = FF.Settings.get('timer');
      // Only the setup screen applies the saved game clock, so the daily
      // challenge and other one-tap launches keep their usual length.
      if (!config.clock) config.clock = FF.Settings.get('gameClock') || 0;

      const minP = FF.Games.minPlayers(def);
      const maxP = FF.Games.maxPlayers(def);
      const soloOk = FF.Games.allowsSolo(def);
      const teamOk = def.modes && def.modes.indexOf('team') !== -1;
      if (FF.Players.get().length < minP) FF.Players.ensureCount(minP);

      const played = FF.Recents.get().some(function (r) { return r.id === def.id; });
      const ui = {
        howOpen: opts.open === 'howto' || (!played && opts.open == null),
        editing: opts.open === 'players' || FF.Players.get().length < minP,
        optionsOpen: opts.open === 'options'
      };

      function syncModeFromRoster() {
        const n = FF.Players.get().length;
        if (n <= 1) {
          config.mode = def.modes.indexOf('solo') !== -1 ? 'solo' : (def.defaultMode || 'turn');
        } else if (config.mode === 'team' && teamOk) {
          config.mode = 'team';
        } else if (def.defaultMode && def.defaultMode !== 'solo') {
          config.mode = def.defaultMode === 'team' && !teamOk ? 'turn' : def.defaultMode;
          if (config.mode === 'team' && n < 2) config.mode = def.modes.indexOf('turn') !== -1 ? 'turn' : 'everyone';
        } else {
          config.mode = def.modes.indexOf('turn') !== -1 ? 'turn' : (def.modes.indexOf('everyone') !== -1 ? 'everyone' : def.modes[0]);
        }
      }

      function chip(iconKey, text, cls) {
        const c = FF.ui.span('meta-chip' + (cls ? ' ' + cls : ''));
        c.appendChild(FF.Icons.icon(iconKey));
        c.appendChild(document.createTextNode(text));
        return c;
      }

      function teamRow(tm) {
        const rowEl = FF.ui.el('li', { class: 'setup-player', style: { '--p-color': tm.color } });
        const avaBtn = FF.ui.el('button', {
          type: 'button', class: 'setup-player__photo',
          'aria-label': t('changePictureFor', 'Change picture for {name}', { name: tm.name }),
          onclick: function () { FF.Players.pickLook(tm.id, { kind: 'team', onDone: render }); }
        });
        avaBtn.appendChild(FF.Players.avatarEl({ name: tm.name, avatar: tm.avatar, photo: tm.photo, isTeam: !tm.avatar, color: tm.color }, 'setup-player__face'));
        rowEl.appendChild(avaBtn);
        const name = FF.ui.el('input', { type: 'text', class: 'setup-name', value: tm.name, maxlength: 24, 'aria-label': t('teamName', 'Team name'), autocomplete: 'off' });
        name.addEventListener('input', function () {
          const next = name.value.trim();
          if (next) FF.Teams.rename(tm.id, next);
        });
        rowEl.appendChild(name);
        return rowEl;
      }

      let summaryText = null;
      function rosterSummary() {
        const players = FF.Players.get();
        if (config.variation === 'display') return t('tvSummary', 'Everyone watches the TV together. Keep score out loud.');
        if (players.length <= 1) return t('soloSummary', '{name} is playing solo.', { name: players[0] ? players[0].name : t('playerLabel', 'Player') });
        if (config.mode === 'team') return t('teamSummary', '{n} players in {t} teams.', { n: players.length, t: FF.Teams.get().teams.length });
        return t('turnSummary', '{n} players, taking turns.', { n: players.length });
      }
      function renderSummary() { if (summaryText) summaryText.textContent = rosterSummary(); }

      function disclosure(iconKey, title, hint, open, onToggle, bodyNode) {
        const d = FF.ui.el('details', { class: 'disclosure details__section' });
        if (open) d.open = true;
        const s = FF.ui.el('summary', {});
        s.appendChild(FF.Icons.icon(iconKey));
        s.appendChild(FF.ui.span('', title));
        if (hint) s.appendChild(FF.ui.span('disclosure__hint', hint));
        const chev = FF.Icons.icon('chevron-down');
        chev.classList.add('disclosure__chev');
        s.appendChild(chev);
        d.appendChild(s);
        const b = FF.ui.div('disclosure__body');
        b.appendChild(bodyNode);
        d.appendChild(b);
        d.addEventListener('toggle', function () { onToggle(d.open); });
        return d;
      }

      function startGame() {
        FF.Audio.setEffects(config.sound);
        FF.Settings.set('timer', config.timer);
        const fresh = flow.buildConfig(def, {
          mode: config.mode,
          difficulty: config.difficulty,
          length: config.length,
          timer: config.timer,
          clock: config.clock,
          variation: config.variation,
          displaySeconds: config.displaySeconds,
          tournament: config.tournament,
          round: config.round,
          onEnd: config.onEnd,
          room: config.room
        });
        flow.current.config = fresh;
        FF.Audio.play('roundStart');
        flow.start(def, fresh);
      }

      function render() {
        const keepScroll = screen.scrollTop;
        FF.ui.clear(screen);
        screen.className = 'game-screen';
        const players = FF.Players.get();
        const teams = FF.Teams.get();

        const page = FF.ui.div('details');

        // ---- Hero ----
        const hero = FF.ui.el('header', {
          class: 'details__hero on-art',
          dataset: { cat: def.category },
          style: { '--art': FF.Assets.artUrl('covers', def.id), '--wash': FF.Assets.wash(def.category), '--card-color': cat.color }
        });
        // The wide banner shows a thin slice of a tall cover; coverFocus says where.
        if (def.coverFocus) hero.style.setProperty('--art-pos', def.coverFocus);
        // A labelled pill reads better over cover art than a bare arrow.
        const back = FF.ui.el('button', { type: 'button', class: 'details__back' });
        back.appendChild(FF.Icons.icon('arrow-left'));
        back.appendChild(FF.ui.span('details__back-label', t('back', 'Back')));
        back.addEventListener('click', function () { FF.Audio.play('click'); flow.exitToHome(); });
        hero.appendChild(back);
        const heroInner = FF.ui.div('');
        const ic = FF.ui.div('details__icon');
        ic.appendChild(FF.Icons.icon(FF.Icons.game[def.id] || cat.iconKey, def.icon));
        heroInner.appendChild(ic);
        heroInner.appendChild(FF.ui.el('h1', { class: 'details__title', id: 'details-title' }, def.name));
        heroInner.appendChild(FF.ui.el('p', { class: 'details__desc' }, def.description));
        const meta = FF.ui.div('details__meta');
        meta.style.marginTop = 'var(--sp-3)';
        meta.appendChild(chip(cat.iconKey, cat.name));
        meta.appendChild(chip('users', minP === maxP ? String(minP) : t('playersRange', '{a}–{b} players', { a: minP, b: maxP })));
        meta.appendChild(chip('clock', t('aboutMin', 'About {n} min', { n: def.duration || 5 })));
        meta.appendChild(chip('target', t('diff_' + String(def.difficulty || 'Normal').toLowerCase(), def.difficulty || 'Normal')));
        if (config.round) meta.appendChild(chip('trophy', t('roundOf', 'Round {n} of {total}', { n: config.round.index, total: config.round.total })));
        if (FF.RoomUI && FF.RoomUI.ONLINE_GAMES && FF.RoomUI.ONLINE_GAMES.indexOf(def.id) !== -1 && FF.Net && FF.Net.configured && FF.Net.configured()) {
          const ob = FF.ui.span('badge badge--online');
          ob.appendChild(FF.Icons.icon('wifi'));
          ob.appendChild(document.createTextNode(t('online', 'Online')));
          meta.appendChild(ob);
        }
        heroInner.appendChild(meta);
        hero.appendChild(heroInner);
        page.appendChild(hero);

        const body = FF.ui.div('details__body');

        // ---- How to play ----
        const steps = def.howToPlay && def.howToPlay.length ? def.howToPlay : [t('howDefault1', 'Read the question on screen.'), t('howDefault2', 'Answer before the time runs out.'), t('howDefault3', 'Most points wins.')];
        const ol = FF.ui.el('ol', { class: 'howto-list' });
        steps.forEach(function (s) { ol.appendChild(FF.ui.el('li', {}, String(s).replace(/^\s*\d+[.)]\s*/, ''))); });
        body.appendChild(disclosure('lightbulb', t('howToPlay', 'How to play'), t('stepsN', '{n} steps', { n: steps.length }), ui.howOpen, function (o) { ui.howOpen = o; }, ol));

        // ---- Who is playing ----
        const who = FF.ui.el('section', { class: 'details__section', 'aria-labelledby': 'who-title' });
        const whoHead = FF.ui.div('details__section-head');
        const whoTitle = FF.ui.el('h2', { class: 'details__section-title', id: 'who-title' }, t('whoPlaying', 'Who is playing'));
        whoHead.appendChild(whoTitle);
        if (config.variation !== 'display') {
          const editBtn = FF.UI.button(ui.editing ? t('done', 'Done') : t('edit', 'Edit'), {
            class: 'btn-sm' + (ui.editing ? ' btn-primary' : ''), icon: ui.editing ? 'check' : 'pencil',
            onClick: function () { ui.editing = !ui.editing; render(); }
          });
          editBtn.setAttribute('aria-expanded', ui.editing ? 'true' : 'false');
          whoHead.appendChild(editBtn);
        }
        who.appendChild(whoHead);
        const sum = FF.ui.div('details__roster-summary');
        if (config.variation !== 'display') sum.appendChild(FF.App.avatarStack(config.mode === 'team' ? FF.Teams.entities() : players, 8));
        summaryText = FF.ui.span('details__note');
        sum.appendChild(summaryText);
        who.appendChild(sum);
        renderSummary();

        if (ui.editing && config.variation !== 'display') {
          const editor = FF.ui.div('details__editor');
          if (!soloOk || players.length < minP) {
            editor.appendChild(FF.ui.el('p', { class: 'details__note' }, t('needsN', 'This game needs at least {n} players.', { n: minP })));
          }
          // Saved players: tap to bring someone in or let them sit out.
          editor.appendChild(FF.App.crewCard({ embedded: true, onChange: function () { syncModeFromRoster(); render(); } }));
          if (teamOk && players.length >= 2) {
            editor.appendChild(FF.UI.settingRow(t('playAs', 'Play as'), FF.UI.segmented({
              label: t('playAs', 'Play as'), value: config.mode === 'team' ? 'team' : 'players',
              options: [{ label: t('individuals', 'Individuals'), value: 'players', icon: 'user' }, { label: t('teams', 'Teams'), value: 'team', icon: 'users' }],
              onChange: function (v) {
                config.mode = v === 'team' ? 'team' : (def.modes.indexOf('turn') !== -1 ? 'turn' : (def.defaultMode === 'team' ? 'turn' : def.defaultMode));
                if (v === 'team' && !FF.Teams.enabled()) FF.Teams.setEnabled(true);
                render();
              }
            })));
            if (config.mode === 'team') {
              const teamRoster = FF.ui.el('ul', { class: 'setup-roster' });
              teams.teams.forEach(function (tm) { teamRoster.appendChild(teamRow(tm)); });
              editor.appendChild(teamRoster);
            }
          }
          who.appendChild(editor);
        }
        body.appendChild(who);

        // ---- Options ----
        const optBox = FF.ui.div('');
        if (def.display) {
          optBox.appendChild(FF.UI.settingRow(t('playStyle', 'Play style'), FF.UI.segmented({
            label: t('playStyle', 'Play style'), value: config.variation,
            options: [{ label: t('styleStandard', 'Take turns'), value: 'standard', icon: 'game-controller' }, { label: t('styleTV', 'TV display'), value: 'display', icon: 'tv' }],
            onChange: function (v) { config.variation = v; render(); }
          }), t('styleTVDesc', 'TV display shows big cards for the whole room. No turns, no typing.')));
        }
        if (config.variation === 'display') {
          optBox.appendChild(FF.UI.settingRow(t('timeLimit', 'Time limit'), FF.SettingsUI.duration(config.displaySeconds, function (s) {
            config.displaySeconds = s;
            FF.Settings.set('displaySeconds', s);
          })));
        } else {
          optBox.appendChild(FF.UI.settingRow(t('difficulty', 'Difficulty'), FF.UI.segmented({
            label: t('difficulty', 'Difficulty'), value: config.difficulty,
            options: [{ label: t('easy', 'Easy'), value: 'easy' }, { label: t('normal', 'Normal'), value: 'normal' }, { label: t('hard', 'Hard'), value: 'hard' }],
            onChange: function (v) { config.difficulty = v; }
          })));
          // Rounds (Quick … Long) or a game clock: "play for 20 minutes".
          optBox.appendChild(FF.UI.settingRow(t('gameLength', 'Game length'), FF.GameLength.picker(config, function (c) {
            FF.Settings.set('length', c.length || 'normal');
            FF.Settings.set('gameClock', Number(c.clock) || 0);
            if (optSummary) optSummary.textContent = optHintText();
          }), t('gameLengthDesc', 'With a set time, rounds keep coming until the clock runs out.')));
          optBox.appendChild(FF.UI.settingRow(t('timePerTurn', 'Time per turn'), FF.SettingsUI.duration(config.timer, function (s) {
            config.timer = s;
            FF.Settings.set('timer', s);
            if (optSummary) optSummary.textContent = optHintText();
          }, { allowOff: true }), t('timeLimitDesc', 'Off means no countdown.')));
        }
        optBox.appendChild(FF.UI.switchRow({ label: t('soundEffects', 'Sound effects'), checked: !!config.sound, onChange: function (on) { config.sound = on; } }));
        function optHintText() {
          return config.variation === 'display'
            ? t('styleTV', 'TV display')
            : [t('diff_' + config.difficulty, String(config.difficulty).charAt(0).toUpperCase() + String(config.difficulty).slice(1)), FF.GameLength.summary(config), config.timer ? FF.util.formatTime(config.timer) : t('noTimer', 'No timer')].join(' · ');
        }
        var optSummary = null;
        const optHint = optHintText();
        const optSection = disclosure('sliders', t('options', 'Options'), optHint, ui.optionsOpen, function (o) { ui.optionsOpen = o; }, optBox);
        optSummary = optSection.querySelector('.disclosure__hint');
        // A game with its own setup screen asks there; the game page keeps only Sound effects.
        if (flow._detailsSections(def, config).indexOf('options') !== -1) {
          body.appendChild(optSection);
        } else {
          const soundBox = FF.ui.div('details__section');
          soundBox.appendChild(FF.UI.switchRow({ label: t('soundEffects', 'Sound effects'), checked: !!config.sound, onChange: function (on) { config.sound = on; } }));
          body.appendChild(soundBox);
        }

        // ---- Offline ----
        if (FF.Offline && FF.Offline.supports(def.id) && !config.room) body.appendChild(FF.Offline.detailsRow(def));

        page.appendChild(body);

        // ---- Call to action ----
        const cta = FF.ui.div('details__cta');
        cta.appendChild(FF.UI.button(config.variation === 'display' ? t('playOnTV', 'Play on the TV') : t('play', 'Play'), {
          class: 'btn-lg btn-primary', icon: 'play', onClick: startGame
        }));
        const lbNote = FF.Leaderboards && FF.Leaderboards.detailsNote(def, Object.assign({}, config, { scorers: FF.Players.get() }));
        if (lbNote) {
          const n = FF.ui.el('p', { class: 'details__lb-note' });
          n.appendChild(FF.Icons.icon('trophy'));
          n.appendChild(FF.ui.span('', lbNote));
          cta.appendChild(n);
        }
        page.appendChild(cta);

        screen.appendChild(page);
        screen.scrollTop = keepScroll;
        FF.Nav.focusFirst(screen);
      }

      syncModeFromRoster();
      render();
    },

    /* What the game page shows. A game with its own setup screen keeps its settings there. */
    _detailsSections: function (def) {
      return def && def.setup ? ['howto', 'players', 'sound'] : ['howto', 'players', 'options'];
    },

    // Older entry points, now views of the details screen.
    // Whether a launch goes through the switches, guest access and the paywall.
    _checksAccess: function (overrides) {
      return !(overrides && (overrides.room || overrides.daily || overrides.challenge || overrides.celebration));
    },

    /* The seed a local run deals from, or null for an unseeded run. A run that can
       become a friend challenge gets a fresh seed, so a friend can be dealt the same
       game afterwards; a challenge run deals from the challenge's seed. */
    _seedFor: function (def, config) {
      if (config.room) return null;
      if (config.daily) return FF.Random.roundSeed('daily|' + config.daily, def.id, 'init');
      if (config.celebration) return FF.Random.roundSeed('cel|' + config.celebration.seed, def.id, 'init');
      if (config.challenge) {
        config.challengeSeed = config.challenge.seed;
        return FF.Random.roundSeed('ch|' + config.challenge.seed, def.id, 'init');
      }
      // The Content Studio picks its own seed, so any run it records can be dealt again.
      const studioSeed = FF.Automation ? FF.Automation.seed() : null;
      if (!studioSeed && (config.tournament || !FF.Leaderboards || !FF.Leaderboards.challengeable(config))) return null;
      config.challengeSeed = studioSeed || FF.Random.newSeed();
      config.sharedDeal = true;
      config.randomOrder = false;
      return FF.Random.roundSeed('ch|' + config.challengeSeed, def.id, 'init');
    },

    // Seed (or clear) the RNG for a run. A local run never carries on an earlier
    // run's seeded stream, so only seeded runs are deterministic.
    _applySeed: function (def, config) {
      if (!FF.Random.seed) return;
      if (config.room && FF.Room && FF.Room.current()) {
        const roomMeta = FF.Room.current().meta || {};
        FF.Random.seed(FF.Random.roundSeed(roomMeta.seed, def.id, 'init'));
        return;
      }
      if (FF.Random.unseed) FF.Random.unseed();
      // The daily challenge and friend challenges: everyone deals the same rounds.
      const seed = this._seedFor(def, config);
      if (seed) FF.Random.seed(seed);
    },

    // A friend's challenge is one go: no restarting to see the rounds first.
    _canRestart: function (cur) { return !(cur && cur.config && (cur.config.challenge || cur.config.celebration)); },

    // Re-launch with the same settings so difficulty/length/timer and any
    // tournament/room context survive a restart.
    _restartOverrides: function (cur) {
      const c = cur.config;
      return {
        skipIntro: true,
        mode: c.mode,
        variation: c.variation,
        displaySeconds: c.displaySeconds,
        difficulty: c.difficulty,
        length: c.length,
        timer: c.timer,
        clock: c.clock,
        tournament: c.tournament,
        round: c.round,
        onEnd: c.onEnd,
        room: c.room,
        standard: c.standard
      };
    },

    showIntro: function (def, config) { this.showDetails(def, config); },
    showGameSettings: function (def, config) { this.showDetails(def, config, { open: 'players' }); },
    showHowTo: function (def) { this.showDetails(def, this.current.config, { open: 'howto' }); },

    start: function (def, config) {
      const screen = FF.ui.$('#game-screen');
      if (screen) {
        screen.classList.remove('game-screen--art');
        screen.style.removeProperty('--art');
        screen.style.removeProperty('--wash');
        screen.style.removeProperty('--card-color');
      }
      FF.Scoring.init(config.scorers, config.mode);
      if (FF.Track) FF.Track.play(def.id, !!config.room);
      // Uses up one of today's free plays (limited games only). Room guests play on the host's.
      if (FF.Access && !config.room && !config.daily && !config.challenge && !config.celebration) FF.Access.usePlay(def.id);
      const api = {
        def: def,
        config: config,
        scoring: FF.Scoring,
        audio: FF.Audio,
        ui: FF.ui,
        util: FF.util,
        random: FF.Random,
        timer: FF.Timer,
        assets: FF.Assets,
        flags: FF.Flags,
        end: function (results) { FF.GameFlow.end(results); },
        fail: function (msg) { FF.GameFlow.fail(msg); }
      };

      // Seed BEFORE the game builds anything. Games shuffle pools and
      // create question Bags during setup, not just per round, so every
      // device has to start from the same RNG state or they deal
      // different questions from round one.
      this._applySeed(def, config);
      if (FF.Automation) {
        FF.Automation.emit('game.start', {
          game: def.id, mode: config.mode, difficulty: config.difficulty, length: config.length,
          timer: config.timer, seed: config.challengeSeed || null
        });
      }

      const shell = buildShell(def, config, api);
      api.shell = shell;
      this.current.shell = shell;
      if (FF.GameLength) {
        FF.GameLength.stop();
        if (FF.GameLength.timed(config)) FF.GameLength.start(this.current);
      }

      shell.updateScores();

      FF.safe(function () {
        if (config.variation === 'display' && typeof def.displayStart === 'function') {
          const ret = def.displayStart(api);
          if (ret && typeof ret.then === 'function') ret.catch(function (e) { FF.GameFlow.fail(e && e.message); });
        } else if (typeof def.start === 'function') {
          const ret = def.start(api);
          if (ret && typeof ret.then === 'function') {
            ret.catch(function (e) { FF.GameFlow.fail(e && e.message); });
          }
        } else {
          FF.GameFlow.fail('Game not implemented.');
        }
      }, function (e) { FF.GameFlow.fail(e && e.message); });
    },

    /* Marks the local player's own row, which the end screen draws as "you" (row.isMe).
       Room rows travel between devices in the room's saved results, so the mark belongs to the
       phone that draws them: a mark left by the host is cleared here, never trusted. */
    _markMe: function (ranked) {
      const room = (FF.Room && FF.Room.current) ? FF.Room.current() : null;
      const uid = room && room.uid;
      let mine = uid || null;
      if (uid && room.meta && room.meta.mode === 'teams' && FF.Room.scorers) {
        const team = FF.Room.scorers().filter(function (x) { return (x.players || []).indexOf(uid) !== -1; })[0];
        mine = team ? team.id : null;
      }
      (ranked || []).forEach(function (r) {
        if (mine && (r.uid === mine || r.id === mine)) r.isMe = true;
        else delete r.isMe;
      });
      return ranked || [];
    },

    _rankRoomScores: function (rounds) {
      const room = FF.Room.current();
      const scores = (FF.Race && FF.Race.scores) ? FF.Race.scores(rounds) : {};
      const flow = this;

      if (room.meta && room.meta.mode === 'teams') {
        return flow._markMe(FF.Room.scorers().map(function (team) {
          const points = (team.players || []).reduce(function (total, uid) {
            return total + (scores[uid] || 0);
          }, 0);
          return {
            id: team.id,
            name: team.name,
            avatar: team.avatar,
            color: team.color,
            points: points
          };
        }).sort(function (a, b) { return b.points - a.points; }));
      }

      if (Object.keys(scores).length) {
        // Past visitors of a saved room are not part of this game; anyone who
        // answered in it is, even with 0 points or a late heartbeat.
        const played = {};
        const all = rounds || room.rounds || {};
        Object.keys(all).forEach(function (n) {
          Object.keys((all[n] && all[n].answers) || {}).forEach(function (uid) { played[uid] = true; });
        });
        const facts = flow._roomAnswerFacts(all);
        return flow._markMe(FF.Room.racePlayers().filter(function (p) {
          return p.online || scores[p.uid] || played[p.uid] || p.uid === room.uid;
        }).map(function (p) {
          const f = facts[p.uid] || { correct: 0, wrong: 0, bestStreak: 0, fastest: null };
          return {
            id: p.uid,
            uid: p.uid,
            name: p.name,
            avatar: p.avatar,
            color: p.color,
            points: scores[p.uid] || 0,
            // Each player's own figures, for medals (js/medals.js): rows elsewhere carry them too.
            correct: f.correct,
            wrong: f.wrong,
            bestStreak: f.bestStreak,
            fastest: f.fastest
          };
        }).sort(function (a, b) { return b.points - a.points; }));
      }

      // A room-enabled game that did not open a Race session must not
      // erase the points it tracked through the normal scoring API.
      return flow._markMe((FF.Scoring.results().results || []).slice());
    },

    /* Right, wrong, best streak and fastest right answer (seconds) per uid from a room's rounds.
       A round with no answer from a player ends their streak. */
    _roomAnswerFacts: function (rounds) {
      const out = {};
      const order = Object.keys(rounds || {}).map(Number).filter(function (n) { return !isNaN(n); }).sort(function (a, b) { return a - b; });
      const run = {};
      order.forEach(function (n) {
        const answers = (rounds[n] && rounds[n].answers) || {};
        Object.keys(run).forEach(function (uid) { if (!answers[uid]) run[uid] = 0; });
        Object.keys(answers).forEach(function (uid) {
          const a = answers[uid] || {};
          const f = out[uid] = out[uid] || { correct: 0, wrong: 0, bestStreak: 0, fastest: null };
          if (a.correct) {
            f.correct++;
            run[uid] = (run[uid] || 0) + 1;
            if (run[uid] > f.bestStreak) f.bestStreak = run[uid];
            if (typeof a.ms === 'number' && a.ms > 0 && (f.fastest == null || a.ms / 1000 < f.fastest)) f.fastest = a.ms / 1000;
          } else {
            f.wrong++;
            run[uid] = 0;
          }
        });
      });
      return out;
    },

    _roomSnapshotMatches: function (snapshot, cur) {
      return !!(snapshot && cur && snapshot.gameId === cur.def.id &&
        snapshot.startAt === cur.config.roomStartAt);
    },

    _buildRoomResultSnapshot: function (cur) {
      const flow = this;
      const room = FF.Room.current();
      const MAX_ATTEMPTS = 20;

      function readRounds(attempt) {
        return room.transport.get('rounds').then(function (rounds) {
          rounds = rounds || {};
          if (FF.RaceRules && FF.RaceRules.scoresReady(rounds)) return rounds;
          if (attempt >= MAX_ATTEMPTS) return rounds;
          return new Promise(function (resolve) {
            setTimeout(resolve, 100);
          }).then(function () { return readRounds(attempt + 1); });
        });
      }

      return readRounds(0).then(function (rounds) {
        return {
          gameId: cur.def.id,
          startAt: cur.config.roomStartAt,
          createdAt: room.transport.serverNow(),
          ranked: flow._rankRoomScores(rounds)
        };
      });
    },

    _completeRoomResults: function (cur) {
      const flow = this;
      const room = FF.Room.current();
      const expectedStartAt = cur.config.roomStartAt;
      const existing = room.meta && room.meta.results;
      if (this._roomSnapshotMatches(existing, cur)) return Promise.resolve(existing);

      if (room.isHost) {
        return this._buildRoomResultSnapshot(cur).then(function (snapshot) {
          return FF.Room.endGame(snapshot).then(function () { return snapshot; });
        });
      }

      return new Promise(function (resolve) {
        var settled = false;
        var off = null;
        var timeout = null;

        function finish(snapshot) {
          if (settled) return;
          settled = true;
          if (off) off();
          if (timeout != null) clearTimeout(timeout);
          resolve(snapshot);
        }

        off = FF.Room.on('meta', function (meta) {
          if (flow._roomSnapshotMatches(meta && meta.results, cur)) finish(meta.results);
          else if (meta && meta.status === 'playing' &&
              meta.startAt !== expectedStartAt) finish(null);
        });

        timeout = setTimeout(function () {
          flow._buildRoomResultSnapshot(cur).then(finish);
        }, 5000);
      });
    },

    end: function (results) {
      const cur = this.current;
      if (!cur) return;
      results = results || {};
      if (FF.Automation && !cur.ended) FF.Automation.emit('game.end', { game: cur.def.id, summary: results.summary || null, winnerId: results.winnerId || null });
      if (FF.GameLength) FF.GameLength.stop();
      // Once only: a game clock can end a game whose own code ends it again later.
      if (!(cur.config.room && FF.Room && FF.Room.current())) {
        if (cur.ended) return;
        cur.ended = true;
      }
      if (cur.config.variation === 'display') {
        FF.Stats.recordGamePlayed(cur.def.id, cur.def.name, cur.def.category);
        FF.Recents.add(cur.def.id, cur.def.name);
        this._recordMedals(cur, { results: [] });
        if (typeof FF.App !== 'undefined' && FF.App.onGameEnded) FF.App.onGameEnded({ results: [] });
        this.showDisplayResults(results);
        return;
      }
      // In a room, stay on one celebration screen instead of hopping
      // home → lobby → scores.
      if (cur.config.room && FF.Room && FF.Room.current()) {
        if (cur.roomEnding) return;
        cur.roomEnding = true;
        const xpBeforeRoom = cur.xpBeforeRoom != null ? cur.xpBeforeRoom : this._xpNow();
        cur.xpBeforeRoom = xpBeforeRoom;
        if (!cur.playRecorded) {
          cur.playRecorded = true;
          FF.Stats.recordGamePlayed(cur.def.id, cur.def.name, cur.def.category);
          FF.Recents.add(cur.def.id, cur.def.name);
        }
        const flow = this;
        const mySummary = results.summary || null;
        this._completeRoomResults(cur).then(function (snapshot) {
          if (!snapshot) {
            if (flow.current === cur) flow.close('online');
            return;
          }
          if (flow.current !== cur) return;
          const ranked = flow._markMe(snapshot.ranked || []);
          const roomNow = FF.Room.current() || {};
          const myUid = roomNow.uid;
          FF.Stats.recordResult({ results: ranked, meId: myUid });
          const newMedals = flow._recordMedals(cur, {
            results: ranked, meId: myUid, room: true, host: !!roomNow.isHost,
            live: !!(FF.Medals && FF.Medals.isLiveRoom && FF.Medals.isLiveRoom(roomNow.code))
          });
          if (typeof FF.App !== 'undefined' && FF.App.onGameEnded) FF.App.onGameEnded({ results: ranked });
          flow.showResults({ results: ranked, room: true, title: FF.t('gameComplete', 'Game complete!'), summary: mySummary, xp: flow._xpGained(xpBeforeRoom), newMedals: newMedals });
        }).catch(function (err) {
          cur.roomEnding = false;
          if (window.console) console.error('[FF.Room results]', err);
          const ranked = flow._rankRoomScores();
          flow.showResults({ results: ranked, room: true, title: FF.t('gameComplete', 'Game complete!'), summary: mySummary });
        });
        return;
      }

      if (!results.results || !results.results.length) {
        const r = FF.Scoring.results();
        results.results = r.results;
        results.winner = r.winner;
        results.winnerId = r.winnerId;
      }
      const winner = results.results[0] || null;

      // persist stats
      const xpBefore = this._xpNow();
      FF.Stats.recordGamePlayed(cur.def.id, cur.def.name, cur.def.category);
      FF.Recents.add(cur.def.id, cur.def.name);
      if (winner) {
        FF.Stats.recordResult({
          winnerName: winner.name,
          bestStreak: results.bestStreak || 0,
          fastest: results.fastest,
          mostWords: results.mostWords,
          quizCorrect: results.quizCorrect,
          quizAnswered: results.quizAnswered,
          results: results.results
        });
      }
      results.newMedals = this._recordMedals(cur, { results: results.results, meId: 'me' });
      results.xp = this._xpGained(xpBefore);
      // A server-scored game (WordShift) sends its own leaderboard places.
      if (results.summary && results.summary.places && typeof results.summary.places.then === 'function') results.places = results.summary.places;

      if (typeof FF.App !== 'undefined' && FF.App.onGameEnded) FF.App.onGameEnded(results);

      if (cur.config.dailyPast && FF.Daily) {
        // A past day again: the score stays on this phone; the end screen says where it would have placed.
        if (FF.Random.unseed) FF.Random.unseed();
        const mineP = this._myResult(results.results);
        const score = mineP ? mineP.points : 0;
        results.places = Promise.resolve([]);
        results.pastDaily = { day: cur.config.daily, score: score, outcome: FF.Daily.finishPast(cur.config.daily, cur.def.id, score) };
        this.showResults(results);
        return;
      }
      if (cur.config.daily && FF.Daily) {
        if (FF.Random.unseed) FF.Random.unseed();
        const mineD = this._myResult(results.results);
        const gameId = cur.def.id;
        results.places = Promise.resolve(FF.Daily.finish(cur.config.daily, gameId, mineD ? mineD.points : 0, results.quizCorrect)).then(function (rank) {
          return rank ? [{ period: 'daily', rank: rank }] : [];
        });
        results.daily = true;
        this.showResults(results);
        return;
      }
      if (cur.config.challengeSeed && FF.Random.unseed) FF.Random.unseed();
      // A celebration's run: the score goes to the event, never to the leaderboards or a challenge.
      if (cur.config.celebration && FF.CelebrateLibraryRun) {
        if (FF.Random.unseed) FF.Random.unseed();
        const mineE = this._myResult(results.results);
        results.celebration = FF.CelebrateLibraryRun.finish(cur.config.celebration, mineE ? mineE.points : 0);
        this.showResults(results);
        return;
      }
      if (cur.config.challenge && FF.Challenge) {
        const mineC = this._myResult(results.results);
        FF.Challenge.finishRun(cur, mineC ? mineC.points : 0, results);
        results.challenge = cur.config.challenge.id;
        this.showResults(results);
        return;
      }
      if (FF.Leaderboards && !results.places) results.places = FF.Leaderboards.afterGame(cur, results);
      if (cur.config.challengeSeed) {
        results.challengeSeed = cur.config.challengeSeed;
        results.dealOptions = cur.config.dealOptions || null;   // e.g. Quiz Mix topics
      }

      // tournament hook
      if (cur.config.tournament && cur.config.onEnd) {
        cur.config.onEnd(results);
        return;
      }
      this.showResults(results);
    },

    /* Hands one finished game to the medal checker (js/medals.js) and returns the new medals.
       extra = { results, meId, room, host, live }. Medals never stop a game from ending. */
    _recordMedals: function (cur, extra) {
      if (!FF.Medals || !FF.Medals.recordGame || !cur || !cur.def) return [];
      const config = cur.config || {};
      try {
        return FF.Medals.recordGame(Object.assign({
          gameId: cur.def.id,
          kind: cur.def.category,
          at: Date.now(),
          daily: config.daily || null,
          celebration: !!config.celebration
        }, extra || {})) || [];
      } catch (e) {
        if (window.console) console.error('[FF.Medals]', e);
        return [];
      }
    },

    // XP now, and what a game added: { gained, total } for the end screen, or null.
    _xpNow: function () {
      try { return FF.Stats && FF.Stats.get ? (FF.Stats.get().xp || 0) : null; } catch (e) { return null; }
    },
    _xpGained: function (before) {
      const after = this._xpNow();
      if (before == null || after == null) return null;
      return { gained: Math.max(0, after - before), total: after };
    },

    // The account holder's row in a solo result.
    _myResult: function (ranked) {
      ranked = ranked || [];
      return ranked.filter(function (r) { return r.isMe || r.id === 'me'; })[0] || ranked[0] || null;
    },

    /* The buttons under the end screen, by kind of run. The primary one is drawn wide; the rest share
       one even row of tiles, which show `short` (FF.EndScreen). */
    _endActions: function (kind, ctx) {
      ctx = ctx || {};
      const t = FF.t;
      const flow = this;
      function gameId() { return flow.current && flow.current.def ? flow.current.def.id : null; }
      const home = { id: 'home', label: t('navHome', 'Home'), short: t('navHome', 'Home'), icon: 'house', onClick: function () { FF.GameFlow.exitToHome(); } };
      if (kind === 'room') {
        const list = [];
        if (ctx.isHost) list.push({ id: 'playAgain', label: t('playAgain', 'Play again'), icon: 'restart', primary: true, onClick: function () {
          FF.Audio.play('click');
          FF.Room.playAgain().catch(function (err) {
            if (FF.RoomUI && FF.RoomUI.banner) FF.RoomUI.banner((err && err.message) || t('restartFailed', 'The room could not be restarted.'));
          });
        } });
        list.push({ id: 'backToRoom', label: t('backToRoom', 'Back to the room'), short: t('endShortRoom', 'Room'), icon: 'users', onClick: function () { FF.GameFlow.close('online'); } });
        return list;
      }
      if (kind === 'pastDaily') {
        return [{ id: 'playAgain', label: t('playAgain', 'Play again'), icon: 'restart', primary: true, onClick: function () {
          FF.Audio.play('roundStart');
          FF.Daily.startPast(ctx.pastDay, gameId());
        } }, { id: 'dailyChallenges', label: t('dailyChallenges', 'Daily challenges'), short: t('endShortDaily', 'Daily'), icon: 'calendar', onClick: function () {
          FF.GameFlow.close('home');
          FF.Daily.openPicker();
        } }, home];
      }
      if (kind === 'daily') {
        return [{ id: 'dailyBoard', label: t('dailyLeaderboard', 'Daily leaderboard'), icon: 'trophy', primary: true, onClick: function () {
          FF.GameFlow.close('leaderboard', { tab: 'daily', highlight: true });
        } }, home];
      }
      if (kind === 'challenge') {
        return [{ id: 'seeWhoWon', label: t('chSeeWhoWon', 'See who won'), icon: 'trophy', primary: true, onClick: function () {
          FF.GameFlow.close('challenge', { id: ctx.challengeId, reveal: true });
        } }, home];
      }
      if (kind === 'celebration') {
        return [{ id: 'backToParty', label: t('celBackToParty', 'Back to the party'), icon: 'confetti', primary: true, onClick: function () {
          FF.CelebrateLibraryRun.back(ctx.celebration);
        } }];
      }
      const list = [{ id: 'playAgain', label: t('playAgain', 'Play again'), icon: 'restart', primary: true, onClick: function () {
        FF.Audio.play('roundStart');
        FF.GameFlow.launch(gameId(), { skipIntro: true, replay: true });
      } }];
      if (ctx.hasSetup) list.push({ id: 'changeSettings', label: t('endChangeSettings', 'Change settings'), short: t('endShortSettings', 'Settings'), icon: 'sliders', onClick: function () {
        FF.Audio.play('click');
        FF.GameFlow.launch(gameId(), { skipIntro: true });
      } });
      if (ctx.canChallenge) list.push({ id: 'challenge', label: t('challengeFriend', 'Challenge a friend'), short: t('endShortChallenge', 'Challenge'), icon: 'swords', onClick: function () {
        const cur = FF.GameFlow.current;
        FF.Access.gate('challenge', function () {
          const rec = FF.Challenge.fromRun(cur, ctx.results);
          FF.GameFlow.close('challenge', { id: rec.id, fresh: true });
        });
      } });
      list.push({ id: 'otherGame', label: t('anotherGame', 'Choose another game'), short: t('endShortGames', 'Games'), icon: 'game-controller', onClick: function () { FF.GameFlow.close('games'); } });
      list.push(home);
      return list;
    },

    /* The one end screen: FF.EndScreen draws it from this data. */
    showResults: function (results) {
      const screen = FF.ui.$('#game-screen');
      FF.ui.clear(screen);
      screen.className = 'game-screen';
      const t = FF.t;
      const cur = this.current;
      const def = (cur && cur.def) || {};
      const inRoom = !!(results.room && FF.Room && FF.Room.current());
      const kind = inRoom ? 'room' : results.pastDaily ? 'pastDaily' : results.daily ? 'daily' : results.celebration ? 'celebration' : results.challenge ? 'challenge' : 'normal';
      const isHost = inRoom && !!FF.Room.current().isHost;

      let note = null;
      if (kind === 'daily') note = t('dailyResultHint', 'That was today’s daily challenge. A new game comes tomorrow.');
      else if (kind === 'pastDaily') {
        // "Your score is 136." now; "You would have been number 12…" once that day's board is read.
        const past = results.pastDaily;
        note = FF.ui.span('end-past', FF.Daily.pastLine(past.score, null));
        Promise.resolve(past.outcome).then(function (o) {
          if (!o) return;
          let line = FF.Daily.pastLine(past.score, o.rank);
          if (!o.rank && FF.Auth && FF.Auth.isGuest && FF.Auth.isGuest()) line += ' ' + t('dailyPastSignUp', 'Sign up free to see where you’d have placed.');
          note.textContent = line;
        }).catch(function () {});
      }
      else if (kind === 'celebration') note = FF.CelebrateLibraryRun.status(results.celebration);
      else if (kind === 'room' && !isHost) note = t('waitingHostAgain', 'Waiting for the host to start another round…');

      const actions = this._endActions(kind, {
        hasSetup: !!def.setup,
        canChallenge: !!(results.challengeSeed && FF.Challenge),
        isHost: isHost,
        challengeId: results.challenge,
        celebration: results.celebration,
        pastDay: results.pastDaily ? results.pastDaily.day : null,
        results: results
      });

      const places = results.places && typeof results.places.then === 'function' ? results.places : null;
      const view = FF.EndScreen.render(screen, {
        kind: kind,
        title: results.title || null,
        ranked: results.results || [],
        summary: results.summary || null,
        xp: results.xp || null,
        newMedals: results.newMedals || [],
        placesPending: !!places,
        gameId: def.id,
        note: note,
        actions: actions
      });
      if (places) {
        places.then(function (lines) {
          // A leaderboard place can earn Top Ten or Number One.
          const ranks = (lines || []).map(function (p) { return p && p.rank; }).filter(function (r) { return r > 0; });
          if (ranks.length && FF.Medals && FF.Medals.note) FF.Medals.note('boardPlace', { rank: Math.min.apply(null, ranks) });
          view.setPlaces(lines);
        }, function () { view.setPlaces(null); });
      }

      if (inRoom) {
        FF.Room.offAll();
        FF.Room.on('meta', function (meta) {
          if (meta && (meta.status === 'lobby' || meta.status === 'playing')) FF.GameFlow.close('online');
        });
      }

      FF.Audio.play('winner');
      if (FF.Settings.get('animations') && !FF.Settings.get('reduceMotion') && FF.Confetti) {
        FF.Confetti.burst(160);
        if (FF.Confetti.sideCannons) FF.Confetti.sideCannons();
        if (FF.Confetti.rain) FF.Confetti.rain(80);
      }
      FF.Nav.focusFirst(screen);
    },

    showDisplayResults: function (results) {
      const screen = FF.ui.$('#game-screen');
      FF.ui.clear(screen);
      screen.className = 'game-screen';
      const cur = this.current;
      const t = FF.t;

      const wrap = FF.ui.el('main', { class: 'results' });
      wrap.appendChild(resultBadge('clock', 'blue', 'results__banner'));
      wrap.appendChild(FF.ui.el('h1', { class: 'results__title' }, results.title && !/^[A-Z' !]+$/.test(results.title) ? results.title : t('timesUp', 'Time’s up!')));
      wrap.appendChild(FF.ui.el('p', { class: 'results__sub' }, t('displayNoScore', 'No points were tracked on the TV. Add up everyone’s score out loud.')));
      if (results.note) wrap.appendChild(FF.ui.el('p', { class: 'results__sub' }, results.note));

      const actions = FF.ui.div('results__actions');
      actions.appendChild(FF.UI.button(t('playAgain', 'Play again'), { class: 'btn-lg btn-primary', icon: 'restart', onClick: function () {
        FF.Audio.play('roundStart');
        FF.GameFlow.launch(cur.def.id, { skipIntro: true, variation: 'display', displaySeconds: cur.config.displaySeconds });
      } }));
      actions.appendChild(FF.UI.button(t('navHome', 'Home'), { class: 'btn-lg', icon: 'house', onClick: function () { FF.GameFlow.exitToHome(); } }));
      wrap.appendChild(actions);

      screen.appendChild(wrap);
      FF.Audio.play('roundEnd');
      FF.Nav.focusFirst(screen);
    },

    // A modal card over the game, used for pause and exit confirmation.
    _overlay: function (opts) {
      const screen = FF.ui.$('#game-screen');
      const old = screen && FF.ui.$('.pause-overlay', screen);
      if (old) old.parentNode.removeChild(old);
      const overlay = FF.ui.div('pause-overlay');
      const card = FF.ui.el('div', { class: 'pause-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pause-title', tabindex: -1 });
      if (opts.icon) {
        const ic = FF.ui.div('pause-card__icon');
        ic.appendChild(FF.Icons.icon(opts.icon));
        card.appendChild(ic);
      }
      card.appendChild(FF.ui.el('h2', { id: 'pause-title' }, opts.title));
      if (opts.sub) card.appendChild(FF.ui.el('p', { class: 'pause-sub' }, opts.sub));
      const actions = FF.ui.div('pause-actions');
      opts.actions.forEach(function (a) {
        actions.appendChild(FF.UI.button(a.label, { class: 'btn-lg' + (a.primary ? ' btn-primary' : '') + (a.danger ? ' btn-danger' : '') + (a.ghost ? ' btn-ghost' : ''), icon: a.icon, onClick: a.onClick }));
      });
      card.appendChild(actions);
      overlay.appendChild(card);
      screen.appendChild(overlay);
      if (FF.Nav.modality === 'keyboard') FF.Nav.focusFirst(overlay);
      else { try { card.focus({ preventScroll: true }); } catch (e) {} }
      return overlay;
    },

    pause: function () {
      const cur = this.current;
      if (!cur) return;
      const t = FF.t;
      // Online, the game keeps going for everyone else: no Restart (it would
      // restart this phone alone), and rounds stop waiting for this player.
      if (cur.config && cur.config.room && FF.Room && FF.Room.current()) {
        FF.Room.setAway(true);
        this._overlay({
          icon: 'pause',
          title: t('pausedOnline', 'You stepped out'),
          sub: t('pausedOnlineSub', 'The game carries on for the others. Rounds won’t wait for you until you come back.'),
          actions: [
            { label: t('backToGame', 'Back to the game'), primary: true, icon: 'play', onClick: function () { FF.GameFlow.resume(); } },
            { label: t('howToPlay', 'How to play'), icon: 'lightbulb', onClick: function () { FF.GameFlow.showRules(cur.def); } },
            { label: t('leaveGame', 'Leave game'), ghost: true, icon: 'close', onClick: function () { FF.GameFlow.exitToHome(); } },
            { label: t('leaveRoom', 'Leave room'), ghost: true, icon: 'sign-out', onClick: function () { FF.GameFlow.leaveRoom(); } }
          ]
        });
        return;
      }
      if (FF.Advance) FF.Advance.pauseAll();
      if (FF.GameLength) FF.GameLength.pause();
      if (cur.shell && cur.shell.timer && cur.shell.timer.isRunning()) cur.shell.timer.pause();
      this._overlay({
        icon: 'pause',
        title: t('paused', 'Paused'),
        sub: cur.def.name,
        actions: [
          { label: t('resume', 'Resume'), primary: true, icon: 'play', onClick: function () { FF.GameFlow.resume(); } },
          { label: t('howToPlay', 'How to play'), icon: 'lightbulb', onClick: function () { FF.GameFlow.showRules(cur.def); } },
          this._canRestart(cur) ? { label: t('restart', 'Restart'), icon: 'restart', onClick: function () { FF.GameFlow.restart(); } } : null,
          { label: t('exitGame', 'Exit game'), ghost: true, icon: 'close', onClick: function () { FF.GameFlow.exitToHome(); } }
        ].filter(Boolean)
      });
    },

    showRules: function (def) {
      const steps = def.howToPlay && def.howToPlay.length ? def.howToPlay : [];
      const ol = FF.ui.el('ol', { class: 'howto-list' });
      steps.forEach(function (s) { ol.appendChild(FF.ui.el('li', {}, String(s).replace(/^\s*\d+[.)]\s*/, ''))); });
      FF.UI.dialog({ title: FF.t('howToPlayName', 'How to play {name}', { name: def.name }), body: ol, actions: [{ label: FF.t('gotIt', 'Got it'), primary: true }] });
    },

    resume: function () {
      const overlay = FF.ui.$('.pause-overlay', FF.ui.$('#game-screen'));
      if (overlay) overlay.parentNode.removeChild(overlay);
      if (this.current && this.current.config && this.current.config.room && FF.Room && FF.Room.current()) {
        FF.Room.setAway(false);
      }
      if (this.current && this.current.shell && this.current.shell.timer) {
        // only resume if it was running before pause (best effort)
        if (!this.current.shell.timer.isFinished() && this.current.shell.timer.remaining > 0) this.current.shell.timer.resume();
      }
      if (FF.Advance) FF.Advance.resumeAll();
      if (FF.GameLength) FF.GameLength.resume();
    },

    restart: function () {
      if (FF.Advance) FF.Advance.cancelAll();
      const overlay = FF.ui.$('.pause-overlay', FF.ui.$('#game-screen'));
      if (overlay) overlay.parentNode.removeChild(overlay);
      const cur = this.current;
      if (!cur || !this._canRestart(cur)) return;
      FF.GameFlow.launch(cur.def.id, this._restartOverrides(cur));
    },

    // Shared "back" behaviour for the hardware/remote back key and the
    // browser back button while a game is on screen. A first press asks
    // to exit; a second press (dialog already open) means "keep playing".
    handleBack: function () {
      if (FF.QuizRun && FF.QuizRun.active()) { FF.QuizRun.askQuit(); return; }
      const screen = FF.ui.$('#game-screen');
      const overlay = screen && FF.ui.$('.pause-overlay', screen);
      if (overlay) this.resume();
      else this.confirmExit();
    },

    confirmExit: function () {
      const t = FF.t;
      const cur = this.current;
      // Local games pause while the question is open; room games keep
      // running because the round clock is shared with other devices.
      if (cur && !(cur.config && cur.config.room)) {
        if (FF.Advance) FF.Advance.pauseAll();
        if (FF.GameLength) FF.GameLength.pause();
        if (cur.shell && cur.shell.timer && cur.shell.timer.isRunning()) cur.shell.timer.pause();
      }
      this._overlay({
        icon: 'alert',
        title: t('leaveGameQ', 'Leave this game?'),
        sub: cur && cur.config && cur.config.celebration
          ? t('celLibLeaveBody', 'Your score is not sent. You go back to the party, and can press Play again while there is time.')
          : cur && cur.config && cur.config.challenge
          ? t('challengeLeaveBody', 'Leaving now ends the challenge with the points you have so far.')
          : t('progressLost', 'Scores from this game will not be saved.'),
        actions: [
          { label: t('keepPlaying', 'Keep playing'), primary: true, icon: 'play', onClick: function () { FF.GameFlow.resume(); } },
          { label: t('leaveGame', 'Leave game'), danger: true, icon: 'close', onClick: function () { FF.GameFlow.exitToHome(); } }
        ]
      });
    },

    close: function (view, params) {
      if (FF.Advance) FF.Advance.cancelAll();
      if (FF.GameLength) FF.GameLength.stop();
      // Leaving an online game early: stop following its rounds, and tell the
      // room so nobody's round waits for this player.
      const leaving = this.current;
      // Leaving a celebration's run before the end goes back to the party (Play is still there).
      if (leaving && leaving.config && leaving.config.celebration && !leaving.ended && FF.CelebrateLibraryRun) {
        if (FF.Random.unseed) FF.Random.unseed();
        FF.CelebrateLibraryRun.leave(leaving.config.celebration);
      }
      // A game's own timer must not run on (beeping, or ending the next game).
      if (leaving && leaving.shell && leaving.shell.timer && leaving.shell.timer.stop) leaving.shell.timer.stop();
      if (leaving && leaving.config && leaving.config.daily) {
        if (FF.Random.unseed) FF.Random.unseed();
        if (!leaving.ended && FF.Daily) {
          leaving.ended = true;
          const mineQ = this._myResult(FF.Scoring.results().results);
          if (leaving.config.dailyPast) FF.Daily.finishPast(leaving.config.daily, leaving.def.id, mineQ ? mineQ.points : 0);
          else FF.Daily.finish(leaving.config.daily, leaving.def.id, mineQ ? mineQ.points : 0);
        }
      }
      if (leaving && leaving.config && leaving.config.challengeSeed) {
        if (FF.Random.unseed) FF.Random.unseed();
        // Leaving a friend's challenge early: the points so far count.
        if (leaving.config.challenge && !leaving.ended && FF.Challenge) {
          leaving.ended = true;
          const mineX = this._myResult(FF.Scoring.results().results);
          FF.Challenge.finishRun(leaving, mineX ? mineX.points : 0, {});
          if (!view || view === 'home') { view = 'challenge'; params = { id: leaving.config.challenge.id }; }
        }
      }
      if (leaving && leaving.config && leaving.config.room && FF.Room && FF.Room.current()) {
        FF.Room.setAway(false);
        if (!leaving.roomEnding) FF.Room.markLeftGame(leaving.config.roomStartAt);
        if (FF.Race && FF.Race.running()) FF.Race.end();
      }
      const screen = FF.ui.$('#game-screen');
      if (screen) {
        screen.className = 'game-screen hidden';
        screen.style.removeProperty('--art');
        screen.style.removeProperty('--wash');
        screen.style.removeProperty('--card-color');
        FF.ui.clear(screen);
      }
      document.body.classList.remove('game-active');
      this.current = null;
      if (typeof FF.App !== 'undefined' && FF.App.onGameExit) FF.App.onGameExit();
      FF.Nav.go(view || 'home', params);
    },

    // Leave the room from inside a game (pause menu).
    leaveRoom: function () {
      if (FF.Voice) FF.Voice.leave();
      if (FF.Room && FF.Room.current()) {
        const cur = this.current;
        if (cur && cur.config && cur.config.room && !cur.roomEnding) FF.Room.markLeftGame(cur.config.roomStartAt);
        if (FF.Race && FF.Race.running()) FF.Race.end();
        FF.Room.leave();
        FF.Room.clearUrlCode();
      }
      this.close('online');
    },

    exitToHome: function () {
      const inRoom = !!(this.current && this.current.config && this.current.config.room &&
        FF.Room && FF.Room.current());
      this.close(inRoom ? 'online' : 'home');
    },

    toggleHost: function () {
      // The host panel was folded into the pause menu.
      this.pause();
    },

    fail: function (msg) {
      const screen = FF.ui.$('#game-screen');
      FF.ui.clear(screen);
      screen.className = 'game-screen';
      if (msg && window.console) console.error('[FamilyFun game error]', msg);
      const wrap = FF.ui.el('main', { class: 'results' });
      wrap.appendChild(FF.UI.emptyState({
        icon: 'alert',
        title: FF.t('oops', 'Something went wrong'),
        text: FF.t('oopsText', 'This game hit a problem and had to stop. Your other games are fine.'),
        action: { label: FF.t('backHome', 'Back to home'), icon: 'house', onClick: function () { FF.GameFlow.exitToHome(); } }
      }));
      screen.appendChild(wrap);
      FF.Nav.focusFirst(screen);
    }

  };

  /* ================= TV Display variation helper ================= */
  // Shared engine for "Display" variations: big content on the TV for the
  // whole group, no turns, no input, manual scoring, configurable duration.
  FF.Display = {
    // Resolve the display session length (seconds), with a fallback.
    seconds: function (api, fallback) {
      const s = api.config.displaySeconds;
      return (s && !isNaN(s) && s > 0) ? s : (fallback || 60);
    },

    // Auto-cycling card deck. opts: { title, tag, items, interval, render(item), label(item) }.
    deck: function (api, opts) {
      opts = opts || {};
      const items = opts.items || [];
      const root = api.shell.root;
      if (!items.length) { api.fail('No items to display.'); return; }

      const seconds = FF.Display.seconds(api, 120);
      const interval = opts.interval || 30;
      let order = [];
      let idx = 0;
      let ended = false;
      let cardTimer = null;

      function refill() { order = api.util.shuffle(items.slice()); }
      function appendInto(parent, node) {
        if (Array.isArray(node)) node.forEach(function (n) { if (n) parent.appendChild(n); });
        else if (node) parent.appendChild(node);
      }

      FF.ui.clear(root);
      api.shell.hideTimer();
      api.shell.setTitle(api.def.name);

      const wrap = FF.ui.div('dsp-wrap');
      wrap.appendChild(FF.ui.div('dsp-tag', opts.tag || FF.t('everyonePlays', 'Everyone plays')));
      wrap.appendChild(FF.ui.div('dsp-title', opts.title || api.def.name));

      const card = FF.ui.div('dsp-card');
      const counter = FF.ui.el('div', { class: 'dsp-counter', 'aria-live': 'polite' }, '');
      const timerEl = FF.ui.div('dsp-timer', FF.util.formatTime(seconds));
      wrap.appendChild(card);
      wrap.appendChild(counter);
      wrap.appendChild(timerEl);

      const actions = FF.ui.div('dsp-actions');
      actions.appendChild(FF.UI.button(FF.t('previous', 'Previous'), { class: 'btn-lg', icon: 'chevron-left', onClick: function () { shift(-1); resetCard(); } }));
      actions.appendChild(FF.UI.button(FF.t('next', 'Next'), { class: 'btn-lg', icon: 'chevron-right', onClick: function () { shift(1); resetCard(); } }));
      actions.appendChild(FF.UI.button(FF.t('finish', 'Finish'), { class: 'btn-lg btn-primary', icon: 'check', onClick: finish }));
      wrap.appendChild(actions);

      root.appendChild(wrap);

      function renderCard() {
        FF.ui.clear(card);
        if (!order.length) refill();
        const item = order[idx % order.length];
        appendInto(card, opts.render(item));
        if (opts.label) card.appendChild(FF.ui.div('dsp-label', opts.label(item)));
        counter.textContent = FF.t('cardOf', 'Card {n} of {total}', { n: (idx % order.length) + 1, total: order.length });
      }

      function shift(delta) {
        idx = (idx + delta + order.length) % order.length;
        renderCard();
      }

      function resetCard() {
        if (cardTimer) clearInterval(cardTimer);
        if (!interval || interval <= 0) return;
        cardTimer = setInterval(function () { shift(1); }, interval * 1000);
      }

      function finish() {
        if (ended) return;
        ended = true;
        if (cardTimer) clearInterval(cardTimer);
        api.shell.hideTimer();
        api.end({ title: FF.t('timesUp', 'Time\u2019s up!') });
      }

      refill();
      renderCard();
      resetCard();
      api.shell.setOnTick(function (rem) { timerEl.textContent = FF.util.formatTime(rem); });
      api.shell.setTimer(seconds, finish);
    }
  };

  /* ================= Game Night tournament ================= */
  FF.GameNight = {
    state: null,

    eligible: function () {
      return FF.Games.all().filter(function (g) { return g.category !== 'creative' || g.id === 'drawing'; });
    },

    buildSchedule: function (settings) {
      const pool = FF.Games.all().filter(function (g) {
        if (g.id === 'drawing') return false; // drawing is long/odd for tournaments by default
        return !FF.Access || FF.Access.canPlay(g.id);
      });
      const count = FF.util.clamp(settings.rounds || 5, 1, 12);
      const schedule = [];
      const used = {};
      const bag = FF.Random.Bag(pool.map(function (g) { return g.id; }));
      for (let i = 0; i < count; i++) {
        let id = bag.next();
        let guard = 0;
        while (used[id] && guard < 20) { id = bag.next(); guard++; }
        used[id] = true;
        schedule.push(id);
      }
      return schedule;
    },

    start: function (settings) {
      const players = FF.Players.get();
      const totals = {};
      players.forEach(function (p) { totals[p.id] = 0; });
      this.state = {
        settings: settings,
        schedule: this.buildSchedule(settings),
        index: 0,
        totals: totals,
        players: players
      };
      this.playNext();
    },

    playNext: function () {
      const s = this.state;
      if (!s) return;
      if (s.index >= s.schedule.length) { this.finish(); return; }
      const gameId = s.schedule[s.index];
      const total = s.schedule.length;
      FF.GameFlow.launch(gameId, {
        tournament: true,
        forceSolo: true,
        round: { index: s.index + 1, total: total },
        difficulty: s.settings.difficulty,
        length: 'quick',
        timer: s.settings.timer != null ? s.settings.timer : 20,
        onEnd: function (results) { FF.GameNight.onGameEnd(results); }
      });
    },

    onGameEnd: function (results) {
      const s = this.state;
      // The round's own end screen is skipped in a Game Night, so its new medals show as a banner.
      if (results.newMedals && results.newMedals.length && FF.MedalsUI && FF.MedalsUI.banner) FF.MedalsUI.banner(results.newMedals);
      const ranked = results.results || [];
      ranked.forEach(function (r) { if (r.id in s.totals) s.totals[r.id] += r.points; });
      s.index++;
      this.showRoundResults(ranked);
    },

    showRoundResults: function (roundRanked) {
      const screen = FF.ui.$('#game-screen');
      FF.ui.clear(screen);
      const s = this.state;

      screen.className = 'game-screen';
      const wrap = FF.ui.el('main', { class: 'results' });
      wrap.appendChild(resultBadge('game-controller', 'purple', 'results__banner'));
      wrap.appendChild(FF.ui.el('h1', { class: 'results__title' }, FF.t('roundComplete', 'Round {n} of {total} done', { n: s.index, total: s.schedule.length })));
      wrap.appendChild(FF.ui.el('p', { class: 'results__sub' }, FF.t('standings', 'Standings so far')));

      // overall standings
      const standings = s.players.slice().sort(function (a, b) { return (s.totals[b.id] || 0) - (s.totals[a.id] || 0); });
      const lb = FF.ui.el('ol', { class: 'results__leaderboard', style: { listStyle: 'none' } });
      standings.forEach(function (p, i) {
        const row = FF.ui.el('li', { class: 'results__row' + (i === 0 ? ' results__row--winner' : '') });
        row.appendChild(FF.ui.el('span', { class: 'results__rank' }, String(i + 1)));
        row.appendChild(FF.Players.avatarEl(p, 'results__avatar'));
        row.appendChild(FF.ui.el('span', { class: 'results__name' }, p.name));
        row.appendChild(FF.ui.el('span', { class: 'results__pts' }, FF.util.formatNumber(s.totals[p.id] || 0)));
        lb.appendChild(row);
      });
      wrap.appendChild(lb);

      const actions = FF.ui.div('results__actions');
      if (s.index < s.schedule.length) {
        actions.appendChild(FF.UI.button(FF.t('nextRound', 'Next round'), { class: 'btn-lg btn-primary', icon: 'play', onClick: function () { FF.Audio.play('roundStart'); FF.GameNight.playNext(); } }));
      } else {
        actions.appendChild(FF.UI.button(FF.t('finalResults', 'See the champion'), { class: 'btn-lg btn-primary', icon: 'trophy', onClick: function () { FF.GameNight.finish(); } }));
      }
      actions.appendChild(FF.UI.button(FF.t('endGameNight', 'End game night'), { class: 'btn-lg btn-ghost', icon: 'close', onClick: function () { FF.GameNight.confirmAbort(); } }));
      wrap.appendChild(actions);

      screen.appendChild(wrap);
      FF.Nav.focusFirst(screen);
    },

    finish: function () {
      const s = this.state;
      if (!s) return;
      const standings = s.players.slice().sort(function (a, b) { return (s.totals[b.id] || 0) - (s.totals[a.id] || 0); });

      // tie-breaker check
      if (standings.length > 1 && (s.totals[standings[0].id] || 0) === (s.totals[standings[1].id] || 0)) {
        this.tieBreak(standings[0], standings[1]);
        return;
      }

      const results = {
        title: FF.t('gameNightDone', 'Game night champion!'),
        results: standings.map(function (p) {
          return { id: p.id, name: p.name, avatar: p.avatar, photo: p.photo, color: p.color, points: s.totals[p.id] || 0 };
        }),
        winnerId: standings[0].id
      };
      results.newMedals = this._medals(results.results);
      this.state = null;
      FF.GameFlow.showResults(results);
    },

    // A finished Game Night: Game Night Champion when the account's own player ('me') wins it.
    _medals: function (rows) {
      if (!FF.Medals || !FF.Medals.recordGame) return [];
      try {
        return FF.Medals.recordGame({ gameId: 'gameNight', gameNight: true, at: Date.now(), results: rows, meId: 'me' }) || [];
      } catch (e) {
        if (window.console) console.error('[FF.Medals]', e);
        return [];
      }
    },

    tieBreak: function (a, b) {
      const screen = FF.ui.$('#game-screen');
      FF.ui.clear(screen);
      screen.className = 'game-screen';
      const wrap = FF.ui.el('main', { class: 'results' });
      wrap.appendChild(resultBadge('lightning', 'orange', 'results__banner'));
      wrap.appendChild(FF.ui.el('h1', { class: 'results__title' }, FF.t('tieBreaker', 'Tie breaker!')));
      wrap.appendChild(FF.ui.el('p', { class: 'results__sub' }, FF.t('versus', '{a} vs {b}', { a: a.name, b: b.name })));
      wrap.appendChild(FF.ui.el('p', { class: 'results__sub' }, FF.t('tieBreakRule', 'Quick Tap: the fastest reaction wins the crown.')));
      const tieActions = FF.ui.div('results__actions');
      tieActions.appendChild(FF.UI.button(FF.t('startTieBreak', 'Start the tie breaker'), { class: 'btn-lg btn-primary', icon: 'lightning', onClick: function () {
        FF.GameNight._tieWinner = null;
        FF.GameNight._tiePair = [a, b];
        FF.GameFlow.launch('quickTap', {
          skipIntro: true,
          mode: 'turn',
          tieBreak: true,
          onEnd: function (results) { FF.GameNight.tieBreakDone(results); }
        });
      } }));
      tieActions.appendChild(FF.UI.button(FF.t('endGameNight', 'End game night'), { class: 'btn-lg btn-ghost', icon: 'close', onClick: function () { FF.GameNight.confirmAbort(); } }));
      wrap.appendChild(tieActions);
      screen.appendChild(wrap);
      FF.Nav.focusFirst(screen);
    },

    tieBreakDone: function (results) {
      const winner = results.results[0];
      const s = this.state;
      const standings = s.players.slice().sort(function (a, b) { return (s.totals[b.id] || 0) - (s.totals[a.id] || 0); });
      // award tie-break winner one point to settle
      if (winner) s.totals[winner.id] = (s.totals[winner.id] || 0) + 1;
      this.state = null;
      // Sorted again: the tie-break point can move its winner up.
      const rows = standings.map(function (p) {
        return { id: p.id, name: p.name, avatar: p.avatar, photo: p.photo, color: p.color, points: s.totals[p.id] || 0 };
      }).sort(function (x, y) { return y.points - x.points; });
      FF.GameFlow.showResults({
        title: FF.t('gameNightDone', 'Game night champion!'),
        results: rows,
        newMedals: this._medals(rows)
      });
    },

    confirmAbort: function () {
      FF.UI.confirm({
        title: FF.t('endGameNightQ', 'End game night?'),
        body: FF.t('endGameNightBody', 'The tournament scores will be lost.'),
        confirmLabel: FF.t('endGameNight', 'End game night'),
        danger: true,
        onConfirm: function () { FF.GameNight.abort(); }
      });
    },

    abort: function () {
      this.state = null;
      FF.GameFlow.exitToHome();
    }
  };
})();
