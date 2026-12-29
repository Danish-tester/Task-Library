import type {
  PersistedAssistantState,
  PinnedGoal,
  ShelfAccent,
  TaskItem,
  TaskPhase,
  TaskPriority,
  TaskRecurrence,
  TaskShelf,
  TimetableViewMode,
  UserProfile,
} from '../types/assistant';
import {
  createShelf,
  createTask,
  deriveTimeBlockFromStart,
  formatTime12h,
  isValidAccent,
  isValidDateIso,
  isValidPriority,
  isValidRecurrence,
  isValidTaskPhase,
  isValidTime24,
  normalizeCompletedDates,
  removeShelfAndTasks,
  sortTasksByTime,
} from './schedule';
import {
  DEFAULT_BLOCK_MINUTES,
  addDaysToIso,
  detectScheduleIssues,
  findDayTimeGaps,
  getStartOfWeekIso,
  minutesToTime24,
  roundUpToNext5Min,
  time24ToMinutes,
} from './planner';
import {
  PINNED_ROUTINE_SHELF_ID,
  createPinnedGoal,
  isFutureDateIso,
  isGoalCompletedOnDate,
  isGoalScheduledOnDate,
  sortPinnedGoals,
  syncPinnedRoutineShelf,
  togglePinnedGoalDate,
  updatePinnedGoal,
} from './timetable';

export type CompanionNavigateTarget =
  | 'shelves'
  | 'planner'
  | 'stats'
  | 'profile'
  | 'add'
  | 'weekly'
  | 'monthly'
  | 'ninety';

export type CompanionAction =
  | {
      type: 'create_shelf';
      name: string;
      timeWindow?: string;
      accent?: ShelfAccent;
    }
  | {
      type: 'delete_shelf';
      shelfId?: string;
      shelfName?: string;
    }
  | {
      type: 'add_task';
      title: string;
      time24: string;
      shelfId?: string;
      shelfName?: string;
      estimatedMinutes?: number;
      priority?: TaskPriority;
      recurrence?: TaskRecurrence;
    }
  | {
      type: 'complete_task';
      taskId?: string;
      title?: string;
    }
  | {
      type: 'uncomplete_task';
      taskId?: string;
      title?: string;
    }
  | {
      type: 'reschedule_task';
      taskId?: string;
      title?: string;
      time24?: string;
      shelfId?: string;
      shelfName?: string;
      estimatedMinutes?: number;
    }
  | {
      type: 'delete_task';
      taskId?: string;
      title?: string;
    }
  | {
      type: 'pin_goal';
      title: string;
      time24: string;
      durationMinutes?: number;
      goalTag?: string;
      recurrence?: TaskRecurrence;
      phase?: TaskPhase;
      pinned?: boolean;
    }
  | {
      type: 'update_goal';
      goalId?: string;
      title?: string;
      newTitle?: string;
      time24?: string;
      durationMinutes?: number;
      goalTag?: string;
      recurrence?: TaskRecurrence;
      phase?: TaskPhase;
      pinned?: boolean;
    }
  | {
      type: 'delete_goal';
      goalId?: string;
      title?: string;
    }
  | {
      type: 'tick_goal_date';
      goalId?: string;
      title?: string;
      dateIso: string;
      completed?: boolean;
    }
  | {
      type: 'recover_past_goals';
      includeSecondary?: boolean;
    }
  | {
      type: 'fix_schedule_conflicts';
    }
  | {
      type: 'update_review_note';
      noteKey?: string;
      text: string;
    }
  | {
      type: 'update_profile';
      name?: string;
      mainGoal?: string;
      motto?: string;
      dailyFocusTargetMinutes?: number;
    }
  | {
      type: 'navigate';
      target: CompanionNavigateTarget;
    }
  | {
      type: 'propose_blueprint';
      goal: string;
      timeframeMinutes?: number;
    };

export const COMPANION_NAV_TARGETS: ReadonlySet<CompanionNavigateTarget> = new Set([
  'shelves',
  'planner',
  'stats',
  'profile',
  'add',
  'weekly',
  'monthly',
  'ninety',
]);

const MAX_ACTIONS_PER_TURN = 12;

