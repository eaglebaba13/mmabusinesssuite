import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  XCircle,
  Cloud,
  Calendar,
  MessageSquare,
  Send,
  BarChart3,
  RefreshCw,
  PlugZap,
  Unplug,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type IntegrationsResponse = {
  env: {
    googleOAuthConfigured: boolean;
    googleFolderConfigured: boolean;
    slackConfigured: boolean;
    hubspotConfigured: boolean;
    whatsappApiConfigured: boolean;
    emailConfigured: boolean;
    telegramConfigured: boolean;
  };
  config: {
    id: number;
    google_drive_connected: boolean;
    google_connected_email: string | null;
    google_drive_folder_id: string | null;
    google_calendar_enabled: boolean;
    google_calendar_id: string | null;
    ga4_measurement_id: string | null;
    meta_pixel_id: string | null;
    custom_tracker_name: string | null;
    slack_enabled: boolean;
    hubspot_enabled: boolean;
    whatsapp_enabled: boolean;
  } | null;
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function WebinarIntegrationsPanel() {
  const qc = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["webinar-integrations-status"],
    queryFn: async () => {
      const headers = await authHeaders();
      const resp = await fetch("/api/webinars/integrations-status", { headers });
      if (!resp.ok) throw new Error("Could not load integration status");
      return (await resp.json()) as IntegrationsResponse;
    },
  });

  const cfg = statusQuery.data?.config;
  const env = statusQuery.data?.env;

  const [folderId, setFolderId] = React.useState("");
  const [calendarEnabled, setCalendarEnabled] = React.useState(false);
  const [calendarId, setCalendarId] = React.useState("primary");
  const [ga4Id, setGa4Id] = React.useState("");
  const [metaPixelId, setMetaPixelId] = React.useState("");
  const [customTrackerName, setCustomTrackerName] = React.useState("");
  const [slackEnabled, setSlackEnabled] = React.useState(false);
  const [hubspotEnabled, setHubspotEnabled] = React.useState(false);
  const [whatsappEnabled, setWhatsappEnabled] = React.useState(false);

  React.useEffect(() => {
    if (!cfg) return;
    setFolderId(cfg.google_drive_folder_id ?? "");
    setCalendarEnabled(cfg.google_calendar_enabled);
    setCalendarId(cfg.google_calendar_id ?? "primary");
    setGa4Id(cfg.ga4_measurement_id ?? "");
    setMetaPixelId(cfg.meta_pixel_id ?? "");
    setCustomTrackerName(cfg.custom_tracker_name ?? "");
    setSlackEnabled(cfg.slack_enabled);
    setHubspotEnabled(cfg.hubspot_enabled);
    setWhatsappEnabled(cfg.whatsapp_enabled);
  }, [cfg]);

  const saveConfig = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("webinar_global_integrations")
        .update({
          google_drive_folder_id: folderId.trim() || null,
          google_calendar_enabled: calendarEnabled,
          google_calendar_id: calendarId.trim() || "primary",
          ga4_measurement_id: ga4Id.trim() || null,
          meta_pixel_id: metaPixelId.trim() || null,
          custom_tracker_name: customTrackerName.trim() || null,
          slack_enabled: slackEnabled,
          hubspot_enabled: hubspotEnabled,
          whatsapp_enabled: whatsappEnabled,
        })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Integration settings saved");
      qc.invalidateQueries({ queryKey: ["webinar-integrations-status"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const connectGoogle = async () => {
    try {
      const headers = await authHeaders();
      const origin = encodeURIComponent(window.location.origin);
      const resp = await fetch(`/api/google-drive/auth?origin=${origin}`, { headers });
      const json = await resp.json();
      if (!resp.ok || !json.url) {
        toast.error(json?.error ?? "Google OAuth unavailable");
        return;
      }
      window.location.href = json.url;
    } catch (e: any) {
      toast.error(e?.message ?? "Could not start Google OAuth");
    }
  };

  const runAction = useMutation({
    mutationFn: async (
      action: "test_google_drive" | "test_slack" | "test_telegram" | "disconnect_google",
    ) => {
      const headers = await authHeaders();
      const resp = await fetch("/api/webinars/integrations-status", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Action failed");
      return json;
    },
    onSuccess: (data) => {
      toast.success(data.message ?? "Success");
      qc.invalidateQueries({ queryKey: ["webinar-integrations-status"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Test failed"),
  });

  if (statusQuery.isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading integrations…</div>;
  }

  return (
    <div className="space-y-5">
      {/* Google Drive & Calendar */}
      <Card className="glass p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-gold text-background shadow-gold">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg">Google Drive & Google Calendar</h3>
                {cfg?.google_drive_connected ? (
                  <Badge className="bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                    <CheckCircle2 className="mr-1 h-3 w-3" /> Connected
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-amber-400 border-amber-500/40">
                    <XCircle className="mr-1 h-3 w-3" /> Not Connected
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {cfg?.google_drive_connected
                  ? `Authorized account: ${cfg.google_connected_email || "Google User"} · Auto-uploads class recordings & syncs calendar events.`
                  : "Authorize once with OAuth2 so live class recordings upload automatically to MMA Webinar Recordings."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="bg-gradient-gold text-background"
              onClick={connectGoogle}
              disabled={!env?.googleOAuthConfigured}
            >
              <PlugZap className="mr-1.5 h-3.5 w-3.5" />
              {cfg?.google_drive_connected ? "Reconnect Google" : "Connect Google Drive & Calendar"}
            </Button>
            {cfg?.google_drive_connected && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => runAction.mutate("test_google_drive")}
                  disabled={runAction.isPending}
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Verify Folder
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-rose-400 hover:text-rose-300"
                  onClick={() => runAction.mutate("disconnect_google")}
                >
                  <Unplug className="mr-1 h-3.5 w-3.5" /> Disconnect
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 grid gap-4 border-t border-border/40 pt-4 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Target Drive Folder ID (optional override)</Label>
            <Input
              className="mt-1"
              placeholder={env?.googleFolderConfigured ? "Using Coolify env folder ID" : "Drive folder ID"}
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Google Calendar ID</Label>
            <Input
              className="mt-1"
              placeholder="primary"
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border/50 bg-background/40 px-3 py-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Calendar className="h-3.5 w-3.5 text-gold" /> Google Calendar Sync
              </div>
              <div className="text-[11px] text-muted-foreground">Auto-create event on schedule</div>
            </div>
            <Switch checked={calendarEnabled} onCheckedChange={setCalendarEnabled} />
          </div>
        </div>
      </Card>

      {/* Messaging & CRM Connectors */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="glass p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-gold" />
              <h4 className="font-display text-base">WhatsApp, Email, Slack & Telegram</h4>
            </div>
            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-400">
              <ShieldCheck className="mr-1 h-3 w-3" /> Isolated Channels
            </Badge>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-3">
              <div>
                <div className="font-medium">Standalone WhatsApp API</div>
                <div className="text-[11px] text-muted-foreground">
                  {env?.whatsappApiConfigured
                    ? "MMA_WHATSAPP_API_URL & TOKEN active"
                    : "Env vars not set (wa.me manual fallback active)"}
                </div>
              </div>
              <Switch checked={whatsappEnabled} onCheckedChange={setWhatsappEnabled} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-3">
              <div>
                <div className="font-medium">Slack Team Alerts</div>
                <div className="text-[11px] text-muted-foreground">
                  {env?.slackConfigured ? "MMA_SLACK_WEBHOOK_URL configured" : "Set MMA_SLACK_WEBHOOK_URL in Coolify"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {env?.slackConfigured && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => runAction.mutate("test_slack")}
                  >
                    Test
                  </Button>
                )}
                <Switch checked={slackEnabled} onCheckedChange={setSlackEnabled} />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-3">
              <div>
                <div className="font-medium">HubSpot CRM Contact Sync</div>
                <div className="text-[11px] text-muted-foreground">
                  {env?.hubspotConfigured ? "HUBSPOT_PRIVATE_APP_TOKEN configured" : "Set HUBSPOT_PRIVATE_APP_TOKEN in Coolify"}
                </div>
              </div>
              <Switch checked={hubspotEnabled} onCheckedChange={setHubspotEnabled} />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-border/50 bg-background/40 p-3">
              <div>
                <div className="font-medium">Student Telegram Broadcast & Email</div>
                <div className="text-[11px] text-muted-foreground">
                  Email: {env?.emailConfigured ? "Configured" : "Pending key"} · Telegram:{" "}
                  {env?.telegramConfigured ? "Configured" : "Pending bot token"}
                </div>
              </div>
              {env?.telegramConfigured && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => runAction.mutate("test_telegram")}
                >
                  <Send className="mr-1 h-3 w-3" /> Test TG
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Global Custom Analytics Master IDs */}
        <Card className="glass p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-gold" />
              <h4 className="font-display text-base">Custom Analytics Master IDs</h4>
            </div>
            <Badge variant="outline" className="text-[10px]">
              Toggled ON/OFF Per Webinar
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Configure your tracking IDs once here. Each individual webinar has its own{" "}
            <strong className="text-foreground">Analytics ON/OFF</strong> switch so internal sessions stay untracked.
          </p>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Google Analytics 4 (GA4) Measurement ID</Label>
              <Input
                className="mt-1"
                placeholder="G-XXXXXXXXXX"
                value={ga4Id}
                onChange={(e) => setGa4Id(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">Meta (Facebook) Pixel ID</Label>
              <Input
                className="mt-1"
                placeholder="123456789012345"
                value={metaPixelId}
                onChange={(e) => setMetaPixelId(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs">Custom Tracker Label (Webhook configured per webinar)</Label>
              <Input
                className="mt-1"
                placeholder="e.g. Pabbly / Mixpanel / Custom CRM"
                value={customTrackerName}
                onChange={(e) => setCustomTrackerName(e.target.value)}
              />
            </div>
          </div>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button
          className="bg-gradient-gold text-background shadow-gold"
          onClick={() => saveConfig.mutate()}
          disabled={saveConfig.isPending}
        >
          {saveConfig.isPending ? "Saving…" : "Save Global Integration Settings"}
        </Button>
      </div>
    </div>
  );
}
