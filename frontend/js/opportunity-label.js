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
 *   3. a URL that is an authentication or enrolment gate says "Log in to view": the visitor will
 *      be asked for an account before they see anything, and calling that "Apply Now" is the
 *      false promise this rule exists to remove. A gate is checked before an application route,
 *      so an enrolment path can never read as an application;
 *   4. a URL whose path carries an application-ish token says "Apply Now";
 *   5. everything else says "View programme", the neutral label. It stays one line on the card,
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
     with those words describes the thing rather than taking an application for it. "enrol" is not
     here either: enrolment demands an account before it shows anything, so it is a gate below. */
  var APPLY_TOKEN = /(apply|application|register|registration|join|form|careers|jobs|vacanc|position|opening)/i;

  /* A wall, not a door. MaharaTech's course rows all point at /login/index.php because every
     per-course page sits behind enrolment; the label has to say an account is needed rather than
     pretending the link opens the course or takes an application. */
  var GATE_TOKEN = /(^|[/\-_.?=&])(login|log-in|log_in|signin|sign-in|sign_in|enrol|enroll|sso|saml|auth)([/\-_.?=&]|$)/i;

  function isSiteRoot(url) {
    return SITE_ROOT.test(String(url == null ? '' : url));
  }

  function isApplyRoute(url) {
    return APPLY_TOKEN.test(String(url == null ? '' : url));
  }

  function isGate(url) {
    return GATE_TOKEN.test(String(url == null ? '' : url));
  }

  function labelFor(item, url) {
    var override = item && typeof item.actionLabel === 'string' ? item.actionLabel.trim() : '';
    if (override) return override;
    if (isSiteRoot(url)) return 'Visit their site →';
    if (isGate(url)) return 'Log in to view →';
    if (isApplyRoute(url)) return 'Apply Now →';
    return 'View programme →';
  }

  return { isSiteRoot: isSiteRoot, isApplyRoute: isApplyRoute, isGate: isGate, labelFor: labelFor };
}));
