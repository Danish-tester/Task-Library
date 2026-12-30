import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';
import {
  computeCompareSummary,
  computeDynamicBatchThresholds,
  computeMonthlySeasonLabel,
  FAIR_PLAY_LIMITS,
  generateLibraryId,
  isValidLibraryId,
  MAX_FOLLOWING_RIVALS,
  normalizeUniqueName,
  resolveBatchForXp,
  sanitizeDisplayName,
  validatePasswordStrength,
  type ArchivedSeason,
  type BatchId,
  type CompareSummary,
  type DynamicBatchThresholds,
  type FairPlayFlagRecord,
  type FairPlayWarning,
  type GrowthSnapshot,
  type SeasonRecord,
} from '../src/utils/leaderboard.ts';

export interface StoredLeaderboardMember {
  libraryId: string;
  canonicalName: string;
  name: string;
  bio: string;
  mainGoal: string;
  avatarAccent: 'slate' | 'walnut' | 'emerald' | 'brass' | 'coral';
  saturnAvatar: 'classic' | 'astro' | 'scholar' | 'cozy';
  xp: number;
  allTimeXp: number;
  batchId: BatchId;
  batchRoman: string;
  batchTitle: string;
  tasksCompleted: number;
  focusMinutes: number;
  activeStreak: number;
  winningMomentCaption: string;
  winningMomentImage: string | null;
  passwordSalt?: string;
  passwordHash?: string;
  sessionTokenHashes: string[];
  tokenHash?: string; // legacy v1 migration
  followingIds: string[];
  growthHistory: GrowthSnapshot[];
  lastScoreSyncAt?: string;
  fairPlayFlags: FairPlayFlagRecord[];
  failedLoginAttempts?: number;
  lockedUntil?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface PublicLeaderboardMember {
  rank: number;
  libraryId: string;
  name: string;
  bio: string;
  mainGoal: string;
  avatarAccent: 'slate' | 'walnut' | 'emerald' | 'brass' | 'coral';
  saturnAvatar: 'classic' | 'astro' | 'scholar' | 'cozy';
  xp: number;
  allTimeXp: number;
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
  followingCount: number;
  followersCount: number;
  fairPlayWarningCount: number;
}

export interface AdminMemberSummary extends PublicLeaderboardMember {
  hasPassword: boolean;
  activeSessionsCount: number;
  createdAt: string;
  lastLoginAt: string;
  fairPlayFlags: FairPlayFlagRecord[];
}

interface LeaderboardStoreData {
  version: 2;
  season: SeasonRecord;
  pastSeasons: ArchivedSeason[];
  members: Record<string, StoredLeaderboardMember>;
}

const VALID_ACCENTS = new Set(['slate', 'walnut', 'emerald', 'brass', 'coral']);
const VALID_AVATARS = new Set(['classic', 'astro', 'scholar', 'cozy']);
const MAX_SESSIONS_PER_MEMBER = 8;
const MAX_GROWTH_HISTORY = 30;
const MAX_FAIR_PLAY_FLAGS = 20;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

function createDefaultSeason(number = 1, autoMonthlyReset = false): SeasonRecord {
  const { monthKey, monthTitle } = computeMonthlySeasonLabel();
  return {
    number,
    label: `Season ${number} · ${monthTitle}`,
    startedAt: new Date().toISOString(),
    monthKey,
    autoMonthlyReset,
  };
}

function createEmptyStore(): LeaderboardStoreData {
  return {
    version: 2,
    season: createDefaultSeason(1, false),
    pastSeasons: [],
    members: {},
  };
}

function getStorePath(): string {
  return path.join(getDataDir(), 'leaderboard-store.json');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password.trim(), salt, 32).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[<>]/g, '').replace(/\s+/g, ' ').slice(0, max);
}

function cleanInt(raw: unknown, min: number, max: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return min;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function utcDateIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function daysBetweenIso(fromIso: string, toMs = Date.now()): number {
  const parsed = Date.parse(fromIso);
  if (!Number.isFinite(parsed)) return 30;
  return Math.max(0, Math.floor((toMs - parsed) / (24 * 60 * 60 * 1000)));
}

/**
 * Strictly validates raster base64 data URLs AND checks decoded magic bytes
 * so SVGs, HTML, or corrupted payloads can never be stored or rendered.
 */
export function validateSafeImageDataUrl(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 220_000) return null;
  const match = raw.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1];
  const b64 = match[2];
  let head: Buffer;
  try {
    head = Buffer.from(b64.slice(0, 32), 'base64');
  } catch {
    return null;
  }
  if (head.length < 12) return null;
  if (mime === 'jpeg') {
    if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return null;
  } else if (mime === 'png') {
    if (head[0] !== 0x89 || head[1] !== 0x50 || head[2] !== 0x4e || head[3] !== 0x47) return null;
  } else if (mime === 'webp') {
    if (
      head.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      head.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return null;
    }
  }
  return raw;
}

function normalizeStoredMember(raw: StoredLeaderboardMember): StoredLeaderboardMember {
  const hashes = Array.isArray(raw.sessionTokenHashes) ? [...raw.sessionTokenHashes] : [];
  if (raw.tokenHash && !hashes.includes(raw.tokenHash)) {
    hashes.push(raw.tokenHash);
  }
  const following = Array.isArray(raw.followingIds)
    ? Array.from(new Set(raw.followingIds.filter((id) => isValidLibraryId(id) && id !== raw.libraryId))).slice(
        0,
        MAX_FOLLOWING_RIVALS,
      )
    : [];
  const growthHistory = Array.isArray(raw.growthHistory)
    ? raw.growthHistory
        .filter((g) => g && typeof g.dateIso === 'string' && typeof g.xp === 'number')
        .slice(-MAX_GROWTH_HISTORY)
    : [];
  const fairPlayFlags = Array.isArray(raw.fairPlayFlags)
    ? raw.fairPlayFlags
        .filter((f) => f && typeof f.code === 'string' && typeof f.title === 'string')
        .slice(0, MAX_FAIR_PLAY_FLAGS)
    : [];

  return {
    ...raw,
    allTimeXp:
      typeof raw.allTimeXp === 'number' && Number.isFinite(raw.allTimeXp)
        ? Math.max(raw.allTimeXp, raw.xp)
        : raw.xp,
    sessionTokenHashes: hashes.slice(-MAX_SESSIONS_PER_MEMBER),
    followingIds: following,
    growthHistory,
    fairPlayFlags,
    lastLoginAt: raw.lastLoginAt || raw.updatedAt || raw.createdAt,
  };
}

