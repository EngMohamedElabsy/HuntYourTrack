'use strict';
/*
 * The check that was missing on 13 December.
 *
 * The first two tests are the real thing: the page-read record that put Indonesian slot-betting
 * copy and a gambling poster onto course-universidad-mayor-a89161, kept exactly as
 * database/registry/page-reads/courses.json held it at commit 5bc9738^ (the commit after it deleted
 * the record so the next run would re-fetch the page), and the same row's page as it answers today.
 * A rule that would not have caught the first one is not the rule.
 *
 * The rest are the tolerance the catalogue needs: 10,063 courses whose providers write titles in
 * their own way, in their own language, in their own script. Each case here is a shape that occurs
 * in the shipped data, and each one has to pass or the rule would refuse honest pages.
 */
const test = require('node:test');
const assert = require('node:assert');

const { judgePageIdentity, judgePageRecord, pageIdentityEvidence } = require('../../scripts/ingestion/lib/page-identity');
const { imageBelongsToPage, loadCdnRegistry } = require('../../scripts/ingestion/lib/image-source');
const { judgeKind } = require('../../scripts/ci/verify-seed-kinds');

/* The row as the catalogue holds it. */
const MAYOR_ROW = {
    id: 'course-universidad-mayor-a89161',
    title: 'Diplomado - Postgrados',
    provider: 'Universidad Mayor',
    enrollmentUrl: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
};

/* The record as database/registry/page-reads/courses.json held it after the 22:45 read on
 * 13 December 2026: HTTP 200, a title about slot gambling, and an og:description in Indonesian. */
const POISONED_RECORD = {
    id: 'course-universidad-mayor-a89161',
    host: 'postgrados.umayor.cl',
    url: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
    status: 'ok',
    httpStatus: 200,
    finalUrl: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
    retries: 0,
    fetchedAt: '2026-12-13T22:45:55.800Z',
    pageTitle: 'SLOT QRIS | Link Slot Viral & RTP Live Gacor Hari Ini Aliansi QQPALACE Gampang Maxwin',
    fields: {
        description: {
            value: 'Temukan SLOT QRIS sebagai link slot viral & RTP live gacor hari ini rekomendasi Aliansi QQPALACE. Main lebih nyaman dengan peluang maxwin tinggi dan transaksi QRIS yang praktis.',
            source: 'og:description',
        },
    },
    candidates: { description: ['og:description (177 chars)', 'meta description (177 chars)'] },
    bytes: 324752,
};

