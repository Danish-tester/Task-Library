import { type ReactNode, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useMotionPreferences } from '../hooks/useMotionPreferences';

const PANEL_STORAGE_PREFIX = 'dayflow_panel_';

interface CollapsiblePanelProps {
  id: string;
  title: string;
  badge?: string;
  icon?: ReactNode;
  headerAction?: ReactNode;
  defaultOpenDesktop?: boolean;
  defaultOpenMobile?: boolean;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

function readStoredPanelState(id: string): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PANEL_STORAGE_PREFIX}${id}`);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return null;
  } catch {
    return null;
  }
}

export function CollapsiblePanel({
  id,
  title,
  badge,
  icon,
  headerAction,
  defaultOpenDesktop = true,
  defaultOpenMobile = false,
  className = '',
  bodyClassName = '',
  children,
}: CollapsiblePanelProps) {
  const { prefersReducedMotion } = useMotionPreferences();
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    const stored = readStoredPanelState(id);
    if (stored !== null) return stored;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return defaultOpenMobile;
    }
    return defaultOpenDesktop;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(`${PANEL_STORAGE_PREFIX}${id}`, String(isOpen));
    } catch {
      // Ignore storage errors cleanly
    }
  }, [id, isOpen]);

  const panelBodyId = `collapsible-body-${id}`;

  return (
    <section
      data-testid={`collapsible-panel-${id}`}
      className={`rounded-2xl bg-white/70 border border-white/90 shadow-[0_8px_22px_-16px_rgba(56,37,25,0.22)] overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <button
          type="button"
          data-testid={`collapsible-toggle-${id}`}
          aria-expanded={isOpen}
          aria-controls={panelBodyId}
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex-1 min-w-0 min-h-[44px] flex items-center gap-2.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1] rounded-xl"
        >
          {icon && (
            <span className="w-8 h-8 rounded-lg bg-[#F4ECE0] text-[#5E4A3A] inline-flex items-center justify-center shrink-0">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-baseline sm:gap-2">
            <h3 className="font-display text-[19px] leading-tight font-semibold text-[#382519] truncate">
              {title}
            </h3>
            {badge && (
              <span
                data-testid={`collapsible-badge-${id}`}
                className="text-[11.5px] font-medium text-[#6A4E3A] tabular-nums truncate"
              >
                {badge}
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#6A4E3A] shrink-0 ${
              prefersReducedMotion ? '' : 'transition-transform duration-200 ease-out'
            } ${isOpen ? 'rotate-180' : 'rotate-0'}`}
            aria-hidden="true"
          />
        </button>

        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>

      {/* Smooth lightweight grid-row collapse honoring prefers-reduced-motion */}
      <div
        id={panelBodyId}
        className={`grid ${
          prefersReducedMotion ? '' : 'transition-[grid-template-rows,opacity] duration-200 ease-out'
        } ${isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
      >
        <div className="overflow-hidden">
          {isOpen && (
            <div className={`px-3.5 pb-3.5 pt-2 border-t border-[#8E6747]/12 ${bodyClassName}`}>
              {children}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
