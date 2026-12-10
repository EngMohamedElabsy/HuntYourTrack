/**
 * HuntYourTrack — Shared Route Guard (US35)
 * Usage: <script src="../js/api.js"></script>
 *        <script src="../js/guard.js" data-allowed-roles="student"
 *                data-surface="The student dashboard"></script>
 * Resolves the session with /auth/me before revealing the page.
 *
 * With the API off there is nothing to resolve. A surface marked data-static-render="true"
 * renders the rows that ship with the site in read-only mode: the page is revealed, one quiet
 * line says so (api-required.js readOnly), and window.HYT_READ_ONLY tells every write handler
 * on the page that it must refuse. Any other account surface is replaced by the card that says
 * what it needs. The guard never trusts a locally stored role, because nothing local is a
 * session: read-only mode creates no session either.
 */

(function () {
    'use strict';

    const html = document.documentElement;
    const script = document.currentScript;
    const allowedRoles = (script && script.getAttribute('data-allowed-roles') ? script.getAttribute('data-allowed-roles') : '')
        .split(',')
        .map((role) => role.trim().toLowerCase())
        .filter(Boolean);

    html.classList.add('hyt-auth-pending');
    const pendingStyle = document.createElement('style');
    pendingStyle.id = 'hyt-auth-pending-style';
    pendingStyle.textContent = 'html.hyt-auth-pending body{visibility:hidden !important;}';
    (document.head || html).appendChild(pendingStyle);

    function revealPage() {
        html.classList.remove('hyt-auth-pending');
        const style = document.getElementById('hyt-auth-pending-style');
        if (style) style.remove();
    }

    /* Every key a session lives in. api.js writes the token into both stores and the user
     * object into both under two names, so a bounce that removed only this tab's copy of the
     * token left the browser signed in to a session the server had already ended: the account
     * pill and the account menu kept drawing a removed account on every page that does not ask
     * the server. The list is the one api.js's logout, the catalog store's signOut and the top
     * bar's menu clear, so a bounce and a sign out leave the browser in the same state. */
    const LOCAL_SESSION_KEYS = ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'];

    function clearLocalSession() {
        [window.sessionStorage, window.localStorage].forEach((store) => {
            LOCAL_SESSION_KEYS.forEach((key) => {
                try { store.removeItem(key); } catch (err) { /* storage blocked: nothing to clear */ }
            });
        });
    }

    /* `sessionEnded` is the difference between "this browser holds no session" and "this
     * browser holds one that cannot open this page". Someone bounced off another role's page,
     * or off a page while the server was unreachable, still holds a session that may be fine,
     * and signing them out of it would be the guard's mistake, not their account's state. */
    function redirectToAuth(errorCode, sessionEnded) {
        if (sessionEnded) clearLocalSession();

        let pageName = window.location.pathname.split('/').pop() || 'index.html';
        pageName = pageName.replace(/\.html?$/i, '') || 'index';

        const params = new URLSearchParams();
        params.set('redirect', pageName);
        if (errorCode) params.set('error', errorCode);
        // The base the visitor pointed this page at travels with the bounce. Storage is the
        // first choice (api-config.js writes the same key), but it can be blocked, and a
        // sign-in form that comes back with the API switched off cannot sign anyone in.
        const apiBase = (window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer) ? window.HYT_API_CONFIG.baseUrl : '';
        if (apiBase) params.set('api', apiBase);

        window.location.replace(window.HYT_NAV.withApiBase(`auth.html?${params.toString()}`));
    }

    const surfaceName = (script && script.getAttribute('data-surface')) || 'This page';

    /* Account surfaces that render the shipped export on the static host. They are shown, not
       replaced: the export is real data, and a dashboard a reader can inspect is worth more
       than a card explaining that it cannot be shown. */
    const rendersWithoutServer = !!(script && script.getAttribute('data-static-render') === 'true');

    function apiIsOff() {
        if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function') {
            return window.HYT_API_REQUIRED.off();
        }
        return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
    }

    async function enforceGuard() {
        const api = window.HYT_API;

        // No API: there is no account to resolve. A surface that renders the export says so
        // in one line and carries on; anything else says what it needs instead of showing an
        // empty portal, or bouncing to a sign-in form that cannot sign anyone in.
        if (apiIsOff()) {
            revealPage();
            if (rendersWithoutServer) {
                window.HYT_READ_ONLY = true;
                if (window.HYT_API_REQUIRED) window.HYT_API_REQUIRED.readOnly();
                document.dispatchEvent(new CustomEvent('hyt:read-only', { detail: { surface: surfaceName } }));
                return null;
            }
            if (window.HYT_API_REQUIRED) window.HYT_API_REQUIRED.gate(surfaceName);
            return null;
        }

        window.HYT_READ_ONLY = false;

        if (!api || typeof api.me !== 'function' || !api.getToken()) {
            /* No session yet, and this browser can keep one (local-api.js): show the surface as
               the shipped export with its writes off, and one line at the top says to sign in.
               Sending a first-time visitor to a form they did not ask for is worse than showing
               them what the page does; the header's Sign In is one click away and creates the
               demo account. */
            if (rendersWithoutServer && window.HYT_LOCAL_API
                && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active()) {
                window.HYT_READ_ONLY = true;
                if (window.HYT_API_REQUIRED) window.HYT_API_REQUIRED.readOnly(surfaceName === 'The admin console' ? 'admin-demo' : 'demo');
                document.dispatchEvent(new CustomEvent('hyt:read-only', { detail: { surface: surfaceName } }));
                revealPage();
                return null;
            }
            redirectToAuth('login_required', true);
            return null;
        }

        let user;
        try {
            user = await Promise.race([
                api.me(),
                new Promise((resolve, reject) => {
                    setTimeout(() => {
                        const timeoutError = new Error('Session verification timed out.');
                        timeoutError.status = 0;
                        reject(timeoutError);
                    }, 10000);
                })
            ]);
        } catch (err) {
            // The session cannot be verified, so it is not a session. A role read out of
            // local storage would be a page shown to nobody's account.
            if (err && err.status === 401) { redirectToAuth('session_expired', true); return null; }
            redirectToAuth('auth_unavailable', false);
            return null;
        }

        const role = user && user.role ? String(user.role).toLowerCase() : '';
        if (!user || !allowedRoles.includes(role)) {
            redirectToAuth('unauthorized', false);
            return null;
        }

        window.HYT_SESSION = user;
        revealPage();
        document.dispatchEvent(new CustomEvent('hyt:session-ready', { detail: user }));
        return user;
    }

    const ready = enforceGuard().catch(() => null);
    window.HYT_AUTH_READY = ready;
    window.HYTGuard = {
        ready,
        getSession: () => window.HYT_SESSION || null
    };
})();
