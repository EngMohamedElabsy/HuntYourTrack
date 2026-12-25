/* HuntYourTrack - the bar the public pages share.
 *
 * Eight pages carry the same 48-line <nav class="landing-nav"> by hand: courses, details,
 * internships, jobs, provider, providers, search and students. Adding one icon meant eight edits and
 * one of them always lagged, which is the same fault as the employer's identity drawn in three
 * places. This is that bar, once.
 *
 * WHAT IT DELIBERATELY DOES NOT DO. It renders the landing bar exactly as the pages have it, ids and
 * data attributes unchanged - hyt-topbar-search-input, hyt-topbar-search-dropdown, nav-search-bar,
 * hyt-theme-btn, data-saved-link, #subpage-auth-actions. Every page's own script keeps driving its
 * own search, because nothing it reads has moved. The workspace builder (HYT_TOPBAR in
 * shared-shell.js) renders a different search with different ids; converging the two is its own
 * change, not this one.
 *
 *   <div id="hyt-sitebar"></div>
 *   <script src="../js/site-bar.js"></script>
 *   <script>HYT_SITE_BAR.mount(document.getElementById('hyt-sitebar'), { prefix: '', active: 'students' });</script>
 *
 * `prefix` is the path back to the pages directory from the page ('' on a page inside pages/).
 * `active` is the page's own file stem, or '' for a page that is none of the six.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.HYT_SITE_BAR = api;
}(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function markup(prefix, placeholder, placeholderNarrow, placeholderNarrowAt) {
    /* The bar's field is narrow for most of the desktop range - 85px until the bar widens at
       1100px - so the page's own wording is the one that has to give way there. It says so with the
       same two attributes the page's own fields use, and js/placeholder-narrow.js does the swap. */
    var narrowAttrs = placeholderNarrow
      ? ` data-ph-narrow="${placeholderNarrow}"` + (placeholderNarrowAt ? ` data-ph-narrow-at="${placeholderNarrowAt}"` : '')
      : '';
    return `
    <nav class="landing-nav" id="main-nav">
        <div class="nav-container">
            <a href="${prefix}../index.html" class="brand-wrapper" aria-label="HuntYourTrack Home">
                <span class="brand-mark">
                    <svg class="brand-h-svg" width="24" height="24" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                        <defs>
                            <linearGradient id="hytNavL" x1="12" y1="8" x2="26" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand)"/><stop offset="55%" stop-color="var(--brand-600)"/><stop offset="100%" stop-color="var(--brand-700)"/></linearGradient>
                            <linearGradient id="hytNavR" x1="36" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand-500)"/><stop offset="100%" stop-color="var(--brand-800)"/></linearGradient>
                            <linearGradient id="hytNavA" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="var(--brand-300)"/><stop offset="100%" stop-color="var(--brand-200)"/></linearGradient>
                        </defs>
                        <g transform="skewX(-9) translate(8, 0)">
                            <path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#hytNavL)"/>
                            <path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#hytNavR)"/>
                            <path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#hytNavR)"/>
                        </g>
                        <path class="hyt-logo-arrow" d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#hytNavA)"/>
                    </svg>
                </span>
                <span class="brand-title"><span class="brand-word-hunt">Hunt</span><span class="brand-word-your">Your</span><span class="brand-word-track">Track</span></span>
            </a>

            <ul class="nav-menu">
                <li><a href="${prefix}../index.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z"/></svg><span class="nav-txt">Home</span></a></li>
                <li><a href="${prefix}courses.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg><span class="nav-txt">Courses</span></a></li>
                <li><a href="${prefix}internships.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 10 12 3 2 10l10 7 10-7z"/><path d="M6 12.5V18.2c0 2.153 2.7 3.8 6 3.8s6-1.647 6-3.8v-5.7"/></svg><span class="nav-txt">Internships</span></a></li>
                <li><a href="${prefix}jobs.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg><span class="nav-txt">Jobs</span></a></li>
                <li><a href="${prefix}roadmap.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg><span class="nav-txt">Roadmap</span></a></li>
                <li><a href="${prefix}providers.html" class="nav-link"><svg class="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16"/><path d="M15 9h3a2 2 0 0 1 2 2v10M8 7h3M8 11h3M8 15h3M2 21h20"/></svg><span class="nav-txt">Providers</span></a></li>
            </ul>

            <div class="nav-cta-group">
                <div class="hyt-topbar-search-wrap" id="nav-search-bar">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.65;flex-shrink:0;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                    <input id="hyt-topbar-search-input" type="search" placeholder="${placeholder}"${narrowAttrs} autocomplete="off" aria-label="Search courses, skills, internships, jobs and people">
                    <div id="hyt-topbar-search-dropdown" class="hyt-search-dropdown" hidden></div>
                </div>
                <a data-saved-link data-bar-key="saved" data-signed-in-only href="${prefix}student.html#saved" class="nav-util-btn nav-icon-only-btn" aria-label="Saved items" title="Saved items">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                </a>
                <button id="hyt-theme-btn" class="nav-util-btn nav-icon-only-btn" type="button" aria-label="Toggle Dark/Light Mode" onclick="window.hytI18n && window.hytI18n.toggleTheme()">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
                </button>
                <div id="subpage-auth-actions" style="display: flex; gap: 0.5rem; align-items: center;">
                    <a href="${prefix}auth.html" class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;">Sign In</a>
                </div>
            </div>
        </div>
    </nav>
`;
  }

  /* The active link is marked after the markup is built rather than by a conditional inside it: one
     comparison, and the same comparison for every page. */
  function mount(host, opts) {
    if (!host) return null;
    var prefix = (opts && typeof opts.prefix === 'string') ? opts.prefix : '';
    var active = (opts && opts.active) ? String(opts.active) : '';
    /* The field's placeholder is the one piece of the bar a page may word for itself: internships
       said "Search internships, companies, or tracks..." and a generic "Search" would be a
       smaller promise than the page used to make. It is an option value, not a second bar. */
    var placeholder = (opts && opts.placeholder) ? String(opts.placeholder) : 'Search';
    var placeholderNarrow = (opts && opts.placeholderNarrow) ? String(opts.placeholderNarrow) : '';
    var placeholderNarrowAt = (opts && opts.placeholderNarrowAt) ? String(opts.placeholderNarrowAt) : '';
    host.innerHTML = markup(prefix, placeholder, placeholderNarrow, placeholderNarrowAt);
    /* One page deliberately carries no search field in the bar: search.html, whose own field is
       larger and sits where the form is, so a second door to the same room is noise. It says so with
       `search: false` rather than by keeping its own copy of the bar. */
    if (opts && opts.search === false) {
      var box = host.querySelector('#nav-search-bar');
      if (box) box.remove();
    }
    var nav = host.querySelector('nav');
    if (nav && active) {
      var links = nav.querySelectorAll('a.nav-link');
      for (var i = 0; i < links.length; i++) {
        var href = links[i].getAttribute('href') || '';
        if (href === prefix + active + '.html') {
          links[i].className = 'nav-link active';
          links[i].setAttribute('aria-current', 'page');
        }
      }
    }
    /* A bar that carries a search box owes the reader a search. On a page whose own scripts do not
       drive the input - students.html loads none of catalog-store, filter-rail or for-you - the box
       used to render and answer nothing, which is the page pretending. Unless the page says it
       drives the input itself (drivesSearch: true), Enter navigates to the search page with the
       query. One behaviour where there is no driver, the page's own behaviour where there is, and no
       third shape. */
    if (!(opts && opts.drivesSearch)) wireSearchFallback(host, prefix);
    /* The marks were markup a moment ago; the one optical size is applied after the fact, the same
       call the workspace bar makes. */
    if (window.HYT_NAV_FIT && typeof window.HYT_NAV_FIT.fit === 'function') window.HYT_NAV_FIT.fit(host);
    return host;
  }

  /* The fallback: Enter in the bar's field goes to the search page with the query, which is where
     the catalogue's own live dropdown would have taken the reader anyway.
     The navigation goes through window.HYT_NAV.go, not through location: the API base is chosen
     once per browser and a destination built by hand loses it, so the search page would open on
     the shipped JSON instead of the account. js/api-config.js is loaded by every page before this
     one, so the helper is there; there is deliberately no bare-location fallback, because a
     fallback that navigates without the base is the defect the navigation guard exists for. */
  function wireSearchFallback(host, prefix) {
    var input = host.querySelector('#hyt-topbar-search-input');
    if (!input) return;
    input.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      var query = String(input.value || '').trim();
      if (!query) return;
      var dest = prefix + 'search.html?q=' + encodeURIComponent(query);
      if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(dest);
    });
  }

  return { markup: markup, mount: mount };
}));
