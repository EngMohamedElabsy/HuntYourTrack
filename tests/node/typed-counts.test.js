'use strict';
/**
 * Counts: every number a page prints is read from the data, and its label says what it counts.
 *
 *   node --test tests/typed-counts.test.js
 *
 * Two faults put this here. The home page and the command palette carried a typed course count
 * from an earlier crawl, and the discipline map printed 131 under the word "sub-tracks" — a count
 * of the catalogue's own track groups, wearing the name of the hierarchy's 31 sub-track groups.
 * A number typed into copy cannot drift with the data, and a number wearing the wrong noun cannot
 * be checked by a reader.
 *
 * So: no literal number may sit in text a person reads next to a count noun, and the map's summary
 * strip may only print a count that comes from a file in the tree, with the label that source's kind
 * of fact carries. Adding a number to the strip means adding it to STRIP below with the field it is
 * read from and the file that field is counted out of.
 *
 * STRIP used to name only counts.json and tracks-hierarchy.json, because those were the two files
 * the strip read. The jobs level made it three: the map draws the rows of data/jobs-live.json, so
 * that is where its count comes from, and an entry that pointed anywhere else would be a figure on
 * the page whose source is not the thing it counts. Each entry names its own file, and where
 * counts.json carries the same figure the entry names that too, so the two cannot drift apart
 * without this test saying so.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
/* A posting the harvest marked stale is not a posting the site can show, so it is not one of the rows
   counts.json may promise; the same rule the export, the API and the employer page count by. */
const { livePostings } = require('../../frontend/js/posting-live.js');

const root = path.join(__dirname, '..', '..', 'frontend');

const NOUNS = [
  'courses', 'course', 'providers', 'provider', 'internships', 'internship',
  'tracks', 'track', 'sub-tracks', 'sub-track', 'track groups', 'track group',
  'disciplines', 'discipline', 'students', 'employers', 'postings', 'jobs',
  'countries', 'localisations', 'editions', 'guided projects',
];
const NOUN_RE = new RegExp('(\\d[\\d,]*)\\s+(' + NOUNS.join('|') + ')\\b', 'i');
const GROUPED_RE = /(?<![\w.])\d{1,3}(?:,\d{3})+(?![\w])/;

/* Copy a reader can see, per file kind. Comments are not read by anyone, so they are skipped
 * rather than reported: the code carries several comments that quote a real count on purpose. */
/* Comments are not text a reader sees, and the scan has to know that across lines: a block
   comment's second line starts with neither an asterisk nor a slash, so the old line-by-line skip
   read the middle of a block comment as code and reported the phrase inside it - "Showing 60
   providers", quoted in a comment explaining where that sentence went - as a count typed into the
   page. This blanks comments before anything is read, keeping every newline so a reported line
   number still points at the file.

   Blanking comments means knowing where strings and regexes are, because a quote inside a regex
   (`/"/g` in esc()) or a slash inside a string is not punctuation. A string ends at its own quote
   or, for a single or double quoted one, at the end of the line. A slash starts a regex only where
   an expression can begin, which is the character before it being an operator, a bracket or
   nothing at all. */
const REGEX_PRECEDERS = '(,=:[!&|?{};+-*%<>~^';

