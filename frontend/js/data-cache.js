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
 */
(function () {
  'use strict';
  var responses = Object.create(null);
  var parsed = Object.create(null);

  function keyOf(url) {
    try { return new URL(url, window.location.href).href; } catch (e) { return String(url); }
  }

  window.HYT_FETCH_RESP = function (url, options) {
    var key = keyOf(url);
    if (!responses[key]) {
      responses[key] = fetch(url, options || { credentials: 'same-origin' })
        .catch(function (err) { delete responses[key]; throw err; });
    }
    return responses[key].then(function (r) { return r.clone(); });
  };

  window.HYT_FETCH_JSON = function (url) {
    var key = keyOf(url);
    if (!parsed[key]) {
      parsed[key] = window.HYT_FETCH_RESP(url).then(function (r) {
        if (!r.ok) throw new Error(url + ' -> HTTP ' + r.status);
        return r.json();
      }).catch(function (err) { delete parsed[key]; throw err; });
    }
    return parsed[key];
  };
})();
