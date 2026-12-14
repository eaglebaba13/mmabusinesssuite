import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  requireWebinarModerator,
  shareWebinarRecording,
  WebinarApiError,
} from "@/lib/webinar-server.server";

const bodySchema = z.object({
  audience: z.enum(["all", "attended", "missed"]).default("all"),
  channels: z
    .object({
      email: z.boolean().default(true),
      whatsapp: z.boolean().default(true),
      telegram: z.boolean().default(true),
    })
    .default({ email: true, whatsapp: true, telegram: true }),
  customMessage: z.string().max(2000).optional(),
  forceResend: z.boolean().optional(),
});

export const Route = createFileRoute("/api/webinars/$webinarId/share-recording")({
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

          const json = await request.json().catch(() => ({}));
          const parsed = bodySchema.safeParse(json);
          if (!parsed.success) {
            throw new WebinarApiError(400, "Invalid share payload");
          }

          if (parsed.data.customMessage !== undefined) {
            await admin
              .from("webinars")
              .update({
                recording_share_message: parsed.data.customMessage,
                share_channels: parsed.data.channels,
              })
              .eq("id", webinar.id);
          }

          const summary = await shareWebinarRecording({
            admin,
            webinar,
            audience: parsed.data.audience,
            channels: parsed.data.channels,
            customMessage: parsed.data.customMessage,
            forceResend: parsed.data.forceResend,
          });

          return new Response(JSON.stringify({ ok: true, summary }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        } catch (err: any) {
          const status = err instanceof WebinarApiError ? err.status : 500;
          return new Response(JSON.stringify({ error: err?.message ?? "Share failed" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
