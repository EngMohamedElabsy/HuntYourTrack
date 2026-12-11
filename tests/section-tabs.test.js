'use strict';
/**
 * The section bar: the contract a page has to keep, checked without a browser.
 *
 *   node --test tests/section-tabs.test.js
 *
 * Three strips were replaced by one component (css/section-tabs.css + js/section-tabs.js), and
 * every way that can rot is silent in a browser until someone looks:
 *
 *   - a tab whose aria-controls names a panel that does not exist: the tab selects and the
 *     panel under it does not change, so the section looks stuck;
 *   - a bar with two aria-selected="true" (or none): the marker measures the wrong tab, or no
 *     tab, and the announcement says the wrong number;
 *   - a page that loads the script without the stylesheet: the bar renders as a bare row of
 *     buttons with no marker and no hairline, which looks like a half-finished page;
 *   - the script loaded after the module that mounts a bar into the page: HYT_STABS is
 *     undefined at mount time, the bar is never wired, and nothing throws.
 *
 * This gate reads the source the same way the pages do, so it fails here instead of there.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CSS = 'frontend/css/section-tabs.css';
const JS = 'frontend/js/section-tabs.js';

function read(file) {
    return fs.readFileSync(path.join(ROOT, file), 'utf8');
}

function pages() {
    const dir = path.join(ROOT, 'frontend', 'pages');
    const names = fs.readdirSync(dir).filter((n) => n.endsWith('.html')).map((n) => `frontend/pages/${n}`);
    return ['frontend/index.html'].concat(names);
}

test('the component exists and publishes the three entry points the pages call', () => {
    assert.ok(fs.existsSync(path.join(ROOT, CSS)), `${CSS} is missing`);
    assert.ok(fs.existsSync(path.join(ROOT, JS)), `${JS} is missing`);
    const js = read(JS);
    assert.match(js, /window\.HYT_STABS\s*=\s*\{\s*init:\s*init,\s*create:\s*create,\s*scan:\s*scan\s*\}/,
        'js/section-tabs.js must publish init, create and scan on window.HYT_STABS');
    assert.match(read(CSS), /\.hyt-stabs-ind/, 'the stylesheet must draw the travelling marker');
});

const users = pages().filter((file) => read(file).includes('js/section-tabs.js'));

test('at least the three adopted pages load the bar, so this gate is looking at something', () => {
    const expected = ['frontend/pages/student.html', 'frontend/pages/roadmap.html', 'frontend/pages/admin.html'];
    for (const file of expected) {
        assert.ok(users.includes(file), `${file} mounts a bar but does not load js/section-tabs.js`);
    }
});

test('every page that loads the bar also links its stylesheet', () => {
    const missing = users.filter((file) => !read(file).includes('css/section-tabs.css'));
    assert.deepStrictEqual(missing, [], 'a page with the script and no stylesheet draws a bare row of buttons');
});

/* the <script src> tag, not the first mention of the filename: two of these pages name their
   modules in a comment above the markup, and a comment is not a load order */
function scriptTagAt(html, file) {
    return html.indexOf('<script src="../' + file + '"');
}

test('the bar is loaded before the module that mounts one', () => {
    const mounts = ['js/for-you.js', 'js/roadmap-surface.js', 'js/admin-pipeline.js'];
    const late = [];
    for (const file of users) {
        const html = read(file);
        const bar = scriptTagAt(html, 'js/section-tabs.js');
        for (const module of mounts) {
            const at = scriptTagAt(html, module);
            if (at >= 0 && at < bar) late.push(`${file}: ${module} loads before js/section-tabs.js`);
        }
    }
    assert.deepStrictEqual(late, [], 'a module that mounts a bar before HYT_STABS exists renders one that is never wired');
});

/* ── the markup contract ─────────────────────────────────────────────────── */