test('the poisoned read that shipped on a Chilean course row fails', () => {
    const verdict = judgePageRecord(POISONED_RECORD, MAYOR_ROW);
    assert.strictEqual(verdict.ok, false);
    assert.strictEqual(verdict.verdict, 'fail');
    assert.deepStrictEqual(verdict.matched, []);
    assert.match(verdict.reason, /names none of the row's words/);
    /* the address did answer at the row's own URL: that is why the address is not sufficient */
    assert.strictEqual(verdict.evidence.address, true);
    assert.strictEqual(verdict.evidence.title, false);
});

/* The two ways the gate could be walked past, both pinned here because both are the same attack
 * as the one that shipped: a document that is not about the row, served at the row's own URL.
 *
 * The first keeps the site's header, which is what a cloaked page does, and the provider's name in
 * an h1 is no longer enough: the address pass needs the provider in the page's own <title>.
 * The second carries one word of the row's title ("Postgrados") and nothing else, which is what a
 * document written to pass a word-match looks like; one word alone is no longer enough either. */
test('a poisoned document that keeps the provider name in a heading still fails', () => {
    const cloaked = {
        pageTitle: 'SLOT QRIS | Link Slot Viral & RTP Live Gacor Hari Ini Aliansi QQPALACE Gampang Maxwin',
        headings: ['Universidad Mayor', 'SLOT QRIS'],
        finalUrl: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
    };
    const verdict = judgePageRecord(cloaked, MAYOR_ROW);
    assert.strictEqual(verdict.ok, false);
    assert.strictEqual(verdict.verdict, 'fail');
    assert.strictEqual(verdict.evidence.address, true, 'it answered at the row\'s own address');
    assert.strictEqual(verdict.evidence.provider, true, 'and it names the provider in a heading');
    assert.strictEqual(verdict.evidence.providerInTitle, false, 'but not in its own title');
});

test('a page that carries one word of the row\'s title and nothing else fails', () => {
    const oneWord = {
        pageTitle: 'SLOT QRIS Postgrados Gacor Hari Ini',
        headings: [],
        finalUrl: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
    };
    const verdict = judgePageRecord(oneWord, MAYOR_ROW);
    assert.strictEqual(verdict.ok, false);
    assert.deepStrictEqual(verdict.matched, ['postgrados'], 'the one word did match');
    assert.strictEqual(verdict.evidence.title, false, 'and it is not enough on its own');
});

test('the same row\'s page today passes', () => {
    const today = {
        pageTitle: 'Postgrados UM - Diplomado en Dirección y Gestión Pública',
        headings: ['Diplomado en Dirección y Gestión Pública'],
        canonical: 'https://postgrados.umayor.cl/programas/diplomado-en-direccion-y-gestion-publica/',
        finalUrl: 'https://postgrados.umayor.cl/programas/diplomado-en-direccion-y-gestion-publica/',
    };
    const verdict = judgePageRecord(today, MAYOR_ROW);
    assert.strictEqual(verdict.ok, true);
    assert.deepStrictEqual(verdict.matched, ['postgrados']);
});

test('a page on the row\'s own host about a different course fails', () => {
    const row = {
        title: 'Algebraic Topology I',
        provider: 'Massachusetts Institute of Technology',
        enrollmentUrl: 'https://ocw.mit.edu/courses/18-905-algebraic-topology-i-fall-2016/',
    };
    const other = {
        pageTitle: 'Advanced Fluid Mechanics | Mechanical Engineering | MIT OpenCourseWare',
        headings: ['Advanced Fluid Mechanics'],
        finalUrl: 'https://ocw.mit.edu/courses/18-905-algebraic-topology-i-fall-2016/',
    };
    const verdict = judgePageRecord(other, row);
    assert.strictEqual(verdict.ok, false);
    assert.strictEqual(verdict.evidence.address, true, 'the address matched, and it still fails');
});

test('the ways providers write a title all pass', () => {
    const cases = [
        {
            why: 'MIT puts the department and the site after the course name',
            row: { title: 'Product Engineering Process', provider: 'Massachusetts Institute of Technology', enrollmentUrl: 'https://ocw.mit.edu/courses/2-009-product-engineering-process-fall-2020/' },
            page: { pageTitle: 'Product Engineering Process | Mechanical Engineering | MIT OpenCourseWare' },
        },
        {
            why: 'ESSEC separates the school with a different mark',
            row: { title: 'BSc AI, Data & Management Sciences - ESSEC & CentraleSupélec', provider: 'ESSEC Business School', enrollmentUrl: 'https://www.essec.edu/en/program/bsc-artificial-intelligence-data-management-sciences/' },
            page: { pageTitle: 'BSc AI, Data & Management Sciences - ESSEC & CentraleSupélec || ESSEC' },
        },
        {
            why: 'the row carries the page\'s opening sentence glued onto its title',
            row: { title: 'Degreed Learning (LXP)Empower your workforce with learning that keeps them upskilled and ready', provider: 'Degreed', enrollmentUrl: 'https://degreed.com/experience/lxp/' },
            page: { pageTitle: 'Learning Experience Platform | Degreed' },
        },
        {
            why: 'the title is Irish and the page is English: the address and the provider carry it',
            row: { title: 'Cúrsaí Fochéime', provider: 'University of Galway', enrollmentUrl: 'https://www.universityofgalway.ie/courses/undergraduate-courses/' },
            page: { pageTitle: 'Undergraduate Courses - University of Galway', finalUrl: 'https://www.universityofgalway.ie/courses/undergraduate-courses/' },
        },
        {
            why: 'an Arabic title, matched word for word',
            row: { title: 'دورة الذكاء الاصطناعي', provider: 'أكاديمية حسوب', enrollmentUrl: 'https://academy.hsoub.com/courses/ai' },
            page: { pageTitle: 'دورة الذكاء الاصطناعي - أكاديمية حسوب' },
        },
        {
            why: 'a Japanese title, which has no spaces to match on',
            row: { title: '研修事業', provider: '政策研究大学院大学', enrollmentUrl: 'https://www.grips.ac.jp/teacher/kenshu/' },
            page: { pageTitle: '研修事業ニュース | 政策研究大学院大学（GRIPS）' },
        },
        {
            why: 'an apostrophe is punctuation to one writer and nothing to the other',
            row: { title: 'Formation dexcellence', provider: 'Cadi Ayyad University', enrollmentUrl: 'https://www.uca.ma/formation' },
            page: { pageTitle: 'Formation d\'excellence | Université Cadi Ayyad' },
        },
    ];
    for (const one of cases) {
        const verdict = judgePageRecord(one.page, one.row);
        assert.strictEqual(verdict.ok, true, `${one.why}: ${verdict.reason}`);
    }
});

test('a row titled with nothing but programme words is held, never passed', () => {
    const verdict = judgePageRecord(
        { pageTitle: 'Bachelor & Master - Universität Bremen' },
        { title: 'Bachelor & Master', provider: 'University of Bremen', enrollmentUrl: 'https://www.uni-bremen.de/studium' }
    );
    assert.strictEqual(verdict.ok, false);
    assert.strictEqual(verdict.verdict, 'hold');
    assert.match(verdict.reason, /no distinctive word/);
});

test('the page\'s own evidence is its title, its headings and its canonical link', () => {
    const html = `<!doctype html><html><head><title>Diplomado en Dirección y Gestión Pública</title>
        <link rel="canonical" href="/programas/diplomado-en-direccion-y-gestion-publica/">
        <meta property="og:title" content="not this"></head>
        <body><h1>Diplomado en Dirección y Gestión Pública</h1><h2>Mención en Gestión</h2>
        <p>El programa responde a la necesidad de profesionalizar la gestión pública.</p></body></html>`;
    const evidence = pageIdentityEvidence(html, 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/');
    assert.strictEqual(evidence.pageTitle, 'Diplomado en Dirección y Gestión Pública');
    assert.deepStrictEqual(evidence.headings, ['Diplomado en Dirección y Gestión Pública', 'Mención en Gestión']);
    assert.strictEqual(evidence.canonical, 'https://postgrados.umayor.cl/programas/diplomado-en-direccion-y-gestion-publica/');
});

/* The picture. */

const CDNS = loadCdnRegistry();

test('the gambling poster does not belong to the page it was read from', () => {
    const verdict = imageBelongsToPage(
        'https://ik.imagekit.io/hsv87z7gq/qqpalace-santa.png',
        'https://postgrados.umayor.cl/tipos-de-programas/diplomado/',
        { registry: CDNS }
    );
    assert.strictEqual(verdict.ok, false);
    assert.match(verdict.reason, /neither umayor\.cl nor a CDN recorded for it/);
});

test('a CDN is known for the pages it serves, not for every page', () => {
    const ace = 'https://ik.imagekit.io/02fmeo4exvw/continuingeducation/resources/4a5xwzy37/750x750.jpg';
    assert.strictEqual(imageBelongsToPage(ace, 'https://www.acefitness.org/continuing-education/', { registry: CDNS }).ok, true);
    assert.strictEqual(imageBelongsToPage(ace, 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/', { registry: CDNS }).ok, false);
});

test('the page\'s own site, and a proxy that names it, both belong', () => {
    assert.strictEqual(imageBelongsToPage('https://www.umayor.cl/a.jpg', 'https://postgrados.umayor.cl/x/').ok, true);
    assert.strictEqual(imageBelongsToPage(
        'https://d3njjcbhbojbot.cloudfront.net/api/utilities/v1/imageproxy/https://coursera-course-images.s3.amazonaws.com/x.jpg',
        'https://www.coursera.org/learn/machine-learning',
        { registry: CDNS }
    ).ok, true);
    assert.strictEqual(imageBelongsToPage('data:image/gif;base64,R0lGOD', 'https://www.umayor.cl/x/').ok, false);
});

/* The kind. */

test('a course page reads as a course page, a careers page does not', () => {
    const coursera = judgeKind({ title: 'Machine Learning | Coursera', url: 'https://www.coursera.org/learn/machine-learning', types: ['course', 'faqpage'] });
    assert.strictEqual(coursera.course, true);
    assert.deepStrictEqual(coursera.strong, ['schema.org Course']);

    const mit = judgeKind({ title: 'Algebraic Topology I | Mathematics | MIT OpenCourseWare', url: 'https://ocw.mit.edu/courses/18-905-algebraic-topology-i-fall-2016/', types: ['webpage'] });
    assert.strictEqual(mit.course, true, 'MIT publishes @type webpage and says what it is only in its title');

    const careers = judgeKind({ title: 'Students & University Internships | Microsoft Careers', url: 'https://careers.microsoft.com/v2/global/en/students', types: ['webpage'] });
    assert.strictEqual(careers.course, false);

    const courseIndex = judgeKind({ title: 'Courses', url: 'https://www.example.com/careers/' });
    assert.strictEqual(courseIndex.course, false, 'one medium signal is a careers page listing courses, not a course page');
});
