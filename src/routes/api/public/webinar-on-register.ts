import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  getSupabaseAdmin,
  postSlackAlert,
  sendStandaloneEmail,
  sendStandaloneWhatsApp,
  syncHubSpotContact,
  WEBINAR_HOST,
} from "@/lib/webinar-server.server";

/**
 * Safe public post-registration dispatcher.
 * Looks up the registration_id in Supabase using service role and ensures
 * registration_confirm notices only fire once per registration (no secret required from browser).
 */
export const Route = createFileRoute("/api/public/webinar-on-register")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const parsed = z.object({ registration_id: z.string().uuid() }).safeParse(body);
        if (!parsed.success) {
          return new Response(JSON.stringify({ error: "Invalid payload" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const admin = getSupabaseAdmin();
        const { data: reg } = await admin
          .from("webinar_registrations")
          .select("*")
          .eq("id", parsed.data.registration_id)
          .maybeSingle();

        if (!reg) {
          return new Response(JSON.stringify({ error: "Registration not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }

        const { data: webinar } = await admin
          .from("webinars")
          .select("*")
          .eq("id", reg.webinar_id)
          .maybeSingle();

        if (!webinar) {
          return new Response(JSON.stringify({ error: "Webinar not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }

        // Idempotency guard: prevent replay spam on same registration_id
        const { data: alreadyLogged } = await admin
          .from("webinar_notification_logs")
          .select("id")
          .eq("webinar_id", webinar.id)
          .eq("registration_id", reg.id)
          .eq("event_type", "registration_confirm")
          .limit(1);

        if (alreadyLogged && alreadyLogged.length > 0) {
          return new Response(JSON.stringify({ ok: true, deduplicated: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        const joinLink =
          webinar.platform === "native" || !webinar.join_url
            ? `${WEBINAR_HOST}/${webinar.slug}`
            : webinar.join_url;

        // 1. Custom webhook_url on webinar
        if (webinar.webhook_url) {
          try {
            await fetch(webinar.webhook_url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                event: "webinar.registered",
                webinar: {
                  id: webinar.id,
                  title: webinar.title,
                  scheduled_at: webinar.scheduled_at,
                  join_url: joinLink,
                  host_name: webinar.host_name,
                },
                registrant: {
                  full_name: reg.full_name,
                  email: reg.email,
                  phone: reg.phone,
                  city: reg.city,
                  registered_at: reg.registered_at,
                },
              }),
            });
          } catch {
            // swallow external webhook error
          }
        }

        // 2. Standalone WhatsApp registration notice (when enabled)
        if (webinar.whatsapp_notices_enabled) {
          const waMsg = `Hi ${reg.full_name}, you're confirmed for "${webinar.title}"!\nSchedule: ${new Date(webinar.scheduled_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST\nJoin Link: ${joinLink}`;
          await sendStandaloneWhatsApp({
            admin,
            webinar,
            registration: reg,
            eventType: "registration_confirm",
            message: waMsg,
          });
        }

        // 3. Confirmation Email (if configured)
        const emailText = `Hi ${reg.full_name},\n\nYour seat is reserved for "${webinar.title}".\nJoin link: ${joinLink}\n\nWe will remind you 24 hours and 1 hour before start.`;
        await sendStandaloneEmail({
          admin,
          webinar,
          registration: reg,
          eventType: "registration_confirm",
          subject: `Seat Confirmed: ${webinar.title}`,
          text: emailText,
          html: `<p>${emailText.replace(/\n/g, "<br/>")}</p>`,
        });

        // 4. HubSpot Contact Sync
        await syncHubSpotContact({
          admin,
          webinar,
          registration: reg,
          eventType: "registration_confirm",
        });

        // 5. Slack Alert
        await postSlackAlert(
          admin,
          webinar,
          "registration_confirm",
          `🎟️ New Webinar Registration for *${webinar.title}*: ${reg.full_name} (${reg.city || "India"})`,
        );

        // 6. Custom Tracker Server Webhook (when per-webinar analytics + custom tracker enabled)
        if (
          webinar.analytics_enabled &&
          webinar.custom_tracker_enabled &&
          webinar.custom_tracker_webhook_url
        ) {
          try {
            await fetch(webinar.custom_tracker_webhook_url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                event: "webinar_registered",
                webinar_id: webinar.id,
                slug: webinar.slug,
                utm_source: reg.utm_source,
                utm_campaign: reg.utm_campaign,
                timestamp: new Date().toISOString(),
              }),
            });
          } catch {
            // ignore tracker webhook failure
          }
        }

        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
