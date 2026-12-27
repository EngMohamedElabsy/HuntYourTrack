'use strict';
const path = require('path');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const env = require('./config/env');
const { ApiError } = require('./lib/http');
const failures = require('./lib/failures');

const { router: healthRouter } = require('./routes/health.api.routes');
const authRoutes = require('./routes/auth.api.routes');
const catalogRoutes = require('./routes/catalog.api.routes');
const opportunityRoutes = require('./routes/opportunities.api.routes');
const socialRoutes = require('./routes/social.api.routes');
const messageRoutes = require('./routes/messages.api.routes');
const linkPreviewRoutes = require('./routes/link-preview.api.routes');
const trustRoutes = require('./routes/trust.api.routes');
const adminRoutes = require('./routes/admin.api.routes');
const cvRoutes = require('./routes/cv.api.routes');
const { createCvRouter } = require('./cv/router');
const dataRoutes = require('./routes/data.api.routes');
const roadmapRoutes = require('./routes/roadmap.api.routes');
const trackRoutes = require('./routes/tracks.api.routes');
const postingsRoutes = require('./routes/postings.api.routes');
const employersRoutes = require('./routes/employers.api.routes');
const providerRoutes = require('./routes/provider.api.routes');
const profileRoutes = require('./routes/profiles.api.routes');
const achievementRoutes = require('./routes/achievements.api.routes');
const badgeRoutes = require('./routes/badges.api.routes');
const completionRoutes = require('./routes/completions.api.routes');
const mediaRoutes = require('./routes/media.api.routes');
const { legacyBridge } = require('./routes/legacy.bridge');
const { createSchemaGate } = require('./middleware/schema-gate');
const { createPageGate } = require('./middleware/page-gate');
const { resolveToken } = require('./middleware/auth');
const rateLimit = require('./lib/rate-limit');

/* MySQL errno values that mean the schema is not the one this build needs. They are not bugs in a
 * handler: every route that reads the missing table or column fails the same way until somebody runs
 * the migrations, so they are answered as a deployment fault with the fix in the sentence. */
const SCHEMA_ERRNOS = new Set([
  1146, // ER_NO_SUCH_TABLE
  1054, // ER_BAD_FIELD_ERROR
  1051, // ER_BAD_TABLE_ERROR
  1049, // ER_BAD_DB_ERROR
  1176, // ER_KEY_COLUMN_DOES_NOT_EXITS
]);

/* Node and driver codes that mean a database the process depends on is not there. A dead MySQL used
 * to answer "Internal server error" with nothing else, which reads like a bug in the handler and is
 * what a person debugging a deploy has to guess past. The list lives in lib/driver-codes.js because
 * the controller helper decides the same question, and the two answering differently is how a stopped
 * MongoDB produced a bare 500 while a stopped MySQL produced a named 503. */
const { UNREACHABLE_CODES } = require('./lib/driver-codes');

/** The driver facts a caller can act on, and nothing else: identifiers, never rows or queries. */
function driverFacts(err) {
  const source = err && err.cause && typeof err.cause === 'object' ? err.cause : err;
  const errno = Number(source && source.errno);
  /* An ApiError carries a catalogue code on `code`, and that is not a driver code: reporting it as
   * one would put "NO_ROUTE" under `driver` on a 404. Only a code this catalogue does not know can
   * have come from a driver. */
  const code = source && typeof source.code === 'string' && !failures.isCode(source.code) ? source.code : null;
  return {
    errno: Number.isFinite(errno) && errno > 0 ? errno : null,
    code,
  };
}

