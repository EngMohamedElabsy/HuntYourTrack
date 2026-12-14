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
 *   3. the table;
 *   4. the export, which writes exactly the rows the table is showing.
 *
 * The address follows the view (?view=jobs), so Back, a reload and a pasted link all land on the
 * same table.
 */
(function (window, document) {
    'use strict';

    var BASE = /\/pages\//.test(window.location.pathname) ? '../data/' : 'data/';
    var ROWS_SHOWN = 12;

    /* The five, in the order he named them. `rows` is what the file holds, `columns` is what this
       screen draws from it - every column named here is a field the file really carries. */
    var VIEWS = [
        {
            key: 'courses', label: 'Courses', file: 'courses-catalog.json', manual: true,
            /* Two files feed this table: the collected catalogue and the rows an administrator
               added by hand. Both are named wherever the screen says where it read, because a
               source line that named one of two files would be a half-truth about the rows. */
            source: 'courses-catalog.json + manual-postings.json',
            stampMissing: 'not recorded in the catalogue file',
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
            filters: [{ key: 'addedBy', label: 'Added by', options: ['All', 'Catalogue', 'Admin'] }],
            figures: [
                { label: 'Courses', kind: 'rows' },
                { label: 'Providers behind them', kind: 'distinct', key: 'provider' },
                /* a country field, so a region name in it is not counted as a country */
                { label: 'Countries', kind: 'distinct', key: 'region', countries: true },
                { label: 'Added by admin', kind: 'value', key: 'addedBy', value: 'Admin' }
            ],
            charts: [{ key: 'region', label: 'By country', countries: true }, { key: 'provider', label: 'By provider' }]
        },
        {
            key: 'internships', label: 'Internships', file: 'opportunities.json',
            pick: function (d) { return Array.isArray(d) ? d : (d.rows || d.items || []); },
            columns: [
                { key: 'title', label: 'Title' },
                { key: 'orgName', label: 'Organisation' },
                { key: 'type', label: 'Type' },
                { key: 'region', label: 'Country or region' },
                { key: 'deadline', label: 'Deadline' }
            ],
            figures: [
                { label: 'Internships', kind: 'rows' },
                { label: 'Organisations', kind: 'distinct', key: 'orgName' },
                { label: 'Regions', kind: 'distinct', key: 'region' }
            ],
            charts: [{ key: 'region', label: 'By region' }, { key: 'orgName', label: 'By organisation' }]
        },
        {
            key: 'jobs', label: 'Jobs', file: 'jobs-live.json',
            pick: function (d) { return Array.isArray(d) ? d : (d.jobs || d.rows || []); },
            columns: [
                { key: 'title', label: 'Title' },
                { key: 'company', label: 'Company' },
                { key: 'country', label: 'Country' },
                /* one column, eight spellings of the same two words: one label per meaning */
                { key: 'employment_type', label: 'Type', jobType: true },
                { key: 'posted_date', label: 'Posted' }
            ],
            figures: [
                { label: 'Jobs', kind: 'rows' },
                { label: 'Employers', kind: 'distinct', key: 'company' },
                { label: 'Countries', kind: 'distinct', key: 'country', countries: true }
            ],
            charts: [{ key: 'country', label: 'By country', countries: true }, { key: 'company', label: 'By employer' }]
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
                { label: 'Providers', kind: 'rows' },
                { label: 'With courses', kind: 'nonEmpty', key: 'course_count' },
                { label: 'Countries', kind: 'distinct', key: 'country', countries: true }
            ],
            charts: [{ key: 'country', label: 'By country', countries: true }, { key: 'type', label: 'By type', text: true }]
        },
    ];

    var state = { view: 'courses', data: {}, stamps: {}, filters: {} };

    /* A link made tonight says ?table=providers. It is the same question in an older word, so it is
       mapped to the view that answers it rather than landing on a blank screen. */
    var TABLE_ALIAS = { items: 'courses', courses: 'courses', providers: 'providers' };

    function wantedView() {
        var params = new URLSearchParams(window.location.search);
        var v = params.get('view');
        if (v) return v;
        var t = params.get('table');
        if (t && TABLE_ALIAS[t]) return TABLE_ALIAS[t];
        return 'courses';
    }

    function filtered(v, rows) {
        if (!rows) return rows;
        var f = state.filters[v.key] || {};
        if (!v.filters) return rows;
        return rows.filter(function (r) {
            for (var i = 0; i < v.filters.length; i++) {
                var key = v.filters[i].key;
                var pick = f[key];
                if (pick && pick !== 'All' && String(r[key] || '') !== pick) return false;
            }
            return true;
        });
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
            + VIEWS.map(function (v) {
                return '<button type="button" class="hyt-cat-view-tab" role="tab" id="hyt-cat-view-' + v.key + '"'
                    + ' aria-selected="false" data-view="' + v.key + '">' + v.label
                    + ' <em class="hyt-cat-view-count" data-count="' + v.key + '">\u2014</em></button>';
            }).join('')
            + '</div>'
            + '<div class="hyt-cat-view-panel" id="hyt-cat-view-panel" role="tabpanel" aria-live="polite"></div>';
        var head = anchor.querySelector('.hyt-ws-header');
        if (head && head.nextSibling) anchor.insertBefore(sec, head.nextSibling);
        else anchor.insertBefore(sec, anchor.firstChild);

        sec.querySelectorAll('.hyt-cat-view-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { show(btn.getAttribute('data-view')); });
        });
    }

    /* ── the numbers block, read from the table ─────────────────────────────── */
    function numbersHtml(v, rows, stamp) {
        var measured = rows != null;
        return '<div class="hyt-cat-numbers">'
            + '<div class="hyt-cat-number"><span class="hyt-cat-number-label">Rows</span>'
            + '<span class="hyt-cat-number-value">' + (measured ? num(rows.length) : 'not measured') + '</span></div>'
            + '<div class="hyt-cat-number"><span class="hyt-cat-number-label">Columns</span>'
            + '<span class="hyt-cat-number-value">' + (measured ? num(v.columns.length) : 'not measured') + '</span></div>'
            + '<div class="hyt-cat-number"><span class="hyt-cat-number-label">Data written</span>'
            + '<span class="hyt-cat-number-value">' + (stamp ? esc(day(stamp)) : esc(v.stampMissing || 'not recorded in the file')) + '</span></div>'
            + '<div class="hyt-cat-number"><span class="hyt-cat-number-label">Source</span>'
            + '<span class="hyt-cat-number-value">' + esc(v.approvals ? 'the approvals store' : (v.source || v.file)) + '</span></div>'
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
                    + (c.regions ? ', ' + (c.regions === 1 ? '1 row names a region' : num(c.regions) + ' rows name a region') : '')
                    + (c.missing ? ', ' + (c.missing === 1 ? '1 row records none' : num(c.missing) + ' rows record none') : '');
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
                ? '1 row in ' + num(total) + ' names a region'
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

    function tableHtml(v, rows) {
        if (!rows) return '<p class="hyt-cat-view-note">The file this table reads did not answer, so nothing is claimed about its rows.</p>';
        if (!rows.length) {
            return '<p class="hyt-cat-view-note">' + (v.key === 'postings'
                ? 'No posting has been submitted by an employer yet. The zero is the answer, not a fault.'
                : 'The file holds no rows.') + '</p>';
        }
        var head = v.columns.map(function (c) { return '<th>' + esc(c.label) + '</th>'; }).join('');
        /* Twelve months, measured from the data's own stamp rather than from this browser's clock:
           a row cannot be older than the file that carries it, and the file's date is the one the
           screen already prints above. Nothing is hidden by this - the row keeps its date and the
           count does not move - because a board that quietly drops an old posting is claiming a
           freshness it has not proven. */
        var stampDay = state.stamps[v.key] ? Date.parse(String(state.stamps[v.key]).slice(0, 10) + 'T12:00:00') : NaN;
        var asOf = isFinite(stampDay) ? stampDay : Date.now();
        var yearAgo = asOf - 365 * 24 * 60 * 60 * 1000;
        var body = rows.slice(0, ROWS_SHOWN).map(function (r) {
            return '<tr>' + v.columns.map(function (c) {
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
                if (c.key === 'posted_date' || c.key === 'deadline') {
                    var t = val ? Date.parse(String(val).slice(0, 10) + 'T12:00:00') : NaN;
                    if (isFinite(t) && t < yearAgo) {
                        return '<td title="' + esc(stored) + '">' + esc(val)
                            + ' <span class="hyt-cat-view-old">over a year old</span></td>';
                    }
                }
                return '<td title="' + esc(stored) + '">' + esc(val) + '</td>';
            }).join('') + '</tr>';
        }).join('');
        return '<div class="hyt-cat-view-scroll"><table class="hyt-cat-view-table">'
            + '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div>'
            + '<p class="hyt-cat-view-note">Showing ' + num(Math.min(rows.length, ROWS_SHOWN)) + ' of ' + num(rows.length) + ' rows.</p>';
    }

    /* ── one view at a time ─────────────────────────────────────────────────── */
    function read(view) {
        var v = view || defOf(wantedView());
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
            rows = fetch(BASE + v.file, { cache: 'no-cache' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (d) {
                    if (!d) return null;
                    /* The stamp is this file's own date, never the jobs file's: a row read from counts.json or
                       providers.json is dated from the `generated` that file carries, and the jobs file's
                       meta.generated belongs to the page that lists postings (tests/date-fields.test.js). */
                    state.stamps[v.key] = (d && d.generated) || '';
                    var base = (v.pick(d) || []).map(function (r) {
                        if (!v.manual) return r;
                        var copy = {}; for (var k in r) copy[k] = r[k];
                        copy.addedBy = 'Catalogue';
                        return copy;
                    });
                    if (!v.manual) return base;
                    return fetch(BASE + 'manual-postings.json', { cache: 'no-cache' })
                        .then(function (r2) { return r2.ok ? r2.json() : { rows: [] }; })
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
                return fetch(BASE + 'courses-arabic.json', { cache: 'no-cache' })
                    .then(function (r) { return r.ok ? r.json() : null; })
                    .then(function (d) {
                        var a = Array.isArray(d) ? d : ((d && d.rows) || []);
                        state.arabic = a.filter(function (x) { return x && x.compact === true; }).length || a.length || 0;
                        return list;
                    })
                    .catch(function () { state.arabic = null; return list; });
            });
        }
        return rows.then(function (list) { state.data[v.key] = list; return list; });
    }

    /* The site's own test for a hand-added row that is still offered, read from the row's own
       health record. Kept identical to js/manual-postings.js on purpose: two definitions of "still
       live" would be two course totals again. */
    function showable(row) {
        var verdict = row && row.verification && row.verification.verdict;
        return String(verdict || '') !== 'dead';
    }

    function show(key) {
        var v = defOf(key);
        state.view = v.key;
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        document.querySelectorAll('.hyt-cat-view-tab').forEach(function (b) {
            var on = b.getAttribute('data-view') === v.key;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            panel.setAttribute('aria-labelledby', b.id);
        });
        try {
            var url = new URL(window.location.href);
            if (v.key === 'courses') url.searchParams.delete('view'); else url.searchParams.set('view', v.key);
            window.history.replaceState({ hytCatView: v.key }, '', url.href);
        } catch (e) { /* no history API: the view still switches */ }

        panel.innerHTML = numbersHtml(v, state.data[v.key] === undefined ? null : filtered(v, state.data[v.key]), state.stamps[v.key])
            + '<p class="hyt-cat-view-note">Reading the table\u2026</p>';
        read(v).then(function (all) {
            publish(v, all);
            if (state.view !== v.key) return;
            paintPanel(v, all);
        });
    }

    function paintPanel(v, all) {
        var panel = document.getElementById('hyt-cat-view-panel');
        if (!panel) return;
        var rows = filtered(v, all);
        panel.innerHTML = numbersHtml(v, rows, state.stamps[v.key])
            + figuresHtml(v, rows)
            + extraNotesHtml(v, all)
            + chartsHtml(v, rows)
            + filtersHtml(v, all)
            + tableHtml(v, rows)
            + (rows && rows.length ? '<div class="hyt-cat-view-foot"><button type="button" class="btn btn-secondary btn-sm" id="hyt-cat-view-export">Export these rows (CSV)</button></div>' : '');
        var ex = document.getElementById('hyt-cat-view-export');
        if (ex) ex.addEventListener('click', function () { exportCsv(v, rows); });
        /* the console's shapes grow from zero when they are armed; a card drawn after the page
           loaded is not armed by the page's own pass, so it is armed here */
        try { if (window.HYT_CHARTS && window.HYT_CHARTS.arm) window.HYT_CHARTS.arm(panel); } catch (e) {}
        var count = document.querySelector('[data-count="' + v.key + '"]');
        if (count && all) count.textContent = num(all.length);
        panel.querySelectorAll('[data-filter]').forEach(function (sel) {
            sel.addEventListener('change', function () {
                state.filters[v.key] = state.filters[v.key] || {};
                state.filters[v.key][sel.getAttribute('data-filter')] = sel.value;
                paintPanel(v, all);
            });
        });
    }

    /* The export writes the rows on the screen, with the columns on the screen: an export that
       carries more than the table shows is a second, silent answer to the same question. */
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
        show(wanted);
        /* the counts on the bar, each from its own table: a count is only shown once the table it
           counts has been read, and the dash means "not read yet", not "zero" */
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
        }
        if (changed) { try { document.dispatchEvent(new CustomEvent('hyt:catrows')); } catch (e) {} }
    }

    function readFor(v) {
        if (v.approvals) {
            var A = window.HYT_APPROVALS;
            var n = A ? (A.readPosts() || []).length : 0;
            var el = document.querySelector('[data-count="postings"]');
            if (el) el.textContent = num(n);
            return;
        }
        /* The count on the bar is the count of that table, so it goes through the same read the
           table itself uses - including the hand-added rows in Courses. A bar that printed 10,063
           over a table holding 10,520 would be the same catalogue counted two ways on one screen. */
        read(v).then(function (rows) {
            var el = document.querySelector('[data-count="' + v.key + '"]');
            if (el && rows) el.textContent = num(rows.length);
            /* The figures card at the head of the section carries the rows these tables hold, so
               the read that counts a table publishes it: one read, two places that print it, and
               the card can never say something the table under it does not. */
            publish(v, rows);
        }).catch(function () { /* the dash stays: a count nobody read is not printed */ });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})(window, document);
