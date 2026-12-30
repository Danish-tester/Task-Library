import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface LimitConfig {
  requireInviteCode: boolean;
  perMinText: number;
  perDayText: number;
  perMinVoice: number;
  perDayVoice: number;
  globalDayText: number;
  globalDayVoice: number;
  sessionTtlHours: number;
}

export interface DayUsage {
  text: number;
  voice: number;
}

export interface InviteCodeRecord {
  id: string;
  label: string;
  salt: string;
  hash: string;
  revoked: boolean;
  createdAt: string;
  revokedAt?: string;
  lastUsedAt?: string;
  totalText: number;
  totalVoice: number;
  usageByDay: Record<string, DayUsage>;
}

export interface SessionRecord {
  tokenHash: string;
  codeId: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string;
}

export interface AccessStoreData {
  version: 1;
  codes: InviteCodeRecord[];
  sessions: SessionRecord[];
  globalByDay: Record<string, DayUsage>;
  minuteBuckets: Record<string, { count: number; resetAt: number }>;
}

export interface QuotaCheckResult {
  allowed: boolean;
  status: 200 | 429;
  retryAfterSec?: number;
  code?: 'RATE_LIMIT_MIN' | 'RATE_LIMIT_DAY' | 'GLOBAL_DAILY_CAP';
  message?: string;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 100_000): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

export function getLimitConfig(): LimitConfig {
  return {
    requireInviteCode: String(process.env.REQUIRE_INVITE_CODE || '').toLowerCase() === 'true',
    perMinText: parsePositiveInt(process.env.LIMIT_PER_MIN_TEXT, 5, 1, 120),
    perDayText: parsePositiveInt(process.env.LIMIT_PER_DAY_TEXT, 30, 1, 5000),
    perMinVoice: parsePositiveInt(process.env.LIMIT_PER_MIN_VOICE, 3, 1, 60),
    perDayVoice: parsePositiveInt(process.env.LIMIT_PER_DAY_VOICE, 10, 1, 1000),
    globalDayText: parsePositiveInt(process.env.LIMIT_GLOBAL_DAY_TEXT, 200, 1, 50_000),
    globalDayVoice: parsePositiveInt(process.env.LIMIT_GLOBAL_DAY_VOICE, 60, 1, 10_000),
    sessionTtlHours: parsePositiveInt(process.env.SESSION_TTL_HOURS, 168, 1, 720),
  };
}

let resolvedDataDirCache: string | null = null;

