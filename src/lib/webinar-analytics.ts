import { supabase } from "@/integrations/supabase/client";

export type WebinarTrackerConfig = {
  analytics_enabled: boolean;
  ga4_enabled: boolean;
  meta_pixel_enabled: boolean;
  custom_tracker_enabled: boolean;
  ga4_measurement_id: string | null;
  meta_pixel_id: string | null;
  custom_tracker_name: string | null;
};

const loadedGa4Ids = new Set<string>();
const loadedMetaIds = new Set<string>();

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
  }
}

export async function fetchWebinarTrackerConfig(
  webinarId: string,
): Promise<WebinarTrackerConfig | null> {
  const { data, error } = await supabase.rpc("get_webinar_tracker_config", {
    _webinar_id: webinarId,
  });
  if (error || !data?.length) return null;
  return data[0];
}

export function initWebinarTrackers(cfg: WebinarTrackerConfig | null) {
  if (typeof window === "undefined" || !cfg || !cfg.analytics_enabled) return;

  if (cfg.ga4_enabled && cfg.ga4_measurement_id && !loadedGa4Ids.has(cfg.ga4_measurement_id)) {
    loadedGa4Ids.add(cfg.ga4_measurement_id);
    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cfg.ga4_measurement_id)}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag(...args: unknown[]) {
      window.dataLayer!.push(args);
    };
    window.gtag("js", new Date());
    window.gtag("config", cfg.ga4_measurement_id);
  }

  if (cfg.meta_pixel_enabled && cfg.meta_pixel_id && !loadedMetaIds.has(cfg.meta_pixel_id)) {
    loadedMetaIds.add(cfg.meta_pixel_id);
    if (!window.fbq) {
      const n: any = function (...args: unknown[]) {
        n.callMethod ? n.callMethod(...args) : n.queue.push(args);
      };
      n.push = n;
      n.loaded = true;
      n.version = "2.0";
      n.queue = [];
      window.fbq = n;
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      document.head.appendChild(script);
    }
    window.fbq?.("init", cfg.meta_pixel_id);
  }
}

export type WebinarAnalyticsEventName =
  | "webinar_page_view"
  | "webinar_registered"
  | "webinar_joined"
  | "webinar_hand_raised"
  | "webinar_recording_watched";

export function trackWebinarEvent(
  cfg: WebinarTrackerConfig | null,
  eventName: WebinarAnalyticsEventName,
  params: Record<string, string | number | boolean | null | undefined> = {},
) {
  if (typeof window === "undefined" || !cfg || !cfg.analytics_enabled) return;

  initWebinarTrackers(cfg);

  if (cfg.ga4_enabled && cfg.ga4_measurement_id && typeof window.gtag === "function") {
    window.gtag("event", eventName, params);
  }

  if (cfg.meta_pixel_enabled && cfg.meta_pixel_id && typeof window.fbq === "function") {
    const fbEvent =
      eventName === "webinar_registered"
        ? "CompleteRegistration"
        : eventName === "webinar_page_view"
          ? "PageView"
          : "ViewContent";
    window.fbq("track", fbEvent, { content_name: eventName, ...params });
  }
}
