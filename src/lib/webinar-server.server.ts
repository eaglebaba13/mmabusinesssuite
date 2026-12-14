import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Readable } from "node:stream";
import { drive } from "googleapis/build/src/apis/drive/index.js";
import { calendar } from "googleapis/build/src/apis/calendar/index.js";
import { auth as googleAuth } from "googleapis/build/src/apis/oauth2/index.js";
import type { Database } from "@/integrations/supabase/types";

export type WebinarRow = Database["public"]["Tables"]["webinars"]["Row"];
export type WebinarRegistrationRow = Database["public"]["Tables"]["webinar_registrations"]["Row"];
export type GlobalIntegrationRow = Database["public"]["Tables"]["webinar_global_integrations"]["Row"];

export const WEBINAR_HOST = "https://webinar.makemeartist.com";
export const SUITE_HOST = "https://besuite.makemeartist.com";

export class WebinarApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getSupabaseAdmin(): SupabaseClient<Database> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new WebinarApiError(500, "Server Supabase configuration missing");
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireWebinarModerator(request: Request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) throw new WebinarApiError(401, "Sign in required");

  const url = process.env.SUPABASE_URL;
  const pubKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !pubKey) throw new WebinarApiError(500, "Server auth configuration missing");

  const userClient = createClient<Database>(url, pubKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData.user) throw new WebinarApiError(401, "Invalid or expired session");

  const admin = getSupabaseAdmin();
  const { data: roleRows, error: roleErr } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);
  if (roleErr) throw new WebinarApiError(500, "Failed to verify user roles");

  const roles = (roleRows ?? []).map((r) => r.role);
  const allowed = roles.some((r) =>
    ["super_admin", "founder", "webinar", "trainer"].includes(r),
  );
  if (!allowed) throw new WebinarApiError(403, "Moderator or admin role required");

  return { userId: userData.user.id, email: userData.user.email ?? null, roles, admin };
}

function oauthStateKey(): string {
  const secret = process.env.GOOGLE_DRIVE_CLIENT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!secret) throw new WebinarApiError(500, "OAuth state signing key unavailable");
  return secret;
}

export function signOAuthState(payload: { userId: string; returnOrigin: string; ts: number }): string {
  const raw = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", oauthStateKey()).update(raw).digest("base64url");
  return `${raw}.${sig}`;
}

