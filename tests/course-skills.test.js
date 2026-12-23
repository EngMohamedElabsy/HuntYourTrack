'use strict';
/**
 * The skills block's data half, without a browser.
 *
 * The block's colour and tick are proved in a browser (tests/course-skills.spec.ts) because a class
 * name is not a pixel. What is proved here is the part a browser cannot make obvious:
 *
 *   - one comparison key for a skill name, and only for a comparison - the page prints the
 *     catalogue's own spelling;
 *   - the answer from GET /completions/skills is read in one place, and junk in it is not a skill;
 *   - a chip built from a row escapes what it is given, because a skill is data from a file;
 *   - the group is closed, and the reason is a finding: every skill word on a course row is this
 *     project's keyword match over the title and description, not the provider's statement.
 *     Opening it is a decision, so the default is asserted here rather than left to a comment.
 *
 *   node --test tests/course-skills.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MODULE = path.join(ROOT, 'frontend/js/course-skills.js');
const skills = require(MODULE);

test('a skill is compared by one key: case and runs of space are the only things folded', () => {
  assert.equal(skills.key('  Google   Cloud '), 'google cloud');
  assert.equal(skills.key('SQL'), 'sql');
  /* the catalogue's own spelling is what a page prints, so the key never leaves this comparison */
  assert.equal(skills.key('Node.js'), 'node.js');
  assert.equal(skills.key(undefined), '');
  assert.equal(skills.key(null), '');
  assert.equal(skills.key(42), '42');
});

test('the answer is read in one place, and a bad entry in it is not a skill', () => {
  const set = skills.earnedSet({ skills: ['Google Cloud', ' sql ', '', null, 7, { skill: 'Python' }, { nope: 1 }] });
  /* a number, an empty string and an object that names nothing are not skills: the route answers
     names, and anything else in that list is a shape the page does not print */
  assert.deepEqual(Object.keys(set).sort(), ['google cloud', 'python', 'sql']);
  assert.deepEqual(skills.earnedSet({}), {});
  assert.deepEqual(skills.earnedSet(null), {});
  assert.deepEqual(skills.earnedSet({ skills: 'not a list' }), {});
});

test('a chip escapes what the row gave it', () => {
  const html = skills.pill('<img src=x onerror="alert(1)">');
  assert.ok(html.indexOf('<img') === -1, 'a skill name must not arrive as markup');
  assert.ok(html.indexOf('&lt;img') !== -1);
  assert.ok(html.indexOf('data-skill="&lt;img') !== -1, 'the key carries the same escaping');
  /* the plain pill is the blue one: no earned state, no tick, and the class that says which */
  assert.ok(html.indexOf('class="skill-pill hyt-pill--skill"') !== -1);
  assert.ok(html.indexOf('hyt-pill--earned') === -1);
  assert.ok(html.indexOf('hyt-skill-tick') === -1);
});

test('the group draws the provider\'s list where it exists, our match where it does not, and nothing else', () => {
  /* no row, no group: a caller with nothing to show is closed */
  assert.equal(skills.skillsGroupOpen(), false);
  assert.deepEqual(skills.listedSkills(), { skills: [], source: 'none' });
  /* the provider's list wins where both exist: a published list is the fact */
  const both = { id: 'x', skills: ['Python'], providerSkills: ['Cloud Computing'] };
  assert.deepEqual(skills.listedSkills(both), { skills: ['Cloud Computing'], source: 'provider' });
  /* our match is drawn, and labelled as ours */
  const matched = { id: 'y', skills: ['Python', ' sql ', '', 'SQL', null, 7] };
  assert.deepEqual(skills.listedSkills(matched), { skills: ['Python', 'sql'], source: 'matched' });
  assert.equal(skills.skillsGroupOpen(matched), true);
  /* a row with neither draws nothing at all */
  assert.deepEqual(skills.listedSkills({ id: 'z', skills: [] }), { skills: [], source: 'none' });
  assert.equal(skills.skillsGroupOpen({ providerSkills: [] }), false);
});

/* The read, with the three answers a page can get. `root` is this process's global, which is the
 * same object the module bound itself to when `window` did not exist. */
function withPage(settings, run) {
  const saved = {
    config: globalThis.HYT_API_CONFIG,
    storage: globalThis.sessionStorage,
    fetch: globalThis.fetch
  };
  globalThis.HYT_API_CONFIG = settings.config;
  globalThis.sessionStorage = { getItem: (k) => (settings.token && k === 'hyt_token' ? settings.token : null) };
  globalThis.localStorage = { getItem: () => null };
  globalThis.fetch = settings.fetch;
  return Promise.resolve(run()).finally(() => {
    globalThis.HYT_API_CONFIG = saved.config;
    globalThis.sessionStorage = saved.storage;
    globalThis.fetch = saved.fetch;
  });
}

test('a page with no API asks nobody, and says so rather than answering "nothing earned"', async () => {
  const answer = await withPage({ config: { useServer: false, baseUrl: '/api/v1' }, token: 'tok' }, () => skills.fetchEarned());
  assert.deepEqual(answer, { asked: false, set: {} });
});

test('a page with an API but no session asks nobody either', async () => {
  const answer = await withPage({ config: { useServer: true, baseUrl: '/api/v1' }, token: '' }, () => skills.fetchEarned());
  assert.equal(answer.asked, false);
});

test('a signed-in page reads the route once, at the account, and folds the names', async () => {
  const calls = [];
  const answer = await withPage({
    config: { useServer: true, baseUrl: '/api/v1/' },
    token: 'tok',
    fetch: (url, init) => {
      calls.push({ url, init });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ skills: ['Google Cloud', 'SQL'] }) });
    }
  }, () => skills.fetchEarned());
  assert.deepEqual(calls.map((c) => c.url), ['/api/v1/completions/skills']);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.deepEqual(Object.keys(answer.set).sort(), ['google cloud', 'sql']);
  assert.equal(answer.asked, true);
});

test('a read that failed is not an empty record', async () => {
  const failing = await withPage({
    config: { useServer: true, baseUrl: '/api/v1' },
    token: 'a-second-account',
    fetch: () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) })
  }, () => skills.fetchEarned());
  assert.deepEqual(failing, { asked: false, set: {} });

  const broken = await withPage({
    config: { useServer: true, baseUrl: '/api/v1' },
    token: 'a-third-account',
    fetch: () => Promise.reject(new Error('offline'))
  }, () => skills.fetchEarned());
  assert.deepEqual(broken, { asked: false, set: {} });
});
