-- Where a course's description came from, as far as the data can prove it.
--
-- 'page'    the text was found on the page the row points at, by a recorded check.
-- 'excerpt' the stored description ends mid-sentence with the truncation marker, so
--           longer source text was cut to the 300 character card length. That proves
--           it was copied from something, not that the something was the page, so it
--           is its own state until a check confirms it.
-- 'summary' the text was measured against the page it points at and is not there.
-- NULL      unknown. A complete sentence with no source keys is not evidence either
--           way, and guessing 'page' would be the same invention this column exists
--           to prevent.
ALTER TABLE courses
  ADD COLUMN description_source VARCHAR(16) NULL AFTER description_full,
  ADD KEY ix_courses_description_source (description_source);
