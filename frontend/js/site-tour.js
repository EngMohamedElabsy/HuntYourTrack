/* A short tour, once.
 *
 * Three steps, the first time a student lands on their workspace: what the tab bar is, where the
 * roadmap lives, and where search is. Then never again - the flag is written when the tour is
 * finished OR skipped, because a tour that comes back to someone who dismissed it is not a welcome,
 * it is a thing in the way.
 *
 * It is a coach mark, not a modal: the page stays readable and pressable behind it, the card sits
 * beside whatever it is pointing at, and Escape ends it. Nothing is dimmed and nothing is blocked -
 * a first-run overlay that covers the page teaches a person to dismiss overlays.
 */
(function (window) {
  'use strict';

  var KEY = 'hyt_tour_v1';

  function seen() {
    try { return window.localStorage.getItem(KEY) === 'done'; } catch (e) { return true; }
  }

  function markSeen() {
    try { window.localStorage.setItem(KEY, 'done'); } catch (e) { /* private mode: the tour just runs again */ }
  }

  var host = null;
  var card = null;
  var steps = [];
  var at = 0;

  function clear() {
    if (card && card.parentNode) card.parentNode.removeChild(card);
    card = null;
    host = null;
  }

  function place(step) {
    var target = step.sel ? document.querySelector(step.sel) : null;
    if (!target) return false;
    var rect = target.getBoundingClientRect();
    var top = rect.bottom + 12;
    var left = Math.min(Math.max(12, rect.left), Math.max(12, window.innerWidth - 332));
    /* a target at the foot of the window (the dock, the composer) puts the card above it instead */
    if (top + 150 > window.innerHeight) top = Math.max(12, rect.top - 150);
    card.style.top = Math.round(top) + 'px';
    card.style.left = Math.round(left) + 'px';
    return true;
  }

  function draw() {
    if (!card) return;
    /* A step whose target is not on this page is skipped rather than shown pointing at nothing: a
       coach mark with no anchor is a card floating over the page with a hole in its meaning. */
    var guard = 0;
    while (at < steps.length && !place(steps[at])) { at += 1; guard += 1; if (guard > steps.length) break; }
    if (at >= steps.length) { finish(); return; }
    var step = steps[at];
    card.hidden = false;
    card.querySelector('[data-tour-count]').textContent = (at + 1) + ' of ' + steps.length;
    card.querySelector('[data-tour-title]').textContent = step.title;
    card.querySelector('[data-tour-body]').textContent = step.body;
    var next = card.querySelector('[data-tour-next]');
    next.textContent = at === steps.length - 1 ? 'Done' : 'Next';
  }

  function finish() {
    markSeen();
    clear();
    window.removeEventListener('resize', draw);
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
  }

  function start(list) {
    if (seen() || !Array.isArray(list) || !list.length) return false;
    clear();
    steps = list;
    at = 0;
    host = document.body;
    card = document.createElement('div');
    card.className = 'hyt-tour';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'A short tour');
    card.innerHTML = '<p class="hyt-tour-count" data-tour-count></p>'
      + '<p class="hyt-tour-title" data-tour-title></p>'
      + '<p class="hyt-tour-body" data-tour-body></p>'
      + '<div class="hyt-tour-foot">'
      + '<button type="button" class="hyt-tour-skip" data-tour-skip>Skip</button>'
      + '<button type="button" class="hyt-tour-next" data-tour-next>Next</button>'
      + '</div>';
    card.querySelector('[data-tour-skip]').addEventListener('click', finish);
    card.querySelector('[data-tour-next]').addEventListener('click', function () {
      if (at >= steps.length - 1) { finish(); return; }
      at += 1;
      draw();
    });
    host.appendChild(card);
    draw();
    window.addEventListener('resize', draw);
    document.addEventListener('keydown', onKey);
    return true;
  }

  window.HYT_TOUR = { start: start, seen: seen, KEY: KEY };
})(window);
