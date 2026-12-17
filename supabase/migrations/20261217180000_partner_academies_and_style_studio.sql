-- =============================================================================
-- Partner Academies, Global Single Common Contact Settings, 10-Course Catalog
-- (with Superprofile checkout links), Client Theme & Style Studio, & Enquiries
-- =============================================================================

-- 1) Global Single-Row Settings (1 common phone/WhatsApp + default Superprofile)
CREATE TABLE IF NOT EXISTS public.global_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  common_phone TEXT NOT NULL DEFAULT '+91 98290 00000',
  common_whatsapp TEXT NOT NULL DEFAULT '+919829000000',
  default_superprofile_url TEXT NOT NULL DEFAULT 'https://superprofile.bio/makemeartist',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.global_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_global_settings_updated_at ON public.global_settings;
CREATE TRIGGER trg_global_settings_updated_at
  BEFORE UPDATE ON public.global_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.global_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "global_settings public read" ON public.global_settings;
CREATE POLICY "global_settings public read" ON public.global_settings
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "global_settings admin write" ON public.global_settings;
CREATE POLICY "global_settings admin write" ON public.global_settings
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  );

-- 2) Partner Academies (Branches + Theme Studio JSONB + Approval Workflow)
CREATE TABLE IF NOT EXISTS public.partner_academies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  city TEXT,
  locality TEXT,
  address TEXT,
  map_url TEXT,
  local_email TEXT,
  logo_url TEXT,
  hero_image_url TEXT,
  founder_image_url TEXT,
  gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  tagline TEXT,
  about_story TEXT,
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  theme_config JSONB NOT NULL DEFAULT '{
    "preset": "royal-gold-obsidian",
    "mode": "dark",
    "primary_color": "#C9A84C",
    "secondary_color": "#1E1B18",
    "accent_color": "#F0D78C",
    "surface_color": "#0F0E0D",
    "text_color": "#F7F3EA",
    "heading_font": "Playfair Display",
    "body_font": "Inter",
    "border_radius": "rounded",
    "section_spacing": "luxury",
    "hero_layout": "split-editorial"
  }'::jsonb,
  course_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  approval_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (approval_status IN ('draft', 'pending_approval', 'approved', 'published')),
  approval_token TEXT UNIQUE NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  client_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_academies_slug ON public.partner_academies (slug);
CREATE INDEX IF NOT EXISTS idx_partner_academies_status ON public.partner_academies (approval_status, is_active);

DROP TRIGGER IF EXISTS trg_partner_academies_updated_at ON public.partner_academies;
CREATE TRIGGER trg_partner_academies_updated_at
  BEFORE UPDATE ON public.partner_academies
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.partner_academies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "partner_academies public read published" ON public.partner_academies;
CREATE POLICY "partner_academies public read published" ON public.partner_academies
  FOR SELECT TO anon, authenticated
  USING (is_active = true AND approval_status IN ('approved', 'published'));

DROP POLICY IF EXISTS "partner_academies admin all" ON public.partner_academies;
CREATE POLICY "partner_academies admin all" ON public.partner_academies
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  );

-- Keep approval_token hidden from anonymous users
REVOKE SELECT (approval_token) ON public.partner_academies FROM anon;

