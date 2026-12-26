/**
 * HuntYourTrack - Authentication and Multi-Role Management Logic
 * Supports Student, Employer, and Administrator onboarding & RBAC session management.
 */

const DEPARTMENT_MAP = {
    computers: [
        { val: "cs", label: "Computer Science (CS)" },
        { val: "ai", label: "Artificial Intelligence (AI)" },
        { val: "is", label: "Information Systems (IS)" },
        { val: "it", label: "Information Technology (IT)" },
        { val: "cyber", label: "Cybersecurity" }
    ],
    engineering: [
        { val: "cce", label: "Computer & Control Engineering" },
        { val: "comm", label: "Electronics & Communications" },
        { val: "mecha", label: "Mechatronics Engineering" }
    ],
    commerce: [
        { val: "mis", label: "Management Info Systems (MIS)" },
        { val: "fintech", label: "Financial Technology (FinTech)" },
        { val: "analytics", label: "Business Analytics" }
    ],
    law: [
        { val: "cyberlaw", label: "Digital Law & Cybercrime Regulation" },
        { val: "techip", label: "Tech & AI Intellectual Property" }
    ],
    other: [
        { val: "general", label: "General Track / Self-Learner" }
    ]
};

function getSavedEmails() {
    try {
        const raw = localStorage.getItem('hyt_saved_emails');
        return raw ? JSON.parse(raw) : [];
    } catch (e) {
        return [];
    }
}

function saveEmail(email) {
    if (!email) return;
    try {
        let list = getSavedEmails();
        list = [email, ...list.filter(e => e.toLowerCase() !== email.toLowerCase())].slice(0, 5);
        localStorage.setItem('hyt_saved_emails', JSON.stringify(list));
    } catch (e) {}
}

function fillSavedEmail(email) {
    const emailInput = document.getElementById('login-email');
    if (emailInput) {
        emailInput.value = email;
        const passInput = document.getElementById('login-password');
        if (passInput) passInput.focus();
    }
}
window.fillSavedEmail = fillSavedEmail;

function renderSavedEmailsPicker() {
    const list = getSavedEmails();
    const datalist = document.getElementById('saved-emails-list');
    if (datalist) {
        datalist.innerHTML = list.map(e => `<option value="${e}"></option>`).join('');
    }

    const container = document.getElementById('saved-accounts-container');
    if (container) {
        if (list.length === 0) {
            container.style.display = 'none';
            return;
        }
        container.style.display = 'block';
        container.innerHTML = `
            <div style="font-size: 0.78rem; font-weight: 600; color: var(--color-muted-foreground); margin-bottom: 0.4rem;">
                Saved Accounts:
            </div>
            <div style="display: flex; gap: 0.4rem; flex-wrap: wrap;">
                ${list.map(e => `
                    <button type="button" class="tag-pill" style="font-size: 0.75rem; cursor: pointer; padding: 0.25rem 0.65rem; min-height: 44px; display: inline-flex; align-items: center; border: 1px solid var(--color-border); background: var(--color-muted); color: var(--color-foreground); border-radius: 999px;" onclick="window.fillSavedEmail('${e}')">
                        ${e}
                    </button>
                `).join('')}
            </div>
        `;
    }
}
window.renderSavedEmailsPicker = renderSavedEmailsPicker;

function updateDepartmentOptions(facultyKey) {
    const deptSelect = document.getElementById('signup-dept');
    if (!deptSelect) return;

    // no faculty chosen is a real answer: the department waits, it is not invented
    if (!facultyKey) {
        deptSelect.innerHTML = '<option value="">Not now</option>';
        deptSelect.value = '';
        return;
    }

    const list = DEPARTMENT_MAP[facultyKey] || DEPARTMENT_MAP.computers;

    deptSelect.innerHTML = '<option value="">Not now</option>' + list.map(item => {
        return `<option value="${item.val}">${item.label}</option>`;
    }).join('');
}
window.updateDepartmentOptions = updateDepartmentOptions;

/* The card's two faces.
 *
 * One card, two faces, and one shape between them: the blue panel is the left half with a curved
 * inner edge at sign-in and the right half with the curve on its other side at create-account.
 * Switching runs a sweep - the panel goes over the whole card and settles on the far side - and
 * the form it is covering changes sides while it is covered, so the card morphs instead of two
 * screens cross-fading.
 *
 * What the person sees is the same flow as before this card: the same two tabs, the same fields,
 * the same sentences. Only the surface and the transition between the two faces changed.
 */

/* The card's own clock, read from the stylesheet rather than typed again here: --auth-sweep-cover
 * is the point in the sweep where the panel is over the whole card, which is the only moment the
 * form may be moved without being seen doing it. */
function authSweepTiming(card) {
    const fallback = { duration: 660, cover: 0.46 };
    if (!card || !window.getComputedStyle) return fallback;
    const style = window.getComputedStyle(card);
    const duration = parseFloat(style.getPropertyValue('--auth-sweep-duration'));
    const cover = parseFloat(style.getPropertyValue('--auth-sweep-cover'));
    return {
        duration: isFinite(duration) && duration > 0 ? duration : fallback.duration,
        cover: isFinite(cover) && cover > 0 && cover < 100 ? cover / 100 : fallback.cover
    };
}

function authPrefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* Puts the card on a face: the tab state, the form that is showing, the heading over it and the
 * greeting on the panel. It does no animating, so it is also what runs when the sweep is skipped
 * (reduced motion) or already finished. */
function setAuthFace(mode) {
    const loginForm = document.getElementById('login-form');
    const signupForm = document.getElementById('signup-form');
    const btnLogin = document.getElementById('btn-login');
    const btnSignup = document.getElementById('btn-signup');
    const title = document.getElementById('form-title');
    const subtitle = document.getElementById('form-subtitle');
    const card = document.getElementById('auth-card');

    const signup = mode === 'signup';
    if (card) card.setAttribute('data-face', signup ? 'signup' : 'signin');

    if (loginForm) loginForm.classList.toggle('form-hidden', signup);
    if (signupForm) signupForm.classList.toggle('form-hidden', !signup);
    if (btnLogin) {
        btnLogin.classList.toggle('active', !signup);
        btnLogin.setAttribute('aria-selected', signup ? 'false' : 'true');
    }
    if (btnSignup) {
        btnSignup.classList.toggle('active', signup);
        btnSignup.setAttribute('aria-selected', signup ? 'true' : 'false');
    }

    if (title) title.textContent = signup ? 'Create Account' : 'Sign In';
    if (subtitle) {
        subtitle.textContent = signup
            ? 'Name, email and password. Faculty and department are optional, and you can add them later.'
            : '';
    }
}

let authSweepTimers = [];
let authSweepRunning = false;
let authSweepPending = null;

function stopAuthSweep(card) {
    authSweepTimers.forEach((id) => clearTimeout(id));
    authSweepTimers = [];
    authSweepRunning = false;
    if (card) card.classList.remove('is-sweeping', 'sweep-to-signup', 'sweep-to-signin');
}

function startAuthSweep(card, next) {
    const timing = authSweepTiming(card);
    authSweepRunning = true;
    authSweepTimers = [];
    card.classList.remove('sweep-to-signup', 'sweep-to-signin');
    card.classList.add('is-sweeping', 'sweep-to-' + next);

    /* Under the cover: the form changes sides and the greeting changes with it. This is the same
       moment in the keyframes as --auth-sweep-cover, so the card is blue edge to edge here. */
    authSweepTimers.push(setTimeout(() => setAuthFace(next), timing.duration * timing.cover));

    const finish = () => {
        stopAuthSweep(card);
        /* A press that came in while the panel was moving is answered now, from the face the
           card has actually landed on. */
        const queued = authSweepPending;
        authSweepPending = null;
        if (queued) switchAuthTab(queued);
    };
    const sweep = document.getElementById('auth-sweep');
    if (sweep && typeof sweep.addEventListener === 'function') {
        sweep.addEventListener('animationend', finish, { once: true });
    }
    /* animationend does not fire when the element is not being rendered, so the class comes off on
       a timer as well. Both paths land on the same resting state, and the guard keeps the second
       one from finishing the sweep twice. */
    authSweepTimers.push(setTimeout(() => { if (authSweepRunning) finish(); }, timing.duration + 400));
}

function switchAuthTab(mode) {
    const card = document.getElementById('auth-card');
    const status = document.getElementById('auth-status');
    const next = mode === 'signup' ? 'signup' : 'signin';
    const current = card ? (card.getAttribute('data-face') || 'signin') : next;

    if (status) status.textContent = '';

    /* No card, or the card is already on this face: nothing to sweep, and nothing to wait for. */
    if (!card || current === next) {
        stopAuthSweep(card);
        authSweepPending = null;
        setAuthFace(next);
        return;
    }

    /* A press while the panel is already moving is queued, not restarted: restarting would take
       the shape back to its starting corner for a frame, and that is the one thing this card must
       not do. The last press wins once the card has landed. */
    if (authSweepRunning) {
        authSweepPending = mode;
        return;
    }

    /* Reduced motion: the two faces are still the same card, the change is just not animated. */
    if (authPrefersReducedMotion()) {
        stopAuthSweep(card);
        setAuthFace(next);
        return;
    }

    startAuthSweep(card, next);
}
window.switchAuthTab = switchAuthTab;

function togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    btn.innerHTML = isPassword ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" x2="22" y1="2" y2="22"/></svg>' : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    btn.setAttribute('aria-pressed', isPassword ? 'true' : 'false');
}
window.togglePasswordVisibility = togglePasswordVisibility;

const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_REDIRECTS = {
    student: 'student.html',
    employer: 'employer.html',
    admin: 'admin.html',
    /* A provider signs in to its own page. Which provider that is comes from the session, not from
       this address: pages/provider.html reads the account's provider and refuses a page that names
       a different one, so this target cannot be pointed at somebody else's provider by a link. */
    provider: 'provider.html'
};
/* The codes that explain why the card opened rather than report something that went wrong.
 * Nothing the person did failed: the sentence is the reassurance that they are in the right
 * place and will not lose the page they were reading. Red is this product's colour for a
 * failure - a wrong password, a refused action - so these two are drawn in the muted colour
 * instead. Every other code keeps the error colour it had. */
