/*
 * A course that grants no certificate must compare equal between the two catalogue copies.
 *
 * The shipped copy (frontend/data) is written by `ordered()`, which follows the record's own
 * key list and drops a key the list does not mention. The registry copy is written by the
 * provider pass, whose row builder used to put `certificate: ""` on every MIT record. A course
 * whose source publishes no certificate therefore had the key on one side and not on the other,
 * which is exactly what `COPY-DRIFT ... 1 that differ in content (e.g. course-eng-civil-01)`
 * reported. The builder now writes the field only when the source grants a certificate.
 */
const test = require('node:test');
const assert = require('node:assert');

const { ordered, COURSE_ORDER } = require('../../backend/lib/dataset-shapes');
const mit = require('../../scripts/ingestion/providers/mit-learn');

// the API record for course-eng-civil-01 (api.learn.mit.edu/api/v1/courses/4205/), reduced to
// the fields the row builder reads
const OCW_RECORD = {
    id: 4205,
    title: 'Engineering Mechanics I',
    url: 'https://ocw.mit.edu/courses/1-050-engineering-mechanics-i-fall-2007/',
    description: 'Foundational civil and structural engineering mechanics.',
    free: true,
    certification: false,
    certification_type: { code: 'none', name: 'No Certificate' },
    runs: [],
    course: { course_numbers: [{ value: '1.050' }] },
};

// the same shape, for a course that does grant one
const CERTIFIED_RECORD = Object.assign({}, OCW_RECORD, {
    id: 9001,
    url: 'https://ocw.mit.edu/courses/certified-example/',
    certification: true,
    certification_type: { code: 'professional', name: 'Professional Certificate' },
});

// the shipped row for course-eng-civil-01, as the database holds it: the source's own key list,
// with no certificate among them
const SHIPPED_KEYS = [
    'id', 'title', 'provider', 'platform', 'track', 'faculty', 'isFree', 'enrollmentUrl',
    'description', 'region', 'language', 'thumbnail', 'level', 'source_url',
];

const shippedRow = () => ordered(
    { field_order: SHIPPED_KEYS.join(',') },
    {
        id: 'course-eng-civil-01',
        title: 'Engineering Mechanics I',
        provider: 'Massachusetts Institute of Technology',
        platform: 'MIT OpenCourseWare',
        track: 'civil-engineering',
        faculty: 'engineering',
        isFree: true,
        enrollmentUrl: OCW_RECORD.url,
        description: OCW_RECORD.description,
        region: 'United States',
        language: '',
        thumbnail: '',
        level: 'Undergraduate',
        source_url: 'https://api.learn.mit.edu/api/v1/courses/4205/',
        certificate: '',
    },
    COURSE_ORDER
);

// the guard drops these two before comparing (scripts/ci/verify-data-counts.js SHIPPED_ONLY)
const comparable = (row) => {
    const out = Object.assign({}, row);
    delete out.description;
    delete out.descriptionSource;
    return out;
};

test('a record whose source grants no certificate carries no certificate key', () => {
    const row = mit.transform({ record: OCW_RECORD });
    assert.strictEqual('certificate' in row, false, 'the row must not invent certificate: ""');
});

test('a record whose source grants one still carries it', () => {
    const row = mit.transform({ record: CERTIFIED_RECORD });
    assert.strictEqual(row.certificate, 'Professional Certificate');
});

test('the two copies agree about certificate for a course that grants none', () => {
    const registry = comparable(mit.transform({ record: OCW_RECORD }));
    const shipped = comparable(shippedRow());
    assert.strictEqual('certificate' in registry, 'certificate' in shipped);
    assert.deepStrictEqual(registry.certificate, shipped.certificate);
});
