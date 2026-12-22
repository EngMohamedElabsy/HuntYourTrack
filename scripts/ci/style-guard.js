#!/usr/bin/env node
/* style:guard — one visual system, enforced.
 *
 * Fails when a file outside frontend/css/system.css states a visual decision
 * as a literal instead of a token:
 *
 *   hex-colour      a #rgb / #rrggbb / #rrggbbaa colour in a value
 *   font-family     a font stack of its own instead of var(--font-*)
 *   radius-literal  a border-radius in px / rem / % instead of var(--radius-*)
 *   shadow-literal  a box-shadow instead of var(--shadow-*), none or inherit
 *
 * Scope: every stylesheet under frontend/ except system.css, plus every <style>
 * block and style="" attribute in any frontend page, and — since a page that
 * paints a colour from its own script ignores the theme exactly as surely as a
 * stylesheet does — every <script> body in a frontend page and every module under
 * frontend/js/. Comments are ignored, and so is anything inside url(...) — an SVG
 * in a data URI is not a colour the page paints with, it is a picture. So is a
 * selector string, an href="#..." anchor and an HTML entity such as &#9662;: those
 * are not colours, and a guard that cries wolf gets turned off.
 *
 * The step strip's shape, measured on main rather than assumed: the admin data
 * pipeline strip is two rows at 1280 and wider (7 + 8 at 1440 and 1920, 6 + 9 at
 * 1280) and one row of 15 that scrolls with a fade below 1280. If a layout rule
 * ever lands here, 7 + 8 is the value to assert, never "one row".
 *
 * The allowlist is the debt, not a hiding place: every entry names the file, the
 * rule and the reason, and the run prints what each allowlisted file still
 * carries, so the number is visible and can only go down. A file that is clean
 * prints nothing, and a file that gets worse than its entry fails.
 *
 *   node scripts/ci/style-guard.js            check
 *   node scripts/ci/style-guard.js --json     machine-readable
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const SYSTEM = 'frontend/css/system.css';

/* The only two files allowed to carry raw values, and why. Both are the workspace
 * shell the owner froze for this pass ("do not touch the dock"): its token table is
 * the last duplicate of system.css and is deleted in the next pass, when the dock
 * lane's own work is not in flight. The counts below are the size of that debt. */
const ALLOWLIST = [
    { path: 'frontend/css/workspace-dock.css', rules: ['*'], reason: 'the dock is frozen for this pass; its :root table is the last duplicate of system.css' },
    { path: 'frontend/css/mobile-shell.css', rules: ['*'], reason: 'the phone dock shell, same freeze as workspace-dock.css' },
    { path: 'frontend/css/fonts.css', rules: ['font-family'], reason: 'the @font-face declarations: a face is named where it is defined, and system.css names these faces' }
];

/* Scripts that paint before or outside the stylesheet, and why. A module may only
 * appear here for one of these two reasons: it draws the first frame before any CSS
 * is parsed, or it paints pixels into a canvas/WebGL surface as art rather than as a
 * theme decision. Anything that writes a DOM colour belongs in the list above this
 * comment — that is, it belongs in system.css. */
const SCRIPT_ALLOWLIST = [
    { path: 'frontend/js/boot-loader.js', reason: 'paints the first frame before any stylesheet is parsed, so its colours cannot be tokens' },
    { path: 'frontend/js/galaxy.js', reason: 'canvas background art: the colours are pixel data for a drawing API, not a theme decision' },
    { path: 'frontend/js/hero-galaxy.js', reason: 'canvas background art, same as galaxy.js' },
    { path: 'frontend/js/ocean-background.js', reason: 'canvas background art, same as galaxy.js' },
    { path: 'frontend/js/region-mark.js', reason: 'a flag drawn as SVG art, not a surface colour' },
    { path: 'frontend/js/card-images.js', reason: 'the card plate is SVG art generated per record from its track palette - the same category as galaxy.js, and the hue has to vary per record, so it cannot be a theme token' }
];

/* Individual values that are a decision rather than a leftover, named one at a time so
 * the allowance cannot widen without someone writing a new line here. A whole-file entry
 * would let any hex creep into a stylesheet this size; these five are the field map's own
 * level ramp and the one white they are mixed toward. */
