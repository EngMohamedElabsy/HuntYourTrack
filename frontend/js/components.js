/**
 * HuntYourTrack - Reusable UI Components & Dialogs (US28 & US29)
 * Modernized with Lovable & Stage Design System (Pure JavaScript ES6+ Architecture).
 * Includes Toast Notifications, Rich Opportunity Details Modal, and Interactive Apply Flow.
 */

// Demo modal hook for component showcase
const demoModal = document.getElementById('demo-modal');
if (document.getElementById('open-demo-modal') && demoModal) {
    document.getElementById('open-demo-modal').addEventListener('click', () => demoModal.showModal());
}

// Floating Glassmorphism Navbar Scroll Effect (US36 - motionsites.ai)
if (typeof window !== 'undefined') {
    const handleNavScroll = () => {
        const nav = document.querySelector('.landing-nav, .navbar, .admin-navbar, .employer-nav, .auth-top-bar');
        if (nav) {
            nav.classList.toggle('scrolled', window.scrollY > 15);
        }
    };
    window.addEventListener('scroll', handleNavScroll, { passive: true });
    handleNavScroll();
}


/**
 * Text from a record, ready to be put inside a template that becomes innerHTML.
 *
 * A description, a title or a company name is written into the page as text. It comes from a
 * provider's page, a job board's feed or an employer's own posting, so it is not markup this file
 * wrote and it must never be able to become markup: "&lt;img onerror=..." in a description is a
 * picture tag the browser runs, not four characters a student reads.
 */
function escapeHtmlText(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[character]));
}


/**
 * Universal Toast Notification System
 */
