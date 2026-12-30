import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export const MAX_SHELF_ITEMS = 20;
export const MAX_BINARY_STARS = 2;
export const STUDY_ORBIT_TTL_MS = 3 * 60 * 1000;
export const CUP_MIN_UNIVERSES = 4;
export const CUP_MIN_ACTIVE_PER_UNIVERSE = 5;
export const DEFAULT_QUEST_TARGET_MINUTES = 300;
export const MINUTES_PER_UNIVERSE_LEVEL = 300;

export type ShelfItemKind = 'note' | 'routine' | 'link';

export interface OrbitPresenceRecord {
  universeId: string;
  userId: string;
  displayName: string;
  taskLabel: string;
  minutesRemaining: number;
  lastPingMs: number;
}

export interface OrbitSessionRecord {
  sessionId: string;
  universeId: string;
  title: string;
  startAtIso: string;
  durationMinutes: number;
  createdById: string;
  createdByName: string;
  rsvpUserIds: string[];
  createdAt: string;
}

export interface QuestContribution {
  userId: string;
  displayName: string;
  minutes: number;
}

export interface UniverseShelfItem {
  itemId: string;
  universeId: string;
  kind: ShelfItemKind;
  title: string;
  body: string;
  url?: string;
  addedById: string;
  addedByName: string;
  createdAt: string;
}

export interface BinaryStarLink {
  pairKey: string;
  requesterId: string;
  requesterName: string;
  targetId: string;
  targetName: string;
  status: 'pending' | 'active';
  lastNudgeByDay: Record<string, string>; // userId -> YYYY-MM-DD UTC
  createdAt: string;
}

export interface ConstellationCupStanding {
  universeId: string;
  name: string;
  topic: string;
  activeMembers: number;
  totalMembers: number;
  totalWeeklyXp: number;
  avgWeeklyXp: number;
  eligible: boolean;
  rank: number;
}

export interface ConstellationCupSnapshot {
  unlocked: boolean;
  minUniverses: number;
  minActivePerUniverse: number;
  eligibleCount: number;
  standings: ConstellationCupStanding[];
}

interface CollabState {
  version: 1;
  presence: OrbitPresenceRecord[];
  sessions: Record<string, OrbitSessionRecord>;
  questTargetMinutes: Record<string, number>;
  questWeeklyMinutes: Record<string, Record<string, QuestContribution>>; // `${universeId}::${weekKey}` -> userId -> contrib
  lifetimeMinutesByUniverse: Record<string, number>;
  shelfItems: Record<string, UniverseShelfItem[]>;
  binaryStars: Record<string, BinaryStarLink>;
}

export type CollabResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

function createEmptyState(): CollabState {
  return {
    version: 1,
    presence: [],
    sessions: {},
    questTargetMinutes: {},
    questWeeklyMinutes: {},
    lifetimeMinutesByUniverse: {},
    shelfItems: {},
    binaryStars: {},
  };
}

function utcDayIso(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** ISO Monday YYYY-MM-DD key for the current UTC week. */
export function getUtcWeekKey(now = new Date()): string {
  const day = now.getUTCDay();
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  const mondayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetToMonday);
  return new Date(mondayMs).toISOString().slice(0, 10);
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[<>]/g, '').replace(/\s+/g, ' ').slice(0, max);
}

export function validateHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function pairKeyFor(userA: string, userB: string): string {
  return [userA, userB].sort().join('::');
}

export function computeUniverseLevel(totalFocusMinutes: number): {
  level: number;
  totalMinutes: number;
  currentFloorMinutes: number;
  nextLevelMinutes: number;
  progressPct: number;
} {
  const safe = Math.max(0, Math.floor(totalFocusMinutes));
  const level = 1 + Math.floor(safe / MINUTES_PER_UNIVERSE_LEVEL);
  const currentFloorMinutes = (level - 1) * MINUTES_PER_UNIVERSE_LEVEL;
  const nextLevelMinutes = level * MINUTES_PER_UNIVERSE_LEVEL;
  const progressPct = Math.min(
    100,
    Math.round(((safe - currentFloorMinutes) / MINUTES_PER_UNIVERSE_LEVEL) * 100),
  );
  return { level, totalMinutes: safe, currentFloorMinutes, nextLevelMinutes, progressPct };
}