/* Every tab in a fragment of markup, with the panel it names. */
function tabsIn(markup) {
    const out = [];
    const re = /<button\b[^>]*role="tab"[^>]*>/g;
    let m;
    while ((m = re.exec(markup))) {
        const tag = m[0];
        out.push({
            id: (tag.match(/id="([^"]+)"/) || [])[1] || '',
            controls: (tag.match(/aria-controls="([^"]+)"/) || [])[1] || '',
            selected: /aria-selected="true"/.test(tag),
            tabindex: (tag.match(/tabindex="(-?\d+)"/) || [])[1] || ''
        });
    }
    return out;
}

function idsIn(markup) {
    const ids = new Set();
    const re = /\bid="([^"]+)"/g;
    let m;
    while ((m = re.exec(markup))) ids.add(m[1]);
    return ids;
}

const declarative = [
    { name: 'the roadmap surface', file: 'frontend/js/roadmap-surface.js', start: 'var MARKUP = `', end: '`;' }
];

for (const surface of declarative) {
    const source = read(surface.file);
    const from = source.indexOf(surface.start);
    const to = source.indexOf(surface.end, from);
    assert.ok(from >= 0 && to > from, `${surface.file}: the markup block was not found`);
    const markup = source.slice(from, to);
    const tabs = tabsIn(markup);
    const ids = idsIn(markup);

    test(`${surface.name}: every tab names a panel that exists in the same markup`, () => {
        assert.ok(tabs.length >= 2, `expected at least two tabs, found ${tabs.length}`);
        const dangling = tabs.filter((t) => !t.controls || !ids.has(t.controls));
        assert.deepStrictEqual(dangling, [], 'a tab whose aria-controls does not resolve selects and changes nothing');
    });

    test(`${surface.name}: exactly one tab is selected, and it is the only one in the tab order`, () => {
        const selected = tabs.filter((t) => t.selected);
        assert.equal(selected.length, 1, 'a bar with two selected tabs measures the wrong marker');
        const focusable = tabs.filter((t) => t.tabindex === '0');
        assert.equal(focusable.length, 1, 'roving tabindex means one tab is in the tab order');
        assert.equal(focusable[0].id, selected[0].id, 'the selected tab is the one the keyboard lands on');
    });
}

/* For you builds its bar from data, so the panels are a template rather than markup. The ids the
   template produces are what a tab's aria-controls has to match, and both come from TABS. */
test('For you: the panels it renders are the ones its tabs name', () => {
    const source = read('frontend/js/for-you.js');
    assert.match(source, /'<section class="hyt-stabs-panel" id="hyt-fy-panel-' \+ t\.id \+ '"/,
        'the panel id is built from the tab id and must carry the bar\'s panel class');
    assert.match(source, /panel: 'hyt-fy-panel-' \+ t\.id/, 'the tab must name that same panel');
    assert.match(source, /tabId: 'hyt-fy-tab-' \+ t\.id/, 'the tab keeps its own id, which the panel names in aria-labelledby');
    assert.match(source, /aria-labelledby="hyt-fy-tab-' \+ t\.id \+ '"/, 'each panel is labelled by its own tab');
});

test('the admin pipeline keeps its step number and its state inside the tab', () => {
    const source = read('frontend/js/admin-pipeline.js');
    assert.match(source, /hyt-pl-num/, 'a step tab carries its number');
    assert.match(source, /hyt-pl-dot/, 'a step tab carries the state dot');
    assert.match(source, /ariaLabel: t\.short \+ \(t\.state \? ': ' \+ pill\[1\] : ''\)/,
        'the dot is a colour, so the state has to reach the accessible name too');
});

test('no page still carries one of the three strips this replaced', () => {
    const stale = ['hyt-fy-tabs" role="tablist"', 'hyt-rm-tabs', 'hyt-pl-chip'];
    const found = [];
    for (const file of pages().concat(['frontend/css/for-you.css', 'frontend/css/roadmap-surface.css'])) {
        const text = read(file);
        for (const needle of stale) {
            if (text.includes(needle)) found.push(`${file}: ${needle}`);
        }
    }
    assert.deepStrictEqual(found, [], 'a second shape for the same job is how the three drifted apart');
});
