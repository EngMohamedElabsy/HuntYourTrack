/* Phone: a pinch over a canvas zooms that canvas, not the page. A tap zooms to the point tapped. */
(function () {
  'use strict';
  if (!('ontouchstart' in window)) return;
  var MIN = 1, MAX = 4;

  document.querySelectorAll('canvas').forEach(function (cv) {
    var host = cv.closest('.hero-canvas, .hyt-hero-canvas, .galaxy-wrap, .hyt-canvas-wrap, section, div') || cv.parentElement;
    if (!host) return;
    var scale = 1, startDist = 0, startScale = 1, ox = 0, oy = 0, dragging = false, last = null;

    cv.style.touchAction = 'none';
    cv.style.transformOrigin = '0 0';
    host.style.overflow = 'hidden';
    host.style.touchAction = 'pan-y';

    function apply() {
      cv.style.transform = 'translate(' + ox + 'px,' + oy + 'px) scale(' + scale + ')';
    }
    function dist(t) {
      var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
      return Math.hypot(dx, dy);
    }
    cv.addEventListener('touchstart', function (e) {
      if (e.touches.length === 2) { startDist = dist(e.touches); startScale = scale; e.preventDefault(); }
      else if (e.touches.length === 1) { dragging = true; last = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
    }, { passive: false });
    cv.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2 && startDist) {
        e.preventDefault();
        var next = Math.min(MAX, Math.max(MIN, startScale * (dist(e.touches) / startDist)));
        var r = cv.getBoundingClientRect();
        var cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left;
        var cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
        ox = cx - (cx - ox) * (next / scale);
        oy = cy - (cy - oy) * (next / scale);
        scale = next; apply();
      } else if (dragging && e.touches.length === 1 && scale > 1) {
        e.preventDefault();
        var t = e.touches[0];
        ox += t.clientX - last.x; oy += t.clientY - last.y;
        last = { x: t.clientX, y: t.clientY }; apply();
      }
    }, { passive: false });
    cv.addEventListener('touchend', function (e) {
      if (e.touches.length === 0) { dragging = false; last = null; }
      if (e.touches.length < 2) startDist = 0;
    });
    cv.addEventListener('dblclick', function (e) {
      e.preventDefault();
      var r = cv.getBoundingClientRect();
      var cx = e.clientX - r.left, cy = e.clientY - r.top;
      var next = scale > 1.2 ? 1 : 2.2;
      ox = cx - cx * next; oy = cy - cy * next; scale = next; apply();
    });
  });
})();