const AUTH_NOTICE_CODES = new Set(['login_required', 'save_requires_account']);
const AUTH_ERROR_MESSAGES = {
    session_expired: 'Your session has expired. Please sign in again.',
    login_required: 'Please sign in to continue.',
    /* A control whose whole job is to put something on the account says so: "please sign in to
       continue" would leave a person guessing what they were in the middle of. */
    save_requires_account: 'Sign in to save this to your account. You will come back to this page.',
    /* A person reaches this only after the page guard found a real session with the wrong
     * role, so telling them to sign in is not true: they are signed in. */
    unauthorized: 'You are signed in, but that page belongs to a different kind of account. Sign in with the right account to open it.',
    /* guard.js bounces a signed-in person who opened another role's page with error=forbidden, and
     * this sentence is the one they read. Saying "sign in" to someone who is signed in is not true;
     * the honest line names what happened and what will open the page. */
    forbidden: 'You are signed in, but that page belongs to a different kind of account. Sign in with the right account to open it.',
    auth_unavailable: 'Unable to verify your session. Please sign in again.'
};
/* Every page a sign-in may come back to. The card is opened from provider.html, providers.html,
 * jobs.html and roadmap.html as well, and a name missing from this list is a person sent to the
 * dashboard instead of back to the page they were reading: that is how a sign-in from a provider
 * page lost the provider. The rule that an unknown name falls back to the role's home is held by
 * tests/auth-security-test.js. */
const KNOWN_REDIRECT_PAGES = new Set([
    'student.html',
    'employer.html',
    'admin.html',
    'courses.html',
    'internships.html',
    'jobs.html',
    'search.html',
    'details.html',
    'provider.html',
    'providers.html',
    'explore.html',
    'roadmap.html',
    'onboarding.html',
    'splash.html',
    'index.html'
]);
/* The pages that carry no role rule: anyone signed in may be sent back to them. The role pages
 * above are the ones that do, so they are listed per role and nowhere else. */
const PUBLIC_PAGES = [
    'courses.html',
    'internships.html',
    'jobs.html',
    'search.html',
    'details.html',
    'provider.html',
    'providers.html',
    'explore.html',
    'roadmap.html',
    'splash.html',
    'index.html'
];
const ROLE_ALLOWED_PAGES = {
    student: new Set(PUBLIC_PAGES.concat(['student.html', 'onboarding.html'])),
    employer: new Set(PUBLIC_PAGES.concat(['employer.html'])),
    admin: new Set(PUBLIC_PAGES.concat(['admin.html', 'student.html', 'employer.html', 'onboarding.html'])),
    /* A provider keeps the public pages - it is a reader of the catalog like anyone else - and its
       own page, which is also the public page, read as the account that owns it. */
    provider: new Set(PUBLIC_PAGES.concat(['provider.html']))
};
let authRequestInFlight = false;

function apiIsOff() {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function') {
        return window.HYT_API_REQUIRED.off();
    }
    return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
}

function apiOffMessage(what) {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function') {
        return window.HYT_API_REQUIRED.message(what);
    }
    return what + ' is not available here. Nothing was sent or saved.'
}

function setAuthStatus(message, state) {
    const status = document.getElementById('auth-status');
    if (!status) return;
    status.textContent = message || '';
    status.classList.remove('error', 'success', 'notice');
    if (state === 'error' || state === 'success' || state === 'notice') status.classList.add(state);
    /* The phone dock floats over the bottom of the page, so a long message can end up behind it.
       The panel carries the dock's reserve; this scrolls the line into the space above it. */
    if (!message) return;
    const reserve = window.matchMedia('(max-width: 850px)').matches ? 84 : 0;
    const hidden = status.getBoundingClientRect().bottom - (window.innerHeight - reserve);
    if (hidden > 0) window.scrollBy(0, hidden + 8);
}

function setFormBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
    if (busy) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
}

function validateCredentials(email, password) {
    if (!AUTH_EMAIL_PATTERN.test(email)) return 'Please enter a valid email address.';
    if (!password || password.length < 8) return 'Password must be at least 8 characters.';
    return '';
}

