import type { ReactNode } from 'react';
import {
  BookOpen,
  CalendarClock,
  Headphones,
  MessageCircleHeart,
  Plus,
  Trophy,
  UserCircle2,
} from 'lucide-react';
import type { AppTab, UserProfile } from '../types/assistant';
import { formatDisplayDate } from '../utils/schedule';

const AVATAR_SWATCH: Record<string, string> = {
  slate: 'bg-[#346B8A] text-white',
  walnut: 'bg-[#4A3728] text-[#FFF9F0]',
  emerald: 'bg-[#2D6E48] text-white',
  brass: 'bg-[#B99242] text-white',
  coral: 'bg-[#A63A2B] text-white',
};

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: typeof BookOpen;
}> = [
  { id: 'shelves', label: 'Shelves', mobileLabel: 'Shelves', icon: BookOpen },
  { id: 'timetable', label: 'Timetable', mobileLabel: 'Plan', icon: CalendarClock },
  { id: 'ranks', label: 'Ranks', mobileLabel: 'Ranks', icon: Trophy },
  { id: 'focus', label: 'Focus', mobileLabel: 'Focus', icon: Headphones },
  { id: 'assistant', label: 'Saturn', mobileLabel: 'Saturn', icon: MessageCircleHeart },
  { id: 'profile', label: 'Profile', mobileLabel: 'Profile', icon: UserCircle2 },
];

