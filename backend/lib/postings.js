'use strict';
/**
 * Employer postings: one vocabulary and one shape, used by both data layers.
 *
 * The pages already speak this shape (title, kind, faculty, location, deadline,
 * url, description, seat) and this decision vocabulary (pending,
 * approved_permanent, approved_once, revoked). Nothing here invents a second one.
 */
const crypto = require('crypto');

const DECISIONS = ['approved_permanent', 'approved_once', 'revoked'];
/* Every status a posting can carry. `pending` is the queue; DECISIONS are the answers. A value
   outside this set is not an answer, so it belongs in the queue where a person will see it - the
   split used to test only for 'pending', which filed an unreadable status among the decided. */
const STATUSES = ['pending', ...DECISIONS];
const isQueueStatus = (s) => s === 'pending' || !STATUSES.includes(String(s));
const LIVE = ['approved_permanent', 'approved_once'];
/* On the student board: an approved posting that the employer has not stopped. Two facts, one
   question, asked in one place so the list, the details page and the apply guard cannot disagree. */
const onBoard = (row) => !!row && LIVE.includes(row.status) && !row.stopped_at;
const MAX_TITLE = 255;
const MAX_TEXT = 4000;

function newId() {
  return `post-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

/* A DATE column comes back as a JS Date from mysql2 and as a plain string from the
 * lite state file. Both have to become "YYYY-MM-DD", because a deadline that reads
 * "Sun Aug 31 2027 ..." fails the expiry check downstream and the posting silently
 * drops out of the list. */
function dateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  const match = String(value).match(/^\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

function text(value, limit) {
  const out = String(value === undefined || value === null ? '' : value).trim();
  return out ? out.slice(0, limit) : null;
}

function refuse(message) {
  const err = new Error(message);
  err.status = 400;
  return err;
}

/* The keys this route stores and the names a caller may use for them. A key that is not here is
   refused rather than dropped: apply_url is the column's name and url is the name the pages send,
   and a caller who used the column's name used to get a NULL with no error at all. */
const FIELD_ALIASES = {
  title: ['title'],
  org: ['org', 'company'],
  kind: ['kind'],
  faculty: ['faculty', 'track'],
  location: ['location'],
  deadline: ['deadline'],
  apply_url: ['url', 'applyUrl', 'apply_url'],
  description: ['description', 'desc'],
  seat: ['seat'],
  /* the picture the publish form collects: a data URL from a picked file or an https link, stored as
     a URL in the row (the bytes go to account_media, the same trade an account photo makes) */
  image_url: ['image', 'imageUrl', 'image_url'],
};

/* The employer page posts its own row shape to this same route (id, status, submittedAt,
   approval). Those are the client's fields: recognised, so the page keeps working, and ignored,
   because the server owns the status. Anything else is a 400 that names the key. */
const CLIENT_ONLY = ['id', 'status', 'submittedAt', 'approval'];
const KNOWN_KEYS = new Set([].concat(...Object.values(FIELD_ALIASES), CLIENT_ONLY));

function firstOf(body, names) {
  for (const name of names) {
    if (body[name] !== undefined && body[name] !== null) return body[name];
  }
  return undefined;
}

function refuseUnknown(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw refuse('A posting must be a JSON object.');
  }
  const unknown = Object.keys(body).filter((key) => !KNOWN_KEYS.has(key));
  if (unknown.length) {
    const named = unknown.map((key) => `"${key}"`).join(', ');
    throw refuse(`${unknown.length === 1 ? 'field' : 'fields'} ${named} ${unknown.length === 1 ? 'is' : 'are'} not a posting field. A posting takes ${[...KNOWN_KEYS].sort().join(', ')}.`);
  }
}

/** Validate what an employer submitted. Throws ApiError-shaped objects. */
function normalize(body) {
  const b = body || {};
  refuseUnknown(b);
  /* A title and a description are text with a maximum, not a value to coerce and cut: a 200,000
     character description used to be silently truncated to 4,000 and stored as if that were what
     the employer wrote. */
  for (const [name, value, limit] of [
    ['title', b.title, MAX_TITLE],
    ['description', firstOf(b, FIELD_ALIASES.description), MAX_TEXT],
  ]) {
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string') throw refuse(`${name} must be text, not a ${Array.isArray(value) ? 'list' : typeof value}.`);
    if (value.length > limit) throw refuse(`${name} must be ${limit} characters or fewer.`);
  }
  const title = text(b.title, MAX_TITLE);
  if (!title) {
    const err = new Error('A posting needs a title.');
    err.status = 400;
    throw err;
  }
  const deadline = text(b.deadline, 10);
  /* Who the role is with is the employer's to say, and it is not their own name. This used to be
     optional and the route filled it with the poster's name, so a posting published from a form
     that opened with that name in the box reached the board as "NADIA FAHMY / Nadia Fahmy /
     INTERNSHIP" - a role attributed to a person. A neutral placeholder was the other option and it
     is worse: "Unnamed organisation" is still a card that cannot say who is hiring. */
  const org = text(firstOf(b, FIELD_ALIASES.org), 160);
  if (!org) {
    const err = new Error('A posting needs the organisation it is for: name the company or institution hiring, not yourself. The board shows this name on the card.');
    err.status = 400;
    throw err;
  }
  return {
    title,
    org,
    kind: text(b.kind, 40) || 'internship',
    faculty: text(firstOf(b, FIELD_ALIASES.faculty), 120),
    location: text(b.location, 160),
    deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    apply_url: text(firstOf(b, FIELD_ALIASES.apply_url), 1024),
    description: text(firstOf(b, FIELD_ALIASES.description), MAX_TEXT),
    seat: text(b.seat, 120),
    /* kept as it arrived, whole: a picked file is a data URL and cutting it at 1,024 characters
       stores a truncated image that still decodes as a PNG header and renders as garbage. The route
       checks the type and the 2 MB limit, and an https link is cut to the column's width there. */
    image_url: String(firstOf(b, FIELD_ALIASES.image_url) || '').trim() || null,
  };
}

/** The posting as the employer and admin pages hold it. */
function toApi(row) {
  return {
    id: row.posting_id,
    title: row.title,
    org: row.org || row.employer_name || 'Partner Organization',
    kind: row.kind || 'internship',
    faculty: row.faculty || null,
    location: row.location || null,
    deadline: dateOnly(row.deadline),
    url: row.apply_url || null,
    description: row.description || '',
    seat: row.seat || null,
    imageUrl: row.image_url || null,
    /* One state per posting, and the order matters: a revoked posting is off the board whatever
       else is true of it; a stopped one is off the board until the employer puts it back; an
       approved one is live. */
    status: row.status === 'revoked' ? 'Revoked'
      : row.stopped_at ? 'Stopped'
      : LIVE.includes(row.status) ? 'Active' : 'Pending',
    stoppedAt: row.stopped_at ? new Date(row.stopped_at).toISOString() : null,
    approval: {
      status: row.status,
      at: row.decided_at ? new Date(row.decided_at).toISOString() : null,
      by: row.decided_by ? String(row.decided_by) : null,
    },
    submittedAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    /* set only when an employer's edit put this posting back in the queue: the admin reading it is
       looking at something that changed since it was approved, which is a different row from one
       nobody has seen yet */
    resubmittedAt: row.resubmitted_at ? new Date(row.resubmitted_at).toISOString() : null,
    employerId: row.employer_user_id,
    /* The person who published it, kept apart from the organisation the board draws. They used to
       be one value - the publish form filled org with the account's name - so the queue's "Posted
       by" line named the organisation by accident, and fixing the form without this would have
       made it name the company and lose the person. */
    employerName: row.employer_name || null,
    source: 'employer',
    /* The one thing the apply dialog must know before it promises anything: an application to this
       record reaches the employer who published it, because the employer is an account here. A
       catalogue listing is not, and the dialog says something different for it. A boolean rather
       than a source string, so the next person adding a source value cannot change the meaning of
       the apply button by accident. */
    postingOnPlatform: true,
  };
}

/** An approved posting, in the same key order the opportunity list already serves. */
function toOpportunity(row) {
  const api = toApi(row);
  const approved = LIVE.includes(row.status);
  return {
    id: api.id,
    title: api.title,
    orgName: api.org,
    orgLogoText: (api.org || 'HYT').replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 4).toUpperCase() || 'HYT',
    type: api.kind === 'job' ? 'job' : api.kind === 'course' ? 'course' : 'internship',
    discipline: api.faculty,
    facultyTrack: api.faculty,
    targetFaculty: api.faculty,
    desc: api.description,
    deadline: api.deadline,
    applyUrl: api.url,
    stipend: null,
    term: null,
    location: api.location,
    imageUrl: api.imageUrl || null,
    skills: [],
    verified: false,
    region: null,
    language: 'English',
    startDate: null,
    endDate: api.deadline,
    applicantsCount: 0,
    thumbnail: null,
    verifiedAt: approved && api.approval.at ? api.approval.at : null,
    source: 'employer',
    postingOnPlatform: true,
    approval: api.approval,
    /* When the employer submitted it. The list leads with the newest submission, and a page that
       re-sorts what it receives needs a date it can read: this row is the only kind in the list
       that has one, because a catalogue row carries a deadline and no arrival time. */
    submittedAt: api.submittedAt,
  };
}

module.exports = { DECISIONS, STATUSES, LIVE, isQueueStatus, newId, normalize, dateOnly, toApi, toOpportunity, onBoard };
