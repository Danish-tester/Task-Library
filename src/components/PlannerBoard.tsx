import { type FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Layers,
  Trash2,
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
  BUILT_IN_TEMPLATES,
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
}: PlannerBoardProps) {
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [healthOpen, setHealthOpen] = useState(true);
  const [selectedPointLabel, setSelectedPointLabel] = useState<string | null>(null);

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
  const allTemplates = useMemo(
    () => [...customTemplates, ...BUILT_IN_TEMPLATES],
    [customTemplates],
  );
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

  return (
    <div data-testid="planner-board" className="flex flex-col gap-5">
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
      />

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

        {/* Right: Saved Routine Templates */}
        <div className="themed-card rounded-2xl overflow-hidden flex flex-col">
          <header className="px-4 sm:px-5 py-3 bg-[#F6EFE2]/82 dark:bg-[#14181F] border-b border-[#8E6747]/14 dark:border-white/10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                Saved Routines
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                onTapSfx?.();
                setIsSavingTemplate((prev) => !prev);
                setTemplateError(null);
              }}
              className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#1E222A] border border-[#BFAD85]/50 dark:border-white/12 text-[11.5px] font-semibold text-[#1C261F] dark:text-[#F0E6D8] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#FAF4E8] dark:hover:bg-[#262B35] transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
              <span>Save Today</span>
            </button>
          </header>

          <div className="p-4 sm:px-5 flex-1 flex flex-col gap-3">
            {isSavingTemplate && (
              <form
                onSubmit={handleSaveTemplateSubmit}
                className="rounded-xl bg-[#F4EFE4] dark:bg-[#13171D] border border-[#BFAD85]/45 dark:border-white/10 p-2.5 flex flex-col gap-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={templateName}
                    onChange={(e) => {
                      setTemplateName(e.target.value);
                      if (templateError) setTemplateError(null);
                    }}
                    placeholder="Template name (e.g. Exam Day)"
                    aria-label="Template name"
                    className="themed-input flex-1 min-w-0 min-h-[38px] px-3 rounded-lg text-[12.5px] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="library-dark-btn min-h-[38px] px-3.5 rounded-lg text-[12px] font-semibold cursor-pointer whitespace-nowrap"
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

            <ul className="divide-y divide-[#8E6747]/12 dark:divide-white/8">
              {allTemplates.map((tpl) => {
                const count = tpl.shelves.reduce((sum, s) => sum + s.tasks.length, 0);
                const meta = getAccentMeta(tpl.accent);
                const confirming = confirmDeleteId === tpl.id;
                return (
                  <li
                    key={tpl.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                          {tpl.name}
                        </p>
                        <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82] tabular-nums">
                          {count} items · ~{formatDurationCompact(tpl.estimatedMinutes)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!tpl.builtIn &&
                        (confirming ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteCustomTemplate(tpl.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[32px] px-2.5 rounded-lg bg-[#A63A2B] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete template ${tpl.name}`}
                            onClick={() => setConfirmDeleteId(tpl.id)}
                            className="w-8 h-8 rounded-lg text-[#7E6C59] dark:text-[#9A8F82] hover:text-[#A63A2B] dark:hover:text-[#F2A391] hover:bg-[#FFF5F2] dark:hover:bg-[#3A1E19] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => {
                          onTapSfx?.();
                          onApplyTemplate(tpl, defaultAnchor);
                        }}
                        className="library-blue-btn min-h-[34px] px-3 rounded-lg text-[11.5px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Preview
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
