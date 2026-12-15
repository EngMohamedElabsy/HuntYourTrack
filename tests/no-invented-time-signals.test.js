'use strict';
/**
 * A card, a row or a page never prints a time the source did not publish.
 *
 * His rule, 2026-12-15: "if the source does not publish the open or close date, put no time at all",
 * the same on courses, internships and jobs. A date that lives in our own seed file is not the
 * source's date.
 *
 * What this pins, and why each one is here rather than in a data check:
 *
 *   1. No seed row and no shipped opportunity row carries a closing date. The 18 that did were
 *      written by hand in scripts/ingestion/lib/internship-seeds.js; none of those pages publishes
 *      one. scripts/ci/verify-data-counts.js fails the build on the same thing, and this test fails
 *      it in the suite, before the data is deployed.
 *   2. No surface offers a control for a field no row can fill: the two date inputs on the
 *      internships page, the "Deadline soonest" sort, and the admin table's Deadline column.
 *   3. Nothing computes a time from something that is not a time. The card renderer derived a
 *      closing date from the provider's duration (`now + 8 weeks` for "8 - 16 weeks"), and the
 *      fallback card printed "NaN days left" for a row with no date. Both are checked here: the
 *      first by its absence, the second by calling the function.
 *
 * A behaviour test, not a copy test: the countdown is run, and its answer is what is asserted.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

test('no seed row carries a closing date', () => {
    const seeds = require('../scripts/ingestion/lib/internship-seeds.js');
    assert.ok(seeds.length > 0, 'the seed list is not empty');
    const dated = seeds.filter((row) => ['deadline', 'endDate', 'startDate']
        .some((field) => row[field] !== undefined && row[field] !== null && row[field] !== ''));
    assert.deepStrictEqual(dated.map((row) => `${row.id}:${row.deadline}`), [],
        'a seed row states a closing date, and no page on that list publishes one');
});

test('no shipped opportunity row carries a closing date, in any of the three copies', () => {
    for (const file of ['frontend/data/opportunities.json', 'database/nosql/opportunities.json',
        'database/registry/opportunities.json']) {
        const rows = readJson(file);
        assert.ok(rows.length > 0, `${file} is not empty`);
        const dated = rows.filter((row) => row && ((row.deadline && String(row.deadline).trim())
            || (row.endDate && String(row.endDate).trim())));
        assert.deepStrictEqual(dated.slice(0, 5).map((row) => `${row.id}:${row.deadline || row.endDate}`), [],
            `${file} carries a closing date on a row whose page never stated one`);
    }
});

test('the internships page offers no filter on a date no row carries', () => {
    const page = read('frontend/pages/internships.html');
    assert.ok(!/id="opp-deadline-from"/.test(page), 'the "Deadline after" input is gone');
    assert.ok(!/id="opp-deadline-to"/.test(page), 'the "Deadline before" input is gone');
    assert.ok(!/o\.deadline\s*\|\|\s*o\.endDate/.test(page), 'the filter no longer reads a deadline');
});

test('the fit list offers no deadline sort, and the admin table no deadline column', () => {
    const forYou = read('frontend/js/for-you.js');
    assert.ok(!/value:\s*'deadline'/.test(forYou), "the \"Deadline soonest\" option is gone");
    assert.ok(!/s === 'deadline'/.test(forYou), 'and so is its comparator');

    const admin = read('frontend/js/admin-catalogue-views.js');
    const internshipsView = admin.slice(admin.indexOf("key: 'internships'"), admin.indexOf("key: 'jobs'"));
    assert.ok(!/key:\s*'deadline'/.test(internshipsView), 'the internships view has no deadline column or sort');
});

test('the card renderer invents no closing time out of a duration', () => {
    const store = read('frontend/js/catalog-store.js');
    assert.ok(!/Date\.now\(\)\s*\+\s*Number\(weeks/.test(store), 'no end date is derived from a duration in weeks');
    assert.ok(!/Date\.now\(\)\s*\+\s*Number\(hours/.test(store), 'no end date is derived from a duration in hours');
    assert.ok(!/timerEndMs/.test(store), 'the timer fed by that derived date is gone too');
});

test('a record with no closing date has no countdown, and a real one still counts', () => {
    const source = read('frontend/js/opportunities.js');
    const noop = () => {};
    const stored = new Map();
    const win = {
        addEventListener: noop,
        location: { pathname: '/' },
        localStorage: {
            getItem: (k) => (stored.has(k) ? stored.get(k) : null),
            setItem: (k, v) => stored.set(k, String(v)),
            removeItem: (k) => stored.delete(k),
        },
    };
    const context = {
        window: win,
        localStorage: win.localStorage,
        document: { getElementById: () => null, addEventListener: noop, querySelectorAll: () => [] },
        console,
        Date,
        Math,
        JSON,
        Number,
        String,
        Array,
        Object,
        isNaN,
        isFinite,
        setTimeout,
        clearTimeout,
        setInterval: () => 0,
        clearInterval: noop,
        fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve([]) }),
        CustomEvent: function CustomEvent() {},
    };
    context.globalThis = context;
    win.localStorage = context.localStorage;
    vm.createContext(context);
    vm.runInContext(source, context, { filename: 'opportunities.js' });

    const manager = win.hytOpportunities;
    assert.ok(manager && typeof manager.calculateCountdown === 'function', 'the module loaded');

    // No date at all: no countdown, so the card draws no badge. It used to answer "NaN days left".
    assert.strictEqual(manager.calculateCountdown(''), null, 'an empty date has no countdown');
    assert.strictEqual(manager.calculateCountdown(undefined), null, 'a missing date has no countdown');
    assert.strictEqual(manager.calculateCountdown(null), null, 'a null date has no countdown');
    assert.strictEqual(manager.calculateCountdown('not a date'), null, 'an unreadable date has no countdown');

    // A date the record really carries still counts down.
    const future = manager.calculateCountdown('2999-01-01');
    assert.ok(future && /days left$/.test(future.text), 'a real future date still counts down');
});

test('no shipped copy promises a countdown timer the page does not draw', () => {
    for (const file of ['frontend/js/i18n.js', 'frontend/index.html']) {
        const text = read(file);
        assert.ok(!/countdown timers/i.test(text), `${file} still promises countdown timers`);
    }
});
