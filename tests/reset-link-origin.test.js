'use strict';
/**
 * The origin a password-reset link points at.
 *
 * The link used to be built from the request's Host header when PUBLIC_ORIGIN was unset, and
 * PUBLIC_ORIGIN was set nowhere. A request with `Host: attacker.example` therefore produced a real
 * reset mail whose link pointed at the attacker's domain with a live single-use token in it: the
 * account was theirs once the person clicked. Every case below is one of the ways that could come
 * back.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'reset-link-test-secret-32bytes-min!!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-reset-link-${process.pid}.json`);
delete process.env.PUBLIC_ORIGIN;

const { createApp } = require('../backend/app');
const reset = require('../backend/lib/reset');
const mail = require('../backend/lib/mail');
const rateLimit = require('../backend/lib/rate-limit');

test('the link is built from the configured origin and nothing else', (t) => {
    t.after(() => { delete process.env.PUBLIC_ORIGIN; });

    delete process.env.PUBLIC_ORIGIN;
    assert.equal(reset.configuredOrigin(), '', 'unset is unset, not a guess');
    assert.equal(reset.link('tok'), '', 'and no link is built at all');

    process.env.PUBLIC_ORIGIN = 'https://huntyourtrack.example/';
    assert.equal(reset.configuredOrigin(), 'https://huntyourtrack.example', 'a trailing slash is not part of an origin');
    assert.equal(reset.link('tok'), 'https://huntyourtrack.example/pages/reset.html?token=tok');
    assert.equal(reset.link('a b&c'), 'https://huntyourtrack.example/pages/reset.html?token=a%20b%26c', 'the token is encoded');

    process.env.PUBLIC_ORIGIN = 'javascript:alert(1)';
    assert.equal(reset.configuredOrigin(), '', 'only http and https are origins a link can live on');

    process.env.PUBLIC_ORIGIN = 'not a url';
    assert.equal(reset.configuredOrigin(), '', 'and a value that is not a URL is refused, not repaired');
});

test('a request with a forged Host cannot move the link', async (t) => {
    process.env.PUBLIC_ORIGIN = 'https://huntyourtrack.example';
    t.after(() => { delete process.env.PUBLIC_ORIGIN; });

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = `reset${Date.now()}@hyt.test`;
    const registered = await fetch(`${origin}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Reset Probe', email, password: 'ProbePass123!', role: 'student' }),
    });
    assert.equal(registered.status, 201, 'the fixture account registers');

    const before = mail.recent().length;
    const asked = await fetch(`${origin}/api/v1/auth/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Host: 'attacker.example' },
        body: JSON.stringify({ email }),
    });
    assert.equal(asked.status, 200);
    assert.deepEqual(await asked.json(), { success: true, sent: true }, 'the answer says nothing about the address');

    const messages = mail.recent();
    assert.equal(messages.length, before + 1, 'one message was handed to the transport');
    const text = String(messages[0].text || '');
    assert.match(text, /https:\/\/huntyourtrack\.example\/pages\/reset\.html\?token=[a-f0-9]{64}/,
        'the link points at the configured origin with a real token');
    assert.ok(!text.includes('attacker.example'), 'and the forged Host appears nowhere in it');
});

test('with no configured origin no reset mail is sent', async (t) => {
    delete process.env.PUBLIC_ORIGIN;

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = `reset2${Date.now()}@hyt.test`;
    await fetch(`${origin}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Reset Probe Two', email, password: 'ProbePass123!', role: 'student' }),
    });

    const before = mail.recent().length;
    const asked = await fetch(`${origin}/api/v1/auth/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Host: 'attacker.example' },
        body: JSON.stringify({ email }),
    });
    assert.equal(asked.status, 200);
    assert.deepEqual(await asked.json(), { success: true, sent: true },
        'the caller learns nothing from a misconfigured deployment either');
    assert.equal(mail.recent().length, before, 'and nothing was sent, because there was no origin to build a link from');
});
