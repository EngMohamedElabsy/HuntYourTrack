'use strict';
/**
 * Jobs ingestion: the words each board publishes, and the field they live in.
 *
 *   node --test tests/jobs-ingestion.test.js
 *
 * Every payload below is the shape the live feed answers with, cut down to the fields the mapper
 * reads. The point of the test is the mapping itself: five of the seven boards split a posting
 * across more than one field, and reading only the first one is what left the cards thin.
 */
const test = require('node:test');
const assert = require('node:assert');

const {
  BOARDS,
  TO_ROW,
  joinSections,
  unwrapBrackets,
  descriptionDefect,
  assertDescriptionShape,
  excerptClip,
  makeRow,
  MAX_LOCATION_CHARS,
  EXCERPT_CHARS,
  shardKey,
  shardDescriptions,
  isGoneStatus,
  isRefusalStatus,
  isGoneAnswer,
  bodySaysGone,
  postingId,
  probeForGone,
  orderStaleCandidates,
  ageStaleCandidates,
  verdictDate,
  normaliseStaleRows,
  markGoneRows,
  recordLiveVerdicts,
  unjudgeableSources,
  mergeRows,
  loadKeywords,
  skillsFromText,
  keywordForms,
  categoryLabel,
  writeDataset,
} = require('../../scripts/ingestion/ats-jobs-ingestion');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const board = { source: 'greenhouse', company: 'Example Co', slug: 'example' };
loadKeywords();

test('joinSections keeps the blocks in the order the board publishes them', () => {
  const text = joinSections(['<p>Opening.</p>', '<ul><li>Requirement one.</li></ul>', '<p>Closing.</p>']);
  assert.strictEqual(text, 'Opening.\n\n- Requirement one.\n\nClosing.');
});

test('joinSections drops a block that only repeats text an earlier one carried', () => {
  const text = joinSections(['<p>Job Objective</p><p>Our success relies on accuracy.</p>', '<p>Job Objective</p><p>Our success relies on accuracy.</p>']);
  assert.strictEqual(text.split('Our success relies on accuracy.').length - 1, 1);
});

test('joinSections decodes the feed HTML before it drops the tags', () => {
  const text = joinSections(['&lt;p&gt;Research &amp;amp; Development&lt;/p&gt;']);
  assert.strictEqual(text, 'Research & Development');
});

test('greenhouse: content is the posting, so the whole body is kept', () => {
  const row = TO_ROW.greenhouse(board, {
    title: 'Software Engineer',
    absolute_url: 'https://boards.greenhouse.io/example/jobs/1',
    location: { name: 'London' },
    content: '&lt;div&gt;&lt;h3&gt;About Us&lt;/h3&gt;&lt;p&gt;We build things that stay up, and we keep them up.&lt;/p&gt;&lt;/div&gt;',
    updated_at: '2026-12-07T12:58:26-05:00',
  });
  assert.strictEqual(row.description, 'About Us\n\nWe build things that stay up, and we keep them up.');
  assert.strictEqual(row.title, 'Software Engineer');
  assert.strictEqual(row.location, 'London');
});

test('lever: the requirements in lists[] and the closing block reach the description', () => {
  const row = TO_ROW.lever(board, {
    text: 'Administrative Business Partner',
    categories: { location: 'Singapore', commitment: 'Full-time' },
    descriptionPlain: 'A World-Changing Company. Palantir builds software for data-driven decisions.',
    lists: [
      { text: 'Core Responsibilities', content: '<li>Run a portfolio of calendars for our leaders.</li><li>Own the travel booking.</li>' },
      { text: 'What We Value', content: '<li>Five years of Kubernetes operations.</li>' },
    ],
    additionalPlain: 'Palantir is particularly interested in applicants with a right to work in Singapore.',
    hostedUrl: 'https://jobs.lever.co/example/1',
    createdAt: 1786469891368,
  });
  assert.match(row.description, /Run a portfolio of calendars/);
  assert.match(row.description, /Five years of Kubernetes operations/);
  assert.match(row.description, /right to work in Singapore/);
  assert.ok(
    row.description.indexOf('A World-Changing Company') < row.description.indexOf('Core Responsibilities')
      && row.description.indexOf('Core Responsibilities') < row.description.indexOf('right to work'),
    'the blocks keep the order the feed publishes them in',
  );
  assert.strictEqual(row.employment_type, 'Full-time');
  assert.ok(row.skills.includes('Kubernetes'), 'a skill the posting names is read from the added text');
});

test('ashby: descriptionHtml is the posting', () => {
  const row = TO_ROW.ashby(board, {
    title: 'Member of Technical Staff',
    location: 'London',
    employmentType: 'FullTime',
    descriptionHtml: '<h2>Who are we?</h2><p>We build foundation models and the tools around them.</p>',
    descriptionPlain: 'WHO ARE WE?',
    jobUrl: 'https://jobs.ashbyhq.com/example/1',
    publishedAt: '2024-11-01T16:06:43.318+00:00',
    isRemote: true,
  });
  assert.strictEqual(row.description, 'Who are we?\n\nWe build foundation models and the tools around them.');
  assert.strictEqual(row.remote, true);
});

test('workable: description is the posting, and requirements joins it when a board fills both', () => {
  const base = {
    title: 'Project Manager',
    city: 'Dubai',
    state: 'Dubai',
    country: 'United Arab Emirates',
    employment_type: 'Full-time',
    url: 'https://apply.workable.com/j/ABC',
    published_on: '2026-11-19',
  };
  const withoutRequirements = TO_ROW.workable(board, { ...base, description: '<p>Luxury residential developments in London and Dubai.</p>' });
  assert.strictEqual(withoutRequirements.description, 'Luxury residential developments in London and Dubai.');
  const withRequirements = TO_ROW.workable(board, { ...base, description: '<p>Luxury residential developments in London and Dubai.</p>', requirements: '<p>Ten years of delivery on high-end schemes.</p>' });
  assert.strictEqual(withRequirements.description, 'Luxury residential developments in London and Dubai.\n\nTen years of delivery on high-end schemes.');
  // A list is the case that used to hurt most: three requirements came back as one sentence.
  const withList = TO_ROW.workable(board, {
    ...base,
    description: '<p>We are hiring.</p><ul><li>Five years of delivery.</li><li>A portfolio of schemes.</li></ul>',
  });
  assert.strictEqual(withList.description, 'We are hiring.\n\n- Five years of delivery.\n- A portfolio of schemes.');
  assert.strictEqual(withoutRequirements.country, 'United Arab Emirates');
});

