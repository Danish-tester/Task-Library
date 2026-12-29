import { useMemo, useState } from 'react';
import {
  Award,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  MinusCircle,
  Pin,
  Trash2,
} from 'lucide-react';
import type {
  DailyHistoryRecord,
  PinnedGoal,
  TaskItem,
  TaskShelf,
  TimetableViewMode,
} from '../types/assistant';
import {
  computeAggregateStats,
  formatDisplayDate,
  formatTime12h,
  getAccentMeta,
  parseDateIsoLocal,
  type ShelfStat,
} from '../utils/schedule';
import {
  PINNED_ROUTINE_SHELF_ID,
  computeGoalStreak,
  computeTimetableConsistency,
  computeWeightedStatsScore,
  getGoalRecentCubes,
  isGoalCompletedOnDate,
  isGoalScheduledOnDate,
} from '../utils/timetable';
import { addDaysToIso } from '../utils/planner';

interface StatisticsPanelProps {
  activeDateIso: string;
  mainGoal?: string;
  pinnedGoals: PinnedGoal[];
  shelves: TaskShelf[];
  tasks: TaskItem[];
  todayFocusMinutes: number;
  perShelfStats: ShelfStat[];
  history: DailyHistoryRecord[];
  onDeleteHistoryDay: (dateIso: string) => void;
  onClearHistory: () => void;
}

const HORIZONS: Array<{ id: TimetableViewMode; label: string; days: number }> = [
  { id: 'weekly', label: '7D', days: 7 },
  { id: 'monthly', label: '30D', days: 30 },
  { id: 'ninety', label: '90D', days: 90 },
];

