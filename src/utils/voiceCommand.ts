import type { ShelfAccent, TaskItem, TaskShelf } from '../types/assistant';
import {
  createShelf,
  createTask,
  isValidAccent,
  isValidTime24,
  openOnlyShelf,
  sortTasksByTime,
} from './schedule';

export type VoiceCommandAction =
  | {
      type: 'create_shelf';
      name: string;
      timeWindow?: string;
      accent?: ShelfAccent;
    }
  | {
      type: 'add_task';
      title: string;
      time24: string;
      shelfName: string;
    }
  | {
      type: 'complete_task';
      title: string;
    };

export interface VoiceCommandResponse {
  reply: string;
  actions: VoiceCommandAction[];
}

export interface AppliedVoicePlanResult {
  shelves: TaskShelf[];
  tasks: TaskItem[];
  createdShelves: TaskShelf[];
  addedTasks: TaskItem[];
  completedTasks: TaskItem[];
  summaryLabels: string[];
  changed: boolean;
}

const ACCENT_CYCLE: ShelfAccent[] = [
  'indigo',
  'emerald',
  'amber',
  'teal',
  'rose',
  'slate',
];

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
}

function findShelfByName(
  shelves: TaskShelf[],
  rawName: string,
): TaskShelf | undefined {
  const target = normalizeText(rawName);
  if (!target) return undefined;
  return (
    shelves.find((shelf) => normalizeText(shelf.name) === target) ??
    shelves.find((shelf) => shelf.id.toLowerCase() === target) ??
    shelves.find(
      (shelf) =>
        normalizeText(shelf.name).includes(target) ||
        target.includes(normalizeText(shelf.name)),
    )
  );
}

function findMatchingPendingTask(
  tasks: TaskItem[],
  rawTitle: string,
): TaskItem | undefined {
  const target = normalizeText(rawTitle);
  if (!target) return undefined;

  const pending = tasks.filter((t) => !t.completed);
  const exact = pending.find((t) => normalizeText(t.title) === target);
  if (exact) return exact;

  const partial = pending.find((t) => {
    const normalized = normalizeText(t.title);
    return normalized.includes(target) || target.includes(normalized);
  });
  if (partial) return partial;

  const targetWords = target.split(' ').filter((w) => w.length > 2);
  if (targetWords.length === 0) return undefined;

  let bestTask: TaskItem | undefined;
  let bestScore = 0;
  for (const task of pending) {
    const taskWords = new Set(normalizeText(task.title).split(' '));
    const overlap = targetWords.filter((w) => taskWords.has(w)).length;
    if (overlap > bestScore) {
      bestScore = overlap;
      bestTask = task;
    }
  }
  return bestScore > 0 ? bestTask : undefined;
}

export function getNextDefaultTime24(now: Date = new Date()): string {
  const next = new Date(now.getTime() + 30 * 60_000);
  const minutes = Math.ceil(next.getMinutes() / 5) * 5;
  if (minutes >= 60) {
    next.setHours(next.getHours() + 1, 0, 0, 0);
  } else {
    next.setMinutes(minutes, 0, 0);
  }
  const hh = String(next.getHours()).padStart(2, '0');
  const mm = String(next.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function applyVoicePlanActions(
  currentShelves: TaskShelf[],
  currentTasks: TaskItem[],
  actions: VoiceCommandAction[],
  fallbackTime24: string = '18:00',
): AppliedVoicePlanResult {
  const safeFallbackTime = isValidTime24(fallbackTime24) ? fallbackTime24 : '18:00';
  let nextShelves = [...currentShelves];
  let nextTasks = [...currentTasks];
  const createdShelves: TaskShelf[] = [];
  const addedTasks: TaskItem[] = [];
  const completedTasks: TaskItem[] = [];
  let lastOpenedShelfId: string | null = null;
  let accentCursor = currentShelves.length;

  const pickAccent = (requested?: unknown): ShelfAccent => {
    if (isValidAccent(requested)) {
      return requested;
    }
    const chosen = ACCENT_CYCLE[accentCursor % ACCENT_CYCLE.length];
    accentCursor += 1;
    return chosen;
  };

  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;

    if (action.type === 'create_shelf') {
      const cleanName = typeof action.name === 'string' ? action.name.trim() : '';
      if (!cleanName) continue;

      const existing = findShelfByName(nextShelves, cleanName);
      if (existing) {
        lastOpenedShelfId = existing.id;
        continue;
      }

      const timeWindow =
        typeof action.timeWindow === 'string' ? action.timeWindow.trim() : '';
      const newShelf = createShelf(cleanName, timeWindow, pickAccent(action.accent));
      nextShelves.push(newShelf);
      createdShelves.push(newShelf);
      lastOpenedShelfId = newShelf.id;
    } else if (action.type === 'add_task') {
      const cleanTitle = typeof action.title === 'string' ? action.title.trim() : '';
      if (!cleanTitle) continue;

      const time24 =
        typeof action.time24 === 'string' && isValidTime24(action.time24)
          ? action.time24
          : safeFallbackTime;
      const requestedShelfName =
        typeof action.shelfName === 'string' ? action.shelfName.trim() : '';

      let targetShelf = requestedShelfName
        ? findShelfByName(nextShelves, requestedShelfName)
        : nextShelves[0];

      if (!targetShelf) {
        const shelfNameToCreate = requestedShelfName || 'General';
        targetShelf = createShelf(shelfNameToCreate, '', pickAccent());
        nextShelves.push(targetShelf);
        createdShelves.push(targetShelf);
      }

      const newTask = createTask(cleanTitle, time24, targetShelf.id);
      nextTasks.push(newTask);
      addedTasks.push(newTask);
      lastOpenedShelfId = targetShelf.id;
    } else if (action.type === 'complete_task') {
      const cleanTitle = typeof action.title === 'string' ? action.title.trim() : '';
      if (!cleanTitle) continue;

      const match = findMatchingPendingTask(nextTasks, cleanTitle);
      if (!match) continue;

      nextTasks = nextTasks.map((task) =>
        task.id === match.id ? { ...task, completed: true } : task,
      );
      completedTasks.push({ ...match, completed: true });
      lastOpenedShelfId = match.shelfId;
    }
  }

  const changed =
    createdShelves.length > 0 ||
    addedTasks.length > 0 ||
    completedTasks.length > 0;

  if (changed && lastOpenedShelfId) {
    nextShelves = openOnlyShelf(nextShelves, lastOpenedShelfId);
  }

  const summaryLabels: string[] = [];
  if (createdShelves.length === 1) {
    summaryLabels.push(`Created shelf "${createdShelves[0].name}"`);
  } else if (createdShelves.length > 1) {
    summaryLabels.push(`Created ${createdShelves.length} shelves`);
  }
  if (addedTasks.length === 1) {
    summaryLabels.push(`Added "${addedTasks[0].title}"`);
  } else if (addedTasks.length > 1) {
    summaryLabels.push(`Added ${addedTasks.length} tasks`);
  }
  if (completedTasks.length === 1) {
    summaryLabels.push(`Done: "${completedTasks[0].title}"`);
  } else if (completedTasks.length > 1) {
    summaryLabels.push(`Completed ${completedTasks.length} tasks`);
  }

  return {
    shelves: nextShelves,
    tasks: sortTasksByTime(nextTasks),
    createdShelves,
    addedTasks,
    completedTasks,
    summaryLabels,
    changed,
  };
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}
