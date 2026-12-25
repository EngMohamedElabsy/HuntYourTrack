'use strict';
/*
 * One copy of the helpers every page used to carry its own.
 *
 * Counted on 219818a: apiBase() in ten files with eight rules, escapeHtml() in six with four
 * parameter names, 'hyt_token' typed in 23 files. frontend/js/shared-core.js is the one copy, and
 * this test is what keeps it the one copy: a tenth definition fails here rather than being found by
 * reading the tree a year later.
 *
 * The allowlists are the debt, in the manner of scripts/ci/style-guard.js: every entry names the
 * file and the reason it still has its own, and an entry for a file that no longer defines one
 * fails too, so the list can only shrink. apiBase's remaining decisions are written out in
 * docs/reference/api-base.md.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'frontend', 'js');
const CORE = 'shared-core.js';

/* The files that still define their own apiBase, and what each one decided. */
const OWN_API_BASE = {
  'achievements.js': 'the same rule as HYT_CORE.apiBase; converts with the pages that load it',
  'admin-accounts.js': 'the same rule as HYT_CORE.apiBase; converts with the admin pages',
  'admin-pipeline.js': 'returns an empty base on file:// rather than /api/v1, so the console reads the shipped report instead of asking a server that is not there',
  'admin-ingestion-routes.js': 'returns an empty base when the page carries no API config, so isLive() is false and the two ingestion tables read the shipped report instead of asking a server that is not there - the same shape as admin-pipeline.js',
  'catalog-store.js': 're-derives the base from ?api= and the stored override without the sanitiser api-config.js applies; the load-bearing one, see docs/reference/api-base.md',
  'course-skills.js': 'returns an empty base when no server answers, so its caller fetches the same origin',
  'roadmap-graph.js': 'returns an empty base unless HYT_API_BASE is a string, so its caller fetches the same origin',
};

/* The files that still define their own escapeHtml. */
const OWN_ESCAPE_HTML = {
  'admin-accounts.js': 'escapes the same four characters but treats 0 and false as empty; converts with the admin pages',
  'catalog-store.js': 'identical to HYT_CORE.escapeHtml; converts with the pages that load it',
  'components.js': 'escapeHtmlText also escapes the apostrophe, which is a decision about where the string is printed',
  'course-skills.js': 'escapes the same four characters but treats 0 and false as empty; converts with the pages that load it',
  'shared-shell.js': 'identical to HYT_CORE.escapeHtml; converts with the workspace pages',
  'workspace-dock.js': 'identical to HYT_CORE.escapeHtml; converts with the workspace pages',
};

const jsFiles = fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js')).sort();
const read = (f) => fs.readFileSync(path.join(JS_DIR, f), 'utf8');

function pages() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'assets', 'data'].includes(entry.name)) continue;
        walk(p);
      } else if (entry.name.endsWith('.html')) out.push(p);
    }
  };
  walk(path.join(ROOT, 'frontend'));
  return out;
}

test('apiBase is defined once, and every remaining definition is declared', () => {
  assert.ok(/function\s+apiBase\s*\(/.test(read(CORE)), `${CORE} is where apiBase lives`);
  const defining = jsFiles.filter((f) => f !== CORE && /function\s+apiBase\s*\(/.test(read(f)));
  const undeclared = defining.filter((f) => !(f in OWN_API_BASE));
  assert.deepStrictEqual(undeclared, [], 'call HYT_CORE.apiBase() instead of defining a local copy');
  const stale = Object.keys(OWN_API_BASE).filter((f) => !defining.includes(f));
  assert.deepStrictEqual(stale, [], 'these no longer define apiBase, so remove them from the allowlist');
});

test('escapeHtml is defined once, and every remaining definition is declared', () => {
  assert.ok(/function\s+escapeHtml\s*\(/.test(read(CORE)), `${CORE} is where escapeHtml lives`);
  const defining = jsFiles.filter((f) => f !== CORE && /function\s+escapeHtml\w*\s*\(/.test(read(f)));
  const undeclared = defining.filter((f) => !(f in OWN_ESCAPE_HTML));
  assert.deepStrictEqual(undeclared, [], 'call HYT_CORE.escapeHtml() instead of defining a local copy');
  const stale = Object.keys(OWN_ESCAPE_HTML).filter((f) => !defining.includes(f));
  assert.deepStrictEqual(stale, [], 'these no longer define escapeHtml, so remove them from the allowlist');
});

test('the module is the one place the storage keys are written', () => {
  const core = read(CORE);
  for (const key of ['hyt_token', 'hyt_session_user', 'hyt_user', 'hyt_mock_user', 'hyt_theme', 'hyt_ui_prefs_v1']) {
    assert.ok(core.includes(`'${key}'`), `${CORE} should name ${key}`);
  }
});

test('a page that loads a file using HYT_CORE loads shared-core.js first', () => {
  const users = jsFiles.filter((f) => f !== CORE && /HYT_CORE\./.test(read(f)));
  assert.ok(users.length > 0, 'expected at least one file to use HYT_CORE');
  const broken = [];
  for (const page of pages()) {
    const html = fs.readFileSync(page, 'utf8');
    const order = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => path.basename(m[1]));
    const coreAt = order.indexOf(CORE);
    for (const user of users) {
      const at = order.indexOf(user);
      if (at < 0) continue;
      if (coreAt < 0 || coreAt > at) broken.push(`${path.relative(ROOT, page)} loads ${user} without ${CORE} before it`);
    }
  }
  assert.deepStrictEqual(broken, []);
});