test('smartrecruiters: the list carries no text, the posting does', () => {
  const listJob = {
    name: 'Applied AI Engineer',
    id: '744000166060329',
    ref: 'https://api.smartrecruiters.com/v1/companies/example/postings/744000166060329',
    location: { city: 'Piscataway', region: 'NJ', country: 'us', remote: true },
    typeOfEmployment: { label: 'Full-time' },
    releasedDate: '2026-12-08T20:15:08.452Z',
  };
  const withoutDetail = TO_ROW.smartrecruiters(board, listJob, null);
  assert.strictEqual(withoutDetail.description, '', 'the list endpoint publishes no description, so the row says nothing rather than inventing one');
  assert.strictEqual(withoutDetail.title, 'Applied AI Engineer');
  assert.strictEqual(
    withoutDetail.apply_url,
    'https://jobs.smartrecruiters.com/example/744000166060329',
    'the apply link is the employer page, not the API endpoint the list calls ref',
  );

  const withDetail = TO_ROW.smartrecruiters(board, listJob, {
    jobAd: {
      sections: {
        companyDescription: { text: '<p>Work with Us. Change the World.</p>' },
        jobDescription: { text: '<p>AECOM is seeking a data scientist for analytics and machine learning.</p>' },
        qualifications: { text: '<ul><li>BA/BS in Computer Science.</li></ul>' },
        additionalInformation: { text: '<ul><li>Sponsorship is not available for this position.</li></ul>' },
      },
    },
  });
  assert.strictEqual(
    withDetail.description,
    'Work with Us. Change the World.\n\nAECOM is seeking a data scientist for analytics and machine learning.\n\n- BA/BS in Computer Science.\n\n- Sponsorship is not available for this position.',
  );
});

test('recruitee: description and requirements both reach the row, once', () => {
  const row = TO_ROW.recruitee(board, {
    title: 'Senior Accountant',
    city: 'Smart Village',
    country: 'Egypt',
    employment_type_code: 'fulltime_permanent',
    description: '<p><strong>Job Objective</strong></p><p>Our success relies on the accuracy of our records.</p>',
    requirements: '<p><strong>Responsibilities:</strong></p><ul><li>Core Reconciliations.</li></ul>',
    translations: { en: { description: '<p><strong>Job Objective</strong></p><p>Our success relies on the accuracy of our records.</p>' } },
    careers_url: 'https://example.recruitee.com/o/senior-accountant',
    published_at: '2026-12-01T10:00:00Z',
    remote: false,
    country_code: 'EG',
  });
  // a tag is a chip only when it names a term the vocabulary knows
  const tagged = TO_ROW.recruitee(board, {
    title: 'Engineer',
    careers_url: 'https://example.recruitee.com/o/tagged',
    tags: ['Hybrid'],
    description: '<p>We use Python and PostgreSQL across a platform that serves millions of requests every day.</p>',
  });
  assert.ok(!tagged.skills.includes('Hybrid'), 'a workplace tag is not a skill');
  assert.ok(tagged.skills.includes('Python'), 'the posting text still supplies the skills');
  const knownTag = TO_ROW.recruitee(board, {
    title: 'Engineer',
    careers_url: 'https://example.recruitee.com/o/known',
    tags: ['Kubernetes', 'Hybrid'],
  });
  assert.deepStrictEqual(knownTag.skills, ['Kubernetes'], 'a known tag survives and an unknown one does not');

  assert.match(row.description, /Core Reconciliations/);
  assert.strictEqual(row.description.split('Our success relies on the accuracy of our records.').length - 1, 1);
  assert.strictEqual(row.country, 'Egypt');
});

test('amazon: the posting and its qualifications are used, not the one-line teaser', () => {
  const teaser = 'The Amazon Web Services Professional Services team for the Canadian Public Sector is seeking a senior account executive.';
  const row = TO_ROW.amazon(board, {
    title: 'Senior Account Executive',
    location: 'CA, BC, Vancouver',
    job_schedule_type: 'full-time',
    description: `${teaser} The team helps public sector customers build on AWS, working with account managers across Canada.`,
    basic_qualifications: '- 8+ years of technology sales experience<br/>- Experience exceeding sales targets',
    preferred_qualifications: '- Experience working with cloud computing<br/>- Knowledge of public sector procurement',
    description_short: teaser,
    job_path: '/en/jobs/10623773/senior-account-executive',
    posted_date: 'December  8, 2026',
  });
  assert.ok(row.description.length > teaser.length + 100, 'the row carries the posting, not the teaser');
  assert.match(row.description, /8\+ years of technology sales experience/);
  assert.match(row.description, /public sector procurement/);
  assert.strictEqual(row.posted_date, '2026-12-08', 'a date-only feed value is read as that day, not shifted back a timezone');
});

test('makeRow keeps a long description whole and still blanks a stub', () => {
  const long = 'This posting says what the role does. '.repeat(40).trim();
  const row = makeRow({ title: 'Engineer', company: 'Example Co', description: long, apply_url: 'https://example.com/1' });
  assert.strictEqual(row.description, long, 'nothing in the row builder truncates the description');
  assert.ok(row.description.length > 1000);
  assert.match(
    row.verification,
    /ATS feed/,
    'backend/lite/store.js and the health route count a row as confirmed from the ATS feed by this wording, and the jobs page prints that count',
  );

  const stub = makeRow({ title: 'Engineer', company: 'Example Co', description: 'Apply now.', apply_url: 'https://example.com/1' });
  assert.strictEqual(stub.description, '', 'a line too short to be a description is left empty rather than shipped');
});

test('a posting that names no skill gets no skills', () => {
  assert.deepStrictEqual(skillsFromText('We are a friendly team that answers the phone.'), []);
  assert.ok(skillsFromText('You will run Terraform and Kubernetes in production.').includes('Terraform'));
});

