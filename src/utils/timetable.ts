import type {
  AvatarAccent,
  BestFocusTime,
  CompanionMessage,
  DailyHistoryRecord,
  PersistedAssistantState,
  PinnedGoal,
  PlanBlueprint,
  RoutineTemplate,
  SaturnMemory,
  SaturnStyle,
  ScheduleIssue,
  TaskItem,
  TaskPhase,
  TaskRecurrence,
  TaskShelf,
  TimeGap,
  TimetableViewMode,
  UserProfile,
} from '../types/assistant';
import {
  computeAggregateStats,
  createShelf,
  createTask,
  deriveTimeBlockFromStart,
  formatTime12h,
  getLocalDateIso,
  isValidDateIso,
  isValidPriority,
  isValidRecurrence,
  isValidTaskPhase,
  isValidTime24,
  loadPersistedState,
  normalizeCompletedDates,
  parseDateIsoLocal,
  rolloverToCurrentDate,
  sortTasksByTime,
} from './schedule';
import {
  DEFAULT_BLOCK_MINUTES,
  addDaysToIso,
  formatMonthYearLabel,
  getMonthDateColumns,
  getSprintWeekColumns,
  getWeekDateColumns,
} from './planner';
import {
  computeDailyFreeSummary,
  formatWeekdaySummary,
  sanitizeWorkSchedule,
} from './workSchedule';

export const PINNED_ROUTINE_SHELF_ID = 'shelf-pinned-routine';
export const PINNED_ROUTINE_SHELF_NAME = 'Pinned Routine';
export const PINNED_TASK_PREFIX = 'pin-task-';

export function isValidTimetableViewMode(value: unknown): value is TimetableViewMode {
  return value === 'weekly' || value === 'monthly' || value === 'ninety';
}

export function createPinnedRoutineShelf(): TaskShelf {
  return {
    id: PINNED_ROUTINE_SHELF_ID,
    name: PINNED_ROUTINE_SHELF_NAME,
    timeWindow: 'Daily Primary Goals',
    accent: 'amber',
    collapsed: false,
    isSystemPinned: true,
  };
}

export function createPinnedGoal(params: {
  title: string;
  time: string;
  durationMinutes?: number;
  goalTag?: string;
  recurrence?: TaskRecurrence;
  customWeekdays?: number[];
  phase?: TaskPhase;
  pinned?: boolean;
  completedDates?: string[];
  createdDateIso?: string;
}): PinnedGoal {
  const cleanTitle = params.title.trim().slice(0, 96) || 'Daily Focus';
  const cleanTime = isValidTime24(params.time) ? params.time : '08:00';
  const durationMinutes =
    typeof params.durationMinutes === 'number' && Number.isFinite(params.durationMinutes)
      ? Math.max(5, Math.min(360, Math.round(params.durationMinutes)))
      : 45;
  const recurrence: TaskRecurrence = isValidRecurrence(params.recurrence)
    ? params.recurrence
    : 'daily';
  const phase: TaskPhase = isValidTaskPhase(params.phase) ? params.phase : 'days_1_30';
  const createdDateIso =
    params.createdDateIso && isValidDateIso(params.createdDateIso)
      ? params.createdDateIso
      : getLocalDateIso();

  return {
    id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    time: cleanTime,
    durationMinutes,
    goalTag: params.goalTag?.trim().slice(0, 36) || undefined,
    recurrence,
    customWeekdays:
      recurrence === 'custom' && Array.isArray(params.customWeekdays)
        ? params.customWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        : undefined,
    phase,
    pinned: params.pinned !== false,
    completedDates: normalizeCompletedDates(params.completedDates),
    createdDateIso,
  };
}

export function buildDefaultPinnedGoals(activeDateIso: string): PinnedGoal[] {
  return [
    {
      id: 'pin-physics-fair',
      title: 'Physics fair work',
      time: '16:00',
      durationMinutes: 60,
      goalTag: 'Project',
      recurrence: 'daily',
      phase: 'days_1_30',
      pinned: true,
      completedDates: [],
      createdDateIso: activeDateIso,
    },
    {
      id: 'pin-ai-eng',
      title: 'A.I. Engineering lecture',
      time: '18:00',
      durationMinutes: 60,
      goalTag: 'Core Skill',
      recurrence: 'daily',
      phase: 'days_1_30',
      pinned: true,
      completedDates: [],
      createdDateIso: activeDateIso,
    },
    {
      id: 'pin-sketching',
      title: 'Hand sketching practice',
      time: '20:00',
      durationMinutes: 30,
      goalTag: 'Craft',
      recurrence: 'daily',
      phase: 'days_1_30',
      pinned: true,
      completedDates: [],
      createdDateIso: activeDateIso,
    },
  ];
}

export function parseValidPinnedGoals(
  raw: unknown,
  fallbackDateIso: string,
): PinnedGoal[] | null {
  if (!Array.isArray(raw)) return null;
  const parsed: PinnedGoal[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      typeof rec.title !== 'string' ||
      !rec.title.trim() ||
      typeof rec.time !== 'string' ||
      !isValidTime24(rec.time)
    ) {
      continue;
    }
    const recurrence: TaskRecurrence = isValidRecurrence(rec.recurrence)
      ? rec.recurrence
      : 'daily';
    parsed.push({
      id: rec.id,
      title: rec.title.trim().slice(0, 96),
      time: rec.time,
      durationMinutes:
        typeof rec.durationMinutes === 'number' && Number.isFinite(rec.durationMinutes)
          ? Math.max(5, Math.min(360, Math.round(rec.durationMinutes)))
          : 45,
      goalTag:
        typeof rec.goalTag === 'string' && rec.goalTag.trim()
          ? rec.goalTag.trim().slice(0, 36)
          : undefined,
      recurrence,
      customWeekdays:
        recurrence === 'custom' && Array.isArray(rec.customWeekdays)
          ? rec.customWeekdays.filter(
              (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
            )
          : undefined,
      phase: isValidTaskPhase(rec.phase) ? rec.phase : 'days_1_30',
      pinned: typeof rec.pinned === 'boolean' ? rec.pinned : true,
      completedDates: normalizeCompletedDates(rec.completedDates),
      createdDateIso: isValidDateIso(rec.createdDateIso)
        ? rec.createdDateIso
        : fallbackDateIso,
    });
  }
  return sortPinnedGoals(parsed);
}

export function sortPinnedGoals(goals: PinnedGoal[]): PinnedGoal[] {
  return [...goals].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const tCmp = a.time.localeCompare(b.time);
    if (tCmp !== 0) return tCmp;
    return a.title.localeCompare(b.title);
  });
}

export function parseValidCompanionMessages(raw: unknown): CompanionMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is CompanionMessage => {
      if (!item || typeof item !== 'object') return false;
      const rec = item as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        (rec.role === 'user' || rec.role === 'assistant') &&
        typeof rec.text === 'string' &&
        rec.text.trim().length > 0 &&
        typeof rec.timestamp === 'number'
      );
    })
    .map((m) => {
      const applied = Array.isArray(m.appliedActions)
        ? m.appliedActions
            .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
            .map((x) => x.trim().slice(0, 90))
            .slice(0, 10)
        : undefined;
      return {
        id: m.id,
        role: m.role,
        text: m.text.trim().slice(0, 600),
        timestamp: m.timestamp,
        ...(applied && applied.length > 0 ? { appliedActions: applied } : {}),
      };
    })
    .slice(-24);
}

