/*
# Auto-create profile and settings for new users

1. New Function
- `public.handle_new_user()` — SECURITY DEFINER trigger function that runs when a new auth user is created.
  It inserts a matching `profiles` row (id, email, full_name from signup metadata) and a default `user_settings` row.

2. New Trigger
- `on_auth_user_created` on auth.users AFTER INSERT, calling the function above.

3. Security
- Function is SECURITY DEFINER with a fixed search_path.
- EXECUTE revoked from PUBLIC and anon (only the trigger invokes it).
- profiles UPDATE privilege restricted to (full_name, avatar_url) so users can never change their `role` column.
- user_settings UPDATE restricted to (theme, preferred_model, language).
*/

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (new.id, new.email, COALESCE(new.raw_user_meta_data->>'full_name', ''));
  INSERT INTO public.user_settings (user_id) VALUES (new.id);
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;

GRANT SELECT ON profiles TO authenticated;
GRANT UPDATE (full_name, avatar_url) ON profiles TO authenticated;
GRANT UPDATE (theme, preferred_model, language) ON user_settings TO authenticated;