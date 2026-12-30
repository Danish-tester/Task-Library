import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  BookMarked,
  CalendarPlus,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Flame,
  Link2,
  ListChecks,
  Plus,
  Radio,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import {
  addUniverseShelfItem,
  createOrbitSession,
  deleteOrbitSession,
  deleteUniverseShelfItem,
  fetchUniverseCollab,
  leaveStudyOrbit,
  logUniverseQuestMinutes,
  pingStudyOrbit,
  toggleOrbitSessionRsvp,
  type OrbitSessionRecord,
  type ShelfItemKind,
  type UniverseCollabSnapshot,
  type UniverseShelfItem,
} from '../utils/universeCollabClient';
import { OverlaySheet } from './OverlaySheet';

interface UniverseCollabPanelProps {
  universeId: string;
  myLibraryId: string;
  isKeeper: boolean;
  onJoinFocus?: () => void;
  onAddOrbitSessionToTimetable?: (session: {
    title: string;
    startAtIso: string;
    durationMinutes: number;
  }) => void;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

function formatSessionWhen(iso: string): string {
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function defaultFutureLocalInput(): string {
  const dt = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:00`;
}

function ShelfKindIcon({ kind }: { kind: ShelfItemKind }) {
  if (kind === 'link') return <Link2 className="w-4 h-4 text-[#1D4A2E] dark:text-[#9ED3FF]" aria-hidden="true" />;
  if (kind === 'routine') return <ListChecks className="w-4 h-4 text-[#8E6747] dark:text-[#D9B568]" aria-hidden="true" />;
  return <FileText className="w-4 h-4 text-[#4F4337] dark:text-[#C8BCAE]" aria-hidden="true" />;
}

export function UniverseCollabPanel({
  universeId,
  myLibraryId,
  isKeeper,
  onJoinFocus,
  onAddOrbitSessionToTimetable,
  onNotify,
}: UniverseCollabPanelProps) {
  const [data, setData] = useState<UniverseCollabSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Single-depth sheets (mutually exclusive)
  const [sessionSheetOpen, setSessionSheetOpen] = useState(false);
  const [shelfSheetOpen, setShelfSheetOpen] = useState(false);
  const [pendingExternalItem, setPendingExternalItem] = useState<UniverseShelfItem | null>(null);

  // Schedule Orbit Session form
  const [sessTitle, setSessTitle] = useState('');
  const [sessStartLocal, setSessStartLocal] = useState(() => defaultFutureLocalInput());
  const [sessDuration, setSessDuration] = useState(45);
  const [sessError, setSessError] = useState('');

  // Add Shelf item form (Keeper only)
  const [shelfKind, setShelfKind] = useState<ShelfItemKind>('note');
  const [shelfTitle, setShelfTitle] = useState('');
  const [shelfBody, setShelfBody] = useState('');
  const [shelfUrl, setShelfUrl] = useState('');
  const [shelfError, setShelfError] = useState('');

  const loadCollab = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await fetchUniverseCollab(universeId);
      setData(snap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load collaboration tools.');
    } finally {
      setLoading(false);
    }
  }, [universeId]);

  useEffect(() => {
    void loadCollab();
  }, [loadCollab]);

  const inOrbit = Boolean(data?.activeOrbit.some((p) => p.userId === myLibraryId));

  const handleJoinOrbit = async () => {
    setBusyKey('orbit-join');
    try {
      const activeOrbit = await pingStudyOrbit(universeId, {
        taskLabel: 'Deep Focus',
        minutesRemaining: 25,
      });
      setData((prev) => (prev ? { ...prev, activeOrbit } : prev));
      onNotify?.('Entered Study Orbit', 'Visible to your Universe for 3 minutes.', 'emerald');
      onJoinFocus?.();
    } catch (err) {
      onNotify?.('Orbit error', err instanceof Error ? err.message : 'Could not join.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLeaveOrbit = async () => {
    setBusyKey('orbit-leave');
    try {
      const activeOrbit = await leaveStudyOrbit(universeId);
      setData((prev) => (prev ? { ...prev, activeOrbit } : prev));
    } catch (err) {
      onNotify?.('Orbit error', err instanceof Error ? err.message : 'Could not leave.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  const handleLogQuest = async (minutes: number) => {
    setBusyKey(`quest-${minutes}`);
    try {
      const quest = await logUniverseQuestMinutes(universeId, minutes);
      setData((prev) => (prev ? { ...prev, quest } : prev));
      onNotify?.(`+${minutes}m logged`, `Universe Level ${quest.universeLevel.level}`, 'emerald');
    } catch (err) {
      onNotify?.('Quest log failed', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreateSession = async (e: FormEvent) => {
    e.preventDefault();
    setSessError('');
    const parsed = new Date(sessStartLocal);
    if (!Number.isFinite(parsed.getTime())) {
      setSessError('Choose a valid date and time.');
      return;
    }
    setBusyKey('sess-create');
    try {
      await createOrbitSession(universeId, {
        title: sessTitle.trim(),
        startAtIso: parsed.toISOString(),
        durationMinutes: sessDuration,
      });
      setSessionSheetOpen(false);
      setSessTitle('');
      setSessStartLocal(defaultFutureLocalInput());
      setSessDuration(45);
      await loadCollab();
      onNotify?.('Orbit Session scheduled', 'Members can now RSVP or add it to their Timetable.', 'emerald');
    } catch (err) {
      setSessError(err instanceof Error ? err.message : 'Could not schedule session.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleRsvp = async (session: OrbitSessionRecord) => {
    setBusyKey(`rsvp-${session.sessionId}`);
    try {
      const updated = await toggleOrbitSessionRsvp(universeId, session.sessionId);
      setData((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.map((s) => (s.sessionId === updated.sessionId ? updated : s)),
            }
          : prev,
      );
    } catch (err) {
      onNotify?.('RSVP failed', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setBusyKey(`del-sess-${sessionId}`);
    try {
      await deleteOrbitSession(universeId, sessionId);
      setData((prev) =>
        prev ? { ...prev, sessions: prev.sessions.filter((s) => s.sessionId !== sessionId) } : prev,
      );
      onNotify?.('Session cancelled', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Could not cancel.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddShelfItem = async (e: FormEvent) => {
    e.preventDefault();
    setShelfError('');
    setBusyKey('shelf-add');
    try {
      const item = await addUniverseShelfItem(universeId, {
        kind: shelfKind,
        title: shelfTitle.trim(),
        body: shelfBody.trim(),
        url: shelfKind === 'link' ? shelfUrl.trim() : undefined,
      });
      setData((prev) => (prev ? { ...prev, shelf: [item, ...prev.shelf] } : prev));
      setShelfSheetOpen(false);
      setShelfTitle('');
      setShelfBody('');
      setShelfUrl('');
      setShelfKind('note');
      onNotify?.('Pinned to Universe Shelf', 'Permanent — does not expire after 48 hours.', 'emerald');
    } catch (err) {
      setShelfError(err instanceof Error ? err.message : 'Could not save shelf item.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteShelfItem = async (itemId: string) => {
    setBusyKey(`del-shelf-${itemId}`);
    try {
      await deleteUniverseShelfItem(universeId, itemId);
      setData((prev) =>
        prev ? { ...prev, shelf: prev.shelf.filter((i) => i.itemId !== itemId) } : prev,
      );
      onNotify?.('Removed from Shelf', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Could not remove.', 'amber');
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="themed-card rounded-2xl p-5 text-[13px] text-[#6E6050] dark:text-[#A99F92]">
        Loading Study Orbit, Quest, Sessions &amp; Shelf...
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="themed-card rounded-2xl p-4 flex items-center justify-between gap-3">
        <p className="text-[13px] text-[#A63A2B] dark:text-[#F2A391]">{error}</p>
        <button
          type="button"
          onClick={() => void loadCollab()}
          className="min-h-[40px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[12px] font-semibold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div data-testid="universe-collab-panel" className="flex flex-col gap-4">
      {/* 1. Study Orbit (Live Focus Presence) */}
      <section aria-label="Study Orbit" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6BCB92]" aria-hidden="true" />
              <span>Study Orbit · Live Focus</span>
            </p>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5">
              {data.activeOrbit.length === 0
                ? 'No Voyagers focusing right now. Step in to start the orbit.'
                : `${data.activeOrbit.length} ${data.activeOrbit.length === 1 ? 'Voyager' : 'Voyagers'} focusing right now`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {inOrbit && (
              <button
                type="button"
                disabled={busyKey === 'orbit-leave'}
                onClick={() => void handleLeaveOrbit()}
                className="min-h-[40px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5E5144] dark:text-[#C8BCAE] text-[12px] font-semibold cursor-pointer"
              >
                Leave
              </button>
            )}
            <button
              type="button"
              data-testid="join-study-orbit-btn"
              disabled={busyKey === 'orbit-join'}
              onClick={() => void handleJoinOrbit()}
              className="library-dark-btn min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{inOrbit ? 'Open Focus' : 'Join Focus'}</span>
            </button>
          </div>
        </div>

        {data.activeOrbit.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {data.activeOrbit.map((p) => (
              <div
                key={p.userId}
                className="rounded-xl bg-[#FAF4E8] dark:bg-[#161B25] border border-[#BFAD85]/40 dark:border-white/10 px-3 py-2 flex items-center gap-2 text-[12px]"
              >
                <span className="w-2 h-2 rounded-full bg-[#1D4A2E] dark:bg-[#6BCB92] shrink-0" aria-hidden="true" />
                <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">{p.displayName}</span>
                <span className="font-mono text-[#6E6050] dark:text-[#A99F92]">{p.minutesRemaining}m</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Weekly Quest & Universe Level */}
      <section aria-label="Universe Quest and Level" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Weekly Quest · Level {data.quest.universeLevel.level}</span>
            </p>
            <h3 className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5">
              {data.quest.totalMinutes} / {data.quest.targetMinutes} focus minutes
            </h3>
            <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
              Lifetime: {data.quest.universeLevel.totalMinutes}m · Next level at {data.quest.universeLevel.nextLevelMinutes}m
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {[15, 25, 45].map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={busyKey !== null}
                data-testid={`log-quest-${mins}`}
                onClick={() => void handleLogQuest(mins)}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] hover:bg-[#E4D9C4] dark:hover:bg-[#282D38] font-mono text-[11.5px] font-semibold text-[#1C261F] dark:text-[#F5DC9B] cursor-pointer disabled:opacity-50"
              >
                +{mins}m
              </button>
            ))}
          </div>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[#EFE6D6] dark:bg-[#1E222A] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#1D4A2E] dark:bg-[#D9B568] transition-all"
            style={{ width: `${data.quest.progressPct}%` }}
          />
        </div>

        {data.quest.contributions.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#5E5144] dark:text-[#C8BCAE]">
            {data.quest.contributions.slice(0, 5).map((c) => (
              <span key={c.userId}>
                <strong className="text-[#1C261F] dark:text-[#F4ECE0]">{c.displayName}</strong>: {c.minutes}m
              </span>
            ))}
          </div>
        )}
      </section>

      {/* 3. Orbit Sessions (Scheduled Group Focus) */}
      <section aria-label="Orbit Sessions" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Orbit Sessions</span>
            </p>
            <p className="text-[12px] text-[#5E5144] dark:text-[#A99F92]">
              Scheduled focus blocks stay listed until they end.
            </p>
          </div>
          <button
            type="button"
            data-testid="open-schedule-session-btn"
            onClick={() => {
              setShelfSheetOpen(false);
              setPendingExternalItem(null);
              setSessError('');
              setSessionSheetOpen(true);
            }}
            className="library-blue-btn min-h-[40px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Schedule</span>
          </button>
        </div>

        {data.sessions.length === 0 ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-1">
            No upcoming Orbit Sessions yet. Schedule one for your Universe.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
            {data.sessions.map((s) => {
              const joined = s.rsvpUserIds.includes(myLibraryId);
              const canDelete = isKeeper || s.createdById === myLibraryId;
              return (
                <div key={s.sessionId} className="py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {s.title}
                    </p>
                    <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                      {formatSessionWhen(s.startAtIso)} · {s.durationMinutes}m · {s.rsvpUserIds.length} RSVP
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey === `rsvp-${s.sessionId}`}
                      onClick={() => void handleToggleRsvp(s)}
                      className={`min-h-[38px] px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        joined
                          ? 'bg-[#E7F2EB] dark:bg-[#14271D] text-[#1D4A2E] dark:text-[#6BCB92]'
                          : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#E8DFD1]'
                      }`}
                    >
                      {joined && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      <span>{joined ? 'Going' : 'RSVP'}</span>
                    </button>
                    {onAddOrbitSessionToTimetable && (
                      <button
                        type="button"
                        aria-label={`Add ${s.title} to Timetable`}
                        onClick={() =>
                          onAddOrbitSessionToTimetable({
                            title: s.title,
                            startAtIso: s.startAtIso,
                            durationMinutes: s.durationMinutes,
                          })
                        }
                        className="min-h-[38px] px-2.5 rounded-lg bg-[#FAF4E8] dark:bg-[#161B25] border border-[#BFAD85]/45 dark:border-white/10 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Timetable</span>
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Cancel ${s.title}`}
                        disabled={busyKey === `del-sess-${s.sessionId}`}
                        onClick={() => void handleDeleteSession(s.sessionId)}
                        className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Permanent Universe Shelf (max 20 items, https:// only links) */}
      <section aria-label="Universe Shelf" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <BookMarked className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Universe Shelf · {data.shelf.length}/20</span>
            </p>
            <p className="text-[12px] text-[#5E5144] dark:text-[#A99F92]">
              Permanent notes, routines &amp; curated links (does not expire after 48h).
            </p>
          </div>
          {isKeeper && data.shelf.length < 20 && (
            <button
              type="button"
              data-testid="open-add-shelf-btn"
              onClick={() => {
                setSessionSheetOpen(false);
                setPendingExternalItem(null);
                setShelfError('');
                setShelfSheetOpen(true);
              }}
              className="library-blue-btn min-h-[40px] px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pin Item</span>
            </button>
          )}
        </div>

        {data.shelf.length === 0 ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92] py-1">
            {isKeeper
              ? 'Pin permanent notes, shared routines, or https:// study links for your Universe.'
              : 'The Keeper has not pinned any permanent Shelf items yet.'}
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
            {data.shelf.map((item) => (
              <div key={item.itemId} className="py-2.5 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 shrink-0">
                    <ShelfKindIcon kind={item.kind} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      {item.title}
                    </p>
                    {item.body && (
                      <p className="text-[12.5px] text-[#5E5144] dark:text-[#C8BCAE] mt-0.5">
                        {item.body}
                      </p>
                    )}
                    {item.kind === 'link' && item.url && (
                      <button
                        type="button"
                        data-testid={`shelf-link-${item.itemId}`}
                        onClick={() => {
                          setSessionSheetOpen(false);
                          setShelfSheetOpen(false);
                          setPendingExternalItem(item);
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-[#1D4A2E] dark:text-[#9ED3FF] underline underline-offset-2 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open external link</span>
                      </button>
                    )}
                  </div>
                </div>
                {isKeeper && (
                  <button
                    type="button"
                    aria-label={`Remove ${item.title}`}
                    disabled={busyKey === `del-shelf-${item.itemId}`}
                    onClick={() => void handleDeleteShelfItem(item.itemId)}
                    className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Universe Board (Weekly XP Inside This Universe) */}
      <section aria-label="Universe Board" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Universe Board · 7d XP</span>
          </p>
          <span className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            {data.board.length}
          </span>
        </div>

        <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
          {data.board.slice(0, 10).map((row) => (
            <div key={row.userId} className="py-2 flex items-center justify-between gap-2 text-[13px]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 text-center font-mono text-[11.5px] font-bold text-[#6E6050] dark:text-[#D9B568]">
                  #{row.rank}
                </span>
                <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                  {row.displayName}
                  {row.isSelf ? ' (You)' : ''}
                </span>
                {row.role === 'keeper' && (
                  <span className="text-[10.5px] font-mono text-[#8E6747] dark:text-[#D9B568]">Keeper</span>
                )}
              </div>
              <span className="font-mono font-bold text-[#1D4A2E] dark:text-[#FFE7A3] tabular-nums shrink-0">
                {row.weeklyXp} XP
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Sheet: Schedule Orbit Session */}
      <OverlaySheet
        open={sessionSheetOpen}
        onClose={() => setSessionSheetOpen(false)}
        title="Schedule Orbit Session"
        subtitle="Members can RSVP and add this block to their Timetable."
      >
        <form onSubmit={(e) => void handleCreateSession(e)} className="flex flex-col gap-3.5">
          {sessError && (
            <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
              {sessError}
            </p>
          )}
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Title</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={sessTitle}
              onChange={(e) => setSessTitle(e.target.value)}
              placeholder="Deep Work Sprint"
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px] font-normal"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
              <span>Date &amp; Time</span>
              <input
                type="datetime-local"
                required
                value={sessStartLocal}
                onChange={(e) => setSessStartLocal(e.target.value)}
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] font-normal"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
              <span>Duration (minutes)</span>
              <select
                value={sessDuration}
                onChange={(e) => setSessDuration(Number(e.target.value))}
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] font-normal"
              >
                <option value={25}>25 min</option>
                <option value={45}>45 min</option>
                <option value={60}>60 min</option>
                <option value={90}>90 min</option>
                <option value={120}>120 min</option>
              </select>
            </label>
          </div>
          <button
            type="submit"
            disabled={busyKey === 'sess-create'}
            className="library-dark-btn min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer mt-1"
          >
            {busyKey === 'sess-create' ? 'Scheduling...' : 'Create Orbit Session'}
          </button>
        </form>
      </OverlaySheet>

      {/* Sheet: Add Permanent Shelf Item (Keeper Only) */}
      <OverlaySheet
        open={shelfSheetOpen}
        onClose={() => setShelfSheetOpen(false)}
        title="Pin to Universe Shelf"
        subtitle="Permanent reference item (up to 20 per Universe)."
      >
        <form onSubmit={(e) => void handleAddShelfItem(e)} className="flex flex-col gap-3.5">
          {shelfError && (
            <p role="alert" className="text-[12.5px] text-[#A63A2B] dark:text-[#F2A391]">
              {shelfError}
            </p>
          )}
          <div className="grid grid-cols-3 gap-1.5">
            {(['note', 'routine', 'link'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={shelfKind === k}
                onClick={() => setShelfKind(k)}
                className={`min-h-[40px] rounded-xl text-[12.5px] font-semibold capitalize cursor-pointer ${
                  shelfKind === k
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                    : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5C5044] dark:text-[#B0A28E]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Title</span>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={shelfTitle}
              onChange={(e) => setShelfTitle(e.target.value)}
              placeholder={shelfKind === 'link' ? 'Official Syllabus PDF' : 'Study Checklist'}
              className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px] font-normal"
            />
          </label>
          <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
            <span>Details (optional)</span>
            <textarea
              rows={3}
              maxLength={300}
              value={shelfBody}
              onChange={(e) => setShelfBody(e.target.value)}
              placeholder="Short note for your Universe..."
              className="themed-input p-3 rounded-xl text-[13px] font-normal"
            />
          </label>
          {shelfKind === 'link' && (
            <label className="flex flex-col gap-1 text-[12.5px] font-semibold">
              <span>HTTPS URL</span>
              <input
                type="url"
                required
                value={shelfUrl}
                onChange={(e) => setShelfUrl(e.target.value)}
                placeholder="https://example.com/guide"
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px] font-mono font-normal"
              />
            </label>
          )}
          <button
            type="submit"
            disabled={busyKey === 'shelf-add'}
            className="library-dark-btn min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer mt-1"
          >
            {busyKey === 'shelf-add' ? 'Saving...' : 'Pin to Shelf'}
          </button>
        </form>
      </OverlaySheet>

      {/* Sheet: External Link Warning (never window.open) */}
      <OverlaySheet
        open={Boolean(pendingExternalItem?.url)}
        onClose={() => setPendingExternalItem(null)}
        title="Leaving Task Library"
        subtitle="External link pinned by the Keeper."
      >
        {pendingExternalItem?.url && (
          <div className="flex flex-col gap-4">
            <p className="text-[13px] text-[#4F4337] dark:text-[#C8BCAE] leading-relaxed">
              You are about to open an external website outside Task Library. Only continue if you trust this link.
            </p>
            <div className="rounded-xl bg-[#FAF4E8] dark:bg-[#161B25] border border-[#BFAD85]/45 dark:border-white/10 p-3 break-all font-mono text-[12px] text-[#1C261F] dark:text-[#F5DC9B]">
              {pendingExternalItem.url}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingExternalItem(null)}
                className="min-h-[44px] px-4 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[13px] font-semibold cursor-pointer flex-1"
              >
                Cancel
              </button>
              <a
                href={pendingExternalItem.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setPendingExternalItem(null)}
                className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 flex-1"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                <span>Open Link</span>
              </a>
            </div>
          </div>
        )}
      </OverlaySheet>
    </div>
  );
}
