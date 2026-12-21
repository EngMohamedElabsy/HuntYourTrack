'use strict';
/**
 * Find and clear the residue the test suites can leave on a database, and say what each item is
 * before removing anything.
 *
 *   node scripts/local/clear-test-residue.js                       # list only, nothing deleted
 *   node scripts/local/clear-test-residue.js --delete              # delete what it can explain
 *   node scripts/local/clear-test-residue.js --delete --delete-all # and what it cannot
 *
 * Why this exists: the database suite used to run against the demo's own databases, and a killed or
 * crashed run leaves what it created behind. The suite is separated from the demo now
 * (tests/support/disposable-database.js), but the residue written before that separation is still
 * there, and it is read as product content: a thread titled "API test thread" sat at the top of the
 * admin messages list, and a thread nobody in this repository writes ("Support scan ...") came from
 * an ad-hoc probe against the same database.
 *
 * What it looks at, in the database the environment points at:
 *
 *   - MongoDB `message_threads` documents with no `message_threads` row in MySQL. The list an admin
 *     reads is the MongoDB one, so a document left after its MySQL row was deleted is a conversation
 *     that exists only there. Each is printed with its subject, when it was written, and how many
 *     messages it holds.
 *   - MySQL accounts whose email ends in @huntyourtrack.test, which is the domain every suite in
 *     this repository creates its throwaway accounts under.
 *   - MySQL threads titled "API test thread", which is what tests/api-flows-db.test.js creates.
 *
 * Two classes, and the difference matters:
 *
 *   explained   something in this repository writes it, or it belongs to an account this repository
 *               creates. --delete removes these.
 *   unexplained nothing here writes it. It is listed, named, and left alone unless --delete-all is
 *               also passed, because a person should decide about a row we cannot account for.
 *
 * Nothing is deleted without --delete, and every deletion prints the item it removed.
 */
const { MongoClient } = require('mongodb');
const mysql = require('mysql2/promise');
const { isLoopback } = require('./loopback');

const TEST_EMAIL_DOMAIN = '@huntyourtrack.test';
const TEST_THREAD_SUBJECT = 'API test thread';

const doDelete = process.argv.includes('--delete');
const deleteAll = process.argv.includes('--delete-all');

function line(...parts) { console.log(...parts); }

function why(item) {
  if (item.kind === 'mysql account') {
    return `an account under ${TEST_EMAIL_DOMAIN}, the domain every suite in this repository creates its throwaway accounts under`;
  }
  if (item.subject === TEST_THREAD_SUBJECT) {
    return `written by tests/api-flows-db.test.js (subject "${TEST_THREAD_SUBJECT}")`;
  }
  if (item.kind === 'mysql thread') return 'a thread with the test subject, still in MySQL';
  return item.messages
    ? 'no MySQL row behind it, and nothing in this repository writes this subject'
    : 'no messages in it and no MySQL row: an empty document nobody reads';
}

