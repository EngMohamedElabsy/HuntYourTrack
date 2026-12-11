'use strict';
/* The sign-up verb is copy, and the site printed it two ways on one card.
 *
 * A course card carries "Enroll Free ->" on its primary button when the course is free and beside
 * it, in the compact card, an "Enrol" button. The front door said "enrol at the provider" in the
 * sentence a visitor reads first. American spelling is the standard for visible prose here, so the
 * verb is enroll, and this guard reads the two surfaces a reader meets: the pages themselves, and
 * the renderer that prints the card.
 *
 * It checks the whole word, not the substring. "enrolled" and "enrollment" are the same word in
 * both spellings and must not trip this, and a substring check for "enrol" inside a longer string
 * would pass on the British "enrol" it exists to catch.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/* What a reader sees in a page: comments, script bodies and style blocks removed, then the tags
   themselves, so an href that happens to contain /enrol/ is not read as copy. */
const visibleText = (html) => html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');

const PAGES = ['frontend/index.html', 'frontend/404.html'].concat(
    fs.readdirSync(path.join(ROOT, 'frontend', 'pages'))
        .filter((f) => f.endsWith('.html'))
        .map((f) => 'frontend/pages/' + f),
);

test('no page prints the British sign-up verb', () => {
    const offenders = PAGES.filter((page) => /\benrol\b/i.test(visibleText(read(page))));
    assert.deepStrictEqual(offenders, [],
        'these pages print "enrol" where the American spelling is "enroll":\n  ' + offenders.join('\n  '));
});

test('the card button spells the sign-up verb the American way', () => {
    /* The label sits in the primary anchor of the compact card, which is the card the Arabic
       edition prints. Reading the labels out of the renderer rather than pinning one line keeps
       the guard working if the markup around the label changes. */
    const store = read('frontend/js/catalog-store.js');
    const labels = [...store.matchAll(/class="btn btn-primary btn-sm">([^<]+)<\/a>/g)].map((m) => m[1].trim());
    assert.ok(labels.length > 0, 'the compact card still prints a primary button');
    const british = labels.filter((label) => /\benrol\b/i.test(label));
    assert.deepStrictEqual(british, [], 'the card button prints "Enrol" rather than "Enroll"');
});
