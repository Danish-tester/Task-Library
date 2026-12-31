import { useEffect, useMemo, useState } from 'react';
import {
  BellOff,
  BookOpen,
  Headphones,
  Heart,
  Loader2,
  Moon,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import type {
  AmbientSoundId,
  FocusDurationMinutes,
  MusicCategory,
  MusicTrackId,
  RoyaltyFreeTrack,
  SaturnAvatarVariant,
  TaskItem,
} from '../types/assistant';
import type { SaturnMood, SaturnReaction } from '../utils/saturnPet';
import { formatTime12h } from '../utils/schedule';
import {
  NEBULA_SOUNDSCAPES,
  SOUNDSCAPE_CATEGORIES,
  filterSoundscapes,
  loadFavoriteTrackIds,
  toggleFavoriteTrackId,
} from '../utils/soundscapes';
import { setAmbientLayer, stopAmbientLayer } from '../utils/ambientLayer';
import { SaturnAvatar } from './SaturnAvatar';

const FOCUS_PRESETS: FocusDurationMinutes[] = [15, 25, 45, 50];
const SLEEP_TIMER_OPTIONS: Array<{ label: string; minutes: number }> = [
  { label: 'Off', minutes: 0 },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '60m', minutes: 60 },
];
const AMBIENT_LAYER_OPTIONS: Array<{ id: AmbientSoundId; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'rain', label: 'Rain' },
  { id: 'fireplace', label: 'Hearth' },
  { id: 'night', label: 'Night' },
  { id: 'library', label: 'Room' },
  { id: 'orbit', label: 'Orbit' },
];

interface FocusViewProps {
  focusMinutes: FocusDurationMinutes;
  focusSecondsLeft: number;
  isFocusRunning: boolean;
  todayFocusMinutes: number;
  dailyFocusTargetMinutes: number;
  openTasks: TaskItem[];
  activeTaskId: string | null;
  onSelectActiveTask: (taskId: string | null) => void;
  onSelectFocusMinutes: (minutes: FocusDurationMinutes) => void;
  onToggleFocusRunning: () => void;
  onResetFocusTimer: () => void;
  activeTrack: RoyaltyFreeTrack;
  isMusicPlaying: boolean;
  isMusicBuffering: boolean;
  musicError: string | null;
  volume: number;
  onChangeVolume: (vol: number) => void;
  onToggleMusicPlay: () => void;
  onPauseMusic?: () => void;
  onSelectTrack: (trackId: MusicTrackId, autoPlay?: boolean) => void;
  onStepTrack: (dir: -1 | 1) => void;
  quietMode?: boolean;
  onToggleQuietMode?: () => void;
  completedSessionMinutes?: number | null;
  onDismissCompletedSession?: () => void;
  onOpenMoments?: () => void;
  onShareStory?: (minutes: number) => void;
  liteEffects?: boolean;
  saturnAvatar?: SaturnAvatarVariant;
  saturnMood?: SaturnMood;
  onSaturnReaction?: (reaction: SaturnReaction) => void;
  onTapPurr?: () => void;
  onSleepNotice?: () => void;
}

