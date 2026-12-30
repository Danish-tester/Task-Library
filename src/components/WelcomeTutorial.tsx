import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  LogIn,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppTab, ThemeMode } from '../types/assistant';
import {
  playLampClickSfx,
  playPurrSfx,
  playStarlightChimeSfx,
  playTapSfx,
  playVoiceBlipSfx,
  playWelcomeAmbientSfx,
} from '../services/soundEffects';
import { isValidTime24 } from '../utils/schedule';
import {
  checkLocalNameAvailability,
  generateLibraryId,
  generatePinSalt,
  hashOfflinePin,
  isValidDisplayName,
  loadOfflineIdentities,
  normalizeUniqueName,
  sanitizeDisplayName,
  saveOfflineIdentities,
  validatePasswordStrength,
  type OfflineIdentityRecord,
} from '../utils/leaderboard';
import {
  checkServerNameAvailability,
  loginServerAccount,
  registerServerAccount,
} from '../utils/leaderboardClient';
import { SaturnAvatar, type SaturnMoment } from './SaturnAvatar';

export const ONBOARDING_STORAGE_KEY = 'library_onboarding_seen_v1';
export const TOUR_STEP_STORAGE_KEY = 'library_tour_step_v2';

export type TourStage = 'closed' | 'welcome' | 'tour';

const TOTAL_STEPS = 12;
const AMBITION_PRESETS = ['Study', 'Career', 'Fitness'];
const GOAL_DURATIONS = [15, 25, 45];

const STAR_POSITIONS = [
  { top: '12%', left: '14%', size: 2, delay: '0s' },
  { top: '18%', left: '78%', size: 2.5, delay: '0.4s' },
  { top: '26%', left: '34%', size: 1.8, delay: '0.8s' },
  { top: '31%', left: '62%', size: 2.2, delay: '0.2s' },
  { top: '42%', left: '11%', size: 1.6, delay: '1.1s' },
  { top: '48%', left: '88%', size: 2.4, delay: '0.6s' },
  { top: '57%', left: '24%', size: 2, delay: '1.4s' },
  { top: '63%', left: '73%', size: 1.8, delay: '0.9s' },
  { top: '74%', left: '17%', size: 2.6, delay: '0.3s' },
  { top: '79%', left: '54%', size: 2, delay: '1.2s' },
  { top: '85%', left: '84%', size: 1.8, delay: '0.5s' },
  { top: '15%', left: '49%', size: 2.2, delay: '1.6s' },
  { top: '36%', left: '91%', size: 1.6, delay: '0.7s' },
  { top: '69%', left: '41%', size: 2.2, delay: '1.0s' },
];

interface TourStepDef {
  id: number;
  title: string;
  tab?: AppTab;
  selectors: string[];
  line: (name: string) => string;
  tip: string;
  moment?: SaturnMoment;
}

const TOUR_STEPS: TourStepDef[] = [
  {
    id: 0,
    title: 'Wake up',
    tab: 'shelves',
    selectors: [],
    line: () => "Yawn... hi! I'm Saturn. What should I call you?",
    tip: 'You can change this anytime inside Profile.',
    moment: 'yawn',
  },
  {
    id: 1,
    title: 'Your ambition',
    tab: 'shelves',
    selectors: [],
    line: (name) => (name ? `Nice to meet you, ${name}! What are we focusing on most?` : 'What are we focusing on most?'),
    tip: 'Pick a preset or type your own words.',
    moment: 'none',
  },
  {
    id: 2,
    title: 'Quick Add button',
    tab: 'shelves',
    selectors: ['[data-testid="header-add-btn"]'],
    line: () => 'Tap + Add anytime to pin a primary goal, add a secondary task, or create a new shelf.',
    tip: 'Every shelf header also has its own Add button.',
    moment: 'none',
  },
  {
    id: 3,
    title: 'Pinned Routine',
    tab: 'shelves',
    selectors: ['[data-testid="shelf-section-__pinned_routine__"]', '[data-testid="shelves-view"]'],
    line: () => "Pinned Routine mirrors today's primary goals from your Timetable.",
    tip: 'Ticking a goal in either place automatically ticks both.',
    moment: 'none',
  },
  {
    id: 4,
    title: 'Bookcases & book cards',
    tab: 'shelves',
    selectors: [
      '[data-testid="shelf-section-town"]',
      '[data-testid="shelf-section-personal"]',
      '[data-testid="shelves-search-input"]',
    ],
    line: () => 'Custom bookcases show progress, + Add, live countdowns, overdue stamps, and duration.',
    tip: 'Use search and the All / Open / Done filters to stay focused.',
    moment: 'none',
  },
  {
    id: 5,
    title: 'Dark Oak night mode',
    tab: 'shelves',
    selectors: [],
    line: () => 'Want to see my home?',
    tip: 'You can switch between Classic Light and Dark Oak anytime in Profile.',
    moment: 'nightcap',
  },
  {
    id: 6,
    title: 'Timetable views',
    tab: 'timetable',
    selectors: ['[data-testid="timetable-metrics-strip"]', '[data-testid="timetable-sheet"]'],
    line: () => 'Track Week, Month, and 90 days across Foundation (1–30), Build (31–60), and Mastery (61–90).',
    tip: 'Live Consistency %, Active Streak, and Today Done update automatically. Future dates stay locked.',
    moment: 'none',
  },
  {
    id: 7,
    title: 'Timetable tools',
    tab: 'timetable',
    selectors: ['[data-testid="schedule-health-toggle"]', '[data-testid="planner-board"]'],
    line: () => 'Open Schedule Health for your gap bar, save weekly reflection notes, and reuse Saved Routines.',
    tip: 'Tap Schedule Health anytime to collapse or expand it on phones.',
    moment: 'none',
  },
  {
    id: 8,
    title: 'Focus Sanctuary',
    tab: 'focus',
    selectors: ['[data-testid="focus-view"]'],
    line: () => 'Run calm 15, 25, or 45 minute sessions with gentle background music.',
    tip: 'Music keeps playing smoothly even when you switch tabs.',
    moment: 'focus',
  },
  {
    id: 9,
    title: 'Your first primary goal',
    tab: 'timetable',
    selectors: ['[data-testid="pin-goal-btn"]', '[data-testid="timetable-sheet"]'],
    line: (name) =>
      name
        ? `Let's pin your very first goal together, ${name}.`
        : "Let's pin your very first primary goal together.",
    tip: 'It will appear in both your Timetable and Pinned Routine right away.',
    moment: 'peek',
  },
  {
    id: 10,
    title: 'Commands with Undo',
    tab: 'assistant',
    selectors: ['[data-testid="companion-chat-input"]', '[data-testid="assistant-panel"]'],
    line: () => 'Ask me in plain English — like "Move my study session to 6:30 PM."',
    tip: 'Every change I make comes with Undo, and I ask before deleting multiple items.',
    moment: 'none',
  },
  {
    id: 11,
    title: 'See you around!',
    tab: 'shelves',
    selectors: ['[data-testid="nav-tab-assistant"]', '[data-testid="mobile-nav-assistant"]'],
    line: (name) => `Bye, ${name || 'friend'}! You can find me here.`,
    tip: 'Tap the Saturn tab anytime to bring me right out.',
    moment: 'allDone',
  },
];

