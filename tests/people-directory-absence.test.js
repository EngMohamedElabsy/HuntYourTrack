'use strict';
/**
 * There is no directory of students, and the product says so where a person would look.
 *
 *   node --test tests/people-directory-absence.test.js
 *
 * A student's profile is a link they send (pages/profile.html). Nothing lists students: not the
 * search, not the employer workspace, not the dock. That absence is real on every build, so the
 * fix is not to fill it and it is certainly not to fill it with a fixture - a browsable list of
 * students backed by this browser's demo accounts would demo beautifully and be a lie.
 *
 * What a page can do is answer the question it was asked. Before this, a company that typed a
 * student's name into the search got `No results found for "..."` and nothing else, which reads
 * as "that person is not here" rather than "people are not searched". These hold the sentences in
 * place, and hold the rule that makes them true: no page may link to a directory of people.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES = path.join(ROOT, 'frontend', 'pages');
const read = (name) => fs.readFileSync(path.join(PAGES, name), 'utf8');

test('the search says what it does not search, before and after a query', () => {
  const html = read('search.html');
  const note = html.match(/<p id="search-page-people"[\s\S]*?<\/p>/);
  assert.ok(note, 'the search page carries the note that people are not in this search');
  assert.match(note[0], /no directory of students/i);
  assert.match(note[0], /href="profile\.html"/, 'the note opens the page a profile actually arrives on');

  const empty = html.match(/No results found for[\s\S]*?clear your search\./);
  assert.ok(empty, 'the empty result still exists');
  assert.match(empty[0], /not people/, 'an empty result names the thing that was never searched');
  assert.match(empty[0], /href="profile\.html"/);
});

test('the employer workspace says where student profiles come from', () => {
  const html = read('employer.html');
  const note = html.match(/<p class="text-muted" id="emp-no-student-directory">[\s\S]*?<\/p>/);
  assert.ok(note, 'the applicants section says there is no directory to browse');
  assert.match(note[0], /no directory of students/i);
  assert.match(note[0], /href="profile\.html"/);
});

test('no page links to a directory of people, because there is not one', () => {
  const files = fs.readdirSync(PAGES).filter((f) => f.endsWith('.html'));
  const offenders = [];
  for (const file of files) {
    const html = fs.readFileSync(path.join(PAGES, file), 'utf8');
    const hrefs = [...html.matchAll(/href="([^"#?]+\.html)/g)].map((m) => m[1]);
    for (const href of hrefs) {
      if (/(^|\/)(students|people|directory|candidates|talent)\.html$/i.test(href)) offenders.push(file + ' -> ' + href);
    }
  }
  assert.deepStrictEqual(offenders, [], 'a link to a people directory is a link to a page that does not exist');
  assert.ok(!fs.existsSync(path.join(PAGES, 'students.html')) && !fs.existsSync(path.join(PAGES, 'people.html')));
});

test('the share card tells the truth about cancelling a link', () => {
  /* The link is a snapshot with no server behind it, so nothing can revoke one that has been sent.
     A student who copies a new link has not cancelled the old one, and the page has to say that
     rather than let "make a new link" read as revocation. */
  const js = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'student-profile.js'), 'utf8');
  assert.match(js, /does not cancel an old one/);
  assert.match(js, /nothing can call a\s*'?\s*\+?\s*'?link back|nothing can call a link back/i);
});