function showToast(message, type = 'success') {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <span>${message}</span>
        <button type="button" class="toast-close-btn" onclick="this.parentElement.remove()" aria-label="Dismiss">&times;</button>
    `;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3800);
}
window.showToast = showToast;
window.showDemoToast = showToast;

/**
 * US29: Interactive Opportunity Details Dialog
 */
function openOpportunityDetails(oppId) {
    if (!window.hytOpportunities) return;
    const opp = window.hytOpportunities.getById(oppId);
    if (!opp) return;

    
    /* The Applicants line in this dialog prints opp.applicantsCount, which is now the number of
       application rows the API counted for this posting (backend/lib/shapes.js internshipOut and
       jobOut). It is not the dataset's applicants_count column, which this dialog used to print as
       if it were a count of people who applied here. */
    /* Every one of these is the record's own text, so each is escaped where it is printed: the
       dialog is built as one template and assigned to innerHTML, and a description that arrived
       with a tag in it would otherwise become that tag on the page. */
    const title = escapeHtmlText(opp.titleEn || opp.title);
    const orgName = escapeHtmlText(opp.orgNameEn || opp.orgName);
    const desc = escapeHtmlText(opp.descEn || opp.desc);
    const targetFaculty = escapeHtmlText(opp.targetFacultyEn || opp.targetFaculty);
    const stipend = escapeHtmlText(opp.stipendEn || opp.stipend);
    const term = escapeHtmlText(opp.termEn || opp.term || '8-12 weeks');
    const location = escapeHtmlText(opp.locationEn || opp.location || 'Cairo');
    /* No countdown is computed here. The dialog never printed one, and the date it would have
       counted down to was a value this project wrote into its own seed list rather than one the
       employer published (2026-12-15). */

    const requirements = opp.requirementsEn || ['Strong conceptual foundations in the domain', 'Analytical problem solving & collaborative teamwork', 'Commitment to the program schedule'];

    const benefits = opp.benefitsEn || ['Competitive stipend and travel compensation', 'Official university internship credit certificate', 'Direct 1-on-1 mentorship from senior practitioners'];

    // Remove any existing modal
    const existing = document.getElementById('hyt-opp-detail-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'hyt-opp-detail-modal';
    overlay.className = 'opp-modal-overlay';
    overlay.innerHTML = `
        <div class="opp-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-opp-title">
            <button type="button" class="opp-modal-close-btn" onclick="closeOpportunityDetails()" aria-label="Close dialog">&times;</button>
            
            <div class="opp-header-row" style="margin-bottom: 1.25rem;">
                <div class="opp-brand-info">
                    <div class="opp-brand-logo" style="width: 52px; height: 52px; font-size: 1.3rem;">
                        ${escapeHtmlText(opp.orgLogoText || (opp.organization ? opp.organization.charAt(0) : 'H'))}
                    </div>
                    <div>
                        <div class="opp-company-name" style="font-size: 0.95rem;">
                            ${orgName}
                            ${opp.verified ? '<span style="color: var(--color-accent); font-weight: 700;">✓ Accredited</span>' : ''}
                        </div>
                        <h2 id="modal-opp-title" style="margin: 0.25rem 0 0; font-size: 1.35rem; font-weight: 800; font-family: var(--font-heading); color: var(--color-foreground);">
                            ${title}
                        </h2>
                    </div>
                </div>

            </div>

            ${desc ? `<p style="font-size: 0.92rem; color: var(--color-muted-foreground); line-height: 1.6; margin-bottom: 1.25rem;">
                ${desc}
            </p>` : ''}

            <!-- Facts Grid -->
            <div class="opp-facts-grid" style="grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0.65rem; margin-bottom: 1.5rem;">
                <div class="opp-fact-pill" style="padding: 0.6rem 0.8rem;">
                    <span class="fact-label">Stipend:</span>
                    <span style="font-weight: 700;">${stipend}</span>
                </div>
                <div class="opp-fact-pill" style="padding: 0.6rem 0.8rem;">
                    <span class="fact-label">Term:</span>
                    <span style="font-weight: 700;">${term}</span>
                </div>
                <div class="opp-fact-pill" style="padding: 0.6rem 0.8rem;">
                    <span class="fact-label">Location:</span>
                    <span style="font-weight: 700;">${location}</span>
                </div>
                <div class="opp-fact-pill" style="padding: 0.6rem 0.8rem;">
                    ${opp.applicantsCount ? `<span class="fact-label">Applicants:</span>
                    <span style="font-weight: 700;">${opp.applicantsCount} ${opp.applicantsCount === 1 ? 'candidate' : 'candidates'}</span>` : ''}
                </div>
            </div>

            <!-- Skills -->
            <div style="margin-bottom: 1.5rem;">
                <h4 style="font-size: 0.85rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted-foreground); margin: 0 0 0.5rem;">
                    Required Competencies & Skills
                </h4>
                <div class="opp-skills-list">
                    ${(opp.skills || []).map(s => `<span class="opp-skill-chip" style="font-size: 0.8rem; padding: 0.25rem 0.7rem;">${s}</span>`).join('')}
                </div>
            </div>

            <!-- Prerequisites / Requirements -->
            <div style="margin-bottom: 1.5rem;">
                <h4 style="font-size: 0.85rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted-foreground); margin: 0 0 0.5rem;">
                    Prerequisites & Qualifications
                </h4>
                <ul class="opp-modal-checklist">
                    ${requirements.map(r => `
                        <li>
                            <span class="opp-check-icon">✓</span>
                            <span>${r}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>

            <!-- Benefits -->
            <div style="margin-bottom: 1.75rem;">
                <h4 style="font-size: 0.85rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted-foreground); margin: 0 0 0.5rem;">
                    Perks & Academic Accreditations
                </h4>
                <ul class="opp-modal-checklist">
                    ${benefits.map(b => `
                        <li>
                            <span class="opp-check-icon" style="color: var(--color-primary);">★</span>
                            <span>${b}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>

            <!-- Modal Actions -->
            <div style="display: flex; gap: 0.75rem; align-items: center; justify-content: flex-end; padding-top: 1rem; border-top: 1px solid var(--color-border);">
                <button type="button" class="btn btn-secondary" onclick="closeOpportunityDetails()">
                    Close
                </button>
                <button type="button" class="btn btn-primary" onclick="closeOpportunityDetails(); openOpportunityApply('${opp.id}')" style="font-weight: 700; padding: 0.65rem 1.4rem;">
                    ${opp.postingOnPlatform === true ? 'Apply Now & Start Track →' : 'Track this application →'}
                </button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('active'));

    // ESC to close
    const escHandler = (e) => {
        if (e.key === 'Escape') {
            closeOpportunityDetails();
            window.removeEventListener('keydown', escHandler);
        }
    };
    window.addEventListener('keydown', escHandler);

    // Backdrop click
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeOpportunityDetails();
    });
}
window.openOpportunityDetails = openOpportunityDetails;

