const fs = require('fs'), path = require('path');
const dir = 'frontend/data/course-shards';
const rows = [];
fs.readdirSync(dir).filter((f) => f.endsWith('.json')).forEach((f) => {
  const shard = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  Object.values(shard).forEach((r) => rows.push(r));
});
const tally = (field) => {
  const t = {};
  rows.forEach((r) => {
    const raw = r[field];
    const key = raw === undefined || raw === null || String(raw).trim() === '' ? '(empty)' : String(raw).trim();
    t[key] = (t[key] || 0) + 1;
  });
  return Object.entries(t).sort((a, b) => b[1] - a[1]);
};
for (const field of ['language', 'level']) {
  const t = tally(field);
  console.log('== ' + field + ': ' + t.length + ' distinct values over ' + rows.length + ' rows');
  t.slice(0, 24).forEach(([k, n]) => console.log('  ' + n + '\t' + k));
  if (t.length > 24) console.log('  ... ' + (t.length - 24) + ' more');
  const empty = t.filter(([k]) => k === '(empty)').reduce((s, [, n]) => s + n, 0);
  console.log('  empty rows: ' + empty);
}
const opps = JSON.parse(fs.readFileSync('frontend/data/opportunities.json', 'utf8'));
const jobs = JSON.parse(fs.readFileSync('frontend/data/jobs-live.json', 'utf8'));
const jr = Array.isArray(jobs) ? jobs : (jobs.jobs || []);
for (const [name, list] of [['opportunities', opps], ['jobs', jr]]) {
  const lt = {}, lv = {};
  list.forEach((r) => {
    const l = String(r.language || '').trim() || '(empty)';
    lt[l] = (lt[l] || 0) + 1;
    const v = String(r.experience_level || r.level || '').trim() || '(empty)';
    lv[v] = (lv[v] || 0) + 1;
  });
  console.log('== ' + name + ' language: ' + Object.entries(lt).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => k + '=' + n).join(', '));
  console.log('== ' + name + ' level: ' + Object.entries(lv).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, n]) => k + '=' + n).join(', '));
}