test('a plural in the posting matches a singular in the vocabulary, and the other way round', () => {
  assert.deepStrictEqual(keywordForms('api'), ['api', 'apis']);
  assert.deepStrictEqual(keywordForms('llms'), ['llms', 'llmses', 'llm']);
  assert.deepStrictEqual(keywordForms('c++'), ['c++'], 'a term that does not end in a letter has no plural');

  const skills = skillsFromText('You will design APIs, run evaluations on LLM output, and keep the backend healthy.');
  assert.ok(skills.includes('APIs'), `APIs should match: ${skills.join(', ')}`);
  assert.ok(skills.includes('LLMs'), `LLM should match the vocabulary's plural: ${skills.join(', ')}`);
  assert.ok(skills.includes('Evaluations'));
  assert.ok(skills.includes('Backend'));
});

test('the jobs list is read beside the shared vocabulary, and the shared file is not grown for jobs', () => {
  const shared = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'nosql', 'ats_keywords.json'), 'utf-8'));
  const sharedTerms = Object.values(shared).flat().map((term) => String(term).toLowerCase());
  for (const jobsTerm of ['observability', 'data pipeline', 'backend', 'qc']) {
    assert.ok(!sharedTerms.includes(jobsTerm), `${jobsTerm} belongs to the jobs list, not to the file CV scoring reads`);
  }
  const skills = skillsFromText('You will own observability and data pipelines for the platform.');
  assert.ok(skills.includes('Observability'));
  assert.ok(skills.includes('Data Pipelines'));
});

test('a multi-city location is kept whole and an unreasonable one is cut, never left to break the insert', () => {
  // Anduril's real string is 331 characters; this one is the same shape and length.
  const multiCity = Array.from({ length: 10 }, () => 'Atlanta, Georgia, United States').join('; ');
  assert.ok(multiCity.length > 300 && multiCity.length < MAX_LOCATION_CHARS);
  const kept = makeRow({ title: 'Engineer', company: 'Example Co', location: multiCity, apply_url: 'https://example.com/1' });
  assert.strictEqual(kept.location, multiCity, 'an ordinary multi-city location reaches the row whole');

  const absurd = Array.from({ length: 200 }, (_, i) => `City ${i}`).join(', ');
  const clipped = makeRow({ title: 'Engineer', company: 'Example Co', location: absurd, apply_url: 'https://example.com/1' });
  assert.ok(clipped.location.length <= MAX_LOCATION_CHARS, 'the row never carries more than the column holds');
  assert.ok(absurd.startsWith(clipped.location), 'nothing is invented to fill the space, and the cut is a prefix of what the feed sent');
  assert.ok(clipped.location.length > MAX_LOCATION_CHARS * 0.6, 'the cut keeps as much as it can rather than falling back to the start');
});

test('the schema widens jobs.location to what the collector may send', () => {
  // One over-long value used to lose the whole jobs step of the seed (ER_DATA_TOO_LONG), so the
  // column and the collector's own cap have to agree. This reads the migrations rather than a
  // live database, so it runs in CI without one.
  const sqlRoot = path.join(__dirname, '..', '..', 'database', 'sql');
  const manifest = JSON.parse(fs.readFileSync(path.join(sqlRoot, 'manifest.json'), 'utf8'));
  let width = 300; // the value in 001_schema.sql
  for (const entry of manifest.migrations) {
    const sql = fs.readFileSync(path.join(sqlRoot, entry.folder, entry.file), 'utf8');
    for (const match of sql.matchAll(/ALTER TABLE\s+jobs\s+MODIFY COLUMN\s+location\s+VARCHAR\((\d+)\)/gi)) {
      width = Math.max(width, Number(match[1]));
    }
  }
  assert.ok(
    width >= MAX_LOCATION_CHARS,
    `jobs.location is VARCHAR(${width}) after the migrations, and the collector may send up to ${MAX_LOCATION_CHARS} characters`,
  );
});

test('the full posting goes to a shard and the row keeps the excerpt the card needs', () => {
  const full = `${'The role builds and runs the platform. '.repeat(20)}And the closing line.`;
  const { rows, shards } = shardDescriptions([{ apply_url: 'https://example.com/1', description: full }], new Map());
  const excerpt = rows[0].description;
  assert.ok(excerpt.endsWith('\u2026'), 'the excerpt says it is one: without the marker the card reads as a sentence that ran out of page');
  assert.ok(excerpt.length <= EXCERPT_CHARS + 1, 'the file carries no more than the card needs, plus the marker');
  assert.ok(full.startsWith(excerpt.slice(0, -1)), 'the excerpt is the start of the posting, not a rewrite of it');
  const name = shardKey('https://example.com/1');
  assert.match(rows[0].description_shard, /^job-descriptions\/[0-9a-f]{2}\.json$/);
  assert.strictEqual(rows[0].description_shard, `job-descriptions/${name}.json`);
  assert.strictEqual(shards.get(name)['https://example.com/1'], full, 'the shard keeps the posting whole');
});

test('a row this run did not fetch keeps the text an earlier run put in its shard', () => {
  const held = new Map([['https://example.com/2', 'the whole posting from an earlier run, kept so a quiet board loses nothing']]);
  const { rows, shards } = shardDescriptions([{ apply_url: 'https://example.com/2', description: 'an excerpt' }], held);
  assert.strictEqual(shards.get(shardKey('https://example.com/2'))['https://example.com/2'], held.get('https://example.com/2'));
  assert.strictEqual(rows[0].description, held.get('https://example.com/2'));
  const none = shardDescriptions([{ apply_url: 'https://example.com/3', description: '' }], new Map());
  assert.strictEqual(none.rows[0].description_shard, undefined, 'a row with no text gets no shard');
});

test('a posting is marked stale only when its own page says it is gone', () => {
  const rows = [{ apply_url: 'https://example.com/a' }, { apply_url: 'https://example.com/b' }, { apply_url: 'https://example.com/c' }];
  const answers = new Map([
    ['https://example.com/a', 404],
    ['https://example.com/b', 200],
    ['https://example.com/c', 410],
  ]);
  assert.strictEqual(markGoneRows(rows, answers, '2026-12-08'), 2);
  assert.strictEqual(rows[0].stale, true);
  assert.strictEqual(rows[0].stale_since, '2026-12-08');
  assert.strictEqual(rows[1].stale, undefined, 'a page that still answers leaves the row alone');
  assert.strictEqual(rows[2].stale, true);
  assert.strictEqual(isGoneStatus(0), false, 'a timeout is not evidence that a posting closed');
  assert.strictEqual(isGoneStatus(301), false, 'a redirect to the employer board is not evidence either');
});

