import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Send,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  addTransmissionComment,
  blockVoyager,
  deleteFlare,
  deleteTransmission,
  fetchUniverseFeed,
  formatExpiryRemaining,
  markFlareSeen,
  markReplyHelpful,
  postFlare,
  postTransmission,
  reportContent,
  toggleTransmissionReaction,
  updateStardustNote,
  voteTransmissionPoll,
  type FlareItem,
  type ReactionKind,
  type ReportReason,
  type StardustNoteItem,
  type TransmissionItem,
  type TransmissionKind,
} from '../utils/universeSocialClient';
import { OverlaySheet } from './OverlaySheet';

interface UniverseFeedPanelProps {
  universeId: string;
  myLibraryId?: string;
  isKeeper: boolean;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'question', label: 'Questions' },
  { id: 'poll', label: 'Polls' },
  { id: 'achievement', label: 'Achievements' },
  { id: 'keeper', label: 'Keeper' },
] as const;

const REACTIONS: Array<{ id: ReactionKind; label: string }> = [
  { id: 'spark', label: 'Spark' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'salute', label: 'Salute' },
  { id: 'calm', label: 'Calm' },
];

const FLARE_BG: Record<FlareItem['accent'], string> = {
  emerald: 'from-[#1D4A2E] to-[#2F784E]',
  brass: 'from-[#6C4D1E] to-[#B99242]',
  indigo: 'from-[#1E3B5A] to-[#346B8A]',
  coral: 'from-[#6D2A22] to-[#A63A2B]',
};

