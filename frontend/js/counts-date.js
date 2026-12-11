/**
 * How old the figures are.
 *
 * Every number on these pages is computed from a file that a harvest wrote, so a figure with no
 * date is a claim about right now that nobody can check. counts.json carries the day its figures
 * were computed in `generated`; this prints that day beside the figures instead of typing it into
 * the page, because a date typed into markup goes stale exactly like a number typed into a test.
 *
 * The date is the catalogue's, not the jobs feed's: these figures count the catalogue, and the
 * postings carry their own date on the page that shows them. tests/date-fields.test.js holds the
 * rule that a surface dates itself from the file it describes.
 *
 *   <span data-counts-date></span>   ->   as of December 11, 2026
 *
 * The sentence is the one the courses page prints over its own count line, in the same words, so
 * one fact does not read two ways on two pages. The node may not exist when this runs: the admin
 * dashboard builds its tiles, and the line under them, after its own read. So the fill watches for
 * the node rather than assuming it is in the markup already.
 *
 * Loaded after data-cache.js (one read of counts.json, shared by the page).
 */
(function () {
  'use strict';

  var ATTR = 'data-counts-date';
  var sentence = '';
  var started = false;

  function paint() {
    if (!sentence) return;
    var nodes = document.querySelectorAll('[' + ATTR + ']');
    Array.prototype.forEach.call(nodes, function (el) {
      var lead = el.getAttribute('data-counts-date-lead') || 'as of';
      var text = lead + ' ' + sentence;
      // writing the same string again would fire the observer below for ever
      if (el.textContent !== text) el.textContent = text;
    });
  }

  function start() {
    if (started || !document.querySelectorAll('[' + ATTR + ']').length) return;
    started = true;
    var base = /\/pages\//.test(location.pathname) ? '../data/' : 'data/';
    var url = base + 'counts.json';
    var read = window.HYT_FETCH_JSON
      ? window.HYT_FETCH_JSON(url)
      : fetch(url).then(function (r) { return r.ok ? r.json() : null; });
    read.then(function (counts) {
      var day = counts && counts.generated;
      if (!day) return;
      sentence = new Date(day + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
      paint();
    }).catch(function () { /* a figure with no date is worse than one with, but not worth an error */ });
  }

  function boot() {
    start();
    if (!window.MutationObserver) return;
    var queued = false;
    var mo = new MutationObserver(function () {
      if (queued) return;
      queued = true;
      var run = function () { queued = false; paint(); start(); };
      if (window.requestAnimationFrame) window.requestAnimationFrame(run);
      else setTimeout(run, 16);
    });
    mo.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
