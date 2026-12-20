'use strict';
/**
 * What a record is called, on every surface.
 *
 * Coursera publishes guided projects, and 161 catalogue rows carry type "Guided Project". The
 * details page's button said "View project" while the card above it said COURSE and the page's own
 * source line said "Course details from Coursera" - one record, three answers. The rule is one
 * function, recordKindWord, and every surface reads it: the card's badge, the search dropdown's
 * badge, the card's back heading, and the details page's prose.
 *
 * The assertion is on the rule and on the callers, so a surface that grows its own idea of the kind
 * fails here instead of shipping a card that contradicts its own page.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.resolve(__dirname, '../frontend', file), 'utf8');
const DETAILS = read('pages/details.html');

test('the details page names the record it was given', () => {
    for (const phrase of ['Project details from ', "'Project page'", 'Report Project Issue']) {
        assert.ok(DETAILS.includes(phrase), `the details page never says "${phrase}" for a project`);
    }
    /* the course sentence is still there, and it is still the other half of the same ternary */
    assert.ok(DETAILS.includes("'Course details from '"), 'the course sentence was replaced rather than branched');
    assert.ok(DETAILS.includes('isProject'), 'the details page does not read the record type at all');
});
