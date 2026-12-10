/* Service controls: ping, restart and stop for the three services this server can see.
 *
 * GET  {base}/admin/services             -> the three services as this server measures them
 * POST {base}/admin/services/:s/ping     -> the probe that already exists, the same one the health page uses
 * POST {base}/admin/services/:s/restart  -> only when this server started the service
 * POST {base}/admin/services/:s/stop     -> only when this server started it, and only after a confirm
 *
 * Nothing is drawn when the API does not answer: no cards, no shell, no zero standing in for an
 * unknown. Every card carries the time its last probe answered, so a card that has gone quiet
 * reads as stale instead of as live. Stop and Restart re-probe before they fire, so the confirm
 * names the state just measured, not the state on screen.
 */
(function () {
  'use strict';

  var cfg = window.HYT_API_CONFIG || {};
  var BLOCK = document.getElementById('admin-services-block');
  var ROOT = document.getElementById('admin-services-health');

  var timer = null, ageTimer = null, busy = {};

  function base() { return cfg.baseUrl ? String(cfg.baseUrl).replace(/\/+$/, '') : ''; }

  function token() {
    var keys = ['hyt_token', 'auth_token', 'token'];
    for (var i = 0; i < keys.length; i++) {
      try { var v = localStorage.getItem(keys[i]) || sessionStorage.getItem(keys[i]); if (v) return v.replace(/^"|"$/g, ''); } catch (e) {}
    }
    try {
      var raw = localStorage.getItem('hyt_session_user') || sessionStorage.getItem('hyt_session_user');
      if (raw) { var s = JSON.parse(raw); if (s && (s.token || s.accessToken)) return s.token || s.accessToken; }
    } catch (e) {}
    return '';
  }

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function ago(iso) {
    if (!iso) return 'at an unknown time';
    var t = Date.parse(iso);
    if (!isFinite(t)) return 'at an unreadable time';
    var s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return s + (s === 1 ? ' second ago' : ' seconds ago');
    var m = Math.round(s / 60);
    if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
    var h = Math.round(m / 60);
    return h + (h === 1 ? ' hour ago' : ' hours ago');
  }

  function hide() {
    if (timer) { clearInterval(timer); timer = null; }
    if (ageTimer) { clearInterval(ageTimer); ageTimer = null; }
    ROOT.innerHTML = '';
    if (BLOCK) BLOCK.hidden = true;
  }

  function show() { if (BLOCK) BLOCK.hidden = false; }

  function stateOf(s) {
    if (s.connected) {
      return s.latencyMs === null || s.latencyMs === undefined
        ? 'Answering'
        : 'Answering in ' + s.latencyMs + ' ms';
    }
    return s.error ? 'Not answering: ' + esc(s.error) : 'Not answering';
  }

  /* the words Stop asks with: the state and time the server just measured, not the state on screen */
  function confirmText(service, s) {
    var measured = s
      ? (s.connected
        ? 'It answered ' + (s.latencyMs === null || s.latencyMs === undefined ? 'just now' : 'in ' + s.latencyMs + ' ms') + ', checked ' + ago(s.probedAt)
        : 'It was not answering when probed just now, checked ' + ago(s.probedAt))
      : 'Its state could not be measured';
    return 'Stop ' + service + '?\n\n' + measured + '.\n\nStopping takes it out of service until something starts it again. This server can restart it only because it started it.';
  }

  function card(s) {
    var down = !s.connected;
    var cls = 'hyt-svc-card' + (down ? ' is-down' : ' is-up');
    /* one sentence per fact: the controls line below already says what is possible */
    var reach = (s.service !== 'api' && s.managed)
      ? 'Started by this server' + (s.pid ? ' (pid ' + s.pid + ')' : '') + '.'
      : null;
    var a = s.lastAction;
    var actLine = a
      ? 'Last action: ' + esc(a.action) + ', ' + esc(a.outcome) + ', ' + ago(a.requested_at) + (a.requested_by_email ? ' by ' + esc(a.requested_by_email) : '') + '.'
      : 'No action recorded yet.';
    var controls;
    if (s.service === 'api') {
      controls = '<span class="hyt-svc-note">This process is the API, so it cannot restart itself.</span>';
    } else if (!s.managed) {
      controls = '<span class="hyt-svc-note">Out of reach: this server did not start it.</span>';
    } else {
      controls = ''
        + '<button type="button" class="btn btn-sm" data-act="ping" data-svc="' + esc(s.service) + '">Ping</button>'
        + '<button type="button" class="btn btn-sm" data-act="restart" data-svc="' + esc(s.service) + '">Restart</button>'
        + '<button type="button" class="btn btn-sm hyt-svc-stop" data-act="stop" data-svc="' + esc(s.service) + '">Stop</button>';
    }
    return ''
      + '<div class="' + cls + '" data-card="' + esc(s.service) + '">'
      +   '<div class="hyt-svc-head"><strong>' + esc(s.service) + '</strong>'
      +     '<span class="hyt-svc-state">' + stateOf(s) + '</span></div>'
      +   '<div class="hyt-svc-when">Checked <span data-age="' + esc(s.service) + '" data-probed="' + esc(s.probedAt || '') + '">' + ago(s.probedAt) + '</span></div>'
      +   (reach ? '<div class="hyt-svc-meta">' + esc(reach) + '</div>' : '')
      +   '<div class="hyt-svc-meta">' + actLine + '</div>'
      +   '<div class="hyt-svc-controls">' + controls + '</div>'
      + '</div>';
  }

  function render(payload) {
    var services = (payload && payload.services) || [];
    if (!services.length) { hide(); return; }
    show();
    ROOT.innerHTML = ''
      + '<div class="hyt-svc-grid">' + services.map(card).join('') + '</div>'
      + '<p class="text-muted" style="margin:.35rem 0 0;font-size:.8rem;">A card shows the time its last probe answered. If this page is open in another tab and something changes there, this card keeps its old time until it is measured again.</p>';
    if (!ageTimer) {
      ageTimer = setInterval(function () {
        var els = ROOT.querySelectorAll('[data-age]');
        for (var i = 0; i < els.length; i++) els[i].textContent = ago(els[i].getAttribute('data-probed'));
      }, 5000);
    }
  }

  function call(path, opts) {
    var h = { Authorization: 'Bearer ' + token() };
    if (opts && opts.body) h['Content-Type'] = 'application/json';
    return fetch(base() + path, {
      method: (opts && opts.method) || 'GET',
      headers: h,
      credentials: 'omit',
      body: opts && opts.body ? opts.body : undefined
    });
  }

  /* These cards measure the database and the api process, which only exist when the server runs in
     full mode. A lite server has no /admin/services route, so every console load took a 404 and hid
     the block anyway: a permanent 404 in the log teaches the next reader to ignore the log. Ask the
     server which mode it is in and do not make a call it has no route for. */
  var modePromise = null;
  function serverMode() {
    if (window.HYT_ADMIN_SERVER_MODE) return Promise.resolve(String(window.HYT_ADMIN_SERVER_MODE).toLowerCase());
    if (!modePromise) {
      modePromise = fetch(base() + '/health', { headers: { Accept: 'application/json' }, credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (h) { return String((h && h.mode) || '').toLowerCase(); })
        .catch(function () { return ''; });
    }
    return modePromise;
  }

  function load() {
    /* no backend behind this page: there is no mode to ask about, and the probe itself was one of
       the failed requests the static preview put in the console */
    if (window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === false) { hide(); return Promise.resolve(null); }
    return serverMode().then(function (mode) {
      if (mode !== 'full') { hide(); return null; }
      return call('/admin/services').then(function (r) {
        if (!r.ok) throw new Error('http ' + r.status);
        return r.json();
      }).then(function (p) { render(p); return p; })
        .catch(function () { hide(); return null; });
    });
  }

  function act(service, action) {
    if (busy[service]) return Promise.resolve();
    busy[service] = true;
    setDisabled(service, true);
    var path = '/admin/services/' + encodeURIComponent(service) + '/' + action;
    return call(path, { method: 'POST', body: '{}' })
      .then(function (r) { return r.json().then(function (b) { return { ok: r.ok, body: b }; }); })
      .then(function (res) {
        if (!res.ok) {
          window.alert(res.body && res.body.error ? res.body.error : 'The server refused that action.');
        }
        return load();
      })
      .catch(function () { hide(); return null; })
      .then(function (payload) { busy[service] = false; setDisabled(service, false); return payload; });
  }

  function setDisabled(service, off) {
    var btns = ROOT.querySelectorAll('[data-svc="' + service + '"]');
    for (var i = 0; i < btns.length; i++) btns[i].disabled = !!off;
  }

  /* Re-probe, then ask. The confirm names the state the server just measured. */
  function stopWithConfirm(service) {
    return act(service, 'ping').then(function (payload) {
      var s = payload && payload.services ? payload.services.filter(function (x) { return x.service === service; })[0] : null;
      if (!window.confirm(confirmText(service, s))) return;
      return act(service, 'stop');
    });
  }

  function restartWithProbe(service) {
    return act(service, 'ping').then(function () { return act(service, 'restart'); });
  }

  if (ROOT) ROOT.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || b.disabled) return;
    var service = b.getAttribute('data-svc'), action = b.getAttribute('data-act');
    if (action === 'stop') stopWithConfirm(service);
    else if (action === 'restart') restartWithProbe(service);
    else act(service, 'ping');
  });

  /* the card text is exported so a test can assert it without a browser */
  window.HYTServiceCards = { esc: esc, ago: ago, stateOf: stateOf, card: card, confirmText: confirmText };
  if (!ROOT) return;

  load();
  timer = setInterval(function () { if (!document.hidden) load(); }, 20000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
