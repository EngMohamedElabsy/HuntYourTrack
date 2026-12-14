/* HuntYourTrack · the frame's figures and empty state, for the student pages that are
   not the dashboard.
 *
 * The approved student design set draws a row of figure cards at the head of a page and,
 * when a page has nothing to draw yet, one block that says what is missing and what to do
 * about it. The dashboard builds both in js/student-frame.js out of the dashboard's own
 * blocks; the roadmap page and the CV page are separate documents, so the two shapes they
 * share live here instead of being written a third time in each page.
 *
 * The rules this file keeps, and why:
 *
 *   - A figure is drawn as a dash and stays a dash until the read that owns it answers.
 *     Nothing here prints a zero as a stand-in for "not read": a zero is a fact and a dash
 *     is the absence of one, and a page that prints 0 where it means "we do not know yet"
 *     is a page that lies for as long as the read is slow.
 *   - The row is drawn by the page, and each card is filled by whoever owns that figure,
 *     one card at a time, so a read that fails costs its own card and no other.
 *   - Nothing is invented: no default value, no caption that claims a source the page did
 *     not read.
 *
 * The markup is the frame's own (.hyt-kpi-grid / .hyt-kpi-card and their parts, and
 * .sf-empty), so the cards are styled by css/student-frame.css and this file carries no
 * colour, radius or shadow of its own.
 */
(function (window, document) {
  'use strict';

  var DASH = '\u2014';

  /* The same four marks js/student-frame.js draws, path for path, so a figure card looks
     the same on every student page. */
  var ICON = {
    saved: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg>',
    roadmaps: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    cv: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    next: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"/><path d="m13 6 6 6-6 6"/></svg>',
    kept: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z"/><path d="M8 12h8M8 16h5"/></svg>'
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function card(def) {
    return '<div class="hyt-kpi-card" data-figure="' + esc(def.key) + '">'
      + '<div class="hyt-kpi-icon-badge" aria-hidden="true">' + (ICON[def.icon] || ICON.saved) + '</div>'
      + '<div class="hyt-kpi-label">' + esc(def.label) + '</div>'
      + '<div class="hyt-kpi-value">' + DASH + '</div>'
      + '<div class="hyt-kpi-caption"></div>'
      + '</div>';
  }

  /* Draw the row. Every card starts at a dash, which is what "not read yet" looks like. */
  function figures(host, defs) {
    var box = typeof host === 'string' ? document.getElementById(host) : host;
    if (!box) return null;
    box.classList.add('hyt-kpi-grid');
    box.innerHTML = (defs || []).map(card).join('');
    return box;
  }

  /* Fill one card. `value` null/undefined leaves the dash: a card is only ever changed by
     the answer that owns it. */
  function set(host, key, value, caption) {
    var box = typeof host === 'string' ? document.getElementById(host) : host;
    if (!box) return;
    var el = box.querySelector('[data-figure="' + String(key) + '"]');
    if (!el) return;
    var v = el.querySelector('.hyt-kpi-value');
    var c = el.querySelector('.hyt-kpi-caption');
    if (v && value !== undefined && value !== null && String(value) !== '') v.textContent = String(value);
    if (c && caption !== undefined && caption !== null) c.textContent = String(caption);
  }

  /* One block that says what is missing and what to do about it. `action` is
     { label, href } for a link or { label, onClick } for a control on this page. */
  function empty(host, opts) {
    var box = typeof host === 'string' ? document.getElementById(host) : host;
    if (!box) return null;
    var o = opts || {};
    box.innerHTML = '<div class="sf-empty">'
      + (o.title ? '<b>' + esc(o.title) + '</b>' : '')
      + (o.text ? '<span class="sf-empty-text">' + esc(o.text) + '</span>' : '')
      + (o.action && o.action.label
        ? (o.action.href
          ? '<a class="btn btn-primary btn-sm sf-empty-action" href="' + esc(o.action.href) + '">' + esc(o.action.label) + '</a>'
          : '<button type="button" class="btn btn-primary btn-sm sf-empty-action">' + esc(o.action.label) + '</button>')
        : '')
      + '</div>';
    if (o.action && typeof o.action.onClick === 'function') {
      var btn = box.querySelector('.sf-empty-action');
      if (btn) btn.addEventListener('click', o.action.onClick);
    }
    box.hidden = false;
    return box;
  }

  function clear(host) {
    var box = typeof host === 'string' ? document.getElementById(host) : host;
    if (!box) return;
    box.innerHTML = '';
    box.hidden = true;
  }

  window.HYT_PAGE_FRAME = { dash: DASH, figures: figures, set: set, empty: empty, clear: clear };
})(window, document);
