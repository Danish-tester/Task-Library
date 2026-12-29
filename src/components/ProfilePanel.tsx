import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  Check,
  Compass,
  Download,
  Flame,
  Minus,
  Pin,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
} from 'lucide-react';
import type {
  AvatarAccent,
  FocusDurationMinutes,
  NotificationMode,
  PinnedGoal,
  SoundPackId,
  UserProfile,
  VoicePreset,
} from '../types/assistant';
import {
  VOICE_PRESETS,
  formatDisplayDate,
} from '../utils/schedule';
import {
  AVATAR_ACCENT_OPTIONS,
  getAvatarAccentMeta,
  getProfileInitials,
  getTimeGreeting,
  isGoalCompletedOnDate,
  isGoalScheduledOnDate,
  type WeightedStatsScore,
} from '../utils/timetable';
import { addDaysToIso } from '../utils/planner';
import { SOUND_PACKS } from '../services/soundEffects';
import {
  getNotificationPermission,
  type BrowserNotificationState,
} from '../services/notificationService';

interface ProfilePanelProps {
  activeDateIso: string;
  now: Date;
  profile: UserProfile;
  pinnedGoals: PinnedGoal[];
  weightedScore: WeightedStatsScore;
  activeStreak: number;
  bestStreak: number;
  todayFocusMinutes: number;
  totalFocusMinutesAllTime: number;
  totalCompletedAllTime: number;
  focusMinutes: FocusDurationMinutes;
  voicePreset: VoicePreset;
  soundEnabled: boolean;
  soundPack: SoundPackId;
  notificationsEnabled: boolean;
  notificationMode: NotificationMode;
  liteEffects: boolean;
  onSaveProfile: (patch: {
    name: string;
    mainGoal: string;
    motto?: string;
    avatarAccent: AvatarAccent;
    dailyFocusTargetMinutes: number;
  }) => void;
  onPinMainGoal?: (goalTitle: string) => void;
  onSelectFocusMinutes: (minutes: FocusDurationMinutes) => void;
  onSelectVoicePreset: (preset: VoicePreset) => void;
  onToggleSound: () => void;
  onSelectSoundPack: (pack: SoundPackId) => void;
  onPreviewSoundPack: (pack: SoundPackId) => void;
  onToggleNotifications: () => Promise<void>;
  onTestNotification: () => Promise<void>;
  onSetNotificationMode: (mode: NotificationMode) => void;
  onToggleLiteEffects: () => void;
  onReplayTour: () => void;
  onOpenAndroid: () => void;
  onExportData: () => void;
  onResetAppData: () => void;
}

