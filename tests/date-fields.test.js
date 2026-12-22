'use strict';
/**
 * A date belongs to the thing it dates.
 *
 *   node --test tests/date-fields.test.js      (and `npm test` runs it)
 *
 * counts.json carries two dates and they date two different datasets: `generated` is the catalogue
 * harvest - the day the collector found the rows - and `jobsGenerated` is the day the postings were
 * last verified. The field that used to be called `dataGenerated` held the jobs date, and because
 * its name read like the dataset, the catalogue page preferred it and told a visitor the catalogue
 * was an 11 December snapshot when the rows it was counting were collected on the 8th. A wrong date
 * reads as a measured fact, which makes it worse than a page that prints none.
 *
 * So the rules here are about ownership, not formatting:
 *   1. counts.json carries exactly those two date fields, and `dataGenerated` cannot come back.
 *   2. no page reads a date field its subject does not own. The jobs date is the admin pipeline's;
 *      a frontend page that wants the catalogue's date reads `generated`.
 *   3. the files allowed to date themselves from the jobs feed are the ones that list rows from it -
 *      the jobs page, and the employer board's platform section - and each is listed here with the
 *      reason, so moving one is a decision someone has to write down rather than a line someone
 *      deletes.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function frontendFiles(dir = path.join(root, 'frontend'), out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      frontendFiles(full, out);
    } else if (/\.(html|js)$/.test(entry.name)) {
      out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  }
  return out;
}

test('counts.json carries exactly two dates, one field each, and no third name', () => {
  const counts = JSON.parse(read('frontend/data/counts.json'));
  const dateFields = Object.keys(counts).filter((key) => DATE.test(String(counts[key] || '')));
  assert.deepStrictEqual(
    dateFields.sort(),
    ['generated', 'jobsGenerated'],
    'counts.json dates: `generated` is the catalogue harvest, `jobsGenerated` is the jobs feed. A third date field is a third thing nobody can tell apart.'
  );
  for (const field of dateFields) assert.match(counts[field], DATE, `${field} is a date`);
  assert.ok(
    !Object.prototype.hasOwnProperty.call(counts, 'dataGenerated'),
    '`dataGenerated` is gone: it held the jobs date under a name that read like the dataset, which is how the catalogue page came to print the jobs date'
  );
});

test('no page reads a date field its subject does not own', () => {
  // field as it appears in a source read, and the files allowed to read it, with the reason.
  const rules = [
    {
      pattern: /dataGenerated/,
      allowed: [],
      why: 'the field no longer exists in counts.json; it was the jobs date under a dataset name',
    },
    {
      pattern: /\.jobsGenerated/,
      // every entry here is a place where the label is known to be true, and the reason is written
      // down so a reader can check whether it still holds. These are not exemptions.
      allowed: [
        'backend/lib/data-pipeline.js',   // prints it as "jobs dated", which is what it is
        'frontend/index.html',            // the home sources line attaches it to the job boards
        'frontend/js/cv-match.js',        // prints "the postings are dated ..." beside a sentence about postings
        'frontend/js/local-api.js',       // the CV ready-state sentence is about the postings
        // the admin catalogue's Jobs table is a list of rows from the jobs file, so the day it prints
        // for those rows is the jobs feed's own day and not a catalogue figure's. It reads the field
        // only for that table: stampFor() sends every other table to counts.json's `generated`.
        'frontend/js/admin-catalogue-views.js',
      ],
      why: "the jobs date belongs to the jobs feed: the admin pipeline prints it as 'jobs dated', the home sources line attaches it to the job boards, and the CV surfaces date the postings they describe. No catalogue figure may carry it.",
    },
    {
      pattern: /\.meta\.generated/,
      allowed: [
        'frontend/js/jobs.js',
        // a surface that lists rows from the jobs file dates those rows from the jobs file.
        'frontend/pages/employer.html',
        // the admin catalogue's Jobs table lists rows from jobs-live.json, which keeps its day one
        // level down at meta.generated, so reading only the top level printed "not recorded in the
        // file" over a file that records the day. The read is reached only for a file that carries
        // no top-level `generated`; every other table is stamped from counts.json.
        'frontend/js/admin-catalogue-views.js',
      ],
      why: "a surface that lists rows from the jobs file dates those rows from the jobs file: that is the jobs page, and the employer board's platform section, which prints six of those postings and says which day they were collected. Nothing else on that page may carry the jobs date - the seat's own numbers are stamped from the server read, and the catalogue half of the same sentence is dated from counts.json's `generated`, not from this field.",
    },
  ];
  const offenders = [];
  for (const file of frontendFiles()) {
    const text = read(file);
    for (const rule of rules) {
      if (rule.pattern.test(text) && !rule.allowed.includes(file)) {
        offenders.push(`${file} reads ${rule.pattern} - ${rule.why}`);
      }
    }
  }
  assert.deepStrictEqual(offenders, [], 'a page printed a date it does not own:\n' + offenders.join('\n'));
});

test('the catalogue page dates itself from the catalogue field', () => {
  const page = read('frontend/pages/courses.html');
  assert.match(page, /c\.generated/, 'the snapshot sentence reads counts.json `generated`');
  assert.ok(!/jobsGenerated/.test(page), 'the catalogue page never reads the jobs date');
  const home = read('frontend/index.html');
  assert.ok(!/meta\.generated/.test(home), "the home page's sources line does not date itself from the jobs file");
  assert.match(home, /res\[7\]\s*&&\s*res\[7\]\.generated/, "the home page's sources line reads counts.json `generated`");
});

test('a line that names two datasets dates both of them', () => {
  // the sources line lists hand-added rows, the Arabic list, the job boards and the sources. The
  // job boards are dated by the jobs feed and the catalogue figures by counts.json, so one date
  // printed over the whole line would date one half with the other half's stamp. The catalogue's
  // own half is stated above the foot now (see the test below), which leaves this sentence the
  // dates that differ - and the jobs date still has to sit on the job boards, not on the line.
  const home = read('frontend/index.html');
  const block = home.slice(home.indexOf('data-generated-date'));
  assert.match(home, /jobsGenerated/, "the sources line reads the jobs date as well as the catalogue's");
  assert.match(block, /job boards dated/, 'the jobs date is attached to the job boards, not to the whole set');
});

test('the jobs page still prints its own verified date, and the count above the list carries it', () => {
  const jobs = read('frontend/js/jobs.js');
  assert.match(jobs, /data\.meta\.generated/, 'the postings-verified sentence reads the jobs file it describes');
  // the sentence that explains the date sits under the last posting, two thousand cards below the
  // count a reader sees first, so the status line dates itself from the same field
  assert.match(jobs, /postingsDated = data\.meta\.generated/, 'the status line reads the same date');
  assert.match(jobs, /' \\u00b7 dated ' \+ postingsDated/, 'the status line prints it beside the count');
  assert.match(jobs, /the file records no date/, 'a file with no date says so instead of printing a bare count');
});

test('the two files that record the jobs date agree', () => {
  // counts.json `jobsGenerated` and jobs-live.json `meta.generated` are one fact written by two
  // producers: the counts builder stamps the day the boards were verified into counts.json, and the
  // jobs harvest stamps its own day into the file the postings page reads. A board re-read moves
  // meta.generated without a counts rebuild; a counts rebuild moves jobsGenerated without a board
  // read. Both look authoritative, and two pages printing two days for one dataset is not something
  // a reader can catch, so it is caught here.
  const counts = JSON.parse(read('frontend/data/counts.json'));
  const jobs = JSON.parse(read('frontend/data/jobs-live.json'));
  const shipped = String((jobs.meta && jobs.meta.generated) || '');
  assert.match(String(counts.jobsGenerated || ''), DATE, 'counts.json records the day the boards were verified');
  assert.match(shipped, DATE, 'jobs-live.json records the day its rows were read');
  assert.strictEqual(
    counts.jobsGenerated,
    shipped,
    `counts.json says the job boards were verified ${counts.jobsGenerated}; jobs-live.json says its rows were read ${shipped}. One dataset, one day: rebuild counts after a board read, or re-read the boards after a counts rebuild.`
  );
});

test('the catalogue date is the date the catalogue was written, not the date it was last read back', () => {
  // `generated` used to be filled from the dataset-meta document, and the seed fills that document
  // from counts.json itself: the export read back the date it had written the run before, so the
  // field could not advance and said 8 December while the catalogue had been rebuilt on the 11th.
  // It then came from the ingestion run's report - which fixed the self-feeding and left a second
  // error in place, because that report dates the HARVEST, not the catalogue. On 21 December the
  // catalogue was rewritten from 10,121 rows to 34,454 by a read that never ran the harvest, so
  // every provider page printed "the catalogue is a snapshot as of December 15, 2026" over rows
  // written on the 21st. The export now stamps database/registry/catalogue-written.json when it
  // actually writes the catalogue, and the date is read from that stamp, with the harvest report
  // kept only as the fallback for a tree that predates the stamp.
  const counts = JSON.parse(read('frontend/data/counts.json'));
  const stamp = JSON.parse(read('database/registry/catalogue-written.json'));
  const written = String(stamp.writtenAt || '').slice(0, 10);
  assert.match(written, DATE, 'the stamp records when the catalogue was written');
  assert.strictEqual(
    counts.generated,
    written,
    `counts.json says the catalogue is ${counts.generated}; the export wrote the catalogue on ${written}. A date fed from its own output is not a measurement.`
  );
  const builder = read('backend/lib/dataset-files.js');
  assert.match(builder, /catalogueWriteDate\(\)/, 'the export dates the catalogue from its producer');
  assert.match(builder, /catalogue-written\.json/, 'the stamp the export writes is where the date is read from first');
  assert.match(builder, /ingestion-run-report\.json/, 'the harvest report stays as the fallback for a tree that predates the stamp');
});

test('a file allowed to read the jobs date says whose date it is', () => {
  // The allow-list is a list of places where the label is known to be true. That claim is checked
  // rather than trusted: within the text around each read, the file has to name the postings or the
  // job boards, because that is the only way the date it prints is the date of the thing beside it.
  const allowed = ['backend/lib/data-pipeline.js', 'frontend/index.html', 'frontend/js/cv-match.js', 'frontend/js/local-api.js'];
  const silent = [];
  for (const file of allowed) {
    const text = read(file);
    const at = text.search(/\.jobsGenerated/);
    if (at === -1) { silent.push(`${file} no longer reads the jobs date; drop it from the allow-list`); continue; }
    const around = text.slice(Math.max(0, at - 500), at + 900);
    if (!/postings|job boards|jobs dated/i.test(around)) {
      silent.push(`${file} reads the jobs date without naming the postings near it`);
    }
  }
  assert.deepStrictEqual(silent, [], silent.join('\n'));
});

test('a date on a page names the set it dates, and says it once', () => {
  // "Data set generated <d> · sources: ..." put one file's stamp over courses, providers,
  // internships and job boards at once. The line then named the sets the catalogue date covered -
  // and repeated that day in nine-pixel type a third of the way down the same card that had just
  // stated it in twelve-pixel type above. One day, one place: the band's line states it through
  // the shared component, the sources sentence keeps only the days that are a different day or a
  // different field, and the sources list survives.
  const home = read('frontend/index.html');
  assert.ok(
    !/textContent\s*=\s*'Data set generated/.test(home),
    'the sources line does not date the whole set with one file'
  );
  assert.match(
    home,
    /<span data-counts-date data-counts-date-lead="Counted as of">Counted on an unrecorded day<\/span>/,
    "the catalogue day is stated once, in the band's line, with the fallback for a file that does not answer"
  );
  assert.match(home, /js\/counts-date\.js/, 'the home page loads the shared date filler rather than a third one');
  assert.ok(
    !/Catalog, providers and internships dated /.test(home),
    'the sources sentence no longer repeats the day the band line states: one day, one place'
  );
  assert.match(home, /hand-added rows/, 'the hand-added rows keep the date their own file records');
  assert.match(home, /Arabic list last checked /, 'the Arabic list keeps the day it was checked');
  assert.match(home, /job boards dated /, 'the jobs date is attached to the job boards');
  assert.match(home, /sources: Coursera/, 'the sources list survives the sentence losing its first clause');
});

test('every catalogue file dates itself from the producer, not from the document it feeds', () => {
  // The counts builder and the skill-courses builder both write a catalogue date, and the counts
  // one was moved to catalogueWriteDate() while the other kept reading the dataset-meta document
  // that the seed fills from counts.json - the same self-feeding route, one file left behind.
  // A builder that dates itself from meta.generated alone can only advance when something reseeds
  // the document, so the shape itself is the defect and it is checked here rather than the value.
  const builder = read('backend/lib/dataset-files.js');
  const offenders = builder.split('\n')
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => /meta\.generated/.test(line) && !/catalogueWriteDate\(\)/.test(line))
    .map(({ line, number }) => `backend/lib/dataset-files.js:${number} dates a catalogue file from meta.generated alone: ${line.trim()}`);
  assert.deepStrictEqual(
    offenders,
    [],
    'a catalogue builder went back to the document the seed fills from counts.json, which is the date reading itself back:\n' + offenders.join('\n')
  );

  // And the two shipped files have to agree, because they are two views of one catalogue and both
  // now read the same report. A divergence here is the drift this test exists to catch.
  const counts = JSON.parse(read('frontend/data/counts.json'));
  const skills = JSON.parse(read('frontend/data/skill-courses.json'));
  assert.match(String(skills.generated || ''), DATE, 'skill-courses.json carries the catalogue date');
  assert.strictEqual(
    skills.generated,
    counts.generated,
    `skill-courses.json says the catalogue is ${skills.generated}, counts.json says ${counts.generated}: one catalogue, one date`
  );
});

test('the home page dates the snapshot note its courses figure sits over', () => {
  // The courses section states "10,523 courses you can browse" and, under it, "The catalog is a
  // snapshot" - the same sentence the courses page carries, minus the day. The figure could not say
  // when it was counted, so the note now carries the day from the same field the courses page reads,
  // filled at render time, with a fallback that says the day is unrecorded rather than leaving a
  // sentence that dates nothing.
  const home = read('frontend/index.html');
  assert.match(home, /data-catalogue-date/, 'the snapshot note carries a date node');
  assert.match(home, /querySelectorAll\('\[data-catalogue-date\]'\)/, 'the counts pass fills that node');
  assert.ok(/genTxt \? 'as of ' \+ genTxt : 'as of an unrecorded day'/.test(home), 'the day is counts.json `generated`, and an unread file is named as unrecorded');
  /* The sentence as it renders: "Snapshot as of Dec 21, 2026: found on the provider's site, not
     confirmed still open." - the day sits between the word and the colon, inside the clause, not
     in a node beside it. The assertion used to look for a lowercase "snapshot" and failed only
     because the note now opens the sentence with a capital, which is a change of case and not of
     position. */
  assert.ok(/Snapshot <span data-catalogue-date>[^<]*<\/span>:/.test(home), 'the date sits inside the sentence, not beside it');
});

