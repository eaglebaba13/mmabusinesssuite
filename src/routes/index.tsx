import * as React from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Calendar, Play, Film, Sparkles, LogIn, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { WebinarHubDashboard } from "@/components/app/webinar/WebinarHubDashboard";
import { PartnerDirectoryView } from "@/components/marketing/PartnerDirectoryView";

const detectRootHost = createServerFn({ method: "GET" }).handler(async () => {
  const req = getRequest();
  const rawHost =
    req?.headers.get("x-forwarded-host") || req?.headers.get("host") || "";
  const host = rawHost.split(":")[0].toLowerCase();
  if (host === "webinar.makemeartist.com" || host.startsWith("webinar.")) {
    return { mode: "webinar" as const };
  }
  if (host === "makemeartist.com" || host === "www.makemeartist.com") {
    return { mode: "makemeartist" as const };
  }
  return { mode: "suite" as const };
});

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const { mode } = await detectRootHost();
    if (mode === "suite") {
      throw redirect({ to: "/login" });
    }
    return { mode };
  },
  loader: async ({ context }) => ({ mode: context.mode }),
  head: () => ({
    meta: [{ title: "Make Me Artist — Partner Academies & Live Masterclasses" }],
  }),
  component: RootHostRouter,
});

function RootHostRouter() {
  const { mode } = Route.useLoaderData();
  if (mode === "makemeartist") {
    return <PartnerDirectoryView isMainHost={true} />;
  }
  return <WebinarSubdomainHome />;
}

function WebinarSubdomainHome() {
  const { isAuthenticated, loading, isAdmin, hasAnyRole } = useAuth();
  const canManageHub = isAuthenticated && (isAdmin || hasAnyRole(["webinar", "trainer"]));

  const publicList = useQuery({
    queryKey: ["public-webinar-hub-list"],
    enabled: !loading && !canManageHub,
    queryFn: async () => {
      const { data } = await supabase
        .from("webinars")
        .select(
          "id, title, slug, description, host_name, scheduled_at, duration_minutes, platform, status, recording_url, recording_status",
        )
        .in("status", ["scheduled", "live", "completed"])
        .order("scheduled_at", { ascending: false })
        .limit(24);
      return data ?? [];
    },
  });

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="font-display text-2xl text-gradient-gold">Loading MMA Webinar Hub…</div>
      </div>
    );
  }

  if (canManageHub) {
    return <WebinarHubDashboard mode="subdomain" />;
  }

  const upcoming = (publicList.data ?? []).filter((w: any) => w.status === "scheduled" || w.status === "live");
  const replays = (publicList.data ?? []).filter((w: any) => w.status === "completed" && w.recording_url);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border/50 bg-card/40 backdrop-blur px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-gold shadow-gold">
              <Sparkles className="h-5 w-5 text-background" />
            </div>
            <div>
              <div className="font-display text-lg font-semibold leading-none">
                Make Me Artist <span className="text-gradient-gold">Webinars</span>
              </div>
              <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Live Masterclasses & Replays
              </div>
            </div>
          </div>
          <Link to="/login">
            <Button size="sm" variant="outline">
              <LogIn className="mr-1.5 h-3.5 w-3.5" /> Host / Trainer Sign In
            </Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-12">
        <section>
          <h1 className="font-display text-3xl md:text-4xl">Upcoming & Live Sessions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Reserve your seat for upcoming masterclasses or join active live rooms.
          </p>
          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((w: any) => (
              <Card key={w.id} className="glass hover-gold-glow p-5 flex flex-col justify-between gap-4">
                <div>
                  <Badge
                    variant="outline"
                    className={
                      w.status === "live"
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400 animate-pulse"
                        : "border-gold/40 text-gold"
                    }
                  >
                    {w.status === "live" ? "LIVE NOW" : "Upcoming"}
                  </Badge>
                  <h2 className="mt-3 font-display text-xl leading-tight">{w.title}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {w.host_name || "Make Me Artist"} · {format(new Date(w.scheduled_at), "dd MMM yyyy, HH:mm")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link to="/webinar/$slug" params={{ slug: w.slug }} className="flex-1">
                    <Button className="w-full bg-gradient-gold text-background shadow-gold" size="sm">
                      <Calendar className="mr-1.5 h-3.5 w-3.5" />
                      {w.status === "live" ? "Register / Join" : "Reserve Seat"}
                    </Button>
                  </Link>
                  {w.status === "live" && (
                    <Link to="/webinar/$slug/room" params={{ slug: w.slug }}>
                      <Button size="sm" variant="outline">
                        <Play className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  )}
                </div>
              </Card>
            ))}
            {upcoming.length === 0 && (
              <Card className="col-span-full p-8 text-center text-sm text-muted-foreground">
                No upcoming webinars scheduled at the moment.
              </Card>
            )}
          </div>
        </section>

        {replays.length > 0 && (
          <section>
            <h2 className="font-display text-2xl flex items-center gap-2">
              <Film className="h-5 w-5 text-gold" /> Training Replay Library
            </h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {replays.map((w: any) => (
                <Card key={w.id} className="glass p-5 flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg">{w.title}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Recorded {format(new Date(w.scheduled_at), "dd MMM yyyy")}
                    </p>
                  </div>
                  <a href={w.recording_url} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline" className="w-full">
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Watch Recording
                    </Button>
                  </a>
                </Card>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
