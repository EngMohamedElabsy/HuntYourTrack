const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const PAGES = ['frontend/pages/student.html', 'frontend/pages/employer.html', 'frontend/pages/admin.html'];

test('all three settings pages ask for the folded appearance card', () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /id="hyt-appearance-slot"[^>]*data-folds="on"/, `${page} asks for the folds`);
    assert.match(html, /<script src="\.\.\/js\/settings-folds\.js"><\/script>/, `${page} loads the fold state`);
  }
});

test('the employer and admin pages fold the Workspace card too', () => {
  for (const page of ['frontend/pages/employer.html', 'frontend/pages/admin.html']) {
    const html = read(page);
    assert.match(html, /<details class="hyt-fold"[^>]*data-fold="workspace"/, `${page} has a Workspace fold`);
  }
});

test('the shared card draws one disclosure per appearance panel when a page asks', () => {
  const js = read('frontend/js/shared-shell.js');
  assert.match(js, /host\.getAttribute\('data-folds'\) === 'on'/, 'the card reads the page\'s request');
  assert.match(js, /<details class="hyt-fold" data-fold="' \+ p\[0\]/, 'a disclosure per panel, named by the panel');
  assert.match(js, /HYT_FOLDS\.open\(p\[0\], i === 0\)/, 'a group the reader has opened stays open, and the first is open by default');
  assert.match(js, /HYT_FOLDS\.init\(\)/, 'a re-render binds the folds it just drew');
});

test('the fold state is this browser\'s, under one key', () => {
  const js = read('frontend/js/settings-folds.js');
  assert.match(js, /hyt_settings_folds_v1/, 'one key holds the four booleans');
  assert.match(js, /localStorage\.setItem\(KEY/, 'and the toggle is written there');
  assert.doesNotMatch(js, /fetch\(|HYT_SERVER/, 'nothing about which group is open goes to the server');
});

test('a shut fold is not drawn', () => {
  const css = read('frontend/css/style.css');
  assert.match(css, /\.hyt-fold:not\(\[open\]\) > :not\(summary\) \{ display: none; \}/,
    'a card inside a closed fold carries its own display rule, so the fold hides it explicitly');
});

test('every closing tag in every page is closed', () => {
  /* The student page's Interface tab was written `</button` with no closing bracket. The parser
     kept reading, so every settings card became a child of that button: the three tabs drew as
     three very tall pills and the shut Workspace fold took 642px of the grid row it was in, with
     1,929px of empty page under the appearance card. One character, and the page measured 3,369px
     instead of 1,440. The typo is one keystroke away on any page, so every page is checked: a line
     that ends in `</tagname` with no `>` is a tag the parser will swallow. */
  const dir = path.join(root, 'frontend/pages');
  const offenders = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    text.split('\n').forEach((line, i) => {
      if (/<\/[a-zA-Z][\w-]*\s*$/.test(line)) offenders.push(file + ':' + (i + 1) + '  ' + line.trim().slice(-60));
    });
  }
  assert.deepStrictEqual(offenders, [], 'a closing tag never reaches its > here:\n' + offenders.join('\n'));
});
