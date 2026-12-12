/* The CV check result, kept across a reload.
 *
 * The page scores a CV in the browser and used to hold the answer in memory only: the tile read
 * "56 overlap with the postings shown" and a reload put it back to "No CV read yet". A student who
 * checked a CV, opened a posting and came back had to upload the file again.
 *
 * The record is one per account, keyed the way achievements and roadmap plans are keyed
 * (js/achievements.js userKey, js/roadmap-graph.js userKey): a shared machine does not hand the
 * next person the last person's score, and a visitor with no session writes under 'guest'.
 * The stored row carries the moment it was read, because the site's rule is that a figure says
 * how old it is; the page prints that age rather than presenting an old score as a fresh one. */
(function () {
  'use strict';
  var VERSION = 1;
  var KEY_PREFIX = 'hyt_cv_result';

  function storage() {
    try { return window.localStorage || null; } catch (err) { return null; }
  }

  function userKey() {
    var raw = null;
    try {
      raw = window.sessionStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_session_user')
        || window.localStorage.getItem('hyt_mock_user')
        || window.localStorage.getItem('hyt_user');
    } catch (e) { raw = null; }
    if (!raw) return 'guest';
    var id = raw;
    try {
      var u = JSON.parse(raw);
      if (u && typeof u === 'object') id = u.id || u.userId || u.email || u.username || 'guest';
      else if (typeof u === 'string') id = u;
    } catch (e) { /* a plain string id */ }
    return String(id || 'guest').replace(/[^A-Za-z0-9._@-]/g, '_').slice(0, 80) || 'guest';
  }

  function key() { return KEY_PREFIX + '::' + userKey(); }

  /* Only a row this module wrote is a row this module reads: a number that is not a number, or a
     record from another version, is absence rather than a figure. */
  function clean(row) {
    if (!row || typeof row !== 'object') return null;
    if (Number(row.version) !== VERSION) return null;
    var score = Number(row.score);
    var at = Number(row.at);
    if (!isFinite(score) || !isFinite(at) || at <= 0) return null;
    return {
      version: VERSION,
      score: score,
      max: isFinite(Number(row.max)) ? Number(row.max) : 0,
      basis: typeof row.basis === 'string' ? row.basis : '',
      skills: isFinite(Number(row.skills)) ? Number(row.skills) : 0,
      postings: isFinite(Number(row.postings)) ? Number(row.postings) : 0,
      at: at
    };
  }

  function save(result) {
    var s = storage();
    if (!s || !result) return null;
    var row = clean({
      version: VERSION,
      score: result.score,
      max: result.max,
      basis: result.basis,
      skills: result.skills,
      postings: result.postings,
      at: Date.now()
    });
    if (!row) return null;
    try { s.setItem(key(), JSON.stringify(row)); } catch (e) { return null; }
    return row;
  }

  function load() {
    var s = storage();
    if (!s) return null;
    var raw = null;
    try { raw = s.getItem(key()); } catch (e) { return null; }
    if (!raw) return null;
    try { return clean(JSON.parse(raw)); } catch (e) { return null; }
  }

  function clear() {
    var s = storage();
    if (!s) return;
    try { s.removeItem(key()); } catch (e) { /* nothing to remove */ }
  }

  /* "read just now", "read 4 minutes ago", "read 3 hours ago", and past a day the absolute stamp
     the rest of the site prints. A score with no age is a score that claims to be current. */
  function ageText(at, now) {
    var t = Number(at);
    if (!isFinite(t) || t <= 0) return '';
    var ms = (isFinite(Number(now)) ? Number(now) : Date.now()) - t;
    if (ms < 0) ms = 0;
    var mins = Math.floor(ms / 60000);
    if (mins < 1) return 'read just now';
    if (mins < 60) return 'read ' + mins + ' minute' + (mins === 1 ? '' : 's') + ' ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return 'read ' + hours + ' hour' + (hours === 1 ? '' : 's') + ' ago';
    var d = new Date(t);
    var stamp = d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    return 'read ' + stamp;
  }

  window.HYT_CV_RESULT = { key: key, save: save, load: load, clear: clear, ageText: ageText, VERSION: VERSION };
})();
