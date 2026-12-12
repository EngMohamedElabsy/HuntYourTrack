#!/usr/bin/env node
'use strict';
/**
 * The demo directory: the profiles that ship with the site, so /pages/students.html has something
 * to show on a build with no server behind it.
 *
 * Why a file and not a query. The deployed site is the static `frontend/` folder on GitHub Pages,
 * where GET /profiles cannot answer: there is no store, and the page used to say so in a sentence
 * that read as "the directory needs a server". Every other catalogue page already answers from a
 * shipped document - jobs.html reads data/jobs-live.json, internships.html reads
 * data/opportunities.json, the course-for-a-gap answer reads data/skill-courses.json - and this is
 * the same pattern for the one page that forgot it.
 *
 * What it writes is the body GET /profiles answers with, plus one field the server has no reason to
 * send: `payload`, the string a shared profile link carries. That is what makes a card work on the
 * static host. A short link (`profile.html?p=<id>`) is a row on a server; a fragment link
 * (`profile.html#p=<payload>`) carries the profile inside the URL, so the card opens the person on
 * any device with no server and no account, which is the only way a profile link works here.
 *
 * Every value is derived, not typed twice: the row is `HYT_PROFILE_SHARE.summary()` of the payload,
 * the same function the browser codec exports, so the name and the counts on a card are the ones
 * the profile page will draw when the card is opened. The two things this file does author are the
 * people (the seeded demo seats) and the track and courses each of them is on: the course titles
 * are checked against the shipped catalogue and the track titles against the shipped ladder, and
 * the build fails by name when one of them is gone rather than shipping a course that does not
 * exist.
 *
 *   node scripts/build/students-demo.js           write frontend/data/students.json
 *   node scripts/build/students-demo.js --check   compare, exit 1 if the file is not what this
 *                                                 produces (tests/students-directory-static.test.js
 *                                                 runs this, so the file cannot drift)
 */
const fs = require('fs');
const path = require('path');
const SHARE = require('../../frontend/js/profile-share');

const ROOT = path.join(__dirname, '..', '..');
const DATA = path.join(ROOT, 'frontend', 'data');
const OUT = path.join(DATA, 'students.json');
const CATALOGUE = path.join(DATA, 'courses-catalog.json');
const TRACKS = path.join(DATA, 'tracks-hierarchy.json');

/**
 * The six people in the demo directory.
 *
 * They are the student seats this repository actually seeds, so a reader who signs in as one of
 * them is looking at a directory they are part of:
 *
 *   student@huntyourtrack.local   backend/seed/seed.js, backend/lite/routes.js and the browser
 *                                 demo store all create this one;
 *   the five @example.com students   backend/seed/test-accounts.js, seeded with
 *                                 `npm run seed:test-accounts` for the search and directory work.
 *
 * The addresses are the seeds' own and are here for the reason that file gives: @example.com is
 * reserved, so nothing in this list can ever be somebody's real mailbox. The names, faculties,
 * departments and countries are copied from the seeds rather than invented, and the track and the
 * courses are the demo's own choice of what these six are working through. `publishedAt` is fixed
 * so the file is byte-identical on every build.
 */
const STUDENTS = [
  {
    id: 'demo-mohamed-elabsy',
    email: 'student@huntyourtrack.local',
    name: 'Mohamed Elabsy',
    faculty: 'computers-ai',
    department: 'Computer Science',
    country: 'Egypt',
    bio: 'Third-year Computer Science student at Damanhour University. Backend and cloud focus, currently working through Docker and Kubernetes.',
    track: 'Back-End Development',
    steps: 14,
    done: 9,
    courses: [
      'CS50 Web Programming with Python and JavaScript',
      'Docker training for Beginners',
      'Introduction to SQL and relational databases'
    ],
    publishedAt: '2026-12-11T09:20:00.000Z'
  },
  {
    id: 'demo-salma-ibrahim',
    email: 'salma.ibrahim@example.com',
    name: 'Salma Ibrahim',
    faculty: 'computers-ai',
    department: 'Computer Science',
    country: 'Egypt',
    bio: 'Computer Science student building interfaces for the web. Reads the accessibility spec for fun.',
    track: 'Full-Stack Web Development',
    steps: 16,
    done: 11,
    courses: [
      'Foundations of React: Components, State, and Styling',
      'Build a Memory Game in React'
    ],
    publishedAt: '2026-12-10T14:05:00.000Z'
  },
  {
    id: 'demo-yara-mostafa',
    email: 'yara.mostafa@example.com',
    name: 'Yara Mostafa',
    faculty: 'engineering',
    department: 'Software Engineering',
    country: 'Egypt',
    bio: 'Software engineering student, interested in how large systems stay correct.',
    track: 'Software Engineering Fundamentals',
    steps: 12,
    done: 5,
    courses: [
      'Algorithms and Complexity',
      'Data Structures and Algorithms: Merge Sort'
    ],
    publishedAt: '2026-12-09T18:40:00.000Z'
  },
  {
    id: 'demo-ziad-ashraf',
    email: 'ziad.ashraf@example.com',
    name: 'Ziad Ashraf',
    faculty: 'computers-ai',
    department: 'Data Science',
    country: 'Egypt',
    bio: 'Data Science student. Currently on SQL and the parts of statistics that keep a model honest.',
    track: 'Data Science',
    steps: 15,
    done: 6,
    courses: [
      'Foundations of Data Science and Machine Learning with Python',
      'Performing Data Aggregation using SQL Aggregate Functions'
    ],
    publishedAt: '2026-12-08T11:15:00.000Z'
  },
  {
    id: 'demo-nour-hassan',
    email: 'nour.hassan@example.com',
    name: 'Nour Hassan',
    faculty: 'business',
    department: 'Business Analytics',
    country: 'Egypt',
    bio: 'Business analytics student, working towards product and operations roles.',
    track: 'Business Analysis',
    steps: 10,
    done: 4,
    courses: [
      'Business Analytics for Decision Making',
      'Project Management Fundamentals'
    ],
    publishedAt: '2026-12-07T08:30:00.000Z'
  },
  {
    id: 'demo-omar-fathi',
    email: 'omar.fathi@example.com',
    name: 'Omar Fathi',
    faculty: 'engineering',
    department: 'Mechatronics',
    country: 'Egypt',
    bio: 'Mechatronics student splitting the week between the workshop and the robot simulation.',
    track: 'Mechatronics Engineering',
    steps: 13,
    done: 3,
    courses: [
      'Mechatronics and Robotics Engineering',
      'CPS Design for Mechatronics, Healthcare, EV & Robotics'
    ],
    publishedAt: '2026-12-06T16:50:00.000Z'
  }
];

