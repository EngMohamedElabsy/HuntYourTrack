'use strict';
/*
 * A hand-added posting is the one row in the dataset that no collector produced, so the rules that
 * keep it honest are worth testing on their own: it passes the same gate, it says who added it and
 * where the facts came from, it cannot land in a collected file, and it cannot move a count.
 */
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const manual = require('../../backend/lib/manual-postings');
const rules = require('../../scripts/ci/manual-checks');

const ROOT = require('../paths').ROOT;

function tempRoot(courses) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-manual-'));
    const data = path.join(dir, 'frontend', 'data');
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, 'manual-postings.json'), JSON.stringify({ generated: '2026-12-08', rows: [] }));
    /* save() runs the build guard, and the guard reads the collected files so it can refuse a manual
     * row that shadows one. A temp root holding only the manual file made save() throw ENOENT
     * before it could check anything, which is how this suite came to be red on main for a reason
     * that had nothing to do with the row under test. These are the smallest files the guard runs
     * against, and the shadow test below proves it really reads them. */
    const catalogue = Array.isArray(courses) ? courses : [];
    fs.writeFileSync(path.join(data, 'courses-catalog.json'), JSON.stringify(catalogue));
    fs.writeFileSync(path.join(data, 'opportunities.json'), JSON.stringify([]));
    fs.writeFileSync(path.join(data, 'jobs-live.json'), JSON.stringify({ meta: {}, jobs: [] }));
    fs.writeFileSync(path.join(data, 'providers.json'), JSON.stringify([]));
    fs.writeFileSync(path.join(data, 'counts.json'), JSON.stringify({ courses: catalogue.length, internships: 0, jobs: 0, providers: 0 }));
    return dir;
}

function serve(routes) {
    const server = http.createServer((req, res) => {
        const body = routes[req.url];
        if (body === undefined) {
            res.writeHead(404, { 'content-type': 'text/html' });
            res.end('<html><head><title>Page not found</title></head><body>no</body></html>');
            return;
        }
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<html><head><title>${body}</title></head><body>ok</body></html>`);
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

test('a row without a title, a provider or a URL is refused before anything is fetched', () => {
    const noTitle = manual.normaliseEntry({ kind: 'course', provider: 'MaharaTech', url: 'https://example.com/a' });
    assert.equal(noTitle.ok, false);
    assert.match(noTitle.errors.join(' '), /title is required/);

    const noProvider = manual.normaliseEntry({ kind: 'course', title: 'Java IO', url: 'https://example.com/a' });
    assert.equal(noProvider.ok, false);
    assert.match(noProvider.errors.join(' '), /provider is required/);

    const noUrl = manual.normaliseEntry({ kind: 'job', title: 'Data Analyst', provider: 'Acme' });
    assert.equal(noUrl.ok, false);
    assert.match(noUrl.errors.join(' '), /URL is required/);

    const badUrl = manual.normaliseEntry({ kind: 'job', title: 'Data Analyst', provider: 'Acme', url: 'acme.example/jobs/1' });
    assert.equal(badUrl.ok, false);
    assert.match(badUrl.errors.join(' '), /not a full URL/);
});

test('the row carries the collector shape, the manual marker and its provenance', async () => {
    const server = await serve({ '/jobs/1': 'Data Analyst - Acme' });
    const port = server.address().port;
    const root = tempRoot();
    try {
        const result = await manual.save(root, {
            kind: 'job',
            title: '  Data   Analyst ',
            provider: 'Acme',
            url: `http://127.0.0.1:${port}/jobs/1`,
            location: 'Cairo, Egypt',
            description: 'SQL and Python dashboards for the weekly reporting pack.',
            actor: 'admin@huntyourtrack.local',
        }, { actor: 'admin@huntyourtrack.local' });

        assert.equal(result.ok, true, JSON.stringify(result.errors));
        const row = result.row;
        // the collector's own builder decided these fields
        assert.equal(row.title, 'Data Analyst');
        assert.equal(row.company, 'Acme');
        assert.equal(row.country, 'Egypt');
        // the skills come from the collector's own vocabulary scan of the posting's words: the
        // description below says SQL, Python and dashboards, and the scan found all three. The
        // expectation used to be ['Python'] alone, which stopped being the collector's answer when
        // its vocabulary grew; the fixture never reached this line, because the missing catalogue
        // made save() throw first.
        assert.deepEqual(row.skills, ['Python', 'SQL', 'Dashboards']);
        assert.equal(row.remote, false);
        // and the manual marker is on it
        assert.equal(row.source, 'manual');
        assert.equal(row.kind, 'job');
        assert.ok(row.id.startsWith('manual-job-'));
        assert.equal(row.manual.addedBy, 'admin@huntyourtrack.local');
        assert.match(row.manual.addedAt, /^\d{4}-\d{2}-\d{2}T/);
        assert.equal(row.manual.factsReadFrom, `http://127.0.0.1:${port}/jobs/1`);
        assert.equal(row.checked.status, 200);
        assert.match(String(row.verification), /HTTP 200 on \d{4}-\d{2}-\d{2}/);

        const doc = manual.readDoc(root);
        assert.equal(doc.rows.length, 1);
        assert.equal(doc.rows[0].id, row.id);
    } finally {
        server.close();
    }
});

