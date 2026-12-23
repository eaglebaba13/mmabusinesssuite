import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  Building2,
  Palette,
  BookOpen,
  Phone,
  Plus,
  Copy,
  ExternalLink,
  Search,
  CheckCircle2,
  Pencil,
  Globe,
  Sparkles,
  MessageCircle,
  Inbox,
  RotateCcw,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ClientThemeStudio } from "@/components/app/partner-academies/ClientThemeStudio";
import {
  formatWhatsAppHref,
  slugifyAcademyName,
  type AcademyCourseRow,
  type GlobalSettingsRow,
  type PartnerAcademyRow,
} from "@/lib/partner-academy-themes";
import {
  clearRouteDraft,
  readRouteDraft,
  writeRouteDraft,
} from "@/lib/route-draft-storage";

const VALID_TABS = ["academies", "studio", "courses", "enquiries", "global"] as const;
const DRAFT_PREFIX = "mma_draft:/app/partner-academies";
const FILTERS_DRAFT_KEY = `${DRAFT_PREFIX}:filters`;
const ACADEMY_MODAL_DRAFT_KEY = `${DRAFT_PREFIX}:academy_modal`;
const COURSE_MODAL_DRAFT_KEY = `${DRAFT_PREFIX}:course_modal`;
const GLOBAL_DRAFT_KEY = `${DRAFT_PREFIX}:global`;

export const Route = createFileRoute("/app/partner-academies")({
  validateSearch: (s: Record<string, unknown>): { tab?: string } => ({
    tab:
      typeof s.tab === "string" && (VALID_TABS as readonly string[]).includes(s.tab)
        ? s.tab
        : undefined,
  }),
  head: () => ({ meta: [{ title: "Partner Academies & Style Studio — MMA Suite" }] }),
  component: PartnerAcademiesAdminPage,
});

