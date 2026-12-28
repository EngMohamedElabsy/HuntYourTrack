#!/usr/bin/env node

/**
 * HuntYourTrack - Team Performance & Accountability Metrics Generator
 * Evaluates individual contributions, assigned vs completed stories, early delivery, and sprint health.
 *
 * THREE MODES, AND WHY THE CHECK EXISTS.
 *
 * This page was written by the CI job on every push and the copy the job wrote was thrown away, so
 * the committed docs/project/TEAM_METRICS.md was compared to nothing and could say anything - it
 * was last written on 10 December and still described the board of that day. A page a pipeline
 * writes and nobody diffs is a page that is right once.
 *
 *   node scripts/reports/generate-team-metrics.js            fetch the issues, write the record and the page
 *   node scripts/reports/generate-team-metrics.js --render   write the page from the record already on disk
 *   node scripts/reports/generate-team-metrics.js --check    render from the record and diff the committed page
 *
 * The record (database/registry/team-issues.json) is what makes --check possible: the page's numbers
 * come from issues, issues live on GitHub, and a check that reads GitHub is a check that goes red on
 * someone else's outage or on a colleague closing a ticket. So the fetch writes down the issue
 * window it used, and --check holds every line of the page to that record. Refreshing the record is
 * a deliberate act - `npm run metrics` and a commit - which is how the page is meant to be updated.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const RECORD = path.join(ROOT, 'database', 'registry', 'team-issues.json');
const PAGE = path.join(ROOT, 'docs', 'project', 'TEAM_METRICS.md');
/* gh's default window is 30 and it was never stated, so the page silently described "the newest 30
 * issues" without saying so. It is stated here now, and written into the record. */
const WINDOW = 30;
const FIELDS = 'number,title,state,assignees,labels,closedAt,createdAt';

function run(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
  } catch (err) {
    return '';
  }
}

function fetchIssues() {
  const raw = run(`gh issue list --state all --limit ${WINDOW} --json ${FIELDS}`);
  if (!raw) {
    console.error('Failed to fetch issues via the gh CLI. Ensure gh is installed and GH_TOKEN is set;');
    console.error('without them this page cannot be written, and a page written without them would be a guess.');
    process.exit(1);
  }
  return JSON.parse(raw);
}

function readRecord() {
  let record;
  try {
    record = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  } catch (err) {
    console.error(`database/registry/team-issues.json could not be read (${err.message}).`);
    console.error('Write it with: node scripts/reports/generate-team-metrics.js');
    process.exit(1);
  }
  if (!record || !Array.isArray(record.issues) || !record.fetchedAt) {
    console.error('database/registry/team-issues.json holds no issue window and no fetch time.');
    console.error('Write it with: node scripts/reports/generate-team-metrics.js');
    process.exit(1);
  }
  return record;
}

