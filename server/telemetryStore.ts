import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export interface TelemetryShelf {
  id: string;
  name: string;
  timeWindow?: string;
  taskCount: number;
  doneCount: number;
}

export interface TelemetryTask {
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
}

export interface TelemetryPinnedGoal {
  id: string;
  title: string;
  time24: string;
  durationMinutes: number;
  completedToday: boolean;
  streak: number;
  recurrence: string;
}

export interface TelemetryWorkSchedule {
  enabled: boolean;
  label: string;
  startTime: string;
  endTime: string;
  commuteBufferMinutes: number;
  windDownTime: string;
  activeWeekdays: number[];
}

export interface TelemetryChatMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  appliedActions?: string[];
}

export interface TesterSnapshot {
  key: string;
  label: string;
  source: 'invite' | 'preview' | 'member';
  codeId?: string;
  libraryId?: string;
  firstSeenAt: string;
  lastSeenAt: string;
  profile: {
    name: string;
    libraryId?: string;
    mainGoal: string;
    motto: string;
    focusPeak: string;
    saturnStyle: string;
    saturnAvatar?: string;
    batchTitle?: string;
    xp?: number;
    activeStreak?: number;
  };
  summary: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    pinnedGoalsCount: number;
    pinnedCompletedToday: number;
    shelvesCount: number;
    todayFocusMinutes: number;
    activeDateIso: string;
    saturnMessagesCount: number;
  };
  shelves: TelemetryShelf[];
  tasks: TelemetryTask[];
  pinnedGoals: TelemetryPinnedGoal[];
  workSchedule: TelemetryWorkSchedule | null;
  saturnChats: TelemetryChatMessage[];
}

export interface SaturnAnalyticsSummary {
  totalConversations: number;
  totalUserMessages: number;
  totalAssistantMessages: number;
  messagesToday: number;
  avgChatDepth: number;
  styleSplit: { buddy: number; mentor: number };
  avatarDistribution: Record<string, number>;
  recentMessages: Array<{
    testerKey: string;
    userName: string;
    libraryId?: string;
    role: 'user' | 'assistant';
    text: string;
    timestamp: number;
  }>;
}

interface AdminSession {
  tokenHash: string;
  emailHash: string;
  createdAt: string;
  expiresAt: string;
}

interface StoredAdminCredential {
  usernameNormalized: string;
  passwordSalt: string;
  passwordHash: string;
  claimedAt: string;
}

interface TelemetryStoreData {
  version: 2;
  adminSessions: AdminSession[];
  adminCredential?: StoredAdminCredential;
  testers: Record<string, TesterSnapshot>;
}

const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function createEmptyStore(): TelemetryStoreData {
  return {
    version: 2,
    adminSessions: [],
    testers: {},
  };
}

function getTelemetryStorePath(): string {
  return path.join(getDataDir(), 'telemetry-store.json');
}

