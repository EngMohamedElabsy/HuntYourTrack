/* Catalogue data comes from the server first, the shipped JSON mirror second.
 *
 * The pages keep their own render code: this file sits in front of window.fetch and
 * answers a request for one of the mirror files from the API instead, in the same
 * shape the page already expects. If the API is unreachable, slow, or refuses, the
 * original request runs untouched and the mirror file loads exactly as before.
 *
 * Routes used (the server's own, nothing invented):
 *   GET /courses?limit=&page=        -> { courses: [...], totalPages }
 *   GET /providers                   -> { providers: [...] }
 *   GET /opportunities?limit=&page=  -> { opportunities: [...], totalPages }
 */
(function () {
  'use strict';

  var cfg = window.HYT_API_CONFIG || {};
  if (!cfg.useServer || !cfg.baseUrl) return;

  var BASE = String(cfg.baseUrl).replace(/\/+$/, '');
  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  if (!nativeFetch) return;
  var TIMEOUT = 2500;
  var PAGE_CAP = 60;

  function mark(source) {
    try { document.documentElement.setAttribute('data-catalogue-source', source); } catch (e) {}
  }

  function api(path) {
    var opts = { credentials: 'omit', headers: { Accept: 'application/json' } };
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, TIMEOUT);
    return nativeFetch(BASE + path, opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('api ' + r.status);
      return r.json();
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function asResponse(data) {
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      url: BASE,
      json: function () { return Promise.resolve(data); },
      text: function () { return Promise.resolve(JSON.stringify(data)); }
    };
  }

  var cache = {};

  function paged(path, key) {
    if (cache[path]) return cache[path];
    var all = [];
    var page = 1;
    function step() {
      var sep = path.indexOf('?') >= 0 ? '&' : '?';
      return api(path + sep + 'limit=100&page=' + page).then(function (j) {
        var items = (j && j[key]) || [];
        all = all.concat(items);
        var totalPages = Number(j && j.totalPages) || 1;
        if (items.length && page < totalPages && page < PAGE_CAP) {
          page += 1;
          return step();
        }
        cache[path] = all;
        return all;
      });
    }
    return step();
  }

  var ROUTES = [
    {
      match: /(^|\/)data\/courses-catalog\.json(\?|$)/,
      load: function () { return paged('/courses', 'courses'); }
    },
    {
      match: /(^|\/)data\/providers\.json(\?|$)/,
      load: function () {
        return paged('/providers', 'providers').then(function (list) {
          if (!list.length) throw new Error('empty provider list');
          return list;
        });
      }
    },
    {
      match: /(^|\/)data\/opportunities\.json(\?|$)/,
      load: function () { return paged('/opportunities', 'opportunities'); }
    }
  ];

  window.fetch = function (input, init) {
    var url = '';
    try { url = (typeof input === 'string') ? input : ((input && input.url) || ''); } catch (e) {}
    if (url && url.indexOf('/data/') >= 0) {
      for (var i = 0; i < ROUTES.length; i++) {
        if (ROUTES[i].match.test(url)) {
          return ROUTES[i].load().then(function (data) {
            mark('api');
            return asResponse(data);
          }, function () {
            mark('file');
            return nativeFetch(input, init);
          });
        }
      }
    }
    return nativeFetch(input, init);
  };
})();
