'use strict';
/**
 * Rewrite the catalogue's stored skills with the matching rule the ingestion now uses.
 *
 * Why this exists: fixing the matcher in scripts/ingestion/lib/skill-match.js only changes what a
 * NEW course gets. Every row already in the catalogue keeps whatever the old substring rule wrote
 * into it, and one of those rows is a critical thinking course that publishes React because its
 * description says "automatic reactions". A shipped row carrying a false skill is the one thing
 * that must not reach a profile, so the stored rows are recomputed from the text they already hold.
 *
 * What it reads: each course's own title and description, and nothing else - the same two fields
 * the ingestion reads. The full text comes from the registry copy, which is what the seed loads and
 * what the shipped copy is projected from; the shipped copy keeps its truncated description and
 * only its `skills` change, so nothing else in a shipped row moves.
 *
 * What it writes: the same three copies scripts/enrichment/apply-course-enrichment.js keeps in
 * step - database/registry/courses-catalog.json (the source the seed loads), database/nosql, and
 * frontend/data/courses-catalog.json (what the pages read).
 *
 *   node scripts/enrichment/recompute-course-skills.js            report only
 *   node scripts/enrichment/recompute-course-skills.js --write    rewrite the three copies
 */
const fs = require('fs');
const path = require('path');
const { inferSkillsFromOwnText, splitParagraphs } = require(path.join(__dirname, '..', 'ingestion', 'lib', 'skill-match.js'));

const ROOT = path.resolve(__dirname, '..', '..');
const REGISTRY = path.join(ROOT, 'database', 'registry', 'courses-catalog.json');
const NOSQL = path.join(ROOT, 'database', 'nosql', 'courses-catalog.json');
const SHIPPED = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');

const write = process.argv.includes('--write');

const readRows = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeRows = (file, rows) => fs.writeFileSync(file, JSON.stringify(rows, null, 2) + '\n');

const registryRows = readRows(REGISTRY);
const shippedRows = readRows(SHIPPED);
const shippedById = new Map(shippedRows.map((row) => [String(row.id), row]));

/* The three cases that are the whole argument for this change, named rather than aggregated:
   a row that must lose a fragment, a row that must gain a real skill, and a row that must not
   move at all. The first is the one that reached a profile frame. */
const PROOFS = [
    { id: 'coursera-H9ijwcbvEfCdRxI8njT0XQ', why: 'published React from "automatic reactions"; must lose it' },
    { id: 'course-web-01', why: 'names its own skills and published none; must gain them' },
    { id: 'coursera-OK4S2mhbEfCCGA7lN4veKQ', why: 'says "Microsoft Excel" in its own text; must come out unchanged' },
];

let removed = 0;
let changed = 0;
let added = 0;
let same = 0;
const proofs = [];

/* Which paragraphs the catalogue shares: a paragraph on two or more courses belongs to the
   collection, not to any one course, and produces no skill at all. */
const paragraphCourses = new Map();
for (const row of registryRows) {
    for (const paragraph of splitParagraphs(row.description)) {
        paragraphCourses.set(paragraph, (paragraphCourses.get(paragraph) || 0) + 1);
    }
}

const before = new Map();
for (const row of shippedRows) before.set(String(row.id), Array.isArray(row.skills) ? row.skills.slice() : []);

for (const row of registryRows) {
    const own = splitParagraphs(row.description).filter((paragraph) => paragraphCourses.get(paragraph) === 1);
    const next = inferSkillsFromOwnText(row.title, own);
    const hadKey = Object.prototype.hasOwnProperty.call(row, 'skills');
    const was = before.get(String(row.id)) || [];
    const wasKey = was.join('|');
    const nextKey = next.join('|');
    if (wasKey === nextKey) same += 1;
    else if (!was.length && next.length) added += 1;
    else if (was.length && !next.length) removed += 1;
    else changed += 1;
    /* The catalogue's own convention: a row that teaches none of these words carries an empty
       list, except the handful of rows written before the field existed, which carry no key at
       all. Those keep no key rather than gaining one here. */
    if (next.length || hadKey) row.skills = next;
}