function stripComments(src) {
  let out = '';
  let i = 0;
  let state = 'code';
  let quote = '';
  let prev = '';
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (state === 'code') {
      if (c === '/' && next === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (c === '/' && next === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (c === '/' && (prev === '' || REGEX_PRECEDERS.includes(prev))) { state = 'regex'; out += c; i += 1; continue; }
      if (c === "'" || c === '"' || c === '`') { state = 'string'; quote = c; out += c; i += 1; prev = c; continue; }
      if (c === '\n') { prev = ''; out += c; i += 1; continue; }
      if (!/\s/.test(c)) prev = c;
      out += c; i += 1; continue;
    }
    if (state === 'line') {
      if (c === '\n') { state = 'code'; prev = ''; out += '\n'; } else { out += ' '; }
      i += 1; continue;
    }
    if (state === 'block') {
      if (c === '*' && next === '/') { state = 'code'; out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' ';
      i += 1; continue;
    }
    if (state === 'regex') {
      if (c === '\\') { out += c + (next || ''); i += 2; continue; }
      if (c === '[') { state = 'regex-class'; out += c; i += 1; continue; }
      if (c === '/') { state = 'code'; prev = '/'; out += c; i += 1; continue; }
      if (c === '\n') { state = 'code'; prev = ''; }
      out += c; i += 1; continue;
    }
    if (state === 'regex-class') {
      if (c === '\\') { out += c + (next || ''); i += 2; continue; }
      if (c === ']') state = 'regex';
      out += c; i += 1; continue;
    }
    if (c === '\\') { out += c + (next || ''); i += 2; continue; }
    if (c === quote) { state = 'code'; prev = c; }
    else if (c === '\n' && quote !== '`') { state = 'code'; prev = ''; }
    out += c; i += 1; continue;
  }
  return out;
}

function stringsInJs(src) {
  const out = [];
  stripComments(src).split('\n').forEach((text, index) => {
    const quoted = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
    let m;
    while ((m = quoted.exec(text)) !== null) {
      out.push({ line: index + 1, text: m[1] || m[2] || m[3] || '' });
    }
  });
  return out;
}

function stringsInHtml(src) {
  const out = [];
  let line = 1;
  let i = 0;
  const n = src.length;
  while (i < n) {
    if (src.startsWith('<!--', i)) {
      while (i < n && !src.startsWith('-->', i)) { if (src[i] === '\n') line++; i++; }
      i += 3;
      continue;
    }
    const tag = /^<(script|style)\b/i.exec(src.slice(i, i + 12));
    if (tag) {
      const close = src.toLowerCase().indexOf('</' + tag[1].toLowerCase(), i);
      const end = close === -1 ? n : close;
      for (let k = i; k < end; k++) if (src[k] === '\n') line++;
      i = end;
      continue;
    }
    if (src[i] === '<') {
      while (i < n && src[i] !== '>') { if (src[i] === '\n') line++; i++; }
      i++;
      continue;
    }
    const start = line;
    let buf = '';
    while (i < n && src[i] !== '<') {
      if (src[i] === '\n') line++;
      buf += src[i];
      i++;
    }
    out.push({ line: start, text: buf });
  }
  return out;
}

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'vendor', 'data'].includes(entry.name)) continue;
      walk(full, out);
    } else if (/\.(html|js)$/.test(entry.name) && !/\.min\.js$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('no typed count sits in text a reader sees', () => {
  const findings = [];
  for (const file of walk(root, [])) {
    const src = fs.readFileSync(file, 'utf-8');
    const isHtml = file.endsWith('.html');
    for (const { line, text } of isHtml ? stringsInHtml(src) : stringsInJs(src)) {
      const noun = NOUN_RE.exec(text);
      const grouped = isHtml ? GROUPED_RE.exec(text) : null;
      const hit = noun || grouped;
      if (!hit) continue;
      // an interpolation is where the number is read from the data; the strip test below covers it
      if (hit.index > 0 && text[hit.index - 1] === '\u00a7') continue;
      /* The appearance panel's typeface specimens are sample text by definition: the point of the
         card is to show the reader what a sentence looks like in that font, not to state a count.
         The numbers there are a specimen, so this one line is exempt and nothing else is. */
      if (file.endsWith('shared-shell.js') && text.includes('hyt-spec-body')) continue;
      findings.push(path.relative(root, file) + ':' + line + '  "' + text.trim().slice(0, 120) + '"');
    }
  }
  assert.deepStrictEqual(findings, [],
    'a number is typed into copy instead of read from data/counts.json or tracks-hierarchy.json:\n  ' +
    findings.join('\n  ') + '\nread it from the data, or leave the sentence without a number');
});

/* The map's summary strip: for each label, the expression the count is read from, the file that
 * expression is counted out of, and - where counts.json carries the same figure - the field there
 * it has to agree with. `rows` is the path to the array inside that file; null means the file is
 * the array. */
const STRIP = {
  // label: { field, source, rows, counts }
  // the map's own count, and the label says so: the catalogue's rows carry 13 faculties, so a bare
  // "16 disciplines" beside the catalogue's figures read as a fact about the courses. It is a fact
  // about tracks-hierarchy.json, which is what the map draws.
  'disciplines in this map': { field: 'c.fields', source: 'data/tracks-hierarchy.json', rows: 'disciplines' },
  // the catalogue's course rows, which is what the map plots: every course row is a point, and the
  // 161 guided projects among them are labelled "Guided project" when a point is opened. The strip
  // used to subtract them, which put 10,270 in the band and 10,109 on the same page under the same
  // word; a legend counts what it draws.
  // "catalog courses", not "courses": the home band counts the browsable list (the catalogue plus the
  // rows an administrator added) and this strip counts the catalogue rows the map plots, so the two
  // may not wear the same word. The figure it is held to is counts.json's "catalogueCourses", the
  // catalogue-only part of the split: it was "courses" until 25 December, when "courses" became the
  // drawn list (34,589 catalogue rows plus 457 hand-added) and this entry started comparing the
  // 34,589 rows the file holds against the 35,046 the split total names.
  'catalog courses': { field: 'c.courses', source: 'data/courses-catalog.json', rows: null, counts: 'catalogueCourses' },
  // "tracked", not "in the catalog": the same strip's hint says 1,156 of the 5,346 have courses, so
  // calling all of them providers "in the catalog" claimed a course count the data does not back.
  // The field is unchanged: frontend/data/providers.json, held equal to counts.json by
  // scripts/ci/verify-data-counts.js.
  'providers tracked': { field: 'c.providers', source: 'data/providers.json', rows: null, counts: 'providers' },
  // "internships and programs", not a bare "internships" and no longer "from the catalogue": the hero
  // band above prints the list the site holds, which is these rows plus a posting an employer
  // submitted. This strip counts that same list, so "from the catalogue" was false whenever an
  // employer had a posting approved; the words are the internships page's own and are true either
  // way. counts.json's "internships" is the figure it must agree with.
  'internships and programs': { field: 'c.opps', source: 'data/opportunities.json', rows: null, counts: 'internships' },
  // the jobs level: the rows of data/jobs-live.json, the same file the jobs page lists and the same
  // rows the map draws as red points. It is not counts.json's number that the strip prints - it is
  // the length of the file the dots come from - so that is the source named here, with counts.json's
  // own "jobs" as the figure it must agree with.
  'jobs': { field: 'c.jobs', source: 'data/jobs-live.json', rows: 'jobs', counts: 'jobs', live: true },
};

test('the discipline map prints only counts read from counts.json or tracks-hierarchy.json', () => {
  const src = fs.readFileSync(path.join(root, 'js', 'galaxy.js'), 'utf-8');
  const start = src.indexOf('stats.innerHTML');
  assert.notStrictEqual(start, -1, 'the summary strip is gone; delete this test with it');
  const block = src.slice(start, src.indexOf(';', start));
  const pairs = [...block.matchAll(/num\(([^)]*)\)\s*\+\s*'([^']*)'/g)].map((m) => ({
    field: m[1].replace(/\s+/g, ' ').trim(),
    label: m[2].replace(/<[^>]*>/g, '').trim(),
  }));
  assert.ok(pairs.length >= 3, 'the strip should print the site\'s main counts');
  const countsJson = JSON.parse(fs.readFileSync(path.join(root, 'data', 'counts.json'), 'utf-8'));
  for (const { field, label } of pairs) {
    const entry = STRIP[label];
    assert.ok(entry,
      'the strip prints ' + field + ' under "' + label + '". Either the label is not what that field counts, ' +
      'or the count has no source yet: record it in STRIP with the field it is read from, or take it off the strip.');
    assert.strictEqual(entry.field, field,
      'the strip prints ' + field + ' under "' + label + '", but STRIP records ' + entry.field + ' for that label.');
    /* the source has to be a file, and the count has to be the number of rows in it: a strip that
       names a file it is not counted out of is the same defect as a count with no source at all */
    const sourcePath = path.join(root, entry.source);
    assert.ok(fs.existsSync(sourcePath),
      'the count under "' + label + '" says it is read from ' + entry.source + ', and that file is not in the tree.');
    const doc = JSON.parse(fs.readFileSync(sourcePath, 'utf-8'));
    const rows = entry.rows ? doc[entry.rows] : doc;
    assert.ok(Array.isArray(rows),
      'the count under "' + label + '" says it is counted out of ' + entry.source +
      (entry.rows ? '.' + entry.rows : '') + ', which is not a list.');
    /* A file can hold rows the site never shows - jobs-live.json keeps every posting the harvest
       looked for, marking the ones it did not find stale - so the number to hold counts.json to is
       the live rows, not every row on disk. */
    const counted = entry.live ? livePostings(rows) : rows;
    if (entry.counts) {
      assert.strictEqual(counted.length, countsJson[entry.counts],
        entry.source + ' holds ' + counted.length + ' live rows' +
        (counted.length === rows.length ? '' : ' of ' + rows.length) +
        ' but data/counts.json says ' + entry.counts +
        ' is ' + countsJson[entry.counts] + '; the strip prints one of them and its date line comes from the other.');
    }
  }
});

