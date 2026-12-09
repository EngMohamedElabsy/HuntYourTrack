/* The home provider strip: two rows, one moving left and one moving right, at the same constant
 * speed, with the same measured gap, each a single transform per frame on a single track.
 *
 * The marks come from the page itself, so the band starts moving on first paint instead of
 * waiting for a fetch to replace the row. Each row carries its marks once and then again as an
 * exact clone in the same order, as siblings in the same flex track, so the gap across the seam
 * is the gap between any two marks and the loop has no jump.
 *
 * Nothing here sets a transition, a delay, an interval or a per-item animation, so a mark cannot
 * move on its own.
 */
(function () {
  'use strict';
  var strip = document.querySelector('.hyt-provider-strip');
  if (!strip) return;
  var first = strip.querySelector('.hyt-provider-strip-track');
  if (!first) return;

  // two genuinely different sets, one per row: no provider is drawn in both rows, and each row's
  // own set is wide enough that it never runs out or gaps before its loop wraps. Each row carries
  // its set once and then again as the copy that makes the seam exact.
  var groups = Array.prototype.map.call(strip.querySelectorAll('.hyt-provider-marquee'), function (m) {
    return Array.prototype.slice.call(m.querySelectorAll('.hyt-provider-mark'));
  });
  if (groups.length < 2 || groups[0].length < 6 || groups[1].length < 6) return;

  var reduceQuery = window.HYT_MOTION ? { matches: window.HYT_MOTION.reduced() } : (window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
  var SPEED = 30;      // px per second, the same on both rows
  var SLOW = 12;       // the same motion, slower, when the device asks for less of it
  var rows = [];

  var marquees = strip.querySelectorAll('.hyt-provider-marquee');
  // one marquee per group; the markup ships two, and any extra is removed
  Array.prototype.forEach.call(marquees, function (m, i) {
    if (i >= groups.length) m.remove();
  });

  groups.forEach(function (group, i) {
    var marquee = strip.querySelectorAll('.hyt-provider-marquee')[i];
    if (!marquee) {
      marquee = document.createElement('div');
      marquee.className = 'hyt-provider-marquee';
      strip.appendChild(marquee);
    }
    marquee.className = 'hyt-provider-marquee hyt-provider-marquee--' + (i === 0 ? 'left' : 'right');
    marquee.innerHTML = '';
    var track = document.createElement('div');
    track.className = 'hyt-provider-strip-track';
    group.forEach(function (mark, k) {
      // each row owns its own marks, so nothing is shared between the two rows
      var node = mark;
      var img = node.querySelector('img');
      if (img) {
        // only a row a reader can already see is promoted: at 390 the strip sits under the fold,
        // so its marks stay deferred and nothing competes with the hero for the first bytes
        var seen = i === 0 && k < 8 && strip.getBoundingClientRect().top < window.innerHeight;
        if (seen) { img.loading = 'eager'; img.setAttribute('fetchpriority', 'high'); }
        else if (i > 0) img.loading = 'lazy';
      }
      track.appendChild(node);
    });
    group.forEach(function (mark) {
      var copy = mark.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      var img = copy.querySelector('img');
      if (img) img.loading = 'lazy';
      track.appendChild(copy);
    });
    marquee.appendChild(track);
    rows.push({ marquee: marquee, track: track, dir: i === 0 ? -1 : 1, width: 0, x: 0 });
  });

  document.addEventListener('hyt:logo-kinds', function () { measure(); });

  function measure() {
    // a crest or a square mark cannot be recognised on its own, so it keeps its provider name
    // beside it; a wordmark-shaped logo is already the name and stays alone
    var kindsReady = !!(window.HYT_LOGO_KIND && window.HYT_LOGO_KIND.ready);
    if (kindsReady) {
      rows.forEach(function (row) {
        Array.prototype.forEach.call(row.track.querySelectorAll('.hyt-provider-mark'), function (mark) {
          var img = mark.querySelector('img');
          var file = img ? (img.getAttribute('src') || '') : '';
          // a mark with no file left in the page keeps its name: the strip names one provider
          // whose logo is not in the repository, and the name is what tells a reader who it is
          if (!file) { mark.classList.add('is-wordmark'); return; }
          // the stored kind decides, never the drawn shape: a wordmark is the name already, a
          // symbol gets the name beside it, and a file not classified yet keeps the name and
          // drops the mark so the provider name is never printed twice
          var showMark = window.hytLogoShowMark(file);
          var showName = window.hytLogoShowName(file);
          if (img && !showMark) img.remove();
          mark.classList.toggle('is-wordmark', showName);
        });
      });
    }
    var widest = 0;
    rows.forEach(function (row) {
      Array.prototype.forEach.call(row.track.querySelectorAll('.hyt-provider-mark'), function (mark) {
        var w = mark.getBoundingClientRect().width;
        if (w > widest) widest = w;
      });
    });
    // the gap is read from the widest mark, so no two marks can touch at any width
    var gap = Math.min(96, Math.max(40, Math.round(widest * 0.4)));
    strip.style.setProperty('--hyt-strip-gap', gap + 'px');
    strip.setAttribute('data-strip-gap', String(gap));
    strip.setAttribute('data-strip-widest', String(Math.round(widest)));
    rows.forEach(function (row) {
      row.width = row.track.scrollWidth / 2;
      if (row.width > 0 && row.x >= row.width) row.x = row.x % row.width;
    });
    strip.setAttribute('data-strip-halves', rows.map(function (r) { return Math.round(r.width); }).join(','));
  }

  var last = 0;
  var paused = false;
  function frame(now) {
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused) {
      var speed = (reduceQuery && reduceQuery.matches ? SLOW : SPEED) * dt;
      rows.forEach(function (row) {
        if (!row.width) return;
        row.x = (row.x + speed) % row.width;
        // the left row travels left, the right row travels right: same distance, opposite sign
        var shift = row.dir < 0 ? -row.x : row.x - row.width;
        row.track.style.transform = 'translate3d(' + shift.toFixed(2) + 'px,0,0)';
      });
    }
    window.requestAnimationFrame(frame);
  }

  // the loop length depends on how wide the marks end up, so it is measured again whenever a mark
  // arrives, a row resizes, or the fonts settle: never guessed, never hardcoded
  rows.forEach(function (row) {
    row.track.addEventListener('load', measure, true);
    if (window.ResizeObserver) new ResizeObserver(measure).observe(row.track);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  strip.addEventListener('pointerenter', function () { paused = true; });
  strip.addEventListener('pointerleave', function () { paused = false; });
  strip.addEventListener('focusin', function () { paused = true; });
  strip.addEventListener('focusout', function () { paused = false; });
  document.addEventListener('visibilitychange', function () { paused = document.hidden; });

  measure();
  window.requestAnimationFrame(frame);

  window.HYT_STRIP = {
    offsets: function () { return rows.map(function (r) { return { dir: r.dir, x: r.x, width: r.width }; }); },
    gap: function () { return strip.getAttribute('data-strip-gap'); },
    widest: function () { return strip.getAttribute('data-strip-widest'); }
  };
})();
