'use strict';
/**
 * The retype rule lives in one module so the harvest and the repair ask one question.
 *
 * These tests pin the three things the 24 December repair relies on: a row whose link check says
 * /projects/ is relabelled, a row the link check does not name is left exactly as it was, and a
 * second pass changes nothing - so `repair-guided-projects.js --check` can be a guard.
 */
const test = require('node:test');
const assert = require('node:assert');
const { labelGuidedProjects, PROJECT, COURSE_ONLY } = require('../../backend/lib/guided-projects');
const { linkKey } = require('../../scripts/lib/link-check');

const projectUrl = 'https://www.coursera.org/learn/example-course';
const courseUrl = 'https://www.coursera.org/learn/still-a-course';
const projects = new Set([linkKey(projectUrl)]);

test('a row the link check saw redirect to /projects/ becomes a Guided Project', () => {
    const rows = [{ id: '1', type: 'Course', enrollmentUrl: projectUrl }];
    const out = labelGuidedProjects(rows, projects);
    assert.strictEqual(out.rows[0].type, PROJECT);
    assert.deepStrictEqual(out.changed, ['1']);
    // the input is not mutated
    assert.strictEqual(rows[0].type, 'Course');
});

test('a row the link check does not name keeps its type', () => {
    const out = labelGuidedProjects([{ id: '2', type: 'Course', enrollmentUrl: courseUrl }], projects);
    assert.strictEqual(out.rows[0].type, 'Course');
    assert.deepStrictEqual(out.changed, []);
});

test('a second pass over its own output changes nothing', () => {
    const once = labelGuidedProjects([{ id: '1', type: 'Course', enrollmentUrl: projectUrl }], projects);
    const twice = labelGuidedProjects(once.rows, projects);
    assert.deepStrictEqual(twice.changed, []);
    assert.deepStrictEqual(twice.rows, once.rows);
});

test('a course-only field on a relabelled row is reported, not guessed at', () => {
    const out = labelGuidedProjects(
        [{ id: '3', type: 'Course', enrollmentUrl: projectUrl, certificate: 'Yes', level: 'Beginner' }],
        projects
    );
    assert.deepStrictEqual(out.courseOnly, [{ id: '3', fields: COURSE_ONLY.slice() }], 'the certificate is reported');
    assert.deepStrictEqual(COURSE_ONLY, ['certificate'], 'a level is a fact Coursera states about a project, not a contradiction');
});

test('a row with no url, or a junk row, is passed through untouched', () => {
    const out = labelGuidedProjects([null, { id: '4' }, { id: '5', enrollmentUrl: '' }], projects);
    assert.deepStrictEqual(out.changed, []);
    assert.strictEqual(out.rows.length, 3);
});
