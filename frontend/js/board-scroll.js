/* Coming back to the board should put the reader where they left it.
 *
 * The board is a page, not a panel: opening a card is a full navigation to details.html and the
 * breadcrumb or the dock's own item is a full navigation back. The new document starts at the top,
 * so a reader who scrolled to the twentieth card, opened it and came back was thrown to the top of
 * the list and had to find their place again - measured at 375 on the internships board: scrollY
 * 1600 before, 0 after, by the breadcrumb and by the dock item.
 *
 * The position is kept in sessionStorage, not localStorage: it belongs to this tab's reading, not
 * to the machine, and a new tab opens at the top. It is restored only when the reader arrived from
 * a details page, so a fresh visit to the board from the nav is unaffected.
 *
 * Restoring happens after the board has drawn. The cards are rendered from the catalogue after
 * load, so a scroll issued on DOMContentLoaded lands on a page that is still one screen tall and
 * the browser clamps it to 0 - the usual way this fix looks like it works and does not. So the
 * restore waits for the first card, then repeats once the layout has settled.
 */
(function (window, document) {
    'use strict';

    var KEY = 'hyt_board_scroll_v1';
    var here = window.location.pathname + window.location.search;

    function save() {
        try {
            window.sessionStorage.setItem(KEY, JSON.stringify({
                url: here,
                y: Math.round(window.scrollY || window.pageYOffset || 0)
            }));
        } catch (e) { /* storage blocked: the board starts at the top, as it did before */ }
    }

    function saved() {
        try {
            var raw = JSON.parse(window.sessionStorage.getItem(KEY) || 'null');
            return raw && raw.url === here && typeof raw.y === 'number' ? raw : null;
        } catch (e) { return null; }
    }

    /* Restoring happens on the first tick where the document is tall enough to hold the position.
     *
     * The board draws in stages - the grid, then pagination and the rail counts - and a scroll
     * issued before it has its full height is clamped by the browser: measured here, 1600 asked
     * for and 109 reached, on a page that was still a screen and a half tall. So the height is what
     * this waits on, not a fixed number of retries: scrollHeight must be at least the target plus
     * one viewport, which is the smallest document that can actually sit at that offset. Until then
     * the reader sees the top of the board for a few hundred milliseconds, which is what they saw
     * before this file existed. */
    function restore(target) {
        var deadline = Date.now() + 6000;
        var timer = window.setInterval(function () {
            var viewport = window.innerHeight || document.documentElement.clientHeight || 0;
            var height = Math.max(
                document.body ? document.body.scrollHeight : 0,
                document.documentElement ? document.documentElement.scrollHeight : 0
            );
            if (height >= target + viewport) {
                window.scrollTo(0, target);
                var landed = Math.abs((window.scrollY || window.pageYOffset || 0) - target) <= 40;
                if (landed) { window.clearInterval(timer); return; }
            }
            if (Date.now() > deadline) window.clearInterval(timer);
        }, 100);
    }

    window.addEventListener('pagehide', save);
    window.addEventListener('beforeunload', save);

    var fromDetails = /\/details\.html(\?|$)/.test(document.referrer || '');
    var keep = saved();
    if (fromDetails && keep && keep.y > 0) restore(keep.y);
})(window, document);
