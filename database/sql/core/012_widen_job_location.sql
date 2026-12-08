-- Job locations from the ATS feeds run long: Anduril sends 331 characters listing every city it
-- will hire into ("Atlanta, Georgia, United States; Boston, ..."). jobs.location was VARCHAR(300),
-- and the seed inserts jobs in one batch, so a single over-long value lost the whole jobs step with
-- ER_DATA_TOO_LONG (22001). internships.location was widened for the same reason in 003.
--
-- The collector also clips a location at 1,000 characters (MAX_LOCATION_CHARS in
-- scripts/ingestion/ats-jobs-ingestion.js) so a feed sending an unreasonable string cannot reach
-- the column at all; the width here is what makes an ordinary multi-city string fit.
ALTER TABLE jobs MODIFY COLUMN location VARCHAR(1000) NULL;
