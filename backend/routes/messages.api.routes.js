'use strict';
/**
 * Messaging. MySQL owns the message rows (append log, read receipts, routing);
 * MongoDB holds one conversation document per thread (participants, last message,
 * transcript excerpt) so thread lists render in a single read.
 * Product rule: employer and provider conversations are routed to admin.
 */
const express = require('express');
const crypto = require('crypto');
const { queryAll, one, transaction } = require('../db/mysql');
const { asyncHandler, ApiError, pagination, paged } = require('../lib/http');
const access = require('../lib/thread-access');
const { requireAuth } = require('../middleware/auth');
const { isoAt } = require('../lib/timestamps');
const mongo = require('../db/mongo');
const { threadBody, replyBody, reactionBody } = require('../lib/message-body');

const router = express.Router();

/* The categories the thread route accepts, which is the same list the enum in 001_schema.sql
   carries plus the one 054_thread_peer_category.sql adds: a conversation between two accounts,
   where neither side is the platform. */
const CATEGORIES = new Set(['student_employer', 'student_admin', 'employer_admin', 'provider_admin', 'support', 'student_peer']);

/* Where a thread is filed: one place, and it is not a decision.
 *
 * This was routeFor(category): an if over four categories that returned 'admin', with a fallback
 * that also returned 'admin'. It read like a routing rule and decided nothing - every category,
 * student_peer included, was filed the same way - so a reader looking for "who sees this" found a
 * branch that could not be taken and a comment describing a rule the code did not have. The column
 * still records where a thread is filed, because the schema and the admin's list read it; what the
 * admin actually sees is decided where the list is read, by category. */
const ROUTED_TO = 'admin';

