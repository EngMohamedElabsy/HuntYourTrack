#!/usr/bin/env node
/**
 * Builds types/hyt-globals.d.ts: one declaration for every window.HYT_* name the
 * frontend assigns, with the shape TypeScript infers at the assignment itself.
 *
 * Why the shape is read from the assignment rather than hand-written: the
 * frontend/js files are classic scripts wrapped in an IIFE, not modules, so there
 * is no module to import a type from - `typeof import('./frontend/js/x.js')` is
 * TS2306, "file is not a module". The checker is the only thing that already knows
 * what each object is, so the declaration is printed from the checker instead of
 * guessed, and the file is regenerated rather than edited.
 *
 * Two things the generator is careful about, because both change the answer:
 *  - The declarations file is left out of the program it is built from. Its own
 *    `Window` members are visible to the checker, so a name that is merged into an
 *    existing global (`window.HYT_API = Object.assign(window.HYT_API || {}, ...)`)
 *    would otherwise be typed from the previous run's output.
 *  - A name assigned through an alias of the global object is still a global. Half
 *    the frontend assigns `root.HYT_X` from a UMD wrapper, so the aliases are read
 *    from the file (the parameter of the wrapper that receives `window`) as well as
 *    the usual names.
 *  - A getter installed with Object.defineProperty(window, 'hytX', { get }) is a
 *    global too, and there is no assignment for the scan above to find. The name is
 *    a string literal and the shape is the getter's return type
 *    (window.hytRegionMarkReady in js/region-mark.js is installed that way, and
 *    leaving it out made three reads in js/popover-menu.js TS2551 - "did you mean
 *    hytRegionMark", a different global - once hytRegionMark was declared).
 *
 * One consequence worth knowing before measuring anything: a page script's exported
 * function is typed by the assignment site, and the assignment site is typed by this
 * file. So a change to a signature in frontend/js is not measurable until this file is
 * regenerated - the first measure after the change reports TS2322 at the assignment
 * against the shape the previous run wrote. Regenerate, then measure.
 *
 * Usage:
 *   node scripts/ci/build-hyt-globals.js           # write types/hyt-globals.d.ts
 *   node scripts/ci/build-hyt-globals.js --check   # exit 1 if the file is stale
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..', '..');
const OUT = path.join(root, 'types', 'hyt-globals.d.ts');
const NAMED_GLOBAL = new Set(['window', 'globalThis', 'self', 'root', 'win', 'w', 'g', 'global']);
/* The globals the frontend sets come in two spellings: the upper-case HYT_* names, and the
 * lower-case hyt* ones the older modules use (window.hytLogoKind, window.hytLabelCase,
 * window.hytFilterRail and the rest). Both are globals the pages read, so both are declared -
 * leaving the lower-case ones out left 154 errors across eight names that were simply not in the
 * file, and TypeScript reported each of them as a property that does not exist. */
const GLOBAL_NAME = /^(?:HYT[A-Za-z0-9_]*|hyt[A-Za-z0-9]*)$/;

function listFiles(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out.sort();
}

function inlineScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue; // external file, already in the program
    if (/type\s*=\s*["'](?:module|application\/json|text\/template)["']/i.test(attrs)) continue;
    if (m[2].trim()) out.push(m[2]);
  }
  return out;
}

