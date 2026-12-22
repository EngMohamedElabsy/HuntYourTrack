/* Server mode: the one place a page talks to the API when the server is on.
 *
 * The switch is the one api-config.js already exposes. HYT_API_CONFIG.useServer is
 * true only when the page was pointed at a server (?api=... in the URL, or
 * HYT_API.use('http://host:3000')). When it is false nothing here is called and
 * every page keeps exactly the behavior it has on the static host: the shipped
 * JSON, localStorage, no network.
 *
 * The one exception is the demo session: on a page with no server, local-api.js keeps
 * a sign-in, a saved list and an application list in this browser, and request() below
 * hands the call to it instead of the network. The answer is handled by exactly the same
 * code either way, so a page cannot tell the two apart and the server path is unchanged.
 *
 * Every call is the same one the page would make locally, just recorded on the
 * server: a save, an application, a roadmap, a posting, an approval decision.
 */
(function () {
  'use strict';

  function demoOn() {
    return !!(window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
  }

  function on() {
    return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer) || demoOn();
  }

  /* on() answers "will a call be answered", and in the demo build the answer is yes because this
     browser answers it. That is not the same as a server being there. A page that reads something
     only a server can hold - an employer's applicants - asks live(), so a demo build takes its
     preview branch instead of a request that comes back refused and lands in a catch block. */
  function live() {
    return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
  }

  function demo() { return demoOn(); }

  /* Where a sentence about a row should point: the server when one is behind the page, this browser
     when the demo session is the thing that answered. It is live() asked in words, so a page that
     says where its rows came from does not carry its own conditional - and cannot get it wrong on
     one string while the other nine are right. */
  function where() { return live() ? 'the server' : 'this browser'; }

  function base() {
    var b = (window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl) || '/api/v1';
    return String(b).replace(/\/+$/, '');
  }

  function token() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (e) {
      return '';
    }
  }

  function headers(extra) {
    var h = { Accept: 'application/json' };
    var t = token();
    if (t) h.Authorization = 'Bearer ' + t;
    var k;
    for (k in extra || {}) if (Object.prototype.hasOwnProperty.call(extra, k)) h[k] = extra[k];
    return h;
  }

  /* One read in flight per address.
   *
   * On load, several parts of a page ask for the same thing at the same moment - the shell asks for
   * the account, the strip asks for saves, the dock badge asks for saves again - and each got its
   * own request: measured on student.html, 31 requests for 19 distinct addresses, 8 of them
   * overlapping the same address already in flight. Two readers of one answer do not need two
   * answers, and the server was doing the work twice.
   *
   * Only GETs are shared, and only while the request is open: the entry is dropped the moment it
   * settles, so a read that follows a write still sees the write. A POST or a PATCH is never
   * shared - two identical writes are two writes. */
  var inflightReads = {};

  async function request(method, path, body) {
    var key = (method === 'GET' && body === undefined) ? path : null;
    if (key && inflightReads[key]) return inflightReads[key];
    var pending = send(method, path, body);
    if (key) {
      inflightReads[key] = pending;
      var drop = function () { delete inflightReads[key]; };
      pending.then(drop, drop);
    }
    return pending;
  }

  /* Every read and write on every page comes through here, and none of them had a bound: a
     request the server never answers left its caller awaiting it for as long as the tab stayed
     open, and a panel that awaits it says "reading" for exactly that long. One bound here is the
     one place that covers every caller, on every page, instead of a timer in each panel. */
  var REQUEST_TIMEOUT_MS = 15000;
  async function send(method, path, body) {
    var opts = { method: method, headers: headers(body === undefined ? {} : { 'Content-Type': 'application/json' }) };
    var timedOut = false;
    if (typeof AbortController === 'function') {
      var controller = new AbortController();
      var timer = setTimeout(function () { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
      opts.signal = controller.signal;
      var clear = function () { clearTimeout(timer); };
      /* the timer must not outlive the request, whichever way it ends */
      opts.__clear = clear;
    }
    if (body !== undefined) opts.body = JSON.stringify(body);
    /* No server behind this page: the demo session answers, with the same shape and the same
       status codes, so everything below runs unchanged. */
    var res;
    try {
      res = demoOn()
        ? await window.HYT_LOCAL_API.send(method, path, opts.body)
        : await fetch(base() + path, opts);
    } catch (e) {
      if (timedOut) {
        var late = new Error('The server did not answer in ' + Math.round(REQUEST_TIMEOUT_MS / 1000) + ' seconds.');
        late.code = 'timeout';
        throw late;
      }
      throw e;
    } finally {
      if (opts.__clear) { opts.__clear(); delete opts.__clear; }
    }
    var json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    if (!res.ok) {
      var msg = (json && (json.error || json.message)) || ('HTTP ' + res.status);
      var err = new Error(msg);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  }

  function needSession() {
    if (!token()) {
      var err = new Error('Sign in first: the server keeps saves and postings per account.');
      err.status = 401;
      throw err;
    }
  }

  var server = {
    /* Employer reads that are not about one posting. */
    employers: {
      followers: async function () { needSession(); return request('GET', '/employers/me/followers'); },
    },

    on: on,
    live: live,
    demo: demo,
    where: where,
    base: base,
    token: token,
    request: request,
    needSession: needSession,

    saves: {
      list: async function (type) {
        needSession();
        var q = type ? '?type=' + encodeURIComponent(type) : '';
        var data = await request('GET', '/saves' + q);
        return (data && (data.saved || data.saves)) || [];
      },
      /* `id` is how courses, internships and jobs are named. A provider is named by slug, which
         travels in `extra` under the parameter the route documents, so no id is sent for one
         rather than the same value under two names. `extra` also carries the label the demo store
         keeps in place of the join the server does. */
      add: async function (itemType, id, extra) {
        needSession();
        var body = { itemType: itemType };
        if (id != null && id !== '') body.id = id;
        if (extra) for (var k in extra) if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] != null) body[k] = extra[k];
        return request('POST', '/saves', body);
      },
      remove: async function (saveId) {
        needSession();
        return request('DELETE', '/saves/' + encodeURIComponent(saveId));
      }
    },

    /* The employer's side of applications. `/applications` above is the student's own list; this
       is who applied to the postings this seat published, and it is the only source the Hiring Hub
       counts from. */
    employerApplicants: {
      list: async function () {
        needSession();
        return request('GET', '/employer/applicants');
      },
      decide: async function (applicationId, status) {
        needSession();
        return request('PATCH', '/employer/applicants/' + encodeURIComponent(applicationId), { status: status });
      }
    },

    applications: {
      list: async function () {
        needSession();
        var data = await request('GET', '/applications');
        return (data && data.applications) || [];
      },
      /* Withdrawing is the student's own act on their own row, so it goes through the application
         status route and nowhere else. The page has no other way to take an application back. */
      withdraw: async function (applicationId) {
        needSession();
        return request('PATCH', '/applications/' + encodeURIComponent(applicationId) + '/status', { status: 'withdrawn' });
      },
      add: async function (targetType, id, coverNote) {
        needSession();
        return request('POST', '/applications', { targetType: targetType, id: id, coverNote: coverNote || null });
      }
    },

    roadmap: {
      get: async function (track) {
        needSession();
        var data = await request('GET', '/roadmap?track=' + encodeURIComponent(track));
        return data && data.roadmap ? data.roadmap : null;
      },
      save: async function (track, roadmap) {
        needSession();
        return request('PUT', '/roadmap', { track: track, roadmap: roadmap });
      }
    },

    opportunities: {
      mine: async function () {
        needSession();
        var data = await request('GET', '/opportunities/mine');
        return (data && data.postings) || [];
      },
      post: async function (payload) {
        needSession();
        var data = await request('POST', '/opportunities', payload);
        return data && data.posting;
      },
      update: async function (postingId, payload) {
        needSession();
        var data = await request('PATCH', '/opportunities/' + encodeURIComponent(postingId), payload);
        var posting = data && data.posting;
        if (!posting) return posting;
        /* The route also answers whether this edit sent the posting back for review. The page needs
           that answer to tell the employer what just happened to a posting that was live: without
           it the only visible sign was the posting disappearing from the student side. */
        return Object.assign({}, posting, { backToReview: data.backToReview === true });
      },
      /* Stop is the take-down that can be undone, and restore undoes it. Neither is remove: the
         row and the admin's decision stay, and the board filter reads stopped_at. */
      stop: async function (postingId) {
        needSession();
        var data = await request('POST', '/opportunities/' + encodeURIComponent(postingId) + '/stop');
        return data && data.posting;
      },
      restore: async function (postingId) {
        needSession();
        var data = await request('POST', '/opportunities/' + encodeURIComponent(postingId) + '/restore');
        return data && data.posting;
      },
      remove: async function (postingId) {
        needSession();
        return request('DELETE', '/opportunities/' + encodeURIComponent(postingId));
      },
      list: async function () {
        var data = await request('GET', '/internships?limit=100');
        var rows = (data && (data.opportunities || data.internships)) || [];
        return rows;
      }
    },

    approvals: {
      list: async function () {
        needSession();
        /* Two routes answer this, and they are not interchangeable. /employer/approvals is scoped to
           the signed-in employer and answers 200 with an empty list for an admin; /approvals is the
           admin queue and refuses everyone else. The page used to try the employer route first for
           every role, so an admin read an empty queue while the server held pending posts - the
           employer was told the post had been sent for approval and the queue said nothing was
           waiting. The role decides the route now, and the fallback stays for a server that carries
           only one of them. */
        var session = window.HYT_SESSION || {};
        var role = String(session.role || (session.user && session.user.role) || '');
        var data = null;
        if (/^admin$/i.test(role)) {
          data = await request('GET', '/approvals');
        } else if (/^employer$/i.test(role)) {
          try {
            data = await request('GET', '/employer/approvals');
          } catch (err) {
            if (!err || (err.status !== 404 && err.status !== 403)) throw err;
            data = await request('GET', '/approvals');
          }
        } else {
          /* The role is not known yet on the first call: guard.js fills the session after it asks
             the server who this is, and this sync can run before that. Ask the admin queue first -
             it refuses a non-admin with 403 - and fall back to the scoped route. */
          try {
            data = await request('GET', '/approvals');
          } catch (err) {
            if (!err || (err.status !== 404 && err.status !== 403)) throw err;
            data = await request('GET', '/employer/approvals');
          }
        }
        return {
          pending: (data && data.pending) || [],
          decided: (data && data.decided) || [],
          counts: (data && data.counts) || { pending: 0, approved_permanent: 0, approved_once: 0, revoked: 0, total: 0 }
        };
      },
      decide: async function (postingId, decision) {
        needSession();
        var data = await request('PATCH', '/approvals/' + encodeURIComponent(postingId), { decision: decision });
        return data && data.posting;
      }
    }
  };

  window.HYT_SERVER = server;
})();