test('the phone dates both halves of the courses figure it prints', () => {
  // The courses figure is the browsable list - the catalogue's rows plus the hand-added ones - and
  // the two parts carry different days. On a phone this note is the only date over that figure, so
  // it states the split rather than letting the catalogue's day stand for a sum of two sources.
  // Both numbers come from the passes that read the files and both days from those same files, and
  // a part whose file records no day says so instead of borrowing the other part's.
  const home = read('frontend/index.html');
  assert.ok(/id="home-courses-split"/.test(home), 'the note carries a node for the split');
  assert.ok(/getElementById\('home-courses-split'\)/.test(home), 'the counts pass fills it');
  assert.ok(/COURSES_IN_CATALOGUE\.toLocaleString\('en-US'\) \+ ' from the catalog'/.test(home), 'the catalogue half is the figure counts.json counts, not a number typed into the sentence');
  assert.ok(
    !/' from the catalog \(/.test(home),
    "the catalogue half carries no date of its own: the sentence above it already states that day, and one day told twice in two lines is the duplicate this rule exists to stop"
  );
  /* The hand-added half is still the file's own count, but it is now named as the drawn part of the
     ledger: "442 of the 457 added by hand", both read from the two passes over manual-postings.json.
     A number typed into that sentence would still fail here, which is the promise this asserts. */
  assert.ok(/HAND_ADDED_COURSES\.toLocaleString\('en-US'\)/.test(home), 'the hand-added half is the file\'s own count');
  assert.ok(/HAND_ADDED_LEDGER\.toLocaleString\('en-US'\)/.test(home), 'the ledger it is named against is read from the same file, not typed');
  assert.ok(/' added by hand \('/.test(home), 'the hand-added half still ends in the phrase the sentence carries');
  assert.ok(/'no date recorded'/.test(home), 'a part whose file carries no day is named as undated');
  assert.ok(/handDay \? 'dated ' \+ fmtDate\(handDay\)/.test(home), 'the hand-added half is dated from its own file');
});

