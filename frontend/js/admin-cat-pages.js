/* One section bar, one page at a time, for the admin's Catalog & Providers section.
 *
 * The section grew a table block of its own (js/admin-catalogue-views.js) beside the panels the
 * console already had, so the page held a second tab strip, a second heading and every panel at
 * once - 3,700px of console with no answer to "which part am I in". This puts the tables and the
 * panels behind ONE bar: the section's own, at the top of the section, with the table's tabs
 * inside it and every other block as a page of its own. Selecting a page hides the others.
 *
 * Nothing here draws a table or a number: it moves the blocks that already exist and switches
 * which one is on screen, so a table that works keeps working.
 */
(function () {
  'use strict';

  var SEC = '[data-ws-section="catalog"]';
  var EXTRA = [
    { key: 'health', label: 'Health', sel: '#admin-catalog-subpanel-system-health, #admin-catalog-subpanel-health, #admin-services-block' },
    { key: 'manual', label: 'Added by hand', sel: '#admin-manual-panel' },
    { key: 'connectors', label: 'Connectors', sel: '#admin-connectors-panel, #admin-catalog-subpanel-connectors' }
  ];

  function el(tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; }

  function build() {
    var sec = document.querySelector(SEC);
    var bar = document.getElementById('admin-cat-bar');
    var views = document.getElementById('hyt-cat-views');
    if (!sec || !bar || !views || bar.dataset.pagesWired === '1') return;

    /* the table block's own heading and tab strip: the heading said what the section bar now
       says, and its strip becomes the bar's pages */
    var head = views.querySelector('.hyt-cat-views-head');
    if (head) head.remove();
    var strip = views.querySelector('.hyt-cat-views-bar');
    if (strip) {
      strip.classList.add('hyt-cat-pages');
      var title = bar.querySelector('.hyt-cat-bar-title');
      if (title && title.nextSibling) bar.insertBefore(strip, title.nextSibling);
      else bar.appendChild(strip);
    }

    /* the extra pages: the health panels, the hand-added rows, the connector registry */
    var extraBar = el('div', 'hyt-cat-pages hyt-cat-pages--extra');
    extraBar.setAttribute('role', 'tablist');
    EXTRA.forEach(function (p) {
      var b = el('button', 'hyt-cat-view-tab');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-cat-page', p.key);
      b.textContent = p.label;
      extraBar.appendChild(b);
    });
    if (strip && strip.nextSibling) bar.insertBefore(extraBar, strip.nextSibling);
    else bar.appendChild(extraBar);

    /* The page reads top to bottom as one thing: the group's bar, this page's toolbar, the
       coloured figures card, then the table. The table block inserted itself above these when it
       built, so the two are lifted back above it here. */
    var figs = document.getElementById('admin-cat-figures');
    var groupBar = sec.querySelector('.hyt-group-bar');
    var top = groupBar ? groupBar.nextSibling : sec.firstChild;
    if (bar && bar.previousSibling !== groupBar) sec.insertBefore(bar, top);
    if (figs && figs.previousSibling !== bar) sec.insertBefore(figs, bar.nextSibling);

    var panel = document.getElementById('hyt-cat-view-panel');
    function blocksOf(key) {
      if (key === 'health' || key === 'manual' || key === 'connectors') {
        var def = EXTRA.filter(function (p) { return p.key === key; })[0];
        return def ? Array.prototype.slice.call(sec.querySelectorAll(def.sel)) : [];
      }
      return panel ? [panel] : [];
    }

    /* The two strips are one control, so exactly one button across both carries the selected
       state. It is applied from here, and applied again once the table module has finished its own
       pass: that module marks its tab on its way out of a read, which is how pressing Health or
       Connectors used to leave a second tab marked as selected. */
    function markTabs(key) {
      var extraKey = EXTRA.some(function (p) { return p.key === key; });
      /* the strip is read from the bar, not from the block it came out of: build() moves it here,
         so a query on the old parent found nothing and the table's own tab kept its selected
         state while an extra page was on screen */
      bar.querySelectorAll('[data-view]').forEach(function (b) {
        var on = !extraKey && b.getAttribute('data-view') === key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      extraBar.querySelectorAll('[data-cat-page]').forEach(function (b) {
        var on = b.getAttribute('data-cat-page') === key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
    }

    function show(key) {
      var extraKey = EXTRA.some(function (p) { return p.key === key; });
      /* the table block's own tabs, so the two strips stay one control */
      markTabs(key);
      EXTRA.forEach(function (p) {
        Array.prototype.forEach.call(sec.querySelectorAll(p.sel), function (node) {
          node.hidden = p.key !== key;
        });
      });
      /* People is a page of this bar too, and the one page whose block is not the table module's
         panel: the accounts table has its own markup on the page. */
      var peoplePanel = document.getElementById('admin-catalog-subpanel-people');
      if (peoplePanel) peoplePanel.hidden = key !== 'people';
      if (panel) panel.hidden = extraKey || key === 'people';
      var sub = document.getElementById('hyt-cat-switch-now');
      if (sub) {
        var label = key;
        var btn = views.querySelector('[data-view="' + key + '"]') || extraBar.querySelector('[data-cat-page="' + key + '"]');
        if (btn) label = (btn.textContent || '').trim().split('\n')[0].replace(/\s+\d.*$/, '');
        sub.textContent = label;
      }
      bar.dataset.page = key;
      /* the table module marks its own tab when its read settles; whatever it does after this
         point, the page that is on screen is the one marked */
      [60, 300, 900].forEach(function (ms) {
        setTimeout(function () { if (bar.dataset.page === key) markTabs(key); }, ms);
      });
    }

    /* the table module says which view it is showing; the underline is marked here, because this
       is the module that owns the bar */
    document.addEventListener('hyt:cat-view', function (e) {
      var key = e && e.detail && e.detail.key;
      if (key && bar.dataset.pagesWired === '1') show(key);
    });

    bar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-cat-page]') : null;
      if (b) { show(b.getAttribute('data-cat-page')); }
    });
    /* the table block's tabs are wired to its own renderer; this only moves the highlight and
       hides the extra pages when one of them is chosen */
    if (strip) {
      strip.addEventListener('click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-view]') : null;
        if (b) { setTimeout(function () { show(b.getAttribute('data-view')); }, 0); }
      }, true);
    }

    /* Inside a page the table comes first. The table block draws its own numbers row, two
       paragraphs and two breakdown panels above the table, so the rows a reader came for sat
       below three screens of preamble. The table is lifted to the top of the page and the rest
       follows it. */
    function promoteTable() {
      if (!panel) return;
      var kids = Array.prototype.slice.call(panel.children);
      if (!kids.length) return;
      var tableAt = -1;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].tagName === 'TABLE' || kids[i].querySelector && kids[i].querySelector('table')) { tableAt = i; break; }
      }
      if (tableAt <= 0) return;
      var table = kids[tableAt];
      if (panel.firstElementChild !== table) panel.insertBefore(table, panel.firstElementChild);
    }
    if (panel && !panel.dataset.promoted) {
      panel.dataset.promoted = '1';
      new MutationObserver(function () { promoteTable(); }).observe(panel, { childList: true });
      promoteTable();
    }

    /* Open on the page the address asks for. It used to open on whichever tab was already marked,
       and with nothing marked it opened on the first tab it found - which is a different page from
       the one the table module had just put on screen, so the first paint could show one page under
       another page's underline. The address is the one answer both modules can read. */
    var params = new URLSearchParams(window.location.search);
    var want = params.get('view') || params.get('table') || 'people';
    if (want === 'items') want = 'courses';
    show(want);
    bar.dataset.pagesWired = '1';
  }

  /* js/admin-catalogue-views.js builds its block on load; this runs after it and once more when
     that block appears, so the order the two scripts load in does not matter */
  function when() {
    build();
    if (!document.getElementById('hyt-cat-bar') || document.querySelector('#admin-cat-bar').dataset.pagesWired === '1') return;
    setTimeout(when, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(when, 600); });
  else setTimeout(when, 600);
  document.addEventListener('hyt:section-shown', function () { setTimeout(build, 60); });
})();
