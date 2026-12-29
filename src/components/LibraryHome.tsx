import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  MessageCircleHeart,
  Pin,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  FocusDurationMinutes,
  PlannerWindowTab,
  RoyaltyFreeTrack,
  TaskItem,
  TaskShelf,
  UserProfile,
} from '../types/assistant';
import {
  formatTime12h,
  formatTimerClock,
} from '../utils/schedule';
import {
  filterTasksBySearchAndStatus,
  formatHeaderDateShort,
  formatShortClock12h,
  getBookStatus,
  getFilterLabel,
  getNextFilterMode,
  getWeekStripDays,
  type TaskFilterMode,
} from '../utils/libraryHelpers';
import {
  getAvatarAccentMeta,
  getProfileInitials,
  getTimeGreeting,
} from '../utils/timetable';
import { CollapsiblePanel } from './CollapsiblePanel';

interface LibraryHomeProps {
  activeDateIso: string;
  now: Date;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  completedCount: number;
  totalCount: number;
  nextPendingTask: TaskItem | null;
  // Focus timer
  focusMinutes: FocusDurationMinutes;
  focusSecondsLeft: number;
  isFocusRunning: boolean;
  onSelectFocusMinutes: (minutes: FocusDurationMinutes) => void;
  onToggleFocusRunning: () => void;
  onResetFocusTimer: () => void;
  // Royalty-free music player
  activeTrack: RoyaltyFreeTrack;
  isMusicPlaying: boolean;
  isMusicBuffering: boolean;
  musicError: string | null;
  onToggleMusicPlay: () => void;
  onStepTrack: (dir: 'prev' | 'next') => void;
  // Search & filter
  searchQuery: string;
  filterMode: TaskFilterMode;
  onSearchChange: (q: string) => void;
  onCycleFilter: (mode: TaskFilterMode) => void;
  // Task actions
  onToggleComplete: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onShelfSlide?: () => void;
  // User profile & lite effects
  userProfile?: UserProfile;
  liteEffects: boolean;
  onOpenProfile: () => void;
  // Top sliding window switcher
  activeWindow?: PlannerWindowTab;
  plannerIssuesCount?: number;
  onSwitchWindow?: (tab: PlannerWindowTab) => void;
  plannerSlot?: ReactNode;
  // Floating dock navigation
  activeSheet?: 'none' | 'stats' | 'add' | 'assistant' | 'profile';
  onOpenStats: () => void;
  onOpenAdd: () => void;
  onOpenAssistant: () => void;
}

const FOCUS_DURATIONS: FocusDurationMinutes[] = [15, 25, 45];

const SPINE_COLOR_MAP = {
  overdue: 'bg-[#C4553E]',
  upcoming: 'bg-[#3B82A6]',
  completed: 'bg-[#3F8F63]',
};

const DOT_COLOR_MAP = {
  overdue: 'bg-[#C4553E]',
  upcoming: 'bg-[#3B82A6]',
  completed: 'bg-[#3F8F63]',
};

const STATUS_TEXT_MAP = {
  overdue: 'text-[#A03B25]',
  upcoming: 'text-[#2B6280]',
  completed: 'text-[#2F6E4B]',
};

