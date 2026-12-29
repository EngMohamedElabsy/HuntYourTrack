'use strict';
/**
 * Account truth: the four gaps found by reading the account surface against the schema.
 *
 *  1. Changing your password ends every other session, and keeps the one that changed it.
 *  2. A field longer than its column is refused with a sentence naming the limit, before anything
 *     is written, so a save that trips one field does not half-apply the others.
 *  3. The settings page cannot rewrite a discipline the person did not choose.
 *  4. No faculty means no guess: the select keeps what the account holds and offers every value
 *     the product can store.
 *
 * 1 and 2 are proved by running the lite router, which shares the API's sentences and limits.
 * The SQL router cannot run here without MySQL, so its two matching changes are asserted against
 * the source: the same revocation, and the same maxima imported from lib/validate.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'account-truth-test-secret-32bytes-minimum!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-account-truth-${process.pid}.json`);

const { createApp } = require('../../backend/app');
const rateLimit = require('../../backend/lib/rate-limit');

/* The account endpoints hold a token bucket (backend/lib/rate-limit.js: capacity 3, one token
   every six seconds). A test that signs in four times in a row is exactly what that bucket is
   there to refuse, so the buckets are cleared between calls instead of the assertions being
   weakened to avoid them. */
function clearBuckets() {
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);
}

const ROOT = require('../paths').ROOT;

function json(response) {
    return response.json().catch(() => ({}));
}