function closeOpportunityDetails() {
    const overlay = document.getElementById('hyt-opp-detail-modal');
    if (overlay) {
        overlay.classList.remove('active');
        setTimeout(() => overlay.remove(), 250);
    }
}
window.closeOpportunityDetails = closeOpportunityDetails;

/**
 * US29: Multi-Step Interactive Apply Flow Modal
 */
function openOpportunityApply(oppId) {
    if (!window.hytOpportunities) return;
    const opp = window.hytOpportunities.getById(oppId);
    if (!opp) return;

    const title = opp.titleEn || opp.title || '';
    const orgName = opp.orgNameEn || opp.orgName || '';
    /* Whether this target is a posting on HuntYourTrack or a catalogue listing from a provider.
       The server says so (postingOnPlatform), rather than the page inferring it from an id or from
       a source string whose meaning lives in another file. Everything the dialog says about what
       pressing the button does depends on this: an application to a posting reaches the employer,
       and a catalogue listing is a record the student keeps. */
    const postingOnPlatform = opp.postingOnPlatform === true;
    const providerName = orgName || 'the provider';

    // Identity comes exclusively from the session the server accepted. The guard's copy is the
    // first source; the public catalogs are not behind guard.js, so there it is the session
    // api.js stored from /auth/me at login. Without the second source this dialog told a
    // signed-in visitor "Not signed in" and then filed the application under their account.
    const session = window.HYT_SESSION
        || (window.HYT_API && typeof window.HYT_API.getSession === 'function' ? window.HYT_API.getSession() : null);
    const studentName = session ? (session.name || session.email || 'Student') : 'Not signed in';
    const studentEmail = session ? (session.email || '') : '';

    const existing = document.getElementById('hyt-opp-apply-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'hyt-opp-apply-modal';
    overlay.className = 'opp-modal-overlay';
    /* The success copy names the provider. It is read here, where the record is in hand, and carried
       on the dialog, so the submit handler does not have to re-derive it (or reach for a variable
       that is not in its scope - which is how the first attempt threw and left the copy blank). */
    overlay.dataset.providerName = providerName;
    /* What this application is against, for the request that files it. It is known here - it is on
       the opportunity the dialog was opened from - so it is carried rather than guessed from an id
       or a title later. */
    overlay.dataset.targetType = opp.type === 'job' ? 'job' : (opp.type === 'course' ? 'course' : 'internship');
    overlay.innerHTML = `
        <div class="opp-modal-dialog" style="max-width: 540px;" role="dialog" aria-modal="true" aria-labelledby="hyt-apply-dialog-title">
            <button type="button" class="opp-modal-close-btn" onclick="closeOpportunityApply()" aria-label="Close">&times;</button>
            
            <div id="apply-step-form" class="apply-step active">
                <div style="display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1.25rem;">
                    <div class="opp-brand-logo" style="width: 44px; height: 44px;">${opp.orgLogoText || (opp.organization ? opp.organization.charAt(0) : 'H')}</div>
                    <div>
                        <span style="font-size: 0.8rem; font-weight: 600; color: var(--color-muted-foreground);">${orgName}</span>
                        <h3 id="hyt-apply-dialog-title" style="margin: 0; font-size: 1.15rem; font-weight: 800; font-family: var(--font-heading); color: var(--color-foreground);">
                            ${title}
                        </h3>
                    </div>
                </div>

                <div class="panel" style="padding: 1rem; margin-bottom: 1.25rem; font-size: 0.86rem;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.35rem;">
                        <span style="color: var(--color-muted-foreground);">Candidate:</span>
                        <span style="font-weight: 600;">${escapeHtmlText(studentName)}</span>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 0.6rem; margin-bottom: 0.35rem;">
                        <span style="color: var(--color-muted-foreground);">Email:</span>
                        <span style="font-weight: 600; flex: 1 1 auto; min-width: 12rem; overflow-wrap: anywhere; text-align: right;">${escapeHtmlText(studentEmail || 'Not signed in')}</span>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom: 1rem;">
                    <label style="display: block; font-size: 0.84rem; font-weight: 600; margin-bottom: 0.35rem; color: var(--color-foreground);">
                        ${postingOnPlatform ? 'Brief Cover Note to Employer:' : 'Your note (kept with your record):'}
                    </label>
                    <textarea id="apply-cover-note" rows="3" class="form-control" style="width: 100%; border-radius: 10px; border: 1px solid var(--color-border); background: var(--color-muted); color: var(--color-foreground); padding: 0.65rem; font-family: inherit; font-size: 0.88rem;" placeholder="${postingOnPlatform ? 'Briefly describe your passion and relevant project experiences...' : 'Why this one interests you - only you can see this.'}"></textarea>
                </div>

                <div style="display: flex; gap: 0.75rem; justify-content: flex-end;">
                    <button type="button" class="btn btn-secondary" onclick="closeOpportunityApply()">
                        Cancel
                    </button>
                    <button type="button" id="confirm-apply-btn" class="btn btn-primary" onclick="submitApplication('${opp.id}', ${postingOnPlatform})" style="font-weight: 700; padding: 0.65rem 1.4rem;">
                        ${postingOnPlatform ? 'Confirm & Submit' : 'Mark as applied'}
                    </button>
                </div>

                <p id="apply-form-note" role="status" style="display: none; margin: 0.9rem 0 0; font-size: 0.84rem; line-height: 1.5; color: var(--color-foreground);"></p>
            </div>

            <div id="apply-step-off" class="apply-step" style="display: none;">
                <h3 style="font-size: 1.2rem; font-weight: 800; margin: 0 0 0.5rem; font-family: var(--font-heading); color: var(--color-foreground);">
                    Applying needs an account
                </h3>
                <p id="apply-off-copy" style="font-size: 0.9rem; color: var(--color-muted-foreground); margin: 0 0 1.25rem; line-height: 1.55;"></p>
                <button type="button" class="btn btn-secondary" onclick="closeOpportunityApply()" style="padding: 0.6rem 1.3rem; font-weight: 700;">
                    Close
                </button>
            </div>

            <div id="apply-step-success" class="apply-step" style="display: none;">
                <div class="apply-success-box">
                    <div class="apply-success-icon">✓</div>
                    <h3 style="font-size: 1.35rem; font-weight: 800; margin: 0 0 0.5rem; font-family: var(--font-heading); color: var(--color-foreground);">
                        <span id="apply-success-title">Application saved</span>
                    </h3>
                    <p style="font-size: 0.9rem; color: var(--color-muted-foreground); margin-bottom: 1.5rem; line-height: 1.5;">
                        <span id="apply-success-copy"></span>
                    </p>
                    <button type="button" class="btn btn-primary" onclick="closeOpportunityApply()" style="padding: 0.65rem 1.5rem; font-weight: 700;">
                        Done & Return
                    </button>
                </div>
            </div>
        </div>
    `;

    // Where the focus came from, so closing puts it back where the reader left it instead of
    // dropping them at the top of the page.
    overlay._returnFocus = document.activeElement;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('active'));

    // A dialog that opens with the focus still on the button behind it reads as if nothing
    // happened. The close button is always in the markup, whatever step the dialog opens on.
    const openFocus = overlay.querySelector('.opp-modal-close-btn');
    if (openFocus) openFocus.focus();

    // Escape and a click on the backdrop close it, the way the details dialog does. A send in
    // flight keeps the dialog up: hiding a dialog that is still writing would leave the visitor
    // with no answer about whether the application went. The handler lives on the overlay so
    // closeOpportunityApply can take it off again.
    overlay._escHandler = (e) => {
        if (e.key !== 'Escape') return;
        if (submitInFlight()) return;
        closeOpportunityApply();
    };
    document.addEventListener('keydown', overlay._escHandler);

    // Tab stays inside an open dialog: without this the reader walks out of it into the page
    // behind, which is still there and still reachable by keyboard.
    overlay._trapHandler = (e) => {
        if (e.key !== 'Tab') return;
        const dialog = overlay.querySelector('.opp-modal-dialog');
        if (!dialog) return;
        const focusables = Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((el) => el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !dialog.contains(active))) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
            e.preventDefault();
            first.focus();
        }
    };
    document.addEventListener('keydown', overlay._trapHandler);
    overlay.addEventListener('click', (e) => {
        if (e.target !== overlay || submitInFlight()) return;
        closeOpportunityApply();
    });

    // With no API there is no application to send: the modal says so instead of taking a
    // cover note for something that cannot leave the browser.
    if (apiIsOff()) {
        const form = overlay.querySelector('#apply-step-form');
        const offStep = overlay.querySelector('#apply-step-off');
        const copy = overlay.querySelector('#apply-off-copy');
        if (form) form.style.display = 'none';
        if (offStep) offStep.style.display = 'block';
        if (copy) copy.textContent = apiOffMessage('Applying to an opportunity');
    }
}
window.openOpportunityApply = openOpportunityApply;

