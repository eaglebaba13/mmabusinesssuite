import * as React from "react";
import { Monitor, Smartphone } from "lucide-react";

interface AppDownloadButtonsProps {
  /** Compact mode fits smoothly inside TopBar without wrapping on mobile/tablet. */
  compact?: boolean;
  className?: string;
}

const BTN_CLASS =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-[#d4af37]/40 bg-[#0c0a06]/90 text-[#e2bd5b] transition-colors hover:border-[#e2bd5b] hover:bg-[#d4af37]/15 hover:text-[#f7e2a0]";

export function AppDownloadButtons({ compact = false, className = "" }: AppDownloadButtonsProps) {
  const [hiddenInApp, setHiddenInApp] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = window.navigator.userAgent || "";
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
    const isCapacitor = cap?.isNativePlatform?.() === true || /Capacitor/i.test(ua);
    const isElectron = /Electron/i.test(ua);
    const isStandalone =
      (window.matchMedia?.("(display-mode: standalone)")?.matches ?? false) ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isCapacitor || isElectron || isStandalone) {
      setHiddenInApp(true);
    }
  }, []);

  if (hiddenInApp) return null;

  const sizeClass = compact ? "h-8 px-2 text-[11px] sm:px-2.5 sm:text-xs font-medium" : "h-9 px-3.5 text-xs font-semibold";

  return (
    <div className={`flex items-center gap-1.5 sm:gap-2 ${className}`}>
      <a
        href="/downloads/MMA_BeSuite-Setup.exe"
        download="MMA_BeSuite-Setup.exe"
        title="Download Windows (.exe)"
        aria-label="Download Windows (.exe)"
        className={`${BTN_CLASS} ${sizeClass}`}
      >
        <Monitor className="h-3.5 w-3.5 shrink-0" />
        {compact ? (
          <>
            <span className="hidden xl:inline">Download Windows (.exe)</span>
            <span className="hidden sm:inline xl:hidden">Windows (.exe)</span>
            <span className="sm:hidden">.exe</span>
          </>
        ) : (
          <span>Download Windows (.exe)</span>
        )}
      </a>

      <a
        href="/downloads/MMA_BeSuite.apk"
        download="MMA_BeSuite.apk"
        title="Download Android (.apk)"
        aria-label="Download Android (.apk)"
        className={`${BTN_CLASS} ${sizeClass}`}
      >
        <Smartphone className="h-3.5 w-3.5 shrink-0" />
        {compact ? (
          <>
            <span className="hidden xl:inline">Download Android (.apk)</span>
            <span className="hidden sm:inline xl:hidden">Android (.apk)</span>
            <span className="sm:hidden">.apk</span>
          </>
        ) : (
          <span>Download Android (.apk)</span>
        )}
      </a>
    </div>
  );
}