function getSafeRedirectTarget(fallback, role) {
    const defaultTarget = fallback || (role && ROLE_REDIRECTS[role]) || ROLE_REDIRECTS.student;
    const target = new URLSearchParams(window.location.search).get('redirect');
    if (!target) return defaultTarget;

    const trimmed = target.trim();
    if (!trimmed) return defaultTarget;
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return defaultTarget;
    if (trimmed.startsWith('//') || trimmed.startsWith('\\\\')) return defaultTarget;
    if (/[\u0000-\u001f\u007f]/.test(trimmed)) return defaultTarget;

    try {
        const resolved = new URL(trimmed, window.location.href);
        if (resolved.origin !== window.location.origin) return defaultTarget;

        const pathname = resolved.pathname;
        const fileName = pathname.split('/').pop().toLowerCase();
        if (!fileName || fileName === 'auth' || fileName === 'auth.html') return defaultTarget;

        const normalizedName = fileName.endsWith('.html') ? fileName : `${fileName}.html`;

        // Strict destination whitelist enforcement
        if (!KNOWN_REDIRECT_PAGES.has(normalizedName)) return defaultTarget;

        // Enforce role-based access authorization to avoid cross-role redirect loops
        const userRole = role && ROLE_ALLOWED_PAGES[role] ? role : 'student';
        const allowedPages = ROLE_ALLOWED_PAGES[userRole];
        if (!allowedPages.has(normalizedName)) return defaultTarget;

        // Resolve root landing page path correctly from pages/ subfolder
        if (normalizedName === 'index.html') {
            return `../index.html${resolved.search}${resolved.hash}`;
        }

        return `${normalizedName}${resolved.search}${resolved.hash}`;
    } catch (err) {
        return defaultTarget;
    }
}

function redirectAfterAuth(role) {
    if (window.HYT_AUTH_EMBED) {
        /* The card is a frame on the page the person was reading, so the answer carries the page
           they came from as well as their role: the frame cannot navigate the page around it, and
           the dashboard is the wrong place to land after signing in from a course. The target is
           the same validated one the standalone page navigates to, so a page this role cannot open
           still falls back to that role's home. */
        window.parent.postMessage({
            type: 'hyt-auth-done',
            role: String(role || 'student'),
            target: getSafeRedirectTarget(null, role)
        }, window.location.origin);
        return;
    }
    const fallback = ROLE_REDIRECTS[role] || ROLE_REDIRECTS.student;
    window.HYT_NAV.go(getSafeRedirectTarget(fallback, role));
}

/* Forgot password, inside the card. The panel asks the server for a link; the server answers
 * the same way for every address, so this sentence is the whole answer and it never says
 * whether the account exists. The link itself is opened on pages/reset.html, standalone,
 * because a link arriving by email has no card around it. */

/* The sentence above the field, and it has to be true of the build it is running in. A build with
 * a mail transport emails the link; a build without one cannot send anything at all. The page
 * ships a sentence that is true of both and this replaces it with the exact one once the server
 * has said which build this is, so a reader who never gets that answer still reads something
 * true. The old sentence named "the full site", which told the person standing on this site that
 * this site would not send a link - and it was wrong wherever a transport was configured. */
var forgotMailStatus; /* undefined: not asked yet, null: asked and unanswered, else {configured} */

function applyForgotLede(status) {
    var lede = document.getElementById('forgot-lede');
    if (!lede || !status || typeof status.configured !== 'boolean') return;
    lede.textContent = status.configured
        ? 'Enter the address you signed up with. If it has an account, we email it a link that lets you set a new password.'
        : 'Enter the address you signed up with. Email is not configured in this build, so the reset link is shown on this page instead of being sent.';
}

async function readForgotLede() {
    if (forgotMailStatus) { applyForgotLede(forgotMailStatus); return; }
    var api = window.HYT_API;
    if (!api || typeof api.mailStatus !== 'function') return;
    var status = await api.mailStatus();
    /* Only a real answer is kept: a read that failed is asked again the next time the panel opens
       rather than frozen into the wrong sentence for the rest of the visit. */
    if (status) forgotMailStatus = status;
    applyForgotLede(status);
}

function showForgotPanel() {
    const panel = document.getElementById('forgot-panel');
    if (!panel) return;
    const emailInput = document.getElementById('login-email');
    const forgotEmail = document.getElementById('forgot-email');
    /* The sign-in line goes when this panel opens. A failed sign-in leaves "Invalid email or
       password." under the card, and with the reset panel open above it a reader takes that
       sentence for the reset's own answer. The reset has not been asked for yet, and when it has
       been, its answer is the line inside this panel. */
    setAuthStatus('', '');
    if (forgotEmail && emailInput && !forgotEmail.value) forgotEmail.value = emailInput.value || '';
    panel.hidden = false;
    setForgotStatus('', '');
    readForgotLede();
    if (forgotEmail) { try { forgotEmail.focus(); } catch (err) {} }
}

function hideForgotPanel() {
    const panel = document.getElementById('forgot-panel');
    if (panel) panel.hidden = true;
    setForgotStatus('', '');
    showForgotLink('');
}

function setForgotStatus(message, state) {
    const status = document.getElementById('forgot-status');
    if (!status) return;
    status.textContent = message || '';
    status.className = 'auth-status-line' + (state ? ' ' + state : '');
}

/* The reset link, shown on the build that cannot email it. Empty hides the line again, so a link
 * from a previous request never sits under a newer sentence. */
function showForgotLink(url) {
    const box = document.getElementById('forgot-dev-link');
    if (!box) return;
    box.textContent = '';
    if (!url) { box.hidden = true; return; }
    const anchor = document.createElement('a');
    anchor.href = url;
    /* The card is a frame over the page the person was reading; a reset page belongs in the tab,
       not in the frame, so the link leaves the overlay the same way a signed-in navigation does. */
    anchor.target = '_top';
    anchor.rel = 'noopener';
    anchor.textContent = url;
    box.appendChild(anchor);
    box.hidden = false;
}

