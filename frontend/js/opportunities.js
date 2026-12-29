/**
 * HuntYourTrack - Opportunities Data Store & Dynamic Deadline Engine (US28 & US29)
 * Modernized with Lovable & Stage Design System (Pure JavaScript ES6+ Architecture).
 * Multi-faculty coverage (Computing, Engineering, Science, Business, Law), ATS Match Rings,
 * Interactive Filter Chips, and Rich Details/Apply Modal Integration.
 */

const DEFAULT_OPPORTUNITIES = [
    {
        "id": "opp-microsoft-2027",
        "title": "Microsoft Students & University Internships",
        "titleEn": "Microsoft Students & University Internships",
        "orgName": "Microsoft",
        "orgNameEn": "Microsoft",
        "orgLogoText": "MSFT",
        "type": "Internship",
        "facultyTrack": "computing",
        "targetFaculty": "Computers & Information / Engineering",
        "targetFacultyEn": "Computers & Information / Engineering",
        "desc": "Explore global Microsoft software engineering, cloud architecture, Azure AI, and product management internships for university students.",
        "descEn": "Explore global Microsoft software engineering, cloud architecture, Azure AI, and product management internships for university students.",
        "imageUrl": "https://careers.microsoft.com/content/dam/microsoftcareersvnext/en/images/system-icons-do-not-delete-/fav-icon.png",
        "applyUrl": "https://careers.microsoft.com/v2/global/en/students",
        "stipend": "Competitive Paid Internship",
        "stipendEn": "Competitive Paid Internship",
        "term": "8 - 12 weeks",
        "termEn": "8 - 12 weeks",
        "location": "Global / Hybrid",
        "locationEn": "Global / Hybrid",
        "applicantsCount": 0,
                "skills": [
            "Azure",
            "Python",
            "C#",
            "Cloud Architecture",
            "Software Engineering"
        ],
        "requirementsEn": [
            "University student or recent graduate",
            "Relevant academic or project background"
        ],
        "benefitsEn": [
            "Verified official partner program",
            "Hands-on industry mentorship"
        ],
        "verified": true,
        "postedBy": "Microsoft Recruiting"
    },
    {
        "id": "opp-ibm-2027",
        "title": "IBM Early Career & Student Internships",
        "titleEn": "IBM Early Career & Student Internships",
        "orgName": "IBM",
        "orgNameEn": "IBM",
        "orgLogoText": "IBM",
        "type": "Internship",
        "facultyTrack": "computing",
        "targetFaculty": "Computers & Information / Engineering / Business",
        "targetFacultyEn": "Computers & Information / Engineering / Business",
        "desc": "Join IBM Research, Cloud, Quantum, and Enterprise Consulting teams for hands-on undergraduate and graduate internship programs.",
        "descEn": "Join IBM Research, Cloud, Quantum, and Enterprise Consulting teams for hands-on undergraduate and graduate internship programs.",
        "imageUrl": "https://www.ibm.com/content/dam/worldwide-content/creative-assets/tai/ul/g/b6/b2/2-transparent-small_chandana_hiring-process-app-steps-and-tips-page_our-steps.png/_jcr_content/renditions/cq5dam.web.1280.1280.jpeg",
        "applyUrl": "https://www.ibm.com/careers",
        "stipend": "Paid Internship",
        "stipendEn": "Paid Internship",
        "term": "8 - 12 weeks",
        "termEn": "8 - 12 weeks",
        "location": "Global / Hybrid",
        "locationEn": "Global / Hybrid",
        "applicantsCount": 0,
                "skills": [
            "Cloud",
            "AI",
            "Cybersecurity",
            "Data Science",
            "Consulting"
        ],
        "requirementsEn": [
            "University student or recent graduate",
            "Relevant academic or project background"
        ],
        "benefitsEn": [
            "Verified official partner program",
            "Hands-on industry mentorship"
        ],
        "verified": true,
        "postedBy": "IBM Recruiting"
    },
    {
        "id": "opp-goldman-2027",
        "title": "Goldman Sachs Student & Summer Analyst Internships",
        "titleEn": "Goldman Sachs Student & Summer Analyst Internships",
        "orgName": "Goldman Sachs",
        "orgNameEn": "Goldman Sachs",
        "orgLogoText": "GS",
        "type": "Internship",
        "facultyTrack": "business",
        "targetFaculty": "Business, Commerce & FinTech",
        "targetFacultyEn": "Business, Commerce & FinTech",
        "desc": "Summer analyst and engineering internship opportunities across investment banking, quantitative finance, risk, and FinTech.",
        "descEn": "Summer analyst and engineering internship opportunities across investment banking, quantitative finance, risk, and FinTech.",
        "imageUrl": "https://www.goldmansachs.com/images/defaults/3x2.jpg",
        "applyUrl": "https://www.goldmansachs.com/careers/students",
        "stipend": "Paid Summer Analyst",
        "stipendEn": "Paid Summer Analyst",
        "term": "10 weeks",
        "termEn": "10 weeks",
        "location": "Global Financial Hubs",
        "locationEn": "Global Financial Hubs",
        "applicantsCount": 0,
                "skills": [
            "Financial Modeling",
            "Quantitative Finance",
            "Excel",
            "Python",
            "Valuation"
        ],
        "requirementsEn": [
            "University student or recent graduate",
            "Relevant academic or project background"
        ],
        "benefitsEn": [
            "Verified official partner program",
            "Hands-on industry mentorship"
        ],
        "verified": true,
        "postedBy": "Goldman Sachs Recruiting"
    },
    {
        "id": "opp-who-2027",
        "title": "World Health Organization (WHO) Internship Program",
        "titleEn": "World Health Organization (WHO) Internship Program",
        "orgName": "World Health Organization",
        "orgNameEn": "World Health Organization",
        "orgLogoText": "WHO",
        "type": "Internship",
        "facultyTrack": "science",
        "targetFaculty": "Science, Bioinformatics & Public Health",
        "targetFacultyEn": "Science, Bioinformatics & Public Health",
        "desc": "Gain practical experience in public health, epidemiology, bioinformatics, and global health policy with WHO technical teams.",
        "descEn": "Gain practical experience in public health, epidemiology, bioinformatics, and global health policy with WHO technical teams.",
        "imageUrl": "https://cdn.who.int/media/images/default-source/careers/dr-tedros-and-interns-1280x800.tmb-1200v.jpg?sfvrsn=898f40fa_12",
        "applyUrl": "https://www.who.int/careers/internship-programme",
        "stipend": "WHO Stipend & Health Insurance",
        "stipendEn": "WHO Stipend & Health Insurance",
        "term": "6 - 24 weeks",
        "termEn": "6 - 24 weeks",
        "location": "Geneva & Regional Offices",
        "locationEn": "Geneva & Regional Offices",
        "applicantsCount": 0,
                "skills": [
            "Bioinformatics",
            "Biostatistics",
            "Public Health",
            "Data Analysis",
            "Research"
        ],
        "requirementsEn": [
            "University student or recent graduate",
            "Relevant academic or project background"
        ],
        "benefitsEn": [
            "Verified official partner program",
            "Hands-on industry mentorship"
        ],
        "verified": true,
        "postedBy": "World Health Organization Recruiting"
    },
    {
        "id": "opp-mlh-2027",
        "title": "MLH Fellowship & Open-Source Engineering Seasons",
        "titleEn": "MLH Fellowship & Open-Source Engineering Seasons",
        "orgName": "Major League Hacking (MLH)",
        "orgNameEn": "Major League Hacking (MLH)",
        "orgLogoText": "MLH",
        "type": "Training Course",
        "facultyTrack": "computing",
        "targetFaculty": "Computers & Information / Engineering",
        "targetFacultyEn": "Computers & Information / Engineering",
        "desc": "Remote software engineering and open-source fellowship collaborating with global maintainers on production repositories.",
        "descEn": "Remote software engineering and open-source fellowship collaborating with global maintainers on production repositories.",
        "imageUrl": "https://assets.mlh.io/cms/mlhcomsocialog_a35a275889.png",
        "applyUrl": "https://www.mlh.com/seasons/2026/events",
        "stipend": "Need-Based Educational Stipend",
        "stipendEn": "Need-Based Educational Stipend",
        "term": "12 weeks",
        "termEn": "12 weeks",
        "location": "Remote (Global)",
        "locationEn": "Remote (Global)",
        "applicantsCount": 0,
                "skills": [
            "Open Source",
            "JavaScript",
            "Python",
            "Git",
            "Full-Stack Web"
        ],
        "requirementsEn": [
            "University student or recent graduate",
            "Relevant academic or project background"
        ],
        "benefitsEn": [
            "Verified official partner program",
            "Hands-on industry mentorship"
        ],
        "verified": true,
        "postedBy": "Major League Hacking (MLH) Recruiting"
    }
];