export function computeConstellationCup(input: {
  universes: ReadonlyArray<{
    universeId: string;
    name: string;
    topic: string;
    memberIds: readonly string[];
  }>;
  weeklyXpMap: Record<string, number>;
}): ConstellationCupSnapshot {
  const rows: ConstellationCupStanding[] = input.universes.map((u) => {
    let activeMembers = 0;
    let totalWeeklyXp = 0;
    for (const memberId of u.memberIds) {
      const xp = Math.max(0, Math.floor(input.weeklyXpMap[memberId] ?? 0));
      if (xp > 0) {
        activeMembers += 1;
        totalWeeklyXp += xp;
      }
    }
    const avgWeeklyXp = activeMembers > 0 ? Math.round((totalWeeklyXp / activeMembers) * 10) / 10 : 0;
    const eligible = activeMembers >= CUP_MIN_ACTIVE_PER_UNIVERSE;
    return {
      universeId: u.universeId,
      name: u.name,
      topic: u.topic,
      activeMembers,
      totalMembers: u.memberIds.length,
      totalWeeklyXp,
      avgWeeklyXp,
      eligible,
      rank: 1,
    };
  });

  rows.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.avgWeeklyXp !== a.avgWeeklyXp) return b.avgWeeklyXp - a.avgWeeklyXp;
    if (b.activeMembers !== a.activeMembers) return b.activeMembers - a.activeMembers;
    return a.name.localeCompare(b.name);
  });

  const standings = rows.map((row, idx) => ({ ...row, rank: idx + 1 }));
  const eligibleCount = standings.filter((r) => r.eligible).length;

  return {
    unlocked: eligibleCount >= CUP_MIN_UNIVERSES,
    minUniverses: CUP_MIN_UNIVERSES,
    minActivePerUniverse: CUP_MIN_ACTIVE_PER_UNIVERSE,
    eligibleCount,
    standings,
  };
}

