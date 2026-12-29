import type {
  ArchivedSeason,
  BatchId,
  DynamicBatchThresholds,
  PublicLeaderboardEntry,
  SeasonRecord,
} from './leaderboard';
import type { SaturnAvatarVariant } from '../types/assistant';

export interface LeaderboardStatsSummary {
  totalMembers: number;
  totalXp: number;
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

export interface LeaderboardFetchResult {
  online: boolean;
  members: PublicLeaderboardEntry[];
  selfLibraryId: string | null;
  stats: LeaderboardStatsSummary | null;
  error?: string;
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
    };
    return {
      online: true,
      members: Array.isArray(data.members) ? data.members : [],
      selfLibraryId: data.selfLibraryId ?? null,
      stats: data.stats ?? null,
    };
  } catch {
    return { online: false, members: [], selfLibraryId: null, stats: null };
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
}): Promise<{ ok: true; member: PublicLeaderboardEntry; stats: LeaderboardStatsSummary } | { ok: false; status?: number; code?: string; error: string; offline?: boolean }> {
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
      code?: string;
      error?: string;
    };
    if (!res.ok || !data.member) {
      return {
        ok: false,
        status: res.status,
        code: data.code,
        error: data.error || 'Could not update your profile.',
      };
    }
    return {
      ok: true,
      member: data.member,
      stats: data.stats as LeaderboardStatsSummary,
    };
  } catch {
    return { ok: false, error: 'Network error while syncing.', offline: true };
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