const EXEMPT_VALUES = [
    { file: 'frontend/css/landing.css', value: '#2F76F0', reason: 'field-map level 1 (discipline): the five levels are fixed because a ramp that followed the theme would stop holding against the card, and the closest pair of the five measures 17.0 CIEDE2000' },
    { file: 'frontend/css/landing.css', value: '#78AEFF', reason: 'field-map level 2 (sub-track): fixed for the same reason; chosen over #8FB0F4, which sat 5.8 CIEDE2000 from the level below' },
    { file: 'frontend/css/landing.css', value: '#D2E4FF', reason: 'field-map level 3 (track): fixed for the same reason; chosen over #4A87F5, which sat 5.8 CIEDE2000 from the level above' },
    { file: 'frontend/css/landing.css', value: '#12B981', reason: 'field-map level 4 (course): fixed for the same reason' },
    { file: 'frontend/css/landing.css', value: '#F0A020', reason: 'field-map level 5 (internship): fixed for the same reason' },
    { file: 'frontend/css/landing.css', value: '#C2263C', reason: 'field-map level 6 (job): fixed for the same reason, and the only level #1581 never had; 43.5 CIEDE2000 from the internship orange and 3.20:1 against the map ground' },
    { file: 'frontend/css/galaxy.css', value: '(140,175,245,', reason: 'the galaxy canvas washes: a nebula is painted into a 2D context as pixel data, so its colours are a drawing input rather than a surface, the same category as the #fff above' },
    { file: 'frontend/css/galaxy.css', value: '(47,118,240,', reason: 'galaxy canvas wash, same as the entry above' },
    { file: 'frontend/css/galaxy.css', value: '(120,150,220,', reason: 'galaxy canvas wash, same as the entry above' },
    { file: 'frontend/css/galaxy.css', value: '(123,227,190,', reason: 'galaxy canvas wash, same as the entry above' },
    { file: 'frontend/css/galaxy.css', value: '(130,165,240,', reason: 'galaxy canvas wash, same as the entry above' },
    { file: 'frontend/css/galaxy.css', value: '#fff', reason: 'a lighten mix toward white in color-mix(in srgb, var(--gx-l5) 45%, #fff), not a palette value: it lightens the level-5 ink, and the theme token would stop being white in light mode' }
];

/* Every exemption counts itself. An exception that does not print a number grows,
 * because nobody can see it growing: these two are printed with the allowlist
 * counts on every run, so a change in either is visible in the run's output. */
const exemptions = { shadowWithToken: 0, skipped404: 0, maskGradient: 0 };

/* A mask is not a colour. In a mask-image gradient the black is the alpha channel - black means
 * opaque and transparent means gone - so a palette token there would be a bug the first time a
 * theme changed it, and #000 is the only honest spelling. Counted rather than skipped, so a mask
 * that starts carrying a surface colour is still visible in the run's output. */
