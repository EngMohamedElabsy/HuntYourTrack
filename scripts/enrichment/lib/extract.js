'use strict';
/**
 * What a course page actually says, read into the five fields the card is missing.
 *
 * The rule this module exists to keep: a value is taken only from a place the page states it, and
 * it is taken verbatim. Nothing is summarised, split out of prose, translated or inferred. A page
 * that says nothing about duration produces no duration, because an empty field is the honest
 * answer and a plausible one is a claim nobody can check.
 *
 * Where a value may come from, per field:
 *   description  the page's own summary: schema.org Course.description, else og:description,
 *                else <meta name="description">. Longest candidate wins, 60 characters minimum.
 *   level        schema.org Course.educationalLevel, else a line that labels itself Level /
 *                Study level / Course level.
 *   duration     a line that labels itself Duration / Course length / Length of course. The
 *                machine form timeRequired is accepted only when it is already human text.
 *   certificate  schema.org Course.educationalCredentialAwarded, else a line labelled
 *                Certification / Credential / Award / Certificate.
 *   skills       a list under a heading that names itself: "Skills you'll gain", "What you'll
 *                learn", "Learning outcomes", "You will learn", "Topics covered". Each item is
 *                kept as written. A paragraph of prose is never split into skills.
 */

const { pageIdentityEvidence } = require('../../ingestion/lib/page-identity');