test('account truth', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    const api = `${origin}/api/v1`;

    const post = (p, body, token) => { clearBuckets(); return fetch(api + p, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
    }); };
    const patch = (p, body, token) => { clearBuckets(); return fetch(api + p, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
    }); };
    const me = (token) => { clearBuckets(); return fetch(`${api}/auth/me`, { headers: { Authorization: `Bearer ${token}` } }); };

    const email = `truth${Date.now()}@hyt.test`;
    const password = 'OriginalPass123!';
    const registered = await post('/auth/register', { name: 'Nadia Kamel', email, password, role: 'student', faculty: 'science', department: 'Bioinformatics' });
    assert.equal(registered.status, 201, 'the fixture account registers');

    const tokenA = (await json(await post('/auth/login', { email, password }))).token;
    const tokenB = (await json(await post('/auth/login', { email, password }))).token;
    assert.ok(tokenA && tokenB, 'two sessions for the same account');
    assert.notEqual(tokenA, tokenB, 'the two sign-ins are different sessions');

    await t.test('changing the password ends the other session and keeps this one', async () => {
        const changed = await post('/auth/password', { currentPassword: password, newPassword: 'ChangedPass456!' }, tokenA);
        assert.equal(changed.status, 200, 'the password change succeeds');

        assert.equal((await me(tokenB)).status, 401, 'the other device is signed out by the change');
        assert.equal((await me(tokenA)).status, 200, 'the session that changed the password still works');
        assert.equal((await post('/auth/login', { email, password })).status, 401, 'the old password no longer signs in');
        assert.equal((await post('/auth/login', { email, password: 'ChangedPass456!' })).status, 200, 'the new password does');
    });

    await t.test('a field longer than its column is refused, and nothing else in the save is applied', async () => {
        const tooLongDepartment = 'x'.repeat(81);
        const refused = await patch('/auth/profile', { name: 'Renamed By The Same Save', department: tooLongDepartment }, tokenA);
        assert.equal(refused.status, 400, 'an 81-character department is refused');
        assert.equal((await json(refused)).error, 'department must be 80 characters or fewer.', 'the sentence names the limit, in the wording both routers use');
        const after = await json(await me(tokenA));
        assert.equal(after.user.name, 'Nadia Kamel', 'the name in the same request was not written either');

        assert.equal((await patch('/auth/profile', { name: 'x'.repeat(121) }, tokenA)).status, 400, 'a 121-character name is refused');
        assert.equal((await patch('/auth/profile', { bio: 'x'.repeat(2001) }, tokenA)).status, 400, 'a 2001-character bio is refused');
        assert.equal((await patch('/auth/profile', { faculty: 'y'.repeat(81) }, tokenA)).status, 400, 'an 81-character faculty is refused');

        const valid = await patch('/auth/profile', { name: 'Nadia K.', department: 'Bioinformatics & Genomics' }, tokenA);
        assert.equal(valid.status, 200, 'a valid save in the same shape still works');
        const stored = await json(await me(tokenA));
        assert.equal(stored.user.name, 'Nadia K.');
        assert.equal(stored.user.department, 'Bioinformatics & Genomics');
    });

    await t.test('registration refuses a faculty or department the columns cannot hold', async () => {
        const overFaculty = await post('/auth/register', { name: 'Long Faculty', email: `lf${Date.now()}@hyt.test`, password: 'AnotherPass123!', role: 'student', faculty: 'z'.repeat(81) });
        assert.equal(overFaculty.status, 400);
        assert.equal((await json(overFaculty)).error, 'Faculty must be 80 characters or fewer.');
        const overDepartment = await post('/auth/register', { name: 'Long Dept', email: `ld${Date.now()}@hyt.test`, password: 'AnotherPass123!', role: 'student', department: 'd'.repeat(81) });
        assert.equal(overDepartment.status, 400);
        assert.equal((await json(overDepartment)).error, 'Department must be 80 characters or fewer.');
    });

    await t.test('a discipline the onboarding wizard writes survives a profile save untouched', async () => {
        const before = await json(await me(tokenA));
        assert.equal(before.user.faculty, 'science', 'the account holds the wizard value');
        const saved = await patch('/auth/profile', { bio: 'A bio edit, nothing else.' }, tokenA);
        assert.equal(saved.status, 200);
        const after = await json(await me(tokenA));
        assert.equal(after.user.faculty, 'science', 'a bio edit does not rewrite the discipline');
    });

    await t.test('a blank or spaces-only name is refused, and the account keeps the name it had', async () => {
        /* The API router's check was `!String(body.name || body.fullName).trim()`, which is false
           for "" ("" || undefined is undefined, String(undefined) is "undefined"), so an empty name
           was written and the save answered 200. This proves the boundary on the lite router, which
           now makes the same decision from the same helper as the SQL router and the demo. */
        const SENTENCE = 'A name is required: it cannot be blank or only spaces.';
        for (const [label, payload] of [
            ['an empty name', { name: '' }],
            ['a name of spaces', { name: '   ' }],
            ['an empty name under the API\'s other spelling', { fullName: '' }],
            ['a spaces-only name under the other spelling', { fullName: ' \t ' }],
            ['a null name', { name: null }],
        ]) {
            const refused = await patch('/auth/profile', payload, tokenA);
            assert.equal(refused.status, 400, `${label} is refused`);
            assert.equal((await json(refused)).error, SENTENCE, `${label} is refused with the sentence a person can act on`);
        }
        const number = await patch('/auth/profile', { name: 42 }, tokenA);
        assert.equal(number.status, 400, 'a number is not a name');
        assert.equal((await json(number)).error, 'name must be text, not a number.');

        assert.equal((await json(await me(tokenA))).user.name, 'Nadia K.', 'every refused save left the name the account had');

        const oneChar = await patch('/auth/profile', { name: 'A' }, tokenA);
        assert.equal(oneChar.status, 200, 'one character is a name');
        assert.equal((await json(oneChar)).user.name, 'A');

        const padded = await patch('/auth/profile', { name: '  Nadia Kamel  ' }, tokenA);
        assert.equal((await json(padded)).user.name, 'Nadia Kamel', 'a name is stored trimmed');

        const otherSpelling = await patch('/auth/profile', { fullName: 'Nadia K.' }, tokenA);
        assert.equal((await json(otherSpelling)).user.name, 'Nadia K.', 'the API\'s other spelling of the field still renames');

        const emptyOther = await patch('/auth/profile', { name: 'Nadia Kamel', department: '' }, tokenA);
        assert.equal(emptyOther.status, 200, 'an empty optional field is not a name: it clears, it does not refuse');
    });

    server.close();
    try { fs.rmSync(process.env.LITE_STATE_FILE, { force: true }); } catch (err) { /* already gone */ }
});