test('a count of the catalogue\'s track groups is never called a sub-track count', () => {
  // families are the catalogue's own track groups, one per distinct track value per discipline.
  // The hierarchy's sub-track groups are a different thing, and a reader cannot tell them apart
  // when both wear the same word.
  const src = fs.readFileSync(path.join(root, 'js', 'galaxy.js'), 'utf-8');
  const wrong = [...src.matchAll(/families[^\n]{0,80}?'\s*sub-tracks?'/g)].map((m) => m[0].trim());
  assert.deepStrictEqual(wrong, [],
    'a catalogue track-group count is labelled as a sub-track count:\n  ' + wrong.join('\n  '));
});

test('one language is one filter option, printed as a name rather than a code', () => {
  /* The catalogue writes "Arabic". Nine rows an administrator added by hand carried the raw code
   * "ar", so the courses page listed the same language twice - "Arabic (45)" and "ar (9)" - and a
   * reader filtering for Arabic missed the nine. The label producer is js/labels.js; a value that
   * reaches a dropdown unlabelled is the same defect as a count without its noun. */
  const labels = require(path.join(root, 'js', 'labels.js'));
  const files = ['data/courses-catalog.json', 'data/manual-postings.json', 'data/courses-arabic.json'];
  const bare = [];
  for (const file of files) {
    let rows = [];
    try {
      const doc = JSON.parse(fs.readFileSync(path.join(root, file), 'utf-8'));
      rows = Array.isArray(doc) ? doc : doc.rows || doc.courses || [];
    } catch (err) { continue; }
    for (const row of rows) {
      const raw = String((row && row.language) || '').trim();
      if (!raw) continue;
      const printed = labels.language(raw);
      if (!printed || /^[A-Z]{2,3}$/.test(printed)) bare.push(`${file}: "${raw}" prints as "${printed}"`);
    }
  }
  assert.deepStrictEqual([...new Set(bare)], [],
    'a language reaches a reader as a code rather than a name:\n  ' + [...new Set(bare)].join('\n  '));

  const page = fs.readFileSync(path.join(root, 'pages', 'courses.html'), 'utf-8');
  assert.match(page, /function languageName\(v\)[\s\S]{0,400}?HYT_LABELS\.language/,
    'the courses page prints a language through js/labels.js rather than spelling it itself');
  assert.match(page, /build\('filter-language', \(c\) => \(languageName\(c\.language\)/,
    'the language options are bucketed through that one function, so one language is one option');
  assert.match(page, /languageName\(c\.language\) \|\| '__none'\) !== language/,
    'the filter compares the same value the option carries, so its number is what picking it returns');
});

test('the Arabic figure on the front door is labelled as its own catalog', () => {
  /* 1,757 is the Arabic catalog. The courses page's language filter counts rows inside the
   * catalog whose language field says Arabic, which is a different set and a much smaller
   * number. A reader who meets both must not be able to read one as the other, so the front-door
   * sentence that prints the Arabic count has to name the catalog in the same breath. */
  const home = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
  const sites = [];
  const needle = 'data-count="arabic"';
  for (let at = home.indexOf(needle); at !== -1; at = home.indexOf(needle, at + 1)) {
    const around = home.slice(Math.max(0, at - 200), at + 200).replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/g, ' ');
    sites.push(around.replace(/\s+/g, ' ').trim());
  }
  assert.ok(sites.length >= 1, 'the home page prints the Arabic catalog count');
  const silent = sites.filter((text) => !/\bcatalogs?\b/i.test(text));
  assert.deepStrictEqual(silent, [],
    'the Arabic count is printed without saying it is a catalog:\n  ' + silent.join('\n  '));
});

