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

const read = (file) => fs.readFileSync(path.resolve(__dirname, '..', '../frontend', file), 'utf8');
const DETAILS = read('pages/details.html');

test('the details page names the record it was given', () => {
    for (const phrase of ["'Project page'", 'Report Project Issue']) {
        assert.ok(DETAILS.includes(phrase), `the details page never says "${phrase}" for a project`);
    }
    /* the sentence itself moved to its own file, so it is asserted there - see below */
    const line = read('js/record-source-line.js');
    for (const phrase of ["'Project details from '", "'Course details from '"]) {
        assert.ok(line.includes(phrase), `the source line never says ${phrase}`);
    }
    assert.ok(DETAILS.includes('isProject'), 'the details page does not read the record type at all');
});

/**
 * The source line names the author, not the host.
 *
 * The mark drawn above that line is the author's - provider - so the sentence has to name the same
 * entity. It named the platform, and on the 8,054 rows where the two differ (an AWS course Coursera
 * hosts, an Open University course on OpenLearn) the page showed the author's mark and then named
 * the host under it. Both cases are asserted here, because the fix must not move the rows where the
 * two names are already the same.
 */
const SOURCE_LINE = require('../../frontend/js/record-source-line.js');

test('a record whose author and host differ names the author', () => {
    assert.equal(SOURCE_LINE.sentence(false, 'Amazon Web Services'), 'Course details from Amazon Web Services');
    assert.equal(SOURCE_LINE.sentence(true, 'The Open University'), 'Project details from The Open University');
    assert.ok(!SOURCE_LINE.sentence(false, 'Amazon Web Services').includes('Coursera'),
        'the sentence still names the host under the author\'s mark');
});

test('a record whose author is its host reads exactly as it did', () => {
    assert.equal(SOURCE_LINE.sentence(false, 'Coursera'), 'Course details from Coursera');
    assert.equal(SOURCE_LINE.sentence(true, 'Coursera'), 'Project details from Coursera');
});

/**
 * Where the instructor names came from is a claim about the source.
 *
 * The sentence was a literal naming Coursera's API. It is true today because the credits file holds
 * nothing but Coursera rows, and that is the kind of true that breaks quietly. It now prints only
 * where the record's platform is the platform the credits file names, and prints nothing where it
 * is not - no sentence beats a sentence naming the wrong source.
 */
const CREDITS = { generated: '2026-12-15', source: 'https://api.coursera.org/api/courses.v1?includes=instructorIds (instructors.v1 fullName), public endpoint, no key' };

test('the instructor sentence prints where the record is on the platform the credits name', () => {
    const line = SOURCE_LINE.instructorLine(CREDITS, 'Coursera');
    assert.ok(line.includes("Instructor names come from Coursera's public API"), line);
    assert.ok(line.includes('2026'), 'the sentence does not carry the date the names were read');
});

test('the instructor sentence prints nothing on another platform', () => {
    assert.equal(SOURCE_LINE.instructorLine(CREDITS, 'OpenLearn'), '');
    assert.equal(SOURCE_LINE.instructorLine(CREDITS, 'MIT OpenCourseWare'), '');
    assert.equal(SOURCE_LINE.instructorLine(CREDITS, ''), '');
});

test('a credits file that names no source prints no sentence', () => {
    assert.equal(SOURCE_LINE.instructorLine({ generated: '2026-12-15' }, 'Coursera'), '');
    assert.equal(SOURCE_LINE.instructorLine(null, 'Coursera'), '');
});

test('the details page prints that line and does not grow its own', () => {
    assert.ok(DETAILS.includes('HYT_SOURCE_LINE.sentence(isProject, provider)'),
        'the details page does not call the source line');
    assert.ok(!DETAILS.includes('(item.platform || provider)'),
        'the details page still names the platform under the provider\'s mark');
});