test('the guard reads the collected catalogue: a manual row that repeats a collected course is refused', async () => {
    const server = await serve({ '/course/1': 'Fixture Course' });
    const port = server.address().port;
    const url = `http://127.0.0.1:${port}/course/1`;
    // the fixture catalogue holds this same course, so the row below is a second copy of it
    const root = tempRoot([{ id: 'course-fixture-1', title: 'Fixture Course', provider: 'Acme', enrollmentUrl: url }]);
    try {
        const result = await manual.save(root, {
            kind: 'course',
            title: 'Fixture Course',
            provider: 'Acme',
            url,
        }, { actor: 'admin@huntyourtrack.local' });
        assert.equal(result.ok, false, 'the guard must refuse a row the catalogue already holds');
        assert.match(result.errors.join(' '), /MANUAL-COLLISION/);
        assert.equal(manual.readDoc(root).rows.length, 0);
    } finally {
        server.close();
    }
});

test('a missing catalogue fails the guard instead of passing every row', () => {
    const root = tempRoot();
    fs.unlinkSync(path.join(root, 'frontend', 'data', 'courses-catalog.json'));
    assert.throws(() => manual.guard(root), /cannot read frontend\/data\/courses-catalog\.json/);
});

test('a URL that does not resolve is refused, and nothing is written', async () => {
    const server = await serve({});
    const port = server.address().port;
    const root = tempRoot();
    try {
        const result = await manual.save(root, {
            kind: 'internship',
            title: 'Summer Internship',
            provider: 'Acme',
            url: `http://127.0.0.1:${port}/missing`,
        }, { actor: 'admin@huntyourtrack.local' });
        assert.equal(result.ok, false);
        assert.match(result.errors.join(' '), /does not resolve: HTTP 404/);
        assert.equal(manual.readDoc(root).rows.length, 0);
    } finally {
        server.close();
    }
});

test('a page that answers 200 but says "Page not found" is refused too', async () => {
    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end('<html><head><title>Page not found</title></head><body>gone</body></html>');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const root = tempRoot();
    try {
        const result = await manual.save(root, {
            kind: 'course',
            title: 'Some Course',
            provider: 'Acme',
            url: `http://127.0.0.1:${port}/course/1`,
        }, { actor: 'admin@huntyourtrack.local' });
        assert.equal(result.ok, false);
        assert.match(result.errors.join(' '), /does not resolve/);
    } finally {
        server.close();
    }
});

