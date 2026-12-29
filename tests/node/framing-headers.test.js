'use strict';
/**
 * Nothing this site serves may be framed by another site.
 *
 * Without it the sign-in page can be put in an iframe on someone else's page and used for login
 * CSRF: the person types into the real form inside a frame they did not know was there, and their
 * later saves and applications land in an account the attacker controls. The console was only
 * protected by the session cookie being SameSite=Lax, which is a property of the cookie rather than
 * a statement the page makes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'framing-test-secret-32bytes-minimum!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-framing-${process.pid}.json`);

const { createApp } = require('../../backend/app');

test('every answer says it may not be framed elsewhere', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());

    /* The sign-in page, the landing page, a role page the gate bounces, and a path that does not
       exist: a header that is only on the happy path is not a header. */
    for (const path of ['/pages/auth.html', '/', '/pages/admin.html', '/no-such-page.html']) {
        const res = await fetch(origin + path, { redirect: 'manual' });
        assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN', `${path} says SAMEORIGIN`);
        assert.equal(res.headers.get('content-security-policy'), "frame-ancestors 'self'",
            `${path} carries frame-ancestors and nothing that would break the page`);
    }
});

test('the API answers carry it too', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());

    const res = await fetch(`${origin}/api/v1/ping`);
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(res.headers.get('content-security-policy'), "frame-ancestors 'self'");
});
