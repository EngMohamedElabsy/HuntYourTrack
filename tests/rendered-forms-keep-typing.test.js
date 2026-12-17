'use strict';
/**
 * A page must not clear a container that holds something a person is typing into.
 *
 * WHY THIS EXISTS. frontend/js/student-profile.js drew the profile, then answered the account read
 * by rebuilding the whole column: the add card was replaced, the title a student had just typed
 * went with it, and the submit answered "Give it a title first." - the page blaming the person for
 * what the page did. It only showed up on a slow link, where the answer lands after the form is on
 * screen and usable, and it looked like a broken test for three CI runs before anyone typed it by
 * hand at 375. The fix is that renderMain() takes the add card out of the column before the clear
 * and puts the same node back, with its fields and the caret; tests/profile-account-items.spec.ts
 * holds the behaviour with one request delayed.
 *
 * The shape is easy to reintroduce and hard to see, because the code that clears a container and
 * the markup that puts a field in it are in different files. So it is a rule now.
 *
 * WHAT IT LOOKS FOR, in two passes:
 *   1. A file that builds a form element: every function that clears a container and also touches a
 *      form has to be listed in PRESERVES, and the function has to still call the thing its entry
 *      names. If someone deletes the preservation, the entry stops matching and this fails.
 *   2. A container in the shipped markup that holds an input, a textarea, a select or a form: no
 *      page script may clear it. The three ids that look like they do today are hint paragraphs
 *      under the achievement form (#ach-course, #ach-hours-note) and a link container
 *      (#forgot-dev-link) - the paragraph sits beside the field, not around it, which is why this
 *      pass reads the element's own subtree rather than the text that follows it.
 *
 * WHAT IT DELIBERATELY DOES NOT DO. It does not forbid clearing a list, a grid, a pager or a set of
 * chips: that is what a redraw is for, and every list on this site does it. It does not read the
 * data flow - it cannot tell whether a field was focused at the moment of a clear - so it guards
 * the containers, which is the part that can be checked without running the page.
 *
 * AND IT DOES NOT COVER THE OTHER HALF OF THE SAME DEFECT: a page that paints a form before its own
 * data has arrived. A field drawn empty while its value is still on the way looks exactly like a
 * field whose value is empty, and anything typed into it is destroyed when the answer lands. The
 * settings profile form did that on a slow link, and no scan of the source can see it - the form and
 * the answer are both in the page. That shape is held by the page itself (the settings card draws
 * nothing until the account answers, and says so if the read fails) and by the specs that hold a
 * request open, tests/profile-account-items.spec.ts among them. If a third place turns up, the
 * answer is a loading state in the page and a delayed-request test, not a rule here.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const JS_DIR = path.join(ROOT, 'frontend', 'js');
const PAGE_DIR = path.join(ROOT, 'frontend', 'pages');

/* Functions that clear a container in a file that builds forms. Each entry names the call that
   keeps a person's typing, and that call has to still be in the function body. */
const PRESERVES = {
  'student-profile.js :: renderMain':
    'holdAddCard',
};

const CLEARS = /textContent\s*=\s*''|innerHTML\s*=\s*''|replaceChildren\s*\(/;
const BUILDS_FORM = /h\('form'|createElement\('form'\)/;
const TYPED = /<(input|textarea|select|form)\b/i;

function jsFiles() {
  return fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'));
}

/* The body of a named function, brace-matched from its opening brace. */
function bodyOf(src, fromIndex) {
  const open = src.indexOf('{', fromIndex);
  if (open === -1) return '';
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (!depth) return src.slice(open, i + 1);
    }
  }
  return src.slice(open);
}

/* The element that carries an id, and everything inside it - its own subtree, not the text that
   happens to follow it in the file. */
