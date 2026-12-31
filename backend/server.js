/**
 * HuntYourTrack — backend entry point.
 *
 * The project shipped with a modular Node.js API: server.js plus routes/,
 * controllers/, middleware/ and config/. That structure is kept and extended,
 * not replaced:
 *
 *   backend/routes/*.api.routes.js   Express routers for the catalogue,
 *                                    opportunities, auth, admin, CV, trust,
 *                                    sync and data endpoints (this API)
 *   backend/routes/*.routes.js       the original modular routers, mounted
 *                                    behind this API so their endpoints keep
 *                                    answering (see routes/legacy.bridge.js)
 *   backend/controllers/, middleware/, config/  the original modules, untouched
 *   backend/lite/                    the no-database data layer
 *   backend/db/                      MySQL 8 pool, MongoDB 7 client, migrations
 *   backend/seed/, backend/sync/     idempotent seed and reconciliation
 *
 * Run:  node backend/server.js
 *       DATABASE_MODE=auto (default) serves the shipped dataset unless MySQL
 *       answers; DATABASE_MODE=full always uses MySQL + MongoDB;
 *       DATABASE_MODE=lite always uses the dataset.
 */

const http = require('http');
const net = require('net');
const fs = require('fs');

const env = require('./config/env');
const { isLocalHost } = require('./db/local-ports');
const { resolveMode, rememberMode, fallbackRefusal, probeDatabases, mongoTarget } = require('./mode');
const { describeEndpoint, passwordOf, safeText } = require('./lib/log-endpoint');
const { explainDatabaseFailure } = require('./db/explain');
const { listening, ownerLabel } = require('./db/port-owner');
const { privilegedPortRefusal } = require('./lib/port-refusal');
/* The app pulls both drivers in, so an install without one of them throws here, before the probe that
 * would have explained it. That happened: node_modules/mysql2 held only its nested iconv-lite after an
 * interrupted install, and the start ended in a stack trace whose last line was a path inside
 * node_modules. A missing driver is an install to repair, so it gets the sentence that says so. */
let createApp;
try {
    ({ createApp } = require('./app'));
} catch (err) {
    const missing = String((err && err.message) || '').match(/Cannot find module '([^']+)'/);
    const name = missing ? missing[1] : '';
    if (!err || err.code !== 'MODULE_NOT_FOUND' || !/^(mysql2|mongodb)(\/|$)/.test(name)) throw err;
    const failure = explainDatabaseFailure({ database: /^mongodb/.test(name) ? 'mongodb' : 'mysql', error: err, env });
    console.error('');
    console.error(`[startup] ${failure.headline}`);
    for (const line of failure.lines) console.error(`[startup] ${line}`);
    console.error('');
    process.exit(1);
}
// A service this server was told to supervise is started here, before anything tries to reach it,
// so the connection that follows is to a process this server owns and can therefore restart or
// stop. With nothing configured this does nothing at all.
require('./services/managed').startSupervised();

function defaultMode() {
    /* Full is the only mode the product runs in now: a missing database is a refusal, not a reason
       to serve the shipped dataset. DATABASE_MODE=lite still exists for the test harness, and it is
       the only way to reach that path. */
    return String(process.env.DATABASE_MODE || '').trim().toLowerCase() === 'lite' ? 'lite' : 'full';
}

/**
 * Kept for the original architecture test, which imports createServer() and
 * listens on its own port. It answers in lite mode unless full mode is asked
 * for, so the suite runs on a machine with no database.
 */
function createServer(options = {}) {
    return http.createServer(createApp({ mode: options.mode || defaultMode() }));
}

/* How long the boot probe keeps asking for the databases before the refusal stands.
 *
 * A restart of the stack starts this process and the database together, and this process used to
 * look once: if MySQL had not opened its port yet - a cold container, a host that just rebooted -
 * the probe failed in under half a second, the process exited, and the API was simply not there.
 * An admin console open at that moment got no response at all and drew "the server did not return
 * the account list", which reads like a broken product and was one process that had given up
 * before the database it needed had finished starting.
 *
 * So the probe waits, for a bounded window, and a database that answers and then fails - a refused
 * password, a missing driver, a database that does not exist - still stops the process on the first
 * look. Nothing listening is a different case, and it is the one a fresh clone hits: it gets the
 * full window, and then it boots on the shipped dataset rather than stopping (see start()).
 * BOOT_DB_WAIT_MS=0 restores the single look.
 */