test('a chain that lands on the employer board is gone, one that lands on the posting is not', () => {
  const gone = { apply_url: 'https://boards.greenhouse.io/andurilindustries/jobs/5275748007?gh_jid=5275748007' };
  const live = { apply_url: 'https://boards.greenhouse.io/andurilindustries/jobs/5307912007?gh_jid=5307912007' };
  const lever = { apply_url: 'https://jobs.lever.co/certik/8a7c1f2e-1111-2222-3333-444455556666' };
  const answers = new Map([
    // a removed Greenhouse posting answers 301 and lands on the employer's own board index
    [gone.apply_url, { status: 200, finalUrl: 'https://www.anduril.com/open-roles' }],
    // a live one redirects to the new host and keeps its id
    [live.apply_url, { status: 200, finalUrl: 'https://job-boards.greenhouse.io/andurilindustries/jobs/5307912007' }],
    [lever.apply_url, { status: 200, finalUrl: 'https://jobs.lever.co/certik/8a7c1f2e-1111-2222-3333-444455556666/apply' }],
  ]);
  assert.strictEqual(markGoneRows([gone, live, lever], answers, '2026-12-08'), 1);
  assert.strictEqual(gone.stale, true, 'a landing that lost the posting id is gone');
  assert.strictEqual(gone.landed_url, 'https://www.anduril.com/open-roles', 'the row points at the page the probe landed on, not at the posting that is gone');
  assert.strictEqual(live.stale, undefined, 'a redirect that keeps the id is a live posting');
  assert.match(gone.verification, /landed on https:\/\/www\.anduril\.com\/open-roles on 2026-12-08, off the posting/,
    'the row records where it landed, because "the feed returned this" would be a claim the data cannot back');
  assert.strictEqual(lever.stale, undefined, 'the same rule holds off Greenhouse');
});

test('nothing short of a page that is gone or a landing that lost the id marks a row', () => {
  const row = (url) => ({ apply_url: url });
  const cases = [
    [{ apply_url: 'https://boards.greenhouse.io/acme/jobs/1234567' }, { status: 0, error: 'timeout' }],
    [{ apply_url: 'https://boards.greenhouse.io/acme/jobs/1234567' }, { status: 503 }],
    [{ apply_url: 'https://boards.greenhouse.io/acme/jobs/1234567' }, { status: 301, finalUrl: 'https://job-boards.greenhouse.io/acme/jobs/1234567' }],
    // a slug-only board carries no id, so where it landed cannot be judged
    [{ apply_url: 'https://acme.recruitee.com/o/senior-backend-engineer' }, { status: 200, finalUrl: 'https://acme.recruitee.com/o' }],
  ];
  for (const [candidate, answer] of cases) {
    const row1 = row(candidate.apply_url);
    const answers = new Map([[row1.apply_url, answer]]);
    assert.strictEqual(markGoneRows([row1], answers, '2026-12-08'), 0, `${JSON.stringify(answer)} must leave the row alone`);
    assert.strictEqual(row1.stale, undefined);
  }
  assert.strictEqual(isGoneAnswer({ apply_url: 'https://boards.greenhouse.io/acme/jobs/1234567' }, { status: 404 }), true);
});

test('the chain stops at the redirect that lost the posting id, without asking the page behind it', async () => {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    return { status: 301, location: 'https://www.anduril.com/open-roles' };
  };
  const stats = { requests: 0, skipped: 0 };
  const answer = await probeForGone({ apply_url: 'https://boards.greenhouse.io/andurilindustries/jobs/5275748007' }, { fetch, stats });
  assert.strictEqual(asked.length, 1, 'one request is enough when the first Location has lost the id');
  assert.strictEqual(stats.requests, 1);
  assert.strictEqual(answer.landedOff, true);
  assert.strictEqual(isGoneAnswer({ apply_url: 'https://boards.greenhouse.io/andurilindustries/jobs/5275748007' }, answer), true);

  const keeps = [];
  const fetchLive = async (url) => {
    keeps.push(url);
    if (keeps.length === 1) return { status: 301, location: 'https://job-boards.greenhouse.io/acme/jobs/7654321' };
    return { status: 200 };
  };
  const liveAnswer = await probeForGone({ apply_url: 'https://boards.greenhouse.io/acme/jobs/7654321' }, { fetch: fetchLive, stats });
  assert.strictEqual(keeps.length, 2, 'a redirect that keeps the id is followed once, then the page is read');
  assert.strictEqual(isGoneAnswer({ apply_url: 'https://boards.greenhouse.io/acme/jobs/7654321' }, liveAnswer), false);
});

test('a page that answers 200 and says the posting expired is gone, and a live page is not', async () => {
  // Both bodies are cut from what these two addresses served on 2026-12-17. The first posting is
  // still listed by SmartRecruiters' own API and still returned by its feed; its page says it
  // expired, which is what a student clicking the card would read.
  const dead = { apply_url: 'https://jobs.smartrecruiters.com/sanacommerce/744000166133139' };
  const live = { apply_url: 'https://jobs.smartrecruiters.com/hive1/103860159' };
  const fetch = async (url) => (url === dead.apply_url
    ? { status: 200, body: '<div class="jobad--empty-state"><h2 class="spl-text-h4">This job has expired</h2></div>' }
    : { status: 200, body: '<h1>Senior PHP developer</h1><p>Company Description Hive Advertising Agency is a digital arm of Hive group</p>' });
  const answers = new Map();
  for (const row of [dead, live]) answers.set(row.apply_url, await probeForGone(row, { fetch, stats: { requests: 0, skipped: 0 } }));
  assert.strictEqual(answers.get(dead.apply_url).said, 'This job has expired', 'the body is read, not thrown away');
  assert.strictEqual(markGoneRows([dead, live], answers, '2026-12-17'), 1);
  assert.strictEqual(dead.stale, true);
  assert.strictEqual(dead.verification, 'page answered HTTP 200 and said "This job has expired" on 2026-12-17');
  assert.strictEqual(live.stale, undefined, 'the live page keeps its row');
  assert.strictEqual(normaliseStaleRows([dead]), 0, 'the sentence is one the pass recognises, so it is not overwritten');
});

