import { type FormEvent, useEffect, useRef, useState } from 'react';
import type {
  ShelfAccent,
  TaskPhase,
  TaskRecurrence,
  TaskShelf,
} from '../types/assistant';
import {
  SHELF_ACCENT_OPTIONS,
  formatTime12h,
  isValidTime24,
  type TaskMetaOptions,
} from '../utils/schedule';
import { parseQuickAddText } from '../utils/quickAddParser';
import { PINNED_ROUTINE_SHELF_ID } from '../utils/timetable';
import { OverlaySheet } from './OverlaySheet';
import { SaturnAvatar } from './SaturnAvatar';

export type QuickAddTab = 'primary' | 'secondary' | 'shelf';

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90];

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom days' },
  { value: 'once', label: 'One-time' },
];

const WEEKDAY_BUTTONS = [
  { dow: 1, label: 'M' },
  { dow: 2, label: 'T' },
  { dow: 3, label: 'W' },
  { dow: 4, label: 'T' },
  { dow: 5, label: 'F' },
  { dow: 6, label: 'S' },
  { dow: 0, label: 'S' },
];

const PHASE_OPTIONS: Array<{ value: TaskPhase; label: string }> = [
  { value: 'days_1_30', label: 'Days 1–30' },
  { value: 'days_31_60', label: 'Days 31–60' },
  { value: 'days_61_90', label: 'Days 61–90' },
];

