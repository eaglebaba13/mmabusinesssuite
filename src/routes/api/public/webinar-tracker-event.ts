import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/webinar-server.server";

const schema = z.object({
  webinar_id: z.string().uuid(),
  event: z.string().min(1).max(80),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const Route = createFileRoute("/api/public/webinar-tracker-event")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          return new Response(JSON.stringify({ ok: false }), { status: 400 });
        }

        const admin = getSupabaseAdmin();
        const { data: webinar } = await admin
          .from("webinars")
          .select("id, slug, analytics_enabled, custom_tracker_enabled, custom_tracker_webhook_url")
          .eq("id", parsed.data.webinar_id)
          .maybeSingle();

        if (
          webinar?.analytics_enabled &&
          webinar?.custom_tracker_enabled &&
          webinar?.custom_tracker_webhook_url
        ) {
          try {
            await fetch(webinar.custom_tracker_webhook_url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                event: parsed.data.event,
                webinar_id: webinar.id,
                slug: webinar.slug,
                meta: parsed.data.meta ?? {},
                timestamp: new Date().toISOString(),
              }),
            });
          } catch {
            // swallow tracker delivery failures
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
