/* One switch for every data read.
 *
 * Served by our own server (npm start, a tunnel, anything that is not file:// or the
 * GitHub Pages host): the API is the same origin, so the base is the relative path and
 * nothing has to be edited when the hostname changes.
 *
 * Served from somewhere else (file:// or github.io): fall back to the one fixed origin
 * below. It is a Cloudflare quick tunnel: free, temporary, and dead once it is
 * reissued. docs/run-locally.md explains how to run the backend yourself and point the page
 * at it without touching this file.
 */
(function () {
  'use strict';
  var FIXED_ORIGIN = 'https://assembled-capability-temperatures-mitsubishi.trycloudflare.com/api/v1';
  var host = window.location.hostname || '';
  var fromFile = window.location.protocol === 'file:';
  var onPages = /(^|\.)github\.io$/i.test(host);
  var baseUrl = (fromFile || onPages) ? FIXED_ORIGIN : '/api/v1';

  /* Testing override, no file edit needed. Either add ?api=http://localhost:3000 to
   * the page URL, or call HYT_API.use('http://localhost:3000') in the console. The
   * value may be an origin, or an origin plus /api/v1. HYT_API.off() puts the page
   * back on the shipped JSON. */
  var chosen = '';
  try {
    chosen = new URLSearchParams(window.location.search).get('api') || '';
  } catch (err) {
    chosen = '';
  }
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

  window.HYT_API_CONFIG = {
    baseUrl: baseUrl,
    timeoutMs: 6000,
    /* true: server first, the shipped JSON if the server does not answer.
       false: the shipped JSON only, the offline demo.
       An ?api= override turns it on. */
    useServer: !!override
  };
  window.HYT_API_BASE = window.HYT_API_CONFIG.useServer ? window.HYT_API_CONFIG.baseUrl : '';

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
