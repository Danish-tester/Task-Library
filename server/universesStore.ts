import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export type UniverseVisibility = 'open' | 'sealed';
export type UniverseRole = 'keeper' | 'voyager';
export type UniverseMemberStatus = 'active' | 'pending';
export type UniverseTopic =
  | 'Exam Prep'
  | 'Morning Club'
  | 'Coding Sprint'
  | 'Fitness'
  | 'Reading'
  | 'General';

export const UNIVERSE_TOPICS: readonly UniverseTopic[] = [
  'Exam Prep',
  'Morning Club',
  'Coding Sprint',
  'Fitness',
  'Reading',
  'General',
];

export const UNIVERSE_ICONS: readonly string[] = [
  'compass',
  'book',
  'flame',
  'code',
  'sunrise',
  'star',
];

export const MAX_UNIVERSE_MEMBERS = 50;

export interface UniverseRecord {
  universeId: string;
  name: string;
  icon: string;
  topic: UniverseTopic;
  tags: string[];
  visibility: UniverseVisibility;
  description: string;
  rules: string;
  firstQuestTitle: string;
  keeperId: string;
  maxMembers: number;
  level: number;
  createdAt: string;
  updatedAt: string;
}

export interface UniverseMemberRecord {
  userId: string;
  displayName: string;
  universeId: string;
  role: UniverseRole;
  status: UniverseMemberStatus;
  joinedAt: string;
  updatedAt: string;
}

export interface UniverseInviteRecord {
  code: string;
  universeId: string;
  createdBy: string;
  expiresAt: string;
  maxUses: number;
  usesCount: number;
  revoked: boolean;
  createdAt: string;
}

interface UniversesState {
  version: 1;
  universes: Record<string, UniverseRecord>;
  members: Record<string, UniverseMemberRecord[]>; // universeId -> member list
  invites: Record<string, UniverseInviteRecord>; // code -> invite record
}

export interface UniverseSummaryView {
  universeId: string;
  name: string;
  icon: string;
  topic: UniverseTopic;
  tags: string[];
  visibility: UniverseVisibility;
  description: string;
  rules: string;
  firstQuestTitle: string;
  keeperId: string;
  maxMembers: number;
  memberCount: number;
  activeTodayCount: number;
  level: number;
  createdAt: string;
  updatedAt: string;
  myRole: UniverseRole | null;
  myStatus: UniverseMemberStatus | null;
}

export interface UniverseDetailView extends UniverseSummaryView {
  members: Array<{
    userId: string;
    displayName: string;
    role: UniverseRole;
    joinedAt: string;
  }>;
  pendingRequests?: Array<{
    userId: string;
    displayName: string;
    requestedAt: string;
  }>;
  invites?: UniverseInviteRecord[];
}

export type StoreResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const cleaned = cleanText(item, 24)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '');
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 5) break;
  }
  return out;
}

function normalizeTopic(raw: unknown): UniverseTopic {
  if (typeof raw === 'string' && (UNIVERSE_TOPICS as readonly string[]).includes(raw)) {
    return raw as UniverseTopic;
  }
  return 'General';
}

function normalizeIcon(raw: unknown): string {
  if (typeof raw === 'string' && (UNIVERSE_ICONS as readonly string[]).includes(raw)) {
    return raw;
  }
  return 'compass';
}

function normalizeVisibility(raw: unknown): UniverseVisibility {
  return raw === 'sealed' ? 'sealed' : 'open';
}

function generateUniverseId(): string {
  return `uni_${crypto.randomBytes(6).toString('hex')}`;
}