test('a page that says something else has expired is not a posting that has gone', () => {
  // The marker list is short on purpose. A live page carries "expired" in ordinary words, and a
  // marker loose enough to catch them would mark live postings gone.
  for (const body of [
    '<p>Your session has expired. Please sign in again.</p>',
    '<p>This offer expired on 30 November, but the role is still open.</p>',
    '<p>Applications are reviewed until the deadline; a draft application expires after 30 days.</p>',
  ]) {
    assert.strictEqual(bodySaysGone(body), '', `${body} must not read as a gone posting`);
  }
  assert.strictEqual(bodySaysGone(''), '');
  assert.strictEqual(bodySaysGone(null), '');
});

test('a row the probe found alive is dated on its own page, so it leaves the queue for a week', () => {
  // Without a dated verdict a live row is a candidate on every run, oldest sighting first: the day
  // the candidate set reaches the cap, the same rows fill it every night and nothing newer is asked.
  const rows = [
    { apply_url: 'https://example.com/live', verification: 'ATS feed returned this posting on 2026-12-17' },
    { apply_url: 'https://example.com/gone', verification: 'ATS feed returned this posting on 2026-12-17' },
    { apply_url: 'https://example.com/refused', verification: 'ATS feed returned this posting on 2026-12-17' },
    { apply_url: 'https://example.com/timeout', verification: 'ATS feed returned this posting on 2026-12-17' },
  ];
  const answers = new Map([
    ['https://example.com/live', { status: 200, finalUrl: 'https://example.com/live' }],
    ['https://example.com/gone', { status: 404, finalUrl: 'https://example.com/gone' }],
    ['https://example.com/refused', { status: 403, finalUrl: 'https://example.com/refused', error: 'refused: example.com' }],
    ['https://example.com/timeout', { status: 0, finalUrl: 'https://example.com/timeout', error: 'timeout' }],
  ]);
  markGoneRows(rows, answers, '2026-12-17');
  assert.strictEqual(recordLiveVerdicts(rows, answers, '2026-12-17'), 1, 'only the row whose page answered 200 is dated');
  assert.strictEqual(rows[0].verification, 'page loaded HTTP 200 on 2026-12-17');
  assert.deepStrictEqual(rows[0].last_seen, { date: '2026-12-17', how: 'page' }, 'the row was seen, by its page');
  assert.strictEqual(rows[1].verification, 'page answered HTTP 404 on 2026-12-17', 'a marked row keeps its own sentence');
  assert.match(rows[2].verification, /^ATS feed returned/, 'a refusal taught the run nothing about the page');
  assert.match(rows[3].verification, /^ATS feed returned/);
  // and the point of it: the dated row leaves the queue, and comes back when the week is out
  assert.strictEqual(ageStaleCandidates([rows[0]], '2026-12-18').dropped.length, 1);
  assert.strictEqual(ageStaleCandidates([rows[0]], '2026-12-25').kept.length, 1);
});

test('a source the probe could not read is counted as unjudged, not as a row left alone', async () => {
  const rows = [
    { source: 'greenhouse', apply_url: 'https://job-boards.greenhouse.io/acme/jobs/1111111' },
    { source: 'greenhouse', apply_url: 'https://job-boards.greenhouse.io/acme/jobs/2222222' },
    { source: 'lever', apply_url: 'https://jobs.lever.co/acme/8a7c1f2e-1111-2222-3333-444455556666' },
    { source: 'lever', apply_url: 'https://jobs.lever.co/acme/9b8d2f3a-1111-2222-3333-444455556666' },
  ];
  const answers = new Map([
    [rows[0].apply_url, { status: 403, finalUrl: rows[0].apply_url, error: 'refused: job-boards.greenhouse.io' }],
    [rows[1].apply_url, { status: 0, finalUrl: rows[1].apply_url, error: 'skipped: job-boards.greenhouse.io refused earlier in this run' }],
    [rows[2].apply_url, { status: 200, finalUrl: rows[2].apply_url, said: '' }],
    [rows[3].apply_url, { status: 503, finalUrl: rows[3].apply_url }],
  ]);
  const unjudged = unjudgeableSources(rows, answers);
  assert.deepStrictEqual(unjudged.map((entry) => [entry.source, entry.rows]), [['greenhouse', 2], ['lever', 1]],
    'the refused board and the one row that answered 5xx are the rows nobody judged');
  assert.match(unjudged[0].why, /refused/);
  assert.match(unjudged[1].why, /503/);
  assert.strictEqual(unjudged.length, 2, 'a page that answered is judged, whichever way it answered');
});

test('a host that refuses is not asked again for the rest of the run', async () => {
  const asked = [];
  const fetch = async (url) => { asked.push(url); return { status: 406 }; };
  const refused = new Set();
  const stats = { requests: 0, skipped: 0 };
  const first = await probeForGone({ apply_url: 'https://job-boards.greenhouse.io/acme/jobs/1111111' }, { fetch, refused, stats });
  const second = await probeForGone({ apply_url: 'https://job-boards.greenhouse.io/acme/jobs/2222222' }, { fetch, refused, stats });
  assert.strictEqual(asked.length, 1, 'one refusal costs one request, not one per remaining row');
  assert.strictEqual(refused.has('job-boards.greenhouse.io'), true);
  assert.strictEqual(stats.skipped, 1);
  assert.strictEqual(isRefusalStatus(406), true);
  assert.strictEqual(isGoneAnswer({ apply_url: 'https://job-boards.greenhouse.io/acme/jobs/1111111' }, first), false);
  assert.strictEqual(isGoneAnswer({ apply_url: 'https://job-boards.greenhouse.io/acme/jobs/2222222' }, second), false);
});

