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
 * strip may only print a count that comes from counts.json or tracks-hierarchy.json, with the label
 * that source's kind of fact carries. Adding a number to the strip means adding it to STRIP below
 * with the field it is read from.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'frontend');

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
function stringsInJs(src) {
  const out = [];
  src.split('\n').forEach((text, index) => {
    const trimmed = text.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return;
    const comment = text.indexOf('//');
    const quoted = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g;
    let m;
    while ((m = quoted.exec(text)) !== null) {
      if (comment !== -1 && m.index > comment) break;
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

/* The map's summary strip, and the field each label may be read from. */
const STRIP = {
  // label: the expression the count is read from
  // the map's own count, and the label says so: the catalogue's rows carry 13 faculties, so a bare
  // "16 disciplines" beside the catalogue's figures read as a fact about the courses. It is a fact
  // about tracks-hierarchy.json, which is what the map draws.
  'disciplines in this map': 'c.fields',
  // the catalogue's course rows, which is what the map plots: every course row is a point, and the
  // 161 guided projects among them are labelled "Guided project" when a point is opened. The strip
  // used to subtract them, which put 10,270 in the band and 10,109 on the same page under the same
  // word; a legend counts what it draws.
  // "catalog courses", not "courses": the home band counts the browsable list (the catalogue plus the
  // rows an administrator added) and this strip counts the catalogue rows the map plots, so the two
  // may not wear the same word.
  'catalog courses': 'c.courses',
  'providers in the catalog': 'c.providers', // frontend/data/providers.json, held equal to counts.json by scripts/ci/verify-data-counts.js
  'internships': 'c.opps',                   // frontend/data/opportunities.json, likewise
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
  for (const { field, label } of pairs) {
    assert.strictEqual(STRIP[label], field,
      'the strip prints ' + field + ' under "' + label + '". Either the label is not what that field counts, ' +
      'or the count has no source yet: record it in STRIP with the field it is read from, or take it off the strip.');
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
