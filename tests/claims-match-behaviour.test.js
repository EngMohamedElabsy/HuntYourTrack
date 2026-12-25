'use strict';
/**
 * A sentence about data is a claim about the code, so the code has to be the one that says it.
 *
 *   node --test tests/claims-match-behaviour.test.js
 *
 * The rule came out of one card. The student page's CV card used to say "This card reads the file
 * in this browser and sends only the text it finds, so the CV file itself is not uploaded", and by
 * the time anybody read it that was false: js/api.js saveCv() appends the file to the same request
 * that carries the text, on purpose, so the account holds the document that was checked rather than
 * its name. The behaviour was right and the sentence was a year behind it, which is the failure
 * mode this file exists to catch - a page that describes a version of itself that no longer exists
 * reads exactly like a page that is correct, and a reader has no way to tell.
 *
 * So each test below takes one sentence a reader can see and holds it to the code that makes it
 * true. Two are claims that the file stays in the browser, and they are true for their own
 * surfaces; the CV card is the one that sends the file, and it says so. Where a sentence is only
 * true under a condition - a demo session with no server behind it - the test asks for the
 * condition, not just the words.
 *
 * Nothing here reads a browser. Each pair is text and code in the repository, which is what makes
 * the check cheap enough to run on every change; tests/cv-record-db.test.js is the one that proves
 * the bytes really reach cv_files.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** The file with its HTML comments removed: a comment may quote the old claim, a sentence may not. */
const withoutComments = (html) => html.replace(/<!--[\s\S]*?-->/g, '');

const uploadsTheFile = () => {
    const api = read('frontend/js/api.js');
    const at = api.indexOf('async saveCv(');
    assert.notStrictEqual(at, -1, 'api.js has no saveCv(), so the CV card saves nothing and this file has nothing to check');
    const body = api.slice(at, api.indexOf('async getCv(', at));
    /* the request that carries the record: the file is appended to the same form as the text */
    const carriesFile = /form\.append\('file'/.test(body) && /\/auth\/cv/.test(body);
    return { body, carriesFile };
};

test('the CV card says the file is saved with the record, because the save sends the file', () => {
    const { carriesFile } = uploadsTheFile();
    assert.ok(carriesFile, 'saveCv() no longer sends the file: if that is deliberate, the CV card sentence has to stop saying the file is saved, and this assertion is the place that decision gets written down');

    /* the sentence lives in the paragraph under the file field; find it by its own subject */
    const page = withoutComments(read('frontend/pages/student.html'));
    const at = page.indexOf('Your CV is read here in your browser');
    assert.notStrictEqual(at, -1, 'the CV card no longer carries a sentence about where the file goes, so a reader is not told');
    const says = page.slice(at, page.indexOf('</p>', at)).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

    assert.ok(/saved to your account/.test(says), 'the save carries the file, so the sentence has to say the CV is saved to the account: ' + says);
    assert.ok(/file and text/.test(says), 'the save carries the file and the text, so the sentence has to name both: ' + says);
    assert.ok(!/(not uploaded|never uploaded|is not sent|stays in this browser)/i.test(says),
        'the save sends the file, so the card may not say the file stays in the browser: ' + says);
    /* and the thing the old claim left behind: a sentence that says the text is sent "so the file is
       not" - the words are checked above, this one catches the reasoning without the words */
    assert.ok(!/only the text/i.test(says), 'the request carries the file as well as the text, so "only the text" is not true of this card: ' + says);
});

test('the "For you" drop reads the file in the browser and uploads nothing, which is what it says', () => {
    const forYou = read('frontend/js/for-you.js');
    /* The sentence changed on 25 December, in the commit that narrowed it: it read "the file is never
       uploaded, and only the skills found in it are kept" and it now reads "a CV is read here, in the
       page, and only the words are kept", because the drop keeps the words rather than only the
       skills found in them. The claim is the same one - the file is read in the browser and never
       uploaded - so this assertion follows the sentence instead of being deleted, and the two
       behavioural halves below still hold it to the handler. */
    assert.ok(/a CV is read here, in the page, and only the words are kept/.test(forYou),
        'the drop no longer makes the claim, so this assertion is measuring nothing: remove it or point it at the new sentence');

    const at = forYou.indexOf('function handleCv(');
    assert.notStrictEqual(at, -1, 'for-you.js has no handleCv(), so the drop the sentence describes is gone');
    /* the handler runs to the next top-level function, not the next nested one: it defines its
       own say() on the way */
    const end = forYou.indexOf('\n  function ', at + 10);
    const handler = forYou.slice(at, end === -1 ? forYou.length : end);
    assert.ok(!/saveCv|apiRequest|fetch\(/.test(handler),
        'handleCv() now reaches the network, so "the file is never uploaded" is false: the sentence or the handler has to change');
    assert.ok(/fromFile/.test(handler), 'the handler does not read the file in the browser, which is the other half of the sentence');
});

test('"nothing leaves this browser" is only said in a session that has no server behind it', () => {
    const components = read('frontend/js/components.js');
    const claim = 'this build has no server, so nothing leaves this browser';
    const at = components.indexOf(claim);
    assert.notStrictEqual(at, -1, 'the application dialog no longer says where a demo application goes: if the sentence moved, point this test at it');

    /* the sentence is inside the branch that runs when the session is a demo one */
    const guard = components.lastIndexOf('if (demoSession())', at);
    assert.notStrictEqual(guard, -1, 'the sentence is not behind a demoSession() branch, so a served build would tell a student their application never left the browser');
    const between = components.slice(guard, at);
    assert.ok(between.length < 900 && !/\n    \}\n/.test(between.slice(0, between.length - 1)),
        'the sentence sits past the end of the demoSession() branch it looked like it was in');
});

test('the admin console does not print an approval count it has not read', () => {
    const admin = read('frontend/pages/admin.html');
    assert.ok(/function approvalsCounted\(\)/.test(admin), 'the console no longer has a "has anything counted this" test, so its four approval figures are printed unread');
    assert.ok(/counted \? \(c\.pending \|\| 0\) : ADMIN_UNKNOWN/.test(admin),
        'the pending figure is printed without asking whether anything counted it: a queue nobody has read is not an empty queue');
    const at = admin.indexOf('function approvalsCounted()');
    const body = admin.slice(at, admin.indexOf('function renderAdminApprovals()', at));
    assert.ok(/lastSyncedAt\(\) > 0/.test(body), 'the console counts its own copy as counted: the queue is only counted once a read has landed');
});
