import type {
  DailyHistoryRecord,
  PinnedGoal,
  SaturnAvatarVariant,
  TaskItem,
} from '../types/assistant';
import { PINNED_ROUTINE_SHELF_ID } from './timetable';

export type BatchId =
  | 'batch_1'
  | 'batch_2'
  | 'batch_3'
  | 'batch_4'
  | 'batch_5'
  | 'batch_6'
  | 'batch_7'
  | 'learner';

export interface BatchTier {
  id: BatchId;
  batchNumber: number | null; // 1 = highest, 7 = entry ranked batch, null = learner
  roman: string;
  title: string;
  subtitle: string;
  minXp: number;
  accentHex: string;
  glowRgba: string;
  ringClass: string;
}

export const BATCH_TIERS: BatchTier[] = [
  {
    id: 'batch_1',
    batchNumber: 1,
    roman: 'I',
    title: 'Noble',
    subtitle: 'Grand Library Champion Tier',
    minXp: 2500,
    accentHex: '#F5CE6B',
    glowRgba: 'rgba(245, 206, 107, 0.5)',
    ringClass: 'border-[#F5CE6B]/70 text-[#FFE8A3]',
  },
  {
    id: 'batch_2',
    batchNumber: 2,
    roman: 'II',
    title: 'Conqueror',
    subtitle: 'Relentless Focus & Discipline',
    minXp: 1650,
    accentHex: '#E08B67',
    glowRgba: 'rgba(224, 139, 103, 0.45)',
    ringClass: 'border-[#E08B67]/65 text-[#FFC4AB]',
  },
  {
    id: 'batch_3',
    batchNumber: 3,
    roman: 'III',
    title: 'Sovereign',
    subtitle: 'Master of Daily Orbits',
    minXp: 1100,
    accentHex: '#B695F5',
    glowRgba: 'rgba(182, 149, 245, 0.42)',
    ringClass: 'border-[#B695F5]/65 text-[#E0D1FF]',
  },
  {
    id: 'batch_4',
    batchNumber: 4,
    roman: 'IV',
    title: 'Vanguard',
    subtitle: 'Steady Streak Builder',
    minXp: 700,
    accentHex: '#63CBE3',
    glowRgba: 'rgba(99, 203, 227, 0.4)',
    ringClass: 'border-[#63CBE3]/65 text-[#C3F3FF]',
  },
  {
    id: 'batch_5',
    batchNumber: 5,
    roman: 'V',
    title: 'Archivist',
    subtitle: 'Keeper of Clean Shelves',
    minXp: 400,
    accentHex: '#60D192',
    glowRgba: 'rgba(96, 209, 146, 0.38)',
    ringClass: 'border-[#60D192]/65 text-[#BFF7D7]',
  },
  {
    id: 'batch_6',
    batchNumber: 6,
    roman: 'VI',
    title: 'Scholar',
    subtitle: 'Consistent Study Rhythm',
    minXp: 200,
    accentHex: '#7AA8E8',
    glowRgba: 'rgba(122, 168, 232, 0.35)',
    ringClass: 'border-[#7AA8E8]/60 text-[#CBE0FF]',
  },
  {
    id: 'batch_7',
    batchNumber: 7,
    roman: 'VII',
    title: 'Explorer',
    subtitle: 'Charting First Routines',
    minXp: 75,
    accentHex: '#B8C2CC',
    glowRgba: 'rgba(184, 194, 204, 0.3)',
    ringClass: 'border-[#B8C2CC]/55 text-[#E5ECF2]',
  },
  {
    id: 'learner',
    batchNumber: null,
    roman: '—',
    title: 'Learner',
    subtitle: 'Starting the Journey',
    minXp: 0,
    accentHex: '#94A3B8',
    glowRgba: 'rgba(148, 163, 184, 0.25)',
    ringClass: 'border-white/25 text-[#CBD5E1]',
  },
];

export interface DynamicBatchThresholds {
  thresholds: Record<BatchId, number>;
  baseline: Record<BatchId, number>;
  populationCount: number;
  isScaled: boolean;
  scaleFactor: number;
  computedAt: string;
}

export interface PastSeasonChampion {
  rank: number;
  libraryId: string;
  name: string;
  xp: number;
  batchTitle: string;
  saturnAvatar?: SaturnAvatarVariant;
}

export interface SeasonRecord {
  number: number;
  label: string;
  startedAt: string;
  monthKey: string; // YYYY-MM
  autoMonthlyReset: boolean;
}

