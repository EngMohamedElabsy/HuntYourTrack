#!/usr/bin/env node
/* The Egyptian count sentence, held to the files it is counted from.

   The landing globe carries a paragraph under the map saying why Egypt reads what it reads, and the
   courses page carries the same sentence under its count when the region filter is Egypt. Neither
   page types it any more: frontend/js/egypt-note.js reads the counts, adds the parts up, and returns
   the words, and both surfaces print what it returns.

     460  country-courses.json "Egypt" + the hand-added rows the catalogue actually lists
      18  country-courses.json "Egypt" - what a collector actually fetched
     442  manual-postings.json rows whose kind is course, whose country is Egypt, and whose link the
          health pass has not recorded as dead - the rows the catalogue draws
     159  providers.json / earth-pins.json rows whose country is Egypt

   The hand-added count is 442 and not the 457 rows the ledger holds, because 15 of those rows have a
   link that no longer answers and the catalogue does not offer them. The page used to print 457 in
   this sentence while the catalogue printed 442 above it, two totals for one list; the module now
   counts the list, through the same rule js/manual-postings.js applies for the courses page.

   So this test loads that module against the shipped files and fails when a file moves and the
   sentence does not. It also fails if a page starts carrying the sentence - or any number of it -
   as copy again, which is the fault this arrangement exists to make impossible.

   One number left the sentence when it moved into the module: the sweep's "149 zero-course
   providers", which is recorded in docs/project/decision-egypt-university-harvest.md and is not
   recomputable from today's files (three providers lost their only collected row in the same
   stack). A page cannot read a decision record, so the sentence no longer claims it. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const isEgypt = (v) => String(v == null ? '' : v).trim().toLowerCase() === 'egypt';
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

/* The module is a browser script: run it with a window, a location and a fetch that answers from
   the shipped files, so the test exercises the same code path the two pages do. */
function loadModule() {
  const files = {
    'country-courses.json': json('frontend/data/country-courses.json'),
    'earth-pins.json': json('frontend/data/earth-pins.json'),
    'manual-postings.json': json('frontend/data/manual-postings.json'),
  };
  const fetchStub = (url) => {
    const name = String(url).split('/').pop();
    if (!(name in files)) return Promise.resolve({ ok: false, json: () => null });
    return Promise.resolve({ ok: true, json: () => files[name] });
  };
  const win = {};
  // eslint-disable-next-line no-new-func
  new Function('window', 'location', 'fetch', read('frontend/js/egypt-note.js'))(
    win, { pathname: '/' }, fetchStub);
  assert.ok(win.HYT_EGYPT_NOTE, 'frontend/js/egypt-note.js did not define HYT_EGYPT_NOTE');
  return win.HYT_EGYPT_NOTE;
}

const fileCounts = () => {
  const providers = json('frontend/data/providers.json').filter((p) => isEgypt(p.country));
  const collected = json('frontend/data/country-courses.json').Egypt;
  /* The catalogue's own rule, not "every Egyptian row": a course row whose link the health pass
     recorded as dead is not offered, so it is not counted. */
  const manual = json('frontend/data/manual-postings.json').rows.filter((r) =>
    isEgypt(r.country) && r.kind === 'course' && String((r.verification && r.verification.verdict) || '') !== 'dead');
  return { providers: providers.length, collected, manual: manual.length };
};

test('the sentence carries the counts the shipped files hold', async () => {
  const note = loadModule();
  const c = await note.load('data/');
  assert.ok(c, 'egypt-note.js returned no counts for the shipped files');

  const files = fileCounts();

  assert.strictEqual(c.collected, files.collected, 'the module read ' + c.collected + ' collected rows');
  assert.strictEqual(c.added, files.manual, 'the module read ' + c.added + ' hand-added rows');
  assert.strictEqual(c.providers, files.providers, 'the module read ' + c.providers + ' providers');
  assert.strictEqual(c.total, files.collected + files.manual,
    'the total the rail prints must be the two parts added up');

  /* Both sides are read here, neither is typed. The counts move when the catalogue moves - a site
     that stops answering changes the hand-added count, and it should - so a test that pins 442 is
     testing that the world held still, which is not this sentence's promise. The promise is that the
     words the two pages print agree with the files they are counted from, so this reads the numbers
     out of the sentence and compares each one with the file it comes from. */
  const sentence = tidy(note.text(c));
  const num = (v) => Number(v).toLocaleString('en-US');
  const total = sentence.match(/^Egypt \u00b7 ([\d,]+) courses:/);
  assert.ok(total, 'the sentence no longer opens with its total: ' + sentence.slice(0, 90));
  assert.strictEqual(total[1], num(files.collected + files.manual),
    'the sentence prints ' + total[1] + ' courses, and the files add up to ' + num(files.collected + files.manual));
  assert.ok(sentence.includes(num(files.collected) + ' fetched by the collector from Egyptian providers\u2019 own pages'),
    'the sentence does not print the ' + num(files.collected) + ' collected rows the file holds');
  assert.ok(sentence.includes(num(files.manual) + ' added by hand'),
    'the sentence does not print the ' + num(files.manual) + ' hand-added rows the catalogue lists');
  assert.ok(sentence.includes('The ' + num(files.providers) + ' providers based in Egypt are not ' + num(files.providers) + ' courses'),
    'the sentence does not print the ' + num(files.providers) + ' providers the files hold');
  for (const part of [
    'publish programmes, not individual courses with a page of their own',
    'A programme is not a course, so it adds no row here.',
  ]) {
    assert.ok(sentence.includes(part), 'the sentence no longer says: ' + part);
  }
  assert.ok(!/\b149\b/.test(sentence), 'the sentence claims a sweep count no page can read');
});

test('both surfaces print what the module returns, and neither types the sentence', () => {
  const landing = read('frontend/index.html');
  const courses = read('frontend/pages/courses.html');
  const module = read('frontend/js/egypt-note.js');

  for (const [where, src, tag] of [
    ['index.html', landing, 'js/egypt-note.js'],
    ['courses.html', courses, '../js/egypt-note.js'],
  ]) {
    assert.ok(src.includes('<script src="' + tag + '"></script>'), where + ' does not load ' + tag);
  }

  // the landing paragraph is an empty element: hero-galaxy.js fills it from the module
  const m = /<p[^>]*id="hyt-egypt-note"[^>]*>([\s\S]*?)<\/p>/.exec(landing);
  assert.ok(m, 'index.html carries no #hyt-egypt-note paragraph');
  assert.strictEqual(m[1].trim(), '', 'index.html types the Egyptian sentence instead of filling it from the module');

  // the courses page holds a variable, not a sentence
  assert.ok(/let EGYPT_NOTE = '';/.test(courses), 'courses.html no longer declares an empty EGYPT_NOTE');
  assert.ok(!/EGYPT_NOTE = 'Egypt/.test(courses), 'courses.html still types the Egyptian sentence');

  // the sentence exists in exactly one place in the shipped frontend
  const phrase = 'fetched by the collector from Egyptian providers';
  const carriers = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'vendor', 'data'].includes(entry.name)) continue;
        walk(full);
      } else if (/\.(html|js)$/.test(entry.name) && fs.readFileSync(full, 'utf8').includes(phrase)) {
        carriers.push(path.relative(ROOT, full));
      }
    }
  })(path.join(ROOT, 'frontend'));
  assert.deepStrictEqual(carriers, ['frontend/js/egypt-note.js'],
    'the sentence is carried in more than one place: ' + carriers.join(', '));

  assert.ok(module.includes('total: c + a'), 'egypt-note.js no longer adds the parts up itself');
});
