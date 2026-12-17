# Project Status & Work Register
**Make Me Artist (`mmabusinesssuite`)**  
**Classification:** Operational Security & Architecture Standard  
**Last Updated:** December 17, 2026  
**Audited & Approved by:** Principal Software Architect / CTO

---

## 1. Executive Summary & Production Topology

| Component | Identifier / Endpoint | Status |
|---|---|---|
| **Production Domain** | `https://besuite.makemeartist.com` & `https://webinar.makemeartist.com` | Live (Coolify Reverse Proxy / Traefik v3.6) |
| **Production VPS** | `root@200.234.35.116` | Active (Host Storage: `/data/coolify/`) |
| **App Container** | `erishzzjey9qqopdtmb05ik9` | Port 3000 internal / TLS via Cloudflare |
| **Supabase Cluster** | `kgyofhcyifrpogdcyugw` | Live Production (`ap-southeast-1`) |
| **Database Pooler** | `aws-0-ap-southeast-1.pooler.supabase.com:5432` | Connected & Verified |
| **Target Git Branch** | `main` (`origin/main`) | Tracking |

---

## 2. Status Register

### DONE (Phase 1 & Phase 2 Verified Deliverables)

- [VERIFIED] **Phase 1: Forensic Audit Report (`docs/FORENSIC_AUDIT_REPORT.md`)**:
  - Re-verified historical audit findings: `employees`, `employee_attendance`, `leave_requests`, `payroll_runs`, `payroll_items`, and `departments` all confirmed at **0 rows**.
  - Verified active business rows: 480 `sales_orders`, 480 `sale_payments`, 652 `sales_order_items`, 477 `invoices`, 55 `roi_claims`, 72 `roi_payouts`, 20 `franchisees`, 25 `franchisee_credentials`, 63 `user_roles`, 31 `products`.
  - Audited 81 public tables, 210 RLS policies, 43 functions, 77 triggers.

- [VERIFIED] **Automated VPS Database Backup (`/root/backup-supabase.sh`)**:
  - Deployed `/root/backup-supabase.sh` (mode `0700`, owner `root:root`).
  - Isolated credentials in `/root/.supabase_backup.env` (mode `0600`, zero exposure to git/web).
  - Configured automated cron schedule: `0 2 * * * /root/backup-supabase.sh >> /var/log/supabase-backup.log 2>&1`.
  - Executed test backup: archive created at `/data/coolify/backups/supabase_backup_20261123_144327Z.sql.gz` (313,607 bytes / ~307 KB compressed).
  - Automated 30-day retention pruning configured (`find ... -mtime +30 -delete`).
  - Complete disaster recovery & restoration runbook authored at `docs/BACKUP_AND_RECOVERY.md`.

- [VERIFIED] **Database Foreign Key Integrity & Performance Indexes (`supabase/migrations/20261123145000_phase2_fk_indexes.sql`)**:
  - `employees_user_id_fkey`: `public.employees.user_id` -> `auth.users(id)` (`ON DELETE SET NULL`) applied & verified.
  - `employees_reporting_to_fkey`: `public.employees.reporting_to` -> `public.employees(id)` (`ON DELETE SET NULL`) applied & verified.
  - `departments_head_employee_id_fkey`: `public.departments.head_employee_id` -> `public.employees(id)` (`ON DELETE SET NULL`) applied & verified.
  - Performance indexes verified: `idx_state_franchises_user_id`, `idx_franchisee_documents_uploaded_by`, and `idx_social_lead_events_lead_id`.

- [VERIFIED] **HR PII Protection & Projection Segregation (`src/routes/app.hr.employees.tsx`)**:
  - Eliminated raw `select("*")` over-permissive network exposure. Replaced with explicit non-sensitive operational projection.
  - Isolated sensitive identity/banking fields (`pan`, `aadhar`, `bank_account`, `bank_ifsc`) to single-record, on-demand queries.
  - Enforced role check (`hr`, `super_admin`, `founder`) before exposing KYC/banking details.
  - Implemented client-side masking utilities (`maskIdentity`) and confidential password-style inputs.
  - Comprehensive security documentation published at `docs/SECURITY_AUDIT.md`.

- [VERIFIED] **React Hook Rules Compliance**:
  - Fixed conditional `React.useState` in `src/routes/invoice.$token.tsx` (moved above early return).
  - Fixed hook-in-lowercase-component in `src/routes/app.academy.batches.$batchId.tsx` (extracted `BatchErrorComponent`).

