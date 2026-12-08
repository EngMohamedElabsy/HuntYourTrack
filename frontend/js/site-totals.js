/* Site-wide totals, from the server.
 *
 * One function decides where the figures come from, so swapping the path later is a
 * one-line change here. Until the server publishes a totals endpoint, load() resolves
 * null and the page shows no figure at all - an old number from the shipped mirror is
 * worse than a blank space, because it reads as current.
 */
(function () {
  'use strict';

  var cfg = window.HYT_API_CONFIG || {};

  function base() { return cfg.useServer && cfg.baseUrl ? String(cfg.baseUrl).replace(/\/+$/, '') : ''; }

  var API = {
    /* the server's public totals path, set here once the owner confirms it */
    endpoint: '/stats',

    load: function () {
      var b = base();
      if (!b || !API.endpoint) return Promise.resolve(null);
      var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
      var opts = { credentials: 'omit', headers: { Accept: 'application/json' } };
      if (ctl) opts.signal = ctl.signal;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 2500);
      return fetch(b + API.endpoint, opts)
        .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('totals ' + r.status); return r.json(); })
        .then(function (j) { return API.map(j && (j.data || j)); })
        .catch(function () { clearTimeout(timer); return null; });
    },

    /* one place that knows the payload's field names */
    map: function (j) {
      if (!j) return null;
      var n = function (v) { var x = Number(v); return isFinite(x) && x > 0 ? x : null; };
      var pick = function (o, k) { return o && typeof o === 'object' ? o[k] : o; };
      var v = j.verification || {};
      var out = {
        courses: n(pick(j.courses, 'total') || j.totalCourses),
        providers: n(pick(j.providers, 'total') || j.totalProviders),
        internships: n(pick(j.internships, 'total') || j.totalInternships),
        jobs: n(pick(j.jobs, 'total') || j.totalJobs),
        jobsPageChecked: n(j.pageChecked || v.pageChecked || j.jobsPageChecked),
        jobsAts: n(j.atsFeed || v.atsFeed || j.jobsAts)
      };
      var any = false;
      for (var k in out) { if (out[k] !== null) any = true; }
      return any ? out : null;
    }
  };

  window.HYT_TOTALS = API;
})();
