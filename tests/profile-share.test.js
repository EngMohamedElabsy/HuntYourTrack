'use strict';
/**
 * The profile a link carries: what a link may contain, and what it may not.
 *
 *   node --test tests/profile-share.test.js
 *
 * A shared profile link is untrusted input. The page that opens it has no idea who wrote it, so
 * the codec (frontend/js/profile-share.js) is the gate: every value is bounded, every URL is
 * checked against a scheme allowlist, and a payload from a newer version is refused by name
 * rather than rendered as a half-empty profile.
 *
 * The last test is the page-hygiene one: the deployed site is static, so the link has to be a
 * fragment, and the page has to load the codec before the module that refuses to run without it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHARE = require('../frontend/js/profile-share');
const PLAN = require('../frontend/js/profile-plan');

function sample(over) {
    return Object.assign({
        id: 'demo-user-abc123',
        at: Date.UTC(2026, 11, 11, 17, 40),
        name: 'Mohamed Elabsy',
        department: 'Computer Science',
        faculty: 'computers-ai',
        country: 'Egypt',
        bio: 'Frontend, mostly. Learning how browsers actually paint.',
        track: 'Frontend Development',
        steps: 12,
        achievements: [{ title: 'Top 10, national hackathon', from: 'Ministry of Education', year: '2025', url: 'https://example.com/a' }],
        certificates: [{ title: 'Meta Front-End Developer', from: 'Coursera', year: '2025', url: 'https://coursera.org/verify/x' }],
        courses: [{ title: 'Responsive Web Design', from: 'freeCodeCamp', year: '2024' }],
        links: [{ title: 'GitHub', url: 'https://github.com/example' }],
        photo: 'https://example.com/me.jpg'
    }, over || {});
}

test('a profile survives the round trip, and nothing is invented on the way back', () => {
    const payload = SHARE.encode(sample());
    const back = SHARE.decode(payload);
    assert.strictEqual(back.ok, true);
    assert.strictEqual(back.profile.name, 'Mohamed Elabsy');
    assert.strictEqual(back.profile.track, 'Frontend Development');
    assert.strictEqual(back.profile.steps, 12);
    assert.strictEqual(back.profile.certificates[0].from, 'Coursera');
    assert.strictEqual(back.profile.links[0].url, 'https://github.com/example');
    assert.strictEqual(back.profile.v, SHARE.VERSION);
});

test('a payload is URL-safe, so it can sit in a fragment unchanged', () => {
    const payload = SHARE.encode(sample({ bio: 'Ampersands & equals = plus + slashes // and é, ünïcode' }));
    assert.match(payload, /^[A-Za-z0-9_-]+$/, 'base64url only: no +, / or = to be re-encoded by a chat app');
    assert.strictEqual(SHARE.decode(payload).profile.bio.startsWith('Ampersands & equals'), true);
});

test('a javascript: or data:text/html link is dropped, not carried', () => {
    const built = SHARE.snapshot(sample({
        achievements: [
            { title: 'Real', url: 'https://example.com/ok' },
            { title: 'Hostile', url: 'javascript:alert(1)' },
            { title: 'Also hostile', url: 'data:text/html,<script>alert(1)</script>' },
            { title: 'Bare', url: 'example.com/no-scheme' }
        ]
    }));
    assert.deepStrictEqual(built.achievements.map((r) => r.url), ['https://example.com/ok', undefined, undefined, undefined]);
    assert.strictEqual(SHARE.safeUrl('javascript:alert(1)'), '');
    assert.strictEqual(SHARE.safeUrl('https://ok.example/x'), 'https://ok.example/x');
});

test('a photo source has to be an image: https or a data image, nothing else', () => {
    assert.strictEqual(SHARE.safeImage('https://example.com/me.jpg'), 'https://example.com/me.jpg');
    assert.strictEqual(SHARE.safeImage('data:image/jpeg;base64,AAAA'), 'data:image/jpeg;base64,AAAA');
    assert.strictEqual(SHARE.safeImage('data:image/svg+xml;base64,AAAA'), '', 'an SVG can carry script');
    assert.strictEqual(SHARE.safeImage('javascript:alert(1)'), '');
    assert.strictEqual(SHARE.safeImage('data:text/html;base64,AAAA'), '');
    assert.strictEqual(SHARE.safeImage('x'.repeat(SHARE.LIMITS.photo + 1)), '', 'over the size cap');
});

test('every value is bounded, so a crafted link cannot hand the page a novel', () => {
    const long = 'x'.repeat(5000);
    const many = Array.from({ length: 50 }, (_, i) => ({ title: 'Row ' + i }));
    const built = SHARE.snapshot({
        name: long, bio: long, department: long, track: long,
        achievements: many, certificates: many, courses: many,
        links: Array.from({ length: 20 }, (_, i) => ({ title: 'L' + i, url: 'https://e.example/' + i }))
    });
    assert.strictEqual(built.name.length, SHARE.LIMITS.name);
    assert.strictEqual(built.bio.length, SHARE.LIMITS.bio);
    assert.strictEqual(built.achievements.length, SHARE.LIMITS.rows);
    assert.strictEqual(built.links.length, SHARE.LIMITS.links);
});

test('a row with no title is not a row, and a link with no address is not a link', () => {
    const built = SHARE.snapshot(sample({
        achievements: [{ title: '   ' }, { from: 'Somebody' }, { title: 'Kept' }],
        links: [{ title: 'No address' }, { title: 'No address either', url: '' }]
    }));
    assert.deepStrictEqual(built.achievements.map((r) => r.title), ['Kept']);
    assert.deepStrictEqual(built.links, []);
});

test('a link from a newer version is refused by name, and garbage is refused as garbage', () => {
    /* Packed by a newer build, so built by hand: encode() always writes this version. */
    const future = Buffer.from(JSON.stringify({ v: SHARE.VERSION + 1, name: 'From the future' }), 'utf8').toString('base64url');
    assert.deepStrictEqual(SHARE.decode(future), { ok: false, reason: 'version' });
    assert.deepStrictEqual(SHARE.decode('not-a-payload'), { ok: false, reason: 'format' });
    assert.deepStrictEqual(SHARE.decode(''), { ok: false, reason: 'empty' });
    /* a valid base64 string that is not JSON */
    assert.strictEqual(SHARE.decode(Buffer.from('hello').toString('base64url')).ok, false);
});

