import { createFileRoute } from "@tanstack/react-router";
import { PublicWebinarView } from "@/components/app/webinar/PublicWebinarView";

export const Route = createFileRoute("/webinar/$slug/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { utm_source?: string; utm_medium?: string; utm_campaign?: string } => ({
    utm_source: (s.utm_source as string) || undefined,
    utm_medium: (s.utm_medium as string) || undefined,
    utm_campaign: (s.utm_campaign as string) || undefined,
  }),
  head: ({ params }) => ({
    meta: [
      { title: `Register · ${params.slug} — MMA Webinar` },
      { name: "description", content: "Register for our upcoming live webinar." },
    ],
  }),
  component: WebinarSlugPage,
});

function WebinarSlugPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  return <PublicWebinarView slug={slug} search={search} />;
}
