import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Edit3,
  Flame,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  PinnedGoal,
  TaskPhase,
  TaskRecurrence,
  TimetableViewMode,
} from '../types/assistant';
import { formatTime12h, isValidTime24, parseDateIsoLocal } from '../utils/schedule';
import {
  SPRINT_PHASES,
  formatDurationCompact,
  formatMonthYearLabel,
  getMonthDateColumns,
  getPhaseLabel,
  getRecurrenceLabel,
  getSprintWeekColumns,
  getWeekDateColumns,
} from '../utils/planner';
import {
  computeTimetableConsistency,
  getGoalWeeklyScore,
  isFutureDateIso,
  isGoalCompletedOnDate,
  isGoalScheduledOnDate,
} from '../utils/timetable';
import {
  playCosmicNodeIgniteSfx,
  playCosmicWarpSfx,
  playUncheckSfx,
} from '../services/soundEffects';
import { OverlaySheet } from './OverlaySheet';

const VIEW_TABS: Array<{ id: TimetableViewMode; label: string }> = [
  { id: 'weekly', label: 'Week' },
  { id: 'monthly', label: 'Month' },
  { id: 'ninety', label: '90-Day' },
];

const WEEKDAY_BUTTONS = [
  { dow: 1, label: 'M' },
  { dow: 2, label: 'T' },
  { dow: 3, label: 'W' },
  { dow: 4, label: 'T' },
  { dow: 5, label: 'F' },
  { dow: 6, label: 'S' },
  { dow: 0, label: 'S' },
];

const DURATION_PRESETS = [15, 30, 45, 60, 90, 120];

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom days' },
  { value: 'once', label: 'One-off' },
];

const PHASE_OPTIONS: Array<{ value: TaskPhase; label: string }> = [
  { value: 'days_1_30', label: 'Days 1–30' },
  { value: 'days_31_60', label: 'Days 31–60' },
  { value: 'days_61_90', label: 'Days 61–90' },
];

function StarGlyph({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M8 1.2L9.65 6.35L14.8 8L9.65 9.65L8 14.8L6.35 9.65L1.2 8L6.35 6.35L8 1.2Z" />
    </svg>
  );
}

interface TimetableSheetProps {
  pinnedGoals: PinnedGoal[];
  activeDateIso: string;
  viewMode: TimetableViewMode;
  sprintStartIso: string;
  weeklyReviewNotes: Record<string, string>;
  externalEditGoalId?: string | null;
  soundEnabled?: boolean;
  onExternalEditClosed?: () => void;
  onChangeViewMode: (mode: TimetableViewMode) => void;
  onToggleGoalDate: (goalId: string, isoDate: string) => void;
  onUpdateGoal: (
    goalId: string,
    patch: Partial<
      Pick<
        PinnedGoal,
        | 'title'
        | 'time'
        | 'durationMinutes'
        | 'goalTag'
        | 'recurrence'
        | 'customWeekdays'
        | 'phase'
        | 'pinned'
      >
    >,
  ) => void;
  onDeleteGoal: (goalId: string) => void;
  onOpenPinGoal: () => void;
  onChangeReviewNote: (noteKey: string, text: string) => void;
  onBlockedFutureDate?: (info: { goalTitle: string; dateIso: string }) => void;
  onTapSfx?: () => void;
}

