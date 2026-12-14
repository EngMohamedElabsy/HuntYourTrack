/* The account area of a sub-page header, for pages that do not load the catalog store.
 * It reads the session the sign-in page already wrote, so nothing here calls the API and
 * nothing here loads the catalog. Same pill, same dashboard link, same sign out.
 */
(function () {
  'use strict';
  var KEYS = ['hyt_session_user', 'hyt_mock_user', 'hyt_user'];

  function fromStore(store) {
    for (var i = 0; i < KEYS.length; i++) {
      try {
        var raw = store.getItem(KEYS[i]);
        if (!raw) continue;
        var u = JSON.parse(raw);
        if (u && (u.email || u.name || u.role)) return u;
      } catch (e) {}
    }
    return null;
  }
  function currentUser() {
    try { return fromStore(window.sessionStorage) || fromStore(window.localStorage); } catch (e) { return null; }
  }
  function token() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (e) { return ''; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  // this page lives in /pages/ on every deployment, but resolve it rather than assume
  /* The site root, when the page worked it out for itself: the 404 page is served at whatever
     address was mistyped, so its address says nothing about where /pages/ is. Every other page
     leaves HYT_SITE_ROOT unset and keeps the address rule. */
  function base() { if (window.HYT_SITE_ROOT) return window.HYT_SITE_ROOT + 'pages/'; return /\/pages\/[^/]*$/.test(window.location.pathname) ? '' : 'pages/'; }

  /* The API base this page was pointed at, as a query string. Every link here is a bare
   * filename, and a page that comes back without the base is a static preview: signing out
   * would land on the gate instead of on a sign-in form. api-config.js stores the base for
   * the next page; this carries it too, for the browsers where storage is blocked. */
  function apiQuery() {
    var c = window.HYT_API_CONFIG;
    return c && c.useServer && c.baseUrl ? '?api=' + encodeURIComponent(c.baseUrl) : '';
  }

  function signOut() {
    /* One sign-out, whichever control was pressed: the API layer ends the session on the server
       and removes the state this browser kept for the account (js/api.js, purgeUserState). */
    if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
      try { window.HYT_API.logout(); } catch (e) { /* the keys below still go */ }
    }
    try {
      ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach(function (k) {
        window.sessionStorage.removeItem(k);
        window.localStorage.removeItem(k);
      });
    } catch (e) {}
    window.HYT_NAV.go(base() + 'auth.html');
  }

  function render() {
    var box = document.getElementById('subpage-auth-actions');
    if (!box) return;
    var user = currentUser();
    if (!user || !token()) {
      box.innerHTML = '<a href="' + base() + 'auth.html' + apiQuery() + '" class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;">Sign In</a>';
      return;
    }
    /* The account menu is one component for the whole site (js/topbar-account.js): the same five
     * rows in the same order as the public page and the workspace bar, instead of a pill and a
     * sign-out button that only these two pages carried. */
    if (window.HYT_TOPBAR_ACCOUNT) {
      window.HYT_TOPBAR_ACCOUNT.mount(box, { user: user });
    }
  }

  window.HYT_HEADER_AUTH = { render: render, signOut: signOut, currentUser: currentUser };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