// The card's apply control. The in-app flow needs the opportunity store; when the row is not in
// it the control goes to the details page instead of doing nothing, so it is never a dead click.
window.hytApplyInApp = function (id, detailsUrl) {
    if (window.openOpportunityApply && window.hytOpportunities && typeof window.hytOpportunities.getById === 'function' && window.hytOpportunities.getById(id)) {
        window.openOpportunityApply(id);
        return;
    }
    if (detailsUrl && window.HYT_NAV && window.HYT_NAV.go) window.HYT_NAV.go(detailsUrl);
};

/**
 * The primary control on a posting, which leaves the site: file the application, then let the link
 * open their page.
 *
 * The press that means "I applied" is this one, not a second press under it, so the row is written
 * from here. Nothing waits on the request - the reader pressed a control that says it opens their
 * site, and it opens whether or not the server answered - and the panel behind it re-reads the
 * account's list once the answer lands, so the page says what was recorded without a reload.
 *
 * Returns true, always: the anchor's own navigation is the promise this control makes.
 */
/**
 * Whether this page can record an application from the primary control: the store is loaded and it
 * knows how to add one. A page asks this instead of reaching for the store itself, because a public
 * record page that names an account endpoint has to carry the sign-in guard and a role list, and a
 * record opened from a search result is not an account page.
 */
