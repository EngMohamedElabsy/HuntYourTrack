'use strict';
const path = require('path');
const express = require('express');
const cors = require('cors');
const compression = require('compression');
const env = require('./config/env');
const { ApiError } = require('./lib/http');

const { router: healthRouter } = require('./routes/health.api.routes');
const authRoutes = require('./routes/auth.api.routes');
const catalogRoutes = require('./routes/catalog.api.routes');
const opportunityRoutes = require('./routes/opportunities.api.routes');
const socialRoutes = require('./routes/social.api.routes');
const messageRoutes = require('./routes/messages.api.routes');
const trustRoutes = require('./routes/trust.api.routes');
const adminRoutes = require('./routes/admin.api.routes');
const cvRoutes = require('./routes/cv.api.routes');
const { createCvRouter } = require('./cv/router');
const dataRoutes = require('./routes/data.api.routes');
const roadmapRoutes = require('./routes/roadmap.api.routes');
const postingsRoutes = require('./routes/postings.api.routes');
const employersRoutes = require('./routes/employers.api.routes');
const providerRoutes = require('./routes/provider.api.routes');
const profileRoutes = require('./routes/profiles.api.routes');
const achievementRoutes = require('./routes/achievements.api.routes');
const { legacyBridge } = require('./routes/legacy.bridge');
const rateLimit = require('./lib/rate-limit');

function createApp(options = {}) {
  const mode = options.mode === 'lite' ? 'lite' : 'full';
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');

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
  const corsOptions = {
    origin(origin, callback) {
      // curl, same-origin and server-to-server requests carry no Origin: answer
      // with a bare *, which is what the original modular server did.
      if (!origin) return callback(null, '*');
      const allowed = env.allowedOrigins;
      const ok = allowed.includes('*') || allowed.some((o) => o.toLowerCase() === String(origin).toLowerCase());
      return ok ? callback(null, origin) : callback(null, false);
    },
    credentials: !wildcardOrigin,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept', 'Origin', 'X-Requested-With'],
    exposedHeaders: ['Content-Length', 'X-Total-Count'],
    maxAge: 600,
    optionsSuccessStatus: 204,
  };
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(compression());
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
  const IDENTITY_BUCKET = { capacity: 3, refillPerMinute: 10 };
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
    if (identity) checks.push([`${req.path}|identity|${identity}`, IDENTITY_BUCKET]);
    const exemptClient = env.nodeEnv !== 'production' && PRIVATE_ADDRESS.test(client);
    if (!exemptClient) checks.push([`${req.path}|client|${client}`, CLIENT_BUCKET]);
    for (const [key, bucket] of checks) {
      const verdict = rateLimit.take(key, bucket);
      if (!verdict.allowed) {
        res.set('Retry-After', String(verdict.retryAfter));
        return res.status(429).json({
          success: false,
          error: `Too many attempts. Try again in ${verdict.retryAfter} seconds.`,
          message: `Too many attempts. Try again in ${verdict.retryAfter} seconds.`,
          retryAfter: verdict.retryAfter,
          path: req.path,
        });
      }
    }
    return next();
  });

  const api = express.Router();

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
      + '?limit= (1-200, default 20); the answer\'s totalPages says how many pages there are.'));
  });

  if (mode === 'lite') {
    // No MySQL, no MongoDB. Every route comes from the dataset in frontend/data.
    api.use(createCvRouter({ mode }));  // /cv/* (works without a database)
    api.use(require('./lite/routes').router);
  } else {
    api.use(healthRouter);              // /health
    api.use('/auth', authRoutes);       // /auth/...
    api.use(catalogRoutes);             // /courses, /providers, /tracks, /search, /meta/facets
    api.use(opportunityRoutes);         // /internships, /jobs, /applications
    api.use(socialRoutes);              // /follows, /saves, /saved-searches, /notifications
    api.use(messageRoutes);             // /threads, /messages
    api.use(trustRoutes);               // /reports, /moderation
    api.use(roadmapRoutes);             // /roadmap (one saved roadmap per account per track)
    api.use(adminRoutes);               // /admin/*, PATCH /providers/:id/status
    api.use(createCvRouter({ mode }));  // /cv/analyze, /cv/sample, /cv/parse-keywords, /cv/ats-keywords
    api.use(cvRoutes);                  // /cv/generate (template CV)
    api.use(dataRoutes);                // /data/*.json (DB-backed mirrors)
    api.use(postingsRoutes);            // POST /opportunities, GET /approvals, PATCH /approvals/:id
    api.use(employersRoutes);           // GET /employers/me/followers
    api.use(providerRoutes);            // /provider/me, /provider/courses (the account's own provider only)
    api.use(profileRoutes);             // POST/DELETE /profile/publish, GET /profiles/:id (no auth), GET /students
    api.use(achievementRoutes);         // GET/POST/DELETE /achievements (the account's own rows)
  }

  app.use('/api/v1', api);
  // Convenience alias so /api/health works exactly as documented.
  if (mode === 'full') app.use('/api', healthRouter);

  // maxAge 0 so a browser revalidates on reload: the frontend is swapped in place
  // during development and a cached stylesheet would hide the new build.
  app.use(express.static(env.frontendDir, { extensions: ['html'], maxAge: 0, etag: true }));
  app.get('/', (req, res) => res.sendFile(path.join(env.frontendDir, 'index.html')));

  // Paths this API does not answer go to the original modular backend, so the
  // endpoints that shipped with the project keep working.
  app.use(legacyBridge);

  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next(new ApiError(404, `No route for ${req.method} ${req.path}`));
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
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error('[error]', err);
    // a body over the limit is a refusal a person can act on, not a parser message
    const message = err.type === 'entity.too.large'
      ? 'That request body is larger than the 1 MB this API accepts.'
      : (status >= 500 && env.nodeEnv === 'production'
        ? 'Internal server error'
        : (err.message || 'Internal server error'));
    res.status(status).json({
      success: false,
      error: message,
      message,
      ...(err.extra || {}),
      path: req.path,
    });
  });

  return app;
}

module.exports = { createApp };
