/* HuntYourTrack - the catalogue, one table at a time.
 *
 * Four things live in the catalogue and each of them is a table: the courses, the internships, the
 * jobs, and the provider registry. Each gets its own screen, because they are four different
 * questions and a reader who is reading one is not reading another.
 *
 * Every screen is the same shape, in this order:
 *
 *   1. the sub bar, which names the four and carries each one's row count on the control;
 *   2. a block of numbers read from the table itself - how many rows it holds, how many columns it
 *      draws, and the day the data was last written. Not from a summary somebody typed: the rows
 *      and the columns are counted from the same array the table is drawn from, and the date is
 *      the file's own stamp. When a number cannot be read the block says it was not measured
 *      rather than printing a plausible one;
 *   3. the bar that narrows the table and names the order it is in, then the table itself, which
 *      carries each row's own actions: Open the record, and the one reversible decision this
 *      table makes about it;
 *   4. the export, which writes every row the bar leaves, in the order on screen, and says how
 *      many that is.
 *
 * The address follows the view (?view=jobs), so Back, a reload and a pasted link all land on the
 * same table.
 */
(function (window, document) {
    'use strict';

    var BASE = /\/pages\//.test(window.location.pathname) ? '../data/' : 'data/';
    /* Twelve rows with no search and no order is what made a record past the twelfth
       unreachable, so a screen opens on a page of rows, searches the whole table, and adds a page
       at a time until the reader has what they asked for. */
    /* Real pages, not a longer table. The courses table holds 10,505 rows on this build, and a
       table that grows twenty-five rows at a time is a scroll with extra presses: a row past the
       first screen is reached by pressing, and the bar under it never says which page it is on.
       A page here is a slice of the filtered list, the bar names the range and the page, and
       first / previous / next / last each move exactly one page. The zoom sets the row height and
       the text size together, so a reader can see more rows or read a bigger one, and the level
       they chose is kept for the next visit. */
    var PAGE_SIZES = [25, 50, 100, 200];
    var ZOOM_LEVELS = [85, 100, 115, 130];
    var PAGE_SIZE_KEY = 'hyt_admin_cat_page_size_v1';
    var ZOOM_KEY = 'hyt_admin_cat_zoom_v1';

    /* The five, in the order he named them. `rows` is what the file holds, `columns` is what this
       screen draws from it - every column named here is a field the file really carries. */
    var VIEWS = [
        {
            key: 'courses', label: 'Courses', file: 'courses-catalog.json', manual: true,
            /* Two files feed this table: the collected catalogue and the rows an administrator
               added by hand. Both are named wherever the screen says where it read, because a
               source line that named one of two files would be a half-truth about the rows. */
            source: 'courses-catalog.json + manual-postings.json',
            stampMissing: 'two files, two days',
            pick: function (d) { return Array.isArray(d) ? d : (d.rows || []); },
            columns: [
                { key: 'title', label: 'Title' },
                { key: 'provider', label: 'Provider' },
                { key: 'faculty', label: 'Discipline' },
                /* the field holds countries and region names in one column, so the header says
                   that rather than claiming to hold only one of them */
                { key: 'region', label: 'Country or region' },
                { key: 'language', label: 'Language' },
                { key: 'addedBy', label: 'Added by' }
            ],
            /* The rows an administrator typed are courses too - they are in the catalogue the site
               serves - so they live in this table rather than in a table of their own. The origin is
               a column and a filter here, which is what it is: one more fact about a row. */
            filters: [{ key: 'addedBy', label: 'Added by', options: ['All', 'Catalogue', 'Admin'] }],            /* The filter row above the rows, one line per column: the values that column really
               holds, busiest first, with the number of rows behind each. The jobs board's chip
               strip is the same shape, and this is that shape rather than a second one. */
            chips: ['region', 'faculty', 'language', 'provider'],
            figures: [
                /* The row count is not repeated here. It is on the tab above and on the card at the
                   head of the section, both drawn from this read, and a strip that printed it a
                   third time was the number a reader could catch mid-count and read as a second
                   answer to the same question. */
                { label: 'Providers behind them', kind: 'distinct', key: 'provider' },
                /* a country field, so a region name in it is not counted as a country */
                { label: 'Countries', kind: 'distinct', key: 'region', countries: true },
                { label: 'Added by admin', kind: 'value', key: 'addedBy', value: 'Admin' }
            ],
            charts: [{ key: 'region', label: 'By country', countries: true }, { key: 'provider', label: 'By provider' }],
            search: { keys: ['title', 'provider', 'region'], placeholder: 'Search a title, a provider or a country' },
            sorts: [
                { key: 'title', label: 'Title, A–Z', rule: 'Ordered by title, A–Z.', cmp: byTitle },
                { key: 'provider', label: 'Provider, A–Z', rule: 'Ordered by provider, then by title.', cmp: byProvider },
                { key: 'discipline', label: 'Discipline, A–Z', rule: 'Ordered by discipline, then by title.', cmp: byDiscipline }
            ],
            /* Where a row goes to be looked at: the site's own record page for that course, the
               same address every course card on the site opens. */
            open: function (r) { return r && r.id ? 'details.html?type=course&id=' + encodeURIComponent(r.id) : ''; },
            /* The words follow what the row is. A course is taken out of a catalogue of learning;
               an internship is too; a job posting is closed, because a posting is an offer that
               stops being open rather than a record that leaves a catalogue; a provider is
               blocked. One control, four sentences - the alternative was one sentence that is
               wrong on three of them. */
            remove: {
                kind: 'course',
                id: function (r) { return r && r.id; },
                away: 'hidden', back: 'visible',
                labels: { away: 'Remove', back: 'Restore' },
                says: { away: 'Taken out of the catalogue', back: 'Put back in the catalogue' }
            }
        },
        {
            key: 'internships', label: 'Internships', file: 'opportunities.json',
            pick: function (d) { return Array.isArray(d) ? d : (d.rows || d.items || []); },
            columns: [
                { key: 'title', label: 'Title' },
                { key: 'orgName', label: 'Organisation' },
                { key: 'type', label: 'Type' },
                { key: 'region', label: 'Country or region' }
                /* No Deadline column: no internship page publishes a closing date, so the column
                   said "not recorded" on every row. It carried dates this project wrote itself
                   until 2026-12-15, when they were removed. */
            ],
            figures: [
                { label: 'Organisations', kind: 'distinct', key: 'orgName' },
                { label: 'Regions', kind: 'distinct', key: 'region' }
            ],
            charts: [{ key: 'region', label: 'By region' }, { key: 'orgName', label: 'By organisation' }],
            search: { keys: ['title', 'orgName', 'region'], placeholder: 'Search a title, an organisation or a country' },            chips: ['region', 'type', 'orgName'],
            /* One sort, because there is one field a reader can order these rows by. "Deadline,
               soonest first" ordered a column no row could fill. */
            sorts: [
                { key: 'title', label: 'Title, A–Z', rule: 'Ordered by title, A–Z.', cmp: byTitle }
            ],
            open: function (r) { return r && r.id ? 'details.html?type=internship&id=' + encodeURIComponent(r.id) : ''; },
            /* No route retires a posting, and a table that hid one would be recording a decision
               nothing on the site reads. It says so under the table instead of offering a button
               that changes nothing anybody else can see. */
            /* The route exists beside the courses one - PATCH /admin/internships/:id/visibility,
               the same two values - so this table retires a row the way the courses table does. */
            remove: {
                kind: 'internship',
                id: function (r) { return r && r.id; },
                away: 'hidden', back: 'visible',
                labels: { away: 'Remove', back: 'Restore' },
                says: { away: 'Taken out of the catalogue', back: 'Put back in the catalogue' }
            }
        },
        {
            key: 'jobs', label: 'Jobs', file: 'jobs-live.json',
            /* One rule decides which postings the site counts: js/catalog-store.js usableJob, which
               leaves out the 13 rows whose own page answered 404 or 410. This table counted and drew
               every row in the file, so the console printed "2,480 postings" beside the KPI's
               "2,467 jobs" for the same word. The pipeline panel is where the stale rows are named,
               so this table holds what the rest of the site holds. */
            pick: function (d) {
                var rows = Array.isArray(d) ? d : (d.jobs || d.rows || []);
                var usable = (window.HYT_CATALOG && typeof window.HYT_CATALOG.usableJob === 'function')
                    ? window.HYT_CATALOG.usableJob : null;
                return usable ? rows.filter(function (r) { return usable(r); }) : rows;
            },
            columns: [
                { key: 'title', label: 'Title' },
                { key: 'company', label: 'Company' },
                { key: 'country', label: 'Country' },
                /* one column, eight spellings of the same two words: one label per meaning */
                { key: 'employment_type', label: 'Type', jobType: true },
                { key: 'posted_date', label: 'Posted' }
            ],
            figures: [
                { label: 'Employers', kind: 'distinct', key: 'company' },
                { label: 'Countries', kind: 'distinct', key: 'country', countries: true }
            ],
            charts: [{ key: 'country', label: 'By country', countries: true }, { key: 'company', label: 'By employer' }],
            search: { keys: ['title', 'company', 'country'], placeholder: 'Search a title, a company or a country' },            chips: ['country', 'company', 'employment_type'],
            sorts: [
                { key: 'posted', label: 'Posted, newest first', rule: 'Ordered by the date the board posted it, newest first; a row that records no date is last.', cmp: byPostedNewest },
                { key: 'company', label: 'Company, A–Z', rule: 'Ordered by company, then by title.', cmp: byCompany },
                { key: 'title', label: 'Title, A–Z', rule: 'Ordered by title, A–Z.', cmp: byTitle }
            ],
            /* A job row has no id of its own in the file: the site already identifies one by the
               address it applies to, and js/job-identity.js is the one place that decides it. */
            open: function (r) {
                var J = window.HYT_JOB_IDENTITY;
                var id = (J && J.jobExternalId) ? J.jobExternalId(r) : '';
                return id ? 'details.html?type=job&id=' + encodeURIComponent(id) : '';
            },
            /* A job row's id is the address it applies to, decided in one place (js/job-identity.js),
               and the route resolves either that or the row's own id. */
            remove: {
                kind: 'job',
                id: function (r) {
                    if (r && r.id) return r.id;
                    var J = window.HYT_JOB_IDENTITY;
                    return (J && J.jobExternalId) ? J.jobExternalId(r) : '';
                },
                away: 'hidden', back: 'visible',
                labels: { away: 'Close', back: 'Reopen' },
                says: { away: 'Closed', back: 'Reopened' }
            }
        },
        {
            key: 'providers', label: 'Providers', file: 'providers.json',
            pick: function (d) { return Array.isArray(d) ? d : (d.rows || []); },
            columns: [
                { key: 'name', label: 'Name' },
                /* stored as `individual_publisher`, a database value: printed as words */
                { key: 'type', label: 'What it is', text: true },
                { key: 'country', label: 'Country' },
                { key: 'website', label: 'How it is reached' },
                { key: 'course_count', label: 'Courses' }
            ],
            figures: [
                { label: 'With courses', kind: 'nonEmpty', key: 'course_count' },
                { label: 'Countries', kind: 'distinct', key: 'country', countries: true }
            ],
            charts: [{ key: 'country', label: 'By country', countries: true }, { key: 'type', label: 'By type', text: true }],
            search: { keys: ['name', 'country', 'website'], placeholder: 'Search a name, a country or a website' },            chips: ['country', 'type'],
            sorts: [
                { key: 'name', label: 'Name, A–Z', rule: 'Ordered by name, A–Z.', cmp: byName },
                { key: 'courses', label: 'Courses, most first', rule: 'Ordered by the number of courses the registry records, most first.', cmp: byCourses },
                { key: 'country', label: 'Country, A–Z', rule: 'Ordered by country, then by name.', cmp: byCountry }
            ],
            open: function (r) { return r && r.slug ? 'provider.html?id=' + encodeURIComponent(r.slug) : ''; },
            /* Blocking is the registry's own removal: the public catalogue already drops a blocked
               provider's courses with it, and `active` puts them back. */
            remove: {
                kind: 'provider',
                id: function (r) { return r && r.slug; },
                away: 'blocked', back: 'active',
                labels: { away: 'Block', back: 'Unblock' },
                says: { away: 'Blocked', back: 'Unblocked' }
            }
        },
    ];

    var state = {
        view: 'courses',
        data: {},
        /* the read in flight, per table: the bar asks for the same table the panel is opening, and
           two reads of one table can paint two different answers over each other */
        pending: {},
        stamps: {},
        counts: null,
        filters: {},
        sort: {},
        query: {},
        page: {},
        size: {},
        zoom: {},
        rows: []
    };

    /* A link made tonight says ?table=providers. It is the same question in an older word, so it is
       mapped to the view that answers it rather than landing on a blank screen. */
    var TABLE_ALIAS = { items: 'courses', courses: 'courses', providers: 'providers', people: 'people' };

    function wantedView() {
        var params = new URLSearchParams(window.location.search);
        var v = params.get('view');
        if (v) return v;
        var t = params.get('table');
        if (t && TABLE_ALIAS[t]) return TABLE_ALIAS[t];
        /* The page opens on the accounts table: it is the first tab in this bar and the first
           question the console answers - who can act here - before what is listed. */
        return 'people';
    }

    /* What a cell prints for a row, in one place: the chip row counts the values a reader can see,
       so a chip that says Egypt counts the rows whose column says Egypt and not the rows whose
       stored value is an EG code. js/labels.js already decides those words for the table. */
    function displayOf(col, r) {
        if (!col || !r) return '';
        var val = r[col.key] == null ? '' : String(r[col.key]);
        if (col.key === 'faculty' && window.hytFacultyLabel) val = window.hytFacultyLabel(val) || val;
        if (col.key === 'region' && window.HYT_LABELS && window.HYT_LABELS.region) val = window.HYT_LABELS.region(val);
        else if (col.key === 'region' && window.hytLabelCase) val = window.hytLabelCase(val) || val;
        if (col.jobType) val = (window.HYT_LABELS && window.HYT_LABELS.jobTypeLabel) ? window.HYT_LABELS.jobTypeLabel(val) : val;
        if (col.text) val = (window.HYT_LABELS && window.HYT_LABELS.text) ? window.HYT_LABELS.text(val) : val;
        return String(val == null ? '' : val).trim();
    }

    function columnOf(v, key) {
        var cols = (v && v.columns) || [];
        for (var i = 0; i < cols.length; i++) if (cols[i].key === key) return cols[i];
        return { key: key, label: key };
    }

    /* Every facet this view narrows by, the chip row's and the selects' alike, so the two cannot
       disagree about what is filtering the list. */
    function facetKeys(v) {
        var keys = [];
        (v.filters || []).forEach(function (flt) { keys.push(flt.key); });
        (v.chips || []).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
        return keys;
    }

    /* skip is the facet whose own chips are being counted: a chip's number is what the reader gets
       if they press it, so it is counted with every other facet applied and its own left off. */
    function filtered(v, rows, skip) {
        if (!rows) return rows;
        var f = state.filters[v.key] || {};
        var keys = facetKeys(v);
        if (!keys.length) return rows;
        var chipKeys = v.chips || [];
        return rows.filter(function (r) {
            for (var i = 0; i < keys.length; i++) {
                var key = keys[i];
                if (key === skip) continue;
                var pick = f[key];
                if (!pick || pick === 'All') continue;
                var held = chipKeys.indexOf(key) >= 0 ? displayOf(columnOf(v, key), r) : String(r[key] || '');
                if (held !== pick) return false;
            }
            return true;
        });
    }

    /* ── the chip row above the rows ───────────────────────────────────────────────
       One line per column the table draws, the values that column holds with the number of rows
       behind each, and All for the column unfiltered. The number on a chip is what the reader gets
       if they press it: every other facet and the search are applied, and this chip's own facet is
       left off so the other values in the same line stay reachable. So a chip never prints a count
       the rows under it contradict - press Egypt 300 and the Country line recounts against the
       narrowed list. The value that is on stays on its line even when it is not among the busiest,
       or the chip a reader pressed would vanish from under the control that turned it on. */
    var CHIP_LIMIT = 8;

    function chipBtn(key, value, n, isOn) {
        return '<button type="button" class="hyt-filter-pill hyt-cat-chip' + (isOn ? ' active' : '')
            + '" data-chip="' + esc(key) + '" data-chip-value="' + esc(value) + '"'
            + ' aria-pressed="' + (isOn ? 'true' : 'false') + '">' + esc(value)
            + '<span class="hyt-cat-chip-count">' + num(n) + '</span></button>';
    }

    function chipRowHtml(v, all) {
        if (!v.chips || !v.chips.length || !all || !all.length) return '';
        var f = state.filters[v.key] || {};
        var lines = v.chips.map(function (key) {
            var col = columnOf(v, key);
            var scope = searchRows(v, filtered(v, all, key));
            var counts = {};
            var order = [];
            scope.forEach(function (r) {
                var val = displayOf(col, r);
                if (!val) return;
                if (counts[val] === undefined) { counts[val] = 0; order.push(val); }
                counts[val] += 1;
            });
            order.sort(function (a, b) { return counts[b] - counts[a] || words(a, b); });
            var on = f[key] || 'All';
            var top = order.slice(0, CHIP_LIMIT);
            if (on !== 'All' && top.indexOf(on) < 0) top.push(on);
            if (!order.length) return '';
            return '<div class="hyt-cat-chip-row" role="group" aria-label="' + esc(col.label) + '">'
                + '<span class="hyt-cat-chip-label">' + esc(col.label) + '</span>'
                + chipBtn(col.key, 'All', scope.length, on === 'All')
                + top.map(function (val) { return chipBtn(col.key, val, counts[val] || 0, on === val); }).join('')
                + '</div>';
        }).filter(Boolean);
        return lines.length ? '<div class="hyt-cat-chips">' + lines.join('') + '</div>' : '';
    }

    function filtersHtml(v, rows) {
        if (!v.filters) return '';
        var f = state.filters[v.key] || {};
        return '<div class="hyt-cat-view-filters">' + v.filters.map(function (flt) {
            return '<label class="hyt-cat-view-filter"><span>' + esc(flt.label) + '</span>'
                + '<select data-filter="' + esc(flt.key) + '">'
                + flt.options.map(function (o) {
                    var on = (f[flt.key] || 'All') === o;
                    return '<option value="' + esc(o) + '"' + (on ? ' selected' : '') + '>' + esc(o) + '</option>';
                }).join('')
                + '</select></label>';
        }).join('') + '</div>';
    }

    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (m) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m];
        });
    }

    function num(n) { return Number(n || 0).toLocaleString(); }

    /* ── the order ────────────────────────────────────────────────────────────
       Every table prints the rule it is in, and that rule is one of these comparators. Two
       things hold across all four: a value a row does not record sorts last, because a blank at
       the top of a table reads as the most important row in it, and every rule falls back to a
       stable tiebreak, so the same table in the same order twice is the same list twice. */
    function text(v) { return String(v == null ? '' : v).trim(); }

    /* A title that opens with punctuation sorts where a reader looks for it, not above every
       letter: "¿Cómo funcionan las marcas?" belongs with the C's. Only punctuation, symbols and
       spaces are dropped - a letter of any script is a letter, and a rule that stripped the
       scripts it did not name would sort every Cyrillic title to the top as an empty string. */
    function sortKey(v) { return text(v).replace(/^[\s\p{P}\p{S}]+/u, ''); }

    /* One collator for the table's life, not one per comparison. `String.prototype.localeCompare`
       with an options object builds a collator on every call, and a table sorts n log n of them:
       measured on this console, 259 titles took 12ms that way and 1ms through a shared collator,
       with the same order out. Over the whole catalogue that was ~2.2 seconds of the load's CPU,
       which is most of why the console blocked its main thread for seconds at a time. */
    var WORDS = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

    function words(a, b) {
        /* an explicit locale, so "A-Z" means one thing on every machine that opens this table:
           Latin letters first, then the other scripts, rather than whichever order the reader's
           own locale happens to put them in */
        return WORDS.compare(sortKey(a), sortKey(b));
    }

    function byField(key, tie) {
        return function (a, b) {
            var x = text(a && a[key]);
            var y = text(b && b[key]);
            if (!x && y) return 1;
            if (x && !y) return -1;
            return words(x, y) || (tie ? tie(a, b) : 0);
        };
    }

    /* A course names its provider, an internship its organisation, a job its company; the second
       word of a title is the first field that names who offers it. */
    function offerer(row) {
        return (row && (row.provider || row.orgName || row.company || row.name)) || '';
    }

    function byTitle(a, b) { return words(a && a.title, b && b.title) || words(offerer(a), offerer(b)); }

    var byProvider = byField('provider', byTitle);
    var byName = byField('name', byTitle);
    var byCompany = byField('company', byTitle);
    var byCountry = byField('country', byName);

    /* The discipline column prints a word, not the stored code, so it is ordered by the word the
       reader is looking at. */
    function byDiscipline(a, b) {
        var label = function (r) {
            var v = (r && r.faculty) || '';
            return (window.hytFacultyLabel && window.hytFacultyLabel(v)) || v;
        };
        var x = text(label(a));
        var y = text(label(b));
        if (!x && y) return 1;
        if (x && !y) return -1;
        return words(x, y) || byTitle(a, b);
    }

    function byCourses(a, b) {
        return (Number(b && b.course_count) || 0) - (Number(a && a.course_count) || 0) || byName(a, b);
    }

    /* dir -1 is newest first, dir 1 is soonest first. A row that records no date is last either
       way: it is not the newest posting. (Only the jobs table sorts by a date now; the internship
       table's deadline sort went with the column, because no row could fill it.) */
    function byDate(key, dir, tie) {
        return function (a, b) {
            var x = Date.parse(text(a && a[key]).slice(0, 10) + 'T12:00:00');
            var y = Date.parse(text(b && b[key]).slice(0, 10) + 'T12:00:00');
            var hasX = isFinite(x);
            var hasY = isFinite(y);
            if (!hasX && hasY) return 1;
            if (hasX && !hasY) return -1;
            if (!hasX && !hasY) return tie ? tie(a, b) : 0;
            return (x - y) * dir || (tie ? tie(a, b) : 0);
        };
    }

    var byPostedNewest = byDate('posted_date', -1, byCompany);

    function day(iso) {
        if (!iso) return '';
        var t = new Date(String(iso).slice(0, 10) + 'T12:00:00');
        return isNaN(t.getTime()) ? '' : t.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    }

    function defOf(k) {
        for (var i = 0; i < VIEWS.length; i++) if (VIEWS[i].key === k) return VIEWS[i];
        return VIEWS[0];
    }

    /* ── the section, built once ────────────────────────────────────────────── */
    function build() {
        var anchor = document.querySelector('[data-ws-section="catalog"]');
        if (!anchor || document.getElementById('hyt-cat-views')) return;
        /* Inside the console's own Catalog & Providers section, above the tables it already had:
           the console shows one section at a time and a section it does not know about is never
           shown, so a new sibling section would have been built and never seen. */
        var sec = document.createElement('div');
        sec.className = 'hyt-cat-views';
        sec.id = 'hyt-cat-views';
        sec.innerHTML = '<div class="hyt-cat-views-head">'
            + '<h3>Catalogue tables</h3>'
            + '<p>Every table in the catalogue, one at a time. Each screen states what its own table holds before it draws it.</p>'
            + '</div>'
            + '<div class="hyt-cat-views-bar" role="tablist" aria-label="Which table">'
            /* The accounts table is on this page but is not drawn by this module: the console's own
               renderer draws it from the server's account list, and this bar is where a reader
               switches to it. It is first because it is the page's first table. */
            + '<button type="button" class="hyt-cat-view-tab" role="tab" id="hyt-cat-view-people"'
            + ' aria-selected="false" data-view="people">People</button>'
            + VIEWS.map(function (v) {
                return '<button type="button" class="hyt-cat-view-tab" role="tab" id="hyt-cat-view-' + v.key + '"'
                    + ' aria-selected="false" data-view="' + v.key + '">' + v.label
                    + ' <em class="hyt-cat-view-count" data-view-count="' + v.key + '">\u2014</em></button>';
            }).join('')
            + '</div>'
            + '<div class="hyt-cat-view-panel" id="hyt-cat-view-panel" role="tabpanel" aria-live="polite"></div>';
        var head = anchor.querySelector('.hyt-ws-header');
        if (head && head.nextSibling) anchor.insertBefore(sec, head.nextSibling);
        else anchor.insertBefore(sec, anchor.firstChild);

        sec.querySelectorAll('.hyt-cat-view-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { show(btn.getAttribute('data-view')); });
        });
        /* The first paint has to agree with itself: the bar exists only from here, so a view that
           was shown before this point has marked no tab and the bar would open on the wrong one
           while the right panel was on screen. One call, after the tabs are wired. */
        show(wantedView());
    }

    /* ── the numbers block, read from the table ─────────────────────────────── */
    /* The day the export wrote the files this table reads. Three of the four are bare arrays with
       no stamp of their own, and counts.json is written by the same export that writes them, so
       the date comes from there and the cell says so on hover.

       The Courses table is the exception. Its rows come from courses-catalog.json AND from
       manual-postings.json, two files with two different days, and it was printing the catalogue's
       day over both: the hand-added rows were dated with a day that belongs to a file they are not
       in. There is no single honest day for a table made of two, so this one gets none and the cell
       says why. Borrowing the other file's day instead would be the same fault with a different
       number, which is why the manual branch returns the view's own stamp or nothing. */
    function stampFor(v) {
        /* THE DAY IS THE DAY OF THE FILE THESE ROWS CAME FROM, and nothing else's.
           The fallbacks this function used to carry printed counts.json's day over files that had
           none of their own: the Jobs table said the 21st while jobs-live.json's own
           meta.generated says the 16th, and the Internships table said the 21st over
           opportunities.json, which is a bare array and states no day at all. A page that dates
           itself from another file is worse than a page that says nothing about freshness, so a
           table whose file carries no stamp shows none and the cell is left out.
           The Courses table keeps the rule it already had for the same reason: its rows come from
           courses-catalog.json AND manual-postings.json, two files with two days, so a hand-added
           row is not dated with a day that belongs to a file it is not in.
           counts.json's own day stays where it belongs - the figures that are counts.json's own
           (js/admin-groups.js reads it for the pages whose subject is counts.json itself). */
        return state.stamps[v.key] || '';
    }

    /* One read per file per page load.
       This module fetched counts.json, its table's own file and courses-arabic.json with its own
       `fetch`, while js/admin-groups.js read counts.json through the page's shared cache - so the
       console asked for counts.json, jobs-live.json, providers.json, opportunities.json and
       courses-arabic.json twice each on one load. That is the exact waste js/data-cache.js exists
       to prevent, and it is five of the console's twenty-one data requests. HYT_FETCH_JSON is the
       same file, read once, parsed once, shared by every caller. */
    function readDataFile(name) {
        var url = BASE + name;
        if (window.HYT_FETCH_JSON) return window.HYT_FETCH_JSON(url);
        return fetch(url, { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; });
    }

    function exportCounts() {
        if (state.counts) return Promise.resolve(state.counts);
        return readDataFile('counts.json')
            .then(function (d) { state.counts = d || null; return state.counts; })
            .catch(function () { state.counts = null; return null; });
    }

    /* What the rows were read from, said as it happened. When an API is behind the page,
       js/api-data.js answers the catalogue file addresses from it, so a line that named the file
       after the API had replaced it described a read that did not take place - and the order the
       reader saw was the API's, not the file's. */
    function sourceText(v) {
        if (v.approvals) return 'the approvals store';
        if (v.key === 'jobs') return 'jobs-live.json';
        var fromApi = false;
        try { fromApi = document.documentElement.getAttribute('data-catalogue-source') === 'api'; } catch (e) { fromApi = false; }
        if (!fromApi) return v.source || v.file;
        var base = '';
        try { base = (window.HYT_API_CONFIG && window.HYT_API_CONFIG.baseUrl) || ''; } catch (e) { base = ''; }
        var path = { courses: '/courses', internships: '/opportunities', providers: '/providers' }[v.key] || '';
        var api = (base || '/api/v1').replace(/\/+$/, '') + path;
        return api + (v.key === 'courses' ? ' + manual-postings.json' : '');
    }

    function numbersHtml(v, rows) {
        var measured = rows != null;
        var stamp = stampFor(v);
        return '<div class="hyt-cat-numbers">'
            + '<div class="hyt-cat-number"><span class="hyt-cat-number-label">Rows</span>'
            + '<span class="hyt-cat-number-value">' + (measured ? num(rows.length) : 'not measured') + '</span></div>'
            + '<div class="hyt-cat-number" title="' + esc(stamp ? 'counts.json records this as the day the export wrote these files' : 'no file in this set records the day it was written') + '">'
            + '<span class="hyt-cat-number-label">Data written</span>'
            + '<span class="hyt-cat-number-value">' + (stamp ? esc(day(stamp)) : esc(v.stampMissing || 'not recorded in the file')) + '</span></div>'
            + '</div>';
    }

    /* One count of a field, and the only place a field is counted. The strip and the shape that
       plots the same field both read this, so they cannot print two numbers for one question: a
       field whose rows mostly recorded nothing has 146 countries, not 147 - the rows that recorded
       nothing are not a country. They are still counted, as `missing`, because how much is missing
       is the most useful number on three of these screens, and it is not a value of the field. */
    var NOT_RECORDED = '(not recorded)';

    /* What counts as "nothing recorded" is not decided here: js/labels.js already decides it for the
       whole site, and its list is the one that says `Other / not recorded` is not a place while a
       bare `other` is a real type. A second list here would be a second answer to the same question,
       and the catalogue stores both `null` and `Other / not recorded` for a region nobody recorded. */
    function blank(v) {
        if (window.HYT_LABELS && window.HYT_LABELS.isBlank) return window.HYT_LABELS.isBlank(v);
        return v == null || String(v).trim() === '';
    }

    /* A field that is meant to hold a country also holds region names - North America, Europe,
       East Asia - and a bar called "By country" with a continent in it makes a reader ask which it
       is. The site's own label module decides what a place name is; this counts the region-valued
       rows separately, so they can be shown as one bucket that says what it is instead of being
       counted as countries. */
    function isRegion(v) {
        return !!(window.HYT_LABELS && window.HYT_LABELS.isRegionName && window.HYT_LABELS.isRegionName(v));
    }

    function fieldCounts(rows, key, opt) {
        opt = opt || {};
        var m = {}, missing = 0, values = 0, regionRows = 0, regionNames = {};
        rows.forEach(function (r) {
            var v = r[key];
            if (blank(v)) { missing++; return; }
            var k = String(v);
            if (opt.countries && isRegion(k)) { regionRows++; regionNames[k] = 1; return; }
            if (!m[k]) { m[k] = 0; values++; }
            m[k]++;
        });
        var buckets = Object.keys(m).map(function (k) { return { key: k, n: m[k] }; })
            .sort(function (a, b) { return b.n - a.n || a.key.localeCompare(b.key); });
        return { values: values, buckets: buckets, missing: missing, regions: regionRows, regionNames: Object.keys(regionNames) };
    }

    /* The strip and the shapes are the console's own: js/dash-charts.js is the one chart language
       in this console, and a second one drawn here would be a second language for a judge to
       learn. Every figure is counted from the rows on the screen at the moment it is drawn, and a
       percentage is printed only where a percentage means something - a distinct count is not a
       share of the rows, so it carries its own word instead of a made-up one. */
    function share(n, total) {
        if (!total) return '';
        var pct = (n / total) * 100;
        return (pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10) + '% of rows';
    }

    function figuresHtml(v, rows) {
        var C = window.HYT_CHARTS;
        if (!rows || !C || !v.figures) return '';
        var total = rows.length;
        var items = v.figures.map(function (f) {
            var value = null;
            var basis = '';
            if (f.kind === 'rows') { value = total; basis = 'this table'; }
            else if (f.kind === 'distinct') {
                var c = fieldCounts(rows, f.key, { countries: f.countries });
                value = c.values;
                /* the same count the shape above prints, and the rows that recorded nothing - or
                   named a region rather than a country - said out loud next to it, so a reader
                   never has to reconcile two numbers */
                basis = (f.countries ? 'distinct countries' : 'distinct values')
                    + (c.regions ? ', ' + num(c.regions) + (c.regions === 1 ? ' row names a region' : ' rows name a region') : '')
                    + (c.missing ? ', ' + num(c.missing) + (c.missing === 1 ? ' row records none' : ' rows record none') : '');
            }
            else if (f.kind === 'value') {
                value = rows.filter(function (r) { return String(r[f.key] || '') === f.value; }).length;
                basis = share(value, total);
            } else if (f.kind === 'nonEmpty') {
                value = rows.filter(function (r) { return Number(r[f.key] || 0) > 0; }).length;
                basis = share(value, total);
            }
            /* every figure here was read from rows that are on the screen, so a 0 is a reading and
               prints as 0 - "None yet" would say nobody looked, which is a different sentence */
            return { value: value == null ? 'not measured' : C.n(value), label: f.label, basis: basis, zero: true };
        });
        return C.strip(items);
    }

    function fieldWord(spec) {
        return String(spec.label || '').replace(/^By\s+/i, '').toLowerCase();
    }

    /* The rows that recorded nothing, said in words under the card. They are counted outside the
       card's own value count, so the count above and the strip above it are one number; the bar
       itself stays in the plot, muted, because hiding it would be the dishonesty this is for. */
    function missingNote(c, total, field, withBar) {
        var out = '';
        if (c.regions) {
            out += '<p class="hyt-cat-chart-note">' + (c.regions === 1
                ? num(c.regions) + ' row in ' + num(total) + ' names a region'
                : num(c.regions) + ' of ' + num(total) + ' rows name a region')
                + (c.regionNames.length ? ' (' + c.regionNames.slice(0, 3).map(esc).join(', ')
                    + (c.regionNames.length > 3 ? ', and ' + num(c.regionNames.length - 3) + ' more' : '') + ')' : '')
                + ' rather than a country, so ' + (c.regions === 1 ? 'it is not counted as one' : 'they are not counted as one') + '.</p>';
        }
        if (c.missing) {
            out += '<p class="hyt-cat-chart-note">' + num(c.missing) + ' of ' + num(total) + ' rows record no '
                + esc(field) + (withBar ? '. The bar labelled ' + esc(NOT_RECORDED) + ' is that missing data, not a '
                + esc(field) : '') + '.</p>';
        }
        return out;
    }

    function chartBody(rows, spec) {
        var C = window.HYT_CHARTS;
        var c = fieldCounts(rows, spec.key, { countries: spec.countries });
        var field = fieldWord(spec);
        if (!rows.length) return C.empty('No rows to chart.');
        /* a distribution needs two recorded values; one value and a pile of nothing is not one */
        if (c.values < 2) {
            return C.empty(c.values
                ? c.buckets[0].key + ' is the only ' + field + ' in this table, so there is no distribution to draw.'
                : (c.regions
                    ? 'No row names a country: the rows that name a place name a region, so there is no country to chart.'
                    : 'Every row leaves this field empty, so there is nothing to chart.'))
                + missingNote(c, rows.length, field, false);
        }
        var miss = c.missing ? [{ key: NOT_RECORDED, n: c.missing, muted: true }] : [];
        /* Region names in a country field, as one bar that says what it is. They stay in the plot
           so the bars still add up to the table's total, and they are muted for the same reason the
           unrecorded rows are: neither one is a country. */
        if (c.regions) miss.push({ key: 'A region, not a country (' + num(c.regions) + (c.regions === 1 ? ' row)' : ' rows)'), n: c.regions, muted: true });
        /* ranked together, so a large missing bucket sits where its size puts it rather than being
           pushed to the bottom out of the ranking it belongs in */
        var ranked = c.buckets.concat(miss).sort(function (a, b) { return b.n - a.n || a.key.localeCompare(b.key); });
        var shown = ranked.slice(0, 8);
        var beyond = ranked.slice(8);
        var folded = beyond.filter(function (b) { return !b.muted; });
        var rest = folded.reduce(function (n, b) { return n + b.n; }, 0);
        /* the tail is a bundle of real values, so it keeps the field's own tone and says in its
           label that it is a bundle: the muted tone means one thing on these screens, and that is
           rows that recorded nothing */
        if (rest) shown.push({ key: 'Everything else (' + num(folded.length) + (folded.length === 1 ? ' value)' : ' values)'), n: rest });
        /* the missing rows are never folded into "everything else": a bucket nobody can name is
           not the same as a bucket of small values, and this one has to stay legible as missing */
        shown = shown.concat(beyond.filter(function (b) { return b.muted; }));
        /* the accent goes on the largest value that was actually recorded, which is the one the
           card's own line above names. Left to the library's default it lands on whichever bar is
           biggest, and on three of these screens that is the muted one - an accent on a bucket
           nobody can name, or no accent at all. */
        var subject = -1;
        for (var i = 0; i < shown.length; i++) { if (!shown[i].muted) { subject = i; break; } }
        /* the table prints `individual_publisher` as "Individual Publisher"; a chart that prints
           the stored value beside it is the same field in two languages */
        var labelOf = function (b) {
            if (b.muted) return b.key;
            return spec.text && window.HYT_LABELS && window.HYT_LABELS.text ? window.HYT_LABELS.text(b.key) : b.key;
        };
        return C.bars(shown.map(function (b) { return { label: labelOf(b), value: b.n, tip: labelOf(b) + ': ' + b.n, muted: b.muted }; }), { subject: subject })
            + missingNote(c, rows.length, field, true);
    }

    /* ── the analysis strip ────────────────────────────────────────────────────
       The owner asked (12 December) for a chart and analysis of the catalogue by country, by company
       and by column, as a strip on this page. It sits above the table, inside the page the bar shows,
       because it summarises the rows the table below it filters: read second, it would be under a
       62vh scroll box and missed.

       It costs no read: every figure is counted from the rows the table already read, through
       fieldCounts() - the one counter this module has - so the strip, the charts and the tab cannot
       print two answers to one question. */
    function analysisBars(c, total) {
        var top = c.buckets.slice(0, 6);
        var most = top.length ? top[0].n : 0;
        return top.map(function (b) {
            var pct = most ? Math.round((b.n / most) * 100) : 0;
            return '<div class="hyt-cat-an-row">'
                + '<span class="hyt-cat-an-name" title="' + esc(b.key) + '">' + esc(b.key) + '</span>'
                + '<span class="hyt-cat-an-bar" role="img" aria-label="' + esc(b.key + ': ' + num(b.n) + ' of ' + num(total) + ' rows') + '">'
                + '<i style="width:' + pct + '%"></i></span>'
                + '<span class="hyt-cat-an-n">' + num(b.n) + '</span>'
                + '</div>';
        }).join('')
            + (c.buckets.length > top.length ? '<p class="hyt-cat-an-rest">' + num(c.buckets.length - top.length) + ' more, ' + num(c.values) + ' in all</p>' : '')
            + (c.missing ? '<p class="hyt-cat-an-rest">' + num(c.missing) + ' rows record nothing here</p>' : '');
    }

    function analysisHtml(v, rows) {
        if (!rows || !rows.length) return '';
        var cols = v.columns || [];
        var countryCol = cols.filter(function (c) { return c.key === 'region'; })[0];
        var companyCol = cols.filter(function (c) { return c.key === 'provider' || c.key === 'company'; })[0];
        var total = rows.length;
        var byCountry = countryCol ? analysisBars(fieldCounts(rows, 'region', { countries: true }), total) : '';
        var byCompany = companyCol ? analysisBars(fieldCounts(rows, companyCol.key), total) : '';
        if (!byCountry && !byCompany) return '';
        var columns = cols.map(function (col) {
            var c = fieldCounts(rows, col.key);
            var filled = total - c.missing;
            var pct = total ? Math.round((filled / total) * 1000) / 10 : 0;
            return '<div class="hyt-cat-an-col">'
                + '<span class="hyt-cat-an-col-label" title="' + esc(col.label) + '">' + esc(col.label) + '</span>'
                + '<span class="hyt-cat-an-col-bar" role="img" aria-label="' + esc(col.label + ': ' + pct + '% of rows record a value') + '"><i style="width:' + pct + '%"></i></span>'
                + '<span class="hyt-cat-an-col-value">' + num(c.values) + '</span>'
                + '</div>';
        }).join('');
        return '<div class="hyt-cat-analysis" id="hyt-cat-analysis" aria-label="What this table holds, at a glance">'
            + (byCountry ? '<div class="hyt-cat-an-block"><h3>By country</h3>' + byCountry + '</div>' : '')
            + (byCompany ? '<div class="hyt-cat-an-block"><h3>By ' + esc(String(companyCol.label || 'company').toLowerCase()) + '</h3>' + byCompany + '</div>' : '')
            + '<div class="hyt-cat-an-block"><h3>By column</h3>' + columns
            + '<p class="hyt-cat-an-rest">the bar is the share of rows that record a value; the number is how many distinct values</p></div>'
            + '</div>';
    }

    function chartsHtml(v, rows) {
        var C = window.HYT_CHARTS;
        if (!rows || !C) return '';
        if (!v.charts || !v.charts.length) {
            return '<p class="hyt-chart-empty">' + esc(v.noChart || 'Nothing to chart in this table.') + '</p>';
        }
        var total = rows.length;
        return '<div class="hyt-chart-grid">' + v.charts.slice(0, 2).map(function (spec) {
            var c = fieldCounts(rows, spec.key, { countries: spec.countries });
            var topShare = c.buckets.length ? share(c.buckets[0].n, total) : '';
            return C.card({
                title: spec.label,
                /* the same count the strip prints for this field: the values that were recorded */
                /* the figure is printed by the same formatter the strip uses, so a field counted
                   1,178 times reads 1,178 in both places rather than 1178 above and 1,178 below */
                sub: c.values > 1 ? num(c.values) + (c.values === 1 ? ' value' : ' values') + (topShare ? ', the largest of them is ' + topShare : '') : '',
                body: chartBody(rows, spec),
                source: spec.key + ' in ' + (v.approvals ? 'the approvals store' : (v.source || v.file))
            });
        }).join('') + '</div>';
    }

    /* Figures that belong beside this screen but not inside its total. The Arabic catalogue is a
       whole second catalogue, so it is named with its own number and the words that say what it
       is; the hand-added rows the site no longer offers are named too, so a reader who opens
       manual-postings.json and counts 457 does not think this screen lost fifteen rows. */
    function extraNotesHtml(v, all) {
        if (v.key !== 'courses' || !all) return '';
        var out = '';
        if (state.arabic) {
            out += '<p class="hyt-cat-chart-note">'
                + num(state.arabic) + ' Arabic-language courses are a second catalogue, not translations of the first: '
                + 'their own list, not counted in the ' + num(all.length) + ' above. They are published at '
                + 'pages/courses.html?catalog=ar.</p>';
        }
        if (state.dropped) {
            out += '<p class="hyt-cat-chart-note">'
                + num(state.dropped) + ' hand-added rows are left out of every count on this screen: the link check '
                + 'recorded their link as dead. They stay in manual-postings.json and their own record says so.</p>';
        }
        return out;
    }

    /* ── the bar above the table, and what a row can do ──────────────────────── */
    function currentSort(v) {
        var key = state.sort[v.key];
        for (var i = 0; i < v.sorts.length; i++) if (v.sorts[i].key === key) return v.sorts[i];
        return v.sorts[0];
    }

    function toolbarHtml(v) {
        var q = state.query[v.key] || '';
        var sort = currentSort(v);
        return '<div class="hyt-cat-toolbar">'
            + '<label class="hyt-cat-toolbar-find"><span>Find a row</span>'
            + '<input type="search" data-search value="' + esc(q) + '" placeholder="' + esc(v.search.placeholder)
            + '" aria-label="' + esc(v.search.placeholder) + '"></label>'
            + '<label class="hyt-cat-view-filter"><span>Order</span>'
            + '<select data-sort aria-label="The order of the rows">'
            + v.sorts.map(function (s) {
                return '<option value="' + esc(s.key) + '"' + (s.key === sort.key ? ' selected' : '') + '>' + esc(s.label) + '</option>';
            }).join('')
            + '</select></label>'
            /* One control clears the search, the order and every filter at once: a reader who has
               narrowed a table three ways should not have to find three controls to undo it. */
            + '<button type="button" class="btn btn-secondary btn-sm hyt-cat-view-clear" data-clear>Clear filters</button>'
            + '</div>';
    }

    /* The rule, printed above the table, with the store the rows were actually read from. A table
       that cannot say what order it is in cannot be checked against the order it claims. */
    function orderRuleHtml(v, rows) {
        var out = '<p class="hyt-cat-order-rule">' + esc(currentSort(v).rule)
            + ' Read from ' + esc(sourceText(v)) + '.';
        /* the day the export wrote the set, where the set records one, so a reader can tell a
           stale table from a wrong one without leaving the screen */
        var stamp = stampFor(v);
        if (stamp) out += ' Data written ' + esc(day(stamp)) + '.';
        try {
            if (window.HYT_MIRROR_PARTIAL && window.HYT_MIRROR_PARTIAL[v.key]) {
                var loaded = (window.HYT_LOADED_TOTALS && window.HYT_LOADED_TOTALS[v.key]) || 0;
                var served = (window.HYT_SERVED_TOTALS && window.HYT_SERVED_TOTALS[v.key]) || 0;
                out += ' The API answered part of this list: ' + num(loaded) + ' of ' + num(served)
                    + ' rows, so a row past that is not in this table.';
            }
        } catch (e) { /* no totals published: the rule still stands */ }
        if (v.key === 'courses' && state.hiddenRead === 'failed') {
            out += ' The courses taken out of the catalogue could not be read, so a hidden course is not among these rows.';
        }
        if (v.key === 'courses' && state.hiddenRead === 'no-api') {
            out += ' No API is running, so the courses taken out of the catalogue cannot be listed here.';
        }
        return out + '</p>' + saidLine(v);
    }

    function saidLine(v) {
        var said = state.said && state.said.view === v.key ? state.said.text : '';
        return '<p class="hyt-cat-view-said" id="hyt-cat-view-said" role="status">' + esc(said) + '</p>';
    }

    function say(v, text) {
        state.said = { view: v.key, text: text };
        var line = document.getElementById('hyt-cat-view-said');
        if (line) line.textContent = text;
    }

    function searchRows(v, rows) {
        var q = String(state.query[v.key] || '').trim().toLowerCase();
        if (!q) return rows;
        var keys = (v.search && v.search.keys) || [];
        return rows.filter(function (r) {
            for (var i = 0; i < keys.length; i++) {
                var val = r[keys[i]];
                if (String(val == null ? '' : val).toLowerCase().indexOf(q) >= 0) return true;
            }
            return false;
        });
    }

    /* What a row's own decision says it is. A course that no decision was made about is visible,
       which is the column's default; a provider's status is whatever the registry records, and a
       build whose registry carries no status column says nothing rather than "active". */
    function rowState(v, row) {
        if (!v.remove) return '';
        if (v.remove.kind === 'provider') return String((row && row.status) || '').toLowerCase();
        return row && row.__state === 'hidden' ? 'hidden' : 'visible';
    }

    /* A row the decision has taken out of the catalogue is still in the table, in the order it
       belongs in, marked; it is not moved to the bottom and it is not hidden. */
    function isAway(v, row) {
        if (!v.remove) return false;
        return rowState(v, row) === v.remove.away;
    }

    function actionsHtml(v, row, at) {
        var st = rowState(v, row);
        var chip = '';
        if (v.remove && v.remove.kind !== 'provider' && st === 'hidden') chip = 'Hidden';
        if (v.remove && v.remove.kind === 'provider') {
            if (st === 'blocked') chip = 'Blocked';
            else if (st === 'paused') chip = 'Paused';
        }
        var href = v.open ? v.open(row) : '';
        var out = '<td class="hyt-cat-view-actions">';
        if (chip) out += '<span class="hyt-cat-row-state">' + esc(chip) + '</span>';
        if (href) out += '<a class="hyt-cat-row-act" href="' + esc(href) + '">Open</a>';
        /* A row an administrator added by hand lives in manual-postings.json, not in the catalogue
           table, so the retire route has nothing to write to and the press answered 404. It is not
           offered a control that cannot act on it; it says where it lives instead, which is the
           same rule the Jobs and Internships tables kept until they had a route of their own. */
        if (v.remove && String(row && row.addedBy || '') === 'Admin') {
            out += '<span class="hyt-cat-row-state">Added by hand</span>';
        } else if (v.remove) {
            var away = st === v.remove.away;
            out += '<button type="button" class="hyt-cat-row-act' + (away ? ' is-undo' : '') + '" data-act="'
                + (away ? 'restore' : 'remove') + '" data-at="' + at + '">'
                + ((v.remove.labels && (away ? v.remove.labels.back : v.remove.labels.away)) || (away ? 'Restore' : 'Remove'))
                + '</button>';
        }
        return out + '</td>';
    }

    /* Remove and Restore are the console's two existing catalogue decisions, and neither deletes
       anything: a course goes `hidden` and comes back `visible`, a provider goes `blocked` and
       comes back `active`. The site already reads both, so the decision is real, and the row
       stays where it is with the state on it, which is what makes it reversible. */
    function actOnRow(v, at, act) {
        var row = state.rows[at];
        if (!row || !v.remove) return;
        var id = v.remove.id(row);
        if (!id) { say(v, 'That row carries no id, so there is nothing to send.'); return; }
        if (window.HYT_READ_ONLY) {
            say(v, 'This page is read-only: no API answered, so a change made here would be this browser only.');
            return;
        }
        var S = window.HYT_SERVER;
        if (!S || typeof S.request !== 'function') {
            say(v, 'No API is running, so this table cannot be changed.');
            return;
        }
        var restore = act === 'restore';
        var value = restore ? v.remove.back : v.remove.away;
        /* A course, an internship and a job each have their own route under the same path shape
           and the same two values, so the address is built from the kind rather than chosen by a
           second rule that could drift from it. A provider is the other decision - blocked, not
           hidden - and keeps its own. */
        var byVisibility = v.remove.kind !== 'provider';
        var path = byVisibility
            ? '/admin/' + v.remove.kind + 's/' + encodeURIComponent(id) + '/visibility'
            : '/providers/' + encodeURIComponent(id) + '/status';
        var body = byVisibility ? { visibility: value } : { status: value };
        var pressed = document.querySelectorAll('#hyt-cat-view-panel [data-act]');
        pressed.forEach(function (b) { b.disabled = true; });
        S.request('PATCH', path, body).then(function () {
            if (byVisibility) row.__state = value; else row.status = value;
            say(v, ((v.remove.says && (restore ? v.remove.says.back : v.remove.says.away))
                || (restore ? 'Put back' : 'Taken out of the catalogue')) + ': ' + (row.title || row.name || id) + '.');
            /* the card's two counts are readings, and this decision changed both: they are re-read
               before the table is drawn, so the row and the number beside it move in one breath */
            var counts = v.remove.kind === 'course' ? refreshCounts() : Promise.resolve(null);
            return counts.then(function () {
                publish(v, state.data[v.key]);
                paintPanel(v, state.data[v.key]);
            });
        }, function (err) {
            say(v, 'The server refused that change: ' + String((err && err.message) || err));
            pressed.forEach(function (b) { b.disabled = false; });
        });
    }

    /* One row of the table. It is a function of its own because the scroll box paints a window of
       rows and repaints it as the reader moves, so the row markup is built in one place for the
       first paint and for every paint after it. */
    function catRowHtml(v, r, at) {
        return '<tr' + (isAway(v, r) ? ' class="is-away"' : '') + '>' + v.columns.map(function (c) {
                var val = r[c.key] == null ? '' : String(r[c.key]);
                /* a stored value is not a label: the site already maps the catalogue's faculty and
                   region codes to the words a reader sees, and this table reads them the same way */
                if (c.key === 'faculty' && window.hytFacultyLabel) val = window.hytFacultyLabel(val) || val;
                /* js/labels.js decides that "Other / not recorded" is not a place, so it prints as
                   the empty cell's words rather than as a region with a slash in its name */
                if (c.key === 'region' && window.HYT_LABELS && window.HYT_LABELS.region) val = window.HYT_LABELS.region(val);
                else if (c.key === 'region' && window.hytLabelCase) val = window.hytLabelCase(val) || val;
                var stored = val;
                /* The same two words arrive as Full-time, FullTime, Full-Time, full-time, Full time,
                   Contract Full time and fulltime_permanent. js/labels.js already decides what a
                   stored job type means - the job cards have read it that way all along - so this
                   column asks it instead of printing whichever spelling a row happens to carry. The
                   stored value stays on the cell, so nothing is lost by the tidier label. */
                if (c.jobType) {
                    val = (window.HYT_LABELS && window.HYT_LABELS.jobTypeLabel) ? window.HYT_LABELS.jobTypeLabel(stored) : stored;
                }
                /* `individual_publisher` is a database value, not a word; labels.text turns the
                   underscores into the words the charts and the provider page already print. */
                if (c.text) val = (window.HYT_LABELS && window.HYT_LABELS.text) ? window.HYT_LABELS.text(stored) : stored;
                /* an empty cell in a table reads as a fault. The words say what it is, in the same
                   words every other surface here uses for a value nobody recorded. */
                if (!String(val).trim()) {
                    return '<td class="hyt-cat-view-none">' + (c.key === 'addedBy' ? '' : 'not recorded') + '</td>';
                }
                if (c.key === 'posted_date') {
                    var t = val ? Date.parse(String(val).slice(0, 10) + 'T12:00:00') : NaN;
                    /* this read a variable declared inside tableHtml, so it threw a ReferenceError
                       on every job row and the jobs table painted no rows at all */
                    if (isFinite(t) && t < yearAgoCutoff(v)) {
                        /* one fact in the cell, the other on the hover: the date is what the column
                           says, and the age is what a reader learns when they ask this row */
                        return '<td title="Posted ' + esc(stored) + ' \u00b7 over a year old">'
                            + esc(val) + '</td>';
                    }
                }
                return '<td title="' + esc(stored) + '">' + esc(val) + '</td>';
            }).join('') + actionsHtml(v, r, at) + '</tr>';
    }

    /* Twelve months, measured from the data's own stamp rather than from this browser's clock: a
       row cannot be older than the file that carries it, and the file's date is the one the screen
       already prints above. One definition, because the row builder and the table both ask it and
       a second copy is how the two start disagreeing. */
    function yearAgoCutoff(v) {
        var stampDay = state.stamps[v.key] ? Date.parse(String(state.stamps[v.key]).slice(0, 10) + 'T12:00:00') : NaN;
        var asOf = isFinite(stampDay) ? stampDay : Date.now();
        return asOf - 365 * 24 * 60 * 60 * 1000;
    }

    function tableHtml(v, rows, chipsHtml) {
        if (!rows) return '<p class="hyt-cat-view-note">The file this table reads did not answer, so nothing is claimed about its rows.</p>';
        if (!rows.length) {
            return toolbarHtml(v) + orderRuleHtml(v, rows)
                + '<p class="hyt-cat-view-note">' + (v.key === 'postings'
                    ? 'No posting has been submitted by an employer yet. The zero is the answer, not a fault.'
                    : 'Nothing in this table matches what is asked for above.') + '</p>';
        }
        var head = v.columns.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('');
        /* Twelve months, measured from the data's own stamp rather than from this browser's clock:
           a row cannot be older than the file that carries it, and the file's date is the one the
           screen already prints above. Nothing is hidden by this - the row keeps its date and the
           count does not move - because a board that quietly drops an old posting is claiming a
           freshness it has not proven. */
        var body = '';
        /* One block: the bar above the rows, the rows, and the bar under them. The console lifts
           the table to the top of the page (js/admin-cat-pages.js, promoteTable) so a reader meets
           rows before preamble, and lifting the wrapper alone would leave the bar that narrows the
           table and the pager that moves through it stranded under the charts. The block travels
           as one piece, so the bar stays above the rows and the pager stays under them. */
        return '<div class="hyt-cat-view-block">'
            + (chipsHtml || '')
            + toolbarHtml(v)
            + orderRuleHtml(v, rows)
            + '<div class="hyt-cat-view-scroll" id="hyt-cat-view-scroll" data-zoom="' + zoomOf(v) + '">'
            + '<table class="hyt-cat-view-table">'
            + '<thead><tr>' + head + '<th>Actions</th></tr></thead><tbody></tbody></table></div>'
            + windowBarHtml(v, rows)
            + (v.noRemove ? '<p class="hyt-cat-view-note">' + esc(v.noRemove) + '</p>' : '')
            + '<p class="hyt-cat-view-note hyt-cat-scroll-hint" hidden>Scroll the table sideways for the rest of the columns; the row\u2019s actions stay on the right.</p>'
            + '</div>';
    }

    /* ── the pager, and the zoom ───────────────────────────────────────────────
       The range is the slice that is on screen, the page line says which page that is, and a
       control that cannot move is disabled rather than silently doing nothing. The zoom sits on
       the same bar because both answer the same question - how much of the table am I looking at
       - and its level is written onto the table's own wrapper, so the stylesheet and the script
       read one number instead of two. */
    function pageSizeOf(v) {
        var n = Number(state.size[v.key]) || 0;
        return PAGE_SIZES.indexOf(n) >= 0 ? n : PAGE_SIZES[0];
    }

    function zoomOf(v) {
        var n = Number(state.zoom[v.key]) || 0;
        return ZOOM_LEVELS.indexOf(n) >= 0 ? n : 100;
    }

    /* ── the rows on screen, and only those ─────────────────────────────────
       The table holds the whole filtered list - 10,563 rows on this build - and putting all of them
       in the DOM is what made paging look like the only option. It is not: the scroll box carries a
       spacer row as tall as the rows above the window and another as tall as the rows below it, and
       only the rows in view plus a few either side are real. The scroll position is the state, so
       there is no page number to get out of step with the list, and the bar reports the window the
       reader is actually looking at.

       This is the technique admin.html already uses for the console's other catalogue table
       (paintCatalogWindow), used here rather than a second one invented beside it. The row height
       is measured from the row this function painted, not assumed: the cells are single-line with
       an ellipsis, so a row is one height, and the measurement is what keeps the scrollbar from
       lying about where the end of the list is. No request is involved: the rows were read once and
       every window is painted from that same list. */
    var _winRowH = 0;
    var _winStart = -1;
    var _winCount = 0;
    /* the box height the last window was painted for, so a size change repaints it and an
       unchanged one does not */
    var _winViewH = -1;

    function paintCatWindow(v, list) {
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        var scroll = panel.querySelector('#hyt-cat-view-scroll');
        var tbody = panel.querySelector('.hyt-cat-view-table tbody');
        if (!scroll || !tbody || !list || !list.length) return;
        var total = list.length;
        var rowH = _winRowH || 34;
        var viewH = scroll.clientHeight || 600;
        _winViewH = scroll.clientHeight;
        var first = Math.max(0, Math.floor(scroll.scrollTop / rowH) - 5);
        var last = Math.min(total, first + Math.ceil(viewH / rowH) + 11);
        if (first === _winStart && last - first === _winCount && tbody.childNodes.length) {
            paintCatRange(first, last, total);
            return;
        }
        var out = '';
        if (first > 0) out += '<tr class="hyt-cat-view-spacer" aria-hidden="true" style="height:' + (first * rowH) + 'px"><td colspan="' + (v.columns.length + 1) + '"></td></tr>';
        for (var i = first; i < last; i++) out += catRowHtml(v, list[i], i);
        if (last < total) out += '<tr class="hyt-cat-view-spacer" aria-hidden="true" style="height:' + ((total - last) * rowH) + 'px"><td colspan="' + (v.columns.length + 1) + '"></td></tr>';
        tbody.innerHTML = out;
        _winStart = first;
        _winCount = last - first;
        var row = tbody.querySelector('tr:not(.hyt-cat-view-spacer)');
        if (row) {
            var measured = Math.round(row.getBoundingClientRect().height);
            if (measured > 0 && Math.abs(measured - rowH) > 1) {
                _winRowH = measured;
                _winStart = -1;
                paintCatWindow(v, list);
                return;
            }
        }
        paintCatRange(first, last, total);
    }

    function paintCatRange(first, last, total) {
        var out = document.getElementById('hyt-cat-view-range');
        if (!out) return;
        out.textContent = 'Rows ' + num(first + 1) + '\u2013' + num(last) + ' on screen of '
            + num(total) + ' in this table: scroll for the rest';
    }

    function bindCatWindow(v, list) {
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        var scroll = panel.querySelector('#hyt-cat-view-scroll');
        if (!scroll) return;
        _winStart = -1;
        _winCount = 0;
        if (!scroll.__hytCatWindow) {
            scroll.__hytCatWindow = true;
            scroll.addEventListener('scroll', function () {
                paintCatWindow(v, state.rows || []);
            }, { passive: true });
            /* THE WINDOW IS AS TALL AS THE BOX IT IS IN, and the box is not that height yet when
               the first paint measures it: the panel is built and painted in one pass, so the box
               is measured before the rows it will hold have given it its CSS height. Measured on
               bfa6a60b at 1280: the box stood 618px tall while the first paint had drawn 12 rows
               into it and the bar said "Rows 1-12 on screen of 33,087", and nothing repainted
               until the reader scrolled - a table with 400px of blank space under its last row.
               The scroll position is not the only thing that moves the window: the box's size
               does too, so the paint follows both. It repaints only when the height really
               changed, or writing rows into the box would repaint it again for ever. */
            if (typeof ResizeObserver === 'function') {
                var observer = new ResizeObserver(function () {
                    if (scroll.clientHeight === _winViewH) return;
                    _winStart = -1;
                    paintCatWindow(v, state.rows || []);
                });
                observer.observe(scroll);
            }
        }
        paintCatWindow(v, list);
    }

    /* ── the bar under the rows ────────────────────────────────────────
       There are no page buttons any more. The table holds the whole filtered list and the scroll
       box paints the rows that are on screen plus a few either side, so the only number the bar
       has to carry is the window the reader is looking at against the list they are in. The zoom
       stays, because it moves the row height and the text size together and the window measures
       the row it painted rather than assuming one. */
    function windowBarHtml(v, rows) {
        var total = rows.length;
        return '<div class="hyt-pagination-bar hyt-cat-view-pager">'
            + '<span class="hyt-page-info" id="hyt-cat-view-range">'
            +   (total ? 'All ' + num(total) + ' rows are in this table: scroll for the rest' : 'No rows match these filters')
            + '</span>'
            + '<span class="hyt-cat-view-pager-controls">'
            +   '<span class="hyt-cat-view-zoom" role="group" aria-label="Zoom the table: the rows and the text scale together">'
            +     '<span class="hyt-cat-view-filter-label">Zoom</span>'
            +     ZOOM_LEVELS.map(function (z) {
                return '<button type="button" class="hyt-zoom-btn" data-zoom="' + z + '" aria-pressed="' + (z === zoomOf(v) ? 'true' : 'false') + '">' + z + '%</button>';
            }).join('')
            +   '</span>'
            + '</span>'
            + '</div>';
    }

    /* The address carries the table, the search, the order, the filters, the page, the page size
       and the zoom, so a view can be linked and a reload lands on the same rows. replaceState: a
       keystroke is not a navigation, and Back should leave the console rather than walk back
       through what was typed. */
    function syncViewUrl(v) {
        try {
            var url = new URL(window.location.href);
            var p = url.searchParams;
            if (v.key === 'courses') p.delete('view'); else p.set('view', v.key);
            var q = String(state.query[v.key] || '').trim();
            if (q) p.set('q', q); else p.delete('q');
            var sort = state.sort[v.key];
            if (sort) p.set('sort', sort); else p.delete('sort');
            (v.filters || []).forEach(function (flt) {
                var key = 'f.' + flt.key;
                var val = (state.filters[v.key] || {})[flt.key];
                if (val && val !== 'All') p.set(key, val); else p.delete(key);
            });
            var page = Number(state.page[v.key]) || 1;
            if (page > 1) p.set('page', String(page)); else p.delete('page');
            var size = pageSizeOf(v);
            if (size !== PAGE_SIZES[0]) p.set('size', String(size)); else p.delete('size');
            var zoom = zoomOf(v);
            if (zoom !== 100) p.set('zoom', String(zoom)); else p.delete('zoom');
            window.history.replaceState({ hytCatView: v.key }, '', url.href);
        } catch (e) { /* no history API: the table still works */ }
    }

    /* Read the address back into the table before the first draw. A value in the address wins;
       otherwise the page size and the zoom this browser last used; otherwise the defaults. */
    function readViewUrlState() {
        var p;
        try { p = new URLSearchParams(window.location.search); } catch (e) { p = null; }
        var size = Number(p && p.get('size'));
        var zoom = Number(p && p.get('zoom'));
        if (PAGE_SIZES.indexOf(size) < 0) {
            try { size = Number(localStorage.getItem(PAGE_SIZE_KEY)); } catch (e) { size = NaN; }
        }
        if (ZOOM_LEVELS.indexOf(zoom) < 0) {
            try { zoom = Number(localStorage.getItem(ZOOM_KEY)); } catch (e) { zoom = NaN; }
        }
        if (PAGE_SIZES.indexOf(size) >= 0) VIEWS.forEach(function (v) { state.size[v.key] = size; });
        if (ZOOM_LEVELS.indexOf(zoom) >= 0) VIEWS.forEach(function (v) { state.zoom[v.key] = zoom; });
        if (!p) return;
        var key = wantedView();
        var v = defOf(key);
        var q = p.get('q');
        if (q) state.query[v.key] = q;
        var sort = p.get('sort');
        if (sort) state.sort[v.key] = sort;
        (v.filters || []).forEach(function (flt) {
            var val = p.get('f.' + flt.key);
            if (!val) return;
            state.filters[v.key] = state.filters[v.key] || {};
            state.filters[v.key][flt.key] = val;
        });
        var page = Number(p.get('page'));
        if (isFinite(page) && page >= 1) state.page[v.key] = Math.floor(page);
    }

    /* ── one view at a time ─────────────────────────────────────────────────── */
    function read(view) {
        var v = view || defOf(wantedView());
        /* One read per table, shared while it is in flight. The panel asks for the table it is
           opening and the bar asks for each table's count; those two used to start two reads of
           the same file, and each painted its own answer over the other. */
        if (state.pending[v.key]) return state.pending[v.key];
        if (state.data[v.key] !== undefined) return Promise.resolve(state.data[v.key]);
        var rows;
        if (v.approvals) {
            var A = window.HYT_APPROVALS;
            rows = Promise.resolve((A ? (A.readPosts() || []) : []).map(function (p) {
                var st = '';
                try { st = (A.stateOf(p) || {}).status || ''; } catch (e) { st = ''; }
                return { title: p.title || '', company: p.company || p.orgName || '', state: (window.HYT_LABELS && window.HYT_LABELS.labelCase) ? window.HYT_LABELS.labelCase(st) : '', submitted: p.createdAt || p.date || '' };
            }));
            state.stamps[v.key] = '';
        } else {
            rows = readDataFile(v.file)
                .then(function (d) {
                    if (!d) return null;
                    /* The stamp is this file's own date, never the jobs file's: a row read from counts.json or
                       providers.json is dated from the `generated` that file carries, and the jobs file's
                       meta.generated belongs to the page that lists postings (tests/date-fields.test.js).
                       A file that keeps its stamp one level down is still read here: jobs-live.json carries
                       it at meta.generated, and reading only the top level printed "not recorded in the
                       file" over a file that records the day. */
                    state.stamps[v.key] = (d && (d.generated || (d.meta && d.meta.generated))) || '';
                    var base = (v.pick(d) || []).map(function (r) {
                        if (!v.manual) return r;
                        var copy = {}; for (var k in r) copy[k] = r[k];
                        copy.addedBy = 'Catalogue';
                        return copy;
                    });
                    if (!v.manual) return base;
                    return readDataFile('manual-postings.json')
                        .then(function (m) { return m || { rows: [] }; })
                        .then(function (m) {
                            var courses = ((m && m.rows) || []).filter(function (row) { return (row.kind || 'course') === 'course'; });
                            /* The site already refuses to list a hand-added row whose link the
                               health pass recorded as dead (js/manual-postings.js, showable). A
                               table that counted those rows would print a course total no other
                               surface prints - 10,520 here against 10,505 on the courses page -
                               so the same rule is applied to the same rows, here, once. */
                            var live = courses.filter(showable);
                            state.dropped = courses.length - live.length;
                            return base.concat(live.map(function (row) {
                                var copy = {}; for (var k in row) copy[k] = row[k];
                                copy.addedBy = 'Admin';
                                return copy;
                            }));
                        })
                        .catch(function () { return base; });
                })
                .catch(function () { return null; });
        }
        /* The Arabic-language catalogue is a second catalogue, not a set of translations, and it is
           not part of the courses total on any surface. This screen names it in its own words and
           in its own figure rather than folding its 1,757 rows into 10,505, and it counts them from
           the file the public Arabic list reads, not from a summary. */
        if (v.key === 'courses') {
            rows = rows.then(function (list) {
                return readDataFile('courses-arabic.json')
                    .then(function (d) {
                        var a = Array.isArray(d) ? d : ((d && d.rows) || []);
                        state.arabic = a.filter(function (x) { return x && x.compact === true; }).length || a.length || 0;
                        return list;
                    })
                    .catch(function () { state.arabic = null; return list; });
            });
        }
        /* The hidden set is asked for by kind: a course, a job and an internship each answer their
           own list, so a row taken out of Jobs comes back into Jobs and not into the courses table.
           Called for all three because all three offer Remove, and a row this screen can hide and
           then loses on the next reload is a one-way door with no Restore on it. */
        if (v.remove && v.remove.kind !== 'provider') {
            rows = rows.then(function (list) { return withHidden(v, list); });
        }
        var pending = rows.then(function (list) {
            state.data[v.key] = list;
            state.pending[v.key] = null;
            return list;
        }, function (err) {
            state.pending[v.key] = null;
            throw err;
        });
        state.pending[v.key] = pending;
        return pending;
    }

    /* The two counts the card prints are the server's, and a decision just changed them, so the
       refresh re-asks the two questions the load asks: how many courses are hidden, and how many
       the site is serving. One response cannot carry both totals, so a refresh costs two small
       reads on an admin action rather than a new route or a number worked out in the browser. */
    function refreshCounts() {
        var S = window.HYT_SERVER;
        if (!S || typeof S.request !== 'function') return Promise.resolve(null);
        return S.request('GET', '/admin/courses?visibility=hidden&limit=200').then(function (j) {
            state.hiddenTotal = Number((j && j.total) || 0) || 0;
            state.hiddenRead = 'ok';
            return readServed();
        }, function () {
            return null;
        });
    }

    /* The number the public catalogue would answer with. The card at the head of the section
       prints the export's own counts, which never move when a course is taken out; this is the
       other half of that sentence, so the two cannot be read as one number. */
    function readServed() {
        var S = window.HYT_SERVER;
        if (!S || typeof S.request !== 'function') { state.served = null; return Promise.resolve(null); }
        return S.request('GET', '/admin/courses?visibility=visible&limit=1').then(function (j) {
            var t = Number(j && j.total);
            state.served = isFinite(t) ? t : null;
            return state.served;
        }, function () {
            state.served = null;
            return null;
        });
    }

    /* The rows an administrator took out of the catalogue are not in any list the site serves to
       a learner - that is what taking one out means - so the table asks for that set by name and
       keeps the row, marked, where a Restore can reach it. A console with no API behind it has no
       such read, and says so rather than pretending the catalogue holds nothing hidden. */
    function withHidden(v, list) {
        if (!list) return list;
        if (!v || !v.remove || v.remove.kind === 'provider') return list;
        var kind = v.remove.kind;
        var S = window.HYT_SERVER;
        if (!S || typeof S.request !== 'function') {
            if (kind === 'courses') state.hiddenRead = 'no-api';
            return list;
        }
        return S.request('GET', '/admin/' + kind + 's?visibility=hidden&limit=200').then(function (j) {
            /* the list comes back under its own plural key - courses, jobs, internships - and the
               courses answer is the one that has also answered to `rows` */
            var hidden = (j && (j[kind + 's'] || j.courses || j.rows)) || [];
            var seen = {};
            list.forEach(function (r) { if (r && r.id) seen[String(r.id)] = 1; });
            var extra = hidden.filter(function (r) { return r && r.id && !seen[String(r.id)]; }).map(function (r) {
                var copy = {};
                for (var k in r) copy[k] = r[k];
                copy.addedBy = 'Catalogue';
                copy.__state = 'hidden';
                return copy;
            });
            /* The two numbers on the courses card are the courses numbers: how many courses are
               hidden, and how many the site is serving. A decision on another table does not move
               either, so only the courses read writes them. */
            if (kind !== 'courses') return list.concat(extra);
            state.hiddenRead = 'ok';
            state.hiddenTotal = Number((j && j.total) || hidden.length) || 0;
            /* and how many the site is serving at all, which is the database's visible count and
               the one number on this screen a reader can check against the public catalogue */
            return readServed().then(function () { return list.concat(extra); });
        }, function () {
            /* the read failed: the table still draws, and the line under it says the hidden set
               was not read, which is a fact about this screen and not about the catalogue */
            if (kind === 'courses') state.hiddenRead = 'failed';
            return list;
        });
    }

    /* The site's own test for a hand-added row that is still offered, read from the row's own
       health record. Kept identical to js/manual-postings.js on purpose: two definitions of "still
       live" would be two course totals again. */
    function showable(row) {
        var verdict = row && row.verification && row.verification.verdict;
        return String(verdict || '') !== 'dead';
    }

    /* The bar a reader sees is the console's own (js/admin-cat-pages.js), which moves this
       module's strip into it and adds three pages of its own. That module owns which tab is
       underlined, because it is the one that finishes last; this one says which view it is
       showing and leaves the marking alone, so the underline and the panel cannot disagree. */
    function announce() {
        try { document.dispatchEvent(new CustomEvent('hyt:cat-view', { detail: { key: state.view } })); } catch (e) {}
    }

    function show(key) {
        /* The older word for a table is mapped here as well as in wantedView(), because this is the
           one way in: the console's own bar and its section router call show() with the name they
           hold, and ?table=items is one of those names. Without this the word reached defOf(),
           which does not know it and answers with VIEWS[0] - so the link landed on the courses
           table only because courses happened to be first, and a reordering of VIEWS would have
           sent it somewhere else with nothing failing. */
        key = TABLE_ALIAS[key] || key;
        /* People is the one table on this page this module does not draw. Its markup is the
           console's own accounts table, so switching to it steps this panel aside and shows that
           one, and switching to any other view steps it back. */
        if (key === 'people') {
            state.view = 'people';
            var own = document.getElementById('admin-catalog-subpanel-people');
            var mine = document.getElementById('hyt-cat-view-panel');
            if (mine) mine.hidden = true;
            if (own) own.hidden = false;
            announce();
            var figures0 = document.getElementById('admin-cat-figures');
            if (figures0) figures0.style.display = 'none';
            try { renderAdminUsersTable(); } catch (e) { /* the table keeps what it drew */ }
            try {
                var url0 = new URL(window.location.href);
                url0.searchParams.set('view', 'people');
                window.history.replaceState({ hytCatView: 'people' }, '', url0.href);
            } catch (e) { /* no history API: the table still switches */ }
            return;
        }
        var people0 = document.getElementById('admin-catalog-subpanel-people');
        if (people0) people0.hidden = true;
        /* ...and the catalogue's figures card comes back with the catalogue's tables. */
        var figures1 = document.getElementById('admin-cat-figures');
        if (figures1) figures1.style.display = '';
        var v = defOf(key);
        state.view = v.key;
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        panel.hidden = false;
        announce();
        var currentTab = document.getElementById('hyt-cat-view-' + v.key);
        if (currentTab) panel.setAttribute('aria-labelledby', currentTab.id);
        syncViewUrl(v);

        panel.innerHTML = numbersHtml(v, state.data[v.key] === undefined ? null : filtered(v, state.data[v.key]))
            + '<p class="hyt-cat-view-note">Reading the table\u2026</p>';
        /* The card's fourth tile is the one figure that comes from the server rather than the files
           - what the catalogue is serving now - and it was only ever asked for on a refresh, so on a
           plain load it sat as a dash while the other three answered. It is asked for once, on the
           courses table, and the card repaints from the read the table already made. */
        if (v.key === 'courses' && state.served == null) {
            readServed().then(function () {
                if (state.data[v.key] !== undefined) publish(v, state.data[v.key]);
            }, function () { /* the dash stays: a count nobody read is not printed */ });
        }
        read(v).then(function (all) {
            publish(v, all);
            if (state.view !== v.key) return;
            paintPanel(v, all);
        });
    }

    function paintPanel(v, all) {
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        /* A table that could not be read is null, not empty: read() resolves null when the fetch
           answers with an error, and on a page that is redirecting to sign-in the fetch is
           cancelled on the way out. filtered() passes a null straight back, so this drew
           .slice() of null and threw - the only page in the product that errored on load, and it
           did it before it had done its job. The panel now says what happened instead of throwing. */
        if (!all) {
            state.rows = [];
            panel.innerHTML = numbersHtml(v, null)
                + '<p class="hyt-cat-view-note">This table could not be read just now. Reload the page to try again.</p>';
            return;
        }
        var rows = filtered(v, all);
        /* the order and the search are applied to what is on the screen, and the charts, the strip
           and the numbers keep reading the whole table: a chart of the twelve rows a search left
           would be a chart of the search, not of the catalogue */
        var list = searchRows(v, rows).slice().sort(currentSort(v).cmp);
        state.rows = list;
        /* The page is a slice of the filtered, searched and ordered list, so the range the bar
           prints and the rows in the table cannot disagree, and a page number left over from a
           longer list is pulled back inside the new one. */
        /* The strip lives outside the panel on purpose: the console's bar module lifts the table to
           the top of the panel, so anything drawn inside it ends up under the table. It sits between
           the figures card and the table, which is where a summary of the rows belongs. */
        var strip = document.getElementById('hyt-cat-analysis');
        var html = analysisHtml(v, rows);
        if (html) {
            if (!strip) {
                strip = document.createElement('div');
                var figs = document.getElementById('admin-cat-figures');
                var anchor = figs && figs.parentNode ? figs.parentNode : panel.parentNode;
                if (figs && figs.nextSibling) anchor.insertBefore(strip, figs.nextSibling);
                else anchor.appendChild(strip);
            }
            strip.outerHTML = html;
        } else if (strip) {
            strip.remove();
        }
        panel.innerHTML = numbersHtml(v, rows)
            + figuresHtml(v, rows)
            + extraNotesHtml(v, all)
            + chartsHtml(v, rows)
            + filtersHtml(v, all)
            + tableHtml(v, list, chipRowHtml(v, all))
            + (list.length ? '<div class="hyt-cat-view-foot"><button type="button" class="btn btn-secondary btn-sm" id="hyt-cat-view-export">Export all ' + num(list.length) + ' rows (CSV)</button></div>' : '');
        var ex = document.getElementById('hyt-cat-view-export');
        if (ex) ex.addEventListener('click', function () { exportCsv(v, list); });
        /* the console's shapes grow from zero when they are armed; a card drawn after the page
           loaded is not armed by the page's own pass, so it is armed here */
        try { if (window.HYT_CHARTS && window.HYT_CHARTS.arm) window.HYT_CHARTS.arm(panel); } catch (e) {}
        var count = document.querySelector('[data-view-count="' + v.key + '"]');
        if (count && all) count.textContent = num(all.length);
        panel.querySelectorAll('[data-filter]').forEach(function (sel) {
            sel.addEventListener('change', function () {
                state.filters[v.key] = state.filters[v.key] || {};
                state.filters[v.key][sel.getAttribute('data-filter')] = sel.value;
                state.page[v.key] = 1;
                paintPanel(v, all);
            });
        });
        panel.querySelectorAll('[data-chip]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                state.filters[v.key] = state.filters[v.key] || {};
                state.filters[v.key][btn.getAttribute('data-chip')] = btn.getAttribute('data-chip-value');
                state.page[v.key] = 1;
                paintPanel(v, all);
            });
        });
        var sortSel = panel.querySelector('[data-sort]');
        if (sortSel) {
            sortSel.addEventListener('change', function () {
                state.sort[v.key] = sortSel.value;
                state.page[v.key] = 1;
                paintPanel(v, all);
            });
        }
        var clearBtn = panel.querySelector('[data-clear]');
        if (clearBtn) {
            clearBtn.addEventListener('click', function () {
                state.query[v.key] = '';
                delete state.sort[v.key];
                state.filters[v.key] = {};
                state.page[v.key] = 1;
                paintPanel(v, all);
            });
        }
        /* Typing redraws the table, which replaces the input the reader is typing into. The field
           is focused again with the caret at the end of what they typed, so a search reads as a
           search and not as a box that empties itself on the first letter. */
        var find = panel.querySelector('[data-search]');
        if (find) {
            find.addEventListener('input', function () {
                state.query[v.key] = find.value;
                state.page[v.key] = 1;
                paintPanel(v, all);
                var again = document.querySelector('#hyt-cat-view-panel [data-search]');
                if (again) {
                    again.focus();
                    try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { /* not a text input */ }
                }
            });
        }
        panel.querySelectorAll('.hyt-zoom-btn[data-zoom]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var z = Number(btn.getAttribute('data-zoom'));
                if (ZOOM_LEVELS.indexOf(z) < 0) return;
                state.zoom[v.key] = z;
                try { localStorage.setItem(ZOOM_KEY, String(z)); } catch (e) { /* storage blocked */ }
                var wrapEl = panel.querySelector('#hyt-cat-view-scroll');
                if (wrapEl) wrapEl.setAttribute('data-zoom', String(z));
                /* the level moves the row height, so the painted window is re-measured rather
                   than left at the height of the level before it */
                _winRowH = 0;
                bindCatWindow(v, list);
                panel.querySelectorAll('.hyt-zoom-btn[data-zoom]').forEach(function (b) {
                    b.setAttribute('aria-pressed', String(b.getAttribute('data-zoom')) === String(z) ? 'true' : 'false');
                });
                syncViewUrl(v);
            });
        });
        syncViewUrl(v);
        /* The rows themselves. Everything above only decides which list the table holds; this
           paints the window of it that is on screen, and the box repaints that window as the
           reader scrolls. */
        bindCatWindow(v, list);
        /* The hint is only true when the table is actually wider than the box it sits in, so it
           is measured rather than guessed at from the column count. */
        var wrap = panel.querySelector('.hyt-cat-view-scroll');
        var hint = panel.querySelector('.hyt-cat-scroll-hint');
        if (wrap && hint) hint.hidden = wrap.scrollWidth <= wrap.clientWidth + 2;
        panel.querySelectorAll('[data-act]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                actOnRow(v, Number(btn.getAttribute('data-at')), btn.getAttribute('data-act'));
            });
        });
    }

    /* The export writes every row the bar leaves, in the order the table is in, with the columns
       the table prints: an export that carried a different set, or a different order, would be a
       second silent answer to the question the table just answered. The button carries the count
       so the reader knows it is the whole result and not the page of it above them. */
    function exportCsv(v, rows) {
        var cell = function (val) { return '"' + String(val == null ? '' : val).replace(/"/g, '""') + '"'; };
        var lines = [v.columns.map(function (c) { return cell(c.label); }).join(',')];
        rows.forEach(function (r) {
            lines.push(v.columns.map(function (c) { return cell(r[c.key]); }).join(','));
        });
        var blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'hyt-' + v.key + '.csv';
        document.body.appendChild(a);
        a.click();
        window.setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function boot() {
        /* The address is read before the first table is drawn, so a linked view opens on the page
           and the filters it names instead of flashing page one first. */
        readViewUrlState();
        build();
        if (!document.getElementById('hyt-cat-view-panel')) return;
        /* The section's own three tables are two of these five under other names - course records
           is Courses, the provider registry is Providers - and the third, the hand-added rows, is a
           filter on Courses. A page that offers two doors to one table is the duplication he keeps
           spotting, so the older rendering steps aside; its data and its renderers are untouched. */
        var oldBar = document.querySelector('.hyt-cat-switch');
        if (oldBar) oldBar.remove();
        ['items', 'courses', 'providers'].forEach(function (k) {
            var p = document.getElementById('admin-catalog-subpanel-' + k);
            if (p) p.remove();
        });
        var wanted = wantedView();
        /* the export's own date is one small file, and the rule above the table prints it: it is
           read before the first table is drawn so the first paint is not missing a number the
           second one would have */
        exportCounts().then(function () { show(wanted); }, function () { show(wanted); });
        VIEWS.forEach(function (v) {
            if (v.key === wanted) return;
            readFor(v);
        });
    }

    /* The figures card at the head of the section carries the rows these tables hold, so the read
       that counts a table publishes it: one read, two places that print it, and the card can never
       say something the table under it does not. The courses table is the collected catalogue plus
       the rows an administrator typed, so how many of the two it holds is published beside it. */
    function publish(v, rows) {
        if (!rows) return;
        var pub = window.__hytCatTableRows || (window.__hytCatTableRows = {});
        var changed = pub[v.key] !== rows.length;
        pub[v.key] = rows.length;
        if (v.key === 'courses') {
            var admin = rows.filter(function (r) {
                return r && String(r.addedBy || '').toLowerCase() === 'admin';
            }).length;
            if (pub.coursesAdmin !== admin) changed = true;
            pub.coursesAdmin = admin;
            /* the two numbers that move when a course is taken out, published from the read that
               already asked the server for them */
            var served = state.served == null ? null : Number(state.served);
            var hidden = state.hiddenTotal == null ? null : Number(state.hiddenTotal);
            if (pub.coursesServed !== served || pub.coursesHidden !== hidden) changed = true;
            pub.coursesServed = served;
            pub.coursesHidden = hidden;
        }
        if (changed) { try { document.dispatchEvent(new CustomEvent('hyt:catrows')); } catch (e) {} }
    }

    function readFor(v) {
        if (v.approvals) {
            var A = window.HYT_APPROVALS;
            var n = A ? (A.readPosts() || []).length : 0;
            var el = document.querySelector('[data-view-count="postings"]');
            if (el) el.textContent = num(n);
            return;
        }
        /* The count on the bar is the count of that table, so it goes through the same read the
           table itself uses - including the hand-added rows in Courses. A bar that printed 10,063
           over a table holding 10,520 would be the same catalogue counted two ways on one screen. */
        read(v).then(function (rows) {
            var el = document.querySelector('[data-view-count="' + v.key + '"]');
            if (el && rows) el.textContent = num(rows.length);
            /* The figures card at the head of the section carries the rows these tables hold, so
               the read that counts a table publishes it: one read, two places that print it, and
               the card can never say something the table under it does not. */
            publish(v, rows);
        }).catch(function () { /* the dash stays: a count nobody read is not printed */ });
    }

    /* One way in from the rest of the console: the overview's Manage controls open this page on
       its accounts table, and they must not have to know how this bar is built. */
    window.HYT_CAT_VIEWS = { show: show };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
