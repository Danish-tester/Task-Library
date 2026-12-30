import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export type XpEventKind =
  | 'task_completed'
  | 'goal_completed'
  | 'focus_minutes'
  | 'streak_day'
  | 'legacy_migration'
  | 'admin_adjustment';

export interface XpLedgerEvent {
  eventId: string;
  userId: string; // Permanent libraryId (LIB-XXXX-XX)
  kind: XpEventKind;
  xpDelta: number;
  dayIso: string; // YYYY-MM-DD (UTC)
  seasonNumber: number;
  createdAt: string; // ISO-8601
  meta?: {
    sourceId?: string;
    minutes?: number;
    note?: string;
  };
}

export interface XpSummary {
  userId: string;
  seasonNumber: number;
  seasonXp: number;
  legacyXp: number;
  todayIso: string;
  todayXp: number;
  dailyCap: number;
  remainingToday: number;
  recentEvents: XpLedgerEvent[];
}

export interface XpLedgerData {
  version: 1;
  currentSeasonNumber: number;
  seasonStartedAt: string;
  migrationsApplied: string[];
  events: XpLedgerEvent[];
}

export const DAILY_ACTIVITY_XP_CAP = 160;
export const XP_PER_EVENT_BOUNDS: Record<XpEventKind, { min: number; max: number }> = {
  task_completed: { min: 1, max: 20 },
  goal_completed: { min: 1, max: 25 },
  focus_minutes: { min: 1, max: 60 },
  streak_day: { min: 1, max: 30 },
  legacy_migration: { min: 0, max: 100_000 },
  admin_adjustment: { min: -5000, max: 5000 },
};

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const DAY_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const COUNTED_FOR_DAILY_CAP = new Set<XpEventKind>([
  'task_completed',
  'goal_completed',
  'focus_minutes',
  'streak_day',
]);

function utcDayIso(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function getLedgerPath(): string {
  return path.join(getDataDir(), 'xp-ledger.json');
}

function createEmptyLedger(seasonNumber = 1, startedAt = '1970-01-01T00:00:00.000Z'): XpLedgerData {
  return {
    version: 1,
    currentSeasonNumber: seasonNumber,
    seasonStartedAt: startedAt,
    migrationsApplied: [],
    events: [],
  };
}

export function computeSeasonXpFromEvents(
  events: readonly XpLedgerEvent[],
  userId: string,
  seasonNumber: number,
  seasonStartedAtIso: string,
): number {
  const startMs = Date.parse(seasonStartedAtIso);
  let total = 0;
  for (const e of events) {
    if (e.userId !== userId) continue;
    if (e.seasonNumber !== seasonNumber) continue;
    if (Number.isFinite(startMs) && Date.parse(e.createdAt) < startMs) continue;
    total += e.xpDelta;
  }
  return Math.max(0, total);
}

export function computeLegacyXpFromEvents(
  events: readonly XpLedgerEvent[],
  userId: string,
): number {
  let total = 0;
  for (const e of events) {
    if (e.userId !== userId) continue;
    total += e.xpDelta;
  }
  return Math.max(0, total);
}

export function computeDailyActivityXp(
  events: readonly XpLedgerEvent[],
  userId: string,
  dayIso: string,
): number {
  let total = 0;
  for (const e of events) {
    if (e.userId !== userId) continue;
    if (e.dayIso !== dayIso) continue;
    if (!COUNTED_FOR_DAILY_CAP.has(e.kind)) continue;
    if (e.xpDelta > 0) total += e.xpDelta;
  }
  return total;
}

/**
 * Computes trailing 7-UTC-day activity XP per user (today + previous 6 days).
 * Only counts capped activity events (`task_completed`, `goal_completed`,
 * `focus_minutes`, `streak_day`) so migrations and admin adjustments never inflate
 * weekly boards.
 */
export function computeWeeklyXpByUser(
  events: readonly XpLedgerEvent[],
  now = new Date(),
): Record<string, number> {
  const cutoffMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 6);
  const cutoffIso = new Date(cutoffMs).toISOString().slice(0, 10);
  const todayIso = utcDayIso(now);
  const totals: Record<string, number> = {};
  for (const e of events) {
    if (!COUNTED_FOR_DAILY_CAP.has(e.kind)) continue;
    if (e.xpDelta <= 0) continue;
    if (e.dayIso < cutoffIso || e.dayIso > todayIso) continue;
    totals[e.userId] = (totals[e.userId] ?? 0) + e.xpDelta;
  }
  return totals;
}

