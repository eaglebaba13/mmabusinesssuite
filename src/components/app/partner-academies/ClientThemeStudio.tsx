import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Monitor,
  Tablet,
  Smartphone,
  Copy,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  Send,
  Palette,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  clearRouteDraft,
  readRouteDraft,
  writeRouteDraft,
} from "@/lib/route-draft-storage";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartnerAcademyLanding } from "@/components/marketing/PartnerAcademyLanding";
import {
  BODY_FONTS,
  HEADING_FONTS,
  THEME_PRESETS,
  normalizeThemeConfig,
  type AcademyCourseRow,
  type GlobalSettingsRow,
  type PartnerAcademyRow,
  type PartnerThemeConfig,
  type ThemePresetId,
} from "@/lib/partner-academy-themes";

interface Props {
  academies: PartnerAcademyRow[];
  courses: AcademyCourseRow[];
  globalSettings: GlobalSettingsRow | null;
  selectedId: string | null;
  onSelectId: (id: string) => void;
}

const STUDIO_VIEWPORT_KEY = "mma_draft:/app/partner-academies:studio_viewport";
const studioDraftKey = (id: string) => `mma_draft:/app/partner-academies:studio:${id}`;

export function ClientThemeStudio({
  academies,
  courses,
  globalSettings,
  selectedId,
  onSelectId,
}: Props) {
  const qc = useQueryClient();
  const activeAcademy =
    academies.find((a) => a.id === selectedId) ?? academies[0] ?? null;

  const [viewport, setViewport] = React.useState<"desktop" | "tablet" | "mobile">("desktop");
  const [theme, setTheme] = React.useState<PartnerThemeConfig>(() =>
    normalizeThemeConfig(activeAcademy?.theme_config),
  );
  const [approvalStatus, setApprovalStatus] = React.useState<string>(
    activeAcademy?.approval_status ?? "draft",
  );
  const [approvedBy, setApprovedBy] = React.useState<string>(
    activeAcademy?.approved_by ?? "",
  );
  const [clientNotes, setClientNotes] = React.useState<string>(
    activeAcademy?.client_notes ?? "",
  );
  const [dirty, setDirty] = React.useState(false);

  React.useEffect(() => {
    const savedVp = readRouteDraft<"desktop" | "tablet" | "mobile">(STUDIO_VIEWPORT_KEY);
    if (savedVp) setViewport(savedVp);
  }, []);

  const updateViewport = (vp: "desktop" | "tablet" | "mobile") => {
    setViewport(vp);
    writeRouteDraft(STUDIO_VIEWPORT_KEY, vp);
  };

  React.useEffect(() => {
    if (!activeAcademy) return;
    const savedDraft = readRouteDraft<{
      dirty?: boolean;
      theme?: PartnerThemeConfig;
      approvalStatus?: string;
      approvedBy?: string;
      clientNotes?: string;
    }>(studioDraftKey(activeAcademy.id));

    if (savedDraft?.dirty && savedDraft.theme) {
      setTheme(savedDraft.theme);
      setApprovalStatus(savedDraft.approvalStatus ?? activeAcademy.approval_status);
      setApprovedBy(savedDraft.approvedBy ?? "");
      setClientNotes(savedDraft.clientNotes ?? "");
      setDirty(true);
      return;
    }

    setTheme(normalizeThemeConfig(activeAcademy.theme_config));
    setApprovalStatus(activeAcademy.approval_status);
    setApprovedBy(activeAcademy.approved_by ?? "");
    setClientNotes(activeAcademy.client_notes ?? "");
    setDirty(false);
  }, [activeAcademy?.id, activeAcademy?.updated_at]);

  const persistStudioChange = (patch: {
    theme?: PartnerThemeConfig;
    approvalStatus?: string;
    approvedBy?: string;
    clientNotes?: string;
  }) => {
    if (!activeAcademy) return;
    const nextTheme = patch.theme ?? theme;
    const nextStatus = patch.approvalStatus ?? approvalStatus;
    const nextApprovedBy = patch.approvedBy ?? approvedBy;
    const nextNotes = patch.clientNotes ?? clientNotes;
    setDirty(true);
    writeRouteDraft(studioDraftKey(activeAcademy.id), {
      dirty: true,
      theme: nextTheme,
      approvalStatus: nextStatus,
      approvedBy: nextApprovedBy,
      clientNotes: nextNotes,
    });
  };

  const updateTheme = (next: PartnerThemeConfig) => {
    setTheme(next);
    persistStudioChange({ theme: next });
  };

  const discardStudioDraft = () => {
    if (!activeAcademy) return;
    clearRouteDraft(studioDraftKey(activeAcademy.id));
    setTheme(normalizeThemeConfig(activeAcademy.theme_config));
    setApprovalStatus(activeAcademy.approval_status);
    setApprovedBy(activeAcademy.approved_by ?? "");
    setClientNotes(activeAcademy.client_notes ?? "");
    setDirty(false);
    toast.info("Discarded unsaved theme draft");
  };

  const applyPreset = (presetId: Exclude<ThemePresetId, "custom">) => {
    updateTheme({ ...THEME_PRESETS[presetId].config });
  };

  const saveTheme = useMutation({
    mutationFn: async (nextStatus?: string) => {
      if (!activeAcademy) return;
      const finalStatus = nextStatus ?? approvalStatus;
      const { error } = await supabase
        .from("partner_academies")
        .update({
          theme_config: theme as any,
          approval_status: finalStatus,
          approved_by: approvedBy.trim() || null,
          client_notes: clientNotes.trim() || null,
          approved_at:
            finalStatus === "approved" || finalStatus === "published"
              ? activeAcademy.approved_at || new Date().toISOString()
              : activeAcademy.approved_at,
        })
        .eq("id", activeAcademy.id);
      if (error) throw error;
      return finalStatus;
    },
    onSuccess: (finalStatus) => {
      if (finalStatus) setApprovalStatus(finalStatus);
      if (activeAcademy) clearRouteDraft(studioDraftKey(activeAcademy.id));
      setDirty(false);
      toast.success(
        finalStatus === "published"
          ? "Theme saved & published live!"
          : finalStatus === "pending_approval"
            ? "Sent to Pending Client Approval!"
            : "Theme & Style Studio saved",
      );
      qc.invalidateQueries({ queryKey: ["partner-academies-admin"] });
      qc.invalidateQueries({ queryKey: ["partner-academies-public"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  if (!activeAcademy) {
    return (
      <Card className="glass p-8 text-center text-sm text-muted-foreground">
        Create a partner academy first to customize its theme in the Style Studio.
      </Card>
    );
  }

  const reviewUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/academies/${activeAcademy.slug}?review=${activeAcademy.approval_token}`
      : `https://besuite.makemeartist.com/academies/${activeAcademy.slug}?review=${activeAcademy.approval_token}`;

  const copyReviewLink = () => {
    navigator.clipboard.writeText(reviewUrl);
    toast.success("Client Review & Approval link copied");
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
      {/* Left Studio Controls */}
      <Card className="glass h-fit p-5 space-y-5">
        <div>
          <Label className="text-xs">Partner Academy</Label>
          <Select value={activeAcademy.id} onValueChange={onSelectId}>
            <SelectTrigger className="mt-1">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {academies.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Presets */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold">
            <Sparkles className="h-3.5 w-3.5" /> Luxury Style Presets
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(THEME_PRESETS) as Array<Exclude<ThemePresetId, "custom">>).map((pid) => {
              const p = THEME_PRESETS[pid];
              const selected = theme.preset === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => applyPreset(pid)}
                  className={`rounded-lg border p-2.5 text-left transition-all ${
                    selected
                      ? "border-gold bg-gold/15"
                      : "border-border/50 bg-background/40 hover:border-gold/40"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-3 w-3 rounded-full border border-white/20"
                      style={{ backgroundColor: p.config.surface_color }}
                    />
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: p.config.primary_color }}
                    />
                  </div>
                  <div className="mt-1.5 text-xs font-medium leading-tight">{p.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Colors */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-gold">
            <Palette className="h-3.5 w-3.5" /> Brand Colors &amp; Mode
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <Label className="text-[11px]">Surface Mode</Label>
              <Select
                value={theme.mode}
                onValueChange={(v) =>
                  updateTheme({ ...theme, preset: "custom", mode: v as "dark" | "light" })
                }
              >
                <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dark">Dark (Obsidian)</SelectItem>
                  <SelectItem value="light">Light (Editorial)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[11px]">Primary Brand</Label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="color"
                  value={theme.primary_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", primary_color: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
                <Input
                  className="h-8 font-mono text-[11px]"
                  value={theme.primary_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", primary_color: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label className="text-[11px]">Page Surface</Label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="color"
                  value={theme.surface_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", surface_color: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
                <Input
                  className="h-8 font-mono text-[11px]"
                  value={theme.surface_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", surface_color: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label className="text-[11px]">Text Color</Label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="color"
                  value={theme.text_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", text_color: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
                <Input
                  className="h-8 font-mono text-[11px]"
                  value={theme.text_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", text_color: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label className="text-[11px]">Secondary Tint</Label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="color"
                  value={theme.secondary_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", secondary_color: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
                <Input
                  className="h-8 font-mono text-[11px]"
                  value={theme.secondary_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", secondary_color: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label className="text-[11px]">Accent Highlight</Label>
              <div className="mt-1 flex items-center gap-1.5">
                <input
                  type="color"
                  value={theme.accent_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", accent_color: e.target.value })}
                  className="h-8 w-10 cursor-pointer rounded border border-border bg-transparent"
                />
                <Input
                  className="h-8 font-mono text-[11px]"
                  value={theme.accent_color}
                  onChange={(e) => updateTheme({ ...theme, preset: "custom", accent_color: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Typography & Layout */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div>
            <Label className="text-[11px]">Heading Font</Label>
            <Select
              value={theme.heading_font}
              onValueChange={(v) => updateTheme({ ...theme, preset: "custom", heading_font: v })}
            >
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {HEADING_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-[11px]">Body Font</Label>
            <Select
              value={theme.body_font}
              onValueChange={(v) => updateTheme({ ...theme, preset: "custom", body_font: v })}
            >
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {BODY_FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-[11px]">Corner Radius</Label>
            <Select
              value={theme.border_radius}
              onValueChange={(v) => updateTheme({ ...theme, border_radius: v as any })}
            >
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="sharp">Architectural Sharp</SelectItem>
                <SelectItem value="rounded">Editorial Rounded</SelectItem>
                <SelectItem value="pill">Soft Pill</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-[11px]">Hero Layout</Label>
            <Select
              value={theme.hero_layout}
              onValueChange={(v) => updateTheme({ ...theme, hero_layout: v as any })}
            >
              <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="split-editorial">Split Editorial</SelectItem>
                <SelectItem value="full-bleed-luxury">Full-Bleed Luxury</SelectItem>
                <SelectItem value="centered-atelier">Centered Atelier</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Client Approval Workflow */}
        <div className="rounded-xl border border-gold/30 bg-card/60 p-3.5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gold">Client Approval Workflow</span>
            <Badge variant="outline" className="capitalize">
              {approvalStatus.replace("_", " ")}
            </Badge>
          </div>
          <Select
            value={approvalStatus}
            onValueChange={(v) => {
              setApprovalStatus(v);
              persistStudioChange({ approvalStatus: v });
            }}
          >
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="pending_approval">Pending Client Approval</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="published">Published Live</SelectItem>
            </SelectContent>
          </Select>
          <Input
            className="h-8 text-xs"
            placeholder="Approver / Client Name"
            value={approvedBy}
            onChange={(e) => {
              const v = e.target.value;
              setApprovedBy(v);
              persistStudioChange({ approvedBy: v });
            }}
          />
          <Textarea
            rows={2}
            className="text-xs"
            placeholder="Client review notes or feedback…"
            value={clientNotes}
            onChange={(e) => {
              const v = e.target.value;
              setClientNotes(v);
              persistStudioChange({ clientNotes: v });
            }}
          />
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="flex-1 text-[11px]" onClick={copyReviewLink}>
              <Copy className="mr-1 h-3 w-3" /> Copy Review Link
            </Button>
            <a href={`/academies/${activeAcademy.slug}?review=${activeAcademy.approval_token}`} target="_blank" rel="noreferrer">
              <Button size="sm" variant="outline" className="text-[11px]">
                <ExternalLink className="h-3 w-3" />
              </Button>
            </a>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {dirty && (
            <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
              <span>Unsaved theme draft preserved</span>
              <button
                type="button"
                onClick={discardStudioDraft}
                className="inline-flex items-center gap-1 underline hover:text-amber-200"
              >
                <RotateCcw className="h-3 w-3" /> Discard
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={saveTheme.isPending}
              onClick={() => saveTheme.mutate(undefined)}
            >
              Save Draft/Theme
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={saveTheme.isPending}
              onClick={() => saveTheme.mutate("pending_approval")}
            >
              <Send className="mr-1 h-3 w-3" /> Mark Pending
            </Button>
          </div>
          <Button
            className="w-full bg-gradient-gold text-background shadow-gold"
            disabled={saveTheme.isPending}
            onClick={() => saveTheme.mutate("published")}
          >
            <CheckCircle2 className="mr-1.5 h-4 w-4" /> Save &amp; Publish to makemeartist.com/{activeAcademy.slug}
          </Button>
        </div>
      </Card>

      {/* Right Live Preview Frame */}
      <Card className="glass flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-card/50 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium text-foreground">Live Interactive Preview</span>
            <span className="text-muted-foreground font-mono">makemeartist.com/{activeAcademy.slug}</span>
          </div>
          <div className="flex items-center gap-1 rounded-lg border border-border/50 p-0.5">
            <Button
              size="sm"
              variant={viewport === "desktop" ? "default" : "ghost"}
              className="h-7 px-2"
              onClick={() => updateViewport("desktop")}
            >
              <Monitor className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant={viewport === "tablet" ? "default" : "ghost"}
              className="h-7 px-2"
              onClick={() => updateViewport("tablet")}
            >
              <Tablet className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="sm"
              variant={viewport === "mobile" ? "default" : "ghost"}
              className="h-7 px-2"
              onClick={() => updateViewport("mobile")}
            >
              <Smartphone className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-black/40 p-4">
          <div
            className="mx-auto overflow-hidden rounded-xl border border-border/60 shadow-2xl transition-all duration-300"
            style={{
              width: viewport === "mobile" ? "390px" : viewport === "tablet" ? "768px" : "100%",
              maxWidth: "100%",
            }}
          >
            <PartnerAcademyLanding
              academy={activeAcademy}
              courses={courses}
              globalSettings={globalSettings}
              partnerDirectory={academies}
              themeOverride={theme}
              isPreview
            />
          </div>
        </div>
      </Card>
    </div>
  );
}
