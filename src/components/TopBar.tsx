import { Bell, BellOff, Smartphone, Volume2, VolumeX, Zap, ZapOff } from 'lucide-react';
import { formatDisplayDate, formatDigitalClock } from '../utils/schedule';

interface TopBarProps {
  activeDateIso: string;
  now: Date;
  completedCount: number;
  totalCount: number;
  progressPercent: number;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  liteEffects: boolean;
  onToggleSound: () => void;
  onToggleNotifications: () => void;
  onToggleLiteEffects: () => void;
  onOpenAndroid: () => void;
}

export function TopBar({
  activeDateIso,
  now,
  completedCount,
  totalCount,
  progressPercent,
  soundEnabled,
  notificationsEnabled,
  liteEffects,
  onToggleSound,
  onToggleNotifications,
  onToggleLiteEffects,
  onOpenAndroid,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#FAF6EF]/88 static-blur-surface border-b border-[#9A7246]/20 shadow-[0_4px_20px_-8px_rgba(62,42,22,0.1)]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-auto min-h-14 sm:min-h-16 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center justify-between sm:justify-start w-full sm:w-auto gap-3.5 min-w-0">
          <h1
            data-testid="active-date-heading"
            className="font-display text-base sm:text-lg font-semibold tracking-tight text-[#1F1610] whitespace-nowrap"
          >
            {formatDisplayDate(activeDateIso)}
          </h1>
          <span className="h-4 w-px bg-[#9A7246]/25 hidden sm:inline-block" aria-hidden="true" />
          <time
            dateTime={now.toISOString()}
            data-testid="live-clock"
            className="font-mono tabular-nums text-xs sm:text-sm font-medium text-[#6B5744] whitespace-nowrap"
          >
            {formatDigitalClock(now)}
          </time>
        </div>

        <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4 sm:gap-5 sm:ml-auto">
          <div className="flex items-center gap-2.5 flex-1 sm:flex-initial sm:min-w-[176px]">
            <div
              className="flex-1 h-1.5 bg-[#E7DDD0]/90 rounded-full overflow-hidden border border-[#9A7246]/20"
              role="progressbar"
              aria-label="Daily task progress"
              aria-valuenow={completedCount}
              aria-valuemin={0}
              aria-valuemax={totalCount}
            >
              <div
                className="h-full bg-[#4F46E5] rounded-full transition-all duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <span
              data-testid="progress-counter"
              className="font-mono tabular-nums text-xs font-medium text-[#1F1610] whitespace-nowrap"
            >
              {completedCount} / {totalCount}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              title={soundEnabled ? 'Sound effects on' : 'Sound effects muted'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                soundEnabled
                  ? 'bg-white/75 border-[#9A7246]/25 text-[#1F1610] hover:bg-white'
                  : 'bg-white/40 border-[#9A7246]/15 text-[#6B5744] hover:text-[#1F1610] hover:bg-white/65'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-[#6B5744]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline font-display">SFX</span>
            </button>

            <button
              type="button"
              onClick={onToggleNotifications}
              aria-pressed={notificationsEnabled}
              aria-label={
                notificationsEnabled
                  ? 'Disable browser notifications'
                  : 'Enable browser notifications'
              }
              title={
                notificationsEnabled
                  ? 'Browser notifications on'
                  : 'Browser notifications off'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                notificationsEnabled
                  ? 'bg-white/75 border-[#9A7246]/25 text-[#1F1610] hover:bg-white'
                  : 'bg-white/40 border-[#9A7246]/15 text-[#6B5744] hover:text-[#1F1610] hover:bg-white/65'
              }`}
            >
              {notificationsEnabled ? (
                <Bell className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-[#6B5744]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline font-display">Alerts</span>
            </button>

            <button
              type="button"
              data-testid="lite-effects-btn"
              onClick={onToggleLiteEffects}
              aria-pressed={liteEffects}
              aria-label={liteEffects ? 'Disable lite effects' : 'Enable lite effects'}
              title={liteEffects ? 'Lite effects on (reduced motion)' : 'Lite effects off'}
              className={`inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] ${
                liteEffects
                  ? 'bg-[#FEF3C7]/90 border-[#D97706]/35 text-[#92400E]'
                  : 'bg-white/50 border-[#9A7246]/15 text-[#6B5744] hover:text-[#1F1610] hover:bg-white/75'
              }`}
            >
              {liteEffects ? (
                <ZapOff className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-[#6B5744]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline font-display">Lite</span>
            </button>

            <button
              type="button"
              data-testid="open-android-btn"
              onClick={onOpenAndroid}
              aria-label="Android app and downloadable SDK"
              title="Install on Android or download Kotlin SDK"
              className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[36px] px-2.5 py-2 rounded-lg text-xs font-medium border bg-[#23170E] border-[#23170E] text-[#FAF6EF] hover:bg-[#3A2719] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5]"
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline font-display">Android</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
