import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  ExternalLink,
  Flame,
  ImagePlus,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { OverlaySheet } from './OverlaySheet';
import {
  UNIVERSE_STARTER_TEMPLATES,
  UNIVERSE_TOPICS,
  createUniverse,
  createUniverseInvite,
  decideUniverseRequest,
  discoverUniverses,
  fetchMyUniverses,
  fetchUniverseDetail,
  joinUniverse,
  joinUniverseByCode,
  leaveOrCancelUniverse,
  removeUniverseMember,
  revokeUniverseInvite,
  type UniverseDetail,
  type UniverseSummary,
  type UniverseTopic,
  type UniverseVisibility,
} from '../utils/universesClient';
import {
  addTransmissionComment,
  deleteFlare,
  deleteTransmission,
  deleteTransmissionComment,
  fetchUniverseFeed,
  formatExpiryRemaining,
  markFlareSeen,
  postFlare,
  postTransmission,
  toggleTransmissionKeeper,
  toggleTransmissionReaction,
  voteTransmissionPoll,
  type FlareItem,
  type ReactionKind,
  type TransmissionComment,
  type TransmissionItem,
  type TransmissionKind,
} from '../utils/universeSocialClient';
import {
  addUniverseShelfItem,
  deleteUniverseShelfItem,
  fetchConstellationCup,
  fetchUniverseCollab,
  logUniverseQuestMinutes,
  type ConstellationCupSnapshot,
  type ShelfItemKind,
  type UniverseCollabSnapshot,
} from '../utils/universeCollabClient';
import { readFilePreviewUrl, uploadCommunityImage } from '../utils/mediaClient';
import type { TaskItem } from '../types/assistant';

type GalaxyTab = 'feed' | 'discover' | 'ranks';

const REACTION_META: Array<{ id: ReactionKind; label: string }> = [
  { id: 'spark', label: 'Spark' },
  { id: 'salute', label: 'Salute' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'calm', label: 'Calm' },
];

const FLARE_ACCENTS: Array<{ id: FlareItem['accent']; ring: string; bg: string }> = [
  { id: 'brass', ring: 'ring-[#D9B568]', bg: 'from-[#3A2B12] to-[#1B1610]' },
  { id: 'emerald', ring: 'ring-[#5AC485]', bg: 'from-[#133524] to-[#0D1A15]' },
  { id: 'indigo', ring: 'ring-[#82A4F0]', bg: 'from-[#1A2546] to-[#101423]' },
  { id: 'coral', ring: 'ring-[#F08A77]', bg: 'from-[#421F1A] to-[#1D1211]' },
];

