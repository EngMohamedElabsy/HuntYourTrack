'use strict';

const { opportunityImages } = require('./opportunity-images');

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 150) || 'provider';
}

function dateOnly(value) {
  if (!value) return null;
  /* A day has no time of day and no zone. toISOString() on a Date built at local midnight in a
     zone ahead of UTC returns the day before, so the local components are the only correct read. */
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const pad = (n) => String(n).padStart(2, '0');
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

function num(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function courseOut(row, skills = [], provider = null, attributes = null) {
  return {
    id: row.external_id,
    numericId: row.id,
    title: row.title,
    provider: row.provider_name,
    // providerSlug and providerLogo used to ride on every course row. No page reads either:
    // cards take their logo from the shipped manifest by provider name, and the provider link
    // comes from the provider record on the detail response. They were 1.48 MB of a 10.35 MB
    // catalogue payload for every student who loads the courses page.
    platform: row.platform,
    track: row.track,
    faculty: row.faculty,
    duration: row.duration,
    level: row.level,
    isFree: !!row.is_free,
    certificate: row.certificate,
    rating: num(row.rating),
    reviewsCount: row.reviews_count,
    language: row.language,
    region: row.region,
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    enrolledCount: row.enrolled_count,
    thumbnail: row.thumbnail_url,
    enrollmentUrl: row.enrollment_url,
    description: row.description,
    skills,
    verifiedAt: row.verified_at,
    /* What kind of record this is, from the source's own key. Coursera publishes guided projects
       and 161 catalogue rows carry type "Guided Project"; the database's course columns have no
       type field, so it lives in course_attributes with every other source key the row published,
       and without it here the card said COURSE over a record the page called a project. Null when
       the source published no type, which is 9,960 of the rows. */
    type: attributes && attributes.type ? String(attributes.type) : null,
  };
}

function providerOut(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    type: row.type,
    country: row.country,
    region: row.region,
    website: row.website,
    logo_url: row.logo_url,
    localLogo: row.local_logo,
    has_courses: !!row.has_courses,
    course_count: row.course_count,
    site_reachable: row.site_reachable === null ? null : !!row.site_reachable,
    status: row.status,
    registry_rank: row.registry_rank,
    coverage_source: row.coverage_source || null,
  };
}

function internshipOut(row, skills = [], applicants = 0) {
  return {
    id: row.external_id,
    numericId: row.id,
    title: row.title,
    orgName: row.org_name,
    orgLogoText: row.org_logo_text,
    type: row.type,
    discipline: row.discipline,
    facultyTrack: row.faculty_track,
    targetFaculty: row.target_faculty,
    desc: row.description,
    deadline: dateOnly(row.deadline),
    applyUrl: row.apply_url,
    stipend: row.stipend,
    term: row.term,
    location: row.location,
    skills,
    verified: !!row.verified,
    region: row.region,
    language: row.language,
    startDate: dateOnly(row.start_date),
    endDate: dateOnly(row.end_date),
    /* HOW MANY PEOPLE APPLIED HERE, from the applications table.
     *
     * This read row.applicants_count - a figure the harvested dataset publishes - and the card
     * printed it as "Applicants: N candidates". So a student read a catalogue number as a count of
     * people who applied to this posting, and when the dataset carried no figure the card said
     * nothing even though somebody had applied. The route counts the application rows for the page
     * it is serving and passes that number in; a posting nobody has applied to passes 0 and the card
     * prints no line at all. The stored column is still in the dataset and still seeded, and no
     * route reads it any more. */
    applicantsCount: Number.isFinite(Number(applicants)) ? Number(applicants) : 0,
    ...opportunityImages({ imageUrl: row.image_url, thumbnail: row.thumbnail ?? row.image_url,
      file: row.local_fallback_thumbnail }),
    verifiedAt: row.verified_at,
    providerSlug: row.provider_slug || null,
  };
}

function jobOut(row, skills = [], applicants = 0) {
  return {
    id: row.external_id,
    numericId: row.id,
    title: row.title,
    company: row.company,
    location: row.location,
    employment_type: row.employment_type,
    salary_range: row.salary_range,
    posted_date: dateOnly(row.posted_date),
    description: row.description,
    skills,
    apply_url: row.apply_url,
    source: row.source,
    country: row.country,
    remote: !!row.remote,
    landed_url: row.landed_url,
    verification: row.verification,
    /* the same figure internshipOut carries, and from the same place: the application rows for this
       posting, counted by the route. A job carried no applicants field at all, so nothing could
       ever say how many people applied to it. */
    applicantsCount: Number.isFinite(Number(applicants)) ? Number(applicants) : 0,
    department: row.department || null,
    industry: row.industry || null,
    experience_level: row.experience_level || null,
    providerSlug: row.provider_slug || null,
  };
}

/* The three answers the onboarding wizard collects, as one object or null.
 *
 * The columns live on student_profiles (onboarding_path, career_track, detected_skills_json), so
 * a caller that has read them merges them onto the account row before asking for the shape; the
 * lite build keeps the same three names on its user row, so both modes answer the same way.
 * null means "the wizard has not been answered", which is a state a page has to be able to draw
 * rather than a missing field it has to guess at. */
function onboardingOf(row) {
  if (!row || !row.onboarding_path) return null;
  let skills = [];
  try {
    const raw = row.detected_skills_json;
    skills = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : [];
  } catch (err) {
    skills = [];
  }
  return {
    path: String(row.onboarding_path),
    careerTrack: row.career_track ? String(row.career_track) : '',
    skills: Array.isArray(skills) ? skills.map(String) : [],
  };
}

function userOut(row, scopes = []) {
  return {
    id: row.uuid,
    numericId: row.id,
    email: row.email,
    name: row.full_name,
    role: row.role,
    // The provider this account reads, when it is a provider account: the page and the guard
    // both take the binding from here rather than from an address or a stored role.
    providerSlug: row.provider_slug || null,
    faculty: row.faculty,
    department: row.department,
    avatarUrl: row.avatar_url,
    bio: row.bio,
    country: row.country,
    emailVerified: !!row.email_verified,
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    // Whether the account may sign in. A console that offers suspend has to be able to
    // read the answer back, so the decision is part of the account's shape.
    /* The account's own status, or null when this server cannot read one. It used to default to
       'active', which made a suspended account read as live in every console that shows it. */
    status: row.status === undefined || row.status === null ? null : String(row.status),
    /* Which administrator this one answers to, and null when it heads itself (a root). The
       console draws the team from this and the delete rule is explained in the same terms, so the
       relationship is part of the account's shape rather than something each reader re-derives.
       Undefined, not null, when the caller's row carries no such column: a server that cannot
       read it should not claim the account heads nobody. */
    adminHeadId: row.admin_head_id === undefined
      ? undefined
      : (row.admin_head_id === null || row.admin_head_id === '' ? null : Number(row.admin_head_id)),
    scopes,
    onboarding: onboardingOf(row),
    /* The track the account is on, whether or not the wizard was answered: a CV check writes
       career_track, and an account whose only answer about itself is a CV still has a track for the
       roadmap to open. onboarding.careerTrack stays the wizard's answer. */
    careerTrack: row.career_track ? String(row.career_track) : '',
    /* Who last set that track: 'onboarding', 'enrol', 'cv' or 'default'. The pages print it, because
       a track the student picked and one inferred from a file they uploaded are different claims. */
    careerTrackSource: row.career_track_source ? String(row.career_track_source) : '',
    /* The CV read this account holds, or undefined when the caller's row carries no profile at all.
     *
     * student_profiles.ats_score has been stored since the CV check shipped and nothing returned
     * it, so the overview's CV card could only ever show the score this browser session computed:
     * a student who read their CV yesterday saw 0. The date is the PROFILE ROW's last write and is
     * named for what it is - the table has no per-field timestamp, so a later edit to the profile
     * moves this date too. A true per-score timestamp needs a column, which is a migration. */
    cv: row.cvSummary !== undefined
      /* The CV record in the one shape every surface reads (backend/routes/auth.api.routes.js,
         publicCv): the file, the score, the skills and the track. A caller that has read the
         record passes it in; a row that carries no profile answers null, which is "no CV yet". */
      ? row.cvSummary
      : (row.profile_updated_at === undefined
        ? undefined
        : {
            atsScore: row.ats_score === null || row.ats_score === undefined ? null : Number(row.ats_score),
            profileUpdatedAt: row.profile_updated_at ? new Date(String(row.profile_updated_at).replace(' ', 'T') + 'Z').toISOString() : null,
          }),
  };
}

module.exports = { slugify, dateOnly, num, courseOut, providerOut, internshipOut, jobOut, userOut, onboardingOf };
