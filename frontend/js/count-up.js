/* One count-up for every figure a page prints.
 *
 * He asked for the figures to arrive instead of appearing: a number counts from zero to its value
 * when the page opens. The chart modules already had a count-up of their own
 * (js/dash-charts.js, HYT_CHARTS.countUp), and it ran only where a caller remembered to arm it, so
 * most figures on most pages never moved. This is that animation, in one place, applied to every
 * figure the product prints rather than to the one card a caller armed. HYT_CHARTS.countUp hands
 * over to this module, so there is still one implementation.
 *
 * What it will and will not touch
 *   - It animates a figure, never a number: one number with the marks around it ("1,234", "87%").
 *     Text that holds a second number is left alone ("3 of 8", "3/4", "12/2026"), which is what
 *     keeps a ratio, a date and an id out of it.
 *   - It only looks where a figure lives: the classes the chart vocabulary and the KPI bands
 *     already put on their numbers, plus [data-count-to], [data-count] and .hyt-count-figure where
 *     a page marks a figure by hand. A course code, a year or a phone number is in none of them.
 *   - The text in the markup is the answer. The last frame writes back the exact string it found,
 *     so the animation cannot land a digit short of the real value.
 *
 * Motion
 *   - prefers-reduced-motion, or the app's own Motion switch (js/motion-pref.js), shows the final
 *     number at once: no tween, no frame, and the text is never touched.
 *
 * Once
 *   - A figure animates the first time it carries a number and is settled after that, so a later
 *     render of the same figure (a board redrawn with the same cards, a filter change, a repaint)
 *     writes its value with no animation. The settled state belongs to the figure's place on the
 *     page, not to the node, because a board that redraws itself replaces its nodes: the admin
 *     console builds its eight cards twice, and the second build used to count all eight again.
 *     A figure that should count again when its value changes carries data-count-replay.
 *
 * Cheap
 *   - One requestAnimationFrame loop drives every figure on the page, and a frame writes
 *     textContent and nothing else: no innerHTML, no class churn, no layout read.
 *
 *   HYT_COUNT.scan(root)      -> animate every figure under root that has not been settled
 *   HYT_COUNT.animate(el)     -> animate one figure, and say whether it started
 *   HYT_COUNT.replay(el)      -> forget that a figure has counted, then animate it again
 *   HYT_COUNT.settle(el)      -> put the element's own final text in place, no animation
 *   HYT_COUNT.parse(text)     -> the figure in a string, or null when it is not one
 *
 * Loaded after js/motion-pref.js and before js/dash-charts.js.
 */
