'use strict';
/**
 * A run that cannot record itself has not finished, it has failed.
 *
 * The admin API answers /admin/sync/latest from MongoDB's sync_log, so a run whose record never
 * landed is a run the console cannot show. The reconciliation used to append the write error to the
 * run's errors and finish anyway: the state said done, the API kept answering the previous run, and
 * a caller polling for the new row waited out its whole deadline for something that was never
 * written - which is how tests/api-flows-db.test.js reported "a run was written to MongoDB" as a
 * flaky assertion instead of as a write that failed.
 *
 * Proved here without a database: the three modules the reconciler talks to are stubbed, so the only
 * thing exercised is what it does when the record cannot be written.
 */
const test = require('node:test');
const assert = require('node:assert');

function stub(modulePath, exports) {
  const resolved = require.resolve(modulePath);
  const previous = require.cache[resolved];
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports };
  return () => {
    if (previous) require.cache[resolved] = previous;
    else delete require.cache[resolved];
  };
}

const COLUMNS = ['external_id', 'title'];
const oneRow = [{ external_id: 'row-1', title: 'One row' }];

const restores = [
  stub('../../backend/db/mysql', {
    queryAll: async (sql) => (/SELECT NOW\(\)/i.test(sql) ? [{ now: new Date() }] : []),
    one: async () => ({ c: 0 }),
    pool: { end: async () => {} },
  }),
  stub('../../backend/sync/datasets', {
    COURSE_COLUMNS: COLUMNS,
    INTERNSHIP_COLUMNS: COLUMNS,
    JOB_COLUMNS: COLUMNS,
    buildCourseRows: () => oneRow,
    buildInternshipRows: () => oneRow,
    buildJobRows: () => oneRow,
  }),
  stub('../../backend/db/mongo', {
    connect: async () => {},
    getDb: () => ({
      collection: () => ({
        insertOne: async () => { throw new Error('write refused by the server'); },
        createIndex: async () => {},
      }),
    }),
    logEvent: async () => {},
    close: async () => {},
  }),
];

const state = require('../../backend/sync/state');
const { runReconcile } = require('../../backend/sync/reconcile');

test.after(() => restores.forEach((restore) => restore()));

test('a run whose record cannot be written ends failed, and says why', async () => {
  await assert.rejects(
    () => runReconcile({ trigger: 'test' }),
    /could not be written to sync_log: write refused by the server/,
    'the run reports the write failure instead of finishing quietly'
  );
  assert.equal(state.isActive(), false, 'the run is no longer in flight');
  assert.equal(state.status().phase, 'failed', 'a run that could not record itself has not finished');
  assert.match(state.status().errors.join(' '), /could not be written to sync_log/);
});