export interface ArchivedSeason {
  number: number;
  label: string;
  startedAt: string;
  endedAt: string;
  totalMembers: number;
  champions: PastSeasonChampion[];
}

const SCARCITY_PERCENTILES: Array<{ id: BatchId; topShare: number }> = [
  { id: 'batch_1', topShare: 0.05 }, // Noble ~ top 5%
  { id: 'batch_2', topShare: 0.12 }, // Conqueror ~ top 12%
  { id: 'batch_3', topShare: 0.25 }, // Sovereign ~ top 25%
  { id: 'batch_4', topShare: 0.40 }, // Vanguard ~ top 40%
  { id: 'batch_5', topShare: 0.55 }, // Archivist ~ top 55%
  { id: 'batch_6', topShare: 0.70 }, // Scholar ~ top 70%
  { id: 'batch_7', topShare: 0.85 }, // Explorer ~ top 85%
];

export function computeMonthlySeasonLabel(date = new Date()): {
  monthKey: string;
  monthTitle: string;
} {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthTitle = date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { monthKey, monthTitle };
}

function roundToNearest25(val: number): number {
  return Math.max(0, Math.round(val / 25) * 25);
}

/**
 * Computes scarcity-preserving batch XP thresholds across all members.
 * - Fewer than 6 users: uses baseline floors so small communities feel welcoming.
 * - 6+ users: raises each batch to max(baselineFloor, communityQuantile) rounded to 25 XP,
 *   enforcing strictly monotonic gaps so top tiers (Noble, Conqueror) always remain rare.
 */
export function computeDynamicBatchThresholds(xpValues: number[]): DynamicBatchThresholds {
  const baseline: Record<BatchId, number> = {
    batch_1: 2500,
    batch_2: 1650,
    batch_3: 1100,
    batch_4: 700,
    batch_5: 400,
    batch_6: 200,
    batch_7: 75,
    learner: 0,
  };

  const sortedDesc = xpValues
    .filter((v) => Number.isFinite(v) && v >= 0)
    .map((v) => Math.round(v))
    .sort((a, b) => b - a);
  const count = sortedDesc.length;

  const thresholds: Record<BatchId, number> = { ...baseline };
  let isScaled = false;

  if (count >= 6) {
    // Assign from lowest ranked batch upward so monotonic gaps are guaranteed
    const orderedUp = [...SCARCITY_PERCENTILES].reverse();
    let prevThreshold = 0;

    for (const entry of orderedUp) {
      const idx = Math.max(0, Math.min(count - 1, Math.floor(count * entry.topShare)));
      const quantileRaw = sortedDesc[idx] ?? 0;
      const quantileRounded = roundToNearest25(quantileRaw);
      const baseFloor = baseline[entry.id];
      const candidate = Math.max(baseFloor, quantileRounded, prevThreshold > 0 ? prevThreshold + 25 : 0);
      thresholds[entry.id] = candidate;
      if (candidate > baseFloor) isScaled = true;
      prevThreshold = candidate;
    }
  }

  const scaleFactor =
    baseline.batch_1 > 0 ? Number((thresholds.batch_1 / baseline.batch_1).toFixed(2)) : 1;

  return {
    thresholds,
    baseline,
    populationCount: count,
    isScaled,
    scaleFactor,
    computedAt: new Date().toISOString(),
  };
}

export function getMinXpForBatch(
  tier: BatchTier,
  dynamic?: DynamicBatchThresholds | Record<BatchId, number> | null,
): number {
  if (!dynamic) return tier.minXp;
  const map = 'thresholds' in dynamic ? dynamic.thresholds : dynamic;
  const val = map[tier.id];
  return typeof val === 'number' && Number.isFinite(val) ? val : tier.minXp;
}

export function resolveBatchForXp(
  xp: number,
  dynamic?: DynamicBatchThresholds | Record<BatchId, number> | null,
): BatchTier {
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.round(xp)) : 0;
  for (const tier of BATCH_TIERS) {
    if (safeXp >= getMinXpForBatch(tier, dynamic)) return tier;
  }
  return BATCH_TIERS[BATCH_TIERS.length - 1];
}

