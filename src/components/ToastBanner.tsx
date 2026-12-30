import { BellRing, X } from 'lucide-react';
import type { ToastNotice } from '../types/assistant';

interface ToastBannerProps {
  toast: ToastNotice | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) {
    return null;
  }

  const accentBorder =
    toast.tone === 'amber'
      ? 'border-[#C4553E]/65 dark:border-[#E07A67]/60'
      : toast.tone === 'emerald'
        ? 'border-[#1D4A2E]/50 dark:border-[#4FA975]/65'
        : 'border-[#346B8A]/50 dark:border-[#D9B568]/45';

  const iconBg =
    toast.tone === 'amber'
      ? 'bg-[#F8E4DE] text-[#A63A2B] dark:bg-[#E07A67]/20 dark:text-[#F09A89]'
      : toast.tone === 'emerald'
        ? 'bg-[#E5EFE8] text-[#1D4A2E] dark:bg-[#4FA975]/20 dark:text-[#6BC590]'
        : 'bg-[#E2EDF2] text-[#2B5D79] dark:bg-[#D9B568]/18 dark:text-[#E5C67E]';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="toast-banner"
      className={`sheet-slide-up fixed top-3 sm:top-[76px] left-1/2 -translate-x-1/2 sm:left-auto sm:right-5 sm:translate-x-0 z-[90] w-[calc(100%-24px)] max-w-[380px] bg-[#FFFDF9]/98 dark:bg-[#221B15]/98 border ${accentBorder} shadow-[0_14px_34px_-10px_rgba(28,38,31,0.36)] dark:shadow-[0_18px_38px_-10px_rgba(0,0,0,0.82),0_0_22px_-12px_rgba(217,181,104,0.32)] rounded-2xl px-3.5 py-2.5 flex items-center gap-3`}
    >
      <span
        className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 ${iconBg}`}
        aria-hidden="true"
      >
        <BellRing className="w-4 h-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight truncate">
          {toast.title}
        </p>
        {toast.detail && (
          <p className="text-[12px] text-[#5C5044] dark:text-[#C2B49F] mt-0.5 leading-snug line-clamp-2">
            {toast.detail}
          </p>
        )}
      </div>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          data-testid="toast-action-btn"
          onClick={toast.onAction}
          className="min-h-[38px] px-3 rounded-xl library-blue-btn text-[12px] font-semibold shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-9 h-9 rounded-xl text-[#6C5E4E] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] hover:bg-[#EFE6D6] dark:hover:bg-[#31261D] inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