interface AppShellProps {
  activeTab: AppTab;
  activeDateIso: string;
  completedCount: number;
  totalCount: number;
  isMusicPlaying: boolean;
  isFocusRunning: boolean;
  plannerIssuesCount: number;
  userProfile?: UserProfile;
  onSelectTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  activeDateIso,
  completedCount,
  totalCount,
  isMusicPlaying,
  isFocusRunning,
  plannerIssuesCount,
  userProfile,
  onSelectTab,
  onOpenQuickAdd,
  children,
}: AppShellProps) {
  const userName = userProfile?.name?.trim() || '';
  const initial = userName ? userName.charAt(0).toUpperCase() : '';
  const avatarTone = AVATAR_SWATCH[userProfile?.avatarAccent ?? 'emerald'] ?? AVATAR_SWATCH.emerald;
  const pct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Unified Sticky Top Bar (Desktop 5-tab nav + Mobile compact bar) */}
      <header className="sticky top-0 z-30 bg-[#FAF6EE]/92 dark:bg-[#0E1117]/88 static-blur-surface border-b border-[#8E6747]/18 dark:border-[#D9B568]/16 transition-colors duration-300">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left: Brand + Date */}
          <div className="flex items-center gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('shelves')}
              className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] rounded-lg"
            >
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-lg bg-[#1D4A2E] dark:bg-[#1E242D] dark:border dark:border-[#D9B568]/35 flex items-end justify-center gap-[3px] pb-[7px] shrink-0 shadow-xs"
              >
                <span className="w-[3.5px] h-3.5 rounded-[1px] bg-[#E8D5A8]" />
                <span className="w-[3.5px] h-2.5 rounded-[1px] bg-[#7CC59A]" />
                <span className="w-[3.5px] h-4 rounded-[1px] bg-[#D9B568]" />
              </span>
              <span className="flex flex-col items-start">
                <span className="font-display text-[21px] sm:text-[23px] leading-none font-semibold text-[#1C261F] dark:text-[#F4ECE0] tracking-tight">
                  The <span className="italic text-[#1D4A2E] dark:text-[#D9B568] font-medium">Library</span>
                </span>
                <span className="text-[10.5px] font-mono text-[#6E6050] dark:text-[#9A8F82] mt-0.5 tabular-nums leading-none">
                  {formatDisplayDate(activeDateIso)}
                </span>
              </span>
            </button>
          </div>

          {/* Center: Desktop / Tablet Primary 5-Tab Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1 rounded-2xl bg-[#EFE8DA]/90 dark:bg-[#161920]/90 border border-[#BFAD85]/45 dark:border-[#D9B568]/18 transition-colors duration-300"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const showAudioDot = item.id === 'focus' && (isMusicPlaying || isFocusRunning);
              const showIssueCount = item.id === 'timetable' && plannerIssuesCount > 0 && !active;

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-tab-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative min-h-[38px] px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] ${
                    active
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/38 shadow-xs'
                      : 'text-[#4F4337] dark:text-[#B9AFA2] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] hover:bg-white/65 dark:hover:bg-white/6 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {showAudioDot && (
                    <span
                      aria-label="Session or audio active"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        active ? 'bg-[#8BD0A9]' : 'bg-[#3F8F63] dark:bg-[#4FA975]'
                      }`}
                    />
                  )}
                  {showIssueCount && (
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#F8E4DE] dark:bg-[#46211A] text-[#A63A2B] dark:text-[#F2A391] leading-none tabular-nums">
                      {plannerIssuesCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Daily Progress + Single Primary + Add + Avatar Shortcut */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <span
              data-testid="progress-counter"
              title={`${pct}% of today completed`}
              className="hidden lg:inline-flex items-center font-mono text-[12px] font-semibold text-[#4F4337] dark:text-[#C6BBAD] tabular-nums whitespace-nowrap pr-1"
            >
              {completedCount}/{totalCount}
            </span>

            <button
              type="button"
              data-testid="header-add-btn"
              onClick={onOpenQuickAdd}
              className="library-dark-btn min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568]"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Add</span>
            </button>

            <button
              type="button"
              data-testid="header-profile-btn"
              onClick={() => onSelectTab('profile')}
              aria-label={userName ? `Open ${userName}'s profile` : 'Open profile'}
              title={userName ? `${userName} · Profile & Stats` : 'Profile & Stats'}
              className={`w-10 h-10 rounded-full text-[13px] font-display font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] ${avatarTone} ${
                activeTab === 'profile'
                  ? 'ring-2 ring-offset-2 ring-[#1D4A2E]/45 dark:ring-[#D9B568]/65 dark:ring-offset-[#0E1117]'
                  : ''
              }`}
            >
              {initial || <UserCircle2 className="w-5 h-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Full-Width Workspace */}
      <main className="flex-1 w-full max-w-[1240px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-10">
        <div key={activeTab} className="window-slide-in">
          {children}
        </div>
      </main>

      {/* Mobile Fixed 6-Tab Bottom Dock */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFDF8]/95 dark:bg-[#0E1117]/94 static-blur-surface border-t border-[#8E6747]/22 dark:border-[#D9B568]/18 pb-[env(safe-area-inset-bottom)] transition-colors duration-300"
      >
        <div className="grid grid-cols-6 items-center h-[60px] px-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showAudioDot = item.id === 'focus' && (isMusicPlaying || isFocusRunning);
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`mobile-nav-${item.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
                  active
                    ? 'text-[#1D4A2E] dark:text-[#E8C87A]'
                    : 'text-[#7E6C59] dark:text-[#8E8477]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`w-[20px] h-[20px] ${active ? 'stroke-[2.3]' : 'stroke-[1.75]'}`}
                    aria-hidden="true"
                  />
                  {showAudioDot && (
                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#3F8F63] dark:bg-[#4FA975] ring-2 ring-[#FFFDF8] dark:ring-[#0E1117]" />
                  )}
                  {item.id === 'timetable' && plannerIssuesCount > 0 && !active && (
                    <span className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-[#A63A2B] dark:bg-[#E07A67] ring-2 ring-[#FFFDF8] dark:ring-[#0E1117]" />
                  )}
                </span>
                <span
                  className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                    active
                      ? 'font-bold text-[#1D4A2E] dark:text-[#F5DC9B]'
                      : 'font-medium text-[#6E6050] dark:text-[#8E8477]'
                  }`}
                >
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
