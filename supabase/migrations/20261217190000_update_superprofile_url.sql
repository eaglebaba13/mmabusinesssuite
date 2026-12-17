-- Update default Superprofile URL to https://superprofile.bio/makemeartistt
ALTER TABLE public.global_settings
  ALTER COLUMN default_superprofile_url SET DEFAULT 'https://superprofile.bio/makemeartistt';

ALTER TABLE public.academy_courses
  ALTER COLUMN superprofile_url SET DEFAULT 'https://superprofile.bio/makemeartistt';

UPDATE public.global_settings
SET default_superprofile_url = 'https://superprofile.bio/makemeartistt'
WHERE id = 1
  AND default_superprofile_url = 'https://superprofile.bio/makemeartist';

UPDATE public.academy_courses
SET superprofile_url = 'https://superprofile.bio/makemeartistt'
WHERE superprofile_url = 'https://superprofile.bio/makemeartist';
