'use strict';
/**
 * The catalogue the CV check ranks against, read from whichever store the
 * process is serving: the shipped dataset in lite mode, MySQL in full mode.
 * Both shapes are flattened to the same fields so the ranking is identical.
 */

function fromLite() {
  const store = require('../lite/store').store();
  const courses = store.courses.map((c) => ({
    /* The catalogue's own id, which is what the courses table stores as external_id,
       so a course named here can be looked up in either mode with the same value. */
    id: String(c.external_id || c.id),
    rowId: c.id,
    title: c.title,
    provider: c.provider_name,
    platform: c.platform,
    url: c.enrollment_url,
    rating: c.rating,
    enrolled: c.enrolled_count,
    skills: c.skills || [],
    // the course's own page text: the second piece of evidence a gap can rest on
    description: c.description || null,
    // the language it is taught in, so a gap is never answered with a course the
    // student cannot follow (see COURSE_LANGUAGES in match.js)
    language: c.language || null,
  }));
  const postings = [
    ...store.jobs.map((j) => ({
      type: 'job',
      id: `job:${j.id}`,
      rowId: j.id,
      externalId: j.external_id,
      title: j.title,
      company: j.company,
      location: j.location,
      applyUrl: j.apply_url,
      skills: j.skills || [],
    })),
    ...store.internships.map((i) => ({
      type: 'internship',
      id: `internship:${i.id}`,
      rowId: i.id,
      externalId: i.external_id,
      title: i.title,
      company: i.org_name,
      location: i.location,
      applyUrl: i.apply_url,
      skills: i.skills || [],
    })),
  ];
  return { courses, postings, counts: store.counts, source: 'dataset (lite mode)' };
}

async function fromMysql() {
  const { queryAll } = require('../db/mysql');
  const [courseRows, jobRows, jobSkillRows, internRows, internSkillRows] = await Promise.all([
    queryAll('SELECT id, external_id, title, provider_name, platform, enrollment_url, rating, enrolled_count, description, language FROM courses'),
    queryAll('SELECT id, external_id, title, company, location, apply_url FROM jobs WHERE stale = 0'),
    queryAll('SELECT job_id, skill FROM job_skills'),
    queryAll('SELECT id, external_id, title, org_name, location, apply_url FROM internships WHERE stale = 0'),
    queryAll('SELECT internship_id, skill FROM internship_skills'),
  ]);

  const courseSkills = await queryAll('SELECT course_id, skill FROM course_skills');
  const skillsByCourse = new Map();
  for (const row of courseSkills) {
    if (!skillsByCourse.has(row.course_id)) skillsByCourse.set(row.course_id, []);
    skillsByCourse.get(row.course_id).push(row.skill);
  }
  const jobSkills = new Map();
  for (const row of jobSkillRows) {
    if (!jobSkills.has(row.job_id)) jobSkills.set(row.job_id, []);
    jobSkills.get(row.job_id).push(row.skill);
  }
  const internSkills = new Map();
  for (const row of internSkillRows) {
    if (!internSkills.has(row.internship_id)) internSkills.set(row.internship_id, []);
    internSkills.get(row.internship_id).push(row.skill);
  }

  const courses = courseRows.map((c) => ({
    id: c.external_id || String(c.id),
    rowId: c.id,
    title: c.title,
    provider: c.provider_name,
    platform: c.platform,
    url: c.enrollment_url,
    rating: c.rating,
    enrolled: c.enrolled_count,
    skills: skillsByCourse.get(c.id) || [],
    description: c.description || null,
    language: c.language || null,
  }));
  const postings = [
    ...jobRows.map((j) => ({
      type: 'job',
      id: `job:${j.id}`,
      rowId: j.id,
      externalId: j.external_id,
      title: j.title,
      company: j.company,
      location: j.location,
      applyUrl: j.apply_url,
      skills: jobSkills.get(j.id) || [],
    })),
    ...internRows.map((i) => ({
      type: 'internship',
      id: `internship:${i.id}`,
      rowId: i.id,
      externalId: i.external_id,
      title: i.title,
      company: i.org_name,
      location: i.location,
      applyUrl: i.apply_url,
      skills: internSkills.get(i.id) || [],
    })),
  ];
  return {
    courses,
    postings,
    counts: { courses: courses.length, postings: postings.length },
    source: 'mysql',
  };
}

async function loadCatalogue(mode) {
  return mode === 'lite' ? fromLite() : fromMysql();
}

module.exports = { loadCatalogue };
