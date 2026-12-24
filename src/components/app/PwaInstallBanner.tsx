import * as React from "react";
import { Download, Monitor, Smartphone, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_STORAGE_KEY = "mma_besuite_pwa_install_dismissed_until";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedThisSession = false;
let listenersAttached = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => cb());
}

/**
 * Attaches global beforeinstallprompt/appinstalled listeners once so deferred prompts
 * are preserved across client-side route transitions (e.g. /login -> /app).
 */
export function initPwaInstallListeners() {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installedThisSession = true;
    notifySubscribers();
  });
}

export function PwaInstallBanner() {
  const [mounted, setMounted] = React.useState(false);
  const [isStandalone, setIsStandalone] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(true);
  const [isMobileOrTablet, setIsMobileOrTablet] = React.useState(false);
  const [isIos, setIsIos] = React.useState(false);
  const [showHint, setShowHint] = React.useState(false);
  const [installing, setInstalling] = React.useState(false);
  const [, forceUpdate] = React.useReducer((c: number) => c + 1, 0);

  React.useEffect(() => {
    initPwaInstallListeners();

    const checkStandalone = () => {
      const standaloneMedia = window.matchMedia?.("(display-mode: standalone)")?.matches ?? false;
      const iosStandalone =
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
      return standaloneMedia || iosStandalone || installedThisSession;
    };

    setIsStandalone(checkStandalone());

    try {
      const raw = window.localStorage.getItem(DISMISS_STORAGE_KEY);
      const until = raw ? Number(raw) : 0;
      setDismissed(Number.isFinite(until) && until > Date.now());
    } catch {
      setDismissed(false);
    }

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPhone|iPad|iPod/i.test(ua) ||
      (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);
    const mobileDevice =
      iosDevice ||
      /Android|webOS|BlackBerry|IEMobile|Opera Mini|Tablet|Mobile/i.test(ua) ||
      (window.navigator.maxTouchPoints > 1 && window.innerWidth < 1024);

    setIsIos(iosDevice);
    setIsMobileOrTablet(mobileDevice);
    setMounted(true);

    const onUpdate = () => {
      setIsStandalone(checkStandalone());
      forceUpdate();
    };
    subscribers.add(onUpdate);

    const mq = window.matchMedia?.("(display-mode: standalone)");
    mq?.addEventListener?.("change", onUpdate);

    return () => {
      subscribers.delete(onUpdate);
      mq?.removeEventListener?.("change", onUpdate);
    };
  }, []);

  if (!mounted || isStandalone || dismissed) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        deferredPrompt = null;
        if (choice.outcome === "accepted") {
          installedThisSession = true;
          setIsStandalone(true);
          toast.success("Installing MMA_BeSuite…");
        }
      } catch {
        setShowHint(true);
      } finally {
        setInstalling(false);
        notifySubscribers();
      }
      return;
    }

    setShowHint(true);
  };

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now() + SEVEN_DAYS_MS));
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
  };

  const hintText = isIos
    ? "iOS: Share → Add to Home Screen"
    : "Browser menu (⋮) → Install MMA_BeSuite";

  return (
    <div
      role="region"
      aria-label="Install MMA_BeSuite app"
      className="relative z-40 w-full border-b border-[#d4af37]/30 bg-[#0c0a06]/95 px-3 py-2 text-[#f7f3ea] backdrop-blur-md md:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#e2bd5b] to-[#c9a84c] text-[#0c0a06] shadow-sm">
            {isMobileOrTablet ? (
              <Smartphone className="h-3.5 w-3.5" />
            ) : (
              <Monitor className="h-3.5 w-3.5" />
            )}
          </div>
          <div className="min-w-0 text-xs sm:text-sm">
            <span className="font-medium text-[#f7f3ea]">
              {isMobileOrTablet
                ? "Install MMA_BeSuite App on your device"
                : "Install MMA_BeSuite on Desktop for faster access"}
            </span>
            {showHint && (
              <span className="ml-2 inline-flex items-center gap-1 rounded border border-[#d4af37]/35 bg-[#d4af37]/10 px-2 py-0.5 text-[11px] text-[#e2bd5b]">
                <Sparkles className="h-3 w-3 shrink-0" />
                {hintText}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            disabled={installing}
            onClick={handleInstall}
            className="h-7 bg-gradient-to-r from-[#e2bd5b] to-[#c9a84c] px-3 text-xs font-semibold text-[#0c0a06] hover:opacity-90"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {installing
              ? "Installing…"
              : isMobileOrTablet
                ? "Install App"
                : "Install Desktop"}
          </Button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#c2b9a7] transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
