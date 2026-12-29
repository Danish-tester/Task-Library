import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallCard() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  return (
    <div
      data-testid="pwa-install-card"
      className="px-4 sm:px-5 py-3.5 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-2.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Smartphone className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Install The Library
            </p>
            <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
              {isInstalled
                ? 'Installed on this device — works offline'
                : isInstallable
                  ? 'One tap to add as a standalone app'
                  : isIOS
                    ? 'Add to Home Screen from Safari'
                    : 'Install from your browser menu for offline access'}
            </p>
          </div>
        </div>

        {isInstalled ? (
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#1D4A2E] dark:text-[#6EE09A] shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Installed</span>
          </span>
        ) : isInstallable ? (
          <button
            type="button"
            data-testid="profile-pwa-install-btn"
            onClick={() => void install()}
            className="library-dark-btn min-h-[36px] px-3.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Install</span>
          </button>
        ) : isIOS ? (
          <button
            type="button"
            data-testid="profile-ios-install-btn"
            onClick={() => setShowIOSGuide((v) => !v)}
            className="min-h-[36px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#232832] text-[#1C261F] dark:text-[#F4ECE0] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Share className="w-3.5 h-3.5" aria-hidden="true" />
            <span>How</span>
          </button>
        ) : null}
      </div>

      {isIOS && showIOSGuide && !isInstalled && (
        <div className="rounded-xl bg-[#F6EFE2] dark:bg-[#1E242D] border border-[#BFAD85]/35 dark:border-white/10 p-3 flex items-start justify-between gap-2 text-[12px] leading-relaxed text-[#4F4337] dark:text-[#C8BCAE]">
          <ol className="list-decimal list-inside space-y-1">
            <li>
              Tap the <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Share</strong> icon in Safari.
            </li>
            <li>
              Scroll down and tap <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong className="text-[#1C261F] dark:text-[#F4ECE0]">Add</strong> to open fullscreen anytime.
            </li>
          </ol>
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            aria-label="Hide iPhone install steps"
            className="w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

export function PWAInstallFloatingBanner() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);

  if (isInstalled || dismissed || !isInstallable) return null;
  if (isIOS) return null;

  return (
    <div
      data-testid="pwa-install-banner"
      className="fixed top-[calc(4rem+env(safe-area-inset-top))] right-3.5 z-[42] hidden sm:flex items-center gap-2 rounded-xl bg-[#FFFDF8]/96 dark:bg-[#171B22]/96 border border-[#1D4A2E]/25 dark:border-[#D9B568]/30 shadow-lg px-3 py-2"
    >
      <button
        type="button"
        data-testid="floating-pwa-install-btn"
        onClick={() => void install()}
        className="library-dark-btn min-h-[32px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Install The Library</span>
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss install banner"
        className="w-7 h-7 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
      >
        <X className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
