import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Flame,
  Pause,
  Pin,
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

interface TimetableSheetProps {
  pinnedGoals: PinnedGoal[];
  activeDateIso: string;
  viewMode: TimetableViewMode;
  sprintStartIso: string;
  weeklyReviewNotes: Record<string, string>;
  externalEditGoalId?: string | null;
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
  const weekScrollRef = useRef<HTMLDivElement | null>(null);
  const monthScrollRef = useRef<HTMLDivElement | null>(null);
  const sprintScrollRef = useRef<HTMLDivElement | null>(null);

  // Gently center Today's column into the visible horizontal window on mobile without moving page scroll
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
    onTapSfx?.();
    setMonthYear((prev) => {
      const nextDate = new Date(prev.year, prev.monthIndex + delta, 1, 12, 0, 0, 0);
      return { year: nextDate.getFullYear(), monthIndex: nextDate.getMonth() };
    });
  };

  const handleJumpToday = () => {
    onTapSfx?.();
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
      {/* 1. Sleek Consistency Bar (3 clean hairline metrics + slim progress rule) */}
      <section
        aria-label="Timetable consistency summary"
        data-testid="timetable-metrics-strip"
        className="rounded-2xl bg-[#FFFDF8]/92 dark:bg-[#1E1813]/92 border border-[#8E6747]/20 dark:border-[#D9B568]/18 px-4 sm:px-5 py-3.5 flex flex-col gap-2.5"
      >
        <div className="grid grid-cols-3 divide-x divide-[#8E6747]/15 dark:divide-[#D9B568]/16">
          <div className="pr-3 sm:pr-5">
            <p className="text-[11px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] truncate">
              Consistency
              <span className="hidden sm:inline"> · {metrics.horizonLabel}</span>
            </p>
            <p
              data-testid="timetable-metric-adherence"
              className="font-mono text-[20px] sm:text-[22px] font-semibold tabular-nums text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5"
            >
              {metrics.adherencePercent}%
              <span className="text-[11.5px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] ml-1.5 hidden sm:inline">
                ({metrics.completedCount}/{metrics.scheduledCount})
              </span>
            </p>
          </div>
          <div className="px-3 sm:px-5">
            <p className="text-[11px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] truncate">Active Streak</p>
            <p
              data-testid="timetable-metric-streak"
              className="font-mono text-[20px] sm:text-[22px] font-semibold tabular-nums text-[#A63A2B] dark:text-[#E5B869] leading-tight mt-0.5 inline-flex items-baseline"
            >
              <Flame className="w-4 h-4 shrink-0 mr-1 self-center" aria-hidden="true" />
              <span>{metrics.activeStreak}</span>
              <span className="text-[12px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] ml-[1px]">d</span>
            </p>
          </div>
          <div className="pl-3 sm:pl-5">
            <p className="text-[11px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] truncate">Today Done</p>
            <p
              data-testid="timetable-metric-today"
              className="font-mono text-[20px] sm:text-[22px] font-semibold tabular-nums text-[#1D4A2E] dark:text-[#4FA975] leading-tight mt-0.5"
            >
              {metrics.pinnedTodayDone}/{metrics.pinnedTodayTotal}
              <span className="text-[11.5px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] ml-1.5 hidden sm:inline">
                · {formatDurationCompact(metrics.scheduledMinutesToday)}
              </span>
            </p>
          </div>
        </div>
        <div
          className="w-full h-1.5 rounded-full bg-[#ECE3D3] dark:bg-[#2A221B] overflow-hidden"
          role="progressbar"
          aria-valuenow={metrics.adherencePercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Timetable consistency progress"
        >
          <div
            className="h-full rounded-full transition-[width,background-color] duration-300"
            style={{
              width: `${metrics.adherencePercent}%`,
              backgroundColor:
                metrics.adherencePercent >= 75
                  ? '#4FA975'
                  : metrics.adherencePercent >= 40
                    ? '#D9B568'
                    : '#8E6747',
            }}
          />
        </div>
      </section>

      {/* 2. Unified Ledger Card (Single Header: Active/Paused | Week/Month/90-Day | Pin Goal) */}
      <section
        aria-label="Primary pinned timetable"
        className="rounded-2xl bg-[#FFFDF8]/94 dark:bg-[#1B1612]/94 border border-[#8E6747]/26 dark:border-[#D9B568]/22 overflow-clip shadow-[0_10px_28px_-18px_rgba(28,38,31,0.22)] dark:shadow-[0_18px_42px_-20px_rgba(0,0,0,0.78)]"
      >
        {/* Unified Ledger Header — replaces 4 scattered floating boxes */}
        <header className="px-4 sm:px-5 py-3 bg-gradient-to-b from-[#F5E9CA]/72 to-[#ECE0C4]/58 dark:from-[#2B2017] dark:to-[#211811] border-b border-[#8E6747]/20 dark:border-[#D9B568]/18 flex flex-wrap items-center justify-between gap-3">
          {/* Left: Title + Active/Paused Toggle */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
              <h1 className="font-display text-[21px] leading-none font-semibold text-[#1C261F] dark:text-[#F4ECE0] whitespace-nowrap">
                Primary Timetable
              </h1>
            </div>

            {pausedGoals.length > 0 && (
              <div
                role="tablist"
                aria-label="Filter goals"
                className="inline-flex p-0.5 rounded-lg bg-[#FFFDF8]/80 dark:bg-[#14110E] border border-[#8E6747]/22 dark:border-[#D9B568]/18 shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={listFilter === 'active'}
                  onClick={() => setListFilter('active')}
                  className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    listFilter === 'active'
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                      : 'text-[#5C5044] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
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
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                      : 'text-[#5C5044] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
                  }`}
                >
                  Paused ({pausedGoals.length})
                </button>
              </div>
            )}
          </div>

          {/* Center & Right: Horizon Switcher + Month Nav + Single Pin Goal Action */}
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-between lg:justify-end">
            {listFilter === 'active' && (
              <div
                role="tablist"
                aria-label="Timetable horizon switcher"
                className="inline-grid grid-cols-3 p-0.5 rounded-xl bg-[#FFFDF8]/85 dark:bg-[#14110E] border border-[#8E6747]/22 dark:border-[#D9B568]/18 flex-1 min-w-[186px] sm:flex-none sm:min-w-[204px]"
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
                        onTapSfx?.();
                        onChangeViewMode(tab.id);
                      }}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                          : 'text-[#5C5044] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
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
                  <div className="inline-flex items-center rounded-xl bg-[#FFFDF8]/88 dark:bg-[#14110E] border border-[#8E6747]/22 dark:border-[#D9B568]/18 p-0.5">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() => handleStepMonth(-1)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#EFE6D6] dark:hover:bg-[#282019] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span
                      data-testid="timetable-month-label"
                      className="font-mono text-[11.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] px-1.5 tabular-nums whitespace-nowrap"
                    >
                      {formatMonthYearLabel(monthYear.year, monthYear.monthIndex)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() => handleStepMonth(1)}
                      className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#EFE6D6] dark:hover:bg-[#282019] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="library-blue-btn min-h-[36px] px-2.5 rounded-xl text-[11.5px] font-semibold whitespace-nowrap cursor-pointer"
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
                className="library-dark-btn min-h-[38px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Pin Goal</span>
              </button>
            </div>
          </div>
        </header>

        {/* Paused Goals List View (Inside Ledger, Zero Detached Floating Strip) */}
        {listFilter === 'paused' ? (
          <div className="divide-y divide-[#8E6747]/12 dark:divide-[#D9B568]/12">
            {pausedGoals.length === 0 ? (
              <p className="py-10 px-6 text-center text-[13px] text-[#6C5E4E] dark:text-[#B0A28E]">
                No paused goals right now.
              </p>
            ) : (
              pausedGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => openEditor(goal)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-[14px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {goal.title}
                    </p>
                    <p className="font-mono text-[11px] text-[#6C5E4E] dark:text-[#B0A28E] tabular-nums mt-0.5">
                      {formatTime12h(goal.time)} · {formatDurationCompact(goal.durationMinutes)} · {getRecurrenceLabel(goal.recurrence)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateGoal(goal.id, { pinned: true });
                      if (pausedGoals.length === 1) setListFilter('active');
                    }}
                    className="library-blue-btn min-h-[36px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                </div>
              ))
            )}
          </div>
        ) : activeGoals.length === 0 ? (
          <div className="py-12 px-6 text-center flex flex-col items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EFE6D6] dark:bg-[#282019] border border-[#BFAD85]/45 dark:border-[#D9B568]/22 flex items-center justify-center">
              <Pin className="w-5 h-5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                Pin your first daily goal
              </p>
              <p className="text-[13px] text-[#6C5E4E] dark:text-[#B0A28E] mt-1 max-w-[360px]">
                Primary goals auto-appear every morning on your Pinned Routine shelf and track your consistency cubes.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPinGoal}
              className="library-dark-btn min-h-[42px] px-5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Pin First Goal</span>
            </button>
          </div>
        ) : (
          <>
            {/* WEEK VIEW: border-separate ensures rock-solid sticky Goal names across mobile Chrome & Safari */}
            {viewMode === 'weekly' && (
              <div>
                <p className="sm:hidden px-3.5 py-1.5 text-[10.5px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] bg-[#FAF4E8]/70 dark:bg-[#16120E] border-b border-[#8E6747]/12 dark:border-[#D9B568]/12 flex items-center justify-between">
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
                      <tr className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6C5E4E] dark:text-[#B0A28E]">
                        <th className="hidden sm:table-cell sm:sticky sm:left-0 z-30 bg-[#FAF4E8] dark:bg-[#17130F] border-b border-[#8E6747]/16 dark:border-[#D9B568]/16 py-2.5 pl-5 pr-2 w-[92px]">
                          Time
                        </th>
                        <th className="sticky left-0 sm:left-[92px] z-30 bg-[#FAF4E8] dark:bg-[#17130F] border-b border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2.5 pl-3.5 pr-2 sm:px-2.5 w-[148px] min-w-[148px] max-w-[152px] sm:w-auto sm:min-w-[230px] sm:max-w-none">
                          Goal
                        </th>
                        {weekColumns.map((col) => (
                          <th
                            key={col.iso}
                            data-today-col={col.isToday ? 'true' : undefined}
                            className={`border-b border-[#8E6747]/16 dark:border-[#D9B568]/16 py-2 px-1 text-center w-[54px] min-w-[54px] ${
                              col.isToday
                                ? 'bg-[#E5EFE8] dark:bg-[#2A2318] text-[#1D4A2E] dark:text-[#E7C87E]'
                                : col.isWeekend
                                  ? 'bg-[#F3EBDC] dark:bg-[#14100D]'
                                  : 'bg-[#FAF4E8] dark:bg-[#17130F]'
                            }`}
                          >
                            <div className="flex flex-col items-center leading-tight">
                              <span>{col.isToday ? 'Today' : col.dayShort}</span>
                              <span className="font-mono text-[11px] font-semibold tabular-nums mt-0.5">
                                {col.dayNum}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="bg-[#FAF4E8] dark:bg-[#17130F] border-b border-[#8E6747]/16 dark:border-[#D9B568]/16 py-2.5 pl-2 pr-4 sm:pr-5 text-right w-[86px] min-w-[86px]">
                          Score
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGoals.map((goal, idx) => {
                        const weekly = getGoalWeeklyScore(goal, activeDateIso);
                        const doneToday = isGoalCompletedOnDate(goal, activeDateIso);
                        const rowBorder =
                          idx < activeGoals.length - 1
                            ? 'border-b border-[#8E6747]/12 dark:border-[#D9B568]/10'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            data-testid={`timetable-row-${goal.id}`}
                            className="group hover:bg-[#FBF6EB]/75 dark:hover:bg-[#231C16] transition-colors"
                          >
                            <td className={`hidden sm:table-cell sm:sticky sm:left-0 z-20 bg-[#FFFDF8] dark:bg-[#1B1612] group-hover:bg-[#FBF6EB] dark:group-hover:bg-[#231C16] ${rowBorder} py-3 pl-5 pr-2 font-mono text-[12px] font-semibold tabular-nums text-[#3E3328] dark:text-[#D9B568] whitespace-nowrap align-middle transition-colors`}>
                              {formatTime12h(goal.time)}
                            </td>

                            {/* Pinned Goal Name cell — stays aside cleanly while scrolling cubes */}
                            <td className={`sticky left-0 sm:left-[92px] z-20 bg-[#FFFDF8] dark:bg-[#1B1612] group-hover:bg-[#FBF6EB] dark:group-hover:bg-[#231C16] ${rowBorder} border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2 pl-3.5 pr-2 sm:px-2.5 w-[148px] min-w-[148px] max-w-[152px] sm:w-auto sm:min-w-[230px] sm:max-w-none align-middle transition-colors`}>
                              <button
                                type="button"
                                data-testid={`timetable-edit-goal-${goal.id}`}
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[44px] flex items-center justify-between gap-1.5 text-left rounded-lg px-1 -mx-1 hover:bg-[#EFE6D6]/65 dark:hover:bg-[#2E241C] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`text-[13px] sm:text-[14px] font-semibold leading-snug line-clamp-2 sm:truncate ${
                                      doneToday
                                        ? 'text-[#7D6552] dark:text-[#8C7F6D] line-through'
                                        : 'text-[#1C261F] dark:text-[#F4ECE0]'
                                    }`}
                                  >
                                    {goal.title}
                                  </p>
                                  <p className="text-[10.5px] sm:text-[11px] text-[#6C5E4E] dark:text-[#B0A28E] tabular-nums truncate mt-0.5">
                                    <span className="sm:hidden font-mono font-semibold text-[#1D4A2E] dark:text-[#D9B568]">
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
                                  className="hidden sm:block w-3.5 h-3.5 text-[#8C7D6B] dark:text-[#B0A28E] opacity-55 group-hover:opacity-100 shrink-0 transition-opacity"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>

                            {/* Single 7-Day Small Completion Cubes (Today highlighted clearly) */}
                            {weekColumns.map((col) => {
                              const scheduled = isGoalScheduledOnDate(
                                goal,
                                col.iso,
                                activeDateIso,
                              );
                              const checked = isGoalCompletedOnDate(goal, col.iso);
                              const isFuture = isFutureDateIso(col.iso, activeDateIso);
                              return (
                                <td
                                  key={col.iso}
                                  className={`${rowBorder} py-2 px-1 text-center align-middle ${
                                    col.isToday
                                      ? 'bg-[#E5EFE8]/55 dark:bg-[#D9B568]/10'
                                      : col.isWeekend
                                        ? 'bg-[#F3EBDC]/42 dark:bg-[#14100D]/55'
                                        : ''
                                  }`}
                                >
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
                                    className="w-11 h-11 sm:w-10 sm:h-10 mx-auto inline-flex items-center justify-center rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
                                  >
                                    <span
                                      className={`${col.isToday ? 'w-6 h-6 rounded-[5px]' : 'w-5 h-5 rounded-[4px]'} inline-flex items-center justify-center transition-all ${
                                        checked
                                          ? 'bg-[#1D4A2E] dark:bg-[#4FA975] border border-[#153922] dark:border-[#6BC590] text-white dark:text-[#0D1610] shadow-xs dark:shadow-[0_0_10px_-2px_rgba(79,169,117,0.55)] book-check-pop'
                                          : col.isToday
                                            ? 'bg-white dark:bg-[#221B15] border-2 border-[#1D4A2E] dark:border-[#D9B568] shadow-2xs'
                                            : isFuture
                                              ? 'bg-[#FAF5EB]/55 dark:bg-[#16120E]/60 border border-dashed border-[#BFAD85]/60 dark:border-[#D9B568]/24 opacity-65'
                                              : scheduled
                                                ? 'bg-[#FAF5EB] dark:bg-[#261E18] border border-[#BFAD85]/70 dark:border-[#D9B568]/30 hover:border-[#1D4A2E] dark:hover:border-[#4FA975]'
                                                : 'bg-transparent border border-dashed border-[#BFAD85]/40 dark:border-[#D9B568]/16'
                                      }`}
                                    >
                                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`${rowBorder} py-2.5 pl-2 pr-4 sm:pr-5 text-right font-mono tabular-nums whitespace-nowrap align-middle`}>
                              <span className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                                {weekly.done}/{weekly.total}
                              </span>
                              <span className="block text-[10.5px] text-[#6C5E4E] dark:text-[#B0A28E]">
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

            {/* MONTH VIEW */}
            {viewMode === 'monthly' && (
              <div>
                <p className="sm:hidden px-3.5 py-1.5 text-[10.5px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] bg-[#FAF4E8]/70 dark:bg-[#16120E] border-b border-[#8E6747]/12 dark:border-[#D9B568]/12 flex items-center justify-between">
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
                      <tr className="text-[10px] font-semibold text-[#6C5E4E] dark:text-[#B0A28E]">
                        <th className="sticky left-0 z-30 bg-[#FAF4E8] dark:bg-[#17130F] border-b border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2 pl-3.5 pr-2 w-[144px] min-w-[144px] max-w-[148px] sm:w-auto sm:min-w-[210px] sm:max-w-none">
                          Goal
                        </th>
                        {monthColumns.map((col) => (
                          <th
                            key={col.iso}
                            data-today-col={col.isToday ? 'true' : undefined}
                            className={`border-b border-[#8E6747]/16 dark:border-[#D9B568]/16 py-1.5 px-0.5 text-center min-w-[30px] sm:min-w-[28px] ${
                              col.isToday
                                ? 'bg-[#E5EFE8] dark:bg-[#2A2318] text-[#1D4A2E] dark:text-[#E7C87E]'
                                : col.isWeekend
                                  ? 'bg-[#F2E9D9] dark:bg-[#14100D]'
                                  : 'bg-[#FAF4E8] dark:bg-[#17130F]'
                            }`}
                          >
                            <div className="flex flex-col items-center leading-none">
                              <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                                {col.dayNumber}
                              </span>
                              <span className="text-[9px] font-medium opacity-75 mt-0.5">
                                {col.weekdayInitial}
                              </span>
                            </div>
                          </th>
                        ))}
                        <th className="sm:sticky sm:right-0 sm:z-30 bg-[#FAF4E8] dark:bg-[#17130F] border-b border-l border-[#8E6747]/14 dark:border-[#D9B568]/14 py-2 pl-2 pr-4 text-right min-w-[70px]">
                          Done / %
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
                            ? 'border-b border-[#8E6747]/12 dark:border-[#D9B568]/10'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            className="group hover:bg-[#FBF6EB]/75 dark:hover:bg-[#231C16] transition-colors"
                          >
                            <td className={`sticky left-0 z-20 bg-[#FFFDF8] dark:bg-[#1B1612] group-hover:bg-[#FBF6EB] dark:group-hover:bg-[#231C16] ${rowBorder} border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-1.5 pl-3.5 pr-2 w-[144px] min-w-[144px] max-w-[148px] sm:w-auto sm:min-w-[210px] sm:max-w-none align-middle transition-colors`}>
                              <button
                                type="button"
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[38px] text-left rounded-md px-1 -mx-1 hover:bg-[#EFE6D6]/65 dark:hover:bg-[#2E241C] cursor-pointer flex items-center justify-between gap-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-[12px] sm:text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                                    {goal.title}
                                  </p>
                                  <p className="font-mono text-[10px] text-[#6C5E4E] dark:text-[#B0A28E] tabular-nums truncate">
                                    {goal.time} · {formatDurationCompact(goal.durationMinutes)}
                                  </p>
                                </div>
                                <Edit3
                                  className="hidden sm:block w-3 h-3 text-[#8C7D6B] dark:text-[#B0A28E] opacity-40 group-hover:opacity-100 shrink-0"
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
                              return (
                                <td
                                  key={col.iso}
                                  className={`${rowBorder} p-0.5 text-center align-middle ${
                                    col.isToday
                                      ? 'bg-[#E5EFE8]/55 dark:bg-[#D9B568]/10'
                                      : col.isWeekend
                                        ? 'bg-[#F2E9D9]/45 dark:bg-[#14100D]/55'
                                        : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    data-testid={`month-cube-${goal.id}-${col.iso}`}
                                    aria-label={`${goal.title}, day ${col.dayNumber}: ${isFuture ? 'upcoming (locked)' : checked ? 'completed' : 'open'}`}
                                    aria-pressed={checked}
                                    onClick={() => handleCubeClick(goal, col.iso)}
                                    className="w-7 h-7 sm:w-6 sm:h-6 min-w-[26px] min-h-[26px] sm:min-w-[24px] sm:min-h-[24px] mx-auto inline-flex items-center justify-center rounded-[4px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
                                  >
                                    <span
                                      className={`w-[18px] h-[18px] sm:w-[17px] sm:h-[17px] rounded-[3px] inline-flex items-center justify-center transition-colors ${
                                        checked
                                          ? 'bg-[#1D4A2E] dark:bg-[#4FA975] border border-[#153922] dark:border-[#6BC590] text-white dark:text-[#0D1610]'
                                          : col.isToday
                                            ? 'bg-white dark:bg-[#221B15] border-[1.5px] border-[#1D4A2E] dark:border-[#D9B568]'
                                            : isFuture
                                              ? 'bg-[#FAF5EB]/55 dark:bg-[#16120E]/60 border border-dashed border-[#BFAD85]/55 dark:border-[#D9B568]/22 opacity-60'
                                              : scheduled
                                                ? 'bg-[#FAF5EB] dark:bg-[#261E18] border border-[#BFAD85]/65 dark:border-[#D9B568]/28 hover:border-[#1D4A2E] dark:hover:border-[#4FA975]'
                                                : 'bg-transparent border border-dashed border-[#BFAD85]/35 dark:border-[#D9B568]/14'
                                      }`}
                                    >
                                      {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`sm:sticky sm:right-0 sm:z-20 bg-[#FFFDF8] dark:bg-[#1B1612] group-hover:bg-[#FBF6EB] dark:group-hover:bg-[#231C16] ${rowBorder} border-l border-[#8E6747]/14 dark:border-[#D9B568]/14 py-2 pl-2 pr-4 text-right font-mono tabular-nums whitespace-nowrap align-middle transition-colors`}>
                              <span className="text-[11.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                                {totalDone}/{totalScheduled}
                              </span>
                              <span className="block text-[10px] text-[#1D4A2E] dark:text-[#4FA975] font-semibold">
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

            {/* 90-DAY VIEW */}
            {viewMode === 'ninety' && (
              <div className="flex flex-col">
                <p className="sm:hidden px-3.5 py-1.5 text-[10.5px] font-medium text-[#6C5E4E] dark:text-[#B0A28E] bg-[#FAF4E8]/70 dark:bg-[#16120E] border-b border-[#8E6747]/12 dark:border-[#D9B568]/12 flex items-center justify-between">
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
                      <tr className="text-[10.5px] font-semibold text-[#3E3328] dark:text-[#C2B49F]">
                        <th className="sticky left-0 z-30 bg-[#F5ECDA] dark:bg-[#19140F] border-b border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2 pl-3.5 sm:pl-5 pr-2 w-[148px] min-w-[148px] max-w-[152px] sm:w-auto sm:min-w-[200px] sm:max-w-none">
                          3-Phase Sprint
                        </th>
                        {SPRINT_PHASES.map((phase) => (
                          <th
                            key={phase.key}
                            colSpan={4}
                            className="bg-[#F5ECDA] dark:bg-[#19140F] border-b border-r last:border-r-0 border-[#8E6747]/15 dark:border-[#D9B568]/14 py-2 px-2 text-center"
                          >
                            <span className="font-display text-[13px] sm:text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                              {phase.label}
                            </span>
                          </th>
                        ))}
                        <th className="bg-[#F5ECDA] dark:bg-[#19140F] border-b border-[#8E6747]/15 dark:border-[#D9B568]/16 py-2 pl-2 pr-5 text-right">
                          90d %
                        </th>
                      </tr>
                      <tr className="text-[10px] font-semibold text-[#6C5E4E] dark:text-[#B0A28E]">
                        <th className="sticky left-0 z-30 bg-[#FAF4E8] dark:bg-[#16120E] border-b border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2 pl-3.5 sm:pl-5 pr-2 w-[148px] min-w-[148px] max-w-[152px] sm:w-auto sm:min-w-[200px] sm:max-w-none">
                          Goal
                        </th>
                        {sprintWeeks.map((week) => (
                          <th
                            key={week.weekIndex}
                            data-today-col={week.isCurrentWeek ? 'true' : undefined}
                            className={`border-b border-[#8E6747]/18 dark:border-[#D9B568]/16 py-1.5 px-1 text-center w-[44px] min-w-[44px] ${
                              week.isCurrentWeek
                                ? 'bg-[#E5EFE8] dark:bg-[#2A2318] text-[#1D4A2E] dark:text-[#E7C87E]'
                                : 'bg-[#FAF4E8] dark:bg-[#16120E]'
                            }`}
                          >
                            <div className="font-mono">{week.label}</div>
                            <div className="text-[8.5px] font-normal opacity-75">
                              {week.dateRangeLabel}
                            </div>
                          </th>
                        ))}
                        <th className="bg-[#FAF4E8] dark:bg-[#16120E] border-b border-[#8E6747]/18 dark:border-[#D9B568]/16 py-2 pl-2 pr-5 text-right w-[68px]">
                          Done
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
                            ? 'border-b border-[#8E6747]/12 dark:border-[#D9B568]/10'
                            : '';

                        return (
                          <tr
                            key={goal.id}
                            className="group hover:bg-[#FBF6EB]/75 dark:hover:bg-[#231C16] transition-colors"
                          >
                            <td className={`sticky left-0 z-20 bg-[#FFFDF8] dark:bg-[#1B1612] group-hover:bg-[#FBF6EB] dark:group-hover:bg-[#231C16] ${rowBorder} border-r border-[#8E6747]/18 dark:border-[#D9B568]/18 shadow-[4px_0_10px_-6px_rgba(28,38,31,0.22)] dark:shadow-[4px_0_12px_-6px_rgba(0,0,0,0.72)] py-2 pl-3.5 sm:pl-5 pr-2 w-[148px] min-w-[148px] max-w-[152px] sm:w-auto sm:min-w-[200px] sm:max-w-none align-middle transition-colors`}>
                              <button
                                type="button"
                                onClick={() => openEditor(goal)}
                                className="w-full min-h-[38px] text-left rounded-md px-1 -mx-1 hover:bg-[#EFE6D6]/65 dark:hover:bg-[#2E241C] cursor-pointer flex items-center justify-between gap-1.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-[12.5px] sm:text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                                    {goal.title}
                                  </p>
                                  <p className="text-[10px] sm:text-[10.5px] text-[#6C5E4E] dark:text-[#B0A28E] tabular-nums truncate">
                                    {formatTime12h(goal.time)} · {getPhaseLabel(goal.phase)}
                                  </p>
                                </div>
                                <Edit3
                                  className="hidden sm:block w-3.5 h-3.5 text-[#8C7D6B] dark:text-[#B0A28E] opacity-40 group-hover:opacity-100 shrink-0"
                                  aria-hidden="true"
                                />
                              </button>
                            </td>

                            {weekStates.map(({ week, wDone, wSched }) => {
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
                                  className={`${rowBorder} py-2 px-1 text-center align-middle ${
                                    week.isCurrentWeek ? 'bg-[#E5EFE8]/45 dark:bg-[#D9B568]/10' : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    aria-label={`${goal.title}, ${week.label}: ${isFutureWeek ? 'upcoming week (locked)' : `${wDone} of ${wSched} days`}`}
                                    onClick={() => handleCubeClick(goal, week.primaryDateIso)}
                                    title={`${week.label}: ${wDone}/${wSched} days completed`}
                                    className="w-9 h-9 sm:w-8 sm:h-8 mx-auto inline-flex items-center justify-center rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#4FA975]"
                                  >
                                    <span
                                      className={`w-5 h-5 rounded-[4px] inline-flex items-center justify-center font-mono text-[9px] font-bold transition-colors ${
                                        isStrong
                                          ? 'bg-[#1D4A2E] dark:bg-[#4FA975] border border-[#153922] dark:border-[#6BC590] text-white dark:text-[#0D1610]'
                                          : isPartial
                                            ? 'bg-[#E5EFE8] dark:bg-[#D9B568]/24 border border-[#1D4A2E]/45 dark:border-[#D9B568]/55 text-[#1D4A2E] dark:text-[#E7C87E]'
                                            : week.isCurrentWeek
                                              ? 'bg-white dark:bg-[#221B15] border-[1.5px] border-[#1D4A2E] dark:border-[#D9B568]'
                                              : isFutureWeek
                                                ? 'bg-[#FAF5EB]/55 dark:bg-[#16120E]/60 border border-dashed border-[#BFAD85]/55 dark:border-[#D9B568]/22 opacity-60'
                                                : 'bg-[#FAF5EB] dark:bg-[#261E18] border border-[#BFAD85]/65 dark:border-[#D9B568]/28'
                                      }`}
                                    >
                                      {isStrong ? (
                                        <Check className="w-3 h-3 stroke-[3]" />
                                      ) : isPartial ? (
                                        wDone
                                      ) : null}
                                    </span>
                                  </button>
                                </td>
                              );
                            })}

                            <td className={`${rowBorder} py-2.5 pl-2 pr-5 text-right font-mono tabular-nums align-middle`}>
                              <span className="text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                                {pct}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Phase Progress Bars */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 sm:px-5 border-t border-[#8E6747]/15 dark:border-[#D9B568]/16 bg-[#FAF5EB]/70 dark:bg-[#16120E]">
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
                      <div key={phase.key} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[11.5px]">
                          <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">{phase.weekRange}</span>
                          <span className="font-mono text-[#6C5E4E] dark:text-[#B0A28E] tabular-nums">
                            {pPct}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#E8DDCB] dark:bg-[#2A221B] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1D4A2E] dark:bg-[#4FA975] transition-all duration-300"
                            style={{ width: `${pPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Weekly Reflection Strip — accessible in BOTH Week AND 90-Day views */}
            {(viewMode === 'weekly' || viewMode === 'ninety') && (
              <div className="px-4 sm:px-5 py-3.5 border-t border-[#8E6747]/14 dark:border-[#D9B568]/16 bg-[#FAF5EB]/55 dark:bg-[#16120E]/85 flex flex-col gap-1.5">
                <label
                  htmlFor="weekly-friction-note"
                  className="text-[11.5px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]"
                >
                  Weekly Reflection · {currentSprintWeek?.label ?? 'W1'}
                </label>
                <textarea
                  id="weekly-friction-note"
                  data-testid="timetable-friction-note"
                  rows={2}
                  value={reviewNoteText}
                  onChange={(e) => onChangeReviewNote(noteKey, e.target.value)}
                  placeholder="What slowed me down this week? What tiny tweak protects next week's cubes?"
                  className="themed-input w-full rounded-xl px-3.5 py-2 text-[13px] resize-none"
                />
              </div>
            )}
          </>
        )}
      </section>

      {/* 3. Upgraded Goal Editor Drawer (Pause + Delete PINNED in header, Save PINNED in footer!) */}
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
                Remove <strong className="font-semibold">&ldquo;{editingGoal.title}&rdquo;</strong> and its cube history?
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
              <label
                htmlFor="edit-goal-title"
                className="catalog-kicker block mb-1.5"
              >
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
                <label
                  htmlFor="edit-goal-time"
                  className="catalog-kicker block mb-1.5"
                >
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
                <label
                  htmlFor="edit-goal-tag"
                  className="catalog-kicker block mb-1.5"
                >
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
              <span className="catalog-kicker block mb-1.5">
                Duration
              </span>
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
                <label
                  htmlFor="edit-goal-recurrence"
                  className="catalog-kicker block mb-1.5"
                >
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
                <label
                  htmlFor="edit-goal-phase"
                  className="catalog-kicker block mb-1.5"
                >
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
