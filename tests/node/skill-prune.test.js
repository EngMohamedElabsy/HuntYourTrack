'use strict';
/*
 * A re-seeded database must not keep a skill the fetch removed.
 *
 * The seed upserts skills and, until 17 December, never pruned them, so a posting whose list shrank
 * kept the removed skill forever in any database that is re-seeded rather than recreated. It showed
 * up as one line in a diff between the two copies of jobs-live.json: the export read "Python" back
 * out of the table for one Anduril posting that the fetch no longer carried. These cases pin the
 * three things that behaviour depends on - the stale row goes, another parent's rows are untouched,
 * and a row the table's collation considers equal to a kept skill is kept rather than churned.
 */
const test = require('node:test');
const assert = require('node:assert');
const { foldSkill, pruneSkills } = require('../../backend/lib/skill-prune');

const fakeDb = (rows) => {
  const calls = [];
  const queryAll = async (sql, params = []) => {
    calls.push({ sql, params });
    if (/^SELECT/i.test(sql)) return rows;
    return [];
  };
  return { queryAll, calls };
};

test('a skill the run no longer carries is deleted from the table', async () => {
  const db = fakeDb([
    { parent: 7, skill: 'intellectual property' },
    { parent: 7, skill: 'Python' },
    { parent: 7, skill: 'due diligence' },
  ]);
  const removed = await pruneSkills(db.queryAll, 'job_skills', 'job_id', new Map([[7, new Set(['intellectual property', 'due diligence'])]]));
  assert.strictEqual(removed, 1);
  const del = db.calls.find((c) => /^DELETE/i.test(c.sql));
  assert.ok(del, 'one DELETE was issued');
  assert.deepStrictEqual(del.params, [7, 'Python']);
  assert.match(del.sql, /DELETE FROM job_skills WHERE job_id = \? AND skill IN \(\?\)/);
});

test('a parent this run did not write is left alone, because pruneMissing and the cascade own it', async () => {
  const db = fakeDb([{ parent: 99, skill: 'Python' }]);
  const removed = await pruneSkills(db.queryAll, 'job_skills', 'job_id', new Map([[7, new Set(['Python'])]]));
  assert.strictEqual(removed, 0);
  assert.ok(!db.calls.some((c) => /^DELETE/i.test(c.sql)), 'no DELETE was issued');
});

test('a row that differs only in case or accent from a kept skill is kept, not deleted and rewritten', async () => {
  const db = fakeDb([
    { parent: 7, skill: 'python' },
    { parent: 7, skill: 'Café' },
  ]);
  const keep = new Map([[7, new Set([foldSkill('Python'), foldSkill('Cafe')])]]);
  const removed = await pruneSkills(db.queryAll, 'job_skills', 'job_id', keep);
  assert.strictEqual(removed, 0);
  assert.ok(!db.calls.some((c) => /^DELETE/i.test(c.sql)), 'the table collation calls these equal, so nothing moves');
});

test('a parent whose list became empty loses every skill it had', async () => {
  const db = fakeDb([{ parent: 7, skill: 'Python' }, { parent: 7, skill: 'Docker' }]);
  const removed = await pruneSkills(db.queryAll, 'job_skills', 'job_id', new Map([[7, new Set()]]));
  assert.strictEqual(removed, 2);
  const del = db.calls.find((c) => /^DELETE/i.test(c.sql));
  assert.deepStrictEqual(del.params, [7, 'Python', 'Docker']);
});
