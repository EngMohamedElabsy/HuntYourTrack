/* One switch for every data read.
 *
 * Served by our own server (npm start, the tunnel, anything that is not file:// or the
 * GitHub Pages host): the API is the same origin, so the base is the relative path and
 * nothing has to be edited when the hostname changes.
 *
 * Served from somewhere else (file:// or github.io): fall back to the one fixed origin
 * below, which is the only line to change when the tunnel is reissued.
 */
(function () {
  'use strict';
  var FIXED_ORIGIN = 'https://assembled-capability-temperatures-mitsubishi.trycloudflare.com/api/v1';
  var host = window.location.hostname || '';
  var fromFile = window.location.protocol === 'file:';
  var onPages = /(^|\.)github\.io$/i.test(host);
  var baseUrl = (fromFile || onPages) ? FIXED_ORIGIN : '/api/v1';

  window.HYT_API_CONFIG = {
    baseUrl: baseUrl,
    timeoutMs: 6000,
    /* true: server first, the shipped JSON if the server does not answer.
       false: the shipped JSON only, the offline demo. */
    useServer: false // the shipped build is static: no API calls, no 404s, demo accounts work locally
  };
  window.HYT_API_BASE = window.HYT_API_CONFIG.useServer ? window.HYT_API_CONFIG.baseUrl : '';
})();
