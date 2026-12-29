import { type FormEvent, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { TaskItem, TaskRecurrence, TaskShelf } from '../types/assistant';
import { isValidTime24 } from '../utils/schedule';
import { OverlaySheet } from './OverlaySheet';

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90];

const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'once', label: 'One-time' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
];

interface TaskEditorDrawerProps {
  task: TaskItem | null;
  shelves: TaskShelf[];
  onClose: () => void;
  onSave: (
    taskId: string,
    patch: Partial<
      Pick<
        TaskItem,
        'title' | 'shelfId' | 'time' | 'estimatedMinutes' | 'recurrence' | 'notes'
      >
    >,
  ) => void;
  onDelete: (taskId: string) => void;
}

export function TaskEditorDrawer({
  task,
  shelves,
  onClose,
  onSave,
  onDelete,
}: TaskEditorDrawerProps) {
  const [title, setTitle] = useState('');
  const [shelfId, setShelfId] = useState('');
  const [time, setTime] = useState('09:00');
  const [estimatedMinutes, setEstimatedMinutes] = useState<number>(30);
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('once');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const editableShelves = shelves.filter((s) => !s.isSystemPinned);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setShelfId(task.shelfId);
    setTime(task.time);
    setEstimatedMinutes(task.estimatedMinutes ?? 30);
    setRecurrence(task.recurrence ?? 'once');
    setNotes(task.notes ?? '');
    setError('');
    setConfirmDelete(false);
  }, [task]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!task) return;
    const cleaned = title.trim();
    if (!cleaned) {
      setError('Enter a task title.');
      return;
    }
    if (!isValidTime24(time)) {
      setError('Choose a valid start time.');
      return;
    }
    onSave(task.id, {
      title: cleaned.slice(0, 96),
      shelfId: editableShelves.some((s) => s.id === shelfId)
        ? shelfId
        : task.shelfId,
      time,
      estimatedMinutes,
      recurrence,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  const handleConfirmDelete = () => {
    if (!task) return;
    onDelete(task.id);
    setConfirmDelete(false);
    onClose();
  };

  const isDirty = Boolean(
    task &&
      (title !== task.title ||
        shelfId !== task.shelfId ||
        time !== task.time ||
        estimatedMinutes !== (task.estimatedMinutes ?? 30) ||
        recurrence !== (task.recurrence ?? 'once') ||
        notes !== (task.notes ?? '')),
  );

  return (
    <OverlaySheet
      open={Boolean(task)}
      title="Edit Task"
      subtitle="Edit shelf, time, or notes"
      isDirty={isDirty}
      onClose={() => {
        setConfirmDelete(false);
        onClose();
      }}
      headerActions={
        task ? (
          <button
            type="button"
            data-testid="task-drawer-delete-btn"
            onClick={() => setConfirmDelete((prev) => !prev)}
            aria-label={`Delete ${task.title}`}
            title="Delete task"
            className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center cursor-pointer transition-colors ${
              confirmDelete
                ? 'bg-[#C4553E] border-[#A03B25] text-white'
                : 'bg-[#FFF5F2] border-[#C4553E]/25 text-[#A63A2B] hover:bg-[#F8E4DE] dark:bg-[#E07A67]/14 dark:border-[#E07A67]/32 dark:text-[#F09A89] dark:hover:bg-[#E07A67]/24'
            }`}
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        ) : undefined
      }
      headerBanner={
        confirmDelete && task ? (
          <div
            role="alertdialog"
            aria-label={`Confirm deleting ${task.title}`}
            data-testid="task-drawer-delete-confirm"
            className="px-4 sm:px-5 py-3 bg-[#FFF5F2] dark:bg-[#3A1E1A] border-b border-[#C4553E]/25 dark:border-[#E07A67]/30 flex flex-wrap items-center justify-between gap-2"
          >
            <p className="text-[12.5px] font-medium text-[#1C261F] dark:text-[#F4ECE0] min-w-0">
              Delete <strong className="font-semibold">&ldquo;{task.title}&rdquo;</strong>?
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="task-drawer-confirm-delete-btn"
                onClick={handleConfirmDelete}
                className="min-h-[36px] px-3 rounded-lg bg-[#C4553E] hover:bg-[#A03B25] text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#282019] border border-[#BFAD85]/50 dark:border-[#D9B568]/24 text-[#1C261F] dark:text-[#F4ECE0] text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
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
            type="submit"
            form="task-editor-form"
            data-testid="task-drawer-save-btn"
            className="library-dark-btn flex-1 min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Save Changes
          </button>
        </div>
      }
    >
      {task && (
        <form
          id="task-editor-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <div>
            <label
              htmlFor="edit-task-title"
              className="catalog-kicker block mb-1.5"
            >
              Title
            </label>
            <input
              id="edit-task-title"
              data-testid="task-drawer-title-input"
              type="text"
              maxLength={96}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="What needs doing?"
              className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px]"
            />
            {error && (
              <p role="alert" className="text-[12px] text-[#A63A2B] dark:text-[#E07A67] mt-1">
                {error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-task-shelf"
                className="catalog-kicker block mb-1.5"
              >
                Shelf
              </label>
              <select
                id="edit-task-shelf"
                value={shelfId}
                onChange={(e) => setShelfId(e.target.value)}
                className="themed-input w-full min-h-[44px] px-3 rounded-xl text-[13.5px]"
              >
                {editableShelves.map((shelf) => (
                  <option key={shelf.id} value={shelf.id}>
                    {shelf.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-task-time"
                className="catalog-kicker block mb-1.5"
              >
                Start Time
              </label>
              <input
                id="edit-task-time"
                data-testid="task-drawer-time-input"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="themed-input w-full min-h-[44px] px-3 rounded-xl font-mono text-[13.5px]"
              />
            </div>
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
                  aria-pressed={estimatedMinutes === mins}
                  onClick={() => setEstimatedMinutes(mins)}
                  className={`min-h-[40px] rounded-xl font-mono text-[12px] font-semibold tabular-nums cursor-pointer transition-colors ${
                    estimatedMinutes === mins
                      ? 'library-blue-btn-active'
                      : 'bg-white dark:bg-[#221B15] border border-[#BFAD85]/45 dark:border-[#D9B568]/18 text-[#3E3328] dark:text-[#DDD2C1] hover:bg-[#FAF4E8] dark:hover:bg-[#2C231B]'
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-task-recurrence"
              className="catalog-kicker block mb-1.5"
            >
              Repeat
            </label>
            <select
              id="edit-task-recurrence"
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

          <div>
            <label
              htmlFor="edit-task-notes"
              className="catalog-kicker block mb-1.5"
            >
              Notes <span className="font-normal normal-case tracking-normal text-[#8C7D6B] dark:text-[#8C7F6D]">(optional)</span>
            </label>
            <textarea
              id="edit-task-notes"
              rows={3}
              maxLength={240}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add helpful context, links, or a quick reminder..."
              className="themed-input w-full rounded-xl px-3.5 py-2.5 text-[13.5px] resize-none"
            />
          </div>
        </form>
      )}
    </OverlaySheet>
  );
}