(function (window, document) {
  'use strict';

  /* Where a figure lives. The chart vocabulary (js/dash-viz.js, js/dash-vocab.js,
     js/dash-charts.js) and the KPI bands put these classes on the number itself or on the element
     that holds it and nothing else. [data-count-to] is the marker the chart modules emit;
     [data-count] is the landing page's catalogue slot; .hyt-count-figure is a figure a page marks
     by hand where neither of those owns it, such as the result counts on search. */
  var FIGURE = [
    '[data-count-to]',
    '[data-count]',
    '.hyt-count-figure',
    '.hyt-kpi8-value',
    '.hyt-kpi-value',
    '.hyt-vfigure > b',
    '.hyt-strip-item > b',
    '.hyt-bignum > b',
    '.hyt-ring-mid > b',
    '.hyt-vring-mid > b',
    '.hyt-vgauge-mid > b'
  ].join(',');

  /* The beat the charts' grow-in uses, so a number and the bar beside it arrive together. */
  var DURATION = 900;

  var state = typeof WeakMap === 'function' ? new WeakMap() : null;
  var settled = new Map();
  var tweens = [];
  var running = false;

  function reduced() {
    if (window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function') {
      try { return Boolean(window.HYT_MOTION.reduced()); } catch (e) { /* fall through to the query */ }
    }
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function raf(fn) {
    if (window.requestAnimationFrame) return window.requestAnimationFrame(fn);
    return window.setTimeout(function () { fn(Date.now()); }, 16);
  }

  /* Where the number in a figure has reached its final value, so a reader that has to be sure of a
     figure before it acts on it (a spec asserting a count, a script comparing two surfaces) can
     wait for the figure instead of racing the animation. A figure that holds no number yet, such
     as the "..." or the dash a page ships before its read answers, carries nothing: it has not
     counted, so there is nothing to wait for. */
  var SETTLED = 'data-count-settled';

  function hasNumber(text) { return /\d/.test(String(text == null ? '' : text)); }

  function mark(el) {
    if (el.setAttribute && !el.hasAttribute(SETTLED)) el.setAttribute(SETTLED, '');
  }

  function unmark(el) {
    if (el.removeAttribute && el.hasAttribute(SETTLED)) el.removeAttribute(SETTLED);
  }

  /* A figure is one number and the marks around it. The prefix and the suffix may not hold a digit:
     that is what refuses "3 of 8", "3/4", "12/2026" and "CS 101", which are not one quantity.
     A word in the prefix or the suffix makes the string a name with a number in it, not a figure.
     A leading zero is not a figure either: "01061730412" is a phone number, not a count. */
  function parse(text) {
    var t = String(text == null ? '' : text).trim();
    if (!t || t.length > 24) return null;
    var m = /^(\D*?)(\d[\d.,\u00a0\u202f ]*\d|\d)(\D*)$/.exec(t);
    if (!m) return null;
    var head = m[1], body = m[2], tail = m[3];
    if (/\d/.test(head) || /\d/.test(tail)) return null;
    if (head.length > 3 || tail.length > 3) return null;
    if (/[A-Za-z\u0600-\u06FF]/.test(head) || /[A-Za-z\u0600-\u06FF]/.test(tail)) return null;

    var group = false;
    if (body.indexOf(',') > -1) {
      var parts = body.split(',');
      for (var i = 1; i < parts.length; i++) if (parts[i].length !== 3) return null;
      body = parts.join('');
      group = true;
    }
    body = body.replace(/[\u00a0\u202f ]/g, '');
    var frac = 0;
    var dot = body.indexOf('.');
    if (dot > -1) {
      var dec = body.slice(dot + 1);
      if (!/^\d{1,2}$/.test(dec)) return null;
      frac = dec.length;
      body = body.slice(0, dot) + dec;
    }
    if (!/^\d+$/.test(body)) return null;
    if (body.length > 1 && body.charAt(0) === '0') return null;
    var value = Number(body) / Math.pow(10, frac);
    /* Zero has nothing to count up to, so it is not a figure to animate. Leaving it unsettled is
       deliberate: a tile that ships "0" and is filled with a real count a second later still gets
       its one count-up. */
    if (!isFinite(value) || value <= 0) return null;
    return { head: head, tail: tail, value: value, frac: frac, group: group };
  }

  /* The same number, in the shape it was found in, for the frames between zero and the end. */
  function shape(v, f) {
    var text;
    try {
      text = Number(v).toLocaleString('en-US', {
        minimumFractionDigits: f.frac,
        maximumFractionDigits: f.frac,
        useGrouping: f.group
      });
    } catch (e) {
      text = f.frac ? Number(v).toFixed(f.frac) : String(Math.round(v));
    }
    return f.head + text + f.tail;
  }

  /* Where the figure sits, as a path that survives a board redrawing itself: the id when it has
     one, otherwise the chain of positions up to the nearest ancestor with an id. Two builds of the
     same card land on the same path, so the second build is the same figure and does not count
     again. An element with no path at all (a detached node, a test double) is its own key. */
  function keyOf(el) {
    if (el.id) return '#' + el.id;
    var path = [];
    var node = el;
    for (var depth = 0; depth < 8 && node && node.nodeType === 1; depth++) {
      var parent = node.parentNode;
      if (!parent || !parent.children) break;
      var at = -1;
      for (var i = 0; i < parent.children.length; i++) {
        if (parent.children[i] === node) { at = i; break; }
      }
      if (at < 0) break;
      path.unshift(at);
      if (parent.id) { path.unshift('#' + parent.id); node = null; break; }
      node = parent;
    }
    if (!path.length || node) return el;
    return path.join('/');
  }

  function frame(now) {
    var live = 0;
    for (var i = 0; i < tweens.length; i++) {
      var tw = tweens[i];
      if (tw.done) continue;
      if (!tw.t0) tw.t0 = now;
      var k = Math.min(1, (now - tw.t0) / DURATION);
      if (k >= 1) {
        /* The last frame is the string the page rendered, not a number this module formatted.
           It is only written when the frame under it is still ours: if the page has just written a
           newer value, that value stands and the next pass counts to it. */
        if (tw.el.textContent === tw.written) tw.el.textContent = tw.text;
        tw.done = true;
        mark(tw.el);
        var st = state && state.get(tw.el);
        if (st) st.tween = null;
        continue;
      }
      var eased = 1 - Math.pow(1 - k, 3);
      var shown = tw.from + (tw.to - tw.from) * eased;
      var next = shape(shown, tw.f);
      tw.shown = shown;
      tw.written = next;
      if (tw.el.textContent !== next) tw.el.textContent = next;
      live++;
    }
    if (!live) {
      tweens = tweens.filter(function (tw) { return !tw.done; });
      running = tweens.length > 0;
      if (running) raf(frame);
      return;
    }
    raf(frame);
  }

  function start(el, f, text, from) {
    var tw = { el: el, f: f, text: text, from: from, to: f.value, shown: from, written: null, t0: 0, done: false };
    var st = state && state.get(el);
    if (st) st.tween = tw;
    unmark(el);
    /* The first frame is written now rather than on the next animation frame: the page has just
       put the final figure in the markup, and a reader must not see the answer for one frame
       before it starts counting from zero. */
    tw.written = shape(from, f);
    if (el.textContent !== tw.written) el.textContent = tw.written;
    tweens.push(tw);
    if (!running) { running = true; raf(frame); }
  }

  /* Animate one figure. Returns true when it started, which is what a test asks. */
  function animate(el) {
    if (!el || el.nodeType === 9 || !el.textContent) return false;
    var st = state && state.get(el);
    var key = keyOf(el);
    var text = el.textContent;
    /* Nothing counted here yet: a placeholder is not a figure, and marking it settled would let a
       reader take the placeholder for the answer. */
    if (!hasNumber(text) && !(el.getAttribute && el.getAttribute('data-count-to'))) return false;
    /* A figure that is an answer, not a quantity to arrive at, says so. A count read from a list
       is final the moment it is written; a tween from zero would print numbers that were never
       true about anything - the admin console's registered-accounts tile read 0, 9, 13 on its way
       to 18, and every one of those was a claim about accounts. Marked [data-count-static], the
       figure is written once and stands. */
    if (el.getAttribute && el.getAttribute('data-count-static') != null) {
      mark(el);
      return false;
    }
    /* A tween of our own leaves its frame in the text. Any other text there is the page's: it just
       wrote a newer value, so this tween stops and the new value is counted to from where the
       number had reached, instead of the tween writing its old ending over the new figure. */
    var live = st && st.tween;
    if (live) {
      if (text === live.written) return false;
      live.done = true;
      st.tween = null;
    } else if (settled.has(key) && settled.get(key).text === text) {
      return false;
    }

    var attr = el.getAttribute ? el.getAttribute('data-count-to') : null;
    var f = parse(text) || (attr != null ? parse(attr) : null);
    if (!f) {
      /* A number this module will not count (a zero, a phone number, a year): it is still the
         figure the page means, and it is final, so it is settled. */
      mark(el);
      return false;
    }
    /* A bare four-digit year is a year, not a quantity on its way up from zero. The chart modules
       mark the figures they mean with data-count-to; without that marker a 1900-2100 number is
       left as it is, and a real count that happens to land in that range simply appears. */
    if (attr == null && f.value >= 1900 && f.value <= 2100 && /^\s*\d{4}\s*$/.test(text)) {
      settled.set(key, { text: text, value: f.value });
      mark(el);
      return false;
    }

    /* A settled figure keeps its value: a redraw of the same card writes its number with no
       animation unless the figure asked to count again. A tween this call just took over from is
       not settled: it carries on from where the number had reached. */
    var before = settled.get(key);
    if (before && !live && !(el.hasAttribute && el.hasAttribute('data-count-replay'))) {
      settled.set(key, { text: text, value: f.value });
      mark(el);
      return false;
    }
    if (reduced()) {
      settled.set(key, { text: text, value: f.value });
      mark(el);
      return false;
    }
    var from = live ? live.shown : (before && before.value != null ? before.value : 0);
    settled.set(key, { text: text, value: f.value });
    if (state) state.set(el, { tween: null });
    start(el, f, text, from);
    return true;
  }

  /* The element's own text is the answer, so settling writes nothing. */
  function settle(el) {
    var st = state && state.get(el);
    if (st && st.tween) {
      st.tween.done = true;
      st.tween = null;
    }
    if (hasNumber(el.textContent)) mark(el);
    return false;
  }

  /* Count one figure again from where it stands, for a page that shows a figure at the moment its
     section is opened rather than when the page loaded. The settled record belongs to the figure's
     place on the page, which is what stops a redraw counting twice; a page that wants a fresh count
     on each visit clears that record first and then counts. A figure with no number in it, or one
     the reader's motion setting says to show at rest, is left as it is by animate(). */
  function replay(el) {
    if (!el) return false;
    settled.delete(keyOf(el));
    return animate(el);
  }

  /* How many figures on this page are still counting. Zero means every figure is settled. */
  function pending() {
    var live = 0;
    for (var i = 0; i < tweens.length; i++) if (!tweens[i].done) live++;
    return live;
  }

  function scan(root) {
    root = root || document;
    if (root.nodeType === 1 && root.matches && root.matches(FIGURE)) animate(root);
    if (!root.querySelectorAll) return;
    var nodes = root.querySelectorAll(FIGURE);
    for (var i = 0; i < nodes.length; i++) animate(nodes[i]);
  }

  /* A figure that is drawn after the first paint (a dashboard tile filled from a read, a card
     built by a render) is animated when it arrives, and only the nodes that arrived are looked at,
     never the whole document.

     The pass runs inside the observer callback rather than on the next animation frame. A frame
     later is a frame too late when the write itself happened inside a frame: the browser paints
     between the two, so the final number is on screen for one frame and then jumps back to zero to
     start counting. The callback is a microtask, which is still before that paint. */
  function watch() {
    if (!window.MutationObserver || !document.body) return;
    var mo = new window.MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === 'childList') {
          for (var j = 0; j < r.addedNodes.length; j++) {
            var node = r.addedNodes[j];
            if (node && node.nodeType === 1) scan(node);
          }
          /* A figure whose own text was replaced: the host is the node to look at, and only when
             it is a figure host, so a card's own redraw is not mistaken for a new figure. */
          if (r.target && r.target.nodeType === 1 && r.target !== document.body
            && r.target.matches && r.target.matches(FIGURE)) animate(r.target);
        } else if (r.type === 'characterData' && r.target && r.target.parentNode
          && r.target.parentNode.matches && r.target.parentNode.matches(FIGURE)) {
          animate(r.target.parentNode);
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  /* The Motion switch can be turned on while numbers are still counting. */
  function settleAll() {
    for (var i = 0; i < tweens.length; i++) {
      var tw = tweens[i];
      if (tw.done) continue;
      tw.el.textContent = tw.text;
      tw.written = tw.text;
      tw.done = true;
      mark(tw.el);
      var st = state && state.get(tw.el);
      if (st) st.tween = null;
    }
  }

  function boot() {
    scan(document);
    watch();
    if (window.HYT_MOTION && typeof window.HYT_MOTION.onChange === 'function') {
      window.HYT_MOTION.onChange(function (isReduced) { if (isReduced) settleAll(); });
    }
  }

  window.HYT_COUNT = {
    selector: FIGURE,
    settledAttribute: SETTLED,
    parse: parse,
    animate: animate,
    replay: replay,
    scan: scan,
    settle: settle,
    settleAll: settleAll,
    pending: pending
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