function isWritableDir(candidate: string): boolean {
  try {
    fs.mkdirSync(candidate, { recursive: true, mode: 0o700 });
    fs.accessSync(candidate, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export function getDataDir(): string {
  if (resolvedDataDirCache) return resolvedDataDirCache;
  const candidates = [
    process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : null,
    path.resolve(process.cwd(), 'data'),
    path.join(os.tmpdir(), 'task-library-data'),
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    if (isWritableDir(candidate)) {
      if (process.env.DATA_DIR && candidate !== path.resolve(process.env.DATA_DIR)) {
        console.warn(
          `[storage] DATA_DIR (${process.env.DATA_DIR}) is not writable; falling back to ${candidate}`,
        );
      }
      resolvedDataDirCache = candidate;
      return candidate;
    }
  }

  // Last resort return (caller will surface filesystem error if even tmpdir fails)
  const fallback = candidates[candidates.length - 1] ?? path.resolve(process.cwd(), 'data');
  resolvedDataDirCache = fallback;
  return fallback;
}

export function getStorePath(): string {
  return path.join(getDataDir(), 'access-store.json');
}

function getTodayUtcKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function normalizeCodeInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

function hashWithSalt(value: string, salt: string): string {
  return crypto
    .createHash('sha256')
    .update(`${salt}:${value}`)
    .digest('hex');
}

function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createEmptyStore(): AccessStoreData {
  return {
    version: 1,
    codes: [],
    sessions: [],
    globalByDay: {},
    minuteBuckets: {},
  };
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = (len: number) => {
    const bytes = crypto.randomBytes(len);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `LIB-${group(4)}-${group(4)}-${group(4)}`;
}

export class AccessStore {
  private storePath: string;
  private data: AccessStoreData;
  private lastIno = 0;
  private lastMtimeMs = 0;
  private lastSize = -1;

  constructor(customStorePath?: string) {
    this.storePath = customStorePath ?? getStorePath();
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

  private loadFromDisk(): AccessStoreData {
    try {
      if (!fs.existsSync(this.storePath)) {
        this.lastIno = 0;
        this.lastMtimeMs = 0;
        this.lastSize = -1;
        return createEmptyStore();
      }
      const stat = fs.statSync(this.storePath);
      const raw = fs.readFileSync(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<AccessStoreData>;
      this.lastIno = stat.ino;
      this.lastMtimeMs = stat.mtimeMs;
      this.lastSize = stat.size;
      return {
        version: 1,
        codes: Array.isArray(parsed.codes) ? parsed.codes : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        globalByDay: parsed.globalByDay && typeof parsed.globalByDay === 'object' ? parsed.globalByDay : {},
        minuteBuckets: parsed.minuteBuckets && typeof parsed.minuteBuckets === 'object' ? parsed.minuteBuckets : {},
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

  public reload(): void {
    this.data = this.loadFromDisk();
  }

  private pruneExpired(nowMs: number = Date.now()): boolean {
    let changed = false;
    const prevSessions = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => {
      const exp = Date.parse(s.expiresAt);
      return Number.isFinite(exp) && exp > nowMs;
    });
    if (this.data.sessions.length !== prevSessions) changed = true;

    for (const [key, bucket] of Object.entries(this.data.minuteBuckets)) {
      if (!bucket || bucket.resetAt <= nowMs) {
        delete this.data.minuteBuckets[key];
        changed = true;
      }
    }

    // Keep last 45 days of daily counters so file stays tiny
    const cutoffDate = new Date(nowMs - 45 * 86_400_000).toISOString().slice(0, 10);
    for (const dayKey of Object.keys(this.data.globalByDay)) {
      if (dayKey < cutoffDate) {
        delete this.data.globalByDay[dayKey];
        changed = true;
      }
    }
    for (const code of this.data.codes) {
      if (!code.usageByDay) continue;
      for (const dayKey of Object.keys(code.usageByDay)) {
        if (dayKey < cutoffDate) {
          delete code.usageByDay[dayKey];
          changed = true;
        }
      }
    }
    return changed;
  }

  public hasConfiguredCodes(): boolean {
    this.syncFromDiskIfChanged();
    return this.data.codes.length > 0;
  }

  public isAuthRequired(config: LimitConfig = getLimitConfig()): boolean {
    this.syncFromDiskIfChanged();
    return config.requireInviteCode || this.data.codes.length > 0;
  }

  public createInviteCode(label: string): { record: InviteCodeRecord; plaintextCode: string } {
    this.syncFromDiskIfChanged();
    const cleanLabel = label.trim().slice(0, 48) || `Tester ${this.data.codes.length + 1}`;
    const plaintextCode = generateInviteCode();
    const normalized = normalizeCodeInput(plaintextCode);
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashWithSalt(normalized, salt);
    const record: InviteCodeRecord = {
      id: `code_${crypto.randomBytes(6).toString('hex')}`,
      label: cleanLabel,
      salt,
      hash,
      revoked: false,
      createdAt: new Date().toISOString(),
      totalText: 0,
      totalVoice: 0,
      usageByDay: {},
    };
    this.data.codes.push(record);
    this.saveToDisk();
    return { record, plaintextCode };
  }

  public listInviteCodes(): Array<Omit<InviteCodeRecord, 'salt' | 'hash'>> {
    this.syncFromDiskIfChanged();
    return this.data.codes.map(({ salt: _s, hash: _h, ...safe }) => safe);
  }

  public revokeInviteCode(idOrLabel: string): InviteCodeRecord | null {
    this.syncFromDiskIfChanged();
    const needle = idOrLabel.trim().toLowerCase();
    const found = this.data.codes.find(
      (c) => c.id.toLowerCase() === needle || c.label.toLowerCase() === needle,
    );
    if (!found) return null;
    found.revoked = true;
    found.revokedAt = new Date().toISOString();
    this.data.sessions = this.data.sessions.filter((s) => s.codeId !== found.id);
    this.saveToDisk();
    return found;
  }

  public verifyInviteCodeAndCreateSession(
    rawCode: string,
    config: LimitConfig = getLimitConfig(),
  ): { ok: true; token: string; expiresAt: string; label: string; codeId: string } | { ok: false; reason: 'invalid' | 'revoked' } {
    this.syncFromDiskIfChanged();
    const normalized = normalizeCodeInput(rawCode);
    if (normalized.length < 6) {
      return { ok: false, reason: 'invalid' };
    }

    const nowMs = Date.now();
    this.pruneExpired(nowMs);

    let matched: InviteCodeRecord | null = null;
    for (const candidate of this.data.codes) {
      const candidateHash = hashWithSalt(normalized, candidate.salt);
      if (safeEqualHex(candidateHash, candidate.hash)) {
        matched = candidate;
        break;
      }
    }

    if (!matched) {
      return { ok: false, reason: 'invalid' };
    }
    if (matched.revoked) {
      return { ok: false, reason: 'revoked' };
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(token);
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + config.sessionTtlHours * 3_600_000).toISOString();

    this.data.sessions.push({
      tokenHash,
      codeId: matched.id,
      label: matched.label,
      createdAt,
      expiresAt,
      lastSeenAt: createdAt,
    });
    matched.lastUsedAt = createdAt;
    this.saveToDisk();

    return { ok: true, token, expiresAt, label: matched.label, codeId: matched.id };
  }

  public validateSession(rawToken: string | null | undefined): SessionRecord | null {
    if (!rawToken || rawToken.length < 16) return null;
    this.syncFromDiskIfChanged();
    const nowMs = Date.now();
    const changed = this.pruneExpired(nowMs);
    const tokenHash = hashSessionToken(rawToken);
    const session = this.data.sessions.find((s) => safeEqualHex(s.tokenHash, tokenHash));
    if (!session) {
      if (changed) this.saveToDisk();
      return null;
    }
    const code = this.data.codes.find((c) => c.id === session.codeId);
    if (!code || code.revoked) {
      this.data.sessions = this.data.sessions.filter((s) => s.codeId !== session.codeId);
      this.saveToDisk();
      return null;
    }
    session.lastSeenAt = new Date(nowMs).toISOString();
    if (changed) this.saveToDisk();
    return session;
  }

  public revokeSession(rawToken: string | null | undefined): void {
    if (!rawToken) return;
    this.syncFromDiskIfChanged();
    const tokenHash = hashSessionToken(rawToken);
    const prev = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => !safeEqualHex(s.tokenHash, tokenHash));
    if (this.data.sessions.length !== prev) {
      this.saveToDisk();
    }
  }

  public checkAndConsumeQuota(params: {
    subjectKey: string;
    codeId?: string;
    kind: 'text' | 'voice';
    config?: LimitConfig;
    now?: Date;
  }): QuotaCheckResult {
    this.syncFromDiskIfChanged();
    const config = params.config ?? getLimitConfig();
    const now = params.now ?? new Date();
    const nowMs = now.getTime();
    const dayKey = getTodayUtcKey(now);

    this.pruneExpired(nowMs);

    const minLimit = params.kind === 'voice' ? config.perMinVoice : config.perMinText;
    const dayLimit = params.kind === 'voice' ? config.perDayVoice : config.perDayText;
    const globalLimit = params.kind === 'voice' ? config.globalDayVoice : config.globalDayText;

    // 1. Global daily cap (protects total Gemini quota)
    const globalEntry = this.data.globalByDay[dayKey] ?? { text: 0, voice: 0 };
    const globalUsed = params.kind === 'voice' ? globalEntry.voice : globalEntry.text;
    if (globalUsed >= globalLimit) {
      return {
        allowed: false,
        status: 429,
        code: 'GLOBAL_DAILY_CAP',
        message:
          params.kind === 'voice'
            ? "Saturn's AI voice has rested for today. The browser voice and your planner still work."
            : "Saturn has reached today's shared limit. Please try again tomorrow — your shelves and timer still work.",
      };
    }

    // 2. Per-tester daily cap
    const codeRecord = params.codeId
      ? this.data.codes.find((c) => c.id === params.codeId)
      : undefined;
    if (codeRecord) {
      const codeDay = codeRecord.usageByDay[dayKey] ?? { text: 0, voice: 0 };
      const codeUsed = params.kind === 'voice' ? codeDay.voice : codeDay.text;
      if (codeUsed >= dayLimit) {
        return {
          allowed: false,
          status: 429,
          code: 'RATE_LIMIT_DAY',
          message:
            params.kind === 'voice'
              ? `You've used today's ${dayLimit} AI voice clips. Browser voice still works anytime.`
              : `You've reached your ${dayLimit} Saturn messages for today. Come back tomorrow — your planner still works offline too.`,
        };
      }
    }

    // 3. Per-tester per-minute cap (persisted across restarts)
    const bucketKey = `${params.kind}:${params.subjectKey}`;
    const bucket = this.data.minuteBuckets[bucketKey];
    if (bucket && bucket.resetAt > nowMs && bucket.count >= minLimit) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000));
      return {
        allowed: false,
        status: 429,
        retryAfterSec,
        code: 'RATE_LIMIT_MIN',
        message: `Saturn is catching a breath — please wait ${retryAfterSec}s and try again.`,
      };
    }

    // Consume quota atomically and persist to disk
    if (!bucket || bucket.resetAt <= nowMs) {
      this.data.minuteBuckets[bucketKey] = { count: 1, resetAt: nowMs + 60_000 };
    } else {
      bucket.count += 1;
    }

    if (!this.data.globalByDay[dayKey]) {
      this.data.globalByDay[dayKey] = { text: 0, voice: 0 };
    }
    this.data.globalByDay[dayKey][params.kind] += 1;

    if (codeRecord) {
      if (!codeRecord.usageByDay[dayKey]) {
        codeRecord.usageByDay[dayKey] = { text: 0, voice: 0 };
      }
      codeRecord.usageByDay[dayKey][params.kind] += 1;
      if (params.kind === 'voice') {
        codeRecord.totalVoice += 1;
      } else {
        codeRecord.totalText += 1;
      }
      codeRecord.lastUsedAt = now.toISOString();
    }

    this.saveToDisk();
    return { allowed: true, status: 200 };
  }

  public getUsageSummary(now: Date = new Date()) {
    this.syncFromDiskIfChanged();
    const dayKey = getTodayUtcKey(now);
    const config = getLimitConfig();
    const globalToday = this.data.globalByDay[dayKey] ?? { text: 0, voice: 0 };
    return {
      dateUtc: dayKey,
      limits: config,
      globalToday,
      recentDays: Object.entries(this.data.globalByDay)
        .sort(([a], [b]) => b.localeCompare(a))
        .slice(0, 7)
        .map(([date, usage]) => ({ date, ...usage })),
      testers: this.data.codes.map((c) => {
        const today = c.usageByDay[dayKey] ?? { text: 0, voice: 0 };
        return {
          id: c.id,
          label: c.label,
          revoked: c.revoked,
          todayText: today.text,
          todayVoice: today.voice,
          totalText: c.totalText,
          totalVoice: c.totalVoice,
          lastUsedAt: c.lastUsedAt ?? null,
        };
      }),
      activeSessions: this.data.sessions.length,
    };
  }

  public resetTodayCounters(now: Date = new Date()): void {
    this.syncFromDiskIfChanged();
    const dayKey = getTodayUtcKey(now);
    delete this.data.globalByDay[dayKey];
    for (const c of this.data.codes) {
      delete c.usageByDay[dayKey];
    }
    this.data.minuteBuckets = {};
    this.saveToDisk();
  }
}

export function getTesterUsageSnapshot(store: AccessStore, codeId: string, config: LimitConfig = getLimitConfig()) {
  const dayKey = getTodayUtcKey();
  const list = store.listInviteCodes();
  const found = list.find((c) => c.id === codeId);
  const today = found?.usageByDay?.[dayKey] ?? { text: 0, voice: 0 };
  return {
    todayText: today.text,
    todayVoice: today.voice,
    perDayText: config.perDayText,
    perDayVoice: config.perDayVoice,
    perMinText: config.perMinText,
    perMinVoice: config.perMinVoice,
  };
}
