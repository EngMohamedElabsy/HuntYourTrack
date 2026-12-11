/* The rail's reset control, which is only ever a control when there is something to reset.

   It used to sit beside the rail as a sibling of the collapsed panel, so at 390 it survived the
   fold: a second full-width card with one bordered button in it, under the Filters button, on a
   page where nothing had been filtered yet. Two stacked buttons with no relationship is the shape
   a person reads as a mistake, and a Reset with nothing to reset is an empty control.

   It lives inside the panel now (markup) and it is hidden until one facet is on. "On" is read from
   the control itself: a select is on when its value is not its first option's, which is the
   placeholder on every one of these rails, and a text or date field is on when it holds anything.

   Clicking it hides it again on the next tick, so a page that resets by assigning values (no
   change event) still ends up with no Reset showing. */
(function (window, document) {
    'use strict';

    function isOn(el) {
        if (!el || el.disabled) return false;
        if (el.tagName === 'SELECT') {
            var first = el.options.length ? el.options[0].value : '';
            return el.value !== first;
        }
        var type = (el.type || '').toLowerCase();
        if (type === 'search' || type === 'text' || type === 'date' || type === 'month') {
            return String(el.value || '').trim() !== '';
        }
        return false;
    }

    function sync(bar) {
        var btn = bar.querySelector('.hyt-filter-reset-btn');
        mirror(bar, countSource());
        if (!btn) return;
        var on = Array.prototype.some.call(bar.querySelectorAll('select, input'), isOn);
        if (on) btn.removeAttribute('hidden');
        else btn.setAttribute('hidden', '');
    }

    /* The results line lives in the results column, which on a phone is below a panel nine facets
       tall, so the number a filter produces is out of sight while the filter is being set. The
       same sentence is mirrored into the head of the open panel; the line below the rail stays
       where it is, because that is the settled state of the page. */
    function countSource() {
        var all = document.querySelectorAll('p, div, span, h2, h3');
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.children.length) continue;
            var tx = String(el.textContent || '').trim();
            /* "Showing 1-24 of 10,526 records" - the range is part of the sentence, and a pattern
               that only allowed one number matched nothing on a page that pages its list */
            if (/^(Showing [\d,]+(?:[\u2013-][\d,]+)? of [\d,]+|[\d,]+ [a-z]+s? of [\d,]+|No .{0,24}match)/.test(tx)) return el;
        }
        return null;
    }

    function mirror(bar, src) {
        var out = bar.querySelector('.hyt-filter-head-count');
        if (!out) return;
        out.textContent = src ? String(src.textContent || '').trim() : '';
    }

    function wire(bar) {
        if (!bar || bar.__hytRail) return;
        bar.__hytRail = true;
        var btn = bar.querySelector('.hyt-filter-reset-btn');

        /* The button lives in a bar, so a facet scrolls under an opaque strip instead of showing
           through the gaps around a floating control. */
        if (btn && !bar.querySelector('.hyt-filter-foot')) {
            var foot = document.createElement('div');
            foot.className = 'hyt-filter-foot';
            btn.parentNode.insertBefore(foot, btn);
            foot.appendChild(btn);
        }
        var rest = bar.querySelector('.hyt-filter-rest') || bar;
        if (!bar.querySelector('.hyt-filter-head')) {
            var head = document.createElement('div');
            head.className = 'hyt-filter-head';
            var label = document.createElement('span');
            label.className = 'hyt-filter-head-label';
            label.textContent = 'Filters';
            var num = document.createElement('span');
            num.className = 'hyt-filter-head-count';
            head.appendChild(label);
            /* The label and the count are two spans written by different code into one box. Laid
               out in a column they read as two lines, but the text itself still ran together as
               "FiltersShowing 1-24 of 10,526 records" for anything reading the string: a screen
               reader, a copy-paste, a test. The space belongs in the markup, not in the layout. */
            head.appendChild(document.createTextNode(' '));
            head.appendChild(num);
            rest.insertBefore(head, rest.firstChild);
        }
        /* The line is filled in after the catalogue lands, so at wire time it still reads "Loading
           the catalog..." and matches nothing. Resolving it once here was how the head came to be
           built and then left permanently empty: watch for it, and attach to it when it appears. */
        var watched = null;
        var attach = function (src) {
            if (!src || src === watched) return !!src;
            watched = src;
            mirror(bar, src);
            if (window.MutationObserver) {
                new MutationObserver(function () { mirror(bar, src); })
                    .observe(src, { childList: true, characterData: true, subtree: true });
            }
            return true;
        };
        if (!attach(countSource())) {
            window.addEventListener('hyt:catalogUpdated', function () { attach(countSource()); });
            var tries = 0;
            (function again() {
                if (attach(countSource()) || ++tries > 40) return;
                setTimeout(again, 250);
            })();
        }
        if (btn) {
            // Hidden before the first paint of the rail: no facet is on, so there is nothing to reset.
            btn.setAttribute('hidden', '');
            btn.addEventListener('click', function () {
                setTimeout(function () { sync(bar); }, 0);
            });
        }
        // capture, so a change from a menu, a native select, a date field or a text box all arrive
        ['change', 'input'].forEach(function (ev) {
            bar.addEventListener(ev, function () { sync(bar); }, true);
        });
        sync(bar);
    }

    function wireAll() {
        Array.prototype.forEach.call(document.querySelectorAll('.hyt-filter-toolbar'), wire);
    }

    window.hytFilterRail = { sync: function () { wireAll(); } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireAll);
    else wireAll();
})(window, document);
