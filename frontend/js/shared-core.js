/* The helpers every page had its own copy of.
 *
 * Counted on 219818a: apiBase() was defined in ten files with eight different rules, escapeHtml()
 * in six with four different parameter names, and the storage keys were typed as string literals in
 * 23 files for hyt_token alone. This is the one copy of each.
 *
 * A file adopts it by loading this script before itself and calling HYT_CORE.* instead of defining
 * its own. The allowlist in tests/shared-core.test.js names every file that still has its own and
 * why, so the list can only shrink and a tenth copy fails the suite.
 *
 * apiBase() is the rule six of the ten files already had: the server's base when there is one, else
 * /api/v1, without a trailing slash. The four that decided something else keep their own, with the
 * reason written in docs/reference/api-base.md: "eight implementations" is eight decisions, and at
 * least one of them is load-bearing.
 *
 * The JSON loader is deliberately not here. data-cache.js already owns it (HYT_FETCH_JSON and
 * HYT_FETCH_RESP, on 16 pages), and a second one would be the fault this file exists to remove.
 */
(function (window) {
  'use strict';

  /* Every storage key the product writes, in one place. The values are the ones already stored, so
     adopting this is a rename of the constant and not of the key. */
  var STORE = {
    TOKEN: 'hyt_token',
    SESSION_USER: 'hyt_session_user',
    USER: 'hyt_user',
    MOCK_USER: 'hyt_mock_user',
    THEME: 'hyt_theme',
    UI_PREFS: 'hyt_ui_prefs_v1'
  };

  /* Where the API is. api-config.js has already resolved it from ?api=, the stored override and
     whether this origin serves the API; this reads that answer and keeps the fallback the callers
     already had. */
  function apiBase() {
    var config = window.HYT_API_CONFIG;
    var base = (config && config.baseUrl) || window.HYT_API_BASE || '/api/v1';
    return String(base).replace(/\/+$/, '');
  }

  /* The escaping three files already shared, character for character: the four that would otherwise
     close the tag or the attribute the value is printed into. The copies that also escape ' keep
     their own, because that is a decision about where the string is used. */
  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  window.HYT_CORE = { apiBase: apiBase, escapeHtml: escapeHtml, STORE: STORE };
}(window));
