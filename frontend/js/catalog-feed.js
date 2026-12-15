/* HuntYourTrack · the list that loads as the reader scrolls.
 *
 * The three catalogue pages used to hand out a page at a time: courses 24 rows, internships 18,
 * and jobs six rows per section behind a "Show 18 more" press. Every one of them put a control
 * between the reader and the next row, and the courses and internships pages put 439 and 18
 * numbered pages under the list. The owner asked for the other thing in his own words: no
 * pagination, the table loads as you scroll down, continuously.
 *
 * So a list here is one ordered stream of rows, divided into the groups the page already has. A
 * batch of rows is drawn, and when the sentinel below the list comes within reach the next batch
 * is appended to the end - never re-drawn, so a reader's place in the page does not move and the
 * cost of a batch is the batch. The end of the list says so in a sentence that carries the number
 * of rows actually in the list, because a list that simply stops cannot be told from one that
 * broke.
 *
 * What this deliberately does not do: fetch. The rows are already in the page - one catalogue file,
 * one postings file, both read once - and loading is drawing. That is why the whole list costs no
 * request per row; the request count is measured on the page, not asserted here.
 *
 * Pages give it: the host element, the sentinel, the end element, the batch size, a function that
 * returns the ordered groups ({key, label, rows}), how to draw a row, how to draw a group's head,
 * and what to say at the end.
 */
(function (window, document) {
  'use strict';

  function create(opts) {
    opts = opts || {};
    var host = opts.host;
    var end = opts.end || null;
    var sentinel = opts.sentinel || null;
    var batch = Math.max(1, Number(opts.batch) || 24);
    var groups = [];
    var gi = 0;
    var ri = 0;
    var drawn = 0;
    var total = 0;
    var done = false;
    var body = null;
    var observer = null;
    var queued = 0;
    var started = false;

    function fmt(n) { return Number(n || 0).toLocaleString(); }

    function collect() {
      var list = typeof opts.groups === 'function' ? opts.groups() : (opts.groups || []);
      groups = (list || []).filter(function (g) { return g && g.rows && g.rows.length; });
      total = groups.reduce(function (n, g) { return n + g.rows.length; }, 0);
    }

    /* A group's head, and the box its rows are written into. Courses and internships keep their
       cards in the page's own grid, so their group is a wrapper that does not lay anything out of
       its own (display: contents, in css/catalog-stream.css) and the rows go straight into it. The
       jobs page draws one grid per section, so there the rows go into a box inside the section. */
    function openGroup(g) {
      var sec = document.createElement('section');
      sec.className = typeof opts.groupClass === 'function' ? opts.groupClass(g) : (opts.groupClass || 'hyt-stream-group');
      if (opts.groupLabel) sec.setAttribute('aria-label', opts.groupLabel(g));
      if (opts.headHtml) sec.innerHTML = opts.headHtml(g);
      host.appendChild(sec);
      body = sec;
      if (opts.bodyClass) {
        var box = document.createElement('div');
        box.className = typeof opts.bodyClass === 'function' ? opts.bodyClass(g) : opts.bodyClass;
        sec.appendChild(box);
        body = box;
      }
      /* The mark the sub bar reads: the element a chip scrolls to and the one its scroll-spy
         watches. On the courses and internships pages the group wrapper is display: contents, so
         it has no box at all - scrollIntoView on it does nothing, and a chip that scrolls nowhere
         is worse than a slow list. The mark goes on the first element that does have a box, which
         is the group's own heading there and the section itself on jobs. Measured on internships:
         with the mark on the wrapper, a press moved the page 0 pixels and left the section 38,757px
         below the viewport. */
      var anchor = sec.getClientRects().length ? sec : (sec.firstElementChild || sec);
      anchor.setAttribute('data-subbar-section', g.key);
    }

    function sayTheEnd() {
      if (!end) return;
      end.hidden = false;
      end.textContent = typeof opts.endText === 'function'
        ? opts.endText(total)
        : 'That is every one of the ' + fmt(total) + ' rows in this list.';
    }

    function finish() {
      done = true;
      if (observer) { observer.disconnect(); observer = null; }
      sayTheEnd();
    }

    /* The sentinel is the trigger, but it is not the only one: a reader who lands on a page whose
       whole list is shorter than the screen would never bring the sentinel into view, and a reader
       who scrolls faster than a batch draws would meet the end of the drawn list and stop. So after
       every batch, if the sentinel is still within a screen of the viewport, the next batch is
       drawn on the next frame. Each call appends at least one row, so this terminates at the end. */
    function refill() {
      if (done || queued || !sentinel) return;
      var reach = (window.innerHeight || 800) + 800;
      if (sentinel.getBoundingClientRect().top <= reach) {
        queued = window.requestAnimationFrame(function () { queued = 0; more(); });
      }
    }

    function more() {
      if (done || !groups.length) return drawn;
      var added = 0;
      while (added < batch && gi < groups.length) {
        var g = groups[gi];
        if (ri === 0) openGroup(g);
        var take = Math.min(batch - added, g.rows.length - ri);
        var html = '';
        for (var i = 0; i < take; i += 1) html += opts.rowHtml(g.rows[ri + i], g);
        if (html) body.insertAdjacentHTML('beforeend', html);
        ri += take;
        added += take;
        if (ri >= g.rows.length) { gi += 1; ri = 0; }
      }
      drawn += added;
      if (typeof opts.onProgress === 'function') opts.onProgress(drawn, total);
      if (drawn >= total) finish(); else refill();
      return drawn;
    }

    function start() {
      if (!host) return drawn;
      collect();
      drawn = 0; gi = 0; ri = 0; done = false; body = null; started = true;
      host.innerHTML = '';
      if (end) { end.hidden = true; end.textContent = ''; }
      if (observer) { observer.disconnect(); observer = null; }
      if (!groups.length) {
        /* no rows is not an empty stream: the page draws its own empty state, and an end line
           saying "that is every one of the 0 rows" would be a second answer to the same question */
        if (typeof opts.onProgress === 'function') opts.onProgress(0, 0);
        return 0;
      }
      if ('IntersectionObserver' in window && sentinel) {
        observer = new window.IntersectionObserver(function (entries) {
          for (var i = 0; i < entries.length; i += 1) {
            if (entries[i].isIntersecting) { more(); break; }
          }
        }, { rootMargin: '800px 0px', threshold: 0 });
        observer.observe(sentinel);
      }
      more();
      return drawn;
    }

    /* Draw forward until this group's head is in the page, so a chip can be pressed for a section
       the reader has not reached yet. Bounded by the list: every pass appends a row or ends it. */
    function ensure(key) {
      var guard = 0;
      while (!done && !host.querySelector('[data-subbar-section="' + key + '"]') && guard < 2000) {
        more();
        guard += 1;
      }
      return !!host.querySelector('[data-subbar-section="' + key + '"]');
    }

    return {
      start: start,
      more: more,
      ensure: ensure,
      drawn: function () { return drawn; },
      total: function () { return total; },
      groups: function () { return groups; },
      atEnd: function () { return done; },
      started: function () { return started; }
    };
  }

  window.HYT_FEED = { create: create };
})(window, document);
