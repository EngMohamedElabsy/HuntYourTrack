/* What a server-backed surface says when there is no server.
 *
 * api-config.js is the one switch: HYT_API_CONFIG.useServer is true only when the page
 * was pointed at a backend (?api=... in the URL, or a stored hytApiBase). Everywhere
 * else the site is the static build, and one of two things is true:
 *
 *   local-api.js can keep a session in this browser (it can, unless storage is blocked),
 *   so signing in, saving and applying really work and really are kept, on this device
 *   only. notice() then says so in one line, and nothing on the page claims a server.
 *
 *   it cannot, and a surface that needs the API says so instead of pretending: nothing
 *   here writes a token, a save or an application.
 *
 * One helper, one sentence, so the same situation reads the same way on every page:
 *
 *   message('Saving a course')
 *   -> Saving a course is not available here.
 *      Nothing was sent or saved.
 *
 * That sentence names what the control does and what happened. It never names an endpoint,
 * never prints a status code, and never tells the reader to run a server or open a port: a
 * reader who pressed Save is asking what happened. The way to run the real thing lives in the
 * notice's Details disclosure, which is where a reader goes when that is the question.
 *
 * notice(what)  a banner at the top of a page that still works (catalog, details,
 *               providers, search, roadmap): says what this page is before a visitor
 *               starts a flow. Dismissible for the session.
 * gate(what)    a whole-page panel for a surface that has nothing to show without the API
 *               (sign in). The account surfaces no longer use it: they render the shipped
 *               export in read-only mode, which readOnly() below owns.
 * readOnly()    one quiet line at the top of an account surface that renders the shipped
 *               export, and the short reason a disabled write control carries. The page is
 *               shown, nothing is written, and no handler claims a write that did not happen.
 * say(what)     the same sentence as a short-lived toast, for an action pressed on a
 *               page that is otherwise usable.
 */
