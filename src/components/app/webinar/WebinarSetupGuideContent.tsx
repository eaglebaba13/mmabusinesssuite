import * as React from "react";
import { Copy, CheckCircle2, ShieldAlert, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

function CopyCode({ text }: { text: string }) {
  const copy = () => {
    navigator.clipboard.writeText(text);
    toast.success("Copied");
  };
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/70 px-3 py-2 font-mono text-xs">
      <span className="truncate text-foreground">{text}</span>
      <Button size="sm" variant="ghost" className="h-6 px-2" onClick={copy}>
        <Copy className="h-3 w-3" />
      </Button>
    </div>
  );
}

const SECTIONS = [
  {
    id: "google",
    title: "1. Google Drive & Google Calendar OAuth Connect",
    badge: "Auto-Recording & Calendar",
    steps: [
      "Ensure Coolify env vars GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REDIRECT_URI, and GOOGLE_DRIVE_WEBINAR_FOLDER_ID are set on mmabusinesssuite.",
      "In Google Cloud Console -> Authorized redirect URIs, confirm the callback URL matches exactly:",
      "Open Integrations -> Click 'Connect Google Drive & Calendar', sign in with your MMA Google account, and approve Drive + Calendar access.",
      "Click 'Verify Drive Folder' to confirm 'MMA Webinar Recordings' is writable. Recordings uploaded after Live Class auto-set 'Anyone with the link can view' and save into the webinar record.",
    ],
    copyText: "https://besuite.makemeartist.com/api/google-drive/callback",
  },
  {
    id: "youtube",
    title: "2. YouTube Live / Replay Linking",
    badge: "Simulcast & Embed",
    steps: [
      "Optional per webinar: paste any YouTube Live or unlisted replay URL in the Webinar's YouTube URL field.",
      "When set, attendees inside the classroom can switch between Native WebRTC Stage and the embedded YouTube Live stream (ideal for large 500+ viewer broadcasts).",
    ],
  },
  {
    id: "slack",
    title: "3. Slack Incoming Webhook Setup",
    badge: "Team Alerts",
    steps: [
      "Create an Incoming Webhook app in your Slack workspace for #webinars or #sales-alerts.",
      "Add MMA_SLACK_WEBHOOK_URL in Coolify Environment Variables for mmabusinesssuite (never commit to Git) and redeploy.",
      "Alerts fire automatically for: New Registration, Live Class Started (REC Auto-ON), Recording Uploaded to Google Drive, and Recording Shared to Students.",
    ],
    copyText: "MMA_SLACK_WEBHOOK_URL",
  },
  {
    id: "hubspot",
    title: "4. HubSpot Private App Token Setup",
    badge: "CRM Sync",
    steps: [
      "In HubSpot -> Settings -> Integrations -> Private Apps, create an app with 'crm.objects.contacts.write' & 'crm.objects.contacts.read' scopes.",
      "Add HUBSPOT_PRIVATE_APP_TOKEN to Coolify Environment Variables for mmabusinesssuite.",
      "Every new webinar registrant automatically syncs into HubSpot Contacts when 'HubSpot Sync' is enabled on the webinar.",
    ],
    copyText: "HUBSPOT_PRIVATE_APP_TOKEN",
  },
  {
    id: "whatsapp",
    title: "5. Standalone WhatsApp Notices & Reminders",
    badge: "Zero-Touch Isolation",
    steps: [
      "IMPORTANT: Standalone MMA WhatsApp API only — sibling VPS bridges (such as eaglebaba-whatsapp-bridge) are NEVER touched or routed through.",
      "Add MMA_WHATSAPP_API_URL (e.g. Meta Cloud API messages endpoint) and MMA_WHATSAPP_API_TOKEN to Coolify Environment Variables.",
      "Configure a cron job calling the secure reminder endpoint every 15 minutes with header x-webhook-secret matching WEBINAR_CRON_SECRET for T-24h and T-1h WhatsApp + Email reminders.",
      "If standalone API keys are not set yet, you can still use one-click wa.me student share links inside the Share Recording modal.",
    ],
    copyText: "https://besuite.makemeartist.com/api/public/webinar-reminders",
  },
  {
    id: "analytics",
    title: "6. Custom Analytics (GA4, Meta Pixel & Custom Tracker)",
    badge: "Per-Webinar ON/OFF",
    steps: [
      "Set your global GA4 Measurement ID (G-XXXXXXXXXX), Meta Pixel ID, and optional Custom Tracker label once inside Webinar Integrations.",
      "By default, per-webinar tracking is OFF so internal/private staff classes aren't tracked.",
      "Turn ON 'Enable Custom Analytics' per public webinar (and toggle GA4, Meta Pixel, or Custom Webhook individually) to fire page_view, registered, joined, hand_raised, and recording_watched events.",
    ],
  },
  {
    id: "email-tg",
    title: "7. Student Auto-Share via Email & Telegram",
    badge: "Post-Class Sharing",
    steps: [
      "Email: Add RESEND_API_KEY (and optional MMA_EMAIL_FROM) or MMA_EMAIL_WEBHOOK_URL in Coolify env vars.",
      "Telegram: Create an MMA Academy Bot via @BotFather, add it as admin to your MMA Student Channel/Group, and set MMA_TELEGRAM_BOT_TOKEN + MMA_TELEGRAM_CHAT_ID in Coolify env vars.",
      "Turn ON 'Auto-Send Recording to Students' on any webinar (or click 'Share to Students' post-class) to deliver idempotently across Email, WhatsApp, and Telegram.",
    ],
    copyText: "RESEND_API_KEY / MMA_TELEGRAM_BOT_TOKEN / MMA_TELEGRAM_CHAT_ID",
  },
];

export function WebinarSetupGuideContent() {
  return (
    <div className="space-y-4">
      <Card className="glass border-gold/30 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge className="bg-gold/15 text-gold border-gold/30" variant="outline">
              MMA Webinar Hub · Setup & Runbook
            </Badge>
            <h3 className="mt-2 font-display text-xl">Integrations Setup Guide</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Full reference is also committed at{" "}
              <code className="text-foreground">docs/WEBINAR_INTEGRATIONS_SETUP_GUIDE.md</code>.
              Keep all secrets in Coolify Environment Variables — never commit JSON keys to Git.
            </p>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Sibling VPS services remain 100% isolated
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {SECTIONS.map((s) => (
          <Card key={s.id} className="glass p-5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-display text-base font-semibold">{s.title}</h4>
              <Badge variant="outline" className="text-[10px]">
                {s.badge}
              </Badge>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
              {s.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
            {s.copyText && <CopyCode text={s.copyText} />}
          </Card>
        ))}
      </div>

      <Card className="glass p-4 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Public Student Hub:{" "}
            <a
              href="https://webinar.makemeartist.com"
              target="_blank"
              rel="noreferrer"
              className="text-gold underline-offset-2 hover:underline inline-flex items-center gap-1"
            >
              https://webinar.makemeartist.com <ExternalLink className="h-3 w-3" />
            </a>
          </span>
          <span>
            Live Classroom Pattern: <code className="text-foreground">/webinar/&lt;slug&gt;/room</code>
          </span>
        </div>
      </Card>
    </div>
  );
}