test('the settings page cannot rewrite a discipline it cannot show', () => {
    const html = fs.readFileSync(path.join(ROOT, 'frontend/pages/student.html'), 'utf8');

    assert.match(html, /id="settings-name"[^>]*maxlength="120"/, 'the name input carries its limit');
    assert.match(html, /id="settings-department"[^>]*maxlength="80"/, 'the department input carries its limit');
    assert.match(html, /id="settings-bio"[^>]*maxlength="2000"/, 'the bio input carries its limit');

    const select = html.slice(html.indexOf('id="settings-faculty"'), html.indexOf('</select>', html.indexOf('id="settings-faculty"')));
    for (const value of ['', 'computers', 'engineering', 'commerce', 'law', 'other', 'computers-ai', 'business', 'science']) {
        assert.ok(select.includes(`value="${value}"`), `the faculty select offers "${value}", which the product can store`);
    }

    assert.ok(!/el\.value = match \? match\.value : 'computers'/.test(html), 'an unrecognised faculty is no longer replaced with computers');
    assert.ok(html.includes('el.appendChild(extra)'), 'an unrecognised faculty keeps its own option');
    assert.ok(html.includes('if (facultyEl && facultyEl.value !== loadedFacultyValue) profilePayload.faculty'),
        'the faculty is posted only when the person changed it');
});

test('the SQL router carries the same two rules, which cannot run here without MySQL', () => {
    const sql = fs.readFileSync(path.join(ROOT, 'backend/routes/auth.api.routes.js'), 'utf8');
    assert.match(sql, /require\('\.\.\/lib\/validate'\)/, 'the maxima come from lib/validate, not from the route');
    assert.match(sql, /UPDATE app_sessions SET revoked_at = NOW\(\) WHERE user_id = \? AND revoked_at IS NULL AND token_hash <> \?/,
        'changing the password ends the other sessions in the SQL build too');
    assert.match(sql, /Faculty must be \$\{MAX\.faculty\} characters or fewer\./, 'the SQL build refuses an over-long faculty');
    assert.match(sql, /Department must be \$\{MAX\.department\} characters or fewer\./, 'the SQL build refuses an over-long department');

    /* The blank-name rule is one decision in one helper, called by both routers and mirrored in the
       browser demo, because a client must not be able to tell which layer answered. */
    const validate = fs.readFileSync(path.join(ROOT, 'backend/lib/validate.js'), 'utf8');
    assert.match(validate, /function profileName\(value\)/, 'lib/validate owns the blank-name decision');
    assert.match(sql, /profileName\(askedName\)/, 'the SQL router asks lib/validate');
    assert.match(sql, /const askedName = body\.name !== undefined \? body\.name : body\.fullName;/, 'the SQL router reads both spellings of the field');
    assert.doesNotMatch(sql, /if \(\(body\.name !== undefined \|\| body\.fullName !== undefined\)/, 'the check that let an empty name through is gone from the code');

    const lite = fs.readFileSync(path.join(ROOT, 'backend/lite/routes.js'), 'utf8');
    assert.match(lite, /profileName\(askedName\)/, 'the lite router asks the same helper');

    const demo = fs.readFileSync(path.join(ROOT, 'frontend/js/local-api.js'), 'utf8');
    assert.match(demo, /A name is required: it cannot be blank or only spaces\./, 'the demo refuses a blank name with the same sentence');
    assert.match(demo, /hasOwnProperty\.call\(body, 'fullName'\)/, 'the demo accepts the API\'s other spelling instead of dropping it silently');
});