export function hasSeenOnboarding(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === 'true';
  } catch {
    return true;
  }
}

export function markOnboardingSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function clearOnboardingSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function loadSavedTourStep(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(TOUR_STEP_STORAGE_KEY);
    if (raw === null) return null;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed >= TOTAL_STEPS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveTourStep(step: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_STEP_STORAGE_KEY, String(step));
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

export function clearSavedTourStep(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOUR_STEP_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors cleanly
  }
}

function findVisibleRect(selectors: string[]): DOMRect | null {
  if (typeof document === 'undefined' || selectors.length === 0) return null;
  for (const sel of selectors) {
    const nodes = document.querySelectorAll(sel);
    for (const el of nodes) {
      if (!(el instanceof HTMLElement)) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) {
        return r;
      }
    }
  }
  return null;
}

function prefersReducedMotionNow(liteEffects: boolean): boolean {
  if (liteEffects) return true;
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface AuthSuccessPayload {
  libraryId: string;
  name: string;
  mainGoal?: string;
  passwordHash?: string;
  passwordSalt?: string;
  isNewAccount: boolean;
  offlineOnly: boolean;
  existingRecord?: OfflineIdentityRecord;
}

interface WelcomeTutorialProps {
  stage: TourStage;
  initialName?: string;
  initialGoal?: string;
  initialLibraryId?: string;
  soundEnabled: boolean;
  liteEffects: boolean;
  themeMode: ThemeMode;
  onStartTour: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onSaveProfilePartial: (patch: {
    name?: string;
    mainGoal?: string;
    libraryId?: string;
    pinHash?: string;
    pinSalt?: string;
  }) => void;
  onOfflineLogin?: (record: OfflineIdentityRecord) => void;
  onAuthSuccess?: (payload: AuthSuccessPayload) => void;
  onSetThemeMode: (mode: ThemeMode) => void;
  onToggleSound: () => void;
  onCreateFirstGoal: (input: {
    title: string;
    time: string;
    durationMinutes: number;
  }) => void;
  onFinish: (opts: { skipped: boolean }) => void;
}

type DarkRevealPhase = 'idle' | 'dimming' | 'stars' | 'revealed';

export function WelcomeTutorial({
  stage,
  initialName = '',
  initialGoal = '',
  initialLibraryId,
  soundEnabled,
  liteEffects,
  themeMode,
  onStartTour,
  onNavigateTab,
  onSaveProfilePartial,
  onOfflineLogin,
  onAuthSuccess,
  onSetThemeMode,
  onToggleSound,
  onCreateFirstGoal,
  onFinish,
}: WelcomeTutorialProps) {
  const [stepIndex, setStepIndex] = useState<number>(() => loadSavedTourStep() ?? 0);
  const [nameInput, setNameInput] = useState(initialName);
  const [previewLibraryId, setPreviewLibraryId] = useState<string>(
    () => initialLibraryId || generateLibraryId(),
  );
  const [pinInput, setPinInput] = useState('');
  const [nameStatus, setNameStatus] = useState<{ state: 'idle' | 'checking' | 'ok' | 'taken'; message?: string }>({
    state: 'idle',
  });
  const [welcomeTab, setWelcomeTab] = useState<'signup' | 'signin'>('signup');
  const [signupName, setSignupName] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');
  const [signupError, setSignupError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [duplicateNameModal, setDuplicateNameModal] = useState<{
    open: boolean;
    attemptedName: string;
    source: 'local' | 'server';
  }>({ open: false, attemptedName: '', source: 'local' });
  const [showOfflineSignIn, setShowOfflineSignIn] = useState(false);
  const [loginQuery, setLoginQuery] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [offlineRecords, setOfflineRecords] = useState<OfflineIdentityRecord[]>([]);
  const [ambitionInput, setAmbitionInput] = useState(initialGoal);
  const [firstGoalTitle, setFirstGoalTitle] = useState('');
  const [firstGoalTime, setFirstGoalTime] = useState('08:00');
  const [firstGoalDuration, setFirstGoalDuration] = useState(25);
  const [firstGoalCreated, setFirstGoalCreated] = useState(false);
  const [formError, setFormError] = useState('');
  const [darkPhase, setDarkPhase] = useState<DarkRevealPhase>('idle');
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [typedText, setTypedText] = useState('');
  const [isLanding, setIsLanding] = useState(false);
  const [flyTilt, setFlyTilt] = useState(0);
  const [tucking, setTucking] = useState(false);
  const prevXRef = useRef<number | null>(null);
  const landingTimerRef = useRef<number | null>(null);
  const revealTimersRef = useRef<number[]>([]);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setOfflineRecords(loadOfflineIdentities(window.localStorage));
    }
  }, [stage, showOfflineSignIn]);

  useEffect(() => {
    if (initialLibraryId) {
      setPreviewLibraryId(initialLibraryId);
    }
  }, [initialLibraryId]);

  const reduced = prefersReducedMotionNow(liteEffects);
  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const displayName = (nameInput.trim() || initialName.trim()).slice(0, 40);
  const fullLine = useMemo(() => step.line(displayName), [step, displayName]);

  // Reset form state when tour restarts from closed
  useEffect(() => {
    if (stage === 'tour') {
      const saved = loadSavedTourStep();
      setStepIndex(saved ?? 0);
      setNameInput(initialName);
      setAmbitionInput(initialGoal);
      setFormError('');
      setDarkPhase('idle');
      setTucking(false);
    }
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist current step so refreshing mid-tour resumes right here
  useEffect(() => {
    if (stage === 'tour') {
      saveTourStep(stepIndex);
    }
  }, [stage, stepIndex]);

  // Switch app tab when entering a step that points to another view
  useEffect(() => {
    if (stage !== 'tour') return;
    if (step.tab) {
      onNavigateTab(step.tab);
    }
    setFormError('');
    if (stepIndex !== 5) {
      setDarkPhase('idle');
    }
    if (stepIndex !== 11) {
      setTucking(false);
    }
  }, [stage, stepIndex, step.tab, onNavigateTab]);

  // Measure & scroll target element for spotlight ring
  const measureTarget = useCallback(() => {
    if (stage !== 'tour' || step.selectors.length === 0) {
      setTargetRect(null);
      return;
    }
    const found = findVisibleRect(step.selectors);
    setTargetRect(found);
  }, [stage, step.selectors]);

  useEffect(() => {
    if (stage !== 'tour') return;
    setTargetRect(null);
    const t1 = window.setTimeout(() => {
      if (step.selectors.length > 0) {
        for (const sel of step.selectors) {
          const nodes = document.querySelectorAll(sel);
          for (const el of nodes) {
            if (!(el instanceof HTMLElement)) continue;
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            const r = el.getBoundingClientRect();
            if (r.width > 4 && r.height > 4) {
              if (r.top < 56 || r.bottom > window.innerHeight - 160) {
                el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
              }
              break;
            }
          }
        }
      }
      measureTarget();
    }, 160);
    const t2 = window.setTimeout(measureTarget, 480);

    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, { passive: true });
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget);
    };
  }, [stage, stepIndex, step.selectors, measureTarget, reduced]);

  // Typewriter speech bubble with gentle voice blips (instant when reduced/Lite Effects)
  useEffect(() => {
    if (stage !== 'tour') return;
    if (reduced) {
      setTypedText(fullLine);
      return;
    }
    setTypedText('');
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      const nextSlice = fullLine.slice(0, idx);
      setTypedText(nextSlice);
      const ch = fullLine[idx - 1];
      if (ch && /[a-zA-Z0-9]/.test(ch) && idx % 3 === 1) {
        playVoiceBlipSfx(soundEnabledRef.current, idx);
      }
      if (idx >= fullLine.length) {
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [stage, fullLine, reduced]);

  // Cleanup reveal & landing timers
  useEffect(() => {
    return () => {
      if (landingTimerRef.current !== null) window.clearTimeout(landingTimerRef.current);
      revealTimersRef.current.forEach((id) => window.clearTimeout(id));
      revealTimersRef.current = [];
    };
  }, []);

  // Compute Saturn's flying coordinates + tilt + landing squash-and-stretch
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 390;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 844;
  const isMobile = viewportW < 640;

  const saturnSize: 'md' | 'lg' = isMobile ? 'md' : 'lg';
  const saturnPx = saturnSize === 'lg' ? 96 : 56;

  // Position speech bubble so it NEVER covers the spotlighted target
  const bubbleLayout = useMemo(() => {
    if (!targetRect) {
      return {
        placeAbove: false,
        centered: true,
        topPx: undefined as number | undefined,
        bottomPx: undefined as number | undefined,
      };
    }
    const spaceBelow = viewportH - targetRect.bottom;
    const spaceAbove = targetRect.top;
    const estCardHeight = stepIndex === 9 ? 310 : 210;

    if (stepIndex === 11) {
      return { placeAbove: true, centered: true, topPx: undefined, bottomPx: 96 };
    }
    if (spaceBelow >= estCardHeight + 24) {
      return {
        placeAbove: false,
        centered: false,
        topPx: Math.min(viewportH - estCardHeight - 16, Math.max(16, targetRect.bottom + 14)),
        bottomPx: undefined,
      };
    }
    if (spaceAbove >= estCardHeight + 24) {
      return {
        placeAbove: true,
        centered: false,
        topPx: undefined,
        bottomPx: Math.min(viewportH - estCardHeight - 16, Math.max(16, viewportH - targetRect.top + 14)),
      };
    }
    // Tight viewport fallback: dock at bottom keeping top target visible
    return {
      placeAbove: false,
      centered: false,
      topPx: undefined,
      bottomPx: 14,
    };
  }, [targetRect, viewportH, stepIndex]);

  const saturnPos = useMemo(() => {
    if (stepIndex === 11 && targetRect) {
      return {
        x: Math.max(12, Math.min(viewportW - saturnPx - 12, targetRect.left + targetRect.width / 2 - saturnPx / 2)),
        y: tucking
          ? Math.min(viewportH - 22, targetRect.top + 18)
          : Math.max(16, targetRect.top - saturnPx * 0.72),
      };
    }
    if (targetRect && !isMobile) {
      const preferLeft = targetRect.left > saturnPx + 28;
      const x = preferLeft
        ? Math.max(18, targetRect.left - saturnPx - 14)
        : Math.min(viewportW - saturnPx - 18, targetRect.right + 14);
      const y = Math.max(18, Math.min(viewportH - saturnPx - 24, targetRect.top + targetRect.height / 2 - saturnPx / 2));
      return { x, y };
    }
    return {
      x: Math.round((viewportW - saturnPx) / 2),
      y: Math.max(20, Math.round(viewportH * (isMobile ? 0.1 : 0.14))),
    };
  }, [stepIndex, targetRect, viewportW, viewportH, saturnPx, isMobile, tucking]);

  useEffect(() => {
    if (stage !== 'tour' || reduced) return;
    const prevX = prevXRef.current;
    prevXRef.current = saturnPos.x;
    if (prevX !== null && Math.abs(saturnPos.x - prevX) > 12) {
      setFlyTilt(saturnPos.x > prevX ? 9 : -9);
      setIsLanding(false);
      if (landingTimerRef.current !== null) window.clearTimeout(landingTimerRef.current);
      landingTimerRef.current = window.setTimeout(() => {
        setFlyTilt(0);
        setIsLanding(true);
        landingTimerRef.current = window.setTimeout(() => setIsLanding(false), 480);
      }, 540);
    }
  }, [stage, saturnPos.x, reduced]);

  // Trigger dramatic Dark Oak starlight transition on Step 6
  const handleSeeTheStars = () => {
    playLampClickSfx(soundEnabled);
    if (reduced) {
      onSetThemeMode('dark');
      playStarlightChimeSfx(soundEnabled);
      setDarkPhase('revealed');
      return;
    }
    setDarkPhase('dimming');
    const t1 = window.setTimeout(() => {
      setDarkPhase('stars');
    }, 360);
    const t2 = window.setTimeout(() => {
      onSetThemeMode('dark');
      playStarlightChimeSfx(soundEnabled);
      setDarkPhase('revealed');
    }, 1050);
    revealTimersRef.current.push(t1, t2);
  };

  const handleChooseTheme = (mode: ThemeMode) => {
    playTapSfx(soundEnabled);
    onSetThemeMode(mode);
    handleNext();
  };

  const handleSkip = () => {
    playTapSfx(soundEnabled);
    clearSavedTourStep();
    onFinish({ skipped: true });
  };

  const handleFinishTour = () => {
    if (stepIndex === 11 && !tucking && !reduced) {
      setTucking(true);
      playPurrSfx(soundEnabled);
      window.setTimeout(() => {
        clearSavedTourStep();
        onFinish({ skipped: false });
      }, 650);
      return;
    }
    clearSavedTourStep();
    onFinish({ skipped: false });
  };

  const handleBack = () => {
    playTapSfx(soundEnabled);
    setFormError('');
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSignupError('');
    const cleaned = sanitizeDisplayName(signupName);
    if (!isValidDisplayName(cleaned)) {
      setSignupError('Enter a unique name between 2 and 28 characters.');
      return;
    }
    const pwCheck = validatePasswordStrength(signupPassword);
    if (!pwCheck.ok) {
      setSignupError(pwCheck.error);
      return;
    }
    if (signupPassword.trim() !== signupConfirm.trim()) {
      setSignupError('Passwords do not match. Please re-enter them.');
      return;
    }

    const localRecords =
      typeof window !== 'undefined' ? loadOfflineIdentities(window.localStorage) : offlineRecords;
    const localCheck = checkLocalNameAvailability(localRecords, cleaned);
    if (!localCheck.available) {
      setDuplicateNameModal({ open: true, attemptedName: cleaned, source: 'local' });
      return;
    }

    setAuthBusy(true);
    try {
      const salt = generatePinSalt();
      const passwordHash = await hashOfflinePin(signupPassword.trim(), salt);
      const localId = generateLibraryId();

      const serverRes = await registerServerAccount({
        name: cleaned,
        password: signupPassword.trim(),
        libraryId: localId,
      });

      if (!serverRes.ok && !serverRes.offline) {
        if (serverRes.status === 409 || serverRes.code === 'NAME_TAKEN') {
          setDuplicateNameModal({ open: true, attemptedName: cleaned, source: 'server' });
          return;
        }
        setSignupError(serverRes.error);
        return;
      }

      const assignedId = serverRes.ok ? serverRes.member.libraryId : localId;
      const nowIso = new Date().toISOString();
      const newRecord: OfflineIdentityRecord = {
        libraryId: assignedId,
        name: cleaned,
        canonicalName: normalizeUniqueName(cleaned),
        createdAt: nowIso,
        lastLoginAt: nowIso,
        updatedAt: nowIso,
        passwordSalt: salt,
        passwordHash,
        pinSalt: salt,
        pinHash: passwordHash,
        workspaceKey: `library_user_workspace_${assignedId}`,
      };
      if (typeof window !== 'undefined') {
        const merged = [
          newRecord,
          ...localRecords.filter((r) => r.libraryId !== assignedId),
        ];
        saveOfflineIdentities(window.localStorage, merged);
        setOfflineRecords(merged);
      }

      playWelcomeAmbientSfx(soundEnabled);
      setSignupPassword('');
      setSignupConfirm('');
      setNameInput(cleaned);
      setPreviewLibraryId(assignedId);
      if (onAuthSuccess) {
        onAuthSuccess({
          libraryId: assignedId,
          name: cleaned,
          passwordHash,
          passwordSalt: salt,
          isNewAccount: true,
          offlineOnly: !serverRes.ok,
          existingRecord: newRecord,
        });
      } else {
        onSaveProfilePartial({ name: cleaned, libraryId: assignedId, pinHash: passwordHash, pinSalt: salt });
        onStartTour();
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOfflineSignInSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const q = loginQuery.trim();
    const pw = loginPin.trim();
    if (!q) {
      setLoginError('Enter your unique name or Library ID.');
      return;
    }
    if (!pw) {
      setLoginError('Enter your password to sign in.');
      return;
    }

    setAuthBusy(true);
    try {
      const normalized = normalizeUniqueName(q);
      const upper = q.toUpperCase();
      const localRecords =
        typeof window !== 'undefined' ? loadOfflineIdentities(window.localStorage) : offlineRecords;
      const localMatch = localRecords.find(
        (r) => r.canonicalName === normalized || r.libraryId.toUpperCase() === upper,
      );

      // Try server sign-in first when online
      const serverRes = await loginServerAccount({ identifier: q, password: pw });
      if (serverRes.ok) {
        const salt = generatePinSalt();
        const passwordHash = await hashOfflinePin(pw, salt);
        const nowIso = new Date().toISOString();
        const updatedRecord: OfflineIdentityRecord = {
          ...(localMatch ?? {
            createdAt: nowIso,
          }),
          libraryId: serverRes.member.libraryId,
          name: serverRes.member.name,
          canonicalName: normalizeUniqueName(serverRes.member.name),
          mainGoal: serverRes.member.mainGoal || localMatch?.mainGoal,
          saturnAvatar: serverRes.member.saturnAvatar || localMatch?.saturnAvatar,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
          passwordSalt: salt,
          passwordHash,
          pinSalt: salt,
          pinHash: passwordHash,
          workspaceKey: `library_user_workspace_${serverRes.member.libraryId}`,
        };
        if (typeof window !== 'undefined') {
          const merged = [
            updatedRecord,
            ...localRecords.filter((r) => r.libraryId !== updatedRecord.libraryId),
          ];
          saveOfflineIdentities(window.localStorage, merged);
          setOfflineRecords(merged);
        }
        playCompleteSfxSafe(soundEnabled);
        clearSavedTourStep();
        if (onAuthSuccess) {
          onAuthSuccess({
            libraryId: updatedRecord.libraryId,
            name: updatedRecord.name,
            mainGoal: updatedRecord.mainGoal,
            passwordHash,
            passwordSalt: salt,
            isNewAccount: false,
            offlineOnly: false,
            existingRecord: updatedRecord,
          });
        } else {
          onOfflineLogin?.(updatedRecord);
        }
        setShowOfflineSignIn(false);
        setLoginPin('');
        setLoginQuery('');
        return;
      }

      // If server explicitly rejected password/account while online (and not a local offline-only account)
      if (!serverRes.offline && !localMatch) {
        setLoginError(serverRes.error);
        return;
      }
      if (!serverRes.offline && localMatch && serverRes.status === 401) {
        // Still allow offline verification if user created offline-only account with matching local hash
        const localSalt = localMatch.passwordSalt || localMatch.pinSalt;
        const localHash = localMatch.passwordHash || localMatch.pinHash;
        if (!localHash || !localSalt) {
          setLoginError(serverRes.error);
          return;
        }
        const candidateHash = await hashOfflinePin(pw, localSalt);
        if (candidateHash !== localHash) {
          setLoginError(serverRes.error);
          return;
        }
      } else if (!localMatch) {
        setLoginError('No saved account matched that name or Library ID on this device.');
        return;
      } else {
        const localSalt = localMatch.passwordSalt || localMatch.pinSalt;
        const localHash = localMatch.passwordHash || localMatch.pinHash;
        if (localHash && localSalt) {
          const candidateHash = await hashOfflinePin(pw, localSalt);
          if (candidateHash !== localHash) {
            setLoginError('Incorrect password for this account.');
            return;
          }
        }
      }

      playCompleteSfxSafe(soundEnabled);
      clearSavedTourStep();
      if (onAuthSuccess && localMatch) {
        onAuthSuccess({
          libraryId: localMatch.libraryId,
          name: localMatch.name,
          mainGoal: localMatch.mainGoal,
          passwordHash: localMatch.passwordHash || localMatch.pinHash,
          passwordSalt: localMatch.passwordSalt || localMatch.pinSalt,
          isNewAccount: false,
          offlineOnly: true,
          existingRecord: localMatch,
        });
      } else if (localMatch) {
        onOfflineLogin?.(localMatch);
      }
      setShowOfflineSignIn(false);
      setLoginPin('');
      setLoginQuery('');
    } finally {
      setAuthBusy(false);
    }
  };

  function playCompleteSfxSafe(enabled: boolean) {
    if (enabled) playStarlightChimeSfx(true);
  }

  const handleNext = async () => {
    playTapSfx(soundEnabled);
    setFormError('');
    if (stepIndex === 0) {
      const cleaned = sanitizeDisplayName(nameInput);
      if (cleaned.length > 0 && !isValidDisplayName(cleaned)) {
        setFormError('Your unique name needs at least 2 characters.');
        return;
      }
      if (cleaned.length >= 2) {
        const localRecords =
          typeof window !== 'undefined' ? loadOfflineIdentities(window.localStorage) : offlineRecords;
        const localCheck = checkLocalNameAvailability(localRecords, cleaned, previewLibraryId);
        if (!localCheck.available) {
          setNameStatus({
            state: 'taken',
            message: `Already saved locally (${localCheck.existingId}). Choose a unique name or sign in offline.`,
          });
          setFormError(`"${cleaned}" is already used on this device. Choose another unique name.`);
          return;
        }
        setNameStatus({ state: 'checking' });
        const serverCheck = await checkServerNameAvailability(cleaned, previewLibraryId);
        if (serverCheck.checkedOnline && !serverCheck.available) {
          setNameStatus({ state: 'taken', message: serverCheck.message || 'Already claimed online.' });
          setFormError(`"${cleaned}" is already claimed on the leaderboard. Try a unique name.`);
          return;
        }
        setNameStatus({ state: 'ok', message: `Reserved as ${previewLibraryId}` });
        const patch: {
          name: string;
          libraryId: string;
          pinHash?: string;
          pinSalt?: string;
        } = {
          name: cleaned,
          libraryId: previewLibraryId,
        };
        const trimmedPin = pinInput.trim();
        if (trimmedPin.length >= 4) {
          const salt = generatePinSalt();
          patch.pinSalt = salt;
          patch.pinHash = await hashOfflinePin(trimmedPin, salt);
        } else if (trimmedPin.length > 0) {
          setFormError('Offline PIN must be at least 4 characters (or leave blank).');
          return;
        }
        onSaveProfilePartial(patch);
      } else {
        onSaveProfilePartial({ libraryId: previewLibraryId });
      }
    }
    if (stepIndex === 1 && ambitionInput.trim()) {
      onSaveProfilePartial({ mainGoal: ambitionInput.trim().slice(0, 120) });
    }
    if (stepIndex >= TOTAL_STEPS - 1) {
      handleFinishTour();
      return;
    }
    setStepIndex((prev) => Math.min(TOTAL_STEPS - 1, prev + 1));
  };

  const handleCreateGoalSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = firstGoalTitle.trim();
    if (!cleaned) {
      setFormError('Give your first goal a short title.');
      return;
    }
    if (!isValidTime24(firstGoalTime)) {
      setFormError('Pick a valid time.');
      return;
    }
    setFormError('');
    onCreateFirstGoal({
      title: cleaned.slice(0, 96),
      time: firstGoalTime,
      durationMinutes: firstGoalDuration,
    });
    setFirstGoalCreated(true);
    setFirstGoalTitle('');
  };

  if (stage === 'closed') return null;

  // STAGE 1: Full-screen Welcome Screen with Unique Name + Password Auth & Mandatory Beta Sync Banner
  if (stage === 'welcome') {
    const duplicateDialog =
      duplicateNameModal.open && typeof document !== 'undefined'
        ? createPortal(
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="duplicate-name-title"
              data-testid="duplicate-name-popup"
              className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#0B0F14]/65 backdrop-blur-sm"
            >
              <div className="w-full max-w-[380px] rounded-[24px] bg-[#FFFDF8] dark:bg-[#161B25] border border-[#BFAD85]/45 dark:border-[#D9B568]/30 shadow-[0_28px_64px_-16px_rgba(0,0,0,0.65)] p-5 flex flex-col gap-3.5 text-center">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FBEAE5] dark:bg-[#3A1E1B] border border-[#A63A2B]/25 dark:border-[#F2A391]/30 flex items-center justify-center text-[#A63A2B] dark:text-[#F2A391]">
                  <AlertTriangle className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2
                    id="duplicate-name-title"
                    className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]"
                  >
                    Name already taken
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[#5C4939] dark:text-[#C8BCAE]">
                    <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      "{duplicateNameModal.attemptedName}"
                    </span>{' '}
                    is already claimed on{' '}
                    {duplicateNameModal.source === 'server' ? 'Task Library' : 'this device'}. Every member needs a unique name. Please try a different name or sign in if this account is yours.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    data-testid="duplicate-name-try-another"
                    onClick={() => {
                      setDuplicateNameModal((prev) => ({ ...prev, open: false }));
                      setSignupName('');
                    }}
                    className="library-dark-btn min-h-[42px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
                  >
                    Try another name
                  </button>
                  <button
                    type="button"
                    data-testid="duplicate-name-signin-instead"
                    onClick={() => {
                      const attempted = duplicateNameModal.attemptedName;
                      setDuplicateNameModal((prev) => ({ ...prev, open: false }));
                      setLoginQuery(attempted);
                      setWelcomeTab('signin');
                    }}
                    className="library-blue-btn min-h-[42px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
                  >
                    Sign in instead
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null;

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Task Library"
        data-testid="welcome-screen"
        className="fixed inset-0 z-[70] flex flex-col items-center justify-center px-5 py-8 bg-[#FAF6EE] dark:bg-[#0D1118] text-[#1C261F] dark:text-[#F4ECE0] overflow-y-auto"
        style={{
          paddingTop: 'max(2rem, env(safe-area-inset-top))',
          paddingBottom: 'max(2rem, env(safe-area-inset-bottom))',
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 dark:hidden"
          style={{
            background:
              'radial-gradient(ellipse 90% 48% at 22% 16%, rgba(29,74,46,0.06) 0%, transparent 64%), radial-gradient(ellipse 80% 44% at 84% 82%, rgba(185,146,66,0.12) 0%, transparent 64%), linear-gradient(180deg, #FBF7EF 0%, #F2EBDC 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 hidden dark:block"
          style={{
            background:
              'radial-gradient(ellipse 80% 46% at 50% 8%, rgba(36,49,74,0.38) 0%, transparent 64%), radial-gradient(ellipse 68% 42% at 82% 86%, rgba(217,181,104,0.12) 0%, transparent 60%), linear-gradient(180deg, #0D1118 0%, #14110E 100%)',
          }}
        />

        <div className="welcome-fade-in relative z-10 w-full max-w-[430px] flex flex-col items-center text-center gap-4 my-auto">
          <div className="flex flex-col items-center gap-2.5">
            <div
              aria-hidden="true"
              className="w-14 h-14 rounded-2xl bg-[#1D4A2E] dark:bg-[#1E242D] dark:border dark:border-[#D9B568]/40 flex items-end justify-center gap-[4px] pb-[11px] shadow-[0_14px_32px_-12px_rgba(29,74,46,0.45)] dark:shadow-[0_16px_38px_-12px_rgba(0,0,0,0.8)]"
            >
              <span className="w-[6px] h-6 rounded-[2px] bg-[#E8D5A8]" />
              <span className="w-[6px] h-4 rounded-[2px] bg-[#4FA975]" />
              <span className="w-[6px] h-7 rounded-[2px] bg-[#D9B568]" />
            </div>

            <h1 className="font-display text-[38px] sm:text-[44px] leading-[1.03] font-semibold tracking-tight text-[#1C261F] dark:text-[#F4ECE0]">
              Task <span className="italic text-[#1D4A2E] dark:text-[#D9B568] font-medium">Library</span>
            </h1>
            <p className="text-[13.5px] leading-snug text-[#5C4939] dark:text-[#C8BCAE] max-w-[360px]">
              Your personal bookshelf planner, timetable, focus sanctuary, and cosmic ranks.
            </p>
          </div>

          {/* Mandatory Beta Sync Notice Banner */}
          <div
            data-testid="welcome-beta-sync-banner"
            className="w-full rounded-2xl bg-[#E7F2EB]/90 dark:bg-[#13261C]/90 border border-[#1D4A2E]/22 dark:border-[#4FA975]/32 px-3.5 py-2.5 flex items-start gap-2.5 text-left"
          >
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1D4A2E] dark:text-[#6EE09A]" aria-hidden="true" />
            <p className="text-[11.5px] leading-relaxed text-[#1C261F] dark:text-[#D9EADf]">
              <span className="font-semibold">Beta Sync Active:</span> While online, your shelves, timetable, focus time, Library ID, and Saturn chats sync automatically with the organizer to improve the app.
            </p>
          </div>

          {/* Auth Card: Create Account / Sign In */}
          <div className="w-full rounded-[24px] bg-[#FFFDF8]/95 dark:bg-[#151A24]/95 border border-[#BFAD85]/45 dark:border-[#D9B568]/24 shadow-[0_20px_50px_-20px_rgba(28,38,31,0.22)] dark:shadow-[0_22px_54px_-18px_rgba(0,0,0,0.72)] p-4 sm:p-5 text-left flex flex-col gap-3.5">
            <div role="tablist" aria-label="Account access" className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#EFE8DA] dark:bg-[#0E131B] p-1">
              <button
                type="button"
                role="tab"
                aria-selected={welcomeTab === 'signup'}
                data-testid="welcome-tab-signup"
                onClick={() => {
                  playTapSfx(soundEnabled);
                  setWelcomeTab('signup');
                  setLoginError('');
                }}
                className={`min-h-[38px] rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  welcomeTab === 'signup'
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710] shadow-sm'
                    : 'text-[#5C4939] dark:text-[#B9AFA2] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Account</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={welcomeTab === 'signin'}
                data-testid="welcome-tab-signin"
                onClick={() => {
                  playTapSfx(soundEnabled);
                  setWelcomeTab('signin');
                  setSignupError('');
                }}
                className={`min-h-[38px] rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  welcomeTab === 'signin'
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710] shadow-sm'
                    : 'text-[#5C4939] dark:text-[#B9AFA2] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            </div>

            {welcomeTab === 'signup' ? (
              <form onSubmit={(e) => void handleSignupSubmit(e)} className="flex flex-col gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="welcome-signup-name" className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE]">
                    Unique Name
                  </label>
                  <input
                    id="welcome-signup-name"
                    data-testid="welcome-signup-name"
                    type="text"
                    maxLength={28}
                    autoComplete="username"
                    value={signupName}
                    onChange={(e) => {
                      setSignupName(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    placeholder="Choose a unique name (e.g. Amina)"
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="welcome-signup-password" className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE]">
                    Password (6+ characters)
                  </label>
                  <input
                    id="welcome-signup-password"
                    data-testid="welcome-signup-password"
                    type="password"
                    maxLength={100}
                    autoComplete="new-password"
                    value={signupPassword}
                    onChange={(e) => {
                      setSignupPassword(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    placeholder="Create a secure password"
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="welcome-signup-confirm" className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE]">
                    Confirm Password
                  </label>
                  <input
                    id="welcome-signup-confirm"
                    data-testid="welcome-signup-confirm"
                    type="password"
                    maxLength={100}
                    autoComplete="new-password"
                    value={signupConfirm}
                    onChange={(e) => {
                      setSignupConfirm(e.target.value);
                      if (signupError) setSignupError('');
                    }}
                    placeholder="Repeat your password"
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                  />
                </div>

                {signupError && (
                  <p role="alert" className="text-[12px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
                    {signupError}
                  </p>
                )}

                <button
                  type="submit"
                  data-testid="welcome-signup-submit"
                  disabled={authBusy}
                  className="library-dark-btn mt-1 min-h-[46px] rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  <span>{authBusy ? 'Creating account...' : 'Create Account & Enter'}</span>
                </button>
                <p className="text-[11px] text-[#7E6C59] dark:text-[#9A8F82] text-center">
                  You&apos;ll receive your permanent <span className="font-mono font-semibold">LIB-XXXX-XX</span> ID inside Observatory and stay signed in automatically.
                </p>
              </form>
            ) : (
              <form onSubmit={(e) => void handleOfflineSignInSubmit(e)} className="flex flex-col gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="welcome-signin-id" className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE]">
                    Unique Name or Library ID
                  </label>
                  <input
                    id="welcome-signin-id"
                    data-testid="welcome-signin-id"
                    type="text"
                    autoComplete="username"
                    value={loginQuery}
                    onChange={(e) => {
                      setLoginQuery(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Your name or LIB-XXXX-XX"
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="welcome-signin-password" className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE]">
                    Password
                  </label>
                  <input
                    id="welcome-signin-password"
                    data-testid="welcome-signin-password"
                    type="password"
                    autoComplete="current-password"
                    value={loginPin}
                    onChange={(e) => {
                      setLoginPin(e.target.value);
                      if (loginError) setLoginError('');
                    }}
                    placeholder="Enter your password"
                    className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
                  />
                </div>
                {loginError && (
                  <p role="alert" className="text-[12px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
                    {loginError}
                  </p>
                )}
                <button
                  type="submit"
                  data-testid="welcome-signin-submit"
                  disabled={authBusy}
                  className="library-dark-btn mt-1 min-h-[46px] rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>{authBusy ? 'Signing in...' : 'Sign In'}</span>
                </button>
                {offlineRecords.length > 0 && (
                  <p className="text-[11px] text-[#7E6C59] dark:text-[#9A8F82] text-center">
                    {offlineRecords.length} saved account{offlineRecords.length === 1 ? '' : 's'} available offline on this device.
                  </p>
                )}
              </form>
            )}
          </div>

          <p className="font-mono text-[11px] text-[#7E6C59] dark:text-[#8E8477] tracking-wide mt-1">
            Crafted by Danish Khurshid, India
          </p>
        </div>
        {duplicateDialog}
      </div>
    );
  }

  // STAGE 2: 12-Step Saturn-Guided Spotlight Tour
  const showStarOverlay = stepIndex === 5 && (darkPhase === 'dimming' || darkPhase === 'stars');
  const spotlightPad = 8;

  const isCenteredMascotStep = bubbleLayout.centered && stepIndex !== 11;

  const speechCardContent = (
    <>
      {/* Top Row: Step Kicker, Mute Toggle & Skip */}
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] font-semibold text-[#1D4A2E] dark:text-[#D9B568]">
          {stepIndex + 1}/{TOTAL_STEPS} · {step.title}
        </p>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="tour-mute-btn"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute tour sounds' : 'Unmute tour sounds'}
            title={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
            className="w-8 h-8 rounded-lg bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] inline-flex items-center justify-center cursor-pointer"
          >
            {soundEnabled ? (
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            data-testid="tour-skip-btn"
            onClick={handleSkip}
            aria-label="Skip tour"
            className="min-h-[32px] px-2.5 rounded-lg bg-[#EFE8DA] dark:bg-[#232832] text-[#4F4337] dark:text-[#C8BCAE] hover:bg-[#E5DCCB] dark:hover:bg-[#2D3340] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Saturn's Typed Message + One Tip */}
      <div
        onClick={() => setTypedText(fullLine)}
        className="cursor-text select-none sm:select-text"
      >
        <p
          data-testid="tour-speech-text"
          className="font-display text-[20px] sm:text-[22px] leading-[1.24] font-semibold text-[#1C261F] dark:text-[#F4ECE0] min-h-[2.48em]"
        >
          {typedText || (reduced ? fullLine : '\u00A0')}
        </p>
        <p className="text-[12.5px] leading-snug text-[#5C4939] dark:text-[#B9AFA2] mt-1.5">
          {step.tip}
        </p>
      </div>
    </>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Guided tour step ${stepIndex + 1} of ${TOTAL_STEPS}: ${step.title}`}
      data-testid="saturn-tour-overlay"
      className="fixed inset-0 z-[70] pointer-events-none"
    >
      {/* Dimmed Backdrop / Spotlight Cutout */}
      {targetRect && !showStarOverlay ? (
        <div
          aria-hidden="true"
          className="fixed rounded-2xl pointer-events-none transition-all duration-300"
          style={{
            top: Math.max(4, targetRect.top - spotlightPad),
            left: Math.max(4, targetRect.left - spotlightPad),
            width: Math.min(viewportW - 8, targetRect.width + spotlightPad * 2),
            height: Math.min(viewportH - 8, targetRect.height + spotlightPad * 2),
            boxShadow:
              '0 0 0 2px rgba(217,181,104,0.92), 0 0 0 9999px rgba(11,15,20,0.58)',
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`fixed inset-0 transition-opacity duration-500 ${
            showStarOverlay ? 'bg-[#05080D]/95 opacity-100' : 'bg-[#0B0F14]/56 opacity-100'
          }`}
        />
      )}

      {/* Twinkling Starfield during Dark Oak reveal */}
      {stepIndex === 5 && (darkPhase === 'stars' || darkPhase === 'revealed') && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden">
          {STAR_POSITIONS.map((star, idx) => (
            <span
              key={idx}
              className="absolute rounded-full bg-[#F5E4B6] tour-star-twinkle"
              style={{
                top: star.top,
                left: star.left,
                width: `${star.size}px`,
                height: `${star.size}px`,
                animationDelay: star.delay,
              }}
            />
          ))}
        </div>
      )}

      {/* Flying Saturn Companion (spotlight steps & Step 12 tuck-away) */}
      {!isCenteredMascotStep && (
        <div
          data-testid="saturn-tour-mascot-flying"
          className={`fixed top-0 left-0 z-[74] pointer-events-auto ${
            reduced ? '' : 'saturn-flyer-transition'
          }`}
          style={{
            transform: `translate3d(${saturnPos.x}px, ${saturnPos.y}px, 0) rotate(${flyTilt}deg)`,
            opacity: tucking ? 0.25 : 1,
          }}
        >
          <SaturnAvatar
            size={saturnSize}
            state={stepIndex === 10 ? 'thinking' : 'idle'}
            ambientGlow
            orbitMoon
            landing={isLanding}
            interactive
            liteEffects={liteEffects}
            moment={step.moment ?? 'none'}
            onTapPurr={() => playPurrSfx(soundEnabled)}
          />
        </div>
      )}

      {/* Centered wrapper perches Saturn right above the speech card on Steps 1, 2, 6 */}
      <div
        className={
          isCenteredMascotStep
            ? 'fixed inset-0 z-[75] flex flex-col items-center justify-center px-3.5 py-5 pointer-events-none overflow-y-auto'
            : 'contents'
        }
        style={
          isCenteredMascotStep
            ? {
                paddingTop: 'max(1.25rem, env(safe-area-inset-top))',
                paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
              }
            : undefined
        }
      >
        {isCenteredMascotStep && (
          <div
            data-testid="saturn-tour-mascot-centered"
            className="pointer-events-auto mb-1.5 shrink-0 drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)]"
          >
            <SaturnAvatar
              size={isMobile ? 'md' : 'lg'}
              state="idle"
              ambientGlow
              orbitMoon
              landing={isLanding}
              interactive
              liteEffects={liteEffects}
              moment={step.moment ?? 'none'}
              onTapPurr={() => playPurrSfx(soundEnabled)}
            />
          </div>
        )}

        {/* Speech Bubble Card (never covers spotlighted target) */}
        <div
          data-testid="saturn-tour-card"
          className={
            isCenteredMascotStep
              ? 'relative pointer-events-auto w-full max-w-[420px] rounded-[24px] bg-[#FFFDF8] dark:bg-[#171B22] border border-[#8E6747]/30 dark:border-[#D9B568]/32 shadow-[0_24px_56px_-16px_rgba(0,0,0,0.62)] p-4 sm:p-5 flex flex-col gap-3 max-h-[calc(100dvh-132px)] overflow-y-auto shrink-0'
              : `fixed left-1/2 -translate-x-1/2 z-[75] pointer-events-auto w-[calc(100%-28px)] max-w-[420px] rounded-[24px] bg-[#FFFDF8] dark:bg-[#171B22] border border-[#8E6747]/30 dark:border-[#D9B568]/32 shadow-[0_24px_56px_-16px_rgba(0,0,0,0.62)] p-4 sm:p-5 flex flex-col gap-3 max-h-[calc(100dvh-28px)] overflow-y-auto ${
                  bubbleLayout.centered ? 'top-1/2 -translate-y-1/2' : ''
                }`
          }
          style={
            isCenteredMascotStep
              ? undefined
              : {
                  top: bubbleLayout.topPx !== undefined ? `${bubbleLayout.topPx}px` : undefined,
                  bottom:
                    bubbleLayout.bottomPx !== undefined
                      ? `max(${bubbleLayout.bottomPx}px, env(safe-area-inset-bottom))`
                      : undefined,
                }
          }
        >
          {speechCardContent}


        {/* Step 1: Unique Name Input + Generated Library ID + Optional Offline PIN */}
        {stepIndex === 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleNext();
            }}
            className="flex flex-col gap-2.5"
          >
            <label htmlFor="tour-name-input" className="sr-only">
              Your unique name
            </label>
            <input
              id="tour-name-input"
              data-testid="tour-name-input"
              type="text"
              maxLength={28}
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (nameStatus.state !== 'idle') setNameStatus({ state: 'idle' });
                if (formError) setFormError('');
              }}
              placeholder="Choose a unique name (e.g. Danish)"
              autoComplete="nickname"
              className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#EFE8DA]/80 dark:bg-[#1E242D]/90 border border-[#BFAD85]/40 dark:border-[#D9B568]/24 px-3 py-2 text-[11.5px]">
              <span className="text-[#5C4939] dark:text-[#B9AFA2] font-medium">Your Library ID</span>
              <span
                data-testid="tour-library-id-badge"
                className="font-mono font-bold tracking-wider text-[#1D4A2E] dark:text-[#F5CE6B]"
              >
                {previewLibraryId}
              </span>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={16}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Optional 4+ digit offline lock PIN"
              autoComplete="new-password"
              className="themed-input w-full min-h-[40px] px-3.5 rounded-xl text-[13px] focus:outline-none"
            />
            {nameStatus.state === 'checking' && (
              <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82]">
                Checking uniqueness...
              </p>
            )}
            {nameStatus.state === 'ok' && (
              <p className="text-[11px] font-medium text-[#1D4A2E] dark:text-[#6EE09A]">
                {nameStatus.message}
              </p>
            )}
            {nameStatus.state === 'taken' && (
              <p className="text-[11px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
                {nameStatus.message}
              </p>
            )}
          </form>
        )}

        {/* Step 2: Ambition Chips or Own Words */}
        {stepIndex === 1 && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap gap-2">
              {AMBITION_PRESETS.map((preset) => {
                const active = ambitionInput.trim().toLowerCase() === preset.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`tour-ambition-${preset.toLowerCase()}`}
                    onClick={() => {
                      playTapSfx(soundEnabled);
                      setAmbitionInput(preset);
                      onSaveProfilePartial({ mainGoal: preset });
                    }}
                    className={`min-h-[36px] px-3.5 rounded-xl text-[13px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#4FA975] dark:text-[#0E1812] dark:border-[#6BC590]'
                        : 'bg-white dark:bg-[#1E222A] text-[#3E3328] dark:text-[#DDD2C1] border-[#BFAD85]/50 dark:border-white/15'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <input
              data-testid="tour-ambition-input"
              type="text"
              maxLength={120}
              value={ambitionInput}
              onChange={(e) => setAmbitionInput(e.target.value)}
              placeholder="Or type your own ambition..."
              className="themed-input w-full min-h-[42px] px-3.5 rounded-xl text-[14px] focus:outline-none"
            />
          </div>
        )}

        {/* Step 6: Dark Mode Starlight Reveal */}
        {stepIndex === 5 && (
          <div className="flex flex-col gap-2.5 pt-0.5">
            {darkPhase !== 'revealed' ? (
              <button
                type="button"
                data-testid="tour-see-stars-btn"
                onClick={handleSeeTheStars}
                disabled={darkPhase === 'dimming' || darkPhase === 'stars'}
                className="library-dark-btn w-full min-h-[46px] rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>
                  {darkPhase === 'idle'
                    ? "Let's see the stars"
                    : 'Lighting up the night sky...'}
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="tour-keep-dark-btn"
                  onClick={() => handleChooseTheme('dark')}
                  className="library-dark-btn min-h-[44px] px-3.5 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Moon className="w-4 h-4" aria-hidden="true" />
                  <span>Keep Dark Oak</span>
                </button>
                <button
                  type="button"
                  data-testid="tour-return-light-btn"
                  onClick={() => handleChooseTheme('light')}
                  className="library-blue-btn min-h-[44px] px-3.5 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sun className="w-4 h-4" aria-hidden="true" />
                  <span>Classic Light</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step 10: Guided First Primary Goal Form */}
        {stepIndex === 9 && (
          <div className="flex flex-col gap-2.5">
            {firstGoalCreated ? (
              <div
                data-testid="tour-first-goal-success"
                className="rounded-xl bg-[#E7F2EB] dark:bg-[#173022] border border-[#1D4A2E]/25 dark:border-[#4FA975]/40 px-3.5 py-2.5 flex items-center gap-2 text-[13px] font-medium text-[#1D4A2E] dark:text-[#8EE0AE]"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Saved! It now appears in both Timetable and Pinned Routine.</span>
              </div>
            ) : (
              <form onSubmit={handleCreateGoalSubmit} className="flex flex-col gap-2.5">
                <input
                  data-testid="tour-first-goal-title"
                  type="text"
                  maxLength={96}
                  value={firstGoalTitle}
                  onChange={(e) => {
                    setFirstGoalTitle(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="e.g. Evening reading or AI study"
                  className="themed-input w-full min-h-[42px] px-3 rounded-xl text-[13.5px] focus:outline-none"
                />
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    data-testid="tour-first-goal-time"
                    type="time"
                    value={firstGoalTime}
                    onChange={(e) => setFirstGoalTime(e.target.value)}
                    className="themed-input min-h-[40px] px-2.5 rounded-xl text-[13px] font-mono focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    {GOAL_DURATIONS.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        data-testid={`tour-goal-duration-${mins}`}
                        onClick={() => setFirstGoalDuration(mins)}
                        className={`min-h-[38px] px-3 rounded-xl text-[12.5px] font-mono font-semibold border cursor-pointer ${
                          firstGoalDuration === mins
                            ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#4FA975] dark:text-[#0E1812] dark:border-[#6BC590]'
                            : 'bg-white dark:bg-[#1E222A] text-[#4F4337] dark:text-[#C8BCAE] border-[#BFAD85]/45 dark:border-white/12'
                        }`}
                      >
                        {mins}m
                      </button>
                    ))}
                  </div>
                </div>
                {formError && (
                  <p role="alert" className="text-[12px] text-[#A63A2B] dark:text-[#F2A391]">
                    {formError}
                  </p>
                )}
                <button
                  type="submit"
                  data-testid="tour-first-goal-create-btn"
                  className="library-dark-btn min-h-[42px] rounded-xl text-[13.5px] font-semibold cursor-pointer"
                >
                  Create
                </button>
              </form>
            )}
          </div>
        )}

        {/* Progress Dots */}
        <div
          aria-hidden="true"
          className="flex items-center justify-center gap-1.5 pt-1"
        >
          {TOUR_STEPS.map((s, idx) => (
            <span
              key={s.id}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                idx === stepIndex
                  ? 'w-5 bg-[#1D4A2E] dark:bg-[#D9B568]'
                  : idx < stepIndex
                    ? 'w-1.5 bg-[#4FA975]'
                    : 'w-1.5 bg-[#BFAD85]/45 dark:bg-white/18'
              }`}
            />
          ))}
        </div>

        {/* Footer Navigation: Back / Next */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            data-testid="tour-back-btn"
            onClick={handleBack}
            disabled={stepIndex === 0}
            className="library-blue-btn min-h-[42px] px-3.5 rounded-xl text-[13.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back</span>
          </button>

          <button
            type="button"
            data-testid="tour-next-btn"
            onClick={handleNext}
            className="library-dark-btn flex-1 min-h-[42px] px-4 rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>
              {stepIndex === TOTAL_STEPS - 1
                ? 'Done'
                : stepIndex === 5 && darkPhase !== 'revealed'
                  ? themeMode === 'dark'
                    ? 'Keep Dark Oak'
                    : 'Next'
                  : 'Next'}
            </span>
            {stepIndex < TOTAL_STEPS - 1 && (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}
