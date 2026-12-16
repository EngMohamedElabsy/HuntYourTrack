'use strict';
/**
 * The Mermaid cut is the ERD, split by package, and the README's counts are the cut's counts.
 *
 *   node --test --test-force-exit tests/mermaid-erd-current.test.js
 *
 * docs/architecture/mermaid/*.md is cut from docs/architecture/erd.puml by
 * docs/architecture/tools/make-mermaid-erd.py, and the README beside them lists each domain with its
 * table count. Both went stale the moment the ERD was fixed in 138370c9 - the files still showed
 * `app_users` as a table with no `accounts`, and the README still said fourteen tables in two domains
 * that had lost entities to the views package. Nothing checked it, so nothing noticed.
 *
 * This does not re-render the files; it holds them to the drawing they claim to be cut from, which is
 * the property that broke.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ARCH = path.join(ROOT, 'docs', 'architecture');
const ERD = fs.readFileSync(path.join(ARCH, 'erd.puml'), 'utf8');
const README = fs.readFileSync(path.join(ARCH, 'mermaid', 'README.md'), 'utf8');

/** Every package in erd.puml with the entities it declares, in drawing order. */
function packages() {
  const out = [];
  let current = null;
  for (const line of ERD.split('\n')) {
    const head = line.match(/^package "([^"]+)" \{/);
    if (head) { current = { name: head[1], entities: [] }; out.push(current); continue; }
    const entity = line.match(/^\s+entity "([^"]+)" as (\w+)/);
    if (entity && current) current.entities.push(entity[2]);
  }
  return out;
}

/** The README's table: domain, count, file. */
function rows() {
  return README.split('\n')
    .map((line) => line.match(/^\| ([^|]+?) \| (\d+)(?: views)? \| \[([^\]]+)\]\(([^)]+)\) \|$/))
    .filter(Boolean)
    .map((m) => ({ domain: m[1], count: Number(m[2]), label: m[3], file: m[4] }));
}

test('every package in the drawing has a row, with the count the drawing has', () => {
  const drawn = packages();
  const listed = rows();
  assert.equal(drawn.length, listed.length, `the drawing has ${drawn.length} packages, the README lists ${listed.length}`);
  for (const pack of drawn) {
    const row = listed.find((r) => r.domain === pack.name);
    assert.ok(row, `no README row for the package "${pack.name}"`);
    assert.equal(row.count, pack.entities.length,
      `"${pack.name}" holds ${pack.entities.length} entities in erd.puml and the README says ${row.count}`);
  }
});

test('every row points at a file that exists and carries its package', () => {
  const drawn = packages();
  for (const row of rows()) {
    const file = path.join(ARCH, 'mermaid', row.file);
    assert.ok(fs.existsSync(file), `${row.file} is listed but missing`);
    const text = fs.readFileSync(file, 'utf8');
    const pack = drawn.find((p) => p.name === row.domain);
    assert.ok(pack, `the README row "${row.domain}" is not a package in erd.puml`);
    const first = pack.entities[0];
    assert.ok(text.includes(first), `${row.file} does not carry ${first}, the first entity of its package`);
  }
});

test('the files that are not in the README are not left behind', () => {
  const listed = new Set(rows().map((r) => r.file));
  for (const name of fs.readdirSync(path.join(ARCH, 'mermaid'))) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    assert.ok(listed.has(name), `${name} exists and no README row names it`);
  }
});

test('the introduction counts the diagrams the README lists', () => {
  const count = rows().length;
  const words = { 7: 'Seven', 8: 'Eight', 9: 'Nine' };
  assert.match(README, new RegExp(`^${words[count] || count} ER diagrams`, 'm'),
    `the introduction should say ${words[count] || count}, since the table lists ${count}`);
});
