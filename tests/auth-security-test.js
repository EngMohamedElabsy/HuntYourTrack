const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

// Set required environment variables before requiring server
process.env.TOKEN_SECRET = 'test-token-secret-for-security-audit-suite-only-32bytes!';
process.env.ADMIN_EMAIL = 'admin@damanhour.edu.eg';
process.env.ADMIN_PASSWORD = 'AdminSecurePassword2026!';
// The list the server actually reads is ALLOWED_ORIGINS (backend/config/env.js:33). This suite
// used to set CORS_ORIGIN, which nothing reads, so it ran against the '*' default and would have
// passed with the whitelist removed entirely.
process.env.ALLOWED_ORIGINS = 'http://localhost:8080,http://127.0.0.1:8080';
// A state file of its own. The lite store is one JSON file that survives a run, so a second run
// against the shared one finds every address below already registered and answers 409 where this
// suite expects 201. It is deleted at the end.
process.env.LITE_STATE_FILE = path.join(os.tmpdir(), `hyt-auth-security-${process.pid}.json`);
// The suite drives a real server over HTTP and asserts a registration answers 201, so it needs a
// store, not a database server. Without this it ran in full mode wherever DATABASE_MODE was unset,
// answered 503 from a database that was not there, and failed - which is why nothing ran it. Lite
// mode is the store this file already points at, and it needs no service.
process.env.DATABASE_MODE = 'lite';

const server = require('../backend/server');