-- Shareable Client Review RPC (allows preview + client sign-off via secret approval_token)
CREATE OR REPLACE FUNCTION public.get_partner_academy_by_review_token(
  _slug TEXT,
  _token TEXT
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT,
  city TEXT,
  locality TEXT,
  address TEXT,
  map_url TEXT,
  local_email TEXT,
  logo_url TEXT,
  hero_image_url TEXT,
  founder_image_url TEXT,
  gallery_images JSONB,
  tagline TEXT,
  about_story TEXT,
  highlights JSONB,
  theme_config JSONB,
  course_overrides JSONB,
  approval_status TEXT,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  client_notes TEXT,
  is_active BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id, p.name, p.slug, p.city, p.locality, p.address, p.map_url, p.local_email,
    p.logo_url, p.hero_image_url, p.founder_image_url, p.gallery_images,
    p.tagline, p.about_story, p.highlights, p.theme_config, p.course_overrides,
    p.approval_status, p.approved_at, p.approved_by, p.client_notes, p.is_active
  FROM public.partner_academies p
  WHERE p.slug = _slug
    AND p.approval_token = _token
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_partner_academy_by_review_token(TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_partner_client_approval(
  _slug TEXT,
  _token TEXT,
  _action TEXT,
  _approved_by TEXT,
  _client_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rec public.partner_academies;
  next_status TEXT;
BEGIN
  SELECT * INTO rec
  FROM public.partner_academies
  WHERE slug = _slug AND approval_token = _token
  LIMIT 1;

  IF rec.id IS NULL THEN
    RAISE EXCEPTION 'Invalid review token or academy slug';
  END IF;

  IF _action = 'approve' THEN
    next_status := 'approved';
  ELSIF _action = 'request_changes' THEN
    next_status := 'pending_approval';
  ELSE
    RAISE EXCEPTION 'Invalid approval action';
  END IF;

  UPDATE public.partner_academies
  SET
    approval_status = next_status,
    approved_at = CASE WHEN _action = 'approve' THEN now() ELSE approved_at END,
    approved_by = COALESCE(NULLIF(btrim(_approved_by), ''), approved_by),
    client_notes = COALESCE(NULLIF(btrim(_client_notes), ''), client_notes)
  WHERE id = rec.id
  RETURNING * INTO rec;

  RETURN jsonb_build_object(
    'ok', true,
    'approval_status', rec.approval_status,
    'approved_at', rec.approved_at,
    'approved_by', rec.approved_by
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_partner_client_approval(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- 3) 10-Course Catalog (5 x 1-Month Pro + 5 x 2-7 Days Short Term)
CREATE TABLE IF NOT EXISTS public.academy_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category_group TEXT NOT NULL CHECK (category_group IN ('1_month_pro', 'short_term')),
  duration_label TEXT NOT NULL,
  short_summary TEXT NOT NULL,
  modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  thumbnail_url TEXT,
  superprofile_url TEXT NOT NULL DEFAULT 'https://superprofile.bio/makemeartist',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_academy_courses_group ON public.academy_courses (category_group, sort_order);

DROP TRIGGER IF EXISTS trg_academy_courses_updated_at ON public.academy_courses;
CREATE TRIGGER trg_academy_courses_updated_at
  BEFORE UPDATE ON public.academy_courses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.academy_courses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "academy_courses public read" ON public.academy_courses;
CREATE POLICY "academy_courses public read" ON public.academy_courses
  FOR SELECT TO anon, authenticated
  USING (is_active = true);

DROP POLICY IF EXISTS "academy_courses admin all" ON public.academy_courses;
CREATE POLICY "academy_courses admin all" ON public.academy_courses
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'white_label')
  );

-- 4) Academy Enquiries (Tied to academy_slug + optional course_id)
CREATE TABLE IF NOT EXISTS public.academy_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academy_slug TEXT NOT NULL,
  course_id UUID REFERENCES public.academy_courses(id) ON DELETE SET NULL,
  course_name TEXT,
  name TEXT NOT NULL,
  mobile TEXT NOT NULL,
  email TEXT,
  city TEXT,
  preferred_mode TEXT DEFAULT 'offline',
  message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_academy_enquiries_slug ON public.academy_enquiries (academy_slug, created_at DESC);

ALTER TABLE public.academy_enquiries ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.validate_academy_enquiry()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.name := btrim(COALESCE(NEW.name, ''));
  NEW.mobile := btrim(COALESCE(NEW.mobile, ''));
  IF length(NEW.name) < 2 OR length(NEW.name) > 120 THEN
    RAISE EXCEPTION 'Please enter a valid full name';
  END IF;
  IF length(NEW.mobile) < 7 OR length(NEW.mobile) > 20 THEN
    RAISE EXCEPTION 'Please enter a valid mobile number';
  END IF;
  IF NEW.email IS NOT NULL THEN
    NEW.email := NULLIF(lower(btrim(NEW.email)), '');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_academy_enquiry ON public.academy_enquiries;
CREATE TRIGGER trg_validate_academy_enquiry
  BEFORE INSERT ON public.academy_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.validate_academy_enquiry();

DROP POLICY IF EXISTS "academy_enquiries public insert" ON public.academy_enquiries;
CREATE POLICY "academy_enquiries public insert" ON public.academy_enquiries
  FOR INSERT TO anon, authenticated
  WITH CHECK (length(btrim(academy_slug)) > 0);

DROP POLICY IF EXISTS "academy_enquiries staff read" ON public.academy_enquiries;
CREATE POLICY "academy_enquiries staff read" ON public.academy_enquiries
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'sales')
    OR public.has_role(auth.uid(), 'white_label')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'academy_admin')
    OR public.has_role(auth.uid(), 'sales')
    OR public.has_role(auth.uid(), 'white_label')
  );

