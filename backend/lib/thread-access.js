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
  return reported === true;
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

module.exports = { MODERATION_SCOPE, REPORTED_STATES, isParticipant, hasModerationScope, mayReadThread, threadIsReported };
