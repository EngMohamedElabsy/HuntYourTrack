'use strict';
/*
 * Is a course's description about the course it is attached to?
 *
 * WHY THIS EXISTS, AND WHY IT REFUSES NOTHING. The defence against text that is not about its
 * subject is a list of 43 gambling, pharma and link-farm words (scripts/ci/no-foreign-text.js) and
 * the page-versus-row gate (scripts/ingestion/lib/page-identity.js). The list catches the spam that
 * has already been seen; the gate catches a page that is about something else before any field is
 * taken from it. What neither catches is a description written in a language the list does not
 * cover, on a page the gate passes. This file is the measurement of whether a subject test could
 * catch that, and the answer it produces is no: every signal that catches the real case would blank
 * honest descriptions by the hundred.
 *
 * The numbers are in MEASURED below and they are the reason this is a report and not a refusal. A
 * card with a bad description is a bug; a card with no description is a hole, and a gate that trades
 * the second for the first on the strength of a word overlap is not a gate anyone should trust.
 *
 * THREE SIGNALS, each one a thing a person can check by reading the two texts:
 *
 *   overlap    the description's distinctive words and the row's own words (title, provider,
 *              skills, track, faculty). Honest descriptions share almost nothing with their title:
 *              "The programme has been awarded the prestigious international ACBSP (USA) quality
 *              accreditation" is the description of "Business and Finance" and shares no word with
 *              it. This is the signal the idea rests on and it is the one that fails.
 *   unknown    the description's words and the vocabulary of the catalogue's own descriptions.
 *              Spam uses words no course description uses ("gacor", "qris", "qqpalace"); so does an
 *              honest description in Czech, Chinese or Russian, which is what makes this expensive.
 *   pitch      the description sells something: calls to action, a contact channel, a money claim.
 *              "Earn 500 dollars a day from home, click the link" is not about a course. This one
 *              costs nothing measured, and it is the only signal that catches the English case the
 *              word list misses. It is still a word list, which is why it is here as evidence and
 *              not as a rule.
 *
 *   node scripts/ci/description-subject.js            # measure every signal, print what each refuses
 *   node scripts/ci/description-subject.js --json     # the same, machine-readable
 *   node scripts/ci/description-subject.js --samples  # print more of what each signal would refuse
 *
 * It writes nothing and exits 0. There is no --strict: a check that can fail the build on a word
 * overlap is the crying-wolf guard this file exists to argue against.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE = path.join(ROOT, 'frontend', 'data', 'courses-catalog.json');
const PAGE_READS = path.join(ROOT, 'database', 'registry', 'page-reads', 'courses.json');

/* Function words and the words every course description carries. The catalogue publishes in
 * twenty languages and the list is deliberately shallow: it is a filter for "which words name the
 * subject", not a dictionary, and a word it misses only makes the overlap signal less likely to
 * fire, which is the safe direction for a signal that is already too eager. */
const STOPWORDS = new Set(`
the and for with that this from your you our their they will can are was were been being have has
had not but all any each more most other some such only also into over under about than then them
these those there where when what which who whom how why its his her hers ours yours theirs mine
dont doesnt didnt youll well thats whats just like make made take taken give given know known want
wants need needs learn learning course courses program programmes programm degree degrees student
students university college school department faculty institute study studies studied level online
free certificate certificates specialization track module modules class classes seminar workshop
training formation formacion programa programas curso cursos diplomado diplomatura master maestria
magister bachelor bachelors undergraduate postgraduate graduate doctoral doctorate phd mba bsc msc
ba ma academy academica academic campus education educational educacion ensino ensenanza teaching
taught teacher professor learners learner participants participant skills skill topics topic
covered outcomes outcome overview introduction descripcion description about general basics basic
fundamentals advanced complete comprehensive practical theory practice professional professionals
career careers industry industries field fields area areas work works working job jobs role roles
business management marketing design development developed develop research project projects
applied apply application applications support systems system technology technologies data digital
international national regional local public private social global modern new latest current world
wide
`.trim().split(/\s+/));

/* What a page sells with. Every phrase here is one a course description can legitimately use
 * ("apply now" is on half the providers' pages), which is why the signal needs three of them at
 * once rather than one. */
