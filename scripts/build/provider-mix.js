#!/usr/bin/env node
/* Provider mix: how many internships and jobs each provider in the directory actually has.
 *
 * The providers page counts courses only, because course_count is the only figure the directory
 * carries. A provider is not only a course publisher - Microsoft publishes courses and runs an
 * internship programme, TSMG runs nothing but job postings - and the card was saying "courses" as
 * though that were the whole of it.
 *
 * The counts are derived here, at build time, from the two files that hold the rows, and written to
 * one small file the page can read. They are not computed in the browser: opportunities.json is
 * small but jobs-live.json is 4MB and the providers page does not load either of them.
 *
 * The rule is one rule: an internship or a posting belongs to a provider when the row's orgName (or
 * company) is the provider's name, compared folded - lower case, accents stripped, runs of
 * punctuation and spacing collapsed. Nothing is guessed from a domain, a similar name or a partial
 * match: a provider with no exact match keeps a zero, and a zero is not printed.
 *
 * Run: node scripts/build/provider-mix.js          (writes the file)
 *      node scripts/build/provider-mix.js --check  (fails if the file is out of date)
 */
const fs = require('fs');
const path = require('path');
/* The rule that decides which postings a page lists, shared with counts.json's producer. Before this,
 * this file counted every row in jobs-live.json while counts.json counted the distinct live ones, so
 * the same question - how many jobs - had two answers in two shipped files: 2,266 here, 2,264 there,
 * and both files' own --check passing. */
const { listedPostings } = require('../../frontend/js/posting-live.js');

const ROOT = path.resolve(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const OUT = path.join(DATA, 'provider-mix.json');

const read = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const rowsOf = (json, keys) => {
  if (Array.isArray(json)) return json;
  for (const k of keys) if (Array.isArray(json[k])) return json[k];
  return [];
};

/* One fold for both sides of the comparison. "Massachusetts Institute of Technology" and
   "massachusetts institute of technology" are one name; "AT&T" and "AT T" are one name; "Fundação"
   and "Fundacao" are one name. Nothing else is folded - a match has to be the same name. */
function fold(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function build() {
  const providers = rowsOf(read('providers.json'), ['providers', 'rows']);
  const opportunities = rowsOf(read('opportunities.json'), ['opportunities', 'rows']);
  /* Distinct addresses that are still live: the postings a page lists, not the file's rows. */
  const postings = listedPostings(rowsOf(read('jobs-live.json'), ['postings', 'jobs', 'rows']));

  const bySlug = new Map();
  const byName = new Map();
  for (const p of providers) {
    const slug = String(p.slug || '').trim();
    if (!slug) continue;
    bySlug.set(slug, { courses: Number(p.course_count) || 0, internships: 0, jobs: 0, name: String(p.name || '') });
    const key = fold(p.name);
    if (key) byName.set(key, slug);
  }

  const unmatched = { internships: 0, jobs: 0 };
  /* The postings the directory has no provider for, by the name the posting itself carries. They are
     real postings and they are on the internships and jobs pages; what they do not have is a row on
     the providers page, because the providers page can only show a provider it holds. Counting them
     is what lets a page say how much of the total it is showing, instead of printing a smaller number
     with no explanation. */
  const unmatchedNames = { internships: new Map(), jobs: new Map() };
  const noteUnmatched = (kind, name) => {
    const key = String(name || '').trim() || '(no name on the row)';
    unmatchedNames[kind].set(key, (unmatchedNames[kind].get(key) || 0) + 1);
  };
  for (const o of opportunities) {
    const name = o.orgName || o.provider;
    const slug = byName.get(fold(name));
    if (!slug) { unmatched.internships += 1; noteUnmatched('internships', name); continue; }
    bySlug.get(slug).internships += 1;
  }
  for (const j of postings) {
    const name = j.company || j.orgName;
    const slug = byName.get(fold(name));
    if (!slug) { unmatched.jobs += 1; noteUnmatched('jobs', name); continue; }
    bySlug.get(slug).jobs += 1;
  }
  const nameList = (kind) => [...unmatchedNames[kind].entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name, rows]) => ({ name, rows }));

  /* Only the providers with something to say: a zero is not printed, so a provider with no
     internships and no jobs does not need a line here at all. */
  const out = {};
  for (const [slug, t] of bySlug) {
    if (t.internships || t.jobs) out[slug] = { internships: t.internships, jobs: t.jobs };
  }
  const sorted = {};
  Object.keys(out).sort().forEach((k) => { sorted[k] = out[k]; });

  return {
    file: {
      note: 'Generated by scripts/build/provider-mix.js. Internships and jobs per provider, matched on the provider name. Courses stay in providers.json as course_count. `totals` counts the postings the pages list - the rule in frontend/js/posting-live.js: distinct addresses, live rows only, the same function counts.json is built with - and how much of that the directory can name, so a page can say what it is showing; `unmatched` names the organisations a posting carries that the directory has no provider for.',
      counts: sorted,
      totals: {
        internships: opportunities.length,
        jobs: postings.length,
        internshipsWithProvider: opportunities.length - unmatched.internships,
        jobsWithProvider: postings.length - unmatched.jobs,
        providersWithInternships: Object.keys(sorted).filter((slug) => sorted[slug].internships > 0).length,
        providersWithJobs: Object.keys(sorted).filter((slug) => sorted[slug].jobs > 0).length,
      },
      unmatched: { internships: nameList('internships'), jobs: nameList('jobs') },
    },
    summary: {
      providers: bySlug.size,
      withMix: Object.keys(sorted).length,
      internshipsMatched: opportunities.length - unmatched.internships,
      internshipsTotal: opportunities.length,
      jobsMatched: postings.length - unmatched.jobs,
      jobsTotal: postings.length,
    },
  };
}

const built = build();
const body = JSON.stringify(built.file, null, 0) + '\n';

if (process.argv.includes('--check')) {
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (current !== body) {
    console.error('provider-mix.json is out of date. Run: node scripts/build/provider-mix.js');
    process.exit(1);
  }
  console.log('provider-mix.json is up to date');
} else {
  fs.writeFileSync(OUT, body);
  console.log('wrote', path.relative(ROOT, OUT));
}
console.log(JSON.stringify(built.summary, null, 2));