export function computeExpectedXpForActivity(
  kind: Exclude<XpEventKind, 'legacy_migration' | 'admin_adjustment'>,
  rawMinutes?: unknown,
): number {
  switch (kind) {
    case 'task_completed':
      return 10;
    case 'goal_completed':
      return 18;
    case 'streak_day':
      return 15;
    case 'focus_minutes': {
      const mins =
        typeof rawMinutes === 'number' && Number.isFinite(rawMinutes)
          ? Math.max(0, Math.min(240, Math.floor(rawMinutes)))
          : 0;
      // 1 XP per 2 focused minutes, capped at 60 XP per session event.
      return Math.min(60, Math.floor(mins / 2));
    }
  }
}

export class XpLedgerStore {
  private readonly filePath: string;
  private data: XpLedgerData;
  private lastMtimeMs = -1;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath ?? getLedgerPath();
    this.data = this.loadFromDisk();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private loadFromDisk(): XpLedgerData {
    try {
      if (!fs.existsSync(this.filePath)) {
        return createEmptyLedger();
      }
      const stat = fs.statSync(this.filePath);
      this.lastMtimeMs = stat.mtimeMs;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<XpLedgerData>;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.events)) {
        return createEmptyLedger();
      }
      return {
        version: 1,
        currentSeasonNumber:
          typeof parsed.currentSeasonNumber === 'number' && parsed.currentSeasonNumber >= 1
            ? Math.floor(parsed.currentSeasonNumber)
            : 1,
        seasonStartedAt:
          typeof parsed.seasonStartedAt === 'string' && !Number.isNaN(Date.parse(parsed.seasonStartedAt))
            ? parsed.seasonStartedAt
            : new Date().toISOString(),
        migrationsApplied: Array.isArray(parsed.migrationsApplied)
          ? parsed.migrationsApplied.filter((m): m is string => typeof m === 'string')
          : [],
        events: parsed.events.filter(
          (e): e is XpLedgerEvent =>
            Boolean(e) &&
            typeof e.eventId === 'string' &&
            typeof e.userId === 'string' &&
            typeof e.kind === 'string' &&
            typeof e.xpDelta === 'number' &&
            typeof e.dayIso === 'string' &&
            typeof e.seasonNumber === 'number' &&
            typeof e.createdAt === 'string',
        ),
      };
    } catch {
      return createEmptyLedger();
    }
  }

  private syncIfChanged(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const stat = fs.statSync(this.filePath);
      if (stat.mtimeMs !== this.lastMtimeMs) {
        this.data = this.loadFromDisk();
      }
    } catch {
      // Keep in-memory state if stat fails momentarily.
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
    try {
      this.lastMtimeMs = fs.statSync(this.filePath).mtimeMs;
    } catch {
      this.lastMtimeMs = -1;
    }
  }

  public getSeasonBoundary(): { seasonNumber: number; startedAt: string } {
    this.syncIfChanged();
    return {
      seasonNumber: this.data.currentSeasonNumber,
      startedAt: this.data.seasonStartedAt,
    };
  }

  public advanceSeason(nextSeasonNumber: number, startedAtIso = new Date().toISOString()): void {
    this.syncIfChanged();
    this.data.currentSeasonNumber = Math.max(this.data.currentSeasonNumber + 1, Math.floor(nextSeasonNumber));
    this.data.seasonStartedAt = startedAtIso;
    this.saveToDisk();
  }

  public recordActivityEvent(input: {
    eventId: unknown;
    userId: string;
    kind: unknown;
    minutes?: unknown;
    dayIso?: unknown;
    sourceId?: unknown;
    now?: Date;
  }):
    | {
        ok: true;
        duplicate: boolean;
        capped: boolean;
        awardedXp: number;
        event: XpLedgerEvent | null;
        summary: XpSummary;
      }
    | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    const now = input.now ?? new Date();
    const rawEventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
    if (!VALID_ID_RE.test(rawEventId)) {
      return { ok: false, status: 400, error: 'Invalid eventId format (use 1–128 letters, digits, _ or -).' };
    }
    const kind = input.kind;
    if (
      kind !== 'task_completed' &&
      kind !== 'goal_completed' &&
      kind !== 'focus_minutes' &&
      kind !== 'streak_day'
    ) {
      return { ok: false, status: 400, error: 'Unsupported XP event kind.' };
    }
    if (!VALID_ID_RE.test(input.userId)) {
      return { ok: false, status: 400, error: 'Invalid member ID.' };
    }

    const todayIso = utcDayIso(now);
    const requestedDay =
      typeof input.dayIso === 'string' && DAY_ISO_RE.test(input.dayIso) ? input.dayIso : todayIso;
    // Prevent backdating or future-dating XP events to dodge the daily cap.
    const dayIso = requestedDay === todayIso ? requestedDay : todayIso;

    // Idempotency check scoped to user + eventId
    const existing = this.data.events.find((e) => e.userId === input.userId && e.eventId === rawEventId);
    if (existing) {
      return {
        ok: true,
        duplicate: true,
        capped: false,
        awardedXp: 0,
        event: existing,
        summary: this.getSummary(input.userId, now),
      };
    }

    const expectedXp = computeExpectedXpForActivity(kind, input.minutes);
    if (expectedXp <= 0) {
      return { ok: false, status: 400, error: 'Activity duration is too short to earn XP.' };
    }

    const usedToday = computeDailyActivityXp(this.data.events, input.userId, dayIso);
    const remainingToday = Math.max(0, DAILY_ACTIVITY_XP_CAP - usedToday);
    if (remainingToday <= 0) {
      return {
        ok: true,
        duplicate: false,
        capped: true,
        awardedXp: 0,
        event: null,
        summary: this.getSummary(input.userId, now),
      };
    }

    const awardedXp = Math.min(expectedXp, remainingToday);
    const capped = awardedXp < expectedXp;
    const event: XpLedgerEvent = {
      eventId: rawEventId,
      userId: input.userId,
      kind,
      xpDelta: awardedXp,
      dayIso,
      seasonNumber: this.data.currentSeasonNumber,
      createdAt: now.toISOString(),
      ...(typeof input.sourceId === 'string' && input.sourceId.trim().length > 0
        ? { meta: { sourceId: input.sourceId.trim().slice(0, 64) } }
        : {}),
    };

    this.data.events.push(event);
    this.saveToDisk();
    return {
      ok: true,
      duplicate: false,
      capped,
      awardedXp,
      event,
      summary: this.getSummary(input.userId, now),
    };
  }

  public recordAdminAdjustment(input: {
    userId: string;
    xpDelta: number;
    note?: string;
    now?: Date;
  }): { ok: true; event: XpLedgerEvent; summary: XpSummary } | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    if (!VALID_ID_RE.test(input.userId)) {
      return { ok: false, status: 400, error: 'Invalid member ID.' };
    }
    const delta = Math.trunc(input.xpDelta);
    const bounds = XP_PER_EVENT_BOUNDS.admin_adjustment;
    if (!Number.isFinite(delta) || delta === 0 || delta < bounds.min || delta > bounds.max) {
      return { ok: false, status: 400, error: `Adjustment must be between ${bounds.min} and ${bounds.max} XP.` };
    }
    const now = input.now ?? new Date();
    const event: XpLedgerEvent = {
      eventId: `adm_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      userId: input.userId,
      kind: 'admin_adjustment',
      xpDelta: delta,
      dayIso: utcDayIso(now),
      seasonNumber: this.data.currentSeasonNumber,
      createdAt: now.toISOString(),
      ...(input.note ? { meta: { note: input.note.trim().slice(0, 120) } } : {}),
    };
    this.data.events.push(event);
    this.saveToDisk();
    return { ok: true, event, summary: this.getSummary(input.userId, now) };
  }

  /**
   * Idempotent migration converting legacy leaderboard members' existing XP into
   * tagged `legacy_migration` ledger events without losing any historical progress.
   */
  public migrateLegacyMembers(
    members: ReadonlyArray<{ libraryId: string; xp: number; allTimeXp: number }>,
    migrationTag = 'v1_leaderboard_to_ledger',
    currentSeasonNumber = this.data.currentSeasonNumber,
    seasonStartedAt = this.data.seasonStartedAt,
  ): { migratedCount: number; alreadyApplied: boolean; totalMigratedXp: number } {
    this.syncIfChanged();
    if (this.data.migrationsApplied.includes(migrationTag)) {
      return { migratedCount: 0, alreadyApplied: true, totalMigratedXp: 0 };
    }

    this.data.currentSeasonNumber = Math.max(1, Math.floor(currentSeasonNumber));
    this.data.seasonStartedAt = seasonStartedAt;
    const nowIso = new Date().toISOString();
    const migrationCreatedAt =
      Date.parse(seasonStartedAt) <= Date.parse(nowIso) ? nowIso : seasonStartedAt;
    let migratedCount = 0;
    let totalMigratedXp = 0;

    for (const m of members) {
      if (!VALID_ID_RE.test(m.libraryId)) continue;
      const legacyOnly = Math.max(0, Math.trunc(m.allTimeXp || 0) - Math.max(0, Math.trunc(m.xp || 0)));
      const seasonXp = Math.max(0, Math.min(100_000, Math.trunc(m.xp || 0)));

      if (legacyOnly > 0) {
        const legacyEventId = `mig_legacy_${m.libraryId}`;
        if (!this.data.events.some((e) => e.userId === m.libraryId && e.eventId === legacyEventId)) {
          this.data.events.push({
            eventId: legacyEventId,
            userId: m.libraryId,
            kind: 'legacy_migration',
            xpDelta: legacyOnly,
            dayIso: utcDayIso(new Date(migrationCreatedAt)),
            seasonNumber: Math.max(0, this.data.currentSeasonNumber - 1),
            createdAt: new Date(Math.max(0, Date.parse(seasonStartedAt) - 1000)).toISOString(),
            meta: { note: 'Legacy prior-seasons XP migration' },
          });
          totalMigratedXp += legacyOnly;
        }
      }

      if (seasonXp > 0) {
        const seasonEventId = `mig_season_${this.data.currentSeasonNumber}_${m.libraryId}`;
        if (!this.data.events.some((e) => e.userId === m.libraryId && e.eventId === seasonEventId)) {
          this.data.events.push({
            eventId: seasonEventId,
            userId: m.libraryId,
            kind: 'legacy_migration',
            xpDelta: seasonXp,
            dayIso: utcDayIso(new Date(migrationCreatedAt)),
            seasonNumber: this.data.currentSeasonNumber,
            createdAt: migrationCreatedAt,
            meta: { note: 'Legacy current-season XP migration' },
          });
          totalMigratedXp += seasonXp;
        }
      }
      migratedCount += 1;
    }

    this.data.migrationsApplied.push(migrationTag);
    this.saveToDisk();
    return { migratedCount, alreadyApplied: false, totalMigratedXp };
  }

  public getSummary(userId: string, now = new Date()): XpSummary {
    this.syncIfChanged();
    const todayIso = utcDayIso(now);
    const seasonXp = computeSeasonXpFromEvents(
      this.data.events,
      userId,
      this.data.currentSeasonNumber,
      this.data.seasonStartedAt,
    );
    const legacyXp = computeLegacyXpFromEvents(this.data.events, userId);
    const todayXp = computeDailyActivityXp(this.data.events, userId, todayIso);
    const recentEvents = this.data.events
      .filter((e) => e.userId === userId)
      .slice(-20)
      .reverse();

    return {
      userId,
      seasonNumber: this.data.currentSeasonNumber,
      seasonXp,
      legacyXp,
      todayIso,
      todayXp,
      dailyCap: DAILY_ACTIVITY_XP_CAP,
      remainingToday: Math.max(0, DAILY_ACTIVITY_XP_CAP - todayXp),
      recentEvents,
    };
  }

  public getWeeklyXpMap(now = new Date()): Record<string, number> {
    this.syncIfChanged();
    return computeWeeklyXpByUser(this.data.events, now);
  }

  public getEventCount(): number {
    this.syncIfChanged();
    return this.data.events.length;
  }

  public getStoreSizeBytes(): number {
    try {
      return fs.statSync(this.filePath).size;
    } catch {
      return 0;
    }
  }
}
