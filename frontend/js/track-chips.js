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
 *   - related searches stay, because they are useful, and they are named as searches and never
 *     offered as tracks.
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

  /* The searches the old rule offered, unchanged in what they search for: what changed is that
     they are labelled as searches and are never presented as the course's tracks. */
  var BRANCHES = [
    { match: /\bpython\b/, searches: [
      { label: 'AI & Deep Learning', query: 'AI' },
      { label: 'Full-Stack Web (Django/FastAPI)', query: 'Web' },
      { label: 'Data Science & Analytics', query: 'Data Science' },
      { label: 'Math & Scientific Graphing', query: 'Mathematics' },
      { label: 'Game Dev & Simulation', query: 'Game' },
      { label: 'Automation & Scripting', query: 'Automation' }
    ] },
    { match: /(javascript|typescript|react|node)/, searches: [
      { label: 'Full-Stack Web', query: 'Full-Stack' },
      { label: 'Mobile Apps (React Native)', query: 'Mobile' },
      { label: 'Cloud & Serverless APIs', query: 'Cloud' }
    ] },
    { match: /(sql|data|excel|power bi)/, searches: [
      { label: 'Business Intelligence', query: 'Business Intelligence' },
      { label: 'Data Engineering', query: 'Data Engineering' },
      { label: 'FinTech & Analytics', query: 'FinTech' }
    ] }
  ];

  function relatedSearches(item) {
    var text = [item && item.title, item && item.titleEn, item && item.track, item && item.faculty]
      .concat((item && item.skills) || [])
      .join(' ')
      .toLowerCase();
    for (var i = 0; i < BRANCHES.length; i++) {
      if (BRANCHES[i].match.test(text)) {
        return BRANCHES[i].searches.map(function (s) {
          return { label: s.label, href: 'courses.html?q=' + encodeURIComponent(s.query) };
        });
      }
    }
    /* no branch matches: there is nothing to search for, and the old fallback pair - the two
       chips that were not topics, tracks or career paths - is gone rather than renamed */
    return [];
  }

  root.HYT_TRACK_CHIPS = { trackOf: trackOf, relatedSearches: relatedSearches };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.HYT_TRACK_CHIPS;
})(typeof window !== 'undefined' ? window : globalThis);
