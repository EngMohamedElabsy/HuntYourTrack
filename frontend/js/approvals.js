/* HuntYourTrack · post approvals
   Every employee and provider post waits for an admin decision before it goes live.
   Three dispositions, exactly as the owner named them:
     approved_permanent  – approved for good
     approved_once       – approved for this one posting
     revoked             – taken back, the post is not live
   The employer workspace writes the posts, this module reads and decides them, so both
   pages always agree on what is approved. Stored in localStorage on this device. */
(function () {
  'use strict';
  var POSTINGS_KEY = 'hyt_employer_postings_v1';
  var LOG_KEY = 'hyt_approval_log_v1';
  var LABELS = {
    pending: 'Awaiting admin review',
    approved_permanent: 'Approved permanently',
    approved_once: 'Approved once',
    revoked: 'Revoked'
  };

  function readPosts() {
    try {
      var p = JSON.parse(localStorage.getItem(POSTINGS_KEY) || '[]');
      return Array.isArray(p) ? p : [];
    } catch (e) { return []; }
  }
  function writePosts(list) {
    localStorage.setItem(POSTINGS_KEY, JSON.stringify(list));
    mirrorOpportunities(list);
  }
  function mirrorOpportunities(list) {
    try {
      var opps = list.filter(function (p) { return p.status === 'Active'; }).map(function (p) {
        return {
          id: p.id, title: p.title, company: p.org || 'Partner Organization', track: p.faculty,
          location: p.location, deadline: p.deadline, applyUrl: p.url, description: p.description, kind: p.kind
        };
      });
      localStorage.setItem('hytOpportunities', JSON.stringify(opps));
    } catch (e) { /* ignore */ }
  }
  function stateOf(post) {
    var a = post.approval || {};
    return {
      status: a.status || 'pending',
      at: a.at || post.submittedAt || null,
      by: a.by || null,
      label: LABELS[a.status || 'pending'] || 'Awaiting admin review'
    };
  }
  function isPending(post) { return stateOf(post).status === 'pending'; }
  function pending() { return readPosts().filter(isPending); }
  function decided() {
    return readPosts().filter(function (p) { return !isPending(p); })
      .sort(function (a, b) { return String(stateOf(b).at).localeCompare(String(stateOf(a).at)); });
  }
  function counts() {
    var out = { pending: 0, approved_permanent: 0, approved_once: 0, revoked: 0, total: 0 };
    readPosts().forEach(function (p) { var s = stateOf(p).status; out[s] = (out[s] || 0) + 1; out.total += 1; });
    return out;
  }
  function readLog() {
    try {
      var l = JSON.parse(localStorage.getItem(LOG_KEY) || '[]');
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }
  function decide(postId, action, by) {
    if (['approved_permanent', 'approved_once', 'revoked'].indexOf(action) < 0) return null;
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
    var log = readLog();
    log.unshift({
      id: 'dec-' + now.replace(/[^0-9]/g, '') + '-' + Math.floor(Math.random() * 1000),
      postId: postId, title: post.title || 'Untitled post', org: post.org || 'Partner Organization',
      seat: post.seat || 'Provider seat', kind: post.kind || 'internship',
      action: action, at: now, by: by || 'Admin'
    });
    localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(0, 200)));
    return post;
  }
  function label(status) { return LABELS[status] || LABELS.pending; }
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
    POSTINGS_KEY: POSTINGS_KEY, LOG_KEY: LOG_KEY,
    readPosts: readPosts, writePosts: writePosts, stateOf: stateOf, pending: pending, decided: decided,
    counts: counts, readLog: readLog, decide: decide, label: label, when: when, isPending: isPending
  };
})();
