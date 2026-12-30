import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  ImagePlus,
  KeyRound,
  Loader2,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  WifiOff,
  X,
} from 'lucide-react';
import type { AvatarAccent, SaturnAvatarVariant, UserProfile } from '../types/assistant';
import {
  BATCH_TIERS,
  XP_LEDGER_FORMULA,
  checkLocalNameAvailability,
  compressWinningMomentImage,
  computeDynamicBatchThresholds,
  computeLegacyLevel,
  generateLibraryId,
  generatePinSalt,
  getBoardMetricXp,
  getMinXpForBatch,
  getNextBatchTier,
  getSeasonCountdown,
  hashOfflinePin,
  isSafeWinningImageDataUrl,
  isValidDisplayName,
  loadOfflineIdentities,
  normalizeUniqueName,
  resolveBatchForXp,
  sanitizeDisplayName,
  sortEntriesForBoard,
  type BatchId,
  type CompareSummary,
  type FairPlayWarning,
  type LibraryScoreBreakdown,
  type OfflineIdentityRecord,
  type PublicLeaderboardEntry,
  type RankBoardMode,
  type SeasonCountdown,
} from '../utils/leaderboard';
import {
  checkServerNameAvailability,
  fetchCompareMembers,
  fetchLeaderboard,
  registerLeaderboardMember,
  toggleFollowMember,
  updateLeaderboardProfile,
  type LeaderboardStatsSummary,
  type XpFormulaMetadata,
  type XpSummaryPayload,
} from '../utils/leaderboardClient';
import { CompareMembersModal } from './CompareMembersModal';
import { FairPlayWarningModal } from './FairPlayWarningModal';
import { SaturnAvatar } from './SaturnAvatar';
import { SeasonAtlasPanel } from './SeasonAtlasPanel';
import { getCeremonyNotice, type CeremonyNotice } from '../utils/seasonAtlas';
import type { SharedBookTask } from '../utils/atlasExtrasClient';
import type { TaskItem } from '../types/assistant';

const SPACE_STARS = [
  { top: '6%', left: '8%', size: 2, delay: '0s' },
  { top: '12%', left: '24%', size: 1.8, delay: '0.6s' },
  { top: '9%', left: '46%', size: 2.4, delay: '1.2s' },
  { top: '14%', left: '72%', size: 2, delay: '0.4s' },
  { top: '7%', left: '89%', size: 2.2, delay: '1.8s' },
  { top: '26%', left: '15%', size: 1.5, delay: '1.0s' },
  { top: '31%', left: '84%', size: 1.8, delay: '0.3s' },
  { top: '42%', left: '5%', size: 2, delay: '1.5s' },
  { top: '48%', left: '94%', size: 2.2, delay: '0.8s' },
  { top: '62%', left: '11%', size: 1.6, delay: '2.1s' },
  { top: '68%', left: '88%', size: 2, delay: '0.5s' },
  { top: '79%', left: '28%', size: 1.8, delay: '1.4s' },
  { top: '84%', left: '64%', size: 2.1, delay: '0.2s' },
  { top: '91%', left: '42%', size: 1.6, delay: '1.7s' },
];

const ACCENT_OPTIONS: Array<{ id: AvatarAccent; label: string; swatch: string }> = [
  { id: 'emerald', label: 'Emerald', swatch: 'bg-[#2D6E48]' },
  { id: 'brass', label: 'Brass', swatch: 'bg-[#B99242]' },
  { id: 'slate', label: 'Slate', swatch: 'bg-[#346B8A]' },
  { id: 'walnut', label: 'Walnut', swatch: 'bg-[#5A3F2B]' },
  { id: 'coral', label: 'Coral', swatch: 'bg-[#A63A2B]' },
];

const AVATAR_OPTIONS: Array<{ id: SaturnAvatarVariant; label: string }> = [
  { id: 'classic', label: 'Brass' },
  { id: 'astro', label: 'Astro' },
  { id: 'scholar', label: 'Scholar' },
  { id: 'cozy', label: 'Cozy' },
];

function CrownBadge({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 42"
      aria-label="Number 1 Champion Crown"
      className={className}
      fill="none"
    >
      <defs>
        <linearGradient id="libCrownGold" x1="0" y1="0" x2="64" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF6C4" />
          <stop offset="45%" stopColor="#F5CE6B" />
          <stop offset="100%" stopColor="#BA7F24" />
        </linearGradient>
      </defs>
      <path
        d="M6 34L2 10L18 22L32 4L46 22L62 10L58 34H6Z"
        fill="url(#libCrownGold)"
        stroke="#FFF4CC"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="6" y="34" width="52" height="5" rx="2.5" fill="#F2C35A" stroke="#FFF4CC" strokeWidth="1.2" />
      <circle cx="32" cy="5" r="3" fill="#FFF9DC" />
      <circle cx="18" cy="24" r="2.2" fill="#FFF7D6" opacity="0.9" />
      <circle cx="46" cy="24" r="2.2" fill="#FFF7D6" opacity="0.9" />
      <circle cx="32" cy="25" r="3" fill="#60D192" stroke="#FFF4CC" strokeWidth="1" />
    </svg>
  );
}

