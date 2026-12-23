/* HuntYourTrack · post approvals
   Every employer post waits for an admin decision before it goes live.
   Three dispositions, exactly as the owner named them:
     approved_permanent  – approved for good
     approved_once       – approved for this one posting
     revoked             – taken back, the post is not live
   The employer workspace writes the posts, this module reads and decides them, so both
   pages always agree on what is approved.

   Two stores, one vocabulary. With the server on (HYT_API_CONFIG.useServer) the queue
   comes from GET /api/v1/approvals and a decision goes back with PATCH
   /api/v1/approvals/:id, so the employer, the admin and the student see the same
   record. With the server off nothing changes: localStorage on this device. */
(function () {
  'use strict';
  var POSTINGS_KEY = 'hyt_employer_postings_v1';
  var LOG_KEY = 'hyt_approval_log_v1';
  var LABELS = {
    pending: 'Awaiting review',
    approved_permanent: 'Approved permanently',
    approved_once: 'Approved once',
    revoked: 'Approval revoked'
  };
  /* A status the store does not recognise is said out loud rather than read as the queue's own
     word. "Awaiting review" was the fallback, and because isPending() compared the raw value, the
     same unknown row was labelled awaiting review AND filed under decided. */
  var NO_STATUS = 'Status not recorded';

  /* The server's rows, held in the same shape readPosts() already returns, so every
     page render below stays synchronous and unaware of where the row came from. */
  var cache = null;

  function serverMode() {
    return !!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer && window.HYT_SERVER);
  }

  /* Where the queue actually lives, which is not the same question as serverMode() above.
   * server-mode.js hands every call to local-api.js when the page has a demo session, so on the
   * static host the postings and the decisions are in this browser - but this file asked only
   * about useServer and so never read them: the console said "0 Awaiting review" while a posting
   * sat waiting in the store, and a decision would have written a list nothing else reads.
   *
   * Only the queue sync and the decision consult this. The employer page keeps serverMode(), so
   * nothing it renders changes - the first attempt at this fix changed that predicate itself and
   * the employer page stopped loading. */
  function queueMode() {
    if (!window.HYT_SERVER) return false;
    if (typeof window.HYT_SERVER.on === 'function') return !!window.HYT_SERVER.on();
    return serverMode();
  }

  function fromServer(p) {
    var a = p.approval || {};
    return {
      id: p.id,
      title: p.title,
      /* org is the server's name for this field; the demo store writes orgName. Reading only org
         threw the organisation away on any row that came from the store, and the page then printed
         the placeholder over a posting whose employer it knew. */
      org: p.org || p.orgName || null,
      kind: p.kind,
      faculty: p.faculty,
      location: p.location,
      deadline: p.deadline,
      url: p.url,
      description: p.description,
      seat: p.seat,
      status: p.status,
      submittedAt: p.submittedAt || null,
      /* carried through because the queue says a different sentence for a row that came back
         after an employer edited it: an admin reading it is looking at text that changed since it
         was approved, which is not the same as a row nobody has seen */
      resubmittedAt: p.resubmittedAt || null,
      approval: { status: a.status || 'pending', atRecorded: !!a.at, at: a.at || p.submittedAt || null, by: a.by || null, byName: a.byName || null },
      employerId: p.employerId || null,
      /* who published it, which the queue prints and the organisation it is for, which the board
         prints - the row carried only the organisation until the publish form gained its own field */
      employerName: p.employerName || null,
      source: 'server'
    };
  }

  /* Read the queue from the server once, then hand it to the page. Resolves to the
     list it cached; rejects only when the server itself refused. */
  /* When the rows last arrived. The counts above the queue are a copy of something - the server's
     queue, or this browser's - and a copy without the time it was taken is a number nobody can
     date. 0 means nothing has been read yet. */
  var lastSyncedAt = 0;

  function sync() {
    if (!queueMode()) { lastSyncedAt = Date.now(); return Promise.resolve(readPosts()); }
    return window.HYT_SERVER.approvals.list().then(function (res) {
      cache = res.pending.concat(res.decided).map(fromServer);
      lastSyncedAt = Date.now();
      document.dispatchEvent(new CustomEvent('hyt:approvalsSynced', { detail: { counts: res.counts } }));
      return cache;
    });
  }

  /* The employer's own history: the same rows the console reads, read without announcing it.
   * sync() dispatches hyt:approvalsSynced, and the employer page redraws its history when that
   * event fires - so a read that fired it would call itself forever and the page would never
   * finish loading. This is the read that page uses instead. */
  function decidedFromQueue() {
    if (!queueMode()) return Promise.resolve(decided());
    return window.HYT_SERVER.approvals.list().then(function (res) {
      cache = res.pending.concat(res.decided).map(fromServer);
      return decided();
    });
  }

  function readPosts() {
    if (queueMode() && cache) return cache;
    try {
      var p = JSON.parse(localStorage.getItem(POSTINGS_KEY) || '[]');
      return Array.isArray(p) ? p : [];
    } catch (e) { return []; }
  }
  function writePosts(list) {
    localStorage.setItem(POSTINGS_KEY, JSON.stringify(list));
    if (!serverMode()) mirrorOpportunities(list);
  }
  function mirrorOpportunities(list) {
    try {
      var opps = list.filter(function (p) { return p.status === 'Active'; }).map(function (p) {
        return {
          id: p.id, title: p.title, company: orgLabel(p), track: p.faculty,
          location: p.location, deadline: p.deadline, applyUrl: p.url, description: p.description, kind: p.kind
        };
      });
      localStorage.setItem('hytOpportunities', JSON.stringify(opps));
    } catch (e) { /* ignore */ }
  }
  /* The organisation a row belongs to, said once. The record and the queue both print it, and a
     posting with no organisation must still say "Partner Organization" rather than nothing. */
  function orgLabel(post) {
    if (!post) return 'Partner Organization';
    return post.org || post.orgName || 'Partner Organization';
  }
  /* The queue row prints who is hiring. When a posting carries no organisation it says so in a
     sentence rather than leaving a gap: an empty cell in an approval queue reads as "we do not
     know" without admitting it. orgLabel keeps the placeholder the decision record prints, and
     both read the same two fields, so the two lines cannot disagree about the organisation. */
  function orgLine(post) {
    var name = post && (post.org || post.orgName);
    return name ? String(name) : 'No organisation named on this posting';
  }
  /* Who published the row, which is not the organisation it is for. The queue prints this and the
     board prints the organisation: "Posted by Nadia Fahmy" over a card that reads "Fahmy
     Consulting". A record with no poster name (an older row, or the lite store) falls back to the
     organisation it already carried, which is what that row used to print. */
  function posterLabel(post) {
    if (!post) return 'Partner Organization';
    return post.employerName || post.postedBy || post.employer || orgLabel(post);
  }
  function stateOf(post) {
    var a = post.approval || {};
    return {
      status: a.status || 'pending',
      /* The stamp falls back to the posting's own submitted day so the queue can sort rows that
         carry no decision time. `atRecorded` says whether the stamp is the decision's or that
         fallback, so a reader that prints "decided <date>" can tell the difference instead of
         printing the posting's creation as a decision nobody recorded. */
      atRecorded: !!a.at,
      at: a.at || post.submittedAt || null,
      by: a.by || null,
      /* The stored decision carries the admin's id; the server also resolves the name for it.
         The record is read by a person, so the name travels with the state and the page shows it
         in place of the id. */
      byName: a.byName || null,
      label: LABELS[a.status] || NO_STATUS
    };
  }
  /* A posting whose status nobody can read needs a person to look at it, so it belongs in the
     queue, labelled for what it is. It is not "decided": a decision is a value the store knows. */
  function isPending(post) { var s = stateOf(post).status; return s === 'pending' || !LABELS[s]; }
  function pending() { return readPosts().filter(isPending); }
  function decided() {
    return readPosts().filter(function (p) { return !isPending(p); })
      .sort(function (a, b) { return String(stateOf(b).at).localeCompare(String(stateOf(a).at)); });
  }
  /* The queue count is the number of rows waiting for a decision, which is the same set the queue
     list draws. It used to count only rows whose status was exactly 'pending', so a posting whose
     status nobody could read sat in the list under a heading that said nothing was waiting. */
  function counts() {
    var out = { pending: 0, approved_permanent: 0, approved_once: 0, revoked: 0, not_recorded: 0, total: 0 };
    readPosts().forEach(function (p) {
      var s = stateOf(p).status;
      if (isPending(p)) out.pending += 1; else out[s] = (out[s] || 0) + 1;
      if (!LABELS[s]) out.not_recorded += 1;
      out.total += 1;
    });
    return out;
  }
  function readLog() {
    try {
      var l = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }
  function appendLog(post, action, by) {
    var now = new Date().toISOString();
    var log = readLog();
    log.unshift({
      id: 'dec-' + now.replace(/[^0-9]/g, '') + '-' + Math.floor(Math.random() * 1000),
      postId: post.id, title: post.title || 'Untitled post', org: orgLabel(post),
      seat: post.seat || 'Employer seat', kind: post.kind || 'internship',
      action: action, at: now, by: by || 'Admin'
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(0, 200)));
  }

  /* decide() is synchronous on the static site and returns the post, exactly as
     before. With the server on it returns a promise for the recorded post: the
     decision is only real once the server has it. */
  function decide(postId, action, by) {
    if (['approved_permanent', 'approved_once', 'revoked'].indexOf(action) < 0) {
      return queueMode() ? Promise.resolve(null) : null;
    }
    if (queueMode()) {
      return window.HYT_SERVER.approvals.decide(postId, action).then(function (post) {
        var mapped = fromServer(post);
        cache = (cache || []).map(function (p) { return p.id === mapped.id ? mapped : p; });
        appendLog(mapped, action, by);
        document.dispatchEvent(new CustomEvent('hyt:approvalsSynced', { detail: { post: mapped } }));
        return mapped;
      });
    }
    var list = readPosts();
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === postId) { idx = i; break; }
    if (idx < 0) return null;
    var post = list[idx];
    var now = new Date().toISOString();
    post.approval = { status: action, at: now, by: by || 'Admin' };
    if (action === 'revoked') post.status = 'Revoked';
    else post.status = 'Active';
    list[idx] = post;
    writePosts(list);
    appendLog(post, action, by);
    return post;
  }
  function label(status) { return LABELS[status] || NO_STATUS; }
  function when(iso) {
    if (!iso) return 'date not recorded';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var diff = Math.round((Date.now() - d.getTime()) / 60000);
    if (diff < 1) return 'just now';
    if (diff < 60) return diff + ' min ago';
    if (diff < 1440) return Math.round(diff / 60) + ' h ago';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  window.HYT_APPROVALS = {
    POSTINGS_KEY: POSTINGS_KEY, LOG_KEY: LOG_KEY, serverMode: serverMode, queueMode: queueMode, sync: sync, decidedFromQueue: decidedFromQueue,
    lastSyncedAt: function () { return lastSyncedAt; },
    readPosts: readPosts, writePosts: writePosts, stateOf: stateOf, orgLabel: orgLabel, orgLine: orgLine, posterLabel: posterLabel, pending: pending, decided: decided,
    counts: counts, readLog: readLog, decide: decide, label: label, when: when, isPending: isPending
  };
})();
