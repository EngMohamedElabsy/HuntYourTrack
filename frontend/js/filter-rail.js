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
        if (!btn) return;
        var on = Array.prototype.some.call(bar.querySelectorAll('select, input'), isOn);
        if (on) btn.removeAttribute('hidden');
        else btn.setAttribute('hidden', '');
    }

    function wire(bar) {
        if (!bar || bar.__hytRail) return;
        bar.__hytRail = true;
        var btn = bar.querySelector('.hyt-filter-reset-btn');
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
