import type {
  ArchivedSeason,
  BatchId,
  CompareSummary,
  DynamicBatchThresholds,
  FairPlayFlagRecord,
  FairPlayWarning,
  GrowthSnapshot,
  LegacyLevelInfo,
  PublicLeaderboardEntry,
  SeasonCountdown,
  SeasonRecord,
} from './leaderboard';
import type { SaturnAvatarVariant } from '../types/assistant';

export interface LeaderboardStatsSummary {
  totalMembers: number;
  totalXp: number;
  totalFairPlayFlags?: number;
  champion: {
    libraryId: string;
    name: string;
    xp: number;
    batchTitle: string;
  } | null;
  batchCounts: Record<BatchId, number>;
  dynamicThresholds?: DynamicBatchThresholds;
  season?: SeasonRecord;
  pastSeasons?: ArchivedSeason[];
}

export interface SocialProfileResponse {
  ok: true;
  member: PublicLeaderboardEntry;
  following: PublicLeaderboardEntry[];
  followersCount: number;
  growthHistory: GrowthSnapshot[];
  fairPlayFlags: FairPlayFlagRecord[];
}

export interface CompareResponse {
  ok: true;
  self: PublicLeaderboardEntry;
  rival: PublicLeaderboardEntry;
  comparison: CompareSummary;
}

export interface XpLedgerEventPayload {
  eventId: string;
  kind: 'task_completed' | 'goal_completed' | 'focus_minutes' | 'streak_day' | 'legacy_migration' | 'admin_adjustment';
  xpDelta: number;
  dayIso: string;
  seasonNumber: number;
  createdAt: string;
}

export interface XpSummaryPayload {
  userId: string;
  seasonNumber: number;
  seasonXp: number;
  legacyXp: number;
  todayIso: string;
  todayXp: number;
  dailyCap: number;
  remainingToday: number;
  recentEvents: XpLedgerEventPayload[];
}

export interface XpFormulaMetadata {
  taskCompletedXp: number;
  goalCompletedXp: number;
  focusMinutesPerXp: number;
  focusMaxPerEventXp: number;
  streakDayXp: number;
  dailyCapXp: number;
}

export interface LeaderboardFetchResult {
  online: boolean;
  members: PublicLeaderboardEntry[];
  selfLibraryId: string | null;
  stats: LeaderboardStatsSummary | null;
  seasonCountdown?: SeasonCountdown | null;
  xpFormula?: XpFormulaMetadata | null;
  selfXpSummary?: XpSummaryPayload | null;
  error?: string;
}

export interface RanksSummaryResponse {
  ok: true;
  season: SeasonRecord | null;
  seasonCountdown: SeasonCountdown;
  xpFormula: XpFormulaMetadata;
  totalMembers: number;
  dynamicThresholds: DynamicBatchThresholds | null;
  pastSeasons: ArchivedSeason[];
  selfLibraryId: string | null;
  selfXpSummary: XpSummaryPayload | null;
  selfLegacyLevel: LegacyLevelInfo | null;
}

export interface AuthAccountResult {
  ok: true;
  member: PublicLeaderboardEntry;
  stats?: LeaderboardStatsSummary;
}

export interface AuthAccountError {
  ok: false;
  status?: number;
  code?: string;
  error: string;
  offline?: boolean;
}

export async function fetchCurrentAuthMember(): Promise<{
  online: boolean;
  authenticated: boolean;
  member: PublicLeaderboardEntry | null;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { online: false, authenticated: false, member: null };
  }
  try {
    const res = await fetch('/api/auth/me', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return { online: true, authenticated: false, member: null };
    const data = (await res.json()) as {
      authenticated?: boolean;
      member?: PublicLeaderboardEntry | null;
    };
    return {
      online: true,
      authenticated: Boolean(data.authenticated && data.member),
      member: data.member ?? null,
    };
  } catch {
    return { online: false, authenticated: false, member: null };
  }
}

