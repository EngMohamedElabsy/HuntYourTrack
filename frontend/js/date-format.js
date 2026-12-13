/* One reader for every date the student pages print.
 *
 * Two shapes arrive from the account: an ISO instant ("2026-12-12T18:08:38.000Z") and, from older
 * rows, a raw MySQL string with no zone at all ("2026-12-12 18:08:38"). A raw string parsed by the
 * browser is read as the viewer's own wall clock, so the same moment printed two hours behind for a
 * Cairo reader. So:
 *
 *   - an instant is parsed as an instant and rendered in the reader's local time;
 *   - a date with no time ("2026-12-12") is a calendar day, rendered as that day;
 *   - a value with no zone is a bug in the source, not something this file guesses about: it is
 *     reported once in the console, and the page prints nothing rather than a time that is wrong.
 *
 * Every student surface that shows a date goes through here, so the same moment never reads two
 * ways on two pages.
 */
(function (window) {
  'use strict';

  var warned = {};

  function raw(value) {
    if (value === null || value === undefined) return '';
    return String(value).trim();
  }

  /* A calendar day, with no time in it: "2026-12-12". */
  function isDay(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }

  /* A value that says which instant it is: a trailing Z or an explicit offset. */
  function hasZone(s) { return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s); }

  /* A raw MySQL DATETIME: a full date and time with nothing saying which zone. */
  function isZoneless(s) { return /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(s); }

  function report(value, where) {
    var key = String(where || '') + '|' + raw(value);
    if (warned[key]) return;
    warned[key] = true;
    if (window.console && console.warn) {
      console.warn('[hyt] a date arrived with no time zone, so the page is not printing it: '
        + JSON.stringify(raw(value)) + (where ? ' (' + where + ')' : '')
        + '. The endpoint should send an ISO instant.');
    }
  }

  /* The instant a value names, or null when it names none. */
  function instant(value, where) {
    var s = raw(value);
    if (!s) return null;
    if (isDay(s)) return new Date(s + 'T00:00:00');
    if (isZoneless(s)) { report(s, where); return null; }
    if (!hasZone(s)) {
      var d0 = new Date(s);
      if (isNaN(d0.getTime())) { report(s, where); return null; }
      return d0;
    }
    var d = new Date(s);
    if (isNaN(d.getTime())) { report(s, where); return null; }
    return d;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* A day, as the reader's locale writes it: "12 Dec 2026". */
  function day(value, where) {
    var d = instant(value, where);
    if (!d) return '';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /* A day and a clock time in the reader's own zone: "12 Dec 2026, 18:08". */
  function stamp(value, where) {
    var d = instant(value, where);
    if (!d) return '';
    return d.toLocaleString(undefined, {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  /* The local calendar day of an instant, as yyyy-mm-dd, for grouping by day. */
  function dayKey(value, where) {
    var d = instant(value, where);
    if (!d) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  window.HYT_TIME = { instant: instant, day: day, stamp: stamp, dayKey: dayKey, isDay: isDay, isZoneless: isZoneless };
})(window);
