-- =============================================================================
-- Complete Native Webinar Platform, Live Classroom Moderation, Google Drive
-- Auto-Recording, Multi-Channel Auto-Sharing & Per-Webinar Analytics
-- =============================================================================

-- 1) Safely extend webinar_platform enum for native browser WebRTC classroom
ALTER TYPE public.webinar_platform ADD VALUE IF NOT EXISTS 'native';

-- 2) Extend public.webinars with classroom, recording, integrations & analytics
ALTER TABLE public.webinars
  ADD COLUMN IF NOT EXISTS session_mode TEXT NOT NULL DEFAULT 'scheduled'
    CHECK (session_mode IN ('instant', 'scheduled', 'prerecorded')),
  ADD COLUMN IF NOT EXISTS auto_record BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS recording_status TEXT NOT NULL DEFAULT 'idle'
    CHECK (recording_status IN ('idle', 'recording', 'uploading', 'ready', 'failed')),
  ADD COLUMN IF NOT EXISTS recording_drive_file_id TEXT,
  ADD COLUMN IF NOT EXISTS recording_url TEXT,
  ADD COLUMN IF NOT EXISTS recording_uploaded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS auto_share_recording BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_channels JSONB NOT NULL DEFAULT '{"email":true,"whatsapp":true,"telegram":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS recording_share_message TEXT,
  -- Attendee Moderation Settings
  ADD COLUMN IF NOT EXISTS allow_attendee_hand_raise BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_attendee_muted BOOLEAN NOT NULL DEFAULT true,
  -- External Integrations per Webinar
  ADD COLUMN IF NOT EXISTS youtube_url TEXT,
  ADD COLUMN IF NOT EXISTS google_calendar_event_id TEXT,
  ADD COLUMN IF NOT EXISTS google_calendar_link TEXT,
  ADD COLUMN IF NOT EXISTS hubspot_sync_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS slack_notify_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS whatsapp_notices_enabled BOOLEAN NOT NULL DEFAULT true,
  -- Per-Webinar Custom Analytics Toggle (GA4, Meta Pixel & Other Trackers)
  ADD COLUMN IF NOT EXISTS analytics_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ga4_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS meta_pixel_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS custom_tracker_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_tracker_webhook_url TEXT;

CREATE INDEX IF NOT EXISTS idx_webinars_recording_status ON public.webinars (recording_status);
CREATE INDEX IF NOT EXISTS idx_webinars_session_mode ON public.webinars (session_mode);

-- Allow trainers as well as admins & webinar operators to manage webinars
DROP POLICY IF EXISTS "webinars admin all" ON public.webinars;
CREATE POLICY "webinars admin all" ON public.webinars
  FOR ALL
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  );

DROP POLICY IF EXISTS "webinars auth read scoped" ON public.webinars;
CREATE POLICY "webinars auth read scoped" ON public.webinars
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
    OR public.has_role(auth.uid(), 'sales')
    OR status IN ('scheduled', 'live', 'completed')
  );

-- 3) Singleton Global Integrations Config (RLS restricted; refresh token server-only)
CREATE TABLE IF NOT EXISTS public.webinar_global_integrations (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  google_drive_connected BOOLEAN NOT NULL DEFAULT false,
  google_connected_email TEXT,
  google_refresh_token TEXT,
  google_drive_folder_id TEXT,
  google_calendar_enabled BOOLEAN NOT NULL DEFAULT false,
  google_calendar_id TEXT DEFAULT 'primary',
  ga4_measurement_id TEXT,
  meta_pixel_id TEXT,
  custom_tracker_name TEXT,
  slack_enabled BOOLEAN NOT NULL DEFAULT false,
  hubspot_enabled BOOLEAN NOT NULL DEFAULT false,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.webinar_global_integrations (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_webinar_global_integrations_updated_at ON public.webinar_global_integrations;
CREATE TRIGGER trg_webinar_global_integrations_updated_at
  BEFORE UPDATE ON public.webinar_global_integrations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.webinar_global_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "webinar integrations admin select" ON public.webinar_global_integrations;
CREATE POLICY "webinar integrations admin select" ON public.webinar_global_integrations
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'founder')
    OR public.has_role(auth.uid(), 'webinar')
  );

