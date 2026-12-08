/**
 * Builds data/skill-courses.json: for every skill the catalogue actually lists,
 * the single best course that teaches it. Read by the CV check page to answer
 * "what do I learn next" when the matching service does not send a course.
 * Real data only: a skill maps to a course whose own skills[] names it.
 *   node tools/build-skill-courses.js
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const courses = JSON.parse(fs.readFileSync(path.join(root, 'data/courses-catalog.json'), 'utf8'));

const bySkill = new Map();
for (const c of courses) {
  if (!c.enrollmentUrl || !c.title) continue;
  for (const raw of (c.skills || [])) {
    const skill = String(raw || '').trim();
    if (!skill) continue;
    const list = bySkill.get(skill) || [];
    list.push(c);
    bySkill.set(skill, list);
  }
}

function score(c) {
  return (c.isFree ? 100 : 0) + (Number(c.rating) || 0) * 4 + Math.min(Number(c.reviewsCount) || 0, 5000) / 500;
}

const out = {};
for (const [skill, list] of bySkill) {
  const best = list.slice().sort((a, b) => score(b) - score(a))[0];
  out[skill] = {
    id: best.id,
    title: best.title,
    provider: best.provider || best.platform || '',
    url: best.enrollmentUrl,
    free: !!best.isFree,
    rating: Number(best.rating) || null,
    courses: list.length
  };
}

const file = path.join(root, 'data/skill-courses.json');
fs.writeFileSync(file, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), skills: out }, null, 0));
console.log('skills', Object.keys(out).length, 'bytes', fs.statSync(file).size);
