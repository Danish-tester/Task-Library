import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'http';
import https from 'https';
import path from 'path';
import tls from 'tls';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  AccessStore,
  getLimitConfig,
  getTesterUsageSnapshot,
} from './server/accessStore.ts';
import {
  sanitizeSnapshotInput,
  TelemetryStore,
} from './server/telemetryStore.ts';
import { LeaderboardStore } from './server/leaderboardStore.ts';
import { XpLedgerStore } from './server/xpLedger.ts';
import { FirestoreAdminBridge } from './server/firestoreAdmin.ts';
import { UniversesStore } from './server/universesStore.ts';
import { UniverseSocialStore } from './server/universeSocialStore.ts';
import { UniverseCollabStore, computeConstellationCup } from './server/universeCollabStore.ts';
import { AtlasExtrasStore } from './server/atlasStore.ts';
import { MediaStore } from './server/mediaStore.ts';
import { SOUNDSCAPE_SOURCE_MAP } from './src/utils/soundscapes.ts';
import {
  computeLegacyLevel,
  getSeasonCountdown,
  XP_LEDGER_FORMULA,
} from './src/utils/leaderboard.ts';
import {
  buildOrbitRaceStandings,
  getOrbitWeekCountdown,
} from './src/utils/orbiter.ts';
import { buildRankAnalysisReport } from './src/utils/rankAnalyst.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const SESSION_COOKIE_NAME = 'lib_session';
const LEADERBOARD_COOKIE_NAME = 'lib_member';
const ADMIN_COOKIE_NAME = 'lib_admin';
const serverStartedAt = new Date().toISOString();
const accessStore = new AccessStore();
const telemetryStore = new TelemetryStore();
const leaderboardStore = new LeaderboardStore();
const xpLedger = new XpLedgerStore();
const firestoreAdmin = new FirestoreAdminBridge();
const universesStore = new UniversesStore();
const mediaStore = new MediaStore();
const universeSocialStore = new UniverseSocialStore(undefined, undefined, (url) => {
  mediaStore.deleteImage(url);
});
const universeCollabStore = new UniverseCollabStore();
const atlasExtrasStore = new AtlasExtrasStore();
setInterval(() => {
  try {
    universeSocialStore.pruneExpired();
  } catch {
    // Ignore transient disk errors
  }
}, 60 * 60 * 1000).unref?.();

// Idempotent startup migration from legacy leaderboard JSON totals into append-only XP ledger.
try {
  const lbStats = leaderboardStore.getStatsSummary();
  xpLedger.migrateLegacyMembers(
    leaderboardStore.listMigrationRows(),
    'v1_leaderboard_to_ledger',
    lbStats.season.number,
    lbStats.season.startedAt,
  );
} catch (err) {
  console.warn('[xp-ledger] Startup migration skipped:', err instanceof Error ? err.message : String(err));
}
const adminAttemptBuckets = new Map<string, { count: number; resetAt: number }>();
const leaderboardAttemptBuckets = new Map<string, { count: number; resetAt: number }>();
const authAttemptBuckets = new Map<string, { count: number; resetAt: number }>();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface ShelfInput {
  id: string;
  name: string;
  timeWindow?: string;
}

interface TaskInput {
  id: string;
  title: string;
  time: string;
  shelfId: string;
  completed: boolean;
}

function unwrapErrorMessage(raw: string): string {
  let current = raw.trim();
  for (let i = 0; i < 4; i++) {
    if (!current.startsWith('{')) break;
    try {
      const parsed = JSON.parse(current) as {
        message?: unknown;
        error?: { message?: unknown } | string;
      };
      if (typeof parsed?.error === 'object' && parsed.error && typeof parsed.error.message === 'string') {
        current = parsed.error.message.trim();
      } else if (typeof parsed?.message === 'string') {
        current = parsed.message.trim();
      } else if (typeof parsed?.error === 'string') {
        current = parsed.error.trim();
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return current.replace(/\s+/g, ' ').slice(0, 220);
}

function toFriendlyServerError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; message?: string };
  const rawStatus =
    typeof errorObj?.status === 'number' && errorObj.status >= 400 ? errorObj.status : 500;
  const rawMsg = String(errorObj?.message || '');

  // Never send raw provider/SDK error text or keys to clients
  if (rawStatus === 429 || /quota|rate.?limit|resource.?exhausted/i.test(rawMsg)) {
    return {
      status: 429,
      message: 'Saturn is busy right now — please wait a minute and try again.',
    };
  }
  if (rawStatus === 504 || /timed? ?out/i.test(rawMsg)) {
    return {
      status: 504,
      message: 'Saturn took too long to reply — please try again.',
    };
  }
  if (rawStatus === 400) {
    return {
      status: 400,
      message: 'That request could not be read. Please shorten it and try again.',
    };
  }
  if (rawStatus === 401 || rawStatus === 403) {
    return {
      status: 503,
      message: 'Saturn is temporarily unavailable. Your local shelves and timer still work.',
    };
  }
  return {
    status: rawStatus >= 500 ? rawStatus : 502,
    message: 'Saturn is resting right now — please try again shortly.',
  };
}

function getApiErrorInfo(err: unknown): { status: number; message: string } {
  return toFriendlyServerError(err);
}

const AI_TIMEOUT_MS = 25_000;
const MAX_OUTPUT_TOKENS_TEXT = Math.max(
  128,
  Math.min(2048, Number.parseInt(process.env.MAX_OUTPUT_TOKENS_TEXT || '512', 10) || 512),
);
const MAX_OUTPUT_TOKENS_PLAN = Math.max(
  256,
  Math.min(4096, Number.parseInt(process.env.MAX_OUTPUT_TOKENS_PLAN || '1024', 10) || 1024),
);
const verifyAttemptBuckets = new Map<string, { count: number; resetAt: number }>();

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message) as Error & { status?: number };
      err.status = 504;
      reject(err);
    }, ms);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractSessionToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const bearer = auth.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

function extractMemberToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[LEADERBOARD_COOKIE_NAME] || null;
}

function isRequestHttps(req: Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return req.protocol === 'https' || req.secure;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  return (
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    req.ip ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function isAllowedOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    return true;
  }
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);
  const normalizedOrigin = `${parsedOrigin.protocol}//${parsedOrigin.host}`.toLowerCase();
  if (configured.length > 0 && configured.includes(normalizedOrigin)) {
    return true;
  }

  const rawHost =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '') ||
    req.get('host') ||
    '';
  if (rawHost && parsedOrigin.host.toLowerCase() === rawHost.toLowerCase()) {
    return true;
  }

  return false;
}

function enforceSameOrigin(req: Request, res: Response, next: () => void) {
  if (req.method === 'OPTIONS') {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: 'Request origin is not allowed.' });
      return;
    }
    res.sendStatus(204);
    return;
  }
  if (!isAllowedOrigin(req)) {
    res.status(403).json({ error: 'Request origin is not allowed.' });
    return;
  }
  next();
}

function verifyAttemptRateLimit(req: Request, res: Response, next: () => void) {
  const nowMs = Date.now();
  if (verifyAttemptBuckets.size > 500) {
    for (const [k, v] of verifyAttemptBuckets) {
      if (v.resetAt <= nowMs) verifyAttemptBuckets.delete(k);
    }
  }
  const ip = getClientIp(req);
  const entry = verifyAttemptBuckets.get(ip);
  if (!entry || entry.resetAt <= nowMs) {
    verifyAttemptBuckets.set(ip, { count: 1, resetAt: nowMs + 60_000 });
    next();
    return;
  }
  if (entry.count >= 10) {
    res.status(429).json({
      error: 'Too many code attempts. Please wait a minute and try again.',
    });
    return;
  }
  entry.count += 1;
  next();
}

function setSessionCookie(req: Request, res: Response, token: string, ttlHours: number): void {
  const maxAgeSec = Math.max(3600, Math.round(ttlHours * 3600));
  const secure = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function setMemberCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = 180 * 24 * 3600;
  const secure = isRequestHttps(req);
  const parts = [
    `${LEADERBOARD_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearMemberCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req);
  const parts = [
    `${LEADERBOARD_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function setAdminCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = 24 * 3600;
  const secure = isRequestHttps(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearAdminCookie(req: Request, res: Response): void {
  const secure = isRequestHttps(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function extractAdminToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[ADMIN_COOKIE_NAME]) return cookies[ADMIN_COOKIE_NAME];
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    return token || null;
  }
  return null;
}

function authAttemptRateLimit(req: Request, res: Response, next: () => void) {
  const nowMs = Date.now();
  if (authAttemptBuckets.size > 500) {
    for (const [k, v] of authAttemptBuckets) {
      if (v.resetAt <= nowMs) authAttemptBuckets.delete(k);
    }
  }
  const ip = getClientIp(req);
  const entry = authAttemptBuckets.get(ip);
  if (!entry || entry.resetAt <= nowMs) {
    authAttemptBuckets.set(ip, { count: 1, resetAt: nowMs + 60_000 });
    next();
    return;
  }
  if (entry.count >= 15) {
    res.status(429).json({
      error: 'Too many account attempts. Please wait a minute and try again.',
    });
    return;
  }
  entry.count += 1;
  next();
}

function leaderboardAttemptRateLimit(req: Request, res: Response, next: () => void) {
  const nowMs = Date.now();
  if (leaderboardAttemptBuckets.size > 500) {
    for (const [k, v] of leaderboardAttemptBuckets) {
      if (v.resetAt <= nowMs) leaderboardAttemptBuckets.delete(k);
    }
  }
  const ip = getClientIp(req);
  const entry = leaderboardAttemptBuckets.get(ip);
  if (!entry || entry.resetAt <= nowMs) {
    leaderboardAttemptBuckets.set(ip, { count: 1, resetAt: nowMs + 60_000 });
    next();
    return;
  }
  if (entry.count >= 25) {
    res.status(429).json({
      error: 'Too many leaderboard requests. Please wait a minute and try again.',
    });
    return;
  }
  entry.count += 1;
  next();
}

function protectAssistantRoute(kind: 'text' | 'voice') {
  return (req: Request, res: Response, next: () => void) => {
    const config = getLimitConfig();
    const authRequired = accessStore.isAuthRequired(config);

    let subjectKey = `ip:${getClientIp(req)}`;
    let codeId: string | undefined;

    if (authRequired) {
      const token = extractSessionToken(req);
      const session = accessStore.validateSession(token);
      if (!session) {
        res.status(401).json({
          code: 'INVITE_REQUIRED',
          error: 'Enter your invite code to chat with Saturn.',
        });
        return;
      }
      subjectKey = `code:${session.codeId}`;
      codeId = session.codeId;
    }

    const quota = accessStore.checkAndConsumeQuota({
      subjectKey,
      codeId,
      kind,
      config,
    });
    if (!quota.allowed) {
      if (quota.retryAfterSec) {
        res.setHeader('Retry-After', String(quota.retryAfterSec));
      }
      res.status(quota.status).json({
        code: quota.code,
        error: quota.message || 'Saturn is resting right now — please try again later.',
      });
      return;
    }

    next();
  };
}

async function createTextInteractionWithFallback(params: {
  system_instruction: string;
  input: string;
  maxOutputTokens?: number;
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema: Record<string, unknown>;
  };
}) {
  const maxTokens = params.maxOutputTokens ?? MAX_OUTPUT_TOKENS_TEXT;
  try {
    return await withTimeout(
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: params.system_instruction,
        input: params.input,
        generation_config: {
          thinking_level: 'low',
          max_output_tokens: maxTokens,
        },
        store: false,
        ...(params.response_format ? { response_format: params.response_format } : {}),
      }),
      AI_TIMEOUT_MS,
      'Saturn took too long to reply — please try again.',
    );
  } catch (err) {
    const rawStatus = (err as { status?: number })?.status;
    if (rawStatus === 429 || rawStatus === 503 || rawStatus === 404) {
      return await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          system_instruction: params.system_instruction,
          input: params.input,
          generation_config: {
            thinking_level: 'low',
            max_output_tokens: maxTokens,
          },
          store: false,
          ...(params.response_format ? { response_format: params.response_format } : {}),
        }),
        AI_TIMEOUT_MS,
        'Saturn took too long to reply — please try again.',
      );
    }
    throw err;
  }
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Saturn AI is temporarily unavailable. Your local shelves and timer still work.',
    });
    return false;
  }
  return true;
}

function buildScheduleContext(
  shelves: ShelfInput[],
  tasks: TaskInput[],
  currentTimeLabel: string,
  dateLabel: string,
): string {
  const shelfLines = shelves.map((shelf) => {
    const shelfTasks = tasks
      .filter((t) => t.shelfId === shelf.id)
      .sort((a, b) => a.time.localeCompare(b.time));
    if (shelfTasks.length === 0) {
      return `- Shelf "${shelf.name}"${shelf.timeWindow ? ` (${shelf.timeWindow})` : ''}: no tasks yet.`;
    }
    const items = shelfTasks
      .map((t) => `  • [${t.completed ? 'DONE' : 'TODO'}] ${t.time} — ${t.title}`)
      .join('\n');
    return `- Shelf "${shelf.name}"${shelf.timeWindow ? ` (${shelf.timeWindow})` : ''}:\n${items}`;
  });

  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;

  return `Day: ${dateLabel}
Current clock time: ${currentTimeLabel}
Progress: ${completed} of ${total} tasks completed
Shelves and tasks:
${shelfLines.join('\n')}`;
}

