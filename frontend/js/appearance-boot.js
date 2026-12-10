/* Appearance bootstrap for the public pages.
   courses, explore and providers do not load shared-shell.js: that script builds the dock and
   the settings panel, which these pages have no room for. Nothing else ever writes the
   appearance attributes, so the palette and accent blocks in the shared stylesheets sat unused
   and the theme fell back to whatever hyt_theme last said. This reads the same store key the
   panel writes, puts the three attributes on <html> before the first stylesheet applies, and
   resolves "system" against the OS preference instead of defaulting to light.
   It reads the store and never writes it, with one exception: hyt_theme, the mirror
   shared-shell.js already rewrites on every apply so the two agree whichever loads first. */
(function () {
    var root = document.documentElement;
    var DEFAULTS = { theme: 'light', palette: 'slate', accentColor: 'blue' };
    function hex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
    function luminance(h) {
        var ch = [1, 3, 5].map(function (i) {
            var v = parseInt(h.substr(i, 2), 16) / 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    }
    var prefs = {};
    try { prefs = JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}') || {}; } catch (e) { prefs = {}; }
    var theme = prefs.theme;
    if (!theme) {
        // no store yet: keep the old public-page behaviour, which followed the mirror
        try { theme = localStorage.getItem('hyt_theme') || DEFAULTS.theme; } catch (e) { theme = DEFAULTS.theme; }
    }
    var resolved = theme;
    if (theme === 'system') {
        try { resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
        catch (e) { resolved = 'light'; }
    } else if (theme === 'custom') {
        resolved = hex(prefs.themeCustom) && luminance(prefs.themeCustom) > 0.35 ? 'light' : 'dark';
    }
    if (resolved !== 'dark') resolved = 'light';
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-palette', prefs.palette || DEFAULTS.palette);
    var accent = prefs.accentColor || DEFAULTS.accentColor;
    root.setAttribute('data-accent', accent);
    if (accent === 'custom' && hex(prefs.accentCustom)) root.style.setProperty('--color-primary', prefs.accentCustom);
    // i18n.js runs after this script on these pages, reads hyt_theme and calls applyTheme, so the
    // mirror has to carry the resolved theme or it overwrites the attribute set above. Writing it is
    // what shared-shell's applyAppearance already does on every apply; the store itself is never written.
    try { localStorage.setItem('hyt_theme', resolved); } catch (e) {}
})();
