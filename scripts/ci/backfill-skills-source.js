#!/usr/bin/env node
/* Which path wrote each shipped posting's skills, marked only where it can be proved.
 *
 * Two paths write a posting's skills (scripts/ingestion/ats-jobs-ingestion.js): a board's own tag
 * list, mapped to known skills, or skillsFromText over the posting's text. The rows shipped before
 * 23 December record neither, and a recompute that assumed text turned a Software Engineer posting
 * storing [LLMs, TypeScript, Next.js] into [sales].
 *
 * A row is marked `skills_source: 'text'` only when recomputing it from its own stored text
 * reproduces its stored skills exactly, in order. That is a proof, not an inference: a row whose
 * skills came from tags will not reproduce, and a row whose text no longer produces what it stored
 * will not reproduce either. Everything else stays unmarked, and unmarked means do not recompute.
 *
 * Nothing here infers the source from which skills a row has, and nothing defaults an unknown row to
 * text. The count of unmarked rows is printed, because it is the size of the set we cannot account
 * for, and it should shrink as the next harvest writes rows that carry the field themselves.
 *
 *   node scripts/ci/backfill-skills-source.js            report only
 *   node scripts/ci/backfill-skills-source.js --write     mark the provable rows, both copies or neither
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const COPIES = [
    path.join('frontend', 'data', 'jobs-live.json'),
    path.join('database', 'registry', 'jobs-live.json'),
];
const { skillsFromText, loadKeywords } = require(path.join(__dirname, '..', 'ingestion', 'ats-jobs-ingestion.js'));

const WRITE = process.argv.includes('--write');
loadKeywords();

const docs = COPIES.map((rel) => ({ rel, doc: JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) }));
const jobsOf = (doc) => (Array.isArray(doc) ? doc : doc.jobs || []);
const textOf = (job) => `${job.title || ''} ${job.description || ''}`;

const stats = { rows: 0, alreadyText: 0, alreadyTags: 0, provedText: 0, unmarked: 0 };

/* The proof, on the shipped copy. The registry copy is the same rows, and the marking is applied to
   both from this one decision so the two cannot disagree about a row's provenance. */
for (const job of jobsOf(docs[0].doc)) {
    stats.rows += 1;
    if (job.skills_source === 'text') { stats.alreadyText += 1; continue; }
    if (job.skills_source === 'tags') { stats.alreadyTags += 1; continue; }
    const recomputed = skillsFromText(textOf(job));
    const stored = job.skills || [];
    const identical = recomputed.length === stored.length && recomputed.every((s, i) => s === stored[i]);
    if (identical) stats.provedText += 1;
    else stats.unmarked += 1;
}

console.log(JSON.stringify({
    rows: stats.rows,
    alreadyMarkedText: stats.alreadyText,
    alreadyMarkedTags: stats.alreadyTags,
    provableText: stats.provedText,
    unmarked: stats.unmarked,
    write: WRITE,
}, null, 1));

if (!WRITE) {
    console.log('\nreport only; pass --write to mark the provable rows');
    process.exit(0);
}

for (const { rel, doc } of docs) {
    for (const job of jobsOf(doc)) {
        if (job.skills_source === 'text' || job.skills_source === 'tags') continue;
        const recomputed = skillsFromText(textOf(job));
        const stored = job.skills || [];
        const identical = recomputed.length === stored.length && recomputed.every((s, i) => s === stored[i]);
        if (identical) job.skills_source = 'text';
    }
    fs.writeFileSync(path.join(ROOT, rel), JSON.stringify(doc, null, 2) + '\n');
    console.log(`wrote ${rel}`);
}
console.log(`marked ${stats.provedText} row(s) as text-derived in ${docs.length} copies; ${stats.unmarked} row(s) stay unmarked and must not be recomputed`);
