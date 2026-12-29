/* PATCH /auth/profile with an empty name, at the route the MySQL build actually serves.
 *
 * On 8d36c84a the guard in backend/routes/auth.api.routes.js was
 *
 *     if ((body.name !== undefined || body.fullName !== undefined) && !String(body.name || body.fullName).trim())
 *
 * which is false for "" because "" || undefined is undefined and String(undefined) is "undefined".
 * So {"name":""} passed the check, ran `UPDATE app_users SET full_name = ?`, and answered 200: the
 * account lost the name every page greets it by, and the settings form said it had saved.
 *
 * This file runs that router handler for real, mounted in express, with only the database, mongo and
 * the auth middleware replaced by stubs that record whether SQL was reached. It proves the decision
 * at the route, not in a copy of the rule: a blank name is refused with a 4xx and a sentence before
 * any statement runs, and a real name still reaches the UPDATE, trimmed.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const ROOT = require('../paths').ROOT;
const SENTENCE = 'A name is required: it cannot be blank or only spaces.';

/* Every statement the router tries, in order. Empty means the request never reached the database. */
const statements = [];

function stub(relativePath, exports) {
    const full = path.join(ROOT, relativePath);
    return { [full]: exports, [`${full}.js`]: exports };
}

const fakes = Object.assign(
    {},
    stub('backend/db/mysql', {
        one: (sql, params) => { statements.push([sql, params]); return null; },
        query: (sql, params) => { statements.push([sql, params]); return []; },
        queryAll: (sql, params) => { statements.push([sql, params]); return []; },
        transaction: async () => { throw new Error('no transaction in this test'); },
    }),
    stub('backend/db/mongo', { logEvent: async () => {}, insertOne: async () => {}, find: async () => [] }),
    stub('backend/middleware/auth', {
        /* The session is not what this test is about: one signed-in account, no token parsing. */
        requireAuth: (req, res, next) => { req.user = { id: 'user-1', role: 'student' }; next(); },
        requireRole: () => (req, res, next) => next(),
        requireScope: () => (req, res, next) => next(),
        sha256: (value) => `sha-${String(value).length}`,
    })
);

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
    let resolved = null;
    try { resolved = Module._resolveFilename(request, parent, isMain); } catch (err) { resolved = null; }
    if (resolved && fakes[resolved]) return fakes[resolved];
    return originalLoad.apply(this, arguments);
};

const express = require('express');
const router = require('../../backend/routes/auth.api.routes');

Module._load = originalLoad;

test('the SQL router refuses a blank name before any statement runs', async (t) => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/auth', router);
    /* The app's own error handler, in the shape it answers with: status, success, error. */
    app.use((err, req, res, next) => res.status(err.status || 500).json({ success: false, error: err.message }));

    const server = app.listen(0);
    const url = `http://127.0.0.1:${server.address().port}/api/v1/auth/profile`;
    const patch = (body) => { statements.length = 0; return fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    }); };

    try {
        for (const [label, body] of [
            ['an empty name', { name: '' }],
            ['a name of spaces', { name: '   ' }],
            ['a tab', { name: '\t' }],
            ['an empty name under the API\'s other spelling', { fullName: '' }],
            ['a spaces-only name under the other spelling', { fullName: '  ' }],
            ['a null name', { name: null }],
        ]) {
            const refused = await patch(body);
            assert.equal(refused.status, 400, `${label} is refused by the route`);
            assert.equal((await refused.json()).error, SENTENCE, `${label} is refused with the sentence a person can act on`);
            assert.deepEqual(statements, [], `${label} is refused before the database is touched`);
        }

        const notText = await patch({ name: 42 });
        assert.equal(notText.status, 400, 'a number is not a name');
        assert.equal((await notText.json()).error, 'name must be text, not a number.');
        assert.deepEqual(statements, [], 'a number is refused before the database is touched');

        const nothing = await patch({});
        assert.equal(nothing.status, 400, 'a save with no editable field is refused');
        assert.equal((await nothing.json()).error, 'No editable fields supplied.');
        assert.deepEqual(statements, [], 'an empty save is refused before the database is touched');

        /* One character is a name, and the guard must not have swallowed the whole endpoint. */
        const oneChar = await patch({ name: 'A' });
        assert.equal(oneChar.status, 200, 'a one-character name is saved');
        assert.equal(statements.length >= 1, true, 'a real name reaches the UPDATE');
        assert.match(String(statements[0][0]), /UPDATE app_users SET full_name = \?/, 'the name is written to its column');
        assert.deepEqual(statements[0][1], ['A', 'user-1'], 'the name is written trimmed, for this account');

        const padded = await patch({ name: '  Nadia Kamel  ' });
        assert.equal(padded.status, 200);
        assert.deepEqual(statements[0][1], ['Nadia Kamel', 'user-1'], 'a padded name is stored trimmed');

        const otherSpelling = await patch({ fullName: 'Nadia K.' });
        assert.equal(otherSpelling.status, 200, 'the API\'s other spelling of the field still renames');
        assert.deepEqual(statements[0][1], ['Nadia K.', 'user-1']);
    } finally {
        server.close();
    }
});
