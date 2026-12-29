import type {
  ArchivedShelfBreakdown,
  ArchivedTaskSnapshot,
  AssistantPreferences,
  CountdownDisplay,
  AvatarAccent,
  DailyHistoryRecord,
  DarkGlowIntensity,
  FocusDurationMinutes,
  MusicCategory,
  MusicTrackId,
  NotificationMode,
  PersistedAssistantState,
  PlannerViewMode,
  RoutineTemplate,
  RoyaltyFreeTrack,
  SaturnStyle,
  ShelfAccent,
  SoundPackId,
  TaskItem,
  TaskPhase,
  TaskPriority,
  TaskRecurrence,
  TaskShelf,
  ThemeMode,
  UserProfile,
  VoicePreset,
} from '../types/assistant';
import { sanitizeWorkSchedule } from './workSchedule';
import { sanitizeBestFocusTime, sanitizeSaturnMemory } from './saturnMemory';

export const MAX_HISTORY_DAYS = 90;
export const LEGACY_DEFAULT_DATE_ISO = '2026-12-17';
export const STORAGE_KEY = 'daily_assistant_dec17_2026_v1';

const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function isValidDateIso(dateIso: unknown): dateIso is string {
  if (typeof dateIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return false;
  }
  const [year, month, day] = dateIso.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(year, month - 1, day, 12, 0, 0, 0);
  return (
    check.getFullYear() === year &&
    check.getMonth() === month - 1 &&
    check.getDate() === day
  );
}