const BOOT_DB_WAIT_MS = Number.isFinite(Number(process.env.BOOT_DB_WAIT_MS))
    ? Math.max(0, Number(process.env.BOOT_DB_WAIT_MS))
    : 60000;
const BOOT_DB_RETRY_MS = Number.isFinite(Number(process.env.BOOT_DB_RETRY_MS))
    ? Math.max(100, Number(process.env.BOOT_DB_RETRY_MS))
    : 1000;

/* Does anything answer on that host and port at all?
 *
 * The boot fallback below is for a machine with no database on it. It is not for a machine whose
 * MySQL is up and whose MongoDB is not, or the other way round: that one has a server running to
 * look at, and the refusal already names which one did not answer. A TCP connect tells the two
 * apart and does not care what is behind the port. */
function answersOn(host, port, ms = 1000) {
    return new Promise((resolve) => {
        const socket = net.connect({ host, port });
        const settle = (ok) => { socket.destroy(); resolve(ok); };
        socket.setTimeout(ms);
        socket.once('connect', () => settle(true));
        socket.once('timeout', () => settle(false));
        socket.once('error', () => settle(false));
    });
}

async function anyDatabaseListening() {
    const mongo = mongoTarget(env.mongo && env.mongo.uri);
    const answers = await Promise.all([
        answersOn(env.mysql.host, env.mysql.port),
        answersOn(mongo.host, mongo.port),
    ]);
    return answers.some(Boolean);
}

