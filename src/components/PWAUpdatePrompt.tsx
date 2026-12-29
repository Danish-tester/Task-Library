import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PWAUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      // Check quietly for updates every 30 minutes while online
      window.setInterval(() => {
        if (navigator.onLine) {
          void registration.update();
        }
      }, 30 * 60 * 1000);
    },
  });

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      data-testid="pwa-update-prompt"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 right-3.5 md:right-5 z-[68] w-[calc(100%-28px)] max-w-[340px] rounded-2xl bg-[#FFFDF8] dark:bg-[#171B22] border border-[#1D4A2E]/30 dark:border-[#D9B568]/35 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.5)] p-3.5 flex flex-col gap-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            Update available
          </p>
          <p className="text-[11.5px] text-[#5C4939] dark:text-[#B9AFA2] leading-snug mt-0.5">
            Refresh for the latest version of The Library. Your saved data stays safe.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update notice"
          className="w-7 h-7 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="pwa-update-refresh-btn"
          onClick={() => {
            void updateServiceWorker(true);
          }}
          className="library-dark-btn flex-1 min-h-[38px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Update now</span>
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          className="min-h-[38px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] text-[12.5px] font-semibold cursor-pointer"
        >
          Later
        </button>
      </div>
    </div>
  );
}
