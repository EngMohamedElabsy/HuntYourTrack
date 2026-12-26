'use strict';
/**
 * The Arabic-language catalogue is a catalogue, not a footnote.
 *
 *   node --test tests/arabic-catalogue.test.js      (and `npm test` runs it)
 *
 * frontend/data/courses-arabic.json holds 1,757 rows collected in Arabic, and they are kept out of
 * the English catalogue on purpose: that pool would otherwise carry a second list of every subject
 * in another language. That decision is about the default pool. It was never a decision that nobody
 * could see them, and for a while nobody could: no page listed them, search never returned one, the
 * API had no row for one, and details.html answered "that record is not in the catalog".
 *
 * So the site gains exactly one way in - courses.html?catalog=ar, with ?edition=ar kept as an alias
 * for links shared under the old word - and this test pins the things that keep it honest:
 *   1. the default pool does not change by a row: the catalogue plus the hand-added rows, and the
 *      Arabic loader is only reached from the ?catalog=ar branch;
 *   2. that view states its own count and its own meaning, and names the catalogue's figure as a
 *      thing its rows are not counted in;
 *   3. the home strip's Arabic figure is a link to that view - a count a reader cannot click is a
 *      promise the site does not keep;
 *   4. the admin console's Catalog panel holds both catalogues, because a panel that lists every
 *      published row and leaves 1,757 of them out is printing a false count.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));

test('the Arabic catalogue is its own list, and counts.json says so in the same arithmetic', () => {
  const catalogue = json('frontend/data/courses-catalog.json');
  const arabic = json('frontend/data/courses-arabic.json');
  const counts = json('frontend/data/counts.json');
  assert.ok(arabic.every((row) => row.compact === true), 'every Arabic row is a compact row');
  const catalogueIds = new Set(catalogue.map((row) => String(row.id)));
  assert.strictEqual(arabic.filter((row) => catalogueIds.has(String(row.id))).length, 0, 'no Arabic row is also a catalogue row');
  assert.strictEqual(counts.localisations, arabic.length, "counts.json's localisations key is this file's length");
  /* The file used to carry the two lists' total as a third key. It is gone: the two lists are the
     facts, and the only thing that ever needed their total - the map's check that it drew every
     row - works it out from them where it draws. A stored total can only disagree with its parts. */
  assert.ok(!('coursesAcrossCatalogues' in counts),
    'counts.json carries a stored total of the two catalogues again; the map works that out from the two lists');
  /* The key used to be named for a property of a row - "courses with localisations" - while holding
     the sum of two separate catalogues. Nothing may put that reading back: the name is the only
     thing stopping a reader from adding the Arabic catalogue to a count of rows that have one. */
  assert.ok(!('coursesWithLocalisations' in counts),
    'counts.json carries the old key name again, which reads as one set of rows rather than two');
});

test('the default pool is the catalogue plus the hand-added rows, and nothing else', () => {
  const store = read('frontend/js/catalog-store.js');
  assert.match(store, /loadArabicCatalogue/, 'the store exposes the Arabic catalogue loader');
  assert.match(store, /catalogueView\(\)/, 'the store says which list it is holding');
  // the default build path must not reach the Arabic loader
  const defaultPath = store.slice(store.indexOf('_coursesCache = handAddedCourses.length'), store.indexOf('_catalogueLoaded = true;'));
  assert.ok(!/loadArabicCatalogue/.test(defaultPath), 'the default pool never becomes the Arabic catalogue');
  const page = read('frontend/pages/courses.html');
  const branch = page.slice(page.indexOf("if (arabicView === 'ar')"), page.indexOf('} else {', page.indexOf("if (arabicView === 'ar')")));
  assert.match(branch, /loadArabicCatalogue\('ar'\)/, "the page loads the Arabic catalogue only in the ?catalog=ar branch");
});

test('the Arabic view states its own count and its own meaning', () => {
  const page = read('frontend/pages/courses.html');
  assert.match(page, /countOf\(total, 'Arabic-language course', 'Arabic-language courses'\)/, 'the count line names the list it counts');
  assert.match(page, /not counted in/, "the line says the Arabic rows are not counted in the catalogue's figure");
  assert.match(page, /href="courses\.html"/, 'the view offers the way back to the catalogue');
  // a card here opens the provider, not a details page that does not exist
  assert.match(page, /Each card opens the provider/, 'the subtitle stops promising a details page');
});

/* The reader asked for controls instead of paragraphs, so the sentences that explained this list
 * to itself are gone. What stays is one line per fact a reader cannot get from the screen: where
 * the rows come from, and that the thin card is the shape of the data. */
