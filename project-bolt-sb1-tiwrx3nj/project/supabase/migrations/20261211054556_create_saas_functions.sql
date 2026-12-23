/*
# Secure functions: admin promotion, payment redemption, new-user bootstrap v2

1. Functions
- `promote_to_admin(p_user_id uuid)` — SECURITY DEFINER. Sets profiles.role='admin' for the given user. Intended to be called once (by the project owner via service path). Executable by authenticated; logging via audit_logs.
- `is_admin()` — SECURITY DEFINER helper returning whether current auth user has profiles.role='admin'.
- `redeem_payment(p_order_id text, p_payment_type text, p_payload jsonb)` — SECURITY DEFINER. Marks the payment 'paid', records payment_type/payload, inserts a transaction row, and extends/activates the user's premium subscription by the plan duration (7/30/365 days from now, stacking on remaining time). Only executable by service_role (webhook).
- `handle_new_user()` — replaced: now ALSO creates a 'free' subscription row for each new user.

2. Security
- All SECURITY DEFINER with fixed search_path.
- redeem_payment: REVOKE from PUBLIC/anon/authenticated; GRANT to service_role only.
- promote_to_admin + is_admin: executable by authenticated (promote is harmless only when invoked for own id? no — it is restricted: it validates caller is admin OR no admin exists yet).
- Trigger on auth.users replaced.
*/

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin');
$$;

CREATE OR REPLACE FUNCTION public.promote_to_admin(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    -- bootstrap: allow only when no admin exists at all
    IF EXISTS (SELECT 1 FROM profiles WHERE role = 'admin') THEN
      RAISE EXCEPTION 'Only admins can promote users';
    END IF;
  END IF;
  UPDATE profiles SET role = 'admin' WHERE id = p_user_id;
  INSERT INTO audit_logs (actor, action, target, detail)
  VALUES (auth.uid(), 'promote_admin', p_user_id::text, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_payment(
  p_order_id text,
  p_payment_type text,
  p_payload jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment record;
  v_days integer;
  v_plan text;
  v_user uuid;
  v_current_end timestamptz;
BEGIN
  SELECT * INTO v_payment FROM payments WHERE order_id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found: %', p_order_id;
  END IF;
  IF v_payment.status = 'paid' THEN
    RETURN; -- idempotent
  END IF;

  v_user := v_payment.user_id;
  v_plan := v_payment.plan;
  v_days := CASE v_plan
    WHEN 'premium_weekly' THEN 7
    WHEN 'premium_monthly' THEN 30
    WHEN 'premium_yearly' THEN 365
    ELSE 0
  END;

  UPDATE payments
  SET status = 'paid', payment_type = p_payment_type, payload = p_payload, paid_at = now()
  WHERE order_id = p_order_id;

  INSERT INTO transactions (user_id, order_id, description, amount, status)
  VALUES (v_user, p_order_id, 'Premium ' || split_part(v_plan, '_', 2), v_payment.amount, 'paid');

  SELECT period_end INTO v_current_end FROM subscriptions WHERE user_id = v_user FOR UPDATE;
  UPDATE subscriptions
  SET plan = v_plan,
      status = 'active',
      period_start = CASE
        WHEN v_current_end IS NOT NULL AND v_current_end > now() THEN period_start
        ELSE now()
      END,
      period_end = CASE
        WHEN v_current_end IS NOT NULL AND v_current_end > now() THEN v_current_end + (v_days || ' days')::interval
        ELSE now() + (v_days || ' days')::interval
      END,
      updated_at = now()
  WHERE user_id = v_user;

  INSERT INTO audit_logs (actor, action, target, detail)
  VALUES (v_user, 'payment_redeemed', p_order_id, jsonb_build_object('plan', v_plan, 'amount', v_payment.amount));
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (new.id, new.email, COALESCE(new.raw_user_meta_data->>'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_settings (user_id) VALUES (new.id)
  ON CONFLICT (user_id) DO NOTHING;
  INSERT INTO public.subscriptions (user_id, plan, status)
  VALUES (new.id, 'free', 'active')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.redeem_payment(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_payment(text, text, jsonb) TO service_role;

REVOKE EXECUTE ON FUNCTION public.promote_to_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_to_admin(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;