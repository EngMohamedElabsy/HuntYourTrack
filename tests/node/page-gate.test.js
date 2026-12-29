'use strict';
/**
 * The page gate: four documents that belong to one account type each, served only to that type.
 *
 * What this holds, and why each line is here:
 *
 *  - the four paths answer 200 to the role they belong to, 403 to a signed-in account of another
 *    type, and a 302 to sign-in with a `redirect` when there is no session at all;
 *  - the extension-less form answers the same as the file. express.static is mounted with
 *    `extensions: ['html']`, so /pages/admin and /pages/admin.html are the same file; a gate keyed
 *    on the URL string alone leaves the second one downloadable and looks fixed in every test that
 *    asked for the obvious URL;
 *  - HEAD is gated like GET, because a HEAD answer says whether the document is there;
 *  - the served document is marked private and varies on the cookie, so a shared cache cannot hand
 *    one reader's page to another;
 *  - the API still refuses a request that carries only the cookie. This is the test that stops
 *    someone "simplifying" the gate by letting the API accept the cookie too;
 *  - the server's role table matches what each page states in its own data-allowed-roles
 *    attribute, so a role change cannot land in one place only.
 *
 * Lite mode is used because it needs no database, and it is a real path: `npm start` with no MySQL
 * runs it, and the gate answers from the lite session store there.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATABASE_MODE = 'lite';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'page-gate-test-secret-32bytes-minimum!';
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-page-gate-${process.pid}.json`);

const { createApp } = require('../../backend/app');
const { gatedPathFor, GATED } = require('../../backend/middleware/page-gate');
const { COOKIE_NAME } = require('../../backend/lib/session-cookie');
const rateLimit = require('../../backend/lib/rate-limit');

const ROOT = require('../paths').ROOT;

function cookieValue(setCookies, name) {
    for (const line of setCookies) {
        const first = String(line).split(';')[0];
        const eq = first.indexOf('=');
        if (eq > 0 && first.slice(0, eq) === name) return decodeURIComponent(first.slice(eq + 1));
    }
    return '';
}

test('the page gate serves each role document to its own account type', async (t) => {
    const app = createApp({ mode: 'lite' });
    const server = app.listen(0);
    const origin = `http://127.0.0.1:${server.address().port}`;
    t.after(() => server.close());

    /* One account, one sign-in: the sign-in rate limiter is a real bucket and this test does not
       need to prove anything about it. */
    rateLimit.sweep(Date.now() + 60 * 60 * 1000);
    const email = `gate${Date.now()}@hyt.test`;
    const password = 'GatePass123!';
    const registered = await fetch(`${origin}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Sara Adel', email, password, role: 'student' }),
    });
    assert.equal(registered.status, 201, 'the fixture account registers');
    const setCookies = registered.headers.getSetCookie();
    const sessionCookie = cookieValue(setCookies, COOKIE_NAME);
    assert.ok(sessionCookie, 'sign-in sets the session cookie');

    const cookieHeader = `${COOKIE_NAME}=${encodeURIComponent(sessionCookie)}`;
    const get = (p, headers = {}) => fetch(origin + p, { headers, redirect: 'manual' });

    await t.test('the cookie is HttpOnly, SameSite=Lax and scoped to the site', () => {
        const line = setCookies.find((c) => c.startsWith(`${COOKIE_NAME}=`)) || '';
        assert.match(line, /HttpOnly/i);
        assert.match(line, /SameSite=Lax/i);
        assert.match(line, /Path=\//);
    });

    await t.test('the right role is served the document, privately', async () => {
        const res = await get('/pages/student.html', { Cookie: cookieHeader });
        assert.equal(res.status, 200);
        const body = await res.text();
        assert.match(body, /Student Workspace/i, 'it is the student document');
        assert.match(String(res.headers.get('cache-control')), /private/, 'not a public cache entry');
        assert.match(String(res.headers.get('cache-control')), /no-store/);
        assert.match(String(res.headers.get('vary')).toLowerCase(), /cookie/);
    });

    await t.test('a signed-in account of another type gets 403 and no console markup', async () => {
        const res = await get('/pages/admin.html', { Cookie: cookieHeader });
        assert.equal(res.status, 403);
        const body = await res.text();
        assert.match(body, /signed in as a student/i, 'it names the account the reader holds');
        assert.match(body, /administrator/i, 'it names the type the page is for');
        assert.ok(!body.includes('admin-users-tbody'), 'none of the console document is in the answer');
    });

    await t.test('no session is sent to sign-in with the page to come back to', async () => {
        const res = await get('/pages/admin.html');
        assert.equal(res.status, 302);
        const location = String(res.headers.get('location'));
        assert.match(location, /\/pages\/auth\.html\?/);
        assert.match(location, /redirect=admin/);
        assert.match(location, /error=login_required/);
    });

    await t.test("the provider seat's settings page is gated like the other role documents", async () => {
        /* Added with the gate entry itself. The subtests above name admin and student by hand, so
           the fourth document would have been covered only by the table check; this asks the server
           for it, which is the only proof that the entry is wired. */
        const anon = await get('/pages/provider-settings.html');
        assert.equal(anon.status, 302, 'no session is sent to sign in');
        assert.match(String(anon.headers.get('location')), /redirect=provider/, 'and comes back to this page');
        const asStudent = await get('/pages/provider-settings.html', { Cookie: cookieHeader });
        assert.equal(asStudent.status, 403, "a student is refused the provider seat's settings");
        const body = await asStudent.text();
        assert.match(body, /provider/i, 'the refusal names the account type the page is for');
    });

    await t.test('the extension-less form is the same document and the same gate', async () => {
        assert.equal(gatedPathFor('/pages/admin'), '/pages/admin.html');
        assert.equal(gatedPathFor('/pages/admin.html'), '/pages/admin.html');
        assert.equal(gatedPathFor('/pages/courses.html'), '', 'a public page is not gated');
        assert.equal(gatedPathFor('/pages/admin.html/'), '', 'a trailing slash is not the file');

        const anon = await get('/pages/admin');
        assert.equal(anon.status, 302, 'the form without .html is gated too');
        const owner = await get('/pages/student', { Cookie: cookieHeader });
        assert.equal(owner.status, 200, 'and it serves the document to the right role');
    });

    await t.test('every spelling the static handler serves is gated, and every spelling it refuses is left alone', async () => {
        /* Measured against express.static mounted the way backend/app.js mounts it - extensions
           ['html'], case-sensitive, decoding once - rather than reasoned about. Two spellings that
           returned the console anonymously are the reason this test exists: /pages/%61dmin.html and
           /pages/./admin.html, 363,409 bytes each, to a request carrying no session at all.

           The second list matters as much as the first. A gate that also catches what the static
           handler 404s turns a missing file into a sign-in redirect, which is a behaviour change
           nobody asked for; each of those is asserted to stay a 404. */
        const SERVED = ['/pages/%61dmin.html', '/pages/%61dmin', '/pages/./admin.html', '/pages/%2e/admin.html', '//pages/admin.html'];
        const REFUSED = ['/pages/admin.html/', '/pages/%2561dmin.html', '/pages/admin.html.', '/pages/admin.html%20', '/pages/admin.html;x', '/pages/ADMIN.HTML', '/pages/admin.htm'];

        for (const path of SERVED) {
            assert.equal(gatedPathFor(path), '/pages/admin.html', `${path} resolves to the console`);
            const res = await fetch(origin + path, { redirect: 'manual' });
            assert.equal(res.status, 302, `${path} is answered with sign-in, not the file`);
            assert.match(String(res.headers.get('location')), /\/pages\/auth\.html\?redirect=/, `${path} names the page to come back to`);
        }
        for (const path of REFUSED) {
            assert.equal(gatedPathFor(path), '', `${path} is not one of the four`);
            const res = await fetch(origin + path, { redirect: 'manual' });
            assert.equal(res.status, 404, `${path} still answers 404`);
        }
    });

    await t.test('HEAD is gated like GET', async () => {
        const res = await fetch(origin + '/pages/admin.html', { method: 'HEAD', redirect: 'manual' });
        assert.equal(res.status, 302);
        assert.ok(!String(res.headers.get('content-type') || '').includes('text/html') || res.headers.get('location'));
    });

    await t.test('a provider detail page is public, and the private provider surface is not', async () => {
        /* pages/provider.html is the catalogue's provider page: the top bar's results and
           providers.html link to it with ?id=<slug>, and provider-account.js hides the account band
           for visitors and for every other role. Gating it took provider discovery away from
           everyone except the provider, so this holds both directions: the document is public, and
           the account surface behind it is not. */
        const visitor = await fetch(`${origin}/pages/provider.html?id=some-slug`);
        assert.equal(visitor.status, 200, 'a visitor reads a provider page');
        assert.ok((await visitor.text()).length > 1000, 'and gets the page, not a stub');

        const student = await get('/pages/provider.html?id=some-slug', { Cookie: cookieHeader });
        assert.equal(student.status, 200, 'so does a signed-in student');

        const anonMe = await fetch(`${origin}/api/v1/provider/me`);
        assert.equal(anonMe.status, 401, 'the provider account surface still refuses a visitor');
        const studentMe = await get('/api/v1/provider/me', { Cookie: cookieHeader });
        assert.notEqual(studentMe.status, 200, 'and refuses a student, who is not a provider');

        const write = await fetch(`${origin}/api/v1/providers/any-id/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
            body: JSON.stringify({ status: 'approved' }),
        });
        assert.ok([401, 403].includes(write.status), 'and a provider write is still refused');
    });

    await t.test('the public destinations the top bar offers all open for a student', async () => {
        /* The class of defect that put a public page behind a role: walk what the dock links to and
           require each one to open. A page added to the gate table by name alone fails here. */
        for (const path of ['/', '/pages/courses.html', '/pages/internships.html', '/pages/jobs.html', '/pages/roadmap.html', '/pages/explore.html', '/pages/providers.html']) {
            const res = await get(path, { Cookie: cookieHeader });
            assert.equal(res.status, 200, `${path} opens for a signed-in student`);
        }
    });

    await t.test('the API still refuses a request that carries only the cookie', async () => {
        const res = await fetch(`${origin}/api/v1/auth/me`, { headers: { Cookie: cookieHeader } });
        assert.equal(res.status, 401, 'the cookie opens documents and no endpoint');
        const admin = await fetch(`${origin}/api/v1/admin/stats`, { headers: { Cookie: cookieHeader } });
        assert.equal(admin.status, 401);
    });

    await t.test('sign-out clears the cookie and the session behind it', async () => {
        const out = await fetch(`${origin}/api/v1/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${sessionCookie}` },
        });
        assert.equal(out.status, 200);
        const cleared = out.headers.getSetCookie().find((c) => c.startsWith(`${COOKIE_NAME}=`)) || '';
        assert.match(cleared, /Max-Age=0/, 'the browser is told to drop it');
        const after = await get('/pages/student.html', { Cookie: cookieHeader });
        assert.equal(after.status, 302, 'and the token it held no longer opens the page');
    });
});

