import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  getAuthorizedGoogleClients,
  getIntegrationsEnvStatus,
  requireWebinarModerator,
  WebinarApiError,
} from "@/lib/webinar-server.server";

export const Route = createFileRoute("/api/webinars/integrations-status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const { admin } = await requireWebinarModerator(request);
          const envStatus = getIntegrationsEnvStatus();
          const { data: cfg } = await admin
            .from("webinar_global_integrations")
            .select(
              "id, google_drive_connected, google_connected_email, google_drive_folder_id, google_calendar_enabled, google_calendar_id, ga4_measurement_id, meta_pixel_id, custom_tracker_name, slack_enabled, hubspot_enabled, whatsapp_enabled, updated_at",
            )
            .eq("id", 1)
            .maybeSingle();

          return new Response(
            JSON.stringify({ env: envStatus, config: cfg }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        } catch (err: any) {
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "Failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },

      POST: async ({ request }) => {
        try {
          const { admin } = await requireWebinarModerator(request);
          const body = await request.json().catch(() => null);
          const parsed = z
            .object({
              action: z.enum(["test_google_drive", "test_slack", "test_telegram", "disconnect_google"]),
            })
            .safeParse(body);
          if (!parsed.success) {
            return new Response(JSON.stringify({ error: "Invalid action" }), {
              status: 400,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (parsed.data.action === "disconnect_google") {
            await (admin as any)
              .from("webinar_global_integrations")
              .update({
                google_drive_connected: false,
                google_connected_email: null,
                google_refresh_token: null,
              })
              .eq("id", 1);
            return new Response(JSON.stringify({ ok: true, message: "Google disconnected" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (parsed.data.action === "test_google_drive") {
            const { drive, folderId, connectedEmail } = await getAuthorizedGoogleClients(admin);
            let folderName = "My Drive Root";
            if (folderId) {
              const meta = await drive.files.get({ fileId: folderId, fields: "id, name" });
              folderName = meta.data.name || folderId;
            }
            return new Response(
              JSON.stringify({
                ok: true,
                message: `Connected as ${connectedEmail || "Google User"} · Target folder: ${folderName}`,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }

          if (parsed.data.action === "test_slack") {
            const url = process.env.MMA_SLACK_WEBHOOK_URL;
            if (!url) {
              return new Response(
                JSON.stringify({ error: "MMA_SLACK_WEBHOOK_URL is not configured in Coolify env" }),
                { status: 412, headers: { "Content-Type": "application/json" } },
              );
            }
            const resp = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: "✅ MMA Webinar Hub Slack test alert verified successfully.",
              }),
            });
            if (!resp.ok) throw new WebinarApiError(502, `Slack returned HTTP ${resp.status}`);
            return new Response(JSON.stringify({ ok: true, message: "Slack test message sent!" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          if (parsed.data.action === "test_telegram") {
            const botToken = process.env.MMA_TELEGRAM_BOT_TOKEN;
            const chatId = process.env.MMA_TELEGRAM_CHAT_ID;
            if (!botToken || !chatId) {
              return new Response(
                JSON.stringify({
                  error: "MMA_TELEGRAM_BOT_TOKEN and MMA_TELEGRAM_CHAT_ID must be set in Coolify env",
                }),
                { status: 412, headers: { "Content-Type": "application/json" } },
              );
            }
            const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: chatId,
                text: "✅ MMA Webinar Hub Telegram test message verified.",
              }),
            });
            if (!resp.ok) throw new WebinarApiError(502, `Telegram returned HTTP ${resp.status}`);
            return new Response(JSON.stringify({ ok: true, message: "Telegram test message sent!" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }

          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        } catch (err: any) {
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "Integration test failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
