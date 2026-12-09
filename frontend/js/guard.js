/**
 * HuntYourTrack — Shared Route Guard (US35)
 * Usage: <script src="../js/api.js"></script>
 *        <script src="../js/guard.js" data-allowed-roles="student"
 *                data-surface="The student dashboard"></script>
 * Resolves the session with /auth/me before revealing the page.
 *
 * With the API off there is nothing to resolve: the page is an account surface and the
 * site is the static preview, so the guard shows what the page needs (api-required.js)
 * instead of revealing a portal with no account behind it. It never trusts a locally
 * stored role, because nothing local is a session.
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

    function redirectToAuth(errorCode) {
        try {
            window.sessionStorage.removeItem('hyt_token');
        } catch (err) {
            // Session storage may be unavailable; redirect still applies.
        }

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

    function apiIsOff() {
        if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function') {
            return window.HYT_API_REQUIRED.off();
        }
        return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
    }

    async function enforceGuard() {
        const api = window.HYT_API;

        // No API: there is no account to resolve. Say what this page needs instead of
        // showing it empty, or bouncing to a sign-in form that cannot sign anyone in.
        if (apiIsOff()) {
            revealPage();
            if (window.HYT_API_REQUIRED) window.HYT_API_REQUIRED.gate(surfaceName);
            return null;
        }

        if (!api || typeof api.me !== 'function' || !api.getToken()) {
            redirectToAuth('login_required');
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
            if (err && err.status === 401) { redirectToAuth('session_expired'); return null; }
            redirectToAuth('auth_unavailable');
            return null;
        }

        const role = user && user.role ? String(user.role).toLowerCase() : '';
        if (!user || !allowedRoles.includes(role)) {
            redirectToAuth('unauthorized');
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