test('an invented field is refused by the row gate', () => {
    const row = {
        kind: 'course',
        id: 'manual-course-abc',
        title: 'Java IO',
        provider: 'MaharaTech',
        enrollmentUrl: 'https://maharatech.gov.eg/course/view.php?id=2233',
        source: 'manual',
        manual: { addedBy: 'a@b.c', addedAt: '2026-12-08T00:00:00.000Z', factsReadFrom: 'https://maharatech.gov.eg/' },
        verification: { status: 200 },
        rating: '4.8',
    };
    const errors = manual.validateRow(row);
    assert.ok(errors.some((e) => /never states/.test(e)), errors.join(' | '));
});

test('the id follows the link, so a title edit does not break the row address', () => {
    const a = manual.idFor('course', 'https://example.com/course/1');
    const b = manual.idFor('course', 'https://example.com/course/1/');
    const c = manual.idFor('job', 'https://example.com/course/1');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.match(a, /^manual-course-[0-9a-f]{10}$/);
});

test('the guard refuses a manual row pasted into a collected file, and one that shadows a collected row', () => {
    const manualRow = {
        kind: 'course',
        id: 'manual-course-1',
        title: 'Java IO',
        provider: 'MaharaTech',
        enrollmentUrl: 'https://maharatech.gov.eg/course/view.php?id=2233',
        source: 'manual',
        manual: { addedBy: 'a@b.c', addedAt: '2026-12-08T00:00:00.000Z', factsReadFrom: 'https://maharatech.gov.eg/' },
        /* A verdict, not just a status: manual-checks.js's MANUAL-URL-VERDICT rule asks a course row
           what its link was, because "HTTP 200" is not a check - the rows in manual-postings.json all
           carry one ("dead", with checkedAt and finalUrl). This fixture predates that rule and was
           the one row in the file without it, so it failed a check about verdicts while testing a
           collision. The row's subject here is the collision, and its shape is the real one. */
        verification: { status: 200, finalUrl: 'https://maharatech.gov.eg/course/view.php?id=2233', verdict: 'course' },
    };
    const smuggled = rules.checkManualDoc({
        doc: { rows: [] },
        courses: [{ id: 'course-1', title: 'Real', enrollmentUrl: 'https://example.com/c/1', source: 'manual' }],
        opportunities: [],
        jobs: [],
    });
    assert.ok(smuggled.failures.some((f) => /MANUAL-IN-COLLECTED courses-catalog.json/.test(f)), smuggled.failures.join(' | '));

    const shadow = rules.checkManualDoc({
        doc: { rows: [manualRow] },
        courses: [{ id: 'course-9', title: 'Same page', enrollmentUrl: 'https://maharatech.gov.eg/course/view.php?id=2233' }],
        opportunities: [],
        jobs: [],
    });
    assert.ok(shadow.failures.some((f) => /MANUAL-COLLISION/.test(f)), shadow.failures.join(' | '));

    /* The figures are the split ones now (backend/lib/counts-from-files.js): `courses` is the
       catalogue plus the hand-added rows, and `catalogueCourses`/`handAddedCourses` name the parts.
       This case is about a count that disagrees, so the numbers here disagree under the split that
       exists - one catalogue row plus one manual row is 2, and the file claims 9. It used to claim 2
       against a `courses` that meant the collected file alone, which under the split is the true
       figure and therefore proved nothing. */
    const counted = rules.checkManualDoc({
        doc: { rows: [manualRow] },
        courses: [{ id: 'course-9', title: 'Other', enrollmentUrl: 'https://example.com/c/9' }],
        opportunities: [],
        jobs: [],
        counts: { catalogueCourses: 1, courses: 9, handAddedCourses: 1, internships: 0, jobs: 0 },
    });
    assert.ok(counted.failures.some((f) => /MANUAL-COUNT courses/.test(f)), counted.failures.join(' | '));
});