window.hytCanRecordOnPrimary = function () {
    try {
        const server = window.HYT_SERVER;
        return !!(server && server.applications && typeof server.applications.add === 'function');
    } catch (e) { return false; }
};

window.hytRecordOnPrimary = function (event, type, id) {
    try {
        const server = window.HYT_SERVER;
        if (server && server.applications && typeof server.applications.add === 'function') {
            const kind = type === 'job' ? 'job' : 'internship';
            Promise.resolve(server.applications.add(kind, id, null)).then(function () {
                if (window.HYT_DETAILS_APPLIED && typeof window.HYT_DETAILS_APPLIED.refresh === 'function') {
                    try { window.HYT_DETAILS_APPLIED.refresh(); } catch (e) { /* the panel keeps what it drew */ }
                }
            }).catch(function () { /* the press still opens their site; the panel shows no record */ });
        }
    } catch (e) { /* a page without the store still opens their site */ }
    return true;
};

function closeOpportunityApply() {
    const overlay = document.getElementById('hyt-opp-apply-modal');
    if (overlay) {
        if (overlay._escHandler) document.removeEventListener('keydown', overlay._escHandler);
        if (overlay._trapHandler) document.removeEventListener('keydown', overlay._trapHandler);
        const back = overlay._returnFocus;
        overlay.classList.remove('active');
        setTimeout(() => overlay.remove(), 250);
        if (back && typeof back.focus === 'function' && document.contains(back)) back.focus();
    }
}
window.closeOpportunityApply = closeOpportunityApply;

// a disabled confirm button is the send in progress: the dialog stays up until it answers
function submitInFlight() {
    const submit = document.getElementById('confirm-apply-btn');
    return !!(submit && submit.disabled);
}

function apiIsOff() {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.off === 'function') {
        return window.HYT_API_REQUIRED.off();
    }
    return !(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer);
}

/* The demo session: no server, but a real account in this browser (local-api.js). The copy
   below has to say what actually happened, and "the server recorded it" would not be true. */
