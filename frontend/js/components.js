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

    // Initialize branded rotating arrow preloader
    window.addEventListener('DOMContentLoaded', () => {
        createSitePreloader();
        setTimeout(() => HYT_LOADER.hide(), 250);
    });
}

/**
 * HuntYourTrack - Branded Rotating Arrow Preloader (US53)
 */
function createSitePreloader() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('hyt-site-preloader')) return;
    const loader = document.createElement('div');
    loader.id = 'hyt-site-preloader';
    loader.className = 'hyt-preloader-backdrop';
    loader.innerHTML = `
        <div class="hyt-preloader-card" aria-label="Loading">
            <svg class="hyt-preloader-svg" viewBox="0 0 64 64" fill="none">
                <defs>
                    <linearGradient id="loadHLeft" x1="12" y1="8" x2="26" y2="56" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#22F5EA"/>
                        <stop offset="55%" stop-color="#06B6D4"/>
                        <stop offset="100%" stop-color="#0284C7"/>
                    </linearGradient>
                    <linearGradient id="loadHRight" x1="36" y1="8" x2="50" y2="56" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#0EA5E9"/>
                        <stop offset="50%" stop-color="#1D4ED8"/>
                        <stop offset="100%" stop-color="#1E3A8A"/>
                    </linearGradient>
                    <linearGradient id="loadHArch" x1="18" y1="30" x2="46" y2="24" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#0284C7"/>
                        <stop offset="100%" stop-color="#1D4ED8"/>
                    </linearGradient>
                    <linearGradient id="loadArrowGrad" x1="4" y1="42" x2="59" y2="22" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stop-color="#0EA5E9"/>
                        <stop offset="30%" stop-color="#BAE6FD"/>
                        <stop offset="100%" stop-color="#FFFFFF"/>
                    </linearGradient>
                    <filter id="loadDrop" x="-12%" y="-12%" width="128%" height="128%">
                        <feDropShadow dx="0" dy="2" stdDeviation="1.6" flood-color="#0B1F4D" flood-opacity="0.32"/>
                    </filter>
                </defs>
                <!-- Slanted H Base -->
                <g class="hyt-preloader-h" transform="skewX(-9) translate(8, 0)">
                    <path d="M12 16C12 11.6 15.6 8 20 8H24V48C24 52.4 20.4 56 16 56H12V16Z" fill="url(#loadHLeft)"/>
                    <path d="M12 42C16 37 21 34 24 33V48C24 52.4 20.4 56 16 56H12V42Z" fill="#0284C7" opacity="0.45"/>
                    <path d="M22 28C27 23 34 22 39 24V33C34 31 27 32 22 36V28Z" fill="url(#loadHArch)"/>
                    <path d="M37 8H45C47.2 8 49 9.8 49 12V48C49 52.4 45.4 56 41 56H37V8Z" fill="url(#loadHRight)"/>
                </g>
                <!-- Rotating Arrow around center -->
                <g id="hyt-preloader-arrow-rotator" class="hyt-preloader-arrow-wrap" filter="url(#loadDrop)">
                    <path d="M5.5 39.5C13.5 31.5 29.5 27.5 43.5 26.8L41.8 20.6L59.2 27.2L44.2 38.4L44.8 32.1C31.2 32.8 17.5 36.2 8.2 42.6C5.8 44.1 3.7 41.3 5.5 39.5Z" fill="url(#loadArrowGrad)"/>
                </g>
            </svg>
        </div>
    `;
    document.body.appendChild(loader);
}