export function isGoalScheduledOnDate(
  goal: PinnedGoal,
  isoDate: string,
  anchorDateIso: string,
): boolean {
  if (!goal.pinned) return false;
  const recurrence = goal.recurrence ?? 'daily';
  if (recurrence === 'daily') return true;
  const target = parseDateIsoLocal(isoDate);
  const dow = target.getDay();
  if (recurrence === 'weekdays') {
    return dow >= 1 && dow <= 5;
  }
  if (recurrence === 'weekly') {
    const anchor = isValidDateIso(goal.createdDateIso) ? goal.createdDateIso : anchorDateIso;
    return parseDateIsoLocal(anchor).getDay() === dow;
  }
  if (recurrence === 'custom') {
    const allowed =
      Array.isArray(goal.customWeekdays) && goal.customWeekdays.length > 0
        ? goal.customWeekdays
        : [1, 2, 3, 4, 5];
    return allowed.includes(dow);
  }
  const oneOff = isValidDateIso(goal.createdDateIso) ? goal.createdDateIso : anchorDateIso;
  return isoDate === oneOff;
}

export function isGoalCompletedOnDate(goal: PinnedGoal, isoDate: string): boolean {
  return Array.isArray(goal.completedDates) && goal.completedDates.includes(isoDate);
}

export function togglePinnedGoalDate(
  goals: PinnedGoal[],
  goalId: string,
  isoDate: string,
): PinnedGoal[] {
  return goals.map((goal) => {
    if (goal.id !== goalId) return goal;
    const set = new Set(normalizeCompletedDates(goal.completedDates));
    if (set.has(isoDate)) {
      set.delete(isoDate);
    } else {
      set.add(isoDate);
    }
    return {
      ...goal,
      completedDates: Array.from(set).sort(),
    };
  });
}

export function updatePinnedGoal(
  goals: PinnedGoal[],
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
): PinnedGoal[] {
  const next = goals.map((goal) => {
    if (goal.id !== goalId) return goal;
    const updated: PinnedGoal = { ...goal, ...patch };
    if (typeof patch.title === 'string') {
      updated.title = patch.title.trim().slice(0, 96) || goal.title;
    }
    if (typeof patch.time === 'string' && !isValidTime24(patch.time)) {
      updated.time = goal.time;
    }
    if (typeof patch.durationMinutes === 'number' && Number.isFinite(patch.durationMinutes)) {
      updated.durationMinutes = Math.max(5, Math.min(360, Math.round(patch.durationMinutes)));
    }
    if (typeof patch.goalTag === 'string') {
      updated.goalTag = patch.goalTag.trim().slice(0, 36) || undefined;
    }
    return updated;
  });
  return sortPinnedGoals(next);
}

export function computeGoalStreak(
  goal: PinnedGoal,
  anchorDateIso: string,
  maxLookbackDays: number = 90,
): number {
  const dateSet = new Set(normalizeCompletedDates(goal.completedDates));
  if (dateSet.size === 0) return 0;

  let streak = 0;
  let cursorIso = anchorDateIso;
  if (!dateSet.has(cursorIso)) {
    cursorIso = addDaysToIso(anchorDateIso, -1);
  }

  for (let i = 0; i < maxLookbackDays; i++) {
    if (!isGoalScheduledOnDate(goal, cursorIso, anchorDateIso)) {
      cursorIso = addDaysToIso(cursorIso, -1);
      continue;
    }
    if (dateSet.has(cursorIso)) {
      streak += 1;
      cursorIso = addDaysToIso(cursorIso, -1);
    } else {
      break;
    }
  }
  return streak;
}

export function computeGoalBestStreak(
  goal: PinnedGoal,
  anchorDateIso: string,
): number {
  const sortedDates = normalizeCompletedDates(goal.completedDates);
  if (sortedDates.length === 0) return 0;
  const startIso = sortedDates[0];
  let best = 0;
  let current = 0;
  let cursorIso = startIso;

  for (let i = 0; i < 365 && cursorIso <= anchorDateIso; i++) {
    if (!isGoalScheduledOnDate(goal, cursorIso, anchorDateIso)) {
      cursorIso = addDaysToIso(cursorIso, 1);
      continue;
    }
    if (sortedDates.includes(cursorIso)) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 0;
    }
    cursorIso = addDaysToIso(cursorIso, 1);
  }
  return Math.max(best, current);
}

export function getGoalWeeklyScore(
  goal: PinnedGoal,
  activeDateIso: string,
): { done: number; total: number; streak: number } {
  const cols = getWeekDateColumns(activeDateIso);
  let total = 0;
  let done = 0;
  for (const col of cols) {
    if (isGoalScheduledOnDate(goal, col.iso, activeDateIso)) {
      total += 1;
      if (isGoalCompletedOnDate(goal, col.iso)) {
        done += 1;
      }
    }
  }
  return {
    done,
    total,
    streak: computeGoalStreak(goal, activeDateIso),
  };
}

export function getGoalRecentCubes(
  goal: PinnedGoal,
  activeDateIso: string,
  days: number = 14,
): Array<{ iso: string; done: boolean; scheduled: boolean; isToday: boolean }> {
  return Array.from({ length: days }, (_, idx) => {
    const offset = idx - (days - 1);
    const iso = addDaysToIso(activeDateIso, offset);
    return {
      iso,
      done: isGoalCompletedOnDate(goal, iso),
      scheduled: isGoalScheduledOnDate(goal, iso, activeDateIso),
      isToday: iso === activeDateIso,
    };
  });
}

export interface TimetableConsistencyMetrics {
  adherencePercent: number;
  completedCount: number;
  scheduledCount: number;
  activeStreak: number;
  bestStreak: number;
  pinnedTodayDone: number;
  pinnedTodayTotal: number;
  scheduledMinutesToday: number;
  horizonLabel: string;
}

export function computeTimetableConsistency(params: {
  goals: PinnedGoal[];
  viewMode: TimetableViewMode;
  activeDateIso: string;
  monthYear: { year: number; monthIndex: number };
  sprintStartIso: string;
}): TimetableConsistencyMetrics {
  const { goals, viewMode, activeDateIso, monthYear, sprintStartIso } = params;
  const activeGoals = goals.filter((g) => g.pinned);

  let horizonDates: string[];
  let horizonLabel: string;
  if (viewMode === 'weekly') {
    horizonDates = getWeekDateColumns(activeDateIso).map((c) => c.iso);
    horizonLabel = 'This Week';
  } else if (viewMode === 'monthly') {
    horizonDates = getMonthDateColumns(
      monthYear.year,
      monthYear.monthIndex,
      activeDateIso,
    ).map((c) => c.iso);
    horizonLabel = formatMonthYearLabel(monthYear.year, monthYear.monthIndex);
  } else {
    horizonDates = getSprintWeekColumns(sprintStartIso, activeDateIso).flatMap(
      (w) => w.dateIsos,
    );
    horizonLabel = '90-Day Sprint';
  }

  let scheduledCount = 0;
  let completedCount = 0;
  for (const goal of activeGoals) {
    for (const iso of horizonDates) {
      if (!isGoalScheduledOnDate(goal, iso, activeDateIso)) continue;
      scheduledCount += 1;
      if (isGoalCompletedOnDate(goal, iso)) {
        completedCount += 1;
      }
    }
  }

  const adherencePercent =
    scheduledCount === 0 ? 0 : Math.round((completedCount / scheduledCount) * 100);

  const todayScheduled = activeGoals.filter((g) =>
    isGoalScheduledOnDate(g, activeDateIso, activeDateIso),
  );
  const pinnedTodayTotal = todayScheduled.length;
  const pinnedTodayDone = todayScheduled.filter((g) =>
    isGoalCompletedOnDate(g, activeDateIso),
  ).length;
  const scheduledMinutesToday = todayScheduled.reduce(
    (sum, g) => sum + g.durationMinutes,
    0,
  );

  // Overall consistency streak: consecutive days ending today (or yesterday) with >=1 pinned goal done
  let activeStreak = 0;
  if (activeGoals.length > 0) {
    const hitDay = (iso: string) =>
      activeGoals.some((g) => isGoalCompletedOnDate(g, iso));
    let cursorIso = activeDateIso;
    if (!hitDay(cursorIso)) {
      cursorIso = addDaysToIso(activeDateIso, -1);
    }
    for (let i = 0; i < 90; i++) {
      if (hitDay(cursorIso)) {
        activeStreak += 1;
        cursorIso = addDaysToIso(cursorIso, -1);
      } else {
        break;
      }
    }
  }

  // Best streak across last 120 days
  let bestStreak = activeStreak;
  if (activeGoals.length > 0) {
    let run = 0;
    for (let offset = -120; offset <= 0; offset++) {
      const iso = addDaysToIso(activeDateIso, offset);
      if (activeGoals.some((g) => isGoalCompletedOnDate(g, iso))) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }
  }

  return {
    adherencePercent,
    completedCount,
    scheduledCount,
    activeStreak,
    bestStreak,
    pinnedTodayDone,
    pinnedTodayTotal,
    scheduledMinutesToday,
    horizonLabel,
  };
}

