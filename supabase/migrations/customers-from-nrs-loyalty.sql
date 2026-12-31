-- Loyalty customers per store, collected from the phone numbers NRS reports
-- on loyalty sales (nrs_sync_log -> data.instoredisc.discounted_baskets).
-- One row per store + phone, so each store's promos go to its own customers.
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (phone ~ '^\d{10}$'),
  first_seen date,
  last_seen date,
  visits integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'nrs_loyalty',
  sms_consent boolean NOT NULL DEFAULT false,
  opted_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, phone)
);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manage customers" ON customers;
CREATE POLICY "Owner manage customers" ON customers FOR ALL USING (is_owner());

-- Rebuildable from the sync log at any time; safe to re-run.
CREATE OR REPLACE FUNCTION refresh_customers_from_nrs() RETURNS integer
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH b AS (
    SELECT l.store_id, l.sync_date, x->>'loyaltyuser' AS phone, x->>'basket' AS basket
    FROM nrs_sync_log l,
         jsonb_array_elements(CASE WHEN jsonb_typeof(l.nrs_response->'data'->'instoredisc'->'discounted_baskets') = 'array'
                                   THEN l.nrs_response->'data'->'instoredisc'->'discounted_baskets' ELSE '[]'::jsonb END) x
    WHERE l.status = 'success' AND x->>'loyaltyuser' ~ '^\d{10}$'
  ), agg AS (
    SELECT store_id, phone, min(sync_date) f, max(sync_date) la, count(DISTINCT basket)::int v
    FROM b GROUP BY store_id, phone
  ), up AS (
    INSERT INTO customers (store_id, phone, first_seen, last_seen, visits)
    SELECT store_id, phone, f, la, v FROM agg
    ON CONFLICT (store_id, phone) DO UPDATE
      SET first_seen = LEAST(customers.first_seen, EXCLUDED.first_seen),
          last_seen  = GREATEST(customers.last_seen, EXCLUDED.last_seen),
          visits     = GREATEST(customers.visits, EXCLUDED.visits),
          updated_at = now()
    RETURNING 1
  )
  SELECT count(*)::int FROM up;
$$;
REVOKE ALL ON FUNCTION refresh_customers_from_nrs() FROM public, anon, authenticated;
