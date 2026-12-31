/* One bar, and the filters you set are in it.

   A facet lives inside the rail. You open the panel, set a select, close the panel, and the only
   sign that anything is narrowing the list is a shorter list. On the courses page the discipline
   chips sit outside the panel and say what is on; every other facet, on every catalogue page, said
   nothing at all.

   This module reads the filter state js/filter-state.js owns and writes the answer into the page's
   search bar as one chip per facet that is on: the facet's name, the value, and the way off. It owns
   no state of its own. A chip pressed sets the facet through that state, which is the same path a
   select change runs, so the list redraws and the address follows.

   Nothing is drawn when nothing is set: the bar is the search box it was. */
(function (window, document) {
    'use strict';

    var BAR = '.hyt-rm-bar';

    function labelOf(item) {
        var lab = item.querySelector('label');
        return lab ? String(lab.textContent || '').replace(/\s+/g, ' ').trim() : '';
    }

    function draw(box, state, api) {
        box.textContent = '';
        api.facets().forEach(function (f) {
            var value = state[f.name];
            if (!value || api.isDefault(f.select)) return;
            var opt = f.select.options[f.select.selectedIndex];
            /* The facet menus carry a count beside each value - "Business (4,968)" - which is the
               size of that bucket on its own, not the size of the list the chips sit above. Two
               numbers a few pixels apart that disagree is how a reader stops trusting both, so the
               chip names the value and leaves the counting to the line that counts. */
            var text = opt ? String(opt.textContent || '').replace(/\s*\([\d,.\s]+(?:rows?|courses?|results?)?\)\s*$/, '').trim() : value;
            var label = labelOf(f.label);
            if (!label) return;

            var chip = document.createElement('span');
            chip.className = 'hyt-fbar-chip';

            var name = document.createElement('span');
            name.className = 'hyt-fbar-chip-name';
            name.textContent = label;

            var val = document.createElement('b');
            val.className = 'hyt-fbar-chip-value';
            val.textContent = text;

            var off = document.createElement('button');
            off.type = 'button';
            off.className = 'hyt-fbar-chip-x';
            off.setAttribute('aria-label', 'Clear ' + label + ': ' + text);
            off.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
            off.addEventListener('click', function () { api.setFacet(f.name, null); });

            chip.appendChild(name);
            chip.appendChild(val);
            chip.appendChild(off);
            box.appendChild(chip);
        });
    }

    function init() {
        var api = window.HYT_FILTER_STATE;
        var bar = document.querySelector(BAR);
        if (!api || !bar) return;

        var box = document.createElement('div');
        box.className = 'hyt-fbar';
        box.setAttribute('role', 'group');
        box.setAttribute('aria-label', 'Filters in use');
        bar.appendChild(box);

        var last = null;
        function refresh(state) {
            var sig = Object.keys(state).sort().map(function (k) { return k + '=' + state[k]; }).join('|');
            if (sig === last) return;
            last = sig;
            draw(box, state, api);
        }

        refresh(api.read());
        api.onChange(refresh);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})(window, document);