export function verifyOAuthState(state: string): { userId: string; returnOrigin: string; ts: number } | null {
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [raw, sig] = parts;
  const expected = createHmac("sha256", oauthStateKey()).update(raw).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (!parsed?.userId || !parsed?.ts || Date.now() - Number(parsed.ts) > 15 * 60 * 1000) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getGoogleOAuthClient() {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_DRIVE_REDIRECT_URI || `${SUITE_HOST}/api/google-drive/callback`;
  if (!clientId || !clientSecret) {
    throw new WebinarApiError(503, "Google Drive OAuth environment variables are not configured");
  }
  return new googleAuth.OAuth2(clientId, clientSecret, redirectUri);
}

export async function getAuthorizedGoogleClients(admin: SupabaseClient<Database>) {
  const { data: cfg, error } = await (admin as any)
    .from("webinar_global_integrations")
    .select(
      "id, google_drive_connected, google_connected_email, google_refresh_token, google_drive_folder_id, google_calendar_enabled, google_calendar_id",
    )
    .eq("id", 1)
    .maybeSingle();

  if (error || !cfg?.google_refresh_token) {
    throw new WebinarApiError(
      412,
      "Google Drive is not connected yet. Authorize Google Drive in Webinar Integrations first.",
    );
  }

  const oauth2 = getGoogleOAuthClient();
  oauth2.setCredentials({ refresh_token: cfg.google_refresh_token });

  return {
    oauth2,
    drive: drive({ version: "v3", auth: oauth2 }),
    calendar: calendar({ version: "v3", auth: oauth2 }),
    folderId: process.env.GOOGLE_DRIVE_WEBINAR_FOLDER_ID || cfg.google_drive_folder_id || null,
    calendarId: cfg.google_calendar_id || "primary",
    calendarEnabled: !!cfg.google_calendar_enabled,
    connectedEmail: cfg.google_connected_email ?? null,
  };
}

export async function uploadStreamToGoogleDrive(params: {
  admin: SupabaseClient<Database>;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  description?: string;
}) {
  const { drive, folderId } = await getAuthorizedGoogleClients(params.admin);
  const requestBody: { name: string; parents?: string[]; description?: string } = {
    name: params.fileName,
    description: params.description,
  };
  if (folderId) requestBody.parents = [folderId];

  const created = await drive.files.create({
    requestBody,
    media: {
      mimeType: params.mimeType || "video/webm",
      body: Readable.from(params.buffer),
    },
    fields: "id, name, webViewLink, webContentLink",
  });

  const fileId = created.data.id;
  if (!fileId) throw new WebinarApiError(500, "Google Drive upload returned no file id");

  await drive.permissions.create({
    fileId,
    requestBody: { role: "reader", type: "anyone" },
  });

  const fileMeta = await drive.files.get({
    fileId,
    fields: "id, webViewLink, webContentLink",
  });

  return {
    fileId,
    webViewLink:
      fileMeta.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view`,
    webContentLink: fileMeta.data.webContentLink || null,
  };
}

export async function syncWebinarGoogleCalendar(
  admin: SupabaseClient<Database>,
  webinar: WebinarRow,
) {
  const { calendar, calendarId, calendarEnabled } = await getAuthorizedGoogleClients(admin);
  if (!calendarEnabled) {
    return { skipped: true, reason: "Google Calendar sync is disabled in global integrations" };
  }

  const start = new Date(webinar.scheduled_at);
  const end = new Date(start.getTime() + (webinar.duration_minutes || 60) * 60_000);
  const joinLink = `${WEBINAR_HOST}/${webinar.slug}`;
  const eventBody = {
    summary: `MMA Live: ${webinar.title}`,
    description: `${webinar.description ? webinar.description + "\n\n" : ""}Join Classroom: ${joinLink}\nHost: ${webinar.host_name || "Make Me Artist"}`,
    location: joinLink,
    start: { dateTime: start.toISOString(), timeZone: "Asia/Kolkata" },
    end: { dateTime: end.toISOString(), timeZone: "Asia/Kolkata" },
  };

  let eventId = webinar.google_calendar_event_id;
  let htmlLink = webinar.google_calendar_link;

  if (eventId) {
    const res = await calendar.events.patch({
      calendarId,
      eventId,
      requestBody: eventBody,
    });
    htmlLink = res.data.htmlLink || htmlLink;
  } else {
    const res = await calendar.events.insert({
      calendarId,
      requestBody: eventBody,
    });
    eventId = res.data.id || null;
    htmlLink = res.data.htmlLink || null;
  }

  await admin
    .from("webinars")
    .update({
      google_calendar_event_id: eventId,
      google_calendar_link: htmlLink,
    })
    .eq("id", webinar.id);

  return { skipped: false, eventId, htmlLink };
}

export function getIntegrationsEnvStatus() {
  return {
    googleOAuthConfigured: Boolean(
      process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET,
    ),
    googleFolderConfigured: Boolean(process.env.GOOGLE_DRIVE_WEBINAR_FOLDER_ID),
    slackConfigured: Boolean(process.env.MMA_SLACK_WEBHOOK_URL),
    hubspotConfigured: Boolean(process.env.HUBSPOT_PRIVATE_APP_TOKEN),
    whatsappApiConfigured: Boolean(
      process.env.MMA_WHATSAPP_API_URL && process.env.MMA_WHATSAPP_API_TOKEN,
    ),
    emailConfigured: Boolean(process.env.RESEND_API_KEY || process.env.MMA_EMAIL_WEBHOOK_URL),
    telegramConfigured: Boolean(
      process.env.MMA_TELEGRAM_BOT_TOKEN && process.env.MMA_TELEGRAM_CHAT_ID,
    ),
  };
}

async function logNotificationOnce(params: {
  admin: SupabaseClient<Database>;
  webinarId: string;
  registrationId: string | null;
  eventType: string;
  channel: string;
  recipient: string;
  status: "sent" | "failed" | "skipped";
  providerMessageId?: string | null;
  errorMessage?: string | null;
}) {
  if (params.registrationId) {
    await params.admin.from("webinar_notification_logs").upsert(
      {
        webinar_id: params.webinarId,
        registration_id: params.registrationId,
        event_type: params.eventType,
        channel: params.channel,
        recipient: params.recipient,
        status: params.status,
        provider_message_id: params.providerMessageId ?? null,
        error_message: params.errorMessage ?? null,
      },
      { onConflict: "webinar_id,registration_id,event_type,channel" },
    );
  } else {
    await params.admin.from("webinar_notification_logs").insert({
      webinar_id: params.webinarId,
      registration_id: null,
      event_type: params.eventType,
      channel: params.channel,
      recipient: params.recipient,
      status: params.status,
      provider_message_id: params.providerMessageId ?? null,
      error_message: params.errorMessage ?? null,
    });
  }
}

export async function postSlackAlert(
  admin: SupabaseClient<Database>,
  webinar: WebinarRow,
  eventType: string,
  text: string,
) {
  const webhookUrl = process.env.MMA_SLACK_WEBHOOK_URL;
  if (!webinar.slack_notify_enabled) return { status: "skipped" as const, reason: "Disabled on webinar" };
  if (!webhookUrl) return { status: "skipped" as const, reason: "MMA_SLACK_WEBHOOK_URL not set" };

  try {
    const resp = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const status = resp.ok ? ("sent" as const) : ("failed" as const);
    await logNotificationOnce({
      admin,
      webinarId: webinar.id,
      registrationId: null,
      eventType,
      channel: "slack",
      recipient: "slack-channel",
      status,
      errorMessage: resp.ok ? null : `HTTP ${resp.status}`,
    });
    return { status };
  } catch (err: any) {
    await logNotificationOnce({
      admin,
      webinarId: webinar.id,
      registrationId: null,
      eventType,
      channel: "slack",
      recipient: "slack-channel",
      status: "failed",
      errorMessage: err?.message ?? "Slack fetch error",
    });
    return { status: "failed" as const };
  }
}

export async function syncHubSpotContact(params: {
  admin: SupabaseClient<Database>;
  webinar: WebinarRow;
  registration: WebinarRegistrationRow;
  eventType: string;
}) {
  const token = process.env.HUBSPOT_PRIVATE_APP_TOKEN;
  if (!params.webinar.hubspot_sync_enabled) return { status: "skipped" as const };
  if (!token) return { status: "skipped" as const, reason: "HUBSPOT_PRIVATE_APP_TOKEN not set" };

  const [firstName, ...rest] = (params.registration.full_name || "Guest").split(" ");
  const lastName = rest.join(" ") || "";
  try {
    const resp = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        properties: {
          email: params.registration.email,
          firstname: firstName,
          lastname: lastName,
          phone: params.registration.phone || undefined,
          city: params.registration.city || undefined,
          hs_lead_status: "NEW",
        },
      }),
    });
    // 201 created or 409 already exists both confirm contact sync
    const ok = resp.ok || resp.status === 409;
    const data = await resp.json().catch(() => ({}));
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "hubspot",
      recipient: params.registration.email,
      status: ok ? "sent" : "failed",
      providerMessageId: data?.id ? String(data.id) : null,
      errorMessage: ok ? null : `HTTP ${resp.status}`,
    });
    return { status: ok ? ("sent" as const) : ("failed" as const) };
  } catch (err: any) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "hubspot",
      recipient: params.registration.email,
      status: "failed",
      errorMessage: err?.message ?? "HubSpot error",
    });
    return { status: "failed" as const };
  }
}

export async function sendStandaloneWhatsApp(params: {
  admin: SupabaseClient<Database>;
  webinar: WebinarRow;
  registration: WebinarRegistrationRow;
  eventType: string;
  message: string;
}) {
  // STRICT GUARDRAIL: Standalone official MMA WhatsApp API/Webhook ONLY. Never touch sibling containers.
  const apiUrl = process.env.MMA_WHATSAPP_API_URL;
  const apiToken = process.env.MMA_WHATSAPP_API_TOKEN;
  const phone = params.registration.phone?.replace(/[^0-9+]/g, "");
  if (!phone) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "whatsapp",
      recipient: params.registration.email,
      status: "skipped",
      errorMessage: "No phone number on registration",
    });
    return { status: "skipped" as const, reason: "no_phone" };
  }
  if (!apiUrl || !apiToken) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "whatsapp",
      recipient: phone,
      status: "skipped",
      errorMessage: "MMA_WHATSAPP_API_URL / MMA_WHATSAPP_API_TOKEN not configured",
    });
    return { status: "skipped" as const, reason: "not_configured" };
  }

  try {
    const resp = await fetch(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.replace(/^\+/, ""),
        type: "text",
        text: { body: params.message },
      }),
    });
    const data = await resp.json().catch(() => ({}));
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "whatsapp",
      recipient: phone,
      status: resp.ok ? "sent" : "failed",
      providerMessageId: data?.messages?.[0]?.id ?? null,
      errorMessage: resp.ok ? null : `HTTP ${resp.status}`,
    });
    return { status: resp.ok ? ("sent" as const) : ("failed" as const) };
  } catch (err: any) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "whatsapp",
      recipient: phone,
      status: "failed",
      errorMessage: err?.message ?? "WhatsApp error",
    });
    return { status: "failed" as const };
  }
}

export async function sendStandaloneEmail(params: {
  admin: SupabaseClient<Database>;
  webinar: WebinarRow;
  registration: WebinarRegistrationRow;
  eventType: string;
  subject: string;
  html: string;
  text: string;
}) {
  const resendKey = process.env.RESEND_API_KEY;
  const emailWebhook = process.env.MMA_EMAIL_WEBHOOK_URL;
  const fromEmail = process.env.MMA_EMAIL_FROM || "Make Me Artist <noreply@makemeartist.com>";

  if (!resendKey && !emailWebhook) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "email",
      recipient: params.registration.email,
      status: "skipped",
      errorMessage: "RESEND_API_KEY / MMA_EMAIL_WEBHOOK_URL not configured",
    });
    return { status: "skipped" as const, reason: "not_configured" };
  }

  try {
    let ok = false;
    let messageId: string | null = null;
    let errDetail: string | null = null;

    if (resendKey) {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.registration.email],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      ok = resp.ok;
      messageId = json?.id ?? null;
      if (!ok) errDetail = `Resend HTTP ${resp.status}`;
    } else if (emailWebhook) {
      const resp = await fetch(emailWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: params.registration.email,
          name: params.registration.full_name,
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      ok = resp.ok;
      if (!ok) errDetail = `Webhook HTTP ${resp.status}`;
    }

    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "email",
      recipient: params.registration.email,
      status: ok ? "sent" : "failed",
      providerMessageId: messageId,
      errorMessage: errDetail,
    });
    return { status: ok ? ("sent" as const) : ("failed" as const) };
  } catch (err: any) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: params.registration.id,
      eventType: params.eventType,
      channel: "email",
      recipient: params.registration.email,
      status: "failed",
      errorMessage: err?.message ?? "Email dispatch error",
    });
    return { status: "failed" as const };
  }
}

export async function postTelegramBroadcast(params: {
  admin: SupabaseClient<Database>;
  webinar: WebinarRow;
  eventType: string;
  text: string;
}) {
  const botToken = process.env.MMA_TELEGRAM_BOT_TOKEN;
  const chatId = process.env.MMA_TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: null,
      eventType: params.eventType,
      channel: "telegram",
      recipient: "telegram-channel",
      status: "skipped",
      errorMessage: "MMA_TELEGRAM_BOT_TOKEN / MMA_TELEGRAM_CHAT_ID not configured",
    });
    return { status: "skipped" as const, reason: "not_configured" };
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: params.text,
        disable_web_page_preview: false,
      }),
    });
    const json = await resp.json().catch(() => ({}));
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: null,
      eventType: params.eventType,
      channel: "telegram",
      recipient: chatId,
      status: resp.ok ? "sent" : "failed",
      providerMessageId: json?.result?.message_id ? String(json.result.message_id) : null,
      errorMessage: resp.ok ? null : `HTTP ${resp.status}`,
    });
    return { status: resp.ok ? ("sent" as const) : ("failed" as const) };
  } catch (err: any) {
    await logNotificationOnce({
      admin: params.admin,
      webinarId: params.webinar.id,
      registrationId: null,
      eventType: params.eventType,
      channel: "telegram",
      recipient: chatId,
      status: "failed",
      errorMessage: err?.message ?? "Telegram error",
    });
    return { status: "failed" as const };
  }
}

export async function shareWebinarRecording(params: {
  admin: SupabaseClient<Database>;
  webinar: WebinarRow;
  audience?: "all" | "attended" | "missed";
  channels?: { email?: boolean; whatsapp?: boolean; telegram?: boolean };
  customMessage?: string;
  forceResend?: boolean;
}) {
  const { admin, webinar } = params;
  if (!webinar.recording_url) {
    throw new WebinarApiError(400, "No recording URL available yet");
  }

  const audience = params.audience ?? "all";
  const channels = {
    email: params.channels?.email ?? true,
    whatsapp: params.channels?.whatsapp ?? true,
    telegram: params.channels?.telegram ?? true,
  };

  let query = admin
    .from("webinar_registrations")
    .select("*")
    .eq("webinar_id", webinar.id);
  if (audience === "attended") query = query.eq("attended", true);
  if (audience === "missed") query = query.eq("attended", false);

  const { data: regs } = await query;
  const recipients = regs ?? [];

  let existingSet = new Set<string>();
  if (!params.forceResend) {
    const { data: sentLogs } = await admin
      .from("webinar_notification_logs")
      .select("registration_id, channel")
      .eq("webinar_id", webinar.id)
      .eq("event_type", "recording_share")
      .eq("status", "sent");
    (sentLogs ?? []).forEach((l) => {
      existingSet.add(`${l.registration_id ?? "broadcast"}:${l.channel}`);
    });
  }

  const baseMessage =
    params.customMessage?.trim() ||
    webinar.recording_share_message?.trim() ||
    `Hi {name}, the recording for "${webinar.title}" is now ready!\nWatch here: ${webinar.recording_url}`;

  const summary = {
    totalRecipients: recipients.length,
    email: { sent: 0, skipped: 0, failed: 0 },
    whatsapp: { sent: 0, skipped: 0, failed: 0 },
    telegram: { sent: 0, skipped: 0, failed: 0 },
  };

  for (const reg of recipients) {
    const personalized = baseMessage
      .replace(/\{name\}/gi, reg.full_name || "Student")
      .replace(/\{link\}/gi, webinar.recording_url);
    const finalMsg = personalized.includes(webinar.recording_url)
      ? personalized
      : `${personalized}\n\nWatch Recording: ${webinar.recording_url}`;

    if (channels.email) {
      if (existingSet.has(`${reg.id}:email`)) {
        summary.email.skipped++;
      } else {
        const res = await sendStandaloneEmail({
          admin,
          webinar,
          registration: reg,
          eventType: "recording_share",
          subject: `Recording Ready: ${webinar.title}`,
          text: finalMsg,
          html: `<p>${finalMsg.replace(/\n/g, "<br/>")}</p><p><a href="${webinar.recording_url}">Open Google Drive Recording</a></p>`,
        });
        summary.email[res.status]++;
      }
    }

    if (channels.whatsapp) {
      if (existingSet.has(`${reg.id}:whatsapp`)) {
        summary.whatsapp.skipped++;
      } else {
        const res = await sendStandaloneWhatsApp({
          admin,
          webinar,
          registration: reg,
          eventType: "recording_share",
          message: finalMsg,
        });
        summary.whatsapp[res.status]++;
      }
    }
  }

  if (channels.telegram) {
    if (existingSet.has("broadcast:telegram")) {
      summary.telegram.skipped++;
    } else {
      const tgText = `🎥 Recording Ready: ${webinar.title}\n\nWatch on Google Drive: ${webinar.recording_url}\nClass Page: ${WEBINAR_HOST}/${webinar.slug}`;
      const res = await postTelegramBroadcast({
        admin,
        webinar,
        eventType: "recording_share",
        text: tgText,
      });
      summary.telegram[res.status]++;
    }
  }

  await postSlackAlert(
    admin,
    webinar,
    "recording_share",
    `📢 Recording shared for *${webinar.title}* (${recipients.length} students): Email sent=${summary.email.sent}, WA sent=${summary.whatsapp.sent}, TG sent=${summary.telegram.sent}`,
  );

  return summary;
}