DROP POLICY IF EXISTS "webinar integrations admin update" ON public.webinar_global_integrations;
CREATE POLICY "webinar integrations admin update" ON public.webinar_global_integrations
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'founder')
    OR public.has_role(auth.uid(), 'webinar')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'founder')
    OR public.has_role(auth.uid(), 'webinar')
  );

DROP POLICY IF EXISTS "webinar integrations admin insert" ON public.webinar_global_integrations;
CREATE POLICY "webinar integrations admin insert" ON public.webinar_global_integrations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'founder')
    OR public.has_role(auth.uid(), 'webinar')
  );

-- Strictly prevent client roles (anon/authenticated) from ever reading or writing google_refresh_token
REVOKE SELECT (google_refresh_token), INSERT (google_refresh_token), UPDATE (google_refresh_token)
  ON public.webinar_global_integrations FROM anon, authenticated;

-- Public-safe RPC returning ONLY non-secret tracker IDs when a webinar explicitly enables analytics
CREATE OR REPLACE FUNCTION public.get_webinar_tracker_config(_webinar_id UUID)
RETURNS TABLE (
  analytics_enabled BOOLEAN,
  ga4_enabled BOOLEAN,
  meta_pixel_enabled BOOLEAN,
  custom_tracker_enabled BOOLEAN,
  ga4_measurement_id TEXT,
  meta_pixel_id TEXT,
  custom_tracker_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    w.analytics_enabled,
    w.ga4_enabled,
    w.meta_pixel_enabled,
    w.custom_tracker_enabled,
    CASE WHEN w.analytics_enabled AND w.ga4_enabled THEN g.ga4_measurement_id ELSE NULL END,
    CASE WHEN w.analytics_enabled AND w.meta_pixel_enabled THEN g.meta_pixel_id ELSE NULL END,
    CASE WHEN w.analytics_enabled AND w.custom_tracker_enabled THEN g.custom_tracker_name ELSE NULL END
  FROM public.webinars w
  CROSS JOIN public.webinar_global_integrations g
  WHERE w.id = _webinar_id
    AND g.id = 1
    AND w.status IN ('scheduled', 'live', 'completed');
$$;

GRANT EXECUTE ON FUNCTION public.get_webinar_tracker_config(UUID) TO anon, authenticated;

-- 4) Live Room Participants (Presence, Hand-Raise Queue & Host Mic Moderation)
CREATE TABLE IF NOT EXISTS public.webinar_room_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_id UUID NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  registration_id UUID REFERENCES public.webinar_registrations(id) ON DELETE SET NULL,
  user_id UUID,
  display_name TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('host', 'cohost', 'attendee')),
  hand_raised BOOLEAN NOT NULL DEFAULT false,
  hand_raised_at TIMESTAMPTZ,
  mic_allowed BOOLEAN NOT NULL DEFAULT false,
  is_muted BOOLEAN NOT NULL DEFAULT true,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_wrp_webinar_active ON public.webinar_room_participants (webinar_id, left_at);
CREATE INDEX IF NOT EXISTS idx_wrp_hand_raised ON public.webinar_room_participants (webinar_id, hand_raised) WHERE hand_raised = true;

ALTER TABLE public.webinar_room_participants ENABLE ROW LEVEL SECURITY;

-- Enforce host-only mic permission & role control at DB trigger level
CREATE OR REPLACE FUNCTION public.guard_webinar_participant_moderation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_moderator BOOLEAN;
BEGIN
  is_moderator :=
    current_setting('role', true) = 'service_role'
    OR public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer');

  IF TG_OP = 'INSERT' THEN
    NEW.display_name := left(btrim(COALESCE(NEW.display_name, 'Guest')), 100);
    IF NOT is_moderator THEN
      NEW.role := 'attendee';
      NEW.mic_allowed := false;
      NEW.is_muted := true;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NOT is_moderator THEN
      -- Attendees cannot elevate role or grant themselves mic_allowed
      NEW.role := OLD.role;
      NEW.mic_allowed := OLD.mic_allowed;
      IF NOT OLD.mic_allowed THEN
        NEW.is_muted := true;
      END IF;
    END IF;
    IF NEW.hand_raised AND NOT COALESCE(OLD.hand_raised, false) AND NEW.hand_raised_at IS NULL THEN
      NEW.hand_raised_at := now();
    ELSIF NOT NEW.hand_raised THEN
      NEW.hand_raised_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_wrp_moderation ON public.webinar_room_participants;
