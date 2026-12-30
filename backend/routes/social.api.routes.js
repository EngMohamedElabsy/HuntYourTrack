'use strict';
/**
 * Follows, saved items, saved searches (MongoDB payloads) and notifications.
 */
const express = require('express');
const { queryAll, one } = require('../db/mysql');
const { normaliseArabicName } = require('../lib/arabic-names');
const { asyncHandler, ApiError, pagination, paged } = require('../lib/http');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const { FOLLOW_TYPES, normalizeFollowType, followTargetId, isFollowType, companyFollowIdentity } = require('../lib/follows');
const mongo = require('../db/mongo');
const { providerIdFrom: providerIdIn } = require('../lib/provider-lookup');
const { slugify } = require('../lib/shapes');
const { LIVE: LIVE_POSTING_STATUSES } = require('../lib/postings');
const livePostingParams = LIVE_POSTING_STATUSES.map(() => '?').join(', ');

const router = express.Router();
const roadmapSkills = require('../lib/roadmap-skills');

/* The decision lives in lib/provider-lookup.js, which is pure and unit-tested; this is only the
   query it is handed. `id` is in the list because every other item type is addressed by it, so
   {itemType: 'provider', id: 'coursera'} must mean providerSlug 'coursera' rather than a 404. */
function findProvider(key) {
  return key.column === 'id'
    ? one('SELECT id FROM providers WHERE id = ?', [key.value])
    : one('SELECT id FROM providers WHERE slug = ?', [key.value]);
}

function providerIdFrom(body) {
  return providerIdIn(body, findProvider);
}

/* The provider a follow names by its name, on the follow path only.
 *
 * providerLookup (lib/provider-lookup.js) is shared with /saves, and a save that resolved to a
 * different provider because this route widened the helper would be a worse bug than a misleading
 * sentence. So the name read lives here: the slug the name makes, then the name as the catalogue
 * spells it. This is what makes the refusal below honest - it names id, slug and name, so all three
 * have to be read. */
async function providerIdFromName(name) {
  const named = String(name || '').trim();
  if (!named) return null;
  const bySlug = await findProvider({ column: 'slug', value: slugify(named) });
  if (bySlug && bySlug.id != null) return bySlug.id;
  const byName = await one('SELECT id FROM providers WHERE name = ? LIMIT 1', [named]);
  return byName && byName.id != null ? byName.id : null;
}

