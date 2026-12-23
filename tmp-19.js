const fs = require('fs');
const cat = JSON.parse(fs.readFileSync('frontend/data/courses-catalog.json', 'utf8'));
const dir = 'frontend/data/descriptions';
const shardIds = new Set();
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
  for (const k of Object.keys(JSON.parse(fs.readFileSync(dir + '/' + f, 'utf8')))) shardIds.add(k);
}
const { excerptOf } = require('./backend/lib/course-text');
let cutNoEntry = 0;
const samples = [];
for (const row of cat) {
  const full = String(row.description || '');
  const ex = excerptOf(full);
  const cut = ex !== full && ex.length > 0;
  if (cut && !shardIds.has(String(row.id))) {
    cutNoEntry += 1;
    if (samples.length < 5) samples.push(row.id);
  }
}
console.log('rows whose description is cut but which have no shard entry:', cutNoEntry, samples);
console.log('catalogue rows', cat.length, 'shard entries', shardIds.size);
