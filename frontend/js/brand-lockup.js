/* The lockup's name on a touch screen.
 *
 * On a pointer that can hover, the name is already there (above 768px) or opens on hover (below
 * it), so a mouse click on the logo is a plain link and goes home. A touch screen has no hover:
 * the first tap used to navigate before the name could be read. So the first tap opens the
 * wordmark and cancels the navigation, and the second tap goes home. The reveal closes itself
 * after a couple of seconds, and a tap anywhere else closes it too, so a logo that has been
 * touched is never a logo that stays covered.
 *
 * This was written once in js/story-animation.js, on the landing page only, and that file stopped
 * being loaded by any page: the handler was dead and the name could not be opened by touch
 * anywhere. It lives here instead, as one delegated listener, because the bar is mounted after
 * this file runs (shared-shell.js) and because every page that carries the header needs the same
 * behaviour rather than a copy per page.
 */
(function () {
    'use strict';

    var lastPointer = '';

    document.addEventListener('pointerdown', function (e) {
        lastPointer = (e && e.pointerType) || '';
    }, { passive: true, capture: true });

    function isTouch() {
        if (lastPointer === 'touch' || lastPointer === 'pen') return true;
        if (lastPointer) return false;
        return !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
    }

    function close(brand) {
        brand.classList.remove('is-expanded');
        clearTimeout(brand._expandTimer);
    }

    document.addEventListener('click', function (e) {
        var brand = e.target && e.target.closest ? e.target.closest('.brand-wrapper') : null;
        if (!brand) return;
        if (!isTouch()) return;                                  // mouse: the logo is a plain link
        if (brand.classList.contains('is-expanded')) return;      // second tap: go home
        e.preventDefault();                                       // first tap: open, do not navigate
        e.stopPropagation();
        brand.classList.add('is-expanded');
        clearTimeout(brand._expandTimer);
        brand._expandTimer = setTimeout(function () { close(brand); }, 2600);
    }, true);

    document.addEventListener('click', function (e) {
        document.querySelectorAll('.brand-wrapper.is-expanded').forEach(function (brand) {
            if (!brand.contains(e.target)) close(brand);
        });
    });
})();
