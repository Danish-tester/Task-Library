import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BellOff,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  Download,
  Flame,
  KeyRound,
  LogOut,
  Mail,
  Moon,
  Pin,
  Play,
  Plus,
  RotateCcw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  UserCircle2,
  UserMinus,
  Users,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from 'lucide-react';
import {
  buildProblemReportMailto,
  buildProblemReportText,
  SUPPORT_EMAIL,
} from '../utils/problemReport';
import type {
  AvatarAccent,
  BestFocusTime,
  DailyHistoryRecord,
  DarkGlowIntensity,
  NotificationMode,
  PinnedGoal,
  ProfileSubTab,
  SaturnMemory,
  SaturnStyle,
  SoundPackId,
  TaskItem,
  TaskShelf,
  ThemeMode,
  UserProfile,
  WorkSchedule,
} from '../types/assistant';
import { NEBULA_SOUNDSCAPES, buildMusicCreditsSummary } from '../utils/soundscapes';
import type { ShelfStat } from '../utils/schedule';
import {
  COMMUTE_BUFFER_OPTIONS,
  DEFAULT_WORK_SCHEDULE,
  WEEKDAY_BUTTONS,
  WORK_SCHEDULE_PRESETS,
  computeDailyFreeSummary,
  formatWeekdaySummary,
  sanitizeWorkSchedule,
} from '../utils/workSchedule';
import { sanitizeSaturnMemory } from '../utils/saturnMemory';
import { getNotificationPermission } from '../services/notificationService';
import {
  computeLegacyLevel,
  computeLibraryScore,
  validatePasswordStrength,
  type CompareSummary,
  type FairPlayFlagRecord,
  type FairPlayWarning,
  type GrowthSnapshot,
  type PublicLeaderboardEntry,
} from '../utils/leaderboard';
import {
  fetchCompareMembers,
  fetchSocialProfile,
  toggleFollowMember,
} from '../utils/leaderboardClient';
import { getStartOfWeekIso } from '../utils/planner';
import { computeTimetableConsistency } from '../utils/timetable';
import { CompareMembersModal } from './CompareMembersModal';
import { FairPlayWarningModal } from './FairPlayWarningModal';
import { MomentsPanel } from './MomentsPanel';
import { OrbitShieldCard } from './OrbitShieldCard';
import { ProfileAtlasExtras } from './ProfileAtlasExtras';
import { StatisticsPanel } from './StatisticsPanel';

const AVATAR_ACCENT_OPTIONS: Array<{
  id: AvatarAccent;
  label: string;
  swatchHex: string;
}> = [
  { id: 'slate', label: 'Slate', swatchHex: '#346B8A' },
  { id: 'walnut', label: 'Walnut', swatchHex: '#4A3728' },
  { id: 'emerald', label: 'Emerald', swatchHex: '#2D6E48' },
  { id: 'brass', label: 'Brass', swatchHex: '#B99242' },
  { id: 'coral', label: 'Coral', swatchHex: '#A63A2B' },
];

const SOUND_PACKS: Array<{
  id: SoundPackId;
  label: string;
  description: string;
}> = [
  { id: 'wood', label: 'Wood Library', description: 'Warm knocks & soft book thuds' },
  { id: 'soft', label: 'Soft Chime', description: 'Gentle glass & harmonic bells' },
  { id: 'crisp', label: 'Crisp Studio', description: 'Light tactile clicks & snaps' },
  { id: 'retro', label: 'Retro Arcade', description: 'Playful lo-fi chip blips' },
];

const SUB_TABS: Array<{
  id: ProfileSubTab;
  label: string;
  icon: typeof BarChart3;
}> = [
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'moments', label: 'Moments', icon: BookOpen },
  { id: 'identity', label: 'Identity', icon: UserCircle2 },
  { id: 'preferences', label: 'Settings', icon: SlidersHorizontal },
];

interface ProfileHubProps {
  activeSubTab: ProfileSubTab;
  onChangeSubTab: (tab: ProfileSubTab) => void;
  activeDateIso: string;
  profile: UserProfile;
  pinnedGoals: PinnedGoal[];
  shelves: TaskShelf[];
  tasks: TaskItem[];
  todayFocusMinutes: number;
  perShelfStats: ShelfStat[];
  history: DailyHistoryRecord[];
  soundEnabled: boolean;
  soundPack: SoundPackId;
  notificationsEnabled: boolean;
  notificationMode: NotificationMode;
  liteEffects: boolean;
  themeMode: ThemeMode;
  darkGlowIntensity: DarkGlowIntensity;
  saturnStyle: SaturnStyle;
  morningNoteEnabled: boolean;
  eveningNoteEnabled: boolean;
  onSetThemeMode: (mode: ThemeMode) => void;
  onSetDarkGlowIntensity: (intensity: DarkGlowIntensity) => void;
  onSetSaturnStyle: (style: SaturnStyle) => void;
  onToggleMorningNote: () => void;
  onToggleEveningNote: () => void;
  onSaveProfile: (patch: {
    name: string;
    mainGoal: string;
    motto?: string;
    whyItMatters?: string;
    bestFocusTime?: BestFocusTime | '';
    avatarAccent: AvatarAccent;
    dailyFocusTargetMinutes: number;
  }) => void;
  onSaveSaturnMemory: (memory: SaturnMemory) => void;
  onSaveWorkSchedule: (schedule: WorkSchedule) => void;
  onPinMainGoal: (goalTitle: string) => void;
  onDeleteHistoryDay: (dateIso: string) => void;
  onClearHistory: () => void;
  onToggleSound: () => void;
  onSelectSoundPack: (pack: SoundPackId) => void;
  onPreviewSoundPack: (pack: SoundPackId) => void;
  onToggleNotifications: () => Promise<void> | void;
  onTestNotification: () => Promise<void> | void;
  onSetNotificationMode: (mode: NotificationMode) => void;
  onToggleLiteEffects: () => void;
  onReplayTour: () => void;
  unlockedPlanetsCount?: number;
  onOpenShowcase?: () => void;
  onExportData: () => void;
  onImportData: (rawJson: string) => void;
  onResetAppData: () => void;
  testerLabel?: string | null;
  onLogoutTester?: () => void;
  onLogoutAccount?: () => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<{ ok: true; message: string } | { ok: false; error: string }>;
  betaSyncConsent?: boolean;
  onToggleBetaSync?: (next: boolean) => void;
}

