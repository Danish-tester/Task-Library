import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';
import {
  computeDynamicBatchThresholds,
  computeMonthlySeasonLabel,
  generateLibraryId,
  isValidLibraryId,
  normalizeUniqueName,
  resolveBatchForXp,
  sanitizeDisplayName,
  validatePasswordStrength,
  type ArchivedSeason,
  type BatchId,
  type DynamicBatchThresholds,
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
  tokenHash?: string; // legacy v1 field migration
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
}

export interface AdminMemberSummary extends PublicLeaderboardMember {
  hasPassword: boolean;
  activeSessionsCount: number;
  createdAt: string;
  lastLoginAt: string;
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
  return {
    ...raw,
    allTimeXp: typeof raw.allTimeXp === 'number' && Number.isFinite(raw.allTimeXp) ? Math.max(raw.allTimeXp, raw.xp) : raw.xp,
    sessionTokenHashes: hashes.slice(-MAX_SESSIONS_PER_MEMBER),
    lastLoginAt: raw.lastLoginAt || raw.updatedAt || raw.createdAt,
  };
}

function toPublicMember(
  m: StoredLeaderboardMember,
  rank: number,
  dynamic: DynamicBatchThresholds,
  selfLibraryId?: string | null,
): PublicLeaderboardMember {
  const batch = resolveBatchForXp(m.xp, dynamic);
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
    ...(selfLibraryId && selfLibraryId === m.libraryId ? { isSelf: true } : {}),
  };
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

    // Reset current season XP while preserving permanent allTimeXp and user accounts/photos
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
        error: `The name "${name}" is already claimed on The Library. Choose a unique name.`,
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
      createdAt: nowIso,
      updatedAt: nowIso,
      lastLoginAt: nowIso,
    };

    this.data.members[libraryId] = record;
    this.saveToDisk();
    const list = this.listPublic(libraryId);
    const dynamic = this.computeCurrentThresholds();
    const publicSelf =
      list.find((m) => m.libraryId === libraryId) ??
      toPublicMember(record, list.length, dynamic, libraryId);
    return { ok: true, member: publicSelf, token };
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
    const candidateHash = hashPasswordScrypt(trimmedPw, target.passwordSalt);
    if (!safeEqualHex(candidateHash, target.passwordHash)) {
      return { ok: false, status: 401, error: 'Incorrect name/ID or password.' };
    }

    const token = crypto.randomBytes(32).toString('base64url');
    target.sessionTokenHashes = [...target.sessionTokenHashes, hashToken(token)].slice(
      -MAX_SESSIONS_PER_MEMBER,
    );
    target.lastLoginAt = new Date().toISOString();
    this.saveToDisk();

    const list = this.listPublic(target.libraryId);
    const dynamic = this.computeCurrentThresholds();
    const publicSelf =
      list.find((m) => m.libraryId === target.libraryId) ??
      toPublicMember(target, 1, dynamic, target.libraryId);
    return { ok: true, member: publicSelf, token };
  }

  public changePassword(
    member: StoredLeaderboardMember,
    currentPassword: string,
    newPassword: string,
  ): { ok: true } | { ok: false; status: number; error: string } {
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
    target.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return { ok: true };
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
        error: `The name "${name}" is already claimed on The Library. Choose a unique name.`,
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
    const dynamic = this.computeCurrentThresholds();
    const publicSelf =
      ranked.find((m) => m.libraryId === libraryId) ??
      toPublicMember(record, ranked.length, dynamic, libraryId);
    return { ok: true, member: publicSelf, token };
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
  ): { ok: true; member: PublicLeaderboardMember } | { ok: false; status: number; code?: string; error: string } {
    this.syncIfChanged();
    const target = this.data.members[member.libraryId];
    if (!target) {
      return { ok: false, status: 404, error: 'Profile not found.' };
    }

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
        return {
          ok: false,
          status: 409,
          code: 'NAME_TAKEN',
          error: `The name "${nextName}" is already taken. Please pick another unique name.`,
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
          return {
            ok: false,
            status: 400,
            error: 'Winning moment image must be a valid JPG, PNG, or WebP under 160 KB.',
          };
        }
        target.winningMomentImage = validated;
      }
    }

    if (patch.xp !== undefined) {
      target.xp = cleanInt(patch.xp, 0, 120_000);
      target.allTimeXp = Math.max(target.allTimeXp || 0, target.xp);
    }
    if (patch.tasksCompleted !== undefined) target.tasksCompleted = cleanInt(patch.tasksCompleted, 0, 20_000);
    if (patch.focusMinutes !== undefined) target.focusMinutes = cleanInt(patch.focusMinutes, 0, 100_000);
    if (patch.activeStreak !== undefined) target.activeStreak = cleanInt(patch.activeStreak, 0, 3650);

    const dynamic = this.computeCurrentThresholds();
    const batch = resolveBatchForXp(target.xp, dynamic);
    target.batchId = batch.id;
    target.batchRoman = batch.roman;
    target.batchTitle = batch.title;
    target.updatedAt = new Date().toISOString();

    this.saveToDisk();
    const list = this.listPublic(target.libraryId);
    const updated =
      list.find((m) => m.libraryId === target.libraryId) ??
      toPublicMember(target, 1, dynamic, target.libraryId);
    return { ok: true, member: updated };
  }

  public deleteMember(libraryId: string): boolean {
    this.syncIfChanged();
    if (!this.data.members[libraryId]) return false;
    delete this.data.members[libraryId];
    this.saveToDisk();
    return true;
  }

  public listPublic(selfLibraryId?: string | null): PublicLeaderboardMember[] {
    this.syncIfChanged();
    this.maybeAutoRolloverSeason();
    const dynamic = this.computeCurrentThresholds();
    const sorted = Object.values(this.data.members).sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
      return a.createdAt.localeCompare(b.createdAt);
    });
    return sorted.map((m, idx) => toPublicMember(m, idx + 1, dynamic, selfLibraryId));
  }

  public listAdminAccounts(): AdminMemberSummary[] {
    this.syncIfChanged();
    this.maybeAutoRolloverSeason();
    const dynamic = this.computeCurrentThresholds();
    const sorted = Object.values(this.data.members).sort((a, b) => {
      if (b.xp !== a.xp) return b.xp - a.xp;
      return (b.lastLoginAt || b.updatedAt).localeCompare(a.lastLoginAt || a.updatedAt);
    });
    return sorted.map((m, idx) => ({
      ...toPublicMember(m, idx + 1, dynamic),
      hasPassword: Boolean(m.passwordHash && m.passwordSalt),
      activeSessionsCount: m.sessionTokenHashes.length,
      createdAt: m.createdAt,
      lastLoginAt: m.lastLoginAt || m.updatedAt,
    }));
  }

  public getStatsSummary(): {
    totalMembers: number;
    totalXp: number;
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
    for (const m of list) {
      totalXp += m.xp;
      batchCounts[m.batchId] = (batchCounts[m.batchId] ?? 0) + 1;
    }
    const top = list[0] ?? null;
    return {
      totalMembers: list.length,
      totalXp,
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