export function LibraryHome({
  activeDateIso,
  now,
  shelves,
  tasks,
  completedCount,
  totalCount,
  nextPendingTask,
  focusMinutes,
  focusSecondsLeft,
  isFocusRunning,
  onSelectFocusMinutes,
  onToggleFocusRunning,
  onResetFocusTimer,
  activeTrack,
  isMusicPlaying,
  isMusicBuffering,
  musicError,
  onToggleMusicPlay,
  onStepTrack,
  searchQuery,
  filterMode,
  onSearchChange,
  onCycleFilter,
  onToggleComplete,
  onDeleteTask,
  onShelfSlide,
  userProfile,
  liteEffects,
  onOpenProfile,
  activeWindow = 'shelves',
  plannerIssuesCount = 0,
  onSwitchWindow,
  plannerSlot,
  activeSheet = 'none',
  onOpenStats,
  onOpenAdd,
  onOpenAssistant,
}: LibraryHomeProps) {
  const nowMs = now.getTime();
  const weekDays = useMemo(() => getWeekStripDays(activeDateIso), [activeDateIso]);
  const shelfRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [pendingDeleteTaskId, setPendingDeleteTaskId] = useState<string | null>(null);
  const avatarMeta = getAvatarAccentMeta(userProfile?.avatarAccent);
  const profileInitials = getProfileInitials(userProfile?.name);
  const timeGreeting = getTimeGreeting(now);

  const handleSlideShelf = (shelfId: string, direction: 'left' | 'right') => {
    const row = shelfRowRefs.current.get(shelfId);
    if (!row) return;
    onShelfSlide?.();
    const offset = direction === 'right' ? 160 : -160;
    row.scrollBy({
      left: offset,
      behavior: liteEffects ? 'auto' : 'smooth',
    });
  };

  const progressRatio = totalCount === 0 ? 0 : completedCount / totalCount;
  const headerCircumference = 2 * Math.PI * 24;
  const headerOffset = headerCircumference * (1 - progressRatio);

  const focusTotalSec = focusMinutes * 60;
  const focusProgress =
    focusTotalSec === 0 ? 0 : Math.min(1, Math.max(0, 1 - focusSecondsLeft / focusTotalSec));
  const focusCircumference = 2 * Math.PI * 42;
  const focusOffset = focusCircumference * (1 - focusProgress);

  const upNextStatus = nextPendingTask
    ? getBookStatus(nextPendingTask, activeDateIso, nowMs)
    : null;

  const filteredTasks = useMemo(
    () => filterTasksBySearchAndStatus(tasks, searchQuery, filterMode),
    [tasks, searchQuery, filterMode],
  );

  const tasksByShelf = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    shelves.forEach((shelf) => map.set(shelf.id, []));
    filteredTasks.forEach((task) => {
      const list = map.get(task.shelfId);
      if (list) list.push(task);
    });
    return map;
  }, [shelves, filteredTasks]);

  const isPlanner = activeWindow === 'planner' && Boolean(plannerSlot);

  return (
    <div className="min-h-screen w-full pb-32">
      <div
        className={`w-full mx-auto px-4 pt-5 sm:pt-7 flex flex-col gap-3.5 transition-[max-width] duration-200 ${
          isPlanner ? 'max-w-[1200px]' : 'max-w-[440px]'
        }`}
      >
        {/* 1. HEADER: Date, live clock, "The Library", script accent, done/total ring */}
        <header className="flex items-start justify-between gap-3 px-0.5">
          <div className="min-w-0">
            <p
              data-testid="active-date-heading"
              className="text-[12px] font-medium tracking-wide text-[#5E4A3A] tabular-nums"
            >
              <span>{formatHeaderDateShort(activeDateIso)}</span>
              <span className="mx-1.5 text-[#8D735C]">·</span>
              <time dateTime={now.toISOString()} data-testid="live-clock" className="font-semibold text-[#3D2F25]">
                {formatShortClock12h(now)}
              </time>
            </p>
            <h1 className="font-display text-[36px] leading-[1.04] font-semibold tracking-tight text-[#4A3728] mt-1">
              The Library
            </h1>
            <p className="font-display italic text-[20px] leading-tight text-[#1D4A2E] dark:text-[#4FA975] mt-0.5">
              one shelf at a time
            </p>
            {userProfile?.name && (
              <p
                data-testid="personalized-greeting"
                className="text-[12px] text-[#5E4A3A] mt-1 truncate"
              >
                <span className="font-semibold text-[#382519]">
                  {timeGreeting}, {userProfile.name}
                </span>
                {userProfile.mainGoal && (
                  <>
                    <span className="mx-1.5 text-[#8D735C]">·</span>
                    <span>{userProfile.mainGoal}</span>
                  </>
                )}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 mt-1">
            <div
              data-testid="progress-counter"
              aria-label={`${completedCount} of ${totalCount} tasks completed`}
              className="relative w-[56px] h-[56px] shrink-0 flex items-center justify-center rounded-full bg-white/55 border border-white/80 shadow-sm"
            >
              <svg viewBox="0 0 60 60" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  fill="none"
                  stroke="#D4E5EF"
                  strokeWidth="4.5"
                />
                <circle
                  cx="30"
                  cy="30"
                  r="24"
                  fill="none"
                  stroke="#3C7DA1"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={headerCircumference}
                  strokeDashoffset={headerOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              </svg>
              <span className="absolute font-sans text-[13px] font-semibold tabular-nums text-[#382519]">
                {completedCount}/{totalCount}
              </span>
            </div>

            <button
              type="button"
              data-testid="open-profile-btn"
              onClick={onOpenProfile}
              aria-label={
                userProfile?.name
                  ? `Open profile and settings for ${userProfile.name}`
                  : 'Open profile and settings'
              }
              className={`w-[46px] h-[46px] min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center font-display text-[17px] font-semibold shadow-sm border-2 border-white/90 cursor-pointer transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1] ${avatarMeta.bgClass} ${avatarMeta.textClass}`}
            >
              {profileInitials}
            </button>
          </div>
        </header>

        {/* 1b. TOP SLIDING WINDOW SWITCHER: Shelves | Planner */}
        {onSwitchWindow && plannerSlot && (
          <div
            role="tablist"
            aria-label="Switch between Tasks Shelf and Planner Board"
            data-testid="window-switcher"
            className="relative grid grid-cols-2 p-1 rounded-2xl bg-white/62 border border-white/90 shadow-[0_8px_20px_-14px_rgba(56,37,25,0.22)] max-w-[440px] w-full mx-auto"
          >
            {/* Sliding active pill (GPU transform only) */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl bg-gradient-to-b from-[#4B3324] to-[#382519] shadow-[0_4px_12px_-4px_rgba(56,37,25,0.5)] transition-transform ${
                liteEffects ? 'duration-0' : 'duration-250 ease-out'
              } ${isPlanner ? 'translate-x-full' : 'translate-x-0'}`}
            />

            <button
              type="button"
              role="tab"
              aria-selected={!isPlanner}
              data-testid="switch-tab-shelves"
              onClick={() => onSwitchWindow('shelves')}
              className={`relative z-10 min-h-[44px] rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                !isPlanner ? 'text-[#FFF9F0]' : 'text-[#4A3728] hover:text-[#382519]'
              }`}
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Shelves</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={isPlanner}
              data-testid="switch-tab-planner"
              onClick={() => onSwitchWindow('planner')}
              className={`relative z-10 min-h-[44px] rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                isPlanner ? 'text-[#FFF9F0]' : 'text-[#4A3728] hover:text-[#382519]'
              }`}
            >
              <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Timetable</span>
              {plannerIssuesCount > 0 && (
                <span
                  aria-label={`${plannerIssuesCount} schedule checks`}
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-bold tabular-nums inline-flex items-center justify-center ${
                    isPlanner
                      ? 'bg-[#F4E6BE] text-[#382519]'
                      : 'bg-[#C4553E] text-white'
                  }`}
                >
                  {plannerIssuesCount}
                </span>
              )}
            </button>
          </div>
        )}

        {isPlanner ? (
          <div className="window-slide-in">{plannerSlot}</div>
        ) : (
        <div className="window-slide-in flex flex-col gap-3.5">
        {/* 2. WEEK STRIP (Today highlighted in #3D2F25) */}
        <nav aria-label="Current week" className="grid grid-cols-7 gap-1.5">
          {weekDays.map((day) => (
            <div
              key={day.dateIso}
              aria-current={day.isToday ? 'date' : undefined}
              className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center px-1 py-1.5 border transition-colors ${
                day.isToday
                  ? 'bg-[#3D2F25] border-[#2E2219] text-[#FAF6F0] shadow-sm'
                  : 'bg-white/62 border-white/85 text-[#4A3728]'
              }`}
            >
              <span
                className={`text-[10px] font-medium leading-none ${
                  day.isToday ? 'text-[#E8DFD3]' : 'text-[#7D6552]'
                }`}
              >
                {day.dayShort}
              </span>
              <span className="text-[15px] font-semibold tabular-nums leading-tight mt-1">
                {day.dayNumber}
              </span>
            </div>
          ))}
        </nav>

        {/* 3. UP NEXT CARD (Static blur surface #1) */}
        <section
          aria-label="Up next task"
          className="library-glass static-blur-surface rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3"
        >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium text-[#7D6552] truncate">
              {nextPendingTask && upNextStatus
                ? `Up next · ${upNextStatus.deltaText}`
                : 'Up next'}
            </p>
            <p className="text-[15px] font-semibold text-[#3D2F25] truncate mt-0.5">
              {nextPendingTask ? nextPendingTask.title : 'All tasks completed'}
            </p>
          </div>
          {nextPendingTask && (
            <button
              type="button"
              data-testid="up-next-done-btn"
              onClick={() => onToggleComplete(nextPendingTask.id)}
              className="library-dark-btn min-h-[44px] px-5 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
            >
              Done
            </button>
          )}
        </section>

        {/* 4. FOCUS & ROYALTY-FREE MUSIC CARD (Collapsible) */}
        <CollapsiblePanel
          id="home-focus-music"
          title="Focus & Music"
          badge={`${formatTimerClock(focusSecondsLeft)}${isMusicPlaying ? ' · Playing' : ''}`}
          defaultOpenDesktop={true}
          defaultOpenMobile={true}
          className="library-glass static-blur-surface"
        >
          <div className="flex flex-col gap-3.5">
          {/* Focus Timer row */}
          <div className="flex items-center gap-3.5">
            {/* Timer Progress Ring */}
            <div className="relative w-[96px] h-[96px] shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="48"
                  cy="48"
                  r="42"
                  fill="none"
                  stroke="#D4E5EF"
                  strokeWidth="6.5"
                />
                <circle
                  cx="48"
                  cy="48"
                  r="42"
                  fill="none"
                  stroke="#3C7DA1"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={focusCircumference}
                  strokeDashoffset={focusOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              </svg>
              <span
                data-testid="focus-timer-display"
                className="absolute font-sans text-[19px] font-semibold tabular-nums text-[#382519]"
              >
                {formatTimerClock(focusSecondsLeft)}
              </span>
            </div>

            {/* Focus Controls */}
            <div className="flex-1 min-w-0 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[22px] leading-none font-semibold text-[#4A3728]">
                  Focus
                </h2>
                {focusSecondsLeft !== focusTotalSec && (
                  <button
                    type="button"
                    onClick={onResetFocusTimer}
                    aria-label="Reset focus timer"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#7D6552] hover:text-[#3D2F25] hover:bg-white/60 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Focus duration">
                {FOCUS_DURATIONS.map((mins) => {
                  const active = focusMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onSelectFocusMinutes(mins)}
                      aria-pressed={active}
                      className={`min-h-[44px] rounded-xl text-[13px] font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898] ${
                        active ? 'library-blue-btn-active' : 'library-blue-btn'
                      }`}
                    >
                      {mins}m
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="focus-start-btn"
                onClick={onToggleFocusRunning}
                className="library-dark-btn w-full min-h-[44px] rounded-xl text-[14px] font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
              >
                {isFocusRunning ? 'Pause' : 'Start'}
              </button>
            </div>
          </div>

          {/* Music Player Divider */}
          <div className="border-t border-[#4A3728]/10 pt-3 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#3D2F25] truncate">
                {activeTrack.title}
              </p>
              <p className="text-[11px] text-[#7D6552] truncate">
                {musicError ? musicError : 'Kevin MacLeod · CC BY 4.0'}
              </p>
            </div>

            {/* Equalizer + Controls */}
            <div className="flex items-center gap-1 shrink-0">
              <div className="flex items-end gap-[2px] h-4 mr-0.5" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className={`w-[2.5px] rounded-full bg-[#6D8898] ${
                      isMusicPlaying ? 'eq-bar-playing' : ''
                    }`}
                    style={{
                      height: isMusicPlaying ? `${8 + ((idx * 5) % 8)}px` : '4px',
                      animationDelay: `${idx * 110}ms`,
                    }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => onStepTrack('prev')}
                aria-label="Previous track"
                className="library-blue-btn w-10 min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="home-music-play-btn"
                onClick={onToggleMusicPlay}
                className="library-blue-btn min-h-[44px] px-3.5 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
              >
                {isMusicBuffering ? '...' : isMusicPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                onClick={() => onStepTrack('next')}
                aria-label="Next track"
                className="library-blue-btn w-10 min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          </div>
        </CollapsiblePanel>

        {/* 5. SEARCH + ALL/OPEN/DONE FILTER */}
        <div className="flex items-center gap-2">
          <label htmlFor="library-search-input" className="sr-only">
            Search tasks
          </label>
          <input
            id="library-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search tasks"
            className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-white/82 border border-[#A3B8C4]/45 text-[14px] text-[#4A3728] placeholder:text-[#8D735C] focus:outline-none focus:bg-white focus:border-[#6D8898]"
          />
          <button
            type="button"
            data-testid="filter-mode-btn"
            onClick={() => onCycleFilter(getNextFilterMode(filterMode))}
            className="library-blue-btn min-w-[84px] min-h-[44px] px-4 rounded-xl text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D8898]"
          >
            {getFilterLabel(filterMode)}
          </button>
        </div>

        {/* 6. WOODEN BOOKCASE OF SHELVES */}
        <section
          aria-label="Library wooden bookcase"
          data-testid="library-bookcase"
          className="bookcase-frame rounded-[20px] p-2.5"
        >
          <div className="bookcase-cavity rounded-[13px] px-3 py-3.5 flex flex-col gap-4">
            {shelves.length === 0 ? (
              <div className="py-10 text-center flex flex-col items-center gap-3">
                <p className="font-display text-lg font-semibold text-[#4A3728]">
                  No shelves yet
                </p>
                <button
                  type="button"
                  onClick={onOpenAdd}
                  className="library-dark-btn min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
                >
                  Create a shelf
                </button>
              </div>
            ) : (
              shelves.map((shelf, shelfIndex) => {
                const shelfTasks = tasksByShelf.get(shelf.id) ?? [];
                const totalShelfOpen = tasks.filter(
                  (t) => t.shelfId === shelf.id && !t.completed,
                ).length;
                const canSlide = shelfTasks.length > 2;

                return (
                  <div
                    key={shelf.id}
                    data-testid={`shelf-section-${shelf.id}`}
                    className="shelf-rise-in flex flex-col"
                    style={{ animationDelay: `${shelfIndex * 70}ms` }}
                  >
                    {/* Brass Name Plate + Open Count + Slide Arrows */}
                    <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
                      <span className="brass-plate inline-flex items-center gap-1.5 px-3 py-1 rounded-md font-display text-[15px] leading-none font-semibold text-[#3D2F25] truncate max-w-[64%]">
                        {shelf.isSystemPinned && (
                          <Pin className="w-3 h-3 text-[#6A4E3A] shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{shelf.name}</span>
                      </span>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {shelf.isSystemPinned && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#6A4E3A]">
                            Primary ·
                          </span>
                        )}
                        <span className="text-[12px] font-medium text-[#7D6552] tabular-nums whitespace-nowrap">
                          {totalShelfOpen === 0 ? 'all done' : `${totalShelfOpen} open`}
                        </span>
                        {canSlide && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Slide ${shelf.name} left`}
                              onClick={() => handleSlideShelf(shelf.id, 'left')}
                              className="w-8 h-8 rounded-lg bg-white/65 border border-[#BFAD85]/45 text-[#4A3728] hover:bg-white inline-flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Slide ${shelf.name} right`}
                              onClick={() => handleSlideShelf(shelf.id, 'right')}
                              className="w-8 h-8 rounded-lg bg-white/65 border border-[#BFAD85]/45 text-[#4A3728] hover:bg-white inline-flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <ChevronRight className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Task Books Standing on Shelf */}
                    {shelfTasks.length === 0 ? (
                      <div className="px-2 py-4 text-[12px] text-[#7D6552] flex items-center justify-between gap-2">
                        <span>
                          {searchQuery.trim() || filterMode !== 'all'
                            ? 'No matching books on this shelf.'
                            : 'No books on this shelf yet.'}
                        </span>
                        {!searchQuery.trim() && filterMode === 'all' && (
                          <button
                            type="button"
                            onClick={onOpenAdd}
                            className="text-xs font-semibold text-[#3D2F25] underline underline-offset-2 cursor-pointer"
                          >
                            Add book
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        ref={(el) => {
                          if (el) {
                            shelfRowRefs.current.set(shelf.id, el);
                          } else {
                            shelfRowRefs.current.delete(shelf.id);
                          }
                        }}
                        className="book-row-scroll flex items-stretch gap-2.5 overflow-x-auto pb-0.5 pt-1.5 -mx-0.5 px-0.5"
                      >
                        {shelfTasks.map((task, bookIndex) => {
                          const info = getBookStatus(task, activeDateIso, nowMs);
                          const isConfirmingDelete = pendingDeleteTaskId === task.id;
                          const isPinnedTask = Boolean(task.pinnedGoalId) || Boolean(shelf.isSystemPinned);
                          return (
                            <div
                              key={task.id}
                              role="group"
                              aria-label={task.title}
                              style={{ animationDelay: `${Math.min(bookIndex, 6) * 90}ms` }}
                              className={`book-card book-drop-in group relative shrink-0 w-[148px] min-h-[154px] rounded-r-[10px] rounded-l-[4px] flex flex-col overflow-hidden ${
                                task.completed ? 'opacity-78' : 'opacity-100'
                              }`}
                            >
                              {/* Colored Spine Edge */}
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none absolute left-0 top-0 bottom-0 w-[6px] ${
                                  SPINE_COLOR_MAP[info.status]
                                }`}
                              />

                              <button
                                type="button"
                                data-testid={`task-book-${task.id}`}
                                onClick={() => onToggleComplete(task.id)}
                                aria-label={`${task.title}, ${formatTime12h(task.time)}, ${info.label}. Tap to mark ${task.completed ? 'open' : 'done'}.`}
                                className="flex-1 w-full pl-4 pr-3.5 py-3 text-left flex flex-col justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6D8898]"
                              >
                                {/* Top Row: Time + Check Badge */}
                                <div className="flex items-center justify-between gap-1.5 w-full">
                                  <span className="text-[11px] font-semibold tabular-nums text-[#5E4A3A] whitespace-nowrap">
                                    {formatTime12h(task.time)}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className={`w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 transition-colors ${
                                      task.completed
                                        ? 'bg-[#3F8F63] text-white book-check-pop shadow-sm'
                                        : 'border border-[#6D9EB8] bg-white/85'
                                    }`}
                                  >
                                    {task.completed && <Check className="w-3 h-3 stroke-[3]" />}
                                  </span>
                                </div>

                                {/* Book Title */}
                                <span
                                  className={`font-display text-[16px] leading-[1.18] font-semibold text-[#3D2F25] line-clamp-3 my-2 ${
                                    task.completed ? 'line-through text-[#7D6552]' : ''
                                  }`}
                                >
                                  {task.title}
                                </span>

                                {/* Status Line (room on right for delete button) */}
                                <div className="pt-1.5 pr-6 border-t border-[#8D735C]/20 flex items-center gap-1.5 w-full">
                                  <span
                                    aria-hidden="true"
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      DOT_COLOR_MAP[info.status]
                                    }`}
                                  />
                                  <span
                                    className={`text-[11px] font-semibold truncate ${
                                      STATUS_TEXT_MAP[info.status]
                                    }`}
                                  >
                                    {info.label}
                                  </span>
                                </div>
                              </button>

                              {/* Compact Delete Trigger (separate sibling button — never nested) */}
                              <button
                                type="button"
                                data-testid={`delete-task-${task.id}`}
                                aria-label={
                                  isPinnedTask
                                    ? `Unpin and delete ${task.title}`
                                    : `Delete ${task.title}`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeleteTaskId(task.id);
                                }}
                                className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-md text-[#8D735C] hover:text-[#A03B25] hover:bg-[#FFF0EC] inline-flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C4553E]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>

                              {/* Inline 2-Tap Delete Confirm Overlay */}
                              {isConfirmingDelete && (
                                <div
                                  role="alertdialog"
                                  aria-label={`Confirm deleting ${task.title}`}
                                  data-testid={`delete-confirm-${task.id}`}
                                  className="absolute inset-0 z-10 bg-[#FFF9F5]/96 backdrop-blur-[2px] pl-3.5 pr-3 py-3 flex flex-col justify-between gap-2"
                                >
                                  <div>
                                    <p className="text-[10.5px] font-mono font-semibold uppercase tracking-wide text-[#A03B25]">
                                      {isPinnedTask ? 'Unpin goal?' : 'Delete task?'}
                                    </p>
                                    <p className="font-display text-[14px] leading-snug font-semibold text-[#382519] line-clamp-2 mt-0.5">
                                      {task.title}
                                    </p>
                                  </div>
                                  <div className="flex flex-col gap-1.5">
                                    <button
                                      type="button"
                                      data-testid={`confirm-delete-task-${task.id}`}
                                      onClick={() => {
                                        setPendingDeleteTaskId(null);
                                        onDeleteTask(task.id);
                                      }}
                                      className="w-full min-h-[34px] rounded-lg bg-[#C4553E] text-white text-[12px] font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setPendingDeleteTaskId(null)}
                                      className="w-full min-h-[30px] rounded-lg bg-[#F4EFE7] text-[#382519] text-[11.5px] font-semibold cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Textured Wooden Shelf Plank */}
                    <div
                      aria-hidden="true"
                      className="bookcase-plank w-full h-3 rounded-[3px] -mt-[1px]"
                    />
                  </div>
                );
              })
            )}
          </div>
        </section>

        </div>
        )}
      </div>

      {/* 7. FLOATING 4-ACTION GLASS DOCK: Planner | Stats | Saturn | Quick Add */}
      <nav
        aria-label="Primary actions"
        data-testid="floating-dock"
        className="fixed bottom-3 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-24px)] max-w-[440px] library-glass static-blur-surface rounded-2xl p-1.5 grid grid-cols-4 items-center gap-1.5 shadow-[0_14px_30px_-10px_rgba(61,47,37,0.3)]"
      >
        <button
          type="button"
          data-testid="dock-planner-btn"
          aria-pressed={isPlanner}
          onClick={() => onSwitchWindow?.(isPlanner ? 'shelves' : 'planner')}
          className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1] ${
            isPlanner ? 'library-dark-btn' : 'library-blue-btn'
          }`}
        >
          <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="leading-none">Planner</span>
        </button>

        <button
          type="button"
          data-testid="dock-stats-btn"
          aria-pressed={activeSheet === 'stats'}
          onClick={onOpenStats}
          className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1] ${
            activeSheet === 'stats' ? 'library-dark-btn' : 'library-blue-btn'
          }`}
        >
          <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="leading-none">Stats</span>
        </button>

        <button
          type="button"
          data-testid="dock-assistant-btn"
          aria-pressed={activeSheet === 'assistant'}
          onClick={onOpenAssistant}
          className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1] ${
            activeSheet === 'assistant' ? 'library-dark-btn' : 'library-blue-btn'
          }`}
        >
          <MessageCircleHeart className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="leading-none">Saturn</span>
        </button>

        <button
          type="button"
          data-testid="dock-add-btn"
          aria-pressed={activeSheet === 'add'}
          onClick={onOpenAdd}
          className="library-dark-btn min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3C7DA1]"
        >
          <Plus className="w-4 h-4 stroke-[2.5] shrink-0" aria-hidden="true" />
          <span className="leading-none">Add</span>
        </button>
      </nav>
    </div>
  );
}