router.post('/follows', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  /* The same vocabulary lite mode accepts (backend/lib/follows.js): targetType or entityType, and
     `employer` is `company`. A follow that answers 201 in lite must not answer 400 here. */
  const entityType = normalizeFollowType(body);
  if (!isFollowType(entityType)) {
    throw new ApiError(400, `entityType must be ${FOLLOW_TYPES.join(', ')}.`);
  }
  let providerId = null;
  let trackSlug = null;
  /* The name the page showed, kept so the reader can answer it back. A company follow has no
     provider row to join, and the slug alone left the button reading "+ Follow" over a row that
     existed: the page compared "Note Org" with "note-org". */
  let label = null;
  if (entityType === 'provider') {
    providerId = await providerIdFrom(body);
    if (!providerId) providerId = await providerIdFromName(body.name);
    if (!providerId) {
      /* The sentence names the three things this branch reads, and now it reads all three. */
      throw new ApiError(404, 'Provider not found: send providerId, providerSlug or name of a provider in the catalogue.');
    }
  } else if (entityType === 'company') {
    /* A company is not always a provider row: the Hiring Hub follows an employer by name. When no
       provider matches, the follow is kept under the name it was given, which is what GET /follows
       joins back to the page (provider_name is null, track_slug carries the slug, label the name).
     *
     * A body that names no company is refused here rather than stored. It used to be stored: the
       slug came from slugify(''), which answers 'provider', so `if (!slug)` never fired and the
       row read as a nameless provider while the answer said 201. */
    providerId = await providerIdFrom(body);
    if (!providerId) {
      const identity = companyFollowIdentity(body);
      if (!identity) {
        throw new ApiError(400, 'A company follow needs the company it follows: send name with the '
          + 'company, or targetId, id, providerId or providerSlug. Nothing was stored.');
      }
      trackSlug = identity.slug;
      label = identity.name;
    }
  } else if (entityType === 'person') {
    const uuid = followTargetId(body);
    const person = uuid && await one(
      `SELECT uuid, full_name FROM app_users WHERE uuid = ? AND id <> ? AND role <> 'admin' AND status = 'active'`,
      [uuid, req.user.id]
    );
    if (!person) throw new ApiError(404, 'No person to follow with that id.');
    trackSlug = person.uuid;
    label = person.full_name;
  } else {
    trackSlug = String(body.trackSlug || body.track || followTargetId(body) || '').trim();
    if (!trackSlug) throw new ApiError(400, 'trackSlug is required to follow a track.');
  }
  const targetKey = `${entityType}:${providerId || 0}:${trackSlug || ''}`;
  await queryAll(
    'INSERT INTO follows (user_id, entity_type, provider_id, track_slug, label, target_key) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE created_at = created_at',
    [req.user.id, entityType, providerId, trackSlug, label, targetKey]
  );
  const row = await one(FOLLOW_ROW_SELECT + ' AND f.target_key = ?', [req.user.id, targetKey]);
  if (!row) throw new ApiError(500, 'The follow was stored but could not be read back.');
  await mongo.logEvent('follow.create', { actorId: req.user.id, entityType, providerId, trackSlug });
  /* THE SAME ANSWER GET GIVES. This answered the raw table row for everything that is not a person,
     and the raw row carries no publishedCourses: the page writes this answer into its own copy of
     the follow, so the row the reader had just made by pressing Follow on a company could not be
     read back, and its courses group reported a failure that had not happened. One shape, built in
     one place, is what stops the two answers drifting apart again. */
  const follow = shapeFollowRow(row, await companyPublishedCourses([row]));
  res.status(201).json({ success: true, follow });
}));

/* People: find another account by name.
 *
 * The question a person actually asks is "where is my friend", and until this route the answer was
 * "know their exact email or nothing". It searches accounts by name and returns every account
 * except the administrator, and the exclusion is in the WHERE clause, not in a filter here or in
 * the browser. An admin is support; support is not someone people look up, and a rule that lives in
 * a screen is a rule that disappears the next time a screen is written.
 *
 * Every other kind of account is a result, not only students: an employer who posts an opportunity
 * and a provider who holds a seat for a catalogue are people too, and the search that finds a
 * classmate by name has no reason to hide them. Each row carries the role it holds, so a page can
 * say which kind of account a name is before the reader opens it; a provider row also carries the
 * provider it belongs to, because "Laila Mansour" alone does not say which catalogue she speaks
 * for. A suspended or removed account is not a result either - it cannot answer a message, so
 * offering it would be offering a dead end.
 *
 * Three things this route will not do:
 *  - return an email address. A name search that hands back emails is a harvesting tool for anyone
 *    with a student login, and finding a person does not need one.
 *  - return the viewer. A student who types their own name is not a search result; if this ever
 *    looks like a bug, it is not - do not "fix" it by dropping the uuid condition.
 *  - return an administrator, however exactly the name matches.
 */