export class UniverseCollabStore {
  private readonly filePath: string;
  private state: CollabState;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath ?? path.join(getDataDir(), 'universe-collab.json');
    this.state = this.loadFromDisk();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private loadFromDisk(): CollabState {
    try {
      if (!fs.existsSync(this.filePath)) return createEmptyState();
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<CollabState>;
      if (!raw || typeof raw !== 'object') return createEmptyState();
      return {
        version: 1,
        presence: Array.isArray(raw.presence) ? raw.presence : [],
        sessions: raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {},
        questTargetMinutes:
          raw.questTargetMinutes && typeof raw.questTargetMinutes === 'object'
            ? raw.questTargetMinutes
            : {},
        questWeeklyMinutes:
          raw.questWeeklyMinutes && typeof raw.questWeeklyMinutes === 'object'
            ? raw.questWeeklyMinutes
            : {},
        lifetimeMinutesByUniverse:
          raw.lifetimeMinutesByUniverse && typeof raw.lifetimeMinutesByUniverse === 'object'
            ? raw.lifetimeMinutesByUniverse
            : {},
        shelfItems: raw.shelfItems && typeof raw.shelfItems === 'object' ? raw.shelfItems : {},
        binaryStars: raw.binaryStars && typeof raw.binaryStars === 'object' ? raw.binaryStars : {},
      };
    } catch {
      return createEmptyState();
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  // --- Study Orbit (live focus presence, 3m heartbeat TTL) ---
  setFocusPresence(input: {
    universeId: string;
    userId: string;
    displayName: string;
    taskLabel?: unknown;
    minutesRemaining?: unknown;
    nowMs?: number;
  }): OrbitPresenceRecord {
    const nowMs = input.nowMs ?? Date.now();
    this.state.presence = this.state.presence.filter(
      (p) => nowMs - p.lastPingMs <= STUDY_ORBIT_TTL_MS && !(p.universeId === input.universeId && p.userId === input.userId),
    );
    const minutesRaw = typeof input.minutesRemaining === 'number' ? input.minutesRemaining : 25;
    const record: OrbitPresenceRecord = {
      universeId: input.universeId,
      userId: input.userId,
      displayName: cleanText(input.displayName, 28) || 'Voyager',
      taskLabel: cleanText(input.taskLabel, 60) || 'Deep Focus',
      minutesRemaining: Math.max(1, Math.min(180, Math.round(minutesRaw))),
      lastPingMs: nowMs,
    };
    this.state.presence.push(record);
    this.saveToDisk();
    return record;
  }

  leaveFocusPresence(universeId: string, userId: string): void {
    const prevLen = this.state.presence.length;
    this.state.presence = this.state.presence.filter(
      (p) => !(p.universeId === universeId && p.userId === userId),
    );
    if (this.state.presence.length !== prevLen) this.saveToDisk();
  }

  listActiveOrbit(universeId: string, nowMs = Date.now()): OrbitPresenceRecord[] {
    return this.state.presence
      .filter((p) => p.universeId === universeId && nowMs - p.lastPingMs <= STUDY_ORBIT_TTL_MS)
      .sort((a, b) => b.lastPingMs - a.lastPingMs);
  }

  // --- Orbit Sessions (scheduled group focus, kept until ended) ---
  listOrbitSessions(universeId: string, nowMs = Date.now()): OrbitSessionRecord[] {
    return Object.values(this.state.sessions)
      .filter((s) => {
        if (s.universeId !== universeId) return false;
        const endMs = Date.parse(s.startAtIso) + s.durationMinutes * 60_000;
        return Number.isFinite(endMs) && endMs > nowMs;
      })
      .sort((a, b) => Date.parse(a.startAtIso) - Date.parse(b.startAtIso));
  }

  createOrbitSession(input: {
    universeId: string;
    userId: string;
    displayName: string;
    title: unknown;
    startAtIso: unknown;
    durationMinutes: unknown;
    nowMs?: number;
  }): CollabResult<OrbitSessionRecord> {
    const title = cleanText(input.title, 80);
    if (title.length < 2) {
      return { ok: false, status: 400, error: 'Session title must be at least 2 characters.' };
    }
    const rawStart = typeof input.startAtIso === 'string' ? input.startAtIso : '';
    const startMs = Date.parse(rawStart);
    const nowMs = input.nowMs ?? Date.now();
    if (!Number.isFinite(startMs) || startMs < nowMs - 5 * 60_000) {
      return { ok: false, status: 400, error: 'Pick a future date and time for the Orbit Session.' };
    }
    const rawDur = typeof input.durationMinutes === 'number' ? input.durationMinutes : Number(input.durationMinutes);
    const durationMinutes = Number.isFinite(rawDur) ? Math.max(15, Math.min(180, Math.round(rawDur))) : 45;
    const sessionId = `os_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const record: OrbitSessionRecord = {
      sessionId,
      universeId: input.universeId,
      title,
      startAtIso: new Date(startMs).toISOString(),
      durationMinutes,
      createdById: input.userId,
      createdByName: cleanText(input.displayName, 28) || 'Voyager',
      rsvpUserIds: [input.userId],
      createdAt: new Date(nowMs).toISOString(),
    };
    this.state.sessions[sessionId] = record;
    this.saveToDisk();
    return { ok: true, status: 201, data: record };
  }

  toggleSessionRsvp(input: {
    universeId: string;
    sessionId: string;
    userId: string;
  }): CollabResult<OrbitSessionRecord> {
    const session = this.state.sessions[input.sessionId];
    if (!session || session.universeId !== input.universeId) {
      return { ok: false, status: 404, error: 'Orbit Session not found.' };
    }
    if (session.rsvpUserIds.includes(input.userId)) {
      session.rsvpUserIds = session.rsvpUserIds.filter((id) => id !== input.userId);
    } else {
      session.rsvpUserIds.push(input.userId);
    }
    this.saveToDisk();
    return { ok: true, status: 200, data: session };
  }

  deleteOrbitSession(input: {
    universeId: string;
    sessionId: string;
    actorId: string;
    isKeeper: boolean;
  }): CollabResult<{ deleted: boolean }> {
    const session = this.state.sessions[input.sessionId];
    if (!session || session.universeId !== input.universeId) {
      return { ok: false, status: 404, error: 'Orbit Session not found.' };
    }
    if (!input.isKeeper && session.createdById !== input.actorId) {
      return { ok: false, status: 403, error: 'Only the host or Keeper can cancel this session.' };
    }
    delete this.state.sessions[input.sessionId];
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }

  // --- Universe Quest & Universe Level ---
  logQuestMinutes(input: {
    universeId: string;
    userId: string;
    displayName: string;
    minutes: unknown;
    now?: Date;
  }): CollabResult<{ totalMinutes: number; targetMinutes: number; level: number }> {
    const rawMins = typeof input.minutes === 'number' ? input.minutes : Number(input.minutes);
    if (!Number.isFinite(rawMins) || rawMins < 5 || rawMins > 180) {
      return { ok: false, status: 400, error: 'Log between 5 and 180 focus minutes.' };
    }
    const mins = Math.round(rawMins);
    const weekKey = `${input.universeId}::${getUtcWeekKey(input.now)}`;
    if (!this.state.questWeeklyMinutes[weekKey]) {
      this.state.questWeeklyMinutes[weekKey] = {};
    }
    const prev = this.state.questWeeklyMinutes[weekKey][input.userId];
    this.state.questWeeklyMinutes[weekKey][input.userId] = {
      userId: input.userId,
      displayName: cleanText(input.displayName, 28) || 'Voyager',
      minutes: (prev?.minutes ?? 0) + mins,
    };
    this.state.lifetimeMinutesByUniverse[input.universeId] =
      (this.state.lifetimeMinutesByUniverse[input.universeId] ?? 0) + mins;
    this.saveToDisk();

    const totalWeekly = Object.values(this.state.questWeeklyMinutes[weekKey]).reduce(
      (sum, c) => sum + c.minutes,
      0,
    );
    const targetMinutes = this.state.questTargetMinutes[input.universeId] ?? DEFAULT_QUEST_TARGET_MINUTES;
    const lvl = computeUniverseLevel(this.state.lifetimeMinutesByUniverse[input.universeId]);
    return { ok: true, status: 200, data: { totalMinutes: totalWeekly, targetMinutes, level: lvl.level } };
  }

  getQuestSnapshot(universeId: string, now = new Date()): {
    weekKey: string;
    targetMinutes: number;
    totalMinutes: number;
    progressPct: number;
    contributions: QuestContribution[];
    universeLevel: ReturnType<typeof computeUniverseLevel>;
  } {
    const weekKey = getUtcWeekKey(now);
    const map = this.state.questWeeklyMinutes[`${universeId}::${weekKey}`] ?? {};
    const contributions = Object.values(map).sort((a, b) => b.minutes - a.minutes);
    const totalMinutes = contributions.reduce((sum, c) => sum + c.minutes, 0);
    const targetMinutes = this.state.questTargetMinutes[universeId] ?? DEFAULT_QUEST_TARGET_MINUTES;
    const progressPct = Math.min(100, Math.round((totalMinutes / Math.max(1, targetMinutes)) * 100));
    const universeLevel = computeUniverseLevel(this.state.lifetimeMinutesByUniverse[universeId] ?? 0);
    return { weekKey, targetMinutes, totalMinutes, progressPct, contributions, universeLevel };
  }

  // --- Permanent Universe Shelf (Keeper only, max 20 items, https:// only links) ---
  listShelfItems(universeId: string): UniverseShelfItem[] {
    return [...(this.state.shelfItems[universeId] ?? [])];
  }

  addShelfItem(input: {
    universeId: string;
    actorId: string;
    actorName: string;
    isKeeper: boolean;
    kind: unknown;
    title: unknown;
    body: unknown;
    url?: unknown;
  }): CollabResult<UniverseShelfItem> {
    if (!input.isKeeper) {
      return { ok: false, status: 403, error: 'Only the Keeper can add items to the Universe Shelf.' };
    }
    const items = this.state.shelfItems[input.universeId] ?? [];
    if (items.length >= MAX_SHELF_ITEMS) {
      return { ok: false, status: 400, error: `Universe Shelf holds up to ${MAX_SHELF_ITEMS} permanent items.` };
    }
    const kind = input.kind;
    if (kind !== 'note' && kind !== 'routine' && kind !== 'link') {
      return { ok: false, status: 400, error: 'Shelf item type must be note, routine, or link.' };
    }
    const title = cleanText(input.title, 80);
    if (title.length < 2) {
      return { ok: false, status: 400, error: 'Title must be at least 2 characters.' };
    }
    const body = cleanText(input.body, 300);
    let safeUrl: string | undefined;
    if (kind === 'link') {
      const validated = validateHttpsUrl(input.url);
      if (!validated) {
        return { ok: false, status: 400, error: 'External links must start with https://.' };
      }
      safeUrl = validated;
    }
    const item: UniverseShelfItem = {
      itemId: `sh_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      universeId: input.universeId,
      kind,
      title,
      body,
      ...(safeUrl ? { url: safeUrl } : {}),
      addedById: input.actorId,
      addedByName: cleanText(input.actorName, 28) || 'Keeper',
      createdAt: new Date().toISOString(),
    };
    this.state.shelfItems[input.universeId] = [item, ...items];
    this.saveToDisk();
    return { ok: true, status: 201, data: item };
  }

  deleteShelfItem(input: {
    universeId: string;
    itemId: string;
    isKeeper: boolean;
  }): CollabResult<{ deleted: boolean }> {
    if (!input.isKeeper) {
      return { ok: false, status: 403, error: 'Only the Keeper can remove Universe Shelf items.' };
    }
    const items = this.state.shelfItems[input.universeId] ?? [];
    const next = items.filter((i) => i.itemId !== input.itemId);
    if (next.length === items.length) {
      return { ok: false, status: 404, error: 'Shelf item not found.' };
    }
    this.state.shelfItems[input.universeId] = next;
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }

  // --- Binary Stars (up to 2 mutual partners, 1 gentle nudge/day) ---
  private countUserPairs(userId: string): number {
    return Object.values(this.state.binaryStars).filter(
      (b) => b.requesterId === userId || b.targetId === userId,
    ).length;
  }

  requestOrAcceptBinaryStar(input: {
    userId: string;
    userName: string;
    targetId: string;
    targetName: string;
  }): CollabResult<BinaryStarLink> {
    if (input.userId === input.targetId) {
      return { ok: false, status: 400, error: 'You cannot pair with yourself.' };
    }
    const key = pairKeyFor(input.userId, input.targetId);
    const existing = this.state.binaryStars[key];
    if (existing) {
      if (existing.status === 'active') {
        return { ok: true, status: 200, data: existing };
      }
      if (existing.targetId === input.userId) {
        existing.status = 'active';
        this.saveToDisk();
        return { ok: true, status: 200, data: existing };
      }
      return { ok: true, status: 200, data: existing };
    }
    if (this.countUserPairs(input.userId) >= MAX_BINARY_STARS) {
      return { ok: false, status: 400, error: `You can have up to ${MAX_BINARY_STARS} Binary Star partners.` };
    }
    if (this.countUserPairs(input.targetId) >= MAX_BINARY_STARS) {
      return { ok: false, status: 400, error: 'That Voyager already has 2 Binary Star partners.' };
    }
    const record: BinaryStarLink = {
      pairKey: key,
      requesterId: input.userId,
      requesterName: cleanText(input.userName, 28) || 'Voyager',
      targetId: input.targetId,
      targetName: cleanText(input.targetName, 28) || 'Voyager',
      status: 'pending',
      lastNudgeByDay: {},
      createdAt: new Date().toISOString(),
    };
    this.state.binaryStars[key] = record;
    this.saveToDisk();
    return { ok: true, status: 201, data: record };
  }

  removeBinaryStar(userId: string, partnerId: string): CollabResult<{ removed: boolean }> {
    const key = pairKeyFor(userId, partnerId);
    const existing = this.state.binaryStars[key];
    if (!existing) return { ok: false, status: 404, error: 'Binary Star link not found.' };
    delete this.state.binaryStars[key];
    this.saveToDisk();
    return { ok: true, status: 200, data: { removed: true } };
  }

  sendGentleNudge(input: {
    fromUserId: string;
    toUserId: string;
    now?: Date;
  }): CollabResult<{ sent: boolean; dayIso: string }> {
    const key = pairKeyFor(input.fromUserId, input.toUserId);
    const existing = this.state.binaryStars[key];
    if (!existing || existing.status !== 'active') {
      return { ok: false, status: 404, error: 'Activate this Binary Star pair first.' };
    }
    const dayIso = utcDayIso(input.now);
    if (existing.lastNudgeByDay[input.fromUserId] === dayIso) {
      return { ok: false, status: 429, error: 'You already sent one gentle nudge today.' };
    }
    existing.lastNudgeByDay[input.fromUserId] = dayIso;
    this.saveToDisk();
    return { ok: true, status: 200, data: { sent: true, dayIso } };
  }

  listBinaryStars(
    userId: string,
    streakByUser: Record<string, number>,
    now = new Date(),
  ): Array<{
    pairKey: string;
    partnerId: string;
    partnerName: string;
    status: 'pending' | 'active';
    direction: 'incoming' | 'outgoing' | 'mutual';
    sharedStreak: number;
    nudgedToday: boolean;
  }> {
    const todayIso = utcDayIso(now);
    return Object.values(this.state.binaryStars)
      .filter((b) => b.requesterId === userId || b.targetId === userId)
      .map((b) => {
        const isReq = b.requesterId === userId;
        const partnerId = isReq ? b.targetId : b.requesterId;
        const partnerName = isReq ? b.targetName : b.requesterName;
        const myStreak = Math.max(0, Math.floor(streakByUser[userId] ?? 0));
        const partnerStreak = Math.max(0, Math.floor(streakByUser[partnerId] ?? 0));
        return {
          pairKey: b.pairKey,
          partnerId,
          partnerName,
          status: b.status,
          direction: b.status === 'active' ? 'mutual' : isReq ? 'outgoing' : 'incoming',
          sharedStreak: Math.min(myStreak, partnerStreak),
          nudgedToday: b.lastNudgeByDay[userId] === todayIso,
        };
      });
  }
}
