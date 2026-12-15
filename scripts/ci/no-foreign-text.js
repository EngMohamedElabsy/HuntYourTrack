'use strict';
/*
 * A row's text has to be about its own subject.
 *
 * The failure this exists to stop: course-universidad-mayor-a89161, a Universidad Mayor
 * "Diplomado - Postgrados" row whose description is Indonesian slot-betting copy and whose card
 * image is a gambling poster, both taken from the university's own page during a fetch that
 * returned a spam document. Nothing in the pipeline asked whether the page was about the course.
 *
 * The rule is self-consistency, never foreignness. The catalogue carries 1,757 Arabic rows and
 * hundreds of Spanish, French, German, Russian and Chinese ones, and a check that rejects text for
 * not being English rejects all of them. What a legitimate row always has is agreement with
 * itself: its title, its description and its provider's country name the same language. A spam
 * page disagrees with the row it was pasted onto, and it carries tokens no course uses.
 *
 * Three gates, in order of how much they can be trusted:
 *   spam        a curated lexicon of gambling, pharma, adult and link-farm wording, matched on
 *               word boundaries so "specialists" is not "cialis" and "time slot" is not a casino.
 *               Any hit fails the row. This is the gate that catches the real case.
 *   language    the description's language must equal the title's language when both can be
 *               measured with confidence, and a disagreement across language families fails the
 *               row. A disagreement inside one family (French read as Spanish) is a warning: the
 *               detector is allowed to be unsure, the pipeline is not allowed to be silent.
 *   anchor      when the title is too short to measure, the description's language must be one
 *               the row already speaks: its declared language, or a language of the provider's
 *               country. Failing this holds the row for review instead of shipping it.
 *
 * Nothing here rewrites text, guesses a language for a row, or drops a row. A failing row is
 * reported with the field, the words and the rule, so the fix is a decision and not a mystery.
 *
 * What a hold would cost, and why nothing is held today. A hold is meant to withhold the field and
 * keep the row. It cannot do only that: backend/lib/dataset-files.js buildCourseDescriptionShards()
 * gates the detail shard on the card excerpt - `if (!excerpt.endsWith('\u2026')) continue;` - and the
 * excerpt and the full text come from one registry description, so blanking the field removes the
 * detail text with it. On the tree this was written against, 15 of the 49 held course rows carried a
 * shard entry, and descriptionEntries sat exactly on its floor (5,928 of 5,928, tolerance 0), so the
 * first of those 15 would fail scripts/ci/data-floor.js --no-loss and the export's own
 * DESCRIPTIONS_FLOOR check. The fix is to build a shard because a course has text, not because its
 * excerpt happens to be truncated. That changes what a shard means, touches the export path that
 * writes shipped data, and needs a seeded database to prove, so it is not in this change. Until it
 * lands this guard reports and nothing is held: the rows ship with their text while the mechanism
 * is built properly.
 *
 * A zero here is not a dead check. On the tree this landed against, the report is fail 0, hold 62 -
 * fail 0 because the purge commit removed the spam description first. A later reader who sees
 * "0 fails" should read it as "the purge got there first", not as "the rules found nothing wrong".
 *
 *   node scripts/ci/no-foreign-text.js            # report every row that fails
 *   node scripts/ci/no-foreign-text.js --json     # same, machine-readable
 *   node scripts/ci/no-foreign-text.js --strict   # exit 1 when any row fails, for CI
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');

// --- the lexicon -----------------------------------------------------------------------------
// Word-boundary patterns. Every entry is a phrase no course, job or provider page uses about
// itself; the list is deliberately short so a real row never trips it by accident.
const SPAM = [
    'togel', 'judi(?:\\s+online)?', 'gacor', 'maxwin', 'qris', 'sbobet', 'sbotop', 'parlay',
    'taruhan', 'bandarq', 'situs\\s+(?:slot|judi|togel)',
    'slot\\s+(?:gacor|online|deposit|dana|pulsa|qris|viral|maxwin|resmi|terpercaya|bonus)',
    '(?:link|agen|daftar|login|rtp|pola|bocoran)\\s+slot', 'rtp\\s+live', 'qqpalace',
    'pg\\s*soft', 'pragmatic\\s*play', 'joker\\s*123', 'idn\\s*poker', 'dewa\\s*poker',
    'mix\\s*parlay', 'link\\s+alternatif', 'free\\s*spins', 'welcome\\s*bonus',
    'casino\\s*online', 'online\\s*casino', 'poker\\s*online', 'sportsbook',
    '1xbet', 'melbet', 'mostbet', 'dafabet', '22bet', 'bet365', 'parimatch',
    'viagra', 'cialis', 'levitra', 'tramadol', 'xanax', 'no\\s+prescription',
    'escort\\s+(?:service|girls?|agency)', 'call\\s*girls?', 'adult\\s*dating',
    'buy\\s+backlinks', 'guest\\s+post\\s+service',
].map((source) => ({ source, pattern: new RegExp(`(?<![\\p{L}\\p{N}_])${source}(?![\\p{L}\\p{N}_])`, 'iu') }));

// --- languages -------------------------------------------------------------------------------
// Script first: a script is not ambiguous the way a short Latin sentence is.
const SCRIPTS = [
    ['Latin', [[0x41, 0x5a], [0x61, 0x7a], [0xc0, 0x24f], [0x1e00, 0x1eff]]],
    ['Arabic', [[0x600, 0x6ff], [0x750, 0x77f], [0xfb50, 0xfdff], [0xfe70, 0xfeff]]],
    ['Cyrillic', [[0x400, 0x4ff], [0x500, 0x52f]]],
    ['Han', [[0x4e00, 0x9fff], [0x3400, 0x4dbf]]],
    ['Kana', [[0x3040, 0x30ff]]],
    ['Hangul', [[0xac00, 0xd7af], [0x1100, 0x11ff], [0x3130, 0x318f]]],
    ['Thai', [[0xe00, 0xe7f]]],
    ['Devanagari', [[0x900, 0x97f]]],
    ['Bengali', [[0x980, 0x9ff]]],
    ['Greek', [[0x370, 0x3ff]]],
    ['Hebrew', [[0x590, 0x5ff]]],
];
const SCRIPT_LANGUAGE = { Arabic: 'ar', Cyrillic: 'ru', Han: 'zh', Kana: 'ja', Hangul: 'ko', Thai: 'th', Devanagari: 'hi', Bengali: 'bn', Greek: 'el', Hebrew: 'he' };

const STOPWORDS = {
    en: 'the and of to in is for you with on that this are be as it your by or from an at will can which not have more their our we all'.split(' '),
    es: 'el la los las de del que y en un una para por con se su al es como más pero sus le ya o este esta entre cuando muy sin sobre también hasta hay donde desde todo nos durante todos uno les ni contra otros ese eso ante ellos esto'.split(' '),
    pt: 'o a os as de do da dos das que e em um uma para por com se seu sua ao é como mais mas seus nao não este esta entre quando muito sem sobre também até há onde desde todo nos durante todos lhe nem outro são'.split(' '),
    fr: 'le la les de des du et en un une pour par avec se sur au aux ce cette ces qui que est sont dans plus pas ne vous nous il elle ils elles leur leurs mais ou où donc car son sa ses notre votre'.split(' '),
    it: 'il lo la i gli le di del della dei delle e in un uno una per con su che è sono non più come anche questo questa tra fra al alla ai alle dal dalla nel nella si ci mi ti'.split(' '),
    de: 'der die das und den dem des ein eine einer eines zu zur zum mit von für auf im ist sind nicht auch als bei aus nach wie oder aber nur noch sich wir sie ihr ihre werden wird wurde haben hat hatte kann können'.split(' '),
    nl: 'de het een en van in op te dat die voor met zijn is niet aan er ook als bij maar om dan uit nog worden wordt hebben heeft deze dit door over tot hun wij'.split(' '),
    id: 'yang dan di ke dari untuk dengan pada ini itu tidak akan dalam juga ada karena bisa sudah lebih atau oleh kita kami mereka anda saya sebagai saat setelah sebelum hanya saja jika bahwa kepada seperti antara'.split(' '),
    tr: 've bir bu da de için ile olan olarak gibi daha çok en son kadar ancak veya her hem ne var yok ise olur olduğu kendi biz siz onlar'.split(' '),
    pl: 'i w na z do nie że się to jest o jak ale po co tak za od przez oraz dla tego jako tym być są może który która które'.split(' '),
    ro: 'și în de la cu pe un o care este sunt pentru din nu se mai ca fi cel cei cele lui ei ale al ai fost'.split(' '),
    sv: 'och i att det som en på är av för med till den har de inte om ett han hon vi ni dem från eller'.split(' '),
    da: 'og i at det som en på er af for med til den har de ikke om et han hun vi dem fra eller'.split(' '),
    cs: 'a v se na je že to s z do pro by ale jak po co tak za od jako jsou který která které být může'.split(' '),
    hu: 'a az és hogy nem is egy van ez meg de csak már mint még el fel ki be ha vagy pedig'.split(' '),
    fi: 'ja on ei se että hän oli ovat mutta kun niin myös tai jos joka sen tämä'.split(' '),
    ca: 'el la els les de del que i en un una per amb se al és com més però els seus aquest aquesta entre quan molt'.split(' '),
    vi: 'và của là có trong cho một không những các được người này với để khi từ đến về như bạn chúng tôi họ sẽ đã cũng'.split(' '),
};
const STOP = Object.fromEntries(Object.entries(STOPWORDS).map(([code, list]) => [code, new Set(list)]));

// A family is the tolerance the detector is allowed: French read as Spanish is the same page
// read two ways; Indonesian read as Spanish is two different documents.
const FAMILY = {
    en: 'germanic', de: 'germanic', nl: 'germanic', sv: 'germanic', da: 'germanic',
    es: 'romance', pt: 'romance', fr: 'romance', it: 'romance', ro: 'romance', ca: 'romance',
    pl: 'slavic', cs: 'slavic', ru: 'slavic', uk: 'slavic',
    id: 'malay', tr: 'turkic', hu: 'uralic', fi: 'uralic', vi: 'austroasiatic',
    ar: 'semitic', he: 'semitic', fa: 'iranian', hi: 'indic', bn: 'indic',
    zh: 'cjk', ja: 'cjk', ko: 'cjk', th: 'tai', el: 'hellenic',
};
const LANGUAGE_NAMES = {
    english: 'en', spanish: 'es', 'español': 'es', portuguese: 'pt', 'português': 'pt', french: 'fr',
    'français': 'fr', german: 'de', deutsch: 'de', italian: 'it', italiano: 'it', dutch: 'nl',
    nederlands: 'nl', indonesian: 'id', malay: 'ms', turkish: 'tr', 'türkçe': 'tr', polish: 'pl',
    romanian: 'ro', vietnamese: 'vi', swedish: 'sv', danish: 'da', czech: 'cs', hungarian: 'hu',
    finnish: 'fi', catalan: 'ca', arabic: 'ar', 'العربية': 'ar', chinese: 'zh', mandarin: 'zh',
    japanese: 'ja', korean: 'ko', russian: 'ru', thai: 'th', hindi: 'hi', bengali: 'bn',
    greek: 'el', hebrew: 'he', urdu: 'ur', persian: 'fa', norwegian: 'no', ukrainian: 'uk',
};
// The languages a country's own institutions publish in. Only ever used to hold a row whose
// title is too short to measure, never to reject a row that agrees with itself.
const COUNTRY_LANGUAGES = {
    Chile: ['es'], Spain: ['es', 'ca'], Mexico: ['es'], Argentina: ['es'], Colombia: ['es'],
    Peru: ['es'], 'United States': ['en', 'es'], 'United Kingdom': ['en'], Canada: ['en', 'fr'],
    Australia: ['en'], Ireland: ['en'], France: ['fr'], Germany: ['de'], Austria: ['de'],
    Switzerland: ['de', 'fr', 'it'], Italy: ['it'], Portugal: ['pt'], Brazil: ['pt'],
    Netherlands: ['nl'], Belgium: ['nl', 'fr'], Denmark: ['da'], Sweden: ['sv'], Norway: ['no'],
    Finland: ['fi', 'sv'], Poland: ['pl'], 'Czech Republic': ['cs'], Czechia: ['cs'],
    Slovakia: ['sk'], Hungary: ['hu'], Romania: ['ro'], Bulgaria: ['bg'], Greece: ['el'],
    Croatia: ['hr'], Serbia: ['sr'], Slovenia: ['sl'], Estonia: ['et'], Latvia: ['lv'],
    Lithuania: ['lt'], Ukraine: ['uk', 'ru'], Russia: ['ru'], Turkey: ['tr'],
    Israel: ['he', 'ar', 'en'], Egypt: ['ar', 'en'], 'Saudi Arabia': ['ar'], 'United Arab Emirates': ['ar', 'en'],
    Jordan: ['ar'], Lebanon: ['ar', 'fr', 'en'], Morocco: ['ar', 'fr'], Tunisia: ['ar', 'fr'],
    Qatar: ['ar', 'en'], Kuwait: ['ar', 'en'], India: ['en', 'hi', 'bn', 'ta', 'te'],
    Pakistan: ['en', 'ur'], Bangladesh: ['bn', 'en'], China: ['zh'], Taiwan: ['zh'],
    'Hong Kong': ['zh', 'en'], Japan: ['ja'], 'South Korea': ['ko'], Thailand: ['th'],
    Vietnam: ['vi'], Indonesia: ['id'], Malaysia: ['ms', 'en', 'zh'], Singapore: ['en', 'zh'],
    Philippines: ['en', 'tl'], 'South Africa': ['en', 'af'], Nigeria: ['en'], Kenya: ['en', 'sw'],
    Ethiopia: ['am', 'en'], Ghana: ['en'],
};

const WORD = /[^\W\d_]+/gu;
const CACHE = new Map();

function scriptCounts(text) {
    const counts = {};
    for (const char of text) {
        if (!/\p{L}/u.test(char)) continue;
        const code = char.codePointAt(0);
        const hit = SCRIPTS.find(([, ranges]) => ranges.some(([a, b]) => code >= a && code <= b));
        const name = hit ? hit[0] : 'Other';
        counts[name] = (counts[name] || 0) + 1;
    }
    return counts;
}

/** the language a piece of text is in, and how sure the measurement is (0 to 1) */
function languageOf(text) {
    const value = String(text || '').trim();
    if (!value) return { code: null, confidence: 0 };
    const cached = CACHE.get(value.slice(0, 300));
    if (cached) return cached;
    const counts = scriptCounts(value);
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    if (!total) return { code: null, confidence: 0 };
    const [script, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    let result;
    if (script !== 'Latin' && SCRIPT_LANGUAGE[script]) {
        result = { code: SCRIPT_LANGUAGE[script], confidence: count / total };
    } else {
        const words = (value.toLowerCase().match(WORD) || []);
        if (words.length < 6) return { code: null, confidence: 0 };
        const scored = Object.entries(STOP)
            .map(([code, set]) => [code, words.filter((w) => set.has(w)).length])
            .sort((a, b) => b[1] - a[1]);
        const [code, hits] = scored[0];
        const runnerUp = scored[1][1];
        result = hits < 3
            ? { code: null, confidence: 0 }
            : { code, confidence: Math.min(1, hits / 12 + (hits - runnerUp) / 12) };
    }
    if (CACHE.size < 50000) CACHE.set(value.slice(0, 300), result);
    return result;
}

const codeFor = (value) => {
    if (!value) return null;
    const key = String(value).trim().toLowerCase();
    return LANGUAGE_NAMES[key] || (/^[a-z]{2}(-[a-z]{2,4})?$/.test(key) ? key.split('-')[0] : null);
};

// --- the gates -------------------------------------------------------------------------------
const MEASURABLE = 0.55;   // below this the detector is guessing and the gate says nothing

function spamIn(text) {
    const hits = SPAM.filter(({ pattern }) => pattern.test(text)).map(({ source }) => source);
    return hits;
}

/**
 * Judge one row. `title` and `text` are the row's own words, `declared` its language field,
 * `country` the provider's country.
 */
function judge({ title, text, declared, country }) {
    if (!text) return { verdict: 'pass' };
    const spam = spamIn(text);
    if (spam.length) return { verdict: 'fail', rule: 'spam', detail: `carries spam wording: ${spam.slice(0, 4).join(', ')}` };

    const body = languageOf(text);
    const head = languageOf(title);
    if (body.code && body.confidence >= MEASURABLE && head.code && head.confidence >= MEASURABLE) {
        if (body.code === head.code) return { verdict: 'pass' };
        const sameFamily = FAMILY[body.code] && FAMILY[body.code] === FAMILY[head.code];
        if (!sameFamily) {
            return { verdict: 'fail', rule: 'language', detail: `description reads ${body.code} and the title reads ${head.code}` };
        }
        return { verdict: 'warn', rule: 'language', detail: `description reads ${body.code}, title reads ${head.code}, one family` };
    }
    // the title cannot be measured: fall back to what the row already says about itself
    // English is this catalogue's own publishing language and a job board's, so it is always
    // one of the languages a row may already be speaking.
    const allowed = new Set(['en', codeFor(declared), ...(COUNTRY_LANGUAGES[country] || [])].filter(Boolean));
    if (body.code && body.confidence >= MEASURABLE && allowed.size && !allowed.has(body.code)) {
        return { verdict: 'hold', rule: 'anchor', detail: `description reads ${body.code}, the row speaks ${[...allowed].join('/')}` };
    }
    return { verdict: 'pass' };
}

// --- the surfaces ----------------------------------------------------------------------------
const read = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8'));

function surfaces() {
    const providers = new Map(read('providers.json').map((p) => [String(p.name || '').toLowerCase(), p.country || '']));
    const courses = read('courses-catalog.json').map((row) => ({
        surface: 'courses', id: row.id, title: row.title, text: row.description,
        declared: row.language, country: providers.get(String(row.provider || '').toLowerCase()) || row.region || '',
    }));
    const arabic = read('courses-arabic.json').map((row) => ({
        surface: 'courses-arabic', id: row.id, title: row.title, text: row.compact,
        declared: row.language, country: providers.get(String(row.provider || '').toLowerCase()) || '',
    }));
    const opportunities = read('opportunities.json').map((row) => ({
        surface: 'opportunities', id: row.id, title: row.title, text: row.desc,
        declared: row.language, country: row.region || '',
    }));
    const jobs = (read('jobs-live.json').jobs || []).map((row, index) => ({
        surface: 'jobs', id: `${row.company || 'job'}-${index}`, title: row.title, text: row.description,
        declared: '', country: row.country || '',
    }));
    return [...courses, ...arabic, ...opportunities, ...jobs];
}

function main() {
    const json = process.argv.includes('--json');
    const strict = process.argv.includes('--strict');
    const rows = surfaces();
    const results = { pass: 0, warn: 0, hold: 0, fail: 0 };
    const flagged = [];
    for (const row of rows) {
        const verdict = judge(row);
        results[verdict.verdict] += 1;
        if (verdict.verdict !== 'pass') flagged.push({ ...row, text: undefined, ...verdict });
    }
    const summary = { rows: rows.length, ...results };
    if (json) {
        console.log(JSON.stringify({ summary, flagged }, null, 2));
    } else {
        for (const hit of flagged) {
            console.log(`${hit.verdict.toUpperCase()} ${hit.surface} ${hit.id}: ${hit.rule} - ${hit.detail}`);
        }
        console.log(JSON.stringify(summary));
    }
    if (strict && results.fail) process.exit(1);
}

if (require.main === module) main();

module.exports = { judge, languageOf, spamIn };