function demoSession() {
    return !!(window.HYT_LOCAL_API && typeof window.HYT_LOCAL_API.active === 'function' && window.HYT_LOCAL_API.active());
}

function apiOffToast(what) {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.say === 'function') {
        window.HYT_API_REQUIRED.say(what);
        return;
    }
    showToast(apiOffMessage(what), 'info');
}

/* The type of the application being filed, read from the dialog that was opened. Falls back to
   'internship' - what every call used to send - only when the dialog is not on the page. */
function applyTargetType() {
    const modal = document.getElementById('hyt-opp-apply-modal');
    const kind = modal && modal.dataset ? String(modal.dataset.targetType || '') : '';
    return ['job', 'course', 'internship'].includes(kind) ? kind : 'internship';
}

function apiOffMessage(what) {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function') {
        return window.HYT_API_REQUIRED.message(what);
    }
    return what + ' is not available here. Nothing was sent or saved.'
}

async function submitApplication(oppId, postingOnPlatform) {
    if (apiIsOff()) {
        const form = document.getElementById('apply-step-form');
        const offStep = document.getElementById('apply-step-off');
        const offCopy = document.getElementById('apply-off-copy');
        if (form) form.style.display = 'none';
        if (offStep) offStep.style.display = 'block';
        if (offCopy) offCopy.textContent = apiOffMessage('Applying to an opportunity');
        return;
    }

    const submitBtn = document.getElementById('confirm-apply-btn');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerText = postingOnPlatform ? 'Sending...' : 'Recording...';
    }

    // The note is read here so the answer below can tell the student what happened to it.
    const noteEl = document.getElementById('apply-cover-note');
    const coverNote = noteEl && noteEl.value ? noteEl.value.trim() : '';
    const inlineNote = document.getElementById('apply-form-note');
    if (inlineNote) { inlineNote.textContent = ''; inlineNote.style.display = 'none'; }

    // The application lives on the account. Nothing is written to this device, and a
    // failure is reported as a failure.
    let error = null;
    let result = null;
    try {
        // the note is the candidate's own words and the employer screen renders it, so it is sent with
        // the application instead of being typed into a field that went nowhere
        /* The type of the thing applied to, not the word "internship" for everything.
           This call sent 'internship' whatever the opportunity was, so a Job was filed as an
           internship on both stacks and the stored record was wrong even where a screen happened to
           match it. */
        result = await window.HYT_SERVER.applications.add(applyTargetType(), oppId, coverNote || null);
    } catch (e) {
        error = e;
    }

    // The server answers 200 with alreadyApplied when this account already has an application to
    // this posting. Nothing new was written, so a note typed now was not recorded either. The
    // dialog keeps the form up, leaves the note in the box and says that, instead of a green
    // "Application sent" over text the row does not have.
    if (!error && result && result.alreadyApplied) {
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = 'Confirm & Submit';
        }
        if (inlineNote) {
            inlineNote.textContent = coverNote
                ? 'You already applied to this posting. Nothing new was recorded, so the note you typed was not added; your application on file is unchanged.'
                : 'You already applied to this posting. Nothing was sent twice.';
            inlineNote.style.display = 'block';
        }
        showToast('You already applied to this posting.', 'info');
        /* The record exists, so the page behind this dialog has to say so now, not on the next
           reload. This is also the branch that fires when a student applies twice. */
        if (window.HYT_DETAILS_APPLIED && typeof window.HYT_DETAILS_APPLIED.refresh === 'function') {
            try { window.HYT_DETAILS_APPLIED.refresh(); } catch (e) { /* the panel keeps the control it drew */ }
        }
        return;
    }

    /* The record exists from here on. details-applied.js owns the panel's applied state and
       re-reads the list; a page that cannot check leaves the control exactly as it drew it. */
    if (!error && window.HYT_DETAILS_APPLIED && typeof window.HYT_DETAILS_APPLIED.refresh === 'function') {
        try { window.HYT_DETAILS_APPLIED.refresh(); } catch (e) { /* the panel keeps the control it drew */ }
    }

    const title = document.getElementById('apply-success-title');
    const copy = document.getElementById('apply-success-copy');
    const form = document.getElementById('apply-step-form');
    const done = document.getElementById('apply-step-success');
    if (form) form.style.display = 'none';
    if (done) done.style.display = 'block';

    if (error) {
        if (title) title.textContent = postingOnPlatform ? 'The application was not sent' : 'The application was not recorded';
        if (copy) {
            copy.textContent = demoSession()
                ? 'Nothing was recorded: ' + String((error && error.message) || error) + '. Nothing was saved in this browser either, so try again.'
                : 'The server did not record it: ' + String((error && error.message) || error) + '. Nothing was saved on this device either, so try again once the server answers.';
        }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = postingOnPlatform ? 'Confirm & Submit' : 'Mark as applied'; }
        return;
    }
    if (demoSession()) {
        /* A demo application is kept in this browser and nowhere else: the employer does not
           receive it, because there is no server to receive it. The dialog says both halves. */
        if (title) title.textContent = 'Application saved in this browser';
        if (copy) copy.textContent = 'Saved in this demo session and listed in your student workspace. It was not sent to the employer: this build has no server, so nothing leaves this browser.';
        showToast('Application saved in this browser.', 'success');
        return;
    }
    /* A posting on this platform really does reach its employer, so "sent" is true there and stays.
       A catalogue listing does not: the provider has no account here and nothing is forwarded, so
       the dialog says what actually happened and names the action that does reach them. Saying
       "Application sent" for a listing with no recipient was the demo's centre claiming something
       untrue, in the moment a student believes they have applied for a job. */
    if (postingOnPlatform) {
        if (title) title.textContent = 'Application sent';
        if (copy) copy.textContent = 'The server recorded the application. It is also listed in your student workspace.';
        showToast('Application sent.', 'success');
        return;
    }
    const modal = document.getElementById('hyt-opp-apply-modal');
    const namedProvider = (modal && modal.dataset && modal.dataset.providerName) || 'the provider';
    if (title) title.textContent = 'Recorded in your workspace';
    if (copy) {
        copy.textContent = 'This is a catalogue listing from ' + namedProvider + ', not a posting on HuntYourTrack. '
            + 'We saved it to your applications so you can track it. We do not send it to ' + namedProvider
            + ' - use their Apply Now link to apply to them.';
    }
    showToast('Saved to your applications.', 'success');
}
window.submitApplication = submitApplication;

