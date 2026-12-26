'use strict';
/**
 * Who may read a conversation.
 *
 * A thread belongs to the two accounts on it. Nobody else reads it - with one exception, and the
 * exception is narrower than the role it used to be written as: an administrator may open a thread
 * only when it is the subject of a report they are handling. That is what moderate_reports exists
 * for, and it is the rule the product states: student-to-student chats are not shown to admins
 * unless they are reported.
 *
 * The check used to be `req.user.role !== 'admin'`, which granted every administrator seat - a
 * sub-admin holding only view_numbers included - the right to read any conversation by walking
 * thread ids. A role is not a permission here; a scope plus a report is.
 */
const { one } = require('../db/mysql');

const MODERATION_SCOPE = 'moderate_reports';
const REPORTED_STATES = ['open', 'triaged'];
/* Which scope opens which routed queue. routed_to is the product deciding where a conversation
   belongs - a student's support form writes 'admin' - so the queue is a destination, and the
   scope that handles that destination is what opens it. Nothing else does: a student's private
   thread has no queue, and no scope reaches it without a report. */
const ROUTED_QUEUE_SCOPES = { admin: MODERATION_SCOPE };

/** True when this account is one of the two people on the thread. */
function isParticipant(user, thread) {
  if (!user || !thread) return false;
  return thread.participant_a === user.id || thread.participant_b === user.id;
}

/** True when this account holds the scope that lets an administrator handle reports. */
function hasModerationScope(user) {
  return !!(user && Array.isArray(user.scopes) && user.scopes.includes(MODERATION_SCOPE));
}

/**
 * The decision, with the report lookup passed in so the rule can be read and tested on its own.
 * `reported` is whether the thread carries a report an administrator is handling.
 */
function mayReadThread({ user, thread, reported }) {
  if (isParticipant(user, thread)) return true;
  if (!hasModerationScope(user)) return false;
  if (reported === true) return true;
  /* A thread the product routed to the queue this scope serves: a student who writes to admin
     opened a support conversation, and the seat that answers support is the seat that reads it.
     Without this the routed_to column was written and never read, and the support route was
     closed in the one direction that matters - nobody could answer the student. */
  return threadIsRoutedToModeratorsQueue(user, thread);
}

/** True when the thread was routed to the queue this account's scope handles. */
function threadIsRoutedToModeratorsQueue(user, thread) {
  if (!thread || !thread.routed_to) return false;
  const queueScope = ROUTED_QUEUE_SCOPES[String(thread.routed_to)];
  return !!queueScope && Array.isArray(user && user.scopes) && user.scopes.includes(queueScope);
}

/** Is this thread the subject of a report that is still open or triaged? */
async function threadIsReported(threadId) {
  const row = await one(
    `SELECT r.id FROM reports r JOIN messages m ON m.id = r.entity_id
      WHERE r.entity_type = 'message' AND r.status IN (?) AND m.thread_id = ? LIMIT 1`,
    [REPORTED_STATES, threadId]
  );
  return !!row;
}

module.exports = { MODERATION_SCOPE, REPORTED_STATES, ROUTED_QUEUE_SCOPES, isParticipant, hasModerationScope, mayReadThread, threadIsRoutedToModeratorsQueue, threadIsReported };
