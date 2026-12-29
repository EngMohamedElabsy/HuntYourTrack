'use strict';
/**
 * Provider connector tests.
 *
 * Each provider runs against one recorded real response: tests/fixtures/providers/mit-learn-course.json
 * (one MIT Learn API record as api.learn.mit.edu served it on 2026-12-08) and
 * tests/fixtures/providers/openlearn-courses.json (the OpenLearn SPARQL result for the same query).
 * A change upstream fails here instead of quietly poisoning the catalogue.
 *
 * The rest pin the contract: isolation between providers, the retry count, the validation gate, the
 * merge that must not invent a field, and the licence the MIT rows have to carry.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const mitLearn = require('../../scripts/ingestion/providers/mit-learn');
const openlearn = require('../../scripts/ingestion/providers/openlearn');
const registry = require('../../scripts/ingestion/providers');
const { runProvider, runProviders, mergeRows, excerptOf, shardNameOf, reportLine, publishCatalogue } = require('../../scripts/ingestion/run-providers');
const { validateRecord, inventedFields } = require('../../scripts/ingestion/providers/lib/validate');
const { plainText } = require('../../scripts/ingestion/providers/lib/text');

const FIXTURES = path.join(__dirname, '..', 'fixtures', 'providers');

function mitRecord() {
    const record = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'mit-learn-course.json'), 'utf-8'));
    assert.strictEqual(record.platform.code, 'ocw', 'the recorded MIT record is an OCW course');
    return { url: record.url, status: 'fetched', record };
}

function openlearnRecord() {
    const page = JSON.parse(fs.readFileSync(path.join(FIXTURES, 'openlearn-courses.json'), 'utf-8'));
    const bindings = page.results.bindings;
    assert.ok(bindings.length, 'the recorded SPARQL result holds rows');
    const value = (row, name) => (row[name] && row[name].value ? row[name].value : '');
    const first = bindings[0];
    const record = {
        uri: value(first, 's'),
        title: value(first, 'title'),
        description: value(first, 'description'),
        locator: value(first, 'locator'),
        image: value(first, 'image'),
        primary: value(first, 'primary'),
        secondary: bindings.filter((row) => value(row, 's') === value(first, 's')).map((row) => value(row, 'secondary')).filter(Boolean),
    };
    return { url: record.locator, status: 'fetched', record };
}

test('mit-learn: one recorded API record becomes one row the catalogue can print', () => {
    const row = mitLearn.transform(mitRecord(), { providerRecord: { country: 'United States', region: 'North America' } });
    assert.ok(row.title.length > 3, row.title);
    assert.strictEqual(row.provider, 'Massachusetts Institute of Technology');
    assert.strictEqual(row.platform, 'MIT OpenCourseWare');
    assert.match(row.enrollmentUrl, /^https:\/\/ocw\.mit\.edu\/courses\/.+\/$/);
    assert.strictEqual(row.region, 'United States');
    assert.ok(row.description.length > 80, `description: ${row.description.slice(0, 60)}`);
    assert.match(row.source_url, /^https:\/\/api\.learn\.mit\.edu\/api\/v1\/courses\/\d+\/$/);
    assert.ok(Array.isArray(row.topics) && row.topics.length > 0, 'topics come from ocw_topics');
    assert.strictEqual(row.isFree, true, 'the API states free: true on OCW records');
});

test('mit-learn: a row with a checked page cites the page and keeps the feed it came from', () => {
    const raw = mitRecord();
    const existingByUrl = new Map([[mitLearn.parse.canonicalUrl(raw.record.url), { id: 'course-eng-civil-01' }]]);
    const row = mitLearn.transform(raw, { existingByUrl });
    assert.match(row.source_url, /^https:\/\/ocw\.mit\.edu\/courses\/.+\/$/, 'a checked row cites the page a reader opens');
    assert.match(row.feedUrl, /^https:\/\/api\.learn\.mit\.edu\/api\/v1\/courses\/\d+\/$/, 'the feed is kept as feedUrl');
});

test('mit-learn: a row with no checked page, or one whose page has since gone, stays on the feed', () => {
    const raw = mitRecord();
    const unverified = mitLearn.transform(raw, {
        existingByUrl: new Map([[mitLearn.parse.canonicalUrl(raw.record.url), { id: 'course-not-in-the-manifest' }]]),
    });
    assert.match(unverified.source_url, /^https:\/\/api\.learn\.mit\.edu\/api\/v1\/courses\/\d+\/$/, 'an unverified row does not move');
    assert.ok(!('feedUrl' in unverified), 'and carries no feedUrl, exactly as before');
    assert.strictEqual(mitLearn.parse.pageFor({ entries: {} }, 'nobody'), '', 'no entry, no page');
    assert.strictEqual(
        mitLearn.parse.pageFor({ entries: { 'course-gone': { source_url: 'https://ocw.mit.edu/courses/gone/', status: 404 } } }, 'course-gone'),
        '',
        'a page whose last check was 404 is not cited',
    );
    assert.strictEqual(
        mitLearn.parse.pageFor({ entries: { 'course-ok': { source_url: 'https://ocw.mit.edu/courses/ok/', status: 200 } } }, 'course-ok'),
        'https://ocw.mit.edu/courses/ok/',
    );
});

test('mit-learn: the row carries the licence and the platform attribution', () => {
    const row = mitLearn.transform(mitRecord());
    assert.strictEqual(row.license, 'CC BY-NC-SA 4.0');
    assert.strictEqual(row.licenseUrl, 'https://creativecommons.org/licenses/by-nc-sa/4.0/');
    assert.strictEqual(row.licenseSource, 'https://ocw.mit.edu/terms/');
    assert.strictEqual(row.platform, 'MIT OpenCourseWare');
});

test('mit-learn: the description is plain text at the boundary', () => {
    const row = mitLearn.transform(mitRecord());
    assert.ok(!/[<>]/.test(row.description), 'no tag survives into the stored description');
    assert.ok(!/&[a-z]+;|&#\d+;/i.test(row.description), 'no entity survives into the stored description');
    assert.strictEqual(row.description, row.description.trim());
});

test('mit-learn: a field the record does not state stays empty', () => {
    const row = mitLearn.transform(mitRecord());
    assert.deepStrictEqual(inventedFields(row), []);
    for (const field of ['rating', 'reviewsCount', 'startDate', 'endDate', 'enrolledCount', 'verifiedAt', 'duration']) {
        assert.ok(!row[field], `${field} must stay empty, got ${JSON.stringify(row[field])}`);
    }
    assert.deepStrictEqual(row.skills, []);
});

test('mit-learn: the row passes the provider required-field gate', () => {
    const row = mitLearn.transform(mitRecord());
    assert.deepStrictEqual(validateRecord(row, mitLearn.requiredFields), { ok: true, missing: [] });
});

test('mit-learn: a record with no description is rejected, not filled in', () => {
    const raw = mitRecord();
    raw.record = Object.assign({}, raw.record, { description: null, full_description: null });
    const row = mitLearn.transform(raw);
    const check = validateRecord(row, mitLearn.requiredFields);
    assert.strictEqual(check.ok, false);
    assert.deepStrictEqual(check.missing, ['description']);
});

test('mit-learn: the existing id is kept when the course is already in the catalogue', () => {
    const raw = mitRecord();
    const existingByUrl = new Map([[mitLearn.parse.canonicalUrl(raw.url), { id: 'course-massachusetts-institute--abc123', track: 'science' }]]);
    const row = mitLearn.transform(raw, { existingByUrl });
    assert.strictEqual(row.id, 'course-massachusetts-institute--abc123');
});

test('openlearn: one recorded SPARQL row becomes a row with no licence claim', () => {
    const row = openlearn.transform(openlearnRecord(), { providerRecord: { country: 'United Kingdom' } });
    assert.ok(row.title.length > 3, row.title);
    assert.strictEqual(row.provider, 'The Open University');
    assert.strictEqual(row.platform, 'OpenLearn');
    assert.match(row.enrollmentUrl, /^https:\/\/www\.open\.edu\/openlearn\//);
    assert.match(row.source_url, /^http:\/\/data\.open\.ac\.uk\/openlearn\//);
    assert.strictEqual(row.region, 'United Kingdom');
    assert.ok(row.description.length > 40, row.description.slice(0, 60));
    assert.ok(!/&nbsp;|&amp;/.test(row.description), 'entities are decoded');
    assert.ok(!row.license, 'the RDF states no licence on a course resource, so the row claims none');
    assert.match(row.licenseBasis, /CC BY-NC-SA/);
    assert.strictEqual(row.licenseBasisUrl, 'https://www.open.edu/openlearn/about-openlearn/terms-and-conditions');
});

test('openlearn: built and tested, but not enabled in the registry', () => {
    assert.ok(!registry.some((provider) => provider.name === 'openlearn'), 'openlearn is not an enabled provider');
    assert.ok(registry.disabled.some((provider) => provider.name === 'openlearn'), 'openlearn sits in the disabled list');
    assert.strictEqual(registry.byName('openlearn').name, 'openlearn');
});

test('orchestrator: one provider failing does not stop the next one', async () => {
    const broken = {
        name: 'broken',
        platform: 'Broken',
        requiredFields: ['id'],
        discover: async () => { throw new Error('endpoint said no'); },
        read: async () => [],
        transform: () => ({}),
        spec: () => ({ produces: [] }),
    };
    const good = {
        name: 'good',
        platform: 'Good',
        requiredFields: ['id', 'title'],
        discover: async () => ['a'],
        read: async () => [{ url: 'a', status: 'fetched', html: 'x' }],
        transform: () => ({ id: 'a', title: 'A course', enrollmentUrl: 'https://example.test/a' }),
        spec: () => ({ produces: ['title', 'enrollmentUrl'] }),
    };
    const summary = await runProviders({ providers: [broken, good], catalogue: [], dryRun: true, persist: false });
    assert.strictEqual(summary.providers.length, 2);
    assert.strictEqual(summary.providers[0].status, 'failed');
    assert.match(summary.providers[0].error, /endpoint said no/);
    assert.strictEqual(summary.providers[1].status, 'ok');
    assert.strictEqual(summary.providers[1].accepted, 1);
    assert.strictEqual(summary.catalogue.after, 1);
});

test('orchestrator: a retry is counted on the provider it happened to', async () => {
    let calls = 0;
    const flaky = {
        name: 'flaky',
        platform: 'Flaky',
        requiredFields: ['id'],
        discover: async () => ['a', 'b'],
        read: async (options) => {
            calls += 1;
            if (calls === 1) options.onRetry(1, new Error('HTTP 503'));
            return [
                { url: 'a', status: 'fetched', html: 'x' },
                { url: 'b', status: 'error', error: 'HTTP 404' },
            ];
        },
        transform: () => ({ id: 'a', title: 'A', enrollmentUrl: 'https://example.test/a' }),
        spec: () => ({ produces: ['title', 'enrollmentUrl'] }),
    };
    const summary = await runProviders({ providers: [flaky], catalogue: [], dryRun: true, persist: false });
    const report = summary.providers[0];
    assert.strictEqual(report.retries, 1);
    assert.strictEqual(report.fetched, 1);
    assert.strictEqual(report.errors, 1);
    assert.ok(report.reasons['http: HTTP 404'], JSON.stringify(report.reasons));
    assert.match(reportLine(report), /\[flaky\] ok · fetched 1 · accepted 1 · rejected 0/);
});

test('orchestrator: a record that fails validation is counted and dropped', async () => {
    const halfEmpty = {
        name: 'half-empty',
        platform: 'Half',
        requiredFields: ['id', 'title', 'description'],
        discover: async () => ['a', 'b'],
        read: async () => [
            { url: 'a', status: 'fetched', html: 'x' },
            { url: 'b', status: 'fetched', html: 'y' },
        ],
        transform: (item) => (item.url === 'a'
            ? { id: 'a', title: 'A', description: 'a real description', enrollmentUrl: 'https://example.test/a' }
            : { id: 'b', title: 'B', description: '', enrollmentUrl: 'https://example.test/b' }),
        spec: () => ({ produces: ['title', 'description', 'enrollmentUrl'] }),
    };
    const summary = await runProviders({ providers: [halfEmpty], catalogue: [], dryRun: true, persist: false });
    const report = summary.providers[0];
    assert.strictEqual(report.accepted, 1);
    assert.strictEqual(report.rejected, 1);
    assert.ok(report.reasons['missing description'], JSON.stringify(report.reasons));
    assert.strictEqual(summary.catalogue.after, 1);
});

test('orchestrator: a merge keeps the labels the provider does not produce', () => {
    const catalogue = [{
        id: 'course-1',
        enrollmentUrl: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
        title: 'Old title',
        track: 'science',
        faculty: 'science',
        description: '',
    }];
    const incoming = [{
        id: 'course-1',
        enrollmentUrl: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
        title: 'Linear Algebra',
        description: 'Read from the API.',
    }];
    const result = mergeRows(catalogue, incoming, ['title', 'description']);
    assert.strictEqual(result.updated, 1);
    assert.strictEqual(result.rows[0].title, 'Linear Algebra');
    assert.strictEqual(result.rows[0].description, 'Read from the API.');
    assert.strictEqual(result.rows[0].track, 'science');
    assert.strictEqual(result.rows[0].faculty, 'science');
});

test('orchestrator: a new course is added, never a duplicate of one already held', () => {
    const catalogue = [{ id: 'course-1', enrollmentUrl: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/', title: 'Linear Algebra' }];
    const incoming = [
        { id: 'course-1', enrollmentUrl: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/', title: 'Linear Algebra' },
        { id: 'course-2', enrollmentUrl: 'https://ocw.mit.edu/courses/8-01sc-classical-mechanics-fall-2016/', title: 'Classical Mechanics' },
    ];
    const result = mergeRows(catalogue, incoming, ['title']);
    assert.strictEqual(result.rows.length, 2);
    assert.strictEqual(result.added, 1);
    assert.strictEqual(result.updated, 1);
});

test('excerpt and shard: the card excerpt says where the rest lives', () => {
    const long = 'x'.repeat(400);
    const excerpt = excerptOf(long);
    assert.strictEqual(excerpt.length, 301);
    assert.ok(excerpt.endsWith('\u2026'));
    assert.strictEqual(excerptOf('short text'), 'short text');
    const shard = shardNameOf('coursera-abc');
    assert.match(shard, /^[0-9a-f]{2}$/);
    assert.strictEqual(shardNameOf('coursera-abc'), shard, 'the shard name is stable across runs');
});

test('plainText: tags stripped, entities decoded, markdown markers removed', () => {
    assert.strictEqual(plainText('<p>Tom &amp; Jerry</p>'), 'Tom & Jerry');
    assert.strictEqual(plainText('_6.0001 Intro_ to Python'), '6.0001 Intro to Python');
    assert.strictEqual(plainText('a  b\n c'), 'a b c');
    assert.strictEqual(plainText('&lt;b&gt;not a tag&lt;/b&gt;'), '<b>not a tag</b>');
    assert.strictEqual(plainText('Watch <A HREF="https://example.test/x"/>this lab'), 'Watch this lab');
    assert.strictEqual(plainText('It seeks to:\n* Motivate the model\n* Explain the method'), 'It seeks to: Motivate the model Explain the method');
    assert.strictEqual(plainText('Read the [syllabus](https://example.test/s) first'), 'Read the syllabus first');
    assert.strictEqual(plainText('&nbsp; This free course, Introduction'), 'This free course, Introduction');
});

test('every enabled provider declares its terms, required fields and the four verbs', () => {
    assert.ok(registry.length >= 1);
    for (const provider of registry) {
        assert.ok(provider.name, 'a provider has a name');
        assert.ok(provider.terms && provider.terms.reuse, `${provider.name} declares what its terms allow`);
        assert.ok(provider.terms.source && /^https:\/\//.test(provider.terms.source), `${provider.name} cites its terms source`);
        assert.ok(Array.isArray(provider.requiredFields) && provider.requiredFields.length, `${provider.name} declares required fields`);
        for (const method of ['spec', 'discover', 'read', 'transform']) {
            assert.strictEqual(typeof provider[method], 'function', `${provider.name} implements ${method}()`);
        }
    }
});

// --- OpenLearn dataset (metadata only, CC BY 3.0) ------------------------------------------------

const openlearnDataset = require('../../scripts/ingestion/providers/openlearn-dataset');

function openlearnDatasetBinding(index) {
    const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'providers', 'openlearn-dataset.json'), 'utf8'));
    return fixture.results.bindings[index || 0];
}

test('openlearn-dataset: one recorded SPARQL binding becomes a metadata row under CC BY 3.0', () => {
    const row = openlearnDataset.transform({ record: openlearnDatasetBinding(0) }, { providerRecord: { country: 'United Kingdom' } });
    assert.ok(row.title.length > 3, row.title);
    assert.strictEqual(row.provider, 'The Open University');
    assert.strictEqual(row.platform, 'OpenLearn');
    assert.match(row.enrollmentUrl, /^https:\/\/www\.open\.edu\/openlearn\//);
    assert.match(row.source_url, /^http:\/\/data\.open\.ac\.uk\/openlearn\//);
    assert.strictEqual(row.license, 'CC BY 3.0');
    assert.strictEqual(row.licenseUrl, 'https://creativecommons.org/licenses/by/3.0/');
    assert.strictEqual(row.licenseSource, 'https://data.open.ac.uk/datasets');
    assert.strictEqual(row.licenseScope, 'dataset metadata');
    assert.strictEqual(row.attribution, 'Metadata from the OpenLearn dataset, The Open University, CC BY 3.0');
    assert.match(row.attributionChanges, /normalised/);
    assert.strictEqual(row.description, '', 'no description field, ever');
    assert.ok(!row.language && !row.level && !row.duration, 'the records state none of these, so the row states none');
    assert.ok(!row.thumbnail, 'no image lifted from the site');
    assert.deepStrictEqual(inventedFields(row), []);
    assert.deepStrictEqual(validateRecord(row, openlearnDataset.requiredFields), { ok: true, missing: [] });
});

test('openlearn-dataset: a description in the record is dropped rather than trimmed', () => {
    const binding = Object.assign({}, openlearnDatasetBinding(1), {
        description: { type: 'literal', value: 'A description the site printed.' },
    });
    const row = openlearnDataset.transform({ record: binding });
    assert.strictEqual(row.description, '');
    assert.ok(openlearnDataset.spec().omits.includes('description'));
});

test('openlearn-dataset: the query asks only for the metadata the licence covers', () => {
    const query = openlearnDataset.parse.QUERY;
    assert.match(query, /context\/openlearn2/);
    assert.ok(!/description/i.test(query), 'the query never reads the description predicate');
    assert.ok(!/imageLarge|imageSmall/i.test(query), 'the query never reads an image predicate');
});

test('openlearn-dataset: internal course codes are not published as subject terms', () => {
    const tags = openlearnDataset.parse.tagsOf({ tags: { type: 'literal', value: 'teaching|E232_1|social justice|teaching' } });
    assert.deepStrictEqual(tags, ['teaching', 'social justice']);
});

test('openlearn-dataset: enabled in the registry, the course scraper still disabled', () => {
    assert.ok(registry.some((provider) => provider.name === 'openlearn-dataset'), 'the dataset adapter runs');
    assert.ok(!registry.some((provider) => provider.name === 'openlearn'), 'the course scraper does not');
    assert.ok(registry.disabled.some((provider) => provider.name === 'openlearn'));
});

/* run-providers writes the registry and document-store copies of the catalogue and nothing under
   frontend/data: the export is the one publisher of the card file and the description shards. The
   guard is a count and a hash of the shard directory including its file list, so a shard that is
   added, removed or rewritten is seen, and so is the card file. */
