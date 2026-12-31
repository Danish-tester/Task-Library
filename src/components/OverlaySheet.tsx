import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface OverlaySheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  blurBackdrop?: boolean;
  isDirty?: boolean;
  /** Pinned top-right actions inside the header (e.g., Pause / Delete icons). */
  headerActions?: ReactNode;
  /** Optional inline banner rendered directly beneath the sticky header (e.g., 2-step delete confirm). */
  headerBanner?: ReactNode;
  /** Sticky bottom footer anchored cleanly above mobile safe area (e.g., Save / Add CTA). */
  footer?: ReactNode;
  /** Optional max width on desktop right-side drawer. Defaults to 480px. */
  widthClass?: string;
  onClose: () => void;
  children: ReactNode;
}

const sheetStack: string[] = [];
let nextSheetSeq = 1;
let pendingProgrammaticPops = 0;
let openBodyLockCount = 0;
let savedBodyOverflow = '';

export function OverlaySheet({
  open,
  title,
  subtitle,
  blurBackdrop = false,
  isDirty = false,
  headerActions,
  headerBanner,
  footer,
  widthClass = 'sm:max-w-[480px]',
  onClose,
  children,
}: OverlaySheetProps) {
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const sheetIdRef = useRef<string>('');
  if (!sheetIdRef.current) {
    sheetIdRef.current = `sheet-${nextSheetSeq++}`;
  }
  const pushedHistoryRef = useRef(false);
  const closingViaPopRef = useRef(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const requestClose = useCallback(() => {
    if (isDirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onCloseRef.current();
  }, []);

  const confirmAndDiscard = useCallback(() => {
    setConfirmDiscard(false);
    onCloseRef.current();
  }, []);

  useEffect(() => {
    const sheetId = sheetIdRef.current;

    if (!open) {
      setConfirmDiscard(false);
      const idx = sheetStack.indexOf(sheetId);
      if (idx !== -1) sheetStack.splice(idx, 1);
      if (pushedHistoryRef.current && !closingViaPopRef.current) {
        pushedHistoryRef.current = false;
        // Only pop history if this sheet is still the active history entry;
        // prevents closing Drawer A from firing a popstate that closes newly-opened Drawer B.
        if (
          typeof window !== 'undefined' &&
          window.history.state?.librarySheetId === sheetId
        ) {
          pendingProgrammaticPops += 1;
          window.history.back();
        }
      }
      closingViaPopRef.current = false;
      return;
    }

    if (!sheetStack.includes(sheetId)) {
      sheetStack.push(sheetId);
    }

    if (typeof window !== 'undefined' && !pushedHistoryRef.current) {
      try {
        window.history.pushState(
          { ...(window.history.state ?? {}), librarySheet: title, librarySheetId: sheetId },
          '',
        );
        pushedHistoryRef.current = true;
      } catch {
        pushedHistoryRef.current = false;
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && sheetStack[sheetStack.length - 1] === sheetId) {
        requestClose();
      }
    };

    const handlePopState = () => {
      if (pendingProgrammaticPops > 0) {
        pendingProgrammaticPops -= 1;
        return;
      }
      if (!pushedHistoryRef.current) return;
      if (sheetStack[sheetStack.length - 1] !== sheetId) return;
      if (isDirtyRef.current) {
        try {
          window.history.pushState(
            { ...(window.history.state ?? {}), librarySheet: title, librarySheetId: sheetId },
            '',
          );
        } catch {
          // ignore
        }
        setConfirmDiscard(true);
        return;
      }
      closingViaPopRef.current = true;
      pushedHistoryRef.current = false;
      setConfirmDiscard(false);
      onCloseRef.current();
    };

    if (openBodyLockCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openBodyLockCount += 1;
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('popstate', handlePopState);

    return () => {
      const idx = sheetStack.indexOf(sheetId);
      if (idx !== -1) sheetStack.splice(idx, 1);
      openBodyLockCount = Math.max(0, openBodyLockCount - 1);
      if (openBodyLockCount === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [open, title, requestClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`sheet-backdrop-in fixed inset-0 z-50 flex items-end justify-center sm:items-stretch sm:justify-end bg-[#1C261F]/44 dark:bg-[#06080C]/68 ${
        blurBackdrop ? 'backdrop-blur-md' : 'static-blur-surface'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={requestClose}
    >
      <div
        className={`drawer-panel-in w-full ${widthClass} max-h-[90dvh] sm:max-h-none sm:h-[100dvh] flex flex-col rounded-t-[26px] sm:rounded-none sm:rounded-l-[24px] bg-[#FAF5EC] dark:bg-[#17130F] border-t border-x sm:border-t-0 sm:border-r-0 sm:border-l border-[#8E6747]/28 dark:border-[#D9B568]/24 shadow-[0_-18px_40px_-14px_rgba(28,38,31,0.34)] sm:shadow-[-20px_0_48px_-16px_rgba(28,38,31,0.28)] dark:shadow-[0_-18px_48px_-12px_rgba(0,0,0,0.8)] dark:sm:shadow-[-24px_0_54px_-12px_rgba(0,0,0,0.78)] overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile drag handle indicator */}
        <div className="flex sm:hidden justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[#8D735C]/35 dark:bg-[#D9B568]/30" />
        </div>

        {/* Pinned Drawer Header (Delete / Pause actions NEVER scroll out of view) */}
        <header className="flex items-center justify-between gap-2.5 px-4 sm:px-5 pb-3 pt-1 sm:pt-4 bg-[#FFFDF8]/92 dark:bg-[#1F1914]/96 border-b border-[#8E6747]/18 dark:border-[#D9B568]/18 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[24px] leading-[1.08] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12px] text-[#6C5E4E] dark:text-[#B0A28E] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              data-testid="sheet-close-btn"
              onClick={requestClose}
              aria-label={`Close ${title}`}
              className="w-10 h-10 rounded-xl bg-[#EFE6D6] dark:bg-[#282019] border border-[#BFAD85]/45 dark:border-[#D9B568]/22 text-[#1C261F] dark:text-[#DDD2C1] hover:bg-[#E4D8C4] dark:hover:bg-[#33281F] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Unsaved Draft Discard Warning */}
        {confirmDiscard && (
          <div
            role="alertdialog"
            aria-label="Discard unsaved changes"
            data-testid="sheet-discard-confirm"
            className="shrink-0 px-4 sm:px-5 py-3 bg-[#FFF8EB] dark:bg-[#2E2417] border-b border-[#B99242]/35 dark:border-[#D9B568]/30 flex flex-wrap items-center justify-between gap-2"
          >
            <p className="text-[12.5px] font-medium text-[#1C261F] dark:text-[#F4ECE0]">
              Discard unsaved changes?
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="sheet-discard-confirm-btn"
                onClick={confirmAndDiscard}
                className="min-h-[34px] px-3 rounded-lg bg-[#A63A2B] hover:bg-[#8D3023] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Discard
              </button>
              <button
                type="button"
                data-testid="sheet-discard-keep-btn"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#1F1914] border border-[#BFAD85]/50 dark:border-[#D9B568]/24 text-[#1C261F] dark:text-[#F4ECE0] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Keep Editing
              </button>
            </div>
          </div>
        )}

        {/* Inline Header Banner (e.g., 2-step delete confirmation) */}
        {headerBanner && <div className="shrink-0">{headerBanner}</div>}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 text-[#3E3328] dark:text-[#DDD2C1]">
          {children}
        </div>

        {/* Sticky Footer (Save / Submit CTA NEVER hides below the fold) */}
        {footer && (
          <footer className="shrink-0 px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#FFFDF8]/96 dark:bg-[#1F1914]/98 border-t border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[0_-8px_20px_-14px_rgba(28,38,31,0.2)] dark:shadow-[0_-10px_28px_-14px_rgba(0,0,0,0.75)]">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
