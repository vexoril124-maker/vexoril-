/*
# Image Studio — switch text-to-image model to Replicate flux-schnell

1. Data change
- `app_config.image_model` updated from the invalid OpenRouter/Google Imagen ID to the
  official Replicate model `black-forest-labs/flux-schnell`.

2. Notes
- No schema changes. The generate-image edge function reads this key at request time.
- Existing rows in image_generations are untouched.
*/

UPDATE app_config
SET value = '"black-forest-labs/flux-schnell"'::jsonb, updated_at = now()
WHERE key = 'image_model';