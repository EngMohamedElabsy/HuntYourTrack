-- Opportunity locations from the 8 Dec 2026 dataset run to 331 characters.
ALTER TABLE internships MODIFY COLUMN location VARCHAR(400) NULL;
