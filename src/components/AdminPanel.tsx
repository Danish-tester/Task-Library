import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  Database,
  Flame,
  Globe,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  BATCH_TIERS,
  isSafeWinningImageDataUrl,
  type ArchivedSeason,
  type BatchId,
  type DynamicBatchThresholds,
  type PublicLeaderboardEntry,
  type SeasonRecord,
} from '../utils/leaderboard';

type AdminTabId = 'status' | 'users' | 'saturn' | 'leaderboard' | 'invites' | 'security';

const ADMIN_TABS: Array<{
  id: AdminTabId;
  label: string;
  shortLabel: string;
  icon: typeof Activity;
  path: string;
}> = [
  { id: 'status', label: 'Overview & App Status', shortLabel: 'Status', icon: Activity, path: '/admin/status' },
  { id: 'users', label: 'Users & Activity', shortLabel: 'Users', icon: Users, path: '/admin/users' },
  { id: 'saturn', label: 'Saturn Data', shortLabel: 'Saturn', icon: MessageSquare, path: '/admin/saturn' },
  { id: 'leaderboard', label: 'Leaderboard & Seasons', shortLabel: 'Ranks', icon: Trophy, path: '/admin/leaderboard' },
  { id: 'invites', label: 'Invites & Quotas', shortLabel: 'Invites', icon: KeyRound, path: '/admin/invites' },
  { id: 'security', label: 'Security & Access', shortLabel: 'Security', icon: ShieldCheck, path: '/admin/security' },
];

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface TelemetryShelf {
  id: string;
  name: string;
  timeWindow?: string;
  taskCount: number;
  doneCount: number;
}

interface TelemetryTask {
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

interface TelemetryPinnedGoal {
  id: string;
  title: string;
  time24: string;
  durationMinutes: number;
  completedToday: boolean;
  streak: number;
  recurrence: string;
}

interface TelemetryWorkSchedule {
  enabled: boolean;
  label: string;
  startTime: string;
  endTime: string;
  commuteBufferMinutes: number;
  windDownTime: string;
  activeWeekdays: number[];
}

interface TelemetryChatMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  appliedActions?: string[];
}