/**
 * Auto-creates / keeps the `Pinned Routine` shelf synced at index 0 with every
 * active Primary PinnedGoal scheduled on `activeDateIso`.
 * Secondary shelves and tasks are left completely untouched.
 */
export function syncPinnedRoutineShelf(
  shelves: TaskShelf[],
  tasks: TaskItem[],
  pinnedGoals: PinnedGoal[],
  activeDateIso: string,
): { shelves: TaskShelf[]; tasks: TaskItem[] } {
  const existingPinnedShelf = shelves.find(
    (s) => s.id === PINNED_ROUTINE_SHELF_ID || s.isSystemPinned,
  );
  const pinnedShelf: TaskShelf = existingPinnedShelf
    ? {
        ...existingPinnedShelf,
        id: PINNED_ROUTINE_SHELF_ID,
        name: PINNED_ROUTINE_SHELF_NAME,
        timeWindow: 'Daily Primary Goals',
        isSystemPinned: true,
      }
    : createPinnedRoutineShelf();

  const secondaryShelves = shelves.filter(
    (s) => s.id !== PINNED_ROUTINE_SHELF_ID && !s.isSystemPinned,
  );

  const secondaryTasks = tasks.filter(
    (t) =>
      t.shelfId !== PINNED_ROUTINE_SHELF_ID &&
      !t.pinnedGoalId &&
      !t.id.startsWith(PINNED_TASK_PREFIX),
  );

  const projectedTasks: TaskItem[] = sortPinnedGoals(pinnedGoals)
    .filter((g) => isGoalScheduledOnDate(g, activeDateIso, activeDateIso))
    .map((goal) => {
      const dates = normalizeCompletedDates(goal.completedDates);
      return {
        id: `${PINNED_TASK_PREFIX}${goal.id}`,
        title: goal.title,
        time: goal.time,
        shelfId: PINNED_ROUTINE_SHELF_ID,
        pinnedGoalId: goal.id,
        completedDates: dates,
        completed: dates.includes(activeDateIso),
        category: goal.goalTag,
        recurrence: goal.recurrence,
        customWeekdays: goal.customWeekdays,
        priority: 'core',
        estimatedMinutes: goal.durationMinutes,
        timeBlock: deriveTimeBlockFromStart(goal.time, goal.durationMinutes),
        phase: goal.phase,
        scheduledDateIso:
          goal.recurrence === 'once' ? goal.createdDateIso : undefined,
      };
    });

  return {
    shelves: [pinnedShelf, ...secondaryShelves],
    tasks: sortTasksByTime([...projectedTasks, ...secondaryTasks]),
  };
}

/**
 * Migrate an existing user's state (pre-PinnedGoals) smoothly without losing
 * any completedDates or custom shelves.
 */
export function migrateInitialPinnedGoals(
  shelves: TaskShelf[],
  tasks: TaskItem[],
  activeDateIso: string,
): { pinnedGoals: PinnedGoal[]; shelves: TaskShelf[]; tasks: TaskItem[] } {
  const coreCandidates = tasks.filter(
    (t) => t.priority === 'core' && !t.pinnedGoalId,
  );

  let pinnedGoals: PinnedGoal[];
  let remainingTasks = tasks;

  if (coreCandidates.length > 0) {
    pinnedGoals = coreCandidates.map((t) => ({
      id: `pin-mig-${t.id}`,
      title: t.title,
      time: t.time,
      durationMinutes: t.estimatedMinutes ?? 45,
      goalTag: t.category,
      recurrence: t.recurrence ?? 'daily',
      customWeekdays: t.customWeekdays,
      phase: t.phase ?? 'days_1_30',
      pinned: true,
      completedDates: normalizeCompletedDates(
        t.completed && !(t.completedDates ?? []).includes(activeDateIso)
          ? [...(t.completedDates ?? []), activeDateIso]
          : t.completedDates,
      ),
      createdDateIso: activeDateIso,
    }));
    const migratedIds = new Set(coreCandidates.map((t) => t.id));
    remainingTasks = tasks.filter((t) => !migratedIds.has(t.id));
  } else {
    // Promote matching starter tasks if untouched defaults exist so there are no duplicates
    const defaults = buildDefaultPinnedGoals(activeDateIso);
    const defaultTitles = new Set(defaults.map((d) => d.title.toLowerCase()));
    const matchByTitle = new Map<string, TaskItem>();
    for (const t of tasks) {
      const key = t.title.toLowerCase();
      if (
        defaultTitles.has(key) ||
        (key === 'a.i. engineering 1st lecture' && defaultTitles.has('a.i. engineering lecture'))
      ) {
        matchByTitle.set(key, t);
      }
    }

    if (matchByTitle.size > 0) {
      pinnedGoals = defaults.map((d) => {
        const match =
          matchByTitle.get(d.title.toLowerCase()) ??
          (d.id === 'pin-ai-eng'
            ? matchByTitle.get('a.i. engineering 1st lecture')
            : undefined);
        if (!match) return d;
        const dates = normalizeCompletedDates(
          match.completed && !(match.completedDates ?? []).includes(activeDateIso)
            ? [...(match.completedDates ?? []), activeDateIso]
            : match.completedDates,
        );
        return {
          ...d,
          title: match.title,
          time: match.time,
          completedDates: dates,
        };
      });
      const matchedIds = new Set(Array.from(matchByTitle.values()).map((t) => t.id));
      remainingTasks = tasks.filter((t) => !matchedIds.has(t.id));
    } else {
      pinnedGoals = defaults;
    }
  }

  const synced = syncPinnedRoutineShelf(shelves, remainingTasks, pinnedGoals, activeDateIso);
  return {
    pinnedGoals: sortPinnedGoals(pinnedGoals),
    shelves: synced.shelves,
    tasks: synced.tasks,
  };
}

