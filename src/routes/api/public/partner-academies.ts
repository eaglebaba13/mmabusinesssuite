import { createFileRoute } from "@tanstack/react-router";
import { getSupabaseAdmin } from "@/lib/webinar-server.server";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

export const Route = createFileRoute("/api/public/partner-academies")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const slug = url.searchParams.get("slug")?.trim() || null;
          const admin = getSupabaseAdmin();

          const [{ data: globalSettings }, { data: courses }] = await Promise.all([
            admin
              .from("global_settings")
              .select("common_phone, common_whatsapp, default_superprofile_url, common_footer_logo_url, updated_at")
              .eq("id", 1)
              .maybeSingle(),
            admin
              .from("academy_courses")
              .select(
                "id, slug, title, category_group, duration_label, short_summary, modules, thumbnail_url, superprofile_url, sort_order",
              )
              .eq("is_active", true)
              .order("sort_order", { ascending: true }),
          ]);

          if (slug) {
            const { data: academy } = await admin
              .from("partner_academies")
              .select(
                "id, name, slug, city, locality, address, map_url, local_email, logo_url, hero_image_url, founder_image_url, gallery_images, tagline, about_story, highlights, theme_config, course_overrides, approval_status, is_active",
              )
              .eq("slug", slug)
              .eq("is_active", true)
              .in("approval_status", ["approved", "published"])
              .maybeSingle();

            if (!academy) {
              return new Response(JSON.stringify({ error: "Partner academy not found" }), {
                status: 404,
                headers: CORS_HEADERS,
              });
            }

            return new Response(
              JSON.stringify({
                global_settings: globalSettings,
                academy,
                courses: courses ?? [],
              }),
              { status: 200, headers: CORS_HEADERS },
            );
          }

          const { data: academies } = await admin
            .from("partner_academies")
            .select(
              "id, name, slug, city, locality, address, logo_url, hero_image_url, tagline, theme_config, approval_status",
            )
            .eq("is_active", true)
            .in("approval_status", ["approved", "published"])
            .order("created_at", { ascending: true });

          return new Response(
            JSON.stringify({
              global_settings: globalSettings,
              academies: academies ?? [],
              courses: courses ?? [],
            }),
            { status: 200, headers: CORS_HEADERS },
          );
        } catch (err: any) {
          return new Response(
            JSON.stringify({ error: err?.message ?? "Failed to fetch partner academies" }),
            { status: 500, headers: CORS_HEADERS },
          );
        }
      },
    },
  },
});
