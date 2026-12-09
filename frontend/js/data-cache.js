/**
 * One request and one parse per data file per page load.
 *
 * The home page reads the same JSON from several scripts: the catalogue was fetched
 * three times (11.5 MB parsed three times) and provider-logos, counts, opportunities
 * and tracks-hierarchy twice each. This cache keys on the resolved URL, so one caller
 * pays and the rest await the same promise.
 *
 *   HYT_FETCH_RESP(url) -> Response clone per caller, for code that reads the body
 *   HYT_FETCH_JSON(url) -> the parsed value, shared by every caller
 *
 * Loaded before every other script so the first caller is already covered.
 *
 * Every same-origin .json request carries the build stamp the page's css and js carry, so a
 * data file cannot be served from a previous deploy: see stamped() below.
 */
(function () {
  'use strict';
  var responses = Object.create(null);
  var parsed = Object.create(null);

  // The deploy's id, read off the first stamped script tag this page loaded.
  // Data files are served with cache-control: max-age=600 and carried no stamp of their own, so
  // a visitor who had the page open across a deploy kept the previous counts.json and
  // providers.json for ten minutes: two figures from two deploys, side by side on one page.
  var BUILD = (function () {
    var el = document.currentScript || document.querySelector('script[src*="?v="], link[href*="?v="]');
    if (!el) return '';
    var m = /[?&]v=([^&"#]+)/.exec(el.getAttribute('src') || el.getAttribute('href') || '');
    return m ? m[1] : '';
  })();

  // Shipped files only: an API call is not a data file and carries its own versioning.
  function stamped(url) {
    if (!BUILD) return url;
    var u;
    try { u = new URL(url, window.location.href); } catch (e) { return url; }
    if (u.origin !== window.location.origin) return url;
    if (!/\.json$/i.test(u.pathname) || u.searchParams.has('v')) return url;
    u.searchParams.set('v', BUILD);
    return u.href;
  }

  function keyOf(url) {
    try { return new URL(url, window.location.href).href; } catch (e) { return String(url); }
  }

  window.HYT_FETCH_RESP = function (url, options) {
    url = stamped(url);
    var key = keyOf(url);
    if (!responses[key]) {
      responses[key] = fetch(url, options || { credentials: 'same-origin' })
        .catch(function (err) { delete responses[key]; throw err; });
    }
    return responses[key].then(function (r) {
      // Not every layer hands back a real Response: api-data.js answers these files from the API
      // with a stand-in. Cloning is an optimisation here, and throwing on it took the whole
      // catalogue down its fallback path, so an object that cannot clone is passed through.
      return (r && typeof r.clone === 'function') ? r.clone() : r;
    });
  };

  window.HYT_FETCH_JSON = function (url) {
    url = stamped(url);
    var key = keyOf(url);
    if (!parsed[key]) {
      parsed[key] = window.HYT_FETCH_RESP(url).then(function (r) {
        if (!r) throw new Error(url + ' -> no response');
        if (typeof r.json !== 'function') return r;
        if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
        return r.json();
      }).catch(function (err) { delete parsed[key]; throw err; });
    }
    return parsed[key];
  };
})();
