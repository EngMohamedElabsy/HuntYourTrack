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
const LIVE = ['approved_permanent', 'approved_once'];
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
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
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

/** Validate what an employer submitted. Throws ApiError-shaped objects. */
function normalize(body) {
  const b = body || {};
  /* A title and a description are text with a maximum, not a value to coerce and cut: a 200,000
     character description used to be silently truncated to 4,000 and stored as if that were what
     the employer wrote. */
  for (const [name, value, limit] of [
    ['title', b.title, MAX_TITLE],
    ['description', b.description !== undefined ? b.description : b.desc, MAX_TEXT],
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
  return {
    title,
    org: text(b.org || b.company, 160),
    kind: text(b.kind, 40) || 'internship',
    faculty: text(b.faculty || b.track, 120),
    location: text(b.location, 160),
    deadline: deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : null,
    apply_url: text(b.url || b.applyUrl, 1024),
    description: text(b.description || b.desc, MAX_TEXT),
    seat: text(b.seat, 120),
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
    status: LIVE.includes(row.status) ? 'Active' : row.status === 'revoked' ? 'Revoked' : 'Pending',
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
    source: 'employer',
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
    skills: [],
    verified: false,
    region: null,
    language: 'English',
    startDate: null,
    endDate: api.deadline,
    applicantsCount: 0,
    imageUrl: null,
    thumbnail: null,
    verifiedAt: approved && api.approval.at ? api.approval.at : null,
    source: 'employer',
    approval: api.approval,
  };
}

module.exports = { DECISIONS, LIVE, newId, normalize, dateOnly, toApi, toOpportunity };
