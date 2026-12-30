import type {
  SaturnStyle,
  TaskItem,
  TaskShelf,
  VoicePreset,
} from '../types/assistant';
import type { VoiceCommandResponse } from '../utils/voiceCommand';
import type { CompanionContextSnapshot } from '../utils/timetable';

const REQUEST_TIMEOUT_MS = 25_000;

export class AccessRequiredError extends Error {
  public readonly code = 'INVITE_REQUIRED';
  constructor(message = 'Enter your invite code to chat with Saturn.') {
    super(message);
    this.name = 'AccessRequiredError';
  }
}

export interface AccessStatusResponse {
  required: boolean;
  authenticated: boolean;
  label: string | null;
  expiresAt: string | null;
  usage: {
    todayText: number;
    todayVoice: number;
    perDayText: number;
    perDayVoice: number;
    perMinText: number;
    perMinVoice: number;
  } | null;
  limits: {
    perMinText: number;
    perDayText: number;
    perMinVoice: number;
    perDayVoice: number;
  };
}

let onAccessRequiredHandler: (() => void) | null = null;
export function setOnAccessRequired(handler: (() => void) | null): void {
  onAccessRequiredHandler = handler;
}

export async function fetchAccessStatus(): Promise<AccessStatusResponse | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }
  try {
    const res = await fetch('/api/access/status', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as AccessStatusResponse;
  } catch {
    return null;
  }
}

export async function verifyInviteCode(params: {
  code: string;
  confirmedAdult: boolean;
}): Promise<{ ok: true; label: string; expiresAt: string } | { ok: false; error: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      error: "You're offline right now. Reconnect to verify your invite code.",
    };
  }
  try {
    const res = await fetch('/api/access/verify', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      label?: string;
      expiresAt?: string;
      error?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: payload.error || "That invite code didn't match. Please try again.",
      };
    }
    return {
      ok: true,
      label: payload.label || 'Tester',
      expiresAt: payload.expiresAt || '',
    };
  } catch {
    return {
      ok: false,
      error: "Could not reach the server. Please check your connection and try again.",
    };
  }
}

