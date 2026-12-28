#!/usr/bin/env node
/* Recompute the skills the shipped postings carry, with the collector's own rule.
 *
 * The vocabulary the posting collector reads is a file (database/mongodb/ats_keywords.json and
 * database/mongodb/ats-jobs-skills.json). A posting's `skills` are written once, when the posting is
 * collected, so extending the vocabulary leaves every posting already shipped with the skills it was
 * given under the old list: on 23 December the CV check knew 321 skills and the postings beside it
 * carried 166, most of them technical, and a marketing CV was matched against a corpus that could
 * not name its work.
 *
 * This applies skillsFromText - the collector's own function, not a second copy of the rule - to the
 * text each posting already stores, and writes both copies of the jobs file or neither. A posting
 * whose skills do not change is not rewritten, so the diff is the postings the vocabulary actually
 * reached.
 *
 *   node scripts/ci/recompute-posting-skills.js           report only
 *   node scripts/ci/recompute-posting-skills.js --write   rewrite both copies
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

/* The fields the collector reads a posting's skills from. Same two, same order, as the ingestion. */
function textOf(job) {
    return `${job.title || ''} ${job.description || ''}`;
}

/* The disciplines this run is asked about, so the report says what the vocabulary reached rather
   than only how many rows moved. A term is counted when a posting lists it. */
const DISCIPLINES = {
    marketing: ['SEO', 'Digital Marketing', 'Content Marketing', 'Social Media Marketing', 'Email Marketing',
        'Copywriting', 'Brand Management', 'Brand Strategy', 'Market Research', 'Google Analytics',
        'Marketing Analytics', 'CRM', 'HubSpot', 'Mailchimp', 'Public Relations', 'Advertising',
        'Google Ads', 'Content Strategy', 'SEM'],
    design: ['UI Design', 'UX Design', 'User Research', 'Figma', 'Photoshop', 'Illustrator', 'Typography',
        'Wireframing', 'Prototyping', 'Graphic Design', 'Visual Design', 'Interaction Design',
        'Design Systems', 'Brand Identity', 'Accessibility'],
    health: ['Healthcare', 'Clinical', 'Public Health', 'Nursing', 'Patient Care', 'Epidemiology',
        'Health Informatics', 'HIPAA', 'Telehealth', 'Pharmacology'],
    education: ['Teaching', 'Assessment', 'Literacy', 'Pedagogy', 'E-Learning', 'Instructional Design'],
    business: ['Project Management', 'Business Analysis', 'Stakeholder Management', 'Agile', 'Scrum',
        'Budgeting', 'Financial Analysis', 'Supply Chain', 'Operations Management', 'Customer Service',
        'Sales', 'Negotiation', 'Risk Management', 'Business Development', 'KPI', 'Account Management',
        'Forecasting', 'Procurement', 'Compliance'],
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

loadKeywords();

const docs = COPIES.map((rel) => ({ rel, doc: JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) }));
const jobsOf = (doc) => (Array.isArray(doc) ? doc : doc.jobs || []);
const counts = { rows: 0, changed: 0, gained: 0, lost: 0 };
const before = new Set();
const after = new Set();
const gainedBy = {};

/* A row is recomputed only when it says a text path wrote it. A tag-derived row's skills came from
   the board and cannot be recomputed from text at all, and an unmarked row has no proof of either -
   so both are left alone and counted, which is how the unexplained set stays a number rather than a
   silence. See scripts/ci/backfill-skills-source.js for how a row earns the mark. */
const provenance = { text: 0, tags: 0, unmarked: 0 };

for (const { doc } of docs.slice(0, 1)) {
    for (const job of jobsOf(doc)) {
        counts.rows += 1;
        const source = job.skills_source === 'text' || job.skills_source === 'tags' ? job.skills_source : 'unmarked';
        provenance[source] += 1;
        if (source !== 'text') continue;
        for (const skill of job.skills || []) before.add(String(skill));
        const next = skillsFromText(textOf(job));
        for (const skill of next) after.add(String(skill));
        if (!same(job.skills || [], next)) {
            counts.changed += 1;
            const added = next.filter((s) => !(job.skills || []).includes(s));
            const removed = (job.skills || []).filter((s) => !next.includes(s));
            if (added.length) counts.gained += 1;
            if (removed.length) counts.lost += 1;
            for (const s of added) gainedBy[s] = (gainedBy[s] || 0) + 1;
        }
    }
}

console.log(JSON.stringify({
    rows: counts.rows,
    textDerived: provenance.text,
    tagDerived: provenance.tags,
    unmarked: provenance.unmarked,
    changed: counts.changed,
    gainedSkills: counts.gained,
    lostSkills: counts.lost,
    distinctBefore: before.size,
    distinctAfter: after.size,
    write: WRITE,
}, null, 1));

console.log('skills gained, most postings first:');
Object.entries(gainedBy).sort((a, b) => b[1] - a[1]).slice(0, 20)
    .forEach(([skill, n]) => console.log(`  ${String(n).padStart(4)}  ${skill}`));

const fieldRows = (skills) => {
    const set = new Set(skills.map((s) => String(s).toLowerCase()));
    return Object.fromEntries(Object.entries(DISCIPLINES).map(([field, terms]) =>
        [field, terms.filter((t) => set.has(t.toLowerCase())).length]));
};

console.log('discipline terms the postings list, before:', JSON.stringify(fieldRows([...before])));
console.log('discipline terms the postings list, after: ', JSON.stringify(fieldRows([...after])));

if (!WRITE) {
    console.log('\nreport only; pass --write to rewrite both copies');
    process.exit(0);
}

/* A recompute that takes skills away is not a recompute, it is a different vocabulary writing over
   the one the postings were collected with. Measured on 23 December: applying skillsFromText to the
   stored text would change 1,869 of 2,266 postings, take a skill off 1,826 of them and cut the
   distinct skills from 166 to 63, because the collector's current function does not reproduce what
   the shipped rows carry (154 of the 166 stored skills are in the list it reads, and the rest are
   phrases it does not match the same way). That is a question about which rule wrote the shipped
   rows, not a repair, so this refuses to write it without someone saying so out loud. */
if (counts.lost > 0 && !process.argv.includes('--allow-loss')) {
    console.error(`refusing to write: ${counts.lost} posting(s) would lose a skill and the distinct skills would fall from ${before.size} to ${after.size}. `
        + 'Pass --allow-loss only when that is the decision, not to make the run finish.');
    process.exit(1);
}

/* Both copies or neither: the two files are the same document in two places, and a recompute that
   lands in one of them is the drift the catalogue writer exists to prevent. */
for (const { rel, doc } of docs) {
    for (const job of jobsOf(doc)) {
        if (job.skills_source !== 'text') continue;
        const next = skillsFromText(textOf(job));
        if (!same(job.skills || [], next)) job.skills = next;
    }
}
for (const { rel, doc } of docs) {
    const file = path.join(ROOT, rel);
    fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
    console.log(`wrote ${rel}`);
}
console.log(`rewrote ${counts.changed} posting(s) in ${docs.length} copies`);