/**
 * Bookmark Opportunity (Seamless Guest & User Persistence)
 */
function toggleBookmarkOpportunity(oppId, btn) {
    if (apiIsOff()) {
        apiOffToast('Saving an internship');
        return;
    }
    let added = false;
    if (window.HYT_CATALOG && typeof window.HYT_CATALOG.toggleFavorite === 'function') {
        added = window.HYT_CATALOG.toggleFavorite('internship', oppId);
        if (added === null) return;
    } else {
        const bookmarks = JSON.parse(localStorage.getItem('hyt_saved_bookmarks') || '[]');
        const index = bookmarks.indexOf(oppId);
        if (index > -1) {
            bookmarks.splice(index, 1);
            added = false;
        } else {
            bookmarks.push(oppId);
            added = true;
        }
        localStorage.setItem('hyt_saved_bookmarks', JSON.stringify(bookmarks));
    }

    if (btn) {
        btn.classList.toggle('active', added);
        btn.style.color = added ? 'var(--warn-500)' : '';
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', added ? 'var(--warn-500)' : 'none');
        const lbl = btn.querySelector('.bookmark-label');
        if (lbl) lbl.textContent = added ? 'Saved' : 'Save';
        btn.title = added ? 'Saved to Bookmarks' : 'Save Opportunity';
    }
    showToast(added ? 'Opportunity saved to bookmarks' : 'Removed from saved bookmarks', added ? 'success' : 'info');
}
window.toggleBookmarkOpportunity = toggleBookmarkOpportunity;

/**
 * motionsites.ai 3D Card Tilt Physics Engine (US37)
 * Runs at 60fps with mousemove/mouseleave handling and smooth spring interpolation.
 */