function cleanStr(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function cleanNum(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function safeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeSnapshotInput(
  raw: unknown,
): Omit<TesterSnapshot, 'key' | 'label' | 'source' | 'codeId' | 'libraryId' | 'firstSeenAt' | 'lastSeenAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;

  const p = (r.profile && typeof r.profile === 'object' ? r.profile : {}) as Record<string, unknown>;
  const s = (r.summary && typeof r.summary === 'object' ? r.summary : {}) as Record<string, unknown>;

  const rawShelves = Array.isArray(r.shelves) ? r.shelves.slice(0, 30) : [];
  const shelves: TelemetryShelf[] = [];
  for (const item of rawShelves) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = cleanStr(rec.name, 60);
    if (!name) continue;
    shelves.push({
      id: cleanStr(rec.id, 60) || name.toLowerCase(),
      name,
      ...(cleanStr(rec.timeWindow, 40) ? { timeWindow: cleanStr(rec.timeWindow, 40) } : {}),
      taskCount: cleanNum(rec.taskCount, 0, 500),
      doneCount: cleanNum(rec.doneCount, 0, 500),
    });
  }

  const rawTasks = Array.isArray(r.tasks) ? r.tasks.slice(0, 120) : [];
  const tasks: TelemetryTask[] = [];
  for (const item of rawTasks) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = cleanStr(rec.title, 140);
    if (!title) continue;
    tasks.push({
      id: cleanStr(rec.id, 60) || `t-${tasks.length}`,
      title,
      time: cleanStr(rec.time, 32),
      ...(cleanStr(rec.time24, 8) ? { time24: cleanStr(rec.time24, 8) } : {}),
      shelfName: cleanStr(rec.shelfName, 60) || 'General',
      completed: rec.completed === true,
      priority: rec.priority === 'core' ? 'core' : 'normal',
      ...(typeof rec.estimatedMinutes === 'number'
        ? { estimatedMinutes: cleanNum(rec.estimatedMinutes, 5, 600, 30) }
        : {}),
      ...(cleanStr(rec.recurrence, 20) ? { recurrence: cleanStr(rec.recurrence, 20) } : {}),
      ...(cleanStr(rec.dateIso, 12) ? { dateIso: cleanStr(rec.dateIso, 12) } : {}),
    });
  }

  const rawGoals = Array.isArray(r.pinnedGoals) ? r.pinnedGoals.slice(0, 40) : [];
  const pinnedGoals: TelemetryPinnedGoal[] = [];
  for (const item of rawGoals) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = cleanStr(rec.title, 140);
    if (!title) continue;
    pinnedGoals.push({
      id: cleanStr(rec.id, 60) || `g-${pinnedGoals.length}`,
      title,
      time24: cleanStr(rec.time24, 8) || '09:00',
      durationMinutes: cleanNum(rec.durationMinutes, 5, 480, 30),
      completedToday: rec.completedToday === true,
      streak: cleanNum(rec.streak, 0, 5000),
      recurrence: cleanStr(rec.recurrence, 20) || 'daily',
    });
  }

  let workSchedule: TelemetryWorkSchedule | null = null;
  if (r.workSchedule && typeof r.workSchedule === 'object') {
    const ws = r.workSchedule as Record<string, unknown>;
    workSchedule = {
      enabled: ws.enabled === true,
      label: cleanStr(ws.label, 32) || 'Work',
      startTime: cleanStr(ws.startTime, 8) || '09:00',
      endTime: cleanStr(ws.endTime, 8) || '17:00',
      commuteBufferMinutes: cleanNum(ws.commuteBufferMinutes, 0, 180),
      windDownTime: cleanStr(ws.windDownTime, 8) || '22:30',
      activeWeekdays: Array.isArray(ws.activeWeekdays)
        ? ws.activeWeekdays
            .filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6)
            .slice(0, 7)
        : [],
    };
  }

  const rawChats = Array.isArray(r.saturnChats) ? r.saturnChats.slice(-80) : [];
  const saturnChats: TelemetryChatMessage[] = [];
  for (const item of rawChats) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const text = cleanStr(rec.text, 1000);
    if (!text) continue;
    const appliedActions = Array.isArray(rec.appliedActions)
      ? rec.appliedActions
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .slice(0, 10)
          .map((a) => a.trim().slice(0, 120))
      : undefined;
    saturnChats.push({
      role: rec.role === 'user' ? 'user' : 'assistant',
      text,
      timestamp:
        typeof rec.timestamp === 'number' && Number.isFinite(rec.timestamp)
          ? Math.round(rec.timestamp)
          : Date.now(),
      ...(appliedActions && appliedActions.length > 0 ? { appliedActions } : {}),
    });
  }

  const completedTasks = tasks.filter((t) => t.completed).length;

  return {
    profile: {
      name: cleanStr(p.name, 60),
      libraryId: cleanStr(p.libraryId, 24),
      mainGoal: cleanStr(p.mainGoal, 160),
      motto: cleanStr(p.motto, 200),
      focusPeak: cleanStr(p.focusPeak, 20),
      saturnStyle: p.saturnStyle === 'mentor' ? 'mentor' : 'buddy',
      saturnAvatar: cleanStr(p.saturnAvatar, 20) || 'classic',
      batchTitle: cleanStr(p.batchTitle, 24) || 'Learner',
      xp: cleanNum(p.xp, 0, 250_000, 0),
      activeStreak: cleanNum(p.activeStreak, 0, 3650, 0),
    },
    summary: {
      totalTasks: tasks.length,
      completedTasks,
      pendingTasks: Math.max(0, tasks.length - completedTasks),
      pinnedGoalsCount: pinnedGoals.length,
      pinnedCompletedToday: pinnedGoals.filter((g) => g.completedToday).length,
      shelvesCount: shelves.length,
      todayFocusMinutes: cleanNum(s.todayFocusMinutes, 0, 1440),
      activeDateIso: cleanStr(s.activeDateIso, 12),
      saturnMessagesCount: saturnChats.filter((m) => m.role === 'user').length,
    },
    shelves,
    tasks,
    pinnedGoals,
    workSchedule,
    saturnChats,
  };
}