/* The answer to a reset request, in words the build can stand behind.
 *
 * A build with a transport has handed the message over, and says only that. A build with the
 * development transport has sent nothing at all - the link is on the server log, where the person
 * asking cannot read it - so it says that plainly and shows the link it minted, which is the only
 * way the flow can be finished without an inbox. `emailConfigured` comes from the transport the
 * server is really running; an answer without it (an older server, the browser-only demo) keeps
 * the sentence the card has always used. */
function showForgotAnswer(result) {
    const body = result || {};
    if (body.emailConfigured === false) {
        if (typeof body.devResetUrl === 'string' && body.devResetUrl) {
            setForgotStatus('Email is not configured in this build, so no message was sent. The reset link is below; it works once.', 'notice');
            showForgotLink(body.devResetUrl);
            return;
        }
        setForgotStatus(body.linkUnavailable
            ? 'Email is not configured in this build, so no message was sent, and this server has no public address to build a reset link from.'
            : 'Email is not configured in this build, so no message was sent. No reset link was made, because no account here uses that address.',
        'notice');
        showForgotLink('');
        return;
    }
    setForgotStatus('If that address has an account, a reset link is on its way. The link works once and expires in 30 minutes.', 'success');
    showForgotLink('');
}

async function handleForgotSubmit() {
    const emailInput = document.getElementById('forgot-email');
    const button = document.getElementById('forgot-send-btn');
    const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
    if (!email || email.indexOf('@') < 1) {
        setForgotStatus('Enter the email address for the account.', 'error');
        return;
    }
    if (apiIsOff()) {
        const offMessage = apiOffMessage('Sending a reset link');
        setForgotStatus(offMessage, 'error');
        return;
    }
    const api = window.HYT_API;
    if (!api || typeof api.requestPasswordReset !== 'function') {
        setForgotStatus('Authentication service is unavailable. Please reload the page.', 'error');
        return;
    }
    setFormBusy(button, true);
    setForgotStatus('Sending...', '');
    try {
        const answer = await api.requestPasswordReset(email);
        showForgotAnswer(answer);
    } catch (error) {
        const message = error && error.message ? error.message : 'The link could not be sent. Please try again.';
        setForgotStatus(message, 'error');
    } finally {
        setFormBusy(button, false);
    }
}

/* The base this page was pointed at, carried onto the page the sign-in hands the visitor.
 * Every destination here is a bare filename, so without this the landing page is opened
 * with the API off and an account surface answers with the static-preview gate. */

/* His words of 22 December: sign-in submits an email with no password, and the route answers a
   400 that reads like a validation fault rather than "you did not fill the second box". The field
   is on the page - measured at seven widths from 390 to 1440, present, visible and 44px tall - but
   it has no visible edge on the light card (a 1px border at 8% ink), so it reads as empty space and
   is easy to leave blank. Two guards: the button stays disabled until both fields have something in
   them, and a submit that still arrives empty says which box is empty instead of posting. */
function syncLoginSubmitState() {
    const emailInput = document.getElementById('login-email');
    const passwordInput = document.getElementById('login-password');
    const submitButton = document.getElementById('login-submit-btn');
    if (!submitButton) return;
    const ready = !!(emailInput && emailInput.value.trim()) && !!(passwordInput && passwordInput.value);
    submitButton.disabled = !ready;
    submitButton.setAttribute('aria-disabled', ready ? 'false' : 'true');
    submitButton.title = ready ? '' : 'Enter your email and your password first.';
}
window.syncLoginSubmitState = syncLoginSubmitState;

/* One short line for a refused sign-in, and nothing about seeds, scripts or environment variables.
 *
 * The card used to print the server's own paragraph - the demo seats this database does not have,
 * the command that creates an administrator - in red above the form. That is developer text on the
 * front door of a demo. Outside production the server says which of the two refusals this was, so
 * the line can be exact ("No account with that email address.") without a public page telling
 * anybody which addresses exist; in production the sentence stays the generic one.
 *
 * The exact branches below are full mode's, and non-production only. Lite mode sends no `detail`
 * (backend/lite/routes.js refuses with the code alone), so on the demo it always prints the generic
 * line - and that is by design, not a gap: "No account with that email address." answers whether an
 * address is registered, which is account enumeration. Do not teach lite to say it. */
