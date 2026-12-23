#!/usr/bin/env node
/**
 * Create an administrator for a demo, with a password nobody else knows.
 *
 * The demo password that used to be printed in this repository is gone on purpose: an admin
 * account with a published password is a credential in the source. This generates one on the
 * machine that runs it, starts lite mode with SEED_DEMO_ADMIN=true so the account is created with
 * that password, signs in once to prove it works, and prints the address and the password. Nothing
 * is written to the repository.
 *
 *   npm run demo:admin            the default port, 3000
 *   PORT=4000 npm run demo:admin  another port
 *
 * If an administrator already exists with a different password, the script says so instead of
 * quietly doing nothing: nothing here changes an existing account's password.
 */
'use strict';
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');

const PORT = String(process.env.PORT || 3000);
/* The seat that takes the password this script generates. There are two administrators in the
   seed and only one of them does: the head seat takes ADMIN_PASSWORD/LITE_ADMIN_PASSWORD, while the
   demo console seat takes the documented demo password by design. Defaulting to the demo seat meant
   the boot created it with the published password, this script signed in with a different one, and
   it answered "an administrator already exists with a different password" on a state file it had
   just created - measured on a fresh .data/lite-state.json. The address comes from the seed's own
   list rather than a third copy of it here. */
const { DEMO_ACCOUNTS } = require('../../backend/seed/demo-accounts');
const HEAD_ADMIN = (DEMO_ACCOUNTS.find((a) => a.role === 'admin' && a.demo_password !== true) || {}).email;
const EMAIL = process.env.LITE_ADMIN_EMAIL || HEAD_ADMIN || 'admin@huntyourtrack.local';
const PASSWORD = crypto.randomBytes(9).toString('base64url');
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = path.join(__dirname, '..', '..');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHealth(timeoutMs = 30000) {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
        try {
            const res = await fetch(`${BASE}/api/v1/health`);
            if (res.ok) return true;
        } catch {
            // not listening yet
        }
        await sleep(400);
    }
    return false;
}

async function signIn() {
    const res = await fetch(`${BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
    return res.status;
}

async function main() {
    if (String(process.env.DATABASE_MODE || '').toLowerCase() === 'mysql') {
        console.error('This creates the administrator for lite mode. On MySQL use: npm run create-admin -- --email you@example.com');
        process.exit(1);
    }

    const child = spawn(process.execPath, [path.join(ROOT, 'backend', 'server.js')], {
        cwd: ROOT,
        env: {
            ...process.env,
            DATABASE_MODE: 'lite',
            PORT,
            SEED_DEMO_ADMIN: 'true',
            LITE_ADMIN_PASSWORD: PASSWORD,
        },
        stdio: ['ignore', 'ignore', 'inherit'],
    });

    const stop = () => { try { child.kill('SIGTERM'); } catch {} };
    process.on('exit', stop);

    if (!await waitForHealth()) {
        console.error(`Nothing answered on ${BASE}. Is port ${PORT} already in use by another server?`);
        stop();
        process.exit(1);
    }

    const status = await signIn();
    stop();

    if (status === 200) {
        console.log('');
        console.log('  Administrator ready for the demo:');
        console.log('');
        console.log(`    site      ${BASE}/`);
        console.log(`    email     ${EMAIL}`);
        console.log(`    password  ${PASSWORD}`);
        console.log('');
        console.log('  The password is printed once and stored nowhere in the repository.');
        console.log('  Start the demo with:  npm run start:lite   (or scripts/local/dev-up.sh)');
        console.log('');
        console.log('  Before the Hiring Hub numbers mean anything, two steps by hand:');
        console.log('    1. sign in as an employer, publish a posting, and give it a deadline');
        console.log('    2. sign in as this administrator and approve that posting');
        console.log('  The employer owns no postings until step 1, and a posting is not live until');
        console.log('  step 2, so Live postings reads 0 without both. Neither step is automated here.');
        return;
    }
    if (status === 401) {
        console.error(`An administrator already exists as ${EMAIL} with a different password.`);
        console.error('Nothing here changes an existing password: use the one that account already has,');
        console.error('or remove it from the lite state file and run this again.');
        process.exit(1);
    }
    console.error(`Sign-in answered ${status}; the administrator was not created.`);
    process.exit(1);
}

main().catch((err) => {
    console.error(`[demo:admin] ${err.message}`);
    process.exit(1);
});