- [VERIFIED] **Franchise Territory / Outlet Allotment & ROI Territory Accuracy (`supabase/migrations/20261123151500_franchise_territories_multi_allotment.sql` & `supabase/migrations/20261123211500_enhance_territory_governance.sql`)**:
  - Operational Ownership Model: added `ownership_type` (`DIRECT_COMPANY` vs `FRANCHISE`) to `territories` and `salon_branches`.
  - Multi-Territory Junction Table: created `public.franchisee_territories` with unique constraint `(franchisee_id, territory_id)`, foreign keys, cascade rules, and query indexes.
  - Strict `super_admin` & `founder` Governance: created and enhanced PostgreSQL RPC `manage_franchisee_territory` with `public.has_role(auth.uid(), 'super_admin'::app_role) OR public.has_role(auth.uid(), 'founder'::app_role)` authorization, inline territory creation, territory switching with `p_old_territory_id`, and automated `audit_logs` entries.
  - Account Role Synchronization: verified and granted `super_admin` role to `shivansh1323@gmail.com` in addition to `lwillshivansh@gmail.com`.
  - Row Level Security (RLS): enforced `SELECT` for authenticated users; `INSERT`/`UPDATE`/`DELETE` strictly locked to `super_admin` and `founder`.
  - Data Integrity & Historical Snapshot Repair:
    - Mayur Deepak Gandhi (`2c469d4d-45cb-421a-bcea-24165f782d1a`): unlinked central company warehouse (`fb6df109-a8a8-4b89-9aab-4fbc28fe3d5c` / Udaipur), allotted primary territory **Pune, Maharashtra**, and repaired historical ROI claim snapshots from Udaipur to Pune.
    - Mohammad Wakeel (`f40bd753-5a21-4b6a-a55f-0073ccf786fc`): allotted primary territory **Jhotwara, Jaipur, Rajasthan**.
    - All remaining franchisees backfilled into `franchisee_territories`.
  - Service & Engine Resolution: updated `resolveTerritoryContext` in `src/lib/roi-claim-service.ts` and `src/lib/roi-claim.ts` to prioritize primary junction allotments and permanently eliminate fallback to central company warehouse (Udaipur HQ) for franchise partners.
  - Prominent UI Mount & Territory Management:
    - `src/components/app/FranchiseeEditDialog.tsx`: Renamed Tab 1 to `Partner & Territory`, mounted `<TerritoryManager>` directly inside the default `Partner` tab so territory allotment is visible immediately upon opening Edit Profile.
    - `src/components/app/franchise/TerritoryAndProductPct.tsx`: Added row-level inline **Change / Edit** action, inline new city creation, primary toggle, and delete with confirmation. View-only mode with clear notice for non-executives.
    - `src/routes/app.franchisees.$franchiseeId.tsx`: Mounted Edit profile button, `<FranchiseeEditDialog>`, and `<TerritoryManager>` on franchisee detail profile page.
    - `src/routes/app.franchisees.tsx`: Added territory badges on cards (Primary territory, area, multi-territory count, operational ownership tag).
  - TypeScript Compilation: `npm run typecheck` passed with 0 errors.

