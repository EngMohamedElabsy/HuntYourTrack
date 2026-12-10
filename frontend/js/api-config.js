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
  var fromUrl = '';
  try {
    fromUrl = new URLSearchParams(window.location.search).get('api') || '';
  } catch (err) {
    fromUrl = '';
  }
  var chosen = fromUrl;
  if (!chosen) {
    try {
      chosen = window.localStorage.getItem('hytApiBase') || '';
    } catch (err) {
      chosen = '';
    }
  }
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
  if (!fromFile && !onPages && !override) {
    try {
      var probe = new window.XMLHttpRequest();
      probe.open('GET', baseUrl + '/health', false);
      probe.send(null);
      servedByUs = probe.status >= 200 && probe.status < 300;
    } catch (err) {
      servedByUs = false;
    }
  }

  window.HYT_API_CONFIG = {
    baseUrl: baseUrl,
    timeoutMs: 6000,
    /* true: server first, the shipped JSON if the server does not answer.
       false: the shipped JSON only, the offline demo.
       True when the page came from a server that answers the API on its own origin, or an ?api=
       override is set. */
    useServer: !!override || servedByUs
  };
  window.HYT_API_BASE = window.HYT_API_CONFIG.useServer ? window.HYT_API_CONFIG.baseUrl : '';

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
})();
