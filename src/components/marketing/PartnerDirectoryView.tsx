import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  ArrowUpRight,
  Phone,
  MessageCircle,
  Sparkles,
  GraduationCap,
  Search,
  Clock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MarketingHeader } from "@/components/marketing/MarketingHeader";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatWhatsAppHref, normalizeThemeConfig } from "@/lib/partner-academy-themes";

export function PartnerDirectoryView({ isMainHost = false }: { isMainHost?: boolean }) {
  const [search, setSearch] = React.useState("");

  const { data: globalSettings } = useQuery({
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

  const { data: academies = [], isLoading } = useQuery({
    queryKey: ["partner-academies-public"],
    queryFn: async () => {
      const { data } = await supabase
        .from("partner_academies")
        .select("id, name, slug, city, locality, address, logo_url, hero_image_url, tagline, theme_config, approval_status")
        .eq("is_active", true)
        .in("approval_status", ["approved", "published"])
        .order("created_at", { ascending: true });
      return data ?? [];
    },
  });

  const { data: courses = [] } = useQuery({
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

  const filtered = academies.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      (a.city ?? "").toLowerCase().includes(q) ||
      (a.locality ?? "").toLowerCase().includes(q)
    );
  });

  const commonPhone = globalSettings?.common_phone || "+91 98290 00000";
  const commonWa = globalSettings?.common_whatsapp || commonPhone;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <MarketingHeader />

      {/* Editorial Hero */}
      <section className="relative overflow-hidden border-b border-border/40 py-20 md:py-24">
        <div className="absolute inset-0 -z-10 bg-gradient-noir" />
        <div className="mx-auto max-w-7xl px-5">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-card/60 px-4 py-1.5 text-xs uppercase tracking-[0.2em] text-gold">
              <Sparkles className="h-3.5 w-3.5" /> Make Me Artist · Authorized Partner Academies
            </div>
            <h1 className="font-display text-4xl leading-tight md:text-6xl">
              Luxury Beauty Education Across <span className="text-gradient-gold">India&apos;s Premier Studios</span>
            </h1>
            <p className="mt-4 text-base text-muted-foreground md:text-lg">
              Explore our certified partner academies featuring standardized 1-Month Pro Diplomas &amp; 2–7 Day Short-Term Courses with Superprofile instant enrollment.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <a
                href={formatWhatsAppHref(commonWa, "Hi Make Me Artist, I need admissions guidance.")}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-gradient-gold px-6 py-3 text-sm font-semibold text-background shadow-gold hover:opacity-90"
              >
                <MessageCircle className="h-4 w-4" /> Central Admissions WhatsApp
              </a>
              <a
                href={`tel:${commonPhone.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-2 rounded-lg border border-border px-6 py-3 text-sm font-medium hover:bg-card"
              >
                <Phone className="h-4 w-4 text-gold" /> {commonPhone}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Partner Academy Directory */}
      <section className="mx-auto max-w-7xl px-5 py-16 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
              Partner Network ({academies.length})
            </div>
            <h2 className="mt-1 font-display text-3xl">Find an Authorized Academy Campus</h2>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search city, locality, or academy…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading partner campuses…</div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((a) => {
              const t = normalizeThemeConfig(a.theme_config);
              return (
                <Link
                  key={a.id}
                  to={isMainHost ? "/$slug" : "/academies/$slug"}
                  params={{ slug: a.slug }}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border/50 bg-card/50 transition-all duration-300 hover:-translate-y-1 hover:border-gold/50 hover:shadow-gold"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden">
                    <img
                      src={
                        a.hero_image_url ||
                        "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=900&q=80"
                      }
                      alt={a.name}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                    <div className="absolute left-4 top-4 flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md"
                        style={{
                          backgroundColor: "rgba(13,12,11,0.75)",
                          color: t.primary_color,
                          border: `1px solid ${t.primary_color}66`,
                        }}
                      >
                        <MapPin className="h-3 w-3" /> {[a.locality, a.city].filter(Boolean).join(", ") || "Campus"}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-5 space-y-3">
                    <div>
                      <h3 className="font-display text-xl leading-snug group-hover:text-gold transition-colors">
                        {a.name}
                      </h3>
                      <p className="mt-1.5 text-xs text-muted-foreground line-clamp-2">
                        {a.tagline || a.address}
                      </p>
                    </div>
                    <div className="flex items-center justify-between border-t border-border/40 pt-3 text-xs">
                      <span className="font-mono text-[11px] text-muted-foreground">/{a.slug}</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-gold">
                        Visit Campus <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* 10 Flagship Courses Summary */}
      <section className="border-t border-border/40 bg-card/20 py-16">
        <div className="mx-auto max-w-7xl px-5 space-y-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
              <GraduationCap className="h-4 w-4" /> Standardized National Curriculum
            </div>
            <h2 className="mt-1 font-display text-3xl">10 Signature Courses Across Every Partner Studio</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {courses.map((c) => (
              <div key={c.id} className="glass rounded-xl p-4 flex flex-col justify-between gap-3">
                <div>
                  <Badge variant="outline" className="text-[10px] border-gold/40 text-gold">
                    <Clock className="mr-1 h-2.5 w-2.5" /> {c.duration_label}
                  </Badge>
                  <h3 className="mt-2 font-display text-base font-semibold">{c.title}</h3>
                  <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">{c.short_summary}</p>
                </div>
                <a
                  href={c.superprofile_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-gold px-3 py-2 text-xs font-semibold text-background"
                >
                  Enroll Now <ArrowUpRight className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      <MarketingFooter />
    </div>
  );
}