export async function registerServerAccount(payload: {
  name: string;
  password: string;
  libraryId?: string;
  bio?: string;
  mainGoal?: string;
  avatarAccent?: string;
  saturnAvatar?: SaturnAvatarVariant;
}): Promise<AuthAccountResult | AuthAccountError> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Offline mode — account saved on this device.' };
  }
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: PublicLeaderboardEntry;
      stats?: LeaderboardStatsSummary;
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.member) {
      return {
        ok: false,
        status: res.status,
        code: data.code,
        error: data.error || 'Could not create your account right now.',
      };
    }
    return { ok: true, member: data.member, stats: data.stats };
  } catch {
    return { ok: false, offline: true, error: 'Server unreachable — saved locally on this device.' };
  }
}

export async function loginServerAccount(payload: {
  identifier: string;
  password: string;
}): Promise<AuthAccountResult | AuthAccountError> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Offline — checking saved accounts on this device.' };
  }
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: PublicLeaderboardEntry;
      stats?: LeaderboardStatsSummary;
      error?: string;
    };
    if (!res.ok || !data.member) {
      return {
        ok: false,
        status: res.status,
        error: data.error || 'Could not sign in right now.',
      };
    }
    return { ok: true, member: data.member, stats: data.stats };
  } catch {
    return { ok: false, offline: true, error: 'Server unreachable — checking this device.' };
  }
}

export async function logoutServerAccount(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function changeServerPassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true } | { ok: false; offline?: boolean; error: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Offline — password updated on this device only.' };
  }
  try {
    const res = await fetch('/api/auth/password', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok) {
      return { ok: false, error: data.error || 'Could not update your password.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, offline: true, error: 'Server unreachable — updated on this device.' };
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardFetchResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { online: false, members: [], selfLibraryId: null, stats: null };
  }
  try {
    const res = await fetch('/api/leaderboard', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) {
      return {
        online: true,
        members: [],
        selfLibraryId: null,
        stats: null,
        error: 'Could not load the leaderboard right now.',
      };
    }
    const data = (await res.json()) as {
      members?: PublicLeaderboardEntry[];
      selfLibraryId?: string | null;
      stats?: LeaderboardStatsSummary | null;
      seasonCountdown?: SeasonCountdown | null;
      xpFormula?: XpFormulaMetadata | null;
      selfXpSummary?: XpSummaryPayload | null;
    };
    return {
      online: true,
      members: Array.isArray(data.members) ? data.members : [],
      selfLibraryId: data.selfLibraryId ?? null,
      stats: data.stats ?? null,
      seasonCountdown: data.seasonCountdown ?? null,
      xpFormula: data.xpFormula ?? null,
      selfXpSummary: data.selfXpSummary ?? null,
    };
  } catch {
    return { online: false, members: [], selfLibraryId: null, stats: null };
  }
}

export async function fetchXpSummary(): Promise<XpSummaryPayload | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch('/api/xp/summary', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; summary?: XpSummaryPayload };
    return data?.ok && data.summary ? data.summary : null;
  } catch {
    return null;
  }
}

export async function fetchRanksSummary(): Promise<RanksSummaryResponse | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch('/api/ranks/summary', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RanksSummaryResponse;
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

export async function checkServerNameAvailability(
  name: string,
  excludeLibraryId?: string,
): Promise<{ checkedOnline: boolean; available: boolean; message?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { checkedOnline: false, available: true };
  }
  try {
    const res = await fetch('/api/leaderboard/check-name', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, excludeLibraryId }),
    });
    if (!res.ok) {
      return { checkedOnline: false, available: true };
    }
    const data = (await res.json()) as { available?: boolean; message?: string };
    return {
      checkedOnline: true,
      available: Boolean(data.available),
      message: data.message,
    };
  } catch {
    return { checkedOnline: false, available: true };
  }
}

