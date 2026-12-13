const { execSync } = require('child_process');
const profiles = [
  ['Accountant', { targetRole: 'Accountant', skills: ['Excel', 'Accounting', 'QuickBooks'] }, 'business', ''],
  ['Accountant, no faculty on the account', { targetRole: 'Accountant', skills: ['Excel', 'Accounting', 'QuickBooks'] }, '', ''],
  ['Marketing', { targetRole: 'Digital Marketing Specialist', skills: ['SEO', 'Content Marketing', 'Google Analytics', 'Canva'] }, 'business', ''],
  ['Graphic designer', { targetRole: 'Graphic Designer', skills: ['Photoshop', 'Illustrator'] }, 'design', ''],
  ['Graphic designer with a saved design course', { targetRole: 'Graphic Designer', skills: ['Photoshop', 'Illustrator'] }, 'design', 'design'],
  ['Law student', { targetRole: 'Legal Counsel', skills: ['Contract Law', 'Legal Research'] }, 'law', ''],
  ['Faculty only, no role or skills', { targetRole: '', skills: [] }, 'business', ''],
];
for (const [label, prof, fac, trk] of profiles) {
  const out = JSON.parse(execSync(`node harness/fy.js '${JSON.stringify(prof)}' '${fac}' '${trk}'`, { cwd: __dirname + '/..', maxBuffer: 1 << 28 }).toString());
  console.log('\n### ' + label + '  (faculty=' + (fac || 'none') + ')');
  console.log('  target tracks:', JSON.stringify(out.targetTracks), ' target faculties:', JSON.stringify(out.targetFaculties));
  console.log('  courses that fit: ' + out.courseTotals.fits + ' of ' + out.counts.courses + ' | recommended: ' + out.courseTotals.recommended);
  const page = (out.sampleCourses || []).slice(0, 12);
  console.log('  first cards:');
  page.forEach((s, i) => console.log('   ' + (i + 1) + '. [' + s.faculty + '] ' + s.title.slice(0, 58) + '  (' + s.label + ')'));
}