async function syncThreadDoc(threadId) {
  const { threads } = mongo.collections();
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [threadId]);
  if (!thread) return;
  const messages = await queryAll(
    `SELECT m.id, m.sender_id, m.sender_role, m.body, m.reply_to_id, m.created_at, u.full_name AS sender_name
       FROM messages m LEFT JOIN app_users u ON u.id = m.sender_id
      WHERE m.thread_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    [threadId]
  );
  const reactions = messages.length
    ? await queryAll(
        `SELECT message_id, reactor_id, emoji FROM message_reactions
          WHERE message_id IN (${messages.map(() => '?').join(',')})`,
        messages.map((m) => m.id)
      )
    : [];
  const participants = await queryAll(
    `SELECT id, uuid, full_name, role, email FROM app_users WHERE id IN (?, ?)`,
    [thread.participant_a || 0, thread.participant_b || 0]
  );
  await threads.updateOne(
    { _id: threadId },
    {
      $set: {
        subject: thread.subject,
        category: thread.category,
        routedTo: thread.routed_to,
        status: thread.status,
        participants,
        messageCount: messages.length,
        lastMessageAt: messages.length ? messages[messages.length - 1].created_at : thread.created_at,
        messages: messages.map((m) => ({
          messageId: m.id,
          senderId: m.sender_id,
          senderName: m.sender_name,
          senderRole: m.sender_role,
          body: m.body,
          replyToId: m.reply_to_id || null,
          reactions: reactions.filter((r) => String(r.message_id) === String(m.id)).map((r) => ({ reactorId: r.reactor_id, emoji: r.emoji })),
          at: m.created_at,
        })),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

/* The platform conversation a person already had before the pair key existed.
 *
 * 033 gave a conversation between two accounts a key, and 034 backfilled one for a conversation with
 * the platform - but only the rows that were there when it ran, and only if nothing else had already
 * claimed the key. A row written before either, or left unkeyed by a merge that was never done, is
 * the same conversation as the keyed one: same person, no second participant, no key. Two rows for
 * one conversation is exactly what the page draws twice, which is why the route below does not just
 * create a third.
 */
async function legacyPlatformThread(userId, exceptId) {
  return one(
    `SELECT * FROM message_threads
      WHERE participant_a = ? AND participant_b IS NULL AND pair_key IS NULL
        AND id <> COALESCE(?, '')
      ORDER BY created_at ASC LIMIT 1`,
    [userId, exceptId || null]
  );
}

/* One conversation, not two: the legacy row's messages move into the keyed thread and the legacy row
 * goes, in one transaction. A merge moves messages; a delete would lose them, so nothing here deletes
 * a message. The count and the last-message time are recomputed from the rows that are left rather
 * than added up, because a legacy row's own counter may already disagree with its messages. */
async function foldLegacyInto(legacyId, keepId) {
  return transaction(async (conn) => {
    const [moved] = await conn.execute('UPDATE messages SET thread_id = ? WHERE thread_id = ?', [keepId, legacyId]);
    const [[agg]] = await conn.execute(
      'SELECT COUNT(*) AS n, MAX(created_at) AS last FROM messages WHERE thread_id = ?',
      [keepId]
    );
    await conn.execute(
      'UPDATE message_threads SET message_count = ?, last_message_at = COALESCE(?, last_message_at) WHERE id = ?',
      [Number((agg && agg.n) || 0), (agg && agg.last) || null, keepId]
    );
    await conn.execute('DELETE FROM message_threads WHERE id = ?', [legacyId]);
    return Number((moved && moved.affectedRows) || 0);
  });
}

/* Writing a message into a thread, in one transaction.
 *
 * These were three statements with no transaction: INSERT the message, UPDATE the thread's counter
 * and last-message time, then the search document. A failure between them left a message that the
 * thread's count did not know about, or a thread with a message and a count of zero - a state that
 * half-happened with nothing telling the page. It is the same transaction for the ordinary reply and
 * for the reuse path below, so both are equally safe. */
/* The bell, told in the same breath as the message.
 *
 * Until now nothing wrote a notification when a message was appended: the bell read the
 * notifications table, and that table was only ever written by an admin ping and the trust routes.
 * So a message could land and the bell could not know, which is what the owner reported as "the bell
 * does not alert when a message actually arrives".
 *
 * The row is written inside appendToThread's transaction, so the two cannot disagree: no
 * notification for a message that did not land, and no landed message the bell was not told about.
 * The recipient is the other account on the thread. A thread with no second account is a
 * conversation with the platform, and the platform is every admin except the sender - the same
 * reading 033's platform:<id> key takes.
 */
/* Where a person reads their messages, per role. The section anchor is part of it because the three
   surfaces do not name that section the same thing: a student's messages live in #support, an
   employer's and an admin's in #messages. An admin used to fall through this map to the student page,
   so a support message from a student linked an admin to a page an admin cannot use. */
const SURFACE_FOR_ROLE = {
  student: { page: 'student.html', section: 'support' },
  employer: { page: 'employer.html', section: 'messages' },
  admin: { page: 'admin.html', section: 'messages' },
  /* a provider's page carries no workspace sections; the page itself is the destination */
  provider: { page: 'provider.html', section: '' }
};

/* The destination is the surface, the conversation and the section: the query names the thread the
   panel should open, and the hash opens the section it lives in. The hash stays the section because
   that is what the workspace already routes on - a hash carrying the thread id would land on a page
   whose section never opened. */
function linkToThread(role, threadId) {
  const surface = SURFACE_FOR_ROLE[role] || SURFACE_FOR_ROLE.student;
  const hash = surface.section ? '#' + surface.section : '';
  return surface.page + '?thread=' + encodeURIComponent(String(threadId)) + hash;
}

async function notifyThreadRecipients(conn, threadId, sender, text) {
  const [rows] = await conn.execute(
    'SELECT subject, participant_a, participant_b FROM message_threads WHERE id = ?',
    [threadId]
  );
  const thread = rows[0];
  if (!thread) return;
  const body = String(text || '').slice(0, 500);
  const fromStaff = String(sender.role) === 'admin';
  const title = fromStaff ? 'New message from the HuntYourTrack team' : `New message: ${String(thread.subject || 'a conversation').slice(0, 80)}`;

  let recipients = [];
  if (thread.participant_b) {
    /* a conversation between two accounts: the other one, and never the sender */
    const other = String(thread.participant_a) === String(sender.id) ? thread.participant_b : thread.participant_a;
    if (other && String(other) !== String(sender.id)) recipients = [other];
  } else {
    /* A platform thread: the other side is the platform itself, and who that is depends on the
       thread rather than on who is typing. The person who raised it decides:
         - a student or an employer raised it: they are the one waiting, so a staff answer goes to
           them, and a message from them goes to the desk;
         - a member of staff raised it: the desk is the other side, so every other admin is told -
           staff asking staff still needs a bell, because the other admins are the ones who answer. */
    const customer = thread.participant_a;
    const [custRows] = await conn.execute('SELECT role FROM app_users WHERE id = ?', [customer]);
    const customerIsStaff = String((custRows[0] || {}).role || '') === 'admin';
    if (fromStaff && !customerIsStaff) {
      if (customer && String(customer) !== String(sender.id)) recipients = [customer];
    } else {
      const [admins] = await conn.execute("SELECT id FROM app_users WHERE role = 'admin' AND id <> ?", [sender.id]);
      recipients = admins.map((a) => a.id);
    }
  }
  if (!recipients.length) return;

  const [people] = await conn.execute(
    `SELECT id, role FROM app_users WHERE id IN (${recipients.map(() => '?').join(',')})`,
    recipients
  );
  for (const person of people) {
    await conn.execute(
      'INSERT INTO notifications (user_id, kind, title, body, link, read_at) VALUES (?, ?, ?, ?, ?, NULL)',
      [person.id, 'message', title.slice(0, 255), body, linkToThread(person.role, threadId)]
    );
  }
}


async function appendToThread(threadId, user, text, replyToId) {
  return transaction(async (conn) => {
    const [result] = await conn.execute(
      'INSERT INTO messages (thread_id, sender_id, sender_role, body, reply_to_id) VALUES (?, ?, ?, ?, ?)',
      [threadId, user.id, user.role, String(text).slice(0, 8000), replyToId || null]
    );
    await conn.execute(
      'UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW(), status = ? WHERE id = ?',
      ['open', threadId]
    );
    await notifyThreadRecipients(conn, threadId, user, text);
    return result.insertId;
  });
}

/* The messages of one thread, each carrying the words it quotes and the reactions people put on
   it, in two reads rather than one per message. `mine` is decided here because the panel does not
   know the reader's account id, and a chip that cannot say whether it is yours cannot be undone. */
async function readThreadMessages(threadId, viewerId) {
  const rows = await queryAll(
    `SELECT m.*, u.full_name AS sender_name,
            rm.body AS reply_to_body, ru.full_name AS reply_sender_name
       FROM messages m
       LEFT JOIN app_users u  ON u.id  = m.sender_id
       LEFT JOIN messages  rm ON rm.id = m.reply_to_id
       LEFT JOIN app_users ru ON ru.id = rm.sender_id
      WHERE m.thread_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    [threadId]
  );
  const reactions = rows.length
    ? await queryAll(
        `SELECT r.message_id, r.reactor_id, r.emoji, u.full_name AS reactor_name
           FROM message_reactions r LEFT JOIN app_users u ON u.id = r.reactor_id
          WHERE r.message_id IN (${rows.map(() => '?').join(',')})
          ORDER BY r.created_at ASC, r.id ASC`,
        rows.map((m) => m.id)
      )
    : [];
  return rows.map((m) => ({
    ...m,
    /* instants, like every other timestamp the API answers (lib/timestamps.js): the panel parses
       these with new Date() and prints them in the reader's own zone */
    created_at: isoAt(m.created_at),
    read_at: isoAt(m.read_at),
    /* Which messages are the reader's own. The panel cannot work it out: on a conversation between
       two students every row is sender_role 'student', so "from the admin" - the rule that decides
       what is unread on a platform thread - matches nothing there and the thread was never marked
       read. The reader's id is known here, so it is answered here. */
    mine: viewerId !== undefined && viewerId !== null && String(m.sender_id) === String(viewerId),
    reply_to: m.reply_to_id
      ? { id: m.reply_to_id, sender_name: m.reply_sender_name || null, body: m.reply_to_body || null }
      : null,
    reactions: reactions
      .filter((r) => String(r.message_id) === String(m.id))
      .map((r) => ({
        reactor_id: r.reactor_id,
        reactor_name: r.reactor_name || null,
        emoji: r.emoji,
        mine: viewerId !== undefined && viewerId !== null && String(r.reactor_id) === String(viewerId),
      })),
  }));
}