test('a row with no provenance or no link check is refused', () => {
    const bare = {
        kind: 'job',
        id: 'manual-job-1',
        title: 'Data Analyst',
        company: 'Acme',
        apply_url: 'https://example.com/jobs/1',
        source: 'manual',
    };
    const report = rules.checkManualDoc({ doc: { rows: [bare] } });
    const joined = report.failures.join(' | ');
    assert.match(joined, /MANUAL-PROVENANCE/);
    assert.match(joined, /MANUAL-URL-CHECK/);
});

test('the rows that ship today pass the guard over the real repository', () => {
    const report = manual.guard(ROOT);
    assert.deepEqual(report.failures, []);
});

test('the export carries a credential name, never a value, and the guard is what says so', () => {
  const csv = require('../../scripts/admin/provider-csv.js');
  const doc = csv.loadDoc ? csv.loadDoc() : null;
  const rows = csv.loadRows();
  assert.ok(rows.length > 1000, 'the registry has rows to export');
  const body = csv.toCsv(rows);
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if (value === null || value === undefined) continue;
      assert.ok(!/\b(ghp_|github_pat_|sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16})/.test(String(value)),
        `${row.provider}.${key} looks like a credential value`);
    }
  }
  // the column that answers "is a secret registered" answers yes/no/unknown, by name only
  assert.match(body.split(/\r?\n/)[0], /Secret registered/);
  assert.match(body.split(/\r?\n/)[0], /Secret name/);
});

test('a manual provider row is built like any other and still refuses a bad url', () => {
  const ctx = {
    finalUrl: 'https://learn.example.edu/',
    verification: { status: 200, checkedAt: '2026-12-08', finalUrl: 'https://learn.example.edu/' },
    manual: { source: 'manual', addedBy: 'Mariam Adel', addedAt: '2026-12-08', factsReadFrom: 'https://learn.example.edu/about' },
  };
  const entry = {
    kind: 'provider',
    title: 'Example Learning Network',
    provider: 'Example Learning Network',
    url: 'https://learn.example.edu/',
    providerType: 'university',
    country: 'Egypt',
    region: 'Middle East & North Africa',
    language: 'Arabic',
  };
  const provider = manual.buildRow(entry, ctx);
  assert.equal(provider.kind, 'provider');
  assert.equal(provider.source, 'manual');
  assert.equal(provider.coverage_source, 'manual');
  assert.equal(provider.type, 'university');
  assert.equal(provider.website, 'https://learn.example.edu/');
  assert.equal(provider.manual.factsReadFrom, 'https://learn.example.edu/about');
  assert.deepEqual(manual.validateRow(provider), []);

  // no provider name, no url, or a page whose facts were not recorded is refused, not stored
  assert.ok(manual.validateRow({ ...provider, name: '', provider: '' }).some((e) => /provider/.test(e)));
  assert.ok(manual.validateRow({ ...provider, website: '' }).some((e) => /url/.test(e)));
  assert.ok(manual.validateRow({ ...provider, manual: { ...provider.manual, factsReadFrom: '' } }).some((e) => /read from/.test(e)));
  // a region the record shape does not carry is refused too
  assert.ok(manual.validateRow({ ...provider, region: 'Africa' }).some((e) => /region/.test(e)));
});

test('the CSV reader keeps a quoted comma, a doubled quote and a newline inside a cell', () => {
  const { parseCsv } = require('../../backend/lib/manual-import.js');
  const { header, rows } = parseCsv('\uFEFFtitle,provider,url\r\n"Java, part 2","Mahara""Tech",https://x.test/a\r\n"two\nlines",P,https://x.test/b\r\n');
  assert.deepEqual(header, ['title', 'provider', 'url']);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], ['Java, part 2', 'Mahara"Tech', 'https://x.test/a']);
  assert.equal(rows[1][0], 'two\nlines');
});

