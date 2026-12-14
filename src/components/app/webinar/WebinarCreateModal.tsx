import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Video, Calendar, BarChart3, Shield, Youtube } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type WebinarPresetMode = "instant" | "scheduled" | "prerecorded";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: WebinarPresetMode;
  onCreated?: (webinar: any) => void;
};

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

function toLocalDateTimeInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function WebinarCreateModal({
  open,
  onOpenChange,
  defaultMode = "scheduled",
  onCreated,
}: Props) {
  const qc = useQueryClient();

  const [sessionMode, setSessionMode] = React.useState<WebinarPresetMode>(defaultMode);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [hostName, setHostName] = React.useState("");
  const [platform, setPlatform] = React.useState("native");
  const [joinUrl, setJoinUrl] = React.useState("");
  const [youtubeUrl, setYoutubeUrl] = React.useState("");
  const [scheduledAt, setScheduledAt] = React.useState(toLocalDateTimeInput(new Date(Date.now() + 3600_000)));
  const [durationMinutes, setDurationMinutes] = React.useState("60");
  const [capacity, setCapacity] = React.useState("500");
  const [price, setPrice] = React.useState("0");
  const [status, setStatus] = React.useState("scheduled");
  const [webhookUrl, setWebhookUrl] = React.useState("");

  // Classroom & Recording
  const [autoRecord, setAutoRecord] = React.useState(true);
  const [autoShareRecording, setAutoShareRecording] = React.useState(false);
  const [allowHandRaise, setAllowHandRaise] = React.useState(true);
  const [defaultMuted, setDefaultMuted] = React.useState(true);
  const [driveReplayUrl, setDriveReplayUrl] = React.useState("");

  // Integrations & Analytics
  const [syncCalendar, setSyncCalendar] = React.useState(true);
  const [slackNotify, setSlackNotify] = React.useState(true);
  const [hubspotSync, setHubspotSync] = React.useState(true);
  const [whatsappNotices, setWhatsappNotices] = React.useState(true);

  const [analyticsEnabled, setAnalyticsEnabled] = React.useState(false);
  const [ga4Enabled, setGa4Enabled] = React.useState(true);
  const [metaPixelEnabled, setMetaPixelEnabled] = React.useState(true);
  const [customTrackerEnabled, setCustomTrackerEnabled] = React.useState(false);
  const [customTrackerWebhookUrl, setCustomTrackerWebhookUrl] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setSessionMode(defaultMode);
    if (defaultMode === "instant") {
      setPlatform("native");
      setStatus("live");
      setAutoRecord(true);
      setScheduledAt(toLocalDateTimeInput(new Date()));
    } else if (defaultMode === "prerecorded") {
      setPlatform("native");
      setStatus("completed");
      setAutoRecord(false);
    } else {
      setPlatform("native");
      setStatus("scheduled");
      setAutoRecord(true);
      setScheduledAt(toLocalDateTimeInput(new Date(Date.now() + 24 * 3600_000)));
    }
  }, [open, defaultMode]);

  const create = useMutation({
    mutationFn: async () => {
      const slug = `${slugify(title) || "mma-session"}-${Math.random().toString(36).slice(2, 6)}`;
      const isReplay = sessionMode === "prerecorded" && driveReplayUrl.trim().length > 0;
      const { data: created, error } = await supabase
        .from("webinars")
        .insert({
          title: title.trim(),
          slug,
          description: description.trim() || null,
          host_name: hostName.trim() || null,
          platform: platform as any,
          join_url: joinUrl.trim() || null,
          youtube_url: youtubeUrl.trim() || null,
          scheduled_at: new Date(scheduledAt).toISOString(),
          duration_minutes: Number(durationMinutes) || 60,
          capacity: Number(capacity) || 500,
          price: Number(price) || 0,
          status: status as any,
          webhook_url: webhookUrl.trim() || null,
          session_mode: sessionMode,
          auto_record: autoRecord,
          auto_share_recording: autoShareRecording,
          allow_attendee_hand_raise: allowHandRaise,
          default_attendee_muted: defaultMuted,
          recording_status: isReplay ? "ready" : sessionMode === "instant" && autoRecord ? "recording" : "idle",
          recording_url: isReplay ? driveReplayUrl.trim() : null,
          hubspot_sync_enabled: hubspotSync,
          slack_notify_enabled: slackNotify,
          whatsapp_notices_enabled: whatsappNotices,
          analytics_enabled: analyticsEnabled,
          ga4_enabled: ga4Enabled,
          meta_pixel_enabled: metaPixelEnabled,
          custom_tracker_enabled: customTrackerEnabled,
          custom_tracker_webhook_url: customTrackerWebhookUrl.trim() || null,
        })
        .select("*")
        .single();

      if (error || !created) throw error ?? new Error("Insert failed");

      if (syncCalendar && sessionMode !== "prerecorded") {
        const { data: sess } = await supabase.auth.getSession();
        const token = sess.session?.access_token;
        if (token) {
          await fetch(`/api/webinars/${created.id}/calendar-sync`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => {});
        }
      }

      return created;
    },
    onSuccess: (created) => {
      toast.success(
        sessionMode === "instant"
          ? "Instant Live Class ready! Opening classroom…"
          : "Webinar created",
      );
      setTitle("");
      setDescription("");
      setDriveReplayUrl("");
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["webinars"] });
      onCreated?.(created);
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't create webinar"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {sessionMode === "instant"
              ? "Launch Instant Live Class (REC Auto-ON)"
              : sessionMode === "prerecorded"
                ? "Publish Training Replay (Google Drive)"
                : "Schedule New Webinar Session"}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="general" className="mt-2">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="general">
              <Video className="mr-1.5 h-3.5 w-3.5" /> Details
            </TabsTrigger>
            <TabsTrigger value="moderation">
              <Shield className="mr-1.5 h-3.5 w-3.5" /> Classroom & REC
            </TabsTrigger>
            <TabsTrigger value="integrations">
              <BarChart3 className="mr-1.5 h-3.5 w-3.5" /> Integrations & Analytics
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {(["instant", "scheduled", "prerecorded"] as const).map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  variant={sessionMode === m ? "default" : "outline"}
                  className={sessionMode === m ? "bg-gradient-gold text-background" : ""}
                  onClick={() => setSessionMode(m)}
                >
                  {m === "instant" ? "Instant Live" : m === "scheduled" ? "Scheduled" : "Training Replay"}
                </Button>
              ))}
            </div>

            <div>
              <Label>Title *</Label>
              <Input
                className="mt-1"
                placeholder="e.g. Nail Art Masterclass — Batch 12"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div>
              <Label>Description</Label>
              <Textarea
                className="mt-1"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Host / Trainer</Label>
                <Input className="mt-1" value={hostName} onChange={(e) => setHostName(e.target.value)} />
              </div>
              <div>
                <Label>Classroom Engine</Label>
                <Select value={platform} onValueChange={setPlatform}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="native">MMA Native Live Classroom</SelectItem>
                    <SelectItem value="youtube">YouTube Live</SelectItem>
                    <SelectItem value="zoom">Zoom (External)</SelectItem>
                    <SelectItem value="google_meet">Google Meet (External)</SelectItem>
                    <SelectItem value="teams">MS Teams (External)</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {sessionMode === "prerecorded" && (
              <div>
                <Label>Google Drive Recording Link (optional — can upload later)</Label>
                <Input
                  className="mt-1"
                  placeholder="https://drive.google.com/file/d/..."
                  value={driveReplayUrl}
                  onChange={(e) => setDriveReplayUrl(e.target.value)}
                />
              </div>
            )}

            {platform !== "native" && (
              <div>
                <Label>External Join URL</Label>
                <Input
                  className="mt-1"
                  placeholder="https://…"
                  value={joinUrl}
                  onChange={(e) => setJoinUrl(e.target.value)}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Scheduled At *</Label>
                <Input
                  className="mt-1"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                />
              </div>
              <div>
                <Label>Duration (min)</Label>
                <Input
                  className="mt-1"
                  type="number"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Capacity</Label>
                <Input className="mt-1" type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
              </div>
              <div>
                <Label>Price (₹)</Label>
                <Input className="mt-1" type="number" value={price} onChange={(e) => setPrice(e.target.value)} />
              </div>
              <div>
                <Label>Status</Label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="live">Live</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="moderation" className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-gold/30 bg-card/50 p-3.5">
              <div>
                <div className="text-sm font-medium">Auto-ON Recording (REC Auto-ON)</div>
                <div className="text-xs text-muted-foreground">
                  Automatically starts browser recording when host begins class & uploads to Google Drive on finish.
                </div>
              </div>
              <Switch checked={autoRecord} onCheckedChange={setAutoRecord} />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 p-3.5">
              <div>
                <div className="text-sm font-medium">Auto-Send Recording to Students</div>
                <div className="text-xs text-muted-foreground">
                  Automatically sends Google Drive link via Email, WhatsApp & Telegram once upload completes.
                </div>
              </div>
              <Switch checked={autoShareRecording} onCheckedChange={setAutoShareRecording} />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 p-3.5">
              <div>
                <div className="text-sm font-medium">Default Attendees Muted (Host-Controlled Mic)</div>
                <div className="text-xs text-muted-foreground">
                  Attendees enter muted; only host/trainer can grant mic permission.
                </div>
              </div>
              <Switch checked={defaultMuted} onCheckedChange={setDefaultMuted} />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 p-3.5">
              <div>
                <div className="text-sm font-medium">Allow Attendee Hand-Raise</div>
                <div className="text-xs text-muted-foreground">
                  Students can click Raise Hand to request speaking permission from host.
                </div>
              </div>
              <Switch checked={allowHandRaise} onCheckedChange={setAllowHandRaise} />
            </div>
          </TabsContent>

          <TabsContent value="integrations" className="mt-4 space-y-3">
            <div>
              <Label className="flex items-center gap-1.5 text-xs">
                <Youtube className="h-3.5 w-3.5 text-rose-500" /> YouTube Live / Replay URL (optional)
              </Label>
              <Input
                className="mt-1"
                placeholder="https://youtube.com/live/..."
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
                <span className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-gold" /> Sync Google Calendar</span>
                <Switch checked={syncCalendar} onCheckedChange={setSyncCalendar} />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
                <span>Slack Alerts</span>
                <Switch checked={slackNotify} onCheckedChange={setSlackNotify} />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
                <span>HubSpot Contact Sync</span>
                <Switch checked={hubspotSync} onCheckedChange={setHubspotSync} />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-2.5">
                <span>WhatsApp Reg & Reminder</span>
                <Switch checked={whatsappNotices} onCheckedChange={setWhatsappNotices} />
              </label>
            </div>

            {/* Per-Webinar Analytics ON/OFF */}
            <div className="rounded-xl border border-gold/30 bg-card/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium">Custom Analytics for this Webinar</div>
                  <div className="text-xs text-muted-foreground">
                    Toggle ON to fire GA4, Meta Pixel, or Custom Tracker events on public registration & classroom pages.
                  </div>
                </div>
                <Switch checked={analyticsEnabled} onCheckedChange={setAnalyticsEnabled} />
              </div>
              {analyticsEnabled && (
                <div className="space-y-2 border-t border-border/40 pt-2.5 text-xs">
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-1.5">
                      <Switch checked={ga4Enabled} onCheckedChange={setGa4Enabled} /> GA4
                    </label>
                    <label className="flex items-center gap-1.5">
                      <Switch checked={metaPixelEnabled} onCheckedChange={setMetaPixelEnabled} /> Meta Pixel
                    </label>
                    <label className="flex items-center gap-1.5">
                      <Switch checked={customTrackerEnabled} onCheckedChange={setCustomTrackerEnabled} /> Custom Tracker Webhook
                    </label>
                  </div>
                  {customTrackerEnabled && (
                    <Input
                      placeholder="https://your-tracker-endpoint.com/events"
                      value={customTrackerWebhookUrl}
                      onChange={(e) => setCustomTrackerWebhookUrl(e.target.value)}
                    />
                  )}
                </div>
              )}
            </div>

            <div>
              <Label className="text-xs">Custom Automation Webhook URL (optional)</Label>
              <Input
                className="mt-1"
                placeholder="https://your-automation/webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
              />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter className="mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            className="bg-gradient-gold text-background shadow-gold"
            disabled={!title.trim() || !scheduledAt || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? "Creating…" : sessionMode === "instant" ? "Create & Launch Class" : "Create Webinar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