function signInFailureLine(error) {
    const code = error && error.code;
    const detail = error && error.detail;
    if (code === 'AUTH_NO_ACCOUNTS') return 'No accounts in this database yet.';
    if (code === 'AUTH_BAD_CREDENTIALS') {
        if (detail === 'no-account') return 'No account with that email address.';
        if (detail === 'wrong-password') return 'That password is not right.';
        return 'Email or password is not correct.';
    }
    const message = error && error.message ? String(error.message) : '';
    return message || 'Sign in failed. Please try again.';
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    if (authRequestInFlight) return;

    const emailInput = document.getElementById('login-email');
    const passwordInput = document.getElementById('login-password');
    const submitButton = document.getElementById('login-submit-btn');
    const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
    const password = passwordInput ? passwordInput.value : '';

    if (!email || !password) {
        setAuthStatus(!email ? 'Enter your email address to sign in.' : 'Enter your password to sign in.', 'error');
        const empty = !email ? emailInput : passwordInput;
        if (empty && empty.focus) empty.focus();
        syncLoginSubmitState();
        return;
    }

    const validationError = validateCredentials(email, password);
    if (validationError) {
        setAuthStatus(validationError, 'error');
        return;
    }

    if (apiIsOff()) {
        const offMessage = apiOffMessage('Signing in');
        setAuthStatus(offMessage, 'error');
        return;
    }

    const api = window.HYT_API;
    if (!api) {
        const unavailableMessage = 'Authentication service is unavailable. Please reload the page.';
        setAuthStatus(unavailableMessage, 'error');
        return;
    }

    authRequestInFlight = true;
    setFormBusy(submitButton, true);
    setAuthStatus('Signing in...', '');

    try {
        const user = await api.login(email, password);
        const role = user && user.role;
        if (!role || !ROLE_REDIRECTS[role]) {
            throw new Error('Your account role is not supported.');
        }
        saveEmail(email);
        setAuthStatus('Signed in successfully. Redirecting...', 'success');
        /* His call of 22 December, from the measurement: this pause was 600ms on every sign-in. It
           is not a wait and it is not there to be read - the destination is the confirmation, and
           it arrives on a page carrying the person's own name. The line above is the announcement:
           it is written into #auth-status, which is role="status" aria-live="polite" - written where
           assistive tech announces it. The stay is 150ms. Measured from the click: navigation at a
           470ms median against 952ms at 600ms, and nothing else in the path moved. Do not lengthen
           it back. */
        setTimeout(() => redirectAfterAuth(role), 150);
    } catch (error) {
        setAuthStatus(signInFailureLine(error), 'error');
    } finally {
        authRequestInFlight = false;
        setFormBusy(submitButton, false);
    }
}
window.handleLoginSubmit = handleLoginSubmit;

/* The button follows the two boxes: disabled while either is empty, enabled the moment both have
   something in them. Wired on input so it answers as the person types, and once on load for a page
   that arrives with a saved email already filled in. */
document.addEventListener('DOMContentLoaded', function () {
    ['login-email', 'login-password'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('input', syncLoginSubmitState);
    });
    syncLoginSubmitState();
});

/* The level the person picked at sign-up is an answer the first-run flow would otherwise ask for
   again. It is written where the flow reads its draft, keyed the way the flow keys it, so the flow
   opens with it already known and the person can change it there. */
function rememberLevel(level, email) {
    try {
        const key = 'hyt.onboarding.answers.' + String(email || 'guest').toLowerCase();
        const raw = window.localStorage.getItem(key);
        const doc = raw ? (JSON.parse(raw) || {}) : {};
        doc.level = level;
        doc.levelFrom = 'signup';
        window.localStorage.setItem(key, JSON.stringify(doc));
    } catch (e) { /* private mode: the flow simply asks */ }
}