interface TesterSnapshot {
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

interface AdminAccountRow extends PublicLeaderboardEntry {
  hasPassword: boolean;
  activeSessionsCount: number;
  createdAt: string;
  lastLoginAt: string;
  fairPlayFlags?: Array<{
    id: string;
    code: string;
    title: string;
    detail: string;
    at: string;
  }>;
}

interface SaturnAnalytics {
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

interface SecurityChecklist {
  adminEmailConfigured: boolean;
  adminPasswordConfigured: boolean;
  failClosedSetupRemoved: boolean;
  httpOnlyAdminCookie: boolean;
  scryptUserPasswords: boolean;
  sameOriginGuardActive: boolean;
  noIndexAdminActive: boolean;
  inviteGateRequired: boolean;
  dataDirConfigured: boolean;
}

interface InviteTesterUsage {
  id: string;
  label: string;
  revoked: boolean;
  todayText: number;
  todayVoice: number;
  totalText: number;
  totalVoice: number;
  lastUsedAt: string | null;
}

interface WebsiteStatus {
  status: string;
  version: string;
  startedAt: string;
  uptimeSeconds: number;
  nodeVersion: string;
  dataDirConfigured: boolean;
  geminiConfigured: boolean;
  inviteGateRequired: boolean;
  telemetryStoreBytes: number;
  leaderboardStoreBytes: number;
  activeAdminSessions: number;
  activeMemberSessions: number;
  leaderboardStats: {
    totalMembers: number;
    totalXp: number;
    totalFairPlayFlags?: number;
    champion: { libraryId: string; name: string; xp: number; batchTitle: string } | null;
    batchCounts: Record<BatchId, number>;
    dynamicThresholds?: DynamicBatchThresholds;
    season?: SeasonRecord;
    pastSeasons?: ArchivedSeason[];
  };
}

interface OverviewResponse {
  generatedAt: string;
  websiteStatus: WebsiteStatus;
  securityChecklist: SecurityChecklist;
  saturnAnalytics: SaturnAnalytics;
  adminAccounts: AdminAccountRow[];
  leaderboardMembers: PublicLeaderboardEntry[];
  testers: TesterSnapshot[];
  usage: {
    dateUtc: string;
    limits: {
      perMinText: number;
      perDayText: number;
      perMinVoice: number;
      perDayVoice: number;
      globalDayText: number;
      globalDayVoice: number;
    };
    globalToday: { text: number; voice: number };
    testers: InviteTesterUsage[];
    activeSessions: number;
  };
}

interface UnifiedUserEntry {
  id: string;
  name: string;
  libraryId: string | null;
  account: AdminAccountRow | null;
  snapshot: TesterSnapshot | null;
  lastActiveAt: string;
}

function resolveInitialTab(): AdminTabId {
  if (typeof window === 'undefined') return 'status';
  const params = new URLSearchParams(window.location.search);
  const queryTab = params.get('tab')?.toLowerCase();
  if (queryTab && ADMIN_TABS.some((t) => t.id === queryTab)) {
    return queryTab as AdminTabId;
  }
  const seg = window.location.pathname.replace(/^\/admin\/?/, '').split('/')[0]?.toLowerCase();
  if (seg && ADMIN_TABS.some((t) => t.id === seg)) {
    return seg as AdminTabId;
  }
  return 'status';
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function formatFocusDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const d = Math.floor(safe / 86400);
  const h = Math.floor((safe % 86400) / 3600);
  const m = Math.floor((safe % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${safe}s`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminPanel() {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [claimedConfigured, setClaimedConfigured] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);

  const [nameInput, setNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [activeTab, setActiveTab] = useState<AdminTabId>(() => resolveInitialTab());
  const [userSearch, setUserSearch] = useState('');
  const [saturnSearch, setSaturnSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'tasks' | 'chats'>('overview');

  // Password reset state inside drawer
  const [resetPwDraft, setResetPwDraft] = useState('');
  const [resettingPw, setResettingPw] = useState(false);

  // Season controls
  const [seasonLabelDraft, setSeasonLabelDraft] = useState('');
  const [confirmSeasonReset, setConfirmSeasonReset] = useState(false);
  const [seasonBusy, setSeasonBusy] = useState(false);

  // Invite codes
  const [newInviteLabel, setNewInviteLabel] = useState('');
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [freshInvite, setFreshInvite] = useState<{ label: string; code: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Delete confirmations
  const [confirmDeleteUserKey, setConfirmDeleteUserKey] = useState<string | null>(null);

  const flash = useCallback((kind: 'ok' | 'error', text: string) => {
    setActionMessage({ kind, text });
    window.setTimeout(() => {
      setActionMessage((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const switchTab = useCallback((tab: AdminTabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const target = ADMIN_TABS.find((t) => t.id === tab)?.path ?? '/admin';
      if (window.location.pathname !== target) {
        window.history.replaceState({}, '', target);
      }
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setCheckingStatus(true);
    try {
      const res = await fetch('/api/admin/status', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          envConfigured?: boolean;
          claimedConfigured?: boolean;
          needsSetup?: boolean;
          authenticated?: boolean;
        };
        setEnvConfigured(Boolean(data.envConfigured));
        setClaimedConfigured(Boolean(data.claimedConfigured));
        setNeedsSetup(Boolean(data.needsSetup));
        setAuthenticated(Boolean(data.authenticated));
      }
    } catch {
      setAuthError('Could not reach the server. Please try again.');
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const fetchOverview = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        setAuthenticated(false);
        setOverview(null);
        setAuthError('Your admin session expired. Please sign in again.');
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setOverviewError(data.error || 'Could not load command console data.');
        return;
      }
      const data = (await res.json()) as OverviewResponse;
      setOverview(data);
    } catch {
      setOverviewError('Network error while loading admin data.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (authenticated) {
      void fetchOverview();
    }
  }, [authenticated, fetchOverview]);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const name = nameInput.trim();
    const password = passwordInput.trim();
    if (!name || !password) {
      setAuthError('Enter both admin name and password.');
      return;
    }
    if (needsSetup) {
      if (password.length < 8) {
        setAuthError('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPasswordInput.trim()) {
        setAuthError('Passwords do not match.');
        return;
      }
    }
    setSubmittingAuth(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setAuthError(
          data.error || (needsSetup ? 'Could not claim admin console.' : 'Incorrect admin name or password.'),
        );
        return;
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setNeedsSetup(false);
      if (!envConfigured) setClaimedConfigured(true);
      setAuthenticated(true);
    } catch {
      setAuthError('Could not reach the server. Please try again.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/admin/logout', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => {});
    setAuthenticated(false);
    setOverview(null);
    setSelectedUserId(null);
    setFreshInvite(null);
  };

  const handleRevokeAllSessions = async () => {
    const res = await fetch('/api/admin/sessions/revoke-all', {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (res.ok) {
      setAuthenticated(false);
      setOverview(null);
      setSelectedUserId(null);
      setAuthError('All admin sessions were signed out. Sign in again to continue.');
    } else {
      flash('error', 'Could not revoke admin sessions.');
    }
  };

  const handleResetUserPassword = async (libraryId: string) => {
    const pw = resetPwDraft.trim();
    if (pw.length < 6) {
      flash('error', 'Temporary password must be at least 6 characters.');
      return;
    }
    setResettingPw(true);
    try {
      const res = await fetch(`/api/admin/member/${encodeURIComponent(libraryId)}/reset-password`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: pw }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; name?: string };
      if (!res.ok) {
        flash('error', data.error || 'Could not reset password.');
        return;
      }
      setResetPwDraft('');
      flash('ok', `Password reset for ${data.name || libraryId}. Active sessions cleared.`);
      await fetchOverview();
    } finally {
      setResettingPw(false);
    }
  };

  const handleDeleteSnapshot = async (key: string) => {
    const res = await fetch(`/api/admin/tester/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.ok) {
      setConfirmDeleteUserKey(null);
      flash('ok', 'Synced snapshot removed.');
      await fetchOverview();
    } else {
      flash('error', 'Could not delete snapshot.');
    }
  };

  const handleDeleteMember = async (libraryId: string) => {
    const res = await fetch(`/api/admin/member/${encodeURIComponent(libraryId)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.ok) {
      setConfirmDeleteUserKey(null);
      if (selectedUserId === libraryId) setSelectedUserId(null);
      flash('ok', `Account ${libraryId} removed.`);
      await fetchOverview();
    } else {
      flash('error', 'Could not remove account.');
    }
  };

  const handleSeasonReset = async () => {
    setSeasonBusy(true);
    try {
      const res = await fetch('/api/admin/season/reset', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: seasonLabelDraft.trim() || undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        season?: SeasonRecord;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        flash('error', data.error || 'Could not reset season.');
        return;
      }
      setSeasonLabelDraft('');
      setConfirmSeasonReset(false);
      flash('ok', `Archived previous winners and started ${data.season?.label ?? 'new season'}.`);
      await fetchOverview();
    } finally {
      setSeasonBusy(false);
    }
  };

  const handleToggleAutoMonthly = async (next: boolean) => {
    setSeasonBusy(true);
    try {
      const res = await fetch('/api/admin/season/settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoMonthlyReset: next }),
      });
      if (res.ok) {
        flash('ok', next ? 'Auto-monthly season reset enabled.' : 'Auto-monthly season reset disabled.');
        await fetchOverview();
      } else {
        flash('error', 'Could not update season setting.');
      }
    } finally {
      setSeasonBusy(false);
    }
  };

  const handleCreateInvite = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    try {
      const res = await fetch('/api/admin/invites', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: newInviteLabel.trim() || 'Tester' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        label?: string;
        code?: string;
        error?: string;
      };
      if (!res.ok || !data.code) {
        flash('error', data.error || 'Could not create invite code.');
        return;
      }
      setFreshInvite({ label: data.label || 'Tester', code: data.code });
      setNewInviteLabel('');
      await fetchOverview();
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    const res = await fetch(`/api/admin/invites/${encodeURIComponent(id)}/revoke`, {
      method: 'POST',
      credentials: 'same-origin',
    });
    if (res.ok) {
      flash('ok', 'Invite code revoked.');
      await fetchOverview();
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  // Merge registered accounts and synced snapshots into one searchable user directory
  const unifiedUsers = useMemo<UnifiedUserEntry[]>(() => {
    const byId = new Map<string, UnifiedUserEntry>();
    for (const acc of overview?.adminAccounts ?? []) {
      byId.set(acc.libraryId, {
        id: acc.libraryId,
        name: acc.name,
        libraryId: acc.libraryId,
        account: acc,
        snapshot: null,
        lastActiveAt: acc.lastLoginAt || acc.updatedAt,
      });
    }
    for (const snap of overview?.testers ?? []) {
      const libId = snap.libraryId || snap.profile.libraryId || null;
      if (libId && byId.has(libId)) {
        const existing = byId.get(libId)!;
        existing.snapshot = snap;
        if (snap.lastSeenAt > existing.lastActiveAt) {
          existing.lastActiveAt = snap.lastSeenAt;
        }
      } else {
        const entryId = libId || snap.key;
        byId.set(entryId, {
          id: entryId,
          name: snap.profile.name || snap.label,
          libraryId: libId,
          account: null,
          snapshot: snap,
          lastActiveAt: snap.lastSeenAt,
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));
  }, [overview?.adminAccounts, overview?.testers]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return unifiedUsers;
    return unifiedUsers.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        (u.libraryId && u.libraryId.toLowerCase().includes(q)) ||
        (u.snapshot?.profile.mainGoal.toLowerCase().includes(q) ?? false) ||
        (u.account?.mainGoal.toLowerCase().includes(q) ?? false),
    );
  }, [unifiedUsers, userSearch]);

  const selectedUser = useMemo(
    () => unifiedUsers.find((u) => u.id === selectedUserId) ?? null,
    [unifiedUsers, selectedUserId],
  );

  const filteredSaturnMessages = useMemo(() => {
    const msgs = overview?.saturnAnalytics.recentMessages ?? [];
    const q = saturnSearch.trim().toLowerCase();
    if (!q) return msgs;
    return msgs.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.userName.toLowerCase().includes(q) ||
        (m.libraryId && m.libraryId.toLowerCase().includes(q)),
    );
  }, [overview?.saturnAnalytics.recentMessages, saturnSearch]);

  const totals = useMemo(() => {
    const snaps = overview?.testers ?? [];
    const totalTasks = snaps.reduce((sum, t) => sum + t.summary.totalTasks, 0);
    const completedTasks = snaps.reduce((sum, t) => sum + t.summary.completedTasks, 0);
    const focusMinutes = snaps.reduce((sum, t) => sum + t.summary.todayFocusMinutes, 0);
    const pct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    return { totalTasks, completedTasks, focusMinutes, pct };
  }, [overview?.testers]);

  // --- Hidden Minimalist Obsidian & Champagne-Gold Admin Gate ---
  if (!authenticated) {
    return (
      <div className="min-h-[100dvh] bg-[#090B0E] text-[#F4F1EA] flex items-center justify-center p-4 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(ellipse 68% 50% at 50% 18%, rgba(214,185,122,0.12) 0%, transparent 62%), radial-gradient(rgba(244,241,234,0.12) 0.7px, transparent 0.7px)',
            backgroundSize: '100% 100%, 38px 38px',
          }}
        />
        <div
          data-testid="admin-login-gate"
          className="cosmic-moment-enter relative w-full max-w-[430px] rounded-[24px] bg-[#0E1117]/95 border border-[#D6B97A]/26 shadow-[0_32px_90px_-24px_rgba(0,0,0,0.86)] p-6 sm:p-8 flex flex-col gap-5"
        >
          <div className="flex items-center gap-3.5">
            <span className="w-11 h-11 rounded-xl bg-[#D6B97A]/14 border border-[#D6B97A]/35 text-[#E7CA89] inline-flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-[24px] leading-tight font-medium text-[#F4F1EA]">
                Command Console
              </h1>
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#D6B97A]/85 mt-0.5">
                {needsSetup ? 'First-Run Owner Setup' : 'Private Organizer Access'}
              </p>
            </div>
          </div>

          {checkingStatus ? (
            <div className="py-10 flex items-center justify-center gap-2 text-[13px] text-[#A8A39A]">
              <Loader2 className="w-4 h-4 animate-spin text-[#D6B97A]" aria-hidden="true" />
              <span>Checking console status...</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handleLoginSubmit(e)} className="flex flex-col gap-3.5">
              {needsSetup && (
                <div
                  data-testid="admin-setup-notice"
                  className="rounded-xl bg-[#D6B97A]/10 border border-[#D6B97A]/30 p-3.5 text-[12.5px] leading-relaxed text-[#E7CA89]"
                >
                  Claim your private admin login once. Your password is salted and hashed with scrypt on the server, and this setup form locks permanently after saving.
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="admin-name-input"
                  className="text-[12px] font-medium text-[#D6D0C5]"
                >
                  Admin Name
                </label>
                <input
                  id="admin-name-input"
                  data-testid="admin-name-input"
                  type="text"
                  autoComplete="username"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder={needsSetup ? 'Choose your admin name' : 'Enter your admin name'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090B0E] border border-[#F4F1EA]/16 text-[14px] text-[#F4F1EA] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D6B97A]/70 focus:ring-2 focus:ring-[#D6B97A]/25"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="admin-password-input"
                  className="text-[12px] font-medium text-[#D6D0C5]"
                >
                  Password
                </label>
                <input
                  id="admin-password-input"
                  data-testid="admin-password-input"
                  type="password"
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  placeholder={needsSetup ? 'Create a strong password (8+ chars)' : 'Enter your password'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090B0E] border border-[#F4F1EA]/16 text-[14px] text-[#F4F1EA] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D6B97A]/70 focus:ring-2 focus:ring-[#D6B97A]/25"
                />
              </div>

              {needsSetup && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="admin-password-confirm-input"
                    className="text-[12px] font-medium text-[#D6D0C5]"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-password-confirm-input"
                    data-testid="admin-password-confirm-input"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => {
                      setConfirmPasswordInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="Repeat your password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#090B0E] border border-[#F4F1EA]/16 text-[14px] text-[#F4F1EA] placeholder:text-[#6E6A63] focus:outline-none focus:border-[#D6B97A]/70 focus:ring-2 focus:ring-[#D6B97A]/25"
                  />
                </div>
              )}

              {authError && (
                <p
                  role="alert"
                  data-testid="admin-auth-error"
                  className="rounded-xl bg-[#3A1A16]/85 border border-[#C95C49]/45 px-3 py-2 text-[12.5px] font-medium text-[#F5B2A5]"
                >
                  {authError}
                </p>
              )}

              <button
                type="submit"
                data-testid="admin-submit-btn"
                disabled={submittingAuth}
                className="cosmic-glow-btn w-full min-h-[46px] rounded-xl bg-[#F4F1EA] hover:bg-[#E7CA89] text-[#090B0E] text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submittingAuth ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{needsSetup ? 'Securing console...' : 'Verifying...'}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>{needsSetup ? 'Claim Admin Console' : 'Sign In'}</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-center text-[#8B867D]">
                {envConfigured
                  ? 'Verified against server environment secrets with HttpOnly cookies.'
                  : claimedConfigured
                    ? 'Verified via scrypt hash and HttpOnly session cookie.'
                    : 'Set ADMIN_USERNAME and ADMIN_PASSWORD in Secrets anytime to override.'}
              </p>
            </form>
          )}

          <a
            href="/"
            className="inline-flex items-center justify-center gap-1.5 text-[12.5px] font-medium text-[#A8A39A] hover:text-[#F4F1EA] pt-3 border-t border-[#F4F1EA]/10 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Task Library</span>
          </a>
        </div>
      </div>
    );
  }

  const ws = overview?.websiteStatus;
  const limits = overview?.usage.limits;
  const textPct = limits && limits.globalDayText > 0
    ? Math.min(100, Math.round(((overview?.usage.globalToday.text ?? 0) / limits.globalDayText) * 100))
    : 0;
  const voicePct = limits && limits.globalDayVoice > 0
    ? Math.min(100, Math.round(((overview?.usage.globalToday.voice ?? 0) / limits.globalDayVoice) * 100))
    : 0;

  return (
    <div
      data-testid="admin-console"
      className="min-h-[100dvh] bg-[#F5EFE6] dark:bg-[#0D1118] text-[#1C261F] dark:text-[#F4ECE0] flex flex-col lg:flex-row"
    >
      {/* Desktop Persistent Sidebar (248px) */}
      <aside className="hidden lg:flex lg:w-[248px] shrink-0 flex-col border-r border-[#8E6747]/18 dark:border-white/10 bg-[#FAF6EF] dark:bg-[#12161F] sticky top-0 h-[100dvh]">
        <div className="h-16 px-5 border-b border-[#8E6747]/14 dark:border-white/10 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-[#1D4A2E] dark:bg-[#233E2F] text-[#FAF6EE] dark:text-[#6EE09A] inline-flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-[17px] font-semibold leading-tight truncate">
              Task Library
            </p>
            <p className="text-[10.5px] font-mono uppercase tracking-[0.12em] text-[#6E6050] dark:text-[#9A8F82]">
              Admin Console
            </p>
          </div>
        </div>

        <nav aria-label="Admin sections" className="flex-1 px-3 py-4 flex flex-col gap-1 overflow-y-auto">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`admin-nav-${tab.id}`}
                onClick={() => switchTab(tab.id)}
                className={`w-full h-10 px-3 rounded-xl text-[13px] font-semibold flex items-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#233E2F] dark:text-[#7CE0A6]'
                    : 'text-[#5C4939] dark:text-[#B9AFA2] hover:bg-[#EFE8DA] dark:hover:bg-white/6'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-2">
          <a
            href="/"
            className="h-9 px-3 rounded-xl text-[12.5px] font-semibold text-[#5C4939] dark:text-[#B9AFA2] hover:bg-[#EFE8DA] dark:hover:bg-white/6 flex items-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to App</span>
          </a>
          <button
            type="button"
            data-testid="admin-signout-btn"
            onClick={() => void handleSignOut()}
            className="h-9 px-3 rounded-xl border border-[#8E6747]/25 dark:border-white/12 text-[12.5px] font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#331B17] flex items-center gap-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Top Header */}
        <header className="sticky top-0 z-30 bg-[#FAF6EF]/95 dark:bg-[#12161F]/95 backdrop-blur-md border-b border-[#8E6747]/16 dark:border-white/10">
          <div className="px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-display text-[20px] sm:text-[22px] font-semibold leading-tight truncate">
                {ADMIN_TABS.find((t) => t.id === activeTab)?.label}
              </h1>
              <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] truncate">
                {overview ? `Synced ${formatRelativeTime(overview.generatedAt)}` : 'Loading telemetry...'}
                {ws ? ` · ${ws.status.toUpperCase()} v${ws.version}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="admin-refresh-btn"
                onClick={() => void fetchOverview()}
                disabled={loadingOverview}
                className="h-9 px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#202632] text-[#2F261D] dark:text-[#EAE0D2] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="lg:hidden h-9 px-3 rounded-xl border border-[#8E6747]/25 dark:border-white/14 text-[12px] font-semibold text-[#A63A2B] dark:text-[#F2A391] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Out</span>
              </button>
            </div>
          </div>

          {/* Mobile Horizontal Tab Bar */}
          <nav
            aria-label="Mobile admin sections"
            className="lg:hidden flex gap-1.5 overflow-x-auto px-4 pb-2.5"
          >
            {ADMIN_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  className={`shrink-0 h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#233E2F] dark:text-[#7CE0A6]'
                      : 'bg-[#EFE8DA] dark:bg-[#1B212C] text-[#5C4939] dark:text-[#B9AFA2]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* Tab Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto flex flex-col gap-5">
          {overviewError && (
            <div className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/30 px-4 py-2.5 text-[13px] text-[#A63A2B] dark:text-[#F2A391]">
              {overviewError}
            </div>
          )}
          {actionMessage && (
            <div
              role="status"
              className={`rounded-xl px-4 py-2.5 text-[13px] font-medium border ${
                actionMessage.kind === 'ok'
                  ? 'bg-[#E7F2EB] dark:bg-[#162C20] border-[#1D4A2E]/25 dark:border-[#6EE09A]/30 text-[#1D4A2E] dark:text-[#7CE0A6]'
                  : 'bg-[#FFF5F2] dark:bg-[#331B17] border-[#A63A2B]/30 text-[#A63A2B] dark:text-[#F2A391]'
              }`}
            >
              {actionMessage.text}
            </div>
          )}

          {/* TAB 1: OVERVIEW & APP STATUS */}
          {activeTab === 'status' && (
            <div className="flex flex-col gap-5">
              {/* KPI Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <Users className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                    <span>Total Users</span>
                  </div>
                  <p className="mt-2 font-display text-[28px] font-semibold leading-none tabular-nums">
                    {unifiedUsers.length}
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                    {overview?.adminAccounts.length ?? 0} registered · {overview?.testers.length ?? 0} synced
                  </p>
                </div>

                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                    <span>Tasks Completed</span>
                  </div>
                  <p className="mt-2 font-display text-[28px] font-semibold leading-none tabular-nums">
                    {totals.completedTasks}
                    <span className="text-[14px] font-mono text-[#6E6050] dark:text-[#9A8F82] ml-1">/ {totals.totalTasks}</span>
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-[#1D4A2E] dark:text-[#6EE09A] tabular-nums">
                    {totals.pct}% across synced users
                  </p>
                </div>

                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <Timer className="w-3.5 h-3.5 text-[#B47D22] dark:text-[#F5CE6B]" aria-hidden="true" />
                    <span>Focus Logged Today</span>
                  </div>
                  <p className="mt-2 font-display text-[28px] font-semibold leading-none tabular-nums">
                    {formatFocusDuration(totals.focusMinutes)}
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                    {overview?.saturnAnalytics.messagesToday ?? 0} Saturn msgs today
                  </p>
                </div>

                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <Globe className="w-3.5 h-3.5 text-[#3B5998] dark:text-[#8FB4F8]" aria-hidden="true" />
                    <span>Server Uptime</span>
                  </div>
                  <p className="mt-2 font-display text-[28px] font-semibold leading-none tabular-nums">
                    {ws ? formatUptime(ws.uptimeSeconds) : '—'}
                  </p>
                  <p className="mt-1 text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82]">
                    {ws?.nodeVersion ?? '—'} · v{ws?.version ?? '1.0.0'}
                  </p>
                </div>
              </section>

              {/* System Health & Daily Quotas */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <section className="lg:col-span-7 rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-3.5">
                  <h2 className="font-display text-[19px] font-semibold">Runtime &amp; Storage</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-[12.5px]">
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">DATA_DIR</span>
                      <span className="font-mono font-semibold">{ws?.dataDirConfigured ? 'Persistent' : 'Default ./data'}</span>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Gemini API</span>
                      <span className="font-mono font-semibold">{ws?.geminiConfigured ? 'Configured' : 'Missing key'}</span>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Invite Gate</span>
                      <span className="font-mono font-semibold">{ws?.inviteGateRequired ? 'Required' : 'Open Beta'}</span>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Telemetry Store</span>
                      <span className="font-mono font-semibold tabular-nums">{ws ? formatBytes(ws.telemetryStoreBytes) : '—'}</span>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Accounts Store</span>
                      <span className="font-mono font-semibold tabular-nums">{ws ? formatBytes(ws.leaderboardStoreBytes) : '—'}</span>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3">
                      <span className="block text-[10.5px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Active Sessions</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {ws?.activeAdminSessions ?? 0}A · {ws?.activeMemberSessions ?? 0}U
                      </span>
                    </div>
                  </div>
                </section>

                <section className="lg:col-span-5 rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-4">
                  <h2 className="font-display text-[19px] font-semibold">Daily API Quota ({overview?.usage.dateUtc ?? 'UTC'})</h2>
                  <div className="flex flex-col gap-3">
                    <div>
                      <div className="flex justify-between text-[12px] font-mono mb-1 tabular-nums">
                        <span>Text Requests</span>
                        <span>{overview?.usage.globalToday.text ?? 0} / {limits?.globalDayText ?? 200}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EFE8DA] dark:bg-[#232936] overflow-hidden">
                        <div className="h-full bg-[#1D4A2E] dark:bg-[#6EE09A] rounded-full" style={{ width: `${textPct}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[12px] font-mono mb-1 tabular-nums">
                        <span>Voice (TTS) Requests</span>
                        <span>{overview?.usage.globalToday.voice ?? 0} / {limits?.globalDayVoice ?? 60}</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EFE8DA] dark:bg-[#232936] overflow-hidden">
                        <div className="h-full bg-[#B99242] dark:bg-[#F5CE6B] rounded-full" style={{ width: `${voicePct}%` }} />
                      </div>
                    </div>
                    {ws?.leaderboardStats.season && (
                      <div className="pt-2 border-t border-[#8E6747]/12 dark:border-white/10 text-[12px] flex items-center justify-between gap-2">
                        <span className="text-[#6E6050] dark:text-[#9A8F82]">Current Season</span>
                        <span className="font-mono font-semibold truncate">{ws.leaderboardStats.season.label}</span>
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Recent Sync Feed */}
              <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5">
                <h2 className="font-display text-[19px] font-semibold mb-3">Recent Sync Activity</h2>
                {(overview?.testers ?? []).length === 0 ? (
                  <p className="text-[13px] text-[#6E6050] dark:text-[#9A8F82]">
                    No synced snapshots yet. Users sync automatically when online.
                  </p>
                ) : (
                  <div className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                    {(overview?.testers ?? []).slice(0, 8).map((snap) => (
                      <div key={snap.key} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                        <div className="min-w-0">
                          <span className="font-semibold">{snap.profile.name || snap.label}</span>
                          {(snap.libraryId || snap.profile.libraryId) && (
                            <span className="ml-2 font-mono text-[11px] text-[#6E6050] dark:text-[#F5CE6B]">
                              {snap.libraryId || snap.profile.libraryId}
                            </span>
                          )}
                          <span className="block text-[11.5px] text-[#6E6050] dark:text-[#9A8F82] truncate">
                            {snap.summary.completedTasks}/{snap.summary.totalTasks} tasks · {snap.summary.todayFocusMinutes}m focus · {snap.summary.saturnMessagesCount} msgs
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82] shrink-0">
                          {formatRelativeTime(snap.lastSeenAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: USERS & ACTIVITY */}
          {activeTab === 'users' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-[#7E6C59] dark:text-[#8E8477] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    data-testid="admin-users-search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, LIB-XXXX-XX, or goal..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/22 dark:border-white/12 text-[13px] focus:outline-none focus:ring-2 focus:ring-[#1D4A2E]/35"
                  />
                </div>
                <span className="font-mono text-[12px] text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                  {filteredUsers.length} user{filteredUsers.length === 1 ? '' : 's'}
                </span>
              </div>

              {filteredUsers.length === 0 ? (
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-8 text-center text-[13.5px] text-[#6E6050] dark:text-[#9A8F82]">
                  No users match your search yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredUsers.map((entry) => {
                    const snap = entry.snapshot;
                    const acc = entry.account;
                    const pct =
                      snap && snap.summary.totalTasks > 0
                        ? Math.round((snap.summary.completedTasks / snap.summary.totalTasks) * 100)
                        : 0;
                    const ambition = snap?.profile.mainGoal || acc?.mainGoal || 'No ambition set yet';
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        data-testid="admin-user-card"
                        onClick={() => {
                          setSelectedUserId(entry.id);
                          setDetailTab('overview');
                          setResetPwDraft('');
                        }}
                        className="text-left rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 hover:border-[#1D4A2E]/45 dark:hover:border-[#D9B568]/45 p-4 flex flex-col gap-3 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h2 className="font-display text-[18px] font-semibold leading-tight truncate">
                              {entry.name}
                            </h2>
                            <p className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82] truncate">
                              {entry.libraryId || 'Preview Snapshot'} · {formatRelativeTime(entry.lastActiveAt)}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className="rounded-lg bg-[#E7F2EB] dark:bg-[#193024] text-[#1D4A2E] dark:text-[#6EE09A] px-2 py-1 text-[11px] font-mono font-semibold tabular-nums">
                              {acc ? `${acc.batchTitle} · ${acc.xp.toLocaleString()} XP` : `${pct}% done`}
                            </span>
                            {acc && (acc.fairPlayWarningCount ?? 0) > 0 && (
                              <span className="rounded-md bg-[#F8E4DE] dark:bg-[#46211A] text-[#A63A2B] dark:text-[#F2A391] px-1.5 py-0.5 text-[10px] font-mono font-semibold tabular-nums">
                                {acc.fairPlayWarningCount} flag{acc.fairPlayWarningCount === 1 ? '' : 's'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="rounded-xl bg-[#F6EFE2] dark:bg-[#1C222D] px-3 py-2 flex items-start gap-2">
                          <Target className="w-3.5 h-3.5 mt-0.5 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                          <p className="text-[12.5px] leading-snug text-[#3E3328] dark:text-[#DDD2C1] line-clamp-2">
                            {ambition}
                          </p>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[12px] font-mono tabular-nums">
                          <div className="rounded-lg bg-[#FAF6EE] dark:bg-[#10141C] px-2.5 py-1.5">
                            <span className="block text-[10px] font-sans uppercase text-[#7E6C59] dark:text-[#8E8477]">Tasks</span>
                            {snap ? `${snap.summary.completedTasks}/${snap.summary.totalTasks}` : acc ? acc.tasksCompleted : '—'}
                          </div>
                          <div className="rounded-lg bg-[#FAF6EE] dark:bg-[#10141C] px-2.5 py-1.5">
                            <span className="block text-[10px] font-sans uppercase text-[#7E6C59] dark:text-[#8E8477]">Focus</span>
                            {snap ? formatFocusDuration(snap.summary.todayFocusMinutes) : acc ? `${acc.focusMinutes}m` : '—'}
                          </div>
                          <div className="rounded-lg bg-[#FAF6EE] dark:bg-[#10141C] px-2.5 py-1.5">
                            <span className="block text-[10px] font-sans uppercase text-[#7E6C59] dark:text-[#8E8477]">Streak</span>
                            {acc ? `${acc.activeStreak}d` : snap?.profile.activeStreak ? `${snap.profile.activeStreak}d` : '0d'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SATURN DATA */}
          {activeTab === 'saturn' && (
            <div className="flex flex-col gap-5">
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Conversations</span>
                  <p className="mt-1.5 font-display text-[26px] font-semibold tabular-nums">
                    {overview?.saturnAnalytics.totalConversations ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Messages Today</span>
                  <p className="mt-1.5 font-display text-[26px] font-semibold tabular-nums">
                    {overview?.saturnAnalytics.messagesToday ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Total Exchanges</span>
                  <p className="mt-1.5 font-display text-[26px] font-semibold tabular-nums">
                    {(overview?.saturnAnalytics.totalUserMessages ?? 0) + (overview?.saturnAnalytics.totalAssistantMessages ?? 0)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">Avg Chat Depth</span>
                  <p className="mt-1.5 font-display text-[26px] font-semibold tabular-nums">
                    {overview?.saturnAnalytics.avgChatDepth ?? 0} msgs
                  </p>
                </div>
              </section>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <h2 className="font-display text-[17px] font-semibold mb-3">Buddy vs Mentor Split</h2>
                  <div className="flex flex-col gap-2 text-[12.5px] font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span>Buddy</span>
                      <span>{overview?.saturnAnalytics.styleSplit.buddy ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Mentor</span>
                      <span>{overview?.saturnAnalytics.styleSplit.mentor ?? 0}</span>
                    </div>
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4">
                  <h2 className="font-display text-[17px] font-semibold mb-3">Avatar Styles</h2>
                  <div className="flex flex-col gap-1.5 text-[12.5px] font-mono tabular-nums">
                    {Object.entries(overview?.saturnAnalytics.avatarDistribution ?? {}).length === 0 ? (
                      <span className="text-[#6E6050] dark:text-[#9A8F82] font-sans">No data yet</span>
                    ) : (
                      Object.entries(overview?.saturnAnalytics.avatarDistribution ?? {}).map(([k, v]) => (
                        <div key={k} className="flex justify-between capitalize">
                          <span>{k}</span>
                          <span>{v}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-[19px] font-semibold">Recent Chat Transcripts</h2>
                  <div className="relative w-full sm:w-72">
                    <Search className="w-4 h-4 text-[#7E6C59] dark:text-[#8E8477] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="search"
                      value={saturnSearch}
                      onChange={(e) => setSaturnSearch(e.target.value)}
                      placeholder="Filter messages or user..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] border border-[#8E6747]/20 dark:border-white/12 text-[12.5px] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredSaturnMessages.length === 0 ? (
                  <p className="text-[13px] text-[#6E6050] dark:text-[#9A8F82] py-4">
                    No Saturn messages recorded yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-[480px] overflow-y-auto pr-1">
                    {filteredSaturnMessages.map((msg, idx) => (
                      <div
                        key={`${msg.testerKey}-${msg.timestamp}-${idx}`}
                        className={`rounded-xl px-3.5 py-2.5 text-[12.5px] border ${
                          msg.role === 'user'
                            ? 'bg-[#EEF4EF] dark:bg-[#14221B] border-[#1D4A2E]/18 dark:border-[#4FA975]/25'
                            : 'bg-[#FAF6EE] dark:bg-[#10141C] border-[#8E6747]/15 dark:border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] mb-1">
                          <span>
                            <strong className="text-[#1C261F] dark:text-[#F4ECE0]">{msg.userName}</strong>{' '}
                            {msg.libraryId ? `(${msg.libraryId})` : ''} · {msg.role === 'user' ? 'User' : 'Saturn'}
                          </span>
                          <span>{new Date(msg.timestamp).toLocaleString()}</span>
                        </div>
                        <p className="leading-relaxed whitespace-pre-wrap break-words">{msg.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: LEADERBOARD & SEASONS */}
          {activeTab === 'leaderboard' && (
            <div className="flex flex-col gap-5">
              {/* Season Control Card */}
              <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-[20px] font-semibold flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#B99242] dark:text-[#F5CE6B]" aria-hidden="true" />
                      <span>{ws?.leaderboardStats.season?.label ?? 'Current Season'}</span>
                    </h2>
                    <p className="text-[12.5px] text-[#6E6050] dark:text-[#9A8F82] mt-0.5">
                      Top batches scale dynamically with community XP. Season resets archive the Top 3 champions while keeping all-time XP and accounts intact.
                      {typeof ws?.leaderboardStats.totalFairPlayFlags === 'number' && (
                        <> · Fair-play flags: <strong className="font-mono tabular-nums">{ws.leaderboardStats.totalFairPlayFlags}</strong></>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="admin-toggle-auto-monthly"
                    disabled={seasonBusy}
                    onClick={() => void handleToggleAutoMonthly(!ws?.leaderboardStats.season?.autoMonthlyReset)}
                    className={`h-9 px-3.5 rounded-xl text-[12px] font-semibold border cursor-pointer whitespace-nowrap ${
                      ws?.leaderboardStats.season?.autoMonthlyReset
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#233E2F] dark:text-[#7CE0A6]'
                        : 'bg-[#FAF6EE] dark:bg-[#10141C] text-[#5C4939] dark:text-[#B9AFA2] border-[#8E6747]/25 dark:border-white/14'
                    }`}
                  >
                    Auto-Monthly Reset: {ws?.leaderboardStats.season?.autoMonthlyReset ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                  <input
                    type="text"
                    maxLength={60}
                    value={seasonLabelDraft}
                    onChange={(e) => setSeasonLabelDraft(e.target.value)}
                    placeholder="Optional next season label (e.g. Season 2 · Winter Sprint)"
                    className="flex-1 min-w-[220px] h-10 px-3 rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] border border-[#8E6747]/25 dark:border-white/14 text-[13px]"
                  />
                  {!confirmSeasonReset ? (
                    <button
                      type="button"
                      data-testid="admin-season-reset-trigger"
                      onClick={() => setConfirmSeasonReset(true)}
                      className="h-10 px-4 rounded-xl bg-[#FBEAE5] dark:bg-[#331B17] border border-[#A63A2B]/30 text-[#A63A2B] dark:text-[#F2A391] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset Season &amp; Archive</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="admin-season-reset-confirm"
                        disabled={seasonBusy}
                        onClick={() => void handleSeasonReset()}
                        className="h-10 px-4 rounded-xl bg-[#A63A2B] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {seasonBusy ? 'Resetting...' : 'Confirm Reset'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSeasonReset(false)}
                        className="h-10 px-3 rounded-xl border border-[#8E6747]/25 dark:border-white/14 text-[12.5px] font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* Dynamic Batch Thresholds Table */}
              <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 overflow-x-auto">
                <table className="w-full text-left text-[13px] min-w-[540px]">
                  <thead className="bg-[#F6EFE2] dark:bg-[#1B212C] text-[11px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Batch</th>
                      <th className="px-4 py-3 font-semibold">Baseline XP</th>
                      <th className="px-4 py-3 font-semibold">Active Dynamic XP</th>
                      <th className="px-4 py-3 font-semibold text-right">Members</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8E6747]/12 dark:divide-white/8 font-mono tabular-nums">
                    {BATCH_TIERS.map((tier) => {
                      const activeMin =
                        ws?.leaderboardStats.dynamicThresholds?.thresholds[tier.id] ?? tier.minXp;
                      const scaled = activeMin > tier.minXp;
                      return (
                        <tr key={tier.id}>
                          <td className="px-4 py-2.5 font-sans font-semibold">
                            {tier.batchNumber ? `Batch ${tier.roman} · ${tier.title}` : tier.title}
                          </td>
                          <td className="px-4 py-2.5 text-[#6E6050] dark:text-[#9A8F82]">
                            {tier.minXp.toLocaleString()} XP
                          </td>
                          <td className={`px-4 py-2.5 font-bold ${scaled ? 'text-[#B47D22] dark:text-[#F5CE6B]' : ''}`}>
                            {activeMin.toLocaleString()} XP {scaled ? '(Scaled)' : ''}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {ws?.leaderboardStats.batchCounts[tier.id] ?? 0}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              {/* Ranked Members Moderation Table */}
              <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 overflow-x-auto">
                <table className="w-full text-left text-[13px] min-w-[680px]">
                  <thead className="bg-[#F6EFE2] dark:bg-[#1B212C] text-[11px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Rank</th>
                      <th className="px-4 py-3 font-semibold">Member / Library ID</th>
                      <th className="px-4 py-3 font-semibold">Batch</th>
                      <th className="px-4 py-3 font-semibold">Season XP</th>
                      <th className="px-4 py-3 font-semibold">Moment</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                    {(overview?.leaderboardMembers ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[#6E6050] dark:text-[#9A8F82]">
                          No registered leaderboard members yet.
                        </td>
                      </tr>
                    ) : (
                      (overview?.leaderboardMembers ?? []).map((m) => (
                        <tr key={m.libraryId}>
                          <td className="px-4 py-3 font-mono font-bold tabular-nums">
                            {m.rank === 1 ? '👑 #1' : `#${m.rank}`}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold leading-tight inline-flex items-center gap-1.5">
                              <span>{m.name}</span>
                              {(m.fairPlayWarningCount ?? 0) > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-[#F8E4DE] dark:bg-[#46211A] text-[#A63A2B] dark:text-[#F2A391] font-mono text-[10px] font-semibold tabular-nums">
                                  {m.fairPlayWarningCount} flag{m.fairPlayWarningCount === 1 ? '' : 's'}
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-[11px] text-[#6E6050] dark:text-[#9A8F82]">{m.libraryId}</p>
                          </td>
                          <td className="px-4 py-3 text-[12px] font-semibold">
                            {m.batchTitle === 'Learner' ? 'Learner' : `Batch ${m.batchRoman} · ${m.batchTitle}`}
                          </td>
                          <td className="px-4 py-3 font-mono text-[12px] tabular-nums">
                            <span className="font-bold text-[#1D4A2E] dark:text-[#F5CE6B]">{m.xp.toLocaleString()} XP</span>
                            <span className="block text-[10.5px] text-[#6E6050] dark:text-[#9A8F82]">
                              {m.tasksCompleted} tasks · {m.focusMinutes}m · {m.activeStreak}d
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {m.winningMomentImage && isSafeWinningImageDataUrl(m.winningMomentImage) ? (
                              <img
                                src={m.winningMomentImage}
                                alt={m.winningMomentCaption || m.name}
                                className="w-12 h-9 rounded-lg object-cover border border-black/10 dark:border-white/15"
                              />
                            ) : (
                              <span className="text-[11px] text-[#7E6C59] dark:text-[#8E8477]">None</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => void handleDeleteMember(m.libraryId)}
                              className="px-2.5 py-1 rounded-lg text-[12px] font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#331B17] cursor-pointer"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>

              {(ws?.leaderboardStats.pastSeasons?.length ?? 0) > 0 && (
                <section className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5">
                  <h2 className="font-display text-[18px] font-semibold mb-3">Archived Seasons</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ws?.leaderboardStats.pastSeasons?.map((s) => (
                      <div key={s.number} className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] p-3.5 border border-[#8E6747]/15 dark:border-white/10">
                        <p className="font-semibold text-[14px]">{s.label}</p>
                        <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] mb-2">
                          Ended {new Date(s.endedAt).toLocaleDateString()} · {s.totalMembers} explorers
                        </p>
                        {s.champions.map((c) => (
                          <p key={c.libraryId} className="text-[12px] font-mono flex justify-between">
                            <span>#{c.rank} {c.name} ({c.batchTitle})</span>
                            <span className="font-bold">{c.xp.toLocaleString()} XP</span>
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 5: INVITES & QUOTAS */}
          {activeTab === 'invites' && (
            <div className="flex flex-col gap-4">
              <form
                onSubmit={(e) => void handleCreateInvite(e)}
                className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-4 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  maxLength={48}
                  value={newInviteLabel}
                  onChange={(e) => setNewInviteLabel(e.target.value)}
                  placeholder="Tester name / label (e.g., Aarav)"
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] border border-[#8E6747]/25 dark:border-white/14 text-[13.5px]"
                />
                <button
                  type="submit"
                  disabled={creatingInvite}
                  className="h-10 px-4 rounded-xl bg-[#1D4A2E] hover:bg-[#163A24] text-[#FAF6EE] text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Create Invite Code</span>
                </button>
              </form>

              {freshInvite && (
                <div className="rounded-2xl bg-[#E7F2EB] dark:bg-[#162C20] border border-[#1D4A2E]/25 dark:border-[#6EE09A]/30 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[12px] font-semibold text-[#1D4A2E] dark:text-[#6EE09A]">
                      New code for {freshInvite.label} — copy now (shown once)
                    </p>
                    <p className="mt-1 font-mono text-[18px] font-bold tracking-wider">{freshInvite.code}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('invite', freshInvite.code)}
                    className="h-9 px-4 rounded-xl bg-[#1D4A2E] text-[#FAF6EE] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'invite' ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                    <span>{copiedKey === 'invite' ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 overflow-x-auto">
                <table className="w-full text-left text-[13px] min-w-[540px]">
                  <thead className="bg-[#F6EFE2] dark:bg-[#1B212C] text-[11px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Tester</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Text today / total</th>
                      <th className="px-4 py-3 font-semibold">Voice today / total</th>
                      <th className="px-4 py-3 font-semibold">Last active</th>
                      <th className="px-4 py-3 font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                    {(overview?.usage.testers ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-[#6E6050] dark:text-[#9A8F82]">
                          No invite codes created yet.
                        </td>
                      </tr>
                    ) : (
                      (overview?.usage.testers ?? []).map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3 font-semibold">{t.label}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                t.revoked
                                  ? 'bg-[#FFF5F2] dark:bg-[#331B17] text-[#A63A2B] dark:text-[#F2A391]'
                                  : 'bg-[#E7F2EB] dark:bg-[#193024] text-[#1D4A2E] dark:text-[#6EE09A]'
                              }`}
                            >
                              {t.revoked ? 'Revoked' : 'Active'}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {t.todayText}/{limits?.perDayText ?? 30} · {t.totalText}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums">
                            {t.todayVoice}/{limits?.perDayVoice ?? 10} · {t.totalVoice}
                          </td>
                          <td className="px-4 py-3 text-[#6E6050] dark:text-[#9A8F82]">
                            {formatRelativeTime(t.lastUsedAt)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!t.revoked && (
                              <button
                                type="button"
                                onClick={() => void handleRevokeInvite(t.id)}
                                className="px-2.5 py-1 rounded-lg text-[12px] font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#331B17] cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: SECURITY & ACCESS GUIDE */}
          {activeTab === 'security' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <section className="lg:col-span-7 rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[19px] font-semibold">Live Security Checklist</h2>
                  <button
                    type="button"
                    data-testid="admin-revoke-all-btn"
                    onClick={() => void handleRevokeAllSessions()}
                    className="h-9 px-3 rounded-xl bg-[#FBEAE5] dark:bg-[#331B17] border border-[#A63A2B]/30 text-[#A63A2B] dark:text-[#F2A391] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Sign Out All Admin Sessions
                  </button>
                </div>

                {overview?.securityChecklist && (
                  <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8 text-[13px]">
                    {[
                      { label: 'Admin identity configured (ADMIN_USERNAME / EMAIL or claim)', ok: overview.securityChecklist.adminEmailConfigured },
                      { label: 'Admin password configured (env or scrypt claim)', ok: overview.securityChecklist.adminPasswordConfigured },
                      { label: 'One-time setup locks automatically once claimed', ok: overview.securityChecklist.failClosedSetupRemoved },
                      { label: 'HttpOnly admin session cookie active', ok: overview.securityChecklist.httpOnlyAdminCookie },
                      { label: 'User passwords salted & hashed with scrypt', ok: overview.securityChecklist.scryptUserPasswords },
                      { label: 'Same-origin CSRF guard active on API routes', ok: overview.securityChecklist.sameOriginGuardActive },
                      { label: 'Search engines blocked (X-Robots-Tag: noindex)', ok: overview.securityChecklist.noIndexAdminActive },
                      { label: 'Persistent DATA_DIR volume configured', ok: overview.securityChecklist.dataDirConfigured },
                      { label: 'Beta invite code gate enabled', ok: overview.securityChecklist.inviteGateRequired },
                    ].map((row) => (
                      <li key={row.label} className="py-2.5 flex items-center justify-between gap-3">
                        <span>{row.label}</span>
                        <span
                          className={`font-mono text-[11px] font-bold uppercase px-2 py-0.5 rounded-md shrink-0 ${
                            row.ok
                              ? 'bg-[#E7F2EB] dark:bg-[#193024] text-[#1D4A2E] dark:text-[#6EE09A]'
                              : 'bg-[#FFF6EA] dark:bg-[#2A2013] text-[#8E5B12] dark:text-[#F4D392]'
                          }`}
                        >
                          {row.ok ? 'Active' : 'Optional / Off'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="lg:col-span-5 rounded-2xl bg-[#FFFDF8] dark:bg-[#151A22] border border-[#8E6747]/20 dark:border-white/10 p-5 flex flex-col gap-3">
                <h2 className="font-display text-[19px] font-semibold">Secret Access Guide</h2>
                <p className="text-[12.5px] leading-relaxed text-[#6E6050] dark:text-[#9A8F82]">
                  Regular users never see any link to this console. Bookmark these URLs directly — all of them share your single organizer login session.
                </p>
                <div className="flex flex-col gap-2">
                  {[{ id: 'base', label: 'Console Home', path: '/admin' }, ...ADMIN_TABS.map((t) => ({ id: t.id, label: t.label, path: t.path }))].map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-[#FAF6EE] dark:bg-[#10141C] border border-[#8E6747]/15 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate">{item.label}</p>
                        <p className="font-mono text-[#6E6050] dark:text-[#F5CE6B] truncate">{item.path}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText(item.id, `${window.location.origin}${item.path}`)}
                        className="h-8 px-2.5 rounded-lg border border-[#8E6747]/22 dark:border-white/12 text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        {copiedKey === item.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* User Inspection & Password Reset Drawer */}
      {selectedUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${selectedUser.name}`}
          className="fixed inset-0 z-50 flex justify-end bg-[#0D1118]/65 backdrop-blur-xs"
          onClick={() => setSelectedUserId(null)}
        >
          <div
            className="w-full max-w-2xl h-full bg-[#FFFDF8] dark:bg-[#12161F] border-l border-[#8E6747]/25 dark:border-white/12 flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#8E6747]/14 dark:border-white/10 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-[22px] font-semibold leading-tight truncate">
                  {selectedUser.name}
                </h2>
                <p className="font-mono text-[11.5px] text-[#6E6050] dark:text-[#F5CE6B]">
                  {selectedUser.libraryId || selectedUser.snapshot?.key} · Active {formatRelativeTime(selectedUser.lastActiveAt)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close detail panel"
                onClick={() => setSelectedUserId(null)}
                className="w-9 h-9 rounded-xl bg-[#EFE8DA] dark:bg-[#202632] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-2.5 border-b border-[#8E6747]/12 dark:border-white/10 flex gap-2">
              {(['overview', 'tasks', 'chats'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setDetailTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold cursor-pointer capitalize ${
                    detailTab === tab
                      ? 'bg-[#1D4A2E] text-[#FAF6EE]'
                      : 'text-[#5C4939] dark:text-[#B9AFA2] hover:bg-[#EFE8DA] dark:hover:bg-white/6'
                  }`}
                >
                  {tab === 'tasks' ? 'Tasks & Timetable' : tab === 'chats' ? 'Saturn Chats' : 'Overview'}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
              {detailTab === 'overview' && (
                <>
                  <div className="grid grid-cols-2 gap-3 text-[12.5px]">
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#19202C] p-3">
                      <span className="text-[10.5px] uppercase text-[#6E6050] dark:text-[#9A8F82] block">Ambition</span>
                      <p className="font-medium mt-0.5">{selectedUser.snapshot?.profile.mainGoal || selectedUser.account?.mainGoal || 'Not set'}</p>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#19202C] p-3">
                      <span className="text-[10.5px] uppercase text-[#6E6050] dark:text-[#9A8F82] block">Rank &amp; XP</span>
                      <p className="font-mono font-semibold mt-0.5 tabular-nums">
                        {selectedUser.account
                          ? `${selectedUser.account.batchTitle} · ${selectedUser.account.xp.toLocaleString()} XP`
                          : selectedUser.snapshot?.profile.batchTitle || 'Learner'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#19202C] p-3">
                      <span className="text-[10.5px] uppercase text-[#6E6050] dark:text-[#9A8F82] block">Saturn Preference</span>
                      <p className="mt-0.5 capitalize">
                        {selectedUser.snapshot?.profile.saturnStyle || 'buddy'} · {selectedUser.snapshot?.profile.saturnAvatar || selectedUser.account?.saturnAvatar || 'classic'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#19202C] p-3">
                      <span className="text-[10.5px] uppercase text-[#6E6050] dark:text-[#9A8F82] block">Streak &amp; Focus</span>
                      <p className="font-mono mt-0.5 inline-flex items-center gap-1.5">
                        <Flame className="w-3.5 h-3.5 text-[#E08B67]" aria-hidden="true" />
                        {selectedUser.account?.activeStreak ?? selectedUser.snapshot?.profile.activeStreak ?? 0}d · {selectedUser.snapshot?.summary.todayFocusMinutes ?? selectedUser.account?.focusMinutes ?? 0}m
                      </p>
                    </div>
                  </div>

                  {(selectedUser.account?.fairPlayFlags?.length ?? 0) > 0 && (
                    <div className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/25 p-3.5 text-[12px] flex flex-col gap-1.5">
                      <p className="font-semibold text-[#A63A2B] dark:text-[#F2A391]">
                        Fair-Play Flags ({selectedUser.account?.fairPlayFlags?.length})
                      </p>
                      {(selectedUser.account?.fairPlayFlags ?? []).slice(0, 5).map((flag, i) => (
                        <p key={`${flag.id}-${i}`} className="text-[#5C4939] dark:text-[#E5CFC9] leading-snug">
                          <span className="font-mono text-[10.5px] opacity-80">{flag.code}</span> · {flag.detail}
                        </p>
                      ))}
                    </div>
                  )}

                  {selectedUser.snapshot?.workSchedule && (
                    <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#19202C] p-3.5 text-[12.5px]">
                      <p className="font-semibold flex items-center gap-1.5 mb-1">
                        <CalendarClock className="w-4 h-4 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                        Working Day Schedule
                      </p>
                      <p className="text-[#5C4939] dark:text-[#C8BCAE]">
                        {selectedUser.snapshot.workSchedule.enabled
                          ? `${selectedUser.snapshot.workSchedule.label}: ${selectedUser.snapshot.workSchedule.startTime}–${selectedUser.snapshot.workSchedule.endTime} · Wind-down ${selectedUser.snapshot.workSchedule.windDownTime} · ${selectedUser.snapshot.workSchedule.activeWeekdays.map((d) => WEEKDAY_NAMES[d]).join(', ')}`
                          : 'Disabled'}
                      </p>
                    </div>
                  )}

                  {selectedUser.account && (
                    <div className="rounded-xl bg-[#F6EFE2] dark:bg-[#1A212E] border border-[#8E6747]/20 dark:border-white/10 p-4 flex flex-col gap-2.5">
                      <p className="text-[13px] font-semibold flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-[#1D4A2E] dark:text-[#F5CE6B]" aria-hidden="true" />
                        Reset User Password
                      </p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
                        Sets a temporary password and signs out {selectedUser.name}&apos;s active sessions.
                      </p>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          data-testid="admin-reset-user-pw-input"
                          value={resetPwDraft}
                          onChange={(e) => setResetPwDraft(e.target.value)}
                          placeholder="New temporary password (6+ chars)"
                          className="flex-1 h-9 px-3 rounded-lg bg-[#FFFDF8] dark:bg-[#0F141C] border border-[#8E6747]/25 dark:border-white/14 text-[13px]"
                        />
                        <button
                          type="button"
                          data-testid="admin-reset-user-pw-btn"
                          disabled={resettingPw}
                          onClick={() => void handleResetUserPassword(selectedUser.account!.libraryId)}
                          className="h-9 px-3.5 rounded-lg bg-[#1D4A2E] text-[#FAF6EE] text-[12px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          {resettingPw ? 'Saving...' : 'Reset'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-wrap gap-2">
                    {selectedUser.snapshot && (
                      confirmDeleteUserKey === `snap:${selectedUser.snapshot.key}` ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSnapshot(selectedUser.snapshot!.key)}
                          className="h-9 px-3 rounded-lg bg-[#A63A2B] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Confirm Delete Snapshot
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserKey(`snap:${selectedUser.snapshot!.key}`)}
                          className="h-9 px-3 rounded-lg border border-[#A63A2B]/30 text-[#A63A2B] dark:text-[#F2A391] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete Snapshot</span>
                        </button>
                      )
                    )}
                    {selectedUser.account && (
                      confirmDeleteUserKey === `acc:${selectedUser.account.libraryId}` ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMember(selectedUser.account!.libraryId)}
                          className="h-9 px-3 rounded-lg bg-[#A63A2B] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Confirm Delete Account
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserKey(`acc:${selectedUser.account!.libraryId}`)}
                          className="h-9 px-3 rounded-lg bg-[#FBEAE5] dark:bg-[#331B17] text-[#A63A2B] dark:text-[#F2A391] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Database className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete Account</span>
                        </button>
                      )
                    )}
                  </div>
                </>
              )}

              {detailTab === 'tasks' && (
                <div className="flex flex-col gap-3">
                  {selectedUser.snapshot?.shelves && selectedUser.snapshot.shelves.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedUser.snapshot.shelves.map((s) => (
                        <span key={s.id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF6EE] dark:bg-[#19202C] text-[12px] font-medium">
                          <Layers className="w-3 h-3 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                          {s.name} ({s.doneCount}/{s.taskCount})
                        </span>
                      ))}
                    </div>
                  )}
                  {(selectedUser.snapshot?.tasks ?? []).length === 0 ? (
                    <p className="text-[13px] text-[#6E6050] dark:text-[#9A8F82]">No synced tasks for this user yet.</p>
                  ) : (
                    <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8 text-[13px]">
                      {selectedUser.snapshot?.tasks.map((t) => (
                        <li key={t.id} className="py-2 flex items-start gap-2.5">
                          {t.completed ? (
                            <CheckCircle2 className="w-4 h-4 text-[#1D4A2E] dark:text-[#6EE09A] shrink-0 mt-0.5" aria-hidden="true" />
                          ) : (
                            <Circle className="w-4 h-4 text-[#9A8F82] shrink-0 mt-0.5" aria-hidden="true" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className={t.completed ? 'line-through opacity-70' : 'font-medium'}>{t.title}</p>
                            <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82]">
                              {t.shelfName} · {t.time || t.time24 || 'Anytime'}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {detailTab === 'chats' && (
                <div className="flex flex-col gap-2">
                  {(selectedUser.snapshot?.saturnChats ?? []).length === 0 ? (
                    <p className="text-[13px] text-[#6E6050] dark:text-[#9A8F82]">No Saturn messages synced yet.</p>
                  ) : (
                    selectedUser.snapshot?.saturnChats.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl px-3 py-2 text-[12.5px] ${
                          m.role === 'user'
                            ? 'bg-[#EEF4EF] dark:bg-[#14221B]'
                            : 'bg-[#FAF6EE] dark:bg-[#19202C]'
                        }`}
                      >
                        <p className="text-[10.5px] font-mono text-[#6E6050] dark:text-[#9A8F82] mb-0.5">
                          {m.role === 'user' ? selectedUser.name : 'Saturn'} · {new Date(m.timestamp).toLocaleString()}
                        </p>
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