const TARGET_PRESETS = [30, 45, 60, 90, 120];
const FOCUS_BLOCK_PRESETS: FocusDurationMinutes[] = [15, 25, 45];
const DAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function ProfilePanel({
  activeDateIso,
  now,
  profile,
  pinnedGoals,
  weightedScore,
  activeStreak,
  bestStreak,
  todayFocusMinutes,
  totalFocusMinutesAllTime,
  totalCompletedAllTime,
  focusMinutes,
  voicePreset,
  soundEnabled,
  soundPack,
  notificationsEnabled,
  notificationMode,
  liteEffects,
  onSaveProfile,
  onPinMainGoal,
  onSelectFocusMinutes,
  onSelectVoicePreset,
  onToggleSound,
  onSelectSoundPack,
  onPreviewSoundPack,
  onToggleNotifications,
  onTestNotification,
  onSetNotificationMode,
  onToggleLiteEffects,
  onReplayTour,
  onOpenAndroid,
  onExportData,
  onResetAppData,
}: ProfilePanelProps) {
  const [name, setName] = useState(profile.name);
  const [mainGoal, setMainGoal] = useState(profile.mainGoal);
  const [motto, setMotto] = useState(profile.motto ?? '');
  const [accent, setAccent] = useState<AvatarAccent>(profile.avatarAccent);
  const [focusTarget, setFocusTarget] = useState<number>(profile.dailyFocusTargetMinutes);
  const [nameError, setNameError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [permState, setPermState] = useState<BrowserNotificationState>(() =>
    getNotificationPermission(),
  );

  useEffect(() => {
    setName(profile.name);
    setMainGoal(profile.mainGoal);
    setMotto(profile.motto ?? '');
    setAccent(profile.avatarAccent);
    setFocusTarget(profile.dailyFocusTargetMinutes);
  }, [profile]);

  const accentMeta = getAvatarAccentMeta(accent);
  const initials = getProfileInitials(name || profile.name);
  const greeting = getTimeGreeting(now);

  const isMainGoalAlreadyPinned = useMemo(() => {
    const cleaned = mainGoal.trim().toLowerCase();
    if (!cleaned) return true;
    return pinnedGoals.some(
      (g) => g.pinned && g.title.trim().toLowerCase() === cleaned,
    );
  }, [mainGoal, pinnedGoals]);

  const hasUnsavedChanges =
    name.trim() !== profile.name ||
    mainGoal.trim() !== profile.mainGoal ||
    motto.trim() !== (profile.motto ?? '') ||
    accent !== profile.avatarAccent ||
    focusTarget !== profile.dailyFocusTargetMinutes;

  const recent7Days = useMemo(() => {
    const activeGoals = pinnedGoals.filter((g) => g.pinned);
    return Array.from({ length: 7 }, (_, idx) => {
      const offset = idx - 6;
      const iso = addDaysToIso(activeDateIso, offset);
      const d = new Date(`${iso}T12:00:00`);
      const scheduled = activeGoals.filter((g) =>
        isGoalScheduledOnDate(g, iso, activeDateIso),
      ).length;
      const done = activeGoals.filter((g) => isGoalCompletedOnDate(g, iso)).length;
      return {
        iso,
        dayInitial: DAY_INITIALS[d.getDay()] ?? '',
        dayNum: d.getDate(),
        isToday: iso === activeDateIso,
        done,
        scheduled,
        ratio: scheduled === 0 ? 0 : done / scheduled,
      };
    });
  }, [pinnedGoals, activeDateIso]);

  const targetProgressPct = Math.min(
    100,
    Math.round((todayFocusMinutes / Math.max(15, focusTarget)) * 100),
  );

  // SVG ring around avatar representing live Weighted Score (0-100)
  const avatarRingRadius = 32;
  const avatarRingCirc = 2 * Math.PI * avatarRingRadius;
  const avatarRingOffset =
    avatarRingCirc - (Math.min(100, Math.max(0, weightedScore.overallScore)) / 100) * avatarRingCirc;

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      setNameError('Enter your name to save your profile.');
      return;
    }
    setNameError('');
    onSaveProfile({
      name: cleanedName.slice(0, 40),
      mainGoal: mainGoal.trim().slice(0, 120),
      motto: motto.trim().slice(0, 100) || undefined,
      avatarAccent: accent,
      dailyFocusTargetMinutes: Math.max(15, Math.min(240, Math.round(focusTarget))),
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleAdjustTarget = (delta: number) => {
    const nextVal = Math.max(15, Math.min(240, focusTarget + delta));
    setFocusTarget(nextVal);
    onSaveProfile({
      name: name.trim() || profile.name,
      mainGoal: mainGoal.trim(),
      motto: motto.trim() || undefined,
      avatarAccent: accent,
      dailyFocusTargetMinutes: nextVal,
    });
  };

  const handleSelectTargetPreset = (val: number) => {
    setFocusTarget(val);
    onSaveProfile({
      name: name.trim() || profile.name,
      mainGoal: mainGoal.trim(),
      motto: motto.trim() || undefined,
      avatarAccent: accent,
      dailyFocusTargetMinutes: val,
    });
  };

  const handleSelectAccent = (nextAccent: AvatarAccent) => {
    setAccent(nextAccent);
    onSaveProfile({
      name: name.trim() || profile.name,
      mainGoal: mainGoal.trim(),
      motto: motto.trim() || undefined,
      avatarAccent: nextAccent,
      dailyFocusTargetMinutes: focusTarget,
    });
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
          : 'Not set';

  return (
    <div data-testid="profile-panel" className="flex flex-col gap-5 pb-2">
      {/* 1. Personal Identity Hero + Live Score Halo + 7-Day Rhythm */}
      <section aria-label="Profile summary" className="flex flex-col gap-4">
        <div className="flex items-center gap-3.5">
          {/* Avatar with live weighted score progress halo */}
          <div className="relative w-[72px] h-[72px] shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle
                cx="36"
                cy="36"
                r={avatarRingRadius}
                fill="none"
                stroke="#EAE1D2"
                strokeWidth="3.5"
              />
              <circle
                cx="36"
                cy="36"
                r={avatarRingRadius}
                fill="none"
                stroke={weightedScore.tierColorHex}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={avatarRingCirc}
                strokeDashoffset={avatarRingOffset}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>
            <span
              className={`w-[56px] h-[56px] rounded-full inline-flex items-center justify-center font-display text-[23px] font-semibold shadow-sm transition-colors ${accentMeta.bgClass} ${accentMeta.textClass}`}
            >
              {initials}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11.5px] font-medium text-[#7D6552]">
              {greeting} · Member since {formatDisplayDate(profile.createdAt)}
            </p>
            <h3 className="font-display text-[26px] leading-[1.08] font-semibold text-[#382519] truncate">
              {profile.name || 'Your Profile'}
            </h3>
            {profile.mainGoal && (
              <p className="text-[13px] font-medium text-[#4A3728] truncate mt-0.5">
                {profile.mainGoal}
              </p>
            )}
            {profile.motto && (
              <p className="text-[12px] italic text-[#7D6552] truncate mt-0.5">
                &ldquo;{profile.motto}&rdquo;
              </p>
            )}
          </div>
        </div>

        {/* Clean Unboxed Consistency Metrics Line */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 border-y border-[#8E6747]/15">
          <div>
            <p className="text-[10.5px] text-[#7D6552]">Weighted score</p>
            <p className="font-mono tabular-nums text-[17px] font-semibold text-[#382519] leading-tight">
              {weightedScore.overallScore}
              <span className="font-sans text-[11.5px] font-medium text-[#5E4A3A] ml-1.5">
                {weightedScore.tierLabel}
              </span>
            </p>
          </div>
          <div>
            <p className="text-[10.5px] text-[#7D6552]">Streak / Best</p>
            <p className="font-mono tabular-nums text-[17px] font-semibold text-[#382519] leading-tight inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#A03B25]" aria-hidden="true" />
              {activeStreak}d
              <span className="text-[12px] font-normal text-[#7D6552]">/ {bestStreak}d</span>
            </p>
          </div>
          <div>
            <p className="text-[10.5px] text-[#7D6552]">All-time done</p>
            <p className="font-mono tabular-nums text-[17px] font-semibold text-[#382519] leading-tight">
              {totalCompletedAllTime}
              <span className="text-[12px] font-normal text-[#7D6552] ml-1">
                · {totalFocusMinutesAllTime}m
              </span>
            </p>
          </div>
        </div>

        {/* 7-Day Personal Rhythm Strip */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-[#382519]">Last 7 days</p>
            <p className="text-[11px] text-[#7D6552]">Timetable rhythm</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0" aria-label="Last 7 days activity">
            {recent7Days.map((day) => (
              <div key={day.iso} className="flex flex-col items-center gap-1">
                <span
                  title={`${day.iso}: ${day.done}/${day.scheduled} done`}
                  className={`w-[22px] h-[22px] rounded-[5px] inline-flex items-center justify-center font-mono text-[9.5px] font-semibold transition-colors ${
                    day.ratio >= 0.7
                      ? 'bg-[#3F8F63] text-white'
                      : day.done > 0
                        ? 'bg-[#CFE3EE] text-[#235473] border border-[#3C7DA1]/60'
                        : day.isToday
                          ? 'bg-white border-[1.5px] border-[#3C7DA1] text-[#235473]'
                          : 'bg-[#F3EBDC] text-[#8D735C]'
                  }`}
                >
                  {day.ratio >= 0.7 ? (
                    <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                  ) : (
                    day.dayNum
                  )}
                </span>
                <span
                  className={`text-[9.5px] leading-none ${
                    day.isToday ? 'font-bold text-[#235473]' : 'text-[#7D6552]'
                  }`}
                >
                  {day.dayInitial}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Daily Focus Target Meter */}
        <div className="flex flex-col gap-2 pt-2 border-t border-[#8E6747]/12">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[12.5px] font-semibold text-[#382519]">Daily focus target</p>
              <p className="text-[11px] font-mono tabular-nums text-[#7D6552]">
                {todayFocusMinutes}m logged of {focusTarget}m goal ({targetProgressPct}%)
              </p>
            </div>
            <div className="inline-flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Decrease daily focus target by 15 minutes"
                onClick={() => handleAdjustTarget(-15)}
                className="w-9 h-9 rounded-lg bg-[#F4EFE7] hover:bg-[#EAE1D2] text-[#382519] inline-flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="font-mono text-[13px] font-semibold tabular-nums text-[#382519] w-[46px] text-center">
                {focusTarget}m
              </span>
              <button
                type="button"
                aria-label="Increase daily focus target by 15 minutes"
                onClick={() => handleAdjustTarget(15)}
                className="w-9 h-9 rounded-lg bg-[#F4EFE7] hover:bg-[#EAE1D2] text-[#382519] inline-flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div
            className="h-2 rounded-full bg-[#ECE3D3] overflow-hidden"
            role="progressbar"
            aria-valuenow={targetProgressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Daily focus target progress"
          >
            <div
              className="h-full rounded-full bg-[#3C7DA1] transition-[width] duration-300"
              style={{ width: `${targetProgressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Focus target presets">
            {TARGET_PRESETS.map((mins) => (
              <button
                key={mins}
                type="button"
                aria-pressed={focusTarget === mins}
                onClick={() => handleSelectTargetPreset(mins)}
                className={`min-h-[36px] rounded-lg font-mono text-[11.5px] font-semibold tabular-nums cursor-pointer transition-colors ${
                  focusTarget === mins
                    ? 'library-blue-btn-active'
                    : 'bg-white/85 border border-[#BFAD85]/40 text-[#4A3728] hover:bg-[#F4EFE7]'
                }`}
              >
                {mins}m
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Identity, Main Goal & Motto Editor */}
      <form
        onSubmit={handleSave}
        noValidate
        className="flex flex-col gap-3 pt-4 border-t border-[#8E6747]/18"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-[19px] font-semibold text-[#382519]">
            Identity &amp; Goal
          </h4>
          {savedNotice && (
            <span
              data-testid="profile-saved-notice"
              className="text-[11.5px] font-semibold text-[#2F6E4B] inline-flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Saved
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5">
          <div>
            <label htmlFor="profile-name-input" className="block text-[12px] font-medium text-[#5E4A3A] mb-1">
              Display name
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
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-[#A3B8C4]/50 text-[14px] text-[#382519] focus:outline-none focus:border-[#3C7DA1]"
            />
            {nameError && (
              <p role="alert" className="text-[11.5px] text-[#A03B25] mt-1">
                {nameError}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor="profile-goal-input" className="text-[12px] font-medium text-[#5E4A3A]">
                Main goal
              </label>
              {onPinMainGoal && mainGoal.trim() && !isMainGoalAlreadyPinned && (
                <button
                  type="button"
                  data-testid="profile-pin-goal-btn"
                  onClick={() => onPinMainGoal(mainGoal.trim())}
                  className="text-[11.5px] font-semibold text-[#3C7DA1] hover:text-[#235473] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-[#A3B8C4]/50 text-[14px] text-[#382519] focus:outline-none focus:border-[#3C7DA1]"
            />
          </div>

          <div>
            <label htmlFor="profile-motto-input" className="block text-[12px] font-medium text-[#5E4A3A] mb-1">
              Personal motto <span className="text-[#8D735C] font-normal">(optional)</span>
            </label>
            <input
              id="profile-motto-input"
              data-testid="profile-motto-input"
              type="text"
              maxLength={100}
              value={motto}
              onChange={(e) => setMotto(e.target.value)}
              placeholder="e.g. Show up calmly before perfection"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-[#A3B8C4]/50 text-[14px] text-[#382519] focus:outline-none focus:border-[#3C7DA1]"
            />
          </div>
        </div>

        {/* Avatar Color Swatches */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[12px] font-medium text-[#5E4A3A]">Avatar color</span>
          <div className="flex items-center gap-2" role="group" aria-label="Avatar accent color">
            {AVATAR_ACCENT_OPTIONS.map((opt) => {
              const selected = accent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-label={`Use ${opt.label} avatar color`}
                  aria-pressed={selected}
                  onClick={() => handleSelectAccent(opt.id)}
                  className={`w-9 h-9 rounded-full inline-flex items-center justify-center cursor-pointer transition-transform ${
                    selected ? 'scale-105 ring-2 ring-offset-2 ring-[#382519]/45' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: opt.swatchHex }}
                >
                  {selected && <Check className="w-4 h-4 text-white stroke-[3]" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Default Focus Length & Voice Preset */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[#5E4A3A]">Default focus block</span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Default focus duration">
              {FOCUS_BLOCK_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={focusMinutes === mins}
                  onClick={() => onSelectFocusMinutes(mins)}
                  className={`min-h-[38px] rounded-lg font-mono text-[12px] font-semibold cursor-pointer ${
                    focusMinutes === mins
                      ? 'library-blue-btn-active'
                      : 'bg-white border border-[#BFAD85]/45 text-[#4A3728]'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[12px] font-medium text-[#5E4A3A]">Saturn voice</span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Saturn voice preset">
              {VOICE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={voicePreset === preset.id}
                  onClick={() => onSelectVoicePreset(preset.id)}
                  className={`min-h-[38px] rounded-lg text-[12px] font-semibold cursor-pointer ${
                    voicePreset === preset.id
                      ? 'library-blue-btn-active'
                      : 'bg-white border border-[#BFAD85]/45 text-[#4A3728]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="submit"
          data-testid="profile-save-btn"
          className={`min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer transition-opacity ${
            hasUnsavedChanges ? 'library-dark-btn' : 'library-blue-btn'
          }`}
        >
          {hasUnsavedChanges ? 'Save Profile Changes' : 'Profile Saved'}
        </button>
      </form>

      {/* 3. Notifications & Permissions */}
      <section
        aria-label="Notifications and permissions"
        className="flex flex-col gap-3 pt-4 border-t border-[#8E6747]/18"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-[19px] font-semibold text-[#382519]">
            Notifications &amp; Permissions
          </h4>
          <span
            data-testid="profile-notif-permission"
            className={`text-[11.5px] font-semibold inline-flex items-center gap-1 ${
              permState === 'granted'
                ? 'text-[#2F6E4B]'
                : permState === 'denied'
                  ? 'text-[#A03B25]'
                  : 'text-[#5E4A3A]'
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

        {permState === 'denied' && (
          <p className="text-[12px] leading-relaxed text-[#7A3523]">
            Browser notifications are blocked right now. You can re-enable them in your browser site settings — in-app toast reminders still work seamlessly.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="profile-toggle-notif-btn"
            aria-pressed={notificationsEnabled}
            onClick={() => void handleTogglePermClick()}
            className={`min-h-[44px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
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
            className="min-h-[44px] px-3 rounded-xl bg-white border border-[#BFAD85]/50 hover:bg-[#FAF4E8] text-[12.5px] font-semibold text-[#382519] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Bell className="w-4 h-4 text-[#3C7DA1] shrink-0" aria-hidden="true" />
            <span>Test Popup</span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="font-medium text-[#5E4A3A]">Alert cadence</span>
            <span className="text-[#7D6552]">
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
              className={`min-h-[40px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                notificationMode === 'normal' ? 'library-blue-btn-active' : 'library-blue-btn'
              }`}
            >
              <span>Normal</span>
            </button>
            <button
              type="button"
              data-testid="notif-mode-rapid"
              aria-pressed={notificationMode === 'rapid'}
              onClick={() => onSetNotificationMode('rapid')}
              className={`min-h-[40px] px-3 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                notificationMode === 'rapid'
                  ? 'bg-[#B64830] text-white border border-[#923723]'
                  : 'bg-[#F8EBE6] text-[#8F3824] border border-[#D49786]/60 hover:bg-[#F3DFD7]'
              }`}
            >
              <span>Rapid Alerts</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. Sound Effects Studio (4 Packs + Live Preview) */}
      <section
        aria-label="Sound effects settings"
        className="flex flex-col gap-3 pt-4 border-t border-[#8E6747]/18"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-[19px] font-semibold text-[#382519]">
            Sound Effects
          </h4>
          <button
            type="button"
            data-testid="profile-toggle-sfx-btn"
            aria-pressed={soundEnabled}
            onClick={onToggleSound}
            className={`min-h-[38px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              soundEnabled ? 'library-blue-btn-active' : 'bg-[#F4EFE7] text-[#5E4A3A]'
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

        <div className="divide-y divide-[#8E6747]/12 border-y border-[#8E6747]/12">
          {SOUND_PACKS.map((pack) => {
            const selected = soundPack === pack.id;
            return (
              <div
                key={pack.id}
                className={`flex items-center justify-between gap-2 py-2.5 px-1.5 transition-colors ${
                  selected ? 'bg-[#DCEBF3]/38' : ''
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
                        ? 'bg-[#3C7DA1] border-[#2F607D] text-white'
                        : 'bg-white border-[#BFAD85]/70'
                    }`}
                  >
                    {selected && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#382519] leading-tight">
                      {pack.label}
                    </p>
                    <p className="text-[11.5px] text-[#7D6552] truncate">{pack.description}</p>
                  </div>
                </button>

                <button
                  type="button"
                  aria-label={`Preview ${pack.label} sound pack`}
                  onClick={() => onPreviewSoundPack(pack.id)}
                  className="min-h-[36px] px-3 rounded-lg bg-white border border-[#BFAD85]/45 hover:bg-[#FAF4E8] text-[12px] font-semibold text-[#382519] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Play className="w-3 h-3 fill-current text-[#3C7DA1]" aria-hidden="true" />
                  <span>Try</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Preferences, Guide & Data */}
      <section
        aria-label="Preferences and data"
        className="flex flex-col gap-2.5 pt-4 border-t border-[#8E6747]/18"
      >
        <h4 className="font-display text-[19px] font-semibold text-[#382519]">
          Preferences &amp; Data
        </h4>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="lite-effects-btn"
            aria-pressed={liteEffects}
            onClick={onToggleLiteEffects}
            className={`min-h-[44px] px-3 rounded-xl border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              liteEffects
                ? 'bg-[#EFE0B5] border-[#C7A65E] text-[#382519]'
                : 'bg-white border-[#BFAD85]/45 text-[#382519]'
            }`}
          >
            {liteEffects ? (
              <ZapOff className="w-4 h-4 text-[#7A5C2E] shrink-0" aria-hidden="true" />
            ) : (
              <Zap className="w-4 h-4 text-[#3C7DA1] shrink-0" aria-hidden="true" />
            )}
            <span>{liteEffects ? 'Lite On' : 'Lite Effects'}</span>
          </button>

          <button
            type="button"
            data-testid="replay-tour-btn"
            onClick={onReplayTour}
            className="min-h-[44px] px-3 rounded-xl bg-white border border-[#BFAD85]/45 hover:bg-[#FAF4E8] text-[12.5px] font-semibold text-[#382519] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Compass className="w-4 h-4 text-[#3C7DA1] shrink-0" aria-hidden="true" />
            <span>Checklist Tour</span>
          </button>

          <button
            type="button"
            data-testid="open-android-btn"
            onClick={onOpenAndroid}
            className="min-h-[44px] px-3 rounded-xl bg-white border border-[#BFAD85]/45 hover:bg-[#FAF4E8] text-[12.5px] font-semibold text-[#382519] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Smartphone className="w-4 h-4 text-[#3C7DA1] shrink-0" aria-hidden="true" />
            <span>Android App</span>
          </button>

          <button
            type="button"
            data-testid="profile-export-btn"
            onClick={onExportData}
            className="min-h-[44px] px-3 rounded-xl bg-white border border-[#BFAD85]/45 hover:bg-[#FAF4E8] text-[12.5px] font-semibold text-[#382519] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#3C7DA1] shrink-0" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
        </div>

        {/* 2-Step Reset App Data */}
        <div className="pt-2 border-t border-[#8E6747]/12">
          {confirmReset ? (
            <div
              role="alertdialog"
              aria-label="Confirm resetting all app data"
              className="rounded-xl bg-[#FFF5F2] border border-[#C4553E]/30 px-3.5 py-3 flex flex-col gap-2.5"
            >
              <p className="text-[12.5px] text-[#382519]">
                Clear your profile, goals, shelves, and history? Next launch will restart from the Welcome screen.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="profile-confirm-reset-btn"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetAppData();
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#C4553E] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Yes, Reset Everything
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[42px] px-4 rounded-xl bg-white border border-[#BFAD85]/45 text-[12.5px] font-semibold text-[#382519] cursor-pointer"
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
              className="w-full min-h-[42px] rounded-xl text-[12.5px] font-semibold text-[#A03B25] hover:bg-[#FFF5F2] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset App Data</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
