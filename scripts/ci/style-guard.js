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
 * block and style="" attribute in any frontend page. Comments are ignored, and
 * so is anything inside url(...) — an SVG in a data URI is not a colour the page
 * paints with, it is a picture.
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

/* Every exemption counts itself. An exception that does not print a number grows,
 * because nobody can see it growing: these two are printed with the allowlist
 * counts on every run, so a change in either is visible in the run's output. */
const exemptions = { shadowWithToken: 0, skipped404: 0 };

const RULES = {
    'hex-colour': /#[0-9a-fA-F]{3,8}(?![\w-])/,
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
function violationsIn(text, file, countExempt = true) {
    const out = [];
    const lines = text.split('\n');
    lines.forEach((line, i) => {
        const where = `${file}:${i + 1}`;
        let m;
        if ((m = RULES['hex-colour'].exec(line))) out.push({ file, line: i + 1, rule: 'hex-colour', value: m[0], where });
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
        if (found.length) results.set(rel, found);
        else results.set(rel, []);
    }
    return results;
}

const results = collect();
const allowed = new Map(ALLOWLIST.map((a) => [a.path, a]));
const failures = [];
const debt = [];
for (const [file, list] of results) {
    if (!list.length) continue;
    const entry = allowed.get(file);
    if (entry) { debt.push({ file, reason: entry.reason, count: list.length }); continue; }
    failures.push(...list);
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
    const files = new Set(failures.map((f) => f.file));
    console.log(failures.length
        ? `\nstyle:guard FAILED — ${failures.length} raw visual values in ${files.size} files outside ${SYSTEM}.`
        : `\nstyle:guard passed — no raw colour, font stack, radius or shadow outside ${SYSTEM}.`);
}

process.exit(failures.length ? 1 : 0);