/* One mapping for an opportunity's type, shared by every surface that filters or prints one.
   The source data states "internship" and "training"; a row saved by an older build can still
   carry the display string that build wrote. Anything missing or unrecognised counts as an
   internship, so a filter never throws on a row without a type. */
window.HYT_OPP_TYPE = (function () {
    function group(raw) {
        var t = String(raw == null ? "" : raw).toLowerCase();
        return t.indexOf("train") >= 0 || t.indexOf("fellow") >= 0 ? "training" : "internship";
    }
    function label(raw) { return group(raw) === "training" ? "Training / Fellowship" : "Internship"; }
    function chip(raw) { return group(raw) === "training" ? "Training" : "Internship"; }
    return { group: group, label: label, chip: chip };
})();

/* Every image a card carries is sized in the same task that inserts the card, so the box a mark
 * sits in is the same box before and after the file arrives and the row cannot reflow. The cards
 * themselves come from the shared renderer, which is not this file's to change; this is the home
 * grid taking responsibility for what it inserts.
 *
 * The loading attribute is deliberately not touched here. A mark in a card is classified by
 * logo-form.js the moment it is swept, and an image that has not been fetched yet reads as "no
 * mark", which freezes the box at its default size and drops the provider name beside it. A
 * deferred mark has to be classified by the renderer that owns the box, not after the fact. */
