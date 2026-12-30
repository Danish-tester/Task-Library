import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

/** User-requested 48-hour expiry for Transmissions, Flares, and Stardust Notes. */
export const CONTENT_TTL_HOURS = 48;
export const CONTENT_TTL_MS = CONTENT_TTL_HOURS * 60 * 60 * 1000;

export const MAX_TRANSMISSIONS_PER_DAY = 6;
export const MAX_FLARES_PER_DAY = 5;
export const POST_COOLDOWN_MS = 10_000;
export const MAX_TRANSMISSION_CHARS = 500;
export const MAX_COMMENT_CHARS = 200;
export const MAX_COMMENTS_PER_POST = 50;
export const MAX_FLARE_CHARS = 240;
export const MAX_STARDUST_NOTE_CHARS = 60;

export type TransmissionKind = 'update' | 'question' | 'poll' | 'achievement' | 'quest';
export type ReactionKind = 'spark' | 'orbit' | 'salute' | 'calm';
export type ReportReason = 'spam' | 'harassment' | 'impersonation' | 'other';
export type ReportItemType = 'transmission' | 'comment' | 'flare' | 'note' | 'user';

export const TRANSMISSION_KINDS: readonly TransmissionKind[] = [
  'update',
  'question',
  'poll',
  'achievement',
  'quest',
];
export const REACTION_KINDS: readonly ReactionKind[] = ['spark', 'orbit', 'salute', 'calm'];
export const REPORT_REASONS: readonly ReportReason[] = ['spam', 'harassment', 'impersonation', 'other'];

export interface PollOption {
  text: string;
  voterIds: string[];
}

export interface TransmissionComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  isHelpful: boolean;
  createdAt: string;
}

export interface TransmissionRecord {
  id: string;
  universeId: string;
  authorId: string;
  authorName: string;
  authorRole: 'keeper' | 'voyager';
  kind: TransmissionKind;
  text: string;
  pollOptions?: PollOption[];
  reactions: Record<ReactionKind, string[]>;
  comments: TransmissionComment[];
  createdAt: string;
  expiresAt: string;
}

export interface FlareRecord {
  id: string;
  universeId: string;
  authorId: string;
  authorName: string;
  text: string;
  accent: 'emerald' | 'brass' | 'indigo' | 'coral';
  seenBy: string[];
  createdAt: string;
  expiresAt: string;
}

export interface StardustNoteRecord {
  userId: string;
  displayName: string;
  universeId: string;
  text: string;
  createdAt: string;
  expiresAt: string;
}

