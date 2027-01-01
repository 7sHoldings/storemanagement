-- Fields filled from NRS's loyalty member list (consumer/directory/fetch).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS loyalty_points integer;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS nrs_consumer_id text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS nrs_messaging_optin boolean;
