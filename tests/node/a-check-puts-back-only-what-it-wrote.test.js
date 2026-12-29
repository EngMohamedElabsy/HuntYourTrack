'use strict';
/**
 * A check that ends by putting the tree back must put back only what it wrote.
 *
 *   node --test tests/a-check-puts-back-only-what-it-wrote.test.js
 *
 * scripts/build/data-settle.js --check runs the four producers, reports the files they changed and
 * then undoes them, because a check writes nothing. It used to undo them with `git checkout -- .` at
 * the repository root, which also threw away every uncommitted change the person had in the tree -
 * measured on 26 December 2026, when running it beside a repair wiped the repair. A command whose
 * purpose is to be run while working must not destroy the work it runs beside.
 *
 * The test drives the real function against a throwaway git repository rather than running --check
 * inside this one: --check rewrites and restores tracked data files, and node --test runs test files
 * in parallel, so a real run here would race every other test that reads the data.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const { restoreOnly, changedFiles } = require('../../scripts/build/data-settle.js');

const git = (root, args) => {
    const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.strictEqual(run.status, 0, `git ${args.join(' ')} failed: ${run.stderr}`);
    return run.stdout;
};

/** a repository with two committed files and a git identity, so a commit is possible in a temp dir */
function repo() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'settle-check-'));
    git(root, ['init', '-q']);
    git(root, ['config', 'user.email', 'test@example.invalid']);
    git(root, ['config', 'user.name', 'test']);
    fs.writeFileSync(path.join(root, 'derived.json'), '{"settled":true}\n');
    fs.writeFileSync(path.join(root, 'other.json'), '{"other":1}\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '-q', '-m', 'two files']);
    return root;
}

test('a file the person had already changed is theirs, and the check leaves it alone', () => {
    const root = repo();
    /* the person's own uncommitted work */
    fs.writeFileSync(path.join(root, 'other.json'), '{"other":"mine, not committed"}\n');
    const before = changedFiles(root);
    assert.deepStrictEqual(before, ['other.json']);

    /* the producers run: one derived file is rewritten */
    fs.writeFileSync(path.join(root, 'derived.json'), '{"settled":false}\n');
    const after = changedFiles(root);
    assert.deepStrictEqual(after.sort(), ['derived.json', 'other.json']);

    const putBack = restoreOnly({ root, before, after });
    assert.deepStrictEqual(putBack, ['derived.json'], 'only the file this run wrote is put back');
    assert.strictEqual(fs.readFileSync(path.join(root, 'derived.json'), 'utf8'), '{"settled":true}\n',
        'the derived file is back to its committed content');
    assert.strictEqual(fs.readFileSync(path.join(root, 'other.json'), 'utf8'), '{"other":"mine, not committed"}\n',
        'the person\'s uncommitted work survives the check');
});

test('a file the run created is removed, and a file it did not touch is not', () => {
    const root = repo();
    const before = changedFiles(root);
    assert.deepStrictEqual(before, []);
    fs.writeFileSync(path.join(root, 'made-by-the-run.json'), '{}\n');
    const after = changedFiles(root);
    assert.deepStrictEqual(after, ['made-by-the-run.json']);
    restoreOnly({ root, before, after });
    assert.strictEqual(fs.existsSync(path.join(root, 'made-by-the-run.json')), false, 'the run\'s own new file goes');
    assert.strictEqual(fs.existsSync(path.join(root, 'derived.json')), true, 'and nothing else does');
});

test('the check no longer reverts the whole tree', () => {
    /* the shape that caused it: a bare checkout of every path in the repository */
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'scripts', 'build', 'data-settle.js'), 'utf8');
    assert.ok(!/\['checkout',\s*'--',\s*'\.'\]/.test(source),
        'the settle must not check out the whole tree: it puts back the files it named');
});
