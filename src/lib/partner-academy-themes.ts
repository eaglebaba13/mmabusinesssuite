import type * as React from "react";
import type { Database } from "@/integrations/supabase/types";

export type GlobalSettingsRow = Database["public"]["Tables"]["global_settings"]["Row"];
export type PartnerAcademyRow = Database["public"]["Tables"]["partner_academies"]["Row"];
export type AcademyCourseRow = Database["public"]["Tables"]["academy_courses"]["Row"];

export type ThemePresetId =
  | "royal-gold-obsidian"
  | "editorial-rose-cream"
  | "violet-atelier"
  | "warm-minimal-ivory"
  | "custom";

export type ThemeMode = "dark" | "light";
export type BorderRadiusStyle = "sharp" | "rounded" | "pill";
export type SectionSpacingStyle = "compact" | "luxury" | "spacious";
export type HeroLayoutStyle = "split-editorial" | "full-bleed-luxury" | "centered-atelier";

export interface PartnerThemeConfig {
  preset: ThemePresetId;
  mode: ThemeMode;
  primary_color: string;
  secondary_color: string;
  accent_color: string;
  surface_color: string;
  text_color: string;
  heading_font: string;
  body_font: string;
  border_radius: BorderRadiusStyle;
  section_spacing: SectionSpacingStyle;
  hero_layout: HeroLayoutStyle;
}

export interface CourseOverrideEntry {
  superprofile_url?: string;
  featured?: boolean;
  hidden?: boolean;
}

export const THEME_PRESETS: Record<
  Exclude<ThemePresetId, "custom">,
  { label: string; inspiration: string; config: PartnerThemeConfig }
> = {
  "royal-gold-obsidian": {
    label: "Royal Gold & Obsidian",
    inspiration: "Empire Beauty Academy · Dark Obsidian & Brass",
    config: {
      preset: "royal-gold-obsidian",
      mode: "dark",
      primary_color: "#C9A84C",
      secondary_color: "#1B1814",
      accent_color: "#F0D78C",
      surface_color: "#0D0C0B",
      text_color: "#F7F3EA",
      heading_font: "Playfair Display",
      body_font: "Inter",
      border_radius: "rounded",
      section_spacing: "luxury",
      hero_layout: "full-bleed-luxury",
    },
  },
  "editorial-rose-cream": {
    label: "Editorial Rose & Ivory",
    inspiration: "Luxury Parisian Bridal Campaign · Soft Blush",
    config: {
      preset: "editorial-rose-cream",
      mode: "light",
      primary_color: "#9E5B68",
      secondary_color: "#F4E7E4",
      accent_color: "#C58F5D",
      surface_color: "#FCF8F5",
      text_color: "#22181A",
      heading_font: "Cormorant Garamond",
      body_font: "Plus Jakarta Sans",
      border_radius: "rounded",
      section_spacing: "luxury",
      hero_layout: "split-editorial",
    },
  },
  "violet-atelier": {
    label: "Violet Atelier",
    inspiration: "Lofiel Beauty Academy · Crisp Editorial Split",
    config: {
      preset: "violet-atelier",
      mode: "light",
      primary_color: "#6B4E9B",
      secondary_color: "#EDE7F6",
      accent_color: "#9B7EDE",
      surface_color: "#FAF8FD",
      text_color: "#1D1726",
      heading_font: "Playfair Display",
      body_font: "Plus Jakarta Sans",
      border_radius: "pill",
      section_spacing: "luxury",
      hero_layout: "split-editorial",
    },
  },
  "warm-minimal-ivory": {
    label: "Warm Minimalist",
    inspiration: "Zion Academy · Calm Architectural Luxury",
    config: {
      preset: "warm-minimal-ivory",
      mode: "light",
      primary_color: "#7D5A44",
      secondary_color: "#EFE8DF",
      accent_color: "#B89476",
      surface_color: "#FBF9F6",
      text_color: "#231C17",
      heading_font: "Cormorant Garamond",
      body_font: "Inter",
      border_radius: "sharp",
      section_spacing: "spacious",
      hero_layout: "centered-atelier",
    },
  },
};

export const HEADING_FONTS = [
  "Playfair Display",
  "Cormorant Garamond",
  "Cinzel",
  "Plus Jakarta Sans",
];

export const BODY_FONTS = ["Inter", "Plus Jakarta Sans", "Cormorant Garamond"];