async function handleSignupSubmit(e) {
    e.preventDefault();
    if (authRequestInFlight) return;

    const nameInput = document.getElementById('signup-name');
    const emailInput = document.getElementById('signup-email');
    const passwordInput = document.getElementById('signup-password');
    const passwordConfirmInput = document.getElementById('signup-password-confirm');
    const levelSelect = document.getElementById('signup-level');
    const roleSelect = document.getElementById('signup-role');
    const submitButton = document.getElementById('signup-submit-btn');

    const name = (nameInput ? nameInput.value : '').trim();
    const email = (emailInput ? emailInput.value : '').trim().toLowerCase();
    const password = passwordInput ? passwordInput.value : '';
    const passwordConfirm = passwordConfirmInput ? passwordConfirmInput.value : '';
    const level = levelSelect ? levelSelect.value : '';
    const role = roleSelect ? roleSelect.value : 'student';

    if (!name || name.length > 120) {
        const nameError = 'Please enter your full name (max 120 characters).';
        setAuthStatus(nameError, 'error');
        return;
    }

    const validationError = validateCredentials(email, password);
    if (validationError) {
        setAuthStatus(validationError, 'error');
        return;
    }

    /* The password is typed twice, and the page says so when the two do not agree rather than
       creating an account with a password the person does not think they chose. */
    if (passwordConfirm !== password) {
        setAuthStatus('The two passwords do not match. Type the same one in both boxes.', 'error');
        if (passwordConfirmInput) passwordConfirmInput.focus();
        return;
    }

    if (role !== 'student' && role !== 'employer') {
        const roleError = 'Admin and provider accounts are provisioned by the platform and cannot be self-registered.';
        setAuthStatus(roleError, 'error');
        return;
    }

    if (apiIsOff()) {
        const offMessage = apiOffMessage('Creating an account');
        setAuthStatus(offMessage, 'error');
        return;
    }

    const api = window.HYT_API;
    if (!api) {
        const unavailableMessage = 'Authentication service is unavailable. Please reload the page.';
        setAuthStatus(unavailableMessage, 'error');
        return;
    }

    authRequestInFlight = true;
    setFormBusy(submitButton, true);
    setAuthStatus('Creating your account...', '');

    try {
        /* No faculty and no department: not every student is in a college, and the account no
           longer asks. The level he picked travels to the first-run flow instead. */
        const user = await api.register({ name, email, password, role });
        await pushPendingOnboarding();
        /* The CV a student dropped on the wizard before this account existed. The file waited in
           this browser (js/pending-files.js) because PUT /auth/cv needs a session; now there is one,
           so it goes up and the account reads back the file, the skills and the track from the same
           record the CV page and the profile read. A failed upload puts the file back, so the next
           visit tries again rather than losing the document. */
        await pushPendingCv();
        /* its own entry, its own send, its own failure: neither file can take the other down */
        await pushPendingPhoto();
        const userRole = user && user.role ? user.role : 'student';
        saveEmail(email);
        /* A new account holds nothing, so there is nothing of theirs to add to it. This tells the
           next page not to offer it: the guest saves card is for someone who saved things before
           they had an account, and it asks them rather than moving anything on its own. */
        try { window.sessionStorage.setItem('hyt_just_signed_up', '1'); } catch (e) { /* private mode */ }
        /* A brand-new student's account holds nothing, and the first-run flow is what gives it
           something: a track, a course plan from the catalogue and the checkpoints along it. So a
           student lands there rather than on an empty dashboard. A ?redirect= the person asked for
           still wins, and the embedded card still answers the page around it instead of
           navigating it. */
        const askedRedirect = new URLSearchParams(window.location.search).get('redirect');
        const firstRun = (userRole === 'student' && !askedRedirect && !window.HYT_AUTH_EMBED) ? 'onboarding.html' : '';
        /* The account is made, and the page says so in words a person can read before it moves:
           the old line lived for 600ms, which is why he created an account and then went and
           signed in again by hand, believing it had not worked. */
        if (level) rememberLevel(level, email);
        setAuthStatus(firstRun
            ? 'Account created. Taking you to your first questions...'
            : 'Account created. Taking you to your dashboard...', 'success');
        setTimeout(() => { if (firstRun) window.HYT_NAV.go(firstRun); else redirectAfterAuth(userRole); }, 1800);
    } catch (error) {
        const message = error && error.message ? error.message : 'Account creation failed. Please try again.';
        setAuthStatus(message, 'error');
    } finally {
        authRequestInFlight = false;
        setFormBusy(submitButton, false);
    }
}
/* The onboarding wizard is answered before anyone signs in, so its answers wait in this browser
 * under the key catalog-store.js writes (hyt_onboarding_pending_v1). Sign-up is the moment an
 * account exists to own them, so they are sent here, before the redirect that leaves this page.
 * A send that fails keeps the pending copy: student.html retries it on the next visit, and the
 * sign-up itself is never turned into an error by it. */
const PENDING_ONBOARDING_KEY = 'hyt_onboarding_pending_v1';

/* The pending CV, to the account, once there is one. */
async function pushPendingCv() {
    const store = window.HYT_PENDING_FILES;
    if (!store || typeof store.take !== 'function') return null;
    let token = '';
    try {
        token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (error) { token = ''; }
    if (!token) return null;
    const pending = await store.take('cv');
    if (!pending || !pending.blob) return null;
    try {
        const base = String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
        const form = new FormData();
        form.append('file', pending.blob, pending.name || 'cv');
        const res = await fetch(base + '/auth/cv', {
            method: 'PUT',
            headers: { Authorization: 'Bearer ' + token },
            body: form
        });
        if (!res.ok) {
            if (typeof store.save === 'function') store.save('cv', pending.blob);
            return null;
        }
        const body = await res.json();
        return (body && body.cv) || null;
    } catch (error) {
        if (typeof store.save === 'function') store.save('cv', pending.blob);
        return null;
    }
}

/* The photo, made small enough to keep on an account.
 *
 * The account's budget is a data URL under 60,000 characters, stepped down through 160, 128, 96 and
 * 64 pixels until it fits. js/photo-prepare.js owns this now; this copy is here so that this patch
 * lands on a tree that does not carry that module yet, and the follow-up that deletes it lands as
 * soon as photo-prepare.js is on main. Until then: one file, one copy, no other caller.
 */
function preparePhotoForAccount(file) {
    if (!file || !/^image\//.test(file.type)) return Promise.reject(new Error('Choose an image file (PNG, JPG or WebP).'));
    var PHOTO_MAX = 60000;
    function loadImage(src) {
        return new Promise(function (resolve, reject) {
            var img = new Image();
            img.onload = function () { resolve(img); };
            img.onerror = function () { reject(new Error('That image could not be read.')); };
            img.src = src;
        });
    }
    function encode(img, maxDim, quality) {
        var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        return canvas.toDataURL('image/jpeg', quality);
    }
    return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = function () { reject(new Error('That file could not be read.')); };
        reader.readAsDataURL(file);
    }).then(loadImage).then(function (img) {
        var steps = [[160, 0.82], [160, 0.7], [128, 0.72], [128, 0.6], [96, 0.6], [64, 0.55]];
        var account = '';
        for (var i = 0; i < steps.length; i++) {
            account = encode(img, steps[i][0], steps[i][1]);
            if (account.length <= PHOTO_MAX) break;
        }
        if (account.length > PHOTO_MAX) throw new Error('That photo could not be made small enough to save.');
        return { account: account };
    });
}