router.get('/people', requireAuth, asyncHandler(async (req, res) => {
  const term = String(req.query.q || '').trim();
  // one letter is not a search: it is a directory dump with extra steps
  if (term.length < 2) return res.json({ success: true, people: [] });
  const like = '%' + term.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
  /* Two name columns, because an account can carry the Latin name and the Arabic one. The Arabic
     comparison is made on the folded form the database derives (lib/arabic-names.js folds the
     term the same way), so سلمى finds a record stored as سلمي and the reverse. A term in Arabic
     cannot match a Latin name and a Latin term cannot match an Arabic one, so there is no
     cross-script fallback to give back a row nobody typed. */
  const arabicLike = '%' + normaliseArabicName(term).replace(/[\\%_]/g, (m) => '\\' + m) + '%';
  const rows = await queryAll(
    `SELECT u.uuid, u.full_name, u.full_name_ar, u.role, u.faculty, u.department, u.provider_slug, u.avatar_url,
            p.name AS provider_name
       FROM app_users u
       LEFT JOIN providers p ON p.slug = u.provider_slug
      WHERE u.role <> 'admin'
        AND u.status = 'active'
        AND u.uuid <> ?
        AND (u.full_name LIKE ? OR u.full_name_ar_norm LIKE ?)
      ORDER BY (u.full_name = ?) DESC, (u.full_name LIKE ?) DESC, u.full_name ASC
      LIMIT 10`,
    [req.user.uuid, like, arabicLike, term, term + '%']
  );
  res.json({
    success: true,
    people: rows.map((r) => ({
      id: r.uuid,
      name: r.full_name,
      /* The name as the person writes it in Arabic, empty when nobody has filled it. Additive: a
         page that does not know the field draws exactly what it drew before. */
      nameAr: r.full_name_ar || '',
      role: r.role || 'student',
      faculty: r.faculty || '',
      department: r.department || '',
      /* Only a provider seat has one; the column is null on every other account. */
      provider: r.provider_name || '',
      /* The photo the account set for itself, read from the account on every search. Search keeps
         no copy of it, so there is nothing here that can go stale: change the photo and the next
         search draws the new one. Empty when the account never set one, which is a row the page
         draws with initials instead of a hole. */
      avatar: r.avatar_url || '',
    })),
  });
}));

/* One person, opened from a search result.
 *
 * A search result that cannot be opened is a name with nothing behind it: the reader sees who
 * exists and can do nothing about it. This is the row the card opens, and it carries the SAME
 * fields /people answers with - read from the same columns, with the same two exclusions in the
 * WHERE clause (never an administrator, never a suspended account) - plus the two the person wrote
 * about themselves. There is no email here, and no column that could carry one by accident.
 *
 * What the person has chosen to show travels beside it, not inside it: their published profile,
 * when they have one. That payload is the snapshot they built and switched on themselves, and it
 * is already public - GET /profiles/:id answers it with no session at all. This route adds the
 * connection between the account they are found by and the profile they published; it does not
 * widen what the profile says. An account that never published has `published: null`, and the page
 * then shows the person and nothing they did not put there.
 *
 * `bio` and `country` are the fields the person filled in about themselves, and they are answered
 * only while the account has a published profile - the same two fields that profile already prints
 * to strangers. A person who never switched a profile on chose a smaller audience for that text than
 * "any signed-in student who opens my page", and their page carries what a directory row carries:
 * photo, name, role, faculty, department. A name search answers no free text either: a list of
 * people with a paragraph each is a directory nobody asked for.
 *
 * The viewer's own row is a result here, unlike in /people: a person who follows a link to their
 * own page is looking at their own account, and refusing it would be a 404 in their own face. */
/* The published profile behind one account, for a reader with no account: the page a company opens
 * from a link.
 *
 * person.html is the address a search result and the administrator's account row open, and a link
 * somebody sends is read by people who have no account here. Until this route, that reader was
 * bounced to the sign-in page, so the one page built to be opened by a stranger was the one page a
 * stranger could not open.
 *
 * Four rules, and they are the route:
 *
 *   - It is gated on a live publication, not on an account existing. An account that never switched
 *     a profile on is invisible here, exactly as it is to /profiles/:id.
 *   - The body is the one GET /profiles/:id already answers to a stranger: the payload the person
 *     approved, its link id, and when it was published. No account column is read into it, so there
 *     is no field here that the published card does not already print - no role, no email, no
 *     provider, no photo the snapshot does not carry.
 *   - A uuid that belongs to nobody and a uuid whose account never published answer the same 404
 *     with the same sentence, so the route cannot be used to discover who exists.
 *   - Nothing is written. It is one read of one row.
 */