CREATE TRIGGER trg_guard_wrp_moderation
  BEFORE INSERT OR UPDATE ON public.webinar_room_participants
  FOR EACH ROW EXECUTE FUNCTION public.guard_webinar_participant_moderation();

DROP POLICY IF EXISTS "wrp moderator all" ON public.webinar_room_participants;
CREATE POLICY "wrp moderator all" ON public.webinar_room_participants
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  );

DROP POLICY IF EXISTS "wrp public read active room" ON public.webinar_room_participants;
CREATE POLICY "wrp public read active room" ON public.webinar_room_participants
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live', 'completed')
    )
  );

DROP POLICY IF EXISTS "wrp public join" ON public.webinar_room_participants;
CREATE POLICY "wrp public join" ON public.webinar_room_participants
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    role = 'attendee'
    AND mic_allowed = false
    AND EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live')
    )
  );

DROP POLICY IF EXISTS "wrp attendee update self" ON public.webinar_room_participants;
CREATE POLICY "wrp attendee update self" ON public.webinar_room_participants
  FOR UPDATE TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live')
    )
    AND (user_id IS NULL OR user_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live')
    )
  );

-- 5) Live Room Messages (Chat & Q&A)
CREATE TABLE IF NOT EXISTS public.webinar_room_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_id UUID NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL DEFAULT 'attendee',
  kind TEXT NOT NULL DEFAULT 'chat' CHECK (kind IN ('chat', 'question')),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  is_answered BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wrm_webinar_created ON public.webinar_room_messages (webinar_id, created_at ASC);

ALTER TABLE public.webinar_room_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wrm moderator all" ON public.webinar_room_messages;
CREATE POLICY "wrm moderator all" ON public.webinar_room_messages
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  );

DROP POLICY IF EXISTS "wrm public read" ON public.webinar_room_messages;
CREATE POLICY "wrm public read" ON public.webinar_room_messages
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live', 'completed')
    )
  );

DROP POLICY IF EXISTS "wrm public post" ON public.webinar_room_messages;
CREATE POLICY "wrm public post" ON public.webinar_room_messages
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.webinars w
      WHERE w.id = webinar_id AND w.status IN ('scheduled', 'live')
    )
  );

-- Enable Supabase Realtime replication for live room tables
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.webinar_room_participants;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.webinar_room_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END$$;

-- 6) Webinar Notification Logs (Strict Idempotency Across Events & Channels)
CREATE TABLE IF NOT EXISTS public.webinar_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webinar_id UUID NOT NULL REFERENCES public.webinars(id) ON DELETE CASCADE,
  registration_id UUID REFERENCES public.webinar_registrations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  channel TEXT NOT NULL,
  recipient TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'skipped')),
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (webinar_id, registration_id, event_type, channel)
);

CREATE INDEX IF NOT EXISTS idx_wnl_webinar ON public.webinar_notification_logs (webinar_id, created_at DESC);

ALTER TABLE public.webinar_notification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wnl admin all" ON public.webinar_notification_logs;
CREATE POLICY "wnl admin all" ON public.webinar_notification_logs
  FOR ALL TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  )
  WITH CHECK (
    public.is_admin(auth.uid())
    OR public.has_role(auth.uid(), 'webinar')
    OR public.has_role(auth.uid(), 'trainer')
  );

-- 7) Decommission legacy Lovable pg_cron URL if present (reminders run securely via VPS/Cron with WEBINAR_CRON_SECRET)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('webinar-reminders');
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END$$;