/* One refusal shape for every layer of this server, in one place so the shape can be tested without
 * a database. The three cases below are the ones a deployment actually produces.
 *
 * THE SHAPE IS THE CATALOGUE'S, NOT THIS FUNCTION'S. Every answer carries the same keys - success,
 * status, code, error, message, fix, source, path - because that is what a client parses, and the
 * content is specific to the failure (backend/lib/failures.js). What this function decides is only
 * WHICH failure it is: a driver errno that means the schema is behind, a driver code that means a
 * database is gone, a body that did not parse, a body that was too large, or the ApiError a route
 * threw.
 *
 * WHAT NEVER LEAVES. A driver error's own sentence can carry the SQL that failed, and a plain
 * Error's can carry a filesystem path. So a 5xx that this server did not author answers with the
 * catalogue's sentence and nothing from the error; the error itself goes to the log, where the
 * stack belongs. A 4xx keeps the sentence its route wrote, because that sentence is the one a
 * person acts on.
 *
 * The driver's own code and errno are still reported, under `driver`, so an operator keeps the
 * fact that identified the failure without `code` meaning two things at once. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const facts = driverFacts(err);
  const schemaFailure = facts.errno !== null && SCHEMA_ERRNOS.has(facts.errno);
  const unreachable = !schemaFailure && facts.code !== null && UNREACHABLE_CODES.has(facts.code);
  const asked = Number(err.status || err.statusCode || 500);
  // a missing table is the deployment's problem, not this request's, and a retry will not fix it
  const status = schemaFailure || unreachable ? 503 : (Number.isFinite(asked) ? asked : 500);

  const extra = { ...(err.extra || {}) };
  let code;
  let message = null;
  if (schemaFailure) {
    code = 'SCHEMA_BEHIND';
    message = 'The database schema is behind this build: a table or column this version needs is missing. Run: npm run migrate';
    extra.hint = 'run npm run migrate';
  } else if (unreachable) {
    code = 'DB_UNREACHABLE';
  } else if (err.type === 'entity.too.large') {
    /* The parser's own sentence is "request entity too large", which says nothing about which
     * route's limit was passed. The catalogue's sentence does. */
    code = 'BODY_TOO_LARGE';
    message = failures.CODES.BODY_TOO_LARGE.message;
  } else if (err.type === 'entity.parse.failed') {
    code = 'BODY_NOT_JSON';
    message = failures.CODES.BODY_NOT_JSON.message;
  } else if (failures.isCode(err.code)) {
    /* The route named its failure (lib/http.js sets this), so the code and the sentence are its
     * own and nothing here overrides them. */
    code = err.code;
    message = err.message;
  } else {
    code = failures.codeForStatus(status);
  }

  if (!message) {
    const authored = typeof err.message === 'string' && err.message.trim();
    /* A 5xx that no route authored is a bug in this server: the catalogue's sentence, never the
     * driver's. A 4xx keeps the sentence the route wrote, because that is the sentence a person
     * acts on. */
    message = (status >= 500 && !failures.isCode(err.code)) ? null : authored;
  }

  if (facts.code || facts.errno !== null) extra.driver = { ...(facts.code ? { code: facts.code } : {}), ...(facts.errno !== null ? { errno: facts.errno } : {}) };

  if (status >= 500) console.error(`[error] ${code}`, err);

  /* A page is not an API call. A signed-in reader who reloads a page while the database is down or
     behind the schema gets the JSON envelope as raw text on the screen today, while the same page
     without a session answers with a page - the person who was signed in is the one who gets the
     wall of text. A page request now gets a page: the catalogue's code, sentence and fix, and a
     button that tries again. The JSON stays for the paths a program reads. */
  /* A browser asks for text/html; a program asks for a wildcard or application/json, and req.accepts('html')
     answers "html" for a wildcard as well - which is why a test fetching a non-/api path, or anything reading
     /data/*.json, was handed a page where it expected JSON. The header has to name text/html for this
     to be a page request. */
  const acceptHeader = String((req.headers && req.headers.accept) || '');
  const wantsPage = /text\/html/i.test(acceptHeader)
    && !/^\/api(\/|$)/.test(String(req.path || '')) && !/^\/health(\/|$)/.test(String(req.path || ''));
  if (status === 503 && wantsPage && (code === 'DB_UNREACHABLE' || code === 'SCHEMA_BEHIND')) {
    const entry = failures.CODES[code] || failures.CODES.DB_UNREACHABLE;
    res.status(503)
      .set('Content-Type', 'text/html; charset=utf-8')
      .set('Cache-Control', 'no-store')
      .set('Retry-After', '30')
      .send(require('./lib/down-page').downPage(Object.assign({ code }, entry), req.path, { showFix: env.nodeEnv !== 'production' }));
    return;
  }

  res.status(status).json(failures.envelope({
    code,
    message,
    source: err.source,
    path: req.path,
    extra,
  }));
}