const CALLS_TO_ACTION = [
    'click here', 'click the link', 'click below', 'buy now', 'order now', 'shop now', 'sign up',
    'subscribe', 'apply now', 'call now', 'call us', 'contact us', 'whatsapp', 'telegram', 'dm us',
    'join now', 'book now', 'get started', 'limited time', 'act now', "don't miss", 'dont miss',
    'visit our', 'reach us', 'message us', 'start earning', 'start today'
];
const MONEY_CLAIMS = [
    'guaranteed', 'risk free', 'risk-free', 'no experience needed', 'no experience required',
    '% off', '100% free', 'earn money', 'make money', 'extra income', 'passive income',
    'per day', 'a day', 'investment plan', 'click to earn', 'payout', 'profit'
];
const CONTACT_CHANNELS = [
    /\b[\w.+-]+@[\w-]+\.[\w.]{2,}\b/i,
    /\bhttps?:\/\//i,
    /\bwww\.[\w-]+/i,
    /(?:^|[^\d])\+?\d[\d\s().-]{7,}\d/
];

const MIN_DISTINCTIVE = 5;
const MIN_DF = 2;

/** Fold to the words a comparison can use: no case, no accents, no punctuation. */
function fold(text) {
    return String(text === null || text === undefined ? '' : text)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

const words = (text) => fold(text).split(' ').filter(Boolean);

/** The words of a text that could name a subject: long enough to be a name, not a function word. */
function distinctive(text) {
    return [...new Set(words(text).filter((word) => word.length >= 4 && !STOPWORDS.has(word) && !/^\d+$/.test(word)))];
}

/** The script a text is written in, so a description is judged against descriptions like it. */
function scriptOf(text) {
    const value = String(text || '');
    if (/[\u4e00-\u9fff\u3400-\u4dbf]/.test(value)) return 'han';
    if (/[\u3040-\u30ff]/.test(value)) return 'kana';
    if (/[\uac00-\ud7af]/.test(value)) return 'hangul';
    if (/[\u0400-\u04ff]/.test(value)) return 'cyrillic';
    if (/[\u0600-\u06ff]/.test(value)) return 'arabic';
    if (/[\u0e00-\u0e7f]/.test(value)) return 'thai';
    if (/[\u0900-\u097f]/.test(value)) return 'deva';
    if (/[\u0370-\u03ff]/.test(value)) return 'greek';
    return 'latin';
}

/**
 * The vocabulary of the catalogue's own descriptions, per script: how many descriptions use each
 * word. Deterministic, offline, and built from the tree every run, so two runs on the same tree
 * give the same numbers.
 */
function buildVocabulary(descriptions) {
    const byScript = new Map();
    for (const description of descriptions) {
        const script = scriptOf(description);
        if (!byScript.has(script)) byScript.set(script, new Map());
        const table = byScript.get(script);
        for (const word of new Set(distinctive(description))) table.set(word, (table.get(word) || 0) + 1);
    }
    return byScript;
}

/**
 * Judge one description against the row it is attached to.
 *
 * @param {string} description
 * @param {{title?: string, provider?: string, track?: string, faculty?: string, skills?: string[]}} row
 * @param {Map<string, Map<string, number>>} vocabulary from buildVocabulary()
 * @returns {{signals: string[], detail: object}}
 */
function judge(description, row, vocabulary) {
    const text = String(description || '');
    const lower = text.toLowerCase();
    const words_ = distinctive(text);
    const signals = [];
    const detail = {};

    const source = row || {};
    const rowWords = new Set([
        ...words(source.title || ''),
        ...words(source.provider || ''),
        ...words(source.track || ''),
        ...words(source.faculty || ''),
        ...(Array.isArray(source.skills) ? source.skills.flatMap(words) : [])
    ]);
    const shared = words_.filter((word) => rowWords.has(word));
    detail.overlap = { shared: shared.length, of: words_.length, ratio: words_.length ? shared.length / words_.length : 1 };
    if (words_.length >= MIN_DISTINCTIVE && shared.length === 0) signals.push('overlap');

    const table = (vocabulary && vocabulary.get(scriptOf(text))) || new Map();
    const known = words_.filter((word) => (table.get(word) || 0) >= MIN_DF).length;
    detail.unknown = { known, of: words_.length, ratio: words_.length ? known / words_.length : 1 };
    if (words_.length >= MIN_DISTINCTIVE && known / words_.length < 0.5) signals.push('unknown');

    const calls = CALLS_TO_ACTION.filter((phrase) => lower.includes(phrase)).length;
    const money = MONEY_CLAIMS.filter((phrase) => lower.includes(phrase)).length;
    const contacts = CONTACT_CHANNELS.filter((pattern) => pattern.test(text)).length;
    detail.pitch = { calls, money, contacts };
    if (calls >= 3 || (calls >= 2 && contacts >= 1) || (money >= 2 && calls >= 1)) signals.push('pitch');

    return { signals, detail };
}

// --- the measurement ---------------------------------------------------------------------------

function readJson(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** The descriptions the catalogue ships, with the row each one belongs to. */
function shippedDescriptions() {
    return readJson(CATALOGUE)
        .filter((row) => row && String(row.description || '').trim())
        .map((row) => ({ id: String(row.id), description: String(row.description), row }));
}

/** The descriptions the enrichment read off a page, judged against the row they would fill. */
function readDescriptions() {
    const rows = new Map(readJson(CATALOGUE).map((row) => [String(row.id), row]));
    const state = readJson(PAGE_READS);
    return Object.values(state.records || {})
        .filter((record) => record && record.fields && record.fields.description && record.fields.description.value && rows.get(String(record.id)))
        .map((record) => ({ id: String(record.id), description: String(record.fields.description.value), row: rows.get(String(record.id)) }));
}

function measure(items, vocabulary) {
    const counts = { overlap: 0, unknown: 0, pitch: 0, any: 0, judged: 0 };
    const samples = { overlap: [], unknown: [], pitch: [] };
    for (const item of items) {
        if (distinctive(item.description).length < MIN_DISTINCTIVE) continue;
        counts.judged += 1;
        const { signals } = judge(item.description, item.row, vocabulary);
        if (signals.length) counts.any += 1;
        for (const signal of signals) {
            counts[signal] += 1;
            if (samples[signal].length < 40) samples[signal].push(item);
        }
    }
    return { counts, samples };
}

function report(label, result) {
    const { counts } = result;
    console.log(`\n${label}: ${counts.judged} descriptions with ${MIN_DISTINCTIVE}+ distinctive words`);
    console.log(`  overlap (no word shared with the row): ${counts.overlap}`);
    console.log(`  unknown (half its words absent from the catalogue's own descriptions): ${counts.unknown}`);
    console.log(`  pitch (calls to action, a contact channel, a money claim): ${counts.pitch}`);
    console.log(`  any signal: ${counts.any}`);
}

function main() {
    const asJson = process.argv.includes('--json');
    const samples = process.argv.includes('--samples');
    const shipped = shippedDescriptions();
    const vocabulary = buildVocabulary(shipped.map((item) => item.description));
    const reads = readDescriptions();
    const a = measure(shipped, vocabulary);
    const b = measure(reads, vocabulary);
    if (asJson) {
        console.log(JSON.stringify({ shipped: a.counts, pageReads: b.counts }, null, 2));
        return;
    }
    report('the shipped catalogue', a);
    report('the page-read corpus', b);
    if (samples) {
        for (const [name, result] of [['shipped', a], ['page-reads', b]]) {
            for (const signal of ['overlap', 'unknown', 'pitch']) {
                console.log(`\n-- ${name} / ${signal}`);
                for (const item of result.samples[signal].slice(0, 8)) {
                    console.log(`   ${item.id.slice(0, 40)} | ${String(item.row.title || '').slice(0, 34)} | ${item.description.slice(0, 100).replace(/\s+/g, ' ')}`);
                }
            }
        }
    }
}

if (require.main === module) main();

module.exports = { judge, buildVocabulary, distinctive, scriptOf, fold, CALLS_TO_ACTION, MONEY_CLAIMS, CONTACT_CHANNELS, STOPWORDS };