function cleanStr(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function clampInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function sanitizeCompanionActions(raw: unknown): CompanionAction[] {
  if (!Array.isArray(raw)) return [];
  const out: CompanionAction[] = [];

  for (const item of raw) {
    if (out.length >= MAX_ACTIONS_PER_TURN) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const type = rec.type;

    switch (type) {
      case 'create_shelf': {
        const name = cleanStr(rec.name, 48);
        if (!name) break;
        out.push({
          type,
          name,
          timeWindow: cleanStr(rec.timeWindow, 40),
          accent: isValidAccent(rec.accent) ? rec.accent : 'indigo',
        });
        break;
      }
      case 'delete_shelf': {
        const shelfId = cleanStr(rec.shelfId, 80);
        const shelfName = cleanStr(rec.shelfName, 48);
        if (!shelfId && !shelfName) break;
        out.push({ type, shelfId, shelfName });
        break;
      }
      case 'add_task': {
        const title = cleanStr(rec.title, 80);
        const time24 = cleanStr(rec.time24, 5);
        if (!title || !time24 || !isValidTime24(time24)) break;
        out.push({
          type,
          title,
          time24,
          shelfId: cleanStr(rec.shelfId, 80),
          shelfName: cleanStr(rec.shelfName, 48),
          estimatedMinutes: clampInt(rec.estimatedMinutes, 5, 240),
          priority: isValidPriority(rec.priority) ? rec.priority : undefined,
          recurrence: isValidRecurrence(rec.recurrence) ? rec.recurrence : undefined,
        });
        break;
      }
      case 'complete_task':
      case 'uncomplete_task':
      case 'delete_task': {
        const taskId = cleanStr(rec.taskId, 80);
        const title = cleanStr(rec.title, 80);
        if (!taskId && !title) break;
        out.push({ type, taskId, title });
        break;
      }
      case 'reschedule_task': {
        const taskId = cleanStr(rec.taskId, 80);
        const title = cleanStr(rec.title, 80);
        const rawTime = cleanStr(rec.time24, 5);
        const time24 = rawTime && isValidTime24(rawTime) ? rawTime : undefined;
        const shelfId = cleanStr(rec.shelfId, 80);
        const shelfName = cleanStr(rec.shelfName, 48);
        const estimatedMinutes = clampInt(rec.estimatedMinutes, 5, 240);
        if (!taskId && !title) break;
        if (!time24 && !shelfId && !shelfName && estimatedMinutes === undefined) break;
        out.push({ type, taskId, title, time24, shelfId, shelfName, estimatedMinutes });
        break;
      }
      case 'pin_goal': {
        const title = cleanStr(rec.title, 80);
        const time24 = cleanStr(rec.time24, 5);
        if (!title || !time24 || !isValidTime24(time24)) break;
        out.push({
          type,
          title,
          time24,
          durationMinutes: clampInt(rec.durationMinutes, 5, 240),
          goalTag: cleanStr(rec.goalTag, 40),
          recurrence: isValidRecurrence(rec.recurrence) ? rec.recurrence : 'daily',
          phase: isValidTaskPhase(rec.phase) ? rec.phase : 'days_1_30',
          pinned: typeof rec.pinned === 'boolean' ? rec.pinned : true,
        });
        break;
      }
      case 'update_goal': {
        const goalId = cleanStr(rec.goalId, 80);
        const title = cleanStr(rec.title, 80);
        if (!goalId && !title) break;
        const rawTime = cleanStr(rec.time24, 5);
        const time24 = rawTime && isValidTime24(rawTime) ? rawTime : undefined;
        const newTitle = cleanStr(rec.newTitle, 80);
        const durationMinutes = clampInt(rec.durationMinutes, 5, 240);
        const goalTag = cleanStr(rec.goalTag, 40);
        const recurrence = isValidRecurrence(rec.recurrence) ? rec.recurrence : undefined;
        const phase = isValidTaskPhase(rec.phase) ? rec.phase : undefined;
        const pinned = typeof rec.pinned === 'boolean' ? rec.pinned : undefined;
        if (
          !newTitle &&
          !time24 &&
          durationMinutes === undefined &&
          goalTag === undefined &&
          !recurrence &&
          !phase &&
          pinned === undefined
        ) {
          break;
        }
        out.push({
          type,
          goalId,
          title,
          newTitle,
          time24,
          durationMinutes,
          goalTag,
          recurrence,
          phase,
          pinned,
        });
        break;
      }
      case 'delete_goal': {
        const goalId = cleanStr(rec.goalId, 80);
        const title = cleanStr(rec.title, 80);
        if (!goalId && !title) break;
        out.push({ type, goalId, title });
        break;
      }
      case 'tick_goal_date': {
        const goalId = cleanStr(rec.goalId, 80);
        const title = cleanStr(rec.title, 80);
        const dateIso = cleanStr(rec.dateIso, 10);
        if ((!goalId && !title) || !dateIso || !isValidDateIso(dateIso)) break;
        out.push({
          type,
          goalId,
          title,
          dateIso,
          completed: typeof rec.completed === 'boolean' ? rec.completed : true,
        });
        break;
      }
      case 'recover_past_goals': {
        out.push({
          type,
          includeSecondary:
            typeof rec.includeSecondary === 'boolean' ? rec.includeSecondary : true,
        });
        break;
      }
      case 'fix_schedule_conflicts': {
        out.push({ type });
        break;
      }
      case 'update_review_note': {
        const text = cleanStr(rec.text, 500);
        if (!text) break;
        out.push({
          type,
          noteKey: cleanStr(rec.noteKey, 64),
          text,
        });
        break;
      }
      case 'update_profile': {
        const name = cleanStr(rec.name, 40);
        const mainGoal = cleanStr(rec.mainGoal, 120);
        const motto = cleanStr(rec.motto, 100);
        const dailyFocusTargetMinutes = clampInt(rec.dailyFocusTargetMinutes, 15, 240);
        if (!name && !mainGoal && !motto && dailyFocusTargetMinutes === undefined) break;
        out.push({ type, name, mainGoal, motto, dailyFocusTargetMinutes });
        break;
      }
      case 'navigate': {
        const target = rec.target;
        if (
          typeof target === 'string' &&
          COMPANION_NAV_TARGETS.has(target as CompanionNavigateTarget)
        ) {
          out.push({ type, target: target as CompanionNavigateTarget });
        }
        break;
      }
      case 'propose_blueprint': {
        const goal = cleanStr(rec.goal, 140);
        if (!goal) break;
        out.push({
          type,
          goal,
          timeframeMinutes: clampInt(rec.timeframeMinutes, 30, 240) ?? 60,
        });
        break;
      }
      default:
        break;
    }
  }

  return out;
}

function normalizeMatchText(s: string): string {
  return s.trim().toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function findBestShelf(
  shelves: TaskShelf[],
  shelfId?: string,
  shelfName?: string,
  allowSystemPinned = false,
): TaskShelf | undefined {
  const candidates = allowSystemPinned
    ? shelves
    : shelves.filter((s) => s.id !== PINNED_ROUTINE_SHELF_ID && !s.isSystemPinned);
  if (shelfId) {
    const exact = candidates.find((s) => s.id === shelfId);
    if (exact) return exact;
  }
  if (shelfName) {
    const needle = normalizeMatchText(shelfName);
    const exactName = candidates.find((s) => normalizeMatchText(s.name) === needle);
    if (exactName) return exactName;
    const partial = candidates.find((s) => {
      const sNorm = normalizeMatchText(s.name);
      if (needle.length < 2 || sNorm.length < 2) return false;
      return sNorm.includes(needle) || needle.includes(sNorm);
    });
    if (partial) return partial;
  }
  return undefined;
}

function findBestTask(
  tasks: TaskItem[],
  taskId?: string,
  title?: string,
): TaskItem | undefined {
  if (taskId) {
    const exact = tasks.find((t) => t.id === taskId);
    if (exact) return exact;
  }
  if (title) {
    const needle = normalizeMatchText(title);
    if (!needle) return undefined;
    const exact = tasks.find((t) => normalizeMatchText(t.title) === needle);
    if (exact) return exact;
    const contains = tasks.find((t) => normalizeMatchText(t.title).includes(needle));
    if (contains) return contains;
    const reverse = tasks.find((t) => needle.includes(normalizeMatchText(t.title)));
    if (reverse) return reverse;
  }
  return undefined;
}

function findBestGoal(
  goals: PinnedGoal[],
  goalId?: string,
  title?: string,
): PinnedGoal | undefined {
  if (goalId) {
    const exact = goals.find((g) => g.id === goalId);
    if (exact) return exact;
  }
  if (title) {
    const needle = normalizeMatchText(title);
    if (!needle) return undefined;
    const exact = goals.find((g) => normalizeMatchText(g.title) === needle);
    if (exact) return exact;
    const contains = goals.find((g) => normalizeMatchText(g.title).includes(needle));
    if (contains) return contains;
    const reverse = goals.find((g) => needle.includes(normalizeMatchText(g.title)));
    if (reverse) return reverse;
  }
  return undefined;
}

export interface CompanionNavigationRequest {
  windowTab?: 'shelves' | 'planner';
  timetableViewMode?: TimetableViewMode;
  sheet?: 'stats' | 'profile' | 'add';
}

export interface ApplyCompanionActionsResult {
  nextState: PersistedAssistantState;
  didMutate: boolean;
  appliedSummaries: string[];
  skippedSummaries: string[];
  navigation: CompanionNavigationRequest | null;
  proposeBlueprint: { goal: string; timeframeMinutes: number } | null;
  blockedFutureAttempt: { goalTitle: string; dateIso: string } | null;
  mutatingKind: 'complete' | 'add' | 'delete' | 'blocked' | 'none';
}

export function applyCompanionActions(params: {
  state: PersistedAssistantState;
  actions: CompanionAction[];
  now: Date;
  activeDateIso?: string;
  todayIso?: string;
}): ApplyCompanionActionsResult {
  const { state, actions, now } = params;
  const activeDateIso = params.activeDateIso ?? state.activeDateIso;
  const todayIso = params.todayIso ?? activeDateIso;

  let shelves: TaskShelf[] = [...state.shelves];
  let tasks: TaskItem[] = [...state.tasks];
  let pinnedGoals: PinnedGoal[] = [...(state.pinnedGoals ?? [])];
  let weeklyReviewNotes: Record<string, string> = { ...(state.weeklyReviewNotes ?? {}) };
  let userProfile: UserProfile | undefined = state.userProfile
    ? { ...state.userProfile }
    : undefined;

  const appliedSummaries: string[] = [];
  const skippedSummaries: string[] = [];
  let didMutate = false;
  let needsSync = false;
  let navigation: CompanionNavigationRequest | null = null;
  let proposeBlueprint: { goal: string; timeframeMinutes: number } | null = null;
  let blockedFutureAttempt: { goalTitle: string; dateIso: string } | null = null;
  let mutatingKind: 'complete' | 'add' | 'delete' | 'blocked' | 'none' = 'none';

  const markKind = (kind: 'complete' | 'add' | 'delete' | 'blocked') => {
    if (kind === 'blocked') {
      mutatingKind = 'blocked';
    } else if (mutatingKind === 'none') {
      mutatingKind = kind;
    }
  };

  for (const action of actions) {
    switch (action.type) {
      case 'create_shelf': {
        const existing = findBestShelf(shelves, undefined, action.name, false);
        if (existing) {
          skippedSummaries.push(`Shelf "${existing.name}" already exists`);
          break;
        }
        const shelf = createShelf(action.name, action.timeWindow ?? '', action.accent ?? 'indigo');
        shelves = [...shelves, shelf];
        didMutate = true;
        markKind('add');
        appliedSummaries.push(`Created shelf: ${shelf.name}`);
        break;
      }

      case 'delete_shelf': {
        const target = findBestShelf(shelves, action.shelfId, action.shelfName, true);
        if (!target) {
          skippedSummaries.push(`Couldn't find shelf "${action.shelfName || action.shelfId}"`);
          break;
        }
        if (target.id === PINNED_ROUTINE_SHELF_ID || target.isSystemPinned) {
          skippedSummaries.push('Pinned Routine shelf is protected');
          break;
        }
        const res = removeShelfAndTasks(shelves, tasks, target.id);
        shelves = res.shelves;
        tasks = res.tasks;
        didMutate = true;
        markKind('delete');
        appliedSummaries.push(`Deleted shelf: ${target.name}`);
        break;
      }

      case 'add_task': {
        let targetShelf = findBestShelf(shelves, action.shelfId, action.shelfName, false);
        if (!targetShelf) {
          if (action.shelfName && action.shelfName.toLowerCase() !== 'pinned routine') {
            targetShelf = createShelf(action.shelfName, '', 'indigo');
            shelves = [...shelves, targetShelf];
          } else {
            targetShelf = shelves.find(
              (s) => s.id !== PINNED_ROUTINE_SHELF_ID && !s.isSystemPinned,
            );
          }
        }
        if (!targetShelf) {
          targetShelf = createShelf('Focus', '', 'indigo');
          shelves = [...shelves, targetShelf];
        }

        const est = action.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;
        const newTask = createTask(action.title, action.time24, targetShelf.id, {
          estimatedMinutes: est,
          priority: action.priority ?? 'normal',
          recurrence: action.recurrence ?? 'once',
          timeBlock: deriveTimeBlockFromStart(action.time24, est),
          scheduledDateIso: action.recurrence === 'once' || !action.recurrence ? activeDateIso : undefined,
          completedDates: [],
        });
        tasks = sortTasksByTime([...tasks, newTask]);
        didMutate = true;
        markKind('add');
        appliedSummaries.push(
          `Added task: ${newTask.title} · ${formatTime12h(newTask.time)}`,
        );
        break;
      }

      case 'complete_task':
      case 'uncomplete_task': {
        const markDone = action.type === 'complete_task';
        const targetTask = findBestTask(tasks, action.taskId, action.title);
        if (targetTask) {
          if (targetTask.pinnedGoalId) {
            const goal = pinnedGoals.find((g) => g.id === targetTask.pinnedGoalId);
            if (goal) {
              const alreadyDone = isGoalCompletedOnDate(goal, activeDateIso);
              if (alreadyDone !== markDone) {
                pinnedGoals = togglePinnedGoalDate(pinnedGoals, goal.id, activeDateIso);
                needsSync = true;
                didMutate = true;
                markKind(markDone ? 'complete' : 'delete');
              }
              appliedSummaries.push(
                `${markDone ? 'Checked off' : 'Unchecked'}: ${goal.title}`,
              );
              break;
            }
          }
          const dates = new Set(normalizeCompletedDates(targetTask.completedDates));
          if (markDone) {
            dates.add(activeDateIso);
          } else {
            dates.delete(activeDateIso);
          }
          tasks = tasks.map((t) =>
            t.id === targetTask.id
              ? { ...t, completed: markDone, completedDates: Array.from(dates).sort() }
              : t,
          );
          didMutate = true;
          markKind(markDone ? 'complete' : 'delete');
          appliedSummaries.push(
            `${markDone ? 'Done' : 'Reopened'}: ${targetTask.title}`,
          );
          break;
        }
        // Fallback: try matching a PinnedGoal by title
        const fallbackGoal = findBestGoal(pinnedGoals, undefined, action.title);
        if (fallbackGoal) {
          const alreadyDone = isGoalCompletedOnDate(fallbackGoal, activeDateIso);
          if (alreadyDone !== markDone) {
            pinnedGoals = togglePinnedGoalDate(pinnedGoals, fallbackGoal.id, activeDateIso);
            needsSync = true;
            didMutate = true;
            markKind(markDone ? 'complete' : 'delete');
          }
          appliedSummaries.push(
            `${markDone ? 'Checked off' : 'Unchecked'}: ${fallbackGoal.title}`,
          );
          break;
        }
        skippedSummaries.push(`Couldn't find "${action.title || action.taskId}"`);
        break;
      }

      case 'reschedule_task': {
        const targetTask = findBestTask(tasks, action.taskId, action.title);
        if (targetTask?.pinnedGoalId) {
          const goal = pinnedGoals.find((g) => g.id === targetTask.pinnedGoalId);
          if (goal) {
            pinnedGoals = updatePinnedGoal(pinnedGoals, goal.id, {
              ...(action.time24 ? { time: action.time24 } : {}),
              ...(action.estimatedMinutes !== undefined
                ? { durationMinutes: action.estimatedMinutes }
                : {}),
            });
            needsSync = true;
            didMutate = true;
            markKind('add');
            appliedSummaries.push(
              `Adjusted ${goal.title}${action.time24 ? ` → ${formatTime12h(action.time24)}` : ''}`,
            );
            break;
          }
        }
        if (!targetTask) {
          // Fallback: check pinned goals by title
          const fallbackGoal = findBestGoal(pinnedGoals, undefined, action.title);
          if (fallbackGoal && (action.time24 || action.estimatedMinutes !== undefined)) {
            pinnedGoals = updatePinnedGoal(pinnedGoals, fallbackGoal.id, {
              ...(action.time24 ? { time: action.time24 } : {}),
              ...(action.estimatedMinutes !== undefined
                ? { durationMinutes: action.estimatedMinutes }
                : {}),
            });
            needsSync = true;
            didMutate = true;
            markKind('add');
            appliedSummaries.push(
              `Adjusted ${fallbackGoal.title}${action.time24 ? ` → ${formatTime12h(action.time24)}` : ''}`,
            );
            break;
          }
          skippedSummaries.push(`Couldn't find "${action.title || action.taskId}"`);
          break;
        }

        const nextShelf =
          action.shelfId || action.shelfName
            ? findBestShelf(shelves, action.shelfId, action.shelfName, false)
            : undefined;
        const nextTime = action.time24 ?? targetTask.time;
        const nextEst = action.estimatedMinutes ?? targetTask.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;

        tasks = sortTasksByTime(
          tasks.map((t) =>
            t.id === targetTask.id
              ? {
                  ...t,
                  time: nextTime,
                  estimatedMinutes: nextEst,
                  timeBlock: deriveTimeBlockFromStart(nextTime, nextEst),
                  ...(nextShelf ? { shelfId: nextShelf.id } : {}),
                }
              : t,
          ),
        );
        didMutate = true;
        markKind('add');
        const parts: string[] = [];
        if (action.time24) parts.push(formatTime12h(action.time24));
        if (nextShelf) parts.push(nextShelf.name);
        if (action.estimatedMinutes !== undefined) parts.push(`${action.estimatedMinutes}m`);
        appliedSummaries.push(`Moved ${targetTask.title} → ${parts.join(', ')}`);
        break;
      }

      case 'delete_task': {
        const targetTask = findBestTask(tasks, action.taskId, action.title);
        if (!targetTask) {
          skippedSummaries.push(`Couldn't find task "${action.title || action.taskId}"`);
          break;
        }
        if (targetTask.pinnedGoalId) {
          const goal = pinnedGoals.find((g) => g.id === targetTask.pinnedGoalId);
          pinnedGoals = pinnedGoals.filter((g) => g.id !== targetTask.pinnedGoalId);
          needsSync = true;
          didMutate = true;
          markKind('delete');
          appliedSummaries.push(`Unpinned: ${goal?.title ?? targetTask.title}`);
          break;
        }
        tasks = tasks.filter((t) => t.id !== targetTask.id);
        didMutate = true;
        markKind('delete');
        appliedSummaries.push(`Deleted task: ${targetTask.title}`);
        break;
      }

      case 'pin_goal': {
        const existing = findBestGoal(pinnedGoals, undefined, action.title);
        if (existing) {
          pinnedGoals = updatePinnedGoal(pinnedGoals, existing.id, {
            time: action.time24,
            durationMinutes: action.durationMinutes ?? existing.durationMinutes,
            goalTag: action.goalTag ?? existing.goalTag,
            recurrence: action.recurrence ?? existing.recurrence,
            phase: action.phase ?? existing.phase,
            pinned: action.pinned ?? true,
          });
          needsSync = true;
          didMutate = true;
          markKind('add');
          appliedSummaries.push(
            `Updated pinned: ${existing.title} · ${formatTime12h(action.time24)}`,
          );
          break;
        }
        const created = createPinnedGoal({
          title: action.title,
          time: action.time24,
          durationMinutes: action.durationMinutes ?? 30,
          goalTag: action.goalTag,
          recurrence: action.recurrence ?? 'daily',
          phase: action.phase ?? 'days_1_30',
          pinned: action.pinned ?? true,
          createdDateIso: activeDateIso,
        });
        pinnedGoals = sortPinnedGoals([...pinnedGoals, created]);
        needsSync = true;
        didMutate = true;
        markKind('add');
        appliedSummaries.push(
          `Pinned: ${created.title} · ${formatTime12h(created.time)}`,
        );
        break;
      }

      case 'update_goal': {
        const target = findBestGoal(pinnedGoals, action.goalId, action.title);
        if (!target) {
          skippedSummaries.push(`Couldn't find goal "${action.title || action.goalId}"`);
          break;
        }
        pinnedGoals = updatePinnedGoal(pinnedGoals, target.id, {
          ...(action.newTitle ? { title: action.newTitle } : {}),
          ...(action.time24 ? { time: action.time24 } : {}),
          ...(action.durationMinutes !== undefined
            ? { durationMinutes: action.durationMinutes }
            : {}),
          ...(action.goalTag !== undefined ? { goalTag: action.goalTag } : {}),
          ...(action.recurrence ? { recurrence: action.recurrence } : {}),
          ...(action.phase ? { phase: action.phase } : {}),
          ...(action.pinned !== undefined ? { pinned: action.pinned } : {}),
        });
        needsSync = true;
        didMutate = true;
        markKind('add');
        const label = action.newTitle ?? target.title;
        appliedSummaries.push(
          action.pinned === false
            ? `Paused goal: ${label}`
            : `Updated goal: ${label}${action.time24 ? ` · ${formatTime12h(action.time24)}` : ''}`,
        );
        break;
      }

      case 'delete_goal': {
        const target = findBestGoal(pinnedGoals, action.goalId, action.title);
        if (!target) {
          skippedSummaries.push(`Couldn't find goal "${action.title || action.goalId}"`);
          break;
        }
        pinnedGoals = pinnedGoals.filter((g) => g.id !== target.id);
        needsSync = true;
        didMutate = true;
        markKind('delete');
        appliedSummaries.push(`Removed pinned goal: ${target.title}`);
        break;
      }

      case 'tick_goal_date': {
        const target = findBestGoal(pinnedGoals, action.goalId, action.title);
        if (!target) {
          skippedSummaries.push(`Couldn't find goal "${action.title || action.goalId}"`);
          break;
        }
        if (isFutureDateIso(action.dateIso, todayIso)) {
          blockedFutureAttempt = {
            goalTitle: target.title,
            dateIso: action.dateIso,
          };
          markKind('blocked');
          skippedSummaries.push(
            `Blocked future tick for ${target.title} (${action.dateIso})`,
          );
          break;
        }
        const wantDone = action.completed !== false;
        const currentlyDone = isGoalCompletedOnDate(target, action.dateIso);
        if (currentlyDone !== wantDone) {
          pinnedGoals = togglePinnedGoalDate(pinnedGoals, target.id, action.dateIso);
          needsSync = true;
          didMutate = true;
          markKind(wantDone ? 'complete' : 'delete');
        }
        const dayLabel = action.dateIso === activeDateIso ? 'today' : action.dateIso;
        appliedSummaries.push(
          `${wantDone ? 'Ticked' : 'Unchecked'} ${target.title} (${dayLabel})`,
        );
        break;
      }

      case 'recover_past_goals': {
        const nowMin = roundUpToNext5Min(now);
        const includeSecondary = action.includeSecondary !== false;
        const projected = syncPinnedRoutineShelf(shelves, tasks, pinnedGoals, activeDateIso);
        const timeline = findDayTimeGaps(projected.tasks, now);
        let cursorMin =
          timeline.gaps[0]?.startMinutes ??
          Math.min(22 * 60 + 30, Math.max(nowMin + 10, 7 * 60));

        const overdueGoals = sortPinnedGoals(pinnedGoals).filter((g) => {
          if (!g.pinned) return false;
          if (!isGoalScheduledOnDate(g, activeDateIso, activeDateIso)) return false;
          if (isGoalCompletedOnDate(g, activeDateIso)) return false;
          return time24ToMinutes(g.time) < nowMin - 5;
        });

        let shiftedCount = 0;
        const reservedUntilByTime: number[] = [];
        for (const g of overdueGoals) {
          const duration = g.durationMinutes || 30;
          const nextTime = minutesToTime24(Math.min(23 * 60 - 15, cursorMin));
          pinnedGoals = updatePinnedGoal(pinnedGoals, g.id, { time: nextTime });
          reservedUntilByTime.push(cursorMin + duration);
          cursorMin += duration + 10;
          shiftedCount += 1;
        }

        if (includeSecondary) {
          const overdueTasks = sortTasksByTime(tasks).filter(
            (t) =>
              t.shelfId !== PINNED_ROUTINE_SHELF_ID &&
              !t.pinnedGoalId &&
              !t.completed &&
              time24ToMinutes(t.time) < nowMin - 5,
          );
          for (const t of overdueTasks) {
            const est = t.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;
            const nextTime = minutesToTime24(Math.min(23 * 60 - 15, cursorMin));
            tasks = tasks.map((cur) =>
              cur.id === t.id
                ? {
                    ...cur,
                    time: nextTime,
                    timeBlock: deriveTimeBlockFromStart(nextTime, est),
                  }
                : cur,
            );
            cursorMin += est + 10;
            shiftedCount += 1;
          }
        }

        if (shiftedCount > 0) {
          needsSync = true;
          didMutate = true;
          markKind('add');
          appliedSummaries.push(
            `Recovered ${shiftedCount} overdue item${shiftedCount === 1 ? '' : 's'} into open slots`,
          );
        } else {
          skippedSummaries.push('Nothing overdue right now');
        }
        break;
      }

      case 'fix_schedule_conflicts': {
        const projected = syncPinnedRoutineShelf(shelves, tasks, pinnedGoals, activeDateIso);
        const issues = detectScheduleIssues(projected.tasks, projected.shelves, now);
        if (issues.length === 0) {
          skippedSummaries.push('Schedule has no conflicts or overlaps');
          break;
        }
        let fixed = 0;
        for (const issue of issues) {
          const matched = projected.tasks.find((t) => t.id === issue.taskId);
          if (!matched || !isValidTime24(issue.suggestedTime)) continue;
          if (matched.pinnedGoalId) {
            pinnedGoals = updatePinnedGoal(pinnedGoals, matched.pinnedGoalId, {
              time: issue.suggestedTime,
            });
            fixed += 1;
          } else {
            const est = matched.estimatedMinutes ?? DEFAULT_BLOCK_MINUTES;
            tasks = tasks.map((t) =>
              t.id === matched.id
                ? {
                    ...t,
                    time: issue.suggestedTime,
                    timeBlock: deriveTimeBlockFromStart(issue.suggestedTime, est),
                  }
                : t,
            );
            fixed += 1;
          }
        }
        if (fixed > 0) {
          needsSync = true;
          didMutate = true;
          markKind('add');
          appliedSummaries.push(
            `Fixed ${fixed} schedule issue${fixed === 1 ? '' : 's'}`,
          );
        }
        break;
      }

      case 'update_review_note': {
        const key = action.noteKey || `week-${getStartOfWeekIso(activeDateIso)}`;
        weeklyReviewNotes[key] = action.text.slice(0, 1000);
        didMutate = true;
        markKind('add');
        appliedSummaries.push('Saved reflection note');
        break;
      }

      case 'update_profile': {
        const currentProfile: UserProfile = userProfile ?? {
          name: '',
          mainGoal: '',
          avatarAccent: 'slate',
          dailyFocusTargetMinutes: 60,
          onboardingCompleted: true,
          createdAt: activeDateIso,
        };
        userProfile = {
          ...currentProfile,
          ...(action.name ? { name: action.name } : {}),
          ...(action.mainGoal ? { mainGoal: action.mainGoal } : {}),
          ...(action.motto ? { motto: action.motto } : {}),
          ...(action.dailyFocusTargetMinutes !== undefined
            ? { dailyFocusTargetMinutes: action.dailyFocusTargetMinutes }
            : {}),
        };
        didMutate = true;
        markKind('add');
        if (action.mainGoal) appliedSummaries.push(`Main goal updated: ${action.mainGoal}`);
        else if (action.dailyFocusTargetMinutes !== undefined) {
          appliedSummaries.push(`Focus target: ${action.dailyFocusTargetMinutes}m/day`);
        } else {
          appliedSummaries.push('Updated profile');
        }
        break;
      }

      case 'navigate': {
        if (action.target === 'shelves') {
          navigation = { windowTab: 'shelves' };
          appliedSummaries.push('Opened Shelves');
        } else if (action.target === 'planner') {
          navigation = { windowTab: 'planner' };
          appliedSummaries.push('Opened Timetable');
        } else if (
          action.target === 'weekly' ||
          action.target === 'monthly' ||
          action.target === 'ninety'
        ) {
          navigation = { windowTab: 'planner', timetableViewMode: action.target };
          const label =
            action.target === 'ninety'
              ? '90-Day view'
              : action.target === 'monthly'
                ? 'Monthly view'
                : 'Weekly view';
          appliedSummaries.push(`Opened Timetable (${label})`);
        } else if (
          action.target === 'stats' ||
          action.target === 'profile' ||
          action.target === 'add'
        ) {
          navigation = { sheet: action.target };
          const label =
            action.target === 'stats'
              ? 'Statistics'
              : action.target === 'profile'
                ? 'Profile'
                : 'Quick Add';
          appliedSummaries.push(`Opened ${label}`);
        }
        break;
      }

      case 'propose_blueprint': {
        proposeBlueprint = {
          goal: action.goal,
          timeframeMinutes: action.timeframeMinutes ?? 60,
        };
        appliedSummaries.push(`Building blueprint: ${action.goal}`);
        break;
      }
    }
  }

  if (needsSync) {
    const synced = syncPinnedRoutineShelf(shelves, tasks, pinnedGoals, activeDateIso);
    shelves = synced.shelves;
    tasks = synced.tasks;
  } else if (didMutate) {
    tasks = sortTasksByTime(tasks);
  }

  return {
    nextState: {
      ...state,
      shelves,
      tasks,
      pinnedGoals: sortPinnedGoals(pinnedGoals),
      weeklyReviewNotes,
      ...(userProfile ? { userProfile } : {}),
    },
    didMutate,
    appliedSummaries,
    skippedSummaries,
    navigation,
    proposeBlueprint,
    blockedFutureAttempt,
    mutatingKind,
  };
}

function parseTime24FromText(text: string): string | null {
  // Match 12-hour format like "7:30 am", "7pm", "11:15 PM"
  const m12 = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (m12) {
    let hour = Number(m12[1]);
    const min = m12[2] ? Number(m12[2]) : 0;
    const ampm = m12[3].toLowerCase();
    if (ampm === 'pm' && hour < 12) hour += 12;
    if (ampm === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  // Match 24-hour format like "19:30", "07:00"
  const m24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (m24) {
    return `${String(Number(m24[1])).padStart(2, '0')}:${m24[2]}`;
  }
  return null;
}

function cleanQuotedOrPhrase(raw: string): string {
  return raw
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic fallback command parser used when the Gemini API is offline or rate-limited.
 */
export function parseLocalCompanionActions(
  message: string,
  state: PersistedAssistantState,
  now: Date,
  activeDateIso: string = state.activeDateIso,
): CompanionAction[] {
  const trimmed = message.trim();
  const lower = trimmed.toLowerCase();

  // 1. Navigation shortcuts
  if (/^(open|show|go to)\s+(the\s+)?(90[\s-]?day|sprint)/i.test(lower)) {
    return [{ type: 'navigate', target: 'ninety' }];
  }
  if (/^(open|show|go to)\s+(the\s+)?(month|monthly)/i.test(lower)) {
    return [{ type: 'navigate', target: 'monthly' }];
  }
  if (/^(open|show|go to)\s+(the\s+)?(week|weekly|timetable|board|planner)/i.test(lower)) {
    return [{ type: 'navigate', target: 'weekly' }];
  }
  if (/^(open|show|go to)\s+(the\s+)?(stats|statistics|progress|analytics)/i.test(lower)) {
    return [{ type: 'navigate', target: 'stats' }];
  }
  if (/^(open|show|go to)\s+(my\s+)?(profile|settings)/i.test(lower)) {
    return [{ type: 'navigate', target: 'profile' }];
  }
  if (/^(open|show|go to)\s+(the\s+)?shelves/i.test(lower)) {
    return [{ type: 'navigate', target: 'shelves' }];
  }

  // 2. Fix schedule conflicts / recover missed & overdue goals
  if (
    /\b(fix|resolve|clean)\b.*\b(conflict|overlap|schedule|tight|issues?)\b/i.test(lower)
  ) {
    return [{ type: 'fix_schedule_conflicts' }];
  }
  if (
    /\b(recover|reschedule|shift|move)\b.*\b(missed|overdue|late|past)\b/i.test(lower) ||
    /^fix overdue$/i.test(lower)
  ) {
    return [{ type: 'recover_past_goals', includeSecondary: true }];
  }

  // 3. Create shelf
  const createShelfMatch = trimmed.match(
    /(?:create|add|make)\s+(?:a\s+)?(?:new\s+)?shelf\s+(?:called\s+|named\s+)?["']?([^"']+?)["']?$/i,
  );
  if (createShelfMatch) {
    const name = cleanQuotedOrPhrase(createShelfMatch[1]).slice(0, 48);
    if (name) return [{ type: 'create_shelf', name }];
  }

  // 4. Delete shelf
  const deleteShelfMatch = trimmed.match(
    /(?:delete|remove)\s+(?:the\s+)?shelf\s+["']?([^"']+?)["']?$/i,
  );
  if (deleteShelfMatch) {
    const shelfName = cleanQuotedOrPhrase(deleteShelfMatch[1]);
    if (shelfName) return [{ type: 'delete_shelf', shelfName }];
  }

  // 5. Pin goal to timetable
  const pinMatch = trimmed.match(
    /^pin\s+(.+?)(?:\s+at\s+|\s+for\s+)(.+)$/i,
  );
  if (pinMatch) {
    const title = cleanQuotedOrPhrase(pinMatch[1]).slice(0, 80);
    const time24 = parseTime24FromText(pinMatch[2]) ?? minutesToTime24(roundUpToNext5Min(now) + 15);
    if (title) {
      return [{ type: 'pin_goal', title, time24, durationMinutes: 30, recurrence: 'daily' }];
    }
  }

  // 6. Add task to shelf
  const addTaskMatch = trimmed.match(
    /(?:add|embed|schedule)\s+(?:a\s+)?(?:task\s+)?(.+?)(?:\s+at\s+(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?(?:\s+(?:in|to|under)\s+(?:shelf\s+)?(.+))?$/i,
  );
  if (addTaskMatch && /^(add|embed|schedule)\b/i.test(lower)) {
    const rawBody = addTaskMatch[1];
    // Skip if it looks like a general question
    if (!/\?$/.test(trimmed)) {
      const time24 =
        parseTime24FromText(trimmed) ??
        minutesToTime24(Math.min(23 * 60, roundUpToNext5Min(now) + 20));
      const cleanTitle = cleanQuotedOrPhrase(
        rawBody
          .replace(/\b(to|on)\s+(my\s+)?(timetable|pinned\s+routine)\b/i, '')
          .replace(/\bfor\s+\d+\s*(m|min|mins|minutes|h|hr)\b/i, ''),
      ).slice(0, 80);
      const rawShelf = addTaskMatch[3]
        ? cleanQuotedOrPhrase(addTaskMatch[3].replace(/\s+at\s+\d.*$/i, ''))
        : undefined;
      if (cleanTitle && rawShelf?.toLowerCase().includes('timetable')) {
        return [{ type: 'pin_goal', title: cleanTitle, time24, durationMinutes: 30 }];
      }
      if (cleanTitle && cleanTitle.length >= 2) {
        return [{ type: 'add_task', title: cleanTitle, time24, shelfName: rawShelf }];
      }
    }
  }

  // 7. Tick goal for tomorrow / yesterday / today (respects future guard!)
  if (/\b(tick|check|mark|complete)\b/i.test(lower)) {
    const isTomorrow = /\btomorrow\b/i.test(lower);
    const isYesterday = /\byesterday\b/i.test(lower);
    const goals = state.pinnedGoals ?? [];
    const matchedGoal = goals.find((g) => lower.includes(g.title.toLowerCase()));
    if (matchedGoal && (isTomorrow || isYesterday)) {
      const dateIso = addDaysToIso(activeDateIso, isTomorrow ? 1 : -1);
      return [
        { type: 'tick_goal_date', goalId: matchedGoal.id, title: matchedGoal.title, dateIso, completed: true },
      ];
    }
    const matchedTask = state.tasks.find((t) => lower.includes(t.title.toLowerCase()));
    if (matchedTask) {
      return [{ type: 'complete_task', taskId: matchedTask.id, title: matchedTask.title }];
    }
    if (matchedGoal) {
      return [{ type: 'tick_goal_date', goalId: matchedGoal.id, title: matchedGoal.title, dateIso: activeDateIso, completed: true }];
    }
  }

  // 8. Reschedule task or goal
  if (/\b(move|reschedule|shift)\b/i.test(lower)) {
    const time24 = parseTime24FromText(trimmed);
    if (time24) {
      const matchedTask = state.tasks.find((t) => lower.includes(t.title.toLowerCase()));
      if (matchedTask) {
        return [
          { type: 'reschedule_task', taskId: matchedTask.id, title: matchedTask.title, time24 },
        ];
      }
      const matchedGoal = (state.pinnedGoals ?? []).find((g) =>
        lower.includes(g.title.toLowerCase()),
      );
      if (matchedGoal) {
        return [
          { type: 'update_goal', goalId: matchedGoal.id, title: matchedGoal.title, time24 },
        ];
      }
    }
  }

  // 9. Delete task or goal
  const deleteMatch = trimmed.match(/^(?:delete|remove|unpin)\s+(?:task\s+|goal\s+)?["']?([^"']+?)["']?$/i);
  if (deleteMatch) {
    const target = cleanQuotedOrPhrase(deleteMatch[1]);
    const matchedGoal = (state.pinnedGoals ?? []).find(
      (g) => g.title.toLowerCase() === target.toLowerCase(),
    );
    if (matchedGoal) {
      return [{ type: 'delete_goal', goalId: matchedGoal.id, title: matchedGoal.title }];
    }
    const matchedTask = state.tasks.find(
      (t) => t.title.toLowerCase() === target.toLowerCase(),
    );
    if (matchedTask) {
      return [{ type: 'delete_task', taskId: matchedTask.id, title: matchedTask.title }];
    }
  }

  // 10. Save weekly reflection note
  const noteMatch = trimmed.match(/^(?:save\s+note|note|reflect)[:\s]+(.+)$/i);
  if (noteMatch && noteMatch[1].trim().length >= 3) {
    return [{ type: 'update_review_note', text: noteMatch[1].trim() }];
  }

  return [];
}
