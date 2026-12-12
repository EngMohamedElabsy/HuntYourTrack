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

        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'hyt-menu-trigger';
        button.setAttribute('aria-haspopup', 'listbox');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-controls', id);
        if (select.id) button.id = select.id + '-trigger';

        var panel = document.createElement('div');
        panel.id = id;
        panel.className = 'hyt-menu-panel';
        panel.setAttribute('role', 'listbox');
        panel.setAttribute('popover', 'manual');
        panel.tabIndex = -1;

        var list = document.createElement('div');
        list.className = 'hyt-menu-list';
        panel.appendChild(list);

        // The select stays in the DOM as the form value and the label source; it is hidden from
        // sight and from the tab order but not from the form or from anything reading .value.
        select.classList.add('hyt-menu-native');
        select.setAttribute('tabindex', '-1');
        select.setAttribute('aria-hidden', 'true');
        select.parentNode.insertBefore(button, select);
        select.parentNode.insertBefore(panel, select.nextSibling);

        var items = [];
        var active = -1;
        var opening = false;
        var typeahead = '';
        var typeTimer = 0;

        function label() {
            var o = select.options[select.selectedIndex];
            return o ? (o.textContent || '') : '';
        }

        function syncTrigger() {
            button.textContent = label();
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
                row.setAttribute('data-value', o.value);
                row.setAttribute('aria-selected', String(i === select.selectedIndex));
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
            syncTrigger();
        }

        function setActive(i) {
            if (!items.length) return;
            if (active >= 0 && items[active]) items[active].classList.remove('is-active');
            active = (i + items.length) % items.length;
            var el = items[active];
            el.classList.add('is-active');
            if (el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
        }

        /* One path to an open menu. When the rows carry marks from a map that is still arriving,
           the menu waits for it and then builds once; it never builds a second time behind itself.
           The earlier version built immediately and rebuilt when the map landed, and that second
           path lost a race on exactly one row - the flag it had already been given was dropped. */
        function open() {
            if (opening || panel.matches(':popover-open')) return;
            document.dispatchEvent(new CustomEvent('hyt:menu-opening'));
            var ready = (opts.flags && window.hytRegionMarkReady && window.hytRegionMarkReady.then)
                ? window.hytRegionMarkReady : null;
            if (!ready) { show(); return; }
            opening = true;
            ready.then(function () { opening = false; show(); }, function () { opening = false; show(); });
        }

        function show() {
            if (panel.matches(':popover-open')) return;
            build();
            if (panel.showPopover) panel.showPopover(); else panel.setAttribute('open', '');
            panel.classList.toggle('is-still', reducedMotion());
            panel.classList.add(OPEN_CLASS);
            button.setAttribute('aria-expanded', 'true');
            placeOrigin(panel, button);
            setActive(Math.max(0, select.selectedIndex));
            panel.focus();
            document.addEventListener('pointerdown', onOutside, true);
        }

        function close(returnFocus) {
            if (!panel.matches(':popover-open') && !panel.hasAttribute('open')) return;
            panel.classList.remove(OPEN_CLASS);
            if (panel.hidePopover && panel.matches(':popover-open')) panel.hidePopover(); else panel.removeAttribute('open');
            button.setAttribute('aria-expanded', 'false');
            document.removeEventListener('pointerdown', onOutside, true);
            if (returnFocus) button.focus();
        }

        function pick(value) {
            select.value = value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
            syncTrigger();
            close(true);
        }

        function onOutside(e) {
            if (!panel.contains(e.target) && !button.contains(e.target)) close(false);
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
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
            else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
            else if (e.key === 'End') { e.preventDefault(); setActive(items.length - 1); }
            else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (active >= 0) pick(items[active].getAttribute('data-value')); }
            else if (e.key === 'Escape') { e.preventDefault(); close(true); }
            else if (e.key === 'Tab') { close(false); }
            else if (e.key.length === 1) {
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
            get value() { return select.value; }
        };
        select.__hytMenu = api;
        attached.push(api);
        syncTrigger();
        return api;
    }

    /* Attach every select that carries data-hyt-menu, so a page opts in with markup alone. */
    function attachAll(root) {
        var out = [];
        (root || document).querySelectorAll('select[data-hyt-menu]').forEach(function (s) {
            out.push(attach(s, { flags: s.hasAttribute('data-hyt-flags'), stagger: s.hasAttribute('data-hyt-stagger') }));
        });
        return out;
    }

    /* The region marks arrive after the menus are attached (the map is fetched on the first open),
       so the triggers that were built before it paint their flag from this event instead of each
       holding a copy of the map. */
    var attached = [];
    document.addEventListener('hyt:flags-ready', function () {
        for (var i = 0; i < attached.length; i++) {
            try { attached[i].sync(); } catch (e) {}
        }
    });

    window.hytMenu = { attach: attach, attachAll: attachAll, reducedMotion: reducedMotion };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { attachAll(); });
    else attachAll();
})();
