-- 074_repair_spliced_folder.sql
-- One row's folder name was spliced into itself.
--
-- The Move field held the folder the roadmap was already in, with the caret dropped into the middle
-- of it, so typing "Certifications" into a plan already in Certifications wrote
-- "CertificatCertificationsions" and the account kept it. The field starts empty now, so the splice
-- cannot happen again; this puts back the name the reader meant.
--
-- Targeted on purpose: it matches one exact value and touches nothing else, so it is safe to run on
-- a database that never had the fault, and running it twice changes nothing.
UPDATE user_roadmaps
   SET folder = 'Certifications'
 WHERE folder = 'CertificatCertificationsions';
