import { type FormEvent, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ShelfAccent, TaskShelf } from '../types/assistant';
import { SHELF_ACCENT_OPTIONS } from '../utils/schedule';
import { OverlaySheet } from './OverlaySheet';

interface ShelfEditorDrawerProps {
  shelf: TaskShelf | null;
  taskCount: number;
  canDelete: boolean;
  onClose: () => void;
  onSave: (
    shelfId: string,
    patch: Pick<TaskShelf, 'name' | 'accent' | 'timeWindow'>,
  ) => void;
  onDelete: (shelfId: string) => void;
}

export function ShelfEditorDrawer({
  shelf,
  taskCount,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: ShelfEditorDrawerProps) {
  const [name, setName] = useState('');
  const [accent, setAccent] = useState<ShelfAccent>('indigo');
  const [timeWindow, setTimeWindow] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!shelf) return;
    setName(shelf.name);
    setAccent(shelf.accent);
    setTimeWindow(shelf.timeWindow ?? '');
    setError('');
    setConfirmDelete(false);
  }, [shelf]);

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!shelf) return;
    const cleaned = name.trim();
    if (!cleaned) {
      setError('Enter a shelf name.');
      return;
    }
    onSave(shelf.id, {
      name: cleaned.slice(0, 48),
      accent,
      timeWindow: timeWindow.trim().slice(0, 40) || 'Flexible',
    });
    onClose();
  };

  const isDirty = Boolean(
    shelf &&
      (name !== shelf.name ||
        accent !== shelf.accent ||
        timeWindow !== (shelf.timeWindow ?? '')),
  );

  return (
    <OverlaySheet
      open={Boolean(shelf)}
      title="Manage Shelf"
      subtitle={
        shelf
          ? `${taskCount} ${taskCount === 1 ? 'book' : 'books'} on this shelf`
          : undefined
      }
      isDirty={isDirty}
      onClose={() => {
        setConfirmDelete(false);
        onClose();
      }}
      headerActions={
        shelf && canDelete && !shelf.isSystemPinned ? (
          <button
            type="button"
            data-testid="shelf-drawer-delete-btn"
            onClick={() => setConfirmDelete((prev) => !prev)}
            aria-label={`Delete shelf ${shelf.name}`}
            title="Delete shelf"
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
        confirmDelete && shelf ? (
          <div
            role="alertdialog"
            aria-label={`Confirm deleting shelf ${shelf.name}`}
            className="px-4 sm:px-5 py-3 bg-[#FFF5F2] dark:bg-[#3A1E1A] border-b border-[#C4553E]/25 dark:border-[#E07A67]/30 flex flex-wrap items-center justify-between gap-2"
          >
            <p className="text-[12.5px] text-[#1C261F] dark:text-[#F4ECE0] min-w-0">
              Delete <strong className="font-semibold">&ldquo;{shelf.name}&rdquo;</strong>
              {taskCount > 0 ? ` and its ${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}` : ''}?
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="shelf-drawer-confirm-delete-btn"
                onClick={() => {
                  onDelete(shelf.id);
                  setConfirmDelete(false);
                  onClose();
                }}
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
            form="shelf-editor-form"
            data-testid="shelf-drawer-save-btn"
            className="library-dark-btn flex-1 min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer whitespace-nowrap"
          >
            Save Shelf
          </button>
        </div>
      }
    >
      {shelf && (
        <form
          id="shelf-editor-form"
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <div>
            <label
              htmlFor="edit-shelf-name"
              className="catalog-kicker block mb-1.5"
            >
              Shelf Name
            </label>
            <input
              id="edit-shelf-name"
              type="text"
              maxLength={48}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Deep Work, Errands, Health"
              className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14.5px]"
            />
            {error && (
              <p role="alert" className="text-[12px] text-[#A63A2B] dark:text-[#E07A67] mt-1">
                {error}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="edit-shelf-window"
              className="catalog-kicker block mb-1.5"
            >
              Time Window <span className="font-normal normal-case tracking-normal text-[#8C7D6B] dark:text-[#8C7F6D]">(optional)</span>
            </label>
            <input
              id="edit-shelf-window"
              type="text"
              maxLength={40}
              value={timeWindow}
              onChange={(e) => setTimeWindow(e.target.value)}
              placeholder="e.g. 08:00 AM – 12:00 PM"
              className="themed-input w-full min-h-[44px] px-3.5 rounded-xl text-[14px]"
            />
          </div>

          <div>
            <span className="catalog-kicker block mb-2">
              Book Spine Accent
            </span>
            <div className="grid grid-cols-3 gap-2">
              {SHELF_ACCENT_OPTIONS.map((opt) => {
                const selected = accent === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setAccent(opt.value)}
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

          {!canDelete && (
            <p className="text-[12px] text-[#6C5E4E] dark:text-[#B0A28E] bg-[#EFE6D6]/70 dark:bg-[#221B15] border border-[#8E6747]/15 dark:border-[#D9B568]/16 rounded-xl px-3.5 py-2.5">
              Keep at least one personal shelf in your Library.
            </p>
          )}
        </form>
      )}
    </OverlaySheet>
  );
}