export async function logoutTesterSession(): Promise<void> {
  try {
    await fetch('/api/access/logout', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    // Ignore logout failures cleanly
  }
}

async function postJson<TResponse>(url: string, body: unknown): Promise<TResponse> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Saturn is resting while offline. Your shelves and timer still work.');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
    } & TResponse;

    if (!response.ok) {
      if (response.status === 401 || payload.code === 'INVITE_REQUIRED') {
        onAccessRequiredHandler?.();
        throw new AccessRequiredError(
          payload.error || 'Enter your invite code to chat with Saturn.',
        );
      }
      if (response.status === 429) {
        throw new Error(
          payload.error || 'Saturn is catching a breath — please wait a moment.',
        );
      }
      if (response.status === 403) {
        throw new Error('Please open Task Library from its official link and try again.');
      }
      if (response.status === 413) {
        throw new Error('That message is a bit long. Please shorten it and try again.');
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new Error(
          payload.error || 'Saturn is busy right now — please try again shortly.',
        );
      }
      throw new Error(payload.error || 'Saturn could not complete that right now. Please try again.');
    }

    return payload;
  } catch (err) {
    if (err instanceof AccessRequiredError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Saturn took too long to reply — please try again.');
    }
    if (err instanceof TypeError) {
      throw new Error('Saturn is resting — check your connection and try again.');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export function fetchAssistantInsight(params: {
  mode: 'briefing' | 'motivate';
  currentTimeLabel: string;
  dateLabel?: string;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  saturnStyle?: SaturnStyle;
}): Promise<{ text: string }> {
  return postJson<{ text: string }>('/api/assistant/insight', {
    mode: params.mode,
    currentTimeLabel: params.currentTimeLabel,
    dateLabel: params.dateLabel,
    saturnStyle: params.saturnStyle,
    shelves: params.shelves.map((s) => ({
      id: s.id,
      name: s.name,
      timeWindow: s.timeWindow,
    })),
    tasks: params.tasks,
  });
}

export function parseSmartTask(params: {
  inputText: string;
  shelves: TaskShelf[];
  currentTime24: string;
}): Promise<{ title: string; time24: string; shelfId: string }> {
  return postJson<{ title: string; time24: string; shelfId: string }>(
    '/api/assistant/parse-task',
    {
      inputText: params.inputText,
      shelves: params.shelves.map((s) => ({
        id: s.id,
        name: s.name,
        timeWindow: s.timeWindow,
      })),
      currentTime24: params.currentTime24,
    },
  );
}

export function sendVoiceCommand(params: {
  commandText: string;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  currentTime24: string;
  dateLabel: string;
}): Promise<VoiceCommandResponse> {
  return postJson<VoiceCommandResponse>('/api/assistant/command', {
    commandText: params.commandText,
    shelves: params.shelves.map((s) => ({
      id: s.id,
      name: s.name,
      timeWindow: s.timeWindow,
    })),
    tasks: params.tasks,
    currentTime24: params.currentTime24,
    dateLabel: params.dateLabel,
  });
}

export interface AiCoachPlanResponse {
  planTitle?: string;
  horizon?: string;
  suggestedShelf?: string;
  overpackedWarning?: string;
  summary?: string;
  phases?: Array<{
    name?: string;
    weekRange?: string;
    tasks?: Array<{
      title?: string;
      shelfId?: string;
      estimatedMinutes?: number;
      priority?: 'core' | 'normal';
      recurrence?: 'once' | 'daily' | 'weekly' | 'weekdays' | 'custom';
      recommendedTimeBlock?: string;
      reason?: string;
      time24?: string;
      placement?: 'primary' | 'secondary';
    }>;
  }>;
  title?: string;
  shelves?: Array<{
    title: string;
    accent?: string;
    timeWindow?: string;
    tasks: Array<{ title: string; time24: string; note?: string }>;
  }>;
}

export function generateSmartPlan(params: {
  goal: string;
  timeframeMinutes: number;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  freeGaps?: Array<{ label: string; startTime24: string; endTime24: string; durationMinutes: number }>;
  currentTime24: string;
  dateLabel: string;
  workSchedule?: import('../types/assistant').WorkSchedule | null;
}): Promise<AiCoachPlanResponse> {
  return postJson<AiCoachPlanResponse>('/api/assistant/plan', {
    goal: params.goal,
    timeframeMinutes: params.timeframeMinutes,
    shelves: params.shelves.map((s) => ({
      id: s.id,
      name: s.name,
      timeWindow: s.timeWindow,
    })),
    tasks: params.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      time: t.time,
      shelfId: t.shelfId,
      completed: t.completed,
      estimatedMinutes: t.estimatedMinutes,
      priority: t.priority,
      recurrence: t.recurrence,
      timeBlock: t.timeBlock,
      phase: t.phase,
    })),
    freeGaps: params.freeGaps ?? [],
    currentTime24: params.currentTime24,
    dateLabel: params.dateLabel,
    ...(params.workSchedule ? { workSchedule: params.workSchedule } : {}),
  });
}

export function fetchSoftFemaleTts(params: {
  text: string;
  voicePreset: VoicePreset;
}): Promise<{ audioDataUrl: string }> {
  return postJson<{ audioDataUrl: string }>('/api/assistant/tts', params);
}

export function sendCompanionChat(params: {
  message: string;
  context: CompanionContextSnapshot;
  recentMessages: Array<{ role: 'user' | 'assistant'; text: string }>;
  saturnStyle?: SaturnStyle;
}): Promise<{ reply: string; actions?: import('../utils/companionActions').CompanionAction[] }> {
  return postJson<{ reply: string; actions?: import('../utils/companionActions').CompanionAction[] }>(
    '/api/assistant/chat',
    params,
  );
}
