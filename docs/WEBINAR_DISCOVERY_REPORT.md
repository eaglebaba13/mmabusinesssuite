# Webinar & Live Session Platform — Read-Only Discovery & Feasibility Report

**Audit Date:** 2026-12-14  
**Scope:** Workspace `E:\GitHub\MMA-Migration\mmabusinesssuite`, Supabase `kgyofhcyifrpogdcyugw`, VPS `root@200.234.35.116` (`https://besuite.makemeartist.com`)  
**Mode:** Strict Read-Only Audit (no source, database, container, firewall, or cron modifications performed)

**Classification Legend:**
- `[VERIFIED]` — Directly observed in source files, SQL migrations, or read-only VPS command output during this audit.
- `[HISTORICAL]` — Legacy configuration or prior artifact observed in migrations/history.
- `[ASSUMPTION]` — Engineering estimate or capacity projection pending workload confirmation.
- `[DECISION REQUIRED]` — Product, infrastructure, or budget decision needed before implementation.

---

## 1. Existing Webinar Code, Routes, Migrations & Env Variables

### 1.1 Existing Routes & UI Components `[VERIFIED]`
The codebase already implements a **Webinar Funnel & Lead Attribution** module (registration + CRM sync + external link wrapper), not a live media room:

| Layer | File | Current Capability |
|---|---|---|
| Layout | `src/routes/app.webinars.tsx` | Tabs for `Campaigns` (`/app/webinars`) and `Analytics` (`/app/webinars/analytics`). |
| Campaigns | `src/routes/app.webinars.index.tsx` | Lists webinars, creates campaigns (`Zoom`, `Google Meet`, `YouTube Live`, `MS Teams`, `Other`), copies `/webinar/$slug` registration link, opens external `join_url`, supports CSV import (`ImportButton` `configKey="webinars"` in `src/lib/import-configs.ts`). |
| Campaign Detail | `src/routes/app.webinars.$webinarId.tsx` | KPI cards (`Registrations`, `Attended`, `Converted leads`, `Capacity used`), capacity progress bar, webhook indicator, CSV/PDF export, registrant table with manual `Mark`/`Present` attendance toggle and inline Lead Stage selector linking to `/app/leads/$leadId`. |
| Analytics | `src/routes/app.webinars.analytics.tsx` | Funnel KPIs, 30-day registration vs. attendance line chart, top campaigns bar chart. |
| Public Registration | `src/routes/webinar.$slug.tsx` | Public landing page with UTM capture (`utm_source`, `utm_medium`, `utm_campaign`), live seat count via `webinar_seats_taken` RPC, Zod validation, `ShareButtons`, and `join_url` reveal (`joinOpen` within 30 min before start through `duration_minutes + 30` min). |
| Registration Hook | `src/routes/api/public/webinar-register-hook.ts` | Server POST handler gated by `WEBINAR_CRON_SECRET` (`x-webhook-secret` or `?secret=`) that forwards `webinar.registered` payloads to `webinars.webhook_url`. |
| Reminder Cron API | `src/routes/api/public/webinar-reminders.ts` | Server GET/POST handler gated by `WEBINAR_CRON_SECRET` that dispatches `webinar.reminder.24h` and `webinar.reminder.1h` events to `webinars.webhook_url` and updates reminder timestamps. |
| Auth & Sidebar | `src/lib/auth-context.tsx`, `src/lib/sidebar-visibility.ts` | Dedicated `webinar` app role and `Marketing -> Webinars` sidebar group. |

### 1.2 Existing Database Schema, Triggers & RLS `[VERIFIED]`
Defined across `supabase/migrations/20260422145759_*.sql`, `20260422150415_*.sql`, `20260704160040_*.sql`, and `20260908061617_*.sql`:
- **Enums:** `webinar_status` (`draft`, `scheduled`, `live`, `completed`, `cancelled`), `webinar_platform` (`zoom`, `google_meet`, `youtube`, `teams`, `other`).
- **`public.webinars`:** `id`, `title`, `slug` (unique), `description`, `host_name`, `cover_url`, `platform`, `join_url`, `scheduled_at`, `duration_minutes`, `capacity`, `price`, `status`, `webhook_url`, `reminder_24h_sent_at`, `reminder_1h_sent_at`, `created_by`, `created_at`, `updated_at`.
- **`public.webinar_registrations`:** `id`, `webinar_id` (FK -> `webinars`), `full_name`, `email`, `phone`, `city`, `utm_source`, `utm_medium`, `utm_campaign`, `registered_at`, `attended`, `attended_at`, `lead_id`, `notes`, `reminded_24h_at`, `reminded_1h_at`, `UNIQUE (webinar_id, email)`.
- **Triggers & Functions:**
  - `trg_wr_to_lead` -> `convert_registration_to_lead()` auto-matches or inserts a `public.leads` record (`source = 'webinar'`, `stage = 'new'`).
  - `trg_enforce_capacity` -> `enforce_webinar_capacity()` blocks inserts once `capacity` is reached.
  - `trg_validate_webinar_registration` -> `validate_webinar_registration()` normalizes/validates name, email, phone, city.
  - `webinar_seats_taken(_webinar_id)` RPC granted to `anon, authenticated`.
