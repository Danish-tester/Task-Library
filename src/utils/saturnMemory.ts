import type {
  BestFocusTime,
  SaturnMemory,
  SaturnStyle,
  UserProfile,
} from '../types/assistant';
import type { CompanionAction } from './companionActions';
import type { CompanionContextSnapshot } from './timetable';

export const DEFAULT_SATURN_MEMORY: SaturnMemory = {
  enabled: true,
  whyItMatters: '',
  bestFocusTime: '',
  motivators: '',
  distractions: '',
  notes: [],
};

const VALID_FOCUS_TIMES: ReadonlySet<string> = new Set([
  'morning',
  'afternoon',
  'night',
]);

export function sanitizeBestFocusTime(value: unknown): BestFocusTime | '' {
  return typeof value === 'string' && VALID_FOCUS_TIMES.has(value)
    ? (value as BestFocusTime)
    : '';
}

export function sanitizeSaturnMemory(raw: unknown): SaturnMemory {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SATURN_MEMORY, notes: [] };
  }
  const rec = raw as Record<string, unknown>;
  const rawNotes = Array.isArray(rec.notes) ? rec.notes : [];
  const notes = rawNotes
    .filter(
      (item): item is { id: string; text: string; updatedAt: number } =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).text === 'string' &&
        (item as { text: string }).text.trim().length > 0,
    )
    .slice(-16)
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim().slice(0, 64)
          : `mem-${idx}-${Date.now().toString(36)}`,
      text: item.text.trim().slice(0, 220),
      updatedAt:
        typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : Date.now(),
    }));

  return {
    enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
    whyItMatters:
      typeof rec.whyItMatters === 'string' ? rec.whyItMatters.trim().slice(0, 180) : '',
    bestFocusTime: sanitizeBestFocusTime(rec.bestFocusTime),
    motivators:
      typeof rec.motivators === 'string' ? rec.motivators.trim().slice(0, 180) : '',
    distractions:
      typeof rec.distractions === 'string' ? rec.distractions.trim().slice(0, 180) : '',
    notes,
  };
}

export interface ExtractedMemoryUpdate {
  name?: string;
  whyItMatters?: string;
  bestFocusTime?: BestFocusTime;
  motivators?: string;
  distractions?: string;
  note?: string;
  labels: string[];
}