export function ProfileHub({
  activeSubTab,
  onChangeSubTab,
  activeDateIso,
  profile,
  pinnedGoals,
  shelves,
  tasks,
  todayFocusMinutes,
  perShelfStats,
  history,
  soundEnabled,
  soundPack,
  notificationsEnabled,
  notificationMode,
  liteEffects,
  themeMode,
  darkGlowIntensity,
  saturnStyle,
  morningNoteEnabled,
  eveningNoteEnabled,
  onSetThemeMode,
  onSetDarkGlowIntensity,
  onSetSaturnStyle,
  onToggleMorningNote,
  onToggleEveningNote,
  onSaveProfile,
  onSaveSaturnMemory,
  onSaveWorkSchedule,
  onPinMainGoal,
  onDeleteHistoryDay,
  onClearHistory,
  onToggleSound,
  onSelectSoundPack,
  onPreviewSoundPack,
  onToggleNotifications,
  onTestNotification,
  onSetNotificationMode,
  onToggleLiteEffects,
  onReplayTour,
  unlockedPlanetsCount = 0,
  onOpenShowcase,
  onExportData,
  onImportData,
  onResetAppData,
  testerLabel = null,
  onLogoutTester,
  onLogoutAccount,
  onChangePassword,
  betaSyncConsent: _betaSyncConsent = true,
  onToggleBetaSync: _onToggleBetaSync,
}: ProfileHubProps) {
  const [reportCopied, setReportCopied] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [name, setName] = useState(profile.name);
  const [mainGoal, setMainGoal] = useState(profile.mainGoal);
  const [motto, setMotto] = useState(profile.motto ?? '');
  const [whyItMatters, setWhyItMatters] = useState(
    profile.whyItMatters ?? profile.saturnMemory?.whyItMatters ?? '',
  );
  const [bestFocusTime, setBestFocusTime] = useState<BestFocusTime | ''>(
    profile.bestFocusTime ?? profile.saturnMemory?.bestFocusTime ?? '',
  );
  const [accent, setAccent] = useState<AvatarAccent>(profile.avatarAccent ?? 'emerald');
  const [targetMins, setTargetMins] = useState(profile.dailyFocusTargetMinutes ?? 60);
  const [nameError, setNameError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearMem, setConfirmClearMem] = useState(false);
  const [pendingImportJson, setPendingImportJson] = useState<{
    fileName: string;
    rawJson: string;
  } | null>(null);
  const [newMemNote, setNewMemNote] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [permState, setPermState] = useState(() => getNotificationPermission());

  const [workDraft, setWorkDraft] = useState<WorkSchedule>(() =>
    sanitizeWorkSchedule(profile.workSchedule) ?? { ...DEFAULT_WORK_SCHEDULE },
  );
  const [memDraft, setMemDraft] = useState<SaturnMemory>(() =>
    sanitizeSaturnMemory(profile.saturnMemory),
  );
  const [scheduleSavedFlash, setScheduleSavedFlash] = useState(false);
  const [memorySavedFlash, setMemorySavedFlash] = useState(false);
  const [socialSelf, setSocialSelf] = useState<PublicLeaderboardEntry | null>(null);
  const [followingRivals, setFollowingRivals] = useState<PublicLeaderboardEntry[]>([]);
  const [growthHistory, setGrowthHistory] = useState<GrowthSnapshot[]>([]);
  const [fairPlayFlags, setFairPlayFlags] = useState<FairPlayFlagRecord[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [unfollowBusyId, setUnfollowBusyId] = useState<string | null>(null);
  const [fairPlayWarnings, setFairPlayWarnings] = useState<FairPlayWarning[]>([]);
  const [compareState, setCompareState] = useState<{
    self: PublicLeaderboardEntry | null;
    rival: PublicLeaderboardEntry | null;
    comparison: CompareSummary | null;
    loading: boolean;
    error: string | null;
  }>({
    self: null,
    rival: null,
    comparison: null,
    loading: false,
    error: null,
  });

  const [shareCopied, setShareCopied] = useState(false);
  const [xpLedgerSummary, setXpLedgerSummary] = useState<{
    seasonNumber: number;
    seasonXp: number;
    legacyXp: number;
    todayXp: number;
    dailyCap: number;
    remainingToday: number;
  } | null>(null);

  const reloadOwnSocial = () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    setSocialLoading(true);
    void fetchSocialProfile().then((res) => {
      if (res) {
        setSocialSelf(res.member);
        setFollowingRivals(res.following);
        setGrowthHistory(res.growthHistory);
        setFairPlayFlags(res.fairPlayFlags);
      }
      setSocialLoading(false);
    });
    void fetch('/api/xp/summary', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { ok?: boolean; summary?: { seasonNumber: number; seasonXp: number; legacyXp: number; todayXp: number; dailyCap: number; remainingToday: number } } | null) => {
        if (data?.ok && data.summary) {
          setXpLedgerSummary(data.summary);
        }
      })
      .catch(() => {
        // Offline or unauthenticated — keep quiet
      });
  };

  useEffect(() => {
    if (activeSubTab !== 'stats') return;
    reloadOwnSocial();
  }, [activeSubTab, profile.libraryId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenCompare = async (targetLibraryId: string) => {
    setCompareState({ self: null, rival: null, comparison: null, loading: true, error: null });
    const res = await fetchCompareMembers(targetLibraryId);
    if (!res.ok) {
      setCompareState({ self: null, rival: null, comparison: null, loading: false, error: res.error });
      return;
    }
    setCompareState({
      self: res.self,
      rival: res.rival,
      comparison: res.comparison,
      loading: false,
      error: null,
    });
  };

  const handleToggleFollow = async (targetLibraryId: string) => {
    setUnfollowBusyId(targetLibraryId);
    try {
      const res = await toggleFollowMember(targetLibraryId);
      if (!res.ok) {
        if (res.warning) setFairPlayWarnings([res.warning]);
        return;
      }
      if (!res.following) {
        setFollowingRivals((prev) => prev.filter((r) => r.libraryId !== targetLibraryId));
        setCompareState((prev) =>
          prev.rival && prev.rival.libraryId === targetLibraryId
            ? { ...prev, rival: { ...prev.rival, isFollowing: false } }
            : prev,
        );
      } else {
        setCompareState((prev) =>
          prev.rival && prev.rival.libraryId === targetLibraryId
            ? { ...prev, rival: { ...prev.rival, isFollowing: true } }
            : prev,
        );
      }
    } finally {
      setUnfollowBusyId(null);
    }
  };

  useEffect(() => {
    setName(profile.name);
    setMainGoal(profile.mainGoal);
    setMotto(profile.motto ?? '');
    setWhyItMatters(profile.whyItMatters ?? profile.saturnMemory?.whyItMatters ?? '');
    setBestFocusTime(profile.bestFocusTime ?? profile.saturnMemory?.bestFocusTime ?? '');
    setAccent(profile.avatarAccent ?? 'emerald');
    setTargetMins(profile.dailyFocusTargetMinutes ?? 60);
    setWorkDraft(sanitizeWorkSchedule(profile.workSchedule) ?? { ...DEFAULT_WORK_SCHEDULE });
    setMemDraft(sanitizeSaturnMemory(profile.saturnMemory));
  }, [profile]);

  const liveFreeSummary = useMemo(
    () => computeDailyFreeSummary(workDraft, new Date()),
    [workDraft],
  );

  const savedWorkSchedule = sanitizeWorkSchedule(profile.workSchedule) ?? DEFAULT_WORK_SCHEDULE;
  const hasScheduleChanges =
    JSON.stringify(sanitizeWorkSchedule(workDraft)) !== JSON.stringify(savedWorkSchedule);

  const avatarHex =
    AVATAR_ACCENT_OPTIONS.find((a) => a.id === accent)?.swatchHex ?? '#2D6E48';
  const displayName = profile.name.trim() || 'Reader';
  const initial = displayName.charAt(0).toUpperCase();
  const profileScore = useMemo(() => {
    const activeDate = new Date(`${activeDateIso}T12:00:00`);
    const metrics = computeTimetableConsistency({
      goals: pinnedGoals,
      viewMode: 'weekly',
      activeDateIso,
      monthYear: { year: activeDate.getFullYear(), monthIndex: activeDate.getMonth() },
      sprintStartIso: getStartOfWeekIso(activeDateIso),
    });
    return computeLibraryScore({
      tasks,
      pinnedGoals,
      history,
      todayFocusMinutes,
      activeStreak: metrics.activeStreak,
    });
  }, [tasks, pinnedGoals, history, todayFocusMinutes, activeDateIso]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onChangePassword) return;
    setPasswordFeedback(null);
    const pwCheck = validatePasswordStrength(newPassword);
    if (!pwCheck.ok) {
      setPasswordFeedback({ kind: 'error', text: pwCheck.error });
      return;
    }
    if (newPassword.trim() !== confirmNewPassword.trim()) {
      setPasswordFeedback({ kind: 'error', text: 'New passwords do not match.' });
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await onChangePassword(currentPassword, newPassword);
      if (!res.ok) {
        setPasswordFeedback({ kind: 'error', text: res.error });
      } else {
        setPasswordFeedback({ kind: 'ok', text: res.message });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const isMainGoalAlreadyPinned = Boolean(
    mainGoal.trim() &&
      pinnedGoals.some(
        (g) =>
          g.pinned &&
          g.title.trim().toLowerCase() === mainGoal.trim().toLowerCase(),
      ),
  );

  const hasUnsavedChanges =
    name.trim() !== profile.name ||
    mainGoal.trim() !== profile.mainGoal ||
    motto.trim() !== (profile.motto ?? '') ||
    whyItMatters.trim() !== (profile.whyItMatters ?? profile.saturnMemory?.whyItMatters ?? '') ||
    bestFocusTime !== (profile.bestFocusTime ?? profile.saturnMemory?.bestFocusTime ?? '') ||
    accent !== profile.avatarAccent ||
    targetMins !== profile.dailyFocusTargetMinutes;

  const handleSaveIdentity = (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError('Enter what Saturn should call you.');
      return;
    }
    setNameError('');
    onSaveProfile({
      name: cleanedName,
      mainGoal: mainGoal.trim(),
      motto: motto.trim() || undefined,
      whyItMatters: whyItMatters.trim() || undefined,
      bestFocusTime,
      avatarAccent: accent,
      dailyFocusTargetMinutes: targetMins,
    });
  };

  const handleSaveMemory = (next: SaturnMemory) => {
    const clean = sanitizeSaturnMemory(next);
    setMemDraft(clean);
    onSaveSaturnMemory(clean);
    setMemorySavedFlash(true);
    window.setTimeout(() => setMemorySavedFlash(false), 1600);
  };

  const handleAddMemoryNote = () => {
    const clean = newMemNote.trim().slice(0, 220);
    if (!clean) return;
    const nextNotes = [
      ...(memDraft.notes ?? []),
      {
        id: `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        text: clean,
        updatedAt: Date.now(),
      },
    ].slice(-16);
    setNewMemNote('');
    handleSaveMemory({ ...memDraft, notes: nextNotes });
  };

  const handleToggleWeekday = (dow: number) => {
    setWorkDraft((prev) => {
      const exists = prev.activeWeekdays.includes(dow);
      if (exists && prev.activeWeekdays.length === 1) return prev;
      const next = exists
        ? prev.activeWeekdays.filter((d) => d !== dow)
        : [...prev.activeWeekdays, dow].sort();
      return { ...prev, activeWeekdays: next };
    });
  };

  const handleSaveSchedule = (e: FormEvent) => {
    e.preventDefault();
    const clean = sanitizeWorkSchedule(workDraft) ?? { ...DEFAULT_WORK_SCHEDULE };
    setWorkDraft(clean);
    onSaveWorkSchedule(clean);
    setScheduleSavedFlash(true);
    window.setTimeout(() => setScheduleSavedFlash(false), 1800);
  };

  const handleTogglePermClick = async () => {
    await onToggleNotifications();
    setPermState(getNotificationPermission());
  };

  const handleTestClick = async () => {
    await onTestNotification();
    setPermState(getNotificationPermission());
  };

  const permLabel =
    permState === 'granted'
      ? 'Allowed'
      : permState === 'denied'
        ? 'Blocked'
        : permState === 'unsupported'
          ? 'In-app only'
          : 'Ask when needed';

  return (
    <div data-testid="profile-hub" className="flex flex-col gap-5">
      {/* Observatory Header */}
      <section className="themed-card rounded-2xl p-4 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start gap-4 min-w-0 flex-1">
            <span
              className="w-[72px] h-[72px] rounded-full text-white font-display text-[28px] font-semibold inline-flex items-center justify-center border-[3px] border-[#FAF6EE] dark:border-[#171A21] shrink-0"
              style={{ backgroundColor: avatarHex }}
            >
              {initial}
            </span>

            <div className="min-w-0 flex-1 flex flex-col gap-1.5">
              <p className="text-[11.5px] font-medium text-[#6E6050] dark:text-[#A99F92]">
                Observatory · Your profile, stats, private journal &amp; settings
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <h1 className="font-display text-[26px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                  {displayName}
                </h1>
                {profile.libraryId && (
                  <button
                    type="button"
                    data-testid="profile-library-id-copy"
                    onClick={() => {
                      void navigator.clipboard?.writeText(profile.libraryId || '').then(() => {
                        setIdCopied(true);
                        window.setTimeout(() => setIdCopied(false), 1800);
                      });
                    }}
                    title="Copy your permanent Library ID"
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg bg-[#EFE8DA] dark:bg-[#1E242D] border border-[#BFAD85]/45 dark:border-[#D9B568]/30 font-mono text-[11px] font-bold tracking-wider text-[#1D4A2E] dark:text-[#F5CE6B] cursor-pointer whitespace-nowrap"
                  >
                    <span>{profile.libraryId}</span>
                    {idCopied ? (
                      <Check className="w-3.5 h-3.5 text-[#2D6E48] dark:text-[#6EE09A]" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>

              <p className="text-[13.5px] text-[#4F4337] dark:text-[#C8BCAE] truncate">
                {profile.mainGoal || 'Set your main goal in Identity'}
              </p>
              <p className="font-mono text-[11.5px] text-[#6E6050] dark:text-[#A99F92] tabular-nums">
                {profileScore.batch.batchNumber ? `Batch ${profileScore.batch.roman} · ` : ''}
                {profileScore.batch.title} · {(xpLedgerSummary?.seasonXp ?? profileScore.totalXp).toLocaleString()} XP
                {profile.motto ? ` · “${profile.motto}”` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 font-mono tabular-nums text-[12.5px]">
                <span>
                  <strong className="text-[14.5px] text-[#1C261F] dark:text-[#F4ECE0] mr-1">
                    {socialSelf?.followersCount ?? 0}
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">
                    {(socialSelf?.followersCount ?? 0) === 1 ? 'follower' : 'followers'}
                  </span>
                </span>
                <span>
                  <strong className="text-[14.5px] text-[#1C261F] dark:text-[#F4ECE0] mr-1">
                    {socialSelf?.followingCount ?? followingRivals.length}
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">following</span>
                </span>
                <span>
                  <strong className="text-[14.5px] text-[#1D4A2E] dark:text-[#D9B568] mr-1">
                    {socialSelf?.activeStreak ?? 0}d
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">streak</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const summary = `${displayName} (${profile.libraryId || 'Task Library'}) · ${(xpLedgerSummary?.seasonXp ?? profileScore.totalXp).toLocaleString()} XP · ${profileScore.batch.title}`;
                    void navigator.clipboard?.writeText(summary).then(() => {
                      setShareCopied(true);
                      window.setTimeout(() => setShareCopied(false), 1800);
                    });
                  }}
                  className="font-sans font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap min-h-[34px]"
                >
                  {shareCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <span>Share card</span>
                  )}
                </button>
                {onLogoutAccount && (
                  <button
                    type="button"
                    data-testid="profile-logout-btn"
                    onClick={onLogoutAccount}
                    className="font-sans font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap min-h-[34px]"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Log Out</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Observatory sections"
            className="grid grid-cols-4 sm:flex items-center gap-1 p-1 rounded-xl bg-[#EFE8DA] dark:bg-[#161920] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 shrink-0 w-full sm:w-auto self-start"
          >
            {SUB_TABS.map((item) => {
              const Icon = item.icon;
              const active = activeSubTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-testid={`profile-tab-${item.id}`}
                  aria-selected={active}
                  onClick={() => onChangeSubTab(item.id)}
                  className={`min-h-[44px] px-2.5 sm:px-3.5 rounded-lg text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/35'
                      : 'text-[#4F4337] dark:text-[#A99F92] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:inline" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Sub-Tab: Moment Pages (private IndexedDB journal) */}
      {activeSubTab === 'moments' && (
        <MomentsPanel activeDateIso={activeDateIso} />
      )}

      {/* Sub-Tab 1: Growth & Ranks */}
      {activeSubTab === 'stats' && (
        <div className="flex flex-col gap-5">
          {xpLedgerSummary && (
            <section
              data-testid="observatory-xp-ledger"
              className="themed-card rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Season {xpLedgerSummary.seasonNumber} XP Ledger
                </p>
                <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
                  Verified server total · daily cap resets at UTC midnight
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono tabular-nums text-[12.5px]">
                <span>
                  <strong className="text-[#1D4A2E] dark:text-[#F5CE6B] mr-1">
                    {xpLedgerSummary.seasonXp.toLocaleString()}
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">season</span>
                </span>
                <span>
                  <strong className="text-[#1C261F] dark:text-[#F4ECE0] mr-1">
                    {xpLedgerSummary.legacyXp.toLocaleString()}
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">legacy</span>
                </span>
                <span>
                  <strong className="text-[#1C261F] dark:text-[#F4ECE0] mr-1">
                    {xpLedgerSummary.todayXp}/{xpLedgerSummary.dailyCap}
                  </strong>
                  <span className="font-sans text-[#6E6050] dark:text-[#A99F92]">today</span>
                </span>
              </div>
            </section>
          )}
          <StatisticsPanel
            activeDateIso={activeDateIso}
            mainGoal={profile.mainGoal}
            pinnedGoals={pinnedGoals}
            shelves={shelves}
            tasks={tasks}
            todayFocusMinutes={todayFocusMinutes}
            perShelfStats={perShelfStats}
            history={history}
            onDeleteHistoryDay={onDeleteHistoryDay}
            onClearHistory={onClearHistory}
          />

          {/* Server-Synced Growth & Rivals */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section
              data-testid="profile-growth-timeline"
              className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-2 leading-tight">
                    <TrendingUp className="w-4.5 h-4.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                    <span>Leaderboard Growth</span>
                  </h2>
                  <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                    Daily synced XP history stored on your account
                  </p>
                </div>
                {socialSelf && (
                  <span className="font-mono text-[11.5px] font-bold text-[#1D4A2E] dark:text-[#F5CE6B] tabular-nums whitespace-nowrap">
                    Rank #{socialSelf.rank}
                  </span>
                )}
              </div>

              {socialLoading ? (
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-6 text-center">
                  Loading synced history…
                </p>
              ) : growthHistory.length === 0 ? (
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-6 text-center">
                  Sync your score on Ranks to start tracking daily growth bars.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex items-end gap-1.5 h-28 pt-2">
                    {growthHistory.slice(-14).map((snap) => {
                      const maxXp = Math.max(1, ...growthHistory.slice(-14).map((g) => g.xp));
                      const pct = Math.max(8, Math.round((snap.xp / maxXp) * 100));
                      return (
                        <div
                          key={snap.dateIso}
                          title={`${snap.dateIso}: ${snap.xp.toLocaleString()} XP · ${snap.tasksCompleted} tasks · ${snap.focusMinutes}m`}
                          className="flex-1 flex flex-col items-center justify-end h-full gap-1 min-w-0"
                        >
                          <div
                            className="w-full rounded-t-md bg-[#1D4A2E]/85 dark:bg-[#D9B568]/85 transition-all"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10.5px] text-[#7E6C59] dark:text-[#9A8F82] tabular-nums">
                    <span>{growthHistory.slice(-14)[0]?.dateIso}</span>
                    <span>
                      {socialSelf ? `${socialSelf.followersCount} followers · ${socialSelf.followingCount} following` : ''}
                    </span>
                    <span>{growthHistory.slice(-14)[growthHistory.slice(-14).length - 1]?.dateIso}</span>
                  </div>
                </div>
              )}

              {fairPlayFlags.length > 0 && (
                <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex items-start gap-2 text-[12px] text-[#8E6520] dark:text-[#EAC572]">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    {fairPlayFlags.length} fair-play adjustment{fairPlayFlags.length === 1 ? '' : 's'} logged. Latest: {fairPlayFlags[0].detail}
                  </p>
                </div>
              )}
            </section>

            <section
              data-testid="profile-rivals-card"
              className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-2 leading-tight">
                    <Users className="w-4.5 h-4.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                    <span>My Rivals &amp; Following</span>
                  </h2>
                  <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                    Compare stats side-by-side with explorers you follow
                  </p>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#6E6050] dark:text-[#A99F92] tabular-nums whitespace-nowrap">
                  {followingRivals.length} tracked
                </span>
              </div>

              {socialLoading ? (
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-6 text-center">
                  Loading rivals…
                </p>
              ) : followingRivals.length === 0 ? (
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-6 text-center">
                  You are not following any rivals yet. Open Ranks to follow explorers and compare stats.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5 max-h-[260px] overflow-y-auto pr-0.5">
                  {followingRivals.map((rival) => (
                    <li
                      key={rival.libraryId}
                      data-testid={`profile-rival-${rival.libraryId}`}
                      className="rounded-xl bg-[#FAF6EE] dark:bg-[#1B2028] border border-[#BFAD85]/40 dark:border-white/8 px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                          {rival.name}
                          <span className="ml-1.5 font-mono text-[10.5px] font-normal text-[#6E6050] dark:text-[#9A8F82]">
                            #{rival.rank}
                          </span>
                        </p>
                        <p className="font-mono text-[10.5px] text-[#6E6050] dark:text-[#A99F92] tabular-nums truncate">
                          {rival.xp.toLocaleString()} XP · {rival.batchTitle}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleOpenCompare(rival.libraryId)}
                          className="min-h-[32px] px-2.5 rounded-lg bg-[#EFE8DA] dark:bg-[#23201B] text-[#1D4A2E] dark:text-[#D9B568] text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Compare</span>
                        </button>
                        <button
                          type="button"
                          disabled={unfollowBusyId === rival.libraryId}
                          aria-label={`Unfollow ${rival.name}`}
                          onClick={() => void handleToggleFollow(rival.libraryId)}
                          className="w-8 h-8 rounded-lg text-[#7E6C59] dark:text-[#A99F92] hover:bg-[#FBEAE5] hover:text-[#A63A2B] dark:hover:bg-[#331B17] dark:hover:text-[#F2A391] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {socialSelf && (
                <div className="pt-2 border-t border-[#8E6747]/12 dark:border-white/8 flex items-center gap-1.5 text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
                  <UserCheck className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6BCB92]" aria-hidden="true" />
                  <span>{socialSelf.followersCount} explorer{socialSelf.followersCount === 1 ? '' : 's'} follow your progress</span>
                </div>
              )}
            </section>
          </div>

          <ProfileAtlasExtras
            profile={profile}
            activeDateIso={activeDateIso}
            history={history}
            todayCompletedTasks={tasks.filter((t) => t.completed).length}
            todayFocusMinutes={todayFocusMinutes}
            seasonLabel={`Season ${xpLedgerSummary?.seasonNumber ?? 1}`}
            batchTitle={profileScore.batch.title}
            seasonXp={xpLedgerSummary?.seasonXp ?? profileScore.totalXp}
            legacyLevel={computeLegacyLevel(xpLedgerSummary?.legacyXp ?? profileScore.totalXp).level}
            activeStreak={socialSelf?.activeStreak ?? 0}
          />
        </div>
      )}

      {/* Sub-Tab 2: Identity & Working Day Schedule */}
      {activeSubTab === 'identity' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Identity & Main Goal */}
          <form
            onSubmit={handleSaveIdentity}
            noValidate
            className="xl:col-span-6 themed-card rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
          >
            <div>
              <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                Identity &amp; Main Goal
              </h2>
              <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                Used to personalize your greetings, Saturn replies, and daily focus target.
              </p>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <label
                  htmlFor="profile-name-input"
                  className="catalog-kicker block mb-1.5"
                >
                  Call me
                </label>
                <input
                  id="profile-name-input"
                  data-testid="profile-name-input"
                  type="text"
                  maxLength={40}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="Your name"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                />
                {nameError && (
                  <p role="alert" className="text-[12px] text-[#A63A2B] dark:text-[#F2A391] mt-1">
                    {nameError}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="profile-goal-input"
                    className="catalog-kicker"
                  >
                    Main Goal
                  </label>
                  {mainGoal.trim() && !isMainGoalAlreadyPinned && (
                    <button
                      type="button"
                      data-testid="profile-pin-goal-btn"
                      onClick={() => onPinMainGoal(mainGoal.trim())}
                      className="text-[11.5px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Pin className="w-3 h-3" aria-hidden="true" />
                      <span>Pin to Timetable</span>
                    </button>
                  )}
                </div>
                <input
                  id="profile-goal-input"
                  data-testid="profile-goal-input"
                  type="text"
                  maxLength={120}
                  value={mainGoal}
                  onChange={(e) => setMainGoal(e.target.value)}
                  placeholder="e.g. Build AI engineering skills daily"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-motto-input"
                  className="catalog-kicker block mb-1.5"
                >
                  Personal Motto <span className="normal-case font-sans tracking-normal font-normal text-[#7E6C59] dark:text-[#9A8F82]">(optional)</span>
                </label>
                <input
                  id="profile-motto-input"
                  data-testid="profile-motto-input"
                  type="text"
                  maxLength={100}
                  value={motto}
                  onChange={(e) => setMotto(e.target.value)}
                  placeholder="e.g. Show up calmly before perfection"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="profile-why-input"
                  className="catalog-kicker block mb-1.5"
                >
                  Why this matters to me <span className="normal-case font-sans tracking-normal font-normal text-[#7E6C59] dark:text-[#9A8F82]">(optional)</span>
                </label>
                <input
                  id="profile-why-input"
                  data-testid="profile-why-input"
                  type="text"
                  maxLength={180}
                  value={whyItMatters}
                  onChange={(e) => setWhyItMatters(e.target.value)}
                  placeholder="e.g. So I feel confident and calm before exams"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="catalog-kicker block mb-1.5">
                    I focus best in the
                  </span>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Best focus time">
                    {(
                      [
                        { id: 'morning' as const, label: 'Morning' },
                        { id: 'afternoon' as const, label: 'Afternoon' },
                        { id: 'night' as const, label: 'Night' },
                      ]
                    ).map((opt) => {
                      const active = bestFocusTime === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`profile-focus-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => setBestFocusTime(active ? '' : opt.id)}
                          className={`min-h-[38px] px-2 rounded-xl text-[11.5px] font-semibold cursor-pointer ${
                            active ? 'library-blue-btn-active' : 'library-blue-btn'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="catalog-kicker block mb-1.5">
                    Saturn&apos;s style
                  </span>
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Saturn style">
                    {(
                      [
                        { id: 'buddy' as const, label: 'Buddy' },
                        { id: 'mentor' as const, label: 'Mentor' },
                      ]
                    ).map((opt) => {
                      const active = saturnStyle === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`profile-saturn-style-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => onSetSaturnStyle(opt.id)}
                          className={`min-h-[38px] px-2 rounded-xl text-[12px] font-semibold cursor-pointer ${
                            active ? 'library-blue-btn-active' : 'library-blue-btn'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <span className="catalog-kicker block mb-2">
                    Avatar Color
                  </span>
                  <div className="flex items-center gap-2.5" role="group" aria-label="Avatar accent color">
                    {AVATAR_ACCENT_OPTIONS.map((opt) => {
                      const selected = accent === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-label={`Use ${opt.label} avatar color`}
                          aria-pressed={selected}
                          onClick={() => setAccent(opt.id)}
                          className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-transform ${
                            selected ? 'scale-105 ring-2 ring-offset-2 ring-[#1D4A2E]/45 dark:ring-[#D9B568]/65 dark:ring-offset-[#191D24]' : 'hover:scale-105'
                          }`}
                          style={{ backgroundColor: opt.swatchHex }}
                        >
                          {selected && <Check className="w-4 h-4 text-white stroke-[3]" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="profile-focus-target"
                    className="catalog-kicker block mb-1.5"
                  >
                    Daily Focus Target (mins)
                  </label>
                  <input
                    id="profile-focus-target"
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    value={targetMins}
                    onChange={(e) => setTargetMins(Number(e.target.value) || 60)}
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl font-mono text-[14px] tabular-nums focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 flex items-center justify-between gap-3 border-t border-[#8E6747]/14 dark:border-white/10">
              <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92]">
                Timer presets in <strong className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Focus</strong> · Style &amp; voice in{' '}
                <strong className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Saturn</strong>.
              </p>
              <button
                type="submit"
                data-testid="profile-save-btn"
                className={`min-h-[44px] px-5 rounded-xl text-[13.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  hasUnsavedChanges ? 'library-dark-btn' : 'library-blue-btn'
                }`}
              >
                {hasUnsavedChanges ? 'Save Profile' : 'Saved'}
              </button>
            </div>
          </form>

          {/* Working Day Schedule Card */}
          <form
            onSubmit={handleSaveSchedule}
            data-testid="work-schedule-card"
            className="xl:col-span-6 themed-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                  <span>Working Day Schedule</span>
                </h2>
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                  Block school, college, or office hours so plans &amp; Saturn keep tasks strictly in your free slots.
                </p>
              </div>
              <button
                type="button"
                data-testid="work-schedule-enable-toggle"
                aria-pressed={workDraft.enabled}
                onClick={() => setWorkDraft((prev) => ({ ...prev, enabled: !prev.enabled }))}
                className={`min-h-[38px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  workDraft.enabled
                    ? 'library-dark-btn'
                    : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92] border border-[#BFAD85]/45 dark:border-white/12'
                }`}
              >
                {workDraft.enabled ? 'Enabled' : 'Off'}
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap items-center gap-2">
              {WORK_SCHEDULE_PRESETS.map((preset) => {
                const isActive =
                  workDraft.label.toLowerCase() === preset.label.toLowerCase() &&
                  workDraft.startTime === preset.startTime &&
                  workDraft.endTime === preset.endTime;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`work-preset-${preset.id}`}
                    onClick={() =>
                      setWorkDraft({
                        enabled: true,
                        label: preset.label,
                        startTime: preset.startTime,
                        endTime: preset.endTime,
                        commuteBufferMinutes: preset.commuteBufferMinutes,
                        windDownTime: preset.windDownTime,
                        activeWeekdays: [...preset.activeWeekdays],
                      })
                    }
                    className={`min-h-[36px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap ${
                      isActive ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className={`flex flex-col gap-3.5 transition-opacity ${workDraft.enabled ? 'opacity-100' : 'opacity-65'}`}>
              <div>
                <label htmlFor="work-label-input" className="catalog-kicker block mb-1.5">
                  Routine Label
                </label>
                <input
                  id="work-label-input"
                  data-testid="work-label-input"
                  type="text"
                  maxLength={28}
                  value={workDraft.label}
                  onChange={(e) => setWorkDraft((p) => ({ ...p, label: e.target.value }))}
                  placeholder="College, School, Office..."
                  className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[13.5px] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="work-start-time" className="catalog-kicker block mb-1.5">
                    Start
                  </label>
                  <input
                    id="work-start-time"
                    data-testid="work-start-time"
                    type="time"
                    value={workDraft.startTime}
                    onChange={(e) => setWorkDraft((p) => ({ ...p, startTime: e.target.value }))}
                    className="themed-input w-full min-h-[42px] px-3 rounded-xl font-mono text-[13px] tabular-nums focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="work-end-time" className="catalog-kicker block mb-1.5">
                    End
                  </label>
                  <input
                    id="work-end-time"
                    data-testid="work-end-time"
                    type="time"
                    value={workDraft.endTime}
                    onChange={(e) => setWorkDraft((p) => ({ ...p, endTime: e.target.value }))}
                    className="themed-input w-full min-h-[42px] px-3 rounded-xl font-mono text-[13px] tabular-nums focus:outline-none"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label htmlFor="work-wind-down" className="catalog-kicker block mb-1.5">
                    Wind-Down
                  </label>
                  <input
                    id="work-wind-down"
                    data-testid="work-wind-down"
                    type="time"
                    value={workDraft.windDownTime}
                    onChange={(e) => setWorkDraft((p) => ({ ...p, windDownTime: e.target.value }))}
                    className="themed-input w-full min-h-[42px] px-3 rounded-xl font-mono text-[13px] tabular-nums focus:outline-none"
                  />
                </div>
              </div>

              {/* Active Weekdays */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="catalog-kicker">Active Days</span>
                  <span className="font-mono text-[11px] text-[#6E6050] dark:text-[#A99F92]">
                    {formatWeekdaySummary(workDraft.activeWeekdays)}
                  </span>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {WEEKDAY_BUTTONS.map((day) => {
                    const active = workDraft.activeWeekdays.includes(day.dow);
                    return (
                      <button
                        key={day.dow}
                        type="button"
                        aria-label={`Toggle ${day.full}`}
                        aria-pressed={active}
                        onClick={() => handleToggleWeekday(day.dow)}
                        className={`min-h-[38px] rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17120C]'
                            : 'bg-[#F4EFE4] dark:bg-[#1E222A] text-[#5C4939] dark:text-[#9A8F82] border border-[#BFAD85]/40 dark:border-white/10'
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Commute / Prep Buffer */}
              <div>
                <span className="catalog-kicker block mb-1.5">
                  Commute &amp; Prep Buffer (each side)
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {COMMUTE_BUFFER_OPTIONS.map((mins) => {
                    const selected = workDraft.commuteBufferMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setWorkDraft((p) => ({ ...p, commuteBufferMinutes: mins }))}
                        className={`min-h-[36px] rounded-lg font-mono text-[12px] font-semibold cursor-pointer ${
                          selected ? 'library-blue-btn-active' : 'library-blue-btn'
                        }`}
                      >
                        {mins === 0 ? 'None' : `${mins}m`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Free / Rest Time Summary */}
              <div
                data-testid="work-free-summary"
                className="rounded-xl bg-[#EEF4EF] dark:bg-[#132018] border border-[#1D4A2E]/18 dark:border-[#4FA975]/28 px-3.5 py-2.5 flex flex-col gap-0.5"
              >
                <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-[#1D4A2E] dark:text-[#7CD39E]">
                  Free Time Today
                </span>
                <p className="text-[13px] font-medium text-[#1C261F] dark:text-[#E9F2EC]">
                  {liveFreeSummary.formattedSummary}
                </p>
                {liveFreeSummary.activeToday && (
                  <p className="font-mono text-[11px] text-[#4F6155] dark:text-[#98BBA4] tabular-nums">
                    Blocked: {liveFreeSummary.blockedRangeLabel} · Rest cutoff {liveFreeSummary.windDownLabel}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between gap-3 border-t border-[#8E6747]/14 dark:border-white/10">
              <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
                Shown inside Timetable Health &amp; Saturn.
              </p>
              <button
                type="submit"
                data-testid="work-schedule-save-btn"
                className={`min-h-[42px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  hasScheduleChanges ? 'library-dark-btn' : 'library-blue-btn'
                }`}
              >
                {scheduleSavedFlash ? 'Saved' : hasScheduleChanges ? 'Save Schedule' : 'Saved'}
              </button>
            </div>
          </form>

          {/* What Saturn Remembers Card (Full Width) */}
          <section
            aria-label="What Saturn remembers"
            data-testid="saturn-memory-card"
            className="xl:col-span-12 themed-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  What Saturn remembers
                </h2>
                <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                  Only saves what you type or tell Saturn. Edit, delete, or switch off anytime. Included in backups &amp; Reset App Data.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                data-testid="memory-enable-toggle"
                aria-checked={memDraft.enabled}
                onClick={() => handleSaveMemory({ ...memDraft, enabled: !memDraft.enabled })}
                className={`min-h-[38px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  memDraft.enabled ? 'library-dark-btn' : 'library-blue-btn'
                }`}
              >
                <span>{memDraft.enabled ? 'Memory On' : 'Memory Off'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="mem-motivators" className="catalog-kicker block mb-1">
                  What motivates me
                </label>
                <input
                  id="mem-motivators"
                  data-testid="memory-motivators-input"
                  type="text"
                  maxLength={180}
                  value={memDraft.motivators ?? ''}
                  onChange={(e) => setMemDraft((prev) => ({ ...prev, motivators: e.target.value }))}
                  placeholder="e.g. Small wins, calm mornings, ticking off streaks"
                  className="themed-input w-full min-h-[42px] px-3 rounded-xl text-[13.5px] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="mem-distractions" className="catalog-kicker block mb-1">
                  What distracts me
                </label>
                <input
                  id="mem-distractions"
                  data-testid="memory-distractions-input"
                  type="text"
                  maxLength={180}
                  value={memDraft.distractions ?? ''}
                  onChange={(e) => setMemDraft((prev) => ({ ...prev, distractions: e.target.value }))}
                  placeholder="e.g. Phone scrolling, late-night multitasking"
                  className="themed-input w-full min-h-[42px] px-3 rounded-xl text-[13.5px] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
              <span className="catalog-kicker">Saved notes ({memDraft.notes?.length ?? 0})</span>
              {(memDraft.notes ?? []).length > 0 && (
                <ul className="flex flex-col gap-1.5">
                  {(memDraft.notes ?? []).map((note) => {
                    const isEditing = editingNoteId === note.id;
                    return (
                      <li
                        key={note.id}
                        className="rounded-xl bg-[#FAF4E8]/80 dark:bg-[#161920] border border-[#BFAD85]/35 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-2 min-w-0">
                            <input
                              type="text"
                              value={editingNoteText}
                              onChange={(e) => setEditingNoteText(e.target.value)}
                              className="themed-input flex-1 min-w-0 min-h-[34px] px-2.5 rounded-lg text-[13px] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const cleaned = editingNoteText.trim().slice(0, 220);
                                if (!cleaned) return;
                                handleSaveMemory({
                                  ...memDraft,
                                  notes: (memDraft.notes ?? []).map((n) =>
                                    n.id === note.id ? { ...n, text: cleaned, updatedAt: Date.now() } : n,
                                  ),
                                });
                                setEditingNoteId(null);
                              }}
                              className="library-dark-btn min-h-[34px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <span className="text-[13px] text-[#1C261F] dark:text-[#EFE6D8] flex-1 min-w-0 break-words">
                            {note.text}
                          </span>
                        )}
                        <div className="flex items-center gap-1 shrink-0">
                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(note.id);
                                setEditingNoteText(note.text);
                              }}
                              className="px-2 py-1 text-[11.5px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Delete memory note: ${note.text}`}
                            onClick={() =>
                              handleSaveMemory({
                                ...memDraft,
                                notes: (memDraft.notes ?? []).filter((n) => n.id !== note.id),
                              })
                            }
                            className="w-8 h-8 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:text-[#A63A2B] dark:hover:text-[#F2A391] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  data-testid="memory-new-note-input"
                  maxLength={220}
                  value={newMemNote}
                  onChange={(e) => setNewMemNote(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMemoryNote();
                    }
                  }}
                  placeholder="Add something Saturn should remember..."
                  className="themed-input flex-1 min-w-0 min-h-[40px] px-3 rounded-xl text-[13px] focus:outline-none"
                />
                <button
                  type="button"
                  data-testid="memory-add-note-btn"
                  onClick={handleAddMemoryNote}
                  className="library-blue-btn min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#8E6747]/12 dark:border-white/10">
              {confirmClearMem ? (
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-[#A63A2B] dark:text-[#F2A391] font-medium">
                    Clear all saved memory?
                  </span>
                  <button
                    type="button"
                    data-testid="memory-confirm-clear-btn"
                    onClick={() => {
                      handleSaveMemory({
                        enabled: memDraft.enabled,
                        whyItMatters: '',
                        bestFocusTime: '',
                        motivators: '',
                        distractions: '',
                        notes: [],
                      });
                      setWhyItMatters('');
                      setBestFocusTime('');
                      setConfirmClearMem(false);
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#A63A2B] text-white text-[12px] font-semibold cursor-pointer"
                  >
                    Yes, Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearMem(false)}
                    className="library-blue-btn min-h-[34px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="memory-clear-btn"
                  onClick={() => setConfirmClearMem(true)}
                  className="text-[12px] font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:underline cursor-pointer"
                >
                  Clear all memory
                </button>
              )}

              <button
                type="button"
                data-testid="memory-save-btn"
                onClick={() => handleSaveMemory(memDraft)}
                className="library-dark-btn min-h-[40px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer shrink-0"
              >
                {memorySavedFlash ? 'Saved' : 'Save Memory'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Sub-Tab 3: Preferences & Data (Appearance + Alerts + Sound + About Credit) */}
      {activeSubTab === 'preferences' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Left Column: Appearance + Notifications + Sound Effects */}
          <div className="flex flex-col gap-5">
            {/* Appearance: Classic Light vs Dark Oak (Night Feel) */}
            <section
              aria-label="Appearance and theme"
              data-testid="appearance-section"
              className="themed-card rounded-2xl p-5 flex flex-col gap-4"
            >
              <div>
                <h2 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Appearance
                </h2>
                <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-0.5">
                  Switch between classic cream parchment and candle-lit dark oak at night.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Color theme">
                <button
                  type="button"
                  role="radio"
                  data-testid="theme-option-light"
                  aria-checked={themeMode === 'light'}
                  onClick={() => onSetThemeMode('light')}
                  className={`p-3.5 rounded-xl text-left flex flex-col gap-2 cursor-pointer transition-all border ${
                    themeMode === 'light'
                      ? 'bg-[#FAF6EE] border-[#1D4A2E] ring-2 ring-[#1D4A2E]/25'
                      : 'bg-[#F4EFE4] dark:bg-[#1C2027] border-[#BFAD85]/45 dark:border-white/10 hover:border-[#1D4A2E]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-8 h-8 rounded-lg bg-[#FAF6EE] border border-[#1D4A2E]/25 text-[#1D4A2E] inline-flex items-center justify-center">
                      <Sun className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="inline-flex gap-1" aria-hidden="true">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#1D4A2E]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B99242]" />
                    </span>
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      Classic Light
                    </p>
                    <p className="text-[11px] text-[#6E6050] dark:text-[#A99F92]">
                      Cream paper &amp; forest ink
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  data-testid="theme-option-dark"
                  aria-checked={themeMode === 'dark'}
                  onClick={() => onSetThemeMode('dark')}
                  className={`p-3.5 rounded-xl text-left flex flex-col gap-2 cursor-pointer transition-all border ${
                    themeMode === 'dark'
                      ? 'bg-[#171B22] border-[#D9B568] ring-2 ring-[#D9B568]/30'
                      : 'bg-[#161920] border-[#4A3B2D]/45 hover:border-[#D9B568]/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-8 h-8 rounded-lg bg-[#0D1118] border border-[#D9B568]/35 text-[#F5DC9B] inline-flex items-center justify-center">
                      <Moon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="inline-flex gap-1" aria-hidden="true">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#D9B568]" />
                      <span className="w-2.5 h-2.5 rounded-full bg-[#4FA975]" />
                    </span>
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-[#F4ECE0]">
                      Dark Oak
                    </p>
                    <p className="text-[11px] text-[#B9AFA2]">
                      Night sky &amp; warm brass glow
                    </p>
                  </div>
                </button>
              </div>

              {themeMode === 'dark' && (
                <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#D9B568] shrink-0" aria-hidden="true" />
                    <span className="text-[12.5px] font-medium text-[#E8DFD2]">
                      Ambient Glow
                    </span>
                  </div>
                  <div className="inline-grid grid-cols-2 p-0.5 rounded-xl bg-[#0F131A] border border-[#D9B568]/22">
                    {(['subtle', 'vivid'] as const).map((level) => {
                      const active = darkGlowIntensity === level;
                      return (
                        <button
                          key={level}
                          type="button"
                          data-testid={`glow-option-${level}`}
                          aria-pressed={active}
                          onClick={() => onSetDarkGlowIntensity(level)}
                          className={`min-h-[32px] px-3 rounded-lg text-[11.5px] font-semibold capitalize cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#2C2419] text-[#F5DC9B]'
                              : 'text-[#9A8F82] hover:text-[#F4ECE0]'
                          }`}
                        >
                          {level}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* Notifications */}
            <section
              aria-label="Notifications and permissions"
              className="themed-card rounded-2xl p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Notifications &amp; Reminders
                </h2>
                <span
                  data-testid="profile-notif-permission"
                  className={`text-[11.5px] font-semibold inline-flex items-center gap-1 ${
                    permState === 'granted'
                      ? 'text-[#1D4A2E] dark:text-[#6BCB92]'
                      : permState === 'denied'
                        ? 'text-[#A63A2B] dark:text-[#F2A391]'
                        : 'text-[#4F4337] dark:text-[#B9AFA2]'
                  }`}
                >
                  {permState === 'granted' ? (
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{permLabel}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="profile-toggle-notif-btn"
                  aria-pressed={notificationsEnabled}
                  onClick={() => void handleTogglePermClick()}
                  className={`min-h-[42px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    notificationsEnabled ? 'library-dark-btn' : 'library-blue-btn'
                  }`}
                >
                  {notificationsEnabled ? (
                    <Bell className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <BellOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{notificationsEnabled ? 'Alerts On' : 'Enable Alerts'}</span>
                </button>

                <button
                  type="button"
                  data-testid="profile-test-notif-btn"
                  onClick={() => void handleTestClick()}
                  className="min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#1E222A] border border-[#BFAD85]/50 dark:border-white/12 hover:bg-[#FAF4E8] dark:hover:bg-[#262B35] text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Bell className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                  <span>Test Popup</span>
                </button>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="font-medium text-[#4F4337] dark:text-[#C8BCAE]">Reminder cadence</span>
                  <span className="text-[#6E6050] dark:text-[#9A8F82]">
                    {notificationMode === 'rapid'
                      ? '5m · 3m · 2m · 1m · On time'
                      : '5m before & On time'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Notification alert mode">
                  <button
                    type="button"
                    data-testid="notif-mode-normal"
                    aria-pressed={notificationMode === 'normal'}
                    onClick={() => onSetNotificationMode('normal')}
                    className={`min-h-[38px] px-3 rounded-xl text-[12.5px] font-semibold cursor-pointer ${
                      notificationMode === 'normal' ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    data-testid="notif-mode-rapid"
                    aria-pressed={notificationMode === 'rapid'}
                    onClick={() => onSetNotificationMode('rapid')}
                    className={`min-h-[38px] px-3 rounded-xl text-[12.5px] font-semibold cursor-pointer ${
                      notificationMode === 'rapid'
                        ? 'bg-[#A63A2B] text-white border border-[#842C20]'
                        : 'bg-[#F8EBE6] dark:bg-[#2F1B18] text-[#8F3824] dark:text-[#F2A391] border border-[#D49786]/60 dark:border-[#C4553E]/40 hover:bg-[#F3DFD7] dark:hover:bg-[#3A211C]'
                    }`}
                  >
                    Rapid Alerts
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                <span className="text-[12px] font-medium text-[#4F4337] dark:text-[#C8BCAE]">
                  Daily Saturn notes (once a day)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="toggle-morning-note"
                    aria-pressed={morningNoteEnabled}
                    onClick={onToggleMorningNote}
                    className={`min-h-[38px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer ${
                      morningNoteEnabled ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    Morning note: {morningNoteEnabled ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    data-testid="toggle-evening-note"
                    aria-pressed={eveningNoteEnabled}
                    onClick={onToggleEveningNote}
                    className={`min-h-[38px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer ${
                      eveningNoteEnabled ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    Evening wrap: {eveningNoteEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Sound Effects + App & Data + About Credit */}
          <div className="flex flex-col gap-5">
            <section
              aria-label="Sound effects settings"
              className="themed-card rounded-2xl p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Sound Effects
                </h2>
                <button
                  type="button"
                  data-testid="profile-toggle-sfx-btn"
                  aria-pressed={soundEnabled}
                  onClick={onToggleSound}
                  className={`min-h-[36px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    soundEnabled ? 'library-blue-btn-active' : 'bg-[#F4EFE4] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92]'
                  }`}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{soundEnabled ? 'SFX On' : 'SFX Off'}</span>
                </button>
              </div>

              <div className="divide-y divide-[#8E6747]/12 dark:divide-white/8 border-t border-[#8E6747]/12 dark:border-white/8">
                {SOUND_PACKS.map((pack) => {
                  const selected = soundPack === pack.id;
                  return (
                    <div
                      key={pack.id}
                      className={`flex items-center justify-between gap-2 py-2.5 px-1.5 -mx-1.5 rounded-lg transition-colors ${
                        selected ? 'bg-[#E7F0EA]/60 dark:bg-[#182920]/70' : ''
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`sound-pack-${pack.id}`}
                        aria-pressed={selected}
                        onClick={() => onSelectSoundPack(pack.id)}
                        className="flex-1 flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className={`w-5 h-5 rounded-full border inline-flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[#1D4A2E] border-[#153822] dark:bg-[#4FA975] dark:border-[#6BCB92] text-white dark:text-[#0F1813]'
                              : 'bg-white dark:bg-[#14171D] border-[#BFAD85]/70 dark:border-white/20'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight">
                            {pack.label}
                          </p>
                          <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82] truncate">{pack.description}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Preview ${pack.label} sound pack`}
                        onClick={() => onPreviewSoundPack(pack.id)}
                        className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 hover:bg-[#FAF4E8] dark:hover:bg-[#262B35] text-[12px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                      >
                        <Play className="w-3 h-3 fill-current text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                        <span>Try</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* App & Data */}
            <section
              aria-label="App and data management"
              className="themed-card rounded-2xl overflow-hidden"
            >
              <header className="px-5 py-3.5 bg-[#F6EFE2]/80 dark:bg-[#14181F] border-b border-[#8E6747]/14 dark:border-white/10">
                <h2 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  App &amp; Data
                </h2>
              </header>

              <div className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                <button
                  type="button"
                  data-testid="lite-effects-btn"
                  aria-pressed={liteEffects}
                  onClick={onToggleLiteEffects}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF4E8]/75 dark:hover:bg-white/4 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {liteEffects ? (
                      <ZapOff className="w-4 h-4 text-[#8C6828] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    ) : (
                      <Zap className="w-4 h-4 text-[#1D4A2E] dark:text-[#4FA975] shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Lite Effects</p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">Pause extra animations &amp; let Saturn sleep</p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                      liteEffects ? 'text-[#8C6828] dark:text-[#D9B568]' : 'text-[#6E6050] dark:text-[#9A8F82]'
                    }`}
                  >
                    {liteEffects ? 'On' : 'Off'}
                  </span>
                </button>

                {onOpenShowcase && (
                  <button
                    type="button"
                    data-testid="open-cosmic-showcase-btn"
                    onClick={onOpenShowcase}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF4E8]/75 dark:hover:bg-white/4 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Sparkles className="w-4 h-4 text-[#8C6828] dark:text-[#D6B97A] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                          Observatory &amp; 3D Guides
                        </p>
                        <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
                          {unlockedPlanetsCount}/8 milestone planets unlocked · Replay any tab animation
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#9B816A] dark:text-[#7E7468] shrink-0" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  data-testid="replay-tour-btn"
                  onClick={onReplayTour}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF4E8]/75 dark:hover:bg-white/4 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Compass className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Quick Start Tour</p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">Replay the Saturn-guided walkthrough</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9B816A] dark:text-[#7E7468] shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="profile-export-btn"
                  onClick={onExportData}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF4E8]/75 dark:hover:bg-white/4 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Download className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Export Backup (JSON)</p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">Save all goals, shelves, memory, and history locally</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9B816A] dark:text-[#7E7468] shrink-0" aria-hidden="true" />
                </button>

                <label
                  data-testid="profile-import-label"
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF4E8]/75 dark:hover:bg-white/4 cursor-pointer transition-colors"
                >
                  <input
                    type="file"
                    accept="application/json,.json"
                    data-testid="profile-import-input"
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.currentTarget.value = '';
                      if (!file) return;
                      if (file.size > 5 * 1024 * 1024) {
                        onImportData('');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        const raw = typeof reader.result === 'string' ? reader.result : '';
                        setPendingImportJson({ fileName: file.name, rawJson: raw });
                      };
                      reader.onerror = () => {
                        onImportData('');
                      };
                      reader.readAsText(file);
                    }}
                  />
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">Restore Backup (JSON)</p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">Load a saved backup file safely with validation</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#9B816A] dark:text-[#7E7468] shrink-0" aria-hidden="true" />
                </label>

                {pendingImportJson && (
                  <div
                    role="alertdialog"
                    aria-label="Confirm restoring backup"
                    data-testid="profile-import-confirm-card"
                    className="mx-4 my-3 rounded-xl bg-[#FAF5EC] dark:bg-[#1E242D] border border-[#1D4A2E]/30 dark:border-[#D9B568]/30 px-3.5 py-3 flex flex-col gap-2.5"
                  >
                    <p className="text-[12.5px] text-[#1C261F] dark:text-[#F4ECE0]">
                      Restore <span className="font-semibold">{pendingImportJson.fileName}</span>? Current data will be replaced (with Undo available).
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="profile-import-confirm-btn"
                        onClick={() => {
                          const raw = pendingImportJson.rawJson;
                          setPendingImportJson(null);
                          onImportData(raw);
                        }}
                        className="flex-1 min-h-[38px] rounded-xl library-dark-btn text-[12.5px] font-semibold cursor-pointer"
                      >
                        Restore Backup
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingImportJson(null)}
                        className="min-h-[38px] px-4 rounded-xl bg-white dark:bg-[#161920] border border-[#BFAD85]/45 dark:border-white/12 text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {testerLabel && onLogoutTester && (
                <div className="px-4 sm:px-5 py-3 border-t border-[#8E6747]/14 dark:border-white/10 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      Private Beta · {testerLabel}
                    </p>
                    <p className="text-[11px] text-[#6E6050] dark:text-[#9A8F82]">
                      Signed in with your invite code
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid="tester-logout-btn"
                    onClick={onLogoutTester}
                    className="min-h-[34px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}

              <div className="p-4 sm:px-5 border-t border-[#8E6747]/14 dark:border-white/10 bg-[#FAF5EC]/55 dark:bg-[#13171D]">
                {confirmReset ? (
                  <div
                    role="alertdialog"
                    aria-label="Confirm resetting all app data"
                    className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/30 dark:border-[#F2A391]/25 px-3.5 py-3 flex flex-col gap-2.5"
                  >
                    <p className="text-[12.5px] text-[#1C261F] dark:text-[#F4ECE0]">
                      Clear your profile, goals, shelves, and history? Next launch will start at Welcome.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="profile-confirm-reset-btn"
                        onClick={() => {
                          setConfirmReset(false);
                          onResetAppData();
                        }}
                        className="flex-1 min-h-[40px] rounded-xl bg-[#A63A2B] text-white text-[12.5px] font-semibold cursor-pointer"
                      >
                        Yes, Reset Everything
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-[40px] px-4 rounded-xl bg-white dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="profile-reset-btn"
                    onClick={() => setConfirmReset(true)}
                    className="w-full min-h-[42px] rounded-xl text-[13px] font-semibold text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#331B17] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset App Data</span>
                  </button>
                )}
              </div>
            </section>

            {/* About Task Library — Version, Developer Credit & Music License */}
            <section
              aria-label="About Task Library"
              data-testid="about-credit-card"
              className="themed-card rounded-2xl px-5 py-4 flex flex-col gap-3.5"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="catalog-kicker">About</p>
                  <p className="font-display text-[19px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] mt-0.5">
                    Task <span className="italic text-[#1D4A2E] dark:text-[#D9B568] font-medium">Library</span>{' '}
                    <span className="font-mono text-[11px] font-semibold text-[#6E6050] dark:text-[#A99F92] ml-1">
                      v1.0.0
                    </span>
                  </p>
                  <p className="text-[12.5px] text-[#5C4939] dark:text-[#B9AFA2] mt-1">
                    Crafted by <span className="font-semibold text-[#1C261F] dark:text-[#F5DC9B]">Danish Khurshid</span> from <span className="font-semibold">INDIA</span>
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="font-mono text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#D9B568] border border-[#BFAD85]/45 dark:border-[#D9B568]/25 shrink-0"
                >
                  IN
                </span>
              </div>

              <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                  Music Credits &amp; License ({NEBULA_SOUNDSCAPES.length} Tracks)
                </p>
                <p className="text-[11.5px] leading-relaxed text-[#5C4939] dark:text-[#B9AFA2] mt-1">
                  {buildMusicCreditsSummary().attribution}
                </p>
                <p className="text-[11px] leading-relaxed text-[#6E6050] dark:text-[#9A8F82] mt-1.5">
                  {NEBULA_SOUNDSCAPES.map((track) => `${track.title} (${track.category})`).join(' · ')}
                </p>
              </div>

              <OrbitShieldCard />

              {onChangePassword && (
                <form
                  onSubmit={(e) => void handlePasswordSubmit(e)}
                  className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-col gap-2.5"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                    <p className="text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      Account Password
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className="themed-input min-h-[38px] px-3 rounded-xl text-[12.5px] focus:outline-none"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (6+ chars)"
                      className="themed-input min-h-[38px] px-3 rounded-xl text-[12.5px] focus:outline-none"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new"
                      className="themed-input min-h-[38px] px-3 rounded-xl text-[12.5px] focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {passwordFeedback ? (
                      <p
                        className={`text-[11.5px] font-medium ${
                          passwordFeedback.kind === 'ok'
                            ? 'text-[#1D4A2E] dark:text-[#6EE09A]'
                            : 'text-[#A63A2B] dark:text-[#F2A391]'
                        }`}
                      >
                        {passwordFeedback.text}
                      </p>
                    ) : (
                      <span className="text-[11px] text-[#6E6050] dark:text-[#9A8F82]">
                        Secures both online &amp; offline sign-in for {profile.libraryId || displayName}.
                      </span>
                    )}
                    <button
                      type="submit"
                      data-testid="profile-change-password-btn"
                      disabled={passwordBusy}
                      className="library-dark-btn min-h-[34px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {passwordBusy ? 'Updating...' : 'Update Password'}
                    </button>
                  </div>
                </form>
              )}

              <div
                data-testid="profile-beta-sync-active"
                className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex items-start gap-2.5"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                    Beta Sync Active
                  </p>
                  <p className="text-[11px] leading-snug text-[#6E6050] dark:text-[#9A8F82] mt-0.5">
                    Mandatory during beta: your shelves, timetable, focus time, Library ID, and Saturn chats sync automatically with the organizer while online.
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
                  Spotted a bug? Sends app version &amp; device only — no personal data.
                </p>
                <div className="flex items-center gap-2">
                  <a
                    href={buildProblemReportMailto({ themeMode })}
                    data-testid="report-problem-btn"
                    className="min-h-[36px] px-3 rounded-xl library-dark-btn text-[12px] font-semibold inline-flex items-center gap-1.5"
                    title={`Email ${SUPPORT_EMAIL}`}
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Report a problem</span>
                  </a>
                  <button
                    type="button"
                    data-testid="copy-problem-report-btn"
                    onClick={() => {
                      const txt = buildProblemReportText({ themeMode });
                      void navigator.clipboard?.writeText(txt).then(() => {
                        setReportCopied(true);
                        window.setTimeout(() => setReportCopied(false), 2000);
                      });
                    }}
                    className="min-h-[36px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {reportCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy info</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      <FairPlayWarningModal
        warnings={fairPlayWarnings}
        onClose={() => setFairPlayWarnings([])}
      />

      <CompareMembersModal
        self={compareState.self}
        rival={compareState.rival}
        comparison={compareState.comparison}
        loading={compareState.loading}
        error={compareState.error}
        followPending={compareState.rival ? unfollowBusyId === compareState.rival.libraryId : false}
        onToggleFollow={(id) => void handleToggleFollow(id)}
        onClose={() =>
          setCompareState({ self: null, rival: null, comparison: null, loading: false, error: null })
        }
      />
    </div>
  );
}
