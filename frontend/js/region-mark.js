/* The mark beside a region in a filter menu.

   A country gets its flag. Which flag is decided once, at startup, by asking this browser whether
   it actually paints flag emoji - see detectFlagEmoji() below. Where it does, the flag is the
   emoji (the owner runs a Mac, where those are real flags and cost nothing to ship). Where it does
   not - Chrome on Windows paints a regional-indicator pair as the two letters, so the menu would
   read "EG" - the same row draws its cell of frontend/assets/flags/flags-4x3.png, one sheet of
   every country the facets name, fetched the first time a menu opens and never on first paint.

   Every country in frontend/data/region-flags.json has a cell in that sheet (scripts/build-
   flags-sprite.mjs builds it from lipis/flag-icons, MIT), so the fallback is not a partial set: a
   row either has a flag on both paths or the data says which country is missing one.

   A continent-or-bucket row gets a glyph, because a bucket is not a country and a flag there would
   be a lie; "Other / not recorded" gets a neutral dash.

   ?hyt-flags=emoji or ?hyt-flags=svg forces one path, so both can be seen on one machine. */
(function (window, document) {
    'use strict';
    var MAP = null;
    var LOADING = null;
    var BASE = /\/pages\//.test(location.pathname) ? '../' : '';

    /* One question: does this browser paint a flag emoji as a flag?

       Not the user agent - it lies, and it cannot say whether the font that would draw the flag is
       installed. So measure the paint: draw a known flag pair and a known non-flag pair on a canvas
       at the same size and compare. A browser that has flag emoji draws a coloured flag, so the
       flag render carries chroma and its pixels differ from the two letters. A browser that does
       not draws two monochrome regional-indicator letters: no chroma, and a bitmap that is either
       the plain letters or an equally grey box.

       Both halves are required. Chroma alone would pass a colour font that draws the indicators as
       two grey-blue letters; difference alone would pass a font that draws the pair as one
       monochrome box. Together they answer the question the menu actually asks: will this row show
       a flag? */
    function detectFlagEmoji() {
        try {
            var canvas = document.createElement('canvas');
            canvas.width = 36;
            canvas.height = 36;
            var ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return false;
            ctx.textBaseline = 'top';
            ctx.font = '26px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
            ctx.fillStyle = '#000';
            // Egypt, the owner's own country, against the same two letters as plain text.
            ctx.fillText('\uD83C\uDDEA\uD83C\uDDEC', 0, 0);
            var flag = ctx.getImageData(0, 0, 36, 36).data;
            ctx.clearRect(0, 0, 36, 36);
            ctx.fillText('EG', 0, 0);
            var plain = ctx.getImageData(0, 0, 36, 36).data;

            var ink = 0, chroma = 0, same = true;
            for (var i = 0; i < flag.length; i += 4) {
                if (flag[i + 3] > 8) {
                    ink++;
                    var hi = Math.max(flag[i], flag[i + 1], flag[i + 2]);
                    var lo = Math.min(flag[i], flag[i + 1], flag[i + 2]);
                    if (hi - lo > 24) chroma++;
                }
                if (same && (flag[i] !== plain[i] || flag[i + 1] !== plain[i + 1] ||
                             flag[i + 2] !== plain[i + 2] || flag[i + 3] !== plain[i + 3])) same = false;
            }
            // Nothing was painted at all is a font miss, not a flag.
            if (ink < 12) return false;
            return !same && chroma >= Math.max(6, Math.round(ink * 0.05));
        } catch (e) {
            // A canvas that cannot be read cannot be trusted to show a flag.
            return false;
        }
    }

    var FORCED = null;
    try {
        var m = /[?&]hyt-flags=(emoji|svg)/.exec(location.search);
        if (m) FORCED = m[1];
    } catch (e) { /* no location, no override */ }
    var SUPPORTED = FORCED ? FORCED === 'emoji' : detectFlagEmoji();

    function load() {
        if (MAP) return Promise.resolve(MAP);
        if (LOADING) return LOADING;
        LOADING = (window.HYT_FETCH_RESP || fetch)(BASE + 'data/region-flags.json')
            .then(function (r) { return r.ok ? r.json() : {}; })
            .then(function (d) {
                MAP = d || {};
                publishGrid(MAP);
                /* The menus that were attached before the map landed have no mark on their
                   triggers. They repaint from this one event rather than each polling. */
                try { document.dispatchEvent(new CustomEvent('hyt:flags-ready')); } catch (e) {}
                return MAP;
            })
            .catch(function () { MAP = {}; return MAP; });
        return LOADING;
    }

    /* A country code to its flag: the two regional indicator symbols that spell it. The glyph is
       drawn by the system's emoji font, which is the whole point - there is no image to fetch.

       fromCodePoint, not fromCharCode: the indicators start at U+1F1E6, and fromCharCode truncates
       anything above U+FFFF to its low 16 bits. The first version of this used fromCharCode and
       every flag came out as two invisible private-use-ish glyphs, so the row looked empty. */
    function flagEmoji(code) {
        code = String(code || '').toLowerCase();
        if (!/^[a-z]{2}$/.test(code)) return '';
        return String.fromCodePoint(0x1F1E6 + code.charCodeAt(0) - 97,
            0x1F1E6 + code.charCodeAt(1) - 97);
    }

    function glyph(kind) {
        // a small globe for a continent or bucket, a dash for "not recorded"
        if (kind === 'other') return '<svg viewBox="0 0 16 12" aria-hidden="true"><rect x="2" y="5.4" width="12" height="1.2" rx="0.6" fill="currentColor" opacity="0.5"/></svg>';
        return '<svg viewBox="0 0 16 12" aria-hidden="true"><circle cx="8" cy="6" r="4.6" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.55"/><ellipse cx="8" cy="6" rx="2" ry="4.6" fill="none" stroke="currentColor" stroke-width="1" opacity="0.45"/><path d="M3.4 6h9.2" stroke="currentColor" stroke-width="1" opacity="0.45"/></svg>';
    }

    /* The sheet's grid, published once on the root so a row carries only its own cell and not the
       grid with it: 148 rows repeating two numbers they all share is the kind of markup that makes
       a menu slow to open. */
    function publishGrid(map) {
        var s = map && map._meta && map._meta.sprite;
        if (!s || !s.cols || !s.rows) return;
        var root = document.documentElement;
        root.style.setProperty('--hyt-flag-cols', String(s.cols));
        root.style.setProperty('--hyt-flag-rows', String(s.rows));
        var d = s.display || [20, 15];
        root.style.setProperty('--hyt-flag-w', d[0] + 'px');
        root.style.setProperty('--hyt-flag-h', d[1] + 'px');
    }

    function mark(value) {
        if (!value) return '';
        /* Before the map lands, a value is not yet known to be a country or a bucket, and guessing
           "bucket" would put a globe beside "Egypt" for the second before the menu opens. Nothing
           is the honest answer, and the trigger repaints on hyt:flags-ready. */
        if (!MAP) return '';
        var entry = MAP[value];
        if (entry && entry.kind === 'country') {
            if (SUPPORTED) {
                var emoji = flagEmoji(entry.code);
                if (emoji) return '<span class="hyt-flag-emoji" aria-hidden="true">' + emoji + '</span>';
            }
            if (entry.flag && typeof entry.x === 'number' && typeof entry.y === 'number') {
                return '<span class="hyt-flag" aria-hidden="true" style="--hyt-flag-x:' + entry.x +
                    ';--hyt-flag-y:' + entry.y + '"></span>';
            }
        }
        return glyph(entry && entry.kind === 'other' ? 'other' : 'bucket');
    }

    /* Synchronous for the first paint: an empty string until the map arrives, which is right - a
       menu that opens before the map lands shows its labels, and the flags fill in behind.

       hytRegionMarkReady is a getter, not a promise made at load: reading it is what starts the
       fetch. Assigning the promise here instead put a 20KB map on the first paint of every page
       for a menu nobody had opened yet. */
    window.hytRegionMark = function (value) { return mark(value); };
    Object.defineProperty(window, 'hytRegionMarkReady', {
        get: function () { return load().then(function () { return true; }); },
        configurable: true
    });
    window.hytFlagEmoji = { supported: SUPPORTED, forced: FORCED, detect: detectFlagEmoji };
    document.addEventListener('hyt:menu-opening', function () { load(); });
})(window, document);
