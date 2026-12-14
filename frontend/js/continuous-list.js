/* HuntYourTrack - a list that keeps going.
 *
 * The catalogue is one list of ten thousand rows, and it was drawn as 438 screens of twenty-four
 * with a row of page numbers under them. A page number asks the reader to name a place in a list
 * they have not read yet: the fourth screen of a filter is not somewhere anybody means to go, and
 * the number of a page has nothing to do with the row they are looking for.
 *
 * So the rows arrive as the reader reaches them, in the same twenty-four the pages held - that is
 * the number of cards this grid was measured to draw at a time, and it is what the first screen
 * of every filter still is. Two ways to ask for the next batch, one path through this file: the
 * footer holds a button for the reader who would rather press than scroll, and the scroll presses
 * that same button when the footer comes within reach.
 *
 * What this file does not decide: what a row is, what the count line says, or which rows match.
 * The page hands over a total and a painter, and this draws from the top until the total is spent.
 * The count line stays the page's own business, so "Showing 1-24 of 10,505 records" keeps meaning
 * the whole list however many of the rows are on the screen.
 *
 * Coming back to a list you were reading. With pages, the page number in the URL put the reader
 * back where they were. With a list that grows, the position is a scroll offset, and an offset
 * can only be restored into a document tall enough to hold it: the rows that were under the
 * reader have to be drawn again first, or the browser clamps the scroll to the bottom of a
 * one-screen list and the reader lands at the top. So the position is kept with the number of rows
 * that were drawn when it was saved, and a return from a details page draws that many rows before
 * it scrolls. It is the same problem js/board-scroll.js already solves for the board, and the same
 * key it stores under is left alone: two writers of one number that agree are not a conflict.
 */
