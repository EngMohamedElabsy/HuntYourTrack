/* HuntYourTrack · build the small counts file the home band and the canvas header read.
   The band used to wait on data/courses-catalog.json (6.7MB) before showing a figure, so the
   four headline numbers were empty for several seconds on a local server. This writes the
   figures the band needs into a few hundred bytes, counted from the data files, never typed.
   Run after any data drop:  node tools/build-counts.js                                   */
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const read = (f, fallback) => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return fallback; }
};

const courses = read('courses-catalog.json', []);
const arabic = read('courses-arabic.json', []);
const providers = read('providers.json', []);
const opps = read('opportunities.json', []);
const logos = read('provider-logos.json', {});
const mapped = read('provider-courses.json', {});
const jobs = read('jobs-live.json', {});

const tracks = {};
courses.forEach(c => { if (c && c.track) tracks[c.track] = 1; });
const countries = {}, seen = { let: 0 };
let withCountry = 0;
providers.forEach(p => {
  const cc = p && p.country ? String(p.country).trim() : '';
  if (!cc || /^(other|not recorded)$/i.test(cc)) return;
  withCountry += 1;
  countries[cc.toLowerCase()] = 1;
});

// postings, counted as distinct postings. The harvest keeps one row per source URL, and a
// handful of postings are listed twice, so a raw row count disagrees with the jobs page and
// with the API. Dedupe by apply_url, keep the first row, and split by how it was verified.
const jobStats = (function () {
  const rows = Array.isArray(jobs && jobs.jobs) ? jobs.jobs : [];
  const seen = new Set(), uniq = [];
  rows.forEach(j => {
    const u = j && typeof j.apply_url === 'string' ? j.apply_url.trim() : '';
    if (!/^https?:\/\//i.test(u) || seen.has(u)) return;
    seen.add(u); uniq.push(j);
  });
  let pageChecked = 0, atsFeed = 0;
  const byCountry = {};
  uniq.forEach(j => {
    const v = String(j.verification || '');
    if (/^page loaded/i.test(v)) pageChecked += 1; else atsFeed += 1;
    const c = j.country || 'Remote / global';
    byCountry[c] = (byCountry[c] || 0) + 1;
  });
  return { total: uniq.length, pageChecked, atsFeed, byCountry };
})();

const out = {
  generated: new Date().toISOString().slice(0, 10),
  courses: Array.isArray(courses) ? courses.length : 0,
  guidedProjects: Array.isArray(courses) ? courses.filter((c) => c && c.type === 'Guided Project').length : 0,
  localisations: Array.isArray(arabic) ? arabic.length : 0,
  coursesWithLocalisations: (Array.isArray(courses) ? courses.length : 0) + (Array.isArray(arabic) ? arabic.length : 0),
  providers: Array.isArray(providers) ? providers.length : 0,
  providersWithCourses: mapped && typeof mapped === 'object' ? Object.keys(mapped).length : 0,
  trackFamilies: Object.keys(tracks).length,
  internships: Array.isArray(opps) ? opps.length : 0,
  logos: logos && logos.byName ? Object.keys(logos.byName).length : 0,
  countries: Object.keys(countries).length,
  providersWithCountry: withCountry,
  jobs: jobStats.total,
  jobsPageChecked: jobStats.pageChecked,
  jobsAtsFeed: jobStats.atsFeed,
  jobsByCountry: jobStats.byCountry,
  dataGenerated: (jobs && jobs.meta && jobs.meta.generated) || ''
};

fs.writeFileSync(path.join(DATA, 'counts.json'), JSON.stringify(out, null, 1) + '\n');
console.log('data/counts.json', JSON.stringify(out));
