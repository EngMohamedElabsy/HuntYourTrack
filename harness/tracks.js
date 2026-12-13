const fs = require('fs'), path = require('path');
const dir = 'frontend/data/course-shards';
const courses = [];
fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().forEach((f) => {
  const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  Object.keys(s).forEach((k) => courses.push(s[k]));
});
const last = {}, count = {};
courses.forEach((c) => { if (!c || !c.track || !c.faculty) return; last[c.track] = c.faculty; (count[c.track] = count[c.track] || {})[c.faculty] = (count[c.track][c.faculty] || 0) + 1; });
const rows = Object.keys(last).sort().map((t) => {
  const modal = Object.keys(count[t]).sort((a, b) => count[t][b] - count[t][a])[0];
  return { track: t, mappedTo: last[t], modal, agree: last[t] === modal, rows: count[t][last[t]] || 0, of: Object.values(count[t]).reduce((a, b) => a + b, 0) };
});
console.log('tracks', rows.length, '| trackFaculty maps to the modal faculty for', rows.filter((r) => r.agree).length);
rows.forEach((r) => console.log((r.agree ? '  ok  ' : 'WRONG ') + r.track + ' -> ' + r.mappedTo + '  (modal ' + r.modal + '; mapped faculty holds ' + r.rows + ' of ' + r.of + ' rows)'));
