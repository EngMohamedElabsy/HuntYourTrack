/* Catalog data comes from the server first, the shipped JSON mirror second.
 *
 * The pages keep their own render code: this file sits in front of window.fetch and
 * answers a request for one of the mirror files from the API instead, in the same
 * shape the page already expects. If the API is unreachable, slow, or refuses, the
 * original request runs untouched and the mirror file loads exactly as before.
 *
 * Routes used (the server's own, nothing invented):
 *   GET /courses?limit=&page=        -> { courses: [...], total, totalPages }
 *   GET /providers                   -> { providers: [...], total, totalPages }
 *   GET /opportunities?limit=&page=  -> { opportunities: [...], total, totalPages }
 *
 * What this file loads can be a part of the catalog: paged() stops after PAGE_CAP pages so a
 * first paint never walks 103 of them. So it publishes two facts instead of one. HYT_SERVED_TOTALS
 * carries the server's own total from the first response, and HYT_LOADED_TOTALS carries what is
 * actually in the array the page got; HYT_MIRROR_PARTIAL says where the two differ. A page that
 * prints the loaded count as the catalog count tells a student the catalog is smaller than it
 * is, and a search over the loaded part reports "no match" for records that exist. The pages read
 * these three to say which number they are printing and what the search covers.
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

  var SERVED = { courses: 0, providers: 0, opportunities: 0 };
  var LOADED = { courses: 0, providers: 0, opportunities: 0 };
  var PARTIAL = { courses: false, providers: false, opportunities: false };
  window.HYT_SERVED_TOTALS = SERVED;
  window.HYT_LOADED_TOTALS = LOADED;
  window.HYT_MIRROR_PARTIAL = PARTIAL;

  function mark(source) {
    try { document.documentElement.setAttribute('data-catalogue-source', source); } catch (e) {}
  }

  function api(path, budget) {
    var opts = { credentials: 'omit', headers: { Accept: 'application/json' } };
    var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
    if (ctl) opts.signal = ctl.signal;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, budget || TIMEOUT);
    return nativeFetch(BASE + path, opts).then(function (r) {
      clearTimeout(timer);
      if (!r.ok) throw new Error('api ' + r.status);
      return r.json();
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  /* The pages hold this where they expect a Response, and data-cache.js clones it once per
     caller before reading the body. Without clone() that clone threw, the route fell back to
     the file, and the provider directory rendered its "could not be loaded" state. */
  function asResponse(data) {
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      url: BASE,
      redirected: false,
      type: 'basic',
      headers: {
        get: function (name) {
          return String(name).toLowerCase() === 'content-type' ? 'application/json' : null;
        }
      },
      clone: function () { return asResponse(data); },
      json: function () { return Promise.resolve(data); },
      text: function () { return Promise.resolve(JSON.stringify(data)); }
    };
  }

  var cache = {};

  function paged(path, key) {
    /* the cache holds the promise, not the finished list: a second caller has to be able to
       chain on it. Holding the array meant the next caller got a plain array and died on
       paged(...).then is not a function, which is the other half of the provider failure. */
    if (cache[path]) return cache[path];
    var all = [];
    var page = 1;
    function step() {
      var sep = path.indexOf('?') >= 0 ? '&' : '?';
      /* 200 is the server's own ceiling (backend/lib/http.js clamps limit to 200), so asking for
         half of it walked twice the pages: the 332 opportunities were four requests at 100 and
         are two at 200. */
      return api(path + sep + 'limit=200&page=' + page).then(function (j) {
        var items = (j && j[key]) || [];
        if (page === 1) {
          var total = Number(j && j.total);
          SERVED[key] = total > 0 ? total : 0;
        }
        all = all.concat(items);
        var totalPages = Number(j && j.totalPages) || 1;
        if (items.length && page < totalPages && page < PAGE_CAP) {
          page += 1;
          return step();
        }
        LOADED[key] = all.length;
        PARTIAL[key] = SERVED[key] > 0 && all.length < SERVED[key];
        return all;
      });
    }
    cache[path] = step();
    // a load that failed is not remembered: the next page load asks again
    cache[path].catch(function () { delete cache[path]; });
    return cache[path];
  }

  /* One request for the whole set, where the server answers that shape. The store paginates
     locally after that, so walking PAGE_CAP pages spends round trips to arrive at the same rows,
     and stops short of the catalog when the server holds more than the cap: the page then loads
     6,000 of the catalog's size and says so.
     ?all=1 is not a shape every list accepts. /opportunities refuses it by name and answers 400
     ("It is supported on /api/v1/courses and /api/v1/providers"), so asking it anyway spent one
     request on a guaranteed failure on every page load and printed a red line in the console
     before the walk took over and fetched the same list again. A list the server will not answer
     in one page is walked from its first request now, not asked twice.
     Providers was the last to switch, at 5,346 rows and 100 rows a page, and opportunities at
     332; the console still asked for the other two the old way, which is most of why the page
     cost 156 requests. */
  var ONE_PAGE = { '/courses': 1, '/providers': 1 };

  /* The budget for the one read that asks for a whole list. TIMEOUT above is what a page waits for
     one page's worth of rows; the catalogue is 38 MB in one answer by design (the static build
     fetches exactly that file), and a server that builds and serialises 34,454 rows before it
     writes the first byte takes longer than 2.5 s on an ordinary machine. Aborting it there put
     the walk back on the page it was fixed out of, so the whole-list read gets its own budget. */
  var WHOLE_TIMEOUT = 20000;

  function whole(path, key) {
    if (cache[path]) return cache[path];
    if (!ONE_PAGE[path]) {
      cache[path] = paged(path, key);
      cache[path].catch(function () { delete cache[path]; });
      return cache[path];
    }
    var sep = path.indexOf('?') >= 0 ? '&' : '?';
    cache[path] = api(path + sep + 'all=1', WHOLE_TIMEOUT).then(function (j) {
      var items = (j && j[key]) || [];
      var total = Number(j && j.total) || 0;
      var totalPages = Number(j && j.totalPages) || 1;
      if (!items.length || totalPages > 1 || (total && items.length < total)) {
        delete cache[path];
        return paged(path, key);
      }
      SERVED[key] = total || items.length;
      LOADED[key] = items.length;
      PARTIAL[key] = false;
      return items;
    }, function () {
      delete cache[path];
      return paged(path, key);
    });
    cache[path].catch(function () { delete cache[path]; });
    return cache[path];
  }

  var ROUTES = [
    {
      match: /(^|\/)data\/courses-catalog\.json(\?|$)/,
      load: function () { return whole('/courses', 'courses'); }
    },
    {
      match: /(^|\/)data\/providers\.json(\?|$)/,
      load: function () {
        /* an empty answer is a failure, not a registry with no providers: the mirror file then
           loads exactly as it did before this route existed */
        return whole('/providers', 'providers').then(function (list) {
          if (!list.length) throw new Error('empty provider list');
          return list;
        });
      }
    },
    {
      match: /(^|\/)data\/opportunities\.json(\?|$)/,
      load: function () { return whole('/opportunities', 'opportunities'); }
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
