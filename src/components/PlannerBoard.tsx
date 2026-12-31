import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BookmarkPlus,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PinnedGoal,
  RoutineTemplate,
  TaskItem,
  TaskShelf,
  TimetableViewMode,
  WorkSchedule,
} from '../types/assistant';
import { formatTime12h, getAccentMeta } from '../utils/schedule';
import {
  DAY_WINDOW_END_MINUTES,
  DAY_WINDOW_START_MINUTES,
  detectScheduleIssues,
  findDayTimeGaps,
  findNextAvailableGapStart,
  formatDurationCompact,
  minutesToTime24,
} from '../utils/planner';
import {
  computeDailyFreeSummary,
  getEffectiveBusyIntervalMinutes,
} from '../utils/workSchedule';
import {
  borrowSharedBook,
  deleteSharedBook,
  fetchSharedBooks,
  publishSharedBook,
  updateSharedBook,
  type SharedBookRecord,
  type SharedBookTask,
} from '../utils/atlasExtrasClient';
import type { MilestonePlanet, StellarStateSnapshot } from '../utils/stellarProgression';
import { CosmicStage3D } from './CosmicStage3D';
import { TimetableSheet } from './TimetableSheet';

interface PlannerBoardProps {
  now: Date;
  activeDateIso: string;
  pinnedGoals: PinnedGoal[];
  shelves: TaskShelf[];
  tasks: TaskItem[];
  customTemplates: RoutineTemplate[];
  viewMode: TimetableViewMode;
  sprintStartIso: string;
  weeklyReviewNotes: Record<string, string>;
  workSchedule?: WorkSchedule | null;
  externalEditGoalId?: string | null;
  onExternalEditClosed?: () => void;
  onChangeViewMode: (mode: TimetableViewMode) => void;
  onToggleGoalDate: (goalId: string, isoDate: string) => void;
  onUpdateGoal: (
    goalId: string,
    patch: Partial<
      Pick<
        PinnedGoal,
        | 'title'
        | 'time'
        | 'durationMinutes'
        | 'goalTag'
        | 'recurrence'
        | 'customWeekdays'
        | 'phase'
        | 'pinned'
      >
    >,
  ) => void;
  onDeleteGoal: (goalId: string) => void;
  onOpenPinGoal: () => void;
  onChangeReviewNote: (noteKey: string, text: string) => void;
  onPreviewConflictFixes: () => void;
  onApplyTemplate: (template: RoutineTemplate, anchorTime24?: string) => void;
  onSaveTodayTemplate: (name: string) => boolean;
  onDeleteCustomTemplate: (templateId: string) => void;
  onBlockedFutureDate?: (info: { goalTitle: string; dateIso: string }) => void;
  onTapSfx?: () => void;
  myLibraryId?: string | null;
  onBorrowBook?: (book: { title: string; tasks: SharedBookTask[] }) => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  stellarSnapshot?: StellarStateSnapshot;
  pulseNonce?: number;
  themeMode?: 'light' | 'dark';
  liteEffects?: boolean;
  onOpenShowcase?: () => void;
  onToggleTask?: (taskId: string) => void;
  soundEnabled?: boolean;
}

