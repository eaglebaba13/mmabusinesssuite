import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Send,
  Copy,
  ExternalLink,
  Mail,
  MessageCircle,
  CheckCircle2,
  XCircle,
  Clock,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type ShareDialogProps = {
  webinar: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function ShareRecordingDialog({ webinar, open, onOpenChange }: ShareDialogProps) {
  const qc = useQueryClient();
  const [audience, setAudience] = React.useState<"all" | "attended" | "missed">("all");
  const [emailOn, setEmailOn] = React.useState(true);
  const [waOn, setWaOn] = React.useState(true);
  const [tgOn, setTgOn] = React.useState(true);
  const [autoShare, setAutoShare] = React.useState(Boolean(webinar?.auto_share_recording));
  const [message, setMessage] = React.useState("");
  const [manualDriveUrl, setManualDriveUrl] = React.useState("");

  React.useEffect(() => {
    if (!webinar) return;
    setAutoShare(Boolean(webinar.auto_share_recording));
    const ch = (webinar.share_channels as any) || {};
    setEmailOn(ch.email !== false);
    setWaOn(ch.whatsapp !== false);
    setTgOn(ch.telegram !== false);
    setMessage(
      webinar.recording_share_message ||
        `Hi {name}, the recording for "${webinar.title}" is now ready!\nWatch here: ${webinar.recording_url || "{link}"}`,
    );
    setManualDriveUrl(webinar.recording_url || "");
  }, [webinar]);

  const logs = useQuery({
    queryKey: ["webinar-notification-logs", webinar?.id],
    enabled: open && Boolean(webinar?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from("webinar_notification_logs")
        .select("*")
        .eq("webinar_id", webinar.id)
        .order("created_at", { ascending: false })
        .limit(40);
      return data ?? [];
    },
  });

  const saveAutoShare = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase
        .from("webinars")
        .update({
          auto_share_recording: next,
          share_channels: { email: emailOn, whatsapp: waOn, telegram: tgOn },
        })
        .eq("id", webinar.id);
      if (error) throw error;
    },
    onSuccess: (_d, next) => {
      setAutoShare(next);
      toast.success(next ? "Auto-Send ON for recordings" : "Auto-Send OFF");
      qc.invalidateQueries({ queryKey: ["webinar", webinar.id] });
      qc.invalidateQueries({ queryKey: ["webinars"] });
    },
  });

  const attachDriveLink = useMutation({
    mutationFn: async () => {
      const headers = await authHeaders();
      const resp = await fetch(`/api/webinars/${webinar.id}/upload-recording`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ driveUrl: manualDriveUrl }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Could not save Drive link");
      return json;
    },
    onSuccess: () => {
      toast.success("Recording Drive link attached!");
      qc.invalidateQueries({ queryKey: ["webinar", webinar.id] });
      qc.invalidateQueries({ queryKey: ["webinars"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const sendShare = useMutation({
    mutationFn: async () => {
      const headers = await authHeaders();
      const resp = await fetch(`/api/webinars/${webinar.id}/share-recording`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          audience,
          channels: { email: emailOn, whatsapp: waOn, telegram: tgOn },
          customMessage: message,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Share failed");
      return json;
    },
    onSuccess: (data) => {
      const s = data.summary;
      toast.success(
        `Processed ${s.totalRecipients} students · Email: ${s.email.sent} sent · WA: ${s.whatsapp.sent} sent · TG: ${s.telegram.sent} sent`,
      );
      qc.invalidateQueries({ queryKey: ["webinar-notification-logs", webinar.id] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not share recording"),
  });

  if (!webinar) return null;

  const waSharePreview = `https://wa.me/?text=${encodeURIComponent(
    `Recording ready for "${webinar.title}": ${webinar.recording_url || ""}`,
  )}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            Recording Link & Share to Students
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Recording Link Display / Attach */}
          <div className="rounded-xl border border-gold/30 bg-card/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-gold">Google Drive Recording Link</div>
              <Badge variant="outline" className="capitalize">
                Status: {webinar.recording_status}
              </Badge>
            </div>
            {webinar.recording_url ? (
              <div className="flex flex-wrap items-center gap-2">
                <Input readOnly value={webinar.recording_url} className="flex-1 font-mono text-xs" />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(webinar.recording_url);
                    toast.success("Recording link copied");
                  }}
                >
                  <Copy className="mr-1 h-3.5 w-3.5" /> Copy
                </Button>
                <a href={webinar.recording_url} target="_blank" rel="noreferrer">
                  <Button size="sm" className="bg-gradient-gold text-background">
                    <ExternalLink className="mr-1 h-3.5 w-3.5" /> Watch
                  </Button>
                </a>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  placeholder="https://drive.google.com/file/d/..."
                  value={manualDriveUrl}
                  onChange={(e) => setManualDriveUrl(e.target.value)}
                  className="flex-1 text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => attachDriveLink.mutate()}
                  disabled={!manualDriveUrl || attachDriveLink.isPending}
                >
                  <Upload className="mr-1 h-3.5 w-3.5" /> Save Drive Link
                </Button>
              </div>
            )}
          </div>

          {/* Auto-Send Toggle */}
          <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 p-3.5">
            <div>
              <div className="text-sm font-medium">Auto-Send to Students when Recording Uploads</div>
              <div className="text-xs text-muted-foreground">
                Automatically dispatches Email, WhatsApp & Telegram as soon as Google Drive upload completes.
              </div>
            </div>
            <Switch
              checked={autoShare}
              onCheckedChange={(v) => saveAutoShare.mutate(v)}
            />
          </div>

          {/* Share Controls */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">Target Audience</Label>
              <Select value={audience} onValueChange={(v) => setAudience(v as any)}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Registered Students</SelectItem>
                  <SelectItem value="attended">Attended Only</SelectItem>
                  <SelectItem value="missed">Missed / Replay Needed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Delivery Channels</Label>
              <div className="mt-2 flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <Switch checked={emailOn} onCheckedChange={setEmailOn} />
                  <Mail className="h-3.5 w-3.5" /> Email
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <Switch checked={waOn} onCheckedChange={setWaOn} />
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-400" /> WhatsApp
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <Switch checked={tgOn} onCheckedChange={setTgOn} />
                  <Send className="h-3.5 w-3.5 text-sky-400" /> Telegram
                </label>
              </div>
            </div>
          </div>

          <div>
            <Label className="text-xs">Student Message ({`{name}`} auto-fills student name)</Label>
            <Textarea
              className="mt-1 text-xs"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>

          {/* Delivery Logs */}
          <div className="rounded-xl border border-border/50 bg-background/30 p-3">
            <div className="mb-2 text-xs font-medium text-muted-foreground">
              Recent Delivery Audit Log (Idempotent per student/channel)
            </div>
            {(logs.data ?? []).length === 0 ? (
              <div className="text-xs text-muted-foreground">No deliveries sent yet for this session.</div>
            ) : (
              <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {(logs.data ?? []).map((l: any) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded bg-background/50 px-2.5 py-1.5">
                    <span className="truncate">
                      <span className="uppercase font-semibold text-gold">{l.channel}</span> · {l.recipient}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {l.status === "sent" ? (
                        <Badge className="bg-emerald-500/15 text-emerald-400 text-[10px]">
                          <CheckCircle2 className="mr-1 h-2.5 w-2.5" /> Sent
                        </Badge>
                      ) : l.status === "skipped" ? (
                        <Badge variant="outline" className="text-[10px] text-amber-400" title={l.error_message ?? ""}>
                          <Clock className="mr-1 h-2.5 w-2.5" /> Skipped
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] text-rose-400" title={l.error_message ?? ""}>
                          <XCircle className="mr-1 h-2.5 w-2.5" /> Failed
                        </Badge>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          {webinar.recording_url ? (
            <a href={waSharePreview} target="_blank" rel="noreferrer">
              <Button type="button" variant="outline" size="sm">
                <MessageCircle className="mr-1.5 h-3.5 w-3.5 text-emerald-400" /> Quick wa.me Fallback
              </Button>
            </a>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button
              className="bg-gradient-gold text-background shadow-gold"
              disabled={!webinar.recording_url || sendShare.isPending}
              onClick={() => sendShare.mutate()}
            >
              <Send className="mr-1.5 h-3.5 w-3.5" />
              {sendShare.isPending ? "Sending…" : "Share to Students"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
