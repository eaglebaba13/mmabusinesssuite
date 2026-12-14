import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/webinar-server.server";

const schema = z.object({
  webinar_id: z.string().uuid(),
  registration_id: z.string().uuid().optional(),
  email: z.string().trim().email().optional(),
  full_name: z.string().trim().min(2).max(120).optional(),
});

export const Route = createFileRoute("/api/public/webinar-attend")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          return new Response(JSON.stringify({ error: "Invalid attendance payload" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }

        const admin = getSupabaseAdmin();
        const { data: webinar } = await admin
          .from("webinars")
          .select("id, status, scheduled_at, duration_minutes, platform, join_url, youtube_url")
          .eq("id", parsed.data.webinar_id)
          .maybeSingle();

        if (!webinar) {
          return new Response(JSON.stringify({ error: "Webinar not found" }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }

        let regId = parsed.data.registration_id ?? null;
        let resolvedName = parsed.data.full_name ?? "Guest";
        let resolvedEmail = parsed.data.email ?? null;

        if (!regId && resolvedEmail) {
          const { data: existing } = await admin
            .from("webinar_registrations")
            .select("id, full_name, email")
            .eq("webinar_id", webinar.id)
            .eq("email", resolvedEmail.toLowerCase())
            .maybeSingle();
          if (existing) {
            regId = existing.id;
            resolvedName = existing.full_name;
            resolvedEmail = existing.email;
          } else if (parsed.data.full_name) {
            const { data: created } = await admin
              .from("webinar_registrations")
              .insert({
                webinar_id: webinar.id,
                full_name: parsed.data.full_name,
                email: resolvedEmail.toLowerCase(),
              })
              .select("id, full_name, email")
              .single();
            if (created) {
              regId = created.id;
              resolvedName = created.full_name;
              resolvedEmail = created.email;
            }
          }
        }

        if (regId) {
          await admin
            .from("webinar_registrations")
            .update({ attended: true, attended_at: new Date().toISOString() })
            .eq("id", regId)
            .eq("webinar_id", webinar.id);
        }

        return new Response(
          JSON.stringify({
            ok: true,
            registration_id: regId,
            full_name: resolvedName,
            email: resolvedEmail,
            join_url: webinar.status === "live" || regId ? webinar.join_url : null,
            youtube_url: webinar.youtube_url,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