function elementWithId(html, id) {
  const needle = `id="${id}"`;
  let at = html.indexOf(needle);
  while (at !== -1) {
    const start = html.lastIndexOf('<', at);
    const openTag = html.slice(start).match(/^<([a-z][a-z0-9-]*)\b[^>]*>/i);
    if (openTag) {
      const tag = openTag[1].toLowerCase();
      if (/\/>$/.test(openTag[0]) || ['input', 'br', 'img', 'meta', 'link', 'hr'].includes(tag)) {
        return openTag[0];
      }
      const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}\\s*>`, 'gi');
      re.lastIndex = start;
      let depth = 0;
      let m;
      while ((m = re.exec(html))) {
        if (m[0][1] === '/') {
          depth--;
          if (!depth) return html.slice(start, m.index + m[0].length);
        } else if (!/\/>$/.test(m[0])) {
          depth++;
        }
      }
      return html.slice(start);
    }
    at = html.indexOf(needle, at + needle.length);
  }
  return '';
}

test('a function that rebuilds a page with a form in it says what it keeps', () => {
  const problems = [];
  const seen = new Set();
  for (const file of jsFiles()) {
    const src = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    if (!BUILDS_FORM.test(src)) continue;
    for (const m of src.matchAll(/function\s+([A-Za-z0-9_$]+)\s*\(/g)) {
      const body = bodyOf(src, m.index);
      if (!CLEARS.test(body) || !/\bform\b/i.test(body)) continue;
      const key = `${file} :: ${m[1]}`;
      seen.add(key);
      const keeps = PRESERVES[key];
      if (!keeps) {
        problems.push(`${key} clears a container and touches a form, and is not in PRESERVES - say what it keeps, or stop rebuilding the form`);
      } else if (!body.includes(keeps)) {
        problems.push(`${key} is listed as keeping a person's typing with ${keeps}(), and the function no longer calls it`);
      }
    }
  }
  for (const key of Object.keys(PRESERVES)) {
    if (!seen.has(key)) {
      problems.push(`${key} is listed in PRESERVES and no longer clears a container around a form - remove the entry, or it will hide the next one`);
    }
  }
  assert.deepStrictEqual(problems, [], problems.join('\n'));
});

test('no page script clears a container that holds a field a person types into', () => {
  const problems = [];
  /* the hosts in the shipped markup whose own subtree holds something a person types into */
  const typedHosts = new Map();
  for (const page of fs.readdirSync(PAGE_DIR).filter((f) => f.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(PAGE_DIR, page), 'utf8');
    for (const m of html.matchAll(/id="([^"]+)"/g)) {
      if (!TYPED.test(elementWithId(html, m[1]))) continue;
      if (!typedHosts.has(m[1])) typedHosts.set(m[1], page);
    }
  }
  /* The cleared host is the node the function looked up and then emptied, not any node it happened
     to look up in the same function: a form reset after a save empties the fields on purpose, and
     reading that as a lost input would make this guard wrong on the day it was written. */
  for (const file of jsFiles()) {
    const src = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    for (const m of src.matchAll(/function\s+([A-Za-z0-9_$]+)\s*\(/g)) {
      const body = bodyOf(src, m.index);
      if (!CLEARS.test(body)) continue;
      const emptied = new Set();
      for (const bind of body.matchAll(/(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*document\.getElementById\('([^']+)'\)/g)) {
        const [, name, id] = bind;
        const escaped = name.replace(/\$/g, '\\$');
        if (new RegExp('\\b' + escaped + '\\s*\\.\\s*(textContent|innerHTML)\\s*=\\s*\'\'').test(body)
          || new RegExp('\\b' + escaped + '\\s*\\.\\s*replaceChildren\\s*\\(').test(body)) {
          emptied.add(id);
        }
      }
      for (const direct of body.matchAll(/document\.getElementById\('([^']+)'\)\s*\.\s*(?:textContent|innerHTML)\s*=\s*''/g)) {
        emptied.add(direct[1]);
      }
      for (const id of emptied) {
        const page = typedHosts.get(id);
        if (page) problems.push(`${file}: ${m[1]}() empties #${id}, which holds a field on ${page} - the field goes with the clear`);
      }
    }
  }
  assert.deepStrictEqual([...new Set(problems)], [], [...new Set(problems)].join('\n'));
});