router.get('/people/:id/public', asyncHandler(async (req, res) => {
  const id = String(req.params.id || '').trim();
  const row = /^[0-9a-fA-F-]{36}$/.test(id)
    ? await one(
      `SELECT p.id, p.payload, p.published_at
         FROM profile_publications p
         JOIN app_users u ON u.id = p.account_id
        WHERE u.uuid = ?
          AND u.role <> 'admin'
          AND u.status = 'active'
          AND p.revoked_at IS NULL
        LIMIT 1`,
      [id]
    )
    : null;
  if (!row) throw new ApiError(404, 'This link does not open a profile.');
  /* The skills a finished step earned, read live through the visibility column rather than copied
     into the published snapshot: the snapshot is what the person sent, and a skill is a record on
     their account that item 7's switch can narrow. Only rows whose audience is 'everyone' are
     answered here, so this page cannot show what their own page hides. */
  const skills = await roadmapSkills.readForPerson(id);
  res.json({
    success: true,
    published: { id: row.id, payload: row.payload, publishedAt: isoAt(row.published_at) },
    skills,
  });
}));

router.get('/people/:id', requireAuth, asyncHandler(async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id) throw new ApiError(404, 'No such person.');
  const row = await one(
    `SELECT u.uuid, u.full_name, u.role, u.faculty, u.department, u.provider_slug, u.avatar_url,
            u.bio, u.country, p.name AS provider_name
       FROM app_users u
       LEFT JOIN providers p ON p.slug = u.provider_slug
      WHERE u.uuid = ?
        AND u.role <> 'admin'
        AND u.status = 'active'
      LIMIT 1`,
    [id]
  );
  /* The same sentence for an administrator, a suspended account and an id that never existed: a
     refusal that told them apart would let anyone test which ids are administrators. */
  if (!row) throw new ApiError(404, 'No such person.');
  const published = await one(
    'SELECT id, payload, published_at FROM profile_publications WHERE account_id = (SELECT id FROM app_users WHERE uuid = ?) AND revoked_at IS NULL LIMIT 1',
    [id]
  );
  /* How many accounts follow this person.
   *
   * A person follow is a row in `follows` written by POST /follows in this file: entity_type
   * 'person', and track_slug carries the followed account's uuid (the column the other types use for
   * their slug, reused here for the one id a person has). Nothing counted these rows before: the
   * number the student overview prints is the follows the account MAKES (GET /follows), which is a
   * different fact, so a person's page had no follower count to draw.
   *
   * COUNT(DISTINCT user_id), not COUNT(*): one account following the same person twice is one
   * follower, and the unique key on (user_id, target_key) is the only thing that stops the second
   * row - a store that lost that key must not inflate the number. */
  const followerRow = await one(
    "SELECT COUNT(DISTINCT user_id) AS followers FROM follows WHERE entity_type = 'person' AND track_slug = ?",
    [row.uuid]
  );
  res.json({
    success: true,
    person: {
      id: row.uuid,
      name: row.full_name,
      role: row.role || 'student',
      faculty: row.faculty || '',
      department: row.department || '',
      provider: row.provider_name || '',
      avatar: row.avatar_url || '',
      /* What the account says about itself, and only while it is published: see the note above.
         Empty when the person filled them in and never published, which is the same answer the page
         draws nothing from. */
      bio: published ? (row.bio || '') : '',
      country: published ? (row.country || '') : '',
      /* Always a number, never null: zero followers is an answer, and the page decides whether to
         print it (frontend/js/person.js keeps silence at zero, the way the employer page's follower
         line does). */
      followers: Number(followerRow && followerRow.followers) || 0,
    },
    /* The link id and the payload the person published, or nothing. The payload is the string
       their own profile page wrote; the page that opens it is frontend/js/profile-share.js. */
    published: published
      ? { id: published.id, payload: published.payload, publishedAt: isoAt(published.published_at) }
      : null,
    /* The same rows the public read answers, so a signed-in reader and a signed-out one cannot be
       shown two different pictures of the same person's skills. */
    skills: await roadmapSkills.readForPerson(row.uuid),
  });
}));