function sizeCardImages(scope) {
    const imgs = scope.querySelectorAll('img');
    for (const img of imgs) {
        if (!img.getAttribute('decoding')) img.setAttribute('decoding', 'async');
        if (img.hasAttribute('width') && img.hasAttribute('height')) continue;
        // the mark sits in a box of its own and is drawn to fill it, so the box is the size the
        // image reserves: read once, in the task that inserted it, and written as its own width
        // and height so the row cannot reflow when the file lands
        const box = img.parentElement;
        const boxStyle = box ? window.getComputedStyle(box) : null;
        const w = boxStyle ? Math.round(parseFloat(boxStyle.width) || 0) : 0;
        const h = boxStyle ? Math.round(parseFloat(boxStyle.height) || 0) : 0;
        if (w > 0 && h > 0) { img.setAttribute('width', String(w)); img.setAttribute('height', String(h)); }
    }
}

class OpportunitiesManager {
    constructor() {
        this.storageKey = "hyt_opportunities_v6";
        this.opportunities = [];
        this.facultyFilter = "all";
        this.typeFilter = "all";
        // the row length and the ceiling live in js/home-rows.js, read by the page and the renderer
        this.homeLimit = (window.HYT_HOME_ROWS && window.HYT_HOME_ROWS.lengthFor()) || 4;
        this.init();
    }

    init() {
        /* Whether the list already in memory came from a real read (this visit or an earlier one)
           or is the built-in sample set. A page that cannot reach the file needs to know the
           difference before it decides what to draw. */
        this.fromStored = false;
        const stored = localStorage.getItem(this.storageKey);
        if (stored) {
            try {
                this.opportunities = JSON.parse(stored);
                this.fromStored = Array.isArray(this.opportunities) && this.opportunities.length > 0;
            } catch (e) {
                this.opportunities = DEFAULT_OPPORTUNITIES;
                this.save();
            }
        } else {
            this.opportunities = DEFAULT_OPPORTUNITIES;
            this.save();
        }

        this.pruneExpired();
        this.renderCatalog("opportunities-catalog-container");
        /* The read waits for a surface that will draw it. This constructor runs on every page that
           includes the file, and seven page types include it - course details, admin and the student
           board among them - where no opportunity can be drawn at all. Those pages were paying
           51.8 KB on the wire and 1.04 MB decoded for a grid they do not have.

           So: the grid asks for the read when it comes near the viewport, the way the catalogue's
           rows already ask for theirs, and a page with no grid asks for nothing. The read fires
           hyt:opportunitiesUpdated when it lands, which is what repaints the grid - the same event
           the pages already listen for. */
        this.hydrateWhenNeeded();
    }

