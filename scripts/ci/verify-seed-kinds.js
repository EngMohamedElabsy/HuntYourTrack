#!/usr/bin/env node
'use strict';
/**
 * A row is a course, an internship or a job by the list it arrived on, not by anything in the row.
 *
 *   node scripts/ci/verify-seed-kinds.js            check the internship seed list
 *   node scripts/ci/verify-seed-kinds.js --json     the same findings, machine-readable
 *   node scripts/ci/verify-seed-kinds.js --offline  judge the rows' own text instead of fetching
 *
 * What it leaves behind: database/registry/seed-kinds.json, the same findings, so the pipeline page
 * can show what was checked and what was found instead of a stage that says only that it ran.
 *
 * WHAT THIS CHECKS, AND WHY IT IS THIS DIRECTION. The catalogue's `type` is assigned when a row is
 * written, from the list that produced it: scripts/ingestion/lib/internship-seeds.js is the
 * internship list, the ATS harvest writes jobs, and every course feed writes courses. Nothing
 * afterwards re-reads that assignment, so a course page that a person pasted into the internship
 * list would ship as an internship - and an internship page in the course list would ship as a
 * course - with no check anywhere able to notice, because the row itself carries no evidence either
 * way. This asks the one question the assignment cannot answer for itself: does the page behind an
 * internship row read like a course page?
 *
 * WHAT COUNTS AS A COURSE PAGE, and why each signal is what it is:
 *
 *   strong   schema.org Course in the page's JSON-LD, or og:type "course". A page that publishes
 *            either is telling machines it is a course; no careers page does this by accident.
 *   medium   the title says course / courses / kurs / curso / cursos / cours / mooc /
 *            opencourseware, or the path says /course/ or /courses/.
 *   verdict  a course page when a strong signal is present, or when both medium signals are: a
 *            page titled "Courses" at an employer's /careers/ address is a careers page listing
 *            courses, and a page at /courses/ titled "Our programmes" is a programme index. Either
 *            alone would fail honest employers, and a check that fails honest employers is one
 *            somebody switches off.
 *
 * WHAT IT DOES NOT DO. It does not change a row, and it does not delete one. A finding is a
 * decision for the owner: whether the row belongs in the internship list, in the course list, or
 * nowhere is a question about the catalogue's shape, and this script's job is to put the evidence
 * in front of the person who decides. It exits non-zero so the nightly run stops before committing
 * anything else, which is what makes it a check rather than a report.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(ROOT, 'database', 'registry', 'seed-kinds.json');
const SEEDS = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'internship-seeds.js'));
const { pageIdentityEvidence } = require(path.join(ROOT, 'scripts', 'ingestion', 'lib', 'page-identity.js'));

const USER_AGENT = 'HuntYourTrack-Check/1.0 (+https://github.com/EngMohamedElabsy/HuntYourTrack)';
const TIMEOUT_MS = 15000;

/* "opencourseware" is in the title pattern because MIT's OpenCourseWare pages publish @type
 * "webpage" and put the course's name in the title without the word "course" anywhere; the site's
 * own name is the only thing on the page that says what it is. */
const COURSE_TITLE = /\b(courses?|kurs|kurse|curso|cursos|cours|mooc|opencourseware)\b/i;
const COURSE_PATH = /\/(courses?|kurse?|cursos?|cours)\//i;

/** Every @type in the page's JSON-LD, flattened through @graph and arrays. */
function jsonLdTypes(html) {
    const types = [];
    for (const block of String(html || '').matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
        let parsed;
        try {
            parsed = JSON.parse(block[1].trim());
        } catch (err) {
            continue;
        }
        const queue = Array.isArray(parsed) ? parsed.slice() : [parsed];
        let guard = 0;
        while (queue.length && guard < 200) {
            guard += 1;
            const node = queue.shift();
            if (!node || typeof node !== 'object') continue;
            for (const value of [].concat(node['@type'] || [])) types.push(String(value).toLowerCase());
            if (Array.isArray(node['@graph'])) queue.push(...node['@graph']);
        }
    }
    return types;
}

/**
 * Judge one page.
 *
 * @param {{title?: string, url?: string, canonical?: string, types?: string[], ogType?: string}} page
 * @returns {{course: boolean, strong: string[], medium: string[]}}
 */