/* THE ROW A FOLLOW HAS ON ITS WAY OUT, IN ONE PLACE.
 *
 * Two routes answer a follow - the press that writes one and the list that reads them back - and
 * each built its own shape. The list joined the provider on, named the company a row is really
 * about, and attached the courses that company published; the press answered the raw table row, so
 * a company row it wrote carried no courses to read and the page said so in red. What the page
 * reads has to be the same from both, so both read this. */
const FOLLOW_ROW_SELECT = `SELECT f.*, p.name AS provider_name, p.slug AS provider_slug, p.logo_url, p.type AS provider_type,
            p.course_count, p.country,
            /* What the page compared when it drew the button: the provider's own name, else the
               name the follow was made with, else the slug a row written before this migration carries. */
            CASE WHEN f.entity_type = 'person' THEN u.full_name
                 ELSE COALESCE(p.name, f.label, f.track_slug) END AS target,
            CASE WHEN f.entity_type = 'person' THEN f.track_slug END AS person_uuid,
            CASE WHEN f.entity_type = 'person' THEN u.uuid IS NOT NULL END AS person_available
       FROM follows f LEFT JOIN providers p ON p.id = f.provider_id
       LEFT JOIN app_users u ON f.entity_type = 'person' AND u.uuid = f.track_slug
                            AND u.role <> 'admin' AND u.status = 'active'
      WHERE f.user_id = ?`;

/* The courses a company published, keyed by the name its follow carries. One query for every name
   asked for, because the list asks for all of them at once and one query per row is a query per row. */
async function companyPublishedCourses(rows) {
  const names = [...new Set(rows.filter((row) => row.entity_type === 'company' && row.target)
    .map((row) => String(row.target).trim().toLowerCase()))];
  const courses = new Map();
  if (!names.length) return courses;
  const postings = await queryAll(
    `SELECT posting_id, title, COALESCE(NULLIF(org, ''), employer_name) AS org
       FROM employer_postings
      WHERE kind = 'course' AND status IN (${livePostingParams}) AND stopped_at IS NULL
        AND (deadline IS NULL OR deadline >= CURRENT_DATE)
        AND LOWER(TRIM(COALESCE(NULLIF(org, ''), employer_name))) IN (${names.map(() => '?').join(',')})
      ORDER BY created_at DESC`, [...LIVE_POSTING_STATUSES, ...names]
  );
  for (const row of postings) {
    const name = String(row.org).trim().toLowerCase();
    if (!courses.has(name)) courses.set(name, []);
    courses.get(name).push({ id: row.posting_id, title: row.title });
  }
  return courses;
}

/* One follow as the page reads it: a person's id and whether they can still be opened, a company's
   published courses, and the row itself for everything else. */
function shapeFollowRow(row, companyCourses) {
  const { person_uuid, person_available, ...follow } = row;
  if (row.entity_type === 'person') {
    return { ...follow, label: null, targetId: person_uuid, available: Boolean(person_available) };
  }
  if (row.entity_type === 'company') {
    follow.publishedCourses = companyCourses.get(String(row.target || '').trim().toLowerCase()) || [];
  }
  return follow;
}

router.get('/follows', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(FOLLOW_ROW_SELECT + ' ORDER BY f.created_at DESC', [req.user.id]);
  const companyCourses = await companyPublishedCourses(rows);
  const follows = rows.map((row) => shapeFollowRow(row, companyCourses));
  res.json({ success: true, count: follows.length, follows });
}));

router.delete('/follows/:id', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('DELETE FROM follows WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Follow not found.');
  res.json({ success: true, deleted: Number(req.params.id) });
}));