function generateInviteCode(): string {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

function createEmptyState(): UniversesState {
  return {
    version: 1,
    universes: {},
    members: {},
    invites: {},
  };
}

export class UniversesStore {
  private readonly filePath: string;
  private state: UniversesState;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath ?? path.join(getDataDir(), 'universes.json');
    this.state = this.loadFromDisk();
  }

  private loadFromDisk(): UniversesState {
    try {
      if (!fs.existsSync(this.filePath)) return createEmptyState();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<UniversesState>;
      return {
        version: 1,
        universes: parsed.universes && typeof parsed.universes === 'object' ? parsed.universes : {},
        members: parsed.members && typeof parsed.members === 'object' ? parsed.members : {},
        invites: parsed.invites && typeof parsed.invites === 'object' ? parsed.invites : {},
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

  private buildSummary(universe: UniverseRecord, viewerId: string | null): UniverseSummaryView {
    const list = this.state.members[universe.universeId] ?? [];
    const active = list.filter((m) => m.status === 'active');
    const me = viewerId ? list.find((m) => m.userId === viewerId) : undefined;
    const activeTodayCount = active.length; // Phase 10 links live Study Orbit heartbeats
    const level = Math.max(1, Math.min(20, 1 + Math.floor(active.length / 8)));
    return {
      ...universe,
      memberCount: active.length,
      activeTodayCount,
      level,
      myRole: me?.role ?? null,
      myStatus: me?.status ?? null,
    };
  }

  listDiscover(params: {
    viewerId: string | null;
    query?: string;
    topic?: string;
    visibility?: string;
    sort?: string;
    mainGoal?: string;
  }): UniverseSummaryView[] {
    const q = cleanText(params.query, 64).toLowerCase();
    const topicFilter = params.topic && params.topic !== 'All' ? params.topic : null;
    const visFilter =
      params.visibility === 'open' || params.visibility === 'sealed'
        ? params.visibility
        : null;
    const goalWords = cleanText(params.mainGoal, 120)
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);

    const rows = Object.values(this.state.universes)
      .filter((u) => {
        if (topicFilter && u.topic !== topicFilter) return false;
        if (visFilter && u.visibility !== visFilter) return false;
        if (q) {
          const hay = [u.name, u.description, u.topic, ...u.tags].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((u) => this.buildSummary(u, params.viewerId));

    const matchScore = (u: UniverseSummaryView): number => {
      if (goalWords.length === 0) return 0;
      const hay = [u.name, u.topic, u.description, ...u.tags].join(' ').toLowerCase();
      return goalWords.reduce((acc, w) => (hay.includes(w) ? acc + 1 : acc), 0);
    };

    if (params.sort === 'new') {
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } else if (params.sort === 'for_you') {
      rows.sort((a, b) => {
        const diff = matchScore(b) - matchScore(a);
        return diff !== 0 ? diff : b.memberCount - a.memberCount;
      });
    } else {
      rows.sort((a, b) => b.memberCount - a.memberCount || b.updatedAt.localeCompare(a.updatedAt));
    }
    return rows;
  }

  listMine(viewerId: string): {
    joined: UniverseSummaryView[];
    pending: UniverseSummaryView[];
  } {
    const joined: UniverseSummaryView[] = [];
    const pending: UniverseSummaryView[] = [];
    for (const universe of Object.values(this.state.universes)) {
      const summary = this.buildSummary(universe, viewerId);
      if (summary.myStatus === 'active') joined.push(summary);
      else if (summary.myStatus === 'pending') pending.push(summary);
    }
    joined.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    pending.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { joined, pending };
  }

  getDetail(universeId: string, viewerId: string | null): StoreResult<UniverseDetailView> {
    if (!SAFE_ID_RE.test(universeId)) {
      return { ok: false, status: 400, error: 'Invalid Universe ID.' };
    }
    const universe = this.state.universes[universeId];
    if (!universe) {
      return { ok: false, status: 404, error: 'Universe not found.' };
    }
    const list = this.state.members[universeId] ?? [];
    const isKeeper = Boolean(viewerId && universe.keeperId === viewerId);
    const activeMembers = list
      .filter((m) => m.status === 'active')
      .map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        role: m.role,
        joinedAt: m.joinedAt,
      }));
    const isActiveMember = Boolean(viewerId && activeMembers.some((m) => m.userId === viewerId));

    const detail: UniverseDetailView = {
      ...this.buildSummary(universe, viewerId),
      // Only expose full member directory for Open Universes or active members/Keeper
      members: universe.visibility === 'open' || isActiveMember || isKeeper ? activeMembers : [],
    };

    if (isKeeper) {
      detail.pendingRequests = list
        .filter((m) => m.status === 'pending')
        .map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          requestedAt: m.updatedAt,
        }));
      detail.invites = Object.values(this.state.invites)
        .filter((inv) => inv.universeId === universeId && !inv.revoked)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    return { ok: true, status: 200, data: detail };
  }

  createUniverse(params: {
    keeperId: string;
    keeperName: string;
    name: unknown;
    icon?: unknown;
    topic?: unknown;
    tags?: unknown;
    visibility?: unknown;
    description?: unknown;
    rules?: unknown;
    firstQuestTitle?: unknown;
  }): StoreResult<UniverseDetailView> {
    const name = cleanText(params.name, 48);
    if (name.length < 2) {
      return { ok: false, status: 400, error: 'Universe name must be at least 2 characters.' };
    }

    const existingMine = this.listMine(params.keeperId).joined.filter(
      (u) => u.keeperId === params.keeperId,
    );
    if (existingMine.length >= 10) {
      return { ok: false, status: 429, error: 'You can lead up to 10 Universes.' };
    }

    const now = new Date().toISOString();
    const universeId = generateUniverseId();
    const universe: UniverseRecord = {
      universeId,
      name,
      icon: normalizeIcon(params.icon),
      topic: normalizeTopic(params.topic),
      tags: normalizeTags(params.tags),
      visibility: normalizeVisibility(params.visibility),
      description: cleanText(params.description, 240),
      rules: cleanText(params.rules, 400) || 'Show up honestly, support fellow Voyagers, zero spam.',
      firstQuestTitle: cleanText(params.firstQuestTitle, 80) || 'Complete 1 focused session today',
      keeperId: params.keeperId,
      maxMembers: MAX_UNIVERSE_MEMBERS,
      level: 1,
      createdAt: now,
      updatedAt: now,
    };

    const keeperMember: UniverseMemberRecord = {
      userId: params.keeperId,
      displayName: cleanText(params.keeperName, 28) || 'Keeper',
      universeId,
      role: 'keeper',
      status: 'active',
      joinedAt: now,
      updatedAt: now,
    };

    this.state.universes[universeId] = universe;
    this.state.members[universeId] = [keeperMember];
    this.saveToDisk();

    return this.getDetail(universeId, params.keeperId);
  }

  updateUniverse(params: {
    universeId: string;
    actorId: string;
    name?: unknown;
    topic?: unknown;
    visibility?: unknown;
    description?: unknown;
    rules?: unknown;
    firstQuestTitle?: unknown;
    tags?: unknown;
  }): StoreResult<UniverseDetailView> {
    const universe = this.state.universes[params.universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    if (universe.keeperId !== params.actorId) {
      return { ok: false, status: 403, error: 'Only the Keeper can edit Universe settings.' };
    }

    if (params.name !== undefined) {
      const nextName = cleanText(params.name, 48);
      if (nextName.length < 2) {
        return { ok: false, status: 400, error: 'Universe name must be at least 2 characters.' };
      }
      universe.name = nextName;
    }
    if (params.topic !== undefined) universe.topic = normalizeTopic(params.topic);
    if (params.visibility !== undefined) universe.visibility = normalizeVisibility(params.visibility);
    if (params.description !== undefined) universe.description = cleanText(params.description, 240);
    if (params.rules !== undefined) universe.rules = cleanText(params.rules, 400);
    if (params.firstQuestTitle !== undefined) {
      universe.firstQuestTitle = cleanText(params.firstQuestTitle, 80);
    }
    if (params.tags !== undefined) universe.tags = normalizeTags(params.tags);
    universe.updatedAt = new Date().toISOString();
    this.saveToDisk();

    return this.getDetail(params.universeId, params.actorId);
  }

  joinOrRequest(params: {
    universeId?: string;
    userId: string;
    displayName: string;
    inviteCode?: unknown;
  }): StoreResult<{ status: UniverseMemberStatus; universe: UniverseSummaryView }> {
    const codeRaw = cleanText(params.inviteCode, 32).toUpperCase();
    let invite: UniverseInviteRecord | null = null;
    let targetId = params.universeId ?? '';

    if (codeRaw) {
      const found = this.state.invites[codeRaw];
      if (!found || found.revoked) {
        return { ok: false, status: 404, error: 'Invite code not found or revoked.' };
      }
      if (Date.now() > Date.parse(found.expiresAt)) {
        return { ok: false, status: 410, error: 'Invite code has expired.' };
      }
      if (found.usesCount >= found.maxUses) {
        return { ok: false, status: 409, error: 'Invite code reached its usage limit.' };
      }
      invite = found;
      targetId = found.universeId;
    }

    if (!SAFE_ID_RE.test(targetId)) {
      return { ok: false, status: 400, error: 'Invalid Universe ID.' };
    }
    const universe = this.state.universes[targetId];
    if (!universe) {
      return { ok: false, status: 404, error: 'Universe not found.' };
    }

    const list = this.state.members[targetId] ?? [];
    const existing = list.find((m) => m.userId === params.userId);
    if (existing?.status === 'active') {
      return {
        ok: true,
        status: 200,
        data: { status: 'active', universe: this.buildSummary(universe, params.userId) },
      };
    }
    if (existing?.status === 'pending') {
      return {
        ok: true,
        status: 200,
        data: { status: 'pending', universe: this.buildSummary(universe, params.userId) },
      };
    }

    const activeCount = list.filter((m) => m.status === 'active').length;
    if (activeCount >= universe.maxMembers) {
      return { ok: false, status: 409, error: 'This Universe is full (50/50 Voyagers).' };
    }

    // Security invariant: Sealed Universes ALWAYS require Keeper approval, even with an invite link.
    const nextStatus: UniverseMemberStatus = universe.visibility === 'sealed' ? 'pending' : 'active';
    const now = new Date().toISOString();

    if (invite) {
      invite.usesCount += 1;
    }

    const record: UniverseMemberRecord = {
      userId: params.userId,
      displayName: cleanText(params.displayName, 28) || 'Voyager',
      universeId: targetId,
      role: 'voyager',
      status: nextStatus,
      joinedAt: now,
      updatedAt: now,
    };
    this.state.members[targetId] = [...list, record];
    universe.updatedAt = now;
    this.saveToDisk();

    return {
      ok: true,
      status: 201,
      data: { status: nextStatus, universe: this.buildSummary(universe, params.userId) },
    };
  }

  leaveOrCancel(universeId: string, userId: string): StoreResult<{ removed: boolean }> {
    const universe = this.state.universes[universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    const list = this.state.members[universeId] ?? [];
    const target = list.find((m) => m.userId === userId);
    if (!target) {
      return { ok: false, status: 404, error: 'You are not part of this Universe.' };
    }
    if (target.role === 'keeper') {
      const others = list.filter((m) => m.status === 'active' && m.userId !== userId);
      if (others.length > 0) {
        return {
          ok: false,
          status: 409,
          error: 'Keepers must remove remaining Voyagers before closing this Universe.',
        };
      }
      // Last member is the Keeper — cleanly close the empty Universe
      delete this.state.universes[universeId];
      delete this.state.members[universeId];
      for (const [code, inv] of Object.entries(this.state.invites)) {
        if (inv.universeId === universeId) delete this.state.invites[code];
      }
      this.saveToDisk();
      return { ok: true, status: 200, data: { removed: true } };
    }

    this.state.members[universeId] = list.filter((m) => m.userId !== userId);
    universe.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return { ok: true, status: 200, data: { removed: true } };
  }

  decideRequest(params: {
    universeId: string;
    actorId: string;
    targetUserId: string;
    decision: unknown;
  }): StoreResult<UniverseDetailView> {
    const universe = this.state.universes[params.universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    if (universe.keeperId !== params.actorId) {
      return { ok: false, status: 403, error: 'Only the Keeper can review join requests.' };
    }
    if (params.decision !== 'accept' && params.decision !== 'decline') {
      return { ok: false, status: 400, error: 'Decision must be accept or decline.' };
    }
    const list = this.state.members[params.universeId] ?? [];
    const target = list.find((m) => m.userId === params.targetUserId && m.status === 'pending');
    if (!target) {
      return { ok: false, status: 404, error: 'Pending join request not found.' };
    }

    if (params.decision === 'decline') {
      this.state.members[params.universeId] = list.filter((m) => m.userId !== params.targetUserId);
    } else {
      const activeCount = list.filter((m) => m.status === 'active').length;
      if (activeCount >= universe.maxMembers) {
        return { ok: false, status: 409, error: 'Universe has reached the 50-Voyager limit.' };
      }
      target.status = 'active';
      target.role = 'voyager';
      target.joinedAt = new Date().toISOString();
      target.updatedAt = target.joinedAt;
    }

    universe.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return this.getDetail(params.universeId, params.actorId);
  }

  removeMember(params: {
    universeId: string;
    actorId: string;
    targetUserId: string;
  }): StoreResult<UniverseDetailView> {
    const universe = this.state.universes[params.universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    if (universe.keeperId !== params.actorId) {
      return { ok: false, status: 403, error: 'Only the Keeper can remove Voyagers.' };
    }
    if (params.targetUserId === universe.keeperId) {
      return { ok: false, status: 400, error: 'The Keeper cannot be removed.' };
    }
    const list = this.state.members[params.universeId] ?? [];
    if (!list.some((m) => m.userId === params.targetUserId)) {
      return { ok: false, status: 404, error: 'Member not found.' };
    }
    this.state.members[params.universeId] = list.filter((m) => m.userId !== params.targetUserId);
    universe.updatedAt = new Date().toISOString();
    this.saveToDisk();
    return this.getDetail(params.universeId, params.actorId);
  }

  createInvite(params: {
    universeId: string;
    actorId: string;
    expiresInDays?: unknown;
    maxUses?: unknown;
  }): StoreResult<UniverseInviteRecord> {
    const universe = this.state.universes[params.universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    if (universe.keeperId !== params.actorId) {
      return { ok: false, status: 403, error: 'Only the Keeper can create invite codes.' };
    }

    const days = Math.max(1, Math.min(30, Math.round(Number(params.expiresInDays) || 7)));
    const maxUses = Math.max(1, Math.min(50, Math.round(Number(params.maxUses) || 10)));
    const now = Date.now();
    const code = generateInviteCode();

    const record: UniverseInviteRecord = {
      code,
      universeId: params.universeId,
      createdBy: params.actorId,
      expiresAt: new Date(now + days * 86_400_000).toISOString(),
      maxUses,
      usesCount: 0,
      revoked: false,
      createdAt: new Date(now).toISOString(),
    };
    this.state.invites[code] = record;
    this.saveToDisk();
    return { ok: true, status: 201, data: record };
  }

  revokeInvite(params: {
    universeId: string;
    actorId: string;
    code: string;
  }): StoreResult<{ revoked: boolean }> {
    const universe = this.state.universes[params.universeId];
    if (!universe) return { ok: false, status: 404, error: 'Universe not found.' };
    if (universe.keeperId !== params.actorId) {
      return { ok: false, status: 403, error: 'Only the Keeper can revoke invite codes.' };
    }
    const cleanCode = cleanText(params.code, 32).toUpperCase();
    const invite = this.state.invites[cleanCode];
    if (!invite || invite.universeId !== params.universeId) {
      return { ok: false, status: 404, error: 'Invite code not found.' };
    }
    invite.revoked = true;
    this.saveToDisk();
    return { ok: true, status: 200, data: { revoked: true } };
  }

  listAllForCup(): Array<{
    universeId: string;
    name: string;
    topic: string;
    memberIds: string[];
  }> {
    return Object.values(this.state.universes).map((u) => {
      const memberIds = (this.state.members[u.universeId] ?? [])
        .filter((m) => m.status === 'active')
        .map((m) => m.userId);
      return {
        universeId: u.universeId,
        name: u.name,
        topic: u.topic,
        memberIds,
      };
    });
  }
}