test('an import is all or nothing, and re-importing the same file updates instead of duplicating', async () => {
  const fs = require('fs');
  const path = require('path');
  const { importCsv } = require('../../backend/lib/manual-import.js');
  const file = path.join(__dirname, '..', '..', 'frontend', 'data', 'manual-postings.json');
  const before = fs.readFileSync(file, 'utf-8');
  const root = path.join(__dirname, '..', '..');
  const check = async (url) => (url.includes('broken')
    ? { ok: false, reason: 'the page answered 404' }
    : { ok: true, checkedAt: '2026-12-08T00:00:00.000Z', status: 200, finalUrl: url });
  try {
    const bad = 'title,provider,url\n"Java IO",MaharaTech,https://maharatech.gov.eg/course/view.php?id=9991\n"Gone",Somewhere,https://somewhere.test/broken\n';
    const failed = await importCsv(root, { csv: bad, filename: 'cards.csv', actor: 'Import Test', now: Date.UTC(2026, 11, 8), check });
    assert.equal(failed.ok, false);
    assert.equal(failed.written, 0);
    assert.equal(failed.results.filter((r) => !r.ok).length, 1);
    assert.equal(failed.results.find((r) => !r.ok).line, 3, 'the failing line is named as a spreadsheet counts it');
    assert.equal(fs.readFileSync(file, 'utf-8'), before, 'a file with a bad row writes nothing at all');

    const good = 'title,provider,subject,url\n"Java IO",MaharaTech,Programming,https://maharatech.gov.eg/course/view.php?id=9991\n"Python basics",MaharaTech,Programming,https://maharatech.gov.eg/course/view.php?id=9992\n';
    const first = await importCsv(root, { csv: good, filename: 'cards.csv', actor: 'Import Test', now: Date.UTC(2026, 11, 8), check });
    assert.equal(first.ok, true);
    assert.equal(first.added, 2);
    const doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const imported = doc.rows.filter((row) => row.manual && row.manual.addedBy === 'Import Test' && row.manual.importedFrom === 'cards.csv');
    assert.equal(imported.length, 2);
    assert.equal(imported[0].source, 'manual');
    assert.equal(imported[0].manual.addedBy, 'Import Test');
    assert.equal(imported[0].track, 'Programming', 'the subject label becomes the card category');

    const again = await importCsv(root, { csv: good, filename: 'cards.csv', actor: 'Import Test', now: Date.UTC(2026, 11, 9), check });
    assert.equal(again.ok, true);
    assert.equal(again.added, 0);
    assert.equal(again.updated, 2);
    const after = JSON.parse(fs.readFileSync(file, 'utf-8'));
    assert.equal(after.rows.filter((row) => row.manual && row.manual.addedBy === 'Import Test' && row.manual.importedFrom === 'cards.csv').length, 2, 'no duplicates');
  } finally {
    fs.writeFileSync(file, before, 'utf-8');
  }
});

test('an import refuses a file that has no title, provider or url column', async () => {
  const { importCsv } = require('../../backend/lib/manual-import.js');
  const out = await importCsv(require('path').join(__dirname, '..', '..'), { csv: 'name,link\nA,https://a.test/\n', filename: 'x.csv', actor: 'T', check: async () => ({ ok: true }) });
  assert.equal(out.ok, false);
  assert.match(out.errors[0], /title, a provider and a url/);
});