export function getNextBatchTier(
  xp: number,
  dynamic?: DynamicBatchThresholds | Record<BatchId, number> | null,
): { next: BatchTier | null; remainingXp: number; progressPct: number } {
  const safeXp = Number.isFinite(xp) ? Math.max(0, Math.round(xp)) : 0;
  const currentIdx = BATCH_TIERS.findIndex((t) => safeXp >= getMinXpForBatch(t, dynamic));
  const effectiveIdx = currentIdx === -1 ? BATCH_TIERS.length - 1 : currentIdx;
  if (effectiveIdx === 0) {
    return { next: null, remainingXp: 0, progressPct: 100 };
  }
  const current = BATCH_TIERS[effectiveIdx];
  const next = BATCH_TIERS[effectiveIdx - 1];
  const currentMin = getMinXpForBatch(current, dynamic);
  const nextMin = getMinXpForBatch(next, dynamic);
  const span = Math.max(1, nextMin - currentMin);
  const progressPct = Math.max(0, Math.min(100, Math.round(((safeXp - currentMin) / span) * 100)));
  return {
    next,
    remainingXp: Math.max(0, nextMin - safeXp),
    progressPct,
  };
}

export const DAILY_XP_CAP = 160;
export const XP_LEDGER_FORMULA = {
  taskCompletedXp: 10,
  goalCompletedXp: 18,
  focusMinutesPerXp: 2,
  focusMaxPerEventXp: 60,
  streakDayXp: 15,
  dailyCapXp: DAILY_XP_CAP,
} as const;

export type RankBoardMode = 'season' | 'weekly' | 'legacy';

export interface LegacyLevelInfo {
  level: number;
  title: string;
  legacyXp: number;
  currentFloorXp: number;
  nextLevelXp: number;
  remainingXp: number;
  progressPct: number;
}

function legacyTitleForLevel(level: number): string {
  if (level >= 30) return 'Constellation';
  if (level >= 22) return 'Luminary';
  if (level >= 15) return 'Astronomer';
  if (level >= 10) return 'Chronist';
  if (level >= 6) return 'Navigator';
  if (level >= 3) return 'Wayfarer';
  return 'Starlight';
}

/**
 * Progressive, never-resetting Legacy Level computed from cumulative all-time XP.
 * Step cost starts at 150 XP for Level 1→2 and grows by +50 XP per level.
 */
export function computeLegacyLevel(rawLegacyXp: number): LegacyLevelInfo {
  const legacyXp = Number.isFinite(rawLegacyXp) ? Math.max(0, Math.floor(rawLegacyXp)) : 0;
  let level = 1;
  let currentFloorXp = 0;
  let stepCost = 150;
  while (legacyXp >= currentFloorXp + stepCost && level < 999) {
    currentFloorXp += stepCost;
    level += 1;
    stepCost = 150 + (level - 1) * 50;
  }
  const nextLevelXp = currentFloorXp + stepCost;
  const remainingXp = Math.max(0, nextLevelXp - legacyXp);
  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((legacyXp - currentFloorXp) / stepCost) * 100)),
  );
  return {
    level,
    title: legacyTitleForLevel(level),
    legacyXp,
    currentFloorXp,
    nextLevelXp,
    remainingXp,
    progressPct,
  };
}

export interface SeasonCountdown {
  endsAtIso: string;
  daysLeft: number;
  hoursLeft: number;
  label: string;
}

export function getSeasonCountdown(now = new Date()): SeasonCountdown {
  const nextMonthStartMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0);
  const remainingMs = Math.max(0, nextMonthStartMs - now.getTime());
  const totalHours = Math.floor(remainingMs / (60 * 60 * 1000));
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;
  const label =
    daysLeft > 0
      ? `${daysLeft}d ${hoursLeft}h left`
      : hoursLeft > 0
        ? `${hoursLeft}h left`
        : 'Ending soon';
  return {
    endsAtIso: new Date(nextMonthStartMs).toISOString(),
    daysLeft,
    hoursLeft,
    label,
  };
}

export function getBoardMetricXp(entry: PublicLeaderboardEntry, mode: RankBoardMode): number {
  if (mode === 'weekly') return Math.max(0, Math.floor(entry.weeklyXp ?? 0));
  if (mode === 'legacy') return Math.max(0, Math.floor(entry.allTimeXp ?? entry.xp ?? 0));
  return Math.max(0, Math.floor(entry.xp ?? 0));
}

export function sortEntriesForBoard(
  entries: readonly PublicLeaderboardEntry[],
  mode: RankBoardMode,
): PublicLeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => {
    const diff = getBoardMetricXp(b, mode) - getBoardMetricXp(a, mode);
    if (diff !== 0) return diff;
    if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
    return a.name.localeCompare(b.name);
  });
  return sorted.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export interface LibraryScoreBreakdown {
  totalXp: number;
  taskXp: number;
  coreTaskXp: number;
  focusXp: number;
  streakXp: number;
  consistencyXp: number;
  batch: BatchTier;
  nextBatch: BatchTier | null;
  remainingToNextXp: number;
  batchProgressPct: number;
}

