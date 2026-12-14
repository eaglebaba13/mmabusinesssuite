import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, isSameDay, startOfWeek } from "date-fns";
import {
  Video,
  Calendar,
  Upload,
  LayoutDashboard,
  ListVideo,
  Film,
  Send,
  PlugZap,
  BookOpen,
  Copy,
  ExternalLink,
  Cloud,
  CheckCircle2,
  Users,
  Play,
  Sparkles,
  LogOut,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useAuth } from "@/lib/auth-context";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { ImportButton } from "@/components/app/ImportButton";
import { WebinarCreateModal, type WebinarPresetMode } from "./WebinarCreateModal";
import { ShareRecordingDialog } from "./ShareRecordingDialog";
import { WebinarIntegrationsPanel } from "./WebinarIntegrationsPanel";
import { WebinarSetupGuideContent } from "./WebinarSetupGuideContent";

type HubSection = "dashboard" | "webinars" | "recordings" | "autoshare" | "integrations" | "guide";

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  live: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 animate-pulse",
  completed: "bg-gold/15 text-gold border-gold/30",
  cancelled: "bg-rose-500/15 text-rose-400 border-rose-500/30",
};

export function WebinarHubDashboard({
  mode = "suite",
  initialSection = "dashboard",
}: {
  mode?: "suite" | "subdomain";
  initialSection?: HubSection;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, signOut } = useAuth();
  const [section, setSection] = React.useState<HubSection>(initialSection);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [createMode, setCreateMode] = React.useState<WebinarPresetMode>("scheduled");
  const [shareTarget, setShareTarget] = React.useState<any | null>(null);
  const [selectedDay, setSelectedDay] = React.useState<Date>(new Date());

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const integ = new URLSearchParams(window.location.search).get("integration");
    if (integ === "google_connected") {
      toast.success("Google Drive & Calendar connected!");
      setSection("integrations");
    } else if (integ === "google_error" || integ === "google_missing_refresh_token") {
      toast.error("Google Drive authorization was not completed. Please try again.");
      setSection("integrations");
    }
  }, []);

  const webinarsQuery = useQuery({
    queryKey: ["webinars"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("webinars")
        .select("*, webinar_registrations(id, attended)")
        .order("scheduled_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const integrationsQuery = useQuery({
    queryKey: ["webinar-global-integrations-meta"],
    queryFn: async () => {
      const { data } = await supabase
        .from("webinar_global_integrations")
        .select(
          "google_drive_connected, google_connected_email, google_drive_folder_id, google_calendar_enabled, slack_enabled, hubspot_enabled, whatsapp_enabled",
        )
        .eq("id", 1)
        .maybeSingle();
      return data;
    },
  });

  const toggleWebinarSetting = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Database["public"]["Tables"]["webinars"]["Update"];
    }) => {
      const { error } = await supabase.from("webinars").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["webinars"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const webinars = webinarsQuery.data ?? [];
  const driveConnected = Boolean(integrationsQuery.data?.google_drive_connected);
  const recordings = webinars.filter((w: any) => Boolean(w.recording_url));

  const weekStart = startOfWeek(selectedDay, { weekStartsOn: 1 });
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const daySessions = webinars.filter((w: any) =>
    isSameDay(new Date(w.scheduled_at), selectedDay),
  );

  const openQuickCreate = (preset: WebinarPresetMode) => {
    setCreateMode(preset);
    setCreateOpen(true);
  };

  const getPublicRegUrl = (slug: string) => {
    if (mode === "subdomain") return `https://webinar.makemeartist.com/${slug}`;
    return `${typeof window !== "undefined" ? window.location.origin : "https://besuite.makemeartist.com"}/webinar/${slug}`;
  };

  const copyRegLink = (slug: string) => {
    navigator.clipboard.writeText(getPublicRegUrl(slug));
    toast.success("Registration link copied");
  };

  const navItems: Array<{ id: HubSection; label: string; icon: any; badge?: string }> = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "webinars", label: "Webinars", icon: ListVideo, badge: String(webinars.length) },
    { id: "recordings", label: "Recordings", icon: Film, badge: String(recordings.length) },
    { id: "autoshare", label: "Auto-Share", icon: Send },
    { id: "integrations", label: "Integrations", icon: PlugZap },
    { id: "guide", label: "Setup Guide", icon: BookOpen },
  ];

  return (
    <div className={mode === "subdomain" ? "min-h-screen bg-background text-foreground" : ""}>
      {mode === "subdomain" && (
        <header className="border-b border-border/50 bg-card/50 backdrop-blur px-6 py-3.5">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-gold shadow-gold">
                <Sparkles className="h-5 w-5 text-background" />
              </div>
              <div>
                <div className="font-display text-lg font-semibold leading-none">
                  MMA <span className="text-gradient-gold">Webinar Hub</span>
                </div>
                <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                  webinar.makemeartist.com · Host Studio
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-xs">
              <Badge
                variant="outline"
                className={
                  driveConnected
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                    : "border-amber-500/40 bg-amber-500/10 text-amber-300"
                }
              >
                <Cloud className="mr-1.5 h-3 w-3" />
                {driveConnected ? "MMA Webinar Recordings · Synced" : "Drive Not Connected"}
              </Badge>
              <a href="https://besuite.makemeartist.com/app/webinars">
                <Button size="sm" variant="outline">
                  <ArrowLeft className="mr-1 h-3 w-3" /> Business Suite
                </Button>
              </a>
              {user && (
                <Button size="sm" variant="ghost" onClick={() => signOut()} title={user.email ?? ""}>
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </header>
      )}

      <div
        className={
          mode === "subdomain"
            ? "mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[220px_1fr]"
            : "grid gap-6 lg:grid-cols-[210px_1fr]"
        }
      >
        {/* Left Navigation */}
        <aside className="space-y-1.5">
          <div className="rounded-xl border border-border/50 bg-card/40 p-2 space-y-1">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    active
                      ? "bg-gradient-gold text-background font-medium shadow-gold"
                      : "text-muted-foreground hover:bg-card hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </span>
                  {item.badge && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        active ? "bg-background/20 text-background" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <Card className="glass p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Drive Sync</span>
              {driveConnected ? (
                <Badge className="bg-emerald-500/15 text-emerald-400 text-[10px]">Ready</Badge>
              ) : (
                <Badge variant="outline" className="text-amber-400 text-[10px]">Setup Needed</Badge>
              )}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {driveConnected
                ? integrationsQuery.data?.google_connected_email || "MMA Webinar Recordings"
                : "Authorize Google Drive in Integrations"}
            </div>
            {!driveConnected && (
              <Button
                size="sm"
                variant="outline"
                className="w-full h-7 text-[11px]"
                onClick={() => setSection("integrations")}
              >
                Connect Drive
              </Button>
            )}
          </Card>
        </aside>

        {/* Main Hub Area */}
        <div className="space-y-6 min-w-0">
          {section === "dashboard" && (
            <>
              {/* Top 3 Quick-Create Cards */}
              <div className="grid gap-4 md:grid-cols-3">
                <Card
                  onClick={() => openQuickCreate("instant")}
                  className="glass hover-gold-glow cursor-pointer border-gold/30 p-5 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-gold text-background shadow-gold">
                      <Video className="h-5 w-5" />
                    </div>
                    <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40 text-[10px]">
                      REC Auto-ON
                    </Badge>
                  </div>
                  <h3 className="mt-3 font-display text-lg">Instant Live Class</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Go live immediately with native Mic/Cam/Screen Share & auto-upload recording to Drive.
                  </p>
                </Card>

                <Card
                  onClick={() => openQuickCreate("scheduled")}
                  className="glass hover-gold-glow cursor-pointer p-5 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                      <Calendar className="h-5 w-5" />
                    </div>
                    <Badge variant="outline" className="text-[10px]">Calendar + Reminders</Badge>
                  </div>
                  <h3 className="mt-3 font-display text-lg">Schedule Session</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Publish registration page, sync Google Calendar & send WhatsApp T-24h / T-1h notices.
                  </p>
                </Card>

                <Card
                  onClick={() => openQuickCreate("prerecorded")}
                  className="glass hover-gold-glow cursor-pointer p-5 transition-all"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                      <Upload className="h-5 w-5" />
                    </div>
                    <Badge variant="outline" className="text-[10px]">Google Drive</Badge>
                  </div>
                  <h3 className="mt-3 font-display text-lg">Training Replay</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Attach or upload a recorded session to Google Drive and share to students.
                  </p>
                </Card>
              </div>

              {/* Weekly Calendar Strip */}
              <Card className="glass p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base">Weekly Session Calendar</h3>
                    <p className="text-xs text-muted-foreground">
                      {format(selectedDay, "EEEE, dd MMMM yyyy")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <ImportButton configKey="webinars" />
                    <Button size="sm" variant="outline" onClick={() => setSelectedDay(new Date())}>
                      Today
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-2">
                  {weekDays.map((day) => {
                    const active = isSameDay(day, selectedDay);
                    const count = webinars.filter((w: any) =>
                      isSameDay(new Date(w.scheduled_at), day),
                    ).length;
                    return (
                      <button
                        key={day.toISOString()}
                        type="button"
                        onClick={() => setSelectedDay(day)}
                        className={`rounded-xl border p-2.5 text-center transition-all ${
                          active
                            ? "border-gold bg-gold/15 text-foreground"
                            : "border-border/50 bg-background/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div className="text-[10px] uppercase">{format(day, "EEE")}</div>
                        <div className="mt-0.5 font-display text-base font-semibold">
                          {format(day, "d")}
                        </div>
                        <div className="mt-1 text-[10px]">
                          {count > 0 ? (
                            <span className="text-gold font-medium">{count} live</span>
                          ) : (
                            "—"
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {daySessions.length === 0 ? (
                    <div className="rounded-lg border border-border/40 bg-background/30 p-4 text-center text-xs text-muted-foreground">
                      No sessions scheduled for {format(selectedDay, "dd MMM")}. Showing latest sessions below.
                    </div>
                  ) : (
                    daySessions.map((w: any) => (
                      <div
                        key={w.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/40 px-4 py-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm">{w.title}</span>
                            <Badge variant="outline" className={STATUS_STYLES[w.status]}>
                              {w.status}
                            </Badge>
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {format(new Date(w.scheduled_at), "HH:mm")} · {w.duration_minutes}m ·{" "}
                            {w.host_name || "MMA Trainer"}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Link to="/webinar/$slug/room" params={{ slug: w.slug }}>
                            <Button size="sm" className="bg-gradient-gold text-background">
                              <Play className="mr-1 h-3 w-3" /> Open Classroom
                            </Button>
                          </Link>
                          <Button size="sm" variant="outline" onClick={() => copyRegLink(w.slug)}>
                            <Copy className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              {/* Recent Recordings Quick-Watch List */}
              <Card className="glass p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base">Recent Google Drive Recordings</h3>
                  <Button size="sm" variant="ghost" onClick={() => setSection("recordings")}>
                    View all
                  </Button>
                </div>
                {recordings.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Recordings uploaded after Live Class appear here automatically for quick review and student sharing.
                  </p>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {recordings.slice(0, 4).map((w: any) => (
                      <div
                        key={w.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/40 p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{w.title}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {format(new Date(w.scheduled_at), "dd MMM yyyy")} · Drive Ready
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <a href={w.recording_url} target="_blank" rel="noreferrer">
                            <Button size="sm" variant="outline">
                              <ExternalLink className="mr-1 h-3 w-3" /> Watch
                            </Button>
                          </a>
                          <Button
                            size="sm"
                            className="bg-gradient-gold text-background"
                            onClick={() => setShareTarget(w)}
                          >
                            <Send className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}

          {section === "webinars" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl">All Webinar Campaigns</h2>
                  <p className="text-xs text-muted-foreground">
                    Native WebRTC classrooms, Google Calendar links, recordings & analytics status.
                  </p>
                </div>
                <div className="flex gap-2">
                  <ImportButton configKey="webinars" />
                  <Button
                    className="bg-gradient-gold text-background shadow-gold"
                    onClick={() => openQuickCreate("scheduled")}
                  >
                    New Webinar
                  </Button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {webinars.map((w: any) => {
                  const regs = w.webinar_registrations ?? [];
                  const attended = regs.filter((r: any) => r.attended).length;
                  return (
                    <Card key={w.id} className="glass hover-gold-glow p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className={STATUS_STYLES[w.status]}>
                              {w.status}
                            </Badge>
                            {w.auto_record && (
                              <Badge variant="outline" className="text-[10px] border-rose-500/30 text-rose-300">
                                REC Auto-ON
                              </Badge>
                            )}
                            {w.analytics_enabled && (
                              <Badge variant="outline" className="text-[10px] border-gold/40 text-gold">
                                Analytics ON
                              </Badge>
                            )}
                          </div>
                          <h3 className="mt-2 font-display text-lg leading-tight">{w.title}</h3>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {w.platform} · {w.host_name || "MMA Trainer"} ·{" "}
                            {format(new Date(w.scheduled_at), "dd MMM, HH:mm")}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" /> {regs.length}/{w.capacity} registered
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> {attended} attended
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {mode === "suite" ? (
                          <Link to="/app/webinars/$webinarId" params={{ webinarId: w.id }}>
                            <Button size="sm" variant="outline">Manage</Button>
                          </Link>
                        ) : null}
                        <Link to="/webinar/$slug/room" params={{ slug: w.slug }}>
                          <Button size="sm" className="bg-gradient-gold text-background">
                            <Video className="mr-1 h-3.5 w-3.5" /> Classroom
                          </Button>
                        </Link>
                        <Button size="sm" variant="outline" onClick={() => copyRegLink(w.slug)}>
                          <Copy className="mr-1 h-3 w-3" /> Reg Link
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setShareTarget(w)}>
                          <Send className="mr-1 h-3 w-3" /> {w.recording_url ? "Share Rec" : "Recording"}
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </div>
          )}

          {section === "recordings" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-xl">Recordings Vault (Google Drive)</h2>
                  <p className="text-xs text-muted-foreground">
                    Post-class MP4/WebM recordings uploaded to Drive and ready for student delivery.
                  </p>
                </div>
                <Button onClick={() => openQuickCreate("prerecorded")} variant="outline">
                  <Upload className="mr-1.5 h-3.5 w-3.5" /> Add Drive Replay
                </Button>
              </div>
              <div className="space-y-3">
                {webinars.map((w: any) => (
                  <Card key={w.id} className="glass flex flex-wrap items-center justify-between gap-4 p-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-medium text-sm">{w.title}</h4>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          REC: {w.recording_status}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {format(new Date(w.scheduled_at), "dd MMM yyyy, HH:mm")} ·{" "}
                        {w.recording_url ? "Google Drive Link Ready" : "No recording attached yet"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {w.recording_url && (
                        <>
                          <a href={w.recording_url} target="_blank" rel="noreferrer">
                            <Button size="sm" variant="outline">
                              <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open Drive
                            </Button>
                          </a>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              navigator.clipboard.writeText(w.recording_url);
                              toast.success("Recording link copied");
                            }}
                          >
                            <Copy className="mr-1 h-3.5 w-3.5" /> Copy Link
                          </Button>
                        </>
                      )}
                      <Button
                        size="sm"
                        className="bg-gradient-gold text-background"
                        onClick={() => setShareTarget(w)}
                      >
                        <Send className="mr-1 h-3.5 w-3.5" /> Share / Attach
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {section === "autoshare" && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-xl">Auto-Share & Per-Webinar Analytics Controls</h2>
                <p className="text-xs text-muted-foreground">
                  Toggle Auto-Send recordings (Email / WhatsApp / Telegram) and per-webinar Analytics tracking.
                </p>
              </div>
              <div className="space-y-3">
                {webinars.map((w: any) => (
                  <Card key={w.id} className="glass flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-sm truncate">{w.title}</div>
                      <div className="text-xs text-muted-foreground">
                        {format(new Date(w.scheduled_at), "dd MMM yyyy, HH:mm")}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-6 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Switch
                          checked={Boolean(w.auto_share_recording)}
                          onCheckedChange={(v) =>
                            toggleWebinarSetting.mutate({ id: w.id, patch: { auto_share_recording: v } })
                          }
                        />
                        <span>Auto-Share Recording</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Switch
                          checked={Boolean(w.whatsapp_notices_enabled)}
                          onCheckedChange={(v) =>
                            toggleWebinarSetting.mutate({ id: w.id, patch: { whatsapp_notices_enabled: v } })
                          }
                        />
                        <span>WhatsApp Notices</span>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Switch
                          checked={Boolean(w.analytics_enabled)}
                          onCheckedChange={(v) =>
                            toggleWebinarSetting.mutate({ id: w.id, patch: { analytics_enabled: v } })
                          }
                        />
                        <span>Custom Analytics</span>
                      </label>
                      <Button size="sm" variant="outline" onClick={() => setShareTarget(w)}>
                        <Send className="mr-1 h-3 w-3" /> Share Now
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {section === "integrations" && <WebinarIntegrationsPanel />}
          {section === "guide" && <WebinarSetupGuideContent />}
        </div>
      </div>

      <WebinarCreateModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        defaultMode={createMode}
        onCreated={(created) => {
          if (created.session_mode === "instant") {
            navigate({ to: "/webinar/$slug/room", params: { slug: created.slug } });
          }
        }}
      />

      <ShareRecordingDialog
        webinar={shareTarget}
        open={Boolean(shareTarget)}
        onOpenChange={(v) => {
          if (!v) setShareTarget(null);
        }}
      />
    </div>
  );
}
