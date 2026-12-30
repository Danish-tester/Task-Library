import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  KeyRound,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Wand2,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from './OfflineIndicator';
import type {
  CompanionMessage,
  SaturnAvatarVariant,
  SaturnStyle,
  VoicePreset,
} from '../types/assistant';
import {
  SATURN_AVATARS,
  getMoodLabelAndLine,
  type SaturnMood,
  type SaturnReaction,
} from '../utils/saturnPet';
import { VOICE_PRESETS } from '../utils/schedule';
import type {
  CompanionContextSnapshot,
  PersonalizedQuickCommand,
} from '../utils/timetable';
import {
  buildFirstStepGoalBreakdown,
  formatPersonalizedGreeting,
  type ComebackPlan,
  type EveningWrapUpPayload,
  type FirstStepBreakdown,
  type MorningNotePayload,
} from '../utils/saturnMemory';
import { getSeasonCountdown } from '../utils/leaderboard';
import type { XpSummaryPayload } from '../utils/leaderboardClient';
import {
  buildRankAnalysisReport,
  type RankAnalysisReport,
  type RankSnapshotForSaturn,
} from '../utils/rankAnalyst';
import type { OrbitRaceStanding, OrbitWeekCountdown } from '../utils/orbiter';
import { SaturnAvatar, type SaturnMoment } from './SaturnAvatar';

const TIMEFRAME_OPTIONS = [
  { label: '30m', minutes: 30 },
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '90-Day', minutes: 240 },
];

interface AssistantPanelProps {
  context: CompanionContextSnapshot;
  quickCommands: PersonalizedQuickCommand[];
  messages: CompanionMessage[];
  isChatting: boolean;
  isGeneratingPlan: boolean;
  isSpeaking: boolean;
  isBusyVoice: boolean;
  voiceStatus: string;
  voicePreset: VoicePreset;
  onSelectVoicePreset: (preset: VoicePreset) => void;
  saturnStyle: SaturnStyle;
  onSelectSaturnStyle: (style: SaturnStyle) => void;
  onSendChat: (text: string) => void;
  onClearChat: () => void;
  onSpeakText: (text: string, label: string) => void;
  onStopSpeaking: () => void;
  onBriefing: () => void;
  onNextTask: () => void;
  onGenerateGoalPlan: (goal: string, timeframeMinutes: number) => void;
  onTapSfx?: () => void;
  dailyNote?: MorningNotePayload | EveningWrapUpPayload | null;
  onDismissDailyNote?: (kind: 'morning' | 'evening') => void;
  onSaveReflectionNote?: (text: string) => void;
  comebackPlan?: ComebackPlan | null;
  onStartComeback?: (plan: ComebackPlan) => void;
  pendingConfirm?: {
    reason: string;
    summaries: string[];
  } | null;
  onConfirmPending?: () => void;
  onCancelPending?: () => void;
  liteEffects?: boolean;
  saturnMoment?: SaturnMoment;
  saturnAvatar?: SaturnAvatarVariant;
  saturnMood?: SaturnMood;
  onSelectSaturnAvatar?: (avatar: SaturnAvatarVariant) => void;
  onSaturnReaction?: (reaction: SaturnReaction) => void;
  onTapPurr?: () => void;
  onSleepNotice?: () => void;
  inviteLocked?: boolean;
  testerLabel?: string | null;
  onOpenAccessGate?: () => void;
  onRankSnapshotLoaded?: (snap: RankSnapshotForSaturn | null) => void;
}

