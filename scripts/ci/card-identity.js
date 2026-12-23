#!/usr/bin/env node
'use strict';
/*
 * One card, one identity.
 *
 * WHY THIS EXISTS. On 22 December the same employer was drawn twice on every picture-less posting
 * card. Three places drew it and none of them knew about the others: the cover strip, the initials
 * `catalog-store.js` injects into any cover with no picture, and the tile beside the title. Each fix
 * looked complete, because the file it changed was right. That is the same shape as the top bar
 * hand-duplicated across fifteen pages, and the fix is the same: one place answers the question, and
 * a check that fails when a fourth place starts answering it.
 *
 * WHAT THIS FAILS ON
 *   rules    frontend/js/card-identity.js does not answer the four rules the card depends on:
 *            one place per card, initials as the fallback, the name written once, and the name always
 *            available to a screen reader.
 *   copies   a file other than the module defines its own initials rule (a second `monogramOf` or
 *            `getMonogramText`). The two known callers keep a fallback for a page that has not loaded
 *            the module; a third definition is how the two rules drifted apart in the first place.
 *   pages    a page loads `catalog-store.js` or `jobs.js` without loading `card-identity.js` first.
 *   pass     the after-render cover pass in `catalog-store.js` draws a band without asking the
 *            module whether that band's mark is its job.
 *
 *   node scripts/ci/card-identity.js            exit 1 on any of the above
 *   node scripts/ci/card-identity.js --json     machine-readable
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const MODULE = path.join(ROOT, 'frontend', 'js', 'card-identity.js');
const JS_DIR = path.join(ROOT, 'frontend', 'js');
const argv = process.argv.slice(2);
const asJson = argv.includes('--json');

const failures = [];
const fail = (rule, where, detail) => failures.push({ rule, where, detail });

/* ── the module answers the rules ─────────────────────────────────────────── */

let identity = null;
if (!fs.existsSync(MODULE)) {
    fail('rules', 'frontend/js/card-identity.js', 'the module is missing');
} else {
    try {
        identity = require(MODULE);
    } catch (err) {
        fail('rules', 'frontend/js/card-identity.js', 'the module does not load: ' + (err && err.message));
    }
}

if (identity) {
    const check = (label, got, want) => {
        if (got !== want) fail('rules', 'frontend/js/card-identity.js', `${label}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
    };
    /* The initials rule skips the words that name nobody. */
    check("initials('University of Colorado')", identity.initials('University of Colorado'), 'UC');
    check("initials('LEONI')", identity.initials('LEONI'), 'LE');
    check("initials('Sutherland')", identity.initials('Sutherland'), 'SU');
    check("initials('Universidade de Sao Paulo')", identity.initials('Universidade de Sao Paulo'), 'US');
    /* One place: the band when the band is the ground, the title when the band is a picture. */
    check('place with no picture', identity.identity({ name: 'Sutherland', markSrc: '/logos/s.svg', hasPicture: false }).place, 'cover');
    check('place with a picture', identity.identity({ name: 'Sutherland', markSrc: '/logos/s.svg', hasPicture: true }).place, 'title');
    /* A record with no mark file falls back to initials, never to an empty slot. */
    const bare = identity.identity({ name: 'LEONI', hasPicture: false });
    check('mark kind with no file', bare.mark && bare.mark.kind, 'initials');
    check('mark text with no file', bare.mark && bare.mark.text, 'LE');
    /* The name is written once, and a screen reader always has it. 23 December: "once" is the
       card's text, not a rule that a logo carries the name - a mark file is a picture, and the
       picture on these cards reads "SU", not "Sutherland". Every card prints the name. */
    check('name printed where a mark file carries it', identity.identity({ name: 'LEONI', markSrc: '/logos/l.svg' }).showName, true);
    check('name printed where the mark is initials', bare.showName, true);
    check('screen reader name', bare.screenReaderName, 'LEONI');
    /* A course card's band is the pass's job, a posting card draws its own. */
    check('course cover pass', identity.identity({ kind: 'course', name: 'MIT' }).coverPass, true);
    check('posting cover pass', identity.identity({ kind: 'job', name: 'MIT' }).coverPass, false);
    check('course name printed', identity.identity({ kind: 'course', name: 'MIT' }).showName, true);
}

/* ── no second initials rule ──────────────────────────────────────────────── */

/* The module itself, and the files that keep a fallback for a page that has not loaded it.
   roadmap-graph.js is the last remaining copy - its step chip asks for three letters where a card
   slot asks for two - and unifying it is its own change, because it moves a rendered surface the
   roadmap specs read. Naming it here is the debt, not a licence: a fourth file still fails. */
const MAY_DEFINE = new Set(['card-identity.js', 'catalog-store.js', 'jobs.js', 'roadmap-graph.js']);
const DEFINITION = /function\s+(getMonogramText|getMonogramHue|monogramOf|initialsOf)\s*\(/;
for (const name of fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'))) {
    if (MAY_DEFINE.has(name)) continue;
    const text = fs.readFileSync(path.join(JS_DIR, name), 'utf8');
    if (DEFINITION.test(text)) {
        fail('copies', `frontend/js/${name}`, 'defines its own initials rule; call HYT_CARD_IDENTITY instead');
    }
}

/* ── every page that draws a card loads the module first ──────────────────── */

const pages = [
    path.join(ROOT, 'frontend', 'index.html'),
    ...fs.readdirSync(path.join(ROOT, 'frontend', 'pages')).filter((f) => f.endsWith('.html'))
        .map((f) => path.join(ROOT, 'frontend', 'pages', f))
];
for (const page of pages) {
    const text = fs.readFileSync(page, 'utf8');
    const needs = /js\/(catalog-store|jobs)\.js/.test(text);
    if (!needs) continue;
    const at = text.search(/js\/(catalog-store|jobs)\.js/);
    const module = text.indexOf('card-identity.js');
    const rel = path.relative(ROOT, page).split(path.sep).join('/');
    if (module < 0) fail('pages', rel, 'loads a card renderer without frontend/js/card-identity.js');
    else if (module > at) fail('pages', rel, 'loads card-identity.js after the renderer that asks it');
}

/* ── the cover pass asks before it draws ──────────────────────────────────── */

const store = fs.readFileSync(path.join(JS_DIR, 'catalog-store.js'), 'utf8');
const glyphSites = store.match(/hyt-clean-cover-glyph/g) || [];
const gated = store.match(/coverPassDraws\(/g) || [];
/* Two injected sites and the one definition: a site that stops asking is a site that can draw a
   second set of initials over the card's own band. */
if (glyphSites.length && gated.length < 2) {
    fail('pass', 'frontend/js/catalog-store.js', 'a cover band is dressed without asking coverPassDraws');
}

/* ── report ───────────────────────────────────────────────────────────────── */

if (asJson) {
    process.stdout.write(JSON.stringify({ ok: failures.length === 0, failures }, null, 2) + '\n');
} else if (failures.length) {
    console.error('card identity: ' + failures.length + ' problem' + (failures.length === 1 ? '' : 's'));
    for (const f of failures) console.error(`  ${f.rule.padEnd(6)} ${f.where}: ${f.detail}`);
} else {
    console.log('card identity: one module, one mark per card, every page loads it first');
}
process.exit(failures.length ? 1 : 0);
