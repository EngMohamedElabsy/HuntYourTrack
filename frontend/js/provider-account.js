/* HuntYourTrack · the provider's own view of a provider page
 *
 * One question, asked once, before the page draws: is this browser signed in as a provider
 * account, and if so, which provider does that account own?
 *
 * The answer comes from the server (/auth/me), never from a role stored in this browser: a role
 * in localStorage is a value a page can edit, and the whole point of the seat is that it can only
 * see its own provider. When there is no session, or the session is a student, an employer or an
 * administrator, this resolves to null and pages/provider.html draws the public page exactly as it
 * always has - nothing about this file changes what an anonymous reader sees.
 *
 * provider.js reads window.HYT_PROVIDER_ACCOUNT, which is a promise, so it can wait for this
 * answer instead of drawing a page and taking it back.
 */
(function (window) {
  'use strict';

  function token() {
    try {
      return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (err) {
      return '';
    }
  }

  function base() {
    var configured = window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl;
    return String(configured || '/api/v1').replace(/\/+$/, '');
  }

  /* One call, with the status kept: a 403 is an answer this page has to show word for word, so
     the body travels with the status instead of becoming a thrown error with no sentence. */
  function call(path) {
    var headers = { Accept: 'application/json' };
    var t = token();
    if (t) headers.Authorization = 'Bearer ' + t;
    return fetch(base() + path, { method: 'GET', headers: headers, credentials: 'omit' })
      .then(function (response) {
        return response.text().then(function (raw) {
          var body = null;
          if (raw) {
            try { body = JSON.parse(raw); } catch (err) { body = null; }
          }
          return { status: response.status, body: body };
        });
      })
      .catch(function () {
        return { status: 0, body: null };
      });
  }

  /* The same call, for the page's own reads: every course row it draws came through this one, so
     there is no second path that could skip the account's scope. */
  window.HYT_PROVIDER_CALL = call;

  window.HYT_PROVIDER_ACCOUNT = (function () {
    if (!token()) return Promise.resolve(null);
    return call('/auth/me').then(function (me) {
      if (me.status !== 200 || !me.body || !me.body.user) return null;
      var user = me.body.user;
      if (String(user.role || '') !== 'provider') return null;
      /* The account's own provider row and its numbers. A provider whose binding points at a slug
         no page answers is not sent to the public page as if nothing were wrong: the server's
         sentence is carried up so the page can show it. */
      return call('/provider/me').then(function (own) {
        return { user: user, own: own };
      });
    });
  })();
})(window);