-- 5) Seed the 10 Canonical Courses (5 x 1-Month Pro + 5 x 2-7 Days Short Term)
INSERT INTO public.academy_courses (
  slug, title, category_group, duration_label, short_summary, modules, thumbnail_url, superprofile_url, sort_order
)
VALUES
  (
    'makeup-pro-1-month',
    'Makeup',
    '1_month_pro',
    '1 Month',
    'Comprehensive editorial, HD, airbrush & couture bridal artistry mastery with live model portfolios.',
    '["Color Theory & Skin Undertones", "HD & Airbrush Bridal Artistry", "Editorial, Red-Carpet & Smokey Eyes", "Client Consultation & Portfolio Shoot"]'::jsonb,
    'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    1
  ),
  (
    'hair-pro-1-month',
    'Hair',
    '1_month_pro',
    '1 Month',
    'Salon science, precision cutting, chemical treatments, keratin & couture bridal hair architecture.',
    '["Trichology & Hair Chemistry", "Precision Cuts & Layering", "Balayage, Global Color & Treatments", "Luxury Bridal Updos & Extensions"]'::jsonb,
    'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    2
  ),
  (
    'nail-pro-1-month',
    'Nail',
    '1_month_pro',
    '1 Month',
    'Studio-grade gel, acrylic, polygel sculpting, Russian manicure & 3D luxury nail art mastery.',
    '["Nail Anatomy & Russian E-File Prep", "Soft Gel, Builder & Acrylic Sculpting", "Chrome, Cat-Eye & 3D Couture Art", "Salon Hygiene & Pricing Strategy"]'::jsonb,
    'https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    3
  ),
  (
    'skin-aesthetics-1-month',
    'Skin & Aesthetics',
    '1_month_pro',
    '1 Month',
    'Clinical skin analysis, luxury medi-facials, chemical peels, HydraFacial & non-invasive protocols.',
    '["Skin Physiology & Diagnostics", "Hydra-Dermabrasion & Glow Facials", "Superficial Peels & Pigmentation Care", "Client Regimen & Treatment Planning"]'::jsonb,
    'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    4
  ),
  (
    'aesthetics-cosmetology-1-month',
    'Aesthetics & Cosmetology',
    '1_month_pro',
    '1 Month',
    'Integrated cosmetology covering skin, hair, makeup & aesthetic device workflows for studio founders.',
    '["Clinical Cosmetology Foundations", "Laser, RF & Device Safety", "Holistic Beauty & Trichology Pairing", "Clinic Setup & Consultation Ethics"]'::jsonb,
    'https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    5
  ),
  (
    'self-makeup-short',
    'Self Makeup',
    'short_term',
    '2–7 Days',
    'Everyday luxury glam, 10-minute office glow & personal vanity curation tailored to your face.',
    '["Skin Prep & Shade Matching", "Soft Day Glam to Evening Transitions", "Personal Brush & Kit Editing"]'::jsonb,
    'https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    6
  ),
  (
    'bridal-makeup-short',
    'Bridal Makeup',
    'short_term',
    '2–7 Days',
    'Intensive workshop on long-wear Indian bridal skin finish, drape setting & flash-proof glow.',
    '["Waterproof Base Architecture", "Traditional & Reception Eye Looks", "Dupatta Draping & Jewellery Balance"]'::jsonb,
    'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    7
  ),
  (
    'hair-styling-short',
    'Hair Styling',
    'short_term',
    '2–7 Days',
    'Fast-track mastery in textured waves, Hollywood glam curls, messy buns & floral bridal braids.',
    '["Heat Tool Mastery & Volume Prep", "Textured Buns & Braided Updos", "Real-Time Speed Styling Drills"]'::jsonb,
    'https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    8
  ),
  (
    'nail-extensions-short',
    'Nail Extensions',
    'short_term',
    '2–7 Days',
    'Focused hands-on sprint in gel-X tips, BIAB overlays, apex building & fast salon French finishes.',
    '["Tip Sizing & Cuticle Prep", "Builder Gel & Acrylic Overlay", "Salon French & Gel Polish Mastery"]'::jsonb,
    'https://images.unsplash.com/photo-1632345031435-8727f6897d53?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    9
  ),
  (
    'haircuts-short',
    'Haircuts',
    'short_term',
    '2–7 Days',
    'Precision sectioning, butterfly layers, long bobs, curtain bangs & blow-dry finishing techniques.',
    '["Sectioning Geometry & Elevation", "Butterfly, Layer & Lob Silhouettes", "Signature Salon Blowout Finish"]'::jsonb,
    'https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?auto=format&fit=crop&w=900&q=80',
    'https://superprofile.bio/makemeartist',
    10
  )