- [VERIFIED] **Native Webinar Platform, Live Classroom, Google Drive Auto-Recording & Integrations (`supabase/migrations/20261214193000_complete_webinar_platform_and_integrations.sql`)**:
  - **Database Schema & Governance**: Extended `webinar_platform` enum with `'native'`; extended `webinars` with `session_mode`, `auto_record`, `recording_status`, `recording_drive_file_id`, `recording_url`, `recording_uploaded_at`, `auto_share_recording`, `share_channels`, `allow_attendee_hand_raise`, `default_attendee_muted`, `youtube_url`, `google_calendar_*`, `hubspot_sync_enabled`, `slack_notify_enabled`, `whatsapp_notices_enabled`, and per-webinar custom analytics toggles (`analytics_enabled`, `ga4_enabled`, `meta_pixel_enabled`, `custom_tracker_*`). Created singleton `webinar_global_integrations` (with `google_refresh_token` column revoked from `anon`/`authenticated`), `webinar_room_participants` (DB trigger-enforced host mic control), `webinar_room_messages`, and `webinar_notification_logs` (idempotent event/channel log). Added `webinar_room_participants` and `webinar_room_messages` to `supabase_realtime`.
  - **Host-Aware `webinar.makemeartist.com` Routing**: Updated `src/routes/index.tsx`, `src/routes/$slug.index.tsx`, `src/routes/$slug.room.tsx`, `src/routes/webinar.$slug.index.tsx`, `src/routes/webinar.$slug.room.tsx`, and `src/routes/app.webinars.index.tsx` so `webinar.makemeartist.com` serves the branded MMA Webinar Hub (for authenticated hosts/trainers) and public registration/replays (for visitors), while `besuite.makemeartist.com` routing remains unchanged.
  - **Live Classroom (`/webinar/$slug/room`)**: Built `LiveClassroomView.tsx` using browser-native WebRTC + Supabase Realtime signaling (Mic/Cam/Screen Share, YouTube Live fallback), host-controlled attendee hand-raise & mic permission (`Allow Mic` / `Mute` / `Mute All` / `Revoke`), live Chat & moderated Q&A, and `REC Auto-ON` `MediaRecorder` capture.
  - **Google Drive OAuth2, Auto-Upload & Multi-Channel Sharing**: Installed `googleapis` (synced `package-lock.json`), implemented `/api/google-drive/auth`, `/api/google-drive/callback`, `/api/webinars/$webinarId/upload-recording`, `/api/webinars/$webinarId/share-recording`, `/api/webinars/$webinarId/calendar-sync`, `/api/webinars/integrations-status`, `/api/public/webinar-on-register`, `/api/public/webinar-attend`, `/api/public/webinar-tracker-event`, and updated `/api/public/webinar-reminders`. Standalone WhatsApp notices (`MMA_WHATSAPP_API_URL`/`TOKEN`), Slack, HubSpot, Email, Telegram, and per-webinar GA4/Meta Pixel analytics toggles implemented with zero touch on sibling VPS services.
  - **Documentation & Verification**: Published `docs/WEBINAR_INTEGRATIONS_SETUP_GUIDE.md` + in-app Setup Guide tab; `npm run typecheck` (0 errors) and `npm run build` succeeded cleanly.

- [VERIFIED] **Partner Academies Platform, 10-Course Superprofile Catalog, Global Contact Settings & Client Theme Studio (`supabase/migrations/20261217180000_partner_academies_and_style_studio.sql`)**:
  - **Database Schema & Seeds**: Created `public.global_settings` (single common phone/WhatsApp + default Superprofile URL), `public.partner_academies` (seeded 6 benchmark campuses including `shades-vaishali-nagar`, `shades-narayan-vihar`, `shades-raja-park`, `empire-beauty-academy`, `lofiel-beauty-academy`, `zion-academy`, with JSONB `theme_config`, `course_overrides`, and `approval_token` review flow), `public.academy_courses` (seeded all 10 courses: 5 × 1-Month Pro + 5 × 2–7 Days Short Term with `superprofile_url`), and `public.academy_enquiries`. Implemented client approval RPCs (`get_partner_academy_by_review_token`, `submit_partner_client_approval`).
  - **BeSuite Admin & Client Theme Studio (`/app/partner-academies`)**: Built `app.partner-academies.tsx` and `ClientThemeStudio.tsx` with Create/Edit/Clone branch manager, 1-common-number editor, 10-course Superprofile checkout manager, real-time preset/color/font/layout customizer with Desktop/Tablet/Mobile preview, and shareable client approval links.
  - **Luxury `makemeartist.com/<slug>` & Directory Sync**: Built `PartnerAcademyLanding.tsx`, `PartnerDirectoryView.tsx`, `/academies`, `/academies/$slug`, host-aware `/` & `/$slug/` routing (`makemeartist.com`), synced `MarketingHeader.tsx` + `MarketingFooter.tsx`, and public CORS endpoints (`/api/public/partner-academies`, `/api/public/academy-enquiry`).
  - **Verification**: `npm run build` (`vite` + Nitro) and `npm run typecheck` (`tsc --noEmit`) passed with 0 errors.

---

### DOING (Production Release & Deployment)
- Push changes to `origin/main` and trigger Coolify deployment on VPS `root@200.234.35.116`.

---

### TODO (Upcoming Milestones)
- **Phase 4: Database Cryptographic Storage**:
  - Integrate PostgreSQL `pgcrypto` / Supabase Vault column encryption for PAN, Aadhaar, Bank details.
  - Implement blind HMAC-SHA256 indexing for searchable encrypted KYC.
- **Phase 5: Automated Testing & Continuous Verification**:
  - Vitest / Playwright test harnesses for invoice generation and franchise commission settlement.
- **Phase 6: Commercial Ledger Hardening**:
  - Strict audit logging triggers on `sales_orders`, `invoices`, and `roi_payouts`.

---

### BLOCKED / EXTERNAL DEPENDENCIES
- *None*.
