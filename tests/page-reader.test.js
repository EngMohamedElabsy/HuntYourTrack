'use strict';
/**
 * The page reader, pinned to markup rather than to a live site.
 *
 * Each case is a page shape the ingest actually meets: a posting that publishes schema.org
 * JobPosting, one nested in @graph, a page with only meta tags, and a JavaScript shell that says
 * nothing to a plain fetch. The last one is the case the tiered reader exists for.
 */
const test = require('node:test');
const assert = require('node:assert');
const { parsePage, summarise, findJobPosting } = require('../scripts/ingestion/lib/page-reader');

const posting = `<!doctype html><html><head>
<title>Backend Engineer — Soum</title>
<meta name="description" content="Build a marketplace.">
<meta property="og:image" content="/img/cover.png">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting",
"title":"Backend Software Engineer","datePosted":"2026-11-30","validThrough":"2027-01-15",
"employmentType":"FULL_TIME","hiringOrganization":{"@type":"Organization","name":"Soum"},
"jobLocation":{"@type":"Place","address":{"addressLocality":"Cairo","addressCountry":"EG"}},
"baseSalary":{"@type":"MonetaryAmount","currency":"EGP","value":{"@type":"QuantitativeValue","value":45000,"unitText":"MONTH"}},
"description":"<p>Own the ingest.</p>"}</script></head>
<body><main><h1>Backend Software Engineer</h1><p>Own the ingest pipeline and its guards.</p>
<img src="team.jpg" alt="The team"><img src="/img/cover.png" alt="">
<img src="data:image/gif;base64,R0lGOD" alt="tracker"></main></body></html>`;

test('a posting that publishes JobPosting is read without a browser', () => {
    const record = parsePage(posting, 'https://jobs.example.com/o/backend');
    assert.equal(record.needsBrowser, false);
    assert.equal(record.jobPosting.title, 'Backend Software Engineer');
    assert.equal(record.jobPosting.company, 'Soum');
    assert.equal(record.jobPosting.location, 'Cairo, EG');
    assert.equal(record.jobPosting.employmentType, 'FULL_TIME');
    assert.equal(record.jobPosting.datePosted, '2026-11-30');
    assert.equal(record.jobPosting.validThrough, '2027-01-15');
    assert.equal(record.jobPosting.salary, '45000 EGP / MONTH');
    assert.equal(record.ogImage, 'https://jobs.example.com/img/cover.png');
});

test('images are absolute, deduplicated, and data URIs are not images', () => {
    const record = parsePage(posting, 'https://jobs.example.com/o/backend');
    const srcs = record.images.map(i => i.src);
    assert.deepEqual(srcs, [
        'https://jobs.example.com/o/team.jpg',
        'https://jobs.example.com/img/cover.png'
    ]);
    assert.equal(record.imagesWithAlt, 1, 'the alt text that exists is counted, the empty one is not');
});

test('a JobPosting nested in @graph is found', () => {
    const nested = { '@graph': [{ '@type': 'WebSite' }, { '@type': 'JobPosting', title: 'Data Engineer' }] };
    assert.equal(findJobPosting(nested).title, 'Data Engineer');
});

test('a JavaScript shell needs the browser tier', () => {
    const shell = '<html><head><title>Loading</title></head><body><div id="app"></div>'
        + '<script src="/app.js"></script></body></html>';
    const record = parsePage(shell, 'https://apply.example.com/j/ABC');
    assert.equal(record.needsBrowser, true);
    assert.equal(record.textChars, 0);
    assert.equal(record.jobPosting, null);
});

test('a shell that still ships JobPosting does not need the browser', () => {
    const shell = '<html><head><script type="application/ld+json">{"@type":"JobPosting","title":"Ops Lead",'
        + '"hiringOrganization":{"name":"Qlub"}}</script></head><body><div id="app"></div></body></html>';
    const record = parsePage(shell, 'https://jobs.example.com/ops');
    assert.equal(record.needsBrowser, false);
    assert.equal(record.jobPosting.company, 'Qlub');
});

test('nothing is invented: a page without a company reports no company', () => {
    const record = parsePage('<html><body><main>' + 'word '.repeat(200) + '</main></body></html>', 'https://x.example/');
    assert.equal(record.jobPosting, null);
    assert.equal(record.title, '');
    assert.equal(record.images.length, 0);
});

test('a malformed JSON-LD block does not drop the page', () => {
    const record = parsePage('<html><head><script type="application/ld+json">{oops}</script></head>'
        + '<body><main>' + 'word '.repeat(200) + '</main></body></html>', 'https://x.example/');
    assert.equal(record.jobPosting, null);
    assert.equal(record.needsBrowser, false);
});

test('summarise counts what was filled, not what was attempted', () => {
    const records = [
        parsePage(posting, 'https://jobs.example.com/o/backend'),
        parsePage('<html><body><div id="app"></div></body></html>', 'https://apply.example.com/j/ABC')
    ].map((r, i) => ({ ...r, status: 200, tier: i ? 'browser' : 'http' }));
    const summary = summarise(records);
    assert.equal(summary.pages, 2);
    assert.equal(summary.ok, 2);
    assert.equal(summary.withJobPosting, 1);
    assert.equal(summary.company, 1);
    assert.equal(summary.salary, 1);
    assert.equal(summary.images, 2);
    assert.equal(summary.readByBrowser, 1);
});

test('an image records the landmark it sits in', () => {
    const html = '<html><body><header><img src="/brand.png" alt="Brand"></header>'
        + '<main><img src="/photo.jpg" alt="A workshop"></main>'
        + '<footer><img src="/foot.png" alt="Footer mark"></footer></body></html>';
    const record = parsePage(html, 'https://x.example/p/1');
    const bySrc = Object.fromEntries(record.images.map(i => [i.src.split('/').pop(), i.region]));
    assert.equal(bySrc['brand.png'], 'header');
    assert.equal(bySrc['photo.jpg'], 'main');
    assert.equal(bySrc['foot.png'], 'footer');
});

test('the cover rule takes a main-content picture and refuses furniture', () => {
    const { chooseCover } = require('../scripts/ingestion/lib/cover-image');
    const record = parsePage('<html><body>'
        + '<header><img src="/logo.png" alt="Acme" width="600" height="200"></header>'
        + '<main>'
        + '<img src="/assets/share-badge.png" alt="Share" width="900" height="900">'
        + '<img src="/photos/workshop.jpg" alt="Engineers at a workbench" width="1200" height="800">'
        + '<img src="/photos/small.jpg" alt="A small shot" width="120" height="80">'
        + '<img src="/photos/named.jpg" alt="Acme" width="1400" height="900">'
        + '</main></body></html>', 'https://x.example/p/1');
    const cover = chooseCover(record, { orgNames: ['Acme'] });
    assert.equal(cover.src, 'https://x.example/photos/workshop.jpg');
    assert.match(cover.rule, /1200x800/);
});

test('the cover rule finds nothing rather than inventing one', () => {
    const { chooseCover } = require('../scripts/ingestion/lib/cover-image');
    const record = parsePage('<html><body><header><img src="/logo.png" alt="Acme" width="900" height="300"></header>'
        + '<main><img src="/icon-arrow.png" alt="Next" width="800" height="800"></main></body></html>',
    'https://x.example/p/1');
    assert.equal(chooseCover(record, { orgNames: ['Acme'] }), null);
});
