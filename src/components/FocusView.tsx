import { useMemo, useState } from 'react';
import {
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Waves,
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
import { AMBIENT_SOUNDS, type SaturnMood, type SaturnReaction } from '../utils/saturnPet';
import { MUSIC_CATEGORIES, ROYALTY_FREE_LIBRARY, formatTime12h } from '../utils/schedule';
import { SaturnAvatar } from './SaturnAvatar';

const FOCUS_PRESETS: FocusDurationMinutes[] = [15, 25, 45];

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
  onSelectTrack: (trackId: MusicTrackId, autoPlay?: boolean) => void;
  onStepTrack: (dir: -1 | 1) => void;
  liteEffects?: boolean;
  saturnAvatar?: SaturnAvatarVariant;
  saturnMood?: SaturnMood;
  ambientSound?: AmbientSoundId;
  ambientVolume?: number;
  onSelectAmbientSound?: (id: AmbientSoundId) => void;
  onChangeAmbientVolume?: (vol: number) => void;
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
  onSelectTrack,
  onStepTrack,
  liteEffects = false,
  saturnAvatar = 'classic',
  saturnMood = 'focused',
  ambientSound = 'off',
  ambientVolume = 0.35,
  onSelectAmbientSound,
  onChangeAmbientVolume,
  onSaturnReaction,
  onTapPurr,
  onSleepNotice,
}: FocusViewProps) {
  const [category, setCategory] = useState<MusicCategory>('All');

  const filteredTracks = useMemo(() => {
    if (category === 'All') return ROYALTY_FREE_LIBRARY;
    return ROYALTY_FREE_LIBRARY.filter((t) => t.category === category);
  }, [category]);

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
              Quiet deep-work timer · music stays on across tabs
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
            className="themed-input w-full min-h-[42px] px-3 rounded-xl text-[13.5px] focus:outline-none"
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

        {/* Duration Presets */}
        <div
          role="group"
          aria-label="Focus block duration"
          className="grid grid-cols-3 gap-2"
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
                className={`min-h-[42px] rounded-xl font-mono text-[13px] font-semibold tabular-nums cursor-pointer transition-colors ${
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

      {/* Right Column: Ambient Music Player & Library */}
      <section
        aria-label="Ambient study music"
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
                  Now Playing · {activeTrack.category}
                </p>
                <h2 className="font-display text-[24px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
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
                className="w-10 h-10 rounded-xl bg-white/85 dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#F0E6D8] hover:bg-white dark:hover:bg-[#262B35] inline-flex items-center justify-center cursor-pointer transition-colors"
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
                className="w-10 h-10 rounded-xl bg-white/85 dark:bg-[#1E222A] border border-[#BFAD85]/45 dark:border-white/12 text-[#1C261F] dark:text-[#F0E6D8] hover:bg-white dark:hover:bg-[#262B35] inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <SkipForward className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Volume Slider */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={volume === 0 ? 'Unmute music' : 'Mute music'}
              onClick={() => onChangeVolume(volume === 0 ? 0.5 : 0)}
              className="text-[#4F4337] dark:text-[#C8BCAE] hover:text-[#1C261F] dark:hover:text-[#F5DC9B] cursor-pointer"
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

          {musicError && (
            <p
              role="alert"
              className="text-[12px] text-[#A63A2B] dark:text-[#F2A391] bg-[#FFF5F2] dark:bg-[#3A1E19] border border-[#A63A2B]/28 dark:border-[#F2A391]/25 rounded-xl px-3 py-2"
            >
              {musicError}
            </p>
          )}

          {/* Offline Ambient Soundscape Layer */}
          <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="catalog-kicker inline-flex items-center gap-1.5">
                <Waves className="w-3 h-3" aria-hidden="true" />
                <span>Ambient Soundscape (Works Offline)</span>
              </span>
              {ambientSound !== 'off' && (
                <span className="font-mono text-[10.5px] tabular-nums text-[#174026] dark:text-[#EAC572]">
                  {Math.round(ambientVolume * 100)}%
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5" role="group" aria-label="Ambient soundscape">
              {AMBIENT_SOUNDS.map((snd) => {
                const active = ambientSound === snd.id;
                return (
                  <button
                    key={snd.id}
                    type="button"
                    data-testid={`focus-ambient-${snd.id}`}
                    aria-pressed={active}
                    title={snd.hint}
                    onClick={() => onSelectAmbientSound?.(snd.id)}
                    className={`min-h-[34px] px-2 rounded-xl text-[11.5px] font-semibold cursor-pointer ${
                      active ? 'library-blue-btn-active' : 'library-blue-btn'
                    }`}
                  >
                    {snd.label}
                  </button>
                );
              })}
            </div>
            {ambientSound !== 'off' && (
              <input
                type="range"
                aria-label="Ambient soundscape volume"
                min={0}
                max={1}
                step={0.05}
                value={ambientVolume}
                onChange={(e) => onChangeAmbientVolume?.(Number(e.target.value))}
                className="w-full accent-[#174026] dark:accent-[#EAC572] cursor-pointer"
              />
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="px-5 py-3 border-b border-[#8E6747]/14 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto">
          {MUSIC_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat)}
                className={`min-h-[34px] px-3.5 rounded-xl text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/35'
                    : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#A99F92] hover:bg-[#E5DCCB] dark:hover:bg-[#262B35] border border-transparent'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Scannable Track List */}
        <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
          {filteredTracks.map((track) => {
            const isCurrent = track.id === activeTrack.id;
            return (
              <li key={track.id}>
                <button
                  type="button"
                  data-testid={`track-item-${track.id}`}
                  onClick={() => onSelectTrack(track.id, true)}
                  className={`w-full px-5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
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
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
