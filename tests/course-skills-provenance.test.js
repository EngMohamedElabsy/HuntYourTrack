'use strict';
/**
 * A course's skill words are this site's match, and the page says so.
 *
 * No shipped row records where its skills came from. The field is written by the keyword matcher in
 * scripts/enrichment/recompute-course-skills.js - a fixed candidate list matched against the title
 * and description - and the connectors publish no skills at all, so of the 1,633 rows that carry a
 * list, not one carries the provider's. A page therefore cannot tell an inferred tag from a
 * published one: there is nothing on the row to tell it by, and the sentence around the list is
 * what carries the fact.
 *
 * The group is held closed today (skillsGroupOpen() answers false). This test is about the day it
 * opens: the sentence has to arrive with the pills, in the same element, from the one file that
 * owns this vocabulary, or the page presents our inference as the provider's fact.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKILLS = require(path.join(ROOT, 'frontend', 'js', 'course-skills.js'));
const PAGE = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'details.html'), 'utf8');
const CATALOGUE = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'), 'utf8'));
const ROWS = Array.isArray(CATALOGUE) ? CATALOGUE : (CATALOGUE.rows || []);

test('the sentence says this site matched the words and the provider did not publish them', () => {
  assert.equal(typeof SKILLS.provenance, 'function', 'course-skills.js has no provenance()');
  const line = SKILLS.provenance();
  assert.equal(typeof line, 'string');
  assert.match(line, /this site/i, 'the sentence does not say who matched the words: ' + line);
  assert.match(line, /title and description/i, 'the sentence does not say what was matched: ' + line);
  assert.match(line, /provider published no/i, 'the sentence does not say the provider published none: ' + line);
  /* one sentence, and short: it qualifies the list rather than competing with it */
  assert.ok(line.length < 160, 'the sentence is a paragraph: ' + line.length + ' characters');
});

test('the page draws that sentence with the pills, not somewhere else on the section', () => {
  const group = PAGE.slice(PAGE.indexOf('data-skills-group="skills"'));
  assert.ok(group, 'the course page no longer draws a skills group at all');
  const pills = group.indexOf('hyt-skill-row');
  const sentence = group.indexOf('HYT_COURSE_SKILLS.provenance');
  assert.ok(pills >= 0, 'the skills group draws no pills');
  assert.ok(sentence >= 0, 'the skills group draws no sentence about where the words came from');
  assert.ok(sentence > pills, 'the sentence is drawn before the list it qualifies');
  /* inside the group's own element, so it cannot be drawn while the pills are held closed and
     cannot be left behind when they open */
  const groupEnd = group.indexOf('</div>', group.indexOf('data-skills-source'));
  assert.ok(groupEnd > 0, 'the sentence is not inside the skills group');
  assert.ok(group.slice(0, groupEnd).includes('hyt-skill-row'), 'the sentence and the pills are in different elements');
});

test('the page cannot draw the skill label without the sentence beside it', () => {
  /* The label is the claim. Wherever it is printed for a course, the sentence that qualifies it has
     to be printed in the same template. */
  const label = "const skillsLabel = isJob ? 'Skills This Role Asks For' : 'Skills You Will Gain';";
  assert.ok(PAGE.includes(label), 'the skills label has moved, so this check is looking at nothing');
  const skillRow = PAGE.slice(PAGE.indexOf('const skillRow = shownSkills.length'), PAGE.indexOf('const topicRow'));
  assert.ok(skillRow.includes('skillsLabel'), 'the skill row no longer prints the label');
  assert.ok(skillRow.includes('HYT_COURSE_SKILLS.provenance'),
    'the row prints the label with no sentence about where the words came from');
});

test('the data has no source field, which is why the sentence carries it', () => {
  const withSkills = ROWS.filter((r) => Array.isArray(r.skills) && r.skills.length);
  assert.ok(withSkills.length > 0, 'no row carries skills, so this proves nothing');
  const sourced = withSkills.filter((r) => r.skillsSource || r.skills_source || r.skillsFrom || r.skills_from);
  assert.equal(sourced.length, 0,
    'some rows now record where their skills came from, so a page can tell an inferred tag from a published one and this sentence is no longer the only thing carrying it: '
    + JSON.stringify(sourced.slice(0, 3).map((r) => r.id)));
  /* and the count the report quotes is the count that carries the field, not the count that shows it */
  assert.equal(withSkills.length, 10420, 'the number of rows carrying a skills list has moved: ' + withSkills.length
    + ' (10,920 after the full Coursera read; 10,420 once collection text could no longer produce a per-course skill, which is the tightening this note was waiting for - 509 rows lost every skill and all of them were riding a paragraph that two or more courses share)');
});
