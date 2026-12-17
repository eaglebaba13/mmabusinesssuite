import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Logo } from "@/components/brand/Logo";
import { SocialIcons } from "@/components/marketing/SocialIcons";
import { supabase } from "@/integrations/supabase/client";

export function MarketingFooter() {
  const { data: org } = useQuery({
    queryKey: ["org-settings-public"],
    queryFn: async () => {
      const { data } = await supabase
        .from("org_settings")
        .select("facebook_url, instagram_url, youtube_url, linkedin_url, twitter_url, whatsapp_number")
        .eq("id", 1)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  const { data: globalSettings } = useQuery({
    queryKey: ["global-settings-public"],
    queryFn: async () => {
      const { data } = await supabase
        .from("global_settings")
        .select("common_phone, common_whatsapp")
        .eq("id", 1)
        .maybeSingle();
      return data;
    },
    staleTime: 60_000,
  });

  const { data: partners = [] } = useQuery({
    queryKey: ["partner-academies-footer"],
    queryFn: async () => {
      const { data } = await supabase
        .from("partner_academies")
        .select("id, name, slug")
        .eq("is_active", true)
        .in("approval_status", ["approved", "published"])
        .order("created_at", { ascending: true })
        .limit(8);
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const isMainMakemeartist =
    typeof window !== "undefined" &&
    (window.location.hostname === "makemeartist.com" ||
      window.location.hostname === "www.makemeartist.com");

  return (
    <footer className="border-t border-border/40 bg-background">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 md:grid-cols-4 md:px-6">
        <div className="space-y-3">
          <Logo />
          <p className="text-sm text-muted-foreground">
            The luxury operating system &amp; academy network for beauty founders across India.
          </p>
          {globalSettings?.common_phone && (
            <p className="text-xs text-gold">
              Central Admissions: {globalSettings.common_phone}
            </p>
          )}
          <SocialIcons org={org} className="pt-2" />
        </div>
        <div>
          <h4 className="mb-3 text-sm font-semibold text-foreground">Platform</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li><Link to="/" className="hover:text-foreground">Overview</Link></li>
            <li><Link to="/academies" className="hover:text-foreground">Partner Academies</Link></li>
            <li><Link to="/pricing" className="hover:text-foreground">Pricing</Link></li>
            <li><Link to="/login" className="hover:text-foreground">Sign in</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="mb-3 text-sm font-semibold text-foreground">Partner Academies</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            {partners.map((p) => (
              <li key={p.id}>
                <Link
                  to={isMainMakemeartist ? "/$slug" : "/academies/$slug"}
                  params={{ slug: p.slug }}
                  className="hover:text-foreground"
                >
                  {p.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="mb-3 text-sm font-semibold text-foreground">Suites</h4>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>CRM &amp; Lead Pipeline</li>
            <li>Franchise &amp; ROI Engine</li>
            <li>Partner Theme Studio</li>
            <li>Webinars &amp; Live Classes</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border/40 py-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Make Me Artist &amp; MMA Business Suite.
      </div>
    </footer>
  );
}
