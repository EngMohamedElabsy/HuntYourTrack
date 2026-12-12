'use strict';
/**
 * The body a messaging route reads, and the keys it refuses.
 *
 * The messaging routes read `req.body` key by key and drop anything else without a word. That is
 * harmless for a key nobody meant (`sender`, `senderName`), and it is not harmless for the one that
 * changes where a message goes: a caller who sent `participant_email` instead of `participantEmail`
 * got no participant at all, so the route filed the conversation against the platform and answered
 * 201. The sender saw a message sent to a person; the person was never in it.
 *
 * So a key that is not in these lists is refused by name, with the list in the message, the way
 * backend/lib/postings.js refuses a posting key. Every name below is one a real caller sends today
 * (frontend/js/messages.js posts subject/category/message, adds participantEmail when it starts a
 * conversation with a person, posts threadId/text to reply with replyToId when it quotes, and posts
 * emoji to react) or one the route already accepted before this file existed, kept so the change
 * refuses nothing that used to work.
 */

const THREAD_KEYS = ['category', 'subject', 'message', 'text', 'participantEmail', 'participantId'];
const REPLY_KEYS = ['threadId', 'thread_id', 'text', 'body', 'message', 'replyToId'];
const REACTION_KEYS = ['emoji'];

function refuse(what, unknown, allowed) {
  const named = unknown.map((key) => `"${key}"`).join(', ');
  const err = new Error(
    `${what}: ${unknown.length === 1 ? 'field' : 'fields'} ${named} ${unknown.length === 1 ? 'is' : 'are'} not a field this route reads. `
    + `It reads ${allowed.join(', ')}.`
  );
  err.status = 400;
  return err;
}

function keysOf(body) {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    const err = new Error('A message body must be a JSON object.');
    err.status = 400;
    throw err;
  }
  return body;
}

function check(what, raw, allowed) {
  const body = keysOf(raw);
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw refuse(what, unknown, allowed);
  return body;
}

/** POST /threads: a new conversation, or one more message in the one that already exists. */
function threadBody(raw) {
  const body = check('A conversation', raw, THREAD_KEYS);
  const message = body.message !== undefined && body.message !== null && body.message !== ''
    ? body.message
    : body.text;
  return {
    category: body.category,
    subject: String(body.subject || 'New conversation').slice(0, 255),
    text: message !== undefined && message !== null && message !== '' ? String(message) : '',
    participantEmail: body.participantEmail,
    participantId: body.participantId,
  };
}

/** POST /messages: a reply into a thread that exists, optionally quoting one message in it. */
function replyBody(raw) {
  const body = check('A message', raw, REPLY_KEYS);
  const quote = body.replyToId;
  return {
    threadId: String(body.threadId || body.thread_id || ''),
    text: String(body.text || body.body || body.message || '').trim(),
    replyToId: quote === undefined || quote === null || String(quote) === '' ? null : String(quote),
  };
}

/** POST /messages/:id/reactions: the emoji, or nothing to remove it. */
function reactionBody(raw) {
  const body = check('A reaction', raw, REACTION_KEYS);
  return { emoji: body.emoji === undefined || body.emoji === null ? '' : String(body.emoji) };
}

module.exports = { THREAD_KEYS, REPLY_KEYS, REACTION_KEYS, threadBody, replyBody, reactionBody };
