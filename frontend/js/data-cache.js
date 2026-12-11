/**
 * One request and one parse per data file per page load.
 *
 * The home page reads the same JSON from several scripts: the catalog was fetched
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
      // with a stand-in. Cloning is an optimization here, and throwing on it took the whole
      // catalog down its fallback path, so an object that cannot clone is passed through.
      return withLocalOpportunities((r && typeof r.clone === 'function') ? r.clone() : r, url);
    });
  };

  /* A posting an employer published in this browser, and an administrator approved, is not in
   * the shipped mirror: it lives in the demo store local-api.js keeps. It is merged in here, at
   * the one place the opportunity file is read, so the two directories, the details page and the
   * recommendations all see the same rows without a second data path beside them. With nothing
   * local - the signed-out visitor, or a store that has never published - the file is returned
   * exactly as it arrived.
   */
  function mergeLocalOpportunities(url, doc) {
    try {
      if (!/opportunities\.json/.test(String(url))) return doc;
      var api = window.HYT_LOCAL_API;
      if (!api || typeof api.postings !== 'function' || typeof api.active !== 'function' || !api.active()) return doc;
      var rows = api.postings();
      if (!rows || !rows.length) return doc;
      var list = Array.isArray(doc) ? doc : (doc && (doc.rows || doc.opportunities));
      if (!Array.isArray(list)) return doc;
      var have = {};
      list.forEach(function (r) { if (r && r.id) have[String(r.id)] = true; });
      rows.forEach(function (r) {
        if (r && r.id && !have[String(r.id)]) { list.unshift(r); have[String(r.id)] = true; }
      });
      return doc;
    } catch (err) {
      return doc;
    }
  }

  /* The response half of the same merge: the directory pages read this file through
   * HYT_FETCH_RESP and call .json() themselves, so the rows have to be added there too. A
   * stand-in wraps the real response and merges on json(), which is the only method these
   * readers call on it. */
  function withLocalOpportunities(r, url) {
    try {
      if (!/opportunities\.json/.test(String(url))) return r;
      var api = window.HYT_LOCAL_API;
      if (!api || typeof api.postings !== 'function' || typeof api.active !== 'function' || !api.active()) return r;
      if (!r || typeof r.json !== 'function') return r;
      return {
        ok: r.ok,
        status: r.status,
        statusText: r.statusText,
        url: r.url,
        headers: r.headers,
        redirected: false,
        type: r.type,
        json: function () { return r.json().then(function (doc) { return mergeLocalOpportunities(url, doc); }); },
        text: function () { return r.text(); },
        clone: function () { return withLocalOpportunities(r, url); }
      };
    } catch (err) {
      return r;
    }
  }

  window.HYT_FETCH_JSON = function (url) {
    url = stamped(url);
    var key = keyOf(url);
    if (!parsed[key]) {
      parsed[key] = window.HYT_FETCH_RESP(url).then(function (r) {
        if (!r) throw new Error(url + ' -> no response');
        if (typeof r.json !== 'function') return r;
        if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
        return r.json();
      }).then(function (doc) {
        return mergeLocalOpportunities(url, doc);
      }).catch(function (err) { delete parsed[key]; throw err; });
    }
    return parsed[key];
  };
})();