function loadProgram() {
  const cfgPath = path.join(root, 'tsconfig.checkjs.json');
  const raw = ts.readConfigFile(cfgPath, ts.sys.readFile);
  if (raw.error) throw new Error(ts.flattenDiagnosticMessageText(raw.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, root);

  // The pages set some globals from inline <script> blocks, which the checker never
  // sees. Copy each page's inline scripts into a scratch .js file and compile those
  // too, so a global the HTML sets gets a real shape like the ones the modules set.
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hyt-inline-'));
  const inline = new Map();
  for (const page of listFiles(path.join(root, 'frontend'), '.html')) {
    const blocks = inlineScripts(fs.readFileSync(page, 'utf8'));
    if (!blocks.length) continue;
    const file = path.join(scratch, path.relative(root, page).replace(/[\\/]/g, '__') + '.js');
    fs.writeFileSync(file, blocks.join('\n;\n'));
    inline.set(file, path.relative(root, page).split(path.sep).join('/'));
  }

  const files = parsed.fileNames.filter((f) => path.resolve(f) !== OUT);
  return { program: ts.createProgram(files.concat([...inline.keys()]), parsed.options), inline, scratch };
}

/** Names the file treats as the global object: the usual ones, plus any parameter
 *  of a call whose matching argument mentions window/globalThis/self. */
function globalAliases(sf) {
  const aliases = new Set(NAMED_GLOBAL);
  const mentionsGlobal = (node) => {
    let hit = false;
    const walk = (n) => {
      if (hit) return;
      if (ts.isIdentifier(n) && (n.text === 'window' || n.text === 'globalThis' || n.text === 'self')) hit = true;
      else ts.forEachChild(n, walk);
    };
    walk(node);
    return hit;
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.arguments.length) {
      let callee = node.expression;
      if (ts.isParenthesizedExpression(callee)) callee = callee.expression;
      if (ts.isFunctionExpression(callee) || ts.isArrowFunction(callee)) {
        callee.parameters.forEach((param, i) => {
          if (!ts.isIdentifier(param.name)) return;
          const arg = node.arguments[Math.min(i, node.arguments.length - 1)];
          if (arg && mentionsGlobal(arg)) aliases.add(param.name.text);
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return aliases;
}

function assignedName(expr, aliases) {
  if (ts.isPropertyAccessExpression(expr)) {
    const base = expr.expression;
    if (ts.isIdentifier(base) && aliases.has(base.text)) return expr.name.text;
    return null;
  }
  if (ts.isElementAccessExpression(expr)) {
    const base = expr.expression;
    const arg = expr.argumentExpression;
    if (ts.isIdentifier(base) && aliases.has(base.text) && arg && ts.isStringLiteral(arg)) return arg.text;
  }
  return null;
}

function collect(program, inline, scratch) {
  const checker = program.getTypeChecker();
  const sites = new Map();
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    const isInline = inline.has(sf.fileName);
    const inFrontendJs = sf.fileName.startsWith(path.join(root, 'frontend', 'js') + path.sep);
    if (!isInline && !inFrontendJs) continue;
    const aliases = globalAliases(sf);
    const label = isInline ? 'inline script in ' + inline.get(sf.fileName) : path.relative(root, sf.fileName).split(path.sep).join('/');
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.arguments.length >= 3) {
        const callee = node.expression;
        const isDefine = ts.isPropertyAccessExpression(callee) && callee.name.text === 'defineProperty' &&
          ts.isIdentifier(callee.expression) && callee.expression.text === 'Object';
        const key = node.arguments[1];
        const desc = node.arguments[2];
        const target = node.arguments[0];
        const onGlobal = ts.isIdentifier(target) && aliases.has(target.text);
        if (isDefine && onGlobal && ts.isStringLiteral(key) &&
            GLOBAL_NAME.test(key.text) && ts.isObjectLiteralExpression(desc)) {
          let text = 'any';
          for (const prop of desc.properties) {
            if (!ts.isPropertyAssignment(prop) || !ts.isIdentifier(prop.name)) continue;
            const type = checker.getTypeAtLocation(prop.initializer);
            const sig = type.getCallSignatures()[0];
            if (prop.name.text === 'get' && sig) {
              text = checker.typeToString(sig.getReturnType(), node,
                ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias);
              break;
            }
            if (prop.name.text === 'value') {
              text = checker.typeToString(type, node,
                ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias);
              break;
            }
          }
          const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          if (!sites.has(key.text)) sites.set(key.text, []);
          sites.get(key.text).push({ where: label + ':' + line, text });
        }
      }
      if (ts.isBinaryExpression(node)) {
        const op = node.operatorToken.kind;
        if (op === ts.SyntaxKind.EqualsToken || op === ts.SyntaxKind.BarBarEqualsToken ||
            op === ts.SyntaxKind.QuestionQuestionEqualsToken || op === ts.SyntaxKind.AmpersandAmpersandEqualsToken) {
          const name = assignedName(node.left, aliases);
          if (name && GLOBAL_NAME.test(name)) {
            const type = checker.getTypeAtLocation(node.right);
            const text = checker.typeToString(type, node,
              ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.InTypeAlias);
            const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1;
            if (!sites.has(name)) sites.set(name, []);
            sites.get(name).push({ where: label + ':' + line, text });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return sites;
}

function shapeFor(sites) {
  const texts = [...new Set(sites.map((s) => s.text))];
  // A site the checker cannot type is a site that assigns anything, so the
  // declaration has to accept anything: declaring the one narrow shape another site
  // happens to build would invent errors at every call site that uses the rest.
  if (texts.includes('any')) return 'any';
  if (texts.length === 1) return texts[0];
  return texts.map((t) => (/[|&]/.test(t) ? '(' + t + ')' : t)).join(' | ');
}

function render(sites) {
  const names = [...sites.keys()].sort();
  const lines = [];
  lines.push('/**');
  lines.push(' * The window.HYT_* names the frontend sets, and the shape each one has.');
  lines.push(' *');
  lines.push(' * GENERATED by scripts/ci/build-hyt-globals.js - edit that, not this file.');
  lines.push(' * Every shape below is printed from the TypeScript checker at the assignment');
  lines.push(' * itself, so it is what the code actually builds, not a hand-written guess:');
  lines.push(' * the frontend/js files are classic scripts, not modules, so there is no module');
  lines.push(' * to take a type from. Where the assigning code says nothing, the printed shape');
  lines.push(' * says any - that is the source being untyped, and it is what the next slice');
  lines.push(' * (JSDoc on the hot paths) is for.');
  lines.push(' *');
  lines.push(' * Each name is optional because a page only loads the scripts it uses.');
  lines.push(' * scripts/ci/check-hyt-globals.js fails when the frontend sets a name that is');
  lines.push(' * missing here, so a new global cannot creep in undeclared.');
  lines.push(' */');
  lines.push('declare global {');
  lines.push('  interface Window {');
  for (const name of names) {
    const at = sites.get(name);
    lines.push('    /** ' + at.map((s) => s.where).join(', ') + ' */');
    lines.push('    ' + name + '?: ' + shapeFor(at) + ';');
  }
  lines.push('  }');
  lines.push('}');
  lines.push('');
  lines.push('export {};');
  lines.push('');
  return lines.join('\n');
}

function main() {
  const { program, inline, scratch } = loadProgram();
  const sites = collect(program, inline, scratch);
  const text = render(sites);
  const anyShaped = [...sites.keys()].filter((n) => shapeFor(sites.get(n)) === 'any').length;
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== text) {
      console.error('types/hyt-globals.d.ts is stale: run node scripts/ci/build-hyt-globals.js');
      process.exit(1);
    }
    console.log('types/hyt-globals.d.ts is current (' + sites.size + ' names).');
    return;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, text);
  console.log('wrote types/hyt-globals.d.ts: ' + sites.size + ' names, ' + anyShaped + ' of them any');
}

main();
