import { useEffect } from 'react';
import { CalendarClock } from 'lucide-react';
import { formatDisplayDate } from '../utils/schedule';
import { daysUntilDateIso } from '../utils/timetable';

interface FutureDateModalProps {
  blocked: {
    goalTitle: string;
    dateIso: string;
  } | null;
  todayIso: string;
  onClose: () => void;
}

export function FutureDateModal({
  blocked,
  todayIso,
  onClose,
}: FutureDateModalProps) {
  useEffect(() => {
    if (!blocked) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [blocked, onClose]);

  if (!blocked) return null;

  const daysAway = daysUntilDateIso(blocked.dateIso, todayIso);
  const whenLabel =
    daysAway === 1
      ? 'Tomorrow'
      : `In ${daysAway} days`;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="future-date-modal-title"
      data-testid="future-date-modal"
      className="fixed inset-0 z-[80] flex items-center justify-center p-5 bg-[#1C261F]/48 dark:bg-[#06080C]/72 static-blur-surface sheet-backdrop-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] rounded-[24px] bg-[#FFFDF8] dark:bg-[#1E1813] border border-[#8E6747]/28 dark:border-[#D9B568]/28 p-6 shadow-[0_24px_48px_-16px_rgba(28,38,31,0.42)] dark:shadow-[0_26px_56px_-14px_rgba(0,0,0,0.82),0_0_26px_-12px_rgba(217,181,104,0.25)] flex flex-col items-center text-center gap-3.5 sheet-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-2xl bg-[#E5EFE8] dark:bg-[#4FA975]/18 border border-[#1D4A2E]/22 dark:border-[#4FA975]/35 flex items-center justify-center">
          <CalendarClock className="w-6 h-6 text-[#1D4A2E] dark:text-[#4FA975]" aria-hidden="true" />
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-[11.5px] font-mono font-semibold text-[#1D4A2E] dark:text-[#D9B568]">
            {whenLabel} · {formatDisplayDate(blocked.dateIso)}
          </p>
          <h3
            id="future-date-modal-title"
            className="font-display text-[26px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0]"
          >
            Not Today Yet
          </h3>
        </div>

        <p className="text-[13.5px] leading-relaxed text-[#3E3328] dark:text-[#C9BCA8]">
          You can&apos;t check off <strong className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">&ldquo;{blocked.goalTitle}&rdquo;</strong> ahead of time. Waiting until the day arrives keeps your streaks and consistency honest.
        </p>

        <button
          type="button"
          data-testid="future-date-got-it-btn"
          onClick={onClose}
          className="library-dark-btn w-full min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer mt-1"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