const SKILL_HEADING = /^(?:core\s+)?skills?(?:\s+(?:you.?ll|you will)\s+gain)?$|^what\s+you(?:\u2019|')?ll\s+learn$|^what\s+you\s+will\s+learn$|^you\s+will\s+learn$|^learning\s+outcomes$|^topics\s+covered$|^skills?\s+you\s+will\s+acquire$/i;
/* Which of those headings name SKILLS, and which only introduce a list worth reading.
 *
 * The reader accepts six headings, because all six carry a list the page states. Only some of them
 * name skills: "Skills you'll gain" and "Skill" do. "What you'll learn", "Learning outcomes" and
 * "Topics covered" introduce outcomes - what a course will let you do - and a course's outcomes are
 * not the skills it teaches. The list is still read from every one of them, because the page states
 * it; whether it may be published as the course's skills is the narrower question answered here, so
 * the reader and the writer that ships a list cannot disagree about which heading counts. */
const SKILLS_NAMED_HEADING = /^(?:core\s+)?skills?(?:\s+(?:you.?ll|you will)\s+gain)?$|^skills?\s+you\s+will\s+acquire$/i;

function headingNamesSkills(heading) {
    return SKILLS_NAMED_HEADING.test(String(heading || '').replace(/[:\u2019']+$/, '').trim());
}

const LEVEL_LABEL = /^(?:course\s+)?(?:study\s+)?level$/i;
const DURATION_LABEL = /^(?:course\s+)?duration$|^course\s+length$|^length\s+of\s+course$/i;
const CERTIFICATE_LABEL = /^certification$|^credential$|^award$|^certificate$/i;
const ACCESS_CLAIM = /free audit|verified option|financial aid|free certificate/i;
const MIN_DESCRIPTION = 60;
const MAX_VALUE = 90;
const MAX_SKILLS = 12;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#8217': '\u2019', '#8216': '\u2018', rsquo: '\u2019', lsquo: '\u2018', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026' };

function decode(text) {
    return String(text || '')
        .replace(/&#x([0-9a-f]+);/gi, (whole, digits) => {
            const code = parseInt(digits, 16);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : whole;
        })
        .replace(/&#(\d+);/g, (whole, digits) => {
            const code = Number(digits);
            return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : whole;
        })
        .replace(/&(#?\w+);/g, (whole, name) => (ENTITIES[name] !== undefined ? ENTITIES[name] : whole));
}

/** tags out, entities decoded, and the tags an entity was hiding out too ("&lt;strong&gt;") */
function stripTags(html) {
    const once = String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');
    return decode(decode(once).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** the page as lines a person could point at: block boundaries become newlines */
function lines(html) {
    const broken = String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<\/(?:p|li|div|td|th|dd|dt|h[1-6]|tr|section|article)>/gi, '\n')
        .replace(/<br\s*\/?>/gi, '\n');
    return broken.split('\n').map((line) => stripTags(line)).filter(Boolean);
}

function jsonLdObjects(html) {
    const out = [];
    const blocks = String(html || '').matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
    for (const block of blocks) {
        let parsed;
        try {
            parsed = JSON.parse(decode(block[1]).trim());
        } catch (err) {
            continue;
        }
        const queue = Array.isArray(parsed) ? parsed.slice() : [parsed];
        while (queue.length) {
            const node = queue.shift();
            if (!node || typeof node !== 'object') continue;
            if (Array.isArray(node['@graph'])) queue.push(...node['@graph']);
            out.push(node);
        }
    }
    return out;
}

const typeOf = (node) => [].concat(node['@type'] || []).map((t) => String(t).toLowerCase());

function metaContent(html, name) {
    const pattern = new RegExp(`<meta[^>]+(?:name|property)\\s*=\\s*["']${name}["'][^>]*content\\s*=\\s*["']([^"']+)["']`, 'i');
    const alt = new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']+)["'][^>]*(?:name|property)\\s*=\\s*["']${name}["']`, 'i');
    const hit = String(html || '').match(pattern) || String(html || '').match(alt);
    return hit ? stripTags(hit[1]) : '';
}

function usable(value, max = MAX_VALUE) {
    const text = String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
    if (!text || text.length > max) return '';
    if (/^[\d\s.,:-]+$/.test(text)) return '';
    // ISO-8601 is the machine form of a duration ("P4Y"), not the page's words
    if (/^P(?:\d+(?:\.\d+)?[YMWD])+(?:T.*)?$/i.test(text)) return '';
    // a template that printed its own missing value: "... and global careers! null"
    if (/\bnull\b|\bundefined\b|\[object Object\]/i.test(text)) return '';
    // a stated value starts with a capital, a digit or a currency sign. "Award-winning career
    // support" reads as a certificate label to a loose reader and as the middle of a sentence to
    // this one, and the lowercase start is what tells them apart.
    if (!/^[A-Z0-9\u00a3$\u20ac\u2018\u201c]/.test(text)) return '';
    if (/cookie|javascript|subscribe to our newsletter|sign in to|\u00a9/i.test(text)) return '';
    return text;
}

/**
 * The value a line states about a label, when the line labels itself.
 *
 * The separator has to be a real one: a colon, a pipe, an en dash, or a hyphen with spaces around
 * it. A bare hyphen is how "Award-winning career support" became a certificate the first time this
 * ran, so it is not a separator here. `spaced` allows the label to be followed by whitespace
 * instead, which is how a facts table prints "Duration 3 years full-time", and only the labels
 * whose word cannot mean anything else (duration, level) are allowed that form.
 */
function labelledValue(allLines, labelPattern, options = {}) {
    for (let index = 0; index < allLines.length; index += 1) {
        const line = allLines[index];
        // a facts table prints the label on a line of its own and the value under it, sometimes
        // over two or three lines that each end in a comma ("3 years full-time," / "4 years
        // full-time (with placement),")
        const alone = line.match(/^([A-Za-z ]{3,22}):?$/);
        if (alone && labelPattern.test(alone[1].trim())) {
            const parts = [];
            for (let next = index + 1; next < allLines.length && parts.length < 4; next += 1) {
                const candidate = allLines[next];
                if (!candidate) continue;
                if (!/,$/.test(candidate)) { parts.push(candidate); break; }
                parts.push(candidate.replace(/,$/, ''));
            }
            const joined = usable(parts.join(', '));
            if (joined) return { value: joined, quote: `${line.trim()} ${parts.join(', ')}`.slice(0, 160) };
        }
        const match = line.match(/^([A-Za-z ]{3,22})\s*(?::|\||\u2013|\s-\s)\s*(.{2,120})$/);
        if (match && labelPattern.test(match[1].trim())) {
            const value = usable(match[2]);
            if (value) return { value, quote: line.slice(0, 160) };
        }
        if (!options.spaced) continue;
        const spaced = line.match(/^([A-Za-z ]{3,22})\s+(.{2,90})$/);
        if (spaced && labelPattern.test(spaced[1].trim())) {
            const value = usable(spaced[2]);
            if (value) return { value, quote: line.slice(0, 160) };
        }
    }
    return null;
}

/** the items of the first list under a heading that names itself as a skill or outcome list */
function labelledList(html) {
    const heading = /<(h[1-6]|strong|b|dt|legend|summary)[^>]*>([\s\S]{1,120}?)<\/\1>/gi;
    for (const match of String(html || '').matchAll(heading)) {
        const text = stripTags(match[2]).replace(/[:\u2019']+$/, '').trim();
        if (!SKILL_HEADING.test(text)) continue;
        const rest = String(html).slice(match.index + match[0].length, match.index + match[0].length + 6000);
        const list = rest.match(/<(ul|ol)[^>]*>([\s\S]*?)<\/\1>/i);
        if (!list) continue;
        const items = [...list[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
            .map((li) => usable(stripTags(li[1]), 60))
            .filter(Boolean);
        if (items.length >= 2) return { items: dedupe(items), quote: `${text}: ${items.slice(0, 6).join('; ')}` };
    }
    return null;
}

function dedupe(values) {
    const seen = new Set();
    const out = [];
    for (const value of values) {
        const key = value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(value);
    }
    return out;
}

/**
 * @param {string} html the page as served
 * @param {{title?: string}} [context]
 * @returns {{fields: object, candidates: object}} fields carries only what the page states
 */
function extractCourse(html, context = {}) {
    const text = String(html || '');
    const pageLines = lines(text);
    const ld = jsonLdObjects(text);
    const course = ld.find((node) => typeOf(node).includes('course') || typeOf(node).includes('educationaloccupationalprogram')) || {};
    const fields = {};
    const candidates = {};

    const descriptions = [];
    if (course.description) descriptions.push({ value: stripTags(course.description), source: 'schema.org Course.description' });
    const og = metaContent(text, 'og:description');
    if (og) descriptions.push({ value: og, source: 'og:description' });
    const meta = metaContent(text, 'description');
    if (meta) descriptions.push({ value: meta, source: 'meta description' });
    const usableDescriptions = descriptions
        .map((d) => ({ value: d.value.replace(/\s+/g, ' ').trim(), source: d.source }))
        .filter((d) => d.value.length >= MIN_DESCRIPTION && d.value.length <= 4000);
    candidates.description = usableDescriptions.map((d) => `${d.source} (${d.value.length} chars)`);
    if (usableDescriptions.length) {
        const best = usableDescriptions.reduce((a, b) => (b.value.length > a.value.length ? b : a));
        fields.description = { value: best.value, source: best.source, quote: best.value.slice(0, 240) };
    }

    const level = usable(course.educationalLevel);
    if (level) fields.level = { value: level, source: 'schema.org Course.educationalLevel', quote: level };
    else {
        const hit = labelledValue(pageLines, LEVEL_LABEL, { spaced: true });
        if (hit) fields.level = { value: hit.value, source: 'page label', quote: hit.quote };
    }

    const timeRequired = typeof course.timeRequired === 'string' ? usable(course.timeRequired) : '';
    if (timeRequired) fields.duration = { value: timeRequired, source: 'schema.org Course.timeRequired', quote: timeRequired };
    else {
        const hit = labelledValue(pageLines, DURATION_LABEL, { spaced: true });
        if (hit) fields.duration = { value: hit.value, source: 'page label', quote: hit.quote };
    }

    const awarded = [].concat(course.educationalCredentialAwarded || []).map((v) => (typeof v === 'string' ? v : v && v.name)).filter(Boolean);
    const awardedText = usable(awarded[0]);
    const visible = pageLines.join(' ').toLowerCase();
    if (awardedText && !ACCESS_CLAIM.test(awardedText) && visible.includes(awardedText.toLowerCase())) {
        fields.certificate = { value: awardedText, source: 'schema.org Course.educationalCredentialAwarded', quote: awardedText };
    } else {
        const hit = labelledValue(pageLines, CERTIFICATE_LABEL);
        if (hit && !ACCESS_CLAIM.test(hit.value)) fields.certificate = { value: hit.value, source: 'page label', quote: hit.quote };
    }

    const list = labelledList(text);
    if (list) fields.skills = { value: list.items.slice(0, MAX_SKILLS), source: 'page skill list', quote: list.quote };

    /* The page's title, its headings and its canonical link travel with the fields, because the
     * reader has to answer a question this module does not: is this page about the row at all
     * (scripts/ingestion/lib/page-identity.js). They are read from the same HTML in the same pass
     * so the answer is about the document the fields came from, not a second fetch of it. */
    const identity = pageIdentityEvidence(text, '');
    return {
        fields,
        candidates,
        pageTitle: stripTags((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [, ''])[1]).slice(0, 200) || identity.pageTitle,
        headings: identity.headings,
        canonical: identity.canonical,
    };
}

module.exports = { extractCourse, stripTags, lines, labelledValue, labelledList, metaContent, decode, headingNamesSkills, MIN_DESCRIPTION };
