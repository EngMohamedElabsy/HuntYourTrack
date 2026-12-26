'use strict';
/*
 * A drop that prints a count is a drop nobody can act on.
 *
 * On 24 December the catalogue lost 23 rows between the copy on main and the tree a run built. Two
 * paths in the pipeline can take a row away and only one of them said anything: the writer's fold,
 * which names its groups, and the link check's prune, which printed "4 row(s) dropped" and nothing
 * else. The four could not be identified without diffing two catalogues by hand.
 *
 * The rule this test holds: a pass that takes rows out of the catalogue names each one with its id,
 * its provider and its title, because the row being taken is the last place those exist.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'ingestion', 'reverse-api-ingestion.js'), 'utf8');

test('the link check prune names every row it drops, with provider and title', () => {
  const at = SRC.indexOf('the course link check recorded the URL as 404');
  assert.ok(at > 0, 'the prune line is still in the harvest');
  const around = SRC.slice(Math.max(0, at - 1200), at + 200);
  assert.match(around, /const named = existingCatalogue\.filter\(dead\)/, 'the prune collects the rows it is dropping');
  assert.match(around, /\[\$\{c\.provider/, 'and names the provider, not only the id');
  assert.match(around, /\$\{String\(c\.title/, 'and the title');
  assert.ok(!/prunedDead > 0\) console\.log\(`\[Catalog\] \$\{prunedDead\} row\(s\) dropped: the course link check recorded the URL as 404\.`\)/.test(SRC),
    'a bare count is what left four rows unidentifiable on 24 December');
});
