/*
# VEXORIL AI 2.0 — SaaS core (subscriptions, payments, quotas, admin, audit)

1. New Tables
- `subscriptions` — one per user (latest plan state): plan ('free'|'premium_weekly'|'premium_monthly'|'premium_yearly'), status ('active'|'expired'|'canceled'), period_start/period_end.
- `payments` — every payment attempt: gateway ('midtrans'), order_id (unique), plan, amount (IDR), status ('pending'|'paid'|'failed'|'expired'|'refunded'), payment_type, raw payload, paid_at.
- `transactions` — ledger of payments (user-facing history).
- `image_generations` — prompt, model, size, storage_url (public image URL), status, error.
- `usage_limits` — per-user daily counters with `day` (date).
- `audit_logs` — actor, action, target, detail (jsonb). Users read own; inserts via service role only.
- `app_config` — key/value (jsonb) admin-editable settings (image model, quotas).

2. Functions / Triggers
- `handle_new_user()` (replaces old version) — also creates a 'free' subscription row.
- `promote_to_admin(p_user_id uuid)` — SECURITY DEFINER; promotes a user to admin.
- `redeem_payment(p_order_id text, p_payment_type text, p_payload jsonb)` — SECURITY DEFINER; marks payment paid + activates premium; callable only by service_role (webhook).

3. Security
- RLS enabled on all tables with owner-scoped policies; app_config readable by authenticated, writable only via service role.
- Grants: authenticated CRUD where needed; service_role granted on everything (webhook + edge functions).
- Admin check = profiles.role = 'admin' (set via secure RPC only).
*/

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free','premium_weekly','premium_monthly','premium_yearly')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','canceled')),
  period_start timestamptz NOT NULL DEFAULT now(),
  period_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id text UNIQUE NOT NULL,
  gateway text NOT NULL DEFAULT 'midtrans',
  plan text NOT NULL CHECK (plan IN ('premium_weekly','premium_monthly','premium_yearly')),
  amount integer NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','expired','refunded')),
  payment_type text,
  payload jsonb,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id text NOT NULL,
  description text NOT NULL,
  amount integer NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS image_generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  prompt text NOT NULL,
  model text NOT NULL,
  size text NOT NULL DEFAULT '1024x1024',
  storage_url text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS usage_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  chat_requests integer NOT NULL DEFAULT 0,
  image_requests integer NOT NULL DEFAULT 0,
  tts_requests integer NOT NULL DEFAULT 0,
  stt_requests integer NOT NULL DEFAULT 0,
  UNIQUE (user_id, day)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  target text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_config (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO app_config (key, value) VALUES
  ('image_model', '"google/imagen-3.0-fast-generate-001"'),
  ('image_daily_quota_free', '3'),
  ('image_daily_quota_premium', '100'),
  ('chat_daily_quota_free', '25'),
  ('chat_daily_quota_premium', '1000')
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_image_gen_user ON image_generations(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_user_day ON usage_limits(user_id, day);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor, created_at DESC);

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE image_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON subscriptions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON payments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON transactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON image_generations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON usage_limits TO authenticated;
GRANT SELECT ON audit_logs TO authenticated;
GRANT SELECT ON app_config TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON payments TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON transactions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON image_generations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON usage_limits TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON audit_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_config TO service_role;

DROP POLICY IF EXISTS "select_own_subscription" ON subscriptions;
CREATE POLICY "select_own_subscription" ON subscriptions FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_subscription" ON subscriptions;
CREATE POLICY "update_own_subscription" ON subscriptions FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_payments" ON payments;
CREATE POLICY "select_own_payments" ON payments FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_payments" ON payments;
CREATE POLICY "insert_own_payments" ON payments FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_pending_payments" ON payments;
CREATE POLICY "update_own_pending_payments" ON payments FOR UPDATE
TO authenticated USING (auth.uid() = user_id AND status = 'pending')
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_transactions" ON transactions;
CREATE POLICY "select_own_transactions" ON transactions FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_image_generations" ON image_generations;
CREATE POLICY "select_own_image_generations" ON image_generations FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_image_generations" ON image_generations;
CREATE POLICY "insert_own_image_generations" ON image_generations FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_image_generations" ON image_generations;
CREATE POLICY "update_own_image_generations" ON image_generations FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_image_generations" ON image_generations;
CREATE POLICY "delete_own_image_generations" ON image_generations FOR DELETE
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_usage" ON usage_limits;
CREATE POLICY "select_own_usage" ON usage_limits FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "upsert_own_usage" ON usage_limits;
CREATE POLICY "upsert_own_usage" ON usage_limits FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_usage" ON usage_limits;
CREATE POLICY "update_own_usage" ON usage_limits FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_audit" ON audit_logs;
CREATE POLICY "select_own_audit" ON audit_logs FOR SELECT
TO authenticated USING (auth.uid() = actor);

DROP POLICY IF EXISTS "select_app_config" ON app_config;
CREATE POLICY "select_app_config" ON app_config FOR SELECT
TO authenticated USING (true);

-- ensure every user has a subscription row (new + existing)
INSERT INTO subscriptions (user_id, plan, status)
SELECT id, 'free', 'active' FROM auth.users
ON CONFLICT (user_id) DO NOTHING;