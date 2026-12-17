import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { PublicWebinarView } from "@/components/app/webinar/PublicWebinarView";
import { PartnerAcademyLoaderView } from "@/routes/academies.$slug";

const detectSlugHostMode = createServerFn({ method: "GET" }).handler(async () => {
  const req = getRequest();
  const rawHost =
    req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const host = rawHost.split(":")[0].toLowerCase();
  if (host === "webinar.makemeartist.com" || host.startsWith("webinar.")) {
    return "webinar" as const;
  }
  if (host === "makemeartist.com" || host === "www.makemeartist.com") {
    return "makemeartist" as const;
  }
  return "other" as const;
});

export const Route = createFileRoute("/$slug/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { utm_source?: string; utm_medium?: string; utm_campaign?: string; review?: string } => ({
    utm_source: (s.utm_source as string) || undefined,
    utm_medium: (s.utm_medium as string) || undefined,
    utm_campaign: (s.utm_campaign as string) || undefined,
    review: (s.review as string) || undefined,
  }),
  beforeLoad: async () => {
    const mode = await detectSlugHostMode();
    if (mode === "other") throw notFound();
    return { hostMode: mode };
  },
  loader: async ({ context }) => ({ hostMode: context.hostMode }),
  component: SubdomainSlugPage,
});

function SubdomainSlugPage() {
  const { slug } = Route.useParams();
  const search = Route.useSearch();
  const { hostMode } = Route.useLoaderData();

  if (hostMode === "makemeartist") {
    return (
      <PartnerAcademyLoaderView
        slug={slug}
        reviewToken={search.review}
        isMainMakemeartistHost={true}
      />
    );
  }
  return <PublicWebinarView slug={slug} search={search} />;
}
