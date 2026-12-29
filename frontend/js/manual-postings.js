/* Hand-added postings.
 *
 * Some providers will never be reachable from a collector, so an administrator adds those rows by
 * hand through the local admin screen (npm run admin:manual). They ship in their own file,
 * data/manual-postings.json, and are read here beside the collected data. Nothing in this file
 * touches a catalog file, and counts.json is still built from the collected files alone, so a
 * hand-added row can never pass itself off as something a collector fetched.
 *
 * A row is marked on the page wherever it appears: it carries source "manual" and the block that
 * names who added it, when, and which page its facts were read from.
 */
(function () {
  'use strict';

  var BASE = /\/pages\//.test(window.location.pathname) ? '../data/' : 'data/';
  /* The rule that decides which hand-added rows are drawn is its own file, loaded before this one on
     every page and required by the producer that writes counts.json. Checked at load, not at the
     first row: a page that skipped it would otherwise draw every row and count a dead link, which is
     the silent version of the mistake this rule exists to stop. */
  if (!window.HYT_MANUAL_ROW_VISIBLE || typeof window.HYT_MANUAL_ROW_VISIBLE.isDrawable !== 'function') {
    throw new Error('js/manual-row-visible.js must load before js/manual-postings.js');
  }
  var loading = null;

  /* The day the file itself records for its rows - the set's own date, not the catalogue's.
     The front door counts these rows in its course total, so the line that dates that total has
     to be able to date this part of it too. */
  var generated = '';

  function load() {
    if (loading) return loading;
    /* the page's data cache: the admin panel reads this same file, and two plain fetches of it
       are two requests for one answer. The cache keeps the no-cache read per page load. */
    var read = window.HYT_FETCH_RESP ? window.HYT_FETCH_RESP(BASE + 'manual-postings.json', { cache: 'no-cache' })
                                     : fetch(BASE + 'manual-postings.json', { cache: 'no-cache' });
    loading = read
      .then(function (r) { return r.ok ? r.json() : { rows: [] }; })
      .catch(function () { return { rows: [] }; })
      .then(function (doc) {
        if (doc && typeof doc.generated === 'string') generated = doc.generated;
        return doc && Array.isArray(doc.rows) ? doc.rows : [];
      });
    return loading;
  }

  /* A row whose link the last health pass recorded as dead is not offered.
   *
   * scripts/ci/manual-link-health.js decides the verdict by where the request landed, and 15 of the
   * 457 rows came back dead: the host answered with its own error page, or did not answer at all.
   * The details page already refuses to put a button on one of those links, but the card was still
   * in the list and still counted, so the courses page offered 15 courses whose own record says the
   * link does not answer. The row stays in manual-postings.json - that file is the administrator's
   * ledger, and the verdict is only useful if it is visible there - and byId still finds it, so a
   * saved row or an old link opens the page that explains it. Only the list and the count drop it. */
  function showable(row) {
    /* The rule itself lives in js/manual-row-visible.js (see the check at the top of this file). */
    return window.HYT_MANUAL_ROW_VISIBLE.isDrawable(row);
  }

  function forKind(kind) {
    return load().then(function (rows) {
      return rows.filter(function (row) { return row && row.kind === kind && showable(row); });
    });
  }

  /* Every row of a kind in the file, dead links included: the administrator's own record of what
     was added, which is not the same number as the list the catalogue draws. A page that says how
     many rows an administrator added asks this; a page that counts what it lists asks forKind. */
  function ledgerForKind(kind) {
    return load().then(function (rows) {
      return rows.filter(function (row) { return row && row.kind === kind; });
    });
  }

  /* One hand-added row by id, from this file alone.
   *
   * A hand-added course is in neither courses-catalog.json nor its shards: it ships here. The detail
   * page asks for it before it reaches for the catalogue, so a course an administrator added costs
   * this file (28 KB gzipped) instead of the 1.77 MB catalogue and its whole-catalogue parse. */
  function byId(id) {
    if (id === undefined || id === null || String(id) === '') return Promise.resolve(null);
    var wanted = String(id);
    return load().then(function (rows) {
      for (var i = 0; i < rows.length; i += 1) {
        if (rows[i] && String(rows[i].id) === wanted) return rows[i];
      }
      return null;
    });
  }

  var byProvider = null;
  function coursesByProvider() {
    if (byProvider) return byProvider;
    byProvider = load().then(function (rows) {
      var map = {};
      rows.forEach(function (row) {
        if (!row || row.kind !== 'course' || !showable(row)) return;
        var name = String(row.provider || '').trim();
        if (!name) return;
        (map[name] = map[name] || []).push(row);
      });
      return map;
    });
    return byProvider;
  }

  function urlOf(row) {
    if (!row) return '';
    if (row.kind === 'job') return row.apply_url || '';
    if (row.kind === 'internship') return row.applyUrl || '';
    return row.enrollmentUrl || '';
  }

  function isManual(row) {
    return !!row && (row.source === 'manual' || !!(row.manual && typeof row.manual === 'object'));
  }

  function addedOn(row) {
    var stamp = row && row.manual && row.manual.addedAt;
    if (!stamp) return '';
    var date = new Date(stamp);
    if (isNaN(date.getTime())) return '';
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function checkedOn(row) {
    var stamp = row && row.verification && row.verification.checkedAt;
    return stamp ? String(stamp) : '';
  }

  /* The same sentence everywhere a hand-added row is shown, so it never reads as a collected one. */
  function note(row) {
    if (!isManual(row)) return '';
    var who = row.manual && row.manual.addedBy ? row.manual.addedBy : 'an administrator';
    var when = addedOn(row);
    return 'Added by ' + who + (when ? ' on ' + when : '') + (checkedOn(row) ? ' · link checked ' + checkedOn(row) : '');
  }

  /* A pill for the card's tag row. Empty string for a collected row, so a caller can paste it in. */
  function badge(row) {
    if (!isManual(row)) return '';
    return '<span class="hyt-tag-pill hyt-tag-pill--manual" title="' + escapeAttr(note(row)) + '">Added by admin</span>';
  }

  function escapeAttr(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Add hand-added rows to a collected list, skipping one that is already there by id or link. */
  function merge(list, rows) {
    var out = Array.isArray(list) ? list.slice() : [];
    var seenIds = {};
    var seenUrls = {};
    out.forEach(function (row) {
      if (!row) return;
      if (row.id) seenIds[String(row.id)] = true;
      var url = urlOf(row);
      if (url) seenUrls[url] = true;
    });
    (rows || []).forEach(function (row) {
      if (!row) return;
      if (row.id && seenIds[String(row.id)]) return;
      var url = urlOf(row);
      if (url && seenUrls[url]) return;
      out.push(row);
      if (row.id) seenIds[String(row.id)] = true;
      if (url) seenUrls[url] = true;
    });
    return out;
  }

  window.HYT_MANUAL = {
    load: load,
    forKind: forKind,
    ledgerForKind: ledgerForKind,
    /* The one rule for "is this row in the list the catalogue draws". A page that counts hand-added
       rows has to ask it here, and it has to say which of the two it is counting: the ledger
       (ledgerForKind) or the list the catalogue draws (forKind). They differ by the rows whose link
       the health pass recorded as dead, and a sentence that mixes them is a sentence with two
       totals in it. */
    showable: showable,
    /* The hand-added courses a provider holds, by the name its rows carry. The provider page and the
       directory count a provider's courses from this beside the collected map, so the filter, the
       card and the page cannot disagree about a provider whose courses were added by hand. */
    coursesByProvider: coursesByProvider,
    byId: byId,
    merge: merge,
    badge: badge,
    note: note,
    isManual: isManual,
    addedOn: addedOn,
    generated: function () { return generated; },
    urlOf: urlOf
  };
})();