export function normalizeThemeConfig(raw: unknown): PartnerThemeConfig {
  const base = THEME_PRESETS["royal-gold-obsidian"].config;
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const preset = (
    typeof obj.preset === "string" &&
    ["royal-gold-obsidian", "editorial-rose-cream", "violet-atelier", "warm-minimal-ivory", "custom"].includes(
      obj.preset,
    )
      ? obj.preset
      : base.preset
  ) as ThemePresetId;

  return {
    preset,
    mode: obj.mode === "light" || obj.mode === "dark" ? obj.mode : base.mode,
    primary_color: typeof obj.primary_color === "string" && obj.primary_color ? obj.primary_color : base.primary_color,
    secondary_color:
      typeof obj.secondary_color === "string" && obj.secondary_color ? obj.secondary_color : base.secondary_color,
    accent_color: typeof obj.accent_color === "string" && obj.accent_color ? obj.accent_color : base.accent_color,
    surface_color: typeof obj.surface_color === "string" && obj.surface_color ? obj.surface_color : base.surface_color,
    text_color: typeof obj.text_color === "string" && obj.text_color ? obj.text_color : base.text_color,
    heading_font: typeof obj.heading_font === "string" && obj.heading_font ? obj.heading_font : base.heading_font,
    body_font: typeof obj.body_font === "string" && obj.body_font ? obj.body_font : base.body_font,
    border_radius:
      obj.border_radius === "sharp" || obj.border_radius === "rounded" || obj.border_radius === "pill"
        ? obj.border_radius
        : base.border_radius,
    section_spacing:
      obj.section_spacing === "compact" || obj.section_spacing === "luxury" || obj.section_spacing === "spacious"
        ? obj.section_spacing
        : base.section_spacing,
    hero_layout:
      obj.hero_layout === "split-editorial" ||
      obj.hero_layout === "full-bleed-luxury" ||
      obj.hero_layout === "centered-atelier"
        ? obj.hero_layout
        : base.hero_layout,
  };
}

export function resolveCourseCheckoutUrl(
  course: Pick<AcademyCourseRow, "slug" | "superprofile_url">,
  academyOverrides: unknown,
  defaultUrl?: string | null,
): string {
  const overrides =
    academyOverrides && typeof academyOverrides === "object"
      ? (academyOverrides as Record<string, CourseOverrideEntry>)
      : {};
  const perPartner = overrides[course.slug]?.superprofile_url?.trim();
  if (perPartner) return perPartner;
  if (course.superprofile_url?.trim()) return course.superprofile_url.trim();
  return defaultUrl?.trim() || "https://superprofile.bio/makemeartistt";
}

export function getThemeStyles(theme: PartnerThemeConfig) {
  const radius =
    theme.border_radius === "sharp"
      ? "0.25rem"
      : theme.border_radius === "pill"
        ? "1.5rem"
        : "0.875rem";
  const btnRadius =
    theme.border_radius === "sharp"
      ? "0.25rem"
      : theme.border_radius === "pill"
        ? "9999px"
        : "0.625rem";
  const sectionPadY =
    theme.section_spacing === "compact"
      ? "3.5rem"
      : theme.section_spacing === "spacious"
        ? "7rem"
        : "5rem";

  const isDark = theme.mode === "dark";
  const cardBg = isDark ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.82)";
  const mutedText = isDark ? "rgba(247,243,234,0.68)" : "rgba(31,26,23,0.68)";
  const hairline = isDark ? "rgba(255,255,255,0.11)" : "rgba(31,26,23,0.1)";
  const ctaText = isDark ? "#0D0C0B" : "#FFFFFF";

  const cssVars: React.CSSProperties = {
    backgroundColor: theme.surface_color,
    color: theme.text_color,
    fontFamily: `"${theme.body_font}", system-ui, sans-serif`,
    ["--pa-primary" as string]: theme.primary_color,
    ["--pa-secondary" as string]: theme.secondary_color,
    ["--pa-accent" as string]: theme.accent_color,
    ["--pa-surface" as string]: theme.surface_color,
    ["--pa-text" as string]: theme.text_color,
    ["--pa-muted" as string]: mutedText,
    ["--pa-card" as string]: cardBg,
    ["--pa-border" as string]: hairline,
    ["--pa-radius" as string]: radius,
    ["--pa-btn-radius" as string]: btnRadius,
    ["--pa-section-py" as string]: sectionPadY,
    ["--pa-cta-text" as string]: ctaText,
    ["--pa-heading-font" as string]: `"${theme.heading_font}", Georgia, serif`,
  };

  return { cssVars, isDark, cardBg, mutedText, hairline, radius, btnRadius, sectionPadY, ctaText };
}

export function slugifyAcademyName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 72);
}

export function formatWhatsAppHref(phoneOrWa: string, message?: string): string {
  const digits = (phoneOrWa || "").replace(/[^0-9]/g, "");
  const normalized = digits.length === 10 ? `91${digits}` : digits || "919829000000";
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${normalized}${text}`;
}
