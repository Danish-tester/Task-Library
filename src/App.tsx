import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AssistantPanel } from './components/AssistantPanel';
import { BlueprintPreviewSheet } from './components/BlueprintPreviewSheet';
import { CosmicMomentOverlay, CosmicShowcaseModal } from './components/CosmicMomentOverlay';
import { FocusView } from './components/FocusView';
import { FutureDateModal } from './components/FutureDateModal';
import { LeaderboardView } from './components/LeaderboardView';
import { GalaxiesHub } from './components/GalaxiesHub';
import { MemberCardSheet } from './components/MemberCardSheet';
import { OrbiterPanel } from './components/OrbiterPanel';
import { OverlaySheet } from './components/OverlaySheet';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  TesterAccessGate,
  hasAcceptedTesterNotice,
} from './components/TesterAccessGate';
import { PlannerBoard } from './components/PlannerBoard';
import { ProfileHub } from './components/ProfileHub';
import { QuickAddDrawer, type QuickAddTab } from './components/QuickAddDrawer';
import { ShelfEditorDrawer } from './components/ShelfEditorDrawer';
import { ShelvesView } from './components/ShelvesView';
import { TaskEditorDrawer } from './components/TaskEditorDrawer';
import { ToastBanner } from './components/ToastBanner';
import {
  WelcomeTutorial,
  clearOnboardingSeen,
  clearSavedTourStep,
  hasSeenOnboarding,
  loadSavedTourStep,
  markOnboardingSeen,
  saveTourStep,
  type AuthSuccessPayload,
  type TourStage,
} from './components/WelcomeTutorial';
import {
  computeStellarSnapshot,
  createApogeeMoment,
  createFirstGalaxyMoment,
  createFirstTaskMoment,
  createFocusMoment,
  createGuideMoment,
  createKeeperMoment,
  createPlanetMoment,
  detectNewPlanetUnlocks,
  loadCosmicMemory,
  saveCosmicMemory,
  seedMemoryFromSnapshot,
  sortMomentQueue,
  type CosmicGuideId,
  type CosmicMoment,
  type CosmicMomentsMemory,
} from './utils/stellarProgression';
import type { TaskFilterMode } from './utils/libraryHelpers';
import { useMotionPreferences } from './hooks/useMotionPreferences';
import {
  AccessRequiredError,
  fetchAccessStatus,
  fetchAssistantInsight,
  generateSmartPlan,
  logoutTesterSession,
  sendCompanionChat,
  setOnAccessRequired,
  type AccessStatusResponse,
} from './services/assistantApi';
import {
  buildTesterSnapshotPayload,
  syncTesterSnapshot,
} from './utils/telemetry';
import {
  computeLibraryScore,
  generateLibraryId,
  generatePinSalt,
  hashOfflinePin,
  loadActiveAccountId,
  loadOfflineIdentities,
  loadUserWorkspaceRaw,
  normalizeUniqueName,
  saveOfflineIdentities,
  saveUserWorkspaceRaw,
  setActiveAccountId,
  type OfflineIdentityRecord,
} from './utils/leaderboard';
import {
  changeServerPassword,
  logoutServerAccount,
} from './utils/leaderboardClient';
import {
  buildConflictFixBlueprint,
  buildLocalGoalBlueprint,
  buildTemplateBlueprint,
  createCustomTemplateFromDay,
  detectScheduleIssues,
  findDayTimeGaps,
  findNextAvailableGapStart,
  getStartOfWeekIso,
  sanitizeAiBlueprintResponse,
} from './utils/planner';
import {
  applyCompanionActions,
  parseLocalCompanionActions,
  sanitizeCompanionActions,
} from './utils/companionActions';
import type { RankSnapshotForSaturn } from './utils/rankAnalyst';
import {
  PINNED_ROUTINE_SHELF_ID,
  PINNED_TASK_PREFIX,
  applyBlueprintWithPlacement,
  buildCompanionContext,
  buildLocalCompanionReply,
  buildPersonalizedQuickCommands,
  computeTimetableConsistency,
  computeWeightedStatsScore,
  createPinnedGoal,
  loadHydratedState,
  needsFirstLaunchOnboarding,
  rolloverHydratedState,
  sortPinnedGoals,
  syncPinnedRoutineShelf,
  togglePinnedGoalDate,
  updatePinnedGoal,
} from './utils/timetable';
import {
  requestNotificationPermission,
  sendDesktopNotification,
} from './services/notificationService';
import {
  playAddSfx,
  playBlockedSfx,
  playCompleteSfx,
  playDeleteSfx,
  playFilterSfx,
  playFocusPauseSfx,
  playFocusStartSfx,
  playCosmicPulseSfx,
  playCosmicWarpSfx,
  playGoalPinSfx,
  playMessageReplySfx,
  playMessageSendSfx,
  playNavTabSfx,
  playPurrSfx,
  playSaturnChirpSfx,
  playSaturnDizzySfx,
  playSaturnFlipSfx,
  playSaturnHuffSfx,
  playSaturnShySfx,
  playSaturnStartledSfx,
  playSaturnTreatSfx,
  playSaturnWaveSfx,
  playSaturnYawnSfx,
  playScheduleAlert,
  playSheetCloseSfx,
  playSheetOpenSfx,
  playSoundPackPreview,
  playTapSfx,
  playThemeSwitchSfx,
  playTimerEndSfx,
  playToggleSfx,
  playUncheckSfx,
  playUndoSfx,
  setSfxMusicPlaying,
  setSfxPack,
  unlockSfxAudio,
} from './services/soundEffects';
import {
  speakWithSoftFemaleAi,
  stopSpeaking,
} from './services/speechService';
import type {
  AppTab,
  AvatarAccent,
  BestFocusTime,
  CompanionMessage,
  DarkGlowIntensity,
  FocusDurationMinutes,
  MusicTrackId,
  NotificationMode,
  PersistedAssistantState,
  PinnedGoal,
  PlanBlueprint,
  ProfileSubTab,
  RoutineTemplate,
  SaturnAvatarVariant,
  SaturnMemory,
  SaturnStyle,
  ShelfAccent,
  SoundPackId,
  TaskItem,
  TaskPhase,
  TaskRecurrence,
  TaskShelf,
  ThemeMode,
  TimetableViewMode,
  ToastNotice,
  UserProfile,
  VoicePreset,
  WorkSchedule,
} from './types/assistant';
import {
  buildEveningWrapUp,
  buildMorningNote,
  detectComebackPlan,
  extractMemoryUpdatesFromMessage,
  formatFiveMinuteReminder,
  mergeExtractedMemory,
  sanitizeSaturnMemory,
  shouldConfirmCompanionActions,
  type ComebackPlan,
} from './utils/saturnMemory';
import type { CompanionAction } from './utils/companionActions';
import {
  ROYALTY_FREE_LIBRARY,
  STORAGE_KEY,
  buildNextTaskText,
  computeStats,
  createShelf,
  createTask,
  findDueTaskAlerts,
  formatAlertTimingLabel,
  formatBriefDateLabel,
  formatDigitalClock,
  formatDisplayDate,
  getAdjacentMusicTrackId,
  getLocalDateIso,
  getMusicTrackById,
  getNextPendingTask,
  openOnlyShelf,
  parseBackupJson,
  removeShelfAndTasks,
  savePersistedState,
  sortTasksByTime,
  toggleTaskCompletion,
  type TaskMetaOptions,
} from './utils/schedule';
import type { SaturnMoment } from './components/SaturnAvatar';
import {
  deriveSaturnMood,
  reactionToDurationMs,
  type SaturnReaction,
} from './utils/saturnPet';