function init3DTiltCards() {
    if (typeof window === 'undefined') return;
    const selector = '.track-card-3d-wrapper, .course-card, .opp-card, .stat-card, .kpi-card, .tilt-target, .academic-settings-card, .roadmap-card';
    document.querySelectorAll(selector).forEach(card => {
        if (card.dataset.tiltInitialized) return;
        card.dataset.tiltInitialized = 'true';

        let rafId = null;
        let bounds = null;

        const onMouseEnter = () => {
            bounds = card.getBoundingClientRect();
        };

        const onMouseMove = (e) => {
            // a card in the hand is being translated by the drag; the tilt must not write over it,
            // or the card stops following the pointer and turns in 3D instead
            if (window.HYT_CARD_DRAGGING || card.classList.contains('is-dragging')) return;
            // a flipped card is being read, not aimed at: rotating the face the student is reading
            // also changed the card's box at the moment it turned over (4.1x2.5px at 390)
            if (card.classList.contains('is-flipped')) return;
            if (!bounds) bounds = card.getBoundingClientRect();
            const mouseX = e.clientX - bounds.left;
            const mouseY = e.clientY - bounds.top;
            const xPct = (mouseX / bounds.width) - 0.5;
            const yPct = (mouseY / bounds.height) - 0.5;

            // Subtle rotation (max 6-8 deg to preserve legibility and prevent overflow)
            const rotX = -(yPct * 8).toFixed(2);
            const rotY = (xPct * 8).toFixed(2);

            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(() => {
                rafId = null;
                card.__tiltRaf = null;
                // The frame lands a beat after the pointer moved, and a click in that beat can
                // flip or pick the card up. Both checks above ran before the click, so re-check
                // here or a stale write tilts a card the student is already reading: a tilted
                // card loses about a third of the hit area of every control on its back face
                // (214/324 points on the back bookmark at 375 and 1440), and a press that
                // misses falls through to the card link and opens the details page.
                if (window.HYT_CARD_DRAGGING || card.classList.contains('is-dragging')) return;
                if (card.classList.contains('is-flipped')) return;
                card.style.transform = `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateY(-2px)`;
            });
            card.__tiltRaf = rafId;
        };

        const onMouseLeave = () => {
            if (rafId) cancelAnimationFrame(rafId);
            bounds = null;
            if (window.HYT_CARD_DRAGGING || card.classList.contains('is-dragging')) return;
            card.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) translateY(0)';
            card.style.transition = 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
            setTimeout(() => {
                card.style.transition = '';
            }, 400);
        };

        card.addEventListener('mouseenter', onMouseEnter, { passive: true });
        card.addEventListener('mousemove', onMouseMove, { passive: true });
        card.addEventListener('mouseleave', onMouseLeave, { passive: true });
    });
}
window.init3DTiltCards = init3DTiltCards;

/**
 * Scroll Reveal Observer (60fps IntersectionObserver)
 */
function initScrollReveals() {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries, obs) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('revealed');
                obs.unobserve(entry.target);
            }
        });
    }, { threshold: 0.01, rootMargin: '120px 0px 120px 0px' });

    // Never hide tall containers (.section-wrapper) or dynamic cards at opacity: 0
    document.querySelectorAll('.stat-card, .kpi-card, .roadmap-card, .feature-card').forEach(el => {
        el.classList.add('reveal-on-scroll');
        observer.observe(el);
    });
}
window.initScrollReveals = initScrollReveals;

// Auto-initialize tilt & reveals on load & periodic check for dynamically injected cards
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            init3DTiltCards();
            initScrollReveals();
        });
    } else {
        init3DTiltCards();
        initScrollReveals();
    }
    // Re-check periodically for async-loaded courses/opportunities
    setTimeout(init3DTiltCards, 600);
    setTimeout(init3DTiltCards, 1500);
}


/* Inside content the logo is the mark alone. If a mark file is missing, fall back to a letter
   mark instead of leaving a grey empty box. */
document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    if (!img.closest('.opp-brand-logo, .hyt-card-mark, .hyt-provider-mark, .hyt-prov-mark, .hyt-logo-box, .hyt-prov-hero-mark')) return;
    var host = img.parentElement;
    if (!host || host.dataset.markFallback === '1') return;
    host.dataset.markFallback = '1';
    img.style.display = 'none';
    var initials = (img.alt || '?').trim().split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
    host.textContent = initials;
}, true);
