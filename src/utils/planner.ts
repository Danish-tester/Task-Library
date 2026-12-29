import type {
  BlueprintPhaseMeta,
  BlueprintShelfItem,
  BlueprintTaskItem,
  PlanBlueprint,
  PlannerViewMode,
  RoutineTemplate,
  ScheduleIssue,
  ShelfAccent,
  TaskItem,
  TaskPhase,
  TaskPriority,
  TaskRecurrence,
  TaskShelf,
  TimeGap,
  WorkSchedule,
} from '../types/assistant';
import {
  doesTimeOverlapBusyWindow,
  getEffectiveBusyIntervalMinutes,
} from './workSchedule';
import {
  computeTaskStreak,
  createShelf,
  createTask,
  deriveTimeBlockFromStart,
  formatTime12h,
  getLocalDateIso,
  isTaskCompletedOnDate,
  isTaskScheduledOnDate,
  isValidAccent,
  isValidPriority,
  isValidRecurrence,
  isValidTaskPhase,
  isValidTime24,
  openOnlyShelf,
  parseDateIsoLocal,
  sortTasksByTime,
  toggleTaskCompletion,
} from './schedule';

export { toggleTaskCompletion };

export const DEFAULT_BLOCK_MINUTES = 30;
export const TIGHT_GAP_THRESHOLD_MINUTES = 15;
export const MIN_FREE_GAP_MINUTES = 25;
export const DAY_WINDOW_START_MINUTES = 7 * 60; // 7:00 AM
export const DAY_WINDOW_END_MINUTES = 23 * 60; // 11:00 PM

