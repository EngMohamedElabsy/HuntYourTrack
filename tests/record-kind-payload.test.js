'use strict';
/**
 * A record's type reaches the surfaces that draw it.
 *
 * Coursera publishes guided projects and 161 catalogue rows carry type "Guided Project". The
 * courses table has no column for it - the seed keeps every source key the row published in
 * course_attributes - so the API's course shape dropped it, and a card drew COURSE over a record
 * the details page called a project. courseOut now carries it, read from that table by the two
 * routes that return courses, and one rule decides the word every surface prints.
 *
 * The assertions are the three links in that chain: the shape returns the type, the routes ask for
 * it, and the rule turns it into one word for the card, the dropdown and the back heading.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the course shape carries the record type the source published', () => {
    const { courseOut } = require(path.join(ROOT, 'backend/lib/shapes.js'));
    const row = { id: 7, external_id: 'coursera-x', title: 'T', provider_name: 'Coursera' };
    assert.equal(courseOut(row, [], null, { type: 'Guided Project' }).type, 'Guided Project');
    /* a row whose source published no type says null rather than inventing a kind */
    assert.strictEqual(courseOut(row, [], null, {}).type, null);
    assert.strictEqual(courseOut(row, [], null, null).type, null);
});

test('both routes that return courses ask the attributes for the type', () => {
    const routes = read('backend/routes/catalog.api.routes.js');
    assert.ok(routes.includes('courseTypesFor'), 'the courses routes do not read the record type');
    assert.ok(/name = 'type'/.test(routes), 'the type query does not name the attribute it wants');
    const calls = routes.match(/courseTypesFor\(/g) || [];
    assert.ok(calls.length >= 2, 'only one of the two course routes carries the type');
});

test('one rule decides the word every surface prints', () => {
    const document = { readyState: 'loading', addEventListener() {}, querySelectorAll: () => [], getElementById: () => null };
    const window = {
        location: new URL('https://catalog.example/pages/courses.html'),
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: { getItem: () => null },
        addEventListener() {},
        innerHeight: 900,
        matchMedia: () => ({ matches: false, addEventListener() {} }),
    };
    const context = vm.createContext({
        window, document, console, URL, URLSearchParams, Promise, Math, Date, JSON,
        fetch: async () => ({ ok: false, status: 404, json: async () => null }),
        localStorage: window.localStorage,
        sessionStorage: window.sessionStorage,
        setInterval() {}, setTimeout() {}, clearInterval() {}, clearTimeout() {},
    });
    vm.runInContext(read('frontend/js/catalog-store.js'), context, { filename: 'catalog-store.js' });
    const kind = window.HYT_RECORD_KIND;
    assert.equal(kind.kindWord({ type: 'Guided Project' }, { isCourse: true }), 'Project');
    assert.equal(kind.kindWord({ type: 'Course' }, { isCourse: true }), 'Course');
    assert.equal(kind.kindWord({ type: null }, { isCourse: true }), 'Course');
    assert.equal(kind.kindWord({ type: 'Guided Project' }, { isJob: true }), 'Job');

    const store = read('frontend/js/catalog-store.js');
    assert.ok(!store.includes('>COURSE</span>'), 'a dropdown badge still prints COURSE for every record');
    assert.ok(store.includes('data-record-kind="${kindWord}"'), 'the card does not carry its kind word for the code that patches it later');
});