export function getLocalDateIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateIsoLocal(dateIso: string): Date {
  const [year, month, day] = dateIso.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function formatDisplayDate(dateIso: string): string {
  if (!isValidDateIso(dateIso)) return dateIso;
  const date = parseDateIsoLocal(dateIso);
  return `${SHORT_WEEKDAYS[date.getDay()]}, ${SHORT_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatShortDate(dateIso: string): string {
  if (!isValidDateIso(dateIso)) return dateIso;
  const date = parseDateIsoLocal(dateIso);
  return `${SHORT_WEEKDAYS[date.getDay()]} ${date.getDate()}`;
}

export function formatLongDate(dateIso: string): string {
  if (!isValidDateIso(dateIso)) return dateIso;
  const date = parseDateIsoLocal(dateIso);
  return `${LONG_WEEKDAYS[date.getDay()]}, ${LONG_MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatBriefDateLabel(dateIso: string): string {
  if (!isValidDateIso(dateIso)) return dateIso;
  const date = parseDateIsoLocal(dateIso);
  return `${LONG_WEEKDAYS[date.getDay()]}, ${LONG_MONTHS[date.getMonth()]} ${date.getDate()}`;
}

export const TARGET_DATE_ISO = LEGACY_DEFAULT_DATE_ISO;
export const DISPLAY_DATE_LABEL = formatDisplayDate(LEGACY_DEFAULT_DATE_ISO);

export const VOICE_PRESETS: Array<{
  id: VoicePreset;
  label: string;
  subtitle: string;
}> = [
  { id: 'kore', label: 'Kore', subtitle: 'Warm & calm' },
  { id: 'zephyr', label: 'Zephyr', subtitle: 'Airy & gentle' },
  { id: 'velvet', label: 'Velvet', subtitle: 'Soft mentor' },
];

export const MUSIC_CATEGORIES: MusicCategory[] = [
  'All',
  'Ambient',
  'Piano',
  'Acoustic',
  'Chill',
];

export const ROYALTY_FREE_LIBRARY: RoyaltyFreeTrack[] = [
  {
    id: 'gymnopedie-1',
    title: 'Gymnopedie No. 1',
    artist: 'Kevin MacLeod (Satie)',
    moodTag: 'Gentle Solo Piano',
    category: 'Piano',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/gymnopedie-1',
  },
  {
    id: 'ambiment',
    title: 'Ambiment',
    artist: 'Kevin MacLeod',
    moodTag: 'Warm Ambient Synth',
    category: 'Ambient',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/ambiment',
  },
  {
    id: 'relaxing-piano',
    title: 'Relaxing Piano Music',
    artist: 'Kevin MacLeod',
    moodTag: 'Calm Study Keys',
    category: 'Piano',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/relaxing-piano',
  },
  {
    id: 'deep-relaxation',
    title: 'Deep Relaxation',
    artist: 'Kevin MacLeod',
    moodTag: 'Harp & Electric Piano',
    category: 'Ambient',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/deep-relaxation',
  },
  {
    id: 'ethereal-relaxation',
    title: 'Ethereal Relaxation',
    artist: 'Kevin MacLeod',
    moodTag: 'Strings & Tongue Drum',
    category: 'Ambient',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/ethereal-relaxation',
  },
  {
    id: 'porch-swing',
    title: 'Porch Swing Days',
    artist: 'Kevin MacLeod',
    moodTag: 'Slower Acoustic Strums',
    category: 'Acoustic',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/porch-swing',
  },
  {
    id: 'fluidscape',
    title: 'Fluidscape',
    artist: 'Kevin MacLeod',
    moodTag: 'Mellow Lo-Fi Flow',
    category: 'Chill',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/fluidscape',
  },
  {
    id: 'clean-soul',
    title: 'Clean Soul',
    artist: 'Kevin MacLeod',
    moodTag: 'Soft Chill Groove',
    category: 'Chill',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/clean-soul',
  },
];

export const SHELF_ACCENT_OPTIONS: Array<{
  value: ShelfAccent;
  label: string;
  dotClass: string;
  checkClass: string;
}> = [
  {
    value: 'amber',
    label: 'Amber',
    dotClass: 'bg-[#D97706]',
    checkClass: 'bg-[#D97706] border-[#D97706]',
  },
  {
    value: 'emerald',
    label: 'Emerald',
    dotClass: 'bg-[#059669]',
    checkClass: 'bg-[#059669] border-[#059669]',
  },
  {
    value: 'indigo',
    label: 'Indigo',
    dotClass: 'bg-[#4F46E5]',
    checkClass: 'bg-[#4F46E5] border-[#4F46E5]',
  },
  {
    value: 'rose',
    label: 'Rose',
    dotClass: 'bg-[#E11D48]',
    checkClass: 'bg-[#E11D48] border-[#E11D48]',
  },
  {
    value: 'teal',
    label: 'Teal',
    dotClass: 'bg-[#0D9488]',
    checkClass: 'bg-[#0D9488] border-[#0D9488]',
  },
  {
    value: 'slate',
    label: 'Slate',
    dotClass: 'bg-[#475569]',
    checkClass: 'bg-[#475569] border-[#475569]',
  },
];

export function getAccentMeta(accent: ShelfAccent) {
  return (
    SHELF_ACCENT_OPTIONS.find((item) => item.value === accent) ??
    SHELF_ACCENT_OPTIONS[0]
  );
}

export const DEFAULT_SHELVES: TaskShelf[] = [
  {
    id: 'town',
    name: 'Town Works',
    timeWindow: '11:00 AM – 3:00 PM',
    accent: 'amber',
    collapsed: false,
  },
  {
    id: 'personal',
    name: 'Personal Works',
    timeWindow: 'Evening',
    accent: 'emerald',
    collapsed: true,
  },
];

export const DEFAULT_TASKS: TaskItem[] = [
  {
    id: 'town-1',
    time: '11:00',
    title: "Update brother's Aadhaar biometric",
    shelfId: 'town',
    completed: false,
  },
  {
    id: 'town-2',
    time: '12:30',
    title: 'Get Aadhaar photocopies',
    shelfId: 'town',
    completed: false,
  },
  {
    id: 'town-3',
    time: '13:15',
    title: 'E.V. charger repairing',
    shelfId: 'town',
    completed: false,
  },
  {
    id: 'town-4',
    time: '14:15',
    title: 'Buy peas and vegetables',
    shelfId: 'town',
    completed: false,
  },
  {
    id: 'personal-1',
    time: '16:00',
    title: 'Physics fair work',
    shelfId: 'personal',
    completed: false,
  },
  {
    id: 'personal-2',
    time: '18:00',
    title: 'A.I. Engineering 1st lecture',
    shelfId: 'personal',
    completed: false,
  },
  {
    id: 'personal-3',
    time: '20:00',
    title: 'Hand sketching practice',
    shelfId: 'personal',
    completed: false,
  },
];

export const DEFAULT_PREFERENCES: AssistantPreferences = {
  soundEnabled: true,
  soundPack: 'wood',
  notificationsEnabled: false,
  notificationMode: 'normal',
  voicePreset: 'kore',
  selectedTrackId: 'gymnopedie-1',
  focusMinutes: 25,
  liteEffects: false,
  themeMode: 'light',
  darkGlowIntensity: 'subtle',
  saturnStyle: 'buddy',
  saturnAvatar: 'classic',
  ambientSound: 'off',
  ambientVolume: 0.35,
  morningNoteEnabled: true,
  eveningNoteEnabled: true,
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isValidTime24(time24: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(time24);
}

export function isValidAccent(value: unknown): value is ShelfAccent {
  return SHELF_ACCENT_OPTIONS.some((option) => option.value === value);
}

export function isValidVoicePreset(value: unknown): value is VoicePreset {
  return value === 'kore' || value === 'zephyr' || value === 'velvet';
}

export function isValidNotificationMode(value: unknown): value is NotificationMode {
  return value === 'normal' || value === 'rapid';
}

export function isValidMusicTrackId(value: unknown): value is MusicTrackId {
  return ROYALTY_FREE_LIBRARY.some((track) => track.id === value);
}

export function filterMusicTracksByCategory(
  category: MusicCategory,
): RoyaltyFreeTrack[] {
  if (category === 'All') {
    return ROYALTY_FREE_LIBRARY;
  }
  return ROYALTY_FREE_LIBRARY.filter((track) => track.category === category);
}

export function getMusicTrackById(trackId: MusicTrackId): RoyaltyFreeTrack {
  return (
    ROYALTY_FREE_LIBRARY.find((track) => track.id === trackId) ??
    ROYALTY_FREE_LIBRARY[0]
  );
}

export function getAdjacentMusicTrackId(
  currentTrackId: MusicTrackId,
  direction: 'prev' | 'next',
  tracks: RoyaltyFreeTrack[] = ROYALTY_FREE_LIBRARY,
): MusicTrackId {
  const list = tracks.length > 0 ? tracks : ROYALTY_FREE_LIBRARY;
  const idx = list.findIndex((track) => track.id === currentTrackId);
  if (idx === -1) {
    return list[0].id;
  }
  const offset = direction === 'next' ? 1 : -1;
  const nextIndex = (idx + offset + list.length) % list.length;
  return list[nextIndex].id;
}

export function isValidFocusMinutes(value: unknown): value is FocusDurationMinutes {
  return value === 15 || value === 25 || value === 45;
}

export function formatTime12h(time24: string): string {
  if (!isValidTime24(time24)) {
    return time24;
  }
  const [hourStr, minuteStr] = time24.split(':');
  const hour24 = Number(hourStr);
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${pad2(hour12)}:${minuteStr} ${period}`;
}

export function formatDigitalClock(date: Date): string {
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${pad2(hours12)}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())} ${period}`;
}

export function formatTimerClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function getTaskTargetTimestamp(
  time24: string,
  scheduleDateIso: string = getLocalDateIso(),
): number {
  const [year, month, day] = scheduleDateIso.split('-').map(Number);
  const [hour, minute] = time24.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

export function formatCountdown(
  targetMs: number,
  nowMs: number,
  completed: boolean,
): CountdownDisplay {
  if (completed) {
    return { label: 'Done', state: 'done' };
  }

  const diffSec = Math.floor((targetMs - nowMs) / 1000);

  if (diffSec > 0) {
    if (diffSec < 60) {
      return { label: `in ${pad2(diffSec)}s`, state: 'imminent' };
    }
    if (diffSec < 3600) {
      const minutes = Math.floor(diffSec / 60);
      const seconds = diffSec % 60;
      return {
        label: `in ${minutes}m ${pad2(seconds)}s`,
        state: minutes < 15 ? 'soon' : 'upcoming',
      };
    }
    if (diffSec < 86400) {
      const hours = Math.floor(diffSec / 3600);
      const minutes = Math.floor((diffSec % 3600) / 60);
      const seconds = diffSec % 60;
      return {
        label: `in ${hours}h ${pad2(minutes)}m ${pad2(seconds)}s`,
        state: 'upcoming',
      };
    }
    const days = Math.floor(diffSec / 86400);
    const hours = Math.floor((diffSec % 86400) / 3600);
    const minutes = Math.floor((diffSec % 3600) / 60);
    return {
      label: `in ${days}d ${hours}h ${pad2(minutes)}m`,
      state: 'upcoming',
    };
  }

  if (diffSec > -60) {
    return { label: 'Due now', state: 'due' };
  }

  const elapsedMinutes = Math.floor(Math.abs(diffSec) / 60);
  if (elapsedMinutes < 60) {
    return { label: `-${elapsedMinutes}m`, state: 'overdue' };
  }
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  const remMinutes = elapsedMinutes % 60;
  return { label: `-${elapsedHours}h ${pad2(remMinutes)}m`, state: 'overdue' };
}

export function sortTasksByTime(tasks: TaskItem[]): TaskItem[] {
  return [...tasks].sort((a, b) => a.time.localeCompare(b.time));
}

export interface ShelfStat {
  shelf: TaskShelf;
  total: number;
  completed: number;
  remaining: number;
}

export interface ScheduleStats {
  total: number;
  completed: number;
  remaining: number;
  progressPercent: number;
  perShelf: ShelfStat[];
}

export function computeStats(
  tasks: TaskItem[],
  shelves: TaskShelf[] = DEFAULT_SHELVES,
): ScheduleStats {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.completed).length;
  const remaining = total - completed;
  const progressPercent = total === 0 ? 0 : Math.round((completed / total) * 100);

  const perShelf: ShelfStat[] = shelves.map((shelf) => {
    const shelfTasks = tasks.filter((task) => task.shelfId === shelf.id);
    const shelfCompleted = shelfTasks.filter((task) => task.completed).length;
    return {
      shelf,
      total: shelfTasks.length,
      completed: shelfCompleted,
      remaining: shelfTasks.length - shelfCompleted,
    };
  });

  return {
    total,
    completed,
    remaining,
    progressPercent,
    perShelf,
  };
}

export function getNextPendingTask(
  tasks: TaskItem[],
  nowMs?: number,
  activeDateIso?: string,
): TaskItem | null {
  const pending = sortTasksByTime(tasks.filter((task) => !task.completed));
  if (pending.length === 0) return null;
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) {
    return pending[0];
  }
  const iso = activeDateIso ?? getLocalDateIso(new Date(nowMs));
  const upcoming = pending.find((task) => {
    const startMs = getTaskTargetTimestamp(task.time, iso);
    const durationMs = Math.max(5, task.estimatedMinutes ?? 30) * 60_000;
    return startMs + durationMs > nowMs;
  });
  return upcoming ?? null;
}

export function buildBriefingText(
  tasks: TaskItem[],
  shelves: TaskShelf[] = DEFAULT_SHELVES,
  dateIso: string = getLocalDateIso(),
): string {
  const stats = computeStats(tasks, shelves);
  const dateLabel = formatBriefDateLabel(dateIso);
  if (stats.total === 0) {
    return `No tasks are scheduled for ${dateLabel}.`;
  }
  if (stats.remaining === 0) {
    return `All ${stats.total} tasks for ${dateLabel} are complete. Enjoy your evening.`;
  }
  const activeShelfSummaries = stats.perShelf
    .filter((entry) => entry.remaining > 0)
    .map((entry) => `${entry.remaining} in ${entry.shelf.name}`);
  const summaryClause =
    activeShelfSummaries.length > 0
      ? `, with ${activeShelfSummaries.join(' and ')}`
      : '';
  const nextTask = getNextPendingTask(tasks);
  const nextLine = nextTask
    ? ` Next up at ${formatTime12h(nextTask.time)}: ${nextTask.title}.`
    : '';
  return `${dateLabel} briefing: ${stats.remaining} of ${stats.total} tasks remaining${summaryClause}.${nextLine}`;
}

export function buildNextTaskText(
  tasks: TaskItem[],
  nowMs: number,
  dateIso: string = getLocalDateIso(),
): string {
  const nextTask = getNextPendingTask(tasks);
  if (!nextTask) {
    return 'All scheduled tasks are completed. Nothing left on the list.';
  }
  const targetMs = getTaskTargetTimestamp(nextTask.time, dateIso);
  const countdown = formatCountdown(targetMs, nowMs, false);
  const timingPhrase =
    countdown.state === 'due'
      ? 'due right now'
      : countdown.state === 'overdue'
        ? 'past its scheduled time'
        : `coming up ${countdown.label}`;
  return `Next task at ${formatTime12h(nextTask.time)}: ${nextTask.title}, ${timingPhrase}.`;
}

export function getShelfMotivationQuote(
  tasks: TaskItem[],
  shelves: TaskShelf[],
  index: number,
  dateIso: string = getLocalDateIso(),
): string {
  const nextTask = getNextPendingTask(tasks);
  const stats = computeStats(tasks, shelves);
  const dateLabel = formatBriefDateLabel(dateIso);
  if (stats.remaining === 0) {
    return `Every shelf for ${dateLabel} is clear. Breathe easy and enjoy your evening.`;
  }

  const nextShelf = nextTask
    ? shelves.find((shelf) => shelf.id === nextTask.shelfId)
    : undefined;
  const shelfLabel = nextShelf ? nextShelf.name : 'your schedule';

  const templates = [
    nextTask
      ? `Focus gently on "${nextTask.title}" in ${shelfLabel}—completing one clear block lightens the whole day.`
      : `Stay steady through ${shelfLabel}—small, calm checkmarks build lasting momentum.`,
    `${dateLabel} has ${stats.remaining} tasks left across your shelves. Move calmly, one block at a time.`,
    nextTask
      ? `Once "${nextTask.title}" is checked off in ${shelfLabel}, you protect quiet energy for everything later today.`
      : `Each finished item clears space on your wooden shelves for a calmer evening.`,
  ];

  return templates[Math.abs(index) % templates.length];
}

export function buildTaskSpokenText(task: TaskItem): string {
  const status = task.completed ? 'Completed' : 'Scheduled';
  return `${status} at ${formatTime12h(task.time)}: ${task.title}.`;
}

export interface DueTaskAlert {
  task: TaskItem;
  offsetMinutes: number;
  key: string;
}

export function getNotificationOffsetsForMode(
  mode: NotificationMode = 'normal',
): number[] {
  return mode === 'rapid' ? [5, 3, 2, 1, 0] : [5, 0];
}

export function formatAlertTimingLabel(
  offsetMinutes: number,
  time24: string,
): string {
  const formattedTime = formatTime12h(time24);
  if (offsetMinutes <= 0) {
    return `Due now · ${formattedTime}`;
  }
  return `In ${offsetMinutes} min · ${formattedTime}`;
}

export function findDueTaskAlerts(
  tasks: TaskItem[],
  now: Date,
  notifiedKeys: Set<string>,
  activeDateIso: string = getLocalDateIso(now),
  mode: NotificationMode = 'normal',
): DueTaskAlert[] {
  if (getLocalDateIso(now) !== activeDateIso) {
    return [];
  }

  const currentMinutesOfDay = now.getHours() * 60 + now.getMinutes();
  const offsets = getNotificationOffsetsForMode(mode);
  const alerts: DueTaskAlert[] = [];

  for (const task of tasks) {
    if (task.completed || !isValidTime24(task.time)) {
      continue;
    }
    const [hourStr, minuteStr] = task.time.split(':');
    const taskMinutesOfDay = Number(hourStr) * 60 + Number(minuteStr);
    const diffMinutes = taskMinutesOfDay - currentMinutesOfDay;

    if (!offsets.includes(diffMinutes)) {
      continue;
    }

    const key = `${task.id}@${task.time}@${diffMinutes}`;
    if (notifiedKeys.has(key)) {
      continue;
    }

    alerts.push({
      task,
      offsetMinutes: diffMinutes,
      key,
    });
  }

  return alerts;
}

export function findDueTasksForMinute(
  tasks: TaskItem[],
  now: Date,
  notifiedKeys: Set<string>,
  activeDateIso: string = getLocalDateIso(now),
): TaskItem[] {
  if (getLocalDateIso(now) !== activeDateIso) {
    return [];
  }

  const currentHHMM = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  return tasks.filter((task) => {
    if (task.completed || task.time !== currentHHMM) {
      return false;
    }
    const key = `${task.id}@${task.time}`;
    return !notifiedKeys.has(key);
  });
}

export function clearCompletedTasks(tasks: TaskItem[]): TaskItem[] {
  return tasks.filter((task) => !task.completed);
}

export function shiftOverdueTasksForward(
  tasks: TaskItem[],
  now: Date,
  shiftMinutes: number = 30,
  activeDateIso: string = getLocalDateIso(now),
): { tasks: TaskItem[]; shiftedCount: number } {
  const nowMs = now.getTime();
  const futureDate = new Date(nowMs + shiftMinutes * 60_000);
  const shiftedHours = futureDate.getHours();
  const shiftedMins = futureDate.getMinutes();
  const nextTime24 =
    shiftedHours === 23 && shiftedMins > 55
      ? '23:55'
      : `${pad2(shiftedHours)}:${pad2(shiftedMins)}`;

  let shiftedCount = 0;
  const updated = tasks.map((task) => {
    if (task.completed) return task;
    const targetMs = getTaskTargetTimestamp(task.time, activeDateIso);
    if (targetMs < nowMs - 60_000) {
      shiftedCount += 1;
      return { ...task, time: nextTime24 };
    }
    return task;
  });

  return {
    tasks: sortTasksByTime(updated),
    shiftedCount,
  };
}

// Productivity Score & Day Rollover History Engine
export function computeProductivityScore(
  completedTasks: number,
  totalTasks: number,
  focusMinutes: number = 0,
): { score: number; label: string; tone: 'emerald' | 'indigo' | 'amber' | 'slate' } {
  if (totalTasks <= 0) {
    if (focusMinutes > 0) {
      const focusOnly = Math.min(100, Math.round((focusMinutes / 25) * 20));
      return {
        score: focusOnly,
        label: 'Focus Day',
        tone: 'indigo',
      };
    }
    return {
      score: 0,
      label: 'No Tasks',
      tone: 'slate',
    };
  }

  const completionRatio = Math.min(1, Math.max(0, completedTasks / totalTasks));
  const baseScore = completionRatio * 100;
  const focusBonus =
    completedTasks > 0 ? Math.min(10, Math.floor(Math.max(0, focusMinutes) / 25) * 5) : 0;
  const score = Math.min(100, Math.round(baseScore + focusBonus));

  if (score >= 90) {
    return { score, label: 'Peak Flow', tone: 'emerald' };
  }
  if (score >= 75) {
    return { score, label: 'Strong Pace', tone: 'indigo' };
  }
  if (score >= 50) {
    return { score, label: 'Steady Progress', tone: 'amber' };
  }
  if (score > 0) {
    return { score, label: 'Warming Up', tone: 'amber' };
  }
  return { score: 0, label: 'Not Started', tone: 'slate' };
}

export function buildDailyHistorySnapshot(
  dateIso: string,
  shelves: TaskShelf[],
  tasks: TaskItem[],
  focusMinutes: number = 0,
): DailyHistoryRecord {
  const shelfMap = new Map<string, TaskShelf>();
  shelves.forEach((shelf) => shelfMap.set(shelf.id, shelf));

  const sortedTasks = sortTasksByTime(tasks);
  const totalTasks = sortedTasks.length;
  const completedTasks = sortedTasks.filter((t) => t.completed).length;
  const pendingTasks = totalTasks - completedTasks;
  const completionRate =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
  const { score } = computeProductivityScore(completedTasks, totalTasks, focusMinutes);

  const shelfBreakdown: ArchivedShelfBreakdown[] = shelves.map((shelf) => {
    const shelfTasks = sortedTasks.filter((t) => t.shelfId === shelf.id);
    return {
      shelfId: shelf.id,
      shelfName: shelf.name,
      accent: shelf.accent,
      total: shelfTasks.length,
      completed: shelfTasks.filter((t) => t.completed).length,
    };
  });

  const archivedTasks: ArchivedTaskSnapshot[] = sortedTasks.map((task) => {
    const shelf = shelfMap.get(task.shelfId);
    return {
      id: task.id,
      time: task.time,
      title: task.title,
      shelfName: shelf?.name ?? 'General',
      accent: shelf?.accent ?? 'slate',
      completed: task.completed,
    };
  });

  return {
    dateIso,
    totalTasks,
    completedTasks,
    pendingTasks,
    completionRate,
    productivityScore: score,
    focusMinutes: Math.max(0, Math.round(focusMinutes)),
    shelfBreakdown,
    tasks: archivedTasks,
  };
}

export function rolloverToCurrentDate(
  state: PersistedAssistantState,
  currentDateIso: string,
): {
  state: PersistedAssistantState;
  rolledOver: boolean;
  archivedRecord: DailyHistoryRecord | null;
} {
  if (!isValidDateIso(currentDateIso) || currentDateIso <= state.activeDateIso) {
    return {
      state,
      rolledOver: false,
      archivedRecord: null,
    };
  }

  const shouldArchive = state.tasks.length > 0 || state.todayFocusMinutes > 0;
  let archivedRecord: DailyHistoryRecord | null = null;
  let nextHistory = [...state.history];

  if (shouldArchive) {
    archivedRecord = buildDailyHistorySnapshot(
      state.activeDateIso,
      state.shelves,
      state.tasks,
      state.todayFocusMinutes,
    );
    nextHistory = [
      archivedRecord,
      ...state.history.filter((entry) => entry.dateIso !== state.activeDateIso),
    ]
      .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
      .slice(0, MAX_HISTORY_DAYS);
  }

  const nextTasks = sortTasksByTime(
    state.tasks.map((task) => {
      const preservedDates = normalizeCompletedDates(task.completedDates);
      if (task.completed && !preservedDates.includes(state.activeDateIso)) {
        preservedDates.push(state.activeDateIso);
      }
      const isDoneNextDay = preservedDates.includes(currentDateIso);
      return {
        ...task,
        completedDates: preservedDates,
        completed: isDoneNextDay,
      };
    }),
  );

  return {
    state: {
      ...state,
      activeDateIso: currentDateIso,
      todayFocusMinutes: 0,
      tasks: nextTasks,
      history: nextHistory,
    },
    rolledOver: true,
    archivedRecord,
  };
}

export interface AggregateProductivityStats {
  todayScore: number;
  todayLabel: string;
  todayTone: 'emerald' | 'indigo' | 'amber' | 'slate';
  averageScore: number;
  totalCompletedAllTime: number;
  totalTasksAllTime: number;
  overallCompletionRate: number;
  totalFocusMinutes: number;
  recordedDays: number;
  streakDays: number;
  bestDay: DailyHistoryRecord | null;
}

export function computeAggregateStats(
  activeDateIso: string,
  shelves: TaskShelf[],
  tasks: TaskItem[],
  todayFocusMinutes: number,
  history: DailyHistoryRecord[],
): AggregateProductivityStats {
  const todayCompleted = tasks.filter((t) => t.completed).length;
  const todayTotal = tasks.length;
  const todayScoreMeta = computeProductivityScore(
    todayCompleted,
    todayTotal,
    todayFocusMinutes,
  );

  const historyCompleted = history.reduce((sum, d) => sum + d.completedTasks, 0);
  const historyTotal = history.reduce((sum, d) => sum + d.totalTasks, 0);
  const historyFocus = history.reduce((sum, d) => sum + d.focusMinutes, 0);

  const totalCompletedAllTime = todayCompleted + historyCompleted;
  const totalTasksAllTime = todayTotal + historyTotal;
  const overallCompletionRate =
    totalTasksAllTime === 0
      ? 0
      : Math.round((totalCompletedAllTime / totalTasksAllTime) * 100);
  const totalFocusMinutes = todayFocusMinutes + historyFocus;

  const scoredDays = [
    ...(todayTotal > 0 || todayFocusMinutes > 0 ? [todayScoreMeta.score] : []),
    ...history.map((d) => d.productivityScore),
  ];
  const averageScore =
    scoredDays.length === 0
      ? 0
      : Math.round(scoredDays.reduce((a, b) => a + b, 0) / scoredDays.length);

  // Compute consecutive active days streak ending today (or yesterday if today just started)
  const historyByDate = new Map<string, DailyHistoryRecord>();
  history.forEach((entry) => historyByDate.set(entry.dateIso, entry));

  let streakDays = 0;
  const cursor = parseDateIsoLocal(activeDateIso);
  if (todayCompleted > 0) {
    streakDays = 1;
    cursor.setDate(cursor.getDate() - 1);
  } else {
    cursor.setDate(cursor.getDate() - 1);
  }

  for (let i = 0; i < MAX_HISTORY_DAYS; i++) {
    const iso = getLocalDateIso(cursor);
    const entry = historyByDate.get(iso);
    if (entry && entry.completedTasks > 0) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  const bestDay =
    history.length === 0
      ? null
      : history.reduce((best, current) =>
          current.productivityScore > best.productivityScore ? current : best,
        );

  return {
    todayScore: todayScoreMeta.score,
    todayLabel: todayScoreMeta.label,
    todayTone: todayScoreMeta.tone,
    averageScore,
    totalCompletedAllTime,
    totalTasksAllTime,
    overallCompletionRate,
    totalFocusMinutes,
    recordedDays: history.length,
    streakDays,
    bestDay,
  };
}

export type TaskMetaOptions = Partial<
  Pick<
    TaskItem,
    | 'completedDates'
    | 'category'
    | 'recurrence'
    | 'customWeekdays'
    | 'priority'
    | 'estimatedMinutes'
    | 'timeBlock'
    | 'phase'
    | 'scheduledDateIso'
    | 'notes'
  >
>;

export function isValidRecurrence(value: unknown): value is TaskRecurrence {
  return (
    value === 'once' ||
    value === 'daily' ||
    value === 'weekly' ||
    value === 'weekdays' ||
    value === 'custom'
  );
}

export function isValidPriority(value: unknown): value is TaskPriority {
  return value === 'core' || value === 'normal';
}

export function isValidTaskPhase(value: unknown): value is TaskPhase {
  return (
    value === 'days_1_30' ||
    value === 'days_31_60' ||
    value === 'days_61_90'
  );
}

export function isValidPlannerViewMode(value: unknown): value is PlannerViewMode {
  return (
    value === 'board' ||
    value === 'weekly' ||
    value === 'monthly' ||
    value === 'ninety'
  );
}

export function normalizeCompletedDates(dates: unknown): string[] {
  if (!Array.isArray(dates)) return [];
  const seen = new Set<string>();
  for (const item of dates) {
    if (isValidDateIso(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen).sort();
}

export function deriveTimeBlockFromStart(
  time24: string,
  estimatedMinutes: number = 30,
): string {
  if (!isValidTime24(time24)) return time24;
  const [h, m] = time24.split(':').map(Number);
  const startMin = h * 60 + m;
  const endMin = Math.min(23 * 60 + 59, startMin + Math.max(5, Math.round(estimatedMinutes)));
  const eh = Math.floor(endMin / 60);
  const em = endMin % 60;
  return `${pad2(h)}:${pad2(m)}–${pad2(eh)}:${pad2(em)}`;
}

export function isTaskCompletedOnDate(
  task: TaskItem,
  isoDate: string,
  activeDateIso?: string,
): boolean {
  if (Array.isArray(task.completedDates) && task.completedDates.length > 0) {
    if (task.completedDates.includes(isoDate)) return true;
  }
  if (activeDateIso && isoDate === activeDateIso) {
    return Boolean(task.completed);
  }
  return false;
}

export function isTaskScheduledOnDate(
  task: TaskItem,
  isoDate: string,
  activeDateIso: string,
): boolean {
  const recurrence: TaskRecurrence = task.recurrence ?? 'daily';
  if (recurrence === 'daily') return true;
  const target = parseDateIsoLocal(isoDate);
  const dow = target.getDay(); // 0=Sun..6=Sat
  if (recurrence === 'weekdays') {
    return dow >= 1 && dow <= 5;
  }
  if (recurrence === 'weekly') {
    const anchorIso = isValidDateIso(task.scheduledDateIso)
      ? task.scheduledDateIso
      : activeDateIso;
    return parseDateIsoLocal(anchorIso).getDay() === dow;
  }
  if (recurrence === 'custom') {
    const allowed = Array.isArray(task.customWeekdays) && task.customWeekdays.length > 0
      ? task.customWeekdays
      : [1, 2, 3, 4, 5];
    return allowed.includes(dow);
  }
  // 'once'
  const oneOffDate = isValidDateIso(task.scheduledDateIso)
    ? task.scheduledDateIso
    : activeDateIso;
  return isoDate === oneOffDate;
}

/**
 * Single source of truth for toggling completion across Shelves/TaskSection,
 * Weekly, Monthly, 90-Day tables, and Statistics.
 * Only modifies the clicked isoDate and keeps `task.completed` synced with activeDateIso.
 */
export function toggleTaskCompletion(
  tasks: TaskItem[],
  taskId: string,
  isoDate: string,
  activeDateIso: string,
): TaskItem[] {
  return tasks.map((task) => {
    if (task.id !== taskId) return task;
    const currentSet = new Set(normalizeCompletedDates(task.completedDates));
    if (task.completed && activeDateIso) {
      currentSet.add(activeDateIso);
    }
    if (currentSet.has(isoDate)) {
      currentSet.delete(isoDate);
    } else {
      currentSet.add(isoDate);
    }
    const nextDates = Array.from(currentSet).sort();
    return {
      ...task,
      completedDates: nextDates,
      completed: nextDates.includes(activeDateIso),
    };
  });
}

export function updateTaskMeta(
  tasks: TaskItem[],
  taskId: string,
  patch: Partial<
    Pick<
      TaskItem,
      | 'title'
      | 'time'
      | 'shelfId'
      | 'category'
      | 'recurrence'
      | 'customWeekdays'
      | 'priority'
      | 'estimatedMinutes'
      | 'timeBlock'
      | 'phase'
      | 'scheduledDateIso'
      | 'notes'
    >
  >,
): TaskItem[] {
  const next = tasks.map((task) => {
    if (task.id !== taskId) return task;
    const updated: TaskItem = {
      ...task,
      ...patch,
    };
    if (typeof patch.time === 'string' && !isValidTime24(patch.time)) {
      updated.time = task.time;
    }
    if (typeof patch.title === 'string') {
      const cleaned = patch.title.trim();
      updated.title = cleaned || task.title;
    }
    if (typeof patch.estimatedMinutes === 'number') {
      updated.estimatedMinutes = Math.max(5, Math.min(480, Math.round(patch.estimatedMinutes)));
    }
    return updated;
  });
  return sortTasksByTime(next);
}

export function computeTaskStreak(
  task: TaskItem,
  anchorDateIso: string,
  maxLookbackDays: number = 90,
): number {
  const dateSet = new Set(normalizeCompletedDates(task.completedDates));
  if (task.completed && isValidDateIso(anchorDateIso)) {
    dateSet.add(anchorDateIso);
  }
  if (dateSet.size === 0) return 0;

  let streak = 0;
  const cursor = parseDateIsoLocal(anchorDateIso);
  if (!dateSet.has(anchorDateIso)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  for (let i = 0; i < maxLookbackDays; i++) {
    const iso = getLocalDateIso(cursor);
    if (!isTaskScheduledOnDate(task, iso, anchorDateIso)) {
      // Don't break streak on unscheduled days for weekly/weekdays/custom routines
      cursor.setDate(cursor.getDate() - 1);
      continue;
    }
    if (dateSet.has(iso)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  return streak;
}

export function createTask(
  title: string,
  time24: string,
  shelfId: string,
  options?: TaskMetaOptions,
): TaskItem {
  const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const estimatedMinutes =
    typeof options?.estimatedMinutes === 'number' && Number.isFinite(options.estimatedMinutes)
      ? Math.max(5, Math.min(480, Math.round(options.estimatedMinutes)))
      : 30;
  const recurrence: TaskRecurrence = options?.recurrence ?? 'daily';
  const priority: TaskPriority = options?.priority ?? 'normal';
  const phase: TaskPhase = options?.phase ?? 'days_1_30';
  const timeBlock =
    typeof options?.timeBlock === 'string' && options.timeBlock.trim()
      ? options.timeBlock.trim().slice(0, 32)
      : deriveTimeBlockFromStart(time24, estimatedMinutes);

  return {
    id,
    title: title.trim(),
    time: time24,
    shelfId,
    completed: false,
    completedDates: normalizeCompletedDates(options?.completedDates),
    category: options?.category?.trim().slice(0, 32),
    recurrence,
    customWeekdays:
      recurrence === 'custom' && Array.isArray(options?.customWeekdays)
        ? options.customWeekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
        : undefined,
    priority,
    estimatedMinutes,
    timeBlock,
    phase,
    scheduledDateIso:
      options?.scheduledDateIso && isValidDateIso(options.scheduledDateIso)
        ? options.scheduledDateIso
        : undefined,
    notes:
      typeof options?.notes === 'string' && options.notes.trim()
        ? options.notes.trim().slice(0, 240)
        : undefined,
  };
}

export function createShelf(
  name: string,
  timeWindow: string,
  accent: ShelfAccent,
): TaskShelf {
  const slug =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'shelf';
  const id = `${slug}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  return {
    id,
    name: name.trim(),
    timeWindow: timeWindow.trim(),
    accent,
    collapsed: false,
  };
}

export function enforceSingleOpenShelf(shelves: TaskShelf[]): TaskShelf[] {
  let foundOpen = false;
  return shelves.map((shelf) => {
    if (!shelf.collapsed) {
      if (!foundOpen) {
        foundOpen = true;
        return shelf;
      }
      return { ...shelf, collapsed: true };
    }
    return shelf;
  });
}

export function toggleSingleOpenShelf(
  shelves: TaskShelf[],
  targetShelfId: string,
): TaskShelf[] {
  const target = shelves.find((shelf) => shelf.id === targetShelfId);
  if (!target) return shelves;
  const shouldOpen = target.collapsed;
  return shelves.map((shelf) =>
    shelf.id === targetShelfId
      ? { ...shelf, collapsed: !shouldOpen }
      : { ...shelf, collapsed: true },
  );
}

export function openOnlyShelf(
  shelves: TaskShelf[],
  targetShelfId: string,
): TaskShelf[] {
  return shelves.map((shelf) => ({
    ...shelf,
    collapsed: shelf.id !== targetShelfId,
  }));
}

export function removeShelfAndTasks(
  shelves: TaskShelf[],
  tasks: TaskItem[],
  shelfId: string,
): { shelves: TaskShelf[]; tasks: TaskItem[] } {
  return {
    shelves: shelves.filter((shelf) => shelf.id !== shelfId),
    tasks: tasks.filter((task) => task.shelfId !== shelfId),
  };
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function parseValidHistory(rawHistory: unknown): DailyHistoryRecord[] {
  if (!Array.isArray(rawHistory)) {
    return [];
  }
  return rawHistory
    .filter((item): item is DailyHistoryRecord => {
      if (!item || typeof item !== 'object') return false;
      const rec = item as Record<string, unknown>;
      return (
        isValidDateIso(rec.dateIso) &&
        typeof rec.totalTasks === 'number' &&
        typeof rec.completedTasks === 'number' &&
        typeof rec.productivityScore === 'number' &&
        Array.isArray(rec.tasks)
      );
    })
    .map((rec) => ({
      dateIso: rec.dateIso,
      totalTasks: Math.max(0, Math.round(rec.totalTasks)),
      completedTasks: Math.max(0, Math.round(rec.completedTasks)),
      pendingTasks:
        typeof rec.pendingTasks === 'number'
          ? Math.max(0, Math.round(rec.pendingTasks))
          : Math.max(0, Math.round(rec.totalTasks - rec.completedTasks)),
      completionRate:
        typeof rec.completionRate === 'number'
          ? Math.min(100, Math.max(0, Math.round(rec.completionRate)))
          : rec.totalTasks === 0
            ? 0
            : Math.round((rec.completedTasks / rec.totalTasks) * 100),
      productivityScore: Math.min(100, Math.max(0, Math.round(rec.productivityScore))),
      focusMinutes:
        typeof rec.focusMinutes === 'number' ? Math.max(0, Math.round(rec.focusMinutes)) : 0,
      shelfBreakdown: Array.isArray(rec.shelfBreakdown) ? rec.shelfBreakdown : [],
      tasks: rec.tasks.filter(
        (t): t is ArchivedTaskSnapshot =>
          Boolean(t) &&
          typeof t.id === 'string' &&
          typeof t.title === 'string' &&
          typeof t.time === 'string' &&
          typeof t.shelfName === 'string' &&
          typeof t.completed === 'boolean',
      ),
    }))
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .slice(0, MAX_HISTORY_DAYS);
}

function parseValidCustomTemplates(rawTemplates: unknown): RoutineTemplate[] {
  if (!Array.isArray(rawTemplates)) {
    return [];
  }
  return rawTemplates
    .filter((item): item is RoutineTemplate => {
      if (!item || typeof item !== 'object') return false;
      const rec = item as Record<string, unknown>;
      return (
        typeof rec.id === 'string' &&
        typeof rec.name === 'string' &&
        rec.name.trim().length > 0 &&
        isValidAccent(rec.accent) &&
        Array.isArray(rec.shelves) &&
        rec.shelves.length > 0
      );
    })
    .map((tpl) => ({
      id: tpl.id,
      name: tpl.name.trim().slice(0, 40),
      description: typeof tpl.description === 'string' ? tpl.description.slice(0, 90) : '',
      accent: tpl.accent,
      builtIn: false,
      estimatedMinutes:
        typeof tpl.estimatedMinutes === 'number'
          ? Math.max(15, Math.round(tpl.estimatedMinutes))
          : 60,
      shelves: tpl.shelves
        .filter(
          (s) =>
            Boolean(s) &&
            typeof s.title === 'string' &&
            s.title.trim().length > 0 &&
            isValidAccent(s.accent) &&
            Array.isArray(s.tasks) &&
            s.tasks.length > 0,
        )
        .map((s) => ({
          title: s.title.trim().slice(0, 45),
          accent: s.accent,
          timeWindow: typeof s.timeWindow === 'string' ? s.timeWindow.slice(0, 32) : undefined,
          tasks: s.tasks
            .filter(
              (t) =>
                Boolean(t) &&
                typeof t.title === 'string' &&
                t.title.trim().length > 0 &&
                typeof t.offsetMinutes === 'number',
            )
            .map((t) => ({
              offsetMinutes: Math.max(0, Math.round(t.offsetMinutes)),
              title: t.title.trim().slice(0, 80),
              note: typeof t.note === 'string' ? t.note.slice(0, 80) : undefined,
            })),
        }))
        .filter((s) => s.tasks.length > 0),
    }))
    .filter((tpl) => tpl.shelves.length > 0)
    .slice(0, 20);
}

export function loadPersistedState(
  storage: StorageLike | null,
  currentDateIso: string = getLocalDateIso(),
): PersistedAssistantState {
  const defaultState: PersistedAssistantState = {
    activeDateIso: currentDateIso,
    todayFocusMinutes: 0,
    shelves: DEFAULT_SHELVES,
    tasks: DEFAULT_TASKS,
    history: [],
    customTemplates: [],
    preferences: DEFAULT_PREFERENCES,
  };

  if (!storage) {
    return defaultState;
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultState;
    }

    const parsed = JSON.parse(raw) as {
      activeDateIso?: unknown;
      todayFocusMinutes?: unknown;
      shelves?: unknown;
      tasks?: unknown;
      history?: unknown;
      customTemplates?: unknown;
      weeklyReviewNotes?: unknown;
      preferences?: {
        soundEnabled?: unknown;
        notificationsEnabled?: unknown;
        notificationMode?: unknown;
        voicePreset?: unknown;
        selectedTrackId?: unknown;
        focusMinutes?: unknown;
        liteEffects?: unknown;
        plannerViewMode?: unknown;
        sprintStartDateIso?: unknown;
        collapsedGroups?: { town?: unknown; personal?: unknown };
      };
    };

    let validShelves: TaskShelf[];
    if (Array.isArray(parsed.shelves)) {
      validShelves = parsed.shelves
        .filter(
          (item): item is TaskShelf =>
            Boolean(item) &&
            typeof (item as TaskShelf).id === 'string' &&
            typeof (item as TaskShelf).name === 'string' &&
            (item as TaskShelf).name.trim().length > 0 &&
            isValidAccent((item as TaskShelf).accent) &&
            typeof (item as TaskShelf).collapsed === 'boolean',
        )
        .map((item) => ({
          ...item,
          timeWindow: typeof item.timeWindow === 'string' ? item.timeWindow : '',
          isSystemPinned: Boolean((item as TaskShelf).isSystemPinned),
        }));
    } else {
      const legacyCollapsed = parsed.preferences?.collapsedGroups;
      validShelves = DEFAULT_SHELVES.map((shelf) => ({
        ...shelf,
        collapsed:
          shelf.id === 'town' && typeof legacyCollapsed?.town === 'boolean'
            ? legacyCollapsed.town
            : shelf.id === 'personal' && typeof legacyCollapsed?.personal === 'boolean'
              ? legacyCollapsed.personal
              : false,
      }));
    }

    const shelfIds = new Set(validShelves.map((s) => s.id));

    let validTasks: TaskItem[];
    if (Array.isArray(parsed.tasks)) {
      validTasks = parsed.tasks
        .map((rawItem) => {
          if (!rawItem || typeof rawItem !== 'object') return null;
          const record = rawItem as Record<string, unknown>;
          const id = record.id;
          const title = record.title;
          const time = record.time;
          const completed = record.completed;
          const shelfId =
            typeof record.shelfId === 'string'
              ? record.shelfId
              : record.group === 'town' || record.group === 'personal'
                ? record.group
                : null;
          if (
            typeof id === 'string' &&
            typeof title === 'string' &&
            typeof time === 'string' &&
            isValidTime24(time) &&
            typeof shelfId === 'string' &&
            shelfIds.has(shelfId) &&
            typeof completed === 'boolean'
          ) {
            const parsedDates = normalizeCompletedDates(record.completedDates);
            const task: TaskItem = {
              id,
              title,
              time,
              shelfId,
              completed,
              completedDates: parsedDates,
              pinnedGoalId:
                typeof record.pinnedGoalId === 'string' ? record.pinnedGoalId : undefined,
              category:
                typeof record.category === 'string' && record.category.trim()
                  ? record.category.trim().slice(0, 32)
                  : undefined,
              recurrence: isValidRecurrence(record.recurrence)
                ? record.recurrence
                : 'daily',
              customWeekdays: Array.isArray(record.customWeekdays)
                ? record.customWeekdays.filter(
                    (d): d is number =>
                      typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
                  )
                : undefined,
              priority: isValidPriority(record.priority)
                ? record.priority
                : 'normal',
              estimatedMinutes:
                typeof record.estimatedMinutes === 'number' &&
                Number.isFinite(record.estimatedMinutes)
                  ? Math.max(5, Math.min(480, Math.round(record.estimatedMinutes)))
                  : 30,
              timeBlock:
                typeof record.timeBlock === 'string' && record.timeBlock.trim()
                  ? record.timeBlock.trim().slice(0, 32)
                  : deriveTimeBlockFromStart(
                      time,
                      typeof record.estimatedMinutes === 'number'
                        ? record.estimatedMinutes
                        : 30,
                    ),
              phase: isValidTaskPhase(record.phase)
                ? record.phase
                : 'days_1_30',
              scheduledDateIso: isValidDateIso(record.scheduledDateIso)
                ? record.scheduledDateIso
                : undefined,
              notes:
                typeof record.notes === 'string' && record.notes.trim()
                  ? record.notes.trim().slice(0, 240)
                  : undefined,
            };
            return task;
          }
          return null;
        })
        .filter((item): item is TaskItem => item !== null);
    } else {
      validTasks = DEFAULT_TASKS.filter((task) => shelfIds.has(task.shelfId));
    }

    const prefs = parsed.preferences as
      | (typeof parsed.preferences & { soundPack?: unknown })
      | undefined;
    const rawSoundPack = prefs?.soundPack;
    const validSoundPack: SoundPackId =
      rawSoundPack === 'wood' ||
      rawSoundPack === 'soft' ||
      rawSoundPack === 'crisp' ||
      rawSoundPack === 'retro'
        ? rawSoundPack
        : 'wood';
    const validPrefs: AssistantPreferences = {
      soundEnabled:
        typeof prefs?.soundEnabled === 'boolean'
          ? prefs.soundEnabled
          : DEFAULT_PREFERENCES.soundEnabled,
      soundPack: validSoundPack,
      notificationsEnabled:
        typeof prefs?.notificationsEnabled === 'boolean'
          ? prefs.notificationsEnabled
          : DEFAULT_PREFERENCES.notificationsEnabled,
      notificationMode: isValidNotificationMode(prefs?.notificationMode)
        ? prefs.notificationMode
        : DEFAULT_PREFERENCES.notificationMode,
      voicePreset: isValidVoicePreset(prefs?.voicePreset)
        ? prefs.voicePreset
        : DEFAULT_PREFERENCES.voicePreset,
      selectedTrackId: isValidMusicTrackId(prefs?.selectedTrackId)
        ? prefs.selectedTrackId
        : DEFAULT_PREFERENCES.selectedTrackId,
      focusMinutes: isValidFocusMinutes(prefs?.focusMinutes)
        ? prefs.focusMinutes
        : DEFAULT_PREFERENCES.focusMinutes,
      liteEffects:
        typeof prefs?.liteEffects === 'boolean'
          ? prefs.liteEffects
          : Boolean(DEFAULT_PREFERENCES.liteEffects),
      plannerViewMode: isValidPlannerViewMode(prefs?.plannerViewMode)
        ? prefs.plannerViewMode
        : 'weekly',
      timetableViewMode:
        (prefs as { timetableViewMode?: unknown })?.timetableViewMode === 'weekly' ||
        (prefs as { timetableViewMode?: unknown })?.timetableViewMode === 'monthly' ||
        (prefs as { timetableViewMode?: unknown })?.timetableViewMode === 'ninety'
          ? ((prefs as { timetableViewMode: 'weekly' | 'monthly' | 'ninety' }).timetableViewMode)
          : 'weekly',
      sprintStartDateIso: isValidDateIso(prefs?.sprintStartDateIso)
        ? prefs.sprintStartDateIso
        : currentDateIso,
      themeMode:
        (prefs as { themeMode?: unknown })?.themeMode === 'dark' ||
        (prefs as { themeMode?: unknown })?.themeMode === 'light'
          ? ((prefs as { themeMode: ThemeMode }).themeMode)
          : 'light',
      darkGlowIntensity:
        (prefs as { darkGlowIntensity?: unknown })?.darkGlowIntensity === 'vivid' ||
        (prefs as { darkGlowIntensity?: unknown })?.darkGlowIntensity === 'subtle'
          ? ((prefs as { darkGlowIntensity: DarkGlowIntensity }).darkGlowIntensity)
          : 'subtle',
      saturnStyle:
        (prefs as { saturnStyle?: unknown })?.saturnStyle === 'mentor' ||
        (prefs as { saturnStyle?: unknown })?.saturnStyle === 'buddy'
          ? ((prefs as { saturnStyle: SaturnStyle }).saturnStyle)
          : 'buddy',
      saturnAvatar:
        (prefs as { saturnAvatar?: unknown })?.saturnAvatar === 'astro' ||
        (prefs as { saturnAvatar?: unknown })?.saturnAvatar === 'scholar' ||
        (prefs as { saturnAvatar?: unknown })?.saturnAvatar === 'cozy' ||
        (prefs as { saturnAvatar?: unknown })?.saturnAvatar === 'classic'
          ? ((prefs as { saturnAvatar: AssistantPreferences['saturnAvatar'] }).saturnAvatar)
          : 'classic',
      ambientSound:
        (prefs as { ambientSound?: unknown })?.ambientSound === 'rain' ||
        (prefs as { ambientSound?: unknown })?.ambientSound === 'fireplace' ||
        (prefs as { ambientSound?: unknown })?.ambientSound === 'night' ||
        (prefs as { ambientSound?: unknown })?.ambientSound === 'library' ||
        (prefs as { ambientSound?: unknown })?.ambientSound === 'orbit' ||
        (prefs as { ambientSound?: unknown })?.ambientSound === 'off'
          ? ((prefs as { ambientSound: AssistantPreferences['ambientSound'] }).ambientSound)
          : 'off',
      ambientVolume:
        typeof (prefs as { ambientVolume?: unknown })?.ambientVolume === 'number' &&
        Number.isFinite((prefs as { ambientVolume: number }).ambientVolume)
          ? Math.max(0, Math.min(1, Number((prefs as { ambientVolume: number }).ambientVolume.toFixed(2))))
          : 0.35,
      morningNoteEnabled:
        typeof (prefs as { morningNoteEnabled?: unknown })?.morningNoteEnabled === 'boolean'
          ? (prefs as { morningNoteEnabled: boolean }).morningNoteEnabled
          : true,
      eveningNoteEnabled:
        typeof (prefs as { eveningNoteEnabled?: unknown })?.eveningNoteEnabled === 'boolean'
          ? (prefs as { eveningNoteEnabled: boolean }).eveningNoteEnabled
          : true,
      lastMorningNoteDateIso: isValidDateIso(
        (prefs as { lastMorningNoteDateIso?: unknown })?.lastMorningNoteDateIso,
      )
        ? (prefs as { lastMorningNoteDateIso: string }).lastMorningNoteDateIso
        : undefined,
      lastEveningNoteDateIso: isValidDateIso(
        (prefs as { lastEveningNoteDateIso?: unknown })?.lastEveningNoteDateIso,
      )
        ? (prefs as { lastEveningNoteDateIso: string }).lastEveningNoteDateIso
        : undefined,
      dismissedMorningNoteDateIso: isValidDateIso(
        (prefs as { dismissedMorningNoteDateIso?: unknown })?.dismissedMorningNoteDateIso,
      )
        ? (prefs as { dismissedMorningNoteDateIso: string }).dismissedMorningNoteDateIso
        : undefined,
      dismissedEveningNoteDateIso: isValidDateIso(
        (prefs as { dismissedEveningNoteDateIso?: unknown })?.dismissedEveningNoteDateIso,
      )
        ? (prefs as { dismissedEveningNoteDateIso: string }).dismissedEveningNoteDateIso
        : undefined,
    };

    const validNotes: Record<string, string> = {};
    if (parsed.weeklyReviewNotes && typeof parsed.weeklyReviewNotes === 'object') {
      for (const [k, v] of Object.entries(parsed.weeklyReviewNotes as Record<string, unknown>)) {
        if (typeof v === 'string' && k.length <= 64) {
          validNotes[k] = v.slice(0, 1000);
        }
      }
    }

    const hasLegacyV1Markers =
      Boolean(parsed.preferences?.collapsedGroups) ||
      (Array.isArray(parsed.tasks) &&
        parsed.tasks.some(
          (item) =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as Record<string, unknown>).group === 'town' ||
              (item as Record<string, unknown>).group === 'personal'),
        ));

    const storedDateIso = isValidDateIso(parsed.activeDateIso)
      ? parsed.activeDateIso
      : hasLegacyV1Markers
        ? LEGACY_DEFAULT_DATE_ISO
        : currentDateIso;

    // Backfill completedDates cleanly for legacy tasks that only had completed: true
    const syncedTasks = validTasks.map((t) => {
      const dates = normalizeCompletedDates(t.completedDates);
      if (t.completed && !dates.includes(storedDateIso)) {
        dates.push(storedDateIso);
        dates.sort();
      }
      return {
        ...t,
        completedDates: dates,
        completed: t.completed || dates.includes(storedDateIso),
      };
    });

    const rawProfile = (parsed as { userProfile?: unknown }).userProfile;
    let validUserProfile: UserProfile | undefined;
    if (rawProfile && typeof rawProfile === 'object') {
      const p = rawProfile as Record<string, unknown>;
      const accent: AvatarAccent =
        p.avatarAccent === 'slate' ||
        p.avatarAccent === 'walnut' ||
        p.avatarAccent === 'emerald' ||
        p.avatarAccent === 'brass' ||
        p.avatarAccent === 'coral'
          ? p.avatarAccent
          : 'slate';
      const target =
        typeof p.dailyFocusTargetMinutes === 'number' && Number.isFinite(p.dailyFocusTargetMinutes)
          ? Math.max(15, Math.min(240, Math.round(p.dailyFocusTargetMinutes)))
          : 60;
      const cleanName = typeof p.name === 'string' ? p.name.trim().slice(0, 40) : '';
      const cleanGoal = typeof p.mainGoal === 'string' ? p.mainGoal.trim().slice(0, 120) : '';
      const cleanMotto =
        typeof p.motto === 'string' && p.motto.trim()
          ? p.motto.trim().slice(0, 100)
          : undefined;
      const cleanWorkSchedule = sanitizeWorkSchedule(p.workSchedule);
      const cleanWhy =
        typeof p.whyItMatters === 'string' && p.whyItMatters.trim()
          ? p.whyItMatters.trim().slice(0, 180)
          : undefined;
      const cleanFocus = sanitizeBestFocusTime(p.bestFocusTime);
      const cleanMemory =
        p.saturnMemory && typeof p.saturnMemory === 'object'
          ? sanitizeSaturnMemory(p.saturnMemory)
          : undefined;
      const rawLibId = (p as { libraryId?: unknown }).libraryId;
      const cleanLibraryId =
        typeof rawLibId === 'string' && /^LIB-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/.test(rawLibId)
          ? rawLibId
          : undefined;
      const rawBio = (p as { bio?: unknown }).bio;
      const cleanBio = typeof rawBio === 'string' ? rawBio.trim().slice(0, 180) : '';
      const rawWinCap = (p as { winningMomentCaption?: unknown }).winningMomentCaption;
      const cleanWinCaption = typeof rawWinCap === 'string' ? rawWinCap.trim().slice(0, 120) : '';
      const rawWinImg = (p as { winningMomentImage?: unknown }).winningMomentImage;
      const cleanWinImg =
        typeof rawWinImg === 'string' &&
        rawWinImg.length <= 220_000 &&
        /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawWinImg)
          ? rawWinImg
          : undefined;
      const rawPinHash = (p as { pinHash?: unknown }).pinHash;
      const rawPinSalt = (p as { pinSalt?: unknown }).pinSalt;
      const cleanPinHash =
        typeof rawPinHash === 'string' && /^[a-f0-9]{8,128}$/.test(rawPinHash)
          ? rawPinHash
          : undefined;
      const cleanPinSalt =
        typeof rawPinSalt === 'string' && /^[a-f0-9]{16,64}$/.test(rawPinSalt)
          ? rawPinSalt
          : undefined;

      if (
        cleanName ||
        cleanGoal ||
        cleanWorkSchedule ||
        cleanMemory ||
        cleanLibraryId ||
        typeof p.onboardingCompleted === 'boolean'
      ) {
        validUserProfile = {
          name: cleanName,
          mainGoal: cleanGoal,
          motto: cleanMotto,
          avatarAccent: accent,
          dailyFocusTargetMinutes: target,
          onboardingCompleted: Boolean(p.onboardingCompleted),
          tutorialDismissed: Boolean(p.tutorialDismissed),
          createdAt: isValidDateIso(p.createdAt) ? p.createdAt : storedDateIso,
          ...(cleanWorkSchedule ? { workSchedule: cleanWorkSchedule } : {}),
          ...(cleanWhy ? { whyItMatters: cleanWhy } : {}),
          ...(cleanFocus ? { bestFocusTime: cleanFocus } : {}),
          ...(cleanMemory ? { saturnMemory: cleanMemory } : {}),
          ...(cleanLibraryId ? { libraryId: cleanLibraryId } : {}),
          ...(cleanBio ? { bio: cleanBio } : {}),
          ...(cleanWinImg ? { winningMomentImage: cleanWinImg } : {}),
          ...(cleanWinCaption ? { winningMomentCaption: cleanWinCaption } : {}),
          ...(cleanPinHash && cleanPinSalt ? { pinHash: cleanPinHash, pinSalt: cleanPinSalt } : {}),
        };
      }
    }

    const loadedState: PersistedAssistantState = {
      activeDateIso: storedDateIso,
      todayFocusMinutes:
        typeof parsed.todayFocusMinutes === 'number'
          ? Math.max(0, Math.round(parsed.todayFocusMinutes))
          : 0,
      shelves: enforceSingleOpenShelf(validShelves),
      tasks: sortTasksByTime(syncedTasks),
      pinnedGoals: Array.isArray((parsed as { pinnedGoals?: unknown }).pinnedGoals)
        ? ((parsed as { pinnedGoals: PersistedAssistantState['pinnedGoals'] }).pinnedGoals)
        : undefined,
      companionMessages: Array.isArray((parsed as { companionMessages?: unknown }).companionMessages)
        ? ((parsed as { companionMessages: PersistedAssistantState['companionMessages'] }).companionMessages)
        : undefined,
      history: parseValidHistory(parsed.history),
      customTemplates: parseValidCustomTemplates(parsed.customTemplates),
      weeklyReviewNotes: validNotes,
      userProfile: validUserProfile,
      preferences: validPrefs,
    };

    // Only auto-rollover when the stored date is strictly before currentDateIso
    if (loadedState.activeDateIso < currentDateIso) {
      return rolloverToCurrentDate(loadedState, currentDateIso).state;
    }

    // If stored date is slightly ahead due to a clock/timezone adjustment, keep all
    // today's tasks & stats intact without resetting or archiving a bogus future day.
    if (loadedState.activeDateIso > currentDateIso) {
      return {
        ...loadedState,
        activeDateIso: currentDateIso,
      };
    }

    return loadedState;
  } catch {
    return defaultState;
  }
}

export interface SaveStateResult {
  ok: boolean;
  reason?: 'quota' | 'unknown';
}

export function savePersistedState(
  storage: StorageLike | null,
  state: PersistedAssistantState,
): SaveStateResult {
  if (!storage) {
    return { ok: true };
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
    const isQuota =
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      (err instanceof Error && /quota/i.test(err.message));
    return { ok: false, reason: isQuota ? 'quota' : 'unknown' };
  }
}

export function parseBackupJson(
  rawText: string,
  todayIso: string,
): { ok: true; state: PersistedAssistantState } | { ok: false; error: string } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: 'That backup file is empty.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Could not read that file — please choose a valid JSON backup.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'That file does not look like a backup from The Library.' };
  }
  const rec = parsed as Record<string, unknown>;
  if (!Array.isArray(rec.shelves) && !Array.isArray(rec.tasks)) {
    return { ok: false, error: 'Backup is missing shelves and tasks data.' };
  }
  const memoryMap = new Map<string, string>([[STORAGE_KEY, JSON.stringify(rec)]]);
  const memoryStorage: StorageLike = {
    getItem: (key) => memoryMap.get(key) ?? null,
    setItem: (key, value) => {
      memoryMap.set(key, value);
    },
  };
  const migrated = loadPersistedState(memoryStorage, todayIso);
  return { ok: true, state: migrated };
}