export async function registerLeaderboardMember(payload: {
  name: string;
  libraryId: string;
  bio?: string;
  mainGoal?: string;
  avatarAccent?: string;
  saturnAvatar?: SaturnAvatarVariant;
}): Promise<{ ok: true; member: PublicLeaderboardEntry; stats: LeaderboardStatsSummary } | { ok: false; code?: string; error: string; offline?: boolean }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'You are offline. Saved locally with your Library ID.', offline: true };
  }
  try {
    const res = await fetch('/api/leaderboard/register', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: PublicLeaderboardEntry;
      stats?: LeaderboardStatsSummary;
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.member) {
      return { ok: false, code: data.code, error: data.error || 'Could not register your profile.' };
    }
    return {
      ok: true,
      member: data.member,
      stats: data.stats as LeaderboardStatsSummary,
    };
  } catch {
    return { ok: false, error: 'Could not reach the leaderboard server.', offline: true };
  }
}

export async function updateLeaderboardProfile(payload: {
  name?: string;
  bio?: string;
  mainGoal?: string;
  avatarAccent?: string;
  saturnAvatar?: SaturnAvatarVariant;
  xp?: number;
  tasksCompleted?: number;
  focusMinutes?: number;
  activeStreak?: number;
  winningMomentCaption?: string;
  winningMomentImage?: string | null;
}): Promise<
  | { ok: true; member: PublicLeaderboardEntry; stats: LeaderboardStatsSummary; warnings: FairPlayWarning[] }
  | { ok: false; status?: number; code?: string; error: string; warnings?: FairPlayWarning[]; offline?: boolean }
> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Offline — changes saved to this device.', offline: true };
  }
  try {
    const res = await fetch('/api/leaderboard/me', {
      method: 'PUT',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      member?: PublicLeaderboardEntry;
      stats?: LeaderboardStatsSummary;
      warnings?: FairPlayWarning[];
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.member) {
      return {
        ok: false,
        status: res.status,
        code: data.code,
        warnings: Array.isArray(data.warnings) ? data.warnings : undefined,
        error: data.error || 'Could not update your profile.',
      };
    }
    return {
      ok: true,
      member: data.member,
      stats: data.stats as LeaderboardStatsSummary,
      warnings: Array.isArray(data.warnings) ? data.warnings : [],
    };
  } catch {
    return { ok: false, error: 'Network error while syncing.', offline: true };
  }
}

export async function toggleFollowMember(
  targetLibraryId: string,
): Promise<
  | { ok: true; following: boolean; followingIds: string[]; followingCount: number; followersCount: number }
  | { ok: false; error: string; warning?: FairPlayWarning; offline?: boolean }
> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Connect to the internet to follow rivals.' };
  }
  try {
    const res = await fetch('/api/leaderboard/follow', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetLibraryId }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      following?: boolean;
      followingIds?: string[];
      followingCount?: number;
      followersCount?: number;
      warning?: FairPlayWarning;
      error?: string;
    };
    if (!res.ok || typeof data.following !== 'boolean') {
      return {
        ok: false,
        error: data.error || 'Could not update rival status.',
        warning: data.warning,
      };
    }
    return {
      ok: true,
      following: data.following,
      followingIds: Array.isArray(data.followingIds) ? data.followingIds : [],
      followingCount: data.followingCount ?? 0,
      followersCount: data.followersCount ?? 0,
    };
  } catch {
    return { ok: false, offline: true, error: 'Server unreachable right now.' };
  }
}

export async function fetchSocialProfile(): Promise<SocialProfileResponse | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  try {
    const res = await fetch('/api/leaderboard/social', {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as SocialProfileResponse;
    if (!data?.ok || !data.member) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchCompareMembers(
  targetLibraryId: string,
): Promise<CompareResponse | { ok: false; error: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, error: 'Connect online to compare stats side-by-side.' };
  }
  try {
    const res = await fetch(`/api/leaderboard/compare/${encodeURIComponent(targetLibraryId)}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    });
    const data = (await res.json().catch(() => ({}))) as CompareResponse & { error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Could not load comparison right now.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Network error loading comparison.' };
  }
}

export async function removeLeaderboardProfile(): Promise<boolean> {
  try {
    const res = await fetch('/api/leaderboard/me', {
      method: 'DELETE',
      cache: 'no-store',
      credentials: 'same-origin',
    });
    return res.ok;
  } catch {
    return false;
  }
}