/** '<lower id>:<higher id>', the key that says two accounts are the same conversation. */
const pairKeyOf = (a, b) => (a && b ? [Math.min(Number(a), Number(b)), Math.max(Number(a), Number(b))].join(':') : null);

/* One conversation per pair of accounts.
 *
 * Two people who start a conversation with each other at the same instant used to get two
 * conversations: this route always inserted a new thread and never asked whether one already
 * existed. Five bursts of two simultaneous requests produced five pairs of threads, so it was a
 * missing rule rather than a rare race. Now the route looks first and appends; and because a lookup
 * alone still races (both requests can find nothing and both insert), message_threads.pair_key
 * carries a unique index (033_thread_pair.sql) and the loser's duplicate-key error is caught here
 * and turned into the same append. Both halves are needed and both are here. */
router.post('/threads', requireAuth, asyncHandler(async (req, res) => {
  /* The keys this route reads, and a 400 naming any other one: a dropped key here changed where a
     message was filed, not just what it said. See backend/lib/message-body.js. */
  let body;
  try {
    body = threadBody(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const category = CATEGORIES.has(body.category) ? body.category : 'support';
  const subject = body.subject;
  const text = body.text;
  let otherId = null;
  if (body.participantEmail) {
    const other = await one('SELECT id FROM app_users WHERE email = ?', [String(body.participantEmail).toLowerCase()]);
    if (!other) throw new ApiError(404, 'That participant has no account.');
    otherId = other.id;
  } else if (body.participantId) {
    const other = await one('SELECT id FROM app_users WHERE uuid = ?', [String(body.participantId)]);
    if (!other) throw new ApiError(404, 'That participant has no account.');
    otherId = other.id;
  }
  /* A support thread has no second account: the other side is the platform itself. It is still
     ONE conversation per person, and it was not: a student who pressed Send twice ("one more
     thing") got two conversations with Platform Admin, both titled "Message to the HuntYourTrack
     team", because the pair key was null whenever there was no participant. The same column and
     the same unique index carry it, with the platform named in the key instead of an account id. */
  /* Every thread with no second account is a conversation with the platform, whatever its
     category says: the student's support form sends 'student_admin', not 'support', so keying this
     on the category name would have missed the one surface a student actually presses Send on
     twice. Keyed on "no participant", it covers support, student_admin, employer_admin and
     provider_admin with one rule. */
  const pairKey = otherId ? pairKeyOf(req.user.id, otherId) : `platform:${req.user.id}`;

  let existing = pairKey ? await one('SELECT * FROM message_threads WHERE pair_key = ?', [pairKey]) : null;
  /* ONE CONVERSATION PER PERSON WITH THE PLATFORM, including the ones that predate the key.
     Found by its key and an older unkeyed row also on the page: the keyed thread absorbs the older
     one now, rather than leaving two conversations with one title until the person happens to write
     again. Found nothing: the person's own unkeyed row is adopted - given the key it should have had -
     instead of a second conversation being created beside it. */
  if (!otherId) {
    if (existing) {
      const legacy = await legacyPlatformThread(req.user.id, existing.id);
      if (legacy) {
        const moved = await foldLegacyInto(legacy.id, existing.id);
        await mongo.logEvent('thread.fold', { actorId: req.user.id, threadId: existing.id, folded: legacy.id, moved, pairKey });
      }
    } else {
      const legacy = await legacyPlatformThread(req.user.id, null);
      if (legacy) {
        await queryAll('UPDATE message_threads SET pair_key = ? WHERE id = ?', [pairKey, legacy.id]);
        await mongo.logEvent('thread.adopt', { actorId: req.user.id, threadId: legacy.id, pairKey });
        existing = await one('SELECT * FROM message_threads WHERE id = ?', [legacy.id]);
      }
    }
  }
  if (existing) {
    if (text) await appendToThread(existing.id, req.user, text);
    await syncThreadDoc(existing.id);
    await mongo.logEvent('thread.reuse', { actorId: req.user.id, threadId: existing.id, pairKey });
    return res.status(200).json({ success: true, reused: true, thread: await one('SELECT * FROM message_threads WHERE id = ?', [existing.id]) });
  }

  const threadId = crypto.randomUUID();
  try {
    await transaction(async (conn) => {
      await conn.execute(
        `INSERT INTO message_threads (id, subject, category, routed_to, created_by, participant_a, participant_b, pair_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [threadId, subject, category, ROUTED_TO, req.user.id, req.user.id, otherId, pairKey]
      );
      if (text) {
        await conn.execute(
          'INSERT INTO messages (thread_id, sender_id, sender_role, body) VALUES (?, ?, ?, ?)',
          [threadId, req.user.id, req.user.role, text.slice(0, 8000)]
        );
        await conn.execute('UPDATE message_threads SET message_count = message_count + 1, last_message_at = NOW() WHERE id = ?', [threadId]);
        /* The first message of a conversation rings the bell too. This path inserts its own row
           rather than going through appendToThread, so it has to say so here: the one message every
           conversation starts with was the one message no notification was written for. */
        await notifyThreadRecipients(conn, threadId, req.user, text);
      }
    });
  } catch (err) {
    /* The other request won the race between the lookup and this insert. Its thread is the
       conversation; this message belongs in it. */
    if (pairKey && err && err.code === 'ER_DUP_ENTRY') {
      const won = await one('SELECT * FROM message_threads WHERE pair_key = ?', [pairKey]);
      if (won) {
        if (text) await appendToThread(won.id, req.user, text);
        await syncThreadDoc(won.id);
        await mongo.logEvent('thread.reuse', { actorId: req.user.id, threadId: won.id, pairKey, raced: true });
        return res.status(200).json({ success: true, reused: true, raced: true, thread: await one('SELECT * FROM message_threads WHERE id = ?', [won.id]) });
      }
    }
    throw err;
  }
  await syncThreadDoc(threadId);
  await mongo.logEvent('thread.create', { actorId: req.user.id, threadId, category, routedTo: ROUTED_TO });
  const created = await one('SELECT * FROM message_threads WHERE id = ?', [threadId]);
  res.status(201).json({
    success: true,
    thread: Object.assign({}, created, {
      created_at: isoAt(created.created_at),
      updated_at: isoAt(created.updated_at),
      last_message_at: isoAt(created.last_message_at),
    }),
  });
}));

router.get('/threads', requireAuth, asyncHandler(async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  const rows = await queryAll(
    `SELECT t.*, ua.full_name AS participant_a_name, ub.full_name AS participant_b_name,
            ua.email AS participant_a_email, ub.email AS participant_b_email,
            r.status AS report_status
       FROM message_threads t
       LEFT JOIN app_users ua ON ua.id = t.participant_a
       LEFT JOIN app_users ub ON ub.id = t.participant_b
       LEFT JOIN reports r ON r.id = t.report_id
      /* A conversation between two students stays between them: it is not in the admin's default
         list. Every other category is triage the platform is part of - an employer, a provider, the
         platform itself - and a reported thread comes back whichever category it is, because a
         report is what makes it the platform's business. This is a predicate in the query, not a
         filter in the page: the rows are never sent.
         The report_id half is inert for a peer thread today: the report path (POST /reports) opens
         its own thread with the report on it, and nothing writes a report onto a peer conversation.
         It is here so the rule stays true the day something does. */
      WHERE ${isAdmin
        ? "(t.routed_to = ? OR t.participant_a = ? OR t.participant_b = ?)"
          + " AND (t.category <> 'student_peer' OR t.report_id IS NOT NULL)"
        : '(t.participant_a = ? OR t.participant_b = ?)'}
      ORDER BY COALESCE(t.last_message_at, t.created_at) DESC LIMIT 100`,
    isAdmin ? ['admin', req.user.id, req.user.id] : [req.user.id, req.user.id]
  );
  /* A report thread answers with the REPORT's status, not the thread's own.
   *
   * The list used to send message_threads.status, which is 'open' from the moment the thread is
   * created and never changes, so a student whose report an admin had resolved still read an OPEN
   * pill: the page stated the opposite of the database, and no notification could correct it while
   * the mark itself was a literal. The lite layer has answered with the report's status since the
   * thread was introduced (threadRow); this is the same rule on the SQL side. */
  /* THE LIST MAY NOT OFFER WHAT THE READ WILL REFUSE. An administrator's list was built from
     routed_to alone, so a seat without the scope that opens that queue - the view_numbers seat -
     was shown desk conversations that GET /threads/:id answers 403 to, and the console offered a
     row it could not open. The rule is not restated here: mayReadThread decides, with the report
     state the join already returned, so the list and the read cannot drift apart. A second copy of
     a permission is how the third copy gets written. */
  const visible = isAdmin
    ? rows.filter((r) => access.mayReadThread({
        user: req.user,
        thread: r,
        reported: access.REPORTED_STATES.includes(String(r.report_status || '')),
      }))
    : rows;
  const threads = visible.map((r) => Object.assign({}, r, {
    created_at: isoAt(r.created_at),
    updated_at: isoAt(r.updated_at),
    last_message_at: isoAt(r.last_message_at),
  }, r.report_id && r.report_status ? { status: r.report_status } : {}));
  res.json({ success: true, count: threads.length, threads });
}));

router.get('/threads/:id', requireAuth, asyncHandler(async (req, res) => {
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [String(req.params.id)]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  /* An administrator reads a thread only when it is reported: a role is not a permission, and the
     scope that handles reports is what the product says opens a conversation. See
     backend/lib/thread-access.js for the rule and tests/admin-thread-scope.test.js for its truth table. */
  const allowed = access.mayReadThread({
    user: req.user,
    thread,
    reported: access.isParticipant(req.user, thread) ? false : await access.threadIsReported(thread.id),
  });
  if (!allowed) throw new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });
  const messages = await readThreadMessages(thread.id, req.user.id);
  let doc = null;
  try {
    doc = await mongo.collections().threads.findOne({ _id: thread.id });
  } catch (err) {
    doc = { error: err.message };
  }
  const threadOut = Object.assign({}, thread, {
    created_at: isoAt(thread.created_at),
    updated_at: isoAt(thread.updated_at),
    last_message_at: isoAt(thread.last_message_at),
  });
  res.json({ success: true, thread: threadOut, messages, document: doc });
}));

// POST /messages accepts the shape the existing admin page sends: { threadId, sender, senderName, text }
router.post('/messages', requireAuth, asyncHandler(async (req, res) => {
  let body;
  try {
    body = replyBody(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const threadId = body.threadId;
  const text = body.text;
  if (!threadId) throw new ApiError(400, 'threadId is required.');
  if (!text) throw new ApiError(400, 'Message text is required.');
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [threadId]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  const allowed = access.mayReadThread({
    user: req.user,
    thread,
    reported: access.isParticipant(req.user, thread) ? false : await access.threadIsReported(thread.id),
  });
  if (!allowed) throw new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });

  /* A reply quotes one message OF THIS CONVERSATION. A pointer into another thread would draw a
     quote the reader of this thread cannot open, so it is refused here rather than stored. */
  let replyToId = null;
  if (body.replyToId !== undefined && body.replyToId !== null && String(body.replyToId) !== '') {
    const target = await one('SELECT id FROM messages WHERE id = ? AND thread_id = ?', [String(body.replyToId), threadId]);
    if (!target) throw new ApiError(400, 'That message is not in this conversation.');
    replyToId = target.id;
  }

  const messageId = await appendToThread(threadId, req.user, text, replyToId);
  await syncThreadDoc(threadId);
  await mongo.logEvent('message.create', { actorId: req.user.id, threadId, messageId, replyToId });
  res.status(201).json({
    success: true,
    message: {
      id: messageId,
      threadId,
      senderId: req.user.id,
      senderName: req.user.full_name,
      senderRole: req.user.role,
      text,
      replyToId,
      createdAt: new Date().toISOString(),
    },
  });
}));

/* One reaction per person per message, which is the unique key on message_reactions
 * (message_id, reactor_id): a second emoji from the same person REPLACES the first instead of
 * stacking, and an empty emoji removes it. Two people reacting at the same instant cannot
 * collide, because the key is on the pair and not on the emoji. */
router.post('/messages/:id/reactions', requireAuth, asyncHandler(async (req, res) => {
  let body;
  try {
    body = reactionBody(req.body);
  } catch (err) {
    throw new ApiError(err.status || 400, err.message);
  }
  const message = await one('SELECT * FROM messages WHERE id = ?', [String(req.params.id)]);
  if (!message) throw new ApiError(404, 'Message not found.');
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [message.thread_id]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  /* The same rule as the read route: a report an administrator is handling, not a role. */
  const allowed = access.mayReadThread({
    user: req.user,
    thread,
    reported: access.isParticipant(req.user, thread) ? false : await access.threadIsReported(thread.id),
  });
  if (!allowed) throw new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });

  const emoji = String(body.emoji || '').trim().slice(0, 24);
  if (!emoji) {
    await queryAll('DELETE FROM message_reactions WHERE message_id = ? AND reactor_id = ?', [message.id, req.user.id]);
  } else {
    await queryAll(
      `INSERT INTO message_reactions (message_id, reactor_id, emoji) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE emoji = VALUES(emoji), updated_at = NOW()`,
      [message.id, req.user.id, emoji]
    );
  }
  await syncThreadDoc(message.thread_id);
  await mongo.logEvent('message.reaction', { actorId: req.user.id, threadId: message.thread_id, messageId: message.id, emoji: emoji || null });
  const reactions = await queryAll(
    `SELECT r.reactor_id, r.emoji, u.full_name AS reactor_name FROM message_reactions r
       LEFT JOIN app_users u ON u.id = r.reactor_id
      WHERE r.message_id = ? ORDER BY r.created_at ASC, r.id ASC`,
    [message.id]
  );
  res.json({
    success: true,
    messageId: message.id,
    reactions: reactions.map((r) => ({
      reactor_id: r.reactor_id,
      reactor_name: r.reactor_name || null,
      emoji: r.emoji,
      mine: String(r.reactor_id) === String(req.user.id),
    })),
  });
}));

/* Marking a conversation read is an act on someone else's messages, so the same check GET
 * /threads/:id makes applies here: the thread must exist and be yours (an admin may touch any). */
router.post('/threads/:id/read', requireAuth, asyncHandler(async (req, res) => {
  const thread = await one('SELECT * FROM message_threads WHERE id = ?', [String(req.params.id)]);
  if (!thread) throw new ApiError(404, 'Thread not found.');
  const allowed = access.mayReadThread({
    user: req.user,
    thread,
    reported: access.isParticipant(req.user, thread) ? false : await access.threadIsReported(thread.id),
  });
  if (!allowed) throw new ApiError(403, 'Not your conversation.', { code: 'FORBIDDEN_OTHER_ACCOUNT' });
  const result = await queryAll(
    'UPDATE messages SET read_at = NOW() WHERE thread_id = ? AND read_at IS NULL AND sender_id <> ?',
    [thread.id, req.user.id]
  );
  res.json({ success: true, markedRead: result.affectedRows });
}));

module.exports = router;