/**
 * Balanced, anti-spam scoring system rewarding real consistency:
 * - Core/pinned completed tasks: +28 XP each (capped)
 * - Secondary completed tasks: +14 XP each (capped)
 * - Focus Sanctuary minutes: +2 XP per minute (daily soft cap 360m = 720 XP)
 * - Active streak: +35 XP per streak day (bonus x1.2 at 7+ days, x1.4 at 21+ days)
 * - Perfect day / history consistency: +20 XP for each archived day >= 75% done
 */
export function computeLibraryScore(
  input: {
    tasks: TaskItem[];
    pinnedGoals: PinnedGoal[];
    history: DailyHistoryRecord[];
    todayFocusMinutes: number;
    activeStreak: number;
  },
  dynamic?: DynamicBatchThresholds | Record<BatchId, number> | null,
): LibraryScoreBreakdown {
  const safeFocusToday = Math.max(0, Math.min(360, Math.round(input.todayFocusMinutes || 0)));
  const safeStreak = Math.max(0, Math.min(365, Math.round(input.activeStreak || 0)));

  let historyTasksDone = 0;
  let historyFocusMinutes = 0;
  let strongDays = 0;
  for (const day of input.history.slice(-120)) {
    // Avoid double-counting pinned goals: historicalPinnedBonus already rewards them
    // from pinnedGoals.completedDates, so prefer secondary-shelf totals when present.
    const secondaryCompleted =
      Array.isArray(day.shelfBreakdown) && day.shelfBreakdown.length > 0
        ? day.shelfBreakdown
            .filter((s) => s.shelfId !== PINNED_ROUTINE_SHELF_ID)
            .reduce((sum, s) => sum + Math.max(0, s.completed || 0), 0)
        : Math.max(0, day.completedTasks || 0);
    historyTasksDone += Math.max(0, Math.min(40, secondaryCompleted));
    historyFocusMinutes += Math.max(0, Math.min(360, day.focusMinutes || 0));
    if (day.totalTasks > 0 && day.completionRate >= 75) {
      strongDays += 1;
    }
  }

  let todayCoreDone = 0;
  let todaySecondaryDone = 0;
  for (const task of input.tasks) {
    if (!task.completed) continue;
    if (task.priority === 'core' || task.pinnedGoalId) {
      todayCoreDone += 1;
    } else {
      todaySecondaryDone += 1;
    }
  }
  todayCoreDone = Math.min(20, todayCoreDone);
  todaySecondaryDone = Math.min(30, todaySecondaryDone);

  const pinnedHistoryDates = new Set<string>();
  for (const goal of input.pinnedGoals) {
    for (const d of goal.completedDates ?? []) {
      pinnedHistoryDates.add(`${goal.id}:${d}`);
    }
  }
  const historicalPinnedBonus = Math.min(180, pinnedHistoryDates.size) * 18;

  const coreTaskXp = todayCoreDone * 28 + historicalPinnedBonus;
  const taskXp = todaySecondaryDone * 14 + Math.min(300, historyTasksDone) * 10;
  const focusXp = (safeFocusToday + Math.min(3000, historyFocusMinutes)) * 2;
  const rawStreak = safeStreak * 35;
  const streakMultiplier = safeStreak >= 21 ? 1.4 : safeStreak >= 7 ? 1.2 : 1;
  const streakXp = Math.round(rawStreak * streakMultiplier);
  const consistencyXp = Math.min(90, strongDays) * 20;

  const todayAllDone =
    input.tasks.length >= 2 && input.tasks.every((t) => t.completed);
  const totalXp =
    coreTaskXp + taskXp + focusXp + streakXp + consistencyXp + (todayAllDone ? 50 : 0);

  const batch = resolveBatchForXp(totalXp, dynamic);
  const progress = getNextBatchTier(totalXp, dynamic);

  return {
    totalXp,
    taskXp,
    coreTaskXp,
    focusXp,
    streakXp,
    consistencyXp: consistencyXp + (todayAllDone ? 50 : 0),
    batch,
    nextBatch: progress.next,
    remainingToNextXp: progress.remainingXp,
    batchProgressPct: progress.progressPct,
  };
}

