/*
 * The job index guard: the dropdown's index must be the postings the board would show.
 *
 * frontend/data/job-titles.json is built from frontend/data/jobs-live.json by
 * scripts/build/build-job-titles.js, and the topbar dropdown reads it instead of the 2.9MB board. It went
 * stale on main and nothing failed: 365 ids it offered were no longer postings, 332 live postings
 * were missing from it, and 20 rows carried a title the posting had changed. So the rules below are
 * the check, on fixtures that fail one rule at a time, and the last test is the shipped file itself.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { offeredPosting, indexOf, verify } = require('../../scripts/build/build-job-titles');

const root = path.resolve(__dirname, '..', '..');
const job = (url, title, company, extra) => Object.assign({ apply_url: url, title, company }, extra || {});

const board = {
    jobs: [
        job('https://boards.example.com/acme/1', 'Data Analyst', 'Acme'),
        job('https://boards.example.com/acme/2', 'Backend Engineer', 'Acme'),
        job('https://boards.example.com/other/3', 'Designer', 'Other'),
    ],
};

test('an index built from the board passes with no problems', () => {
    assert.deepStrictEqual(verify(indexOf(board), board), []);
});

test('a posting the board would not show is not offered', () => {
    const withClosed = { jobs: [...board.jobs, job('https://boards.example.com/acme/4', 'Closed role', 'Acme', { stale: true })] };
    assert.deepStrictEqual(verify(indexOf(withClosed), withClosed), []);
    assert.strictEqual(indexOf(withClosed).length, 3, 'the stale row is not in the index');
});

test('a row for a posting that is gone is red, and it names the id', () => {
    const committed = [...indexOf(board), ['https://boards.example.com/acme/9', 'Ghost role', 'Acme']];
    const problems = verify(committed, board);
    assert.strictEqual(problems.length, 1, problems.join('; '));
    assert.match(problems[0], /offers 1 posting\(s\) the board would not show/);
    assert.match(problems[0], /boards\.example\.com\/acme\/9/);
});

test('a live posting missing from the index is red', () => {
    const committed = indexOf(board).filter((row) => row[0] !== 'https://boards.example.com/other/3');
    const problems = verify(committed, board);
    assert.strictEqual(problems.length, 1, problems.join('; '));
    assert.match(problems[0], /hides 1 posting\(s\) the board would show/);
    assert.match(problems[0], /other\/3/);
});

test('a row whose title moved is red, and it prints both titles', () => {
    const committed = indexOf(board);
    committed[0][1] = 'Data Analyst (old title)';
    const problems = verify(committed, board);
    assert.strictEqual(problems.length, 1, problems.join('; '));
    assert.match(problems[0], /1 row\(s\) carry a title the posting no longer has/);
    assert.match(problems[0], /Data Analyst \(old title\)" -> "Data Analyst"/);
});

test('a row whose company moved is red', () => {
    const committed = indexOf(board);
    committed[1][2] = 'Acme Ltd';
    const problems = verify(committed, board);
    assert.strictEqual(problems.length, 1, problems.join('; '));
    assert.match(problems[0], /company the posting no longer has/);
});

test('the same id twice is red', () => {
    const committed = [...indexOf(board), indexOf(board)[0].slice()];
    const problems = verify(committed, board);
    assert.ok(problems.some((p) => /offers .* twice/.test(p)), problems.join('; '));
});

test('the right rows in a different order are red, because the dropdown reads them in board order', () => {
    const committed = indexOf(board).slice().reverse();
    const problems = verify(committed, board);
    assert.deepStrictEqual(problems, ['the rows are the right rows in a different order; the dropdown reads them in the board\'s order']);
});

test('a row that is not a triple is red before anything else is compared', () => {
    const problems = verify([['only-an-id']], board);
    assert.strictEqual(problems.length, 1, problems.join('; '));
    assert.match(problems[0], /not \[id, title, company\] triples/);
});

test('a file that is not an array is red', () => {
    assert.match(verify({ rows: [] }, board)[0], /not an array of rows/);
});

test('the board\'s own filter is the one this index applies', () => {
    assert.ok(offeredPosting(job('https://boards.example.com/acme/1', 'A', 'B')));
    assert.ok(!offeredPosting(job('', 'A', 'B')), 'no apply link');
    assert.ok(!offeredPosting(job('mailto:jobs@example.com', 'A', 'B')), 'not openable in a browser');
    assert.ok(!offeredPosting(job('https://boards.example.com/acme/1', 'A', 'B', { stale: true })), 'marked stale');
    assert.ok(!offeredPosting(null));
});

/*
 * The rule this index filters by is copied in four places: this builder, the jobs page that decides
 * whether a posting can be shown, the dropdown that asks the same of its own data, and the For You
 * feed. They agree today and there is nothing keeping them agreeing, which is how a dropdown ends
 * up offering a row the page refuses to render. So the copies are held to one line.
 */
test('every copy of the board filter still says the same thing', () => {
    const line = "typeof j.apply_url === 'string' && /^https?:\\/\\//i.test(j.apply_url) && !j.stale";
    const copies = [
        'scripts/build/build-job-titles.js',
        'frontend/js/jobs.js',
        'frontend/js/catalog-store.js',
        'frontend/js/for-you.js',
    ];
    for (const rel of copies) {
        const text = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.ok(text.includes(line), `${rel} no longer carries the board filter this index applies: ${line}`);
    }
});

test('the shipped index is the postings the shipped board would show', () => {
    const committed = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'job-titles.json'), 'utf8'));
    const doc = JSON.parse(fs.readFileSync(path.join(root, 'frontend', 'data', 'jobs-live.json'), 'utf8'));
    const problems = verify(committed, doc);
    assert.deepStrictEqual(problems, [], `the dropdown's index disagrees with the board: ${problems.slice(0, 4).join('; ')}`);
    assert.ok(committed.length > 0, 'the index is not empty');
});