const HYT_LOADER = {
    show() {
        createSitePreloader();
        const el = document.getElementById('hyt-site-preloader');
        if (el) {
            el.classList.remove('hyt-loaded');
        }
    },
    hide() {
        const el = document.getElementById('hyt-site-preloader');
        if (el) {
            el.classList.add('hyt-loaded');
        }
    }
};
window.HYT_LOADER = HYT_LOADER;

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

    
    const title = opp.titleEn || opp.title;
    const orgName = opp.orgNameEn || opp.orgName;
    const desc = opp.descEn || opp.desc;
    const targetFaculty = opp.targetFacultyEn || opp.targetFaculty;
    const stipend = opp.stipendEn || opp.stipend;
    const term = opp.termEn || opp.term || '8-12 weeks';
    const location = opp.locationEn || opp.location || 'Cairo';
    const countdown = window.hytOpportunities.calculateCountdown(opp.endDate);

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
                        ${opp.orgLogoText || (opp.organization ? opp.organization.charAt(0) : 'H')}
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
                    <span style="font-weight: 700;">${opp.applicantsCount} candidates</span>` : ''}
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
                    Apply Now & Start Track →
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

    const escapeHtml = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[character]));

    const title = opp.titleEn || opp.title || '';
    const orgName = opp.orgNameEn || opp.orgName || '';

    // Identity comes exclusively from the session the server accepted. The guard's copy is the
    // first source; the public catalogues are not behind guard.js, so there it is the session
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
    overlay.innerHTML = `
        <div class="opp-modal-dialog" style="max-width: 540px;" role="dialog" aria-modal="true">
            <button type="button" class="opp-modal-close-btn" onclick="closeOpportunityApply()" aria-label="Close">&times;</button>
            
            <div id="apply-step-form" class="apply-step active">
                <div style="display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1.25rem;">
                    <div class="opp-brand-logo" style="width: 44px; height: 44px;">${opp.orgLogoText || (opp.organization ? opp.organization.charAt(0) : 'H')}</div>
                    <div>
                        <span style="font-size: 0.8rem; font-weight: 600; color: var(--color-muted-foreground);">${orgName}</span>
                        <h3 style="margin: 0; font-size: 1.15rem; font-weight: 800; font-family: var(--font-heading); color: var(--color-foreground);">
                            ${title}
                        </h3>
                    </div>
                </div>

                <div class="panel" style="padding: 1rem; margin-bottom: 1.25rem; font-size: 0.86rem;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.35rem;">
                        <span style="color: var(--color-muted-foreground);">Candidate:</span>
                        <span style="font-weight: 600;">${escapeHtml(studentName)}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 0.35rem;">
                        <span style="color: var(--color-muted-foreground);">Email:</span>
                        <span style="font-weight: 600;">${escapeHtml(studentEmail || 'Not signed in')}</span>
                    </div>
                </div>

                <div class="form-group" style="margin-bottom: 1rem;">
                    <label style="display: block; font-size: 0.84rem; font-weight: 600; margin-bottom: 0.35rem; color: var(--color-foreground);">
                        Brief Cover Note to Employer:
                    </label>
                    <textarea id="apply-cover-note" rows="3" class="form-control" style="width: 100%; border-radius: 10px; border: 1px solid var(--color-border); background: var(--color-muted); color: var(--color-foreground); padding: 0.65rem; font-family: inherit; font-size: 0.88rem;" placeholder="Briefly describe your passion and relevant project experiences..."></textarea>
                </div>

                <div style="margin-bottom: 1.5rem; display: flex; align-items: center; gap: 0.6rem;">
                    <input type="checkbox" id="apply-cv-attached" checked style="width: 16px; height: 16px; accent-color: var(--color-primary);" />
                    <label for="apply-cv-attached" style="font-size: 0.82rem; color: var(--color-muted-foreground); cursor: pointer;">
                        Include my saved profile summary
                    </label>
                </div>

                <div style="display: flex; gap: 0.75rem; justify-content: flex-end;">
                    <button type="button" class="btn btn-secondary" onclick="closeOpportunityApply()">
                        Cancel
                    </button>
                    <button type="button" id="confirm-apply-btn" class="btn btn-primary" onclick="submitApplication('${opp.id}')" style="font-weight: 700; padding: 0.65rem 1.4rem;">
                        Confirm & Submit
                    </button>
                </div>
            </div>

            <div id="apply-step-off" class="apply-step" style="display: none;">
                <h3 style="font-size: 1.2rem; font-weight: 800; margin: 0 0 0.5rem; font-family: var(--font-heading); color: var(--color-foreground);">
                    Applying needs the API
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

    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('active'));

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

function closeOpportunityApply() {
    const overlay = document.getElementById('hyt-opp-apply-modal');
    if (overlay) {
        if (overlay._escHandler) document.removeEventListener('keydown', overlay._escHandler);
        overlay.classList.remove('active');
        setTimeout(() => overlay.remove(), 250);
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

function apiOffToast(what) {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.say === 'function') {
        window.HYT_API_REQUIRED.say(what);
        return;
    }
    showToast(apiOffMessage(what), 'info');
}

function apiOffMessage(what) {
    if (window.HYT_API_REQUIRED && typeof window.HYT_API_REQUIRED.message === 'function') {
        return window.HYT_API_REQUIRED.message(what);
    }
    return what + ' needs the API: this is the static preview, with no server behind it.';
}

async function submitApplication(oppId) {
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
        submitBtn.innerText = 'Sending...';
    }

    // The application lives on the account. Nothing is written to this device, and a
    // failure is reported as a failure.
    let error = null;
    try {
        await window.HYT_SERVER.applications.add('internship', oppId);
    } catch (e) {
        error = e;
    }

    const title = document.getElementById('apply-success-title');
    const copy = document.getElementById('apply-success-copy');
    const form = document.getElementById('apply-step-form');
    const done = document.getElementById('apply-step-success');
    if (form) form.style.display = 'none';
    if (done) done.style.display = 'block';

    if (error) {
        if (title) title.textContent = 'The application was not sent';
        if (copy) copy.textContent = 'The server did not record it: ' + String((error && error.message) || error) + '. Nothing was saved on this device either, so try again once the server answers.';
        if (submitBtn) { submitBtn.disabled = false; submitBtn.innerText = 'Confirm & Submit'; }
        return;
    }
    if (title) title.textContent = 'Application sent';
    if (copy) copy.textContent = 'The server recorded the application. It is also listed in your student workspace.';
    showToast('Application sent.', 'success');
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
        btn.style.color = added ? '#F59E0B' : '';
        const svg = btn.querySelector('svg');
        if (svg) svg.setAttribute('fill', added ? '#F59E0B' : 'none');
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
                card.style.transform = `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateY(-2px)`;
            });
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