function makeRequest(serverInstance, { method = 'GET', path: reqPath = '/', headers = {}, body = null }) {
    return new Promise((resolve, reject) => {
        const address = serverInstance.address();
        const payload = body ? (typeof body === 'string' ? body : JSON.stringify(body)) : null;

        const reqHeaders = { ...headers };
        if (payload && !reqHeaders['Content-Type']) {
            reqHeaders['Content-Type'] = 'application/json';
        }
        if (payload && !reqHeaders['Content-Length']) {
            reqHeaders['Content-Length'] = Buffer.byteLength(payload);
        }

        const req = http.request(
            {
                hostname: '127.0.0.1',
                port: address.port,
                path: reqPath,
                method,
                headers: reqHeaders
            },
            (res) => {
                const chunks = [];
                res.on('data', (c) => chunks.push(c));
                res.on('end', () => {
                    const raw = Buffer.concat(chunks).toString('utf8');
                    let json = null;
                    try {
                        json = JSON.parse(raw);
                    } catch {}
                    resolve({ status: res.statusCode, headers: res.headers, body: raw, json });
                });
            }
        );

        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function runSecurityTests() {
    console.log('🔒 Starting HuntYourTrack Auth & Security Test Suite...');
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

    try {
        // -------------------------------------------------------------
        // 1. REJECT REGISTRATION WITH ROLE 'admin' (HTTP 403)
        //
        // 403, not 400, and the same 403 the API router answers
        // (backend/routes/auth.api.routes.js:82). The request is well formed and fully understood:
        // it asks for a privilege the caller does not have, which is an authorization refusal. 400
        // would say the body was wrong and send a client looking for a syntax problem that is not
        // there. The two modes also have to agree - lite used to answer 400 here and the API 403,
        // which let a caller tell which layer it had reached from the status alone.
        // -------------------------------------------------------------
        console.log('--- [1/8] Testing Registration Role Rejection ---');
        const adminRegRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/register',
            body: {
                name: 'Attacker Admin',
                email: 'attacker@test.com',
                password: 'password123',
                role: 'admin'
            }
        });
        assert.equal(adminRegRes.status, 403, 'Registration with role: admin must be rejected with HTTP 403');
        assert.equal(
            adminRegRes.json && adminRegRes.json.error,
            'Admin accounts can only be provisioned by an existing admin.',
            "The refusal must be the API router's sentence, word for word, so the two modes cannot be told apart"
        );
        console.log('  ✓ Registration specifying role: "admin" is rejected with HTTP 403.');

        const invalidRoleRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/register',
            body: {
                name: 'Invalid Role',
                email: 'invalid@test.com',
                password: 'password123',
                role: 'superadmin'
            }
        });
        assert.equal(invalidRoleRes.status, 400, 'Registration with invalid role must be rejected with HTTP 400');
        console.log('  ✓ Registration specifying unknown role is rejected with HTTP 400.');

        // -------------------------------------------------------------
        // 2. VALID REGISTRATION & LOGIN
        // -------------------------------------------------------------
        console.log('\n--- [2/8] Testing Valid Student & Employer Registration ---');
        const studentRegRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/register',
            body: {
                name: 'Valid Student',
                email: 'validstudent@test.com',
                password: 'Password123!',
                role: 'student',
                faculty: 'computers-ai'
            }
        });
        assert.equal(studentRegRes.status, 201, 'Valid student registration must return HTTP 201');
        assert.ok(studentRegRes.json.token, 'Registration must return a session token');

        /* The address is taken. 409 rather than 400 or 500: the request was valid, the state it
           ran into was not, and the sentence has to be the one the API router gives for the same
           request (backend/routes/auth.api.routes.js:84) so a client cannot tell the modes apart. */
        const duplicateRegRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/register',
            body: {
                name: 'Second Student',
                email: 'validstudent@test.com',
                password: 'Password123!',
                role: 'student'
            }
        });
        assert.equal(duplicateRegRes.status, 409, 'Registering a taken address must return HTTP 409');
        assert.equal(
            duplicateRegRes.json && duplicateRegRes.json.error,
            'An account with this email already exists.',
            "The duplicate refusal must be the API router's sentence"
        );
        console.log('  ✓ Registering an address that is already taken is refused with HTTP 409.');
        assert.equal(studentRegRes.json.user.role, 'student', 'User role must be student');
        const studentToken = studentRegRes.json.token;
        console.log('  ✓ Valid student registration creates student account with token.');

        // -------------------------------------------------------------
        // 3. USER ENUMERATION & CONSTANT-TIME LOGIN
        // -------------------------------------------------------------
        console.log('\n--- [3/8] Testing Zero User Enumeration on Login ---');
        const wrongPassRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/login',
            body: { email: 'validstudent@test.com', password: 'WrongPassword123!' }
        });
        assert.equal(wrongPassRes.status, 401, 'Wrong password must return 401');
        assert.equal(wrongPassRes.json.error, 'Invalid email or password.');

        const nonExistentRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/auth/login',
            body: { email: 'nobody_here@test.com', password: 'WrongPassword123!' }
        });
        assert.equal(nonExistentRes.status, 401, 'Unknown email must return 401');
        assert.equal(nonExistentRes.json.error, 'Invalid email or password.');
        console.log('  ✓ Login responses are unified against user enumeration.');

        // -------------------------------------------------------------
        // 4. AUTH / ME ENDPOINT & TOKEN EXPIRY
        // -------------------------------------------------------------
        console.log('\n--- [4/8] Testing /auth/me Identity & Expiry Enforcement ---');
        const meRes = await makeRequest(server, {
            method: 'GET',
            path: '/api/v1/auth/me',
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(meRes.status, 200, '/auth/me with valid token must return 200');
        assert.equal(meRes.json.user.email, 'validstudent@test.com');
        assert.equal(meRes.json.user.role, 'student');

        const noAuthMeRes = await makeRequest(server, {
            method: 'GET',
            path: '/api/v1/auth/me'
        });
        assert.equal(noAuthMeRes.status, 401, '/auth/me without token must return 401');

        const forgedTokenMeRes = await makeRequest(server, {
            method: 'GET',
            path: '/api/v1/auth/me',
            headers: { Authorization: 'Bearer forged.token.signature' }
        });
        assert.equal(forgedTokenMeRes.status, 401, '/auth/me with forged token must return 401');
        console.log('  ✓ /auth/me verifies token integrity and identity correctly.');

        // -------------------------------------------------------------
        // 5. BODY SIZE LIMIT (HTTP 413)
        //
        // The cap is 1 MB (backend/app.js:62), not the 16 KB this section used to assert. A CV
        // paste is the reason: real resumes arrive well over 16 KB, and refusing them was the
        // bug. So the boundary is tested where it actually is - a payload inside the cap is
        // served, and one over it is refused.
        // -------------------------------------------------------------
        console.log('\n--- [5/8] Testing Body Size Limit & Resource Consumption ---');
        const insidePayload = JSON.stringify({ text: 'a'.repeat(25 * 1024) });
        const insideRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/cv/parse-keywords',
            body: insidePayload
        });
        assert.equal(insideRes.status, 200, 'A 25 KB body is inside the 1 MB cap and must be served');
        console.log('  ✓ A 25 KB body is served: the cap is 1 MB, not 16 KB.');

        const hugePayload = JSON.stringify({ text: 'a'.repeat(1200 * 1024) });
        const oversizeRes = await makeRequest(server, {
            method: 'POST',
            path: '/api/v1/cv/parse-keywords',
            body: hugePayload
        });
        assert.equal(oversizeRes.status, 413, 'A payload over the 1 MB cap must return HTTP 413');
        assert.equal(
            oversizeRes.json && oversizeRes.json.error,
            'That request body is larger than the 1 MB this API accepts.',
            "The refusal must be the sentence backend/app.js:132 gives, not the parser's own message"
        );
        console.log('  ✓ A body over 1 MB is intercepted with HTTP 413.');

        // -------------------------------------------------------------
        // 6. CORS ORIGIN RESTRICTION
        // -------------------------------------------------------------
        console.log('\n--- [6/8] Testing CORS Origin Whitelist ---');
        /* What actually protects the API is the header, not the status: an origin that is not on
           the list gets a preflight with no access-control-allow-origin, and the browser then
           refuses to send the real request. Asserting the header is asserting the rule. */
        const corsOptionsForbidden = await makeRequest(server, {
            method: 'OPTIONS',
            path: '/api/v1/courses',
            headers: { Origin: 'http://evil-attacker-site.com' }
        });
        assert.equal(
            corsOptionsForbidden.headers['access-control-allow-origin'],
            undefined,
            'An unlisted origin must get no access-control-allow-origin header'
        );

        const corsOptionsAllowed = await makeRequest(server, {
            method: 'OPTIONS',
            path: '/api/v1/courses',
            headers: { Origin: 'http://localhost:8080' }
        });
        assert.equal(corsOptionsAllowed.status, 204, 'Allowed origin preflight must return 204');
        assert.equal(corsOptionsAllowed.headers['access-control-allow-origin'], 'http://localhost:8080');
        console.log('  ✓ CORS answers only the listed origins with access-control-allow-origin.');

        // -------------------------------------------------------------
        // 7. FRONTEND REDIRECT WHITELIST & CROSS-ROLE ISOLATION
        // -------------------------------------------------------------
        console.log('\n--- [7/8] Testing Frontend Redirect Whitelist & Role Isolation ---');
        const authJsContent = fs.readFileSync(path.resolve(__dirname, '../frontend/js/auth.js'), 'utf8');
        assert.ok(authJsContent.includes('const ROLE_ALLOWED_PAGES'), 'ROLE_ALLOWED_PAGES must be defined');
        assert.ok(authJsContent.includes('KNOWN_REDIRECT_PAGES.has(normalizedName)'), 'Strict destination whitelist must be enforced');

        // Test in simulated context:
        const vm = require('node:vm');
        const sandbox = {
            window: {
                location: {
                    href: 'http://localhost:8080/pages/auth.html',
                    origin: 'http://localhost:8080',
                    search: ''
                }
            },
            URL,
            URLSearchParams,
            Set,
            document: { getElementById: () => null }
        };
        vm.createContext(sandbox);
        vm.runInContext(
            `
            const AUTH_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            const ROLE_REDIRECTS = { student: 'student.html', employer: 'employer.html', admin: 'admin.html' };
            const KNOWN_REDIRECT_PAGES = new Set(['student.html', 'employer.html', 'admin.html', 'index.html']);
            const ROLE_ALLOWED_PAGES = {
                student: new Set(['student.html', 'index.html']),
                employer: new Set(['employer.html', 'index.html']),
                admin: new Set(['admin.html', 'student.html', 'employer.html', 'index.html'])
            };
            function getSafeRedirectTarget(fallback, role) {
                const defaultTarget = fallback || (role && ROLE_REDIRECTS[role]) || ROLE_REDIRECTS.student;
                const target = new URLSearchParams(window.location.search).get('redirect');
                if (!target) return defaultTarget;
                const trimmed = target.trim();
                if (!trimmed) return defaultTarget;
                if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return defaultTarget;
                if (trimmed.startsWith('//') || trimmed.startsWith('\\\\\\\\')) return defaultTarget;
                if (/[\\u0000-\\u001f\\u007f]/.test(trimmed)) return defaultTarget;
                try {
                    const resolved = new URL(trimmed, window.location.href);
                    if (resolved.origin !== window.location.origin) return defaultTarget;
                    const pathname = resolved.pathname;
                    const fileName = pathname.split('/').pop().toLowerCase();
                    if (!fileName || fileName === 'auth' || fileName === 'auth.html') return defaultTarget;
                    const normalizedName = fileName.endsWith('.html') ? fileName : \`\${fileName}.html\`;
                    if (!KNOWN_REDIRECT_PAGES.has(normalizedName)) return defaultTarget;
                    const userRole = role && ROLE_ALLOWED_PAGES[role] ? role : 'student';
                    const allowedPages = ROLE_ALLOWED_PAGES[userRole];
                    if (!allowedPages.has(normalizedName)) return defaultTarget;
                    if (normalizedName === 'index.html') return \`../index.html\${resolved.search}\${resolved.hash}\`;
                    return \`\${normalizedName}\${resolved.search}\${resolved.hash}\`;
                } catch (err) {
                    return defaultTarget;
                }
            }
            `,
            sandbox
        );

        // 7a. Open redirect attempt with arbitrary page
        sandbox.window.location.search = '?redirect=malicious.html';
        assert.equal(
            vm.runInContext("getSafeRedirectTarget('student.html', 'student')", sandbox),
            'student.html',
            'Unwhitelisted html file must fallback to student.html'
        );

        // 7b. Open redirect attempt with external protocol
        sandbox.window.location.search = '?redirect=//evil.com';
        assert.equal(
            vm.runInContext("getSafeRedirectTarget('student.html', 'student')", sandbox),
            'student.html',
            'Protocol-relative URL must fallback'
        );

        // 7c. Cross-role redirect loop prevention (student attempting to redirect to admin.html)
        sandbox.window.location.search = '?redirect=admin.html';
        assert.equal(
            vm.runInContext("getSafeRedirectTarget('student.html', 'student')", sandbox),
            'student.html',
            'Student role must not be redirected to admin.html'
        );

        // 7d. Admin legitimately redirecting to admin.html
        sandbox.window.location.search = '?redirect=admin.html';
        assert.equal(
            vm.runInContext("getSafeRedirectTarget('admin.html', 'admin')", sandbox),
            'admin.html',
            'Admin role allowed to redirect to admin.html'
        );

        // 7e. Landing page path resolution from pages/
        sandbox.window.location.search = '?redirect=index';
        assert.equal(
            vm.runInContext("getSafeRedirectTarget('student.html', 'student')", sandbox),
            '../index.html',
            'Landing page redirect from pages/ subfolder must point to ../index.html'
        );
        console.log('  ✓ Redirect whitelist, role protection, and path resolution verified.');

        // -------------------------------------------------------------
        // 8. ROUTE GUARDS ON PROTECTED PAGES & ADMIN.HTML
        // -------------------------------------------------------------
        console.log('\n--- [8/8] Testing Protected Page Route Guards ---');
        const adminHtml = fs.readFileSync(path.resolve(__dirname, '../frontend/pages/admin.html'), 'utf8');
        /* A tag with more attributes on it is still the same protection, so the check matches the
           guard script with the admin role on it rather than one exact string: the tag gained
           data-surface and data-static-render, and an exact match would call that unprotected. */
        assert.match(
            adminHtml,
            /<script\b[^>]*src="\.\.\/js\/guard\.js"[^>]*data-allowed-roles="admin"/,
            'admin.html must be protected by guard.js with admin role'
        );
        console.log('  ✓ admin.html is protected with data-allowed-roles="admin".');

        console.log('\n✅ ALL 8 AUTH & SECURITY TEST SUITES PASSED CLEANLY!\n');
    } finally {
        server.close();
        try { fs.unlinkSync(process.env.LITE_STATE_FILE); } catch (err) { /* nothing to clean */ }
    }
}

runSecurityTests().catch((err) => {
    console.error('❌ Security test failed:', err);
    process.exit(1);
});
