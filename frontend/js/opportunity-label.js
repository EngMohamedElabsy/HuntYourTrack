/* The label on an opportunity card's button has to match where the button goes.
 *
 * "Apply Now" is a promise: it says an application form is behind this link. A URL that is the
 * organisation's own front page, or a page describing a programme, breaks that promise. NTI's
 * summer-training page is the case that surfaced it: it describes a four-week programme and
 * carries no application link at all, and the button still said "Apply Now".
 *
 * So the label is decided by evidence, in this order:
 *   1. a per-row override in the opportunity data (actionLabel), for a row that needs a human
 *      correction without changing the rule;
 *   2. a site root ("https://example.com/" with no path) says "Visit their site";
 *   3. a URL whose path carries an application-ish token says "Apply Now";
 *   4. everything else says "View programme", the neutral label. It stays one line on the card,
 *      because a button that wraps and orphans its arrow reads as a layout accident.
 *
 * A neutral label costs one extra tap. A false promise costs a student who thinks they applied.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_OPP_LABEL = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var SITE_ROOT = /^https?:\/\/[^/]+\/?$/i;

  /* Kept tight on purpose: a token has to be about applying, registering, or a listing of open
     roles. "programme", "training", "season" and "events" are deliberately absent, because a page
     with those words describes the thing rather than taking an application for it. */
  var APPLY_TOKEN = /(apply|application|register|registration|enrol|enroll|join|form|careers|jobs|vacanc|position|opening)/i;

  function isSiteRoot(url) {
    return SITE_ROOT.test(String(url == null ? '' : url));
  }

  function isApplyRoute(url) {
    return APPLY_TOKEN.test(String(url == null ? '' : url));
  }

  function labelFor(item, url) {
    var override = item && typeof item.actionLabel === 'string' ? item.actionLabel.trim() : '';
    if (override) return override;
    if (isSiteRoot(url)) return 'Visit their site →';
    if (isApplyRoute(url)) return 'Apply Now →';
    return 'View programme →';
  }

  return { isSiteRoot: isSiteRoot, isApplyRoute: isApplyRoute, labelFor: labelFor };
}));