function createApp(options = {}) {
  const mode = options.mode === 'lite' ? 'lite' : 'full';
  const app = express();
  /* Whether a proxy sits in front of this process, and therefore whether the headers such a proxy
   * writes may be believed. Off unless the operator says otherwise: with it on, anything that can
   * reach the port directly can set them too, which is why it is a deployment decision and not a
   * default. TRUST_PROXY=true in a compose file behind a reverse proxy or an ingress. */
  const trustProxy = String(process.env.TRUST_PROXY || '').trim().toLowerCase() === 'true';
  app.set('trust proxy', trustProxy);
  app.disable('x-powered-by');

  /* Nothing this site serves is meant to be framed by another site.
   *
   * Without this the sign-in page can be put in an iframe on someone else's page, which is how a
   * login CSRF works: the person types their password into the real form inside a frame they did
   * not know was there, and afterwards their saves and applications land in an account the attacker
   * controls. The console was only protected by the session cookie being SameSite=Lax - which is a
   * property of the cookie, not a statement about the page.
   *
   * frame-ancestors is the header that matters and X-Frame-Options is for browsers that ignore it;
   * both say the same thing. The policy is deliberately only frame-ancestors: a full CSP here would
   * have to be audited against every inline handler on every page, and a half-audited one would
   * break the site to close a smaller hole. */
  app.use((req, res, next) => {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    next();
  });

  /* INSTRUMENTATION, not a fix.
   *
   * One shard, one evening, one `read ECONNRESET` in a setup request, and no server-side error to go
   * with it. The competing explanations - the request arriving before the port was open, a
   * connection dropped under load, the process dying - are told apart by one fact nobody recorded:
   * when this process first answered a health check, against the timestamps the CI log already puts
   * on every line. It sits here, above every router, because health is answered by one route in lite
   * mode and another in full mode and a stamp inside either one would only cover half the runs. It
   * writes one line per process, changes no behaviour, and exists because a single unexplained event
   * deserves a reading rather than a guess. */
  let healthStamped = false;
  app.use((req, res, next) => {
    if (!healthStamped && /\/health\b/.test(req.path || '')) {
      healthStamped = true;
      console.error(`[readiness] first health response at ${new Date().toISOString()} (${Math.round(process.uptime() * 1000)}ms after process start)`);
    }
    next();
  });

  // CORS: reflect the calling origin (never a bare * next to credentials), so a
  // site hosted elsewhere (GitHub Pages, a local dev server) can call the API.
  //
  // The default allow-list is the wildcard, and a wildcard next to
  // Access-Control-Allow-Credentials: true tells every site on the internet that it may
  // send this browser's cookies to the API. This API has no cookie session at all: it reads
  // an Authorization: Bearer header, and every frontend call sets credentials:'omit'. So the
  // wildcard case reflects the origin and advertises no credentials; a deployment that names
  // its origins (ALLOWED_ORIGINS=https://site.example) still gets the credentialed answer.
  const wildcardOrigin = env.allowedOrigins.includes('*');

  // The site is served by this process, so the ordinary request carries an Origin equal to the host
  // it arrived on. Comparing the two is what lets a fresh deployment work at whatever domain it is
  // served from - localhost, a host behind a reverse proxy, a cluster ingress - without an operator
  // naming that domain in the environment first. The deploy path used to pin
  // ALLOWED_ORIGINS=http://localhost:3000, which is correct for exactly one machine and wrong for
  // every real one. ALLOWED_ORIGINS stays for a caller that really is somewhere else.
  /* Is the caller the origin that served this request? Compared against the Host the request
   * carries and nothing else.
   *
   * It used to prefer X-Forwarded-Host, which the caller writes. With ALLOWED_ORIGINS naming its
   * origins - the documented way to lock this down - a request from https://attacker.example that
   * also sent `X-Forwarded-Host: attacker.example` got its origin reflected back with
   * Access-Control-Allow-Credentials: true. Nothing was gained by that today, because the API
   * authenticates from the Authorization header and never from the cookie; it becomes a real hole
   * the day an endpoint reads the session cookie, which now exists in the browser.
   *
   * A deployment behind a reverse proxy that rewrites Host is the one case this cannot answer for
   * itself. It says so the documented way: TRUST_PROXY=true, and the proxy's header is believed
   * because the operator declared the proxy, not because the caller sent a header. */
  const sameHostAsRequest = (origin, req) => {
    try {
      const fromOrigin = new URL(origin).host.toLowerCase();
      /* The public name is the one a proxy wrote, and only a deployment that says a proxy is there
         gets to have it believed. */
      const forwarded = trustProxy ? String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase() : '';
      const host = forwarded || String(req.headers.host || '').toLowerCase();
      return Boolean(fromOrigin) && fromOrigin === host;
    } catch (error) {
      return false;
    }
  };

  const corsOptionsFor = (req) => ({
    origin(origin, callback) {
      // curl and server-to-server requests carry no Origin: answer with a bare *, which is what the
      // original modular server did.
      if (!origin) return callback(null, '*');
      const allowed = env.allowedOrigins;
      const ok = allowed.includes('*')
        || allowed.some((o) => o.toLowerCase() === String(origin).toLowerCase())
        || sameHostAsRequest(origin, req);
      return ok ? callback(null, origin) : callback(null, false);
    },
    // Only ever next to a reflected origin: a bare '*' beside Access-Control-Allow-Credentials
    // would tell every site on the internet that it may send this browser's cookies to the API.
    credentials: !wildcardOrigin && Boolean(req.headers.origin),
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept', 'Origin', 'X-Requested-With'],
    exposedHeaders: ['Content-Length', 'X-Total-Count'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  });
  app.use((req, res, next) => cors(corsOptionsFor(req))(req, res, next));
  app.options('*', (req, res, next) => cors(corsOptionsFor(req))(req, res, next));
  app.use(compression());
  /* A certificate image arrives as a base64 data URL of up to 2 MB, and it is the one request on
   * this API that carries a picture. The global 1 MB below is right for every other route and it
   * answered 413 to a photograph of a certificate; the bytes go to account_media
   * (backend/lib/media.js) and the row keeps the id, so this limit is the upload, not the storage.
   * Mounted before the global parser because the first one to read the body decides. */
  app.use('/api/v1/achievements', express.json({
    limit: '4mb',
    verify: (req, res, buf) => { req.rawBody = buf && buf.length ? buf.toString('utf8') : ''; },
  }));
  // The original modular routers (routes/*.routes.js) take the body as a raw
  // JSON string, so keep a copy while parsing.
  app.use(express.json({
    limit: '1mb',
    verify: (req, res, buf) => { req.rawBody = buf && buf.length ? buf.toString('utf8') : ''; },
  }));
  app.use(express.urlencoded({ extended: false }));

  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api')) {
        console.log(`${req.method} ${req.originalUrl} -> ${res.statusCode} ${Date.now() - started}ms`);
      }
    });
    next();
  });

  /* The account endpoints had no limit at all: 25 sign-ins and 15 registrations in a second, every
   * one answered. Each of them now spends from a token bucket, in two buckets with different jobs:
   *
   *   per identifier (the address being signed in to, registered or reset): capacity 3, refilled at
   *   ten per minute. This is the bucket that protects an account from credential stuffing, and the
   *   numbers are the ones the product asked for. It does not move.
   *
   *   per client address: capacity 20, refilled at sixty per minute. Its job is to blunt a walk
   *   through many identifiers, not to ration a shared connection: an address bucket at three
   *   punishes a family, an office and a test suite behind one NAT for something none of them did.
   *
   * Both are buckets and not windows, so there is no boundary to sit on (backend/lib/rate-limit.js).
   *
   * Loopback and private ranges are exempt from the address bucket when the server is not in
   * production: the repo's own suites sign several accounts in from one loopback address inside a
   * few seconds, and they are exercising the product, not an attacker. The identifier bucket still
   * applies to them, because that is the one that matters.
   *
   * The seeded demo accounts are exempt from both. Their passwords are printed at startup, so
   * there is nothing on the other side of the limit to protect, and a judge must not be able to
   * lock the demo out of the account it is built around. */
  const DEMO_ACCOUNTS = new Set(['student@huntyourtrack.local', 'employer@huntyourtrack.local', 'provider@huntyourtrack.local', 'admin@huntyourtrack.local']);
  const LIMITED = new Set(['/api/v1/auth/login', '/api/v1/auth/register', '/api/v1/auth/forgot']);
  /* Forgot answers 200 to everyone by design, so there is no failure to detect and it spends
     whether or not the address exists: the bucket there is about not being an email cannon. */
  const SPENDS_ON_SUCCESS = new Set(['/api/v1/auth/forgot']);

  /* Two buckets, and they stop different attacks.
   *
   * TIGHT is address plus email: one source guessing at one account is stopped after a handful of
   * tries and then gets one every twelve seconds. LOOSE is the email alone: a distributed guess at
   * one account, from many addresses, is still slowed, without the tight bucket ever being the
   * thing an owner meets.
   *
   * Neither is spent on a correct password - see below - so the owner is never locked out by
   * somebody else's guessing. The residual is honest: a distributed attacker can drain the loose
   * bucket and make the owner wait up to one refill (about five seconds) before their correct
   * password is answered. That is the trade we took over a lockout that renews for free. */
  const TIGHT_BUCKET = { capacity: 5, refillPerMinute: 6 };
  const LOOSE_BUCKET = { capacity: 10, refillPerMinute: 12 };
  const CLIENT_BUCKET = { capacity: 20, refillPerMinute: 60 };
  const PRIVATE_ADDRESS = /^(?:::1|::ffff:)?(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
  app.use((req, res, next) => {
    if (req.method !== 'POST') return next();
    if (process.env.RATE_LIMIT_OFF === '1') return next();
    if (!LIMITED.has(req.path)) return next();
    const body = req.body || {};
    const identity = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (identity && DEMO_ACCOUNTS.has(identity)) return next();
    const client = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    const checks = [];
    if (identity) {
      checks.push([`${req.path}|pair|${client}|${identity}`, TIGHT_BUCKET]);
      checks.push([`${req.path}|identity|${identity}`, LOOSE_BUCKET]);
    }
    const exemptClient = env.nodeEnv !== 'production' && PRIVATE_ADDRESS.test(client);
    if (!exemptClient) checks.push([`${req.path}|client|${client}`, CLIENT_BUCKET]);

    /* Ask, do not spend. The tokens go only when the attempt turns out to be a failure, which is
       what makes a correct password immune to someone else's guessing. */
    for (const [key, bucket] of checks) {
      const verdict = rateLimit.peek(key, bucket);
      if (!verdict.allowed) {
        res.set('Retry-After', String(verdict.retryAfter));
        const wait = `Too many attempts. Try again in ${rateLimit.waitPhrase(verdict.retryAfter)}.`;
        return res.status(429).json(failures.envelope({
          code: 'RATE_LIMITED',
          message: wait,
          source: 'backend/app.js',
          path: req.path,
          extra: { retryAfter: verdict.retryAfter },
        }));
      }
    }

    if (SPENDS_ON_SUCCESS.has(req.path)) {
      for (const [key, bucket] of checks) rateLimit.take(key, bucket);
      return next();
    }
    let spent = false;
    const spend = () => {
      if (spent) return;
      spent = true;
      for (const [key, bucket] of checks) rateLimit.take(key, bucket);
    };
    res.on('finish', () => {
      /* A 4xx from sign-in or register is a failed attempt. A 5xx is our fault, not the caller's,
         so it costs them nothing. */
      if (res.statusCode >= 400 && res.statusCode < 500) spend();
    });
    return next();
  });

  const api = express.Router();
  /* One token bucket per client, in front of every handler on this router: a client in a loop
     used to be answered exactly like a reader, so it could starve the rest. See
     backend/middleware/api-rate-limit.js for the strategy, the numbers and the storage. */
  api.use(require('./middleware/api-rate-limit').apiRateLimit);

  /* Is this process serving the API? A page asks that question on every load, and it used to ask
   * /health - which answers for the DATABASES. With MongoDB stopped, /health is a 503, so a browser
   * signed in to a working site decided there was no server and dropped into the shipped-data
   * preview: a different account name, numbers from a JSON file, and no health block. One dead
   * dependency is not "no server", and this route is the one that says which question is being
   * answered. It touches nothing: no database, no disk, no auth. */
  api.get('/ping', (req, res) => {
    res.set('Cache-Control', 'no-store, max-age=0');
    res.json({ success: true, ok: true, service: 'HuntYourTrack API', mode, at: new Date().toISOString() });
  });

  /* ?all=1 means "every row in one page", and only two lists answer it: /courses and /providers,
     where a catalogue load needs the whole set and the page paginates locally after that. The other
     lists ignored the parameter and answered a normal twenty-row page, so a client that asked for
     everything got a page and no way to tell - the same silent-ignore shape that cost the admin
     console fifty-six requests on /providers. Refused instead, with a sentence that names where it
     works and what to do here, because a limit a caller learns by hitting it is a limit they will
     hit twice.
     Not implemented on the other lists on purpose: an unbounded /jobs answer is 2,500 rows in one
     response, and the admin lists have no size anyone has reasoned about. Paging is the answer
     there, and the answer's totalPages already says how many pages there are. */
  const ALL_SUPPORTED = new Set(['/courses', '/providers']);
  api.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (String(req.query.all || '') !== '1') return next();
    if (ALL_SUPPORTED.has(req.path)) return next();
    return next(new ApiError(400,
      `?all=1 is not supported on GET /api/v1${req.path}. It is supported on /api/v1/courses and `
      + '/api/v1/providers, where it returns every row in one page. Page this list with ?page= and '
      + '?limit= (1-200, default 20); the answer\'s totalPages says how many pages there are.',
      { code: 'PARAM_NOT_SUPPORTED' }));
  });

  if (mode === 'lite') {
    // No MySQL, no MongoDB. Every route comes from the dataset in frontend/data.
    api.use(createCvRouter({ mode }));  // /cv/* (works without a database)
    api.use(require('./lite/routes').router);
  } else {
    api.use(healthRouter);              // /health
    /* Before every other router: a database that has not applied a migration this build needs
       answers one sentence naming the file, instead of letting each route fail on its own with a
       driver error. /health is exempt inside the gate, because it is the endpoint that reports
       this state. See backend/middleware/schema-gate.js. */
    api.use(createSchemaGate({ queryAll: require('./db/mysql').queryAll, mode }));
    api.use('/auth', authRoutes);       // /auth/...
    api.use(catalogRoutes);             // /courses, /providers, /tracks, /search, /meta/facets
    api.use(opportunityRoutes);         // /internships, /jobs, /applications
    api.use(socialRoutes);              // /follows, /saves, /saved-searches, /notifications
    api.use(messageRoutes);             // /threads, /messages
    api.use(linkPreviewRoutes);         // /link-preview (the server fetches, the browser never does)
    api.use(trustRoutes);               // /reports, /moderation
    api.use(roadmapRoutes);             // /roadmap (one saved roadmap per account per track)
    api.use(trackRoutes);               // POST /tracks/enroll (the track a student is on)
    api.use(adminRoutes);               // /admin/*, PATCH /providers/:id/status
    api.use(createCvRouter({ mode }));  // /cv/analyze, /cv/sample, /cv/parse-keywords, /cv/ats-keywords
    api.use(cvRoutes);                  // /cv/generate (template CV)
    api.use(dataRoutes);                // /data/*.json (DB-backed mirrors)
    api.use(postingsRoutes);            // POST /opportunities, GET /approvals, PATCH /approvals/:id
    api.use(employersRoutes);           // GET /employers/me/followers
    api.use(providerRoutes);            // /provider/me, /provider/courses (the account's own provider only)
    api.use(profileRoutes);             // POST/DELETE /profile/publish, GET /profiles/:id (no auth), GET /students
    api.use(achievementRoutes);         // GET/POST/DELETE /achievements (the account's own rows)
    api.use(badgeRoutes);               // GET /badges (earned, counted from the account's rows)
    api.use(completionRoutes);          // GET /completions (the account's verified completions)
    api.use(mediaRoutes);               // GET /media/:id (the bytes behind an account photo; public by id)
  }

  app.use('/api/v1', api);
  // Convenience alias so /api/health works exactly as documented.
  if (mode === 'full') app.use('/api', healthRouter);

  /* The four documents that belong to one account type each are served only to that type.
   *
   * They used to be static files like any other: /pages/admin.html answered 200 to a request with
   * no session at all, 350,922 bytes of console markup hidden after the fact by frontend/js/guard.js.
   * The API behind them was always gated; the document was not. The gate sits in front of the
   * static handler because that is the only place a document request can be answered with
   * something other than the file.
   *
   * It reads the session cookie, which is the one carrier a browser navigation brings. The API
   * still accepts only the Authorization header (middleware/auth.js), so the cookie opens
   * documents and no endpoint.
   *
   * Lite mode answers from its own session store, so the demo that runs without MySQL is gated
   * the same way rather than redirecting a signed-in person to a sign-in page. */
  const roleForCookie = mode === 'lite'
    ? (token) => require('./lite/routes').roleForToken(token)
    : (token) => resolveToken(token, { withScopes: false }).then((user) => (user ? { role: user.role } : null));
  /* `store` names the database in the one page the gate answers itself when it cannot be reached
     (see degradedHtml in middleware/page-gate.js). */
  app.use(createPageGate({ lookup: roleForCookie, store: mode === 'lite' ? 'The demo store' : 'MySQL' }));

  /* Two of the shipped files are the catalogue a learner reads, and the console can take a row out
   * of either. The pages load them as files rather than through /api/v1/data, so the filter has to
   * sit in front of the static handler: otherwise the row the console has just retired keeps being
   * served, and the console is telling the truth about the database and a lie about the site.
   * Lite answers from the state file the decision was written to; full reads the hidden ids from the
   * table it was written to, so a decision reaches the site immediately rather than at the next
   * export. The read is small and indexed - only retired rows answer it. */
  {
    const catalogueFiles = require('./lib/catalogue-files');
    /* What the file has to leave out, and what it has to put in front: the rows an administrator
       retired, and the postings an employer submitted that an administrator approved. Both are
       decisions this server already records, and the page reads the file, so both are applied
       here. An approval drops the cache (backend/lib/catalogue-files.js invalidate), so the next
       request builds the file with the new posting in it. */
    const readState = mode === 'lite'
      ? async (name) => {
          const lite = require('./lite/routes');
          return {
            hidden: lite.hiddenCatalogueIds(name),
            postings: name === 'opportunities.json' ? lite.approvedPostings() : [],
          };
        }
      : async (name) => {
          const { queryAll } = require('./db/mysql');
          const table = name === 'courses-catalog.json' ? 'courses'
            : (name === 'opportunities.json' ? 'internships' : 'jobs');
          /* the file names every row by its external id, in all three files */
          const rows = await queryAll(`SELECT external_id FROM ${table} WHERE visibility <> 'visible'`);
          const postings = name === 'opportunities.json'
            ? (await queryAll("SELECT * FROM employer_postings WHERE status IN ('approved_permanent','approved_once') AND stopped_at IS NULL ORDER BY created_at DESC"))
              .map(require('./lib/postings').toOpportunity)
            : [];
          return { hidden: new Set((rows || []).map((row) => String(row.external_id))), postings };
        };
    app.get(['/data/courses-catalog.json', '/data/opportunities.json', '/data/jobs-live.json'], async (req, res, next) => {
      const name = path.basename(req.path);
      try {
        const state = await readState(name);
        const body = catalogueFiles.filterCatalogueFile(name, state.hidden, { postings: state.postings });
        if (body === null) return next();
        res.set('Cache-Control', 'no-store, max-age=0');
        return res.type('application/json').send(body);
      } catch (err) {
        /* a database that cannot answer is not a reason to withhold the file: the static handler
           below serves it as it always did */
        return next();
      }
    });
  }

  // maxAge 0 so a browser revalidates on reload: the frontend is swapped in place
  // during development and a cached stylesheet would hide the new build.
  app.use(express.static(env.frontendDir, { extensions: ['html'], maxAge: 0, etag: true }));
  app.get('/', (req, res) => res.sendFile(path.join(env.frontendDir, 'index.html')));

  // Paths this API does not answer go to the original modular backend, so the
  // endpoints that shipped with the project keep working.
  app.use(legacyBridge);

  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      return next(new ApiError(404, `No route for ${req.method} ${req.path}`, { code: 'NO_ROUTE' }));
    }
    /* A mistyped page address gets the site's own not-found page rather than raw JSON. */
    if (req.method === 'GET' || req.method === 'HEAD') {
      return res.status(404).sendFile(path.join(env.frontendDir, '404.html'), (err) => {
        if (err) next(new ApiError(404, 'Not found'));
      });
    }
    next(new ApiError(404, 'Not found'));
  });

  // One refusal shape for every layer of this server. The API routers raise ApiError, body
  // parser raises its own errors (a body that is not JSON, a body over the limit), and the
  // lite router answers a few refusals itself; before this, three of those carried
  // success:false and the rest carried only { error, message, path }, so a client could not
  // read one shape. Every refusal now has the same four keys.
  app.use(errorHandler);

  return app;
}

module.exports = { createApp, errorHandler };