export default function App() {
  const [state, setState] = useState<PersistedAssistantState>(() => {
    if (typeof window === 'undefined') return loadHydratedState(null);
    const activeId = loadActiveAccountId(window.localStorage);
    if (activeId) {
      const rawWs = loadUserWorkspaceRaw(window.localStorage, activeId);
      if (rawWs) {
        try {
          const parsed = JSON.parse(rawWs) as PersistedAssistantState;
          if (parsed && Array.isArray(parsed.shelves) && Array.isArray(parsed.tasks)) {
            return parsed;
          }
        } catch {
          // Fall through to default hydrated loader
        }
      }
    }
    return loadHydratedState(window.localStorage);
  });
  const [now, setNow] = useState<Date>(() => new Date());
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isBusyVoice, setIsBusyVoice] = useState(false);
  const [isChatting, setIsChatting] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string>('Ready for today');
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [accessStatus, setAccessStatus] = useState<AccessStatusResponse | null>(null);
  const [accessGateOpen, setAccessGateOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('shelves');
  const [profileSubTab, setProfileSubTab] = useState<ProfileSubTab>('stats');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddTab, setQuickAddTab] = useState<QuickAddTab>('secondary');
  const [quickAddShelfId, setQuickAddShelfId] = useState<string | null>(null);
  const [quickAddDefaultPhase, setQuickAddDefaultPhase] = useState<TaskPhase>('days_1_30');
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [editingShelf, setEditingShelf] = useState<TaskShelf | null>(null);
  const [externalEditGoalId, setExternalEditGoalId] = useState<string | null>(null);
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [musicVolume, setMusicVolume] = useState<number>(0.5);
  const [blockedFutureDate, setBlockedFutureDate] = useState<{
    goalTitle: string;
    dateIso: string;
  } | null>(null);
  const [activeBlueprint, setActiveBlueprint] = useState<PlanBlueprint | null>(null);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<TaskFilterMode>('all');
  const [orbiterDrawerOpen, setOrbiterDrawerOpen] = useState(false);
  const [selectedOrbiterRivalId, setSelectedOrbiterRivalId] = useState<string | null>(null);
  const [saturnDrawerOpen, setSaturnDrawerOpen] = useState(false);
  const [memberCardId, setMemberCardId] = useState<string | null>(null);
  const cosmicMemoryRef = useRef<CosmicMomentsMemory | null>(null);
  if (cosmicMemoryRef.current === null) {
    cosmicMemoryRef.current = loadCosmicMemory();
  }
  const [cosmicQueue, setCosmicQueue] = useState<CosmicMoment[]>([]);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [observatoryPulseNonce, setObservatoryPulseNonce] = useState(0);
  const [galaxyComposerPrefill, setGalaxyComposerPrefill] = useState<{
    mode: 'story' | 'post';
    text: string;
  } | null>(null);
  const [preferredGalaxyTab, setPreferredGalaxyTab] = useState<{
    tab: 'feed' | 'discover' | 'ranks';
    nonce: number;
  } | null>(null);
  const [tourStage, setTourStage] = useState<TourStage>(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('autostart=1')) {
      return 'closed';
    }
    if (typeof window !== 'undefined' && loadActiveAccountId(window.localStorage)) {
      return loadSavedTourStep() !== null ? 'tour' : 'closed';
    }
    if (loadSavedTourStep() !== null) {
      return 'tour';
    }
    return !hasSeenOnboarding() && needsFirstLaunchOnboarding(state.userProfile)
      ? 'welcome'
      : 'closed';
  });
  const { isPageVisible } = useMotionPreferences();
  const liteEffects = Boolean(state.preferences.liteEffects);
  const themeMode: ThemeMode = state.preferences.themeMode ?? 'light';
  const darkGlowIntensity: DarkGlowIntensity = state.preferences.darkGlowIntensity ?? 'subtle';
  const saturnStyle: SaturnStyle = state.preferences.saturnStyle ?? 'buddy';
  const saturnAvatar: SaturnAvatarVariant = state.preferences.saturnAvatar ?? 'classic';
  const morningNoteEnabled = state.preferences.morningNoteEnabled !== false;
  const eveningNoteEnabled = state.preferences.eveningNoteEnabled !== false;
  const workSchedule = state.userProfile?.workSchedule ?? null;
  const notificationMode: NotificationMode = state.preferences.notificationMode ?? 'normal';
  const soundPack: SoundPackId = state.preferences.soundPack ?? 'wood';
  const customTemplates = state.customTemplates ?? [];
  const pinnedGoals = state.pinnedGoals ?? [];
  const companionMessages = state.companionMessages ?? [];
  const [saturnRankSnapshot, setSaturnRankSnapshot] = useState<RankSnapshotForSaturn | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    actions: CompanionAction[];
    replyText: string;
    reason: string;
    summaries: string[];
    liveNow: Date;
  } | null>(null);

  // Focus Timer state (persisted so active/paused countdowns survive reload/lock)
  const [focusSecondsLeft, setFocusSecondsLeft] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('library_focus_timer_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as { endMs?: number | null; secondsLeft?: number; running?: boolean };
        if (parsed.running && typeof parsed.endMs === 'number') {
          return Math.max(0, Math.ceil((parsed.endMs - Date.now()) / 1000));
        }
        if (typeof parsed.secondsLeft === 'number' && parsed.secondsLeft >= 0) {
          return parsed.secondsLeft;
        }
      }
    } catch {
      // Ignore storage errors
    }
    return state.preferences.focusMinutes * 60;
  });
  const [isFocusRunning, setIsFocusRunning] = useState<boolean>(() => {
    try {
      const raw = window.localStorage.getItem('library_focus_timer_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as { endMs?: number | null; running?: boolean };
        return Boolean(parsed.running && typeof parsed.endMs === 'number' && parsed.endMs > Date.now());
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });
  const [completedSessionMinutes, setCompletedSessionMinutes] = useState<number | null>(null);

  // Single persistent royalty-free music player state (continues seamlessly across tabs)
  const [isMusicPlaying, setIsMusicPlaying] = useState(false);
  const [isMusicBuffering, setIsMusicBuffering] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shouldAutoPlayMusicRef = useRef(false);
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);
  const insightTokenRef = useRef(0);
  const undoSnapshotRef = useRef<{
    shelves: TaskShelf[];
    tasks: TaskItem[];
    pinnedGoals: PinnedGoal[];
    weeklyReviewNotes?: Record<string, string>;
    userProfile?: UserProfile;
  } | null>(null);
  const generateGoalPlanRef = useRef<((goal: string, timeframeMinutes: number) => Promise<void>) | null>(null);
  const focusEndMsRef = useRef<number | null>(null);
  const quotaWarningShownRef = useRef(false);
  const tabScrollMapRef = useRef<Partial<Record<AppTab, number>>>({});
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const lastAddFingerprintRef = useRef<{ sig: string; at: number } | null>(null);
  const [saturnMoment, setSaturnMoment] = useState<SaturnMoment>('none');
  const [themeTransitioning, setThemeTransitioning] = useState(false);
  const saturnMomentTimerRef = useRef<number | null>(null);
  const themeVeilTimerRef = useRef<number | null>(null);
  const prevActiveDateRef = useRef<string>(state.activeDateIso);
  const latestStateRef = useRef<PersistedAssistantState>(state);
  latestStateRef.current = state;

  const triggerSaturnMoment = useCallback(
    (next: SaturnMoment, durationMs?: number) => {
      if (latestStateRef.current.preferences.liteEffects) return;
      if (saturnMomentTimerRef.current !== null) {
        window.clearTimeout(saturnMomentTimerRef.current);
      }
      setSaturnMoment(next);
      const ms = durationMs ?? (reactionToDurationMs(next) || 1500);
      saturnMomentTimerRef.current = window.setTimeout(() => {
        setSaturnMoment('none');
        saturnMomentTimerRef.current = null;
      }, ms);
    },
    [],
  );

  const ensureSaturnAccess = useCallback((): boolean => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return true; // Let offline fallbacks handle gracefully
    }
    if (accessStatus?.required && !accessStatus.authenticated) {
      setAccessGateOpen(true);
      return false;
    }
    if (accessStatus?.required && !hasAcceptedTesterNotice()) {
      setAccessGateOpen(true);
      return false;
    }
    return true;
  }, [accessStatus]);

  useEffect(() => {
    setOnAccessRequired(() => {
      setAccessStatus((prev) => (prev ? { ...prev, required: true, authenticated: false, label: null } : {
        required: true,
        authenticated: false,
        label: null,
        expiresAt: null,
        usage: null,
        limits: { perMinText: 5, perDayText: 30, perMinVoice: 3, perDayVoice: 10 },
      }));
      setAccessGateOpen(true);
    });
    void fetchAccessStatus().then((status) => {
      if (status) setAccessStatus(status);
    });
    return () => setOnAccessRequired(null);
  }, []);

  const isFocusRunningRef = useRef(false);
  isFocusRunningRef.current = isFocusRunning;

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    // Quiet Mode holds non-essential alerts until the active Focus session ends
    const quietActive =
      isFocusRunningRef.current &&
      Boolean(latestStateRef.current.preferences.quietModeDuringFocus);
    if (quietActive && notice.title !== 'Focus session complete' && !notice.actionLabel) {
      return;
    }
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({
      id: `toast-${Date.now()}`,
      ...notice,
    });
    const duration = notice.actionLabel ? 7500 : 5000;
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, duration);
  }, []);

  // Mandatory Beta Sync (disclosed transparently on the Welcome screen)
  const betaSyncConsent = true;

  const handleToggleBetaSync = useCallback(
    (_next: boolean) => {
      showToast({
        title: 'Beta sync is active',
        detail: 'Automatic sync stays enabled during beta while online.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  useEffect(() => {
    if (tourStage === 'welcome') return;
    const timer = window.setTimeout(() => {
      void syncTesterSnapshot(buildTesterSnapshotPayload(latestStateRef.current));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [
    tourStage,
    state.shelves,
    state.tasks,
    state.pinnedGoals,
    state.userProfile,
    state.todayFocusMinutes,
    state.companionMessages,
    state.activeDateIso,
    state.preferences.saturnStyle,
    state.preferences.saturnAvatar,
  ]);

  const handleAccessVerified = useCallback(
    (info: { label: string; expiresAt: string; betaSyncConsent: boolean }) => {
      setAccessGateOpen(false);
      setAccessStatus((prev) =>
        prev
          ? { ...prev, authenticated: true, label: info.label, expiresAt: info.expiresAt }
          : null,
      );
      void fetchAccessStatus().then((status) => {
        if (status) setAccessStatus(status);
      });
      void syncTesterSnapshot(buildTesterSnapshotPayload(latestStateRef.current));
      showToast({
        title: 'Saturn unlocked',
        detail: info.label ? `Welcome, ${info.label}.` : 'You are ready to chat with Saturn.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleLogoutTester = useCallback(() => {
    void logoutTesterSession().then(() => {
      setAccessStatus((prev) =>
        prev ? { ...prev, authenticated: false, label: null, expiresAt: null, usage: null } : prev,
      );
      showToast({
        title: 'Signed out',
        detail: 'Your local tasks, shelves, and timer remain saved.',
        tone: 'indigo',
      });
    });
  }, [showToast]);

  useEffect(() => {
    if (liteEffects) {
      setSaturnMoment('none');
      return;
    }
    try {
      const key = 'the_library_saturn_wave_date';
      const lastDate = window.localStorage.getItem(key);
      if (lastDate !== state.activeDateIso) {
        window.localStorage.setItem(key, state.activeDateIso);
        triggerSaturnMoment('yawn', 1400);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [liteEffects, state.activeDateIso, triggerSaturnMoment]);

  useEffect(() => {
    return () => {
      if (saturnMomentTimerRef.current !== null) window.clearTimeout(saturnMomentTimerRef.current);
      if (themeVeilTimerRef.current !== null) window.clearTimeout(themeVeilTimerRef.current);
    };
  }, []);

  const handleSaturnPurr = useCallback(() => {
    playPurrSfx(latestStateRef.current.preferences.soundEnabled);
  }, []);

  const handleSaturnReaction = useCallback(
    (reaction: SaturnReaction) => {
      const enabled = latestStateRef.current.preferences.soundEnabled;
      if (reaction === 'flip') {
        playSaturnFlipSfx(enabled);
      } else if (reaction === 'dizzy') {
        playSaturnDizzySfx(enabled);
      } else if (reaction === 'treat') {
        playSaturnTreatSfx(enabled);
      } else if (reaction === 'play') {
        playSaturnChirpSfx(enabled);
      } else if (reaction === 'stroke') {
        playSaturnShySfx(enabled);
      } else if (reaction === 'pout') {
        playSaturnHuffSfx(enabled);
      } else if (reaction === 'wave') {
        playSaturnWaveSfx(enabled);
      } else if (reaction === 'yawn') {
        playSaturnYawnSfx(enabled);
      } else if (reaction === 'startled') {
        playSaturnStartledSfx(enabled);
      } else if (reaction === 'tap') {
        playPurrSfx(enabled);
      }
      if (reaction !== 'none') {
        triggerSaturnMoment(reaction);
      }
    },
    [triggerSaturnMoment],
  );

  const handleSelectSaturnAvatar = useCallback(
    (avatar: SaturnAvatarVariant) => {
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          saturnAvatar: avatar,
        },
      }));
      playSaturnChirpSfx(latestStateRef.current.preferences.soundEnabled);
      triggerSaturnMoment('wave', 900);
    },
    [triggerSaturnMoment],
  );

  const handleSaturnSleepNotice = useCallback(() => {
    showToast({
      title: 'Saturn is sleeping',
      detail: 'Turn off Lite Effects in Profile to wake Saturn up.',
      tone: 'indigo',
    });
  }, [showToast]);

  // Unlock Web Audio SFX on the very first user tap (Android/iOS friendly)
  useEffect(() => {
    const unlock = () => {
      unlockSfxAudio();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // Duck SFX volume automatically while Kevin MacLeod music plays
  useEffect(() => {
    setSfxMusicPlaying(isMusicPlaying);
  }, [isMusicPlaying]);

  // Keep Web Audio SFX engine aligned with user's chosen sound pack
  useEffect(() => {
    setSfxPack(soundPack);
  }, [soundPack]);

  // Keep Classic Light / Dark Oak (Night Feel) classes and mobile status bar color synced
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    root.classList.toggle('glow-vivid', themeMode === 'dark' && darkGlowIntensity === 'vivid');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeMode === 'dark' ? '#0D1118' : '#FAF6EE');
    }
  }, [themeMode, darkGlowIntensity]);

  // Persist to localStorage + isolated per-user workspace whenever state changes
  useEffect(() => {
    const res = savePersistedState(window.localStorage, state);
    if (state.userProfile?.libraryId) {
      try {
        saveUserWorkspaceRaw(
          window.localStorage,
          state.userProfile.libraryId,
          JSON.stringify(state),
        );
      } catch {
        // Ignore quota error cleanly
      }
    }
    if (!res.ok && res.reason === 'quota' && !quotaWarningShownRef.current) {
      quotaWarningShownRef.current = true;
      showToast({
        title: 'Browser storage is full',
        detail: 'Export a JSON backup and clear old history days to free space.',
        tone: 'amber',
      });
    } else if (res.ok && quotaWarningShownRef.current) {
      quotaWarningShownRef.current = false;
    }
  }, [state, showToast]);

  // Flush latest stats to localStorage + isolated workspace if tab is backgrounded or closed
  useEffect(() => {
    const flushState = () => {
      const current = latestStateRef.current;
      savePersistedState(window.localStorage, current);
      if (current.userProfile?.libraryId) {
        try {
          saveUserWorkspaceRaw(
            window.localStorage,
            current.userProfile.libraryId,
            JSON.stringify(current),
          );
        } catch {
          // Ignore quota error cleanly
        }
      }
    };
    const handleVisibility = () => {
      if (document.hidden) flushState();
    };
    window.addEventListener('pagehide', flushState);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', flushState);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Announce automatic day rollover only when activeDateIso strictly advances forward
  useEffect(() => {
    const previousDateIso = prevActiveDateRef.current;
    if (state.activeDateIso > previousDateIso) {
      prevActiveDateRef.current = state.activeDateIso;
      notifiedKeysRef.current.clear();
      showToast({
        title: 'New day started',
        detail: `${formatDisplayDate(previousDateIso)} saved to Your Journey.`,
        tone: 'indigo',
      });
    } else if (state.activeDateIso !== previousDateIso) {
      prevActiveDateRef.current = state.activeDateIso;
    }
  }, [state.activeDateIso, showToast]);

  // Live 1-second clock, strict forward-only midnight rollover & scheduled-time alert watcher
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      const current = new Date();
      setNow(current);

      const todayIso = getLocalDateIso(current);
      if (todayIso > prevActiveDateRef.current) {
        setState((prev) => {
          if (todayIso <= prev.activeDateIso) return prev;
          const result = rolloverHydratedState(prev, todayIso);
          return result.rolledOver ? result.state : prev;
        });
        return;
      }

      const dueAlerts = findDueTaskAlerts(
        state.tasks,
        current,
        notifiedKeysRef.current,
        state.activeDateIso,
        state.preferences.notificationMode ?? 'normal',
      );

      if (dueAlerts.length > 0) {
        dueAlerts.forEach(({ task, offsetMinutes, key }) => {
          notifiedKeysRef.current.add(key);
          playScheduleAlert(state.preferences.soundEnabled);

          const isFiveMin = offsetMinutes === 5;
          const timingLabel = formatAlertTimingLabel(offsetMinutes, task.time);
          const reminderBody = isFiveMin ? formatFiveMinuteReminder(task.title) : task.title;
          const reminderTitle = isFiveMin ? 'Saturn Reminder' : timingLabel;
          const isUrgent = offsetMinutes <= 2;

          if (state.preferences.notificationsEnabled) {
            sendDesktopNotification(reminderTitle, reminderBody);
          }

          const taskShelf = state.shelves.find((s) => s.id === task.shelfId);
          showToast({
            title:
              state.preferences.notificationMode === 'rapid'
                ? `Rapid · ${reminderTitle}`
                : reminderTitle,
            detail: reminderBody,
            tone: isUrgent
              ? 'amber'
              : taskShelf?.accent === 'emerald'
                ? 'emerald'
                : 'indigo',
          });
        });
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [
    state.activeDateIso,
    state.tasks,
    state.shelves,
    state.preferences.soundEnabled,
    state.preferences.notificationsEnabled,
    state.preferences.notificationMode,
    showToast,
  ]);

  // Focus Timer wall-clock countdown (stays accurate when backgrounded or locked)
  useEffect(() => {
    if (!isFocusRunning) {
      focusEndMsRef.current = null;
      return;
    }
    if (focusEndMsRef.current === null) {
      focusEndMsRef.current = Date.now() + focusSecondsLeft * 1000;
    }

    const syncRemaining = () => {
      const endMs = focusEndMsRef.current;
      if (endMs === null) return;
      const remaining = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
      setFocusSecondsLeft(remaining);
    };

    syncRemaining();
    const timerId = window.setInterval(syncRemaining, 500);
    const handleVisibility = () => {
      if (!document.hidden) syncRemaining();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isFocusRunning]);

  // Persist focus timer state so pause/resume survives reloads cleanly
  useEffect(() => {
    try {
      window.localStorage.setItem(
        'library_focus_timer_v1',
        JSON.stringify({
          running: isFocusRunning,
          endMs: isFocusRunning ? focusEndMsRef.current : null,
          secondsLeft: focusSecondsLeft,
        }),
      );
    } catch {
      // Ignore quota errors
    }
  }, [isFocusRunning, focusSecondsLeft]);

  // Log completed Focus Timer block into todayFocusMinutes cleanly
  useEffect(() => {
    if (isFocusRunning && focusSecondsLeft === 0) {
      const earned = state.preferences.focusMinutes;
      focusEndMsRef.current = null;
      setIsFocusRunning(false);
      setCompletedSessionMinutes(earned);
      playTimerEndSfx(state.preferences.soundEnabled);
      const nextTodayFocus = state.todayFocusMinutes + earned;
      setState((prev) => ({
        ...prev,
        todayFocusMinutes: prev.todayFocusMinutes + earned,
      }));
      const prevMem = cosmicMemoryRef.current ?? loadCosmicMemory();
      const isPb = earned > prevMem.bestFocusSessionMinutes;
      const focusMoment = createFocusMoment({
        minutes: earned,
        todayFocusMinutes: nextTodayFocus,
        isPersonalBest: isPb,
      });
      setCosmicQueue((q) =>
        q.some((m) => m.id === focusMoment.id) ? q : sortMomentQueue([...q, focusMoment]),
      );
      if (isPb) {
        const updated = { ...prevMem, bestFocusSessionMinutes: earned };
        cosmicMemoryRef.current = updated;
        saveCosmicMemory(updated);
      }
      setObservatoryPulseNonce((n) => n + 1);
      showToast({
        title: 'Focus session complete',
        detail: `${earned}m block logged to Your Journey.`,
        tone: 'emerald',
      });
    }
  }, [
    isFocusRunning,
    focusSecondsLeft,
    state.preferences.soundEnabled,
    state.preferences.focusMinutes,
    state.todayFocusMinutes,
    showToast,
  ]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const activeTrack = useMemo(
    () => getMusicTrackById(state.preferences.selectedTrackId),
    [state.preferences.selectedTrackId],
  );

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    audioEl.volume = musicVolume;
  }, [musicVolume]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    setMusicError(null);

    if (shouldAutoPlayMusicRef.current) {
      shouldAutoPlayMusicRef.current = false;
      setIsMusicBuffering(true);
      audioEl
        .play()
        .then(() => {
          setIsMusicPlaying(true);
          setIsMusicBuffering(false);
        })
        .catch(() => {
          setIsMusicPlaying(false);
          setIsMusicBuffering(false);
          setMusicError('Playback blocked or stream unavailable.');
        });
    }
  }, [activeTrack.streamUrl]);

  const stats = useMemo(
    () => computeStats(state.tasks, state.shelves),
    [state.tasks, state.shelves],
  );

  const nextPendingTask = useMemo(
    () => getNextPendingTask(state.tasks, now.getTime(), state.activeDateIso),
    [state.tasks, now, state.activeDateIso],
  );

  const sortedTasks = useMemo(
    () => sortTasksByTime(state.tasks),
    [state.tasks],
  );

  const plannerIssues = useMemo(
    () => detectScheduleIssues(state.tasks, state.shelves, now, workSchedule),
    [state.tasks, state.shelves, now, workSchedule],
  );

  const profileForPanel = useMemo<UserProfile>(
    () =>
      state.userProfile ?? {
        name: '',
        mainGoal: '',
        avatarAccent: 'slate',
        dailyFocusTargetMinutes: 60,
        onboardingCompleted: false,
        createdAt: state.activeDateIso,
      },
    [state.userProfile, state.activeDateIso],
  );

  const profileConsistency = useMemo(() => {
    const activeDate = new Date(`${state.activeDateIso}T12:00:00`);
    return computeTimetableConsistency({
      goals: pinnedGoals,
      viewMode: 'weekly',
      activeDateIso: state.activeDateIso,
      monthYear: { year: activeDate.getFullYear(), monthIndex: activeDate.getMonth() },
      sprintStartIso:
        state.preferences.sprintStartDateIso ?? getStartOfWeekIso(state.activeDateIso),
    });
  }, [pinnedGoals, state.activeDateIso, state.preferences.sprintStartDateIso]);

  const profileWeightedScore = useMemo(() => {
    const secondaryTasks = state.tasks.filter(
      (t) => t.shelfId !== PINNED_ROUTINE_SHELF_ID && !t.pinnedGoalId,
    );
    const secondaryDone = secondaryTasks.filter((t) => t.completed).length;
    return computeWeightedStatsScore({
      primaryDone: profileConsistency.completedCount,
      primaryScheduled: profileConsistency.scheduledCount,
      secondaryDone,
      secondaryTotal: secondaryTasks.length,
    });
  }, [profileConsistency, state.tasks]);

  const openTasks = useMemo(
    () => sortedTasks.filter((t) => !t.completed),
    [sortedTasks],
  );

  const companionContext = useMemo(() => {
    const timeline = findDayTimeGaps(state.tasks, now, undefined, workSchedule);
    return buildCompanionContext({
      pinnedGoals,
      tasks: state.tasks,
      shelves: state.shelves,
      history: state.history,
      customTemplates,
      todayFocusMinutes: state.todayFocusMinutes,
      scheduleIssues: plannerIssues,
      openGaps: timeline.gaps,
      weightedScore: profileWeightedScore,
      activeDateIso: state.activeDateIso,
      now,
      weeklyReviewNotes: state.weeklyReviewNotes,
      userProfile: state.userProfile,
      saturnStyle,
      rankSnapshot: saturnRankSnapshot,
    });
  }, [
    pinnedGoals,
    state.tasks,
    state.shelves,
    state.history,
    customTemplates,
    state.todayFocusMinutes,
    plannerIssues,
    profileWeightedScore,
    state.activeDateIso,
    now,
    state.weeklyReviewNotes,
    state.userProfile,
    saturnStyle,
    workSchedule,
    saturnRankSnapshot,
  ]);

  const personalizedQuickCommands = useMemo(
    () => buildPersonalizedQuickCommands(companionContext),
    [companionContext],
  );

  const libraryScore = useMemo(
    () =>
      computeLibraryScore({
        tasks: state.tasks,
        pinnedGoals,
        history: state.history,
        todayFocusMinutes: state.todayFocusMinutes,
        activeStreak: companionContext.activeStreak,
      }),
    [state.tasks, pinnedGoals, state.history, state.todayFocusMinutes, companionContext.activeStreak],
  );

  const stellarSnapshot = useMemo(
    () =>
      computeStellarSnapshot({
        tasks: state.tasks,
        pinnedGoals,
        history: state.history,
        todayFocusMinutes: state.todayFocusMinutes,
        activeStreak: companionContext.activeStreak,
      }),
    [state.tasks, pinnedGoals, state.history, state.todayFocusMinutes, companionContext.activeStreak],
  );

  const enqueueCosmicMoment = useCallback((moment: CosmicMoment) => {
    setCosmicQueue((prev) => {
      if (prev.some((m) => m.id === moment.id)) return prev;
      return sortMomentQueue([...prev, moment]);
    });
  }, []);

  const triggerGuideIfUnseen = useCallback(
    (guideId: CosmicGuideId) => {
      if (tourStage !== 'closed') return;
      const prev = cosmicMemoryRef.current ?? loadCosmicMemory();
      if (prev.guidesDisabled || prev.seenGuides[guideId]) return;
      const next: CosmicMomentsMemory = {
        ...prev,
        seenGuides: { ...prev.seenGuides, [guideId]: true },
      };
      cosmicMemoryRef.current = next;
      saveCosmicMemory(next);
      enqueueCosmicMoment(createGuideMoment(guideId));
    },
    [tourStage, enqueueCosmicMoment],
  );

  const handleDismissCosmicMoment = useCallback(() => {
    setCosmicQueue((prev) => prev.slice(1));
  }, []);

  const handleDisableCosmicGuides = useCallback(() => {
    const prev = cosmicMemoryRef.current ?? loadCosmicMemory();
    const next: CosmicMomentsMemory = { ...prev, guidesDisabled: true };
    cosmicMemoryRef.current = next;
    saveCosmicMemory(next);
    setCosmicQueue((q) => q.filter((m) => m.kind !== 'guide'));
  }, []);

  const handleReplayGuide = useCallback(
    (guideId: CosmicGuideId) => {
      enqueueCosmicMoment(createGuideMoment(guideId));
    },
    [enqueueCosmicMoment],
  );

  // Seed baseline milestones once, then celebrate newly unlocked planets & daily apogee
  useEffect(() => {
    const prev = cosmicMemoryRef.current ?? loadCosmicMemory();
    if (!prev.initialized) {
      const seeded = seedMemoryFromSnapshot(prev, stellarSnapshot, state.activeDateIso);
      cosmicMemoryRef.current = seeded;
      saveCosmicMemory(seeded);
      return;
    }

    const newPlanets = detectNewPlanetUnlocks(prev, stellarSnapshot);
    const nextUnlocked = { ...prev.unlockedPlanetIds };
    const nextMilestones = { ...prev.celebratedMilestones };
    let nextAllDoneDate = prev.lastAllDoneDateIso;
    let changed = false;
    const toEnqueue: CosmicMoment[] = [];

    for (const planet of newPlanets) {
      nextUnlocked[planet.id] = true;
      const mid = `planet:${planet.id}`;
      if (!nextMilestones[mid]) {
        nextMilestones[mid] = true;
        toEnqueue.push(createPlanetMoment(planet));
        changed = true;
      }
    }

    if (stellarSnapshot.completedToday >= 1 && !nextMilestones['milestone:first-task']) {
      nextMilestones['milestone:first-task'] = true;
      const firstTitle = state.tasks.find((t) => t.completed)?.title || 'First task';
      toEnqueue.push(createFirstTaskMoment(firstTitle));
      changed = true;
    }

    const allDoneNow =
      stellarSnapshot.totalToday > 0 &&
      stellarSnapshot.completedToday >= stellarSnapshot.totalToday;
    if (allDoneNow && nextAllDoneDate !== state.activeDateIso && tourStage === 'closed') {
      nextAllDoneDate = state.activeDateIso;
      toEnqueue.push(
        createApogeeMoment({
          dateIso: state.activeDateIso,
          completedCount: stellarSnapshot.completedToday,
          streak: stellarSnapshot.activeStreak,
        }),
      );
      changed = true;
    }

    if (!changed) return;
    const updated: CosmicMomentsMemory = {
      ...prev,
      unlockedPlanetIds: nextUnlocked,
      celebratedMilestones: nextMilestones,
      lastAllDoneDateIso: nextAllDoneDate,
    };
    cosmicMemoryRef.current = updated;
    saveCosmicMemory(updated);
    for (const moment of toEnqueue) {
      enqueueCosmicMoment(moment);
    }
  }, [stellarSnapshot, state.activeDateIso, state.tasks, tourStage, enqueueCosmicMoment]);

  // First-visit 3D guide triggers for main tabs & utility drawers
  useEffect(() => {
    if (tourStage !== 'closed') return;
    if (
      activeTab === 'shelves' ||
      activeTab === 'timetable' ||
      activeTab === 'universes' ||
      activeTab === 'focus'
    ) {
      triggerGuideIfUnseen(activeTab);
    }
  }, [activeTab, tourStage, triggerGuideIfUnseen]);

  useEffect(() => {
    if (orbiterDrawerOpen && tourStage === 'closed') {
      triggerGuideIfUnseen('orbiter');
    }
  }, [orbiterDrawerOpen, tourStage, triggerGuideIfUnseen]);

  useEffect(() => {
    if (saturnDrawerOpen && tourStage === 'closed') {
      triggerGuideIfUnseen('saturn');
    }
  }, [saturnDrawerOpen, tourStage, triggerGuideIfUnseen]);

  const handleGalaxyNotify = useCallback(
    (message: string, tone?: 'info' | 'success' | 'error') => {
      showToast({
        title: message,
        detail: '',
        tone: tone === 'error' ? 'amber' : tone === 'info' ? 'indigo' : 'emerald',
      });
    },
    [showToast],
  );

  const handleOpenMemberCard = useCallback((libId: string) => {
    setMemberCardId(libId);
  }, []);

  const handleOpenOrbiterWithRival = useCallback((libId?: string) => {
    playCosmicPulseSfx(latestStateRef.current.preferences.soundEnabled);
    if (libId) setSelectedOrbiterRivalId(libId);
    setMemberCardId(null);
    setSaturnDrawerOpen(false);
    setOrbiterDrawerOpen(true);
  }, []);

  const handleRequireSignInForSocial = useCallback(() => {
    setMemberCardId(null);
    setProfileSubTab('identity');
    setActiveTab('profile');
  }, []);

  const handleKeeperSaved = useCallback(
    (count: number, limit: number) => {
      const prev = cosmicMemoryRef.current ?? loadCosmicMemory();
      const key = count >= limit ? 'milestone:keepers-full' : 'milestone:first-keeper';
      if (prev.celebratedMilestones[key]) return;
      const next: CosmicMomentsMemory = {
        ...prev,
        celebratedMilestones: { ...prev.celebratedMilestones, [key]: true },
      };
      cosmicMemoryRef.current = next;
      saveCosmicMemory(next);
      enqueueCosmicMoment(createKeeperMoment({ count, limit }));
    },
    [enqueueCosmicMoment],
  );

  const handleFirstGalaxyJoined = useCallback(
    (galaxyName: string) => {
      const prev = cosmicMemoryRef.current ?? loadCosmicMemory();
      if (prev.celebratedMilestones['milestone:first-galaxy']) return;
      const next: CosmicMomentsMemory = {
        ...prev,
        celebratedMilestones: {
          ...prev.celebratedMilestones,
          'milestone:first-galaxy': true,
        },
      };
      cosmicMemoryRef.current = next;
      saveCosmicMemory(next);
      enqueueCosmicMoment(createFirstGalaxyMoment(galaxyName));
    },
    [enqueueCosmicMoment],
  );

  const sendCompanionChatRef = useRef<((text: string) => Promise<void>) | null>(null);

  const handleAskSaturnRival = useCallback((rivalName: string, xpGap: number) => {
    playCosmicPulseSfx(latestStateRef.current.preferences.soundEnabled);
    setOrbiterDrawerOpen(false);
    setSaturnDrawerOpen(true);
    const prompt =
      xpGap > 0
        ? `Scout ${rivalName} (${xpGap} XP ahead of me). Give me 2 quiet moves today to close the gap without burning out.`
        : `I am currently ahead of ${rivalName}. Give me 1 sharp habit check to protect my lead today.`;
    queueMicrotask(() => {
      void sendCompanionChatRef.current?.(prompt);
    });
  }, []);

  // Auto-provision a unique Library ID once and keep offline identity registry updated
  useEffect(() => {
    const existing = state.userProfile;
    if (existing && !existing.libraryId) {
      setState((prev) => ({
        ...prev,
        userProfile: prev.userProfile
          ? { ...prev.userProfile, libraryId: generateLibraryId() }
          : prev.userProfile,
      }));
      return;
    }
    if (typeof window === 'undefined' || !existing?.libraryId || !existing.name?.trim()) {
      return;
    }
    try {
      const records = loadOfflineIdentities(window.localStorage);
      const canonical = normalizeUniqueName(existing.name);
      const nowIso = new Date().toISOString();
      const idx = records.findIndex((r) => r.libraryId === existing.libraryId);
      const snapshotJson = JSON.stringify(state);
      // Avoid blowing localStorage quota if snapshot is huge
      const safeSnapshot = snapshotJson.length <= 450_000 ? snapshotJson : undefined;
      const entry: OfflineIdentityRecord = {
        libraryId: existing.libraryId,
        name: existing.name.trim().slice(0, 28),
        canonicalName: canonical,
        createdAt: idx >= 0 ? records[idx].createdAt : nowIso,
        lastLoginAt: nowIso,
        mainGoal: existing.mainGoal || undefined,
        pinHash: existing.pinHash,
        pinSalt: existing.pinSalt,
        saturnAvatar,
        snapshotJson: safeSnapshot,
      };
      if (idx >= 0) {
        records[idx] = entry;
      } else {
        records.unshift(entry);
      }
      saveOfflineIdentities(window.localStorage, records);
    } catch {
      // Gracefully ignore storage limits
    }
  }, [
    state.userProfile?.libraryId,
    state.userProfile?.name,
    state.userProfile?.mainGoal,
    state.userProfile?.pinHash,
    state.userProfile?.pinSalt,
    state.tasks.length,
    state.todayFocusMinutes,
    saturnAvatar,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeDailyNote = useMemo(() => {
    const hour = now.getHours();
    if (hour < 17) {
      if (!morningNoteEnabled) return null;
      if (state.preferences.dismissedMorningNoteDateIso === state.activeDateIso) {
        return null;
      }
      return buildMorningNote(companionContext, now, saturnStyle);
    }
    if (!eveningNoteEnabled) return null;
    if (state.preferences.dismissedEveningNoteDateIso === state.activeDateIso) {
      return null;
    }
    return buildEveningWrapUp(companionContext, now, saturnStyle);
  }, [
    now,
    morningNoteEnabled,
    eveningNoteEnabled,
    state.preferences.dismissedMorningNoteDateIso,
    state.preferences.dismissedEveningNoteDateIso,
    state.activeDateIso,
    companionContext,
    saturnStyle,
  ]);

  const comebackPlan = useMemo(
    () => detectComebackPlan(companionContext),
    [companionContext],
  );

  useEffect(() => {
    if (!state.preferences.notificationsEnabled) return;
    if (!activeDailyNote) return;
    const isMorning = activeDailyNote.kind === 'morning';
    const lastSent = isMorning
      ? state.preferences.lastMorningNoteDateIso
      : state.preferences.lastEveningNoteDateIso;
    if (lastSent === state.activeDateIso) return;

    sendDesktopNotification(activeDailyNote.greeting, activeDailyNote.body);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        ...(isMorning
          ? { lastMorningNoteDateIso: prev.activeDateIso }
          : { lastEveningNoteDateIso: prev.activeDateIso }),
      },
    }));
  }, [
    activeDailyNote,
    state.activeDateIso,
    state.preferences.notificationsEnabled,
    state.preferences.lastMorningNoteDateIso,
    state.preferences.lastEveningNoteDateIso,
  ]);

  const speakSoftFemale = useCallback(
    (text: string, activeLabel: string) => {
      playTapSfx(state.preferences.soundEnabled);
      void speakWithSoftFemaleAi(text, state.preferences.voicePreset, {
        onLoading: () => {
          setIsBusyVoice(true);
          setVoiceStatus('Preparing soft voice...');
        },
        onStart: () => {
          setIsBusyVoice(false);
          setIsSpeaking(true);
          setVoiceStatus(activeLabel);
        },
        onEnd: () => {
          setIsBusyVoice(false);
          setIsSpeaking(false);
          setVoiceStatus('Ready for today');
        },
        onAiError: (message) => {
          setIsBusyVoice(false);
          showToast({
            title: 'AI Voice notice',
            detail: message,
            tone: 'amber',
          });
        },
        onUnsupported: () => {
          setIsBusyVoice(false);
          setIsSpeaking(false);
          setVoiceStatus('Voice unavailable');
        },
      });
    },
    [state.preferences.soundEnabled, state.preferences.voicePreset, showToast],
  );

  const handleStopSpeaking = useCallback(() => {
    insightTokenRef.current += 1;
    stopSpeaking();
    setIsBusyVoice(false);
    setIsChatting(false);
    setIsSpeaking(false);
    setVoiceStatus('Ready for today');
  }, []);

  const handleSelectVoicePreset = useCallback((voicePreset: VoicePreset) => {
    setState((prev) => {
      playTapSfx(prev.preferences.soundEnabled);
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          voicePreset,
        },
      };
    });
  }, []);

  const appendCompanionMessage = useCallback(
    (role: 'user' | 'assistant', text: string, appliedActions?: string[]) => {
      const entry: CompanionMessage = {
        id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        role,
        text: text.trim().slice(0, 600),
        timestamp: Date.now(),
        ...(appliedActions && appliedActions.length > 0
          ? { appliedActions: appliedActions.slice(0, 10) }
          : {}),
      };
      setState((prev) => ({
        ...prev,
        companionMessages: [...(prev.companionMessages ?? []), entry].slice(-24),
      }));
    },
    [],
  );

  const handleBriefing = useCallback(async () => {
    if (!ensureSaturnAccess()) return;
    const token = ++insightTokenRef.current;
    playTapSfx(state.preferences.soundEnabled);
    setIsBusyVoice(true);
    setVoiceStatus("Drafting Saturn's Note...");

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const offlineText = `Saturn is resting while offline. ${buildLocalCompanionReply('give me a brief of my day', companionContext)}`;
      appendCompanionMessage('assistant', offlineText);
      setIsBusyVoice(false);
      setVoiceStatus('Saturn is resting');
      showToast({
        title: 'Saturn is resting',
        detail: 'Showing a local note from your cached schedule.',
        tone: 'indigo',
      });
      return;
    }

    try {
      const { text } = await fetchAssistantInsight({
        mode: 'briefing',
        currentTimeLabel: formatDigitalClock(now),
        dateLabel: formatBriefDateLabel(state.activeDateIso),
        shelves: state.shelves,
        tasks: state.tasks,
        saturnStyle: state.preferences.saturnStyle ?? 'buddy',
      });

      if (token !== insightTokenRef.current) return;
      appendCompanionMessage('assistant', text);
      speakSoftFemale(text, "Speaking Saturn's Note...");
    } catch (err) {
      if (token !== insightTokenRef.current) return;
      if (err instanceof AccessRequiredError) {
        setIsBusyVoice(false);
        setVoiceStatus('Enter invite code');
        return;
      }
      const fallbackText = buildLocalCompanionReply('give me a brief of my day', companionContext);
      appendCompanionMessage('assistant', fallbackText);
      speakSoftFemale(fallbackText, "Speaking Saturn's Note...");
      const message =
        err instanceof Error ? err.message : 'Saturn is resting right now — using a local note.';
      setIsBusyVoice(false);
      showToast({
        title: 'Saturn is resting',
        detail: message,
        tone: 'indigo',
      });
    }
  }, [
    ensureSaturnAccess,
    state.activeDateIso,
    state.preferences.soundEnabled,
    state.shelves,
    state.tasks,
    now,
    companionContext,
    appendCompanionMessage,
    speakSoftFemale,
    showToast,
  ]);

  const handleNextTask = useCallback(() => {
    const text = buildNextTaskText(
      state.tasks,
      now.getTime(),
      state.activeDateIso,
    );
    appendCompanionMessage('assistant', text);
    speakSoftFemale(text, 'Reading next block...');
  }, [state.activeDateIso, state.tasks, now, appendCompanionMessage, speakSoftFemale]);

  const handleUndoPlan = useCallback(() => {
    const snap = undoSnapshotRef.current;
    if (!snap) return;
    undoSnapshotRef.current = null;
    playUndoSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      shelves: snap.shelves,
      tasks: snap.tasks,
      pinnedGoals: snap.pinnedGoals,
      ...(snap.weeklyReviewNotes !== undefined
        ? { weeklyReviewNotes: snap.weeklyReviewNotes }
        : {}),
      ...(snap.userProfile !== undefined ? { userProfile: snap.userProfile } : {}),
    }));
    showToast({
      title: 'Action undone',
      detail: 'Restored your previous timetable, shelves, and notes.',
      tone: 'indigo',
    });
  }, [showToast]);

  const executeAndReportCompanionActions = useCallback(
    (rawActions: import('./utils/companionActions').CompanionAction[], replyText: string, liveNow: Date) => {
      const current = latestStateRef.current;
      const result = applyCompanionActions({
        state: current,
        actions: rawActions,
        now: liveNow,
        activeDateIso: current.activeDateIso,
        todayIso: current.activeDateIso,
      });

      if (result.didMutate) {
        undoSnapshotRef.current = {
          shelves: current.shelves,
          tasks: current.tasks,
          pinnedGoals: current.pinnedGoals ?? [],
          weeklyReviewNotes: current.weeklyReviewNotes,
          userProfile: current.userProfile,
        };
        const soundOn = current.preferences.soundEnabled;
        if (result.mutatingKind === 'complete') {
          playCompleteSfx(soundOn);
        } else if (result.mutatingKind === 'delete') {
          playDeleteSfx(soundOn);
        } else if (result.mutatingKind === 'blocked') {
          playBlockedSfx(soundOn);
        } else {
          playAddSfx(soundOn);
        }
        setState((prev) => ({
          ...prev,
          shelves: result.nextState.shelves,
          tasks: result.nextState.tasks,
          pinnedGoals: result.nextState.pinnedGoals,
          weeklyReviewNotes: result.nextState.weeklyReviewNotes,
          ...(result.nextState.userProfile ? { userProfile: result.nextState.userProfile } : {}),
          companionMessages: [
            ...(prev.companionMessages ?? []),
            {
              id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
              role: 'assistant' as const,
              text: replyText.trim().slice(0, 600),
              timestamp: Date.now(),
              ...(result.appliedSummaries.length > 0
                ? { appliedActions: result.appliedSummaries.slice(0, 10) }
                : {}),
            },
          ].slice(-24),
        }));
        showToast({
          title:
            result.appliedSummaries.length === 1
              ? result.appliedSummaries[0]
              : `${result.appliedSummaries.length} updates applied`,
          detail: 'Tap Undo to restore your previous state.',
          tone: 'emerald',
          actionLabel: 'Undo',
          onAction: handleUndoPlan,
        });
      } else {
        if (result.blockedFutureAttempt) {
          playBlockedSfx(current.preferences.soundEnabled);
          setBlockedFutureDate(result.blockedFutureAttempt);
        } else {
          playMessageReplySfx(current.preferences.soundEnabled);
        }
        appendCompanionMessage(
          'assistant',
          replyText,
          result.appliedSummaries.length > 0 ? result.appliedSummaries : undefined,
        );
      }

      if (result.navigation) {
        if (result.navigation.timetableViewMode) {
          const nextMode = result.navigation.timetableViewMode;
          setState((prev) => ({
            ...prev,
            preferences: {
              ...prev.preferences,
              timetableViewMode: nextMode,
            },
          }));
        }
        if (result.navigation.windowTab === 'planner') {
          setActiveTab('timetable');
        } else if (result.navigation.windowTab === 'shelves') {
          setActiveTab('shelves');
        } else if (result.navigation.sheet === 'stats') {
          setProfileSubTab('stats');
          setActiveTab('profile');
        } else if (result.navigation.sheet === 'profile') {
          setProfileSubTab('identity');
          setActiveTab('profile');
        } else if (result.navigation.sheet === 'add') {
          setQuickAddTab('secondary');
          setQuickAddShelfId(null);
          setQuickAddOpen(true);
        }
      }

      if (result.proposeBlueprint) {
        void generateGoalPlanRef.current?.(
          result.proposeBlueprint.goal,
          result.proposeBlueprint.timeframeMinutes,
        );
      }

      return result;
    },
    [appendCompanionMessage, handleUndoPlan, showToast],
  );

  const handleSendCompanionChat = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!cleaned) return;
      if (!ensureSaturnAccess()) return;
      const token = ++insightTokenRef.current;
      const current = latestStateRef.current;
      const liveNow = new Date();
      playMessageSendSfx(current.preferences.soundEnabled);

      const recentBefore = (current.companionMessages ?? [])
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text }));

      appendCompanionMessage('user', cleaned);
      setIsChatting(true);
      setVoiceStatus('Thinking with you...');

      const memoryEnabled = current.userProfile?.saturnMemory?.enabled !== false;
      const extractedMemory = memoryEnabled ? extractMemoryUpdatesFromMessage(cleaned) : null;
      let effectiveProfile = current.userProfile;
      if (extractedMemory) {
        effectiveProfile = mergeExtractedMemory(current.userProfile, extractedMemory);
        setState((prev) => ({
          ...prev,
          userProfile: mergeExtractedMemory(prev.userProfile, extractedMemory),
        }));
        showToast({
          title: 'Saturn remembered that',
          detail: extractedMemory.labels.join(' · '),
          tone: 'emerald',
        });
      }

      const liveWorkSchedule = effectiveProfile?.workSchedule ?? null;
      const liveTimeline = findDayTimeGaps(current.tasks, liveNow, undefined, liveWorkSchedule);
      const liveIssues = detectScheduleIssues(current.tasks, current.shelves, liveNow, liveWorkSchedule);
      const liveStyle: SaturnStyle = current.preferences.saturnStyle ?? 'buddy';
      const snapshotCtx = buildCompanionContext({
        pinnedGoals: current.pinnedGoals ?? [],
        tasks: current.tasks,
        shelves: current.shelves,
        history: current.history,
        customTemplates: current.customTemplates ?? [],
        todayFocusMinutes: current.todayFocusMinutes,
        scheduleIssues: liveIssues,
        openGaps: liveTimeline.gaps,
        weightedScore: profileWeightedScore,
        activeDateIso: current.activeDateIso,
        now: liveNow,
        weeklyReviewNotes: current.weeklyReviewNotes,
        userProfile: effectiveProfile,
        saturnStyle: liveStyle,
      });

      const commitOrConfirm = (
        actionsToRun: CompanionAction[],
        replyText: string,
      ) => {
        const check = shouldConfirmCompanionActions(actionsToRun);
        if (check.needsConfirm) {
          playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
          appendCompanionMessage(
            'assistant',
            `${replyText}\n\nPlease confirm below before I apply these changes.`,
          );
          setPendingConfirm({
            actions: actionsToRun,
            replyText,
            reason: check.reason,
            summaries: check.summaries,
            liveNow,
          });
          return;
        }
        setPendingConfirm(null);
        executeAndReportCompanionActions(actionsToRun, replyText, liveNow);
      };

      const runLocalCompanionFallback = (offlineNotice: boolean) => {
        const localActions = parseLocalCompanionActions(
          cleaned,
          latestStateRef.current,
          liveNow,
          latestStateRef.current.activeDateIso,
        );
        const appliedPreview =
          localActions.length > 0
            ? applyCompanionActions({
                state: latestStateRef.current,
                actions: localActions,
                now: liveNow,
                activeDateIso: latestStateRef.current.activeDateIso,
                todayIso: latestStateRef.current.activeDateIso,
              })
            : null;
        const localReply = appliedPreview?.blockedFutureAttempt
          ? `That date is still ahead of today, so I kept it locked — come back on that day to tick "${appliedPreview.blockedFutureAttempt.goalTitle}".`
          : buildLocalCompanionReply(
              cleaned,
              snapshotCtx,
              appliedPreview?.appliedSummaries,
            );
        commitOrConfirm(localActions, localReply);
        if (offlineNotice) {
          setVoiceStatus('Saturn is resting (offline)');
          showToast({
            title: 'Saturn is resting',
            detail: 'Offline — your local shelves and commands still work.',
            tone: 'indigo',
          });
        } else {
          setVoiceStatus('Ready for today');
        }
      };

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        runLocalCompanionFallback(true);
        setIsChatting(false);
        return;
      }

      try {
        const { reply, actions } = await sendCompanionChat({
          message: cleaned,
          context: snapshotCtx,
          recentMessages: recentBefore,
          saturnStyle: liveStyle,
        });
        if (token !== insightTokenRef.current) return;
        const safeActions = sanitizeCompanionActions(actions);
        commitOrConfirm(safeActions, reply);
        setVoiceStatus('Ready for today');
      } catch (err) {
        if (token !== insightTokenRef.current) return;
        if (err instanceof AccessRequiredError) {
          setVoiceStatus('Enter invite code');
          return;
        }
        runLocalCompanionFallback(typeof navigator !== 'undefined' && !navigator.onLine);
      } finally {
        if (token === insightTokenRef.current) {
          setIsChatting(false);
        }
      }
    },
    [
      ensureSaturnAccess,
      appendCompanionMessage,
      executeAndReportCompanionActions,
      profileWeightedScore,
      showToast,
    ],
  );
  useEffect(() => {
    sendCompanionChatRef.current = handleSendCompanionChat;
  }, [handleSendCompanionChat]);

  const handleClearCompanionChat = useCallback(() => {
    playDeleteSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      companionMessages: [],
    }));
  }, []);

  // --- Unified 5-Tab Navigation & Planner Handlers ---
  const handleSelectTab = useCallback((nextTab: AppTab) => {
    const currentTab = activeTabRef.current;
    playCosmicWarpSfx(latestStateRef.current.preferences.soundEnabled);
    if (typeof window !== 'undefined') {
      tabScrollMapRef.current[currentTab] = window.scrollY;
    }
    setActiveTab(nextTab);
    if (nextTab === 'assistant' && !latestStateRef.current.preferences.liteEffects) {
      triggerSaturnMoment('wake', 650);
    }
    if (typeof window !== 'undefined') {
      const savedY = tabScrollMapRef.current[nextTab] ?? 0;
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: nextTab === currentTab ? 0 : savedY, behavior: 'auto' });
      });
    }
  }, [triggerSaturnMoment]);

  const handleGenerateGoalPlan = useCallback(
    async (goal: string, timeframeMinutes: number) => {
      if (!ensureSaturnAccess()) return;
      const current = latestStateRef.current;
      playTapSfx(current.preferences.soundEnabled);
      setIsGeneratingPlan(true);

      const currentTime24 = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const liveWorkSchedule = current.userProfile?.workSchedule ?? null;
      const fallbackStart = findNextAvailableGapStart(current.tasks, now, undefined, liveWorkSchedule);
      const dayTimeline = findDayTimeGaps(current.tasks, now, undefined, liveWorkSchedule);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const localBp = buildLocalGoalBlueprint(
          goal,
          timeframeMinutes,
          now,
          current.shelves,
          current.tasks,
          liveWorkSchedule,
        );
        playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
        setActiveBlueprint(localBp);
        setIsGeneratingPlan(false);
        showToast({
          title: 'Saturn is resting',
          detail: 'Offline — built your plan locally so you can keep going.',
          tone: 'indigo',
        });
        return;
      }

      try {
        const result = await generateSmartPlan({
          goal,
          timeframeMinutes,
          shelves: current.shelves,
          tasks: current.tasks,
          freeGaps: dayTimeline.gaps.map((g) => ({
            label: g.label,
            startTime24: g.startTime24,
            endTime24: g.endTime24,
            durationMinutes: g.durationMinutes,
          })),
          currentTime24,
          dateLabel: formatBriefDateLabel(current.activeDateIso),
          workSchedule: liveWorkSchedule,
        });
        const blueprint = sanitizeAiBlueprintResponse(result, current.shelves, fallbackStart);
        if (blueprint) {
          playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
          setActiveBlueprint(blueprint);
        } else {
          const localBp = buildLocalGoalBlueprint(
            goal,
            timeframeMinutes,
            now,
            current.shelves,
            current.tasks,
            liveWorkSchedule,
          );
          playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
          setActiveBlueprint(localBp);
        }
      } catch (err) {
        if (err instanceof AccessRequiredError) return;
        const localBp = buildLocalGoalBlueprint(
          goal,
          timeframeMinutes,
          now,
          current.shelves,
          current.tasks,
          liveWorkSchedule,
        );
        playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
        setActiveBlueprint(localBp);
        showToast({
          title: 'Using local planner',
          detail: 'Review and edit the suggested breakdown before embedding.',
          tone: 'indigo',
        });
      } finally {
        setIsGeneratingPlan(false);
      }
    },
    [ensureSaturnAccess, now, showToast],
  );
  generateGoalPlanRef.current = handleGenerateGoalPlan;

  const handlePreviewConflictFixes = useCallback(() => {
    const bp = buildConflictFixBlueprint(state.tasks, state.shelves, now, workSchedule);
    if (!bp) {
      showToast({
        title: 'All clear',
        detail: 'No overdue tasks or overlapping times right now.',
        tone: 'emerald',
      });
      return;
    }
    playSheetOpenSfx(state.preferences.soundEnabled);
    setActiveBlueprint(bp);
  }, [state.tasks, state.shelves, state.preferences.soundEnabled, now, workSchedule, showToast]);

  const handleApplyTemplate = useCallback(
    (template: RoutineTemplate, anchorTime24?: string) => {
      const startSlot =
        anchorTime24 || findNextAvailableGapStart(state.tasks, now, undefined, workSchedule);
      const bp = buildTemplateBlueprint(template, state.shelves, startSlot);
      playSheetOpenSfx(state.preferences.soundEnabled);
      setActiveBlueprint(bp);
    },
    [state.tasks, state.shelves, state.preferences.soundEnabled, now, workSchedule],
  );

  const handleEmbedBlueprint = useCallback(
    (blueprint: PlanBlueprint) => {
      const current = latestStateRef.current;
      const currentGoals = current.pinnedGoals ?? [];
      const applied = applyBlueprintWithPlacement(
        current.shelves,
        current.tasks,
        currentGoals,
        blueprint,
        current.activeDateIso,
      );
      if (!applied.changed) {
        setActiveBlueprint(null);
        return;
      }

      undoSnapshotRef.current = {
        shelves: current.shelves,
        tasks: current.tasks,
        pinnedGoals: currentGoals,
      };
      setState((prev) => ({
        ...prev,
        shelves: applied.shelves,
        tasks: applied.tasks,
        pinnedGoals: applied.pinnedGoals,
      }));
      setActiveBlueprint(null);

      if (applied.addedPinnedCount > 0 || applied.addedSecondaryCount > 0) {
        playAddSfx(current.preferences.soundEnabled);
      } else {
        playCompleteSfx(current.preferences.soundEnabled);
      }

      showToast({
        title: 'Plan embedded',
        detail: applied.summaryLabels.join(' · '),
        tone: 'emerald',
        actionLabel: 'Undo',
        onAction: () => {
          handleUndoPlan();
          setToast(null);
        },
      });
    },
    [handleUndoPlan, showToast],
  );

  const handleSaveTodayTemplate = useCallback(
    (name: string): boolean => {
      const current = latestStateRef.current;
      const tpl = createCustomTemplateFromDay(name, current.shelves, current.tasks);
      if (!tpl) return false;
      playAddSfx(current.preferences.soundEnabled);
      setState((prev) => ({
        ...prev,
        customTemplates: [tpl, ...(prev.customTemplates ?? [])].slice(0, 20),
      }));
      showToast({
        title: 'Template saved',
        detail: `"${tpl.name}" is ready to reuse anytime.`,
        tone: 'emerald',
      });
      return true;
    },
    [showToast],
  );

  const handleDeleteCustomTemplate = useCallback(
    (templateId: string) => {
      playDeleteSfx(latestStateRef.current.preferences.soundEnabled);
      setState((prev) => ({
        ...prev,
        customTemplates: (prev.customTemplates ?? []).filter((t) => t.id !== templateId),
      }));
      showToast({
        title: 'Template removed',
        detail: 'Deleted from your saved routines.',
        tone: 'indigo',
      });
    },
    [showToast],
  );

  // Royalty-Free Music Track selection & transport handlers
  const handleSelectTrackId = useCallback(
    (selectedTrackId: MusicTrackId, autoPlay = false) => {
      if (autoPlay && selectedTrackId === state.preferences.selectedTrackId) {
        handleToggleMusicPlay();
        return;
      }
      if (autoPlay) {
        shouldAutoPlayMusicRef.current = true;
      }
      setState((prev) => {
        playTapSfx(prev.preferences.soundEnabled);
        return {
          ...prev,
          preferences: {
            ...prev.preferences,
            selectedTrackId,
          },
        };
      });
    },
    [state.preferences.selectedTrackId], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const handleToggleMusicPlay = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;
    playTapSfx(state.preferences.soundEnabled);
    setMusicError(null);

    if (isMusicPlaying) {
      audioEl.pause();
      setIsMusicPlaying(false);
      setIsMusicBuffering(false);
    } else {
      setIsMusicBuffering(true);
      audioEl
        .play()
        .then(() => {
          setIsMusicPlaying(true);
          setIsMusicBuffering(false);
        })
        .catch(() => {
          setIsMusicPlaying(false);
          setIsMusicBuffering(false);
          setMusicError('Playback blocked or stream unavailable.');
        });
    }
  }, [isMusicPlaying, state.preferences.soundEnabled]);

  const handlePauseMusic = useCallback(() => {
    const audioEl = audioRef.current;
    if (audioEl) audioEl.pause();
    setIsMusicPlaying(false);
    setIsMusicBuffering(false);
  }, []);

  const handleToggleQuietMode = useCallback(() => {
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        quietModeDuringFocus: !prev.preferences.quietModeDuringFocus,
      },
    }));
  }, []);

  const handleStepTrack = useCallback(
    (direction: 'prev' | 'next' | -1 | 1) => {
      const normalized = direction === -1 ? 'prev' : direction === 1 ? 'next' : direction;
      const nextId = getAdjacentMusicTrackId(
        state.preferences.selectedTrackId,
        normalized,
        ROYALTY_FREE_LIBRARY,
      );
      shouldAutoPlayMusicRef.current =
        isMusicPlaying || nextId !== state.preferences.selectedTrackId;
      handleSelectTrackId(nextId, false);
    },
    [state.preferences.selectedTrackId, isMusicPlaying, handleSelectTrackId],
  );

  // Focus Timer handlers
  const handleSelectFocusMinutes = useCallback((focusMinutes: FocusDurationMinutes) => {
    focusEndMsRef.current = null;
    setIsFocusRunning(false);
    setFocusSecondsLeft(focusMinutes * 60);
    setState((prev) => {
      playTapSfx(prev.preferences.soundEnabled);
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          focusMinutes,
        },
      };
    });
  }, []);

  const handleToggleFocusRunning = useCallback(() => {
    if (!isFocusRunning) {
      const nextSeconds =
        focusSecondsLeft <= 0 ? state.preferences.focusMinutes * 60 : focusSecondsLeft;
      focusEndMsRef.current = Date.now() + nextSeconds * 1000;
      setFocusSecondsLeft(nextSeconds);
      playFocusStartSfx(state.preferences.soundEnabled);
      setIsFocusRunning(true);
    } else {
      const endMs = focusEndMsRef.current;
      if (endMs !== null) {
        setFocusSecondsLeft(Math.max(0, Math.ceil((endMs - Date.now()) / 1000)));
      }
      focusEndMsRef.current = null;
      playFocusPauseSfx(state.preferences.soundEnabled);
      setIsFocusRunning(false);
    }
  }, [isFocusRunning, focusSecondsLeft, state.preferences.soundEnabled, state.preferences.focusMinutes]);

  const handleResetFocusTimer = useCallback(() => {
    focusEndMsRef.current = null;
    playTapSfx(state.preferences.soundEnabled);
    setIsFocusRunning(false);
    setFocusSecondsLeft(state.preferences.focusMinutes * 60);
  }, [state.preferences.soundEnabled, state.preferences.focusMinutes]);

  // --- Primary Timetable Goal Handlers (Single Source of Truth synced to Pinned Routine shelf) ---
  const handleToggleGoalDate = useCallback((goalId: string, isoDate: string) => {
    setState((prev) => {
      const currentGoals = prev.pinnedGoals ?? [];
      const target = currentGoals.find((g) => g.id === goalId);
      if (!target) return prev;
      const wasDone = (target.completedDates ?? []).includes(isoDate);
      const nextGoals = togglePinnedGoalDate(currentGoals, goalId, isoDate);
      const synced = syncPinnedRoutineShelf(
        prev.shelves,
        prev.tasks,
        nextGoals,
        prev.activeDateIso,
      );
      if (!wasDone) {
        playCompleteSfx(prev.preferences.soundEnabled);
      } else {
        playUncheckSfx(prev.preferences.soundEnabled);
      }
      return {
        ...prev,
        pinnedGoals: nextGoals,
        shelves: synced.shelves,
        tasks: synced.tasks,
      };
    });
  }, []);

  const handleToggleComplete = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === id);
      if (!target) return prev;

      const linkedGoalId =
        target.pinnedGoalId ||
        (id.startsWith(PINNED_TASK_PREFIX) ? id.slice(PINNED_TASK_PREFIX.length) : null);

      if (linkedGoalId) {
        const currentGoals = prev.pinnedGoals ?? [];
        const goal = currentGoals.find((g) => g.id === linkedGoalId);
        if (goal) {
          const wasDone = (goal.completedDates ?? []).includes(prev.activeDateIso);
          const nextGoals = togglePinnedGoalDate(
            currentGoals,
            linkedGoalId,
            prev.activeDateIso,
          );
          const synced = syncPinnedRoutineShelf(
            prev.shelves,
            prev.tasks,
            nextGoals,
            prev.activeDateIso,
          );
          if (!wasDone) {
            playCompleteSfx(prev.preferences.soundEnabled);
            const allNowDone =
              synced.tasks.length > 0 && synced.tasks.every((t) => t.completed);
            triggerSaturnMoment(allNowDone ? 'allDone' : 'taskDone', allNowDone ? 1900 : 1200);
          } else {
            playUncheckSfx(prev.preferences.soundEnabled);
          }
          return {
            ...prev,
            pinnedGoals: nextGoals,
            shelves: synced.shelves,
            tasks: synced.tasks,
          };
        }
      }

      const nextTasks = toggleTaskCompletion(
        prev.tasks,
        id,
        prev.activeDateIso,
        prev.activeDateIso,
      );
      const updated = nextTasks.find((t) => t.id === id);
      if (updated?.completed) {
        const allNowDone = nextTasks.length > 0 && nextTasks.every((t) => t.completed);
        const soundEnabled = prev.preferences.soundEnabled;
        queueMicrotask(() => {
          playCompleteSfx(soundEnabled);
          setObservatoryPulseNonce((n) => n + 1);
          triggerSaturnMoment(allNowDone ? 'allDone' : 'taskDone', allNowDone ? 1900 : 1200);
        });
      } else {
        const soundEnabled = prev.preferences.soundEnabled;
        queueMicrotask(() => {
          playUncheckSfx(soundEnabled);
        });
      }
      return {
        ...prev,
        tasks: nextTasks,
      };
    });
  }, []);

  const handleAddPinnedGoal = useCallback(
    (params: {
      title: string;
      time: string;
      durationMinutes: number;
      goalTag?: string;
      recurrence: TaskRecurrence;
      customWeekdays?: number[];
      phase: TaskPhase;
    }) => {
      setState((prev) => {
        playGoalPinSfx(prev.preferences.soundEnabled);
        const newGoal = createPinnedGoal({
          ...params,
          pinned: true,
          createdDateIso: prev.activeDateIso,
        });
        const nextGoals = sortPinnedGoals([...(prev.pinnedGoals ?? []), newGoal]);
        const synced = syncPinnedRoutineShelf(
          prev.shelves,
          prev.tasks,
          nextGoals,
          prev.activeDateIso,
        );
        return {
          ...prev,
          pinnedGoals: nextGoals,
          shelves: openOnlyShelf(synced.shelves, PINNED_ROUTINE_SHELF_ID),
          tasks: synced.tasks,
        };
      });
      showToast({
        title: 'Goal pinned',
        detail: `"${params.title}" added to Timetable & Pinned Routine.`,
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleUpdatePinnedGoal = useCallback(
    (
      goalId: string,
      patch: Partial<
        Pick<
          PinnedGoal,
          | 'title'
          | 'time'
          | 'durationMinutes'
          | 'goalTag'
          | 'recurrence'
          | 'customWeekdays'
          | 'phase'
          | 'pinned'
        >
      >,
    ) => {
      setState((prev) => {
        const nextGoals = updatePinnedGoal(prev.pinnedGoals ?? [], goalId, patch);
        const synced = syncPinnedRoutineShelf(
          prev.shelves,
          prev.tasks,
          nextGoals,
          prev.activeDateIso,
        );
        return {
          ...prev,
          pinnedGoals: nextGoals,
          shelves: synced.shelves,
          tasks: synced.tasks,
        };
      });
    },
    [],
  );

  const handleDeletePinnedGoal = useCallback(
    (goalId: string) => {
      setState((prev) => {
        playDeleteSfx(prev.preferences.soundEnabled);
        const nextGoals = (prev.pinnedGoals ?? []).filter((g) => g.id !== goalId);
        const synced = syncPinnedRoutineShelf(
          prev.shelves,
          prev.tasks,
          nextGoals,
          prev.activeDateIso,
        );
        return {
          ...prev,
          pinnedGoals: nextGoals,
          shelves: synced.shelves,
          tasks: synced.tasks,
        };
      });
      showToast({
        title: 'Goal unpinned',
        detail: 'Removed from Timetable and Pinned Routine.',
        tone: 'indigo',
      });
    },
    [showToast],
  );

  const handleChangeTimetableViewMode = useCallback((timetableViewMode: TimetableViewMode) => {
    playNavTabSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        timetableViewMode,
      },
    }));
  }, []);

  const handleChangeWeeklyReviewNote = useCallback((noteKey: string, text: string) => {
    setState((prev) => ({
      ...prev,
      weeklyReviewNotes: {
        ...(prev.weeklyReviewNotes ?? {}),
        [noteKey]: text,
      },
    }));
  }, []);

  const handleOpenPinGoalSheet = useCallback(() => {
    playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
    setQuickAddShelfId(null);
    setQuickAddTab('primary');
    setQuickAddDefaultPhase('days_1_30');
    setQuickAddOpen(true);
  }, []);

  const handleAddTask = useCallback(
    (title: string, time: string, shelfId: string, options?: TaskMetaOptions) => {
      const cleanedTitle = title.trim();
      if (!cleanedTitle) return;
      const sig = `task:${shelfId}:${cleanedTitle.toLowerCase()}:${time}`;
      const nowMs = Date.now();
      if (
        lastAddFingerprintRef.current &&
        lastAddFingerprintRef.current.sig === sig &&
        nowMs - lastAddFingerprintRef.current.at < 450
      ) {
        return;
      }
      lastAddFingerprintRef.current = { sig, at: nowMs };

      setState((prev) => {
        playAddSfx(prev.preferences.soundEnabled);
        const effRecurrence = options?.recurrence ?? 'daily';
        const resolvedOptions: TaskMetaOptions = {
          ...options,
          scheduledDateIso:
            options?.scheduledDateIso ??
            (effRecurrence === 'once' || effRecurrence === 'weekly'
              ? prev.activeDateIso
              : undefined),
        };
        const newTask = createTask(cleanedTitle, time, shelfId, resolvedOptions);
        return {
          ...prev,
          tasks: sortTasksByTime([...prev.tasks, newTask]),
          shelves: openOnlyShelf(prev.shelves, shelfId),
        };
      });
      showToast({
        title: 'Task added',
        detail: `"${cleanedTitle}" placed on your shelf.`,
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleUpdateTask = useCallback(
    (
      taskId: string,
      patch: Partial<
        Pick<
          TaskItem,
          'title' | 'shelfId' | 'time' | 'estimatedMinutes' | 'recurrence' | 'notes'
        >
      >,
    ) => {
      setState((prev) => {
        const exists = prev.tasks.some((t) => t.id === taskId);
        if (!exists) return prev;
        playCompleteSfx(prev.preferences.soundEnabled);
        const nextTasks = sortTasksByTime(
          prev.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const nextRecurrence = patch.recurrence ?? t.recurrence ?? 'daily';
            const needsAnchorDate =
              nextRecurrence === 'once' || nextRecurrence === 'weekly';
            return {
              ...t,
              ...patch,
              scheduledDateIso: needsAnchorDate
                ? patch.recurrence === 'once' && t.recurrence !== 'once'
                  ? prev.activeDateIso
                  : t.scheduledDateIso ?? prev.activeDateIso
                : t.scheduledDateIso,
            };
          }),
        );
        return {
          ...prev,
          tasks: nextTasks,
        };
      });
      showToast({
        title: 'Task updated',
        detail: 'Saved your changes.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleCreateShelf = useCallback(
    (name: string, timeWindow: string, accent: ShelfAccent): string | null => {
      const cleaned = name.trim();
      const duplicate = latestStateRef.current.shelves.some(
        (s) => s.name.trim().toLowerCase() === cleaned.toLowerCase(),
      );
      if (!cleaned || duplicate) return null;

      const sig = `shelf:${cleaned.toLowerCase()}:${accent}`;
      const nowMs = Date.now();
      if (
        lastAddFingerprintRef.current &&
        lastAddFingerprintRef.current.sig === sig &&
        nowMs - lastAddFingerprintRef.current.at < 450
      ) {
        return null;
      }
      lastAddFingerprintRef.current = { sig, at: nowMs };

      const newShelf = createShelf(cleaned, timeWindow, accent);
      setState((prev) => {
        playAddSfx(prev.preferences.soundEnabled);
        return {
          ...prev,
          shelves: openOnlyShelf([...prev.shelves, newShelf], newShelf.id),
        };
      });
      showToast({
        title: 'Shelf created',
        detail: `${newShelf.name} is ready for books.`,
        tone: accent === 'amber' ? 'amber' : accent === 'emerald' ? 'emerald' : 'indigo',
      });
      return newShelf.id;
    },
    [showToast],
  );

  const handleUpdateShelf = useCallback(
    (
      shelfId: string,
      patch: Pick<TaskShelf, 'name' | 'accent' | 'timeWindow'>,
    ) => {
      setState((prev) => ({
        ...prev,
        shelves: prev.shelves.map((s) =>
          s.id === shelfId ? { ...s, ...patch } : s,
        ),
      }));
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      showToast({
        title: 'Shelf updated',
        detail: `${patch.name} saved.`,
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleDeleteHistoryDay = useCallback(
    (dateIso: string) => {
      setState((prev) => {
        playDeleteSfx(prev.preferences.soundEnabled);
        return {
          ...prev,
          history: prev.history.filter((entry) => entry.dateIso !== dateIso),
        };
      });
      showToast({
        title: 'Day removed',
        detail: `${formatDisplayDate(dateIso)} deleted from history.`,
        tone: 'indigo',
      });
    },
    [showToast],
  );

  const handleClearHistory = useCallback(() => {
    setState((prev) => {
      playDeleteSfx(prev.preferences.soundEnabled);
      return {
        ...prev,
        history: [],
      };
    });
    showToast({
      title: 'History cleared',
      detail: 'All past day records removed.',
      tone: 'indigo',
    });
  }, [showToast]);

  const handleDeleteShelf = useCallback(
    (shelfId: string) => {
      if (shelfId === PINNED_ROUTINE_SHELF_ID) return;
      setState((prev) => {
        const targetShelf = prev.shelves.find((s) => s.id === shelfId);
        if (!targetShelf || targetShelf.isSystemPinned) return prev;
        playDeleteSfx(prev.preferences.soundEnabled);
        const next = removeShelfAndTasks(prev.shelves, prev.tasks, shelfId);
        showToast({
          title: 'Shelf removed',
          detail: `${targetShelf.name} deleted.`,
          tone: 'indigo',
        });
        return {
          ...prev,
          shelves: next.shelves,
          tasks: next.tasks,
        };
      });
    },
    [showToast],
  );

  const handleOpenAddDrawer = useCallback(
    (tab: QuickAddTab = 'secondary', shelfId: string | null = null) => {
      playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
      setQuickAddTab(tab);
      setQuickAddShelfId(shelfId);
      setQuickAddOpen(true);
    },
    [],
  );

  const handleToggleLiteEffects = useCallback(() => {
    setState((prev) => {
      playToggleSfx(prev.preferences.soundEnabled);
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          liteEffects: !prev.preferences.liteEffects,
        },
      };
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    setState((prev) => {
      const nextSound = !prev.preferences.soundEnabled;
      if (nextSound) {
        playToggleSfx(true);
      }
      return {
        ...prev,
        preferences: {
          ...prev.preferences,
          soundEnabled: nextSound,
        },
      };
    });
  }, []);

  const handleSetNotificationMode = useCallback(
    (nextMode: NotificationMode) => {
      playToggleSfx(latestStateRef.current.preferences.soundEnabled);
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          notificationMode: nextMode,
        },
      }));
      showToast({
        title: nextMode === 'rapid' ? 'Rapid alerts enabled' : 'Normal alerts enabled',
        detail:
          nextMode === 'rapid'
            ? 'Notifies 5, 3, 2, 1 min before and on time.'
            : 'Notifies 5 min before and on time.',
        tone: nextMode === 'rapid' ? 'amber' : 'indigo',
      });
    },
    [showToast],
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      const current = latestStateRef.current;
      const target = current.tasks.find((t) => t.id === taskId);
      if (!target) return;

      undoSnapshotRef.current = {
        shelves: current.shelves,
        tasks: current.tasks,
        pinnedGoals: current.pinnedGoals ?? [],
      };

      const linkedGoalId =
        target.pinnedGoalId ||
        (taskId.startsWith(PINNED_TASK_PREFIX) ? taskId.slice(PINNED_TASK_PREFIX.length) : null);

      playDeleteSfx(current.preferences.soundEnabled);

      if (linkedGoalId) {
        setState((prev) => {
          const nextGoals = (prev.pinnedGoals ?? []).filter((g) => g.id !== linkedGoalId);
          const synced = syncPinnedRoutineShelf(
            prev.shelves,
            prev.tasks,
            nextGoals,
            prev.activeDateIso,
          );
          return {
            ...prev,
            pinnedGoals: nextGoals,
            shelves: synced.shelves,
            tasks: synced.tasks,
          };
        });
      } else {
        setState((prev) => ({
          ...prev,
          tasks: prev.tasks.filter((t) => t.id !== taskId),
        }));
      }

      showToast({
        title: linkedGoalId ? 'Pinned goal removed' : 'Task deleted',
        detail: `"${target.title}" removed.`,
        tone: 'indigo',
        actionLabel: 'Undo',
        onAction: () => {
          handleUndoPlan();
          setToast(null);
        },
      });
    },
    [handleUndoPlan, showToast],
  );

  const handleBlockedFutureDate = useCallback(
    (info: { goalTitle: string; dateIso: string }) => {
      playBlockedSfx(latestStateRef.current.preferences.soundEnabled);
      setBlockedFutureDate(info);
    },
    [],
  );

  const handleCompleteWelcome = useCallback(
    (payload: { name: string; mainGoal: string; pinGoalToTimetable: boolean }) => {
      const cleanedName = payload.name.trim().slice(0, 40);
      const cleanedGoal = payload.mainGoal.trim().slice(0, 120);

      setState((prev) => {
        const nextProfile: UserProfile = {
          name: cleanedName,
          mainGoal: cleanedGoal,
          motto: prev.userProfile?.motto,
          avatarAccent: prev.userProfile?.avatarAccent ?? 'slate',
          dailyFocusTargetMinutes: prev.userProfile?.dailyFocusTargetMinutes ?? 60,
          onboardingCompleted: true,
          tutorialDismissed: false,
          createdAt: prev.userProfile?.createdAt || prev.activeDateIso,
          workSchedule: prev.userProfile?.workSchedule,
        };

        let nextGoals = prev.pinnedGoals ?? [];
        let nextShelves = prev.shelves;
        let nextTasks = prev.tasks;

        if (payload.pinGoalToTimetable && cleanedGoal) {
          const alreadyPinned = nextGoals.some(
            (g) => g.pinned && g.title.trim().toLowerCase() === cleanedGoal.toLowerCase(),
          );
          if (!alreadyPinned) {
            const pinned = createPinnedGoal({
              title: cleanedGoal,
              time: '09:00',
              durationMinutes: 45,
              goalTag: 'Main Goal',
              recurrence: 'daily',
              phase: 'days_1_30',
              pinned: true,
              createdDateIso: prev.activeDateIso,
            });
            nextGoals = sortPinnedGoals([...nextGoals, pinned]);
            const synced = syncPinnedRoutineShelf(
              nextShelves,
              nextTasks,
              nextGoals,
              prev.activeDateIso,
            );
            nextShelves = synced.shelves;
            nextTasks = synced.tasks;
          }
        }

        return {
          ...prev,
          userProfile: nextProfile,
          pinnedGoals: nextGoals,
          shelves: nextShelves,
          tasks: nextTasks,
        };
      });

      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      markOnboardingSeen();
      setTourStage('tour');
    },
    [],
  );

  const handleSaveProfile = useCallback(
    (patch: {
      name: string;
      mainGoal: string;
      motto?: string;
      whyItMatters?: string;
      bestFocusTime?: BestFocusTime | '';
      avatarAccent: AvatarAccent;
      dailyFocusTargetMinutes: number;
    }) => {
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      setState((prev) => {
        const prevMem = sanitizeSaturnMemory(prev.userProfile?.saturnMemory);
        const nextWhy = patch.whyItMatters?.trim().slice(0, 180) ?? prev.userProfile?.whyItMatters ?? '';
        const nextFocus = patch.bestFocusTime ?? prev.userProfile?.bestFocusTime ?? '';
        return {
          ...prev,
          userProfile: {
            ...prev.userProfile,
            libraryId: prev.userProfile?.libraryId || generateLibraryId(),
            name: patch.name.trim().slice(0, 40),
            mainGoal: patch.mainGoal.trim().slice(0, 120),
            motto: patch.motto?.trim().slice(0, 100) || undefined,
            whyItMatters: nextWhy || undefined,
            bestFocusTime: nextFocus || undefined,
            avatarAccent: patch.avatarAccent,
            dailyFocusTargetMinutes: Math.max(
              15,
              Math.min(240, Math.round(patch.dailyFocusTargetMinutes)),
            ),
            onboardingCompleted: true,
            tutorialDismissed: prev.userProfile?.tutorialDismissed,
            createdAt: prev.userProfile?.createdAt || prev.activeDateIso,
            workSchedule: prev.userProfile?.workSchedule,
            saturnMemory: {
              ...prevMem,
              whyItMatters: nextWhy,
              bestFocusTime: nextFocus,
            },
          },
        };
      });
    },
    [],
  );

  const handleSaveSaturnMemory = useCallback(
    (nextMemory: SaturnMemory) => {
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      const clean = sanitizeSaturnMemory(nextMemory);
      setState((prev) => ({
        ...prev,
        userProfile: {
          name: prev.userProfile?.name ?? '',
          mainGoal: prev.userProfile?.mainGoal ?? '',
          motto: prev.userProfile?.motto,
          whyItMatters: clean.whyItMatters || undefined,
          bestFocusTime: clean.bestFocusTime || undefined,
          avatarAccent: prev.userProfile?.avatarAccent ?? 'emerald',
          dailyFocusTargetMinutes: prev.userProfile?.dailyFocusTargetMinutes ?? 60,
          onboardingCompleted: prev.userProfile?.onboardingCompleted ?? true,
          tutorialDismissed: prev.userProfile?.tutorialDismissed,
          createdAt: prev.userProfile?.createdAt || prev.activeDateIso,
          workSchedule: prev.userProfile?.workSchedule,
          saturnMemory: clean,
        },
      }));
      showToast({
        title: clean.enabled ? 'Saturn memory saved' : 'Saturn memory paused',
        detail: clean.enabled
          ? 'Updates are saved locally and included in JSON backups.'
          : 'Saturn will rely only on live schedule data until turned back on.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleToggleMorningNote = useCallback(() => {
    playToggleSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        morningNoteEnabled: prev.preferences.morningNoteEnabled === false,
      },
    }));
  }, []);

  const handleToggleEveningNote = useCallback(() => {
    playToggleSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        eveningNoteEnabled: prev.preferences.eveningNoteEnabled === false,
      },
    }));
  }, []);

  const handleDismissDailyNote = useCallback((kind: 'morning' | 'evening') => {
    playTapSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        ...(kind === 'morning'
          ? { dismissedMorningNoteDateIso: prev.activeDateIso }
          : { dismissedEveningNoteDateIso: prev.activeDateIso }),
      },
    }));
  }, []);

  const handleSaveWeeklyReflectionNote = useCallback(
    (text: string) => {
      const cleaned = text.trim().slice(0, 600);
      if (!cleaned) return;
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      setState((prev) => {
        const weekKey = getStartOfWeekIso(prev.activeDateIso);
        const existing = prev.weeklyReviewNotes?.[weekKey] ?? '';
        const merged = existing.trim() ? `${existing.trim()}\n${cleaned}` : cleaned;
        return {
          ...prev,
          weeklyReviewNotes: {
            ...(prev.weeklyReviewNotes ?? {}),
            [weekKey]: merged,
          },
        };
      });
      showToast({
        title: 'Reflection saved',
        detail: 'Added to this week’s review note in your Timetable.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleStartComeback = useCallback(
    (plan: ComebackPlan) => {
      const current = latestStateRef.current;
      const liveNow = new Date();
      const targetShelf =
        current.shelves.find((s) => s.id !== PINNED_ROUTINE_SHELF_ID) ?? current.shelves[0];
      if (!targetShelf) return;

      undoSnapshotRef.current = {
        shelves: current.shelves,
        tasks: current.tasks,
        pinnedGoals: current.pinnedGoals ?? [],
        weeklyReviewNotes: current.weeklyReviewNotes,
        userProfile: current.userProfile,
      };

      const startTime = findNextAvailableGapStart(
        current.tasks,
        liveNow,
        plan.suggestedMinutes,
        current.userProfile?.workSchedule ?? null,
      );
      const restartTitle = `${plan.suggestedTitle} (${plan.suggestedMinutes}m restart)`;
      const newTask = createTask(restartTitle, startTime, targetShelf.id, {
        estimatedMinutes: plan.suggestedMinutes,
      });

      playAddSfx(current.preferences.soundEnabled);
      setState((prev) => ({
        ...prev,
        tasks: sortTasksByTime([...prev.tasks, newTask]),
        shelves: openOnlyShelf(prev.shelves, targetShelf.id),
      }));
      setFocusTaskId(newTask.id);
      setFocusSecondsLeft(plan.suggestedMinutes * 60);
      setIsFocusRunning(false);
      setActiveTab('focus');
      showToast({
        title: `${plan.suggestedMinutes}m restart ready`,
        detail: `Scheduled "${restartTitle}" inside your free window.`,
        tone: 'emerald',
        actionLabel: 'Undo',
        onAction: handleUndoPlan,
      });
    },
    [handleUndoPlan, showToast],
  );

  const handleConfirmPending = useCallback(() => {
    if (!pendingConfirm) return;
    const { actions, replyText, liveNow } = pendingConfirm;
    setPendingConfirm(null);
    executeAndReportCompanionActions(actions, replyText, liveNow);
  }, [executeAndReportCompanionActions, pendingConfirm]);

  const handleCancelPending = useCallback(() => {
    if (!pendingConfirm) return;
    playTapSfx(latestStateRef.current.preferences.soundEnabled);
    setPendingConfirm(null);
    appendCompanionMessage(
      'assistant',
      'No problem — I left everything as it was.',
    );
  }, [appendCompanionMessage, pendingConfirm]);

  const handleSetThemeMode = useCallback((nextTheme: ThemeMode) => {
    playThemeSwitchSfx(latestStateRef.current.preferences.soundEnabled);
    if (!latestStateRef.current.preferences.liteEffects) {
      setThemeTransitioning(true);
      if (themeVeilTimerRef.current !== null) window.clearTimeout(themeVeilTimerRef.current);
      themeVeilTimerRef.current = window.setTimeout(() => {
        setThemeTransitioning(false);
        themeVeilTimerRef.current = null;
      }, 290);
    }
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        themeMode: nextTheme,
      },
    }));
  }, []);

  const handleSetDarkGlowIntensity = useCallback((nextGlow: DarkGlowIntensity) => {
    playThemeSwitchSfx(latestStateRef.current.preferences.soundEnabled);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        darkGlowIntensity: nextGlow,
      },
    }));
  }, []);

  const handleSetSaturnStyle = useCallback((nextStyle: SaturnStyle) => {
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        saturnStyle: nextStyle,
      },
    }));
  }, []);

  const handleSaveWorkSchedule = useCallback(
    (nextSchedule: WorkSchedule) => {
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      setState((prev) => ({
        ...prev,
        userProfile: {
          name: prev.userProfile?.name ?? '',
          mainGoal: prev.userProfile?.mainGoal ?? '',
          motto: prev.userProfile?.motto,
          whyItMatters: prev.userProfile?.whyItMatters,
          bestFocusTime: prev.userProfile?.bestFocusTime,
          avatarAccent: prev.userProfile?.avatarAccent ?? 'slate',
          dailyFocusTargetMinutes: prev.userProfile?.dailyFocusTargetMinutes ?? 60,
          onboardingCompleted: prev.userProfile?.onboardingCompleted ?? true,
          tutorialDismissed: prev.userProfile?.tutorialDismissed,
          createdAt: prev.userProfile?.createdAt || prev.activeDateIso,
          workSchedule: nextSchedule,
          saturnMemory: prev.userProfile?.saturnMemory,
        },
      }));
      showToast({
        title: nextSchedule.enabled ? `${nextSchedule.label} schedule saved` : 'Working hours cleared',
        detail: nextSchedule.enabled
          ? 'Tasks and Saturn plans will now stay inside your free slots.'
          : 'Your full day is open for planning.',
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handlePinMainGoalFromProfile = useCallback(
    (goalTitle: string) => {
      const cleaned = goalTitle.trim().slice(0, 96);
      if (!cleaned) return;
      setState((prev) => {
        const existing = (prev.pinnedGoals ?? []).some(
          (g) => g.pinned && g.title.trim().toLowerCase() === cleaned.toLowerCase(),
        );
        if (existing) return prev;
        playGoalPinSfx(prev.preferences.soundEnabled);
        const created = createPinnedGoal({
          title: cleaned,
          time: '09:00',
          durationMinutes: 45,
          goalTag: 'Main Goal',
          recurrence: 'daily',
          phase: 'days_1_30',
          pinned: true,
          createdDateIso: prev.activeDateIso,
        });
        const nextGoals = sortPinnedGoals([...(prev.pinnedGoals ?? []), created]);
        const synced = syncPinnedRoutineShelf(
          prev.shelves,
          prev.tasks,
          nextGoals,
          prev.activeDateIso,
        );
        return {
          ...prev,
          pinnedGoals: nextGoals,
          shelves: synced.shelves,
          tasks: synced.tasks,
        };
      });
      showToast({
        title: 'Main goal pinned',
        detail: `"${cleaned}" now appears on your Timetable & Pinned Routine.`,
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleSelectSoundPack = useCallback((pack: SoundPackId) => {
    setSfxPack(pack);
    setState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        soundPack: pack,
      },
    }));
    playSoundPackPreview(pack, latestStateRef.current.preferences.soundEnabled);
  }, []);

  const handlePreviewSoundPack = useCallback((pack: SoundPackId) => {
    playSoundPackPreview(pack, latestStateRef.current.preferences.soundEnabled);
  }, []);

  const handleTestNotification = useCallback(async () => {
    playScheduleAlert(latestStateRef.current.preferences.soundEnabled);
    let sentDesktop = false;
    const permission = await requestNotificationPermission();
    if (permission === 'granted') {
      sentDesktop = sendDesktopNotification(
        'Task Library Reminder',
        'Notifications are ready for your scheduled routines.',
      );
    }
    showToast({
      title: sentDesktop ? 'Desktop & in-app popup sent' : 'In-app test reminder',
      detail: sentDesktop
        ? 'Look for the system notification banner.'
        : 'In-app reminders are active for your scheduled tasks.',
      tone: sentDesktop ? 'emerald' : 'indigo',
    });
  }, [showToast]);

  const handleExportData = useCallback(() => {
    try {
      const payload = JSON.stringify(latestStateRef.current, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `the-library-backup-${latestStateRef.current.activeDateIso}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      showToast({
        title: 'Backup exported',
        detail: 'Saved your profile, memory, goals, shelves, and history as JSON.',
        tone: 'emerald',
      });
    } catch {
      showToast({
        title: 'Export unavailable',
        detail: 'Could not generate a JSON download in this browser.',
        tone: 'amber',
      });
    }
  }, [showToast]);

  const handleImportData = useCallback(
    (rawJson: string) => {
      const current = latestStateRef.current;
      const parsed = parseBackupJson(rawJson, getLocalDateIso(new Date()));
      if (!parsed.ok) {
        playBlockedSfx(current.preferences.soundEnabled);
        showToast({
          title: 'Could not restore backup',
          detail: parsed.error,
          tone: 'amber',
        });
        return;
      }
      undoSnapshotRef.current = {
        shelves: current.shelves,
        tasks: current.tasks,
        pinnedGoals: current.pinnedGoals ?? [],
        weeklyReviewNotes: current.weeklyReviewNotes,
        userProfile: current.userProfile,
      };
      const synced = syncPinnedRoutineShelf(
        parsed.state.shelves,
        parsed.state.tasks,
        parsed.state.pinnedGoals ?? [],
        parsed.state.activeDateIso,
      );
      setState({
        ...parsed.state,
        shelves: synced.shelves,
        tasks: synced.tasks,
      });
      playCompleteSfx(parsed.state.preferences.soundEnabled);
      showToast({
        title: 'Backup restored',
        detail: 'Your shelves, goals, memory, and history were loaded.',
        tone: 'emerald',
        actionLabel: 'Undo',
        onAction: handleUndoPlan,
      });
    },
    [handleUndoPlan, showToast],
  );

  const handleResetAppData = useCallback(() => {
    playDeleteSfx(latestStateRef.current.preferences.soundEnabled);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access restriction errors
    }
    clearOnboardingSeen();
    clearSavedTourStep();
    const fresh = loadHydratedState(null);
    setState(fresh);
    setQuickAddOpen(false);
    setEditingTask(null);
    setEditingShelf(null);
    setActiveTab('shelves');
    setProfileSubTab('stats');
    setBlockedFutureDate(null);
    setTourStage('welcome');
    showToast({
      title: 'App reset',
      detail: 'Fresh start ready whenever you want to begin.',
      tone: 'indigo',
    });
  }, [showToast]);

  const handleStartTour = useCallback(() => {
    clearSavedTourStep();
    setTourStage('tour');
  }, []);

  const handleSaveProfilePartial = useCallback(
    (patch: {
      name?: string;
      mainGoal?: string;
      libraryId?: string;
      pinHash?: string;
      pinSalt?: string;
    }) => {
      setState((prev) => {
        const existing = prev.userProfile;
        const baseProfile: UserProfile = existing ?? {
          libraryId: patch.libraryId || generateLibraryId(),
          name: '',
          mainGoal: '',
          avatarAccent: 'emerald',
          dailyFocusTargetMinutes: 60,
          onboardingCompleted: false,
          createdAt: prev.activeDateIso,
        };
        const nextName =
          patch.name !== undefined ? patch.name.trim().slice(0, 40) : baseProfile.name;
        const nextGoal =
          patch.mainGoal !== undefined
            ? patch.mainGoal.trim().slice(0, 120)
            : baseProfile.mainGoal;
        const nextMemory =
          patch.name !== undefined && existing?.saturnMemory?.enabled !== false
            ? {
                ...(existing?.saturnMemory ?? { enabled: true }),
                preferredName: nextName,
              }
            : existing?.saturnMemory;

        return {
          ...prev,
          userProfile: {
            ...baseProfile,
            libraryId: patch.libraryId ?? baseProfile.libraryId ?? generateLibraryId(),
            name: nextName,
            mainGoal: nextGoal,
            ...(patch.pinHash ? { pinHash: patch.pinHash } : {}),
            ...(patch.pinSalt ? { pinSalt: patch.pinSalt } : {}),
            ...(nextMemory ? { saturnMemory: nextMemory } : {}),
          },
        };
      });
    },
    [],
  );

  const handleUpdateLeaderboardProfile = useCallback((patch: Partial<UserProfile>) => {
    setState((prev) => {
      const base: UserProfile = prev.userProfile ?? {
        libraryId: generateLibraryId(),
        name: '',
        mainGoal: '',
        avatarAccent: 'emerald',
        dailyFocusTargetMinutes: 60,
        onboardingCompleted: true,
        createdAt: prev.activeDateIso,
      };
      return {
        ...prev,
        userProfile: {
          ...base,
          ...patch,
          libraryId: patch.libraryId ?? base.libraryId ?? generateLibraryId(),
        },
      };
    });
  }, []);

  const handleOfflineLogin = useCallback(
    (record: OfflineIdentityRecord) => {
      const savedRaw =
        typeof window !== 'undefined'
          ? loadUserWorkspaceRaw(window.localStorage, record.libraryId) || record.snapshotJson
          : record.snapshotJson;
      if (savedRaw) {
        try {
          const parsed = JSON.parse(savedRaw) as PersistedAssistantState;
          if (parsed && Array.isArray(parsed.shelves) && Array.isArray(parsed.tasks)) {
            setState({
              ...parsed,
              userProfile: {
                ...(parsed.userProfile ?? {
                  name: record.name,
                  mainGoal: record.mainGoal ?? '',
                  avatarAccent: 'emerald',
                  dailyFocusTargetMinutes: 60,
                  onboardingCompleted: true,
                  createdAt: record.createdAt,
                }),
                libraryId: record.libraryId,
                name: record.name,
                ...(record.pinHash ? { pinHash: record.pinHash } : {}),
                ...(record.pinSalt ? { pinSalt: record.pinSalt } : {}),
              },
            });
          }
        } catch {
          const fresh = loadHydratedState(null);
          setState({
            ...fresh,
            userProfile: {
              name: record.name,
              mainGoal: record.mainGoal ?? '',
              libraryId: record.libraryId,
              avatarAccent: 'emerald',
              dailyFocusTargetMinutes: 60,
              onboardingCompleted: true,
              createdAt: record.createdAt,
              ...(record.pinHash ? { pinHash: record.pinHash } : {}),
              ...(record.pinSalt ? { pinSalt: record.pinSalt } : {}),
            },
          });
        }
      } else {
        const fresh = loadHydratedState(null);
        setState({
          ...fresh,
          userProfile: {
            name: record.name,
            mainGoal: record.mainGoal ?? '',
            libraryId: record.libraryId,
            avatarAccent: 'emerald',
            dailyFocusTargetMinutes: 60,
            onboardingCompleted: true,
            createdAt: record.createdAt,
            ...(record.pinHash ? { pinHash: record.pinHash } : {}),
            ...(record.pinSalt ? { pinSalt: record.pinSalt } : {}),
          },
        });
      }
      if (typeof window !== 'undefined') {
        setActiveAccountId(window.localStorage, record.libraryId);
      }
      markOnboardingSeen();
      clearSavedTourStep();
      setTourStage('closed');
      playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      showToast({
        title: `Welcome back, ${record.name}`,
        detail: `Signed in as ${record.libraryId}`,
        tone: 'emerald',
      });
    },
    [showToast],
  );

  const handleAuthSuccess = useCallback(
    (payload: AuthSuccessPayload) => {
      if (typeof window !== 'undefined') {
        setActiveAccountId(window.localStorage, payload.libraryId);
      }
      const nowIso = new Date().toISOString();
      if (payload.isNewAccount) {
        const fresh = loadHydratedState(null);
        const nextState: PersistedAssistantState = {
          ...fresh,
          userProfile: {
            name: payload.name,
            libraryId: payload.libraryId,
            mainGoal: payload.mainGoal ?? '',
            avatarAccent: 'emerald',
            dailyFocusTargetMinutes: 60,
            onboardingCompleted: false,
            createdAt: nowIso,
            ...(payload.passwordHash ? { pinHash: payload.passwordHash } : {}),
            ...(payload.passwordSalt ? { pinSalt: payload.passwordSalt } : {}),
          },
        };
        setState(nextState);
        if (typeof window !== 'undefined') {
          saveUserWorkspaceRaw(window.localStorage, payload.libraryId, JSON.stringify(nextState));
        }
        saveTourStep(1);
        setTourStage('tour');
        void syncTesterSnapshot(buildTesterSnapshotPayload(nextState));
        showToast({
          title: `Account created · ${payload.libraryId}`,
          detail: payload.offlineOnly
            ? `Saved offline for ${payload.name}. Will sync automatically when online.`
            : `Welcome to Task Library, ${payload.name}!`,
          tone: 'emerald',
        });
      } else {
        const savedRaw =
          typeof window !== 'undefined'
            ? loadUserWorkspaceRaw(window.localStorage, payload.libraryId) ||
              payload.existingRecord?.snapshotJson
            : payload.existingRecord?.snapshotJson;
        let nextState: PersistedAssistantState;
        if (savedRaw) {
          try {
            const parsed = JSON.parse(savedRaw) as PersistedAssistantState;
            nextState =
              parsed && Array.isArray(parsed.shelves) && Array.isArray(parsed.tasks)
                ? {
                    ...parsed,
                    userProfile: {
                      ...(parsed.userProfile ?? {
                        name: payload.name,
                        mainGoal: payload.mainGoal ?? '',
                        avatarAccent: 'emerald',
                        dailyFocusTargetMinutes: 60,
                        onboardingCompleted: true,
                        createdAt: nowIso,
                      }),
                      libraryId: payload.libraryId,
                      name: payload.name,
                      ...(payload.passwordHash ? { pinHash: payload.passwordHash } : {}),
                      ...(payload.passwordSalt ? { pinSalt: payload.passwordSalt } : {}),
                    },
                  }
                : loadHydratedState(null);
          } catch {
            nextState = loadHydratedState(null);
          }
        } else {
          const fresh = loadHydratedState(null);
          nextState = {
            ...fresh,
            userProfile: {
              name: payload.name,
              libraryId: payload.libraryId,
              mainGoal: payload.mainGoal ?? '',
              avatarAccent: 'emerald',
              dailyFocusTargetMinutes: 60,
              onboardingCompleted: true,
              createdAt: nowIso,
              ...(payload.passwordHash ? { pinHash: payload.passwordHash } : {}),
              ...(payload.passwordSalt ? { pinSalt: payload.passwordSalt } : {}),
            },
          };
        }
        setState(nextState);
        markOnboardingSeen();
        clearSavedTourStep();
        setTourStage('closed');
        setActiveTab('shelves');
        void syncTesterSnapshot(buildTesterSnapshotPayload(nextState));
        showToast({
          title: `Welcome back, ${payload.name}`,
          detail: `Signed in as ${payload.libraryId}`,
          tone: 'emerald',
        });
      }
    },
    [showToast],
  );

  const handleLogoutAccount = useCallback(() => {
    const current = latestStateRef.current;
    if (typeof window !== 'undefined' && current.userProfile?.libraryId) {
      const libId = current.userProfile.libraryId;
      const serialized = JSON.stringify(current);
      saveUserWorkspaceRaw(window.localStorage, libId, serialized);
      const records = loadOfflineIdentities(window.localStorage);
      const updated = records.map((r) =>
        r.libraryId === libId
          ? {
              ...r,
              name: current.userProfile?.name || r.name,
              canonicalName: normalizeUniqueName(current.userProfile?.name || r.name),
              mainGoal: current.userProfile?.mainGoal || r.mainGoal,
              saturnAvatar: current.preferences.saturnAvatar || r.saturnAvatar,
              updatedAt: new Date().toISOString(),
              snapshotJson: serialized.length < 400_000 ? serialized : r.snapshotJson,
            }
          : r,
      );
      saveOfflineIdentities(window.localStorage, updated);
      setActiveAccountId(window.localStorage, null);
    }
    void logoutServerAccount();
    clearSavedTourStep();
    clearOnboardingSeen();
    setState(loadHydratedState(null));
    setActiveTab('shelves');
    setTourStage('welcome');
    showToast({
      title: 'Logged out safely',
      detail: 'Your isolated workspace stays saved on this device.',
      tone: 'indigo',
    });
  }, [showToast]);

  const handleChangePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
    ): Promise<{ ok: true; message: string } | { ok: false; error: string }> => {
      const libId = latestStateRef.current.userProfile?.libraryId;
      const serverRes = await changeServerPassword({ currentPassword, newPassword });
      if (!serverRes.ok && !serverRes.offline) {
        return { ok: false, error: serverRes.error };
      }
      const nextSalt = generatePinSalt();
      const nextHash = await hashOfflinePin(newPassword.trim(), nextSalt);
      if (typeof window !== 'undefined' && libId) {
        const records = loadOfflineIdentities(window.localStorage);
        const updated = records.map((r) =>
          r.libraryId === libId
            ? {
                ...r,
                passwordSalt: nextSalt,
                passwordHash: nextHash,
                pinSalt: nextSalt,
                pinHash: nextHash,
                updatedAt: new Date().toISOString(),
              }
            : r,
        );
        saveOfflineIdentities(window.localStorage, updated);
      }
      setState((prev) => ({
        ...prev,
        userProfile: prev.userProfile
          ? { ...prev.userProfile, pinSalt: nextSalt, pinHash: nextHash }
          : prev.userProfile,
      }));
      return {
        ok: true,
        message: serverRes.ok
          ? 'Password updated online & on this device.'
          : 'Password updated on this device (offline).',
      };
    },
    [],
  );

  const handleCreateTourFirstGoal = useCallback(
    (input: { title: string; time: string; durationMinutes: number }) => {
      handleAddPinnedGoal({
        title: input.title,
        time: input.time,
        durationMinutes: input.durationMinutes,
        recurrence: 'daily',
        phase: 'days_1_30',
      });
    },
    [handleAddPinnedGoal],
  );

  const handleFinishTour = useCallback(
    (opts: { skipped: boolean }) => {
      if (!opts.skipped) {
        playCompleteSfx(latestStateRef.current.preferences.soundEnabled);
      }
      markOnboardingSeen();
      clearSavedTourStep();
      setState((prev) => ({
        ...prev,
        userProfile: prev.userProfile
          ? {
              ...prev.userProfile,
              onboardingCompleted: true,
              tutorialDismissed: true,
            }
          : {
              name: '',
              mainGoal: '',
              avatarAccent: 'emerald',
              dailyFocusTargetMinutes: 60,
              onboardingCompleted: true,
              tutorialDismissed: true,
              createdAt: prev.activeDateIso,
            },
      }));
      setTourStage('closed');
      setQuickAddOpen(false);
    },
    [],
  );

  const handleReplayTour = useCallback(() => {
    playSheetOpenSfx(latestStateRef.current.preferences.soundEnabled);
    clearSavedTourStep();
    setActiveTab('shelves');
    setTourStage('welcome');
  }, []);

  const handleToggleNotifications = useCallback(async () => {
    playToggleSfx(state.preferences.soundEnabled);

    if (state.preferences.notificationsEnabled) {
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          notificationsEnabled: false,
        },
      }));
      return;
    }

    const permission = await requestNotificationPermission();
    if (permission === 'granted') {
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          notificationsEnabled: true,
        },
      }));
      showToast({
        title: 'Desktop alerts enabled',
        detail: 'You will be notified when a task reaches its time.',
        tone: 'indigo',
      });
    } else if (permission === 'denied') {
      showToast({
        title: 'Notifications blocked',
        detail: 'Allow notifications in browser settings for desktop alerts.',
        tone: 'amber',
      });
    } else {
      setState((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          notificationsEnabled: true,
        },
      }));
      showToast({
        title: 'In-app alerts active',
        detail: 'Toast reminders enabled for scheduled tasks.',
        tone: 'indigo',
      });
    }
  }, [state.preferences.notificationsEnabled, state.preferences.soundEnabled, showToast]);

  const hourNow = now.getHours();
  const isLateNightDarkOak =
    themeMode === 'dark' && (hourNow >= 21 || hourNow < 5);
  const resolvedSaturnMoment: SaturnMoment =
    saturnMoment !== 'none'
      ? saturnMoment
      : isLateNightDarkOak
        ? 'nightcap'
        : 'none';
  const saturnMood = deriveSaturnMood({
    totalTasks: stats.total,
    completedTasks: stats.completed,
    activeStreak: companionContext.activeStreak,
    overdueCount: plannerIssues.filter((i) => i.kind === 'overdue').length,
    hour: hourNow,
    isFocusRunning,
    isLateNightDarkOak,
    isChatting,
    isSpeaking,
    activeReaction: resolvedSaturnMoment,
  });

  return (
    <div
      className={`min-h-screen text-[#3E3328] dark:text-[#DDD2C1] flex flex-col ${
        liteEffects ? 'lite-effects' : ''
      } ${!isPageVisible ? 'effects-paused' : ''}`}
    >
      {themeTransitioning && !liteEffects && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[95] pointer-events-none bg-[#12161E] theme-dim-veil"
        />
      )}
      {/* Single persistent royalty-free music audio stream */}
      <audio
        ref={audioRef}
        src={activeTrack.streamUrl}
        loop
        preload="none"
        onWaiting={() => setIsMusicBuffering(true)}
        onCanPlay={() => setIsMusicBuffering(false)}
        onPlay={() => {
          setIsMusicPlaying(true);
          setIsMusicBuffering(false);
        }}
        onPause={() => {
          setIsMusicPlaying(false);
          setIsMusicBuffering(false);
        }}
        onError={() => {
          setIsMusicPlaying(false);
          setIsMusicBuffering(false);
          setMusicError('Unable to stream this track right now.');
        }}
      />

      <AppShell
        activeTab={activeTab}
        activeDateIso={state.activeDateIso}
        completedCount={stats.completed}
        totalCount={stats.total}
        isMusicPlaying={isMusicPlaying}
        isFocusRunning={isFocusRunning}
        plannerIssuesCount={plannerIssues.length}
        userProfile={state.userProfile}
        onSelectTab={handleSelectTab}
        onOpenQuickAdd={() =>
          handleOpenAddDrawer(activeTab === 'timetable' ? 'primary' : 'secondary', null)
        }
        onOpenProfileDrawer={() => handleSelectTab('profile')}
        onOpenSaturnDrawer={() => {
          playCosmicPulseSfx(state.preferences.soundEnabled);
          setOrbiterDrawerOpen(false);
          setSaturnDrawerOpen(true);
        }}
        onOpenOrbiterDrawer={() => {
          playCosmicPulseSfx(state.preferences.soundEnabled);
          setSaturnDrawerOpen(false);
          setOrbiterDrawerOpen(true);
        }}
      >
        {activeTab === 'shelves' && (
          <ShelvesView
            activeDateIso={state.activeDateIso}
            now={now}
            userName={state.userProfile?.name}
            shelves={state.shelves}
            tasks={sortedTasks}
            pinnedGoals={pinnedGoals}
            nextPendingTask={nextPendingTask}
            searchQuery={searchQuery}
            filterMode={filterMode}
            onSearchChange={setSearchQuery}
            onChangeFilter={(mode) => {
              playFilterSfx(state.preferences.soundEnabled);
              setFilterMode(mode);
            }}
            onToggleComplete={handleToggleComplete}
            onEditTask={(task) => {
              playSheetOpenSfx(state.preferences.soundEnabled);
              setEditingTask(task);
            }}
            onEditPinnedGoal={(goalId) => {
              setExternalEditGoalId(goalId);
              setActiveTab('timetable');
            }}
            onAddTaskToShelf={(shelfId) => handleOpenAddDrawer('secondary', shelfId)}
            onManageShelf={(shelf) => {
              playSheetOpenSfx(state.preferences.soundEnabled);
              setEditingShelf(shelf);
            }}
            onNewShelf={() => handleOpenAddDrawer('shelf', null)}
            onOpenFocus={() => handleSelectTab('focus')}
            onOpenTimetable={() => handleSelectTab('timetable')}
          />
        )}

        {activeTab === 'timetable' && (
          <PlannerBoard
            now={now}
            activeDateIso={state.activeDateIso}
            pinnedGoals={pinnedGoals}
            shelves={state.shelves}
            tasks={sortedTasks}
            workSchedule={workSchedule}
            customTemplates={customTemplates}
            viewMode={state.preferences.timetableViewMode ?? 'weekly'}
            sprintStartIso={
              state.preferences.sprintStartDateIso ?? getStartOfWeekIso(state.activeDateIso)
            }
            weeklyReviewNotes={state.weeklyReviewNotes ?? {}}
            externalEditGoalId={externalEditGoalId}
            onExternalEditClosed={() => setExternalEditGoalId(null)}
            onChangeViewMode={handleChangeTimetableViewMode}
            onToggleGoalDate={handleToggleGoalDate}
            onUpdateGoal={handleUpdatePinnedGoal}
            onDeleteGoal={handleDeletePinnedGoal}
            onOpenPinGoal={handleOpenPinGoalSheet}
            onChangeReviewNote={handleChangeWeeklyReviewNote}
            onPreviewConflictFixes={handlePreviewConflictFixes}
            onApplyTemplate={handleApplyTemplate}
            onSaveTodayTemplate={handleSaveTodayTemplate}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
            onBlockedFutureDate={handleBlockedFutureDate}
            onTapSfx={() => playTapSfx(state.preferences.soundEnabled)}
            myLibraryId={profileForPanel.libraryId ?? null}
            onBorrowBook={(book) => {
              setState((prev) => {
                const shelf = createShelf(book.title.slice(0, 32), 'Borrowed', 'indigo');
                const createdTasks = book.tasks.map((t) =>
                  createTask(t.title, t.time || '09:00', shelf.id, {
                    estimatedMinutes: t.durationMinutes || 30,
                    recurrence: 'once',
                    priority: 'normal',
                    scheduledDateIso: prev.activeDateIso,
                  }),
                );
                return {
                  ...prev,
                  shelves: openOnlyShelf([...prev.shelves, shelf], shelf.id),
                  tasks: sortTasksByTime([...prev.tasks, ...createdTasks]),
                };
              });
            }}
            onNotify={handleGalaxyNotify}
            stellarSnapshot={stellarSnapshot}
            pulseNonce={observatoryPulseNonce}
            themeMode={themeMode}
            liteEffects={liteEffects}
            onOpenShowcase={() => setShowcaseOpen(true)}
            onToggleTask={handleToggleComplete}
            soundEnabled={state.preferences.soundEnabled}
          />
        )}

        {activeTab === 'universes' && (
          <GalaxiesHub
            isSignedIn={Boolean(profileForPanel.libraryId)}
            selfLibraryId={profileForPanel.libraryId ?? ''}
            mainGoal={profileForPanel.mainGoal}
            todayTasks={sortedTasks}
            onToggleTask={handleToggleComplete}
            onOpenMemberCard={handleOpenMemberCard}
            onOpenOrbiter={handleOpenOrbiterWithRival}
            onRequireSignIn={handleRequireSignInForSocial}
            onKeeperSaved={handleKeeperSaved}
            onFirstGalaxyJoined={handleFirstGalaxyJoined}
            composerPrefill={galaxyComposerPrefill}
            onClearComposerPrefill={() => setGalaxyComposerPrefill(null)}
            preferredTab={preferredGalaxyTab}
            onNotify={handleGalaxyNotify}
            leaderboardSlot={
              <LeaderboardView
                profile={profileForPanel}
                score={libraryScore}
                tasksCompleted={
                  state.tasks.filter((t) => t.completed).length +
                  state.history.reduce((sum, h) => sum + (h.completedTasks || 0), 0)
                }
                focusMinutes={
                  state.todayFocusMinutes +
                  state.history.reduce((sum, h) => sum + (h.focusMinutes || 0), 0)
                }
                activeStreak={companionContext.activeStreak}
                saturnAvatar={saturnAvatar}
                liteEffects={liteEffects}
                currentTasks={state.tasks}
                onUpdateProfile={handleUpdateLeaderboardProfile}
                onSelectSaturnAvatar={handleSelectSaturnAvatar}
                onOfflineLogin={handleOfflineLogin}
                onNotify={(title, detail, tone = 'emerald') =>
                  showToast({ title, detail: detail ?? '', tone })
                }
              />
            }
          />
        )}

        {activeTab === 'focus' && (
          <FocusView
            focusMinutes={state.preferences.focusMinutes}
            focusSecondsLeft={focusSecondsLeft}
            isFocusRunning={isFocusRunning}
            todayFocusMinutes={state.todayFocusMinutes}
            dailyFocusTargetMinutes={profileForPanel.dailyFocusTargetMinutes ?? 60}
            openTasks={openTasks}
            activeTaskId={focusTaskId ?? nextPendingTask?.id ?? null}
            onSelectActiveTask={setFocusTaskId}
            onSelectFocusMinutes={handleSelectFocusMinutes}
            onToggleFocusRunning={handleToggleFocusRunning}
            onResetFocusTimer={handleResetFocusTimer}
            activeTrack={activeTrack}
            isMusicPlaying={isMusicPlaying}
            isMusicBuffering={isMusicBuffering}
            musicError={musicError}
            volume={musicVolume}
            onChangeVolume={setMusicVolume}
            onToggleMusicPlay={handleToggleMusicPlay}
            onPauseMusic={handlePauseMusic}
            onSelectTrack={handleSelectTrackId}
            onStepTrack={(dir) => handleStepTrack(dir)}
            quietMode={Boolean(state.preferences.quietModeDuringFocus)}
            onToggleQuietMode={handleToggleQuietMode}
            completedSessionMinutes={completedSessionMinutes}
            onDismissCompletedSession={() => setCompletedSessionMinutes(null)}
            onShareStory={(mins) => {
              setGalaxyComposerPrefill({
                mode: 'story',
                text: `Finished a ${mins}m focused session!`,
              });
              setActiveTab('universes');
            }}
            onOpenMoments={() => {
              setProfileSubTab('moments');
              setActiveTab('profile');
            }}
            liteEffects={liteEffects}
            saturnAvatar={saturnAvatar}
            saturnMood={saturnMood}
            onSaturnReaction={handleSaturnReaction}
            onTapPurr={handleSaturnPurr}
            onSleepNotice={handleSaturnSleepNotice}
          />
        )}

        {activeTab === 'assistant' && (
          <AssistantPanel
            context={companionContext}
            quickCommands={personalizedQuickCommands}
            messages={companionMessages}
            isChatting={isChatting}
            isGeneratingPlan={isGeneratingPlan}
            isSpeaking={isSpeaking}
            isBusyVoice={isBusyVoice}
            voiceStatus={voiceStatus}
            voicePreset={state.preferences.voicePreset}
            onSelectVoicePreset={handleSelectVoicePreset}
            saturnStyle={saturnStyle}
            onSelectSaturnStyle={handleSetSaturnStyle}
            onSendChat={(text) => {
              void handleSendCompanionChat(text);
            }}
            onClearChat={handleClearCompanionChat}
            onSpeakText={speakSoftFemale}
            onStopSpeaking={handleStopSpeaking}
            onBriefing={() => {
              void handleBriefing();
            }}
            onNextTask={handleNextTask}
            onGenerateGoalPlan={(goal, mins) => {
              void handleGenerateGoalPlan(goal, mins);
            }}
            onTapSfx={() => playTapSfx(state.preferences.soundEnabled)}
            dailyNote={activeDailyNote}
            onDismissDailyNote={handleDismissDailyNote}
            onSaveReflectionNote={handleSaveWeeklyReflectionNote}
            comebackPlan={comebackPlan}
            onStartComeback={handleStartComeback}
            pendingConfirm={
              pendingConfirm
                ? { reason: pendingConfirm.reason, summaries: pendingConfirm.summaries }
                : null
            }
            onConfirmPending={handleConfirmPending}
            onCancelPending={handleCancelPending}
            liteEffects={liteEffects}
            saturnMoment={resolvedSaturnMoment}
            saturnAvatar={saturnAvatar}
            saturnMood={saturnMood}
            onSelectSaturnAvatar={handleSelectSaturnAvatar}
            onSaturnReaction={handleSaturnReaction}
            onTapPurr={handleSaturnPurr}
            onSleepNotice={handleSaturnSleepNotice}
            inviteLocked={Boolean(accessStatus?.required && !accessStatus.authenticated)}
            testerLabel={accessStatus?.label ?? null}
            onOpenAccessGate={() => setAccessGateOpen(true)}
            onRankSnapshotLoaded={setSaturnRankSnapshot}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileHub
            activeSubTab={profileSubTab}
            onChangeSubTab={(sub) => {
              playNavTabSfx(state.preferences.soundEnabled);
              setProfileSubTab(sub);
            }}
            activeDateIso={state.activeDateIso}
            profile={profileForPanel}
            pinnedGoals={pinnedGoals}
            shelves={state.shelves}
            tasks={state.tasks}
            todayFocusMinutes={state.todayFocusMinutes}
            perShelfStats={stats.perShelf}
            history={state.history}
            soundEnabled={state.preferences.soundEnabled}
            soundPack={soundPack}
            notificationsEnabled={state.preferences.notificationsEnabled}
            notificationMode={notificationMode}
            liteEffects={liteEffects}
            themeMode={themeMode}
            darkGlowIntensity={darkGlowIntensity}
            saturnStyle={saturnStyle}
            morningNoteEnabled={morningNoteEnabled}
            eveningNoteEnabled={eveningNoteEnabled}
            onSaveProfile={handleSaveProfile}
            onSaveSaturnMemory={handleSaveSaturnMemory}
            onSaveWorkSchedule={handleSaveWorkSchedule}
            onPinMainGoal={handlePinMainGoalFromProfile}
            onDeleteHistoryDay={handleDeleteHistoryDay}
            onClearHistory={handleClearHistory}
            onToggleSound={handleToggleSound}
            onSelectSoundPack={handleSelectSoundPack}
            onPreviewSoundPack={handlePreviewSoundPack}
            onToggleNotifications={handleToggleNotifications}
            onTestNotification={handleTestNotification}
            onSetNotificationMode={handleSetNotificationMode}
            onToggleLiteEffects={handleToggleLiteEffects}
            onSetThemeMode={handleSetThemeMode}
            onSetDarkGlowIntensity={handleSetDarkGlowIntensity}
            onSetSaturnStyle={handleSetSaturnStyle}
            onToggleMorningNote={handleToggleMorningNote}
            onToggleEveningNote={handleToggleEveningNote}
            onReplayTour={handleReplayTour}
            unlockedPlanetsCount={stellarSnapshot.unlockedCount}
            onOpenShowcase={() => setShowcaseOpen(true)}
            onExportData={handleExportData}
            onImportData={handleImportData}
            onResetAppData={handleResetAppData}
            testerLabel={accessStatus?.required && accessStatus.authenticated ? accessStatus.label : null}
            onLogoutTester={handleLogoutTester}
            onLogoutAccount={handleLogoutAccount}
            onChangePassword={handleChangePassword}
            betaSyncConsent={betaSyncConsent}
            onToggleBetaSync={handleToggleBetaSync}
          />
        )}
      </AppShell>

      {/* Responsive Drawers (z-50): Delete Pinned in Header, Save Pinned in Footer */}
      <QuickAddDrawer
        open={quickAddOpen}
        shelves={state.shelves}
        defaultTab={quickAddTab}
        defaultShelfId={quickAddShelfId}
        defaultPhase={quickAddDefaultPhase}
        onClose={() => {
          playSheetCloseSfx(state.preferences.soundEnabled);
          setQuickAddOpen(false);
        }}
        onAddPinnedGoal={handleAddPinnedGoal}
        onAddTask={handleAddTask}
        onCreateShelf={handleCreateShelf}
        liteEffects={liteEffects}
      />

      <TaskEditorDrawer
        task={editingTask}
        shelves={state.shelves}
        onClose={() => {
          playSheetCloseSfx(state.preferences.soundEnabled);
          setEditingTask(null);
        }}
        onSave={handleUpdateTask}
        onDelete={handleDeleteTask}
      />

      <ShelfEditorDrawer
        shelf={editingShelf}
        taskCount={
          editingShelf
            ? state.tasks.filter((t) => t.shelfId === editingShelf.id).length
            : 0
        }
        canDelete={
          state.shelves.filter((s) => !s.isSystemPinned).length > 1
        }
        onClose={() => {
          playSheetCloseSfx(state.preferences.soundEnabled);
          setEditingShelf(null);
        }}
        onSave={handleUpdateShelf}
        onDelete={handleDeleteShelf}
      />

      <BlueprintPreviewSheet
        blueprint={activeBlueprint}
        existingTasks={state.tasks}
        now={now}
        workSchedule={workSchedule}
        onClose={() => {
          playSheetCloseSfx(state.preferences.soundEnabled);
          setActiveBlueprint(null);
        }}
        onChangeBlueprint={setActiveBlueprint}
        onEmbed={handleEmbedBlueprint}
        onSpeakSummary={(summary) => speakSoftFemale(summary, 'Reading plan summary...')}
      />

      {/* Modals & Guards (z-70 Tour -> z-80 Future Guard -> z-90 Toast) */}
      <WelcomeTutorial
        stage={tourStage}
        initialName={state.userProfile?.name ?? ''}
        initialGoal={state.userProfile?.mainGoal ?? ''}
        initialLibraryId={state.userProfile?.libraryId}
        soundEnabled={state.preferences.soundEnabled}
        liteEffects={liteEffects}
        themeMode={themeMode}
        onStartTour={handleStartTour}
        onNavigateTab={setActiveTab}
        onSaveProfilePartial={handleSaveProfilePartial}
        onOfflineLogin={handleOfflineLogin}
        onAuthSuccess={handleAuthSuccess}
        onSetThemeMode={handleSetThemeMode}
        onToggleSound={handleToggleSound}
        onCreateFirstGoal={handleCreateTourFirstGoal}
        onFinish={handleFinishTour}
      />

      <FutureDateModal
        blocked={blockedFutureDate}
        todayIso={state.activeDateIso}
        onClose={() => setBlockedFutureDate(null)}
      />

      <TesterAccessGate
        open={accessGateOpen}
        inviteRequired={Boolean(accessStatus?.required)}
        themeMode={themeMode}
        onVerified={handleAccessVerified}
        onClose={() => setAccessGateOpen(false)}
      />

      {/* Dedicated Slide-Over Drawers: Orbiter, Saturn & Global Member Card */}
      <OverlaySheet
        open={orbiterDrawerOpen}
        onClose={() => setOrbiterDrawerOpen(false)}
        title="Orbiter"
        subtitle="Rival races, Flight Plan & Binary Stars"
        widthClass="sm:max-w-[580px]"
      >
        <OrbiterPanel
          existingTasks={state.tasks}
          workSchedule={workSchedule}
          localFallbackXp={libraryScore.totalXp}
          initialRivalId={selectedOrbiterRivalId}
          onAskSaturnRival={handleAskSaturnRival}
          onJumpToRanks={() => {
            setOrbiterDrawerOpen(false);
            setPreferredGalaxyTab((prev) => ({ tab: 'ranks', nonce: (prev?.nonce ?? 0) + 1 }));
            setActiveTab('universes');
            playCosmicWarpSfx(state.preferences.soundEnabled);
          }}
          onConfirmFlightPlan={(blocks) => {
            setState((prev) => {
              let nextShelves = prev.shelves;
              let targetShelfId = prev.shelves[0]?.id;
              if (!targetShelfId) {
                const shelf = createShelf('Flight Plan', 'Flexible', 'indigo');
                nextShelves = [shelf];
                targetShelfId = shelf.id;
              }
              const createdTasks = blocks.map((b) =>
                createTask(b.title, b.time, targetShelfId!, {
                  estimatedMinutes: b.durationMinutes,
                  recurrence: 'once',
                  priority: b.kind === 'goal' ? 'core' : 'normal',
                  scheduledDateIso: prev.activeDateIso,
                }),
              );
              return {
                ...prev,
                shelves: openOnlyShelf(nextShelves, targetShelfId!),
                tasks: sortTasksByTime([...prev.tasks, ...createdTasks]),
              };
            });
          }}
          onNotify={(title, detail, tone = 'emerald') =>
            showToast({ title, detail: detail ?? '', tone })
          }
        />
      </OverlaySheet>

      <OverlaySheet
        open={saturnDrawerOpen}
        onClose={() => setSaturnDrawerOpen(false)}
        title="Saturn"
        subtitle="Your calm study companion"
        widthClass="sm:max-w-[580px]"
      >
        <AssistantPanel
          context={companionContext}
          quickCommands={personalizedQuickCommands}
          messages={companionMessages}
          isChatting={isChatting}
          isGeneratingPlan={isGeneratingPlan}
          isSpeaking={isSpeaking}
          isBusyVoice={isBusyVoice}
          voiceStatus={voiceStatus}
          voicePreset={state.preferences.voicePreset}
          onSelectVoicePreset={handleSelectVoicePreset}
          saturnStyle={saturnStyle}
          onSelectSaturnStyle={handleSetSaturnStyle}
          onSendChat={(text) => {
            void handleSendCompanionChat(text);
          }}
          onClearChat={handleClearCompanionChat}
          onSpeakText={speakSoftFemale}
          onStopSpeaking={handleStopSpeaking}
          onBriefing={() => {
            void handleBriefing();
          }}
          onNextTask={handleNextTask}
          onGenerateGoalPlan={(goal, mins) => {
            void handleGenerateGoalPlan(goal, mins);
          }}
          onTapSfx={() => playTapSfx(state.preferences.soundEnabled)}
          dailyNote={activeDailyNote}
          onDismissDailyNote={handleDismissDailyNote}
          onSaveReflectionNote={handleSaveWeeklyReflectionNote}
          comebackPlan={comebackPlan}
          onStartComeback={handleStartComeback}
          pendingConfirm={
            pendingConfirm
              ? { reason: pendingConfirm.reason, summaries: pendingConfirm.summaries }
              : null
          }
          onConfirmPending={handleConfirmPending}
          onCancelPending={handleCancelPending}
          liteEffects={liteEffects}
          saturnMoment={resolvedSaturnMoment}
          saturnAvatar={saturnAvatar}
          saturnMood={saturnMood}
          onSelectSaturnAvatar={handleSelectSaturnAvatar}
          onSaturnReaction={handleSaturnReaction}
          onTapPurr={handleSaturnPurr}
          onSleepNotice={handleSaturnSleepNotice}
          inviteLocked={Boolean(accessStatus?.required && !accessStatus.authenticated)}
          testerLabel={accessStatus?.label ?? null}
          onOpenAccessGate={() => setAccessGateOpen(true)}
          onRankSnapshotLoaded={setSaturnRankSnapshot}
        />
      </OverlaySheet>

      <MemberCardSheet
        libraryId={memberCardId}
        isSignedIn={Boolean(profileForPanel.libraryId)}
        onClose={() => setMemberCardId(null)}
        onOpenOrbiter={handleOpenOrbiterWithRival}
        onRequireSignIn={handleRequireSignInForSocial}
        onNotify={handleGalaxyNotify}
      />

      <CosmicMomentOverlay
        moment={cosmicQueue[0] ?? null}
        queueCount={Math.max(0, cosmicQueue.length - 1)}
        themeMode={themeMode}
        liteEffects={liteEffects}
        soundEnabled={state.preferences.soundEnabled}
        onDismiss={handleDismissCosmicMoment}
        onDisableGuides={handleDisableCosmicGuides}
        onShareMoment={(text) => {
          setGalaxyComposerPrefill({ mode: 'story', text });
          setActiveTab('universes');
        }}
      />

      <CosmicShowcaseModal
        open={showcaseOpen}
        planets={stellarSnapshot.planets}
        luminosityPct={stellarSnapshot.luminosityPct}
        activeStreak={stellarSnapshot.activeStreak}
        lifetimeTasks={stellarSnapshot.lifetimeTasks}
        lifetimeFocusMinutes={stellarSnapshot.lifetimeFocusMinutes}
        themeMode={themeMode}
        liteEffects={liteEffects}
        onClose={() => setShowcaseOpen(false)}
        onReplayGuide={handleReplayGuide}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <OfflineIndicator />
    </div>
  );
}