const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function normalizeUniqueName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function sanitizeDisplayName(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[<>]/g, '')
    .slice(0, 28);
}

export function isValidDisplayName(raw: string): boolean {
  const cleaned = sanitizeDisplayName(raw);
  return cleaned.length >= 2 && cleaned.length <= 28;
}

export function validatePasswordStrength(
  raw: string,
): { ok: true } | { ok: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (trimmed.length > 100) {
    return { ok: false, error: 'Password must be 100 characters or fewer.' };
  }
  return { ok: true };
}

export function isValidLibraryId(raw: unknown): raw is string {
  return typeof raw === 'string' && /^LIB-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/.test(raw);
}

export function generateLibraryId(): string {
  const buf = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) {
      buf[i] = Math.floor(Math.random() * 256);
    }
  }
  const chars = Array.from(buf, (b) => ID_ALPHABET[b % ID_ALPHABET.length]);
  return `LIB-${chars.slice(0, 4).join('')}-${chars.slice(4, 6).join('')}`;
}

export function isSafeWinningImageDataUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  if (value.length > 220_000) return false;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

export interface OfflineIdentityRecord {
  libraryId: string;
  name: string;
  canonicalName: string;
  createdAt: string;
  lastLoginAt: string;
  updatedAt?: string;
  mainGoal?: string;
  pinHash?: string;
  pinSalt?: string;
  passwordHash?: string;
  passwordSalt?: string;
  workspaceKey?: string;
  saturnAvatar?: SaturnAvatarVariant;
  snapshotJson?: string;
}

export const OFFLINE_REGISTRY_KEY = 'library_offline_identities_v1';
export const ACTIVE_ACCOUNT_KEY = 'library_active_account_id_v1';
export const LEGACY_STORAGE_KEY = 'the_library_state_v1';

export function getWorkspaceStorageKey(libraryId: string): string {
  return `library_user_workspace_${libraryId}`;
}

