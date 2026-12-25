'use strict';
/*
 * One console, one place for each destination.
 *
 * The owner's rule of 23 December, in his words: "we'll have pipeline, data pipeline, beside it
 * testing, so the results show right away and it is ordered and organized", and, for the rest of
 * the console, the same rule - a destination appears once, and related pages sit as one ordered
 * bar instead of separate destinations.
 *
 * The console drew its navigation twice: js/dock-model.js listed the destinations and the group
 * each one belonged to, and js/admin-groups.js listed the groups and the pages in each one. The
 * two disagreed, which is how the same page was Platform in its bar and Catalog in the dock, and
 * how the Pipeline section came to be offered twice - once as a chip in the Overview's bar and once
 * as a dock tile.
 *
 * These assertions read both lists and hold them to the one rule: every destination appears once,
 * in one group, and the two files name that group the same way. Testing is a page of the Pipeline
 * group and not a dock destination of its own.
 *
 * Run: node --test tests/admin-console-one-place.test.js
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

/** The literal starting at the first '[' at or after `from`, by bracket depth. */
function arrayLiteralAt(source, from) {
  const start = source.indexOf('[', from);
  assert.ok(start !== -1, 'no array literal found after ' + from);
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    const c = source[i];
    if (c === '[') depth += 1;
    else if (c === ']') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced array literal');
}

function barGroups() {
  const source = fs.readFileSync(path.join(ROOT, 'frontend/js/admin-groups.js'), 'utf8');
  const literal = arrayLiteralAt(source, source.indexOf('var GROUPS ='));
  return new Function('return ' + literal)();
}

function dockItems() {
  const source = fs.readFileSync(path.join(ROOT, 'frontend/js/dock-model.js'), 'utf8');
  const at = source.indexOf('admin:', source.indexOf('var ROLES'));
  const literal = arrayLiteralAt(source, at);
  return new Function('return ' + literal)();
}

test('the Overview bar does not offer the Pipeline page: the dock is the one route to it', () => {
  const platform = barGroups().find((g) => g.key === 'platform');
  const ids = platform.pages.map((p) => p.id);
  assert.ok(!ids.includes('pipeline'), 'the platform bar still carries a Pipeline chip');
  assert.deepStrictEqual(ids, ['overview', 'attention', 'charts']);
});

test('Testing is a page of the Pipeline group, directly after the pipeline itself', () => {
  const groups = barGroups();
  const pipeline = groups.find((g) => g.key === 'pipeline');
  assert.ok(pipeline, 'no pipeline group');
  /* The group carries four pages, and it grew from two on 25 December: the two tables of how data
     gets in (Reverse API Engineering and Web Scraping) sit beside the run they belong to, because a
     reader asking "did last night work" and "does this source answer now" is asking one question
     twice - admin-groups.js says so where they are listed. This case used to pin the group to
     ['pipeline','test'], which was true before those two landed and then failed on a page that was
     right. What it asserts now is the rule instead of a length: Testing sits immediately after the
     pipeline, the group names no page twice, and every page it names is a section the console
     ships - so a fifth page cannot be added without one, and a page cannot go missing. */
  const ids = pipeline.pages.map((p) => p.id);
  assert.strictEqual(new Set(ids).size, ids.length, 'a page is listed twice in the Pipeline bar');
  assert.ok(ids.includes('pipeline'), 'the pipeline itself is not in its own bar');
  assert.strictEqual(ids.indexOf('test'), ids.indexOf('pipeline') + 1,
    'Testing is not directly after Data Pipeline in the bar: ' + ids.join(', '));
  assert.deepStrictEqual(pipeline.pages.slice(0, 2).map((p) => p.label), ['Data Pipeline', 'Testing']);
  assert.strictEqual(pipeline.label, 'Pipeline');
  const html = fs.readFileSync(path.join(ROOT, 'frontend/pages/admin.html'), 'utf8');
  const missing = ids.filter((id) => html.indexOf('data-ws-section="' + id + '"') === -1);
  assert.deepStrictEqual(missing, [], 'a page of the Pipeline bar has no section on the console: ' + missing.join(', '));
});

test('Testing is not a destination of its own in the dock any more', () => {
  const ids = dockItems().map((i) => i.id);
  assert.ok(!ids.includes('test'), 'the dock still lists a Tests tile');
  assert.ok(ids.includes('pipeline'), 'the pipeline lost its dock tile as well');
});

test('every console destination appears in exactly one group', () => {
  const seen = new Map();
  barGroups().forEach((g) => g.pages.forEach((p) => {
    assert.ok(!seen.has(p.id), p.id + ' is in ' + seen.get(p.id) + ' and ' + g.key);
    seen.set(p.id, g.key);
  }));
});

test('the dock files each destination under the group whose bar carries it', () => {
  const groups = barGroups();
  const byId = new Map();
  groups.forEach((g) => g.pages.forEach((p) => byId.set(p.id, g.label)));
  const items = dockItems();
  items.forEach((item, i) => {
    if (!byId.has(item.id)) return; /* a dock-only page: Health has no bar of its own */
    /* The dock's first destination leads it and carries no heading above it. Every other one is
       filed, and it is filed under the name its bar prints. */
    if (!item.group) {
      assert.strictEqual(i, 0, item.id + ' has no group in the dock and does not lead it');
      return;
    }
    assert.strictEqual(item.group, byId.get(item.id),
      item.id + ' is "' + item.group + '" in the dock and "' + byId.get(item.id) + '" in its bar');
  });
});

test('the dock-only pages are filed under a group the bars also use', () => {
  const labels = new Set(barGroups().map((g) => g.label));
  for (const item of dockItems()) {
    if (!item.group) continue;
    assert.ok(labels.has(item.group), item.id + ' is filed under "' + item.group + '", which no bar uses');
  }
});
