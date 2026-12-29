import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  Loader2,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AndroidDownloadModalProps {
  open: boolean;
  onClose: () => void;
  onDownloaded?: () => void;
}

const SDK_MODULES = [
  ':sdk Kotlin library',
  ':app APK wrapper',
  'WebView JS bridge',
  'REST API client',
];

export function AndroidDownloadModal({
  open,
  onClose,
  onDownloaded,
}: AndroidDownloadModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDownloadError(null);
    setDownloadSuccess(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleDownloadSdk = async () => {
    setIsDownloading(true);
    setDownloadError(null);
    setDownloadSuccess(false);

    try {
      const response = await fetch('/api/android/sdk.zip');
      if (!response.ok) {
        throw new Error(`Download failed (${response.status})`);
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = 'daily-assistant-android-sdk.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

      setDownloadSuccess(true);
      onDownloaded?.();
    } catch (err) {
      setDownloadError(
        err instanceof Error ? err.message : 'Unable to generate SDK archive.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleInstallPwa = async () => {
    await install();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#1C261F]/48 dark:bg-[#06080C]/72 static-blur-surface sheet-backdrop-in"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="android-modal-title"
        data-testid="android-sdk-modal"
        className="w-full max-w-lg rounded-2xl overflow-hidden wood-shelf-frame shadow-2xl dark:shadow-[0_26px_60px_-14px_rgba(0,0,0,0.85),0_0_28px_-12px_rgba(217,181,104,0.22)] sheet-slide-up"
      >
        {/* Brass Header Plank */}
        <div className="wood-shelf-header flex items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/75 dark:bg-[#17110A]/30 border border-[#9A7246]/25 dark:border-[#17110A]/35 text-[#241A10] shrink-0">
              <Smartphone className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="android-modal-title"
                className="font-display text-[20px] leading-tight font-semibold text-[#1C140B] truncate"
              >
                Android App &amp; SDK
              </h2>
              <p className="text-xs text-[#3E2C1A]">
                Install directly or download the Kotlin Studio package
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Android download dialog"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/55 dark:bg-[#17110A]/22 text-[#1C140B] hover:bg-white dark:hover:bg-[#17110A]/38 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Parchment / Dark Oak Body */}
        <div className="bg-[#FAF5EC] dark:bg-[#17130F] p-5 flex flex-col gap-4 border-t border-[#8E6747]/20 dark:border-[#D9B568]/24">
          {/* Option 1: Installable Android App (PWA) */}
          <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#221B15] border border-[#8E6747]/20 dark:border-[#D9B568]/18 p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] whitespace-nowrap">
                Install App (PWA)
              </h3>
              <span className="font-mono text-[11px] font-semibold text-[#1D4A2E] dark:text-[#4FA975] whitespace-nowrap shrink-0">
                Offline ready
              </span>
            </div>

            {isInstalled ? (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1D4A2E] dark:text-[#4FA975]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Installed as a standalone app on this device.</span>
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                data-testid="pwa-install-btn"
                onClick={handleInstallPwa}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#1D4A2E] hover:bg-[#163B24] dark:bg-[#4FA975] dark:hover:bg-[#62BD88] text-white dark:text-[#0D1610] text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Install to Home Screen</span>
              </button>
            ) : isIOS ? (
              <p className="text-xs text-[#6C5E4E] dark:text-[#B0A28E] leading-relaxed">
                In Safari, tap <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Share</strong>, then choose{' '}
                <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-[#6C5E4E] dark:text-[#B0A28E] leading-relaxed">
                On Android Chrome, tap the <strong className="text-[#1C261F] dark:text-[#F4ECE0]">⋮ menu</strong> and select{' '}
                <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Install app</strong> to run fullscreen with offline caching.
              </p>
            )}
          </section>

          {/* Option 2: Downloadable Android Studio Kotlin SDK (.zip) */}
          <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#221B15] border border-[#8E6747]/20 dark:border-[#D9B568]/18 p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Code2 className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] whitespace-nowrap">
                  Android SDK
                </h3>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#346B8A] dark:text-[#74B1D1] whitespace-nowrap shrink-0">
                v1.0.0 · ZIP
              </span>
            </div>

            <p className="text-[11.5px] font-mono text-[#6C5E4E] dark:text-[#B0A28E]">
              {SDK_MODULES.join(' · ')}
            </p>

            <div className="rounded-xl bg-[#1C261F] dark:bg-[#0E0B09] border border-transparent dark:border-[#D9B568]/16 text-[#FAF6EE] px-3.5 py-2.5 font-mono text-[11px] leading-relaxed overflow-x-auto">
              <div>gradle :app:assembleDebug</div>
              <div className="text-[#E6D5B8] dark:text-[#D9B568]">gradle :sdk:assembleRelease</div>
            </div>

            <button
              type="button"
              data-testid="download-android-sdk-btn"
              onClick={handleDownloadSdk}
              disabled={isDownloading}
              className="library-dark-btn w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl disabled:opacity-65 text-[13px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568]"
            >
              {isDownloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Preparing SDK package...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">Download Android SDK (.zip)</span>
                </>
              )}
            </button>

            {downloadSuccess && (
              <p
                data-testid="sdk-download-success"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4A2E] dark:text-[#4FA975]"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>SDK downloaded. Open the folder in Android Studio to build an APK or AAR.</span>
              </p>
            )}

            {downloadError && (
              <p role="alert" className="text-xs font-medium text-[#A63A2B] dark:text-[#E07A67]">
                {downloadError}
              </p>
            )}
          </section>
        </div>

        <div aria-hidden="true" className="wood-shelf-ledge w-full h-2" />
      </div>
    </div>
  );
}
