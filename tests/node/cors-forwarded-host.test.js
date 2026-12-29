'use strict';
/**
 * What decides whether a caller's origin is "the same host as the request".
 *
 * It used to prefer X-Forwarded-Host, which the caller writes: with ALLOWED_ORIGINS naming its
 * origins, a request from an attacker's origin that also set X-Forwarded-Host to that host got its
 * origin reflected back with Access-Control-Allow-Credentials: true. The API authenticates from the
 * Authorization header today, so nothing was gained by it; the point of this test is that the header
 * stops deciding before anything does gain by it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'cors-test-secret-32bytes-minimum!!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-cors-${process.pid}.json`);

function appWith(origins) {
    process.env.ALLOWED_ORIGINS = origins;
    delete require.cache[require.resolve('../../backend/config/env')];
    for (const key of Object.keys(require.cache)) {
        if (key.includes(`${path.sep}backend${path.sep}app.js`) || key.includes(`${path.sep}backend${path.sep}config${path.sep}env.js`)) {
            delete require.cache[key];
        }
    }
    return require('../../backend/app').createApp({ mode: 'lite' });
}

test('a spoofed X-Forwarded-Host does not make an attacker origin the same host', async (t) => {
    const app = appWith('http://127.0.0.1:3000');
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());

    const honest = await fetch(`${origin}/api/v1/ping`, { headers: { Origin: 'https://attacker.example' } });
    assert.strictEqual(honest.headers.get('access-control-allow-origin'), null, 'an unnamed origin is refused');

    const spoofed = await fetch(`${origin}/api/v1/ping`, {
        headers: { Origin: 'https://attacker.example', 'X-Forwarded-Host': 'attacker.example' },
    });
    assert.strictEqual(spoofed.headers.get('access-control-allow-origin'), null,
        'and the header the caller writes does not change that');
    assert.strictEqual(spoofed.headers.get('access-control-allow-credentials'), null,
        'nor does it earn a credentialed answer');
});

test('a named origin and the serving origin are still allowed', async (t) => {
    const app = appWith('https://huntyourtrack.example');
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());

    const named = await fetch(`${origin}/api/v1/ping`, { headers: { Origin: 'https://huntyourtrack.example' } });
    assert.equal(named.headers.get('access-control-allow-origin'), 'https://huntyourtrack.example',
        'ALLOWED_ORIGINS still means what it says');
    assert.equal(named.headers.get('access-control-allow-credentials'), 'true');

    const sameHost = await fetch(`${origin}/api/v1/ping`, { headers: { Origin: origin } });
    assert.equal(sameHost.headers.get('access-control-allow-origin'), origin,
        'and the host that served the request is still recognised as itself');
});