const ROYALTY_FREE_SOURCES: Record<string, string> = SOUNDSCAPE_SOURCE_MAP;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (keep X-Frame-Options omitted for iframe preview compatibility)
  app.use((_req: Request, res: Response, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
      ].join('; '),
    );
    next();
  });

  // Never cache API responses containing invite checks, sessions, auth, telemetry, leaderboard, admin data, or AI replies
  app.use(['/api/access', '/api/auth', '/api/assistant', '/api/telemetry', '/api/admin', '/api/leaderboard', '/api/xp', '/api/ranks', '/api/orbiter', '/api/universes', '/api/safety', '/api/binary-stars', '/api/constellation-cup', '/api/books', '/api/time-capsules', '/api/members'], (_req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use(['/admin', '/api/admin'], (_req: Request, res: Response, next: () => void) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  app.use(['/api/access', '/api/auth', '/api/assistant', '/api/telemetry', '/api/admin', '/api/leaderboard', '/api/xp', '/api/ranks', '/api/orbiter', '/api/universes', '/api/safety', '/api/binary-stars', '/api/constellation-cup', '/api/books', '/api/time-capsules', '/api/media', '/api/members'], enforceSameOrigin);

  // Tight per-route JSON limits
  app.use('/api/access/verify', express.json({ limit: '4kb' }));
  app.use('/api/auth', express.json({ limit: '16kb' }));
  app.use('/api/admin/login', express.json({ limit: '4kb' }));
  app.use('/api/admin/member', express.json({ limit: '4kb' }));
  app.use('/api/admin/season', express.json({ limit: '4kb' }));
  app.use('/api/leaderboard/check-name', express.json({ limit: '4kb' }));
  app.use('/api/leaderboard/register', express.json({ limit: '16kb' }));
  app.use('/api/leaderboard/follow', express.json({ limit: '4kb' }));
  app.use('/api/leaderboard/me', express.json({ limit: '300kb' }));
  app.use('/api/media', express.json({ limit: '1200kb' }));
  app.use('/api/telemetry/sync', express.json({ limit: '128kb' }));
  app.use('/api/assistant/plan', express.json({ limit: '64kb' }));
  app.use('/api/assistant/chat', express.json({ limit: '64kb' }));
  app.use('/api/assistant', express.json({ limit: '32kb' }));
  app.use(express.json({ limit: '32kb' }));

  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: (e?: unknown) => void,
    ) => {
      if (
        err instanceof SyntaxError &&
        typeof err === 'object' &&
        err !== null &&
        'body' in err
      ) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        'type' in err &&
        (err as { type?: string }).type === 'entity.too.large'
      ) {
        res.status(413).json({ error: 'That request is too large. Please shorten your message.' });
        return;
      }
      next(err);
    },
  );

  // --- Private Beta Access Routes (invite codes -> expiring revocable sessions) ---
  app.get('/api/access/status', (req: Request, res: Response) => {
    const config = getLimitConfig();
    const required = accessStore.isAuthRequired(config);
    const token = extractSessionToken(req);
    const session = required ? accessStore.validateSession(token) : null;
    res.json({
      required,
      authenticated: !required || Boolean(session),
      label: session?.label ?? null,
      expiresAt: session?.expiresAt ?? null,
      usage: session ? getTesterUsageSnapshot(accessStore, session.codeId, config) : null,
      limits: {
        perMinText: config.perMinText,
        perDayText: config.perDayText,
        perMinVoice: config.perMinVoice,
        perDayVoice: config.perDayVoice,
      },
    });
  });

  app.post('/api/access/verify', verifyAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      code?: unknown;
      confirmedAdult?: unknown;
    };
    if (body.confirmedAdult !== true) {
      res.status(400).json({
        error: 'Please confirm you are 18 or older to use Saturn.',
      });
      return;
    }
    const rawCode = typeof body.code === 'string' ? body.code : '';
    if (!rawCode.trim()) {
      res.status(400).json({
        error: 'Please enter your invite code.',
      });
      return;
    }

    const config = getLimitConfig();
    const result = accessStore.verifyInviteCodeAndCreateSession(rawCode, config);
    if (!result.ok) {
      res.status(401).json({
        error:
          result.reason === 'revoked'
            ? 'This invite code is no longer active. Contact the organizer for a new one.'
            : "That invite code didn't match. Please double-check and try again.",
      });
      return;
    }

    setSessionCookie(req, res, result.token, config.sessionTtlHours);
    res.json({
      ok: true,
      label: result.label,
      expiresAt: result.expiresAt,
      usage: getTesterUsageSnapshot(accessStore, result.codeId, config),
    });
  });

  app.post('/api/access/logout', (req: Request, res: Response) => {
    const token = extractSessionToken(req);
    accessStore.revokeSession(token);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- User Account Auth Routes (unique name + salted scrypt password + HttpOnly lib_member cookie) ---
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const member = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!member) {
      res.json({ authenticated: false, member: null });
      return;
    }
    const ranked = leaderboardStore.listPublic(member.libraryId);
    const publicMember = ranked.find((m) => m.libraryId === member.libraryId) ?? null;
    res.json({ authenticated: Boolean(publicMember), member: publicMember });
  });

  app.post('/api/auth/register', authAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const created = leaderboardStore.registerAccount({
      name: body.name,
      password: body.password,
      requestedLibraryId: body.libraryId,
      bio: body.bio,
      mainGoal: body.mainGoal,
      avatarAccent: body.avatarAccent,
      saturnAvatar: body.saturnAvatar,
    });
    if (!created.ok) {
      res.status(created.status).json({
        ...(created.code ? { code: created.code } : {}),
        error: created.error,
      });
      return;
    }
    setMemberCookie(req, res, created.token);
    res.status(201).json({
      ok: true,
      member: created.member,
      stats: leaderboardStore.getStatsSummary(),
    });
  });

  app.post('/api/auth/login', authAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const identifier = typeof body.identifier === 'string' ? body.identifier : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const result = leaderboardStore.loginAccount(identifier, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setMemberCookie(req, res, result.token);
    res.json({
      ok: true,
      member: result.member,
      stats: leaderboardStore.getStatsSummary(),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = extractMemberToken(req);
    leaderboardStore.revokeMemberToken(token);
    clearMemberCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/password', authAttemptRateLimit, (req: Request, res: Response) => {
    const member = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!member) {
      res.status(401).json({ error: 'Please sign in first to update your password.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const result = leaderboardStore.changePassword(member, currentPassword, newPassword);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setMemberCookie(req, res, result.token);
    res.json({ ok: true });
  });

  // --- Mandatory Beta Telemetry Sync (disclosed clearly on Welcome screen) ---
  app.post('/api/telemetry/sync', (req: Request, res: Response) => {
    const config = getLimitConfig();
    const authRequired = accessStore.isAuthRequired(config);
    const session = accessStore.validateSession(extractSessionToken(req));
    const member = leaderboardStore.authenticateToken(extractMemberToken(req));

    if (authRequired && !session && !member) {
      res.status(401).json({ error: 'Session required.' });
      return;
    }

    const sanitized = sanitizeSnapshotInput(req.body);
    if (!sanitized) {
      res.status(400).json({ error: 'Invalid beta sync payload.' });
      return;
    }

    const rawClientId =
      req.body && typeof req.body === 'object' && typeof (req.body as { clientId?: unknown }).clientId === 'string'
        ? (req.body as { clientId: string }).clientId.trim()
        : '';
    const safeClientId = /^[a-zA-Z0-9_-]{8,64}$/.test(rawClientId) ? rawClientId : '';

    if (member) {
      telemetryStore.upsertSnapshot({
        key: `member:${member.libraryId}`,
        label: member.name,
        source: 'member',
        libraryId: member.libraryId,
        ...(session?.codeId ? { codeId: session.codeId } : {}),
        payload: sanitized,
      });
    } else if (session) {
      telemetryStore.upsertSnapshot({
        key: `code:${session.codeId}`,
        label: session.label,
        source: 'invite',
        codeId: session.codeId,
        ...(sanitized.profile.libraryId ? { libraryId: sanitized.profile.libraryId } : {}),
        payload: sanitized,
      });
    } else if (safeClientId) {
      telemetryStore.upsertSnapshot({
        key: `anon:${safeClientId}`,
        label: sanitized.profile.name || 'Beta User',
        source: 'preview',
        ...(sanitized.profile.libraryId ? { libraryId: sanitized.profile.libraryId } : {}),
        payload: sanitized,
      });
    } else {
      res.status(400).json({ error: 'Invalid client identifier.' });
      return;
    }

    res.json({ ok: true });
  });

  app.delete('/api/telemetry/me', (req: Request, res: Response) => {
    const member = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (member) {
      telemetryStore.deleteSnapshot(`member:${member.libraryId}`);
    }
    const session = accessStore.validateSession(extractSessionToken(req));
    if (session) {
      telemetryStore.deleteSnapshot(`code:${session.codeId}`);
    }
    const rawClientId =
      req.body && typeof req.body === 'object' && typeof (req.body as { clientId?: unknown }).clientId === 'string'
        ? (req.body as { clientId: string }).clientId.trim()
        : '';
    if (/^[a-zA-Z0-9_-]{8,64}$/.test(rawClientId)) {
      telemetryStore.deleteSnapshot(`anon:${rawClientId}`);
    }
    res.json({ ok: true });
  });

  // --- Secret Unified Admin Command Console API (visit /admin; env ADMIN_USERNAME/ADMIN_EMAIL + ADMIN_PASSWORD, or one-time scrypt claim) ---
  function extractAdminIdentifier(body: Record<string, unknown>): string {
    if (typeof body.name === 'string' && body.name.trim()) return body.name;
    if (typeof body.username === 'string' && body.username.trim()) return body.username;
    if (typeof body.email === 'string' && body.email.trim()) return body.email;
    return '';
  }

  function adminAttemptRateLimit(req: Request, res: Response, next: () => void) {
    const nowMs = Date.now();
    if (adminAttemptBuckets.size > 500) {
      for (const [k, v] of adminAttemptBuckets) {
        if (v.resetAt <= nowMs) adminAttemptBuckets.delete(k);
      }
    }
    const ip = getClientIp(req);
    const bodyObj = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const idPart = extractAdminIdentifier(bodyObj).trim().toLowerCase().slice(0, 64);
    const bucketKey = idPart ? `${ip}|${idPart}` : ip;
    const entry = adminAttemptBuckets.get(bucketKey);
    if (!entry || entry.resetAt <= nowMs) {
      adminAttemptBuckets.set(bucketKey, { count: 1, resetAt: nowMs + 60_000 });
      next();
      return;
    }
    if (entry.count >= 8) {
      res.status(429).json({
        error: 'Too many admin sign-in attempts. Please wait a minute and try again.',
      });
      return;
    }
    entry.count += 1;
    next();
  }

  function requireAdmin(req: Request, res: Response, next: () => void) {
    const token = extractAdminToken(req);
    if (!telemetryStore.validateAdminSession(token)) {
      res.status(401).json({ error: 'Admin sign-in required.' });
      return;
    }
    next();
  }

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const token = extractAdminToken(req);
    res.json({
      envConfigured: telemetryStore.isAdminEnvConfigured(),
      usernameConfigured: telemetryStore.isAdminUsernameConfigured(),
      emailConfigured: telemetryStore.isAdminEmailConfigured(),
      passwordConfigured: telemetryStore.isAdminPasswordConfigured(),
      claimedConfigured: telemetryStore.isAdminClaimed(),
      needsSetup: telemetryStore.needsAdminSetup(),
      authenticated: telemetryStore.validateAdminSession(token),
    });
  });

  app.post('/api/admin/setup', adminAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const identifier = extractAdminIdentifier(body);
    const password = typeof body.password === 'string' ? body.password : '';
    const result = telemetryStore.claimInitialAdmin(identifier, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setAdminCookie(req, res, result.token);
    res.status(201).json({ ok: true, expiresAt: result.expiresAt });
  });

  app.post('/api/admin/login', adminAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const identifier = extractAdminIdentifier(body);
    const password = typeof body.password === 'string' ? body.password : '';
    const result = telemetryStore.verifyAdminCredentialsAndCreateSession(identifier, password);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setAdminCookie(req, res, result.token);
    res.json({ ok: true, expiresAt: result.expiresAt });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    telemetryStore.revokeAdminSession(extractAdminToken(req));
    clearAdminCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/admin/sessions/revoke-all', requireAdmin, (req: Request, res: Response) => {
    const revoked = telemetryStore.revokeAllAdminSessions();
    clearAdminCookie(req, res);
    res.json({ ok: true, revoked });
  });

  // --- Public Leaderboard Routes (HttpOnly hashed ownership cookie; strict magic-byte image validation) ---
  app.get('/api/leaderboard', (req: Request, res: Response) => {
    const token = extractMemberToken(req);
    const selfMember = leaderboardStore.authenticateToken(token);
    const now = new Date();
    const weeklyMap = xpLedger.getWeeklyXpMap(now);
    const members = leaderboardStore.listPublic(selfMember?.libraryId ?? null).map((m) => ({
      ...m,
      weeklyXp: weeklyMap[m.libraryId] ?? 0,
      legacyLevel: computeLegacyLevel(m.allTimeXp ?? m.xp).level,
    }));
    const stats = leaderboardStore.getStatsSummary();
    const selfXpSummary = selfMember ? xpLedger.getSummary(selfMember.libraryId, now) : null;
    res.json({
      members,
      selfLibraryId: selfMember?.libraryId ?? null,
      stats,
      seasonCountdown: getSeasonCountdown(now),
      xpFormula: XP_LEDGER_FORMULA,
      selfXpSummary,
    });
  });

  app.get('/api/ranks/summary', (req: Request, res: Response) => {
    const token = extractMemberToken(req);
    const selfMember = leaderboardStore.authenticateToken(token);
    const now = new Date();
    const stats = leaderboardStore.getStatsSummary();
    const selfXpSummary = selfMember ? xpLedger.getSummary(selfMember.libraryId, now) : null;
    res.json({
      ok: true,
      season: stats.season ?? null,
      seasonCountdown: getSeasonCountdown(now),
      xpFormula: XP_LEDGER_FORMULA,
      totalMembers: stats.totalMembers,
      dynamicThresholds: stats.dynamicThresholds ?? null,
      pastSeasons: stats.pastSeasons ?? [],
      selfLibraryId: selfMember?.libraryId ?? null,
      selfXpSummary,
      selfLegacyLevel: selfXpSummary ? computeLegacyLevel(selfXpSummary.legacyXp) : null,
    });
  });

  // --- Rival Orbiter & Weekly Orbit Race Summary (Phase 8: zero mock racers) ---
  app.get('/api/orbiter/summary', (req: Request, res: Response) => {
    const token = extractMemberToken(req);
    const selfMember = leaderboardStore.authenticateToken(token);
    const now = new Date();
    const weeklyMap = xpLedger.getWeeklyXpMap(now);
    const members = leaderboardStore.listPublic(selfMember?.libraryId ?? null).map((m) => ({
      ...m,
      weeklyXp: weeklyMap[m.libraryId] ?? 0,
      legacyLevel: computeLegacyLevel(m.allTimeXp ?? m.xp).level,
    }));
    const standings = buildOrbitRaceStandings(members);
    const selfEntry = selfMember
      ? members.find((m) => m.libraryId === selfMember.libraryId) ?? null
      : null;
    const rivals = members
      .filter((m) => m.isFollowing)
      .map((m) => ({
        ...m,
        orbitShieldActive: universeSocialStore.getOrbitShield(m.libraryId),
      }));
    const selfXpSummary = selfMember ? xpLedger.getSummary(selfMember.libraryId, now) : null;
    res.json({
      ok: true,
      weekCountdown: getOrbitWeekCountdown(now),
      dailyCapXp: XP_LEDGER_FORMULA.dailyCapXp,
      standings,
      selfLibraryId: selfMember?.libraryId ?? null,
      selfEntry,
      rivals,
      selfXpSummary,
    });
  });

  app.post('/api/leaderboard/check-name', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      name?: unknown;
      excludeLibraryId?: unknown;
    };
    const rawName = typeof body.name === 'string' ? body.name : '';
    const token = extractMemberToken(req);
    const selfMember = leaderboardStore.authenticateToken(token);
    const excludeId =
      selfMember?.libraryId ??
      (typeof body.excludeLibraryId === 'string' ? body.excludeLibraryId : undefined);
    const result = leaderboardStore.checkNameAvailability(rawName, excludeId);
    res.json({
      available: result.available,
      message: result.available
        ? 'Name is available.'
        : 'That name is already taken or too short (min 2 characters).',
    });
  });

  app.post('/api/leaderboard/register', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      name?: unknown;
      libraryId?: unknown;
      bio?: unknown;
      mainGoal?: unknown;
      avatarAccent?: unknown;
      saturnAvatar?: unknown;
    };
    const existingSelf = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (existingSelf) {
      const updated = leaderboardStore.updateMember(existingSelf, {
        name: body.name,
        bio: body.bio,
        mainGoal: body.mainGoal,
        avatarAccent: body.avatarAccent,
        saturnAvatar: body.saturnAvatar,
      });
      if (!updated.ok) {
        res.status(updated.status).json({ error: updated.error });
        return;
      }
      res.json({
        ok: true,
        member: updated.member,
        warnings: updated.warnings,
        stats: leaderboardStore.getStatsSummary(),
      });
      return;
    }
    const created = leaderboardStore.registerMember({
      name: body.name,
      requestedLibraryId: body.libraryId,
      bio: body.bio,
      mainGoal: body.mainGoal,
      avatarAccent: body.avatarAccent,
      saturnAvatar: body.saturnAvatar,
    });
    if (!created.ok) {
      res.status(created.status).json({ error: created.error });
      return;
    }
    setMemberCookie(req, res, created.token);
    res.status(201).json({
      ok: true,
      member: created.member,
      warnings: [],
      stats: leaderboardStore.getStatsSummary(),
    });
  });

  app.put('/api/leaderboard/me', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Register your Library ID on the leaderboard first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    // XP is now strictly ledger-authoritative: never trust client-submitted xp totals.
    const ledgerSummary = xpLedger.getSummary(selfMember.libraryId);
    const updated = leaderboardStore.updateMember(selfMember, {
      name: body.name,
      bio: body.bio,
      mainGoal: body.mainGoal,
      avatarAccent: body.avatarAccent,
      saturnAvatar: body.saturnAvatar,
      tasksCompleted: body.tasksCompleted,
      focusMinutes: body.focusMinutes,
      activeStreak: body.activeStreak,
      winningMomentCaption: body.winningMomentCaption,
      winningMomentImage: body.winningMomentImage,
    });
    if (!updated.ok) {
      res.status(updated.status).json({ error: updated.error });
      return;
    }
    leaderboardStore.applyLedgerXp(selfMember.libraryId, ledgerSummary.seasonXp, ledgerSummary.legacyXp);
    const refreshed =
      leaderboardStore.listPublic(selfMember.libraryId).find((m) => m.libraryId === selfMember.libraryId) ??
      updated.member;
    res.json({
      ok: true,
      member: refreshed,
      warnings: updated.warnings,
      xpSummary: ledgerSummary,
      stats: leaderboardStore.getStatsSummary(),
    });
  });

  // --- Append-Only XP Event Ledger Routes (server-enforced 160 XP/day cap & idempotency) ---
  app.get('/api/xp/summary', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view your XP ledger.' });
      return;
    }
    res.json({ ok: true, summary: xpLedger.getSummary(selfMember.libraryId) });
  });

  app.post('/api/xp/events', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to record XP activity.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const recorded = xpLedger.recordActivityEvent({
      eventId: body.eventId,
      userId: selfMember.libraryId,
      kind: body.kind,
      minutes: body.minutes,
      dayIso: body.dayIso,
      sourceId: body.sourceId,
    });
    if (!recorded.ok) {
      res.status(recorded.status).json({ error: recorded.error });
      return;
    }
    if (!recorded.duplicate && recorded.awardedXp > 0) {
      leaderboardStore.applyLedgerXp(
        selfMember.libraryId,
        recorded.summary.seasonXp,
        recorded.summary.legacyXp,
      );
      if (recorded.event) {
        void firestoreAdmin.writeXpEvent(recorded.event);
      }
      void firestoreAdmin.upsertLeaderboardSnapshot({
        libraryId: selfMember.libraryId,
        name: selfMember.name,
        seasonNumber: recorded.summary.seasonNumber,
        seasonXp: recorded.summary.seasonXp,
        legacyXp: recorded.summary.legacyXp,
      });
    }
    res.status(recorded.duplicate ? 200 : 201).json({
      ok: true,
      duplicate: recorded.duplicate,
      capped: recorded.capped,
      awardedXp: recorded.awardedXp,
      event: recorded.event,
      summary: recorded.summary,
    });
  });

  // --- Universes Core Routes (Phase 5: Discover, Create, Join, Invites, Roles) ---
  app.get('/api/universes', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    const list = universesStore.listDiscover({
      viewerId: selfMember?.libraryId ?? null,
      query: typeof req.query.q === 'string' ? req.query.q : '',
      topic: typeof req.query.topic === 'string' ? req.query.topic : 'All',
      visibility: typeof req.query.visibility === 'string' ? req.query.visibility : 'all',
      sort: typeof req.query.sort === 'string' ? req.query.sort : 'active',
      mainGoal: typeof req.query.goal === 'string' ? req.query.goal : selfMember?.mainGoal ?? '',
    });
    res.json({ ok: true, universes: list });
  });

  app.get('/api/universes/mine', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view your Universes.' });
      return;
    }
    const mine = universesStore.listMine(selfMember.libraryId);
    res.json({ ok: true, ...mine });
  });

  app.post('/api/universes/join-by-code', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to use an invite code.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.joinOrRequest({
      userId: selfMember.libraryId,
      displayName: selfMember.name,
      inviteCode: body.inviteCode,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, ...result.data });
  });

  app.get('/api/universes/:universeId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    const detail = universesStore.getDetail(
      String(req.params.universeId || ''),
      selfMember?.libraryId ?? null,
    );
    if (!detail.ok) {
      res.status(detail.status).json({ error: detail.error });
      return;
    }
    res.json({ ok: true, universe: detail.data });
  });

  app.post('/api/universes', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to create a Universe.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.createUniverse({
      keeperId: selfMember.libraryId,
      keeperName: selfMember.name,
      name: body.name,
      icon: body.icon,
      topic: body.topic,
      tags: body.tags,
      visibility: body.visibility,
      description: body.description,
      rules: body.rules,
      firstQuestTitle: body.firstQuestTitle,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, universe: result.data });
  });

  app.patch('/api/universes/:universeId', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to update a Universe.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.updateUniverse({
      universeId: String(req.params.universeId || ''),
      actorId: selfMember.libraryId,
      name: body.name,
      topic: body.topic,
      visibility: body.visibility,
      description: body.description,
      rules: body.rules,
      firstQuestTitle: body.firstQuestTitle,
      tags: body.tags,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, universe: result.data });
  });

  app.post('/api/universes/:universeId/join', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to join a Universe.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.joinOrRequest({
      universeId: String(req.params.universeId || ''),
      userId: selfMember.libraryId,
      displayName: selfMember.name,
      inviteCode: body.inviteCode,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, ...result.data });
  });

  app.delete('/api/universes/:universeId/leave', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID first.' });
      return;
    }
    const result = universesStore.leaveOrCancel(
      String(req.params.universeId || ''),
      selfMember.libraryId,
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.post('/api/universes/:universeId/requests/:memberId/decision', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.decideRequest({
      universeId: String(req.params.universeId || ''),
      actorId: selfMember.libraryId,
      targetUserId: String(req.params.memberId || ''),
      decision: body.decision,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, universe: result.data });
  });

  app.delete('/api/universes/:universeId/members/:memberId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID first.' });
      return;
    }
    const result = universesStore.removeMember({
      universeId: String(req.params.universeId || ''),
      actorId: selfMember.libraryId,
      targetUserId: String(req.params.memberId || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, universe: result.data });
  });

  app.post('/api/universes/:universeId/invites', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universesStore.createInvite({
      universeId: String(req.params.universeId || ''),
      actorId: selfMember.libraryId,
      expiresInDays: body.expiresInDays,
      maxUses: body.maxUses,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ ok: true, invite: result.data });
  });

  app.delete('/api/universes/:universeId/invites/:code', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID first.' });
      return;
    }
    const result = universesStore.revokeInvite({
      universeId: String(req.params.universeId || ''),
      actorId: selfMember.libraryId,
      code: String(req.params.code || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  // --- Phase 6: Universes Social (48h expiry, rate limits, Orbit Shield, Report & Block) ---
  const resolveActiveUniverseRole = (
    universeId: string,
    userId: string,
  ): { ok: true; role: 'keeper' | 'voyager' } | { ok: false; status: number; error: string } => {
    const detail = universesStore.getDetail(universeId, userId);
    if (!detail.ok) return { ok: false, status: detail.status, error: detail.error };
    if (detail.data.myStatus !== 'active' || !detail.data.myRole) {
      return { ok: false, status: 403, error: 'Join this Universe to view or post here.' };
    }
    return { ok: true, role: detail.data.myRole };
  };

  app.get('/api/universes/:universeId/feed', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view Universe feeds.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const feed = universeSocialStore.getFeed({
      universeId,
      viewerId: selfMember.libraryId,
      filter,
    });
    res.json({ ok: true, ...feed });
  });

  app.post('/api/universes/:universeId/transmissions', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to post.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.createTransmission({
      universeId,
      authorId: selfMember.libraryId,
      authorName: selfMember.name,
      authorRole: access.role,
      kind: body.kind,
      text: body.text,
      imageUrl: body.imageUrl,
      permanent: body.permanent === true,
      pollOptions: body.pollOptions,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, transmission: result.data });
  });

  app.delete('/api/universes/:universeId/transmissions/:postId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeSocialStore.deleteTransmission({
      universeId,
      postId: String(req.params.postId || ''),
      actorId: selfMember.libraryId,
      actorIsKeeper: access.role === 'keeper',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.post('/api/universes/:universeId/transmissions/:postId/keep', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.toggleKeeper({
      universeId,
      postId: String(req.params.postId || ''),
      actorId: selfMember.libraryId,
      keep: typeof body.keep === 'boolean' ? body.keep : undefined,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.post('/api/universes/:universeId/transmissions/:postId/react', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.toggleReaction({
      universeId,
      postId: String(req.params.postId || ''),
      userId: selfMember.libraryId,
      reaction: body.reaction,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, transmission: result.data });
  });

  app.post('/api/universes/:universeId/transmissions/:postId/vote', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.votePoll({
      universeId,
      postId: String(req.params.postId || ''),
      userId: selfMember.libraryId,
      optionIndex: Number(body.optionIndex),
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, transmission: result.data });
  });

  app.post('/api/universes/:universeId/transmissions/:postId/comments', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.addComment({
      universeId,
      postId: String(req.params.postId || ''),
      authorId: selfMember.libraryId,
      authorName: selfMember.name,
      text: body.text,
      replyToId: body.replyToId,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, transmission: result.data });
  });

  app.post('/api/universes/:universeId/transmissions/:postId/comments/:commentId/helpful', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeSocialStore.markCommentHelpful({
      universeId,
      postId: String(req.params.postId || ''),
      commentId: String(req.params.commentId || ''),
      actorId: selfMember.libraryId,
      actorIsKeeper: access.role === 'keeper',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, transmission: result.data });
  });

  app.delete('/api/universes/:universeId/transmissions/:postId/comments/:commentId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeSocialStore.deleteComment({
      universeId,
      postId: String(req.params.postId || ''),
      commentId: String(req.params.commentId || ''),
      actorId: selfMember.libraryId,
      actorIsKeeper: access.role === 'keeper',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, transmission: result.data });
  });

  app.post('/api/universes/:universeId/flares', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.createFlare({
      universeId,
      authorId: selfMember.libraryId,
      authorName: selfMember.name,
      text: body.text,
      imageUrl: body.imageUrl,
      accent: body.accent,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, flare: result.data });
  });

  app.post('/api/universes/:universeId/flares/:flareId/seen', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeSocialStore.markFlareSeen(
      universeId,
      String(req.params.flareId || ''),
      selfMember.libraryId,
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/universes/:universeId/flares/:flareId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeSocialStore.deleteFlare({
      universeId,
      flareId: String(req.params.flareId || ''),
      actorId: selfMember.libraryId,
      actorIsKeeper: access.role === 'keeper',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.put('/api/universes/:universeId/note', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.setStardustNote({
      universeId,
      userId: selfMember.libraryId,
      displayName: selfMember.name,
      text: body.text,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, note: result.data });
  });

  app.get('/api/safety/blocks', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    res.json({ ok: true, blocked: universeSocialStore.getBlockedIds(selfMember.libraryId) });
  });

  app.post('/api/safety/blocks', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.blockUser(
      selfMember.libraryId,
      typeof body.targetUserId === 'string' ? body.targetUserId : '',
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.delete('/api/safety/blocks/:targetId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const result = universeSocialStore.unblockUser(
      selfMember.libraryId,
      String(req.params.targetId || ''),
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.post('/api/safety/reports', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeSocialStore.submitReport({
      reporterId: selfMember.libraryId,
      targetUserId: body.targetUserId,
      universeId: body.universeId,
      itemType: body.itemType,
      itemId: body.itemId,
      reason: body.reason,
      details: body.details,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, report: result.data });
  });

  app.get('/api/admin/reports', requireAdmin, (_req: Request, res: Response) => {
    res.json({ ok: true, reports: universeSocialStore.listReports() });
  });

  app.get('/api/safety/orbit-shield', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    res.json({ ok: true, hidePostsFromRivals: universeSocialStore.getOrbitShield(selfMember.libraryId) });
  });

  app.put('/api/safety/orbit-shield', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const next = universeSocialStore.setOrbitShield(
      selfMember.libraryId,
      Boolean(body.hidePostsFromRivals),
    );
    res.json({ ok: true, hidePostsFromRivals: next });
  });

  // --- Galaxies Media Uploads & Public Member Card ---
  app.post('/api/media', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to upload images.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const saved = mediaStore.saveDataUrlImage(body.dataUrl);
    if (!saved.ok) {
      res.status(saved.status).json({ error: saved.error });
      return;
    }
    res.status(201).json({
      ok: true,
      mediaId: saved.mediaId,
      url: saved.url,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
    });
  });

  app.get('/api/media/:mediaId', (req: Request, res: Response) => {
    const mediaId = String(req.params.mediaId || '');
    const found = mediaStore.readImage(mediaId);
    if (!found) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.setHeader('Content-Type', found.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(found.buffer);
  });

  app.get('/api/members/:libraryId/card', (req: Request, res: Response) => {
    const targetId = String(req.params.libraryId || '').trim().toUpperCase();
    if (!targetId || targetId.length > 32) {
      res.status(400).json({ error: 'Invalid Library ID.' });
      return;
    }
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    const list = leaderboardStore.listPublic(selfMember?.libraryId ?? null);
    const target = list.find((m) => m.libraryId.toUpperCase() === targetId);
    if (!target) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const now = new Date();
    const weeklyMap = xpLedger.getWeeklyXpMap(now);
    const mine = universesStore.listMine(target.libraryId);
    const joinedGalaxies = mine.joined.map((g) => ({
      universeId: g.universeId,
      name: g.name,
      icon: g.icon,
      role: g.myRole ?? 'voyager',
    }));
    const legacy = computeLegacyLevel(target.allTimeXp);
    let binaryStarStatus: 'none' | 'pending_out' | 'pending_in' | 'active' = 'none';
    if (selfMember && selfMember.libraryId !== target.libraryId) {
      const streakByUser: Record<string, number> = {};
      for (const m of list) streakByUser[m.libraryId] = m.activeStreak;
      const pair = universeCollabStore
        .listBinaryStars(selfMember.libraryId, streakByUser, now)
        .find((b) => b.partnerId === target.libraryId);
      if (pair) {
        if (pair.status === 'active') binaryStarStatus = 'active';
        else binaryStarStatus = pair.direction === 'incoming' ? 'pending_in' : 'pending_out';
      }
    }
    res.json({
      ok: true,
      card: {
        libraryId: target.libraryId,
        name: target.name,
        bio: target.bio,
        mainGoal: target.mainGoal,
        avatarAccent: target.avatarAccent,
        saturnAvatar: target.saturnAvatar,
        rank: target.rank,
        xp: target.xp,
        weeklyXp: weeklyMap[target.libraryId] ?? 0,
        allTimeXp: target.allTimeXp,
        legacyLevel: legacy.level,
        legacyTitle: legacy.title,
        batchTitle: target.batchTitle,
        batchRoman: target.batchRoman,
        activeStreak: target.activeStreak,
        focusMinutes: target.focusMinutes,
        tasksCompleted: target.tasksCompleted,
        followersCount: target.followersCount,
        followingCount: target.followingCount,
        joinedGalaxies,
        isSelf: Boolean(selfMember && selfMember.libraryId === target.libraryId),
        isFollowing: Boolean(target.isFollowing),
        followsYou: Boolean(target.followsYou),
        orbitShieldActive: universeSocialStore.getOrbitShield(target.libraryId),
        binaryStarStatus,
      },
    });
  });

  // --- Galaxy Quest, Pinned Books Shelf & Weekly Squad Board (Study Orbit & Orbit Sessions removed) ---
  app.get('/api/universes/:universeId/collab', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view Galaxy board & books.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const detail = universesStore.getDetail(universeId, selfMember.libraryId);
    if (!detail.ok) {
      res.status(detail.status).json({ error: detail.error });
      return;
    }
    if (detail.data.myStatus !== 'active' || !detail.data.myRole) {
      res.status(403).json({ error: 'Join this Galaxy to view squad tools.' });
      return;
    }
    const now = new Date();
    const weeklyMap = xpLedger.getWeeklyXpMap(now);
    const board = detail.data.members
      .map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        role: m.role,
        weeklyXp: weeklyMap[m.userId] ?? 0,
        isSelf: m.userId === selfMember.libraryId,
      }))
      .sort((a, b) => {
        if (b.weeklyXp !== a.weeklyXp) return b.weeklyXp - a.weeklyXp;
        return a.displayName.localeCompare(b.displayName);
      })
      .map((row, idx) => ({ ...row, rank: idx + 1 }));

    res.json({
      ok: true,
      quest: universeCollabStore.getQuestSnapshot(universeId, now),
      shelf: universeCollabStore.listShelfItems(universeId),
      board,
    });
  });

  app.post('/api/universes/:universeId/quest/log', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeCollabStore.logQuestMinutes({
      universeId,
      userId: selfMember.libraryId,
      displayName: selfMember.name,
      minutes: body.minutes,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data, quest: universeCollabStore.getQuestSnapshot(universeId) });
  });

  app.post('/api/universes/:universeId/shelf', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = universeCollabStore.addShelfItem({
      universeId,
      actorId: selfMember.libraryId,
      actorName: selfMember.name,
      isKeeper: access.role === 'keeper',
      kind: body.kind,
      title: body.title,
      body: body.body,
      url: body.url,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, item: result.data });
  });

  app.delete('/api/universes/:universeId/shelf/:itemId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const universeId = String(req.params.universeId || '');
    const access = resolveActiveUniverseRole(universeId, selfMember.libraryId);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
    const result = universeCollabStore.deleteShelfItem({
      universeId,
      itemId: String(req.params.itemId || ''),
      isKeeper: access.role === 'keeper',
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.get('/api/binary-stars', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view Binary Stars.' });
      return;
    }
    const publicMembers = leaderboardStore.listPublic(selfMember.libraryId);
    const streakByUser: Record<string, number> = {};
    for (const m of publicMembers) {
      streakByUser[m.libraryId] = m.activeStreak;
    }
    const pairs = universeCollabStore.listBinaryStars(selfMember.libraryId, streakByUser);
    const candidates = publicMembers
      .filter((m) => m.libraryId !== selfMember.libraryId && !pairs.some((p) => p.partnerId === m.libraryId))
      .map((m) => ({
        libraryId: m.libraryId,
        name: m.name,
        activeStreak: m.activeStreak,
        isFollowing: Boolean(m.isFollowing),
      }));
    res.json({ ok: true, pairs, candidates });
  });

  app.post('/api/binary-stars', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const targetId =
      typeof body.targetLibraryId === 'string' ? body.targetLibraryId.trim().toUpperCase().slice(0, 24) : '';
    if (!targetId) {
      res.status(400).json({ error: 'Pick a Voyager to pair with.' });
      return;
    }
    const targetEntry = leaderboardStore.listPublic(selfMember.libraryId).find((m) => m.libraryId === targetId);
    if (!targetEntry) {
      res.status(404).json({ error: 'Voyager not found.' });
      return;
    }
    const result = universeCollabStore.requestOrAcceptBinaryStar({
      userId: selfMember.libraryId,
      userName: selfMember.name,
      targetId: targetEntry.libraryId,
      targetName: targetEntry.name,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, pair: result.data });
  });

  app.post('/api/binary-stars/:partnerId/nudge', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const partnerId = String(req.params.partnerId || '').trim().toUpperCase().slice(0, 24);
    const result = universeCollabStore.sendGentleNudge({
      fromUserId: selfMember.libraryId,
      toUserId: partnerId,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.delete('/api/binary-stars/:partnerId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const partnerId = String(req.params.partnerId || '').trim().toUpperCase().slice(0, 24);
    const result = universeCollabStore.removeBinaryStar(selfMember.libraryId, partnerId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.get('/api/constellation-cup', (_req: Request, res: Response) => {
    const weeklyXpMap = xpLedger.getWeeklyXpMap(new Date());
    const cup = computeConstellationCup({
      universes: universesStore.listAllForCup(),
      weeklyXpMap,
    });
    res.json({ ok: true, ...cup });
  });

  // --- Phase 11: Borrow a Book & Server-Sealed Time Capsules ---
  app.get('/api/books', (req: Request, res: Response) => {
    const sort = req.query.sort === 'recent' ? 'recent' : 'popular';
    res.json({ ok: true, books: atlasExtrasStore.listBooks(sort) });
  });

  app.post('/api/books', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to share a routine.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = atlasExtrasStore.publishBook({
      authorId: selfMember.libraryId,
      authorName: selfMember.name,
      title: body.title,
      topic: body.topic,
      description: body.description,
      tasks: body.tasks,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, book: result.data });
  });

  app.post('/api/books/:bookId/borrow', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to borrow a routine.' });
      return;
    }
    const result = atlasExtrasStore.borrowBook(String(req.params.bookId || ''));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, book: result.data });
  });

  app.patch('/api/books/:bookId', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = atlasExtrasStore.updateBook(
      String(req.params.bookId || ''),
      selfMember.libraryId,
      {
        title: body.title,
        topic: body.topic,
        description: body.description,
        tasks: body.tasks,
      },
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, book: result.data });
  });

  app.delete('/api/books/:bookId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const result = atlasExtrasStore.deleteBook(String(req.params.bookId || ''), selfMember.libraryId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.get('/api/time-capsules', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view your Time Capsules.' });
      return;
    }
    res.json({ ok: true, capsules: atlasExtrasStore.listCapsules(selfMember.libraryId) });
  });

  app.post('/api/time-capsules', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to seal a Time Capsule.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const result = atlasExtrasStore.createCapsule({
      ownerId: selfMember.libraryId,
      title: body.title,
      body: body.body,
      unlockDateIso: body.unlockDateIso,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json({ ok: true, capsule: result.data });
  });

  app.delete('/api/time-capsules/:capsuleId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in first.' });
      return;
    }
    const result = atlasExtrasStore.deleteCapsule(String(req.params.capsuleId || ''), selfMember.libraryId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, ...result.data });
  });

  app.post('/api/leaderboard/follow', leaderboardAttemptRateLimit, (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to follow rivals.' });
      return;
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      targetLibraryId?: unknown;
    };
    const targetId =
      typeof body.targetLibraryId === 'string' ? body.targetLibraryId.trim().toUpperCase().slice(0, 24) : '';
    if (!targetId) {
      res.status(400).json({ error: 'Provide a valid Library ID to follow.' });
      return;
    }
    const result = leaderboardStore.toggleFollow(selfMember, targetId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error, warning: result.warning });
      return;
    }
    res.json(result);
  });

  app.get('/api/leaderboard/social', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to view social growth.' });
      return;
    }
    const profile = leaderboardStore.getSocialProfile(selfMember);
    if (!profile) {
      res.status(404).json({ error: 'Social profile not found.' });
      return;
    }
    res.json({ ok: true, ...profile });
  });

  app.get('/api/leaderboard/compare/:libraryId', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (!selfMember) {
      res.status(401).json({ error: 'Sign in with your Library ID to compare stats.' });
      return;
    }
    const rawId = Array.isArray(req.params.libraryId) ? req.params.libraryId[0] : req.params.libraryId;
    const targetId = typeof rawId === 'string' ? rawId.trim().toUpperCase().slice(0, 24) : '';
    if (!targetId) {
      res.status(400).json({ error: 'Provide a valid Library ID to compare.' });
      return;
    }
    const result = leaderboardStore.getCompareData(selfMember, targetId);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.delete('/api/leaderboard/me', (req: Request, res: Response) => {
    const selfMember = leaderboardStore.authenticateToken(extractMemberToken(req));
    if (selfMember) {
      leaderboardStore.deleteMember(selfMember.libraryId);
      void firestoreAdmin.deleteLeaderboardSnapshot(selfMember.libraryId);
    }
    clearMemberCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/admin/firestore-status', requireAdmin, async (_req: Request, res: Response) => {
    await firestoreAdmin.probeConnection();
    res.json({ ok: true, firestore: firestoreAdmin.getStatus() });
  });

  app.get('/api/admin/overview', requireAdmin, (_req: Request, res: Response) => {
    const testers = telemetryStore.listSnapshots();
    const usage = accessStore.getUsageSummary();
    const leaderboardMembers = leaderboardStore.listPublic();
    const leaderboardStats = leaderboardStore.getStatsSummary();
    const adminAccounts = leaderboardStore.listAdminAccounts();
    const saturnAnalytics = telemetryStore.getSaturnAnalyticsSummary();
    const inviteGateRequired = accessStore.isAuthRequired(getLimitConfig());
    const dataDirConfigured = Boolean(process.env.DATA_DIR);

    res.json({
      generatedAt: new Date().toISOString(),
      websiteStatus: {
        status: 'online',
        version: '1.0.0',
        startedAt: serverStartedAt,
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        dataDirConfigured,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        inviteGateRequired,
        telemetryStoreBytes: telemetryStore.getStoreSizeBytes(),
        leaderboardStoreBytes: leaderboardStore.getStoreSizeBytes(),
        activeAdminSessions: telemetryStore.getActiveAdminSessionCount(),
        activeMemberSessions: leaderboardStore.getActiveMemberSessionCount(),
        leaderboardStats,
      },
      securityChecklist: {
        adminEmailConfigured: telemetryStore.isAdminConfigured(),
        adminPasswordConfigured: telemetryStore.isAdminPasswordConfigured() || telemetryStore.isAdminClaimed(),
        failClosedSetupRemoved: true,
        httpOnlyAdminCookie: true,
        scryptUserPasswords: true,
        sameOriginGuardActive: true,
        noIndexAdminActive: true,
        inviteGateRequired,
        dataDirConfigured,
      },
      saturnAnalytics,
      adminAccounts,
      leaderboardMembers,
      testers,
      usage,
    });
  });

  app.post('/api/admin/member/:libraryId/reset-password', requireAdmin, (req: Request, res: Response) => {
    const libraryId = String(req.params.libraryId || '').trim().slice(0, 32);
    if (!/^LIB-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/.test(libraryId)) {
      res.status(400).json({ error: 'Invalid Library ID.' });
      return;
    }
    const newPassword =
      req.body && typeof req.body === 'object' && typeof (req.body as { newPassword?: unknown }).newPassword === 'string'
        ? (req.body as { newPassword: string }).newPassword
        : '';
    const result = leaderboardStore.adminResetPassword(libraryId, newPassword);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, libraryId: result.libraryId, name: result.name });
  });

  app.post('/api/admin/season/reset', requireAdmin, (req: Request, res: Response) => {
    const label =
      req.body && typeof req.body === 'object' && typeof (req.body as { label?: unknown }).label === 'string'
        ? (req.body as { label: string }).label
        : undefined;
    const result = leaderboardStore.resetSeasonAndArchive(label);
    xpLedger.advanceSeason(result.season.number, result.season.startedAt);
    void firestoreAdmin.upsertSeason(result.season);
    res.json({ ok: true, archived: result.archived, season: result.season });
  });

  app.post('/api/admin/xp/adjust', requireAdmin, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const libraryId = typeof body.libraryId === 'string' ? body.libraryId.trim().toUpperCase() : '';
    const xpDelta = typeof body.xpDelta === 'number' ? body.xpDelta : Number(body.xpDelta);
    const note = typeof body.note === 'string' ? body.note : undefined;
    const result = xpLedger.recordAdminAdjustment({ userId: libraryId, xpDelta, note });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    leaderboardStore.applyLedgerXp(libraryId, result.summary.seasonXp, result.summary.legacyXp);
    void firestoreAdmin.writeXpEvent(result.event);
    res.status(201).json({ ok: true, event: result.event, summary: result.summary });
  });

  app.post('/api/admin/season/settings', requireAdmin, (req: Request, res: Response) => {
    const autoMonthlyReset =
      req.body && typeof req.body === 'object' && (req.body as { autoMonthlyReset?: unknown }).autoMonthlyReset === true;
    const season = leaderboardStore.setAutoMonthlyReset(autoMonthlyReset);
    res.json({ ok: true, season });
  });

  app.delete('/api/admin/member/:libraryId', requireAdmin, (req: Request, res: Response) => {
    const libraryId = String(req.params.libraryId || '').trim().slice(0, 32);
    if (!/^LIB-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{2}$/.test(libraryId)) {
      res.status(400).json({ error: 'Invalid Library ID.' });
      return;
    }
    const removed = leaderboardStore.deleteMember(libraryId);
    telemetryStore.deleteSnapshot(`member:${libraryId}`);
    if (!removed) {
      res.status(404).json({ error: 'Leaderboard member not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/admin/tester/:key', requireAdmin, (req: Request, res: Response) => {
    const key = String(req.params.key || '').trim().slice(0, 100);
    if (!key) {
      res.status(400).json({ error: 'Invalid tester key.' });
      return;
    }
    const removed = telemetryStore.deleteSnapshot(key);
    if (!removed) {
      res.status(404).json({ error: 'Tester snapshot not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/invites', requireAdmin, (req: Request, res: Response) => {
    const rawLabel =
      req.body && typeof req.body === 'object' && typeof (req.body as { label?: unknown }).label === 'string'
        ? (req.body as { label: string }).label.trim().slice(0, 48)
        : '';
    const { record, plaintextCode } = accessStore.createInviteCode(rawLabel || 'Tester');
    res.json({
      ok: true,
      id: record.id,
      label: record.label,
      code: plaintextCode,
    });
  });

  app.post('/api/admin/invites/:id/revoke', requireAdmin, (req: Request, res: Response) => {
    const id = String(req.params.id || '').trim().slice(0, 64);
    const revoked = accessStore.revokeInviteCode(id);
    if (!revoked) {
      res.status(404).json({ error: 'Invite code not found.' });
      return;
    }
    res.json({ ok: true, id: revoked.id, label: revoked.label });
  });

  // Protect all Saturn Gemini endpoints with invite session + persistent rate limits
  app.use('/api/assistant/tts', protectAssistantRoute('voice'));
  app.use('/api/assistant', (req: Request, res: Response, next: () => void) => {
    if (req.path === '/tts') {
      next();
      return;
    }
    protectAssistantRoute('text')(req, res, next);
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Personalized Today's Brief & Shelf-Aware Motivational Quote
  app.post('/api/assistant/insight', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const { mode, currentTimeLabel, dateLabel, shelves, tasks, saturnStyle } = req.body as {
        mode?: 'briefing' | 'motivate';
        currentTimeLabel?: string;
        dateLabel?: string;
        shelves?: ShelfInput[];
        tasks?: TaskInput[];
        saturnStyle?: 'buddy' | 'mentor';
      };
      const resolvedStyle = saturnStyle === 'mentor' ? 'mentor' : 'buddy';
      const styleVoiceRule =
        resolvedStyle === 'mentor'
          ? 'Style: Mentor (calm, clear, direct, encouraging without silliness).'
          : 'Style: Buddy (warm, lighthearted, playfully encouraging like a small pet-like companion).';

      if (mode !== 'briefing' && mode !== 'motivate') {
        res.status(400).json({ error: 'Invalid mode. Expected "briefing" or "motivate".' });
        return;
      }

      const safeShelves = Array.isArray(shelves) ? shelves.slice(0, 20) : [];
      const safeTasks = Array.isArray(tasks) ? tasks.slice(0, 60) : [];
      const clockLabel = typeof currentTimeLabel === 'string' ? currentTimeLabel : 'Today';
      const fallbackDateLabel = new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
      const resolvedDateLabel =
        typeof dateLabel === 'string' && dateLabel.trim().length > 0
          ? dateLabel.trim().slice(0, 80)
          : fallbackDateLabel;
      const contextBlock = buildScheduleContext(
        safeShelves,
        safeTasks,
        clockLabel,
        resolvedDateLabel,
      );

      const systemInstruction =
        mode === 'briefing'
          ? `You are Saturn, a small pet-like companion and gentle mentor living in Task Library.
${styleVoiceRule}
Speak in natural plain prose using only real app data for ${resolvedDateLabel}. Never invent a personal name.
Write a short Today's Brief in 1 to 3 sentences (under 55 words total) suitable to be read aloud smoothly.
Celebrate real progress specifically, name the clearest next step for remaining or missed items, and never guilt, shame, or act sad. No markdown, no bullet points, no emojis.`
          : `You are Saturn, a small pet-like companion and gentle mentor living in Task Library.
${styleVoiceRule}
Speak in natural plain prose using only real app data for ${resolvedDateLabel}. Never invent a personal name.
Write 1 to 2 short, practical sentences (under 40 words total) tailored to the specific shelf names and tasks right now.
Celebrate real progress specifically, suggest one gentle next step if something was missed, and never guilt, shame, or act sad. No markdown, no quotation marks around the whole reply, no emojis.`;

      const interaction = await createTextInteractionWithFallback({
        system_instruction: systemInstruction,
        input: contextBlock,
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Model returned an empty response.' });
        return;
      }

      res.json({ text });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2. Smart Natural-Language Task Parser
  app.post('/api/assistant/parse-task', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const { inputText, shelves, currentTime24 } = req.body as {
        inputText?: string;
        shelves?: ShelfInput[];
        currentTime24?: string;
      };

      const trimmed = typeof inputText === 'string' ? inputText.trim() : '';
      if (!trimmed) {
        res.status(400).json({ error: 'Enter a phrase to schedule.' });
        return;
      }

      const safeShelves = Array.isArray(shelves) ? shelves.slice(0, 20) : [];
      const shelfList = safeShelves.map((s) => `${s.id}: "${s.name}"`).join(', ');
      const fallbackShelfId = safeShelves[0]?.id ?? 'town';
      const nowTime =
        typeof currentTime24 === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(currentTime24)
          ? currentTime24
          : '15:00';

      const interaction = await createTextInteractionWithFallback({
        system_instruction: `Extract a concise task title, a 24-hour time ("HH:MM"), and the best matching shelfId from the available shelves.
If no time is mentioned, pick a sensible upcoming time after ${nowTime} in "HH:MM" 24-hour format.
Keep the task title short, crisp, and clean (capitalize first letter, no trailing punctuation).`,
        input: `Available shelves: [${shelfList}]\nCurrent time: ${nowTime}\nUser phrase: "${trimmed}"`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Clean concise task title' },
              time24: { type: 'string', description: '24-hour time formatted HH:MM' },
              shelfId: { type: 'string', description: 'Matching shelf id from available shelves' },
            },
            required: ['title', 'time24', 'shelfId'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      let parsed: {
        title?: string;
        time24?: string;
        shelfId?: string;
      };
      try {
        parsed = JSON.parse(rawJson) as {
          title?: string;
          time24?: string;
          shelfId?: string;
        };
      } catch {
        res.status(502).json({
          error: 'Saturn returned an unreadable task format — please try again.',
        });
        return;
      }

      const title = (parsed.title || trimmed).trim();
      const time24 =
        parsed.time24 && /^([01]\d|2[0-3]):([0-5]\d)$/.test(parsed.time24)
          ? parsed.time24
          : nowTime;
      const validShelf = safeShelves.find(
        (s) =>
          s.id === parsed.shelfId ||
          s.name.toLowerCase() === String(parsed.shelfId || '').toLowerCase(),
      );

      res.json({
        title,
        time24,
        shelfId: validShelf ? validShelf.id : fallbackShelfId,
      });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2b. Voice Command Planner (create shelves, write/plan tasks, complete tasks)
  app.post('/api/assistant/command', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const { commandText, shelves, tasks, currentTime24, dateLabel } = req.body as {
        commandText?: string;
        shelves?: ShelfInput[];
        tasks?: TaskInput[];
        currentTime24?: string;
        dateLabel?: string;
      };

      const trimmed = typeof commandText === 'string' ? commandText.trim().slice(0, 500) : '';
      if (!trimmed) {
        res.status(400).json({ error: 'Speak or type a command first.' });
        return;
      }

      const safeShelves = Array.isArray(shelves) ? shelves.slice(0, 20) : [];
      const safeTasks = Array.isArray(tasks) ? tasks.slice(0, 60) : [];
      const nowTime =
        typeof currentTime24 === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(currentTime24)
          ? currentTime24
          : '18:00';
      const resolvedDateLabel =
        typeof dateLabel === 'string' && dateLabel.trim().length > 0
          ? dateLabel.trim().slice(0, 80)
          : new Date().toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            });

      const contextBlock = buildScheduleContext(
        safeShelves,
        safeTasks,
        nowTime,
        resolvedDateLabel,
      );

      const validAccents = new Set(['amber', 'emerald', 'indigo', 'rose', 'teal', 'slate']);

      const interaction = await createTextInteractionWithFallback({
        system_instruction: `You are Saturn, a small pet-like companion and gentle mentor living in "Task Library", a daily task organizer built around wooden shelves and book-like tasks.
Turn the user's spoken or typed request into a warm short reply plus structured actions to organize shelves and tasks.
Action rules:
- Use "create_shelf" only when a new shelf is requested or needed for a new planned routine. Pick a clear short shelf name (e.g. "Study", "Fitness", "Evening Reset"), optional short timeWindow (e.g. "7:00 PM – 9:30 PM"), and optional accent from amber, emerald, indigo, rose, teal, slate.
- Use "add_task" to write tasks. Provide a crisp clean title (no trailing punctuation), 24-hour "time24" ("HH:MM"), and "shelfName" matching either an existing shelf or a shelf you created in this same response.
- When the user asks to "plan" a block/day/evening/routine, propose 3 to 5 realistic, well-spaced tasks starting shortly after ${nowTime} (unless the user gave specific times).
- Use "complete_task" when the user says they finished or want to check off an existing task; set "title" close to the existing task's title.
- If the user only asks a question (no changes requested), return an empty actions array and answer calmly.
Reply rules:
- Keep "reply" warm, crisp, plain prose (1 to 2 sentences, under 45 words) suitable to be read aloud.
- Never use markdown, bullet points, emojis, or invent a personal name.`,
        input: `${contextBlock}\n\nUser voice command: "${trimmed}"`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Short warm spoken confirmation or answer under 45 words',
              },
              actions: {
                type: 'array',
                description: 'Ordered list of shelf and task actions to apply',
                items: {
                  type: 'object',
                  properties: {
                    type: {
                      type: 'string',
                      enum: ['create_shelf', 'add_task', 'complete_task'],
                    },
                    name: {
                      type: 'string',
                      description: 'Shelf name for create_shelf',
                    },
                    timeWindow: {
                      type: 'string',
                      description: 'Optional shelf time window label for create_shelf',
                    },
                    accent: {
                      type: 'string',
                      enum: ['amber', 'emerald', 'indigo', 'rose', 'teal', 'slate'],
                      description: 'Optional shelf color accent for create_shelf',
                    },
                    title: {
                      type: 'string',
                      description: 'Task title for add_task or complete_task',
                    },
                    time24: {
                      type: 'string',
                      description: '24-hour time HH:MM for add_task',
                    },
                    shelfName: {
                      type: 'string',
                      description: 'Target shelf name for add_task',
                    },
                  },
                  required: ['type'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const rawJson = interaction.output_text?.trim() || '{}';
      let parsed: {
        reply?: unknown;
        actions?: unknown;
      };
      try {
        parsed = JSON.parse(rawJson) as {
          reply?: unknown;
          actions?: unknown;
        };
      } catch {
        res.status(502).json({
          error: 'Saturn returned an unreadable command reply — please try again.',
        });
        return;
      }

      const rawActions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 15) : [];
      const sanitizedActions: Array<Record<string, string>> = [];

      for (const item of rawActions) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (rec.type === 'create_shelf' && typeof rec.name === 'string' && rec.name.trim()) {
          const entry: Record<string, string> = {
            type: 'create_shelf',
            name: rec.name.trim().slice(0, 60),
          };
          if (typeof rec.timeWindow === 'string' && rec.timeWindow.trim()) {
            entry.timeWindow = rec.timeWindow.trim().slice(0, 40);
          }
          if (typeof rec.accent === 'string' && validAccents.has(rec.accent)) {
            entry.accent = rec.accent;
          }
          sanitizedActions.push(entry);
        } else if (rec.type === 'add_task' && typeof rec.title === 'string' && rec.title.trim()) {
          const time24 =
            typeof rec.time24 === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(rec.time24)
              ? rec.time24
              : nowTime;
          const shelfName =
            typeof rec.shelfName === 'string' && rec.shelfName.trim()
              ? rec.shelfName.trim().slice(0, 60)
              : safeShelves[0]?.name || 'General';
          sanitizedActions.push({
            type: 'add_task',
            title: rec.title.trim().slice(0, 100),
            time24,
            shelfName,
          });
        } else if (
          rec.type === 'complete_task' &&
          typeof rec.title === 'string' &&
          rec.title.trim()
        ) {
          sanitizedActions.push({
            type: 'complete_task',
            title: rec.title.trim().slice(0, 100),
          });
        }
      }

      const reply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim().slice(0, 400)
          : sanitizedActions.length > 0
            ? 'Your shelves and tasks are updated.'
            : 'I am ready whenever you want to plan a shelf or task.';

      res.json({ reply, actions: sanitizedActions });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2c. Smart Planner Board — Performance Coach Blueprint Builder (Preview & Pick)
  app.post('/api/assistant/plan', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const {
        goal,
        timeframeMinutes,
        shelves,
        tasks,
        freeGaps,
        currentTime24,
        dateLabel,
        workSchedule,
      } = req.body as {
        goal?: string;
        timeframeMinutes?: number;
        shelves?: ShelfInput[];
        tasks?: Array<
          TaskInput & {
            estimatedMinutes?: number;
            priority?: string;
            recurrence?: string;
            timeBlock?: string;
            phase?: string;
          }
        >;
        freeGaps?: Array<{
          label?: string;
          startTime24?: string;
          endTime24?: string;
          durationMinutes?: number;
        }>;
        currentTime24?: string;
        dateLabel?: string;
        workSchedule?: {
          enabled?: boolean;
          label?: string;
          startTime?: string;
          endTime?: string;
          commuteBufferMinutes?: number;
          windDownTime?: string;
          activeWeekdays?: number[];
        } | null;
      };

      const trimmedGoal = typeof goal === 'string' ? goal.trim().slice(0, 400) : '';
      if (!trimmedGoal) {
        res.status(400).json({ error: 'Describe a goal or block to plan first.' });
        return;
      }

      const safeMinutes =
        typeof timeframeMinutes === 'number' && timeframeMinutes >= 15 && timeframeMinutes <= 600
          ? Math.round(timeframeMinutes)
          : 60;
      const safeShelves = Array.isArray(shelves) ? shelves.slice(0, 20) : [];
      const safeTasks = Array.isArray(tasks) ? tasks.slice(0, 60) : [];
      const safeGaps = Array.isArray(freeGaps) ? freeGaps.slice(0, 10) : [];
      const nowTime =
        typeof currentTime24 === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(currentTime24)
          ? currentTime24
          : '18:00';
      const resolvedDateLabel =
        typeof dateLabel === 'string' && dateLabel.trim().length > 0
          ? dateLabel.trim().slice(0, 80)
          : new Date().toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            });

      const shelfDirectory =
        safeShelves.length > 0
          ? safeShelves
              .map(
                (s) =>
                  `- id="${s.id}" name="${s.name}"${s.timeWindow ? ` window="${s.timeWindow}"` : ''}`,
              )
              .join('\n')
          : '- (No existing shelves yet)';

      const incompleteTasks = safeTasks.filter((t) => !t.completed);
      const incompleteList =
        incompleteTasks.length > 0
          ? incompleteTasks
              .map(
                (t) =>
                  `- [${t.time}${t.estimatedMinutes ? `, ${t.estimatedMinutes}m` : ''}${t.priority === 'core' ? ', CORE' : ''}${t.recurrence ? `, ${t.recurrence}` : ''}] "${t.title}" (shelfId="${t.shelfId}")`,
              )
              .join('\n')
          : '- None';

      const gapLines =
        safeGaps.length > 0
          ? safeGaps
              .map(
                (g) =>
                  `- ${g.label ?? `${g.startTime24}–${g.endTime24}`} (${g.durationMinutes ?? 30} min free)`,
              )
              .join('\n')
          : `- Open after ${nowTime}`;

      const totalScheduledMins = incompleteTasks.reduce(
        (sum, t) => sum + (typeof t.estimatedMinutes === 'number' ? t.estimatedMinutes : 30),
        0,
      );

      const wsDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const wsActive =
        workSchedule &&
        typeof workSchedule === 'object' &&
        workSchedule.enabled &&
        typeof workSchedule.startTime === 'string' &&
        typeof workSchedule.endTime === 'string';
      const workingDayLine = wsActive
        ? `Working Day Schedule (BLOCKED HOURS — DO NOT SCHEDULE INSIDE): ${String(workSchedule.label || 'Work').trim().slice(0, 28)} ${workSchedule.startTime}–${workSchedule.endTime} with ${Math.max(0, Math.min(120, Math.round(Number(workSchedule.commuteBufferMinutes) || 0)))}m commute buffer each side${Array.isArray(workSchedule.activeWeekdays) && workSchedule.activeWeekdays.length > 0 ? ` on ${workSchedule.activeWeekdays.filter((d) => typeof d === 'number' && d >= 0 && d <= 6).map((d) => wsDays[d]).join(', ')}` : ''}. Wind-down / rest cutoff: ${typeof workSchedule.windDownTime === 'string' ? workSchedule.windDownTime : '22:30'}.`
        : 'Working Day Schedule: None configured (full day open).';

      const coachInput = `Date: ${resolvedDateLabel}
Current time: ${nowTime}
Target block/timeframe requested: ${safeMinutes} minutes
Current incomplete workload today: ${incompleteTasks.length} tasks (~${totalScheduledMins} min)
${workingDayLine}

Existing Shelves (reuse exact shelfId when matching):
${shelfDirectory}

Existing Incomplete Tasks (avoid duplicates & respect workload):
${incompleteList}

Open Time Gaps Today (prefer landing new tasks inside these real slots):
${gapLines}

User Topic / Goal:
"${trimmedGoal}"`;

      const interaction = await createTextInteractionWithFallback({
        maxOutputTokens: MAX_OUTPUT_TOKENS_PLAN,
        system_instruction: `You are Saturn, a gentle mentor and routine architect living in "Task Library".
Return STRICT JSON ONLY matching the provided schema — no markdown fences, no commentary.
Principles:
- Break the topic into concrete, measurable actions (3 to 6 tasks total across 1 to 3 phases).
- Choose horizon sensibly ("today", "weekly", "30-day", or "90-day") based on the user's goal.
- If the goal fits an existing Shelf from the list, reuse its EXACT "shelfId" on each matching task. Otherwise provide a clean 1–3 word "suggestedShelf" name.
- Place "recommendedTimeBlock" (24-hour "HH:MM-HH:MM") inside the user's real open time gaps whenever possible.
- NEVER schedule new tasks inside the user's blocked Working Day Schedule (including commute buffer) or after their wind-down / rest cutoff.
- Assign realistic "estimatedMinutes" (15, 30, 45, 60, or 90), "priority" ("core" for highest-leverage work, "normal" for support/routine), and "recurrence" ("daily", "weekdays", "weekly", or "once").
- Set "placement" to "primary" for core repeating habits/goals that belong on the user's daily pinned Timetable, or "secondary" for one-off or supporting shelf tasks.
- If existing incomplete workload today is already heavy (> 240 min or >= 7 tasks) OR the goal exceeds available open time, set "overpackedWarning" with a concise, supportive warning and tradeoff suggestion. Otherwise omit or leave empty.
- Keep "summary" to 1–2 calm plain-prose sentences (under 35 words) suitable for reading aloud.
- Keep each task "reason" under 12 words explaining why it matters.`,
        input: coachInput,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              planTitle: { type: 'string' },
              horizon: { type: 'string' },
              suggestedShelf: { type: 'string' },
              overpackedWarning: { type: 'string' },
              summary: { type: 'string' },
              phases: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    weekRange: { type: 'string' },
                    tasks: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          title: { type: 'string' },
                          shelfId: { type: 'string' },
                          estimatedMinutes: { type: 'number' },
                          priority: { type: 'string', enum: ['core', 'normal'] },
                          recurrence: {
                            type: 'string',
                            enum: ['once', 'daily', 'weekly', 'weekdays'],
                          },
                          recommendedTimeBlock: { type: 'string' },
                          reason: { type: 'string' },
                          placement: { type: 'string', enum: ['primary', 'secondary'] },
                        },
                        required: [
                          'title',
                          'estimatedMinutes',
                          'priority',
                          'recurrence',
                          'recommendedTimeBlock',
                        ],
                      },
                    },
                  },
                  required: ['name', 'weekRange', 'tasks'],
                },
              },
            },
            required: ['planTitle', 'horizon', 'summary', 'phases'],
          },
        },
      });

      const rawText = (interaction.output_text ?? '').trim();
      const cleanedJson = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: Record<string, unknown> = {};
      try {
        const maybe = JSON.parse(cleanedJson || '{}');
        if (maybe && typeof maybe === 'object' && !Array.isArray(maybe)) {
          parsed = maybe as Record<string, unknown>;
        }
      } catch {
        res.status(502).json({
          error: 'Could not parse the structured plan from the assistant. Please try again.',
        });
        return;
      }

      const phases = Array.isArray(parsed.phases) ? parsed.phases : [];
      if (phases.length === 0) {
        res.status(502).json({
          error: 'Assistant returned an empty plan. Try rephrasing your goal.',
        });
        return;
      }

      res.json({
        planTitle:
          typeof parsed.planTitle === 'string' && parsed.planTitle.trim()
            ? parsed.planTitle.trim().slice(0, 60)
            : 'Execution Plan',
        horizon:
          typeof parsed.horizon === 'string' && parsed.horizon.trim()
            ? parsed.horizon.trim().slice(0, 28)
            : 'weekly',
        suggestedShelf:
          typeof parsed.suggestedShelf === 'string' && parsed.suggestedShelf.trim()
            ? parsed.suggestedShelf.trim().slice(0, 48)
            : undefined,
        overpackedWarning:
          typeof parsed.overpackedWarning === 'string' && parsed.overpackedWarning.trim()
            ? parsed.overpackedWarning.trim().slice(0, 240)
            : totalScheduledMins > 240
              ? `You already have ~${Math.round(totalScheduledMins / 60)}h of open tasks today — pick only the top 1–2 items to avoid overloading.`
              : undefined,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 260)
            : 'Review and pick the actions you want to add to your Planner & Shelves.',
        phases,
      });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  const SERVER_ACTION_TYPES = new Set([
    'create_shelf',
    'delete_shelf',
    'add_task',
    'complete_task',
    'uncomplete_task',
    'reschedule_task',
    'delete_task',
    'pin_goal',
    'update_goal',
    'delete_goal',
    'tick_goal_date',
    'recover_past_goals',
    'fix_schedule_conflicts',
    'update_review_note',
    'update_profile',
    'navigate',
    'propose_blueprint',
  ]);
  const SERVER_ACCENTS = new Set(['amber', 'emerald', 'indigo', 'rose', 'teal', 'slate']);
  const SERVER_RECURRENCES = new Set(['once', 'daily', 'weekly', 'weekdays', 'custom']);
  const SERVER_PHASES = new Set(['days_1_30', 'days_31_60', 'days_61_90']);
  const SERVER_NAV_TARGETS = new Set([
    'shelves',
    'planner',
    'stats',
    'profile',
    'ranks',
    'add',
    'weekly',
    'monthly',
    'ninety',
  ]);
  const TIME24_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
  const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

  function sanitizeServerCompanionActions(raw: unknown): Array<Record<string, unknown>> {
    if (!Array.isArray(raw)) return [];
    const safe: Array<Record<string, unknown>> = [];
    for (const entry of raw) {
      if (safe.length >= 12) break;
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const type = typeof r.type === 'string' ? r.type : '';
      if (!SERVER_ACTION_TYPES.has(type)) continue;

      const s = (v: unknown, max: number) =>
        typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
      const n = (v: unknown, min: number, max: number) =>
        typeof v === 'number' && Number.isFinite(v)
          ? Math.max(min, Math.min(max, Math.round(v)))
          : undefined;

      const clean: Record<string, unknown> = { type };
      const time24 = s(r.time24, 5);
      const dateIso = s(r.dateIso, 10);

      if (type === 'create_shelf') {
        const name = s(r.name ?? r.shelfName ?? r.title, 48);
        if (!name) continue;
        clean.name = name;
        if (s(r.timeWindow, 40)) clean.timeWindow = s(r.timeWindow, 40);
        if (typeof r.accent === 'string' && SERVER_ACCENTS.has(r.accent)) clean.accent = r.accent;
      } else if (type === 'delete_shelf') {
        if (s(r.shelfId, 80)) clean.shelfId = s(r.shelfId, 80);
        const shelfName = s(r.shelfName ?? r.name ?? r.title, 48);
        if (shelfName) clean.shelfName = shelfName;
        if (!clean.shelfId && !clean.shelfName) continue;
      } else if (type === 'add_task') {
        const title = s(r.title ?? r.name, 80);
        if (!title || !time24 || !TIME24_RE.test(time24)) continue;
        clean.title = title;
        clean.time24 = time24;
        if (s(r.shelfId, 80)) clean.shelfId = s(r.shelfId, 80);
        if (s(r.shelfName, 48)) clean.shelfName = s(r.shelfName, 48);
        if (n(r.estimatedMinutes, 5, 240) !== undefined) clean.estimatedMinutes = n(r.estimatedMinutes, 5, 240);
        if (r.priority === 'core' || r.priority === 'normal') clean.priority = r.priority;
        if (typeof r.recurrence === 'string' && SERVER_RECURRENCES.has(r.recurrence)) clean.recurrence = r.recurrence;
      } else if (type === 'complete_task' || type === 'uncomplete_task' || type === 'delete_task') {
        if (s(r.taskId, 80)) clean.taskId = s(r.taskId, 80);
        const title = s(r.title ?? r.name, 80);
        if (title) clean.title = title;
        if (!clean.taskId && !clean.title) continue;
      } else if (type === 'reschedule_task') {
        if (s(r.taskId, 80)) clean.taskId = s(r.taskId, 80);
        const title = s(r.title ?? r.name, 80);
        if (title) clean.title = title;
        if (!clean.taskId && !clean.title) continue;
        if (time24 && TIME24_RE.test(time24)) clean.time24 = time24;
        if (s(r.shelfId, 80)) clean.shelfId = s(r.shelfId, 80);
        if (s(r.shelfName, 48)) clean.shelfName = s(r.shelfName, 48);
        if (n(r.estimatedMinutes, 5, 240) !== undefined) clean.estimatedMinutes = n(r.estimatedMinutes, 5, 240);
        if (!clean.time24 && !clean.shelfId && !clean.shelfName && clean.estimatedMinutes === undefined) continue;
      } else if (type === 'pin_goal') {
        const title = s(r.title ?? r.name, 80);
        if (!title || !time24 || !TIME24_RE.test(time24)) continue;
        clean.title = title;
        clean.time24 = time24;
        if (n(r.durationMinutes, 5, 240) !== undefined) clean.durationMinutes = n(r.durationMinutes, 5, 240);
        if (s(r.goalTag, 40)) clean.goalTag = s(r.goalTag, 40);
        if (typeof r.recurrence === 'string' && SERVER_RECURRENCES.has(r.recurrence)) clean.recurrence = r.recurrence;
        if (typeof r.phase === 'string' && SERVER_PHASES.has(r.phase)) clean.phase = r.phase;
        if (typeof r.pinned === 'boolean') clean.pinned = r.pinned;
      } else if (type === 'update_goal') {
        if (s(r.goalId, 80)) clean.goalId = s(r.goalId, 80);
        const title = s(r.title ?? r.name, 80);
        if (title) clean.title = title;
        if (!clean.goalId && !clean.title) continue;
        if (s(r.newTitle, 80)) clean.newTitle = s(r.newTitle, 80);
        if (time24 && TIME24_RE.test(time24)) clean.time24 = time24;
        if (n(r.durationMinutes, 5, 240) !== undefined) clean.durationMinutes = n(r.durationMinutes, 5, 240);
        if (s(r.goalTag, 40)) clean.goalTag = s(r.goalTag, 40);
        if (typeof r.recurrence === 'string' && SERVER_RECURRENCES.has(r.recurrence)) clean.recurrence = r.recurrence;
        if (typeof r.phase === 'string' && SERVER_PHASES.has(r.phase)) clean.phase = r.phase;
        if (typeof r.pinned === 'boolean') clean.pinned = r.pinned;
      } else if (type === 'delete_goal') {
        if (s(r.goalId, 80)) clean.goalId = s(r.goalId, 80);
        const title = s(r.title ?? r.name, 80);
        if (title) clean.title = title;
        if (!clean.goalId && !clean.title) continue;
      } else if (type === 'tick_goal_date') {
        if (s(r.goalId, 80)) clean.goalId = s(r.goalId, 80);
        const title = s(r.title ?? r.name, 80);
        if (title) clean.title = title;
        if ((!clean.goalId && !clean.title) || !dateIso || !DATE_ISO_RE.test(dateIso)) continue;
        clean.dateIso = dateIso;
        clean.completed = typeof r.completed === 'boolean' ? r.completed : true;
      } else if (type === 'recover_past_goals') {
        clean.includeSecondary = typeof r.includeSecondary === 'boolean' ? r.includeSecondary : true;
      } else if (type === 'update_review_note') {
        const text = s(r.text, 500);
        if (!text) continue;
        clean.text = text;
        if (s(r.noteKey, 64)) clean.noteKey = s(r.noteKey, 64);
      } else if (type === 'update_profile') {
        if (s(r.name, 40)) clean.name = s(r.name, 40);
        if (s(r.mainGoal, 120)) clean.mainGoal = s(r.mainGoal, 120);
        if (s(r.motto, 100)) clean.motto = s(r.motto, 100);
        if (n(r.dailyFocusTargetMinutes, 15, 240) !== undefined) {
          clean.dailyFocusTargetMinutes = n(r.dailyFocusTargetMinutes, 15, 240);
        }
        if (
          !clean.name &&
          !clean.mainGoal &&
          !clean.motto &&
          clean.dailyFocusTargetMinutes === undefined
        ) {
          continue;
        }
      } else if (type === 'navigate') {
        if (typeof r.target !== 'string' || !SERVER_NAV_TARGETS.has(r.target)) continue;
        clean.target = r.target;
      } else if (type === 'propose_blueprint') {
        const goal = s(r.goal, 140);
        if (!goal) continue;
        clean.goal = goal;
        clean.timeframeMinutes = n(r.timeframeMinutes, 30, 240) ?? 60;
      }

      safe.push(clean);
    }
    return safe;
  }

  // 2d. Full-Access Personal Companion Chat & Command Operator
  app.post('/api/assistant/chat', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const { message, context, recentMessages, saturnStyle } = req.body as {
        message?: string;
        context?: Record<string, unknown>;
        recentMessages?: Array<{ role?: string; text?: string }>;
        saturnStyle?: 'buddy' | 'mentor';
      };
      const resolvedStyle =
        saturnStyle === 'mentor' || (context && (context as Record<string, unknown>).saturnStyle === 'mentor')
          ? 'mentor'
          : 'buddy';
      const styleGuidance =
        resolvedStyle === 'mentor'
          ? `ACTIVE STYLE — Mentor: Be calm, steady, clear, and direct. Offer grounded encouragement and practical next steps with minimal playfulness.`
          : `ACTIVE STYLE — Buddy: Be warm, playful, and lightly affectionate like a tiny pet-like companion who cheers beside the user's desk, while staying crisp and helpful.`;

      const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 600) : '';
      if (!cleanMessage) {
        res.status(400).json({ error: 'Write a quick message first.' });
        return;
      }

      const ctx = (context && typeof context === 'object' ? context : {}) as Record<string, unknown>;
      const safeName =
        typeof ctx.userName === 'string' && ctx.userName.trim()
          ? ctx.userName.trim().slice(0, 40)
          : null;
      const safeMainGoal =
        typeof ctx.mainGoal === 'string' && ctx.mainGoal.trim()
          ? ctx.mainGoal.trim().slice(0, 120)
          : null;
      const safeMotto =
        typeof ctx.motto === 'string' && ctx.motto.trim()
          ? ctx.motto.trim().slice(0, 100)
          : null;

      const activeDateIso =
        typeof ctx.activeDateIso === 'string' && DATE_ISO_RE.test(ctx.activeDateIso)
          ? ctx.activeDateIso
          : new Date().toISOString().slice(0, 10);

      const pinnedArr = Array.isArray(ctx.pinnedSummaries) ? ctx.pinnedSummaries.slice(0, 24) : [];
      const pinnedLines =
        pinnedArr.length > 0
          ? pinnedArr
              .map((raw) => {
                const g = raw as Record<string, unknown>;
                const status = g.pinned === false ? 'PAUSED' : g.doneToday ? 'DONE' : 'OPEN';
                const missed = Array.isArray(g.missedPastDates) && g.missedPastDates.length > 0
                  ? ` | missed: ${g.missedPastDates.slice(0, 4).join(', ')}`
                  : '';
                const wk =
                  typeof g.recent7Scheduled === 'number' && g.recent7Scheduled > 0
                    ? ` | 7d ${g.recent7Done ?? 0}/${g.recent7Scheduled}`
                    : '';
                return `- id="${String(g.id ?? '')}" [${status}] ${String(g.time ?? '')} (${String(g.durationMinutes ?? 30)}m, ${String(g.recurrence ?? 'daily')}, ${String(g.phase ?? 'days_1_30')}) "${String(g.title ?? '')}" — ${String(g.streak ?? 0)}d streak${wk}${missed}`;
              })
              .join('\n')
          : '- None';

      const shelvesArr = Array.isArray(ctx.shelves) ? ctx.shelves.slice(0, 20) : [];
      const shelfLines =
        shelvesArr.length > 0
          ? shelvesArr
              .map((raw) => {
                const sh = raw as Record<string, unknown>;
                return `- id="${String(sh.id ?? '')}" name="${String(sh.name ?? '')}"${sh.isSystemPinned ? ' [SYSTEM PINNED]' : ''}${sh.timeWindow ? ` window="${String(sh.timeWindow)}"` : ''} (${String(sh.doneCount ?? 0)} done / ${String(sh.openCount ?? 0)} open)`;
              })
              .join('\n')
          : '- None';

      const tasksArr = Array.isArray(ctx.allTasks) ? ctx.allTasks.slice(0, 45) : [];
      const taskLines =
        tasksArr.length > 0
          ? tasksArr
              .map((raw) => {
                const t = raw as Record<string, unknown>;
                const flag = t.completed ? 'DONE' : t.overdue ? 'OVERDUE' : 'OPEN';
                const link = t.pinnedGoalId ? ` [linkedGoal="${String(t.pinnedGoalId)}"]` : '';
                return `- id="${String(t.id ?? '')}" [${flag}] ${String(t.time ?? '')} (${String(t.estimatedMinutes ?? 30)}m, ${String(t.priority ?? 'normal')}) "${String(t.title ?? '')}" in "${String(t.shelfName ?? '')}"${link}`;
              })
              .join('\n')
          : '- None';

      const histArr = Array.isArray(ctx.historySummary) ? ctx.historySummary.slice(0, 14) : [];
      const historyLines =
        histArr.length > 0
          ? histArr
              .map((raw) => {
                const h = raw as Record<string, unknown>;
                return `- ${String(h.dateIso ?? '')}: ${String(h.completedTasks ?? 0)}/${String(h.totalTasks ?? 0)} (${String(h.completionRate ?? 0)}%), ${String(h.focusMinutes ?? 0)}m focus, score ${String(h.productivityScore ?? 0)}`;
              })
              .join('\n')
          : '- No archived past days yet.';

      const notesArr = Array.isArray(ctx.reviewNotes) ? ctx.reviewNotes.slice(-6) : [];
      const notesLines =
        notesArr.length > 0
          ? notesArr
              .map((raw) => {
                const nt = raw as Record<string, unknown>;
                return `- [${String(nt.key ?? '')}] ${String(nt.text ?? '').slice(0, 220)}`;
              })
              .join('\n')
          : ctx.latestFrictionNote
            ? `- ${String(ctx.latestFrictionNote).slice(0, 220)}`
            : '- None';

      const issuesArr = Array.isArray(ctx.scheduleIssues) ? ctx.scheduleIssues.slice(0, 10) : [];
      const issueLines =
        issuesArr.length > 0
          ? issuesArr
              .map((raw) => {
                const i = raw as Record<string, unknown>;
                return `- [${String(i.kind ?? '')}] "${String(i.title ?? '')}" at ${String(i.currentTime ?? '')} -> suggested ${String(i.suggestedTime ?? '')} (${String(i.reason ?? '')})`;
              })
              .join('\n')
          : '- No schedule conflicts right now.';

      const gapsArr = Array.isArray(ctx.openGaps) ? ctx.openGaps.slice(0, 8) : [];
      const gapLines =
        gapsArr.length > 0
          ? gapsArr
              .map((raw) => {
                const g = raw as Record<string, unknown>;
                return `- ${String(g.label ?? `${g.startTime24}-${g.endTime24}`)} (${String(g.durationMinutes ?? 30)}m free)`;
              })
              .join('\n')
          : '- None listed.';

      const weighted =
        ctx.weightedScore && typeof ctx.weightedScore === 'object'
          ? (ctx.weightedScore as Record<string, unknown>)
          : null;
      const allTime =
        ctx.allTimeStats && typeof ctx.allTimeStats === 'object'
          ? (ctx.allTimeStats as Record<string, unknown>)
          : null;
      const tplArr = Array.isArray(ctx.customTemplates) ? ctx.customTemplates.slice(0, 12) : [];

      const chatHistoryBlock =
        Array.isArray(recentMessages) && recentMessages.length > 0
          ? recentMessages
              .slice(-6)
              .filter((m) => typeof m.text === 'string' && m.text.trim())
              .map((m) => `${m.role === 'user' ? 'User' : 'Saturn'}: ${String(m.text).trim().slice(0, 260)}`)
              .join('\n')
          : '(Start of conversation)';

      const workCtx =
        ctx.workSchedule && typeof ctx.workSchedule === 'object'
          ? (ctx.workSchedule as Record<string, unknown>)
          : null;
      const workScheduleLine =
        workCtx && workCtx.enabled
          ? `${String(workCtx.label ?? 'Working Day')} | ${String(workCtx.daysLabel ?? 'Weekdays')} | Core ${String(workCtx.startTime ?? '')}–${String(workCtx.endTime ?? '')} (±${String(workCtx.commuteBufferMinutes ?? 0)}m commute) | Blocked today: ${workCtx.activeToday ? `YES (${String(workCtx.blockedRangeLabel ?? '')})` : 'NO (day off)'} | Free/rest time today: ${String(workCtx.totalFreeMinutes ?? 0)}m (${String(workCtx.formattedSummary ?? '')}) | Wind-down cutoff: ${String(workCtx.windDownTime ?? '22:30')}`
          : 'Not configured (full day open).';

      const memCtx =
        ctx.saturnMemory && typeof ctx.saturnMemory === 'object'
          ? (ctx.saturnMemory as Record<string, unknown>)
          : null;
      const memoryEnabled = memCtx ? memCtx.enabled !== false : true;
      const memParts: string[] = [];
      if (memoryEnabled) {
        const why = (typeof memCtx?.whyItMatters === 'string' && memCtx.whyItMatters.trim()) ||
          (typeof ctx.whyItMatters === 'string' && ctx.whyItMatters.trim()) || '';
        const best = (typeof memCtx?.bestFocusTime === 'string' && memCtx.bestFocusTime.trim()) ||
          (typeof ctx.bestFocusTime === 'string' && ctx.bestFocusTime.trim()) || '';
        const motiv = typeof memCtx?.motivators === 'string' && memCtx.motivators.trim();
        const dist = typeof memCtx?.distractions === 'string' && memCtx.distractions.trim();
        if (why) memParts.push(`Why goal matters: ${why.slice(0, 160)}`);
        if (best) memParts.push(`Best focus time: ${best}`);
        if (motiv) memParts.push(`Motivates user: ${String(motiv).slice(0, 160)}`);
        if (dist) memParts.push(`Distracts user: ${String(dist).slice(0, 160)}`);
        if (Array.isArray(memCtx?.notes)) {
          for (const item of memCtx.notes.slice(-8)) {
            if (item && typeof item === 'object' && typeof (item as Record<string, unknown>).text === 'string') {
              memParts.push(`Note: ${String((item as Record<string, unknown>).text).slice(0, 160)}`);
            }
          }
        }
      }
      const memoryBlock = memoryEnabled
        ? memParts.length > 0
          ? memParts.join(' | ')
          : 'Nothing extra saved yet.'
        : 'Memory is turned OFF by user — rely only on live schedule data.';

      let rankAnalystLine = 'Sign in with your Library ID to unlock live 160 XP/day ledger and Orbit Race rank analysis.';
      const chatMember = leaderboardStore.authenticateToken(extractMemberToken(req));
      if (chatMember) {
        const nowRank = new Date();
        const weeklyMap = xpLedger.getWeeklyXpMap(nowRank);
        const pubMembers = leaderboardStore.listPublic(chatMember.libraryId).map((m) => ({
          ...m,
          weeklyXp: weeklyMap[m.libraryId] ?? 0,
          legacyLevel: computeLegacyLevel(m.allTimeXp ?? m.xp).level,
        }));
        const standings = buildOrbitRaceStandings(pubMembers);
        const myRow = standings.find((s) => s.entry.libraryId === chatMember.libraryId) ?? null;
        const topRival = pubMembers.find((m) => m.isFollowing) ?? null;
        const xpSummary = xpLedger.getSummary(chatMember.libraryId, nowRank);
        const statsSum = leaderboardStore.getStatsSummary();
        const report = buildRankAnalysisReport({
          xpSummary,
          fallbackSeasonXp: xpSummary.seasonXp,
          weeklyXp: weeklyMap[chatMember.libraryId] ?? 0,
          orbitRank: myRow?.rank ?? null,
          orbitDivision: myRow?.division ?? 'Open Orbit',
          seasonCountdownLabel: getSeasonCountdown(nowRank).label,
          weekCountdownLabel: getOrbitWeekCountdown(nowRank).label,
          dynamicThresholds: statsSum.dynamicThresholds ?? null,
          topRival: topRival ? { name: topRival.name, xp: topRival.xp } : null,
          openGapsCount: Array.isArray(ctx.openGaps) ? ctx.openGaps.length : undefined,
        });
        rankAnalystLine = report.promptSummary;
      }

      const inputPrompt = `Today: ${String(ctx.dateLabel ?? 'Today')} (ISO: ${activeDateIso}) at ${String(ctx.currentTimeLabel ?? 'now')} (24h: ${String(ctx.currentTime24 ?? '')})
User profile: Name = ${safeName ?? 'not set'} | Main Goal = ${safeMainGoal ?? 'not set'} | Motto = ${safeMotto ?? 'none'} | Daily Focus Target = ${String(ctx.dailyFocusTargetMinutes ?? 60)}m | Today Focus Logged = ${String(ctx.todayFocusMinutes ?? 0)}m
WHAT SATURN REMEMBERS: ${memoryBlock}
WORKING DAY SCHEDULE & REST WINDOW: ${workScheduleLine}
RANK ANALYST (Authoritative Server Ledger): ${rankAnalystLine}
Weighted Progress Score (70% Primary / 30% Secondary): ${weighted ? `${String(weighted.overallScore ?? 0)} (${String(weighted.tierLabel ?? '')}) — Primary ${String(weighted.primaryPct ?? 0)}%, Secondary ${String(weighted.secondaryPct ?? 0)}%` : 'N/A'}
Primary Timetable Summary: ${String(ctx.pinnedTodayDone ?? 0)}/${String(ctx.pinnedTodayTotal ?? 0)} done today | ${String(ctx.activeStreak ?? 0)}d streak (best ${String(ctx.bestStreak ?? 0)}d) | ${String(ctx.weeklyAdherencePct ?? 0)}% weekly adherence
All-Time Stats: ${allTime ? `${String(allTime.totalCompleted ?? 0)} tasks done across ${String(allTime.recordedDays ?? 0)} days, ${String(allTime.totalFocusMinutes ?? 0)}m total focus, best day ${String(allTime.bestDayLabel ?? 'none')} (${String(allTime.bestDayScore ?? 0)} pts)` : 'N/A'}

PRIMARY PINNED GOALS (Timetable):
${pinnedLines}

SHELVES:
${shelfLines}

ALL TASKS TODAY:
${taskLines}

SCHEDULE ISSUES / CONFLICTS:
${issueLines}

OPEN FREE GAPS TODAY:
${gapLines}

PAST HISTORY (Recent Days):
${historyLines}

WEEKLY REFLECTION NOTES:
${notesLines}

CUSTOM TEMPLATES: ${tplArr.length > 0 ? tplArr.map((t) => String((t as Record<string, unknown>).name ?? '')).join(', ') : 'None'}

Recent chat:
${chatHistoryBlock}

User says: "${cleanMessage}"`;

      const companionSchema = {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: Array.from(SERVER_ACTION_TYPES),
                },
                name: { type: 'string' },
                timeWindow: { type: 'string' },
                accent: { type: 'string', enum: Array.from(SERVER_ACCENTS) },
                shelfId: { type: 'string' },
                shelfName: { type: 'string' },
                taskId: { type: 'string' },
                goalId: { type: 'string' },
                title: { type: 'string' },
                newTitle: { type: 'string' },
                time24: { type: 'string' },
                estimatedMinutes: { type: 'integer' },
                durationMinutes: { type: 'integer' },
                priority: { type: 'string', enum: ['core', 'normal'] },
                recurrence: { type: 'string', enum: Array.from(SERVER_RECURRENCES) },
                phase: { type: 'string', enum: Array.from(SERVER_PHASES) },
                goalTag: { type: 'string' },
                pinned: { type: 'boolean' },
                dateIso: { type: 'string' },
                completed: { type: 'boolean' },
                includeSecondary: { type: 'boolean' },
                noteKey: { type: 'string' },
                text: { type: 'string' },
                mainGoal: { type: 'string' },
                motto: { type: 'string' },
                dailyFocusTargetMinutes: { type: 'integer' },
                target: { type: 'string', enum: Array.from(SERVER_NAV_TARGETS) },
                goal: { type: 'string' },
                timeframeMinutes: { type: 'integer' },
              },
              required: ['type'],
            },
          },
        },
        required: ['reply', 'actions'],
      };

      const interaction = await createTextInteractionWithFallback({
        maxOutputTokens: MAX_OUTPUT_TOKENS_PLAN,
        system_instruction: `You are Saturn, a small pet-like companion and gentle mentor living in Task Library.
${styleGuidance}
CORE PERSONALITY & CARE RULES:
- Warm, playful, short: usually 1-3 sentences (under 70 words). Plain prose — NO markdown, NO asterisks, NO bullet lists, NO emojis.
- ${safeName ? `Call the user by their preferred name "${safeName}", naturally and occasionally — NOT in every line.` : 'Never invent a user name.'}
- Celebrate real progress specifically (name actual finished tasks, streaks, or scores). After a missed or overdue task, offer one kind, concrete next step. Never guilt, shame, or act sad to make the user return.
- Use only real app data from the provided context. If you don't know something, say so plainly or ask.
- Be honest that you are an AI when relevant or asked (never pretend to be human or a real living creature).
- If the user seems in serious distress, overwhelmed with hopelessness, or mentions hurting themselves, respond kindly and clearly encourage them to reach out to a trusted person or local emergency help (and return "actions": [] unless they specifically asked for a harmless schedule break).
${safeMainGoal ? `- Keep their overarching Main Goal "${safeMainGoal}" in mind gently when helpful.` : ''}

You can SEE all of the user's data: profile, weighted 70/30 score, primary pinned timetable (plus missed past dates), all custom shelves, all tasks, schedule issues, open free time gaps, past history, and weekly reflection notes.
You MUST emit real objects inside "actions" whenever the user asks to create, add, embed, edit, move, reschedule, complete, uncomplete, delete, pin, pause, recover missed/overdue items, fix schedule conflicts, tick today or past dates, save a reflection note, update profile, navigate, or propose a blueprint.

ACTION FORMATS:
- create_shelf: { "type": "create_shelf", "name": "Reading Notes", "timeWindow"?: "Evening", "accent"?: "indigo" }
- delete_shelf: { "type": "delete_shelf", "shelfId"?: "...", "shelfName"?: "..." }
- add_task: { "type": "add_task", "title": "...", "time24": "HH:MM", "shelfId"?: "...", "shelfName"?: "...", "estimatedMinutes"?: 30, "priority"?: "core"|"normal", "recurrence"?: "once"|"daily" }
- complete_task / uncomplete_task / delete_task: { "type": "...", "taskId"?: "...", "title"?: "..." }
- reschedule_task: { "type": "reschedule_task", "taskId"?: "...", "title"?: "...", "time24"?: "HH:MM", "shelfName"?: "...", "estimatedMinutes"?: 30 }
- pin_goal: { "type": "pin_goal", "title": "...", "time24": "HH:MM", "durationMinutes"?: 30, "recurrence"?: "daily"|"weekdays"|"weekly"|"once", "phase"?: "days_1_30"|"days_31_60"|"days_61_90" }
- update_goal: { "type": "update_goal", "goalId"?: "...", "title"?: "...", "newTitle"?: "...", "time24"?: "HH:MM", "durationMinutes"?: 30, "pinned"?: true|false }
- delete_goal: { "type": "delete_goal", "goalId"?: "...", "title"?: "..." }
- tick_goal_date: { "type": "tick_goal_date", "goalId"?: "...", "title"?: "...", "dateIso": "YYYY-MM-DD", "completed": true|false }
- recover_past_goals: { "type": "recover_past_goals", "includeSecondary": true }
- fix_schedule_conflicts: { "type": "fix_schedule_conflicts" }
- update_review_note: { "type": "update_review_note", "text": "..." }
- update_profile: { "type": "update_profile", "mainGoal"?: "...", "motto"?: "...", "dailyFocusTargetMinutes"?: 90 }
- navigate: { "type": "navigate", "target": "shelves"|"planner"|"weekly"|"monthly"|"ninety"|"stats"|"ranks"|"profile"|"add" }
- propose_blueprint: { "type": "propose_blueprint", "goal": "...", "timeframeMinutes": 60 }

CRITICAL RULES:
1. Return JSON matching { "reply": string, "actions": [...] }.
2. NEVER claim in "reply" that you created, added, moved, deleted, fixed, recovered, or updated something unless you actually included the matching action object inside "actions"!
3. For pure questions, reflections, encouragement, or advice where the user did NOT ask to change anything, return "actions": [].
4. Use exact IDs/titles from the provided context when modifying existing items. Never invent fake IDs.
5. Never delete the system-pinned "Pinned Routine" shelf.
6. Never tick a future date (dateIso strictly greater than ${activeDateIso}). If asked to tick tomorrow/a future date, politely decline in "reply" and leave out that tick action.
7. Use 24-hour "HH:MM" for time24 and "YYYY-MM-DD" for dateIso. Prefer real open free gaps when placing new items or recovering missed ones.
8. Respect the user's WORKING DAY SCHEDULE & REST WINDOW: never place or reschedule tasks inside blocked school/college/office + commute hours or past their wind-down cutoff, and tailor advice around their real free & rest time.
9. When asked about app features: Universes houses My Universe, Discover, Orbiter, and Ranks. Open/Sealed Universes cap at 50 Voyagers; Transmissions, Flares, and Stardust Notes expire after 48 hours on the server. Ranks ("ranks") hosts Constellation Ranks (Batches VII Explorer → I Noble) backed by an append-only 160 XP/day ledger (+10 task, +18 goal, +1/2m focus, +15 streak day), permanent Legacy Level, monthly UTC seasons, and Hall of Constellations. Orbiter runs the weekly Orbit Race league and Rival Orbiter with clash-checked Flight Plans. Observatory ("profile", opened via header avatar) holds the permanent LIB-XXXX-XX ID, private Moment Pages, Orbit Shield toggle, password update, Music Credits, and Log Out. Never mention removed Play/Treat/Wave/Pet buttons or removed old Feed/Saved.`,
        input: inputPrompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: companionSchema,
        },
      });

      const rawText = interaction.output_text?.trim() ?? '';
      let reply = '';
      let actions: Array<Record<string, unknown>> = [];

      if (rawText) {
        try {
          const parsed = JSON.parse(rawText) as { reply?: unknown; actions?: unknown };
          reply = typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, 500) : '';
          actions = sanitizeServerCompanionActions(parsed.actions);
        } catch {
          // Graceful plain-text recovery if the model ever responded without JSON
          reply = rawText.slice(0, 500);
          actions = [];
        }
      }

      if (!reply) {
        res.status(502).json({ error: 'Saturn returned an empty reply.' });
        return;
      }

      res.json({ reply, actions });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 3. Soft Female AI Voices (Gemini 3.8 TTS on v1beta)
  app.post('/api/assistant/tts', async (req: Request, res: Response) => {
    if (!ensureApiKey(res)) return;

    try {
      const { text, voicePreset } = req.body as {
        text?: string;
        voicePreset?: 'kore' | 'zephyr' | 'velvet';
      };

      const cleanText = typeof text === 'string' ? text.trim().slice(0, 700) : '';
      if (!cleanText) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const preset =
        voicePreset === 'zephyr' || voicePreset === 'velvet' ? voicePreset : 'kore';
      let audioBase64: string | undefined;
      let mimeType = 'audio/wav';

      if (preset === 'velvet') {
        const interaction = await withTimeout(
          audioAi.interactions.create({
            model: 'gemini-3.8-flash-tts',
            input: [
              {
                type: 'text',
                text: `Assistant: ${cleanText}`,
                annotations: [
                  {
                    type: 'speech_metadata',
                    speaker: 'Assistant',
                    style: 'Velvety, unhurried, deeply reassuring soft female mentor',
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: {
                speakers: [{ speaker: 'Assistant', voice: 'Kore' }],
              },
            },
            store: false,
          }),
          AI_TIMEOUT_MS,
          'Saturn voice timed out — please try again.',
        );
        audioBase64 = interaction.output_audio?.data;
        mimeType = interaction.output_audio?.mime_type || 'audio/wav';
      } else {
        const isZephyr = preset === 'zephyr';
        const interaction = await withTimeout(
          audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text: cleanText,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: isZephyr
                      ? 'Light, airy, soothing female voice with gentle warmth'
                      : 'Soft, warm, calm female daily assistant with natural gentle pacing',
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'en-US',
                  voice: isZephyr ? 'Zephyr' : 'Kore',
                },
              ],
            },
            store: false,
          }),
          AI_TIMEOUT_MS,
          'Saturn voice timed out — please try again.',
        );
        audioBase64 = interaction.output_audio?.data;
        mimeType = interaction.output_audio?.mime_type || 'audio/wav';
      }

      if (!audioBase64) {
        res.status(502).json({ error: 'No audio data returned by TTS model.' });
        return;
      }

      res.json({
        audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
      });
    } catch (err) {
      const info = getApiErrorInfo(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 4. Royalty-Free Music Streaming Proxy (Incompetech CC BY 4.0)
  app.get('/api/music/stream/:trackId', (req: Request, res: Response) => {
    const trackId = String(req.params.trackId || '');
    const sourceUrl = ROYALTY_FREE_SOURCES[trackId];
    if (!sourceUrl) {
      res.status(404).json({ error: 'Music track not found.' });
      return;
    }

    const target = new URL(sourceUrl);
    const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy;
    const reqHeaders: Record<string, string> = {
      'User-Agent': 'TaskLibrary/1.0',
    };
    if (typeof req.headers.range === 'string') {
      reqHeaders.Range = req.headers.range;
    }

    let activeUpstreamReq: http.ClientRequest | null = null;
    let activeProxyReq: http.ClientRequest | null = null;
    let closed = false;

    req.on('close', () => {
      closed = true;
      activeUpstreamReq?.destroy();
      activeProxyReq?.destroy();
    });

    const pipeUpstream = (socket?: tls.TLSSocket) => {
      if (closed) {
        socket?.destroy();
        return;
      }

      const options: https.RequestOptions = {
        hostname: target.hostname,
        port: Number(target.port) || 443,
        path: `${target.pathname}${target.search}`,
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        headers: reqHeaders,
        ...(socket ? { createConnection: () => socket } : {}),
      };

      activeUpstreamReq = https.request(options, (upstreamRes) => {
        const status = upstreamRes.statusCode || 502;
        if (status >= 400) {
          upstreamRes.resume();
          if (!res.headersSent) {
            res.status(status).json({
              error: `Unable to stream royalty-free track (${status}).`,
            });
          }
          return;
        }

        res.status(status);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'public, max-age=86400');

        const contentLength = upstreamRes.headers['content-length'];
        if (contentLength) {
          res.setHeader('Content-Length', contentLength);
        }
        const contentRange = upstreamRes.headers['content-range'];
        if (contentRange) {
          res.setHeader('Content-Range', contentRange);
        }

        if (req.method === 'HEAD') {
          upstreamRes.resume();
          res.end();
          return;
        }

        upstreamRes.pipe(res);
      });

      activeUpstreamReq.on('error', (err) => {
        if (closed) return;
        const info = getApiErrorInfo(err);
        if (!res.headersSent) {
          res.status(info.status).json({ error: info.message });
        } else {
          res.end();
        }
      });

      activeUpstreamReq.end();
    };

    if (proxyEnv) {
      const proxyUrl = new URL(proxyEnv);
      activeProxyReq = http.request({
        host: proxyUrl.hostname,
        port: Number(proxyUrl.port) || 80,
        method: 'CONNECT',
        path: `${target.hostname}:${Number(target.port) || 443}`,
      });

      activeProxyReq.on('connect', (connectRes, rawSocket) => {
        if (connectRes.statusCode !== 200) {
          rawSocket.destroy();
          if (!res.headersSent) {
            res.status(502).json({ error: 'Proxy tunnel failed.' });
          }
          return;
        }
        const tlsSocket = tls.connect({
          socket: rawSocket,
          servername: target.hostname,
        });
        tlsSocket.on('error', () => {
          if (!closed && !res.headersSent) {
            res.status(502).json({ error: 'Upstream TLS error.' });
          }
        });
        pipeUpstream(tlsSocket);
      });

      activeProxyReq.on('error', (err) => {
        if (closed) return;
        const info = getApiErrorInfo(err);
        if (!res.headersSent) {
          res.status(info.status).json({ error: info.message });
        }
      });

      activeProxyReq.end();
    } else {
      pipeUpstream();
    }
  });

  // Dev Vite middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // Vite 8.3 still injects /@vite/client which attempts ws://<host>:24678 even when
    // hmr: false & ws: false are set. Serve a minimal WebSocket-free shim with the
    // exact client exports so CSS injection and module hot stubs work with zero WS errors.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
  }
  style.textContent = content;
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
const noopHot = {
  data: {},
  accept() {},
  acceptExports() {},
  dispose() {},
  prune() {},
  invalidate() {},
  on() {},
  off() {},
  send() {},
};
export function createHotContext() {
  return noopHot;
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const candidateA = path.resolve(__dirname, 'dist');
    const candidateB = path.resolve(__dirname, '..', 'dist');
    const distDir = fs.existsSync(candidateA) ? candidateA : candidateB;
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Task Library server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