async function probeDatabasesWithWait() {
    const startedAt = Date.now();
    let probe = await probeDatabases();
    if (probe.ok) return probe;
    /* Only a refused socket is worth waiting out. A database that has not finished starting answers
       nothing, and one look is not a fair one; a refused password, a missing driver or a database
       that does not exist will answer the same way in a minute, and a minute spent waiting for that
       is a minute the reader spends watching a failure that is not going to move. */
    if (probe.kind && probe.kind !== 'unreachable') return probe;
    const first = probe;
    console.warn('');
    console.warn(`[mode] ${first.reason}`);
    console.warn(`[mode] waiting up to ${Math.round(BOOT_DB_WAIT_MS / 1000)}s for it: a stack restart starts this process and the database together, and one look is not a fair one.`);
    while (!probe.ok && Date.now() - startedAt < BOOT_DB_WAIT_MS) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(BOOT_DB_RETRY_MS, Math.max(0, BOOT_DB_WAIT_MS - (Date.now() - startedAt)))));
        probe = await probeDatabases();
    }
    if (probe.ok) {
        console.log(`[mode] the database answered after ${((Date.now() - startedAt) / 1000).toFixed(1)}s; starting.`);
        return probe;
    }
    console.warn(`[mode] still not reachable after ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    return probe;
}

/* Is this process in a container? A published port is fixed there, so a second port would not be
   reachable from outside; the fallback is a laptop convenience, not a container behaviour. */
function inContainer() {
    try { return fs.existsSync('/.dockerenv'); } catch (err) { return false; }
}

/**
 * Listen on the port .env asks for, and on the next free one when something else already holds it.
 *
 * A laptop has more than one project, and a second checkout, a dev server or an old run of this one
 * can be sitting on 3000. Refusing to start because of that costs a person the minute it takes to
 * find the other terminal, and killing whatever holds the port costs them the work in it. So the
 * port moves, up to ten numbers, and the log says which one it took and who had the first. Inside a
 * container the published port is fixed, so there it fails as it did before.
 */
function listenWithFallback(app) {
    const wanted = env.port;
    const attempts = inContainer() ? 1 : 11;
    return new Promise((resolve, reject) => {
        const tryPort = (port, index) => {
            const server = app.listen(port, env.host);
            const onError = async (err) => {
                server.removeListener('listening', onListening);
                server.close(() => {});
                /* A port below 1024 cannot be bound by this user at all, so there is no next number to
                   try and nothing to investigate: it is a number to change. The fatal handler prints
                   the sentence once, with no stack under it. */
                const privileged = privilegedPortRefusal(port, err.code);
                if (privileged) {
                    const refusal = new Error(privileged);
                    refusal.explained = true;
                    reject(refusal);
                    return;
                }
                if (err.code !== 'EADDRINUSE' || index + 1 >= attempts) {
                    reject(err);
                    return;
                }
                const held = await listening(port).catch(() => ({ listening: true, entries: [] }));
                const label = ownerLabel(held);
                console.warn(`[startup] port ${port} is already in use${label ? ` by ${label}` : ''}. Trying ${port + 1}.`);
                tryPort(port + 1, index + 1);
            };
            const onListening = () => {
                server.removeListener('error', onError);
                resolve({ server, port });
            };
            server.once('error', onError);
            server.once('listening', onListening);
        };
        tryPort(wanted, 0);
    });
}

async function start() {
    /* An explicit DATABASE_MODE=lite is a request, not a fallback: the rule this build enforces is
       that nothing serves the shipped dataset unless somebody asked for it by name. So the probe
       runs for full mode and for the default, and never for lite. */
    const wanted = String(process.env.DATABASE_MODE || '').trim().toLowerCase();
    const probe = wanted === 'lite' ? { ok: true } : await probeDatabasesWithWait();
    /* Nothing listening is the fresh-clone case, and it is the one case that boots anyway.
     *
     * A person clones this repository and runs npm start on a machine with no database on it. Full
     * mode used to stop there and print how to install MySQL, which is honest and leaves the checkout
     * unusable, while the checkout ships a dataset that runs and a documented login. So that one case
     * serves the shipped dataset, and it says so in the loudest lines the log has, on /api/v1/health,
     * and in the [startup] line that names the mode.
     *
     * Three things it deliberately does not cover. A database that answers and then fails - a refused
     * password, a missing schema, a wrong driver, a port held by something that is not MySQL - is not
     * this case and still stops the process, because that is a real mistake with a real fix. A
     * production process never falls back: the refusal below refuses it, and scripts/docker-entrypoint.sh
     * refuses a mode the image cannot honour before anything is started. And an explicit
     * DATABASE_MODE=lite is a request rather than a fallback, so it does not go through this at all. */
    const bootFallback = !probe.ok && probe.kind === 'unreachable'
        && String(env.nodeEnv).toLowerCase() !== 'production'
        && !(await anyDatabaseListening());
    if (!probe.ok && !bootFallback) {
        console.error('');
        console.error(`[mode] ${probe.reason}`);
        for (const line of [].concat(probe.hint || [])) console.error(`[mode] ${line}`);
        /* The last lines of a failed start are what a person reads, so they say what is wrong and
           then what to type. The reason and its hint above already name the cause; the lines below
           only fit one of them, a database that is not running, and saying that after a password
           was refused is how a reader ends up restarting a server that was up the whole time. */
        if (probe.kind === 'unreachable' || !probe.kind) {
            console.error('[mode] The database is not running: nothing answered at the host and port above.');
            console.error('[mode] Full mode needs both of them: the two servers .env names, or the pair `docker compose up -d --build` starts (that stack runs the migration and the seed itself on first boot).');
            console.error('[mode] A database with no schema yet needs two commands first: npm run migrate && npm run seed. The site is then on http://localhost:3000.');
        }
        console.error('');
        process.exit(1);
    }
    const resolved = bootFallback
        ? {
            mode: 'lite',
            /* Nobody asked for this one either, which is why it carries the flag: health reports
               fallback true, and the warning block below prints why. */
            fallback: true,
            reason: `${probe.reason} Nothing answered at that host or port either, so this run serves the shipped dataset.`,
            hint: probe.hint,
        }
        : await resolveMode();
    const { mode, reason, hint, fallback } = resolved;
    rememberMode(resolved);

    /* A fallback nobody asked for is not a detail to log and move past: in production it stops the
     * process, and anywhere else it says so in the loudest line the log has, because the next thing
     * a person does is wonder why their writes vanished.
     *
     * The one fallback that is not refused here is the boot fallback above, and only because it
     * cannot reach a production process: production is excluded where it is decided, a container
     * refuses its mode before this file runs, and the reason it exists - a fresh clone with no
     * database - is the reason the refusal would otherwise make the checkout unusable. */
    const refusal = bootFallback ? null : fallbackRefusal(resolved);
    if (refusal) {
        console.error('');
        console.error(`[mode] ${refusal}`);
        console.error('');
        process.exit(1);
    }
    if (fallback) {
        console.warn('');
        console.warn('[mode] WARNING: falling back to the shipped dataset (lite mode).');
        console.warn(`[mode] WARNING: ${reason}`);
        console.warn('[mode] WARNING: nothing written here reaches a database; the lite state file is on this machine only.');
        console.warn('[mode] WARNING: /api/v1/health reports mode "lite" and fallback true.');
        console.warn('');
    }

    const app = createApp({ mode });

    if (mode === 'lite') {
        const { store } = require('./lite/store');
        const s = store();
        console.log('[mode] lite — no MySQL, no MongoDB, no Docker needed');
        console.log(`[mode] ${reason}`);
        for (const line of hint || []) console.log(`[mode] ${line}`);
        console.log(`[mode] dataset: ${env.dataDir}`);
        console.log(
            `[mode] loaded in ${s.loadMs}ms: ${s.counts.providers} providers, ${s.counts.courses} courses, ` +
            `${s.counts.internships} internships, ${s.counts.jobs} jobs, ${s.counts.localizations} course localizations`
        );
    } else {
        const mongo = require('./db/mongo');
        const { one } = require('./db/mysql');
        console.log('[mode] full — MySQL + MongoDB, the shipped dataset is not served');
        console.log(`[mode] ${reason}`);
        try {
            await mongo.connect();
            console.log(`[mode] mongodb connected: ${describeEndpoint(env.mongo.uri, env.mongo.db)}`);
        } catch (err) {
            console.error(`[mode] mongodb UNREACHABLE at ${describeEndpoint(env.mongo.uri, env.mongo.db)}:`, safeText(err.message, [passwordOf(env.mongo.uri)]));
        }
        let tables = null;
        try {
            const row = await one('SELECT COUNT(*) AS c FROM information_schema.tables WHERE table_schema = DATABASE()');
            tables = Number(row.c);
            console.log(`[mode] mysql connected: ${env.mysql.host}:${env.mysql.port}/${env.mysql.database} — ${tables} tables`);
            /* Which store holds what, once, before the first page is served. The boot log used to
               name MongoDB first and never say that the accounts are MySQL rows, which is how a
               person running this can end up looking in the wrong store for a sign-in. */
            console.log(`[mode] accounts, courses and records: mysql ${env.mysql.host}:${env.mysql.port}/${env.mysql.database}; the catalogue mirror and the event log: mongodb ${describeEndpoint(env.mongo.uri, env.mongo.db)}`);
        } catch (err) {
            console.error(`[mode] mysql UNREACHABLE at ${env.mysql.host}:${env.mysql.port}/${env.mysql.database}:`, safeText(err.message, [env.mysql.password]));
        }
        // full mode was asked for by name: without the databases this would be a
        // half-working site, so say what is missing and stop instead of serving it
        if (tables === null || tables === 0) {
            /* A local database with no schema is not a mistake to refuse: it is the state `npm start`
               on a fresh checkout lands in, and the person running it should not have to know two
               commands to see the site. The schema is brought up to date here, on a loopback host
               only, and the demo seeding below fills the empty database. A database anywhere else is
               refused exactly as before. */
            if (isLocalHost(env.mysql.host)) {
                console.log(`[startup] local database ${env.mysql.database} has no schema yet: applying the migrations`);
                try {
                    const { runMigrations } = require('./db/migrate');
                    await runMigrations({ quiet: true });
                } catch (err) {
                    console.error(`[startup] the migrations could not be applied: ${safeText(err && err.message, [env.mysql.password])}`);
                    process.exit(1);
                }
            } else {
                console.error('');
                console.error('[mode] full mode needs MySQL with the schema in place. Two commands:');
                console.error('         npm run migrate && npm run seed');
                console.error('[mode] or run the whole stack in containers: docker compose up -d --build');
                console.error('[mode] or serve the shipped dataset with no database: npm run start:lite');
                process.exit(1);
            }
        }
    }

    /* The migration ledger, at boot, in the log the person starting the app is already reading.
     * He runs the site himself, and the first sign of a database one migration behind used to be a
     * 503 on whichever page happened to read the new column. This line says it before the port
     * opens, and names the files. It does not stop the process: the gate in front of the API
     * (backend/middleware/schema-gate.js) refuses with the same sentence, and a person who wants to
     * look around the parts that still work can. */
    if (mode === 'full') {
        /* The schema comes up to date before anything reads it, so a checkout that is behind catches
         * up on `npm start` instead of serving 503s that name a column. He met that twice - once as an
         * empty search page, once two migrations later - and the answer both times was a command he had
         * to know to type.
         *
         * The migrator is the same one `npm run migrate` runs (backend/db/migrate.js), in quiet mode:
         * it applies exactly the files the manifest lists that the ledger does not record, and when
         * there is nothing to do it prints one line. It is idempotent, it never runs in lite mode, and
         * a failure stops the process before the port opens rather than serving a half-applied schema.
         * The registry repair the CLI does afterwards is NOT run here: it rewrites files under the app
         * tree, which a server started from a read-only image cannot do, and the schema does not need
         * it.
         *
         * The gate in front of the API (backend/middleware/schema-gate.js) stays as the backstop for
         * anything that reaches the routes without going through this path - a process started some
         * other way, or a migration that lands while the server is up. */
        try {
            const { runMigrations } = require('./db/migrate');
            await runMigrations({ quiet: true });
        } catch (err) {
            console.error('');
            console.error('[startup] the database schema could not be brought up to date, so the port stays closed:');
            console.error(`[startup]   ${safeText(err && err.message, [env.mysql.password])}`);
            console.error('[startup] the file named above is the one that failed. Fix it and start again; nothing is served on a half-applied schema.');
            console.error('');
            process.exit(1);
        }
        try {
            const { schemaState } = require('./db/schema-state');
            const { queryAll } = require('./db/mysql');
            const state = await schemaState(queryAll);
            const missing = Array.isArray(state.missing) ? state.missing : [];
            if (state.ok === false) {
                console.error('');
                console.error(`[schema] this database is behind this build: ${missing.length} migration${missing.length === 1 ? '' : 's'} not applied`);
                missing.forEach((file) => console.error(`[schema]   ${file}`));
                console.error('[schema] run: npm run migrate');
                console.error('[schema] until then the API answers 503 and names these files.');
                console.error('');
            } else if (state.known === false) {
                console.warn(`[schema] the migration ledger could not be read: ${state.problem || 'no reason given'}`);
            } else {
                console.log(`[schema] ${state.applied} of ${state.expected} migrations applied, ledger matches this build`);
            }
        } catch (err) {
            console.warn(`[schema] could not read the migration ledger: ${safeText(err && err.message, [env.mysql.password])}`);
        }
        /* A migrated database with no accounts in it looks finished from every other angle: the
           pages render, the API answers, health says ok, and every sign-in is refused with the same
           "invalid email or password" a typo gets. That is the state a fresh clone lands in when the
           migration runs and the seed does not, so the start says it before the first attempt. */
        /* On a local database, `npm start` on its own has to leave a demo that works: the seats, the
           catalogue when the database is empty, and an administrator. Gated on a loopback database
           host and not on NODE_ENV, because the laptop this is for runs production mode; a database
           anywhere else is never touched by this step.

           Idempotent: an empty database gets the full demo seed once (the catalogue has to come from
           somewhere), then the test seats are created only where they are missing, and the
           administrator below is created only when there is none. A database that already holds the
           seats does nothing here and says so in the one line at the end. */
        if (isLocalHost(env.mysql.host)) {
            try {
                const { one } = require('./db/mysql');
                const { spawnSync } = require('node:child_process');
                const nodePath = require('node:path');
                const held = await one('SELECT COUNT(*) AS c FROM app_users');
                if (!Number(held && held.c)) {
                    console.log('[startup] local database with no accounts: seeding the demo (catalogue, seats, administrator)');
                    const seeded = spawnSync(process.execPath, [nodePath.join(__dirname, '..', 'backend', 'seed', 'seed.js')], { stdio: 'inherit', env: { ...process.env } });
                    if (seeded.status !== 0) console.warn(`[startup] the demo seed exited ${seeded.status}; the seats it did create are listed below`);
                }
                const { seedTestAccountsMysql } = require('./seed/test-accounts');
                const seats = await seedTestAccountsMysql({ allowPublishedPassword: true });
                const made = ((seats && seats.created) || []).map((row) => (row && row.email) || String(row));
                if (made.length) console.log(`[startup] demo seats added: ${made.join(', ')}`);
            } catch (err) {
                console.warn(`[startup] could not prepare the local demo: ${safeText(err && err.message, [env.mysql.password])}`);
            }
        }
        /* Nobody can administer a stack with no administrator in it, and `npm start` on a laptop is
           where that state is met: the schema is brought up to date, the seed may have been skipped
           or run without SEED_DEMO_ADMIN, and the console's only login answers 401. The container
           stack already runs scripts/admin/ensure-admin.js on boot; this is the same step, in the same
           place, for a host start. It creates one account and its permissions, touches no catalogue
           table, and leaves an existing administrator completely alone. */
        try {
            const { one } = require('./db/mysql');
            const { ensureAdmin } = require('../scripts/admin/ensure-admin');
            const { spawnSync } = require('node:child_process');
            const nodePath = require('node:path');
            const createAdmin = async ({ email, name }) => {
                const args = [nodePath.join(__dirname, '..', 'backend', 'seed', 'create-admin.js'), '--email', email];
                if (name) args.push('--name', name);
                const result = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env } });
                if (result.status !== 0) throw new Error(`create-admin exited ${result.status}`);
            };
            await ensureAdmin({
                queryOne: (sql) => one(sql),
                findAccount: (email) => one('SELECT role FROM app_users WHERE email = ?', [email]),
                createAdmin,
                /* A laptop was never asked for an administrator, so no credentials is not a reason to
                   refuse: it means the documented local address and a password generated once. */
                allowGenerated: true,
                log: (line) => console.log(`[startup] ${line}`),
            });
        } catch (err) {
            console.warn(`[startup] could not check or create an administrator: ${safeText(err && err.message, [env.mysql.password])}`);
        }
        try {
            const { one, queryAll } = require('./db/mysql');
            const { readSeats, startupLine } = require('./lib/account-seats');
            const seats = await readSeats({ one, all: queryAll });
            if (!seats.total) {
                console.warn('[startup] this database has no accounts yet: every sign-in will be refused, whatever the password.');
                console.warn('[startup] create them: npm run seed (add SEED_DEMO_ADMIN=true and ADMIN_PASSWORD to create the administrator too), or npm run create-admin');
            } else {
                /* Rows exist and the documented seats do not, which is the quieter fault: the answer
                   for student@huntyourtrack.local is the same "Invalid email or password" a typo
                   gets, for a password that is right. The start says it once, in one line. */
                const line = startupLine(seats);
                if (line) console.warn(line);
            }
        } catch (err) {
            console.warn(`[startup] could not check whether this database has accounts: ${safeText(err && err.message, [env.mysql.password])}`);
        }
    }

    const bound = await listenWithFallback(app);
    const server = bound.server;
    const port = bound.port;
    console.log(`[startup] HuntYourTrack listening on http://${env.host}:${port} (${env.nodeEnv}, ${mode} mode)`);
    if (port !== env.port) {
        console.log(`[startup] PORT is ${env.port} and something else holds it, so this process took ${port}. The site and the API share one port, so http://127.0.0.1:${port}/ works as it is.`);
    }
    console.log(`[startup] open http://127.0.0.1:${port}/ for the site`);
    console.log(`[startup] health: http://127.0.0.1:${port}/api/v1/health`);
    {
        /* A deployment with no PUBLIC_ORIGIN cannot send a working password-reset link, because
           the link is built from that value and never from the request. Say it at boot rather
           than only in the log of the first person who asks for a reset. */
        const reset = require('./lib/reset');
        if (!reset.configuredOrigin()) {
          console.warn('[startup] PUBLIC_ORIGIN is not set. Password-reset links cannot be built, so no reset mail will be sent. Set it to the origin people reach this site on, for example https://your.host');
        }
        if (mode === 'full') {
            // Warm the document side here, in the background, so the first visitor does
            // not wait for the first connect and the catalogue insert.
            const { warmMongoCatalogue } = require('./config/db');
            warmMongoCatalogue().catch((err) => console.warn(`[mongo] warm-up failed: ${safeText(err && err.message ? err.message : err, [passwordOf(env.mongo.uri)])}`));
        }
    }

    const shutdown = async (signal) => {
        console.log(`\n[shutdown] ${signal} received`);
        server.close(async () => {
            if (mode === 'full') {
                try { await require('./db/mongo').close(); } catch (err) { /* already closed */ }
            }
            process.exit(0);
        });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
    start().catch((err) => {
        /* A refusal that already carries its own sentence prints as that sentence: a stack under it
           adds nothing a person can act on, and the one line is the whole point of writing it. It
           goes through safeText like every other startup line, because "it is our own sentence" is
           the reasoning that lets a driver message through the next time somebody writes one. */
        if (err && err.explained) {
            console.error(`[fatal] ${safeText(err.message, [passwordOf(env.mongo.uri), env.mysql.password])}`);
            process.exit(1);
        }
        console.error('[fatal]', err);
        process.exit(1);
    });
}

const server = createServer();
module.exports = server;
module.exports.createServer = createServer;
module.exports.start = start;
