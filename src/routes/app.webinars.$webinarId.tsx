import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ArrowLeft,
  Calendar,
  Users,
  CheckCircle2,
  Sparkles,
  Video,
  Copy,
  ExternalLink,
  Play,
  Send,
  BarChart3,
  Radio,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { KpiCard } from "@/components/app/KpiCard";
import { ExportBar } from "@/components/app/ExportBar";
import { ShareRecordingDialog } from "@/components/app/webinar/ShareRecordingDialog";
import { defaultDateRange, exportToCSV, exportToPDF, inDateRange } from "@/lib/export";

const LEAD_STAGES = ["new", "interested", "followup", "hot", "payment_pending", "closed", "lost"] as const;

export const Route = createFileRoute("/app/webinars/$webinarId")({
  head: () => ({ meta: [{ title: "Webinar — MMA Suite" }] }),
  component: WebinarDetail,
});

function WebinarDetail() {
  const { webinarId } = Route.useParams();
  const qc = useQueryClient();
  const [range, setRange] = React.useState(defaultDateRange());
  const [shareOpen, setShareOpen] = React.useState(false);

  const webinar = useQuery({
    queryKey: ["webinar", webinarId],
    queryFn: async () => {
      const { data, error } = await supabase.from("webinars").select("*").eq("id", webinarId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const regs = useQuery({
    queryKey: ["webinar-regs", webinarId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("webinar_registrations")
        .select("*, leads(id, stage)")
        .eq("webinar_id", webinarId)
        .order("registered_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const updateLeadStage = useMutation({
    mutationFn: async ({ leadId, stage }: { leadId: string; stage: string }) => {
      const { error } = await supabase.from("leads").update({ stage: stage as any }).eq("id", leadId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Lead stage updated");
      qc.invalidateQueries({ queryKey: ["webinar-regs", webinarId] });
    },
    onError: () => toast.error("Couldn't update lead stage"),
  });

  const toggleAttend = useMutation({
    mutationFn: async ({ id, attended }: { id: string; attended: boolean }) => {
      const { error } = await supabase
        .from("webinar_registrations")
        .update({ attended, attended_at: attended ? new Date().toISOString() : null })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["webinar-regs", webinarId] }),
    onError: () => toast.error("Couldn't update attendance"),
  });

  const patchWebinar = useMutation({
    mutationFn: async (patch: Database["public"]["Tables"]["webinars"]["Update"]) => {
      const { error } = await supabase.from("webinars").update(patch).eq("id", webinarId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Settings updated");
      qc.invalidateQueries({ queryKey: ["webinar", webinarId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const syncCalendar = useMutation({
    mutationFn: async () => {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      const resp = await fetch(`/api/webinars/${webinarId}/calendar-sync`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Calendar sync failed");
      return json;
    },
    onSuccess: (data) => {
      toast.success(data.skipped ? data.reason : "Synced with Google Calendar!");
      qc.invalidateQueries({ queryKey: ["webinar", webinarId] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Calendar sync failed"),
  });

  const list = (regs.data ?? []).filter((r: any) => inDateRange(r.registered_at, range.from, range.to));
  const total = list.length;
  const attended = list.filter((r: any) => r.attended).length;
  const converted = list.filter((r: any) => r.leads && !["new", "lost"].includes(r.leads.stage)).length;
  const attendanceRate = total ? Math.round((attended / total) * 100) : 0;
  const conversionRate = attended ? Math.round((converted / attended) * 100) : 0;

  const exportCols = [
    { header: "Name", accessor: (r: any) => r.full_name },
    { header: "Email", accessor: (r: any) => r.email },
    { header: "Phone", accessor: (r: any) => r.phone ?? "" },
    { header: "City", accessor: (r: any) => r.city ?? "" },
    { header: "UTM Source", accessor: (r: any) => r.utm_source ?? "" },
    { header: "UTM Campaign", accessor: (r: any) => r.utm_campaign ?? "" },
    { header: "Registered", accessor: (r: any) => r.registered_at?.slice(0, 16).replace("T", " ") ?? "" },
    { header: "Attended", accessor: (r: any) => (r.attended ? "Yes" : "No") },
    { header: "Lead Stage", accessor: (r: any) => r.leads?.stage ?? "" },
  ];
  const fileBase = `webinar_${webinar.data?.slug ?? webinarId}_${range.from}_to_${range.to}`;
  const onCSV = () => exportToCSV(fileBase, list, exportCols);
  const onPDF = () =>
    exportToPDF({
      filename: fileBase,
      title: webinar.data?.title ?? "Webinar Registrations",
      subtitle: `${range.from} → ${range.to}`,
      rows: list,
      columns: exportCols,
      totals: [
        { label: "Registrations", value: String(total) },
        { label: "Attended", value: `${attended} (${attendanceRate}%)` },
        { label: "Converted", value: `${converted} (${conversionRate}%)` },
      ],
    });

  const copyRegLink = () => {
    if (!webinar.data?.slug) return;
    navigator.clipboard.writeText(`https://webinar.makemeartist.com/${webinar.data.slug}`);
    toast.success("Registration link copied (webinar.makemeartist.com)");
  };

  if (webinar.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }
  if (!webinar.data) {
    return <div className="p-6 text-sm text-muted-foreground">Webinar not found.</div>;
  }
  const w = webinar.data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/app/webinars" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Back to campaigns
          </Link>
          <h2 className="mt-1 font-display text-2xl">{w.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground capitalize">
            <span>{w.platform.replace("_", " ")} · {w.host_name ?? "—"}</span>
            <Badge variant="outline" className="capitalize">{w.status}</Badge>
            {w.auto_record && (
              <Badge variant="outline" className="border-rose-500/30 text-rose-300">
                <Radio className="mr-1 h-2.5 w-2.5" /> REC Auto-ON ({w.recording_status})
              </Badge>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1"><Calendar className="h-3 w-3" />{format(new Date(w.scheduled_at), "dd MMM yyyy, HH:mm")}</span>
            <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />Capacity {w.capacity}</span>
            <span className="inline-flex items-center gap-1"><Video className="h-3 w-3" />{w.duration_minutes} min</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={copyRegLink}>
            <Copy className="mr-1 h-3 w-3" /> Copy reg link
          </Button>
          <Button size="sm" variant="outline" onClick={() => syncCalendar.mutate()} disabled={syncCalendar.isPending}>
            <Calendar className="mr-1 h-3 w-3" /> {w.google_calendar_event_id ? "Update Calendar" : "Sync Calendar"}
          </Button>
          {w.google_calendar_link && (
            <a href={w.google_calendar_link} target="_blank" rel="noreferrer">
              <Button size="sm" variant="ghost"><ExternalLink className="h-3.5 w-3.5" /></Button>
            </a>
          )}
          <Link to="/webinar/$slug/room" params={{ slug: w.slug }}>
            <Button size="sm" className="bg-gradient-gold text-background shadow-gold">
              <Play className="mr-1 h-3 w-3" /> Live Classroom
            </Button>
          </Link>
        </div>
      </div>

      {/* Post-Class Google Drive Recording + Auto-Send Controls */}
      <Card className="glass border-gold/30 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Recording, Student Auto-Share & Session Toggles</div>
            <div className="text-xs text-muted-foreground">
              {w.recording_url
                ? "Google Drive recording is ready for playback and multi-channel student delivery."
                : "When the host starts Live Classroom, browser recording starts automatically (REC Auto-ON) and uploads to Google Drive."}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {w.recording_url && (
              <>
                <a href={w.recording_url} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="outline">
                    <ExternalLink className="mr-1 h-3.5 w-3.5" /> Open Drive Recording
                  </Button>
                </a>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(w.recording_url!);
                    toast.success("Recording link copied");
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copy Rec Link
                </Button>
              </>
            )}
            <Button
              size="sm"
              className="bg-gradient-gold text-background"
              onClick={() => setShareOpen(true)}
            >
              <Send className="mr-1 h-3.5 w-3.5" /> Share to Students
            </Button>
          </div>
        </div>

        <div className="grid gap-3 border-t border-border/40 pt-3 sm:grid-cols-4 text-xs">
          <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
            <span>REC Auto-ON</span>
            <Switch
              checked={Boolean(w.auto_record)}
              onCheckedChange={(v) => patchWebinar.mutate({ auto_record: v })}
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
            <span>Auto-Share Recording</span>
            <Switch
              checked={Boolean(w.auto_share_recording)}
              onCheckedChange={(v) => patchWebinar.mutate({ auto_share_recording: v })}
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
            <span>WhatsApp Notices</span>
            <Switch
              checked={Boolean(w.whatsapp_notices_enabled)}
              onCheckedChange={(v) => patchWebinar.mutate({ whatsapp_notices_enabled: v })}
            />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
            <span className="inline-flex items-center gap-1"><BarChart3 className="h-3.5 w-3.5 text-gold" /> Custom Analytics</span>
            <Switch
              checked={Boolean(w.analytics_enabled)}
              onCheckedChange={(v) => patchWebinar.mutate({ analytics_enabled: v })}
            />
          </label>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <KpiCard label="Registrations" value={String(total)} icon={Users} />
        <KpiCard label="Attended" value={`${attended} · ${attendanceRate}%`} icon={CheckCircle2} delay={0.05} />
        <KpiCard label="Converted leads" value={`${converted} · ${conversionRate}%`} icon={Sparkles} delay={0.1} />
        <KpiCard label="Capacity used" value={`${total ? Math.round((total / w.capacity) * 100) : 0}%`} icon={Video} delay={0.15} />
      </div>

      <Card className="glass p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Capacity</span>
          <span className="font-medium">{total} / {w.capacity} <span className="text-muted-foreground">· {Math.max(0, w.capacity - total)} seats left</span></span>
        </div>
        <Progress value={w.capacity ? Math.min(100, Math.round((total / w.capacity) * 100)) : 0} className="mt-2 h-1.5" />
        {w.webhook_url && (
          <div className="mt-3 text-[11px] text-muted-foreground">
            Webhook active — registration & T-24h / T-1h reminder events POST to <code className="text-foreground">{w.webhook_url}</code>
          </div>
        )}
      </Card>

      <ExportBar
        from={range.from}
        to={range.to}
        onFromChange={(v) => setRange({ ...range, from: v })}
        onToChange={(v) => setRange({ ...range, to: v })}
        onCSV={onCSV}
        onPDF={onPDF}
        count={list.length}
      />

      <Card className="glass overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>UTM</TableHead>
              <TableHead>Registered</TableHead>
              <TableHead>Attended</TableHead>
              <TableHead>Lead</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((r: any) => (
              <TableRow key={r.id}>
                <TableCell>
                  <div className="font-medium">{r.full_name}</div>
                  <div className="text-xs text-muted-foreground">{r.city ?? "—"}</div>
                </TableCell>
                <TableCell className="text-sm">
                  <div>{r.email}</div>
                  <div className="text-xs text-muted-foreground">{r.phone ?? "—"}</div>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {r.utm_source ? <div>{r.utm_source}</div> : "—"}
                  {r.utm_campaign && <div className="text-[10px]">{r.utm_campaign}</div>}
                </TableCell>
                <TableCell className="text-xs">{format(new Date(r.registered_at), "dd MMM HH:mm")}</TableCell>
                <TableCell>
                  <Button
                    size="sm"
                    variant={r.attended ? "default" : "outline"}
                    className={r.attended ? "bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30" : ""}
                    onClick={() => toggleAttend.mutate({ id: r.id, attended: !r.attended })}
                  >
                    {r.attended ? <><CheckCircle2 className="mr-1 h-3 w-3" />Present</> : "Mark"}
                  </Button>
                </TableCell>
                <TableCell>
                  {r.lead_id ? (
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={r.leads?.stage ?? "new"}
                        onValueChange={(v) => updateLeadStage.mutate({ leadId: r.lead_id, stage: v })}
                      >
                        <SelectTrigger className="h-7 w-32 border-gold/40 text-xs capitalize text-gold">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LEAD_STAGES.map((s) => (
                            <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Link to="/app/leads/$leadId" params={{ leadId: r.lead_id }} className="text-[10px] text-muted-foreground underline-offset-2 hover:underline">open</Link>
                    </div>
                  ) : <span className="text-xs text-muted-foreground">—</span>}
                </TableCell>
              </TableRow>
            ))}
            {list.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">No registrations in this range.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      <ShareRecordingDialog webinar={w} open={shareOpen} onOpenChange={setShareOpen} />
    </div>
  );
}
