import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/webinar-server.server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

const schema = z.object({
  academy_slug: z.string().trim().min(1).max(120),
  course_id: z.string().uuid().optional().nullable(),
  course_name: z.string().trim().max(160).optional().nullable(),
  name: z.string().trim().min(2, "Full name is required").max(120),
  mobile: z.string().trim().min(7, "Valid mobile required").max(20),
  email: z.string().trim().email().max(200).optional().or(z.literal("")),
  city: z.string().trim().max(100).optional().or(z.literal("")),
  preferred_mode: z.enum(["offline", "online", "hybrid"]).default("offline"),
  message: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const Route = createFileRoute("/api/public/academy-enquiry")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      POST: async ({ request }) => {
        const body = await request.json().catch(() => null);
        const parsed = schema.safeParse(body);
        if (!parsed.success) {
          return new Response(
            JSON.stringify({ error: parsed.error.issues[0]?.message ?? "Invalid enquiry data" }),
            { status: 400, headers: CORS_HEADERS },
          );
        }

        const admin = getSupabaseAdmin();
        const d = parsed.data;
        const { data, error } = await admin
          .from("academy_enquiries")
          .insert({
            academy_slug: d.academy_slug,
            course_id: d.course_id || null,
            course_name: d.course_name || null,
            name: d.name,
            mobile: d.mobile,
            email: d.email || null,
            city: d.city || null,
            preferred_mode: d.preferred_mode,
            message: d.message || null,
          })
          .select("id, created_at")
          .single();

        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 400,
            headers: CORS_HEADERS,
          });
        }

        // Best-effort CRM lead capture so counselling team sees academy enquiries immediately
        try {
          await admin.from("leads").insert({
            full_name: d.name,
            phone: d.mobile,
            email: d.email || null,
            city: d.city || null,
            source: "website",
            stage: "new",
            notes: `Partner Academy Enquiry (${d.academy_slug}) · Course: ${d.course_name || "General"} · Mode: ${d.preferred_mode}${d.message ? " · " + d.message : ""}`,
          });
        } catch {
          // do not fail public enquiry submission if lead insert hits optional constraint
        }

        return new Response(JSON.stringify({ ok: true, id: data.id }), {
          status: 200,
          headers: CORS_HEADERS,
        });
      },
    },
  },
});
