/*
# Atomic daily usage bump function

1. New Function
- `bump_usage(p_user_id uuid, p_column text)` — SECURITY DEFINER.
  Inserts (or updates) today's row in `usage_limits`, incrementing the given counter column by 1 and returning the new value.
  Valid columns only: chat_requests, image_requests, tts_requests, stt_requests.

2. Security
- Executable by authenticated only (revoked from PUBLIC/anon).
- Used by edge functions (via service role? no — service_role bypasses RLS but still needs the GRANT, which is included).
*/

CREATE OR REPLACE FUNCTION public.bump_usage(p_user_id uuid, p_column text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new integer;
BEGIN
  IF p_column NOT IN ('chat_requests', 'image_requests', 'tts_requests', 'stt_requests') THEN
    RAISE EXCEPTION 'Invalid usage column';
  END IF;

  INSERT INTO usage_limits (user_id, day, chat_requests, image_requests, tts_requests, stt_requests)
  VALUES (p_user_id, current_date,
    CASE WHEN p_column = 'chat_requests' THEN 1 ELSE 0 END,
    CASE WHEN p_column = 'image_requests' THEN 1 ELSE 0 END,
    CASE WHEN p_column = 'tts_requests' THEN 1 ELSE 0 END,
    CASE WHEN p_column = 'stt_requests' THEN 1 ELSE 0 END)
  ON CONFLICT (user_id, day) DO UPDATE
  SET
    chat_requests = usage_limits.chat_requests + CASE WHEN p_column = 'chat_requests' THEN 1 ELSE 0 END,
    image_requests = usage_limits.image_requests + CASE WHEN p_column = 'image_requests' THEN 1 ELSE 0 END,
    tts_requests = usage_limits.tts_requests + CASE WHEN p_column = 'tts_requests' THEN 1 ELSE 0 END,
    stt_requests = usage_limits.stt_requests + CASE WHEN p_column = 'stt_requests' THEN 1 ELSE 0 END;

  EXECUTE format('SELECT %I FROM usage_limits WHERE user_id = $1 AND day = current_date', p_column)
  INTO v_new USING p_user_id;

  RETURN v_new;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bump_usage(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bump_usage(uuid, text) TO authenticated, service_role;