test('the map strip dates the figures it prints and names the one no file dates', () => {
  // The strip prints four counts from three files. counts.json dates the catalogue rows the export
  // wrote, which is what three of them count; the discipline count is tracks-hierarchy.json's own
  // structure, and that file records no day. Dating all four from the catalogue's stamp would put a
  // measured-looking date on the one figure it does not cover, so the strip says which is which.
  //
  // Undated by design, settled 15 Dec 2026: the count is structural, not a freshness claim about
  // collected rows, so a date on it would say nothing a reader can act on. The three figures beside
  // it are the dated ones. If this test ever starts asking for a date on the discipline count, the
  // question was reopened deliberately, and the reason for closing it again is in galaxy.js.
  const galaxy = read('frontend/js/galaxy.js');
  assert.match(galaxy, /\[data-gx-counted\]/, 'the strip has a date node');
  assert.match(galaxy, /res\[4\] && res\[4\]\.generated/, "the date is the catalogue file's, read in the pass that fills the strip");
  assert.match(galaxy, /carries no date/, 'the discipline count is named as undated instead of being dated from a neighbour');
  assert.match(galaxy, /the file that dates the catalogue did not load/, 'a file that does not answer is said to be missing, not silently skipped');
  assert.match(read('frontend/index.html'), /data-gx-counted/, 'the node the strip writes into is in the page');
});

