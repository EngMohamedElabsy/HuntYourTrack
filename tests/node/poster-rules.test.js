'use strict';
/* His ruling of 23 December, as a test: a poster is the employer's own asset. Three things are not,
   and each case below is one of them or one of the ones that must survive. */
const test = require('node:test');
const assert = require('node:assert');
const { posterVerdict, isRefused } = require('../../scripts/ingestion/lib/poster-rules');

test('a rendering of the page is refused', () => {
    const v = posterVerdict(
        { thumbnail: 'https://images.stripeassets.com/x/03a8665febbd963d43ff4917ce9069dc', title: 'Data Analyst, Intern', orgName: 'Stripe' },
        { looksLikePageRender: true }
    );
    assert.equal(v.role, 'pageRender');
    assert.ok(isRefused(v));
});

test('a board-generated title card is refused, from the host or from the words', () => {
    const byHost = posterVerdict({ thumbnail: 'https://og-images.arbeitnow.com/Intern.png', title: 'Intern', orgName: 'Reonic' }, {});
    assert.equal(byHost.role, 'titleCard');
    const byName = posterVerdict(
        { thumbnail: 'https://cdn.example.com/Intern-Solutions-Engineer-DACH-Reonic.png', title: 'Intern Solutions Engineer DACH', orgName: 'Reonic' },
        {}
    );
    assert.equal(byName.role, 'titleCard');
    assert.ok(isRefused(byName));
});

test('a client roster is refused, and a board path that says client-logos is not a roster', () => {
    const roster = posterVerdict({ thumbnail: 'https://x.example.com/strip.png', title: 'Intern', orgName: 'Welo Global' }, { alt: 'Our clients', looksLikeRoster: true });
    assert.equal(roster.role, 'clientRoster');
    const logo = posterVerdict({ thumbnail: 'https://lever-client-logos.s3.us-west-2.amazonaws.com/abc.png', title: 'Intern', orgName: 'Welo Global' }, {});
    assert.notEqual(logo.role, 'clientRoster');
});

test('the employer\'s own mark, banner and photograph all survive', () => {
    const cloudflare = posterVerdict({ thumbnail: 'https://recruiting.cdn.greenhouse.io/logos/000/007/685/Cloudflare.png', title: 'Software Engineer Intern', orgName: 'Cloudflare' }, { looksLikePageRender: false, looksLikeRoster: false });
    assert.equal(cloudflare.role, 'poster');
    assert.equal(isRefused(cloudflare), false);
});

test('no picture is an answer, not a refusal', () => {
    const none = posterVerdict({ thumbnail: '', title: 'Intern', orgName: 'Stripe' }, {});
    assert.equal(none.role, 'none');
    assert.equal(isRefused(none), false);
});

test('no pixel evidence is unsure, and unsure is never a refusal', () => {
    const v = posterVerdict({ thumbnail: 'https://example.com/a.png', title: 'Intern', orgName: 'Acme' }, {});
    assert.equal(v.role, 'unsure');
    assert.equal(isRefused(v), false);
});
