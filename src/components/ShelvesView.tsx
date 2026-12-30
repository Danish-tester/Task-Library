import { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Edit3,
  Flame,
  Pin,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react';
import type { PinnedGoal, TaskItem, TaskShelf } from '../types/assistant';
import {
  formatCountdown,
  formatTime12h,
  getAccentMeta,
  getTaskTargetTimestamp,
  isTaskCarriedOver,
  isTaskDueOnActiveDay,
} from '../utils/schedule';
import {
  formatDurationCompact,
  getRecurrenceLabel,
  minutesToTime24,
  time24ToMinutes,
} from '../utils/planner';
import { computeGoalStreak, PINNED_ROUTINE_SHELF_ID } from '../utils/timetable';
import {
  formatAllDoneMessage,
  formatPersonalizedGreeting,
} from '../utils/saturnMemory';
import type { TaskFilterMode } from '../utils/libraryHelpers';

const SPINE_HEX: Record<string, string> = {
  amber: '#C48A2C',
  emerald: '#2D6E48',
  indigo: '#346B8A',
  rose: '#A63A2B',
  teal: '#2E8A8A',
  slate: '#5D7080',
};

const FILTER_OPTIONS: Array<{ id: TaskFilterMode; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'done', label: 'Done' },
];

function formatTimeRange(time24: string, durationMinutes?: number): string {
  const startLabel = formatTime12h(time24);
  if (!durationMinutes || durationMinutes <= 0) return startLabel;
  const end24 = minutesToTime24(time24ToMinutes(time24) + durationMinutes);
  return `${startLabel} – ${formatTime12h(end24)}`;
}

interface ShelvesViewProps {
  activeDateIso: string;
  now: Date;
  shelves: TaskShelf[];
  tasks: TaskItem[];
  pinnedGoals: PinnedGoal[];
  nextPendingTask: TaskItem | null;
  userName?: string;
  searchQuery: string;
  filterMode: TaskFilterMode;
  onSearchChange: (q: string) => void;
  onChangeFilter: (mode: TaskFilterMode) => void;
  onToggleComplete: (taskId: string) => void;
  onEditTask: (task: TaskItem) => void;
  onEditPinnedGoal: (goalId: string) => void;
  onAddTaskToShelf: (shelfId: string) => void;
  onManageShelf: (shelf: TaskShelf) => void;
  onNewShelf: () => void;
  onOpenFocus: () => void;
  onOpenTimetable: () => void;
}

