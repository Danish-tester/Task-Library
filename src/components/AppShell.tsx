import type { ReactNode } from 'react';
import {
  BookOpen,
  CalendarClock,
  Headphones,
  Orbit,
  Plus,
  Sparkles,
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
  isAnchor?: boolean;
}> = [
  { id: 'shelves', label: 'Shelves', mobileLabel: 'Shelves', icon: BookOpen },
  { id: 'timetable', label: 'Timetable', mobileLabel: 'Timetable', icon: CalendarClock },
  { id: 'universes', label: 'Galaxies', mobileLabel: 'Galaxies', icon: Sparkles, isAnchor: true },
  { id: 'focus', label: 'Focus', mobileLabel: 'Focus', icon: Headphones },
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
  onOpenProfileDrawer: () => void;
  onOpenSaturnDrawer: () => void;
  onOpenOrbiterDrawer: () => void;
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
  onOpenProfileDrawer,
  onOpenSaturnDrawer,
  onOpenOrbiterDrawer,
  children,
}: AppShellProps) {
  const userName = userProfile?.name?.trim() || '';
  const initial = userName ? userName.charAt(0).toUpperCase() : '';
  const avatarTone = AVATAR_SWATCH[userProfile?.avatarAccent ?? 'emerald'] ?? AVATAR_SWATCH.emerald;
  const pct = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Slim Cosmic Sticky Header */}
      <header className="sticky top-0 z-30 bg-[#FAF6EE]/92 dark:bg-[#0B0E14]/88 static-blur-surface border-b border-[#8E6747]/16 dark:border-[#D9B568]/14 transition-colors duration-300">
        <div className="max-w-[1260px] mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-[64px] flex items-center justify-between gap-2.5">
          {/* Left: Brand + Date */}
          <button
            type="button"
            onClick={() => onSelectTab('shelves')}
            className="flex items-center gap-2.5 text-left cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] rounded-lg"
          >
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-lg bg-[#1D4A2E] dark:bg-[#151B26] dark:border dark:border-[#D9B568]/35 flex items-end justify-center gap-[3px] pb-[7px] shrink-0"
            >
              <span className="w-[3.5px] h-3.5 rounded-[1px] bg-[#E8D5A8]" />
              <span className="w-[3.5px] h-2.5 rounded-[1px] bg-[#7CC59A]" />
              <span className="w-[3.5px] h-4 rounded-[1px] bg-[#D9B568]" />
            </span>
            <span className="flex flex-col items-start">
              <span className="font-display text-[19px] sm:text-[22px] leading-none font-semibold text-[#1C261F] dark:text-[#FAF4EA] tracking-tight">
                Task <span className="italic text-[#1D4A2E] dark:text-[#E6C16E] font-medium">Library</span>
              </span>
              <span className="text-[10px] font-mono text-[#6E6050] dark:text-[#969087] mt-0.5 tabular-nums leading-none">
                {formatDisplayDate(activeDateIso)}
              </span>
            </span>
          </button>

          {/* Center: Desktop 4-Tab Nav with Slightly Larger Raised Galaxies Anchor */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1.5 px-1.5 py-1 rounded-2xl bg-[#EFE8DA]/90 dark:bg-[#10151F]/90 border border-[#BFAD85]/40 dark:border-[#D9B568]/16"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const showAudioDot = item.id === 'focus' && (isMusicPlaying || isFocusRunning);
              const showIssueCount = item.id === 'timetable' && plannerIssuesCount > 0 && !active;

              if (item.isAnchor) {
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`nav-tab-${item.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelectTab(item.id)}
                    className={`relative -my-1 min-h-[44px] px-5 rounded-xl text-[13.5px] font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9B568] ${
                      active ? 'galaxy-anchor-btn' : 'galaxy-anchor-btn-idle hover:brightness-110'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-tab-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className={`relative min-h-[38px] px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] ${
                    active
                      ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#1A2332] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/34'
                      : 'text-[#4F4337] dark:text-[#B6AFA4] hover:text-[#1C261F] dark:hover:text-[#FAF4EA] hover:bg-white/60 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {showAudioDot && (
                    <span
                      aria-label="Session or audio active"
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        active ? 'bg-[#8BD0A9]' : 'bg-[#3F8F63] dark:bg-[#5AC485]'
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

          {/* Right: Progress + Orbiter / Saturn Drawer Icons + Add + Profile Avatar */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              data-testid="progress-counter"
              title={`${pct}% of today completed`}
              className="hidden xl:inline-flex items-center font-mono text-[12px] font-semibold text-[#4F4337] dark:text-[#C6BBAD] tabular-nums whitespace-nowrap pr-1"
            >
              {completedCount}/{totalCount}
            </span>

            <button
              type="button"
              data-testid="header-orbiter-btn"
              onClick={onOpenOrbiterDrawer}
              title="Orbiter (Rival & Binary Stars)"
              aria-label="Open Orbiter drawer"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer border border-[#8E6747]/20 dark:border-[#D9B568]/18 text-[#4F4337] dark:text-[#C6BBAD] hover:text-[#1D4A2E] dark:hover:text-[#F5DC9B] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              <Orbit className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="header-saturn-btn"
              onClick={onOpenSaturnDrawer}
              title="Saturn Companion"
              aria-label="Open Saturn drawer"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer border border-[#8E6747]/20 dark:border-[#D9B568]/18 text-[#4F4337] dark:text-[#C6BBAD] hover:text-[#1D4A2E] dark:hover:text-[#F5DC9B] hover:bg-black/5 dark:hover:bg-white/6 transition-colors"
            >
              <span aria-hidden="true" className="text-[17px] leading-none">
                🪐
              </span>
            </button>

            <button
              type="button"
              data-testid="header-add-btn"
              onClick={onOpenQuickAdd}
              className="library-dark-btn min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568]"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Add</span>
            </button>

            <button
              type="button"
              data-testid="header-profile-btn"
              onClick={onOpenProfileDrawer}
              aria-label={userName ? `Open ${userName}'s Profile` : 'Open Profile'}
              title={userName ? `${userName} · Profile & Settings` : 'Profile & Settings'}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full text-[13px] font-display font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] ${avatarTone} ${
                activeTab === 'profile'
                  ? 'ring-2 ring-offset-2 ring-[#1D4A2E]/45 dark:ring-[#D9B568]/65 dark:ring-offset-[#0B0E14]'
                  : ''
              }`}
            >
              {initial || <UserCircle2 className="w-5 h-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="flex-1 w-full max-w-[1260px] mx-auto px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-[calc(5.2rem+env(safe-area-inset-bottom))] md:pb-10">
        <div key={activeTab} className="window-slide-in">
          {children}
        </div>
      </main>

      {/* Mobile 4-Tab Thumb Dock with Raised Antique-Brass Galaxies Anchor */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FFFDF8]/95 dark:bg-[#0B0E14]/94 static-blur-surface border-t border-[#8E6747]/20 dark:border-[#D9B568]/16 pb-[env(safe-area-inset-bottom)] transition-colors duration-300"
      >
        <div className="grid grid-cols-4 items-center h-[60px] px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const showAudioDot = item.id === 'focus' && (isMusicPlaying || isFocusRunning);

            if (item.isAnchor) {
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`mobile-nav-${item.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className="relative flex flex-col items-center justify-center -mt-3.5 min-h-[54px] cursor-pointer focus-visible:outline-none"
                >
                  <span
                    className={`w-[54px] h-[44px] rounded-2xl inline-flex items-center justify-center transition-transform active:scale-95 ${
                      active ? 'galaxy-anchor-btn' : 'galaxy-anchor-btn-idle bg-[#FAF6EE] dark:bg-[#131926]'
                    }`}
                  >
                    <Icon className="w-[21px] h-[21px]" aria-hidden="true" />
                  </span>
                  <span
                    className={`text-[10px] leading-none mt-1 whitespace-nowrap ${
                      active
                        ? 'font-bold text-[#9A6F1C] dark:text-[#F5DC9B]'
                        : 'font-semibold text-[#6E6050] dark:text-[#B6AFA4]'
                    }`}
                  >
                    {item.mobileLabel}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                data-testid={`mobile-nav-${item.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer transition-colors ${
                  active
                    ? 'text-[#1D4A2E] dark:text-[#E6C16E]'
                    : 'text-[#7E6C59] dark:text-[#8E8981]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`w-[20px] h-[20px] ${active ? 'stroke-[2.3]' : 'stroke-[1.75]'}`}
                    aria-hidden="true"
                  />
                  {showAudioDot && (
                    <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-[#3F8F63] dark:bg-[#5AC485] ring-2 ring-[#FFFDF8] dark:ring-[#0B0E14]" />
                  )}
                  {item.id === 'timetable' && plannerIssuesCount > 0 && !active && (
                    <span className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-[#A63A2B] dark:bg-[#E07A67] ring-2 ring-[#FFFDF8] dark:ring-[#0B0E14]" />
                  )}
                </span>
                <span
                  className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                    active
                      ? 'font-bold text-[#1D4A2E] dark:text-[#F5DC9B]'
                      : 'font-medium text-[#6E6050] dark:text-[#8E8981]'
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