    /* One read, on the first surface that can draw it. Idempotent: the observer disconnects after
       it fires, and ensureLoaded() hands every later caller the same promise. */
    hydrateWhenNeeded() {
        if (this.hydrateStarted) return;
        const start = () => {
            if (this.hydrateStarted) return;
            this.hydrateStarted = true;
            const run = () => {
                if (typeof this.ensureLoaded === 'function') this.ensureLoaded().catch(() => {});
                else this.syncFromBackend().catch(() => {});
            };
            run();
        };
        const grid = document.getElementById('opportunities-catalog-container');
        if (!grid) return;
        if (typeof IntersectionObserver === 'function') {
            const io = new IntersectionObserver((entries) => {
                if (entries.some((e) => e.isIntersecting)) { io.disconnect(); start(); }
            }, { rootMargin: '600px 0px' });
            io.observe(grid);
            /* A grid that never comes near the viewport still gets its read once the page is idle,
               so a reader who scrolls fast or lands on an anchor is not left with the sample list. */
            if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 4000 });
            else setTimeout(start, 3000);
            return;
        }
        start();
    }

    pruneExpired() {
        const now = Date.now();
        const initialLength = this.opportunities.length;
        this.opportunities = this.opportunities.filter(opp => {
            if (!opp.endDate) return true;
            const end = new Date(opp.endDate + "T23:59:59").getTime();
            return !isNaN(end) && end >= now;
        });
        if (this.opportunities.length !== initialLength) {
            this.save();
        }
        return this.opportunities;
    }

    save() {
        localStorage.setItem(this.storageKey, JSON.stringify(this.opportunities));
    }

    getAll() {
        return this.opportunities;
    }

    getById(id) {
        return this.opportunities.find(o => o.id === id) || null;
    }

    setFilter(faculty, type) {
        if (faculty !== undefined) this.facultyFilter = faculty;
        if (type !== undefined) this.typeFilter = type;
        this.pruneExpired();
        this.renderCatalog("opportunities-catalog-container");
        this.syncFromBackend();
    }

    pruneExpired() {
        const now = Date.now();
        const initialLength = this.opportunities.length;
        this.opportunities = this.opportunities.filter(opp => {
            if (!opp.endDate) return true;
            const end = new Date(opp.endDate + "T23:59:59").getTime();
            return !isNaN(end) && end >= now;
        });
        if (this.opportunities.length !== initialLength) {
            this.save();
        }
        return this.opportunities;
    }

    async syncFromBackend() {
        /* What this read found, returned to the caller that has to decide whether to try again.
           A caller cannot tell "the file answered with the list" from "the file did not answer and
           the stored list is still on screen" by looking at the grid afterwards. */
        const read = { ok: false, shipped: false, count: 0 };
        const prefix = window.location.pathname.includes("/pages/") ? "../" : "";
        let incoming = [];
        try {
            const resp = await (window.HYT_FETCH_RESP || fetch)(`${prefix}data/opportunities.json`);
            if (resp.ok) {
                const json = await resp.json();
                if (Array.isArray(json) && json.length > 0) { incoming = json; read.shipped = true; }
            }
        } catch (e) {}

        // Internships an administrator added by hand ship in data/manual-postings.json, beside the
        // collected file. They are listed with the rest and marked on their card.
        try {
            const handAdded = window.HYT_MANUAL ? await window.HYT_MANUAL.forKind("internship") : [];
            incoming = window.HYT_MANUAL ? window.HYT_MANUAL.merge(incoming, handAdded) : incoming;
        } catch (e) {}

        // Server mode: postings an employer submitted and an admin approved live only on the
        // server, so they are read from it and added to the same list. They go to the front, in
        // the order the server sent them (newest submission first): the list leads with them and
        // the server leads with them. This used to live in a second copy of this method further up
        // the class that the later copy shadowed, so it never ran - and when the read above fell
        // back to the shipped snapshot, the approved postings vanished from the page with no
        // sentence saying so.
        if (window.HYT_SERVER && window.HYT_SERVER.on()) {
            try {
                const rows = await window.HYT_SERVER.opportunities.list();
                const fromServer = (rows || []).filter((row) => row && row.source === "employer"
                    && !incoming.some((o) => String(o.id) === String(row.id)));
                incoming = fromServer.concat(incoming);
            } catch (e) {
                /* Approved postings an employer submitted live only on the server. If this read
                   fails they vanish from a page that still lists everything else, and nothing used
                   to say why. The shipped list still stands; the gap is written down. */
                console.warn('[hyt] approved employer postings are missing from this list: the server read failed', e);
            }
        }

        if (incoming.length === 0 && window.HYT_API && typeof window.HYT_API.getOpportunities === "function") {
            try {
                const list = await window.HYT_API.getOpportunities();
                if (Array.isArray(list) && list.length > 0) incoming = list;
            } catch (e) {}
        }

        if (incoming.length > 0) {
            this.opportunities = incoming.map(o => ({
                ...o,
                endDate: o.endDate || o.deadline,
                imageUrl: o.imageUrl || o.thumbnail,
                /* His issue #2869, "the count": a row whose file records no discipline is not
                   Programming & AI. Stamping "computing" on it put thirteen unclassified rows
                   inside the chip that says Programming & AI - 223 where the file classifies 210 -
                   and a press on that chip then drew rows the data never put there. An empty
                   value keeps them in the page's own "Other / Not recorded" group, so every
                   number on the strip counts what the file says it counts. */
                facultyTrack: o.facultyTrack || o.discipline || "",
                type: o.type || "internship"
            }));
            this.pruneExpired();
            this.save();
            this.fromStored = true;
            this.renderCatalog("opportunities-catalog-container");
            window.dispatchEvent(new CustomEvent("hyt:opportunitiesUpdated"));
        }

        read.count = incoming.length;
        /* There is a list to draw when this read answered, or when a list from an earlier visit is
           already in hand. Neither means the page has nothing honest to show. */
        read.ok = incoming.length > 0 || this.fromStored === true;
        return read;
    }

    /* The page's first load used to rest on one read with one deadline: a cold cache, a slow link
       or one dropped connection and the grid said "The internships list did not answer. Reload the
       page to try again." - advice that costs the reader the whole download again, and on the page
       that proves the internships half of the product.
     *
     * Measured on the deployed build, 2026-12-12: a fresh session whose read of
     * data/opportunities.json was held past ten seconds ended on that sentence at 1440 and at 375,
     * with an empty grid and an empty count line; the same session with the file answering in
     * 1.6s drew 18 cards and "Showing 1-18 of 310 internships & programs".
     *
     * So the read gets a deadline per attempt and is tried again with a short backoff. On a slow
     * but working link the second attempt waits on the request already in flight (js/data-cache.js
     * hands every caller the same one) instead of asking for the file again; on a dropped
     * connection the cache drops the failed entry and the retry is a fresh request.
     *
     * It rejects only after the last attempt, so the page's honest sentence still exists. It just
     * takes more than one lost race to reach it. */
    async ensureLoaded(options) {
        const opts = options || {};
        const attempts = Math.max(1, Number(opts.attempts) || 3);
        const perAttempt = Math.max(250, Number(opts.attemptTimeoutMs) || 8000);
        const backoff = Math.max(0, Number(opts.backoffMs) || 600);
        let lastError = null;

        for (let attempt = 1; attempt <= attempts; attempt += 1) {
            let timer = null;
            try {
                const pending = this.syncFromBackend();
                /* A deadline can abandon this promise; a rejection that arrives after the race is
                   over must not surface as an unhandled rejection in the console. */
                pending.catch(function () {});
                const read = await Promise.race([
                    pending,
                    new Promise(function (_resolve, reject) {
                        timer = setTimeout(function () {
                            reject(new Error('opportunities.json did not answer within ' + perAttempt + 'ms'));
                        }, perAttempt);
                    })
                ]);
                if (read && read.ok) return read;
                lastError = new Error('opportunities.json answered without a list');
            } catch (err) {
                lastError = err;
            } finally {
                if (timer) clearTimeout(timer);
            }
            /* A page that stays silent while it waits is the state tests/held-read-pages.spec.ts
               was written to catch: an empty list and nothing saying why. So the caller is told
               about a failed attempt as it happens, and can say what is going on before the last
               one is spent. */
            if (attempt < attempts && typeof opts.onAttempt === 'function') {
                try { opts.onAttempt(attempt, lastError, attempts); } catch (e) {}
            }
            if (attempt < attempts && backoff > 0) {
                await new Promise(function (resolve) { setTimeout(resolve, backoff * attempt); });
            }
        }

        throw lastError || new Error('opportunities.json did not arrive');
    }

    calculateCountdown(endDateStr) {
        /* A record that states no closing date has no countdown. The badge this fed used to print
           "NaN days left" for such a row, because new Date(undefined + "T23:59:59") is Invalid
           Date and every comparison against NaN is false - an invented time in the plainest form.
           No date, no countdown: null, and the card draws no badge. */
        if (!endDateStr) return null;
        const end = new Date(String(endDateStr).slice(0, 10) + "T23:59:59").getTime();
        if (!isFinite(end)) return null;
        const now = Date.now();
        const diff = end - now;
        

        if (diff <= 0) {
            return {
                status: "closed",
                text: "Application Closed",
                badgeClass: "badge-danger",
                days: 0,
                hours: 0
            };
        }

        const days = Math.floor(diff / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

        if (days === 0) {
            return {
                status: "urgent",
                text: `${hours}h left!`,
                badgeClass: "badge-danger",
                days,
                hours
            };
        } else if (days <= 7) {
            return {
                status: "closing-soon",
                text: `${days}d ${hours}h left`,
                badgeClass: "badge-warning",
                days,
                hours
            };
        } else {
            return {
                status: "open",
                text: `${days} days left`,
                badgeClass: "badge-success",
                days,
                hours
            };
        }
    }

    renderMatchRing(score) {
        const radius = 20;
        const circumference = 2 * Math.PI * radius;
        const strokeDashoffset = circumference - (score / 100) * circumference;

        return `
            <div class="match-ring-box" title="${score}% ATS Compatibility Match">
                <svg viewBox="0 0 48 48">
                    <circle class="match-ring-bg" cx="24" cy="24" r="${radius}" fill="none" stroke-width="3.5" />
                    <circle class="match-ring-meter" cx="24" cy="24" r="${radius}" fill="none" stroke-width="3.5"
                            stroke-dasharray="${circumference}" stroke-dashoffset="${strokeDashoffset}" />
                </svg>
                <span class="match-ring-text">${score}%</span>
            </div>
        `;
    }

    renderFilterChips() {
        

                const facultyOptions = [
            { id: "all", label: "All disciplines" },
            { id: "computing", label: "Computing & AI" },
            { id: "engineering", label: "Engineering" },
            { id: "business", label: "Business & FinTech" },
            { id: "science", label: "Science & Bio" },
            { id: "law", label: "Law & IP Rights" }
        ];

        return `
            <div class="opp-filter-bar">
                <span style="font-size: 0.8rem; font-weight: 700; color: var(--color-muted-foreground); margin-inline-end: 0.4rem;">
                    Filter by Discipline:
                </span>
                ${facultyOptions.map(opt => `
                    <button type="button" class="opp-filter-chip ${this.facultyFilter === opt.id ? "active" : ""}" aria-pressed="${this.facultyFilter === opt.id ? "true" : "false"}"
                            onclick="window.hytOpportunities.setFilter('${opt.id}', undefined)">
                        ${opt.label}
                    </button>
                `).join("")}
            </div>
        `;
    }

    renderCatalog(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        

        // Filter items
        let filtered = this.opportunities;
        if (this.facultyFilter !== "all") {
            filtered = filtered.filter(o => o.facultyTrack === this.facultyFilter);
        }
        if (this.typeFilter !== "all") {
            // the type filter compares groups, never raw display strings, and a row with no
            // type at all reads as an internship instead of throwing
            var wantType = window.HYT_OPP_TYPE.group(this.typeFilter);
            filtered = filtered.filter(function (o) { return window.HYT_OPP_TYPE.group(o.type) === wantType; });
        }

        // Render filter chips above grid
        const parentSection = container.parentElement;
        const filterHtml = this.renderFilterChips();
        const existingBar = parentSection ? parentSection.querySelector(".opp-filter-bar") : null;
        if (existingBar) {
            existingBar.outerHTML = filterHtml;
        } else {
            container.insertAdjacentHTML("beforebegin", filterHtml);
        }

        let gridHtml = "";
        if (filtered.length === 0) {
            gridHtml = `
                <div class="panel" style="grid-column: 1 / -1; text-align: center; padding: 3rem 1.5rem;">
                    <div style="margin-bottom: 0.8rem;"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" style="opacity: 0.5;"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg></div>
                    <h3 style="margin: 0 0 0.5rem; font-size: 1.2rem;">No opportunities matched this filter</h3>
                    <p style="color: var(--color-muted-foreground); font-size: 0.9rem; margin-bottom: 1.2rem;">
                        Try selecting another track or view all available opportunities.
                    </p>
                    <button type="button" class="btn btn-secondary" onclick="window.hytOpportunities.setFilter('all', 'all')">
                        Reset Filters
                    </button>
                </div>
            `;
        } else if (window.HYT_CARDS && typeof window.HYT_CARDS.renderUnifiedCard === 'function') {
            const inPages = typeof window !== 'undefined' && window.location.pathname.includes('/pages/');
            const ceiling = (window.HYT_HOME_ROWS && window.HYT_HOME_ROWS.ceiling) || 10;
            const homeLimit = Math.min(ceiling, this.homeLimit || 3);
            // reviewed cards lead the row, in review order; the rest keep catalog order behind them
            /* Same rule as the courses row: the home row is a rotating draw from the pool, so a
               refresh shows a different set of postings rather than the same nine every time. */
            const ordered = (inPages || !window.HYT_HOME_ROWS || typeof window.HYT_HOME_ROWS.rotate !== 'function')
                ? filtered
                : window.HYT_HOME_ROWS.rotate(filtered, 'internship');
            const visibleList = inPages ? ordered : ordered.slice(0, homeLimit);
            gridHtml = visibleList.map(opp => window.HYT_CARDS.renderUnifiedCard(opp, 'internship', { inPages })).join('');
            if (!inPages && parentSection) {
                let moreBtn = parentSection.querySelector('#home-opps-view-all');
                if (!moreBtn) {
                    moreBtn = document.createElement('div');
                    moreBtn.id = 'home-opps-view-all';
                    moreBtn.style.cssText = 'text-align: center; margin-top: 1.5rem; display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap;';
                    container.insertAdjacentElement('afterend', moreBtn);
                }
                // a few more at a time up to ten, then the row hands over to the full directory
                const left = filtered.length - visibleList.length;
                moreBtn.innerHTML = (left > 0 && homeLimit < ceiling)
                    ? `<button type="button" class="btn btn-secondary" style="padding: 0.7rem 1.5rem; font-weight: 700;" onclick="window.hytHomeMoreOpps()">Show more internships ↓</button>`
                      + `<a href="pages/internships.html" class="btn btn-primary" style="padding: 0.7rem 1.5rem; font-weight: 700;">See all ${filtered.length} internships${(() => { const posted = filtered.filter((o) => o && o.source === 'employer').length; if (!posted) return ''; const fromCatalogue = filtered.length - posted; return ' (' + fromCatalogue.toLocaleString() + ' from the catalogue + ' + posted.toLocaleString() + ' posted by ' + (posted === 1 ? 'an employer' : 'employers') + ')'; })()} →</a>`
                    : `<a href="pages/internships.html" class="btn btn-secondary" style="padding: 0.7rem 1.75rem; font-weight: 700;">See all ${filtered.length} internships${(() => { const posted = filtered.filter((o) => o && o.source === 'employer').length; if (!posted) return ''; const fromCatalogue = filtered.length - posted; return ' (' + fromCatalogue.toLocaleString() + ' from the catalogue + ' + posted.toLocaleString() + ' posted by ' + (posted === 1 ? 'an employer' : 'employers') + ')'; })()} →</a>`;
            }
        } else {
            gridHtml = filtered.map(opp => {
                const countdown = this.calculateCountdown(opp.endDate);
                const title = opp.titleEn || opp.title;
                const orgName = opp.orgNameEn || opp.orgName;
                const desc = opp.descEn || opp.desc;
                const targetFaculty = opp.targetFacultyEn || opp.targetFaculty;
                const stipend = opp.stipendEn || opp.stipend;
                const term = opp.termEn || opp.term || "8-12 weeks";
                const location = opp.locationEn || opp.location || "Cairo";
                const matchRingHtml = '';
                const skillsList = opp.skills || ["Core Competencies"];

                const image = window.HYT_CARDS ? window.HYT_CARDS.opportunityImage(opp) : '';
                const thumbnailHtml = image ? `
                    <div class="opp-card-thumbnail" style="width: 100%; height: 130px; border-radius: 12px; overflow: hidden; margin-bottom: 0.9rem; background: var(--color-muted); border: 1px solid var(--color-border);">
                        <img src="${image}" alt="${title}" loading="lazy" style="width: 100%; height: 100%; object-fit: cover; display: block;" onerror="var p=this.parentElement;if(p)p.style.display='none';" />
                    </div>` : '';

                const isFav = window.HYT_CATALOG ? window.HYT_CATALOG.isFavorite('internship', opp.id) : false;
                const orgLogoSrc = window.HYT_LOGOS
                    ? window.HYT_LOGOS.getLogoForProvider(orgName, 'Corporate')
                    : '';

                // the stored kind decides: a wordmark already spells the name, a symbol needs it
                // beside it, and a file with no classification keeps the name and drops the mark
                const orgKind = window.hytLogoKind ? window.hytLogoKind(orgLogoSrc) : null;
                const showOrgMark = !!orgLogoSrc && orgKind !== 'ambiguous';
                const showOrgName = orgKind !== 'wordmark';
                const logoInnerHtml = showOrgMark
                    ? `<img src="${orgLogoSrc}" alt="${orgName}" style="width: 100%; height: 100%; object-fit: contain; padding: 2px;" onerror="this.outerHTML='${opp.orgLogoText || 'H'}';" />`
                    : (opp.orgLogoText || 'H');

                return `
                    <article class="opp-card opp-card-modern tilt-target" data-faculty="${opp.facultyTrack || "general"}" data-id="${opp.id}">
                        <div>
                            ${thumbnailHtml}
                            <div class="opp-header-row">
                                <div class="opp-brand-info">
                                    <div class="opp-brand-logo${orgKind === 'wordmark' ? ' opp-brand-logo--wordmark' : ''}">
                                        ${logoInnerHtml}
                                    </div>
                                    <div>
                                        <div class="opp-company-name">
                                            ${showOrgName ? orgName : ''}
                                            ${opp.verified ? '<span style="color: var(--color-accent); font-weight: 700;" title="Accredited Partner">✓</span>' : ""}
                                        </div>
                                        <h3 class="opp-role-title">${title}</h3>
                                    </div>
                                </div>
                                ${matchRingHtml}
                            </div>

                            <p style="font-size: 0.88rem; color: var(--color-muted-foreground); margin: 0.75rem 0 0.5rem; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                                ${desc}
                            </p>

                            <!-- Facts Grid -->
                            <div class="opp-facts-grid">
                                <div class="opp-fact-pill">
                                    <span class="fact-label">Stipend:</span>
                                    <span style="font-weight: 600;">${stipend}</span>
                                </div>
                                <div class="opp-fact-pill">
                                    <span class="fact-label" style="display: inline-flex; align-items: center; gap: 0.25rem;">
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                        Term:
                                    </span>
                                    <span style="font-weight: 600;">${term}</span>
                                </div>
                                <div class="opp-fact-pill">
                                    <span class="fact-label">Location:</span>
                                    <span style="font-weight: 600;">${location}</span>
                                </div>
                                <div class="opp-fact-pill">
                                    <span class="fact-label">Applied:</span>
                                    ${opp.applicantsCount ? `<span style="font-weight: 600;">${opp.applicantsCount} ${opp.applicantsCount === 1 ? 'student' : 'students'}</span>` : ''}
                                </div>
                            </div>

                            <!-- Skills tags -->
                            <div class="opp-skills-list">
                                ${skillsList.map(s => `<span class="opp-skill-chip">${s}</span>`).join("")}
                            </div>
                        </div>

                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.6rem;">
                                <span class="tag-pill" style="font-size: 0.75rem; background: var(--color-muted); color: var(--color-foreground);">
                                    ${targetFaculty}
                                </span>
                                ${countdown ? `<span class="tag-pill opp-countdown-badge ${countdown.badgeClass}" style="font-size: 0.75rem; display: inline-flex; align-items: center; gap: 0.3rem;">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                    ${countdown.text}
                                </span>` : ''}
                            </div>

                            <div class="opp-footer-actions" style="display: flex; align-items: center; gap: 0.5rem;">
                                <a href="${/^https?:\/\//i.test(String(opp.applyUrl || '')) ? opp.applyUrl : '#'}" target="_blank" rel="noopener noreferrer" class="btn btn-primary" style="flex: 1; font-size: 0.88rem; font-weight: 700; padding: 0.45rem 1rem; text-align: center; text-decoration: none;">
                                    ${(window.HYT_OPP_LABEL && typeof window.HYT_OPP_LABEL.labelFor === 'function')
                                        ? window.HYT_OPP_LABEL.labelFor(opp, opp.applyUrl)
                                        : ((window.HYT_CATALOG && typeof window.HYT_CATALOG.isSiteRoot === 'function')
                                            ? (window.HYT_CATALOG.isSiteRoot(opp.applyUrl) ? 'Visit their site' : 'Apply Now')
                                            : (/^https?:\/\/[^/]+\/?$/i.test(String(opp.applyUrl || '')) ? 'Visit their site' : 'Apply Now')) + ' →'}
                                </a>
                                <button type="button" class="btn btn-secondary icon-action-btn" onclick="window.openOpportunityDetails('${opp.id}')" title="View Full Details" aria-label="View Full Details" style="padding: 0.45rem 0.65rem; display: inline-flex; align-items: center; justify-content: center;">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                        <circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
                                    </svg>
                                </button>
                                <button type="button" class="btn btn-secondary bookmark-btn icon-action-btn ${isFav ? 'active' : ''}" onclick="window.toggleBookmarkOpportunity('${opp.id}', this)" title="${isFav ? 'Saved Opportunity' : 'Save Opportunity'}" aria-label="${isFav ? 'Saved Opportunity' : 'Save Opportunity'}" style="padding: 0.45rem 0.65rem; display: inline-flex; align-items: center; justify-content: center; ${isFav ? 'color: var(--warn-500);' : ''}">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'var(--warn-500)' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="bookmark-icon">
                                        <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>
                                    </svg>
                                </button>
                            </div>
                        </div>
                    </article>
                `;
            }).join("");
        }

        container.innerHTML = gridHtml;
        sizeCardImages(container);
        if (window.HYT_CARDS && typeof window.HYT_CARDS.startLiveTimers === 'function') {
            window.HYT_CARDS.startLiveTimers();
        }
        if (typeof window !== 'undefined' && window.init3DTiltCards) {
            window.init3DTiltCards();
        }
    }
}

window.hytOpportunities = new OpportunitiesManager();

// Refresh catalog when language changes
window.addEventListener("hyt:langChanged", () => {
    if (window.hytOpportunities) {
        window.hytOpportunities.renderCatalog("opportunities-catalog-container");
    }
});
