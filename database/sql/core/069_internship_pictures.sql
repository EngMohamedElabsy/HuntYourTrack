-- 069: the internship's own picture.
--
-- The harvest stamps the employer's mark onto the internship rows too, and the file then carries an
-- `image` object the internships table cannot hold - the same seam 068 closed for jobs, one table
-- over. Additive and nullable, no backfill: a page that publishes no picture keeps NULL.
ALTER TABLE internships
  ADD COLUMN image TEXT NULL;