function judgeKind(page) {
    const types = page.types || [];
    const ogType = String(page.ogType || '').toLowerCase();
    const title = String(page.title || '');
    const address = `${page.url || ''} ${page.canonical || ''}`;
    const strong = [];
    const medium = [];
    if (types.includes('course')) strong.push('schema.org Course');
    if (ogType === 'course') strong.push('og:type course');
    if (COURSE_TITLE.test(title)) medium.push(`title says "${(title.match(COURSE_TITLE) || [])[1]}"`);
    if (COURSE_PATH.test(address)) medium.push('the address says /course/');
    return { course: strong.length > 0 || medium.length >= 2, strong, medium };
}

function ogType(html) {
    const hit = /<meta[^>]+property\s*=\s*["']og:type["'][^>]*content\s*=\s*["']([^"']+)["']/i.exec(html)
        || /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*property\s*=\s*["']og:type["']/i.exec(html);
    return hit ? hit[1] : '';
}

async function readPage(url) {
    const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const html = (await res.text()).slice(0, 800000);
    const evidence = pageIdentityEvidence(html, res.url || url);
    return {
        status: res.status,
        url: res.url || url,
        title: evidence.pageTitle,
        canonical: evidence.canonical,
        types: jsonLdTypes(html),
        ogType: ogType(html),
    };
}

/** The row's own text, when the check is run without the network. */
function offlinePage(row) {
    return {
        status: 0,
        url: row.applyUrl || '',
        title: String(row.title || ''),
        canonical: '',
        types: [],
        ogType: '',
    };
}

async function main() {
    const asJson = process.argv.includes('--json');
    const offline = process.argv.includes('--offline');
    const findings = [];

    for (const row of SEEDS) {
        let page;
        try {
            page = offline ? offlinePage(row) : await readPage(row.applyUrl);
        } catch (err) {
            findings.push({ id: row.id, type: row.type, url: row.applyUrl, read: 'unreachable', error: String(err.message || err).slice(0, 120), course: false });
            continue;
        }
        const verdict = judgeKind(page);
        findings.push({
            id: row.id,
            type: row.type,
            url: row.applyUrl,
            read: offline ? 'not fetched' : `HTTP ${page.status}`,
            finalUrl: page.url,
            title: page.title,
            strong: verdict.strong,
            medium: verdict.medium,
            course: verdict.course,
        });
    }

    const coursePages = findings.filter((f) => f.course);
    try {
        fs.mkdirSync(path.dirname(OUT), { recursive: true });
        fs.writeFileSync(OUT, JSON.stringify({
            generated: new Date().toISOString(),
            source: 'scripts/ci/verify-seed-kinds.js',
            note: 'Every internship seed row, the page behind it, and whether that page reads like a course page. A row is a course, an internship or a job by the list it arrived on; this is the check that the internship list holds internship pages. Nothing here changes a row: a finding is the owner\'s decision.',
            checked: findings.length,
            coursePages: coursePages.length,
            findings,
        }, null, 1) + '\n', 'utf8');
    } catch (err) {
        console.error(`[kinds] could not write ${path.relative(ROOT, OUT)}: ${err.message}`);
    }
    if (asJson) {
        console.log(JSON.stringify({ checked: findings.length, coursePages: coursePages.length, findings }, null, 1));
    } else {
        console.log(`[kinds] ${findings.length} internship seed row(s) checked${offline ? ' against their own text' : ''}`);
        for (const f of findings) {
            const why = [...(f.strong || []), ...(f.medium || [])].join('; ');
            console.log(`  ${f.course ? 'COURSE PAGE' : 'internship '} ${f.id} ${f.read} ${f.url}${why ? ` -- ${why}` : ''}`);
            if (f.error) console.log(`      ${f.error}`);
        }
        console.log(`[kinds] ${coursePages.length} of ${findings.length} read like a course page`);
    }
    if (coursePages.length) {
        console.error(`[kinds] ${coursePages.map((f) => f.id).join(', ')} arrive on the internship list but their page reads like a course page. Which list a row belongs on is the owner's decision; this run stops here rather than shipping the row as an internship.`);
        process.exit(1);
    }
}

if (require.main === module) {
    main().catch((err) => {
        console.error('[kinds] failed:', err.message);
        process.exit(1);
    });
}

module.exports = { judgeKind, jsonLdTypes, COURSE_TITLE, COURSE_PATH };
