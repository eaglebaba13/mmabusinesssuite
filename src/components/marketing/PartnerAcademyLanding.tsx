import * as React from "react";
import {
  Phone,
  MessageCircle,
  MapPin,
  Sparkles,
  Award,
  Clock,
  ArrowUpRight,
  CheckCircle2,
  Star,
  Send,
  GraduationCap,
  ShieldCheck,
  ThumbsUp,
  MessageSquarePlus,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  formatWhatsAppHref,
  getThemeStyles,
  normalizeThemeConfig,
  resolveCourseCheckoutUrl,
  type AcademyCourseRow,
  type GlobalSettingsRow,
  type PartnerAcademyRow,
  type PartnerThemeConfig,
} from "@/lib/partner-academy-themes";

const DEFAULT_HERO =
  "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=1400&q=85";
const DEFAULT_FOUNDER =
  "https://images.unsplash.com/photo-1594744803329-e58b31de8bf5?auto=format&fit=crop&w=900&q=80";

const TESTIMONIALS = [
  {
    name: "Aarohi Sharma",
    track: "1-Month Pro Makeup Graduate",
    quote:
      "Practising on live bridal models with real studio lighting transformed my confidence. I booked my first four bridal clients within three weeks of graduating.",
  },
  {
    name: "Meher Kaur",
    track: "Skin & Aesthetics Specialist",
    quote:
      "The faculty breaks down skin science and HydraFacial protocols with surgical clarity. Every kit, product, and client script is ready for real salon floors.",
  },
  {
    name: "Rhea Malhotra",
    track: "Nail Extensions & Art",
    quote:
      "Small batch attention meant every apex, cuticle prep, and 3D nail finish was checked step by step. Truly feels like an international beauty atelier.",
  },
];

interface Props {
  academy: Partial<PartnerAcademyRow> & {
    name: string;
    slug: string;
  };
  courses: AcademyCourseRow[];
  globalSettings: GlobalSettingsRow | null;
  partnerDirectory?: Array<Pick<PartnerAcademyRow, "id" | "name" | "slug" | "city" | "locality">>;
  themeOverride?: PartnerThemeConfig;
  isPreview?: boolean;
  reviewToken?: string;
  isMainMakemeartistHost?: boolean;
  onReviewCompleted?: (status: string) => void;
}

