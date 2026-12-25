'use strict';
/**
 * A row whose Coursera page now redirects to /projects/ is a Guided Project, not a course.
 *
 * The harvest already relabels the rows it re-fetches (scripts/ingestion/reverse-api-ingestion.js,
 * from the link check's own verdict). It never relabelled the rows it kept from the copy on disk, so
 * on 24 December 1,898 rows the link check of 2026-12-23 had seen redirect to /projects/ still
 * shipped as courses - and the deploy guard refused to publish a tree where a project is labelled a
 * course, which is the guard being right about the data.
 *
 * The rule lives here so the harvest and the one-time repair ask one question: is this row's URL in
 * the link check's project set? The type is the only field this changes. A course-only field that a
 * project cannot carry is reported, never guessed at: the caller decides, and it says so.
 */
const { linkKey } = require('../../scripts/lib/link-check');

const PROJECT = 'Guided Project';

/* The fields that mean nothing on a Guided Project, named so a caller can report them.
 *
 * `level` is NOT one of them. It was, and 78 of the 2,059 projects on 24 December carried one -
 * 47 Beginner, 27 Intermediate, 4 Advanced - because Coursera states a level on a project the same
 * way it does on a course. A list that calls a stated fact a contradiction reports rows that are
 * fine, and the next person to read the report learns to ignore it. A certificate is the one field
 * a project cannot have. */
const COURSE_ONLY = ['certificate'];

/**
 * @param {object[]} rows
 * @param {Set<string>} projects link-check keys that redirect to /projects/
 * @returns {{rows: object[], changed: string[], courseOnly: {id: string, fields: string[]}[]}}
 */
function labelGuidedProjects(rows, projects) {
  const set = projects instanceof Set ? projects : new Set();
  const changed = [];
  const courseOnly = [];
  const out = (Array.isArray(rows) ? rows : []).map((row) => {
    if (!row || typeof row !== 'object') return row;
    if (!row.enrollmentUrl || !set.has(linkKey(row.enrollmentUrl))) return row;
    if (String(row.type || '') === PROJECT) return row;
    changed.push(String(row.id || ''));
    const carried = COURSE_ONLY.filter((field) => {
      const value = row[field];
      return value !== undefined && value !== null && String(value).trim() !== '';
    });
    if (carried.length) courseOnly.push({ id: String(row.id || ''), fields: carried });
    /* `type` goes where the exporter writes it, not at the end of the row. datasetCourse keeps
       descriptionSource last (backend/lib/dataset-shapes.js:160, and tests/catalogue-key-order
       asserts that order on every row of every copy), so appending type here put 1,421 rows in an
       order the exporter would never write - and the data path reads field order as the difference
       between a file the exporter wrote and a file someone shaped by hand. */
    if (!Object.prototype.hasOwnProperty.call(row, 'descriptionSource')) {
      return Object.assign({}, row, { type: PROJECT });
    }
    const ordered = {};
    for (const key of Object.keys(row)) {
      if (key === 'descriptionSource') ordered.type = PROJECT;
      ordered[key] = row[key];
    }
    return ordered;
  });
  return { rows: out, changed, courseOnly };
}

module.exports = { labelGuidedProjects, PROJECT, COURSE_ONLY };
