'use strict';
/**
 * One folding rule for Arabic names, used on the query term and derived into the column it is
 * compared against.
 *
 * The people search compares a folded term to `accounts.full_name_ar_norm`, a column the database
 * derives from `accounts.full_name_ar` (created by
 * database/mysql/core/055_accounts_full_name_ar.sql, rebuilt with this rule by
 * database/mysql/core/070_accounts_full_name_ar_fold.sql). Two
 * implementations of one rule is how a name gets found on one page and not another, so this file
 * holds them against each other: the folds in backend/lib/arabic-names.js must be the folds in the
 * migration, in the same order, and the whitespace and case handling must be the same too.
 *
 * Needs no database. The database-backed half (seed a person, search in Arabic, find them) is
 * tests/arabic-name-search-db.test.js, which runs when MySQL and MongoDB are up.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { normaliseArabicName, FOLDS } = require('../backend/lib/arabic-names');

const ROOT = path.join(__dirname, '..');
/* The file that last wrote the generated column's expression. 055 created the column; 070 rebuilt
   it without the space collapse and with the standalone hamza folded, and is the expression the
   database runs today. A later migration that changes it again has to move this constant with it,
   which is the point: the test reads the rule the database is under. */
const MIGRATION = path.join(ROOT, 'database', 'mysql', 'core', '070_accounts_full_name_ar_fold.sql');
const PEOPLE_ROUTE = path.join(ROOT, 'backend', 'routes', 'social.api.routes.js');
const ADMIN_ROUTE = path.join(ROOT, 'backend', 'routes', 'admin.api.routes.js');

test('the spellings that are one name fold to one form', () => {
  const pairs = [
    ['سلمى', 'سلمي'],       // alef maqsura and yaa
    ['أحمد', 'احمد'],       // alef with hamza and bare alef
    ['إبراهيم', 'ابراهيم'], // alef with hamza below
    ['آمنة', 'امنة'],       // alef with madda
    ['فاطمة', 'فاطمه'],     // taa marbuta and haa
    ['مُحَمَّد', 'محمد'],   // harakat and shadda dropped
    ['عبـد الله', 'عبد الله'], // tatweel dropped
    ['هناء', 'هنا'],          // the standalone hamza is not a different name
    ['عبد الله', 'عبدالله'],   // a space in a name is a way of typing it, not part of it
  ];
  for (const [a, b] of pairs) {
    assert.strictEqual(normaliseArabicName(a), normaliseArabicName(b), `${a} and ${b} are the same name`);
  }
});

test('a full name folds the way the search needs it', () => {
  assert.strictEqual(normaliseArabicName('سلمى إبراهيم'), 'سلميابراهيم');
  assert.strictEqual(normaliseArabicName('  سلمى   إبراهيم  '), 'سلميابراهيم', 'whitespace is removed, and the ends with it');
  assert.strictEqual(normaliseArabicName('Salma  Ibrahim'), 'salmaibrahim', 'Latin is lowercased and spaced the same way');
  assert.strictEqual(normaliseArabicName('عبد الله'), normaliseArabicName('عبدالله'), 'the space inside a name is not part of it');
  assert.strictEqual(normaliseArabicName('هناء فتحي'), normaliseArabicName('هنا فتحي'), 'the standalone hamza folds away');
  assert.strictEqual(normaliseArabicName(''), '');
  assert.strictEqual(normaliseArabicName(null), '');
  assert.strictEqual(normaliseArabicName(undefined), '');
});

test('the folding map in the module is the folding map in the migration', () => {
  /* The migration prepares its ALTER from a string, so every quote inside the generated column's
     expression is doubled. Undoubling restores the expression the database will run, which is what
     this compares against the module. */
  const sql = fs.readFileSync(MIGRATION, 'utf8').replace(/''/g, "'");
  const start = sql.indexOf('GENERATED ALWAYS AS');
  assert.ok(start > -1, 'the migration still declares a generated column');
  const expression = sql.slice(start, sql.indexOf('STORED', start));

  /* Every character pair the database applies, in the order it applies them. The whitespace rule
     is the one pair that is not a character fold, so it is the one pair left out here. */
  const pairs = [...expression.matchAll(/'([^']*)',\s*'([^']*)'/g)]
    .map((m) => [m[1], m[2]])
    .filter(([from]) => from !== '[[:space:]]+');
  assert.deepStrictEqual(pairs, FOLDS, 'the module and the migration must fold the same characters in the same order');

  assert.match(expression, /REGEXP_REPLACE\(LOWER\(/, 'the column lowercases before folding, as the module does');
  assert.match(expression, /'\[\[:space:\]\]\+',\s*''/, 'runs of whitespace are removed, as in the module');
  assert.match(expression, /TRIM\(/, 'the ends are trimmed, as in the module');
  assert.match(expression, /NULLIF\(.+,\s*''\)/s, 'an empty name is NULL rather than an empty string that matches %');
});

test('both people searches compare the folded column, and the Latin one still works', () => {
  const people = fs.readFileSync(PEOPLE_ROUTE, 'utf8');
  assert.match(people, /normaliseArabicName\(term\)/, 'the /people term is folded before it is compared');
  assert.match(people, /u\.full_name LIKE \? OR u\.full_name_ar_norm LIKE \?/, '/people compares the Latin name and the folded Arabic one');
  assert.match(people, /nameAr: r\.full_name_ar/, '/people returns the Arabic name it matched on');
  /* The rules this route already kept, held so the Arabic column cannot be added by loosening one. */
  assert.match(people, /u\.role <> 'admin'/, 'the admin exclusion stays in the WHERE clause');
  assert.match(people, /u\.status = 'active'/);
  assert.match(people, /u\.uuid <> \?/, 'the viewer is still excluded');
  assert.doesNotMatch(people, /u\.email LIKE/, 'the people search does not expose email addresses');

  const admin = fs.readFileSync(ADMIN_ROUTE, 'utf8');
  assert.match(admin, /u\.full_name_ar_norm LIKE \?/, 'the console search compares the folded Arabic name');
  assert.match(admin, /likeTerm\(normaliseArabicName\(req\.query\.q\)\)/, 'the console folds the term it is given');
  assert.match(admin, /u\.email LIKE \? OR u\.full_name LIKE \? OR u\.full_name_ar_norm LIKE \?/, 'the console keeps email and Latin name as terms');
});
