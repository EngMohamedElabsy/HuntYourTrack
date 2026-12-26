'use strict';
/**
 * The origin a password-reset link points at, and who is allowed to see it.
 *
 * The link used to be built from the request's Host header when PUBLIC_ORIGIN was unset, and
 * PUBLIC_ORIGIN was set nowhere. A request with `Host: attacker.example` therefore produced a real
 * reset mail whose link pointed at the attacker's domain with a live single-use token in it: the
 * account was theirs once the person clicked. Every case below is one of the ways that could come
 * back.
 *
 * The second half of the file is the other rule about that link: a build with a mail transport
 * never hands it to the caller, and a build with the development transport has to, because that
 * build writes the link to its own log and has no inbox anyone can open. Which of the two a
 * process is running is decided by the transport itself (lib/mail.js), not by an environment name.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'reset-link-test-secret-32bytes-min!!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-reset-link-${process.pid}.json`);
delete process.env.PUBLIC_ORIGIN;
delete process.env.MAIL_HTTP_URL;
delete process.env.MAIL_HTTP_TOKEN;

const { createApp } = require('../../backend/app');
const reset = require('../../backend/lib/reset');
const mail = require('../../backend/lib/mail');
const rateLimit = require('../../backend/lib/rate-limit');

async function registerAndAsk(origin, email) {
  const registered = await fetch(`${origin}/api/v1/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Reset Probe', email, password: 'ProbePass123!', role: 'student' }),
  });
  assert.equal(registered.status, 201, 'the fixture account registers');
  const asked = await fetch(`${origin}/api/v1/auth/forgot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Host: 'attacker.example' },
    body: JSON.stringify({ email }),
  });
  return { status: asked.status, body: await asked.json() };
}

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
    const before = mail.recent().length;
    const { status, body } = await registerAndAsk(origin, email);
    assert.equal(status, 200);

    /* The development transport cannot email anything, so the answer says so and carries the link
       itself. What it must never carry is the caller's Host. */
    assert.equal(body.success, true);
    assert.equal(body.sent, false, 'nothing was sent, and the answer does not pretend otherwise');
    assert.equal(body.emailConfigured, false);
    assert.match(String(body.devResetUrl || ''), /^https:\/\/huntyourtrack\.example\/pages\/reset\.html\?token=[a-f0-9]{64}$/,
        'the link points at the configured origin with a real token');
    assert.ok(!JSON.stringify(body).includes('attacker.example'), 'the forged Host appears nowhere in the answer');

    const messages = mail.recent();
    assert.equal(messages.length, before + 1, 'one message was handed to the transport');
    assert.ok(!String(messages[0].text || '').includes('attacker.example'), 'and the forged Host appears nowhere in it');
});

test('with no configured origin no reset mail is sent, and the build says it cannot build a link', async (t) => {
    delete process.env.PUBLIC_ORIGIN;

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = `reset2${Date.now()}@hyt.test`;
    const before = mail.recent().length;
    const { status, body } = await registerAndAsk(origin, email);
    assert.equal(status, 200);
    assert.equal(body.sent, false);
    assert.equal(body.emailConfigured, false);
    assert.strictEqual(body.devResetUrl, undefined, 'no link was built, so none is handed back');
    assert.equal(body.linkUnavailable, true, 'and the answer says which build-level fact stopped it');
    assert.equal(mail.recent().length, before, 'nothing was sent, because there was no origin to build a link from');
});

test('the development transport hands back the link for an address it has an account for', async (t) => {
    process.env.PUBLIC_ORIGIN = 'https://huntyourtrack.example';
    t.after(() => { delete process.env.PUBLIC_ORIGIN; });

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = `devlink${Date.now()}@hyt.test`;
    const { body } = await registerAndAsk(origin, email);
    assert.match(String(body.devResetUrl || ''), /^https:\/\/huntyourtrack\.example\/pages\/reset\.html\?token=[a-f0-9]{64}$/);

    /* The link is a real single-use token: spending it sets the password, and spending it twice
       is refused. This is what makes the flow completable on a build with no inbox. */
    const token = new URL(body.devResetUrl).searchParams.get('token');
    const spent = await fetch(`${origin}/api/v1/auth/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: 'A-New-Password-2026!' }),
    });
    assert.equal(spent.status, 200);
    const again = await fetch(`${origin}/api/v1/auth/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: 'Another-Password-2026!' }),
    });
    assert.equal(again.status, 400, 'the link works once');

    const signedIn = await fetch(`${origin}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'A-New-Password-2026!' }),
    });
    assert.equal(signedIn.status, 200, 'and the password it set is the one that signs in');
});

test('an address with no account gets no link, so a demo build does not hand one out for nothing', async (t) => {
    process.env.PUBLIC_ORIGIN = 'https://huntyourtrack.example';
    t.after(() => { delete process.env.PUBLIC_ORIGIN; });

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const asked = await fetch(`${origin}/api/v1/auth/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `nobody-${Date.now()}@hyt.test` }),
    });
    const body = await asked.json();
    assert.equal(body.success, true);
    assert.equal(body.sent, false);
    assert.equal(body.emailConfigured, false);
    assert.strictEqual(body.devResetUrl, undefined);
    assert.strictEqual(body.linkUnavailable, undefined, 'the server could build one; there is just no account to build it for');
});

test('a build with a real transport never hands the link to the caller', async (t) => {
    /* A stand-in for the provider: it is the transport, and it records what it was asked to send. */
    const delivered = [];
    const provider = http.createServer((req, res) => {
        let raw = '';
        req.on('data', (chunk) => { raw += chunk; });
        req.on('end', () => {
            delivered.push({ authorization: req.headers.authorization, body: JSON.parse(raw || '{}') });
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
        });
    });
    const providerPort = await new Promise((resolve) => { provider.listen(0, '127.0.0.1', () => resolve(provider.address().port)); });
    t.after(() => provider.close());
    process.env.PUBLIC_ORIGIN = 'https://huntyourtrack.example';
    process.env.MAIL_HTTP_URL = `http://127.0.0.1:${providerPort}/send`;
    process.env.MAIL_HTTP_TOKEN = 'provider-token';
    t.after(() => {
        delete process.env.PUBLIC_ORIGIN;
        delete process.env.MAIL_HTTP_URL;
        delete process.env.MAIL_HTTP_TOKEN;
    });
    assert.equal(mail.mode(), 'http', 'the transport this process runs is the real one');

    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);

    const email = `realmail${Date.now()}@hyt.test`;
    const known = await registerAndAsk(origin, email);
    assert.equal(known.body.sent, true, 'the message was handed to the transport');
    assert.equal(known.body.emailConfigured, true);
    assert.strictEqual(known.body.devResetUrl, undefined, 'and the link stays in the mail, never in the answer');

    const unknown = await fetch(`${origin}/api/v1/auth/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `unknown-${Date.now()}@hyt.test` }),
    });
    const unknownBody = await unknown.json();
    assert.deepEqual(unknownBody, known.body,
        'with a real transport the answer is the same whether or not the address has an account');

    assert.equal(delivered.length, 1, 'exactly one message reached the provider');
    assert.equal(delivered[0].authorization, 'Bearer provider-token');
    assert.equal(delivered[0].body.to, email);
    assert.match(String(delivered[0].body.text), /https:\/\/huntyourtrack\.example\/pages\/reset\.html\?token=[a-f0-9]{64}/);
    assert.ok(!String(delivered[0].body.text).includes('attacker.example'), 'the forged Host never reaches the message either');
});
