/* What a server-backed surface says when there is no server.
 *
 * api-config.js is the one switch: HYT_API_CONFIG.useServer is true only when the page
 * was pointed at a backend (?api=... in the URL, or a stored hytApiBase). Everywhere
 * else the site is a static preview, and a surface that needs the API says so instead
 * of pretending: nothing here writes a token, a save or an application.
 *
 * One helper, one sentence, so the same situation reads the same way on every page:
 *
 *   message('Saving a course')
 *   -> Saving a course needs the API: this is the static preview, with no server
 *      behind it, so nothing was sent or saved. To use it, run the backend locally
 *      (docs/run-locally.md: PORT=3000 npm start) and open the site from it at
 *      http://localhost:3000, or point this preview at a local API with
 *      ?api=http://localhost:3000.
 *
 * notice(what)  a banner at the top of a page that still works (catalogue, details,
 *               providers, search, roadmap): says what needs the API before a visitor
 *               starts a flow. Dismissible for the session.
 * gate(what)    a whole-page panel for an account surface (sign in, student dashboard,
 *               employer workspace, admin console): the page itself is not usable
 *               without the API, so it says so instead of showing empty screens.
 * say(what)     the same sentence as a short-lived toast, for an action pressed on a
 *               page that is otherwise usable.
 */
