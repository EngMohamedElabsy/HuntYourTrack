'use strict';
/**
 * A course's skill words are this site's match, and the page says so.
 *
 * No shipped row records where its skills came from. The field is written by the keyword matcher in
 * scripts/enrichment/recompute-course-skills.js - a fixed candidate list matched against the title
 * and description - and the connectors publish no skills at all, so of the rows that carry a list,
 * not one carries the provider's. A page therefore cannot tell an inferred tag from a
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

test('each list says where it came from: the provider page and its day, or our match on the description', () => {
  assert.equal(typeof SKILLS.provenance, 'function', 'course-skills.js has no provenance()');
  const provider = SKILLS.provenance({
    providerSkills: ['SQL'],
    providerSkillsFrom: { url: 'https://example.edu/c', readAt: '2026-12-15T22:30:08.321Z' },
  });
  assert.match(provider, /provider/i, 'the sentence does not say whose list this is: ' + provider);
  assert.match(provider, /course page/i, 'the sentence does not say where the list was published: ' + provider);
  /* The day is printed in the shape the rest of the page prints dates ("Apply by: 1 Mar 2027"), and
     js/labels.js owns that shape, so this asserts the words a reader sees rather than the stored
     ISO day. */
  assert.match(provider, /15 Dec 2026/, 'the sentence does not carry the day the page was read: ' + provider);
  assert.ok(provider.length < 160, 'the sentence is a paragraph: ' + provider.length + ' characters');

  const matched = SKILLS.provenance({ skills: ['Python'] });
  assert.match(matched, /matched from this course/i, 'the sentence does not say who matched the words: ' + matched);
  assert.match(matched, /description/i, 'the sentence does not say what was matched: ' + matched);
  assert.match(matched, /provider published no/i, 'the sentence does not say the provider published none: ' + matched);
  assert.ok(matched.length < 160, 'the sentence is a paragraph: ' + matched.length + ' characters');
  assert.notEqual(provider, matched, 'two sources, one sentence: the page cannot say both');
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

test('a provider list on a row always carries the page it came from, and is never an empty list', () => {
  const sourced = ROWS.filter((r) => Object.prototype.hasOwnProperty.call(r, 'providerSkills'));
  for (const row of sourced) {
    assert.ok(Array.isArray(row.providerSkills) && row.providerSkills.length,
      'a row carries an empty providerSkills list, which reads as a provider who published nothing: ' + row.id);
    const from = row.providerSkillsFrom;
    assert.ok(from && typeof from.url === 'string' && from.url,
      'a provider list with no page behind it is not a source: ' + row.id);
    assert.ok(typeof from.readAt === 'string' && from.readAt,
      'a provider list with no day read is not dated: ' + row.id);
  }
  const withSkills = ROWS.filter((r) => Array.isArray(r.skills) && r.skills.length);
  assert.ok(withSkills.length > 0, 'no row carries skills, so this proves nothing');
  /* The invariant this test is about, which holds at any count: a row carrying our match never also
     carries a provider's list, so no row can make the page print our inference as the provider's
     fact. Asserted per row rather than as a total, because the total moves with every catalogue read
     - it was 10,420 here once and it is 16,058 today - and a number copied from one read goes red on
     the next one without saying anything about where a list came from. */
  const claimingBoth = ROWS.filter((r) => Array.isArray(r.skills) && r.skills.length
    && Object.prototype.hasOwnProperty.call(r, 'providerSkills'));
  assert.deepEqual(claimingBoth.map((r) => r.id), [],
    'these rows carry our match and a provider list, so the page cannot say which one it is printing');
  /* And no row carries both, which is the same fact stated the other way round: a row the matcher
     filled is not a row a provider filled. */
  assert.equal(claimingBoth.length, 0, 'rows carrying our match and a provider list: ' + claimingBoth.length);
});
