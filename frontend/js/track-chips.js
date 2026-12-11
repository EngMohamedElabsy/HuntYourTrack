/* What a course's page may say about where the course belongs.
 *
 * The details page used to answer that with a keyword lookup and literal chip lists: a course
 * whose title mentioned "python" was shown six chips under a "Tracks Unlocked" heading, a
 * javascript-shaped course three, a data-shaped course three, and everything else two generic
 * chips that were not topics, not tracks and not career paths - which 91% of the catalogue fell
 * into. None of those labels was a track either: each chip opened a text search, so the heading
 * promised a membership that did not exist.
 *
 * The rule here can be checked against the data:
 *   - a track chip exists only when the row carries a specific track, and it links to the
 *     catalogue filtered to that track (courses.html?track=<id>), not to a text search;
 *   - "general" is the catalogue's catch-all, not a track a course belongs to, so it gets none;
 *   - there is no related-searches block. It was three canned sets of chips keyed off a keyword in
 *     the title - 178 rows got the python set, 666 the data set, 82 the javascript set, and no row
 *     got anything else - so it told a reader which template their course fell into, not where the
 *     course belongs. Deleting it leaves the track chip, which is a fact the catalogue holds.
 */
(function (root) {
  'use strict';

  function trackOf(item) {
    var t = String((item && item.track) || '').trim();
    if (!t || t.toLowerCase() === 'general') return null;
    var label = t;
    try {
      if (root.HYT_LABELS && typeof root.HYT_LABELS.trackLabel === 'function') {
        label = root.HYT_LABELS.trackLabel(t) || t;
      }
    } catch (e) { label = t; }
    return { id: t, label: label, href: 'courses.html?track=' + encodeURIComponent(t) };
  }

  root.HYT_TRACK_CHIPS = { trackOf: trackOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_TRACK_CHIPS;
})(typeof window !== 'undefined' ? window : globalThis);
