-- 037_message_reply_and_reaction.sql
-- A message can answer one message, and a person can put one reaction on it.
--
-- Until now a message was a line in a thread with no pointer to anything: the only reply the
-- panel offered was a reply to the THREAD, written in a bar under it. So "answer that sentence"
-- could not be stored, and a reaction did not exist at all - there was no table, no column and no
-- endpoint anywhere in the product.
--
-- Two things are added here, and they are deliberately different shapes:
--
--   messages.reply_to_id      one pointer, so a message quotes the message it answers. NULL for an
--                             ordinary message. ON DELETE SET NULL: if the quoted message ever goes,
--                             the answer stays and stops quoting, which is what a person reading the
--                             thread expects - the words they wrote are theirs, not the quote's.
--
--   message_reactions         its own table, because a reaction is not a property of the message:
--                             several people react to the same message, and the unique key
--                             (message_id, reactor_id) is the rule that a person has at most ONE
--                             reaction on a message, so changing the emoji replaces it instead of
--                             stacking a second chip. Two people reacting at the same instant cannot
--                             collide: the key is on the pair, not on the emoji.
--
-- emoji is a short string rather than an ENUM: the picker ships six today, and a stored reaction
-- from an older picker must keep rendering instead of failing an insert.

ALTER TABLE messages
  ADD COLUMN reply_to_id BIGINT UNSIGNED NULL AFTER body;

ALTER TABLE messages
  ADD KEY ix_messages_reply (reply_to_id);

ALTER TABLE messages
  ADD CONSTRAINT fk_messages_reply FOREIGN KEY (reply_to_id) REFERENCES messages(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS message_reactions (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  message_id BIGINT UNSIGNED NOT NULL,
  reactor_id BIGINT UNSIGNED NULL,
  emoji      VARCHAR(24)     NOT NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reaction_one_per_person (message_id, reactor_id),
  KEY ix_reactions_message (message_id),
  CONSTRAINT fk_reactions_message FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_reactions_reactor FOREIGN KEY (reactor_id) REFERENCES app_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