function PartnerAcademiesAdminPage() {
  const { tab: urlTab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();
  const hydratedRef = React.useRef(false);

  const [activeTab, setActiveTab] = React.useState(urlTab ?? "academies");
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [enquiryBranchFilter, setEnquiryBranchFilter] = React.useState<string>("all");
  const [enquirySearch, setEnquirySearch] = React.useState("");
  const [studioSelectedId, setStudioSelectedId] = React.useState<string | null>(null);

  // Partner Academy Editor Modal state
  const [editOpen, setEditOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<PartnerAcademyRow> | null>(null);
  const [slugLocked, setSlugLocked] = React.useState(false);
  const [galleryText, setGalleryText] = React.useState("");
  const [overridesMap, setOverridesMap] = React.useState<Record<string, string>>({});

  // Course Superprofile Edit Modal state
  const [courseModalOpen, setCourseModalOpen] = React.useState(false);
  const [editingCourse, setEditingCourse] = React.useState<AcademyCourseRow | null>(null);

  const [commonPhone, setCommonPhone] = React.useState("");
  const [commonWa, setCommonWa] = React.useState("");
  const [defaultSuperprofile, setDefaultSuperprofile] = React.useState("");
  const [commonFooterLogoUrl, setCommonFooterLogoUrl] = React.useState("");
  const [globalDirty, setGlobalDirty] = React.useState(false);

  // Hydrate persisted route filters, open modals & unsaved drafts on mount
  React.useEffect(() => {
    const savedFilters = readRouteDraft<{
      activeTab?: string;
      search?: string;
      statusFilter?: string;
      enquiryBranchFilter?: string;
      enquirySearch?: string;
      studioSelectedId?: string | null;
    }>(FILTERS_DRAFT_KEY);

    if (savedFilters) {
      if (!urlTab && savedFilters.activeTab && (VALID_TABS as readonly string[]).includes(savedFilters.activeTab)) {
        setActiveTab(savedFilters.activeTab);
      }
      if (typeof savedFilters.search === "string") setSearch(savedFilters.search);
      if (typeof savedFilters.statusFilter === "string") setStatusFilter(savedFilters.statusFilter);
      if (typeof savedFilters.enquiryBranchFilter === "string") setEnquiryBranchFilter(savedFilters.enquiryBranchFilter);
      if (typeof savedFilters.enquirySearch === "string") setEnquirySearch(savedFilters.enquirySearch);
      if (savedFilters.studioSelectedId !== undefined) setStudioSelectedId(savedFilters.studioSelectedId);
    }

    const savedAcademyModal = readRouteDraft<{
      editOpen?: boolean;
      editing?: Partial<PartnerAcademyRow> | null;
      slugLocked?: boolean;
      galleryText?: string;
      overridesMap?: Record<string, string>;
    }>(ACADEMY_MODAL_DRAFT_KEY);

    if (savedAcademyModal?.editOpen && savedAcademyModal.editing) {
      setEditing(savedAcademyModal.editing);
      setSlugLocked(Boolean(savedAcademyModal.slugLocked));
      setGalleryText(savedAcademyModal.galleryText ?? "");
      setOverridesMap(savedAcademyModal.overridesMap ?? {});
      setEditOpen(true);
    }

    const savedCourseModal = readRouteDraft<{
      courseModalOpen?: boolean;
      editingCourse?: AcademyCourseRow | null;
    }>(COURSE_MODAL_DRAFT_KEY);

    if (savedCourseModal?.courseModalOpen && savedCourseModal.editingCourse) {
      setEditingCourse(savedCourseModal.editingCourse);
      setCourseModalOpen(true);
    }

    const savedGlobal = readRouteDraft<{
      dirty?: boolean;
      commonPhone?: string;
      commonWa?: string;
      defaultSuperprofile?: string;
      commonFooterLogoUrl?: string;
    }>(GLOBAL_DRAFT_KEY);

    if (savedGlobal?.dirty) {
      setGlobalDirty(true);
      setCommonPhone(savedGlobal.commonPhone ?? "");
      setCommonWa(savedGlobal.commonWa ?? "");
      setDefaultSuperprofile(savedGlobal.defaultSuperprofile ?? "");
      setCommonFooterLogoUrl(savedGlobal.commonFooterLogoUrl ?? "");
    }

    hydratedRef.current = true;
  }, []);

  React.useEffect(() => {
    if (urlTab && (VALID_TABS as readonly string[]).includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  React.useEffect(() => {
    if (!hydratedRef.current) return;
    writeRouteDraft(FILTERS_DRAFT_KEY, {
      activeTab,
      search,
      statusFilter,
      enquiryBranchFilter,
      enquirySearch,
      studioSelectedId,
    });
  }, [activeTab, search, statusFilter, enquiryBranchFilter, enquirySearch, studioSelectedId]);

  React.useEffect(() => {
    if (!hydratedRef.current) return;
    if (editOpen && editing) {
      writeRouteDraft(ACADEMY_MODAL_DRAFT_KEY, {
        editOpen: true,
        editing,
        slugLocked,
        galleryText,
        overridesMap,
      });
    }
  }, [editOpen, editing, slugLocked, galleryText, overridesMap]);

  React.useEffect(() => {
    if (!hydratedRef.current) return;
    if (courseModalOpen && editingCourse) {
      writeRouteDraft(COURSE_MODAL_DRAFT_KEY, {
        courseModalOpen: true,
        editingCourse,
      });
    }
  }, [courseModalOpen, editingCourse]);

  React.useEffect(() => {
    if (!hydratedRef.current || !globalDirty) return;
    writeRouteDraft(GLOBAL_DRAFT_KEY, {
      dirty: true,
      commonPhone,
      commonWa,
      defaultSuperprofile,
      commonFooterLogoUrl,
    });
  }, [globalDirty, commonPhone, commonWa, defaultSuperprofile, commonFooterLogoUrl]);

  const handleTabChange = (nextTab: string) => {
    setActiveTab(nextTab);
    navigate({
      search: (prev) => ({ ...prev, tab: nextTab }),
      replace: true,
    });
  };

  const closeAcademyModal = () => {
    setEditOpen(false);
    setEditing(null);
    setSlugLocked(false);
    setGalleryText("");
    setOverridesMap({});
    clearRouteDraft(ACADEMY_MODAL_DRAFT_KEY);
  };

  const closeCourseModal = () => {
    setCourseModalOpen(false);
    setEditingCourse(null);
    clearRouteDraft(COURSE_MODAL_DRAFT_KEY);
  };

  const globalQuery = useQuery({
    queryKey: ["global-settings-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("global_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const academiesQuery = useQuery({
    queryKey: ["partner-academies-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("partner_academies")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const coursesQuery = useQuery({
    queryKey: ["academy-courses-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academy_courses")
        .select("*")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const enquiriesQuery = useQuery({
    queryKey: ["academy-enquiries-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academy_enquiries")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  React.useEffect(() => {
    if (!globalQuery.data) return;
    if (globalDirty || readRouteDraft<{ dirty?: boolean }>(GLOBAL_DRAFT_KEY)?.dirty) return;
    setCommonPhone(globalQuery.data.common_phone);
    setCommonWa(globalQuery.data.common_whatsapp);
    setDefaultSuperprofile(globalQuery.data.default_superprofile_url);
    setCommonFooterLogoUrl(globalQuery.data.common_footer_logo_url ?? "");
  }, [globalQuery.data, globalDirty]);

  const discardGlobalDraft = () => {
    setGlobalDirty(false);
    clearRouteDraft(GLOBAL_DRAFT_KEY);
    if (globalQuery.data) {
      setCommonPhone(globalQuery.data.common_phone);
      setCommonWa(globalQuery.data.common_whatsapp);
      setDefaultSuperprofile(globalQuery.data.default_superprofile_url);
      setCommonFooterLogoUrl(globalQuery.data.common_footer_logo_url ?? "");
    }
    toast.info("Reverted unsaved global settings draft");
  };

  const saveGlobal = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("global_settings")
        .update({
          common_phone: commonPhone.trim(),
          common_whatsapp: commonWa.trim(),
          default_superprofile_url: defaultSuperprofile.trim(),
          common_footer_logo_url: commonFooterLogoUrl.trim() || null,
        })
        .eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => {
      setGlobalDirty(false);
      clearRouteDraft(GLOBAL_DRAFT_KEY);
      toast.success("Global contact settings & footer logo saved");
      qc.invalidateQueries({ queryKey: ["global-settings-admin"] });
      qc.invalidateQueries({ queryKey: ["global-settings-public"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const openNewAcademy = () => {
    setSlugLocked(false);
    setEditing({
      name: "",
      slug: "",
      city: "",
      locality: "",
      address: "",
      local_email: "",
      logo_url: "",
      hero_image_url: "",
      founder_image_url: "",
      tagline: "",
      about_story: "",
      approval_status: "draft",
      is_active: true,
    });
    setGalleryText("");
    setOverridesMap({});
    setEditOpen(true);
  };

  const openEditAcademy = (a: PartnerAcademyRow, asClone = false) => {
    setSlugLocked(!asClone);
    const rawOverrides = (a.course_overrides as Record<string, any>) || {};
    const flatOverrides: Record<string, string> = {};
    Object.entries(rawOverrides).forEach(([k, v]) => {
      if (v?.superprofile_url) flatOverrides[k] = v.superprofile_url;
    });
    setOverridesMap(flatOverrides);
    setGalleryText(Array.isArray(a.gallery_images) ? (a.gallery_images as string[]).join("\n") : "");

    if (asClone) {
      setEditing({
        ...a,
        id: undefined,
        name: `${a.name} (New Branch)`,
        slug: `${a.slug}-branch`,
        approval_status: "draft",
        approved_at: null,
        approved_by: null,
      });
    } else {
      setEditing({ ...a });
    }
    setEditOpen(true);
  };

  const saveAcademy = useMutation({
    mutationFn: async () => {
      if (!editing?.name?.trim() || !editing?.slug?.trim()) {
        throw new Error("Academy name and slug are required");
      }
      const galleryArr = galleryText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);

      const overridesObj: Record<string, { superprofile_url: string }> = {};
      Object.entries(overridesMap).forEach(([slug, url]) => {
        if (url.trim()) overridesObj[slug] = { superprofile_url: url.trim() };
      });

      const payload = {
        name: editing.name.trim(),
        slug: slugifyAcademyName(editing.slug),
        city: editing.city?.trim() || null,
        locality: editing.locality?.trim() || null,
        address: editing.address?.trim() || null,
        local_email: editing.local_email?.trim() || null,
        logo_url: editing.logo_url?.trim() || null,
        hero_image_url: editing.hero_image_url?.trim() || null,
        founder_image_url: editing.founder_image_url?.trim() || null,
        gallery_images: galleryArr,
        tagline: editing.tagline?.trim() || null,
        about_story: editing.about_story?.trim() || null,
        theme_config: editing.theme_config,
        course_overrides: overridesObj,
        approval_status: editing.approval_status || "draft",
        is_active: editing.is_active ?? true,
      };

      if (editing.id) {
        const { error } = await supabase
          .from("partner_academies")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("partner_academies").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Partner academy saved");
      closeAcademyModal();
      qc.invalidateQueries({ queryKey: ["partner-academies-admin"] });
      qc.invalidateQueries({ queryKey: ["partner-academies-public"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Save failed"),
  });

  const togglePublish = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase
        .from("partner_academies")
        .update({
          approval_status: status,
          approved_at: status === "published" ? new Date().toISOString() : undefined,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Status updated");
      qc.invalidateQueries({ queryKey: ["partner-academies-admin"] });
      qc.invalidateQueries({ queryKey: ["partner-academies-public"] });
    },
  });

  const saveCourse = useMutation({
    mutationFn: async () => {
      if (!editingCourse) return;
      const { error } = await supabase
        .from("academy_courses")
        .update({
          title: editingCourse.title,
          duration_label: editingCourse.duration_label,
          short_summary: editingCourse.short_summary,
          thumbnail_url: editingCourse.thumbnail_url,
          superprofile_url: editingCourse.superprofile_url,
          is_active: editingCourse.is_active,
        })
        .eq("id", editingCourse.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Course & Superprofile checkout link updated");
      closeCourseModal();
      qc.invalidateQueries({ queryKey: ["academy-courses-admin"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const academies = academiesQuery.data ?? [];
  const courses = coursesQuery.data ?? [];
  const enquiries = enquiriesQuery.data ?? [];
  const globalSettings: GlobalSettingsRow | null = globalQuery.data ?? null;

  const filtered = academies.filter((a) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.slug.toLowerCase().includes(q) ||
      (a.city ?? "").toLowerCase().includes(q) ||
      (a.locality ?? "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || a.approval_status === statusFilter;
    return matchesQ && matchesStatus;
  });

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/50 pb-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-gold shadow-gold">
            <Sparkles className="h-5 w-5 text-background" />
          </div>
          <div>
            <h1 className="font-display text-2xl text-gradient-gold">
              Partner Academies &amp; Style Studio
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage partner branches, single common contact number, 10 Superprofile courses, client theme approvals &amp; makemeartist.com/&lt;slug&gt;.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/academies" target="_blank" rel="noreferrer">
            <Button size="sm" variant="outline">
              <Globe className="mr-1.5 h-3.5 w-3.5" /> Public Directory
            </Button>
          </a>
          <Button size="sm" className="bg-gradient-gold text-background shadow-gold" onClick={openNewAcademy}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> New Partner Academy
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="academies">
            <Building2 className="mr-1.5 h-3.5 w-3.5" /> Partner Academies ({academies.length})
          </TabsTrigger>
          <TabsTrigger value="studio">
            <Palette className="mr-1.5 h-3.5 w-3.5" /> Client Theme &amp; Style Studio
          </TabsTrigger>
          <TabsTrigger value="courses">
            <BookOpen className="mr-1.5 h-3.5 w-3.5" /> 10 Courses &amp; Superprofile ({courses.length})
          </TabsTrigger>
          <TabsTrigger value="enquiries">
            <Inbox className="mr-1.5 h-3.5 w-3.5" /> Admission Enquiries ({enquiries.length})
          </TabsTrigger>
          <TabsTrigger value="global">
            <Phone className="mr-1.5 h-3.5 w-3.5" /> 1 Common Number
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Partner Academies */}
        <TabsContent value="academies" className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search by branch name, slug, city or locality…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48"><SelectValue placeholder="Filter status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="pending_approval">Pending Approval</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((a) => (
              <Card key={a.id} className="glass hover-gold-glow p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Badge
                      variant="outline"
                      className={
                        a.approval_status === "published"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                          : a.approval_status === "approved"
                            ? "border-gold/40 bg-gold/15 text-gold"
                            : "capitalize"
                      }
                    >
                      {a.approval_status.replace("_", " ")}
                    </Badge>
                    <Switch
                      checked={a.approval_status === "published"}
                      onCheckedChange={(on) =>
                        togglePublish.mutate({ id: a.id, status: on ? "published" : "draft" })
                      }
                      title="Toggle Published Live"
                    />
                  </div>
                  <h3 className="mt-3 font-display text-lg leading-tight">{a.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {[a.locality, a.city].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <div className="mt-2 font-mono text-[11px] text-gold">
                    makemeartist.com/{a.slug}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-border/40">
                  <Button size="sm" variant="outline" onClick={() => openEditAcademy(a, false)}>
                    <Pencil className="mr-1 h-3 w-3" /> Edit
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openEditAcademy(a, true)}>
                    <Copy className="mr-1 h-3 w-3" /> Clone
                  </Button>
                  <Button
                    size="sm"
                    className="bg-gradient-gold text-background"
                    onClick={() => {
                      setStudioSelectedId(a.id);
                      handleTabChange("studio");
                    }}
                  >
                    <Palette className="mr-1 h-3 w-3" /> Style Studio
                  </Button>
                  <a href={`/academies/${a.slug}`} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="ghost" title="Open Live Preview">
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TAB 2: Client Theme & Style Studio */}
        <TabsContent value="studio" className="mt-5">
          <ClientThemeStudio
            academies={academies}
            courses={courses}
            globalSettings={globalSettings}
            selectedId={studioSelectedId}
            onSelectId={setStudioSelectedId}
          />
        </TabsContent>

        {/* TAB 3: 10 Courses & Superprofile Links */}
        <TabsContent value="courses" className="mt-5 space-y-4">
          <Card className="glass p-4 text-xs text-muted-foreground">
            Manage the 10 flagship courses (5 × 1-Month Pro Diplomas &amp; 5 × 2–7 Days Short Term). Every course has a global Superprofile checkout URL (and optional per-partner override inside each academy&apos;s Edit dialog).
          </Card>
          <Card className="glass overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Course Title</TableHead>
                  <TableHead>Track</TableHead>
                  <TableHead>Superprofile Buy URL</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {courses.map((c, idx) => (
                  <TableRow key={c.id}>
                    <TableCell className="text-xs text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell>
                      <div className="font-medium text-sm">{c.title}</div>
                      <div className="text-xs text-muted-foreground">{c.duration_label}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">
                        {c.category_group === "1_month_pro" ? "1-Month Pro" : "2–7 Days Short Term"}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-xs truncate font-mono text-xs text-gold">
                      {c.superprofile_url}
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      <a href={c.superprofile_url} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="ghost">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </a>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingCourse({ ...c });
                          setCourseModalOpen(true);
                        }}
                      >
                        <Pencil className="mr-1 h-3 w-3" /> Edit Link
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* TAB 4: Dedicated Admission Enquiries */}
        <TabsContent value="enquiries" className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search student name, mobile, city or course…"
                value={enquirySearch}
                onChange={(e) => setEnquirySearch(e.target.value)}
              />
            </div>
            <Select value={enquiryBranchFilter} onValueChange={setEnquiryBranchFilter}>
              <SelectTrigger className="w-64"><SelectValue placeholder="All Partner Branches" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Partner Branches</SelectItem>
                {academies.map((a) => (
                  <SelectItem key={a.id} value={a.slug}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Card className="glass overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date / Time</TableHead>
                  <TableHead>Partner Academy / Branch</TableHead>
                  <TableHead>Student Name</TableHead>
                  <TableHead>Mobile / WhatsApp</TableHead>
                  <TableHead>Course Interest</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Preferred Batch</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead className="text-right">Reply</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enquiries
                  .filter((e) => {
                    if (enquiryBranchFilter !== "all" && e.academy_slug !== enquiryBranchFilter) return false;
                    const q = enquirySearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      e.name.toLowerCase().includes(q) ||
                      e.mobile.toLowerCase().includes(q) ||
                      (e.city ?? "").toLowerCase().includes(q) ||
                      (e.course_name ?? "").toLowerCase().includes(q) ||
                      e.academy_slug.toLowerCase().includes(q)
                    );
                  })
                  .map((e) => {
                    const branch = academies.find((a) => a.slug === e.academy_slug);
                    const branchLabel = branch?.name ?? e.academy_slug;
                    const waReplyUrl = formatWhatsAppHref(
                      e.mobile,
                      `Hi ${e.name}, thank you for enquiring at ${branchLabel}${e.course_name ? ` regarding ${e.course_name}` : ""}. How can our admissions team help you today?`,
                    );
                    return (
                      <TableRow key={e.id}>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {format(new Date(e.created_at), "dd MMM yyyy, HH:mm")}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-xs">{branchLabel}</div>
                          <div className="font-mono text-[10px] text-gold">{e.academy_slug}</div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{e.name}</div>
                          {e.email && <div className="text-[11px] text-muted-foreground">{e.email}</div>}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{e.mobile}</TableCell>
                        <TableCell className="text-xs">{e.course_name || "General"}</TableCell>
                        <TableCell className="text-xs">{e.city || "—"}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {e.preferred_mode || "offline"}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-xs text-xs text-muted-foreground">
                          {e.message || "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <a href={waReplyUrl} target="_blank" rel="noopener noreferrer">
                            <Button size="sm" variant="outline" className="h-7 text-[11px] text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10">
                              <MessageCircle className="mr-1 h-3 w-3" /> WhatsApp
                            </Button>
                          </a>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                {enquiries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="py-10 text-center text-xs text-muted-foreground">
                      No partner academy admission enquiries submitted yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* TAB 5: Global Single Common Number & Footer Branding */}
        <TabsContent value="global" className="mt-5 space-y-6">
          <Card className="glass border-gold/30 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg">Single Source of Truth — Common Contact &amp; Footer Branding</h3>
                <p className="text-xs text-muted-foreground">
                  Updating these settings reflects automatically across every partner landing page (`makemeartist.com/&lt;slug&gt;`) &amp; main footer.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {globalDirty && (
                  <Badge variant="outline" className="border-amber-500/40 bg-amber-500/15 text-amber-300">
                    Unsaved draft
                  </Badge>
                )}
                <Badge className="bg-emerald-500/15 text-emerald-400">1 Common Number</Badge>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <Label className="text-xs">Common Admissions Phone *</Label>
                <Input
                  className="mt-1"
                  value={commonPhone}
                  onChange={(e) => {
                    setGlobalDirty(true);
                    setCommonPhone(e.target.value);
                  }}
                />
              </div>
              <div>
                <Label className="text-xs">Common WhatsApp Number *</Label>
                <Input
                  className="mt-1"
                  value={commonWa}
                  onChange={(e) => {
                    setGlobalDirty(true);
                    setCommonWa(e.target.value);
                  }}
                />
              </div>
              <div>
                <Label className="text-xs">Default Superprofile Checkout URL</Label>
                <Input
                  className="mt-1"
                  value={defaultSuperprofile}
                  onChange={(e) => {
                    setGlobalDirty(true);
                    setDefaultSuperprofile(e.target.value);
                  }}
                />
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-[1fr_260px] items-start border-t border-border/40 pt-4">
              <div>
                <Label className="text-xs">Common MakeMeArtist Footer Logo URL</Label>
                <Input
                  className="mt-1 font-mono text-xs"
                  placeholder="https://... (leave blank to use default MakeMeArtist brand lockup)"
                  value={commonFooterLogoUrl}
                  onChange={(e) => {
                    setGlobalDirty(true);
                    setCommonFooterLogoUrl(e.target.value);
                  }}
                />
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Displayed on the right-side &ldquo;Powered by Make Me Artist&rdquo; block of all partner academy footers.
                </p>
              </div>
              <div className="rounded-xl border border-border/50 bg-background/50 p-3 text-center">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
                  Footer Logo Preview
                </div>
                {commonFooterLogoUrl.trim() ? (
                  <img
                    src={commonFooterLogoUrl.trim()}
                    alt="MakeMeArtist Footer Logo Preview"
                    className="mx-auto h-10 max-w-[200px] object-contain"
                  />
                ) : (
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-gold">
                    <Sparkles className="h-4 w-4" /> MakeMeArtist (Default Lockup)
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {globalDirty && (
                <Button variant="outline" onClick={discardGlobalDraft} disabled={saveGlobal.isPending}>
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Discard Draft
                </Button>
              )}
              <Button
                className="bg-gradient-gold text-background shadow-gold"
                disabled={saveGlobal.isPending}
                onClick={() => saveGlobal.mutate()}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {saveGlobal.isPending ? "Saving…" : "Save Global Contact Settings"}
              </Button>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit / Create Partner Academy Dialog */}
      <Dialog
        open={editOpen}
        onOpenChange={(open) => {
          if (!open) closeAcademyModal();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">
              {editing?.id ? `Edit ${editing.name}` : "New Partner Academy"}
            </DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label className="text-xs">Branch Name *</Label>
                  <Input
                    className="mt-1"
                    value={editing.name ?? ""}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditing({
                        ...editing,
                        name: val,
                        slug: slugLocked ? editing.slug : slugifyAcademyName(val),
                      });
                    }}
                  />
                </div>
                <div>
                  <Label className="text-xs">URL Slug (`makemeartist.com/&lt;slug&gt;`) *</Label>
                  <Input
                    className="mt-1 font-mono"
                    value={editing.slug ?? ""}
                    onChange={(e) => {
                      setSlugLocked(true);
                      setEditing({ ...editing, slug: slugifyAcademyName(e.target.value) });
                    }}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label className="text-xs">City</Label>
                  <Input className="mt-1" value={editing.city ?? ""} onChange={(e) => setEditing({ ...editing, city: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">Locality / Area</Label>
                  <Input className="mt-1" value={editing.locality ?? ""} onChange={(e) => setEditing({ ...editing, locality: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">Local Email (optional)</Label>
                  <Input className="mt-1" value={editing.local_email ?? ""} onChange={(e) => setEditing({ ...editing, local_email: e.target.value })} />
                </div>
              </div>

              <div>
                <Label className="text-xs">Full Branch Address</Label>
                <Input className="mt-1" value={editing.address ?? ""} onChange={(e) => setEditing({ ...editing, address: e.target.value })} />
              </div>

              <div>
                <Label className="text-xs">Editorial Tagline</Label>
                <Input className="mt-1" value={editing.tagline ?? ""} onChange={(e) => setEditing({ ...editing, tagline: e.target.value })} />
              </div>

              <div>
                <Label className="text-xs">About Story</Label>
                <Textarea rows={2} className="mt-1" value={editing.about_story ?? ""} onChange={(e) => setEditing({ ...editing, about_story: e.target.value })} />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label className="text-xs">Logo URL</Label>
                  <Input className="mt-1" value={editing.logo_url ?? ""} onChange={(e) => setEditing({ ...editing, logo_url: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">Hero Image URL</Label>
                  <Input className="mt-1" value={editing.hero_image_url ?? ""} onChange={(e) => setEditing({ ...editing, hero_image_url: e.target.value })} />
                </div>
                <div>
                  <Label className="text-xs">Trainer / Founder Photo</Label>
                  <Input className="mt-1" value={editing.founder_image_url ?? ""} onChange={(e) => setEditing({ ...editing, founder_image_url: e.target.value })} />
                </div>
              </div>

              <div>
                <Label className="text-xs">Gallery Image URLs (one per line)</Label>
                <Textarea rows={2} className="mt-1 font-mono text-[11px]" value={galleryText} onChange={(e) => setGalleryText(e.target.value)} />
              </div>

              <div className="rounded-xl border border-border/50 bg-background/40 p-3 space-y-2">
                <div className="font-medium text-gold">Per-Partner Course Superprofile Overrides (Optional)</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {courses.map((c) => (
                    <div key={c.id} className="flex items-center gap-2">
                      <span className="w-36 truncate text-[11px] text-muted-foreground">{c.title}</span>
                      <Input
                        className="h-7 text-[11px]"
                        placeholder="Inherit global course URL"
                        value={overridesMap[c.slug] ?? ""}
                        onChange={(e) =>
                          setOverridesMap({ ...overridesMap, [c.slug]: e.target.value })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeAcademyModal}>Cancel</Button>
            <Button
              className="bg-gradient-gold text-background shadow-gold"
              disabled={saveAcademy.isPending}
              onClick={() => saveAcademy.mutate()}
            >
              {saveAcademy.isPending ? "Saving…" : "Save Partner Academy"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Course Superprofile Modal */}
      <Dialog
        open={courseModalOpen}
        onOpenChange={(open) => {
          if (!open) closeCourseModal();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Course &amp; Superprofile Link</DialogTitle>
          </DialogHeader>
          {editingCourse && (
            <div className="space-y-3 text-xs">
              <div>
                <Label className="text-xs">Course Title</Label>
                <Input
                  className="mt-1"
                  value={editingCourse.title}
                  onChange={(e) => setEditingCourse({ ...editingCourse, title: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Duration Label</Label>
                <Input
                  className="mt-1"
                  value={editingCourse.duration_label}
                  onChange={(e) => setEditingCourse({ ...editingCourse, duration_label: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Superprofile Checkout URL *</Label>
                <Input
                  className="mt-1 font-mono"
                  value={editingCourse.superprofile_url}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, superprofile_url: e.target.value })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Thumbnail Image URL</Label>
                <Input
                  className="mt-1"
                  value={editingCourse.thumbnail_url ?? ""}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, thumbnail_url: e.target.value })
                  }
                />
              </div>
              <div>
                <Label className="text-xs">Summary</Label>
                <Textarea
                  rows={3}
                  className="mt-1"
                  value={editingCourse.short_summary}
                  onChange={(e) =>
                    setEditingCourse({ ...editingCourse, short_summary: e.target.value })
                  }
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeCourseModal}>Cancel</Button>
            <Button
              className="bg-gradient-gold text-background"
              disabled={saveCourse.isPending}
              onClick={() => saveCourse.mutate()}
            >
              Save Course
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