export function PartnerAcademyLanding({
  academy,
  courses,
  globalSettings,
  partnerDirectory = [],
  themeOverride,
  isPreview = false,
  reviewToken,
  isMainMakemeartistHost = false,
  onReviewCompleted,
}: Props) {
  const theme = React.useMemo(
    () => themeOverride ?? normalizeThemeConfig(academy.theme_config),
    [themeOverride, academy.theme_config],
  );
  const styles = React.useMemo(() => getThemeStyles(theme), [theme]);

  const commonPhone = globalSettings?.common_phone || "+91 98290 00000";
  const commonWa = globalSettings?.common_whatsapp || commonPhone;

  const [courseFilter, setCourseFilter] = React.useState<"all" | "1_month_pro" | "short_term">("all");
  const [selectedCourseId, setSelectedCourseId] = React.useState<string>("");
  const [selectedCourseName, setSelectedCourseName] = React.useState<string>("");
  const [enquiry, setEnquiry] = React.useState({
    name: "",
    mobile: "",
    email: "",
    city: academy.city || "",
    preferred_mode: "offline" as "offline" | "online" | "hybrid",
    message: "",
  });
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);

  // Client Approval Review Bar state
  const [reviewName, setReviewName] = React.useState("");
  const [reviewNotes, setReviewNotes] = React.useState(academy.client_notes || "");
  const [reviewBusy, setReviewBusy] = React.useState(false);
  const [localApprovalStatus, setLocalApprovalStatus] = React.useState(
    academy.approval_status || "draft",
  );

  React.useEffect(() => {
    setLocalApprovalStatus(academy.approval_status || "draft");
  }, [academy.approval_status]);

  const proCourses = courses.filter((c) => c.category_group === "1_month_pro");
  const shortCourses = courses.filter((c) => c.category_group === "short_term");

  const gallery = React.useMemo(() => {
    if (Array.isArray(academy.gallery_images) && academy.gallery_images.length > 0) {
      return academy.gallery_images.filter((x): x is string => typeof x === "string" && x.length > 0);
    }
    return [
      "https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=800&q=80",
      "https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=800&q=80",
      "https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=800&q=80",
    ];
  }, [academy.gallery_images]);

  const highlights = React.useMemo(() => {
    if (Array.isArray(academy.highlights) && academy.highlights.length > 0) {
      return academy.highlights.filter((x): x is string => typeof x === "string");
    }
    return [
      "100% Hands-On Live Model Practice",
      "Authorized Make Me Artist Certification",
      "Pro Vanity & Salon Kit Guidance",
      "Dedicated Placement & Business Mentorship",
    ];
  }, [academy.highlights]);

  const scrollToEnquiry = (course?: AcademyCourseRow) => {
    if (course) {
      setSelectedCourseId(course.id);
      setSelectedCourseName(`${course.title} (${course.duration_label})`);
    }
    if (isPreview) return;
    document.getElementById("academy-enquiry")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview) {
      toast.info("Preview mode — live form submissions are disabled.");
      return;
    }
    setSubmitting(true);
    try {
      const resp = await fetch("/api/public/academy-enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academy_slug: academy.slug,
          course_id: selectedCourseId || null,
          course_name: selectedCourseName || null,
          ...enquiry,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error ?? "Could not submit enquiry");
      setSubmitted(true);
      toast.success("Enquiry received! Our admissions counsellor will reach out shortly.");
    } catch (err: any) {
      toast.error(err?.message ?? "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleClientDecision = async (action: "approve" | "request_changes") => {
    if (!reviewToken) return;
    if (action === "approve" && !reviewName.trim()) {
      toast.error("Please enter your name before approving.");
      return;
    }
    setReviewBusy(true);
    try {
      const { data, error } = await supabase.rpc("submit_partner_client_approval", {
        _slug: academy.slug,
        _token: reviewToken,
        _action: action,
        _approved_by: reviewName.trim() || "Client Reviewer",
        _client_notes: reviewNotes.trim() || undefined,
      });
      if (error) throw error;
      const next = (data as any)?.approval_status || (action === "approve" ? "approved" : "pending_approval");
      setLocalApprovalStatus(next);
      onReviewCompleted?.(next);
      toast.success(
        action === "approve"
          ? "Theme approved! MMA team can now publish live."
          : "Feedback saved for our design studio.",
      );
    } catch (err: any) {
      toast.error(err?.message ?? "Could not submit review");
    } finally {
      setReviewBusy(false);
    }
  };

  const waHref = formatWhatsAppHref(
    commonWa,
    `Hi Make Me Artist Team, I want admission details for ${academy.name}.`,
  );

  const initials = academy.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  const renderCourseCard = (course: AcademyCourseRow) => {
    const buyUrl = resolveCourseCheckoutUrl(
      course,
      academy.course_overrides,
      globalSettings?.default_superprofile_url,
    );
    const modules = Array.isArray(course.modules)
      ? course.modules.filter((m): m is string => typeof m === "string").slice(0, 4)
      : [];

    return (
      <article
        key={course.id}
        className="group flex flex-col overflow-hidden transition-all duration-300 hover:-translate-y-1"
        style={{
          backgroundColor: styles.cardBg,
          border: `1px solid ${styles.hairline}`,
          borderRadius: styles.radius,
        }}
      >
        <div className="relative aspect-[16/10] w-full overflow-hidden">
          <img
            src={
              course.thumbnail_url ||
              "https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?auto=format&fit=crop&w=900&q=80"
            }
            alt={course.title}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
          <div
            className="absolute inset-0"
            style={{
              background: "linear-gradient(180deg, transparent 45%, rgba(0,0,0,0.68) 100%)",
            }}
          />
          <div className="absolute left-3.5 top-3.5 flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-widest backdrop-blur-md"
              style={{
                backgroundColor: theme.mode === "dark" ? "rgba(13,12,11,0.78)" : "rgba(255,255,255,0.92)",
                color: theme.primary_color,
                border: `1px solid ${theme.primary_color}55`,
                borderRadius: styles.btnRadius,
              }}
            >
              <Clock className="h-3 w-3" /> {course.duration_label}
            </span>
          </div>
          <div className="absolute bottom-3 left-4 right-4">
            <span className="text-[10px] uppercase tracking-[0.2em] text-white/80">
              {course.category_group === "1_month_pro" ? "Professional Diploma" : "Short-Term Intensive"}
            </span>
          </div>
        </div>

        <div className="flex flex-1 flex-col p-5">
          <h3
            className="text-xl font-semibold tracking-tight"
            style={{ fontFamily: "var(--pa-heading-font)" }}
          >
            {course.title}
          </h3>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: styles.mutedText }}>
            {course.short_summary}
          </p>

          {modules.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-[11px]" style={{ color: styles.mutedText }}>
              {modules.map((mod, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <CheckCircle2
                    className="mt-0.5 h-3 w-3 shrink-0"
                    style={{ color: theme.primary_color }}
                  />
                  <span>{mod}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex items-center gap-2 pt-3" style={{ borderTop: `1px solid ${styles.hairline}` }}>
            <a
              href={isPreview ? undefined : buyUrl}
              target={isPreview ? undefined : "_blank"}
              rel={isPreview ? undefined : "noopener noreferrer"}
              onClick={(e) => {
                if (isPreview) {
                  e.preventDefault();
                  toast.info(`Superprofile link: ${buyUrl}`);
                }
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: theme.primary_color,
                color: styles.ctaText,
                borderRadius: styles.btnRadius,
              }}
            >
              Enroll / Buy Now <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={() => scrollToEnquiry(course)}
              className="inline-flex items-center justify-center px-3 py-2.5 text-xs font-medium transition-colors"
              style={{
                border: `1px solid ${styles.hairline}`,
                borderRadius: styles.btnRadius,
                color: theme.text_color,
              }}
            >
              Enquire
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div style={styles.cssVars} className="min-h-screen antialiased selection:opacity-90">
      {/* Client Approval Review Banner */}
      {reviewToken && (
        <div
          className="sticky top-0 z-50 border-b px-4 py-3 backdrop-blur-xl"
          style={{
            backgroundColor: theme.mode === "dark" ? "rgba(18,16,14,0.95)" : "rgba(255,252,247,0.96)",
            borderColor: `${theme.primary_color}55`,
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4" style={{ color: theme.primary_color }} />
              <span>
                <strong>Client Design Approval</strong> · Status:{" "}
                <span className="uppercase font-semibold" style={{ color: theme.primary_color }}>
                  {localApprovalStatus.replace("_", " ")}
                </span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Your Name *"
                value={reviewName}
                onChange={(e) => setReviewName(e.target.value)}
                className="rounded px-2.5 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  color: theme.text_color,
                }}
              />
              <input
                type="text"
                placeholder="Optional design notes…"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="rounded px-2.5 py-1.5 text-xs outline-none w-48"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  color: theme.text_color,
                }}
              />
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleClientDecision("request_changes")}
                className="inline-flex items-center gap-1 rounded px-3 py-1.5 font-medium"
                style={{ border: `1px solid ${styles.hairline}` }}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> Request Changes
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => handleClientDecision("approve")}
                className="inline-flex items-center gap-1 rounded px-3.5 py-1.5 font-semibold"
                style={{ backgroundColor: theme.primary_color, color: styles.ctaText }}
              >
                <ThumbsUp className="h-3.5 w-3.5" /> Approve & Sign Off
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Luxury Header */}
      <header
        className="sticky top-0 z-40 backdrop-blur-xl"
        style={{
          backgroundColor: theme.mode === "dark" ? "rgba(13,12,11,0.82)" : "rgba(252,248,245,0.86)",
          borderBottom: `1px solid ${styles.hairline}`,
        }}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            {academy.logo_url ? (
              <img
                src={academy.logo_url}
                alt={academy.name}
                className="h-10 w-10 rounded-full object-cover"
                style={{ border: `1px solid ${theme.primary_color}66` }}
              />
            ) : (
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center text-sm font-semibold"
                style={{
                  backgroundColor: theme.secondary_color,
                  color: theme.primary_color,
                  border: `1px solid ${theme.primary_color}55`,
                  borderRadius: styles.btnRadius,
                  fontFamily: "var(--pa-heading-font)",
                }}
              >
                {initials || "MMA"}
              </div>
            )}
            <div className="min-w-0">
              <div
                className="truncate text-base font-semibold leading-tight"
                style={{ fontFamily: "var(--pa-heading-font)" }}
              >
                {academy.name}
              </div>
              <div className="truncate text-[10px] uppercase tracking-[0.18em]" style={{ color: styles.mutedText }}>
                {[academy.locality, academy.city].filter(Boolean).join(" · ") || "Authorized MMA Partner"}
              </div>
            </div>
          </div>

          <nav className="hidden items-center gap-7 text-xs font-medium lg:flex" style={{ color: styles.mutedText }}>
            <a href="#academy-philosophy" className="hover:opacity-100 opacity-85">Philosophy</a>
            <a href="#academy-courses" className="hover:opacity-100 opacity-85">Courses</a>
            <a href="#academy-gallery" className="hover:opacity-100 opacity-85">Lookbook</a>
            <a href="#academy-enquiry" className="hover:opacity-100 opacity-85">Admissions</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href={isPreview ? undefined : `tel:${commonPhone.replace(/\s+/g, "")}`}
              onClick={(e) => isPreview && e.preventDefault()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium"
              style={{ border: `1px solid ${styles.hairline}`, borderRadius: styles.btnRadius }}
            >
              <Phone className="h-3.5 w-3.5" style={{ color: theme.primary_color }} />
              {commonPhone}
            </a>
            <a
              href={isPreview ? undefined : waHref}
              target={isPreview ? undefined : "_blank"}
              rel="noopener noreferrer"
              onClick={(e) => isPreview && e.preventDefault()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold shadow-sm transition-opacity hover:opacity-90"
              style={{
                backgroundColor: theme.primary_color,
                color: styles.ctaText,
                borderRadius: styles.btnRadius,
              }}
            >
              <MessageCircle className="h-3.5 w-3.5" /> Enquire / WhatsApp
            </a>
          </div>
        </div>
      </header>

      {/* Editorial Luxury Hero */}
      <section
        className="relative overflow-hidden"
        style={{ paddingTop: styles.sectionPadY, paddingBottom: styles.sectionPadY }}
      >
        {theme.hero_layout === "full-bleed-luxury" ? (
          <div className="mx-auto max-w-7xl px-5">
            <div
              className="relative overflow-hidden p-8 md:p-16"
              style={{
                borderRadius: styles.radius,
                border: `1px solid ${theme.primary_color}44`,
                minHeight: "520px",
              }}
            >
              <img
                src={academy.hero_image_url || DEFAULT_HERO}
                alt={academy.name}
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(95deg, rgba(10,9,8,0.9) 0%, rgba(10,9,8,0.72) 55%, rgba(10,9,8,0.35) 100%)",
                }}
              />
              <div className="relative z-10 max-w-2xl text-white">
                <span
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] uppercase tracking-[0.2em]"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.08)",
                    border: `1px solid ${theme.primary_color}88`,
                    color: theme.accent_color,
                    borderRadius: styles.btnRadius,
                  }}
                >
                  <MapPin className="h-3 w-3" /> {[academy.locality, academy.city].filter(Boolean).join(" · ") || "Flagship Campus"}
                </span>
                <h1
                  className="mt-5 text-4xl font-semibold leading-[1.06] md:text-6xl"
                  style={{ fontFamily: "var(--pa-heading-font)" }}
                >
                  {academy.name}
                </h1>
                <p className="mt-4 text-base leading-relaxed text-white/80 md:text-lg">
                  {academy.tagline ||
                    "Atelier-grade mastery across Makeup, Hair, Nails, Skin Aesthetics & Cosmetology."}
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <a
                    href="#academy-courses"
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold"
                    style={{
                      backgroundColor: theme.primary_color,
                      color: styles.ctaText,
                      borderRadius: styles.btnRadius,
                    }}
                  >
                    Explore Courses <ArrowUpRight className="h-4 w-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => scrollToEnquiry()}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white"
                    style={{
                      border: "1px solid rgba(255,255,255,0.35)",
                      borderRadius: styles.btnRadius,
                    }}
                  >
                    Book Counselling
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : theme.hero_layout === "centered-atelier" ? (
          <div className="mx-auto max-w-5xl px-5 text-center">
            <span
              className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] uppercase tracking-[0.22em]"
              style={{
                backgroundColor: theme.secondary_color,
                color: theme.primary_color,
                borderRadius: styles.btnRadius,
              }}
            >
              <Sparkles className="h-3 w-3" /> {[academy.locality, academy.city].filter(Boolean).join(" · ") || "Authorized MMA Academy"}
            </span>
            <h1
              className="mt-5 text-4xl font-semibold leading-[1.06] md:text-6xl"
              style={{ fontFamily: "var(--pa-heading-font)" }}
            >
              {academy.name}
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed md:text-lg" style={{ color: styles.mutedText }}>
              {academy.tagline ||
                "Atelier-grade mastery across Makeup, Hair, Nails, Skin Aesthetics & Cosmetology."}
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <a
                href="#academy-courses"
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold"
                style={{
                  backgroundColor: theme.primary_color,
                  color: styles.ctaText,
                  borderRadius: styles.btnRadius,
                }}
              >
                Explore Courses <ArrowUpRight className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={() => scrollToEnquiry()}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium"
                style={{ border: `1px solid ${styles.hairline}`, borderRadius: styles.btnRadius }}
              >
                Speak to Counsellor
              </button>
            </div>
            <div
              className="mt-10 overflow-hidden"
              style={{ borderRadius: styles.radius, border: `1px solid ${styles.hairline}` }}
            >
              <img
                src={academy.hero_image_url || DEFAULT_HERO}
                alt={academy.name}
                className="aspect-[21/9] w-full object-cover"
              />
            </div>
          </div>
        ) : (
          /* Default: split-editorial */
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 lg:grid-cols-12">
            <div className="lg:col-span-6 space-y-6">
              <span
                className="inline-flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium uppercase tracking-[0.2em]"
                style={{
                  backgroundColor: theme.secondary_color,
                  color: theme.primary_color,
                  borderRadius: styles.btnRadius,
                }}
              >
                <MapPin className="h-3 w-3" /> {[academy.locality, academy.city].filter(Boolean).join(" · ") || "Authorized MMA Partner"}
              </span>
              <h1
                className="text-4xl font-semibold leading-[1.06] md:text-6xl"
                style={{ fontFamily: "var(--pa-heading-font)" }}
              >
                {academy.name}
              </h1>
              <p className="text-base leading-relaxed md:text-lg" style={{ color: styles.mutedText }}>
                {academy.tagline ||
                  "Editorial luxury training across 5 Pro Diplomas & 5 Fast-Track Beauty Certifications."}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a
                  href="#academy-courses"
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: theme.primary_color,
                    color: styles.ctaText,
                    borderRadius: styles.btnRadius,
                  }}
                >
                  Explore Courses <ArrowUpRight className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => scrollToEnquiry()}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium"
                  style={{ border: `1px solid ${styles.hairline}`, borderRadius: styles.btnRadius }}
                >
                  Book Campus Tour
                </button>
              </div>
              <div
                className="grid grid-cols-3 gap-4 pt-6 text-xs"
                style={{ borderTop: `1px solid ${styles.hairline}` }}
              >
                <div>
                  <div className="text-xl font-semibold" style={{ color: theme.primary_color, fontFamily: "var(--pa-heading-font)" }}>10</div>
                  <div style={{ color: styles.mutedText }}>Pro &amp; Short Tracks</div>
                </div>
                <div>
                  <div className="text-xl font-semibold" style={{ color: theme.primary_color, fontFamily: "var(--pa-heading-font)" }}>100%</div>
                  <div style={{ color: styles.mutedText }}>Live Model Practice</div>
                </div>
                <div>
                  <div className="text-xl font-semibold" style={{ color: theme.primary_color, fontFamily: "var(--pa-heading-font)" }}>MMA</div>
                  <div style={{ color: styles.mutedText }}>Global Certification</div>
                </div>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div
                className="relative overflow-hidden p-2"
                style={{
                  border: `1px solid ${theme.primary_color}44`,
                  borderRadius: styles.radius,
                  backgroundColor: styles.cardBg,
                }}
              >
                <img
                  src={academy.hero_image_url || DEFAULT_HERO}
                  alt={academy.name}
                  className="aspect-[4/3] w-full object-cover"
                  style={{ borderRadius: `calc(${styles.radius} - 4px)` }}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* About & Craft Philosophy */}
      <section
        id="academy-philosophy"
        style={{
          paddingTop: styles.sectionPadY,
          paddingBottom: styles.sectionPadY,
          borderTop: `1px solid ${styles.hairline}`,
        }}
      >
        <div className="mx-auto grid max-w-7xl gap-10 px-5 lg:grid-cols-12 items-center">
          <div className="lg:col-span-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: theme.primary_color }}>
              The Atelier Philosophy
            </div>
            <h2
              className="mt-2 text-3xl font-semibold md:text-4xl"
              style={{ fontFamily: "var(--pa-heading-font)" }}
            >
              Craftsmanship, Confidence &amp; Career Longevity
            </h2>
            <p className="mt-4 text-sm leading-relaxed" style={{ color: styles.mutedText }}>
              {academy.about_story ||
                "Backed by the Make Me Artist global curriculum, this studio pairs disciplined clinical and artistic training with real-world portfolio shoots, vanity curation, and direct entrepreneurial guidance."}
            </p>
            {academy.address && (
              <div
                className="mt-6 flex items-start gap-2.5 p-3.5 text-xs"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  borderRadius: styles.radius,
                }}
              >
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" style={{ color: theme.primary_color }} />
                <div>
                  <div className="font-semibold">Campus Address</div>
                  <div className="mt-0.5" style={{ color: styles.mutedText }}>{academy.address}</div>
                </div>
              </div>
            )}
          </div>
          <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
            {highlights.map((h, i) => (
              <div
                key={i}
                className="p-5 transition-colors"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  borderRadius: styles.radius,
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono" style={{ color: theme.primary_color }}>0{i + 1}</span>
                  <Award className="h-4 w-4" style={{ color: theme.primary_color }} />
                </div>
                <div className="mt-3 text-base font-medium" style={{ fontFamily: "var(--pa-heading-font)" }}>
                  {h}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Complete 10-Course Showcase */}
      <section
        id="academy-courses"
        style={{
          paddingTop: styles.sectionPadY,
          paddingBottom: styles.sectionPadY,
          borderTop: `1px solid ${styles.hairline}`,
        }}
      >
        <div className="mx-auto max-w-7xl px-5 space-y-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: theme.primary_color }}>
                Curated Curriculum
              </div>
              <h2
                className="mt-2 text-3xl font-semibold md:text-5xl"
                style={{ fontFamily: "var(--pa-heading-font)" }}
              >
                Signature Beauty Programmes
              </h2>
              <p className="mt-2 text-sm" style={{ color: styles.mutedText }}>
                5 Intensive 1-Month Pro Diplomas &amp; 5 High-Impact 2–7 Day Short-Term Workshops — enroll instantly via Superprofile.
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              {(
                [
                  { id: "all", label: "All Courses" },
                  { id: "1_month_pro", label: "1-Month Pro (5)" },
                  { id: "short_term", label: "2–7 Days Short Term (5)" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCourseFilter(tab.id)}
                  className="px-4 py-2 font-medium transition-colors"
                  style={{
                    backgroundColor: courseFilter === tab.id ? theme.primary_color : styles.cardBg,
                    color: courseFilter === tab.id ? styles.ctaText : theme.text_color,
                    border: `1px solid ${courseFilter === tab.id ? theme.primary_color : styles.hairline}`,
                    borderRadius: styles.btnRadius,
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {(courseFilter === "all" || courseFilter === "1_month_pro") && proCourses.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: theme.primary_color }}>
                <GraduationCap className="h-4 w-4" /> 1-Month Professional Courses ({proCourses.length})
              </div>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {proCourses.map(renderCourseCard)}
              </div>
            </div>
          )}

          {(courseFilter === "all" || courseFilter === "short_term") && shortCourses.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em]" style={{ color: theme.primary_color }}>
                <Sparkles className="h-4 w-4" /> 2–7 Days Short Term Courses ({shortCourses.length})
              </div>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {shortCourses.map(renderCourseCard)}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Expert Trainers & Lookbook Gallery */}
      <section
        id="academy-gallery"
        style={{
          paddingTop: styles.sectionPadY,
          paddingBottom: styles.sectionPadY,
          borderTop: `1px solid ${styles.hairline}`,
        }}
      >
        <div className="mx-auto max-w-7xl px-5 space-y-8">
          <div className="grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-4">
              <div
                className="overflow-hidden p-2"
                style={{
                  border: `1px solid ${theme.primary_color}44`,
                  borderRadius: styles.radius,
                  backgroundColor: styles.cardBg,
                }}
              >
                <img
                  src={academy.founder_image_url || DEFAULT_FOUNDER}
                  alt="Lead Educator"
                  className="aspect-[3/4] w-full object-cover"
                  style={{ borderRadius: `calc(${styles.radius} - 4px)` }}
                />
              </div>
            </div>
            <div className="lg:col-span-8 space-y-6">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: theme.primary_color }}>
                  Studio &amp; Editorial Lookbook
                </div>
                <h2
                  className="mt-2 text-3xl font-semibold md:text-4xl"
                  style={{ fontFamily: "var(--pa-heading-font)" }}
                >
                  Mentored by Senior Industry Educators
                </h2>
                <p className="mt-2 text-sm" style={{ color: styles.mutedText }}>
                  Every student builds a magazine-grade editorial portfolio spanning bridal glam, textured hair architecture, salon nails, and clinical aesthetics.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {gallery.slice(0, 3).map((src, i) => (
                  <div
                    key={i}
                    className="overflow-hidden"
                    style={{ borderRadius: styles.radius, border: `1px solid ${styles.hairline}` }}
                  >
                    <img
                      src={src}
                      alt={`${academy.name} portfolio ${i + 1}`}
                      className="aspect-square w-full object-cover transition-transform duration-500 hover:scale-105"
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials & Enquiry Form */}
      <section
        id="academy-enquiry"
        style={{
          paddingTop: styles.sectionPadY,
          paddingBottom: styles.sectionPadY,
          borderTop: `1px solid ${styles.hairline}`,
        }}
      >
        <div className="mx-auto max-w-7xl px-5 space-y-12">
          <div className="grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((t, i) => (
              <div
                key={i}
                className="p-6 space-y-3"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  borderRadius: styles.radius,
                }}
              >
                <div className="flex gap-1" style={{ color: theme.primary_color }}>
                  {[0, 1, 2, 3, 4].map((s) => (
                    <Star key={s} className="h-3.5 w-3.5 fill-current" />
                  ))}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: styles.mutedText }}>
                  &ldquo;{t.quote}&rdquo;
                </p>
                <div className="pt-2">
                  <div className="text-sm font-semibold">{t.name}</div>
                  <div className="text-[11px]" style={{ color: theme.primary_color }}>{t.track}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-8 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em]" style={{ color: theme.primary_color }}>
                Admissions Desk
              </div>
              <h2
                className="text-3xl font-semibold md:text-4xl"
                style={{ fontFamily: "var(--pa-heading-font)" }}
              >
                Reserve Your Batch or Request Fee &amp; Syllabus Guide
              </h2>
              <p className="text-sm leading-relaxed" style={{ color: styles.mutedText }}>
                Speak directly with Make Me Artist&apos;s central admissions desk or submit your preferred course below for {academy.name}.
              </p>

              <div
                className="space-y-3 p-5 text-xs"
                style={{
                  backgroundColor: styles.cardBg,
                  border: `1px solid ${styles.hairline}`,
                  borderRadius: styles.radius,
                }}
              >
                <div className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4" style={{ color: theme.primary_color }} />
                  <div>
                    <div style={{ color: styles.mutedText }}>Central Admissions Hotline</div>
                    <div className="text-sm font-semibold">{commonPhone}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <MapPin className="h-4 w-4" style={{ color: theme.primary_color }} />
                  <div>
                    <div style={{ color: styles.mutedText }}>Campus Location</div>
                    <div className="font-medium">{academy.address || `${academy.locality ?? ""} ${academy.city ?? ""}`}</div>
                  </div>
                </div>
              </div>
            </div>

            <div
              className="lg:col-span-7 p-6 md:p-8"
              style={{
                backgroundColor: styles.cardBg,
                border: `1px solid ${theme.primary_color}44`,
                borderRadius: styles.radius,
              }}
            >
              {submitted ? (
                <div className="py-10 text-center space-y-3">
                  <CheckCircle2 className="mx-auto h-10 w-10" style={{ color: theme.primary_color }} />
                  <h3 className="text-2xl font-semibold" style={{ fontFamily: "var(--pa-heading-font)" }}>
                    Enquiry Received
                  </h3>
                  <p className="text-sm" style={{ color: styles.mutedText }}>
                    Thank you! Our team has received your enquiry for {academy.name}.
                  </p>
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold"
                    style={{
                      backgroundColor: theme.primary_color,
                      color: styles.ctaText,
                      borderRadius: styles.btnRadius,
                    }}
                  >
                    <MessageCircle className="h-4 w-4" /> Chat on WhatsApp Now
                  </a>
                </div>
              ) : (
                <form onSubmit={handleEnquirySubmit} className="space-y-4 text-xs">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block font-medium mb-1.5">Full Name *</label>
                      <input
                        required
                        value={enquiry.name}
                        onChange={(e) => setEnquiry({ ...enquiry, name: e.target.value })}
                        placeholder="Your full name"
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1.5">Mobile / WhatsApp *</label>
                      <input
                        required
                        value={enquiry.mobile}
                        onChange={(e) => setEnquiry({ ...enquiry, mobile: e.target.value })}
                        placeholder="+91 98..."
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block font-medium mb-1.5">Course Interest</label>
                      <select
                        value={selectedCourseName}
                        onChange={(e) => {
                          const match = courses.find(
                            (c) => `${c.title} (${c.duration_label})` === e.target.value,
                          );
                          setSelectedCourseName(e.target.value);
                          setSelectedCourseId(match?.id ?? "");
                        }}
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      >
                        <option value="">Select a course…</option>
                        {courses.map((c) => {
                          const label = `${c.title} (${c.duration_label})`;
                          return <option key={c.id} value={label}>{label}</option>;
                        })}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium mb-1.5">City</label>
                      <input
                        value={enquiry.city}
                        onChange={(e) => setEnquiry({ ...enquiry, city: e.target.value })}
                        placeholder="Your city"
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block font-medium mb-1.5">Email (Optional)</label>
                      <input
                        type="email"
                        value={enquiry.email}
                        onChange={(e) => setEnquiry({ ...enquiry, email: e.target.value })}
                        placeholder="you@email.com"
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      />
                    </div>
                    <div>
                      <label className="block font-medium mb-1.5">Preferred Batch</label>
                      <select
                        value={enquiry.preferred_mode}
                        onChange={(e) => setEnquiry({ ...enquiry, preferred_mode: e.target.value as any })}
                        className="w-full px-3.5 py-2.5 outline-none"
                        style={{
                          backgroundColor: theme.surface_color,
                          border: `1px solid ${styles.hairline}`,
                          borderRadius: styles.btnRadius,
                          color: theme.text_color,
                        }}
                      >
                        <option value="offline">In-Studio (Offline)</option>
                        <option value="hybrid">Hybrid Theory + Studio</option>
                        <option value="online">Live Online</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium mb-1.5">Questions or Batch Preference</label>
                    <textarea
                      rows={3}
                      value={enquiry.message}
                      onChange={(e) => setEnquiry({ ...enquiry, message: e.target.value })}
                      placeholder="Tell us your preferred start date or career goal…"
                      className="w-full px-3.5 py-2.5 outline-none"
                      style={{
                        backgroundColor: theme.surface_color,
                        border: `1px solid ${styles.hairline}`,
                        borderRadius: styles.btnRadius,
                        color: theme.text_color,
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60"
                    style={{
                      backgroundColor: theme.primary_color,
                      color: styles.ctaText,
                      borderRadius: styles.btnRadius,
                    }}
                  >
                    <Send className="h-4 w-4" /> {submitting ? "Submitting…" : "Submit Admission Enquiry"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Luxury 2-Column Footer */}
      <footer
        className="px-5 py-12 text-xs"
        style={{ borderTop: `1px solid ${styles.hairline}` }}
      >
        <div className="mx-auto grid max-w-7xl items-center gap-8 md:grid-cols-2">
          {/* Left: Partner Academy Logo, Name, Branch Address & Common Number */}
          <div className="flex items-start gap-4">
            {academy.logo_url ? (
              <img
                src={academy.logo_url}
                alt={academy.name}
                className="h-12 w-12 shrink-0 rounded-full object-cover"
                style={{ border: `1px solid ${theme.primary_color}66` }}
              />
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center text-base font-semibold"
                style={{
                  backgroundColor: theme.secondary_color,
                  color: theme.primary_color,
                  border: `1px solid ${theme.primary_color}55`,
                  borderRadius: styles.btnRadius,
                  fontFamily: "var(--pa-heading-font)",
                }}
              >
                {initials || "MMA"}
              </div>
            )}
            <div className="space-y-1.5">
              <div className="text-base font-semibold leading-tight" style={{ fontFamily: "var(--pa-heading-font)" }}>
                {academy.name}
              </div>
              <p style={{ color: styles.mutedText }}>
                {academy.address || `${academy.locality ?? ""} ${academy.city ?? ""}`}
              </p>
              <a
                href={`tel:${commonPhone.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 font-medium hover:underline"
                style={{ color: theme.primary_color }}
              >
                <Phone className="h-3.5 w-3.5" /> Central Admissions: {commonPhone}
              </a>
            </div>
          </div>

          {/* Right: Official MakeMeArtist Logo & Powered By Credit */}
          <div className="flex flex-col items-start md:items-end md:text-right space-y-2">
            <a
              href="https://makemeartist.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2.5 group"
            >
              {globalSettings?.common_footer_logo_url ? (
                <img
                  src={globalSettings.common_footer_logo_url}
                  alt="Make Me Artist"
                  className="h-10 max-w-[200px] object-contain transition-transform group-hover:scale-105"
                />
              ) : (
                <>
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-lg shadow-sm transition-transform group-hover:scale-105"
                    style={{ backgroundColor: theme.primary_color, color: styles.ctaText }}
                  >
                    <Sparkles className="h-4 w-4" strokeWidth={2.4} />
                  </div>
                  <div className="flex flex-col text-left leading-none">
                    <span
                      className="text-base font-semibold tracking-tight"
                      style={{ fontFamily: "var(--pa-heading-font)" }}
                    >
                      MakeMe<span style={{ color: theme.primary_color }}>Artist</span>
                    </span>
                    <span
                      className="text-[9px] uppercase tracking-[0.2em]"
                      style={{ color: styles.mutedText }}
                    >
                      Official Academy Partner
                    </span>
                  </div>
                </>
              )}
            </a>
            <p className="text-[11px]" style={{ color: styles.mutedText }}>
              Powered by{" "}
              <a
                href="https://makemeartist.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-2 hover:underline font-medium"
                style={{ color: theme.primary_color }}
              >
                Make Me Artist
              </a>{" "}
              · Curriculum &amp; Superprofile Admissions
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
