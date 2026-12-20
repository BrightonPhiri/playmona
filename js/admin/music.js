/* ============================================================
   PLAYMONA — admin/music.js
   The Music page (Content > Music): the songs players can pick
   in the app's Music panel.
   - Add songs: choose or drop MP3/M4A/OGG files, name each one,
     say if it is a song with lyrics or a beat, upload them all.
     Files go up in 512 KB pieces, so big songs get through.
   - The list: play order, rename, song or beat, listen, remove.
     Every change is saved at once.
   Data comes from the PlayMona server (api/lib/Music.php) via
   FF.Billing.api / FF.Billing.upload. Players get the new list
   the next time they open PlayMona.
   ============================================================ */
window.FF = window.FF || {};

(function () {
  'use strict';

  var K = function () { return FF.AdminKit; };
  var B = function () { return FF.Billing; };
  function el(tag, attrs, kids) { return FF.ui.el(tag, attrs, kids); }
  function icon(name) { return FF.Icons.icon(name); }

  var PIECE = 512 * 1024;
  var BIG = 6 * 1024 * 1024;   // above this, suggest a smaller copy
  var KINDS = [{ value: 'song', label: 'Song (lyrics)' }, { value: 'beat', label: 'Beat' }];
  var state = { tracks: [], maxBytes: 20 * 1024 * 1024, maxTracks: 60, queue: [], saving: Promise.resolve() };
  var preview = { audio: null, id: null };

  function mb(bytes) { return (bytes / (1024 * 1024)).toFixed(1) + ' MB'; }
  function clock(secs) {
    if (!isFinite(secs) || secs <= 0) return '';
    var s = Math.round(secs);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function errorToast(e) { FF.UI.toast((e && e.message) || 'Not saved. Check the connection and try again.', { type: 'error' }); }

  // "Game_Night (2).mp3" -> "Game Night"
  function titleFromFile(name) {
    var t = String(name).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[_]+/g, ' ').replace(/\s*\(\d+\)\s*$/, '').replace(/\s+/g, ' ').trim();
    return t.slice(0, 60) || 'New song';
  }
  function kindFromFile(name) { return /instrumental|beat|loop/i.test(name) ? 'beat' : 'song'; }
  function isSongFile(f) { return /\.(mp3|m4a|ogg)$/i.test(f.name) || /^audio\/(mpeg|mp3|mp4|x-m4a|aac|ogg)$/.test(f.type); }

  /* ---------- Listening in the portal ---------- */
  function stopPreview() {
    if (preview.audio) preview.audio.pause();
    preview.id = null;
    FF.ui.$$('.amusic-play.is-playing').forEach(function (b) { setPlayButton(b, false); });
  }
  function setPlayButton(b, playing) {
    b.classList.toggle('is-playing', playing);
    FF.ui.clear(b);
    b.appendChild(icon(playing ? 'pause' : 'play'));
    b.setAttribute('aria-label', (playing ? 'Stop ' : 'Listen to ') + b.getAttribute('data-title'));
  }
  function playButton(track) {
    var b = el('button', { type: 'button', class: 'btn btn-sm btn-ghost amusic-play', 'data-title': track.title });
    setPlayButton(b, preview.id === track.id);
    b.addEventListener('click', function () {
      if (preview.id === track.id) { stopPreview(); return; }
      stopPreview();
      if (!preview.audio) {
        preview.audio = new Audio();
        preview.audio.addEventListener('ended', stopPreview);
      }
      // Built-in songs are relative (assets/music/...); the portal is at /admin, so add the slash.
      preview.audio.src = track.src.charAt(0) === '/' ? track.src : '/' + track.src;
      preview.id = track.id;
      setPlayButton(b, true);
      preview.audio.play().catch(function () { stopPreview(); FF.UI.toast('This song could not be played.', { type: 'error' }); });
    });
    return b;
  }

  /* ---------- Saving the list ---------- */
  // Saves run one after another, so quick changes never cross.
  function save(tracks, after) {
    state.saving = state.saving.then(function () {
      return B().api('POST', '/admin/music/save', {
        tracks: tracks.map(function (t) { return { id: t.id, title: t.title, kind: t.kind }; })
      }).then(function (data) {
        state.tracks = data.tracks || [];
        K().saved();
        if (after) after();
      }, function (e) { errorToast(e); if (after) after(); });
    });
    return state.saving;
  }

  /* ---------- The song list ---------- */
  function drawList(box) {
    FF.ui.clear(box);
    var tracks = state.tracks;
    var c = K().card('Songs (' + tracks.length + ')', 'Players hear these in this order, and the list repeats. Changes reach players the next time they open PlayMona.');
    box.appendChild(c);
    if (!tracks.length) {
      c.appendChild(FF.UI.emptyState({ icon: 'music', title: 'No songs', text: 'Players have no music until you add a song above.' }));
      return;
    }
    var list = el('ol', { class: 'amusic-list' });
    tracks.forEach(function (t, i) {
      var li = el('li', { class: 'amusic-row' });
      li.appendChild(el('span', { class: 'amusic-row__n', 'aria-hidden': 'true' }, String(i + 1)));
      li.appendChild(playButton(t));

      var main = el('div', { class: 'amusic-row__main' });
      var nameId = FF.UI.uid('amusic');
      var name = el('input', { id: nameId, type: 'text', class: 'input amusic-row__name', value: t.title, maxlength: 60, 'aria-label': 'Name of song ' + (i + 1) });
      name.addEventListener('change', function () {
        var v = name.value.replace(/\s+/g, ' ').trim();
        if (!v) { name.value = t.title; FF.UI.toast('Give the song a name.', { type: 'error' }); return; }
        if (v === t.title) return;
        var next = tracks.map(function (x) { return x.id === t.id ? Object.assign({}, x, { title: v }) : x; });
        save(next, function () { drawList(box); });
      });
      name.addEventListener('keydown', function (e) { if (e.key === 'Enter') name.blur(); });
      main.appendChild(name);
      var info = el('span', { class: 'amusic-row__info' });
      var bits = [];
      if (t.bytes) bits.push(mb(t.bytes));
      if (t.added) bits.push('added ' + K().ago(t.added));
      if (!/^\/uploads\//.test(t.src)) bits.push('comes with the site');
      info.textContent = bits.join(' · ');
      main.appendChild(info);
      li.appendChild(main);

      var kind = el('select', { class: 'input admin-select amusic-row__kind', 'aria-label': 'Kind of song ' + (i + 1) });
      KINDS.forEach(function (k) {
        var o = el('option', { value: k.value }, k.label);
        if (k.value === t.kind) o.selected = true;
        kind.appendChild(o);
      });
      kind.addEventListener('change', function () {
        var next = tracks.map(function (x) { return x.id === t.id ? Object.assign({}, x, { kind: kind.value }) : x; });
        save(next, function () { drawList(box); });
      });

      var tools = el('div', { class: 'amusic-row__tools' });
      tools.appendChild(kind);
      function move(by) {
        var next = tracks.slice();
        var j = i + by;
        next[i] = tracks[j]; next[j] = t;
        save(next, function () {
          drawList(box);
          // Keep the keyboard on the moved song (the other arrow once it reaches the top or bottom).
          var again = box.querySelector('[data-move="' + t.id + (by < 0 ? 'u' : 'd') + '"]');
          if (again && again.disabled) again = box.querySelector('[data-move="' + t.id + (by < 0 ? 'd' : 'u') + '"]');
          if (again && !again.disabled) again.focus();
        });
      }
      var up = el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'aria-label': 'Move ' + t.title + ' up', 'data-move': t.id + 'u' });
      up.appendChild(icon('arrow-up'));
      up.disabled = i === 0;
      up.addEventListener('click', function () { move(-1); });
      var down = el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'aria-label': 'Move ' + t.title + ' down', 'data-move': t.id + 'd' });
      down.appendChild(icon('arrow-down'));
      down.disabled = i === tracks.length - 1;
      down.addEventListener('click', function () { move(1); });
      var del = el('button', { type: 'button', class: 'btn btn-sm btn-ghost amusic-row__del', 'aria-label': 'Remove ' + t.title });
      del.appendChild(icon('trash'));
      del.addEventListener('click', function () {
        var uploaded = /^\/uploads\//.test(t.src);
        FF.UI.confirm({
          title: 'Remove “' + t.title + '”?',
          body: uploaded
            ? 'Players stop hearing it, and the file is deleted from the server. To bring it back, upload it again.'
            : 'Players stop hearing it. It comes with the site, so it stays in the code but is left off the list.',
          confirmLabel: 'Remove song', danger: true,
          onConfirm: function () {
            if (preview.id === t.id) stopPreview();
            save(tracks.filter(function (x) { return x.id !== t.id; }), function () { drawList(box); });
          }
        });
      });
      tools.appendChild(up);
      tools.appendChild(down);
      tools.appendChild(del);
      li.appendChild(tools);
      list.appendChild(li);
    });
    c.appendChild(list);
  }

  /* ---------- Adding songs ---------- */
  function uploadOne(item, onProgress) {
    var file = item.file;
    var upload = '';
    while (upload.length < 16) upload += Math.random().toString(36).slice(2);
    upload = upload.slice(0, 16);
    var piece = Math.min(PIECE, state.pieceBytes || PIECE);
    function send(at, tries) {
      if (at >= file.size) return Promise.resolve();
      var end = Math.min(file.size, at + piece);
      return B().upload('/admin/music/piece?upload=' + upload + '&offset=' + at, file.slice(at, end)).then(function () {
        onProgress(end / file.size);
        return send(end, 0);
      }, function (e) {
        // A dropped connection: try that piece again (twice). A refusal from the server is final.
        if (tries < 2 && !(e && e.status >= 400 && e.status < 500)) {
          return new Promise(function (r) { setTimeout(r, 1500); }).then(function () { return send(at, tries + 1); });
        }
        throw e;
      });
    }
    return send(0, 0).then(function () {
      return B().api('POST', '/admin/music/add', { upload: upload, title: item.title, kind: item.kind });
    });
  }

  function drawAdd(box, listBox) {
    FF.ui.clear(box);
    var c = K().card('Add songs', 'MP3, M4A or OGG, up to ' + Math.round(state.maxBytes / (1024 * 1024)) + ' MB each. Songs from Suno download as MP3. New songs go to the end of the list.');
    box.appendChild(c);

    var inputId = FF.UI.uid('amusic-file');
    var input = el('input', { id: inputId, type: 'file', accept: '.mp3,.m4a,.ogg,audio/mpeg,audio/mp4,audio/ogg', multiple: true, class: 'amusic-drop__input' });
    var drop = el('label', { class: 'amusic-drop', for: inputId });
    var dropIcon = el('span', { class: 'amusic-drop__icon', 'aria-hidden': 'true' });
    dropIcon.appendChild(icon('music'));
    drop.appendChild(dropIcon);
    drop.appendChild(el('strong', {}, 'Choose songs'));
    drop.appendChild(el('span', { class: 'amusic-drop__hint' }, 'or drop them here. You can pick several at once.'));
    c.appendChild(input);
    c.appendChild(drop);

    var queue = el('ul', { class: 'amusic-queue' });
    c.appendChild(queue);
    var go = FF.UI.button('Upload', { class: 'btn-primary', icon: 'plus' });
    var actions = el('div', { class: 'amusic-actions' }, [go]);
    c.appendChild(actions);

    function pending() { return state.queue.filter(function (q) { return q.status !== 'done'; }); }
    function drawQueue() {
      FF.ui.clear(queue);
      state.queue.forEach(function (q) {
        var li = el('li', { class: 'amusic-q' + (q.status ? ' is-' + q.status : '') });
        var name = el('input', { type: 'text', class: 'input amusic-q__name', value: q.title, maxlength: 60, 'aria-label': 'Name for ' + q.file.name });
        name.disabled = !!q.status && q.status !== 'error';
        name.addEventListener('input', function () { q.title = name.value; });
        var seg = FF.UI.segmented({ label: 'Kind of song', compact: true, value: q.kind, options: KINDS, onChange: function (v) { q.kind = v; } });
        var meta = el('span', { class: 'amusic-q__meta' }, [q.file.name + ' · ' + mb(q.file.size) + (q.duration ? ' · ' + clock(q.duration) : '')]);
        if (q.file.size > BIG) meta.appendChild(el('span', { class: 'amusic-q__big' }, ' · Big file: players on phone data download all of it. A smaller copy (96 kbps) sounds the same in a game.'));
        var bar = el('progress', { class: 'amusic-q__bar', max: 100, value: Math.round((q.progress || 0) * 100), 'aria-label': 'Upload of ' + q.title });
        var status = el('span', { class: 'amusic-q__status', 'aria-live': 'polite' },
          q.status === 'done' ? 'Added' : q.status === 'sending' ? 'Uploading… ' + Math.round((q.progress || 0) * 100) + '%' : q.status === 'error' ? q.error : '');
        var x = el('button', { type: 'button', class: 'btn btn-sm btn-ghost', 'aria-label': 'Take ' + q.file.name + ' off' });
        x.appendChild(icon('x'));
        x.disabled = q.status === 'sending';
        x.addEventListener('click', function () {
          state.queue = state.queue.filter(function (o) { return o !== q; });
          drawQueue();
        });
        var top = el('div', { class: 'amusic-q__top' }, [name, x]);
        li.appendChild(top);
        li.appendChild(meta);
        if (!q.status || q.status === 'error') li.appendChild(seg);
        if (q.status === 'sending' || q.status === 'done') li.appendChild(bar);
        if (q.status) li.appendChild(status);
        q.redraw = function () {
          bar.value = Math.round((q.progress || 0) * 100);
          status.textContent = 'Uploading… ' + Math.round((q.progress || 0) * 100) + '%';
        };
        queue.appendChild(li);
      });
      var n = pending().length;
      go.lastChild.textContent = n === 1 ? 'Upload 1 song' : 'Upload ' + n + ' songs';
      actions.hidden = !n;
    }

    function addFiles(files) {
      var bad = [];
      Array.prototype.forEach.call(files, function (f) {
        if (!isSongFile(f)) { bad.push(f.name + ' is not an MP3, M4A or OGG file'); return; }
        if (f.size > state.maxBytes) { bad.push(f.name + ' is over ' + Math.round(state.maxBytes / (1024 * 1024)) + ' MB'); return; }
        var q = { file: f, title: titleFromFile(f.name), kind: kindFromFile(f.name) };
        state.queue.push(q);
        // How long it is, from the file itself.
        try {
          var url = URL.createObjectURL(f);
          var a = new Audio();
          a.preload = 'metadata';
          a.addEventListener('loadedmetadata', function () { q.duration = a.duration; URL.revokeObjectURL(url); if (!q.status) drawQueue(); }, { once: true });
          a.addEventListener('error', function () { URL.revokeObjectURL(url); }, { once: true });
          a.src = url;
        } catch (e) {}
      });
      if (bad.length) FF.UI.toast(bad.join('. ') + '.', { type: 'error' });
      drawQueue();
    }

    input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function () { drop.classList.remove('is-over'); });
    });
    drop.addEventListener('drop', function (e) {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files);
    });

    go.addEventListener('click', function () {
      var todo = pending();
      var room = state.maxTracks - state.tracks.length;
      if (todo.length > room) { FF.UI.toast('The list holds ' + state.maxTracks + ' songs. Remove some first.', { type: 'error' }); return; }
      for (var i = 0; i < todo.length; i++) {
        todo[i].title = todo[i].title.replace(/\s+/g, ' ').trim();
        if (!todo[i].title) { FF.UI.toast('Give every song a name.', { type: 'error' }); return; }
      }
      FF.UI.busy(go, true);
      var done = 0;
      todo.reduce(function (chain, q) {
        return chain.then(function () {
          q.status = 'sending'; q.progress = 0; q.error = '';
          drawQueue();
          return uploadOne(q, function (p) { q.progress = p; if (q.redraw) q.redraw(); }).then(function (data) {
            q.status = 'done'; q.progress = 1; done++;
            state.tracks = data.tracks || state.tracks;
            drawQueue();
            drawList(listBox);
          }, function (e) {
            q.status = 'error';
            q.error = (e && e.message) || 'The upload stopped. Check the connection and try again.';
            drawQueue();
          });
        });
      }, Promise.resolve()).then(function () {
        FF.UI.busy(go, false);
        state.queue = state.queue.filter(function (q) { return q.status !== 'done'; });
        drawQueue();
        if (done) FF.UI.toast(done === 1 ? 'Song added' : done + ' songs added');
      });
    });

    drawQueue();
  }

  function music(main) {
    main.appendChild(K().head('Music', 'The songs players can pick in the Music panel. Music is off until a player turns it on, and it goes quieter during games.'));
    if (!B().available() || FF.AdminData.mode() !== 'firebase') {
      main.appendChild(el('p', { class: 'notice notice--info' }, 'Songs are kept on the PlayMona server, so this page only works on playmona.com, not with device-only test accounts.'));
      return;
    }
    var addBox = el('div', {});
    var listBox = el('div', {});
    var stack = el('div', { class: 'admin-stack' }, [addBox, listBox]);
    main.appendChild(stack);
    K().loading(listBox);
    B().api('GET', '/admin/music').then(function (data) {
      state.tracks = data.tracks || [];
      if (data.maxBytes) state.maxBytes = data.maxBytes;
      if (data.maxTracks) state.maxTracks = data.maxTracks;
      if (data.pieceBytes) state.pieceBytes = data.pieceBytes;
      state.queue = [];
      drawAdd(addBox, listBox);
      drawList(listBox);
    }, function (e) { K().failed(listBox, e); });
  }

  // Leaving the page stops a song being listened to.
  window.addEventListener('hashchange', function () { if (preview.id) stopPreview(); });

  FF.AdminPages.music = function (main) {
    stopPreview();
    music(main);
  };
})();