interface LeaderboardViewProps {
  profile: UserProfile;
  score: LibraryScoreBreakdown;
  tasksCompleted: number;
  focusMinutes: number;
  activeStreak: number;
  saturnAvatar: SaturnAvatarVariant;
  liteEffects?: boolean;
  currentTasks?: readonly TaskItem[];
  onBorrowBook?: (book: { title: string; tasks: SharedBookTask[] }) => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onSelectSaturnAvatar: (variant: SaturnAvatarVariant) => void;
  onOfflineLogin: (record: OfflineIdentityRecord) => void;
  onNotify: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

export function LeaderboardView({
  profile,
  score,
  tasksCompleted,
  focusMinutes,
  activeStreak,
  saturnAvatar,
  liteEffects = false,
  currentTasks = [],
  onBorrowBook,
  onUpdateProfile,
  onSelectSaturnAvatar,
  onOfflineLogin,
  onNotify,
}: LeaderboardViewProps) {
  const [members, setMembers] = useState<PublicLeaderboardEntry[]>([]);
  const [stats, setStats] = useState<LeaderboardStatsSummary | null>(null);
  const [selfServerLibraryId, setSelfServerLibraryId] = useState<string | null>(null);
  const [selfXpSummary, setSelfXpSummary] = useState<XpSummaryPayload | null>(null);
  const [seasonCountdown, setSeasonCountdown] = useState<SeasonCountdown>(() => getSeasonCountdown());
  const [xpFormula, setXpFormula] = useState<XpFormulaMetadata>(XP_LEDGER_FORMULA);
  const [online, setOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [batchFilter, setBatchFilter] = useState<BatchId | 'all'>('all');
  const [rosterScope, setRosterScope] = useState<'all' | 'following'>('all');
  const [boardMode, setBoardMode] = useState<RankBoardMode>('season');
  const [ledgerEventsOpen, setLedgerEventsOpen] = useState(false);

  const [selectedMember, setSelectedMember] = useState<PublicLeaderboardEntry | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [pastSeasonsOpen, setPastSeasonsOpen] = useState(false);
  const [fairPlayWarnings, setFairPlayWarnings] = useState<FairPlayWarning[]>([]);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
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

  // Edit profile modal state
  const [editName, setEditName] = useState(profile.name || '');
  const [editBio, setEditBio] = useState(profile.bio || '');
  const [editGoal, setEditGoal] = useState(profile.mainGoal || '');
  const [editAccent, setEditAccent] = useState<AvatarAccent>(profile.avatarAccent || 'emerald');
  const [editAvatar, setEditAvatar] = useState<SaturnAvatarVariant>(saturnAvatar);
  const [editCaption, setEditCaption] = useState(profile.winningMomentCaption || '');
  const [editImage, setEditImage] = useState<string | null>(profile.winningMomentImage ?? null);
  const [editPin, setEditPin] = useState('');
  const [editError, setEditError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Offline switch modal state
  const [offlineRecords, setOfflineRecords] = useState<OfflineIdentityRecord[]>([]);
  const [switchQuery, setSwitchQuery] = useState('');
  const [switchPin, setSwitchPin] = useState('');
  const [switchError, setSwitchError] = useState('');

  const libraryId = profile.libraryId || generateLibraryId();

  useEffect(() => {
    if (!profile.libraryId) {
      onUpdateProfile({ libraryId });
    }
  }, [profile.libraryId, libraryId, onUpdateProfile]);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    const res = await fetchLeaderboard();
    setOnline(res.online);
    if (res.online && !res.error) {
      setMembers(res.members);
      setStats(res.stats);
      setSelfServerLibraryId(res.selfLibraryId);
      setSelfXpSummary(res.selfXpSummary ?? null);
      if (res.seasonCountdown) setSeasonCountdown(res.seasonCountdown);
      if (res.xpFormula) setXpFormula(res.xpFormula);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOfflineRecords(loadOfflineIdentities(window.localStorage));
    }
  }, [switchOpen, editOpen]);

  const selfAuthoritativeSeasonXp = selfXpSummary
    ? selfXpSummary.seasonXp
    : selfServerLibraryId
      ? (members.find((m) => m.libraryId === selfServerLibraryId)?.xp ?? 0)
      : score.totalXp;
  const selfAuthoritativeLegacyXp = selfXpSummary
    ? selfXpSummary.legacyXp
    : selfServerLibraryId
      ? (members.find((m) => m.libraryId === selfServerLibraryId)?.allTimeXp ?? selfAuthoritativeSeasonXp)
      : score.totalXp;
  const selfLegacyLevel = useMemo(
    () => computeLegacyLevel(selfAuthoritativeLegacyXp),
    [selfAuthoritativeLegacyXp],
  );
  const dailyCapPct = selfXpSummary
    ? Math.min(100, Math.round((selfXpSummary.todayXp / Math.max(1, selfXpSummary.dailyCap)) * 100))
    : 0;

  const effectiveThresholds = useMemo(() => {
    if (stats?.dynamicThresholds) return stats.dynamicThresholds;
    const xps = members.map((m) => m.xp);
    if (!selfServerLibraryId) xps.push(selfAuthoritativeSeasonXp);
    return computeDynamicBatchThresholds(xps);
  }, [stats?.dynamicThresholds, members, selfServerLibraryId, selfAuthoritativeSeasonXp]);

  const selfBatch = useMemo(
    () => resolveBatchForXp(selfAuthoritativeSeasonXp, effectiveThresholds),
    [selfAuthoritativeSeasonXp, effectiveThresholds],
  );
  const selfNextProgress = useMemo(
    () => getNextBatchTier(selfAuthoritativeSeasonXp, effectiveThresholds),
    [selfAuthoritativeSeasonXp, effectiveThresholds],
  );
  const pastSeasons = stats?.pastSeasons ?? [];
  const currentSeasonNumber = stats?.season?.number ?? selfXpSummary?.seasonNumber ?? 1;
  const currentSeasonLabel = stats?.season?.label ?? `Season ${currentSeasonNumber}`;

  // Phase 11: Real Season Rollover & Tier-Up Ceremony (persisted locally so it never nags)
  const [ceremony, setCeremony] = useState<CeremonyNotice | null>(null);
  useEffect(() => {
    if (loading || typeof window === 'undefined') return;
    const key = 'task_library_seen_ceremony_v1';
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw
        ? (JSON.parse(raw) as { season?: number; tier?: BatchId; dismissed?: string[] })
        : {};
      const notice = getCeremonyNotice({
        seasonNumber: currentSeasonNumber,
        seasonLabel: currentSeasonLabel,
        tierId: selfBatch.id,
        tierTitle: selfBatch.title,
        lastSeenSeason: typeof parsed.season === 'number' ? parsed.season : null,
        lastSeenTier: parsed.tier ?? null,
      });
      if (notice && !(parsed.dismissed ?? []).includes(notice.key)) {
        setCeremony(notice);
      } else if (!raw) {
        window.localStorage.setItem(
          key,
          JSON.stringify({ season: currentSeasonNumber, tier: selfBatch.id, dismissed: [] }),
        );
      }
    } catch {
      // Ignore storage errors
    }
  }, [loading, currentSeasonNumber, currentSeasonLabel, selfBatch.id, selfBatch.title]);

  const dismissCeremony = () => {
    if (ceremony && typeof window !== 'undefined') {
      try {
        const key = 'task_library_seen_ceremony_v1';
        const raw = window.localStorage.getItem(key);
        const parsed = raw ? (JSON.parse(raw) as { dismissed?: string[] }) : {};
        const nextDismissed = Array.from(new Set([...(parsed.dismissed ?? []), ceremony.key]));
        window.localStorage.setItem(
          key,
          JSON.stringify({
            season: currentSeasonNumber,
            tier: selfBatch.id,
            dismissed: nextDismissed.slice(-20),
          }),
        );
      } catch {
        // Ignore storage errors
      }
    }
    setCeremony(null);
  };

  // Build local self entry so leaderboard ALWAYS feels alive and rewarding offline or before others join
  const selfFallbackEntry: PublicLeaderboardEntry = useMemo(
    () => ({
      rank: 1,
      libraryId,
      name: profile.name?.trim() || 'Explorer',
      bio: profile.bio || '',
      mainGoal: profile.mainGoal || '',
      avatarAccent: profile.avatarAccent || 'emerald',
      saturnAvatar,
      xp: score.totalXp,
      allTimeXp: score.totalXp,
      weeklyXp: 0,
      legacyLevel: selfLegacyLevel.level,
      batchId: selfBatch.id,
      batchRoman: selfBatch.roman,
      batchTitle: selfBatch.title,
      tasksCompleted,
      focusMinutes,
      activeStreak,
      winningMomentCaption: profile.winningMomentCaption || '',
      winningMomentImage:
        profile.winningMomentImage && isSafeWinningImageDataUrl(profile.winningMomentImage)
          ? profile.winningMomentImage
          : null,
      updatedAt: new Date().toISOString(),
      isSelf: true,
    }),
    [
      libraryId,
      profile,
      saturnAvatar,
      score.totalXp,
      selfLegacyLevel.level,
      selfBatch,
      tasksCompleted,
      focusMinutes,
      activeStreak,
    ],
  );

  // Merge server entries with live local self card if not yet registered
  const rankedEntries = useMemo(() => {
    const hasSelf =
      selfServerLibraryId !== null &&
      members.some((m) => m.libraryId === selfServerLibraryId);
    const combined = hasSelf
      ? members.map((m) =>
          m.libraryId === selfServerLibraryId
            ? (() => {
                // Keep server XP authoritative so a season reset is never masked by stale local XP.
                const nextXp = m.xp;
                const resolved = resolveBatchForXp(nextXp, effectiveThresholds);
                return {
                  ...m,
                  isSelf: true,
                  xp: nextXp,
                  batchId: resolved.id,
                  batchRoman: resolved.roman,
                  batchTitle: resolved.title,
                };
              })()
            : m,
        )
      : [...members, selfFallbackEntry];

    return sortEntriesForBoard(combined, boardMode);
  }, [members, selfServerLibraryId, selfFallbackEntry, effectiveThresholds, boardMode]);

  const selfEntry = rankedEntries.find((e) => e.isSelf) ?? selfFallbackEntry;
  const podiumEntries = rankedEntries.slice(0, 3);
  const followingTotal = useMemo(
    () => rankedEntries.filter((e) => e.isFollowing).length,
    [rankedEntries],
  );
  const filteredEntries = useMemo(() => {
    let base = rankedEntries;
    if (rosterScope === 'following') {
      base = base.filter((e) => e.isFollowing);
    }
    if (batchFilter !== 'all') {
      base = base.filter((e) => e.batchId === batchFilter);
    }
    return base;
  }, [rankedEntries, rosterScope, batchFilter]);

  const handleToggleFollow = useCallback(
    async (targetLibraryId: string) => {
      if (!selfServerLibraryId) {
        onNotify('Join the board first', 'Sync your Library ID to follow rivals.', 'amber');
        return;
      }
      setFollowBusyId(targetLibraryId);
      try {
        const res = await toggleFollowMember(targetLibraryId);
        if (!res.ok) {
          if (res.warning) {
            setFairPlayWarnings([res.warning]);
          } else {
            onNotify('Could not update rival', res.error, 'amber');
          }
          return;
        }
        setMembers((prev) =>
          prev.map((m) =>
            m.libraryId === targetLibraryId
              ? { ...m, isFollowing: res.following, followersCount: res.followersCount }
              : m,
          ),
        );
        setSelectedMember((prev) =>
          prev && prev.libraryId === targetLibraryId
            ? { ...prev, isFollowing: res.following, followersCount: res.followersCount }
            : prev,
        );
        setCompareState((prev) =>
          prev.rival && prev.rival.libraryId === targetLibraryId
            ? {
                ...prev,
                rival: {
                  ...prev.rival,
                  isFollowing: res.following,
                  followersCount: res.followersCount,
                },
              }
            : prev,
        );
        onNotify(
          res.following ? 'Added to Rivals' : 'Removed from Rivals',
          res.following ? 'Track and compare progress anytime.' : 'Removed from your Following list.',
          'emerald',
        );
      } finally {
        setFollowBusyId(null);
      }
    },
    [selfServerLibraryId, onNotify],
  );

