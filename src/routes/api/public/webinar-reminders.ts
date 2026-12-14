import { createFileRoute } from "@tanstack/react-router";
import { timingSafeEqual } from "node:crypto";
import {
  getSupabaseAdmin,
  postSlackAlert,
  sendStandaloneEmail,
  sendStandaloneWhatsApp,
  WEBINAR_HOST,
} from "@/lib/webinar-server.server";

function checkSecret(request: Request): boolean {
  const expected = process.env.WEBINAR_CRON_SECRET;
  if (!expected) return false;
  const provided =
    request.headers.get("x-webhook-secret") ??
    new URL(request.url).searchParams.get("secret") ??
    "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const Route = createFileRoute("/api/public/webinar-reminders")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});

async function handle(request: Request) {
  if (!checkSecret(request)) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
  }
  const sb = getSupabaseAdmin();
  const now = new Date();

  const horizon = new Date(now.getTime() + 25 * 60 * 60 * 1000).toISOString();
  const { data: webinars } = await sb
    .from("webinars")
    .select("*")
    .in("status", ["scheduled", "live"])
    .lte("scheduled_at", horizon)
    .gte("scheduled_at", now.toISOString());

  let dispatched = 0;
  const results: Array<{ webinar_id: string; kind: string; ok: boolean }> = [];

  for (const w of webinars ?? []) {
    const minsUntil = (new Date(w.scheduled_at).getTime() - now.getTime()) / 60000;

    const kinds: Array<"24h" | "1h"> = [];
    if (minsUntil <= 24 * 60 + 30 && minsUntil > 60 && !w.reminder_24h_sent_at) kinds.push("24h");
    if (minsUntil <= 60 && minsUntil > 0 && !w.reminder_1h_sent_at) kinds.push("1h");

    if (!kinds.length) continue;

    const { data: regs } = await sb
      .from("webinar_registrations")
      .select("*")
      .eq("webinar_id", w.id);

    const joinLink =
      w.platform === "native" || !w.join_url ? `${WEBINAR_HOST}/${w.slug}` : w.join_url;

    for (const kind of kinds) {
      const filtered = (regs ?? []).filter((r) =>
        kind === "24h" ? !r.reminded_24h_at : !r.reminded_1h_at,
      );

      // 1. Legacy webhook_url dispatch if present
      if (w.webhook_url && filtered.length) {
        try {
          await fetch(w.webhook_url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              event: `webinar.reminder.${kind}`,
              webinar: {
                id: w.id,
                title: w.title,
                scheduled_at: w.scheduled_at,
                join_url: joinLink,
                host_name: w.host_name,
              },
              recipients: filtered.map((r) => ({
                full_name: r.full_name,
                email: r.email,
                phone: r.phone,
              })),
            }),
          });
        } catch {
          // ignore webhook error
        }
      }

      // 2. Standalone WhatsApp + Email reminders per registrant (idempotent via webinar_notification_logs)
      const eventType = kind === "24h" ? "reminder_24h" : "reminder_1h";
      const timeLabel = kind === "24h" ? "in 24 hours" : "in 1 hour";

      for (const r of filtered) {
        if (w.whatsapp_notices_enabled) {
          await sendStandaloneWhatsApp({
            admin: sb,
            webinar: w,
            registration: r,
            eventType,
            message: `Reminder: "${w.title}" starts ${timeLabel}! Join directly here: ${joinLink}`,
          });
        }
        const emailMsg = `Hi ${r.full_name},\n\nFriendly reminder that "${w.title}" starts ${timeLabel}.\nJoin Classroom: ${joinLink}`;
        await sendStandaloneEmail({
          admin: sb,
          webinar: w,
          registration: r,
          eventType,
          subject: `Reminder (${kind}): ${w.title}`,
          text: emailMsg,
          html: `<p>${emailMsg.replace(/\n/g, "<br/>")}</p>`,
        });
      }

      if (filtered.length > 0) {
        await postSlackAlert(
          sb,
          w,
          eventType,
          `⏰ Sent ${kind} reminders for *${w.title}* to ${filtered.length} registrants.`,
        );
      }

      const ids = filtered.map((r) => r.id);
      if (ids.length) {
        const patch = kind === "24h"
          ? { reminded_24h_at: now.toISOString() }
          : { reminded_1h_at: now.toISOString() };
        await sb.from("webinar_registrations").update(patch).in("id", ids);
      }

      const wPatch = kind === "24h"
        ? { reminder_24h_sent_at: now.toISOString() }
        : { reminder_1h_sent_at: now.toISOString() };
      await sb.from("webinars").update(wPatch).eq("id", w.id);

      dispatched += filtered.length;
      results.push({ webinar_id: w.id, kind, ok: true });
    }
  }

  return new Response(JSON.stringify({ dispatched, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