export interface CompanionContextSnapshot {
  userName?: string | null;
  mainGoal?: string | null;
  motto?: string | null;
  whyItMatters?: string | null;
  bestFocusTime?: BestFocusTime | '' | null;
  saturnMemory?: SaturnMemory | null;
  saturnStyle?: SaturnStyle;
  dailyFocusTargetMinutes?: number;
  todayFocusMinutes?: number;
  activeDateIso?: string;
  dateLabel: string;
  currentTimeLabel: string;
  currentTime24?: string;
  pinnedTodayDone: number;
  pinnedTodayTotal: number;
  activeStreak: number;
  bestStreak?: number;
  weeklyAdherencePct: number;
  secondaryDone: number;
  secondaryTotal: number;
  nextPinnedTitle: string | null;
  nextPinnedTimeLabel: string | null;
  overduePinnedTitles: string[];
  pinnedSummaries: Array<{
    id?: string;
    title: string;
    time: string;
    durationMinutes: number;
    doneToday: boolean;
    streak: number;
    goalTag?: string;
    recurrence?: TaskRecurrence;
    phase?: TaskPhase;
    pinned?: boolean;
    recent7Done?: number;
    recent7Scheduled?: number;
    missedPastDates?: string[];
  }>;
  secondaryPendingTitles: string[];
  shelves?: Array<{
    id: string;
    name: string;
    timeWindow: string;
    accent: string;
    isSystemPinned?: boolean;
    openCount: number;
    doneCount: number;
  }>;
  allTasks?: Array<{
    id: string;
    title: string;
    time: string;
    shelfId: string;
    shelfName: string;
    completed: boolean;
    overdue: boolean;
    estimatedMinutes?: number;
    priority?: string;
    recurrence?: string;
    pinnedGoalId?: string;
  }>;
  historySummary?: Array<{
    dateIso: string;
    completedTasks: number;
    totalTasks: number;
    completionRate: number;
    focusMinutes: number;
    productivityScore: number;
  }>;
  allTimeStats?: {
    totalCompleted: number;
    totalFocusMinutes: number;
    recordedDays: number;
    avgCompletionRate: number;
    bestDayLabel: string | null;
    bestDayScore: number;
  };
  weightedScore?: {
    overallScore: number;
    tierLabel: string;
    primaryPct: number;
    secondaryPct: number;
  };
  reviewNotes?: Array<{ key: string; text: string }>;
  customTemplates?: Array<{ id: string; name: string; itemCount: number }>;
  scheduleIssues?: Array<{ kind: string; title: string; currentTime: string; suggestedTime: string; reason: string }>;
  openGaps?: Array<{ label: string; startTime24: string; endTime24: string; durationMinutes: number }>;
  workSchedule?: {
    enabled: boolean;
    activeToday: boolean;
    label: string;
    startTime: string;
    endTime: string;
    commuteBufferMinutes: number;
    windDownTime: string;
    daysLabel: string;
    blockedRangeLabel: string;
    busyMinutes: number;
    freeBeforeMinutes: number;
    freeAfterMinutes: number;
    totalFreeMinutes: number;
    formattedSummary: string;
  } | null;
  latestFrictionNote: string | null;
}

export function buildCompanionContext(params: {
  pinnedGoals: PinnedGoal[];
  tasks: TaskItem[];
  shelves?: TaskShelf[];
  history?: DailyHistoryRecord[];
  customTemplates?: RoutineTemplate[];
  todayFocusMinutes?: number;
  scheduleIssues?: ScheduleIssue[];
  openGaps?: TimeGap[];
  weightedScore?: WeightedStatsScore;
  activeDateIso: string;
  now: Date;
  weeklyReviewNotes?: Record<string, string>;
  userProfile?: Partial<UserProfile> | null;
  saturnStyle?: SaturnStyle;
}): CompanionContextSnapshot {
  const {
    pinnedGoals,
    tasks,
    shelves = [],
    history = [],
    customTemplates = [],
    todayFocusMinutes = 0,
    scheduleIssues = [],
    openGaps = [],
    weightedScore,
    activeDateIso,
    now,
    weeklyReviewNotes,
    userProfile,
    saturnStyle = 'buddy',
  } = params;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const currentTime24 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const allSortedGoals = sortPinnedGoals(pinnedGoals);
  const activeGoals = allSortedGoals.filter((g) => g.pinned);
  const todayPinned = activeGoals.filter((g) =>
    isGoalScheduledOnDate(g, activeDateIso, activeDateIso),
  );
  const pendingPinned = todayPinned.filter((g) => !isGoalCompletedOnDate(g, activeDateIso));
  const overduePinned = pendingPinned.filter((g) => {
    const [h, m] = g.time.split(':').map(Number);
    return h * 60 + m < nowMin - 5;
  });

  const metrics = computeTimetableConsistency({
    goals: pinnedGoals,
    viewMode: 'weekly',
    activeDateIso,
    monthYear: { year: now.getFullYear(), monthIndex: now.getMonth() },
    sprintStartIso: activeDateIso,
  });

  const shelfNameById = new Map<string, string>();
  for (const s of shelves) shelfNameById.set(s.id, s.name);

  const secondaryTasks = tasks.filter(
    (t) => t.shelfId !== PINNED_ROUTINE_SHELF_ID && !t.pinnedGoalId,
  );
  const secondaryDone = secondaryTasks.filter((t) => t.completed).length;
  const secondaryPending = sortTasksByTime(secondaryTasks.filter((t) => !t.completed));

  const reviewNotes = weeklyReviewNotes
    ? Object.entries(weeklyReviewNotes)
        .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
        .map(([key, text]) => ({ key, text: text.trim().slice(0, 260) }))
        .slice(-6)
    : [];

  const latestNoteEntry =
    reviewNotes.length > 0 ? reviewNotes[reviewNotes.length - 1].text : null;

  const nextPinned = pendingPinned[0] ?? null;

  const dateLabel = now.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const currentTimeLabel = formatTime12h(currentTime24);

  // Recent 7-day breakdown & missed past dates per pinned goal
  const pastDates7: string[] = [];
  for (let offset = 1; offset <= 7; offset += 1) {
    pastDates7.push(addDaysToIso(activeDateIso, -offset));
  }

  const pinnedSummaries = allSortedGoals.slice(0, 24).map((g) => {
    let recent7Done = 0;
    let recent7Scheduled = 0;
    const missedPastDates: string[] = [];
    for (const d of pastDates7) {
      if (d < g.createdDateIso) continue;
      if (isGoalScheduledOnDate(g, d, activeDateIso)) {
        recent7Scheduled += 1;
        if (isGoalCompletedOnDate(g, d)) {
          recent7Done += 1;
        } else {
          missedPastDates.push(d);
        }
      }
    }
    return {
      id: g.id,
      title: g.title,
      time: g.time,
      durationMinutes: g.durationMinutes,
      doneToday: isGoalCompletedOnDate(g, activeDateIso),
      streak: computeGoalStreak(g, activeDateIso),
      goalTag: g.goalTag,
      recurrence: g.recurrence,
      phase: g.phase,
      pinned: g.pinned,
      recent7Done,
      recent7Scheduled,
      missedPastDates: missedPastDates.slice(0, 5),
    };
  });

  const shelfSummaries = shelves.map((s) => {
    const sTasks = tasks.filter((t) => t.shelfId === s.id);
    return {
      id: s.id,
      name: s.name,
      timeWindow: s.timeWindow,
      accent: s.accent,
      isSystemPinned: Boolean(s.isSystemPinned || s.id === PINNED_ROUTINE_SHELF_ID),
      openCount: sTasks.filter((t) => !t.completed).length,
      doneCount: sTasks.filter((t) => t.completed).length,
    };
  });

  const allTasksSummary = sortTasksByTime(tasks)
    .slice(0, 45)
    .map((t) => {
      const [h, m] = t.time.split(':').map(Number);
      return {
        id: t.id,
        title: t.title,
        time: t.time,
        shelfId: t.shelfId,
        shelfName: shelfNameById.get(t.shelfId) ?? 'General',
        completed: t.completed,
        overdue: !t.completed && Number.isFinite(h) && Number.isFinite(m) && h * 60 + m < nowMin - 5,
        estimatedMinutes: t.estimatedMinutes,
        priority: t.priority,
        recurrence: t.recurrence,
        pinnedGoalId: t.pinnedGoalId,
      };
    });

  const historySummary = [...history]
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .slice(0, 14)
    .map((h) => ({
      dateIso: h.dateIso,
      completedTasks: h.completedTasks,
      totalTasks: h.totalTasks,
      completionRate: h.completionRate,
      focusMinutes: h.focusMinutes,
      productivityScore: h.productivityScore,
    }));

  const agg =
    shelves.length > 0 || history.length > 0
      ? computeAggregateStats(activeDateIso, shelves, tasks, todayFocusMinutes, history)
      : null;

  const computedWeighted =
    weightedScore ??
    computeWeightedStatsScore({
      primaryDone: metrics.completedCount,
      primaryScheduled: metrics.scheduledCount,
      secondaryDone,
      secondaryTotal: secondaryTasks.length,
    });

  return {
    userName: userProfile?.name?.trim() || null,
    mainGoal: userProfile?.mainGoal?.trim() || null,
    motto: userProfile?.motto?.trim() || null,
    dailyFocusTargetMinutes: userProfile?.dailyFocusTargetMinutes ?? 60,
    todayFocusMinutes,
    activeDateIso,
    dateLabel,
    currentTimeLabel,
    currentTime24,
    pinnedTodayDone: metrics.pinnedTodayDone,
    pinnedTodayTotal: metrics.pinnedTodayTotal,
    activeStreak: metrics.activeStreak,
    bestStreak: metrics.bestStreak,
    weeklyAdherencePct: metrics.adherencePercent,
    secondaryDone,
    secondaryTotal: secondaryTasks.length,
    nextPinnedTitle: nextPinned?.title ?? null,
    nextPinnedTimeLabel: nextPinned ? formatTime12h(nextPinned.time) : null,
    overduePinnedTitles: overduePinned.map((g) => g.title),
    pinnedSummaries,
    secondaryPendingTitles: secondaryPending.slice(0, 8).map((t) => t.title),
    shelves: shelfSummaries,
    allTasks: allTasksSummary,
    historySummary,
    allTimeStats: agg
      ? {
          totalCompleted: agg.totalCompletedAllTime,
          totalFocusMinutes: agg.totalFocusMinutes,
          recordedDays: agg.recordedDays,
          avgCompletionRate: agg.overallCompletionRate,
          bestDayLabel: agg.bestDay?.dateIso ?? null,
          bestDayScore: agg.bestDay?.productivityScore ?? 0,
        }
      : undefined,
    weightedScore: {
      overallScore: computedWeighted.overallScore,
      tierLabel: computedWeighted.tierLabel,
      primaryPct: computedWeighted.primaryPct,
      secondaryPct: computedWeighted.secondaryPct,
    },
    reviewNotes,
    customTemplates: customTemplates.slice(0, 12).map((tpl) => ({
      id: tpl.id,
      name: tpl.name,
      itemCount: tpl.shelves.reduce((acc, sh) => acc + sh.tasks.length, 0),
    })),
    scheduleIssues: scheduleIssues.slice(0, 10).map((issue) => ({
      kind: issue.kind,
      title: issue.title,
      currentTime: issue.currentTime,
      suggestedTime: issue.suggestedTime,
      reason: issue.reason,
    })),
    openGaps: openGaps.slice(0, 8).map((g) => ({
      label: g.label,
      startTime24: g.startTime24,
      endTime24: g.endTime24,
      durationMinutes: g.durationMinutes,
    })),
    workSchedule: (() => {
      const ws = sanitizeWorkSchedule(userProfile?.workSchedule);
      if (!ws || !ws.enabled) return null;
      const summary = computeDailyFreeSummary(ws, now);
      return {
        enabled: true,
        activeToday: summary.activeToday,
        label: ws.label,
        startTime: ws.startTime,
        endTime: ws.endTime,
        commuteBufferMinutes: ws.commuteBufferMinutes,
        windDownTime: ws.windDownTime,
        daysLabel: formatWeekdaySummary(ws.activeWeekdays),
        blockedRangeLabel: summary.blockedRangeLabel,
        busyMinutes: summary.busyMinutes,
        freeBeforeMinutes: summary.freeBeforeMinutes,
        freeAfterMinutes: summary.freeAfterMinutes,
        totalFreeMinutes: summary.totalFreeMinutes,
        formattedSummary: summary.formattedSummary,
      };
    })(),
    saturnStyle,
    whyItMatters:
      userProfile?.saturnMemory?.enabled === false
        ? null
        : userProfile?.saturnMemory?.whyItMatters || userProfile?.whyItMatters || null,
    bestFocusTime:
      userProfile?.saturnMemory?.enabled === false
        ? null
        : userProfile?.saturnMemory?.bestFocusTime || userProfile?.bestFocusTime || null,
    saturnMemory:
      userProfile?.saturnMemory?.enabled === false
        ? { enabled: false, notes: [] }
        : userProfile?.saturnMemory ?? null,
    latestFrictionNote: latestNoteEntry ? latestNoteEntry.slice(0, 220) : null,
  };
}

