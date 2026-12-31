-- Promo texts per store. A promo targets one or more stores; it goes only to
-- that store's customers who agreed to texts (customers.sms_consent) and have
-- not opted out. Sending is wired to a texting provider separately; until then
-- promos are saved as drafts or weekly schedules and promo_sends stays empty.
CREATE TABLE IF NOT EXISTS promos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 1000),
  image_path text,
  image_url text,
  store_ids uuid[] NOT NULL CHECK (cardinality(store_ids) > 0),
  schedule text NOT NULL DEFAULT 'once' CHECK (schedule IN ('once', 'weekly')),
  send_weekday smallint CHECK (send_weekday BETWEEN 0 AND 6),
  send_time text CHECK (send_time ~ '^\d{2}:\d{2}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'paused', 'sent')),
  last_sent_at timestamptz,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS promo_sends (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promo_id uuid NOT NULL REFERENCES promos(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now(),
  recipients integer NOT NULL DEFAULT 0,
  delivered integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  opted_out integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'sending',
  error text
);
CREATE INDEX IF NOT EXISTS promo_sends_promo_idx ON promo_sends (promo_id, sent_at DESC);
CREATE INDEX IF NOT EXISTS customers_store_idx ON customers (store_id);

ALTER TABLE promos ENABLE ROW LEVEL SECURITY;
ALTER TABLE promo_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Owner manage promos" ON promos;
CREATE POLICY "Owner manage promos" ON promos FOR ALL USING (is_owner());
DROP POLICY IF EXISTS "Owner manage promo_sends" ON promo_sends;
CREATE POLICY "Owner manage promo_sends" ON promo_sends FOR ALL USING (is_owner());

-- Promo pictures: public read (picture texts need a public link), owner-only write.
INSERT INTO storage.buckets (id, name, public) VALUES ('promos', 'promos', true)
  ON CONFLICT (id) DO NOTHING;
DROP POLICY IF EXISTS "Read promo images" ON storage.objects;
CREATE POLICY "Read promo images" ON storage.objects FOR SELECT USING (bucket_id = 'promos');
DROP POLICY IF EXISTS "Owner upload promo images" ON storage.objects;
CREATE POLICY "Owner upload promo images" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'promos' AND is_owner());
DROP POLICY IF EXISTS "Owner delete promo images" ON storage.objects;
CREATE POLICY "Owner delete promo images" ON storage.objects FOR DELETE USING (bucket_id = 'promos' AND is_owner());
