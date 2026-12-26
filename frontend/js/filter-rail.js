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
        var figs = figureSource();
        mirror(bar, countSource(), figs && figs.figures, figs && figs.caveat);
        if (!btn) return;
        /* A page can hold a facet that is not a select in this bar - the internships chip row is
           one - so the bar asks the page whether anything of its own is narrowing the list. Without
           that, a list narrowed to one group offered no Reset at all. */
        var on = Array.prototype.some.call(bar.querySelectorAll('select, input'), isOn)
            || (typeof window.hytRailFilterOn === 'function' && !!window.hytRailFilterOn(bar));
        if (on) btn.removeAttribute('hidden');
        else btn.setAttribute('hidden', '');
        /* Showing or hiding the button changes the footer's height, and the footer's height is part
           of how tall the content may be. */
        syncRoom(bar);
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

    /* One renderer, two surfaces: the results column's line and the rail's head. A page calls this
       for its own line and the rail calls it for its mirror, so the figures are built once and read
       the same way wherever they land. */
    function drawFigures(el, figures, caveat) {
        if (!el) return;
        el.textContent = '';
        var row = document.createElement('span');
        row.className = 'hyt-count-figs';
        (figures || []).forEach(function (f) {
            /* A figure that names a list is a way into it (23 December): when the page hands over
               an href, the figure IS the link - same classes, same number, same label, so nothing
               about it changes except that it can be pressed, tabbed to and has a title saying
               where it goes. A figure without an href is the text it always was. */
            var one = document.createElement(f.href ? 'a' : 'span');
            one.className = 'hyt-count-fig';
            if (f.href) {
                one.href = String(f.href);
                one.title = String(f.title || '');
            }
            var v = document.createElement('b');
            v.className = 'hyt-count-fig-value';
            v.textContent = String(f.v);
            var l = document.createElement('i');
            l.className = 'hyt-count-fig-label';
            l.textContent = String(f.l || '');
            one.appendChild(v);
            one.appendChild(l);
            if (f.note) {
                var n = document.createElement('em');
                n.className = 'hyt-count-fig-note';
                n.textContent = String(f.note);
                one.appendChild(n);
            }
            row.appendChild(one);
        });
        el.appendChild(row);
        if (caveat) {
            var c = document.createElement('span');
            c.className = 'hyt-count-caveat';
            c.textContent = String(caveat);
            el.appendChild(c);
        }
    }
    window.HYT_COUNT_FIGURES = drawFigures;

    function mirror(bar, text, figures, caveat) {
        var out = bar.querySelector('.hyt-filter-head-count');
        if (!out) return;
        var sentence = text ? String(text) : '';
        /* The sentence stays the line's own text - a screen reader, a hover and a copy-paste all still
           get it - and the figures are what the eye is given. His words of 22 December: the line was
           a paragraph and he wanted numbers, so the same numbers are drawn as figures with a small
           label under each, and the qualifiers sit with the figure they qualify. */
        out.title = sentence;
        if (!figures || !figures.length) {
            out.textContent = sentence;
            return;
        }
        drawFigures(out, figures, caveat);
    }

    /* The figures the page published, if it published any. A page that publishes only the sentence
       gets the sentence: this reads a fact the page wrote rather than inventing one. */
    function figureSource() {
        try {
            var raw = document.documentElement.getAttribute('data-catalogue-figures');
            if (!raw) return null;
            var parsed = JSON.parse(raw);
            return parsed && Array.isArray(parsed.figures) && parsed.figures.length ? parsed : null;
        } catch (e) {
            return null;
        }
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
            /* The footer is the panel's, not the scrolling content's. Inside the content it was the
               last thing in the flow, so the only way to keep it on screen was to pin it over the
               list - and on a phone panel taller than the window it pinned over the last facet,
               half of Sort by sitting under an opaque bar. One level out, the content can stop at
               the footer instead: the panel ends where the footer is and nothing is ever behind it.
               Nothing about the footer itself changes - same element, same rules, same place. */
            if (foot.parentNode !== bar) bar.appendChild(foot);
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
        mirror(bar, countSource(), figureSource() && figureSource().figures, figureSource() && figureSource().caveat);
        window.addEventListener('hyt:catalogue-count', function (e) {
            var detail = (e && e.detail) || {};
            var fromEvent = Array.isArray(detail.figures) && detail.figures.length ? detail : figureSource();
            mirror(bar, (e && e.detail && e.detail.text) || countSource(),
                fromEvent && fromEvent.figures, fromEvent && fromEvent.caveat);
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
        /* The controls this rail lifted out of itself, put back to their declared defaults. See
           liftedControls above: the walk before this one cannot reach them at 1100px and wider.
           The default is read from the control's own data-hyt-default and never inferred from its
           first option - the first option is DOM order, not intent - and a control that declares
           none is left alone and named in the console, because a missing declaration should be
           visible rather than silently guessed at. */
        liftedControls.forEach(function (item) {
            if (!item.classList.contains('hyt-filter-item-moved')) return;
            var sel = item.querySelector('select');
            if (!sel) return;
            var declared = sel.getAttribute('data-hyt-default');
            if (declared === null) {
                if (window.console && window.console.warn) {
                    window.console.warn('[filter-rail] the lifted control ' + (sel.id ? '#' + sel.id : '(no id)')
                        + ' declares no data-hyt-default, so Reset leaves it where it is. Declare the default where the control is defined.');
                }
                return;
            }
            sel.value = declared;
        });
        [searchId, 'hyt-topbar-search-input'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.value = '';
        });
        if (urlKeys && urlKeys.length) {
            var url = new URL(window.location.href);
            urlKeys.forEach(function (key) { url.searchParams.delete(key); });
            if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
        }
        /* The button this rail shows is the rail's own claim that something is filtering, and the
           claim is only true once every step above has run: the controls it lifted out of itself,
           the search field, and the page's own URL. sync() was called before any of that, so it
           read the state of a page that was still filtered and left Reset on screen. Nobody saw it
           while the rail arrived shut; with the rail open on load, an empty result shows a Reset
           button for filters that are not set. So the last word is sync's, on the frame after the
           page's own handlers have answered. */
        var finish = function () {
            var rail = document.querySelector('.hyt-filter-toolbar');
            if (rail) sync(rail);
        };
        finish();
        if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(finish);
    }

    /* Where the order and grouping controls live.
     *
     * The owner's rule: the filter is the left column, and what changes how the results are shown
     * sits above the results on the right, in the same row as the list/grid toggle. So the sort and
     * grouping items are lifted out of the rail and into that row at 1100px and wider, and put back
     * where they were below it. The row is the toggle's own parent - a page without a toggle has no
     * such row, and is left alone rather than given a new one.
     *
     * The move is the node itself, not a copy: the select keeps its menu, its value, its handler and
     * the page's own filter code, all of which read it by id. Below the breakpoint everything goes
     * back to the parent and the position it came from, so the phone and tablet layout is exactly
     * what it was. */
    var MOVE_MIN = 1100;
    /* WHAT THIS RAIL LIFTED. The controls it moves into the results row are still the rail's
       controls, and reset() has to put them back to their defaults - but the walk it does covers
       only what is still inside .hyt-filter-toolbar, so at 1100px and wider it missed every one it
       had moved out. On the internships page that meant Reset left the sort on "az" and the address
       kept sort=az after a Reset, at desktop width only: at 375 the control is still inside the
       toolbar and was reset like the rest. So the rail keeps the list rather than widening a
       selector - a control it moved is a control it owns. */
    var liftedControls = [];
    function isOrderOrGroup(item) {
        var sel = item.querySelector('select');
        return !!(sel && /(^|-)sort$|-order$|-group$|-divide$/.test(sel.id || ''));
    }
    /* The row they move into is the list/grid toggle's own row. A page with no toggle - the jobs
       board, whose list has one shape - names its row instead, and that row is the count line above
       the results. Without the fallback this function returned null on that page and the controls
       never moved at all: they stayed in the rail, and the rail opens from a button now, so a
       desktop reader met a board with no way to change its order without opening the filters. */
    function placementRow() {
        var toggle = document.querySelector('.hyt-view-toggle');
        if (toggle && toggle.parentElement) return toggle.parentElement;
        return document.querySelector('[data-hyt-controls-row]');
    }
    function placeControls() {
        var row = placementRow();
        if (!row) return;
        var wide = window.matchMedia('(min-width: ' + MOVE_MIN + 'px)').matches;
        var items = Array.prototype.filter.call(document.querySelectorAll('.hyt-filter-toolbar .hyt-filter-item'), isOrderOrGroup);
        items.forEach(function (item) {
            if (wide) {
                if (!item.__railHome) item.__railHome = { parent: item.parentNode, next: item.nextSibling };
                row.appendChild(item);
                item.classList.add('hyt-filter-item-moved');
                if (liftedControls.indexOf(item) < 0) liftedControls.push(item);
            } else if (item.__railHome) {
                item.__railHome.parent.insertBefore(item, item.__railHome.next);
                item.__railHome = null;
                item.classList.remove('hyt-filter-item-moved');
            }
        });
        /* The row held one control and sat at the left; with the rail now on the left of the page,
           the row's contents belong at its right-hand end, the toggle last. A row a page named for
           this keeps its own layout: it already puts its count on the left and makes room on the
           right, so nothing is rewritten there beyond the controls arriving. */
        var toggle = row.querySelector('.hyt-view-toggle');
        if (wide) {
            if (toggle) {
                row.style.justifyContent = 'flex-end';
                row.appendChild(toggle);
            }
        } else {
            row.style.justifyContent = '';
            if (toggle && row.firstElementChild !== toggle) row.insertBefore(toggle, row.firstElementChild);
        }
    }
    var placeTimer = 0;
    var roomTimer = 0;
    function queuePlace() {
        clearTimeout(placeTimer);
        placeTimer = setTimeout(placeControls, 120);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', placeControls);
    else placeControls();
    window.addEventListener('resize', queuePlace);
    window.addEventListener('load', queuePlace);
    /* The room is a window measurement, so it follows the window. */
    window.addEventListener('resize', function () {
        clearTimeout(roomTimer);
        roomTimer = setTimeout(syncAllRooms, 120);
    });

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
        /* After the class, not before: the content's own top is only measurable once the panel is
           on the screen, and the room is measured from where the panel actually ended up. */
        if (open) revealPanel(bar, btn);
        syncRoom(bar);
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

    /* His instruction of 26 December, and it is the shape the boards had on the day he is pointing
       at: on a wide screen the filter is a column beside the list and it is there when the page
       opens, without a press. Below the wide breakpoint it is a block over the list and it stays
       shut until it is asked for, which is what a remembered choice there is for.
       So the stored answer is read below 1100 only: a reader who closed the column on a laptop does
       not come back to a page that ignores it, and a reader on a phone gets the same page every
       time until they say otherwise. */
    function initialOpen() { return WIDE.matches ? true : remembered(); }

    function wireToggle(btn) {
        if (!btn || btn.__hytToggle) return;
        var bar = railFor(btn);
        if (!bar || !bar.classList.contains('hyt-filter-toolbar--buttoned')) return;
        btn.__hytToggle = true;
        show(bar, btn, initialOpen());
        btn.addEventListener('click', function () {
            var open = !bar.classList.contains('is-open');
            show(bar, btn, open);
            remember(open);
        });
        /* Crossing the breakpoint changes what the panel is - a column beside the list, or a block
           over it - so the state is re-read from the layout the reader is now in. */
        var onWidth = function () { show(bar, btn, initialOpen()); };
        if (WIDE.addEventListener) WIDE.addEventListener('change', onWidth);
        else if (WIDE.addListener) WIDE.addListener(onWidth);
    }

    /* How tall the scrolling content may be: the window, minus the dock the footer sits above,
       minus the footer itself, measured from where the content actually starts. Measured rather
       than guessed because the panel starts lower on a page with tabs than on one without, and a
       fixed subtraction was 30px wrong on one page and 90 on another. It is a cap, not a height:
       the panel stays as tall as its content until the content would run past the footer. */
    /* The dock's own two numbers, published by js/dock.js. Read, never guessed: the dock is taller
       with a signed-in account's destinations than with the public tiles. */
    function dockNumbers() {
        var root = window.getComputedStyle(document.documentElement);
        return {
            dock: parseFloat(root.getPropertyValue('--hyt-dock-h')) || 56,
            inset: parseFloat(root.getPropertyValue('--hyt-dock-inset')) || 12
        };
    }

    /* The panel opens under a search card and four rows of chips, which on a phone can leave it a
       200px window between the button and the dock - four rows of a filter list and a scrollbar.
       So an opening that would land that cramped brings itself up to the top of the screen first,
       where the window is the whole screen above the dock. It does nothing when the panel already
       has room, which is the case on a first visit and at every width above a phone. */
    function revealPanel(bar, btn) {
        if (window.innerWidth > 768) return;
        var rest = bar.querySelector('.hyt-filter-rest');
        if (!rest) return;
        var foot = bar.querySelector('.hyt-filter-foot');
        var d = dockNumbers();
        var dockTop = window.innerHeight - d.dock - d.inset;
        var footH = foot ? foot.getBoundingClientRect().height : 0;
        var barCss = window.getComputedStyle(bar);
        var gap = parseFloat(barCss.rowGap) || 0;
        var padB = parseFloat(barCss.paddingBottom) || 0;
        /* The test is whether the panel can show itself, not a number picked by hand: if its content
           does not fit the room left between where it opens and the dock, it comes up. Where the
           whole screen gives the content room - courses and jobs at 375 - there is then no inner
           scroll and no section cut at the panel's edge. An 8px tolerance so a rounding pixel does
           not move a page. */
        var room = dockTop - rest.getBoundingClientRect().top - footH - gap - padB;
        if (room >= rest.scrollHeight - 8) return;
        var anchor = btn || bar;
        var y = anchor.getBoundingClientRect().top + window.pageYOffset - 12;
        /* Smooth, not a jump: a page that teleports under a press reads as a fault even when it is
           helping. The cap follows the scroll frame by frame, so the panel opens to its full window
           as it arrives instead of arriving small and then growing. */
        try {
            window.scrollTo({ top: Math.max(0, y), left: 0, behavior: 'smooth' });
        } catch (e) {
            window.scrollTo(0, Math.max(0, y));
        }
        var until = Date.now() + 700;
        (function follow() {
            syncRoom(bar);
            if (Date.now() < until) window.requestAnimationFrame(follow);
        })();
    }

    function syncRoom(bar) {
        if (!bar) return;
        bar.style.removeProperty('--hyt-facet-room');
        if (!bar.classList.contains('is-open')) return;
        if (window.innerWidth > 768) return;
        var rest = bar.querySelector('.hyt-filter-rest');
        if (!rest) return;
        var foot = bar.querySelector('.hyt-filter-foot');
        var dock = dockNumbers();
        /* The footer is as tall as its button, and its button is hidden until something is filtering.
           Measured while hidden it is 13px, and the panel would then be 35px too tall the moment a
           reader ticked the first box. So the height is remembered from when it was last shown and
           the empty case borrows the last real one. */
        var footH = foot ? Math.round(foot.getBoundingClientRect().height) : 0;
        if (footH >= 24) bar.__hytFootH = footH;
        else footH = bar.__hytFootH || 48;
        var dockTop = window.innerHeight - dock.dock - dock.inset;
        /* Everything between the content's bottom and the panel's bottom: the gap the panel puts
           between its parts, and its own padding under the footer. Read, because both are set in
           CSS and both differ from the 16px this sum used to assume. */
        var barCss = window.getComputedStyle(bar);
        var gap = parseFloat(barCss.rowGap) || 0;
        var padB = parseFloat(barCss.paddingBottom) || 0;
        var room = dockTop - rest.getBoundingClientRect().top - footH - gap - padB;
        bar.style.setProperty('--hyt-facet-room', Math.max(160, Math.round(room)) + 'px');
        /* The head, the footer's margins and the panel's own padding are not in that sum, and they
           are not the same on four pages. One pass against the box the browser actually laid out
           settles it: whatever still hangs past the dock comes off the cap. */
        var over = bar.getBoundingClientRect().bottom - dockTop;
        if (over > 1) bar.style.setProperty('--hyt-facet-room', Math.max(160, Math.round(room - over)) + 'px');
    }

    function syncAllRooms() {
        Array.prototype.forEach.call(document.querySelectorAll('.hyt-filter-toolbar'), syncRoom);
    }

    function wireToggles() {
        Array.prototype.forEach.call(
            document.querySelectorAll('.hyt-filters-toggle, .hyt-filter-toggle'),
            wireToggle
        );
    }

    window.hytFilterRail = { sync: function () {
        document.querySelectorAll('.hyt-filter-toolbar').forEach(syncControls);
    }, reset: reset, room: syncAllRooms, reveal: revealPanel };
    /* Anything a reader presses inside the panel can change how tall it is - a section opening, a
       list inside it opening, the Reset appearing - so the room is re-measured on the frame after
       the press rather than only when the panel itself opens. */
    function watchPresses() {
        document.addEventListener('click', function (e) {
            var t = e.target;
            var bar = t && t.closest ? t.closest('.hyt-filter-toolbar') : null;
            if (!bar) return;
            /* Twice: once when the press has been laid out, and once after the 190ms the panel
               takes to grow, because a section that is still opening has not reached its height on
               the first frame and the second pass is the one that sees the real box. */
            if (window.requestAnimationFrame) window.requestAnimationFrame(function () { syncRoom(bar); });
            else setTimeout(function () { syncRoom(bar); }, 30);
            setTimeout(function () { syncRoom(bar); }, 320);
        }, true);
    }

    function boot() { wireAll(); wireToggles(); syncAllRooms(); watchPresses(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
