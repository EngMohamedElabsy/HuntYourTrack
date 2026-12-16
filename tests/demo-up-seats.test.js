/* The demo script prints the seats the seed actually creates, and this is what keeps that true.
 *
 * scripts/demo-up.sh printed two typed-in sign-in lines. The administrator line named
 * admin@huntyourtrack.local, which backend/seed/demo-accounts.js creates as a STUDENT seat, and put
 * the administrator's password beside it. Anyone following that line typed a student address with an
 * admin password, was refused, and had no reason to doubt the console rather than the line. The line
 * is generated from the seat list now, so this test holds the three things that can go wrong again:
 *
 *   - the seat list grows a second copy, and the copy the script reads is not the one the seed uses;
 *   - the administrator seat stops being the one with role 'admin' (a rename, a role edit);
 *   - the script goes back to printing an address instead of reading it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const { DEMO_ACCOUNTS, adminSeat } = require(path.join(ROOT, 'backend', 'seed', 'demo-accounts'));

const script = fs.readFileSync(path.join(ROOT, 'scripts', 'demo-up.sh'), 'utf8');
const seed = fs.readFileSync(path.join(ROOT, 'backend', 'seed', 'seed.js'), 'utf8');

test('the administrator seat is the seat whose role is admin', () => {
    const seat = adminSeat();
    assert.ok(seat, 'no seat in backend/seed/demo-accounts.js has role admin, so the demo can print no admin line');
    assert.strictEqual(seat.role, 'admin');
    assert.notStrictEqual(seat.email, 'admin@huntyourtrack.local',
        'admin@huntyourtrack.local is a student seat: printing it as the administrator sends a person to the console with the wrong address');
    assert.ok(seat.email.includes('@'), `${seat.email} is not an address`);
});

test('every demo seat has a role the site knows', () => {
    const roles = new Set(DEMO_ACCOUNTS.map((account) => account.role));
    for (const role of ['student', 'employer', 'provider', 'admin']) {
        assert.ok(roles.has(role), `no demo seat has the role ${role}, which the pages gate on`);
    }
    for (const account of DEMO_ACCOUNTS) {
        assert.ok(account.email && account.email.endsWith('@huntyourtrack.local') || account.email.endsWith('@example.com'),
            `${account.email} is not a demo address`);
    }
});

test('the seed and the demo script read the one seat list', () => {
    assert.match(seed, /require\(['"]\.\/demo-accounts['"]\)/,
        'backend/seed/seed.js does not read backend/seed/demo-accounts.js, so there are two seat lists again');
    assert.doesNotMatch(seed, /email: 'student@huntyourtrack\.local', full_name/,
        'backend/seed/seed.js still carries its own copy of the demo seats');
    assert.match(script, /require\("\.\/backend\/seed\/demo-accounts"\)/,
        'scripts/demo-up.sh does not read the seat list, so the line it prints is a claim nothing checks');
});

test('the demo script prints no typed-in seat address', () => {
    for (const account of DEMO_ACCOUNTS) {
        const typedIn = new RegExp(`say "sign in: ${account.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
        assert.doesNotMatch(script, typedIn,
            `scripts/demo-up.sh still prints ${account.email} as a literal instead of reading its role from the seat list`);
    }
    assert.match(script, /SEATS=\$\(node -e/,
        'scripts/demo-up.sh no longer builds its sign-in lines from the seat list');
});

test('the demo script hands the seed the passwords it prints', () => {
    assert.match(script, /export ADMIN_PASSWORD="\$DEMO_ADMIN_PASSWORD"/,
        'the administrator password printed is not the one the seed is given');
    assert.match(script, /DEMO_PASSWORD="\$\{DEMO_PASSWORD:-[^}]+\}"/,
        'the demo seats password is not handed to the seed, so the printed one can differ from the seeded one');
    assert.match(script, /export DEMO_PASSWORD/,
        'DEMO_PASSWORD is set but not exported, so the seed does not receive it');
});
