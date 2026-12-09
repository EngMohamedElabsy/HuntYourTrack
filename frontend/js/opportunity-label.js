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
 *   5. everything else says "Programme", the neutral label. It is short enough to stay on one
 *      line inside a card button at phone width, where "View programme" wrapped and orphaned its
 *      arrow.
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

  /* Where the link actually ended when it was opened by hand. The record can be an object or the
     string form the manual-postings export writes, so both are read. 83 MaharaTech rows carry
     enrollmentUrl course/view.php?id=N and finalUrl /login/index.php: the URL looks like a course
     page and redirects a guest server-side, which no URL pattern can see. */
  function finalUrlOf(item) {
    var v = item && item.verification;
    if (!v) return '';
    if (typeof v === 'object') return v.finalUrl || v.final_url || '';
    var m = String(v).match(/finalUrl['"]?\s*:\s*['"]([^'"]+)['"]/);
    return m ? m[1] : '';
  }

  function isVerifiedGate(item) {
    var landed = finalUrlOf(item);
    if (!landed) return false;
    var target = (item && (item.enrollmentUrl || item.applyUrl || item.url)) || '';
    if (target && landed === target) return false;
    return isGate(landed);
  }

  /* The course card's button. The row's own verification record is checked first, because that is
     the only place a server-side redirect to a login wall shows up; the URL pattern stays as a
     second net for rows with no verification record. */
  function courseLabelFor(item, url) {
    var target = url || (item && (item.enrollmentUrl || item.url)) || '';
    if (isVerifiedGate(item) || isGate(target)) return 'Log in to view →';
    if (item && item.type === 'Guided Project') return 'View project →';
    return item && item.isFree === true ? 'Enroll Free →' : 'View course →';
  }

  function labelFor(item, url) {
    var override = item && typeof item.actionLabel === 'string' ? item.actionLabel.trim() : '';
    if (override) return override;
    if (isSiteRoot(url)) return 'Visit their site →';
    if (isGate(url)) return 'Log in to view →';
    if (isApplyRoute(url)) return 'Apply Now →';
    return 'Programme →';
  }

  return { isSiteRoot: isSiteRoot, isApplyRoute: isApplyRoute, isGate: isGate, isVerifiedGate: isVerifiedGate, finalUrlOf: finalUrlOf, labelFor: labelFor, courseLabelFor: courseLabelFor };
}));