test('a title that contradicts the page blocks the row, unless the page redirected away or a human accepted it', async () => {
  const fs = require('fs');
  const path = require('path');
  const { importCsv } = require('../../backend/lib/manual-import.js');
  const file = path.join(__dirname, '..', '..', 'frontend', 'data', 'manual-postings.json');
  const before = fs.readFileSync(file, 'utf-8');
  const root = path.join(__dirname, '..', '..');
  const csv = 'title,provider,url\n"Advanced Quantum Basket Weaving",MaharaTech,https://maharatech.gov.eg/course/view.php?id=2287\n';
  try {
    const same = async (url) => ({ ok: true, checkedAt: '2026-12-08T00:00:00.000Z', status: 200, finalUrl: url, pageTitle: 'Course: Digital Twin Technology | Mahara-Tech' });
    const blocked = await importCsv(root, { csv, filename: 'bad.csv', actor: 'Title Test', now: Date.UTC(2026, 11, 8), check: same });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.written, 0);
    assert.match(blocked.results[0].errors[0], /does not match the title/);
    assert.equal(fs.readFileSync(file, 'utf-8'), before);

    const redirect = async () => ({ ok: true, checkedAt: '2026-12-08T00:00:00.000Z', status: 200, finalUrl: 'https://maharatech.gov.eg/login/index.php', pageTitle: 'Log in to the site | Mahara-Tech' });
    const soft = await importCsv(root, { csv, filename: 'bad.csv', actor: 'Title Test', now: Date.UTC(2026, 11, 8), check: redirect });
    assert.equal(soft.ok, true);
    assert.equal(soft.written, 1);
    assert.ok(soft.results[0].unverifiable, 'the row says the check could not run');
    const doc = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const row = doc.rows.find((r) => r.id === soft.results[0].id);
    assert.ok(row.manual.titleUnverified, 'the provenance records why it was not checked');

    const accepted = await importCsv(root, { csv, filename: 'bad.csv', actor: 'Title Test', now: Date.UTC(2026, 11, 8), check: same, accept: [2] });
    assert.equal(accepted.ok, true);
    assert.match(accepted.results[0].unverifiable.why, /accepted by Title Test/);
  } finally {
    fs.writeFileSync(file, before, 'utf-8');
  }
});

test('a hand-added course row names the country its provider registry record names, and the guard holds it there', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'manual-postings.json'), 'utf-8'));
  const providers = JSON.parse(fs.readFileSync(path.join(ROOT, 'frontend', 'data', 'providers.json'), 'utf-8'));
  const key = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const countryOf = new Map();
  for (const provider of providers) if (provider && provider.name && !countryOf.has(key(provider.name))) countryOf.set(key(provider.name), provider.country);

  const courses = doc.rows.filter((row) => row && row.kind === 'course');
  assert.ok(courses.length > 0, 'the file holds hand-added courses');
  /* A typed row names a world region at most. Without the provider's country the courses page files
     it under "Global" while the landing panel counts collected rows only, which is how Egypt read 21
     beside 457 Egyptian rows a visitor could open. */
  assert.equal(courses.filter((row) => !String(row.country || '').trim()).length, 0,
    'every hand-added course row carries the country its provider is in');
  assert.equal(courses.filter((row) => {
    const listed = countryOf.get(key(row.provider));
    return listed && String(row.country) !== String(listed);
  }).length, 0, 'and it is the country the registry lists, not another one');

  const doctored = JSON.parse(JSON.stringify(doc));
  doctored.rows[0].country = 'United Kingdom';
  const result = manual.guardDoc(doctored, ROOT);
  assert.ok(result.failures.some((failure) => /MANUAL-COUNTRY/.test(failure)),
    'a country the registry does not list for that provider is refused');
});