export function PlannerBoard({
  now,
  activeDateIso,
  pinnedGoals,
  shelves,
  tasks,
  customTemplates,
  viewMode,
  sprintStartIso,
  weeklyReviewNotes,
  workSchedule,
  externalEditGoalId,
  onExternalEditClosed,
  onChangeViewMode,
  onToggleGoalDate,
  onUpdateGoal,
  onDeleteGoal,
  onOpenPinGoal,
  onChangeReviewNote,
  onPreviewConflictFixes,
  onApplyTemplate,
  onSaveTodayTemplate,
  onDeleteCustomTemplate,
  onBlockedFutureDate,
  onTapSfx,
  myLibraryId,
  onBorrowBook,
  onNotify,
  stellarSnapshot,
  pulseNonce = 0,
  themeMode = 'dark',
  liteEffects = false,
  onOpenShowcase,
  onToggleTask,
  soundEnabled = true,
}: PlannerBoardProps) {
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(true);
  const [selectedPointLabel, setSelectedPointLabel] = useState<string | null>(null);
  const [selectedPlanet, setSelectedPlanet] = useState<MilestonePlanet | null>(null);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [editBookTitle, setEditBookTitle] = useState('');

  // Live community Borrow a Book state (replaces old built-in Plan Templates)
  const [sharedBooks, setSharedBooks] = useState<SharedBookRecord[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(false);
  const [isPublishingBook, setIsPublishingBook] = useState(false);
  const [bookTitle, setBookTitle] = useState('');
  const [bookTopic, setBookTopic] = useState('Exam Prep');
  const [bookBusyId, setBookBusyId] = useState<string | null>(null);

  const loadBooks = useCallback(async () => {
    setLoadingBooks(true);
    try {
      const list = await fetchSharedBooks('popular');
      setSharedBooks(list);
    } catch {
      setSharedBooks([]);
    } finally {
      setLoadingBooks(false);
    }
  }, []);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks]);

  const handlePublishBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!myLibraryId) {
      onNotify?.('Sign in with your Library ID to share a Book.', 'info');
      return;
    }
    const cleaned = bookTitle.trim();
    if (!cleaned || tasks.length === 0) {
      onNotify?.('Add at least 1 task and a Book title.', 'error');
      return;
    }
    setBookBusyId('publish');
    try {
      const created = await publishSharedBook({
        title: cleaned,
        topic: bookTopic,
        description: `${tasks.length} scheduled blocks from ${activeDateIso}.`,
        tasks: tasks.slice(0, 12).map((t) => ({
          title: t.title,
          time: t.time || '09:00',
          durationMinutes: t.estimatedMinutes || 30,
        })),
      });
      setSharedBooks((prev) => [created, ...prev]);
      setBookTitle('');
      setIsPublishingBook(false);
      onNotify?.(`Shared "${created.title}" to Borrow a Book.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not publish Book.', 'error');
    } finally {
      setBookBusyId(null);
    }
  };

  const handleBorrowBook = async (book: SharedBookRecord) => {
    if (!myLibraryId) {
      onNotify?.('Sign in with your Library ID to borrow a Book.', 'info');
      return;
    }
    setBookBusyId(book.bookId);
    try {
      const updated = await borrowSharedBook(book.bookId);
      setSharedBooks((prev) => prev.map((b) => (b.bookId === updated.bookId ? updated : b)));
      onBorrowBook?.({ title: updated.title, tasks: updated.tasks });
      onNotify?.(`Borrowed "${updated.title}" (${updated.tasks.length} blocks).`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not borrow Book.', 'error');
    } finally {
      setBookBusyId(null);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    setBookBusyId(bookId);
    try {
      await deleteSharedBook(bookId);
      setSharedBooks((prev) => prev.filter((b) => b.bookId !== bookId));
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not delete Book.', 'error');
    } finally {
      setBookBusyId(null);
    }
  };

  const handleSaveBookEdit = async (bookId: string) => {
    const cleaned = editBookTitle.trim();
    if (cleaned.length < 3) {
      onNotify?.('Book title must be at least 3 characters.', 'error');
      return;
    }
    setBookBusyId(bookId);
    try {
      const updated = await updateSharedBook(bookId, { title: cleaned });
      setSharedBooks((prev) => prev.map((b) => (b.bookId === updated.bookId ? updated : b)));
      setEditingBookId(null);
      setEditBookTitle('');
      onNotify?.(`Updated "${updated.title}".`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not update Book.', 'error');
    } finally {
      setBookBusyId(null);
    }
  };

  const timeline = useMemo(
    () => findDayTimeGaps(tasks, now, undefined, workSchedule),
    [tasks, now, workSchedule],
  );
  const issues = useMemo(
    () => detectScheduleIssues(tasks, shelves, now, workSchedule),
    [tasks, shelves, now, workSchedule],
  );
  const plannedVsActual = useMemo(() => {
    let planned = 0;
    let actual = 0;
    for (const block of timeline.busyBlocks) {
      const dur = Math.max(15, block.endMinutes - block.startMinutes);
      planned += dur;
      if (block.status === 'completed') actual += dur;
    }
    const pct = planned > 0 ? Math.min(100, Math.round((actual / planned) * 100)) : 0;
    return { planned, actual, pct };
  }, [timeline.busyBlocks]);
  const workSummary = useMemo(
    () => computeDailyFreeSummary(workSchedule, now),
    [workSchedule, now],
  );
  const busyInterval = useMemo(
    () => getEffectiveBusyIntervalMinutes(workSchedule, now),
    [workSchedule, now],
  );
  const gapBarData = useMemo(() => {
    const startMin = DAY_WINDOW_START_MINUTES;
    const endMin = DAY_WINDOW_END_MINUTES;
    const span = Math.max(60, endMin - startMin);
    const pct = (m: number) => Math.max(0, Math.min(100, ((m - startMin) / span) * 100));
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const blocks = timeline.busyBlocks
      .map((block) => {
        const left = pct(block.startMinutes);
        const right = pct(block.endMinutes);
        const rawWidth = right - left;
        const width = Math.min(100 - left, Math.max(2, rawWidth));
        const dur = Math.max(5, block.endMinutes - block.startMinutes);
        return {
          ...block,
          left,
          width,
          timeLabel: `${formatTime12h(minutesToTime24(block.startMinutes))} · ${formatDurationCompact(dur)}`,
        };
      })
      .filter((b) => b.left < 100);

    const workBand =
      busyInterval && busyInterval.endMinutes > startMin && busyInterval.startMinutes < endMin
        ? {
            left: pct(busyInterval.startMinutes),
            width: Math.max(2, pct(busyInterval.endMinutes) - pct(busyInterval.startMinutes)),
            label: `${busyInterval.label} blocked ${workSummary.blockedRangeLabel}`,
          }
        : null;

    const showNow = nowMinutes >= startMin && nowMinutes <= endMin;
    const nowPct = showNow ? pct(nowMinutes) : null;

    return { blocks, workBand, nowPct };
  }, [timeline.busyBlocks, busyInterval, workSummary.blockedRangeLabel, now]);
  const savedRoutines = useMemo(() => customTemplates, [customTemplates]);
  const defaultAnchor = useMemo(
    () => findNextAvailableGapStart(tasks, now, undefined, workSchedule),
    [tasks, now, workSchedule],
  );

  const handleSaveTemplateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = templateName.trim();
    if (!cleaned) {
      setTemplateError('Give your routine template a short name.');
      return;
    }
    const ok = onSaveTodayTemplate(cleaned);
    if (!ok) {
      setTemplateError('Pin a goal or add a task before saving.');
      return;
    }
    setTemplateError(null);
    setTemplateName('');
    setIsSavingTemplate(false);
  };

  const unpinnedTodayTasks = useMemo(
    () => tasks.filter((t) => !t.pinnedGoalId && !t.id.startsWith('pinned-')),
    [tasks],
  );

  const isLight = themeMode === 'light';

  return (
    <div data-testid="planner-board" className="flex flex-col gap-5">
      {/* Minimalist 3D Stellar Observatory Hero */}
      {stellarSnapshot && (
        <section
          aria-label="Stellar Observatory"
          data-testid="stellar-observatory-hero"
          className={`relative rounded-[24px] overflow-hidden border ${
            isLight
              ? 'bg-[#FFFFFF] border-[#14161A]/10 shadow-[0_12px_36px_rgba(20,22,26,0.06)]'
              : 'bg-[#090B0E] border-[#D6B97A]/20 shadow-[0_20px_54px_rgba(0,0,0,0.45)]'
          }`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] items-stretch">
            <div
              className={`relative h-[190px] sm:h-[225px] ${
                isLight
                  ? 'bg-[radial-gradient(circle_at_50%_52%,rgba(214,185,122,0.16),rgba(248,247,244,0.92)_74%)]'
                  : 'bg-[radial-gradient(circle_at_50%_52%,rgba(214,185,122,0.14),rgba(9,11,14,0.98)_74%)]'
              }`}
            >
              <CosmicStage3D
                mode="ambient_system"
                themeMode={themeMode}
                luminosity={stellarSnapshot.luminosity}
                pulseNonce={pulseNonce}
                planets={stellarSnapshot.planets}
                highlightPlanetId={selectedPlanet?.id ?? null}
                liteEffects={liteEffects}
                onSelectPlanet={(p) => setSelectedPlanet(p)}
                className="w-full h-full"
              />
              <div className="absolute top-3.5 left-4 pointer-events-none select-none">
                <div
                  className={`font-mono text-[9.5px] uppercase tracking-[0.22em] ${
                    isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'
                  }`}
                >
                  Central Star
                </div>
                <div
                  className={`font-display text-[22px] leading-none mt-0.5 tabular-nums ${
                    isLight ? 'text-[#14161A]' : 'text-[#F4F1EA]'
                  }`}
                >
                  {stellarSnapshot.luminosityPct}% Lit
                </div>
              </div>
            </div>

            <div
              className={`p-4 sm:p-5 flex flex-col justify-between gap-3 border-t lg:border-t-0 lg:border-l ${
                isLight ? 'border-[#14161A]/8' : 'border-[#D6B97A]/14'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[10px] uppercase tracking-[0.2em] ${
                      isLight ? 'text-[#8C6F34]' : 'text-[#D6B97A]'
                    }`}
                  >
                    {stellarSnapshot.unlockedCount}/8 Planets Orbiting
                  </span>
                  {onOpenShowcase && (
                    <button
                      type="button"
                      onClick={onOpenShowcase}
                      className={`text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer hover:underline underline-offset-4 ${
                        isLight ? 'text-[#14161A]' : 'text-[#F4F1EA]'
                      }`}
                    >
                      <Sparkles className="w-3 h-3 text-[#D6B97A]" aria-hidden="true" />
                      <span>Inspect</span>
                    </button>
                  )}
                </div>
                <h2
                  className={`font-display text-[20px] leading-tight mt-1 ${
                    isLight ? 'text-[#14161A]' : 'text-[#F4F1EA]'
                  }`}
                >
                  {selectedPlanet
                    ? `${selectedPlanet.name} · ${selectedPlanet.label}`
                    : stellarSnapshot.nextPlanet
                      ? `Next Orbit: ${stellarSnapshot.nextPlanet.label}`
                      : 'All Eight Orbits Active'}
                </h2>
                <p
                  className={`text-[12.5px] mt-1 ${
                    isLight ? 'text-[#5C616B]' : 'text-[#A5A096]'
                  }`}
                >
                  {selectedPlanet
                    ? `${selectedPlanet.unlocked ? 'Unlocked' : 'In progress'} · ${selectedPlanet.requirement}`
                    : stellarSnapshot.nextPlanet
                      ? `${stellarSnapshot.nextPlanet.requirement} · ${Math.round(stellarSnapshot.nextPlanet.progress * 100)}% complete`
                      : 'Every milestone planet now circles your star.'}
                </p>
              </div>

              <div className="grid grid-cols-8 gap-1.5 pt-2">
                {stellarSnapshot.planets.map((p) => {
                  const active = selectedPlanet?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={`${p.name} — ${p.requirement}`}
                      aria-label={`${p.name}: ${p.unlocked ? 'unlocked' : 'locked'}`}
                      onClick={() => setSelectedPlanet((prev) => (prev?.id === p.id ? null : p))}
                      className={`h-7 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                        active
                          ? 'border-[#D6B97A] bg-[#D6B97A]/16'
                          : isLight
                            ? 'border-[#14161A]/10 hover:border-[#14161A]/25'
                            : 'border-[#F4F1EA]/12 hover:border-[#D6B97A]/40'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor: p.unlocked ? p.palette.base : 'transparent',
                          border: `1.5px solid ${
                            p.unlocked
                              ? p.palette.accent
                              : isLight
                                ? 'rgba(20,22,26,0.28)'
                                : 'rgba(244,241,234,0.28)'
                          }`,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Primary Feature: Full-Width Classic Timetable Ledger */}
      <TimetableSheet
        pinnedGoals={pinnedGoals}
        activeDateIso={activeDateIso}
        viewMode={viewMode}
        sprintStartIso={sprintStartIso}
        weeklyReviewNotes={weeklyReviewNotes}
        externalEditGoalId={externalEditGoalId}
        onExternalEditClosed={onExternalEditClosed}
        onChangeViewMode={onChangeViewMode}
        onToggleGoalDate={onToggleGoalDate}
        onUpdateGoal={onUpdateGoal}
        onDeleteGoal={onDeleteGoal}
        onOpenPinGoal={onOpenPinGoal}
        onChangeReviewNote={onChangeReviewNote}
        onBlockedFutureDate={onBlockedFutureDate}
        onTapSfx={onTapSfx}
        soundEnabled={soundEnabled}
      />

      {/* Unified Today Tasks Strip (ensures borrowed & shelf tasks always show in Timetable) */}
      {unpinnedTodayTasks.length > 0 && (
        <section
          aria-label="All today shelf and borrowed tasks"
          data-testid="timetable-today-tasks-strip"
          className="themed-card rounded-2xl p-4 sm:p-5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#6E6050] dark:text-[#D6B97A]">
              Today’s Shelf &amp; Borrowed Tasks ({unpinnedTodayTasks.filter((t) => t.completed).length}/{unpinnedTodayTasks.length})
            </span>
          </div>
          <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
            {unpinnedTodayTasks.map((t) => (
              <li key={t.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onToggleTask?.(t.id)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                >
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      t.completed
                        ? 'bg-[#D6B97A] border-[#D6B97A] text-[#090B0E]'
                        : 'border-[#8E6747]/40 dark:border-white/25 group-hover:border-[#D6B97A]'
                    }`}
                  >
                    {t.completed && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                  </span>
                  <span
                    className={`text-[13px] truncate ${
                      t.completed
                        ? 'line-through text-[var(--ink-faint)]'
                        : 'text-[var(--ink-strong)]'
                    }`}
                  >
                    {t.title}
                  </span>
                </button>
                <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums shrink-0">
                  {t.time ? formatTime12h(t.time) : 'Anytime'} · {t.estimatedMinutes || 30}m
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Aligned 2-Column Timetable Utilities Strip */}
      <section
        aria-label="Timetable utilities"
        className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start"
      >
        {/* Left: Collapsible Schedule Health, Visual Day Gap Bar & Working Day Block */}
        <div className="themed-card rounded-2xl overflow-hidden flex flex-col">
          <button
            type="button"
            data-testid="schedule-health-toggle"
            aria-expanded={healthOpen}
            aria-controls="schedule-health-body"
            onClick={() => {
              onTapSfx?.();
              setHealthOpen((prev) => !prev);
            }}
            className="w-full px-4 sm:px-5 py-3 bg-[#F6EFE2]/82 dark:bg-[#14181F] hover:bg-[#EFE5D2]/90 dark:hover:bg-[#1A2029] border-b border-[#8E6747]/14 dark:border-white/10 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              {issues.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-[#A63A2B] dark:text-[#F2A391] shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#1D4A2E] dark:text-[#6BCB92] shrink-0" aria-hidden="true" />
              )}
              <h2 className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                Schedule Health
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[11px] font-semibold text-[#6E6050] dark:text-[#A99F92] tabular-nums whitespace-nowrap">
                {issues.length > 0
                  ? `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`
                  : `${timeline.gaps.length} open gaps`}
              </span>
              <span className="w-7 h-7 rounded-lg bg-white/75 dark:bg-white/6 border border-[#BFAD85]/45 dark:border-white/10 inline-flex items-center justify-center text-[#3E3328] dark:text-[#DDD2C1]">
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${healthOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </span>
            </div>
          </button>

          {healthOpen && (
            <div id="schedule-health-body" className="p-4 sm:px-5 flex flex-col gap-3.5">
              {/* Planned vs Actual Summary Bar */}
              <div
                data-testid="timetable-planned-vs-actual"
                className="rounded-xl bg-[#FAF4E8]/85 dark:bg-[#11151B] border border-[#8E6747]/16 dark:border-white/10 p-3 flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                    Planned vs Actual (Today)
                  </span>
                  <span className="font-mono font-semibold text-[#1D4A2E] dark:text-[#6BCB92] tabular-nums">
                    {formatDurationCompact(plannedVsActual.actual)} / {formatDurationCompact(plannedVsActual.planned)} ({plannedVsActual.pct}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#E6DDD0] dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1D4A2E] dark:bg-[#4FA975] transition-[width] duration-300"
                    style={{ width: `${plannedVsActual.pct}%` }}
                  />
                </div>
              </div>

              {/* Visual Day Gap Bar: Empty Free Sections vs Filled Task Points */}
              <div
                data-testid="schedule-health-gap-bar"
                className="rounded-xl bg-[#FAF4E8]/85 dark:bg-[#11151B] border border-[#8E6747]/16 dark:border-white/10 p-3 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                    Day Timeline
                  </span>
                  <span className="font-mono font-semibold text-[#1D4A2E] dark:text-[#4FA975] tabular-nums whitespace-nowrap">
                    {formatDurationCompact(timeline.openMinutes)} open
                  </span>
                </div>

                {/* Horizontal Bar */}
                <div
                  className="relative h-6 w-full rounded-lg bg-[#EAE0CE] dark:bg-[#23201B] border border-[#8E6747]/16 dark:border-white/10 overflow-hidden"
                  role="img"
                  aria-label={`Day timeline from 7 AM to 11 PM with ${gapBarData.blocks.length} tasks and ${formatDurationCompact(timeline.openMinutes)} open`}
                >
                  {/* Blocked Working Day window (school / college / office + buffer) */}
                  {gapBarData.workBand && (
                    <button
                      type="button"
                      onClick={() => {
                        onTapSfx?.();
                        setSelectedPointLabel(gapBarData.workBand!.label);
                      }}
                      title={gapBarData.workBand.label}
                      aria-label={gapBarData.workBand.label}
                      style={{
                        left: `${gapBarData.workBand.left}%`,
                        width: `${gapBarData.workBand.width}%`,
                      }}
                      className="absolute inset-y-0 cursor-pointer bg-[repeating-linear-gradient(135deg,rgba(29,74,46,0.22)_0px,rgba(29,74,46,0.22)_4px,rgba(29,74,46,0.08)_4px,rgba(29,74,46,0.08)_8px)] dark:bg-[repeating-linear-gradient(135deg,rgba(79,169,117,0.34)_0px,rgba(79,169,117,0.34)_4px,rgba(79,169,117,0.12)_4px,rgba(79,169,117,0.12)_8px)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#4FA975]"
                    />
                  )}

                  {/* Filled task points / blocks */}
                  {gapBarData.blocks.map((block) => {
                    const colorClass =
                      block.status === 'completed'
                        ? 'bg-[#1D4A2E] dark:bg-[#4FA975]'
                        : block.status === 'overdue'
                          ? 'bg-[#A63A2B] dark:bg-[#E07A67]'
                          : 'bg-[#B99242] dark:bg-[#D9B568]';
                    const detail = `${block.timeLabel} · ${block.title}`;
                    return (
                      <button
                        key={block.taskId}
                        type="button"
                        onClick={() => {
                          onTapSfx?.();
                          setSelectedPointLabel((prev) => (prev === detail ? null : detail));
                        }}
                        title={detail}
                        aria-label={detail}
                        style={{
                          left: `${block.left}%`,
                          width: `${block.width}%`,
                        }}
                        className={`absolute top-1 bottom-1 rounded-[3px] ${colorClass} ring-1 ring-[#FFFDF8]/70 dark:ring-[#11151B]/80 cursor-pointer transition-transform active:scale-95`}
                      />
                    );
                  })}

                  {/* Current time needle */}
                  {gapBarData.nowPct !== null && (
                    <span
                      aria-hidden="true"
                      style={{ left: `${gapBarData.nowPct}%` }}
                      className="absolute inset-y-0 w-[2px] -ml-[1px] bg-[#1C261F] dark:bg-[#F4ECE0] pointer-events-none"
                    >
                      <span className="absolute -top-0.5 -left-[2.5px] w-[7px] h-[7px] rounded-full bg-[#1C261F] dark:bg-[#F4ECE0]" />
                    </span>
                  )}
                </div>

                {/* Ruler ticks */}
                <div className="flex items-center justify-between font-mono text-[9.5px] text-[#6E6050] dark:text-[#9A8F82] tabular-nums leading-none">
                  <span>7 AM</span>
                  <span>11 AM</span>
                  <span>3 PM</span>
                  <span>7 PM</span>
                  <span>11 PM</span>
                </div>

                {/* Legend + tap-to-inspect detail on mobile */}
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1 border-t border-[#8E6747]/10 dark:border-white/8 text-[10.5px] text-[#5C5044] dark:text-[#A99F92]">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[#EAE0CE] dark:bg-[#23201B] border border-[#8E6747]/30 dark:border-white/20" />
                      Free
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[#B99242] dark:bg-[#D9B568]" />
                      Task
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[#1D4A2E] dark:bg-[#4FA975]" />
                      Done
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[#A63A2B] dark:bg-[#E07A67]" />
                      Late
                    </span>
                    {gapBarData.workBand && (
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-[2px] bg-[#1D4A2E]/25 dark:bg-[#4FA975]/30 border border-[#1D4A2E]/30 dark:border-[#4FA975]/40" />
                        Busy
                      </span>
                    )}
                  </div>
                  {selectedPointLabel && (
                    <span className="font-mono text-[10px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate max-w-full">
                      {selectedPointLabel}
                    </span>
                  )}
                </div>
              </div>

              {workSummary.enabled && (
                <div
                  data-testid="schedule-health-work-block"
                  className="rounded-xl bg-[#EEF4EF] dark:bg-[#132018] border border-[#1D4A2E]/16 dark:border-[#4FA975]/26 px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-[#1D4A2E] dark:text-[#84D5A3] truncate">
                      {workSummary.label}{' '}
                      <span className="font-mono font-normal opacity-90">
                        · {workSummary.activeToday ? workSummary.coreRangeLabel : 'Day off'}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#4F6155] dark:text-[#A0BFA9] truncate mt-0.5">
                      {workSummary.activeToday
                        ? `Blocked ${workSummary.blockedRangeLabel} (with buffer)`
                        : `Open until wind-down at ${workSummary.windDownLabel}`}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#1D4A2E] dark:text-[#84D5A3] whitespace-nowrap shrink-0 tabular-nums">
                    {formatDurationCompact(workSummary.totalFreeMinutes)} free
                  </span>
                </div>
              )}

              {issues.length > 0 ? (
                <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                  {issues.slice(0, 4).map((issue) => (
                    <li
                      key={issue.taskId}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-[12.5px]"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">{issue.title}</p>
                        <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] truncate">{issue.reason}</p>
                      </div>
                      <span className="font-mono text-[11.5px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92] whitespace-nowrap shrink-0 tabular-nums">
                        → {formatTime12h(issue.suggestedTime)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[13px] text-[#4F4337] dark:text-[#C8BCAE] leading-relaxed">
                  No overdue items, busy-hour clashes, or tight overlaps today. Open breathing room remaining:{' '}
                  <strong className="font-mono font-semibold text-[#1C261F] dark:text-[#F5DC9B]">
                    {formatDurationCompact(timeline.openMinutes)}
                  </strong>
                  .
                </p>
              )}

              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                {timeline.gaps.length > 0 && (
                  <p className="text-[11.5px] font-mono text-[#1D4A2E] dark:text-[#D9B568] tabular-nums flex items-center gap-1.5 flex-wrap">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {timeline.gaps.slice(0, 3).map((gap, i) => (
                      <span key={gap.startMinutes}>
                        {i > 0 ? ' · ' : ''}
                        {gap.label} ({formatDurationCompact(gap.durationMinutes)})
                      </span>
                    ))}
                  </p>
                )}

                {issues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onTapSfx?.();
                      onPreviewConflictFixes();
                    }}
                    className="library-dark-btn w-full min-h-[42px] rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CalendarClock className="w-4 h-4" aria-hidden="true" />
                    <span>Preview Time Fixes ({issues.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Borrow a Book (Live Community Schedules) + User's Saved Routines */}
        <div className="themed-card rounded-2xl overflow-hidden flex flex-col self-start">
          <header className="px-4 sm:px-5 py-3 bg-[#F6EFE2]/82 dark:bg-[#10151F] border-b border-[#8E6747]/14 dark:border-[#D9B568]/14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-4 h-4 text-[#1D4A2E] dark:text-[#E6C16E] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#FAF4EA] truncate">
                Borrow a Book
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onTapSfx?.();
                  setIsPublishingBook((prev) => !prev);
                  setIsSavingTemplate(false);
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#E6C16E] dark:text-[#151006] text-[11.5px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share Day</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onTapSfx?.();
                  setIsSavingTemplate((prev) => !prev);
                  setIsPublishingBook(false);
                  setTemplateError(null);
                }}
                title="Save privately to your routines"
                className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#192232] border border-[#BFAD85]/50 dark:border-[#D9B568]/18 text-[11.5px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                <span className="hidden sm:inline">Save Local</span>
              </button>
            </div>
          </header>

          <div className="p-4 sm:px-5 flex-1 flex flex-col gap-3">
            {isPublishingBook && (
              <form
                onSubmit={(e) => void handlePublishBook(e)}
                className="rounded-xl bg-[#F4EFE4] dark:bg-[#0D131E] border border-[#BFAD85]/45 dark:border-[#D9B568]/20 p-2.5 flex flex-col gap-2"
              >
                <input
                  type="text"
                  value={bookTitle}
                  onChange={(e) => setBookTitle(e.target.value)}
                  placeholder="Book title (e.g. Finals Deep Work Day)"
                  className="themed-input w-full min-h-[36px] px-3 rounded-lg text-[12.5px]"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={bookTopic}
                    onChange={(e) => setBookTopic(e.target.value)}
                    className="themed-input flex-1 min-h-[36px] px-2.5 rounded-lg text-[12px]"
                  >
                    <option value="Exam Prep">Exam Prep</option>
                    <option value="Morning Club">Morning Club</option>
                    <option value="Coding Sprint">Coding Sprint</option>
                    <option value="Fitness">Fitness</option>
                    <option value="Reading">Reading</option>
                  </select>
                  <button
                    type="submit"
                    disabled={bookBusyId === 'publish'}
                    className="library-dark-btn min-h-[36px] px-3.5 rounded-lg text-[12px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    Publish
                  </button>
                </div>
              </form>
            )}

            {isSavingTemplate && (
              <form
                onSubmit={handleSaveTemplateSubmit}
                className="rounded-xl bg-[#F4EFE4] dark:bg-[#0D131E] border border-[#BFAD85]/45 dark:border-white/10 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={templateName}
                    onChange={(e) => {
                      setTemplateName(e.target.value);
                      if (templateError) setTemplateError(null);
                    }}
                    placeholder="Private routine name"
                    aria-label="Template name"
                    className="themed-input flex-1 min-w-0 min-h-[36px] px-3 rounded-lg text-[12.5px] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="library-dark-btn min-h-[36px] px-3.5 rounded-lg text-[12px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
                {templateError && (
                  <p role="alert" className="text-[11px] text-[#A63A2B] dark:text-[#F2A391]">
                    {templateError}
                  </p>
                )}
              </form>
            )}

            {loadingBooks ? (
              <p className="text-[12.5px] text-[var(--ink-muted)] py-4 text-center">
                Loading community Books…
              </p>
            ) : sharedBooks.length === 0 ? (
              <p className="text-[12.5px] text-[var(--ink-muted)] py-3 text-center">
                No shared Books yet — click <strong className="text-[var(--ink-strong)]">Share Day</strong> to let others borrow your schedule.
              </p>
            ) : (
              <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
                {sharedBooks.map((book) => {
                  const isEditing = editingBookId === book.bookId;
                  const isAuthor = Boolean(myLibraryId && book.authorId === myLibraryId);
                  return (
                    <li key={book.bookId} className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editBookTitle}
                            onChange={(e) => setEditBookTitle(e.target.value)}
                            aria-label="Edit Book title"
                            className="themed-input w-full min-h-[34px] px-2.5 rounded-lg text-[12.5px] focus:outline-none"
                          />
                        ) : (
                          <>
                            <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#FAF4EA] truncate">
                              {book.title}
                            </p>
                            <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#969087] tabular-nums truncate">
                              {book.authorName} · {book.tasks.length} blocks · {book.borrowCount} borrows
                            </p>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isAuthor && isEditing && (
                          <>
                            <button
                              type="button"
                              disabled={bookBusyId === book.bookId}
                              aria-label="Save Book title"
                              onClick={() => void handleSaveBookEdit(book.bookId)}
                              className="w-8 h-8 rounded-lg bg-[#D6B97A]/20 text-[#D6B97A] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel edit"
                              onClick={() => setEditingBookId(null)}
                              className="w-8 h-8 rounded-lg text-[var(--ink-faint)] hover:text-[var(--ink-strong)] inline-flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                        {isAuthor && !isEditing && (
                          <>
                            <button
                              type="button"
                              aria-label={`Edit ${book.title}`}
                              onClick={() => {
                                setEditingBookId(book.bookId);
                                setEditBookTitle(book.title);
                              }}
                              className="w-8 h-8 rounded-lg text-[var(--ink-faint)] hover:text-[#D6B97A] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${book.title}`}
                              onClick={() => void handleDeleteBook(book.bookId)}
                              className="w-8 h-8 rounded-lg text-[var(--ink-faint)] hover:text-[#F08A77] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </>
                        )}
                        {!isEditing && (
                          <button
                            type="button"
                            disabled={bookBusyId === book.bookId}
                            onClick={() => void handleBorrowBook(book)}
                            className="library-blue-btn min-h-[34px] px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Borrow</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* User's Saved Local Routines (zero data loss) */}
            {savedRoutines.length > 0 && (
              <div className="pt-2.5 border-t border-[#8E6747]/14 dark:border-[#D9B568]/12 space-y-2">
                <p className="font-mono text-[10.5px] uppercase tracking-wider text-[#6E6050] dark:text-[#969087]">
                  Your Saved Routines ({savedRoutines.length})
                </p>
                <ul className="divide-y divide-[#8E6747]/10 dark:divide-white/8">
                  {savedRoutines.map((tpl) => {
                    const count = tpl.shelves.reduce((sum, s) => sum + s.tasks.length, 0);
                    const meta = getAccentMeta(tpl.accent);
                    const confirming = confirmDeleteId === tpl.id;
                    return (
                      <li
                        key={tpl.id}
                        className="py-2 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                          <div className="min-w-0">
                            <p className="text-[12.5px] font-semibold text-[#1C261F] dark:text-[#FAF4EA] truncate">
                              {tpl.name}
                            </p>
                            <p className="text-[10.5px] font-mono text-[#6E6050] dark:text-[#969087] tabular-nums">
                              {count} items · ~{formatDurationCompact(tpl.estimatedMinutes)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirming ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteCustomTemplate(tpl.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[30px] px-2 rounded-lg bg-[#A63A2B] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete routine ${tpl.name}`}
                              onClick={() => setConfirmDeleteId(tpl.id)}
                              className="w-7 h-7 rounded-lg text-[var(--ink-faint)] hover:text-[#F08A77] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              onTapSfx?.();
                              onApplyTemplate(tpl, defaultAnchor);
                            }}
                            className="library-blue-btn min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Load
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
