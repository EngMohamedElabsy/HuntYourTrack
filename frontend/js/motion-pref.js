/**
 * One answer to "should this animate?" for the scripts that draw on a canvas.
 *
 * The in-app switch (Settings > Motion) is a body class plus a stored preference, and the OS
 * preference is the other half of the answer. Before this file each effect read the OS query
 * directly, so someone who turned motion off in the app still got the canvases running. They ask
 * here now: HYT_MOTION.reduced() is true when either the app or the device asks for less motion.
 */
(function (window, document) {
    'use strict';
    var KEY = 'hyt_ui_prefs_v1';
    var listeners = [];

    function storedOff() {
        try {
            var raw = localStorage.getItem(KEY);
            if (!raw) return false;
            return Boolean(JSON.parse(raw).reducedMotion);
        } catch (e) {
            return false;
        }
    }

    function osOff() {
        return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function reduced() {
        if (document.body && document.body.classList.contains('hyt-reduced-motion')) return true;
        return storedOff() || osOff();
    }

    function fire() {
        for (var i = 0; i < listeners.length; i++) {
            try { listeners[i](reduced()); } catch (e) {}
        }
    }

    window.HYT_MOTION = {
        reduced: reduced,
        onChange: function (cb) { if (typeof cb === 'function') listeners.push(cb); }
    };

    if (window.matchMedia) {
        var q = window.matchMedia('(prefers-reduced-motion: reduce)');
        if (q.addEventListener) q.addEventListener('change', fire);
        else if (q.addListener) q.addListener(fire);
    }

    function watch() {
        if (!window.MutationObserver || !document.body) return;
        /* the app writes the class on <body>, so the switch takes effect without a reload */
        new MutationObserver(fire).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
    else watch();
})(window, document);
