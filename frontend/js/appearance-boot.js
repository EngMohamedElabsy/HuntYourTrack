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
    /* Northwave is the product's default palette and it is a dark one (his call, 12 Dec 02:04:
       "لا اعمل 3 افضل"). The default has to live here, in the fallback, or a browser with no
       stored preference paints the old blue and then corrects itself - and on the pages that
       never load the shell it would not correct itself at all. */
    var DEFAULTS = { theme: 'dark', palette: 'northwave', accentColor: 'blue' };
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
        // no store yet: keep the old public-page behavior, which followed the mirror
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

    /* System mode has to keep following the operating system after the page has painted.
       Until now this file resolved "system" once, at load, and nothing listened: on the four pages
       that load shared-shell.js a flip of the OS theme repainted the page, and on every other page
       - courses, jobs, internships, providers, roadmap, auth and the rest - it did nothing until a
       reload. A System choice that only works on four pages is not a System choice.
       The listener re-reads the stored preference before it acts, so a page left open while the
       choice changes somewhere else (another tab, the settings panel) stops following as soon as
       the store stops saying "system", and a palette or a custom surface is never overwritten by
       it. Only data-theme and its mirror are touched, which is exactly what the load path writes. */
    function storedTheme() {
        try { return (JSON.parse(localStorage.getItem('hyt_ui_prefs_v1') || '{}') || {}).theme || ''; }
        catch (e) { return ''; }
    }
    if (window.matchMedia) {
        try {
            var darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
            var onSchemeChange = function (e) {
                var want = storedTheme();
                if (want === 'custom') return;                       // a chosen surface, not the system's
                if (want && want !== 'system') return;               // a plain Light or Dark choice
                var next = (e && typeof e.matches === 'boolean' ? e.matches : darkQuery.matches) ? 'dark' : 'light';
                root.setAttribute('data-theme', next);
                try { localStorage.setItem('hyt_theme', next); } catch (err) {}
            };
            if (darkQuery.addEventListener) darkQuery.addEventListener('change', onSchemeChange);
            else if (darkQuery.addListener) darkQuery.addListener(onSchemeChange);
        } catch (e) {}
    }
    // The palette is the same store the panel writes, read at the same moment as the theme, so a
    // page opens in the chosen palette instead of painting the default and correcting itself.
    /* prefs.palette alone made the default half-way: the three shell pages read APPEARANCE_DEFAULTS
       in shared-shell.js and opened in NORTHWAVE, while home, courses, internships, roadmap and
       auth - which load this file and not the shell - opened in the old blue. Measured on a fresh
       profile at 09:49: student/admin/employer dark #080F1B, the other five light #F8FAFC. */
    /* A STORED PALETTE OUTLIVES THE DEFAULT IT WAS STORED AGAINST. Northwave's ground changed from
       #080F1B to a neutral near-black and its brand from azure to crimson on 12 Dec; a browser that
       had already opened the site held palette "northwave" and would have loaded the new build and
       still painted the old navy, because nothing told it the palette it stored is not the palette
       that now ships. So the store carries a version, and a store written before this one drops its
       palette and takes the default. This is the second exception to "this file never writes the
       store" (hyt_theme is the first) and it is deliberate: a palette change a returning browser
       does not get is a palette change nobody sees. */
    var PALETTE_VERSION = 2;
    if (prefs.paletteVersion !== PALETTE_VERSION) {
        prefs.palette = DEFAULTS.palette;
        prefs.paletteVersion = PALETTE_VERSION;
        try { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify(prefs)); } catch (e) {}
    }
    var palette = prefs.palette || DEFAULTS.palette;
    if (palette && palette !== 'none') root.setAttribute('data-palette', palette);
    else root.removeAttribute('data-palette');
    var accent = prefs.accentColor || DEFAULTS.accentColor;
    root.setAttribute('data-accent', accent);
    if (accent === 'custom' && hex(prefs.accentCustom)) {
        // --brand drives the buttons, the panels and the brand ramp; --color-primary drives links.
        // Setting only the second is what left a custom accent half applied: purple links next to
        // a blue button on the same card. The ramp itself is derived in system.css.
        root.style.setProperty('--brand', prefs.accentCustom);
        root.style.setProperty('--color-primary', prefs.accentCustom);
    }
    /* Density, before the first stylesheet applies. The panel's Density row is the only control
       and html[data-density] is the only signal; the three role pages used to apply it after the
       shell had loaded, so the page painted at one density and jumped to the other, and the
       catalogue pages never received it at all. Read here, in <head>, so a saved choice is the
       one the first paint uses.
       The retired "Compact Table & Card Density" checkbox wrote compactDensity into this same
       key and workspace-dock.js painted a second body class from it, which is how one page could
       carry data-density="comfortable" and the compact class at once. A stored checkbox choice
       is adopted as the Compact row once and the old key is removed, so the two can never
       disagree again and a choice someone already made is not thrown away. */
    var DENSITY = { compact: 1, comfortable: 1, spacious: 1 };
    var density = prefs.density;
    if (!DENSITY[density]) density = 'comfortable';
    if (Object.prototype.hasOwnProperty.call(prefs, 'compactDensity')) {
        if (prefs.density === undefined && prefs.compactDensity === true) density = 'compact';
        prefs.density = density;
        delete prefs.compactDensity;
        try { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify(prefs)); } catch (e) {}
    }
    root.setAttribute('data-density', density);
    /* Every appearance row that is a plain attribute on the root, applied here rather than only
       in shared-shell. shared-shell runs on the workspace pages, so a reader on the home page or
       any public page had corners, card edge, shadow, content width and line height set to
       whatever they chose and saw none of it: the attribute they key off was never written.
       Measured on the live build at 1440, courses.html carried data-theme, data-accent and
       data-density and nothing else, and the same preferences changed nothing; student.html
       carried the full set and its card border went from 0px to 2px. This runs before first
       paint on every page, so the choice is there when the first card is drawn. */
    /* Text size. The Interface panel writes one key, textSize, and this is the half of it that
       runs before the first stylesheet: without it a public page - courses, explore, providers,
       auth, the home page, none of which load the shell - would paint at 100% and stay there,
       which is the same fault the comment above describes for corners and card edge. The old
       two-step typeScale is read as its nearest step, so a stored "Large" is a Large step rather
       than a preference silently dropped on the next load. */
    var TEXT_STEPS = { sm: 1, md: 1, lg: 1, xl: 1, xxl: 1 };
    var textSize = prefs.textSize;
    if (!TEXT_STEPS[textSize]) {
        textSize = prefs.typeScale === 'large' ? 'lg' : 'md';
        if (prefs.typeScale !== undefined) {
            prefs.textSize = textSize;
            delete prefs.typeScale;
            try { localStorage.setItem('hyt_ui_prefs_v1', JSON.stringify(prefs)); } catch (e) {}
        }
    }
    var ROOT_ATTRS = {
        'data-typeface': prefs.typeface,
        'data-text-size': textSize,
        'data-focus-ring': prefs.focusRing,
        'data-selection': prefs.selection,
        'data-transparency': prefs.transparency,
        'data-toast': prefs.toast,
        'data-avatar': prefs.avatarShape,
        'data-shadow': prefs.shadowDepth,
        'data-width': prefs.contentWidth,
        'data-glass-tint': prefs.glassTint,
        'data-radius': prefs.radius,
        'data-card-edge': prefs.cardEdge,
        'data-line-height': prefs.lineHeight,
        'data-heading-scale': prefs.headingScale,
        'data-heading-ink': prefs.headingInk,
        'data-topbar': prefs.topbar
    };
    Object.keys(ROOT_ATTRS).forEach(function (name) {
        var value = ROOT_ATTRS[name];
        if (value) root.setAttribute(name, value);
        else root.removeAttribute(name);
    });
    // i18n.js runs after this script on these pages, reads hyt_theme and calls applyTheme, so the
    // mirror has to carry the resolved theme or it overwrites the attribute set above. Writing it is
    // what shared-shell's applyAppearance already does on every apply; the store itself is never written.
    try { localStorage.setItem('hyt_theme', resolved); } catch (e) {}

    /* Whether this browser holds a session, as one class on <html>, before the first paint.
       The bar draws a Saved bookmark on every content page, and that shortcut only works for a
       signed-in reader: without a session it lands on the sign-in form, so the icon was a control
       that could not do its job. It is marked data-signed-in-only in the markup and hidden by one
       rule in system.css until this class says otherwise. Set here, in <head>, rather than after
       the bar is drawn, so a signed-in reader does not watch it appear. */
    try {
        if (window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token')) {
            root.classList.add('hyt-has-session');
        }
    } catch (e) {}
})();
