/**
 * HuntYourTrack - Modular Backend Architecture & Hybrid Database Integration Test Suite (US38)
 * Pure Node.js test runner (zero external dependencies)
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const { createServer } = require('../../backend/server');

const TEST_PORT = 3999;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

function makeRequest(method, endpoint, headers = {}, body = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(endpoint, BASE_URL);
        const options = {
            hostname: url.hostname,
            port: url.port,
            path: url.pathname + url.search,
            method,
            headers: {
                ...headers,
                'Content-Type': 'application/json'
            }
        };

        const req = http.request(options, res => {
            let resBody = '';
            res.on('data', chunk => { resBody += chunk; });
            res.on('end', () => {
                let json = null;
                try {
                    json = JSON.parse(resBody);
                } catch {
                    json = resBody;
                }
                resolve({
                    status: res.statusCode,
                    headers: res.headers,
                    data: json
                });
            });
        });

        req.on('error', reject);

        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

async function runTestSuite() {
    console.log('🧪 Starting US38 Modular Backend & Hybrid Database Verification Audit...');

    const server = createServer();
    await new Promise(resolve => server.listen(TEST_PORT, resolve));

    try {
        // [1/8] Health Check Endpoint
        console.log('--- [1/8] Testing /api/v1/health ---');
        const healthRes = await makeRequest('GET', '/api/v1/health');
        assert.strictEqual(healthRes.status, 200, 'Health check must return 200');
        assert.strictEqual(healthRes.data.status, 'ok', 'Status must be ok');
        assert.strictEqual(healthRes.data.architecture, 'modular (routes/controllers/middleware)');
        console.log('  ✓ Modular server health check verified.');

        // [2/8] CORS Middleware
        console.log('--- [2/8] Testing CORS & Preflight Middleware ---');
        const corsRes = await makeRequest('OPTIONS', '/api/v1/courses');
        assert.strictEqual(corsRes.status, 204, 'CORS preflight OPTIONS must return 204');
        assert.strictEqual(corsRes.headers['access-control-allow-origin'], '*');
        console.log('  ✓ CORS middleware headers verified.');

        // [3/8] Courses Modular Router & Catalog (Paginated)
        console.log('--- [3/8] Testing Courses Modular Router (/api/v1/courses) ---');
        const coursesRes = await makeRequest('GET', '/api/v1/courses?page=1&limit=20');
        assert.strictEqual(coursesRes.status, 200);
        assert.strictEqual(coursesRes.data.success, true);
        assert.strictEqual(coursesRes.data.page, 1);
        assert.strictEqual(coursesRes.data.limit, 20);
        assert(coursesRes.data.total >= coursesRes.data.count, 'Total courses must be >= page count');
        assert(coursesRes.data.count > 0 && coursesRes.data.count <= 20, 'Paginated courses count should be between 1 and 20');

        const trackFilterRes = await makeRequest('GET', '/api/v1/courses?track=ai-deeplearning');
        assert.strictEqual(trackFilterRes.status, 200);
        assert(trackFilterRes.data.courses.every(c => c.track === 'ai-deeplearning'));
        console.log('  ✓ Courses router, pagination, and filtering verified.');

        // [4/8] Opportunities Modular Router & Applications (Paginated)
        console.log('--- [4/8] Testing Opportunities Router (/api/v1/opportunities) ---');
        const oppsRes = await makeRequest('GET', '/api/v1/opportunities?page=1&limit=20');
        assert.strictEqual(oppsRes.status, 200);
        assert.strictEqual(oppsRes.data.success, true);
        assert.strictEqual(oppsRes.data.page, 1);
        assert.strictEqual(oppsRes.data.limit, 20);
        assert(oppsRes.data.count >= 5, 'Opportunities count should be >= 5 multi-faculty postings');

        // the id comes from the list just fetched: hard-coding one tied this test to
        // a single harvest, and a data refresh turned it into a 400
        const firstOpportunityId = oppsRes.data.opportunities[0].id;
        const applyRes = await makeRequest('POST', '/api/v1/opportunities/apply', {}, {
            opportunityId: firstOpportunityId,
            applicantEmail: 'student@fci.dmu.edu.eg',
            resumeText: 'Python, Docker, Kubernetes experience'
        });
        /* This endpoint used to file an application for whatever applicantEmail the body named,
           with no session at all. The applicant is the session now: lite mode has no application
           store and says so (501), full mode asks for the token (401). POST /applications is the
           write the pages use, and it has always taken the account from the token. */
        assert([401, 501].includes(applyRes.status), `an anonymous apply must be refused, got ${applyRes.status}`);
        assert.strictEqual(applyRes.data.success, false);
        console.log('  ✓ Opportunities router verified; an anonymous application is refused.');

        // [5/8] CV ATS Parser & Domain Keyword Matching
        console.log('--- [5/8] Testing CV ATS Keyword Matcher (/api/v1/cv/parse-keywords) ---');
        const cvRes = await makeRequest('POST', '/api/v1/cv/parse-keywords', {}, {
            text: 'I have strong skills in PyTorch, Python, Deep Learning, and Computer Vision with OpenCV and YOLO models.'
        });
        assert.strictEqual(cvRes.status, 200);
        assert.strictEqual(cvRes.data.success, true);
        assert.strictEqual(cvRes.data.recommendedTrack, 'ai-deeplearning');
        assert(cvRes.data.totalMatches >= 4, 'Should detect at least 4 keywords');
        assert(cvRes.data.atsMatchScore > 0, 'ATS match score should be > 0');
        console.log('  ✓ ATS domain matching and track recommendation verified.');

        // [6/8] Auth & RBAC Modular Controller
        console.log('--- [6/8] Testing Auth & Session Flow (/api/v1/auth) ---');
        const regRes = await makeRequest('POST', '/api/v1/auth/register', {}, {
            email: `newstudent.${Date.now()}@university.edu.eg`,
            password: 'StrongTestPassword2026!',
            name: 'Ali Ahmed',
            role: 'student'
        });
        assert.strictEqual(regRes.status, 201);
        assert.strictEqual(regRes.data.success, true);
        assert.strictEqual(regRes.data.token.split('.').length, 3);

        const meRes = await makeRequest('GET', '/api/v1/auth/me', {
            'Authorization': `Bearer ${regRes.data.token}`
        });
        assert.strictEqual(meRes.status, 200);
        assert.strictEqual(meRes.data.user.role, 'student');
        console.log('  ✓ Auth registration and Bearer session verification verified.');

        // [7/8] Hybrid Database SQL Schemas Integrity
        console.log('--- [7/8] Testing Modular SQL Schemas (database/sql/) ---');
        const sqlFiles = [
            '001_users_rbac.sql',
            '002_student_profiles.sql',
            '003_sessions.sql',
            '004_applications.sql',
            '005_courses_catalog.sql'
        ];
        // The files live in one folder per role now, so each one is found through
        // database/sql/manifest.json rather than by a path written here: the manifest is the list
        // of what runs, and a test that hard-codes the old flat path only proves the old layout.
        const sqlManifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'sql', 'manifest.json'), 'utf-8'));
        for (const file of sqlFiles) {
            const entry = sqlManifest.migrations.find((m) => m.file === file);
            assert(entry, `Missing SQL schema file in the manifest: ${file}`);
            const p = path.join(__dirname, '..', '..', 'database', 'sql', entry.folder, file);
            assert(fs.existsSync(p), `Missing SQL schema file: ${entry.folder}/${file}`);
            const content = fs.readFileSync(p, 'utf-8');
            assert(content.includes('CREATE TABLE'), `${file} must contain CREATE TABLE statement`);
        }
        console.log('  ✓ All 5 modular SQL DDL schemas validated.');

        // [8/8] Hybrid Database NoSQL Catalogs Integrity
        console.log('--- [8/8] Testing Modular NoSQL Catalogs (database/nosql/) ---');
        /* THE FOLDER IS THE LIST. The data reorganisation moved the catalogues: opportunities.json
           went when the two database trees stopped being a pair, and courses-catalog.json and the
           job skills moved too. Three files live here now, and a hardcoded list that names the old
           ones fails on files nobody removed - the list is what was stale, not the data. */
        const nosqlFiles = ['ats-jobs-skills.json', 'ats_keywords.json', 'courses-arabic.json'];
        for (const file of nosqlFiles) {
            const p = path.join(__dirname, '..', '..', 'database', 'nosql', file);
            assert(fs.existsSync(p), `Missing NoSQL file: ${file}`);
            const content = JSON.parse(fs.readFileSync(p, 'utf-8'));
            assert(content !== null && typeof content === 'object', `${file} must be valid JSON`);
        }
        console.log('  ✓ All 3 modular NoSQL JSON catalogs validated.');

        // [9/10] Course Completion Verification & Dynamic CV Builder
        console.log('--- [9/10] Testing Course Verification & Dynamic CV Generation ---');
        const authHeaders = { 'Authorization': `Bearer ${regRes.data.token}` };

        // A verification is recorded against the session that asks for it, so an
        // anonymous call is refused instead of graded.
        const anonRes = await makeRequest('POST', '/api/v1/courses/course-ai-02/verify', {}, {
            verificationType: 'certificate_url',
            evidenceUrl: 'https://www.coursera.org/verify/ABC123XYZ9'
        });
        assert.strictEqual(anonRes.status, 401);

        const certRes = await makeRequest('POST', '/api/v1/courses/course-ai-02/verify', authHeaders, {
            verificationType: 'certificate_url',
            evidenceUrl: 'https://www.coursera.org/verify/ABC123XYZ9'
        });
        assert.strictEqual(certRes.status, 200);
        assert.strictEqual(certRes.data.verified, true);

        const ghRes = await makeRequest('POST', '/api/v1/courses/course-web-02/verify', authHeaders, {
            verificationType: 'github_project',
            evidenceUrl: 'https://github.com/EngMohamedElabsy/HuntYourTrack'
        });
        assert.strictEqual(ghRes.status, 200);
        assert.strictEqual(ghRes.data.verified, true);

        const cvGenRes = await makeRequest('POST', '/api/v1/cv/generate', {}, {
            name: 'Student Candidate',
            faculty: 'Computing & AI',
            track: 'ai-deeplearning',
            skills: ['Python', 'PyTorch'],
            completedCourses: ['course-ai-02']
        });
        assert.strictEqual(cvGenRes.status, 200);
        assert.strictEqual(cvGenRes.data.success, true);
        assert(cvGenRes.data.cv.summary.includes('Student Candidate'));
        console.log('  ✓ Course completion verification and dynamic CV generation verified.');

        console.log('\n🎉 ALL US38/SPRINT4 MODULAR BACKEND & DATABASE TESTS PASSED WITH 100% COMPLIANCE!\n');
    } finally {
        server.close();
    }
}

if (require.main === module) {
    runTestSuite()
        .then(() => process.exit(0))
        .catch(err => {
            console.error('❌ US38 Test Suite Failed:', err);
            process.exit(1);
        });
}

module.exports = { runTestSuite };