test('the Arabic view says what its rows hold in one line, and explains nothing it does not have to', () => {
  const page = read('frontend/pages/courses.html');
  /* The rows carry nine fields and nothing else: id, title, provider, platform, language, compact,
     enrollmentUrl, source and verifiedAt. No description, level, duration, discipline or region.
     The thinner card is the honest shape of that data, so one line says what a row carries. */
  assert.match(page, /a row carries a title, provider, language, the day it was checked and a link/i,
    'the page says in one line what a row in this list carries');
  assert.doesNotMatch(page, /courses-arabic-rows-note/,
    'a separate note about what a row carries is back: the snapshot line carries it');
  assert.doesNotMatch(page, /courses-arabic-filter-note/,
    'the paragraph explaining the four missing facets is back');
  assert.doesNotMatch(page, /Discipline, sub-track, region and language are not filters on this list/,
    'the explanation of the missing facets is back');
  assert.doesNotMatch(page, /The fuller description is on that page/,
    'the long note about what the row does not carry is back');
  assert.doesNotMatch(page, /These are not translations of catalogue rows/,
    'a third sentence about what this list is came back: the subtitle and the count line say it');
  /* The controls that can narrow this list are the answer to a facet that is absent: the search
     box, and the provider select, which is the only one of the rail's facets that holds more than
     one bucket here. */
  assert.match(page, /id="courses-q"/, 'the list has no search box');
  assert.match(page, /id="filter-provider"/, 'the list has no provider filter');
  assert.match(page, /'filter-discipline', 'filter-subtrack', 'filter-region', 'filter-language'/,
    'the facets that would hold one bucket are still hidden in this view');
  /* And the date above the list is the list's own. counts.json's `generated` is the English
     catalogue's harvest run (2026-12-11) while these rows were last checked on 2026-12-07, so
     printing that date here dated 1,757 rows by another list's run. The page derives the most
     recent verifiedAt across the rows it loaded instead, which cannot drift. */
  assert.match(page, /CATALOGUE_SNAPSHOT = 'Snapshot, '/, 'the Arabic view dates the snapshot from its own rows');
  assert.match(page, /it means the course was found, not that it is open/, 'the sentence says what a row means');
  assert.ok(/row\.verifiedAt/.test(page), 'and derives it from the rows the page loads');
  assert.ok(!/courses-snapshot-note/.test(page),
    'the sentence is the count\'s title now, not a line under the heading');
  /* The English catalogue dates itself from counts.json, and the Arabic list must not borrow that
     day: the read that sets it returns before the fetch when the URL says this is the Arabic view. */
  const arGuard = page.indexOf("get('catalog') === 'ar'");
  const countsRead = page.indexOf("fetch('../data/counts.json')");
  assert.ok(arGuard !== -1 && countsRead !== -1 && arGuard < countsRead && countsRead - arGuard < 500,
    'the English harvest date is not written over the Arabic list');
  // the per-card date is the same fact at row level, and stays as it was
  assert.match(read('frontend/js/catalog-store.js'), /return `Verified /, 'the card still names the day the row was checked');
});

test('the Arabic catalogue is never called an edition, a localisation or a translation', () => {
  // the wrong word is what let 1,757 rows from Almentor, Edraak and Rwaq sit behind a count nobody
  // could click, and it survived in the admin console after the public pages were fixed. The rows
  // are not translations: 1,731 of them come from providers the English catalogue does not carry at
  // all. So the word goes, on every surface a reader or an admin can see, and it stays gone.
  const surfaces = [
    'frontend/pages/courses.html', 'frontend/js/catalog-store.js', 'frontend/js/galaxy.js',
    'frontend/index.html', 'frontend/pages/admin.html', 'README.md'
  ];
  const offenders = [];
  for (const file of surfaces) {
    // the JSON key names keep their spelling (`localisations`, `coursesAcrossCatalogues`) because
    // five readers and the export share them; what is forbidden is the word used to describe rows
    const text = read(file)
      .replace(/coursesAcrossCatalogues/g, '')
      .replace(/localisations/g, '')
      /* `?edition=ar` is the old query parameter, kept as an alias so a link shared before the word
         changed still opens the list; it is a URL, not a description of the rows. */
      .replace(/\?edition=ar/g, '')
      .replace(/'edition'/g, '');
    for (const pattern of [/Arabic editions/i, /Arabic localizations?/i, /Arabic localisations?/i, /localisation/i, /\beditions?\b/i]) {
      if (pattern.test(text)) offenders.push(`${file} still says ${pattern}`);
    }
  }
  assert.deepStrictEqual(offenders, [], 'the Arabic catalogue is still described as editions or localisations:\n' + offenders.join('\n'));
});

test('the admin Catalog panel holds both catalogues, so its total counts every published row', () => {
  /* The panel's comment claimed the Arabic rows were in the table while the pool it read had never
     held one of them: syncCatalog() builds the English catalogue and the hand-added rows, and the
     Arabic list only entered the store through the ?catalog=ar loader, which the console never
     called. The table therefore printed a total with 1,757 published rows missing. */
  const admin = read('frontend/pages/admin.html');
  const store = read('frontend/js/catalog-store.js');
  assert.match(store, /function includeArabicCatalogue\(\)/, 'the store can merge the Arabic catalogue into the pool in hand');
  assert.ok(/await window\.HYT_CATALOG\.includeArabicCatalogue\(\)/.test(admin), 'the console merges it before the Catalog panel renders');
  const panel = admin.slice(admin.indexOf('async function renderAdminCatalogTable'), admin.indexOf('function toggleCatalogModeration'));
  assert.match(panel, /const isArabicRow = \(c\) => !!\(c && c\.compact === true\)/, 'the panel still recognises an Arabic row');
  assert.match(panel, /nArabic\) parts\.push/, 'and prints the Arabic rows as their own part of the total');
  assert.match(panel, /providerOnly \? item\.enrollUrl : detailsHref/,
    "an Arabic row opens the provider's page, because it has no details page on this site");
});

test('the empty-faculty bucket says what it holds', () => {
  const page = read('frontend/pages/courses.html');
  assert.ok(/'No faculty recorded'/.test(page), "the bucket is labelled for what it counts");
  assert.ok(!/Arabic editions or no faculty/.test(page), 'and no longer claims to hold the Arabic catalogue, which is not in its pool');
});

test('the home strip makes the Arabic figure a link', () => {
  const home = read('frontend/index.html');
  /* The tag is read as a tag, not as one exact string: db8e38280 put id="home-arabic-figure" on this
     <b> and the exact form stopped matching a link that was there all along, which read as a red in
     a file nobody owned. An attribute added or taken off the figure is not a change to whether the
     figure is a link, so the match tolerates the attributes and keeps its grip on the parts that
     matter: the href, the figure inside the anchor, and the words after it. */
  assert.ok(/<a href="pages\/courses\.html\?catalog=ar"[^>]*>[^<]*<b[^>]*data-count="arabic"[^>]*>&mdash;<\/b> Arabic-language courses<\/a>/.test(home), 'the 1,757 on the home strip is the way in, not a number with nothing behind it');
});

test('a search that meets Arabic says where the Arabic catalogue is', () => {
  /* The topbar search reads the English catalogue and the hand-added rows. A reader typing Arabic
     was answered with an unrelated row whose title happens to carry an Arabic line, and no way to
     reach the 1,757. The fix is one row under the results, on two deterministic triggers: the query
     carries Arabic script, or nothing matched at all. The dropdown never loads the Arabic file. */
  const store = read('frontend/js/catalog-store.js');
  assert.match(store, /const ARABIC_SCRIPT = \/\[/, 'the store has one rule for "this query is Arabic"');
  const dropdown = store.slice(store.indexOf('const renderDropdown = (rawVal)'), store.indexOf("input.addEventListener('focus'"));
  assert.ok(dropdown.length > 500, 'the dropdown renderer is where this test looks for it');
  assert.match(dropdown, /ARABIC_SCRIPT\.test\(q\)/, 'Arabic script in the query is the first trigger');
  assert.match(dropdown, /const matchedNothing = courseRes\.items\.length === 0 && oppRes\.items\.length === 0/, 'nothing matched in this catalogue is the second');
  assert.match(dropdown, /if \(wantsArabic \|\| matchedNothing\)/, 'both triggers draw the same one row');
  assert.match(dropdown, /hyt-sd-arabic-catalogue[\s\S]*?courses\.html\?catalog=ar/, 'and the row links to the Arabic catalogue');
  assert.match(dropdown, /data-arabic-total/, "the row's count is filled from counts.json rather than typed into the markup");
  assert.ok(!/loadArabicCompactCourses/.test(dropdown), 'a keystroke never loads the 790 KB Arabic file');
});

test('a compact card paints the provider image and keeps its plate as the failure state', () => {
  /* The row carries the picture the provider publishes for the course, and the tile paints it from
     that URL - the image is fetched by the reader's browser from the provider's server, and no copy
     of it is stored in this repository. The initials plate is drawn first and is what a card shows
     when the request fails, so the failure state is a designed tile and not a hole in the grid. */
  const store = read('frontend/js/catalog-store.js');
  const start = store.indexOf('function renderCompactCard');
  const compact = store.slice(start, store.indexOf('function renderUnifiedCard', start));
  assert.ok(start > 0 && compact.length > 0, 'the compact card renderer is where this test looks for it');
  assert.match(compact, /let compactThumb = String\(item\.thumbnail \|\| ''\)\.trim\(\);/, "the tile reads the row's own image URL");
  assert.match(compact, /<span class="hyt-compact-mono">/, 'the initials plate is still drawn under the image');
  assert.match(compact, /<img src="\$\{escapeHtml\(compactThumb\)\}"/, 'and the image is the plate\'s cover when it loads');
  assert.match(compact, /onerror="this\.remove\(\);"/, 'a refused or blocked request removes the image and leaves the plate');
  assert.match(compact, /loading="lazy"/, 'a long grid does not fetch every tile at once');
  // nothing is downloaded, cached or inlined: the only src this renderer can produce is the row's
  // own URL, so there is no local copy to serve and nothing to keep in sync
  assert.ok(!/data:image|base64/.test(compact), 'the tile never inlines or embeds an image');
});
