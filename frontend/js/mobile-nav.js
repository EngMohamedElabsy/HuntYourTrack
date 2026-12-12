/* HuntYourTrack · mobile header control
   Home ships its own hamburger and drawer. Every other page lost its nav below 768px and
   showed only the logo, which reads as a dead strip. This adds the same control, built from
   the six site pages, wherever the page does not already have one. */
(function () {
  'use strict';
  /* Home ships its own hamburger and its own bottom bar, so this file used to return before it
     did anything there. That left the bar unmeasured on the one page that carries it in its own
     markup: the page then fell back to a fixed reserve, and a bar that grows with the reader's
     text size ended up over the end of the page. The guard now skips the builders, not the
     file, so the measurement still runs. */
  var hasMenu = !!document.querySelector('.mobile-menu-btn');

  /* A page that knows its own site root (the 404 page does, from the folder that serves
     css/style.css) is never "in pages": its entries are already written from the root. */
  var inPages = window.HYT_SITE_ROOT ? false : /\/pages\//.test(location.pathname);
  var here = location.pathname.split('/').pop() || 'index.html';

  /* A page under /pages/ reaches its siblings by file name and the home page by ../index.html.
     Prefixing every entry with ../ turned pages/courses.html into ../courses.html, which from
     /pages/ resolves to the site root and 404s: every tab in the bottom bar and the drawer. */
  function linkTarget(entry) {
    if (inPages) return entry.indexOf('pages/') === 0 ? entry.slice(6) : '../' + entry;
    return entry;
  }

  /* A signed-in reader must not be offered Sign In. The bar draws the account chip from the
     session, but this drawer is built from a fixed list of links, so it drew a Sign In control
     beside a session that was already open - on provider.html, the one page a provider lands on,
     which reads as "it asks me to sign in while I am signed in". The session is the same two
     keys the top bar reads, so the drawer asks the same question the bar answers. */
  function sessionPresent() {
    try {
      var token = localStorage.getItem('hyt_token') || sessionStorage.getItem('hyt_token');
      var user = localStorage.getItem('hyt_session_user') || localStorage.getItem('hyt_mock_user')
        || sessionStorage.getItem('hyt_session_user') || sessionStorage.getItem('hyt_mock_user');
      return !!(token && user);
    } catch (e) { return false; }
  }

  var links = [
    ['index.html', 'Home'],
    ['pages/courses.html', 'Courses'],
    ['pages/internships.html', 'Internships'],
    ['pages/jobs.html', 'Jobs'],
    ['pages/roadmap.html', 'Roadmap'],
    ['pages/providers.html', 'Providers']
  ];

  function build() {
    var nav = document.getElementById('main-nav');
    if (!nav) return;
    var container = nav.querySelector('.nav-container') || nav;


    var btn = document.createElement('button');
    btn.className = 'mobile-menu-btn';
    btn.id = 'hyt-mobile-toggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Open navigation');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="18" y2="18"/></svg>';
    container.appendChild(btn);

    var drawer = document.createElement('div');
    drawer.className = 'mobile-drawer';
    drawer.id = 'hyt-mobile-drawer';
    drawer.innerHTML = links.map(function (l) {
      var target = linkTarget(l[0]);
      var current = (l[0].indexOf('pages/') === 0 ? l[0].slice(6) : l[0]) === here;
      return '<a class="nav-link' + (current ? ' active' : '') + '" href="' + target + '"' + (current ? ' aria-current="page"' : '') + '>' + l[1] + '</a>';
    }).join('') +
      '<div style="display:flex;gap:.5rem;margin:1rem 0;">' +
      '<button type="button" class="btn btn-secondary" id="hyt-mobile-theme" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:.5rem;">Appearance</button></div>' +
      '<div class="nav-cta-group" id="hyt-mobile-auth" style="display:flex;flex-direction:column;gap:.5rem;">' +
      '<a class="btn btn-primary" style="width:100%;" href="' + linkTarget('pages/auth.html') + '">Sign In</a></div>';
    nav.appendChild(drawer);

    /* The drawer is built once, so the sign-in control is shown or hidden rather than written:
       a page opened signed out and signed in from another tab has to lose it, and a sign-out has
       to bring it back. Checked when the drawer is opened and when the session keys change. */
    function syncAuth() {
      var box = drawer.querySelector('#hyt-mobile-auth');
      if (!box) return;
      box.style.display = sessionPresent() ? 'none' : 'flex';
    }
    syncAuth();
    window.addEventListener('storage', function (e) {
      if (!e.key || /^hyt_(token|mock_user|session_user|user)$/.test(e.key)) syncAuth();
    });
    window.addEventListener('pageshow', syncAuth);

    function close() { drawer.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      syncAuth();   // the session can have changed since this drawer was built
      var open = drawer.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    drawer.addEventListener('click', function (e) { if (e.target.closest('a')) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.addEventListener('click', function (e) {
      if (!drawer.classList.contains('open')) return;
      if (e.target.closest('#hyt-mobile-drawer') || e.target.closest('#hyt-mobile-toggle')) return;
      close();
    });
    var theme = drawer.querySelector('#hyt-mobile-theme');
    if (theme) theme.addEventListener('click', function () {
      if (window.hytI18n && window.hytI18n.toggleTheme) window.hytI18n.toggleTheme();
      else if (typeof window.toggleAppTheme === 'function') window.toggleAppTheme();
      else {
        var root = document.documentElement;
        root.setAttribute('data-theme', root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
      }
    });
  }


  /* The phone bar carries the destinations a visitor actually wants, in the order they
     want them, and the workspace last because it is theirs, not a hub. Pages that ship
     their own bar keep it; the workspace pages keep their own dock instead. */
  function buildBottomBar() {
    /* One dock on every page: js/dock.js draws it from js/dock-model.js, and this bar
       would be a second, older answer to the same question. The drawer above stays -
       that is the top bar's own control, not a dock. */
    if (window.HYT_DOCK || document.getElementById('hyt-dock')) return;
    if (document.querySelector('.mobile-bottom-nav')) return;
    if (document.querySelector('#hyt-side-dock')) return;
    /* the workspace phone dock owns navigation on the role pages; never paint two */
    if (window.HYT_MNAV && document.documentElement.classList.contains('hyt-mnav-on')) return;
    /* The same six destinations, in the same order, with the same names as the desktop top bar
       (js/shared-shell.js renderTopbar: Home, Courses, Internships, Jobs, Roadmap, Providers), then
       the account, which is the desktop bar's chip and goes where it goes: the role page. One
       name per destination - the dock used to call Internships "Interns" and the account "My
       space" while the bar above called them something else. */
    var items = [
      ['index.html', 'Home', '<path d="M3 11l9-8 9 8v9a2 2 0 0 1-2 2h-4v-6H9v6H5a2 2 0 0 1-2-2z"/>'],
      ['pages/courses.html', 'Courses', '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'],
      ['pages/internships.html', 'Internships', '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12.5V17c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/>'],
      ['pages/jobs.html', 'Jobs', '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/>'],
      ['pages/roadmap.html', 'Roadmap', '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'],
      ['pages/providers.html', 'Providers', '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>']
    ];
    var nav = document.createElement('nav');
    nav.className = 'mobile-bottom-nav';
    nav.setAttribute('aria-label', 'Mobile App Navigation');
    nav.innerHTML = items.map(function (it) {
      var target = linkTarget(it[0]);
      var file = it[0].indexOf('pages/') === 0 ? it[0].slice(6) : it[0];
      var cur = file === here;
      return '<a href="' + target + '" class="mobile-bottom-link' + (cur ? ' active' : '') + '"' +
        (cur ? ' aria-current="page"' : '') + '>' +
        '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + it[2] + '</svg>' +
        '<span>' + it[1] + '</span></a>';
    }).join('');
    document.body.appendChild(nav);
  }


  /* The bar is measured, never assumed: the page reserves exactly its height. */
  function reserveBarSpace() {
    var nav = document.querySelector('.mobile-bottom-nav');
    if (!nav) return;
    var h = Math.round(nav.getBoundingClientRect().height);
    if (h) document.documentElement.style.setProperty('--hyt-bar-space', h + 'px');
  }

  /* The dock's icons are the top bar's icons: same glyphs, same 19px optical ink in a 24px
     box, same 2px stroke. fitNavIcon owns that maths, so the dock asks for it rather than
     repeating the numbers. */
  function fitDockIcons() { try { window.HYT_NAV_FIT && window.HYT_NAV_FIT.fit(); } catch (e) {} }
  function boot() { if (!hasMenu) { build(); buildBottomBar(); } fitDockIcons(); reserveBarSpace(); setTimeout(reserveBarSpace, 400); setTimeout(reserveBarSpace, 1200); }
  window.addEventListener('resize', reserveBarSpace);
  window.addEventListener('orientationchange', reserveBarSpace);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { boot() });
  else { boot(); }
})();
