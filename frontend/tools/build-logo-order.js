#!/usr/bin/env node
/* Rebuilds data/provider-logo-order.json: the ordered list the home provider strip reads.
 *
 * Run it after any catalogue harvest:  node tools/build-logo-order.js
 *
 * Rules:
 *  - only providers that have both a logo file and at least one course row qualify,
 *    because a mark for a provider we cannot show is a dead end;
 *  - deduped by provider name and by file, so one provider cannot appear twice;
 *  - the recognisable names come first in a fixed order, then the fill by real course count;
 *  - a small set of bulk marketplaces is held back so a big unknown name cannot push a
 *    recognisable university out of the row.
 * Nothing is typed by hand except those two name lists.
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));

const providers = read('providers.json');
const coverage = read('provider-courses.json');
const logos = read('provider-logos.json');
const counts = read('counts.json');
const catalogue = read('courses-catalog.json');

const PRIORITY = ['coursera', 'edx', 'harvard-university', 'mit', 'stanford-university', 'google', 'microsoft',
  'ibm', 'meta', 'aws', 'deeplearning-ai', 'university-of-london', 'accenture', 'pwc', 'deloitte', 'wharton',
  'berkeley', 'georgia-tech', 'delft-university-of-technology', 'eth-zurich', 'university-of-oxford',
  'rwth-aachen-university', 'australian-national-university', 'chalmers-university-of-technology',
  'qatar-university'];
const ALIAS = { mit: 'massachusetts-institute-of-technology', aws: 'amazon-web-services', meta: 'meta-platforms',
  berkeley: 'university-of-california-berkeley', 'georgia-tech': 'georgia-institute-of-technology',
  'eth-zurich': 'eth-zurich-switzerland', 'rwth-aachen-university': 'rwth-aachen-university-germany' };
const HELD_BACK = ['educba', 'packt-publishing-ltd', 'packt'];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const bySlug = logos.bySlug || logos.byName || {};
const nameOf = {};
(Array.isArray(providers) ? providers : providers.providers || []).forEach((p) => { nameOf[p.slug] = p.name || p.slug; });

/* The strip is one row of wordmarks at 40px. A square seal, a 16px icon or a file the
   browser cannot decode reads as a grey blob or a dark tile next to the wordmarks, so a
   mark only qualifies when it is a horizontal image this script can measure and read. */
function markShape(file) {
  const full = path.join(root, 'assets', 'logos', file);
  let b;
  try { b = fs.readFileSync(full); } catch (e) { return null; }
  if (b[0] === 0x89 && b[1] === 0x50) {
    if (b.lastIndexOf(Buffer.from('IEND')) < 0) return null;   // a truncated file never loads
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  if (b[0] === 0xFF && b[1] === 0xD8) {
    let i = 2;
    while (i < b.length - 8) {
      if (b[i] !== 0xFF) { i += 1; continue; }
      const m = b[i + 1];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
        return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      }
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  const head = b.toString('utf8', 0, 400);
  if (head.indexOf('<svg') >= 0) {
    const vb = /viewBox="([\d.\s-]+)"/i.exec(head);
    if (vb) {
      const p = vb[1].trim().split(/\s+/).map(Number);
      if (p.length === 4 && p[3]) return { w: p[2], h: p[3] };
    }
    const w = /width="([\d.]+)"/i.exec(head);
    const h = /height="([\d.]+)"/i.exec(head);
    if (w && h) return { w: Number(w[1]), h: Number(h[1]) };
  }
  return null;
}
const LEGIBLE_ASPECT = 1.6;   // a wordmark is wider than it is tall
const MIN_WIDTH = 64;         // narrower than this is an icon, not a wordmark
function legible(file) {
  const d = markShape(file);
  if (!d || !d.h) return false;
  return d.w / d.h >= LEGIBLE_ASPECT && d.w >= MIN_WIDTH;
}

const rows = [];
const seenName = new Set();
const seenFile = new Set();
for (const [slug, file] of Object.entries(bySlug)) {
  const n = (coverage[slug] || []).length;
  if (!file || n <= 0) continue;
  if (!legible(file)) continue;
  const key = norm(nameOf[slug] || slug);
  if (seenName.has(key) || seenFile.has(file)) continue;
  seenName.add(key);
  seenFile.add(file);
  rows.push({ slug, file, name: nameOf[slug] || slug, count: n });
}

const bySlugRow = {};
rows.forEach((r) => { bySlugRow[r.slug] = r; });
const first = [];
PRIORITY.forEach((k) => {
  const r = bySlugRow[ALIAS[k] || k];
  if (r && !first.includes(r)) first.push(r);
});
const rest = rows.filter((r) => !first.includes(r));
const held = (r) => HELD_BACK.some((h) => norm(r.slug).includes(h));
rest.sort((a, b) => (held(a) - held(b)) || (b.count - a.count) || a.name.localeCompare(b.name));

const out = {
  generated: new Date().toISOString().slice(0, 10),
  catalogueCourses: catalogue.length,
  countsCourses: counts.courses,
  coursesAcrossCatalogues: counts.coursesAcrossCatalogues,
  total: rows.length,
  providers: first.concat(rest).slice(0, 60),
};
fs.writeFileSync(path.join(root, 'data', 'provider-logo-order.json'), JSON.stringify(out, null, 0));
console.log('providers with a logo and at least one course: ' + rows.length);
console.log('catalogue rows: ' + catalogue.length + ', counts.courses: ' + counts.courses +
  ', across both catalogues: ' + counts.coursesAcrossCatalogues);
console.log('first eight: ' + out.providers.slice(0, 8).map((r) => r.slug + ' (' + r.count + ')').join(', '));
