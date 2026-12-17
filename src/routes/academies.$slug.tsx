import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { PartnerAcademyLanding } from "@/components/marketing/PartnerAcademyLanding";
import type { PartnerAcademyRow } from "@/lib/partner-academy-themes";

export const Route = createFileRoute("/academies/$slug")({
  validateSearch: (s: Record<string, unknown>): { review?: string } => ({
    review: typeof s.review === "string" && s.review ? s.review : undefined,
  }),
  head: ({ params }) => ({
    meta: [{ title: `${params.slug.replace(/-/g, " ")} — Make Me Artist Partner Academy` }],
  }),
  component: PartnerAcademyPage,
});

export function PartnerAcademyLoaderView({
  slug,
  reviewToken,
  isMainMakemeartistHost = false,
}: {
  slug: string;
  reviewToken?: string;
  isMainMakemeartistHost?: boolean;
}) {
  const { isAdmin, hasAnyRole } = useAuth();
  const canPreviewDrafts = isAdmin || hasAnyRole(["academy_admin", "white_label"]);

  const academyQuery = useQuery({
    queryKey: ["partner-academy-page", slug, reviewToken ?? "", canPreviewDrafts],
    queryFn: async (): Promise<Partial<PartnerAcademyRow> | null> => {
      if (reviewToken) {
        const { data } = await supabase.rpc("get_partner_academy_by_review_token", {
          _slug: slug,
          _token: reviewToken,
        });
        if (data && data.length > 0) return data[0];
      }

      const { data } = await supabase
        .from("partner_academies")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();

      if (!data) return null;
      if (
        !canPreviewDrafts &&
        (!data.is_active || !["approved", "published"].includes(data.approval_status))
      ) {
        return null;
      }
      return data;
    },
  });

  const coursesQuery = useQuery({
    queryKey: ["academy-courses-public"],
    queryFn: async () => {
      const { data } = await supabase
        .from("academy_courses")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true });
      return data ?? [];
    },
  });

  const globalQuery = useQuery({
    queryKey: ["global-settings-public"],
    queryFn: async () => {
      const { data } = await supabase
        .from("global_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      return data;
    },
  });

  const dirQuery = useQuery({
    queryKey: ["partner-academies-public-list"],
    queryFn: async () => {
      const { data } = await supabase
        .from("partner_academies")
        .select("id, name, slug, city, locality")
        .eq("is_active", true)
        .in("approval_status", ["approved", "published"])
        .order("created_at", { ascending: true });
      return data ?? [];
    },
  });

  if (academyQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
        Loading academy experience…
      </div>
    );
  }

  if (!academyQuery.data || !academyQuery.data.name || !academyQuery.data.slug) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4 text-center">
        <div className="max-w-md space-y-3">
          <h1 className="font-display text-4xl text-gradient-gold">Academy Not Found</h1>
          <p className="text-sm text-muted-foreground">
            This partner academy page is either unpublished or the URL slug is incorrect.
          </p>
        </div>
      </div>
    );
  }

  return (
    <PartnerAcademyLanding
      academy={{ ...academyQuery.data, name: academyQuery.data.name, slug: academyQuery.data.slug }}
      courses={coursesQuery.data ?? []}
      globalSettings={globalQuery.data ?? null}
      partnerDirectory={dirQuery.data ?? []}
      reviewToken={reviewToken}
      isMainMakemeartistHost={isMainMakemeartistHost}
      onReviewCompleted={() => academyQuery.refetch()}
    />
  );
}

function PartnerAcademyPage() {
  const { slug } = Route.useParams();
  const { review } = Route.useSearch();
  return <PartnerAcademyLoaderView slug={slug} reviewToken={review} />;
}