- **RLS Policies:**
  - `webinars`: admin or `webinar` role full access; public `SELECT` for `scheduled`/`live`/`completed`; scoped authenticated `SELECT` (including `webinar` role).
  - `webinar_registrations`: admin or `webinar` role full access; `sales` role `SELECT`; `anon, authenticated` `INSERT` only when webinar is `scheduled`/`live` and `scheduled_at > now() - interval '2 hours'`.

### 1.3 Existing Bugs / Legacy Gaps Found in Current Funnel `[VERIFIED]`
1. **Registration Hook Auth Mismatch:** `src/routes/webinar.$slug.tsx` calls `fetch("/api/public/webinar-register-hook", ...)` from the browser without `x-webhook-secret`, while `src/routes/api/public/webinar-register-hook.ts` rejects requests lacking `WEBINAR_CRON_SECRET` (`401 Unauthorized`).
2. **Legacy `pg_cron` Target `[HISTORICAL]`:** Migration `20260422150415` scheduled `webinar-reminders` (`*/15 * * * *`) to `https://mmabusinesssuite.lovable.app/api/public/webinar-reminders` without `x-webhook-secret` headers rather than `https://besuite.makemeartist.com/api/public/webinar-reminders`.
3. **Public `join_url` Exposure:** `src/routes/webinar.$slug.tsx` selects `join_url` directly via Supabase client query on the public page, meaning anyone inspecting the network payload can read the meeting link even before registration or outside the join window.