function safeRelativeTime(iso: string): string {
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function CommunityPhoto({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-44 rounded-xl bg-[#0D131E] border border-[var(--surface-border)] flex flex-col items-center justify-center gap-1 text-[12px] text-[var(--ink-muted)]">
        <ImagePlus className="w-5 h-5 opacity-60" aria-hidden="true" />
        <span>Image unavailable</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full max-h-[420px] object-cover rounded-xl border border-[var(--surface-border)] bg-[#0A0E15]"
    />
  );
}

interface GalaxiesHubProps {
  isSignedIn: boolean;
  selfLibraryId: string;
  mainGoal: string;
  todayTasks: TaskItem[];
  onToggleTask: (taskId: string) => void;
  onOpenMemberCard: (libraryId: string) => void;
  onOpenOrbiter: () => void;
  onRequireSignIn: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'error') => void;
  onKeeperSaved?: (count: number, limit: number) => void;
  onFirstGalaxyJoined?: (galaxyName: string) => void;
  composerPrefill?: { mode: 'story' | 'post'; text: string } | null;
  onClearComposerPrefill?: () => void;
  preferredTab?: { tab: 'feed' | 'discover' | 'ranks'; nonce: number } | null;
  leaderboardSlot: ReactNode;
}

export function GalaxiesHub({
  isSignedIn,
  selfLibraryId,
  mainGoal,
  todayTasks,
  onToggleTask,
  onOpenMemberCard,
  onOpenOrbiter,
  onRequireSignIn,
  onNotify,
  onKeeperSaved,
  onFirstGalaxyJoined,
  composerPrefill,
  onClearComposerPrefill,
  preferredTab,
  leaderboardSlot,
}: GalaxiesHubProps) {
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const feedAbortRef = useRef<AbortController | null>(null);
  const feedCacheRef = useRef<
    Map<
      string,
      {
        detail: UniverseDetail;
        transmissions: TransmissionItem[];
        flares: FlareItem[];
        collab: UniverseCollabSnapshot | null;
        remainingPosts: number;
        remainingFlares: number;
        keeperCount: number;
        keeperLimit: number;
      }
    >
  >(new Map());

  const [tab, setTab] = useState<GalaxyTab>('feed');
  const [myJoined, setMyJoined] = useState<UniverseSummary[]>([]);
  const [myPending, setMyPending] = useState<UniverseSummary[]>([]);
  const [activeUniverseId, setActiveUniverseId] = useState<string>('');
  const [activeDetail, setActiveDetail] = useState<UniverseDetail | null>(null);
  const [transmissions, setTransmissions] = useState<TransmissionItem[]>([]);
  const [flares, setFlares] = useState<FlareItem[]>([]);
  const [remainingPosts, setRemainingPosts] = useState(10);
  const [remainingFlares, setRemainingFlares] = useState(8);
  const [keeperCount, setKeeperCount] = useState(0);
  const [keeperLimit, setKeeperLimit] = useState(20);
  const [keeperBusyId, setKeeperBusyId] = useState<string | null>(null);
  const [collab, setCollab] = useState<UniverseCollabSnapshot | null>(null);
  const [cup, setCup] = useState<ConstellationCupSnapshot | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(false);

  // Discover state
  const [discoverList, setDiscoverList] = useState<UniverseSummary[]>([]);
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [discoverTopic, setDiscoverTopic] = useState<string>('All');
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [loadingDiscover, setLoadingDiscover] = useState(false);

  // Collapsed threads & reply targeting
  const [openThreads, setOpenThreads] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [replyTargets, setReplyTargets] = useState<Record<string, TransmissionComment | null>>({});

  // Collapsible right-rail sections (clean, zero text wall)
  const [railOpen, setRailOpen] = useState({
    shelf: true,
    wars: false,
    books: false,
    members: false,
  });

  // Modals / Sheets
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerMode, setComposerMode] = useState<'post' | 'story'>('post');
  const [composerKind, setComposerKind] = useState<TransmissionKind>('update');
  const [composerText, setComposerText] = useState('');
  const [composerAccent, setComposerAccent] = useState<FlareItem['accent']>('brass');
  const [composerPoll, setComposerPoll] = useState<string[]>(['', '']);
  const [composerFile, setComposerFile] = useState<File | null>(null);
  const [composerPreviewUrl, setComposerPreviewUrl] = useState<string | null>(null);
  const [composerBusy, setComposerBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeStory, setActiveStory] = useState<FlareItem | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createTopic, setCreateTopic] = useState<UniverseTopic>('Exam Prep');
  const [createVisibility, setCreateVisibility] = useState<UniverseVisibility>('open');
  const [createDesc, setCreateDesc] = useState('');
  const [createRules, setCreateRules] = useState('Share honest progress, help kindly, zero spam.');
  const [createQuest, setCreateQuest] = useState('Complete 2 focused study blocks');
  const [createBusy, setCreateBusy] = useState(false);

  // Pinned Books form
  const [bookTitle, setBookTitle] = useState('');
  const [bookBody, setBookBody] = useState('');
  const [bookUrl, setBookUrl] = useState('');
  const [bookKind, setBookKind] = useState<ShelfItemKind>('note');
  const [questMinutesInput, setQuestMinutesInput] = useState('25');

  // External link warning sheet
  const [externalLinkWarning, setExternalLinkWarning] = useState<string | null>(null);

  // Clean preview blob URLs
  useEffect(() => {
    return () => {
      if (composerPreviewUrl && composerPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(composerPreviewUrl);
      }
    };
  }, [composerPreviewUrl]);

  // Honor external jump requests (e.g. Orbiter "Find Rivals" -> Ranks tab)
  useEffect(() => {
    if (!preferredTab) return;
    setTab(preferredTab.tab);
  }, [preferredTab?.nonce, preferredTab?.tab]);

  // Honor Focus-to-Story prefill
  useEffect(() => {
    if (!composerPrefill) return;
    if (!isSignedIn) {
      onRequireSignIn();
      onClearComposerPrefill?.();
      return;
    }
    setTab('feed');
    setComposerMode(composerPrefill.mode);
    setComposerText(composerPrefill.text);
    setComposerOpen(true);
    onClearComposerPrefill?.();
  }, [composerPrefill, isSignedIn, onClearComposerPrefill, onRequireSignIn]);

  const loadMine = useCallback(async () => {
    if (!isSignedIn) {
      feedCacheRef.current.clear();
      setMyJoined([]);
      setMyPending([]);
      setActiveUniverseId('');
      return;
    }
    try {
      const mine = await fetchMyUniverses();
      setMyJoined(mine.joined);
      setMyPending(mine.pending);
      setActiveUniverseId((prev) => {
        if (prev && mine.joined.some((u) => u.universeId === prev)) return prev;
        return mine.joined[0]?.universeId ?? '';
      });
    } catch {
      // Quiet offline handling
    }
  }, [isSignedIn]);

  const patchFeedCache = useCallback(
    (
      universeId: string,
      updater: (entry: {
        detail: UniverseDetail;
        transmissions: TransmissionItem[];
        flares: FlareItem[];
        collab: UniverseCollabSnapshot | null;
        remainingPosts: number;
        remainingFlares: number;
        keeperCount: number;
        keeperLimit: number;
      }) => {
        detail: UniverseDetail;
        transmissions: TransmissionItem[];
        flares: FlareItem[];
        collab: UniverseCollabSnapshot | null;
        remainingPosts: number;
        remainingFlares: number;
        keeperCount: number;
        keeperLimit: number;
      },
    ) => {
      const existing = feedCacheRef.current.get(universeId);
      if (existing) {
        feedCacheRef.current.set(universeId, updater(existing));
      }
    },
    [],
  );

  const loadActiveGalaxy = useCallback(
    async (universeId: string) => {
      if (!universeId || !isSignedIn) {
        setActiveDetail(null);
        setTransmissions([]);
        setFlares([]);
        setCollab(null);
        return;
      }

      // Serve cached snapshot immediately so switching or refreshing never flickers blank
      const cached = feedCacheRef.current.get(universeId);
      if (cached) {
        setActiveDetail(cached.detail);
        setTransmissions(cached.transmissions);
        setFlares(cached.flares);
        setCollab(cached.collab);
        setRemainingPosts(cached.remainingPosts);
        setRemainingFlares(cached.remainingFlares);
        setKeeperCount(cached.keeperCount);
        setKeeperLimit(cached.keeperLimit);
      } else {
        setLoadingFeed(true);
      }

      feedAbortRef.current?.abort();
      const controller = new AbortController();
      feedAbortRef.current = controller;

      try {
        const [detail, feed, collabData, cupData] = await Promise.all([
          fetchUniverseDetail(universeId),
          fetchUniverseFeed(universeId, 'all', controller.signal),
          fetchUniverseCollab(universeId),
          fetchConstellationCup().catch(() => null),
        ]);
        if (controller.signal.aborted) return;

        const nextKeeperCount = typeof feed.keeperCount === 'number' ? feed.keeperCount : 0;
        const nextKeeperLimit = typeof feed.keeperLimit === 'number' ? feed.keeperLimit : 20;

        feedCacheRef.current.set(universeId, {
          detail,
          transmissions: feed.transmissions,
          flares: feed.flares,
          collab: collabData,
          remainingPosts: feed.remainingPostsToday,
          remainingFlares: feed.remainingFlaresToday,
          keeperCount: nextKeeperCount,
          keeperLimit: nextKeeperLimit,
        });

        setActiveDetail(detail);
        setTransmissions(feed.transmissions);
        setFlares(feed.flares);
        setRemainingPosts(feed.remainingPostsToday);
        setRemainingFlares(feed.remainingFlaresToday);
        setKeeperCount(nextKeeperCount);
        setKeeperLimit(nextKeeperLimit);
        setCollab(collabData);
        if (cupData) setCup(cupData);
      } catch (err) {
        if (controller.signal.aborted) return;
        onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not load Galaxy.', 'error');
      } finally {
        if (!controller.signal.aborted) {
          setLoadingFeed(false);
        }
      }
    },
    [isSignedIn],
  );

  useEffect(() => {
    return () => {
      feedAbortRef.current?.abort();
    };
  }, []);

  const loadDiscover = useCallback(async () => {
    setLoadingDiscover(true);
    try {
      const list = await discoverUniverses({
        query: discoverQuery,
        topic: discoverTopic,
        goal: mainGoal,
        sort: 'active',
      });
      setDiscoverList(list);
    } catch {
      setDiscoverList([]);
    } finally {
      setLoadingDiscover(false);
    }
  }, [discoverQuery, discoverTopic, mainGoal]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  useEffect(() => {
    if (activeUniverseId) {
      void loadActiveGalaxy(activeUniverseId);
    }
  }, [activeUniverseId, loadActiveGalaxy]);

  useEffect(() => {
    if (tab === 'discover') {
      void loadDiscover();
    }
  }, [tab, loadDiscover]);

  const isKeeper = activeDetail?.myRole === 'keeper';
  const sortedTodayTasks = useMemo(
    () => [...todayTasks].sort((a, b) => Number(a.completed) - Number(b.completed)).slice(0, 6),
    [todayTasks],
  );

  const handleSelectImage = (file: File | null) => {
    if (composerPreviewUrl && composerPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(composerPreviewUrl);
    }
    if (!file) {
      setComposerFile(null);
      setComposerPreviewUrl(null);
      return;
    }
    if (file.size === 0) {
      onNotifyRef.current?.('That image file is empty. Pick another photo.', 'error');
      return;
    }
    setComposerFile(file);
    try {
      setComposerPreviewUrl(URL.createObjectURL(file));
    } catch {
      void readFilePreviewUrl(file)
        .then((dataUrl) => setComposerPreviewUrl(dataUrl))
        .catch(() => setComposerPreviewUrl(null));
    }
  };

  const resetComposer = () => {
    setComposerText('');
    setComposerKind('update');
    setComposerPoll(['', '']);
    handleSelectImage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmitComposer = async () => {
    if (!activeUniverseId) {
      onNotify?.('Join or create a Galaxy first.', 'info');
      return;
    }
    if (!composerText.trim() && !composerFile) {
      onNotify?.('Write a caption or attach a photo.', 'error');
      return;
    }
    setComposerBusy(true);
    try {
      let imageUrl: string | undefined;
      if (composerFile) {
        const uploaded = await uploadCommunityImage(composerFile);
        imageUrl = uploaded.url;
      }
      if (composerMode === 'story') {
        const flare = await postFlare(activeUniverseId, {
          text: composerText.trim(),
          imageUrl,
          accent: composerAccent,
        });
        setFlares((prev) => [flare, ...prev]);
        setRemainingFlares((prev) => Math.max(0, prev - 1));
        patchFeedCache(activeUniverseId, (c) => ({
          ...c,
          flares: [flare, ...c.flares],
          remainingFlares: Math.max(0, c.remainingFlares - 1),
        }));
        onNotifyRef.current?.('Story live for 48 hours.', 'success');
      } else {
        const pollOptions =
          composerKind === 'poll'
            ? composerPoll.map((o) => o.trim()).filter(Boolean)
            : undefined;
        const post = await postTransmission(activeUniverseId, {
          kind: composerKind,
          text: composerText.trim(),
          imageUrl,
          permanent: false,
          pollOptions,
        });
        setTransmissions((prev) => [post, ...prev]);
        setRemainingPosts((prev) => Math.max(0, prev - 1));
        patchFeedCache(activeUniverseId, (c) => ({
          ...c,
          transmissions: [post, ...c.transmissions],
          remainingPosts: Math.max(0, c.remainingPosts - 1),
        }));
        onNotifyRef.current?.('Posted (auto-clears in 48h unless kept).', 'success');
      }
      resetComposer();
      setComposerOpen(false);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not share.', 'error');
    } finally {
      setComposerBusy(false);
    }
  };

  const handleOpenStory = async (flare: FlareItem) => {
    setActiveStory(flare);
    if (activeUniverseId && !flare.seenBy.includes(selfLibraryId)) {
      void markFlareSeen(activeUniverseId, flare.id);
      setFlares((prev) =>
        prev.map((f) =>
          f.id === flare.id ? { ...f, seenBy: [...f.seenBy, selfLibraryId] } : f,
        ),
      );
    }
  };

  const handleDeleteStory = async (flareId: string) => {
    if (!activeUniverseId) return;
    try {
      await deleteFlare(activeUniverseId, flareId);
      setFlares((prev) => prev.filter((f) => f.id !== flareId));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        flares: c.flares.filter((f) => f.id !== flareId),
      }));
      setActiveStory(null);
      onNotifyRef.current?.('Story removed.', 'info');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not delete story.', 'error');
    }
  };

  const handleReact = async (postId: string, reaction: ReactionKind) => {
    if (!activeUniverseId) return;
    try {
      const updated = await toggleTransmissionReaction(activeUniverseId, postId, reaction);
      setTransmissions((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.map((p) => (p.id === postId ? updated : p)),
      }));
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Reaction failed.', 'error');
    }
  };

  const handleVote = async (postId: string, idx: number) => {
    if (!activeUniverseId) return;
    try {
      const updated = await voteTransmissionPoll(activeUniverseId, postId, idx);
      setTransmissions((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.map((p) => (p.id === postId ? updated : p)),
      }));
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Vote failed.', 'error');
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!activeUniverseId) return;
    const text = (commentDrafts[postId] ?? '').trim();
    if (!text) return;
    const replyTarget = replyTargets[postId];
    try {
      const updated = await addTransmissionComment(activeUniverseId, postId, text, replyTarget?.id);
      setTransmissions((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.map((p) => (p.id === postId ? updated : p)),
      }));
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setReplyTargets((prev) => ({ ...prev, [postId]: null }));
      setOpenThreads((prev) => ({ ...prev, [postId]: true }));
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Reply failed.', 'error');
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    if (!activeUniverseId) return;
    try {
      const updated = await deleteTransmissionComment(activeUniverseId, postId, commentId);
      setTransmissions((prev) => prev.map((p) => (p.id === postId ? updated : p)));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.map((p) => (p.id === postId ? updated : p)),
      }));
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not delete reply.', 'error');
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!activeUniverseId) return;
    try {
      const target = transmissions.find((p) => p.id === postId);
      await deleteTransmission(activeUniverseId, postId);
      const releasedKeeper = Boolean(target?.permanent && target.authorId === selfLibraryId);
      setTransmissions((prev) => prev.filter((p) => p.id !== postId));
      if (releasedKeeper) {
        setKeeperCount((prev) => Math.max(0, prev - 1));
      }
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.filter((p) => p.id !== postId),
        keeperCount: releasedKeeper ? Math.max(0, c.keeperCount - 1) : c.keeperCount,
      }));
      onNotifyRef.current?.('Post deleted.', 'info');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not delete post.', 'error');
    }
  };

  const handleToggleKeeper = async (post: TransmissionItem) => {
    if (!activeUniverseId) return;
    setKeeperBusyId(post.id);
    try {
      const res = await toggleTransmissionKeeper(activeUniverseId, post.id, !post.permanent);
      setTransmissions((prev) =>
        prev.map((p) => (p.id === post.id ? res.transmission : p)),
      );
      setKeeperCount(res.keeperCount);
      setKeeperLimit(res.keeperLimit);
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        transmissions: c.transmissions.map((p) => (p.id === post.id ? res.transmission : p)),
        keeperCount: res.keeperCount,
        keeperLimit: res.keeperLimit,
      }));
      if (res.transmission.permanent) {
        onKeeperSaved?.(res.keeperCount, res.keeperLimit);
        onNotifyRef.current?.(
          `Saved as Keeper (${res.keeperCount}/${res.keeperLimit}).`,
          'success',
        );
      } else {
        onNotifyRef.current?.('Keeper released — now expires in 48h.', 'info');
      }
    } catch (err) {
      onNotifyRef.current?.(
        err instanceof Error ? err.message : 'Could not update Keeper status.',
        'error',
      );
    } finally {
      setKeeperBusyId(null);
    }
  };

  const handleLogQuest = async () => {
    if (!activeUniverseId) return;
    const mins = Math.max(5, Math.min(240, Number(questMinutesInput) || 25));
    try {
      const quest = await logUniverseQuestMinutes(activeUniverseId, mins);
      setCollab((prev) => (prev ? { ...prev, quest } : prev));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        collab: c.collab ? { ...c.collab, quest } : c.collab,
      }));
      onNotifyRef.current?.(`Logged +${mins}m toward Galaxy quest.`, 'success');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not log quest.', 'error');
    }
  };

  const handleAddBook = async () => {
    if (!activeUniverseId || !bookTitle.trim()) return;
    try {
      const item = await addUniverseShelfItem(activeUniverseId, {
        kind: bookKind,
        title: bookTitle.trim(),
        body: bookBody.trim(),
        url: bookKind === 'link' ? bookUrl.trim() : undefined,
      });
      setCollab((prev) => (prev ? { ...prev, shelf: [item, ...prev.shelf] } : prev));
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        collab: c.collab ? { ...c.collab, shelf: [item, ...c.collab.shelf] } : c.collab,
      }));
      setBookTitle('');
      setBookBody('');
      setBookUrl('');
      onNotifyRef.current?.('Pinned to Galaxy Books.', 'success');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not pin book.', 'error');
    }
  };

  const handleDeleteBook = async (itemId: string) => {
    if (!activeUniverseId) return;
    try {
      await deleteUniverseShelfItem(activeUniverseId, itemId);
      setCollab((prev) =>
        prev ? { ...prev, shelf: prev.shelf.filter((i) => i.itemId !== itemId) } : prev,
      );
      patchFeedCache(activeUniverseId, (c) => ({
        ...c,
        collab: c.collab
          ? { ...c.collab, shelf: c.collab.shelf.filter((i) => i.itemId !== itemId) }
          : c.collab,
      }));
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not remove item.', 'error');
    }
  };

  const handleCreateGalaxy = async () => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    if (!createName.trim()) {
      onNotify?.('Give your Galaxy a name.', 'error');
      return;
    }
    setCreateBusy(true);
    try {
      const created = await createUniverse({
        name: createName.trim(),
        icon: 'star',
        topic: createTopic,
        tags: [createTopic.toLowerCase()],
        visibility: createVisibility,
        description: createDesc.trim() || `${createTopic} study galaxy.`,
        rules: createRules.trim(),
        firstQuestTitle: createQuest.trim(),
      });
      setCreateOpen(false);
      setCreateName('');
      setCreateDesc('');
      await loadMine();
      setActiveUniverseId(created.universeId);
      setTab('feed');
      onFirstGalaxyJoined?.(created.name);
      onNotifyRef.current?.(`${created.name} launched!`, 'success');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not create Galaxy.', 'error');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleJoinGalaxy = async (u: UniverseSummary) => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    try {
      const result = await joinUniverse(u.universeId);
      await loadMine();
      if (result.status === 'active') {
        setActiveUniverseId(u.universeId);
        setTab('feed');
        onFirstGalaxyJoined?.(u.name);
        onNotifyRef.current?.(`Joined ${u.name}!`, 'success');
      } else {
        onNotifyRef.current?.(`Join request sent to ${u.name}.`, 'info');
      }
      await loadDiscover();
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not join Galaxy.', 'error');
    }
  };

  const handleJoinByCode = async () => {
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    const code = inviteCodeInput.trim();
    if (!code) return;
    try {
      const result = await joinUniverseByCode(code);
      setInviteCodeInput('');
      await loadMine();
      setActiveUniverseId(result.universe.universeId);
      setTab('feed');
      onNotify?.(`Joined ${result.universe.name}!`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Invalid invite code.', 'error');
    }
  };

  const handleCreateInvite = async () => {
    if (!activeUniverseId) return;
    try {
      const invite = await createUniverseInvite(activeUniverseId, 7, 10);
      setActiveDetail((prev) =>
        prev ? { ...prev, invites: [invite, ...(prev.invites ?? [])] } : prev,
      );
      await navigator.clipboard?.writeText(invite.code).catch(() => undefined);
      onNotify?.(`Invite code ${invite.code} copied.`, 'success');
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Could not create invite.', 'error');
    }
  };

  const handleLeaveGalaxy = async () => {
    if (!activeUniverseId || !activeDetail) return;
    try {
      await leaveOrCancelUniverse(activeUniverseId);
      feedCacheRef.current.delete(activeUniverseId);
      await loadMine();
      onNotifyRef.current?.(`Left ${activeDetail.name}.`, 'info');
    } catch (err) {
      onNotifyRef.current?.(err instanceof Error ? err.message : 'Could not leave Galaxy.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Slim Unified Galaxies Top Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFE8DA]/90 dark:bg-[#10151F]/90 border border-[#BFAD85]/35 dark:border-[#D9B568]/16">
          {(
            [
              { id: 'feed', label: 'My Galaxy' },
              { id: 'discover', label: 'Discover' },
              { id: 'ranks', label: 'Ranks' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`galaxy-tab-${item.id}`}
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] px-3.5 rounded-lg text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#E6C16E] dark:text-[#151006]'
                    : 'text-[#4F4337] dark:text-[#B6AFA4] hover:text-[#1C261F] dark:hover:text-[#FAF4EA]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {myJoined.length > 1 && tab === 'feed' && (
            <select
              aria-label="Select Galaxy"
              value={activeUniverseId}
              onChange={(e) => setActiveUniverseId(e.target.value)}
              className="themed-input min-h-[38px] px-3 rounded-xl text-[12.5px] font-semibold max-w-[180px]"
            >
              {myJoined.map((g) => (
                <option key={g.universeId} value={g.universeId}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            data-testid="galaxy-new-post-btn"
            onClick={() => {
              if (!isSignedIn) {
                onRequireSignIn();
                return;
              }
              if (!activeUniverseId) {
                setTab('discover');
                return;
              }
              setComposerMode('post');
              setComposerOpen(true);
            }}
            className="library-dark-btn min-h-[38px] px-3.5 rounded-xl text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Post / Story</span>
          </button>
        </div>
      </div>

      {/* MY GALAXY FEED */}
      {tab === 'feed' && (
        <>
          {!isSignedIn ? (
            <div className="cosmic-glass rounded-2xl p-8 text-center space-y-3">
              <Sparkles className="w-8 h-8 mx-auto text-[#D9B568]" aria-hidden="true" />
              <h2 className="font-display text-[22px] font-semibold text-[var(--ink-strong)]">
                Enter your Galaxies
              </h2>
              <p className="text-[13.5px] text-[var(--ink-muted)] max-w-md mx-auto">
                Sign in with your Library ID to post study photos, share 48-hour check-in Stories,
                and compete in weekly Galaxy Wars.
              </p>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="library-dark-btn min-h-[42px] px-5 rounded-xl text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                Sign in / Create Library ID
              </button>
            </div>
          ) : myJoined.length === 0 ? (
            <div className="cosmic-glass rounded-2xl p-8 text-center space-y-3">
              <Sparkles className="w-8 h-8 mx-auto text-[#D9B568]" aria-hidden="true" />
              <h2 className="font-display text-[22px] font-semibold text-[var(--ink-strong)]">
                Pick your first Galaxy
              </h2>
              <p className="text-[13.5px] text-[var(--ink-muted)] max-w-md mx-auto">
                Join an open study squad or launch your own private circle to unlock photo posts,
                48h Stories, and team XP wars.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className="library-dark-btn min-h-[42px] px-5 rounded-xl text-[13px] font-semibold cursor-pointer"
                >
                  Browse Galaxies
                </button>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="library-blue-btn min-h-[42px] px-5 rounded-xl text-[13px] font-semibold cursor-pointer"
                >
                  Create Galaxy
                </button>
              </div>
              {myPending.length > 0 && (
                <p className="text-[12px] text-[var(--ink-muted)] pt-2">
                  Pending approval: {myPending.map((p) => p.name).join(', ')}
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
              {/* Main Stream: 48h Stories + Permanent Photo Posts */}
              <div className="space-y-4 min-w-0">
                {/* Active Galaxy Header Line (lean, unboxed) */}
                {activeDetail && (
                  <div className="flex items-baseline justify-between gap-3 px-0.5">
                    <div className="min-w-0">
                      <h2 className="font-display text-[22px] font-semibold text-[var(--ink-strong)] leading-tight truncate">
                        {activeDetail.name}
                      </h2>
                      <p className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums mt-0.5">
                        {activeDetail.topic} · {activeDetail.memberCount}/{activeDetail.maxMembers} members · Lv {activeDetail.level}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('discover')}
                      className="text-[12px] font-semibold text-[#D9B568] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Switch / Join
                    </button>
                  </div>
                )}

                {/* 48h Stories Ring Bar */}
                <section
                  aria-label="48-hour check-in Stories"
                  className="cosmic-glass rounded-2xl px-3.5 py-3 overflow-x-auto"
                >
                  <div className="flex items-center gap-3 min-w-max">
                    <button
                      type="button"
                      data-testid="add-story-btn"
                      onClick={() => {
                        setComposerMode('story');
                        setComposerOpen(true);
                      }}
                      className="flex flex-col items-center gap-1.5 w-16 cursor-pointer group"
                    >
                      <span className="w-14 h-14 rounded-full border-2 border-dashed border-[#D9B568]/65 flex items-center justify-center text-[#D9B568] group-hover:bg-[#D9B568]/10 transition-colors">
                        <Plus className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <span className="text-[11px] font-medium text-[var(--ink-muted)] truncate w-full text-center">
                        Story
                      </span>
                    </button>

                    {flares.map((flare) => {
                      const seen = flare.seenBy.includes(selfLibraryId);
                      const accentMeta =
                        FLARE_ACCENTS.find((a) => a.id === flare.accent) ?? FLARE_ACCENTS[0];
                      return (
                        <button
                          key={flare.id}
                          type="button"
                          onClick={() => void handleOpenStory(flare)}
                          className="flex flex-col items-center gap-1.5 w-16 cursor-pointer"
                        >
                          <span
                            className={`w-14 h-14 rounded-full p-[2px] ring-2 ${
                              seen ? 'ring-[var(--surface-border)] opacity-75' : accentMeta.ring
                            } overflow-hidden flex items-center justify-center bg-gradient-to-br ${accentMeta.bg}`}
                          >
                            {flare.imageUrl ? (
                              <img
                                src={flare.imageUrl}
                                alt={flare.authorName}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover rounded-full"
                              />
                            ) : (
                              <span className="font-display text-[17px] font-semibold text-[#FAF4EA]">
                                {flare.authorName.charAt(0).toUpperCase()}
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--ink-body)] truncate w-full text-center">
                            {flare.authorName.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}

                    {flares.length === 0 && (
                      <p className="text-[12px] text-[var(--ink-muted)] pl-1">
                        No 48h Stories yet — share a quick study check-in.
                      </p>
                    )}
                  </div>
                </section>

                {/* Permanent Photo Check-In Posts Stream */}
                {loadingFeed ? (
                  <div className="cosmic-glass rounded-2xl p-8 text-center text-[13px] text-[var(--ink-muted)]">
                    Loading Galaxy stream…
                  </div>
                ) : transmissions.length === 0 ? (
                  <div className="cosmic-glass rounded-2xl p-8 text-center space-y-2">
                    <p className="font-display text-[18px] text-[var(--ink-strong)]">
                      Quiet sky in this Galaxy
                    </p>
                    <p className="text-[12.5px] text-[var(--ink-muted)]">
                      Be the first to share a desk photo, study win, or poll.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {transmissions.map((post) => {
                      const isOpen = Boolean(openThreads[post.id]);
                      const replyTarget = replyTargets[post.id];
                      const canDelete = post.authorId === selfLibraryId || isKeeper;

                      // Organize comments into top-level and nested replies
                      const topLevel = post.comments.filter((c) => !c.replyToId);
                      const repliesByParent = new Map<string, TransmissionComment[]>();
                      for (const c of post.comments) {
                        if (c.replyToId) {
                          const arr = repliesByParent.get(c.replyToId) ?? [];
                          arr.push(c);
                          repliesByParent.set(c.replyToId, arr);
                        }
                      }

                      return (
                        <article
                          key={post.id}
                          className="cosmic-glass rounded-2xl p-4 space-y-3"
                        >
                          {/* Author Header (tappable ID / avatar → MemberCardSheet) */}
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onOpenMemberCard(post.authorId)}
                              className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
                            >
                              <span className="w-9 h-9 rounded-full bg-[#1C2A3B] border border-[#D9B568]/35 font-display text-[14px] font-semibold text-[#F5DC9B] inline-flex items-center justify-center shrink-0">
                                {post.authorName.charAt(0).toUpperCase()}
                              </span>
                              <span className="min-w-0">
                                <span className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[13.5px] font-semibold text-[var(--ink-strong)] group-hover:text-[#D9B568] truncate transition-colors">
                                    {post.authorName}
                                  </span>
                                  {post.authorRole === 'keeper' && (
                                    <Shield className="w-3.5 h-3.5 text-[#D9B568] shrink-0" aria-label="Keeper" />
                                  )}
                                </span>
                                <span className="block font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                                  {post.authorId} · {safeRelativeTime(post.createdAt)}
                                  {post.permanent
                                    ? ' · Kept'
                                    : post.expiresAt
                                      ? ` · ${formatExpiryRemaining(post.expiresAt)}`
                                      : ' · 48h'}
                                </span>
                              </span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {post.authorId === selfLibraryId && (
                                <button
                                  type="button"
                                  disabled={keeperBusyId === post.id}
                                  data-testid={`keep-post-${post.id}`}
                                  title={
                                    post.permanent
                                      ? `Release Keeper (${keeperCount}/${keeperLimit})`
                                      : `Save as permanent Keeper (${keeperCount}/${keeperLimit})`
                                  }
                                  onClick={() => void handleToggleKeeper(post)}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-mono inline-flex items-center gap-1 border cursor-pointer transition-colors disabled:opacity-50 ${
                                    post.permanent
                                      ? 'border-[#D6B97A]/55 bg-[#D6B97A]/12 text-[#D6B97A]'
                                      : 'border-[var(--surface-border)] text-[var(--ink-muted)] hover:text-[#D6B97A] hover:border-[#D6B97A]/40'
                                  }`}
                                >
                                  {post.permanent ? (
                                    <BookmarkCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>{post.permanent ? 'Kept' : 'Keep'}</span>
                                  <span className="opacity-70 tabular-nums">{keeperCount}/{keeperLimit}</span>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  aria-label="Delete post"
                                  onClick={() => void handleDeletePost(post.id)}
                                  className="p-1.5 rounded-lg text-[var(--ink-faint)] hover:text-[#F08A77] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Caption */}
                          {post.text && (
                            <p className="text-[14px] leading-relaxed text-[var(--ink-body)] whitespace-pre-wrap break-words">
                              {post.text}
                            </p>
                          )}

                          {/* Uploaded Photo */}
                          {post.imageUrl && (
                            <CommunityPhoto src={post.imageUrl} alt={`${post.authorName}'s check-in`} />
                          )}

                          {/* Poll */}
                          {post.pollOptions && post.pollOptions.length > 0 && (
                            <div className="space-y-1.5 pt-0.5">
                              {(() => {
                                const totalVotes = post.pollOptions!.reduce(
                                  (sum, o) => sum + o.voterIds.length,
                                  0,
                                );
                                return post.pollOptions!.map((opt, idx) => {
                                  const voted = opt.voterIds.includes(selfLibraryId);
                                  const pct =
                                    totalVotes === 0
                                      ? 0
                                      : Math.round((opt.voterIds.length / totalVotes) * 100);
                                  return (
                                    <button
                                      key={`${post.id}-opt-${idx}`}
                                      type="button"
                                      onClick={() => void handleVote(post.id, idx)}
                                      className={`w-full relative overflow-hidden rounded-xl border px-3 py-2 text-left text-[13px] flex items-center justify-between cursor-pointer ${
                                        voted
                                          ? 'border-[#D9B568]/65 text-[var(--ink-strong)] font-semibold'
                                          : 'border-[var(--surface-border)] text-[var(--ink-body)]'
                                      }`}
                                    >
                                      <span
                                        aria-hidden="true"
                                        className="absolute inset-y-0 left-0 bg-[#D9B568]/16"
                                        style={{ width: `${pct}%` }}
                                      />
                                      <span className="relative truncate pr-2">{opt.text}</span>
                                      <span className="relative font-mono text-[11px] tabular-nums shrink-0">
                                        {pct}%
                                      </span>
                                    </button>
                                  );
                                });
                              })()}
                            </div>
                          )}

                          {/* Reaction & Thread Toggle Row */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--surface-border)]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {REACTION_META.map((r) => {
                                const count = post.reactions[r.id]?.length ?? 0;
                                const reacted = post.reactions[r.id]?.includes(selfLibraryId);
                                return (
                                  <button
                                    key={r.id}
                                    type="button"
                                    onClick={() => void handleReact(post.id, r.id)}
                                    className={`min-h-[30px] px-2.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                      reacted
                                        ? 'bg-[#D9B568]/20 text-[#D9B568]'
                                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-strong)] hover:bg-black/5 dark:hover:bg-white/5'
                                    }`}
                                  >
                                    <span>{r.label}</span>
                                    {count > 0 && (
                                      <span className="font-mono tabular-nums">{count}</span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setOpenThreads((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                              }
                              className="min-h-[30px] px-2.5 rounded-lg text-[12px] font-semibold text-[var(--ink-muted)] hover:text-[var(--ink-strong)] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                              <span className="tabular-nums">
                                {post.comments.length}{' '}
                                {post.comments.length === 1 ? 'reply' : 'replies'}
                              </span>
                            </button>
                          </div>

                          {/* Collapsible Nested Chat Thread */}
                          {isOpen && (
                            <div className="space-y-2.5 pt-2 border-t border-[var(--surface-border)]">
                              {topLevel.length === 0 ? (
                                <p className="text-[12px] text-[var(--ink-muted)]">
                                  No replies yet. Start the thread.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {topLevel.map((comment) => {
                                    const children = repliesByParent.get(comment.id) ?? [];
                                    return (
                                      <div key={comment.id} className="space-y-1.5">
                                        <div className="flex items-start justify-between gap-2 text-[12.5px]">
                                          <div className="min-w-0">
                                            <button
                                              type="button"
                                              onClick={() => onOpenMemberCard(comment.authorId)}
                                              className="font-semibold text-[var(--ink-strong)] hover:text-[#D9B568] cursor-pointer mr-1.5"
                                            >
                                              {comment.authorName}
                                            </button>
                                            <span className="text-[var(--ink-body)] break-words">
                                              {comment.text}
                                            </span>
                                            <div className="flex items-center gap-3 mt-0.5 text-[10.5px] font-mono text-[var(--ink-faint)]">
                                              <span>{safeRelativeTime(comment.createdAt)}</span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setReplyTargets((prev) => ({
                                                    ...prev,
                                                    [post.id]: comment,
                                                  }))
                                                }
                                                className="hover:text-[#D9B568] cursor-pointer"
                                              >
                                                Reply
                                              </button>
                                              {(comment.authorId === selfLibraryId || isKeeper) && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    void handleDeleteComment(post.id, comment.id)
                                                  }
                                                  className="hover:text-[#F08A77] cursor-pointer"
                                                >
                                                  Delete
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        </div>

                                        {children.length > 0 && (
                                          <div className="pl-5 space-y-1.5 border-l border-[var(--surface-border)]">
                                            {children.map((sub) => (
                                              <div
                                                key={sub.id}
                                                className="text-[12px] flex items-start justify-between gap-2"
                                              >
                                                <div className="min-w-0">
                                                  <CornerDownRight
                                                    className="w-3 h-3 inline mr-1 text-[var(--ink-faint)]"
                                                    aria-hidden="true"
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => onOpenMemberCard(sub.authorId)}
                                                    className="font-semibold text-[var(--ink-strong)] hover:text-[#D9B568] cursor-pointer mr-1"
                                                  >
                                                    {sub.authorName}
                                                  </button>
                                                  <span className="text-[var(--ink-body)] break-words">
                                                    {sub.text}
                                                  </span>
                                                </div>
                                                {(sub.authorId === selfLibraryId || isKeeper) && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      void handleDeleteComment(post.id, sub.id)
                                                    }
                                                    className="text-[10.5px] text-[var(--ink-faint)] hover:text-[#F08A77] cursor-pointer shrink-0"
                                                  >
                                                    Del
                                                  </button>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {replyTarget && (
                                <div className="flex items-center justify-between text-[11px] text-[#D9B568] font-mono">
                                  <span>Replying to {replyTarget.authorName}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReplyTargets((prev) => ({ ...prev, [post.id]: null }))
                                    }
                                    className="cursor-pointer hover:underline"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              )}

                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={commentDrafts[post.id] ?? ''}
                                  onChange={(e) =>
                                    setCommentDrafts((prev) => ({
                                      ...prev,
                                      [post.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleAddComment(post.id);
                                    }
                                  }}
                                  maxLength={240}
                                  placeholder={
                                    replyTarget
                                      ? `Reply to ${replyTarget.authorName}…`
                                      : 'Add to thread…'
                                  }
                                  className="themed-input flex-1 min-h-[38px] px-3 rounded-xl text-[12.5px]"
                                />
                                <button
                                  type="button"
                                  aria-label="Send reply"
                                  onClick={() => void handleAddComment(post.id)}
                                  className="library-dark-btn w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer"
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
              </div>

              {/* Right Rail: Collapsible Oak Today's Shelf + Galaxy Wars + Pinned Books + Members */}
              <aside className="space-y-3 min-w-0">
                {/* Signature Warm Oak Today's Shelf Mini-Widget */}
                <section className="bookcase-frame rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setRailOpen((p) => ({ ...p, shelf: !p.shelf }))}
                    className="brass-plate w-full px-3.5 py-2 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider">
                      Today&apos;s Shelf ({todayTasks.filter((t) => t.completed).length}/{todayTasks.length})
                    </span>
                    {railOpen.shelf ? (
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                  {railOpen.shelf && (
                    <div className="bookcase-cavity p-3 space-y-1.5">
                      {sortedTodayTasks.length === 0 ? (
                        <p className="text-[12px] text-[var(--ink-muted)] py-2 text-center">
                          No books on today&apos;s shelf yet.
                        </p>
                      ) : (
                        sortedTodayTasks.map((task) => (
                          <button
                            key={task.id}
                            type="button"
                            onClick={() => onToggleTask(task.id)}
                            className="w-full text-left px-2.5 py-2 rounded-lg bg-white/80 dark:bg-[#1E1712]/90 border border-[#8E6747]/25 dark:border-[#D9B568]/20 flex items-center gap-2 cursor-pointer hover:border-[#D9B568]/50 transition-colors"
                          >
                            <span
                              className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                                task.completed
                                  ? 'bg-[#5AC485] border-[#5AC485] text-[#0D1610]'
                                  : 'border-[#8E6747]/55 dark:border-[#D9B568]/45'
                              }`}
                            >
                              {task.completed && <Check className="w-3 h-3" aria-hidden="true" />}
                            </span>
                            <span
                              className={`text-[12.5px] truncate flex-1 ${
                                task.completed
                                  ? 'line-through text-[var(--ink-faint)]'
                                  : 'text-[var(--ink-strong)] font-medium'
                              }`}
                            >
                              {task.title}
                            </span>
                            <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums shrink-0">
                              {task.time}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </section>

                {/* Collapsible Galaxy Wars (Weekly Squad XP + Quest + Constellation Cup) */}
                <section className="cosmic-glass rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setRailOpen((p) => ({ ...p, wars: !p.wars }))}
                    className="w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-strong)]">
                      <Trophy className="w-4 h-4 text-[#D9B568]" aria-hidden="true" />
                      Galaxy Wars
                    </span>
                    {railOpen.wars ? (
                      <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                    )}
                  </button>
                  {railOpen.wars && (
                    <div className="px-4 pb-4 space-y-3 border-t border-[var(--surface-border)] pt-3">
                      {/* Weekly Quest Progress */}
                      {collab?.quest && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span className="font-semibold text-[var(--ink-strong)]">Weekly Quest</span>
                            <span className="font-mono text-[var(--ink-muted)] tabular-nums">
                              {collab.quest.totalMinutes}/{collab.quest.targetMinutes}m
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-black/15 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-[#5AC485] to-[#D9B568]"
                              style={{ width: `${Math.min(100, collab.quest.progressPct)}%` }}
                            />
                          </div>
                          <div className="flex items-center gap-1.5 pt-1">
                            <input
                              type="number"
                              min={5}
                              max={240}
                              value={questMinutesInput}
                              onChange={(e) => setQuestMinutesInput(e.target.value)}
                              className="themed-input w-20 min-h-[34px] px-2 rounded-lg text-[12px] font-mono tabular-nums"
                              aria-label="Quest minutes"
                            />
                            <button
                              type="button"
                              onClick={() => void handleLogQuest()}
                              className="library-blue-btn flex-1 min-h-[34px] px-2 rounded-lg text-[12px] font-semibold cursor-pointer"
                            >
                              Log minutes
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Squad Weekly XP Board */}
                      {collab?.board && collab.board.length > 0 && (
                        <div className="space-y-1">
                          <div className="text-[10.5px] font-mono uppercase tracking-wider text-[var(--ink-muted)]">
                            Squad 7d XP
                          </div>
                          <div className="divide-y divide-[var(--surface-border)]">
                            {collab.board.slice(0, 6).map((row) => (
                              <button
                                key={row.userId}
                                type="button"
                                onClick={() => onOpenMemberCard(row.userId)}
                                className="w-full py-1.5 flex items-center justify-between text-[12.5px] cursor-pointer hover:text-[#D9B568]"
                              >
                                <span className="truncate">
                                  <span className="font-mono text-[11px] text-[var(--ink-muted)] mr-1.5 tabular-nums">
                                    #{row.rank}
                                  </span>
                                  {row.displayName}
                                </span>
                                <span className="font-mono text-[11.5px] font-semibold tabular-nums text-[#D9B568] shrink-0">
                                  {row.weeklyXp} XP
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Constellation Cup Standings */}
                      {cup && (
                        <div className="space-y-1 pt-1 border-t border-[var(--surface-border)]">
                          <div className="flex items-center justify-between text-[10.5px] font-mono text-[var(--ink-muted)]">
                            <span className="uppercase tracking-wider">Cup Standings</span>
                            <span className="tabular-nums">
                              {cup.unlocked
                                ? 'Live'
                                : `${cup.eligibleCount}/${cup.minUniverses} ready`}
                            </span>
                          </div>
                          {cup.standings.slice(0, 4).map((s) => (
                            <div
                              key={s.universeId}
                              className="flex items-center justify-between text-[12px] py-1"
                            >
                              <span className="truncate text-[var(--ink-body)]">
                                #{s.rank} {s.name}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)] shrink-0">
                                {s.avgWeeklyXp} avg
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Collapsible Pinned Books (Galaxy Shelf) */}
                <section className="cosmic-glass rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setRailOpen((p) => ({ ...p, books: !p.books }))}
                    className="w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-strong)]">
                      <BookOpen className="w-4 h-4 text-[#5AC485]" aria-hidden="true" />
                      Pinned Books ({collab?.shelf.length ?? 0})
                    </span>
                    {railOpen.books ? (
                      <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                    )}
                  </button>
                  {railOpen.books && (
                    <div className="px-4 pb-4 space-y-3 border-t border-[var(--surface-border)] pt-3">
                      {!collab?.shelf.length ? (
                        <p className="text-[12px] text-[var(--ink-muted)]">
                          No pinned resources yet.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {collab.shelf.map((item) => (
                            <div
                              key={item.itemId}
                              className="text-[12.5px] pb-2 border-b border-[var(--surface-border)] last:border-b-0 last:pb-0"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-semibold text-[var(--ink-strong)]">
                                  {item.title}
                                </span>
                                {(item.addedById === selfLibraryId || isKeeper) && (
                                  <button
                                    type="button"
                                    aria-label="Remove pinned book"
                                    onClick={() => void handleDeleteBook(item.itemId)}
                                    className="text-[var(--ink-faint)] hover:text-[#F08A77] cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                              {item.body && (
                                <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                                  {item.body}
                                </p>
                              )}
                              {item.url && (
                                <button
                                  type="button"
                                  onClick={() => setExternalLinkWarning(item.url!)}
                                  className="text-[11.5px] font-mono text-[#D9B568] hover:underline inline-flex items-center gap-1 mt-1 cursor-pointer"
                                >
                                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                  Open link
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2 pt-2 border-t border-[var(--surface-border)]">
                        <div className="flex gap-1.5">
                          {(['note', 'routine', 'link'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setBookKind(k)}
                              className={`px-2 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                                bookKind === k
                                  ? 'bg-[#D9B568]/25 text-[#D9B568]'
                                  : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {k}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={bookTitle}
                          onChange={(e) => setBookTitle(e.target.value)}
                          placeholder="Title"
                          className="themed-input w-full min-h-[34px] px-2.5 rounded-lg text-[12px]"
                        />
                        {bookKind === 'link' ? (
                          <input
                            type="url"
                            value={bookUrl}
                            onChange={(e) => setBookUrl(e.target.value)}
                            placeholder="https://…"
                            className="themed-input w-full min-h-[34px] px-2.5 rounded-lg text-[12px]"
                          />
                        ) : (
                          <input
                            type="text"
                            value={bookBody}
                            onChange={(e) => setBookBody(e.target.value)}
                            placeholder="Short note or rule"
                            className="themed-input w-full min-h-[34px] px-2.5 rounded-lg text-[12px]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => void handleAddBook()}
                          className="library-blue-btn w-full min-h-[34px] rounded-lg text-[12px] font-semibold cursor-pointer"
                        >
                          Pin to Galaxy Books
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                {/* Collapsible Members & Keeper Controls */}
                {activeDetail && (
                  <section className="cosmic-glass rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setRailOpen((p) => ({ ...p, members: !p.members }))}
                      className="w-full px-4 py-3 flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-strong)]">
                        <Users className="w-4 h-4 text-[#82C2E3]" aria-hidden="true" />
                        Members ({activeDetail.memberCount})
                      </span>
                      {railOpen.members ? (
                        <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                      )}
                    </button>
                    {railOpen.members && (
                      <div className="px-4 pb-4 space-y-3 border-t border-[var(--surface-border)] pt-3">
                        <div className="divide-y divide-[var(--surface-border)] max-h-56 overflow-y-auto">
                          {activeDetail.members.map((m) => (
                            <div
                              key={m.userId}
                              className="py-1.5 flex items-center justify-between gap-2 text-[12.5px]"
                            >
                              <button
                                type="button"
                                onClick={() => onOpenMemberCard(m.userId)}
                                className="min-w-0 text-left cursor-pointer hover:text-[#D9B568]"
                              >
                                <span className="font-medium truncate block">{m.displayName}</span>
                                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                  {m.userId} · {m.role}
                                </span>
                              </button>
                              {isKeeper && m.userId !== selfLibraryId && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${m.displayName}`}
                                  onClick={() =>
                                    void removeUniverseMember(activeDetail.universeId, m.userId).then(
                                      setActiveDetail,
                                    )
                                  }
                                  className="text-[11px] text-[#F08A77] hover:underline cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          ))}
                        </div>

                        {isKeeper && activeDetail.pendingRequests && activeDetail.pendingRequests.length > 0 && (
                          <div className="space-y-1.5 pt-2 border-t border-[var(--surface-border)]">
                            <div className="text-[10.5px] font-mono uppercase text-[var(--ink-muted)]">
                              Pending Requests
                            </div>
                            {activeDetail.pendingRequests.map((req) => (
                              <div key={req.userId} className="flex items-center justify-between gap-2 text-[12px]">
                                <span className="truncate">{req.displayName}</span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void decideUniverseRequest(
                                        activeDetail.universeId,
                                        req.userId,
                                        'accept',
                                      ).then(setActiveDetail)
                                    }
                                    className="text-[#5AC485] font-semibold cursor-pointer"
                                  >
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void decideUniverseRequest(
                                        activeDetail.universeId,
                                        req.userId,
                                        'decline',
                                      ).then(setActiveDetail)
                                    }
                                    className="text-[#F08A77] cursor-pointer"
                                  >
                                    Decline
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {isKeeper && (
                          <div className="space-y-1.5 pt-2 border-t border-[var(--surface-border)]">
                            <button
                              type="button"
                              onClick={() => void handleCreateInvite()}
                              className="library-blue-btn w-full min-h-[34px] rounded-lg text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                              Generate Invite Code
                            </button>
                            {activeDetail.invites?.filter((i) => !i.revoked).slice(0, 3).map((inv) => (
                              <div key={inv.code} className="flex items-center justify-between text-[11px] font-mono text-[var(--ink-muted)]">
                                <span>{inv.code}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void revokeUniverseInvite(activeDetail.universeId, inv.code).then(
                                      () => loadActiveGalaxy(activeDetail.universeId),
                                    )
                                  }
                                  className="text-[#F08A77] cursor-pointer"
                                >
                                  Revoke
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleLeaveGalaxy()}
                          className="w-full text-center text-[11.5px] text-[var(--ink-muted)] hover:text-[#F08A77] pt-1 cursor-pointer"
                        >
                          Leave Galaxy
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </aside>
            </div>
          )}
        </>
      )}

      {/* DISCOVER TAB */}
      {tab === 'discover' && (
        <div className="space-y-4">
          <div className="cosmic-glass rounded-2xl p-4 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--ink-faint)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={discoverQuery}
                onChange={(e) => setDiscoverQuery(e.target.value)}
                placeholder="Search Galaxies by name or topic…"
                className="themed-input w-full min-h-[40px] pl-9 pr-3 rounded-xl text-[13px]"
              />
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={inviteCodeInput}
                onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
                placeholder="Invite code"
                className="themed-input w-32 min-h-[40px] px-3 rounded-xl text-[12.5px] font-mono uppercase"
              />
              <button
                type="button"
                onClick={() => void handleJoinByCode()}
                className="library-blue-btn min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Join
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isSignedIn) {
                    onRequireSignIn();
                    return;
                  }
                  setCreateOpen(true);
                }}
                className="library-dark-btn min-h-[40px] px-3.5 rounded-xl text-[12.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                + Create
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['All', ...UNIVERSE_TOPICS].map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => setDiscoverTopic(topic)}
                className={`min-h-[32px] px-3 rounded-lg text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  discoverTopic === topic
                    ? 'bg-[#D9B568]/22 text-[#D9B568]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-strong)]'
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          {loadingDiscover ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              Searching Galaxies…
            </div>
          ) : discoverList.length === 0 ? (
            <div className="cosmic-glass rounded-2xl p-8 text-center space-y-2">
              <p className="font-display text-[18px] text-[var(--ink-strong)]">
                No matching Galaxies yet
              </p>
              <p className="text-[12.5px] text-[var(--ink-muted)]">
                Launch the first one for your study goal.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {discoverList.map((u) => (
                <article key={u.universeId} className="cosmic-glass rounded-2xl p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-[18px] font-semibold text-[var(--ink-strong)] truncate">
                        {u.name}
                      </h3>
                      {u.visibility === 'sealed' ? (
                        <Lock className="w-4 h-4 text-[var(--ink-muted)] shrink-0" aria-label="Sealed" />
                      ) : (
                        <Unlock className="w-4 h-4 text-[#5AC485] shrink-0" aria-label="Open" />
                      )}
                    </div>
                    <p className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                      {u.topic} · {u.memberCount}/{u.maxMembers} members · Lv {u.level}
                    </p>
                    <p className="text-[12.5px] text-[var(--ink-body)] line-clamp-2">
                      {u.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--surface-border)]">
                    <span className="font-mono text-[11px] text-[#5AC485] inline-flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                      {u.activeTodayCount} active today
                    </span>
                    {u.myStatus === 'active' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveUniverseId(u.universeId);
                          setTab('feed');
                        }}
                        className="library-blue-btn min-h-[34px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                      >
                        Open
                      </button>
                    ) : u.myStatus === 'pending' ? (
                      <span className="text-[12px] font-mono text-[var(--ink-muted)]">Pending</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleJoinGalaxy(u)}
                        className="library-dark-btn min-h-[34px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                      >
                        {u.visibility === 'sealed' ? 'Request' : 'Join'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PURE RANKS TAB (no Orbiter, no Borrow-a-Book) */}
      {tab === 'ranks' && <div>{leaderboardSlot}</div>}

      {/* COMPOSER SHEET (Permanent Photo Post OR 48h Story) */}
      <OverlaySheet
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title={composerMode === 'story' ? 'Share 48h Story' : 'New Galaxy Post'}
        subtitle={
          composerMode === 'story'
            ? `Expires in 48 hours · ${remainingFlares} left today`
            : `Permanent check-in · ${remainingPosts} left today`
        }
        widthClass="sm:max-w-[520px]"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/10 dark:bg-white/5">
            {(
              [
                { id: 'post', label: 'Photo Post (Permanent)' },
                { id: 'story', label: '48h Story' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setComposerMode(m.id)}
                className={`min-h-[36px] rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                  composerMode === m.id
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#E6C16E] dark:text-[#151006]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {composerMode === 'post' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {(['update', 'question', 'poll', 'achievement'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setComposerKind(k)}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold capitalize cursor-pointer ${
                    composerKind === k
                      ? 'bg-[#D9B568]/22 text-[#D9B568]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
          )}

          {composerMode === 'story' && (
            <div className="flex items-center gap-2">
              {FLARE_ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setComposerAccent(a.id)}
                  className={`px-3 py-1 rounded-lg text-[11.5px] capitalize border cursor-pointer ${
                    composerAccent === a.id
                      ? 'border-[#D9B568] text-[#D9B568] font-semibold'
                      : 'border-[var(--surface-border)] text-[var(--ink-muted)]'
                  }`}
                >
                  {a.id}
                </button>
              ))}
            </div>
          )}

          <textarea
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            maxLength={composerMode === 'story' ? 180 : 600}
            rows={3}
            placeholder={
              composerMode === 'story'
                ? 'Quick check-in (e.g. "Just finished 50m of Calculus!")'
                : 'Share what you studied, a win, or a question for your squad…'
            }
            className="themed-input w-full px-3.5 py-2.5 rounded-xl text-[13.5px] resize-none"
          />

          {composerMode === 'post' && composerKind === 'poll' && (
            <div className="space-y-1.5">
              {composerPoll.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) =>
                    setComposerPoll((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v)),
                    )
                  }
                  placeholder={`Option ${idx + 1}`}
                  className="themed-input w-full min-h-[38px] px-3 rounded-xl text-[13px]"
                />
              ))}
            </div>
          )}

          {/* Photo Picker + Preview */}
          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.avif,.bmp,.jfif"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                handleSelectImage(picked);
                // Reset so re-picking the same photo triggers onChange cleanly
                e.currentTarget.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[42px] rounded-xl border border-dashed border-[#D9B568]/45 text-[12.5px] font-semibold text-[var(--ink-body)] hover:bg-[#D9B568]/8 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 text-[#D9B568]" aria-hidden="true" />
              {composerFile ? composerFile.name : 'Add photo (JPG, PNG, WebP, GIF, AVIF)'}
            </button>
            {composerPreviewUrl && (
              <div className="relative">
                <img
                  src={composerPreviewUrl}
                  alt="Preview"
                  onError={() => {
                    if (composerFile && composerPreviewUrl.startsWith('blob:')) {
                      void readFilePreviewUrl(composerFile)
                        .then((dataUrl) => setComposerPreviewUrl(dataUrl))
                        .catch(() => setComposerPreviewUrl(null));
                    }
                  }}
                  className="w-full max-h-56 object-cover rounded-xl border border-[var(--surface-border)]"
                />
                <button
                  type="button"
                  aria-label="Remove photo"
                  onClick={() => handleSelectImage(null)}
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={composerBusy}
            onClick={() => void handleSubmitComposer()}
            className="library-dark-btn w-full min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {composerBusy
              ? 'Uploading…'
              : composerMode === 'story'
                ? 'Share 48h Story'
                : 'Publish Post'}
          </button>
        </div>
      </OverlaySheet>

      {/* STORY VIEWER MODAL */}
      <OverlaySheet
        open={Boolean(activeStory)}
        onClose={() => setActiveStory(null)}
        title={activeStory?.authorName ?? 'Story'}
        subtitle={
          activeStory
            ? `${activeStory.authorId} · ${formatExpiryRemaining(activeStory.expiresAt)}`
            : undefined
        }
        widthClass="sm:max-w-[440px]"
      >
        {activeStory && (
          <div className="space-y-4">
            {activeStory.imageUrl && (
              <CommunityPhoto src={activeStory.imageUrl} alt={activeStory.authorName} />
            )}
            {activeStory.text && (
              <p className="font-display text-[19px] leading-snug text-[var(--ink-strong)]">
                {activeStory.text}
              </p>
            )}
            <div className="flex items-center justify-between pt-2 border-t border-[var(--surface-border)]">
              <button
                type="button"
                onClick={() => {
                  const id = activeStory.authorId;
                  setActiveStory(null);
                  onOpenMemberCard(id);
                }}
                className="text-[12.5px] font-semibold text-[#D9B568] hover:underline cursor-pointer"
              >
                View {activeStory.authorName}&apos;s Card
              </button>
              {(activeStory.authorId === selfLibraryId || isKeeper) && (
                <button
                  type="button"
                  onClick={() => void handleDeleteStory(activeStory.id)}
                  className="text-[12px] text-[#F08A77] hover:underline cursor-pointer"
                >
                  Delete Story
                </button>
              )}
            </div>
          </div>
        )}
      </OverlaySheet>

      {/* CREATE GALAXY MODAL */}
      <OverlaySheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Launch a Galaxy"
        subtitle="Create a calm, focused community squad"
        widthClass="sm:max-w-[460px]"
      >
        <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {UNIVERSE_STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  setCreateTopic(tpl.topic);
                  setCreateDesc(tpl.description);
                  setCreateRules(tpl.rules);
                  setCreateQuest(tpl.firstQuestTitle);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--surface-border)] text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer hover:border-[#D9B568]/50"
              >
                {tpl.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            maxLength={40}
            placeholder="Galaxy name"
            className="themed-input w-full min-h-[40px] px-3 rounded-xl text-[13.5px]"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={createTopic}
              onChange={(e) => setCreateTopic(e.target.value as UniverseTopic)}
              className="themed-input min-h-[40px] px-2.5 rounded-xl text-[12.5px]"
            >
              {UNIVERSE_TOPICS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={createVisibility}
              onChange={(e) => setCreateVisibility(e.target.value as UniverseVisibility)}
              className="themed-input min-h-[40px] px-2.5 rounded-xl text-[12.5px]"
            >
              <option value="open">Open (Anyone joins)</option>
              <option value="sealed">Sealed (Approval / code)</option>
            </select>
          </div>
          <textarea
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value)}
            rows={2}
            placeholder="Short description"
            className="themed-input w-full px-3 py-2 rounded-xl text-[13px] resize-none"
          />
          <button
            type="button"
            disabled={createBusy}
            onClick={() => void handleCreateGalaxy()}
            className="library-dark-btn w-full min-h-[42px] rounded-xl text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
          >
            {createBusy ? 'Creating…' : 'Create Galaxy'}
          </button>
        </div>
      </OverlaySheet>

      {/* EXTERNAL LINK CONFIRMATION */}
      <OverlaySheet
        open={Boolean(externalLinkWarning)}
        onClose={() => setExternalLinkWarning(null)}
        title="Leaving Task Library"
        subtitle="Check this URL before opening it in a new tab"
        widthClass="sm:max-w-[400px]"
      >
        <div className="space-y-4">
          <p className="font-mono text-[12px] break-all text-[var(--ink-body)] p-3 rounded-xl bg-black/10 dark:bg-white/5">
            {externalLinkWarning}
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setExternalLinkWarning(null)}
              className="min-h-[38px] px-4 rounded-xl border border-[var(--surface-border)] text-[12.5px] font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <a
              href={externalLinkWarning ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setExternalLinkWarning(null)}
              className="library-dark-btn min-h-[38px] px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center"
            >
              Open link
            </a>
          </div>
        </div>
      </OverlaySheet>
    </div>
  );
}