router.get('/follows/feed', requireAuth, asyncHandler(async (req, res) => {
  const { page, limit, offset } = pagination(req.query);
  const followed = await queryAll(
    'SELECT provider_id FROM follows WHERE user_id = ? AND provider_id IS NOT NULL',
    [req.user.id]
  );
  const ids = followed.map((r) => r.provider_id);
  if (!ids.length) return res.json(paged([], 0, page, limit, 'courses'));
  const placeholders = ids.map(() => '?').join(',');
  const countRow = await one(`SELECT COUNT(*) AS total FROM courses WHERE provider_id IN (${placeholders})`, ids);
  const rows = await queryAll(
    `SELECT c.*, p.slug AS provider_slug FROM courses c JOIN providers p ON p.id = c.provider_id
      WHERE c.provider_id IN (${placeholders}) ORDER BY c.start_date DESC LIMIT ${limit} OFFSET ${offset}`,
    ids
  );
  res.json(paged(rows, countRow.total, page, limit, 'courses'));
}));

router.post('/saves', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const itemType = String(body.itemType || body.type || '').toLowerCase();
  if (!['course', 'internship', 'job', 'provider'].includes(itemType)) {
    throw new ApiError(400, 'itemType must be course, internship, job or provider.');
  }
  const rawId = body.id || body.itemId || body.externalId;
  let column = null;
  let value = null;
  /* Set when the id names a row in a catalogue that is not the `courses` table. The key it makes
     has to be its own, because the four-part form names the four catalogue columns and this save
     has none of them - every Arabic save would otherwise share the key 'course:0:0:0:0'. */
  let targetKeyOverride = null;
  if (itemType === 'course') {
    const row = /^\d+$/.test(String(rawId)) ? await one('SELECT id FROM courses WHERE id = ?', [Number(rawId)]) : await one('SELECT id FROM courses WHERE external_id = ?', [String(rawId)]);
    if (row) { column = 'course_id'; value = row.id; }
    else {
      /* The Arabic catalogue is a catalogue in its own right: 1,757 rows the site advertises, kept
         in arabic_courses, and none of them in `courses`. The bookmark on an Arabic card sent its
         id here and got 404 "Course not found." for every row, while the card painted itself saved.
         The row is stored as a course with no course_id (there is no `courses` row to point at) and
         a target_key that carries the Arabic id, so the save survives and the read below can name
         it. No column and no key are added: saved_items.course_id is nullable and the unique key
         already spans (user_id, target_key). */
      const ar = await one('SELECT external_id FROM arabic_courses WHERE external_id = ?', [String(rawId)]);
      if (!ar) throw new ApiError(404, 'Course not found.');
      column = 'course_id'; value = null;
      targetKeyOverride = 'course:ar:' + String(ar.external_id).slice(0, 140);
    }
  } else if (itemType === 'internship' || itemType === 'job') {
    const table = itemType === 'job' ? 'jobs' : 'internships';
    column = itemType === 'job' ? 'job_id' : 'internship_id';
    const row = /^\d+$/.test(String(rawId))
      ? await one(`SELECT id FROM ${table} WHERE id = ?`, [Number(rawId)])
      : await one(`SELECT id FROM ${table} WHERE external_id = ?`, [String(rawId)]);
    if (row) value = row.id;
    else {
      // An employer posting has no catalogue FK. Keep its public id in a separate key space,
      // while keeping the save type that the client uses to read and remove it.
      const posting = /^post-/.test(String(rawId)) && await one(
        `SELECT posting_id FROM employer_postings WHERE posting_id = ? AND status IN (${livePostingParams})`,
        [String(rawId), ...LIVE_POSTING_STATUSES]
      );
      if (!posting) throw new ApiError(404, itemType === 'job' ? 'Job not found.' : 'Internship not found.');
      targetKeyOverride = `posting:${itemType}:${posting.posting_id}`;
    }
  } else {
    const providerId = await providerIdFrom(body);
    if (!providerId) throw new ApiError(404, 'Provider not found.');
    column = 'provider_id'; value = providerId;
  }
  const targetKey = targetKeyOverride || `${itemType}:${column === 'course_id' ? value : 0}:${column === 'internship_id' ? value : 0}:${column === 'job_id' ? value : 0}:${column === 'provider_id' ? value : 0}`;
  await queryAll(
    `INSERT INTO saved_items (user_id, item_type, ${column}, note, target_key) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE note = VALUES(note)`,
    [req.user.id, itemType, value, body.note || null, targetKey]
  );
  const row = await one('SELECT * FROM saved_items WHERE user_id = ? AND target_key = ?', [req.user.id, targetKey]);
  await mongo.logEvent('save.create', { actorId: req.user.id, itemType, id: value });
  res.status(201).json({ success: true, saved: row });
}));