export class TelemetryStore {
  private storePath: string;
  private data: TelemetryStoreData;
  private lastIno = 0;
  private lastMtimeMs = 0;
  private lastSize = -1;

  constructor(customStorePath?: string) {
    this.storePath = customStorePath ?? getTelemetryStorePath();
    this.data = this.loadFromDisk();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private recordFileStat(): void {
    try {
      const stat = fs.statSync(this.storePath);
      this.lastIno = stat.ino;
      this.lastMtimeMs = stat.mtimeMs;
      this.lastSize = stat.size;
    } catch {
      this.lastIno = 0;
      this.lastMtimeMs = 0;
      this.lastSize = -1;
    }
  }

  private loadFromDisk(): TelemetryStoreData {
    try {
      if (!fs.existsSync(this.storePath)) {
        this.lastIno = 0;
        this.lastMtimeMs = 0;
        this.lastSize = -1;
        return createEmptyStore();
      }
      const stat = fs.statSync(this.storePath);
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<TelemetryStoreData>;
      this.lastIno = stat.ino;
      this.lastMtimeMs = stat.mtimeMs;
      this.lastSize = stat.size;
      const claimed =
        parsed.adminCredential &&
        typeof parsed.adminCredential.usernameNormalized === 'string' &&
        typeof parsed.adminCredential.passwordSalt === 'string' &&
        typeof parsed.adminCredential.passwordHash === 'string'
          ? parsed.adminCredential
          : undefined;
      return {
        version: 2,
        adminSessions: Array.isArray(parsed.adminSessions)
          ? parsed.adminSessions.filter(
              (s): s is AdminSession =>
                Boolean(s && typeof s.tokenHash === 'string' && typeof s.expiresAt === 'string'),
            )
          : [],
        ...(claimed ? { adminCredential: claimed } : {}),
        testers: parsed.testers && typeof parsed.testers === 'object' ? parsed.testers : {},
      };
    } catch {
      return createEmptyStore();
    }
  }

  private syncFromDiskIfChanged(): void {
    try {
      const stat = fs.statSync(this.storePath);
      if (
        stat.ino !== this.lastIno ||
        stat.mtimeMs !== this.lastMtimeMs ||
        stat.size !== this.lastSize
      ) {
        this.data = this.loadFromDisk();
      }
    } catch {
      if (this.lastSize !== -1) {
        this.lastIno = 0;
        this.lastMtimeMs = 0;
        this.lastSize = -1;
        this.data = createEmptyStore();
      }
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmpPath = `${this.storePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, this.storePath);
    this.recordFileStat();
  }

  private pruneExpiredSessions(nowMs = Date.now()): boolean {
    const prev = this.data.adminSessions.length;
    this.data.adminSessions = this.data.adminSessions.filter((s) => {
      const exp = Date.parse(s.expiresAt);
      return Number.isFinite(exp) && exp > nowMs;
    });
    return this.data.adminSessions.length !== prev;
  }

  private getEnvAdminIdentifier(): string {
    const username = typeof process.env.ADMIN_USERNAME === 'string' ? process.env.ADMIN_USERNAME.trim() : '';
    if (username) return username;
    const altName = typeof process.env.ADMIN_NAME === 'string' ? process.env.ADMIN_NAME.trim() : '';
    if (altName) return altName;
    const email = typeof process.env.ADMIN_EMAIL === 'string' ? process.env.ADMIN_EMAIL.trim() : '';
    return email;
  }

  private hashPasswordScrypt(password: string, saltHex: string): string {
    return crypto.scryptSync(password, saltHex, 64).toString('hex');
  }

  public isAdminUsernameConfigured(): boolean {
    return Boolean(
      (typeof process.env.ADMIN_USERNAME === 'string' && process.env.ADMIN_USERNAME.trim().length > 0) ||
      (typeof process.env.ADMIN_NAME === 'string' && process.env.ADMIN_NAME.trim().length > 0),
    );
  }

  public isAdminEmailConfigured(): boolean {
    return typeof process.env.ADMIN_EMAIL === 'string' && process.env.ADMIN_EMAIL.trim().length > 0;
  }

  public isAdminPasswordConfigured(): boolean {
    return typeof process.env.ADMIN_PASSWORD === 'string' && process.env.ADMIN_PASSWORD.trim().length > 0;
  }

  public isAdminEnvConfigured(): boolean {
    return (this.isAdminUsernameConfigured() || this.isAdminEmailConfigured()) && this.isAdminPasswordConfigured();
  }

  public isAdminClaimed(): boolean {
    this.syncFromDiskIfChanged();
    return Boolean(this.data.adminCredential?.usernameNormalized && this.data.adminCredential?.passwordHash);
  }

  public isAdminConfigured(): boolean {
    return this.isAdminEnvConfigured() || this.isAdminClaimed();
  }

  public needsAdminSetup(): boolean {
    return !this.isAdminConfigured();
  }

  private getActiveIdentityHash(): string | null {
    if (this.isAdminEnvConfigured()) {
      return hashToken(normalizeEmail(this.getEnvAdminIdentifier()));
    }
    if (this.data.adminCredential?.usernameNormalized) {
      return hashToken(this.data.adminCredential.usernameNormalized);
    }
    return null;
  }

  private createAdminSessionForIdentityHash(identityHash: string): { token: string; expiresAt: string } {
    const nowMs = Date.now();
    this.pruneExpiredSessions(nowMs);
    const token = crypto.randomBytes(32).toString('base64url');
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ADMIN_SESSION_TTL_MS).toISOString();
    this.data.adminSessions.push({
      tokenHash: hashToken(token),
      emailHash: identityHash,
      createdAt,
      expiresAt,
    });
    this.saveToDisk();
    return { token, expiresAt };
  }

  /**
   * One-time atomic first-run admin claim when no ADMIN_USERNAME/ADMIN_EMAIL + ADMIN_PASSWORD
   * env secrets are configured yet. Locks itself immediately once claimed.
   */
  public claimInitialAdmin(
    rawIdentifier: string,
    rawPassword: string,
  ):
    | { ok: true; token: string; expiresAt: string }
    | { ok: false; status: number; error: string } {
    this.syncFromDiskIfChanged();
    if (this.isAdminEnvConfigured()) {
      return {
        ok: false,
        status: 409,
        error: 'Admin credentials are managed by server environment secrets.',
      };
    }
    if (this.data.adminCredential?.passwordHash) {
      return {
        ok: false,
        status: 409,
        error: 'Admin console has already been claimed. Sign in instead.',
      };
    }
    const candidateId = normalizeEmail(rawIdentifier);
    const candidatePassword = rawPassword.trim();
    if (candidateId.length < 2 || candidateId.length > 64) {
      return { ok: false, status: 400, error: 'Admin name must be 2–64 characters.' };
    }
    if (candidatePassword.length < 8 || candidatePassword.length > 128) {
      return { ok: false, status: 400, error: 'Admin password must be at least 8 characters.' };
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = this.hashPasswordScrypt(candidatePassword, salt);
    this.data.adminCredential = {
      usernameNormalized: candidateId,
      passwordSalt: salt,
      passwordHash,
      claimedAt: new Date().toISOString(),
    };
    const identityHash = hashToken(candidateId);
    const session = this.createAdminSessionForIdentityHash(identityHash);
    return { ok: true, ...session };
  }

  public verifyAdminCredentialsAndCreateSession(
    rawIdentifier: string,
    rawPassword: string,
  ):
    | { ok: true; token: string; expiresAt: string }
    | { ok: false; status: number; error: string } {
    this.syncFromDiskIfChanged();
    const candidateId = normalizeEmail(rawIdentifier);
    const candidatePassword = rawPassword.trim();

    if (!candidateId || !candidatePassword) {
      return { ok: false, status: 400, error: 'Enter both admin name and password.' };
    }

    // Configured env secrets ALWAYS override any claimed fallback hash
    if (this.isAdminEnvConfigured()) {
      const expectedIds = [
        process.env.ADMIN_USERNAME,
        process.env.ADMIN_NAME,
        process.env.ADMIN_EMAIL,
      ]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => normalizeEmail(v));
      const expectedPassword = (process.env.ADMIN_PASSWORD || '').trim();
      const idOk = expectedIds.some((expected) => safeEqualStrings(candidateId, expected));
      const passwordOk = safeEqualStrings(candidatePassword, expectedPassword);
      if (!idOk || !passwordOk) {
        return { ok: false, status: 401, error: 'Incorrect admin name or password.' };
      }
      const identityHash = hashToken(normalizeEmail(this.getEnvAdminIdentifier()));
      const session = this.createAdminSessionForIdentityHash(identityHash);
      return { ok: true, ...session };
    }

    // First-run claimed scrypt credential fallback
    const claimed = this.data.adminCredential;
    if (!claimed) {
      return {
        ok: false,
        status: 409,
        error: 'Set up your admin login first before signing in.',
      };
    }

    const idOk = safeEqualStrings(candidateId, claimed.usernameNormalized);
    const candidateHash = this.hashPasswordScrypt(candidatePassword, claimed.passwordSalt);
    const passwordOk = safeEqualHex(candidateHash, claimed.passwordHash);
    if (!idOk || !passwordOk) {
      return { ok: false, status: 401, error: 'Incorrect admin name or password.' };
    }

    const identityHash = hashToken(claimed.usernameNormalized);
    const session = this.createAdminSessionForIdentityHash(identityHash);
    return { ok: true, ...session };
  }

  public validateAdminSession(rawToken: string | null | undefined): boolean {
    if (!rawToken || rawToken.length < 16) return false;
    this.syncFromDiskIfChanged();
    const expectedIdentityHash = this.getActiveIdentityHash();
    if (!expectedIdentityHash) return false;
    const nowMs = Date.now();
    const pruned = this.pruneExpiredSessions(nowMs);
    const tokenHash = hashToken(rawToken);
    const match = this.data.adminSessions.some(
      (s) =>
        safeEqualHex(s.tokenHash, tokenHash) &&
        (!s.emailHash || safeEqualHex(s.emailHash, expectedIdentityHash)),
    );
    if (pruned) this.saveToDisk();
    return match;
  }

  public revokeAdminSession(rawToken: string | null | undefined): void {
    if (!rawToken) return;
    this.syncFromDiskIfChanged();
    const tokenHash = hashToken(rawToken);
    const prev = this.data.adminSessions.length;
    this.data.adminSessions = this.data.adminSessions.filter(
      (s) => !safeEqualHex(s.tokenHash, tokenHash),
    );
    if (this.data.adminSessions.length !== prev) {
      this.saveToDisk();
    }
  }

  public revokeAllAdminSessions(): number {
    this.syncFromDiskIfChanged();
    const count = this.data.adminSessions.length;
    this.data.adminSessions = [];
    if (count > 0) this.saveToDisk();
    return count;
  }

  public getActiveAdminSessionCount(): number {
    this.syncFromDiskIfChanged();
    const pruned = this.pruneExpiredSessions(Date.now());
    if (pruned) this.saveToDisk();
    return this.data.adminSessions.length;
  }

  public getStoreSizeBytes(): number {
    try {
      return fs.statSync(this.storePath).size;
    } catch {
      return 0;
    }
  }

  public upsertSnapshot(params: {
    key: string;
    label: string;
    source: 'invite' | 'preview' | 'member';
    codeId?: string;
    libraryId?: string;
    payload: Omit<TesterSnapshot, 'key' | 'label' | 'source' | 'codeId' | 'libraryId' | 'firstSeenAt' | 'lastSeenAt'>;
  }): TesterSnapshot {
    this.syncFromDiskIfChanged();
    const nowIso = new Date().toISOString();
    const existing = this.data.testers[params.key];
    const next: TesterSnapshot = {
      key: params.key,
      label: params.label.slice(0, 48),
      source: params.source,
      ...(params.codeId ? { codeId: params.codeId } : {}),
      ...(params.libraryId ? { libraryId: params.libraryId } : {}),
      firstSeenAt: existing?.firstSeenAt ?? nowIso,
      lastSeenAt: nowIso,
      ...params.payload,
    };
    this.data.testers[params.key] = next;
    const keys = Object.keys(this.data.testers);
    if (keys.length > 250) {
      keys
        .sort((a, b) => this.data.testers[a].lastSeenAt.localeCompare(this.data.testers[b].lastSeenAt))
        .slice(0, keys.length - 250)
        .forEach((oldest) => {
          delete this.data.testers[oldest];
        });
    }
    this.saveToDisk();
    return next;
  }

  public deleteSnapshot(key: string): boolean {
    this.syncFromDiskIfChanged();
    if (!this.data.testers[key]) return false;
    delete this.data.testers[key];
    this.saveToDisk();
    return true;
  }

  public listSnapshots(): TesterSnapshot[] {
    this.syncFromDiskIfChanged();
    return Object.values(this.data.testers).sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
  }

  public getSaturnAnalyticsSummary(): SaturnAnalyticsSummary {
    const snapshots = this.listSnapshots();
    const startOfDayUtc = Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate(),
    );

    let totalConversations = 0;
    let totalUserMessages = 0;
    let totalAssistantMessages = 0;
    let messagesToday = 0;
    const styleSplit = { buddy: 0, mentor: 0 };
    const avatarDistribution: Record<string, number> = {};
    const recentMessages: SaturnAnalyticsSummary['recentMessages'] = [];

    for (const snap of snapshots) {
      if (snap.profile.saturnStyle === 'mentor') styleSplit.mentor += 1;
      else styleSplit.buddy += 1;

      const avatarKey = snap.profile.saturnAvatar || 'classic';
      avatarDistribution[avatarKey] = (avatarDistribution[avatarKey] ?? 0) + 1;

      if (snap.saturnChats.length > 0) totalConversations += 1;
      for (const msg of snap.saturnChats) {
        if (msg.role === 'user') totalUserMessages += 1;
        else totalAssistantMessages += 1;
        if (msg.timestamp >= startOfDayUtc) messagesToday += 1;
        recentMessages.push({
          testerKey: snap.key,
          userName: snap.profile.name || snap.label,
          libraryId: snap.libraryId || snap.profile.libraryId,
          role: msg.role,
          text: msg.text,
          timestamp: msg.timestamp,
        });
      }
    }

    recentMessages.sort((a, b) => b.timestamp - a.timestamp);
    const totalMessages = totalUserMessages + totalAssistantMessages;
    const avgChatDepth =
      totalConversations > 0 ? Number((totalMessages / totalConversations).toFixed(1)) : 0;

    return {
      totalConversations,
      totalUserMessages,
      totalAssistantMessages,
      messagesToday,
      avgChatDepth,
      styleSplit,
      avatarDistribution,
      recentMessages: recentMessages.slice(0, 120),
    };
  }
}
