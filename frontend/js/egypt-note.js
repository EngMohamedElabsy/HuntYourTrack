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
 *   added      data/manual-postings.json, rows whose kind is course and whose country is Egypt
 *   providers  data/earth-pins.json, the Egypt pin - providers whose recorded country is Egypt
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

  /* The opening the card prints in bold: what the number is, and which number. */
  function lead(c) {
    return 'Egypt \u00b7 ' + fmt(c.total) + ' courses:';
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

  function load(base) {
    var b = base || dataBase();
    return Promise.all([
      get(b + 'country-courses.json'),
      get(b + 'earth-pins.json'),
      get(b + 'manual-postings.json')
    ]).then(function (res) {
      var byCountry = res[0], pins = (res[1] && res[1].pins) || [], rows = (res[2] && res[2].rows) || [];
      if (!byCountry || !pins.length) return null;
      var collected = 0;
      Object.keys(byCountry).forEach(function (k) { if (isEgypt(k)) collected += n(byCountry[k]); });
      var added = rows.filter(function (r) {
        return r && r.kind === 'course' && isEgypt(r.country);
      }).length;
      var providers = pins.reduce(function (a, p) {
        return isEgypt(p && p.country) ? a + n(p.count) : a;
      }, 0);
      return counts(collected, added, providers);
    });
  }

  window.HYT_EGYPT_NOTE = { counts: counts, lead: lead, body: body, text: text, load: load };
})();