  const handleOpenCompare = useCallback(
    async (targetLibraryId: string) => {
      if (!selfServerLibraryId) {
        onNotify('Join the board first', 'Sync your Library ID to compare stats.', 'amber');
        return;
      }
      setCompareState({ self: null, rival: null, comparison: null, loading: true, error: null });
      const res = await fetchCompareMembers(targetLibraryId);
      if (!res.ok) {
        setCompareState({
          self: null,
          rival: null,
          comparison: null,
          loading: false,
          error: res.error,
        });
        return;
      }
      setCompareState({
        self: res.self,
        rival: res.rival,
        comparison: res.comparison,
        loading: false,
        error: null,
      });
    },
    [selfServerLibraryId, onNotify],
  );

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(libraryId);
      setCopiedId(true);
      onNotify('Library ID copied', libraryId, 'emerald');
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      onNotify('Library ID', libraryId, 'indigo');
    }
  };

  const openEditModal = () => {
    setEditName(profile.name || '');
    setEditBio(profile.bio || '');
    setEditGoal(profile.mainGoal || '');
    setEditAccent(profile.avatarAccent || 'emerald');
    setEditAvatar(saturnAvatar);
    setEditCaption(profile.winningMomentCaption || '');
    setEditImage(
      profile.winningMomentImage && isSafeWinningImageDataUrl(profile.winningMomentImage)
        ? profile.winningMomentImage
        : null,
    );
    setEditPin('');
    setEditError('');
    setEditOpen(true);
  };

  const handleSyncToServer = async () => {
    const cleanName = sanitizeDisplayName(profile.name || '');
    if (!isValidDisplayName(cleanName)) {
      openEditModal();
      setEditError('Choose a unique name (2–28 characters) before publishing to the leaderboard.');
      return;
    }
    setSyncing(true);
    try {
      const basePayload = {
        name: cleanName,
        bio: profile.bio || '',
        mainGoal: profile.mainGoal || '',
        avatarAccent: profile.avatarAccent || 'emerald',
        saturnAvatar,
        xp: score.totalXp,
        tasksCompleted,
        focusMinutes,
        activeStreak,
        winningMomentCaption: profile.winningMomentCaption || '',
        winningMomentImage:
          profile.winningMomentImage && isSafeWinningImageDataUrl(profile.winningMomentImage)
            ? profile.winningMomentImage
            : null,
      };
      if (selfServerLibraryId) {
        const res = await updateLeaderboardProfile(basePayload);
        if (!res.ok) {
          if (res.status === 401) {
            const reg = await registerLeaderboardMember({
              name: cleanName,
              libraryId,
              bio: basePayload.bio,
              mainGoal: basePayload.mainGoal,
              avatarAccent: basePayload.avatarAccent,
              saturnAvatar,
            });
            if (reg.ok) {
              const upd = await updateLeaderboardProfile(basePayload);
              if (upd.ok && upd.warnings && upd.warnings.length > 0) {
                setFairPlayWarnings(upd.warnings);
              }
              onNotify('Profile synced!', `Ranked #${reg.member.rank} · ${score.batch.title}`, 'emerald');
              await loadBoard();
              return;
            }
            onNotify('Could not sync', reg.error, 'amber');
            return;
          }
          onNotify(res.offline ? 'Offline mode' : 'Sync paused', res.error, res.offline ? 'indigo' : 'amber');
          return;
        }
        if (res.warnings && res.warnings.length > 0) {
          setFairPlayWarnings(res.warnings);
        }
        onNotify('Score synced!', `Rank #${res.member.rank} · ${res.member.xp.toLocaleString()} XP`, 'emerald');
        await loadBoard();
      } else {
        const reg = await registerLeaderboardMember({
          name: cleanName,
          libraryId,
          bio: basePayload.bio,
          mainGoal: basePayload.mainGoal,
          avatarAccent: basePayload.avatarAccent,
          saturnAvatar,
        });
        if (!reg.ok) {
          onNotify(reg.offline ? 'Saved offline' : 'Name issue', reg.error, reg.offline ? 'indigo' : 'amber');
          return;
        }
        if (reg.member.libraryId !== libraryId) {
          onUpdateProfile({ libraryId: reg.member.libraryId });
        }
        const upd = await updateLeaderboardProfile(basePayload);
        onNotify(
          'Joined Hall of Orbits!',
          `ID ${reg.member.libraryId} · Rank #${upd.ok ? upd.member.rank : reg.member.rank}`,
          'emerald',
        );
        await loadBoard();
      }
    } finally {
      setSyncing(false);
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditError('');
    setUploadingPhoto(true);
    try {
      const compressed = await compressWinningMomentImage(file);
      setEditImage(compressed);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Could not process that image.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveCustomProfile = async (e: FormEvent) => {
    e.preventDefault();
    setEditError('');
    const cleanedName = sanitizeDisplayName(editName);
    if (!isValidDisplayName(cleanedName)) {
      setEditError('Name must be between 2 and 28 characters.');
      return;
    }

    // Local offline uniqueness check
    const localList =
      typeof window !== 'undefined' ? loadOfflineIdentities(window.localStorage) : [];
    const localAvail = checkLocalNameAvailability(localList, cleanedName, libraryId);
    if (!localAvail.available) {
      setEditError(`"${cleanedName}" is already registered on this device (${localAvail.existingId}).`);
      return;
    }

    setSavingEdit(true);
    try {
      // Soft server uniqueness check
      const serverAvail = await checkServerNameAvailability(cleanedName, selfServerLibraryId ?? libraryId);
      if (serverAvail.checkedOnline && !serverAvail.available) {
        setEditError(`"${cleanedName}" is already taken on the leaderboard. Choose a unique name.`);
        return;
      }

      const patch: Partial<UserProfile> = {
        libraryId,
        name: cleanedName,
        bio: editBio.trim().slice(0, 180),
        mainGoal: editGoal.trim().slice(0, 120),
        avatarAccent: editAccent,
        winningMomentCaption: editCaption.trim().slice(0, 120),
        winningMomentImage: editImage || undefined,
      };

      const trimmedPin = editPin.trim();
      if (trimmedPin.length > 0) {
        if (trimmedPin.length < 4) {
          setEditError('Offline PIN must be at least 4 characters (or leave empty to keep current).');
          return;
        }
        const salt = generatePinSalt();
        patch.pinSalt = salt;
        patch.pinHash = await hashOfflinePin(trimmedPin, salt);
      }

      onUpdateProfile(patch);
      onSelectSaturnAvatar(editAvatar);

      // Sync to server if online
      if (typeof navigator === 'undefined' || navigator.onLine) {
        const reg = selfServerLibraryId
          ? await updateLeaderboardProfile({
              name: cleanedName,
              bio: patch.bio,
              mainGoal: patch.mainGoal,
              avatarAccent: editAccent,
              saturnAvatar: editAvatar,
              xp: score.totalXp,
              tasksCompleted,
              focusMinutes,
              activeStreak,
              winningMomentCaption: patch.winningMomentCaption,
              winningMomentImage: editImage,
            })
          : await registerLeaderboardMember({
              name: cleanedName,
              libraryId,
              bio: patch.bio,
              mainGoal: patch.mainGoal,
              avatarAccent: editAccent,
              saturnAvatar: editAvatar,
            }).then(async (r) => {
              if (!r.ok) return r;
              return updateLeaderboardProfile({
                xp: score.totalXp,
                tasksCompleted,
                focusMinutes,
                activeStreak,
                winningMomentCaption: patch.winningMomentCaption,
                winningMomentImage: editImage,
              });
            });
        if (reg.ok) {
          if ('warnings' in reg && reg.warnings && reg.warnings.length > 0) {
            setFairPlayWarnings(reg.warnings);
          }
          await loadBoard();
          onNotify('Profile updated & synced', `Ranked #${reg.member.rank} · ${reg.member.batchTitle}`, 'emerald');
        } else if (!reg.offline && ('code' in reg && reg.code === 'NAME_TAKEN')) {
          setEditError(reg.error);
          return;
        } else {
          onNotify('Saved locally', reg.error, 'indigo');
        }
      } else {
        onNotify('Saved offline', 'Your profile & winning moment will sync when online.', 'indigo');
      }
      setEditOpen(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSwitchIdentitySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSwitchError('');
    const q = switchQuery.trim();
    if (!q) {
      setSwitchError('Enter a unique name or Library ID.');
      return;
    }
    const normalized = normalizeUniqueName(q);
    const upper = q.toUpperCase();
    const list =
      typeof window !== 'undefined' ? loadOfflineIdentities(window.localStorage) : offlineRecords;
    const match = list.find(
      (r) => r.canonicalName === normalized || r.libraryId.toUpperCase() === upper,
    );
    if (!match) {
      setSwitchError('No offline profile matched that name or Library ID on this device.');
      return;
    }
    if (match.pinHash && match.pinSalt) {
      const hash = await hashOfflinePin(switchPin, match.pinSalt);
      if (hash !== match.pinHash) {
        setSwitchError('Incorrect offline PIN.');
        return;
      }
    }
    onOfflineLogin(match);
    setSwitchOpen(false);
    setSwitchPin('');
    setSwitchQuery('');
  };

  return (
    <div data-testid="leaderboard-view" className="flex flex-col gap-5 pb-4">
      {/* Universes transition note — Ranks stay active until Phase 5 launches Universes */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#BFAD85]/45 dark:border-[#D9B568]/20 bg-[#F4EFE4] dark:bg-[#161920] px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            Universes &amp; Constellation Ranks
          </p>
          <p className="text-[11.5px] text-[#5E5144] dark:text-[#A99F92]">
            The old Feed and Saved section have been removed. Universes (communities) arrive in a future update — live rankings stay active here.
          </p>
        </div>
        <button
          type="button"
          data-testid="ranks-open-own-profile-btn"
          onClick={() => setEditOpen(true)}
          className="text-[12.5px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline cursor-pointer whitespace-nowrap"
        >
          Edit Card
        </button>
      </div>

      {/* COSMIC SATURN SPACE STAGE */}
      <section className="saturn-space-stage text-[#F8F3E8] p-5 sm:p-7 lg:p-8">
        {/* Twinkling Pure-CSS Starfield */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {SPACE_STARS.map((star, idx) => (
            <span
              key={idx}
              className="saturn-space-star absolute rounded-full bg-[#FFF7DF]"
              style={{
                top: star.top,
                left: star.left,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: star.delay,
              }}
            />
          ))}

          {/* Giant Sweeping Saturn Orbital Ring SVG */}
          <svg
            viewBox="0 0 1200 420"
            className="orbit-ring-drift absolute left-1/2 top-[34%] w-[135%] max-w-[1400px] h-auto opacity-30"
            fill="none"
          >
            <ellipse
              cx="600"
              cy="210"
              rx="520"
              ry="105"
              stroke="url(#stageRingGrad)"
              strokeWidth="18"
            />
            <ellipse
              cx="600"
              cy="210"
              rx="455"
              ry="84"
              stroke="rgba(255,244,206,0.4)"
              strokeWidth="2"
              strokeDasharray="10 14"
            />
            <defs>
              <linearGradient id="stageRingGrad" x1="80" y1="210" x2="1120" y2="210" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#6E52C4" stopOpacity="0.1" />
                <stop offset="30%" stopColor="#F5CE6B" stopOpacity="0.7" />
                <stop offset="55%" stopColor="#FFF0C4" stopOpacity="0.9" />
                <stop offset="80%" stopColor="#58C493" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#6E52C4" stopOpacity="0.1" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Stage Header */}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em] text-[#F5CE6B]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{stats?.season?.label || 'Constellation Ranks · Batches I–VII'}</span>
              </span>
              <span
                data-testid="season-countdown-badge"
                className="px-2 py-0.5 rounded-md bg-white/10 border border-white/20 text-[#EFE8DA] text-[10px] tracking-[0.1em]"
              >
                {seasonCountdown.label}
              </span>
              {effectiveThresholds.isScaled && (
                <span
                  data-testid="leaderboard-scaled-badge"
                  className="px-2 py-0.5 rounded-md bg-[#F5CE6B]/18 border border-[#F5CE6B]/35 text-[#FFE8A3] text-[10px] tracking-[0.12em]"
                >
                  Scaled {effectiveThresholds.scaleFactor}x
                </span>
              )}
              {!online && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-[#FCD38D] text-[10px]">
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                  Offline
                </span>
              )}
            </div>
            <h1 className="font-display text-[30px] sm:text-[38px] font-semibold leading-[1.06] tracking-tight text-white">
              Constellation <span className="italic text-[#F5CE6B] font-medium">Ranks</span>
            </h1>
            <p className="text-[13.5px] text-[#D7D2C6] max-w-xl">
              Fair, consistency-first standings: every account earns up to {xpFormula.dailyCapXp} XP/day in the append-only ledger. Monthly seasons reset ranks; Legacy Level never resets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="leaderboard-refresh-btn"
              onClick={() => void loadBoard()}
              disabled={loading}
              className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/18 text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              data-testid="leaderboard-sync-btn"
              onClick={() => void handleSyncToServer()}
              disabled={syncing}
              className="h-10 px-4 rounded-xl bg-[#F5CE6B] hover:bg-[#FFD97D] text-[#171206] text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-[0_10px_24px_-10px_rgba(245,206,107,0.75)]"
            >
              {syncing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trophy className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{selfServerLibraryId ? 'Sync Score' : 'Join Board'}</span>
            </button>
          </div>
        </div>

        {/* TOP 3 PODIUM (Number 1 Crowned!) */}
        {podiumEntries.length > 0 && (
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4 items-end pt-8 pb-2">
            {/* Render #2, #1 (elevated center), #3 on desktop */}
            {[
              podiumEntries[1] ?? null,
              podiumEntries[0] ?? null,
              podiumEntries[2] ?? null,
            ].map((entry, slotIdx) => {
              if (!entry) {
                return (
                  <div
                    key={`empty-slot-${slotIdx}`}
                    className={`hidden md:flex saturn-glass-card rounded-2xl p-5 flex-col items-center justify-center text-center min-h-[168px] border-dashed opacity-55 ${
                      slotIdx === 1 ? 'md:order-2' : slotIdx === 0 ? 'md:order-1' : 'md:order-3'
                    }`}
                  >
                    <Trophy className="w-6 h-6 text-white/35 mb-2" aria-hidden="true" />
                    <p className="text-[12.5px] font-medium text-white/65">
                      Open Podium Seat #{slotIdx === 0 ? '2' : slotIdx === 1 ? '1' : '3'}
                    </p>
                    <p className="text-[11px] text-white/45 mt-0.5">Sync your score to claim it</p>
                  </div>
                );
              }
              const isChamp = entry.rank === 1;
              const batch = resolveBatchForXp(entry.xp, effectiveThresholds);
              return (
                <button
                  key={entry.libraryId}
                  type="button"
                  data-testid={isChamp ? 'podium-champion-card' : `podium-rank-${entry.rank}`}
                  onClick={() => setSelectedMember(entry)}
                  className={`relative podium-rise-in text-left w-full rounded-3xl p-5 flex flex-col items-center text-center cursor-pointer transition-transform hover:-translate-y-1 ${
                    isChamp
                      ? 'saturn-glass-card-champion order-first md:order-2 md:pb-7 md:pt-8 overflow-visible'
                      : slotIdx === 0
                        ? 'saturn-glass-card md:order-1'
                        : 'saturn-glass-card md:order-3'
                  }`}
                  style={{ animationDelay: `${isChamp ? 0 : slotIdx === 0 ? 100 : 180}ms` }}
                >
                  {isChamp && (
                    <>
                      <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
                        <div className="champion-shimmer-sweep" />
                      </div>
                      <div className="saturn-crown-float absolute -top-9 left-1/2 z-20 w-14 h-10 pointer-events-none">
                        <CrownBadge className="w-full h-full" />
                      </div>
                    </>
                  )}

                  <span
                    className={`font-mono text-[11px] font-bold uppercase tracking-[0.16em] px-2.5 py-0.5 rounded-full mb-2.5 ${
                      isChamp
                        ? 'bg-[#F5CE6B] text-[#1D1504]'
                        : entry.rank === 2
                          ? 'bg-[#DDE4EC]/20 text-[#E6EEF6] border border-[#DDE4EC]/35'
                          : 'bg-[#E08B67]/22 text-[#FFCEB8] border border-[#E08B67]/35'
                    }`}
                  >
                    #{entry.rank} {isChamp ? '· Crowned' : ''}
                  </span>

                  <div className="relative mb-2">
                    <SaturnAvatar
                      size={isChamp ? 'lg' : 'md'}
                      avatarVariant={entry.saturnAvatar}
                      ambientGlow={isChamp}
                      orbitMoon={isChamp}
                      liteEffects={liteEffects}
                    />
                  </div>

                  <p className="font-display text-[20px] sm:text-[22px] font-semibold text-white leading-tight truncate max-w-full">
                    {entry.name}
                    {entry.isSelf ? ' (You)' : ''}
                  </p>
                  <p className="font-mono text-[10.5px] text-white/65 tracking-wider mt-0.5">
                    {entry.libraryId}
                  </p>

                  <span
                    className={`mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${batch.ringClass}`}
                    style={{ backgroundColor: batch.glowRgba.replace(/0\.\d+\)$/, '0.16)') }}
                  >
                    {batch.batchNumber ? `Batch ${batch.roman} · ${batch.title}` : batch.title}
                  </span>

                  <p className="mt-3 font-mono text-[22px] font-bold text-[#FFE7A3] leading-none tabular-nums">
                    {getBoardMetricXp(entry, boardMode).toLocaleString()}
                    <span className="text-[11px] text-white/65 font-semibold ml-1">
                      {boardMode === 'weekly' ? '7d XP' : boardMode === 'legacy' ? 'Legacy XP' : 'XP'}
                    </span>
                  </p>
                  {boardMode === 'legacy' && (
                    <p className="mt-1 font-mono text-[10.5px] text-[#D9BEFF]">
                      Lv.{entry.legacyLevel ?? computeLegacyLevel(entry.allTimeXp ?? entry.xp).level}
                    </p>
                  )}

                  {entry.winningMomentImage && isSafeWinningImageDataUrl(entry.winningMomentImage) && (
                    <div className="mt-3 w-full h-16 rounded-xl overflow-hidden border border-white/15">
                      <img
                        src={entry.winningMomentImage}
                        alt={entry.winningMomentCaption || `${entry.name}'s winning moment`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* YOUR IDENTITY, LIBRARY ID & SCORE BREAKDOWN CARD */}
        <div className="relative z-10 mt-6 saturn-glass-card rounded-2xl p-4 sm:p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="shrink-0">
                <SaturnAvatar
                  size="md"
                  avatarVariant={saturnAvatar}
                  ambientGlow
                  liteEffects={liteEffects}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-[19px] font-semibold text-white truncate">
                    {profile.name?.trim() || 'Name not set'}
                  </span>
                  <button
                    type="button"
                    data-testid="copy-library-id-btn"
                    onClick={() => void handleCopyId()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/18 border border-[#F5CE6B]/35 font-mono text-[11px] font-semibold text-[#F5CE6B] cursor-pointer"
                    title="Copy your unique Library ID"
                  >
                    <span>{libraryId}</span>
                    {copiedId ? (
                      <Check className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${selfBatch.ringClass}`}
                  >
                    {selfBatch.batchNumber
                      ? `Batch ${selfBatch.roman} · ${selfBatch.title}`
                      : 'Learner'}
                  </span>
                </div>

                {/* Progress Bar to Next Batch */}
                <div className="mt-2 max-w-md">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono text-[#D7D2C6] mb-1">
                    <span>
                      Rank #{selfEntry.rank} · {selfAuthoritativeSeasonXp.toLocaleString()} Season XP
                    </span>
                    <span>
                      {selfNextProgress.next
                        ? `${selfNextProgress.remainingXp.toLocaleString()} XP to ${selfNextProgress.next.title}`
                        : 'Top Batch Achieved'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-white/12 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${selfNextProgress.progressPct}%`,
                        background: 'linear-gradient(90deg, #5AD190 0%, #F5CE6B 100%)',
                      }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-white/70">
                    <span data-testid="legacy-level-label">
                      Legacy Lv.{selfLegacyLevel.level} ({selfLegacyLevel.title}) · {selfAuthoritativeLegacyXp.toLocaleString()} all-time XP
                    </span>
                    <span>
                      {selfLegacyLevel.remainingXp.toLocaleString()} XP to Lv.{selfLegacyLevel.level + 1}
                    </span>
                  </div>
                  <div className="h-1.5 mt-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${selfLegacyLevel.progressPct}%`,
                        background: 'linear-gradient(90deg, #B695F5 0%, #63CBE3 100%)',
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="edit-leaderboard-profile-btn"
                onClick={openEditModal}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/14 hover:bg-white/22 border border-white/22 text-[12.5px] font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit Profile &amp; Photo</span>
              </button>
            </div>
          </div>

          {/* Daily 160 XP Cap Meter */}
          <div className="mt-4 pt-3.5 border-t border-white/12 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] font-mono">
              <span className="text-[#FFE7A3] font-semibold" data-testid="daily-xp-cap-label">
                {selfXpSummary
                  ? `Today's Ledger: ${selfXpSummary.todayXp} / ${selfXpSummary.dailyCap} XP`
                  : `Daily Ledger Cap: ${xpFormula.dailyCapXp} XP/day`}
              </span>
              <span className="text-white/65">
                {selfXpSummary
                  ? selfXpSummary.remainingToday > 0
                    ? `${selfXpSummary.remainingToday} XP remaining today (UTC)`
                    : 'Daily cap reached — streak & Legacy resume tomorrow'
                  : 'Sign in with your Library ID to track verified daily XP'}
              </span>
            </div>
            {selfXpSummary && (
              <div className="h-2 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${dailyCapPct}%`,
                    background:
                      selfXpSummary.remainingToday === 0
                        ? 'linear-gradient(90deg, #F5CE6B 0%, #E08B67 100%)'
                        : 'linear-gradient(90deg, #60D192 0%, #63CBE3 100%)',
                  }}
                />
              </div>
            )}
          </div>

          {/* Verified Server-Authoritative XP Formula Pills */}
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11.5px]">
            <div className="rounded-xl bg-black/22 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider text-white/55">Task Done</span>
              <span className="font-mono font-bold text-[#7CE0A6]">+{xpFormula.taskCompletedXp} XP</span>
            </div>
            <div className="rounded-xl bg-black/22 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider text-white/55">Goal Done</span>
              <span className="font-mono font-bold text-[#F5CE6B]">+{xpFormula.goalCompletedXp} XP</span>
            </div>
            <div className="rounded-xl bg-black/22 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider text-white/55">Focus</span>
              <span className="font-mono font-bold text-[#9ED3FF]">+1 XP / {xpFormula.focusMinutesPerXp}m</span>
            </div>
            <div className="rounded-xl bg-black/22 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider text-white/55">Streak Day</span>
              <span className="font-mono font-bold text-[#FFBE9F]">+{xpFormula.streakDayXp} XP</span>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-black/22 px-3 py-2">
              <span className="block text-[10px] uppercase tracking-wider text-white/55">Daily Cap</span>
              <span className="font-mono font-bold text-[#D9BEFF]">{xpFormula.dailyCapXp} XP/day</span>
            </div>
          </div>

          {selfXpSummary && selfXpSummary.recentEvents.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-white/10">
              <button
                type="button"
                data-testid="recent-ledger-toggle"
                onClick={() => setLedgerEventsOpen((v) => !v)}
                className="w-full min-h-[36px] flex items-center justify-between text-[12px] font-semibold text-[#F5CE6B] cursor-pointer"
              >
                <span>Recent XP Ledger Entries ({selfXpSummary.recentEvents.length})</span>
                <span className="font-mono text-[11px] opacity-75">{ledgerEventsOpen ? 'Hide' : 'Show'}</span>
              </button>
              {ledgerEventsOpen && (
                <div className="mt-2 flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {selfXpSummary.recentEvents.slice(0, 10).map((ev) => (
                    <div
                      key={ev.eventId}
                      className="flex items-center justify-between gap-2 rounded-lg bg-black/20 px-3 py-1.5 text-[11.5px] font-mono"
                    >
                      <span className="text-white/80 truncate">
                        {ev.kind.replace(/_/g, ' ')} · {ev.dayIso}
                      </span>
                      <span className={ev.xpDelta >= 0 ? 'text-[#7CE0A6] font-bold shrink-0' : 'text-[#F08A7B] font-bold shrink-0'}>
                        {ev.xpDelta >= 0 ? `+${ev.xpDelta}` : ev.xpDelta} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* BATCHES I–VII + LEARNER HIERARCHY LADDER */}
      <section aria-label="Batch hierarchy" className="themed-card rounded-[24px] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight">
              Constellation Ranks (Batches I–VII)
            </h2>
            <p className="text-[12px] text-[#6E6050] dark:text-[#9A8F82]">
              Season XP sets your tier · Legacy Level never resets · {stats?.totalMembers ?? rankedEntries.length} total on the board
            </p>
          </div>
          {batchFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setBatchFilter('all')}
              className="text-[12px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline cursor-pointer"
            >
              Show all batches
            </button>
          )}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setBatchFilter('all')}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-[12px] font-semibold border cursor-pointer transition-colors ${
              batchFilter === 'all'
                ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#F5CE6B] dark:text-[#171206] dark:border-[#F5CE6B]'
                : 'bg-[#FAF6EE] dark:bg-[#1A1F29] text-[#4F4337] dark:text-[#C8BCAE] border-[#BFAD85]/45 dark:border-white/12'
            }`}
          >
            All ({rankedEntries.length})
          </button>
          {BATCH_TIERS.map((tier) => {
            const count = rankedEntries.filter((e) => e.batchId === tier.id).length;
            const active = batchFilter === tier.id;
            const dynamicMin = getMinXpForBatch(tier, effectiveThresholds);
            return (
              <button
                key={tier.id}
                type="button"
                data-testid={`batch-filter-${tier.id}`}
                onClick={() => setBatchFilter(tier.id)}
                className={`shrink-0 px-3 py-2 rounded-xl text-left border cursor-pointer transition-all flex flex-col min-w-[106px] ${
                  active
                    ? 'bg-[#14192B] text-white border-[#F5CE6B] shadow-sm'
                    : 'bg-[#FAF6EE] dark:bg-[#161B25] text-[#2B2219] dark:text-[#E8DFD1] border-[#BFAD85]/40 dark:border-white/10 hover:border-[#8E6747]/55'
                }`}
              >
                <span className="text-[11px] font-mono font-bold" style={{ color: active ? tier.accentHex : undefined }}>
                  {tier.batchNumber ? `Batch ${tier.roman}` : 'Starter'}
                </span>
                <span className="text-[12.5px] font-semibold leading-tight">{tier.title}</span>
                <span className="text-[10px] font-mono opacity-70 mt-0.5 tabular-nums">
                  {dynamicMin.toLocaleString()}+ XP · {count}
                </span>
              </button>
            );
          })}
        </div>

        {pastSeasons.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[#BFAD85]/35 dark:border-white/10">
            <button
              type="button"
              data-testid="past-seasons-toggle"
              onClick={() => setPastSeasonsOpen((v) => !v)}
              className="w-full flex items-center justify-between text-left text-[12.5px] font-semibold text-[#1D4A2E] dark:text-[#F5CE6B] cursor-pointer"
            >
              <span>Hall of Constellations — Past Seasons ({pastSeasons.length})</span>
              <span className="font-mono text-[11px] opacity-75">{pastSeasonsOpen ? 'Hide' : 'Show'}</span>
            </button>
            {pastSeasonsOpen && (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {pastSeasons.slice(0, 6).map((s) => (
                  <div
                    key={`season-${s.number}`}
                    className="rounded-xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/35 dark:border-white/10 p-3"
                  >
                    <p className="font-display text-[15px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      {s.label}
                    </p>
                    <p className="font-mono text-[10.5px] text-[#6E6050] dark:text-[#9A8F82] mb-2">
                      {s.totalMembers} explorers
                    </p>
                    <div className="flex flex-col gap-1 text-[12px]">
                      {s.champions.length === 0 ? (
                        <span className="text-[#7E6C59] dark:text-[#8E8477]">No champions recorded.</span>
                      ) : (
                        s.champions.map((c) => (
                          <div key={`${s.number}-${c.libraryId}`} className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-[#2B2219] dark:text-[#E8DFD1]">
                              #{c.rank} {c.name} <span className="font-mono text-[10.5px] opacity-65">({c.batchTitle})</span>
                            </span>
                            <span className="font-mono text-[11.5px] font-bold text-[#1D4A2E] dark:text-[#F5CE6B] tabular-nums shrink-0">
                              {c.xp.toLocaleString()} XP
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* RANKED GLASSMORPHIC PROFILE CARDS */}
      <section className="saturn-space-stage p-4 sm:p-6">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-[22px] font-semibold text-white">
              {rosterScope === 'following'
                ? 'Following & Rivals'
                : batchFilter === 'all'
                  ? 'All Explorers'
                  : BATCH_TIERS.find((b) => b.id === batchFilter)?.title ?? 'Filtered'}
            </h2>
            <div
              role="tablist"
              aria-label="Rank board mode"
              className="inline-flex p-0.5 rounded-xl bg-white/10 border border-white/15"
            >
              {(
                [
                  { id: 'season', label: 'Season' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'legacy', label: 'Legacy' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  data-testid={`board-mode-${tab.id}`}
                  aria-selected={boardMode === tab.id}
                  onClick={() => setBoardMode(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-[11.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    boardMode === tab.id
                      ? 'bg-[#60D192] text-[#0B1710]'
                      : 'text-white/75 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div
              role="tablist"
              aria-label="Leaderboard view filter"
              className="inline-flex p-0.5 rounded-xl bg-white/10 border border-white/15"
            >
              <button
                type="button"
                role="tab"
                data-testid="leaderboard-filter-all"
                aria-selected={rosterScope === 'all'}
                onClick={() => setRosterScope('all')}
                className={`min-h-[36px] px-3 rounded-lg text-[11.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  rosterScope === 'all'
                    ? 'bg-[#F5CE6B] text-[#171206]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                All
              </button>
              <button
                type="button"
                role="tab"
                data-testid="leaderboard-filter-following"
                aria-selected={rosterScope === 'following'}
                onClick={() => setRosterScope('following')}
                className={`min-h-[36px] px-3 rounded-lg text-[11.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors tabular-nums ${
                  rosterScope === 'following'
                    ? 'bg-[#F5CE6B] text-[#171206]'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                Following{followingTotal > 0 ? ` (${followingTotal})` : ''}
              </button>
            </div>
          </div>
          <span className="font-mono text-[11px] text-white/65 tabular-nums">
            {filteredEntries.length} {filteredEntries.length === 1 ? 'profile' : 'profiles'}
          </span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="relative z-10 saturn-glass-card rounded-2xl p-8 text-center">
            <p className="font-display text-[19px] text-white font-semibold">
              {rosterScope === 'following' ? 'No rivals followed yet' : 'No one in this batch yet'}
            </p>
            <p className="text-[13px] text-white/65 mt-1">
              {rosterScope === 'following'
                ? 'Switch to All and tap Follow on any explorer to track and compare progress.'
                : 'Keep ticking core tasks and focusing with Saturn to claim this tier first.'}
            </p>
          </div>
        ) : (
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredEntries.map((member) => {
              const isChamp = member.rank === 1;
              const batch = resolveBatchForXp(member.xp, effectiveThresholds);
              const isBusyFollow = followBusyId === member.libraryId;
              return (
                <article
                  key={member.libraryId}
                  data-testid="leaderboard-member-card"
                  className={`text-left rounded-2xl p-4 flex flex-col justify-between gap-3 h-full transition-transform hover:-translate-y-0.5 ${
                    isChamp ? 'saturn-glass-card-champion' : 'saturn-glass-card'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedMember(member)}
                    className="text-left flex flex-col gap-3 flex-1 cursor-pointer w-full"
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          {isChamp && (
                            <CrownBadge className="absolute -top-4 left-1/2 -translate-x-1/2 w-7 h-5 z-10" />
                          )}
                          <SaturnAvatar
                            size="sm"
                            avatarVariant={member.saturnAvatar}
                            ambientGlow={isChamp}
                            liteEffects={liteEffects}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-[17px] font-semibold text-white leading-tight truncate">
                            {member.name}
                            {member.isSelf && (
                              <span className="ml-1.5 text-[10px] font-mono uppercase text-[#7CE0A6]">
                                You
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[10.5px] text-white/60">
                            {member.libraryId}
                            {member.followsYou ? ' · Follows you' : ''}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 font-mono text-[12px] font-bold px-2 py-0.5 rounded-lg ${
                          isChamp
                            ? 'bg-[#F5CE6B] text-[#171206]'
                            : 'bg-white/12 text-white'
                        }`}
                      >
                        #{member.rank}
                      </span>
                    </div>

                    {member.winningMomentImage && isSafeWinningImageDataUrl(member.winningMomentImage) && (
                      <div className="relative h-28 w-full rounded-xl overflow-hidden border border-white/15">
                        <img
                          src={member.winningMomentImage}
                          alt={member.winningMomentCaption || `${member.name}'s winning moment`}
                          className="w-full h-full object-cover"
                        />
                        {member.winningMomentCaption && (
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-2.5 py-1.5">
                            <p className="text-[11px] text-white truncate">{member.winningMomentCaption}</p>
                          </div>
                        )}
                      </div>
                    )}

                    {!member.winningMomentImage && member.bio && (
                      <p className="text-[12px] text-[#DED8CA] line-clamp-2">{member.bio}</p>
                    )}

                    <div className="mt-auto flex items-center justify-between gap-2 pt-1 border-t border-white/12 w-full">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${batch.ringClass}`}>
                        {boardMode === 'legacy'
                          ? `Legacy Lv.${member.legacyLevel ?? computeLegacyLevel(member.allTimeXp ?? member.xp).level}`
                          : batch.batchNumber
                            ? `Batch ${batch.roman} · ${batch.title}`
                            : batch.title}
                      </span>
                      <span className="font-mono text-[14px] font-bold text-[#FFE7A3] tabular-nums">
                        {getBoardMetricXp(member, boardMode).toLocaleString()}{' '}
                        <span className="text-[10.5px] font-semibold text-white/65">
                          {boardMode === 'weekly' ? '7d XP' : 'XP'}
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-mono text-white/75 w-full">
                      <span className="inline-flex items-center gap-1 truncate">
                        <CheckCircle2 className="w-3 h-3 text-[#7CE0A6] shrink-0" aria-hidden="true" />
                        {member.tasksCompleted}
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        <Timer className="w-3 h-3 text-[#9ED3FF] shrink-0" aria-hidden="true" />
                        {member.focusMinutes}m
                      </span>
                      <span className="inline-flex items-center gap-1 truncate justify-end">
                        <Flame className="w-3 h-3 text-[#FFBE9F] shrink-0" aria-hidden="true" />
                        {member.activeStreak}d
                      </span>
                    </div>
                  </button>

                  {!member.isSelf && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 mt-auto">
                      <button
                        type="button"
                        disabled={isBusyFollow}
                        data-testid={`leaderboard-follow-${member.libraryId}`}
                        onClick={() => void handleToggleFollow(member.libraryId)}
                        className={`min-h-[34px] px-2.5 rounded-xl text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors ${
                          member.isFollowing
                            ? 'bg-[#7CE0A6]/18 text-[#9EF0C0] border border-[#7CE0A6]/35 hover:bg-[#7CE0A6]/26'
                            : 'bg-white/10 text-white border border-white/15 hover:bg-white/18'
                        }`}
                      >
                        {member.isFollowing ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Following</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Follow</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        data-testid={`leaderboard-compare-${member.libraryId}`}
                        onClick={() => void handleOpenCompare(member.libraryId)}
                        className="min-h-[34px] px-2.5 rounded-xl bg-white/8 hover:bg-white/16 border border-white/14 text-[11.5px] font-semibold text-[#F5CE6B] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                      >
                        <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Compare</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* MEMBER PROFILE SHOWCASE MODAL */}
      {selectedMember && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedMember.name} profile`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070A12]/80 backdrop-blur-sm"
          onClick={() => setSelectedMember(null)}
        >
          <div
            className={`w-full max-w-md rounded-3xl p-6 text-white relative max-h-[90dvh] overflow-y-auto ${
              selectedMember.rank === 1 ? 'saturn-glass-card-champion' : 'saturn-space-stage'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close profile card"
              onClick={() => setSelectedMember(null)}
              className="absolute top-4 right-4 w-8 h-8 rounded-xl bg-white/12 hover:bg-white/22 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>

            <div className="flex flex-col items-center text-center pt-2">
              {selectedMember.rank === 1 && (
                <CrownBadge className="w-12 h-8 mb-1 drop-shadow-[0_4px_12px_rgba(245,206,107,0.7)]" />
              )}
              <SaturnAvatar
                size="lg"
                avatarVariant={selectedMember.saturnAvatar}
                ambientGlow
                orbitMoon={selectedMember.rank === 1}
                liteEffects={liteEffects}
              />
              <h3 className="mt-2 font-display text-[26px] font-semibold leading-tight">
                {selectedMember.name}
              </h3>
              <p className="font-mono text-[11.5px] text-[#F5CE6B] tracking-wider mt-0.5">
                {selectedMember.libraryId} · Rank #{selectedMember.rank}
              </p>
              <span className={`mt-2 px-3 py-0.5 rounded-full text-[11.5px] font-semibold border ${resolveBatchForXp(selectedMember.xp, effectiveThresholds).ringClass}`}>
                {selectedMember.batchTitle === 'Learner'
                  ? 'Learner'
                  : `Batch ${selectedMember.batchRoman} · ${selectedMember.batchTitle}`}
              </span>
            </div>

            {selectedMember.winningMomentImage && isSafeWinningImageDataUrl(selectedMember.winningMomentImage) && (
              <div className="mt-4 rounded-2xl overflow-hidden border border-white/20 bg-black/30">
                <img
                  src={selectedMember.winningMomentImage}
                  alt={selectedMember.winningMomentCaption || 'Winning moment'}
                  className="w-full max-h-60 object-cover"
                />
                {selectedMember.winningMomentCaption && (
                  <p className="px-3 py-2 text-[12.5px] text-[#EFE9DB]">
                    {selectedMember.winningMomentCaption}
                  </p>
                )}
              </div>
            )}

            {(selectedMember.bio || selectedMember.mainGoal) && (
              <div className="mt-4 rounded-2xl bg-black/25 border border-white/12 p-3.5 text-[13px] flex flex-col gap-2">
                {selectedMember.mainGoal && (
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-white/55 block">Ambition</span>
                    <p className="text-white font-medium">{selectedMember.mainGoal}</p>
                  </div>
                )}
                {selectedMember.bio && (
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-wider text-white/55 block">Bio</span>
                    <p className="text-[#DDD7C9]">{selectedMember.bio}</p>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-black/25 py-2.5 px-1">
                <span className="block font-mono text-[15px] font-bold text-[#FFE7A3]">
                  {selectedMember.xp.toLocaleString()}
                </span>
                <span className="text-[10px] text-white/60">XP</span>
              </div>
              <div className="rounded-xl bg-black/25 py-2.5 px-1">
                <span className="block font-mono text-[15px] font-bold text-[#7CE0A6]">
                  {selectedMember.tasksCompleted}
                </span>
                <span className="text-[10px] text-white/60">Tasks</span>
              </div>
              <div className="rounded-xl bg-black/25 py-2.5 px-1">
                <span className="block font-mono text-[15px] font-bold text-[#9ED3FF]">
                  {selectedMember.focusMinutes}m
                </span>
                <span className="text-[10px] text-white/60">Focus</span>
              </div>
              <div className="rounded-xl bg-black/25 py-2.5 px-1">
                <span className="block font-mono text-[15px] font-bold text-[#FFBE9F]">
                  {selectedMember.activeStreak}d
                </span>
                <span className="text-[10px] text-white/60">Streak</span>
              </div>
            </div>

            {!selectedMember.isSelf && (
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={followBusyId === selectedMember.libraryId}
                  onClick={() => void handleToggleFollow(selectedMember.libraryId)}
                  className={`min-h-[40px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                    selectedMember.isFollowing
                      ? 'bg-[#7CE0A6]/18 text-[#9EF0C0] border border-[#7CE0A6]/35'
                      : 'bg-white/14 text-white border border-white/20 hover:bg-white/22'
                  }`}
                >
                  {selectedMember.isFollowing ? (
                    <>
                      <UserCheck className="w-4 h-4" aria-hidden="true" />
                      <span>Following</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" aria-hidden="true" />
                      <span>Follow Rival</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedMember.libraryId;
                    setSelectedMember(null);
                    void handleOpenCompare(id);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-[#F5CE6B] hover:bg-[#FFD97D] text-[#171206] text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Scale className="w-4 h-4" aria-hidden="true" />
                  <span>Compare Stats</span>
                </button>
              </div>
            )}

          </div>
        </div>,
        document.body
      )}

      {/* EDIT CUSTOM PROFILE & WINNING MOMENT MODAL */}
      {editOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customize leaderboard profile"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070A12]/80 backdrop-blur-sm"
          onClick={() => setEditOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveCustomProfile(e)}
            className="w-full max-w-lg rounded-3xl bg-[#FFFDF8] dark:bg-[#131824] border border-[#8E6747]/25 dark:border-[#D9B568]/30 p-5 sm:p-6 max-h-[90dvh] overflow-y-auto flex flex-col gap-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Customize Profile Card
                </h3>
                <p className="font-mono text-[11px] text-[#6E6050] dark:text-[#F5CE6B]">
                  ID: {libraryId}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditOpen(false)}
                className="w-8 h-8 rounded-xl bg-[#EFE8DA] dark:bg-[#222836] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                Unique Name
              </label>
              <input
                type="text"
                maxLength={28}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder="Your unique name"
                className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                  Ambition
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={editGoal}
                  onChange={(e) => setEditGoal(e.target.value)}
                  placeholder="e.g. Crack my exams"
                  className="themed-input w-full min-h-[40px] px-3 rounded-xl text-[13.5px]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                  Offline Lock PIN (optional)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={16}
                  value={editPin}
                  onChange={(e) => setEditPin(e.target.value)}
                  placeholder="4+ digits to lock locally"
                  className="themed-input w-full min-h-[40px] px-3 rounded-xl text-[13.5px]"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                Bio / Motto
              </label>
              <textarea
                rows={2}
                maxLength={180}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="Share a short line about your journey..."
                className="themed-input w-full px-3 py-2 rounded-xl text-[13.5px] resize-none"
              />
            </div>

            {/* Saturn Avatar & Accent */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                  Saturn Avatar
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditAvatar(opt.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer ${
                        editAvatar === opt.id
                          ? 'bg-[#1D4A2E] text-white border-[#1D4A2E] dark:bg-[#F5CE6B] dark:text-[#171206] dark:border-[#F5CE6B]'
                          : 'bg-[#FAF6EE] dark:bg-[#1C2230] text-[#4F4337] dark:text-[#C8BCAE] border-[#BFAD85]/40 dark:border-white/12'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#3E3328] dark:text-[#DDD2C1]">
                  Badge Color
                </span>
                <div className="flex items-center gap-2 pt-1">
                  {ACCENT_OPTIONS.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      aria-label={acc.label}
                      onClick={() => setEditAccent(acc.id)}
                      className={`w-7 h-7 rounded-full cursor-pointer ${acc.swatch} ${
                        editAccent === acc.id
                          ? 'ring-2 ring-offset-2 ring-[#1D4A2E] dark:ring-[#F5CE6B] dark:ring-offset-[#131824]'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Winning Moment Photo Upload */}
            <div className="flex flex-col gap-2 rounded-2xl bg-[#F5EFE3] dark:bg-[#1A202E] p-3.5 border border-[#BFAD85]/35 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4 text-[#1D4A2E] dark:text-[#F5CE6B]" aria-hidden="true" />
                  Winning Moment Photo
                </span>
                <span className="text-[10.5px] font-mono text-[#6E6050] dark:text-[#9A8F82]">
                  JPG / PNG / WebP
                </span>
              </div>

              {editImage ? (
                <div className="relative rounded-xl overflow-hidden border border-black/10 dark:border-white/15">
                  <img src={editImage} alt="Winning moment preview" className="w-full h-36 object-cover" />
                  <button
                    type="button"
                    onClick={() => setEditImage(null)}
                    aria-label="Remove photo"
                    className="absolute top-2 right-2 w-8 h-8 rounded-lg bg-black/70 text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  className="h-24 rounded-xl border border-dashed border-[#8E6747]/45 dark:border-[#D9B568]/35 flex flex-col items-center justify-center gap-1 text-[12px] font-semibold text-[#5C4939] dark:text-[#C8BCAE] cursor-pointer hover:bg-black/4 dark:hover:bg-white/4"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera className="w-5 h-5" aria-hidden="true" />
                  )}
                  <span>{uploadingPhoto ? 'Compressing...' : 'Attach your winning moment photo'}</span>
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handlePhotoChange(e)}
                className="hidden"
              />

              <input
                type="text"
                maxLength={120}
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                placeholder="Caption your win (e.g. Finished 30-day streak!)"
                className="themed-input w-full min-h-[38px] px-3 rounded-xl text-[13px]"
              />
            </div>

            {editError && (
              <p className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/30 px-3 py-2 text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
                {editError}
              </p>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#6E6050] dark:text-[#9A8F82]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
                Hashed PIN &amp; safe image checks
              </span>
              <button
                type="submit"
                disabled={savingEdit}
                className="library-dark-btn min-h-[42px] px-5 rounded-xl text-[13.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingEdit && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Save &amp; Sync</span>
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* OFFLINE LOGON / SWITCH IDENTITY MODAL */}
      {switchOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Offline sign-in and switch identity"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070A12]/80 backdrop-blur-sm"
          onClick={() => setSwitchOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSwitchIdentitySubmit(e)}
            className="w-full max-w-md rounded-3xl bg-[#FFFDF8] dark:bg-[#131824] border border-[#8E6747]/25 dark:border-[#D9B568]/30 p-5 sm:p-6 flex flex-col gap-3.5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5">
                  <UserCheck className="w-5 h-5 text-[#1D4A2E] dark:text-[#F5CE6B]" aria-hidden="true" />
                  Offline Identity Logon
                </h3>
                <p className="text-[12px] text-[#6E6050] dark:text-[#9A8F82] mt-0.5">
                  Switch between profiles saved on this device even with no internet.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSwitchOpen(false)}
                className="w-8 h-8 rounded-xl bg-[#EFE8DA] dark:bg-[#222836] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {offlineRecords.length > 0 && (
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {offlineRecords.map((rec) => (
                  <button
                    key={rec.libraryId}
                    type="button"
                    onClick={() => {
                      setSwitchQuery(rec.libraryId);
                      setSwitchError('');
                    }}
                    className={`rounded-xl px-3 py-2 text-left border flex items-center justify-between gap-2 cursor-pointer ${
                      switchQuery.toUpperCase() === rec.libraryId.toUpperCase()
                        ? 'bg-[#E7F2EB] dark:bg-[#1E3328] border-[#1D4A2E]/45 dark:border-[#6EE09A]/40'
                        : 'bg-[#FAF6EE] dark:bg-[#1A202E] border-[#BFAD85]/35 dark:border-white/10'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold truncate">{rec.name}</p>
                      <p className="font-mono text-[10.5px] text-[#6E6050] dark:text-[#9A8F82]">{rec.libraryId}</p>
                    </div>
                    {rec.pinHash && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/8 dark:bg-white/10">
                        PIN
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            <input
              type="text"
              value={switchQuery}
              onChange={(e) => setSwitchQuery(e.target.value)}
              placeholder="Unique name or LIB-XXXX-XX"
              className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[13.5px]"
            />
            <input
              type="password"
              inputMode="numeric"
              value={switchPin}
              onChange={(e) => setSwitchPin(e.target.value)}
              placeholder="Offline PIN (if locked)"
              className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[13.5px]"
            />

            {switchError && (
              <p className="rounded-xl bg-[#FFF5F2] dark:bg-[#331B17] border border-[#A63A2B]/30 px-3 py-2 text-[12px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
                {switchError}
              </p>
            )}

            <button
              type="submit"
              className="library-dark-btn min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer"
            >
              Sign in Offline
            </button>
          </form>
        </div>,
        document.body
      )}

      {ceremony && (
        <div
          role="status"
          data-testid="ceremony-banner"
          className="mb-4 rounded-2xl bg-[#1D4A2E] dark:bg-[#241E12] border border-[#F5CE6B]/45 px-4 py-3.5 text-[#FAF6EE] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="font-display text-[17px] font-semibold text-[#FFE7A3]">
              {ceremony.title}
            </p>
            <p className="text-[12.5px] text-[#E8DFD1] mt-0.5">{ceremony.detail}</p>
          </div>
          <button
            type="button"
            onClick={dismissCeremony}
            className="min-h-[38px] px-3.5 rounded-xl bg-[#F5CE6B] text-[#17110A] text-[12px] font-bold cursor-pointer shrink-0"
          >
            Celebrate
          </button>
        </div>
      )}

      <div className="mt-5">
        <SeasonAtlasPanel
          pastSeasons={pastSeasons}
          currentSeasonNumber={currentSeasonNumber}
          myLibraryId={selfServerLibraryId}
          currentTasks={currentTasks}
          onBorrowBook={onBorrowBook}
          onNotify={onNotify}
        />
      </div>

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
        followPending={compareState.rival ? followBusyId === compareState.rival.libraryId : false}
        onToggleFollow={(id) => void handleToggleFollow(id)}
        onClose={() =>
          setCompareState({ self: null, rival: null, comparison: null, loading: false, error: null })
        }
      />

    </div>
  );
}
