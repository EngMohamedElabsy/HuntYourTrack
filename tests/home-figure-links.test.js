/* The figures on the front door are ways into the lists they count (23 December 2026).
 *
 * His words: the numbers on the home page should be buttons - tap the courses figure and the
 * catalogue opens showing courses, tap jobs and the jobs board opens - and then the same on the
 * courses page's own three figures. So a figure that names a list is a real control: an anchor
 * with an href to the page that lists it, reachable by Tab without any script, with a title that
 * says where it goes.
 *
 * What this file holds to:
 *   - every figure that names a list is an anchor, and it points at the page that lists that
 *     kind, not at the front door and not at a page that does not exist;
 *   - the words and the numbers are untouched: the control carries the same label it printed as
 *     text, because he asked for the figures to act, not to be rewritten;
 *   - the count that names no list stays text - the discipline count counts the map's own
 *     structure and no page lists disciplines - so the strip promises nothing it has not got;
 *   - the courses figure's title still carries its caveats: the counts pass puts them after the
 *     sentence that says where the figure goes rather than replacing it.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf-8');

/* label on the figure -> the page that lists that kind, as written from the front door */
const HERO = {
  'courses': 'pages/courses.html',
  'providers in the directory': 'pages/providers.html',
  'tracks in the catalog': 'pages/roadmap.html',
  'internships &amp; programs': 'pages/internships.html',
};

function heroStrip(html) {
  const start = html.indexOf('<div class="hyt-holds-strip">');
  assert.notStrictEqual(start, -1, 'the hero figure strip is gone; delete this test with it');
  return html.slice(start, html.indexOf('</div>', start));
}