test('the photo is dropped before the profile is, and a profile that still will not fit is refused', () => {
    const heavy = sample({ photo: 'data:image/jpeg;base64,' + 'A'.repeat(SHARE.LIMITS.photo - 40) });
    const built = SHARE.build(heavy);
    assert.ok(built.payload, 'a profile with a heavy photo still makes a link');
    assert.deepStrictEqual(built.dropped, ['photo']);
    assert.strictEqual(SHARE.decode(built.payload).profile.photo, '');
    assert.ok(built.payload.length <= SHARE.MAX_PAYLOAD);

    const enormous = sample({
        bio: 'x'.repeat(SHARE.LIMITS.bio),
        achievements: Array.from({ length: 12 }, () => ({ title: 'y'.repeat(SHARE.LIMITS.title), from: 'z'.repeat(SHARE.LIMITS.from), url: 'https://example.com/' + 'w'.repeat(300) }))
    });
    const refused = SHARE.build(enormous, { max: 400 });
    assert.strictEqual(refused.payload, '');
    assert.strictEqual(refused.error, 'too-long', 'it is refused, never silently shortened');
});

test('the link is the page plus a fragment, and reads back from any address', () => {
    const payload = SHARE.encode(sample());
    ['https://user.github.io/HuntYourTrack/pages/profile.html',
        'http://127.0.0.1:8080/pages/profile.html',
        'file:///tmp/hyt/frontend/pages/profile.html'].forEach((base) => {
        const url = SHARE.link(base, payload);
        assert.strictEqual(url.indexOf(base), 0, 'the page keeps its own address');
        assert.ok(url.indexOf('#p=') > 0, 'the profile rides in the fragment');
        assert.strictEqual(url.indexOf('?'), -1, 'no query string: a static host has nothing to answer it');
        assert.strictEqual(SHARE.read(url), payload);
    });
    assert.strictEqual(SHARE.read('https://example.com/pages/profile.html'), '');
    assert.strictEqual(SHARE.read('https://example.com/pages/profile.html#p=a&from=chat'), 'a');
});

