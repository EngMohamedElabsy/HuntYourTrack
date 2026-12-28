-- 054_thread_peer_category.sql
-- A conversation between two people, neither of whom is the platform.
--
-- Until now every thread was one of five kinds, and all five describe a conversation with support:
-- a student writing to the platform, an employer writing to the platform, a provider writing to the
-- platform, a student writing to an employer, and the platform answering. A student who opens a
-- classmate's page and presses Message is none of those, and filing that thread as 'student_admin'
-- would put a row in message_threads that says something the conversation is not: the admin reading
-- the queue would see a support thread with two students in it and no report behind it.
--
-- So the enum grows one value. Nothing else changes: routed_to keeps its own default ('admin'), so
-- a peer conversation stays visible to the same moderation surface as every other one, and the
-- pair_key rule (033/034) already makes one conversation per pair of accounts whatever the
-- category says.
--
-- The order of the values is the order the enum already had, with the new one last, so every
-- existing row keeps the number it was stored with.

ALTER TABLE message_threads
  MODIFY COLUMN category
    ENUM('student_employer','student_admin','employer_admin','provider_admin','support','student_peer')
    NOT NULL;