for (const proof of PROOFS) {
    const row = registryRows.find((r) => String(r.id) === proof.id);
    if (!row) { proofs.push({ id: proof.id, missing: true }); continue; }
    const was = before.get(proof.id) || [];
    const text = `${row.title} ${row.description || ''}`.toLowerCase();
    const trigger = was
        .map((skill) => {
            const at = text.indexOf(String(skill).toLowerCase());
            return at < 0 ? null : { skill, context: text.slice(Math.max(0, at - 40), at + skill.length + 30).trim() };
        })
        .filter(Boolean);
    proofs.push({
        id: proof.id,
        title: row.title,
        why: proof.why,
        before: was,
        after: Array.isArray(row.skills) ? row.skills : [],
        textThatDidIt: trigger,
    });
}

console.log(JSON.stringify({
    rows: registryRows.length,
    unchanged: same,
    removedAll: removed,
    changedSet: changed,
    addedFirstSkill: added,
    rowsPublishingSkillsBefore: [...before.values()].filter((s) => s.length).length,
    rowsPublishingSkillsAfter: registryRows.filter((r) => Array.isArray(r.skills) && r.skills.length).length,
    write,
}, null, 2));
console.log('\nthe three cases:');
for (const proof of proofs) console.log(JSON.stringify(proof));

if (!write) {
    console.log('\nreport only; pass --write to rewrite the three copies');
    process.exit(0);
}

writeRows(REGISTRY, registryRows);

if (fs.existsSync(NOSQL)) {
    const nosqlRows = readRows(NOSQL);
    const byId = new Map(registryRows.map((r) => [String(r.id), r]));
    for (const row of nosqlRows) {
        const from = byId.get(String(row.id));
        if (from && (Array.isArray(from.skills) || Object.prototype.hasOwnProperty.call(row, 'skills'))) {
            row.skills = Array.isArray(from.skills) ? from.skills.slice() : [];
        }
    }
    writeRows(NOSQL, nosqlRows);
}

/* The shipped copy keeps its own shape - truncated descriptions, its own key order - and only its
   skills change, so a diff of this file is the skills and nothing else. */
/* The exporter's key order, which tests/catalogue-key-order holds every copy to: `skills` sits
   before `descriptionSource` and after everything else, and a row that gains the key has to gain
   it there rather than at the end of the object. */
const withSkillsKey = (row, skills) => {
    const hadKey = Object.prototype.hasOwnProperty.call(row, 'skills');
    if (!hadKey && !skills.length) return row;
    const out = {};
    for (const key of Object.keys(row)) {
        /* A row that already carries the key keeps it exactly where it is, with the new value. */
        if (key === 'skills') { out.skills = skills; continue; }
        /* A row that gains it gains it where the exporter puts it: before descriptionSource. */
        if (key === 'descriptionSource' && !hadKey) out.skills = skills;
        out[key] = row[key];
    }
    if (!Object.prototype.hasOwnProperty.call(out, 'skills')) out.skills = skills;
    return out;
};

for (let i = 0; i < shippedRows.length; i += 1) {
    const from = registryRows.find((r) => String(r.id) === String(shippedRows[i].id));
    if (!from) continue;
    const skills = Array.isArray(from.skills) ? from.skills.slice() : [];
    if (Array.isArray(from.skills) || Object.prototype.hasOwnProperty.call(shippedRows[i], 'skills')) {
        shippedRows[i] = withSkillsKey(shippedRows[i], skills);
    }
}
writeRows(SHIPPED, shippedRows);

console.log('\nwritten:', path.relative(ROOT, REGISTRY), fs.existsSync(NOSQL) ? path.relative(ROOT, NOSQL) : '(no nosql copy)', path.relative(ROOT, SHIPPED));