test('a marked row carries the landing it saw and never a positive line', () => {
  const rows = [
    { stale: true, stale_since: '2026-12-08', verification: 'page loaded HTTP 200 with the posting title on it', landed_url: 'https://a/1' },
    { stale: true, stale_since: '2026-12-09', verification: 'page landed on https://board.example/?error=true on 2026-12-09, off the posting', landed_url: 'https://a/2' },
    { stale: true, stale_since: '2026-12-08', verification: 'page answered HTTP 404 on 2026-12-08', landed_url: 'https://a/3' },
    { verification: 'page loaded HTTP 200 on 2026-12-08' },
  ];
  const changed = normaliseStaleRows(rows);
  assert.strictEqual(changed, 2);
  assert.strictEqual(rows[0].verification, 'marked stale on 2026-12-08; reason not recorded',
    'a positive line on a stale row is replaced, not kept beside the flag');
  assert.strictEqual(rows[1].landed_url, 'https://board.example/?error=true', 'the landing the text names is the landing the row points at');
  assert.strictEqual(rows[2].verification, 'page answered HTTP 404 on 2026-12-08');
  assert.strictEqual(rows[3].verification, 'page loaded HTTP 200 on 2026-12-08', 'a live row keeps its own line');
  assert.strictEqual(normaliseStaleRows(rows), 0, 'the pass is idempotent');
});

test('a feed re-return does not erase the verdict a page load put on the row', () => {
  // the refresh asks the feeds and nothing else, so every row it sees comes back holding the
  // weaker sentence. A row an earlier run opened and found answering keeps its page-load verdict,
  // because the feed proves the posting is listed and the page proved it resolves.
  const existing = [
    { apply_url: 'https://apply.workable.com/j/A6F327CB57', company: 'Dopay', title: 'Engineering Manager', verification: 'page loaded HTTP 200 with the posting title on it', last_seen: null },
    { apply_url: 'https://boards.example/j/2', company: 'Example', title: 'Engineer', verification: 'page answered HTTP 404 on 2026-12-08', stale: true, stale_since: '2026-12-08' },
  ];
  const incoming = [
    { apply_url: 'https://apply.workable.com/j/A6F327CB57', company: 'Dopay', title: 'Engineering Manager', salary_range: 'EGP 90k', verification: 'ATS feed returned this posting on 2026-12-10', last_seen: { date: '2026-12-10', how: 'feed' } },
    { apply_url: 'https://boards.example/j/2', company: 'Example', title: 'Engineer', verification: 'ATS feed returned this posting on 2026-12-10', last_seen: { date: '2026-12-10', how: 'feed' } },
    { apply_url: 'https://boards.example/j/3', company: 'Example', title: 'New', verification: 'ATS feed returned this posting on 2026-12-10' },
  ];
  const { rows, added, updated } = mergeRows(existing, incoming);
  assert.deepStrictEqual({ added, updated }, { added: 1, updated: 2 });
  assert.strictEqual(rows[0].verification, 'page loaded HTTP 200 with the posting title on it',
    'the page-load verdict survives a run that only asked the feed');
  assert.strictEqual(rows[0].salary_range, 'EGP 90k');
  assert.deepStrictEqual(rows[0].last_seen, { date: '2026-12-10', how: 'feed' },
    'last_seen is the newest sighting, which this run was');
  assert.strictEqual(rows[1].verification, 'ATS feed returned this posting on 2026-12-10');
  assert.strictEqual(rows[2].verification, 'ATS feed returned this posting on 2026-12-10');
  assert.strictEqual(existing[0].verification, 'page loaded HTTP 200 with the posting title on it');
  assert.strictEqual(existing.length, 2);
});

test('a row judged inside the sweep interval is not asked again', () => {
  const rows = [
    { apply_url: 'https://example.com/a', verification: 'page loaded HTTP 200 on 2026-12-08' },
    { apply_url: 'https://example.com/b', verification: 'page loaded HTTP 200 on 2026-11-20' },
    { apply_url: 'https://example.com/c' },
    { apply_url: 'https://example.com/d', verification: 'ATS feed returned this posting on 2026-12-07' },
    { apply_url: 'https://example.com/e', verification: 'page loaded HTTP 200 on 2026-12-09' },
  ];
  const { kept, dropped } = ageStaleCandidates(rows, '2026-12-09');
  /* d carries a feed sighting and not a verdict: "ATS feed returned this posting on 2026-12-07" is
     the feed saying it listed the row, which it says every night, and the 2026-12-15 run showed six
     postings its feed returned that evening were already gone from the employer's own board. So d is
     a candidate like any row nobody has probed, and only a page probe dates a verdict. */
  assert.deepStrictEqual(kept.map((r) => r.apply_url), ['https://example.com/b', 'https://example.com/c', 'https://example.com/d']);
  assert.deepStrictEqual(dropped.map((r) => r.apply_url), ['https://example.com/a', 'https://example.com/e']);
  assert.strictEqual(verdictDate({ verification: 'ATS feed returned this posting on 2026-12-09' }), null,
    'a feed sighting is not a verdict, however recent it is');
  assert.strictEqual(verdictDate({ verification: 'marked stale; reason not recorded' }), null, 'a row with no date has never been judged and stays a candidate');
  assert.strictEqual(ageStaleCandidates(rows, '2026-12-09', 30).dropped.length, 3, 'a longer interval treats more rows as freshly judged: a, b and e are probed inside 30 days, c and d have no probe at all');
});

test('a bounded run asks about the rows nobody has looked at in the longest time', () => {
  const rows = [
    { apply_url: 'https://example.com/1', verification: 'page loaded HTTP 200 on 2026-12-08' },
    { apply_url: 'https://example.com/2', verification: 'ATS feed returned this posting on 2026-12-07' },
    { apply_url: 'https://example.com/3' },
    { apply_url: 'https://example.com/4', verification: 'page loaded HTTP 200 on 2026-11-01' },
  ];
  const ordered = orderStaleCandidates(rows).map((row) => row.apply_url);
  assert.deepStrictEqual(ordered, ['https://example.com/3', 'https://example.com/4', 'https://example.com/2', 'https://example.com/1']);
});

