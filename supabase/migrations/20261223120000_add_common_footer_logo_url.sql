-- Add optional Common MakeMeArtist Footer Logo URL to global_settings
ALTER TABLE public.global_settings
  ADD COLUMN IF NOT EXISTS common_footer_logo_url TEXT;
