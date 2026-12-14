# Webinar Hooks, Messaging Channels & Recording/Sharing Audit

**Audit Date:** 2026-12-14  
**Scope:** Workspace `E:\GitHub\MMA-Migration\mmabusinesssuite`, Supabase `kgyofhcyifrpogdcyugw`, VPS `root@200.234.35.116` (`https://besuite.makemeartist.com`)  
**Mode:** Strict Read-Only Audit (no source, database, container, cron, or firewall changes made)

**Classification Legend:**
- `[VERIFIED]` — Directly observed in source files, SQL migrations, `package.json`, or read-only VPS inspection.
- `[HISTORICAL]` — Legacy configuration observed in prior migrations.
- `[ASSUMPTION]` — Engineering estimate/proposal pending implementation decisions.
- `[DECISION REQUIRED]` — Choice needed from product/tech owner before implementation.

---

## 1. Existing Webinar Hooks & Reminder Jobs `[VERIFIED]`

### 1.1 `POST /api/public/webinar-register-hook`
- **File:** `src/routes/api/public/webinar-register-hook.ts`
- **Auth:** Requires `WEBINAR_CRON_SECRET` via `x-webhook-secret` header or `?secret=` query param (`timingSafeEqual` check, returns `401 Unauthorized` if missing/invalid).
- **Request Payload:** `{ "registration_id": "<uuid>" }` (validated with Zod).
- **Behavior:** Queries `webinar_registrations` joined with `webinars` using `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`. If `webinars.webhook_url` is set, POSTs:
  ```json
  {
    "event": "webinar.registered",
    "webinar": { "id", "title", "scheduled_at", "join_url", "host_name" },
    "registrant": { "full_name", "email", "phone", "city", "registered_at" }
  }
  ```
- **Response:** `200 { "ok": true }` or `200 { "skipped": true }` if `webhook_url` is empty; swallows outbound webhook errors.
- **Verified Bug (`src/routes/webinar.$slug.tsx` lines 88–92):** The public registration page calls `fetch("/api/public/webinar-register-hook", ...)` from the browser **without** `x-webhook-secret`, so every public registration hook call fails with `401 Unauthorized`.

### 1.2 `GET | POST /api/public/webinar-reminders`
- **File:** `src/routes/api/public/webinar-reminders.ts`
- **Auth:** Requires `WEBINAR_CRON_SECRET` via `x-webhook-secret` header or `?secret=` query param.
- **Behavior:** Queries `public.webinars` with `status IN ('scheduled', 'live')` and `scheduled_at` within `[now, now + 25h]`.
  - Dispatches `webinar.reminder.24h` when `minsUntil <= 1470 && minsUntil > 60 && !reminder_24h_sent_at`.
  - Dispatches `webinar.reminder.1h` when `minsUntil <= 60 && minsUntil > 0 && !reminder_1h_sent_at`.
  - Filters `webinar_registrations` where `reminded_24h_at` / `reminded_1h_at` is `NULL`, POSTs recipient batch `{ event, webinar, recipients: [{ full_name, email, phone }] }` to `webinars.webhook_url`, and stamps `reminded_24h_at` / `reminded_1h_at` and `reminder_24h_sent_at` / `reminder_1h_sent_at`.
- **Response:** `200 { "dispatched": <number>, "results": [{ "webinar_id", "kind", "ok" }] }`.
- **Verified Legacy Mismatch `[HISTORICAL]`:**
  - Migration `supabase/migrations/20260422150415_edc93160-b828-4f04-9374-f9b628ffc509.sql` (lines 61–71) scheduled Supabase `pg_cron` (`webinar-reminders`, `*/15 * * * *`) to call `https://mmabusinesssuite.lovable.app/api/public/webinar-reminders` **without** `x-webhook-secret`.
  - VPS host `crontab -l` has **no** webinar reminder cron job.

### 1.3 Database Triggers & UI Wiring
- **Tables & Columns:**
  - `public.webinars`: `id`, `title`, `slug`, `platform`, `join_url`, `webhook_url`, `scheduled_at`, `duration_minutes`, `capacity`, `status`, `reminder_24h_sent_at`, `reminder_1h_sent_at`.
  - `public.webinar_registrations`: `id`, `webinar_id`, `full_name`, `email`, `phone`, `city`, `attended`, `attended_at`, `lead_id`, `reminded_24h_at`, `reminded_1h_at`.