export function TimetableSheet({
  pinnedGoals,
  activeDateIso,
  viewMode,
  sprintStartIso,
  weeklyReviewNotes,
  externalEditGoalId,
  soundEnabled = true,
  onExternalEditClosed,
  onChangeViewMode,
  onToggleGoalDate,
  onUpdateGoal,
  onDeleteGoal,
  onOpenPinGoal,
  onChangeReviewNote,
  onBlockedFutureDate,
  onTapSfx,
}: TimetableSheetProps) {
  const [monthYear, setMonthYear] = useState(() => {
    const d = parseDateIsoLocal(activeDateIso);
    return { year: d.getFullYear(), monthIndex: d.getMonth() };
  });
  const [listFilter, setListFilter] = useState<'active' | 'paused'>('active');
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('08:00');
  const [editDuration, setEditDuration] = useState(45);
  const [editTag, setEditTag] = useState('');
  const [editRecurrence, setEditRecurrence] = useState<TaskRecurrence>('daily');
  const [editCustomDays, setEditCustomDays] = useState<number[]>([1, 3, 5]);
  const [editPhase, setEditPhase] = useState<TaskPhase>('days_1_30');
  const [editError, setEditError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [recentlyIgnited, setRecentlyIgnited] = useState<Record<string, number>>({});
  const weekScrollRef = useRef<HTMLDivElement | null>(null);
  const monthScrollRef = useRef<HTMLDivElement | null>(null);
  const sprintScrollRef = useRef<HTMLDivElement | null>(null);

  // Gently center Today's coordinate column into view on narrow viewports
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const container =
        viewMode === 'weekly'
          ? weekScrollRef.current
          : viewMode === 'monthly'
            ? monthScrollRef.current
            : sprintScrollRef.current;
      if (!container || container.scrollWidth <= container.clientWidth + 4) return;
      const target = container.querySelector<HTMLElement>('[data-today-col="true"]');
      if (!target) return;
      const stickyHeaders = Array.from(
        container.querySelectorAll<HTMLElement>('thead th.sticky'),
      ).filter((el) => el.getBoundingClientRect().width > 0 && getComputedStyle(el).left !== 'auto');
      const stickyWidth = stickyHeaders.reduce((max, el) => {
        const right = el.getBoundingClientRect().right - container.getBoundingClientRect().left;
        return Math.max(max, right);
      }, window.innerWidth < 640 ? 148 : 230);
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const targetLeftInContent = targetRect.left - containerRect.left + container.scrollLeft;
      const visibleAfterSticky = Math.max(0, container.clientWidth - stickyWidth - targetRect.width);
      const idealLeft = targetLeftInContent - stickyWidth - visibleAfterSticky / 2;
      container.scrollTo({
        left: Math.max(0, idealLeft),
        behavior: 'instant' as ScrollBehavior,
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [viewMode, monthYear.year, monthYear.monthIndex, activeDateIso, listFilter]);

  const handleCubeClick = (goal: PinnedGoal, targetIso: string) => {
    if (isFutureDateIso(targetIso, activeDateIso)) {
      onBlockedFutureDate?.({ goalTitle: goal.title, dateIso: targetIso });
      return;
    }
    const wasChecked = isGoalCompletedOnDate(goal, targetIso);
    if (!wasChecked) {
      playCosmicNodeIgniteSfx(soundEnabled);
      const key = `${goal.id}:${targetIso}`;
      const stamp = Date.now();
      setRecentlyIgnited((prev) => ({ ...prev, [key]: stamp }));
      window.setTimeout(() => {
        setRecentlyIgnited((prev) => {
          if (prev[key] !== stamp) return prev;
          const next = { ...prev };
          delete next[key];
          return next;
        });
      }, 650);
    } else {
      playUncheckSfx(soundEnabled);
    }
    onToggleGoalDate(goal.id, targetIso);
  };

  const metrics = useMemo(
    () =>
      computeTimetableConsistency({
        goals: pinnedGoals,
        viewMode,
        activeDateIso,
        monthYear,
        sprintStartIso,
      }),
    [pinnedGoals, viewMode, activeDateIso, monthYear, sprintStartIso],
  );

  const weekColumns = useMemo(() => getWeekDateColumns(activeDateIso), [activeDateIso]);
  const monthColumns = useMemo(
    () => getMonthDateColumns(monthYear.year, monthYear.monthIndex, activeDateIso),
    [monthYear, activeDateIso],
  );
  const sprintWeeks = useMemo(
    () => getSprintWeekColumns(sprintStartIso, activeDateIso),
    [sprintStartIso, activeDateIso],
  );

  const currentSprintWeek =
    sprintWeeks.find((w) => w.isCurrentWeek) ?? sprintWeeks[0];
  const noteKey = `sprint-${sprintStartIso}-w${(currentSprintWeek?.weekIndex ?? 0) + 1}`;
  const reviewNoteText = weeklyReviewNotes[noteKey] ?? '';

  const activeGoals = useMemo(
    () => pinnedGoals.filter((g) => g.pinned),
    [pinnedGoals],
  );
  const pausedGoals = useMemo(
    () => pinnedGoals.filter((g) => !g.pinned),
    [pinnedGoals],
  );

  const openEditor = (goal: PinnedGoal) => {
    onTapSfx?.();
    setEditingGoalId(goal.id);
    setEditTitle(goal.title);
    setEditTime(goal.time);
    setEditDuration(goal.durationMinutes);
    setEditTag(goal.goalTag ?? '');
    setEditRecurrence(goal.recurrence);
    setEditCustomDays(goal.customWeekdays ?? [1, 3, 5]);
    setEditPhase(goal.phase);
    setEditError('');
    setConfirmDelete(false);
  };

  useEffect(() => {
    if (!externalEditGoalId) return;
    const match = pinnedGoals.find((g) => g.id === externalEditGoalId);
    if (match) {
      openEditor(match);
    }
    onExternalEditClosed?.();
  }, [externalEditGoalId]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeEditor = () => {
    setEditingGoalId(null);
    setConfirmDelete(false);
  };

  const handleSaveEdit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!editingGoalId) return;
    const cleaned = editTitle.trim();
    if (!cleaned) {
      setEditError('Enter a goal title.');
      return;
    }
    if (!isValidTime24(editTime)) {
      setEditError('Choose a valid time.');
      return;
    }
    onUpdateGoal(editingGoalId, {
      title: cleaned,
      time: editTime,
      durationMinutes: editDuration,
      goalTag: editTag.trim() || undefined,
      recurrence: editRecurrence,
      customWeekdays: editRecurrence === 'custom' ? editCustomDays : undefined,
      phase: editPhase,
    });
    closeEditor();
  };

  const handleStepMonth = (delta: number) => {
    playCosmicWarpSfx(soundEnabled);
    setMonthYear((prev) => {
      const nextDate = new Date(prev.year, prev.monthIndex + delta, 1, 12, 0, 0, 0);
      return { year: nextDate.getFullYear(), monthIndex: nextDate.getMonth() };
    });
  };

  const handleJumpToday = () => {
    playCosmicWarpSfx(soundEnabled);
    const d = parseDateIsoLocal(activeDateIso);
    setMonthYear({ year: d.getFullYear(), monthIndex: d.getMonth() });
  };

  const toggleCustomDay = (dow: number) => {
    setEditCustomDays((prev) =>
      prev.includes(dow)
        ? prev.length > 1
          ? prev.filter((d) => d !== dow)
          : prev
        : [...prev, dow],
    );
  };

  const editingGoal = editingGoalId
    ? pinnedGoals.find((g) => g.id === editingGoalId) ?? null
    : null;

  return (
    <div data-testid="timetable-sheet" className="flex flex-col gap-4">
      {/* 1. Ephemeris Telemetry Ribbon */}
      <section
        aria-label="Timetable consistency summary"
        data-testid="timetable-metrics-strip"
        className="star-map-board rounded-2xl px-4 sm:px-6 py-4 flex flex-col gap-3"
      >
        <div className="grid grid-cols-3 divide-x divide-[#14161A]/10 dark:divide-[#F4F1EA]/10">
          <div className="pr-3 sm:pr-6">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#6A6760] dark:text-[#9E988D] truncate">
              Alignment
              <span className="hidden sm:inline"> · {metrics.horizonLabel}</span>
            </p>
            <p
              data-testid="timetable-metric-adherence"
              className="font-mono text-[22px] sm:text-[26px] font-medium tabular-nums text-[#14161A] dark:text-[#F4F1EA] leading-tight mt-1"
            >
              {metrics.adherencePercent}
              <span className="text-[13px] text-[#8C6F34] dark:text-[#D6B97A] ml-0.5">%</span>
              <span className="text-[11.5px] font-normal text-[#6A6760] dark:text-[#8E8980] ml-2 hidden sm:inline">
                {metrics.completedCount}/{metrics.scheduledCount}
              </span>
            </p>
          </div>

          <div className="px-3 sm:px-6">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#6A6760] dark:text-[#9E988D] truncate">
              Active Streak
            </p>
            <p
              data-testid="timetable-metric-streak"
              className="font-mono text-[22px] sm:text-[26px] font-medium tabular-nums text-[#8C6F34] dark:text-[#E7CA89] leading-tight mt-1 inline-flex items-baseline gap-1"
            >
              <Flame className="w-4 h-4 shrink-0 self-center" aria-hidden="true" />
              <span>{metrics.activeStreak}</span>
              <span className="text-[12px] text-[#6A6760] dark:text-[#9E988D]">d</span>
            </p>
          </div>

          <div className="pl-3 sm:pl-6">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#6A6760] dark:text-[#9E988D] truncate">
              Today Lit
            </p>
            <p
              data-testid="timetable-metric-today"
              className="font-mono text-[22px] sm:text-[26px] font-medium tabular-nums text-[#14161A] dark:text-[#F4F1EA] leading-tight mt-1"
            >
              {metrics.pinnedTodayDone}/{metrics.pinnedTodayTotal}
              <span className="text-[11.5px] font-normal text-[#6A6760] dark:text-[#8E8980] ml-2 hidden sm:inline">
                {formatDurationCompact(metrics.scheduledMinutesToday)}
              </span>
            </p>
          </div>
        </div>

        {/* Hairline Champagne Luminosity Track */}
        <div
          className="w-full h-[3px] rounded-full bg-[#14161A]/10 dark:bg-[#F4F1EA]/10 overflow-hidden"
          role="progressbar"
          aria-valuenow={metrics.adherencePercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Timetable consistency progress"
        >
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${metrics.adherencePercent}%`,
              background:
                'linear-gradient(90deg, #9C7A39 0%, #D6B97A 55%, #F6E6BD 100%)',
              boxShadow: '0 0 12px rgba(214, 185, 122, 0.55)',
            }}
          />
        </div>
      </section>

      {/* 2. Star Mapping Board */}
      <section
        aria-label="Primary pinned timetable"
        className="star-map-board rounded-2xl overflow-clip"
      >
        {/* Minimalist Observatory Header */}
        <header className="px-4 sm:px-6 py-4 border-b border-[#14161A]/10 dark:border-[#D6B97A]/16 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <Compass
                className="w-4 h-4 text-[#8C6F34] dark:text-[#D6B97A] shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h1 className="font-display text-[21px] sm:text-[23px] leading-none font-medium tracking-tight text-[#14161A] dark:text-[#F4F1EA] whitespace-nowrap">
                  Star Mapping Board
                </h1>
              </div>
            </div>

            {pausedGoals.length > 0 && (
              <div
                role="tablist"
                aria-label="Filter goals"
                className="inline-flex p-0.5 rounded-lg bg-[#14161A]/5 dark:bg-[#F4F1EA]/6 border border-[#14161A]/10 dark:border-[#F4F1EA]/12 shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={listFilter === 'active'}
                  onClick={() => setListFilter('active')}
                  className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    listFilter === 'active'
                      ? 'bg-[#14161A] text-[#F4F1EA] dark:bg-[#F4F1EA] dark:text-[#090B0E]'
                      : 'text-[#5A5F68] dark:text-[#9E988D] hover:text-[#14161A] dark:hover:text-[#F4F1EA]'
                  }`}
                >
                  Active ({activeGoals.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="timetable-paused-tab"
                  aria-selected={listFilter === 'paused'}
                  onClick={() => setListFilter('paused')}
                  className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    listFilter === 'paused'
                      ? 'bg-[#14161A] text-[#F4F1EA] dark:bg-[#F4F1EA] dark:text-[#090B0E]'
                      : 'text-[#5A5F68] dark:text-[#9E988D] hover:text-[#14161A] dark:hover:text-[#F4F1EA]'
                  }`}
                >
                  Paused ({pausedGoals.length})
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-between lg:justify-end">
            {listFilter === 'active' && (
              <div
                role="tablist"
                aria-label="Timetable horizon switcher"
                className="inline-grid grid-cols-3 p-0.5 rounded-xl bg-[#14161A]/5 dark:bg-[#F4F1EA]/6 border border-[#14161A]/10 dark:border-[#D6B97A]/20 flex-1 min-w-[186px] sm:flex-none sm:min-w-[216px]"
              >
                {VIEW_TABS.map((tab) => {
                  const active = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      data-testid={`timetable-view-${tab.id}`}
                      aria-selected={active}
                      onClick={() => {
                        playCosmicWarpSfx(soundEnabled);
                        onChangeViewMode(tab.id);
                      }}
                      className={`min-h-[34px] px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-all duration-200 ${
                        active
                          ? 'bg-[#14161A] text-[#F4F1EA] dark:bg-[#D6B97A] dark:text-[#090B0E] shadow-xs'
                          : 'text-[#5A5F68] dark:text-[#A8A297] hover:text-[#14161A] dark:hover:text-[#F4F1EA]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0 ml-auto lg:ml-0">
              {listFilter === 'active' && viewMode === 'monthly' && (
                <>
                  <div className="inline-flex items-center rounded-xl bg-[#14161A]/5 dark:bg-[#F4F1EA]/6 border border-[#14161A]/10 dark:border-[#F4F1EA]/12 p-0.5">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => handleStepMonth(-1)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#2D3138] dark:text-[#DDD7CB] hover:bg-[#14161A]/8 dark:hover:bg-[#F4F1EA]/10 cursor-pointer transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span
                      data-testid="timetable-month-label"
                      className="font-mono text-[11.5px] font-medium text-[#14161A] dark:text-[#F4F1EA] px-2 tabular-nums whitespace-nowrap"
                    >
                      {formatMonthYearLabel(monthYear.year, monthYear.monthIndex)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => handleStepMonth(1)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#2D3138] dark:text-[#DDD7CB] hover:bg-[#14161A]/8 dark:hover:bg-[#F4F1EA]/10 cursor-pointer transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="min-h-[36px] px-3 rounded-xl border border-[#14161A]/14 dark:border-[#D6B97A]/28 text-[#14161A] dark:text-[#E7CA89] hover:bg-[#D6B97A]/12 text-[11.5px] font-semibold whitespace-nowrap cursor-pointer transition-colors"
                  >
                    Today
                  </button>
                </>
              )}

              <button
                type="button"
                data-testid="pin-goal-btn"
                onClick={() => {
                  onTapSfx?.();
                  onOpenPinGoal();
                }}
                className="cosmic-glow-btn min-h-[38px] px-4 rounded-xl bg-[#14161A] text-[#F4F1EA] dark:bg-[#F4F1EA] dark:text-[#090B0E] hover:bg-[#2A2F38] dark:hover:bg-[#E7CA89] text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Pin Goal</span>
              </button>
            </div>
          </div>
        </header>

        {/* Paused Goals View */}
        {listFilter === 'paused' ? (
          <div className="cosmic-horizon-warp divide-y divide-[#14161A]/10 dark:divide-[#F4F1EA]/10">
            {pausedGoals.length === 0 ? (
              <p className="py-12 px-6 text-center text-[13px] text-[#6A6760] dark:text-[#9E988D]">
                No paused coordinates right now.
              </p>
            ) : (
              pausedGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => openEditor(goal)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-[14px] font-medium text-[#14161A] dark:text-[#F4F1EA] truncate">
                      {goal.title}
                    </p>
                    <p className="font-mono text-[11px] text-[#6A6760] dark:text-[#9E988D] tabular-nums mt-0.5">
                      {formatTime12h(goal.time)} · {formatDurationCompact(goal.durationMinutes)} · {getRecurrenceLabel(goal.recurrence)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateGoal(goal.id, { pinned: true });
                      if (pausedGoals.length === 1) setListFilter('active');
                    }}
                    className="min-h-[36px] px-3.5 rounded-xl border border-[#14161A]/14 dark:border-[#D6B97A]/32 text-[#14161A] dark:text-[#E7CA89] hover:bg-[#D6B97A]/12 text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                </div>
              ))
            )}
          </div>
        ) : activeGoals.length === 0 ? (
          <div className="cosmic-horizon-warp py-16 px-6 text-center flex flex-col items-center gap-3.5">
            <div className="w-12 h-12 rounded-full border border-[#D6B97A]/40 bg-[#D6B97A]/10 flex items-center justify-center">
              <StarGlyph className="w-5 h-5 text-[#8C6F34] dark:text-[#E7CA89]" />
            </div>
            <div>
              <p className="font-display text-[24px] font-medium text-[#14161A] dark:text-[#F4F1EA]">
                Chart your first star
              </p>
              <p className="text-[13.5px] text-[#5A5F68] dark:text-[#A49E93] mt-1 max-w-[380px]">
                Pinned goals form your daily constellation. Complete nodes each day to light your track and unlock orbiting planets.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPinGoal}
              className="cosmic-glow-btn min-h-[42px] px-5 rounded-xl bg-[#14161A] text-[#F4F1EA] dark:bg-[#F4F1EA] dark:text-[#090B0E] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Pin First Goal</span>
            </button>
          </div>
        ) : (
          <>
            {/* WEEK CONSTELLATION VIEW */}
            {viewMode === 'weekly' && (
              <div key="horizon-weekly" className="cosmic-horizon-warp">
                <p className="sm:hidden px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6A6760] dark:text-[#9E988D] border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8 flex items-center justify-between">
                  <span>Tap goal to edit</span>
                  <span>Swipe days →</span>
                </p>
                <div
                  ref={weekScrollRef}
                  className="overflow-x-auto overscroll-x-contain"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <table className="w-full border-separate border-spacing-0 text-left min-w-[610px] sm:min-w-[680px]">
                    <thead>
                      <tr className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6A6760] dark:text-[#9E988D]">
                        <th className="hidden sm:table-cell sm:sticky sm:left-0 z-30 star-map-sticky border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-3 pl-6 pr-2 w-[96px]">
                          Epoch
                        </th>
                        <th className="sticky left-0 sm:left-[96px] z-30 star-map-sticky border-b border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-3 pl-4 pr-2 sm:px-3 w-[150px] min-w-[150px] max-w-[156px] sm:w-auto sm:min-w-[232px] sm:max-w-none">
                          Constellation
                        </th>
                        {weekColumns.map((col) => (
                          <th
                            key={col.iso}
                            data-today-col={col.isToday ? 'true' : undefined}
                            className={`border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 px-1 text-center w-[58px] min-w-[58px] ${
                              col.isToday
                                ? 'bg-[#D6B97A]/14 dark:bg-[#D6B97A]/10 text-[#8C6F34] dark:text-[#E7CA89]'
                                : col.isWeekend
                                  ? 'bg-[#14161A]/[0.02] dark:bg-white/[0.015]'
                                  : ''
                            }`}
                          >
                            <div className="flex flex-col items-center leading-tight">
                              <span>{col.isToday ? 'Today' : col.dayShort}</span>
                              <span className="font-mono text-[11.5px] font-medium tabular-nums mt-0.5">
                                {col.dayNum}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-3 pl-2 pr-5 sm:pr-6 text-right w-[90px] min-w-[90px]">
                          Ratio
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGoals.map((goal, idx) => {
                        const weekly = getGoalWeeklyScore(goal, activeDateIso);
                        const doneToday = isGoalCompletedOnDate(goal, activeDateIso);
                        const rowBorder =
                          idx < activeGoals.length - 1
                            ? 'border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            data-testid={`timetable-row-${goal.id}`}
                            className="group hover:bg-[#D6B97A]/[0.05] dark:hover:bg-[#D6B97A]/[0.04] transition-colors"
                          >
                            <td className={`hidden sm:table-cell sm:sticky sm:left-0 z-20 star-map-sticky ${rowBorder} py-3.5 pl-6 pr-2 font-mono text-[11.5px] tabular-nums text-[#6A6760] dark:text-[#D6B97A] whitespace-nowrap align-middle`}>
                              {formatTime12h(goal.time)}
                            </td>

                            <td className={`sticky left-0 sm:left-[96px] z-20 star-map-sticky ${rowBorder} border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 pl-4 pr-2 sm:px-3 w-[150px] min-w-[150px] max-w-[156px] sm:w-auto sm:min-w-[232px] sm:max-w-none align-middle`}>
                              <button
                                type="button"
                                data-testid={`timetable-edit-goal-${goal.id}`}
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[44px] flex items-center justify-between gap-2 text-left rounded-lg px-1.5 -mx-1.5 hover:bg-[#14161A]/[0.04] dark:hover:bg-[#F4F1EA]/[0.05] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B97A]"
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`text-[13.5px] sm:text-[14px] font-medium leading-snug line-clamp-2 sm:truncate ${
                                      doneToday
                                        ? 'text-[#7A766E] dark:text-[#8E8980] line-through decoration-[#D6B97A]/60'
                                        : 'text-[#14161A] dark:text-[#F4F1EA]'
                                    }`}
                                  >
                                    {goal.title}
                                  </p>
                                  <p className="font-mono text-[10.5px] text-[#6A6760] dark:text-[#8E8980] tabular-nums truncate mt-0.5">
                                    <span className="sm:hidden text-[#8C6F34] dark:text-[#D6B97A]">
                                      {formatTime12h(goal.time)} ·{' '}
                                    </span>
                                    {formatDurationCompact(goal.durationMinutes)}
                                    <span className="hidden sm:inline">
                                      {' '}· {getRecurrenceLabel(goal.recurrence)}
                                      {goal.goalTag ? ` · ${goal.goalTag}` : ''}
                                    </span>
                                  </p>
                                </div>
                                <Edit3
                                  className="hidden sm:block w-3.5 h-3.5 text-[#8E8980] opacity-40 group-hover:opacity-100 shrink-0 transition-opacity"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>

                            {/* Star Node Coordinate Track */}
                            {weekColumns.map((col, colIdx) => {
                              const scheduled = isGoalScheduledOnDate(
                                goal,
                                col.iso,
                                activeDateIso,
                              );
                              const checked = isGoalCompletedOnDate(goal, col.iso);
                              const isFuture = isFutureDateIso(col.iso, activeDateIso);
                              const igniteKey = `${goal.id}:${col.iso}`;
                              const justLit = Boolean(recentlyIgnited[igniteKey]);
                              const prevChecked =
                                colIdx > 0 && isGoalCompletedOnDate(goal, weekColumns[colIdx - 1].iso);
                              const nextChecked =
                                colIdx < weekColumns.length - 1 &&
                                isGoalCompletedOnDate(goal, weekColumns[colIdx + 1].iso);

                              return (
                                <td
                                  key={col.iso}
                                  className={`${rowBorder} relative py-2 px-1 text-center align-middle ${
                                    col.isToday
                                      ? 'bg-[#D6B97A]/[0.09] dark:bg-[#D6B97A]/[0.06]'
                                      : col.isWeekend
                                        ? 'bg-[#14161A]/[0.02] dark:bg-white/[0.012]'
                                        : ''
                                  }`}
                                >
                                  {/* Constellation Axis Connector Lines */}
                                  {colIdx > 0 && (
                                    <span
                                      aria-hidden="true"
                                      className={`pointer-events-none absolute top-1/2 left-0 w-1/2 h-[1.5px] -translate-y-1/2 transition-colors duration-300 ${
                                        checked && prevChecked
                                          ? 'bg-[#D6B97A]/80'
                                          : 'bg-[#14161A]/8 dark:bg-[#F4F1EA]/8'
                                      }`}
                                    />
                                  )}
                                  {colIdx < weekColumns.length - 1 && (
                                    <span
                                      aria-hidden="true"
                                      className={`pointer-events-none absolute top-1/2 right-0 w-1/2 h-[1.5px] -translate-y-1/2 transition-colors duration-300 ${
                                        checked && nextChecked
                                          ? 'bg-[#D6B97A]/80'
                                          : 'bg-[#14161A]/8 dark:bg-[#F4F1EA]/8'
                                      }`}
                                    />
                                  )}

                                  <button
                                    type="button"
                                    data-testid={
                                      col.isToday
                                        ? `timetable-today-check-${goal.id}`
                                        : `cube-${goal.id}-${col.iso}`
                                    }
                                    aria-label={`${goal.title}, ${col.isToday ? 'Today' : `${col.dayShort} ${col.dayNum}`}: ${isFuture ? 'upcoming (locked until that day)' : checked ? 'completed' : scheduled ? 'open' : 'rest day'}`}
                                    aria-pressed={checked}
                                    onClick={() => handleCubeClick(goal, col.iso)}
                                    className="relative z-10 w-11 h-11 sm:w-10 sm:h-10 mx-auto inline-flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B97A]"
                                  >
                                    {col.isToday && !checked && (
                                      <span
                                        aria-hidden="true"
                                        className="cosmic-reticle-pulse absolute w-8 h-8 rounded-full border border-[#D6B97A]/55"
                                      />
                                    )}
                                    {justLit && (
                                      <span
                                        aria-hidden="true"
                                        className="cosmic-halo-expand absolute w-7 h-7 rounded-full border border-[#E7CA89]"
                                      />
                                    )}
                                    <span
                                      className={`relative rounded-full inline-flex items-center justify-center transition-all duration-200 ${
                                        col.isToday ? 'w-7 h-7' : 'w-6 h-6'
                                      } ${
                                        checked
                                          ? `star-map-node-done text-[#090B0E] dark:text-[#090B0E] ${justLit ? 'cosmic-star-ignite' : ''}`
                                          : col.isToday
                                            ? 'bg-[#FFFFFF] dark:bg-[#0E1117] border-[1.5px] border-[#8C6F34] dark:border-[#D6B97A]'
                                            : isFuture
                                              ? 'bg-transparent border border-dashed border-[#14161A]/20 dark:border-[#F4F1EA]/18 opacity-60'
                                              : scheduled
                                                ? 'bg-[#FFFFFF]/80 dark:bg-[#0E1117] border border-[#14161A]/28 dark:border-[#D6B97A]/34 hover:border-[#8C6F34] dark:hover:border-[#E7CA89] hover:scale-110'
                                                : 'bg-transparent border border-dashed border-[#14161A]/14 dark:border-[#F4F1EA]/12'
                                      }`}
                                    >
                                      {checked ? (
                                        <StarGlyph className="w-3 h-3 text-[#F4F1EA] dark:text-[#090B0E]" />
                                      ) : col.isToday ? (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#8C6F34] dark:bg-[#D6B97A]" />
                                      ) : scheduled && !isFuture ? (
                                        <span className="w-1 h-1 rounded-full bg-[#14161A]/28 dark:bg-[#F4F1EA]/30" />
                                      ) : null}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`${rowBorder} py-2.5 pl-2 pr-5 sm:pr-6 text-right font-mono tabular-nums whitespace-nowrap align-middle`}>
                              <span className="text-[13px] font-medium text-[#14161A] dark:text-[#F4F1EA]">
                                {weekly.done}/{weekly.total}
                              </span>
                              <span className="block text-[10.5px] text-[#8C6F34] dark:text-[#D6B97A]">
                                {weekly.streak > 0 ? `${weekly.streak}d streak` : '—'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* MONTH STAR CHART */}
            {viewMode === 'monthly' && (
              <div key="horizon-monthly" className="cosmic-horizon-warp">
                <p className="sm:hidden px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6A6760] dark:text-[#9E988D] border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8 flex items-center justify-between">
                  <span>Tap goal to edit</span>
                  <span>Swipe dates →</span>
                </p>
                <div
                  ref={monthScrollRef}
                  className="overflow-x-auto overscroll-x-contain"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <table className="w-full border-separate border-spacing-0 text-left">
                    <thead>
                      <tr className="font-mono text-[10px] text-[#6A6760] dark:text-[#9E988D]">
                        <th className="sticky left-0 z-30 star-map-sticky border-b border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 pl-4 pr-2 w-[144px] min-w-[144px] max-w-[150px] sm:w-auto sm:min-w-[214px] sm:max-w-none uppercase tracking-[0.14em]">
                          Constellation
                        </th>
                        {monthColumns.map((col) => (
                          <th
                            key={col.iso}
                            data-today-col={col.isToday ? 'true' : undefined}
                            className={`border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 px-0.5 text-center min-w-[30px] sm:min-w-[28px] ${
                              col.isToday
                                ? 'bg-[#D6B97A]/14 dark:bg-[#D6B97A]/12 text-[#8C6F34] dark:text-[#E7CA89]'
                                : col.isWeekend
                                  ? 'bg-[#14161A]/[0.025] dark:bg-white/[0.015]'
                                  : ''
                            }`}
                          >
                            <div className="flex flex-col items-center leading-none">
                              <span className="font-mono text-[10.5px] font-medium tabular-nums">
                                {col.dayNumber}
                              </span>
                              <span className="text-[9px] opacity-70 mt-0.5">
                                {col.weekdayInitial}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="sm:sticky sm:right-0 sm:z-30 star-map-sticky border-b border-l border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 pl-2 pr-4 text-right min-w-[74px] uppercase tracking-[0.1em]">
                          Done
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGoals.map((goal, idx) => {
                        let totalScheduled = 0;
                        let totalDone = 0;
                        for (const col of monthColumns) {
                          if (isGoalScheduledOnDate(goal, col.iso, activeDateIso)) {
                            totalScheduled += 1;
                            if (isGoalCompletedOnDate(goal, col.iso)) totalDone += 1;
                          }
                        }
                        const pct =
                          totalScheduled === 0
                            ? 0
                            : Math.round((totalDone / totalScheduled) * 100);
                        const rowBorder =
                          idx < activeGoals.length - 1
                            ? 'border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            className="group hover:bg-[#D6B97A]/[0.045] dark:hover:bg-[#D6B97A]/[0.035] transition-colors"
                          >
                            <td className={`sticky left-0 z-20 star-map-sticky ${rowBorder} border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-1.5 pl-4 pr-2 w-[144px] min-w-[144px] max-w-[150px] sm:w-auto sm:min-w-[214px] sm:max-w-none align-middle`}>
                              <button
                                type="button"
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[38px] text-left rounded-md px-1 -mx-1 hover:bg-[#14161A]/[0.04] dark:hover:bg-[#F4F1EA]/[0.05] cursor-pointer flex items-center justify-between gap-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-[12.5px] font-medium text-[#14161A] dark:text-[#F4F1EA] truncate">
                                    {goal.title}
                                  </p>
                                  <p className="font-mono text-[10px] text-[#6A6760] dark:text-[#8E8980] tabular-nums truncate">
                                    {goal.time} · {formatDurationCompact(goal.durationMinutes)}
                                  </p>
                                </div>
                                <Edit3
                                  className="hidden sm:block w-3 h-3 text-[#8E8980] opacity-40 group-hover:opacity-100 shrink-0"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>

                            {monthColumns.map((col) => {
                              const scheduled = isGoalScheduledOnDate(
                                goal,
                                col.iso,
                                activeDateIso,
                              );
                              const checked = isGoalCompletedOnDate(goal, col.iso);
                              const isFuture = isFutureDateIso(col.iso, activeDateIso);
                              const igniteKey = `${goal.id}:${col.iso}`;
                              const justLit = Boolean(recentlyIgnited[igniteKey]);
                              return (
                                <td
                                  key={col.iso}
                                  className={`${rowBorder} p-0.5 text-center align-middle ${
                                    col.isToday
                                      ? 'bg-[#D6B97A]/[0.1] dark:bg-[#D6B97A]/[0.07]'
                                      : col.isWeekend
                                        ? 'bg-[#14161A]/[0.02] dark:bg-white/[0.012]'
                                        : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    data-testid={`month-cube-${goal.id}-${col.iso}`}
                                    aria-label={`${goal.title}, day ${col.dayNumber}: ${isFuture ? 'upcoming (locked)' : checked ? 'completed' : 'open'}`}
                                    aria-pressed={checked}
                                    onClick={() => handleCubeClick(goal, col.iso)}
                                    className="w-7 h-7 sm:w-6 sm:h-6 min-w-[26px] min-h-[26px] sm:min-w-[24px] sm:min-h-[24px] mx-auto inline-flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B97A]"
                                  >
                                    <span
                                      className={`w-[16px] h-[16px] sm:w-[15px] sm:h-[15px] rounded-full inline-flex items-center justify-center transition-all duration-150 ${
                                        checked
                                          ? `star-map-node-done ${justLit ? 'cosmic-star-ignite' : ''}`
                                          : col.isToday
                                            ? 'bg-transparent border-[1.5px] border-[#8C6F34] dark:border-[#D6B97A]'
                                            : isFuture
                                              ? 'bg-transparent border border-dashed border-[#14161A]/18 dark:border-[#F4F1EA]/16 opacity-55'
                                              : scheduled
                                                ? 'bg-transparent border border-[#14161A]/24 dark:border-[#D6B97A]/28 hover:border-[#8C6F34] dark:hover:border-[#E7CA89]'
                                                : 'bg-transparent border border-dashed border-[#14161A]/12 dark:border-[#F4F1EA]/10'
                                      }`}
                                    >
                                      {checked && (
                                        <span className="w-[4.5px] h-[4.5px] rounded-full bg-[#F4F1EA] dark:bg-[#090B0E]" />
                                      )}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`sm:sticky sm:right-0 sm:z-20 star-map-sticky ${rowBorder} border-l border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 pl-2 pr-4 text-right font-mono tabular-nums whitespace-nowrap align-middle`}>
                              <span className="text-[11.5px] font-medium text-[#14161A] dark:text-[#F4F1EA]">
                                {totalDone}/{totalScheduled}
                              </span>
                              <span className="block text-[10px] text-[#8C6F34] dark:text-[#D6B97A]">
                                {pct}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 90-DAY ORBITAL SPRINT */}
            {viewMode === 'ninety' && (
              <div key="horizon-ninety" className="cosmic-horizon-warp flex flex-col">
                <p className="sm:hidden px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6A6760] dark:text-[#9E988D] border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8 flex items-center justify-between">
                  <span>Tap goal to edit</span>
                  <span>Swipe weeks →</span>
                </p>
                <div
                  ref={sprintScrollRef}
                  className="overflow-x-auto overscroll-x-contain"
                  style={{ WebkitOverflowScrolling: 'touch' }}
                >
                  <table className="w-full border-separate border-spacing-0 text-left min-w-[680px]">
                    <thead>
                      <tr className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#6A6760] dark:text-[#9E988D]">
                        <th className="sticky left-0 z-30 star-map-sticky border-b border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 pl-4 sm:pl-6 pr-2 w-[148px] min-w-[148px] max-w-[154px] sm:w-auto sm:min-w-[206px] sm:max-w-none">
                          90-Day Arc
                        </th>
                        {SPRINT_PHASES.map((phase) => (
                          <th
                            key={phase.key}
                            colSpan={4}
                            className="border-b border-r last:border-r-0 border-[#14161A]/8 dark:border-[#F4F1EA]/8 py-2.5 px-2 text-center"
                          >
                            <span className="font-display normal-case tracking-normal text-[13.5px] font-medium text-[#14161A] dark:text-[#F4F1EA]">
                              {phase.label}
                            </span>
                          </th>
                        ))}
                        <th className="border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2.5 pl-2 pr-5 sm:pr-6 text-right">
                          %
                        </th>
                      </tr>
                      <tr className="font-mono text-[9.5px] text-[#6A6760] dark:text-[#9E988D]">
                        <th className="sticky left-0 z-30 star-map-sticky border-b border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 pl-4 sm:pl-6 pr-2 w-[148px] min-w-[148px] max-w-[154px] sm:w-auto sm:min-w-[206px] sm:max-w-none uppercase tracking-[0.14em]">
                          Constellation
                        </th>
                        {sprintWeeks.map((week) => (
                          <th
                            key={week.weekIndex}
                            data-today-col={week.isCurrentWeek ? 'true' : undefined}
                            className={`border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 px-1 text-center w-[46px] min-w-[46px] ${
                              week.isCurrentWeek
                                ? 'bg-[#D6B97A]/14 dark:bg-[#D6B97A]/10 text-[#8C6F34] dark:text-[#E7CA89]'
                                : ''
                            }`}
                          >
                            <div>{week.label}</div>
                            <div className="text-[8.5px] opacity-65 mt-0.5">
                              {week.dateRangeLabel}
                            </div>
                          </th>
                        ))}
                        <th className="border-b border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 pl-2 pr-5 sm:pr-6 text-right w-[68px] uppercase tracking-[0.1em]">
                          Arc
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGoals.map((goal, idx) => {
                        let sprintDone = 0;
                        let sprintScheduled = 0;
                        const weekStates = sprintWeeks.map((week) => {
                          let wDone = 0;
                          let wSched = 0;
                          for (const iso of week.dateIsos) {
                            if (isGoalScheduledOnDate(goal, iso, activeDateIso)) {
                              wSched += 1;
                              sprintScheduled += 1;
                              if (isGoalCompletedOnDate(goal, iso)) {
                                wDone += 1;
                                sprintDone += 1;
                              }
                            }
                          }
                          return { week, wDone, wSched };
                        });
                        const pct =
                          sprintScheduled === 0
                            ? 0
                            : Math.round((sprintDone / sprintScheduled) * 100);
                        const rowBorder =
                          idx < activeGoals.length - 1
                            ? 'border-b border-[#14161A]/8 dark:border-[#F4F1EA]/8'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            className="group hover:bg-[#D6B97A]/[0.045] dark:hover:bg-[#D6B97A]/[0.035] transition-colors"
                          >
                            <td className={`sticky left-0 z-20 star-map-sticky ${rowBorder} border-r border-[#14161A]/10 dark:border-[#F4F1EA]/10 py-2 pl-4 sm:pl-6 pr-2 w-[148px] min-w-[148px] max-w-[154px] sm:w-auto sm:min-w-[206px] sm:max-w-none align-middle`}>
                              <button
                                type="button"
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[38px] text-left rounded-md px-1 -mx-1 hover:bg-[#14161A]/[0.04] dark:hover:bg-[#F4F1EA]/[0.05] cursor-pointer flex items-center justify-between gap-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-[12.5px] sm:text-[13px] font-medium text-[#14161A] dark:text-[#F4F1EA] truncate">
                                    {goal.title}
                                  </p>
                                  <p className="font-mono text-[10px] text-[#6A6760] dark:text-[#8E8980] tabular-nums truncate">
                                    {formatTime12h(goal.time)} · {getPhaseLabel(goal.phase)}
                                  </p>
                                </div>
                                <Edit3
                                  className="hidden sm:block w-3.5 h-3.5 text-[#8E8980] opacity-40 group-hover:opacity-100 shrink-0"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>

                            {weekStates.map(({ week, wDone, wSched }, wIdx) => {
                              const ratio = wSched === 0 ? 0 : wDone / wSched;
                              const isStrong = ratio >= 0.7;
                              const isPartial = wDone > 0 && !isStrong;
                              const isFutureWeek = isFutureDateIso(
                                week.primaryDateIso,
                                activeDateIso,
                              );
                              return (
                                <td
                                  key={week.weekIndex}
                                  className={`${rowBorder} relative py-2 px-1 text-center align-middle ${
                                    week.isCurrentWeek
                                      ? 'bg-[#D6B97A]/[0.09] dark:bg-[#D6B97A]/[0.06]'
                                      : ''
                                  }`}
                                >
                                  {wIdx > 0 && (
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute top-1/2 left-0 right-0 h-px -translate-y-1/2 bg-[#14161A]/8 dark:bg-[#F4F1EA]/8"
                                    />
                                  )}
                                  <button
                                    type="button"
                                    aria-label={`${goal.title}, ${week.label}: ${isFutureWeek ? 'upcoming week (locked)' : `${wDone} of ${wSched} days`}`}
                                    onClick={() => handleCubeClick(goal, week.primaryDateIso)}
                                    title={`${week.label}: ${wDone}/${wSched} days completed`}
                                    className="relative z-10 w-9 h-9 sm:w-8 sm:h-8 mx-auto inline-flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D6B97A]"
                                  >
                                    <span
                                      className={`w-6 h-6 rounded-full inline-flex items-center justify-center font-mono text-[9.5px] font-semibold transition-all ${
                                        isStrong
                                          ? 'star-map-node-done text-[#F4F1EA] dark:text-[#090B0E]'
                                          : isPartial
                                            ? 'bg-[#D6B97A]/20 border border-[#D6B97A]/60 text-[#8C6F34] dark:text-[#E7CA89]'
                                            : week.isCurrentWeek
                                              ? 'bg-[#FFFFFF] dark:bg-[#0E1117] border-[1.5px] border-[#8C6F34] dark:border-[#D6B97A]'
                                              : isFutureWeek
                                                ? 'bg-transparent border border-dashed border-[#14161A]/18 dark:border-[#F4F1EA]/16 opacity-55'
                                                : 'bg-[#FFFFFF]/70 dark:bg-[#0E1117] border border-[#14161A]/24 dark:border-[#D6B97A]/26'
                                      }`}
                                    >
                                      {isStrong ? (
                                        <StarGlyph className="w-2.5 h-2.5 text-[#F4F1EA] dark:text-[#090B0E]" />
                                      ) : isPartial ? (
                                        wDone
                                      ) : null}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`${rowBorder} py-2.5 pl-2 pr-5 sm:pr-6 text-right font-mono tabular-nums align-middle`}>
                              <span className="text-[12px] font-medium text-[#8C6F34] dark:text-[#E7CA89]">
                                {pct}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Phase Progress Hairlines */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 px-4 sm:px-6 py-4 border-t border-[#14161A]/10 dark:border-[#F4F1EA]/10">
                  {SPRINT_PHASES.map((phase) => {
                    const phaseWeekIsos = sprintWeeks
                      .filter((w) => phase.weekIndices.includes(w.weekIndex))
                      .flatMap((w) => w.dateIsos);
                    let sched = 0;
                    let done = 0;
                    for (const goal of activeGoals) {
                      for (const iso of phaseWeekIsos) {
                        if (isGoalScheduledOnDate(goal, iso, activeDateIso)) {
                          sched += 1;
                          if (isGoalCompletedOnDate(goal, iso)) done += 1;
                        }
                      }
                    }
                    const pPct = sched === 0 ? 0 : Math.round((done / sched) * 100);
                    return (
                      <div key={phase.key} className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between font-mono text-[10.5px]">
                          <span className="text-[#14161A] dark:text-[#E4DFD5] uppercase tracking-[0.12em]">
                            {phase.weekRange}
                          </span>
                          <span className="text-[#8C6F34] dark:text-[#D6B97A] tabular-nums">
                            {pPct}%
                          </span>
                        </div>
                        <div className="h-[2.5px] rounded-full bg-[#14161A]/10 dark:bg-[#F4F1EA]/10 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width] duration-500"
                            style={{
                              width: `${pPct}%`,
                              background: 'linear-gradient(90deg, #9C7A39 0%, #E7CA89 100%)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Weekly Reflection Log */}
            {(viewMode === 'weekly' || viewMode === 'ninety') && (
              <div className="px-4 sm:px-6 py-4 border-t border-[#14161A]/10 dark:border-[#F4F1EA]/10 flex flex-col gap-2">
                <label
                  htmlFor="weekly-friction-note"
                  className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#6A6760] dark:text-[#9E988D]"
                >
                  Observatory Log · {currentSprintWeek?.label ?? 'W1'}
                </label>
                <textarea
                  id="weekly-friction-note"
                  data-testid="timetable-friction-note"
                  rows={2}
                  value={reviewNoteText}
                  onChange={(e) => onChangeReviewNote(noteKey, e.target.value)}
                  placeholder="Note what kept your orbit steady this week—or one tiny adjustment for next week."
                  className="w-full rounded-xl px-3.5 py-2.5 text-[13px] resize-none bg-[#14161A]/[0.03] dark:bg-[#090B0E]/75 border border-[#14161A]/12 dark:border-[#F4F1EA]/12 text-[#14161A] dark:text-[#F4F1EA] placeholder:text-[#8E8980] focus:outline-none focus:border-[#D6B97A]/70 focus:ring-2 focus:ring-[#D6B97A]/20"
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. Goal Editor Drawer */}
      <OverlaySheet
        open={Boolean(editingGoal)}
        title="Edit Pinned Goal"
        subtitle="Changes sync directly to your Pinned Routine shelf"
        onClose={closeEditor}
        headerActions={
          editingGoal ? (
            <>
              <button
                type="button"
                data-testid="goal-drawer-pause-btn"
                onClick={() => {
                  onUpdateGoal(editingGoal.id, { pinned: !editingGoal.pinned });
                  closeEditor();
                }}
                aria-label={editingGoal.pinned ? 'Pause goal' : 'Resume goal'}
                title={editingGoal.pinned ? 'Pause goal' : 'Resume goal'}
                className="w-10 h-10 rounded-xl bg-[#E5EFE8] dark:bg-[#4FA975]/16 border border-[#1D4A2E]/25 dark:border-[#4FA975]/34 text-[#1D4A2E] dark:text-[#6BC590] hover:bg-[#D5E6DC] dark:hover:bg-[#4FA975]/26 inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                {editingGoal.pinned ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                data-testid="goal-drawer-delete-btn"
                onClick={() => setConfirmDelete((prev) => !prev)}
                aria-label={`Delete ${editingGoal.title}`}
                title="Delete goal"
                className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center cursor-pointer transition-colors ${
                  confirmDelete
                    ? 'bg-[#C4553E] border-[#A03B25] text-white'
                    : 'bg-[#FFF5F2] border-[#C4553E]/25 text-[#A63A2B] hover:bg-[#F8E4DE] dark:bg-[#E07A67]/14 dark:border-[#E07A67]/32 dark:text-[#F09A89] dark:hover:bg-[#E07A67]/24'
                }`}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : undefined
        }
        headerBanner={
          confirmDelete && editingGoal ? (
            <div
              role="alertdialog"
              aria-label={`Confirm deleting ${editingGoal.title}`}
              data-testid="goal-drawer-delete-confirm"
              className="px-4 sm:px-5 py-3 bg-[#FFF5F2] dark:bg-[#3A1E1A] border-b border-[#C4553E]/25 dark:border-[#E07A67]/30 flex flex-wrap items-center justify-between gap-2"
            >
              <p className="text-[12.5px] text-[#1C261F] dark:text-[#F4ECE0] min-w-0">
                Remove <strong className="font-semibold">&ldquo;{editingGoal.title}&rdquo;</strong> and its star history?
              </p>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="goal-drawer-confirm-delete-btn"
                  onClick={() => {
                    onDeleteGoal(editingGoal.id);
                    closeEditor();
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#C4553E] hover:bg-[#A03B25] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#282019] border border-[#BFAD85]/50 dark:border-[#D9B568]/24 text-[#1C261F] dark:text-[#F4ECE0] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : undefined
        }
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeEditor}
              className="library-blue-btn min-h-[46px] px-4 rounded-xl text-[13.5px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="goal-editor-form"
              data-testid="goal-drawer-save-btn"
              className="library-dark-btn flex-1 min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer whitespace-nowrap"
            >
              Save Changes
            </button>
          </div>
        }
      >
        {editingGoal && (
          <form
            id="goal-editor-form"
            onSubmit={handleSaveEdit}
            className="flex flex-col gap-4"
            noValidate
          >
            <div>
              <label htmlFor="edit-goal-title" className="catalog-kicker block mb-1.5">
                Goal Title
              </label>
              <input
                id="edit-goal-title"
                type="text"
                value={editTitle}
                onChange={(e) => {
                  setEditTitle(e.target.value);
                  if (editError) setEditError('');
                }}
                className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px]"
              />
              {editError && (
                <p role="alert" className="text-[12px] text-[#A63A2B] dark:text-[#E07A67] mt-1">
                  {editError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-goal-time" className="catalog-kicker block mb-1.5">
                  Time
                </label>
                <input
                  id="edit-goal-time"
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="themed-input w-full min-h-[44px] px-3 rounded-xl font-mono text-[13.5px]"
                />
              </div>

              <div>
                <label htmlFor="edit-goal-tag" className="catalog-kicker block mb-1.5">
                  Short Tag
                </label>
                <input
                  id="edit-goal-tag"
                  type="text"
                  value={editTag}
                  onChange={(e) => setEditTag(e.target.value)}
                  placeholder="e.g. Core Skill"
                  className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                />
              </div>
            </div>

            <div>
              <span className="catalog-kicker block mb-1.5">Duration</span>
              <div className="grid grid-cols-6 gap-1.5">
                {DURATION_PRESETS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={editDuration === mins}
                    onClick={() => setEditDuration(mins)}
                    className={`min-h-[40px] rounded-xl text-[12px] font-mono font-semibold tabular-nums cursor-pointer transition-colors ${
                      editDuration === mins
                        ? 'library-blue-btn-active'
                        : 'bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]'
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-goal-recurrence" className="catalog-kicker block mb-1.5">
                  Repeat
                </label>
                <select
                  id="edit-goal-recurrence"
                  value={editRecurrence}
                  onChange={(e) => setEditRecurrence(e.target.value as TaskRecurrence)}
                  className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                >
                  {RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="edit-goal-phase" className="catalog-kicker block mb-1.5">
                  90-Day Phase
                </label>
                <select
                  id="edit-goal-phase"
                  value={editPhase}
                  onChange={(e) => setEditPhase(e.target.value as TaskPhase)}
                  className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                >
                  {PHASE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editRecurrence === 'custom' && (
              <div className="flex items-center justify-between gap-1.5">
                {WEEKDAY_BUTTONS.map((day) => {
                  const active = editCustomDays.includes(day.dow);
                  return (
                    <button
                      key={day.dow}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCustomDay(day.dow)}
                      className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                        active
                          ? 'library-blue-btn-active'
                          : 'bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#5C5044] dark:text-[#C2B49F]'
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            )}
          </form>
        )}
      </OverlaySheet>
    </div>
  );
}