export function time24ToMinutes(time24: string): number {
  if (!isValidTime24(time24)) return 0;
  const [h, m] = time24.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime24(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 55, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function roundUpToNext5Min(date: Date): number {
  const raw = date.getHours() * 60 + date.getMinutes();
  const remainder = raw % 5;
  const next = remainder === 0 ? raw + 5 : raw + (5 - remainder);
  return Math.min(23 * 60 + 50, next);
}

export function formatDurationCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function nudgeTime24(time24: string, deltaMinutes: number): string {
  const base = time24ToMinutes(time24);
  return minutesToTime24(base + deltaMinutes);
}

export function hasTimeConflict(
  time24: string,
  tasks: TaskItem[],
  excludeTaskId?: string,
): TaskItem | null {
  const candidate = time24ToMinutes(time24);
  for (const task of tasks) {
    if (task.completed || (excludeTaskId && task.id === excludeTaskId)) {
      continue;
    }
    const existing = time24ToMinutes(task.time);
    if (Math.abs(candidate - existing) < TIGHT_GAP_THRESHOLD_MINUTES) {
      return task;
    }
  }
  return null;
}

export const BUILT_IN_TEMPLATES: RoutineTemplate[] = [
  {
    id: 'tpl-study-session',
    name: 'Study Session',
    description: 'Warm up, focused reading, practice drills, and quick recap.',
    accent: 'indigo',
    builtIn: true,
    estimatedMinutes: 120,
    shelves: [
      {
        title: 'Study Session',
        accent: 'indigo',
        timeWindow: '2h block',
        tasks: [
          { offsetMinutes: 0, title: 'Review notes & goals', note: 'Skim headings first' },
          { offsetMinutes: 30, title: 'Deep reading block', note: 'Highlight key concepts' },
          { offsetMinutes: 70, title: 'Practice questions', note: 'Test without notes' },
          { offsetMinutes: 100, title: 'Summarize & pack up', note: 'Write 3 takeaways' },
        ],
      },
    ],
  },
  {
    id: 'tpl-deep-focus',
    name: 'Deep Focus Day',
    description: 'Clear morning kickoff with protected maker blocks and review.',
    accent: 'teal',
    builtIn: true,
    estimatedMinutes: 180,
    shelves: [
      {
        title: 'Deep Focus',
        accent: 'teal',
        timeWindow: '3h block',
        tasks: [
          { offsetMinutes: 0, title: 'Pick top 1 priority', note: 'Mute non-essential alerts' },
          { offsetMinutes: 20, title: 'First deep work sprint', note: '45 min uninterrupted' },
          { offsetMinutes: 75, title: 'Walk & hydrate break', note: 'Step away from screen' },
          { offsetMinutes: 100, title: 'Second maker sprint', note: 'Finish core milestone' },
          { offsetMinutes: 155, title: 'Wrap-up log & next step' },
        ],
      },
    ],
  },
  {
    id: 'tpl-evening-reset',
    name: 'Evening Reset',
    description: 'Tidy space, prep tomorrow, unplug calmly, and read.',
    accent: 'emerald',
    builtIn: true,
    estimatedMinutes: 90,
    shelves: [
      {
        title: 'Evening Reset',
        accent: 'emerald',
        timeWindow: '1.5h wind-down',
        tasks: [
          { offsetMinutes: 0, title: 'Tidy desk & reset shelf' },
          { offsetMinutes: 25, title: 'Plan tomorrow top 3' },
          { offsetMinutes: 50, title: 'Light reading or journal' },
          { offsetMinutes: 75, title: 'Screens away & rest' },
        ],
      },
    ],
  },
  {
    id: 'tpl-errand-run',
    name: 'Errand Run',
    description: 'Batch quick calls, pickups, and home drop-off efficiently.',
    accent: 'amber',
    builtIn: true,
    estimatedMinutes: 105,
    shelves: [
      {
        title: 'Errands',
        accent: 'amber',
        timeWindow: 'Batched trip',
        tasks: [
          { offsetMinutes: 0, title: 'Check list & bag items' },
          { offsetMinutes: 25, title: 'Confirm appointments & calls' },
          { offsetMinutes: 55, title: 'Pickups & groceries stop' },
          { offsetMinutes: 85, title: 'Drop off & unpack at home' },
        ],
      },
    ],
  },
];

export interface DayTimelineSummary {
  windowStartMinutes: number;
  windowEndMinutes: number;
  scheduledMinutes: number;
  openMinutes: number;
  gaps: TimeGap[];
  busyBlocks: Array<{
    taskId: string;
    title: string;
    startMinutes: number;
    endMinutes: number;
    status: 'completed' | 'overdue' | 'upcoming';
  }>;
}

export function findDayTimeGaps(
  tasks: TaskItem[],
  now: Date,
  blockMinutes: number = DEFAULT_BLOCK_MINUTES,
  workSchedule?: WorkSchedule | null,
): DayTimelineSummary {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const busyWindow = getEffectiveBusyIntervalMinutes(workSchedule, now);
  const windowStart = Math.max(
    DAY_WINDOW_START_MINUTES,
    Math.min(20 * 60, Math.floor(nowMinutes / 30) * 30),
  );
  const windowEnd = busyWindow
    ? Math.max(windowStart + 30, Math.min(DAY_WINDOW_END_MINUTES, busyWindow.windDownMinutes))
    : DAY_WINDOW_END_MINUTES;

  const sorted = sortTasksByTime(tasks);
  const busyBlocks = sorted
    .map((task) => {
      const start = time24ToMinutes(task.time);
      const dur = task.estimatedMinutes ?? blockMinutes;
      const end = Math.min(23 * 60 + 55, start + dur);
      const status: 'completed' | 'overdue' | 'upcoming' = task.completed
        ? 'completed'
        : start < nowMinutes
          ? 'overdue'
          : 'upcoming';
      return {
        taskId: task.id,
        title: task.title,
        startMinutes: start,
        endMinutes: end,
        status,
      };
    })
    .filter((b) => b.endMinutes > DAY_WINDOW_START_MINUTES && b.startMinutes < windowEnd);

  // Merge active (open, non-overdue or remaining) occupied intervals + working day busy window forward from windowStart
  const upcomingIntervals = busyBlocks
    .filter((b) => b.status !== 'completed' && b.endMinutes > windowStart)
    .map((b) => ({
      start: Math.max(windowStart, b.startMinutes),
      end: Math.min(windowEnd, b.endMinutes),
    }));

  if (busyWindow && busyWindow.endMinutes > windowStart && busyWindow.startMinutes < windowEnd) {
    upcomingIntervals.push({
      start: Math.max(windowStart, busyWindow.startMinutes),
      end: Math.min(windowEnd, busyWindow.endMinutes),
    });
  }

  upcomingIntervals.sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of upcomingIntervals) {
    const prev = merged[merged.length - 1];
    if (prev && interval.start <= prev.end) {
      prev.end = Math.max(prev.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }

  const gaps: TimeGap[] = [];
  let cursor = windowStart;
  for (const interval of merged) {
    if (interval.start - cursor >= MIN_FREE_GAP_MINUTES) {
      const startTime24 = minutesToTime24(cursor);
      const endTime24 = minutesToTime24(interval.start);
      gaps.push({
        startMinutes: cursor,
        endMinutes: interval.start,
        durationMinutes: interval.start - cursor,
        startTime24,
        endTime24,
        label: `${formatTime12h(startTime24)} – ${formatTime12h(endTime24)}`,
      });
    }
    cursor = Math.max(cursor, interval.end);
  }

  if (windowEnd - cursor >= MIN_FREE_GAP_MINUTES) {
    const startTime24 = minutesToTime24(cursor);
    const endTime24 = minutesToTime24(windowEnd);
    gaps.push({
      startMinutes: cursor,
      endMinutes: windowEnd,
      durationMinutes: windowEnd - cursor,
      startTime24,
      endTime24,
      label: `${formatTime12h(startTime24)} – ${formatTime12h(endTime24)}`,
    });
  }

  const openMinutes = gaps.reduce((sum, g) => sum + g.durationMinutes, 0);
  const scheduledMinutes = tasks
    .filter((t) => !t.completed)
    .reduce((sum, t) => sum + (t.estimatedMinutes ?? blockMinutes), 0);

  return {
    windowStartMinutes: windowStart,
    windowEndMinutes: windowEnd,
    scheduledMinutes,
    openMinutes,
    gaps,
    busyBlocks,
  };
}

export function findNextAvailableGapStart(
  tasks: TaskItem[],
  now: Date,
  afterMinutes?: number,
  workSchedule?: WorkSchedule | null,
): string {
  const busyWindow = getEffectiveBusyIntervalMinutes(workSchedule, now);
  const minStart =
    typeof afterMinutes === 'number' ? afterMinutes : roundUpToNext5Min(now);
  const openTasks = sortTasksByTime(tasks.filter((t) => !t.completed));
  let candidate = Math.min(23 * 60 + 30, Math.max(0, minStart));

  for (let guard = 0; guard < 48; guard++) {
    if (
      busyWindow &&
      candidate < busyWindow.endMinutes &&
      candidate + DEFAULT_BLOCK_MINUTES > busyWindow.startMinutes
    ) {
      candidate = Math.min(23 * 60 + 45, busyWindow.endMinutes);
      continue;
    }
    const clash = openTasks.find(
      (t) => Math.abs(time24ToMinutes(t.time) - candidate) < DEFAULT_BLOCK_MINUTES,
    );
    if (!clash) break;
    candidate = Math.min(23 * 60 + 45, time24ToMinutes(clash.time) + DEFAULT_BLOCK_MINUTES);
    if (candidate >= 23 * 60 + 45) break;
  }

  return minutesToTime24(candidate);
}

export function detectScheduleIssues(
  tasks: TaskItem[],
  shelves: TaskShelf[],
  now: Date,
  workSchedule?: WorkSchedule | null,
): ScheduleIssue[] {
  const shelfNameMap = new Map<string, string>();
  shelves.forEach((s) => shelfNameMap.set(s.id, s.name));

  const busyWindow = getEffectiveBusyIntervalMinutes(workSchedule, now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const openSorted = sortTasksByTime(tasks.filter((t) => !t.completed));
  const issues: ScheduleIssue[] = [];
  const flaggedIds = new Set<string>();

  // Track next clean slot for suggestions starting from next rounded 5-min mark
  let nextCleanMinutes = roundUpToNext5Min(now);
  const nonFlaggedFutureTimes = new Set<number>();

  // First pass: identify overdue tasks, working-day busy overlaps, & overlaps/tight pairs
  for (let i = 0; i < openSorted.length; i++) {
    const task = openSorted[i];
    const startMin = time24ToMinutes(task.time);
    const durMin = task.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;
    const shelfName = shelfNameMap.get(task.shelfId) ?? 'General';

    if (startMin < nowMinutes - 1) {
      flaggedIds.add(task.id);
      issues.push({
        taskId: task.id,
        title: task.title,
        shelfId: task.shelfId,
        shelfName,
        kind: 'overdue',
        currentTime: task.time,
        suggestedTime: '',
        reason: 'Past current time',
      });
      continue;
    }

    if (busyWindow && doesTimeOverlapBusyWindow(task.time, durMin, busyWindow)) {
      flaggedIds.add(task.id);
      issues.push({
        taskId: task.id,
        title: task.title,
        shelfId: task.shelfId,
        shelfName,
        kind: 'busy',
        currentTime: task.time,
        suggestedTime: '',
        reason: `During ${busyWindow.label} hours (${formatTime12h(busyWindow.coreStart24)} – ${formatTime12h(busyWindow.coreEnd24)})`,
      });
      continue;
    }

    const prevTask = openSorted[i - 1];
    if (prevTask && !flaggedIds.has(prevTask.id)) {
      const prevStart = time24ToMinutes(prevTask.time);
      const gap = startMin - prevStart;
      if (gap === 0) {
        flaggedIds.add(task.id);
        issues.push({
          taskId: task.id,
          title: task.title,
          shelfId: task.shelfId,
          shelfName,
          kind: 'overlap',
          currentTime: task.time,
          suggestedTime: '',
          reason: `Overlaps "${prevTask.title}"`,
        });
        continue;
      }
      if (gap < TIGHT_GAP_THRESHOLD_MINUTES) {
        flaggedIds.add(task.id);
        issues.push({
          taskId: task.id,
          title: task.title,
          shelfId: task.shelfId,
          shelfName,
          kind: 'tight',
          currentTime: task.time,
          suggestedTime: '',
          reason: `Only ${gap}m after "${prevTask.title}"`,
        });
        continue;
      }
    }

    nonFlaggedFutureTimes.add(startMin);
  }

  // Second pass: assign clean, non-conflicting suggested times outside busy hours
  const occupied = new Set<number>(nonFlaggedFutureTimes);
  for (const issue of issues) {
    let candidate = Math.max(nextCleanMinutes, time24ToMinutes(issue.currentTime));
    if (issue.kind === 'overdue') {
      candidate = nextCleanMinutes;
    } else if (issue.kind === 'busy' && busyWindow) {
      candidate = Math.max(nextCleanMinutes, busyWindow.endMinutes);
    }

    for (let guard = 0; guard < 60 && candidate < 23 * 60 + 45; guard++) {
      if (
        busyWindow &&
        candidate < busyWindow.endMinutes &&
        candidate + DEFAULT_BLOCK_MINUTES > busyWindow.startMinutes
      ) {
        candidate = busyWindow.endMinutes;
        continue;
      }
      const hasClash = Array.from(occupied).some(
        (t) => Math.abs(t - candidate) < DEFAULT_BLOCK_MINUTES,
      );
      if (!hasClash) break;
      candidate += 15;
    }
    candidate = Math.min(23 * 60 + 50, candidate);
    issue.suggestedTime = minutesToTime24(candidate);
    occupied.add(candidate);
    nextCleanMinutes = Math.min(23 * 60 + 50, candidate + DEFAULT_BLOCK_MINUTES);
  }

  return issues;
}

export function buildConflictFixBlueprint(
  tasks: TaskItem[],
  shelves: TaskShelf[],
  now: Date,
  workSchedule?: WorkSchedule | null,
): PlanBlueprint | null {
  const issues = detectScheduleIssues(tasks, shelves, now, workSchedule);
  if (issues.length === 0) return null;

  const grouped = new Map<string, BlueprintTaskItem[]>();
  const shelfMap = new Map<string, TaskShelf>();
  shelves.forEach((s) => shelfMap.set(s.id, s));

  for (const issue of issues) {
    const list = grouped.get(issue.shelfId) ?? [];
    list.push({
      id: `bp-fix-${issue.taskId}`,
      selected: true,
      action: 'reschedule',
      existingTaskId: issue.taskId,
      title: issue.title,
      time: issue.suggestedTime,
      originalTime: issue.currentTime,
      note: issue.reason,
      badge: 'Shifted',
    });
    grouped.set(issue.shelfId, list);
  }

  const blueprintShelves: BlueprintShelfItem[] = Array.from(grouped.entries()).map(
    ([shelfId, items]) => {
      const shelf = shelfMap.get(shelfId);
      return {
        id: `bp-shelf-fix-${shelfId}`,
        title: shelf?.name ?? 'General',
        accent: shelf?.accent ?? 'slate',
        action: 'reschedule',
        existingShelfId: shelfId,
        selected: true,
        tasks: items,
      };
    },
  );

  const overdueCount = issues.filter((i) => i.kind === 'overdue').length;
  const busyCount = issues.filter((i) => i.kind === 'busy').length;
  const conflictCount = issues.length - overdueCount - busyCount;
  const parts: string[] = [];
  if (overdueCount > 0) parts.push(`${overdueCount} overdue`);
  if (busyCount > 0) parts.push(`${busyCount} during busy hours`);
  if (conflictCount > 0) parts.push(`${conflictCount} tight/overlap`);

  return {
    id: `plan-fix-${Date.now()}`,
    source: 'conflict_fix',
    title: 'Smart Schedule Fix',
    summary: `Respace ${parts.join(' and ')} forward cleanly starting from ${formatTime12h(
      issues[0].suggestedTime,
    )}.`,
    shelves: blueprintShelves,
    createdAt: Date.now(),
  };
}

export function buildTemplateBlueprint(
  template: RoutineTemplate,
  existingShelves: TaskShelf[],
  anchorTime24: string,
): PlanBlueprint {
  const anchorMin = time24ToMinutes(anchorTime24);
  const existingByName = new Map<string, TaskShelf>();
  existingShelves.forEach((s) => existingByName.set(s.name.trim().toLowerCase(), s));

  const blueprintShelves: BlueprintShelfItem[] = template.shelves.map((shelf, sIdx) => {
    const match = existingByName.get(shelf.title.trim().toLowerCase());
    return {
      id: `bp-tpl-s-${template.id}-${sIdx}`,
      title: shelf.title,
      accent: match ? match.accent : shelf.accent,
      timeWindow: shelf.timeWindow,
      action: match ? 'merge' : 'create',
      existingShelfId: match?.id,
      selected: true,
      tasks: shelf.tasks.map((task, tIdx) => ({
        id: `bp-tpl-t-${template.id}-${sIdx}-${tIdx}`,
        selected: true,
        action: 'create',
        title: task.title,
        time: minutesToTime24(anchorMin + task.offsetMinutes),
        note: task.note,
        badge: 'New',
      })),
    };
  });

  return {
    id: `plan-tpl-${template.id}-${Date.now()}`,
    source: 'template',
    title: `${template.name} Blueprint`,
    summary: `Anchored to start at ${formatTime12h(anchorTime24)}. Pick the tasks you want to embed.`,
    shelves: blueprintShelves,
    createdAt: Date.now(),
  };
}

export function buildGapFillBlueprint(
  title: string,
  startTime24: string,
  targetShelfName: string,
  existingShelves: TaskShelf[],
  note?: string,
): PlanBlueprint {
  const match = existingShelves.find(
    (s) => s.name.trim().toLowerCase() === targetShelfName.trim().toLowerCase(),
  );
  const shelfTitle = match ? match.name : targetShelfName.trim() || 'Focus';
  return {
    id: `plan-gap-${Date.now()}`,
    source: 'gap_fill',
    title: 'Free Slot Placement',
    summary: `Drop "${title.trim()}" right into your open slot at ${formatTime12h(startTime24)}.`,
    shelves: [
      {
        id: `bp-gap-s-0`,
        title: shelfTitle,
        accent: match ? match.accent : 'teal',
        action: match ? 'merge' : 'create',
        existingShelfId: match?.id,
        selected: true,
        tasks: [
          {
            id: `bp-gap-t-0`,
            selected: true,
            action: 'create',
            title: title.trim(),
            time: startTime24,
            note,
            badge: 'Gap Fit',
          },
        ],
      },
    ],
    createdAt: Date.now(),
  };
}

export function buildLocalGoalBlueprint(
  goal: string,
  timeframeMinutes: number,
  now: Date,
  existingShelves: TaskShelf[],
  existingTasks: TaskItem[],
  workSchedule?: WorkSchedule | null,
): PlanBlueprint {
  const cleanGoal = goal.trim().replace(/[.!?]+$/, '');
  const shortTitle =
    cleanGoal.length > 26 ? `${cleanGoal.slice(0, 24).trim()}…` : cleanGoal;
  const busyWindow = getEffectiveBusyIntervalMinutes(workSchedule, now);
  const startTime24 = findNextAvailableGapStart(existingTasks, now, undefined, workSchedule);
  let cursorMin = time24ToMinutes(startTime24);

  const stepCount = timeframeMinutes <= 30 ? 2 : timeframeMinutes <= 60 ? 3 : 4;
  const stepSpacing = Math.max(15, Math.floor(timeframeMinutes / stepCount));

  const stepTitles = [
    `Outline ${shortTitle}`,
    `Focus block: ${shortTitle}`,
    `Practice & refine ${shortTitle}`,
    `Review & wrap up ${shortTitle}`,
  ].slice(0, stepCount);

  const scheduledTimes: string[] = stepTitles.map(() => {
    if (
      busyWindow &&
      cursorMin < busyWindow.endMinutes &&
      cursorMin + stepSpacing > busyWindow.startMinutes
    ) {
      cursorMin = busyWindow.endMinutes;
    }
    const chosen = minutesToTime24(cursorMin);
    cursorMin = Math.min(23 * 60 + 45, cursorMin + stepSpacing);
    return chosen;
  });

  const existingMatch = existingShelves.find(
    (s) => s.name.trim().toLowerCase() === shortTitle.toLowerCase(),
  );

  return {
    id: `plan-goal-local-${Date.now()}`,
    source: 'goal',
    title: shortTitle,
    summary: `Quick local breakdown starting at ${formatTime12h(startTime24)}${busyWindow ? ` (outside ${busyWindow.label} hours)` : ''}. Toggle or nudge any step before embedding.`,
    offlineFallback: true,
    shelves: [
      {
        id: 'bp-goal-local-s0',
        title: existingMatch ? existingMatch.name : shortTitle,
        accent: existingMatch ? existingMatch.accent : 'indigo',
        timeWindow: formatDurationCompact(timeframeMinutes),
        action: existingMatch ? 'merge' : 'create',
        existingShelfId: existingMatch?.id,
        selected: true,
        tasks: stepTitles.map((label, idx) => ({
          id: `bp-goal-local-t${idx}`,
          selected: true,
          action: 'create',
          title: label,
          time: scheduledTimes[idx],
          badge: 'Gap Fit',
        })),
      },
    ],
    createdAt: Date.now(),
  };
}

export function createCustomTemplateFromDay(
  name: string,
  shelves: TaskShelf[],
  tasks: TaskItem[],
  description: string = 'Saved from your daily bookcase',
): RoutineTemplate | null {
  const trimmedName = name.trim();
  if (!trimmedName || shelves.length === 0) return null;

  const sortedTasks = sortTasksByTime(tasks);
  const anchorMin =
    sortedTasks.length > 0 ? time24ToMinutes(sortedTasks[0].time) : 9 * 60;

  const templateShelves = shelves
    .map((shelf) => {
      const shelfTasks = sortedTasks.filter((t) => t.shelfId === shelf.id);
      if (shelfTasks.length === 0) return null;
      return {
        title: shelf.name,
        accent: shelf.accent,
        timeWindow: shelf.timeWindow || undefined,
        tasks: shelfTasks.map((t) => ({
          offsetMinutes: Math.max(0, time24ToMinutes(t.time) - anchorMin),
          title: t.title,
        })),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (templateShelves.length === 0) return null;

  const maxOffset = templateShelves.reduce(
    (max, s) =>
      Math.max(
        max,
        s.tasks.reduce((sMax, t) => Math.max(sMax, t.offsetMinutes), 0),
      ),
    0,
  );

  return {
    id: `tpl-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: trimmedName.slice(0, 40),
    description: description.trim().slice(0, 90),
    accent: templateShelves[0].accent,
    builtIn: false,
    estimatedMinutes: Math.max(30, maxOffset + DEFAULT_BLOCK_MINUTES),
    shelves: templateShelves,
  };
}

export interface AiCoachPlanPayload {
  planTitle?: unknown;
  horizon?: unknown;
  suggestedShelf?: unknown;
  overpackedWarning?: unknown;
  summary?: unknown;
  phases?: Array<{
    name?: unknown;
    weekRange?: unknown;
    tasks?: Array<{
      title?: unknown;
      shelfId?: unknown;
      estimatedMinutes?: unknown;
      priority?: unknown;
      recurrence?: unknown;
      recommendedTimeBlock?: unknown;
      reason?: unknown;
      time24?: unknown;
    }>;
  }>;
  // Legacy fallback shape
  title?: unknown;
  shelves?: Array<{
    title?: unknown;
    accent?: unknown;
    timeWindow?: unknown;
    tasks?: Array<{
      title?: unknown;
      time24?: unknown;
      note?: unknown;
    }>;
  }>;
}

function inferPhaseKey(name: string, index: number): TaskPhase {
  const lower = name.toLowerCase();
  if (lower.includes('61') || lower.includes('90') || lower.includes('mastery') || lower.includes('peak')) {
    return 'days_61_90';
  }
  if (lower.includes('31') || lower.includes('60') || lower.includes('build')) {
    return 'days_31_60';
  }
  if (index === 1) return 'days_31_60';
  if (index >= 2) return 'days_61_90';
  return 'days_1_30';
}

function parseStartTimeFromBlock(block: string, fallback: string): string {
  const match = block.match(/([01]\d|2[0-3]):([0-5]\d)/);
  if (match) return `${match[1]}:${match[2]}`;
  return fallback;
}

export function sanitizeAiBlueprintResponse(
  raw: AiCoachPlanPayload,
  existingShelves: TaskShelf[],
  fallbackTime24: string,
): PlanBlueprint | null {
  if (!raw || typeof raw !== 'object') return null;

  const existingById = new Map<string, TaskShelf>();
  const existingByName = new Map<string, TaskShelf>();
  existingShelves.forEach((s) => {
    existingById.set(s.id, s);
    existingByName.set(s.name.trim().toLowerCase(), s);
  });

  // 1) New Performance-Coach Phases Schema
  if (Array.isArray(raw.phases) && raw.phases.length > 0) {
    const suggestedShelfName =
      typeof raw.suggestedShelf === 'string' && raw.suggestedShelf.trim()
        ? raw.suggestedShelf.trim().slice(0, 45)
        : '';

    const phaseMetas: BlueprintPhaseMeta[] = [];
    const groupedByShelf = new Map<
      string,
      {
        title: string;
        existingShelf?: TaskShelf;
        accent: ShelfAccent;
        tasks: BlueprintTaskItem[];
      }
    >();

    raw.phases.slice(0, 4).forEach((rawPhase, pIdx) => {
      if (!rawPhase || typeof rawPhase !== 'object') return;
      const phaseName =
        typeof rawPhase.name === 'string' && rawPhase.name.trim()
          ? rawPhase.name.trim().slice(0, 48)
          : `Phase ${pIdx + 1}`;
      const weekRange =
        typeof rawPhase.weekRange === 'string' && rawPhase.weekRange.trim()
          ? rawPhase.weekRange.trim().slice(0, 28)
          : `W${pIdx * 4 + 1}–W${pIdx * 4 + 4}`;
      const phaseKey = inferPhaseKey(phaseName, pIdx);
      const rawTasks = Array.isArray(rawPhase.tasks) ? rawPhase.tasks.slice(0, 8) : [];
      if (rawTasks.length === 0) return;

      phaseMetas.push({ name: phaseName, weekRange, phaseKey });

      rawTasks.forEach((rt, tIdx) => {
        if (!rt || typeof rt !== 'object') return;
        const taskTitle =
          typeof rt.title === 'string' && rt.title.trim()
            ? rt.title.trim().slice(0, 96)
            : '';
        if (!taskTitle) return;

        const rawShelfId = typeof rt.shelfId === 'string' ? rt.shelfId.trim() : '';
        const matchedShelf =
          existingById.get(rawShelfId) ??
          existingByName.get(rawShelfId.toLowerCase()) ??
          (suggestedShelfName
            ? existingByName.get(suggestedShelfName.toLowerCase())
            : undefined);

        const groupKey = matchedShelf
          ? matchedShelf.id
          : `new:${(suggestedShelfName || 'Execution Plan').toLowerCase()}`;
        const groupTitle = matchedShelf
          ? matchedShelf.name
          : suggestedShelfName || 'Execution Plan';

        const est =
          typeof rt.estimatedMinutes === 'number' && Number.isFinite(rt.estimatedMinutes)
            ? Math.max(10, Math.min(240, Math.round(rt.estimatedMinutes)))
            : 30;
        const priority: TaskPriority = isValidPriority(rt.priority) ? rt.priority : 'normal';
        const recurrence: TaskRecurrence = isValidRecurrence(rt.recurrence)
          ? rt.recurrence
          : 'daily';
        const rawBlock =
          typeof rt.recommendedTimeBlock === 'string' ? rt.recommendedTimeBlock.trim() : '';
        const time =
          typeof rt.time24 === 'string' && isValidTime24(rt.time24)
            ? rt.time24
            : parseStartTimeFromBlock(rawBlock, nudgeTime24(fallbackTime24, tIdx * 35));
        const timeBlock = rawBlock || deriveTimeBlockFromStart(time, est);
        const reason =
          typeof rt.reason === 'string' && rt.reason.trim()
            ? rt.reason.trim().slice(0, 140)
            : undefined;

        const existingGroup = groupedByShelf.get(groupKey) ?? {
          title: groupTitle,
          existingShelf: matchedShelf,
          accent: matchedShelf?.accent ?? (pIdx === 1 ? 'teal' : pIdx >= 2 ? 'emerald' : 'indigo'),
          tasks: [],
        };

        existingGroup.tasks.push({
          id: `bp-coach-t-${pIdx}-${tIdx}-${Date.now()}`,
          selected: true,
          action: 'create',
          title: taskTitle,
          time,
          estimatedMinutes: est,
          priority,
          recurrence,
          recommendedTimeBlock: timeBlock,
          phase: phaseKey,
          reason,
          note: reason,
          badge: 'New',
          placement:
            (rt as { placement?: unknown }).placement === 'primary'
              ? 'primary'
              : (rt as { placement?: unknown }).placement === 'secondary'
                ? 'secondary'
                : priority === 'core' && recurrence !== 'once'
                  ? 'primary'
                  : 'secondary',
        });

        groupedByShelf.set(groupKey, existingGroup);
      });
    });

    const shelves: BlueprintShelfItem[] = Array.from(groupedByShelf.entries()).map(
      ([key, grp], idx) => ({
        id: `bp-coach-s-${idx}-${Date.now()}`,
        title: grp.title,
        accent: grp.accent,
        timeWindow:
          typeof raw.horizon === 'string' && raw.horizon.trim()
            ? raw.horizon.trim().slice(0, 28)
            : undefined,
        action: grp.existingShelf ? 'merge' : 'create',
        existingShelfId: grp.existingShelf?.id,
        selected: true,
        tasks: grp.tasks,
      }),
    );

    if (shelves.length > 0) {
      const totalTasks = shelves.reduce((sum, s) => sum + s.tasks.length, 0);
      const planTitle =
        typeof raw.planTitle === 'string' && raw.planTitle.trim()
          ? raw.planTitle.trim().slice(0, 52)
          : typeof raw.title === 'string' && raw.title.trim()
            ? raw.title.trim().slice(0, 52)
            : shelves[0].title;
      const summary =
        typeof raw.summary === 'string' && raw.summary.trim()
          ? raw.summary.trim().slice(0, 240)
          : `Structured into ${phaseMetas.length} ${phaseMetas.length === 1 ? 'phase' : 'phases'} with ${totalTasks} concrete actions synced to your routine tables.`;
      return {
        id: `plan-coach-${Date.now()}`,
        source: 'goal',
        title: planTitle,
        summary,
        horizon: typeof raw.horizon === 'string' ? raw.horizon.trim().slice(0, 24) : undefined,
        suggestedShelf: suggestedShelfName || undefined,
        overpackedWarning:
          typeof raw.overpackedWarning === 'string' && raw.overpackedWarning.trim()
            ? raw.overpackedWarning.trim().slice(0, 220)
            : undefined,
        phases: phaseMetas,
        shelves,
        createdAt: Date.now(),
      };
    }
  }

  // 2) Backwards-compatible legacy shelves shape
  const rawShelves = Array.isArray(raw.shelves) ? raw.shelves.slice(0, 4) : [];
  if (rawShelves.length === 0) return null;

  const shelves: BlueprintShelfItem[] = [];
  rawShelves.forEach((rawShelf, sIdx) => {
    const title =
      typeof rawShelf.title === 'string' && rawShelf.title.trim()
        ? rawShelf.title.trim().slice(0, 45)
        : '';
    const rawTasks = Array.isArray(rawShelf.tasks) ? rawShelf.tasks.slice(0, 8) : [];
    if (!title || rawTasks.length === 0) return;

    const match = existingByName.get(title.toLowerCase());
    const accent: ShelfAccent = match
      ? match.accent
      : isValidAccent(rawShelf.accent)
        ? rawShelf.accent
        : 'indigo';

    const tasks: BlueprintTaskItem[] = [];
    rawTasks.forEach((rawTask, tIdx) => {
      const taskTitle =
        typeof rawTask.title === 'string' && rawTask.title.trim()
          ? rawTask.title.trim().slice(0, 80)
          : '';
      if (!taskTitle) return;
      const time =
        typeof rawTask.time24 === 'string' && isValidTime24(rawTask.time24)
          ? rawTask.time24
          : nudgeTime24(fallbackTime24, tIdx * 30);
      tasks.push({
        id: `bp-ai-t-${sIdx}-${tIdx}-${Date.now()}`,
        selected: true,
        action: 'create',
        title: taskTitle,
        time,
        estimatedMinutes: 30,
        priority: 'normal',
        recurrence: 'daily',
        recommendedTimeBlock: deriveTimeBlockFromStart(time, 30),
        phase: 'days_1_30',
        note:
          typeof rawTask.note === 'string' && rawTask.note.trim()
            ? rawTask.note.trim().slice(0, 80)
            : undefined,
        badge: 'New',
      });
    });

    if (tasks.length === 0) return;
    shelves.push({
      id: `bp-ai-s-${sIdx}-${Date.now()}`,
      title: match ? match.name : title,
      accent,
      timeWindow:
        typeof rawShelf.timeWindow === 'string' && rawShelf.timeWindow.trim()
          ? rawShelf.timeWindow.trim().slice(0, 32)
          : undefined,
      action: match ? 'merge' : 'create',
      existingShelfId: match?.id,
      selected: true,
      tasks,
    });
  });

  if (shelves.length === 0) return null;

  return {
    id: `plan-ai-${Date.now()}`,
    source: 'goal',
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim().slice(0, 50)
        : shelves[0].title,
    summary:
      typeof raw.summary === 'string' && raw.summary.trim()
        ? raw.summary.trim().slice(0, 220)
        : 'Review your suggested shelves and tasks before embedding.',
    shelves,
    createdAt: Date.now(),
  };
}

export function applyBlueprintSelection(
  currentShelves: TaskShelf[],
  currentTasks: TaskItem[],
  blueprint: PlanBlueprint,
): {
  shelves: TaskShelf[];
  tasks: TaskItem[];
  createdShelves: TaskShelf[];
  addedTasks: TaskItem[];
  rescheduledTasks: TaskItem[];
  summaryLabels: string[];
  changed: boolean;
} {
  let nextShelves = [...currentShelves];
  let nextTasks = [...currentTasks];
  const createdShelves: TaskShelf[] = [];
  const addedTasks: TaskItem[] = [];
  const rescheduledTasks: TaskItem[] = [];
  let lastTouchedShelfId: string | null = null;

  for (const bpShelf of blueprint.shelves) {
    const selectedTasks = bpShelf.tasks.filter((t) => t.selected);
    if (selectedTasks.length === 0) continue;

    // Resolve or create target shelf
    let targetShelf =
      (bpShelf.existingShelfId
        ? nextShelves.find((s) => s.id === bpShelf.existingShelfId)
        : undefined) ??
      nextShelves.find(
        (s) => s.name.trim().toLowerCase() === bpShelf.title.trim().toLowerCase(),
      );

    if (!targetShelf && bpShelf.action !== 'reschedule') {
      targetShelf = createShelf(
        bpShelf.title,
        bpShelf.timeWindow || '',
        bpShelf.accent,
      );
      nextShelves = [...nextShelves, targetShelf];
      createdShelves.push(targetShelf);
    }

    for (const bpTask of selectedTasks) {
      if (bpTask.action === 'reschedule' && bpTask.existingTaskId) {
        const idx = nextTasks.findIndex((t) => t.id === bpTask.existingTaskId);
        if (idx !== -1) {
          const updated: TaskItem = {
            ...nextTasks[idx],
            time: bpTask.time,
          };
          nextTasks = nextTasks.map((t, i) => (i === idx ? updated : t));
          rescheduledTasks.push(updated);
          lastTouchedShelfId = updated.shelfId;
        }
        continue;
      }

      if (!targetShelf) continue;
      const newTask = createTask(bpTask.title, bpTask.time, targetShelf.id, {
        estimatedMinutes: bpTask.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES,
        priority: bpTask.priority ?? 'normal',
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
      addedTasks.push(newTask);
      lastTouchedShelfId = targetShelf.id;
    }
  }

  const changed =
    createdShelves.length > 0 ||
    addedTasks.length > 0 ||
    rescheduledTasks.length > 0;

  if (changed && lastTouchedShelfId) {
    nextShelves = openOnlyShelf(nextShelves, lastTouchedShelfId);
  }

  const summaryLabels: string[] = [];
  if (createdShelves.length > 0) {
    summaryLabels.push(
      `+${createdShelves.length} ${createdShelves.length === 1 ? 'shelf' : 'shelves'}`,
    );
  }
  if (addedTasks.length > 0) {
    summaryLabels.push(
      `+${addedTasks.length} ${addedTasks.length === 1 ? 'task' : 'tasks'}`,
    );
  }
  if (rescheduledTasks.length > 0) {
    summaryLabels.push(
      `${rescheduledTasks.length} shifted`,
    );
  }

  return {
    shelves: nextShelves,
    tasks: sortTasksByTime(nextTasks),
    createdShelves,
    addedTasks,
    rescheduledTasks,
    summaryLabels,
    changed,
  };
}

// =========================================================================
// Routine Execution System Helpers (Weekly / Monthly / 90-Day Single Source)
// =========================================================================

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_INITIAL = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function addDaysToIso(baseIso: string, deltaDays: number): string {
  const d = parseDateIsoLocal(baseIso);
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateIso(d);
}

export function getStartOfWeekIso(anchorIso: string): string {
  const d = parseDateIsoLocal(anchorIso);
  const day = d.getDay(); // 0=Sun..6=Sat
  const offset = day === 0 ? -6 : 1 - day; // Monday start
  d.setDate(d.getDate() + offset);
  return getLocalDateIso(d);
}

export interface WeekDayColumn {
  iso: string;
  dayShort: string;
  dayNum: string;
  isToday: boolean;
  isWeekend: boolean;
}

export function getWeekDateColumns(activeDateIso: string): WeekDayColumn[] {
  const startIso = getStartOfWeekIso(activeDateIso);
  return Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysToIso(startIso, i);
    const d = parseDateIsoLocal(iso);
    const dow = d.getDay();
    return {
      iso,
      dayShort: WEEKDAY_SHORT[dow],
      dayNum: String(d.getDate()),
      isToday: iso === activeDateIso,
      isWeekend: dow === 0 || dow === 6,
    };
  });
}

export interface MonthDayColumn {
  iso: string;
  dayNumber: number;
  weekdayInitial: string;
  isToday: boolean;
  isWeekend: boolean;
}

export function getMonthDateColumns(
  year: number,
  monthIndex: number,
  activeDateIso: string,
): MonthDayColumn[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  return Array.from({ length: daysInMonth }, (_, i) => {
    const dayNumber = i + 1;
    const d = new Date(year, monthIndex, dayNumber, 12, 0, 0, 0);
    const iso = getLocalDateIso(d);
    const dow = d.getDay();
    return {
      iso,
      dayNumber,
      weekdayInitial: WEEKDAY_INITIAL[dow],
      isToday: iso === activeDateIso,
      isWeekend: dow === 0 || dow === 6,
    };
  });
}

export function formatMonthYearLabel(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  return `${MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}

export interface SprintPhaseDefinition {
  key: TaskPhase;
  label: string;
  subtitle: string;
  weekRange: string;
  weekIndices: number[]; // 0..11
}

export const SPRINT_PHASES: SprintPhaseDefinition[] = [
  {
    key: 'days_1_30',
    label: 'Days 1–30 — Foundation',
    subtitle: 'Consistency & Core Habits',
    weekRange: 'W1–W4',
    weekIndices: [0, 1, 2, 3],
  },
  {
    key: 'days_31_60',
    label: 'Days 31–60 — Build',
    subtitle: 'Volume, Projects & Speed',
    weekRange: 'W5–W8',
    weekIndices: [4, 5, 6, 7],
  },
  {
    key: 'days_61_90',
    label: 'Days 61–90 — Mastery / Peak',
    subtitle: 'Execution, Testing & Output',
    weekRange: 'W9–W12',
    weekIndices: [8, 9, 10, 11],
  },
];

export interface SprintWeekColumn {
  weekIndex: number; // 0..11
  label: string; // W1..W12
  dateRangeLabel: string;
  dateIsos: string[]; // 7 ISO days
  primaryDateIso: string; // activeDateIso if within week, else start of week
  isCurrentWeek: boolean;
  phaseKey: TaskPhase;
}

export function getSprintWeekColumns(
  sprintStartIso: string,
  activeDateIso: string,
): SprintWeekColumn[] {
  const baseStart = getStartOfWeekIso(sprintStartIso);
  return Array.from({ length: 12 }, (_, wIdx) => {
    const weekStartIso = addDaysToIso(baseStart, wIdx * 7);
    const dateIsos = Array.from({ length: 7 }, (__, dIdx) =>
      addDaysToIso(weekStartIso, dIdx),
    );
    const first = parseDateIsoLocal(dateIsos[0]);
    const isCurrentWeek = dateIsos.includes(activeDateIso);
    const phaseKey: TaskPhase =
      wIdx < 4 ? 'days_1_30' : wIdx < 8 ? 'days_31_60' : 'days_61_90';
    return {
      weekIndex: wIdx,
      label: `W${wIdx + 1}`,
      dateRangeLabel: `${MONTH_SHORT[first.getMonth()]} ${first.getDate()}`,
      dateIsos,
      primaryDateIso: isCurrentWeek ? activeDateIso : dateIsos[0],
      isCurrentWeek,
      phaseKey,
    };
  });
}

export interface HorizonMetrics {
  adherencePercent: number;
  completedCount: number;
  scheduledCount: number;
  activeStreak: number;
  coreFocusMinutes: number;
  horizonLabel: string;
}

export function computeHorizonMetrics(params: {
  tasks: TaskItem[];
  viewMode: PlannerViewMode;
  activeDateIso: string;
  monthYear: { year: number; monthIndex: number };
  sprintStartIso: string;
}): HorizonMetrics {
  const { tasks, viewMode, activeDateIso, monthYear, sprintStartIso } = params;

  let horizonDates: string[];
  let horizonLabel: string;
  if (viewMode === 'board') {
    horizonDates = [activeDateIso];
    horizonLabel = 'Today';
  } else if (viewMode === 'weekly') {
    horizonDates = getWeekDateColumns(activeDateIso).map((c) => c.iso);
    horizonLabel = 'This week';
  } else if (viewMode === 'monthly') {
    horizonDates = getMonthDateColumns(
      monthYear.year,
      monthYear.monthIndex,
      activeDateIso,
    ).map((c) => c.iso);
    horizonLabel = formatMonthYearLabel(monthYear.year, monthYear.monthIndex);
  } else {
    const weeks = getSprintWeekColumns(sprintStartIso, activeDateIso);
    horizonDates = weeks.flatMap((w) => w.dateIsos);
    horizonLabel = '90-day sprint';
  }

  let scheduledCount = 0;
  let completedCount = 0;

  for (const task of tasks) {
    for (const iso of horizonDates) {
      if (!isTaskScheduledOnDate(task, iso, activeDateIso)) continue;
      scheduledCount += 1;
      if (isTaskCompletedOnDate(task, iso, activeDateIso)) {
        completedCount += 1;
      }
    }
  }

  const adherencePercent =
    scheduledCount === 0 ? 0 : Math.round((completedCount / scheduledCount) * 100);

  // Active streak: consecutive days ending today (or yesterday) where >=1 core (or any) routine was completed
  const coreTasks = tasks.filter((t) => t.priority === 'core');
  const streakPool = coreTasks.length > 0 ? coreTasks : tasks;
  let activeStreak = 0;
  if (streakPool.length > 0) {
    let cursorIso = activeDateIso;
    const hitOnDate = (iso: string) =>
      streakPool.some((t) => isTaskCompletedOnDate(t, iso, activeDateIso));
    if (!hitOnDate(cursorIso)) {
      cursorIso = addDaysToIso(activeDateIso, -1);
    }
    for (let i = 0; i < 90; i++) {
      if (hitOnDate(cursorIso)) {
        activeStreak += 1;
        cursorIso = addDaysToIso(cursorIso, -1);
      } else {
        break;
      }
    }
  }

  // Deep Work / Core Focus Time scheduled today (or across the active week in weekly mode)
  const focusDates =
    viewMode === 'weekly'
      ? getWeekDateColumns(activeDateIso).map((c) => c.iso)
      : [activeDateIso];
  const coreFocusMinutes = tasks.reduce((sum, task) => {
    const mins = task.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;
    const isCoreOrDeep = task.priority === 'core' || mins >= 45;
    if (!isCoreOrDeep && coreTasks.length > 0) return sum;
    const scheduledDays = focusDates.filter((iso) =>
      isTaskScheduledOnDate(task, iso, activeDateIso),
    ).length;
    return sum + scheduledDays * mins;
  }, 0);

  return {
    adherencePercent,
    completedCount,
    scheduledCount,
    activeStreak,
    coreFocusMinutes,
    horizonLabel,
  };
}

export function getTaskWeeklyScore(
  task: TaskItem,
  activeDateIso: string,
): { done: number; total: number; streak: number } {
  const cols = getWeekDateColumns(activeDateIso);
  let total = 0;
  let done = 0;
  for (const col of cols) {
    if (isTaskScheduledOnDate(task, col.iso, activeDateIso)) {
      total += 1;
      if (isTaskCompletedOnDate(task, col.iso, activeDateIso)) {
        done += 1;
      }
    }
  }
  return {
    done,
    total,
    streak: computeTaskStreak(task, activeDateIso),
  };
}

export function getRecurrenceLabel(recurrence?: TaskRecurrence): string {
  switch (recurrence) {
    case 'once':
      return 'One-off';
    case 'weekly':
      return 'Weekly';
    case 'weekdays':
      return 'Weekdays';
    case 'custom':
      return 'Custom';
    default:
      return 'Daily';
  }
}

export function getPhaseLabel(phase?: TaskPhase): string {
  switch (phase) {
    case 'days_31_60':
      return 'Days 31–60';
    case 'days_61_90':
      return 'Days 61–90';
    default:
      return 'Days 1–30';
  }
}

export function formatTimeBlockDisplay(task: TaskItem): string {
  if (task.timeBlock && task.timeBlock.trim()) return task.timeBlock.trim();
  return deriveTimeBlockFromStart(task.time, task.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES);
}

