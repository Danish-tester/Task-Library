import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import type { FairPlayWarning } from '../utils/leaderboard';

interface FairPlayWarningModalProps {
  warnings: FairPlayWarning[];
  onClose: () => void;
}

export function FairPlayWarningModal({ warnings, onClose }: FairPlayWarningModalProps) {
  useEffect(() => {
    if (warnings.length === 0) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [warnings.length, onClose]);

  if (warnings.length === 0 || typeof document === 'undefined') return null;

  const hasBlocked = warnings.some((w) => w.severity === 'blocked');

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-[#121614]/55 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="fair-play-modal-title"
      data-testid="fair-play-warning-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] rounded-2xl bg-[#FFFDF8] dark:bg-[#171B22] border border-[#BFAD85]/60 dark:border-[#D9B568]/28 shadow-xl p-5 sm:p-6 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                hasBlocked
                  ? 'bg-[#F8E4DE] text-[#A63A2B] dark:bg-[#46211A] dark:text-[#F2A391]'
                  : 'bg-[#F6ECD2] text-[#8E6520] dark:bg-[#3A2E16] dark:text-[#EAC572]'
              }`}
              aria-hidden="true"
            >
              {hasBlocked ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </span>
            <div className="min-w-0">
              <p className="catalog-kicker">Fair-Play Notice</p>
              <h2
                id="fair-play-modal-title"
                className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5"
              >
                {warnings.length === 1 ? warnings[0].title : `${warnings.length} Fair-Play Adjustments`}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close fair-play notice"
            className="w-8 h-8 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-[13px] leading-relaxed text-[#5C4E3F] dark:text-[#C5BAAF]">
          To keep rankings fair for every explorer, Task Library automatically verifies score changes on the server.
        </p>

        <ul className="flex flex-col gap-2.5 max-h-[260px] overflow-y-auto pr-0.5">
          {warnings.map((w, idx) => (
            <li
              key={`${w.code}-${idx}`}
              className="rounded-xl bg-[#F6F0E4] dark:bg-[#1E232B] border border-[#BFAD85]/42 dark:border-white/10 px-3.5 py-3 flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  {w.title}
                </span>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#A99F92] whitespace-nowrap">
                  {w.severity === 'blocked' ? 'Blocked' : 'Adjusted'}
                </span>
              </div>
              <p className="text-[12.5px] leading-snug text-[#4F4337] dark:text-[#C5BAAF]">
                {w.message}
              </p>
              <p className="font-mono text-[10.5px] text-[#7E6C59] dark:text-[#9A8F82] mt-0.5">
                Rule: {w.rule}
              </p>
            </li>
          ))}
        </ul>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            data-testid="fair-play-ack-btn"
            onClick={onClose}
            className="library-dark-btn min-h-[40px] px-5 rounded-xl text-[13px] font-semibold cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
