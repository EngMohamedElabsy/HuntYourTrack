/* One switch for every data read.
 *
 * Served by our own server (npm start, a tunnel, anything that is not file:// or the
 * GitHub Pages host): the API is the same origin, so the base is the relative path and
 * nothing has to be edited when the hostname changes.
 *
 * Served from somewhere else (file:// or github.io): there is no backend on that
 * origin, so useServer stays false and every read comes from the shipped JSON.
 * No host is baked in here. A fixed origin outlives the server it named, and the
 * one that used to sit in this file was a Cloudflare quick tunnel that had already
 * died while still being shipped. ?api= or HYT_API.use() points the page at a
 * backend without touching this file; docs/run-locally.md explains both.
 */
(function () {
  'use strict';
  var host = window.location.hostname || '';
  var fromFile = window.location.protocol === 'file:';
  var onPages = /(^|\.)github\.io$/i.test(host);
  /* Relative on every http(s) page: the API follows whatever origin served the page,
     so there is nothing to edit when the hostname changes. Empty from disk, because
     file:// has no origin to talk to. */
  var baseUrl = fromFile ? '' : '/api/v1';

  /* Testing override, no file edit needed. Either add ?api=http://localhost:3000 to
   * the page URL, or call HYT_API.use('http://localhost:3000') in the console. The
   * value may be an origin, or an origin plus /api/v1. HYT_API.off() puts the page
   * back on the shipped JSON. */
  /* ?api= is a development switch, and it used to accept any host at all.
   *
   * A link to the real sign-in page with ?api=https://somewhere.example made the real form post the
   * password it was given to that host - the address bar still showed ours - and the choice was
   * written to this browser, so every later visit kept sending there. On any other page the same
   * link sent the session token without the person doing anything.
   *
   * So a value is accepted only when it is the origin that served this page, or a loopback address
   * (a development server on the same machine). A stored value that is neither is deleted on
   * sight, because a browser that once opened a bad link must not stay pointed at it. */
  function loopbackHost(hostname) {
    var h = String(hostname || '').toLowerCase();
    return h === 'localhost' || h === '::1' || h === '[::1]'
      || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)
      || /\.localhost$/.test(h);
  }
  function acceptableBase(value) {
    var text = String(value == null ? '' : value).trim();
    if (!text) return '';
    var parsed;
    try {
      parsed = new URL(text, window.location.href);
    } catch (err) {
      return '';
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (parsed.origin === window.location.origin) return text;
    if (loopbackHost(parsed.hostname)) return text;
    return '';
  }

  var fromUrl = '';
  try {
    fromUrl = acceptableBase(new URLSearchParams(window.location.search).get('api'));
  } catch (err) {
    fromUrl = '';
  }
  var storedBase = '';
  try {
    var stored = window.localStorage.getItem('hytApiBase') || '';
    storedBase = acceptableBase(stored);
    if (stored && !storedBase) window.localStorage.removeItem('hytApiBase');
  } catch (err) {
    storedBase = '';
  }
  var chosen = fromUrl || storedBase;
  var override = '';
  if (chosen) {
    override = String(chosen).replace(/\/+$/, '');
    if (!/\/api\/v1$/i.test(override)) override += '/api/v1';
    baseUrl = override;
  }

  /* A ?api= in the URL is a choice for this browser, not for this one page.
   *
   * It is written down here, in the same key HYT_API.use() writes, because every page
   * navigates with a bare filename: the sign-in redirect, the sign-out redirect and the
   * guard's bounce all build their target from a page name, so a base that lived only in
   * the query string was gone one click later. The visitor stayed signed in and every
   * account surface fell back to the static preview. HYT_API.off() still clears it, and a
   * page opened without ?api= still uses the stored value. */
  if (fromUrl && override) {
    try {
      window.localStorage.setItem('hytApiBase', String(chosen));
    } catch (err) {
      /* storage blocked: guard.js and auth.js carry the base on their redirects instead */
    }
  }

  /* A page served by our own server has the API on the same origin, so nothing should have to be
   * switched on by hand: npm start, open /pages/auth.html, sign in. Same-origin alone is not proof
   * though - `python3 -m http.server --directory frontend` is same-origin too and answers nothing
   * under /api/v1 - so ask the origin once, before the page decides whether to show the "static
   * preview" card. The request is deliberately synchronous: every surface reads this switch while
   * the page sets itself up, a same-origin answer takes milliseconds, and a page that had to wait
   * for a promise would render the gate first and take it back. ?api= and a stored hytApiBase still
   * win when they are set, and file:// or github.io never make the request at all. */
  var servedByUs = false;
  /* What the probe actually did, so a page can say which endpoint it could not reach instead of
     claiming the site is a static preview. A reader running the app on a port where the API is not
     answering is owed the address it tried. */
  var apiProbe = { attempted: false, url: baseUrl + '/ping', ok: false, status: 0, retrying: false, attempts: 0 };
  /* One failed request at page load used to decide the whole session. The app migrates before it
     opens its port, so it takes seconds; a person who opened the page a moment early was handed a
     page that had given up, and it stayed given up for as long as the tab was open. Ask again a few
     times, then on every focus, and when the server finally answers, load the page again so every
     surface re-reads the answer. */
  var RETRY_DELAYS = [400, 900, 1800, 3000, 5000];
  var RECOVERED_KEY = 'hyt_api_recovered_at';

  /* A page in a browser always has these; the tests that load this file against a hand-made window
     do not, and a retry that throws on its first line is worse than no retry at all. */
  function schedule(fn, ms) {
    if (typeof window.setTimeout === 'function') return window.setTimeout(fn, ms);
    if (typeof setTimeout === 'function') return setTimeout(fn, ms);
    return null;
  }
  function on(target, event, fn) {
    if (target && typeof target.addEventListener === 'function') target.addEventListener(event, fn);
  }

  function readProbe(status) {
    var ok = status >= 200 && status < 300;
    apiProbe.status = status;
    apiProbe.ok = ok;
    return ok;
  }

  if (!fromFile && !onPages && !override) {
    apiProbe.attempted = true;
    try {
      var probe = new window.XMLHttpRequest();
      /* /ping, not /health: this asks whether the process is serving the API, and /health answers
         for the databases. Asking /health meant one stopped dependency (a 503) told every page
         there was no server at all, so a signed-in visitor was shown the shipped-data preview
         with a demo account. /ping touches nothing, so the answer is also immediate - the
         synchronous request below used to block a page load for the five seconds a dead
         MongoDB took to time out. */
      probe.open('GET', baseUrl + '/ping', false);
      probe.send(null);
      servedByUs = readProbe(probe.status);
    } catch (err) {
      servedByUs = readProbe(0);
    }
  }

  /* The server answered after this page had already decided it was not there. Every surface read
     that decision while it set itself up, so the only honest way to undo it is to load again -
     once, not in a loop: a reload that itself fails keeps the page as it is. */
  function recover() {
    var now = Date.now();
    var last = 0;
    try { last = Number(window.sessionStorage.getItem(RECOVERED_KEY) || 0) || 0; } catch (err) { last = 0; }
    if (now - last < 15000) return;
    try { window.sessionStorage.setItem(RECOVERED_KEY, String(now)); } catch (err) { /* storage blocked */ }
    window.location.reload();
  }

  function askAgain(done) {
    var xhr;
    try {
      xhr = new window.XMLHttpRequest();
    } catch (err) {
      done(0);
      return;
    }
    try {
      xhr.open('GET', baseUrl + '/ping', true);
      xhr.onload = function () { done(xhr.status); };
      xhr.onerror = function () { done(0); };
      xhr.ontimeout = function () { done(0); };
      xhr.send(null);
    } catch (err) {
      done(0);
    }
  }

  function probeLater() {
    if (apiProbe.ok || apiProbe.retrying) return;
    apiProbe.retrying = true;
    var step = 0;
    var wait = function () {
      if (apiProbe.ok) { apiProbe.retrying = false; return; }
      if (step >= RETRY_DELAYS.length) { apiProbe.retrying = false; return; }
      var delay = RETRY_DELAYS[step];
      step += 1;
      schedule(function () {
        apiProbe.attempts += 1;
        askAgain(function (status) {
          if (readProbe(status)) { servedByUs = true; recover(); return; }
          wait();
        });
      }, delay);
    };
    wait();
  }

  /* One look, for the moment the tab comes back: a person who started the server in another
     window and returned here should not have to guess why nothing works. */
  function recheck() {
    if (!apiProbe.attempted || apiProbe.ok) return;
    askAgain(function (status) {
      if (readProbe(status)) { servedByUs = true; recover(); }
    });
  }

  window.HYT_API_CONFIG = {
    baseUrl: baseUrl,
    timeoutMs: 6000,
    /* true: server first, the shipped JSON if the server does not answer.
       false: the shipped JSON only, the offline demo.
       True when the page came from a server that answers the API on its own origin, or an ?api=
       override is set. */
    useServer: !!override || servedByUs,
    apiProbe: apiProbe
  };
  window.HYT_API_BASE = window.HYT_API_CONFIG.useServer ? window.HYT_API_CONFIG.baseUrl : '';

  if (apiProbe.attempted && !apiProbe.ok) {
    probeLater();
    on(window, 'focus', recheck);
    on(document, 'visibilitychange', function () {
      if (!document.hidden) recheck();
    });
    window.HYT_API_RECHECK = recheck;
  }

  /* One rule for "is this a picture a page may draw", and the address to draw it from.
   *
   * The account photo used to be a data URL in the row, so `data:image/` and a pasted `https://`
   * link were the only two shapes any page had to know. The bytes live in account_media now and the
   * row carries `/api/v1/media/<22 characters>` (backend/lib/media.js, docs of 058_account_media),
   * and every gate that still asked the old question answered "not a picture" - so a saved photo
   * was drawn nowhere: not in the bar, not in a search result, not on the profile.
   *
   * It lives here because this file is the first script on every page, and because resolving the
   * path needs the API base, which only this file knows. js/profile-share.js carries the same
   * allowlist for the codec, which is also a Node module and cannot read a page script. */
  var IMAGE_VALUE = /^(https:\/\/[^\s]+|data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+|\/api\/v1\/media\/[A-Za-z0-9_-]{22})$/i;
  function isImageValue(value) {
    var s = value === null || value === undefined ? '' : String(value).trim();
    return !!s && s.length <= 200000 && IMAGE_VALUE.test(s);
  }
  /* The address an <img> can load. Only the media path needs anything done to it: it is relative,
     and a page pointed at an API on another origin has to ask that origin for the bytes. */
  function imageSrc(value) {
    var s = isImageValue(value) ? String(value).trim() : '';
    if (!s || s.charAt(0) !== '/') return s;
    var base = baseUrl || '';
    if (!base) return s;
    try { return new URL(s, new URL(base, window.location.href).origin).href; } catch (err) { return s; }
  }
  window.HYT_MEDIA = { isImage: isImageValue, src: imageSrc };

  /* One owner for the API base on a navigation.
   *
   * The base is chosen once per browser - ?api= or the stored key - and every page navigates
   * with a bare filename, so a destination built by hand loses it and the next page opens on
   * the shipped JSON: the static-preview gate instead of the account, a Sign In header
   * instead of the workspace. That has already happened three times (the sign-in redirect,
   * the sign-out redirect, both onboarding exits), each time fixed by copying this little
   * append into another file. It lives here now, every navigation goes through it, and
   * tests/navigation-api-base.test.js fails when one does not.
   *
   * Absolute URLs, protocol-relative URLs and same-page hashes are left alone; a destination
   * that already carries an api parameter is left alone too. The query goes before the hash,
   * so a page that opens on #overview still does. */
  function withApiBase(dest) {
    var target = String(dest == null ? '' : dest);
    if (!target) return target;
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.indexOf('//') === 0) return target;
    var config = window.HYT_API_CONFIG;
    if (!config || !config.useServer || !config.baseUrl) return target;
    if (/[?&]api=/.test(target)) return target;
    var hashAt = target.indexOf('#');
    var hash = hashAt >= 0 ? target.slice(hashAt) : '';
    var head = hashAt >= 0 ? target.slice(0, hashAt) : target;
    return head + (head.indexOf('?') >= 0 ? '&' : '?') + 'api=' + encodeURIComponent(config.baseUrl) + hash;
  }

  window.HYT_NAV = {
    withApiBase: withApiBase,
    /* Navigate, keeping the base. The only place a page should assign location. */
    go: function (dest) { window.location.href = withApiBase(dest); }
  };

  window.HYT_API = {
    use: function (url) {
      try {
        window.localStorage.setItem('hytApiBase', String(url));
      } catch (err) {
        /* storage blocked: fall back to the ?api= query parameter */
      }
      window.location.reload();
    },
    off: function () {
      try {
        window.localStorage.removeItem('hytApiBase');
      } catch (err) {
        /* nothing to clear */
      }
      window.location.reload();
    },
    current: function () {
      return { baseUrl: window.HYT_API_CONFIG.baseUrl, useServer: window.HYT_API_CONFIG.useServer };
    }
  };

  /* A page that throws before it draws shows an empty frame, and an empty frame passes every test
     we have: there is nothing in it to assert against. This is the one thing that turns that into a
     sentence. It lives here because this file is the only script every page loads before anything
     paints.
     Two conditions keep it from covering a page that is working: the error has to arrive before the
     document has finished loading, and the body has to have no visible text at that moment. A page
     that has drawn its frame and then throws is a different fault and keeps its own error. */
  function sayCouldNotStart(message) {
    if (window.__hytBootErrorShown) return;
    var body = document.body;
    if (!body) return;
    /* innerText, not textContent: textContent counts the source of a <script> as text, so a page
       whose only child is the script that threw would look painted and get nothing. */
    var painted = String(body.innerText || '').replace(/\s+/g, '');
    if (painted.length > 0) return;
    window.__hytBootErrorShown = true;
    /* The markup is a class and a few elements; every colour, radius and size lives in
       css/screens.css next to the other surfaces, so this box follows the theme like everything
       else. It is the last thing a reader sees when the product has failed, and a white card on a
       dark page would be the wrong last impression. */
    var box = document.createElement('div');
    box.id = 'hyt-boot-error';
    box.className = 'hyt-boot-error';
    box.setAttribute('role', 'alert');
    var h = document.createElement('h1');
    h.className = 'hyt-boot-error-title';
    h.textContent = 'This page could not start';
    var p1 = document.createElement('p');
    p1.className = 'hyt-boot-error-say';
    p1.textContent = 'Something failed before the page could draw itself. Reloading usually clears it; if it does not, the address above is the one to send us.';
    var p2 = document.createElement('p');
    p2.className = 'hyt-boot-error-detail';
    p2.textContent = String(message || 'no message').slice(0, 160);
    box.appendChild(h); box.appendChild(p1); box.appendChild(p2);
    body.appendChild(box);
  }
  /* A page is not "not drawn" just because it has not drawn yet. Two things made that mistake
     here: the guard hides the body (html.hyt-auth-pending body{visibility:hidden !important;})
     while it resolves a session, and a page like admin.html paints its shell after
     DOMContentLoaded. At DOMContentLoaded both look identical to an empty frame - innerText is
     empty for a hidden body - so the box landed on a page that then drew around it. Decide late,
     and take the box back if the page turns out to paint. */
  var bootMessage = null;
  var paintWatch = null;
  /* The box's own text must not count as the page having painted, or the watcher below would
     remove it the moment it appeared. */
  function isPainted() {
    var box = document.getElementById('hyt-boot-error');
    var prev = box ? box.style.display : null;
    if (box) box.style.display = 'none';
    var text = String((document.body && document.body.innerText) || '');
    if (box) box.style.display = prev || '';
    return text.replace(/\s+/g, '').length > 0;
  }
  function bootPending() {
    return document.documentElement.classList.contains('hyt-auth-pending');
  }
  /* If the box is shown and the body paints afterwards, the page was slow, not broken: take the
     sentence back rather than leave an accusation under a working page. */
  function watchForPaint() {
    if (paintWatch) return;
    paintWatch = window.setInterval(function () {
      if (!isPainted()) return;
      var box = document.getElementById('hyt-boot-error');
      if (box && box.parentNode) box.parentNode.removeChild(box);
      window.__hytBootErrorShown = false;
      window.clearInterval(paintWatch);
      paintWatch = null;
    }, 200);
    window.setTimeout(function () {
      if (paintWatch) { window.clearInterval(paintWatch); paintWatch = null; }
    }, 30000);
  }
  function checkPaint(attempt) {
    if (window.__hytBootErrorShown) return;
    if (isPainted()) return;
    /* A guard still resolving its session is not a failed page; nor is a page one frame old.
       attempt >= 10 skips the ordinary grace period for callers that already know something
       threw. The 40 cap keeps a hidden page from being watched forever. */
    if ((bootPending() || attempt < 10) && attempt < 40) {
      window.setTimeout(function () { checkPaint(attempt + 1); }, 100);
      return;
    }
    sayCouldNotStart(bootMessage || 'the page did not draw');
    watchForPaint();
  }
  /* The error listener is the fast path: it knows the message. Two frames, then the same painted
     test - an error on a page that still draws keeps its own error instead of this box. */
  window.addEventListener('error', function (event) {
    if (document.readyState === 'complete') return;
    bootMessage = event && event.message;
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { checkPaint(20); });
    });
  }, true);
  /* The guarantee, and it still holds: a page that finishes parsing with nothing visible on it
     gets a sentence. It just arrives after a grace period rather than in the same tick. */
  document.addEventListener('DOMContentLoaded', function () {
    window.setTimeout(function () { checkPaint(0); }, 0);
  });
})();
