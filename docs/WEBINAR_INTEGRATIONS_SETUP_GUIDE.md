# Make Me Artist — Webinar Hub Integrations Setup Guide

This guide explains how Dheeraj and the MMA team can configure, verify, and operate all integrations powering **`https://webinar.makemeartist.com`** and **`https://besuite.makemeartist.com/app/webinars`**.

> **Security & Isolation Guarantee:**
> - Store all secrets exclusively in **Coolify Environment Variables** for `mmabusinesssuite` (`erishzzjey9qqopdtmb05ik9`). Never commit `client_secret*.json`, OAuth refresh tokens, or API tokens to Git.
> - **Zero Touch on Sibling Services:** Standalone WhatsApp notices use `MMA_WHATSAPP_API_URL` + `MMA_WHATSAPP_API_TOKEN` only. Sibling VPS services (such as `eaglebaba-whatsapp-bridge`) are never contacted or modified.

---

## 1. Google Drive & Google Calendar OAuth Connect (Auto-Recording + Calendar Sync)

### Required Coolify Environment Variables (Names Only)
- `GOOGLE_DRIVE_CLIENT_ID`
- `GOOGLE_DRIVE_CLIENT_SECRET`
- `GOOGLE_DRIVE_REDIRECT_URI` -> `https://besuite.makemeartist.com/api/google-drive/callback`
- `GOOGLE_DRIVE_WEBINAR_FOLDER_ID` -> Target folder ID for `MMA Webinar Recordings`

### Steps to Authorize & Verify
1. In **Google Cloud Console -> APIs & Services -> Credentials**, confirm the OAuth 2.0 Web Client has Authorized Redirect URI:
   - `https://besuite.makemeartist.com/api/google-drive/callback`
2. Ensure **Google Drive API** and **Google Calendar API** are enabled in that Google Cloud project.
3. Open **MMA Business Suite -> Webinars -> Integrations** (or `https://webinar.makemeartist.com/` -> `Integrations`).
4. Click **Connect Google Drive & Calendar**, sign in with the Make Me Artist Google account, and approve permissions (`drive.file` + `calendar.events`).
5. Click **Verify Folder** to confirm `MMA Webinar Recordings` resolves cleanly.
6. Whenever a Host ends a Live Classroom session (`REC Auto-ON`), the recording automatically uploads into this folder, enables **"Anyone with the link can view"**, saves `recording_url` to the webinar, and optionally triggers **Auto-Send to Students**.
7. Scheduling or clicking **Sync Calendar** on a webinar creates/updates a Google Calendar event containing the `https://webinar.makemeartist.com/<slug>` classroom link.

---

## 2. YouTube Live / Replay Linking (Optional Simulcast & Embed)
1. Paste an optional YouTube Live or unlisted replay link into a webinar's **YouTube URL** field.
2. Inside `/webinar/<slug>/room`, attendees can switch between the **Native WebRTC Classroom Stage** and the embedded **YouTube Live Player** (helpful for 500+ viewer broadcasts).

---

## 3. Slack Team Alerts (`MMA_SLACK_WEBHOOK_URL`)
1. Create a Slack **Incoming Webhook** in your desired channel (e.g., `#webinars` or `#admissions`).
2. Add `MMA_SLACK_WEBHOOK_URL` to Coolify Environment Variables for `mmabusinesssuite` and redeploy.
3. Click **Test** in the Integrations tab. Alerts fire automatically on:
   - New student registration
   - Recording uploaded to Google Drive
   - Recording shared to students
   - Automated 24h / 1h reminders

---

## 4. HubSpot CRM Sync (`HUBSPOT_PRIVATE_APP_TOKEN`)
1. In HubSpot -> **Settings -> Integrations -> Private Apps**, create a Private App with scopes:
   - `crm.objects.contacts.read`
   - `crm.objects.contacts.write`
2. Add `HUBSPOT_PRIVATE_APP_TOKEN` to Coolify Environment Variables and redeploy.
3. New registrations automatically create/sync contacts in HubSpot when **HubSpot Contact Sync** is enabled on the webinar.

---

## 5. Standalone WhatsApp Registration & Reminder Notices
> **Important:** `eaglebaba-whatsapp-bridge` is strictly untouched. MMA Business Suite only calls your standalone official WhatsApp API.

1. Add these Coolify Environment Variables:
   - `MMA_WHATSAPP_API_URL` (e.g., `https://graph.facebook.com/v20.0/<PHONE_NUMBER_ID>/messages`)
   - `MMA_WHATSAPP_API_TOKEN` (Meta Cloud API permanent system-user token or standalone WhatsApp gateway token)
2. Ensure an external/VPS scheduler triggers the reminder endpoint every 15 minutes with header `x-webhook-secret: <WEBINAR_CRON_SECRET>`:
   - `POST https://besuite.makemeartist.com/api/public/webinar-reminders`
3. Each registrant receives idempotent notices (`webinar_notification_logs`) on registration, T-24h, T-1h, and recording share.
4. Until standalone WhatsApp API credentials are configured, the **Share to Students** dialog provides a one-click **`Quick wa.me Fallback`** button.

---

## 6. Post-Class Student Sharing (Email & Telegram)
- **Email:** Set `RESEND_API_KEY` (and optional `MMA_EMAIL_FROM`, default `Make Me Artist <noreply@makemeartist.com>`) OR `MMA_EMAIL_WEBHOOK_URL` in Coolify Environment Variables.
- **Telegram:** Create an MMA Bot via `@BotFather`, add it as Admin to your MMA Student Telegram Group/Channel, and set:
  - `MMA_TELEGRAM_BOT_TOKEN`
  - `MMA_TELEGRAM_CHAT_ID`
- Use **Share to Students** or toggle **Auto-Share Recording** ON to deliver Google Drive links idempotently across Email, WhatsApp, and Telegram.

---

## 7. Custom Analytics (GA4, Meta Pixel & Custom Tracker — Per-Webinar ON/OFF)
1. In **Webinars -> Integrations -> Custom Analytics Master IDs**, save:
   - **GA4 Measurement ID** (`G-XXXXXXXXXX`)
   - **Meta Pixel ID** (`123456789012345`)
   - **Custom Tracker Label** (optional)
2. Tracking is **OFF by default** on every webinar.
3. Enable **Custom Analytics** individually on any public webinar (and choose GA4, Meta Pixel, and/or Custom Tracker Webhook URL).
4. Events fired when enabled: `webinar_page_view`, `webinar_registered`, `webinar_joined`, `webinar_hand_raised`, and `webinar_recording_watched`.