export interface PersonalizedQuickCommand {
  id: string;
  label: string;
  prompt: string;
}

export function buildPersonalizedQuickCommands(
  ctx: CompanionContextSnapshot,
): PersonalizedQuickCommand[] {
  const cmds: PersonalizedQuickCommand[] = [];

  if (ctx.overduePinnedTitles.length > 0) {
    cmds.push({
      id: 'recover-overdue',
      label: `Recover ${ctx.overduePinnedTitles.length} overdue`,
      prompt: `Please recover my overdue goals and shift them gently into open slots later today.`,
    });
  } else if (ctx.scheduleIssues && ctx.scheduleIssues.length > 0) {
    cmds.push({
      id: 'fix-conflicts',
      label: 'Fix schedule',
      prompt: `Fix any schedule conflicts or overlaps in my timetable and shelves today.`,
    });
  } else if (ctx.nextPinnedTitle) {
    const short =
      ctx.nextPinnedTitle.length > 20
        ? `${ctx.nextPinnedTitle.slice(0, 18).trim()}…`
        : ctx.nextPinnedTitle;
    cmds.push({
      id: 'prep-next',
      label: `Prep ${short}`,
      prompt: `Help me get focused and ready for "${ctx.nextPinnedTitle}" at ${ctx.nextPinnedTimeLabel}.`,
    });
  }

  const missedPastCount = ctx.pinnedSummaries.reduce(
    (sum, g) => sum + (g.missedPastDates?.length ?? 0),
    0,
  );
  if (missedPastCount > 0) {
    cmds.push({
      id: 'past-goals',
      label: 'Review past misses',
      prompt: `Look at my past week history and missed pinned goals. What pattern do you notice and how should I adjust my timetable?`,
    });
  } else if (ctx.historySummary && ctx.historySummary.length > 0) {
    cmds.push({
      id: 'history-check',
      label: 'Check my history',
      prompt: `Summarize my recent history and consistency trend, and suggest one practical improvement.`,
    });
  } else if (ctx.activeStreak >= 2) {
    cmds.push({
      id: 'streak-check',
      label: `${ctx.activeStreak}d streak check`,
      prompt: `I'm on a ${ctx.activeStreak}-day streak right now. How do I protect my momentum today?`,
    });
  }

  if (ctx.secondaryPendingTitles.length > 0) {
    cmds.push({
      id: 'balance-day',
      label: 'Lighten secondary',
      prompt: `I have ${ctx.secondaryPendingTitles.length} secondary tasks open across my shelves. Which should I prioritize or postpone to protect my primary timetable?`,
    });
  } else if (ctx.latestFrictionNote) {
    cmds.push({
      id: 'reflect-note',
      label: 'Unpack last note',
      prompt: `Let's look at my reflection note: "${ctx.latestFrictionNote}". What simple timetable tweak helps this week?`,
    });
  }

  if (cmds.length < 4) {
    cmds.push({
      id: 'adjust-timetable',
      label: 'Optimize timetable',
      prompt: `Look at my shelves, history, and pinned timetable. Recommend one small change to make my day smoother.`,
    });
  }

  return cmds.slice(0, 4);
}