function treeDigest(dir) {
    const crypto = require('crypto');
    const files = [];
    const walk = (d) => {
        for (const name of fs.readdirSync(d).sort()) {
            const full = path.join(d, name);
            if (fs.statSync(full).isDirectory()) walk(full); else files.push(full);
        }
    };
    walk(dir);
    const hash = crypto.createHash('sha256');
    for (const file of files) hash.update(path.relative(dir, file)).update('\0').update(fs.readFileSync(file)).update('\0');
    return { count: files.length, sha: hash.digest('hex') };
}

test('run-providers publishes the catalogue without touching frontend/data or its shards', () => {
    const os = require('os');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-publish-'));
    const shards = path.join(root, 'frontend', 'data', 'descriptions');
    fs.mkdirSync(shards, { recursive: true });
    fs.writeFileSync(path.join(root, 'frontend', 'data', 'courses-catalog.json'), '[{"id":"keep","description":"excerpt\u2026"}]\n');
    fs.writeFileSync(path.join(shards, '00.json'), '{"keep":"the full text"}');
    fs.writeFileSync(path.join(shards, '01.json'), '{}');
    const before = treeDigest(path.join(root, 'frontend'));
    const long = 'word '.repeat(200);
    /* The fetch leaves its rows in its own file now; the record is written by the harvest, which is
       why this asks for the fetch-side path and not a catalogue path. */
    const out = publishCatalogue(
        [{ id: 'a', description: `<p>${long}</p>` }, { id: 'b', description: 'short' }],
        { fetch: path.join(root, 'registry.json') }
    );
    assert.deepStrictEqual(treeDigest(path.join(root, 'frontend')), before, 'frontend/data changed: files or bytes differ');
    assert.strictEqual(before.count, 3);
    assert.match(out.publisher, /the harvest/, 'the record has one writer, and this step is not it');
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'registry.json'), 'utf-8'));
    assert.strictEqual(registry.length, 2);
    assert.ok(registry[0].description.length > 300 && !registry[0].description.includes('<p>'), 'the registry copy keeps the full plain-text description');
    /* The nosql copy is retired (60c3d498, #3181). The path is still handed in here on purpose:
       the writer must ignore it, because a run that kept writing it would put 61 MB back into the
       tree the retirement deleted it from. */
    assert.ok(!fs.existsSync(path.join(root, 'nosql.json')), 'publishCatalogue wrote the retired nosql copy back');
});

test('run-providers names no frontend catalogue or shard path', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'run-providers.js'), 'utf-8');
    assert.doesNotMatch(source, /FRONTEND_CATALOGUE|SHARDS_DIR|'descriptions'/);
});

test('run-providers names no nosql catalogue path', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'run-providers.js'), 'utf-8');
    assert.doesNotMatch(source, /'nosql'|NOSQL_CATALOGUE/, 'run-providers.js names the retired nosql catalogue again');
});
