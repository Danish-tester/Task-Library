import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { PlanBlueprint, TaskItem, WorkSchedule } from '../types/assistant';
import { formatTime12h, getAccentMeta, isValidTime24 } from '../utils/schedule';
import {
  findNextAvailableGapStart,
  hasTimeConflict,
  nudgeTime24,
} from '../utils/planner';
import { OverlaySheet } from './OverlaySheet';

interface BlueprintPreviewSheetProps {
  blueprint: PlanBlueprint | null;
  existingTasks: TaskItem[];
  now: Date;
  workSchedule?: WorkSchedule | null;
  onClose: () => void;
  onChangeBlueprint: (next: PlanBlueprint) => void;
  onEmbed: (blueprint: PlanBlueprint) => void;
  onSpeakSummary?: (text: string) => void;
}

export function BlueprintPreviewSheet({
  blueprint,
  existingTasks,
  now,
  workSchedule,
  onClose,
  onChangeBlueprint,
  onEmbed,
  onSpeakSummary,
}: BlueprintPreviewSheetProps) {
  const counts = useMemo(() => {
    if (!blueprint) return { selectedTasks: 0, totalTasks: 0 };
    let selectedTasks = 0;
    let totalTasks = 0;
    for (const shelf of blueprint.shelves) {
      totalTasks += shelf.tasks.length;
      selectedTasks += shelf.tasks.filter((t) => t.selected).length;
    }
    return { selectedTasks, totalTasks };
  }, [blueprint]);

  if (!blueprint) {
    return null;
  }

  const allSelected = counts.totalTasks > 0 && counts.selectedTasks === counts.totalTasks;

  const handleToggleAll = () => {
    const nextSelected = !allSelected;
    onChangeBlueprint({
      ...blueprint,
      shelves: blueprint.shelves.map((shelf) => ({
        ...shelf,
        selected: nextSelected,
        tasks: shelf.tasks.map((task) => ({ ...task, selected: nextSelected })),
      })),
    });
  };

  const handleToggleShelf = (shelfId: string) => {
    onChangeBlueprint({
      ...blueprint,
      shelves: blueprint.shelves.map((shelf) => {
        if (shelf.id !== shelfId) return shelf;
        const nextSelected = !shelf.tasks.every((t) => t.selected);
        return {
          ...shelf,
          selected: nextSelected,
          tasks: shelf.tasks.map((t) => ({ ...t, selected: nextSelected })),
        };
      }),
    });
  };

  const handleToggleTask = (shelfId: string, taskId: string) => {
    onChangeBlueprint({
      ...blueprint,
      shelves: blueprint.shelves.map((shelf) => {
        if (shelf.id !== shelfId) return shelf;
        const tasks = shelf.tasks.map((t) =>
          t.id === taskId ? { ...t, selected: !t.selected } : t,
        );
        return {
          ...shelf,
          selected: tasks.some((t) => t.selected),
          tasks,
        };
      }),
    });
  };

  const handleUpdateTaskTime = (shelfId: string, taskId: string, time: string) => {
    if (!isValidTime24(time)) return;
    onChangeBlueprint({
      ...blueprint,
      shelves: blueprint.shelves.map((shelf) => {
        if (shelf.id !== shelfId) return shelf;
        return {
          ...shelf,
          tasks: shelf.tasks.map((t) => (t.id === taskId ? { ...t, time } : t)),
        };
      }),
    });
  };

  const handleTogglePlacement = (shelfId: string, taskId: string) => {
    onChangeBlueprint({
      ...blueprint,
      shelves: blueprint.shelves.map((shelf) => {
        if (shelf.id !== shelfId) return shelf;
        return {
          ...shelf,
          tasks: shelf.tasks.map((t) => {
            if (t.id !== taskId) return t;
            const current =
              t.placement ??
              (t.priority === 'core' && t.recurrence !== 'once' ? 'primary' : 'secondary');
            return {
              ...t,
              placement: current === 'primary' ? 'secondary' : 'primary',
            };
          }),
        };
      }),
    });
  };

  const handlePlaceNextGap = (shelfId: string, taskId: string, excludeTaskId?: string) => {
    const filteredExisting = existingTasks.filter((t) => t.id !== excludeTaskId);
    const otherBlueprintTasks: TaskItem[] = blueprint.shelves.flatMap((s) =>
      s.tasks
        .filter((t) => t.id !== taskId && t.selected)
        .map((t) => ({
          id: t.id,
          title: t.title,
          time: t.time,
          shelfId: s.id,
          completed: false,
        })),
    );
    const nextSlot = findNextAvailableGapStart(
      [...filteredExisting, ...otherBlueprintTasks],
      now,
      30,
      workSchedule,
    );
    handleUpdateTaskTime(shelfId, taskId, nextSlot);
  };

  const sourceLabel =
    blueprint.source === 'conflict_fix'
      ? 'Smart Fix Preview'
      : blueprint.source === 'template'
        ? 'Routine Template'
        : blueprint.source === 'gap_fill'
          ? 'Open Slot Placement'
          : 'Goal Breakdown';

  return (
    <OverlaySheet
      open={Boolean(blueprint)}
      title={blueprint.title}
      subtitle={`${sourceLabel}${blueprint.horizon ? ` · ${blueprint.horizon}` : ''}`}
      widthClass="sm:max-w-[560px]"
      onClose={onClose}
      headerActions={
        onSpeakSummary ? (
          <button
            type="button"
            onClick={() => onSpeakSummary(blueprint.summary)}
            aria-label="Read plan summary aloud"
            title="Read summary aloud"
            className="w-10 h-10 rounded-xl library-blue-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : undefined
      }
      footer={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="library-blue-btn min-h-[46px] px-4 rounded-xl text-[13.5px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="blueprint-embed-btn"
            disabled={counts.selectedTasks === 0}
            onClick={() => onEmbed(blueprint)}
            className="library-dark-btn flex-1 min-h-[46px] rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer whitespace-nowrap"
          >
            <Check className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
            <span>
              Embed Selected ({counts.selectedTasks})
            </span>
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4" data-testid="blueprint-preview-sheet">
        {/* Clean Overview Block */}
        <div className="rounded-2xl bg-[#FFFDF8] dark:bg-[#221B15] border border-[#8E6747]/18 dark:border-[#D9B568]/18 p-3.5 flex flex-col gap-2">
          <p className="text-[13px] leading-relaxed text-[#3E3328] dark:text-[#DDD2C1]">
            {blueprint.summary}
          </p>

          {blueprint.phases && blueprint.phases.length > 0 && (
            <p className="text-[11.5px] font-mono text-[#1D4A2E] dark:text-[#D9B568]">
              {blueprint.phases.map((p) => `${p.name} (${p.weekRange})`).join(' · ')}
            </p>
          )}

          {blueprint.overpackedWarning && (
            <p
              role="alert"
              className="text-[12px] font-medium text-[#A63A2B] dark:text-[#F09A89] bg-[#FFF5F2] dark:bg-[#3A1E1A] border border-[#C4553E]/28 dark:border-[#E07A67]/35 rounded-lg px-2.5 py-2 flex items-start gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{blueprint.overpackedWarning}</span>
            </p>
          )}

          {blueprint.offlineFallback && (
            <p className="text-[11.5px] text-[#6C5E4E] dark:text-[#B0A28E] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#4FA975] shrink-0" aria-hidden="true" />
              Built locally for instant editing — customize any task or time below.
            </p>
          )}
        </div>

        {/* Select all row */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold text-[#5C5044] dark:text-[#C2B49F] tabular-nums">
            {counts.selectedTasks} of {counts.totalTasks} selected
          </span>
          <button
            type="button"
            data-testid="blueprint-toggle-all-btn"
            onClick={handleToggleAll}
            className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/20 text-[12px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] hover:bg-[#FAF4E8] dark:hover:bg-[#2E241C] cursor-pointer whitespace-nowrap transition-colors"
          >
            {allSelected ? 'Clear all' : 'Select all'}
          </button>
        </div>

        {/* Shelves & Tasks Checklist */}
        <div className="flex flex-col gap-3">
          {blueprint.shelves.map((shelf) => {
            const accentMeta = getAccentMeta(shelf.accent);
            const shelfAllSelected =
              shelf.tasks.length > 0 && shelf.tasks.every((t) => t.selected);
            const actionLabel =
              shelf.action === 'create'
                ? 'New shelf'
                : shelf.action === 'merge'
                  ? 'Adds to shelf'
                  : 'Reschedule';

            return (
              <div
                key={shelf.id}
                className="rounded-2xl bg-[#FFFDF8] dark:bg-[#221B15] border border-[#8E6747]/22 dark:border-[#D9B568]/20 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => handleToggleShelf(shelf.id)}
                  className="w-full min-h-[46px] px-3.5 py-2 bg-gradient-to-b from-[#F5E9CA]/75 to-[#ECE0C4]/58 dark:from-[#2C2117] dark:to-[#221911] border-b border-[#8E6747]/16 dark:border-[#D9B568]/18 flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 rounded-md inline-flex items-center justify-center shrink-0 border ${
                        shelfAllSelected
                          ? 'bg-[#1D4A2E] border-[#153922] text-white dark:bg-[#D9B568] dark:border-[#E5C67E] dark:text-[#17110A]'
                          : 'bg-white dark:bg-[#17130F] border-[#8E6747]/45 dark:border-[#D9B568]/32'
                      }`}
                    >
                      {shelfAllSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${accentMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="font-display text-[18px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {shelf.title}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-[#5C5044] dark:text-[#D9B568] whitespace-nowrap shrink-0">
                    {actionLabel}
                  </span>
                </button>

                <div className="divide-y divide-[#8E6747]/12 dark:divide-[#D9B568]/12">
                  {shelf.tasks.map((task) => {
                    const conflict = task.selected
                      ? hasTimeConflict(task.time, existingTasks, task.existingTaskId)
                      : null;
                    const resolvedPlacement =
                      task.placement ??
                      (task.priority === 'core' && task.recurrence !== 'once'
                        ? 'primary'
                        : 'secondary');

                    return (
                      <div
                        key={task.id}
                        className={`px-3.5 py-3 flex flex-col gap-2 transition-opacity ${
                          task.selected ? 'opacity-100' : 'opacity-55'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            data-testid={`bp-task-toggle-${task.id}`}
                            aria-label={`${task.selected ? 'Deselect' : 'Select'} ${task.title}`}
                            aria-pressed={task.selected}
                            onClick={() => handleToggleTask(shelf.id, task.id)}
                            className="w-8 h-8 -m-1 inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 rounded-md inline-flex items-center justify-center border transition-colors ${
                                task.selected
                                  ? 'bg-[#1D4A2E] border-[#153922] text-white dark:bg-[#4FA975] dark:border-[#6BC590] dark:text-[#0D1610]'
                                  : 'bg-white dark:bg-[#17130F] border-[#8E6747]/40 dark:border-[#D9B568]/30'
                              }`}
                            >
                              {task.selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-snug">
                                {task.title}
                              </p>
                              {task.action === 'create' && (
                                <button
                                  type="button"
                                  data-testid={`bp-placement-${task.id}`}
                                  onClick={() => handleTogglePlacement(shelf.id, task.id)}
                                  className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-md border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                                    resolvedPlacement === 'primary'
                                      ? 'bg-[#1D4A2E] border-[#153922] text-[#FAF6EE] dark:bg-[#D9B568] dark:border-[#E5C67E] dark:text-[#17110A]'
                                      : 'bg-[#E5EFE8] border-[#1D4A2E]/25 text-[#193E27] dark:bg-[#4FA975]/18 dark:border-[#4FA975]/38 dark:text-[#BCE7CC]'
                                  }`}
                                >
                                  {resolvedPlacement === 'primary' ? 'Primary' : 'Secondary'}
                                </button>
                              )}
                            </div>

                            <p className="text-[11px] font-mono text-[#6C5E4E] dark:text-[#B0A28E] mt-0.5 tabular-nums">
                              {[
                                task.badge,
                                task.estimatedMinutes ? `${task.estimatedMinutes}m` : null,
                                task.recurrence,
                                task.phase === 'days_31_60'
                                  ? 'Days 31–60'
                                  : task.phase === 'days_61_90'
                                    ? 'Days 61–90'
                                    : task.phase === 'days_1_30'
                                      ? 'Days 1–30'
                                      : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>

                            {task.originalTime && task.originalTime !== task.time && (
                              <p className="text-[11.5px] text-[#6C5E4E] dark:text-[#B0A28E] mt-0.5 inline-flex items-center gap-1 font-mono tabular-nums">
                                <span className="line-through">
                                  {formatTime12h(task.originalTime)}
                                </span>
                                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                                <span className="font-semibold text-[#1D4A2E] dark:text-[#4FA975]">
                                  {formatTime12h(task.time)}
                                </span>
                              </p>
                            )}

                            {task.note && (
                              <p className="text-[11.5px] text-[#5C5044] dark:text-[#C2B49F] mt-0.5">{task.note}</p>
                            )}

                            {conflict && (
                              <p className="text-[11px] font-medium text-[#A63A2B] dark:text-[#F09A89] mt-1 inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                Close to &ldquo;{conflict.title}&rdquo; ({formatTime12h(conflict.time)})
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pl-7 flex-wrap">
                          <label className="inline-flex items-center bg-[#FAF6F0] dark:bg-[#17130F] border border-[#BFAD85]/55 dark:border-[#D9B568]/24 rounded-lg px-2.5 min-h-[36px]">
                            <input
                              type="time"
                              value={task.time}
                              aria-label={`Time for ${task.title}`}
                              onChange={(e) =>
                                handleUpdateTaskTime(shelf.id, task.id, e.target.value)
                              }
                              className="bg-transparent font-mono text-[12px] font-semibold tabular-nums text-[#1C261F] dark:text-[#F4ECE0] focus:outline-none"
                            />
                          </label>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move ${task.title} 15 minutes earlier`}
                              onClick={() =>
                                handleUpdateTaskTime(
                                  shelf.id,
                                  task.id,
                                  nudgeTime24(task.time, -15),
                                )
                              }
                              className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#17130F] border border-[#BFAD85]/45 dark:border-[#D9B568]/20 text-[11px] font-semibold text-[#3E3328] dark:text-[#DDD2C1] inline-flex items-center gap-0.5 cursor-pointer hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]"
                            >
                              <Minus className="w-3 h-3" aria-hidden="true" />
                              15m
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${task.title} 15 minutes later`}
                              onClick={() =>
                                handleUpdateTaskTime(
                                  shelf.id,
                                  task.id,
                                  nudgeTime24(task.time, 15),
                                )
                              }
                              className="min-h-[34px] px-2 rounded-lg bg-white dark:bg-[#17130F] border border-[#BFAD85]/45 dark:border-[#D9B568]/20 text-[11px] font-semibold text-[#3E3328] dark:text-[#DDD2C1] inline-flex items-center gap-0.5 cursor-pointer hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]"
                            >
                              <Plus className="w-3 h-3" aria-hidden="true" />
                              15m
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handlePlaceNextGap(shelf.id, task.id, task.existingTaskId)
                              }
                              className="min-h-[34px] px-2.5 rounded-lg library-blue-btn text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Next gap
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </OverlaySheet>
  );
}