- **Triggers:** `trg_wr_to_lead` (`convert_registration_to_lead`), `trg_enforce_capacity` (`enforce_webinar_capacity`), `trg_validate_webinar_registration` (`validate_webinar_registration`).
- **UI:** `src/routes/app.webinars.index.tsx` exposes `webhook_url` in the Create Webinar modal; `src/routes/app.webinars.$webinarId.tsx` displays the active webhook notice (`lines 164–168`), manual `Mark`/`Present` attendance toggle (`lines 210–217`), and CSV/PDF export.

---

## 2. Existing Email, WhatsApp, Telegram & Notification Integrations `[VERIFIED]`

| Channel | In `mmabusinesssuite` (`besuite`) | On VPS `200.234.35.116` (Other Containers) | Status |
|---|---|---|---|
| **Email** | No SMTP/Resend/SendGrid/Nodemailer package or env vars. Only client-side `mailto:` links in `ShareButtons.tsx` (`line 68`) and `app.pos.orders.$orderId.tsx` (`line 369`). | `coolify` (`ROOT_USER_EMAIL`) and `builder.lwill.in` (`LWILL_BOOTSTRAP_ADMIN_EMAIL`) only; no mail relay container running. | **No outbound sender wired** |
| **WhatsApp** | No server-side WhatsApp API sender. Only client-side `https://wa.me/?text=...` links in `ShareButtons.tsx` (`line 40`) & `app.pos.orders.$orderId.tsx` (`lines 358–360`), plus `app_settings.whatsapp_number` (`20260422161330_*.sql`). | `eaglebaba-whatsapp-bridge` container is running (`10.0.0.1:3105`, `127.0.0.1:3105`) with Puppeteer; sibling `eaglebaba-ict-paper` & `eaglebaba.lwill.in` have `WHATSAPP_GROUP_WEBHOOK_URL` / `WHATSAPP_GROUP_JID` env vars. | **No MMA sender wired** *(sibling EagleBaba bridge exists on VPS)* |
| **Telegram** | Zero Telegram bot code, packages, or env vars in `src/`, `supabase/`, or `erishzzjey9qqopdtmb05ik9` container. | Sibling containers `eaglebaba-ict-paper` & `eaglebaba.lwill.in` have `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_CHAT_IDS`, `TELEGRAM_ENABLED` env vars. | **No MMA sender wired** |
| **In-App `notifications`** | `public.notifications` table exists in `supabase/migrations/20260422114750_*.sql` (RLS `auth.uid() = user_id`), but is unused across `src/` routes/components. | N/A | **Table exists, unused** |

---

## 3. Google Drive & Session Recording Readiness `[VERIFIED]` / `[ASSUMPTION]`

### 3.1 Google Drive Readiness `[VERIFIED]`
- **Packages:** `package.json` has `@aws-sdk/client-s3` (for `mma-minio`), `jspdf`, `docx`, `xlsx`, etc., **but zero Google Drive SDKs** (`googleapis`, `google-auth-library`).
- **Env Variables:** Neither local `.env*` nor live Coolify container `erishzzjey9qqopdtmb05ik9` has any `GOOGLE_*` or `GDRIVE_*` credentials (no Service Account JSON, no OAuth Client ID/Secret/Refresh Token, no target Folder ID).

### 3.2 Recording & Sharing UI Plug-in Points `[VERIFIED]`
- **`src/routes/app.webinars.$webinarId.tsx`:**
  - **Header action bar (`lines 141–148`):** Currently has `Copy reg link` and `Join`. Ideal place for **Recording Status Badge (`Auto-REC ON`)**, **Open / Copy Recording Link** button, and **Share Recording to Students** button (with Auto-Send toggle).
  - **Registrants table (`lines 181–246`):** Already has `full_name`, `email`, `phone`, `attended`, and `lead_id` — provides the exact recipient list (filtered by All Registrants vs. Attended Only vs. Absent/Replay) and can display per-student delivery status badges (`Email / WA / TG`).
- **`src/routes/webinar.$slug.tsx`:**
  - **Completed state (`lines 199–203`):** Currently shows *"This webinar has ended — Registration is closed."* Ideal plug-in point to render a **Watch Recording** CTA when a webinar has a published recording link.

---