### 1.4 Environment Variables (Names Only) `[VERIFIED]`
- **Local `.env` / `.env.example`:** `SUPABASE_PROJECT_ID`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `MINIO_ENDPOINT`, `MINIO_REGION`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`.
- **Live VPS Container (`erishzzjey9qqopdtmb05ik9`):** All above plus `WEBINAR_CRON_SECRET`, `MINIO_SOCKET_PATH`, `MINIO_ALLOWED_ACCESS_KEY`, `SOURCE_COMMIT`, `COOLIFY_*`, `HOST`, `PORT`, `NODE_OPTIONS`.
- **Missing Env Vars:** No WebRTC/LiveKit/TURN/RTMP/HLS/Egress variables exist yet.

### 1.5 Exists vs. Missing Capability Matrix `[VERIFIED]`
| Capability | Status | Notes |
|---|---|---|
| Campaign CRUD, slug URL, capacity guard, UTM & Lead sync | **Exists** | Backed by `webinars`, `webinar_registrations`, `leads`. |
| 24h / 1h reminder dispatcher & webhook payload | **Exists (needs URL/secret fix)** | `webinar-reminders.ts` exists; `pg_cron` still points to Lovable URL. |
| Native live audio/video/screen-share room | **Missing** | Currently redirects to external Zoom/Meet/YouTube/Teams URLs. |
| Presenter / Co-host / Attendee roles & waiting room | **Missing** | No room tokens, host mute/kick/spotlight, or backstage lobby. |
| Interactive tools (Chat, Q&A, Polls, Hand-raise, Live CTAs) | **Missing** | No tables, Realtime channels, or in-room UI. |
| Server-side recording & MinIO replay vault | **Missing** | No media egress/transcoding pipeline or gated replay player. |
| Automated attendance & watch-time tracking | **Missing** | Currently a manual `Mark` toggle; no join/leave heartbeat or % watched. |

---

## 2. VPS Hardware & Resource Capacity Check (`root@200.234.35.116`) `[VERIFIED]`

### 2.1 Compute, Memory & Disk Snapshot
| Resource | Measured Value | Notes |
|---|---|---|
| **CPU** | 4 vCPUs (`AMD EPYC 9354P`, 1 thread/core) | Uptime 8d 1h 53m; load average **`1.33, 1.53, 1.69`** (~33–42% baseline load). |
| **RAM** | **15 GiB total** (`15.62 GiB` Docker ceiling) | `5.4 Gi` used, `5.3 Gi` free, `5.7 Gi` buff/cache, **`10 Gi` available**. |
| **Swap** | **`0 B`** | No swap configured; OOM pressure directly kills containers. |
| **Disk (`/`, `/data`)** | **193 GB total** (`/dev/sda1`) | `25 GB` used (**13%**), **`169 GB` free**. |

### 2.2 Active Containers & Live Footprint
19 containers are running on `200.234.35.116`. Key workloads:
- `eaglebaba-whatsapp-bridge`: `1.84 GiB` RAM, `3.69%` CPU
- `zrrxmyubwxrhfowlnmfztutk` (`eaglebaba.lwill.in`): `1.334 GiB` RAM, `0.52%` CPU
- `coolify`: `420 MiB` RAM, `0.62%` CPU
- `oxxffcvekc7jz7ozccgtwbtr` (`builder.lwill.in`, `xnail.makemeartist.com`): `176.6 MiB` RAM
- `mma-minio`: `165.4 MiB / 1 GiB` limit (`16.15%` of 1 GiB cap), `0.07%` CPU
- `erishzzjey9qqopdtmb05ik9` (`besuite.makemeartist.com`): `112.9 MiB` RAM
- `eaglebaba-ict-paper`: `91.89 MiB` RAM, `0.25%` CPU
- `e5qk94qyjf77clnvsjbad9vn` (`mis.makemeartist.com`): `24.14 MiB` RAM
- `eiir8v7nnie5o5dieuniaagk` (`sunagriscience.in`): `5.2 MiB` RAM, `6.26%` CPU
- Other services (`coolify-proxy` @ `5.0%` CPU, `coolify-db`, `coolify-redis`, `mma-minio-unix-relay`, `demo.lwill.in`, `api.sunagriscience.in`, Postgres containers).

### 2.3 Reverse Proxy, Firewall & MinIO Storage
- **Reverse Proxy (`coolify-proxy` / Traefik):** Listening on `80/tcp`, `443/tcp`, `443/udp`, `8080/tcp`.
- **Firewall (`ufw` active):** Only `22/tcp`, `80/tcp`, `443/tcp`, `443/udp`, `8000/tcp`, `6001/tcp`, `6002/tcp` are open. **No WebRTC/TURN ports (`7880`, `7881/tcp`, `3478/udp`, `5349/tcp`, UDP media range `50000-60000`) are open.**
- **`mma-minio` Storage:** Mounted at `/var/lib/docker/volumes/mma-minio-data/_data`, currently using **`18 MB`** across 6 buckets (`brand-logos`, `franchisee-docs`, `invoice-sources`, `official-documents`, `product-media`, `roi-claims`). Has `169 GB` underlying host disk free, **but is memory-capped at `1 GiB`**.

---

## 3. Architecture & Risk Assessment

### 3.1 Can `200.234.35.116` Safely Host Self-Hosted WebRTC + Recording?
- **CPU Risk (HIGH) `[VERIFIED]` / `[ASSUMPTION]`:** With only **4 vCPUs** and an existing baseline load of **1.33–1.69** across 19 containers (WhatsApp bridge, Coolify, ERP, MIS, websites), a single **server-side recording compositor** (e.g., LiveKit Egress / headless Chromium + FFmpeg encoding 1080p/720p H.264) typically consumes **2–4 full vCPUs** continuously. Running Egress + SFU media routing on this same 4-vCPU box risks CPU starvation, audio/video jitter, packet loss, and degraded responsiveness for `besuite.makemeartist.com`, `mis.makemeartist.com`, and `eaglebaba.lwill.in`.
- **Memory & OOM Risk (MEDIUM-HIGH) `[VERIFIED]`:** While `10 GiB` RAM is currently available, **Swap is `0 B`**. A headless-browser recording worker (1.5–3 GiB spike) plus SFU buffers could trigger the Linux OOM killer against co-hosted Postgres or WhatsApp containers unless strict container `mem_limit`s are enforced.
- **Network / NAT / Firewall Risk (MEDIUM) `[VERIFIED]`:** Self-hosted WebRTC requires opening TCP `7881`, TURN/TLS `5349` (or `443` muxing), and UDP media ports (typically `50000–60000/udp`) in UFW and bypassing Cloudflare proxy (orange cloud) on the media/TURN subdomain (`live.makemeartist.com` must be DNS-only).
- **MinIO Storage Risk (LOW-MEDIUM) `[VERIFIED]` / `[ASSUMPTION]`:** `169 GB` free disk is sufficient for ~50–100+ hours of 720p/1080p MP4 recordings (~1–2 GB/hour), **provided** recordings have a retention/lifecycle policy and `mma-minio`'s `1 GiB` RAM cap is monitored during large multipart uploads/streaming.

### 3.2 Option Comparison: Full Self-Hosted vs. Phased / Dedicated Media Node

| Dimension | Option A: Full Self-Hosted (LiveKit + Egress on `200.234.35.116`) | Option B: Phased / Hybrid (Native Webinar Shell in `besuite` + Dedicated Media Node or Managed WebRTC) |
|---|---|---|
| **In-App UX** | Full native room, chat, polls, Q&A, CTAs, replay vault. | Identical native UX inside `besuite` (registrants never leave `makemeartist.com`). |
| **Impact on Existing Apps** | **High risk** during live recording (4 vCPU contention, 0B swap). | **Zero impact** on `besuite`, `mis`, `eaglebaba`, and Postgres containers. |
| **Recording Pipeline** | Heavy (FFmpeg/Chromium Egress on same 4 vCPUs). | Safe (offloaded to dedicated 4–8 vCPU media VPS or managed egress, uploaded to `mma-minio` S3). |
| **Time to Ship** | Slower (SFU + TURN + Egress + Firewall + UI all at once). | Fast Phase 1 (Lobby, Waiting Room, Chat/Q&A/Polls/CTAs, Watch-time, MinIO Replay Vault) + clean WebRTC media integration. |
| **Cost** | \$0 extra infra, high operational risk during big webinars. | Small dedicated media VPS (~\$15–30/mo for 4–8 vCPU) OR pay-per-minute managed WebRTC (LiveKit Cloud / Daily / 100ms). |

**CTO Recommendation `[ASSUMPTION]`:**
1. **Do NOT run server-side video transcoding/Egress on `200.234.35.116`** alongside the 19 existing production containers on 4 vCPUs.
2. **Build the native Webinar Platform inside `besuite`** (Lobby/Waiting Room, Role-gated Host/Co-host/Attendee join tokens, Live Chat, Moderated Q&A, Polls, Timed CTA Offer Cards, Heartbeat Watch-Time & Auto-Attendance, and `mma-minio` Replay Vault).
3. **Run the WebRTC media + recording layer either on:**
   - **A dedicated Media VPS** (e.g., 4–8 vCPU dedicated node running LiveKit SFU + Egress + TURN, pushing finished MP4s directly to `mma-minio`), **OR**
   - **Managed WebRTC SFU** (e.g., LiveKit Cloud / 100ms / Daily) for zero packet-loss/NAT maintenance while keeping all branding, registration, CRM, interactive tools, and recordings inside `besuite` + `mma-minio`.
   - *(Note: If webinars are strictly < 30–50 viewers and use client-side/host-browser recording instead of server-side Egress, a lightweight SFU on `200.234.35.116` is feasible short-term with strict Docker memory/CPU limits, but a dedicated media node is strongly preferred for reliability.)*

---

## 4. Decision Checklist Before Any Build Prompt `[DECISION REQUIRED]`

Please confirm these 6 items before we write any schema migrations or UI code:

1. **Max Concurrent Viewers & Speakers:** What is the expected typical and peak concurrent audience per webinar (e.g., 50, 200, 500, 1,000+ viewers), and how many simultaneous cameras/speakers are on stage (1–2 hosts vs. multi-panel)?
2. **Media Infrastructure Choice:** Should WebRTC media + recording run on:
   - (a) A **separate dedicated media VPS** (self-hosted LiveKit + Egress),
   - (b) A **managed WebRTC API** (LiveKit Cloud / 100ms / Daily) embedded inside `besuite`, or
   - (c) **`200.234.35.116` self-hosted** (acceptable only for small sessions if server-side Egress is deferred or host-recorded)?
3. **Interactive Tools Scope for v1:** Which in-room tools are must-have for Phase 1?
   - Live Chat, Moderated Q&A, Live Polls, Hand-Raise / Bring-to-Stage, Timed In-Room CTA Offer Banners (e.g., Franchise / Academy enrollment link), Waiting Room / Lobby.
4. **Recording & Replay Policy:**
   - Do you need automatic cloud MP4 recording stored in `mma-minio`?
   - Should replays be **public**, **registered-attendee only**, or **gated/paid**?
   - What retention period (e.g., 90 days / 1 year) and MinIO disk budget (out of `169 GB` free) should apply?
5. **Authentication & Join Flow:** Should attendees join via a **unique tokenized magic link** (per registration, no password needed, prevents link sharing & tracks exact watch time) or an open slug link?
6. **Existing Funnel Fixes:** Confirm we should also fix the 3 verified bugs in the current funnel (`webinar-register-hook` auth mismatch, `pg_cron` Lovable URL, and hiding `join_url` from public `SELECT`).
