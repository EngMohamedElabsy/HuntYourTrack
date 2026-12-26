/* One icon set for the dashboard.
 *
 * The dashboard carried its glyphs inline: four outline paths in student.html, a handful more in
 * each page that needed one, all on a 24 box at stroke 2. Nothing tied them together, so the
 * briefcase and the book were the same weight on paper and different weights on screen, and a new
 * icon meant a new hand-written path wherever it was wanted.
 *
 * This is the set. One 24-unit grid, one stroke width, round caps and joins, and an optical scale
 * per glyph: a book with two vertical edges reads heavier than a briefcase with one long line, so
 * the book is drawn a little smaller inside the same box and the two land at the same visual
 * weight. The scale is applied to the drawn size, never to the box, so badges stay one size.
 *
 * Usage: an element with data-hyt-icon="saved" gets the glyph on load. HYT_ICONS.svg(name, px)
 * returns the markup for anything built in JS. */
(function () {
  'use strict';

  var GRID = 24;
  var STROKE = 1.8;

  var PATHS = {
    /* the four the KPI row needs */
    saved: '<path d="M6.5 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15.2a.6.6 0 0 1-.93.5L12 16.4l-6.07 4.3a.6.6 0 0 1-.93-.5V5a1.5 1.5 0 0 1 1.5-1.5Z"/>',
    applied: '<rect x="3.2" y="7.6" width="17.6" height="12.2" rx="2.4"/><path d="M9.2 7.6V5.8A1.8 1.8 0 0 1 11 4h2a1.8 1.8 0 0 1 1.8 1.8v1.8"/><path d="M3.2 12.6h17.6"/>',
    certificate: '<circle cx="12" cy="9.4" r="5.4"/><path d="M9.1 14.1 8.2 20l3.8-1.7L15.8 20l-.9-5.9"/>',
    overlap: '<path d="M4.5 20V13"/><path d="M10 20V6.5"/><path d="M15.5 20v-4.6"/><path d="M21 20V9.4"/><path d="M2.6 20h18.8"/>',
    /* the rest of the dashboard's vocabulary, so the dock and the section headers can adopt the
       same set instead of carrying their own */
    home: '<path d="M4 10.6 12 4l8 6.6V19a1.6 1.6 0 0 1-1.6 1.6h-3.6v-6h-5.6v6H5.6A1.6 1.6 0 0 1 4 19Z"/>',
    courses: '<path d="M4 5.4A1.4 1.4 0 0 1 5.4 4H19v16H5.4A1.4 1.4 0 0 1 4 18.6Z"/><path d="M8 4v16"/>',
    internships: '<circle cx="12" cy="8" r="3.4"/><path d="M5.2 20a6.8 6.8 0 0 1 13.6 0"/>',
    jobs: '<path d="M4 8.6h16v9.8a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 18.4Z"/><path d="M9 8.6V6.4A1.4 1.4 0 0 1 10.4 5h3.2A1.4 1.4 0 0 1 15 6.4v2.2"/><path d="M4 13.2h16"/>',
    roadmap: '<path d="M6 4v9.4a3.6 3.6 0 0 0 3.6 3.6H18"/><path d="M15 14.4 18.4 17 15 19.6"/>',
    messages: '<path d="M4 6.4A2.4 2.4 0 0 1 6.4 4h11.2A2.4 2.4 0 0 1 20 6.4v7.2a2.4 2.4 0 0 1-2.4 2.4H10l-4.6 3.4a.6.6 0 0 1-.96-.48V16.2A2.4 2.4 0 0 1 4 13.6Z"/>',
    profile: '<circle cx="12" cy="8.4" r="3.6"/><path d="M4.8 20.4a7.2 7.2 0 0 1 14.4 0"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.6v2.2M12 18.2v2.2M4.6 12H6.8M17.2 12h2.2M6.8 6.8l1.6 1.6M15.6 15.6l1.6 1.6M17.2 6.8l-1.6 1.6M8.4 15.6l-1.6 1.6"/>',
    search: '<circle cx="11" cy="11" r="6.4"/><path d="M15.8 15.8 20.4 20.4"/>',
    /* three glyphs the catalogue rail already drew inline, moved into the set rather than redrawn:
       the same shapes the courses filter row carries, on the same grid and stroke as everything
       else here, so the filter sections do not start a second vocabulary. */
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.6 2.5 15.4 0 18-2.5-2.6-2.5-15.4 0-18z"/>',
    building: '<path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M15 9h3a2 2 0 0 1 2 2v10"/><path d="M8 7h3M8 11h3M8 15h3M2 21h20"/>',
    speech: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z"/>'
  };

  /* Optical scale: how much of the box a glyph should occupy so that it reads the same weight as
     its neighbours. A closed, edge-heavy shape (the book, the certificate) is drawn smaller; an
     open one (the bars, the arrow) fills more. Applied to the drawn size, never the badge. */
  var OPTICAL = {
    saved: 0.9, applied: 1, certificate: 0.92, overlap: 1,
    home: 0.98, courses: 0.94, internships: 1, jobs: 1,
    roadmap: 1, messages: 0.96, profile: 0.96, settings: 0.94, search: 1,
    globe: 1, building: 0.96, speech: 0.96
  };

  function svg(name, px) {
    var body = PATHS[name];
    if (!body) return '';
    var size = (Number(px) || 22) * (OPTICAL[name] || 1);
    return '<svg width="' + (Math.round(size * 10) / 10) + '" height="' + (Math.round(size * 10) / 10) + '"'
      + ' viewBox="0 0 ' + GRID + ' ' + GRID + '" fill="none" stroke="currentColor"'
      + ' stroke-width="' + STROKE + '" stroke-linecap="round" stroke-linejoin="round"'
      + ' aria-hidden="true" focusable="false">' + body + '</svg>';
  }

  function paint(root) {
    var host = root || document;
    if (!host.querySelectorAll) return;
    Array.prototype.forEach.call(host.querySelectorAll('[data-hyt-icon]'), function (el) {
      if (el.getAttribute('data-hyt-icon-painted') === '1') return;
      var markup = svg(el.getAttribute('data-hyt-icon'), el.getAttribute('data-hyt-icon-size'));
      if (!markup) return;
      el.innerHTML = markup;
      el.setAttribute('data-hyt-icon-painted', '1');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { paint(); });
  else paint();

  window.HYT_ICONS = { svg: svg, paint: paint, names: Object.keys(PATHS), stroke: STROKE, grid: GRID, optical: OPTICAL };
})();