export function AssistantPanel({
  context,
  quickCommands,
  messages,
  isChatting,
  isGeneratingPlan,
  isSpeaking,
  isBusyVoice,
  voiceStatus,
  voicePreset,
  onSelectVoicePreset,
  saturnStyle,
  onSelectSaturnStyle,
  onSendChat,
  onClearChat,
  onSpeakText,
  onStopSpeaking,
  onBriefing,
  onNextTask,
  onGenerateGoalPlan,
  onTapSfx,
  dailyNote,
  onDismissDailyNote,
  onSaveReflectionNote,
  comebackPlan,
  onStartComeback,
  pendingConfirm,
  onConfirmPending,
  onCancelPending,
  liteEffects = false,
  saturnMoment = 'none',
  saturnAvatar = 'classic',
  saturnMood = 'calm',
  onSelectSaturnAvatar,
  onSaturnReaction,
  onTapPurr,
  onSleepNotice,
  inviteLocked = false,
  testerLabel = null,
  onOpenAccessGate,
  onRankSnapshotLoaded,
}: AssistantPanelProps) {
  const isOnline = useOnlineStatus();
  const [chatInput, setChatInput] = useState('');
  const [goalText, setGoalText] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [timeframeMinutes, setTimeframeMinutes] = useState<number>(60);
  const [firstStep, setFirstStep] = useState<FirstStepBreakdown | null>(null);
  const [reflectionDraft, setReflectionDraft] = useState('');
  const [voiceStudioOpen, setVoiceStudioOpen] = useState(false);
  const [reflectionSaved, setReflectionSaved] = useState(false);
  const [comebackDismissed, setComebackDismissed] = useState(false);
  const [rankReport, setRankReport] = useState<RankAnalysisReport | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    void fetch('/api/orbiter/summary', { cache: 'no-store', credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          ok?: boolean;
          weekCountdown?: OrbitWeekCountdown;
          standings?: OrbitRaceStanding[];
          selfLibraryId?: string | null;
          rivals?: Array<{ name: string; xp: number }>;
          selfXpSummary?: XpSummaryPayload | null;
        };
      })
      .then((data) => {
        if (!active || !data?.ok || !data.selfXpSummary) {
          if (active) {
            setRankReport(null);
            onRankSnapshotLoaded?.(null);
          }
          return;
        }
        const myStanding = Array.isArray(data.standings)
          ? data.standings.find((s) => s.entry.libraryId === data.selfLibraryId) ?? null
          : null;
        const report = buildRankAnalysisReport({
          xpSummary: data.selfXpSummary,
          fallbackSeasonXp: data.selfXpSummary.seasonXp,
          weeklyXp: myStanding?.weeklyXp ?? 0,
          orbitRank: myStanding?.rank ?? null,
          orbitDivision: myStanding?.division ?? 'Open Orbit',
          seasonCountdownLabel: getSeasonCountdown().label,
          weekCountdownLabel: data.weekCountdown?.label ?? 'Weekly reset',
          topRival: Array.isArray(data.rivals) && data.rivals.length > 0 ? data.rivals[0] : null,
          openGapsCount: context.openGaps?.length ?? 0,
        });
        setRankReport(report);
        onRankSnapshotLoaded?.(report.snapshot);
      })
      .catch(() => {
        // Offline or unreachable — leave local fallback active silently
      });
    return () => {
      active = false;
    };
  }, [isOnline, context.openGaps?.length, onRankSnapshotLoaded]);

  const activeOrb = isSpeaking || isBusyVoice || isChatting || isGeneratingPlan;
  const saturnState: 'idle' | 'thinking' | 'speaking' =
    isSpeaking || isBusyVoice
      ? 'speaking'
      : isChatting || isGeneratingPlan
        ? 'thinking'
        : 'idle';

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, isChatting]);

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned || isChatting) return;
    onSendChat(cleaned);
    setChatInput('');
  };

  const handleGoalSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = goalText.trim();
    if (!cleaned) {
      setGoalError('Describe a goal or routine to build a plan.');
      return;
    }
    setGoalError(null);
    onGenerateGoalPlan(cleaned, timeframeMinutes);
    setGoalText('');
  };

  const displayStatus = !isOnline
    ? 'Resting offline — tasks & timer keep working'
    : isChatting
      ? 'Thinking with you...'
      : isGeneratingPlan
        ? 'Drafting your plan blueprint...'
        : testerLabel
          ? `${voiceStatus} · ${testerLabel}`
          : voiceStatus;

  const shelfCount = context.shelves
    ? context.shelves.filter((s) => !s.isSystemPinned).length
    : 0;

  return (
    <div
      data-testid="assistant-panel"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
    >
      {/* Main Column: Full-Height Spacious Saturn Conversation */}
      <section
        aria-label="Chat with Saturn"
        className="lg:col-span-8 themed-card rounded-2xl overflow-hidden flex flex-col min-h-[520px] lg:min-h-[620px]"
      >
        {/* Header with Animated SVG Saturn & Subtle Night-Sky Halo in Dark Oak */}
        <header className="relative z-20 px-4 sm:px-5 py-3.5 bg-[#F6EFE2]/86 dark:bg-[#0D131D]/92 border-b border-[#8E6747]/16 dark:border-[#D9B568]/18 flex flex-wrap items-center justify-between gap-3 rounded-t-2xl">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-2xl">
            <div
              className="absolute -left-8 -top-12 w-56 h-40 rounded-full blur-2xl opacity-35 dark:opacity-55"
              style={{
                background:
                  'radial-gradient(circle, rgba(217,181,104,0.38) 0%, rgba(79,169,117,0.18) 55%, transparent 78%)',
              }}
            />
          </div>

          <div className="relative z-10 flex items-center gap-3 min-w-0">
            <SaturnAvatar
              size="md"
              state={saturnState}
              avatarVariant={saturnAvatar}
              mood={saturnMood}
              ambientGlow
              interactive
              orbitMoon
              liteEffects={liteEffects}
              moment={saturnMoment}
              onTapPurr={onTapPurr}
              onReaction={onSaturnReaction}
              onSleepNotice={onSleepNotice}
            />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-[23px] leading-none font-semibold text-[#151F19] dark:text-[#FAF3E8]">
                  <span className="italic text-[#174026] dark:text-[#EAC572] font-medium">Saturn</span>
                </h1>
                <span
                  data-testid="saturn-mood-label"
                  className={`font-mono text-[10px] font-semibold uppercase tracking-[0.1em] ${getMoodLabelAndLine(saturnMood, saturnStyle).badgeTone}`}
                >
                  {getMoodLabelAndLine(saturnMood, saturnStyle).label}
                </span>
              </div>
              <p
                data-testid="voice-status"
                className="text-[12px] text-[#5C4E3F] dark:text-[#BEB09B] mt-1 truncate"
              >
                {displayStatus}
              </p>
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <span
              data-testid="companion-context-strip"
              className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#4F4337] dark:text-[#C8BCAE] whitespace-nowrap"
            >
              <span>{context.pinnedTodayDone}/{context.pinnedTodayTotal} pinned</span>
              <span className="opacity-40">·</span>
              <span>{context.activeStreak}d streak</span>
              <span className="opacity-40">·</span>
              <span>
                {context.weightedScore
                  ? `${context.weightedScore.overallScore} score`
                  : `${context.weeklyAdherencePct}% wk`}
              </span>
              <span className="opacity-40">·</span>
              <span>{shelfCount} shelves</span>
            </span>

            {activeOrb && (
              <button
                type="button"
                onClick={onStopSpeaking}
                aria-label="Stop speaking"
                className="w-9 h-9 rounded-xl border border-[#346B8A]/35 dark:border-[#D9B568]/40 bg-[#DCE8EE] dark:bg-[#24201A] text-[#1C261F] dark:text-[#F5DC9B] hover:bg-[#C8DAE3] dark:hover:bg-[#312A20] inline-flex items-center justify-center cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              </button>
            )}

            {messages.length > 0 && !activeOrb && (
              <button
                type="button"
                onClick={onClearChat}
                aria-label="Clear chat history"
                title="Clear chat history"
                className="w-9 h-9 rounded-xl bg-white dark:bg-[#1B1F26] border border-[#BFAD85]/45 dark:border-white/12 text-[#6E6050] dark:text-[#A99F92] hover:text-[#A63A2B] dark:hover:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#3B1F19] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Offline / Private Beta Access Notice */}
        {!isOnline && (
          <div
            data-testid="saturn-offline-banner"
            className="px-4 sm:px-5 py-2.5 bg-[#FEF3C7]/90 dark:bg-[#2F210D] border-b border-[#D97706]/25 flex items-center gap-2 text-[12px] font-medium text-[#78350F] dark:text-[#FCD34D]"
          >
            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Saturn is resting while offline. Your shelves, tasks, and focus timer keep working.</span>
          </div>
        )}

        {isOnline && inviteLocked && onOpenAccessGate && (
          <div
            data-testid="saturn-invite-banner"
            className="px-4 sm:px-5 py-2.5 bg-[#F6EFE2] dark:bg-[#1E242D] border-b border-[#8E6747]/20 dark:border-[#D9B568]/25 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#3E3328] dark:text-[#DDD2C1]"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <KeyRound className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
              <span>Enter your invite code once to chat with Saturn.</span>
            </span>
            <button
              type="button"
              data-testid="saturn-open-gate-btn"
              onClick={onOpenAccessGate}
              className="library-dark-btn min-h-[32px] px-3 rounded-lg text-[11.5px] font-semibold cursor-pointer"
            >
              Enter code
            </button>
          </div>
        )}

        {/* Working Day Context Strip when active */}
        {context.workSchedule?.enabled && (
          <div className="px-4 sm:px-5 py-2 bg-[#EEF4EF]/80 dark:bg-[#111A15]/78 border-b border-[#1D4A2E]/10 dark:border-[#4FA975]/20 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[#1D4A2E] dark:text-[#88D1A4]">
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              {context.workSchedule.label}:
            </span>
            <span className="font-mono tabular-nums">
              {context.workSchedule.activeToday
                ? `${context.workSchedule.blockedRangeLabel} blocked`
                : 'Day off today'}
            </span>
            <span className="opacity-45">·</span>
            <span className="truncate">
              {context.workSchedule.formattedSummary}
            </span>
          </div>
        )}

        {/* Scrollable Chat Thread */}
        <div
          data-testid="companion-chat-thread"
          className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 flex flex-col gap-3 bg-[#FAF5EC]/55 dark:bg-[#0F131A]/75"
        >
          {/* Once-a-day Morning Note / Evening Wrap-up Card */}
          {dailyNote && (
            <div
              data-testid={`daily-note-${dailyNote.kind}`}
              className="rounded-2xl bg-[#FFFDF8] dark:bg-[#171C24] border border-[#1D4A2E]/22 dark:border-[#D9B568]/28 px-4 py-3 flex flex-col gap-2 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="catalog-kicker text-[#1D4A2E] dark:text-[#D9B568]">
                    {dailyNote.kind === 'morning' ? 'Morning Note' : 'Evening Wrap-up'}
                  </p>
                  <p className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-snug">
                    {dailyNote.greeting}
                  </p>
                </div>
                {onDismissDailyNote && (
                  <button
                    type="button"
                    data-testid="dismiss-daily-note-btn"
                    onClick={() => onDismissDailyNote(dailyNote.kind)}
                    className="text-[11px] font-semibold text-[#6E6050] dark:text-[#A99F92] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] px-2 py-1 rounded-lg cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                )}
              </div>
              <p className="text-[12.5px] leading-relaxed text-[#4F4337] dark:text-[#C8BCAE]">
                {dailyNote.body}
              </p>
              {dailyNote.kind === 'evening' && onSaveReflectionNote && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    data-testid="evening-reflection-input"
                    value={reflectionDraft}
                    onChange={(e) => {
                      setReflectionDraft(e.target.value);
                      if (reflectionSaved) setReflectionSaved(false);
                    }}
                    placeholder="Optional weekly reflection note..."
                    className="themed-input flex-1 min-w-0 min-h-[36px] px-3 rounded-xl text-[12px] focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="save-evening-reflection-btn"
                    disabled={!reflectionDraft.trim()}
                    onClick={() => {
                      onSaveReflectionNote(reflectionDraft.trim());
                      setReflectionDraft('');
                      setReflectionSaved(true);
                    }}
                    className="library-blue-btn min-h-[36px] px-3 rounded-xl text-[11.5px] font-semibold cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    {reflectionSaved ? 'Saved' : 'Save'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Gentle Comeback Help Card after missed days */}
          {comebackPlan && !comebackDismissed && (
            <div
              data-testid="comeback-help-card"
              className="rounded-2xl bg-[#EEF4EF]/90 dark:bg-[#14221B] border border-[#1D4A2E]/20 dark:border-[#4FA975]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="catalog-kicker text-[#1D4A2E] dark:text-[#7CD09E]">Comeback Help</p>
                <p className="text-[12.5px] text-[#283B2E] dark:text-[#CFE5D6] leading-snug mt-0.5">
                  {comebackPlan.message}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onStartComeback && (
                  <button
                    type="button"
                    data-testid="comeback-start-btn"
                    onClick={() => onStartComeback(comebackPlan)}
                    className="library-dark-btn min-h-[34px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Start 15m Restart
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setComebackDismissed(true)}
                  className="text-[11px] font-semibold text-[#4F6155] dark:text-[#98BBA4] px-2 py-1 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Compact Rank Analyst & Gap-Fill Tools Strip */}
          <div
            data-testid="saturn-rank-analyst-strip"
            className="mb-3 rounded-2xl bg-[#F4EFE4] dark:bg-[#161B25] border border-[#BFAD85]/40 dark:border-[#D9B568]/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#D9B568]">
                Saturn Rank Analyst
              </p>
              <p className="text-[12px] font-mono text-[#1C261F] dark:text-[#EFE6D8] truncate">
                {rankReport
                  ? `${rankReport.snapshot.todayXp}/${rankReport.snapshot.dailyCap} XP today · ${rankReport.snapshot.batchTitle} (${rankReport.snapshot.seasonXp} XP) · Legacy Lv.${rankReport.snapshot.legacyLevel}${rankReport.snapshot.orbitRank ? ` · Orbit #${rankReport.snapshot.orbitRank}` : ''}`
                  : 'Sign in with your Library ID for live 160 XP/day & Orbit Race analysis.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isChatting}
                data-testid="saturn-analyze-rank-btn"
                onClick={() => {
                  onTapSfx?.();
                  onSendChat('Analyze my current rank, daily 160 XP cap remaining, Legacy Level, and next best move.');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A] text-[12px] font-semibold cursor-pointer disabled:opacity-55 whitespace-nowrap"
              >
                Analyze Rank
              </button>
              <button
                type="button"
                disabled={isChatting}
                data-testid="saturn-fill-gaps-btn"
                onClick={() => {
                  onTapSfx?.();
                  onSendChat('Suggest blocks to fill my open gaps today while respecting my working-day hours and wind-down cutoff.');
                }}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#E8DFD2] text-[12px] font-semibold cursor-pointer disabled:opacity-55 whitespace-nowrap"
              >
                Fill My Gaps
              </button>
            </div>
          </div>

          {messages.length === 0 ? (
            <div className="my-auto max-w-[460px] mx-auto text-center py-8 flex flex-col items-center gap-3">
              <SaturnAvatar
                size="lg"
                state={saturnState}
                avatarVariant={saturnAvatar}
                mood={saturnMood}
                ambientGlow
                interactive
                orbitMoon
                liteEffects={liteEffects}
                moment={saturnMoment}
                onTapPurr={onTapPurr}
                onReaction={onSaturnReaction}
                onSleepNotice={onSleepNotice}
              />
              <p className="font-display text-[26px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-1">
                {formatPersonalizedGreeting(context.userName)}.
              </p>
              <p className="text-[13.5px] leading-relaxed text-[#4F4337] dark:text-[#B9AFA2]">
                I&apos;m Saturn, an AI companion and gentle mentor living in Task Library. I read your real shelves, timetable, and working-day hours—and can add tasks, pin goals, or reschedule conflicts when you ask.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`flex items-start gap-2 max-w-[88%] ${
                    msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <SaturnAvatar
                      size="xs"
                      state="idle"
                      avatarVariant={saturnAvatar}
                      mood={saturnMood}
                      ambientGlow={false}
                      liteEffects={liteEffects}
                      className="mt-1.5"
                    />
                  )}
                  <div
                    className={`rounded-2xl px-4 py-2.5 text-[13.5px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#2A2319] dark:text-[#F7E8C3] dark:border dark:border-[#D9B568]/30'
                        : 'bg-white dark:bg-[#191D24] border border-[#BFAD85]/40 dark:border-white/10 text-[#1C261F] dark:text-[#EFE6D8]'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>

                {msg.role === 'assistant' &&
                  msg.appliedActions &&
                  msg.appliedActions.length > 0 && (
                    <div
                      data-testid="assistant-applied-actions"
                      className="flex flex-wrap gap-1.5 pl-8 max-w-[90%]"
                    >
                      {msg.appliedActions.map((summary, idx) => (
                        <span
                          key={`${msg.id}-act-${idx}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#E4F0E9] dark:bg-[#162C20] border border-[#2D6E48]/30 dark:border-[#4FA975]/38 px-2.5 py-0.5 text-[11.5px] font-medium text-[#1D4A2E] dark:text-[#8CD6A8]"
                        >
                          <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{summary}</span>
                        </span>
                      ))}
                    </div>
                  )}

                {msg.role === 'assistant' && (
                  <button
                    type="button"
                    onClick={() => onSpeakText(msg.text, 'Speaking reply...')}
                    className="inline-flex items-center gap-1 pl-8 text-[11px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" aria-hidden="true" />
                    <span>Read aloud</span>
                  </button>
                )}
              </div>
            ))
          )}
          {isChatting && (
            <div className="flex items-center gap-2 text-[12.5px] italic text-[#6E6050] dark:text-[#A99F92]">
              <SaturnAvatar
                size="xs"
                state="thinking"
                avatarVariant={saturnAvatar}
                mood="curious"
                ambientGlow={false}
              />
              <span>Saturn is charting a reply...</span>
            </div>
          )}

          {/* Confirmation Guard before delete or multi-item edits */}
          {pendingConfirm && (
            <div
              data-testid="saturn-confirm-card"
              role="alertdialog"
              aria-label="Confirm Saturn changes"
              className="rounded-2xl bg-[#FFF6F2] dark:bg-[#2B1B18] border border-[#A63A2B]/35 dark:border-[#E07A67]/40 px-4 py-3 flex flex-col gap-2"
            >
              <p className="text-[12.5px] font-semibold text-[#8F3824] dark:text-[#F5B0A1]">
                {pendingConfirm.reason} Apply {pendingConfirm.summaries.length === 1 ? 'this change' : `these ${pendingConfirm.summaries.length} changes`}?
              </p>
              <ul className="flex flex-col gap-0.5 text-[12px] text-[#5C362C] dark:text-[#EAD3CE] list-disc pl-4">
                {pendingConfirm.summaries.map((item, idx) => (
                  <li key={`confirm-${idx}`}>{item}</li>
                ))}
              </ul>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="saturn-confirm-yes-btn"
                  onClick={onConfirmPending}
                  className="library-dark-btn min-h-[36px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  data-testid="saturn-confirm-cancel-btn"
                  onClick={onCancelPending}
                  className="library-blue-btn min-h-[36px] px-3.5 rounded-xl text-[12px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        {/* Personalized Prompts + Composer */}
        <footer className="px-4 sm:px-5 py-3.5 bg-[#FFFDF8] dark:bg-[#14181F] border-t border-[#8E6747]/15 dark:border-[#D9B568]/16 flex flex-col gap-2.5">
          <div
            data-testid="personalized-quick-commands"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          >
            {quickCommands.map((cmd) => (
              <button
                key={cmd.id}
                type="button"
                disabled={isChatting}
                onClick={() => {
                  onTapSfx?.();
                  onSendChat(cmd.prompt);
                }}
                className="min-h-[34px] px-3 rounded-xl bg-[#F4EFE4] dark:bg-[#1D2129] border border-[#BFAD85]/48 dark:border-[#D9B568]/22 hover:bg-[#E7F0EA] dark:hover:bg-[#242B26] hover:border-[#1D4A2E]/40 dark:hover:border-[#D9B568]/45 disabled:opacity-55 text-[12px] font-medium text-[#1C261F] dark:text-[#E8DFD2] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {cmd.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleChatSubmit} className="flex items-center gap-2">
            <label htmlFor="companion-chat-input" className="sr-only">
              Talk with Saturn
            </label>
            <input
              id="companion-chat-input"
              data-testid="companion-chat-input"
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask, add a task, pin a goal, or fix day..."
              disabled={isChatting}
              className="themed-input flex-1 min-w-0 min-h-[44px] rounded-xl px-3.5 text-[13.5px] focus:outline-none"
            />
            <button
              type="submit"
              data-testid="companion-chat-send"
              disabled={isChatting || !chatInput.trim()}
              aria-label="Send message"
              className="w-11 h-11 min-h-[44px] min-w-[44px] rounded-xl library-dark-btn inline-flex items-center justify-center shrink-0 disabled:opacity-45 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
            </button>
          </form>
        </footer>
      </section>

      {/* Side Column: Saturn Pet Studio + Voice Briefings + Plan Blueprint Builder */}
      <aside className="lg:col-span-4 flex flex-col gap-4">
        <section
          aria-label="Saturn pet studio and ambience"
          data-testid="saturn-studio-card"
          className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="catalog-kicker">Companion Studio</p>
              <p
                data-testid="saturn-mood-caption"
                className="text-[12.5px] font-medium text-[#2F251C] dark:text-[#E6DAC8] mt-1 leading-snug"
              >
                {getMoodLabelAndLine(saturnMood, saturnStyle).line}
              </p>
            </div>
            <span
              className={`font-mono text-[10.5px] font-semibold uppercase tracking-[0.08em] shrink-0 ${getMoodLabelAndLine(saturnMood, saturnStyle).badgeTone}`}
            >
              {getMoodLabelAndLine(saturnMood, saturnStyle).label}
            </span>
          </div>

          {/* 4 Cartoonish Saturn Avatar Picker */}
          <div className="flex flex-col gap-1.5">
            <span className="catalog-kicker">Avatar</span>
            <div
              className="grid grid-cols-4 gap-1.5"
              role="group"
              aria-label="Choose Saturn avatar"
              data-testid="saturn-avatar-picker"
            >
              {SATURN_AVATARS.map((opt) => {
                const selected = saturnAvatar === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`saturn-avatar-${opt.id}`}
                    aria-pressed={selected}
                    title={opt.tagline}
                    onClick={() => {
                      onTapSfx?.();
                      onSelectSaturnAvatar?.(opt.id);
                    }}
                    className={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 cursor-pointer transition-all border ${
                      selected
                        ? 'bg-[#E5EFE8] dark:bg-[#232F27] border-[#174026] dark:border-[#EAC572] shadow-sm'
                        : 'bg-[#F8F1E3]/80 dark:bg-[#1B1713] border-[#8E6747]/22 dark:border-white/10 hover:border-[#174026]/40 dark:hover:border-[#EAC572]/40'
                    }`}
                  >
                    <SaturnAvatar
                      size="sm"
                      avatarVariant={opt.id}
                      mood={selected ? saturnMood : 'happy'}
                      ambientGlow={false}
                      liteEffects={liteEffects}
                    />
                    <span className="text-[11px] font-semibold text-[#151F19] dark:text-[#FAF3E8] leading-none">
                      {opt.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="pt-2 border-t border-[#8E6747]/15 dark:border-white/10 text-[11px] leading-snug text-[#6E6050] dark:text-[#9A8F82]">
            Tap Saturn&apos;s avatar directly above anytime for mood reactions and purrs.
          </p>
        </section>

        <section
          aria-label="Voice and style settings"
          className="themed-card rounded-2xl overflow-hidden"
        >
          <button
            type="button"
            data-testid="saturn-voice-style-toggle"
            aria-expanded={voiceStudioOpen}
            onClick={() => setVoiceStudioOpen((prev) => !prev)}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
          >
            <div className="min-w-0">
              <h2 className="font-display text-[18px] font-semibold text-[#151F19] dark:text-[#FAF3E8] leading-tight">
                Voice &amp; Style
              </h2>
              <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] mt-0.5 capitalize truncate">
                {saturnStyle} · {voicePreset} voice
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#6E6050] dark:text-[#A99F92] shrink-0 transition-transform duration-200 ${
                voiceStudioOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {voiceStudioOpen && (
            <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBusyVoice || isChatting}
                  onClick={onBriefing}
                  className="min-h-[40px] px-3 rounded-xl bg-[#F4EFE4] dark:bg-[#1E222A] border border-[#BFAD85]/48 dark:border-[#D9B568]/22 hover:bg-[#EAE2D2] dark:hover:bg-[#262B35] disabled:opacity-55 text-[12px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                  <span>Saturn&apos;s Note</span>
                </button>

                <button
                  type="button"
                  disabled={isBusyVoice || isChatting}
                  onClick={onNextTask}
                  className="min-h-[40px] px-3 rounded-xl bg-[#F4EFE4] dark:bg-[#1E222A] border border-[#BFAD85]/48 dark:border-[#D9B568]/22 hover:bg-[#EAE2D2] dark:hover:bg-[#262B35] disabled:opacity-55 text-[12px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <ArrowRight className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                  <span>Next Block</span>
                </button>
              </div>

              <div className="pt-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-1.5">
                <span className="catalog-kicker">Style</span>
                <div
                  className="grid grid-cols-2 gap-1.5"
                  role="group"
                  aria-label="Saturn style"
                  data-testid="saturn-style-group"
                >
                  {(
                    [
                      { id: 'buddy' as const, label: 'Buddy', hint: 'Playful' },
                      { id: 'mentor' as const, label: 'Mentor', hint: 'Calm, direct' },
                    ]
                  ).map((opt) => {
                    const selected = saturnStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`saturn-style-${opt.id}`}
                        aria-pressed={selected}
                        onClick={() => {
                          onTapSfx?.();
                          onSelectSaturnStyle(opt.id);
                        }}
                        className={`min-h-[40px] px-2.5 py-1.5 rounded-xl text-left flex flex-col justify-center leading-tight cursor-pointer ${
                          selected ? 'library-blue-btn-active' : 'library-blue-btn'
                        }`}
                      >
                        <span className="text-[12px] font-semibold">{opt.label}</span>
                        <span className={`text-[10px] mt-0.5 ${selected ? 'opacity-85' : 'text-[#6E6050] dark:text-[#A99F92]'}`}>
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-1.5">
                <span className="catalog-kicker">Voice Tone</span>
                <div
                  className="grid grid-cols-3 gap-1.5"
                  role="group"
                  aria-label="Soft voice preset"
                >
                  {VOICE_PRESETS.map((preset) => {
                    const selected = voicePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelectVoicePreset(preset.id)}
                        className={`min-h-[36px] px-2 rounded-xl text-[12px] font-semibold cursor-pointer ${
                          selected ? 'library-blue-btn-active' : 'library-blue-btn'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        <section
          aria-label="Plan with Saturn"
          className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight">
              Plan with Saturn
            </h2>
          </div>

          <form onSubmit={handleGoalSubmit} className="flex flex-col gap-2.5">
            <p className="text-[12px] text-[#5C4939] dark:text-[#B9AFA2] leading-relaxed">
              Turn any goal into a structured blueprint placed in your open slots outside busy hours.
            </p>
            <label htmlFor="assistant-plan-goal-input" className="sr-only">
              Goal or routine to plan
            </label>
            <input
              id="assistant-plan-goal-input"
              data-testid="assistant-plan-goal-input"
              type="text"
              value={goalText}
              onChange={(e) => {
                setGoalText(e.target.value);
                if (goalError) setGoalError(null);
              }}
              placeholder="e.g. Build a 90-day Python habit"
              disabled={isGeneratingPlan}
              className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[13.5px] focus:outline-none"
            />

            <div
              role="group"
              aria-label="Target plan duration"
              className="grid grid-cols-4 gap-1.5"
            >
              {TIMEFRAME_OPTIONS.map((opt) => {
                const active = timeframeMinutes === opt.minutes;
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      onTapSfx?.();
                      setTimeframeMinutes(opt.minutes);
                    }}
                    className={`min-h-[38px] rounded-xl text-[12px] font-semibold cursor-pointer ${
                      active ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="assistant-first-step-btn"
                disabled={isGeneratingPlan}
                onClick={() => {
                  const cleaned = goalText.trim();
                  if (!cleaned) {
                    setGoalError('Describe a goal or routine first.');
                    return;
                  }
                  setGoalError(null);
                  onTapSfx?.();
                  setFirstStep(buildFirstStepGoalBreakdown(cleaned, context));
                }}
                className="library-blue-btn min-h-[44px] px-2.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                First 15m Step
              </button>

              <button
                type="submit"
                data-testid="assistant-build-plan-btn"
                disabled={isGeneratingPlan}
                className="library-dark-btn min-h-[44px] px-2.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isGeneratingPlan ? 'Drafting...' : 'Build Blueprint'}
                </span>
              </button>
            </div>

            {firstStep && (
              <div
                data-testid="goal-first-step-card"
                className="rounded-xl bg-[#EEF4EF] dark:bg-[#14221B] border border-[#1D4A2E]/18 dark:border-[#4FA975]/30 p-3 flex flex-col gap-1.5"
              >
                <p className="catalog-kicker text-[#1D4A2E] dark:text-[#7CD09E]">First 15-minute step</p>
                <p className="text-[12.5px] text-[#1C261F] dark:text-[#E8F3EC] leading-snug">
                  {firstStep.firstStep} during <span className="font-mono">{firstStep.suggestedSlotLabel}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onGenerateGoalPlan(firstStep.goal, timeframeMinutes);
                    setFirstStep(null);
                    setGoalText('');
                  }}
                  className="self-start text-[11.5px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] hover:underline cursor-pointer"
                >
                  Open full Blueprint Builder →
                </button>
              </div>
            )}

            {goalError && (
              <p
                role="alert"
                className="text-[12px] text-[#A63A2B] dark:text-[#F2A391] bg-[#FFF5F2] dark:bg-[#3A1E19] border border-[#A63A2B]/30 dark:border-[#F2A391]/25 rounded-xl px-3 py-2"
              >
                {goalError}
              </p>
            )}
          </form>
        </section>
      </aside>
    </div>
  );
}