router.get('/saves', requireAuth, asyncHandler(async (req, res) => {
  const where = ['s.user_id = ?'];
  const params = [req.user.id];
  if (req.query.type && req.query.type !== 'all') { where.push('s.item_type = ?'); params.push(req.query.type); }
  const rows = await queryAll(
    `SELECT s.*, c.external_id AS course_external, c.title AS course_title, c.thumbnail_url,
            COALESCE(i.external_id, IF(s.item_type = 'internship', ep.posting_id, NULL)) AS internship_external,
            COALESCE(i.title, IF(s.item_type = 'internship', ep.title, NULL)) AS internship_title,
            COALESCE(j.external_id, IF(s.item_type = 'job', ep.posting_id, NULL)) AS job_external,
            COALESCE(j.title, IF(s.item_type = 'job', ep.title, NULL)) AS job_title,
            COALESCE(j.company, IF(s.item_type = 'job', COALESCE(ep.org, ep.employer_name), NULL)) AS job_company,
            p.name AS provider_name, p.slug AS provider_slug
       FROM saved_items s
       LEFT JOIN courses c ON c.id = s.course_id
       LEFT JOIN internships i ON i.id = s.internship_id
       LEFT JOIN jobs j ON j.id = s.job_id
       LEFT JOIN providers p ON p.id = s.provider_id
       LEFT JOIN employer_postings ep ON LEFT(s.target_key, 8) = 'posting:'
         AND ep.posting_id = SUBSTRING_INDEX(s.target_key, ':', -1) AND ep.status IN (${livePostingParams})
      WHERE ${where.join(' AND ')}
      ORDER BY s.created_at DESC`,
    [...LIVE_POSTING_STATUSES, ...params]
  );
  /* A save of an Arabic edition has no `courses` row to join, so the LEFT JOIN above answers null
     for it and the saved grid had no id and no title to draw: the save landed and vanished from
     the one screen built to show it. Its Arabic id is in target_key ('course:ar:<external>'), so
     the rows are named from arabic_courses in one query, and the row leaves here looking like any
     other saved course. */
  const arIds = rows
    .filter((r) => String(r.item_type) === 'course' && !r.course_external && /^course:ar:/.test(String(r.target_key || '')))
    .map((r) => String(r.target_key).slice('course:ar:'.length));
  if (arIds.length) {
    const placeholders = arIds.map(() => '?').join(',');
    const arRows = await queryAll(
      `SELECT external_id, title, provider, platform, thumbnail FROM arabic_courses WHERE external_id IN (${placeholders})`,
      arIds
    );
    const byExternal = new Map(arRows.map((a) => [String(a.external_id), a]));
    rows.forEach((r) => {
      if (String(r.item_type) !== 'course' || r.course_external) return;
      const key = String(r.target_key || '');
      if (!/^course:ar:/.test(key)) return;
      const ar = byExternal.get(key.slice('course:ar:'.length));
      if (!ar) return;
      r.course_external = ar.external_id;
      r.course_title = ar.title;
      r.provider_name = r.provider_name || ar.provider || ar.platform || null;
      r.thumbnail_url = r.thumbnail_url || ar.thumbnail || null;
      r.arabic = true;
    });
  }
  /* One shape for the row's date, on every read that hands one back: the saved grid prints it and
     the notifications list prints theirs, and a naked DATETIME string parses as local time in a
     browser (lib/timestamps.js). */
  const out = rows.map((r) => Object.assign({}, r, { created_at: isoAt(r.created_at) }));
  res.json({ success: true, count: out.length, saved: out });
}));