ON CONFLICT (slug) DO NOTHING;

-- 6) Seed 6 Benchmark Partner Academies
INSERT INTO public.partner_academies (
  name, slug, city, locality, address, tagline, about_story,
  hero_image_url, founder_image_url, gallery_images, highlights,
  theme_config, approval_status, approved_at, approved_by, is_active
)
VALUES
  (
    'Shades Beauty Academy - Vaishali Nagar',
    'shades-vaishali-nagar',
    'Jaipur',
    'Vaishali Nagar',
    '2nd Floor, Amrapali Circle, Vaishali Nagar, Jaipur, Rajasthan 302021',
    'Atelier of Couture Bridal Artistry & Modern Salon Mastery in West Jaipur.',
    'Our Vaishali Nagar flagship brings international luxury beauty education to West Jaipur with sunlit practice studios, live bridal model days, and direct Make Me Artist certification.',
    'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1594744803329-e58b31de8bf5?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["100% Hands-On Live Model Practice", "International MMA Certification", "Pro Vanity Kit & Placement Guidance", "Small Batch Couture Mentorship"]'::jsonb,
    '{"preset":"editorial-rose-cream","mode":"light","primary_color":"#9E5B68","secondary_color":"#F4E7E4","accent_color":"#C58F5D","surface_color":"#FCF8F5","text_color":"#22181A","heading_font":"Cormorant Garamond","body_font":"Plus Jakarta Sans","border_radius":"rounded","section_spacing":"luxury","hero_layout":"split-editorial"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  ),
  (
    'Shades Beauty Academy - Narayan Vihar',
    'shades-narayan-vihar',
    'Jaipur',
    'Narayan Vihar',
    'Main Gopalpura Bypass Road, Narayan Vihar, Jaipur, Rajasthan 302020',
    'High-Craft Makeup, Hair & Nail Education Built for Emerging Beauty Founders.',
    'Designed for aspiring makeup artists and salon owners across South Jaipur, Shades Narayan Vihar delivers intensive 1-month pro diplomas and fast-track weekend certifications.',
    'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1580618672591-eb180b1a973f?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["Studio Lighting & Portfolio Shoots", "Authorized MMA Partner Curriculum", "Clinical Skin & Hair Labs", "Direct Superprofile Checkout"]'::jsonb,
    '{"preset":"royal-gold-obsidian","mode":"dark","primary_color":"#C9A84C","secondary_color":"#1D1914","accent_color":"#F0D78C","surface_color":"#0D0C0B","text_color":"#F7F3EA","heading_font":"Playfair Display","body_font":"Inter","border_radius":"rounded","section_spacing":"luxury","hero_layout":"split-editorial"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  ),
  (
    'Shades Beauty Academy - Raja Park',
    'shades-raja-park',
    'Jaipur',
    'Raja Park',
    'Fashion Street Lane, Raja Park, Jaipur, Rajasthan 302004',
    'Trend-Forward Hair, Nails & Editorial Bridal Finishing in Central Jaipur.',
    'Located in the creative heart of Raja Park, this campus focuses on high-fashion nail extensions, precision haircuts, and red-carpet bridal styling.',
    'https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1632345031435-8727f6897d53?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["Central Jaipur Campus", "5 Pro & 5 Short-Term Tracks", "Salon Floor Readiness", "1-on-1 Trainer Feedback"]'::jsonb,
    '{"preset":"warm-minimal-ivory","mode":"light","primary_color":"#8C6239","secondary_color":"#EFE7DC","accent_color":"#B88A58","surface_color":"#FAF6F0","text_color":"#1F1A17","heading_font":"Cormorant Garamond","body_font":"Inter","border_radius":"sharp","section_spacing":"spacious","hero_layout":"split-editorial"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  ),
  (
    'Empire Beauty Academy',
    'empire-beauty-academy',
    'Udaipur',
    'Flagship Heritage Studio',
    '100 Feet Road, Shobhagpura, Udaipur, Rajasthan 313001',
    'Noir & Gold Luxury Flagship for Celebrity Bridal Makeup & Clinical Cosmetology.',
    'Empire Beauty Academy sets the gold standard for destination bridal artistry and aesthetic cosmetology with bespoke marble-and-brass training suites.',
    'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1580618672591-eb180b1a973f?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["Flagship Obsidian & Gold Studio", "Celebrity Bridal Portfolio", "Full Cosmetology Device Suite", "Entrepreneur Launchpad"]'::jsonb,
    '{"preset":"royal-gold-obsidian","mode":"dark","primary_color":"#D4AF37","secondary_color":"#1A1815","accent_color":"#F5E096","surface_color":"#0A0A09","text_color":"#F9F5EB","heading_font":"Playfair Display","body_font":"Inter","border_radius":"rounded","section_spacing":"spacious","hero_layout":"full-bleed-luxury"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  ),
  (
    'Lofiel Beauty Academy',
    'lofiel-beauty-academy',
    'Delhi NCR',
    'South Extension',
    'Block E, South Extension Part II, New Delhi 110049',
    'Contemporary Violet Atelier Blending Parisian Skin Aesthetics & Editorial Makeup.',
    'Inspired by modern European ateliers, Lofiel Beauty Academy pairs airy editorial spaces with structured 1-month clinical and high-fashion curricula.',
    'https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1594744803329-e58b31de8bf5?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1512290923902-8a9f81dc236c?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["Editorial Daylight Studio", "Dermatology-Led Skin Modules", "Clean Luxury Product Library", "Placement Across Tier-1 Salons"]'::jsonb,
    '{"preset":"violet-atelier","mode":"light","primary_color":"#6B4E9B","secondary_color":"#EDE7F6","accent_color":"#9B7EDE","surface_color":"#FAF8FD","text_color":"#1D1726","heading_font":"Playfair Display","body_font":"Plus Jakarta Sans","border_radius":"pill","section_spacing":"luxury","hero_layout":"split-editorial"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  ),
  (
    'Zion Academy',
    'zion-academy',
    'Mumbai',
    'Bandra West',
    'Turner Road, Bandra West, Mumbai, Maharashtra 400050',
    'Warm Minimalist Studio Mastering Commercial Hair, Aesthetics & Runway Beauty.',
    'Zion Academy trains next-generation hair directors, skin aestheticians, and editorial makeup artists with calm minimalist precision in Bandra.',
    'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=1400&q=85',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=900&q=80',
    '["https://images.unsplash.com/photo-1595476108010-b4d1f102b1b1?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1632345031435-8727f6897d53?auto=format&fit=crop&w=800&q=80","https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=800&q=80"]'::jsonb,
    '["Minimalist Luxury Atelier", "Runway & Commercial Shoots", "Global Aesthetics Protocols", "Direct Brand Collaborations"]'::jsonb,
    '{"preset":"warm-minimal-ivory","mode":"light","primary_color":"#7D5A44","secondary_color":"#EFE8DF","accent_color":"#B89476","surface_color":"#FBF9F6","text_color":"#231C17","heading_font":"Cormorant Garamond","body_font":"Inter","border_radius":"rounded","section_spacing":"spacious","hero_layout":"centered-atelier"}'::jsonb,
    'published',
    now(),
    'MMA Head Office',
    true
  )
ON CONFLICT (slug) DO NOTHING;
