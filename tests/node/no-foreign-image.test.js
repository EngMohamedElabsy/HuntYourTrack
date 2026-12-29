'use strict';
/*
 * The image guard has to drop the poster that shipped and leave the legitimate covers alone.
 * The legitimate ones are the hard part: providers serve their own covers from S3 buckets,
 * brandfolders and sanity CDNs, none of which is the page's own hostname.
 */
const test = require('node:test');
const assert = require('node:assert');
const { belongs, index } = require('../../scripts/ci/no-foreign-image');

const entries = [
    // the row that shipped: a gambling poster in a one-off imagekit account
    { provider: 'Universidad Mayor', page: 'https://postgrados.umayor.cl/tipos-de-programas/diplomado/', image: 'https://ik.imagekit.io/hsv87z7gq/qqpalace-santa.png' },
    // a legitimate site's own asset library on the same host family, used by three of its rows
    { provider: 'Continuing Education', page: 'https://ce.example.edu/courses/a', image: 'https://ik.imagekit.io/02fmeo4exvw/resources/a.jpg' },
    { provider: 'Continuing Education', page: 'https://ce.example.edu/courses/b', image: 'https://ik.imagekit.io/02fmeo4exvw/resources/b.jpg' },
    { provider: 'Continuing Education', page: 'https://ce.example.edu/courses/c', image: 'https://ik.imagekit.io/02fmeo4exvw/resources/c.jpg' },
    // a platform CDN serving every provider on it
    { provider: 'Xbox', page: 'https://www.coursera.org/learn/xbox', image: 'https://d3njjcbhbojbot.cloudfront.net/api/x.jpg' },
    { provider: 'Caltech', page: 'https://www.coursera.org/learn/caltech', image: 'https://d3njjcbhbojbot.cloudfront.net/api/y.jpg' },
];
const usage = index(entries);

test('the gambling poster does not belong to the university page', () => {
    const verdict = belongs(entries[0], usage);
    assert.strictEqual(verdict.belongs, false);
});

test('a site\'s own imagekit account belongs, because its other rows use it', () => {
    const verdict = belongs(entries[1], usage);
    assert.strictEqual(verdict.belongs, true);
    // three of the site's rows use the same account, so the account is the site's own
    assert.ok(['tenant', 'provider'].includes(verdict.why), `unexpected reason ${verdict.why}`);
});

test('a platform CDN belongs, because every provider on the platform uses it', () => {
    const verdict = belongs(entries[4], usage);
    assert.strictEqual(verdict.belongs, true);
    assert.strictEqual(verdict.why, 'platform');
});

test('an image on the page\'s own domain belongs', () => {
    const verdict = belongs({ provider: 'MIT', page: 'https://ocw.mit.edu/courses/x', image: 'https://ocw.mit.edu/courses/x/cover.jpg' }, usage);
    assert.strictEqual(verdict.belongs, true);
    assert.strictEqual(verdict.why, 'family');
});

test('a provider\'s own S3 bucket belongs once two of its rows use it', () => {
    const two = index([
        { provider: 'USC', page: 'https://marshall.usc.edu/a', image: 'https://uscmarshallweb.s3-us-west-2.amazonaws.com/a.jpg' },
        { provider: 'USC', page: 'https://marshall.usc.edu/b', image: 'https://uscmarshallweb.s3-us-west-2.amazonaws.com/b.jpg' },
    ]);
    const verdict = belongs({ provider: 'USC', page: 'https://marshall.usc.edu/a', image: 'https://uscmarshallweb.s3-us-west-2.amazonaws.com/a.jpg' }, two);
    assert.strictEqual(verdict.belongs, true);
});