(function (window, document) {
    'use strict';

    var BATCH = 24;
    // how far below the fold the next batch is asked for: one screen, so the rows are there by the
    // time the reader gets to them rather than after they have stopped at the end
    var LOOKAHEAD = 900;
    var KEY = 'hyt_continuous_v1';
    // a reader who has scrolled past this many rows is not coming back to a list this file can
    // draw in one go without the page hanging; past it they land at the top, as they did before
    var RESTORE_ROW_CAP = 1200;

    function readRestore() {
        try {
            var raw = JSON.parse(window.sessionStorage.getItem(KEY) || 'null');
            if (!raw || raw.url !== window.location.pathname + window.location.search) return null;
            if (!(raw.y > 0)) return null;
            return raw;
        } catch (e) { return null; }
    }

    function create(opts) {
        var grid = opts.grid;
        if (!grid) return null;
        var footer = opts.footer || null;
        var batch = Math.max(1, Number(opts.batch) || BATCH);
        var getTotal = opts.getTotal || function () { return 0; };
        var paint = opts.paint;
        var afterPaint = opts.afterPaint || function () {};
        var endWords = opts.endWords || 'That is the whole list.';

        var painted = 0;
        var busy = false;
        var observer = null;
        var button = null;
        var note = null;
        var started = false;

        function total() { return Math.max(0, Number(getTotal()) || 0); }

        function build() {
            if (!footer || button) return;
            footer.innerHTML = '<div class="hyt-continuous" data-state="more">'
                + '<button type="button" class="hyt-continuous-more btn btn-secondary"></button>'
                + '<p class="hyt-continuous-end" hidden></p>'
                + '</div>';
            button = footer.querySelector('.hyt-continuous-more');
            note = footer.querySelector('.hyt-continuous-end');
            if (button) button.addEventListener('click', function () { paintNext(); });
        }

        function settle() {
            if (!footer) return;
            build();
            var left = Math.max(0, total() - painted);
            var root = footer.querySelector('.hyt-continuous');
            if (button) {
                button.hidden = left === 0;
                button.disabled = busy;
                button.textContent = busy
                    ? 'Loading ' + Math.min(left, batch) + ' more\u2026'
                    : 'Show ' + Math.min(left, batch) + ' more';
            }
            if (note) {
                note.hidden = left !== 0;
                note.textContent = left === 0 ? endWords : '';
            }
            if (root) root.setAttribute('data-state', left === 0 ? 'done' : (busy ? 'loading' : 'more'));
        }

        function inReach() {
            if (!footer) return false;
            var box = footer.getBoundingClientRect();
            var view = window.innerHeight || document.documentElement.clientHeight || 0;
            return box.top <= view + LOOKAHEAD;
        }

        /* One batch, appended. The rows are inserted as one string rather than one node at a time:
           twenty-four cards built as markup is one layout, twenty-four appends is twenty-four. */
        function paintNext() {
            if (busy) return;
            var all = total();
            if (painted >= all) { settle(); return; }
            busy = true;
            settle();
            var from = painted;
            var to = Math.min(all, from + batch);
            var html = '';
            try { html = paint(from, to) || ''; } catch (e) { html = ''; }
            if (html) grid.insertAdjacentHTML('beforeend', html);
            painted = to;
            busy = false;
            try { afterPaint(painted, all); } catch (e) { /* the rows are on the screen; the page's own bookkeeping must not undo that */ }
            settle();
            keepFilling();
        }

        /* The footer stays inside the lookahead after a batch lands, and an IntersectionObserver
           only reports a crossing: a list short enough to leave the footer on the screen would
           stop after one batch and wait for a scroll that never comes. So each batch looks once
           more, on the next frame, and stops as soon as the footer is out of reach. */
        function keepFilling() {
            if (!footer || painted >= total()) return;
            if (!inReach()) return;
            var frame = window.requestAnimationFrame || function (fn) { return window.setTimeout(fn, 16); };
            frame(function () {
                if (!busy && inReach() && painted < total()) paintNext();
            });
        }

        function watch() {
            if (!footer || typeof window.IntersectionObserver !== 'function') return;
            if (observer) observer.disconnect();
            observer = new window.IntersectionObserver(function (entries) {
                for (var i = 0; i < entries.length; i++) {
                    if (entries[i].isIntersecting) { paintNext(); return; }
                }
            }, { rootMargin: LOOKAHEAD + 'px 0px', threshold: 0 });
            observer.observe(footer);
        }

        /* A filter change draws the list again from its first row. If the reader was down inside
           the list, the screen is brought back to the top of it: appending a new list under row
           three hundred of the old one is the failure this prevents. A first paint never moves
           the page, because there is nothing behind the reader to move them away from.

           The move happens in the same step as the clearing, and before the first batch is drawn:
           emptying a list the reader is deep inside leaves a short document, the browser clamps the
           scroll to its bottom, and the footer is then in reach - which fills batch after batch to
           put the document back under a reader who is no longer there. Measured: a filter change at
           scrollY 16,245 came back with 144 rows drawn instead of 24, and the reader still at
           16,245. The offset is read before the grid is emptied, for the same reason. */
        /* keepPlace: the same list drawn again, because a late read landed - not a filter change.
           The rows under the reader are still the rows they were reading, so the batch count and the
           offset are put back instead of sending them to the top of a list that did not change. */
        function reset(opts) {
            var keepPlace = !!(opts && opts.keepPlace) && started;
            var wasDrawn = started;
            var wasPainted = painted;
            var y = window.scrollY || window.pageYOffset || 0;
            var top = Math.max(0, grid.getBoundingClientRect().top + y - 96);
            var jump = wasDrawn && !keepPlace && y > top;
            /* The browser keeps the content it is showing still when the rows above it go away -
               scroll anchoring - which pins the reader to the footer of a list that has just been
               emptied, and the scroll issued below lands on nothing. Measured: the offset asked for
               was 357 and the page stayed at 3,883, the bottom of the old list. It is turned off for
               the length of this one step, and only when the step moves the page at all. */
            if (jump) grid.style.overflowAnchor = 'none';
            painted = 0;
            grid.innerHTML = '';
            started = true;
            paintNext();
            if (keepPlace) {
                paintUntil(wasPainted);
                scrollToOffset(y);
            }
            if (jump) {
                window.scrollTo(0, top);
                grid.style.overflowAnchor = '';
            }
        }

        function clear() {
            painted = 0;
            grid.innerHTML = '';
            if (footer) { footer.innerHTML = ''; button = null; note = null; }
        }

        /* The rows that were on the screen when the reader left, then the offset they left at. */
        function paintUntil(rows) {
            var want = Math.min(Math.max(0, Number(rows) || 0), total(), RESTORE_ROW_CAP);
            while (painted < want) paintNext();
        }

        /* Asking for the offset once is not enough: the rows are drawn synchronously but their
           heights settle over the next frames, and a scroll issued into a document that is still a
           screen tall is clamped by the browser. Measured on the way back from a course: 1,600
           asked for, 508 landed on. So it asks again until the page holds the offset, and gives up
           rather than fight a page that never grows. */
        function scrollToOffset(target) {
            var deadline = Date.now() + 2000;
            var attempt = function () {
                window.scrollTo(0, target);
                var at = window.scrollY || window.pageYOffset || 0;
                if (Math.abs(at - target) <= 40 || Date.now() > deadline) return;
                window.setTimeout(attempt, 80);
            };
            attempt();
        }

        function save() {
            try {
                window.sessionStorage.setItem(KEY, JSON.stringify({
                    url: window.location.pathname + window.location.search,
                    y: Math.round(window.scrollY || window.pageYOffset || 0),
                    rows: painted
                }));
            } catch (e) { /* storage blocked: the list opens at the top, as it did before */ }
        }

        /* Where the reader came from. A press back into this list is a history traversal, and a
           history traversal does not carry the page it came from in document.referrer: it carries
           whatever the original entry carried. So the navigation type is what this asks, and the
           referrer is the fallback for a browser that does not report one. */
        var navType = '';
        try {
            var entries = window.performance && window.performance.getEntriesByType
                ? window.performance.getEntriesByType('navigation') : null;
            navType = (entries && entries[0] && entries[0].type) || '';
        } catch (e) { navType = ''; }
        var cameBack = navType === 'back_forward' || /\/details\.html(\?|$)/.test(document.referrer || '');
        var keep = cameBack ? readRestore() : null;

        window.addEventListener('pagehide', save);
        window.addEventListener('beforeunload', save);

        return {
            reset: reset,
            clear: clear,
            more: paintNext,
            painted: function () { return painted; },
            total: total,
            /* Called by the page once the list it paints is ready. A return from a details page
               draws the rows it needs and then puts the reader back at their offset; any other
               visit draws the first batch and leaves the page where it is. */
            start: function (opts) {
                reset(opts);
                watch();
                if (keep && keep.rows) {
                    paintUntil(keep.rows);
                    if (keep.y) scrollToOffset(keep.y);
                    keep = null;
                }
            }
        };
    }

    window.HYT_CONTINUOUS = { create: create };
})(window, document);