/* Saved items by type, with the count for each type the Saved page draws.
 *
 * The page draws three sections - Courses, Internships, Jobs - and it used to build those three
 * counts by reading every saved row in the browser. A count the browser derived is a count that
 * is wrong the moment a row exists that the browser has not been told about, and it made the page
 * wait for the whole list before it could print a single heading. This answers the three counts
 * (plus providers, which saved_items can hold and the page may draw later) from the rows.
 *
 * The set counted here is the same set GET /saves returns. That route's employer-posting join is a
 * LEFT JOIN, so a save whose posting has since gone still comes back as a row with no title; it is
 * still counted here, because it is still on the student's list. A save that is deleted leaves both
 * answers together.
 *
 * A type with no rows is answered as 0 rather than left out: the page draws the heading either way,
 * and "no answer" and "none saved" are different facts. */
const SAVED_TYPES = ['course', 'internship', 'job', 'provider'];

router.get('/saves/summary', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const rows = await queryAll(
    `SELECT item_type, COUNT(*) AS n, MAX(created_at) AS last_at
       FROM saved_items WHERE user_id = ? GROUP BY item_type`,
    [req.user.id]
  );
  const byType = new Map(rows.map((r) => [String(r.item_type), r]));
  const types = SAVED_TYPES.map((type) => {
    const row = byType.get(type);
    return {
      type,
      count: row ? Number(row.n) : 0,
      lastSavedAt: row ? isoAt(row.last_at) : null,
    };
  });
  const counts = {};
  for (const entry of types) counts[entry.type] = entry.count;
  res.json({
    success: true,
    mode: 'mysql',
    total: types.reduce((sum, entry) => sum + entry.count, 0),
    counts,
    types,
  });
}));

router.delete('/saves/:id', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('DELETE FROM saved_items WHERE id = ? AND user_id = ?', [Number(req.params.id), req.user.id]);
  if (!result.affectedRows) throw new ApiError(404, 'Saved item not found.');
  res.json({ success: true, deleted: Number(req.params.id) });
}));

// Saved search payloads live in MongoDB: the filter document is the payload.
router.post('/saved-searches', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const { savedSearches } = mongo.collections();
  const doc = {
    userId: req.user.id,
    name: String(body.name || 'Untitled search').slice(0, 120),
    query: String(body.q || body.query || ''),
    filters: body.filters || {},
    resultCount: Number(body.resultCount || 0),
    createdAt: new Date(),
    lastRunAt: new Date(),
  };
  const result = await savedSearches.insertOne(doc);
  res.status(201).json({ success: true, savedSearch: { id: result.insertedId, ...doc } });
}));

router.get('/saved-searches', requireAuth, asyncHandler(async (req, res) => {
  const { savedSearches } = mongo.collections();
  const rows = await savedSearches.find({ userId: req.user.id }).sort({ createdAt: -1 }).limit(50).toArray();
  res.json({ success: true, count: rows.length, savedSearches: rows });
}));

router.get('/notifications', requireAuth, asyncHandler(async (req, res) => {
  const rows = await queryAll(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
    [req.user.id]
  );
  const out = rows.map((r) => Object.assign({}, r, { created_at: isoAt(r.created_at), read_at: isoAt(r.read_at) }));
  res.json({ success: true, count: out.length, notifications: out });
}));

router.post('/notifications/read-all', requireAuth, asyncHandler(async (req, res) => {
  const result = await queryAll('UPDATE notifications SET read_at = NOW() WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({ success: true, markedRead: result.affectedRows });
}));

/* One notification, read. The bell's row is the thing a person opened, so the row is what is read:
   the row used to call read-all, so opening the first of six notifications marked the other five
   read as well - a count that means "waiting" went to zero over five nobody had seen. The scope is
   the caller's own rows, so an id from another account answers 0 rather than marking anything. */
router.post('/notifications/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, 'A notification id is required.');
  const result = await queryAll(
    'UPDATE notifications SET read_at = NOW() WHERE id = ? AND user_id = ? AND read_at IS NULL',
    [id, req.user.id]
  );
  res.json({ success: true, markedRead: result.affectedRows });
}));

module.exports = router;