test('the provider page dates every count it prints', () => {
  // "337 courses", "N internships" and "N jobs" are rows of the shipped catalogue, and the page
  // carried the snapshot sentence without the day it was taken. Every group now states it, from
  // the one field, through the same filler the providers page uses.
  const page = read('frontend/pages/provider.html');
  assert.ok(/counts-date\.js/.test(page), 'the page loads the shared date filler');
  // the field attribute carries the same prefix, so count nodes, not attributes
  const nodes = page.match(/data-counts-date(?!-field)/g) || [];
  assert.strictEqual(nodes.length, 3, 'the courses, internships and jobs counts each sit over a dated sentence');
  assert.ok(/as of an unrecorded day/.test(page), 'a file that does not answer leaves a sentence that says so');
});

test('a table made of two files borrows neither day, and says so', () => {
  // The admin catalogue's Courses table is the collected catalogue plus the rows an administrator
  // added by hand, and those two files carry two different days. The table was printing the
  // catalogue's day over both, so the hand-added rows wore a date that belongs to a file they are
  // not in. There is no single honest day for a table made of two: it gets none, and the cell says
  // why. The test is named for that decision, so changing it has to change this name.
  const views = read('frontend/js/admin-catalogue-views.js');
  assert.match(
    views,
    /if \(v\.manual\) return state\.stamps\[v\.key\] \|\| '';/,
    "a manual view keeps its own stamp or nothing: it does not fall through to counts.json's day"
  );
  const branch = views.slice(views.indexOf('if (v.manual)'), views.indexOf('if (v.manual)') + 80);
  assert.ok(!/c\.generated/.test(branch), 'the manual branch does not reach for the catalogue day');
  assert.match(views, /stampMissing: 'two files, two days'/, 'the cell says the table has two files with two days, instead of naming a date it does not have');
  // and the ordinary views still borrow the catalogue's day, so this did not switch the borrow off
  assert.match(views, /return state\.stamps\[v\.key\] \|\| c\.generated \|\| '';/, 'a single-file view still dates itself from counts.json');
});

