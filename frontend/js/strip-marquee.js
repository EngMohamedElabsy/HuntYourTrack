/* The home provider strip: one track, one measured gap, one constant speed.
 *
 * The marks come from the page itself, so the band starts moving on first paint instead of
 * waiting for a fetch to replace the row. The copy that makes the loop seamless is an exact
 * clone of the same marks in the same order, and it is a sibling in the same flex track, so the
 * gap across the seam is the same gap as between any two marks.
 *
 * The motion is one transform per frame on one element. Nothing here sets a transition, a
 * delay, an interval or a per-item animation, so a mark cannot move on its own.
 */
(function () {
  'use strict';
  var strip = document.querySelector('.hyt-provider-strip');
  if (!strip) return;
  var marquee = strip.querySelector('.hyt-provider-marquee');
  if (!marquee) return;
  var source = marquee.querySelector('.hyt-provider-strip-track');
  if (!source) return;

  var marks = Array.prototype.slice.call(source.querySelectorAll('.hyt-provider-mark'));
  if (marks.length < 4) return;

  var track = document.createElement('div');
  track.className = 'hyt-provider-strip-track hyt-strip-track';

  marks.forEach(function (mark, i) {
    // the marks on the first screen are preloaded: a mark that is in view is never blank
    var img = mark.querySelector('img');
    if (img && i < 8) {
      img.loading = 'eager';
      img.setAttribute('fetchpriority', 'high');
    }
    track.appendChild(mark);
  });
  marks.forEach(function (mark) {
    var copy = mark.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    var img = copy.querySelector('img');
    if (img) img.loading = 'lazy';
    track.appendChild(copy);
  });

  marquee.innerHTML = '';
  marquee.appendChild(track);

  var reduceQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var SPEED = 30;      // px per second, constant
  var SLOW = 12;       // the same motion, slower, when the device asks for less of it
  var half = 0;        // the width of one full set of marks, the length of the loop
  var x = 0;
  var last = 0;
  var paused = false;

  function measure() {
    var widest = 0;
    marks.forEach(function (mark) {
      var w = mark.getBoundingClientRect().width;
      if (w > widest) widest = w;
    });
    // the gap is read from the widest mark, so no two marks can touch at any width
    var gap = Math.min(96, Math.max(40, Math.round(widest * 0.4)));
    track.style.setProperty('--hyt-strip-gap', gap + 'px');
    strip.setAttribute('data-strip-gap', String(gap));
    strip.setAttribute('data-strip-widest', String(Math.round(widest)));
    half = track.scrollWidth / 2;
    strip.setAttribute('data-strip-half', String(Math.round(half)));
    if (half > 0 && x >= half) x = x % half;
  }

  function frame(now) {
    if (!last) last = now;
    var dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused && half > 0) {
      x = (x + (reduceQuery && reduceQuery.matches ? SLOW : SPEED) * dt) % half;
      track.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)';
    }
    window.requestAnimationFrame(frame);
  }

  // the loop length depends on how wide the marks end up, so it is measured again whenever a
  // mark arrives, the row resizes, or the fonts settle: never guessed, never hardcoded
  track.addEventListener('load', measure, true);
  if (window.ResizeObserver) new ResizeObserver(measure).observe(track);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);

  marquee.addEventListener('pointerenter', function () { paused = true; });
  marquee.addEventListener('pointerleave', function () { paused = false; });
  marquee.addEventListener('focusin', function () { paused = true; });
  marquee.addEventListener('focusout', function () { paused = false; });
  document.addEventListener('visibilitychange', function () { paused = document.hidden; });

  measure();
  window.requestAnimationFrame(frame);

  window.HYT_STRIP = {
    offset: function () { return x; },
    gap: function () { return strip.getAttribute('data-strip-gap'); },
    widest: function () { return strip.getAttribute('data-strip-widest'); },
    half: function () { return half; }
  };
})();
