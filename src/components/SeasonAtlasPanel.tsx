import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import type { TaskItem } from '../types/assistant';
import type { ArchivedSeason } from '../utils/leaderboard';
import { buildSeasonAtlas } from '../utils/seasonAtlas';
import {
  borrowSharedBook,
  deleteSharedBook,
  fetchSharedBooks,
  publishSharedBook,
  type SharedBookRecord,
  type SharedBookTask,
} from '../utils/atlasExtrasClient';
import { OverlaySheet } from './OverlaySheet';

interface SeasonAtlasPanelProps {
  pastSeasons: readonly ArchivedSeason[];
  currentSeasonNumber: number;
  myLibraryId?: string | null;
  currentTasks?: readonly TaskItem[];
  onBorrowBook?: (book: { title: string; tasks: SharedBookTask[] }) => void;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

export function SeasonAtlasPanel({
  pastSeasons,
  currentSeasonNumber,
  myLibraryId,
  currentTasks = [],
  onBorrowBook,
  onNotify,
}: SeasonAtlasPanelProps) {
  const atlas = useMemo(
    () => buildSeasonAtlas(pastSeasons, currentSeasonNumber, myLibraryId),
    [pastSeasons, currentSeasonNumber, myLibraryId],
  );

  const [books, setBooks] = useState<SharedBookRecord[]>([]);
  const [sort, setSort] = useState<'popular' | 'recent'>('popular');
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [booksError, setBooksError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftTopic, setDraftTopic] = useState('Exam Prep');
  const [draftDesc, setDraftDesc] = useState('');
  const [publishError, setPublishError] = useState('');

  const loadBooks = useCallback(async () => {
    setLoadingBooks(true);
    setBooksError(null);
    try {
      const list = await fetchSharedBooks(sort);
      setBooks(list);
    } catch (err) {
      setBooksError(err instanceof Error ? err.message : 'Could not load shared routines.');
    } finally {
      setLoadingBooks(false);
    }
  }, [sort]);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks]);

  const publishableTasks = useMemo<SharedBookTask[]>(() => {
    return currentTasks.slice(0, 12).map((t) => ({
      title: t.title,
      time: t.time || '09:00',
      durationMinutes: t.estimatedMinutes || 30,
    }));
  }, [currentTasks]);

  const handlePublish = async (e: FormEvent) => {
    e.preventDefault();
    setPublishError('');
    if (!myLibraryId) {
      setPublishError('Sign in with your Library ID to share a routine.');
      return;
    }
    if (publishableTasks.length === 0) {
      setPublishError('Add at least 1 task to your Timetable before sharing.');
      return;
    }
    setBusyId('publish');
    try {
      const created = await publishSharedBook({
        title: draftTitle.trim(),
        topic: draftTopic.trim() || 'Study',
        description: draftDesc.trim(),
        tasks: publishableTasks,
      });
      setBooks((prev) => [created, ...prev]);
      setPublishOpen(false);
      setDraftTitle('');
      setDraftDesc('');
      onNotify?.('Routine published', `Shared "${created.title}" to Borrow a Book.`, 'emerald');
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : 'Could not publish routine.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBorrow = async (book: SharedBookRecord) => {
    if (!myLibraryId) {
      onNotify?.('Sign in required', 'Sign in with your Library ID to borrow a routine.', 'amber');
      return;
    }
    setBusyId(`borrow-${book.bookId}`);
    try {
      const updated = await borrowSharedBook(book.bookId);
      setBooks((prev) => prev.map((b) => (b.bookId === updated.bookId ? updated : b)));
      onBorrowBook?.({ title: updated.title, tasks: updated.tasks });
      onNotify?.(
        'Routine borrowed',
        `Added ${updated.tasks.length} tasks from "${updated.title}".`,
        'emerald',
      );
    } catch (err) {
      onNotify?.('Could not borrow', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteBook = async (bookId: string) => {
    setBusyId(`del-${bookId}`);
    try {
      await deleteSharedBook(bookId);
      setBooks((prev) => prev.filter((b) => b.bookId !== bookId));
      onNotify?.('Routine removed', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Could not remove.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div data-testid="season-atlas-panel" className="flex flex-col gap-4">
      {/* Season Atlas Overview */}
      <section aria-label="Season Atlas" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Season Atlas · Archive</span>
            </p>
            <h2 className="font-display text-[21px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5">
              Season {atlas.currentSeasonNumber} Chronicle
            </h2>
          </div>
          {atlas.myPodiums.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5CE6B]/25 text-[#6B4F08] dark:text-[#FFE7A3] font-mono text-[11px] font-bold">
              <Award className="w-3.5 h-3.5" aria-hidden="true" />
              {atlas.myPodiums.length} podium{atlas.myPodiums.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/35 dark:border-white/10 p-2.5">
            <span className="block font-mono text-[18px] font-bold text-[#1C261F] dark:text-[#FFE7A3] tabular-nums">
              {atlas.archivedCount}
            </span>
            <span className="text-[11px] text-[#6E6050] dark:text-[#A99F92]">Past seasons</span>
          </div>
          <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/35 dark:border-white/10 p-2.5">
            <span className="block font-mono text-[18px] font-bold text-[#1C261F] dark:text-[#7CE0A6] tabular-nums">
              {atlas.uniqueChampionNames.length}
            </span>
            <span className="text-[11px] text-[#6E6050] dark:text-[#A99F92]">Champions</span>
          </div>
          <div className="rounded-xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/35 dark:border-white/10 p-2.5">
            <span className="block font-mono text-[18px] font-bold text-[#1C261F] dark:text-[#9ED3FF] tabular-nums">
              {atlas.myPodiums.length}
            </span>
            <span className="text-[11px] text-[#6E6050] dark:text-[#A99F92]">Your podiums</span>
          </div>
        </div>

        {atlas.archivedCount === 0 && (
          <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92]">
            When Season {atlas.currentSeasonNumber} closes at UTC month end, its top finishers are permanently recorded here and in the Hall of Constellations.
          </p>
        )}
      </section>

      {/* Borrow a Book (Real Community Routines) */}
      <section aria-label="Borrow a Book" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Borrow a Book · Shared Routines</span>
            </p>
            <p className="text-[12px] text-[#5E5144] dark:text-[#A99F92]">
              Real study schedules shared by members. One tap adds a Book to your Timetable.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Sort routine books"
              value={sort}
              onChange={(e) => setSort(e.target.value as 'popular' | 'recent')}
              className="themed-input min-h-[38px] px-2.5 rounded-xl text-[12px]"
            >
              <option value="popular">Most borrowed</option>
              <option value="recent">Newest</option>
            </select>
            {myLibraryId && (
              <button
                type="button"
                data-testid="publish-book-btn"
                onClick={() => {
                  setPublishError('');
                  setPublishOpen(true);
                }}
                className="library-blue-btn min-h-[38px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share Routine</span>
              </button>
            )}
          </div>
        </div>

        {booksError && (
          <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
            {booksError}
          </p>
        )}

        {loadingBooks && books.length === 0 ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">Loading shared routines...</p>
        ) : books.length === 0 ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            No shared routine Books published yet. Share your active Timetable tasks to start the library.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {books.map((book) => (
              <article
                key={book.bookId}
                className="rounded-xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/40 dark:border-white/10 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-[17px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-snug truncate">
                        {book.title}
                      </h3>
                      <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                        by {book.authorName} · {book.topic} · {book.tasks.length} tasks
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-[#1D4A2E] dark:text-[#6BCB92] shrink-0">
                      {book.borrowCount} borrowed
                    </span>
                  </div>
                  {book.description && (
                    <p className="text-[12px] text-[#5E5144] dark:text-[#C8BCAE] mt-1.5 line-clamp-2">
                      {book.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                  <button
                    type="button"
                    disabled={busyId === `borrow-${book.bookId}`}
                    onClick={() => void handleBorrow(book)}
                    className="library-dark-btn min-h-[38px] px-3.5 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Borrow</span>
                  </button>
                  {myLibraryId && book.authorId === myLibraryId && (
                    <button
                      type="button"
                      aria-label={`Delete ${book.title}`}
                      disabled={busyId === `del-${book.bookId}`}
                      onClick={() => void handleDeleteBook(book.bookId)}
                      className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <OverlaySheet
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title="Share a Routine Book"
        subtitle={`Publishes up to ${publishableTasks.length} of your current Timetable tasks.`}
      >
        <form onSubmit={(e) => void handlePublish(e)} className="flex flex-col gap-3.5">
          {publishError && (
            <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
              {publishError}
            </p>
          )}
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Book Title</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={70}
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Morning Exam Sprint"
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Topic</span>
            <input
              type="text"
              maxLength={32}
              value={draftTopic}
              onChange={(e) => setDraftTopic(e.target.value)}
              placeholder="Exam Prep"
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Short Description</span>
            <textarea
              rows={2}
              maxLength={220}
              value={draftDesc}
              onChange={(e) => setDraftDesc(e.target.value)}
              placeholder="Who this routine works best for..."
              className="themed-input p-3 rounded-xl text-[13px] font-normal"
            />
          </label>
          <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
            Includes {publishableTasks.length} task{publishableTasks.length === 1 ? '' : 's'} from your current Timetable.
          </p>
          <button
            type="submit"
            disabled={busyId === 'publish'}
            className="library-dark-btn min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer"
          >
            {busyId === 'publish' ? 'Publishing...' : 'Publish Routine Book'}
          </button>
        </form>
      </OverlaySheet>
    </div>
  );
}