test('how far along is read from the plan\'s own done marks, not from its size', () => {
    /* The store is the roadmap's: state.ids for the boxes, state.done[id] = { at, proof } for the
       ones the student marked finished (frontend/js/roadmap-graph.js). This asserts the same rule
       that file's progress() applies, so the profile cannot report a figure the roadmap disagrees
       with. */
    assert.strictEqual(PLAN.progressOf(null), null, 'no plan is not "0 of 0"');
    assert.strictEqual(PLAN.progressOf({ ids: [] }), null);
    assert.strictEqual(PLAN.progressOf({ ids: ['ach:one', 'ach:two'] }), null,
        'a plan of nothing but achievements has no boxes to finish');
    assert.deepStrictEqual(
        PLAN.progressOf({ ids: ['ach:one', 'course-a', 'step:web:2'], done: { 'course-a': { at: '2026-12-11', proof: '' } } }),
        { done: 1, total: 2 },
        'an achievement is in neither number, and the plan\'s own boxes are the total');
    assert.deepStrictEqual(
        PLAN.progressOf({ ids: ['a', 'b'], done: { gone: { at: '2026-12-10' } } }),
        { done: 0, total: 2 },
        'a done record for a box that has left the plan is not counted');
    assert.deepStrictEqual(PLAN.progressOf({ ids: ['a', 'b'] }), { done: 0, total: 2 },
        'a plan nobody has marked anything done in is 0 done, which is a fact');
});

test('the done count travels in the link, and a link made without one does not invent a zero', () => {
    const withDone = SHARE.snapshot(sample({ steps: 12, done: 4 }));
    assert.strictEqual(withDone.done, 4);
    assert.strictEqual(SHARE.decode(SHARE.encode({ steps: 12, done: 4 })).profile.done, 4);
    assert.strictEqual(SHARE.snapshot(sample({ steps: 12, done: 40 })).done, 12, 'done is clamped to the plan');
    const older = SHARE.snapshot(sample({ steps: 12 }));
    assert.strictEqual('done' in older, false, 'an older link carries no count, so the page prints the plan size');
});

test('the page loads the codec before the module, and the stylesheet states no raw value', () => {
    const html = fs.readFileSync(path.join(ROOT, 'frontend', 'pages', 'profile.html'), 'utf8');
    const codec = html.indexOf('<script src="../js/profile-share.js">');
    const plan = html.indexOf('<script src="../js/profile-plan.js">');
    const module = html.indexOf('<script src="../js/student-profile.js">');
    assert.ok(codec > 0, 'the page loads the codec');
    assert.ok(plan > codec, 'the plan reader loads after the codec');
    assert.ok(module > plan, 'both load before the module that reads them');

    const css = fs.readFileSync(path.join(ROOT, 'frontend', 'css', 'profile.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}(?![\w-])/, 'no hex colour outside system.css');
    assert.doesNotMatch(css, /\b(?:rgba?|hsla?)\(/, 'no colour function: a token or nothing');
    const values = (re) => [...css.matchAll(re)].map((m) => m[1].trim());
    assert.deepStrictEqual(values(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/g).filter((v) => !/^var\(--radius-/.test(v)), [],
        'radius comes from var(--radius-*)');
    assert.deepStrictEqual(values(/box-shadow\s*:\s*([^;}]+)/g).filter((v) => !/^(var\(|none\b)/.test(v)), [],
        'shadow comes from var(--shadow-*) or none');
    assert.deepStrictEqual(values(/font-family\s*:\s*([^;}]+)/g).filter((v) => !/^var\(--font-/.test(v)), [],
        'a font stack comes from var(--font-*)');
});