export function UniverseFeedPanel({
  universeId,
  myLibraryId,
  isKeeper,
  onNotify,
}: UniverseFeedPanelProps) {
  const [filter, setFilter] = useState<string>('all');
  const [transmissions, setTransmissions] = useState<TransmissionItem[]>([]);
  const [flares, setFlares] = useState<FlareItem[]>([]);
  const [notes, setNotes] = useState<StardustNoteItem[]>([]);
  const [ttlHours, setTtlHours] = useState(48);
  const [remainingPosts, setRemainingPosts] = useState(6);
  const [remainingFlares, setRemainingFlares] = useState(5);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Single-depth composer sheet
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'transmission' | 'flare' | 'note'>('transmission');
  const [txKind, setTxKind] = useState<TransmissionKind>('update');
  const [txText, setTxText] = useState('');
  const [pollOpts, setPollOpts] = useState<string[]>(['', '']);
  const [flareText, setFlareText] = useState('');
  const [flareAccent, setFlareAccent] = useState<FlareItem['accent']>('emerald');
  const [noteText, setNoteText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Comments & item action menu
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Full-screen Flare viewer
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerPaused, setViewerPaused] = useState(false);

  // Report modal (single sheet, never stacked)
  const [reportTarget, setReportTarget] = useState<{
    targetUserId: string;
    itemType: 'transmission' | 'flare' | 'note';
    itemId: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('spam');
  const [reportDetails, setReportDetails] = useState('');

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchUniverseFeed(universeId, filter);
      setTransmissions(payload.transmissions);
      setFlares(payload.flares);
      setNotes(payload.notes);
      setTtlHours(payload.ttlHours || 48);
      setRemainingPosts(payload.remainingPostsToday);
      setRemainingFlares(payload.remainingFlaresToday);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load feed.');
    } finally {
      setLoading(false);
    }
  }, [universeId, filter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  // Auto-advance Flare viewer unless paused
  useEffect(() => {
    if (viewerIndex === null || viewerPaused) return;
    const current = flares[viewerIndex];
    if (!current) {
      setViewerIndex(null);
      return;
    }
    void markFlareSeen(universeId, current.id);
    const timer = window.setTimeout(() => {
      if (viewerIndex < flares.length - 1) setViewerIndex(viewerIndex + 1);
      else setViewerIndex(null);
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [viewerIndex, viewerPaused, flares, universeId]);

  const handleOpenComposer = (mode: 'transmission' | 'flare' | 'note') => {
    setReportTarget(null);
    setViewerIndex(null);
    setComposerMode(mode);
    if (mode === 'note' && myLibraryId) {
      const mine = notes.find((n) => n.userId === myLibraryId);
      setNoteText(mine?.text ?? '');
    }
    setComposerOpen(true);
  };

  const handleSubmitComposer = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (composerMode === 'transmission') {
        const cleanedOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
        await postTransmission(universeId, {
          kind: txKind,
          text: txText,
          ...(txKind === 'poll' ? { pollOptions: cleanedOpts } : {}),
        });
        setTxText('');
        setPollOpts(['', '']);
        onNotify?.('Transmission posted', `Expires automatically in ${ttlHours}h.`, 'emerald');
      } else if (composerMode === 'flare') {
        await postFlare(universeId, { text: flareText, accent: flareAccent });
        setFlareText('');
        onNotify?.('Flare shared', `Visible for ${ttlHours}h.`, 'emerald');
      } else {
        await updateStardustNote(universeId, noteText);
        onNotify?.(
          noteText.trim() ? 'Stardust Note updated' : 'Stardust Note cleared',
          noteText.trim() ? `Visible for ${ttlHours}h.` : undefined,
          'emerald',
        );
      }
      setComposerOpen(false);
      await loadFeed();
    } catch (err) {
      onNotify?.('Could not post', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReact = async (postId: string, reaction: ReactionKind) => {
    try {
      const updated = await toggleTransmissionReaction(universeId, postId, reaction);
      setTransmissions((prev) => prev.map((t) => (t.id === postId ? updated : t)));
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleVote = async (postId: string, idx: number) => {
    try {
      const updated = await voteTransmissionPoll(universeId, postId, idx);
      setTransmissions((prev) => prev.map((t) => (t.id === postId ? updated : t)));
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!commentDraft.trim()) return;
    try {
      const updated = await addTransmissionComment(universeId, postId, commentDraft);
      setTransmissions((prev) => prev.map((t) => (t.id === postId ? updated : t)));
      setCommentDraft('');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleMarkHelpful = async (postId: string, commentId: string) => {
    try {
      const updated = await markReplyHelpful(universeId, postId, commentId);
      setTransmissions((prev) => prev.map((t) => (t.id === postId ? updated : t)));
      onNotify?.('Marked Helpful', undefined, 'emerald');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteTransmission(universeId, postId);
      setTransmissions((prev) => prev.filter((t) => t.id !== postId));
      setOpenMenuId(null);
      onNotify?.('Transmission deleted', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleBlock = async (targetUserId: string, name: string) => {
    try {
      await blockVoyager(targetUserId);
      setOpenMenuId(null);
      await loadFeed();
      onNotify?.(`Blocked ${name}`, 'Their posts and Flares are hidden.', 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      await reportContent({
        targetUserId: reportTarget.targetUserId,
        universeId,
        itemType: reportTarget.itemType,
        itemId: reportTarget.itemId,
        reason: reportReason,
        details: reportDetails,
      });
      setReportTarget(null);
      setReportDetails('');
      onNotify?.('Report submitted', 'Sent to admins for review.', 'emerald');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Try again.', 'amber');
    }
  };

  const activeFlare = viewerIndex !== null ? flares[viewerIndex] : null;

  return (
    <div data-testid="universe-feed-panel" className="flex flex-col gap-4">
      {/* Upper Row: Flares (unseen first) + Stardust Notes + Single Compose Trigger */}
      <section className="themed-card rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Flares &amp; Stardust Notes
            </h3>
            <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
              Active for {ttlHours}h · {remainingPosts} posts &amp; {remainingFlares} flares left today
            </p>
          </div>
          <button
            type="button"
            data-testid="universe-compose-btn"
            onClick={() => handleOpenComposer('transmission')}
            className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Share</span>
          </button>
        </div>

        <div className="flex items-start gap-3 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleOpenComposer('flare')}
            className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
          >
            <span className="w-14 h-14 rounded-full border-2 border-dashed border-[#8E6747]/55 dark:border-[#D9B568]/55 flex items-center justify-center text-[#1D4A2E] dark:text-[#D9B568]">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#4F4337] dark:text-[#C8BCAE] truncate w-full text-center">
              Flare
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenComposer('note')}
            className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
          >
            <span className="w-14 h-14 rounded-full bg-[#EFE8DA] dark:bg-[#23201B] border border-[#BFAD85]/45 dark:border-[#D9B568]/30 flex items-center justify-center text-[#5C4939] dark:text-[#D9B568]">
              <Sparkles className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-[11px] font-medium text-[#4F4337] dark:text-[#C8BCAE] truncate w-full text-center">
              My Note
            </span>
          </button>

          {flares.map((flare, idx) => {
            const seen = Boolean(myLibraryId && flare.seenBy.includes(myLibraryId));
            return (
              <button
                key={flare.id}
                type="button"
                onClick={() => {
                  setViewerPaused(false);
                  setViewerIndex(idx);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
              >
                <span
                  className={`w-14 h-14 rounded-full p-[2px] ${
                    seen
                      ? 'bg-[#BFAD85]/45 dark:bg-white/20'
                      : 'bg-gradient-to-tr from-[#1D4A2E] to-[#D9B568]'
                  }`}
                >
                  <span className="w-full h-full rounded-full bg-[#FAF6EE] dark:bg-[#15181E] flex items-center justify-center text-[15px] font-display font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                    {flare.authorName.slice(0, 1).toUpperCase()}
                  </span>
                </span>
                <span className="text-[11px] text-[#3E3328] dark:text-[#DCD3C7] truncate w-full text-center">
                  {flare.authorName}
                </span>
              </button>
            );
          })}
        </div>

        {notes.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
            {notes.map((n) => (
              <div
                key={`${n.universeId}:${n.userId}`}
                className="rounded-xl bg-[#FAF4E8] dark:bg-[#1E222A] border border-[#BFAD85]/35 dark:border-white/10 px-3 py-1.5 text-[12px] max-w-xs"
              >
                <span className="font-semibold text-[#1C261F] dark:text-[#F5DC9B]">
                  {n.displayName}:
                </span>{' '}
                <span className="text-[#4F4337] dark:text-[#DCD3C7]">{n.text}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filter Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={filter === opt.id}
            onClick={() => setFilter(opt.id)}
            className={`min-h-[40px] px-3 rounded-xl text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              filter === opt.id
                ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5C5044] dark:text-[#B0A28E]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Feed List */}
      {loading ? (
        <div className="themed-card rounded-2xl p-5 text-[13.5px] text-[#6E6050] dark:text-[#A99F92]">
          Loading Transmissions...
        </div>
      ) : error ? (
        <div role="alert" className="themed-card rounded-2xl p-5 text-[13px] text-[#A63A2B] dark:text-[#F2A391]">
          {error}
        </div>
      ) : transmissions.length === 0 ? (
        <div className="themed-card rounded-2xl px-5 py-10 text-center text-[13.5px] text-[#5E5144] dark:text-[#A99F92]">
          No active Transmissions yet. Share an update, question, or poll — posts clear automatically after {ttlHours} hours.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {transmissions.map((post) => {
            const totalVotes = post.pollOptions
              ? post.pollOptions.reduce((sum, o) => sum + o.voterIds.length, 0)
              : 0;
            const canDelete = isKeeper || (Boolean(myLibraryId) && post.authorId === myLibraryId);
            const isOwn = Boolean(myLibraryId && post.authorId === myLibraryId);

            return (
              <article
                key={post.id}
                data-testid={`transmission-card-${post.id}`}
                className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[13px]">
                      <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                        {post.authorName}
                      </span>
                      {post.authorRole === 'keeper' && (
                        <Shield className="w-3.5 h-3.5 text-[#B99242] dark:text-[#D9B568] shrink-0" aria-label="Keeper" />
                      )}
                      <span className="text-[11px] uppercase tracking-wide text-[#6E6050] dark:text-[#9A8F82]">
                        · {post.kind}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6E6050] dark:text-[#9A8F82] inline-flex items-center gap-1 mt-0.5 tabular-nums">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      {formatExpiryRemaining(post.expiresAt)}
                    </p>
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      aria-label="More options"
                      onClick={() => setOpenMenuId((prev) => (prev === post.id ? null : post.id))}
                      className="w-10 h-10 rounded-lg hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                    </button>
                    {openMenuId === post.id && (
                      <div className="absolute right-0 top-11 z-20 w-44 rounded-xl bg-[#FFFDF8] dark:bg-[#1B1F27] border border-[#BFAD85]/45 dark:border-white/15 shadow-lg p-1 flex flex-col">
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePost(post.id)}
                            className="min-h-[40px] px-3 rounded-lg text-left text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center gap-2 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        )}
                        {!isOwn && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setReportTarget({
                                  targetUserId: post.authorId,
                                  itemType: 'transmission',
                                  itemId: post.id,
                                });
                              }}
                              className="min-h-[40px] px-3 rounded-lg text-left text-[12.5px] font-medium text-[#4F4337] dark:text-[#DCD3C7] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                              Report
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBlock(post.authorId, post.authorName)}
                              className="min-h-[40px] px-3 rounded-lg text-left text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center gap-2 cursor-pointer"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                              Block Voyager
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-[14px] leading-relaxed text-[#2C241D] dark:text-[#E8DFD2] whitespace-pre-wrap break-words">
                  {post.text}
                </p>

                {/* Poll options */}
                {post.pollOptions && (
                  <div className="flex flex-col gap-2">
                    {post.pollOptions.map((opt, idx) => {
                      const pct = totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                      const voted = Boolean(myLibraryId && opt.voterIds.includes(myLibraryId));
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => void handleVote(post.id, idx)}
                          className={`relative overflow-hidden min-h-[44px] px-3.5 rounded-xl border text-left text-[13px] cursor-pointer flex items-center justify-between gap-2 ${
                            voted
                              ? 'border-[#1D4A2E] dark:border-[#4FA975]'
                              : 'border-[#BFAD85]/45 dark:border-white/12'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 bg-[#1D4A2E]/12 dark:bg-[#4FA975]/20 transition-[width] duration-300"
                            style={{ width: `${pct}%` }}
                          />
                          <span className="relative z-10 font-medium text-[#1C261F] dark:text-[#F4ECE0]">
                            {opt.text}
                          </span>
                          <span className="relative z-10 font-mono text-[11.5px] text-[#5E5144] dark:text-[#C8BCAE] tabular-nums">
                            {pct}% ({opt.voterIds.length})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Reactions + Comments Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REACTIONS.map((rx) => {
                      const count = post.reactions[rx.id]?.length ?? 0;
                      const active = Boolean(myLibraryId && post.reactions[rx.id]?.includes(myLibraryId));
                      return (
                        <button
                          key={rx.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => void handleReact(post.id, rx.id)}
                          className={`min-h-[38px] px-2.5 rounded-lg text-[11.5px] font-semibold cursor-pointer tabular-nums ${
                            active
                              ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#4FA975] dark:text-[#0C1710]'
                              : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5C5044] dark:text-[#B0A28E]'
                          }`}
                        >
                          {rx.label}
                          {count > 0 ? ` ${count}` : ''}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedPostId((prev) => (prev === post.id ? null : post.id))}
                    className="min-h-[38px] px-2.5 rounded-lg text-[12px] font-semibold text-[#4F4337] dark:text-[#C8BCAE] hover:bg-[#EFE8DA] dark:hover:bg-white/10 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{post.comments.length}</span>
                  </button>
                </div>

                {/* Expanded Comments */}
                {expandedPostId === post.id && (
                  <div className="flex flex-col gap-2 pt-2 border-t border-[#8E6747]/10 dark:border-white/8">
                    {post.comments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="rounded-xl bg-[#FAF4E8]/80 dark:bg-[#1B1F27] px-3 py-2 flex items-start justify-between gap-2 text-[12.5px]"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                            {cmt.authorName}
                          </span>
                          {cmt.isHelpful && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92]">
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Helpful
                            </span>
                          )}
                          <p className="text-[#3E3328] dark:text-[#DCD3C7] mt-0.5 break-words">{cmt.text}</p>
                        </div>
                        {post.kind === 'question' && canDelete && !cmt.isHelpful && (
                          <button
                            type="button"
                            onClick={() => void handleMarkHelpful(post.id, cmt.id)}
                            className="min-h-[34px] px-2 rounded-lg text-[11px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                          >
                            Helpful
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={commentDraft}
                        onChange={(e) => setCommentDraft(e.target.value)}
                        placeholder="Add a reply (max 200 chars)..."
                        className="themed-input flex-1 min-h-[42px] px-3 rounded-xl text-[13px]"
                      />
                      <button
                        type="button"
                        aria-label="Send reply"
                        onClick={() => void handleAddComment(post.id)}
                        className="w-11 h-11 rounded-xl library-dark-btn inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Send className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Full-Screen Flare Viewer */}
      {activeFlare && viewerIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Flare viewer"
          onPointerDown={() => setViewerPaused(true)}
          onPointerUp={() => setViewerPaused(false)}
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
        >
          <div
            className={`relative w-full max-w-md min-h-[420px] rounded-3xl bg-gradient-to-br ${FLARE_BG[activeFlare.accent]} text-white p-6 flex flex-col justify-between shadow-2xl`}
          >
            <div className="flex flex-col gap-3">
              <div className="flex gap-1">
                {flares.map((f, i) => (
                  <span
                    key={f.id}
                    className={`h-1 flex-1 rounded-full ${
                      i <= viewerIndex ? 'bg-white' : 'bg-white/30'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[14px] font-semibold">{activeFlare.authorName}</p>
                  <p className="text-[11px] opacity-80">{formatExpiryRemaining(activeFlare.expiresAt)}</p>
                </div>
                <div className="flex items-center gap-1">
                  {(isKeeper || activeFlare.authorId === myLibraryId) && (
                    <button
                      type="button"
                      aria-label="Delete Flare"
                      onClick={async () => {
                        await deleteFlare(universeId, activeFlare.id);
                        setViewerIndex(null);
                        await loadFeed();
                      }}
                      className="w-10 h-10 rounded-full bg-black/25 hover:bg-black/40 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Close Flare viewer"
                    onClick={() => setViewerIndex(null)}
                    className="w-10 h-10 rounded-full bg-black/25 hover:bg-black/40 inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            <p className="font-display text-[26px] leading-snug text-center my-8 px-2">
              {activeFlare.text}
            </p>

            <div className="flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous Flare"
                disabled={viewerIndex === 0}
                onClick={() => setViewerIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : 0))}
                className="w-11 h-11 rounded-full bg-black/25 inline-flex items-center justify-center cursor-pointer disabled:opacity-35"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <span className="text-[11px] opacity-80">Hold to pause</span>
              <button
                type="button"
                aria-label="Next Flare"
                onClick={() =>
                  setViewerIndex((prev) =>
                    prev !== null && prev < flares.length - 1 ? prev + 1 : null,
                  )
                }
                className="w-11 h-11 rounded-full bg-black/25 inline-flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Sheet: Composer (Transmission / Flare / Stardust Note) */}
      <OverlaySheet
        open={composerOpen}
        title={
          composerMode === 'transmission'
            ? 'New Transmission'
            : composerMode === 'flare'
              ? 'New Flare'
              : 'Stardust Note'
        }
        subtitle={`Auto-expires in ${ttlHours} hours`}
        onClose={() => setComposerOpen(false)}
      >
        <form onSubmit={(e) => void handleSubmitComposer(e)} className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#EFE6D6] dark:bg-[#14171D]">
            {(['transmission', 'flare', 'note'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={composerMode === m}
                onClick={() => setComposerMode(m)}
                className={`min-h-[40px] rounded-lg text-[12px] font-semibold capitalize cursor-pointer ${
                  composerMode === m
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                    : 'text-[#5C5044] dark:text-[#B0A28E]'
                }`}
              >
                {m === 'note' ? 'Note' : m}
              </button>
            ))}
          </div>

          {composerMode === 'transmission' && (
            <>
              <select
                aria-label="Transmission type"
                value={txKind}
                onChange={(e) => setTxKind(e.target.value as TransmissionKind)}
                className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
              >
                <option value="update">Update</option>
                <option value="question">Question (mark 1 reply Helpful)</option>
                <option value="poll">Poll (2–4 options)</option>
                <option value="achievement">Achievement</option>
                <option value="quest">Quest update</option>
              </select>
              <textarea
                rows={4}
                maxLength={500}
                value={txText}
                onChange={(e) => setTxText(e.target.value)}
                placeholder="Share progress, ask a question, or check in (max 500 chars)..."
                className="themed-input px-3.5 py-3 rounded-xl text-[14px]"
              />
              {txKind === 'poll' && (
                <div className="flex flex-col gap-2">
                  {pollOpts.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      maxLength={60}
                      value={opt}
                      onChange={(e) => {
                        const next = [...pollOpts];
                        next[idx] = e.target.value;
                        setPollOpts(next);
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
                    />
                  ))}
                  {pollOpts.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOpts((prev) => [...prev, ''])}
                      className="text-[12px] font-semibold text-[#1D4A2E] dark:text-[#D9B568] self-start cursor-pointer"
                    >
                      + Add option
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {composerMode === 'flare' && (
            <>
              <textarea
                rows={3}
                maxLength={240}
                value={flareText}
                onChange={(e) => setFlareText(e.target.value)}
                placeholder="Quick Flare status or win (max 240 chars)..."
                className="themed-input px-3.5 py-3 rounded-xl text-[14px]"
              />
              <div className="flex items-center gap-2">
                {(['emerald', 'brass', 'indigo', 'coral'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={flareAccent === a}
                    onClick={() => setFlareAccent(a)}
                    className={`min-h-[40px] flex-1 rounded-xl bg-gradient-to-br ${FLARE_BG[a]} text-white text-[12px] font-semibold capitalize cursor-pointer ${
                      flareAccent === a ? 'ring-2 ring-offset-2 ring-[#1D4A2E] dark:ring-[#D9B568]' : 'opacity-75'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            </>
          )}

          {composerMode === 'note' && (
            <input
              type="text"
              maxLength={60}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Short 60-char note (leave blank to clear)..."
              className="themed-input min-h-[44px] px-3.5 rounded-xl text-[14px]"
            />
          )}

          <button
            type="submit"
            disabled={submitting}
            className="library-dark-btn min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Sharing...' : composerMode === 'note' ? 'Save Note' : 'Post'}
          </button>
        </form>
      </OverlaySheet>

      {/* Single Sheet: Report Content */}
      <OverlaySheet
        open={Boolean(reportTarget)}
        title="Report Content"
        subtitle="Reviewed privately by admins"
        onClose={() => setReportTarget(null)}
      >
        <form onSubmit={(e) => void handleSubmitReport(e)} className="flex flex-col gap-3.5">
          <select
            aria-label="Reason"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value as ReportReason)}
            className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
          >
            <option value="spam">Spam or flooding</option>
            <option value="harassment">Harassment or abuse</option>
            <option value="impersonation">Impersonation</option>
            <option value="other">Other safety concern</option>
          </select>
          <textarea
            rows={3}
            maxLength={400}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Optional context for moderators..."
            className="themed-input px-3.5 py-2.5 rounded-xl text-[13.5px]"
          />
          <button
            type="submit"
            className="library-dark-btn min-h-[46px] rounded-xl text-[14px] font-semibold cursor-pointer"
          >
            Submit Report
          </button>
        </form>
      </OverlaySheet>
    </div>
  );
}