(function (window, document) {
  'use strict';

  var API_ORIGIN = 'http://localhost:3000';
  /* Both routes, because they fail in different places. Opening the site from the backend is the
     one that works from anywhere; pointing the page at a local API with ?api= is the one that
     works when the page is already open locally. A page served from a remote host cannot reach a
     loopback API at all (Chrome refuses it as Private Network Access), so the second route is
     named as an option rather than as the way. */
  /* The route to the real thing lives in ONE place: the Details disclosure of the notice. A
     refusal sentence never carries it - a reader who pressed Save is asking what happened, not
     how to run a server - so message() below is a plain statement and nothing else. */
  var HOW_TO_RUN = 'To use the full version, run the backend as the README describes (npm start)'
    + ' and open the site from it at ' + API_ORIGIN + '.';
  var DISMISS_KEY = 'hyt_api_notice_dismissed';
  var STYLE_ID = 'hyt-api-required-style';
  var gated = false;

  /* One line for the static host, and one for the demo session that now runs on it. They say
     different things because they are different situations: the first has no account at all,
     the second has a real account kept in this browser. */
  var STATIC_LINE = 'Nothing is saved here - this browser is not keeping a session.';
  /* The strip's line for a page the app served and whose API did not answer. Short enough to sit in
     one row; the address it tried and the retry live in the Details paragraph. */
  var DOWN_LINE = 'The server did not answer, so nothing here can be saved.';
  /* The browser refused to keep a session - storage is blocked, or this is a private window that
     drops it. That is the one situation where the server is not the reason, and blaming it was a
     sentence the page could not support: the probe may have failed for a reason that has nothing to
     do with the account. Says what a person can do about it, and nothing technical. */
  var NO_SESSION_LINE = 'This browser is not keeping a session, so nothing here can be saved.';
  /* The route to the real thing stays in the disclosure - it is the one place it lives, and a page
     that cannot save anything is exactly where a reader wants it. */
  var NO_SESSION_DETAIL = 'Allow this site to store data, or open it in a normal window, and sign in'
    + ' again. ' + HOW_TO_RUN;
  var DEMO_LINE = 'Demo session - what you save stays in this browser.';

  /* The demo is the sign-in, the saves and the applications, kept on this device by
     local-api.js. Saying so is the whole point: a visitor must be able to tell what is real. */
  function isHomePage() {
    try { return /\/(index\.html)?$/.test(location.pathname); } catch (e) { return false; }
  }

  function demoMessage() {
    return 'This is a demo session: your sign-in, your saves and your applications stay in this'
      + ' browser, and clearing its site data clears them. The courses, internships and jobs are the'
      + ' real catalogue.';
  }

  function demoOn() {
    return !!(window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
  }

  function off() {
    if (demoOn()) return false;
    return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
  }

  /* The sentence every surface uses. `what` names what the feature does. */
  /* The API this page was served from did not answer its own probe. That is a different situation
     from the shipped static build, and it deserves the address: "something went wrong" is not a
     sentence a person can act on, and not one a test should lock in. */
  function apiDown() {
    var cfg = window.HYT_API_CONFIG || {};
    var probe = cfg.apiProbe;
    if (!probe || !probe.attempted || probe.ok) return null;
    var url = probe.url || (cfg.baseUrl ? cfg.baseUrl + '/ping' : '');
    var where = url ? url.replace(/^https?:\/\//, '') : 'the API';
    return 'This page cannot reach the API at ' + where
      + (probe.status ? ' (it answered ' + probe.status + ')' : ' (no answer)')
      + '. Nothing on this page came from a server, and nothing you do here is saved.';
  }

  function message(what) {
    /* A page the app served over http that could not reach its own API says so, with the address it
       tried. The generic sentence stays for the static build, where nothing was ever expected. */
    var down = apiDown();
    if (down) return down;
    return String(what || 'This feature') + ' is not available here. Nothing was sent or saved.'
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    /* The strip is a surface like any other, so it takes the theme's own surface and muted ink
       rather than the light hex it used to carry: in dark it was a white band across the top of a
       dark page. The old light values stay as the fallback for a page that has no token table, the
       same way #hyt-api-gate below already does it. Light is unchanged (var(--neutral-50) with var(--neutral-600) ink,
       7.24:1); dark is var(--neutral-950) with var(--neutral-400) ink, 7.61:1. */
    style.textContent = [
      '#hyt-api-notice{position:relative;z-index:9000;display:flex;gap:.55rem;align-items:center;',
      'justify-content:space-between;padding:.3rem .7rem;background:var(--color-background,var(--neutral-50));',
      'color:var(--color-muted-foreground,var(--neutral-600));',
      'border-bottom:1px solid var(--color-border,var(--neutral-200));font-family:inherit;font-size:.75rem;line-height:1.2;}',
      '#hyt-api-notice .hyt-api-notice-body{min-width:0;display:flex;align-items:center;gap:.55rem;}',
      '#hyt-api-notice .hyt-api-notice-text{margin:0;white-space:nowrap;font-size:.75rem;line-height:1.2;}',
      '#hyt-api-notice summary{display:block;}',
      '#hyt-api-notice .hyt-api-notice-details{position:relative;flex:0 0 auto;}',
      '#hyt-api-notice .hyt-api-notice-details summary{cursor:pointer;color:var(--color-muted-foreground,var(--neutral-600));white-space:nowrap;}',
      '#hyt-api-notice .hyt-api-notice-full-text{position:fixed;z-index:9001;top:2rem;left:1rem;width:min(78ch,calc(100vw - 2rem));',
      'margin:0;padding:.75rem .9rem;background:var(--color-card,var(--neutral-0));color:var(--color-foreground,var(--neutral-700));',
      'border:1px solid var(--color-border,var(--neutral-300));border-radius:6px;',
      'box-shadow:var(--shadow-sm);font-size:.82rem;line-height:1.5;white-space:normal;}',
      '#hyt-api-notice .hyt-api-notice-close{position:relative;flex:0 0 auto;background:none;border:0;',
      'color:var(--color-muted-foreground,var(--neutral-600));border-radius:4px;width:22px;height:22px;padding:0;font-size:1rem;line-height:1;cursor:pointer;}',
      /* The x stays 22px so the strip keeps its height on every page, but the thing a thumb has
         to hit is 44x44: the pseudo-element is the button, it just is not drawn. Below 421px the
         bar's own padding is .45rem, which is not enough room for a centred 44px box: it pushed
         the document 4px wider than the phone (measured at 375: scrollWidth 379 against a 375
         viewport). So on those widths the button moves 15px in from the edge and the box fits.
         What is left of the 44 is clipped by the top of the screen, where the bar starts. */
      '#hyt-api-notice .hyt-api-notice-close::after{content:"";position:absolute;left:-11px;right:-11px;top:-11px;bottom:-11px;}',
      '@media(max-width:420px){#hyt-api-notice .hyt-api-notice-close{margin-right:15px;}}',
      '#hyt-api-notice .hyt-api-notice-close:hover{background:var(--color-muted,var(--neutral-200));color:var(--color-foreground,var(--neutral-700));}',
      '@media(max-width:420px){#hyt-api-notice{gap:.35rem;padding:.25rem .45rem;font-size:.7rem;}',
      '#hyt-api-notice .hyt-api-notice-body{gap:.35rem;}#hyt-api-notice .hyt-api-notice-text{font-size:.7rem;}',
      '#hyt-api-notice .hyt-api-notice-full-text{top:2rem;left:1rem;}}',
      'body.hyt-api-gated > *:not(#hyt-api-gate){display:none !important;}',
      '#hyt-api-gate{min-height:100vh;display:flex;align-items:center;justify-content:center;',
      'padding:clamp(1.25rem,4vw,3rem);background:var(--color-background);}',
      '#hyt-api-gate .hyt-api-gate-card{max-width:640px;width:100%;padding:clamp(1.4rem,3vw,2.25rem);',
      'border-radius:18px;border:1px solid var(--color-border);',
      'background:var(--color-card);color:var(--color-foreground,var(--color-foreground));',
      'box-shadow:var(--shadow-lg);font-family:inherit;}',
      '#hyt-api-gate .hyt-api-gate-tag{display:inline-block;margin:0 0 .7rem;padding:.15rem .55rem;border-radius:999px;',
      'background:var(--warn-500);color:var(--neutral-800);font-size:.72rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;}',
      '#hyt-api-gate .hyt-api-gate-title{margin:0 0 .7rem;font-size:clamp(1.25rem,2.4vw,1.6rem);line-height:1.25;}',
      '#hyt-api-gate .hyt-api-gate-text{margin:0 0 .9rem;font-size:.98rem;line-height:1.6;}',
      '#hyt-api-gate .hyt-api-gate-note{margin:0 0 1.2rem;font-size:.9rem;line-height:1.55;opacity:.82;}',
      '#hyt-api-gate .hyt-api-gate-link{display:inline-block;padding:.6rem 1.1rem;border-radius:10px;',
      'background:var(--brand-600);color:var(--neutral-0);font-weight:700;text-decoration:none;}',
      '#hyt-api-say{position:fixed;left:50%;bottom:1.4rem;transform:translateX(-50%);z-index:9500;',
      'max-width:min(680px,calc(100vw - 2rem));padding:.8rem 1rem;border-radius:12px;background:var(--neutral-900);',
      'color:var(--neutral-50);border:1px solid var(--color-border);box-shadow:var(--shadow-lg);',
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

  /* A compact, dismissible mode notice on pages that still work without the API. */
  function notice(what) {
    if (dismissed()) return null;
    var line = '';
    var detail = '';
    if (demoOn()) {
      line = DEMO_LINE;
      /* The paragraph is the home page's. It is where a visitor lands and the only place that
         needs the whole explanation; every other page keeps the one line above it. */
      detail = isHomePage() ? demoMessage() : '';
    } else if (window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.canKeepSession === 'function'
               && !window.HYT_LOCAL_API.canKeepSession()) {
      line = NO_SESSION_LINE;
      detail = NO_SESSION_DETAIL;
    } else if (apiDown()) {
      /* This page was served by the app, and the app's own API did not answer its probe. That is
         not a preview and it is not a demo: it is a server that is not there, and saying so is the
         whole point. The page asks again by itself and reloads when the answer comes back. */
      line = DOWN_LINE;
      detail = apiDown() + ' The page asks again every few seconds and reloads itself when the server answers; if it stays like this, start the server and reload.';
    } else if (off()) {
      line = STATIC_LINE;
      detail = message(what) + ' ' + HOW_TO_RUN;
    } else {
      return null;
    }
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
      var text = document.createElement('p');
      text.className = 'hyt-api-notice-text';
      text.textContent = line;

      var details = document.createElement('details');
      details.className = 'hyt-api-notice-details';
      var summary = document.createElement('summary');
      summary.textContent = 'Details';
      var fullText = document.createElement('p');
      fullText.className = 'hyt-api-notice-full-text';
      fullText.textContent = detail;
      details.append(summary, fullText);
      body.append(text, details);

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

  /* The demo strip belongs to the session, not to a page. Pages that call notice() with their own
     wording keep that call; this fills in the rest, so a page added later cannot be the one that
     forgets to say where a save goes. It is demo-only on purpose: with no session at all there is
     nothing saved to explain, and the account surfaces say their own read-only line instead. */
  function autoNotice() {
    if (!demoOn() && !apiDown()) return;
    if (document.getElementById('hyt-api-notice')) return;
    /* An account surface that is showing the shipped export already says so in its own line
       ("Preview: shipped data. Sign in to save..."). Two bars saying the same thing is noise. */
    if (document.getElementById('hyt-readonly-bar') || window.HYT_READ_ONLY) return;
    notice('Saving anything');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoNotice);
  else autoNotice();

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
      tag.textContent = 'Preview';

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
      home.textContent = 'Browse the catalog';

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

  /* Read-only mode: the account surfaces render the shipped export.
   *
   * The static host has no server, so these pages used to be replaced by a whole-page card.
   * A reader could see nothing of what the product does. They now render the rows that ship
   * with the site, and this file owns the two things that keep that honest: one quiet line at
   * the top saying what the reader is looking at, and the short reason a disabled control
   * carries in the page itself. Nothing here writes, and no handler shows a success for a
   * write that did not happen. */
  var READ_ONLY_LINE = 'Read-only: shipped data, no server. Writes are off.';
  /* The same page, for a browser that can keep a demo session: the writes are off because
     nobody is signed in yet, and the line says how to change that instead of implying the
     product has no account at all. */
  var READ_ONLY_LINE_DEMO = 'Preview: shipped data. Sign in to save, apply and keep it in this browser.';
  var READ_ONLY_LINE_ADMIN_DEMO = 'Preview: shipped data. Admin provisioning is off in this demo.';
  var READ_ONLY_STYLE_ID = 'hyt-readonly-style';

  function injectReadOnlyStyles() {
    if (document.getElementById(READ_ONLY_STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = READ_ONLY_STYLE_ID;
    style.textContent = [
      '#hyt-readonly-bar{position:sticky;top:0;z-index:9200;padding:.42rem 1rem;background:var(--neutral-900);',
      'color:var(--neutral-50);border-bottom:1px solid var(--color-border);font-family:inherit;',
      'font-size:.8rem;line-height:1.3;text-align:center;letter-spacing:.01em;}',
      '.hyt-readonly-reason{margin:.45rem 0 0;font-size:.82rem;line-height:1.45;color:var(--warn-700);font-weight:600;}',
      '.hyt-readonly-off{opacity:.42 !important;filter:grayscale(.5);cursor:not-allowed;box-shadow:none !important;}',
      '.hyt-readonly-off:hover{transform:none !important;}',
      'button[disabled],input[disabled],select[disabled],textarea[disabled]{cursor:not-allowed;opacity:.62;}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function readOnly(kind) {
    var line = kind === 'admin-demo' ? READ_ONLY_LINE_ADMIN_DEMO : kind === 'demo' ? READ_ONLY_LINE_DEMO : READ_ONLY_LINE;
    whenBody(function () {
      if (document.getElementById('hyt-readonly-bar')) return;
      injectReadOnlyStyles();
      var bar = document.createElement('div');
      bar.id = 'hyt-readonly-bar';
      bar.className = 'hyt-readonly-bar';
      bar.setAttribute('role', 'status');
      bar.textContent = line;
      document.body.insertBefore(bar, document.body.firstChild);
      document.documentElement.setAttribute('data-read-only', 'true');
      /* This line is the page's own account of what it is showing, so it supersedes the session
         strip if that one got there first: one statement at the top, not two. */
      var dup = document.getElementById('hyt-api-notice');
      if (dup) dup.remove();
    });
    return true;
  }

  /* Mute a control that would write: the disabled look, the accessible state, and a click that
     answers instead of doing nothing. A control that merely sits there looking live is the one
     thing a read-only page must not do. */
  function muteControl(el, text) {
    if (!el || el.getAttribute('data-readonly-muted') === '1') return;
    el.setAttribute('data-readonly-muted', '1');
    el.setAttribute('aria-disabled', 'true');
    el.classList.add('hyt-readonly-off');
    if (text) el.title = text;
    if (el.tagName === 'BUTTON' || el.tagName === 'INPUT') el.disabled = true;
    el.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      sayLine(el.title || 'That needs an account.');
    }, true);
  }

  /* Mute a page's write controls, now and after every render that adds more: the tables and
     queues on these dashboards are redrawn long after the page is set up, and a control that
     arrives muted-late still looked live for the first second. */
  function watchWrites(selectors, text) {
    var list = [].concat(selectors || []);
    function run() {
      list.forEach(function (sel) {
        var nodes;
        try { nodes = document.querySelectorAll(sel); } catch (e) { nodes = []; }
        Array.prototype.forEach.call(nodes, function (el) { muteControl(el, text); });
      });
    }
    whenBody(function () {
      run();
      if (typeof MutationObserver !== 'function') return;
      var queued = false;
      var observer = new MutationObserver(function () {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(function () { queued = false; run(); });
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    return true;
  }

  /* The reason a disabled control carries, written into the page beside it, not only into a
     tooltip: a reader who cannot press the button has to be able to read why. */
  function reason(control, text) {
    if (!control || !text) return null;
    var box = document.createElement('p');
    box.className = 'hyt-readonly-reason';
    box.textContent = String(text);
    var parent = control.parentNode;
    if (!parent) return null;
    var rowish = false;
    try {
      var cs = window.getComputedStyle(parent);
      rowish = cs.display === 'flex' && !/column/.test(cs.flexDirection || 'row');
    } catch (e) { rowish = false; }
    if (rowish && parent.parentNode) parent.parentNode.insertBefore(box, parent.nextSibling);
    else parent.insertBefore(box, control.nextSibling);
    return box;
  }

  /* One short line for a write this page refused. Not the long sentence: the control already
     says why, and this is the answer to pressing it anyway. */
  function sayLine(text) {
    whenBody(function () {
      injectStyles();
      var old = document.getElementById('hyt-api-say');
      if (old) old.remove();
      var box = document.createElement('div');
      box.id = 'hyt-api-say';
      box.className = 'hyt-api-say';
      box.setAttribute('role', 'status');
      box.textContent = String(text || 'That needs an account, so nothing was changed.');
      document.body.appendChild(box);
      window.setTimeout(function () { if (box.parentElement) box.remove(); }, 8000);
    });
    return true;
  }

  /* A line for a control whose change really is kept in this browser: it says so. */
  function note(text) {
    var p = document.createElement('p');
    p.className = 'hyt-api-local-note';
    p.style.cssText = 'margin:.55rem 0 0;font-size:.82rem;line-height:1.5;color:var(--warn-700);';
    p.textContent = text;
    return p;
  }

  window.HYT_API_REQUIRED = {
    apiDown: apiDown,
    off: off,
    demo: demoOn,
    demoMessage: demoMessage,
    demoLine: DEMO_LINE,
    message: message,
    notice: notice,
    gate: gate,
    pendingGate: pendingGate,
    say: say,
    sayLine: sayLine,
    readOnly: readOnly,
    readOnlyDemoLine: READ_ONLY_LINE_DEMO,
    readOnlyAdminDemoLine: READ_ONLY_LINE_ADMIN_DEMO,
    reason: reason,
    muteControl: muteControl,
    watchWrites: watchWrites,
    readOnlyLine: READ_ONLY_LINE,
    note: note,
    blocked: function () { return gated; }
  };
})(window, document);
