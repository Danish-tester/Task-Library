import { useEffect, useState, type FormEvent } from 'react';
import { FolderPlus, Pin, Plus, Trash2, X } from 'lucide-react';
import type {
  ShelfAccent,
  TaskPhase,
  TaskPriority,
  TaskRecurrence,
  TaskShelf,
} from '../types/assistant';
import {
  SHELF_ACCENT_OPTIONS,
  deriveTimeBlockFromStart,
  getAccentMeta,
  type ShelfStat,
  type TaskMetaOptions,
} from '../utils/schedule';
import { PINNED_ROUTINE_SHELF_ID } from '../utils/timetable';

interface QuickAddShelfSheetProps {
  shelves: TaskShelf[];
  perShelfStats: ShelfStat[];
  defaultMode?: 'primary' | 'secondary';
  defaultCreatingShelf?: boolean;
  defaultPhase?: TaskPhase;
  onAddPinnedGoal: (params: {
    title: string;
    time: string;
    durationMinutes: number;
    goalTag?: string;
    recurrence: TaskRecurrence;
    customWeekdays?: number[];
    phase: TaskPhase;
  }) => void;
  onAddTask: (
    title: string,
    time: string,
    shelfId: string,
    options?: TaskMetaOptions,
  ) => void;
  onCreateShelf: (name: string, timeWindow: string, accent: ShelfAccent) => void;
  onDeleteShelf: (shelfId: string) => void;
  onDone: () => void;
}

const WEEKDAY_LABELS = [
  { dow: 1, label: 'M' },
  { dow: 2, label: 'T' },
  { dow: 3, label: 'W' },
  { dow: 4, label: 'T' },
  { dow: 5, label: 'F' },
  { dow: 6, label: 'S' },
  { dow: 0, label: 'S' },
];

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom days' },
  { value: 'once', label: 'Once' },
];

const PHASE_OPTIONS: Array<{ value: TaskPhase; label: string }> = [
  { value: 'days_1_30', label: 'Days 1–30' },
  { value: 'days_31_60', label: 'Days 31–60' },
  { value: 'days_61_90', label: 'Days 61–90' },
];

const ESTIMATE_PRESETS = [15, 30, 45, 60, 90];