test('the document is written where the site serves it and where the seed reads it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-jobs-'));
  const shipped = path.join(dir, 'frontend', 'data', 'jobs-live.json');
  const registry = path.join(dir, 'database', 'registry', 'jobs-live.json');
  const doc = { meta: { total: 1 }, jobs: [{ title: 'A role' }] };
  const written = writeDataset(doc, { shipped, registry });
  assert.strictEqual(written.shipped, shipped);
  assert.strictEqual(written.registry, registry);
  assert.strictEqual(fs.readFileSync(shipped, 'utf8'), fs.readFileSync(registry, 'utf8'),
    'one producer, two readers: the seed must get the bytes the site gets');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(registry, 'utf8')), doc);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the posting id is read from the query string first, then the last id in the path', () => {
  assert.strictEqual(postingId('https://boards.greenhouse.io/acme/jobs/5275748007?gh_jid=5275748007'), '5275748007');
  assert.strictEqual(postingId('https://jobs.smartrecruiters.com/AECOM/744000012345678-Rail-Civil-Engineer'), '744000012345678-Rail-Civil-Engineer');
  assert.strictEqual(postingId('https://acme.recruitee.com/o/senior-backend-engineer'), null);
  assert.strictEqual(postingId('not a url'), null);
});

test('every board the collector reads has a row mapper', () => {
  const sources = new Set(BOARDS.map((b) => b.source));
  for (const source of sources) {
    assert.strictEqual(typeof TO_ROW[source], 'function', `${source} has no TO_ROW mapper, so its rows would be built nowhere`);
  }
  assert.deepStrictEqual(
    [...sources].sort(),
    ['amazon', 'ashby', 'greenhouse', 'lever', 'recruitee', 'smartrecruiters', 'workable'],
  );
});

/*
 * The board's own categories. A department, an industry and an experience level are the board's
 * words for what the role is, not for what it asks, so they print as facts and never as skill chips.
 */
test("each board's categories reach the row in the board's own words", () => {
  // greenhouse sends departments as objects, in the same payload the body arrives in
  const gh = makeRow({ title: 'Engineer', company: 'Example Co', apply_url: 'https://example.com/1', department: [{ id: 1, name: 'Engineering' }] });
  assert.strictEqual(gh.department, 'Engineering');

  // lever's department is the board's own department; a team stands in only when it is empty
  const lv = TO_ROW.lever(board, { text: 'Engineer', hostedUrl: 'https://jobs.lever.co/example/1', categories: { department: 'Field Projects', team: 'Drive EMEA' } });
  assert.strictEqual(lv.department, 'Field Projects');
  const lvTeam = TO_ROW.lever(board, { text: 'Engineer', hostedUrl: 'https://jobs.lever.co/example/2', categories: { team: 'Drive EMEA' } });
  assert.strictEqual(lvTeam.department, 'Drive EMEA');

  // smartrecruiters: the function ("Engineering") says more to a reader than the department ("Services")
  const sr = TO_ROW.smartrecruiters(board, {
    name: 'Engineer',
    id: '1',
    location: { city: 'Cairo', country: 'eg' },
    function: { label: 'Engineering' },
    department: { label: 'Services' },
    industry: { label: 'Oil And Energy' },
    experienceLevel: { label: 'Entry Level' },
  }, null);
  assert.strictEqual(sr.department, 'Engineering');
  assert.strictEqual(sr.industry, 'Oil And Energy');
  assert.strictEqual(sr.experience_level, 'Entry Level');

  // recruitee sends codes where the others send phrases
  const rc = TO_ROW.recruitee(board, {
    title: 'Engineer',
    careers_url: 'https://example.recruitee.com/o/x',
    department: 'Delivery & Success',
    category_code: 'marketing_pr',
    experience_code: 'entry_level',
  });
  assert.strictEqual(rc.department, 'Delivery & Success');
  assert.strictEqual(rc.industry, 'Marketing PR');
  assert.strictEqual(rc.experience_level, 'Entry level');

  // workable publishes all three, and each stays its own fact
  const wk = TO_ROW.workable(board, {
    title: 'Engineer',
    url: 'https://apply.workable.com/j/ABC',
    department: 'Q - DP',
    industry: 'Civil Engineering',
    experience: 'Mid-Senior level',
  });
  assert.strictEqual(wk.department, 'Q - DP');
  assert.strictEqual(wk.industry, 'Civil Engineering');
  assert.strictEqual(wk.experience_level, 'Mid-Senior level');

  // a board that publishes none leaves the fields empty rather than filling them
  const none = makeRow({ title: 'Engineer', company: 'Example Co', apply_url: 'https://example.com/2' });
  assert.strictEqual(none.department, '');
  assert.strictEqual(none.industry, '');
  assert.strictEqual(none.experience_level, '');
});

test('a category code becomes words, and a phrase is left alone', () => {
  assert.strictEqual(categoryLabel('entry_level'), 'Entry level');
  assert.strictEqual(categoryLabel('internet'), 'Internet');
  assert.strictEqual(categoryLabel('marketing_pr'), 'Marketing PR');
  assert.strictEqual(categoryLabel('Oil And Energy'), 'Oil And Energy');
  assert.strictEqual(categoryLabel('Q - DP'), 'Q - DP');
  assert.strictEqual(categoryLabel([{ name: 'Engineering' }]), 'Engineering');
  assert.strictEqual(categoryLabel(''), '');
  assert.strictEqual(categoryLabel(undefined), '');
});

test('the excerpt a card prints stops between words, not inside one, and says it is an excerpt', () => {
  // Every shipped row used to carry a bare slice of the posting: 504 of 511 excerpts ended inside a
  // word ("...and nearly 55"), which is what a visitor read on the jobs page. This posting is built
  // so that a slice at the budget lands inside "millions".
  const sentence = 'The team builds the services that keep the marketplace running for millions of customers.';
  const posting = Array.from({ length: 3 }, () => sentence).join(' ');
  assert.ok(posting.length > EXCERPT_CHARS);
  const { rows } = shardDescriptions([{ apply_url: 'https://example.com/9', description: posting }], new Map());
  const excerpt = rows[0].description;
  assert.ok(excerpt.endsWith('\u2026'), 'the card ends on a marker rather than on a word that looks like the end');
  const body = excerpt.slice(0, -1);
  assert.ok(body.length <= EXCERPT_CHARS, 'the file still carries no more than the card needs');
  assert.ok(posting.startsWith(body), 'the excerpt is a prefix of the posting, nothing invented');
  assert.strictEqual(posting[body.length], ' ', `the excerpt ends at a word boundary, not mid-word: ${JSON.stringify(body.slice(-24))}`);
  assert.ok(body.length > EXCERPT_CHARS * 0.6, 'the boundary sits close to the budget, not at the start of the text');
  // a posting shorter than the budget is the posting itself, with no marker bolted on
  const short = shardDescriptions([{ apply_url: 'https://example.com/10', description: 'A short posting.' }], new Map());
  assert.strictEqual(short.rows[0].description, 'A short posting.');
});