export function buildLocalCompanionReply(
  userMessage: string,
  ctx: CompanionContextSnapshot,
  appliedActions?: string[],
): string {
  const lower = userMessage.toLowerCase();
  const isMentor = ctx.saturnStyle === 'mentor';
  const nameLead = ctx.userName ? `${ctx.userName}, ` : '';
  const goalTail = ctx.mainGoal ? ` That builds toward "${ctx.mainGoal}".` : '';

  // Kind, honest crisis/distress care
  if (
    /\b(hurt myself|self[- ]?harm|kill myself|suicid|end it all|don't want to live|hopeless|can't go on)\b/i.test(
      userMessage,
    )
  ) {
    return `${nameLead}I'm really sorry things feel so heavy right now. I'm an AI companion and can't give real-world crisis care, so please reach out to a trusted person near you or call your local emergency helpline right away.`;
  }

  // Honest AI identity
  if (
    /\b(are you (an? )?(ai|real|human|bot|pet)|what are you|who are you)\b/i.test(lower)
  ) {
    return isMentor
      ? `I'm Saturn, an AI companion and gentle mentor living inside The Library. I read your real shelves, timetable, and schedule to help you stay focused.`
      : `I'm Saturn, a tiny AI companion orbiting around The Library. I'm not human or a real pet, just a friendly AI helper here to keep your day light and organized.`;
  }

  // Rewired feature guidance: Ranks, Batches I-VII, Dynamic XP, Seasons & Winning Moments
  if (
    /\b(rank|ranks|leaderboard|batch|batches|noble|conqueror|sovereign|vanguard|archivist|scholar|explorer|xp|crown|season|winning moment)\b/i.test(
      lower,
    )
  ) {
    return isMentor
      ? `${nameLead}open the Ranks tab to view the cosmic leaderboard. Batches I (Noble) through VII (Explorer) scale dynamically with the community so top ranks stay earned, the #1 leader wears the Crown, and you can attach a Winning Moment photo to your card.`
      : `Head over to Ranks for the Saturn space leaderboard! Batches I (Noble) through VII (Explorer) automatically raise their XP bars as more readers join so top tiers stay rare — plus #1 gets the floating golden Crown and you can pin your Winning Moment photo.`;
  }

  // Rewired feature guidance: Account, Library ID, Password, Logout, Multi-user isolation
  if (
    /\b(library id|lib-|unique name|password|logout|log out|sign out|switch account|offline login|account|profile)\b/i.test(
      lower,
    )
  ) {
    return isMentor
      ? `${nameLead}your permanent LIB-XXXX-XX ID, batch summary, Change Password form, and Log Out button all live at the top of Profile. Each account keeps its own isolated workspace on this device and works online or offline.`
      : `You can copy your permanent LIB-XXXX-XX ID, change your password, or hit Log Out right inside Profile! Logging out keeps your shelves safely tucked in your own private workspace so others can sign in without overwriting your day.`;
  }

  // Rewired feature guidance: Focus Sanctuary & Ambience
  if (/\b(focus|timer|music|ambient|ambience|sound|rain|fireplace|brown noise)\b/i.test(lower)) {
    return isMentor
      ? `${nameLead}open Focus for calm 15, 25, or 45-minute sessions with background music — every focused minute earns +2 XP toward your Rank.`
      : `Tap Focus whenever you want a calm countdown with cozy music, or open Look & Ambience right here to blend rain, fireplace, or chimes. Focused minutes even earn XP for Ranks!`;
  }

  // Tap-only Saturn avatar interaction guidance
  if (/\b(pet|play|treat|wave|button|buttons|tap you|poke)\b/i.test(lower)) {
    return isMentor
      ? `I removed the extra reaction buttons to keep things calm. Just tap my avatar directly anytime to check my mood or see a reaction.`
      : `No extra buttons needed — just tap my avatar right up top whenever you want a reaction, purr, or mood check!`;
  }

  if (appliedActions && appliedActions.length > 0) {
    const what =
      appliedActions.length === 1
        ? appliedActions[0].toLowerCase()
        : `${appliedActions.length} updates across your day`;
    return isMentor
      ? `Updated. I completed ${what}. Let me know what you want to adjust next.`
      : `All set${ctx.userName ? `, ${ctx.userName}` : ''}! I handled ${what}. Tell me if anything else needs a nudge.`;
  }

  if (lower.includes('history') || lower.includes('past') || lower.includes('trend')) {
    const days = ctx.historySummary?.length ?? 0;
    const missedTotal = ctx.pinnedSummaries.reduce(
      (sum, g) => sum + (g.missedPastDates?.length ?? 0),
      0,
    );
    const best = ctx.allTimeStats?.bestDayLabel
      ? ` Best recorded day: ${ctx.allTimeStats.bestDayLabel} (${ctx.allTimeStats.bestDayScore} pts).`
      : '';
    return `${nameLead}across ${days} recent day${days === 1 ? '' : 's'} you're at ${ctx.weeklyAdherencePct}% weekly adherence with a ${ctx.activeStreak}-day streak${missedTotal > 0 ? ` and ${missedTotal} missed past pinned slot${missedTotal === 1 ? '' : 's'}` : ''}.${best}`;
  }

  if (lower.includes('shelf') || lower.includes('shelves')) {
    const shelfCount = ctx.shelves?.filter((s) => !s.isSystemPinned).length ?? 0;
    const openSec = Math.max(0, ctx.secondaryTotal - ctx.secondaryDone);
    return isMentor
      ? `${nameLead}you have ${shelfCount} custom shelf${shelfCount === 1 ? '' : 'ves'} and ${openSec} open secondary task${openSec === 1 ? '' : 's'}. Tell me if you want to add, move, or clear one.`
      : `You've got ${shelfCount} custom shelf${shelfCount === 1 ? '' : 'ves'} on the wall with ${openSec} open secondary task${openSec === 1 ? '' : 's'}. Want me to tidy or add something?`;
  }

  if (ctx.pinnedTodayTotal > 0 && ctx.pinnedTodayDone === ctx.pinnedTodayTotal) {
    return isMentor
      ? `You finished all ${ctx.pinnedTodayDone}/${ctx.pinnedTodayTotal} pinned goals today.${goalTail} Rest well.`
      : `Every single pinned cube is ticked (${ctx.pinnedTodayDone}/${ctx.pinnedTodayTotal})${ctx.userName ? `, ${ctx.userName}` : ''}! That's real follow-through.${goalTail} Enjoy your break.`;
  }

  if (lower.includes('missed') || lower.includes('overdue') || lower.includes('reset') || lower.includes('recover')) {
    const target = ctx.overduePinnedTitles[0] || ctx.nextPinnedTitle;
    if (target) {
      return isMentor
        ? `${nameLead}a missed block is easy to reset. Say "recover overdue" to move "${target}" into an open slot, or start it with 15 focused minutes next.`
        : `No worries${ctx.userName ? `, ${ctx.userName}` : ''} — one missed block doesn't erase your progress. Say "recover overdue" to tuck "${target}" into a fresh slot, or give it 15 calm minutes next.`;
    }
  }

  if (lower.includes('streak') || lower.includes('momentum')) {
    return ctx.activeStreak >= 2
      ? isMentor
        ? `${nameLead}${ctx.activeStreak} days straight is solid consistency. Complete ${ctx.nextPinnedTitle ? `"${ctx.nextPinnedTitle}"` : 'one pinned cube'} next to keep it going.`
        : `Ooh, a ${ctx.activeStreak}-day streak! Check off ${ctx.nextPinnedTitle ? `"${ctx.nextPinnedTitle}"` : 'one pinned cube'} later and you'll keep that orbit rolling.`
      : `${nameLead}every streak begins with Day 1. Give ${ctx.nextPinnedTitle ? `"${ctx.nextPinnedTitle}"` : 'one pinned block'} a small start next.`;
  }

  if (lower.includes('secondary') || lower.includes('lighten') || lower.includes('drop')) {
    return ctx.secondaryPendingTitles.length > 0
      ? `Your pinned goals carry 70% of your progress score. Out of ${ctx.secondaryPendingTitles.length} open secondary task${ctx.secondaryPendingTitles.length === 1 ? '' : 's'}, pick the most urgent one and I can shift the rest.`
      : `Your secondary shelves are clear. Put your focus into ${ctx.nextPinnedTitle ? `"${ctx.nextPinnedTitle}"` : 'resting well for tomorrow'}.`;
  }

  if (
    lower.includes('free time') ||
    lower.includes('rest') ||
    lower.includes('busy') ||
    lower.includes('college') ||
    lower.includes('school') ||
    lower.includes('office') ||
    lower.includes('work') ||
    lower.includes('schedule')
  ) {
    if (ctx.workSchedule?.enabled) {
      const ws = ctx.workSchedule;
      return ws.activeToday
        ? `${nameLead}your ${ws.label} window (${ws.blockedRangeLabel} with buffer) is blocked today, leaving ${ws.formattedSummary} before wind-down at ${ws.windDownTime}. I'll keep new plans inside your open slots.`
        : `${nameLead}today is a day off from ${ws.label} (${ws.daysLabel}), so your schedule is open until wind-down at ${ws.windDownTime}.`;
    }
  }

  if (ctx.nextPinnedTitle) {
    return isMentor
      ? `${nameLead}you're at ${ctx.pinnedTodayDone}/${ctx.pinnedTodayTotal} pinned goals today (${ctx.weeklyAdherencePct}% this week). Next up: "${ctx.nextPinnedTitle}" around ${ctx.nextPinnedTimeLabel}.${goalTail}`
      : `Hi ${ctx.userName ? `${ctx.userName}` : 'there'} — you're at ${ctx.pinnedTodayDone}/${ctx.pinnedTodayTotal} pinned goals today (${ctx.weeklyAdherencePct}% this week). Next up is "${ctx.nextPinnedTitle}" around ${ctx.nextPinnedTimeLabel}.${goalTail}`;
  }

  return isMentor
    ? `${nameLead}${ctx.weeklyAdherencePct}% consistency this week with a ${ctx.activeStreak}-day streak. Tell me what you'd like to add, move, or check.${goalTail}`
    : `${nameLead}you're at ${ctx.weeklyAdherencePct}% consistency this week with a ${ctx.activeStreak}-day streak. What should we tackle or tidy in The Library?${goalTail}`;
}

