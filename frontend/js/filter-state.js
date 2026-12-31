/* One owner of a catalogue page's filter state: the rail, the search bar and the address.

   Every catalogue page kept its own. Courses wrote ?q= and one parameter per facet into the address
   and read them back on load; the other three kept nothing, so a filtered view there could not be
   linked and did not survive a reload. And a facet lived in a select until the next repaint, which
   is why a control set from anywhere but the select itself was quietly put back.

   The address is the state. A facet is a <select> inside the page's rail, and its name is its id
   without the `filter-` prefix. Nothing here knows what a facet means: the page's own apply
   function is what redraws the list, and this module only says when to call it.

   Three things read it: the rail's controls (through the change event they already fire), the bar's
   chips (js/filter-bar.js), and the address bar (on load, and on back/forward). */
(function (window, document) {
    'use strict';

    var PANEL = '.hyt-filter-toolbar';
    var BAR = '.hyt-rm-bar';
    var QUERY = 'q';
    var listeners = [];

    function panel() {
        return document.querySelector(PANEL);
    }

    function searchBox() {
        var bar = document.querySelector(BAR);
        return bar ? bar.querySelector('input[type="search"], input[type="text"]') : null;
    }

    /* Every facet on the page, whether or not it can be pressed yet: a facet named in the address
       has to be readable while its list is still loading, which is the whole reason for the queue
       below. The hidden discipline select on the courses page is a value the page reads rather than
       a control, and it is not a facet here because its item is hidden, not because the native
       select is hidden from assistive tech - every select on these pages is, since each one is
       drawn as a menu button and the select only holds the value. */
    function facets() {
        var p = panel();
        if (!p) return [];
        var out = [];
        Array.prototype.forEach.call(p.querySelectorAll('.hyt-filter-item'), function (item) {
            if (item.hasAttribute('hidden')) return;
            /* Which selects are filters is the page's to say, not this module's to guess: the same
               rail holds "Group by" and "Order", which are not filters and must not land in the
               address as one. A select is a facet when it carries data-facet, and the value of that
               attribute is the name it takes in the address. */
            var sel = item.querySelector('select[data-facet]');
            if (!sel || !sel.id) return;
            out.push({ sel: sel, name: String(sel.getAttribute('data-facet')), item: item });
        });
        return out;
    }

    function firstValue(sel) {
        return sel.options.length ? sel.options[0].value : '';
    }

    function isDefault(sel) {
        return /** @type {HTMLSelectElement} */ (sel).value === firstValue(sel);
    }

    function read() {
        var state = {};
        var box = /** @type {HTMLInputElement} */ (searchBox());
        if (box && String(box.value || '').trim()) state[QUERY] = String(box.value).trim();
        facets().forEach(function (f) {
            if (!isDefault(f.sel)) state[f.name] = /** @type {HTMLSelectElement} */ (f.sel).value;
        });
        return state;
    }

    /* The page redraws from the same event a reader's own press sends. Courses names its apply
       function in an onchange attribute and the jobs and internships rails are wired by a shared
       module that listens for the event, so firing the event is the one path that reaches both:
       calling the named function alone left jobs and internships showing a chip over a list that
       had not moved. */
    function redraw(sel) {
        if (!sel) return false;
        sel.dispatchEvent(new window.Event('change', { bubbles: true }));
        return true;
    }

    function write() {
        try {
            var url = new window.URL(window.location.href);
            var state = read();
            [QUERY].concat(facets().map(function (f) { return f.name; })).forEach(function (key) {
                if (state[key]) url.searchParams.set(key, state[key]);
                else url.searchParams.delete(key);
            });
            /* The page number is not part of the state: these lists are one continuous list. */
            url.searchParams.delete('page');
            if (url.href !== window.location.href) window.history.replaceState(null, '', url.toString());
        } catch (e) { /* an address that cannot be written is not a reason to break the list */ }
        notify();
    }

    function notify() {
        var state = read();
        listeners.forEach(function (fn) {
            try { fn(state); } catch (e) { /* one listener's mistake is not the page's */ }
        });
    }

    /* A facet named before its list lands. Courses keeps this queue itself; the other three did not,
       which is why a link there would land on an unfiltered page. */
    var waiting = {};
    var settling = false;

    function settle() {
        if (settling) return;
        settling = true;
        var tries = 0;
        (function step() {
            var left = 0;
            facets().forEach(function (f) {
                var want = waiting[f.name];
                if (!want) return;
                var has = Array.prototype.some.call(f.sel.options, function (o) { return o.value === want; });
                if (has) {
                    f.sel.value = want;
                    delete waiting[f.name];
                } else {
                    left += 1;
                }
            });
            if (!left || ++tries > 60) {
                settling = false;
                var first = facets()[0];
                if (first) redraw(first.sel);
                notify();
                return;
            }
            window.setTimeout(step, 200);
        })();
    }

    function setFacet(name, value) {
        var f = facets().filter(function (x) { return x.name === name; })[0];
        if (!f) return false;
        if (value === null || value === undefined || value === '') {
            f.sel.value = firstValue(f.sel);
        } else {
            var has = Array.prototype.some.call(f.sel.options, function (o) { return o.value === value; });
            if (!has) { waiting[name] = value; settle(); return true; }
            f.sel.value = value;
        }
        redraw(f.sel);
        write();
        return true;
    }

    /* The address is read once, when the page is ready for it: the facets it names are queued and
       applied as their lists land, then the page redraws once. */
    function fromUrl() {
        var params;
        try { params = new window.URLSearchParams(window.location.search); } catch (e) { return; }
        var box = searchBox();
        var q = params.get(QUERY);
        if (q && box) /** @type {HTMLInputElement} */ (box).value = q;
        var any = false;
        facets().forEach(function (f) {
            var value = params.get(f.name);
            if (!value || value === firstValue(f.sel)) return;
            var has = Array.prototype.some.call(f.sel.options, function (o) { return o.value === value; });
            if (has) { f.sel.value = value; any = true; }
            else { waiting[f.name] = value; any = true; }
        });
        if (Object.keys(waiting).length) settle();
        else if (any) { var first = facets()[0]; if (first) redraw(first.sel); }
        notify();
    }

    /* One quiet line while the rail cannot be used yet: the counted lists arrive a few seconds after
       the markup does, and until they do every facet is disabled - a control that looks ready and is
       not. The line says what is happening and goes when the last facet can be pressed. */
    var note = null;

    function noteFor() {
        var p = panel();
        if (!p) return null;
        if (!note || !note.isConnected) {
            note = document.createElement('p');
            note.className = 'hyt-facet-wait';
            note.setAttribute('role', 'status');
            note.textContent = 'Loading the filter lists.';
            var head = p.querySelector('.hyt-filter-head');
            if (head && head.parentNode) head.parentNode.insertBefore(note, head.nextSibling);
            else p.insertBefore(note, p.firstChild);
        }
        return note;
    }

    /* A page can set a facet itself - courses re-applies what the address asked for once its lists
       land, and its discipline chips write the hidden select - without firing a change event. The
       state is compared after the panel settles and the readers are told when it moved, so the bar
       follows a filter the page set as well as one the reader set. */
    var lastState = null;

    function stateSignature() {
        var state = read();
        return Object.keys(state).sort().map(function (k) { return k + '=' + state[k]; }).join('|');
    }

    function checkState() {
        var sig = stateSignature();
        if (sig === lastState) return;
        lastState = sig;
        notify();
    }

    function paintWait() {
        var list = facets();
        if (!list.length) return;
        var pending = list.some(function (f) { return f.sel.disabled; });
        if (pending) noteFor().removeAttribute('hidden');
        else if (note) note.setAttribute('hidden', '');
    }

    function init() {
        var p = panel();
        if (!p) return;

        document.addEventListener('change', function (ev) {
            var t = /** @type {Element} */ (ev.target);
            if (t && t.tagName === 'SELECT' && p.contains(t)) { write(); paintWait(); }
        }, true);

        /* Reset in the rail writes the selects without firing a change, so the address is written on
           the press that did it rather than on a timer. */
        document.addEventListener('click', function () { window.setTimeout(function () { write(); paintWait(); }, 0); }, true);

        window.addEventListener('popstate', fromUrl);

        if (window.MutationObserver) {
            new window.MutationObserver(function () {
                paintWait();
                window.setTimeout(checkState, 60);
            }).observe(p, {
                subtree: true, childList: true, attributes: true, attributeFilter: ['disabled']
            });
        }

        paintWait();
        fromUrl();
    }

    window.HYT_FILTER_STATE = {
        read: read,
        write: write,
        setFacet: setFacet,
        facets: function () {
            return facets().map(function (f) { return { name: f.name, label: f.item, select: f.sel }; });
        },
        onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); },
        isDefault: isDefault
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})(window, document);
