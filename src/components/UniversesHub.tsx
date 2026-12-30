import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Code2,
  Compass,
  Copy,
  Flame,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Search,
  Shield,
  Star,
  Sunrise,
  Trash2,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type { TaskItem, UserProfile, WorkSchedule } from '../types/assistant';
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
import { OverlaySheet } from './OverlaySheet';
import { OrbiterPanel } from './OrbiterPanel';
import { UniverseCollabPanel } from './UniverseCollabPanel';
import { UniverseFeedPanel } from './UniverseFeedPanel';
import type { FlightPlanBlock } from '../utils/orbiter';

type UniverseSegment = 'mine' | 'discover' | 'orbiter' | 'ranks';

interface UniversesHubProps {
  profile: UserProfile;
  ranksContent: ReactNode;
  existingTasks?: readonly TaskItem[];
  workSchedule?: WorkSchedule | null;
  localFallbackXp?: number;
  onJoinFocus?: () => void;
  onAddOrbitSessionToTimetable?: (session: {
    title: string;
    startAtIso: string;
    durationMinutes: number;
  }) => void;
  onConfirmFlightPlan?: (
    blocks: Array<{ title: string; time: string; durationMinutes: number; kind: FlightPlanBlock['kind'] }>,
  ) => void;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

const ICON_OPTIONS = [
  { id: 'compass', label: 'Compass', Icon: Compass },
  { id: 'book', label: 'Book', Icon: BookOpen },
  { id: 'flame', label: 'Flame', Icon: Flame },
  { id: 'code', label: 'Code', Icon: Code2 },
  { id: 'sunrise', label: 'Dawn', Icon: Sunrise },
  { id: 'star', label: 'Star', Icon: Star },
] as const;

function UniverseIcon({ icon, className = 'w-5 h-5' }: { icon: string; className?: string }) {
  const match = ICON_OPTIONS.find((opt) => opt.id === icon) ?? ICON_OPTIONS[0];
  const IconComp = match.Icon;
  return <IconComp className={className} aria-hidden="true" />;
}

export function UniversesHub({
  profile,
  ranksContent,
  existingTasks = [],
  workSchedule = null,
  localFallbackXp = 0,
  onJoinFocus,
  onAddOrbitSessionToTimetable,
  onConfirmFlightPlan,
  onNotify,
}: UniversesHubProps) {
  const [segment, setSegment] = useState<UniverseSegment>('mine');
  const [myJoined, setMyJoined] = useState<UniverseSummary[]>([]);
  const [myPending, setMyPending] = useState<UniverseSummary[]>([]);
  const [selectedUniverseId, setSelectedUniverseId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<UniverseDetail | null>(null);

  const [discoverList, setDiscoverList] = useState<UniverseSummary[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState<string>('All');
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'open' | 'sealed'>('all');
  const [sortMode, setSortMode] = useState<'active' | 'new' | 'for_you'>('active');

  const [inviteInput, setInviteInput] = useState('');
  const [loadingMine, setLoadingMine] = useState(true);
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Single-depth sheets (never stacked)
  const [detailSheetOpen, setDetailSheetOpen] = useState(false);
  const [createSheetOpen, setCreateSheetOpen] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2 | 3>(1);

  // Create Universe wizard fields
  const [draftName, setDraftName] = useState('');
  const [draftIcon, setDraftIcon] = useState('compass');
  const [draftTopic, setDraftTopic] = useState<UniverseTopic>('Exam Prep');
  const [draftTags, setDraftTags] = useState('');
  const [draftVisibility, setDraftVisibility] = useState<UniverseVisibility>('open');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftRules, setDraftRules] = useState('Show up honestly, encourage fellow Voyagers, zero spam.');
  const [draftQuest, setDraftQuest] = useState('Complete 1 focused session today');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);

  // Keeper invite creation state
  const [inviteDays, setInviteDays] = useState(7);
  const [inviteMaxUses, setInviteMaxUses] = useState(10);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    setLoadingMine(true);
    setErrorMsg(null);
    try {
      const data = await fetchMyUniverses();
      setMyJoined(data.joined);
      setMyPending(data.pending);
      setSelectedUniverseId((prev) => {
        if (prev && data.joined.some((u) => u.universeId === prev)) return prev;
        return data.joined[0]?.universeId ?? null;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load your Universes.');
    } finally {
      setLoadingMine(false);
    }
  }, []);

  const loadDiscover = useCallback(async () => {
    setLoadingDiscover(true);
    setErrorMsg(null);
    try {
      const rows = await discoverUniverses({
        query: searchQuery,
        topic: topicFilter,
        visibility: visibilityFilter,
        sort: sortMode,
        goal: profile.mainGoal,
      });
      setDiscoverList(rows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load Universes.');
    } finally {
      setLoadingDiscover(false);
    }
  }, [searchQuery, topicFilter, visibilityFilter, sortMode, profile.mainGoal]);

  const loadActiveDetail = useCallback(async (universeId: string) => {
    try {
      const detail = await fetchUniverseDetail(universeId);
      setActiveDetail(detail);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load Universe details.');
    }
  }, []);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  useEffect(() => {
    if (segment === 'discover') {
      void loadDiscover();
    }
  }, [segment, loadDiscover]);

  useEffect(() => {
    if (selectedUniverseId) {
      void loadActiveDetail(selectedUniverseId);
    } else {
      setActiveDetail(null);
    }
  }, [selectedUniverseId, loadActiveDetail]);

  const currentUniverse = useMemo(
    () => myJoined.find((u) => u.universeId === selectedUniverseId) ?? myJoined[0] ?? null,
    [myJoined, selectedUniverseId],
  );

  const openCreateWizard = () => {
    setDetailSheetOpen(false);
    setCreateStep(1);
    setDraftName('');
    setDraftIcon('compass');
    setDraftTopic('Exam Prep');
    setDraftTags('');
    setDraftVisibility('open');
    setDraftDescription('');
    setDraftRules('Show up honestly, encourage fellow Voyagers, zero spam.');
    setDraftQuest('Complete 1 focused session today');
    setCreateError('');
    setCreateSheetOpen(true);
  };

  const applyTemplate = (templateId: string) => {
    const tpl = UNIVERSE_STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setDraftName(tpl.label);
    setDraftIcon(tpl.icon);
    setDraftTopic(tpl.topic);
    setDraftDescription(tpl.description);
    setDraftRules(tpl.rules);
    setDraftQuest(tpl.firstQuestTitle);
    setCreateError('');
  };

  const handleCreateSubmit = async () => {
    if (draftName.trim().length < 2) {
      setCreateError('Give your Universe a name (2+ characters).');
      setCreateStep(1);
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const created = await createUniverse({
        name: draftName.trim(),
        icon: draftIcon,
        topic: draftTopic,
        tags: draftTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        visibility: draftVisibility,
        description: draftDescription.trim(),
        rules: draftRules.trim(),
        firstQuestTitle: draftQuest.trim(),
      });
      setCreateSheetOpen(false);
      await loadMine();
      setSelectedUniverseId(created.universeId);
      setActiveDetail(created);
      setSegment('mine');
      onNotify?.('Universe created', `You are Keeper of ${created.name}.`, 'emerald');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not create Universe.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (uni: UniverseSummary) => {
    setBusyId(uni.universeId);
    try {
      const res = await joinUniverse(uni.universeId);
      await Promise.all([loadMine(), loadDiscover()]);
      if (res.status === 'active') {
        setSelectedUniverseId(uni.universeId);
        setSegment('mine');
        onNotify?.('Joined Universe', `Welcome to ${uni.name}.`, 'emerald');
      } else {
        onNotify?.('Request sent', `Waiting for the Keeper of ${uni.name} to approve.`, 'indigo');
      }
    } catch (err) {
      onNotify?.('Could not join', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = inviteInput.trim().toUpperCase();
    if (!code) return;
    setBusyId('code');
    try {
      const res = await joinUniverseByCode(code);
      setInviteInput('');
      await Promise.all([loadMine(), loadDiscover()]);
      if (res.status === 'active') {
        setSelectedUniverseId(res.universe.universeId);
        setSegment('mine');
        onNotify?.('Joined via invite', `Welcome to ${res.universe.name}.`, 'emerald');
      } else {
        onNotify?.(
          'Request sent',
          `${res.universe.name} is Sealed — waiting for Keeper approval.`,
          'indigo',
        );
      }
    } catch (err) {
      onNotify?.('Invite error', err instanceof Error ? err.message : 'Invalid code.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeaveOrCancel = async (universeId: string, name: string, pendingOnly = false) => {
    setBusyId(universeId);
    try {
      await leaveOrCancelUniverse(universeId);
      setDetailSheetOpen(false);
      await Promise.all([loadMine(), segment === 'discover' ? loadDiscover() : Promise.resolve()]);
      onNotify?.(
        pendingOnly ? 'Request cancelled' : 'Left Universe',
        pendingOnly ? `Cancelled request to ${name}.` : `Updated membership for ${name}.`,
        'indigo',
      );
    } catch (err) {
      onNotify?.('Action blocked', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecision = async (userId: string, decision: 'accept' | 'decline') => {
    if (!activeDetail) return;
    setBusyId(userId);
    try {
      const updated = await decideUniverseRequest(activeDetail.universeId, userId, decision);
      setActiveDetail(updated);
      await loadMine();
      onNotify?.(
        decision === 'accept' ? 'Voyager accepted' : 'Request declined',
        undefined,
        decision === 'accept' ? 'emerald' : 'indigo',
      );
    } catch (err) {
      onNotify?.('Could not review', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!activeDetail) return;
    setBusyId(userId);
    try {
      const updated = await removeUniverseMember(activeDetail.universeId, userId);
      setActiveDetail(updated);
      await loadMine();
      onNotify?.('Voyager removed', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Could not remove', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateInvite = async () => {
    if (!activeDetail) return;
    setBusyId('new-invite');
    try {
      await createUniverseInvite(activeDetail.universeId, inviteDays, inviteMaxUses);
      const refreshed = await fetchUniverseDetail(activeDetail.universeId);
      setActiveDetail(refreshed);
      onNotify?.('Invite created', `Expires in ${inviteDays}d · max ${inviteMaxUses} uses.`, 'emerald');
    } catch (err) {
      onNotify?.('Invite error', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeInvite = async (code: string) => {
    if (!activeDetail) return;
    setBusyId(code);
    try {
      await revokeUniverseInvite(activeDetail.universeId, code);
      const refreshed = await fetchUniverseDetail(activeDetail.universeId);
      setActiveDetail(refreshed);
      onNotify?.('Invite revoked', code, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Could not revoke.', 'amber');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyInvite = (code: string) => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const isKeeper = activeDetail?.myRole === 'keeper';

  return (
    <div data-testid="universes-hub" className="flex flex-col gap-5">
      {/* Header + Single-Row Segments */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Universes
            </h1>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92]">
              Study communities (max 50 Voyagers). Open joins instantly; Sealed requires Keeper approval.
            </p>
          </div>
          {segment !== 'ranks' && segment !== 'orbiter' && (
            <button
              type="button"
              data-testid="universes-create-btn"
              onClick={openCreateWizard}
              className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Universe</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Universes sections"
          className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#EFE6D6] dark:bg-[#14171D] border border-[#BFAD85]/40 dark:border-white/10"
        >
          {(
            [
              { id: 'mine', label: 'My Universe', shortLabel: 'Universe' },
              { id: 'discover', label: 'Discover', shortLabel: 'Discover' },
              { id: 'orbiter', label: 'Orbiter', shortLabel: 'Orbiter' },
              { id: 'ranks', label: 'Ranks', shortLabel: 'Ranks' },
            ] as Array<{ id: UniverseSegment; label: string; shortLabel: string }>
          ).map((item) => {
            const active = segment === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`universes-tab-${item.id}`}
                onClick={() => setSegment(item.id)}
                className={`min-h-[44px] px-1.5 sm:px-2 rounded-lg text-[12px] sm:text-[13px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                    : 'text-[#5C5044] dark:text-[#B0A28E] hover:text-[#1C261F] dark:hover:text-[#F4ECE0]'
                }`}
              >
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="themed-card rounded-2xl p-4 text-[13px] text-[#A63A2B] dark:text-[#F2A391]"
        >
          {errorMsg}
        </div>
      )}

      {/* Segment 1: My Universe */}
      {segment === 'mine' && (
        <div className="flex flex-col gap-4">
          {loadingMine ? (
            <div className="themed-card rounded-2xl p-6 text-[13.5px] text-[#6E6050] dark:text-[#A99F92]">
              Loading your Universes...
            </div>
          ) : myJoined.length === 0 ? (
            <div className="themed-card rounded-2xl px-6 py-12 text-center flex flex-col items-center gap-3">
              <Compass className="w-8 h-8 text-[#8E6747] dark:text-[#D9B568]" aria-hidden="true" />
              <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                No Universe joined yet
              </h2>
              <p className="text-[13px] text-[#5E5144] dark:text-[#A99F92] max-w-md">
                Join an Open or Sealed study community from Discover, or launch your own Universe as Keeper.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSegment('discover')}
                  className="library-blue-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
                >
                  Browse Discover
                </button>
                <button
                  type="button"
                  onClick={openCreateWizard}
                  className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
                >
                  Create Universe
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Universe Picker when joined > 1 */}
              {myJoined.length > 1 && (
                <div className="flex items-center gap-2">
                  <label htmlFor="universe-picker" className="text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                    Active Universe
                  </label>
                  <select
                    id="universe-picker"
                    value={selectedUniverseId ?? ''}
                    onChange={(e) => setSelectedUniverseId(e.target.value)}
                    className="themed-input min-h-[44px] px-3 rounded-xl text-[13.5px]"
                  >
                    {myJoined.map((u) => (
                      <option key={u.universeId} value={u.universeId}>
                        {u.name} ({u.memberCount}/{u.maxMembers})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Themed Universe Banner (Tap opens single details sheet) */}
              {currentUniverse && (
                <button
                  type="button"
                  data-testid="universe-banner-btn"
                  onClick={() => setDetailSheetOpen(true)}
                  className="themed-card rounded-2xl p-5 sm:p-6 text-left w-full flex flex-col gap-3 hover:border-[#1D4A2E]/35 dark:hover:border-[#D9B568]/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-12 h-12 rounded-2xl bg-[#1D4A2E] dark:bg-[#23201B] dark:border dark:border-[#D9B568]/35 text-[#FAF6EE] dark:text-[#F5DC9B] inline-flex items-center justify-center shrink-0">
                        <UniverseIcon icon={currentUniverse.icon} className="w-6 h-6" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                          {currentUniverse.topic} · Level {currentUniverse.level} ·{' '}
                          {currentUniverse.visibility === 'sealed' ? 'Sealed' : 'Open'}
                        </p>
                        <h2 className="font-display text-[24px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                          {currentUniverse.name}
                        </h2>
                      </div>
                    </div>
                    <span className="font-mono text-[12px] font-semibold text-[#1D4A2E] dark:text-[#6BCB92] whitespace-nowrap shrink-0">
                      {currentUniverse.memberCount}/{currentUniverse.maxMembers}
                    </span>
                  </div>

                  {currentUniverse.description && (
                    <p className="text-[13.5px] text-[#4F4337] dark:text-[#C8BCAE] leading-relaxed">
                      {currentUniverse.description}
                    </p>
                  )}

                  <div className="pt-3 border-t border-[#8E6747]/14 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#5E5144] dark:text-[#A99F92]">
                    <span>
                      Quest: <strong className="text-[#1C261F] dark:text-[#F4ECE0]">{currentUniverse.firstQuestTitle}</strong>
                    </span>
                    <span className="font-semibold text-[#1D4A2E] dark:text-[#D9B568]">
                      Tap for Voyagers, Rules{currentUniverse.myRole === 'keeper' ? ', Requests & Invites' : ''} →
                    </span>
                  </div>
                </button>
              )}

              {currentUniverse && (
                <UniverseCollabPanel
                  universeId={currentUniverse.universeId}
                  myLibraryId={profile.libraryId ?? ''}
                  isKeeper={currentUniverse.myRole === 'keeper'}
                  onJoinFocus={onJoinFocus}
                  onAddOrbitSessionToTimetable={onAddOrbitSessionToTimetable}
                  onNotify={onNotify}
                />
              )}

              {currentUniverse && (
                <UniverseFeedPanel
                  universeId={currentUniverse.universeId}
                  myLibraryId={profile.libraryId}
                  isKeeper={currentUniverse.myRole === 'keeper'}
                  onNotify={onNotify}
                />
              )}
            </>
          )}

          {/* Pending Requests List */}
          {myPending.length > 0 && (
            <section className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
              <h3 className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                Pending Sealed Requests
              </h3>
              {myPending.map((uni) => (
                <div
                  key={uni.universeId}
                  className="flex items-center justify-between gap-3 py-2 border-t border-[#8E6747]/12 dark:border-white/10 first:border-t-0"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {uni.name}
                    </p>
                    <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92]">
                      Requested · Waiting for Keeper approval
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === uni.universeId}
                    onClick={() => void handleLeaveOrCancel(uni.universeId, uni.name, true)}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5E5144] dark:text-[#C8BCAE] text-[12.5px] font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {/* Segment 2: Discover */}
      {segment === 'discover' && (
        <div className="flex flex-col gap-4">
          {/* Search + Filters */}
          <div className="themed-card rounded-2xl p-4 flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="relative sm:col-span-2">
                <Search
                  className="w-4 h-4 text-[#7E6C59] dark:text-[#9A8F82] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Universes by name or tag..."
                  className="themed-input w-full min-h-[44px] pl-10 pr-3.5 rounded-xl text-[13.5px]"
                />
              </div>
              <select
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px]"
              >
                <option value="All">All topics</option>
                {UNIVERSE_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort Universes"
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as 'active' | 'new' | 'for_you')}
                className="themed-input min-h-[44px] px-3 rounded-xl text-[13px]"
              >
                <option value="active">Most active</option>
                <option value="new">Newest</option>
                <option value="for_you">For you</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
              <div className="flex items-center gap-1.5">
                {(['all', 'open', 'sealed'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={visibilityFilter === v}
                    onClick={() => setVisibilityFilter(v)}
                    className={`min-h-[38px] px-3 rounded-lg text-[12px] font-semibold cursor-pointer capitalize ${
                      visibilityFilter === v
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] dark:bg-[#D9B568] dark:text-[#17110A]'
                        : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5C5044] dark:text-[#B0A28E]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <form onSubmit={(e) => void handleJoinByCode(e)} className="flex items-center gap-2">
                <input
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                  placeholder="Invite code"
                  aria-label="Universe invite code"
                  className="themed-input w-32 min-h-[40px] px-3 rounded-xl font-mono text-[12px]"
                />
                <button
                  type="submit"
                  disabled={busyId === 'code' || !inviteInput.trim()}
                  className="library-blue-btn min-h-[40px] px-3 rounded-xl text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Use Code
                </button>
              </form>
            </div>
          </div>

          {loadingDiscover ? (
            <div className="themed-card rounded-2xl p-6 text-[13.5px] text-[#6E6050] dark:text-[#A99F92]">
              Discovering Universes...
            </div>
          ) : discoverList.length === 0 ? (
            <div className="themed-card rounded-2xl px-6 py-12 text-center flex flex-col items-center gap-2.5">
              <Users className="w-7 h-7 text-[#8E6747] dark:text-[#D9B568]" aria-hidden="true" />
              <p className="font-display text-[20px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                No Universes found
              </p>
              <p className="text-[13px] text-[#5E5144] dark:text-[#A99F92] max-w-sm">
                Be the first Keeper to launch a community for your goal or try clearing your filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {discoverList.map((uni) => (
                <article
                  key={uni.universeId}
                  data-testid={`universe-card-${uni.universeId}`}
                  className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-[#EFE8DA] dark:bg-[#23201B] text-[#1D4A2E] dark:text-[#D9B568] inline-flex items-center justify-center shrink-0">
                          <UniverseIcon icon={uni.icon} className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-display text-[19px] leading-tight font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                            {uni.name}
                          </h3>
                          <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92] flex items-center gap-1">
                            {uni.visibility === 'sealed' ? (
                              <Lock className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Globe className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>
                              {uni.visibility === 'sealed' ? 'Sealed' : 'Open'} · {uni.topic} · Lv {uni.level}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[11.5px] font-semibold text-[#5E5144] dark:text-[#C8BCAE] whitespace-nowrap">
                        {uni.memberCount}/{uni.maxMembers}
                      </span>
                    </div>
                    {uni.description && (
                      <p className="text-[13px] text-[#4F4337] dark:text-[#C8BCAE] line-clamp-2">
                        {uni.description}
                      </p>
                    )}
                    {uni.tags.length > 0 && (
                      <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#9A8F82]">
                        {uni.tags.map((t) => `#${t}`).join(' ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#8E6747]/12 dark:border-white/10">
                    <span className="text-[11.5px] text-[#6E6050] dark:text-[#9A8F82]">
                      {uni.activeTodayCount} Voyagers active
                    </span>
                    {uni.myStatus === 'active' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUniverseId(uni.universeId);
                          setSegment('mine');
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-[#E7F2EB] dark:bg-[#14271D] text-[#1D4A2E] dark:text-[#6BCB92] text-[12.5px] font-semibold cursor-pointer"
                      >
                        Open
                      </button>
                    ) : uni.myStatus === 'pending' ? (
                      <button
                        type="button"
                        disabled={busyId === uni.universeId}
                        onClick={() => void handleLeaveOrCancel(uni.universeId, uni.name, true)}
                        className="min-h-[44px] px-4 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[#5E5144] dark:text-[#C8BCAE] text-[12.5px] font-semibold cursor-pointer"
                      >
                        Requested
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === uni.universeId || uni.memberCount >= uni.maxMembers}
                        onClick={() => void handleJoin(uni)}
                        className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {uni.memberCount >= uni.maxMembers
                          ? 'Full'
                          : uni.visibility === 'sealed'
                            ? 'Request'
                            : 'Join'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Segment 3: Ranks (existing Constellation Leaderboard preserved intact) */}
      {segment === 'orbiter' && (
        <OrbiterPanel
          existingTasks={existingTasks}
          workSchedule={workSchedule}
          localFallbackXp={localFallbackXp}
          onJumpToRanks={() => setSegment('ranks')}
          onConfirmFlightPlan={(blocks) => onConfirmFlightPlan?.(blocks)}
          onNotify={onNotify}
        />
      )}

      {segment === 'ranks' && <div>{ranksContent}</div>}

      {/* Single Sheet: Universe Details (Voyagers, Requests & Invites, Rules) */}
      <OverlaySheet
        open={detailSheetOpen && Boolean(activeDetail)}
        title={activeDetail?.name ?? 'Universe'}
        subtitle={
          activeDetail
            ? `${activeDetail.topic} · ${activeDetail.visibility === 'sealed' ? 'Sealed' : 'Open'} · ${activeDetail.memberCount}/${activeDetail.maxMembers} Voyagers`
            : undefined
        }
        onClose={() => setDetailSheetOpen(false)}
      >
        {activeDetail && (
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-1.5">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                Rules &amp; First Quest
              </h3>
              <p className="text-[13.5px] text-[#3E3328] dark:text-[#DCD3C7] leading-relaxed">
                {activeDetail.rules}
              </p>
              <p className="text-[12.5px] text-[#1D4A2E] dark:text-[#6BCB92] font-medium">
                Quest: {activeDetail.firstQuestTitle}
              </p>
            </section>

            {/* Keeper-only Pending Requests */}
            {isKeeper && (activeDetail.pendingRequests?.length ?? 0) > 0 && (
              <section className="flex flex-col gap-2 pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                  Pending Join Requests ({activeDetail.pendingRequests?.length})
                </h3>
                {activeDetail.pendingRequests?.map((req) => (
                  <div key={req.userId} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {req.displayName}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === req.userId}
                        onClick={() => void handleDecision(req.userId, 'accept')}
                        className="min-h-[40px] px-3 rounded-lg bg-[#1D4A2E] text-white text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.userId}
                        onClick={() => void handleDecision(req.userId, 'decline')}
                        className="min-h-[40px] px-3 rounded-lg bg-[#FBEAE5] dark:bg-[#331B17] text-[#A63A2B] dark:text-[#F2A391] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Keeper-only Invite Codes */}
            {isKeeper && (
              <section className="flex flex-col gap-2.5 pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-[#1D4A2E] dark:text-[#D9B568]" aria-hidden="true" />
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                    Expiring Invite Codes
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Invite expiry days"
                    value={inviteDays}
                    onChange={(e) => setInviteDays(Number(e.target.value))}
                    className="themed-input min-h-[40px] px-2.5 rounded-lg text-[12.5px]"
                  >
                    <option value={1}>1 day</option>
                    <option value={7}>7 days</option>
                    <option value={30}>30 days</option>
                  </select>
                  <select
                    aria-label="Invite max uses"
                    value={inviteMaxUses}
                    onChange={(e) => setInviteMaxUses(Number(e.target.value))}
                    className="themed-input min-h-[40px] px-2.5 rounded-lg text-[12.5px]"
                  >
                    <option value={1}>1 use</option>
                    <option value={5}>5 uses</option>
                    <option value={10}>10 uses</option>
                    <option value={25}>25 uses</option>
                  </select>
                  <button
                    type="button"
                    disabled={busyId === 'new-invite'}
                    onClick={() => void handleCreateInvite()}
                    className="library-blue-btn min-h-[40px] px-3 rounded-lg text-[12.5px] font-semibold cursor-pointer"
                  >
                    New Code
                  </button>
                </div>
                {(activeDetail.invites ?? []).map((inv) => (
                  <div
                    key={inv.code}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF4E8] dark:bg-[#1E222A] px-3 py-2 text-[12px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#1C261F] dark:text-[#F5DC9B]">
                        {inv.code}
                      </span>
                      <span className="ml-2 text-[#6E6050] dark:text-[#A99F92]">
                        {inv.usesCount}/{inv.maxUses} used
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Copy invite code ${inv.code}`}
                        onClick={() => handleCopyInvite(inv.code)}
                        className="w-9 h-9 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                      >
                        {copiedCode === inv.code ? (
                          <Check className="w-3.5 h-3.5 text-[#1D4A2E] dark:text-[#6BCB92]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label={`Revoke invite code ${inv.code}`}
                        onClick={() => void handleRevokeInvite(inv.code)}
                        className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* Voyagers Roster */}
            <section className="flex flex-col gap-2 pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
              <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E6050] dark:text-[#A99F92]">
                Voyagers ({activeDetail.members.length})
              </h3>
              {activeDetail.members.map((m) => (
                <div key={m.userId} className="flex items-center justify-between gap-2 py-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    {m.role === 'keeper' && (
                      <Shield className="w-4 h-4 text-[#B99242] dark:text-[#D9B568] shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-[13.5px] font-medium text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {m.displayName}
                    </span>
                    <span className="text-[11px] text-[#6E6050] dark:text-[#A99F92] capitalize">
                      {m.role}
                    </span>
                  </div>
                  {isKeeper && m.role !== 'keeper' && (
                    <button
                      type="button"
                      disabled={busyId === m.userId}
                      aria-label={`Remove ${m.displayName}`}
                      onClick={() => void handleRemoveMember(m.userId)}
                      className="w-10 h-10 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                    >
                      <UserMinus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </section>

            {/* Leave / Close */}
            <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10">
              <button
                type="button"
                disabled={busyId === activeDetail.universeId}
                onClick={() => void handleLeaveOrCancel(activeDetail.universeId, activeDetail.name, false)}
                className="min-h-[44px] w-full rounded-xl bg-[#FBEAE5] dark:bg-[#331B17] text-[#A63A2B] dark:text-[#F2A391] text-[13px] font-semibold cursor-pointer"
              >
                {isKeeper ? 'Close Universe (when empty)' : 'Leave Universe'}
              </button>
            </div>
          </div>
        )}
      </OverlaySheet>

      {/* Single Sheet: 3-Step Create Universe Wizard */}
      <OverlaySheet
        open={createSheetOpen}
        title="Create Universe"
        subtitle={`Step ${createStep} of 3`}
        onClose={() => setCreateSheetOpen(false)}
        footer={
          <div className="flex items-center gap-2">
            {createStep > 1 ? (
              <button
                type="button"
                onClick={() => setCreateStep((prev) => (prev === 3 ? 2 : 1))}
                className="library-blue-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
              >
                Back
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCreateSheetOpen(false)}
                className="library-blue-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold cursor-pointer"
              >
                Cancel
              </button>
            )}
            {createStep < 3 ? (
              <button
                type="button"
                onClick={() => {
                  if (createStep === 1 && draftName.trim().length < 2) {
                    setCreateError('Give your Universe a name (2+ characters).');
                    return;
                  }
                  setCreateError('');
                  setCreateStep((prev) => (prev === 1 ? 2 : 3));
                }}
                className="library-dark-btn flex-1 min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer"
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                disabled={creating}
                data-testid="create-universe-submit-btn"
                onClick={() => void handleCreateSubmit()}
                className="library-dark-btn flex-1 min-h-[44px] rounded-xl text-[13.5px] font-semibold cursor-pointer disabled:opacity-60"
              >
                {creating ? 'Creating...' : 'Launch Universe'}
              </button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {createStep === 1 && (
            <>
              <div className="flex flex-col gap-1.5">
                <p className="text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                  Starter templates
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {UNIVERSE_STARTER_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl.id)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[#3E3328] dark:text-[#E8DFD2] text-[12px] font-semibold cursor-pointer hover:bg-[#E5DCCB] dark:hover:bg-[#262B35]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>Universe name</span>
                <input
                  type="text"
                  maxLength={48}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="e.g. Dawn Focus Collective"
                  className="themed-input min-h-[44px] px-3.5 rounded-xl text-[14px]"
                />
              </label>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                  Emblem icon
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {ICON_OPTIONS.map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={draftIcon === id}
                      onClick={() => setDraftIcon(id)}
                      className={`min-h-[44px] rounded-xl border inline-flex items-center justify-center gap-1.5 text-[12.5px] font-semibold cursor-pointer ${
                        draftIcon === id
                          ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#D9B568] dark:text-[#17110A] dark:border-[#D9B568]'
                          : 'bg-white dark:bg-[#1E222A] border-[#BFAD85]/45 dark:border-white/10 text-[#3E3328] dark:text-[#E8DFD2]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {createStep === 2 && (
            <>
              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>Topic</span>
                <select
                  value={draftTopic}
                  onChange={(e) => setDraftTopic(e.target.value as UniverseTopic)}
                  className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
                >
                  {UNIVERSE_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  aria-pressed={draftVisibility === 'open'}
                  onClick={() => setDraftVisibility('open')}
                  className={`min-h-[72px] p-3 rounded-xl border text-left cursor-pointer ${
                    draftVisibility === 'open'
                      ? 'bg-[#E7F2EB] dark:bg-[#14271D] border-[#1D4A2E] dark:border-[#4FA975]'
                      : 'bg-white dark:bg-[#1E222A] border-[#BFAD85]/40 dark:border-white/10'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] flex items-center gap-1.5">
                    <Globe className="w-4 h-4" aria-hidden="true" />
                    Open
                  </p>
                  <p className="text-[11px] text-[#5E5144] dark:text-[#A99F92] mt-1">
                    Anyone can join instantly
                  </p>
                </button>
                <button
                  type="button"
                  aria-pressed={draftVisibility === 'sealed'}
                  onClick={() => setDraftVisibility('sealed')}
                  className={`min-h-[72px] p-3 rounded-xl border text-left cursor-pointer ${
                    draftVisibility === 'sealed'
                      ? 'bg-[#EFE8DA] dark:bg-[#23201B] border-[#8E6747] dark:border-[#D9B568]'
                      : 'bg-white dark:bg-[#1E222A] border-[#BFAD85]/40 dark:border-white/10'
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] flex items-center gap-1.5">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    Sealed
                  </p>
                  <p className="text-[11px] text-[#5E5144] dark:text-[#A99F92] mt-1">
                    Requires Keeper approval
                  </p>
                </button>
              </div>

              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>Tags (comma separated, max 5)</span>
                <input
                  type="text"
                  value={draftTags}
                  onChange={(e) => setDraftTags(e.target.value)}
                  placeholder="jee, deep-work, dawn"
                  className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>Short description</span>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="What is this Universe working toward?"
                  className="themed-input px-3.5 py-2.5 rounded-xl text-[13.5px]"
                />
              </label>
            </>
          )}

          {createStep === 3 && (
            <>
              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>Universe rules</span>
                <textarea
                  rows={3}
                  maxLength={400}
                  value={draftRules}
                  onChange={(e) => setDraftRules(e.target.value)}
                  className="themed-input px-3.5 py-2.5 rounded-xl text-[13.5px]"
                />
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-semibold text-[#5E5144] dark:text-[#A99F92]">
                <span>First shared Quest</span>
                <input
                  type="text"
                  maxLength={80}
                  value={draftQuest}
                  onChange={(e) => setDraftQuest(e.target.value)}
                  className="themed-input min-h-[44px] px-3.5 rounded-xl text-[13.5px]"
                />
              </label>
            </>
          )}

          {createError && (
            <p role="alert" className="text-[12.5px] font-medium text-[#A63A2B] dark:text-[#F2A391]">
              {createError}
            </p>
          )}
        </div>
      </OverlaySheet>
    </div>
  );
}
