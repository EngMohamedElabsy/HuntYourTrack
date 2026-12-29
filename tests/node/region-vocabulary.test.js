'use strict';
/*
 * The region vocabulary is written twice: once in backend/lib/dataset-files.js, which decides what
 * country-courses.json may hold, and once in frontend/index.html, which decides what the landing
 * page's BY COUNTRY block may count. The page's copy carries a comment asking the two to agree, and
 * nothing checked it - so 'central asia' was a region in one and a country in the other, and the
 * seven courses it names were counted as a country on the front page.
 *
 * A comment is not a check. This reads both and compares them as sets, in either direction, so a
 * label added to one side and not the other fails here and names itself rather than leaving the next
 * person to diff two files by hand.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { worldRegions, isWorldRegion } = require('../../backend/lib/dataset-files');

const PAGE = path.join(__dirname, '..', '..', 'frontend', 'index.html');

/** the labels the landing page refuses to count as countries, lowercased, in file order */
function pageRegionLabels() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const block = html.match(/var REGION_LABELS = \{([\s\S]*?)\};/);
  assert.ok(block, 'frontend/index.html no longer declares REGION_LABELS: its BY COUNTRY block must say which labels it will not count as countries');
  const labels = [...block[1].matchAll(/'([^']+)'\s*:/g)].map((m) => m[1].trim().toLowerCase()).filter(Boolean);
  assert.ok(labels.length > 0, 'REGION_LABELS is declared in frontend/index.html but holds no labels');
  return labels;
}

test('the page and the module name the same regions of the world', () => {
  const module = worldRegions().map((label) => label.toLowerCase());
  const page = pageRegionLabels();
  const inModuleOnly = module.filter((label) => !page.includes(label));
  const inPageOnly = page.filter((label) => !module.includes(label));
  assert.deepStrictEqual(inModuleOnly, [],
    'backend/lib/dataset-files.js calls these regions and frontend/index.html does not, so the landing page counts their courses as a country: ' + inModuleOnly.join(', '));
  assert.deepStrictEqual(inPageOnly, [],
    'frontend/index.html calls these regions and backend/lib/dataset-files.js does not, so country-courses.json may hold them: ' + inPageOnly.join(', '));
});

test('every label the page refuses is one the module calls a region', () => {
  for (const label of pageRegionLabels()) {
    assert.strictEqual(isWorldRegion(label), true, label + " is in the page's REGION_LABELS but the module does not call it a region of the world");
  }
});