function buildFollowerCounts(members: Record<string, StoredLeaderboardMember>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of Object.values(members)) {
    for (const targetId of m.followingIds) {
      if (members[targetId] && targetId !== m.libraryId) {
        counts.set(targetId, (counts.get(targetId) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function recordFairPlayFlag(target: StoredLeaderboardMember, warning: FairPlayWarning, nowIso: string): void {
  const flag: FairPlayFlagRecord = {
    id: crypto.randomBytes(4).toString('hex'),
    code: warning.code,
    title: warning.title,
    detail: warning.message,
    at: nowIso,
  };
  target.fairPlayFlags = [flag, ...(target.fairPlayFlags ?? [])].slice(0, MAX_FAIR_PLAY_FLAGS);
}

function toPublicMember(
  m: StoredLeaderboardMember,
  rank: number,
  dynamic: DynamicBatchThresholds,
  followerCounts: Map<string, number>,
  selfMember?: StoredLeaderboardMember | null,
): PublicLeaderboardMember {
  const batch = resolveBatchForXp(m.xp, dynamic);
  const selfId = selfMember?.libraryId ?? null;
  const selfFollowing = selfMember ? new Set(selfMember.followingIds) : null;
  return {
    rank,
    libraryId: m.libraryId,
    name: m.name,
    bio: m.bio,
    mainGoal: m.mainGoal,
    avatarAccent: m.avatarAccent,
    saturnAvatar: m.saturnAvatar,
    xp: m.xp,
    allTimeXp: m.allTimeXp,
    batchId: batch.id,
    batchRoman: batch.roman,
    batchTitle: batch.title,
    tasksCompleted: m.tasksCompleted,
    focusMinutes: m.focusMinutes,
    activeStreak: m.activeStreak,
    winningMomentCaption: m.winningMomentCaption,
    winningMomentImage: m.winningMomentImage,
    updatedAt: m.updatedAt,
    followingCount: m.followingIds.length,
    followersCount: followerCounts.get(m.libraryId) ?? 0,
    fairPlayWarningCount: (m.fairPlayFlags ?? []).length,
    ...(selfId && selfId === m.libraryId ? { isSelf: true } : {}),
    ...(selfId && selfId !== m.libraryId && selfFollowing?.has(m.libraryId) ? { isFollowing: true } : {}),
    ...(selfId && selfId !== m.libraryId && m.followingIds.includes(selfId) ? { followsYou: true } : {}),
  };
}

function upsertGrowthSnapshot(target: StoredLeaderboardMember, rank: number, dateIso: string): void {
  const existingIdx = target.growthHistory.findIndex((g) => g.dateIso === dateIso);
  const entry: GrowthSnapshot = {
    dateIso,
    xp: target.xp,
    tasksCompleted: target.tasksCompleted,
    focusMinutes: target.focusMinutes,
    activeStreak: target.activeStreak,
    rank,
  };
  if (existingIdx >= 0) {
    target.growthHistory[existingIdx] = entry;
  } else {
    target.growthHistory = [...target.growthHistory, entry]
      .sort((a, b) => a.dateIso.localeCompare(b.dateIso))
      .slice(-MAX_GROWTH_HISTORY);
  }
}

export class LeaderboardStore {
  private storePath: string;
  private data: LeaderboardStoreData;
  private lastIno = 0;
  private lastMtimeMs = 0;
  private lastSize = -1;

  constructor(customPath?: string) {
    this.storePath = customPath ?? getStorePath();
    this.data = this.loadFromDisk();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private recordStat(): void {
    try {
      const s = fs.statSync(this.storePath);
      this.lastIno = s.ino;
      this.lastMtimeMs = s.mtimeMs;
      this.lastSize = s.size;
    } catch {
      this.lastIno = 0;
      this.lastMtimeMs = 0;
      this.lastSize = -1;
    }
  }

  private loadFromDisk(): LeaderboardStoreData {
    try {
      if (!fs.existsSync(this.storePath)) {
        this.lastIno = 0;
        this.lastMtimeMs = 0;
        this.lastSize = -1;
        return createEmptyStore();
      }
      const stat = fs.statSync(this.storePath);
      const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<LeaderboardStoreData>;
      this.lastIno = stat.ino;
      this.lastMtimeMs = stat.mtimeMs;
      this.lastSize = stat.size;
      const members: Record<string, StoredLeaderboardMember> = {};
      if (parsed.members && typeof parsed.members === 'object') {
        for (const [k, v] of Object.entries(parsed.members)) {
          if (v && typeof v === 'object') {
            members[k] = normalizeStoredMember(v as StoredLeaderboardMember);
          }
        }
      }
      return {
        version: 2,
        season:
          parsed.season && typeof parsed.season === 'object' && typeof parsed.season.number === 'number'
            ? parsed.season
            : createDefaultSeason(1, false),
        pastSeasons: Array.isArray(parsed.pastSeasons) ? parsed.pastSeasons : [],
        members,
      };
    } catch {
      return createEmptyStore();
    }
  }

  private syncIfChanged(): void {
    try {
      const stat = fs.statSync(this.storePath);
      if (stat.ino !== this.lastIno || stat.mtimeMs !== this.lastMtimeMs || stat.size !== this.lastSize) {
        this.data = this.loadFromDisk();
      }
    } catch {
      if (this.lastSize !== -1) {
        this.data = createEmptyStore();
        this.lastSize = -1;
      }
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmp = `${this.storePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.storePath);
    this.recordStat();
  }

  private computeCurrentThresholds(): DynamicBatchThresholds {
    const xpValues = Object.values(this.data.members).map((m) => m.xp);
    return computeDynamicBatchThresholds(xpValues);
  }

  private maybeAutoRolloverSeason(): boolean {
    if (!this.data.season.autoMonthlyReset) return false;
    const { monthKey } = computeMonthlySeasonLabel();
    if (this.data.season.monthKey === monthKey) return false;
    this.resetSeasonAndArchiveInternal();
    return true;
  }

  private resetSeasonAndArchiveInternal(customLabel?: string): ArchivedSeason {
    const dynamic = this.computeCurrentThresholds();
    const sorted = Object.values(this.data.members).sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
      return a.createdAt.localeCompare(b.createdAt);
    });
    const champions = sorted.slice(0, 3).map((m, idx) => ({
      rank: idx + 1,
      libraryId: m.libraryId,
      name: m.name,
      xp: m.xp,
      batchTitle: resolveBatchForXp(m.xp, dynamic).title,
      saturnAvatar: m.saturnAvatar,
    }));
    const endedAt = new Date().toISOString();
    const archived: ArchivedSeason = {
      number: this.data.season.number,
      label: this.data.season.label,
      startedAt: this.data.season.startedAt,
      endedAt,
      totalMembers: sorted.length,
      champions,
    };
    this.data.pastSeasons = [archived, ...this.data.pastSeasons].slice(0, 24);

    for (const m of Object.values(this.data.members)) {
      m.allTimeXp = Math.max(m.allTimeXp || 0, m.xp);
      m.xp = 0;
      m.batchId = 'learner';
      m.batchRoman = '—';
      m.batchTitle = 'Learner';
      m.updatedAt = endedAt;
    }

    const { monthKey, monthTitle } = computeMonthlySeasonLabel();
    const nextNumber = this.data.season.number + 1;
    this.data.season = {
      number: nextNumber,
      label: customLabel?.trim() ? customLabel.trim().slice(0, 60) : `Season ${nextNumber} · ${monthTitle}`,
      startedAt: endedAt,
      monthKey,
      autoMonthlyReset: this.data.season.autoMonthlyReset,
    };
    this.saveToDisk();
    return archived;
  }

  public resetSeasonAndArchive(customLabel?: string): { archived: ArchivedSeason; season: SeasonRecord } {
    this.syncIfChanged();
    const archived = this.resetSeasonAndArchiveInternal(customLabel);
    return { archived, season: this.data.season };
  }

  public setAutoMonthlyReset(enabled: boolean): SeasonRecord {
    this.syncIfChanged();
    this.data.season.autoMonthlyReset = Boolean(enabled);
    this.saveToDisk();
    return this.data.season;
  }

  public listMigrationRows(): Array<{ libraryId: string; xp: number; allTimeXp: number }> {
    this.syncIfChanged();
    return Object.values(this.data.members).map((m) => ({
      libraryId: m.libraryId,
      xp: m.xp,
      allTimeXp: m.allTimeXp || m.xp,
    }));
  }

  public applyLedgerXp(libraryId: string, seasonXp: number, legacyXp: number): void {
    this.syncIfChanged();
    const target = this.data.members[libraryId];
    if (!target) return;
    const safeSeason = Math.max(0, Math.trunc(seasonXp));
    const safeLegacy = Math.max(safeSeason, Math.trunc(legacyXp));
    const dynamic = this.computeCurrentThresholds();
    const resolved = resolveBatchForXp(safeSeason, dynamic);
    target.xp = safeSeason;
    target.allTimeXp = safeLegacy;
    target.batchId = resolved.id;
    target.batchRoman = resolved.roman;
    target.batchTitle = resolved.title;
    target.updatedAt = new Date().toISOString();
    this.saveToDisk();
  }

  public getStoreSizeBytes(): number {
    try {
      return fs.statSync(this.storePath).size;
    } catch {
      return 0;
    }
  }

  public getActiveMemberSessionCount(): number {
    this.syncIfChanged();
    let count = 0;
    for (const m of Object.values(this.data.members)) {
      count += m.sessionTokenHashes.length;
    }
    return count;
  }

  public checkNameAvailability(rawName: string, excludeLibraryId?: string): { available: boolean } {
    this.syncIfChanged();
    const canonical = normalizeUniqueName(rawName);
    if (!canonical || canonical.length < 2) return { available: false };
    const conflict = Object.values(this.data.members).find(
      (m) => m.canonicalName === canonical && m.libraryId !== excludeLibraryId,
    );
    return { available: !conflict };
  }

  public registerAccount(input: {
    name: unknown;
    password: unknown;
    requestedLibraryId?: unknown;
    bio?: unknown;
    mainGoal?: unknown;
    avatarAccent?: unknown;
    saturnAvatar?: unknown;
  }):
    | { ok: true; member: PublicLeaderboardMember; token: string }
    | { ok: false; status: number; code?: string; error: string } {
    this.syncIfChanged();
    const name = sanitizeDisplayName(typeof input.name === 'string' ? input.name : '');
    if (name.length < 2) {
      return { ok: false, status: 400, error: 'Name must be between 2 and 28 characters.' };
    }
    const rawPw = typeof input.password === 'string' ? input.password : '';
    const pwCheck = validatePasswordStrength(rawPw);
    if (!pwCheck.ok) {
      return { ok: false, status: 400, error: pwCheck.error };
    }

    const canonicalName = normalizeUniqueName(name);
    const existingByName = Object.values(this.data.members).find(
      (m) => m.canonicalName === canonicalName,
    );
    if (existingByName) {
      return {
        ok: false,
        status: 409,
        code: 'NAME_TAKEN',
        error: `The name "${name}" is already claimed on Task Library. Choose a unique name.`,
      };
    }

    if (Object.keys(this.data.members).length >= 500) {
      return { ok: false, status: 503, error: 'Account capacity reached for this server.' };
    }

    let libraryId = isValidLibraryId(input.requestedLibraryId)
      ? input.requestedLibraryId
      : generateLibraryId();
    while (this.data.members[libraryId]) {
      libraryId = generateLibraryId();
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const passwordSalt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPasswordScrypt(rawPw, passwordSalt);
    const nowIso = new Date().toISOString();
    const accentRaw = typeof input.avatarAccent === 'string' ? input.avatarAccent : 'emerald';
    const avatarRaw = typeof input.saturnAvatar === 'string' ? input.saturnAvatar : 'classic';

    const record: StoredLeaderboardMember = {
      libraryId,
      canonicalName,
      name,
      bio: cleanText(input.bio, 180),
      mainGoal: cleanText(input.mainGoal, 140),
      avatarAccent: (VALID_ACCENTS.has(accentRaw) ? accentRaw : 'emerald') as StoredLeaderboardMember['avatarAccent'],
      saturnAvatar: (VALID_AVATARS.has(avatarRaw) ? avatarRaw : 'classic') as StoredLeaderboardMember['saturnAvatar'],
      xp: 0,
      allTimeXp: 0,
      batchId: 'learner',
      batchRoman: '—',
      batchTitle: 'Learner',
      tasksCompleted: 0,
      focusMinutes: 0,
      activeStreak: 0,
      winningMomentCaption: '',
      winningMomentImage: null,
      passwordSalt,
      passwordHash,
      sessionTokenHashes: [hashToken(token)],
      followingIds: [],
      growthHistory: [
        { dateIso: utcDateIso(), xp: 0, tasksCompleted: 0, focusMinutes: 0, activeStreak: 0, rank: Object.keys(this.data.members).length + 1 },
      ],
      fairPlayFlags: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };

    this.data.members[libraryId] = record;
    this.saveToDisk();
    const list = this.listPublic(libraryId);
    const publicSelf = list.find((m) => m.libraryId === libraryId);
    if (publicSelf) return { ok: true, member: publicSelf, token };
    const dynamic = this.computeCurrentThresholds();
    return {
      ok: true,
      member: toPublicMember(record, list.length, dynamic, buildFollowerCounts(this.data.members), record),
      token,
    };
  }

  public loginAccount(
    rawIdentifier: string,
    rawPassword: string,
  ):
    | { ok: true; member: PublicLeaderboardMember; token: string }
    | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    const trimmedId = rawIdentifier.trim();
    const trimmedPw = rawPassword.trim();
    if (!trimmedId || !trimmedPw) {
      return { ok: false, status: 400, error: 'Enter your unique name (or Library ID) and password.' };
    }
    const canonical = normalizeUniqueName(trimmedId);
    const upper = trimmedId.toUpperCase();
    const target = Object.values(this.data.members).find(
      (m) => m.canonicalName === canonical || m.libraryId.toUpperCase() === upper,
    );
    if (!target || !target.passwordHash || !target.passwordSalt) {
      return { ok: false, status: 401, error: 'Incorrect name/ID or password.' };
    }
    if (target.lockedUntil) {
      const lockedUntilMs = Date.parse(target.lockedUntil);
      if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60_000));
        return {
          ok: false,
          status: 429,
          error: `Too many failed sign-in attempts. Please wait ${minsLeft} min and try again.`,
        };
      }
      delete target.lockedUntil;
      target.failedLoginAttempts = 0;
    }

    const candidateHash = hashPasswordScrypt(trimmedPw, target.passwordSalt);
    if (!safeEqualHex(candidateHash, target.passwordHash)) {
      const nextAttempts = (target.failedLoginAttempts ?? 0) + 1;
      target.failedLoginAttempts = nextAttempts;
      if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
        target.lockedUntil = new Date(Date.now() + LOGIN_LOCKOUT_MS).toISOString();
        this.saveToDisk();
        return {
          ok: false,
          status: 429,
          error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
        };
      }
      this.saveToDisk();
      return { ok: false, status: 401, error: 'Incorrect name/ID or password.' };
    }

    target.failedLoginAttempts = 0;
    delete target.lockedUntil;
    const token = crypto.randomBytes(32).toString('base64url');
    target.sessionTokenHashes = [...target.sessionTokenHashes, hashToken(token)].slice(
      -MAX_SESSIONS_PER_MEMBER,
    );
    target.lastLoginAt = new Date().toISOString();
    this.saveToDisk();

    const list = this.listPublic(target.libraryId);
    const publicSelf = list.find((m) => m.libraryId === target.libraryId);
    if (publicSelf) return { ok: true, member: publicSelf, token };
    const dynamic = this.computeCurrentThresholds();
    return {
      ok: true,
      member: toPublicMember(target, 1, dynamic, buildFollowerCounts(this.data.members), target),
      token,
    };
  }

  public changePassword(
    member: StoredLeaderboardMember,
    currentPassword: string,
    newPassword: string,
  ): { ok: true; token: string } | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    const target = this.data.members[member.libraryId];
    if (!target) return { ok: false, status: 404, error: 'Account not found.' };

    const check = validatePasswordStrength(newPassword);
    if (!check.ok) return { ok: false, status: 400, error: check.error };

    if (target.passwordHash && target.passwordSalt) {
      const candidate = hashPasswordScrypt(currentPassword, target.passwordSalt);
      if (!safeEqualHex(candidate, target.passwordHash)) {
        return { ok: false, status: 401, error: 'Current password is incorrect.' };
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    target.passwordSalt = salt;
    target.passwordHash = hashPasswordScrypt(newPassword, salt);
    // Revoke every other active session and legacy v1 tokenHash, issuing a fresh token for the caller.
    const nextToken = crypto.randomBytes(32).toString('base64url');
    target.sessionTokenHashes = [hashToken(nextToken)];
    delete target.tokenHash;
    target.failedLoginAttempts = 0;
    delete target.lockedUntil;
    target.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return { ok: true, token: nextToken };
  }

  public adminResetPassword(
    libraryId: string,
    newPassword: string,
  ): { ok: true; libraryId: string; name: string } | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    const target = this.data.members[libraryId];
    if (!target) return { ok: false, status: 404, error: 'Account not found.' };
    const check = validatePasswordStrength(newPassword);
    if (!check.ok) return { ok: false, status: 400, error: check.error };

    const salt = crypto.randomBytes(16).toString('hex');
    target.passwordSalt = salt;
    target.passwordHash = hashPasswordScrypt(newPassword, salt);
    target.sessionTokenHashes = [];
    delete target.tokenHash;
    target.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return { ok: true, libraryId: target.libraryId, name: target.name };
  }

  public registerMember(input: {
    name: unknown;
    requestedLibraryId?: unknown;
    bio?: unknown;
    mainGoal?: unknown;
    avatarAccent?: unknown;
    saturnAvatar?: unknown;
  }):
    | { ok: true; member: PublicLeaderboardMember; token: string }
    | { ok: false; status: number; code?: string; error: string } {
    this.syncIfChanged();
    const name = sanitizeDisplayName(typeof input.name === 'string' ? input.name : '');
    if (name.length < 2) {
      return { ok: false, status: 400, error: 'Name must be between 2 and 28 characters.' };
    }
    const canonicalName = normalizeUniqueName(name);
    const existingByName = Object.values(this.data.members).find(
      (m) => m.canonicalName === canonicalName,
    );
    if (existingByName) {
      return {
        ok: false,
        status: 409,
        code: 'NAME_TAKEN',
        error: `The name "${name}" is already claimed on Task Library. Choose a unique name.`,
      };
    }

    let libraryId = isValidLibraryId(input.requestedLibraryId)
      ? input.requestedLibraryId
      : generateLibraryId();
    while (this.data.members[libraryId]) {
      libraryId = generateLibraryId();
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const nowIso = new Date().toISOString();
    const accentRaw = typeof input.avatarAccent === 'string' ? input.avatarAccent : 'emerald';
    const avatarRaw = typeof input.saturnAvatar === 'string' ? input.saturnAvatar : 'classic';

    const record: StoredLeaderboardMember = {
      libraryId,
      canonicalName,
      name,
      bio: cleanText(input.bio, 180),
      mainGoal: cleanText(input.mainGoal, 140),
      avatarAccent: (VALID_ACCENTS.has(accentRaw) ? accentRaw : 'emerald') as StoredLeaderboardMember['avatarAccent'],
      saturnAvatar: (VALID_AVATARS.has(avatarRaw) ? avatarRaw : 'classic') as StoredLeaderboardMember['saturnAvatar'],
      xp: 0,
      allTimeXp: 0,
      batchId: 'learner',
      batchRoman: '—',
      batchTitle: 'Learner',
      tasksCompleted: 0,
      focusMinutes: 0,
      activeStreak: 0,
      winningMomentCaption: '',
      winningMomentImage: null,
      sessionTokenHashes: [hashToken(token)],
      followingIds: [],
      growthHistory: [
        { dateIso: utcDateIso(), xp: 0, tasksCompleted: 0, focusMinutes: 0, activeStreak: 0, rank: Object.keys(this.data.members).length + 1 },
      ],
      fairPlayFlags: [],
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };

    if (Object.keys(this.data.members).length >= 500) {
      return { ok: false, status: 503, error: 'Leaderboard capacity reached for this server.' };
    }

    this.data.members[libraryId] = record;
    this.saveToDisk();

    const ranked = this.listPublic(libraryId);
    const publicSelf = ranked.find((m) => m.libraryId === libraryId);
    if (publicSelf) return { ok: true, member: publicSelf, token };
    const dynamic = this.computeCurrentThresholds();
    return {
      ok: true,
      member: toPublicMember(record, ranked.length, dynamic, buildFollowerCounts(this.data.members), record),
      token,
    };
  }

  public authenticateToken(rawToken: string | null | undefined): StoredLeaderboardMember | null {
    if (!rawToken || rawToken.length < 20) return null;
    this.syncIfChanged();
    const candidateHash = hashToken(rawToken);
    const match = Object.values(this.data.members).find((m) =>
      m.sessionTokenHashes.some((h) => safeEqualHex(h, candidateHash)),
    );
    return match ?? null;
  }

  public revokeMemberToken(rawToken: string | null | undefined): void {
    if (!rawToken) return;
    this.syncIfChanged();
    const candidateHash = hashToken(rawToken);
    let changed = false;
    for (const m of Object.values(this.data.members)) {
      const prevLen = m.sessionTokenHashes.length;
      m.sessionTokenHashes = m.sessionTokenHashes.filter((h) => !safeEqualHex(h, candidateHash));
      if (m.sessionTokenHashes.length !== prevLen) changed = true;
      if (m.tokenHash && safeEqualHex(m.tokenHash, candidateHash)) {
        delete m.tokenHash;
        changed = true;
      }
    }
    if (changed) this.saveToDisk();
  }

  public updateMember(
    member: StoredLeaderboardMember,
    patch: {
      name?: unknown;
      bio?: unknown;
      mainGoal?: unknown;
      avatarAccent?: unknown;
      saturnAvatar?: unknown;
      xp?: unknown;
      tasksCompleted?: unknown;
      focusMinutes?: unknown;
      activeStreak?: unknown;
      winningMomentCaption?: unknown;
      winningMomentImage?: unknown;
    },
  ):
    | { ok: true; member: PublicLeaderboardMember; warnings: FairPlayWarning[] }
    | { ok: false; status: number; code?: string; error: string; warnings?: FairPlayWarning[] } {
    this.syncIfChanged();
    const target = this.data.members[member.libraryId];
    if (!target) {
      return { ok: false, status: 404, error: 'Profile not found.' };
    }

    const warnings: FairPlayWarning[] = [];
    const now = new Date();
    const nowIso = now.toISOString();
    const todayIso = utcDateIso(now);

    if (typeof patch.name === 'string') {
      const nextName = sanitizeDisplayName(patch.name);
      if (nextName.length < 2) {
        return { ok: false, status: 400, error: 'Name must be between 2 and 28 characters.' };
      }
      const nextCanonical = normalizeUniqueName(nextName);
      const conflict = Object.values(this.data.members).find(
        (m) => m.canonicalName === nextCanonical && m.libraryId !== target.libraryId,
      );
      if (conflict) {
        const w: FairPlayWarning = {
          code: 'NAME_TAKEN',
          title: 'Unique name already claimed',
          message: `"${nextName}" belongs to another member. Pick a different name to protect everyone's identity.`,
          rule: 'Unique Library Name Rule',
          severity: 'blocked',
        };
        return {
          ok: false,
          status: 409,
          code: 'NAME_TAKEN',
          error: w.message,
          warnings: [w],
        };
      }
      target.name = nextName;
      target.canonicalName = nextCanonical;
    }

    if (patch.bio !== undefined) target.bio = cleanText(patch.bio, 180);
    if (patch.mainGoal !== undefined) target.mainGoal = cleanText(patch.mainGoal, 140);
    if (patch.winningMomentCaption !== undefined) {
      target.winningMomentCaption = cleanText(patch.winningMomentCaption, 120);
    }
    if (typeof patch.avatarAccent === 'string' && VALID_ACCENTS.has(patch.avatarAccent)) {
      target.avatarAccent = patch.avatarAccent as StoredLeaderboardMember['avatarAccent'];
    }
    if (typeof patch.saturnAvatar === 'string' && VALID_AVATARS.has(patch.saturnAvatar)) {
      target.saturnAvatar = patch.saturnAvatar as StoredLeaderboardMember['saturnAvatar'];
    }

    if (patch.winningMomentImage !== undefined) {
      if (patch.winningMomentImage === null || patch.winningMomentImage === '') {
        target.winningMomentImage = null;
      } else {
        const validated = validateSafeImageDataUrl(patch.winningMomentImage);
        if (!validated) {
          const w: FairPlayWarning = {
            code: 'INVALID_IMAGE',
            title: 'Unsupported photo format',
            message: 'Winning moment photos must be valid JPG, PNG, or WebP files under 160 KB.',
            rule: 'Safe Media Verification',
            severity: 'blocked',
          };
          return {
            ok: false,
            status: 400,
            error: w.message,
            warnings: [w],
          };
        }
        target.winningMomentImage = validated;
      }
    }

    const hasScorePatch =
      patch.xp !== undefined ||
      patch.tasksCompleted !== undefined ||
      patch.focusMinutes !== undefined ||
      patch.activeStreak !== undefined;

    if (hasScorePatch) {
      // 1. Cooldown check against rapid burst sync spam
      const lastSyncMs = target.lastScoreSyncAt ? Date.parse(target.lastScoreSyncAt) : 0;
      const requestedXp = patch.xp !== undefined ? cleanInt(patch.xp, 0, FAIR_PLAY_LIMITS.maxTotalXp) : target.xp;
      const isXpIncrease = requestedXp > target.xp;

      if (isXpIncrease && lastSyncMs > 0 && now.getTime() - lastSyncMs < FAIR_PLAY_LIMITS.minSyncCooldownMs) {
        const waitSec = Math.max(
          1,
          Math.ceil((FAIR_PLAY_LIMITS.minSyncCooldownMs - (now.getTime() - lastSyncMs)) / 1000),
        );
        const w: FairPlayWarning = {
          code: 'SYNC_COOLDOWN',
          title: 'Sync cooldown active',
          message: `Please wait ${waitSec}s before pushing another XP update. Rapid repeated syncs are paused to keep rankings fair.`,
          rule: '10-Second Score Sync Cooldown',
          severity: 'warning',
        };
        warnings.push(w);
      } else {
        // 2. Single-sync XP jump cap
        if (patch.xp !== undefined) {
          const maxAllowedXp = Math.min(
            FAIR_PLAY_LIMITS.maxTotalXp,
            target.xp + FAIR_PLAY_LIMITS.maxXpJumpPerSync,
          );
          if (requestedXp > maxAllowedXp) {
            const w: FairPlayWarning = {
              code: 'XP_JUMP_CLAMPED',
              title: 'Sudden XP jump capped',
              message: `Your sync tried to jump by +${(requestedXp - target.xp).toLocaleString()} XP at once. It was capped at +${FAIR_PLAY_LIMITS.maxXpJumpPerSync.toLocaleString()} XP for this sync (${maxAllowedXp.toLocaleString()} XP total).`,
              rule: `Max +${FAIR_PLAY_LIMITS.maxXpJumpPerSync.toLocaleString()} XP per sync`,
              severity: 'warning',
            };
            warnings.push(w);
            recordFairPlayFlag(target, w, nowIso);
            target.xp = maxAllowedXp;
          } else {
            target.xp = requestedXp;
          }
          target.allTimeXp = Math.max(target.allTimeXp || 0, target.xp);
        }

        // 3. Tasks completed daily ceiling
        if (patch.tasksCompleted !== undefined) {
          const rawTasks = cleanInt(patch.tasksCompleted, 0, FAIR_PLAY_LIMITS.maxTotalTasks);
          const todaySnap = target.growthHistory.find((g) => g.dateIso === todayIso);
          const baseTasks = todaySnap ? Math.min(todaySnap.tasksCompleted, target.tasksCompleted) : target.tasksCompleted;
          const maxTasks = Math.min(FAIR_PLAY_LIMITS.maxTotalTasks, baseTasks + FAIR_PLAY_LIMITS.maxDailyTasksDelta);
          if (rawTasks > maxTasks) {
            const w: FairPlayWarning = {
              code: 'TASKS_CAP_CLAMPED',
              title: 'Daily task credit capped',
              message: `Only up to +${FAIR_PLAY_LIMITS.maxDailyTasksDelta} newly completed tasks count per day on the leaderboard.`,
              rule: `Max +${FAIR_PLAY_LIMITS.maxDailyTasksDelta} tasks/day`,
              severity: 'warning',
            };
            warnings.push(w);
            recordFairPlayFlag(target, w, nowIso);
            target.tasksCompleted = maxTasks;
          } else {
            target.tasksCompleted = rawTasks;
          }
        }

        // 4. Focus minutes daily ceiling
        if (patch.focusMinutes !== undefined) {
          const rawFocus = cleanInt(patch.focusMinutes, 0, FAIR_PLAY_LIMITS.maxTotalFocusMinutes);
          const todaySnap = target.growthHistory.find((g) => g.dateIso === todayIso);
          const baseFocus = todaySnap ? Math.min(todaySnap.focusMinutes, target.focusMinutes) : target.focusMinutes;
          const maxFocus = Math.min(
            FAIR_PLAY_LIMITS.maxTotalFocusMinutes,
            baseFocus + FAIR_PLAY_LIMITS.maxDailyFocusMinutes,
          );
          if (rawFocus > maxFocus) {
            const w: FairPlayWarning = {
              code: 'FOCUS_CAP_CLAMPED',
              title: 'Daily focus minutes capped',
              message: `Leaderboard focus credit is capped at ${FAIR_PLAY_LIMITS.maxDailyFocusMinutes} minutes (8 hrs) per day to protect fair play.`,
              rule: `Max ${FAIR_PLAY_LIMITS.maxDailyFocusMinutes} focus min/day`,
              severity: 'warning',
            };
            warnings.push(w);
            recordFairPlayFlag(target, w, nowIso);
            target.focusMinutes = maxFocus;
          } else {
            target.focusMinutes = rawFocus;
          }
        }

        // 5. Streak integrity vs account age
        if (patch.activeStreak !== undefined) {
          const rawStreak = cleanInt(patch.activeStreak, 0, 3650);
          const ageDays = daysBetweenIso(target.createdAt, now.getTime());
          const maxAllowedStreak = Math.max(
            target.activeStreak,
            ageDays + FAIR_PLAY_LIMITS.streakGraceDays,
          );
          if (rawStreak > maxAllowedStreak) {
            const w: FairPlayWarning = {
              code: 'STREAK_AGE_CLAMPED',
              title: 'Streak exceeds account age',
              message: `Active streak was capped at ${maxAllowedStreak}d based on when this Library ID was created.`,
              rule: 'Streak Age Verification',
              severity: 'warning',
            };
            warnings.push(w);
            recordFairPlayFlag(target, w, nowIso);
            target.activeStreak = maxAllowedStreak;
          } else {
            target.activeStreak = rawStreak;
          }
        }

        target.lastScoreSyncAt = nowIso;
      }
    }

    const dynamic = this.computeCurrentThresholds();
    const batch = resolveBatchForXp(target.xp, dynamic);
    target.batchId = batch.id;
    target.batchRoman = batch.roman;
    target.batchTitle = batch.title;
    target.updatedAt = nowIso;

    // Compute current rank to store accurate rolling growth snapshot
    const sortedIds = Object.values(this.data.members)
      .sort((a, b) => {
        if (b.xp !== a.xp) return b.xp - a.xp;
        if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
        return a.createdAt.localeCompare(b.createdAt);
      })
      .map((m) => m.libraryId);
    const rank = Math.max(1, sortedIds.indexOf(target.libraryId) + 1);
    upsertGrowthSnapshot(target, rank, todayIso);

    this.saveToDisk();
    const list = this.listPublic(target.libraryId);
    const updated = list.find((m) => m.libraryId === target.libraryId);
    if (updated) return { ok: true, member: updated, warnings };
    return {
      ok: true,
      member: toPublicMember(target, rank, dynamic, buildFollowerCounts(this.data.members), target),
      warnings,
    };
  }

  public toggleFollow(
    selfMember: StoredLeaderboardMember,
    targetLibraryId: string,
  ):
    | { ok: true; following: boolean; followingIds: string[]; followersCount: number; followingCount: number }
    | { ok: false; status: number; warning: FairPlayWarning; error: string } {
    this.syncIfChanged();
    const self = this.data.members[selfMember.libraryId];
    if (!self) {
      return {
        ok: false,
        status: 404,
        error: 'Your account was not found.',
        warning: {
          code: 'SELF_FOLLOW_BLOCKED',
          title: 'Account required',
          message: 'Sign in with your Library ID before following rivals.',
          rule: 'Authenticated Social Actions',
          severity: 'blocked',
        },
      };
    }

    if (self.libraryId === targetLibraryId) {
      const warning: FairPlayWarning = {
        code: 'SELF_FOLLOW_BLOCKED',
        title: 'Cannot follow yourself',
        message: 'Pick another explorer on the leaderboard to follow as a rival.',
        rule: 'No Self-Follow Rule',
        severity: 'blocked',
      };
      return { ok: false, status: 400, error: warning.message, warning };
    }

    const target = this.data.members[targetLibraryId];
    if (!target) {
      return {
        ok: false,
        status: 404,
        error: 'Explorer not found on the leaderboard.',
        warning: {
          code: 'SELF_FOLLOW_BLOCKED',
          title: 'Explorer not found',
          message: 'This Library ID is no longer on the active leaderboard.',
          rule: 'Valid Target Check',
          severity: 'blocked',
        },
      };
    }

    const isAlready = self.followingIds.includes(targetLibraryId);
    if (isAlready) {
      self.followingIds = self.followingIds.filter((id) => id !== targetLibraryId);
    } else {
      if (self.followingIds.length >= MAX_FOLLOWING_RIVALS) {
        const warning: FairPlayWarning = {
          code: 'FOLLOW_LIMIT_REACHED',
          title: 'Rival limit reached',
          message: `You can follow up to ${MAX_FOLLOWING_RIVALS} rivals at a time. Unfollow someone first to add a new rival.`,
          rule: `Max ${MAX_FOLLOWING_RIVALS} followed rivals`,
          severity: 'warning',
        };
        return { ok: false, status: 400, error: warning.message, warning };
      }
      self.followingIds = [...self.followingIds, targetLibraryId];
    }

    self.updatedAt = new Date().toISOString();
    this.saveToDisk();
    const counts = buildFollowerCounts(this.data.members);
    return {
      ok: true,
      following: !isAlready,
      followingIds: [...self.followingIds],
      followingCount: self.followingIds.length,
      followersCount: counts.get(targetLibraryId) ?? 0,
    };
  }

  public getSocialProfile(selfMember: StoredLeaderboardMember): {
    member: PublicLeaderboardMember;
    following: PublicLeaderboardMember[];
    followersCount: number;
    growthHistory: GrowthSnapshot[];
    fairPlayFlags: FairPlayFlagRecord[];
  } | null {
    this.syncIfChanged();
    const self = this.data.members[selfMember.libraryId];
    if (!self) return null;
    const list = this.listPublic(self.libraryId);
    const pubSelf = list.find((m) => m.libraryId === self.libraryId);
    if (!pubSelf) return null;
    const followingSet = new Set(self.followingIds);
    const following = list.filter((m) => followingSet.has(m.libraryId));
    return {
      member: pubSelf,
      following,
      followersCount: pubSelf.followersCount,
      growthHistory: [...self.growthHistory],
      fairPlayFlags: [...(self.fairPlayFlags ?? [])],
    };
  }

  public getCompareData(
    selfMember: StoredLeaderboardMember,
    targetLibraryId: string,
  ):
    | { ok: true; self: PublicLeaderboardMember; rival: PublicLeaderboardMember; comparison: CompareSummary }
    | { ok: false; status: number; error: string } {
    this.syncIfChanged();
    const list = this.listPublic(selfMember.libraryId);
    const pubSelf = list.find((m) => m.libraryId === selfMember.libraryId);
    const pubRival = list.find((m) => m.libraryId === targetLibraryId);
    if (!pubSelf) return { ok: false, status: 401, error: 'Sign in first to compare stats.' };
    if (!pubRival) return { ok: false, status: 404, error: 'Explorer not found.' };
    return {
      ok: true,
      self: pubSelf,
      rival: pubRival,
      comparison: computeCompareSummary(pubSelf, pubRival),
    };
  }

  public getRelationshipIds(targetLibraryId: string): {
    followerIds: string[];
    followingIds: string[];
  } | null {
    this.syncIfChanged();
    const target = this.data.members[targetLibraryId];
    if (!target) return null;
    const followerIds: string[] = [];
    for (const m of Object.values(this.data.members)) {
      if (m.libraryId !== targetLibraryId && m.followingIds.includes(targetLibraryId)) {
        followerIds.push(m.libraryId);
      }
    }
    return {
      followerIds,
      followingIds: [...target.followingIds],
    };
  }

  public deleteMember(libraryId: string): boolean {
    this.syncIfChanged();
    if (!this.data.members[libraryId]) return false;
    delete this.data.members[libraryId];
    for (const m of Object.values(this.data.members)) {
      if (m.followingIds.includes(libraryId)) {
        m.followingIds = m.followingIds.filter((id) => id !== libraryId);
      }
    }
    this.saveToDisk();
    return true;
  }

  public listPublic(selfLibraryId?: string | null): PublicLeaderboardMember[] {
    this.syncIfChanged();
    this.maybeAutoRolloverSeason();
    const dynamic = this.computeCurrentThresholds();
    const followerCounts = buildFollowerCounts(this.data.members);
    const selfMember = selfLibraryId ? this.data.members[selfLibraryId] ?? null : null;
    const sorted = Object.values(this.data.members).sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
      return a.createdAt.localeCompare(b.createdAt);
    });
    return sorted.map((m, idx) => toPublicMember(m, idx + 1, dynamic, followerCounts, selfMember));
  }

  public listAdminAccounts(): AdminMemberSummary[] {
    this.syncIfChanged();
    this.maybeAutoRolloverSeason();
    const dynamic = this.computeCurrentThresholds();
    const followerCounts = buildFollowerCounts(this.data.members);
    const sorted = Object.values(this.data.members).sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      return (b.lastLoginAt || b.updatedAt).localeCompare(a.lastLoginAt || a.updatedAt);
    });
    return sorted.map((m, idx) => ({
      ...toPublicMember(m, idx + 1, dynamic, followerCounts, null),
      hasPassword: Boolean(m.passwordHash && m.passwordSalt),
      activeSessionsCount: m.sessionTokenHashes.length,
      createdAt: m.createdAt,
      lastLoginAt: m.lastLoginAt || m.updatedAt,
      fairPlayFlags: [...(m.fairPlayFlags ?? [])],
    }));
  }

  public getStatsSummary(): {
    totalMembers: number;
    totalXp: number;
    totalFairPlayFlags: number;
    champion: { libraryId: string; name: string; xp: number; batchTitle: string } | null;
    batchCounts: Record<BatchId, number>;
    dynamicThresholds: DynamicBatchThresholds;
    season: SeasonRecord;
    pastSeasons: ArchivedSeason[];
  } {
    this.syncIfChanged();
    this.maybeAutoRolloverSeason();
    const dynamicThresholds = this.computeCurrentThresholds();
    const list = this.listPublic();
    const batchCounts: Record<BatchId, number> = {
      batch_1: 0,
      batch_2: 0,
      batch_3: 0,
      batch_4: 0,
      batch_5: 0,
      batch_6: 0,
      batch_7: 0,
      learner: 0,
    };
    let totalXp = 0;
    let totalFairPlayFlags = 0;
    for (const m of list) {
      totalXp += m.xp;
      totalFairPlayFlags += m.fairPlayWarningCount;
      batchCounts[m.batchId] = (batchCounts[m.batchId] ?? 0) + 1;
    }
    const top = list[0] ?? null;
    return {
      totalMembers: list.length,
      totalXp,
      totalFairPlayFlags,
      champion: top
        ? { libraryId: top.libraryId, name: top.name, xp: top.xp, batchTitle: top.batchTitle }
        : null,
      batchCounts,
      dynamicThresholds,
      season: this.data.season,
      pastSeasons: this.data.pastSeasons,
    };
  }
}
