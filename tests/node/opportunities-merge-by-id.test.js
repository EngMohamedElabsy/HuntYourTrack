/* The merge that put opp-nvidia-2027 into opportunities.json twice, and the key that stops it.
 *
 * WHAT HAPPENED. The 2026-12-13 scheduled sync stopped at "Seed the database from what the fetch
 * wrote": database/registry/opportunities.json carried the id opp-nvidia-2027 twice - the curated row
 * the catalogue already held, and the same posting as this run's fetch re-verified it - because the
 * merge keyed a row by `applyUrl || id` while the seed keys it by id. Two records with two applyUrls
 * are two keys, so both survived the merge, and the seed refused a registry that lists an id twice
 * (backend/lib/registry-ids.js, which the seed runs on the way in).
 *
 * THE PAIR BELOW IS THE REAL ONE. The curated record is the row shipped in
 * database/registry/opportunities.json. The fetched record is the shape verifyAndPruneOpportunities
 * pushes for the matching entry of VERIFIED_INTERNSHIP_SOURCES in
 * scripts/ingestion/reverse-api-ingestion.js, whose applyUrl is that entry's own address. Those two
 * addresses are the two this posting has in the repository today, which is why the old key split them
 * into two rows.
 *
 * WHAT THIS PROVES. Keyed by id the pair is one row, the curated one, and the dropped fetched row is
 * named in the run's output. Keyed by applyUrl the same pair is two rows - the fault itself - so
 * putting the key back fails here instead of in a nightly run.
 */
const test = require('node:test');
const assert = require('node:assert');

const fs = require('node:fs');
const path = require('node:path');

const { mergeRecords, opportunityIdKey } = require('../../scripts/ingestion/reverse-api-ingestion');
const { duplicatesInDocument } = require('../../backend/lib/registry-ids');

/* database/registry/opportunities.json, the row the catalogue holds */
const CURATED = {
  id: 'opp-nvidia-2027',
  title: 'NVIDIA University Recruiting & AI Internships',
  orgName: 'NVIDIA',
  orgLogoText: 'NVDA',
  type: 'internship',
  discipline: 'computing',
  facultyTrack: 'computing',
  targetFaculty: 'Computers & Information / Engineering',
  desc: 'Work alongside NVIDIA engineers on deep learning, CUDA GPU computing, robotics, autonomous systems, and hardware architecture.',
  deadline: '2027-03-15',
  applyUrl: 'https://www.nvidia.com/en-us/about-nvidia/careers/',
  stipend: '',
  term: '',
  location: '',
  skills: [],
  region: '',
  language: 'English',
  startDate: '',
  endDate: '2027-03-15',
  applicantsCount: '',
  imageUrl: 'https://www.nvidia.com/content/dam/en-zz/Solutions/careers/university-recruiting/corporate-hr-university-recruiting-og.jpg',
  thumbnail: 'https://www.nvidia.com/content/dam/en-zz/Solutions/careers/university-recruiting/corporate-hr-university-recruiting-og.jpg',
  verifiedAt: '',
};

/* the same posting as the fetch writes it: the curated entry re-verified at its own address */
const FETCHED = {
  id: 'opp-nvidia-2027',
  title: 'NVIDIA University Recruiting & AI Internships',
  orgName: 'NVIDIA',
  type: 'internship',
  desc: 'Work alongside NVIDIA engineers on deep learning, CUDA GPU computing, robotics, autonomous systems, and hardware architecture.',
  deadline: '2027-03-15',
  applyUrl: 'https://www.nvidia.com/en-us/about-nvidia/careers/university-recruiting/',
  region: '',
  language: 'English',
  endDate: '2027-03-15',
  imageUrl: 'https://www.nvidia.com/content/dam/en-zz/Solutions/careers/university-recruiting/corporate-hr-university-recruiting-og.jpg',
  thumbnail: 'https://www.nvidia.com/content/dam/en-zz/Solutions/careers/university-recruiting/corporate-hr-university-recruiting-og.jpg',
};

