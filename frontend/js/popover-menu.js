/* One menu, everywhere.

   A native <select> is drawn by the operating system: it cannot carry a transition, a flag or a
   mark. This replaces one with a button and a Popover, and every filter menu in the catalogue uses
   it, so the timing, the origin, the backdrop and the close are the same wherever a menu opens.

   The motion is Chrome's Modern Web Guidance "natural interactions" pattern: the panel grows from
   the corner that touches its trigger, 300ms on a curve that overshoots and settles, with a
   separate 150ms fade, and only transform and opacity so it stays on the compositor. Reduced motion
   removes the transition rather than shortening it (see popover-menu.css).

   Keyboard: ArrowDown/Up move, Home/End jump, Enter or Space picks, Escape closes and returns focus
   to the trigger, Tab closes, and typing a letter jumps to the next label starting with it. The
   Popover API gives light-dismiss and Escape natively; everything below is what it does not.

   Usage:
     const menu = window.hytMenu.attach(selectEl, { flags: true, stagger: true });
     menu.setItems([{ value, label, mark }]);
     menu.value;  menu.refresh();
*/
(function () {
    'use strict';

    var OPEN_CLASS = 'is-open';
    var uid = 0;

    /* One answer to "should this animate?", the same one the canvases ask: the in-app Motion
       setting (Full / Reduced / Off) and the OS preference, whichever asks for less. Reading the
       media query alone would animate for someone who set Motion to Off in the app. */
    function reducedMotion() {
        if (window.HYT_MOTION && typeof window.HYT_MOTION.reduced === 'function') return window.HYT_MOTION.reduced();
        if (document.body && document.body.classList.contains('hyt-reduced-motion')) return true;
        return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    /* Where the panel lands decides which corner it grows from. A menu that flips above its
       trigger and still grows from its top edge reads as a mistake. */
    function placeOrigin(panel, trigger) {
        var t = trigger.getBoundingClientRect();
        /* offsetWidth/offsetHeight, not the bounding rect: the panel is mid-animation when it is
           placed, and a rect of a scaled element reports 90% of its size. Placing a 208px panel as
           if it were 188px is how it ended up hanging 20px off the edge of the window. */
        var p = { width: panel.offsetWidth, height: panel.offsetHeight };
        var gap = 6;
        var vw = document.documentElement.clientWidth;
        var vh = document.documentElement.clientHeight;
        // below the trigger when it fits, otherwise above it
        var below = t.bottom + gap + p.height <= vh || t.top - gap - p.height < 0;
        var top = below ? t.bottom + gap : t.top - gap - p.height;
        /* A trigger in the right half of the window keeps the panel's right edge against its own,
           so a menu in the right-hand filter rail never runs off the window; a trigger on the left
           keeps the left edges together. The panel is wider than the rail's trigger, so aligning
           the near edge is the difference between a menu that fits and one that hangs off. */
        var rightAligned = (t.left + t.width / 2) > vw / 2;
        var left = rightAligned ? (t.right - p.width) : t.left;
        if (left + p.width > vw - 8) left = vw - 8 - p.width;
        if (left < 8) left = 8;
        if (top < 8) top = 8;
        panel.style.top = Math.round(top) + 'px';
        panel.style.left = Math.round(left) + 'px';
        // the panel grows from the corner that touches the trigger, so a flipped menu grows upward
        panel.style.setProperty('--hyt-menu-origin', (below ? 'top' : 'bottom') + ' ' + (rightAligned ? 'right' : 'left'));
    }

    function attach(select, opts) {
        if (!select || select.__hytMenu) return select && select.__hytMenu;
        opts = opts || {};
        var id = 'hyt-menu-' + (++uid);
        var multi = select.hasAttribute('data-hyt-multi') || select.multiple;
        /* A list of sixty is a list you search, not one you arrow through: past a dozen rows the
           panel grows a field of its own, the same way a person would reach for one. A page can
           also ask for it outright with data-hyt-search or opts.searchable. */
        var searchable = Boolean(opts.searchable || select.hasAttribute('data-hyt-search') || select.options.length > 12);

        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'hyt-menu-trigger';
        button.setAttribute('aria-haspopup', 'listbox');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', id);
        if (select.id) button.id = select.id + '-trigger';

        /* A row of admin filters sizes its selects with an inline max-width so the bar stays on one
           line. The trigger is the visible control now, so it carries those constraints with it;
           padding, borders and backgrounds are the shape the shared rule owns and are not copied. */
        if (select.style) {
            ['minWidth', 'maxWidth', 'width', 'marginTop', 'marginBottom'].forEach(function (prop) {
                if (select.style[prop]) button.style[prop] = select.style[prop];
            });
        }

        var panel = document.createElement('div');
        panel.id = id;
        panel.className = 'hyt-menu-panel';
        panel.setAttribute('role', 'listbox');
        panel.setAttribute('popover', 'manual');
        panel.tabIndex = -1;

        var list = document.createElement('div');
        list.className = 'hyt-menu-list';
        /* A listbox cannot hold a text field, so a searchable menu is a dialog over a listbox. The
           rows keep their role and the panel keeps the keyboard; only the wrapper's role changes. */
        if (searchable) {
            panel.setAttribute('role', 'dialog');
            panel.removeAttribute('aria-haspopup');
            list.setAttribute('role', 'listbox');
            if (multi) list.setAttribute('aria-multiselectable', 'true');
            panel.setAttribute('aria-label', select.getAttribute('aria-label') || 'Choose an option');
        }
        /* One way to build the field, so the two places that can decide a list needs one cannot
           drift apart: the attach below, and the open (ensureSearch). */
        function makeSearch() {
            var input = document.createElement('input');
            input.type = 'search';
            input.className = 'hyt-menu-search';
            input.setAttribute('autocomplete', 'off');
            input.setAttribute('placeholder', 'Search');
            input.setAttribute('aria-label', 'Search this list');
            return input;
        }

        var search = null;
        if (searchable) {
            search = makeSearch();
            panel.appendChild(search);
        }
        panel.appendChild(list);

        // The select stays in the DOM as the form value and the label source; it is hidden from
        // sight and from the tab order but not from the form or from anything reading .value.
        select.classList.add('hyt-menu-native');
        select.setAttribute('tabindex', '-1');
        select.setAttribute('aria-hidden', 'true');
        select.parentNode.insertBefore(button, select);
        /* The panel goes on the body rather than beside its select. A popover escapes clipping and
           stacking, but it does not escape a display:none ancestor: a menu mounted inside a card
           that is still hidden opened as a zero-size panel in the top layer. On the body it opens
           wherever the trigger is, and a card that reveals itself later needs no second attach. */
        document.body.appendChild(panel);

        /* A filter that can hold more than one answer says so in markup: data-hyt-multi. The set
           lives here rather than on the <select>, because a select without the multiple attribute
           can only ever hold one value and the page's own filter code still reads exactly one. The
           menu carries the whole set on `values` and in the hyt:menu-change event, so a page opts
           into the set one filter at a time instead of every filter changing at once. */

        var chosen = [];
        var backdrop = null;
        if (multi) panel.setAttribute('aria-multiselectable', 'true');

        var items = [];
        var active = -1;
        var opening = false;
        var typeahead = '';
        var typeTimer = 0;

        function isAllValue(v) { return v === 'all' || v === ''; }

        function optionFor(value) {
            for (var i = 0; i < select.options.length; i++) if (select.options[i].value === value) return select.options[i];
            return null;
        }

        function label() {
            /* A single answer prints itself. More than one prints how many, because six country
               names do not fit on a trigger and a truncated first name would read as the only one
               chosen; the full list is the trigger's title, so a pointer still finds it. */
            if (multi) {
                if (!chosen.length) {
                    var head = select.options[0];
                    return head ? (head.textContent || '') : '';
                }
                if (chosen.length === 1) {
                    var only = optionFor(chosen[0]);
                    return only ? (only.textContent || '') : '';
                }
                return chosen.length + ' chosen';
            }
            var o = select.options[select.selectedIndex];
            return o ? (o.textContent || '') : '';
        }

        function syncTrigger() {
            /* A select that cannot be changed cannot be opened either. A page fills several of these
               lists from data after the first paint and declares the control disabled until the
               list it will hold is the real one (the catalogue rail's facets); a trigger that still
               answered a press would hand the reader the placeholder rows the disabled select was
               refusing, so the state is read here, from the select itself, on every sync. The
               attribute is watched too, below, so a page that disables one after attach is
               obeyed without having to remember to call this. */
            button.disabled = !!select.disabled;
            if (select.disabled) {
                button.setAttribute('aria-disabled', 'true');
                if (panel.matches(':popover-open') || panel.hasAttribute('open')) close(false);
            } else {
                button.removeAttribute('aria-disabled');
            }
            /* The current value prints into its own span: a trigger that shares a narrow row with a
               text field has to be able to ellipsis the value, and a bare text node in a flex
               button cannot be ellipsised without taking the caret with it. */
            var text = button.querySelector('.hyt-menu-trigger-label');
            if (!text) {
                text = document.createElement('span');
                text.className = 'hyt-menu-trigger-label';
                button.appendChild(text);
            }
            text.textContent = label();
            if (multi) {
                var names = chosen.map(function (v) { var o = optionFor(v); return o ? (o.textContent || '').trim() : ''; });
                if (names.length > 1) button.title = names.join(', ');
                else button.removeAttribute('title');
            }
            var o = select.options[select.selectedIndex];
            /* The trigger carries the same mark as the row it stands for, so a menu whose current
               value is a country shows that country's flag while it is closed - the rail reads
               "Egypt" with the flag beside it instead of going plain until someone opens it. */
            var mark = o ? optionMark(o) : '';
            button.classList.toggle('has-mark', !!mark);
            var slot = button.querySelector('.hyt-menu-mark');
            if (mark) {
                if (!slot) {
                    slot = document.createElement('span');
                    slot.className = 'hyt-menu-mark';
                    button.insertBefore(slot, button.firstChild);
                }
                slot.innerHTML = mark;
            } else if (slot) {
                slot.remove();
            }
        }

        function optionMark(o) {
            if (o.hasAttribute('data-mark')) return o.getAttribute('data-mark');
            if (!opts.flags) return '';
            return window.hytRegionMark ? window.hytRegionMark(o.value) : '';
        }

        function build() {
            list.textContent = '';
            items = [];
            panel.classList.toggle('hyt-menu-many-rows', select.options.length > 200);
            var frag = document.createDocumentFragment();
            /* If any row in this menu carries a mark, every row gets the mark's column, empty or
               not. Without that the one row with no mark - "All countries", whose value is empty -
               starts its label 28px left of the other 200 and the list reads as two columns. */
            var anyMark = opts.flags || Boolean(select.querySelector('option[data-mark]'));
            for (var i = 0; i < select.options.length; i++) {
                var o = select.options[i];
                var row = document.createElement('button');
                row.type = 'button';
                row.className = 'hyt-menu-item';
                row.setAttribute('role', 'option');
                row.id = id + '-opt-' + i;
                row.setAttribute('data-value', o.value);
                row.setAttribute('aria-selected', String(multi ? chosen.indexOf(o.value) !== -1 : i === select.selectedIndex));
                var mark = optionMark(o);
                if (mark || anyMark) {
                    var icon = document.createElement('span');
                    icon.className = 'hyt-menu-item-mark';
                    icon.setAttribute('aria-hidden', 'true');
                    if (mark) icon.innerHTML = mark;
                    row.appendChild(icon);
                }
                var text = document.createElement('span');
                text.className = 'hyt-menu-item-label';
                text.textContent = o.textContent || '';
                row.appendChild(text);
                if (opts.stagger) row.style.setProperty('--hyt-menu-i', String(Math.min(items.length, 8)));
                frag.appendChild(row);
                items.push(row);
            }
            list.appendChild(frag);
            if (multi) list.appendChild(footRow());
            if (search) {
                search.value = '';
                search.addEventListener('input', function () { applyFilter(search.value); });
                search.addEventListener('keydown', onSearchKey);
            }
            syncTrigger();
        }

        /* The multi menu does not close on every pick - choosing three countries would mean opening
           it three times - so it carries its own way out, and a way back to "all". */
        function footRow() {
            var foot = document.createElement('div');
            foot.className = 'hyt-menu-foot';
            var clear = document.createElement('button');
            clear.type = 'button';
            clear.className = 'hyt-menu-foot-btn';
            clear.textContent = 'Clear';
            clear.addEventListener('click', function () { setChosen([]); });
            var done = document.createElement('button');
            done.type = 'button';
            done.className = 'hyt-menu-foot-btn hyt-menu-foot-btn--primary';
            done.textContent = 'Done';
            done.addEventListener('click', function () { close(true); });
            foot.appendChild(clear);
            foot.appendChild(done);
            return foot;
        }

        /* One path for a change of set, whatever changed it: the rows, the Clear button, or a page
           calling setValues. The native select keeps the last answer picked, so a page that still
           reads one value reacts to the newest pick rather than to nothing. */
        function setChosen(next) {
            if (select.disabled) return;
            chosen = next.slice();
            if (select.multiple) {
                for (var i = 0; i < select.options.length; i++) select.options[i].selected = chosen.indexOf(select.options[i].value) !== -1;
            } else {
                var last = chosen.length ? optionFor(chosen[chosen.length - 1]) : select.options[0];
                if (last) select.value = last.value;
            }
            for (var j = 0; j < items.length; j++) {
                items[j].setAttribute('aria-selected', String(chosen.indexOf(items[j].getAttribute('data-value')) !== -1));
            }
            syncTrigger();
            select.dispatchEvent(new Event('change', { bubbles: true }));
            select.dispatchEvent(new CustomEvent('hyt:menu-change', { bubbles: true, detail: { values: chosen.slice() } }));
        }

        function visibleRows() {
            return items.filter(function (row) { return !row.classList.contains('is-filtered-out'); });
        }

        /* The active row is an index into the rows a person can see, not into every row: with a
           filter on, arrowing through hidden rows is the bug that makes a search feel broken. */
        function setActive(i) {
            var rows = visibleRows();
            if (!rows.length) return;
            if (active >= 0 && items[active]) items[active].classList.remove('is-active');
            active = items.indexOf(rows[(i + rows.length) % rows.length]);
            var el = items[active];
            el.classList.add('is-active');
            if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
        }

        function stepActive(delta) {
            var rows = visibleRows();
            if (!rows.length) return;
            var at = rows.indexOf(items[active]);
            if (at === -1) at = delta > 0 ? -1 : 0;
            var next = rows[(at + delta + rows.length) % rows.length];
            setActive(items.indexOf(next));
        }

        /* "ger" has to find German, not only a label that begins with it: the match is the start of
           any word in the label, which is how a person reads a list of language names. */
        function wordStartMatch(text, query) {
            var t = String(text || '').toLowerCase();
            if (t.indexOf(query) === 0) return true;
            var words = t.split(/[^\p{L}\p{N}]+/u);
            for (var i = 0; i < words.length; i++) {
                if (words[i] && words[i].indexOf(query) === 0) return true;
            }
            return false;
        }

        function applyFilter(query) {
            var q = String(query || '').trim().toLowerCase();
            var shown = 0;
            for (var i = 0; i < items.length; i++) {
                var row = items[i];
                var labelEl = row.querySelector('.hyt-menu-item-label');
                var match = !q || wordStartMatch(labelEl ? labelEl.textContent : '', q);
                row.classList.toggle('is-filtered-out', !match);
                if (match) shown++;
            }
            var empty = list.querySelector('.hyt-menu-noresult');
            if (!shown) {
                if (!empty) {
                    empty = document.createElement('div');
                    empty.className = 'hyt-menu-noresult';
                    list.appendChild(empty);
                }
                empty.textContent = 'Nothing matches "' + String(query || '').trim() + '"';
            } else if (empty) {
                empty.remove();
            }
            var rows = visibleRows();
            if (rows.length) setActive(items.indexOf(rows[0]));
        }

        /* One path to an open menu. When the rows carry marks from a map that is still arriving,
           the menu waits for it and then builds once; it never builds a second time behind itself.
           The earlier version built immediately and rebuilt when the map landed, and that second
           path lost a race on exactly one row - the flag it had already been given was dropped. */
        /* Whether a list needs a search field is a question about the list as it is when it opens,
           not as it was when the menu was attached. A select filled from an endpoint holds one
           option at attach time and a thousand by the time anyone opens it, so the attach-time
           count answered a question nobody was asking: on the jobs board the country menu opened
           with 64 rows, the company menu 58 and the skills menu 168, and none of them had a field,
           while the catalogue's provider menu only had one because a data-hyt-search attribute said
           so by hand. The field is created here, from the count the reader is about to meet, so
           every long menu gets one by construction and no page has to know it needs to ask. */
        function ensureSearch() {
            if (search) return;
            if (!(opts.searchable || select.hasAttribute('data-hyt-search') || select.options.length > 12)) return;
            search = makeSearch();
            panel.insertBefore(search, list);
            /* A listbox cannot hold a text field, so the wrapper becomes a dialog over the list -
               the same shape attach gives a menu it knew would be searchable. */
            panel.setAttribute('role', 'dialog');
            panel.removeAttribute('aria-haspopup');
            list.setAttribute('role', 'listbox');
            if (multi) list.setAttribute('aria-multiselectable', 'true');
            panel.setAttribute('aria-label', select.getAttribute('aria-label') || 'Choose an option');
        }

        function open() {
            if (select.disabled) return;
            if (opening || panel.matches(':popover-open')) return;
            document.dispatchEvent(new CustomEvent('hyt:menu-opening'));
            var ready = (opts.flags && window.hytRegionMarkReady && window.hytRegionMarkReady.then)
                ? window.hytRegionMarkReady : null;
            if (!ready) { show(); return; }
            opening = true;
            ready.then(function () { opening = false; show(); }, function () { opening = false; show(); });
        }

        /* On a phone a menu anchored to its trigger is a box clipped by the window: the list is
           taller than the space under the field, the keyboard is up, and the rows are 34px targets
           under a thumb. Below the phone breakpoint the same panel becomes a sheet at the bottom of
           the window, over a backdrop, with the rows at 44px. One menu, two placements. */
        function isSheet() {
            return Boolean(window.matchMedia && window.matchMedia('(max-width: 700px)').matches);
        }

        function showBackdrop() {
            if (!backdrop) {
                backdrop = document.createElement('div');
                backdrop.className = 'hyt-menu-backdrop';
                backdrop.addEventListener('pointerdown', function () { close(false); });
                document.body.appendChild(backdrop);
            }
            backdrop.classList.add('is-open');
        }

        function show() {
            if (panel.matches(':popover-open')) return;
            ensureSearch();
            build();
            if (panel.showPopover) panel.showPopover(); else panel.setAttribute('open', '');
            panel.classList.toggle('is-still', reducedMotion());
            var sheet = isSheet();
            panel.classList.toggle('hyt-menu-sheet', sheet);
            panel.classList.add(OPEN_CLASS);
            button.setAttribute('aria-expanded', 'true');
            if (sheet) showBackdrop(); else placeOrigin(panel, button);
            setActive(Math.max(0, multi ? 0 : select.selectedIndex));
            /* The caret belongs in the field when there is one: a searchable list that opens with
               the caret on the panel makes the first keystroke do nothing a person can see. */
            if (search) { search.focus(); if (search.select) search.select(); }
            else panel.focus();
            document.addEventListener('pointerdown', onOutside, true);
        }

        /* A window that changes width while a menu is open - a phone turned sideways - has to move
           the panel with it, or a sheet keeps its old left edge and a desktop panel keeps a bottom
           anchor it no longer wants. */
        function onResize() {
            if (!panel.matches(':popover-open')) return;
            var sheet = isSheet();
            panel.classList.toggle('hyt-menu-sheet', sheet);
            if (sheet) showBackdrop();
            else { if (backdrop) backdrop.classList.remove('is-open'); placeOrigin(panel, button); }
        }
        window.addEventListener('resize', onResize);

        function close(returnFocus) {
            if (!panel.matches(':popover-open') && !panel.hasAttribute('open')) return;
            panel.classList.remove(OPEN_CLASS);
            if (panel.hidePopover && panel.matches(':popover-open')) panel.hidePopover(); else panel.removeAttribute('open');
            button.setAttribute('aria-expanded', 'false');
            if (backdrop) backdrop.classList.remove('is-open');
            document.removeEventListener('pointerdown', onOutside, true);
            if (returnFocus) button.focus();
        }

        function pick(value) {
            /* A disabled select answers no press, including one that arrived from a row a stale
               panel was already showing. */
            if (select.disabled) return;
            if (multi) {
                /* Picking "all" empties the set, and emptying the set means "all": a filter that
                   looks like it has nothing chosen while a page filters on nothing is the same
                   state said two ways. */
                if (isAllValue(value)) { setChosen([]); return; }
                var at = chosen.indexOf(value);
                var next = chosen.slice();
                if (at === -1) next.push(value); else next.splice(at, 1);
                setChosen(next);
                return;
            }
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            syncTrigger();
            close(true);
        }

        function onOutside(e) {
            if (!panel.contains(e.target) && !button.contains(e.target)) close(false);
        }

        function onSearchKey(e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); stepActive(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); stepActive(-1); }
            else if (e.key === 'Enter') {
                e.preventDefault();
                if (active >= 0 && items[active]) pick(items[active].getAttribute('data-value'));
            } else if (e.key === 'Escape') {
                e.preventDefault();
                if (search.value) { search.value = ''; applyFilter(''); }
                else close(true);
            }
        }

        button.addEventListener('click', function () {
            if (panel.matches(':popover-open')) close(true); else open();
        });

        button.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                open();
            }
        });

        panel.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); stepActive(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); stepActive(-1); }
            else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
            else if (e.key === 'End') { e.preventDefault(); var rows = visibleRows(); if (rows.length) setActive(items.indexOf(rows[rows.length - 1])); }
            else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (active >= 0) pick(items[active].getAttribute('data-value'));
                /* a set is built from several picks, so the menu stays open and the keyboard stays
                   on the row it just toggled */
                if (multi && items[active]) items[active].focus();
            }
            else if (e.key === 'Escape') { e.preventDefault(); close(true); }
            else if (e.key === 'Tab') { close(false); }
            else if (e.key.length === 1 && e.target !== search) {
                typeahead += e.key.toLowerCase();
                clearTimeout(typeTimer);
                typeTimer = setTimeout(function () { typeahead = ''; }, 600);
                for (var i = 0; i < items.length; i++) {
                    var t = (items[i].textContent || '').toLowerCase();
                    if (t.indexOf(typeahead) === 0) { setActive(i); break; }
                }
            }
        });

        list.addEventListener('click', function (e) {
            var row = e.target.closest('.hyt-menu-item');
            if (row && list.contains(row)) pick(row.getAttribute('data-value'));
        });

        select.addEventListener('change', syncTrigger);
        panel.addEventListener('toggle', function (e) {
            if (e.newState === 'closed') close(false);
        });

        var api = {
            el: panel,
            trigger: button,
            select: select,
            open: open,
            close: close,
            build: build,
            refresh: function () { build(); },
            /* the trigger prints the selected option's words. A caller that rewrites those words -
               the providers page repaints its facet counts on every filter change - has to say so,
               or the closed menu keeps the count it was opened with. */
            sync: syncTrigger,
            get value() { return select.value; },
            get values() { return multi ? chosen.slice() : (select.value ? [select.value] : []); },
            setValues: function (list) { if (multi) setChosen(list || []); },
            get search() { return search; },
            filter: function (q) { if (search) { search.value = q; applyFilter(q); } }
        };
        select.__hytMenu = api;
        attached.push(api);
        /* A page can disable a facet after the menu is attached - the catalogue rail does it in its
           markup and enables it when the counted list lands - so the attribute is watched rather
           than assumed constant. */
        if (window.MutationObserver) {
            new MutationObserver(syncTrigger).observe(select, { attributes: true, attributeFilter: ['disabled'] });
        }
        syncTrigger();
        return api;
    }

    function optsFor(s) {
        return { flags: s.hasAttribute('data-hyt-flags'), stagger: s.hasAttribute('data-hyt-stagger') };
    }

    /* Attach every select that carries data-hyt-menu, so a page opts in with markup alone. */
    function attachAll(root) {
        var out = [];
        (root || document).querySelectorAll('select[data-hyt-menu]').forEach(function (s) {
            out.push(attach(s, optsFor(s)));
        });
        return out;
    }

    /* Several pages fill their rails from data after the first paint, so a select that arrives
       later is upgraded when it arrives rather than staying a native control on a page where every
       other menu is ours. A select that was already attached is left alone: attach() checks. */
    function watchForLateMenus() {
        if (!window.MutationObserver || !document.body) return;
        var observer = new MutationObserver(function (records) {
            for (var r = 0; r < records.length; r++) {
                var added = records[r].addedNodes;
                for (var i = 0; i < added.length; i++) {
                    var node = added[i];
                    if (!node || node.nodeType !== 1) continue;
                    if (node.matches && node.matches('select[data-hyt-menu]') && !node.__hytMenu) attach(node, optsFor(node));
                    if (node.querySelectorAll) {
                        node.querySelectorAll('select[data-hyt-menu]').forEach(function (s) {
                            if (!s.__hytMenu) attach(s, optsFor(s));
                        });
                    }
                }
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    /* The region marks arrive after the menus are attached (the map is fetched on the first open),
       so the triggers that were built before it paint their flag from this event instead of each
       holding a copy of the map. */
    var attached = [];

    /* A language switch rewrites the <option> text in place, and a menu built before it would keep
       the words it was built with. The rows are rebuilt from the select, which is the source. */
    window.addEventListener('hyt:langChanged', function () {
        for (var i = 0; i < attached.length; i++) {
            try { attached[i].refresh(); } catch (e) {}
        }
    });
    document.addEventListener('hyt:flags-ready', function () {
        for (var i = 0; i < attached.length; i++) {
            try { attached[i].sync(); } catch (e) {}
        }
    });

    /* ── Mounting one into a page that builds its own controls ──────────────────────────────
       A card that composes a row - a language name beside its level, hours a week beside a budget -
       does not want to write a <select> and wait for the observer. mount() takes the host element
       and the four things the card knows:

         const menu = hytMenu.mount(host, {
           label: 'Level',                       // rendered above the control and wired to it
           value: 'b1',                          // the current value, optional
           options: [{ value: 'a1', label: 'A1', emoji: '🇩🇪', image: { x: 12, y: 3 } }, ...],
           onChange: function (value) { ... },   // one value for a single-choice menu
           multi: false                          // see below
         });

       What it gives back is the same api attach() gives, plus `values` for a multi menu and `host`
       for the wrapper it built. The wrapper is the hook a row should style:

         <span class="hyt-menu-field" data-hyt-menu-field>
           <label class="hyt-menu-label">Level</label>
           <button class="hyt-menu-trigger">...</button>
           <select class="hyt-menu-native">...</select>   (hidden; the form value)
         </span>

       A row at 375 is styled from the row's own CSS, not from this file:

         .row { display: flex; gap: 8px; align-items: end; }
         .row > input { flex: 1 1 auto; min-width: 0; }
         .row > .hyt-menu-field { flex: 0 0 40%; min-width: 0; }

       The field is a column flex box that never exceeds its share: the trigger is width:100%, the
       value ellipsises, and the caret keeps its own box, so nothing clips and the row does not
       scroll sideways.

       A filter that holds several answers is the same component with multi: true. One value and
       many are not two components: the panel, the keyboard, the sheet and the trigger are one
       implementation, and the only differences are that a pick toggles instead of closing, that
       the trigger prints "N chosen" (the full list is its title), and that onChange receives an
       array. A multi menu also carries Clear and Done in a footer, because it does not close on
       every pick. */
    function mount(host, options) {
        if (!host) return null;
        options = options || {};
        var multi = Boolean(options.multi);

        var field = document.createElement('span');
        field.className = 'hyt-menu-field' + (multi ? ' is-multi' : '');
        field.setAttribute('data-hyt-menu-field', '');

        var select = document.createElement('select');
        select.id = 'hyt-menu-' + (++uid) + '-native';
        select.setAttribute('data-hyt-menu', '');
        if (multi) select.setAttribute('data-hyt-multi', '');

        if (options.label) {
            var label = document.createElement('label');
            label.className = 'hyt-menu-label';
            label.id = select.id + '-label';
            label.textContent = String(options.label);
            field.appendChild(label);
        }

        (options.options || []).forEach(function (o) {
            var opt = document.createElement('option');
            opt.value = String(o.value);
            opt.textContent = o.label == null ? String(o.value) : String(o.label);
            /* An emoji or a flag is the option's mark. It travels on the option as data-mark, which
               is the same channel the country menus use, so the closed trigger and the row print
               the same glyph without a second code path. */
            if (o.emoji) {
                opt.setAttribute('data-mark', '<span class="hyt-flag-emoji">' + String(o.emoji).replace(/[<>&"]/g, '') + '</span>');
            }
            /* image: { x, y } is a cell in the shipped flag sheet (assets/flags/flags-4x3.png), the
               same sprite the country menus already paint. A character needs an emoji font on the
               device; a sprite cell does not, so a language list that must show flags everywhere
               says image rather than emoji. Both travel as data-mark, so the row and the closed
               trigger print whichever one the option carries. */
            if (o.image && typeof o.image === 'object') {
                opt.setAttribute('data-mark', '<span class="hyt-flag" style="--hyt-flag-x:' + Number(o.image.x || 0)
                    + ';--hyt-flag-y:' + Number(o.image.y || 0) + '"></span>');
            }
            select.appendChild(opt);
        });
        if (options.value !== undefined && options.value !== null) select.value = String(options.value);

        field.appendChild(select);
        host.appendChild(field);

        var api = attach(select, {});
        if (options.label) api.trigger.setAttribute('aria-labelledby', select.id + '-label ' + api.trigger.id);
        if (typeof options.onChange === 'function') {
            select.addEventListener('change', function () {
                options.onChange(multi ? api.values : select.value);
            });
        }
        api.host = field;
        return api;
    }

    window.hytMenu = { attach: attach, attachAll: attachAll, mount: mount, reducedMotion: reducedMotion };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { attachAll(); watchForLateMenus(); });
    } else {
        attachAll();
        watchForLateMenus();
    }
})();