test('the provider jobs count is dated from the jobs field, not the catalogue day', () => {
  // One provider's own page lists three counts from three files. The jobs rows come from the
  // employer's boards, and counts.json records their day as `jobsGenerated`; the shared filler only
  // knew `generated`, so that sentence printed the catalogue's day over a posting count. A node now
  // names the field it dates itself from, and only the jobs note names one.
  const page = read('frontend/pages/provider.html');
  assert.ok(/<span data-counts-date data-counts-date-field="jobsGenerated">/.test(page), 'the jobs note dates itself from the jobs field');
  assert.strictEqual((page.match(/data-counts-date-field/g) || []).length, 1, 'the courses and internships notes keep the catalogue day');
  const filler = read('frontend/js/counts-date.js');
  assert.match(filler, /data-counts-date-field/, 'the shared filler reads the field a node names');
  assert.match(filler, /var FIELD_DEFAULT = 'generated';/, 'a node that names no field still dates itself from the catalogue day');
});

test('the jobs date is read from the file that carries it, whichever shape the run wrote', () => {
  const { jobsGeneratedFrom } = require('../backend/lib/counts-from-files');
  /* the shape a jobs run writes today: the date sits on the file's own meta */
  assert.strictEqual(jobsGeneratedFrom({ generated: '2026-12-16' }, null), '2026-12-16');
  /* the older shape, kept as the fallback for a tree whose jobs file carries no date */
  assert.strictEqual(jobsGeneratedFrom({}, { jobsMeta: { generated: '2026-12-10' } }), '2026-12-10');
  /* a timestamp is read as the day it names, not as the string it arrived in */
  assert.strictEqual(jobsGeneratedFrom({ generated: '2026-12-16T08:30:00.000Z' }, null), '2026-12-16');
  /* and a run that leaves no date anywhere says so, rather than inventing one */
  assert.strictEqual(jobsGeneratedFrom({}, null), '');
  assert.strictEqual(jobsGeneratedFrom({ generated: 'yesterday' }, { jobsMeta: null }), '');
});
