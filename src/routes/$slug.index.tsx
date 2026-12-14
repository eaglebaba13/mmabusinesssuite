import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { PublicWebinarView } from "@/components/app/webinar/PublicWebinarView";

const assertWebinarHost = createServerFn({ method: "GET" }).handler(async () => {
  const req = getRequest();
  const rawHost =
    req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const host = rawHost.split(":")[0].toLowerCase();
  return host === "webinar.makemeartist.com" || host.startsWith("webinar.");
});

export const Route = createFileRoute("/$slug/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { utm_source?: string; utm_medium?: string; utm_campaign?: string } => ({
    utm_source: (s.utm_source as string) || undefined,
    utm_medium: (s.utm_medium as string) || undefined,
    utm_campaign: (s.utm_campaign as string) || undefined,
  }),
  beforeLoad: async () => {
    const isWebinarHost = await assertWebinarHost();
    if (!isWebinarHost) throw notFound();
  },
  component: SubdomainSlugPage,
});

function SubdomainSlugPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  return <PublicWebinarView slug={slug} search={search} />;
}
