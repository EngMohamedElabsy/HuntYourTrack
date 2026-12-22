/* HuntYourTrack · the Egyptian count sentence, and the one computation behind it.
 *
 * Two surfaces print this sentence: the landing globe's note under the hero card, and the courses
 * page's note under its count when the region filter is Egypt. Both used to carry the sentence as
 * typed copy, numbers included, so the words could only drift from the data they describe - and a
 * typed number cannot be checked by a reader against anything.
 *
 * Now both call load() and print what it returns. The counts are read here, once:
 *
 *   collected  data/country-courses.json, the "Egypt" key - the rows a collector fetched
 *   added      data/manual-postings.json, rows whose kind is course, whose country is Egypt, and
 *              whose link the health pass has not recorded as dead - the same rows the catalogue
 *              draws and counts, through HYT_MANUAL's own rule
 *   providers  data/earth-pins.json, the Egypt pin - providers whose recorded country is Egypt
 *
 * The added count used to be every course row in the ledger: 457. The catalogue draws 442 of them,
 * because 15 rows whose link no longer answers are not offered, and it says so on its own line. So
 * one screen printed "460 records ... 442 added by admin" over "Egypt, 475 courses ... 457 added by
 * hand" - two totals for one list, differing by exactly the rows the catalogue declines to show.
 * The ledger is still the administrator's record of what was added; this sentence counts the list.
 *
 * total is collected + added, added up here rather than typed anywhere, so the parts and the total
 * the rail prints cannot disagree. The provider count is the providers based in Egypt, not the
 * providers offering those courses, and the sentence says which is which.
 *
 * If a file does not arrive, load() resolves with null and the caller prints nothing: a sentence
 * about numbers that could not be read is worse than no sentence.
 */
(function () {
  'use strict';

  function n(v) { return Number(v) || 0; }
  function fmt(v) { return n(v).toLocaleString('en-US'); }
  function isEgypt(v) { return String(v == null ? '' : v).trim().toLowerCase() === 'egypt'; }

  /* The three numbers, and the total they add up to. Nothing else may compute these. */
  function counts(collected, added, providers) {
    var c = n(collected), a = n(added);
    return { collected: c, added: a, total: c + a, providers: n(providers) };
  }

  /* The opening the card prints in bold: which country the sentence is about. No number in it -
     the rail on the same card already prints Egypt's count and marks the typed part, so a total
     here printed one figure twice on one screen. What this sentence owes the reader is the
     explanation under it, and that is what follows. */
  function lead() {
    return 'Egypt:';
  }

  /* Everything after the opening. Each count is the one in `c`, never a literal. */
  function body(c) {
    return fmt(c.collected) + ' fetched by the collector from Egyptian providers\u2019 own pages,'
      + ' and ' + fmt(c.added) + ' added by hand from the providers\u2019 pages, each link opened'
      + ' by hand when it was added. The ' + fmt(c.providers) + ' providers based in Egypt are not'
      + ' ' + fmt(c.providers) + ' courses: most are universities and institutes that publish'
      + ' programmes, not individual courses with a page of their own. A programme is not a course,'
      + ' so it adds no row here.';
  }

  function text(c) {
    return lead(c) + ' ' + body(c);
  }

  /* Where the data lives depends on the depth of the page: pages/*.html sit one level down. */
  function dataBase() {
    return /\/pages\//.test(location.pathname) ? '../data/' : 'data/';
  }

  function get(url) {
    return fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  /* The hand-added rows the catalogue actually lists. js/manual-postings.js owns that rule and
     applies it for the courses page; asking it here is what keeps one screen from printing two
     totals. A page that did not load that file still gets the same predicate, so the number does
     not change with the order the scripts happen to run in. */
  function addedRows(b) {
    if (window.HYT_MANUAL && typeof window.HYT_MANUAL.forKind === 'function') {
      return window.HYT_MANUAL.forKind('course').then(function (rows) { return rows || []; })
        .catch(function () { return []; });
    }
    return get(b + 'manual-postings.json').then(function (doc) {
      var rows = (doc && doc.rows) || [];
      return rows.filter(function (r) {
        if (!r || r.kind !== 'course') return false;
        var verdict = r.verification && r.verification.verdict;
        return String(verdict || '') !== 'dead';
      });
    });
  }

  function load(base) {
    var b = base || dataBase();
    return Promise.all([
      get(b + 'country-courses.json'),
      get(b + 'earth-pins.json'),
      addedRows(b)
    ]).then(function (res) {
      var byCountry = res[0], pins = (res[1] && res[1].pins) || [], rows = res[2] || [];
      if (!byCountry || !pins.length) return null;
      var collected = 0;
      Object.keys(byCountry).forEach(function (k) { if (isEgypt(k)) collected += n(byCountry[k]); });
      var added = rows.filter(function (r) { return isEgypt(r.country); }).length;
      var providers = pins.reduce(function (a, p) {
        return isEgypt(p && p.country) ? a + n(p.count) : a;
      }, 0);
      return counts(collected, added, providers);
    });
  }

  window.HYT_EGYPT_NOTE = { counts: counts, lead: lead, body: body, text: text, load: load };
})();