export function FocusView({
  focusMinutes,
  focusSecondsLeft,
  isFocusRunning,
  todayFocusMinutes,
  dailyFocusTargetMinutes,
  openTasks,
  activeTaskId,
  onSelectActiveTask,
  onSelectFocusMinutes,
  onToggleFocusRunning,
  onResetFocusTimer,
  activeTrack,
  isMusicPlaying,
  isMusicBuffering,
  musicError,
  volume,
  onChangeVolume,
  onToggleMusicPlay,
  onPauseMusic,
  onSelectTrack,
  onStepTrack,
  quietMode = false,
  onToggleQuietMode,
  completedSessionMinutes = null,
  onDismissCompletedSession,
  onOpenMoments,
  onShareStory,
  liteEffects = false,
  saturnAvatar = 'classic',
  saturnMood = 'focused',
  onSaturnReaction,
  onTapPurr,
  onSleepNotice,
}: FocusViewProps) {
  const [category, setCategory] = useState<MusicCategory | 'Favorites'>('All');
  const [favorites, setFavorites] = useState<MusicTrackId[]>(() => loadFavoriteTrackIds());
  const [customMinutes, setCustomMinutes] = useState(String(focusMinutes));
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [sleepEndsAtMs, setSleepEndsAtMs] = useState<number | null>(null);
  const [ambientLayerId, setAmbientLayerId] = useState<AmbientSoundId>('off');
  const [ambientLevel, setAmbientLevel] = useState(0.35);

  useEffect(() => {
    setCustomMinutes(String(focusMinutes));
  }, [focusMinutes]);

  // Apply secondary procedural ambient layer (max 2 layers alongside primary CC BY 4.0 track)
  useEffect(() => {
    setAmbientLayer(ambientLayerId, ambientLevel);
  }, [ambientLayerId, ambientLevel]);

  // Stop ambient layer cleanly on unmount
  useEffect(() => {
    return () => {
      stopAmbientLayer();
    };
  }, []);

  // Sleep timer countdown gently stops both audio layers
  useEffect(() => {
    if (!sleepEndsAtMs) return;
    const id = window.setInterval(() => {
      if (Date.now() >= sleepEndsAtMs) {
        setSleepEndsAtMs(null);
        setSleepMinutes(0);
        setAmbientLayerId('off');
        stopAmbientLayer();
        if (isMusicPlaying) {
          if (onPauseMusic) onPauseMusic();
          else onToggleMusicPlay();
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAtMs, isMusicPlaying, onPauseMusic, onToggleMusicPlay]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const filteredTracks = useMemo(
    () => filterSoundscapes(category, favoriteSet),
    [category, favoriteSet],
  );

  const handleToggleFavorite = (trackId: MusicTrackId) => {
    setFavorites((prev) => toggleFavoriteTrackId(prev, trackId));
  };

  const handleSelectSleepTimer = (minutes: number) => {
    setSleepMinutes(minutes);
    setSleepEndsAtMs(minutes > 0 ? Date.now() + minutes * 60_000 : null);
  };

  const handleApplyCustomMinutes = () => {
    const parsed = Math.round(Number(customMinutes));
    if (!Number.isFinite(parsed) || parsed < 5 || parsed > 180) return;
    onSelectFocusMinutes(parsed);
  };

  const mins = Math.floor(focusSecondsLeft / 60);
  const secs = focusSecondsLeft % 60;
  const formattedTimer = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const totalDurationSeconds = focusMinutes * 60;
  const progress =
    totalDurationSeconds === 0
      ? 0
      : Math.min(1, Math.max(0, 1 - focusSecondsLeft / totalDurationSeconds));
  const ringRadius = 92;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progress);

  const targetPct = Math.min(
    100,
    dailyFocusTargetMinutes > 0
      ? Math.round((todayFocusMinutes / dailyFocusTargetMinutes) * 100)
      : 0,
  );

  const selectedTask = openTasks.find((t) => t.id === activeTaskId) ?? openTasks[0] ?? null;

  return (
    <div data-testid="focus-view" className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Column: Focus Session Timer */}
      <section
        aria-label="Focus timer"
        className="lg:col-span-5 themed-card rounded-2xl p-5 sm:p-6 flex flex-col gap-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] leading-none font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Focus <span className="italic text-[#1D4A2E] dark:text-[#D9B568] font-medium">Sanctuary</span>
            </h1>
            <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] mt-1">
              Quiet deep-work timer · survives screen lock &amp; reload
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isFocusRunning && (
              <SaturnAvatar
                size="sm"
                state="idle"
                avatarVariant={saturnAvatar}
                mood={saturnMood}
                ambientGlow={false}
                moment="focus"
                interactive
                liteEffects={liteEffects}
                onTapPurr={onTapPurr}
                onReaction={onSaturnReaction}
                onSleepNotice={onSleepNotice}
              />
            )}
            <span className="font-mono text-[11.5px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92] tabular-nums whitespace-nowrap shrink-0">
              {todayFocusMinutes}m / {dailyFocusTargetMinutes}m
            </span>
          </div>
        </div>

        {/* Skippable End-of-Session Sheet */}
        {completedSessionMinutes !== null && (
          <div
            data-testid="focus-end-sheet"
            role="status"
            className="rounded-xl bg-[#E7F2EB] dark:bg-[#14271D] border border-[#1D4A2E]/25 dark:border-[#4FA975]/35 p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                  Session complete · +{completedSessionMinutes}m logged
                </p>
                <p className="text-[12px] text-[#4F4337] dark:text-[#C8BCAE]">
                  Take a breath or capture a private Moment Page.
                </p>
              </div>
              {onDismissCompletedSession && (
                <button
                  type="button"
                  aria-label="Dismiss session summary"
                  onClick={onDismissCompletedSession}
                  className="w-10 h-10 rounded-lg text-[#4F4337] dark:text-[#C8BCAE] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onShareStory && (
                <button
                  type="button"
                  onClick={() => {
                    const mins = completedSessionMinutes;
                    onDismissCompletedSession?.();
                    onShareStory(mins);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#D9B568] text-[#151006] text-[12.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Share 48h Story</span>
                </button>
              )}
              {onOpenMoments && (
                <button
                  type="button"
                  onClick={() => {
                    onDismissCompletedSession?.();
                    onOpenMoments();
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                  <span>Log Moment Page</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Task Selector */}
        <div>
          <label
            htmlFor="focus-task-select"
            className="catalog-kicker block mb-1.5"
          >
            Working on
          </label>
          <select
            id="focus-task-select"
            value={selectedTask?.id ?? ''}
            onChange={(e) => onSelectActiveTask(e.target.value || null)}
            className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px] focus:outline-none"
          >
            {openTasks.length === 0 ? (
              <option value="">Free focus session</option>
            ) : (
              openTasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {formatTime12h(task.time)} — {task.title}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Large Circular Countdown */}
        <div className="flex flex-col items-center py-2">
          <div className="relative w-[220px] h-[220px] flex items-center justify-center">
            <svg className="w-[220px] h-[220px] -rotate-90" viewBox="0 0 220 220" aria-hidden="true">
              <circle
                cx="110"
                cy="110"
                r={ringRadius}
                fill="none"
                className="stroke-[#E6DDD0] dark:stroke-white/10"
                strokeWidth="10"
              />
              <circle
                cx="110"
                cy="110"
                r={ringRadius}
                fill="none"
                stroke={isFocusRunning ? '#4FA975' : '#D9B568'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5">
              <span
                data-testid="focus-timer-display"
                className="font-mono tabular-nums text-[44px] leading-none font-bold text-[#1C261F] dark:text-[#F4ECE0]"
              >
                {formattedTimer}
              </span>
              <span className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-2 line-clamp-1">
                {isFocusRunning ? 'Deep focus in progress' : `${focusMinutes}m block ready`}
              </span>
            </div>
          </div>
        </div>

        {/* Duration Presets (15, 25, 45, 50) + Custom */}
        <div className="flex flex-col gap-2">
          <div
            role="group"
            aria-label="Focus block duration"
            className="grid grid-cols-4 gap-2"
          >
            {FOCUS_PRESETS.map((minsOption) => {
              const active = focusMinutes === minsOption;
              return (
                <button
                  key={minsOption}
                  type="button"
                  data-testid={`focus-preset-${minsOption}`}
                  aria-pressed={active}
                  onClick={() => onSelectFocusMinutes(minsOption)}
                  className={`min-h-[44px] rounded-xl font-mono text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
                    active
                      ? 'library-blue-btn-active'
                      : 'bg-white dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#E8DFD2] hover:bg-[#FAF4E8] dark:hover:bg-[#262B35]'
                  }`}
                >
                  {minsOption}m
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={5}
              max={180}
              aria-label="Custom focus minutes"
              value={customMinutes}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="themed-input w-24 min-h-[44px] px-3 rounded-xl font-mono text-[13px] tabular-nums"
            />
            <button
              type="button"
              onClick={handleApplyCustomMinutes}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[#3E3328] dark:text-[#E8DFD2] text-[12.5px] font-semibold cursor-pointer hover:bg-[#E5DCCB] dark:hover:bg-[#262B35]"
            >
              Set custom min
            </button>
            {onToggleQuietMode && (
              <button
                type="button"
                aria-pressed={quietMode}
                data-testid="focus-quiet-mode-btn"
                onClick={onToggleQuietMode}
                className={`ml-auto min-h-[44px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  quietMode
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                    : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#C8BCAE]'
                }`}
              >
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Quiet</span>
              </button>
            )}
          </div>
        </div>

        {/* Primary Timer Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            data-testid="focus-play-pause-btn"
            onClick={onToggleFocusRunning}
            className="library-dark-btn flex-1 min-h-[48px] rounded-xl text-[14.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isFocusRunning ? (
              <>
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Start Focus</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="focus-reset-btn"
            onClick={onResetFocusTimer}
            aria-label="Reset focus timer"
            className="w-12 h-12 rounded-xl bg-white dark:bg-[#1E222A] border border-[#BFAD85]/50 dark:border-white/12 hover:bg-[#FAF4E8] dark:hover:bg-[#262B35] text-[#1C261F] dark:text-[#E8DFD2] inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Daily Focus Target Meter */}
        <div className="pt-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#4F4337] dark:text-[#C8BCAE]">Daily focus target</span>
            <span className="font-mono font-semibold text-[#1C261F] dark:text-[#F5DC9B] tabular-nums">
              {targetPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#E6DDD0] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#2D6E48] dark:bg-[#4FA975] transition-[width] duration-300"
              style={{ width: `${targetPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* Right Column: Nebula Soundscapes (16 Verified CC BY 4.0 Tracks + 2nd Layer Mixer) */}
      <section
        aria-label="Nebula Soundscapes"
        className="lg:col-span-7 themed-card rounded-2xl overflow-hidden flex flex-col"
      >
        {/* Now Playing Deck */}
        <div className="p-5 sm:p-6 bg-gradient-to-b from-[#F4EAD2]/62 to-[#EFE6D4]/75 dark:from-[#1B1916] dark:to-[#13171D] border-b border-[#8E6747]/16 dark:border-[#D9B568]/16 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#1D4A2E] dark:bg-[#241E17] dark:border dark:border-[#D9B568]/35 text-[#FAF6EE] dark:text-[#F5DC9B] flex items-center justify-center shrink-0">
                {isMusicPlaying ? (
                  <div className="flex items-end gap-[3px] h-5" aria-hidden="true">
                    <span className="w-1 h-4 rounded-full bg-[#E8D5A8] eq-bar-playing" />
                    <span
                      className="w-1 h-5 rounded-full bg-[#E8D5A8] eq-bar-playing"
                      style={{ animationDelay: '0.18s' }}
                    />
                    <span
                      className="w-1 h-3.5 rounded-full bg-[#E8D5A8] eq-bar-playing"
                      style={{ animationDelay: '0.32s' }}
                    />
                  </div>
                ) : (
                  <Headphones className="w-5 h-5" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0">
                <p className="catalog-kicker">
                  Nebula Soundscapes · {NEBULA_SOUNDSCAPES.length} tracks · {activeTrack.category}
                </p>
                <h2 className="font-display text-[23px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                  {activeTrack.title}
                </h2>
                <p className="text-[12px] text-[#5C4939] dark:text-[#B9AFA2] truncate">
                  {activeTrack.artist} · {activeTrack.moodTag}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Previous track"
                onClick={() => onStepTrack(-1)}
                className="w-11 h-11 rounded-xl bg-white/85 dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#F0E6D8] hover:bg-white dark:hover:bg-[#262B35] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <SkipBack className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="music-play-pause-btn"
                aria-label={isMusicPlaying ? 'Pause music' : 'Play music'}
                onClick={onToggleMusicPlay}
                className="w-12 h-12 rounded-xl library-dark-btn inline-flex items-center justify-center cursor-pointer"
              >
                {isMusicBuffering ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : isMusicPlaying ? (
                  <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                aria-label="Next track"
                onClick={() => onStepTrack(1)}
                className="w-11 h-11 rounded-xl bg-white/85 dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#F0E6D8] hover:bg-white dark:hover:bg-[#262B35] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Primary Track Volume Slider */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={volume === 0 ? 'Unmute music' : 'Mute music'}
              onClick={() => onChangeVolume(volume === 0 ? 0.5 : 0)}
              className="w-9 h-9 inline-flex items-center justify-center text-[#4F4337] dark:text-[#C8BCAE] hover:text-[#1C261F] dark:hover:text-[#F5DC9B] cursor-pointer"
            >
              {volume === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              aria-label="Music volume"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => onChangeVolume(Number(e.target.value))}
              className="flex-1 accent-[#1D4A2E] dark:accent-[#D9B568] cursor-pointer"
            />
            <span className="font-mono text-[11px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] w-9 text-right tabular-nums">
              {Math.round(volume * 100)}%
            </span>
          </div>

          {/* Optional Layer 2 Mixer + Sleep Timer */}
          <div className="pt-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] inline-flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Layer 2 Ambience (optional)</span>
              </span>
              <div className="flex items-center gap-1.5 text-[11.5px]">
                <Moon className="w-3.5 h-3.5 text-[#5C4939] dark:text-[#A99F92]" aria-hidden="true" />
                <span className="text-[#5C4939] dark:text-[#A99F92]">Sleep:</span>
                {SLEEP_TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.minutes}
                    type="button"
                    aria-pressed={sleepMinutes === opt.minutes}
                    onClick={() => handleSelectSleepTimer(opt.minutes)}
                    className={`min-h-[34px] px-2 rounded-lg font-mono text-[11px] font-semibold cursor-pointer ${
                      sleepMinutes === opt.minutes
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                        : 'text-[#5C4939] dark:text-[#A99F92] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {AMBIENT_LAYER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={ambientLayerId === opt.id}
                  onClick={() => setAmbientLayerId(opt.id)}
                  className={`min-h-[36px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors ${
                    ambientLayerId === opt.id
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710]'
                      : 'bg-white/70 dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92] border border-[#BFAD85]/35 dark:border-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {ambientLayerId !== 'off' && (
                <input
                  type="range"
                  aria-label="Ambience layer volume"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={ambientLevel}
                  onChange={(e) => setAmbientLevel(Number(e.target.value))}
                  className="ml-auto w-28 accent-[#1D4A2E] dark:accent-[#4FA975] cursor-pointer"
                />
              )}
            </div>
          </div>

          {musicError && (
            <p
              role="alert"
              className="text-[12px] text-[#A63A2B] dark:text-[#F2A391] bg-[#FFF5F2] dark:bg-[#3A1E19] border border-[#A63A2B]/28 dark:border-[#F2A391]/25 rounded-xl px-3 py-2"
            >
              {musicError}
            </p>
          )}
        </div>

        {/* Category Filter Bar */}
        <div className="px-4 py-3 border-b border-[#8E6747]/14 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto">
          {(['All', 'Favorites', ...SOUNDSCAPE_CATEGORIES.filter((c) => c !== 'All')] as Array<
            MusicCategory | 'Favorites'
          >).map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat)}
                className={`min-h-[40px] px-3 rounded-xl text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/35'
                    : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92] hover:bg-[#E5DCCB] dark:hover:bg-[#262B35] border border-transparent'
                }`}
              >
                {cat}
                {cat === 'Favorites' && favorites.length > 0 ? ` (${favorites.length})` : ''}
              </button>
            );
          })}
        </div>

        {/* Track List */}
        {filteredTracks.length === 0 ? (
          <div className="px-5 py-10 text-center text-[13px] text-[#6E6050] dark:text-[#A99F92]">
            No favorite tracks yet. Tap the heart beside any track to save it here.
          </div>
        ) : (
          <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8 max-h-[460px] overflow-y-auto">
            {filteredTracks.map((track) => {
              const isCurrent = track.id === activeTrack.id;
              const isFav = favoriteSet.has(track.id);
              return (
                <li key={track.id} className="flex items-center pr-3">
                  <button
                    type="button"
                    data-testid={`track-item-${track.id}`}
                    onClick={() => onSelectTrack(track.id, true)}
                    className={`flex-1 min-w-0 px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                      isCurrent
                        ? 'bg-[#E7F0EA]/68 dark:bg-[#182920]/70'
                        : 'hover:bg-[#FAF4E8]/80 dark:hover:bg-white/4'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-[14px] font-semibold truncate ${
                          isCurrent
                            ? 'text-[#1D4A2E] dark:text-[#7CD39E]'
                            : 'text-[#1C261F] dark:text-[#F4ECE0]'
                        }`}
                      >
                        {track.title}
                      </p>
                      <p className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82] truncate">
                        {track.moodTag} · {track.category}
                      </p>
                    </div>
                    <span
                      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
                        isCurrent
                          ? 'bg-[#1D4A2E] dark:bg-[#4FA975] text-white dark:text-[#0F1813]'
                          : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92]'
                      }`}
                    >
                      {isCurrent && isMusicPlaying ? (
                        <Pause className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={isFav ? `Remove ${track.title} from favorites` : `Favorite ${track.title}`}
                    aria-pressed={isFav}
                    onClick={() => handleToggleFavorite(track.id)}
                    className={`w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      isFav
                        ? 'text-[#A63A2B] dark:text-[#F2A391]'
                        : 'text-[#8C7D6B] dark:text-[#7D7266] hover:text-[#A63A2B]'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
