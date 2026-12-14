import { createFileRoute } from "@tanstack/react-router";
import {
  requireWebinarModerator,
  syncWebinarGoogleCalendar,
  WebinarApiError,
} from "@/lib/webinar-server.server";

export const Route = createFileRoute("/api/webinars/$webinarId/calendar-sync")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        try {
          const { admin } = await requireWebinarModerator(request);
          const { data: webinar, error } = await admin
            .from("webinars")
            .select("*")
            .eq("id", params.webinarId)
            .maybeSingle();

          if (error || !webinar) {
            throw new WebinarApiError(404, "Webinar not found");
          }

          const result = await syncWebinarGoogleCalendar(admin, webinar);
          return new Response(JSON.stringify({ ok: true, ...result }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "Calendar sync failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
