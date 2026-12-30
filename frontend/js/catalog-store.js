/**
 * HuntYourTrack — Unified Catalog, Logo Resolver & State Store
 * Hydrates all verified courses from MongoDB / Backend API or static frontend/data/courses-catalog.json,
 * resolves curated partner logos from frontend/assets/logos/ (never AI-generated),
 * and manages per-user favorites, enrollments, onboarding preferences, and notifications.
 */
(function (window) {
    'use strict';

    /* Track-level skill fallback: one entry per track that clears the bar, at least ten rows and at
       least a quarter of them publishing a skill list. Each lists the skills that appear in at
       least 12% of that track's publishing rows. Built from frontend/data/courses-catalog.json by
       scripts/enrichment/build-track-skills.js; regenerate rather than editing by hand. A track
       that does not clear the bar is absent on purpose, and it is absent rather than guessed: a
       track whose courses publish nothing says nothing. Regenerated after the whole-word skill
       match, which is why more tracks clear the bar than before. */
    const TRACK_SKILL_FALLBACK = {
        'ai-deeplearning': { skills: ['Machine Learning', 'Generative AI', 'Python', 'Deep Learning', 'Algorithms'] },
        'cybersecurity': { skills: ['Cybersecurity'] },
        'cloud-devops': { skills: ['AWS', 'Google Cloud', 'Azure'] },
        'data-science': { skills: ['Data Science', 'Excel', 'SQL', 'Python', 'Power BI'] },
        'software-engineering': { skills: ['Python', 'Algorithms'] },
        'fintech': { skills: ['Finance', 'Excel'] },
        'web-development': { skills: ['JavaScript', 'React', 'Python'] }
    };

    const FAVORITES_KEY = 'hyt_favorites_v1';
    const ENROLLED_KEY = 'hyt_enrolled_courses_v1';
    /* The wizard's answers, waiting for the account they belong to.
     *
     * Browser-wide, not per-account, on purpose: the wizard is usually answered before anyone
     * signs in, so there is no account to key it to yet. The moment there is one, pushOnboarding()
     * sends it to the server and drops this copy - the answers live on the account from then on,
     * and the same key is read by auth.js right after a sign-up. */
    const PENDING_ONBOARDING_KEY = 'hyt_onboarding_pending_v1';

    // One formatter decides what a stored value looks like as words, and it lives in js/labels.js
    // so the catalog, the jobs board, the provider directory and the admin console cannot drift
    // apart again. These two names stay because the cards already call them.
    const LABELS = window.HYT_LABELS;
    function labelCase(value) {
        return LABELS ? LABELS.labelCase(value) : String(value == null ? '' : value);
    }
    window.hytLabelCase = labelCase;
    const NOTIF_READ_KEY = 'hyt_notifications_read_v1';

    function getAssetPrefix() {
        return window.location.pathname.includes('/pages/') ? '../' : '';
    }

    /* The employer's own mark, by kind, from the map the harvest writes. A posting page publishes
       a logo or a careers banner, never a photograph of the job, so the cover draws what the page
       publishes: a banner fills the 16:9 band, a logo sits contained on a plate, and a record with
       neither keeps the strip. The kind comes from the map, never from the file's dimensions. */
    window.HYT_OG_IMAGES = window.HYT_OG_IMAGES || { map: {}, ready: false };
    (function loadOgImages() {
        const url = `${getAssetPrefix()}data/card-images-og.json`;
        (window.HYT_FETCH_RESP || fetch)(url).then((r) => (r.ok ? r.json() : null)).then((data) => {
            if (!data) return;
            window.HYT_OG_IMAGES.map = data;
            window.HYT_OG_IMAGES.ready = true;
            document.dispatchEvent(new CustomEvent('hyt:og-images'));
        }).catch(() => {});
    })();

    function ogImageFor(kind, item) {
        const url = String(item && (item.applyUrl || item.apply_url || item.source_url || item.url) || '').trim();
        if (!url) return null;
        const rec = window.HYT_OG_IMAGES.map[`${kind}:${url}`];
        return rec && rec.url ? rec : null;
    }

    function opportunityImage(item) {
        /* A posting's picture is stored by this server and served from /api/v1/media/<id>. That is a
           site path, not a remote URL and not a repository asset, so without this line a posting with
           a picture still drew its initials plate - the image was stored and never shown. */
        const stored = [item.imageUrl, item.thumbnail]
            .map((value) => String(value || '').trim())
            .find((value) => /^\/api\/v1\/media\/[A-Za-z0-9_-]{22}$/.test(value));
        if (stored) return stored;
        const remote = [item.imageUrl, item.thumbnail].find(value => /^(?:https?:)?\/\//i.test(value || ''));
        if (remote) return remote;
        // Old browser caches may still carry the page-relative values.
        const file = [item.file, item.localFallbackThumbnail, item.imageUrl, item.thumbnail]
            .map(value => String(value || '').trim().replace(/^(?:\.\.\/|\.\/)?assets\//, ''))
            .find(value => /^(?:logos|opportunities)\/[\w .()\-/]+$/i.test(value) &&
                value.split('/').every(part => part && part !== '.' && part !== '..'));
        return file ? `${getAssetPrefix()}assets/${file.split('/').map(encodeURIComponent).join('/')}` : '';
    }

    // Maps provider/institution/platform names to existing curated & official logos in frontend/assets/logos/
    // Local marks downloaded from each provider's own logo_url, keyed by name and slug.
    // Loaded once; until it arrives the hand-curated marks below are used, and boxes are
    // patched as soon as it lands.
    window.HYT_LOGO_FILES = window.HYT_LOGO_FILES || { byName: {}, bySlug: {}, ready: false };
    (function loadLogoManifest() {
        const url = `${getAssetPrefix()}data/provider-logos.json`;
        (window.HYT_FETCH_RESP || fetch)(url).then((r) => (r.ok ? r.json() : null)).then((data) => {
            if (!data) return;
            window.HYT_LOGO_FILES.byName = data.byName || {};
            window.HYT_LOGO_FILES.bySlug = data.bySlug || {};
            /* The two halves of a provider's mark, and the names that reach a row under another
               spelling: the card draws the symbol, the details page and the provider page draw
               both, and "Microsoft Learn" is the same company as "Microsoft". */
            window.HYT_LOGO_FILES.pairBySlug = data.pairBySlug || {};
            window.HYT_LOGO_FILES.aliasByName = data.aliasByName || {};
            if (data.kindByFile && window.HYT_LOGO_KIND) {
                window.HYT_LOGO_KIND.byFile = data.kindByFile;
                window.HYT_LOGO_KIND.ready = true;
                document.dispatchEvent(new CustomEvent('hyt:logo-kinds'));
            }
            window.HYT_LOGO_FILES.ready = true;
            document.querySelectorAll('.hyt-logo-box[data-logo-name]').forEach((box) => {
                const name = String(box.getAttribute('data-logo-name') || '');
                const file = window.HYT_LOGO_FILES.byName[name.toLowerCase()];
                const img = box.querySelector('img');
                if (!img) return;
                /* The card's chip draws the pair's symbol, which is not the file byName names when
                   the provider's mark was cut out of its lockup: Amazon Web Services' row names the
                   lockup, and a chip that points at the lockup draws the word where the box wants
                   the mark. The pair is asked first and byName is the fallback. */
                const pair = typeof logoPairFor === 'function' ? logoPairFor(name, box.getAttribute('data-logo-platform') || '') : null;
                const want = pair ? (pair.symbol || pair.wordmark) : (file ? `${getAssetPrefix()}assets/logos/${file}` : '');
                if (want && !img.src.endsWith(want.split('/').pop())) img.src = want;
            });
        }).catch(() => {});
    })();


    /* ── what colour a mark's own ink is ─────────────────────────────────────────
       Measured from the files by scripts/ci/mark-ink.js and shipped in
       frontend/data/mark-ink.json. The chip paints a mark in the mark's own colours on a white
       plate, so a mark drawn in white ink is invisible there: the initials come out on load and
       the card is left with an empty white square. Ten files are exactly that. The record says
       which, and the chip inverts those - the same treatment the provider strip already gives a
       light-ink mark, because a white mark is one drawn for a dark background.
       A file with no ink at all has nothing to invert, so it keeps its initials: a mark that is
       not drawn must not leave an empty plate. */
    window.HYT_MARK_INK = window.HYT_MARK_INK || { byFile: {}, ready: false };
    (function loadMarkInk() {
        const url = `${getAssetPrefix()}data/mark-ink.json`;
        (window.HYT_FETCH_RESP || fetch)(url).then((r) => (r.ok ? r.json() : null)).then((data) => {
            if (!data || !data.byFile) return;
            window.HYT_MARK_INK.byFile = data.byFile;
            window.HYT_MARK_INK.ready = true;
            document.dispatchEvent(new CustomEvent('hyt:mark-ink'));
        }).catch(() => {});
    })();
    function markInkOf(src) {
        const file = String(src || '').split('/').pop().split('?')[0];
        const entry = window.HYT_MARK_INK.byFile[file];
        return entry && entry.kind ? entry.kind : '';
    }

    /* A mark whose own ink cannot reach 3:1 on the white plate is drawn with a rim, in his words of
       19 December: where the ground is white, give the letters an outline so they read against it.
       The record already carries the number; this only reads it, so no mark is outlined by hand and
       a mark that stops being faint stops being outlined the next time the record is measured. */
    function markHaloOf(src) {
        const file = String(src || '').split('/').pop().split('?')[0];
        const entry = window.HYT_MARK_INK.byFile[file];
        return !!(entry && entry.kind === 'dark' && typeof entry.white === 'number' && entry.white < 3);
    }

    // Every lookup below returns the mark together with the name it belongs to. The name is
    // not decoration: when the institution has no mark the slot draws the platform's, and the
    // alt, the initials and the color have to name the mark that is actually there.
    /* Acronyms whose logo file is filed under the institute's full name. Each line names the
       same organisation twice, so nothing here is a substring or a guess. */
    const MARK_ALIASES = {
        'nti egypt': 'national telecommunication institute'
    };

    function localLogoFor(provider, platform) {
        const byName = window.HYT_LOGO_FILES.byName || {};
        const key = String(provider || '').trim().toLowerCase();
        if (key && byName[key]) return { src: `${getAssetPrefix()}assets/logos/${byName[key]}`, name: String(provider || '').trim() };
        /* A provider filed under its full name while the record names it by its letters: the
           file is the same organisation's, so the alias is written down rather than guessed. */
        const alias = MARK_ALIASES[key];
        if (alias && byName[alias]) return { src: `${getAssetPrefix()}assets/logos/${byName[alias]}`, name: String(provider || '').trim() };
        /* The platform's file is not the provider's mark. A provider with no file of its own falls to
           its name, never to the platform's logo - the APA card drew Coursera's mark that way. */
        const plat = String(platform || '').trim().toLowerCase();
        if (!key && plat && byName[plat]) return { src: `${getAssetPrefix()}assets/logos/${byName[plat]}`, name: String(platform || '').trim() };
        return null;
    }

    /* A provider's mark is two halves, and the registry records both: the symbol (the four
       squares, the eye) and the wordmark (the word). The card draws the symbol alone in its box,
       the details page and the provider page draw the two together. A provider with one half
       records one, and this returns the half it has - nothing is invented and nothing is cropped. */
    function logoPairFor(provider, platform) {
        const files = window.HYT_LOGO_FILES || {};
        const pairBySlug = files.pairBySlug || {};
        const pairByFile = files.pairByFile || {};
        const aliasByName = files.aliasByName || {};
        const byName = files.byName || {};
        const bySlug = files.bySlug || {};
        const key = String(provider || '').trim().toLowerCase();
        if (!key) return null;
        let slug = aliasByName[key] || '';
        let file = byName[key] || '';
        if (!slug && file) {
            for (const candidate in bySlug) {
                if (bySlug[candidate] === file) { slug = candidate; break; }
            }
        }
        if (!slug && bySlug[key]) slug = key;
        /* A file with no slug behind it is still a file this registry knows: eighty-one names are
           in that state, so the pair is found by the file itself rather than by a slug that does
           not exist for it. */
        const pair = (slug ? pairBySlug[slug] : null) || (file ? pairByFile[file] : null) || null;
        if (!pair) return null;
        const prefix = `${getAssetPrefix()}assets/logos/`;
        /* Which file the card will actually draw, and what the registry says that file is: a cut mark
           that carries no word, or the word itself. His rule of 20 December rests on this - a picture
           that already spells the company is not spelled again in text beside it. */
        const kindByFile = files.kindByFile || {};
        const drawnFile = pair.symbol || pair.wordmark || '';
        /* What the file is, asked of the one reader of the classification (js/logo-kind.js), which
           carries the recorded exceptions to the measurement - a wordmark whose wide ink box measured
           as a symbol would otherwise put the provider's name on the card twice. The file's own data
           is the fallback for a page that loads no classifier. */
        const drawnKind = drawnFile
            ? ((window.hytLogoKind && window.hytLogoKind(drawnFile)) || kindByFile[drawnFile] || (pair.symbol ? 'symbol' : 'wordmark'))
            : '';
        return {
            symbol: pair.symbol ? prefix + pair.symbol : '',
            wordmark: pair.wordmark ? prefix + pair.wordmark : '',
            /* the recorded fact, carried to the renderer: without it the list in
               scripts/logos/wordmark-halves.json drives nothing */
            wordmarkIsWord: !!pair.wordmarkIsWord,
            /* the width the word is drawn at, when the file cannot say it itself: a vector has no
               natural width to hold it back, and the word it replaced had one */
            wordmarkDrawWidth: pair.wordmarkDrawWidth || 0,
            drawnKind: drawnKind
        };
    }

    // Logos come from the shipped manifest: a slug with a file renders that file, a slug
    // without one is a monogram by design. The manifest is the source of truth, not the folder.
    const LOGO_MANIFEST = { byKey: null, pending: null };
    function logoKey(value) {
        return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    }
    function loadLogoManifest() {
        if (LOGO_MANIFEST.byKey || LOGO_MANIFEST.pending) return LOGO_MANIFEST.pending;
        const url = `${getAssetPrefix()}assets/logos/manifest.json`;
        LOGO_MANIFEST.pending = fetch(url).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
            const map = {};
            const list = (data && data.provider_logos) || {};
            Object.keys(list).forEach(function (slug) {
                const entry = list[slug];
                if (!entry || !entry.file) return;
                // an entry that says the mark is not rendered is provenance, not a file to draw
                if (entry.rendered === false) return;
                map[logoKey(slug)] = entry.file;
                if (entry.name) map[logoKey(entry.name)] = entry.file;
            });
            LOGO_MANIFEST.byKey = map;
            return map;
        }).catch(function () { LOGO_MANIFEST.byKey = {}; return LOGO_MANIFEST.byKey; });
        return LOGO_MANIFEST.pending;
    }
    function manifestLogoFor(provider, platform) {
        const map = LOGO_MANIFEST.byKey;
        if (!map) { loadLogoManifest(); return null; }
        /* The platform is only ever a qualifier on the provider, never a mark of its own: a
           course on Coursera by an institution with no file of its own drew Coursera's mark. */
        const candidates = [
            [logoKey(provider), provider],
            [logoKey(provider) + logoKey(platform), provider || platform]
        ];
        for (let i = 0; i < candidates.length; i++) {
            const file = candidates[i][0] && map[candidates[i][0]];
            if (file) return { src: `${getAssetPrefix()}assets/logos/${file}`, name: String(candidates[i][1] || '').trim() };
        }
        return null;
    }
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', loadLogoManifest);
        else loadLogoManifest();
    }

    // Two sources, both explicit: the shipped manifest entry for this provider, then the
    // shipped byName/bySlug maps. Nothing is invented from a name or a slug, because a
    // substring match is not an identification: "nti" is inside Santiago and "cisco" is
    // inside San Francisco, and the card drew the wrong brand for 57 providers that way.
    // A provider with no entry is a monogram by design.
    //
    // A resolver that decides something has to report what it decided. This one returns the
    // mark and the name of the organization it belongs to, and every caller prints that name.
    /* ── the picture on a card ──────────────────────────────────────────────────
       Built by scripts/build/card-images.js into frontend/data/card-images.json, one entry per
       record: tier 1 is the record's own image from its source page, tier 2 is a designed
       placeholder for its track or discipline. The card asks this map only when the record
       carries no image of its own, so nothing that already had a picture changes. */
    function cardArt(kind, id) {
        const map = window.HYT_CARD_IMAGES;
        if (!map || !id || typeof map.for !== 'function') return null;
        const entry = map.for(kind, id);
        if (!entry) return null;
        /* A record with its own picture still belongs to a track, and that track's plate is what
           the cover falls back to if the provider's URL 403s or the file is gone. It is drawn from
           the same seed as the plate a record with no picture would get, so a card whose image
           fails looks like a card, not like a failed image. */
        /* A job's harvested picture is written as `url` in the map, a course's as `src`; the card
           read only `src`, so every harvested job picture fell through to its track plate. */
        const entrySrc = entry.src || entry.url || '';
        if (entrySrc) {
            const plateFor = (entry.track && map && typeof map.plate === 'function')
                ? map.plate(entry.track, entry.key || (kind + ':' + id)) : '';
            /* Two kinds of picture in one map: a provider's own, which is an absolute URL, and a
               stored file in this repository, which is written as a site path ("assets/card-images/...").
               A site path has to be resolved here, once, because the same card is served from the
               root and from /pages/: read raw, it resolves against whichever page drew it, so three
               search cards asked for /pages/assets/... and got a 404 while the same three loaded on
               courses. One place, so no page can read it differently. */
            const src = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(entrySrc) || entrySrc.charAt(0) === '/'
                ? entrySrc
                : getAssetPrefix() + entrySrc;
            /* stored: this picture is a file in this repository, not a provider's URL, so the card
               serves it and a change at the source cannot swap it under a reader. */
            /* masked: the masking pass changed this poster's art. Provenance, not a selector: a
               record with a picture URL draws that URL whether or not the pass touched it.
               below. */
            return { src: src, designed: false, stored: !!entry.stored, masked: !!entry.masked, track: entry.track || '', fallback: plateFor };
        }
        if (entry.track) {
            /* The plate is drawn here, from the record's own id, so no two cards in a track show
               the same picture and nothing is stored as a file. */
            const plate = (map && typeof map.plate === 'function')
                ? map.plate(entry.track, entry.key || (kind + ':' + id)) : '';
            if (!plate) return null;
            return { src: plate, designed: true, track: entry.track };
        }
        return null;
    }
    if (typeof window !== 'undefined') window.HYT_CARD_ART = cardArt;

    function resolveMark(provider, platform) {
        const fromManifest = manifestLogoFor(provider, platform);
        if (fromManifest) return fromManifest;
        const local = localLogoFor(provider, platform);
        if (local) return local;
        return { src: '', name: String(provider || platform || '').trim() };
    }

    function getLogoForProvider(provider, platform) {
        return resolveMark(provider, platform).src;
    }

    function getWordmarkLogoForProvider(provider, platform) {
        // the manifest carries the wordmark entries; a name is never matched by substring here
        return getLogoForProvider(provider, platform);
    }

    /* Words that carry no name of their own. An initial taken from one of them spells nothing:
       "University of Colorado System" drew UO and "Courses for Dummies" drew CF, two letters that
       name no organisation at all. They are skipped when the initials are chosen, so those names
       draw UC and CD. The particles are the same defect in another language: "Universidade de Sao
       Paulo" drew UD and "Estacio de Sa University" drew ED, the second letter taken from "de".
       A name made only of these words keeps them, because the slot still has to draw letters and
       they are the only ones the name offers. */
    const MONOGRAM_SKIP_WORDS = [
        'of', 'the', 'for', 'and', 'in', 'at', 'a', 'an',
        'de', 'da', 'do', 'del', 'du', 'des', 'la', 'le', 'el', 'van', 'von'
    ];

    /* What a record is called, in one word, everywhere: the card's badge, the search dropdown's
       badge, the card's back heading and the details page's prose. Coursera publishes guided
       projects and some catalogue rows are that type - the details page's button used to say "View
       project" while the card above it said COURSE. The type comes from the record itself, and the
       API carries it (backend/lib/shapes.js courseOut), so no surface has to guess.
       HOW MANY rows are that type is counts.json's `guidedProjects`, and it is not written here:
       a comment that names a figure is a second copy of a value, and this one said 161 long after
       the catalogue held twenty times that. */
    function recordKindWord(item, flags) {
        const isCourse = flags && flags.isCourse;
        const isJob = flags && flags.isJob;
        if (isJob) return 'Job';
        if (isCourse && String((item && item.type) || '').trim() === 'Guided Project') return 'Project';
        return isCourse ? 'Course' : 'Internship';
    }

    function getMonogramText(name) {
        /* The rule is card-identity.js's, so a posting card and a course card cannot draw two
           different sets of initials for the same name - the posting card drew UO where this drew
           UC. The copy below is the fallback for a page that has not loaded the module (a node
           test reading this file), not a second rule: the guard fails on a third copy. */
        if (typeof window !== 'undefined' && window.HYT_CARD_IDENTITY
            && typeof window.HYT_CARD_IDENTITY.initials === 'function') {
            return window.HYT_CARD_IDENTITY.initials(name);
        }
        /* An accented letter is the same letter, so it is folded to its base before anything else:
           "Fundação" is one word, not "Funda" and "o". Read as a space, the accent split the word
           and the second initial came from the fragment - FO for Fundação Instituto de
           Administração, CN for École normale supérieure. */
        const folded = String(name || 'HYT').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const words = folded.replace(/[^a-zA-Z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
        const named = words.filter((word) => MONOGRAM_SKIP_WORDS.indexOf(word.toLowerCase()) === -1);
        const from = named.length ? named : words;
        // Two letters only: a 26px slot clips a third letter, and a clipped mark reads as a bug.
        if (from.length >= 2) return (from[0][0] + from[1][0]).toUpperCase();
        return (from[0] || 'HYT').slice(0, 2).toUpperCase();
    }

    // Deterministic hue per organization so a logo-less mark looks deliberate and stays
    // recognizable between visits instead of reading as a grey placeholder.
    function getMonogramHue(name) {
        if (typeof window !== 'undefined' && window.HYT_CARD_IDENTITY
            && typeof window.HYT_CARD_IDENTITY.hue === 'function') {
            return window.HYT_CARD_IDENTITY.hue(name);
        }
        const text = String(name || 'HYT');
        let hash = 0;
        for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 360;
        return hash;
    }

    /* Whether this pass draws a card's cover mark at all. One answer, from card-identity.js: a
       course card's band is dressed here after render, a posting card draws its own band in its
       markup, and running this pass over a posting card is the second set of initials that made
       one employer appear twice on every picture-less posting. */
    function coverPassDraws(card, name) {
        const CI = typeof window !== 'undefined' ? window.HYT_CARD_IDENTITY : null;
        if (!CI || typeof CI.identity !== 'function') return true;
        const kind = card && card.classList && card.classList.contains('hyt-job-card') ? 'job' : 'course';
        return CI.identity({ kind: kind, name: name }).coverPass !== false;
    }

    /* One builder for the initials tile, because it now has two callers: the cards draw it when a
       provider has no mark, and the provider page draws it when its mark cannot be drawn - a file
       that 404s, or a wordmark too small to be the heading it is asked to be. A fallback that
       renders as nothing is worse than one that renders as initials: nobody reports an absence. */
    function monogramMarkup(name, size) {
        const mono = getMonogramText(name);
        const safeName = String(name || '').replace(/"/g, '&quot;');
        const hue = getMonogramHue(name);
        const fontPx = Math.max(8, Math.round(size * 0.34));
        return `<span class="hyt-logo-box hyt-logo-monogram" data-logo-name="${safeName}" title="${safeName}" style="--mono-h:${hue};width:${size}px;height:${size}px;font-size:${fontPx}px;">${mono}</span>`;
    }

    function renderLogoBox(provider, platform, size = 24) {
        // the name comes from the mark, not from the arguments: a card can draw the platform's
        // mark for an institution that has none, and the alt must not claim the other one
        const mark = resolveMark(provider, platform);
        const logoSrc = mark.src;
        const name = String(mark.name || provider || platform || 'Partner');
        const mono = getMonogramText(name);
        const safeName = name.replace(/"/g, '&quot;');
        const hue = getMonogramHue(name);
        const fontPx = Math.max(8, Math.round(size * 0.34));
        /* A mark with no ink at all cannot be drawn: the slot is a monogram, not an empty plate. */
        const ink = logoSrc ? markInkOf(logoSrc) : '';
        if (logoSrc && ink === 'blank') {
            return monogramMarkup(name, size);
        }
        if (logoSrc) {
            // The initials are always in the slot; a mark that loads covers them. A missing or
            // broken file therefore leaves initials, never an empty box.
            // A wordmark carries the name inside the mark: give it a wide slot and let it
            // stand alone, while a square mark keeps the name printed beside it. That only
            // holds when the mark spells the name printed beside it: a card drawing the
            // platform's wordmark for an institution that has none keeps its own line.
            const kind = window.hytLogoKind ? window.hytLogoKind(logoSrc) : null;
            const sameOrg = !provider || String(provider).trim().toLowerCase() === name.trim().toLowerCase();
            // a file with no stored classification keeps the name and drops the mark
            if (window.HYT_LOGO_KIND && window.HYT_LOGO_KIND.ready && kind === 'ambiguous') {
                return monogramMarkup(name, size);
            }
            const shape = (kind === 'wordmark' && sameOrg) ? 'wide' : (kind === 'symbol' ? 'square' : '');
            /* A JPEG has no transparency, so whitening the mark to sit on a dark band would fill the
               whole slot with white and leave nothing to see: the file keeps its own colours. */
            const opaqueFile = /\.jpe?g($|\?)/i.test(String(logoSrc));
            const halo = markHaloOf(logoSrc);
            return `<span class="hyt-logo-box" data-logo-name="${safeName}" title="${safeName}" data-shape="${shape}"${ink ? ` data-ink="${ink}"` : ''}${halo ? ' data-halo="1"' : ''} data-mark-owner="${sameOrg ? 'self' : 'other'}"${opaqueFile ? ' data-opaque="1"' : ''} data-logo-file="${String(logoSrc).split('/').pop()}" style="--mono-h:${hue};width:${size}px;height:${size}px;font-size:${fontPx}px;">${mono}<img src="${logoSrc}" alt="${safeName}" loading="lazy" decoding="async" onload="var p=this.parentElement;if(p){for(var i=p.childNodes.length-1;i>=0;i--){if(p.childNodes[i].nodeType===3)p.removeChild(p.childNodes[i]);}}" onerror="var p=this.parentElement;if(p)p.dataset.shape='square';this.remove();" /></span>`;
        }
        return monogramMarkup(name, size);
    }

    /* His order of 19 December: a wordmark is not drawn on a cover. Copied into the cover chip it
       became a plate as wide as the lockup and covered the course image; a provider whose only file
       is a wordmark therefore draws no mark on the cover, and its name stays on the card. A square
       icon - the file the registry classifies as a symbol - draws exactly as before. */
    function coverBadge(provider, platform, size) {
        /* The mark's home on a card is the small box above the title, drawn once from the
           registry's pair. A cover badge drawing the same provider a second time is the same fact
           twice on one card, which is the fault he named; the cover keeps its picture and its kind
           word, and the provider is named once, in the box. */
        return '';
    }

    // a wordmark already spells the provider name, so the line beside it drops that part and keeps
    // what it adds: the platform, the course, the instructor. The name never appears twice.
    function withoutProviderName(text, provider) {
        var full = String(text || '').trim();
        var name = String(provider || '').trim().toLowerCase();
        if (!full || !name) return full;
        var kept = full.split(/\s*\u00b7\s*/).filter(function (part) {
            return part.trim().toLowerCase() !== name;
        });
        return kept.join(' \u00b7 ').trim();
    }

    // the same rule applied to a card already on the page, so a card drawn before the
    // classification arrived is corrected the moment it does
    function applyOrgNameRule(root) {
        if (!window.HYT_LOGO_KIND || !window.HYT_LOGO_KIND.ready || !window.hytLogoKind) return;
        const scope = root && root.querySelectorAll ? root : document;
        // the front of the card prints the provider in a <strong> beside the mark, the back in the
        // org row; both step aside when the mark beside them already spells the name
        scope.querySelectorAll('.hyt-card-prov > .hyt-logo-box img').forEach((img) => {
            if (window.hytLogoKind(img.getAttribute('src') || '') !== 'wordmark') return;
            const creditEl = img.parentElement.parentElement.querySelector(':scope > .hyt-card-credit, :scope > strong');
            const nameEl = creditEl ? (creditEl.tagName === 'STRONG' ? creditEl : creditEl.querySelector(':scope > strong')) : null;
            if (!nameEl) return;
            // a wordmark spells a name, and the line steps aside only when it is the same name.
            // A card drawing the platform's wordmark still has to print the institution.
            const markName = String(img.getAttribute('alt') || '').trim().toLowerCase();
            const lineName = String(nameEl.textContent || '').trim().toLowerCase();
            if (!markName || markName !== lineName) return;
            nameEl.hidden = true;
            nameEl.style.display = 'none';
        });
        scope.querySelectorAll('.hyt-card-org-row .hyt-logo-box img').forEach((img) => {
            const row = img.closest('.hyt-card-org-row');
            const nameEl = row && row.querySelector('.hyt-card-org-name');
            if (!nameEl) return;
            if (window.hytLogoKind(img.getAttribute('src') || '') !== 'wordmark') return;
            if (!nameEl.dataset.fullText) nameEl.dataset.fullText = nameEl.textContent;
            const left = withoutProviderName(nameEl.dataset.fullText, img.getAttribute('alt') || '');
            // Writing the same string still replaces the text node, and the page-wide observers read
            // that as a change and re-measure every card. This pass runs on a timer, so a quiet page
            // paid for that four times a second. Write only what is different.
            if (nameEl.textContent !== left) nameEl.textContent = left;
            const hideName = !left.trim();
            if (nameEl.hidden !== hideName) nameEl.hidden = hideName;
        });
    }

    /* ── who made the course, and where you get it ────────────────────────────
       The record carries two names: the partner it files the course under (provider) and the
       platform it lives on (platform). Neither is the author of a Coursera course. Coursera
       names the instructor on every course page, and scripts/ingestion/coursera-instructors.js
       writes those names from Coursera's own public API into data/course-instructors.json,
       keyed by our course id. That file is the only source of an instructor here: nothing is
       derived from a title, and a row with no entry prints nothing rather than "Unknown".

       One rule, used by the card, the back of the card and the cover fallback:
         author  the instructor Coursera names; else the provider, unless the provider is the
                 platform itself (364 rows file the platform as the provider, and "edX" is not
                 the author of a Harvard course), in which case there is no author to print
         where   the platform, with the institution in front of it when the author is a person
       A record with neither prints neither. */
    const CREDITS = Object.create(null);
    let creditsGenerated = '';
    let creditsReady = false;

    function instructorNames(id) {
        const names = CREDITS[String(id || '')];
        return Array.isArray(names) ? names : [];
    }

    function courseCredit(item) {
        const id = String((item && item.id) || '');
        const provider = String((item && (item.provider || item.orgName || item.orgNameEn)) || '').trim();
        const platform = String((item && item.platform) || '').trim();
        const names = instructorNames(id);
        const same = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
        const has = (haystack, needle) => !!needle && String(haystack).toLowerCase().indexOf(String(needle).toLowerCase()) >= 0;
        const author = names.length ? names[0] : (same(provider, platform) ? '' : provider);
        const rest = names.length > 1 ? ` +${names.length - 1}` : '';
        // the institution behind a named instructor, when it is not the platform wearing that
        // name and the author does not already say it: "BITS Pilani Instructors Group" does not
        // need "BITS Pilani Institute of Technology & Science, Pilani" repeated under it
        const headWord = (text) => String(text || '').trim().toLowerCase().split(/[\s,]+/)[0] || '';
        const redundant = has(author, provider) || has(provider, author) || (headWord(provider) && headWord(provider) === headWord(author));
        const house = (names.length && provider && !same(provider, platform) && !same(provider, author) && !redundant) ? provider : '';
        let where = '';
        if (platform && !same(platform, author) && !has(author, platform)) where = house ? `${house} on ${platform}` : `on ${platform}`;
        else where = house;
        const full = [names.join(', '), house, platform].filter(Boolean).join(' \u00b7 ') || author;
        return { id, author, rest, where, full, names, provider, platform };
    }

    /* A card drawn before the file lands shows the provider, which is what it showed before this
       change, and is corrected in place the moment the names arrive - the same way a logo box is
       corrected when the mark manifest lands. Only the text is written, and only when it differs. */
    function paintCredit(card) {
        if (!card || !card.querySelector) return;
        /* The author's slot moved with the card's redesign: it is the person on the credit line
           now, with the provider named above the title, so this looks for the person and nothing
           else. Left pointing at the old .hyt-card-credit it found nothing and the author never
           upgraded from the provider the card was drawn with. */
        const strong = card.querySelector('[data-credit-line] .hyt-where-person');
        if (!strong) return;
        const credit = courseCredit({ id: card.getAttribute('data-id'), provider: card.getAttribute('data-provider'), platform: card.getAttribute('data-platform') });
        const head = credit.author ? `${credit.author}${credit.rest}` : '';
        if (strong.textContent !== head) strong.textContent = head;
        if (strong.hidden !== !head) strong.hidden = !head;
        if (strong.getAttribute('title') !== credit.full) strong.setAttribute('title', credit.full);
        const whereEl = card.querySelector('[data-credit-line] .hyt-card-where');
        if (whereEl) {
            if (whereEl.textContent !== credit.where) whereEl.textContent = credit.where;
            if (whereEl.hidden !== !credit.where) whereEl.hidden = !credit.where;
        }
    }

    function patchCredits(root) {
        const scope = root && root.querySelectorAll ? root : document;
        if (scope.classList && scope.classList.contains('hyt-unified-card')) paintCredit(scope);
        scope.querySelectorAll('.hyt-unified-card[data-id]').forEach(paintCredit);
    }

    /* When the names arrive, not before. The file is 2.23 MB raw / 696 KB gzipped, and it was
       fetched the moment this script ran - in the same second as the catalogue and the first
       photographs, on the same link, for a line of text painted onto cards that are already drawn.
       So the read waits for the first card to exist, and every card drawn before it keeps the
       provider it was drawn with, which is what patchCredits() below corrects in place. */
    function whenFirstCardDrawn(fn) {
        /* A page with no DOM - the node suite runs this file in a vm against a stub document - has no
           card to wait for, so the read goes out at once, which is what it did before this deferral
           existed. The harness is not widened to satisfy this call: a document without querySelector
           is not a document this code pretends to read. */
        const hasDom = typeof document !== 'undefined' && !!document && typeof document.querySelector === 'function';
        if (!hasDom) { fn(); return; }
        if (document.querySelector('.hyt-unified-card')) { setTimeout(fn, 400); return; }
        if (typeof MutationObserver !== 'function' || !document.documentElement) { setTimeout(fn, 1200); return; }
        let done = false;
        const start = () => { if (done) return; done = true; observer.disconnect(); setTimeout(fn, 400); };
        const observer = new MutationObserver(() => { if (document.querySelector('.hyt-unified-card')) start(); });
        observer.observe(document.documentElement, { childList: true, subtree: true });
        /* a page that draws no card still needs its names: the details page prints one */
        setTimeout(start, 6000);
    }

    (function loadCourseCredits() {
        const url = `${getAssetPrefix()}data/course-instructors.json`;
        const read = () => (window.HYT_FETCH_JSON ? window.HYT_FETCH_JSON(url) : fetch(url).then((r) => (r.ok ? r.json() : null)));
        whenFirstCardDrawn(() => read().then((doc) => {
            const map = (doc && doc.courses) || {};
            for (const id of Object.keys(map)) {
                const names = (Array.isArray(map[id]) ? map[id] : []).map((n) => String(n || '').trim()).filter(Boolean);
                if (names.length) CREDITS[id] = names;
            }
            creditsGenerated = String((doc && doc.generated) || '');
            creditsReady = true;
            /* the file names where it came from, and the page needs that to decide whether it may
               say the names came from there: a record from another platform prints no sentence */
            window.HYT_COURSE_CREDITS = { ready: true, generated: creditsGenerated, source: String((doc && doc.source) || ''), count: Object.keys(CREDITS).length };
            patchCredits(document);
        }).catch(() => {
            // no names today: every card keeps the provider it already showed, and nothing is invented
            creditsReady = true;
            window.HYT_COURSE_CREDITS = { ready: true, generated: '', source: '', count: 0 };
        }));
    })();

    /* ── the list page's index ─────────────────────────────────────────────────
       frontend/data/catalogue-index.json carries the thirteen fields the count line, the groups,
       the filter rail and the search read, one array per row, written from the catalogue by
       scripts/build/catalogue-index.js. A page that draws 24 cards does not need the 7.6 MB
       catalogue to count 34,454 rows: it reads this, and takes each drawn card's own row from the
       shard its id hashes to (frontend/js/course-shard.js), which the details page already uses.

       Search matches the fields this index carries - title, provider, track, skills are the ranker's
       business elsewhere - and not the description: shipping descriptions for the search box measured
       3.98 MB gzipped, about four seconds at 8 Mbps on the first keystroke, which is not a cost to
       put in front of a search box. Nothing here is fetched until something asks for it. */
    let catalogueIndexPromise = null;
    let catalogueIndexRows = null;

    function rowsFromIndex(doc) {
        const fields = (doc && doc.fields) || [];
        const rows = (doc && doc.rows) || [];
        return rows.map((row) => {
            const out = {};
            for (let i = 0; i < fields.length; i += 1) out[fields[i]] = row[i];
            return out;
        });
    }

    function loadCatalogueIndex() {
        if (catalogueIndexPromise) return catalogueIndexPromise;
        const url = `${getAssetPrefix()}data/catalogue-index.json`;
        const read = window.HYT_FETCH_JSON ? window.HYT_FETCH_JSON(url) : fetch(url).then((r) => (r.ok ? r.json() : null));
        catalogueIndexPromise = read.then((doc) => {
            catalogueIndexRows = rowsFromIndex(doc);
            document.dispatchEvent(new CustomEvent('hyt:catalogue-index', { detail: { rows: catalogueIndexRows } }));
            return catalogueIndexRows;
        }).catch(() => {
            /* No index today: the caller falls back to the catalogue it already loads, which is
               what every page did before this file existed. */
            catalogueIndexRows = null;
            return null;
        });
        return catalogueIndexPromise;
    }

    /* The rows, when they have already arrived; null until then. A caller that cannot wait for a
       promise asks this, and takes the catalogue path if it is still null. */
    function catalogueIndexRowsNow() {
        return catalogueIndexRows;
    }

    function formatAttribution(course) {
        const provider = (course && (course.provider || course.orgName)) || 'Partner Institution';
        const platform = (course && course.platform) || '';
        if (course && course.instructor) {
            return `${course.instructor} · ${provider}`;
        }
        if (platform && !provider.toLowerCase().includes(platform.toLowerCase().split(' ')[0])) {
            return `${provider} · ${platform}`;
        }
        return provider;
    }

    /* The plate a full mark sits on has to be legible in both themes: a mark drawn in dark ink
       cannot be read on the dark theme's plate, and a mark drawn in the plate's own colour cannot
       be read on the light one. The record already says which is which, so the renderer stamps the
       measured kind on the plate and the stylesheet decides the surface. */
    function stampLockupInk(root) {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('[data-lockup-file]').forEach((plate) => {
            const kind = markInkOf(plate.getAttribute('data-lockup-file'));
            /* unmeasured is not "no treatment": it is the dark-ink treatment, because that is what
               almost every measured mark is, and a mark with no plate at all is the one nobody can
               see. A mark measured light keeps inverting. */
            plate.setAttribute('data-ink', kind || 'unmeasured');
        });
    }
    document.addEventListener('hyt:mark-ink', () => stampLockupInk(document));

    window.HYT_RECORD_KIND = { kindWord: recordKindWord };

    window.HYT_LOGOS = {
        getLogoForProvider,
        logoPairFor,
        markInkOf,
        markHaloOf,
        stampLockupInk,
        /* the initials a mark with no file draws, from the one rule that skips the words that name
           nobody: a page that builds its own initials draws "UO" for University of Colorado */
        getMonogramText,
        monogramMarkup,
        renderLogoBox,
        formatAttribution
    };

    const VERIFIED_CORE_SEED = [
        {
            id: 'course-ai-02',
            title: "CS50's Introduction to Artificial Intelligence with Python",
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '7 weeks (10-15 hrs/week)',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            reviewsCount: 3150,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/ai/',
            thumbnail: 'https://img.youtube.com/vi/qK46ET1xk2A/maxresdefault.jpg',
            skills: ['Python', 'Search Algorithms', 'Neural Networks', 'NLP', 'Optimization'],
            description: 'Explore the concepts and algorithms at the foundation of modern artificial intelligence.'
        },
        {
            id: 'course-web-01',
            title: 'CS50 Web Programming with Python and JavaScript',
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'fullstack-web',
            faculty: 'computers-ai',
            duration: '12 weeks (6-9 hrs/week)',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            reviewsCount: 2890,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/web/',
            thumbnail: 'https://img.youtube.com/vi/24Kf3v7kZyE/maxresdefault.jpg',
            skills: ['HTML5', 'CSS3', 'JavaScript', 'Python', 'Django', 'SQL'],
            description: 'Design and implement web apps with Python, JavaScript, and SQL using Django and React.'
        },
        {
            id: 'course-web-02',
            title: 'Full Stack Open: Deep Dive into Modern Web Development',
            provider: 'University of Helsinki',
            platform: 'University of Helsinki',
            track: 'fullstack-web',
            faculty: 'computers-ai',
            duration: '14 weeks (10 hrs/week)',
            isFree: true,
            certificate: 'Free Official University Certificate',
            reviewsCount: 3420,
            language: 'English',
            enrollmentUrl: 'https://fullstackopen.com/en/',
            thumbnail: 'https://fullstackopen.com/static/EYE_green_wide-0a72f74a959f54d0f3e4bb8c67f6f158.jpg',
            skills: ['React', 'Node.js', 'Express', 'MongoDB', 'TypeScript', 'GraphQL'],
            description: 'Learn React, Redux, Node.js, MongoDB, GraphQL and TypeScript in one modern JavaScript curriculum.'
        },
        {
            id: 'course-ai-04',
            title: "CS50's Introduction to Programming with Python",
            provider: 'Harvard University',
            platform: 'edX / Harvard CS50',
            track: 'ai-deeplearning',
            faculty: 'computers-ai',
            duration: '9 weeks (3-9 hrs/week)',
            isFree: true,
            certificate: 'Free Certificate / Audit',
            reviewsCount: 5120,
            language: 'English',
            enrollmentUrl: 'https://cs50.harvard.edu/python/',
            thumbnail: 'https://prod-discovery.edx-cdn.org/media/course/image/2cc794d0-316d-42f7-bbfd-25c34e4cd5df-033e46d516c0.small.png',
            skills: ['Python', 'Unit Testing', 'File I/O', 'OOP', 'Regular Expressions'],
            description: 'An introduction to programming using Python, designed for students with or without prior coding experience.'
        },
        {
            id: 'course-sec-02',
            title: 'Introduction to Cybersecurity',
            provider: 'Cisco Networking Academy',
            platform: 'Cisco NetAcad',
            track: 'cybersecurity',
            faculty: 'computers-ai',
            duration: '6 hours (Self-paced)',
            isFree: true,
            certificate: 'Free Digital Badge',
            reviewsCount: 2410,
            language: 'English',
            enrollmentUrl: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
            thumbnail: 'https://www.netacad.com/p/ff9e491c-49be-4734-803e-a79e6e83dab1/7dc6e66c-935b-4905-b315-61b12ecb801a/image.png',
            skills: ['Network Security', 'Threat Detection', 'Cryptography', 'Cyber Ethics'],
            description: 'Learn the fundamentals of protecting networks, devices, and personal data from cyber threats.'
        }
    ];

    // the rule the jobs page applies: a link a visitor can open, and nothing the collector
    // marked stale because its own page answered 404 or 410
    function usableJob(j) {
        return !!(j && typeof j.apply_url === 'string' && /^https?:\/\//i.test(j.apply_url) && !j.stale);
    }

    /* A posting's identity is the id the account stores it under, and there is one rule for it:
       js/job-identity.js, which backend/lib/job-identity.js re-exports. This function used to
       build `job-<slug of the url>` here, so the browser named a posting something the server had
       never held: POST /saves answered "Job not found" for every job, and the save stayed in the
       browser that made it. The second argument is accepted and ignored, because the callers that
       passed a `taken` set only ever needed it to keep two postings apart, and the stored id is
       already unique per posting (verified over all 2,500 rows by tests/job-identity.test.js). */
    function jobIdentity(j) {
        const rule = window.HYT_JOB_IDENTITY;
        if (!rule || typeof rule.jobExternalId !== 'function') {
            throw new Error('js/job-identity.js must load before js/catalog-store.js: without it a posting has no id the account can store.');
        }
        return rule.jobExternalId(j);
    }

    /* The ids this browser stored for saved postings before the rule above was shared. They read
       `job-<slug>`, they match no posting any more, and a person who saved three jobs last week
       would see them listed as three saves that are not shown. Each one is translated back to the
       posting it named, once, and the store is rewritten: a format we retired must not leave
       people reading a lie about their own saves. */
    function legacyJobSlug(j) {
        const url = String((j && (j.landed_url || j.apply_url)) || '');
        const slug = url.replace(/^https?:\/\//i, '').toLowerCase()
            .replace(/^www\./, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 60)
            .replace(/-+$/, '');
        return 'job-' + (slug || 'posting');
    }

    /* Returns the number of ids rewritten, and writes only when something changed. `rows` is the
       postings the caller already holds, so this never fetches anything. */
    function migrateLegacyJobSaves(rows) {
        if (!Array.isArray(rows) || !rows.length) return 0;
        const stored = safeReadJson(getUserScopedKey('hyt_job_saved_v1'), []);
        if (!Array.isArray(stored) || !stored.length) return 0;
        const byLegacy = new Map();
        rows.forEach((j) => {
            const slug = legacyJobSlug(j);
            if (!byLegacy.has(slug)) byLegacy.set(slug, jobIdentity(j));
        });
        let changed = 0;
        const next = Array.from(new Set(stored.map((id) => {
            const key = String(id);
            const mapped = byLegacy.get(key);
            if (!mapped || mapped === key) return key;
            changed++;
            return mapped;
        })));
        if (changed) safeWriteJson(getUserScopedKey('hyt_job_saved_v1'), next);
        return changed;
    }

    let _coursesCache = VERIFIED_CORE_SEED.slice();
    // The seed is what the store holds before the catalog arrives, and what it keeps if the read
    // fails. A page can tell the two apart instead of printing five records as the catalog.
    let _catalogueLoaded = false;
    let _tracksCache = [];
    let _jobsCache = null;
    let _jobsPromise = null;
    let _syncPromise = null;

    function getCurrentUser() {
        try {
            if (window.HYT_API && typeof window.HYT_API.getSession === 'function') {
                const apiSession = window.HYT_API.getSession();
                if (apiSession && typeof apiSession === 'object') return apiSession;
            }
            const raw = window.sessionStorage.getItem('hyt_mock_user')
                || window.localStorage.getItem('hyt_mock_user')
                || window.sessionStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_session_user')
                || window.localStorage.getItem('hyt_user');
            if (raw && raw.startsWith('{')) return JSON.parse(raw);
        } catch (e) {}
        return null;
    }

    function isAuthenticated() {
        try {
            const user = getCurrentUser();
            if (!user) return false;
            /* A cached user object is what the page draws from; it is not proof of a session. The
               token is (api.js writes it at sign-in and clears it with the account object on a
               401), and on the static build the demo session in this browser is. Accepting
               user.email here is what kept a removed account drawn as signed in - the pill, the
               menu and "signed in" - on every page that never asks the server. */
            const hasToken = Boolean(
                (window.HYT_API && typeof window.HYT_API.getToken === 'function' && window.HYT_API.getToken())
                || window.sessionStorage.getItem('hyt_token')
                || window.localStorage.getItem('hyt_token')
            );
            return hasToken;
        } catch (e) {
            return false;
        }
    }

    /* the list a visitor's saves go to before there is an account (getUserScopedKey appends
       `_guest` when nobody is signed in), named here so the offer card reads the same key */
    const GUEST_FAVORITES_KEY = 'hyt_favorites_v1_guest';

    function getUserScopedKey(baseKey) {
        const user = getCurrentUser();
        const suffix = user && user.email ? '_' + user.email.toLowerCase().replace(/[^a-z0-9@._-]/g, '') : '_guest';
        return baseKey + suffix;
    }

    function safeReadJson(key, fallback) {
        try {
            const raw = window.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch (e) {
            return fallback;
        }
    }

    function safeWriteJson(key, value) {
        try {
            window.localStorage.setItem(key, JSON.stringify(value));
        } catch (e) {}
    }

    /* ── one store for saves ────────────────────────────────────────────────────
       A save used to live in two places: the account (GET /saves) and a key in this
       browser, scoped by whoever happened to be signed in when the page ran. The
       dashboard drew its saved grid from the account while every card drew its own
       bookmark from the browser key, so a saved course could sit in the saved grid
       with an unsaved bookmark on it, and the same save was read under a different
       key on a page that had not loaded the session yet. With the server on, the
       account is the record: it is loaded into this one object and every card, every
       grid and every toggle reads it. The browser key stays as the mirror the static
       build and a signed-out visitor use. */
    let _serverFavs = null;

    /* A save row's own `id` is the row's number in `saved_items`, not the id of anything a page
       can draw. This used to fall back to it when the join came back empty, which put a number
       into the favourites that matches no course and no posting: the map counted it as a save it
       could not draw and every card read it as unsaved. A row with no external id names nothing,
       so it is dropped here and counted, and the caller can say how many it could not place.
       Provider saves are not favourites either: following a provider is HYT_FOLLOWS, which the
       map reads directly, so a `provider` row belongs to neither list. */
    function favListsFromRows(rows) {
        const courses = [];
        const opportunities = [];
        let unplaceable = 0;
        (Array.isArray(rows) ? rows : []).forEach((row) => {
            if (!row) return;
            const type = row.item_type || row.itemType;
            if (type !== 'course' && type !== 'internship' && type !== 'job') return;
            const external = row.course_external || row.internship_external || row.job_external;
            if (!external) { unplaceable++; return; }
            const key = String(external);
            if (type === 'course') courses.push(key);
            else opportunities.push(key);
        });
        favListsFromRows.unplaceable = unplaceable;
        return { courses, opportunities };
    }

    // Hand-added courses and internships, read once and shared. They ship beside the catalog.
    const _handAddedPromise = {};
    function loadHandAdded(kind) {
        if (_handAddedPromise[kind]) return _handAddedPromise[kind];
        _handAddedPromise[kind] = (window.HYT_MANUAL && typeof window.HYT_MANUAL.forKind === 'function')
            ? window.HYT_MANUAL.forKind(kind).catch(() => [])
            : Promise.resolve([]);
        return _handAddedPromise[kind];
    }

    /* Which list this store is holding: '' for the catalogue and the rows added by hand, 'ar' for
       the Arabic catalogue. That second list is not a set of translations: 1,731 of its 1,757 rows
       come from providers the English catalogue does not carry at all - Almentor and Rwaq alone
       contribute 1,478 - so it is a second catalogue in its own right, and it was never a set of
       translations of the first. It is kept out of the default pool so neither list is padded with
       the other, and a page asks for it by name, with ?catalog=ar (?edition=ar still answers, so a
       link shared before the word changed keeps working). Nothing else calls this, so no other
       surface's pool changes by a row. */
    let _catalogueView = '';
    let _arabicViewPromise = null;
    function loadArabicCatalogue(kind) {
        if (String(kind) !== 'ar') return Promise.resolve(_coursesCache.slice());
        if (_arabicViewPromise) return _arabicViewPromise;
        _arabicViewPromise = loadArabicCompactCourses().then(function (list) {
            _coursesCache = list.slice();
            _catalogueLoaded = true;
            _catalogueComplete = true;
            _catalogueView = 'ar';
            window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: _coursesCache.length, arabic: _coursesCache.length } }));
            return _coursesCache.slice();
        });
        return _arabicViewPromise;
    }

    /* The admin console is the one surface that has to hold both catalogues at once: its Catalog
       panel lists every row the site publishes, and until this existed the panel read a pool the
       Arabic rows had never entered, so its own total left 1,757 published rows out while the
       comment above it said they were in the table. This appends them to the pool already in hand,
       once. No public page calls it: a page that wants the Arabic list by itself asks for it with
       ?catalog=ar. */
    let _arabicMerged = false;
    function includeArabicCatalogue() {
        if (_arabicMerged) return Promise.resolve(_coursesCache.slice());
        return loadArabicCompactCourses().then(function (list) {
            const known = new Set(_coursesCache.map(function (c) { return String(c && c.id); }));
            const fresh = list.filter(function (c) { return !known.has(String(c && c.id)); });
            if (fresh.length) _coursesCache = _coursesCache.concat(fresh);
            _arabicMerged = true;
            window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: _coursesCache.length, arabic: list.length } }));
            return _coursesCache.slice();
        });
    }

    /* True only when the store holds the whole catalog. A surface that prints a count reads this
       instead of comparing against counts.json on its own. */
    let _catalogueComplete = false;

    let _arabicPromise = null;
    function loadArabicCompactCourses() {
        if (_arabicPromise) return _arabicPromise;
        /* One read of one file. js/data-cache.js already holds a promise per data file for the
           whole page, and the console's catalogue views read this same file through it - two
           readers with two fetches was the page downloading it twice. */
        const shared = window.HYT_FETCH_JSON
            ? window.HYT_FETCH_JSON(`${getAssetPrefix()}data/courses-arabic.json`)
            : fetch(`${getAssetPrefix()}data/courses-arabic.json`).then(r => (r.ok ? r.json() : []));
        _arabicPromise = Promise.resolve(shared)
            .then(list => (Array.isArray(list) ? list : []))
            .catch(() => []);
        return _arabicPromise;
    }


    /* One row of the Arabic catalogue by id, and nothing else changed. A details page that swapped
       the whole pool to answer one question would change what every other reader on that page sees,
       and this list is a second catalogue rather than a set of translations of the first. */
    function getArabicCourseById(id) {
        const want = String(id || '');
        if (!want) return Promise.resolve(null);
        return loadArabicCompactCourses().then(function (list) {
            return list.find(function (c) { return String(c && c.id) === want; }) || null;
        });
    }

    async function hydrateCatalogFromApiOrJson() {
        if (_syncPromise) return _syncPromise;
        _syncPromise = (async () => {
            // Hydrate the master track vocabulary in parallel (non-blocking)
            (window.HYT_FETCH_RESP || fetch)(`${getAssetPrefix()}data/tracks-hierarchy.json`)
                .then(r => (r.ok ? r.json() : null))
                .then(th => {
                    if (th && Array.isArray(th.trackTitles)) {
                        _tracksCache = th.trackTitles;
                        window.HYT_TRACK_HIERARCHY = th;
                    }
                })
                .catch(() => {});

            // On the home page the globe is the first thing a visitor sees. Hold the 6.7 MB
            // catalog until it has painted, so parsing never competes with the first frame.
            await new Promise(function (res) {
                if (!document.getElementById('hyt-hero-galaxy-canvas') || window.__hytGlobeFirstPaint) return res();
                var n = 0;
                var iv = setInterval(function () {
                    n++;
                    if (window.__hytGlobeFirstPaint || n > 120) { clearInterval(iv); res(); }
                }, 100);
            });

            // 1. The derived index first (scripts/build/catalogue-index.js), then the catalogue itself
            //    if the index is not there.
            /* The index is one row of the fields the count line, the group heads, the filter rail and
               the search read: 7.07 MB raw, 1.62 MB gzipped, against 38.23 MB raw and 7.93 MB
               gzipped for the catalogue. A card's own prose and the link to its provider are not in
               it - those are read from the course shard the card's id hashes to, when the card is
               drawn (fillCardRecords below), so the page no longer pays for 34,454 descriptions to
               draw twenty-four cards. A row read this way carries __index, which is what tells the
               card renderer its description is still on its way. */
            const indexUrl = `${getAssetPrefix()}data/catalogue-index.json`;
            const indexCourses = await (async function readShippedIndex() {
                try {
                    const doc = await window.HYT_FETCH_JSON(indexUrl);
                    if (!doc || !Array.isArray(doc.fields) || !Array.isArray(doc.rows) || !doc.rows.length) return null;
                    const fields = doc.fields;
                    const rows = new Array(doc.rows.length);
                    const instructorAt = fields.indexOf('instructor');
                    for (let i = 0; i < doc.rows.length; i += 1) {
                        const values = doc.rows[i] || [];
                        const row = {};
                        for (let f = 0; f < fields.length; f += 1) row[fields[f]] = values[f];
                        row.__index = true;
                        rows[i] = row;
                        /* The name the card prints under its title comes with the index, so the
                           card is drawn with it instead of waiting for course-instructors.json the
                           way it used to. The file still loads and still fills every row the index
                           does not name; this is the same map, seeded earlier. */
                        if (instructorAt >= 0 && row.instructor) {
                            const id = String(row.id);
                            if (!CREDITS[id]) CREDITS[id] = [String(row.instructor)];
                        }
                    }
                    if (instructorAt >= 0) {
                        creditsReady = true;
                        window.HYT_COURSE_CREDITS = { ready: true, generated: '', source: 'catalogue-index', count: Object.keys(CREDITS).length };
                    }
                    window.__HYT_CATALOGUE_FROM_INDEX = { url: indexUrl, rows: rows.length };
                    return rows;
                } catch (e) {
                    /* no index, no claim: the catalogue below is what the page had before this file
                       existed, and a page that cannot read either still says so in its own words */
                    return null;
                }
            })();

            // 2. The catalogue itself: the fallback when the index is missing, and what every row's
            //    own record comes from (the shards are cut from this same file).
            const dataUrl = `${getAssetPrefix()}data/courses-catalog.json`;
            /* One retry, and the outcome recorded. This is a 37MB read, and one attempt made a slow
               link the difference between a page and an error page: the reader waited, the request
               failed once, and the page offered "try again" for a read that would very likely have
               answered on a second attempt. The record is what lets the page's own message name the
               file and its size instead of asking the reader to guess what failed. */
            const baseCourses = indexCourses || await (async function readShippedCatalogue() {
                const record = { url: dataUrl, attempts: 0, ok: false, rows: 0, bytes: 0, error: '' };
                for (let attempt = 1; attempt <= 2; attempt += 1) {
                    record.attempts = attempt;
                    try {
                        const data = await window.HYT_FETCH_JSON(dataUrl);
                        if (Array.isArray(data) && data.length > 0) {
                            record.ok = true;
                            record.rows = data.length;
                            try {
                                /* The resource entry is keyed by the absolute URL, not by the
                                   relative one this read uses. The decoded size is the file's own
                                   size, which is the number a reader recognises ("37MB"); the
                                   encoded size is what crossed the wire. */
                                const entry = performance.getEntriesByName(new URL(dataUrl, location.href).href).pop();
                                record.bytes = Math.round((entry && (entry.decodedBodySize || entry.encodedBodySize || entry.transferSize)) || 0);
                                record.wireBytes = Math.round((entry && (entry.encodedBodySize || entry.transferSize)) || 0);
                            } catch (err) { /* nothing to measure */ }
                            window.__HYT_CATALOGUE_READ = record;
                            return data;
                        }
                        record.error = 'the file arrived empty';
                    } catch (e) {
                        record.error = String((e && e.message) || e);
                    }
                    if (attempt === 1) await new Promise(function (r) { setTimeout(r, 700); });
                }
                /* Without this file the store still answers, from whatever the server gave it, so
                   the page looks complete while half the catalogue is missing. Say so, and leave the
                   record where the page's own failure message can read it. */
                window.__HYT_CATALOGUE_READ = record;
                console.warn('[hyt] the shipped course file did not load: ' + dataUrl, record.error);
                return null;
            })();
            if (baseCourses) {
                // Arabic-language courses ship as a compact card variant: the source only
                // carries title, provider, language and the enrolment URL, so no track,
                // level, duration or skills are invented to fill the full card shape.
                // This pool is the English catalogue and the rows added by hand. The Arabic
                // catalogue is its own list at courses.html?catalog=ar, and it stays out of here so
                // neither list is padded with the other; the admin console asks for both with
                // includeArabicCatalogue() because its Catalog panel lists every published row.
                const SHOW_ARABIC_CATALOGUE = false;
                const arabic = SHOW_ARABIC_CATALOGUE ? await loadArabicCompactCourses() : [];
                // A course an administrator added by hand is listed with the catalog and marked
                // on its card. It is not in counts.json: the home band counts only what a
                // collector fetched, so one hand-added row cannot hide a collector's bad night.
                const handAddedCourses = await loadHandAdded('course');
                _coursesCache = handAddedCourses.length
                    ? baseCourses.concat(handAddedCourses).concat(arabic)
                    : (arabic.length ? baseCourses.concat(arabic) : baseCourses);
                _catalogueLoaded = true;
                _catalogueComplete = true;
                _arabicMerged = false;
                window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: _coursesCache.length, arabic: arabic.length } }));
                return _coursesCache;
            }

            // 2. Fallback to paginated Backend API if running
            try {
                if (window.HYT_API && typeof window.HYT_API.getCoursesPaginated === 'function') {
                    const allItems = [];
                    let page = 1;
                    let totalPages = 1;
                    let servedTotal = 0;
                    do {
                        const res = await window.HYT_API.getCoursesPaginated({ page, limit: 100 });
                        if (!res || !Array.isArray(res.courses) || res.courses.length === 0) break;
                        if (page === 1) servedTotal = Number(res.total) || 0;
                        allItems.push(...res.courses);
                        totalPages = res.totalPages || 1;
                        page++;
                    /* 30 pages was 3,000 courses, a third of the catalog, and the store then
                       reported itself as loaded. Page to the end the API reports, with a guard so a
                       runaway totalPages cannot loop forever. */
                    } while (page <= totalPages && page <= 200);

                    if (allItems.length > VERIFIED_CORE_SEED.length) {
                        _coursesCache = allItems;
                        _catalogueLoaded = true;
                        /* Only a loop that consumed every page the API reported holds everything. */
                        _catalogueComplete = page > totalPages;
                        /* A fallback that stopped short must not look like the whole catalog: publish
                           the server's total and what is in hand, the same three facts the paged file
                           mirror publishes, so the page's own line can say which number it prints and
                           that search covers only the part it loaded. */
                        const servedBox = window.HYT_SERVED_TOTALS || (window.HYT_SERVED_TOTALS = {});
                        const loadedBox = window.HYT_LOADED_TOTALS || (window.HYT_LOADED_TOTALS = {});
                        const partialBox = window.HYT_MIRROR_PARTIAL || (window.HYT_MIRROR_PARTIAL = {});
                        if (servedTotal) servedBox.courses = servedTotal;
                        loadedBox.courses = allItems.length;
                        partialBox.courses = !!(servedTotal && allItems.length < servedTotal);
                        window.dispatchEvent(new CustomEvent('hyt:catalogUpdated', { detail: { total: allItems.length } }));
                        return _coursesCache;
                    }
                }
            } catch (e) {
                console.warn('[hyt] the catalogue could not be refreshed from the server; the cache is what the page has', e);
            }

            return _coursesCache;
        

})();
        return _syncPromise;
    }

    const CatalogStore = {
        getCurrentUser,
        isAuthenticated,
        syncCatalog: hydrateCatalogFromApiOrJson,

        requireAuthForAction(redirectPage) {
            if (isAuthenticated()) return true;
            const target = redirectPage || (window.location.pathname.split('/').pop() + window.location.search) || 'courses.html';
            const authPath = `${getAssetPrefix()}pages/auth.html`;
            window.HYT_NAV.go(`${authPath}?error=login_required&redirect=${encodeURIComponent(target)}`);
            return false;
        },

        getAllCourses() {
            return _coursesCache.slice();
        },

        // the pool a page asked for by name: '' is the catalogue, 'ar' is the Arabic catalogue
        loadArabicCatalogue,
        includeArabicCatalogue,
        catalogueView() { return _catalogueView; },

        // False means the rows in hand are VERIFIED_CORE_SEED: a placeholder the store keeps when
        // the catalog could not be read, never a small catalog.
        catalogueLoaded() {
            return _catalogueLoaded;
        },

        // True when the store holds the whole catalog. False means it holds a slice, and any page
        // that prints a count has to say so rather than presenting the slice as the inventory.
        catalogueComplete() {
            return !!_catalogueComplete;
        },

        getArabicCourseById,
        getCourseById(id) {
            return _coursesCache.find(c => c.id === id) || null;
        },

        // The live postings the jobs page shows, filtered and named by the shared rules above.
        getAllJobs() {
            return _jobsCache ? _jobsCache.slice() : [];
        },

        loadJobs() {
            if (_jobsPromise) return _jobsPromise;
            _jobsPromise = fetch(`${getAssetPrefix()}data/jobs-live.json`)
                .then((r) => (r.ok ? r.json() : null))
                .then((file) => {
                    const raw = (file && Array.isArray(file.jobs)) ? file.jobs : (Array.isArray(file) ? file : []);
                    _jobsCache = raw.filter(usableJob).map((j) => { j.__jid = jobIdentity(j); return j; });
                    return _jobsCache;
                })
                .catch(() => { _jobsCache = []; return _jobsCache; });
            return _jobsPromise;
        },

        getAllOpportunities() {
            if (window.hytOpportunities && typeof window.hytOpportunities.getAll === 'function') {
                return window.hytOpportunities.getAll();
            }
            if (typeof DEFAULT_OPPORTUNITIES !== 'undefined') {
                return DEFAULT_OPPORTUNITIES.slice();
            }
            return [];
        },

        getOpportunityById(id) {
            const all = this.getAllOpportunities();
            return all.find(o => o.id === id) || null;
        },

        getFavorites() {
            // The account is the record once its rows are in: the dashboard grid, the
            // catalogue cards and every bookmark read this same object.
            if (_serverFavs) return _serverFavs;
            // Saves are account state. With no API there is no account, so there is
            // nothing saved to show: a list left in this browser is not a save.
            if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
                return { courses: [], opportunities: [] };
            }
            const data = safeReadJson(getUserScopedKey(FAVORITES_KEY), { courses: [], opportunities: [] });
            /* hyt_saved_bookmarks is the list an older bookmark control kept, and it is scoped to
               nobody: one key for every visitor of this browser. Merging it into every read is how
               a signed-out page kept drawing the internship the account before it had saved - the
               account's own mirror is scoped (hyt_favorites_v1_<email>) and falls back to _guest
               with no session, so that key already answers "nothing" after a sign-out, while this
               one still held the row. It is that account's earlier saves, so it is read only when
               there is a session to attribute it to. */
            const legacyBookmarks = isAuthenticated() ? safeReadJson('hyt_saved_bookmarks', []) : [];
            const currentOpps = Array.isArray(data.opportunities) ? data.opportunities : [];
            const mergedOpps = Array.from(new Set([...currentOpps, ...(Array.isArray(legacyBookmarks) ? legacyBookmarks : [])]));
            return {
                courses: Array.isArray(data.courses) ? data.courses : [],
                opportunities: mergedOpps
            };
        },

        isFavorite(type, id) {
            const favs = this.getFavorites();
            const bucket = type === 'internship' || type === 'opportunity' ? favs.opportunities : favs.courses;
            return bucket.includes(id);
        },

        /* Install the account's saves as the one store. A page that has already read
           them (the dashboard does) hands them in, so its grid and its cards cannot be
           drawn from two different lists. */
        setServerFavorites(lists) {
            if (!lists) return null;
            const prev = _serverFavs;
            _serverFavs = {
                courses: Array.isArray(lists.courses) ? lists.courses.slice() : [],
                opportunities: Array.isArray(lists.opportunities) ? lists.opportunities.slice() : []
            };
            safeWriteJson(getUserScopedKey(FAVORITES_KEY), _serverFavs);
            this.syncFavButtons(document);
            /* The account's rows arrive after the page has drawn itself, and a surface that drew
               from the browser mirror keeps drawing from it until it hears something. The roadmap's
               map is one: it reads saves when its tab opens, which is usually before this call
               returns, so without this line a student on a new browser sat looking at the sample
               map while their account held saves. Every reader listens for this event; it is the
               same one a bookmark toggle fires. */
            /* Only when the rows actually changed. The roadmap's refresh asks the account for its
               saves, which lands here, which tells the map to refresh, which asks again: without
               this comparison that is a loop, and with it the second pull is silent and the page
               settles. */
            var same = prev &&
                prev.courses.join('\u0001') === _serverFavs.courses.join('\u0001') &&
                prev.opportunities.join('\u0001') === _serverFavs.opportunities.join('\u0001');
            if (!same) {
                window.dispatchEvent(new CustomEvent('hyt:favoritesChanged', {
                    detail: { type: 'server', source: 'hydrate', favs: _serverFavs }
                }));
            }
            return _serverFavs;
        },

        /* Load the account's saves. With the server off, or nobody signed in, this
           returns null and every reader stays on the browser mirror. */
        async refreshFavorites() {
            if (!(window.HYT_SERVER && window.HYT_SERVER.on())) return null;
            try {
                const rows = await window.HYT_SERVER.saves.list();
                return this.setServerFavorites(favListsFromRows(rows));
            } catch (e) {
                return null;
            }
        },

        /* Saves made before there was an account, offered to the account they just made.
         *
         * A visitor with no session saves to this browser (hyt_favorites_v1_guest). Signing in
         * reads the account's rows instead, so those saves stop being shown: a person who saved
         * three things and then made an account watched them disappear. Moving them into the
         * account on our own would be a write they did not ask for, so the page asks, once, and
         * only when there is something to ask about.
         *
         * It runs after the account's rows are in (refreshFavorites resolved), so nothing is
         * offered that the account already holds, and it is skipped entirely for a brand new
         * account, which is empty by definition. */
        /* What is saved in this browser, and what each thing is. The type is not guessed: every id
           came out of a list that already says what it holds. The mirror's `courses` are courses,
           its `opportunities` are internships (a posting is never written there; the jobs page
           keeps postings in its own key), and `hyt_job_saved_v1` is postings by definition. */
        guestSaves() {
            const mirror = safeReadJson(GUEST_FAVORITES_KEY, null);
            const courses = (mirror && Array.isArray(mirror.courses)) ? mirror.courses.filter(Boolean) : [];
            const internships = (mirror && Array.isArray(mirror.opportunities)) ? mirror.opportunities.filter(Boolean) : [];
            /* The guest list, whichever account is signed in: this card offers what the reader
               saved in this browser before there was an account, so it reads the browser's list
               and not the account's (`_guest` is what names it - see js/api.js). */
            const jobs = safeReadJson('hyt_job_saved_v1_guest', []);
            return {
                courses,
                internships,
                jobs: Array.isArray(jobs) ? jobs.filter(Boolean) : []
            };
        },

        async offerGuestSaves() {
            if (!isAuthenticated()) return false;
            let justSignedUp = false;
            try {
                justSignedUp = window.sessionStorage.getItem('hyt_just_signed_up') === '1';
                if (justSignedUp) window.sessionStorage.removeItem('hyt_just_signed_up');
                if (window.sessionStorage.getItem('hyt_guest_saves_declined') === '1') return false;
            } catch (e) { /* storage blocked: no card, nothing to offer */ }
            if (justSignedUp) return false;
            const guest = this.guestSaves();
            const have = this.getFavorites();
            const fresh = {
                courses: guest.courses.filter((id) => !have.courses.includes(id)),
                internships: guest.internships.filter((id) => !have.opportunities.includes(id)),
                jobs: guest.jobs.filter((id) => !have.opportunities.includes(id))
            };
            const total = fresh.courses.length + fresh.internships.length + fresh.jobs.length;
            if (!total) return false;
            this.renderGuestSavesCard(fresh, total);
            return true;
        },

        /* The card. Built here rather than in a stylesheet because it is one small thing on
           whatever page the person lands on, and it uses the same tokens as the rest of the site. */
        renderGuestSavesCard(fresh, total) {
            if (document.getElementById('hyt-guest-saves-card')) return;
            const card = document.createElement('section');
            card.id = 'hyt-guest-saves-card';
            card.setAttribute('role', 'dialog');
            card.setAttribute('aria-label', 'Saved in this browser');
            /* On a phone the dock owns the bottom of the screen, so the card sits above it rather
               than under it: same tokens the auth page uses for the same reason. */
            const narrow = !!(window.matchMedia && window.matchMedia('(max-width: 720px)').matches);
            const bottom = narrow
                ? 'calc(var(--hyt-dock-h, 60px) + var(--hyt-dock-inset, 12px) + 1rem)'
                : '1.25rem';
            card.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:' + bottom + ';z-index:2147483000;'
                + 'max-width:min(92vw,30rem);padding:1rem 1.1rem;border-radius:var(--radius-lg);'
                + 'border:1px solid var(--color-border);background:var(--color-card);color:var(--color-foreground);'
                + 'box-shadow:0 12px 32px color-mix(in srgb, var(--color-foreground) 18%, transparent);'
                + 'display:flex;flex-direction:column;gap:.7rem;font-size:.9rem;line-height:1.4;';
            const line = document.createElement('p');
            line.style.cssText = 'margin:0;';
            line.textContent = 'You saved ' + total + (total === 1 ? ' thing' : ' things')
                + ' in this browser. Add ' + (total === 1 ? 'it' : 'them') + ' to your account?';
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:.5rem;flex-wrap:wrap;';
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'btn btn-primary btn-sm';
            add.textContent = total === 1 ? 'Add it' : 'Add them';
            const no = document.createElement('button');
            no.type = 'button';
            no.className = 'btn btn-secondary btn-sm';
            no.textContent = 'Not now';
            row.appendChild(add);
            row.appendChild(no);
            card.appendChild(line);
            card.appendChild(row);
            document.body.appendChild(card);
            if (add.focus) add.focus();

            no.addEventListener('click', () => {
                try { window.sessionStorage.setItem('hyt_guest_saves_declined', '1'); } catch (e) { /* private mode */ }
                card.remove();
            });
            add.addEventListener('click', async () => {
                add.disabled = true;
                no.disabled = true;
                line.textContent = 'Adding them to your account...';
                const left = await this.addGuestSaves(fresh);
                const failed = left.courses.length + left.internships.length + left.jobs.length;
                if (failed) {
                    add.disabled = false;
                    no.disabled = false;
                    line.textContent = failed + (failed === 1 ? ' save' : ' saves')
                        + ' could not be added to your account. ' + (failed === 1 ? 'It is' : 'They are')
                        + ' still kept in this browser.';
                    return;
                }
                card.remove();
                await this.refreshFavorites();
                window.dispatchEvent(new CustomEvent('hyt:favoritesChanged', { detail: { type: 'guest', added: true } }));
            });
        },

        /* Written through the same path a save takes when there is a session, so the account's
           rows are the account's own shape. Each id is sent as the type of the list it came from
           and nothing else: no second attempt under another type, because a save that lands in the
           wrong collection is worse than one that is still waiting in this browser. Whatever did
           not land stays in its list, so a failed save is offered again rather than lost. */
        async addGuestSaves(fresh) {
            if (!(window.HYT_SERVER && window.HYT_SERVER.on())) {
                return { courses: fresh.courses, internships: fresh.internships, jobs: fresh.jobs };
            }
            const send = async (itemType, id) => {
                try { await window.HYT_SERVER.saves.add(itemType, id); return true; }
                catch (e) { return false; }
            };
            const left = { courses: [], internships: [], jobs: [] };
            for (const id of fresh.courses) {
                if (!(await send('course', id))) left.courses.push(id);
            }
            for (const id of fresh.internships) {
                if (!(await send('internship', id))) left.internships.push(id);
            }
            for (const id of fresh.jobs) {
                if (!(await send('job', id))) left.jobs.push(id);
            }
            safeWriteJson(GUEST_FAVORITES_KEY, { courses: left.courses, opportunities: left.internships });
            safeWriteJson('hyt_job_saved_v1_guest', left.jobs);
            return left;
        },

        /* Repaint every bookmark already in the page from the store. The catalogue draws
           its cards before the account's saves are in, so without this a card keeps the
           state it was drawn with. */
        syncFavButtons(root) {
            const scope = root && root.querySelectorAll ? root : document;
            if (!scope || !scope.querySelectorAll) return;
            /* The bar's bookmark fills when the account holds saves. That signal already existed, but
               only the dashboard bar carried it - student.html set the class on its own bookmark and
               no script touched the catalogue pages' static one, so the same control told you about
               your saves on one page and nothing on another. One count, every bar that draws it. */
            this.syncBarSavedState();
            scope.querySelectorAll('.hyt-fav-toggle[data-fav-id]').forEach((b) => {
                const type = b.getAttribute('data-fav-type') || 'course';
                const fav = this.isFavorite(type, b.getAttribute('data-fav-id'));
                b.classList.toggle('active', fav);
                b.setAttribute('aria-pressed', fav ? 'true' : 'false');
                b.title = fav ? 'Saved to Favorites' : 'Save to Favorites';
                /* The accessible name is the action, not a decoration: a screen reader on a saved
                   card said "Save to Favorites", so the next press unsaved what it had just been
                   told to save. Same words the details page's control uses, so one card reads the
                   same wherever it is met. */
                b.setAttribute('aria-label', fav ? 'Saved in Favorites' : 'Save to Favorites');
                /* The word on the control is the state, in the same place the icon is. It is the one
                   control that writes, so it says what it does rather than wearing the bar's bookmark,
                   which only opens the list. */
                const label = b.querySelector('.hyt-fav-toggle-label');
                if (label) label.textContent = fav ? 'Saved' : 'Save';
                const svg = b.querySelector('svg');
                if (svg) svg.setAttribute('fill', fav ? 'currentColor' : 'none');
            });
        },

        /* Filled when there is something in the list, hollow when there is not, on every bar. The
           class is the whole mechanism: workspace-dock.css fills #hyt-ws-bookmarks-btn.has-saves and
           screens.css fills the catalogue pages' bookmark the same way. */
        syncBarSavedState() {
            let n = 0;
            try {
                const favs = this.getFavorites() || {};
                n = (Array.isArray(favs.courses) ? favs.courses.length : 0)
                    + (Array.isArray(favs.opportunities) ? favs.opportunities.length : 0);
            } catch (e) { return; }
            document.querySelectorAll('#hyt-ws-bookmarks-btn, #hyt-fav-nav-btn, a[data-saved-link]')
                .forEach((el) => el.classList.toggle('has-saves', n > 0));
        },

        toggleFavorite(type, id) {
            // Returns null when the API is off: nothing was saved, so no caller may
            // show a saved state or a success message for it.
            if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
                window.HYT_API_REQUIRED.say(type === 'course' ? 'Saving a course' : 'Saving an internship');
                return null;
            }
            /* Signed out, the save goes to this browser and nowhere else, and the button says so.
               It used to open the sign-in card and store nothing, which left a control that did
               nothing under a banner reading "Demo session - what you save stays in this browser":
               the page promised the save and the press produced no key at all. The mirror is keyed
               per visitor (hyt_favorites_v1_guest with no session), so the guest's saves are their
               own list and signing in reads the account's rows instead of overwriting it. The
               account is written only when there is a session to write it to. */
            const authed = isAuthenticated();
            const favs = this.getFavorites();
            const isOpp = type === 'internship' || type === 'opportunity';
            const list = isOpp ? favs.opportunities : favs.courses;
            const idx = list.indexOf(id);
            let added = false;
            if (idx >= 0) {
                list.splice(idx, 1);
            } else {
                list.push(id);
                added = true;
            }
            safeWriteJson(getUserScopedKey(FAVORITES_KEY), favs);
            if (isOpp) {
                safeWriteJson('hyt_saved_bookmarks', favs.opportunities);
            }
            window.dispatchEvent(new CustomEvent('hyt:favoritesChanged', { detail: { type, id, added, favs } }));
            // Server mode: the same save is recorded on the account, so it follows the
            // student to another device and the saved grid can be read back from it. With no
            // session there is nothing to record it against, and the request would only be
            // refused, so the browser mirror above is the whole save.
            const itemType = isOpp ? 'internship' : 'course';
            /* THE IN-FLIGHT WRITE, SO THE CONTROL CAN WAIT FOR IT. The press used to paint the
               bookmark from this method's return value, which is decided before the account has
               answered: a refused save flipped the star to "Saved in Favorites" and then flipped it
               back, and a screen reader was told the opposite of what the server did. The return
               value stays a boolean for the callers that read it (details.html, components.js,
               index.html); this promise is what a control that paints state can wait on. It is null
               on every path that writes nothing to the account, because there the local write IS
               the confirmation. */
            this.pendingSave = null;
            if (authed && window.HYT_SERVER && window.HYT_SERVER.on()) {
                const call = added
                    ? window.HYT_SERVER.saves.add(itemType, id)
                    : window.HYT_SERVER.saves.list().then((rows) => {
                        const row = rows.find((r) => String(r.course_external || r.internship_external || r.job_external || r.id) === String(id));
                        return row ? window.HYT_SERVER.saves.remove(row.id) : null;
                    });
                /* The outcome is announced either way, so the shared notice (js/save-notice.js)
                   can confirm a save that landed as well as report one the server refused: a page
                   that only hears about failures can say no and never yes. The refusal path still
                   undoes the local write first, so the button cannot stay filled for a save the
                   account never took. */
                this.pendingSave = Promise.resolve(call).then(() => {
                    window.dispatchEvent(new CustomEvent('hyt:serverSaveOk', {
                        detail: { type: itemType, id: id, added: added }
                    }));
                    return added;
                }).catch((err) => {
                    /* The account refused the save, so the page must not keep saying it was saved.
                       The local write above happens before the server answers, and this handler
                       used to only say why: the button stayed filled and the saved grid kept the
                       id, which is a save the student can see and the server never heard of.
                       Undo the local write, repaint, and then say why. */
                    const now = this.getFavorites();
                    const local = isOpp ? now.opportunities : now.courses;
                    const at = local.indexOf(id);
                    if (added && at >= 0) local.splice(at, 1);
                    else if (!added && at < 0) local.push(id);
                    else return;
                    safeWriteJson(getUserScopedKey(FAVORITES_KEY), now);
                    if (isOpp) safeWriteJson('hyt_saved_bookmarks', now.opportunities);
                    window.dispatchEvent(new CustomEvent('hyt:favoritesChanged', { detail: { type, id, added: !added, favs: now } }));

                    /* The control has to go back too, not only the stored list. This handler undid
                       the local write and then said why, while the button stayed filled: a page
                       printing "not saved" under a bookmark that still reads saved. Measured on
                       the Arabic catalogue, where every save is refused today: the card painted
                       "Saved", the POST answered 404 at once, and the card only corrected itself
                       after a reload. The repaint is the press in the other direction, so the
                       button and the sentence cannot disagree. */
                    paintFavButtons(type, id, !added);

                    window.dispatchEvent(new CustomEvent('hyt:serverSaveFailed', {
                        detail: { type: itemType, id: id, added: added, status: (err && err.status) || 0, message: String((err && err.message) || err) }
                    }));
                    throw err;
                });
            } else if (!authed) {
                /* No session: the browser mirror above is the whole save, and the person is owed
                   the sentence that says so - a filled bookmark on a signed-out page reads as
                   saved to an account that does not have it. */
                window.dispatchEvent(new CustomEvent('hyt:saveLocal', {
                    detail: { type: itemType, id: id, added: added }
                }));
            }
            return added;
        },

        getEnrolledCourses() {
            const list = safeReadJson(getUserScopedKey(ENROLLED_KEY), ['course-ai-02']);
            return Array.isArray(list) ? list : [];
        },

        isEnrolled(courseId) {
            return this.getEnrolledCourses().includes(courseId);
        },

        enrollCourse(courseId) {
            const list = this.getEnrolledCourses();
            if (!list.includes(courseId)) {
                list.unshift(courseId);
                safeWriteJson(getUserScopedKey(ENROLLED_KEY), list);
                window.dispatchEvent(new CustomEvent('hyt:enrollmentChanged', { detail: { courseId, list } }));
            }
            return list;
        },

        /* The wizard's answers as this browser still holds them, or null. Not the account's copy:
         * read that from the user object (/auth/me answers it as `onboarding`). */
        getOnboardingPrefs() {
            return safeReadJson(PENDING_ONBOARDING_KEY, null);
        },

        /* Store what the wizard collected, and send it if there is already an account to send it
         * to. No goal: the wizard no longer asks one, because nothing read the answer. */
        saveOnboardingPrefs(prefs) {
            const payload = {
                /* The wizard asks no discipline any more (the questions are the CV header, the
                   studies, what you already have, the areas, the job and the budget), so this is
                   whatever the caller was told and nothing else. It used to fall back to
                   'computers-ai', which meant every student who answered the wizard was stamped
                   with Computing & AI - including the one who had just picked Business - and the
                   settings card then read that stamp back as something the account holds. */
                faculty: prefs.faculty || '',
                path: prefs.path === 'experienced' ? 'experienced' : 'beginner',
                recommendedTrack: prefs.recommendedTrack || '',
                skills: Array.isArray(prefs.skills) ? prefs.skills : [],
                completedAt: new Date().toISOString()
            };
            safeWriteJson(PENDING_ONBOARDING_KEY, payload);
            if (getCurrentUser()) this.pushOnboarding(payload);
            return payload;
        },

        /* Send the pending answers to the signed-in account. Resolves to what the server stored,
         * or null when there is nothing pending, no session, or the send failed - in which case the
         * pending copy stays put and the next page that calls this tries again. */
        async pushOnboarding(prefs) {
            const payload = prefs || this.getOnboardingPrefs();
            if (!payload || !payload.path) return null;
            let token = '';
            try {
                token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
            } catch (e) {
                token = '';
            }
            if (!token) return null;
            const base = String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
            try {
                const res = await fetch(base + '/auth/onboarding', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                    body: JSON.stringify({
                        path: payload.path,
                        careerTrack: payload.recommendedTrack || '',
                        skills: Array.isArray(payload.skills) ? payload.skills : [],
                        /* The discipline the wizard asked for and then dropped: the server fills the
                           account's faculty from this only when the account has none. */
                        faculty: payload.faculty || ''
                    })
                });
                if (!res.ok) return null;
                const data = await res.json();
                try { window.localStorage.removeItem(PENDING_ONBOARDING_KEY); } catch (e) {}
                /* The account the server wrote is the one every other page reads: the roadmap
                   opens on career_track and the For you scorer reads the track and the skills off
                   the session. Keeping the row the PUT answered with, instead of leaving the copy
                   from before the write in place, is what makes those two follow a change of
                   answers on the next page rather than only after a reload. */
                if (data && data.user && window.HYT_API && typeof window.HYT_API.rememberUser === 'function') {
                    try { window.HYT_API.rememberUser(data.user); } catch (e) { /* storage unavailable */ }
                }
                return (data && data.onboarding) || payload;
            } catch (e) {
                return null;
            }
        },

        getNotifications() {
            const readIds = safeReadJson(getUserScopedKey(NOTIF_READ_KEY), []);
            const opps = this.getAllOpportunities();
            const items = [
                {
                    id: 'notif-welcome',
                    title: 'Welcome to HuntYourTrack',
                    body: 'Courses and internships from providers worldwide are matched to your career tracks.',
                    time: 'Today',
                    type: 'info',
                    link: 'courses.html'
                },
                {
                    id: 'notif-cs50',
                    title: "Featured Track Match: CS50's AI with Python",
                    body: 'Harvard University free audit & certificate track matches your AI & Computing interest.',
                    time: '2h ago',
                    type: 'course',
                    link: 'details.html?type=course&id=course-ai-02'
                }
            ];

            if (opps.length > 0) {
                const topOpp = opps[0];
                items.unshift({
                    id: `notif-opp-${topOpp.id}`,
                    title: `Internship Open: ${topOpp.titleEn || topOpp.title}`,
                    body: `${topOpp.orgNameEn || topOpp.orgName}`,
                    time: 'Active Cycle',
                    type: 'internship',
                    link: `details.html?type=internship&id=${topOpp.id}`
                });
            }

            return items.map(n => ({ ...n, read: readIds.includes(n.id) }));
        },

        markAllNotificationsRead() {
            const ids = this.getNotifications().map(n => n.id);
            safeWriteJson(getUserScopedKey(NOTIF_READ_KEY), ids);
        },

        /* The account area of a content page's bar. It is the same menu the public page and the
         * workspace draw (js/topbar-account.js): one list of rows, one set of destinations, so a
         * signed-in reader does not meet a different account area on every page. */
        renderHeaderAuth(containerId) {
            const box = document.getElementById(containerId);
            if (!box) return;
            const draw = (user) => {
                if (!window.HYT_TOPBAR_ACCOUNT) return false;
                window.HYT_TOPBAR_ACCOUNT.mount(box, user ? { user } : {});
                if (user && window.HYT_NOTIFICATIONS) {
                    window.HYT_NOTIFICATIONS.refreshBadges();
                    window.HYT_NOTIFICATIONS.syncFromServer();
                    /* One read on boot is not a bell: a message that lands while the reader is on
                       another page has to reach the badge without a reload. */
                    window.HYT_NOTIFICATIONS.watch();
                }
                return true;
            };
            const user = getCurrentUser();
            if (draw(isAuthenticated() && user ? user : null)) return;
            if (window.HYT_API && typeof window.HYT_API.me === 'function' && window.HYT_API.getToken && window.HYT_API.getToken()) {
                window.HYT_API.me().then((meUser) => { if (meUser) draw(meUser); }).catch(() => {});
            }
        },

        signOut() {
            if (window.HYT_API && typeof window.HYT_API.logout === 'function') {
                window.HYT_API.logout();
            }
            try {
                ['hyt_token', 'hyt_mock_user', 'hyt_session_user', 'hyt_user'].forEach((k) => {
                    window.sessionStorage.removeItem(k);
                    window.localStorage.removeItem(k);
                });
            } catch (e) {}
            window.HYT_NAV.go(`${getAssetPrefix()}pages/auth.html`);
        }
    };

        // Dates are shown the way a person reads them: Dec 5 - Jan 11, with the year only
    // when it is not this one. The data keeps ISO strings; nothing is retyped.
    function hytDateShort(value) {
        if (!value) return '';
        const raw = String(value).trim();
        const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return raw;
        const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
        if (isNaN(d.getTime())) return raw;
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const label = months[d.getUTCMonth()] + ' ' + d.getUTCDate();
        return d.getUTCFullYear() === new Date().getFullYear() ? label : label + ', ' + d.getUTCFullYear();
    }

    // The catalog stores faculty as a slug. The screen never shows the slug: one map,
    // used by the course filter and by anything else that names a discipline.
    // The faculty names the discipline filter shows live beside the track names in js/labels.js, so a
    // card and the filter that produced it never disagree about what a faculty is called.
    function facultyLabel(v) {
        return LABELS ? LABELS.facultyLabel(v) : String(v == null ? '' : v);
    }
    if (typeof window !== 'undefined') window.hytFacultyLabel = facultyLabel;


    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // Dates and counts are read straight off the record. Nothing is synthesised here:
    // a record that does not carry a date or a count simply renders without one.
    // live countdown text for a card timer: days, hours, minutes, seconds
    function hytCountdown(endMs) {
        const left = Math.max(0, endMs - Date.now());
        if (!left) return 'Ended';
        const d = Math.floor(left / 86400000);
        const h = Math.floor((left % 86400000) / 3600000);
        const m = Math.floor((left % 3600000) / 60000);
        const sec = Math.floor((left % 60000) / 1000);
        return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
    }

    function computeDatesAndCount(item, kind) {
        // Enrolment and applicant numbers are not shown: the catalog's own values are
        // templated (one rating, one review count, a hashed enrolment), so printing them
        // would be presenting a made-up figure as a measurement. A card that says nothing
        // is honest; a card that says 1,145 enrolled when nobody counted is not.
        // Course start and end dates are derived the same way, so they stay off the card.
        // An internship's deadline is kept only when the record carries one. It used to be a date
        // this project wrote into its own seed list, so the card printed "Apply by: 31 Mar 2027"
        // as the employer's word for a date the employer never said; those are gone (2026-12-15).
        // Nothing is filled in when the field is empty: the card says nothing rather than a date.
        const isCourse = kind === 'course';
        const startDate = isCourse ? null : (item.startDate || null);
        const endDate = isCourse ? null : (item.endDate || item.deadline || null);
        return { startDate, endDate, count: null };
    }

    function formatCountdown(endDateStr) {
        if (!endDateStr) return 'Open Cycle';
        const target = new Date(`${String(endDateStr).slice(0, 10)}T23:59:59Z`).getTime();
        if (!Number.isFinite(target)) return 'Open Cycle';
        const diff = target - Date.now();
        if (diff <= 0) return 'Ended';
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        return `${days}d ${String(hours).padStart(2, '0')}h`;
    }

    let _timerHandle = null;
    let _liveVisibilityBound = false;
    /* The minute countdown only exists where a deadline is printed. A page with none gets no timer,
       a page whose last deadline leaves stops its timer again, and a hidden tab does not tick at
       all: it catches up on the way back instead. The text is written only when it changed, so a
       tick that changes nothing does not wake the observers that re-measure the cards. */
    function liveCountdownTick() {
        const nodes = document.querySelectorAll('[data-countdown-end]');
        if (!nodes.length) {
            if (_timerHandle) {
                window.clearInterval(_timerHandle);
                _timerHandle = null;
            }
            return;
        }
        nodes.forEach((el) => {
            const endStr = el.getAttribute('data-countdown-end');
            const next = formatCountdown(endStr);
            if (el.textContent !== next) el.textContent = next;
        });
    }
    function startLiveTimers() {
        fillCardRecords(document);
        syncAllCardFaces();
        liveCountdownTick();
        if (window.HYT_COUNTDOWN) window.HYT_COUNTDOWN.start();
        if (_timerHandle || !document.querySelectorAll('[data-countdown-end]').length) return;
        _timerHandle = window.setInterval(() => {
            if (!document.hidden) liveCountdownTick();
        }, 60000);
        if (!_liveVisibilityBound) {
            _liveVisibilityBound = true;
            document.addEventListener('visibilitychange', () => {
                if (!document.hidden) liveCountdownTick();
            });
        }
    }

    /* ── the rest of a card's own record, fetched after the card is drawn ─────────────────
       The pool a page holds is the index: one row of the fields the counts, the rail and the search
       read. A card's prose is not in it, and neither is the link to the provider's own page. Those
       come from the course shard the card's id hashes to - the same 128 files the details page reads,
       cut from the same catalogue and held equal to it by scripts/ci/verify-course-shards.js.

       The card is drawn complete without them: the description box is a fixed two or three lines and
       the fitting pass sets that height on every card whether the text is there or not, so the words
       land in a box that already exists and nothing on the page moves when they arrive. No spinner,
       no blank box, no second render. A shard answers for every card in it, so a grid of twenty-four
       cards asks for about twenty-two files once and the next batch asks for none of them again. */
    const _shardDocs = new Map();
    let _rowById = null;
    function cardRecordFor(id) {
        const api = window.HYT_COURSE_SHARD;
        if (!api || typeof api.shardName !== 'function' || !id) return Promise.resolve(null);
        const name = api.shardName(id);
        if (!_shardDocs.has(name)) {
            const url = `${getAssetPrefix()}data/course-shards/${name}`;
            const read = window.HYT_FETCH_JSON
                ? window.HYT_FETCH_JSON(url)
                : fetch(url).then((r) => (r.ok ? r.json() : null));
            _shardDocs.set(name, Promise.resolve(read).catch(() => null));
        }
        return _shardDocs.get(name).then((doc) => (doc && doc[String(id)]) || null);
    }

    /* The card's own cut of the description, the same rule the card has always used: a cut in the
       middle of a word reads as a mistake, so it stops at a sentence or a space. */
    function clipCardDesc(text) {
        const s = String(text || '').trim();
        const max = 260;
        if (s.length <= max) return s;
        const cut = s.slice(0, max);
        const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
        if (stop > max * 0.55) return cut.slice(0, stop + 1);
        const sp = cut.lastIndexOf(' ');
        return (sp > 0 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '') + '\u2026';
    }

    function poolRow(id) {
        if (!_rowById || _rowById.size !== (_coursesCache || []).length) {
            _rowById = new Map();
            (_coursesCache || []).forEach((row) => { if (row && row.id != null) _rowById.set(String(row.id), row); });
        }
        return _rowById.get(String(id)) || null;
    }

    function fillCardRecords(root) {
        const host = root && root.querySelectorAll ? root : document;
        const waiting = host.querySelectorAll('.hyt-card-desc[data-desc-for]');
        if (!waiting.length) return 0;
        let asked = 0;
        Array.prototype.forEach.call(waiting, function (desc) {
            if (desc.dataset.descAsked) return;
            desc.dataset.descAsked = '1';
            asked += 1;
            const id = desc.getAttribute('data-desc-for');
            /* 27 December: the fill is asked once per box, and a box whose read failed was left
               waiting with the flag already set, so nothing ever asked again and the card said it was
               still loading for the rest of the session. A card with no description is a gap; a card
               that says it is loading forever is a lie. One retry, then the box goes - identical in
               the success case, strictly better in the failure case. The attempt is a function so the
               retry runs the same path, and the shard's cached promise is dropped before it so the
               second attempt is a real read rather than the first one's failure replayed. */
            const ask = function (attempt) {
                let pending;
                try {
                    pending = cardRecordFor(id);
                } catch (e) {
                    pending = Promise.reject(e);
                }
                return Promise.resolve(pending).then(function (record) {
                const words = record ? clipCardDesc(plainText(record.description || record.desc || record.descEn)) : '';
                /* The prose arrives from the record after the card is drawn, so the language is set
                   here too: the paragraph the index read leaves waiting is the one that carries it. */
                const recTag = record && typeof window !== 'undefined' && window.HYT_LANGUAGE_TAGS
                    ? window.HYT_LANGUAGE_TAGS.tagFor(record.language || record.languageLabel) : '';
                if (recTag) desc.setAttribute('lang', recTag);
                /* A record with no prose gets no box: that is the card this page drew before the
                   index existed, where an empty description was simply absent. */
                if (!words) { desc.remove(); }
                else desc.textContent = words;
                desc.removeAttribute('aria-busy');
                desc.classList.remove('hyt-card-desc--waiting');
                /* THE PROSE STAYS ON THE CARD. It used to be written back onto the row this card was
                   drawn from (row.description = words, row.enrollmentUrl = record.enrollmentUrl), so a
                   re-render drew the words without asking again - and so the pool a search scores
                   changed as the reader scrolled. Measured on 2a64b5d020 at 1440: the courses page
                   carried a description on 24 of 35,031 rows at rest and 156 after six screens, and
                   searchAndRank(pool, 'data') answered 4,067 at rest and 4,080 after the scroll, while
                   the results page, which draws no description boxes at all, answered 4,064 however
                   far it was scrolled. A count that is a function of scroll position is not a count,
                   and two surfaces that read one pool have to read one field set. The card keeps its
                   words, the pool stays the searchable record. A re-render asks again; the shard doc
                   is already in _shardDocs, so that is a cache hit rather than a read. */
                /* A RECORD THAT CARRIES MORE THAN THE CARD WAS DRAWN WITH REDRAWS THE CARD. This is
                   the saved page: its card comes from the save's own row, which has no rating, no
                   duration and no level, so the face was drawn a shorter card than the one the
                   reader saved - the about box, the time row and the star were all absent for the
                   same reason. The record has landed by this point, so the card is drawn again from
                   the row and the record merged, and the merged item is kept in DRAWN so a later
                   repaint draws the full card rather than falling back to the stub. Only a card that
                   is missing something the record fills is replaced. */
                const drawnCard = desc.closest ? desc.closest('.hyt-unified-card') : null;
                if (record && drawnCard) {
                    const kindOfCard = drawnCard.getAttribute('data-kind') || 'course';
                    const idOfCard = drawnCard.getAttribute('data-id') || id;
                    const held = DRAWN.get(kindOfCard + ':' + idOfCard);
                    const missing = (Number(record.rating) > 0 && !drawnCard.querySelector('.hyt-sched-rating'))
                        || ((record.duration || record.level) && !drawnCard.querySelector('.hyt-card-schedule'));
                    if (held && missing) {
                        const merged = Object.assign({}, held.item, record, { description: words || held.item.description || '' });
                        DRAWN.set(kindOfCard + ':' + idOfCard, { item: merged, kind: held.kind || kindOfCard, opts: held.opts || {} });
                        const holder = document.createElement('div');
                        holder.innerHTML = renderUnifiedCard(merged, held.kind || kindOfCard, held.opts || {});
                        const fresh = holder.firstElementChild;
                        if (fresh) {
                            drawnCard.replaceWith(fresh);
                            try { if (typeof sizeCardsToBacks === 'function') sizeCardsToBacks(); } catch (e) {}
                            return;
                        }
                    }
                }
                const row = record ? poolRow(id) : null;
                if (row && !row.thumbnail && record.thumbnail) row.thumbnail = record.thumbnail;
                if (words && typeof window.hytFitDescriptionWords === 'function') window.hytFitDescriptionWords();
                /* The card has just finished drawing, so it is measured now, and only now: the
                   height and the guard are decided against the face the reader will see, not the
                   waiting box it had a moment ago. Coalesced by the pass's own sizing/pending
                   flags, so ten records landing together cost one pass, not ten. */
                try { if (typeof sizeCardsToBacks === 'function') sizeCardsToBacks(); } catch (e) {}
                }).catch(function () {
                    desc.removeAttribute('aria-busy');
                    if (attempt === 0) {
                        /* Drop the shard's cached promise, or the retry would answer with the same
                           failed read instead of asking again. */
                        try {
                            const api = window.HYT_COURSE_SHARD;
                            if (api && typeof api.shardName === 'function') _shardDocs.delete(api.shardName(id));
                        } catch (e) { /* no shard reader on this page: nothing cached to drop */ }
                        return ask(1);
                    }
                    /* Asked twice and still nothing: the box goes rather than waiting forever. */
                    if (desc.parentNode) desc.remove();
                });
            };
            ask(0);
        });
        return asked;
    }

    /* Cards are written into the page by several callers (the catalogue's stream, the home rows, the
       search page), so the fill cannot hang off one of them: it watches for a description box that
       has just arrived instead, once per frame, and never twice for the same card. */
    if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
        let queued = 0;
        const watcher = new MutationObserver(function () {
            if (queued) return;
            queued = window.requestAnimationFrame(function () { queued = 0; fillCardRecords(document); });
        });
        watcher.observe(document.body, { childList: true, subtree: true });
    }

    function fmtCount(n) {
        const v = Number(n);
        return Number.isFinite(v) ? String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : String(n);
    }

    // A few opportunity records store escaped HTML in their description. A card shows words:
    // decode, strip the tags, and never let "&lt;div class=&quot;content-intro&quot;&gt;" reach
    // the surface. Anything that still looks like markup after that is dropped, not printed.
    function plainText(value) {
        let text = String(value == null ? '' : value);
        const decodeOnce = (s) => s
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#0?39;/g, "'")
            .replace(/&apos;/gi, "'")
            .replace(/&nbsp;/gi, ' ')
            .replace(/&mdash;/gi, ' - ')
            .replace(/&ndash;/gi, ' - ')
            .replace(/&rsquo;/gi, "'")
            .replace(/&lsquo;/gi, "'")
            .replace(/&ldquo;/gi, '"')
            .replace(/&rdquo;/gi, '"')
            .replace(/&hellip;/gi, '...')
            .replace(/&amp;/gi, '&');
        for (let pass = 0; pass < 3; pass += 1) {
            const next = decodeOnce(text);
            if (next === text) break;
            text = next;
        }
        text = text.replace(/<[^>]*>/g, ' ');
        // a few source rows carry a broken tag with no closing bracket ("<strong&gt"), which the
        // rule above cannot match; nothing that starts with a tag name survives as words
        text = text.replace(/<\/?[a-z][a-z0-9]*[^\s>]*/gi, ' ');
        return text.replace(/\s+/g, ' ').trim();
    }

    function renderCompactCard(item) {
        const title = item.title || '';
        const provider = item.provider || 'Provider';
        const langLabel = item.language || '';
        const url = item.enrollmentUrl || '#';
        /* Two different bases, because the row needs both: the assets live at the site root, and the
           details page lives beside this one. One prefix served both and got one of them wrong -
           from pages/courses.html the details link came out as ../details.html, one directory too
           high, so every course link in the Arabic catalogue answered 404 while the English one was
           clean. The details link is now built the same way the unified card builds its own, from
           the page's own directory. */
        const inPages = window.location.pathname.includes('/pages/');
        const prefix = inPages ? '../' : '';
        const pagePrefix = inPages ? '' : 'pages/';
        /* The compact card is the Arabic catalogue's row shape, and until this it had no in-site
           route at all: the title and its one button both left for the provider, so a reader whose
           language is Arabic could not see a row's details before being sent off the site (US987,
           US975). The details page asks this catalogue for the row by name, because these rows are
           in neither the catalogue nor its shards. */
        const compactDetailsUrl = `${pagePrefix}details.html?type=course&id=${encodeURIComponent(item.id)}&catalog=ar`;

        const isFav = CatalogStore.isFavorite('course', item.id);
        // A compact record carries the picture its own provider publishes for the course, and the
        // tile paints it from that URL: the reader's browser fetches the image from the provider's
        // own server and nothing is copied into this repository. The plate underneath - the
        // provider's initials on the organisation's own hue - is drawn first and stays there, so a
        // card with no picture, and a card whose request is refused, blocked or offline, is the
        // same designed tile rather than a hole in the grid. A row that mixes both never steps in
        // height, and a failed image removes itself instead of leaving a broken-image icon.
        // This is the Arabic catalogue's shape only: the English rows' cover rule is decided in
        // renderUnifiedCard below, where a provider's og:image is not treated as a course picture.
        let compactThumb = String(item.thumbnail || '').trim();
        if (compactThumb && !compactThumb.startsWith('http') && !compactThumb.startsWith('data:')) {
            compactThumb = `${prefix}${compactThumb.replace(/^\/+/, '')}`;
        }
        // the date the record was last checked against the provider page, in words rather than ISO
        const compactVerified = (() => {
            const raw = item.verifiedAt ? String(item.verifiedAt) : '';
            const d = raw ? new Date(raw) : null;
            if (!d || isNaN(d.getTime())) return '';
            return `Verified ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
        })();
        const compactMono = getMonogramText(provider);
        const compactHue = getMonogramHue(provider);
        return `
        <article class="hyt-compact-card" data-kind="course" data-id="${escapeHtml(item.id)}" data-language="${escapeHtml(langLabel)}" dir="auto">
            <div class="hyt-compact-media" style="--mono-h:${compactHue}" aria-hidden="true">
                <span class="hyt-compact-mono">${escapeHtml(compactMono)}</span>
                ${compactThumb ? `<img src="${escapeHtml(compactThumb)}" alt="" loading="lazy" onerror="this.remove();" />` : ''}
            </div>
            <div class="hyt-compact-body">
            <div class="hyt-compact-org">
                ${renderLogoBox(provider, provider, 14)}
                <span class="hyt-compact-org-name">${escapeHtml((() => { const c = courseCredit({ ...item, provider }); return (c.author ? `${c.author}${c.rest}` : c.where) || provider; })())}</span>
            </div>
            <h2 class="hyt-compact-title"><a href="${compactDetailsUrl}">${escapeHtml(title)}</a></h2>
            <div class="hyt-compact-meta">
                <span class="hyt-tag-pill">${escapeHtml(langLabel)}</span>
            </div>
            ${compactVerified ? `<span class="hyt-compact-note">${compactVerified}</span>` : ''}
            <div class="hyt-compact-actions">
                ${/* No "View details": the title above is that link, and his instruction removes the label
                      from every card. The wide control here is the provider's, labelled by what the card is. */''}
                ${/^https?:\/\//i.test(url) ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm hyt-compact-provider" title="${escapeHtml(providerLabel('course'))}" aria-label="${escapeHtml(providerLinkName('course', item.platform || ''))}">${escapeHtml(providerLabel('course'))}</a>` : ''}
                <button type="button" class="hyt-fav-toggle hyt-fav-toggle--labeled ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}" data-fav-type="course" aria-pressed="${isFav ? 'true' : 'false'}" title="${isFav ? 'Saved to Favorites' : 'Save to Favorites'}" aria-label="${isFav ? 'Saved in Favorites' : 'Save to Favorites'}" onclick="window.HYT_CARDS.handleFavToggle('course', '${escapeHtml(item.id)}', this)">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                </button>
            </div>
            </div>
        </article>`;
    }

    /* Keep unknown-region buckets for filters, not as places on cards or details. */
    function recordedRegion(value) {
        const region = String(value || '').trim();
        return /^(global|worldwide|world|all|any|online|other(?:\s*\/\s*not recorded)?|not recorded)$/i.test(region) ? '' : region;
    }

    /* A provider with no mark file is not a card with no identity. The slot where the mark would
       sit takes the provider's initials, the same two-letter monogram and the same hashed hue the
       jobs row already draws, so no card anywhere shows an empty space where a mark goes. */
    function markInitials(name) {
        const parts = String(name || '').replace(/[^\p{L}\p{N} ]+/gu, ' ').split(/\s+/).filter(Boolean);
        if (!parts.length) return '';
        return parts.length === 1 ? parts[0].slice(0, 2).toUpperCase() : (parts[0][0] + parts[1][0]).toUpperCase();
    }
    function markHue(name) {
        let hue = 7;
        const text = String(name || '');
        for (let i = 0; i < text.length; i++) hue = (hue * 31 + text.charCodeAt(i)) % 360;
        return hue;
    }
    /* A mark file that answers with nothing becomes the same initials in the same box: a removed
       image left a bordered plate with nothing on it, which reads as a broken card. */
    window.HYT_CARD_MARK_FAIL = window.HYT_CARD_MARK_FAIL || function (img) {
        const box = img && img.parentElement;
        if (!box) return;
        const initials = img.getAttribute('data-initials') || '';
        const hue = img.getAttribute('data-hue') || '205';
        img.remove();
        if (!initials) { box.remove(); return; }
        box.classList.add('hyt-issuer-box--mono');
        box.style.setProperty('--mark-hue', hue);
        box.textContent = initials;
    };

    /* opts.noFollow drops the Follow control from the card's header. It is for a page that shows a
       provider its own courses: the provider page already drops Follow from its own actions, and a
       card offering to follow the reader's own provider is the same wrongness one level down. */
/* 23 December: the record's own language, written on the element that draws the record's text.
   The page declares English at the root because the chrome is English; a record's title is not. A
   browser with no lang on that title has no reason to choose the right face, and for CJK it cannot
   choose at all - Chinese, Japanese and Korean share codepoints and the font stack decides by order,
   which is why a Chinese title drew in Korean shapes. The label-to-tag table is the page lane's
   (frontend/js/language-tags.js); there is no second copy here. A record with no language label, or
   with one the table does not know, gets no attribute: the text then draws in the page's own face,
   which is what it did before, and nothing is guessed. */
function langAttrFor(item) {
    var table = (typeof window !== 'undefined' && window.HYT_LANGUAGE_TAGS) || null;
    if (!table || typeof table.tagFor !== 'function' || !item) return '';
    var tag = table.tagFor(item.language || item.languageLabel);
    return tag ? ' lang="' + tag + '"' : '';
}

    /* The record behind every card on the page, by the key the card itself carries. It is what a
       card drawn before its picture arrived is drawn again from (repaintCardCovers below). Bounded
       by the number of cards a page draws, which is what the reader can see or scroll to. */
    const DRAWN = new Map();

    /* The details control's destination, resolved from the record itself.
       -----------------------------------------------------------------
       The catalogue's in-memory rows are built from `data/catalogue-index.json`, a listing
       projection that carries no `enrollmentUrl`, so a row cannot answer where its provider's
       page is. The record can: `data/course-shards/<shard>.json` is what the details page loads
       and it holds the field. The control therefore asks the shard loader for the record once,
       caches the answer per id, and fills its own href when it arrives. Nothing is composed from
       the platform name, and a record with no address leaves the control hidden.
       Resolving this through the shard rather than widening the index is deliberate: the index is
       fetched by every catalogue visitor and a URL per row would add roughly a megabyte to it,
       for a field only the pressed control needs. */
    /* What the wide blue button says, and what it is called.
       ---------------------------------------------------
       He settled it on 26 December, after two rounds: the button's words come from the card's own
       kind - "Visit the course", "Visit the internship", "Visit the job" - and the article is what
       makes the three read as one family, so it stays. The record's platform name is not printed on
       the button at all. The arrow he had
       asked for is gone entirely; he took it out himself and said it is better without.
       The words are one function of the kind and nowhere else, so changing them is one edit.
       The accessible name adds the one fact the label cannot carry: where the press lands. */
    const PROVIDER_LABELS = { course: 'Visit the course', internship: 'Visit the internship', job: 'Visit the job' };

    function providerLabel(kind) {
        return PROVIDER_LABELS[kind] || PROVIDER_LABELS.course;
    }

    function providerLinkName(kind, platformName) {
        const where = String(platformName || '').trim();
        return providerLabel(kind) + (where ? ' on ' + where : '') + ' (opens in a new tab)';
    }

    const PROVIDER_PAGES = new Map();
    let providerScanQueued = false;

    function providerPageFor(id) {
        const key = String(id || '');
        if (!key) return Promise.resolve('');
        if (PROVIDER_PAGES.has(key)) return PROVIDER_PAGES.get(key);
        const shard = window.HYT_COURSE_SHARD;
        let pending;
        if (shard && typeof shard.load === 'function') {
            pending = shard.load(key)
                .then((res) => {
                    const url = res && res.record ? String(res.record.enrollmentUrl || '').trim() : '';
                    return /^https?:\/\//i.test(url) ? url : '';
                })
                .catch(() => '');
        } else {
            pending = Promise.resolve('');
        }
        PROVIDER_PAGES.set(key, pending);
        return pending;
    }

    function resolveProviderLinks() {
        providerScanQueued = false;
        const nodes = document.querySelectorAll('a[data-provider-of]:not([data-provider-state])');
        if (!nodes.length) return;
        nodes.forEach((node) => {
            const id = node.getAttribute('data-provider-of');
            node.setAttribute('data-provider-state', 'pending');
            providerPageFor(id).then((url) => {
                if (!url) {
                    /* No provider page: the control is not drawn at all, and the grid closes up. */
                    node.remove();
                    return;
                }
                const name = providerLinkName(node.getAttribute('data-provider-kind') || 'course', node.getAttribute('data-provider-platform') || '');
                node.setAttribute('href', url);
                node.setAttribute('title', name);
                node.setAttribute('aria-label', name);
                node.setAttribute('target', '_blank');
                node.setAttribute('rel', 'noopener noreferrer');
                node.removeAttribute('hidden');
                node.setAttribute('data-provider-state', 'done');
            });
        });
    }

    function scheduleProviderLinks() {
        if (providerScanQueued) return;
        providerScanQueued = true;
        const next = window.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
        next(resolveProviderLinks);
    }

    if (typeof MutationObserver === 'function') {
        const watchProviderLinks = () => {
            if (!document.body) return;
            new MutationObserver(scheduleProviderLinks).observe(document.body, { childList: true, subtree: true });
        };
        if (document.body) watchProviderLinks();
        else document.addEventListener('DOMContentLoaded', watchProviderLinks);
    }

    function renderUnifiedCard(item, kind = 'course', opts = {}) {
        if (item && item.compact) return renderCompactCard(item);
        const isJob = kind === 'job';
        const isCourse = kind !== 'internship' && kind !== 'opportunity' && !isJob;
        const normalizedKind = isJob ? 'job' : (isCourse ? 'course' : 'internship');
        // Use the same posting identity as the job board and details page.
        if (isJob) item = { ...item, id: jobIdentity(item) };
        /* The record this card was drawn from, kept so the card can be drawn again if something it
           needed arrives after it. The picture map (js/card-images.js, 520 KB gzipped) is no longer
           on the parser path - see frontend/pages/courses.html - so a card drawn in the first second
           has no cover until that file lands, and this is what lets it take its cover then instead
           of staying a bare band. Keyed the way the card is keyed, so a redraw finds the same row. */
        DRAWN.set(normalizedKind + ':' + item.id, { item: item, kind: kind, opts: opts });
        const prefix = opts.inPages ? '' : 'pages/';
        const detailsUrl = `${prefix}details.html?type=${normalizedKind}&id=${encodeURIComponent(item.id)}`;
        const jobApplyUrl = isJob ? (item.apply_url || item.applyUrl || '') : '';
        const jobHasApply = /^https?:\/\//i.test(jobApplyUrl);
        const actionUrl = isJob ? (jobHasApply ? jobApplyUrl : detailsUrl)
            : ((isCourse ? item.enrollmentUrl : item.applyUrl) || detailsUrl);
        const title = item.title || item.titleEn || 'Untitled Opportunity';
        const provider = isCourse ? (item.provider || 'Partner Institution') : ((isJob && item.company) || item.orgName || item.orgNameEn || 'Partner Organization');
        /* The provider's mark for this card, resolved once: the box above the title draws it, and the
           line under the title names the provider when a picture is all the box can carry. */
        const cardPair = logoPairFor(provider, item.platform);
        const cardMarkSrc = cardPair ? (cardPair.symbol || cardPair.wordmark) : '';
        /* The initials the slot falls back to, drawn whenever there is no file to draw instead. */
        const cardMonogram = markInitials(provider || item.orgName || '');
        const cardMonogramHue = markHue(provider || item.orgName || '');
        /* The registry's record of what that file is: a cut mark carries no word, so the name is written
           beside it; a wordmark already is the word, so the name and a chip repeating it both stay off. */
        const cardDrawsWord = !!cardPair && cardPair.drawnKind === 'wordmark';
        /* Whether the card writes the provider's name in words at all - the issuer row and the platform
           chip both read this one answer, so the card cannot write the name in one place and hide it in
           the other. */
        const cardIssuerName = String(provider || item.orgName || '').trim();
        const cardNamesProvider = !!cardIssuerName && !cardDrawsWord;
        // a provider string can carry a partnership, and the record keeps it in credit: the card
        // names the whole credit, while the logo and the follow button stay on the lead provider
        // one rule names the author and the place: the instructor Coursera names when there is
        // one, the institution otherwise, and the platform as the place - never as the author
        const credit = courseCredit({ ...item, provider });
        const creditLabel = (credit.author ? `${credit.author}${credit.rest}` : credit.where) || provider;
        const creditWhere = credit.author ? credit.where : '';
        /* The second line under the title: the person who taught it, then the institution, in the
           same shape as the credit line on the back. A record with no instructor prints the
           institution alone, and one with neither prints nothing rather than a gap. */
        const creditPerson = (credit.names || []).filter(Boolean).join(', ');
        /* The platform, drawn as a chip at the end of the credit line where the region used to be.
           It is the same value the card used to print at the foot; it moves rather than arriving
           from anywhere new, and it is the one fact that tells a reader where the course lives. */
        const platformLabel = String(item.platform || '').trim();
        const creditHouse = String(provider || '').trim() && String(provider || '').trim().toLowerCase() !== creditPerson.toLowerCase() ? String(provider || '').trim() : '';
        /* With no instructor the institution is the line itself, not a fragment hanging off a
           separator that leads nowhere. */
        const creditLead = creditPerson || creditHouse;
        /* 28 December, his 4:13 note: the circle under Follow carries the provider's own mark - the
           logo file the registry already ships, drawn small inside the round badge - not an initial
           and not the word. A platform with no file at all falls back to its monogram, the same rule
           the provider's own mark slot follows. */
        const platformMarkPair = platformLabel ? logoPairFor(platformLabel, '') : null;
        const platformMarkSrc = platformMarkPair ? (platformMarkPair.symbol || platformMarkPair.wordmark || '') : '';
        /* 28 December, 22:06: the platform's mark is its wordmark wherever the card draws it. He
           rejected the lone "c" in a tile at 20:32 - a letter nobody can place is not a name - and
           the face has carried the wordmark since; the back was still drawing the symbol, so the
           same card said the platform two ways on its two sides. */
        const platformWordmarkSrc = platformMarkPair ? (platformMarkPair.wordmark || '') : '';
        const platformInitial = String(platformLabel || '').trim().charAt(0).toUpperCase();
        /* 28 December, main's correction: the provider's own file is drawn as it ships - its own
           proportions and colours, small - not on a white plate and not as a redrawn circle, because
           both of those turned the Coursera tile into a letter. A provider with no file at all keeps
           the monogram fallback. */
        function platformBadgeHtml(extraClass, suppressed) {
            if (!platformLabel || suppressed) return '';
            const cls = 'hyt-credit-badge' + (platformMarkSrc ? ' hyt-credit-badge--mark' : ' is-letter') + (extraClass ? ' ' + extraClass : '');
            const label = escapeHtml(String(platformLabel).trim());
            const inner = platformMarkSrc
                ? `<img class="hyt-credit-badge-img" src="${escapeHtml(platformMarkSrc)}" alt="" loading="lazy" decoding="async" onerror="this.remove();var p=this.parentElement;if(p&&!p.querySelector('.hyt-credit-badge-letter')){var t=document.createElement('span');t.className='hyt-credit-badge-letter';t.textContent='${escapeHtml(platformInitial)}';p.appendChild(t);}">`
                : `<span class="hyt-credit-badge-letter">${escapeHtml(platformInitial)}</span>`;
            return `<span class="${cls}" title="${label}" aria-label="${label}">${inner}</span>`;
        }
        const creditLine = (function () {
            const people = (credit.names || []).filter(Boolean).join(', ');
            const house = String(provider || '').trim();
            if (people && house && people.toLowerCase() !== house.toLowerCase()) return `${people} \u00b7 ${house}`;
            return people || house;
        })();
        const attribution = formatAttribution({ ...item, provider });
        /* One scraped record reaches us with a markup attribute still in its prose - the BetterDoc
           posting in opportunities.json carries `----- style="line-height:1.2;margin-top:0pt;
           margin-bottom:0pt;">` in the middle of its description - and a card printed it at the
           reader. Stripped here, once, so every surface that draws a description draws the words
           without the attribute: an inline style attribute, and a run of three or more dashes,
           removed where they sit inside the text and nothing else touched. The projection is where
           this should stop entering at all; until it does, the reader must not see it. */
        const stripScrapedMarkup = (value) => String(value || '')
            .replace(/\s*style="[^"]*"/gi, '')
            .replace(/\s*-{3,}\s*/g, ' ')
            .replace(/\s{2,}/g, ' ')
            .trim();
        const fullDesc = stripScrapedMarkup(plainText(item.description || item.desc || item.descEn) || '');
        // a cut that lands in the middle of a word reads as a mistake, so a long description is
        // cut at a sentence or a space and the card never shows a word with its tail missing
        const clipWords = (text, max) => {
            const s = String(text || '').trim();
            if (s.length <= max) return s;
            const cut = s.slice(0, max);
            const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
            if (stop > max * 0.55) return cut.slice(0, stop + 1);
            const sp = cut.lastIndexOf(' ');
            return (sp > 0 ? cut.slice(0, sp) : cut).replace(/[,;:.\s]+$/, '') + '\u2026';
        };
        /* His order of 20 December: the description wraps and the last line carries the source and Follow
           after its last words. It is still the summary, not the whole record: measured on today's
           catalogue, painting the record's whole description puts the median card at 1,318px tall and
           the tallest at 1,346px, with one description 814px of the card. A card is a row of a grid, so
           the summary stays and the flow inside it is what changed. The back prints the whole record. */
        /* His call of 20 December: the front shows the record's own words up to six lines instead of
           three lines and air. The clamp was not the only limiter - the text itself was cut at 130
           words, so a six-line clamp on a 130-word cut still ended at three. 260 words is what six
           lines holds on a card this width. */
        const desc = clipWords(fullDesc, 260);
        /* The back prints the record's description whole. It used to be cut at 200 characters, and on
           a record whose only prose is that sentence the card showed a fragment of it and nothing
           else. A back is not the front: it has the room, and the description is real content. */
        const backDesc = fullDesc;
        // Courses paint a photograph only when a cover was reviewed by hand and says what it
        // shows (data/home-covers.json); everything else gets the designed jacket. Opportunities
        // keep the image their source publishes. See the note on compactThumb above: a provider's
        // og:image is a banner for the page, not a picture of the course, and an unrelated
        // photograph is worse than no photograph.
        /* A course shows the picture its source page published - that is the picture he asked for.
           Until now a course card only ever showed a curated cover or a designed plate, and the
           record's own thumbnail was never painted at all. */
        const art = cardArt(isCourse ? 'course' : 'internship', item.id);
        /* The employer's mark from the map comes first for a posting: a banner fills the band like a
           course cover, a logo sits on a plate. Everything below still runs, so a record with neither
           keeps the strip and a record whose map entry has no url falls back exactly as before. */
        const ogMark = !isCourse ? ogImageFor(isJob ? 'job' : 'internship', item) : null;
        /* The keyed copy, when the build made one, is the same mark with its published box taken
           out; the original stays on disk untouched and the map keeps its url. */
        const ogLogo = ogMark && ogMark.kind === 'logo'
            ? (ogMark.file ? `${getAssetPrefix()}assets/${ogMark.file.split('/').map(encodeURIComponent).join('/')}` : ogMark.url)
            : '';
        let thumb = ogMark && ogMark.kind === 'banner' ? ogMark.url
            : (isCourse ? (item.thumbnail || '') : (isJob ? (item.thumbnail || item.imageUrl || '') : opportunityImage(item)));
        // Thumbnails that are not course imagery. This one is a YouTube video still whose
        // frame is a screen recording of a search page, so it paints source code into the
        // media slot. The card falls back to the designed cover instead.
        const NON_IMAGERY_THUMBS = ['https://img.youtube.com/vi/24Kf3v7kZyE/maxresdefault.jpg', 'https://fullstackopen.com/static/EYE_green_wide-0a72f74a959f54d0f3e4bb8c67f6f158.jpg', 'https://img.youtube.com/vi/qK46ET1xk2A/maxresdefault.jpg',
            /* MIT published a slide capture with a download progress bar in its own pixels - checked
               by opening the 320x195 source file, not by looking at our card. A capture with UI
               chrome in it is not imagery, which is what this list is for. */
            'https://ocw.mit.edu/courses/15-975-u-lab-leading-profound-innovation-for-a-more-sustainable-world-fall-2010/eba5e2562f53ef09cd47e71fd300301f_15-975f10.jpg'];
        if (thumb && NON_IMAGERY_THUMBS.indexOf(thumb) >= 0) thumb = '';
        /* His call of 20 December: a posting's own image comes first, and the company's mark is the
           fallback for a source image that cannot be shown - a favicon, a share card, a host that
           refuses the request - never the default. Measured today: Microsoft's own image is a 1,343
           byte favicon, MLH's is a 2,400x1,350 share card, and Databricks' host answers 403. Those
           three used to paint a designed plate; they now carry the company's mark in the band, which
           is a picture of the organisation rather than a picture the frontend invented. */
        if (!isCourse && !thumb) {
            const ownMark = logoPairFor(provider, item.platform);
            if (ownMark) thumb = ownMark.symbol || ownMark.wordmark || '';
        }
        if (isJob && thumb && !thumb.startsWith('http') && !thumb.startsWith('data:') && !thumb.startsWith('../') && opts.inPages) {
            thumb = `../${thumb.replace(/^\/+/, '')}`;
        }
        // Every card shows the photograph its own source publishes for the item, on a home row
        // and on an inner page alike. The checked home-covers.js map is the first choice, because
        // those entries were reviewed by hand and are served from this repository rather than
        // hotlinked; a record with no reviewed entry falls back to the image its source publishes.
        // A card with neither keeps the designed jacket.
        //
        // A row that mixes cards has to read as one row: opts.coverOnly pins every card in it
        // to the designed cover instead of one card opening on a photograph.
        //
        // The reviewed paths are in the small generated home-covers.js map, so the renderer knows
        // the photo before its first paint on both home and inner pages. `coverOnly` keeps the plate.
        const curatedPath = (!opts.coverOnly && isCourse && window.HYT_CURATED_COVER_FILES)
            ? window.HYT_CURATED_COVER_FILES[item.id] : '';
        const curatedCover = curatedPath ? { src: getAssetPrefix() + curatedPath } : null;
        if (curatedCover) thumb = curatedCover.src;
        /* Coursera's generated XDP artwork prints the rating and student count inside the picture.
           The owner's call of 23 December: that poster is the provider's own art, every Coursera
           course shows the image from its Coursera link, and the printed rating is accepted. The
           build still records which posters the masking pass changed - `masked` in the registry -
           but that is provenance now, not a selector. A card falls to its plate only when the
           record has no picture of its own, or when the picture fails to load. */
        /* No picture of its own? The map has one: the source page's image, or the designed
           placeholder for this record's track. A card never falls back to a bare logo tile. */
        /* A logo, a favicon or a system icon in the picture slot is not the picture of a record:
           it is the provider's mark, and the card declines to paint it as a photograph. Such a
           record goes to the map like one with no image at all, so it gets the designed
           placeholder for its track instead of a bare logo tile. */
        const NOT_A_PICTURE = /assets\/logos\/|fav-?icons?|system-icons|logo|og-image|wordmark|sprite|mlhcomsocialog/i;
        /* The record already states which of the two its picture is: the 20-21 December review wrote
           image.kind = "banner" for a picture and "logo" for a mark, with the page it came from, the
           size it measured and the rule that decided it. So read the verdict, and keep the address
           test only for a row that has none - a row with no verdict behaves exactly as it did before.
           The address test alone was guessing: it discarded any URL containing "logo", including a
           provider's own banner photograph, and on the shipped data that is 94 reviewed banner
           pictures on internships and 931 on jobs. */
        const verdict = item.image && typeof item.image === 'object' ? String(item.image.kind || '') : '';
        const declinesPicture = verdict === 'logo' ? true
            : verdict === 'banner' ? false
                : NOT_A_PICTURE.test(String(thumb || ''));
        if (thumb && declinesPicture) thumb = '';
        let thumbDesigned = false;
        let thumbFallback = '';
        let artHasStoredFile = false;
        {
            /* The registry says what the cover is: an entry with a stored file is a picture, an entry
               without one is a track placeholder, which is a plate. That is read here, not guessed from
               whether something loaded. */
            /* The registry is keyed by kind; opportunity covers are filed under the course prefix, so
               both are asked. An entry with a stored file is a picture; an entry without one is a track
               placeholder, which is a plate. */
            const artEntry = art || cardArt('course', item.id) || null;
            artHasStoredFile = !!(artEntry && artEntry.file);
            if (art) {
                thumbFallback = art.fallback || '';
                /* A copy we keep is the picture the card paints, even when the record still carries
                   the provider's URL: the copy is what we can hold to a hash, and it is the thing
                   that cannot be swapped under a reader between the page we checked and the page
                   they load. A hand-reviewed cover (curatedCover) still wins, because that one was
                   chosen by a person and says what it shows. */
                if (art.stored && !curatedCover) { thumb = art.src; thumbDesigned = false; }
                else if (!thumb) { thumb = art.src; thumbDesigned = !!art.designed; }
            }
        }
        /* A designed plate is the card's picture when the record has none of its own, so the card
           keeps saying whose it is on top of it: the provider's mark and name, and the type badge.
           A real photograph keeps the slot to itself, which is why this flag is separate from
           thumbDesigned: only the has-cover-base branch reads it. */
        const plateCover = !!thumb && thumbDesigned;
        /* A record whose only image is the provider's logo used to take the clean-cover branch: a
           band with the mark and the name and no picture, which collapsed to nothing on the
           Middlesex card and left the card with a hole in it. Such a record now paints its plate
           like any other, with the mark and the name on top of it, so the band always has height. */
        /* A record with no picture of its own paints its plate in the band; it does not fall through
           to the clean cover, which is a band with a mark and a name and no picture at all. That is
           what the seeded "Nile Analytics / Data Analyst Intern" card rendered: no band, no height,
           a hole at the top of the card. Only a caller that asks for the clean cover gets it. */
        const isBannerOrLogoThumb = (curatedCover && curatedCover.src) ? false
            : (opts.coverOnly === true);
        const { startDate, endDate, count } = computeDatesAndCount(item, normalizedKind);
        // an opportunity that is a training program or a fellowship says so on the chip; a row
        // with no type reads as an internship rather than an empty chip
        const oppChip = (raw) => (window.HYT_OPP_TYPE && typeof window.HYT_OPP_TYPE.chip === 'function')
            ? window.HYT_OPP_TYPE.chip(raw)
            : (String(raw == null ? '' : raw).toLowerCase().indexOf('train') >= 0 ? 'Training' : 'Internship');
        /* This card prints no applicants or enrolment count, and it never has: the line that built
           the label was assigned here and read nowhere, so it looked like the card said something it
           did not. Two reasons it stays out. A course's enrolment figure is templated - one rating,
           one review count, a hashed enrolment - and a card that says 1,145 enrolled when nobody
           counted is a made-up measurement. A posting's applicant count IS a measurement now (the API
           counts application rows), but the place a person reads it is the dialog they open on the
           posting (js/components.js, "Applicants: N candidates"), not this card. If someone wants it
           here, that is a change to the card's design and it should be asked for, not slipped in by
           reviving this line.
           `count` from computeDatesAndCount is still destructured above and is now unused for the same
           reason; it is left in the destructuring so the next reader can see where the value came from. */
        const isFav = CatalogStore.isFavorite(normalizedKind, item.id);
        // A card has to say what the course is, who it is for and how long it takes. It says
        // nothing about when it ends unless the record states that: the timer that used to be
        // derived from the provider's duration (`now + 8 weeks` for an "8 - 16 weeks" course) was
        // a closing time invented out of a length, and no surface ever printed it. Both the
        // invented deadline and the dead timer are gone rather than left for the next caller.
        // a language is not a track: a record whose only field is "Arabic" or "English" says
        // nothing about what the course is about, so it is not printed as one
        const LANGUAGE_WORDS = /^(arabic|english|french|spanish|german|chinese|portuguese|italian|russian|japanese|korean|turkish|hindi|urdu|dutch|polish)$/i;
        const isLanguageWord = (v) => !!v && LANGUAGE_WORDS.test(String(v).trim());
        const trackSource = [item.track, item.faculty, item.discipline].find((v) => v && !isLanguageWord(v));
        // the badge names a discipline the catalogue keeps. A hand-added row carries the words of
        // the page it was read from ("Module One", "Cisco"), which are not disciplines: the row is
        // marked "Added by admin" in its chips instead, and no badge is drawn for it.
        const trackIsDiscipline = !trackSource ? false
            : (LABELS && LABELS.discipline ? !!LABELS.discipline(trackSource) : true);
        const trackLabel = trackIsDiscipline ? window.hytLabelCase(trackSource) : '';
        // the cover's second line: a course names its track there, and an internship names what
        // it is (Internship or Training) in that same slot, so both card types open on one cover
        const typeChip = isJob ? 'Job' : oppChip(item.type);
        /* Which of the three this card is, in one word, printed on the card itself. The reader
           asked for it: the filters name the kinds, and a card on its own did not. */
        const kindWord = recordKindWord(item, { isCourse, isJob });
        /* 23 December: on a page that lists one kind and says so in its own title, the badge printed
           the page's title on every card - "Internship" eighteen times under "Global Internships
           Directory". A caller that knows its list is one kind asks for the badge to be left off
           (opts.singleKind); a list that really does mix kinds keeps it. */
        const kindBadge = opts.singleKind ? '' : kindWord;
        /* One line saying what the record gives the reader, read off a field the record carries:
           a certificate, a stipend or salary, or the skills it lists. A record with none of those
           prints no line rather than an invented one. */
        const givesWhat = (function () {
            const earned = isCourse ? String(item.certificate || '').trim() : '';
            const money = isCourse ? '' : String(item.stipend || item.stipendEn || item.salary || item.salary_range || '').trim();
            if (earned) return { label: 'What you get', text: earned };
            if (money) return { label: 'What you get', text: money };
            const listed = (Array.isArray(item.skills) ? item.skills : []).filter(function (v) { return typeof v === 'string' && v.trim(); });
            /* fromSkills marks the one source the card may already be printing above: the
               "What you'll learn" line on a course is the same list, and a card that printed it
               twice, one under the other, is what he caught in the first pair of pictures. */
            if (listed.length) return { label: isCourse ? "What you'll practise" : 'What this gets you', text: listed.slice(0, 3).join(', '), fromSkills: true };
            return null;
        })();
        /* He asked for the visual plate only when the record has a visual: an empty designed cover
           was a large empty box on a card whose own detail was two lines. */
        const hasVisual = !!thumb;
        /* The cover band prints the provider's name, so the row under it does not print it again:
           an internship card read "MICROSOFT" in the band and "Microsoft" immediately below it,
           which is one name too many. Any other credit line - the instructor, the platform -
           still prints, because the cover does not carry it. */
        const coverLabel = isCourse ? trackLabel : typeChip;
        /* The band prints the type word, not the provider, so the name under it is the only place
           the employer appears: it always prints. It is dropped only when the band itself carries
           that same name, which would otherwise say it twice. */
        const rowCredit = (String(coverLabel || '').trim().toLowerCase() === String(provider || '').trim().toLowerCase())
            ? '' : credit.author;
        const region = recordedRegion(item.region);
        const regionLabel = window.HYT_PLACE ? window.HYT_PLACE(region) : region;
        const langLabel = item.language || ''; // never guess the language: an empty chip is honest
        const cardLang = langAttrFor(item); // the same record language, on the text itself
        // the provider's own facts: how long it takes, what level it is, how it was rated
        const levelRaw = item.level ? String(item.level).trim() : '';
        /* The level slot holds a difficulty or a stage, nothing else. One row's level field carries
           "1 -3, Block 18", a block schedule, which read as a claim about difficulty; a value that
           is none of these words is not drawn there at all. */
        /* Anchored at the first word, and carrying the stages and degrees the data really uses, so a
           value that merely contains a level word somewhere ("1 and Level 2 Support", "20 20% off") is
           not read as one. The match is a prefix on purpose: "Masters" and "Doctoral" are stages and
           a word-boundary match dropped both. */
        const LEVEL_WORDS = /^(\d{1,2}\s+)?(beginner|intermediate|advanced|introductory|intro|basic|starter|foundation|easy|moderate|mixed|medium|expert|difficult|hard|graduate|undergraduate|postgraduate|bachelor|master|mba|doctor|phd|doctorate|diploma|certificate|certification|secondary|primary|high school|a[- ]?level|igcse|gcse|professional|executive|degree|non-credit|cpd|licence|all levels?|honours|second level|level\s*[1-9])/i;
        const levelLabel = LEVEL_WORDS.test(levelRaw) ? levelRaw : '';
        /* The level as a chip, coloured by how hard it is: green, amber and red are what people
           already read as easy, middling and hard. A level string that matches none of the three
           keeps the neutral colour rather than being guessed into a band it did not claim. */
        const levelTone = (function (value) {
            const v = String(value || '').toLowerCase();
            if (!v) return '';
            if (/beginner|introductory|basic|starter|foundation|easy/.test(v)) return 'is-beginner';
            if (/intermediate|mixed|moderate|medium/.test(v)) return 'is-intermediate';
            if (/advanced|expert|expert-level|difficult|hard/.test(v)) return 'is-advanced';
            /* His mapping of 20 December, from the catalogue's own counts: the three levels he named keep
               their three colours; every academic stage - Undergraduate, Graduate, Postgraduate, Master,
               Bachelor, Doctoral, Honours - takes one mark, a graduation cap in the site's primary blue,
               with the record's word unchanged beside it; Non-Credit, High School and a stage that is
               genuinely two stages ("Undergraduate & Graduate", 59 rows) keep the neutral circle and their
               own words. The words are the fact; the mark is only decoration. */
            if (/undergraduate\s*(?:&|and)\s*graduate|graduate\s*(?:&|and)\s*undergraduate/.test(v)) return '';
            if (/non-credit|noncredit|high school/.test(v)) return '';
            if (/undergraduate|graduate|postgraduate|master|bachelor|doctoral|doctorate|phd|honours|honors|degree|licence|license/.test(v)) return 'is-academic';
            return '';
        })(levelLabel);
        const ratingValue = Number(item.rating) > 0 ? Number(item.rating) : 0;
        const reviewCount = Number(item.reviewsCount) > 0 ? Number(item.reviewsCount) : 0;
        /* One chip, one fact. The pill used to read "4.8 ★ · 1,234 reviews", so a rating and a
           population shared one chip and neither could be read on its own: a reader scanning for
           quality got a number they had to parse, and the count looked like part of the score. The
           pill is the rating; the count is its own chip beside it, in the card's fact row, with a
           singular for one. */
        /* Whose figures these are, named on the card rather than in a tooltip: the platform the
           row's source_url points at. Every rated row carries one. */
        const factSource = (ratingValue || reviewCount)
            ? (String(item.platform || '').trim() || (function (u) {
                try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
            })(item.source_url || ''))
            : '';
        const eyeGlyph = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-6.4 10-6.4S22 12 22 12s-3.6 6.4-10 6.4S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>';
        /* The stars and the count, as his own row under the issuer's line: five stars filled to the
           score, the score, then the eye with the count, then the platform the figures belong to.
           The numbers are the provider's - every rated row carries the source_url they were read
           from, and scripts/ci/verify-data-counts.js refuses one without it. */
        const starGlyphs = ratingValue ? (function () {
            /* The fill follows the score, not the rounding: 4.8 is four stars and a fifth filled to
               80%, 4.3 is four and a fifth at 30%. Rounding to five drew a perfect five for a course
               the provider scored 4.8, which is a claim the number beside it contradicts. */
            const whole = Math.floor(ratingValue);
            const part = Math.round((ratingValue - whole) * 100);
            let out = '';
            for (let i = 1; i <= 5; i += 1) {
                if (i <= whole) out += '<span class="hyt-star is-on">★</span>';
                else if (i === whole + 1 && part > 0) out += `<span class="hyt-star is-part" style="--star-fill:${part}%">★</span>`;
                else out += '<span class="hyt-star">★</span>';
            }
            return `<span class="hyt-card-stars" role="img" aria-label="${ratingValue.toFixed(1)} out of 5">${out}</span>`;
        })() : '';
        /* Two circles, not a strip of stars: one holds the star and the score, one holds the count.
           He does not want five stars drawn at all - the circle with the number is the rating. */
        const ratingRow = (ratingValue || reviewCount)
            ? `<div class="hyt-card-metrics">${ratingValue ? `<span class="hyt-metric hyt-metric--rating" title="${escapeHtml(factSource || 'Provider')} rating, out of 5"><span class="hyt-metric-ico">★</span><b>${ratingValue.toFixed(1)}</b></span>` : ''}${reviewCount ? `<span class="hyt-metric hyt-metric--reviews" title="Reviews on ${escapeHtml(factSource || 'the provider')}'s page"><span class="hyt-metric-ico">${eyeGlyph}</span><b>${reviewCount.toLocaleString()}</b></span>` : ''}</div>`
            : '';
        /* The fields the record belongs to, one chip each. The catalogue keeps a track label that
           reads "Programming, AI & Cybersecurity", so the chips are its own words split at the
           separators - no field is invented and none is dropped. */
        const fieldChips = String(trackLabel || '').split(/\s*[,&]\s*/).map((v) => v.trim()).filter(Boolean);
        /* A course's fields, several at a time, come from the catalogue's topics list: 3,282 rows
           carry one, up to 21 entries. They are the row's own words, printed as chips above the
           skills line, capped at three plus a count so the row cannot grow the card. */
        const topicChips = (Array.isArray(item.topics) ? item.topics : []).map((v) => String(v == null ? '' : v).trim()).filter(Boolean);
        /* A discipline named in the track field and again in the topic list is one fact printed
           twice, which reads as the card repeating itself. This filter is display only: the record,
           the source row and the taxonomy keep both entries, so nothing downstream loses a value. */
        const shownTopics = topicChips.filter((t) => !fieldChips.some((f) => f.toLowerCase() === t.toLowerCase()));
        /* The skills, one chip each, and the completed ones move to the end and turn green: the
           order is the point, so it is computed here and not in the stylesheet. */
        /* Skills only where the record publishes them. The track-derived version was tried and
           taken out: of the 22 tracks only 5 have enough rows publishing a list for the result to
           be a list, and ui-ux-design produced Python, Finance and React from nine unrelated
           courses. A chip a reader cannot trace to the course is worse than an empty row, so a
           row without skills draws no chips. */
        /* Not everything in the skills field is a skill. The internship rows carry stage words, places,
           company names, functions and roles in it - "Internship", "Early Career", "Amsterdam",
           "Jameda", "Data Scientist" - and a chip that names a stage is the card repeating its own
           badge. These are the values that are not skills, kept here so the list is auditable. */
        const NOT_A_SKILL = new Set(['internship', 'intern', 'early career', 'student & early professionals', 'students', 'associates', 'remote', 'amsterdam', 'jameda', 'tech', 'gtm', 'revenue', 'corporate', 'engineering', 'biology', 'life sciences', 'digital commerce', 'human resources', 'operations', 'business operations', 'business development', 'sales', 'development', 'strategy', 'value engineering', 'user insights & support', 'saas', 'ai platform', 'data scientist', 'social media manager', 'soc']);
        /* His rule, and the third place it has caught the same name: a card names its provider once.
           A Databricks internship was printing it in the pill beside the title and again as a chip in
           the skills row, so a reader saw the same word twice in two different shapes and could only
           read the second as a skill. The chip goes when it is the provider, whatever the card type:
           the pill and the credit line are where a provider belongs, and the chip row is for skills. */
        const providerNames = new Set([item.provider, item.orgName, item.orgNameEn, item.platform,
            item.company, item.organisation, item.organization, item.employer]
            .filter((v) => typeof v === 'string' && v.trim())
            .map((v) => v.trim().toLowerCase()));
        const skillList = (Array.isArray(item.skills) ? item.skills : [])
            .filter((v) => typeof v === 'string' && v.trim() && !NOT_A_SKILL.has(v.trim().toLowerCase())
                && !providerNames.has(v.trim().toLowerCase()))
            .slice(0, 8);
        const earned = (function () {
            try {
                if (window.HYT_COURSE_SKILLS && typeof window.HYT_COURSE_SKILLS.earnedSet === 'function') return window.HYT_COURSE_SKILLS.earnedSet();
            } catch (e) { /* no account, or the read has not answered yet: nothing is marked */ }
            return null;
        })();
        const hasEarned = (name) => !!(earned && typeof earned.has === 'function' && earned.has(String(name).toLowerCase()));
        const skillChips = skillList
            .map((name) => ({ name, done: hasEarned(name) }))
            .sort((a, b) => Number(a.done) - Number(b.done));
        /* The front carries no skill chips: the flip does. */
        /* The field chip takes the track's own colour, the same one the plate is painted with, so a
           card never says one word in two colours: BUSINESS on the plate in navy and Business in a
           fixed red chip underneath read as two different facts when they are the same one. */
        const TRACK_HUE = {
            'business': 212, 'general': 220, 'engineering': 26, 'humanities': 46, 'health': 158, 'data': 186,
            'design': 330, 'education': 142, 'environment': 120, 'finance': 204, 'languages': 8, 'law': 238,
            'marketing': 312, 'media': 348, 'science': 172, 'social-science': 286, 'software-engineering': 196,
            'ai-deeplearning': 268, 'agriculture': 96, 'neutral': 216
        };
        const trackHue = TRACK_HUE[String(item.track || '').trim()] || TRACK_HUE.neutral;
        /* A cover that is the provider's mark rather than a photograph shows the plate, and the plate
           carries the track word at cover scale. The field chip under the description is the same
           field in the same words: one fact twice on one face, which is the fault he flags most. The
           plate keeps its word and the chip stands down - but only where the word is actually on
           screen, which is the logo covers and the no-picture plates, not the photographs that sit
           over the plate. */
        const markOnPlate = !thumb || plateCover || /\/logos\//.test(String(thumb)) || isBannerOrLogoThumb;
        /* The plate's track word is gone: a band that holds no picture has nothing for a word to
           label, and the field chip under the description says the same thing in the reader's flow.
           So the chip always renders. */
        const coverShowsTrackWord = false;
        /* The cover's own markup decides whether a photograph sits over the plate, so the card says so
           itself instead of leaving a later pass to guess from the image's address. */
        const coverIsPhoto = !!thumb && !plateCover && !/\/logos\//.test(String(thumb)) && !isBannerOrLogoThumb;
        const fieldRow = (fieldChips.length && !coverShowsTrackWord)
            ? `<div class="hyt-card-fields">${fieldChips.map((f) => `<span class="hyt-field-pill" style="--field-hue:${trackHue}">${escapeHtml(f)}</span>`).join('')}</div>`
            : '';

        /* An internship card said nothing about how long the internship runs or when the
           application closes, while the job card beside it printed Posted. Both are the record's
           own fields - term ("8 - 16 weeks") and deadline - so both print where the record states
           them, and a record that states neither prints no line rather than an invented one. */
        const termText = String(item.term || item.termEn || '').trim();
        const oppWhere = String(item.location || item.locationEn || '').trim();
        const applyByRaw = item.deadline || item.endDate || '';
        const applyBy = applyByRaw ? (function (v) {
            const d = new Date(String(v).slice(0, 10) + 'T12:00:00');
            return isNaN(d.getTime()) ? String(v)
                : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        })(applyByRaw) : '';
        const schedHas = isCourse ? !!(item.duration || levelLabel)
            : !!(termText || applyBy || oppWhere);
        const skills = Array.isArray(item.skills) && item.skills.length > 0 ? item.skills.slice(0, 5) : [];
        // ── the cover a card wears when the provider published no photograph ──
        // Drawn from the record itself: the provider's own initial set huge and cropped by the
        // cover's edge, and a hue hashed from the provider's name so two cards side by side are not
        // the same block of color. It is typography and code-art, not a picture of anything.
        const coverGlyph = getMonogramText(String(provider || title || '?'));
        let coverHue = 7;
        for (const ch of String(provider || title || '')) coverHue = (coverHue * 31 + ch.charCodeAt(0)) % 360;
        const coverStyle = `--hyt-cover-hue:${coverHue}`;
        // The picture is a target: a thumb taps the card's picture, and until now only the title
        // and the primary button went anywhere. The cover carries one anchor over the whole plate,
        // so a photographed cover and a designed one behave the same. It is out of the tab order
        // and hidden from the accessibility tree on purpose: the title link is the same
        // destination, and two stops for one page is one stop too many. A screen reader meets the
        // card once, as the title, and a pointer meets the picture it aimed at.
        /* The picture used to be a second anchor to the record. It is part of the card's own face
           now: the reader asked for the whole face to be the thing that turns the card over, and
           a plate that navigated while the rest of the face turned would be the same surprise in
           a new place. The record keeps the title link and the labelled icon beside Save. */
        const coverLink = '';
        // The same rule covers the View Details icon and the small Details pill that used to sit
        // under the primary: one destination is one Tab stop. The icon stays where the design puts
        // it and answers a pointer, out of the tab order and out of the accessibility tree; the
        // pill is gone, because a third route to the page a title already opens is a control a
        // keyboard user walks past twice and a screen reader announces twice. The title is the
        // card's one stop per face, which is why it keeps its name and its focus ring.
        const favIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="${isFav ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>`;
        // ── where an application starts ────────────────────────────────────────
        // An internship is applied to on the details page: that page carries the in-app apply
        // ("Apply through HuntYourTrack", components.js owns the dialog) beside the employer's own
        // link, and it offers both for every internship row in the opportunities store. The card's
        // one action therefore opens that page. A visitor who leaves the site from the card never
        // learns an in-app application exists, which is what the wide green button was doing.
        //
        // The details page's own test is an internship row that is in the opportunities store
        // (details.html). A card is only ever drawn from such a row, so on the card that test is
        // the same set as "this record is an internship". Measured on main cc2497b5: every
        // internship card answered getById with its own row - 18 of 18 on internships.html,
        // 12 of 12 on search.html, 2 of 2 on student.html, out of 309 rows in the store.
        //
        // A course keeps its own button: a course is enrolled from the provider, not applied to.
        //
        // One limit is inherited, not introduced here: an application to a catalogue internship is
        // recorded and shown to the student, and an employer's Hiring Hub only reads applications
        // joined to its own postings (the rows the API marks source:'employer'). So the in-app
        // apply reaches an employer on those rows only, and the employer's own link on the details
        // page is the route that always reaches somebody. That is the details page's existing
        // behaviour and this change does not alter it.
        /* The card keeps the small info icon beside the primary control: it is a pointer target for
           the details page, out of the tab order, so a keyboard reader still meets that page once.
           The card's own test holds it there (tests/opportunity-link-label.spec.ts). */
        const detailsTitle = isCourse ? 'Open the course page' : (isJob ? 'Open the posting' : 'Open the internship page');
        const infoIconSvg = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;

        const inAppApply = !isCourse && !isJob && item.type !== 'job';
        const actionLabel = isJob ? (jobHasApply ? 'Apply on their site ↗' : 'View details →')
            : (isCourse ? courseActionLabel(item, actionUrl) : opportunityLabel(item, actionUrl));
        /* The first press on a card lands on the details page, because that is where the reader can
           see what they are applying to; the off-site address is offered beside it as a deliberate
           second press, for a reader who already knows. It used to be the primary control, so a
           reader still choosing was taken off the site by the first press (US975). The second
           control exists only when the record carries an address to go to: a posting with none, or
           with a link this pass retired, offers the details route alone. */
        /* A posting whose own page answered 404 or 410 is not one to send a reader to: the store's
           single rule for that is usableJob, so the card offers the details route alone. */
        const actionIsLive = isJob ? usableJob(item) : /^https?:\/\//i.test(String(actionUrl || ''));
        const externalUrl = actionIsLive ? String(actionUrl || '') : '';
        /* The primary control says what the reader would be visiting, in the record's own words:
           "Visit course", "Visit internship", "Visit job". It said "Visit provider" for a course
           and "Apply on their site" for a posting, which named the destination rather than the
           thing the reader is looking at. The accessible name is the same string. */
        /* His words of 20 December: the button names the type the badge names - "View the course",
           "Visit the internship", "Visit the job" - so the foot of the card and the corner of the
           cover cannot disagree about what the reader is looking at. */
        const externalLabel = isJob ? 'Visit the job ↗'
            : (isCourse ? 'View the course ↗' : 'Visit the internship ↗');
        /* 23 December, his report from inside the account: the button said "View details" on the
           course and the internship card alike, and in My Track it fell back to that generic label
           while the catalogue showed something else for the same kind. The words were being decided
           by the row's incidental fields (`inAppApply` asks whether this record's type is a job),
           so a record drawn from a saved row answered differently from the same record drawn from
           the catalogue. One function, keyed by the kind the card is drawing, so the label cannot
           drift between surfaces: the catalogue, the saved grid and My Track all pass the same kind
           and get the same words. */
        const primaryLabel = primaryLabelFor(isCourse ? 'course' : (isJob ? 'job' : 'internship'), detailsUrl);
        // a course that never stated a level says nothing here rather than claiming "All Levels"
        // level is a constant in the data, so it is not printed as if it were assessed
        const audienceLabel = item.targetFaculty || item.targetFacultyEn
            || (isLanguageWord(item.faculty) || isLanguageWord(item.discipline) ? '' : facultyLabel(item.faculty || item.discipline));
        // Skills, in two branches and no third. First the record's own list. If it publishes none,
        // the skills most of that track's publishing courses share - but only for a track with at
        // least ten rows and a quarter of them publishing a list (TRACK_SKILL_FALLBACK, below).
        // Otherwise nothing: the card says nothing rather than a skill it cannot stand behind.
        // There is no third route and no text matching anywhere in it.
        const ownSkillsListed = (Array.isArray(item.skills) ? item.skills : [])
            .filter(value => typeof value === 'string').map(value => value.trim()).filter(Boolean);
        const trackFallback = ownSkillsListed.length ? null : (TRACK_SKILL_FALLBACK[String(item.track || '').trim()] || null);
        const ownSkills = ownSkillsListed.length ? ownSkillsListed : (trackFallback ? trackFallback.skills.slice() : []);
        /* His voice of 20 December: the skills are named one by one, written out, not carried in a
           sentence that says the reader will learn things. Only the record's own list is named here:
           the track fallback above is authored by us rather than published by the provider, so it
           never becomes a named skill on a card. A record that publishes none gets no row. */
        const namedSkills = (function () {
            const seen = new Set();
            const out = [];
            for (const value of ownSkillsListed) {
                const key = value.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                out.push(value);
            }
            return out.slice(0, 6);
        })();
        /* His correction of 20 December: the fallback goes back, but as its own row with its own
           label. A row that publishes its own skills never shows it, and it is never merged into
           that list: "Skills this track usually needs" says what it is, so a reader is never told
           the course teaches what its track usually asks for. */
        const trackSkills = (!ownSkillsListed.length && trackFallback) ? trackFallback.skills.slice(0, 6) : [];
        /* The back's own two blocks, restored after the merge onto main: the skills switch and the
           track chip the back reads are main's, and this card's front decides the same facts in the
           body, so both read the same values rather than a second definition of each. */
        const showCardSkills = !isCourse || !!(window.HYT_COURSE_SKILLS
            && typeof window.HYT_COURSE_SKILLS.skillsGroupOpen === 'function'
            && window.HYT_COURSE_SKILLS.skillsGroupOpen());
        /* The face no longer prints the skills - his words of 21 December - so the back is where
           they live. The back keeps the rule it already had: a closed skills group draws no chip
           anywhere on the card, which is what two tests already hold and what the reader set. */
        const cardSkills = showCardSkills ? ((namedSkills && namedSkills.length) ? namedSkills : ownSkills) : [];
        const cardTrack = (function () {
            if (!isCourse) return null;
            const raw = String(item.track || '').trim();
            if (!raw || raw.toLowerCase() === 'general') return null;
            const label = (window.HYT_LABELS && typeof window.HYT_LABELS.trackLabel === 'function')
                ? (window.HYT_LABELS.trackLabel(raw) || raw) : raw;
            return { id: raw, label: label };
        })();
        const topicLabels = new Set();
        const courseTopics = isCourse ? ownSkills.filter(value => {
            const key = value.toLowerCase();
            if (topicLabels.has(key)) return false;
            topicLabels.add(key);
            return true;
        }).slice(0, 4) : [];
        const learnBullets = [];
        if (backDesc.length > 15) learnBullets.push(backDesc);
        // ── who it is for, what it gives you, where it leads ───────────────────
        // All three are read off fields the record carries, and the catalog is thin here: of
        // 10,243 courses 2,584 state an academic level, 1,950 state a certificate and 1,717 are
        // placed on one of our authored roadmaps; of 309 internships every row names a target
        // faculty and 61 state a stipend. A record without the field prints no block, and none of
        // the three is composed from the title.
        const ACADEMIC_STAGE = /undergraduate|graduate|high school|non-credit/i;
        const stageLabel = levelLabel && ACADEMIC_STAGE.test(levelLabel) ? levelLabel : '';
        const difficultyLabel = levelLabel && !stageLabel ? levelLabel : '';
        const tidyFaculties = (v) => String(v || '')
            .replace(/\s*\([^)]*\)\s*/g, ' ')
            .replace(/\s*[\u2022;]\s*/g, ', ')
            .replace(/\s*&\s*/g, ', ')
            .replace(/\s*\/\s*/g, ', ')
            .replace(/\s+/g, ' ').trim();
        /* A record's own answer first; where it has none, the line authored for its track, which
           says who the track serves rather than inventing anything about this row. A row whose
           track has no line keeps the block off the card. */
        const trackLine = window.HYT_LABELS && window.HYT_LABELS.trackAudience
            ? window.HYT_LABELS.trackAudience(item.faculty || item.discipline || item.track || '')
            : '';
        const forLine = isCourse
            ? (stageLabel.replace(/\s*&\s*/g, ' and ') || trackLine)
            : ((window.hytLabelCase ? window.hytLabelCase(tidyFaculties(item.targetFaculty || item.targetFacultyEn || '')) : tidyFaculties(item.targetFaculty || item.targetFacultyEn || '')) || trackLine);
        const givesLine = isCourse ? String(item.certificate || '').trim() : String(item.stipend || item.stipendEn || '').trim();
        // "General" is the catalog's way of saying it filed the row nowhere, so it is not
        // printed as a field: a student learns nothing from it, and the same word fills 3,783 rows.
        // The faculty label is printed as one value and never split, because the label already
        // names several subjects ("Engineering (Civil, Mechanical, Electrical)") and splitting it
        // made a merge-sort course read as civil engineering.
        const FIELD_NON_ANSWERS = /^(general|other|unknown|all|misc)$/i;
        const fieldLine = isCourse && audienceLabel && !FIELD_NON_ANSWERS.test(String(audienceLabel).trim())
            ? String(audienceLabel).trim() : '';
        // the facts grid prints only the facts this record carries: an internship with no term and
        // no location was drawing an empty bordered box above its first block
        const backFacts = [];
        /* The record states its length and its hours in one string - "4 weeks of study, 2-3 hours/week"
           - so the back splits it into the two facts a reader is looking for. Nothing is composed: a
           record that states only one of them prints only that one, under the name it belongs to. */
        if (isCourse && item.duration) {
            const durationText = String(item.duration).trim();
            const split = /^(.*?),\s*(.*\bhours?\b.*)$/i.exec(durationText);
            if (split) {
                backFacts.push(['Length', split[1].trim()]);
                backFacts.push(['Hours', split[2].trim()]);
            } else {
                backFacts.push(['Duration', durationText]);
            }
        }
        /* Level, Field, Region and Type are on the front - the level chip, the field chips, the
           region chip beside the instructor and the COURSE badge on the cover. The back is a
           continuation, so it does not print them again. */
        if (!isCourse && (item.term || item.termEn)) backFacts.push(['Term', item.term || item.termEn]);
        if (!isCourse && (item.location || item.locationEn)) backFacts.push(['Where', window.HYT_PLACE ? window.HYT_PLACE(item.location || item.locationEn) : (item.location || item.locationEn)]);
        /* The COST row is off the catalogue on his instruction of 20 December. One row of 10,121 carries
           isFree = false and the dataset holds no price, currency or amount anywhere, so the row could
           not tell a reader what a course costs - it only contradicted the product's own statement that
           everything is free. The row comes back with a price in it, and not before. */
        /* The same word the front's chips carry: two taxonomies for one course made the card
           contradict itself - "UI UX Design" on the front, "Programming, AI & Cybersecurity" on
           the back, for the same row. */
        /* The provider, named on the back as the body behind the course rather than as a repeat of
           the platform line. */
        if (isCourse && provider && String(provider).trim().toLowerCase() !== String(item.platform || '').trim().toLowerCase()) backFacts.push(['Provider', String(provider).trim()]);
        /* The back had a void in the middle on a record that states no duration, level or field:
           the Middlesex course card was the one he sent back, and it carried nothing but its title
           between two rules. These are the record's own fields, printed as facts, so the back is
           filled with what the catalogue knows rather than with space. */
        /* Country and language left the front, so the back is where they live now. */
        /* The catalogue's region field holds a region - "East Asia", "Europe" - so the label says
           Region. A row whose value happens to be a country reads correctly either way; a label
           that promises a country and prints a region does not. */

        /* The region is a back fact. It was put on the front for one round and he corrected that:
           the front carries the platform where it belongs, and the back carries where the course is
           catalogued. Region and Language sit next to each other in the grid. */
        if (regionLabel) backFacts.push(['Region', regionLabel]);
        /* His instruction of 21 December: Language does not belong on the back. The course face
           carries it now, on the schedule line with the duration, so the back is not a second front. */
        /* His voice of 20 December: the back carries the date, so a reader knows before committing an
           evening. The catalogue has its own start and end columns and no row fills them today (0 of
           10,121), so this prints nothing on today's data - and a record without a date prints no row
           rather than an empty one, which is the rule for all six facts. */
        if (isCourse && item.startDate) backFacts.push(['Starts', hytDateShort(item.startDate)]);
        if (isCourse && item.endDate) backFacts.push(['Ends', hytDateShort(item.endDate)]);
        if (isCourse && item.license) backFacts.push(['Certificate', item.license]);
        /* What the provider itself publishes about how the course runs. MIT OpenCourseWare states the
           term it was taught in, the course number and its subject area; those are its own fields,
           carried by 2,429, 2,433 and 936 rows, and nothing here is composed from anything else. */
        if (isCourse && item.asTaughtIn) backFacts.push(['Taught', String(item.asTaughtIn).trim()]);
        if (isCourse && item.courseNumber) backFacts.push(['Course no.', String(item.courseNumber).trim()]);
        if (isCourse && item.subject && !trackLabel) backFacts.push(['Subject', String(item.subject).trim()]);
        /* His order of 20 December for the back: where the course is, then how long it runs, then what
           the course's own site says about it. One sort by a named order, so no push above has to move
           and a new fact only needs its place in this list. */
        const BACK_FACT_ORDER = ['Region', 'Where', 'Length', 'Hours', 'Duration', 'Term', 'Language',
            'Certificate', 'Taught', 'Course no.', 'Subject', 'Provider', 'Starts', 'Ends'];
        backFacts.sort((a, b) => {
            const ia = BACK_FACT_ORDER.indexOf(a[0]);
            const ib = BACK_FACT_ORDER.indexOf(b[0]);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
        });
        /* Type is off the back: the cover carries the COURSE badge, and the same word twice on one
           card is the fault he has caught more than any other. */

        /* A record with no cover used to print no band at all, so its card started 190px higher than
           the card beside it: in one For you row two titles sat at 2167 and the third at 2357, and the
           row read as broken rather than as a course with no picture. US94 closed the band so a card
           would not hold an empty block; that was written when the alternative was a blank box with a
           shimmer on it. The band is back for this case, at the height a cover occupies, and it carries
           nothing: no plate, no initials, no invented colour - only the card's own muted surface, so a
           missing picture reads as deliberate. aria-hidden keeps it out of a screen reader's way. */
        /* The info control is drawn only when the page behind it holds something the card does not:
           a button that opens an empty page is worse than no button. */
        const hasDetail = !!(desc || topicChips.length || ownSkills.length || levelLabel
            || item.duration || termText || applyBy || item.language || item.region
            || item.license || item.courseNumber || item.asTaughtIn);
        /* Found in the nine-frame set, 20 December: the internship card carried no type badge at all.
           The course and the job card both say what they are in the cover's corner, and this branch -
           the band a posting with no picture gets - was the one branch that drew nothing. The word is
           the record's own: Internship, Training, Course. */
        /* The strip a record with no picture keeps now carries the organisation's mark on a tile,
           the way the posting card's strip does: one treatment for one absence, on both card types.
           A record with no mark either keeps the strip and the kind badge alone. */
        const emptyBand = !hasVisual ? `
            <div class="hyt-card-media is-empty-band" style="${coverStyle}">${ogLogo ? `<span class="hyt-card-cover-plate"><img src="${escapeHtml(ogLogo)}" alt="" loading="lazy" decoding="async" /></span>` : ''}${plateCover || !kindBadge ? '' : `<span class="hyt-card-kind-badge">${escapeHtml(kindBadge)}</span>`}</div>` : '';
        /* A course with no picture is not a hole in the card: the plate stays at its height and
           carries the provider's mark on the track's colour with the track word under it, which is
           the same plate the picture would sit on. 1,911 of the 10,121 rows have no image, and the
           rule that keeps scored artwork off the front will send more rows here, so it is drawn
           deliberately rather than left empty. A record that is not a course keeps the plain band. */
        /* 23 December: a posting with no picture was given an empty muted band, and he named it - an
           empty dark box in a row of pictures. It wears the same designed plate the course card wears:
           the record's own initials on a hue hashed from its name, at the cover's own scale, in the
           same 16:9 box a picture occupies, so a row is one size whether or not the source published
           an image. Nothing is invented: the letters are the name's, the colour is derived from it. */
        const noPicturePlate = `
            <div class="hyt-card-media hyt-card-clean-cover is-loaded is-nocover" style="${coverStyle}">
                <span class="hyt-clean-cover-glyph" aria-hidden="true">${escapeHtml(coverGlyph)}</span>
                ${coverLabel ? `<span class="hyt-clean-cover-track">${escapeHtml(coverLabel)}</span>` : ''}
                ${coverLink}${plateCover || !kindBadge ? '' : `<span class="hyt-card-kind-badge">${escapeHtml(kindBadge)}</span>`}
            </div>`;
        /* A logo is a plate, not a photograph: contained on its own ground at about forty per cent of
           the band's width, never stretched and never cropped. The ground is a token so it flips with
           the theme - a dark mark on a light plate would vanish on the dark card. */
        /* The plate follows the mark, not a constant. scripts/covers/measure-mark-ink.js reads the
         * mark's own pixels at build time and writes its dominant colour and whether its ink is
         * light; a light mark takes the dark end of its own colour as a ground so it still reads, a
         * dark one takes a soft tint of it on the card's surface. Nothing measured falls back to
         * the surface, never to white. */
        const plateGround = (mark) => {
            if (!mark || !mark.dominant) return '';
            const tint = mark.ink === 'light'
                ? `color-mix(in srgb, ${mark.dominant} 26%, var(--hyt-ink-on-fill))`
                /* A dark-ink mark needs a light ground on both themes, or it disappears into a
                   dark plate; the tint still comes from the mark's own colour, never white. */
                : `color-mix(in srgb, ${mark.dominant} 18%, var(--neutral-100))`;
            return ` style="--plate-ground: ${tint}; --plate-ring: color-mix(in srgb, ${mark.dominant} 45%, var(--color-border))"`;
        };
        const logoPlate = ogLogo ? `
            <div class="hyt-card-media is-logo-plate"${plateGround(ogMark)}><img class="hyt-logo-plate-img" src="${escapeHtml(ogLogo)}" alt="${escapeHtml(provider || title)}" loading="lazy" decoding="async" />${plateCover || !kindBadge ? '' : `<span class="hyt-card-kind-badge">${escapeHtml(kindBadge)}</span>`}</div>` : '';
        const mediaBand = logoPlate ? logoPlate : !hasVisual ? noPicturePlate : isBannerOrLogoThumb ? `
            <div class="hyt-card-media hyt-card-clean-cover is-loaded${thumb ? '' : ' is-nocover'}" style="${coverStyle}">
                <span class="hyt-clean-cover-glyph" aria-hidden="true">${escapeHtml(coverGlyph)}</span>
                ${coverLabel ? `<span class="hyt-clean-cover-track">${escapeHtml(coverLabel)}</span>` : ''}
                ${coverLink}
            </div>` : `
            <div class="hyt-card-media has-cover-base${thumb ? '' : ' is-nocover'}${(!isCourse && thumb) ? ' hyt-thumb-contain' : ''}"${curatedCover && curatedCover.src ? ' data-curated="1"' : ''}>
                <div class="hyt-cover-base"${plateCover ? '' : ' aria-hidden="true"'}>
            ${plateCover && kindBadge ? `<span class="hyt-card-kind-badge hyt-card-kind-badge--on-plate">${escapeHtml(kindBadge)}</span>` : ''}${coverLabel ? `<span class="hyt-clean-cover-track">${escapeHtml(coverLabel)}</span>` : ''}
                </div>
                ${thumb ? `<img class="hyt-card-thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(title)}"${thumbDesigned ? ' data-designed="1"' : ''} loading="lazy" decoding="async" draggable="false" data-plate="${escapeHtml(thumbFallback)}" onload="var p=this.parentElement; if(p)p.classList.add('is-loaded');" onerror="var p=this.parentElement; var f=this.getAttribute('data-plate'); if(f && this.getAttribute('src')!==f){ this.setAttribute('src', f); this.setAttribute('data-designed','1'); if(p)p.classList.add('is-loaded'); return; } this.remove(); if(p){p.classList.add('is-nocover'); if(window.hytCardCoverFallback) window.hytCardCoverFallback(p);}" />` : ''}
                ${coverLink}${plateCover || !kindBadge ? '' : `<span class="hyt-card-kind-badge">${escapeHtml(kindBadge)}</span>`}
            </div>`;
        return `
        <article class="hyt-unified-card hyt-3d-card cc-card ${isCourse ? 'course-card' : 'opp-card'}" data-flip-angle="0" data-kind="${normalizedKind}" data-record-kind="${kindWord}" data-id="${escapeHtml(item.id)}" data-provider="${escapeHtml(provider)}" data-platform="${escapeHtml(item.platform || '')}" data-track="${escapeHtml(item.track || item.discipline || '')}" data-faculty="${escapeHtml(item.faculty || item.facultyTrack || '')}" data-org="${escapeHtml(String(item.orgName || provider || '').trim())}"${coverIsPhoto ? ' data-cover-photo="1"' : ''} data-cover-art="${artHasStoredFile ? 'file' : 'none'}">
            <div class="hyt-3d-inner">
                <div class="hyt-3d-face hyt-3d-front">
                    ${mediaBand}<div class="hyt-card-body">
                        <!-- The front, in his order of 21:41: the cover above, then the title with the
                             issuer's mark beside it, then the line under the mark that names the issuer
                             and the platform, then the stars and the review count, then the two facts
                             that say where and in what language, at the foot. The word PROVIDER is
                             gone: the mark and the line say who publishes it, and a label that only
                             named a role was a third thing saying the same. -->
                        <!-- The card opens with the cover and the title: the mark and the provider's name
                             sit under the title, together, since his list of 20 December. -->
                        <!-- His fourth and settled revision of this row, 20 December: the mark sits with the
                             TITLE, not the description; Follow ends the title's last line; the description goes
                             back below Follow; the provider chip is the attribution, so no "from X" line; and
                             nothing else is added back on our own judgement. -->
                        <div class="hyt-card-headline">
                            ${(() => {
                                const issuerName = String(provider || item.orgName || '').trim();
                                const markBox = cardMarkSrc
                                    ? `<span class="hyt-issuer-box"${markHaloOf(cardMarkSrc) ? ' data-halo="1"' : ''}><img class="hyt-issuer-mark" src="${escapeHtml(cardMarkSrc)}" alt="${escapeHtml(issuerName)}" loading="lazy" decoding="async" data-initials="${escapeHtml(cardMonogram)}" data-hue="${cardMonogramHue}" onerror="window.HYT_CARD_MARK_FAIL&&window.HYT_CARD_MARK_FAIL(this)"></span>`
                                    : (cardMonogram ? `<span class="hyt-issuer-box hyt-issuer-box--mono" style="--mark-hue: ${cardMonogramHue}" aria-hidden="true">${escapeHtml(cardMonogram)}</span>` : '');
                                /* Found by the random sample, 20 December: with a mark and a long name in the
                                   row, the title was squeezed to a width of zero and the card rendered with no
                                   title at all. The name is written beside the mark only when there is no mark
                                   to carry it - a drawn mark names the organisation, and the credit line under
                                   the title names it in full. A fragment of a name ("husetts Institute of
                                   Tech") is worse than no second copy of it. */
                                /* His call of 20 December, made for him after the count: the words mark does not
                                   draw. When there is no picture, the name it would spell is already printed on
                                   the provider line directly underneath - 4,166 cards said the same name twice,
                                   and not one of them had a different person on that line. A mark that is a
                                   picture still draws; the words are the line's job. */
                                const issuerText = '';
                                /* The issuer line carries a fact the card does not already hold: a person.
                                   Where it names the same organisation the provider field and the mark
                                   already name, it is the third time the card says it and it goes. A row
                                   with neither a person nor a platform draws no line at all: an empty
                                   element is a slot that keeps its height for a fact that is not there. */
                                const issuer = String(creditLead || '').trim();
                                const org = String(provider || item.orgName || '').trim();
                                /* His refinement of 20 December: one line - who gives the course, then a small
                                   circle marking the platform, then the platform's name. The name is the
                                   instructor where the record carries one, and the organisation we do have
                                   where it does not: a Google course taught by a person is Google's and the
                                   person teaches it, so both facts sit on one line and the circle says which
                                   is which. */
                                /* His rule of 20 December, in two layers: the mechanical one first. If the
                                   platform's name contains the institution's name, or its registered short
                                   form, they are one organisation and the institution line is dropped - MIT
                                   OpenCourseWare contains MIT, which is the short form of Massachusetts
                                   Institute of Technology. Stanford University beside Coursera contains
                                   neither, so both stay. The platform chip survives, because it names the
                                   thing the student enrolls through. What the rule cannot catch goes into the
                                   registry's alias map as it is found, never guessed up front. */
                                const shortForm = (name) => String(name || '').split(/[^A-Za-z]+/)
                                    .filter((w) => w && !/^(of|the|and|for|at|in|de|del|la|le)$/i.test(w))
                                    .map((w) => w[0]).join('').toLowerCase();
                                const platformContainsOrg = !!platformLabel && !!org && (() => {
                                    const plat = String(platformLabel).toLowerCase().replace(/[^a-z0-9]+/g, '');
                                    const full = String(org).toLowerCase().replace(/[^a-z0-9]+/g, '');
                                    const short = shortForm(org);
                                    return (full.length > 2 && plat.includes(full))
                                        || (short.length >= 2 && plat.includes(short));
                                })();
                                const personName = (!issuer || (org && issuer.toLowerCase() === org.toLowerCase())) ? org : issuer;
                                const sameAsPlatform = !!personName && !!platformLabel
                                    && personName.trim().toLowerCase() === String(platformLabel).trim().toLowerCase();
                                /* His rule of 21 December, and the reason this row exists at all: the
                                   provider is named once on a card. Where a mark file draws the
                                   organisation, the word is not written again beside it - the logo and the
                                   word are one name in two shapes. Where there is no mark, the name goes in
                                   the coloured pill under Follow, which is where he wants the provider to
                                   live: a marked pill, not loose text somewhere else on the card. */
                                const teaches = !!issuer && !!org && issuer.toLowerCase() !== org.toLowerCase();
                                /* His point of 21 December, and the fault he named twice: a card whose cover
                                   already draws the employer's initials does not print the name again under
                                   Follow. The cover's mark is the card's one mark; where the cover holds a
                                   photograph or a logo plate, the name has nowhere else to live and the pill
                                   is what says who it is from. */
                                const coverDrawsMark = !thumb && !ogLogo;
                                /* 23 December, his order: a picture mark carries no name, so a card whose
                                   mark is a cut symbol said "Coursera" and never said "Codio". The name is
                                   written when the mark is a picture and it is not the platform's own name;
                                   a wordmark already spells it, so nothing is written twice. */
                                /* 23 December, his call on the frame: a provider's name cut mid-word tells
                                   the reader less than the mark did ("Amazon Web Ser..."). The pill keeps one
                                   line - the credit row it sits in is one line by design, so the row's height
                                   cannot start depending on the length of a name again - and the name is cut
                                   at a word boundary, with the whole name in the pill's title. */
                                const pillName = (function (name) {
                                    const full = String(name || '').replace(/\s+/g, ' ').trim();
                                    if (full.length <= 24) return full;
                                    const cut = full.slice(0, 24);
                                    const sp = cut.lastIndexOf(' ');
                                    return ((sp > 10 ? cut.slice(0, sp) : cut).trim()) + '\u2026';
                                });
                                const markIsPicture = !!cardPair && cardPair.drawnKind !== 'wordmark';
                                const providerPill = ((!cardMarkSrc && !coverDrawsMark) || markIsPicture) && org && !platformContainsOrg && !cardDrawsWord
                                    ? `<span class="hyt-prov-pill" style="--prov-hue: ${cardMonogramHue}" title="${escapeHtml(org)}"><span class="hyt-prov-dot" aria-hidden="true"></span><span class="hyt-prov-name">${escapeHtml(pillName(org))}</span></span>`
                                    : '';
                                /* The person who explains the course is not the provider: the record names
                                   them, and a bare name in this row read as a second provider. The word
                                   "teacher" says which of the two names this one is. */
                                /* 28 December: a "teacher" whose name is the provider's own name is the
                                   provider said twice on one line, and on the render it read as three lines of
                                   the same organisation. The line keeps a person and drops an organisation. */
                                const teacherIsOrg = !!org && !!issuer
                                    && String(issuer).toLowerCase().indexOf(String(org).toLowerCase()) >= 0;
                                const teacherLine = (teaches && !teacherIsOrg)
                                    ? `<span class="hyt-card-where" data-credit-line><span class="hyt-where-role">teacher</span> <span class="hyt-where-person"${cardLang}>${escapeHtml(issuer)}</span></span>`
                                    : '';
                                /* The mark's box carries a picture and a picture does not spell a name, so the
                                   provider's name is written beside that mark on the row above, not here:
                                   a card never leaves the provider to be recognised from a shape alone. */
                                /* His rule of 20 December, third time of asking: the name is not written when the
                                   picture already says it - and the platform chip is the same fact in another
                                   shape. When the drawn mark is the wordmark, or the name is already written on
                                   the row above, a chip that repeats it is the provider named twice. The test is
                                   the registry's, not a list of providers. */
                                const platformNamesOrg = !!platformLabel && !!org
                                    && String(platformLabel).trim().toLowerCase() === org.toLowerCase();
                                /* The platform is marked, not pilled: a small circle then its name, so the
                                   line reads as one sentence rather than a name with a badge pushed to the far
                                   right. Where the name and the platform are the same word it is written once.
                                   His order of 21 December: the site name is not printed a second time when
                                   the provider's mark already says it. The rule is the same word, not the same
                                   fact - a Microsoft course on Coursera keeps "Coursera", because that is the
                                   only thing on the card that says where the course lives. */
                                /* 28 December: not a pill. A round badge, the size of the mark beside it, holding
                                   the platform's initial - the shape he described. */
                                const platformChip = platformBadgeHtml('', !!(sameAsPlatform || platformNamesOrg));
                                /* 28 December, his second look at the render: not a pill and not a chip. The
                                   provider's name in plain text with the platform under it as "on Coursera",
                                   one lockup, left-aligned in the row and clear of the mark - the shape he
                                   described, and not the shape the first attempt drew. */
                                /* 28 December, his reversal, and main's: the indented name block goes. "IBM"
                                   over "on Coursera", set clear of the mark, is not the shape he wants, and the
                                   left gap it needed is the thing he asked about first. The platform is the blue
                                   pill again, on the person's line, the way it was before: the mark already says
                                   who publishes the course, so the name is not written a second time, and the
                                   pill is the only thing on the card that says where the course lives. */
                                /* 28 December, main's relay of his fourth look: the credit row is the card's
                                   first row and it is one row - the mark at the left edge, the platform's
                                   round badge immediately after it, then Follow at the far right. Nothing
                                   on a second line, and no empty strip between the mark and the badge. */
                                const barFollow = opts.noFollow ? '' : `<button type="button" class="hyt-follow-btn hyt-follow-btn--head hyt-follow-btn--plus ${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? 'is-following' : ''}" data-follow-target="${escapeHtml(provider)}" aria-label="${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? 'Following' : 'Follow'} ${escapeHtml(provider)}" title="${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? 'Following' : 'Follow'} ${escapeHtml(provider)}" onclick="window.HYT_FOLLOWS && window.HYT_FOLLOWS.toggle('${escapeHtml(provider).replace(/'/g, '&#39;')}', '${isCourse ? 'provider' : 'employer'}', this)"><span class="hyt-follow-glyph" aria-hidden="true">${window.HYT_FOLLOWS && window.HYT_FOLLOWS.isFollowing(provider) ? '\u2713' : '+'}</span><span class="hyt-follow-label">Follow</span></button>`;
                                const leadMark = markBox ? `<span class="hyt-card-lead-mark">${markBox}${issuerText}</span>` : '';
                                /* 28 December, his 4:13 note, the arrangement he has now described twice:
                                   the company's logo at the left under the cover, the title beside it on that
                                   same line, Follow at the far right of the line, and the provider's circle
                                   directly under Follow on the right. The person who teaches, where there is
                                   one, sits under the title on the left. */
                                /* 28 December, main's second look: Follow and the provider's circle are
                                   one column at the right of the head, so the description starts under
                                   whichever of the two blocks is taller - the title or that column - and a
                                   four-line title can no longer push the circle onto the first line of the
                                   text. The person who teaches keeps the line under the title. */
                                return `<div class="hyt-head-row">${leadMark}<h2 class="hyt-card-title"><a href="${detailsUrl}"${cardLang}${hasDetail ? ' class="hyt-details-btn"' : ''} data-title-full="${escapeHtml(title)}">${escapeHtml(title)}</a></h2><div class="hyt-head-right">${platformChip}${barFollow}</div></div>`
                                    + ((teacherLine || platformLabel) ? `<div class="hyt-head-sub hyt-head-meta">${teacherLine}${platformLabel ? `<span class="hyt-head-platform"${cardLang} title="${escapeHtml(String(platformLabel).trim())}">${(function () {
                                        /* 20:34: his mark is the platform's wordmark, the word in their own lettering,
                                           not the cut symbol in a tile. The registry knows which file is which. */
                                        try {
                                            const pair = logoPairFor(platformLabel, '');
                                            const src = pair && (pair.wordmark || pair.symbol);
                                            return src ? `<img class="hyt-platform-wordmark" src="${src}" alt="${escapeHtml(String(platformLabel).trim())}" loading="lazy" decoding="async">` : '';
                                        } catch (e) { return ''; }
                                    })()}</span>` : ''}</div>` : '');
                            })()}
                            ${/* 28 December: the title is built inside the head row above, beside the mark,
                                 so the heading is no longer a second element under it. */''}
                        </div>
                        <!-- The provider's name rides with its mark now, so this line carries only what
                             the card does not already say: a person, and the platform. -->
                        ${desc ? `<p class="hyt-card-desc"${cardLang}>${escapeHtml(desc)}</p>` : (item.__index ? `<p class="hyt-card-desc hyt-card-desc--waiting"${cardLang} data-desc-for="${escapeHtml(String(item.id))}" aria-busy="true"></p>` : '')}
                        <!-- His order of 16 December: the provider's line, the title, the description,
                             then the track chips, the skill chips, the facts, and the actions. The label
                             "About this course" is gone: the card already says COURSE at the top right. -->
                        <!-- His order of 20 December: the track gets its own labelled row with a circle, the
                             same shape as the skills row under it, so two pill rows are two named things. -->
                        <!-- 28 December, his voice note: the language is on the back (it already was, in
                             the back's own table), the level is the thing that sits over the rating at the
                             foot, and the track keeps its own row to itself. -->
                        ${fieldRow ? `<div class="hyt-card-track" data-track-row>${fieldRow}</div>` : ''}
                        <!-- 28 December, his order: "the track underneath, and what you'll get out of it
                             directly under the track". The line was computed here and read by nothing -
                             givesWhat has been built since 20 December with no surface printing it. -->
                        ${/* 28 December: the "what you'll practise" sentence is gone - the chips under it say
                              the same skills, and the sentence printed the same fact twice on one face. */''}
                        ${/* 23 December, his call: three pills, not two. A course publishing six topics showed two, which is
                                 the card deciding for the reader on almost no evidence. The row it grows is the
                                 topics row, below the track row: it costs nothing on a card with no topics and
                                 one more pill's width where the record has a third. 3,282 of the 34,454
                                 catalogue rows carry topics at all, and none of the first 24 cards on the
                                 catalogue page drew the row in this render, so the cost is measured on the
                                 arithmetic of the row, not on a card I could photograph. */''}
                        ${(() => {
                            /* 28 December, his voice: the skills are on the face of the card, under the
                               track, in the indigo - "that was much better". The back loses its skills
                               block; the face prints the same chips from the same source the course page
                               reads, so the two surfaces cannot describe one list two ways. */
                            if (!isCourse) return '';
                            const faceCs = window.HYT_COURSE_SKILLS;
                            if (!faceCs || typeof faceCs.listedSkills !== 'function') return '';
                            const faceListed = faceCs.listedSkills(item) || { skills: [] };
                            const faceSkills = (Array.isArray(faceListed.skills) ? faceListed.skills : [])
                                .filter((v) => typeof v === 'string' && v.trim()).slice(0, 6);
                            /* 28 December, 19:55: a course with no skills in the record used to draw no
                               block at all, and the card came out shorter than every other card in the
                               grid. The space is filled with the fact itself, in words, so the card
                               keeps one measure and never looks like it lost something. */
                            if (!faceSkills.length) {
                                return `<div class="hyt-card-skills hyt-card-skills--face hyt-card-skills--none" data-face-skills><span class="hyt-skills-none"${cardLang}>No skills listed for this course</span></div>`;
                            }
                            const facePills = faceSkills.map((sk) => (typeof faceCs.pill === 'function'
                                ? faceCs.pill(sk) : `<span class="hyt-skill-pill">${escapeHtml(sk)}</span>`)).join('');
                            return `<div class="hyt-card-skills hyt-card-skills--face" data-face-skills>${facePills}</div>`;
                        })()}
                        ${shownTopics.length ? `<div class="hyt-card-topics" data-topics>${shownTopics.slice(0, 3).map((t) => `<span class="hyt-topic-pill"${cardLang}>${escapeHtml(t)}</span>`).join('')}</div>` : ''}
                        <!-- His voice of 20 December: the skills are named, one pill each, on a course
                             and a posting alike. The sentence that said the reader would learn things is
                             gone: it named the same list while telling the reader what to feel about it. -->
                        <!-- His voice of 20 December: the label and the list were on one line, "Skills" with the
                             words running on beside it. The label is now its own line and the items are listed
                             under it. A skill the signed-in reader already has carries a filled circle in the
                             earned colour, so the list shows at a glance what they bring to the course. -->
                        <!-- His words of 21 December: the card carries too much, and the face keeps only
                             what decides whether to open it. The skills are a filter rather than a decision,
                             so the face no longer prints them; the back already carries the same chips, and
                             its list already falls back to the track's own when the record publishes none,
                             so nothing is lost. -->
                        <!-- His correction of 20 December: the level is not a button. It is a circle coloured by
                             the level, low on the card and on the right, with the level word beside it. The ramp is
                             the site's own: --level-beginner, --level-intermediate, --level-advanced. -->

                        ${/* His correction of 21 December, third time of asking: the face carries no
                             place, no language and no type. The posting's facts box is off the face
                             entirely - those rows live on the back now, as a small table with an icon
                             beside each value, where a reader turns the card to find them. */''}
                        ${((isCourse && (levelLabel || item.duration)) || (!isCourse && schedHas)) ? `<div class="hyt-card-schedule">
                            <div class="hyt-sched-row">
                                ${isCourse && item.duration ? `<span class="hyt-sched-time hyt-sched-duration"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg><span>${escapeHtml(item.duration)}</span></span>` : ''}
                                ${!isCourse && termText ? `<span class="hyt-sched-time"><strong>Duration:</strong> ${escapeHtml(termText)}</span>` : ''}
                                ${!isCourse && oppWhere ? `<span class="hyt-sched-where">${escapeHtml(window.HYT_PLACE ? window.HYT_PLACE(oppWhere) : oppWhere)}</span>` : ''}
                                ${!isCourse && applyBy ? `<span class="hyt-sched-time"><strong>Apply by:</strong> ${escapeHtml(applyBy)}</span>` : ''}
                                <!-- 28 December, the line he said reverses what was recorded before: the
                                     rating is at the foot on the RIGHT, the time is on the left, and the
                                     thing that sits over the rating is whether the reader has graduated -
                                     the level, which the track row used to carry on the other side. -->
                                ${(ratingValue || levelLabel) ? `<span class="hyt-card-facts-right">${levelLabel ? `<span class="hyt-level-chip ${levelTone}">${escapeHtml(levelLabel)}</span>` : ''}${ratingValue ? `<span class="hyt-sched-rating" title="Rated by ${escapeHtml(factSource || 'the platform')}"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.6 6 .7-4.5 4.1 1.2 6-5.3-3-5.3 3 1.2-6L3.4 9.8l6-.7z"/></svg><span>${escapeHtml(String(ratingValue))}</span></span>` : ''}</span>` : ''}
                            </div>
                        </div>` : ''}
                        ${(!isCourse && skillChips.length) ? `<div class="hyt-job-front-skills hyt-card-skills"><div class="hyt-job-chips">${skillChips.map((sk) => `<span class="hyt-job-chip">${escapeHtml(sk.name)}</span>`).join('')}</div></div>` : ''}
                        <!-- A line with nothing in it takes no height: the row's own stretch keeps the
                             cards level, so an empty rating line is not held open. -->
                        <!-- His order of 20 December: the stars and the view count come off the card. He
                             first asked for them on the right, then said they are useless and should go;
                             the second is the instruction. The values stay computed above, so one commit
                             brings the row back if he changes his mind again. -->
                        
                        ${(() => {
                            /* "Added by admin" is a fact about the record, so it sits with the facts and
                               above the buttons: below the action row it was the last thing on the card.
                               The row stays in the markup because it is also where the For you matcher
                               hangs its fit chip; when it holds nothing it takes no space (:empty in the
                               stylesheet), so an empty element is never left painting on the card. */
                            const manual = window.HYT_MANUAL ? window.HYT_MANUAL.badge(item) : '';
                            return `<div class="hyt-card-tags hyt-card-tags--foot">${manual}</div>`;
                        })()}
                        <!-- WHETHER A CARD CARRIES A WIDE BUTTON IS A QUESTION ABOUT THIS BAR, NOT ABOUT THE
                             CARD. The back face draws its own wide control, and it is in the DOM with a real
                             width even while the face is turned away, so a rule that asks the card will find
                             one on every card and draw a front bar with nothing in it. Ask the front's own
                             action bar, as the wide button above is built inside it. -->
                        <div class="hyt-card-actions opp-footer-actions">
                            ${/* 28 December, main relay of his note: the follow control leaves the head. The mark now sits
                                 under the provider's tile, and the title takes the whole width beside that column, so a
                                 control in the corner would be back to squeezing the title. It rides the action bar
                                 instead, where a compact icon costs the title nothing. */''}
                            <!-- His report of 22 December, on the live catalogue: the button at the foot of the
                                 card did not take him to the record, while the title above it did. It did not,
                                 because the foot was an anchor to the provider's own site in a new tab while
                                 the title opened the record's page here - two controls on one card promising
                                 two different things, and the label named the site it left for. His rule of
                                 12 December settles which press comes first: the details come first and the
                                 site is a clear second step, so the foot opens the record here and the
                                 record's own page carries the provider's button. One press, one navigation. -->
                            ${(() => {
                                /* 26 December, his correction, and it reverses the 22 December note above: the
                                   wide blue button is the control that leaves the site, and the square beside
                                   it is the one that stays. The button says what the card is - "Visit course",
                                   "Visit internship", "Visit job" - and carries no arrow: he had asked for one,
                                   then took it out himself. All three card kinds follow the same rule, which
                                   is what he has wanted since the 20th.
                                   The address is never built here: it is the record's own provider field, and a
                                   record with no provider page gets no wide button at all rather than one that
                                   goes nowhere - the title and the info circle still open our record, so the
                                   card is not left without a way in. */
                                const kindWord = isCourse ? 'course' : (isJob ? 'job' : 'internship');
                                const label = providerLabel(kindWord);
                                const name = providerLinkName(kindWord, item.platform || item.company || item.organisation);
                                const cls = 'btn btn-primary btn-sm hyt-card-primary hyt-card-primary--provider';
                                const providerUrl = String(item.enrollmentUrl || item.applyUrl || item.apply_url
                                    || item.source_url || item.url || '').trim();
                                const hasAddress = /^https?:\/\//i.test(providerUrl);
                                /* The same gate the second control uses, and the reason the loudest control
                                   cannot be the one that ignores it: a posting the collector marked stale has
                                   answered 404 or 410 on its own page, so a button that opens it in a new tab
                                   sends the reader to a dead end and does it louder than the details route
                                   would. A record with an address that is still live goes to the source; a
                                   record with an address that this pass retired goes to our record instead,
                                   under the same words. */
                                const addressIsLive = isJob ? usableJob(item) : hasAddress;
                                if (hasAddress && addressIsLive) {
                                    return `<a href="${escapeHtml(providerUrl)}" target="_blank" rel="noopener noreferrer" class="${cls}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}">${escapeHtml(label)}</a>`;
                                }
                                if (hasAddress) {
                                    return `<a href="${escapeHtml(detailsUrl)}" class="${cls}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}">${escapeHtml(label)}</a>`;
                                }
                                /* A course can still find its address in its own shard, so its button waits
                                   for that read; a job or an internship has no shard and simply draws none. */
                                if (!isCourse) return '';
                                return `<a hidden data-provider-of="${escapeHtml(item.id)}" data-provider-kind="${kindWord}" data-provider-platform="${escapeHtml(item.platform || '')}" class="${cls}" title="${escapeHtml(name)}" aria-label="${escapeHtml(name)}">${escapeHtml(label)}</a>`;
                            })()}
                            <!-- 26 December, his answer to the removal below: the square goes back to the info
                                 circle, it sits between the blue button and the bookmark, and it opens our own
                                 record - the same destination as the title. That is the duplication the 23
                                 December note objected to, and he has asked for it twice since: a card is
                                 allowed to give a pointer a second way to the thing it is for, and the note
                                 below is history, not a rule. Do not remove this control again on the
                                 strength of that note. It keeps the shared box so it weighs the same as the
                                 bookmark beside it. -->
                            <a class="hyt-card-icon-btn hyt-card-info hyt-card-info--icon" title="Open the details page" href="${detailsUrl}" aria-label="Open the details page for ${escapeHtml(String(item.title || 'this course'))}">${infoIconSvg}</a>
                            <!-- The bookmark takes the edge on its own, and it is a thumb target below 700px:
                                 sys-press is the product's own rule for that (36px of height at a pointer, 44 on
                                 a phone). The job card's Save has carried the class since it was built and this
                                 one had not, so the same control was a different height on the same phone.
                                 26 December, his call: all three obey the rule rather than none. -->
                            <!-- The bookmark takes the edge on its own. -->
                            ${/* 23 December: the details icon went. It opened the same page the title opens, one
                                 icon apart from the button that leaves the site, so the card offered one
                                 destination twice. The title is the card's route to its record, on every card
                                 type; the flip control under the face still turns the card over. */ ''}
                            <button type="button" class="hyt-card-icon-btn hyt-fav-toggle hyt-fav-toggle--icon sys-press ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}" data-fav-type="${normalizedKind}" aria-pressed="${isFav ? 'true' : 'false'}" title="${isFav ? 'Saved to Favorites' : 'Save to Favorites'}" aria-label="${isFav ? 'Saved in Favorites' : 'Save to Favorites'}" onclick="window.HYT_CARDS.handleFavToggle('${normalizedKind}', '${escapeHtml(item.id)}', this)">${favIconSvg}</button>
                        </div>
                        <!-- Pressing the card turns it, which he says plainly, so the Flip pill is gone. This
                             control is for a keyboard reader, who has no press: it is off screen, it is the
                             first stop on the face, and it does the same thing. -->
                        <div class="hyt-card-org-row hyt-card-org-row--actions hyt-flip-only">
                            <button type="button" class="hyt-flip-trigger hyt-flip-trigger--sr" title="Turn the card over for the rest of its facts" aria-label="Turn the card over for the rest of its facts" onclick="window.HYT_CARDS.toggleFlip(this)">
                                <span class="hyt-flip-label">Turn the card over</span>
                            </button>
                        </div>
                    </div>
                </div>
                <div class="hyt-3d-face hyt-3d-back">
                    <div class="hyt-gold-celebration-panel" aria-hidden="true">
                        <div class="hyt-gold-emblem">
                            <svg width="54" height="54" viewBox="0 0 24 24" fill="currentColor" stroke="var(--warn-100)" stroke-width="1.4"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/></svg>
                        </div>
                        <div class="hyt-gold-title">Saved to Favorites</div>
                        <div class="hyt-gold-sub">${escapeHtml(title)}</div>
                    </div>
                    <div class="hyt-back-details-panel">
                        <!-- 28 December, his 4:13 note, the second problem he named: on the back the
                             logo sat alone above the title. The back now opens the way the face does -
                             the logo at the left, the title beside it on the same line, and the
                             provider's own mark, complete, at the right of that line. The person who
                             teaches, where there is one, sits under the title. -->
                        <div class="hyt-back-head">
                            ${/* 28 December, 22:13, his voice note: the back's head is built like the face's -
                                  the two marks alone on the first row, the provider's tile at the left and the
                                  platform's wordmark at the right, and the title UNDER that row at the card's
                                  full width. It was sharing the row with both marks and breaking into four
                                  lines with an ellipsis. */''}
                            <div class="hyt-back-marks">
                            ${(() => {
                                /* The same file the front draws, not merely the same provider: the sample
                                   caught a card whose front drew SkillUp's wordmark while the back drew its
                                   SK monogram, because this picked the symbol first. His rule is that the two
                                   sides of one card agree. */
                                const backMark = cardMarkSrc || (() => {
                                    const backPair = logoPairFor(provider, item.platform);
                                    return backPair ? (backPair.symbol || backPair.wordmark) : '';
                                })();
                                if (backMark) {
                                    return `<span class="hyt-issuer-box"><img class="hyt-issuer-mark" src="${escapeHtml(backMark)}" alt="${escapeHtml(provider)}" loading="lazy" decoding="async"></span>`;
                                }
                                /* A provider with no mark file draws its initials on both sides: the
                                   monogram is the mark when there is no photo. */
                                if (cardMonogram) {
                                    return `<span class="hyt-issuer-box hyt-issuer-box--mono" style="--mark-hue: ${cardMonogramHue}" aria-hidden="true">${escapeHtml(cardMonogram)}</span>`;
                                }
                                return '';
                            })()}
                            ${platformWordmarkSrc
                                ? `<img class="hyt-back-platform-wordmark" src="${escapeHtml(platformWordmarkSrc)}" alt="${escapeHtml(String(platformLabel || '').trim())}" loading="lazy" decoding="async">`
                                : platformBadgeHtml('hyt-credit-badge--back', !!(platformLabel && String(platformLabel).trim().toLowerCase() === String(provider || item.orgName || '').trim().toLowerCase()))}
                            </div>
                            <h2 class="hyt-card-title"><a href="${detailsUrl}"${cardLang}${hasDetail ? ' class="hyt-details-btn"' : ''}>${escapeHtml(title)}</a></h2>
                        </div>
                        <div class="hyt-back-teacher">${(() => {
                            /* His point on the person: where a course has someone teaching it, the name
                               goes under the title on both sides; where the provider teaches it, no name. */
                            const backPerson = String(creditLead || '').trim();
                            const backOrg = String(provider || item.orgName || '').trim();
                            if (!backPerson || !backOrg) return '';
                            const person = backPerson.toLowerCase();
                            const org = backOrg.toLowerCase();
                            if (person === org || person.indexOf(org) >= 0) return '';
                            return `<span class="hyt-where-role">teacher</span> <span class="hyt-where-person"${cardLang}>${escapeHtml(backPerson)}</span>`;
                        })()}</div>
                        <div class="hyt-back-blocks">
                            ${(() => {
                                /* His spec of 21 December, and the third time he has given it: the back is a
                                   small detail sheet under the logo and the title, not a second front. One
                                   row per line, a small icon and its value beside it, in his order - time,
                                   language, place, who it is for. A row the record has no value for is
                                   absent, never dashed. Track and skills are on the face, so they are not
                                   here, and nothing here is a link or a bare field label. */
                                const icon = (path) => `<svg class="hyt-back-spec-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
                                const ICON_TIME = icon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>');
                                const ICON_LANG = icon('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>');
                                const ICON_PLACE = icon('<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>');
                                const ICON_FOR = icon('<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/>');
                                const ICON_COST = icon('<path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.6" cy="7.6" r="1.5"/>');
                                /* A value is written the way a person says it. A language that arrives as a
                                   code is named, a place keeps its first name when the record lists several
                                   offices, and a time that arrives as a number of seconds is not printed. */
                                const LANG_NAMES = { en: 'English', ar: 'Arabic', fr: 'French', de: 'German', es: 'Spanish', pt: 'Portuguese', it: 'Italian', ru: 'Russian', zh: 'Chinese', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', tr: 'Turkish', nl: 'Dutch', pl: 'Polish', sv: 'Swedish', fa: 'Persian', ur: 'Urdu', id: 'Indonesian', vi: 'Vietnamese', th: 'Thai', he: 'Hebrew', el: 'Greek', uk: 'Ukrainian' };
                                const sayLanguage = (value) => {
                                    const raw = String(value || '').trim();
                                    if (!raw) return '';
                                    const key = raw.toLowerCase().split(/[-_]/)[0];
                                    return LANG_NAMES[key] ? LANG_NAMES[key] : raw;
                                };
                                const sayPlace = (value) => {
                                    const parts = String(value || '').split(';').map((v) => v.trim()).filter(Boolean);
                                    if (!parts.length) return '';
                                    return parts.length === 1 ? parts[0] : parts[0] + ' and ' + (parts.length - 1) + ' more';
                                };
                                const timeValue = isCourse
                                    ? String(item.duration || '').trim()
                                    : [termText, applyBy ? `Apply by ${applyBy}` : ''].map((v) => String(v || '').trim()).filter(Boolean).join(' · ');
                                /* 28 December, his order for the back: the language comes first with the
                                   region beside it on the same row - language on the left, region next to it -
                                   and under that the other details: the time, whether the course is free or
                                   paid, and who it is for. Then About. A row the record has no value for is
                                   absent, never dashed, and free or paid is written only where the record
                                   says which it is. */
                                const langValue = sayLanguage(langLabel || item.language);
                                const regionValue = sayPlace(oppWhere || regionLabel);
                                /* 28 December, his row by name: free or paid. The words come from the one
                                   helper that knows what a row's flag means - a row marked free on a
                                   platform that is not free prints "Free to audit", because the teaching
                                   is free and the certificate is not - and a row that says nothing
                                   prints nothing. */
                                const freeValue = (window.HYT_LABELS && typeof window.HYT_LABELS.cost === 'function')
                                    ? (window.HYT_LABELS.cost(item) || '')
                                    : (item.isFree === true ? 'Free' : (item.isFree === false ? 'Paid' : ''));
                                /* 28 December, 22:00: the time is back on the back, as its own row in the
                                   record's own words. It left the face when the head was rebuilt, so the
                                   card was printing a duration nowhere at all - one fact, and no place
                                   for it. The row is absent when the record states no time. */
                                /* 28 December, 22:13, his voice note: the time and the rest take the shape he
                                   pointed at - the language/region box - so each fact is a labelled box with
                                   the question as its label and the record's own answer under it. Nothing here
                                   is invented: a box exists only where the record states the fact. */
                                /* 29 December, 12:45, his voice note: the back's facts are ONE table, not
                                   two. The language/region box he liked and the box of questions under it
                                   were two frames of two different widths, so the division read as two
                                   blocks that had nothing to do with each other. One frame now holds both,
                                   with the same width, the same row height and the same division - a
                                   labelled cell carrying its own mark beside its word, a hairline, the
                                   next cell - so the language is the table's first row rather than a box
                                   above it. A cell exists only where the record states the fact, never as
                                   a dash, and a row left with one cell gives that cell the full width
                                   instead of half a row of nothing. */
                                const backCell = (mark, label, value, wide) =>
                                    `<div class="hyt-back-tcell hyt-back-spec-row${wide ? ' hyt-back-tcell--wide' : ''}"><span class="hyt-back-tlabel">${mark}<span>${escapeHtml(label)}</span></span><span class="hyt-back-tvalue">${escapeHtml(value)}</span></div>`;
                                const backRow = (cells) => {
                                    const filled = cells.filter(Boolean);
                                    return filled.length ? `<div class="hyt-back-trow">${filled.join('')}</div>` : '';
                                };
                                const timeCellValue = String(timeValue || '').trim();
                                const forCellValue = String(forLine || '').trim();
                                const langCells = [];
                                if (langValue) langCells.push(backCell(ICON_LANG, 'Language', langValue, !regionValue));
                                if (regionValue) langCells.push(backCell(ICON_PLACE, 'Region', regionValue, !langValue));
                                const timeCell = timeCellValue ? backCell(ICON_TIME, 'How long is it?', timeCellValue, !freeValue) : '';
                                const costCell = freeValue ? backCell(ICON_COST, 'What does it cost?', freeValue, !timeCellValue) : '';
                                const forCell = forCellValue ? backCell(ICON_FOR, 'Who is it for?', forCellValue, true) : '';
                                /* 28 December, his order read back to us, kept: language and region first,
                                   then the time, then free or paid, then who it is for, and About last,
                                   above the way back. */
                                return (langCells.length || timeCell || costCell || forCell)
                                    ? `<div class="hyt-back-table">${backRow(langCells)}${backRow([timeCell, costCell])}${backRow([forCell])}</div>`
                                    : '';
                            })()}
                            ${desc ? `<div class="hyt-back-block hyt-back-block--desc" data-back-about data-about-fixed>
                                <p class="hyt-back-about" data-about-full="${escapeHtml(backDesc)}">${escapeHtml(backDesc)}</p>
                            </div>` : ''}
                            ${(() => {
                                /* 28 December, his correction: the sentence about where the skills came
                                   from belongs on the back, not the face. It follows the About panel as its
                                   own line, because the About block is refilled from the description shard
                                   after the card is built and anything inside it is thrown away with it.
                                   Drawn only for a course that really lists skills. */
                                /* 28 December: the sentence about where the skills came from is off the card
                                   entirely - a note about our data, not about the course. */
                                return '';
                            })()}

                        </div>
                        <!-- His rule of 21 December, the job card's own answer to the same question:
                             no scrolling inside a card. A back whose details run past the card shows
                             the first part and offers Show all; pressing it lets that one card grow to
                             hold the rest, and pressing it again puts it back. The control is drawn
                             only when the blocks really overflow, because a button over text that
                             already fits is noise. -->
                        ${/* 28 December: the About paragraph's own Details control replaced the back-wide
                             "Show all" button, which grew the whole card to show everything. */''}
                        <div class="hyt-back-actions">
                            <!-- The back answers the same press as the front: the record, not the provider.
                                 One card cannot have a foot that leaves the site on one side and stays in it
                                 on the other, and the back is where a reader has just read the details and
                                 is ready to act, so the provider's own button is one press further on. -->
                            ${(() => {
                                /* The back face's wide control says what the card is, like the front's, and goes
                                   where the front's goes. It used to say "View details" and open our own record -
                                   the one label his instruction removes from every card, and a second way to a
                                   page the title already opens. A record with no address to visit draws no wide
                                   control here either, exactly as on the front. */
                                const backUrl = String(item.enrollmentUrl || item.applyUrl || item.apply_url
                                    || item.source_url || item.url || '').trim();
                                const backLive = /^https?:\/\//i.test(backUrl) && (isJob ? usableJob(item) : true);
                                const backKindWord = isCourse ? 'course' : (isJob ? 'job' : 'internship');
                                const backLabel = providerLabel(backKindWord);
                                if (!backLive) {
                                    /* A course's address lives in its shard, which lands after the card is
                                       built: the face's control waits for that read, and the back's waits
                                       with it. Without this the back carried no way to the course at all. */
                                    if (!isCourse) return '';
                                    return `<a hidden data-provider-of="${escapeHtml(item.id)}" data-provider-kind="${backKindWord}" data-provider-platform="${escapeHtml(item.platform || '')}" class="btn btn-primary btn-sm hyt-card-primary" style="flex:1;text-align:center;" title="${escapeHtml(backLabel)}" aria-label="${escapeHtml(backLabel)}">${escapeHtml(backLabel)}</a>`;
                                }
                                return `<a href="${escapeHtml(backUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm hyt-card-primary" style="flex:1;text-align:center;" title="${escapeHtml(backLabel)}" aria-label="${escapeHtml(backLabel)}">${escapeHtml(backLabel)}</a>`;
                            })()}
                            ${/* His order of 20 December: the back's buttons end where the front's do. The save
                                 control is the last thing on the right on both sides, with the details control
                                 before it - the back had them the other way round, which is why the flipped
                                 card looked as if its layout had never been finished. */
                              /* 28 December, his voice note, and he called it a big mistake: the way back off
                                 the back was drawn with the info circle, so the one control on that face that
                                 does not open anything looked like the one control that does. It carries the
                                 turn icon the header's Back control carries, and the same words. */
                              /* 28 December, his call on the render: one circle in the corner said
                                   "reload", not "turn this card over", and it was the control he had never
                                   been told about. A card you can turn has to show you that you can turn
                                   it, so the return is a labelled control in the action row, saying the
                                   same words the face's own turn control carries. */''}
                            <!-- 28 December, his note: "Turn the card over" goes. The back ends with the
                                 same action row as the face - the provider button, the info control and the
                                 save - and the info control is what turns the card back. -->
                            <button type="button" class="hyt-card-icon-btn hyt-card-info hyt-card-info--icon" title="Turn the card back to the front" aria-label="Turn the card back to the front" onclick="window.HYT_CARDS.toggleFlip(this)">${infoIconSvg}</button>
                            <button type="button" class="hyt-card-icon-btn hyt-fav-toggle hyt-fav-toggle--icon sys-press ${isFav ? 'active' : ''}" data-fav-id="${escapeHtml(item.id)}" data-fav-type="${normalizedKind}" aria-pressed="${isFav ? 'true' : 'false'}" title="${isFav ? 'Saved to Favorites' : 'Save to Favorites'}" aria-label="${isFav ? 'Saved in Favorites' : 'Save to Favorites'}" onclick="window.HYT_CARDS.handleFavToggle('${normalizedKind}', '${escapeHtml(item.id)}', this)">${favIconSvg}</button>
                            <!-- 23 December: one save control per card, on the face. The back carried a second
                                 button for the same save, so a person counting controls read two saves where
                                 there is one. The face keeps the bookmark; the back keeps the route back. -->
                        </div>
                    </div>
                </div>
            </div>
        </article>`;
    }

    /* Which records are turned over, keyed by the record's own id.
       The class on the node used to be the only record of the turn, and a list that re-renders
       recycles nodes: a card inserted for record B could arrive carrying the class that belonged to
       record A, or a queued frame from the previous render could set it after the swap. Neither can
       happen once the truth lives in a Set of ids and every paint derives the class from it. */
    const TURNED = new Set();

    function turnedIds() { return TURNED; }

    function paintTurned(card) {
        if (!card || !card.dataset) return;
        const want = TURNED.has(String(card.dataset.id || ''));
        if (card.classList.contains('is-flipped') !== want) card.classList.toggle('is-flipped', want);
        const inner = card.querySelector('.hyt-3d-inner');
        if (inner) inner.style.transform = want ? 'rotateY(180deg)' : '';
        syncCardFaces(card);
    }

    function paintAllTurned(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('.hyt-3d-card').forEach(paintTurned);
    }

    function setCardAngle(card, angle) {
        if (!card) return;
        // the pointer-follow tilt writes an inline transform on the card, and a click puts the
        // pointer on the card, so a tilted card turned over 4.1x2.5px larger than its front at 390.
        // The tilt's transform is cleared here and the tilt itself stands down while flipped.
        // Clearing is not enough on its own: the tilt schedules its write one frame ahead, so a
        // frame already in flight lands after this and leaves the card tilted while flipped.
        // Cancel it here as well.
        if (card.__tiltRaf) {
            cancelAnimationFrame(card.__tiltRaf);
            card.__tiltRaf = null;
        }
        card.style.transform = '';
        card.dataset.flipAngle = String(angle);
        const inner = card.querySelector('.hyt-3d-inner');
        if (inner) inner.style.transform = `rotateY(${angle}deg)`;
        const showingBack = Math.abs(Math.round(angle / 180)) % 2 === 1;
        const key = String(card.dataset.id || '');
        if (key) {
            if (showingBack) TURNED.add(key); else TURNED.delete(key);
        }
        card.classList.toggle('is-flipped', showingBack);
        syncCardFaces(card);
    }

    /* A back can never be empty, whatever the payload that fed the card.
       The card index the database path serves was written without descriptions, on the reasoning
       that a card would read its excerpt from the description shards - and nothing ever did, so on
       that path a card arrived with no prose at all and its back printed a title and nothing else.
       Rather than trust every payload to carry the text, a card that is about to be turned and has
       no prose fetches its own shard, which is the file the details page already reads, and fills
       the block. The record's own text, one request, only when the card has none. */
    /* The shard a course's full description lives in: the same FNV-1a hash description-shards.js
       uses, repeated here because that file is only loaded by the pages that read descriptions and
       a card can be drawn on any page. Two copies of a hash are a liability, so this one is checked
       against the other in tests/description-shard-hash.test.js. */
    function shardForDescription(id) {
        if (window.HYT_DESCRIPTIONS && typeof window.HYT_DESCRIPTIONS.shardOf === 'function') {
            return window.HYT_DESCRIPTIONS.shardOf(String(id));
        }
        let hash = 0x811c9dc5;
        const text = String(id || '');
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i) & 0xffff;
            hash = Math.imul(hash, 0x01000193) >>> 0;
        }
        return ('0' + (hash % 256).toString(16)).slice(-2);
    }

    function hydrateBackProse(card) {
        if (!card || !card.querySelector) return;
        const blocks = card.querySelector('.hyt-back-blocks');
        if (!blocks) return;
        const existing = blocks.querySelector('.hyt-back-block--desc');
        if (existing && (existing.textContent || '').replace(/\s+/g, ' ').trim().length > 24) return;
        const id = card.dataset.id;
        if (!id || card.dataset.proseAsked === '1') return;
        card.dataset.proseAsked = '1';
        const shard = shardForDescription(id);
        const base = window.location.pathname.indexOf('/pages/') !== -1 ? '../' : '';
        fetch(base + 'data/descriptions/' + shard + '.json')
            .then((response) => (response.ok ? response.json() : null))
            .then((doc) => {
                const text = doc && typeof doc[id] === 'string' ? doc[id].trim() : '';
                if (!text) return;
                const isCourse = card.dataset.kind === 'course';
                const block = document.createElement('div');
                block.className = 'hyt-back-block hyt-back-block--desc';
                block.style.height = '76px';
                block.style.overflow = 'hidden';
                block.style.flex = '0 0 auto';
                /* 28 December, his note: the word About is not printed on the card at all. The
                   paragraph is capped at six lines and the rest waits behind the Details control. */
                block.setAttribute('data-about-fixed', '');
                const body = document.createElement('span');
                body.className = 'hyt-back-outcome';
                body.textContent = text;
                block.appendChild(body);
                const more = document.createElement('button');
                more.type = 'button';
                more.className = 'hyt-back-details-more';
                more.hidden = true;
                more.setAttribute('aria-expanded', 'false');
                more.textContent = 'Details';
                more.addEventListener('click', function () { toggleBackAbout(more); });
                /* 28 December, his last word: the Details pill duplicated the (i) in the action row, so it
                   is not drawn; the panel is the last block on the back and the (i) opens the record. */
                more.hidden = true;
                const empty = blocks.querySelector('.hyt-back-block--empty');
                if (empty) empty.remove();
                /* 28 December, his order: About is the last thing above the way back, never the first
                   thing under the title. The prose shard lands after the card is built, so the block
                   is appended - before this it was put in front of the details and About came first. */
                blocks.appendChild(block);
                /* 28 December, main's call: the control is a control, not a link on the last line of the
                   paragraph, so it sits under the box rather than inside it. */
                blocks.appendChild(more);
                fitBackPanel(card);
                /* 29 December, main's note: the box's scroll edge must fall between two lines, never
                   through one. A box that ends mid-glyph reads as a rendering fault rather than as
                   more to read. The height is rounded down to a whole number of the paragraph's line
                   boxes, so the cut always lands in the gutter; a box whose text already fits is left
                   alone, and nothing is added to say there is more - the scroll is the same scroll. */
                /* Measured after the panel has given the box its room: at this point in the turn the
                   box has not been laid out against the card yet, so its height here is its content
                   height and snapping to that would let flex shrink it back through a line. */
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => requestAnimationFrame(() => snapAboutToLines(card)));
                } else {
                    snapAboutToLines(card);
                }
            })
            .catch(() => { /* the card keeps whatever it already shows */ });
    }

    /* A card is born front-side-up and only a press turns it. That rule needs enforcing at the one
       moment the browser can hand back a turned card: the back-forward cache. A card flipped, then a
       press into the details page, then Back, restores the same DOM - is-flipped and all - so the
       list comes back with a card already showing its back, which reads as a card that opened
       flipped. Every card is put back on its front when a page is restored, and on a normal load
       too, so the front is the only state a list can mount in. */
    function resetCardAngles(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        TURNED.clear();
        scope.querySelectorAll('.hyt-3d-card').forEach((card) => {
            if (!card.classList.contains('is-flipped') && !card.dataset.flipAngle) return;
            setCardAngle(card, 0);
        });
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pageshow', (event) => { resetCardAngles(document); });
        window.addEventListener('DOMContentLoaded', () => { resetCardAngles(document); });
        /* A list that re-renders under the reader - a filter, a sort, a page - can hand a card the
           turn state of the node it replaced: the Playwright suite caught one card
           (coursera-4UY38bp4EeyjBhKbu4asXQ) flipped after a page change on desktop. The reset runs
           on the next frame and again once the render has settled, so no re-render can leave a card
           showing its back. */
        document.addEventListener('click', (event) => {
            const target = event.target;
            const control = target && target.closest
                ? target.closest('.hyt-page-btn, .hyt-filter-chip, .hyt-chip, .hyt-sort-select, [data-hyt-page]')
                : null;
            if (!control) return;
            requestAnimationFrame(() => resetCardAngles(document));
            setTimeout(() => resetCardAngles(document), 350);
        }, true);
        /* The click reset covers a render that starts with the press, but a list can also be
           re-rendered from somewhere else, and a card can be inserted carrying the turn state of
           the node it replaced. Watching the document for added cards catches that: a card is put
           back on its front the moment it lands, whichever path put it there. */
        if (typeof MutationObserver === 'function' && document.body) {
            const resetScheduled = { pending: false };
            const observer = new MutationObserver((records) => {
                let sawCard = false;
                for (const record of records) {
                    for (const node of record.addedNodes || []) {
                        if (!node || node.nodeType !== 1) continue;
                        if (node.classList && node.classList.contains('hyt-3d-card')) { sawCard = true; break; }
                        if (node.querySelector && node.querySelector('.hyt-3d-card')) { sawCard = true; break; }
                    }
                    if (sawCard) break;
                }
                if (!sawCard || resetScheduled.pending) return;
                resetScheduled.pending = true;
                /* painted from the Set of record ids, not cleared: a card that is legitimately turned
                   stays turned, and a recycled node that arrives carrying someone else's class loses
                   it because its own id is not in the Set */
                requestAnimationFrame(() => { resetScheduled.pending = false; paintAllTurned(document); });
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
    }

    /* Both faces are in the markup, so a card carries two Enroll buttons, two View Details,
       two Save and two flip triggers. Only the face you can see may be reachable by keyboard
       or a screen reader; the other is inert until the card turns. */
    function syncCardFaces(card) {
        if (!card || !card.querySelector) return;
        const flipped = card.classList.contains('is-flipped');
        /* A job card draws its faces under their own names - .hyt-job-face--front and
           .hyt-job-face--back, written by js/jobs.js and js/for-you.js - so the catalogue card's
           two classes found nothing on one and neither face was ever made inert. A keyboard or a
           screen reader then reached both faces' controls at once: two links to the same posting,
           one of them on a face turned away and invisible. Measured on 26 December at 1440, before
           this: frontInert false, backInert false, two reachable off-site controls on one card. */
        const front = card.querySelector('.hyt-3d-front') || card.querySelector('.hyt-job-face--front');
        const back = card.querySelector('.hyt-3d-back') || card.querySelector('.hyt-job-face--back');
        if (front) front.inert = flipped;
        if (back) back.inert = !flipped;
    }
    // A card is born with both faces in the document, so until this runs the hidden face is in
    // the accessibility tree too and its title is read a second time, on every card, on every
    // page. The flip already keeps the two in step; this is the same rule applied at birth.
    /* One definition, and it syncs the scope it is handed. This function used to be written twice:
       this scoped copy, and a second one further down with no parameter that synced the whole
       document and, being later in the same scope, shadowed this one. Nothing in the repo passes a
       root today, so the two behaved the same for every caller and the shadowing was invisible;
       the moment a caller did pass one, it would have synced the entire page - the same fault
       syncLogoShapes below never had, because only one copy of it exists. */
    function syncAllCardFaces(root = document) {
        const scope = root && root.querySelectorAll ? root : document;
        /* A job card is a .hyt-job-card, not a .hyt-3d-card, so selecting only the catalogue's class
           left every job card's two faces reachable at once - the same fault as the face classes
           above, one level out. */
        scope.querySelectorAll('.hyt-3d-card, .hyt-job-card').forEach(syncCardFaces);
    }
    // Cached images never fire their inline onload, so the wide/skinny decision is made
    // again here for anything that is already decoded when the card hits the page.
    /* A box drawn before the record landed is corrected on the next pass, on the same timer the
       shapes use: a light mark gets the attribute the chip inverts on, and a mark with no ink is
       turned back into the initials its image had covered. */
    function syncMarkInk(root) {
        const scope = root && root.querySelectorAll ? root : document;
        if (!window.HYT_MARK_INK || !window.HYT_MARK_INK.ready) return;
        scope.querySelectorAll('.hyt-logo-box').forEach((box) => {
            const img = box.querySelector('img');
            const ink = markInkOf((img && img.getAttribute('src')) || box.dataset.logoFile || '');
            if (ink === 'light' || ink === 'dark') {
                if (box.dataset.ink !== ink) box.dataset.ink = ink;
                return;
            }
            if (ink === 'blank' && img) {
                const name = String(box.getAttribute('data-logo-name') || box.getAttribute('title') || 'HYT');
                img.remove();
                box.classList.add('hyt-logo-monogram');
                box.removeAttribute('data-shape');
                box.removeAttribute('data-ink');
                if (!String(box.textContent || '').trim()) box.textContent = getMonogramText(name);
            }
        });
    }

    function syncLogoShapes(root) {
        const scope = root && root.querySelectorAll ? root : document;
        syncMarkInk(scope);
        if (!window.HYT_LOGO_KIND || !window.HYT_LOGO_KIND.ready) return;
        scope.querySelectorAll('.hyt-logo-box img').forEach((img) => {
            const box = img.parentElement;
            if (!box) return;
            const file = img.getAttribute('src') || box.dataset.logoFile || '';
            const kind = window.hytLogoKind(file);
            if (!kind) return;
            if (kind === 'ambiguous') { img.remove(); return; }
            const shape = kind === 'wordmark' ? 'wide' : 'square';
            if (box.dataset.shape !== shape) box.dataset.shape = shape;
        });
        applyOrgNameRule(scope);
    }


    /* A card back shows what it can hold. The blocks are already in the order that helps a student
       decide - who it is for, what it gives you, where it leads, then the record's own prose - so
       when the panel is taller than the card the last one steps aside instead of the text shrinking
       or a sentence being cut through. Measured on a home row card at 390 (297 wide) before this:
       the panel wanted 71px more than the card had, and the touch test could not scroll it. */
    /* Round the About box's height down to a whole number of line boxes. Only a box whose text runs
       past it is touched: a box that already fits keeps its content-sized height exactly. */
    function snapAboutToLines(card) {
        const block = card && card.querySelector ? card.querySelector('.hyt-back-block--desc') : null;
        if (!block) return;
        if (block.scrollHeight - block.clientHeight <= 1) return;
        const para = block.querySelector('.hyt-back-outcome') || block.querySelector('.hyt-back-about');
        if (!para) return;
        /* The line box is measured from the paragraph's own first line, not read off a computed
           style: a line-height of "normal" has no number in it, and guessing one put the cut back
           through the glyphs. A range over the text returns one rectangle per line, and the card may
           be drawn under a transform, so its scale is divided out to get layout pixels. */
        const range = document.createRange();
        range.selectNodeContents(para);
        const rects = range.getClientRects();
        if (!rects.length) return;
        const scale = card.offsetWidth ? (card.getBoundingClientRect().width / card.offsetWidth) : 1;
        const lineHeight = rects[0].height / (scale || 1);
        if (!lineHeight || !isFinite(lineHeight)) return;
        const blockStyle = getComputedStyle(block);
        const padTop = parseFloat(blockStyle.paddingTop) || 0;
        const padBottom = parseFloat(blockStyle.paddingBottom) || 0;
        const border = (parseFloat(blockStyle.borderTopWidth) || 0)
            + (parseFloat(blockStyle.borderBottomWidth) || 0);
        /* Measured off the rectangles, not off padding numbers: where the first line box starts, and
           where the box's own bottom edge is, are the two positions that decide how many whole lines
           are visible. The remainder is subtracted from the box's height, so the cut always falls in
           the gutter between two lines whatever the padding or the line height turn out to be. */
        const boxRect = block.getBoundingClientRect();
        const borderBottom = parseFloat(getComputedStyle(block).borderBottomWidth) || 0;
        const firstLineTop = rects[0].top;
        const room = (boxRect.bottom - borderBottom - (parseFloat(getComputedStyle(block).paddingBottom) || 0)) - firstLineTop;
        const lines = Math.floor((room + 0.5) / lineHeight);
        if (lines < 1) return;
        const wanted = (lines * lineHeight) + (parseFloat(getComputedStyle(block).paddingBottom) || 0) + borderBottom;
        const current = block.clientHeight;
        if (wanted >= current - 0.5) return;
        block.style.maxHeight = `${(current - (current - wanted))}px`;
    }

    function fitBackPanel(card) {
        const panel = card && card.querySelector ? card.querySelector('.hyt-back-details-panel') : null;
        if (!panel) return;
        const blocks = Array.from(panel.querySelectorAll('.hyt-back-block'));
        if (!blocks.length) return;
        blocks.forEach(b => { b.hidden = false; });
        /* A back can never be emptied to make it fit. The description and the facts are the two
           blocks that say what the record is, and dropping them is what left a card with a title
           and nothing under it - the Cisco "Introduction to Cybersecurity" card he sent back. Only
           the extra blocks after them step aside, and the panel scrolls for the rest. */
        /* The description keeps its clamp and never goes; the extra blocks after it step aside, in
           the order they were printed, until the blocks box fits. Measured on the blocks box, not the
           panel: the blocks are the only part that can give way, and the action row is pinned under
           them. */
        /* Nothing steps aside any more. The fitter used to hide the last blocks until the back's
           box fitted, which on this card hid "Who it is for" and left a gap where it had been: a
           flip that withholds a block the front never showed is how a card reads as broken, and he
           said plainly that the card must not be made smaller. The back is allowed the height its
           content needs and the card grows with it; the sizer below keeps the two faces the same
           height so the flip does not jump. */
        void blocks;
    }
    /* The back has the same defect the front had: the description is clamped to a fixed number of
       lines while the column below it keeps the slack as an auto margin, so a card shows an ellipsis
       and then a band of empty space above its action button. Let the description take that room,
       whole lines only, and never below the count the stylesheet set. Nothing is invented, and a
       clamp the stylesheet does not set is left alone. */
    function fillBackSlack(card) {
        const back = card && card.querySelector ? card.querySelector('.hyt-3d-back') : null;
        const panel = back && back.querySelector('.hyt-back-details-panel');
        if (!panel) return;
        const actions = back.querySelector('.hyt-back-actions');
        const slack = actions ? parseFloat(getComputedStyle(actions).marginTop) : NaN;
        if (!isFinite(slack) || slack < 18) return;
        const targets = Array.from(panel.querySelectorAll('li, p, div, span')).filter(el => {
            if (el.classList.contains('hyt-card-title')) return false;
            const cs = getComputedStyle(el);
            const clamp = parseInt(cs.webkitLineClamp || '0', 10);
            if (!clamp) return false;
            return (el.textContent || '').trim().length > 40;
        });
        if (!targets.length) return;
        const target = targets[targets.length - 1];
        const cs = getComputedStyle(target);
        const lineHeight = parseFloat(cs.lineHeight) || 16;
        if (!target.dataset.baseClamp) target.dataset.baseClamp = String(parseInt(cs.webkitLineClamp, 10));
        const base = parseInt(target.dataset.baseClamp, 10);
        if (target.style.webkitLineClamp !== String(base)) target.style.webkitLineClamp = String(base);
        let extra = Math.floor(slack / lineHeight);
        while (extra > 0) {
            target.style.webkitLineClamp = String(base + extra);
            if (panel.scrollHeight <= panel.clientHeight + 1) return;
            extra -= 1;
        }
        target.style.webkitLineClamp = String(base);
    }
    /* 28 December, from his look at the render: a clamped line ends wherever the glyphs run out,
       so the face said "Containers, DevOp..." and the description ended ",..." - a word cut in half
       and a comma in front of an ellipsis. A clamp cannot end on a word, so the text is trimmed
       here instead: whole words only, trailing punctuation dropped, and the ellipsis added once the
       shortened line really fits the box. The full text stays in the attribute it came from, so the
       pass is safe to run again and the back still carries the whole title. */
    /* A canvas measure costs no layout: the font is set once per element and the words are measured
       against it, which is what lets the trim above decide without writing to the page. */
    let __trimCtx = null;
    function measureCtx(font) {
        try {
            if (!__trimCtx) {
                const c = document.createElement('canvas');
                __trimCtx = c.getContext('2d');
            }
            if (__trimCtx && font) __trimCtx.font = font;
            return __trimCtx;
        } catch (e) { return null; }
    }
    /* THE PASS MUST NOT ANSWER ITSELF. trimToWords puts the full text back so it can measure it and
       then writes the trimmed text, and each of those assignments REPLACES A TEXT NODE - it is a
       childList record on the card's own element, not a characterData one. Both passes that trim
       watch the document for childList, so they saw the pass's own writes, re-ran the pass, and the
       page never went quiet: measured on courses.html with no input, six seconds after load, the
       pass ran 296 times in one second and wrote 296 times, and it held 2,965ms of a 3,000ms window
       on the tree this was found on. The elements this pass writes are recorded here so those
       observers can drop exactly those records. */
    const trimWrites = new Set();
    /** @type {ReturnType<typeof setTimeout> | null} */
    let trimWritesClear = null;
    function rememberTrimWrite(el) {
        trimWrites.add(el);
        /* Cleared on the next macrotask, which is after the mutation records for these writes have
           been delivered: they arrive on a microtask, so the observers still see them in the set and
           drop them, and nothing else in the same tick is lost from it. */
        if (trimWritesClear) return;
        trimWritesClear = setTimeout(() => { trimWritesClear = null; trimWrites.clear(); }, 0);
    }
    /* What this deliberately does NOT drop: a record that adds or removes an element node, and every
       record on an element this pass did not write. A card that really arrived, left or changed
       shape still fires both passes, which is the half of this rule that must not swallow anything. */
    function notOurTrim(record) {
        return !(record.type === 'childList'
            && trimWrites.has(record.target)
            && Array.prototype.every.call(record.addedNodes, (n) => n.nodeType === 3)
            && Array.prototype.every.call(record.removedNodes, (n) => n.nodeType === 3));
    }
    function trimToWords(el, full) {
        /* A write that changes nothing is not a write. It is not what stopped the loop - the
           measurement said so - but it is one less mutation for everything else to answer. */
        const set = (t) => { if (el.textContent !== t) { el.textContent = t; rememberTrimWrite(el); } };
        set(full);
        /* ONE LAYOUT PER CARD, NOT ONE PER STEP. The search used to write the text and read
           scrollHeight at every step of a binary search - six forced layouts per card, on a pass that
           runs after every mutation on the page, which is what made a theme press cost seconds. The
           room and the full text's height are read once; how many words fit is then arithmetic on a
           canvas measure, which forces no layout at all; the text is written once. */
        const room = el.clientHeight + 1;
        const fullHeight = el.scrollHeight;
        if (fullHeight <= room) return;
        const words = String(full).split(/\s+/).filter(Boolean);
        let best = 0;
        const cs = getComputedStyle(el);
        const lineH = parseFloat(cs.lineHeight) || 16;
        const width = Math.max(1, el.clientWidth - 2);
        const maxLines = Math.max(1, Math.floor(room / lineH));
        const font = cs.font || `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const ctx = measureCtx(font);
        if (ctx && words.length) {
            /* 3% of the width is held back: a greedy fill that uses every pixel lands one word past
               the edge about as often as not, and a line that overflows is the cut this whole
               function exists to prevent. */
            const usable = width * 0.97;
            let lines = 1;
            let used = 0;
            let keep = 0;
            for (let i = 0; i < words.length; i += 1) {
                const w = ctx.measureText((i ? ' ' : '') + words[i]).width;
                if (used + w > usable) {
                    lines += 1;
                    if (lines > maxLines) break;
                    used = ctx.measureText(words[i]).width;
                } else {
                    used += w;
                }
                keep = i + 1;
            }
            best = keep;
        }
        if (best >= words.length) best = words.length - 1;
        const cut = words.slice(0, Math.max(0, best)).join(' ').replace(/[\s,;:.\u2013\u2014-]+$/, '');
        set(cut ? cut + '\u2026' : '');
    }
    function fitFrontWords() {
        document.querySelectorAll('.hyt-3d-card').forEach((card) => {
            /* 28 December, his third look, in his own words: if there is space, let the word finish.
               The title is not trimmed and not held to a set number of lines any more - it wraps to as
               many lines as it needs and each line fills before it breaks. The full text is restored
               here because an earlier pass may have shortened it. */
            const titleEl = card.querySelector('.hyt-3d-front .hyt-card-title > a[data-title-full]');
            if (titleEl && titleEl.textContent !== titleEl.getAttribute('data-title-full')) {
                titleEl.textContent = titleEl.getAttribute('data-title-full');
            }
            const descEl = card.querySelector('.hyt-3d-front .hyt-card-desc');
            if (descEl) {
                const full = descEl.getAttribute('data-desc-full') || descEl.textContent || '';
                if (full.trim()) trimToWords(descEl, full);
            }
        });
    }
    /* 28 December: the About block grows to take the space that used to sit dead above the divider,
       so the prose inside it has to grow with it. The clamp is set from the height the block actually
       got, in whole lines, so the panel fills without a line being sliced at its edge. */
    function fitBackAbout(card) {
        const back = card && card.querySelector ? card.querySelector('.hyt-3d-back') : null;
        if (!back) return;
        /* The skills provenance line is the About panel's next sibling, and it is unhidden before
           anything is measured: a hidden line takes no space, the panel then grows into the room the
           line would have used, and the line can never fit again. Unhidden first, measured after. */
        const siblingNote = back.querySelector('.hyt-back-blocks > .hyt-back-skill-source');
        if (siblingNote && siblingNote.hidden) siblingNote.hidden = false;
        back.querySelectorAll('.hyt-back-block--desc').forEach((block) => {
            /* 28 December: the About panel is capped at six lines by his instruction and the rest
               waits behind Details, so this pass leaves its clamp alone. */
            if (block.hasAttribute('data-about-fixed')) return;
            const prose = block.querySelector('.hyt-back-about, .hyt-back-outcome');
            if (!prose) return;
            if (!prose.dataset.baseClamp) {
                prose.dataset.baseClamp = String(parseInt(getComputedStyle(prose).webkitLineClamp, 10) || 4);
            }
            const base = parseInt(prose.dataset.baseClamp, 10) || 4;
            prose.style.webkitLineClamp = String(base);
            const cs = getComputedStyle(prose);
            const lh = parseFloat(cs.lineHeight) || 20;
            const bcs = getComputedStyle(block);
            const padTop = parseFloat(bcs.paddingTop) || 0;
            const padBottom = parseFloat(bcs.paddingBottom) || 0;
            const room = block.clientHeight - padTop - padBottom;
            let lines = Math.max(base, Math.floor(room / lh));
            /* The line box a browser actually lays down is not the computed line-height to the
               fraction, so the count is settled against the edge that does the clipping: the prose may
               not end past the block's own bottom padding. One line too many there leaves the next line
               sliced flat, which is what the block's overflow was doing. */
            /* 28 December, found on the 375 LearnQuest back: the old test compared the clamped
               element's own box to the block's, and a line-clamp always ends its box on a line
               boundary, so a block that was a line short of the clamp still passed and the last line
               was sliced flat. The block's own scroll is the edge that does the clipping, so that is
               what is measured now, together with the height the clamp really took. */
            while (lines > base) {
                prose.style.webkitLineClamp = String(lines);
                const fits = (prose.getBoundingClientRect().height <= room + 0.5)
                    && (block.scrollHeight <= block.clientHeight + 1);
                if (fits) break;
                lines -= 1;
            }
            prose.style.webkitLineClamp = String(lines);
            /* A sentence that still ends past the blocks box is cut flat by that box, so it goes whole
               rather than sliced - his rule on every line of this card. */
            if (siblingNote) {
                const blocksBox = back.querySelector('.hyt-back-blocks');
                const panel = back.querySelector('.hyt-back-details-panel');
                const actions = back.querySelector('.hyt-back-actions');
                const limit = (blocksBox || block).getBoundingClientRect().bottom;
                /* A note that ends exactly on the box's bottom edge has not been cut: the allowance
                   goes the other way, or a line that fits to the pixel is dropped as if it did not.
                   The action row is the second edge that matters: on the narrow card the sentence sat
                   inside the blocks box and pushed the way back off the bottom of the card instead. */
                const panelBottom = panel ? panel.getBoundingClientRect().bottom : limit;
                const actionsFit = !actions || actions.getBoundingClientRect().bottom <= panelBottom + 0.5;
                /* The back face itself is the last clip: where its own content runs past its height the
                   action row is what gets cut, and the sentence is what is dropped to make room. */
                const faceOverflows = back.scrollHeight > back.clientHeight + 1;
                if (siblingNote.getBoundingClientRect().bottom > limit + 0.5 || !actionsFit || faceOverflows) siblingNote.hidden = true;
            }
        });
    }
    function fillAllBackSlack() {
        /* Two passes, and the growth is inside them: showing the skills sentence is what pushes the
           way back off the card, so the card has to grow in the same frame the sentence appears -
           otherwise the screenshot, and he, see the control sliced until a later pass catches up. */
        for (let pass = 0; pass < 2; pass += 1) {
            document.querySelectorAll('.hyt-3d-card').forEach((card) => {
                fillBackSlack(card);
                fitBackAbout(card);
                markBackDetails(card);
            });
            fitFrontWords();
            growCardsToBlocks();
        }
    }
    if (typeof window !== 'undefined') window.hytFillBackSlack = fillAllBackSlack;
    /* Cards arrive after the first frame, so the pass has to run again whenever the grid changes. */
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
        let backSlackFrame = null;
        new MutationObserver((records) => {
            if (!records.some(notOurTrim)) return;
            if (backSlackFrame) return;
            backSlackFrame = requestAnimationFrame(() => { backSlackFrame = null; fillAllBackSlack(); });
        }).observe(document.documentElement, { childList: true, subtree: true });
    }

    /* 28 December, his note on the About paragraph: six lines and no more, the rest behind a control
       named Details. The control is drawn only where there really is a rest to show - a button over
       prose that already fits is noise, the same rule the old Show-all control followed. */
    function markBackDetails(card) {
        const block = card && card.querySelector ? card.querySelector('.hyt-back-block--desc[data-about-fixed]') : null;
        if (!block) return;
        const btn = card.querySelector('.hyt-back-details-more');
        const prose = block.querySelector('.hyt-back-about, .hyt-back-outcome');
        if (!btn || !prose) return;
        if (block.classList.contains('is-expanded')) { btn.hidden = false; return; }
        const clamped = prose.getBoundingClientRect().height;
        block.classList.add('is-measuring');
        const full = prose.getBoundingClientRect().height;
        block.classList.remove('is-measuring');
        btn.hidden = full <= clamped + 2;
    }
    function toggleBackAbout(el) {
        const card = el && el.closest ? el.closest('.hyt-3d-card') : null;
        const block = card ? card.querySelector('.hyt-back-block--desc[data-about-fixed]') : null;
        if (!block) return;
        const open = block.classList.toggle('is-expanded');
        el.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (!card) return;
        const blocks = card.querySelector('.hyt-back-blocks');
        if (open) {
            if (!card.dataset.baseH) card.dataset.baseH = String(Math.round(card.getBoundingClientRect().height));
            /* The rows are centred while the back is short; with the whole paragraph showing they
               start at the top and the card grows by what the prose adds, so nothing is drawn over
               anything else. */
            card.classList.add('is-about-expanded');
            const room = blocks ? blocks.clientHeight : 0;
            const prose = block.querySelector('.hyt-back-about, .hyt-back-outcome');
            const need = (prose ? prose.scrollHeight : block.scrollHeight) + 44;
            const extra = Math.max(0, need - room);
            card.style.minHeight = (Math.round(card.getBoundingClientRect().height) + extra + 16) + 'px';
            fillAllBackSlack();
        } else {
            card.classList.remove('is-about-expanded');
            if (card.dataset.baseH) card.style.minHeight = card.dataset.baseH + 'px';
            fillAllBackSlack();
        }
        markBackDetails(card);
    }
    function fitAllBackPanels() {
        document.querySelectorAll('.hyt-3d-card').forEach(fitBackPanel);
    }

    /* Every card in a row takes the tallest back in that row, so a row stays level, the back has
       room for what it carries, and turning a card over does not change its box. Rows are found by
       the cards' own tops rather than by trusting a grid's row model, because the same markup is
       used as a grid on one page and a peeking rail on another. */
    /* He wants the skills on the front when the front has room, and on the back when it does not.
       Room is not a guess about how long a description is: each card is measured after it is sized,
       with the row in place, and the row stays only if the front's content still fits the height the
       card already has. So the front never squeezes the cover or pushes the facts down, and a card
       that does not fit keeps its facts and leaves the skills to the flip. */
    /* The back's blocks are their own box with overflow hidden, so a card that comes out short of
       them cuts its last block rather than growing. Whatever the sizer computed, this pass reads the
       real deficit off the box and adds it, twice, so the content and the height converge. */
    function growCardsToBlocks() {
        for (let pass = 0; pass < 2; pass += 1) {
            document.querySelectorAll('.hyt-3d-card').forEach(card => {
                const blocks = card.querySelector('.hyt-back-blocks');
                if (!blocks) return;
                let deficit = blocks.scrollHeight - blocks.clientHeight;
                /* The way back off the card is pinned under the blocks box, so it is the row that gets
                   cut when the back needs more than the row's height - the LearnQuest back at 1440 had
                   its return control sliced in half while the blocks box itself still fitted. Read the
                   deficit off that row too, against the face that clips it, and grow by whichever is
                   larger. */
                const back = card.querySelector('.hyt-3d-back');
                const actions = back && back.querySelector('.hyt-back-actions');
                if (actions) {
                    const over = actions.getBoundingClientRect().bottom - back.getBoundingClientRect().bottom + 12;
                    if (over > deficit) deficit = over;
                }
                if (deficit <= 1) return;
                const h = card.getBoundingClientRect().height + deficit;
                card.style.minHeight = `${Math.ceil(h)}px`;
            });
        }
    }

    /* The credit line under the title is the person and the institution. When it will not fit, the
       institution gives way first - it is on the plate's track word and again in the back's credit
       line - so the reader keeps the name rather than a sentence cut at the card edge. */
    /* The back's prose block holds one height whatever the row says. It is set here rather than in the
       stylesheet because the block's text arrives from a shard after the card is painted, and a height
       the text can move is exactly the fault he reported: the card changed shape with the length of
       the description. One height, the same on every card, with the text clamped inside it. */
    const BACK_PROSE_HEIGHT = 76;
    function fixBackProseHeight() {
        document.querySelectorAll('.hyt-back-block--desc').forEach(block => {
            const h = `${BACK_PROSE_HEIGHT}px`;
            if (block.style.height !== h) block.style.height = h;
            if (block.style.overflow !== 'hidden') block.style.overflow = 'hidden';
            if (block.style.flex !== '0 0 auto') block.style.flex = '0 0 auto';
        });
    }

    /* The mark is drawn once on a card. The markup decides it for a record with no picture and for
       one whose picture is the provider's logo; a record whose cover is the designed plate keeps its
       picture slot, so the plate word is visible and the title row's wordmark would be the second
       copy of the same mark. That case is settled after render, off the element that carries the
       designed plate. */
    function reconcileCoverMark() {
        document.querySelectorAll('.hyt-unified-card').forEach(card => {
            /* The old title-row mark is gone: the signature line above the title is the mark's home on a
               photograph card, and this pass must not hide it. */
            const issuer = card.querySelector('.hyt-3d-front .hyt-card-headline .hyt-card-issuer');
            if (!issuer) return;
            const label = card.querySelector('.hyt-clean-cover-track');
            const thumb = card.querySelector('.hyt-card-thumb');
            const src = thumb ? String(thumb.getAttribute('src') || '') : '';
            /* A photograph is served from the provider's own address; a plate is the art we hold or
               draw, which is a local file or an inline SVG. So the plate - and the mark and the track
               word painted on it - is what a reader sees unless a photograph from elsewhere covers it. */
            /* A photograph is served from an address; a plate is the art we hold or draw. A posting's
               picture is served by this server at /api/v1/media/<id>, which is neither a remote
               address nor a drawn plate - it is a photograph this site stores, so it counts. Without
               this a posting with a real picture kept the initials plate over it. */
            const photoCover = !!thumb && (/^https?:/i.test(src) || /^\/api\/v1\/media\//.test(src));
            const plateShowsWord = !!label && !photoCover;
            /* A photograph keeps the mark and gives up the plate's track word: the word belongs to the
               plate, and painted over a picture it is a label on someone else's image. */
            if (label) label.style.display = photoCover ? 'none' : '';
            const want = plateShowsWord ? 'none' : '';
            if (issuer.style.display !== want) issuer.style.display = want;
        });
    }

    /* The cover band is decided by the picture that actually rendered, not by whether the row has a
       URL: a cover that fails to load is the same card as one that never had a cover. And a row stands
       one band height, taken from the tallest band in that row, so a row of cards cannot go ragged. */
    const BAND_SHORT = 96;
    const BAND_FULL = 190;
    function fitCoverBands() {
        const cards = Array.from(document.querySelectorAll('.hyt-unified-card'));
        if (!cards.length) return;
        const rows = new Map();
        cards.forEach(card => {
            const media = card.querySelector('.hyt-3d-front .hyt-card-media');
            if (!media) return;
            /* A stored plate is an image file too, so "it loaded" is the wrong test: the card's own
               cover markup already says whether a photograph sits there or a designed plate does. */
            card.dataset.band = card.dataset.coverPhoto === '1' ? 'full' : 'short';
            const key = Math.round(card.getBoundingClientRect().top / 8);
            if (!rows.has(key)) rows.set(key, []);
            rows.get(key).push(card);
        });
        rows.forEach(list => {
            const full = list.some(c => c.dataset.band === 'full');
            const h = `${full ? BAND_FULL : BAND_SHORT}px`;
            list.forEach(card => {
                const media = card.querySelector('.hyt-3d-front .hyt-card-media');
                if (!media || inListView(card)) return;
                media.style.boxSizing = 'border-box';
                if (media.style.height !== h) media.style.height = h;
                if (media.style.flex !== '0 0 auto') media.style.flex = '0 0 auto';
            });
        });
    }

    /* A plate is a cover, not a gap: the provider's own mark sits large and centred on the track colour.
       Where a provider has no logo file at all, its name is set there instead - never initials, never an
       empty box. The corner slot is for photograph cards, where the mark has nowhere else to go. */
    function fitPlateMarks() {
        document.querySelectorAll('.hyt-unified-card').forEach(card => {
            const media = card.querySelector('.hyt-3d-front .hyt-card-media');
            if (!media) return;
            const thumb = media.querySelector('.hyt-card-thumb');
            /* The mark lives in one of two places depending on the band: a photograph card draws it
               in the signature line, every other card draws it in the band's badge. Both are looked
               up by class alone, because the band's own wrapper differs between the two. */
            const badge = card.querySelector('.hyt-clean-cover-badge');
            const sigLine = card.querySelector('.hyt-card-issuer-line');
            const sigBox = sigLine ? sigLine.querySelector('.hyt-logo-box') : null;

            /* A stored cover with no picture in it is a plate, not a photograph: measured from the
               pixels, because a banner that renders as one flat colour is an empty band to a reader
               whatever the file is called. */
            let flat = false;
            if (thumb && thumb.complete && thumb.naturalWidth > 0) {
                try {
                    const c = document.createElement('canvas');
                    c.width = 24; c.height = 14;
                    const ctx = c.getContext('2d');
                    ctx.drawImage(thumb, 0, 0, 24, 14);
                    const d = ctx.getImageData(0, 0, 24, 14).data;
                    let lo = 255, hi = 0;
                    for (let i = 0; i < d.length; i += 4) {
                        const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
                        if (l < lo) lo = l;
                        if (l > hi) hi = l;
                    }
                    flat = (hi - lo) < 40;
                } catch (e) { flat = false; }
            }
            /* No picture at all: a band with nothing in it is not a permitted render, so the card
               takes the plate it would have had without a cover. A lazy image that has not loaded
               yet is not this case - only one that finished and produced nothing. */
            const thumbSrc = thumb ? String(thumb.getAttribute('src') || '') : '';
            /* A cover that failed and fell back to the provider's own logo file paints that mark large
               across the band while the chip above it paints the same mark again: one card, two marks,
               and the large one is inverted to white on a white chip. The fallback is the plate, so the
               band keeps its colour and the chip keeps the only mark. */
            const logoFallback = !!thumb && thumb.getAttribute('data-designed') === '1' && /\/logos\//.test(thumbSrc);
            const noPicture = (!!thumb && thumb.complete && thumb.naturalWidth === 0) || logoFallback;
            const isPhoto = card.dataset.coverPhoto === '1' && !flat && !noPicture;
            if (noPicture && thumb) thumb.style.display = 'none';
            if (noPicture) card.dataset.coverPhoto = '';
            /* A band left with no picture in it is a plate, and a plate with nothing on it is the
               empty band he objected to. It carries the provider's initials on the track's hue, the
               way the posting plate does for a posting with no picture. */
            if (noPicture || flat) {
                /* the photograph's own ground goes with the photograph: the plate's hue is the
                   card's now, or the initials would be pale grey on a pale grey band */
                media.classList.remove('has-cover-base');
                media.classList.add('hyt-card-clean-cover');
                if (!media.querySelector('.hyt-clean-cover-glyph')
                    && coverPassDraws(card, String(card.getAttribute('data-provider') || ''))) {
                    const ghost = document.createElement('span');
                    ghost.className = 'hyt-clean-cover-glyph';
                    ghost.setAttribute('aria-hidden', 'true');
                    ghost.textContent = getMonogramText(String(card.getAttribute('data-provider') || ''));
                    media.insertBefore(ghost, media.firstChild);
                }
            }
            if (flat) {
                /* The card was rendered as a photograph and the picture carries no picture: it
                   becomes a plate, which the stylesheet decides from this attribute. */
                if (thumb) thumb.style.display = 'none';
                card.dataset.coverPhoto = '';
                card.dataset.coverFlat = '1';
            }
            if (isPhoto) {
                /* A photograph keeps the same chip in the same corner as a plate: one treatment for
                   the band's mark on every card, so two cards never draw it at two sizes. A chip
                   that would only repeat the provider's name is not drawn at all: the body names
                   the provider under the title, and the same words on the cover are the fault he
                   caught on the posting card and again on this row. */
                if (badge) badge.style.display = badge.querySelector('.hyt-logo-box') ? '' : 'none';
                if (sigBox) sigBox.remove();
                const box = badge ? badge.querySelector('.hyt-logo-box') : null;
                const img = box ? box.querySelector('img') : null;
                if (img && img.complete && img.naturalWidth === 0) img.remove();
                return;
            }
            /* Plate: the mark sits in the band on one chip, and the provider's name is above the
               title where every card keeps it. A provider with no file keeps its initials there,
               drawn on the plate itself - so a chip holding nothing but the name is not drawn. */
            if (badge) badge.style.display = badge.querySelector('.hyt-logo-box') ? '' : 'none';
            const box = badge ? badge.querySelector('.hyt-logo-box') : null;
            if (!box) return;
            const img = box.querySelector('img');
            if (img && img.complete && img.naturalWidth === 0) img.remove();
        });
    }

    function fitCreditLines() {
        document.querySelectorAll('[data-credit-line]').forEach(line => {
            const house = line.querySelector('.hyt-where-house');
            if (!house) return;
            house.hidden = false;
            if (line.scrollWidth > line.clientWidth + 1) house.hidden = true;
        });
    }

    /* The skills are on the front, on the right of the rating line: his call, and they take their
       space out of the description rather than out of the card. A chip is never cut, so a row that
       would need a third line gives up its last chip and says how many it left out. */
    function fitFrontSkills() {
        document.querySelectorAll('.hyt-unified-card').forEach(card => {
            const row = card.querySelector('.hyt-front-skills');
            if (!row) return;
            row.hidden = false;
            row.querySelectorAll('.hyt-skill-more').forEach(el => el.remove());
            const pills = Array.from(row.querySelectorAll('.hyt-skill-pill'));
            if (pills.length) {
                pills.forEach(pill => { pill.hidden = false; });
                const lineH = pills[0].getBoundingClientRect().height || 22;
                const limit = lineH * 2 + 8;
                let dropped = 0;
                while (pills.length - dropped > 1 && row.getBoundingClientRect().height > limit) {
                    pills[pills.length - 1 - dropped].hidden = true;
                    dropped += 1;
                }
                if (dropped) {
                    const more = document.createElement('span');
                    more.className = 'hyt-skill-pill hyt-skill-more';
                    more.textContent = `+${dropped}`;
                    row.appendChild(more);
                }
            }
            /* A title that still runs past two lines at the card's size steps down a notch at a time
               until it fits, rather than ending in a fragment. It stops at 11.5px and takes the
               ellipsis there, so no title is ever cut to three letters. */
            const titleLink = card.querySelector('.hyt-card-headline .hyt-card-title a');
            if (titleLink) {
                let size = 14.4;
                titleLink.style.fontSize = '';
                while (size > 11.5 && (titleLink.scrollHeight > titleLink.clientHeight + 1)) {
                    size -= 0.4;
                    titleLink.style.fontSize = `${size.toFixed(1)}px`;
                }
            }
            const desc = card.querySelector('.hyt-card-desc');
            const front = card.querySelector('.hyt-3d-front');
            if (!desc || !front) return;
            /* The description is a fixed three-line box, the way the back's about block is a fixed
               height: one line of prose and three occupy the same space, so the card's height stops
               following the length of the text and the skills line has somewhere to sit. The line the
               skills take is paid for out of the cover, not out of the description - he wants more
               detail visible on the front, not less. The clamp keeps the ellipsis. */
            const descLine = parseFloat(getComputedStyle(desc).lineHeight) || 19;
            /* A card that carries a topics row pays for it out of the description, so the row cannot
               grow the card: three lines without it, two with it. */
            const hasTopics = !!card.querySelector('.hyt-card-topics');
            const lines = hasTopics ? 2 : 3;
            const boxH = `${Math.round(descLine * lines)}px`;
            if (desc.style.height !== boxH) desc.style.height = boxH;
            if (desc.style.overflow !== 'hidden') desc.style.overflow = 'hidden';
            if (desc.style.webkitLineClamp !== String(lines)) desc.style.webkitLineClamp = String(lines);
            const media = card.querySelector('.hyt-3d-front .hyt-card-media');
            if (media && !inListView(card)) {
                if (!media.dataset.baseH) media.dataset.baseH = String(Math.round(media.getBoundingClientRect().height));
                const coverH = Math.max(120, Number(media.dataset.baseH) - Math.round(descLine));
                const coverPx = `${coverH}px`;
                if (media.style.height !== coverPx) media.style.height = coverPx;
                if (media.style.flex !== '0 0 auto') media.style.flex = '0 0 auto';
            }
            let guard = 0;
            while (guard < 4 && front.scrollHeight > front.clientHeight + 1) {
                desc.style.height = `${Math.round(descLine * lines) - (guard + 1) * 2}px`;
                guard += 1;
            }
        });
    }

    /* Which containers are card grids is not a list of class names: a list is a thing every new page
       has to remember to join, and the page that forgets it gets cards nothing measures. The grid is
       discovered from the cards themselves - the element a card sits in is the grid - so a page that
       renders cards is measured by existing, and a new grid joins by being one. */
    function cardGrids() {
        const grids = new Set();
        document.querySelectorAll('.hyt-3d-card').forEach(c => {
            if (!c.parentElement) return;
            /* A card with no back panel is not a flip card and has nothing to size: the provider
               directory's cards are one line of text and a mark, and the pass was giving each of them
               the 320px floor, which put a hole between rows twice the height of the card. Asking for
               the back panel rather than naming a card type keeps the next such card out of it too. */
            /* A catalogue card has a body: the column that holds the title, the description and the
               actions, and that is what the pass measures. A card without one is not this kind of card
               - the provider directory's cards are a mark and two lines, and the pass was giving each
               of them the 320px floor, which left a hole between rows twice the height of the card. */
            if (!c.querySelector('.hyt-3d-front .hyt-card-body')) return;
            /* In the list view the rows are the whole list, not the stream group the card happens to
               sit in: a list sized group by group gave one column six different heights (277, 281,
               290, 301, 307, 329 at 1440). The element carrying the view is the thing to size. */
            const list = c.closest('.hyt-list-view');
            grids.add(list || c.parentElement);
        });
        return Array.from(grids);
    }

    /* The list view is the horizontal card. The passes below size the cover picture for the stacked
       card, where the picture is a band across the top; in the list view the picture sits beside the
       body and fills the row, so those passes must leave it alone or the row is a 190px picture in a
       320px row with a blank band under it. */
    function inListView(el) {
        return !!(el && el.closest && el.closest('.hyt-list-view'));
    }

    let sizing = false;
    let pending = false;
    function sizeCardsToBacks() {
        /* One pass at a time. The pass writes inline heights, its own writes wake the observer, the
           observer runs the pipeline again, and each run measured a box the previous run had already
           stretched: the same page gave 275 on one run and 450 on the next, from the same code. A pass
           that is already measuring returns immediately instead of queueing a second one. */
        /* A pass in flight does not swallow a request for a fresh one: the layout arrives in stages
           (saved view mode, then the grid, then the fonts), so a request made during a pass is queued
           and runs once when the current pass finishes. A lock would freeze the first, wrong number. */
        if (sizing) { pending = true; return; }
        sizing = true;
        /* A pass that can fail silently is a pass that can be wrong for a week: it threw a
           ReferenceError for an afternoon and every measurement outside it read the grid's leftover
           sizing as if it were the pass's answer. It records what it did, and it records a throw. */
        const log = (typeof window !== 'undefined') ? (window.__hytSizeLog = window.__hytSizeLog || []) : null;
        try {
            sizeCardsToBacksInner(log);
        } catch (err) {
            if (log) log.push('THROW ' + (err && err.message));
            throw err;
        } finally {
            sizing = false;
            /* Scheduled, never called back synchronously: a pass that asks for another pass from its
               own finally block can recurse for as long as the layout keeps disagreeing. */
            if (pending) { pending = false; setTimeout(sizeCardsToBacks, 0); }
        }
    }

    function sizeCardsToBacksInner(log) {
        const grids = cardGrids();
        grids.forEach(grid => {
            /* A career track card's grid is not this pass's grid at all, and that is decided here,
               before a single card in it is read or written. The fixed measure belongs to the course
               and opportunity card; a track card is a different card with a class-based flip of its
               own, and a height written onto it puts its front face over its own back button. Deciding
               it here, once, at the point the cards are bound, is what makes it independent of which
               pass happens to run first. */
            if (grid.closest && grid.closest('.track-card-3d-wrapper')) return;
            if (grid.querySelector && grid.querySelector('.track-card')) return;
            const isListContainer = grid.classList && grid.classList.contains('hyt-list-view');
            const cards = isListContainer
                ? Array.from(grid.querySelectorAll('.hyt-3d-card'))
                : Array.from(grid.children).filter(el => el.classList && el.classList.contains('hyt-3d-card'));
            if (!cards.length) return;
            cards.forEach(c => { c.style.minHeight = ''; });
            const rows = new Map();
            /* In the list view each card is its own row on screen, so grouping by top would give
               every card its own height and the column would read ragged - measured at 1900 it was
               261, 277, 307 and 329 in one column. One list is one row for sizing: every card takes
               the tallest card's height, which is the same rule the grid uses within a row. */
            /* The grid here is the element a card sits in, which on the catalogue pages is the
               stream group rather than the element carrying hyt-list-view, so the view has to be
               read from the nearest ancestor that carries it. */
            /* One height for the whole grid, not one per row. His rule is one fixed height across the
               board, and a 50px step between two rows of the same grid is what he photographs. The
               cost is stated where the height is written: a short card carries the slack of the
               longest card in its grid. */
            rows.set(0, cards.slice());
            rows.forEach(group => {
                group.forEach(c => {
                    const panel = c.querySelector('.hyt-back-details-panel');
                    if (!panel) return;
                    /* The back's natural height is measured once and cached: measuring it again while
                       the card is turned over reads a different box and would resize the card mid-flip. */
                    let natural = Number(c.dataset.backNatural || 0);
                    /* Re-measure while the card is face-up, which is when the boxes read true, and
                       freeze the number once it has been turned: a measurement taken while flipped
                       reads the turned box. The first pass runs before the description shard has
                       landed, which is how a cached 484 outlived the content that needed 519. */
                    const faceUp = !c.dataset.flipAngle || c.dataset.flipAngle === '0';
                    if (!natural || faceUp) {
                        const blocks = Array.from(panel.querySelectorAll('.hyt-back-block'));
                        const was = blocks.map(b => b.hidden);
                        blocks.forEach(b => { b.hidden = false; });
                        /* The blocks are their own scroll box, so the panel's scrollHeight stops at the
                           panel's own edge and says nothing about what the blocks hold: that is how a
                           back whose last block was the WHEN line got sized to a height that clipped it.
                           Measure the blocks' own content, and take whichever of the two is taller. */
                        const blockBox = panel.querySelector('.hyt-back-blocks');
                        const blocksContent = blockBox
                            ? blockBox.scrollHeight + (panel.getBoundingClientRect().height - blockBox.getBoundingClientRect().height)
                            : 0;
                        const h = Math.max(panel.scrollHeight, blocksContent);
                        blocks.forEach((b, i) => { b.hidden = was[i]; });
                        const chrome = c.getBoundingClientRect().height - panel.getBoundingClientRect().height;
                        natural = Math.round(h + chrome);
                        c.dataset.backNatural = String(natural);
                    }
                    c.dataset.backOwn = String(natural);
                });
                /* A row is as tall as its tallest card, and a card is at least as tall as its own
                   back: sizing every card to the row's tallest left the card with the longest
                   description 35px short of its own blocks, and its last block was cut. */
                /* His rule of 21 December: 500 is a ceiling, not a target. A card is as tall as what is
                   on it - the taller of its face and its back - and every card in a row takes the row's
                   tallest, so a row never shows one card's button above another's. Past 500 the About
                   gives, which fitFrontToCard does by taking a line at a time off the description. */
                /* The card's height is the front's. The back is a flip face, absolutely positioned
                   over the front, and a face the reader has not turned does not get to size the face
                   they are looking at: measured, a card with four lines on the front was 451 tall
                   because its back's block list needed 451, and the middle of every row in the list
                   view was reserved for a face nobody had turned. The back scrolls in its own box
                   when it is taller, which is what the flip panel already does. */
                const listMode = isListContainer || !!(grid.closest && grid.closest('.hyt-list-view'));
                if (listMode) {
                    /* Release the row and the picture first: a picture that fills the row is also
                       what the row's own measurement reads back, so both are let go before the text
                       is measured, and the height is written again below. */
                    const holder = grid.classList && grid.classList.contains('hyt-list-view') ? grid : grid.closest('.hyt-list-view');
                    if (holder) holder.classList.add('hyt-measuring');
                    group.forEach(c => {
                        const m = c.querySelector('.hyt-3d-front .hyt-card-media');
                        if (m) { m.style.height = ''; m.style.flex = ''; }
                        c.style.height = 'auto';
                        c.style.minHeight = '0';
                    });
                    if (group[0] && group[0].getBoundingClientRect) group[0].getBoundingClientRect();
                }
                let need = 0;
                group.forEach(c => {
                    const front = c.querySelector('.hyt-3d-front');
                    const faceUp = !c.dataset.flipAngle || c.dataset.flipAngle === '0';
                    if (front && faceUp) {
                        const own = Math.round(front.scrollHeight);
                        if (own) c.dataset.frontOwn = String(own);
                    }
                    if (listMode) {
                        /* The text column's height is added up from its own rows rather than read off
                           the box: the box is stretched to the row it is in, and the row is what we are
                           trying to compute, so reading it back is circular and gave a different answer
                           depending on which pass ran last (275 one run, 450 the next). */
                        const b = c.querySelector('.hyt-3d-front .hyt-card-body');
                        if (b) {
                            const bcs = getComputedStyle(b);
                            const gap = parseFloat(bcs.rowGap || 0) || 0;
                            const kids = Array.from(b.children).filter(k => k.getBoundingClientRect().height > 0);
                            const sum = kids.reduce((a, k) => a + Math.round(k.getBoundingClientRect().height), 0)
                                + gap * Math.max(0, kids.length - 1)
                                + parseFloat(bcs.paddingTop || 0) + parseFloat(bcs.paddingBottom || 0);
                            need = Math.max(need, Math.round(sum));
                        }
                    } else {
                        need = Math.max(need, Number(c.dataset.frontOwn || 0));
                    }
                });
                if (listMode) {
                    const holder2 = grid.classList && grid.classList.contains('hyt-list-view') ? grid : grid.closest('.hyt-list-view');
                    if (holder2) holder2.classList.remove('hyt-measuring');
                }
                if (log) log.push({ grid: (grid.id || grid.className || '').toString().slice(0, 24), cards: group.length, listMode: !!listMode, isListContainer: !!isListContainer, hasListAncestor: !!(grid.closest && grid.closest('.hyt-list-view')), need: need, first: Math.round(group[0].getBoundingClientRect().height) });
                if (need) {
                    /* 28 December, 20:29: every card is one fixed measure, face and back. The pass used
                       to size each row to its tallest card, which left a card with no skills shorter
                       than its neighbour. The measure is now the same number for every card at a given
                       width, and content that comes up short fills the space rather than shrinking it. */
                    /* 22:10: this measure belongs to the course and opportunity card, which is the card
                       this work was asked to change. A career track card keeps the sizing it had - it is
                       a different card with a class-based flip of its own, and forcing this height on
                       it pushed its front face over its own back button. */
                    const isTrackGroup = group.some((c) => c.classList && c.classList.contains('track-card'));
                    need = isTrackGroup
                        ? (listMode ? Math.min(500, Math.max(180, need)) : Math.min(500, Math.max(320, need)))
                        : ((window.innerWidth <= 400) ? 571 : 588);
                    /* Write only what changed: a style write is a mutation, and a mutation is what
                       wakes the observer that runs this pass again. */
                    group.forEach(c => {
                        /* A card whose About paragraph is open has grown past the row on purpose: the
                           pass that levels a row must not pull it back to the others, or the whole
                           paragraph is cut off at the edge it just grew past. */
                        if (c.classList.contains('is-about-expanded')) return;
                        const px = `${need}px`;
                        if (c.style.height !== px) c.style.height = px;
                        if (c.style.minHeight !== px) c.style.minHeight = px;
                    });
                    /* A card that was measured in the grid carries the cover height as an inline
                       style, and an inline style beats the list view's rule; the picture fills the
                       row there, so the number is cleared rather than re-measured. */
                    if (listMode) {
                        group.forEach(c => {
                            const m = c.querySelector('.hyt-3d-front .hyt-card-media');
                            if (m) { m.style.height = ''; m.style.flex = ''; m.style.aspectRatio = ''; }
                        });
                    }
                    /* Measured against the height just written, not the one it had before: a card that
                       ran past its row by a few pixels was measured against the old number, so the
                       pass that takes a line off About never saw the overflow it was there to fix. */
                    group.forEach(c => fitFrontToCard(c));
                    /* AND ONCE MORE WHEN THE HEIGHT HAS SETTLED. The guard decides against the height
                       the card has at that moment; the height was written a few lines above, and a
                       card whose box had not been laid out yet was still measured against the number
                       it had before - so one card in four on the saved page kept a `display:none` the
                       pass had put there while it was short, and nothing asked again. One settle pass
                       per group per height write, on the next frame, bounded: measured at 375 on the
                       saved page, one decision per card before it, two after, and the third card's
                       time row came back. */
                    window.requestAnimationFrame(() => group.forEach(c => fitFrontToCard(c)));
                }
            });
        });
        document.querySelectorAll('.hyt-3d-card').forEach(fitBackPanel);
        raiseRowHeight();
    }

    /* ── The one height, and the one case that may raise it ─────────────────────────────────────
       The stylesheet holds one card height per breakpoint (--hyt-row-h) and every card on every
       board takes it, so a row is level and the next row is level with it. This pass only ever
       raises that number, for the page load, when a card's own content needs more room than the
       number gives: a fixed height shorter than its tallest card clips that card, and a clipped
       line is exactly the fault the fixed height exists to prevent. Raising it is one write for
       the whole page, never one card at a time, or the rows go ragged again. */
    function bodyContentNeed(body) {
        if (!body) return 0;
        const cs = getComputedStyle(body);
        const gap = parseFloat(cs.rowGap || 0) || 0;
        const kids = Array.from(body.children).filter(k => k.getBoundingClientRect().height > 0);
        const sum = kids.reduce((a, k) => a + k.getBoundingClientRect().height, 0)
            + gap * Math.max(0, kids.length - 1)
            + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
        /* The rows' own heights, never the body's scrollHeight: the body is stretched to the card,
           so its scrollHeight is the card's height read back and the number would chase itself. */
        return sum;
    }
    function cardContentNeed(card) {
        const front = card.querySelector('.hyt-3d-front') || card.querySelector('.hyt-job-face--front');
        if (!front) return 0;
        const cs = getComputedStyle(front);
        const media = front.querySelector('.hyt-card-media');
        const body = front.querySelector('.hyt-card-body') || front.querySelector('.hyt-job-card-body');
        /* In the list view the picture is stretched to the row, so reading its height back would be
           reading the number we are trying to compute. There the text column is the card's content,
           which is what the list pass already measures. */
        const mediaH = media && !inListView(card) ? media.getBoundingClientRect().height : 0;
        const gap = parseFloat(cs.rowGap || 0) || 0;
        const need = mediaH + bodyContentNeed(body) + gap
            + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
            + (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
        return Math.ceil(need);
    }
    function raiseRowHeight() {
        if (typeof document === 'undefined' || !document.documentElement) return;
        const root = document.documentElement;
        const base = parseFloat(getComputedStyle(root).getPropertyValue('--hyt-row-h')) || 0;
        if (!base) return;
        let need = 0;
        document.querySelectorAll('.hyt-3d-card, .hyt-job-card').forEach(card => {
            if (card.classList.contains('is-showing-all')) return;
            /* Same rule for the page-wide number: a track card is not measured, so it can never be
               the reason `--hyt-row-h` moves on a page that carries one. */
            if (card.closest && card.closest('.track-card-3d-wrapper')) return;
            /* A CARD THAT IS STILL WAITING FOR ITS ABOUT IS NOT THE PAGE'S NUMBER. This writes one
               height onto `--hyt-row-h` for the whole page from the tallest card it can measure, and
               a card drawn from the save's own row has no about yet, so it measured 379 while the
               finished card of the same course measured 554: the number it wrote was then given to
               every card on the page, which is why the saved page's `--hyt-row-h` was 379px. The
               fill asks for this pass again when the words land, so the number is re-derived from
               the cards the reader actually gets. */
            if (card.querySelector('.hyt-3d-front .hyt-card-desc--waiting')) return;
            need = Math.max(need, cardContentNeed(card));
        });
        /* The number is this page's own tallest card, in both directions. It was only ever raised,
           so a page whose cards need less than the stylesheet's 578 kept 578 and every card carried
           the difference as a band between its last line and its action bar, where nothing claimed
           it - the body is the flexible child, and its auto margin took the leftover. Deriving it
           the other way is the same rule the number already followed: one value for the page, taken
           from the tallest real content on it. The stylesheet's per-breakpoint number stays as the
           value the first paint uses, before the covers have a height. */
        /* ONE CARD HAS ONE SIZE, AND THAT INCLUDES IN TIME. Deriving the number in both directions
           gave the saved page two of them on one load: the first paint takes the stylesheet's number
           (560 at 375, 578 at 1440), and when the records landed the finished cards needed less, so
           the number came down and every card shrank - measured 560 to 538 at 375 and 578 to 567 at
           1440, about three seconds in, while the reader was looking at it. A card that is 560 and
           then 540 is two sizes on one page load, which is the same fault as a row that decides its
           own height, only in time instead of in space. On the saved page the number is therefore set
           once from the sheet and only ever raised; the cost is the band the both-directions change
           removed, about 22px under the last row at 375 and 11px at 1440, and a band is a static
           fact a person can look at while a card that moves is a page that looks broken while it is
           working. Every other board keeps both directions. */
        const savedPage = !!document.querySelector('#student-saved-grid .sf-saved-item');
        const raiseOnly = savedPage && need <= base;
        /* 28 December, 20:33: the measure is one number per breakpoint and this pass may only raise
           it, never lower it to the tallest card on a page that happens to be short. A page of
           skills-less cards used to come out 575 where a page of full cards came out 588. */
        const measureFloor = (window.innerWidth <= 480) ? 576 : 588;
        if (need) need = Math.max(need, measureFloor);
        if (need && Math.abs(need - base) > 0.5 && !raiseOnly) root.style.setProperty('--hyt-row-h', `${need}px`);
    }
    if (typeof window !== 'undefined') window.hytRaiseRowHeight = raiseRowHeight;
    /* A narrower window changes which breakpoint's number applies, and an inline raise from the
       wider one would outrank the stylesheet's smaller number for good. The raise is dropped first
       so the breakpoint's own number is what the next pass starts from. */
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        let rowResizeTimer = null;
        window.addEventListener('resize', () => {
            document.documentElement.style.removeProperty('--hyt-row-h');
            if (rowResizeTimer) clearTimeout(rowResizeTimer);
            rowResizeTimer = setTimeout(() => { raiseRowHeight(); }, 150);
        });
    }
    /* His rule of 22 December, and the reason the slack filler that used to sit here is gone: every
       card carries the same three lines of description. A rule that raised the clamp a line at a time
       into whatever room the row left made one card show four lines and its neighbour three, which is
       the unevenness the rule exists to end. The stylesheet's clamp is now the only thing that raises
       the count, and the card's height is the row's, not the description's. */
    function fillAllDescriptionSlack() {
        document.querySelectorAll('.hyt-card-desc').forEach(fitDescriptionWords);
    }

    /* The other direction. A card's face can come to more than its row's height; nothing took words
       back from a card that had none to give, so a face whose blocks came to more than 540 ran its
       action row past the card's own edge - 43 of the 320 internship cards did, and after the
       location field stopped wrapping the worst was still 29px over. The description is the only
       block on the face that can hand height back, so it gives a line at a time until the face
       fits - two lines where two will do, one where nothing else is left to give. The sentence is
       not lost: the card's own details page prints all of it, and the back carries the facts. */
    function fitFrontToCard(card) {
        const front = card.querySelector('.hyt-3d-front');
        if (!front) return;
        const desc = front.querySelector('.hyt-card-desc');
        if (!desc) return;
        /* A CARD THAT IS STILL WAITING FOR ITS ABOUT IS NOT A FINISHED CARD, AND IT IS NOT MEASURED.
           The prose arrives from the shard record after the card is drawn, so for as long as this
           box is empty the face is shorter than the card the reader will actually get. Two passes
           ran on that half-drawn face in whatever order the frame happened to give them: the row
           pass wrote a height from the empty box, and the guard below then decided about the time
           row on a card that had not finished drawing. Measured on the Saved page at 375 across
           five renders, the same saved card came out three ways - 379px with no about box at all,
           444px with an about box still waiting, and the full face with the time row hidden by the
           guard - because nothing ordered the fill against the measure. The order is a fact now:
           the fill lands, the card is measured, and the guard measures a card that has finished
           drawing. fillCardRecords asks for the measure again the moment the words land. */
        if (front.querySelector('.hyt-card-desc--waiting')) return;
        const over = () => front.scrollHeight - card.clientHeight;
        if (over() <= 1) return;
        const cs = getComputedStyle(desc);
        let lines = parseInt(cs.webkitLineClamp || '6', 10) || 6;
        while (over() > 1 && lines > 1) {
            lines -= 1;
            desc.style.setProperty('-webkit-line-clamp', String(lines), 'important');
            desc.style.setProperty('max-height', `calc(${lines} * 1.45 * 0.8rem)`, 'important');
        }
        /* With About at its floor and the face still over, the time row is the block that gives:
           his list for the face is cover, title, name, About, track, skills, Follow and button, and
           the duration is a back fact now. Hiding it is the difference between a card that fits its
           ceiling and one whose button sits under the card. */
        const sched = front.querySelector('.hyt-card-schedule');
        /* AND THE ROW COMES BACK WHEN THERE IS ROOM. This only ever hid the row, so a pass that ran
           while the card was short left it hidden for good: measured on the saved page at 375, one
           card in four kept a `display:none` on a face that had two pixels to spare, which is a guard
           hiding a row the card had room for. One decision, taken in both directions, every pass -
           the same rule as the two-way clamp: a guard that only ever takes things away is a ratchet
           on the reader, not a guard. It costs one comparison per card per pass, and it converges:
           instrumented at 375, one decision per card per pass, never a second one from the same pass. */
        if (sched) {
            if (over() > 1) sched.style.display = 'none';
            else if (sched.style.display === 'none') sched.style.display = '';
        }
    }

    /* The face carries three lines of About and the back carries the record's description, from its
       first word, whole. The back used to carry only what the face had not printed, and the block
       was fed the face's own clipped string rather than the record's description, so `full` and
       `shown` were the same text, the remainder came out empty and the block hid itself on every
       record whose description is 260 characters or shorter - most of the catalogue, on every
       card, for every reader. The block is fed `backDesc`, the whole description, and it prints
       all of it.

       The live catalogue's first page is 24 hand-added rows and none of them carries a
       description at all (data/manual-postings.json: 457 rows, 0 with one), so page one still
       opens without prose. That is the data, not this code: the records that do carry a
       description get their back from this block.

       What the block does once it is shown is settled and does not need re-investigating: on this
       tree the same block in the same 104px box paints whether it holds the face's clipped
       sentence or the whole description - measured on the catalogue's own page, list view, card
       flipped, block 104px tall with 102px of text in it, in both cases. A block that renders
       blank was reproducible on ef0c700e and on the trees based on it, and it does not reproduce
       here; the work merged between those two points (#2914 and the three-line description
       clamps) is where it went, not the overflow of the text. */
    function syncBackAbout(card) {
        const block = card.querySelector('.hyt-back-block--desc');
        const about = card.querySelector('.hyt-back-about');
        if (!about || !block) return;
        const full = (about.getAttribute('data-about-full') || about.textContent || '').trim();
        /* The back prints the record's description whole, from its first word. It does not try to
           work out where the face stopped and continue from there: the face's DOM holds the whole
           clipped sentence while CSS shows three lines of it, so its textContent is not what the
           reader saw, and a cut taken from it opens the back mid-sentence on words the reader
           never saw arrive. A few lines repeated between the face and the back read as a summary
           followed by the detail; a sentence starting in the middle of nowhere reads as a bug. */
        const rest = full;
        const spec = card.querySelector('.hyt-back-spec');
        const hasSpec = !!(spec && spec.children.length);
        if (!rest) block.style.display = 'none';
        else {
            block.style.display = '';
            if (about.textContent.trim() !== rest) about.textContent = rest;
        }
        /* His order of 21 December: a record whose back would carry no rows and no About remainder
           does not have a back. The card stays its face and the info control opens the details
           page, so nobody is flipped to a room with a title in it. The test is the rendered back,
           not the record's field count, so a card that gains a row later gets its back again. */
        const empty = !hasSpec && !rest;
        card.dataset.backEmpty = empty ? '1' : '';
        card.querySelectorAll('.hyt-flip-trigger').forEach((el) => { el.style.display = empty ? 'none' : ''; });
        if (empty) {
            const titleLink = card.querySelector('.hyt-card-title a');
            const href = titleLink ? titleLink.getAttribute('href') : '';
            card.querySelectorAll('button.hyt-card-info--icon').forEach((btn) => {
                if (!href) { btn.style.display = 'none'; return; }
                /* A button, not an anchor: the title is the card's one route to the details page
                   (the owner's decision of 17 December, and the guard that reads it), so the info
                   control opens the same page by navigation rather than becoming a second link. */
                const go = document.createElement('button');
                go.type = 'button';
                go.className = btn.className;
                go.title = 'Open the details';
                go.setAttribute('aria-label', 'Open the details');
                go.innerHTML = btn.innerHTML;
                go.addEventListener('click', () => {
                    if (!href) return;
                    /* The API base survives a navigation only through HYT_NAV, and every page that
                       loads this file loads it; a bare fallback is the defect the guard catches. */
                    if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(href);
                });
                btn.replaceWith(go);
            });
        }
    }

    function fitAllFronts() {
        document.querySelectorAll('.hyt-3d-card').forEach(fitFrontToCard);
        document.querySelectorAll('.hyt-3d-card').forEach(syncBackAbout);
    }

    /* A clamp ends where the box ends, and the box ends inside a word: the browser then paints its
       ellipsis in the middle of that word, so a card read "...the making and maintenance of th…".
       Half a word reads as a typo, which is the complaint clipText already answers for the cards
       cut to a character budget, so the same rule is applied to the clamp: the sentence is trimmed
       to the last whole word that fits and the ellipsis follows that word. The whole sentence stays
       on the element, because a row with room to spare gives the words back on the next pass. */
    /* THE GUARANTEE UNDER THE FIT: A CLIPPED CARD SAYS IT WAS CLIPPED.
       The fit above answers the common case, and it has paths that leave the clamp to the browser:
       a description with no space in it (a Chinese sentence, a long URL) returns before it measures
       anything, and a card whose box is shorter than its line clamp passes the range test for its
       last word while the box still cuts it. Both shipped on 21 December as a card ending
       "...In this lab, you will" with nothing to say the sentence went on. So every card is
       measured once more after the fit, and one that is still taller than its box has its text cut
       to what fits and an ellipsis put on the end of it. The full sentence stays as the title. */
    function ensureVisibleTruncation(desc) {
        const node = desc && desc.firstChild;
        if (!node || node.nodeType !== 3) return;
        /* A text that already ends with an ellipsis is not done: the box can still be cutting the
           line that ellipsis sits on, which reads as no ellipsis at all. The marker comes off, the
           cut is measured again, and the marker goes back on the last thing that fits. */
        const shown = node.data || '';
        const full = shown.trim().endsWith('\u2026') ? shown.replace(/\s*\u2026\s*$/, '') : shown;
        if (!full.trim()) return;
        const clipped = () => desc.scrollHeight > desc.clientHeight + 2;
        if (!clipped()) { if (shown !== node.data) node.data = shown; return; }
        /* The longest prefix that still fits once its ellipsis is on: measured, not guessed, because
           the line box the browser gives a cut character is not a character count. */
        let lo = 0;
        let hi = full.length;
        let best = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            node.data = full.slice(0, mid).trimEnd() + '\u2026';
            if (clipped()) hi = mid - 1;
            else { best = mid; lo = mid + 1; }
        }
        if (best <= 0) { node.data = full; return; }
        let cut = best;
        const slice = full.slice(0, cut);
        const space = Math.max(slice.lastIndexOf(' '), slice.lastIndexOf('\n'));
        if (space > cut * 0.6) cut = space;
        node.data = full.slice(0, cut).trimEnd() + '\u2026';
        desc.dataset.descShown = node.data;
        if (!desc.getAttribute('title')) desc.setAttribute('title', full);
    }

    function fitDescriptionWords(desc) {
        fitDescriptionWordsOnce(desc);
        ensureVisibleTruncation(desc);
    }

    function fitDescriptionWordsOnce(desc) {
        if (!desc || desc.children.length) return;
        const node = desc.firstChild;
        if (!node || node.nodeType !== 3) return;
        /* If the element no longer holds what this pass last wrote, the card was rendered again and
           the text that is in it now is the sentence to fit. */
        if (desc.dataset.descShown !== undefined && node.data !== desc.dataset.descShown) {
            delete desc.dataset.descFull;
            delete desc.dataset.descFitKey;
        }
        const full = desc.dataset.descFull || node.data;
        /* A sentence with no space in it has no word to stop on, and a cut anywhere in it is a cut
           between characters rather than inside a word: leave it to the clamp. */
        if (!full || !/\s/.test(full)) return;
        const cs = getComputedStyle(desc);
        const lineHeight = parseFloat(cs.lineHeight) || 0;
        const lines = parseInt(cs.webkitLineClamp || '0', 10) || 0;
        if (!lineHeight || !lines) return;
        /* The box this fit was made for: same clamp, width, line height and sentence means the text
           on the element is already the fitted one, so it is left alone. The height is not part of
           the key, because the fit is what makes the paragraph shorter than its clamp. */
        const key = `${lines}x${Math.round(desc.getBoundingClientRect().width)}x${Math.round(lineHeight * 100)}x${full.length}`;
        if (desc.dataset.descFitKey === key) return;
        desc.dataset.descFitKey = key;
        desc.dataset.descFull = full;
        if (node.data !== full) node.data = full;
        const box = desc.getBoundingClientRect();
        const limit = box.top + lines * lineHeight + 1;
        const range = document.createRange();
        /* A range read costs no layout, so the sentence can be searched character by character
           without reflowing the card between one test and the next. */
        const fits = (index) => {
            range.setStart(node, index);
            range.setEnd(node, index + 1);
            const rects = range.getClientRects();
            if (!rects.length) return false;
            return rects[0].bottom <= limit && rects[0].right <= box.right + 1.5;
        };
        const ends = [];
        const words = /\S+/g;
        let m;
        while ((m = words.exec(full))) ends.push(m.index + m[0].length - 1);
        if (ends.length < 2) return;
        if (fits(ends[ends.length - 1])) { desc.dataset.descShown = full; desc.removeAttribute('title'); return; }
        let lo = 0;
        let hi = ends.length - 1;
        let best = -1;
        while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            if (fits(ends[mid])) { best = mid; lo = mid + 1; } else hi = mid - 1;
        }
        if (best < 0) { desc.dataset.descShown = full; desc.removeAttribute('title'); return; }
        /* The ellipsis takes room of its own, so the last word that fitted can still fall past the
           last line once it is there: step back a word until the cut and its ellipsis fit. The
           sentence that was cut stays on the element as its title, so the whole thing is reachable
           on hover and by a screen reader, which reads the title rather than the half sentence. */
        for (let k = best; k >= 0; k -= 1) {
            const shown = full.slice(0, ends[k] + 1).trimEnd() + '\u2026';
            node.data = shown;
            if (fits(shown.length - 1)) { desc.dataset.descShown = shown; desc.setAttribute('title', full); return; }
        }
        node.data = full;
        desc.dataset.descShown = full;
        desc.removeAttribute('title');
    }
    if (typeof window !== 'undefined') window.hytFillDescriptionSlack = fillAllDescriptionSlack;
    if (typeof window !== 'undefined') window.hytFitDescriptionWords = () => document.querySelectorAll('.hyt-card-desc').forEach(fitDescriptionWords);

    if (typeof window !== 'undefined') window.hytSizeCardsToBacks = sizeCardsToBacks;
    /* The list's height is the text's rows added up, which is a function of font metrics: measuring
       before the fonts land gives four different heights on one page (1100: 242, 277, 307, 329). */
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () { sizeCardsToBacks(); });
    }
    /* The view toggle only paints a class on the grid, and the heights on the cards are inline and
       were measured for the other layout. Watching the class itself makes the pass run for the layout
       that actually arrived rather than for the click that asked for it: a click handler can run
       before the browser has laid the new layout out, and did - toggling into the list at 1100 left
       the column at the grid's 450. */
    if (typeof document !== 'undefined' && window.MutationObserver) {
        let viewQueued = false;
        let lastList = null;
        new MutationObserver(function (records) {
            const el = records.map(function (r) { return r.target; }).filter(function (t) {
                return t && t.classList && t.classList.contains('hyt-unified-grid');
            })[0];
            if (!el) return;
            const isList = el.classList.contains('hyt-list-view');
            /* Only a real change of view, not every class write on the grid: the pass writes styles
               and other passes toggle classes, and answering all of them is a loop. */
            if (isList === lastList || viewQueued) return;
            lastList = isList;
            viewQueued = true;
            setTimeout(function () { viewQueued = false; sizeCardsToBacks(); }, 0);
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'], subtree: true });
    }
    /* The view toggle only paints a class on the grid; the heights on the cards are inline and were
       measured for the other layout, so the pass has to run again when the layout changes. */
    if (typeof document !== 'undefined') {
        document.addEventListener('click', function (e) {
            window.__hytClicks = (window.__hytClicks || 0) + 1;
            const btn = e.target && e.target.closest ? e.target.closest('[data-view]') : null;
            if (!btn) return;
            window.__hytViewClicks = (window.__hytViewClicks || 0) + 1;
            /* Two frames: the class the toggle writes changes the layout, and the pass has to measure
               the layout that arrives after it, not the one that was there when the click ran. */
            /* A timer, not requestAnimationFrame: a frame callback only runs when the browser paints,
               and the layout change the toggle makes has to be answered whether or not a frame is
               drawn. Two turns of the event loop let the layout settle first. */
            setTimeout(function () { setTimeout(function () { sizeCardsToBacks(); }, 0); }, 0);
        });
    }
    if (typeof window !== 'undefined') window.hytFitBackPanels = fitAllBackPanels;
    if (typeof window !== 'undefined') window.hytSyncCardFaces = syncAllCardFaces;
    if (typeof document !== 'undefined' && window.MutationObserver) {
        let queued = false;
        /* A theme press repaints the page; it does not change a single card's height. The palette is
           an attribute on the root, which this observer cannot see, so what it sees is the mutations
           the press causes - and it answered them by re-measuring every card and re-trimming every
           description, which cost seconds per press. The press is answered with one deferred pass
           instead of a pass per mutation, so a card whose content really did change is still sized,
           once, after the repaint rather than during it. */
        let lastTheme = document.documentElement.getAttribute('data-theme');
        new MutationObserver((records) => {
            if (!records.some(notOurTrim)) return;
            const themeNow = document.documentElement.getAttribute('data-theme');
            if (themeNow !== lastTheme) {
                lastTheme = themeNow;
                return;
            }
            if (queued || sizing) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; syncAllCardFaces(); syncLogoShapes(); sizeCardsToBacks(); growCardsToBlocks(); fitFrontSkills(); fitCreditLines(); fixBackProseHeight(); reconcileCoverMark(); fitPlateMarks(); fillAllDescriptionSlack(); fitAllFronts(); if (window.HYT_COUNTDOWN) window.HYT_COUNTDOWN.start(); });
        }).observe(document.documentElement, { childList: true, subtree: true });
    }

    if (typeof window !== 'undefined') {
        window.hytSyncLogoShapes = syncLogoShapes;
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => syncLogoShapes());
        else syncLogoShapes();
        window.addEventListener('load', () => { syncLogoShapes(); sizeCardsToBacks(); growCardsToBlocks(); fitFrontSkills(); fitCreditLines(); fixBackProseHeight(); reconcileCoverMark(); fitPlateMarks(); fillAllDescriptionSlack(); fitAllFronts(); });
        /* The marks settle once the logo list has loaded, so this pass has nothing left to do after
           that. It writes only what changed and does nothing at all while the tab is hidden, so a
           page that is sitting still is not re-measuring itself every 1.2 seconds. */
        setInterval(() => { if (!document.hidden) syncLogoShapes(); }, 1200);
        let fitTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(fitTimer);
            fitTimer = setTimeout(() => { sizeCardsToBacks(); growCardsToBlocks(); fitFrontSkills(); fitCreditLines(); fixBackProseHeight(); reconcileCoverMark(); fitPlateMarks(); fillAllDescriptionSlack(); fitAllFronts(); }, 150);
        });
    }

    let _dragBound = false;
    function bind3DInteractions() {
        if (_dragBound || typeof document === 'undefined') return;
        _dragBound = true;
        let activeCard = null;
        let startX = 0;
        let startY = 0;
        let currentDx = 0;
        let isDragging = false;
        let pressTimer = null;
        let pressMoved = false;
        let pressHeld = false;
        let pressRow = null;
        let pressRowScroll = 0;
        let pressPageY = 0;
        let suppressClickUntil = 0;
        // A mouse drag on a card that sits in a sideways-scrolling row moves the row, the way a
        // finger does. Turning the card belongs to the Details control and to press-and-hold.
        let rowEl = null;
        let rowStartScroll = 0;
        let rowDragging = false;
        // the card the row drag started on, and how far it traveled: a drag that ends past a
        // quarter of one card's pitch moves the row on by a card instead of springing back
        let rowDragCard = null;
        let rowDragDx = 0;
        // which part of the card the drag started in: 'top', 'left', 'right' or null (the row's)
        let flipZone = null;

        // Where a drag starts decides what it does. The card's top band and its left and right
        // edges turn the card; every other part of the card scrolls the row, exactly as before.
        // A 320ms press used to be the only way in, which is a gesture nobody can find. The sizes
        // come from the measured cards: 294px wide at 390, 380px at 1440.
        // A side edge only turns the card when the row has nowhere left to go in the direction of
        // the drag. While the row can still move that way it keeps the gesture, because a finger
        // near a card edge is usually pulling the carousel and nothing should happen that it did
        // not ask for. The top band is exempt: nobody drags a row by its cover.
        function rowCanScroll(card, dx) {
            const row = scrollRowOf(card);
            if (!row) return false;
            const max = row.scrollWidth - row.clientWidth;
            if (dx > 0) return row.scrollLeft > 0.5;
            return row.scrollLeft < max - 0.5;
        }

        function flipZoneAt(card, x, y) {
            const r = card.getBoundingClientRect();
            const w = r.width || 1;
            const edge = w >= 360 ? 32 : 28;
            const top = w >= 360 ? 64 : 56;
            const dx = x - r.left;
            const dy = y - r.top;
            // A card the row is clipping at either end is the one a finger lands on when it pulls
            // the next card in, so a clipped card keeps every part of itself for the row. Only a
            // card the row is showing whole can be grabbed to turn.
            const row = scrollRowOf(card);
            if (row) {
                const rr = row.getBoundingClientRect();
                if (r.left < rr.left - 1 || r.right > rr.right + 1) return null;
            }
            if (dy >= 0 && dy <= top) return 'top';
            if (dx >= 0 && dx <= edge) return 'left';
            if (dx >= w - edge && dx <= w) return 'right';
            return null;
        }

        function scrollRowOf(card) {
            for (let el = card.parentElement; el && el !== document.body; el = el.parentElement) {
                const ox = getComputedStyle(el).overflowX;
                if ((ox === 'auto' || ox === 'scroll') && el.scrollWidth > el.clientWidth + 2) return el;
            }
            return null;
        }

        // A deliberate pull of the next card in has to survive the snap. Past a quarter of one
        // card's pitch the drag moves the row one card the way it was pulled, so the snap lands
        // there instead of returning to the card it started on; a shorter drag is left to the snap.
        // The pitch is measured, not assumed: 310px at 390 (294 card + 16 gap) and 396px at 1440
        // (380 + 16), so the threshold is 62px and 79px of row travel. A finger pull moves the row
        // about seven eighths of its own length, so a 40px pull is 35px of travel and goes back,
        // and a 90px pull is 79px and advances. Before this the snap needed more than half a pitch
        // (155px at 390) before anything held, which is the deliberate short pull that felt broken.
        function settleRowDrag() {
            const row = rowEl;
            const card = rowDragCard;
            const dx = rowDragDx;
            rowDragCard = null;
            rowDragDx = 0;
            if (!row || !card) return;
            // every row that scrolls sideways answers the same gesture the same way, at every
            // width: a row that snaps would spring a short pull back to where it started, and a
            // row that does not snap would simply stop wherever the pull ended. Both are wrong
            // for a deliberate short pull, so both get the same rule below.
            const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
            const pitch = (card.getBoundingClientRect().width || 1) + gap;
            if (!pitch) return;
            // how far the row actually traveled, whatever moved it: the browser's own scroll on
            // touch, or this code's scrollLeft on a mouse. The band is deliberate:
            //   under a fifth of a card    -> too small, leave it to the snap to go back
            //   a fifth to a half          -> the pull that used to spring back: move one card on
            //   past a half                -> the row is already going there, do not interfere,
            //                                 which is what keeps a flick on a free row a flick
            const traveled = row.scrollLeft - rowStartScroll;
            const size = Math.abs(traveled);
            if (size < pitch * 0.2 || size >= pitch * 0.5) return null;
            const dir = traveled < 0 ? -1 : 1;
            const max = row.scrollWidth - row.clientWidth;
            return Math.max(0, Math.min(max, rowStartScroll + dir * pitch));
        }

        // The row is still settling from the gesture when this runs, so the snap is held off while
        // the row is put on the next card, then handed back: without that the browser finishes its
        // own snap first and the card the finger pulled in goes away again.
        function applyRowTarget(row, target) {
            if (!row) return;
            row.style.scrollSnapType = 'none';
            row.scrollLeft = target;
            window.setTimeout(() => {
                if (row.isConnected) row.style.scrollSnapType = '';
            }, 180);
        }

        function endRowDrag() {
            if (rowEl) { rowEl.style.scrollSnapType = ''; rowEl.classList.remove('is-row-dragging'); }
            rowEl = null;
            rowDragging = false;
        }

        function cancelPress() {
            if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        }

        function beginFlip(card) {
            isDragging = true;
            window.HYT_CARD_DRAGGING = true;
            card.classList.add('is-dragging');
            card.classList.remove('is-returning');
        }

        function release() {
            activeCard = null;
            isDragging = false;
            flipZone = null;
            currentDx = 0;
            pressHeld = false;
            cancelPress();
            window.HYT_CARD_DRAGGING = false;
        }

        document.addEventListener('pointerdown', (e) => {
            if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
            // the whole card is a grab surface now, including the title and the controls: a press
            // that turns into a drag flips the card and swallows the click, so a plain click on a
            // link still opens it. A finger cannot grab on press, because the same gesture has to
            // stay free for scrolling the page and the row, so on touch the flip starts after a
            // short hold and the drag that follows belongs to the card.
            const card = e.target && e.target.closest('.hyt-3d-card');
            if (!card || card.classList.contains('is-gold-celebration')) return;
            activeCard = card;
            startX = e.clientX;
            startY = e.clientY;
            currentDx = 0;
            isDragging = false;
            pressMoved = false;
            pressHeld = false;
            cancelPress();
            endRowDrag();
            flipZone = flipZoneAt(card, e.clientX, e.clientY);
            if (e.pointerType === 'mouse' && !flipZone) {
                rowEl = scrollRowOf(card);
                rowStartScroll = rowEl ? rowEl.scrollLeft : 0;
            }
            if (e.pointerType === 'touch' && !flipZone) {
                // the hold has to prove the gesture did not move, and a sparse pointer stream can
                // deliver no move event at all before the timer fires. Scrolling is the evidence
                // that survives that: if the row or the page has moved by now, the finger moved.
                pressRow = scrollRowOf(card);
                pressRowScroll = pressRow ? pressRow.scrollLeft : 0;
                pressPageY = window.scrollY || 0;
                pressTimer = window.setTimeout(() => {
                    pressTimer = null;
                    const rowMoved = pressRow && Math.abs(pressRow.scrollLeft - pressRowScroll) > 2;
                    const pageMoved = Math.abs((window.scrollY || 0) - pressPageY) > 2;
                    if (activeCard === card && !pressMoved && !rowMoved && !pageMoved) pressHeld = true;
                }, 400);
            }
        }, { passive: true });

        // A gesture that moves is a drag, never a hold. This runs in the capture phase on
        // purpose: a row that handles the gesture itself can stop the bubble phase, and then a
        // body press would never hear about the movement and would flip on top of a drag.
        const cancelHoldOnMove = (e) => {
            if (!pressTimer || flipZone === 'top') return;
            if (e.type === 'touchmove' || Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) {
                pressMoved = true;
                cancelPress();
            }
        };
        document.addEventListener('pointermove', cancelHoldOnMove, { capture: true, passive: true });
        document.addEventListener('touchmove', cancelHoldOnMove, { capture: true, passive: true });

        document.addEventListener('pointermove', (e) => {
            // A gesture that moves is a drag, never a hold. This runs before any drag has been
            // recognized, so a sparse pointer stream (some rows deliver a single move and then
            // nothing) can never leave the 320ms press alive to turn a body drag into a flip.
            // The top band is exempt: its flip is decided by where the gesture starts, not by a
            // hold, so movement there belongs to the card and must not cancel anything.
            if (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8) pressMoved = true;
            if (pressTimer && flipZone !== 'top' && (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8)) cancelPress();
            // a finger that is scrolling the row keeps its travel here: the pointerdown path
            // releases the card as soon as it sees a scroll, so the release still needs the number
            if (rowDragging && !isDragging && e.pointerType === 'touch') {
                rowDragDx = e.clientX - startX;
                return;
            }
            if (!activeCard) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (rowEl && !isDragging) {
                if (!rowDragging) {
                    if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
                    if (Math.abs(dx) <= Math.abs(dy)) { endRowDrag(); release(); return; }
                    rowDragging = true;
                    rowDragCard = activeCard;
                    rowEl.style.scrollSnapType = 'none';
                    rowEl.classList.add('is-row-dragging');
                }
                rowDragDx = dx;
                rowEl.scrollLeft = rowStartScroll - dx;
                return;
            }
            if (!isDragging) {
                const th = flipZone ? 4 : 9;
                if (Math.abs(dx) < th && Math.abs(dy) < th) return;
                if (flipZone) {
                    // a drag that starts in a flip zone belongs to the card, unless it is mostly
                    // vertical, in which case it is the page scrolling and the card lets go at once
                    if (Math.abs(dx) <= Math.abs(dy)) { flipZone = null; cancelPress(); release(); return; }
                    if (flipZone !== 'top' && rowCanScroll(activeCard, dx)) {
                        // the row still has somewhere to go this way: it takes the gesture
                        const row = scrollRowOf(activeCard);
                        flipZone = null;
                        if (row) {
                            rowEl = row;
                            rowStartScroll = row.scrollLeft;
                            rowDragging = true;
                            rowDragCard = activeCard;
                            rowDragDx = dx;
                            row.style.scrollSnapType = 'none';
                            row.classList.add('is-row-dragging');
                            row.scrollLeft = rowStartScroll - dx;
                        }
                        return;
                    }
                    cancelPress();
                    beginFlip(activeCard);
                } else {
                    // a finger that moves before the hold completes is scrolling, not grabbing
                    if (e.pointerType === 'touch') {
                        const row = scrollRowOf(activeCard);
                        cancelPress();
                        if (row && Math.abs(dx) > Math.abs(dy)) {
                            rowEl = row;
                            rowStartScroll = row.scrollLeft;
                            rowDragging = true;
                            rowDragCard = activeCard;
                            rowDragDx = dx;
                        }
                        release();
                        return;
                    }
                    if (Math.abs(dx) <= Math.abs(dy)) { release(); return; }
                    beginFlip(activeCard);
                }
            }
            currentDx = dx;
            // the card turns with the hand: the travel across the card's own width is the
            // turn, applied on every move with no transition while the pointer is down
            const width = activeCard.getBoundingClientRect().width || 1;
            const baseDeg = Number(activeCard.dataset.flipAngle || 0);
            const travel = Math.max(-1, Math.min(1, dx / width));
            const inner = activeCard.querySelector('.hyt-3d-inner');
            if (inner) inner.style.transform = `rotateY(${baseDeg + travel * 180}deg)`;
        }, { passive: true });

        // once the card is grabbed on touch, the gesture is the card's: without this the page
        // scrolls under the finger while the card turns
        document.addEventListener('touchmove', (e) => {
            if (isDragging && e.cancelable) { e.preventDefault(); return; }
            // A moving finger is never a hold. This cancels the 320ms press from the touch stream
            // rather than from pointermove, because on some rows the pointer stream starts late and
            // the press survived the first 40px of a slow drag, which turned a body drag into a flip.
            // any touchmove at all means the finger is moving, so it is a drag and not a hold;
            // the top band is exempt, because its flip comes from the start point, not from a hold
            pressMoved = true;
            if (pressTimer && flipZone !== 'top') cancelPress();
            if (rowDragging) {
                // the browser is scrolling the row under the finger; keep the travel for the release
                const tm = e.touches && e.touches[0];
                if (tm) rowDragDx = tm.clientX - startX;
                return;
            }
            if (!activeCard || !flipZone || !e.cancelable) return;
            const t = e.touches && e.touches[0];
            if (!t) return;
            const dx = t.clientX - startX;
            const dy = t.clientY - startY;
            if (Math.abs(dx) < 4 && Math.abs(dy) < 4) { e.preventDefault(); return; }
            if (Math.abs(dx) > Math.abs(dy)) {
                if (flipZone !== 'top' && rowCanScroll(activeCard, dx)) {
                    // the row can still move this way, so the finger is pulling the carousel:
                    // let go without claiming the move, and the browser scrolls it. The release
                    // still needs to know which card and how far, so a real pull advances.
                    const row = scrollRowOf(activeCard);
                    flipZone = null;
                    cancelPress();
                    if (row) {
                        rowEl = row;
                        rowStartScroll = row.scrollLeft;
                        rowDragging = true;
                        rowDragCard = activeCard;
                        rowDragDx = dx;
                    } else {
                        release();
                    }
                    return;
                }
                // horizontal from a flip zone: the card takes the gesture, and the first move is
                // claimed here so the row never starts scrolling under it
                e.preventDefault();
                cancelPress();
                if (!isDragging) beginFlip(activeCard);
            } else {
                flipZone = null;
                cancelPress();
                release();
            }
        }, { passive: false });

        const finishDrag = (e) => {
            if (rowDragging && e && e.type === 'pointercancel') return;
            if (rowDragging) {
                suppressClickUntil = Date.now() + 250;
                const row = rowEl;
                const target = settleRowDrag();
                endRowDrag();
                if (target != null) applyRowTarget(row, target);
                release();
                return;
            }
            endRowDrag();
            // A hold flips on release, not when its timer fires. The release always reports the
            // final position, so a move the browser batched past the timer (measured: the second
            // pointermove of a slow drag landed after the 400ms hold) cannot turn a drag into a
            // flip. The top band is not a hold: it starts its turn on the first movement.
            if (pressHeld && activeCard && !isDragging && flipZone !== 'top' &&
                Math.abs((e.clientX || 0) - startX) < 8 && Math.abs((e.clientY || 0) - startY) < 8) {
                pressHeld = false;
                const heldCard = activeCard;
                const heldBase = Number(heldCard.dataset.flipAngle || 0);
                heldCard.classList.add('is-settling');
                setCardAngle(heldCard, heldBase + 180);
                window.setTimeout(() => heldCard.classList.remove('is-settling'), 320);
                suppressClickUntil = Date.now() + 250;
                release();
                return;
            }
            if (!activeCard) { release(); return; }
            const card = activeCard;
            const baseDeg = Number(card.dataset.flipAngle || 0);
            const width = card.getBoundingClientRect().width || 1;
            card.classList.remove('is-dragging');
            if (isDragging) {
                // the pointer let go partway through the turn: past 30 percent of the card width the card
                // finishes it, short of that it goes back to where it started. The turn happens in the
                // card's own slot and the card never moves; it is the flip the Details control uses.
                const travel = Math.max(-1, Math.min(1, currentDx / width));
                const target = travel <= -0.3 ? baseDeg - 180 : travel >= 0.3 ? baseDeg + 180 : baseDeg;
                card.classList.add('is-settling');
                setCardAngle(card, target);
                window.setTimeout(() => card.classList.remove('is-settling'), 320);
                suppressClickUntil = Date.now() + 250;
            }
            release();
        };

        // a card is full of links, and a browser starts its own drag on a link the moment the
        // pointer moves: that native drag cancels the pointer stream, which is why grabbing a
        // card by its title turned into dragging the link and the card never moved.
        document.addEventListener('dragstart', (e) => {
            if (e.target && e.target.closest && e.target.closest('.hyt-3d-card')) e.preventDefault();
        }, true);

        const finishTouchDrag = () => {
            if (!rowDragging || isDragging) return;
            suppressClickUntil = Date.now() + 250;
            const row = rowEl;
            const target = settleRowDrag();
            endRowDrag();
            if (target != null) applyRowTarget(row, target);
            release();
        };
        document.addEventListener('touchend', finishTouchDrag, { passive: true });
        document.addEventListener('touchcancel', finishTouchDrag, { passive: true });
        document.addEventListener('pointerup', finishDrag, { passive: true });
        document.addEventListener('pointercancel', finishDrag, { passive: true });
        document.addEventListener('click', (e) => {
            if (Date.now() < suppressClickUntil && e.target && e.target.closest('.hyt-3d-card')) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
    }

    // ── the card is one target, not a picture with a title on it ─────────────
    // A card is a photograph, a title and a body of facts, and the title was the only part of the
    // body a pointer could press: a thumb that landed on the description, a tag, a skill chip or
    // the air between two lines got nothing at all, which is the report the owner made - "clicking
    // a course to enter it does not enter it". The whole card opens its record now, on the rule the
    // provider directory already keeps: the title stays the real link, so the keyboard, a
    // middle-click and a copied address still work, and anything inside the card with its own job -
    // Follow, Save, the flip, the footer's links - answers its own click first. Nothing is nested
    // inside the title's anchor, and no second Tab stop is added: a reader meets the card once, as
    // its title, which is the one route the two faces already share.
    const CARD_CONTROL = 'a, button, input, select, textarea, label, summary, [role="button"]';
    const CARD_TITLE_LINK = '.hyt-card-title a[href], .hyt-job-title a[href]';
    function cardRecordHref(card) {
        // the face the reader can see: the hidden one is inert, and the job card's back face names
        // its posting without a link, so the front's link is the address either face opens
        const face = card.querySelector('.hyt-3d-face:not([inert]), .hyt-job-face:not([inert])');
        const link = (face && face.querySelector(CARD_TITLE_LINK)) || card.querySelector(CARD_TITLE_LINK);
        return link ? link.getAttribute('href') : '';
    }
    function bindCardSurface() {
        // where the press started, so a press that travelled is read as the drag it was
        let pressX = 0, pressY = 0;
        document.addEventListener('pointerdown', (e) => {
            pressX = e.clientX;
            pressY = e.clientY;
        }, true);
        document.addEventListener('click', (e) => {
            // a modified click is the reader asking the browser for something else
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const target = e.target;
            if (!target || !target.closest) return;
            if (target.closest(CARD_CONTROL)) return;
            const card = target.closest('.hyt-3d-card, .hyt-job-card');
            if (!card) return;
            // A press that travelled is a drag, and the mouseup at the end of it fires a click: a
            // reader dragging across the card's own text to copy it is not asking to leave the
            // page. The distance is the reliable half of this (a drag that selects nothing still
            // travelled), and the selection is the other half, read only when it belongs to this
            // card - a selection left somewhere else on the page is no reason to ignore a press.
            // e.detail is 0 for a click the keyboard made, which has no coordinates to compare.
            if (e.detail > 0 && (Math.abs(e.clientX - pressX) > 4 || Math.abs(e.clientY - pressY) > 4)) return;
            const selection = window.getSelection && window.getSelection();
            if (selection && String(selection.toString()).trim() && selection.anchorNode && card.contains(selection.anchorNode)) return;
            /* The reader's report, 13 December, reverses this: pressing the card opened its record
               when he meant to turn it over, and the only control that turned it was a 26px circle
               with no word on it. A press on the card's own face now turns the card over, which is
               what his hand expects from a card with two sides, and the record keeps two routes
               that say what they are: the title link (also the keyboard's one stop per face) and
               the labelled icon button beside Save. A press that started on any control - a link,
               the flip pill, Save, Follow, the tags - still answers its own click above. */
            if (card.classList.contains('hyt-job-card')) {
                if (window.HYT_JOB_FLIP) window.HYT_JOB_FLIP(card.querySelector('.hyt-flip-trigger') || card);
                return;
            }
            /* On a device with a pointer the card turned over when the pointer arrived, so the press
               that follows must not turn it back: the reader moved the mouse to read the back, and a
               press on the text under it is not a request to leave. The pointer leaving is what turns
               it back there. On touch, where no hover happened, the press is the turn. */
            /* A card the pointer turned over is already showing its back when the press arrives, so
               that press confirms what the reader is looking at instead of undoing it - and the flag
               is spent doing so, which leaves the next press free to turn the card back. Without the
               flag the first press undid the hover turn; without spending it, the second press could
               never turn the card back at all. */
            if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches
                && card.classList.contains('is-flipped') && card.getAttribute('data-hover-flipped') === '1') {
                card.removeAttribute('data-hover-flipped');
                return;
            }
            if (window.HYT_CARDS && typeof window.HYT_CARDS.toggleFlip === 'function') {
                window.HYT_CARDS.toggleFlip(card);
                return;
            }
            const href = cardRecordHref(card);
            if (!href) return;
            // The one place this codebase moves between its own pages, so the API base survives.
            // No bare-location fallback on purpose: a page without the shell would leave the base
            // behind and open the shipped JSON, which is worse than a card that does nothing. Every
            // page that renders these cards loads js/api-config.js, which defines HYT_NAV.
            if (window.HYT_NAV && typeof window.HYT_NAV.go === 'function') window.HYT_NAV.go(href);
        });
    }

    if (typeof document !== 'undefined') {
        bind3DInteractions();
        bindCardSurface();
    }

    /* ── Arabic is typed more than one way ──────────────────────────────────────────────
       أحمد and احمد, فاطمة and فاطمه, عبد الله and عبدالله, and a title carrying harakat that
       nobody types. The account search folds all of these (backend/lib/arabic-names.js, and the
       column migration 070 writes); the catalogue had no fold at all, so a reader who typed a
       course title in another spelling found nothing. Measured on the 1,757 Arabic-language
       courses: 5,753 of 5,755 differently-typed versions of their own titles were not found,
       and every one of them is found once both sides are folded. Same list of folds as the
       account rule, so one spelling is one spelling everywhere.

       THE LIST IS SHARED; THE REST OF THAT RULE IS NOT. The account fold also removes every space
       and lowercases the result, because عبد الله and عبدالله are one name typed two ways and a
       name is not a phrase. A course search is a phrase search: "data science" and "datascience"
       are two different things to look for, so this fold touches characters only, and the term is
       compared as it was typed. Latin is not folded at all - a pure Latin or alphanumeric term is
       answered by the branch above, before this one is reached. */
    const ARABIC_FOLDS = [
        ['\u0623', '\u0627'], ['\u0625', '\u0627'], ['\u0622', '\u0627'], ['\u0671', '\u0627'],
        ['\u0649', '\u064A'], ['\u0626', '\u064A'], ['\u0624', '\u0648'], ['\u0621', ''],
        ['\u0629', '\u0647'], ['\u0640', ''],
        ['\u064B', ''], ['\u064C', ''], ['\u064D', ''], ['\u064E', ''], ['\u064F', ''],
        ['\u0650', ''], ['\u0651', ''], ['\u0652', ''], ['\u0670', ''], ['\u0653', ''],
        ['\u0654', ''], ['\u0655', '']
    ];
    function hasArabic(text) { return /[\u0600-\u06FF]/.test(String(text || '')); }
    /* The fold is the site's, not this file's: the roadmap's course search and the demo build's
       account search match stored text too, and each of them had its own plain substring test, so
       the same word typed without its hamza found courses in one box and nothing in the next. One
       definition, published here because every page that needs it already loads this file. */
    window.HYT_ARABIC_FOLD = { hasArabic: hasArabic, fold: function (value) { return foldArabic(value); } };
    function foldArabic(value) {
        let text = String(value == null ? '' : value);
        try { text = text.normalize('NFC'); } catch (e) { /* older engines compare what arrived */ }
        for (const [from, to] of ARABIC_FOLDS) text = text.split(from).join(to);
        /* Whitespace is removed, not collapsed: عبد الله and عبدالله are the same title typed two
           ways, and a comparison that keeps the space finds only the spelling the row holds. */
        return text.replace(/\s+/g, '').toLowerCase();
    }

    function tokenMatchesField(fieldText, token) {
        if (!fieldText || !token) return false;
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (/^[a-z0-9]+$/i.test(token)) {
            if (token === 'ai') {
                return /\bai\b/i.test(fieldText) ||
                    /\bartificial intelligence\b/i.test(fieldText) ||
                    /\bmachine learning\b/i.test(fieldText) ||
                    /\bdeep learning\b/i.test(fieldText) ||
                    /\bgenerative ai\b/i.test(fieldText) ||
                    /\bneural network/i.test(fieldText) ||
                    /\bai-deeplearning\b/i.test(fieldText);
            }
            if (token === 'ccna') {
                return /\bccna\b/i.test(fieldText) ||
                    (/\bcisco\b/i.test(fieldText) && /\bnetwork/i.test(fieldText)) ||
                    /\bcisco\b/i.test(fieldText);
            }
            /* A query is typed one letter at a time. The boundary belongs at the front of the
               word only, so "Pho" finds "Phone" and "Photography" while the reader is still
               typing, and "one" still does not match inside "phone". */
            return new RegExp(`(^|[^a-z0-9])${escaped}`, 'i').test(fieldText);
        }
        if (hasArabic(token)) return foldArabic(fieldText).includes(foldArabic(token));
        return fieldText.toLowerCase().includes(token.toLowerCase());
    }

    function scoreSearchItem(item, tokens) {
        if (!tokens || tokens.length === 0) return 1;
        const title = String(item.title || item.titleEn || '');
        const trackMeta = [item.track, item.faculty, item.discipline, ...(item.skills || [])].filter(Boolean).join(' ');
        /* A posting has no provider field: its organisation is `company` and where it is is
           `location`. The jobs board matches both, so this reads both for a posting too, or the
           two surfaces would answer one word with two numbers for a second reason besides the
           description - and the label each now prints would be describing the wrong difference. */
        const isPosting = !!(item.apply_url || item.employment_type);
        const orgMeta = [item.provider, item.orgName, item.orgNameEn, item.platform,
            isPosting ? item.company : null, isPosting ? item.location : null].filter(Boolean).join(' ');
        /* A COURSE IS SCORED ON THE INDEX, NOT ON ITS PROSE. A course's description lives in its shard
           record and reaches a row only when a card for it has been drawn, so scoring it made one
           query answer two numbers on two pages and made the courses page's own number grow as the
           reader scrolled (4,067 at rest, 4,080 after six screens, measured on 2a64b5d020). The
           index carries a description for 24 of 35,031 courses, so this drops almost nothing that
           was there; descriptions are simply not searchable for courses now, and making them so
           means indexing them for every row, which is its own piece of work rather than a lazy read
           left in the scoring path. A posting keeps its description: the Jobs tab names that
           difference in its own label (pages/search.html). */
        const desc = isPosting ? String(item.description || item.desc || item.descEn || '') : '';

        let totalScore = 0;
        for (const tok of tokens) {
            let tokScore = 0;
            if (tokenMatchesField(title, tok)) tokScore += 12;
            /* A one- or two-letter query is a person starting a word, not a description search:
               matching it against the long description made "p" return the whole catalogue, and
               matching it nowhere made "p" return nothing. Title and organisation are what a
               half-typed word is actually about. */
            if (tok.length >= 2 && tokenMatchesField(trackMeta, tok)) tokScore += 8;
            if (tokenMatchesField(orgMeta, tok)) tokScore += 4;
            if (tok.length >= 3 && tokenMatchesField(desc, tok)) tokScore += 1;
            if (tokScore === 0) return 0; // every token must match, at the start of a word
            totalScore += tokScore;
        }
        return totalScore;
    }

    // Optimal String Alignment / Damerau-Levenshtein (handles transpositions like cnna <-> ccna as dist 1)
    function damerauLevenshtein(a, b) {
        const s = String(a || '');
        const t = String(b || '');
        const m = s.length;
        const n = t.length;
        if (!m) return n;
        if (!n) return m;
        if (Math.abs(m - n) > 3) return Math.abs(m - n);
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                const cost = s[i - 1] === t[j - 1] ? 0 : 1;
                let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
                    val = Math.min(val, dp[i - 2][j - 2] + 1);
                }
                dp[i][j] = val;
            }
        }
        return dp[m][n];
    }

    const SHORT_ACRONYM_MAP = {
        aa: 'ai',
        ao: 'ai',
        au: 'ai',
        ml: 'machine learning',
        mn: 'machine learning',
        dl: 'deep learning',
        cnna: 'ccna',
        ccn: 'ccna',
        py: 'python',
        js: 'javascript',
        ts: 'typescript',
        ui: 'ui design',
        ux: 'ux design'
    };

    const CORE_SEARCH_VOCAB = [
        'ai', 'ccna', 'ccnp', 'ccie', 'python', 'machine', 'learning', 'javascript', 'typescript',
        'react', 'node', 'cybersecurity', 'cloud', 'devops', 'docker', 'kubernetes', 'photoshop',
        'engineering', 'fintech', 'bioinformatics', 'artificial', 'intelligence', 'networking',
        'data', 'science', 'deep', 'sql', 'design', 'graphics', 'illustrator', 'autocad',
        'matlab', 'embedded', 'robotics', 'marketing', 'finance', 'healthcare', 'medicine',
        'agriculture', 'renewable', 'energy', 'harvard', 'stanford', 'google', 'microsoft',
        'vodafone', 'ibm', 'cisco', 'databricks', 'comptia', 'aws', 'azure', 'flutter', 'linux'
    ];

    function buildSearchVocab(items) {
        const set = new Set(CORE_SEARCH_VOCAB);
        for (const t of _tracksCache) {
            for (const w of String(t || '').toLowerCase().split(/[^a-z0-9]+/)) {
                if (w.length >= 2) set.add(w);
            }
        }
        for (const item of (items || []).slice(0, 400)) {
            const raw = [item.title, item.provider, item.orgName, item.platform, ...(Array.isArray(item.skills) ? item.skills : [])].join(' ');
            for (const w of raw.toLowerCase().split(/[^a-z0-9]+/)) {
                if (w.length >= 2) set.add(w);
            }
        }
        return Array.from(set);
    }

    function suggestQueryCorrection(query, items) {
        const clean = String(query || '').trim().toLowerCase();
        if (!clean || clean.length < 2) return null;
        if (SHORT_ACRONYM_MAP[clean]) return SHORT_ACRONYM_MAP[clean];

        const vocab = buildSearchVocab(items);
        const tokens = clean.split(/\s+/).filter(Boolean);
        let changed = false;
        const fixed = tokens.map((tok) => {
            if (SHORT_ACRONYM_MAP[tok]) {
                changed = true;
                return SHORT_ACRONYM_MAP[tok];
            }
            if (tok.length < 2 || vocab.includes(tok)) return tok;
            let best = tok;
            let bestDist = tok.length <= 3 ? 1 : (tok.length <= 5 ? 2 : 2);
            for (const cand of vocab) {
                if (Math.abs(cand.length - tok.length) > bestDist) continue;
                const d = damerauLevenshtein(tok, cand);
                if (d < bestDist || (d === bestDist && cand.startsWith(tok[0]))) {
                    bestDist = d;
                    best = cand;
                    changed = true;
                }
            }
            return best;
        });
        const candidate = fixed.join(' ');
        return changed && candidate !== clean ? candidate : null;
    }

    function getAlternativeSuggestions(query, items, primary) {
        const clean = String(query || '').trim().toLowerCase();
        if (!clean) return [];
        const vocab = buildSearchVocab(items);
        const scored = [];
        for (const cand of vocab) {
            if (cand === clean || cand === primary || cand.length < 2) continue;
            if (Math.abs(cand.length - clean.length) > 2) continue;
            const d = damerauLevenshtein(clean, cand);
            if (d <= 2) scored.push({ cand, d });
        }
        scored.sort((a, b) => a.d - b.d);
        return scored.slice(0, 4).map(s => s.cand);
    }

    /* ONE PRODUCER FOR THE COURSE ANSWER, BECAUSE TWO OF THEM DISAGREED.
       The header dropdown's "Courses (n)" and the results page's Courses tab print the same number
       for the same query, and each one used to compute it from its own list: the box counted what
       its own search returned, while the page counted its own filtered rows with a `||` fallback to
       a company's rows when nothing matched (pages/search.html). Two computations over two row sets
       agree only while every branch that separates them stays empty - and the branch that separates
       them is reachable: a query that names a provider matches the directory and no row, so the page
       printed that provider's courses and the box printed nothing, for one query and one reader.

       So there is one answer to "which courses does this query show", and both surfaces take their
       number from its `items.length`:

         1. the rows the query matches as typed;
         2. otherwise, when the query names a provider, that provider's rows - a company name is a
            question about the organisation, not a row match, and the catalogue's own rows answer it;
         3. otherwise, when the caller has a correction to offer and shows it, the corrected rows.
            The correction is an argument rather than a computation here, because each surface shows
            its own "Did you mean" line and the number has to count the rows that line explains;
         4. otherwise nothing.

       A count is never typed, cached or read from another table: it is `items.length` of the set the
       caller then draws, so changing the rows changes the number. tests/course-count-one-producer
       holds both surfaces to this function, and search-count-agreement.spec.ts holds their two
       printed numbers to each other.

       options: { providers, variants, suggestion }
         providers  - the provider rows this query matched in the directory, in rank order
         variants   - provider-identity.json's `variants` map (a variant name -> its organisation)
         suggestion - the correction this surface is showing, or null when it shows none */
    function canonicalProviderName(value, variants) {
        const name = String(value || '').trim();
        const hit = variants && variants[name];
        return String(hit || name).trim().toLowerCase();
    }

    function companyRowsFor(list, provider, variants) {
        const target = canonicalProviderName(provider && provider.name, variants);
        if (!target) return [];
        return list.filter(c => canonicalProviderName(c.provider, variants) === target);
    }

    window.HYT_SEARCH = {
        searchAndRank(items, query) {
            const q = String(query || '').trim().toLowerCase();
            if (!q) return Array.isArray(items) ? items.slice() : [];
            const tokens = q.split(/\s+/).filter(Boolean);
            const scored = [];
            for (const item of (items || [])) {
                const score = scoreSearchItem(item, tokens);
                if (score > 0) scored.push({ item, score });
            }
            scored.sort((a, b) => b.score - a.score);
            return scored.map(s => s.item);
        },
        setTrackVocabulary(titles) {
            if (Array.isArray(titles)) _tracksCache = titles;
        },
        suggestCorrection: suggestQueryCorrection,
        getAlternatives: getAlternativeSuggestions,
        /* The one producer. See the block above this object for what each branch means and why the
           count is never computed anywhere else. */
        courseAnswer(rows, query, options) {
            const opts = options || {};
            const list = Array.isArray(rows) ? rows : [];
            const q = String(query || '').trim();
            if (!q) return { items: list.slice(), via: 'all' };
            const direct = this.searchAndRank(list, q);
            if (direct.length > 0) return { items: direct, via: 'match' };
            const providers = Array.isArray(opts.providers) ? opts.providers : [];
            if (providers.length) {
                const own = companyRowsFor(list, providers[0], opts.variants);
                if (own.length > 0) return { items: own, via: 'provider' };
            }
            const suggestion = String(opts.suggestion || '').trim();
            if (suggestion) {
                const corrected = this.searchAndRank(list, suggestion);
                if (corrected.length > 0) return { items: corrected, via: 'corrected', suggestion };
            }
            return { items: [], via: 'none' };
        },
        canonicalProviderName,
        searchWithSuggestion(items, query) {
            const direct = this.searchAndRank(items, query);
            if (direct.length > 0 || !String(query || '').trim()) {
                return { items: direct, suggestion: null, alternatives: [] };
            }
            const suggestion = suggestQueryCorrection(query, items);
            if (suggestion) {
                const fuzzy = this.searchAndRank(items, suggestion);
                if (fuzzy.length > 0) {
                    return {
                        items: fuzzy,
                        suggestion,
                        alternatives: getAlternativeSuggestions(query, items, suggestion)
                    };
                }
            }
            return { items: [], suggestion: null, alternatives: getAlternativeSuggestions(query, items, null) };
        }
    };

    /* Providers in the topbar dropdown. A company name is a question about an organisation, and the
       only place that answers it is the provider page - which is where the course count lives and
       where the neighbours line sits. The directory file is 2.1MB, so it is read on the first
       keystroke rather than at page load: a reader who never types pays nothing for this, and a
       reader who types "goog" waits once. */
    let _providersCache = [];
    let _providersLoaded = false;
    let _providersLoading = null;

    function loadProvidersOnce() {
        if (_providersLoaded || _providersLoading) return _providersLoading || Promise.resolve(_providersCache);
        const url = getAssetPrefix() + 'data/providers.json';
        const read = window.HYT_FETCH_JSON
            ? window.HYT_FETCH_JSON(url)
            : fetch(url).then(r => (r.ok ? r.json() : null));
        _providersLoading = Promise.resolve(read).then((rows) => {
            _providersCache = Array.isArray(rows) ? rows : ((rows && rows.providers) || []);
            _providersLoaded = true;
            return _providersCache;
        }).catch(() => { _providersCache = []; _providersLoaded = true; return _providersCache; });
        return _providersLoading;
    }

    /* The order inside a provider match: the exact name, then a name that begins with what was
       typed, then the name as a whole word, then anywhere in the name. Inside a tier the bigger
       catalogue comes first, because "which of these has the courses" is the question a reader
       arrives with - so "goog" puts Google Cloud (163) above Google (38), which is the whole
       reason this section exists. */
    function searchProviders(rows, query) {
        const q = String(query || '').trim().toLowerCase();
        if (!q || !rows || !rows.length) return [];
        const tokens = q.split(/\s+/).filter(Boolean);
        const words = (name) => ' ' + String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
        const out = [];
        for (const p of rows) {
            const name = String(p.name || '').toLowerCase();
            if (!name) continue;
            if (!tokens.every(t => name.indexOf(t) !== -1)) continue;
            let score = 20;
            if (name === q) score = 100;
            else if (name.indexOf(q) === 0) score = 60;
            else if (q.indexOf(' ') === -1 && words(name).indexOf(' ' + q + ' ') !== -1) score = 40;
            out.push({ p, score });
        }
        out.sort((a, b) => b.score - a.score
            || (Number(b.p.course_count) || 0) - (Number(a.p.course_count) || 0)
            || String(a.p.name).localeCompare(String(b.p.name)));
        return out.map(x => x.p);
    }

    /* A reader who types Arabic has already said where they want to go. The 1,757 Arabic-language
       courses are their own catalogue and are deliberately not in this pool, so a search that
       answers with nothing - or with an unrelated English row whose title happens to carry an
       Arabic line - has to say where they are instead of leaving them to conclude the site has no
       Arabic. Two triggers, one row: the query carries Arabic script, or the catalogue and the
       internships matched nothing at all. The count is counts.json's own figure, the one the home
       strip prints, and it is left out rather than invented when that read has not landed. */
    const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    let _arabicCatalogueTotalPromise = null;
    function arabicCatalogueTotal() {
        if (_arabicCatalogueTotalPromise) return _arabicCatalogueTotalPromise;
        const url = `${getAssetPrefix()}data/counts.json`;
        const read = window.HYT_FETCH_JSON ? window.HYT_FETCH_JSON(url) : fetch(url).then(r => (r.ok ? r.json() : null));
        _arabicCatalogueTotalPromise = Promise.resolve(read)
            .then(c => (c && typeof c.localisations === 'number' ? c.localisations : null))
            .catch(() => null);
        return _arabicCatalogueTotalPromise;
    }

    // Unified Inline Facebook-Style Topbar Search (Recent Searches + Did You Mean + Live Results)
    const RECENT_SEARCHES_KEY = 'hyt_recent_searches_v1';

    /* A phone has no room for the field in the bar: below 768 the bar's search row is
       display:none (screens.css) because brand, theme, sign-in and menu already fill 390. The
       control comes back as a button that opens the same field over the bar - one search box
       with two states, not a second control with a second behaviour. Injected from here rather
       than added to twelve page headers, because this module is what every page mounts. */
    function mountMobileSearchToggle(input, dropdown) {
        const wrap = input.closest('.hyt-topbar-search-wrap, .hyt-ws-search-form');
        if (!wrap) return;
        /* The workspace bar keeps its search form in the header, not in a <nav> like the public
           pages do, so a search for the nearest nav found nothing there and returned before the
           button was drawn: on a phone the dashboard had a search field that was display:none with
           no control to open it, and nothing could type into it. The header is the same kind of
           host for the same two things this needs - a row to put the button in and an ancestor to
           carry the open state. */
        const nav = wrap.closest('nav, header');
        if (!nav || nav.querySelector('.hyt-mobile-search-btn')) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-util-btn nav-icon-only-btn hyt-mobile-search-btn';
        btn.setAttribute('aria-label', 'Search');
        btn.setAttribute('aria-expanded', 'false');
        btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>';
        const themeBtn = nav.querySelector('#hyt-theme-btn, #hyt-mobile-theme-btn');
        if (themeBtn && themeBtn.parentElement) themeBtn.parentElement.insertBefore(btn, themeBtn);
        else nav.appendChild(btn);
        const close = () => {
            nav.classList.remove('hyt-search-open');
            wrap.classList.remove('hyt-search-open');
            if (wrap.__hytHome && wrap.parentElement === document.body) {
                ['position', 'left', 'right', 'top', 'zIndex', 'display', 'minWidth', 'maxWidth', 'padding', 'background', 'border', 'borderRadius'].forEach(k => { wrap.style[k] = ''; });
                const home = wrap.__hytHome;
                wrap.__hytHome = null;
                if (home.parent) home.parent.insertBefore(wrap, home.next);
            }
            btn.setAttribute('aria-expanded', 'false');
            dropdown.classList.remove('open');
            dropdown.hidden = true;
        };
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (nav.classList.contains('hyt-search-open')) { close(); return; }
            nav.classList.add('hyt-search-open');
            wrap.classList.add('hyt-search-open');
            btn.setAttribute('aria-expanded', 'true');
            /* On a phone the shell's field sits inside a row the shell hides at this width, and a
               hidden ancestor hides the field however the field itself is styled. So the field is
               MOVED for the duration of the open state, not duplicated: same element, same id,
               same module, put back where it came from on close. */
            /* On a phone the field always leaves the bar. Two reasons, both measured: a bar that
               hides the field hides it however the field is styled (the old test), and a field left
               inside the bar inherits the bar's stacking context, so the sticky read-only notice
               bar above the content (z-index 9200) sat on top of it and swallowed every press. At
               body level with its own z-index it is above both. */
            if (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) {
                if (!wrap.__hytHome) wrap.__hytHome = { parent: wrap.parentElement, next: wrap.nextElementSibling };
                wrap.style.position = 'fixed';
                wrap.style.left = '0.5rem';
                wrap.style.right = '0.5rem';
                wrap.style.top = '0.5rem';
                /* Above the read-only notice bar (z-index 9200 in js/api-required.js), which is
                   sticky at the top of the page: the field opens at the top of the page too, and
                   at 2000 the notice sat over it, so a press on the field landed on the notice,
                   the field lost focus and the next characters went nowhere. */
                wrap.style.zIndex = '9300';
                wrap.style.display = 'flex';
                wrap.style.minWidth = '0';
                wrap.style.maxWidth = 'none';
                wrap.style.padding = '0.4rem';
                wrap.style.background = 'var(--glass-strong)';
                wrap.style.border = '1px solid var(--color-border)';
                wrap.style.borderRadius = 'var(--radius-lg)';
                document.body.appendChild(wrap);
            }
            input.focus();
        });
        input.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        document.addEventListener('click', (e) => {
            /* The open field is moved out of the bar to the top of the page on a phone, so a press
               inside it is no longer inside the bar: without the second test, tapping the field you
               just opened closed it. */
            if (nav.classList.contains('hyt-search-open') && !nav.contains(e.target) && !wrap.contains(e.target)) close();
        });
    }

    /* One ranking rule, two surfaces. The results page asks this same object, so the provider
       order a reader sees in the dropdown is the order they see after pressing Enter. */
    /* People: a student finds another student by name. The accounts live on the server, not in
       the catalogue bundle, so this is the one section of the dropdown that asks the API. It
       renders nothing at all when nobody is signed in, and it says "no one by that name" only
       after the answer has arrived - a sentence that says nobody exists, printed while the
       request is still in flight, is a lie the reader takes as fact. */
    function peopleToken() {
        try { return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; }
        catch (e) { return ''; }
    }

    /* Which base this one request talks to, decided in exactly one place.
     *
     * This function used to derive the base itself: it read ?api= off the page and hytApiBase out
     * of storage and used whichever it found. api-config.js reads the same two sources but puts
     * them through a sanitiser first - a value is accepted only when it is the origin that served
     * the page or a loopback address, and a stored value that is neither is deleted on sight,
     * because a link that once pointed the page at a foreign host kept sending the session token
     * there.
     *
     * The exposure this closes is the query string, not storage. api-config.js already deletes a
     * foreign value from hytApiBase before this file runs, and it is the first script on all
     * thirteen pages that load this one, so a stored host was never followed from here. A ?api= in
     * the address is different: api-config refuses it and leaves the base at /api/v1, but it stays
     * in the URL, and this function read the URL directly. A page opened with
     * ?api=https://somewhere.example therefore had the people search send its bearer token to that
     * host.
     *
     * There is no second copy of the check here. api-config.js has already answered by the time any
     * page that loads this file gets here, so its answer is the base: HYT_API_CONFIG.baseUrl is the
     * sanitised override when one was accepted and the page's own /api/v1 when one was not.
     * HYT_API_BASE is the same decision written out for the pages that only read the switch, and the
     * relative path is what a page with neither means. */
    function apiBase() {
        const config = window.HYT_API_CONFIG || null;
        const base = (config && config.baseUrl) || window.HYT_API_BASE || '/api/v1';
        return String(base).replace(/\/+$/, '');
    }

    /* The directory the site ships, for a build with no server behind it.
     *
     * The deployed site is the static frontend/ folder, and there the people search answered
     * "People search is not available here" while pages/students.html was listing six demo
     * profiles from data/students.json and filtering them by name. One surface said the site could
     * not find people and the other had already found them, on the same build, from the same file.
     *
     * The rows are the same body /people answers with - id, name, faculty, department - plus the
     * profile's own payload, because a card here has to open through a fragment link: a short link
     * needs a server, and this is the build that has none. scripts/build/students-demo.js writes the
     * file, and pages/students.html reads it through the same shape. */
    let _demoPeople = null;
    function loadDemoPeople() {
        if (_demoPeople) return Promise.resolve(_demoPeople);
        const url = getAssetPrefix() + 'data/students.json';
        const read = window.HYT_FETCH_JSON
            ? window.HYT_FETCH_JSON(url)
            : fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null));
        return Promise.resolve(read).then((file) => {
            const rows = file && Array.isArray(file.profiles) ? file.profiles : [];
            _demoPeople = rows
                .filter((p) => p && String(p.name || '').trim())
                .map((p) => ({
                    id: String(p.id || p.name),
                    name: String(p.name),
                    role: 'student',
                    faculty: p.faculty || '',
                    department: p.department || '',
                    country: p.country || '',
                    track: p.track || '',
                    avatar: p.photo || '',
                    payload: String(p.payload || '')
                }));
            return _demoPeople;
        }).catch(() => { _demoPeople = []; return _demoPeople; });
    }

    /* The directory's own rule, in the search box: a word has to appear somewhere in what the row
       says about the person. pages/students.html filters the same five fields, so the two surfaces
       cannot answer the same query differently. */
    function demoPersonMatches(person, q) {
        const words = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
        const hay = [person.name, person.department, person.faculty, person.track, person.country]
            .filter(Boolean).join(' ').toLowerCase();
        return words.every((word) => hay.indexOf(word) !== -1);
    }

    async function searchPeople(q) {
        const token = peopleToken();
        if (!token || String(q || '').trim().length < 2) return { state: 'idle' };
        /* No server, no accounts to ask about: the shipped directory is the directory, and it is
           the same file the students page lists. A build where that file cannot be read is not a
           build with an empty directory, so it falls through to the request below and answers with
           the sentence that fits what actually happened. */
        if (!(window.HYT_API_CONFIG && window.HYT_API_CONFIG.useServer === true)) {
            const people = await loadDemoPeople();
            if (people.length) return { state: 'loaded', people: people.filter((p) => demoPersonMatches(p, q)) };
        }
        /* Five different facts, five answers. A server that is not there, a server that answered
           and could not be read, and a build without the feature all used to print the same
           sentence, so a reader could not tell a network fault from an empty directory. */
        let response;
        try {
            response = await fetch(apiBase() + '/people?q=' + encodeURIComponent(q), { headers: { Authorization: 'Bearer ' + token } });
        } catch (e) {
            /* No answer at all: nothing reached a server. */
            return { state: 'unreachable' };
        }
        if (response.status === 501) return { state: 'unsupported' };
        if (response.status === 502 || response.status === 503 || response.status === 504) return { state: 'unavailable' };
        if (response.ok) {
            let data = null;
            try { data = await response.json(); } catch (e) { return { state: 'malformed' }; }
            if (data && Array.isArray(data.people)) return { state: 'loaded', people: data.people };
            return { state: 'malformed' };
        }
        return { state: 'failed' };
    }

    /* What a person is, in one line: the role the account holds, and the thing that role is known
       by - the provider a seat belongs to, the team an employer hires from, the faculty and
       department a student studies in. The role travels with every row from the server, so a reader
       knows which kind of account a name is before opening it. */
    function personLine(p) {
        const role = String((p && p.role) || 'student').toLowerCase();
        const label = role === 'employer' ? 'Employer' : role === 'provider' ? 'Provider' : 'Student';
        /* The faculty is stored as the slug the catalogue keys its tracks by ('computers-ai'). A
           reader who is told a person studies in "computers-ai" is reading the database, so the
           words come from the same label map every other surface prints. */
        const faculty = p && p.faculty
            ? (window.HYT_LABELS && window.HYT_LABELS.facultyLabel ? window.HYT_LABELS.facultyLabel(p.faculty) : p.faculty)
            : '';
        const detail = role === 'provider'
            ? (p.provider || '')
            : role === 'employer'
                ? (p.department || '')
                : [faculty, p && p.department].filter(Boolean).join(' \u00b7 ');
        return detail ? label + ' \u00b7 ' + detail : label;
    }

    /* Where one person's page is. A name in a search result used to be the end of the road: the
       card had no link and no handler, so finding somebody and then having anything to do with
       them were two different products. The id is the account uuid the search answered with, and
       the page reads the same fields back from /people/:id.
       The path is built the way every other link in this file is (getAssetPrefix), so the same
       card works from the root page and from a page under pages/. */
    function personHref(p) {
        const id = String((p && p.id) || '');
        /* A row from the shipped directory carries the profile inside it, and on the build that
           has no server that fragment link is the only one that opens: person.html?id= reads the
           account back from the API, which is exactly what is missing there. */
        if (p && p.payload) return getAssetPrefix() + 'pages/profile.html#p=' + encodeURIComponent(p.payload);
        if (!id) return '';
        return getAssetPrefix() + 'pages/person.html?id=' + encodeURIComponent(id);
    }

    /* The photo an account set for itself, drawn the way the workspace dock draws it: the picture
       when the account has one, the name's initials when it does not, and never an empty slot that
       pulls the row out of shape. The account is the only copy - search carries no photo of its
       own, so changing the photo changes the next result with it. A value that is not a picture is
       not put in an <img src>; the dock keeps the same rule for the same reason. */
    /* A value is a picture when it is a link, or a data URL whose base64 payload is whole. The
       length check is the one that catches the shape a damaged avatar actually takes: a payload cut
       short decodes to nothing, and an <img> pointed at it draws a broken image in the row where a
       face should be. Four characters per base64 group, so a payload that does not divide by four
       was truncated on the way in. */
    const PERSON_PHOTO_DATA = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/i;
    function isPersonPhoto(value) {
        /* The one rule for a picture, from the file every page loads first: it knows the server's
           media path, which is what a saved photo is addressed by now. */
        if (window.HYT_MEDIA && typeof window.HYT_MEDIA.isImage === 'function') return window.HYT_MEDIA.isImage(value);
        const data = PERSON_PHOTO_DATA.exec(value);
        if (data) return data[2].length % 4 === 0;
        return /^https:\/\/[^\s]+$/i.test(value);
    }
    function personAvatar(p, compact) {
        const raw = String((p && p.avatar) || '');
        const photo = isPersonPhoto(raw) ? raw : '';
        /* The address to load it from: a data image and a link are already absolute, and the
           server's own media path is made absolute against the API base. */
        const src = photo && window.HYT_MEDIA && typeof window.HYT_MEDIA.src === 'function' ? window.HYT_MEDIA.src(photo) : photo;
        const name = String((p && p.name) || '').trim();
        const initials = name.split(/\s+/).filter(Boolean).slice(0, 2)
            .map((word) => word.charAt(0)).join('').toUpperCase() || '?';
        const cls = 'hyt-person-avatar' + (compact ? ' is-compact' : '');
        /* The chip's size is on the picture itself, not only in the stylesheet: a surface that
           loads the search without the sheet that styles it (a cached sheet, a page that has not
           picked it up) drew the photo at its natural size and it spilled out of the dropdown.
           width and height are presentational hints the page cannot lose, and the sheet still
           decides the rest. */
        const size = compact ? 26 : 36;
        return '<span class="' + cls + '">'
            + (src
                ? '<img src="' + escapeHtml(src) + '" alt="" width="' + size + '" height="' + size + '">'
                : escapeHtml(initials))
            + '</span>';
    }

    /* The two surfaces lay out the rows differently, but share every search state and its copy.
       Paint only the original slot: a later keystroke (or tab switch) may have replaced it. */
    async function renderPeopleSlot(slot, q, heading, rows, options) {
        const status = (text) => '<div class="hyt-sd-empty" style="padding:0.5rem 0.75rem;">' + text + '</div>';
        const title = heading('People');
        slot.innerHTML = title + status('Searching for people\u2026');
        const result = await searchPeople(q);
        if (!slot.isConnected) return;
        if (result.state === 'idle') { slot.innerHTML = ''; return; }
        if (result.state === 'unsupported') {
            slot.innerHTML = title + status('People search is not available here.');
        } else if (result.state === 'unavailable') {
            slot.innerHTML = title + status('People search is temporarily unavailable. Try again in a minute.');
        } else if (result.state === 'unreachable') {
            slot.innerHTML = title + status('People search could not reach the server. Check your connection and try again.');
        } else if (result.state === 'malformed') {
            slot.innerHTML = title + status('The people search answer could not be read. Try again.');
        } else if (result.state === 'failed') {
            slot.innerHTML = title + status('Could not search for people. Try again.');
        } else {
            /* A surface that names one kind of account draws that kind only: the search page's
               Students type says Students, so an employer under it is a promise the list does not
               keep. The heading counts what was drawn rather than what came back, so the number
               and the cards stay one answer. Every other surface passes no role and is unchanged. */
            const people = options && options.role
                ? result.people.filter((person) => String((person && person.role) || 'student').toLowerCase() === options.role)
                : result.people;
            if (!people.length) {
                slot.innerHTML = title + status((options && options.emptyText) || 'No one by that name');
            } else {
                slot.innerHTML = heading('People (' + people.length + ')') + rows(people);
            }
        }
        /* A board draws a list of courses, internships or jobs; a query that names one of them
           ("python") must not leave a sentence about people over that list. There the panel is
           drawn only when somebody matched - the header box on the same page still reports a
           failure, so a fault is said once, where the reader asked for people. */
        if (options && options.onlyWhenMatched) {
            slot.hidden = !slot.querySelector('.hyt-people-grid');
            if (slot.hidden) slot.innerHTML = '';
        }
    }

    function renderPeople(dropdown, q) {
        const slot = dropdown.querySelector('#hyt-sd-people');
        if (!slot) return;
        return renderPeopleSlot(slot, q,
            (label) => '<div class="hyt-sd-section-label">' + label + '</div>',
            (people) => people.map((p) => `
                <a class="hyt-sd-item" href="${escapeHtml(personHref(p))}">
                    ${personAvatar(p, true)}
                    <span class="hyt-sd-badge is-provider">PERSON</span>
                    <span class="hyt-sd-item-text">
                        <strong>${escapeHtml(p.name)}</strong>
                        <small>${escapeHtml(personLine(p))}</small>
                    </span>
                </a>`).join(''));
    }

    /* The results page and the boards draw the same card. It lives here, next to the fetch and the
       copy, so a surface that adds people cannot invent its own fifth version of the row. */
    function peopleHeading(label) {
        return '<h2 class="hyt-people-heading">' + label + '</h2>';
    }

    function peopleCards(people) {
        return '<div class="hyt-people-grid">' + people.map((p) => `
            <a class="panel hyt-people-card" href="${escapeHtml(personHref(p))}">
                ${personAvatar(p)}
                <span class="hyt-people-card-text">
                    <span class="hyt-people-name">${escapeHtml(p.name)}</span>
                    <span class="hyt-people-line">${escapeHtml(personLine(p))}</span>
                </span>
            </a>`).join('') + '</div>';
    }

    /* A page whose own search field is not the header box binds that field here: one field, one
       panel of people, the same component and the same copy the header box and the results page
       use. The panel follows the field on every keystroke, and the field is the one the page
       already filters its own list with, so a board cannot answer a search with its own kind of
       row alone. */
    function bindPeople(inputId, slotId) {
        const input = document.getElementById(inputId);
        const slot = document.getElementById(slotId);
        if (!input || !slot || input.dataset.hytPeopleBound === '1') return;
        input.dataset.hytPeopleBound = '1';
        const paint = () => {
            const q = String(input.value || '').trim();
            if (!peopleToken() || q.length < 2) {
                slot.hidden = true;
                slot.innerHTML = '';
                return Promise.resolve();
            }
            slot.hidden = false;
            return renderPeopleSlot(slot, q, peopleHeading, peopleCards, { onlyWhenMatched: true });
        };
        input.addEventListener('input', paint);
        return paint();
    }

    /* One read for everything the front door draws. index.html used to hydrate the whole catalogue -
       10,063 rows, 11.4 MB - to draw nine cards and to label seven chips with per-track counts. That
       was the single largest cost on the site, paid on every visit to the front door. data/home.json
       carries those two answers and nothing else: sixty rows, and a count per track. The promise is
       cached here so the row and the chips share one request instead of making two. */
    (function () {
        var pending = null;
        window.HYT_HOME = {
            load: function () {
                if (pending) return pending;
                var url = getAssetPrefix() + 'data/home.json';
                var read = window.HYT_FETCH_JSON
                    ? window.HYT_FETCH_JSON(url)
                    : fetch(url).then(function (r) { return r.ok ? r.json() : null; });
                pending = Promise.resolve(read).catch(function () { return null; });
                return pending;
            }
        };
    })();

    window.HYT_PEOPLE = {
        signedIn: () => !!peopleToken(),
        render: renderPeopleSlot,
        heading: peopleHeading,
        cards: peopleCards,
        line: personLine,
        avatar: personAvatar,
        href: personHref,
        bind: bindPeople
    };

    /* The one map that says "Google Cloud Platform" and "Google Cloud" are the same organisation.
       The results page has read it since a company query resolved through the catalogue; the box
       needs it for the same reason now that both take their Courses number from one answer
       (HYT_SEARCH.courseAnswer). Read on the first provider query that matches no row, not at page
       load: a reader who never types a company name pays nothing for it. */
    let _identityVariants = null;
    let _identityLoading = null;
    function loadIdentityOnce() {
        if (_identityVariants || _identityLoading) return _identityLoading || Promise.resolve(_identityVariants);
        const url = getAssetPrefix() + 'data/provider-identity.json';
        const read = window.HYT_FETCH_JSON
            ? window.HYT_FETCH_JSON(url)
            : fetch(url).then(r => (r.ok ? r.json() : null));
        _identityLoading = Promise.resolve(read).then((doc) => {
            _identityVariants = (doc && doc.variants) || {};
            return _identityVariants;
        }).catch(() => { _identityVariants = {}; return _identityVariants; });
        return _identityLoading;
    }

    window.HYT_PROVIDER_SEARCH = {
        load: loadProvidersOnce,
        isLoaded: () => _providersLoaded,
        search: (q) => searchProviders(_providersCache, q)
    };

    /* Postings in the topbar dropdown. The box offered providers, courses and internships and not
       one of the 2,500 jobs the site advertises, so typing "python" at the top of the page returned
       courses and no job - while search.html had searched postings all along. Same shape as the
       shipped course index: a compact [id, title, company] file, 136KB (26KB gzipped) against
       jobs-live.json's 2.9MB, fetched on the first keystroke rather than at boot. */
    let _jobTitles = null;
    let _jobTitlesLoading = null;
    function loadJobTitlesOnce() {
        if (_jobTitles || _jobTitlesLoading) return _jobTitlesLoading || Promise.resolve(_jobTitles || []);
        const url = getAssetPrefix() + 'data/job-titles.json';
        const read = window.HYT_FETCH_JSON
            ? window.HYT_FETCH_JSON(url)
            : fetch(url).then(r => (r.ok ? r.json() : null));
        _jobTitlesLoading = Promise.resolve(read).then((rows) => {
            _jobTitles = (Array.isArray(rows) ? rows : []).map(r => ({ id: r[0], title: r[1], company: r[2] }));
            return _jobTitles;
        }).catch(() => { _jobTitles = []; return _jobTitles; });
        return _jobTitlesLoading;
    }

    window.HYT_TOPBAR_SEARCH = {
        getRecent() {
            return safeReadJson(RECENT_SEARCHES_KEY, []);
        },
        saveRecent(q) {
            const clean = String(q || '').trim();
            if (!clean) return;
            const prev = this.getRecent().filter(x => x.toLowerCase() !== clean.toLowerCase());
            prev.unshift(clean);
            safeWriteJson(RECENT_SEARCHES_KEY, prev.slice(0, 8));
        },
        /* One rule for every public search box: typing filters where the reader is, and Enter takes
           the words to the results page with the query in the address, so the answer can be linked,
           refreshed and shared. The header box and each page's own box call this same function,
           which is what makes the two controls behave identically instead of one of them doing
           nothing at all on Enter. */
        goToResults(q, mode) {
            const clean = String(q || '').trim();
            if (clean) this.saveRecent(clean);
            if (!window.HYT_NAV || typeof window.HYT_NAV.go !== 'function') return;
            const page = `${getAssetPrefix()}pages/search.html`;
            const params = [];
            if (clean) params.push(`q=${encodeURIComponent(clean)}`);
            if (mode) params.push(`tab=${encodeURIComponent(mode)}`);
            window.HYT_NAV.go(params.length ? `${page}?${params.join('&')}` : page);
        },
        removeRecent(q) {
            const target = String(q || '').toLowerCase();
            const next = this.getRecent().filter(x => x.toLowerCase() !== target);
            safeWriteJson(RECENT_SEARCHES_KEY, next);
        },
        clearRecent() {
            safeWriteJson(RECENT_SEARCHES_KEY, []);
        },
        mount(options = {}) {
            const input = document.getElementById(options.inputId || 'hyt-topbar-search-input');
            const dropdown = document.getElementById(options.dropdownId || 'hyt-topbar-search-dropdown');
            const wrap = input ? input.closest('.hyt-topbar-search-wrap, .hyt-ws-search-form') : null;
            if (!input || !dropdown || input.dataset.hytSearchBound === '1') return;
            input.dataset.hytSearchBound = '1';
            const prefix = getAssetPrefix();
            const searchPageUrl = `${prefix}pages/search.html`;

            const closeDropdown = () => {
                dropdown.classList.remove('open');
                dropdown.hidden = true;
            };

            /* The panel is anchored under the field and capped at 440px by CSS, which is taller
               than what is left of a 375-wide screen once the keyboard is up. A dropdown that
               scrolls to a See-all row the reader cannot see is the same defect as one with no
               last row, so the cap follows the viewport the reader actually has. */
            const fitDropdown = () => {
                const vv = window.visualViewport;
                const vh = vv ? vv.height : window.innerHeight;
                const top = input.getBoundingClientRect().bottom;
                const room = Math.max(180, Math.round(vh - top - 20));
                dropdown.style.maxHeight = Math.min(440, room) + 'px';
            };
            const openDropdown = () => {
                dropdown.hidden = false;
                dropdown.classList.add('open');
                fitDropdown();
            };

            const renderDropdown = (rawVal) => {
                const q = String(rawVal || '').trim();
                if (!q) {
                    const recents = this.getRecent();
                    if (recents.length === 0) {
                        dropdown.innerHTML = `<div class="hyt-sd-scroll"><div class="hyt-sd-empty">Start typing to search courses, skills, internships, jobs, providers, or <strong>people</strong></div></div>`;
                    } else {
                        dropdown.innerHTML = `<div class="hyt-sd-scroll">
                            <div class="hyt-sd-header">
                                <span>Recent searches on this device</span>
                                <button type="button" class="hyt-sd-clear-btn" data-sd-clear="1">Clear all</button>
                            </div>
                            ${recents.map(term => `
                                <div class="hyt-sd-row" data-sd-term="${escapeHtml(term)}">
                                    <span class="hyt-sd-row-main">
                                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.6;flex-shrink:0;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                        <span>${escapeHtml(term)}</span>
                                    </span>
                                    <button type="button" class="hyt-sd-remove-btn" data-sd-remove="${escapeHtml(term)}" aria-label="Remove">&times;</button>
                                </div>
                            `).join('')}
                        </div>`;
                    }
                    openDropdown();
                    return;
                }

                const courses = CatalogStore.getAllCourses();
                const opps = CatalogStore.getAllOpportunities();
                const jobs = _jobTitles || [];
                /* First keystroke: fetch the postings index, then replace this pass with one that
                   can see it. Same shape as the providers file, and the same reason - the box must
                   answer on the first character, not the second. */
                if (!_jobTitles) {
                    loadJobTitlesOnce().then(() => {
                        if (!dropdown.hidden && input.value === rawVal) renderDropdown(rawVal);
                    });
                }
                // the directory arrives after the first keystroke; until it has, no query is
                // rewritten, because "goog" looks like a typo only to a search that cannot see
                // providers. The re-render below replaces this pass the moment the file lands.
                if (!_providersLoaded) {
                    loadProvidersOnce().then(() => {
                        // the dropdown is still open on the same query: replace the pass that ran
                        // without the directory. (Not gated on focus: the box can hold the value
                        // while focus sits elsewhere, and then the pass would never be replaced.)
                        if (!dropdown.hidden && input.value === rawVal) renderDropdown(rawVal);
                    });
                }
                const providerRes = searchProviders(_providersCache, q);
                /* What the box found without correcting anything. searchWithSuggestion already
                   substitutes the corrected list into .items, so it cannot be asked this question:
                   asking it made every query look like it had a direct hit, which is how "goog"
                   kept returning "good"'s courses. */
                const courseDirect = window.HYT_SEARCH.searchAndRank(courses, q);
                const oppDirect = window.HYT_SEARCH.searchAndRank(opps, q);
                const jobDirect = window.HYT_SEARCH.searchAndRank(jobs, q);
                const hasDirectHit = courseDirect.length > 0 || oppDirect.length > 0 || jobDirect.length > 0 || providerRes.length > 0;
                /* A correction may only rewrite a query that found nothing. "goog" is not a typo
                   for "good" - it is the first four letters of a provider - and the box used to
                   say so and search "good" instead, which silently changed the reader's question. */
                const suggestion = (_providersLoaded && !hasDirectHit)
                    ? (window.HYT_SEARCH.suggestCorrection(q, courses) || window.HYT_SEARCH.suggestCorrection(q, opps))
                    : null;
                /* The box's Courses number is the results page's Courses number, because both are
                   `items.length` of this one answer (HYT_SEARCH.courseAnswer, near the top of this
                   file). The box used to count its own search while the page counted its own list,
                   and a query that named a provider was answered with 0 here and that provider's
                   courses there. */
                const providerOnly = providerRes.length > 0 && courseDirect.length === 0;
                if (providerOnly && !_identityVariants) {
                    /* the identity map is what makes a company's rows one set rather than a name and
                       its variants; the pass that ran without it is replaced when it lands, the same
                       way the provider index replaces its own first pass */
                    loadIdentityOnce().then(() => {
                        if (!dropdown.hidden && input.value === rawVal) renderDropdown(rawVal);
                    });
                }
                const courseAnswer = window.HYT_SEARCH.courseAnswer(courses, q, {
                    providers: providerRes,
                    variants: _identityVariants,
                    suggestion
                });
                const courseRes = { items: courseAnswer.items };
                const oppRes = suggestion
                    ? { items: window.HYT_SEARCH.searchAndRank(opps, suggestion) }
                    : { items: oppDirect };
                const jobRes = suggestion
                    ? { items: window.HYT_SEARCH.searchAndRank(jobs, suggestion) }
                    : { items: jobDirect };

                let html = '';
                if (q.length >= 2 && peopleToken()) {
                    html += '<div id="hyt-sd-people"></div>';
                }
                if (providerRes.length > 0) {
                    html += `<div class="hyt-sd-section-label">Providers (${providerRes.length})</div>`;
                    html += providerRes.slice(0, 3).map((p, i) => {
                        const n = Number(p.course_count) || 0;
                        const row = `
                        <a class="hyt-sd-item" href="${prefix}pages/provider.html?id=${encodeURIComponent(p.slug)}">
                            <span class="hyt-sd-badge is-provider">PROVIDER</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(p.name)}</strong>
                                <small>${n.toLocaleString()} ${n === 1 ? 'course' : 'courses'} in the catalog</small>
                            </span>
                        </a>`;
                        /* The count alone is a promise; three of the courses keep it. Only under the
                           first row: three per provider would bury the courses section the query
                           did not ask about. */
                        if (i > 0) return row;
                        const own = CatalogStore.getAllCourses()
                            .filter(c => String(c.provider || '').trim().toLowerCase() === String(p.name || '').trim().toLowerCase())
                            .slice(0, 3);
                        return row + own.map(c => `
                        <a class="hyt-sd-item hyt-sd-item--under" href="${prefix}pages/details.html?type=course&id=${encodeURIComponent(c.id)}">
                            <span class="hyt-sd-badge is-course">${recordKindWord(c, { isCourse: true }).toUpperCase()}</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(c.title)}</strong>
                            </span>
                        </a>`).join('');
                    }).join('');
                }
                if (suggestion) {
                    html += `
                        <div class="hyt-sd-typo-bar">
                            <span>Did you mean:</span>
                            <button type="button" class="hyt-did-you-mean-chip" data-sd-apply="${escapeHtml(suggestion)}">${escapeHtml(suggestion)}</button>
                        </div>
                    `;
                }

                /* The board a reader is on decides which kind leads. On the internships board the
                   box used to answer a query about internships with three courses first, because the
                   sections were appended in a fixed order - providers, courses, internships - and
                   nothing looked at the page. A page that says which kind it is about passes
                   `primary` at mount; every other page keeps the order it had. */
                let courseBlock = '';
                let oppBlock = '';
                let jobBlock = '';
                /* Three or four kinds of row at three or four rows each is more than a phone shows
                   under a field with the keyboard up, so as soon as a third kind has a hit each list
                   shows two rows and the panel fits without scrolling. The See-all row stays last,
                   pinned, and reachable even when it does scroll. */
                const sections = [providerRes.length > 0, courseRes.items.length > 0, oppRes.items.length > 0, jobRes.items.length > 0].filter(Boolean).length;
                const room = Math.min(440, Math.max(180, Math.round(((window.visualViewport ? window.visualViewport.height : window.innerHeight) - input.getBoundingClientRect().bottom - 20))));
                const rowsFor = (normal) => {
                    if (sections >= 3) return Math.min(normal, room >= 400 ? 2 : 1);
                    return room >= 340 ? normal : Math.min(normal, 2);
                };
                if (courseRes.items.length > 0) {
                    courseBlock += `<div class="hyt-sd-section-label">Courses (${courseRes.items.length})</div>`;
                    courseBlock += courseRes.items.slice(0, rowsFor(4)).map(c => `
                        <a class="hyt-sd-item" href="${prefix}pages/details.html?type=course&id=${encodeURIComponent(c.id)}">
                            <span class="hyt-sd-badge is-course">${recordKindWord(c, { isCourse: true }).toUpperCase()}</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(c.title)}</strong>
                                <small>${escapeHtml(c.provider || c.platform || '')}</small>
                            </span>
                        </a>
                    `).join('');
                }

                if (oppRes.items.length > 0) {
                    oppBlock += `<div class="hyt-sd-section-label">Internships (${oppRes.items.length})</div>`;
                    oppBlock += oppRes.items.slice(0, rowsFor(3)).map(o => `
                        <a class="hyt-sd-item" href="${prefix}pages/details.html?type=internship&id=${encodeURIComponent(o.id)}">
                            <span class="hyt-sd-badge is-opp">INTERN</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(o.title || o.titleEn)}</strong>
                                <small>${escapeHtml(o.orgName || o.orgNameEn || '')}</small>
                            </span>
                        </a>
                    `).join('');
                }

                if (jobRes.items.length > 0) {
                    jobBlock += `<div class="hyt-sd-section-label">Jobs (${jobRes.items.length})</div>`;
                    jobBlock += jobRes.items.slice(0, rowsFor(3)).map(j => `
                        <a class="hyt-sd-item" href="${prefix}pages/details.html?type=job&id=${encodeURIComponent(j.id)}">
                            <span class="hyt-sd-badge is-job">JOB</span>
                            <span class="hyt-sd-item-text">
                                <strong>${escapeHtml(j.title)}</strong>
                                <small>${escapeHtml(j.company || '')}</small>
                            </span>
                        </a>
                    `).join('');
                }

                /* Which kind leads is the page's own answer, not the order the sources happen to be
                   merged in: the internships board leads with internships, the jobs board with jobs,
                   and every other page keeps courses first. This is #1911's rule - the board decides
                   which kind leads - carried through a third kind instead of a second: the line it
                   shipped (`options.primary === 'internships' ? oppBlock + courseBlock : courseBlock
                   + oppBlock`) is the same decision expressed for two blocks, and the table below
                   says exactly that for internships and courses before it adds jobs after them. */
                const primary = options.primary === 'internships' ? ['internships', 'courses', 'jobs']
                    : options.primary === 'jobs' ? ['jobs', 'courses', 'internships']
                    : ['courses', 'internships', 'jobs'];
                const blocks = { courses: courseBlock, internships: oppBlock, jobs: jobBlock };
                html += primary.map(k => blocks[k]).join('');

                const wantsArabic = ARABIC_SCRIPT.test(q);
                /* Jobs count as a hit: the Arabic catalogue row is offered when the box found
                   nothing, and a query that only matched a job is not nothing. */
                const matchedNothing = courseRes.items.length === 0 && oppRes.items.length === 0 && jobRes.items.length === 0;
                if (!html) {
                    html = `<div class="hyt-sd-empty">No matches for "${escapeHtml(q)}". Press Enter to search all records.</div>`;
                }
                if (wantsArabic || matchedNothing) {
                    // the Arabic query is carried through so the reader lands on their results, not
                    // on 1,757 rows they then have to search again; an English query that matched
                    // nothing here is not carried, because it would open an empty Arabic list
                    html += `
                        <a class="hyt-sd-item hyt-sd-arabic-catalogue" data-arabic-catalogue="1" href="${prefix}pages/courses.html?catalog=ar${wantsArabic ? `&q=${encodeURIComponent(q)}` : ''}">
                            <span class="hyt-sd-badge">AR</span>
                            <span class="hyt-sd-item-text">
                                <strong>Arabic-language catalogue</strong>
                                <small><span data-arabic-total></span>Its own catalogue, from Arabic-first providers, not counted above</small>
                            </span>
                        </a>
                    `;
                }
                /* The rows scroll; the See-all row does not. It used to be the last thing inside
                   the scrolling panel, so on a phone with the keyboard up it sat under the last row
                   and was reachable only by scrolling a list the reader had no reason to think
                   scrolled. Two boxes: one that scrolls, one that is always there. */
                /* The line at the bottom offers the reader's own search, so it carries the words
                   they typed. It used to carry the correction instead, which meant a box that read
                   "mariam" offered "See all results for martial" - the correction is offered on the
                   chip above, where it is a suggestion, not quietly swapped in as the question. */
                const footerHtml = `
                    <a class="hyt-sd-footer-link" href="${searchPageUrl}?q=${encodeURIComponent(q)}">
                        See all results for "${escapeHtml(q)}" →
                    </a>
                `;

                dropdown.innerHTML = '<div class="hyt-sd-scroll">' + html + '</div>' + footerHtml;
                const arabicSlot = dropdown.querySelector('[data-arabic-total]');
                if (arabicSlot) {
                    arabicCatalogueTotal().then(n => {
                        // the dropdown may have been re-rendered for another keystroke meanwhile
                        if (n && arabicSlot.isConnected && dropdown.contains(arabicSlot)) {
                            arabicSlot.textContent = n.toLocaleString() + ' courses \u00b7 ';
                        }
                    });
                }
                openDropdown();
                renderPeople(dropdown, q);
            };

            mountMobileSearchToggle(input, dropdown);

            /* A page that renders internships or jobs does not need the 10,520-course catalogue to
               answer its own search, and pulling it into a board that will never draw a course is
               how a phone-width board ended up holding an order of magnitude more data than it can
               show. Pages whose dropdown does search courses leave this on (the default); a board
               page passes hydrateOnFocus: false and its dropdown offers what the page has. */
            const hydrateOnFocus = options.hydrateOnFocus !== false;
            input.addEventListener('focus', () => {
                renderDropdown(input.value);
                if (hydrateOnFocus && _coursesCache.length <= VERIFIED_CORE_SEED.length) {
                    CatalogStore.syncCatalog().then(() => {
                        if (document.activeElement === input) renderDropdown(input.value);
                    }).catch(() => {});
                }
            });
            input.addEventListener('input', () => {
                renderDropdown(input.value);
                if (typeof options.onInput === 'function') {
                    options.onInput(input.value);
                }
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const q = input.value.trim();
                    if (q) this.saveRecent(q);
                    closeDropdown();
                    if (typeof options.onSubmit === 'function') {
                        options.onSubmit(q);
                    } else {
                        this.goToResults(q);
                    }
                } else if (e.key === 'Escape') {
                    closeDropdown();
                    input.blur();
                }
            });

            dropdown.addEventListener('mousedown', (e) => {
                e.preventDefault();
            });

            dropdown.addEventListener('click', (e) => {
                const clearBtn = e.target.closest('[data-sd-clear]');
                if (clearBtn) {
                    this.clearRecent();
                    renderDropdown('');
                    return;
                }
                const removeBtn = e.target.closest('[data-sd-remove]');
                if (removeBtn) {
                    this.removeRecent(removeBtn.getAttribute('data-sd-remove'));
                    renderDropdown('');
                    return;
                }
                const applyBtn = e.target.closest('[data-sd-apply]');
                if (applyBtn) {
                    const corrected = applyBtn.getAttribute('data-sd-apply') || '';
                    input.value = corrected;
                    this.saveRecent(corrected);
                    renderDropdown(corrected);
                    if (typeof options.onInput === 'function') options.onInput(corrected);
                    return;
                }
                const row = e.target.closest('[data-sd-term]');
                if (row) {
                    const term = row.getAttribute('data-sd-term') || '';
                    input.value = term;
                    this.saveRecent(term);
                    closeDropdown();
                    if (typeof options.onSubmit === 'function') {
                        options.onSubmit(term);
                    } else {
                        window.HYT_NAV.go(`${searchPageUrl}?q=${encodeURIComponent(term)}`);
                    }
                }
            });

            document.addEventListener('click', (e) => {
                if (wrap && !wrap.contains(e.target)) {
                    closeDropdown();
                }
            });

            document.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                    e.preventDefault();
                    input.focus();
                    renderDropdown(input.value);
                }
            });

            // Below the nav breakpoint the header control measures 0x0, which left a phone with no
            // search at all on pages that have no filter of their own. Mirror the same field into
            // the mobile drawer with the same options, so Enter does there exactly what it does
            // above: filter in place on jobs and providers, go to search.html everywhere else.
            const mirrorIntoDrawer = () => {
                if (options.hytMobileMirror || !wrap || wrap.getBoundingClientRect().width > 0) return;
                if (document.querySelector('.hyt-drawer-search')) return;
                const drawer = document.getElementById('hyt-mobile-drawer') || document.querySelector('.mobile-drawer');
                if (!drawer) return;
                const row = document.createElement('div');
                row.className = 'hyt-topbar-search-wrap hyt-drawer-search';
                row.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="opacity:0.65;flex-shrink:0;" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>'
                    + '<input id="hyt-drawer-search-input" type="search" placeholder="Search" autocomplete="off" aria-label="' + (input.getAttribute('aria-label') || 'Search') + '">'
                    + '<div id="hyt-drawer-search-dropdown" class="hyt-search-dropdown" hidden></div>';
                drawer.insertBefore(row, drawer.firstChild);
                this.mount(Object.assign({}, options, {
                    inputId: 'hyt-drawer-search-input',
                    dropdownId: 'hyt-drawer-search-dropdown',
                    hytMobileMirror: true
                }));
            };
            if (!options.hytMobileMirror) {
                mirrorIntoDrawer();
                document.addEventListener('DOMContentLoaded', mirrorIntoDrawer, { once: true });
                window.addEventListener('load', mirrorIntoDrawer, { once: true });
            }
        }
    };

    /*
     * A row whose link has no path - https://careers.vodafone.com/ - does not open that posting; it
     * opens the organization's own site. "Apply Now" then promises an application form that is not
     * there. Six opportunity rows are like this: three are programme-level (NTI, ITI, Mahara-Tech)
     * and three are employer careers portals (Vodafone, Creativa, Fawry), so the label is one phrase
     * that fits a government portal and a careers site alike rather than a word invented per row.
     */
    function isSiteRoot(url) {
        return /^https?:\/\/[^/]+\/?$/i.test(String(url || ''));
    }

    /*
     * What the opportunity card's button says has to match where it goes. The rule lives in
     * opportunity-label.js so it can be tested as a table of URLs; this falls back to the old
     * two-way choice if that file is not on the page.
     */
    /*
     * A course row whose target is a login or enrolment gate must not promise the action: 82
     * MaharaTech rows point at a generic /login/index.php because every per-course page sits
     * behind enrolment, and "Enroll Free" there promises a tap that lands on a login form with no
     * course attached. The gate check comes first; the link target itself is unchanged.
     */
    /* A card's CTA is ONE element whose label is chosen at render time, so the colour has to be
       chosen in the same place: a label that names a commit - Enrol, Apply - takes the action colour,
       and a label that only navigates - View course, View project, Visit their site - takes the
       brand. The owner's brief of 12 Dec: red belongs on the important buttons, apply and enrol.

       No course card commits any more: the button is an anchor that opens the provider's page, so
       the label is "View course" and the card takes the brand. The one label left that starts with
       an action word is the job card's "Apply on the employer's site", which names the application
       the reader is going there to make, and it keeps the action colour. */
    /* The one place a card's primary words are decided, by kind. Every surface that draws a card
       passes the kind, so "the same card" and "the same words" cannot come apart again. */
    /* 23 December: the words are built from the kind AND where the link goes. The label used to be
       built from the kind alone, so a control whose href was the record's own page said "View the
       internship" - a destination the reader is not taken to - and the link-label spec caught it on
       opp-nvidia-2027, a posting whose record carries a usable employer address. The destination is
       the record (his decision of 22 December, in the comment at the call site), so the label says
       so; a card whose control really does leave the site gets the visit wording for its kind. */
    function primaryLabelFor(kind, destination) {
        const where = String(destination || '');
        const offSite = /^https?:\/\//i.test(where);
        if (!offSite) return 'View details \u2192';
        if (kind === 'course') return 'Visit the course \u2197';
        if (kind === 'job') return 'Visit the job \u2197';
        return 'Visit the internship \u2197';
    }

    function commitClass(label) {
        return /^\s*(enrol|enroll|apply)\b/i.test(String(label || '')) ? ' btn-commit' : '';
    }

    function courseActionLabel(item, url) {
        if (window.HYT_OPP_LABEL && typeof window.HYT_OPP_LABEL.courseLabelFor === 'function') {
            return window.HYT_OPP_LABEL.courseLabelFor(item, url);
        }
        // the same rule as opportunity-label.js, for a page that did not load it: a card's button
        // opens a page, so it says so, whatever the row's price is
        if (item.type === 'Guided Project') return 'View project →';
        return 'View the course →';
    }

    function opportunityLabel(item, url) {
        if (window.HYT_OPP_LABEL && typeof window.HYT_OPP_LABEL.labelFor === 'function') {
            return window.HYT_OPP_LABEL.labelFor(item, url);
        }
        return isSiteRoot(url) ? 'Visit their site →' : 'Apply Now →';
    }

    /*
     * A description cut to a character budget without cutting a word. The word boundary wins when it
     * leaves at least two thirds of the budget; below that the last sentence end inside the budget is
     * used, and only when neither is close enough does the cut land on the budget itself. The jobs
     * page, its approved-post cards and the for-you cards all print these, and each of them used to
     * slice at the budget, which is how "centu" and "execu" reached the cards.
     */
    function clipText(text, max) {
        const raw = String(text == null ? '' : text).trim();
        if (!max || raw.length <= max) return raw;
        const cut = raw.slice(0, max);
        let sp = -1;
        for (let i = cut.length - 1; i >= 0; i -= 1) {
            if (/\s/.test(cut[i])) { sp = i; break; }
        }
        const floor = max * 2 / 3;
        if (sp > floor) return cut.slice(0, sp).trim();
        const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
        if (sentence > floor) return cut.slice(0, sentence + 1).trim();
        return cut.trim();
    }

    /* One place that paints every bookmark for one item, so the scheduled unsave and the
       immediate save cannot drift apart. */
    function paintFavButtons(type, id, added, btn) {

        const card = btn && btn.closest('.hyt-3d-card');
        const scope = card || document;
        const safeId = (window.CSS && typeof window.CSS.escape === 'function') ? window.CSS.escape(id) : String(id).replace(/"/g, '\\"');
        scope.querySelectorAll(`.hyt-fav-toggle[data-fav-id="${safeId}"]`).forEach((b) => {
            b.classList.toggle('active', added);
            // The class is only paint. A toggle button has to say which state it is in,
            // or a screen reader reads the same "Save to Favorites" whether it is saved.
            b.setAttribute('aria-pressed', added ? 'true' : 'false');
            b.title = added ? 'Saved to Favorites' : 'Save to Favorites';
            b.setAttribute('aria-label', added ? 'Saved in Favorites' : 'Save to Favorites');
            const label = b.querySelector('.hyt-fav-toggle-label');
            if (label) label.textContent = added ? 'Saved' : 'Save';
            const svg = b.querySelector('svg');
            if (svg) svg.setAttribute('fill', added ? 'currentColor' : 'none');
        });
        if (added && card) {
            const startAngle = Number(card.dataset.flipAngle || 0);
            card.classList.add('is-gold-celebration');
            setCardAngle(card, startAngle + 180);
            window.setTimeout(() => {
                setCardAngle(card, startAngle);
                window.setTimeout(() => {
                card.classList.remove('is-gold-celebration');
                }, 520);
            }, 1100);
        }
    }

    /* How long an unsave waits to see whether a second press is coming. Long enough to catch a
       double tap (the OS double-click threshold is about 500ms, and two taps from one hand are
       closer than that), short enough that a deliberate press still feels like a press. */
    var FAV_UNSAVE_DELAY_MS = 300;
    var favPendingUnsave = Object.create(null);

    /* ── the cards that were drawn before their pictures arrived ────────────────────────────────
       js/card-images.js carries the picture for every record and is loaded off the parser path on
       the catalogue page. A card drawn before it lands has data-cover-art="none" and an empty
       cover band: no plate, no photograph, nothing where the picture goes. This pass draws those
       cards again now that the map is here - the whole card, through the same renderer, so the
       result is the card the reader would have got if the map had been first. A card that is
       already complete (or that the map has nothing for) is left exactly as it is.

       The DOM observer above re-runs the measuring passes (cover marks, band heights, logo shapes)
       on the elements this replaces, so nothing else has to be called here. */
    function repaintCardCovers() {
        if (!window.HYT_CARD_IMAGES) return 0;
        const cards = Array.from(document.querySelectorAll('.hyt-unified-card[data-cover-art="none"]'));
        let redrawn = 0;
        cards.forEach((card) => {
            const kind = card.getAttribute('data-kind') || 'course';
            const id = card.getAttribute('data-id') || '';
            const drawn = DRAWN.get(kind + ':' + id) || DRAWN.get('course:' + id) || DRAWN.get('internship:' + id);
            if (!drawn || !id) return;
            /* A card that already has a picture in its band is finished: it was drawn after the map
               arrived, or its record carries a thumbnail of its own. Only an empty band is redrawn. */
            if (card.querySelector('.hyt-card-thumb')) return;
            /* Ask the map the same question the renderer asks. A record it has nothing for keeps
               the card it already has: a redraw that changes nothing is a reflow for no reason. */
            if (!cardArt(drawn.kind === 'course' || drawn.kind === undefined ? 'course' : 'internship', id)) return;
            const holder = document.createElement('div');
            holder.innerHTML = renderUnifiedCard(drawn.item, drawn.kind, drawn.opts || {});
            const fresh = holder.firstElementChild;
            if (!fresh) return;
            card.replaceWith(fresh);
            redrawn += 1;
        });
        return redrawn;
    }
    if (typeof document !== 'undefined') {
        /* The loader in frontend/pages/courses.html announces the map; the map itself is also
           checked when a page asks, because a cached copy can arrive before this file ran. */
        document.addEventListener('hyt:card-images', () => { repaintCardCovers(); });
    }

    /* One binding for the page, however many times the cards re-render. */
    let hoverFlipBound = false;
    window.HYT_CARDS = {
        courseCredit,
        formatCountdown,
        startLiveTimers,
        renderUnifiedCard,
        /* The item a card was last drawn from, by kind and id. The Saved page draws its cards from
           the save's own row when the catalogue has not answered for the id, and a panel redraw then
           put the stub back on a card that already held its record: measured at 1440, the about went
           empty on all four saved cards at 4.7s and came back 270ms later. A redraw asks here first,
           so a card that has finished drawing is drawn again from what it finished as. */
        drawnCardItem(kind, id) {
            const held = DRAWN.get(String(kind) + ':' + String(id));
            return held && held.item ? held.item : null;
        },
        repaintCardCovers,
        opportunityImage,
        recordedRegion,
        jobIdentity,
        usableJob,
        // the job card opens on the employer's mark too, so the mark builder is shared
        renderLogoBox,
        bind3DInteractions,
        renderNumberedPagination(pagEl, total, currentPage, pageSize, onPageFnName) {
            if (!pagEl) return;
            const totalPages = Math.max(1, Math.ceil(total / pageSize));
            if (totalPages <= 1) { pagEl.innerHTML = ''; return; }
            const pages = [];
            for (let i = 1; i <= totalPages; i++) {
                if (i === 1 || i === totalPages || Math.abs(i - currentPage) <= 1) pages.push(i);
                else if (pages[pages.length - 1] !== '...') pages.push('...');
            }
            const start = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
            const end = Math.min(total, currentPage * pageSize);
            pagEl.innerHTML = `
                <div class="hyt-pagination-bar" style="width:100%;">
                    <span class="hyt-page-info">Showing ${start}–${end} of ${fmtCount(total)} records</span>
                    <div class="hyt-page-btns" role="group" aria-label="Pages">
                        <button type="button" class="hyt-page-btn" aria-label="Previous page" ${currentPage <= 1 ? 'disabled' : ''} onclick="${onPageFnName}(${currentPage - 1}); window.scrollTo({top:0,behavior:'smooth'})">&lt;</button>
                        ${pages.map(p => p === '...'
                            ? `<span class="hyt-page-ellipsis">…</span>`
                            : `<button type="button" class="hyt-page-btn ${p === currentPage ? 'active' : ''}"${p === currentPage ? ' aria-current="page"' : ''} aria-label="Page ${p}" onclick="${onPageFnName}(${p}); window.scrollTo({top:0,behavior:'smooth'})">${p}</button>`
                        ).join('')}
                        <button type="button" class="hyt-page-btn" aria-label="Next page" ${currentPage >= totalPages ? 'disabled' : ''} onclick="${onPageFnName}(${currentPage + 1}); window.scrollTo({top:0,behavior:'smooth'})">&gt;</button>
                    </div>
                </div>
            `;
        },
        /* One entry per item, not per button: the same course has a bookmark on the front and on
           the back of its card, and a double press that lands on both is still one gesture. */
        /* 28 December, 19:56: the (i) is a link to the record again, so the back needs its own way
           in. On a device with a pointer the card turns over when the pointer arrives and turns back
           when it leaves; on touch the existing press on the card body turns it, and a press that
           landed on a control still answers that control. */
        bindHoverFlip() {
            if (!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches)) return;
            if (hoverFlipBound) return;
            hoverFlipBound = true;
            const cardOf = (target) => (target instanceof Element ? target.closest('.hyt-3d-card') : null);
            const left = (card, related) => !card || (related instanceof Node && card.contains(related));
            /* The pointer turns the card when it arrives over the card's own body - not when it
               arrives over a control. A control that is only reachable after the card turns away
               under the pointer is a control nobody can press: measured, hovering the title link
               turned the card and left the link behind the turned face. */
            const overControl = (target) => !!(target instanceof Element && target.closest('a, button, input, select, textarea, label, summary, [role="button"]'));
            document.addEventListener('pointerover', (e) => {
                const card = cardOf(e.target);
                if (left(card, e.relatedTarget)) return;
                if (overControl(e.target)) return;
                if (card.classList.contains('is-gold-celebration') || card.classList.contains('is-showing-all')) return;
                hydrateBackProse(card);
                if (!card.classList.contains('is-flipped')) { card.setAttribute('data-hover-flipped', '1'); setCardAngle(card, 180); }
            }, true);
            document.addEventListener('pointerout', (e) => {
                const card = cardOf(e.target);
                if (left(card, e.relatedTarget)) return;
                if (overControl(e.target)) return;
                if (card.classList.contains('is-flipped')) { card.removeAttribute('data-hover-flipped'); setCardAngle(card, 0); }
            }, true);
        },
        toggleFlip(el) {
            const card = el && el.closest('.hyt-3d-card');
            if (!card || card.classList.contains('is-gold-celebration')) return;
            hydrateBackProse(card);
            // The class is the truth, not the stored angle: if the two ever drifted apart the
            // card would spin a half turn and settle back, which is what a stuck flip looks like.
            const turned = card.classList.contains('is-flipped');
            setCardAngle(card, turned ? 0 : 180);
            /* The Show-all control is decided when the back first has a layout to measure, which is
               this moment and not the render: before the turn the blocks have no box to compare. */
            /* 28 December: the About paragraph carries its own Details control now, and it is
               decided the moment the back has a box to measure. */
            window.setTimeout(() => { markBackDetails(card); }, 0);
        },
        toggleBackAbout(el) { toggleBackAbout(el); },
        showAllBack(el) {
            /* The job card's pattern, on the course card: the one card grows, the row does not move.
               Measured before this was written: a course back needed 179 of blocks in a 133 box and
               the overflow was hidden, so 46px of prose sat where no reader could reach it. */
            const card = el && el.closest ? el.closest('.hyt-3d-card') : null;
            if (!card) return;
            const blocks = card.querySelector('.hyt-back-blocks');
            if (!blocks) return;
            const open = card.classList.toggle('is-showing-all');
            el.setAttribute('aria-expanded', open ? 'true' : 'false');
            el.textContent = open ? 'Show less' : 'Show all';
            if (open) {
                card.dataset.baseH = card.style.height || '';
                const extra = Math.max(0, blocks.scrollHeight - blocks.clientHeight);
                card.style.height = (Math.round(card.getBoundingClientRect().height) + extra + 10) + 'px';
            } else {
                card.style.height = card.dataset.baseH || '';
            }
        },
        handleFavToggle(type, id, btn) {
            /* A double press is one gesture, and on a SAVED item it must not destroy the save.
             *
             * Measured before this: a presenter double-tapping a saved bookmark ended with the
             * course unsaved - the first tap is a legitimate unsave, so blocking only the second
             * tap still loses the save. What a hand does by accident cannot be told apart from
             * what it means, so the destructive direction waits a beat: an unsave is scheduled
             * 300ms out and a second press inside that window cancels it, leaving the item exactly
             * as it was. Saving is immediate - a stray second tap on an unsaved item can only
             * re-confirm a save the person wanted - and a person who means to unsave presses once
             * and it happens, 300ms later.
             */
            const pressKey = type + ':' + id;
            const pending = favPendingUnsave[pressKey];
            if (pending) {
                window.clearTimeout(pending);
                delete favPendingUnsave[pressKey];
                return;
            }
            /* PAINT ON THE WRITE, NOT ON THE PRESS. Both directions go through the same rule: if
               the save has to reach the account, the control waits for the account, and a refusal
               leaves the star exactly as it was while the notice says why. Only a write that needed
               nobody's answer - the signed-out mirror - paints at once, because there the write is
               already done. */
            const paintWhenSettled = (state) => {
                const pending = CatalogStore.pendingSave;
                if (pending && typeof pending.then === 'function') {
                    pending.then((confirmed) => paintFavButtons(type, id, confirmed, btn), () => {});
                    return;
                }
                paintFavButtons(type, id, state, btn);
            };
            if (CatalogStore.isFavorite(type, id)) {
                favPendingUnsave[pressKey] = window.setTimeout(() => {
                    delete favPendingUnsave[pressKey];
                    const removed = CatalogStore.toggleFavorite(type, id);
                    if (removed === null) return;
                    paintWhenSettled(removed);
                }, FAV_UNSAVE_DELAY_MS);
                return;
            }
            const added = CatalogStore.toggleFavorite(type, id);
            // null: the API is off, the helper already said so, and nothing was saved
            if (added === null) return;
            paintWhenSettled(added);
        }
    };
    try { window.HYT_CARDS.bindHoverFlip(); } catch (e) {}

    // Global Follow System (Students <-> Employers & Providers) + Topbar Notifications Bell
    const FOLLOWS_KEY = 'hyt_follows_v1';
    const NOTIFS_KEY = 'hyt_notifications_v1';

    /* The follow button used to paint itself "Following" and then post a request the server
       refused: no Authorization header, and `target` where the route reads `targetId`. The catch
       threw the refusal away, so the label said followed while nothing was followed. The account
       is the record now. A signed-in follow waits for the server and only then changes the button;
       a refusal puts the button back and says what the server said; a visitor with no session is
       invited to sign in instead of firing a request that cannot succeed. */
    function followToken() {
        try {
            if (window.HYT_API && typeof window.HYT_API.getToken === 'function') {
                const t = window.HYT_API.getToken();
                if (t) return t;
            }
            return window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
        } catch (e) {
            return '';
        }
    }

    function followApiBase() {
        return String(window.HYT_API_BASE || '/api/v1').replace(/\/+$/, '');
    }

    function followEmail() {
        const user = getCurrentUser();
        return (user && user.email ? user.email : '').toLowerCase();
    }

    /* One line, in the page, about the follow that just happened or did not. */
    function followSay(text, action) {
        if (!document || !document.body) return;
        let box = document.getElementById('hyt-follow-say');
        if (!box) {
            box = document.createElement('div');
            box.id = 'hyt-follow-say';
            box.setAttribute('role', 'status');
            box.style.cssText = 'position:fixed;left:50%;bottom:1.4rem;transform:translateX(-50%);z-index:9500;' +
                'width:max-content;max-width:min(420px,calc(100vw - 2rem));box-sizing:border-box;padding:.75rem 1rem;border-radius:12px;background:var(--neutral-900);color:var(--neutral-50);' +
                'font-size:.9rem;line-height:1.45;box-shadow:var(--shadow-lg);';
            document.body.appendChild(box);
        }
        box.textContent = text;
        if (action && action.href) {
            const a = document.createElement('a');
            a.href = action.href;
            a.textContent = ' ' + action.label;
            a.style.cssText = 'color:var(--brand-300);font-weight:700;text-decoration:underline;';
            box.appendChild(a);
        }
        window.clearTimeout(followSay.timer);
        followSay.timer = window.setTimeout(() => { if (box.parentElement) box.remove(); }, 9000);
    }

    var PENDING_FOLLOW_KEY = 'hyt_pending_follow';
    function rememberPendingFollow(target, type) {
        try { window.sessionStorage.setItem(PENDING_FOLLOW_KEY, JSON.stringify({ target: target, type: type || 'provider', at: Date.now() })); } catch (e) {}
    }
    function readPendingFollow() {
        try {
            var raw = window.sessionStorage.getItem(PENDING_FOLLOW_KEY);
            if (!raw) return null;
            var v = JSON.parse(raw);
            if (!v || !v.target) return null;
            /* a press older than this tab's session is not an intent any more */
            if (v.at && (Date.now() - v.at) > 30 * 60 * 1000) return null;
            return v;
        } catch (e) { return null; }
    }
    function clearPendingFollow() {
        try { window.sessionStorage.removeItem(PENDING_FOLLOW_KEY); } catch (e) {}
    }

    function followSignInHref() {
        const here = window.location.pathname.split('/').pop() + window.location.search + window.location.hash;
        const prefix = window.location.pathname.indexOf('/pages/') >= 0 ? '' : 'pages/';
        const url = prefix + 'auth.html?error=login_required&redirect=' + encodeURIComponent(here || 'student.html');
        return (window.HYT_NAV && typeof window.HYT_NAV.withApiBase === 'function') ? window.HYT_NAV.withApiBase(url) : url;
    }

    /* The same name, compared the same way on both sides. A company follow stores the employer's
       display name and a slug derived from it, and a row written before the API carried the name
       back answered with the slug alone - so "Note Org" and "note-org" are the same follow here,
       which is the comparison the button needs and the one an exact match was failing. */
    function followKey(value) {
        return String(value == null ? '' : value).toLowerCase().replace(/[^a-z0-9]+/g, '');
    }

    window.HYT_FOLLOWS = {
        getAll() {
            return safeReadJson(getUserScopedKey(FOLLOWS_KEY), []);
        },
        /* The shape a follow has on either data layer: the full API names the provider, the lite
           one keeps the name it was given. */
        fromRow(row) {
            /* The name is the first field that holds a name. A row can carry the word "provider"
               where the entity's name belongs, and reading `target` first printed that word as the
               name of a company; a type word is never taken as a name here. */
            const TYPE_WORDS = /^(provider|providers|employer|employers|company|companies|organisation|organization|track|tracks)$/i;
            const named = [row.target, row.provider_name, row.name, row.targetName, row.title, row.track_slug]
                .find((v) => v != null && String(v).trim() && !TYPE_WORDS.test(String(v).trim()));
            const type = row.targetType || row.entity_type || 'provider';
            const person = type === 'person';
            const name = person ? (row.target || 'Person unavailable') : (named != null ? named : (row.targetId || ''));
            return { target: String(name || ''), targetType: String(type), serverId: row.id == null ? null : row.id,
                targetId: String(row.targetId || ''), available: !person || row.available !== false,
                providerSlug: row.provider_slug || (type === 'provider' ? row.targetId : '') || '',
                publishedCourses: Array.isArray(row.publishedCourses) ? row.publishedCourses : null };
        },
        /* Read the follows the account holds and make this browser's copy match them, so a reload
           (or another machine) shows the buttons the account already has. */
        sync() {
            const token = followToken();
            const email = followEmail();
            if (!token || !email) return Promise.resolve(false);
            const userName = (getCurrentUser() || {}).name || 'Student Explorer';
            return fetch(followApiBase() + '/follows', {
                headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
                credentials: 'omit'
            })
                .then((r) => (r.ok ? r.json() : null))
                .then((data) => {
                    if (!data || !Array.isArray(data.follows)) return false;
                    const rows = data.follows;
                    const list = this.getAll().filter(f => String(f.userEmail || '').toLowerCase() !== email);
                    rows.forEach((row) => {
                        const n = this.fromRow(row);
                        if (!n.target) return;
                        list.unshift({ userEmail: email, userName, ...n, at: row.created_at || row.createdAt || new Date().toISOString() });
                    });
                    safeWriteJson(getUserScopedKey(FOLLOWS_KEY), list);
                    this.repaint();
                    return true;
                })
                .catch(() => false);
        },
        repaint() {
            document.querySelectorAll('.hyt-follow-btn').forEach((b) => {
                const target = b.getAttribute('data-follow-target') || '';
                if (!target) return;
                const on = this.isFollowing(target, b.getAttribute('data-follow-type') || '');
                b.classList.toggle('is-following', on);
                b.textContent = on ? 'Following ✓' : '+ Follow';
            });
        },
        isFollowing(targetName, targetType) {
            // Following is account state: with no API there is no account to follow from.
            if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) return false;
            const t = followKey(targetName);
            if (!t) return false;
            const user = getCurrentUser();
            const email = (user && user.email ? user.email : 'guest').toLowerCase();
            return this.getAll().some(f => f.userEmail === email && this.matches(f, targetName, targetType));
        },
        matches(row, target, type) {
            if (type === 'person') return row.targetType === 'person' && String(row.targetId) === String(target);
            return row.targetType !== 'person' && followKey(row.target) === followKey(target);
        },
        getFollowersCount(targetName) {
            const t = String(targetName || '').trim().toLowerCase();
            if (!t) return this.getAll().length;
            return this.getAll().filter(f => f.target.toLowerCase() === t).length;
        },
        /* The POST: the lite route reads targetId and targetType, the full one reads entityType
           plus the provider's name or slug. Both are sent, so one button works on either layer. */
        sendFollow(clean, targetType) {
            const user = getCurrentUser() || {};
            const entityType = targetType === 'employer' || targetType === 'company' ? 'company' : targetType;
            const payload = {
                targetId: clean,
                targetType,
                type: targetType,
                target: clean,
                entityType,
                providerName: clean,
                userEmail: user.email || '',
                userName: user.name || ''
            };
            if (entityType === 'track') payload.trackSlug = clean;
            return fetch(followApiBase() + '/follows', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: 'Bearer ' + followToken() },
                credentials: 'omit',
                body: JSON.stringify(payload)
            }).then((r) => r.json().catch(() => null).then((data) => {
                if (r.ok) return (data && data.follow) || null;
                const err = new Error((data && (data.error || data.message)) || ('the server answered ' + r.status));
                err.status = r.status;
                throw err;
            }));
        },
        /* The DELETE: the full API names a follow by its row id, the lite one by its target. */
        sendUnfollow(clean, targetType) {
            const email = followEmail();
            const row = this.getAll().find(f => String(f.userEmail || '').toLowerCase() === email && this.matches(f, clean, targetType));
            const headers = { Accept: 'application/json', Authorization: 'Bearer ' + followToken() };
            const remove = (path) => fetch(followApiBase() + path, { method: 'DELETE', headers, credentials: 'omit' })
                .then((r) => {
                    if (r.ok) return true;
                    const err = new Error('the server answered ' + r.status);
                    err.status = r.status;
                    throw err;
                });
            const byTarget = () => remove('/follows/' + encodeURIComponent(targetType) + '/' + encodeURIComponent((row && row.targetId) || clean));
            if (row && row.serverId != null && String(row.serverId) !== '') {
                return remove('/follows/' + encodeURIComponent(row.serverId)).catch((err) => {
                    if (err && err.status === 404) return byTarget();
                    throw err;
                });
            }
            return byTarget();
        },
        toggle(targetName, targetType = 'provider', btn, displayName) {
            if (window.HYT_API_REQUIRED && window.HYT_API_REQUIRED.off()) {
                window.HYT_API_REQUIRED.say('Following');
                return false;
            }
            const clean = String(targetName || '').trim();
            if (!clean) return false;
            const name = displayName || (targetType === 'person' ? 'this person' : clean);
            /* No session: the press is kept, and the reader is signed in where they stand. The
               overlay is the same one every other control on the site opens; the follow is
               applied by finishPendingFollow once the session exists, so the press is not a
               prompt that throws the intent away. */
            if (!followToken()) {
                rememberPendingFollow(clean, targetType);
                const href = followSignInHref();
                if (window.HYT_AUTH_OVERLAY && typeof window.HYT_AUTH_OVERLAY.open === 'function') {
                    window.HYT_AUTH_OVERLAY.open(href, btn || null);
                } else {
                    followSay('Sign in to follow ' + name + '.', { href: href, label: 'Sign in' });
                }
                return false;
            }
            const following = this.isFollowing(clean, targetType);
            const paint = () => {
                if (!btn) return;
                btn.disabled = false;
                btn.setAttribute('aria-busy', 'false');
                const on = this.isFollowing(clean, targetType);
                btn.classList.toggle('is-following', on);
                btn.textContent = on ? 'Following ✓' : '+ Follow';
            };
            if (btn) {
                btn.disabled = true;
                btn.setAttribute('aria-busy', 'true');
                btn.textContent = 'Saving…';
            }
            const request = following ? this.sendUnfollow(clean, targetType) : this.sendFollow(clean, targetType);
            return request.then((row) => {
                const email = followEmail() || 'guest';
                const userName = (getCurrentUser() || {}).name || 'Student Explorer';
                const list = this.getAll();
                const idx = list.findIndex(f => String(f.userEmail || '').toLowerCase() === email && this.matches(f, clean, targetType));
                if (following) {
                    if (idx >= 0) list.splice(idx, 1);
                } else if (idx < 0) {
                    /* The row is written in the shape the account answered with, whatever the
                       target is. This spread fromRow only for a person, so every other follow
                       landed in this browser's copy with no publishedCourses and no provider slug:
                       the row the reader had just made could not be read back, and its courses
                       group said so in red until the page next read the whole list. */
                    const result = row ? this.fromRow(row) : {};
                    list.unshift({ userEmail: email, userName, target: name, targetType, serverId: row && row.id != null ? row.id : null, ...result, at: new Date().toISOString() });
                    if (targetType !== 'person' && window.HYT_NOTIFICATIONS) {
                        window.HYT_NOTIFICATIONS.push({
                            targetRole: 'student',
                            targetEmail: email,
                            title: `Following ${clean}`,
                            body: `You will receive alerts when ${clean} publishes new opportunities.`
                        });
                    }
                }
                safeWriteJson(getUserScopedKey(FOLLOWS_KEY), list);
                paint();
                this.repaint();
                if (window.HYT_FOLLOW_FEED && typeof window.HYT_FOLLOW_FEED.sync === 'function') {
                    window.setTimeout(() => { try { window.HYT_FOLLOW_FEED.sync(); } catch (e) {} }, 0);
                }
                followSay(following ? 'No longer following ' + clean + '.' : 'Following ' + clean + '.');
                return !following;
            }).catch((err) => {
                /* The button goes back to what the account actually holds, and the page says why. */
                paint();
                this.repaint();
                followSay((following ? 'Could not stop following ' : 'Could not follow ') + name + ': ' +
                    ((err && err.message) ? err.message : 'the server did not accept it'));
                return following;
            });
        }
    };

    /* The account holds the follows, so read them once the page has a session and keep the
       buttons in step with it. */
    (function () {
        const run = () => {
            try {
                if (!followToken() || !followEmail()) return;
                window.HYT_FOLLOWS.sync();
            } catch (e) {}
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
        else run();
        document.addEventListener('hyt:session-ready', run);
    })();

    var watchTimer = null;
    window.HYT_NOTIFICATIONS = {
        getAll() {
            return safeReadJson(getUserScopedKey(NOTIFS_KEY), []);
        },
        /* Rows an administrator sent from the console live on the server, not in this browser: the
           bell reads them back through GET /notifications, so they survive a refresh, a restart and a
           different machine. They fold into the same list as the follow-driven rows, keyed by their
           server id, so a second sync cannot duplicate them. */
        syncFromServer() {
            var token = '';
            try {
                token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
            } catch (e) { token = ''; }
            if (!token) return Promise.resolve(0);
            var base = (window.HYT_API_BASE || '/api/v1');
            var self = this;
            return fetch(base + '/notifications', { headers: { Authorization: 'Bearer ' + token }, credentials: 'omit' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (d) {
                    if (!d || !Array.isArray(d.notifications) || !d.notifications.length) return 0;
                    var list = self.getAll();
                    var known = new Set(list.map(function (n) { return n.serverId; }).filter(Boolean));
                    var added = 0;
                    var changed = 0;
                    d.notifications.forEach(function (row) {
                        var sid = 'srv-' + row.id;
                        /* A row this browser already holds still carries the account's answer. Read
                           on another device is read here: without this, the badge counted a
                           notification the account had already read, and the number meant "unread
                           in this browser" while it looked like "unread for the account". Only the
                           read flag is taken from the server; the local copy keeps the rest. */
                        if (known.has(sid)) {
                            var held = list.find(function (n) { return n.serverId === sid; });
                            if (held && !!held.read !== !!row.readAt) {
                                held.read = !!row.readAt;
                                changed += 1;
                            }
                            return;
                        }
                        known.add(sid);
                        list.push({
                            id: sid,
                            serverId: sid,
                            targetRole: '',
                            targetEmail: '',
                            targetOrg: '',
                            title: row.title || 'Update',
                            body: row.body || '',
                            /* The row's own destination, when the server set one: a report
                               notification has to open the thread it is about. */
                            link: row.link || '',
                            read: !!row.readAt,
                            createdAt: row.createdAt || new Date().toISOString()
                        });
                        added += 1;
                    });
                    if (added || changed) safeWriteJson(getUserScopedKey(NOTIFS_KEY), list.slice(0, 120));
                    self.refreshBadges();
                    return added + changed;
                })
                .catch(function () { return 0; });
        },
        /* A bell that only reads when a page loads is not a bell: a message that arrives while the
           reader is looking at another surface has to reach the badge without a reload. One read a
           minute while a signed-in session exists, and one when the window comes back into focus,
           which is when a reader who has been away expects the number to be current. A hidden tab
           does not read at all - the poll costs nothing while nobody is looking - and the timer is
           set once per page, not once per draw. */
        watch() {
            if (watchTimer || typeof window === 'undefined') return;
            var self = this;
            var tick = function () {
                if (typeof document !== 'undefined' && document.hidden) return;
                /* The static build has no server to answer: a request every minute there is a
                   request that cannot succeed, and that link is the one he demos from. */
                if (!window.HYT_API_CONFIG || !window.HYT_API_CONFIG.useServer) return;
                var token = '';
                try {
                    token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
                } catch (e) { token = ''; }
                if (!token) return;
                self.syncFromServer();
            };
            watchTimer = setInterval(tick, 60000);
            if (typeof window.addEventListener === 'function') {
                window.addEventListener('focus', tick);
                document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
            }
        },
        /* The list the panel draws, and the number the badge and the panel header both print.
           There used to be two answers: the badge counted every unread in the store and the header
           counted unread among the twelve the list showed, so a bell reading 2 could open onto one
           entry. One expression, used by both, cannot disagree with itself.
           The twelve-row cap is gone with it. It cut the list silently: with fifteen unread the
           panel said (12), listed twelve, and three notifications could not be read or cleared from
           anywhere, with nothing on the panel saying they existed. The list is the person's own
           notifications and the panel scrolls, so it lists all of them; the store already caps the
           stored list at 120. */
        /* The panel and its header count the same thing: what is waiting. A row leaves the list
           when it is read, so a header reading "Notifications (0)" can never sit above a row that
           is still there - which is what it did, because the count was unread while the list drew
           every row the account had ever received. Both halves read this one predicate. */
        visibleItems() {
            return this.getForCurrentUser().filter(n => !n.read);
        },
        unreadVisible() {
            return this.visibleItems().filter(n => !n.read).length;
        },
        getForCurrentUser() {
            const user = getCurrentUser();
            const role = (user && user.role ? user.role : 'student').toLowerCase();
            const email = (user && user.email ? user.email : '').toLowerCase();
            /* newest first, whichever list a row joined from */
            return this.getAll()
                .filter(n => (!n.targetRole || n.targetRole === role) && (!n.targetEmail || !email || n.targetEmail === email))
                .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        },
        push(item) {
            const list = this.getAll();
            list.unshift({
                id: 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                targetRole: item.targetRole || 'student',
                targetEmail: item.targetEmail || '',
                targetOrg: item.targetOrg || '',
                title: item.title || 'Update',
                body: item.body || '',
                read: false,
                createdAt: new Date().toISOString()
            });
            safeWriteJson(getUserScopedKey(NOTIFS_KEY), list.slice(0, 120));
            this.refreshBadges();
        },
        markAllRead() {
            const user = getCurrentUser();
            const role = (user && user.role ? user.role : 'student').toLowerCase();
            let token = '';
            try {
                token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || '';
            } catch (e) { token = ''; }
            const list = this.getAll();
            const markLocal = () => {
                list.forEach(n => {
                    if (!n.targetRole || n.targetRole === role) n.read = true;
                });
                safeWriteJson(getUserScopedKey(NOTIFS_KEY), list);
                this.refreshBadges();
            };
            // Rows this browser built itself have no server row to update; server rows do, and
            // their read state is the server's to keep. Without a token there cannot be server
            // rows in the list, so marking locally is the whole job.
            const serverRows = list.filter(n => n.serverId && (!n.targetRole || n.targetRole === role));
            if (!token || !serverRows.length) {
                markLocal();
                return Promise.resolve(true);
            }
            // The same bearer token syncFromServer sends. Without it this route answers 401 and
            // the badge cleared anyway, so the row came back unread on the next device.
            return fetch((window.HYT_API_BASE || '/api/v1') + '/notifications/read-all', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                credentials: 'omit',
                body: JSON.stringify({ role })
            }).then(r => {
                if (!r.ok) throw new Error('read-all answered ' + r.status);
                markLocal();
                return true;
            }).catch(err => {
                // No local-only fallback: a failed write leaves the row unread and says so.
                console.warn('[notifications] read-all failed:', err && err.message);
                return false;
            });
        },
        /* One notification, read. Opening a row is reading that row, and it used to call
           markAllRead(): a bell with six unread went to zero when the first one was opened, and
           five notifications nobody had seen were marked read. The row's own id is sent, so the
           server marks that one row; "Mark all as read" above the list stays the only control
           that clears everything. */
        markRead(id) {
            const list = this.getAll();
            const row = list.find(n => String(n.id) === String(id) || String(n.serverId || '') === String(id));
            if (!row) return Promise.resolve(false);
            row.read = true;
            safeWriteJson(getUserScopedKey(NOTIFS_KEY), list);
            this.refreshBadges();
            if (!row.serverId) return Promise.resolve(true);
            let token = '';
            try { token = window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token') || ''; } catch (e) { token = ''; }
            if (!token) return Promise.resolve(true);
            /* keepalive: the row is a link, so the page is leaving as this is sent. A write that
               failed leaves the row read here and unread on the server, and the next sync puts the
               server's answer back - the same rule read-all keeps, where a failed write is not
               papered over with a cleared badge. */
            const serverId = String(row.serverId).replace(/^srv-/, '');
            return fetch((window.HYT_API_BASE || '/api/v1') + '/notifications/' + encodeURIComponent(serverId) + '/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                credentials: 'omit',
                keepalive: true
            }).then(r => {
                if (!r.ok) throw new Error('read answered ' + r.status);
                return true;
            }).catch(err => {
                console.warn('[notifications] one row could not be marked read:', err && err.message);
                return false;
            });
        },
        readAllAndRender(panel) {            this._readAllError = '';
            return this.markAllRead().then(ok => {
                if (!ok) this._readAllError = 'Could not reach the server, so these stay unread. Try again.';
                this.renderDropdown(panel);
                return ok;
            });
        },
        refreshBadges() {
            const unread = this.unreadVisible();
            document.querySelectorAll('.hyt-notif-badge').forEach(badge => {
                badge.textContent = unread > 9 ? '9+' : String(unread);
                badge.style.display = unread > 0 ? 'inline-flex' : 'none';
            });
            // The home bar's bell is not a standing control: it is out of the bar until this
            // count is above zero, and it goes back in when it returns to zero.
            document.querySelectorAll('.landing-nav .hyt-notif-wrap').forEach(wrap => {
                wrap.classList.toggle('has-unread', unread > 0);
            });
            // a panel that is already open follows the count, so the badge and the list
            // never disagree while both are on screen
            document.querySelectorAll('.hyt-notif-dropdown').forEach(dd => {
                if (!dd.hidden) this.renderDropdown(dd);
            });
            // An unread brings the bell out into the bar by itself. syncBell writes the pin and
            // renders; it does not call back here, so this cannot loop.
            if (window.HYT_BAR && typeof window.HYT_BAR.syncBell === 'function') window.HYT_BAR.syncBell();
            // The dock's Messages destination prints this same number, painted here on the same
            // beat as the badge. It counts nothing of its own: unreadVisible above is the only
            // answer either surface prints, which is what stops the two from disagreeing.
            this.paintDock();
        },
        /* The dock's Messages destination carries the count the bell carries. There is one number
           and two places to read it: the bell in the bar, and the Messages tile in the dock. A
           student who sits in the workspace reads the dock, so an unread that only the bell knew
           about was a message they never saw. Every surface marks its own element with
           data-dock-unread, and this paints all of them from unreadVisible() - so a tile cannot
           hold a number of its own, and a page cannot draw the two from different moments. */
        paintDock() {
            const unread = this.unreadVisible();
            document.querySelectorAll('[data-dock-unread]').forEach((el) => {
                const mark = el.querySelector('.hyt-dock-count');
                if (mark) {
                    mark.textContent = unread > 9 ? '9+' : String(unread);
                    if (unread > 0) mark.removeAttribute('hidden'); else mark.setAttribute('hidden', '');
                }
                /* A red pill is not a fact a screen reader can read, so the tile's own name says
                   the count too, and goes back to the plain name when nothing is waiting. */
                const base = el.getAttribute('data-dock-label') || el.getAttribute('aria-label') || 'Messages';
                el.setAttribute('aria-label', unread > 0 ? base + ', ' + unread + ' unread' : base);
            });
        },
        // The panel is not a child of the top bar. The bar itself carries a backdrop-filter, and an
        // element with a backdrop-filter becomes the backdrop root for everything inside it, so a
        // panel nested in the bar could not blur the page behind it - which is exactly the defect
        // the user saw: page text readable through the open panel. It lives in a layer on <body>
        // instead, and it blurs its own backdrop: the page behind the card is blurred and tinted,
        // and everything outside the card is left exactly as it was.
        layer() {
            let layer = document.getElementById('hyt-notif-layer');
            if (!layer) {
                layer = document.createElement('div');
                layer.id = 'hyt-notif-layer';
                layer.className = 'hyt-notif-layer';
                document.body.appendChild(layer);
            }
            return layer;
        },
        panel() {
            let panel = document.getElementById('hyt-notif-panel');
            if (!panel) {
                panel = document.createElement('div');
                panel.id = 'hyt-notif-panel';
                panel.className = 'hyt-notif-dropdown';
                panel.hidden = true;
                this.layer().appendChild(panel);
            }
            return panel;
        },
        closePanel() {
            const panel = this.panel();
            panel.hidden = true;
            if (this._onKey) {
                document.removeEventListener('keydown', this._onKey);
                this._onKey = null;
            }
            if (this._onDoc) {
                document.removeEventListener('click', this._onDoc, true);
                this._onDoc = null;
            }
        },
        openPanel(anchor) {
            const panel = this.panel();
            this.renderDropdown(panel);
            panel.hidden = false;
            /* A row in the account menu is measured after the menu has been hidden, so it
               reports a zero rect. Anchoring to that put the panel's right edge at the
               viewport width and pushed the whole card off the left edge: the standing way
               back into the history, once the bell leaves the bar, opened a panel nobody
               could see. A zero rect means "no anchor", and the fallback below pins it to
               the right edge of the page. */
            const measured = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
            const box = measured && (measured.width || measured.height) ? measured : null;
            const narrow = window.innerWidth <= 700;
            panel.style.position = 'fixed';
            panel.style.top = Math.round((box ? box.bottom : 64) + 8) + 'px';
            if (narrow) {
                panel.style.left = '8px';
                panel.style.right = '8px';
                panel.style.width = 'auto';
            } else {
                panel.style.left = 'auto';
                panel.style.right = Math.max(8, Math.round(window.innerWidth - (box ? box.right : window.innerWidth - 8))) + 'px';
                panel.style.width = '';
            }
            if (!this._onKey) {
                this._onKey = (e) => {
                    if (e.key === 'Escape') {
                        e.preventDefault();
                        window.HYT_NOTIFICATIONS.closePanel();
                        const bell = document.getElementById('hyt-ws-notif-btn');
                        if (bell) bell.focus();
                    }
                };
                document.addEventListener('keydown', this._onKey);
            }
            // A click anywhere else closes it. This used to be the scrim's job, and the scrim
            // dimmed the whole page; the panel blurs its own backdrop now, so nothing outside
            // the card is painted at all.
            if (!this._onDoc) {
                this._onDoc = (e) => {
                    const open = document.getElementById('hyt-notif-panel');
                    if (!open || open.hidden) return;
                    if (open.contains(e.target)) return;
                    if (e.target.closest && e.target.closest('#hyt-ws-notif-btn')) return;
                    window.HYT_NOTIFICATIONS.closePanel();
                };
                document.addEventListener('click', this._onDoc, true);
            }
        },
        toggleDropdown(btn) {
            const panel = this.panel();
            if (!panel.hidden) {
                this.closePanel();
                return;
            }
            this.openPanel(btn);
        },
        /** Is there a session for the bell to read from? Nothing can arrive without one. */
        signedIn() {
            try {
                return !!(window.sessionStorage.getItem('hyt_token') || window.localStorage.getItem('hyt_token'));
            } catch (e) { return false; }
        },
        renderDropdown(dd) {
            if (!dd) return;
            const items = this.visibleItems();
            dd.innerHTML = `
                <div class="hyt-nd-header">
                    <span>Notifications (${this.unreadVisible()})</span>
                    <button type="button" class="hyt-sd-clear-btn" onclick="window.HYT_NOTIFICATIONS.readAllAndRender(this.closest('.hyt-notif-dropdown'))">Mark all as read</button>
                </div>
                ${this._readAllError ? '<div class="hyt-nd-error">' + escapeHtml(this._readAllError) + '</div>' : ''}
                <div class="hyt-nd-list">
                    ${items.length ? items.map(n => {
                        const inner = `
                            <strong>${escapeHtml(n.title)}</strong>
                            <p>${escapeHtml(n.body)}</p>
                            <small>${new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>`;
                        const cls = 'hyt-nd-item ' + (n.read ? 'is-read' : 'is-unread');
                        /* A row with a destination opens the thing it is about, and opening it
                           marks that row read - not every row in the bell. */
                        const openId = escapeHtml(String(n.serverId || n.id)).replace(/'/g, '&#39;');
                        return n.link
                            ? `<a class="${cls}" style="display:block;text-decoration:none;color:inherit;" href="${escapeHtml(n.link)}" onclick="window.HYT_NOTIFICATIONS.markRead('${openId}')">${inner}</a>`
                            : `<div class="${cls}">${inner}</div>`;
                    }).join('') : '<div class="hyt-sd-empty">' + (this.signedIn()
                        /* A bell that shows nothing because there is no session is the same fault as
                           a page claiming something the code does not do: on a host with no server
                           it can never know about a message, so it says so instead of pretending
                           there is nothing to know. */
                        ? 'You are all caught up!'
                        : 'Notifications need a signed-in account. Sign in and this bell tells you when a message arrives.') + '</div>'}
                </div>
            `;
        }
    };

    /* The bell is on every signed-in page, and the bar that carries it is not always the thing that
       builds first: pull the server's rows once the document is ready as well, so a notification an
       admin sent is on the bell even when this page never re-rendered the top bar. */
    /* A bell that failed to read the server shows no new notifications, which reads exactly like
       an account with none. The sync is still best-effort; the failure is no longer invisible. */
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            try { window.HYT_NOTIFICATIONS.syncFromServer(); } catch (e) { console.warn('[hyt] the notifications did not sync', e); }
        });
    } else {
        try { window.HYT_NOTIFICATIONS.syncFromServer(); } catch (e) { console.warn('[hyt] the notifications did not sync', e); }
    }

    window.HYT_CARDS.isSiteRoot = isSiteRoot;
    CatalogStore.isSiteRoot = isSiteRoot;

    window.HYT_CARDS.clipText = clipText;
    CatalogStore.clipText = clipText;

    window.HYT_CATALOG = CatalogStore;

    /* The account's saves, once, for every page that draws a bookmark. A failure leaves
       the browser mirror in charge, which is what the static build runs on. */
    if (window.HYT_SERVER && window.HYT_SERVER.on()) {
        Promise.resolve()
            .then(() => CatalogStore.refreshFavorites())
            /* after the account's rows are in, and never before: the card must not offer a save
               the account already holds */
            .then(() => CatalogStore.offerGuestSaves())
            .catch(() => {});
    }
    window.HYT_CATALOG.jobIdentity = jobIdentity;
    /* the pages that hold the postings call this once, so a save written before the id rule was
       shared is translated to the id the account holds rather than reported as a dead save */
    window.HYT_CATALOG.migrateLegacyJobSaves = migrateLegacyJobSaves;
    window.HYT_CATALOG.usableJob = usableJob;
    /* The list page's index: the fields it counts, groups, filters and searches over. Read by the
       page when it is wired to them; nothing here fetches until something asks. */
    window.HYT_CATALOG.loadCatalogueIndex = loadCatalogueIndex;
    window.HYT_CATALOG.catalogueIndexRowsNow = catalogueIndexRowsNow;
    // The store does not read the catalog by itself. Every page that lists course rows asks for
    // it and waits (courses, provider, details, profile, student, search), and the home page's
    // radar chips ask through the block at the top of this file. Pages that list something else
    // (jobs, internships, roadmap, providers, the dashboards) were paying 11.7 MB to hold rows
    // nothing on them read. A page that needs the rows calls CatalogStore.syncCatalog().
    // ── Follow-driven bell ────────────────────────────────────────────────────
    // A followed provider or company produces real notifications built from the shipped
    // data files: how many catalog courses that provider carries, or which openings a
    // company has. Nothing is seeded, so the bell is empty until something is followed.
    const FOLLOW_FEED_KEY = 'hyt_follow_feed_v1';
    function followDataBase() {
        return location.pathname.indexOf('/pages/') >= 0 ? '../data/' : 'data/';
    }
    window.HYT_FOLLOW_FEED = {
        async sync() {
            const user = getCurrentUser();
            if (!user || !user.email) return;
            const email = String(user.email).toLowerCase();
            const follows = window.HYT_FOLLOWS.getAll().filter(f => f.userEmail === email);
            if (!follows.length) return;
            const base = followDataBase();
            // through the shared cache: this path asks for the same catalog the card
            // path already asked for, and it must not parse it a second time
            const load = (file) => (window.HYT_FETCH_JSON
                ? window.HYT_FETCH_JSON(base + file)
                : fetch(base + file).then(r => (r.ok ? r.json() : null))).catch(() => null);
            /* The feed names a followed provider's items, so it needs a title per id - and it was
               reading the whole catalogue to get one: 7.6 MB gzipped, and a 2.1 s parse on the front
               door. frontend/data/catalogue-index.json carries id and title for all 34,454 rows at
               1.51 MB gzipped, built from the catalogue by scripts/build/catalogue-index.js in the run
               that writes it. Same names, a fifth of the bytes. */
            const [provs, pcourses, opps, index] = await Promise.all([
                load('providers.json'), load('provider-courses.json'), load('opportunities.json'), load('catalogue-index.json')
            ]);
            const seen = safeReadJson(getUserScopedKey(FOLLOW_FEED_KEY), {});
            const titleById = new Map();
            (function titlesFromIndex(doc) {
                if (!doc) return;
                if (Array.isArray(doc.rows) && Array.isArray(doc.fields)) {
                    const idAt = doc.fields.indexOf('id');
                    const titleAt = doc.fields.indexOf('title');
                    if (idAt < 0 || titleAt < 0) return;
                    doc.rows.forEach((row) => { if (row[idAt] != null) titleById.set(String(row[idAt]), row[titleAt]); });
                    return;
                }
                /* an older tree's catalogue shape, still accepted */
                (Array.isArray(doc) ? doc : []).forEach((c) => { if (c && c.id != null) titleById.set(String(c.id), c.title); });
            }(index));
            const byName = new Map();
            (provs || []).forEach(p => byName.set(String(p.name || '').toLowerCase(), p));
            let changed = false;
            for (const f of follows) {
                if (f.targetType === 'person') continue;
                const key = String(f.target || '').toLowerCase();
                let count = 0;
                let body = '';
                const prov = byName.get(key);
                if (prov && prov.slug && pcourses && Array.isArray(pcourses[prov.slug])) {
                    const ids = pcourses[prov.slug];
                    count = ids.length;
                    const names = ids.slice(0, 3).map(id => titleById.get(id)).filter(Boolean);
                    if (count) body = count + (count === 1 ? ' course' : ' courses') + ' in the catalog' + (names.length ? ': ' + names.join(', ') : '') + '.';
                }
                if (!count) {
                    const mine = (opps || []).filter(o => String(o.orgName || '').toLowerCase() === key);
                    if (mine.length) {
                        count = mine.length;
                        body = count + ' open ' + (count === 1 ? 'opportunity' : 'opportunities') + ': ' + mine.slice(0, 3).map(o => o.title).join(', ') + '.';
                    }
                }
                if (!count) continue;
                const stamp = key + ':' + count;
                if (seen[f.target] === stamp) continue;
                seen[f.target] = stamp;
                changed = true;
                window.HYT_NOTIFICATIONS.push({
                    targetRole: 'student',
                    targetEmail: email,
                    title: f.target + ' · ' + count + ' ' + (f.targetType === 'employer' ? 'opening' : 'course') + (count === 1 ? '' : 's'),
                    body: body
                });
            }
            if (changed) safeWriteJson(getUserScopedKey(FOLLOW_FEED_KEY), seen);
            window.HYT_NOTIFICATIONS.refreshBadges();
        }
    };
    /* A press on Follow made while signed out is finished here, once there is a session: the
       reader signed in and the thing they asked for happens, instead of asking them to press it
       again. Silent when there is nothing pending or no session yet. */
    const finishPendingFollow = () => {
        try {
            const pending = readPendingFollow();
            if (!pending || !followToken()) return;
            clearPendingFollow();
            if (window.HYT_FOLLOWS && typeof window.HYT_FOLLOWS.toggle === 'function') {
                const already = window.HYT_FOLLOWS.isFollowing(pending.target, pending.type);
                if (!already) window.HYT_FOLLOWS.toggle(pending.target, pending.type || 'provider', null);
            }
        } catch (e) {}
    };
    const bootFollowFeed = () => { try { window.HYT_FOLLOW_FEED.sync(); } catch (e) {} finishPendingFollow(); };
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        window.setTimeout(bootFollowFeed, 900);
    } else {
        window.addEventListener('DOMContentLoaded', () => window.setTimeout(bootFollowFeed, 900));
    }


    // ── Card media hardening ─────────────────────────────────────────────────
    // A thumbnail that fails, or answers with something that is not an image, is
    // replaced by the designed cover for that card. Nothing half-painted is left in
    // the media slot: no broken icon, no alt text, no markup coming back as pixels.
    /* His point of 23 December, measured on a card whose picture could not load: the band fell back
       to a bare plate with no mark and no name, so a reader saw a hole where a picture belongs and
       nothing that said who the card was about. The plate the clean-cover class already is draws
       the provider's mark (or its initials where there is no mark file), and this is that same
       pass, called from the picture's own error handler. */
    function cardCover(media) {
        if (typeof window !== 'undefined') window.hytCardCoverFallback = cardCover;
        const card = media.closest('.hyt-unified-card');
        const providerEl = card && card.querySelector('.hyt-card-org-name');
        const trackEl = card && card.querySelector('.hyt-card-tags .hyt-tag-pill');
        const logo = card && card.querySelector('.hyt-card-org-row .hyt-logo-box');
        // the cover badge is the organisation's name, so it reads the card's own provider and not
        // the credit line, which now names an instructor in front of the institution
        const provider = String((card && card.getAttribute('data-provider')) || (providerEl ? providerEl.textContent : 'Partner')).replace(/\s+/g, ' ');
        let track = trackEl ? trackEl.textContent.trim() : '';
        // never print the same words twice on one cover
        if (track && provider.toLowerCase().indexOf(track.toLowerCase()) >= 0) track = '';
        if (track && track.toLowerCase() === provider.toLowerCase()) track = '';
        media.classList.add('is-loaded', 'hyt-card-clean-cover');
        /* The mark or the name, never both: the issuer line above the title already names the
           provider, so a name printed inside the chip as well was the same fact twice - and on a
           white chip it was white text on white. A provider with no mark file still gets its name
           where the mark would have been. */
        /* His order of 19 December: a mark that is a wordmark is not drawn on a cover at all. Copied
           into this chip it became a plate as wide as the lockup (218px on a Coursera card) that
           covered the course image, and shrunk into the catalogue's slot it was the word cropped to
           two letters. A provider with no square icon keeps its name on the card and draws no mark. */
        const isWordmark = !!logo && (logo.classList.contains('is-wide') || logo.getAttribute('data-shape') === 'wide');
        /* The badge is replaced in place, not the whole cover: writing media.innerHTML threw away the
           card's own picture, and once a wordmark stopped drawing a badge the cover was left blank
           where the photograph had been. */
        const oldBadge = media.querySelector('.hyt-clean-cover-badge');
        if (oldBadge) oldBadge.remove();
        const oldTrack = media.querySelector('.hyt-clean-cover-track');
        if (oldTrack) oldTrack.remove();
        /* His words of 21 December, on the Home internship row: "WORLD HEALTH ORGANIZATION" printed
           on a white chip over the photograph and "World Health Organization" again under the title,
           which is the same name twice that he had caught on the posting card. Every card's body
           names its provider beside the title, so the cover does not write that name again: a mark
           stays where a mark file exists, and where one does not the plate carries the provider's
           initials - the posting plate's treatment, not a label. */
        if (!isWordmark && logo) {
            const badge = document.createElement('div');
            badge.className = 'hyt-clean-cover-badge';
            badge.innerHTML = logo.outerHTML;
            media.insertBefore(badge, media.firstChild);
        }
        /* A picture that failed is not left in the band painting its own blank surface over the
           plate: the plate is the cover now, and the initials are its subject. His second fault on
           the same row - NVIDIA's cover was a white box with a small word in its corner, which is
           the empty band he objected to wearing a different coat. */
        const deadPicture = media.querySelector('img.hyt-card-thumb');
        /* Only a picture that finished and produced nothing, or one that is a flat block, is taken
           out. A lazy image the browser has not reached yet is not a failure: this fallback also
           runs on the four-second guard, and removing the picture there would delete the photograph
           the card was given. */
        let pictureIsBlank = false;
        if (deadPicture && deadPicture.complete) {
            pictureIsBlank = deadPicture.naturalWidth === 0 || isFlatImage(deadPicture);
        }
        if (deadPicture && pictureIsBlank) deadPicture.remove();
        if (card && (!deadPicture || pictureIsBlank)) card.dataset.coverPhoto = '';
        if ((!deadPicture || pictureIsBlank) && !media.querySelector('.hyt-clean-cover-glyph')
            && coverPassDraws(card, provider)) {
            const glyph = document.createElement('span');
            glyph.className = 'hyt-clean-cover-glyph';
            glyph.setAttribute('aria-hidden', 'true');
            glyph.textContent = getMonogramText(provider);
            media.insertBefore(glyph, media.firstChild);
        }
        if (track) {
            const chip = document.createElement('span');
            chip.className = 'hyt-clean-cover-track';
            chip.textContent = track;
            media.appendChild(chip);
        }
    }
    // An image that loads but is a flat white block reads as a broken card, so it counts
    // as no image at all and gets the designed cover.
    function isFlatImage(img) {
        try {
            const c = document.createElement('canvas');
            c.width = 24; c.height = 24;
            const cx = c.getContext('2d');
            cx.drawImage(img, 0, 0, 24, 24);
            const d = cx.getImageData(0, 0, 24, 24).data;
            let n = 0, sum = 0, sum2 = 0;
            for (let i = 0; i < d.length; i += 4) {
                const v = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
                n++; sum += v; sum2 += v * v;
            }
            const mean = sum / n;
            const sd = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
            return sd < 9;
        } catch (e) { return false; }
    }
    function hardenCardMedia(media) {
        if (!media || media.dataset.hardened === '1') return;
        const img = media.querySelector('img');
        if (!img) { media.dataset.hardened = '1'; return; }
        // a reviewed cover is the picture the card is meant to show, so it is never swapped
        // for the jacket: the flat-image check cannot judge an image the browser has not
        // decoded yet, and a curated entry has already been looked at by a person
        const curated = media.dataset && media.dataset.curated === '1';
        /* A designed track placeholder is drawn to be quiet - a dark gradient with a thin pattern
           - and the flat-image check read that as a failed photograph and swapped it for the
           jacket. That check exists to catch a photo that arrived as a white block, so a designed
           plate is exempt; only a real load failure replaces it. */
        const designed = img.dataset && img.dataset.designed === '1';
        const fail = () => {
            if (!media || !media.dataset || media.dataset.hardened === '1') return;
            // a curated cover sits below the fold until the row is reached, and a lazy image has
            // not loaded by then: the card keeps the picture it was given instead of the jacket
            if (curated) { media.dataset.hardened = '1'; return; }
            media.dataset.hardened = '1';
            cardCover(media);
        };
        if (img.complete) {
            media.dataset.hardened = '1';
            if (img.naturalWidth > 0) {
                if (media && media.classList) media.classList.add('is-loaded');
                if (!curated && !designed && isFlatImage(img)) cardCover(media);
            } else cardCover(media);
            return;
        }
        img.addEventListener('error', fail, { once: true });
        img.addEventListener('load', () => {
            if (img.naturalWidth > 0) {
                media.dataset.hardened = '1';
                if (media && media.classList) media.classList.add('is-loaded');
                if (!curated && !designed && isFlatImage(img)) { media.dataset.hardened = '0'; cardCover(media); media.dataset.hardened = '1'; }
            } else fail();
        }, { once: true });
        window.setTimeout(() => { if (!img.complete || img.naturalWidth === 0) fail(); }, 4000);
    }
    function hardenCards(root) {
        const scope = root && root.querySelectorAll ? root : document;
        scope.querySelectorAll('.hyt-card-media').forEach(hardenCardMedia);
    }
    window.HYT_HARDEN_CARDS = hardenCards;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => window.setTimeout(() => hardenCards(document), 300));
    } else {
        window.setTimeout(() => hardenCards(document), 300);
    }
    try {
        new MutationObserver((records) => {
            records.forEach((rec) => {
                if (!rec.addedNodes) return;
                rec.addedNodes.forEach((node) => {
                    if (node.nodeType !== 1) return;
                    if (node.classList && node.classList.contains('hyt-card-media')) hardenCardMedia(node);
                    else if (node.querySelectorAll) hardenCards(node);
                });
            });
        }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* older browsers: the load-time sweep still runs */ }

})(window);

/* The roadmap's track picker is built by the canvas script, which is frozen byte-identical.
   Its option text is the raw slug ("ai deeplearning", "fullstack web"), so it is relabelled
   here, from the value, using the same rule the course filters use. Nothing is retyped. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  /* One name per track. The canvas draws the figure above this picker with the track's ladder name
     ("DevOps and Cloud"), and this relabeller used to title-case the slug instead ("Cloud DevOps"),
     so one screen showed two names for one track. The canvas answers the ladder name through
     HYT_ROADMAP.trackLabel; the title-cased slug is the fallback for a surface without the ladders. */
  var pretty = function (v) {
    var named = window.HYT_ROADMAP && typeof window.HYT_ROADMAP.trackLabel === 'function'
      ? window.HYT_ROADMAP.trackLabel(v)
      : '';
    if (named && named !== String(v == null ? '' : v)) return named;
    if (window.hytLabelCase) return window.hytLabelCase(v);
    return String(v == null ? '' : v);
  };
  function relabel() {
    var sel = document.getElementById('hyt-rm-track');
    if (!sel) return;
    Array.prototype.forEach.call(sel.options, function (o) {
      if (!o.value) return;
      var want = pretty(o.value);
      if (o.textContent !== want) o.textContent = want;
    });
  }
  function boot() {
    relabel();
    var sel = document.getElementById('hyt-rm-track');
    if (sel && window.MutationObserver) new MutationObserver(relabel).observe(sel, { childList: true });
    setTimeout(relabel, 800);
    setTimeout(relabel, 2500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();


/* The roadmap's Start Roadmap entry point. A track card offers one action that opens this page
   for its own track (?track=<id>), so the page has to honour that id instead of opening on an
   empty canvas and asking the student to choose again. The picker and its change handler belong
   to the canvas script, which is frozen, so the parameter is applied the way a reader's own
   choice is: set the picker's value, then fire the same change event. A value the picker does not
   offer is left alone rather than mapped onto a track it does not name. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function wanted() {
    try { return String(new URL(window.location.href).searchParams.get('track') || '').trim().toLowerCase(); }
    catch (e) { return ''; }
  }
  function apply() {
    var want = wanted();
    if (!want) return;
    var sel = document.getElementById('hyt-rm-track');
    if (!sel || !sel.options || !sel.options.length) return;
    if (sel.dataset.hytTrackFromUrl === want) return;
    var hit = null;
    for (var i = 0; i < sel.options.length; i++) {
      var v = String(sel.options[i].value || '');
      if (v && v.toLowerCase() === want) { hit = v; break; }
    }
    if (!hit) return;
    sel.dataset.hytTrackFromUrl = want;
    if (sel.value !== hit) {
      sel.value = hit;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    /* Opening a track's roadmap is the whole act now: there is no enrol button and no sign-in step,
       because the courses are public and a visitor should read them without an account. What a
       signed-in student gets is the record, kept silently - student_profiles.career_track is the
       column the dashboard and the profile read, so the track they were just looking at is the
       track they are on. A visitor's request fails and is dropped: no message, no gate, no prompt. */
    if (!sel.dataset.hytTrackRecorded) {
      sel.dataset.hytTrackRecorded = '1';
      var api = window.HYT_API;
      if (api && typeof api.request === 'function') {
        api.request('/tracks/enroll', { method: 'POST', body: { track: hit } }).catch(function () {});
      }
    }
  }
  function boot() {
    apply();
    /* the picker is filled after this script runs, so the id is applied as soon as the options
       exist rather than once at load */
    var tries = 0;
    var timer = setInterval(function () {
      tries += 1;
      apply();
      var sel = document.getElementById('hyt-rm-track');
      if (tries > 40 || (sel && sel.dataset.hytTrackFromUrl)) clearInterval(timer);
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();


/* The roadmap's Clear button wipes a saved plan in one click. The page's own handler is in
   the frozen canvas script, so the confirmation is installed here, in the capture phase,
   before that handler runs. Canceling stops the click from reaching it. */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  function install() {
    var btn = document.getElementById('hyt-rm-clear');
    if (!btn || btn.dataset.hytConfirm === '1') return;
    btn.dataset.hytConfirm = '1';
    btn.addEventListener('click', function (e) {
      /* The count comes from the plan, not from a DOM class: this selector was written against
         node markup the surface no longer uses, so it matched nothing and the dialog told a person
         with five boxes in front of them that nothing would be removed - a guard that reports zero
         looks like it checked. The wording also promised the opposite of what the canvas does: the
         clear pushes an undo snapshot and offers Undo, so the sentence says so. */
      var plan = window.HYT_ROADMAP && window.HYT_ROADMAP.state;
      var count = plan && Array.isArray(plan.ids) ? plan.ids.length
        : document.querySelectorAll('#hyt-graph .hyt-cv-nodes > *').length;
      var msg = count
        ? 'Clear this roadmap? ' + count + ' ' + (count === 1 ? 'box' : 'boxes') + ' will be removed from this track. You can undo it.'
        : 'Clear this roadmap? There is nothing on this track to remove.';
      if (!window.confirm(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
  setTimeout(install, 900);
})();

/* The radar chips print how many courses sit behind them. Those numbers are counted from
   the catalog at load, never typed: a harvest that adds courses must not leave a chip
   claiming the old total. */
(function () {
  'use strict';
  var homeTrackCounts = null;
  if (typeof document === 'undefined') return;
  function relabel() {
    var chips = document.querySelectorAll('.hunter-quick-chip[onclick*="hookQuickChip"]');
    if (!chips.length) return;
    if (!homeTrackCounts && (!window.HYT_CATALOG || typeof window.HYT_CATALOG.getAllCourses !== 'function')) return;
    var tally = homeTrackCounts;
    if (!tally) {
      var all = window.HYT_CATALOG.getAllCourses() || [];
      if (!all.length) return;
      tally = {};
      all.forEach(function (c) { if (c && c.track) tally[c.track] = (tally[c.track] || 0) + 1; });
    }
    Array.prototype.forEach.call(chips, function (chip) {
      var m = /hookQuickChip\('([^']+)'/.exec(chip.getAttribute('onclick') || '');
      if (!m) return;
      var key = m[1];
      var base = chip.textContent.replace(/\s*\([\d,]+\)\s*$/, '').trim();
      /* The all chip carries no count: the page beside it prints the published catalog total,
         and two numbers for what looks like the same thing make a reader work out why. */
      if (key === 'all') { chip.textContent = base; return; }
      var n = tally[key] || 0;
      chip.textContent = n ? base + ' (' + n.toLocaleString() + ')' : base;
      /* the number on the chip counts courses, and the chip names a track: a bare "427" beside a
         discipline reads as tracks, disciplines or courses depending on who is looking. The title
         and the accessible name say which of the three it is. */
      chip.title = n ? n.toLocaleString() + ' courses in the catalog carry the ' + base + ' track' : '';
      chip.setAttribute('aria-label', n ? base + ', ' + n.toLocaleString() + ' courses' : base);
    });
  }
  // relabel() already returns when there is no chip to label, but the fetch happened before that
  // answer. Only the home page carries these chips, and the catalog is 11.7 MB: a page without
  // one has nothing to count, so it must not pay for the count.
  var started = false;
  function ensureCounts() {
    if (started) return;
    if (!document.querySelector('.hunter-quick-chip[onclick*="hookQuickChip"]')) return;
    started = true;
    /* the counts are in the landing file now; the catalogue is only the fallback for a page whose
       home.json did not arrive */
    if (window.HYT_HOME) {
      window.HYT_HOME.load().then(function (home) {
        if (home && home.trackCounts) { homeTrackCounts = home.trackCounts; relabel(); return; }
        if (window.HYT_CATALOG && typeof window.HYT_CATALOG.syncCatalog === 'function') {
          window.HYT_CATALOG.syncCatalog().then(relabel).catch(function () {});
        }
      }).catch(function () {});
      return;
    }
    if (window.HYT_CATALOG && typeof window.HYT_CATALOG.syncCatalog === 'function') {
      window.HYT_CATALOG.syncCatalog().then(relabel).catch(function () {});
    }
  }
  function boot() {
    ensureCounts();
    // a chip rendered after load still gets its count; a page that never renders one never fetches
    setTimeout(function () { ensureCounts(); relabel(); }, 1200);
    setTimeout(relabel, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

// one ticker drives every card timer on the page, and only while the page carries one
if (typeof window !== 'undefined' && !window.HYT_COUNTDOWN) {
    var cdHandle = null;
    var cdTick = function () {
        var nodes = document.querySelectorAll('[data-countdown]');
        if (!nodes.length) { window.HYT_COUNTDOWN.stop(); return; }
        for (var i = 0; i < nodes.length; i++) {
            var end = Number(nodes[i].getAttribute('data-countdown'));
            var txt = nodes[i].querySelector('.hyt-timer-text');
            if (!end || !txt) continue;
            var left = end - Date.now();
            var next;
            if (left <= 0) next = 'Ended';
            else {
                var d = Math.floor(left / 86400000);
                var h = Math.floor((left % 86400000) / 3600000);
                var m = Math.floor((left % 3600000) / 60000);
                var sec = Math.floor((left % 60000) / 1000);
                next = d + 'd ' + String(h).padStart(2, '0') + 'h ' + String(m).padStart(2, '0') + 'm ' + String(sec).padStart(2, '0') + 's';
            }
            if (txt.textContent !== next) txt.textContent = next;
        }
    };
    /* Nothing in the app renders [data-countdown] today, so this used to wake up once a second on
       every page to walk an empty list. It now starts with the first timer card that appears, stops
       when the last one goes, and does not tick in a hidden tab. */
    window.HYT_COUNTDOWN = {
        start: function () {
            if (cdHandle) return;
            if (!document.querySelectorAll('[data-countdown]').length) return;
            cdTick();
            cdHandle = setInterval(function () { if (!document.hidden) cdTick(); }, 1000);
            window.HYT_COUNTDOWN_TICK = cdHandle;
        },
        stop: function () {
            if (cdHandle) clearInterval(cdHandle);
            cdHandle = null;
            window.HYT_COUNTDOWN_TICK = null;
        }
    };
    window.HYT_COUNTDOWN_TICK = null;
}

// A phone card head row holds the logo, the name, the kind chip and Follow in about 270px, which
// left the name 65-78px and broke it mid-word ("Organizat/ion", "Databri/cks"). The kind chip is
// the only thing that says Internship vs Course on a mixed list, so at 560px and under it moves
// into the meta row under the name instead of being hidden: that row already exists, so the head
// row keeps its height and the name keeps the room. Above 560 the head row is left as it is.
if (typeof window !== 'undefined' && !window.HYT_KIND_CHIP_PLACE) {
  window.HYT_KIND_CHIP_PLACE = (function () {
    var MQ = '(max-width: 560px)';
    var mq = window.matchMedia ? window.matchMedia(MQ) : null;
    function narrow() { return mq ? mq.matches : window.innerWidth <= 560; }

    function placeCard(card) {
      var head = card.querySelector('.hyt-card-prov');
      var chip = card.querySelector('.hyt-kind-chip');
      if (!head || !chip) return;
      var tags = card.querySelector('.hyt-card-tags');
      if (narrow()) {
        if (!tags || chip.parentElement === tags) return;
        chip.classList.add('hyt-kind-chip--meta');
        tags.insertBefore(chip, tags.firstChild);
      } else if (chip.parentElement !== head) {
        chip.classList.remove('hyt-kind-chip--meta');
        head.insertBefore(chip, head.querySelector('.hyt-follow-btn--head'));
      }
    }

    function placeAll(root) {
      var scope = root && root.querySelectorAll ? root : document;
      if (scope.classList && scope.classList.contains('hyt-unified-card')) placeCard(scope);
      var cards = scope.querySelectorAll('.hyt-unified-card');
      for (var i = 0; i < cards.length; i++) placeCard(cards[i]);
      /* A card's skill chips say which of them the account has earned, and they say it in the same
         three states the detail page draws. The read is shared and cached in the module, so a grid
         of twenty cards asks the server once, and a card redrawn by a filter asks nothing. */
      try {
        if (window.HYT_COURSE_SKILLS && typeof window.HYT_COURSE_SKILLS.annotate === 'function') {
          /* The front's own skills list is annotated too: his voice of 20 December asked for the
             circle on the skills the reader already has, and the read behind it is the same one. */
          var marked = scope.querySelectorAll ? scope.querySelectorAll('.hyt-back-fact--pills, .hyt-front-skills') : [];
          for (var j = 0; j < marked.length; j++) window.HYT_COURSE_SKILLS.annotate(marked[j]);
        }
      } catch (e) { /* a card with no module draws the plain chips it always drew */ }
    }

    function boot() {
      placeAll(document);
      if (window.MutationObserver && document.body) {
        new MutationObserver(function (records) {
          for (var i = 0; i < records.length; i++) {
            var added = records[i].addedNodes;
            for (var j = 0; j < added.length; j++) {
              if (added[j].nodeType === 1) placeAll(added[j]);
            }
          }
        }).observe(document.body, { childList: true, subtree: true });
      }
      if (mq) {
        var onChange = function () { placeAll(document); };
        if (mq.addEventListener) mq.addEventListener('change', onChange);
        else if (mq.addListener) mq.addListener(onChange);
      }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
    return { place: placeAll };
  })();
}

/* A card that cannot render must fail closed.
   The home page's courses row once showed a card as a narrow column of source text at 1280 - a
   template's own declarations standing where the fourth card belonged. Whether that comes from a
   value reaching a template unescaped, a fragment inserted as text instead of parsed, or a record
   whose own fields carry markup, the reader must never get the code: the card leaves the row
   instead of standing there reading as source. This watches the rows rather than the first paint,
   so a card drawn later by a lazy, paged or virtualised pass is held to the same rule. */
(function () {
    if (typeof document === 'undefined' || typeof NodeFilter === 'undefined') return;
    /* Stylesheet source, an unsubstituted template placeholder, or a tag written out as text.
       The declaration rule is anchored on a unit so a title that happens to hold a colon and a
       semicolon ("Excel: Formulas; Pivot Tables: Advanced") is never mistaken for code. */
    var SOURCE_TEXT = /--[a-z][a-z0-9-]*\s*:\s*[^;{}]{1,80};|[a-z-]{2,}\s*:\s*[^;{}\n]{0,40}\d+(?:px|rem|em|%|vh|vw)[^;{}\n]{0,40};|\$\{|<\/?[a-z][a-z0-9-]*\s+[a-z-]+\s*=/i;

    function readsAsSource(card) {
        var hit = '';
        (function walk(node) {
            for (var child = node.firstChild; child && !hit; child = child.nextSibling) {
                if (child.nodeType === 1) {
                    if (child.tagName === 'SCRIPT' || child.tagName === 'STYLE') continue;
                    walk(child);
                } else if (child.nodeType === 3) {
                    var text = (child.textContent || '').trim();
                    if (text.length > 24 && SOURCE_TEXT.test(text)) hit = text.slice(0, 120);
                }
            }
        })(card);
        return hit;
    }

    function guardCard(card) {
        if (!card || card.nodeType !== 1 || !card.classList || !card.classList.contains('hyt-unified-card')) return;
        if (readsAsSource(card)) card.remove();
    }

    function sweep(root) {
        if (!root || root.nodeType !== 1) return;
        if (root.classList && root.classList.contains('hyt-unified-card')) guardCard(root);
        var cards = root.querySelectorAll ? root.querySelectorAll('.hyt-unified-card') : [];
        for (var i = 0; i < cards.length; i++) guardCard(cards[i]);
    }

    function boot() {
        sweep(document.body);
        if (!window.MutationObserver) return;
        new MutationObserver(function (records) {
            for (var i = 0; i < records.length; i++) {
                var added = records[i].addedNodes;
                for (var j = 0; j < added.length; j++) sweep(added[j]);
            }
        }).observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