test('the gate table matches what each page says about itself', () => {
    /* The server cannot read an HTML attribute per request, so it keeps its own copy of the rule.
       This is the test that keeps the copy honest: the page's data-allowed-roles is the source of
       truth, and a role added to a page without the gate (or the reverse) fails here.

       A page that states data-allowed-roles is a role document and belongs in the table; a page
       that does not is not one, whatever its name suggests. pages/provider.html is the case that
       proved it: it was gated on its name, and it is a public catalogue page. So the rule is
       asserted in both directions - every gated page states the roles it is gated for, and every
       role-looking page that states none is left out. */
    for (const [file, roles] of Object.entries(GATED)) {
        const html = fs.readFileSync(path.join(ROOT, 'frontend', file.replace(/^\//, '')), 'utf8');
        const match = /data-allowed-roles="([^"]*)"/.exec(html);
        assert.ok(match, `${file} states its allowed roles, which is what makes it a role document`);
        const declared = match[1].split(',').map((r) => r.trim().toLowerCase()).filter(Boolean).sort();
        assert.deepEqual(declared, roles.slice().sort(), `${file} agrees with the gate`);
    }
    const providerPage = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'provider.html'), 'utf8');
    assert.ok(!/data-allowed-roles=/.test(providerPage), 'the provider detail page states no allowed roles');
    assert.equal(gatedPathFor('/pages/provider.html'), '', 'so it is not gated');
    assert.equal(gatedPathFor('/pages/provider'), '', 'in either spelling');

    /* And the direction that was missing. A page that states a role is a role document, so it has
       to be in the table; the loop above only proved the table's own entries agree with their
       pages, which is why pages/provider-settings.html could declare "provider" and be served to
       anyone while this test stayed green. A page whose role is added without the gate now fails
       here, and so does a gate entry deleted while its page still states the role. */
    const stated = [];
    const scan = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) scan(full);
            else if (entry.name.endsWith('.html')) {
                const html = fs.readFileSync(full, 'utf8');
                const declared = /data-allowed-roles="([^"]*)"/.exec(html);
                if (!declared) continue;
                const key = '/' + path.relative(path.join(ROOT, 'frontend'), full).split(path.sep).join('/');
                stated.push([key, declared[1]]);
            }
        }
    };
    scan(path.join(ROOT, 'frontend'));
    assert.ok(stated.length >= 4, `the scan found the role documents (${stated.length})`);
    for (const [key, roles] of stated) {
        assert.ok(GATED[key], `${key} states data-allowed-roles="${roles}" and is not in the page gate`);
    }
});