/* The photo chosen on the wizard, to the account, once there is one.
 *
 * The CV and the photo are taken one at a time, each by name, and each puts back only its own entry
 * when its own send fails: a CV that lands while the photo fails leaves the CV on the account and
 * the photo still waiting here, and the other way round. Neither can take the other with it,
 * because neither reads or writes the other's entry.
 *
 * A student who chose no photo has no entry, so this answers null and the account keeps no avatar -
 * which is the state the profile already draws as its letter, not as a broken image.
 */
async function pushPendingPhoto() {
    const store = window.HYT_PENDING_FILES;
    if (!store || typeof store.take !== 'function') return null;
    let token = '';
    try {
        token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (error) { token = ''; }
    if (!token) return null;
    const pending = await store.take('photo');
    if (!pending || !pending.blob) return null;
    try {
        const prepare = (window.HYT_PHOTO && typeof window.HYT_PHOTO.prepare === 'function')
            ? window.HYT_PHOTO.prepare
            : preparePhotoForAccount;
        const sizes = await prepare(pending.blob);
        if (!window.HYT_API || typeof window.HYT_API.updateProfile !== 'function') throw new Error('no profile call');
        const user = await window.HYT_API.updateProfile({ avatarUrl: sizes.account });
        return user || null;
    } catch (error) {
        if (typeof store.save === 'function') store.save('photo', pending.blob);
        return null;
    }
}

async function pushPendingOnboarding() {
    let pending = null;
    try {
        const raw = window.localStorage.getItem(PENDING_ONBOARDING_KEY);
        pending = raw ? JSON.parse(raw) : null;
    } catch (error) {
        return null;
    }
    if (!pending || !pending.path) return null;
    let token = '';
    try {
        token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
    } catch (error) {
        token = '';
    }
    if (!token) return null;
    try {
        const base = String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
        const res = await fetch(base + '/auth/onboarding', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({
                path: pending.path,
                careerTrack: pending.recommendedTrack || '',
                skills: Array.isArray(pending.skills) ? pending.skills : []
            })
        });
        if (!res.ok) return null;
        const data = await res.json();
        try { window.localStorage.removeItem(PENDING_ONBOARDING_KEY); } catch (error) {}
        return (data && data.onboarding) || pending;
    } catch (error) {
        return null;
    }
}

window.handleSignupSubmit = handleSignupSubmit;

function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const text = document.createElement('span');
    text.textContent = message;

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'toast-close-btn';
    closeButton.setAttribute('aria-label', 'Dismiss notification');
    closeButton.innerHTML = '&times;';
    closeButton.addEventListener('click', () => toast.remove());

    toast.append(text, closeButton);
    container.appendChild(toast);

    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, 4500);
}
window.showToast = showToast;

window.addEventListener('hyt:langChanged', () => {
    const facultySelect = document.getElementById('signup-faculty');
    if (facultySelect) {
        updateDepartmentOptions(facultySelect.value);
    }
});

/* The card says nothing about the database before anybody types. It used to fetch /api/v1/health on
 * load and print the server's sentence about missing demo seats and the command that creates an
 * administrator - a paragraph of developer text on the sign-in card of a demo. A refused sign-in
 * answers with one short line (signInFailureLine above), and the console carries the account list. */

document.addEventListener('DOMContentLoaded', () => {
    // Without the API the card still renders. This is the front door, and on the deployed
    // build it has to look like the product rather than a notice: the limitation appears at
    // the moment someone presses a button that needs a server, in that button's own status
    // line, with the same sentence every other surface uses. Both submit handlers below
    // already answer that way, so nothing else has to change here.
    if (apiIsOff()) {
        return;
    }

    renderSavedEmailsPicker();
    const facultySelect = document.getElementById('signup-faculty');
    if (facultySelect) {
        updateDepartmentOptions(facultySelect.value);
    }

    const errorParam = new URLSearchParams(window.location.search).get('error');
    if (errorParam) {
        // A server that did not answer is named. "Please sign in again" is advice for a
        // session that ended, and it is useless when the address is the problem: the reader
        // needs to know which address was tried.
        const config = window.HYT_API_CONFIG;
        const message = (errorParam === 'auth_unavailable' && config && config.useServer && config.baseUrl)
            ? 'Unable to reach the server at ' + config.baseUrl + '. Sign in again once it answers.'
            : (AUTH_ERROR_MESSAGES[errorParam] || errorParam.slice(0, 200));
        /* A card that opened because an action needed an account is not an error, so the line
           that says so is not red. A card that opened because a session ended or a page was
           refused still is. */
        setAuthStatus(message, AUTH_NOTICE_CODES.has(errorParam) ? 'notice' : 'error');
    }
});
