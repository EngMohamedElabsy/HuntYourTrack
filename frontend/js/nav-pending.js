/* A move between the six destinations is a full page load: 1.0 to 1.3 seconds to the next page's
   first paint on the built app, and for the first half second the browser holds a snapshot of the
   page you were on. With nothing pressed, that half second reads as a click that did nothing.
   This marks the pressed destination and draws one line along the bar until the next page paints.
   It changes no layout, adds no dependency, and ignores any link that is not in a top bar. */
(function () {
    'use strict';

    var BARS = '#hyt-shared-topbar, .landing-nav';
    var line = null;
    var timer = null;

    function clear() {
        if (line && line.parentNode) line.parentNode.removeChild(line);
        line = null;
        if (timer) { clearTimeout(timer); timer = null; }
        var pending = document.querySelectorAll('.is-pending');
        for (var i = 0; i < pending.length; i++) pending[i].classList.remove('is-pending');
        var busy = document.querySelector('#hyt-shared-topbar[aria-busy]');
        if (busy) busy.removeAttribute('aria-busy');
    }

    function start(bar, link) {
        clear();
        var rect = bar.getBoundingClientRect();
        line = document.createElement('div');
        line.className = 'hyt-nav-pending-line';
        line.setAttribute('aria-hidden', 'true');
        line.style.top = Math.round(rect.bottom) + 'px';
        document.body.appendChild(line);
        link.classList.add('is-pending');
        var shell = document.querySelector('#hyt-shared-topbar') || bar;
        shell.setAttribute('aria-busy', 'true');
        /* A click that never becomes a navigation - a cancelled load, a download, a link the page
           intercepts - must not leave the bar spinning for ever. */
        timer = setTimeout(clear, 10000);
    }

    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!link) return;
        var bar = link.closest(BARS);
        if (!bar) return;
        var href = link.getAttribute('href') || '';
        if (!href || href.charAt(0) === '#' || /^(mailto:|tel:|javascript:)/i.test(href)) return;
        if (link.target && link.target !== '_self') return;
        start(bar, link);
    }, true);

    /* Back button into a page restored from the cache: the bar must not still look busy. */
    window.addEventListener('pageshow', function (e) { if (e.persisted) clear(); });
})();
