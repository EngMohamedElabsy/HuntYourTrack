#!/usr/bin/env node
/* Every css, js and data reference carries the build stamp, so a phone that cached the old
   file asks for the new one. The Pages workflow runs this on the artifact it uploads; the
   committed HTML stays clean. Data files are fetched from script as well as linked from
   HTML, so frontend/js/data-cache.js reads this same stamp off the first stamped script tag
   and puts it on every same-origin .json request: one deploy, one stamp, on both halves. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const root = process.argv[3] || 'frontend';
const sha = String(process.argv[2] || process.env.GITHUB_SHA || 'dev')
  .replace(/[^a-zA-Z0-9]/g, '')
  .slice(0, 12);
/* svg is in this list because it was not, and one tag was left behind by it: every page linked
   its favicon as `assets/favicon.svg?v=2`, hand-written, and the stamper walked past it while every
   css, js and json reference in the same file got the build stamp. A version scheme with an
   exception in it is not a version scheme - the one asset a browser caches hardest was the one
   asking for `v=2`. */
const REF = /(\b(?:href|src)\s*=\s*")([^"]*?\.(?:css|js|json|svg))(?:\?[^"]*)?"/g;

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (extname(entry.name) === '.html') out.push(p);
  }
  return out;
}

let files = 0;
let refs = 0;
for (const file of await walk(root)) {
  const html = await readFile(file, 'utf8');
  const stamped = html.replace(REF, (match, head, url) => {
    if (/^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:')) return match;
    refs += 1;
    return `${head}${url}?v=${sha}"`;
  });
  if (stamped !== html) {
    await writeFile(file, stamped);
    files += 1;
  }
}
console.log(`stamped ${refs} asset references across ${files} html files with v=${sha}`);