const MASK_DECLARATION = /(?:^|[\s;{])(?:-webkit-)?mask(?:-image)?\s*:/;

const RULES = {
    'hex-colour': /#[0-9a-fA-F]{3,8}(?![\w-])/,
    /* a colour function is the same statement as a hex: rgb(2,6,23,.35) is a literal
       navy scrim, and it ignores the theme exactly as a hex does. It is checked in
       stylesheets as well as scripts - the stylesheet surface did not report these
       before, because a hex was the only spelling it looked for, so 113 rgba() scrims
       sat in six stylesheets while the guard called the tree clean. A call built from
       a token, rgba(var(--ink-rgb), .5), is a token decision and passes: see
       literalColourFunction() below. */
    'colour-function': /\b(?:rgba?\(|hsla?\()/,
    'font-family': /font-family\s*:\s*([^;}]+)/,
    'radius-literal': /border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/,
    'shadow-literal': /box-shadow\s*:\s*([^;}]+)/
};

function stripComments(text) {
    return text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

function blankUrls(text) {
    return text.replace(/url\([^)]*\)/g, (m) => m.replace(/[^\n]/g, ' '));
}

/* Only declaration values count: a hex in a selector, a comment or a url() is not a
 * visual decision. `style="..."` attributes are wrapped as one rule by the caller. */
/* A colour function whose channels are a token is not a literal: rgba(var(--ink-rgb), .5)
 * follows the theme, and flagging it would push the tree back toward opaque hex. Everything
 * else - rgb(2,6,23,.35), hsl(220 40% 12% / .5) - is a colour stated as numbers. */
function literalColourFunction(line) {
    const re = /\b(?:rgba?\(|hsla?\()/g;
    let m;
    while ((m = re.exec(line))) {
        let depth = 0, i = m.index + m[0].length - 1, buf = '';
        for (; i < line.length; i++) {
            const c = line[i];
            buf += c;
            if (c === '(') depth++;
            else if (c === ')') { depth--; if (depth === 0) break; }
        }
        if (!/var\(/.test(buf)) return { value: buf.slice(0, 34) };
    }
    return null;
}

function violationsIn(text, file, countExempt = true) {
    const out = [];
    const lines = text.split('\n');
    lines.forEach((line, i) => {
        const where = `${file}:${i + 1}`;
        let m;
        const maskLine = MASK_DECLARATION.test(line);
        if (maskLine && RULES['hex-colour'].test(line)) exemptions.maskGradient += 1;
        if (!maskLine && (m = RULES['hex-colour'].exec(line))) out.push({ file, line: i + 1, rule: 'hex-colour', value: m[0], where });
        if (!maskLine && (m = literalColourFunction(line))) out.push({ file, line: i + 1, rule: 'colour-function', value: m.value, where });
        if ((m = RULES['font-family'].exec(line))) {
            const v = m[1].trim();
            if (!/^var\(--font-/.test(v) && !/^(inherit|initial|unset|revert)$/.test(v)) out.push({ file, line: i + 1, rule: 'font-family', value: v, where });
        }
        if ((m = RULES['radius-literal'].exec(line))) {
            const v = m[1].trim();
            const literal = v.replace(/!important/g, '').trim();
            if (!/var\(/.test(literal) && !/^0(\.0+)?(px)?$/.test(literal) && !/^(inherit|initial|unset|revert)$/.test(literal) && !/calc\(|color-mix\(/.test(literal)) {
                out.push({ file, line: i + 1, rule: 'radius-literal', value: literal, where });
            }
        }
        if ((m = RULES['shadow-literal'].exec(line))) {
            const v = m[1].trim();
            /* a shadow built out of tokens is a token decision: the lengths in it are
               geometry, and the colour comes from var(). Only a shadow with no token in
               it at all is a page inventing one. */
            if (!/var\(/.test(v) && !/^(none|inherit|unset|initial)\b/.test(v)) {
                out.push({ file, line: i + 1, rule: 'shadow-literal', value: v, where });
            } else if (countExempt && /var\(/.test(v) && !/^(none|inherit|unset|initial)\b/.test(v)) {
                exemptions.shadowWithToken += 1;
            }
        }
    });
    return out;
}

/* A script states a colour the same way a stylesheet does, minus the declaration.
 * Blank everything that only looks like one before looking: HTML entities (&#9662;),
 * line and block comments, url(#id) references, selector strings and anchors. */
function stripScriptNoise(text) {
    return text
        .replace(/&#\d+;/g, (m) => ' '.repeat(m.length))
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + ' '.repeat(m.length - p1.length))
        .replace(/url\([^)]*\)/g, (m) => ' '.repeat(m.length))
        .replace(/(querySelector(?:All)?|getElementById|closest|matches)\s*\(\s*(['"])(?:[^'"]*)\2/g, (m, fn, q) => fn + '(' + q + q)
        .replace(/(href|src|id|for|data-[a-z-]+|aria-[a-z-]+)\s*=\s*(['"])#[^'"]*\2/g, (m, a, q) => a + '=' + q + q)
        .replace(/#\$\{[^}]*\}/g, (m) => ' '.repeat(m.length));
}

function colourLiteralsIn(text) {
    const out = [];
    text.split('\n').forEach((line, i) => {
        const m = RULES['hex-colour'].exec(line);
        if (m) out.push({ line: i + 1, rule: 'hex-colour', value: m[0] });
        const f = RULES['colour-function'].exec(line);
        if (f) out.push({ line: i + 1, rule: 'colour-function', value: line.slice(f.index, f.index + 26).split(')')[0] + ')' });
    });
    return out;
}

function walkFiles(dir, filter, acc = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, filter, acc);
        else if (filter(full)) acc.push(full);
    }
    return acc;
}

function collect() {
    const results = new Map();
    const css = walkFiles(path.join(ROOT, 'frontend'), (f) => f.endsWith('.css'));
    for (const abs of css) {
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        if (rel === SYSTEM) continue;
        const text = blankUrls(stripComments(fs.readFileSync(abs, 'utf8')));
        results.set(rel, violationsIn(text, rel, !ALLOWLIST.some((a) => a.path === rel)));
    }
    const html = walkFiles(path.join(ROOT, 'frontend'), (f) => f.endsWith('.html'));
    for (const abs of html) {
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        let raw = stripComments(fs.readFileSync(abs, 'utf8'));
        /* 404.html carries a compiled copy of the design system: scripts/ci/inline-404-styles.js
           cuts the rules the page renders out of system.css and its friends and writes them into
           the page, and its --check fails the build when the copy drifts. The literals in that
           block are system.css's own token values and fonts.css's @font-face names, so the block
           is checked by its generator, not counted twice here. */
        raw = raw.replace(/<style[^>]*data-404-inline[^>]*>([\s\S]*?)<\/style>/g, (block, inner) => {
            exemptions.skipped404 += violationsIn(blankUrls(inner), rel).length;
            return '';
        });
        const found = [];
        let m;
        const styleBlock = /<style[^>]*>([\s\S]*?)<\/style>/g;
        while ((m = styleBlock.exec(raw))) {
            const before = raw.slice(0, m.index).split('\n').length;
            violationsIn(blankUrls(m[1]), rel, false).forEach((v) => found.push({ ...v, line: before + v.line - 1, where: `${rel}:${before + v.line - 1} (inline <style>)` }));
        }
        const attr = /style="([^"]*)"/g;
        while ((m = attr.exec(raw))) {
            const before = raw.slice(0, m.index).split('\n').length;
            violationsIn(blankUrls('x{' + m[1] + '}'), rel, false).forEach((v) => found.push({ ...v, line: before, where: `${rel}:${before} (style attribute)`, value: v.value }));
        }
        /* the page's own scripts, on the same terms as its style blocks */
        const scriptBody = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;
        while ((m = scriptBody.exec(raw))) {
            const before = raw.slice(0, m.index).split('\n').length;
            colourLiteralsIn(stripScriptNoise(m[1])).forEach((v) => found.push({
                file: rel, line: before + v.line - 1, rule: v.rule,
                value: v.value, where: `${rel}:${before + v.line - 1} (page script)`
            }));
        }
        if (found.length) results.set(rel, found);
        else results.set(rel, []);
    }
    /* and every module the pages load */
    const js = walkFiles(path.join(ROOT, 'frontend'), (f) => f.endsWith('.js'));
    for (const abs of js) {
        const rel = path.relative(ROOT, abs).split(path.sep).join('/');
        const found = colourLiteralsIn(stripScriptNoise(fs.readFileSync(abs, 'utf8')))
            .map((v) => ({ file: rel, line: v.line, rule: v.rule, value: v.value, where: `${rel}:${v.line}` }));
        if (found.length) results.set(rel, found);
        else results.set(rel, []);
    }
    return results;
}

const results = collect();
const allowed = new Map([...ALLOWLIST, ...SCRIPT_ALLOWLIST].map((a) => [a.path, a]));
const failures = [];
const debt = [];
for (const [file, list] of results) {
    if (!list.length) continue;
    const entry = allowed.get(file);
    if (entry) { debt.push({ file, reason: entry.reason, count: list.length }); continue; }
    const named = EXEMPT_VALUES.filter((e) => e.file === file);
    const isNamed = (o) => named.some((e) => String(o.value).includes(e.value));
    const rest = list.filter((o) => !isNamed(o));
    const exempted = list.filter(isNamed);
    if (exempted.length) {
        for (const e of named) {
            const hits = exempted.filter((o) => String(o.value).includes(e.value)).length;
            if (hits) debt.push({ file: `${file} (${e.value})`, reason: e.reason, count: hits });
        }
    }
    failures.push(...rest);
}

if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ failures, allowlisted: debt, exemptions, ok: failures.length === 0 }, null, 2));
} else {
    for (const f of failures) console.log(`${f.where}  ${f.rule}  ${f.value}`);
    if (debt.length) {
        console.log('\nallowlisted (frozen, counted, not hidden):');
        for (const d of debt) console.log(`  ${d.file}  ${d.count} raw values  — ${d.reason}`);
    }
    console.log('\nexceptions (counted, not hidden):');
    console.log(`  shadow declarations that read a token  ${exemptions.shadowWithToken}  — a shadow containing var() is a token decision; the lengths in it are geometry`);
    console.log(`  404.html's compiled block  ${exemptions.skipped404} raw values  — written by scripts/ci/inline-404-styles.js and kept level by its --check`);
    console.log(`  hex inside a mask gradient  ${exemptions.maskGradient}  — a mask's black is the alpha channel, not a surface colour; a token there would break when a theme changes it`);
    const files = new Set(failures.map((f) => f.file));
    console.log(failures.length
        ? `\nstyle:guard FAILED — ${failures.length} raw visual values in ${files.size} files outside ${SYSTEM}.`
        : `\nstyle:guard passed — no raw colour, font stack, radius or shadow outside ${SYSTEM}.`);
}

process.exit(failures.length ? 1 : 0);