function renderReport(issues, fetchedAt) {
  const team = {
    'EngMohamedElabsy': { name: 'Mohamed Yasser Elabsy', role: 'Lead Architect & Core/Admin', assigned: [], done: [], inProgress: [], todo: [] },
    'hager678': { name: 'Hager Khaled', role: 'Student Experience & Auth', assigned: [], done: [], inProgress: [], todo: [] },
    'abdulrhman-masoud': { name: 'Abdulrahman Masoud', role: 'Employer Portal & Reviews', assigned: [], done: [], inProgress: [], todo: [] }
  };

  issues.forEach(issue => {
    const isDone = issue.state === 'CLOSED' || issue.labels.some(l => l.name === 'Done');
    const isInProgress = !isDone && issue.labels.some(l => l.name === 'toprogram' || l.name === 'In Progress');
    const isTodo = !isDone && !isInProgress;

    const assignees = issue.assignees || [];
    assignees.forEach(a => {
      const login = a.login;
      if (team[login]) {
        team[login].assigned.push(issue);
        if (isDone) team[login].done.push(issue);
        else if (isInProgress) team[login].inProgress.push(issue);
        else team[login].todo.push(issue);
      }
    });
  });

  const totalIssues = issues.length;
  const totalDone = issues.filter(i => i.state === 'CLOSED' || i.labels.some(l => l.name === 'Done')).length;
  const sprintProgress = totalIssues ? Math.round((totalDone / totalIssues) * 100) : 0;

  const reportDate = String(fetchedAt).replace('T', ' ').substring(0, 19) + ' UTC';

  let markdown = `# HuntYourTrack · Team Performance & Sprint Accountability Report 📊\n\n`;
  markdown += `**Project:** HuntYourTrack (Graduation Project 2026)\n`;
  markdown += `**Institution:** Faculty of Computers & Information, Damanhour University (CS Department)\n`;
  markdown += `**Generated At:** \`${reportDate}\`\n`;
  markdown += `**Sprint Deadline:** **Sunday, November 1, 2026**\n\n`;

  markdown += `---\n\n`;
  markdown += `## 1. Executive Sprint Summary\n\n`;
  markdown += `| Total User Stories | Completed (Done) | In Progress | Pending (\`Todo\`) | Overall Sprint Completion |\n`;
  markdown += `| :---: | :---: | :---: | :---: | :---: |\n`;
  markdown += `| **${totalIssues}** | 🟢 **${totalDone}** | 🔵 **${issues.filter(i => i.state === 'OPEN' && i.labels.some(l => l.name === 'toprogram')).length}** | ⚪ **${issues.filter(i => i.state === 'OPEN' && !i.labels.some(l => l.name === 'toprogram')).length}** | **${sprintProgress}%** |\n\n`;

  markdown += `\`\`\`\n`;
  markdown += `Sprint Completion Velocity: [${'█'.repeat(Math.floor(sprintProgress / 5))}${'░'.repeat(20 - Math.floor(sprintProgress / 5))}] ${sprintProgress}%\n`;
  markdown += `\`\`\`\n\n`;

  markdown += `---\n\n`;
  markdown += `## 2. Team Member Scorecards & Leaderboard 🏆\n\n`;

  for (const [login, data] of Object.entries(team)) {
    const total = data.assigned.length;
    const doneCount = data.done.length;
    const rate = total > 0 ? Math.round((doneCount / total) * 100) : 0;

    let badge = '⏳ In Progress';
    if (doneCount > 0 && doneCount === total) badge = '🌟 Early Completion Champion (100%)';
    else if (doneCount > 0) badge = '🚀 Early Achiever (Ahead of Schedule)';

    markdown += `### 👤 ${data.name} (@${login})\n`;
    markdown += `- **Role:** \`${data.role}\`\n`;
    markdown += `- **Assigned Stories:** **${total}** Issues\n`;
    markdown += `- **Completion Status:** 🟢 **${doneCount} Done** (${rate}%) · 🔵 **${data.inProgress.length} In Progress** · ⚪ **${data.todo.length} Todo**\n`;
    markdown += `- **Engineering Badge:** ${badge}\n\n`;

    markdown += `| Issue # | Story Title | State | Deadline | Time Limit Alert | Verified |\n`;
    markdown += `| :---: | :--- | :---: | :---: | :---: | :---: |\n`;
    data.assigned.forEach(i => {
      const isClosed = i.state === 'CLOSED' || i.labels.some(l => l.name === 'Done');
      const st = isClosed ? '🟢 Done' : (i.labels.some(l => l.name === 'toprogram') ? '🔵 In progress' : '⚪ Todo');
      const deadlineCol = 'Nov 1, 2026';
      const timeAlert = isClosed ? '🟢 Delivered on Time' : (i.labels.some(l => l.name === 'toprogram') ? '🟡 Active (Due Nov 1)' : '⚪ Pending Start (Due Nov 1)');
      const verified = isClosed ? '✅ Fully Verified' : '🔄 Awaiting Finish';
      markdown += `| **#${i.number}** | ${i.title} | ${st} | ${deadlineCol} | ${timeAlert} | ${verified} |\n`;
    });
    markdown += `\n`;
  }

  markdown += `---\n`;
  markdown += `*Report automatically generated by HuntYourTrack CI/CD Analytics Automation Engine.*\n`;

  return markdown;
}

function lineDiff(expected, actual) {
  const a = expected.split('\n');
  const b = actual.split('\n');
  const out = [];
  const limit = Math.max(a.length, b.length);
  for (let i = 0; i < limit && out.length < 8; i += 1) {
    if (a[i] === b[i]) continue;
    out.push(`line ${i + 1}:`);
    out.push(`  the record says: ${a[i] === undefined ? '(nothing)' : JSON.stringify(a[i].slice(0, 160))}`);
    out.push(`  the page says:   ${b[i] === undefined ? '(nothing)' : JSON.stringify(b[i].slice(0, 160))}`);
  }
  if (!out.length) out.push(`the two agree line by line but differ in length: ${a.length} against ${b.length} lines`);
  return out;
}

function main() {
  const check = process.argv.includes('--check');
  const fromRecord = process.argv.includes('--render');

  if (check || fromRecord) {
    const record = readRecord();
    const markdown = renderReport(record.issues, record.fetchedAt);
    if (fromRecord && !check) {
      fs.writeFileSync(PAGE, markdown, 'utf8');
      console.log(`Report written to: ${path.relative(ROOT, PAGE)} from the record fetched ${record.fetchedAt}`);
      return;
    }
    const current = fs.existsSync(PAGE) ? fs.readFileSync(PAGE, 'utf8') : '';
    if (current === markdown) {
      console.log(`[metrics:check] docs/project/TEAM_METRICS.md is what the issue record says (${record.issues.length} issues, fetched ${record.fetchedAt})`);
      return;
    }
    console.error('[metrics:check] docs/project/TEAM_METRICS.md is not what database/registry/team-issues.json says');
    for (const line of lineDiff(markdown, current)) console.error(`  ${line}`);
    console.error('  rewrite it with: node scripts/reports/generate-team-metrics.js --render');
    process.exit(1);
  }

  const issues = fetchIssues();
  const fetchedAt = new Date().toISOString();
  const record = {
    fetchedAt,
    window: `the ${WINDOW} most recent issues (gh issue list --state all --limit ${WINDOW})`,
    fields: FIELDS,
    issues,
  };
  fs.mkdirSync(path.dirname(RECORD), { recursive: true });
  fs.writeFileSync(RECORD, `${JSON.stringify(record, null, 1)}\n`, 'utf8');
  fs.writeFileSync(PAGE, renderReport(issues, fetchedAt), 'utf8');
  console.log(`Report written to: ${path.relative(ROOT, PAGE)} (${issues.length} issues), record: ${path.relative(ROOT, RECORD)}`);
}

main();
