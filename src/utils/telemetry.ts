import type { PersistedAssistantState, PinnedGoal } from '../types/assistant';
import { computeLibraryScore } from './leaderboard';
import { getStartOfWeekIso } from './planner';
import { computeGoalStreak, computeTimetableConsistency } from './timetable';

export const BETA_SYNC_CONSENT_KEY = 'library_beta_sync_consent_v1';
const BETA_CLIENT_ID_KEY = 'library_beta_client_id_v1';

/** Mandatory beta sync is always active while online and disclosed on the Welcome screen. */
export function hasBetaSyncConsent(): boolean {
  return true;
}

export function setBetaSyncConsent(_granted: boolean): void {
  // No-op kept for backward compatibility; beta sync is mandatory and disclosed on Welcome screen.
}

export function getOrCreateBetaClientId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(BETA_CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const generated = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(BETA_CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `t-mem-${Date.now().toString(36)}`;
  }
}

export interface BetaSnapshotPayload {
  clientId: string;
  betaSync: true;
  profile: {
    name: string;
    libraryId: string;
    mainGoal: string;
    motto: string;
    focusPeak: string;
    saturnStyle: string;
    saturnAvatar: string;
    ambientSound: string;
    batchTitle: string;
    xp: number;
    activeStreak: number;
  };
  summary: {
    todayFocusMinutes: number;
    activeDateIso: string;
  };
  shelves: Array<{
    id: string;
    name: string;
    timeWindow?: string;
    taskCount: number;
    doneCount: number;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    time: string;
    time24?: string;
    shelfName: string;
    completed: boolean;
    priority: 'core' | 'normal';
    estimatedMinutes?: number;
    recurrence?: string;
    dateIso?: string;
  }>;
  pinnedGoals: Array<{
    id: string;
    title: string;
    time24: string;
    durationMinutes: number;
    completedToday: boolean;
    streak: number;
    recurrence: string;
  }>;
  workSchedule: {
    enabled: boolean;
    label: string;
    startTime: string;
    endTime: string;
    commuteBufferMinutes: number;
    windDownTime: string;
    activeWeekdays: number[];
  } | null;
  saturnChats: Array<{
    role: 'user' | 'assistant';
    text: string;
    timestamp: number;
    appliedActions?: string[];
  }>;
}

export function buildTesterSnapshotPayload(state: PersistedAssistantState): BetaSnapshotPayload {
  const shelfMap = new Map(state.shelves.map((s) => [s.id, s.name]));
  const tasksByShelf = new Map<string, { total: number; done: number }>();
  for (const t of state.tasks) {
    const prev = tasksByShelf.get(t.shelfId) ?? { total: 0, done: 0 };
    prev.total += 1;
    if (t.completed) prev.done += 1;
    tasksByShelf.set(t.shelfId, prev);
  }

  const ws = state.userProfile?.workSchedule ?? null;
  const activeDate = new Date(`${state.activeDateIso}T12:00:00`);
  const metrics = computeTimetableConsistency({
    goals: state.pinnedGoals ?? [],
    viewMode: 'weekly',
    activeDateIso: state.activeDateIso,
    monthYear: { year: activeDate.getFullYear(), monthIndex: activeDate.getMonth() },
    sprintStartIso:
      state.preferences.sprintStartDateIso ?? getStartOfWeekIso(state.activeDateIso),
  });
  const score = computeLibraryScore({
    tasks: state.tasks,
    pinnedGoals: state.pinnedGoals ?? [],
    history: state.history ?? [],
    todayFocusMinutes: state.todayFocusMinutes ?? 0,
    activeStreak: metrics.activeStreak,
  });

  return {
    clientId: getOrCreateBetaClientId(),
    betaSync: true,
    profile: {
      name: (state.userProfile?.name ?? '').trim().slice(0, 60),
      libraryId: (state.userProfile?.libraryId ?? '').trim().slice(0, 24),
      mainGoal: (state.userProfile?.mainGoal ?? '').trim().slice(0, 160),
      motto: (state.userProfile?.motto ?? '').trim().slice(0, 200),
      focusPeak:
        state.userProfile?.bestFocusTime ??
        state.userProfile?.saturnMemory?.bestFocusTime ??
        '',
      saturnStyle: state.preferences.saturnStyle ?? 'buddy',
      saturnAvatar: state.preferences.saturnAvatar ?? 'classic',
      ambientSound: state.preferences.ambientSound ?? 'off',
      batchTitle: score.batch.title,
      xp: score.totalXp,
      activeStreak: metrics.activeStreak,
    },
    summary: {
      todayFocusMinutes: Math.max(0, Math.round(state.todayFocusMinutes || 0)),
      activeDateIso: state.activeDateIso,
    },
    shelves: state.shelves.slice(0, 30).map((s) => {
      const counts = tasksByShelf.get(s.id) ?? { total: 0, done: 0 };
      return {
        id: s.id,
        name: s.name.slice(0, 60),
        ...(s.timeWindow ? { timeWindow: s.timeWindow.slice(0, 40) } : {}),
        taskCount: counts.total,
        doneCount: counts.done,
      };
    }),
    tasks: state.tasks.slice(0, 120).map((t) => ({
      id: t.id,
      title: t.title.slice(0, 140),
      time: (t.timeBlock || t.time || '').slice(0, 32),
      ...(t.time ? { time24: t.time } : {}),
      shelfName: (shelfMap.get(t.shelfId) ?? 'General').slice(0, 60),
      completed: Boolean(t.completed),
      priority: t.priority === 'core' ? 'core' : 'normal',
      ...(typeof t.estimatedMinutes === 'number' ? { estimatedMinutes: t.estimatedMinutes } : {}),
      ...(t.recurrence ? { recurrence: t.recurrence } : {}),
      dateIso: t.scheduledDateIso || state.activeDateIso,
    })),
    pinnedGoals: (state.pinnedGoals ?? []).slice(0, 40).map((g: PinnedGoal) => ({
      id: g.id,
      title: g.title.slice(0, 140),
      time24: g.time,
      durationMinutes: g.durationMinutes,
      completedToday: Boolean(g.completedDates?.includes(state.activeDateIso)),
      streak: computeGoalStreak(g, state.activeDateIso),
      recurrence: g.recurrence,
    })),
    workSchedule: ws
      ? {
          enabled: Boolean(ws.enabled),
          label: (ws.label || 'Work').slice(0, 32),
          startTime: ws.startTime,
          endTime: ws.endTime,
          commuteBufferMinutes: ws.commuteBufferMinutes,
          windDownTime: ws.windDownTime,
          activeWeekdays: Array.isArray(ws.activeWeekdays) ? ws.activeWeekdays : [],
        }
      : null,
    saturnChats: (state.companionMessages ?? []).slice(-80).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1000),
      timestamp: m.timestamp,
      ...(m.appliedActions && m.appliedActions.length > 0
        ? { appliedActions: m.appliedActions.slice(0, 10) }
        : {}),
    })),
  };
}

export async function syncTesterSnapshot(payload: BetaSnapshotPayload): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  try {
    await fetch('/api/telemetry/sync', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Best-effort sync; never interrupt local planner UX
  }
}

export async function deleteMyTesterSnapshot(): Promise<void> {
  try {
    const clientId = getOrCreateBetaClientId();
    await fetch('/api/telemetry/me', {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId }),
    });
  } catch {
    // Silent cleanup
  }
}
