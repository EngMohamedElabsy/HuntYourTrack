/* HuntYourTrack · hero verified card
   The card can be picked up and moved inside the hero, and it leans very slightly with the
   pointer. Both are restrained: no snapping, no momentum, no gimmick, and the card keeps a
   small drag handle so it is obvious it can move. */
(function () {
  'use strict';
  var card = document.getElementById('hyt-hero-holds');
  if (!card) return;
  var reduce = window.HYT_MOTION ? window.HYT_MOTION.reduced() : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var dx = 0, dy = 0, dragging = false, sx = 0, sy = 0, ox = 0, oy = 0, px = 0, py = 0;

  function apply() { card.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotateX(' + (py * -1.4) + 'deg) rotateY(' + (px * 1.6) + 'deg)'; }

  card.addEventListener('pointerdown', function (e) {
    if (e.target.closest('a,button')) return;
    if (!card.classList.contains('is-floating')) {
      // lift the docked strip out of the caption bar the first time it is grabbed
      var box = card.getBoundingClientRect();
      card.classList.add('is-floating');
      card.style.top = (box.top - card.parentNode.getBoundingClientRect().top) + 'px';
    }
    dragging = true; sx = e.clientX; sy = e.clientY; ox = dx; oy = dy;
    card.classList.add('is-dragging');
    try { card.setPointerCapture(e.pointerId); } catch (err) {}
  });
  card.addEventListener('pointermove', function (e) {
    if (dragging) {
      dx = ox + (e.clientX - sx);
      dy = oy + (e.clientY - sy);
      var box = card.parentNode.getBoundingClientRect();
      dx = Math.max(-box.width * 0.35, Math.min(box.width * 0.35, dx));
      dy = Math.max(-box.height * 0.35, Math.min(box.height * 0.35, dy));
      apply();
    } else if (!reduce) {
      var r = card.getBoundingClientRect();
      px = ((e.clientX - r.left) / r.width - 0.5) * 2;
      py = ((e.clientY - r.top) / r.height - 0.5) * 2;
      apply();
    }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
    card.addEventListener(ev, function () {
      dragging = false; card.classList.remove('is-dragging');
      px = 0; py = 0; apply();
    });
  });
  card.style.touchAction = 'none';
})();