## 4. Safe Implementation Plan Proposal (No Edits Yet) `[ASSUMPTION]` / `[DECISION REQUIRED]`

### Phase A: Database Schema & Security Foundation (Small, Reversible Migration)
1. Add columns to `public.webinars`:
   - `auto_record BOOLEAN NOT NULL DEFAULT true`
   - `recording_status TEXT NOT NULL DEFAULT 'idle'` (`idle | recording | uploading | ready | failed`)
   - `recording_drive_file_id TEXT`, `recording_url TEXT`, `recording_uploaded_at TIMESTAMPTZ`
   - `auto_share_recording BOOLEAN NOT NULL DEFAULT false`
   - `share_channels JSONB NOT NULL DEFAULT '{"email":true,"whatsapp":true,"telegram":true}'::jsonb`
2. Create `public.webinar_recording_deliveries` table (`id`, `webinar_id`, `registration_id`, `channel` (`email|whatsapp|telegram`), `recipient`, `status` (`queued|sent|failed|skipped`), `provider_message_id`, `error_message`, `sent_at`, `UNIQUE (webinar_id, registration_id, channel)`) for strict **idempotency** and audit logs.
3. Fix `webinar-register-hook` auth mismatch & update `pg_cron` URL from `mmabusinesssuite.lovable.app` to `besuite.makemeartist.com` (once approved).

### Phase B: Auto-ON Recording & Google Drive Upload Pipeline
1. **Auto-ON Recording State:** When a live session starts (`status -> 'live'`) and `auto_record = true`, automatically start media capture (either browser/host `MediaRecorder` chunked upload to server/MinIO staging, or WebRTC Egress worker) and transition `recording_status` to `'recording'`.
2. **Google Drive Uploader (Server Route):** Add a server-side endpoint using Google Drive API v3 (Service Account or OAuth2 Refresh Token stored in Coolify env vars) to stream the finalized MP4 from staging into the designated Google Drive folder, set link-sharing permissions (`anyone with link` or domain-restricted, per decision), and store `recording_drive_file_id` + `recording_url` + `recording_status = 'ready'`.

### Phase C: Post-Class Recording Link & Multi-Channel Student Sharing
1. **Channel Adapters (Server-Side):**
   - **Email:** Wire transactional email provider (e.g., Resend / SMTP via `RESEND_API_KEY` or `SMTP_*`).
   - **WhatsApp:** Either connect `besuite` to an approved MMA WhatsApp Business API / webhook or explicitly authorize & bridge to `eaglebaba-whatsapp-bridge` (note: WhatsApp Business templates vs. unofficial bridge risk).
   - **Telegram:** Wire Telegram Bot API (`TELEGRAM_BOT_TOKEN`) for student group/channel broadcast or student `telegram_chat_id` DM delivery.
2. **UI Controls in `app.webinars.$webinarId.tsx`:**
   - **Recording Link Button:** Visible once `recording_status === 'ready'` (Open Drive Link + Copy Link).
   - **Share to Students Button + Auto-Send Toggle:**
     - **Auto-Send ON:** Automatically triggers `/api/webinars/$webinarId/share-recording` as soon as Google Drive upload finishes (`recording_status -> 'ready'`).
     - **Manual Share Dialog:** Allows selecting audience (`All Registrants` / `Attended` / `Missed`), toggling `Email`, `WhatsApp`, and `Telegram`, previewing the message + Drive link, and viewing per-student idempotent delivery logs.

### Decisions Required Before Writing Code `[DECISION REQUIRED]`
1. **Google Drive Auth Mode:** Service Account (shared folder in Google Workspace) vs. OAuth2 Refresh Token (personal/company Gmail Drive)?
2. **Outbound Channel Credentials:**
   - Which **Email** provider/SMTP will MMA use (`Resend`, `Postmark`, `Zoho/Gmail SMTP`)?
   - For **WhatsApp**, should MMA use an official WhatsApp Cloud API / webhook, or reuse `eaglebaba-whatsapp-bridge` on `200.234.35.116`?
   - For **Telegram**, should recordings be posted to a dedicated MMA Student Telegram Channel/Group (via `TELEGRAM_BOT_TOKEN` + `chat_id`), or individual student DMs (which requires collecting student Telegram handles/chat IDs)?
3. **Recording Capture Source:** Host browser `MediaRecorder` capture vs. server-side WebRTC Egress?