export function extractMemoryUpdatesFromMessage(
  rawText: string,
): ExtractedMemoryUpdate | null {
  const text = rawText.trim();
  if (!text) return null;

  const update: ExtractedMemoryUpdate = { labels: [] };

  const callMeMatch = text.match(/\bcall me\s+([A-Za-z][A-Za-z' -]{0,28}?)(?:[.!,?]|$)/i);
  if (callMeMatch?.[1]) {
    const name = callMeMatch[1].trim();
    if (name.length >= 2 && name.length <= 30) {
      update.name = name;
      update.labels.push(`Call you "${name}"`);
    }
  }

  const focusMatch = text.match(
    /\b(?:i\s+)?(?:focus|work|study)\s+best\s+(?:in\s+the\s+|at\s+)(morning|afternoon|night|evening)\b/i,
  );
  if (focusMatch?.[1]) {
    const rawSlot = focusMatch[1].toLowerCase();
    const slot: BestFocusTime = rawSlot === 'evening' ? 'night' : (rawSlot as BestFocusTime);
    update.bestFocusTime = slot;
    update.labels.push(`Best focus time: ${slot}`);
  }

  const whyMatch = text.match(
    /\b(?:why\s+(?:this|it)\s+matters|matters\s+to\s+me\s+because|my\s+goal\s+matters\s+because)\s*(?:is|:)?\s+([^.!?\n]{4,140})/i,
  );
  if (whyMatch?.[1]) {
    update.whyItMatters = whyMatch[1].trim();
    update.labels.push('Why your goal matters');
  }

  const motivMatch = text.match(
    /\b(?:what\s+motivates\s+me\s+is|i['’]?m\s+motivated\s+by|motivates\s+me:?)\s+([^.!?\n]{3,120})/i,
  );
  if (motivMatch?.[1]) {
    update.motivators = motivMatch[1].trim();
    update.labels.push('What motivates you');
  }

  const distractMatch = text.match(
    /\b(?:what\s+distracts\s+me\s+is|i\s+get\s+distracted\s+by|distracts\s+me:?)\s+([^.!?\n]{3,120})/i,
  );
  if (distractMatch?.[1]) {
    update.distractions = distractMatch[1].trim();
    update.labels.push('What distracts you');
  }

  const explicitRemember = text.match(
    /\bremember(?:\s+that)?\s+([^.!?\n]{4,160})/i,
  );
  if (
    explicitRemember?.[1] &&
    !update.whyItMatters &&
    !update.bestFocusTime &&
    !update.motivators &&
    !update.distractions &&
    !update.name
  ) {
    update.note = explicitRemember[1].trim();
    update.labels.push(`Saved note`);
  }

  return update.labels.length > 0 ? update : null;
}

export function mergeExtractedMemory(
  profile: UserProfile | undefined,
  extracted: ExtractedMemoryUpdate,
): UserProfile {
  const baseName = extracted.name ?? profile?.name ?? '';
  const prevMem = sanitizeSaturnMemory(profile?.saturnMemory);
  const nextNotes = extracted.note
    ? [
        ...(prevMem.notes ?? []),
        {
          id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          text: extracted.note.slice(0, 220),
          updatedAt: Date.now(),
        },
      ].slice(-16)
    : prevMem.notes ?? [];

  return {
    name: baseName,
    mainGoal: profile?.mainGoal ?? '',
    motto: profile?.motto,
    avatarAccent: profile?.avatarAccent ?? 'emerald',
    dailyFocusTargetMinutes: profile?.dailyFocusTargetMinutes ?? 60,
    onboardingCompleted: profile?.onboardingCompleted ?? true,
    tutorialDismissed: profile?.tutorialDismissed,
    createdAt: profile?.createdAt || new Date().toISOString().slice(0, 10),
    workSchedule: profile?.workSchedule,
    whyItMatters: extracted.whyItMatters ?? profile?.whyItMatters,
    bestFocusTime: extracted.bestFocusTime ?? profile?.bestFocusTime,
    saturnMemory: {
      ...prevMem,
      whyItMatters: extracted.whyItMatters ?? prevMem.whyItMatters,
      bestFocusTime: extracted.bestFocusTime ?? prevMem.bestFocusTime,
      motivators: extracted.motivators ?? prevMem.motivators,
      distractions: extracted.distractions ?? prevMem.distractions,
      notes: nextNotes,
    },
  };
}

export function formatPersonalizedGreeting(
  name: string | null | undefined,
  date: Date = new Date(),
): string {
  const hour = date.getHours();
  const base =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clean = typeof name === 'string' ? name.trim() : '';
  return clean ? `${base}, ${clean}` : base;
}

export function formatAllDoneMessage(name: string | null | undefined): string {
  const clean = typeof name === 'string' ? name.trim() : '';
  return clean
    ? `All done for today, ${clean}. Enjoy your rest.`
    : 'All done for today. Enjoy your rest.';
}

export function formatFiveMinuteReminder(taskTitle: string): string {
  const clean = taskTitle.trim() || 'your next task';
  return `5 minutes to ${clean}. Ready when you are.`;
}

const DELETE_ACTION_TYPES: ReadonlySet<CompanionAction['type']> = new Set([
  'delete_task',
  'delete_shelf',
  'delete_goal',
]);

const MUTATING_ACTION_TYPES: ReadonlySet<CompanionAction['type']> = new Set([
  'create_shelf',
  'delete_shelf',
  'add_task',
  'complete_task',
  'uncomplete_task',
  'reschedule_task',
  'delete_task',
  'pin_goal',
  'update_goal',
  'delete_goal',
  'tick_goal_date',
  'recover_past_goals',
  'fix_schedule_conflicts',
  'update_review_note',
  'update_profile',
]);

const BULK_ACTION_TYPES: ReadonlySet<CompanionAction['type']> = new Set([
  'recover_past_goals',
  'fix_schedule_conflicts',
]);

export function describeCompanionAction(action: CompanionAction): string {
  switch (action.type) {
    case 'delete_task':
      return `Delete task "${action.title ?? action.taskId ?? 'selected task'}"`;
    case 'delete_shelf':
      return `Delete shelf "${action.shelfName ?? action.shelfId ?? 'selected shelf'}" and its tasks`;
    case 'delete_goal':
      return `Delete pinned goal "${action.title ?? action.goalId ?? 'selected goal'}"`;
    case 'create_shelf':
      return `Create shelf "${action.name}"`;
    case 'add_task':
      return `Add "${action.title}" at ${action.time24}`;
    case 'complete_task':
      return `Mark "${action.title ?? action.taskId ?? 'task'}" done`;
    case 'uncomplete_task':
      return `Reopen "${action.title ?? action.taskId ?? 'task'}"`;
    case 'reschedule_task':
      return `Move "${action.title ?? action.taskId ?? 'task'}"${action.time24 ? ` to ${action.time24}` : ''}`;
    case 'pin_goal':
      return `Pin goal "${action.title}" at ${action.time24}`;
    case 'update_goal':
      return `Update goal "${action.newTitle ?? action.title ?? action.goalId ?? 'goal'}"`;
    case 'tick_goal_date':
      return `${action.completed === false ? 'Untick' : 'Tick'} "${action.title ?? 'goal'}" on ${action.dateIso}`;
    case 'recover_past_goals':
      return 'Shift overdue/missed items into open slots today';
    case 'fix_schedule_conflicts':
      return 'Reschedule overlapping or busy-hour conflicts';
    case 'update_review_note':
      return 'Update weekly reflection note';
    case 'update_profile':
      return 'Update your profile details';
    default:
      return 'Apply requested change';
  }
}

export function shouldConfirmCompanionActions(
  actions: CompanionAction[],
): { needsConfirm: boolean; reason: string; summaries: string[] } {
  const mutating = actions.filter((a) => MUTATING_ACTION_TYPES.has(a.type));
  if (mutating.length === 0) {
    return { needsConfirm: false, reason: '', summaries: [] };
  }
  const hasDelete = mutating.some((a) => DELETE_ACTION_TYPES.has(a.type));
  const hasBulk = mutating.some((a) => BULK_ACTION_TYPES.has(a.type));
  const isMulti = mutating.length >= 2;
  if (!hasDelete && !hasBulk && !isMulti) {
    return { needsConfirm: false, reason: '', summaries: [] };
  }

  const reason = hasDelete
    ? 'This deletes something from your Library.'
    : 'This updates several items at once.';
  return {
    needsConfirm: true,
    reason,
    summaries: mutating.map(describeCompanionAction),
  };
}

export interface MorningNotePayload {
  kind: 'morning';
  greeting: string;
  freeTimeLabel: string;
  topTasks: string[];
  body: string;
}

export function buildMorningNote(
  ctx: CompanionContextSnapshot,
  now: Date = new Date(),
  style: SaturnStyle = 'buddy',
): MorningNotePayload {
  const greeting = formatPersonalizedGreeting(ctx.userName, now);
  const freeMinutes = ctx.workSchedule?.enabled
    ? ctx.workSchedule.totalFreeMinutes
    : (ctx.openGaps ?? []).reduce((sum, g) => sum + g.durationMinutes, 0);
  const freeHours = Math.floor(freeMinutes / 60);
  const freeRem = freeMinutes % 60;
  const freeTimeLabel =
    freeMinutes > 0
      ? freeHours > 0 && freeRem > 0
        ? `${freeHours}h ${freeRem}m free`
        : freeHours > 0
          ? `${freeHours}h free`
          : `${freeRem}m free`
      : 'Open schedule';

  const openTasks = (ctx.allTasks ?? [])
    .filter((t) => !t.completed)
    .slice(0, 3)
    .map((t) => t.title);
  const topTasks =
    openTasks.length > 0
      ? openTasks
      : ctx.nextPinnedTitle
        ? [ctx.nextPinnedTitle]
        : [];

  const body =
    topTasks.length > 0
      ? style === 'mentor'
        ? `${freeTimeLabel} today. Focus first on: ${topTasks.join(', ')}.`
        : `You have ${freeTimeLabel} today! Top picks to start lightly: ${topTasks.join(', ')}.`
      : style === 'mentor'
        ? `${freeTimeLabel} today. Your shelves are open — pick one clear priority.`
        : `${freeTimeLabel} today and clear shelves! Want to add one small win?`;

  return { kind: 'morning', greeting, freeTimeLabel, topTasks, body };
}

export interface EveningWrapUpPayload {
  kind: 'evening';
  greeting: string;
  doneCount: number;
  doneTitles: string[];
  observation: string;
  reflectionPrompt: string;
  body: string;
}

export function buildEveningWrapUp(
  ctx: CompanionContextSnapshot,
  now: Date = new Date(),
  style: SaturnStyle = 'buddy',
): EveningWrapUpPayload {
  const greeting = formatPersonalizedGreeting(ctx.userName, now);
  const completed = (ctx.allTasks ?? []).filter((t) => t.completed);
  const doneTitles = completed.slice(0, 4).map((t) => t.title);
  const doneCount = completed.length;

  const observation =
    doneCount > 0
      ? style === 'mentor'
        ? `You completed ${doneCount} item${doneCount === 1 ? '' : 's'} today — steady progress.`
        : `You checked off ${doneCount} item${doneCount === 1 ? '' : 's'} today! Every small tick counted.`
      : style === 'mentor'
        ? 'Quiet day on the shelves. Rest well and begin fresh tomorrow.'
        : 'Quiet day on the shelves — no pressure at all. Rest up for tomorrow.';

  const reflectionPrompt =
    'Optional weekly reflection: What felt light this week, and what tiny tweak helps next week?';

  return {
    kind: 'evening',
    greeting,
    doneCount,
    doneTitles,
    observation,
    reflectionPrompt,
    body:
      doneTitles.length > 0
        ? `${observation} Finished: ${doneTitles.join(', ')}.`
        : observation,
  };
}

export interface ComebackPlan {
  needed: boolean;
  missedDays: number;
  suggestedTitle: string;
  suggestedMinutes: number;
  suggestedSlotLabel: string;
  message: string;
}

export function detectComebackPlan(
  ctx: CompanionContextSnapshot,
): ComebackPlan | null {
  const missedDatesSet = new Set<string>();
  for (const g of ctx.pinnedSummaries ?? []) {
    for (const d of g.missedPastDates ?? []) {
      missedDatesSet.add(d);
    }
  }
  const missedDays = missedDatesSet.size;
  const overdueCount = ctx.overduePinnedTitles?.length ?? 0;

  if (missedDays === 0 && overdueCount < 2) {
    return null;
  }

  const target =
    ctx.overduePinnedTitles[0] ||
    ctx.nextPinnedTitle ||
    ctx.secondaryPendingTitles[0] ||
    'your main goal';
  const openGap = (ctx.openGaps ?? []).find((g) => g.durationMinutes >= 15);
  const suggestedSlotLabel = openGap ? openGap.label : 'your next free window';

  return {
    needed: true,
    missedDays,
    suggestedTitle: target,
    suggestedMinutes: 15,
    suggestedSlotLabel,
    message:
      missedDays > 0
        ? `Coming back after ${missedDays} missed day${missedDays === 1 ? '' : 's'}? No guilt — try a gentle 15m restart on "${target}" during ${suggestedSlotLabel}.`
        : `A couple of blocks slipped past today. Want a smaller 15m restart on "${target}" during ${suggestedSlotLabel}?`,
  };
}

export interface FirstStepBreakdown {
  goal: string;
  firstStep: string;
  minutes: number;
  suggestedSlotLabel: string;
}

export function buildFirstStepGoalBreakdown(
  rawGoal: string,
  ctx: CompanionContextSnapshot,
): FirstStepBreakdown {
  const goal = rawGoal.trim().slice(0, 120);
  const openGap = (ctx.openGaps ?? []).find((g) => g.durationMinutes >= 15);
  const suggestedSlotLabel = openGap ? openGap.label : 'your next open 15m slot';
  return {
    goal,
    firstStep: `Spend 15 calm minutes outlining or starting "${goal}"`,
    minutes: 15,
    suggestedSlotLabel,
  };
}