test('a bracketed segment is unwrapped, and only a note to the recruiter is dropped', () => {
  // The words inside a bracket are content: a city the role is open to, the employer's own
  // emphasis, a real requirement, a real date range. Deleting the segment is what printed
  // "(e.g., )" and "Full-time · · Reports to the" on a card.
  assert.strictEqual(unwrapBrackets('open to candidates based in [Dammam]'), 'open to candidates based in Dammam');
  assert.strictEqual(unwrapBrackets('- [Preferred] Prior security auditing experience.'), '- Preferred Prior security auditing experience.');
  assert.strictEqual(unwrapBrackets('minimum [1-3] years preferred'), 'minimum 1-3 years preferred');
  assert.strictEqual(unwrapBrackets('graduating between [December 2027 and June 2028]'), 'graduating between December 2027 and June 2028');
  assert.strictEqual(unwrapBrackets('teams (e.g., [NX, SolidWorks]).'), 'teams (e.g., NX, SolidWorks).');
  assert.strictEqual(unwrapBrackets('[20-40% travel]'), '20-40% travel');
  // a note the employer wrote to a recruiter is not a value: it is dropped, not printed
  assert.strictEqual(unwrapBrackets('without sponsorship. [Confirm wording with recruiting.]'), 'without sponsorship.');
  assert.strictEqual(unwrapBrackets('Kubernetes [TBD] and Terraform'), 'Kubernetes and Terraform');
  assert.strictEqual(unwrapBrackets('[]'), '');
  assert.strictEqual(unwrapBrackets('no brackets here'), 'no brackets here');
  // length alone does not make a note: this is a qualification, and dropping it left "Experience
  // in ." on the page
  assert.strictEqual(
    unwrapBrackets('- Experience in [specific industry or technology, e.g., aerospace, telecommunications].'),
    '- Experience in specific industry or technology, e.g., aerospace, telecommunications.',
  );
  // the header that used to arrive as "Full-time · · Reports to the" reads as a sentence now
  const dopay = 'Full-time · [City / Remote] · Reports to the [CTO / VP Engineering]';
  assert.strictEqual(unwrapBrackets(dopay), 'Full-time · City / Remote · Reports to the CTO / VP Engineering');
  assert.strictEqual(descriptionDefect(unwrapBrackets(dopay)), '');
});

test('the row builder hands the description on without its bracket markup', () => {
  const job = {
    title: 'Engineering Manager',
    city: 'Cairo',
    country: 'Egypt',
    employment_type: 'Full-time',
    url: 'https://apply.workable.com/j/A6F327CB57',
    published_on: '2026-11-05',
    description: '<p>Full-time · [City / Remote] · Reports to the [CTO / VP Engineering]<br></p><p>You lead a team of [6–10] backend and frontend engineers.</p>',
  };
  const row = TO_ROW.workable(board, job);
  assert.ok(!/\[[^\]]*\]/.test(row.description), `no bracket survives the composition: ${JSON.stringify(row.description)}`);
  assert.ok(row.description.includes('City / Remote'), 'the words inside the bracket are kept');
  assert.ok(row.description.includes('6–10 backend and frontend engineers'), 'a bracketed range keeps its numbers');
  assert.strictEqual(descriptionDefect(row.description), '');
});

test('a description that does not read as text is refused before the file is written', () => {
  assert.strictEqual(descriptionDefect('A posting that reads as text.'), '');
  assert.strictEqual(descriptionDefect('Full-time · · Reports to the'), 'two separators with nothing between them');
  assert.strictEqual(descriptionDefect('· Full-time'), 'a separator with nothing before it');
  assert.strictEqual(descriptionDefect('Full-time ·'), 'a separator with nothing after it');
  assert.strictEqual(descriptionDefect('Full-time · [City / Remote] · Cairo'), 'a bracketed segment reached the stored text');
  // a bullet line opens with the same character and is a list, not a separator
  assert.strictEqual(descriptionDefect('Key duties\n· Analyzes inquiries\n· Prepares quotes'), '');
  assert.strictEqual(descriptionDefect('Responsibilities·'), '');
  const rows = [
    { company: 'Example Co', title: 'Engineer', source: 'workable', description: 'A posting that reads as text.' },
    { company: 'Dopay', title: 'Engineering Manager', source: 'workable', description: 'Full-time · [City / Remote] · Reports to the' },
  ];
  assert.throws(() => assertDescriptionShape(rows, 'the file'), /the file would ship 1 description/);
  assert.throws(() => assertDescriptionShape(rows, 'the file'), /Dopay \/ Engineering Manager \(workable\)/);
  assert.strictEqual(assertDescriptionShape([rows[0]], 'the file'), 0);
});

test('an excerpt never ends on a list marker', () => {
  // a cut that lands right after a bullet marker leaves the card reading "-…", which is the marker
  // of a list item with nothing in it rather than the end of a sentence
  const text = `${'a'.repeat(239)}-${'b'.repeat(20)}`;
  const excerpt = excerptClip(text, 240);
  assert.ok(excerpt.endsWith('\u2026'), 'the excerpt says it is one');
  assert.ok(!/[\s\u00b7\u2022*\-\u2013\u2014]\u2026$/.test(excerpt), `the excerpt ends on a word: ${JSON.stringify(excerpt.slice(-6))}`);
  // and the shipped file holds no excerpt that ends on one
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'frontend/data/jobs-live.json'), 'utf-8')).jobs;
  const marked = shipped.filter((row) => /[\s\u00b7\u2022*\-\u2013\u2014]\u2026$/.test(String(row.description || '')));
  assert.deepEqual(marked.slice(0, 3).map((row) => `${row.company}: ${row.description.slice(-20)}`), []);
});