test('every figure on the hero strip that names a list is a link to that list', () => {
  const strip = heroStrip(read('frontend/index.html'));
  const anchors = [...strip.matchAll(/<a\b[^>]*class="hyt-holds-item"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
  assert.strictEqual(anchors.length, 4,
    'the strip prints four figures and each one names a list, so each one is a control:\n  ' + strip.trim());

  for (const anchor of anchors) {
    const label = (anchor.match(/<span>([\s\S]*?)<\/span>/) || [])[1];
    assert.ok(label, 'a figure carries a label: ' + anchor);
    const page = HERO[label.trim()];
    assert.ok(page, 'the figure "' + label + '" names no list in this test: if it is a new figure, ' +
      'say which page lists that kind, or take it off the strip');
    assert.ok(anchor.includes('href="' + page + '"'),
      'the "' + label + '" figure opens ' + page + ': ' + anchor);
    assert.ok(/title="[^"]+"/.test(anchor),
      'a control says where it goes in its title, which is what a keyboard reader hears: ' + anchor);
    assert.ok(!anchor.includes('onclick='),
      'the figure is a link, not a script: it has to work before any handler is bound: ' + anchor);
  }
});

test('the figures keep the words and the numbers they printed as text', () => {
  const strip = heroStrip(read('frontend/index.html'));
  /* the label and the data-count slot are what the page already printed; a control that renames
     the thing it counts is a copy change he did not ask for */
  const slots = {
    'courses': 'courses',
    'providers in the directory': 'providers',
    'tracks in the catalog': 'tracks',
    'internships &amp; programs': 'internships',
  };
  for (const [label, key] of Object.entries(slots)) {
    assert.ok(strip.includes('<b data-count="' + key + '">'),
      'the ' + label + ' figure still reads the slot it always read (data-count="' + key + '")');
    assert.ok(strip.includes('<span>' + label + '</span>'),
      'the figure still prints "' + label + '", word for word');
  }
});

test('the courses figure keeps its node, its caveats and the sentence that says where it goes', () => {
  const html = read('frontend/index.html');
  assert.ok(/id="home-courses-figure"[^>]*href="pages\/courses\.html"/.test(html),
    'the courses figure is still the node the counts pass writes, and it is the control now');
  assert.ok(html.includes('data-goes-to="Opens the catalogue, courses only."'),
    'the destination it carries for the pass that paints the title');
  /* The caveats are painted by the counts pass, which used to own the title outright. It now
     reads the destination off the node and puts it in front, so the two facts share one title
     instead of one overwriting the other. */
  assert.ok(html.includes("var goes = el.getAttribute('data-goes-to')"),
    'the counts pass reads where the figure goes instead of replacing the title with its caveats');
  assert.ok(html.includes("el.title = (goes ? goes + ' ' : '') + parts.join(' ')"),
    "the caveats still reach the title, after the destination: the figure's facts are not lost");
  assert.ok(html.includes("'Snapshot as of ' + genTxt"),
    'the snapshot caveat is still the one the figure carried');
});

test('the map strip links the four figures that name a list, and leaves the discipline count as text', () => {
  const src = read('frontend/js/galaxy.js');
  const start = src.indexOf('stats.innerHTML');
  assert.notStrictEqual(start, -1, 'the summary strip is gone; delete this test with it');
  const block = src.slice(start, src.indexOf(';', start));

  /* the discipline count has no list behind it: no page lists disciplines, and the map itself is
     the page it would open, so it stays a figure rather than becoming a control that goes nowhere */
  assert.ok(block.includes("'<span>' + num(c.fields) + ' disciplines in this map</span>' +"),
    'the discipline count stays text: it counts the map structure, and there is no page to open');

  /* each control is drawn as: <a href="<prefix><page>" title="<where it goes>"> + num(<field>) +
     '<label></a>. The href and the title are asserted exactly - those are the facts that make it a
     door into the list it names. The label is matched on the kind word instead of on one exact
     phrase, because the labels legitimately grew a qualifier: the internships figure now reads
     "internships from the catalogue", since the band above it counts a different set (the board's
     own total, which includes a posting an employer submitted) and this strip has to say which
     file it counted. A label that stopped naming its kind would still fail here. */
  const drawn = [...block.matchAll(/<span><a class="hyt-gx-figure" href="' \+ page \+ '([a-z.]+)" title="([^"]+)">' \+ num\((c\.[a-z]+)\) \+ ' ([^']*)<\/a><\/span>/g)]
    .map((m) => ({ page: m[1], title: m[2], field: m[3], label: m[4] }));
  const wanted = {
    'courses.html': { field: 'c.courses', kind: 'courses' },
    'providers.html': { field: 'c.providers', kind: 'providers' },
    'internships.html': { field: 'c.opps', kind: 'internships' },
    'jobs.html': { field: 'c.jobs', kind: 'jobs' },
  };
  assert.strictEqual(drawn.length, 4,
    'four figures name a list, so four of them are controls: ' + block.trim());
  for (const [page, want] of Object.entries(wanted)) {
    const one = drawn.find((d) => d.page === page);
    assert.ok(one, 'a figure opens ' + page + ': ' + block.trim());
    assert.strictEqual(one.field, want.field,
      'the figure that opens ' + page + ' counts ' + want.field + ', the field behind that page');
    assert.ok(one.title.trim().length > 0,
      'the figure that opens ' + page + ' says where it goes in its title');
    assert.ok(one.label.toLowerCase().includes(want.kind),
      'the figure that opens ' + page + ' names the kind it opens: "' + one.label + '"');
  }

  /* the map is drawn on the front door today; the prefix is the rule the map's own course links
     already use, so a page one directory down that ever carries the strip gets links that resolve */
  assert.ok(src.includes("var page = /\\/pages\\//.test(location.pathname) ? '' : 'pages/';"),
    'the strip builds its links for the page it is drawn on, like coursesHref does');
});

test('the courses page figures open the lists they name, through the one renderer', () => {
  const page = read('frontend/pages/courses.html');
  const block = page.slice(page.indexOf('const siteFigures ='), page.indexOf('const narrowed'));
  /* Same rule as the map strip: the href and the title are the facts, and the label has to name
     the kind it opens. The internships label carries the same "from the catalogue" qualifier as the
     strip, for the same reason - this line counts the catalogue, and the board it opens prints the
     board's own total. */
  const entries = [...block.matchAll(/\{[^{}]*href: '[a-z.]+'[^{}]*\}/g)].map((m) => m[0]);
  const wanted = {
    'courses.html': { title: 'Opens the catalogue, courses only.', kind: 'courses' },
    'internships.html': { title: 'Opens the internships board, internships and programs only.', kind: 'internships' },
    'jobs.html': { title: 'Opens the jobs board, postings only.', kind: 'jobs' },
  };
  for (const [href, want] of Object.entries(wanted)) {
    const line = entries.find((e) => e.includes("href: '" + href + "'"));
    assert.ok(line, 'the courses page still prints the figure that opens ' + href + ': ' + block.trim());
    assert.ok(line.includes("title: '" + want.title + "'"),
      'the figure that opens ' + href + ' says where it goes: ' + line);
    const label = (line.match(/l: '([^']*)'/) || [])[1] || '';
    assert.ok(label.toLowerCase().includes(want.kind),
      'the figure that opens ' + href + ' names the kind it opens: "' + label + '"');
  }

  /* one renderer draws the figures for the results line and for the rail's head, so the control
     is built there rather than twice, and a figure the page hands over without an href stays text */
  const rail = read('frontend/js/filter-rail.js');
  assert.ok(rail.includes("var one = document.createElement(f.href ? 'a' : 'span');"),
    'a figure with an href is drawn as a link, and one without stays a span');
  assert.ok(/if \(f\.href\) \{\s*one\.href = String\(f\.href\);\s*one\.title = String\(f\.title \|\| ''\);/.test(rail),
    'the link carries the href and the title the page handed over');
});

test('every page a figure opens is a page that exists', () => {
  const pages = new Set([...Object.values(HERO).map((p) => p.replace(/^pages\//, ''))]);
  for (const page of pages) {
    assert.ok(fs.existsSync(path.join(ROOT, 'frontend', 'pages', page)),
      'a figure opens pages/' + page + ', and that file is not in the tree');
  }
});