test('a count on the results line agrees with its noun, and a one-row range prints one number', () => {
  /* The line read "1 catalogue courses" and "Showing 1-1 of 1 records" on a filtered view. Both
   * come from two pure helpers in the courses page, so they are lifted out of the page and run
   * against a table here rather than pinned as a sentence: the wording of the line is meant to
   * change, the agreement between a number and its noun is not. */
  const page = fs.readFileSync(path.join(root, 'pages', 'courses.html'), 'utf-8');
  const fmtLine = page.match(/const fmtN = \(v\) => [^\n]+/);
  assert.ok(fmtLine, 'the page still formats a count with fmtN');
  /* countOf is still the page's own helper, still one line, still the thing that decides between
     "1 catalogue course" and "2 catalogue courses". rangeText is gone with the pager it belonged
     to: the list streams now and the line reads "Showing 24 of 3,850 records in General", which
     cannot print "1-1" because it never prints a range. The agreement between a number and its
     noun is what this test exists for and it is unchanged. */
  const from = page.indexOf('const countOf');
  const to = page.indexOf('\n', from) + 1;
  assert.ok(from !== -1 && to > from, 'countOf is still defined in the page');
  assert.strictEqual(page.indexOf('const rangeText'), -1,
    'rangeText is gone with the pager; if it comes back, this test should lift it out again');
  const build = new Function(fmtLine[0] + '\n' + page.slice(from, to) + '\nreturn { countOf };');
  const { countOf } = build();

  assert.strictEqual(countOf(0, 'catalogue course', 'catalogue courses'), '0 catalogue courses');
  assert.strictEqual(countOf(1, 'catalogue course', 'catalogue courses'), '1 catalogue course');
  assert.strictEqual(countOf(2, 'catalogue course', 'catalogue courses'), '2 catalogue courses');
  assert.strictEqual(countOf(10069, 'catalogue course', 'catalogue courses'), '10,069 catalogue courses');
  assert.strictEqual(countOf(1, 'added by admin', 'added by admin'), '1 added by admin');
  assert.strictEqual(countOf(1, 'record', 'records'), '1 record');

  /* The four rangeText cases are gone with the helper. The line that replaced it prints two
     counts and no range, so the "1-1" bug it guarded cannot be written on this page any more. */
});

test('the map draws every catalogue row it counts, including the ones with no track', () => {
  /* The footer used to explain a gap: 1,739 catalogue rows stated no track, never joined a family,
     and were never drawn, while the pill above counted them. The gap was the drawing, not the data -
     the loader had already put each row on its field before it looked for a track - so a row with no
     track is now kept on its field and drawn on the field's core, the same place an Arabic row with
     no parent course goes. Nothing may be counted by the strip and left off the canvas. */
  const src = fs.readFileSync(path.join(root, 'js', 'galaxy.js'), 'utf-8');
  assert.match(src, /f\.loose\.push\(c\)/, 'a catalogue row with no track stays on its field instead of being dropped');
  assert.match(src, /addCloud\(looseRows, 'course'\)/, 'those rows are drawn');
  /* The footer that counted the points went with the rest of the paragraphs about the figures on
     23 December, so the two assertions that read it went with it. What this test is for is the
     drawing, and that is asserted above: a row the strip counts is a row the canvas draws. */
  assert.ok(!/hint\.innerHTML/.test(src), 'no footer counts the points any more');
  assert.ok(!/does not place them/.test(src), 'the map no longer has unplaced rows to explain away');
});