export function ShelvesView({
  activeDateIso,
  now,
  shelves,
  tasks,
  pinnedGoals,
  nextPendingTask,
  userName,
  searchQuery,
  filterMode,
  onSearchChange,
  onChangeFilter,
  onToggleComplete,
  onEditTask,
  onEditPinnedGoal,
  onAddTaskToShelf,
  onManageShelf,
  onNewShelf,
  onOpenFocus,
  onOpenTimetable,
}: ShelvesViewProps) {
  const goalById = useMemo(() => {
    const map = new Map<string, PinnedGoal>();
    for (const g of pinnedGoals) map.set(g.id, g);
    return map;
  }, [pinnedGoals]);

  const query = searchQuery.trim().toLowerCase();

  const shelfBlocks = useMemo(() => {
    return shelves.map((shelf) => {
      const allForShelf = tasks
        .filter((t) => t.shelfId === shelf.id)
        .sort((a, b) => a.time.localeCompare(b.time));
      const dueToday = allForShelf.filter(
        (t) => isTaskDueOnActiveDay(t, activeDateIso) || t.completed,
      );
      const completed = dueToday.filter((t) => t.completed).length;

      const visible = allForShelf.filter((t) => {
        if (filterMode === 'open' && (t.completed || !isTaskDueOnActiveDay(t, activeDateIso))) {
          return false;
        }
        if (filterMode === 'done' && !t.completed) return false;
        if (query) {
          const matchTitle = t.title.toLowerCase().includes(query);
          const matchShelf = shelf.name.toLowerCase().includes(query);
          const matchNotes = t.notes?.toLowerCase().includes(query) ?? false;
          if (!matchTitle && !matchShelf && !matchNotes) return false;
        }
        return true;
      });

      return {
        shelf,
        allForShelf,
        visible,
        total: dueToday.length,
        completed,
      };
    });
  }, [shelves, tasks, activeDateIso, filterMode, query]);

  const hasActiveFilter = Boolean(query) || filterMode !== 'all';
  const totalVisibleMatches = shelfBlocks.reduce((sum, b) => sum + b.visible.length, 0);

  if (shelves.length === 0 && tasks.length === 0) {
    return (
      <div data-testid="shelves-view" className="flex flex-col gap-5">
        <section
          data-testid="shelves-empty-state"
          className="themed-card rounded-2xl px-6 py-12 sm:py-16 text-center flex flex-col items-center gap-4"
        >
          <span
            aria-hidden="true"
            className="w-12 h-12 rounded-2xl bg-[#EFE8DA] dark:bg-[#23201B] border border-[#BFAD85]/45 dark:border-[#D9B568]/25 text-[#1D4A2E] dark:text-[#D9B568] inline-flex items-center justify-center"
          >
            <BookOpen className="w-6 h-6" />
          </span>

          <div className="max-w-[420px] flex flex-col gap-1.5">
            <p className="catalog-kicker">{formatPersonalizedGreeting(userName, now)}</p>
            <h1 className="font-display text-[26px] sm:text-[30px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Your library starts empty
            </h1>
            <p className="text-[13.5px] leading-relaxed text-[#6E6050] dark:text-[#A99F92]">
              No sample tasks or filler shelves. Create your first shelf to organize daily blocks, or pin a recurring goal in Timetable.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              data-testid="shelves-create-first-btn"
              onClick={onNewShelf}
              className="library-dark-btn min-h-[42px] px-5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create First Shelf</span>
            </button>
            <button
              type="button"
              data-testid="shelves-open-timetable-btn"
              onClick={onOpenTimetable}
              className="library-blue-btn min-h-[42px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Open Timetable</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div data-testid="shelves-view" className="flex flex-col gap-5">
      {/* 1. Calm Top Focal Strip: Up Next + Focus Jump + Search & Filter */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="themed-card flex-1 min-w-0 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="catalog-kicker flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{formatPersonalizedGreeting(userName, now)}</span>
              <span className="opacity-40">·</span>
              <span>{nextPendingTask ? 'Next for you' : 'Today'}</span>
            </p>
            {nextPendingTask ? (
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 mt-0.5 min-w-0">
                <p className="font-display text-[20px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                  {nextPendingTask.title}
                </p>
                <span className="font-mono text-[11.5px] text-[#1D4A2E] dark:text-[#D9B568] tabular-nums whitespace-nowrap">
                  {formatTime12h(nextPendingTask.time)}
                  {nextPendingTask.estimatedMinutes
                    ? ` · ${formatDurationCompact(nextPendingTask.estimatedMinutes)}`
                    : ''}
                </span>
              </div>
            ) : tasks.some((t) => !t.completed && isTaskDueOnActiveDay(t, activeDateIso)) ? (
              <p className="font-display italic text-[19px] leading-tight font-medium text-[#5C4939] dark:text-[#D9B568] mt-0.5">
                No more upcoming blocks today — finish what fits.
              </p>
            ) : (
              <p className="font-display italic text-[20px] leading-tight font-medium text-[#1D4A2E] dark:text-[#6BCB92] mt-0.5">
                {formatAllDoneMessage(userName)}
              </p>
            )}
          </div>

          <button
            type="button"
            data-testid="shelves-jump-focus-btn"
            onClick={onOpenFocus}
            className="library-blue-btn min-h-[44px] px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Focus</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Unified Command Bar: Search + Filter + New Shelf */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
          <div className="relative w-full sm:w-[220px] min-w-[160px]">
            <Search
              className="w-4 h-4 text-[#7E6C59] dark:text-[#9A8F82] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="shelves-search-input"
              aria-label="Search shelves and books"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search books..."
              className="themed-input w-full min-h-[42px] pl-9 pr-8 rounded-xl text-[13px] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="w-7 h-7 absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg text-[#6E6050] dark:text-[#A99F92] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div
              role="tablist"
              aria-label="Filter tasks"
              className="inline-grid grid-cols-3 p-0.5 rounded-xl bg-[#EFE8DA] dark:bg-[#161920] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 flex-1 sm:flex-none shrink-0"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = filterMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    data-testid={`shelves-filter-${opt.id}`}
                    aria-selected={active}
                    onClick={() => onChangeFilter(opt.id)}
                    className={`min-h-[38px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#23201B] dark:text-[#F5DC9B] dark:border dark:border-[#D9B568]/35'
                        : 'text-[#4F4337] dark:text-[#A99F92] hover:text-[#1C261F] dark:hover:text-[#F4ECE0] border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="shelves-new-shelf-btn"
              onClick={onNewShelf}
              className="min-h-[42px] px-3.5 rounded-xl bg-white/90 dark:bg-[#1B1F26] border border-[#BFAD85]/55 dark:border-[#D9B568]/26 hover:bg-white dark:hover:bg-[#222730] text-[12.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
              <span>New Shelf</span>
            </button>
          </div>
        </div>
      </section>

      {/* No Search Matches Empty State */}
      {hasActiveFilter && totalVisibleMatches === 0 && (
        <div className="themed-card rounded-2xl py-12 px-6 text-center flex flex-col items-center gap-2.5">
          <p className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
            No matching books found
          </p>
          <p className="text-[13px] text-[#6E6050] dark:text-[#A99F92]">
            Try clearing your search or switching back to All tasks.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              onChangeFilter('all');
            }}
            className="library-blue-btn min-h-[40px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer mt-1"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* 2. Full-Width Wooden / Dark Oak Bookcases */}
      <div className="flex flex-col gap-5">
        {shelfBlocks.map(({ shelf, visible, total, completed }, shelfIdx) => {
          if (hasActiveFilter && visible.length === 0) return null;

          const isPinnedRoutine =
            shelf.id === PINNED_ROUTINE_SHELF_ID || Boolean(shelf.isSystemPinned);
          const pct = total === 0 ? 0 : Math.round((completed / total) * 100);
          const accentMeta = getAccentMeta(shelf.accent);
          const spineHex = isPinnedRoutine
            ? '#1D4A2E'
            : SPINE_HEX[shelf.accent] ?? '#346B8A';

          return (
            <section
              key={shelf.id}
              data-testid={`shelf-section-${shelf.id}`}
              aria-label={shelf.name}
              style={{ animationDelay: `${Math.min(shelfIdx * 55, 220)}ms` }}
              className="bookcase-frame shelf-rise-in rounded-[22px] p-2 sm:p-2.5 overflow-hidden"
            >
              {/* Wooden Shelf Header Bar with Brass Plate, Progress & Manage Controls */}
              <div className="flex items-center justify-between gap-2 px-2 sm:px-3 pb-2.5 pt-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="brass-plate rounded-lg px-2.5 sm:px-3 py-1 inline-flex items-center gap-1.5 sm:gap-2 max-w-full min-w-0">
                    {isPinnedRoutine ? (
                      <Pin className="w-3.5 h-3.5 text-[#241A10] dark:text-[#17110A] shrink-0" aria-hidden="true" />
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${accentMeta.dotClass}`}
                        aria-hidden="true"
                      />
                    )}
                    <h2 className="font-display text-[17px] sm:text-[19px] leading-none font-semibold text-[#241A10] dark:text-[#17110A] truncate">
                      {shelf.name}
                    </h2>
                  </span>

                  <span className="hidden sm:inline text-[11.5px] font-medium text-[#FFF6E6]/90 dark:text-[#D8CBB8]/82 whitespace-nowrap">
                    {shelf.timeWindow}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <div
                      className="hidden sm:block w-20 h-1.5 rounded-full bg-[#3A2517]/35 dark:bg-black/45 overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full bg-[#F4E6BE] dark:bg-gradient-to-r dark:from-[#D9B568] dark:to-[#6BCB92] transition-[width] duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11.5px] font-semibold text-[#FFF6E6] dark:text-[#F2DEC0] tabular-nums whitespace-nowrap">
                      {completed}/{total}
                    </span>
                  </div>

                  {isPinnedRoutine ? (
                    <button
                      type="button"
                      onClick={onOpenTimetable}
                      className="min-h-[34px] px-2.5 rounded-lg border border-transparent bg-[#FFF9F0]/92 hover:bg-white dark:bg-[#241E18] dark:hover:bg-[#31281F] dark:border-[#D9B568]/32 text-[11.5px] font-semibold text-[#2E1E12] dark:text-[#F5DC9B] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <span>Timetable</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        data-testid={`shelf-add-btn-${shelf.id}`}
                        onClick={() => onAddTaskToShelf(shelf.id)}
                        aria-label={`Add task to ${shelf.name}`}
                        className="min-h-[34px] px-2.5 rounded-lg border border-transparent bg-[#FFF9F0]/92 hover:bg-white dark:bg-[#241E18] dark:hover:bg-[#31281F] dark:border-[#D9B568]/32 text-[11.5px] font-semibold text-[#2E1E12] dark:text-[#F5DC9B] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`shelf-manage-btn-${shelf.id}`}
                        onClick={() => onManageShelf(shelf)}
                        aria-label={`Manage ${shelf.name}`}
                        title="Manage shelf"
                        className="w-[34px] h-[34px] rounded-lg border border-transparent bg-[#3A2517]/35 hover:bg-[#3A2517]/55 dark:bg-black/38 dark:hover:bg-black/58 text-[#FFF9F0] dark:text-[#E7D4B0] inline-flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Recessed Bookcase Cavity with Responsive Grid of Rich Book Cards */}
              <div className="bookcase-cavity rounded-[14px] p-3 sm:p-4">
                {visible.length === 0 ? (
                  <div className="py-7 px-4 text-center flex flex-col items-center gap-2">
                    <p className="text-[13px] text-[#5C4939] dark:text-[#B9AFA2]">
                      {isPinnedRoutine
                        ? 'Pin a daily goal on your Timetable and it will automatically appear here every morning.'
                        : 'A fresh shelf. What shall we put here?'}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        isPinnedRoutine ? onOpenTimetable() : onAddTaskToShelf(shelf.id)
                      }
                      className="library-blue-btn min-h-[38px] px-3.5 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer mt-1"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isPinnedRoutine ? 'Open Timetable' : 'Add First Task'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {visible.map((task) => {
                      const countdown = formatCountdown(
                        getTaskTargetTimestamp(task.time, activeDateIso),
                        now.getTime(),
                        task.completed,
                      );
                      const linkedGoal = task.pinnedGoalId
                        ? goalById.get(task.pinnedGoalId) ?? null
                        : null;
                      const streak = linkedGoal
                        ? computeGoalStreak(linkedGoal, activeDateIso)
                        : 0;
                      const durationLabel = task.estimatedMinutes
                        ? formatDurationCompact(task.estimatedMinutes)
                        : '';
                      const timeRange = formatTimeRange(
                        task.time,
                        task.estimatedMinutes,
                      );
                      const recurrenceText =
                        task.recurrence && task.recurrence !== 'once'
                          ? getRecurrenceLabel(task.recurrence)
                          : '';

                      const isDueToday = isTaskDueOnActiveDay(task, activeDateIso);
                      const isOffToday = !task.completed && !isDueToday;
                      const isCarriedOver = isTaskCarriedOver(task, activeDateIso);
                      const isUrgentStamp =
                        !task.completed &&
                        isDueToday &&
                        (countdown.state === 'due' || countdown.state === 'overdue');

                      const statusColor = task.completed
                        ? 'text-[#1D4A2E] dark:text-[#6BCB92]'
                        : isOffToday
                          ? 'text-[#7E6C59] dark:text-[#8E8477]'
                          : isCarriedOver
                            ? 'text-[#8E5B17] dark:text-[#D9B568]'
                            : countdown.state === 'imminent'
                              ? 'text-[#235473] dark:text-[#89BFE0]'
                              : 'text-[#6E6050] dark:text-[#A99F92]';

                      const statusLabel = isOffToday
                        ? 'Off today'
                        : isCarriedOver
                          ? 'Carried over'
                          : countdown.label;

                      const handleEditClick = () => {
                        if (linkedGoal) {
                          onEditPinnedGoal(linkedGoal.id);
                        } else {
                          onEditTask(task);
                        }
                      };

                      return (
                        <article
                          key={task.id}
                          data-testid={`task-card-${task.id}`}
                          className={`book-card relative rounded-r-xl rounded-l-[5px] pl-3.5 pr-3 py-3 flex flex-col justify-between gap-2.5 min-h-[126px] ${
                            task.completed || isOffToday ? 'opacity-72' : 'opacity-100'
                          }`}
                        >
                          {/* Colored Book Spine */}
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-0 bottom-0 w-[6px] rounded-l-[5px]"
                            style={{ backgroundColor: task.completed ? '#2D6E48' : spineHex }}
                          />

                          {/* Top Row: Check Ring + Title + Edit Icon */}
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              data-testid={`task-toggle-${task.id}`}
                              aria-label={`${task.completed ? 'Mark incomplete' : 'Complete'} ${task.title}`}
                              aria-pressed={task.completed}
                              onClick={() => onToggleComplete(task.id)}
                              className="w-11 h-11 -m-2 inline-flex items-center justify-center shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568]"
                            >
                              <span
                                className={`w-[22px] h-[22px] rounded-full border-[1.75px] inline-flex items-center justify-center transition-colors ${
                                  task.completed
                                    ? 'bg-[#2D6E48] border-[#1D4A2E] dark:bg-[#4FA975] dark:border-[#6BCB92] text-white dark:text-[#0F1813] book-check-pop'
                                    : 'bg-white dark:bg-[#14171D] border-[#8E6747]/45 dark:border-[#D9B568]/38 hover:border-[#1D4A2E] dark:hover:border-[#D9B568]'
                                }`}
                              >
                                {task.completed && (
                                  <svg
                                    viewBox="0 0 24 24"
                                    className="w-3.5 h-3.5"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="3.2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                  >
                                    <path d="M5 13l4 4L19 7" className="tick-draw-path" />
                                  </svg>
                                )}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={handleEditClick}
                              className="flex-1 min-w-0 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4A2E] dark:focus-visible:ring-[#D9B568] rounded-md"
                            >
                              <h3
                                className={`font-display text-[19px] leading-[1.15] font-semibold line-clamp-2 transition-[color,opacity] duration-200 ${
                                  task.completed
                                    ? 'line-through text-[#6E6050] dark:text-[#8E8477] opacity-80'
                                    : 'text-[#1C261F] dark:text-[#F4ECE0]'
                                }`}
                              >
                                {task.title}
                              </h3>
                              {task.notes && (
                                <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] line-clamp-1 mt-1">
                                  {task.notes}
                                </p>
                              )}
                            </button>

                            <button
                              type="button"
                              data-testid={`task-edit-${task.id}`}
                              onClick={handleEditClick}
                              aria-label={`Edit ${task.title}`}
                              title="Edit or delete"
                              className="w-8 h-8 -mr-1 -mt-1 rounded-lg text-[#7E6C59] dark:text-[#9A8F82] hover:text-[#1C261F] dark:hover:text-[#F5DC9B] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {/* Rich 2-Row Metadata Footer */}
                          <div className="pt-2 border-t border-[#8E6747]/12 dark:border-white/8 flex flex-col gap-1 text-[11px] tabular-nums">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[#4F4337] dark:text-[#C8BCAE] whitespace-nowrap">
                                {timeRange}
                              </span>
                              {isUrgentStamp ? (
                                <span className="due-stamp whitespace-nowrap shrink-0">
                                  {countdown.label}
                                </span>
                              ) : (
                                <span
                                  className={`font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${statusColor}`}
                                >
                                  {statusLabel}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#6E6050] dark:text-[#9A8F82]">
                              <span className="truncate">
                                {[
                                  linkedGoal || task.priority === 'core' ? 'Primary' : 'Secondary',
                                  durationLabel,
                                  recurrenceText,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </span>
                              {streak > 0 && !task.completed && (
                                <span className="inline-flex items-center gap-0.5 text-[#A63A2B] dark:text-[#F2A391] font-mono font-semibold whitespace-nowrap shrink-0">
                                  <Flame className="w-3 h-3" aria-hidden="true" />
                                  {streak}d
                                </span>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Subtle bottom wood ledge */}
              <div aria-hidden="true" className="bookcase-plank h-2 rounded-b-[12px] mt-1.5 opacity-90" />
            </section>
          );
        })}
      </div>
    </div>
  );
}