export function loadActiveAccountId(storage: Storage | null): string | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_ACCOUNT_KEY);
    return isValidLibraryId(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setActiveAccountId(storage: Storage | null, libraryId: string | null): void {
  if (!storage) return;
  try {
    if (!libraryId) {
      storage.removeItem(ACTIVE_ACCOUNT_KEY);
    } else if (isValidLibraryId(libraryId)) {
      storage.setItem(ACTIVE_ACCOUNT_KEY, libraryId);
    }
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function saveUserWorkspaceRaw(
  storage: Storage | null,
  libraryId: string,
  serializedState: string,
): void {
  if (!storage || !isValidLibraryId(libraryId)) return;
  try {
    storage.setItem(getWorkspaceStorageKey(libraryId), serializedState);
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadUserWorkspaceRaw(
  storage: Storage | null,
  libraryId: string,
): string | null {
  if (!storage || !isValidLibraryId(libraryId)) return null;
  try {
    return storage.getItem(getWorkspaceStorageKey(libraryId));
  } catch {
    return null;
  }
}

export function deleteUserWorkspace(storage: Storage | null, libraryId: string): void {
  if (!storage || !isValidLibraryId(libraryId)) return;
  try {
    storage.removeItem(getWorkspaceStorageKey(libraryId));
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function loadOfflineIdentities(storage: Storage | null): OfflineIdentityRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(OFFLINE_REGISTRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineIdentityRecord =>
        item &&
        typeof item === 'object' &&
        isValidLibraryId(item.libraryId) &&
        typeof item.name === 'string' &&
        typeof item.canonicalName === 'string',
    );
  } catch {
    return [];
  }
}

export function saveOfflineIdentities(
  storage: Storage | null,
  records: OfflineIdentityRecord[],
): void {
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_REGISTRY_KEY, JSON.stringify(records.slice(0, 20)));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function checkLocalNameAvailability(
  records: OfflineIdentityRecord[],
  name: string,
  excludeLibraryId?: string,
): { available: boolean; existingId?: string } {
  const canonical = normalizeUniqueName(name);
  if (!canonical) return { available: false };
  const conflict = records.find(
    (r) => r.canonicalName === canonical && r.libraryId !== excludeLibraryId,
  );
  if (conflict) {
    return { available: false, existingId: conflict.libraryId };
  }
  return { available: true };
}

export function generatePinSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashOfflinePin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}::${pin.trim()}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export const MAX_FOLLOWING_RIVALS = 50;

export const FAIR_PLAY_LIMITS = {
  minSyncCooldownMs: 10_000,
  maxXpJumpPerSync: 1_800,
  maxDailyFocusMinutes: 480,
  maxDailyTasksDelta: 60,
  maxTotalXp: 120_000,
  maxTotalTasks: 20_000,
  maxTotalFocusMinutes: 100_000,
  streakGraceDays: 3,
} as const;

export interface FairPlayWarning {
  code:
    | 'XP_JUMP_CLAMPED'
    | 'FOCUS_CAP_CLAMPED'
    | 'TASKS_CAP_CLAMPED'
    | 'STREAK_AGE_CLAMPED'
    | 'SYNC_COOLDOWN'
    | 'SELF_FOLLOW_BLOCKED'
    | 'FOLLOW_LIMIT_REACHED'
    | 'NAME_TAKEN'
    | 'INVALID_IMAGE';
  title: string;
  message: string;
  rule: string;
  severity: 'warning' | 'blocked';
}

export interface FairPlayFlagRecord {
  id: string;
  code: FairPlayWarning['code'];
  title: string;
  detail: string;
  at: string;
}

export interface GrowthSnapshot {
  dateIso: string;
  xp: number;
  tasksCompleted: number;
  focusMinutes: number;
  activeStreak: number;
  rank: number;
}

export interface PublicLeaderboardEntry {
  rank: number;
  libraryId: string;
  name: string;
  bio: string;
  mainGoal: string;
  avatarAccent: string;
  saturnAvatar: SaturnAvatarVariant;
  xp: number;
  allTimeXp?: number;
  weeklyXp?: number;
  legacyLevel?: number;
  batchId: BatchId;
  batchRoman: string;
  batchTitle: string;
  tasksCompleted: number;
  focusMinutes: number;
  activeStreak: number;
  winningMomentCaption: string;
  winningMomentImage: string | null;
  updatedAt: string;
  isSelf?: boolean;
  isFollowing?: boolean;
  followsYou?: boolean;
  followingCount?: number;
  followersCount?: number;
  fairPlayWarningCount?: number;
  growthHistory?: GrowthSnapshot[];
}

export interface CompareSummary {
  xpDelta: number; // self - rival (positive = ahead)
  allTimeXpDelta: number;
  rankDelta: number; // rival.rank - self.rank (positive = ahead)
  tasksDelta: number;
  focusDelta: number;
  streakDelta: number;
  leader: 'self' | 'rival' | 'tie';
}

export function computeCompareSummary(
  self: Pick<PublicLeaderboardEntry, 'rank' | 'xp' | 'allTimeXp' | 'tasksCompleted' | 'focusMinutes' | 'activeStreak'>,
  rival: Pick<PublicLeaderboardEntry, 'rank' | 'xp' | 'allTimeXp' | 'tasksCompleted' | 'focusMinutes' | 'activeStreak'>,
): CompareSummary {
  const xpDelta = Math.round(self.xp - rival.xp);
  const allTimeXpDelta = Math.round((self.allTimeXp ?? self.xp) - (rival.allTimeXp ?? rival.xp));
  const rankDelta = Math.round(rival.rank - self.rank);
  const tasksDelta = Math.round(self.tasksCompleted - rival.tasksCompleted);
  const focusDelta = Math.round(self.focusMinutes - rival.focusMinutes);
  const streakDelta = Math.round(self.activeStreak - rival.activeStreak);
  const leader: CompareSummary['leader'] =
    xpDelta > 0 ? 'self' : xpDelta < 0 ? 'rival' : rankDelta > 0 ? 'self' : rankDelta < 0 ? 'rival' : 'tie';
  return {
    xpDelta,
    allTimeXpDelta,
    rankDelta,
    tasksDelta,
    focusDelta,
    streakDelta,
    leader,
  };
}

/**
 * Compresses an uploaded image file safely in the browser via Canvas
 * into a JPEG data URL under ~135KB so SVG/HTML payloads can never slip through.
 */
export async function compressWinningMomentImage(file: File): Promise<string> {
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP photo.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 8 MB.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file could not be loaded as a photo.'));
      img.onload = () => {
        const maxWidth = 560;
        const maxHeight = 360;
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not prepare image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        let quality = 0.78;
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length > 195_000 && quality > 0.42) {
          quality -= 0.1;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        if (!isSafeWinningImageDataUrl(out)) {
          reject(new Error('Photo is still too large after compression. Try a smaller image.'));
          return;
        }
        resolve(out);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
