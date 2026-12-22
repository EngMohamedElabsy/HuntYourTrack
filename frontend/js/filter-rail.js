/* The rail's reset control, which is only ever a control when there is something to reset.

   It used to sit beside the rail as a sibling of the collapsed panel, so at 390 it survived the
   fold: a second full-width card with one bordered button in it, under the Filters button, on a
   page where nothing had been filtered yet. Two stacked buttons with no relationship is the shape
   a person reads as a mistake, and a Reset with nothing to reset is an empty control.

   It lives inside the panel now (markup) and it is hidden until one facet is on. "On" is read from
   the control itself: a select is on when its value is not its first option's, which is the
   placeholder on every one of these rails, and a text or date field is on when it holds anything.

   Reset assigns the defaults and updates the custom labels without firing one change event
   (and one list redraw) per facet. The page then repaints once. */
(function (window, document) {
    'use strict';

    function firstValue(el) {
        return el.options.length ? el.options[0].value : '';
    }

    function isTextOrDate(el) {
        return /^(search|text|date|month)$/.test(el.type || '');
    }

    function isOn(el) {
        if (!el || el.disabled) return false;
        if (el.tagName === 'SELECT') return el.value !== firstValue(el);
        return isTextOrDate(el) && String(el.value || '').trim() !== '';
    }

    function sync(bar) {
        var btn = bar.querySelector('.hyt-filter-reset-btn');
        mirror(bar, countSource());
        if (!btn) return;
        /* A page can hold a facet that is not a select in this bar - the internships chip row is
           one - so the bar asks the page whether anything of its own is narrowing the list. Without
           that, a list narrowed to one group offered no Reset at all. */
        var on = Array.prototype.some.call(bar.querySelectorAll('select, input'), isOn)
            || (typeof window.hytRailFilterOn === 'function' && !!window.hytRailFilterOn(bar));
        if (on) btn.removeAttribute('hidden');
        else btn.setAttribute('hidden', '');
    }

    /* The results line lives in the results column, which on a phone is below a panel nine facets
       tall, so the number a filter produces is out of sight while the filter is being set. The
       same sentence is mirrored into the head of the open panel; the line below the rail stays
       where it is, because that is the settled state of the page. */
    /* The catalogue publishes its sentence on the document element and announces it, so the rail
       reads a fact the page wrote rather than scraping a line off the screen. The visible count
       line is gone; the number a reader sees is this one, in the head of the rail. */
    function countSource() {
        return String(document.documentElement.getAttribute('data-catalogue-count') || '').trim();
    }

    function mirror(bar, text) {
        var out = bar.querySelector('.hyt-filter-head-count');
        if (!out) return;
        out.textContent = text ? String(text) : '';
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
        mirror(bar, countSource());
        window.addEventListener('hyt:catalogue-count', function (e) {
            mirror(bar, (e && e.detail && e.detail.text) || countSource());
        });
        if (btn) {
            // Hidden before the first paint of the rail: no facet is on, so there is nothing to reset.
            btn.setAttribute('hidden', '');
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

    function syncControls(bar) {
        // Programmatic value or label updates don't emit change. Don't build the closed menus.
        bar.querySelectorAll('select[data-hyt-menu]').forEach(function (el) {
            if (el.__hytMenu) el.__hytMenu.sync();
        });
        sync(bar);
    }

    function reset(searchId, urlKeys) {
        var bar = document.querySelector('.hyt-filter-toolbar');
        if (bar) {
            bar.querySelectorAll('select, input').forEach(function (el) {
                if (el.tagName === 'SELECT') {
                    el.value = firstValue(el);
                } else if (isTextOrDate(el)) {
                    el.value = '';
                }
            });
            syncControls(bar);
        }
        [searchId, 'hyt-topbar-search-input'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.value = '';
        });
        if (urlKeys && urlKeys.length) {
            var url = new URL(window.location.href);
            urlKeys.forEach(function (key) { url.searchParams.delete(key); });
            if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
        }
    }

    /* ── The rail opens from one button, at every width ─────────────────────────────
       Below 769 the button was the only way to reach the facets, because an open panel ate the
       first screen of a phone. Above 769 the panel was simply always drawn: the right-hand column
       at 1100 and up, and between 769 and 1099 a full-width block of five stacked selects that a
       reader scrolling to the cards walked through whether they wanted it or not.

       He asked for one control - the filter on the right on a PC, opened by its button - so the
       panel is closed until the button says otherwise, at every width, and the button is drawn at
       every width. The page keeps the class on the section (`hyt-filter-toolbar--buttoned`), not
       on the page: search.html's facets are always on the screen and its own button is wired by
       search-facets.js, so a rail without the class is left alone here.

       The choice is remembered for the wide layout only. On a phone the open panel covers the list
       it filters, so a visit starts folded however the last desktop session was left; and a rail
       whose page has no button is never given a state by this file. */
    var WIDE = window.matchMedia('(min-width: 1100px)');
    var OPEN_KEY = 'hyt.filters.open';

    function remembered() {
        try { return window.localStorage.getItem(OPEN_KEY) === '1'; } catch (e) { return false; }
    }

    function remember(open) {
        try { window.localStorage.setItem(OPEN_KEY, open ? '1' : '0'); } catch (e) { /* private mode */ }
    }

    function show(bar, btn, open) {
        bar.classList.toggle('is-open', open);
        if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    /* aria-controls names the panel on two pages and the panel's inner rest on the other two, so
       the section is found from whichever element it names. */
    function railFor(btn) {
        var id = btn.getAttribute('aria-controls');
        var named = id ? document.getElementById(id) : null;
        if (named) {
            var owner = named.closest('.hyt-filter-toolbar');
            if (owner) return owner;
            if (named.classList.contains('hyt-filter-toolbar')) return named;
        }
        var next = btn.nextElementSibling;
        while (next && !next.classList.contains('hyt-filter-toolbar')) next = next.nextElementSibling;
        return next;
    }

    function wireToggle(btn) {
        if (!btn || btn.__hytToggle) return;
        var bar = railFor(btn);
        if (!bar || !bar.classList.contains('hyt-filter-toolbar--buttoned')) return;
        btn.__hytToggle = true;
        show(bar, btn, WIDE.matches && remembered());
        btn.addEventListener('click', function () {
            var open = !bar.classList.contains('is-open');
            show(bar, btn, open);
            if (WIDE.matches) remember(open);
        });
        /* Crossing the breakpoint changes what the panel is - a column beside the list, or a block
           over it - so the state is re-read from the layout the reader is now in. */
        var onWidth = function () { show(bar, btn, WIDE.matches && remembered()); };
        if (WIDE.addEventListener) WIDE.addEventListener('change', onWidth);
        else if (WIDE.addListener) WIDE.addListener(onWidth);
    }

    function wireToggles() {
        Array.prototype.forEach.call(
            document.querySelectorAll('.hyt-filters-toggle, .hyt-filter-toggle'),
            wireToggle
        );
    }

    window.hytFilterRail = { sync: function () {
        document.querySelectorAll('.hyt-filter-toolbar').forEach(syncControls);
    }, reset: reset };
    function boot() { wireAll(); wireToggles(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