/** console.log lines written while `fn` runs, so the run's own output can be asserted on */
function captureLog(fn) {
  const lines = [];
  const original = console.log;
  console.log = (...args) => { lines.push(args.join(' ')); };
  try {
    return { result: fn(), lines };
  } finally {
    console.log = original;
  }
}

test('the nvidia pair merges to one row keyed by id, and the curated record is the survivor', () => {
  const { result } = captureLog(() => mergeRecords([CURATED], [FETCHED], opportunityIdKey, {
    keepExisting: true,
    sides: ['curated', 'fetched'],
  }));

  assert.equal(result.records.length, 1, 'one posting, one row');
  assert.deepEqual(result.records[0], CURATED, 'the curated record is what the catalogue keeps');
  assert.equal(result.dropped.length, 1, 'exactly one record was dropped, and it is counted');
  assert.equal(result.dropped[0].key, 'opp-nvidia-2027');
  assert.deepEqual(result.dropped[0].loser, FETCHED, 'the fetched record is the one that loses');
  assert.deepEqual(result.dropped[0].kept, CURATED);
});

test('the dropped record is named in the run output, with its applyUrl, not discarded in silence', () => {
  const { lines } = captureLog(() => mergeRecords([CURATED], [FETCHED], opportunityIdKey, {
    keepExisting: true,
    sides: ['curated', 'fetched'],
  }));

  const named = lines.filter((line) => line.includes('opp-nvidia-2027'));
  assert.equal(named.length, 1, 'one line names the id');
  assert.match(named[0], /dropped the fetched one/);
  assert.ok(named[0].includes(FETCHED.applyUrl), 'the line says which address went');
  assert.ok(named[0].includes(CURATED.applyUrl), 'and which one was kept');
});

test('the merged registry lists every id once, which is the check the seed runs on the way in', () => {
  const { result } = captureLog(() => mergeRecords([CURATED], [FETCHED], opportunityIdKey, {
    keepExisting: true,
    sides: ['curated', 'fetched'],
  }));

  assert.deepEqual(duplicatesInDocument('opportunities.json', result.records), [],
    'no duplicate id survives the merge, so the seed accepts the file');
});

test('keying by applyUrl puts the same posting in twice, which is the fault the id key fixes', () => {
  const { result } = captureLog(() => mergeRecords([CURATED], [FETCHED], (o) => o.applyUrl || o.id));

  assert.equal(result.records.length, 2, 'two addresses, two rows, one id');
  assert.deepEqual(result.records.map((row) => row.id), ['opp-nvidia-2027', 'opp-nvidia-2027']);
  assert.equal(result.dropped.length, 0, 'and nothing was dropped, so nothing was named');
});

test('two copies of one record are not named as a loss', () => {
  const { result, lines } = captureLog(() => mergeRecords([CURATED], [{ ...CURATED }], opportunityIdKey));

  assert.equal(result.records.length, 1);
  assert.equal(result.dropped.length, 0, 'an identical copy of a record is not a dropped record');
  assert.equal(lines.filter((line) => line.includes('opp-nvidia-2027')).length, 0,
    'and it is not named, so the line that names a real loss is not buried');
});

/* The test above passes the key in, so it holds the key and not the call site. This holds the call
 * site: the file the nightly run executes must not key a row by its applyUrl again. */
test('the ingestion script keys both merges by id and never by applyUrl again', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf8');
  assert.doesNotMatch(source, /applyUrl \|\| o\.id/, 'the old key is back in the merge');
  assert.equal((source.match(/mergeRecords\(/g) || []).length >= 2, true, 'both call sites are still there');
  assert.equal((source.match(/opportunityIdKey/g) || []).length >= 2, true, 'both call sites use the id key');
  assert.match(source, /keepExisting: true/, 'the curated record is still the survivor');
});
