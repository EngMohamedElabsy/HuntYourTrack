/* The account area of a sub-page header, for pages that do not load the catalogue store.
 * It reads the session the sign-in page already wrote, so nothing here calls the API and
 * nothing here loads the catalogue. Same pill, same dashboard link, same sign out.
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
  function base() { return /\/pages\/[^/]*$/.test(window.location.pathname) ? '' : 'pages/'; }

  /* The API base this page was pointed at, as a query string. Every link here is a bare
   * filename, and a page that comes back without the base is a static preview: signing out
   * would land on the gate instead of on a sign-in form. api-config.js stores the base for
   * the next page; this carries it too, for the browsers where storage is blocked. */
  function apiQuery() {
    var c = window.HYT_API_CONFIG;
    return c && c.useServer && c.baseUrl ? '?api=' + encodeURIComponent(c.baseUrl) : '';
  }

  function signOut() {
    try {
      ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach(function (k) {
        window.sessionStorage.removeItem(k);
        window.localStorage.removeItem(k);
      });
    } catch (e) {}
    window.location.href = base() + 'auth.html' + apiQuery();
  }

  function render() {
    var box = document.getElementById('subpage-auth-actions');
    if (!box) return;
    var user = currentUser();
    if (!user || !token()) {
      box.innerHTML = '<a href="' + base() + 'auth.html' + apiQuery() + '" class="btn btn-primary" style="padding: 0.45rem 0.95rem; font-size: 0.85rem;">Sign In</a>';
      return;
    }
    var role = String(user.role || 'student').toLowerCase();
    var file = role === 'admin' ? 'admin.html' : (role === 'employer' ? 'employer.html' : 'student.html');
    var full = user.name || user.email || 'Account';
    var short = user.name ? String(user.name).split(' ')[0] : String(user.email || '').split('@')[0];
    var avatar = esc(String(full).trim().charAt(0).toUpperCase() || 'U');
    try {
      var saved = user.avatarUrl || (user.email && window.localStorage.getItem('hyt_avatar_' + String(user.email).toLowerCase()));
      if (saved) avatar = '<img src="' + esc(saved) + '" alt="' + esc(short) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">';
    } catch (e) {}
    box.innerHTML = `
      <a href="${base() + file + apiQuery()}" class="nav-user-pill hyt-auth-user-pill" title="Open ${esc(role)} dashboard" style="display:inline-flex;align-items:center;gap:0.45rem;padding:0.28rem 0.7rem 0.28rem 0.32rem;border-radius:999px;border:1px solid var(--color-border);background:var(--color-card);color:var(--color-foreground);text-decoration:none;font-size:0.83rem;font-weight:600;">
        <span class="user-avatar-circle" style="width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--color-primary);color:#fff;font-size:0.74rem;font-weight:700;overflow:hidden;flex-shrink:0;">${avatar}</span>
        <span>${esc(short)}</span>
      </a>
      <button type="button" class="nav-util-btn nav-icon-only-btn hyt-signout-btn" title="Sign Out" aria-label="Sign Out" onclick="window.HYT_HEADER_AUTH.signOut()">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      </button>`;
  }

  window.HYT_HEADER_AUTH = { render: render, signOut: signOut, currentUser: currentUser };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', render);
  } else {
    render();
  }
})();