interface QuickAddDrawerProps {
  open: boolean;
  shelves: TaskShelf[];
  defaultTab: QuickAddTab;
  defaultShelfId?: string | null;
  defaultPhase?: TaskPhase;
  onClose: () => void;
  onAddPinnedGoal: (input: {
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
    meta?: TaskMetaOptions,
  ) => void;
  onCreateShelf: (
    name: string,
    timeWindow: string,
    accent: ShelfAccent,
  ) => string | null;
  liteEffects?: boolean;
}

export function QuickAddDrawer({
  open,
  shelves,
  defaultTab,
  defaultShelfId,
  defaultPhase = 'days_1_30',
  onClose,
  onAddPinnedGoal,
  onAddTask,
  onCreateShelf,
  liteEffects = false,
}: QuickAddDrawerProps) {
  const userShelves = shelves.filter(
    (s) => s.id !== PINNED_ROUTINE_SHELF_ID && !s.isSystemPinned,
  );

  const [tab, setTab] = useState<QuickAddTab>(defaultTab);

  // Task / Goal fields
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');
  const [duration, setDuration] = useState(45);
  const [tag, setTag] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('daily');
  const [customDays, setCustomDays] = useState<number[]>([1, 3, 5]);
  const [phase, setPhase] = useState<TaskPhase>(defaultPhase);
  const [shelfId, setShelfId] = useState(
    () => defaultShelfId || userShelves[0]?.id || '',
  );
  const [notes, setNotes] = useState('');

  // Shelf fields
  const [shelfName, setShelfName] = useState('');
  const [shelfWindow, setShelfWindow] = useState('');
  const [shelfAccent, setShelfAccent] = useState<ShelfAccent>('indigo');

  const [error, setError] = useState('');
  const submitLockRef = useRef(false);

  const isDirty = Boolean(
    title.trim() || tag.trim() || notes.trim() || shelfName.trim() || shelfWindow.trim(),
  );

  useEffect(() => {
    if (!open) return;
    submitLockRef.current = false;
    setTab(defaultTab);
    setPhase(defaultPhase);
    setTitle('');
    setTag('');
    setNotes('');
    setShelfName('');
    setShelfWindow('');
    setError('');
    setRecurrence(defaultTab === 'primary' ? 'daily' : 'once');
    setDuration(defaultTab === 'primary' ? 45 : 30);
    setShelfId(
      defaultShelfId && userShelves.some((s) => s.id === defaultShelfId)
        ? defaultShelfId
        : userShelves[0]?.id ?? '',
    );
  }, [open, defaultTab, defaultShelfId, defaultPhase]); // eslint-disable-line react-hooks/exhaustive-deps

  const formId = `quick-add-form-${tab}`;
  const submitLabel =
    tab === 'primary'
      ? 'Pin to Timetable'
      : tab === 'secondary'
        ? 'Add to Shelf'
        : 'Create Shelf';

  const toggleCustomDay = (dow: number) => {
    setCustomDays((prev) =>
      prev.includes(dow)
        ? prev.length > 1
          ? prev.filter((d) => d !== dow)
          : prev
        : [...prev, dow],
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setError('');

    if (tab === 'shelf') {
      const cleaned = shelfName.trim();
      if (!cleaned) {
        setError('Give your new shelf a name.');
        return;
      }
      const createdId = onCreateShelf(
        cleaned.slice(0, 48),
        shelfWindow.trim().slice(0, 40) || 'Flexible',
        shelfAccent,
      );
      if (!createdId) {
        setError('A shelf with that name already exists.');
        return;
      }
      submitLockRef.current = true;
      onClose();
      return;
    }

    const cleanedTitle = title.trim();
    if (!cleanedTitle) {
      setError(tab === 'primary' ? 'Enter a goal title.' : 'Enter a task title.');
      return;
    }
    if (!isValidTime24(time)) {
      setError('Choose a valid time.');
      return;
    }

    if (tab === 'primary') {
      submitLockRef.current = true;
      onAddPinnedGoal({
        title: cleanedTitle.slice(0, 96),
        time,
        durationMinutes: duration,
        goalTag: tag.trim() || undefined,
        recurrence,
        customWeekdays: recurrence === 'custom' ? customDays : undefined,
        phase,
      });
      onClose();
      return;
    }

    const targetShelfId = shelfId || userShelves[0]?.id;
    if (!targetShelfId) {
      setError('Create a personal shelf first.');
      return;
    }
    submitLockRef.current = true;
    onAddTask(cleanedTitle.slice(0, 96), time, targetShelfId, {
      estimatedMinutes: duration,
      recurrence,
      customWeekdays: recurrence === 'custom' ? customDays : undefined,
      phase,
      priority: 'normal',
      notes: notes.trim().slice(0, 240) || undefined,
    });
    onClose();
  };

  return (
    <OverlaySheet
      open={open}
      title="Quick Add"
      subtitle="Pin a goal, add a book to a shelf, or create a shelf"
      isDirty={isDirty}
      onClose={onClose}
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
            type="submit"
            form={formId}
            data-testid="quick-add-submit-btn"
            className="library-dark-btn flex-1 min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer whitespace-nowrap"
          >
            {submitLabel}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4" data-testid="quick-add-drawer">
        {!liteEffects && (title.trim().length > 0 || shelfName.trim().length > 0) && (
          <div
            className="flex items-center justify-end gap-2 -mb-2 pr-1 saturn-peek-anim pointer-events-none"
            aria-hidden="true"
          >
            <span className="text-[11px] italic text-[#6E6050] dark:text-[#C8BCAE]">
              Saturn is peeking...
            </span>
            <SaturnAvatar size="xs" state="idle" ambientGlow={false} moment="peek" liteEffects={liteEffects} />
          </div>
        )}
        {/* Clean 3-Tab Switcher (No bloated shelf-management list below!) */}
        <div
          role="tablist"
          aria-label="What would you like to add?"
          className="grid grid-cols-3 p-1 rounded-xl bg-[#EFE6D6] dark:bg-[#14110E] border border-[#BFAD85]/45 dark:border-[#D9B568]/18"
        >
          {(
            [
              { id: 'primary', label: 'Primary Goal' },
              { id: 'secondary', label: 'Shelf Task' },
              { id: 'shelf', label: 'New Shelf' },
            ] as Array<{ id: QuickAddTab; label: string }>
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                data-testid={`quick-add-tab-${item.id}`}
                aria-selected={active}
                onClick={() => {
                  setTab(item.id);
                  setError('');
                  if (item.id === 'primary') {
                    setRecurrence('daily');
                    setDuration(45);
                  } else if (item.id === 'secondary') {
                    setRecurrence('once');
                    setDuration(30);
                  }
                }}
                className={`min-h-[38px] px-2 rounded-lg text-[12px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                    : 'text-[#5C5044] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {tab === 'shelf' ? (
            <>
              <div>
                <label
                  htmlFor="qa-shelf-name"
                  className="catalog-kicker block mb-1.5"
                >
                  Shelf Name
                </label>
                <input
                  id="qa-shelf-name"
                  data-testid="qa-shelf-name-input"
                  type="text"
                  maxLength={48}
                  value={shelfName}
                  onChange={(e) => {
                    setShelfName(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Study, Health, Personal Projects"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px]"
                />
              </div>

              <div>
                <label
                  htmlFor="qa-shelf-window"
                  className="catalog-kicker block mb-1.5"
                >
                  Time Window <span className="font-normal normal-case tracking-normal text-[#8C7D6B] dark:text-[#8C7F6D]">(optional)</span>
                </label>
                <input
                  id="qa-shelf-window"
                  type="text"
                  maxLength={40}
                  value={shelfWindow}
                  onChange={(e) => setShelfWindow(e.target.value)}
                  placeholder="e.g. Afternoon · 01:00–05:00 PM"
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
                />
              </div>

              <div>
                <span className="catalog-kicker block mb-2">
                  Spine Accent Color
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {SHELF_ACCENT_OPTIONS.map((opt) => {
                    const selected = shelfAccent === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setShelfAccent(opt.value)}
                        className={`min-h-[42px] px-3 rounded-xl border inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#E5EFE8] dark:bg-[#4FA975]/20 border-[#1D4A2E] dark:border-[#4FA975] text-[#193E27] dark:text-[#D5F0DF]'
                            : 'bg-white dark:bg-[#221B15] border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full shrink-0 ${opt.dotClass}`} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <p className="text-[12.5px] text-[#5C5044] dark:text-[#B0A28E] leading-snug">
                {tab === 'primary'
                  ? 'Appears on your Timetable matrix and syncs automatically to your Pinned Routine shelf every morning.'
                  : 'Placed directly on your chosen shelf as a flexible book.'}
              </p>

              <div>
                <label
                  htmlFor="qa-title"
                  className="catalog-kicker block mb-1.5"
                >
                  {tab === 'primary' ? 'Goal Title' : 'Task Title'}
                </label>
                <input
                  id="qa-title"
                  data-testid="qa-title-input"
                  type="text"
                  maxLength={96}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder={
                    tab === 'primary'
                      ? 'e.g. Read 20 pages daily 7am 30m'
                      : 'e.g. Revise maths tomorrow 7pm 45m'
                  }
                  className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px]"
                />
                {(() => {
                  const preview = parseQuickAddText(title);
                  if (preview.matchedTokens.length === 0) return null;
                  const summaryParts: string[] = [preview.title];
                  if (preview.dayHint) summaryParts.push(preview.dayHint);
                  if (preview.time24) summaryParts.push(formatTime12h(preview.time24));
                  if (preview.durationMinutes) summaryParts.push(`${preview.durationMinutes}m`);
                  if (preview.recurrence) summaryParts.push(preview.recurrence);
                  return (
                    <div
                      data-testid="quick-add-nl-preview"
                      className="mt-2 rounded-xl bg-[#EFE8DA]/80 dark:bg-[#1E222A] border border-[#1D4A2E]/20 dark:border-[#D9B568]/25 px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                    >
                      <span className="text-[#3E3328] dark:text-[#E8DFD2] truncate">
                        Preview: <span className="font-semibold">{summaryParts.join(' · ')}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setTitle(preview.title);
                          if (preview.time24) setTime(preview.time24);
                          if (preview.durationMinutes) setDuration(preview.durationMinutes);
                          if (preview.recurrence) setRecurrence(preview.recurrence);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="qa-time"
                    className="catalog-kicker block mb-1.5"
                  >
                    Start Time
                  </label>
                  <input
                    id="qa-time"
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="themed-input w-full min-h-[44px] px-3 rounded-xl font-mono text-[13.5px]"
                  />
                </div>

                {tab === 'primary' ? (
                  <div>
                    <label
                      htmlFor="qa-tag"
                      className="catalog-kicker block mb-1.5"
                    >
                      Short Tag
                    </label>
                    <input
                      id="qa-tag"
                      type="text"
                      value={tag}
                      onChange={(e) => setTag(e.target.value)}
                      placeholder="e.g. Core Skill"
                      className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="qa-shelf"
                      className="catalog-kicker block mb-1.5"
                    >
                      Shelf
                    </label>
                    <select
                      id="qa-shelf"
                      value={shelfId}
                      onChange={(e) => setShelfId(e.target.value)}
                      className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                    >
                      {userShelves.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <span className="catalog-kicker block mb-1.5">
                  Duration
                </span>
                <div className="grid grid-cols-6 gap-1.5">
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      aria-pressed={duration === mins}
                      onClick={() => setDuration(mins)}
                      className={`min-h-[40px] rounded-xl font-mono text-[12px] font-semibold tabular-nums cursor-pointer transition-colors ${
                        duration === mins
                          ? 'library-blue-btn-active'
                          : 'bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="qa-recurrence"
                    className="catalog-kicker block mb-1.5"
                  >
                    Repeat
                  </label>
                  <select
                    id="qa-recurrence"
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                    className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                  >
                    {RECURRENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {tab === 'primary' && (
                  <div>
                    <label
                      htmlFor="qa-phase"
                      className="catalog-kicker block mb-1.5"
                    >
                      90-Day Phase
                    </label>
                    <select
                      id="qa-phase"
                      value={phase}
                      onChange={(e) => setPhase(e.target.value as TaskPhase)}
                      className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
                    >
                      {PHASE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {tab === 'primary' && recurrence === 'custom' && (
                <div className="flex items-center gap-1.5">
                  {WEEKDAY_BUTTONS.map((day) => {
                    const active = customDays.includes(day.dow);
                    return (
                      <button
                        key={day.dow}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleCustomDay(day.dow)}
                        className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'library-blue-btn-active'
                            : 'bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#5C5044] dark:text-[#C2B49F]'
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {tab === 'secondary' && (
                <div>
                  <label
                    htmlFor="qa-notes"
                    className="catalog-kicker block mb-1.5"
                  >
                    Notes <span className="font-normal normal-case tracking-normal text-[#8C7D6B] dark:text-[#8C7F6D]">(optional)</span>
                  </label>
                  <textarea
                    id="qa-notes"
                    rows={2}
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional quick reminder..."
                    className="themed-input w-full rounded-xl px-3.5 py-2 text-[13.5px] resize-none"
                  />
                </div>
              )}
            </>
          )}

          {error && (
            <p
              role="alert"
              className="text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F09A89] bg-[#FFF5F2] dark:bg-[#3A1E1A] border border-[#C4553E]/30 dark:border-[#E07A67]/35 rounded-xl px-3.5 py-2.5"
            >
              {error}
            </p>
          )}
        </form>
      </div>
    </OverlaySheet>
  );
}
