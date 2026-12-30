import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Flame, Scale, Trophy, UserCheck, UserPlus, X } from 'lucide-react';
import type { CompareSummary, PublicLeaderboardEntry } from '../utils/leaderboard';
import { SaturnAvatar } from './SaturnAvatar';
import type { SaturnAvatarVariant } from '../types/assistant';

interface CompareMembersModalProps {
  self: PublicLeaderboardEntry | null;
  rival: PublicLeaderboardEntry | null;
  comparison: CompareSummary | null;
  loading?: boolean;
  error?: string | null;
  followPending?: boolean;
  onToggleFollow?: (targetLibraryId: string) => void;
  onClose: () => void;
}

const METRIC_LABELS: Array<{ key: 'xp' | 'tasks' | 'focusMinutes' | 'streak'; label: string; suffix?: string }> = [
  { key: 'xp', label: 'Total XP', suffix: 'XP' },
  { key: 'tasks', label: 'Tasks Done' },
  { key: 'focusMinutes', label: 'Focus Mins', suffix: 'm' },
  { key: 'streak', label: 'Active Streak', suffix: 'd' },
];

export function CompareMembersModal({
  self,
  rival,
  comparison,
  loading = false,
  error = null,
  followPending = false,
  onToggleFollow,
  onClose,
}: CompareMembersModalProps) {
  const isOpen = Boolean(loading || error || (self && rival && comparison));

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#121614]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      data-testid="compare-members-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[540px] rounded-2xl bg-[#FFFDF8] dark:bg-[#171B22] border border-[#BFAD85]/60 dark:border-[#D9B568]/28 shadow-xl p-5 sm:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#EFE8DA] dark:bg-[#23201B] text-[#1D4A2E] dark:text-[#D9B568] inline-flex items-center justify-center shrink-0">
              <Scale className="w-4.5 h-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="catalog-kicker">Direct Compare</p>
              <h2
                id="compare-modal-title"
                className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight"
              >
                You vs. {rival?.name ?? 'Rival'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="w-8 h-8 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {loading && (
          <p className="py-10 text-center text-[13px] text-[#6E6050] dark:text-[#A99F92]">
            Loading head-to-head stats…
          </p>
        )}

        {!loading && error && (
          <div className="rounded-xl bg-[#FFF5F2] dark:bg-[#3A1E19] border border-[#A63A2B]/28 px-4 py-3 text-[13px] text-[#A63A2B] dark:text-[#F2A391]">
            {error}
          </div>
        )}

        {!loading && !error && self && rival && comparison && (
          <>
            {/* Head-to-head header */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-[#F6F0E4] dark:bg-[#1E232B] border border-[#BFAD85]/42 dark:border-white/10 p-3.5">
              <div className="flex flex-col items-center text-center gap-1 min-w-0">
                <SaturnAvatar
                  avatarVariant={(self.saturnAvatar || 'classic') as SaturnAvatarVariant}
                  mood="happy"
                  size="sm"
                  liteEffects
                />
                <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate max-w-full">
                  {self.name} (You)
                </p>
                <p className="font-mono text-[10.5px] text-[#6E6050] dark:text-[#A99F92] tabular-nums">
                  #{self.rank} · {self.batchTitle}
                </p>
              </div>

              <div className="flex flex-col items-center gap-1 text-[#7E6C59] dark:text-[#9A8F82]">
                <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
                <span className="font-mono text-[10px] font-semibold uppercase">vs</span>
              </div>

              <div className="flex flex-col items-center text-center gap-1 min-w-0">
                <SaturnAvatar
                  avatarVariant={(rival.saturnAvatar || 'classic') as SaturnAvatarVariant}
                  mood="calm"
                  size="sm"
                  liteEffects
                />
                <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate max-w-full">
                  {rival.name}
                </p>
                <p className="font-mono text-[10.5px] text-[#6E6050] dark:text-[#A99F92] tabular-nums">
                  #{rival.rank} · {rival.batchTitle}
                </p>
              </div>
            </div>

            {/* Summary insight */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] px-1">
              <span className="text-[#4F4337] dark:text-[#C5BAAF]">
                {comparison.xpDelta === 0
                  ? 'Tied on XP right now.'
                  : comparison.xpDelta > 0
                    ? `You lead by ${comparison.xpDelta.toLocaleString()} XP.`
                    : `${Math.abs(comparison.xpDelta).toLocaleString()} XP behind ${rival.name}.`}
              </span>
              <span className="font-mono text-[11px] text-[#1D4A2E] dark:text-[#D9B568] tabular-nums inline-flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                {comparison.rankDelta === 0
                  ? 'Same rank'
                  : comparison.rankDelta > 0
                    ? `${comparison.rankDelta} rank${comparison.rankDelta === 1 ? '' : 's'} ahead`
                    : `${Math.abs(comparison.rankDelta)} rank${Math.abs(comparison.rankDelta) === 1 ? '' : 's'} behind`}
              </span>
            </div>

            {/* Stat bars */}
            <div className="flex flex-col gap-3">
              {METRIC_LABELS.map(({ key, label, suffix }) => {
                const selfVal =
                  key === 'xp'
                    ? self.xp
                    : key === 'tasks'
                      ? self.tasksCompleted
                      : key === 'focusMinutes'
                        ? self.focusMinutes
                        : self.activeStreak;
                const rivalVal =
                  key === 'xp'
                    ? rival.xp
                    : key === 'tasks'
                      ? rival.tasksCompleted
                      : key === 'focusMinutes'
                        ? rival.focusMinutes
                        : rival.activeStreak;
                const maxVal = Math.max(1, selfVal, rivalVal);
                const selfPct = Math.round((selfVal / maxVal) * 100);
                const rivalPct = Math.round((rivalVal / maxVal) * 100);
                const delta = selfVal - rivalVal;
                const leader = delta > 0 ? 'self' : delta < 0 ? 'rival' : 'tie';

                return (
                  <div
                    key={key}
                    className="rounded-xl bg-[#FAF6EE] dark:bg-[#1B2028] border border-[#BFAD85]/35 dark:border-white/8 px-3.5 py-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5">
                        {key === 'streak' && <Flame className="w-3.5 h-3.5 text-[#A63A2B] dark:text-[#F2A391]" aria-hidden="true" />}
                        <span>{label}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#6E6050] dark:text-[#A99F92]">
                        {delta === 0
                          ? 'Even'
                          : `${delta > 0 ? '+' : ''}${delta.toLocaleString()}${suffix === 'XP' ? ' XP' : suffix || ''}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-[11.5px] font-mono tabular-nums">
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between">
                          <span className="text-[#6E6050] dark:text-[#9A8F82]">You</span>
                          <span className={leader === 'self' ? 'font-bold text-[#1D4A2E] dark:text-[#6BCB92]' : 'text-[#4F4337] dark:text-[#C5BAAF]'}>
                            {selfVal.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#E8E0D0] dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1D4A2E] dark:bg-[#6BCB92] transition-all duration-300"
                            style={{ width: `${selfPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between">
                          <span className="text-[#6E6050] dark:text-[#9A8F82] truncate max-w-[90px]">
                            {rival.name}
                          </span>
                          <span className={leader === 'rival' ? 'font-bold text-[#8E6520] dark:text-[#EAC572]' : 'text-[#4F4337] dark:text-[#C5BAAF]'}>
                            {rivalVal.toLocaleString()}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#E8E0D0] dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#B99242] dark:bg-[#D9B568] transition-all duration-300"
                            style={{ width: `${rivalPct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {onToggleFollow && self.libraryId !== rival.libraryId ? (
                <button
                  type="button"
                  disabled={followPending}
                  data-testid="compare-follow-btn"
                  onClick={() => onToggleFollow(rival.libraryId)}
                  className={`min-h-[40px] px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    rival.isFollowing ? 'library-blue-btn' : 'library-dark-btn'
                  }`}
                >
                  {rival.isFollowing ? (
                    <>
                      <UserCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Following</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" aria-hidden="true" />
                      <span>Follow Rival</span>
                    </>
                  )}
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={onClose}
                className="library-blue-btn min-h-[40px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
