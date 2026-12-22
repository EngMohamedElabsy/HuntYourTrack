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
 * here in the same commit - the check refuses a list that names a page already converted. */
const STILL_TO_CONVERT = [
  'index.html',
  'courses.html',
  'details.html',
  'internships.html',
  'jobs.html',
  'provider.html',
  'providers.html',
];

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

  if (ownNav && !listed) {
    fail('copy', page.name, 'carries its own <nav class="landing-nav">; the bar lives in frontend/js/site-bar.js');
  }
  if (ownNav && listed && mounts) {
    fail('double', page.name, 'mounts the shared bar and keeps its own nav; a page has one bar');
  }
  if (!ownNav && listed) {
    fail('stale', page.name, 'no longer carries its own nav, so remove it from STILL_TO_CONVERT');
  }
  if (mounts && !loads) {
    fail('mount', page.name, 'calls HYT_SITE_BAR.mount but does not load ../js/site-bar.js');
  }
  if (loads && !mounts) {
    fail('mount', page.name, 'loads site-bar.js but never mounts it; the strip stays empty');
  }
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ failures, still_to_convert: STILL_TO_CONVERT }, null, 2));
} else if (failures.length) {
  for (const f of failures) console.error(`✗ ${f.rule} ${f.where}: ${f.detail}`);
  console.error(`\n${failures.length} site-bar failure(s).`);
} else {
  console.log('✓ One bar: no page keeps a copy, every mount has its script, every script has its mount.');
}

process.exit(failures.length ? 1 : 0);
