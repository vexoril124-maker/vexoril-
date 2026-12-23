/*
# AI Image Editor — table + private storage bucket

1. New Table
- `image_edits` — history of image edit operations:
  user_id (owner), operation ('ai_edit'|'remove_bg'|'remove_object'|'enhance'|'upscale'),
  input_path (storage path of uploaded original), output_path (storage path of edited result),
  prompt (for ai_edit), status ('pending'|'done'|'failed'), error, provider, created_at.

2. Storage
- Private bucket `image-edits`. Objects stored at `{user_id}/{uuid}.png`.
- Policies: authenticated users may upload/list/read/delete ONLY inside their own folder prefix.

3. Security
- RLS enabled on image_edits, owner-scoped CRUD policies.
- Grants to authenticated (select/insert/update/delete) and service_role (edge functions).
- Storage is private: images only reachable via signed URLs created by the owner.
*/

CREATE TABLE IF NOT EXISTS image_edits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  operation text NOT NULL CHECK (operation IN ('ai_edit','remove_bg','remove_object','enhance','upscale')),
  input_path text NOT NULL,
  output_path text,
  prompt text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed')),
  error text,
  provider text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_image_edits_user ON image_edits(user_id, created_at DESC);

ALTER TABLE image_edits ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON image_edits TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON image_edits TO service_role;

DROP POLICY IF EXISTS "select_own_image_edits" ON image_edits;
CREATE POLICY "select_own_image_edits" ON image_edits FOR SELECT
TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_image_edits" ON image_edits;
CREATE POLICY "insert_own_image_edits" ON image_edits FOR INSERT
TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_image_edits" ON image_edits;
CREATE POLICY "update_own_image_edits" ON image_edits FOR UPDATE
TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_image_edits" ON image_edits;
CREATE POLICY "delete_own_image_edits" ON image_edits FOR DELETE
TO authenticated USING (auth.uid() = user_id);

-- Private storage bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('image-edits', 'image-edits', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "vexoril_image_edits_upload" ON storage.objects;
CREATE POLICY "vexoril_image_edits_upload" ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'image-edits' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "vexoril_image_edits_read" ON storage.objects;
CREATE POLICY "vexoril_image_edits_read" ON storage.objects FOR SELECT
TO authenticated
USING (bucket_id = 'image-edits' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "vexoril_image_edits_delete" ON storage.objects;
CREATE POLICY "vexoril_image_edits_delete" ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'image-edits' AND (storage.foldername(name))[1] = auth.uid()::text);