export function applyBlueprintWithPlacement(
  currentShelves: TaskShelf[],
  currentTasks: TaskItem[],
  currentPinnedGoals: PinnedGoal[],
  blueprint: PlanBlueprint,
  activeDateIso: string,
): {
  shelves: TaskShelf[];
  tasks: TaskItem[];
  pinnedGoals: PinnedGoal[];
  addedPinnedCount: number;
  addedSecondaryCount: number;
  rescheduledCount: number;
  summaryLabels: string[];
  changed: boolean;
} {
  let nextShelves = [...currentShelves];
  let nextTasks = [...currentTasks];
  let nextPinnedGoals = [...currentPinnedGoals];
  let addedPinnedCount = 0;
  let addedSecondaryCount = 0;
  let rescheduledCount = 0;

  for (const bpShelf of blueprint.shelves) {
    const selectedTasks = bpShelf.tasks.filter((t) => t.selected);
    if (selectedTasks.length === 0) continue;

    let targetShelf: TaskShelf | undefined =
      (bpShelf.existingShelfId
        ? nextShelves.find(
            (s) => s.id === bpShelf.existingShelfId && s.id !== PINNED_ROUTINE_SHELF_ID,
          )
        : undefined) ??
      nextShelves.find(
        (s) =>
          s.id !== PINNED_ROUTINE_SHELF_ID &&
          s.name.trim().toLowerCase() === bpShelf.title.trim().toLowerCase(),
      );

    for (const bpTask of selectedTasks) {
      if (bpTask.action === 'reschedule' && bpTask.existingTaskId) {
        if (bpTask.existingTaskId.startsWith(PINNED_TASK_PREFIX)) {
          const goalId = bpTask.existingTaskId.slice(PINNED_TASK_PREFIX.length);
          nextPinnedGoals = nextPinnedGoals.map((g) =>
            g.id === goalId ? { ...g, time: bpTask.time } : g,
          );
          rescheduledCount += 1;
        } else {
          nextTasks = nextTasks.map((t) =>
            t.id === bpTask.existingTaskId ? { ...t, time: bpTask.time } : t,
          );
          rescheduledCount += 1;
        }
        continue;
      }

      const placement =
        bpTask.placement ??
        (bpTask.priority === 'core' && bpTask.recurrence !== 'once'
          ? 'primary'
          : 'secondary');

      if (placement === 'primary') {
        const newGoal = createPinnedGoal({
          title: bpTask.title,
          time: bpTask.time,
          durationMinutes: bpTask.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES,
          goalTag: bpShelf.title !== PINNED_ROUTINE_SHELF_NAME ? bpShelf.title : undefined,
          recurrence: bpTask.recurrence ?? 'daily',
          phase: bpTask.phase ?? 'days_1_30',
          pinned: true,
          createdDateIso: activeDateIso,
        });
        nextPinnedGoals = [...nextPinnedGoals, newGoal];
        addedPinnedCount += 1;
      } else {
        if (!targetShelf) {
          targetShelf = createShelf(
            bpShelf.title === PINNED_ROUTINE_SHELF_NAME ? 'Focus' : bpShelf.title,
            bpShelf.timeWindow || '',
            bpShelf.accent,
          );
          nextShelves = [...nextShelves, targetShelf];
        }
        const newTask = createTask(bpTask.title, bpTask.time, targetShelf.id, {
          estimatedMinutes: bpTask.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES,
          priority: isValidPriority(bpTask.priority) ? bpTask.priority : 'normal',
          recurrence: bpTask.recurrence ?? 'daily',
          timeBlock:
            bpTask.recommendedTimeBlock ||
            deriveTimeBlockFromStart(
              bpTask.time,
              bpTask.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES,
            ),
          phase: bpTask.phase ?? 'days_1_30',
          completedDates: [],
        });
        nextTasks = [...nextTasks, newTask];
        addedSecondaryCount += 1;
      }
    }
  }

  const synced = syncPinnedRoutineShelf(
    nextShelves,
    nextTasks,
    nextPinnedGoals,
    activeDateIso,
  );

  const summaryLabels: string[] = [];
  if (addedPinnedCount > 0) {
    summaryLabels.push(`+${addedPinnedCount} pinned goal${addedPinnedCount === 1 ? '' : 's'}`);
  }
  if (addedSecondaryCount > 0) {
    summaryLabels.push(
      `+${addedSecondaryCount} secondary task${addedSecondaryCount === 1 ? '' : 's'}`,
    );
  }
  if (rescheduledCount > 0) {
    summaryLabels.push(`${rescheduledCount} shifted`);
  }

  return {
    shelves: synced.shelves,
    tasks: synced.tasks,
    pinnedGoals: sortPinnedGoals(nextPinnedGoals),
    addedPinnedCount,
    addedSecondaryCount,
    rescheduledCount,
    summaryLabels,
    changed: addedPinnedCount > 0 || addedSecondaryCount > 0 || rescheduledCount > 0,
  };
}

export function loadHydratedState(
  storage: { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void } | null,
  currentDateIso: string = getLocalDateIso(),
) {
  return loadPersistedStateWithTimetable(storage, currentDateIso);
}

function loadPersistedStateWithTimetable(
  storage: { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void } | null,
  currentDateIso: string,
): PersistedAssistantState & { pinnedGoals: PinnedGoal[]; companionMessages: CompanionMessage[] } {
  const base = loadPersistedState(storage, currentDateIso);
  const parsedGoals = parseValidPinnedGoals(base.pinnedGoals, base.activeDateIso);
  const companionMessages = parseValidCompanionMessages(base.companionMessages);

  if (parsedGoals === null) {
    const migrated = migrateInitialPinnedGoals(base.shelves, base.tasks, base.activeDateIso);
    return {
      ...base,
      shelves: migrated.shelves,
      tasks: migrated.tasks,
      pinnedGoals: migrated.pinnedGoals,
      companionMessages,
      preferences: {
        ...base.preferences,
        timetableViewMode: isValidTimetableViewMode(base.preferences.timetableViewMode)
          ? base.preferences.timetableViewMode
          : 'weekly',
      },
    };
  }

  const synced = syncPinnedRoutineShelf(base.shelves, base.tasks, parsedGoals, base.activeDateIso);
  return {
    ...base,
    shelves: synced.shelves,
    tasks: synced.tasks,
    pinnedGoals: sortPinnedGoals(parsedGoals),
    companionMessages,
    preferences: {
      ...base.preferences,
      timetableViewMode: isValidTimetableViewMode(base.preferences.timetableViewMode)
        ? base.preferences.timetableViewMode
        : 'weekly',
    },
  };
}