export function StatisticsPanel({
  activeDateIso,
  mainGoal,
  pinnedGoals,
  shelves,
  tasks,
  todayFocusMinutes,
  perShelfStats,
  history,
  onDeleteHistoryDay,
  onClearHistory,
}: StatisticsPanelProps) {
  const [horizon, setHorizon] = useState<TimetableViewMode>('weekly');
  const [expandedDateIso, setExpandedDateIso] = useState<string | null>(
    () => history[0]?.dateIso ?? null,
  );
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const activeDate = useMemo(() => parseDateIsoLocal(activeDateIso), [activeDateIso]);
  const monthYear = useMemo(
    () => ({ year: activeDate.getFullYear(), monthIndex: activeDate.getMonth() }),
    [activeDate],
  );
  const sprintStartIso = useMemo(() => addDaysToIso(activeDateIso, -83), [activeDateIso]);

  const consistency = useMemo(
    () =>
      computeTimetableConsistency({
        goals: pinnedGoals,
        viewMode: horizon,
        activeDateIso,
        monthYear,
        sprintStartIso,
      }),
    [pinnedGoals, horizon, activeDateIso, monthYear, sprintStartIso],
  );

  const agg = useMemo(
    () =>
      computeAggregateStats(
        activeDateIso,
        shelves,
        tasks,
        todayFocusMinutes,
        history,
      ),
    [activeDateIso, shelves, tasks, todayFocusMinutes, history],
  );

  const activeGoals = useMemo(
    () => pinnedGoals.filter((g) => g.pinned),
    [pinnedGoals],
  );

  const secondaryShelfStats = useMemo(
    () =>
      perShelfStats.filter(
        (entry) => entry.shelf.id !== PINNED_ROUTINE_SHELF_ID && !entry.shelf.isSystemPinned,
      ),
    [perShelfStats],
  );

  const secondaryTotals = useMemo(() => {
    const total = secondaryShelfStats.reduce((sum, s) => sum + s.total, 0);
    const done = secondaryShelfStats.reduce((sum, s) => sum + s.completed, 0);
    return { total, done, open: Math.max(0, total - done) };
  }, [secondaryShelfStats]);

  const weighted = useMemo(
    () =>
      computeWeightedStatsScore({
        primaryDone: consistency.completedCount,
        primaryScheduled: consistency.scheduledCount,
        secondaryDone: secondaryTotals.done,
        secondaryTotal: secondaryTotals.total,
      }),
    [consistency.completedCount, consistency.scheduledCount, secondaryTotals],
  );

  const horizonDays = HORIZONS.find((h) => h.id === horizon)?.days ?? 7;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset =
    circumference - (Math.min(100, Math.max(0, weighted.overallScore)) / 100) * circumference;

  const ringStroke = weighted.tierColorHex;

  return (
    <div data-testid="statistics-panel" className="flex flex-col gap-4">
      {/* 1. Weighted 70/30 Overall Progress Hero */}
      <section
        aria-label="Weighted progress score"
        className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight truncate">
                Progress Score
              </h2>
              {mainGoal && (
                <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] truncate">{mainGoal}</p>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Statistics horizon"
            className="inline-grid grid-cols-3 p-0.5 rounded-xl bg-[#EFE8DA] dark:bg-[#14181F] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 shrink-0"
          >
            {HORIZONS.map((h) => {
              const active = horizon === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setHorizon(h.id)}
                  className={`min-h-[32px] px-2.5 rounded-lg font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/35'
                      : 'text-[#4F4337] dark:text-[#A99F92] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] border border-transparent'
                  }`}
                >
                  {h.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg className="w-24 h-24 -rotate-90" viewBox="0 0 108 108" aria-hidden="true">
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                className="stroke-[#E6DDD0] dark:stroke-white/10"
                strokeWidth="8"
              />
              <circle
                cx="54"
                cy="54"
                r={radius}
                fill="none"
                stroke={ringStroke}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                data-testid="stats-consistency-pct"
                className="font-mono tabular-nums text-[24px] font-bold text-[#1C261F] dark:text-[#F4ECE0] leading-none"
              >
                {weighted.overallScore}
              </span>
              <span
                data-testid="stats-momentum-tier"
                className="text-[10px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] mt-1 leading-none"
              >
                {weighted.tierLabel}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 flex-1 w-full">
            <div className="rounded-xl bg-[#F4EFE4] dark:bg-[#14181F] border border-[#8E6747]/15 dark:border-white/10 px-3 py-2">
              <p className="text-[10.5px] text-[#6E6050] dark:text-[#A99F92] inline-flex items-center gap-1">
                <Flame className="w-3 h-3 text-[#A63A2B] dark:text-[#F2A391]" aria-hidden="true" />
                Active Streak
              </p>
              <p className="font-mono tabular-nums text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] mt-0.5">
                {consistency.activeStreak}d
              </p>
            </div>
            <div className="rounded-xl bg-[#F4EFE4] dark:bg-[#14181F] border border-[#8E6747]/15 dark:border-white/10 px-3 py-2">
              <p className="text-[10.5px] text-[#6E6050] dark:text-[#A99F92] inline-flex items-center gap-1">
                <Award className="w-3 h-3 text-[#1D4A2E] dark:text-[#6BCB92]" aria-hidden="true" />
                Best Streak
              </p>
              <p className="font-mono tabular-nums text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] mt-0.5">
                {consistency.bestStreak}d
              </p>
            </div>
            <div className="rounded-xl bg-[#F4EFE4] dark:bg-[#14181F] border border-[#8E6747]/15 dark:border-white/10 px-3 py-2">
              <p className="text-[10.5px] text-[#6E6050] dark:text-[#A99F92] inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-[#2D6E48] dark:text-[#4FA975]" aria-hidden="true" />
                Cubes Ticked
              </p>
              <p className="font-mono tabular-nums text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] mt-0.5">
                {consistency.completedCount}/{consistency.scheduledCount}
              </p>
            </div>
            <div className="rounded-xl bg-[#F4EFE4] dark:bg-[#14181F] border border-[#8E6747]/15 dark:border-white/10 px-3 py-2">
              <p className="text-[10.5px] text-[#6E6050] dark:text-[#A99F92] inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#346B8A] dark:text-[#D9B568]" aria-hidden="true" />
                Focus Time
              </p>
              <p className="font-mono tabular-nums text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] mt-0.5">
                {agg.totalFocusMinutes}m
              </p>
            </div>
          </div>
        </div>

        {/* Transparent 70% Primary / 30% Secondary Breakdown */}
        <div className="flex flex-col gap-2 pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
          <div className="grid grid-cols-2 gap-3 text-[12px]">
            <div className="flex flex-col gap-0.5">
              <span className="text-[#4F4337] dark:text-[#C8BCAE] font-medium">
                Primary ({weighted.primaryWeightApplied}%):{' '}
                <strong className="font-mono text-[#1D4A2E] dark:text-[#6BCB92] tabular-nums">
                  {weighted.primaryPct}%
                </strong>
              </span>
              <span className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                {consistency.completedCount}/{consistency.scheduledCount} cubes · +{weighted.primaryPoints} pts
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-[#4F4337] dark:text-[#C8BCAE] font-medium">
                Secondary ({weighted.secondaryWeightApplied}%):{' '}
                <strong className="font-mono text-[#346B8A] dark:text-[#D9B568] tabular-nums">
                  {weighted.secondaryPct}%
                </strong>
              </span>
              <span className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                {secondaryTotals.done}/{secondaryTotals.total} tasks · +{weighted.secondaryPoints} pts
              </span>
            </div>
          </div>

          <div
            className="h-2 rounded-full bg-[#E6DDD0] dark:bg-white/10 overflow-hidden flex"
            role="img"
            aria-label={`${weighted.primaryPoints} points from Primary Timetable and ${weighted.secondaryPoints} points from Secondary Shelves, total ${weighted.overallScore} of 100`}
          >
            <div
              className="h-full bg-[#2D6E48] dark:bg-[#4FA975] transition-[width] duration-300"
              style={{ width: `${weighted.primaryPoints}%` }}
            />
            <div
              className="h-full bg-[#346B8A] dark:bg-[#D9B568] transition-[width] duration-300"
              style={{ width: `${weighted.secondaryPoints}%` }}
            />
          </div>

          <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
            {weighted.primaryPoints} pts from Timetable + {weighted.secondaryPoints} pts from Shelves ={' '}
            <span className="font-mono font-semibold text-[#1C261F] dark:text-[#F5DC9B]">{weighted.overallScore}/100</span>
            {' · '}
            {weighted.tierHint}
          </p>
        </div>
      </section>

      {/* 2. Per-Goal Cube Consistency Strip */}
      <section
        aria-label="Per-goal consistency cubes"
        className="themed-card rounded-2xl overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#F6EFE2]/82 dark:bg-[#14181F] border-b border-[#8E6747]/15 dark:border-white/10 flex items-center justify-between">
          <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            Pinned Goals Breakdown
          </h3>
          <span className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82]">Last 14 days</span>
        </div>

        {activeGoals.length === 0 ? (
          <p className="p-4 text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            Pin your first goal on the Timetable to track daily cubes here.
          </p>
        ) : (
          <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
            {activeGoals.map((goal) => {
              const recent = getGoalRecentCubes(goal, activeDateIso, 14);
              let hDone = 0;
              let hSched = 0;
              for (let offset = -(horizonDays - 1); offset <= 0; offset++) {
                const iso = addDaysToIso(activeDateIso, offset);
                if (isGoalScheduledOnDate(goal, iso, activeDateIso)) {
                  hSched += 1;
                  if (isGoalCompletedOnDate(goal, iso)) hDone += 1;
                }
              }
              const pct = hSched === 0 ? 0 : Math.round((hDone / hSched) * 100);
              const streak = computeGoalStreak(goal, activeDateIso);

              return (
                <li key={goal.id} className="px-4 py-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                        {goal.title}
                      </p>
                      <p className="text-[10.5px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                        {formatTime12h(goal.time)}
                        {streak > 0 ? ` · ${streak}d streak` : ''}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-[12.5px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92] shrink-0">
                      {pct}%
                    </span>
                  </div>

                  <div className="flex items-center gap-1 overflow-x-auto" aria-hidden="true">
                    {recent.map((cube) => (
                      <span
                        key={cube.iso}
                        className={`w-[16px] h-[16px] shrink-0 rounded-[3px] inline-flex items-center justify-center ${
                          cube.done
                            ? 'bg-[#2D6E48] dark:bg-[#4FA975] text-white dark:text-[#0F1813]'
                            : cube.isToday
                              ? 'bg-white dark:bg-[#14181F] border-[1.5px] border-[#1D4A2E] dark:border-[#D9B568]'
                              : cube.scheduled
                                ? 'bg-[#EFE8DA] dark:bg-white/8 border border-[#BFAD85]/60 dark:border-white/14'
                                : 'bg-transparent border border-dashed border-[#BFAD85]/35 dark:border-white/10'
                        }`}
                      >
                        {cube.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. Secondary Shelves Progress */}
      <section
        aria-label="Secondary shelves progress"
        className="themed-card rounded-2xl overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#F6EFE2]/72 dark:bg-[#14181F] border-b border-[#8E6747]/15 dark:border-white/10 flex items-center justify-between">
          <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            Secondary Shelves
          </h3>
          <span className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82]">Today</span>
        </div>

        <div className="p-4 flex flex-col gap-3">
          {secondaryShelfStats.length === 0 ? (
            <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92]">No secondary shelves yet.</p>
          ) : (
            secondaryShelfStats.map(({ shelf, total, completed }) => {
              const meta = getAccentMeta(shelf.accent);
              const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
              return (
                <div key={shelf.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="inline-flex items-center gap-2 min-w-0 font-medium text-[#1C261F] dark:text-[#F4ECE0]">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                      <span className="truncate">{shelf.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-[#6E6050] dark:text-[#A99F92] shrink-0">
                      {completed}/{total} · {pct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#E6DDD0] dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${meta.dotClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 4. Past Days Archive */}
      <section
        aria-label="Past days history"
        className="themed-card rounded-2xl overflow-hidden"
      >
        <div className="px-4 py-2.5 bg-[#F6EFE2]/72 dark:bg-[#14181F] border-b border-[#8E6747]/15 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarDays className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
            <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
              Past Days History
            </h3>
            <span className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82]">({history.length})</span>
          </div>
          {history.length > 0 && !confirmClearAll && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="text-[11.5px] font-semibold text-[#6E6050] dark:text-[#A99F92] hover:text-[#A63A2B] dark:hover:text-[#F2A391] cursor-pointer whitespace-nowrap"
            >
              Clear All
            </button>
          )}
        </div>

        {confirmClearAll && (
          <div
            role="alertdialog"
            aria-label="Confirm clearing history"
            className="bg-[#FFF5F2] dark:bg-[#331B17] border-b border-[#A63A2B]/25 px-4 py-2.5 flex items-center justify-between gap-2"
          >
            <p className="text-[12px] text-[#1C261F] dark:text-[#F4ECE0]">
              Delete all {history.length} archived days?
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearHistory();
                  setConfirmClearAll(false);
                  setExpandedDateIso(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-[#A63A2B] text-white text-[11.5px] font-semibold cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#F0E6D8] text-[11.5px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {history.length === 0 ? (
          <div className="px-4 py-6 text-center text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            Daily records auto-save here every night at midnight.
          </div>
        ) : (
          <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
            {history.map((record) => {
              const isExpanded = expandedDateIso === record.dateIso;
              return (
                <li key={record.dateIso}>
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDateIso((prev) =>
                          prev === record.dateIso ? null : record.dateIso,
                        )
                      }
                      aria-expanded={isExpanded}
                      className="flex-1 flex items-center justify-between gap-2 text-left min-w-0 cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 font-medium text-[13px] text-[#1C261F] dark:text-[#F4ECE0]">
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#6E6050] dark:text-[#A99F92] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#6E6050] dark:text-[#A99F92] shrink-0" />
                        )}
                        <span className="truncate">{formatDisplayDate(record.dateIso)}</span>
                      </span>
                      <span className="font-mono text-[11.5px] text-[#4F4337] dark:text-[#C8BCAE] tabular-nums shrink-0">
                        {record.completedTasks}/{record.totalTasks} · {record.productivityScore}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteHistoryDay(record.dateIso)}
                      aria-label={`Delete history for ${formatDisplayDate(record.dateIso)}`}
                      className="w-8 h-8 rounded-lg text-[#6E6050] dark:text-[#9A8F82] hover:text-[#A63A2B] dark:hover:text-[#F2A391] inline-flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-3 pt-1 bg-[#FAF5EC]/70 dark:bg-[#13171D] border-t border-[#8E6747]/10 dark:border-white/8">
                      <ul className="divide-y divide-[#8E6747]/10 dark:divide-white/6">
                        {record.tasks.map((task) => (
                          <li
                            key={`${record.dateIso}-${task.id}`}
                            className="py-1.5 flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              {task.completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6E48] dark:text-[#4FA975] shrink-0" />
                              ) : (
                                <MinusCircle className="w-3.5 h-3.5 text-[#A63A2B] dark:text-[#F2A391] shrink-0" />
                              )}
                              <span className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82] shrink-0">
                                {formatTime12h(task.time)}
                              </span>
                              <span className="truncate text-[#1C261F] dark:text-[#F0E6D8]">{task.title}</span>
                            </span>
                            <span className="text-[10.5px] text-[#6E6050] dark:text-[#9A8F82] shrink-0">
                              {task.shelfName}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