(function (window, document) {
  'use strict';

  var DOC = 'docs/run-locally.md';
  var COMMAND = 'PORT=3000 npm start';
  var API_ORIGIN = 'http://localhost:3000';
  /* Both routes, because they fail in different places. Opening the site from the backend is the
     one that works from anywhere; pointing the page at a local API with ?api= is the one that
     works when the page is already open locally. A page served from a remote host cannot reach a
     loopback API at all (Chrome refuses it as Private Network Access), so the second route is
     named as an option rather than as the way. */
  var HOW = 'and open the site from it at ' + API_ORIGIN + ', or point this preview at a local API with'
    + ' ?api=' + API_ORIGIN + '.';
  var DISMISS_KEY = 'hyt_api_notice_dismissed';
  var STYLE_ID = 'hyt-api-required-style';
  var gated = false;

  function off() {
    return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
  }

  /* The sentence every surface uses. `what` names what the feature does. */
  function message(what) {
    return String(what || 'This feature') + ' needs the API: this is the static preview, with no server behind it,'
      + ' so nothing was sent or saved. To use it, run the backend locally ('
      + DOC + ': ' + COMMAND + ') ' + HOW;
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#hyt-api-notice{position:relative;z-index:9000;display:flex;gap:.9rem;align-items:flex-start;',
      'justify-content:space-between;padding:.7rem 1rem;background:#0f172a;color:#e8eefc;',
      'border-bottom:1px solid rgba(148,163,184,.45);font-family:inherit;}',
      '#hyt-api-notice .hyt-api-notice-body{max-width:78ch;}',
      '#hyt-api-notice .hyt-api-notice-tag{display:inline-block;margin:0 .55rem 0 0;padding:.1rem .45rem;',
      'border-radius:999px;background:#facc15;color:#1e293b;font-size:.7rem;font-weight:800;',
      'letter-spacing:.04em;text-transform:uppercase;vertical-align:.05rem;}',
      '#hyt-api-notice .hyt-api-notice-text{display:inline;margin:0;font-size:.85rem;line-height:1.5;}',
      '#hyt-api-notice .hyt-api-notice-close{flex:0 0 auto;background:none;border:1px solid rgba(226,232,240,.4);',
      'color:#e8eefc;border-radius:8px;width:28px;height:28px;font-size:1rem;line-height:1;cursor:pointer;}',
      '#hyt-api-notice .hyt-api-notice-close:hover{background:rgba(226,232,240,.15);}',
      'body.hyt-api-gated > *:not(#hyt-api-gate){display:none !important;}',
      '#hyt-api-gate{min-height:100vh;display:flex;align-items:center;justify-content:center;',
      'padding:clamp(1.25rem,4vw,3rem);background:var(--color-background,#0b1220);}',
      '#hyt-api-gate .hyt-api-gate-card{max-width:640px;width:100%;padding:clamp(1.4rem,3vw,2.25rem);',
      'border-radius:18px;border:1px solid var(--color-border,#26324a);',
      'background:var(--color-card,#111a2e);color:var(--color-foreground,#e8eefc);',
      'box-shadow:0 18px 50px rgba(2,6,23,.35);font-family:inherit;}',
      '#hyt-api-gate .hyt-api-gate-tag{display:inline-block;margin:0 0 .7rem;padding:.15rem .55rem;border-radius:999px;',
      'background:#facc15;color:#1e293b;font-size:.72rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;}',
      '#hyt-api-gate .hyt-api-gate-title{margin:0 0 .7rem;font-size:clamp(1.25rem,2.4vw,1.6rem);line-height:1.25;}',
      '#hyt-api-gate .hyt-api-gate-text{margin:0 0 .9rem;font-size:.98rem;line-height:1.6;}',
      '#hyt-api-gate .hyt-api-gate-note{margin:0 0 1.2rem;font-size:.9rem;line-height:1.55;opacity:.82;}',
      '#hyt-api-gate .hyt-api-gate-link{display:inline-block;padding:.6rem 1.1rem;border-radius:10px;',
      'background:#2563eb;color:#fff;font-weight:700;text-decoration:none;}',
      '#hyt-api-say{position:fixed;left:50%;bottom:1.4rem;transform:translateX(-50%);z-index:9500;',
      'max-width:min(680px,calc(100vw - 2rem));padding:.8rem 1rem;border-radius:12px;background:#0f172a;',
      'color:#e8eefc;border:1px solid rgba(148,163,184,.5);box-shadow:0 12px 30px rgba(2,6,23,.4);',
      'font-size:.88rem;line-height:1.5;}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  /* Called from the first line of an account page's body: the page is about to be
     replaced by the gate, so it stays invisible instead of flashing a form that cannot
     be used. With the API on, nothing happens. */
  function pendingGate() {
    if (!off()) return false;
    var style = document.createElement('style');
    style.id = 'hyt-api-pending-style';
    style.textContent = 'html.hyt-api-pending body{visibility:hidden !important;}';
    (document.head || document.documentElement).appendChild(style);
    document.documentElement.classList.add('hyt-api-pending');
    return true;
  }

  function whenBody(fn) {
    if (document.body) fn();
    else document.addEventListener('DOMContentLoaded', function () { fn(); }, { once: true });
  }

  function dismissed() {
    try { return window.sessionStorage.getItem(DISMISS_KEY) === '1'; } catch (e) { return false; }
  }

  function rememberDismissed() {
    try { window.sessionStorage.setItem(DISMISS_KEY, '1'); } catch (e) { /* storage blocked */ }
  }

  /* A banner at the top of a page that still works without the API. */
  function notice(what) {
    if (!off() || dismissed()) return null;
    var bar = null;
    whenBody(function () {
      if (document.getElementById('hyt-api-notice')) return;
      injectStyles();
      bar = document.createElement('section');
      bar.id = 'hyt-api-notice';
      bar.className = 'hyt-api-notice';
      bar.setAttribute('role', 'status');

      var body = document.createElement('div');
      body.className = 'hyt-api-notice-body';
      var tag = document.createElement('span');
      tag.className = 'hyt-api-notice-tag';
      tag.textContent = 'Static preview';
      var text = document.createElement('p');
      text.className = 'hyt-api-notice-text';
      text.textContent = message(what);
      body.append(tag, text);

      var close = document.createElement('button');
      close.type = 'button';
      close.className = 'hyt-api-notice-close';
      close.setAttribute('aria-label', 'Dismiss this notice');
      close.textContent = '\u00d7';
      close.addEventListener('click', function () {
        rememberDismissed();
        bar.remove();
      });

      bar.append(body, close);
      document.body.insertBefore(bar, document.body.firstChild);
    });
    return bar;
  }

  /* A whole-page panel for a surface that cannot work at all without the API. */
  function gate(what) {
    gated = true;
    whenBody(function () {
      if (document.getElementById('hyt-api-gate')) return;
      injectStyles();
      var html = document.documentElement;
      html.classList.remove('hyt-auth-pending', 'hyt-api-pending');
      var pending = document.getElementById('hyt-auth-pending-style');
      if (pending) pending.remove();
      var apiPending = document.getElementById('hyt-api-pending-style');
      if (apiPending) apiPending.remove();
      document.body.classList.add('hyt-api-gated');

      var panel = document.createElement('main');
      panel.id = 'hyt-api-gate';
      panel.className = 'hyt-api-gate';

      var card = document.createElement('div');
      card.className = 'hyt-api-gate-card';

      var tag = document.createElement('p');
      tag.className = 'hyt-api-gate-tag';
      tag.textContent = 'Static preview';

      var title = document.createElement('h1');
      title.className = 'hyt-api-gate-title';
      title.textContent = String(what || 'This page');

      var text = document.createElement('p');
      text.className = 'hyt-api-gate-text';
      text.textContent = message(what);

      var note = document.createElement('p');
      note.className = 'hyt-api-gate-note';
      note.textContent = 'Courses, internships, jobs, provider pages, the roadmap and both themes still work here.';

      var home = document.createElement('a');
      home.className = 'hyt-api-gate-link';
      home.href = /\/pages\/[^/]*$/.test(window.location.pathname) ? '../index.html' : 'index.html';
      home.textContent = 'Browse the catalogue';

      card.append(tag, title, text, note, home);
      panel.appendChild(card);
      document.body.appendChild(panel);
    });
    return true;
  }

  /* The same sentence, shown briefly after an action that the API is needed for. */
  function say(what) {
    whenBody(function () {
      injectStyles();
      var old = document.getElementById('hyt-api-say');
      if (old) old.remove();
      var box = document.createElement('div');
      box.id = 'hyt-api-say';
      box.className = 'hyt-api-say';
      box.setAttribute('role', 'status');
      box.textContent = message(what);
      document.body.appendChild(box);
      window.setTimeout(function () {
        if (box.parentElement) box.remove();
      }, 12000);
    });
    return true;
  }

  /* A line for a control whose change really is kept in this browser: it says so. */
  function note(text) {
    var p = document.createElement('p');
    p.className = 'hyt-api-local-note';
    p.style.cssText = 'margin:.55rem 0 0;font-size:.82rem;line-height:1.5;color:#b45309;';
    p.textContent = text;
    return p;
  }

  window.HYT_API_REQUIRED = {
    off: off,
    message: message,
    notice: notice,
    gate: gate,
    pendingGate: pendingGate,
    say: say,
    note: note,
    blocked: function () { return gated; }
  };
})(window, document);