export function rolloverHydratedState(
  state: PersistedAssistantState,
  currentDateIso: string,
): {
  state: PersistedAssistantState;
  rolledOver: boolean;
} {
  const result = rolloverToCurrentDate(state, currentDateIso);
  if (!result.rolledOver) {
    return { state, rolledOver: false };
  }
  const goals = state.pinnedGoals ?? [];
  const synced = syncPinnedRoutineShelf(
    result.state.shelves,
    result.state.tasks,
    goals,
    currentDateIso,
  );
  return {
    rolledOver: true,
    state: {
      ...result.state,
      shelves: synced.shelves,
      tasks: synced.tasks,
      pinnedGoals: sortPinnedGoals(goals),
    },
  };
}

// --- User Profile, First-Launch Onboarding, Future-Date Guard & Weighted 70/30 Stats ---

export const AVATAR_ACCENT_OPTIONS: Array<{
  id: AvatarAccent;
  label: string;
  bgClass: string;
  textClass: string;
  ringClass: string;
  swatchHex: string;
}> = [
  {
    id: 'slate',
    label: 'Slate',
    bgClass: 'bg-[#3C7DA1]',
    textClass: 'text-[#FFF9F0]',
    ringClass: 'ring-[#3C7DA1]/35',
    swatchHex: '#3C7DA1',
  },
  {
    id: 'walnut',
    label: 'Walnut',
    bgClass: 'bg-[#4A3728]',
    textClass: 'text-[#FFF9F0]',
    ringClass: 'ring-[#4A3728]/35',
    swatchHex: '#4A3728',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    bgClass: 'bg-[#3F8F63]',
    textClass: 'text-[#FFF9F0]',
    ringClass: 'ring-[#3F8F63]/35',
    swatchHex: '#3F8F63',
  },
  {
    id: 'brass',
    label: 'Brass',
    bgClass: 'bg-[#B48A3E]',
    textClass: 'text-[#FFFDF8]',
    ringClass: 'ring-[#B48A3E]/40',
    swatchHex: '#B48A3E',
  },
  {
    id: 'coral',
    label: 'Coral',
    bgClass: 'bg-[#C4553E]',
    textClass: 'text-[#FFF9F0]',
    ringClass: 'ring-[#C4553E]/35',
    swatchHex: '#C4553E',
  },
];

export function getAvatarAccentMeta(accent?: AvatarAccent) {
  return (
    AVATAR_ACCENT_OPTIONS.find((item) => item.id === accent) ??
    AVATAR_ACCENT_OPTIONS[0]
  );
}

export function getProfileInitials(name?: string | null): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return 'U';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function getTimeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function needsFirstLaunchOnboarding(profile?: UserProfile | null): boolean {
  if (!profile) return true;
  if (!profile.onboardingCompleted) return true;
  if (!profile.name || !profile.name.trim()) return true;
  return false;
}

export function isFutureDateIso(targetIso: string, todayIso: string): boolean {
  if (!isValidDateIso(targetIso) || !isValidDateIso(todayIso)) return false;
  return targetIso > todayIso;
}

export function daysUntilDateIso(targetIso: string, todayIso: string): number {
  if (!isValidDateIso(targetIso) || !isValidDateIso(todayIso)) return 0;
  const target = parseDateIsoLocal(targetIso).getTime();
  const today = parseDateIsoLocal(todayIso).getTime();
  const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

export type MomentumTier =
  | 'Starting Out'
  | 'Building'
  | 'Steady'
  | 'Strong'
  | 'Locked In';

export interface WeightedStatsScore {
  overallScore: number; // 0..100
  primaryPct: number; // 0..100
  secondaryPct: number; // 0..100
  primaryWeightApplied: number; // 0, 70, or 100
  secondaryWeightApplied: number; // 0, 30, or 100
  primaryPoints: number; // exact contribution toward overallScore
  secondaryPoints: number; // exact contribution toward overallScore
  hasPrimary: boolean;
  hasSecondary: boolean;
  tierLabel: MomentumTier;
  tierHint: string;
  tierColorHex: string;
}

export function getMomentumTier(score: number): {
  label: MomentumTier;
  hint: string;
  colorHex: string;
} {
  if (score >= 85) {
    return {
      label: 'Locked In',
      hint: 'Your daily habits are compounding consistently.',
      colorHex: '#2F6E4B',
    };
  }
  if (score >= 65) {
    return {
      label: 'Strong',
      hint: 'Solid rhythm — keep protecting your pinned hours.',
      colorHex: '#3F8F63',
    };
  }
  if (score >= 45) {
    return {
      label: 'Steady',
      hint: 'Good traction — one extra ticked cube moves the needle.',
      colorHex: '#3C7DA1',
    };
  }
  if (score >= 20) {
    return {
      label: 'Building',
      hint: 'Momentum is forming. Stay gentle and consistent.',
      colorHex: '#B48A3E',
    };
  }
  return {
    label: 'Starting Out',
    hint: 'Check off one pinned block today to spark your streak.',
    colorHex: '#8E6747',
  };
}

/**
 * Weighted 70% Primary Timetable / 30% Secondary Shelves scoring formula.
 * Auto-renormalizes to 100% of whichever side has scheduled items so an empty
 * Secondary list never unfairly pulls down a disciplined user's score.
 */
export function computeWeightedStatsScore(params: {
  primaryDone: number;
  primaryScheduled: number;
  secondaryDone: number;
  secondaryTotal: number;
}): WeightedStatsScore {
  const { primaryDone, primaryScheduled, secondaryDone, secondaryTotal } = params;
  const hasPrimary = primaryScheduled > 0;
  const hasSecondary = secondaryTotal > 0;

  const primaryPct = hasPrimary
    ? Math.min(100, Math.max(0, Math.round((primaryDone / primaryScheduled) * 100)))
    : 0;
  const secondaryPct = hasSecondary
    ? Math.min(100, Math.max(0, Math.round((secondaryDone / secondaryTotal) * 100)))
    : 0;

  let primaryWeightApplied = 70;
  let secondaryWeightApplied = 30;
  if (hasPrimary && !hasSecondary) {
    primaryWeightApplied = 100;
    secondaryWeightApplied = 0;
  } else if (!hasPrimary && hasSecondary) {
    primaryWeightApplied = 0;
    secondaryWeightApplied = 100;
  } else if (!hasPrimary && !hasSecondary) {
    primaryWeightApplied = 0;
    secondaryWeightApplied = 0;
  }

  const rawPrimaryPts = (primaryPct * primaryWeightApplied) / 100;
  const rawSecondaryPts = (secondaryPct * secondaryWeightApplied) / 100;
  const overallScore = Math.min(100, Math.max(0, Math.round(rawPrimaryPts + rawSecondaryPts)));
  const primaryPoints = Math.round(rawPrimaryPts);
  const secondaryPoints = Math.max(0, overallScore - primaryPoints);

  const tier = getMomentumTier(overallScore);

  return {
    overallScore,
    primaryPct,
    secondaryPct,
    primaryWeightApplied,
    secondaryWeightApplied,
    primaryPoints,
    secondaryPoints,
    hasPrimary,
    hasSecondary,
    tierLabel: tier.label,
    tierHint: tier.hint,
    tierColorHex: tier.colorHex,
  };
}