export function QuickAddShelfSheet({
  shelves,
  perShelfStats,
  defaultMode = 'primary',
  defaultCreatingShelf = false,
  defaultPhase = 'days_1_30',
  onAddPinnedGoal,
  onAddTask,
  onCreateShelf,
  onDeleteShelf,
  onDone,
}: QuickAddShelfSheetProps) {
  const secondaryShelves = shelves.filter(
    (s) => s.id !== PINNED_ROUTINE_SHELF_ID && !s.isSystemPinned,
  );

  const [mode, setMode] = useState<'primary' | 'secondary'>(defaultMode);
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('08:00');
  const [goalTag, setGoalTag] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [priority, setPriority] = useState<TaskPriority>('normal');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('daily');
  const [customWeekdays, setCustomWeekdays] = useState<number[]>([1, 3, 5]);
  const [phase, setPhase] = useState<TaskPhase>(defaultPhase);
  const [selectedShelfId, setSelectedShelfId] = useState<string>(
    () => secondaryShelves[0]?.id ?? '',
  );
  const [taskError, setTaskError] = useState('');

  const [isCreatingShelf, setIsCreatingShelf] = useState(defaultCreatingShelf);
  const [shelfName, setShelfName] = useState('');
  const [shelfTimeWindow, setShelfTimeWindow] = useState('');
  const [shelfAccent, setShelfAccent] = useState<ShelfAccent>('indigo');
  const [shelfError, setShelfError] = useState('');
  const [confirmDeleteShelfId, setConfirmDeleteShelfId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    setIsCreatingShelf(defaultCreatingShelf);
  }, [defaultCreatingShelf]);

  useEffect(() => {
    setPhase(defaultPhase);
  }, [defaultPhase]);

  useEffect(() => {
    if (secondaryShelves.length === 0) {
      if (selectedShelfId !== '') setSelectedShelfId('');
      return;
    }
    if (!secondaryShelves.some((shelf) => shelf.id === selectedShelfId)) {
      setSelectedShelfId(secondaryShelves[0].id);
    }
  }, [secondaryShelves, selectedShelfId]);

  const toggleCustomDay = (dow: number) => {
    setCustomWeekdays((prev) =>
      prev.includes(dow)
        ? prev.length > 1
          ? prev.filter((d) => d !== dow)
          : prev
        : [...prev, dow],
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setTaskError(
        mode === 'primary'
          ? 'Enter a goal title to pin on your Timetable'
          : 'Enter a task title',
      );
      return;
    }
    const startTime = time || '08:00';

    if (mode === 'primary') {
      onAddPinnedGoal({
        title: trimmed,
        time: startTime,
        durationMinutes: estimatedMinutes,
        goalTag: goalTag.trim() || undefined,
        recurrence,
        customWeekdays: recurrence === 'custom' ? customWeekdays : undefined,
        phase,
      });
    } else {
      if (!selectedShelfId) {
        setTaskError('Create a secondary shelf first');
        return;
      }
      onAddTask(trimmed, startTime, selectedShelfId, {
        estimatedMinutes,
        priority,
        recurrence: 'once',
        timeBlock: deriveTimeBlockFromStart(startTime, estimatedMinutes),
        phase,
        completedDates: [],
      });
    }

    setTitle('');
    setGoalTag('');
    setTaskError('');
    onDone();
  };

  const handleShelfSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = shelfName.trim();
    if (!trimmedName) {
      setShelfError('Enter a shelf name');
      return;
    }
    onCreateShelf(trimmedName, shelfTimeWindow, shelfAccent);
    setShelfName('');
    setShelfTimeWindow('');
    setShelfError('');
    setIsCreatingShelf(false);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Mode Toggle: Primary Goal (Timetable) vs Secondary Task (Shelf) */}
      <div
        role="tablist"
        aria-label="Choose Primary Timetable Goal or Secondary Shelf Task"
        className="grid grid-cols-2 p-1 rounded-2xl bg-[#F4EFE7] border border-[#BFAD85]/45"
      >
        <button
          type="button"
          role="tab"
          data-testid="quick-add-mode-primary"
          aria-selected={mode === 'primary'}
          onClick={() => {
            setMode('primary');
            setTaskError('');
          }}
          className={`min-h-[42px] rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            mode === 'primary'
              ? 'bg-[#3D2F25] text-[#FFF9F0]'
              : 'text-[#5E4A3A] hover:text-[#382519]'
          }`}
        >
          <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Primary Goal</span>
        </button>
        <button
          type="button"
          role="tab"
          data-testid="quick-add-mode-secondary"
          aria-selected={mode === 'secondary'}
          onClick={() => {
            setMode('secondary');
            setTaskError('');
          }}
          className={`min-h-[42px] rounded-xl text-[12.5px] font-semibold cursor-pointer transition-colors ${
            mode === 'secondary'
              ? 'bg-[#3D2F25] text-[#FFF9F0]'
              : 'text-[#5E4A3A] hover:text-[#382519]'
          }`}
        >
          Secondary Task
        </button>
      </div>

      {/* Add Form */}
      <section className="rounded-2xl bg-white/78 border border-white p-4 flex flex-col gap-3">
        <div>
          <h3 className="font-display text-[19px] font-semibold text-[#382519]">
            {mode === 'primary' ? 'Pin Primary Goal' : 'Add Secondary Task'}
          </h3>
          <p className="text-[11.5px] text-[#7D6552] mt-0.5">
            {mode === 'primary'
              ? 'Pins to your Timetable and auto-embeds onto Pinned Routine every day.'
              : 'One-off or supporting task on a custom shelf.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
          <div>
            <label htmlFor="sheet-add-title" className="sr-only">
              Title
            </label>
            <input
              id="sheet-add-title"
              data-testid="quick-add-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (taskError) setTaskError('');
              }}
              placeholder={
                mode === 'primary'
                  ? 'e.g. Deep math practice'
                  : 'e.g. Buy notebook refills'
              }
              className="w-full min-h-[44px] px-3.5 text-sm text-[#3D2F25] placeholder:text-[#8D735C] bg-white border border-[#A3B8C4]/50 rounded-xl focus:outline-none focus:border-[#3C7DA1]"
            />
            {taskError && (
              <p role="alert" className="text-xs text-[#A03B25] mt-1.5">
                {taskError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="sheet-add-time"
                className="block text-[11px] font-medium text-[#7D6552] mb-1"
              >
                Start Time
              </label>
              <input
                id="sheet-add-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] px-3 font-mono text-xs text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-xl"
              />
            </div>

            {mode === 'primary' ? (
              <div>
                <label
                  htmlFor="sheet-add-tag"
                  className="block text-[11px] font-medium text-[#7D6552] mb-1"
                >
                  Goal Tag (optional)
                </label>
                <input
                  id="sheet-add-tag"
                  type="text"
                  value={goalTag}
                  onChange={(e) => setGoalTag(e.target.value)}
                  placeholder="e.g. Core Skill"
                  className="w-full min-h-[44px] px-3 text-xs text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-xl"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="sheet-add-shelf"
                  className="block text-[11px] font-medium text-[#7D6552] mb-1"
                >
                  Shelf
                </label>
                <select
                  id="sheet-add-shelf"
                  value={selectedShelfId}
                  onChange={(e) => setSelectedShelfId(e.target.value)}
                  disabled={secondaryShelves.length === 0}
                  className="w-full min-h-[44px] px-3 text-xs font-medium text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-xl disabled:opacity-50"
                >
                  {secondaryShelves.length === 0 ? (
                    <option value="">Create a shelf below</option>
                  ) : (
                    secondaryShelves.map((shelf) => (
                      <option key={shelf.id} value={shelf.id}>
                        {shelf.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Duration */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#7D6552]">Duration</span>
              <span className="font-mono text-[#3C7DA1] tabular-nums">
                {deriveTimeBlockFromStart(time || '08:00', estimatedMinutes)}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ESTIMATE_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  aria-pressed={estimatedMinutes === mins}
                  onClick={() => setEstimatedMinutes(mins)}
                  className={`min-h-[38px] rounded-lg text-[11.5px] font-mono font-semibold tabular-nums cursor-pointer ${
                    estimatedMinutes === mins
                      ? 'library-blue-btn-active'
                      : 'bg-[#FAF6F0] border border-[#BFAD85]/40 text-[#4A3728]'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          {mode === 'primary' ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="sheet-add-recurrence"
                    className="block text-[11px] font-medium text-[#7D6552] mb-1"
                  >
                    Repeat
                  </label>
                  <select
                    id="sheet-add-recurrence"
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                    className="w-full min-h-[40px] px-2.5 text-xs font-medium text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-lg"
                  >
                    {RECURRENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-[11px] font-medium text-[#7D6552] mb-1">
                    90-Day Phase
                  </span>
                  <select
                    aria-label="Target 90-day phase"
                    value={phase}
                    onChange={(e) => setPhase(e.target.value as TaskPhase)}
                    className="w-full min-h-[40px] px-2.5 text-xs font-medium text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-lg"
                  >
                    {PHASE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {recurrence === 'custom' && (
                <div className="flex items-center justify-between gap-1">
                  {WEEKDAY_LABELS.map((day) => {
                    const active = customWeekdays.includes(day.dow);
                    return (
                      <button
                        key={day.dow}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleCustomDay(day.dow)}
                        className={`w-9 h-9 rounded-lg text-xs font-semibold cursor-pointer ${
                          active
                            ? 'library-blue-btn-active'
                            : 'bg-white border border-[#A3B8C4]/45 text-[#6A4E3A]'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#7D6552]">Priority:</span>
              <button
                type="button"
                onClick={() => setPriority('normal')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  priority === 'normal'
                    ? 'library-blue-btn-active'
                    : 'bg-white border border-[#A3B8C4]/45 text-[#4A3728]'
                }`}
              >
                Normal
              </button>
              <button
                type="button"
                onClick={() => setPriority('core')}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                  priority === 'core'
                    ? 'bg-[#3D2F25] text-[#FFF9F0]'
                    : 'bg-white border border-[#A3B8C4]/45 text-[#4A3728]'
                }`}
              >
                Important
              </button>
            </div>
          )}

          <button
            type="submit"
            data-testid="quick-add-submit-btn"
            disabled={mode === 'secondary' && secondaryShelves.length === 0}
            className="library-dark-btn w-full min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>
              {mode === 'primary'
                ? 'Pin to Timetable & Shelf'
                : 'Add to Secondary Shelf'}
            </span>
          </button>
        </form>
      </section>

      {/* Shelves Manager */}
      <section className="rounded-2xl bg-white/75 border border-white p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-[#4A3728]">Shelves</h3>
          <button
            type="button"
            onClick={() => {
              setIsCreatingShelf((prev) => !prev);
              setShelfError('');
            }}
            aria-expanded={isCreatingShelf}
            className="library-blue-btn min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isCreatingShelf ? (
              <>
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Close</span>
              </>
            ) : (
              <>
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>New Shelf</span>
              </>
            )}
          </button>
        </div>

        {isCreatingShelf && (
          <form
            onSubmit={handleShelfSubmit}
            noValidate
            className="rounded-xl bg-[#F4EFE7] border border-[#BFAD85]/45 p-3 flex flex-col gap-2.5"
          >
            <input
              id="sheet-new-shelf-name"
              type="text"
              value={shelfName}
              onChange={(e) => {
                setShelfName(e.target.value);
                if (shelfError) setShelfError('');
              }}
              placeholder="Shelf name (e.g. Errands)"
              className="w-full min-h-[42px] px-3 text-sm text-[#3D2F25] bg-white border border-[#A3B8C4]/50 rounded-xl"
            />
            {shelfError && (
              <p role="alert" className="text-xs text-[#A03B25]">
                {shelfError}
              </p>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#7D6552]">Accent</span>
              <div className="flex items-center gap-1.5">
                {SHELF_ACCENT_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-label={`Select ${option.label} accent`}
                    onClick={() => setShelfAccent(option.value)}
                    className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                      shelfAccent === option.value
                        ? 'ring-2 ring-offset-1 ring-[#3D2F25]'
                        : 'opacity-75'
                    }`}
                  >
                    <span className={`w-4 h-4 rounded-full ${option.dotClass}`} />
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="library-dark-btn min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer"
            >
              Create Shelf
            </button>
          </form>
        )}

        <div className="flex flex-col gap-2">
          {perShelfStats.map(({ shelf, remaining, total }) => {
            const meta = getAccentMeta(shelf.accent);
            const isSystem = shelf.id === PINNED_ROUTINE_SHELF_ID || shelf.isSystemPinned;
            const confirming = confirmDeleteShelfId === shelf.id;
            return (
              <div
                key={shelf.id}
                className="rounded-xl bg-[#F4EFE7]/85 border border-[#BFAD85]/35 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
                  <div className="min-w-0">
                    <p className="font-display text-[15px] font-semibold text-[#3D2F25] truncate inline-flex items-center gap-1">
                      {isSystem && <Pin className="w-3 h-3 text-[#6A4E3A] shrink-0" />}
                      <span>{shelf.name}</span>
                    </p>
                    <p className="text-[11px] text-[#7D6552] tabular-nums">
                      {isSystem
                        ? `Auto-synced from Timetable · ${remaining} open`
                        : `${remaining} open · ${total} total`}
                    </p>
                  </div>
                </div>

                {!isSystem &&
                  (confirming ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteShelf(shelf.id);
                          setConfirmDeleteShelfId(null);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#C4553E] text-white text-xs font-semibold cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteShelfId(null)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-white border border-[#BFAD85]/45 text-[#4A3728] text-xs font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteShelfId(shelf.id)}
                      aria-label={`Delete shelf ${shelf.name}`}
                      className="w-9 h-9 rounded-lg text-[#7D6552] hover:text-[#A03B25] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