test('every file that sets or clears the cookie imports it', () => {
    /* A helper that is called but never required is a ReferenceError at sign-in time and nowhere
       else, so it passes every test that does not sign in. The SQL router and the lite router are
       separate files with separate imports, and CI signs in through the SQL one while these tests
       sign in through the lite one - which is exactly how a missing import in one of them reached
       this branch. This reads the callers instead of trusting the two files to stay in step. */
    const HELPERS = ['setSessionCookie', 'clearSessionCookie', 'readCookie'];
    const backend = path.join(ROOT, 'backend');
    const lib = path.join(backend, 'lib', 'session-cookie.js');
    const offenders = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) { walk(full); continue; }
            if (!entry.name.endsWith('.js') || full === lib) continue;
            const source = fs.readFileSync(full, 'utf8');
            const calls = HELPERS.filter((h) => new RegExp(`(^|[^.\\w])${h}\\(`, 'm').test(source));
            if (!calls.length) continue;
            const imports = /require\((['"])(\.\.?\/)+(?:.*\/)?session-cookie\1\)/.test(source);
            if (!imports) offenders.push(`${path.relative(ROOT, full)} calls ${calls.join(', ')} without importing session-cookie`);
        }
    };
    walk(backend);
    assert.deepEqual(offenders, [], 'every caller imports the cookie helpers it uses');
});
