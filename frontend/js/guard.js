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

    /* Nothing on a guarded page may ask the server for data the reader has no right to.
     *
     * The page's own modules fire their reads as soon as they load, which is before this guard has
     * answered. On pages/employer.html opened by a student that produced a clean card and a dirty
     * network log: /employer/applicants, /approvals and /employers/me/follow were all sent, all
     * refused with 403, none of them of any use to the person reading. The guard is the first
     * script on every guarded page, so the gate is installed here: every API call waits for the
     * guard's answer, and a page the guard refused answers its own calls with the same 403 the
     * server would have sent, without touching the network. The sign-in endpoints are let through
     * because the guard's own session read is one of them. */
    let guardAnswer = null;   /* null until the guard decides, then { allows } */
    let guardRead = null;     /* the promise enforceGuard() returns */
    const nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
    /* session-token is in this list because the guard is its caller: a refused session read makes
       api.js ask the cookie for the token before it gives up, and a read gated behind the guard's
       own answer waits for an answer that is waiting for it. A 401 during the first check left the
       page hidden with nothing on it for exactly that reason, where the refusal should have reached
       the guard and become the sign-in card. */
    const AUTH_PATHS = /\/api\/v1\/auth\/(me|login|register|logout|session-token)\b/;
    /* The catalogue is fetched as files under /data/, not through the API, so an API-only gate let a
       refused page pull four pages of opportunities plus the courses and providers files before the
       card settled - most of the traffic on a page that shows nothing. Nothing on a refused page
       needs those files, so they are held to the same answer as an API call. */
    const SITE_DATA = /\/data\/[^/]+\.json(?:[?#]|$)/;
    if (nativeFetch) {
        window.fetch = function (input, init) {
            const url = typeof input === 'string' ? input : ((input && input.url) || '');
            const gated = /\/api\/v1\//.test(url) || SITE_DATA.test(url);
            if (!gated || AUTH_PATHS.test(url) || !guardRead) return nativeFetch(input, init);
            if (guardAnswer) {
                return guardAnswer.allows
                    ? nativeFetch(input, init)
                    : Promise.resolve(refusal(url));
            }
            return guardRead.then(function (user) {
                if (user || (guardAnswer && guardAnswer.allows)) return nativeFetch(input, init);
                return refusal(url);
            });
        };
    }

    /* The same answer for both kinds of read: the server's refusal for an API call, and an empty
       body for a data file, so a module that parses the response does not throw on a page that is
       already explaining itself. */
    function refusal(url) {
        if (!/\/api\/v1\//.test(url)) {
            return new Response('{}', { status: 403, headers: { 'Content-Type': 'application/json' } });
        }
        return new Response(
            JSON.stringify({ success: false, error: 'This page belongs to another account type.' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } });
    }

    function revealPage() {
        guardAnswer = { allows: true };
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
        /* The page is leaving, so nothing it asks for now is wanted: a queued read is answered with
           the refusal instead of being sent while the browser is on its way to the sign-in card. */
        guardAnswer = { allows: false };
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

    /* A browser that has signed in before and has now signed out is not a first-time visitor.
       The preview below is the demo's front door: it is for someone who has never had an
       account. For someone who just pressed Sign out it is their own workspace still standing
       - the dashboard they left, with a Sign in button in the corner and an Upload your CV
       panel in the middle - and the only conclusion available to them is that the sign out did
       not work. So that state gets a signed-out card, and the workspace is not drawn at all.
       The mark is the account this browser can sign back in with: the saved-account list the
       sign-in page offers, or the demo store's own user rows. Nothing here trusts a role or a
       token; it only answers "has this browser ever had an account". */
    function hasHadAnAccount() {
        try {
            const saved = JSON.parse(window.localStorage.getItem('hyt_saved_emails') || '[]');
            if (Array.isArray(saved) && saved.length) return true;
        } catch (err) { /* storage blocked or unreadable: fall through to the next mark */ }
        try {
            const demo = JSON.parse(window.localStorage.getItem('hyt_demo_v1') || 'null');
            if (demo && Array.isArray(demo.users) && demo.users.length) return true;
        } catch (err) { /* same */ }
        return false;
    }

    /* The signed-out state: one card, the way back in, and no workspace behind it. The body
       stays hidden (the guard's own pending rule already hides it), so nothing of the page is
       painted before or behind this. */
    /* One card, one place its rules are written. The signed-out state and the wrong-workspace
       state are the same card with different words, so the rulesheet is built per id instead of
       copied per state. */
    function cardStyle(id) {
        const root = '#' + id;
        return 'html.hyt-auth-pending body{visibility:hidden !important;}'
            + root + '{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;'
            + 'padding:1.5rem;background:var(--color-background);color:var(--color-foreground);visibility:visible;}'
            + root + ' .hyt-so-card{max-width:34rem;width:100%;padding:1.6rem;border:1px solid var(--color-border);'
            + 'border-radius:var(--radius-xl);background:var(--color-card);}'
            + root + ' .hyt-so-tag{margin:0 0 .5rem;font-size:.72rem;font-weight:800;letter-spacing:.14em;'
            + 'text-transform:uppercase;color:var(--color-primary);}'
            + root + ' h1{margin:0 0 .6rem;font-size:1.25rem;line-height:1.3;}'
            + root + ' p{margin:0 0 .9rem;font-size:.9rem;line-height:1.55;color:var(--color-muted-foreground);}'
            + root + ' .hyt-so-actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.1rem;}'
            /* One rule for both kinds of press: the cards here are links to somewhere else, and
               the checking card needs a button, because asking again is something this page does
               rather than a place it sends the reader. */
            + root + ' a, ' + root + ' button{display:inline-block;padding:.6rem 1rem;border-radius:var(--radius-md);'
            + 'font-weight:700;font-size:.88rem;text-decoration:none;}'
            + root + ' button{border:0;cursor:pointer;font-family:inherit;}'
            + root + ' button:disabled{cursor:progress;opacity:.7;}'
            + root + ' a.hyt-so-in, ' + root + ' button.hyt-so-in{background:var(--color-primary);color:var(--color-background);}'
            + root + ' a.hyt-so-out, ' + root + ' button.hyt-so-out{border:1px solid var(--color-border);color:var(--color-foreground);}';
    }

    function showSignedOut(surface) {
        guardAnswer = { allows: false };
        const style = document.createElement('style');
        style.id = 'hyt-signed-out-style';
        style.textContent = cardStyle('hyt-signed-out');
        (document.head || html).appendChild(style);

        const inPages = /\/pages\//.test(window.location.pathname);
        const prefix = inPages ? '' : 'pages/';
        const back = inPages ? '../index.html' : 'index.html';
        const apiQuery = (function () {
            try {
                const q = new URLSearchParams(window.location.search).get('api');
                return q ? '?api=' + encodeURIComponent(q) : '';
            } catch (err) { return ''; }
        })();

        /* this script sits in <head>, so the body may not exist yet: the card waits for it
           rather than throwing into the guard and leaving a hidden page with nothing on it */
        if (!document.body) {
            document.addEventListener('DOMContentLoaded', function () { showSignedOut(surface); }, { once: true });
            return;
        }
        if (document.getElementById('hyt-signed-out')) return;

        const panel = document.createElement('main');
        panel.id = 'hyt-signed-out';
        panel.innerHTML =
            '<div class="hyt-so-card">'
            + '<p class="hyt-so-tag">Signed out</p>'
            + '<h1>You are signed out of ' + String(surface || 'this page').replace(/^The /, 'the ').replace(/^This /, 'this ') + '</h1>'
            + '<p>Nothing of the account is shown while you are signed out. Your saved items and applications are kept on your account, so they come back when you sign in.</p>'
            + '<div class="hyt-so-actions">'
            + '<a class="hyt-so-in" href="' + prefix + 'auth.html' + apiQuery + '">Sign in</a>'
            + '<a class="hyt-so-out" href="' + back + '">Browse the catalog</a>'
            + '</div></div>';
        document.body.appendChild(panel);
    }

    /* A signed-in account on another account type's page.
     *
     * This used to be a bounce to auth.html with error=unauthorized, which paints a sign-in form
     * in front of somebody who is already signed in. Every such person reads that as being logged
     * out, and a head administrator reported the console as unreachable because of it. The session
     * is not the problem, so nothing here clears it: the page says which workspace it is, which
     * account they hold, and offers the one press that reaches their own. */
    function showWrongWorkspace(user) {
        guardAnswer = { allows: false };
        const style = document.createElement('style');
        style.id = 'hyt-wrong-workspace-style';
        style.textContent = cardStyle('hyt-wrong-workspace');
        (document.head || html).appendChild(style);

        const inPages = /\/pages\//.test(window.location.pathname);
        const prefix = inPages ? '' : 'pages/';
        /* One press to the workspace the account holds is the point of this card, but a card alone
           on a bare page with one button is a dead end for a reader who does not want that
           workspace right now, so the way back to the site sits beside it. */
        const back = inPages ? '../index.html' : 'index.html';
        const apiQuery = (function () {
            try {
                const q = new URLSearchParams(window.location.search).get('api');
                return q ? '?api=' + encodeURIComponent(q) : '';
            } catch (err) { return ''; }
        })();

        const role = String((user && user.role) || '').toLowerCase();
        /* Four roles, not three. A provider is not a student: before this the map sent every role
           that was not admin or employer to the student dashboard and called it a student, so a
           provider who reached a student page was told they were a student and offered a button to
           the page they had just been refused. */
        const ROLE_HOME = {
            admin: { href: prefix + 'admin.html', label: 'Open the admin console' },
            employer: { href: prefix + 'employer.html', label: 'Open the employer workspace' },
            provider: { href: prefix + 'provider.html', label: 'Open your provider page' },
            student: { href: prefix + 'student.html', label: 'Open your dashboard' }
        };
        const ROLE_NOUN = {
            admin: 'an administrator',
            employer: 'an employer',
            provider: 'a provider',
            student: 'a student'
        };
        const home = ROLE_HOME[role] || ROLE_HOME.student;
        const held = ROLE_NOUN[role] || 'a student';
        const needs = allowedRoles.length
            ? allowedRoles.map((r) => ROLE_NOUN[r] || 'a student').join(' or ')
            : 'another account type';

        if (!document.body) {
            document.addEventListener('DOMContentLoaded', function () { showWrongWorkspace(user); }, { once: true });
            return;
        }
        if (document.getElementById('hyt-wrong-workspace')) return;

        const panel = document.createElement('main');
        panel.id = 'hyt-wrong-workspace';
        panel.innerHTML =
            '<div class="hyt-so-card">'
            + '<p class="hyt-so-tag">Signed in, wrong page</p>'
            + '<h1>You are signed in as ' + held + '</h1>'
            + '<p>This page is for ' + needs + '. Your session is still open and nothing has been signed out: the console, your saved items and your account are where you left them.</p>'
            + '<div class="hyt-so-actions">'
            + '<a class="hyt-so-in" href="' + home.href + apiQuery + '">' + home.label + '</a>'
            + '<a class="hyt-so-out" href="' + back + '">Back to the site</a>'
            + '</div></div>';
        document.body.appendChild(panel);
    }

    /* THE PAGE WAITS INSTEAD OF BOUNCING.
     *
     * A session check that does not answer is not a signed-out person. The server said nothing: it
     * did not refuse the token, it did not name a role, and nothing about the session ended. Sending
     * that reader to auth.html paints a sign-in form in front of somebody who is still signed in,
     * which reads as having been logged out for no reason - and it is reachable by a real person,
     * because the check allows itself ten seconds on a connection that may take longer than that for
     * its first call.
     *
     * So the page stays where it is, keeps the session it has, and says what is true: the check has
     * not answered yet. One press asks again immediately, and it asks again on its own after a few
     * seconds, because a reader on a bad line should not have to guess when to press. The page opens
     * the moment the server answers, with the session that answer names - no reload, no second
     * sign-in.
     *
     * Raising the ten seconds is not the alternative. A longer wait is a page that hangs where this
     * one explains itself, and a shorter one bounces more people. */
    const CHECK_AGAIN_MS = 5000;
    const CHECKING_SAY = 'The server has not answered yet, so nothing has been decided about your session and nothing has been signed out. This page opens as soon as the check answers.';
    let checkingCard = null;   /* the one card, kept across attempts so it does not blink */

    function ensureCheckingCard() {
        const shown = document.getElementById('hyt-auth-checking');
        if (shown) { checkingCard = shown; return shown; }
        const style = document.createElement('style');
        style.id = 'hyt-auth-checking-style';
        style.textContent = cardStyle('hyt-auth-checking');
        (document.head || html).appendChild(style);

        const panel = document.createElement('main');
        panel.id = 'hyt-auth-checking';
        panel.innerHTML =
            '<div class="hyt-so-card">'
            + '<p class="hyt-so-tag">Still checking</p>'
            + '<h1>Still checking your session</h1>'
            + '<p class="hyt-checking-say">' + CHECKING_SAY + '</p>'
            + '<div class="hyt-so-actions">'
            + '<button type="button" class="hyt-so-in" id="hyt-checking-again">Check again now</button>'
            + '</div></div>';
        const button = panel.querySelector('#hyt-checking-again');
        if (button) {
            button.addEventListener('click', function () {
                panel.dispatchEvent(new CustomEvent('hyt-check-again'));
            });
        }
        document.body.appendChild(panel);
        checkingCard = panel;
        return panel;
    }

    /* Resolves when the reader presses, or when the clock says the server has had long enough to be
       asked again. The card stays up through both, so the page never falls back to the empty
       document the guard's own pending rule leaves behind it. */
    function waitToCheckAgain() {
        return new Promise((resolve) => {
            let card = null;
            let timer = null;
            let settled = false;
            const again = function () {
                if (settled) return;
                settled = true;
                if (timer) clearTimeout(timer);
                if (card) card.removeEventListener('hyt-check-again', again);
                resolve();
            };
            const paint = function () {
                card = ensureCheckingCard();
                card.addEventListener('hyt-check-again', again);
                timer = setTimeout(again, CHECK_AGAIN_MS);
            };
            /* this script sits in <head>, so the body may not exist yet */
            if (!document.body) {
                document.addEventListener('DOMContentLoaded', paint, { once: true });
                return;
            }
            paint();
        });
    }

    /* A press has to look like something happened: the next attempt can take the same ten seconds the
       last one did, and a button that does nothing visible for that long reads as broken. */
    function sayCheckingAgain() {
        if (!checkingCard) return;
        const say = checkingCard.querySelector('.hyt-checking-say');
        if (say) say.textContent = 'Asking the server again...';
        const button = checkingCard.querySelector('#hyt-checking-again');
        if (button) button.disabled = true;
    }

    function clearCheckingCard() {
        const panel = document.getElementById('hyt-auth-checking');
        if (panel) panel.remove();
        const style = document.getElementById('hyt-auth-checking-style');
        if (style) style.remove();
        checkingCard = null;
    }

    /* The stored token, when the API would accept it. "simulated-token-*" is the static build's
       client-side session and the server refuses it by design (backend/middleware/auth.js), so it
       counts as no token at all: sending it is what made a signed-in page answer 401 everywhere. */
    function usableStoredToken(api) {
        const token = api && typeof api.getToken === 'function' ? api.getToken() : '';
        return !!token && !String(token).startsWith('simulated-token-');
    }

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
            if (rendersWithoutServer && hasHadAnAccount()) { showSignedOut(surfaceName); return null; }
            revealPage();
            if (rendersWithoutServer) {
                window.HYT_READ_ONLY = true;
                /* No server behind the page - but this browser may still be able to keep an account
                   (local-api.js), and the line has to follow what the page can actually do. With a
                   demo session possible the writes are off because nobody has signed in yet, and
                   saying the product has no accounts at all claims less than the page does; with no
                   session possible the read-only line is the true one and stays. The admin console
                   says its own sentence beside its figures, so the strip is not drawn there at all. */
                const demoPossible = !!(window.HYT_LOCAL_API
                    && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
                if (window.HYT_API_REQUIRED && surfaceName !== 'The admin console') {
                    window.HYT_API_REQUIRED.readOnly(demoPossible ? 'demo' : '');
                }
                document.dispatchEvent(new CustomEvent('hyt:read-only', { detail: { surface: surfaceName } }));
                return null;
            }
            if (window.HYT_API_REQUIRED) window.HYT_API_REQUIRED.gate(surfaceName);
            return null;
        }

        window.HYT_READ_ONLY = false;

        /* The server's page gate served this document on the session cookie, and that cookie
           carries the same token the API wants. The copy this browser stores can be missing or
           unusable - cleared storage, a simulated-token-* left by the static build, a second tab
           that signed in - and then the page opens and every call answers 401. Ask the server for
           the token behind the cookie before deciding this browser is signed out. */
        if (api && typeof api.reconcileSession === 'function' && !usableStoredToken(api)) {
            try { await api.reconcileSession(); } catch (err) { /* nothing to reconcile */ }
        }

        if (!api || typeof api.me !== 'function' || !usableStoredToken(api)) {
            /* signed out after having had an account: the workspace is not drawn at all */
            if (rendersWithoutServer && hasHadAnAccount()) { showSignedOut(surfaceName); return null; }
            /* No session yet, and this browser can keep one (local-api.js): show the surface as
               the shipped export with its writes off, and one line at the top says to sign in.
               Sending a first-time visitor to a form they did not ask for is worse than showing
               them what the page does; the header's Sign In is one click away and creates the
               demo account. */
            if (rendersWithoutServer && window.HYT_LOCAL_API
                && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active()) {
                window.HYT_READ_ONLY = true;
                /* The admin console says this itself, in its own header beside the figures, so the
                   strip at the top of the same page said it twice. Every other surface keeps the
                   strip, because nothing else on the page says it. */
                if (window.HYT_API_REQUIRED && surfaceName !== 'The admin console') {
                    window.HYT_API_REQUIRED.readOnly('demo');
                }
                document.dispatchEvent(new CustomEvent('hyt:read-only', { detail: { surface: surfaceName } }));
                revealPage();
                return null;
            }
            redirectToAuth('login_required', true);
            return null;
        }

        const meWithTimeout = () => Promise.race([
            api.me(),
            new Promise((resolve, reject) => {
                setTimeout(() => {
                    const timeoutError = new Error('Session verification timed out.');
                    timeoutError.status = 0;
                    reject(timeoutError);
                }, 10000);
            })
        ]);

        /* One ask of the server, and what its answer means: the session it named, an explicit
           refusal, or no answer at all. A refusal is the server saying no; no answer is the server
           saying nothing, and the two are not the same thing to the person reading the page. */
        async function askForSession() {
            try {
                return { user: await meWithTimeout() };
            } catch (err) {
                /* The stored token was refused. The cookie this page was served on may still carry a
                   live session, because the two copies can disagree. Ask once, and only then decide
                   the session is gone. */
                if (err && err.status === 401 && typeof api.reconcileSession === 'function') {
                    const recovered = await api.reconcileSession().catch(() => false);
                    if (recovered) {
                        try { return { user: await meWithTimeout() }; } catch (retryErr) { err = retryErr; }
                    }
                }
                if (err && err.status === 401) return { refused: true };
                return { unanswered: err };
            }
        }

        let user;
        for (;;) {
            const answer = await askForSession();
            if (answer.user) { user = answer.user; break; }
            /* The one bounce that is still a bounce: the server said this browser has no session,
               so there is no session, and a role read out of local storage would be a page shown to
               nobody's account. */
            if (answer.refused) { redirectToAuth('session_expired', true); return null; }
            /* The server did not answer - the ten seconds passed, the connection dropped, the
               request errored - and that is not a refusal. The page keeps its session, says it is
               still checking, and asks again on a press or on its own clock. */
            sayCheckingAgain();
            await waitToCheckAgain();
        }
        clearCheckingCard();

        const role = user && user.role ? String(user.role).toLowerCase() : '';
        if (!user) {
            redirectToAuth('login_required', true);
            return null;
        }
        if (!allowedRoles.includes(role)) {
            /* Signed in, on a page for another account type: no bounce, no sign-in form. */
            showWrongWorkspace(user);
            return null;
        }

        window.HYT_SESSION = user;
        revealPage();
        document.dispatchEvent(new CustomEvent('hyt:session-ready', { detail: user }));
        return user;
    }

    /* A throw inside the guard used to end as "no session" with nothing anywhere to say why: a card
       that failed to render looked exactly like a page that had decided the reader was signed out.
       One line, naming the guard, so the next person to break this reads the reason in the console
       instead of watching a page stay blank. No stack: the message is what matters here. */
    const ready = enforceGuard().catch(function (err) {
        if (window.console && typeof window.console.warn === 'function') {
            window.console.warn('[hyt-guard] the page guard failed, and the page was treated as having no session:', err && err.message ? err.message : err);
        }
        return null;
    });
    guardRead = ready;
    window.HYT_AUTH_READY = ready;
    window.HYTGuard = {
        ready,
        getSession: () => window.HYT_SESSION || null
    };
})();
