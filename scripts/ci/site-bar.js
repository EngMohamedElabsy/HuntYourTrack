#!/usr/bin/env node
/**
 * One bar for the public pages.
 *
 * The top bar was copied into eight pages, so every change to it was eight edits and
 * every miss was one page quietly drifting from the rest. frontend/js/site-bar.js is now
 * the only place the bar is written, and this check is what keeps it that way.
 *
 * It fails on:
 *   copy      - a page that still carries its own `<nav class="landing-nav">`, unless it is
 *               named in STILL_TO_CONVERT below (named debt, same shape as the card-identity
 *               guard's MAY_DEFINE: the list may only shrink, and a page that converts must
 *               be removed from it in the same change)
 *   stale     - an allowlisted page that no longer carries its own nav: the list is lying
 *   mount     - a page that mounts the bar without loading site-bar.js, or loads it without
 *               mounting it (a blank strip where the bar should be)
 *   twice     - a page that mounts the bar more than once, or carries more than one #hyt-sitebar
 *               host. The pairing check below passes two mounts and one script, which is how
 *               courses.html, internships.html and jobs.html carried a second mount for months:
 *               the property is one mount per host, not one script per mount.
 *   double    - a page that both mounts the bar and keeps its own nav
 *
 * Usage: node scripts/ci/site-bar.js [--json]
 */
'use strict';

const fs = require('fs');
const path = require('path');

const PAGES_DIR = path.join(__dirname, '..', '..', 'frontend', 'pages');
const INDEX = path.join(__dirname, '..', '..', 'frontend', 'index.html');

/* Pages still carrying their own copy of the bar. Converting a page means deleting its line
 * here in the same commit - the check refuses a list that names a page already converted.
 * Empty: every content page has converted. */
const STILL_TO_CONVERT = [];

/* Pages that keep their own bar on purpose, with the reason. The landing page's bar is not the
 * same bar: it carries a Roadmap link the content pages do not have, and a separate mobile bar
 * with its own theme button and auth slot. Rendering the shared markup there would quietly drop
 * both, so it keeps its copy - named here rather than left to drift. A page on this list must
 * still carry its own nav and must not also mount the module. */
const KEEPS_ITS_OWN = {
  'index.html': {
    why: 'landing bar: Roadmap link and a separate mobile bar',
    /* The links that page's bar must carry, in order. An exception nobody checks is how jobs.html
     * lost its Home link without a single red run: nothing was asserting what the nav contained.
     * This asserts it for the one page that keeps its own copy. */
    links: [
      'index.html',
      'pages/courses.html',
      'pages/internships.html',
      'pages/jobs.html',
      'pages/roadmap.html',
      'pages/providers.html',
    ],
  },
};

const OWN_NAV = /<nav[^>]*class="[^"]*\blanding-nav\b[^"]*"/;
const LOADS_BAR = /<script[^>]+src="[^"]*site-bar\.js"/;
const MOUNTS_BAR = /HYT_SITE_BAR\s*&&\s*window\.HYT_SITE_BAR\.mount|window\.HYT_SITE_BAR\.mount|HYT_SITE_BAR\.mount\(/;

const failures = [];
function fail(rule, where, detail) {
  failures.push({ rule, where, detail });
}

function pages() {
  const out = [];
  for (const name of fs.readdirSync(PAGES_DIR).sort()) {
    if (name.endsWith('.html')) out.push({ name, file: path.join(PAGES_DIR, name) });
  }
  if (fs.existsSync(INDEX)) out.push({ name: 'index.html', file: INDEX });
  return out;
}

for (const page of pages()) {
  const src = fs.readFileSync(page.file, 'utf8');
  const ownNav = OWN_NAV.test(src);
  const loads = LOADS_BAR.test(src);
  const mounts = MOUNTS_BAR.test(src);
  const listed = STILL_TO_CONVERT.includes(page.name);

  const excepted = Object.prototype.hasOwnProperty.call(KEEPS_ITS_OWN, page.name);
  if (ownNav && excepted && mounts) {
    fail('double', page.name, 'is listed as keeping its own bar and mounts the shared one too');
  }
  if (!ownNav && excepted) {
    fail('stale', page.name, 'is listed as keeping its own bar but no longer has one; remove the exception');
  }
  if (ownNav && excepted) {
    const want = KEEPS_ITS_OWN[page.name].links;
    const block = (src.match(/<nav[^>]*class="[^"]*\blanding-nav\b[^"]*"[\s\S]*?<\/nav>/) || [''])[0];
    const got = [];
    const re = /<a\s+href="([^"]+)"\s+class="nav-link[^"]*"/g;
    let m;
    while ((m = re.exec(block))) got.push(m[1]);
    const missing = want.filter((h) => got.indexOf(h) === -1);
    const extra = got.filter((h) => want.indexOf(h) === -1);
    if (missing.length) fail('nav-links', page.name, 'lost its link(s): ' + missing.join(', '));
    if (extra.length) fail('nav-links', page.name, 'grew link(s) nobody recorded: ' + extra.join(', '));
    if (!missing.length && !extra.length && got.join(' ') !== want.join(' ')) {
      fail('nav-links', page.name, 'links are out of order: found ' + got.join(', '));
    }
  }
  if (ownNav && !listed && !excepted) {
    fail('copy', page.name, 'carries its own <nav class="landing-nav">; the bar lives in frontend/js/site-bar.js');
  }
  if (ownNav && listed && mounts) {
    fail('double', page.name, 'mounts the shared bar and keeps its own nav; a page has one bar');
  }
  if (!ownNav && listed) {
    fail('stale', page.name, 'no longer carries its own nav, so remove it from STILL_TO_CONVERT');
  }
  /* The property is one mount per host. A second mount is not harmless: it re-renders the bar,
   * and it is how a page worked around a mount option the layout could not carry. The option
   * belongs in the page's layout config now, so a second mount is a failure with a way out. */
  const mountCalls = (src.match(/HYT_SITE_BAR\.mount\(/g) || []).length;
  const hosts = (src.match(/<div[^>]*id="hyt-sitebar"/g) || []).length;
  if (mountCalls > 1) {
    fail('twice', page.name, `mounts the bar ${mountCalls} times into #hyt-sitebar; a page mounts it once, and an option it needs goes in its layouts/config entry as barOptions`);
  }
  if (hosts > 1) {
    fail('twice', page.name, `carries ${hosts} #hyt-sitebar hosts; there is one bar and one host`);
  }
  if (mounts && hosts === 0) {
    fail('mount', page.name, 'mounts the bar but carries no #hyt-sitebar host for it to mount into');
  }
  if (mounts && !loads) {
    fail('mount', page.name, 'calls HYT_SITE_BAR.mount but does not load ../js/site-bar.js');
  }
  if (loads && !mounts) {
    fail('mount', page.name, 'loads site-bar.js but never mounts it; the strip stays empty');
  }
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ failures, still_to_convert: STILL_TO_CONVERT, keeps_its_own: Object.keys(KEEPS_ITS_OWN) }, null, 2));
} else if (failures.length) {
  for (const f of failures) console.error(`✗ ${f.rule} ${f.where}: ${f.detail}`);
  console.error(`\n${failures.length} site-bar failure(s).`);
} else {
  console.log('✓ One bar: no page keeps a copy, every mount has its script, every script has its mount.');
}

process.exit(failures.length ? 1 : 0);
