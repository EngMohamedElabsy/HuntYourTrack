#!/usr/bin/env node
'use strict';
/*
 * Retype, in both catalogue copies, every row whose Coursera page now redirects to /projects/.
 *
 * The deploy guard refuses a tree where a Guided Project is labelled a course (COURSE-TYPE), and on
 * 24 December it refused two deploys over 1,898 such rows. The harvest relabels the rows it
 * re-fetches; the rows it keeps from the copy on disk were never relabelled, so the copies drifted
 * from the link check's own verdict.
 *
 * The link check is the source of truth here, not a second guess at their type: a URL it saw answer
 * /projects/ is a project. backend/lib/guided-projects.js holds the rule, and the harvest calls the
 * same function, so this repair and a harvest cannot disagree about what a project is.
 *
 *   node scripts/ci/repair-guided-projects.js            write both copies
 *   node scripts/ci/repair-guided-projects.js --check    write nothing; exit 1 if any row is stale
 */
const fs = require('fs');
const path = require('path');

const { readLinkCheck } = require('../lib/link-check');
const { labelGuidedProjects, PROJECT } = require('../../backend/lib/guided-projects');

const ROOT = path.join(__dirname, '..', '..');
const COPIES = [
  path.join(ROOT, 'frontend', 'data', 'courses-catalog.json'),
  path.join(ROOT, 'database', 'registry', 'courses-catalog.json'),
];

function main(argv) {
  const check = argv.includes('--check');
  const linkCheck = readLinkCheck();
  if (linkCheck.state !== 'ok') {
    console.error(`[retype] the link check is not usable: ${linkCheck.message}`);
    return 1;
  }
  console.log(`[retype] link check ${linkCheck.dated}: ${linkCheck.projects.size} url(s) redirect to /projects/`);

  let stale = 0;
  for (const file of COPIES) {
    const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
    const { rows: out, changed, courseOnly } = labelGuidedProjects(rows, linkCheck.projects);
    stale += changed.length;
    const typed = out.filter((row) => row && row.type === PROJECT).length;
    console.log(`[retype] ${path.relative(ROOT, file)}: ${changed.length} row(s) to relabel, ${out.length - typed} course(s) and ${typed} project(s) after`);
    if (courseOnly.length) {
      /* a course-only field on a project is a claim the card cannot stand behind; it is reported and
         left in place for a person to decide, because clearing it here would destroy the only record
         that the source once stated it */
      const byField = {};
      for (const entry of courseOnly) for (const field of entry.fields) byField[field] = (byField[field] || 0) + 1;
      console.warn(`[retype] ${courseOnly.length} of them carry a course-only field (${Object.entries(byField).map(([f, n]) => `${f} ${n}`).join(', ')}); left in place, named here`);
    }
    if (check) continue;
    if (changed.length) fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, 'utf8');
  }

  if (check) {
    if (stale) {
      console.error(`[retype] ${stale} row(s) still say course while the link check says project`);
      return 1;
    }
    console.log('[retype] every row the link check calls a project is typed as one');
  }
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { main };