(async () => {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || '';
  const password = process.env.MYSQL_PASSWORD || '';
  const mysqlDb = process.env.MYSQL_DB || 'huntyourtrack';
  const mongoUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
  const mongoDb = process.env.MONGO_DB || process.env.MONGO_DB_NAME || 'huntyourtrack_catalog';

  line(`Looking at MySQL "${mysqlDb}" on ${host}:${port} and MongoDB "${mongoDb}"`);
  line(doDelete ? 'MODE: delete' : 'MODE: list only (pass --delete to remove what it can explain)');
  line('');

  let sql;
  try {
    // loopback only: MySQL 8's caching_sha2_password needs the server's public key, and fetching it
    // over a plain connection to a remote host is the risk this avoids.
    sql = await mysql.createConnection({ host, port, user, password, database: mysqlDb, allowPublicKeyRetrieval: isLoopback(host) });
  } catch (err) {
    console.error(`Cannot reach MySQL "${mysqlDb}" at ${host}:${port} as "${user}": ${err.message}`);
    process.exit(1);
  }
  let mongo;
  try {
    mongo = await MongoClient.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
  } catch (err) {
    await sql.end().catch(() => {});
    console.error(`Cannot reach MongoDB at ${mongoUri}: ${err.message}`);
    process.exit(1);
  }

  const explained = [];
  const unexplained = [];

  try {
    const db = mongo.db(mongoDb);
    const docs = await db.collection('message_threads').find({}).project({ subject: 1, created_at: 1, lastMessageAt: 1, messages: 1, participants: 1 }).toArray();
    for (const doc of docs) {
      const id = String(doc._id);
      const [rows] = await sql.query('SELECT id, subject FROM message_threads WHERE id = ?', [id]);
      if (rows.length) continue;
      const messages = Array.isArray(doc.messages) ? doc.messages.length : 0;
      /* Which field holds the date is not a detail. A document written by an older store carries
       * lastMessageAt and no created_at, and a reader asking "does this predate the fix" cannot
       * answer it from "no created_at". So read the first of the fields that exists, and say which
       * one it was, verbatim: the stored value is local wall-clock text, not an instant, and
       * converting it would invent a timezone the document does not state. */
      const lastMessage = Array.isArray(doc.messages) && doc.messages.length
        ? doc.messages[doc.messages.length - 1].at
        : null;
      const whenField = doc.created_at ? 'created_at' : (doc.lastMessageAt ? 'lastMessageAt' : (lastMessage ? 'last message' : null));
      const whenValue = doc.created_at || doc.lastMessageAt || lastMessage;
      const when = whenValue
        ? (whenValue instanceof Date ? whenValue.toISOString() : String(whenValue))
        : 'no date on the document';
      const item = { kind: 'mongo thread', id, subject: doc.subject || '(no subject)', messages, when, whenField };
      if (doc.subject === TEST_THREAD_SUBJECT) explained.push(item);
      else unexplained.push(item);
    }

    const [accounts] = await sql.query('SELECT id, email, full_name, created_at FROM accounts WHERE email LIKE ? ORDER BY id', [`%${TEST_EMAIL_DOMAIN}`]);
    for (const row of accounts) {
      explained.push({ kind: 'mysql account', id: String(row.id), subject: row.email, messages: 0, when: new Date(row.created_at).toISOString(), name: row.full_name });
    }

    const [threads] = await sql.query('SELECT id, subject, created_at FROM message_threads WHERE subject = ?', [TEST_THREAD_SUBJECT]);
    for (const row of threads) {
      explained.push({ kind: 'mysql thread', id: String(row.id), subject: row.subject, messages: 0, when: new Date(row.created_at).toISOString() });
    }
  } catch (err) {
    await sql.end().catch(() => {});
    await mongo.close().catch(() => {});
    console.error(`Stopped while listing: ${err.message}`);
    process.exit(1);
  }

  function print(items, title, note) {
    line(`${title}: ${items.length}`);
    for (const item of items) {
      line(`  - ${item.kind} ${item.id}`);
      line(`      ${item.kind === 'mysql account' ? 'email' : 'subject'}: ${item.subject}`);
      if (item.name) line(`      name: ${item.name}`);
      line(`      written: ${item.when}${item.whenField ? ` (${item.whenField}, as stored)` : ''}${item.messages ? `, ${item.messages} message(s)` : ''}`);
      line(`      why: ${why(item)}`);
    }
    if (note) line(`  ${note}`);
    line('');
  }

  print(explained, 'Explained by this repository', doDelete ? '' : 'These are removed by --delete.');
  print(unexplained, 'Not explained by this repository', 'These are left alone unless you also pass --delete-all.');

  const total = explained.length + unexplained.length;
  if (!total) {
    line('Nothing found: no orphaned threads, no test accounts, no test threads.');
  } else if (!doDelete) {
    line(`Nothing deleted. ${explained.length} item(s) can be removed with --delete${unexplained.length ? `; ${unexplained.length} more ${unexplained.length === 1 ? 'needs' : 'need'} --delete-all` : ''}.`);
  } else {
    const doomed = deleteAll ? [...explained, ...unexplained] : explained;
    const db = mongo.db(mongoDb);
    for (const item of doomed) {
      if (item.kind === 'mongo thread') {
        await db.collection('message_threads').deleteOne({ _id: item.id });
        line(`deleted mongo thread ${item.id} (${item.subject})`);
      } else if (item.kind === 'mysql account') {
        await sql.query('DELETE FROM accounts WHERE id = ?', [item.id]);
        line(`deleted mysql account ${item.id} (${item.subject})`);
      } else if (item.kind === 'mysql thread') {
        await sql.query('DELETE FROM messages WHERE thread_id = ?', [item.id]);
        await sql.query('DELETE FROM message_threads WHERE id = ?', [item.id]);
        await db.collection('message_threads').deleteOne({ _id: item.id });
        line(`deleted mysql thread ${item.id} (${item.subject})`);
      }
    }
    line('');
    line(`Deleted ${doomed.length} item(s). ${explained.length + unexplained.length - doomed.length} left alone.`);
  }

  await sql.end().catch(() => {});
  await mongo.close().catch(() => {});
})();
