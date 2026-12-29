const { test } = require('node:test');
const assert = require('node:assert');
const { allocateBoardLimits } = require('../../scripts/ingestion/ats-jobs-ingestion.js');

/* The allocation replaces a flat cap with a policy: every board gets a floor, the rest of the
   budget is split by the square root of what the board offered last run, and no board's limit may
   fall below the rows it already holds. The three properties below are the policy; if any of them
   stops holding, the run has quietly gone back to a cap that is decided by board order. */

const boards = [
    { source: 'greenhouse', company: 'Huge' },
    { source: 'greenhouse', company: 'Medium' },
    { source: 'lever', company: 'Small' },
    { source: 'lever', company: 'New' },
];

const previousMeta = {
    boards: [
        { source: 'greenhouse', company: 'Huge', returned: 25, truncated: 4475 },
        { source: 'greenhouse', company: 'Medium', returned: 25, truncated: 275 },
        { source: 'lever', company: 'Small', returned: 4, truncated: 0 },
    ],
};

test('the allocation lands on the budget rather than over it', () => {
    const out = allocateBoardLimits({
        boards, previousMeta, previousByBoard: new Map(), budget: 500, floor: 25,
    });
    assert.strictEqual(out.planned, 500, `planned ${out.planned} should be the budget, not over it`);
});

test('no board is given less than the rows it already holds, when the budget can carry it', () => {
    // the medium board shrank to 3 postings, and the file still holds 25 of its rows
    const shrunken = {
        boards: [
            { source: 'greenhouse', company: 'Huge', returned: 25, truncated: 4475 },
            { source: 'greenhouse', company: 'Medium', returned: 3, truncated: 0 },
        ],
    };
    const out = allocateBoardLimits({
        boards: boards.slice(0, 2),
        previousMeta: shrunken,
        previousByBoard: new Map([['greenhouse|Huge', 25], ['greenhouse|Medium', 25]]),
        budget: 400,
        floor: 25,
    });
    assert.ok(out.limits.get('greenhouse|Medium') >= 25, 'a board that shrank keeps the rows it has');
    assert.ok(out.limits.get('greenhouse|Huge') >= 25, 'a board at the floor keeps its rows');
    assert.strictEqual(out.planned, 400);
});

test('when the file already holds more than the budget, the budget wins and every board is cut alike', () => {
    // 1,937 rows in the file against a 1,500 budget: the invariant cannot hold for every board, and
    // an allocation over the budget would hand the decision to the order the boards are asked in.
    const many = [];
    const meta = { boards: [] };
    const held = new Map();
    for (let i = 0; i < 40; i += 1) {
        const board = { source: 'lever', company: `B${i}` };
        many.push(board);
        meta.boards.push({ source: 'lever', company: `B${i}`, returned: 25, truncated: 4000 });
        held.set(`lever|B${i}`, 48);
    }
    const out = allocateBoardLimits({ boards: many, previousMeta: meta, previousByBoard: held, budget: 1500, floor: 25 });
    assert.strictEqual(out.planned, 1500, 'the budget is the total, not a number the loop stops at');
    assert.ok(out.baseTotal > out.budget, 'the file holds more than the budget');
    const values = [...out.limits.values()];
    assert.ok(Math.max(...values) - Math.min(...values) <= 1, 'equal boards are cut alike, whatever order they are asked in');
});

test('a board with no history gets the floor, and a big board gets more than a small one', () => {
    const out = allocateBoardLimits({
        boards, previousMeta, previousByBoard: new Map(), budget: 1500, floor: 25,
    });
    assert.ok(out.limits.get('lever|New') >= 25, 'a new board is asked, at the floor');
    assert.ok(out.limits.get('lever|Small') >= 4, 'a board smaller than the floor is taken whole');
    assert.ok(out.limits.get('greenhouse|Huge') > out.limits.get('greenhouse|Medium'),
        'the board that offered 4,500 gets more than the one that offered 300');
    assert.ok(out.limits.get('greenhouse|Huge') < 4500, 'and it still does not get everything');
});
