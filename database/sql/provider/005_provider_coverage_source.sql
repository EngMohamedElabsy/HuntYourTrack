-- 45 providers reach their courses through a platform partner (Coursera partner
-- institutions). The harvest marks them with coverage_source = 'platform-partner'.
ALTER TABLE providers ADD COLUMN coverage_source VARCHAR(40) NULL;