test('a link verdict is decided by where the request landed, not by the status it returned', () => {
    const { classifyPage } = require('../../scripts/ci/manual-link-health.js');
    const row = { title: 'Big Data Analysis' };
    // a sign-in wall answers 200 and proves nothing about the course
    assert.equal(classifyPage({ status: 200, finalUrl: 'https://maharatech.gov.eg/login/index.php', pageTitle: 'Log in to the site', text: '' }, row, 1), 'sign_in');
    // a hosting error page answers, and is still dead
    assert.equal(classifyPage({ status: 403, finalUrl: 'https://creativa.gov.eg/x', pageTitle: "Something's Wrong Here", text: "Something’s wrong here… contact your hosting provider" }, row, 1), 'dead');
    // a link that never answered is not a dead link: it is a row we could not check. Recording our
    // own network's silence as the course being gone is how 71 reachable Egyptian courses were
    // written off on 17 December
    assert.equal(classifyPage({ status: 0, finalUrl: 'https://itida.gov.eg/x', pageTitle: '', text: '' }, row, 1), 'no_answer');
    // an entry that answers but does not carry this row's title, on a URL several rows share, is a
    // listing: the link opens a catalogue page, not the course
    assert.equal(classifyPage({ status: 200, finalUrl: 'https://nti.sci.eg/x', pageTitle: 'NTI', text: 'Capacity Building programmes' }, row, 3), 'listing');
    // and the title is what decides it: the same page with the row's own title on it is the course
    assert.equal(classifyPage({ status: 200, finalUrl: 'https://nti.sci.eg/x', pageTitle: 'NTI', text: 'Big Data Analysis course' }, row, 3), 'course');
    // the course page itself
    assert.equal(classifyPage({ status: 200, finalUrl: 'https://x/y', pageTitle: 'Course', text: 'Big Data Analysis' }, row, 1), 'course');
});

test('a hand-added row whose link is recorded dead is not in the list, and is still there by id', async () => {
    /* The list a page draws comes from HYT_MANUAL.forKind; a saved row or an old link comes from
       byId. Fifteen of the 457 rows carry verdict "dead" from scripts/ci/manual-link-health.js, and
       before this rule the courses page still listed them and still counted them, so the page
       offered courses whose own record says the link does not answer. */
    const vm = require('node:vm');
    const rule = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'manual-row-visible.js'), 'utf8');
    const source = fs.readFileSync(path.join(ROOT, 'frontend', 'js', 'manual-postings.js'), 'utf8');
    const doc = {
        generated: '2026-12-12',
        rows: [
            { id: 'manual-course-live', kind: 'course', title: 'A course that answers', enrollmentUrl: 'https://example.com/a', verification: { checkedAt: '2026-12-12', status: 200, verdict: 'course' } },
            { id: 'manual-course-dead', kind: 'course', title: 'A course whose link does not answer', enrollmentUrl: 'https://example.com/b', verification: { checkedAt: '2026-12-12', status: 403, verdict: 'dead' } },
            { id: 'manual-course-old', kind: 'course', title: 'A row with no verdict yet', enrollmentUrl: 'https://example.com/c', verification: { checkedAt: '2026-12-08', status: 200 } },
            { id: 'manual-course-silent', kind: 'course', title: 'A course the pass could not reach', enrollmentUrl: 'https://example.com/d', verification: { checkedAt: '2026-12-17', status: 0, verdict: 'no_answer' } },
        ],
    };
    const context = { window: { location: { pathname: '/index.html' } }, fetch: async () => ({ ok: true, json: async () => doc }), console };
    vm.createContext(context);
    /* The rule that decides a drawn row is its own file, loaded before this one on every page and
       required by the producer that writes counts.json. A page that skipped it must fail here rather
       than count a dead link, so the sandbox without it is checked first. */
    assert.throws(() => { vm.runInContext(source, context); }, /manual-row-visible\.js must load before/,
        'the module refuses to run without the one rule, instead of quietly drawing every row');
    vm.runInContext(rule, context);
    vm.runInContext(source, context);
    const manualFront = context.window.HYT_MANUAL;
    assert.ok(manualFront, 'the module publishes itself on window');
    const listed = (await manualFront.forKind('course')).map((row) => row.id);
    assert.deepStrictEqual(listed, ['manual-course-live', 'manual-course-old', 'manual-course-silent'],
        'the dead row is not listed, and a row whose verdict is simply older than the pass still is');
    assert.strictEqual((await manualFront.byId('manual-course-dead')).id, 'manual-course-dead',
        'the details page still resolves it, so a saved row opens the page that explains it');
});