export interface ModerationReportRecord {
  id: string;
  reporterId: string;
  targetUserId: string;
  universeId: string;
  itemType: ReportItemType;
  itemId: string;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

interface SocialState {
  version: 1;
  transmissions: TransmissionRecord[];
  flares: FlareRecord[];
  notes: Record<string, StardustNoteRecord>; // `${universeId}:${userId}`
  blocks: Record<string, string[]>; // blockerId -> blockedId[]
  orbitShield: Record<string, boolean>; // userId -> hidePostsFromRivals
  reports: ModerationReportRecord[];
  dailyPostCounts: Record<string, { day: string; count: number; lastAtMs: number }>;
  dailyFlareCounts: Record<string, { day: string; count: number }>;
}

export type SocialResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function getDayKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function createEmptyState(): SocialState {
  return {
    version: 1,
    transmissions: [],
    flares: [],
    notes: {},
    blocks: {},
    orbitShield: {},
    reports: [],
    dailyPostCounts: {},
    dailyFlareCounts: {},
  };
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export class UniverseSocialStore {
  private readonly filePath: string;
  private readonly clock: () => number;
  private state: SocialState;

  constructor(customFilePath?: string, clock?: () => number) {
    this.filePath = customFilePath ?? path.join(getDataDir(), 'universe-social.json');
    this.clock = clock ?? (() => Date.now());
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): SocialState {
    try {
      if (!fs.existsSync(this.filePath)) return createEmptyState();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SocialState>;
      return {
        version: 1,
        transmissions: Array.isArray(parsed.transmissions) ? parsed.transmissions : [],
        flares: Array.isArray(parsed.flares) ? parsed.flares : [],
        notes: parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {},
        blocks: parsed.blocks && typeof parsed.blocks === 'object' ? parsed.blocks : {},
        orbitShield: parsed.orbitShield && typeof parsed.orbitShield === 'object' ? parsed.orbitShield : {},
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        dailyPostCounts: parsed.dailyPostCounts && typeof parsed.dailyPostCounts === 'object' ? parsed.dailyPostCounts : {},
        dailyFlareCounts: parsed.dailyFlareCounts && typeof parsed.dailyFlareCounts === 'object' ? parsed.dailyFlareCounts : {},
      };
    } catch {
      return createEmptyState();
    }
  }

  private saveToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  /** Removes any Transmissions, Flares, or Stardust Notes past their 48-hour expiry. */
  pruneExpired(): number {
    const nowMs = this.clock();
    const before =
      this.state.transmissions.length +
      this.state.flares.length +
      Object.keys(this.state.notes).length;

    this.state.transmissions = this.state.transmissions.filter(
      (t) => Date.parse(t.expiresAt) > nowMs,
    );
    this.state.flares = this.state.flares.filter(
      (f) => Date.parse(f.expiresAt) > nowMs,
    );
    for (const [key, note] of Object.entries(this.state.notes)) {
      if (Date.parse(note.expiresAt) <= nowMs) {
        delete this.state.notes[key];
      }
    }

    const after =
      this.state.transmissions.length +
      this.state.flares.length +
      Object.keys(this.state.notes).length;
    const removed = before - after;
    if (removed > 0) this.saveToDisk();
    return removed;
  }

  getBlockedIds(userId: string): string[] {
    return [...(this.state.blocks[userId] ?? [])];
  }

  blockUser(blockerId: string, targetId: string): SocialResult<{ blocked: string[] }> {
    const cleanTarget = cleanText(targetId, 32).toUpperCase();
    if (!cleanTarget || cleanTarget === blockerId) {
      return { ok: false, status: 400, error: 'Cannot block this user.' };
    }
    const existing = new Set(this.state.blocks[blockerId] ?? []);
    existing.add(cleanTarget);
    this.state.blocks[blockerId] = [...existing];
    this.saveToDisk();
    return { ok: true, status: 200, data: { blocked: this.state.blocks[blockerId] } };
  }

  unblockUser(blockerId: string, targetId: string): SocialResult<{ blocked: string[] }> {
    const cleanTarget = cleanText(targetId, 32).toUpperCase();
    this.state.blocks[blockerId] = (this.state.blocks[blockerId] ?? []).filter(
      (id) => id !== cleanTarget,
    );
    this.saveToDisk();
    return { ok: true, status: 200, data: { blocked: this.state.blocks[blockerId] } };
  }

  getOrbitShield(userId: string): boolean {
    return Boolean(this.state.orbitShield[userId]);
  }

  setOrbitShield(userId: string, hidePostsFromRivals: boolean): boolean {
    const next = Boolean(hidePostsFromRivals);
    this.state.orbitShield[userId] = next;
    this.saveToDisk();
    return next;
  }

  submitReport(params: {
    reporterId: string;
    targetUserId: unknown;
    universeId?: unknown;
    itemType?: unknown;
    itemId?: unknown;
    reason?: unknown;
    details?: unknown;
  }): SocialResult<ModerationReportRecord> {
    const targetUserId = cleanText(params.targetUserId, 32).toUpperCase();
    if (!targetUserId) {
      return { ok: false, status: 400, error: 'Target user is required.' };
    }
    const reason: ReportReason =
      typeof params.reason === 'string' && (REPORT_REASONS as readonly string[]).includes(params.reason)
        ? (params.reason as ReportReason)
        : 'other';
    const itemTypeRaw = typeof params.itemType === 'string' ? params.itemType : 'user';
    const itemType: ReportItemType = (['transmission', 'comment', 'flare', 'note', 'user'] as const).includes(
      itemTypeRaw as ReportItemType,
    )
      ? (itemTypeRaw as ReportItemType)
      : 'user';

    const record: ModerationReportRecord = {
      id: newId('rpt'),
      reporterId: params.reporterId,
      targetUserId,
      universeId: cleanText(params.universeId, 64),
      itemType,
      itemId: cleanText(params.itemId, 64),
      reason,
      details: cleanText(params.details, 400),
      status: 'open',
      createdAt: new Date(this.clock()).toISOString(),
    };
    this.state.reports.unshift(record);
    this.state.reports = this.state.reports.slice(0, 500);
    this.saveToDisk();
    return { ok: true, status: 201, data: record };
  }

  listReports(): ModerationReportRecord[] {
    return [...this.state.reports];
  }

  getFeed(params: {
    universeId: string;
    viewerId: string;
    filter?: string;
  }): {
    transmissions: TransmissionRecord[];
    flares: FlareRecord[];
    notes: StardustNoteRecord[];
    ttlHours: number;
    remainingPostsToday: number;
    remainingFlaresToday: number;
  } {
    this.pruneExpired();
    const blocked = new Set(this.state.blocks[params.viewerId] ?? []);
    const filter = (params.filter || 'all').toLowerCase();

    const transmissions = this.state.transmissions
      .filter((t) => t.universeId === params.universeId)
      .filter((t) => !blocked.has(t.authorId))
      .filter((t) => {
        if (filter === 'question') return t.kind === 'question';
        if (filter === 'poll') return t.kind === 'poll';
        if (filter === 'achievement') return t.kind === 'achievement';
        if (filter === 'keeper') return t.authorRole === 'keeper';
        return true;
      })
      .map((t) => ({
        ...t,
        comments: t.comments.filter((c) => !blocked.has(c.authorId)),
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    // Unseen Flares appear first
    const flares = this.state.flares
      .filter((f) => f.universeId === params.universeId)
      .filter((f) => !blocked.has(f.authorId))
      .sort((a, b) => {
        const aSeen = a.seenBy.includes(params.viewerId) ? 1 : 0;
        const bSeen = b.seenBy.includes(params.viewerId) ? 1 : 0;
        if (aSeen !== bSeen) return aSeen - bSeen;
        return b.createdAt.localeCompare(a.createdAt);
      });

    const notes = Object.values(this.state.notes)
      .filter((n) => n.universeId === params.universeId)
      .filter((n) => !blocked.has(n.userId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const day = getDayKey(this.clock());
    const pRec = this.state.dailyPostCounts[params.viewerId];
    const usedPosts = pRec && pRec.day === day ? pRec.count : 0;
    const fRec = this.state.dailyFlareCounts[params.viewerId];
    const usedFlares = fRec && fRec.day === day ? fRec.count : 0;

    return {
      transmissions,
      flares,
      notes,
      ttlHours: CONTENT_TTL_HOURS,
      remainingPostsToday: Math.max(0, MAX_TRANSMISSIONS_PER_DAY - usedPosts),
      remainingFlaresToday: Math.max(0, MAX_FLARES_PER_DAY - usedFlares),
    };
  }

  /**
   * Returns a rival/followed member's content honoring Orbit Shield:
   * Transmissions & Stardust Notes are hidden when hidePostsFromRivals is true,
   * while active Flares stay visible.
   */
  getMemberVisibleActivity(targetUserId: string, viewerId: string): {
    orbitShieldActive: boolean;
    transmissions: TransmissionRecord[];
    notes: StardustNoteRecord[];
    flares: FlareRecord[];
  } {
    this.pruneExpired();
    const blocked = new Set(this.state.blocks[viewerId] ?? []);
    if (blocked.has(targetUserId)) {
      return { orbitShieldActive: true, transmissions: [], notes: [], flares: [] };
    }
    const shield = Boolean(this.state.orbitShield[targetUserId]) && targetUserId !== viewerId;
    return {
      orbitShieldActive: shield,
      transmissions: shield
        ? []
        : this.state.transmissions.filter((t) => t.authorId === targetUserId),
      notes: shield
        ? []
        : Object.values(this.state.notes).filter((n) => n.userId === targetUserId),
      flares: this.state.flares.filter((f) => f.authorId === targetUserId),
    };
  }

  createTransmission(params: {
    universeId: string;
    authorId: string;
    authorName: string;
    authorRole: 'keeper' | 'voyager';
    kind: unknown;
    text: unknown;
    pollOptions?: unknown;
  }): SocialResult<TransmissionRecord> {
    this.pruneExpired();
    const nowMs = this.clock();
    const day = getDayKey(nowMs);
    const rate = this.state.dailyPostCounts[params.authorId];
    if (rate && rate.day === day) {
      if (rate.count >= MAX_TRANSMISSIONS_PER_DAY) {
        return {
          ok: false,
          status: 429,
          error: `Daily limit reached (${MAX_TRANSMISSIONS_PER_DAY} Transmissions/day).`,
        };
      }
      if (nowMs - rate.lastAtMs < POST_COOLDOWN_MS) {
        return {
          ok: false,
          status: 429,
          error: 'Please wait a few seconds before posting again.',
        };
      }
    }

    const kind: TransmissionKind =
      typeof params.kind === 'string' && (TRANSMISSION_KINDS as readonly string[]).includes(params.kind)
        ? (params.kind as TransmissionKind)
        : 'update';
    const text = cleanText(params.text, MAX_TRANSMISSION_CHARS);
    if (!text) {
      return { ok: false, status: 400, error: 'Write a message before posting.' };
    }

    let pollOptions: PollOption[] | undefined;
    if (kind === 'poll') {
      const rawOpts = Array.isArray(params.pollOptions) ? params.pollOptions : [];
      const cleaned = rawOpts
        .map((o) => cleanText(o, 60))
        .filter(Boolean)
        .slice(0, 4);
      if (cleaned.length < 2) {
        return { ok: false, status: 400, error: 'Polls need between 2 and 4 options.' };
      }
      pollOptions = cleaned.map((opt) => ({ text: opt, voterIds: [] }));
    }

    const post: TransmissionRecord = {
      id: newId('tx'),
      universeId: params.universeId,
      authorId: params.authorId,
      authorName: cleanText(params.authorName, 28) || 'Voyager',
      authorRole: params.authorRole,
      kind,
      text,
      ...(pollOptions ? { pollOptions } : {}),
      reactions: { spark: [], orbit: [], salute: [], calm: [] },
      comments: [],
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CONTENT_TTL_MS).toISOString(),
    };

    this.state.transmissions.unshift(post);
    this.state.dailyPostCounts[params.authorId] = {
      day,
      count: rate && rate.day === day ? rate.count + 1 : 1,
      lastAtMs: nowMs,
    };
    this.saveToDisk();
    return { ok: true, status: 201, data: post };
  }

  deleteTransmission(params: {
    universeId: string;
    postId: string;
    actorId: string;
    actorIsKeeper: boolean;
  }): SocialResult<{ deleted: boolean }> {
    const idx = this.state.transmissions.findIndex(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (idx === -1) return { ok: false, status: 404, error: 'Transmission not found.' };
    const post = this.state.transmissions[idx];
    if (post.authorId !== params.actorId && !params.actorIsKeeper) {
      return { ok: false, status: 403, error: 'Only the author or Keeper can delete this.' };
    }
    this.state.transmissions.splice(idx, 1);
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }

  toggleReaction(params: {
    universeId: string;
    postId: string;
    userId: string;
    reaction: unknown;
  }): SocialResult<TransmissionRecord> {
    this.pruneExpired();
    if (typeof params.reaction !== 'string' || !(REACTION_KINDS as readonly string[]).includes(params.reaction)) {
      return { ok: false, status: 400, error: 'Invalid reaction.' };
    }
    const post = this.state.transmissions.find(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (!post) return { ok: false, status: 404, error: 'Transmission expired or not found.' };
    const key = params.reaction as ReactionKind;
    const list = post.reactions[key] ?? [];
    if (list.includes(params.userId)) {
      post.reactions[key] = list.filter((id) => id !== params.userId);
    } else {
      post.reactions[key] = [...list, params.userId];
    }
    this.saveToDisk();
    return { ok: true, status: 200, data: post };
  }

  votePoll(params: {
    universeId: string;
    postId: string;
    userId: string;
    optionIndex: number;
  }): SocialResult<TransmissionRecord> {
    this.pruneExpired();
    const post = this.state.transmissions.find(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (!post || !post.pollOptions) {
      return { ok: false, status: 404, error: 'Poll expired or not found.' };
    }
    if (!Number.isInteger(params.optionIndex) || params.optionIndex < 0 || params.optionIndex >= post.pollOptions.length) {
      return { ok: false, status: 400, error: 'Invalid poll option.' };
    }
    for (let i = 0; i < post.pollOptions.length; i++) {
      post.pollOptions[i].voterIds = post.pollOptions[i].voterIds.filter((id) => id !== params.userId);
    }
    post.pollOptions[params.optionIndex].voterIds.push(params.userId);
    this.saveToDisk();
    return { ok: true, status: 200, data: post };
  }

  addComment(params: {
    universeId: string;
    postId: string;
    authorId: string;
    authorName: string;
    text: unknown;
  }): SocialResult<TransmissionRecord> {
    this.pruneExpired();
    const post = this.state.transmissions.find(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (!post) return { ok: false, status: 404, error: 'Transmission expired or not found.' };
    if (post.comments.length >= MAX_COMMENTS_PER_POST) {
      return { ok: false, status: 429, error: 'Comment limit reached on this Transmission.' };
    }
    const text = cleanText(params.text, MAX_COMMENT_CHARS);
    if (!text) return { ok: false, status: 400, error: 'Comment cannot be empty.' };

    post.comments.push({
      id: newId('cmt'),
      authorId: params.authorId,
      authorName: cleanText(params.authorName, 28) || 'Voyager',
      text,
      isHelpful: false,
      createdAt: new Date(this.clock()).toISOString(),
    });
    this.saveToDisk();
    return { ok: true, status: 201, data: post };
  }

  markCommentHelpful(params: {
    universeId: string;
    postId: string;
    commentId: string;
    actorId: string;
    actorIsKeeper: boolean;
  }): SocialResult<TransmissionRecord> {
    const post = this.state.transmissions.find(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (!post) return { ok: false, status: 404, error: 'Transmission not found.' };
    if (post.authorId !== params.actorId && !params.actorIsKeeper) {
      return { ok: false, status: 403, error: 'Only the question author or Keeper can mark Helpful.' };
    }
    const target = post.comments.find((c) => c.id === params.commentId);
    if (!target) return { ok: false, status: 404, error: 'Comment not found.' };
    for (const c of post.comments) c.isHelpful = c.id === params.commentId;
    this.saveToDisk();
    return { ok: true, status: 200, data: post };
  }

  deleteComment(params: {
    universeId: string;
    postId: string;
    commentId: string;
    actorId: string;
    actorIsKeeper: boolean;
  }): SocialResult<TransmissionRecord> {
    const post = this.state.transmissions.find(
      (t) => t.id === params.postId && t.universeId === params.universeId,
    );
    if (!post) return { ok: false, status: 404, error: 'Transmission not found.' };
    const target = post.comments.find((c) => c.id === params.commentId);
    if (!target) return { ok: false, status: 404, error: 'Comment not found.' };
    if (target.authorId !== params.actorId && post.authorId !== params.actorId && !params.actorIsKeeper) {
      return { ok: false, status: 403, error: 'Not allowed to delete this comment.' };
    }
    post.comments = post.comments.filter((c) => c.id !== params.commentId);
    this.saveToDisk();
    return { ok: true, status: 200, data: post };
  }

  createFlare(params: {
    universeId: string;
    authorId: string;
    authorName: string;
    text: unknown;
    accent?: unknown;
  }): SocialResult<FlareRecord> {
    this.pruneExpired();
    const nowMs = this.clock();
    const day = getDayKey(nowMs);
    const rate = this.state.dailyFlareCounts[params.authorId];
    if (rate && rate.day === day && rate.count >= MAX_FLARES_PER_DAY) {
      return { ok: false, status: 429, error: `Daily limit reached (${MAX_FLARES_PER_DAY} Flares/day).` };
    }
    const text = cleanText(params.text, MAX_FLARE_CHARS);
    if (!text) return { ok: false, status: 400, error: 'Write a short Flare message.' };
    const accent =
      params.accent === 'brass' || params.accent === 'indigo' || params.accent === 'coral'
        ? params.accent
        : 'emerald';

    const flare: FlareRecord = {
      id: newId('flr'),
      universeId: params.universeId,
      authorId: params.authorId,
      authorName: cleanText(params.authorName, 28) || 'Voyager',
      text,
      accent,
      seenBy: [params.authorId],
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CONTENT_TTL_MS).toISOString(),
    };
    this.state.flares.unshift(flare);
    this.state.dailyFlareCounts[params.authorId] = {
      day,
      count: rate && rate.day === day ? rate.count + 1 : 1,
    };
    this.saveToDisk();
    return { ok: true, status: 201, data: flare };
  }

  markFlareSeen(universeId: string, flareId: string, viewerId: string): SocialResult<{ ok: boolean }> {
    this.pruneExpired();
    const flare = this.state.flares.find(
      (f) => f.id === flareId && f.universeId === universeId,
    );
    if (!flare) return { ok: false, status: 404, error: 'Flare expired or not found.' };
    if (!flare.seenBy.includes(viewerId)) {
      flare.seenBy.push(viewerId);
      this.saveToDisk();
    }
    return { ok: true, status: 200, data: { ok: true } };
  }

  deleteFlare(params: {
    universeId: string;
    flareId: string;
    actorId: string;
    actorIsKeeper: boolean;
  }): SocialResult<{ deleted: boolean }> {
    const idx = this.state.flares.findIndex(
      (f) => f.id === params.flareId && f.universeId === params.universeId,
    );
    if (idx === -1) return { ok: false, status: 404, error: 'Flare not found.' };
    const flare = this.state.flares[idx];
    if (flare.authorId !== params.actorId && !params.actorIsKeeper) {
      return { ok: false, status: 403, error: 'Only the author or Keeper can delete this Flare.' };
    }
    this.state.flares.splice(idx, 1);
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }

  setStardustNote(params: {
    universeId: string;
    userId: string;
    displayName: string;
    text: unknown;
  }): SocialResult<StardustNoteRecord | null> {
    this.pruneExpired();
    const key = `${params.universeId}:${params.userId}`;
    const text = cleanText(params.text, MAX_STARDUST_NOTE_CHARS);
    if (!text) {
      delete this.state.notes[key];
      this.saveToDisk();
      return { ok: true, status: 200, data: null };
    }
    const nowMs = this.clock();
    const note: StardustNoteRecord = {
      userId: params.userId,
      displayName: cleanText(params.displayName, 28) || 'Voyager',
      universeId: params.universeId,
      text,
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + CONTENT_TTL_MS).toISOString(),
    };
    this.state.notes[key] = note;
    this.saveToDisk();
    return { ok: true, status: 200, data: note };
  }
}