/** Every title a track ladder carries, at any depth, so a track name is checked against the
 *  shipped ladder instead of being trusted. */
function trackTitles() {
  const titles = new Set();
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (typeof node.title === 'string' && node.title) titles.add(node.title);
    Object.values(node).forEach(walk);
  };
  walk(JSON.parse(fs.readFileSync(TRACKS, 'utf8')));
  return titles;
}

/** The catalogue row for one exact title. Exact, not a substring: a demo profile that lists a
 *  course the catalogue does not carry is the one thing this file must not do. */
function courseRows(titles, catalogue) {
  const byTitle = new Map();
  for (const course of catalogue) {
    if (!course || !course.title || byTitle.has(course.title)) continue;
    byTitle.set(course.title, course);
  }
  return titles.map((title) => {
    const course = byTitle.get(title);
    if (!course) {
      throw new Error(`[students-demo] the catalogue has no course titled "${title}": fix the title in STUDENTS or drop the row`);
    }
    return { title: course.title, from: course.provider || course.platform || '' };
  });
}

/** The document. Pure: same input, same bytes, no clock and no randomness. */
function build() {
  const catalogue = JSON.parse(fs.readFileSync(CATALOGUE, 'utf8'));
  if (!Array.isArray(catalogue)) throw new Error('[students-demo] the catalogue is not a list of courses');
  const tracks = trackTitles();

  const seen = new Set();
  const profiles = STUDENTS.map((student) => {
    if (seen.has(student.id)) throw new Error(`[students-demo] two students share the id ${student.id}`);
    seen.add(student.id);
    if (!tracks.has(student.track)) {
      throw new Error(`[students-demo] the ladder has no track titled "${student.track}": fix it in STUDENTS`);
    }
    const at = Date.parse(student.publishedAt);
    if (!Number.isFinite(at)) throw new Error(`[students-demo] ${student.id} has an unreadable publishedAt`);
    const packed = SHARE.build({
      id: student.id,
      at,
      name: student.name,
      department: student.department,
      faculty: student.faculty,
      country: student.country,
      bio: student.bio,
      track: student.track,
      steps: student.steps,
      done: student.done,
      courses: courseRows(student.courses, catalogue)
    });
    if (!packed.payload) {
      throw new Error(`[students-demo] ${student.id} does not fit in a link (${packed.length} characters): shorten the bio or drop a course`);
    }
    /* The row is the payload's own summary, so the card and the profile it opens cannot disagree. */
    const row = SHARE.summary(student.id, packed.payload, student.publishedAt);
    if (!row || !row.name) throw new Error(`[students-demo] ${student.id} did not decode back to a named profile`);
    /* The address stays in this file and out of the shipped row: a directory card draws a name, a
       department and a country, and the published demo addresses do not need to travel to a browser
       to do that. */
    return Object.assign(row, { payload: packed.payload });
  });

  return {
    v: 1,
    demo: true,
    generatedBy: 'scripts/build/students-demo.js',
    note: 'The demo directory: the profiles that ship with this copy of the site, because a build with no server has no store to read published profiles from. Each row is the same shape GET /profiles answers with, plus the payload a shared profile link carries, so a card opens the person with no server and no account.',
    published: profiles.length,
    count: profiles.length,
    profiles
  };
}

function text(doc) {
  return `${JSON.stringify(doc)}\n`;
}

function main(argv) {
  const check = argv.includes('--check');
  const body = text(build());
  if (check) {
    const onDisk = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (onDisk !== body) {
      console.error(`[students-demo] frontend/data/students.json is not what scripts/build/students-demo.js produces. Run: node scripts/build/students-demo.js`);
      process.exit(1);
    }
    console.log(`[students-demo] frontend/data/students.json is current (${JSON.parse(body).published} demo profiles)`);
    return;
  }
  fs.writeFileSync(OUT, body);
  console.log(`[students-demo] wrote ${path.relative(ROOT, OUT)} (${JSON.parse(body).published} demo profiles, ${Buffer.byteLength(body)} bytes)`);
}

module.exports = { build, text, OUT, STUDENTS };

if (require.main === module) main(process.argv.slice(2));
