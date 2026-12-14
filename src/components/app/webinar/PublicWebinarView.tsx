import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  Calendar,
  Clock,
  Users,
  Video,
  CheckCircle2,
  ExternalLink,
  Play,
  Film,
} from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ShareButtons } from "@/components/marketing/ShareButtons";
import {
  fetchWebinarTrackerConfig,
  initWebinarTrackers,
  trackWebinarEvent,
  type WebinarTrackerConfig,
} from "@/lib/webinar-analytics";

const formSchema = z.object({
  full_name: z.string().trim().min(2, "Name is required").max(120),
  email: z.string().trim().email("Valid email required").max(200),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
});

export function PublicWebinarView({
  slug,
  search = {},
}: {
  slug: string;
  search?: { utm_source?: string; utm_medium?: string; utm_campaign?: string };
}) {
  const [form, setForm] = React.useState({ full_name: "", email: "", phone: "", city: "" });
  const [done, setDone] = React.useState(false);
  const [externalJoinUrl, setExternalJoinUrl] = React.useState<string | null>(null);
  const [trackerCfg, setTrackerCfg] = React.useState<WebinarTrackerConfig | null>(null);

  const webinar = useQuery({
    queryKey: ["pub-webinar", slug],
    queryFn: async () => {
      // Never select join_url publicly before registration/join authorization
      const { data, error } = await supabase
        .from("webinars")
        .select(
          "id, title, slug, description, host_name, scheduled_at, duration_minutes, capacity, platform, status, cover_url, recording_status, recording_url, analytics_enabled",
        )
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const seats = useQuery({
    queryKey: ["pub-webinar-seats", webinar.data?.id],
    enabled: Boolean(webinar.data?.id),
    queryFn: async () => {
      const { data } = await supabase.rpc("webinar_seats_taken", {
        _webinar_id: webinar.data!.id,
      });
      return (data as number) ?? 0;
    },
    refetchInterval: 30000,
  });

  // Load & fire per-webinar analytics ONLY when analytics_enabled === true
  React.useEffect(() => {
    if (!webinar.data?.id) return;
    fetchWebinarTrackerConfig(webinar.data.id).then((cfg) => {
      setTrackerCfg(cfg);
      if (cfg?.analytics_enabled) {
        initWebinarTrackers(cfg);
        trackWebinarEvent(cfg, "webinar_page_view", {
          webinar_id: webinar.data!.id,
          slug,
        });
        fetch("/api/public/webinar-tracker-event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ webinar_id: webinar.data!.id, event: "webinar_page_view" }),
        }).catch(() => {});
      }
    });
  }, [webinar.data?.id, slug]);

  const register = useMutation({
    mutationFn: async () => {
      const parsed = formSchema.parse(form);
      if (!webinar.data) throw new Error("Webinar not found");
      const { data, error } = await supabase
        .from("webinar_registrations")
        .insert({
          webinar_id: webinar.data.id,
          full_name: parsed.full_name,
          email: parsed.email,
          phone: parsed.phone || null,
          city: parsed.city || null,
          utm_source: search.utm_source ?? null,
          utm_medium: search.utm_medium ?? null,
          utm_campaign: search.utm_campaign ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;

      try {
        localStorage.setItem(
          `mma_webinar_reg_${slug}`,
          JSON.stringify({
            registration_id: data.id,
            full_name: parsed.full_name,
            email: parsed.email,
          }),
        );
      } catch {
        // ignore storage errors
      }

      // Trigger safe public post-registration hook (WhatsApp, Email, Slack, HubSpot, custom webhook)
      fetch("/api/public/webinar-on-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registration_id: data.id }),
      }).catch(() => {});

      if (webinar.data.platform !== "native") {
        const res = await fetch("/api/public/webinar-attend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ webinar_id: webinar.data.id, registration_id: data.id }),
        }).catch(() => null);
        if (res?.ok) {
          const json = await res.json().catch(() => null);
          if (json?.join_url) setExternalJoinUrl(json.join_url);
        }
      }

      trackWebinarEvent(trackerCfg, "webinar_registered", {
        webinar_id: webinar.data.id,
        slug,
      });
    },
    onSuccess: () => {
      setDone(true);
      toast.success("You're registered!");
    },
    onError: (e: any) => {
      const msg = e?.message ?? "Registration failed";
      if (msg.toLowerCase().includes("capacity")) {
        toast.error("Sorry — this webinar is now full.");
      } else if (msg.includes("duplicate") || msg.includes("unique")) {
        toast.error("You are already registered with this email.");
      } else {
        toast.error(msg);
      }
    },
  });

  if (webinar.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }
  if (!webinar.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="max-w-md p-10 text-center">
          <h1 className="font-display text-2xl">Webinar not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This registration link is invalid or the event has been removed.
          </p>
        </Card>
      </div>
    );
  }

  const w = webinar.data;
  const isCancelled = w.status === "cancelled";
  const isCompleted = w.status === "completed";
  const taken = seats.data ?? 0;
  const remaining = Math.max(0, w.capacity - taken);
  const fillPct = w.capacity ? Math.min(100, Math.round((taken / w.capacity) * 100)) : 0;
  const isFull = remaining <= 0;
  const minsUntil = (new Date(w.scheduled_at).getTime() - Date.now()) / 60000;
  const isNative = w.platform === "native";
  const joinOpen =
    w.status === "live" || (minsUntil <= 30 && minsUntil >= -((w.duration_minutes ?? 60) + 30));

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 lg:grid-cols-2 lg:py-20">
        <div>
          <Badge variant="outline" className="border-gold/40 capitalize text-gold">
            {w.platform === "native" ? "MMA Live Classroom" : w.platform.replace("_", " ")} · Live Session
          </Badge>
          <h1 className="mt-4 font-display text-4xl leading-tight md:text-5xl">{w.title}</h1>
          {w.host_name && (
            <p className="mt-2 text-sm text-muted-foreground">
              Hosted by <span className="text-foreground">{w.host_name}</span>
            </p>
          )}
          {w.description && (
            <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
              {w.description}
            </p>
          )}

          <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-border/50 bg-card/40 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Calendar className="h-3.5 w-3.5" /> Date & time
              </div>
              <div className="mt-1 font-medium">
                {format(new Date(w.scheduled_at), "dd MMM yyyy, HH:mm")}
              </div>
            </div>
            <div className="rounded-xl border border-border/50 bg-card/40 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5" /> Duration
              </div>
              <div className="mt-1 font-medium">{w.duration_minutes} minutes</div>
            </div>
            <div className="col-span-2 rounded-xl border border-border/50 bg-card/40 p-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-2">
                  <Users className="h-3.5 w-3.5" /> Seats
                </span>
                <span className={isFull ? "font-medium text-rose-400" : "font-medium text-foreground"}>
                  {isFull ? "Sold out" : `${remaining} of ${w.capacity} left`}
                </span>
              </div>
              <Progress value={fillPct} className="mt-2 h-1.5" />
            </div>
            <div className="col-span-2 rounded-xl border border-border/50 bg-card/40 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Video className="h-3.5 w-3.5" /> Format
              </div>
              <div className="mt-1 font-medium">
                {isNative ? "Interactive Live Classroom (Recording Included)" : "Live online"}
              </div>
            </div>
          </div>
        </div>

        <Card className="glass h-fit p-7">
          {done ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/15">
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              </div>
              <h2 className="font-display text-2xl">You're in!</h2>
              <p className="text-sm text-muted-foreground">
                We've saved your spot for <span className="text-foreground">{w.title}</span> on{" "}
                {format(new Date(w.scheduled_at), "dd MMM, HH:mm")}. We'll send a reminder 24 hours and 1 hour before it starts.
              </p>
              {isNative ? (
                <Link to="/webinar/$slug/room" params={{ slug }} className="block">
                  <Button className="w-full bg-gradient-gold text-background shadow-gold">
                    <Play className="mr-1.5 h-4 w-4" /> Enter Live Classroom
                  </Button>
                </Link>
              ) : (
                externalJoinUrl && (
                  <a href={externalJoinUrl} target="_blank" rel="noreferrer" className="block">
                    <Button className="w-full bg-gradient-gold text-background shadow-gold">
                      <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open Join Link
                    </Button>
                  </a>
                )
              )}
              <div className="border-t border-border/40 pt-4">
                <p className="mb-3 text-xs text-muted-foreground">Help a friend grab a seat too</p>
                <ShareButtons
                  url={typeof window !== "undefined" ? window.location.href.split("?")[0] : ""}
                  title={`Free webinar: ${w.title}`}
                  text={`I just registered for "${w.title}" on ${format(new Date(w.scheduled_at), "dd MMM, HH:mm")}. Join me!`}
                  variant="compact"
                  className="justify-center"
                />
              </div>
            </div>
          ) : isCancelled ? (
            <div className="text-center">
              <h2 className="font-display text-xl">Event cancelled</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                This webinar has been cancelled. Please follow us for upcoming sessions.
              </p>
            </div>
          ) : isCompleted ? (
            <div className="space-y-4 text-center">
              <Film className="mx-auto h-10 w-10 text-gold" />
              <h2 className="font-display text-xl">This webinar has ended</h2>
              {w.recording_url ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    The full session recording is now available on Google Drive.
                  </p>
                  <a
                    href={w.recording_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block"
                    onClick={() => {
                      trackWebinarEvent(trackerCfg, "webinar_recording_watched", {
                        webinar_id: w.id,
                        slug,
                      });
                    }}
                  >
                    <Button className="w-full bg-gradient-gold text-background shadow-gold">
                      <ExternalLink className="mr-1.5 h-4 w-4" /> Watch Session Recording
                    </Button>
                  </a>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">
                  Registration is closed. Recording will be shared shortly with registered students.
                </p>
              )}
            </div>
          ) : isFull ? (
            <div className="text-center">
              <h2 className="font-display text-xl">Sold out</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                All {w.capacity} seats have been taken.
              </p>
            </div>
          ) : (
            <>
              <h2 className="font-display text-2xl">Reserve your seat</h2>
              <p className="mt-1 text-sm text-muted-foreground">It's free. Takes 30 seconds.</p>
              {joinOpen && (
                <Link to="/webinar/$slug/room" params={{ slug }} className="mt-3 block">
                  <div className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    <span>Already registered? Session is live — enter classroom now.</span>
                    <Play className="h-3.5 w-3.5" />
                  </div>
                </Link>
              )}
              <form
                className="mt-5 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  register.mutate();
                }}
              >
                <div>
                  <Label>Full name *</Label>
                  <Input
                    required
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label>Email *</Label>
                  <Input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Phone</Label>
                    <Input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label>City</Label>
                    <Input
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={register.isPending}
                  className="mt-2 w-full bg-gradient-gold text-background shadow-gold"
                >
                  {register.isPending ? "Reserving…" : "Reserve my seat →"}
                </Button>
                <p className="text-center text-[10px] text-muted-foreground">
                  By registering you agree to receive event updates.
                </p>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
