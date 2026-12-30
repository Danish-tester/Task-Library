import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Clock,
  Compass,
  Flame,
  Navigation,
  RefreshCw,
  Shield,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import type { TaskItem, WorkSchedule } from '../types/assistant';
import type { PublicLeaderboardEntry } from '../utils/leaderboard';
import type { XpSummaryPayload } from '../utils/leaderboardClient';
import {
  buildFlightPlan,
  detectBlockClashes,
  getOrbitWeekCountdown,
  type FlightPlanBlock,
  type OrbitRaceStanding,
  type OrbitWeekCountdown,
} from '../utils/orbiter';
import {
  fetchBinaryStars,
  fetchConstellationCup,
  removeBinaryStar,
  requestOrAcceptBinaryStar,
  sendBinaryStarNudge,
  type BinaryStarCandidate,
  type BinaryStarView,
  type ConstellationCupSnapshot,
} from '../utils/universeCollabClient';
import { OverlaySheet } from './OverlaySheet';

interface RivalWithShield extends PublicLeaderboardEntry {
  orbitShieldActive?: boolean;
}

interface OrbiterSummaryApiResponse {
  ok: true;
  weekCountdown: OrbitWeekCountdown;
  dailyCapXp: number;
  standings: OrbitRaceStanding[];
  selfLibraryId: string | null;
  selfEntry: PublicLeaderboardEntry | null;
  rivals: RivalWithShield[];
  selfXpSummary: XpSummaryPayload | null;
}

export interface OrbiterPanelProps {
  existingTasks: readonly TaskItem[];
  workSchedule?: WorkSchedule | null;
  localFallbackXp: number;
  onJumpToRanks: () => void;
  onConfirmFlightPlan: (blocks: Array<{ title: string; time: string; durationMinutes: number; kind: FlightPlanBlock['kind'] }>) => void;
  onNotify?: (title: string, detail?: string, tone?: 'emerald' | 'amber' | 'indigo') => void;
}

export function OrbiterPanel({
  existingTasks,
  workSchedule,
  localFallbackXp,
  onJumpToRanks,
  onConfirmFlightPlan,
  onNotify,
}: OrbiterPanelProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weekCountdown, setWeekCountdown] = useState<OrbitWeekCountdown>(() => getOrbitWeekCountdown());
  const [standings, setStandings] = useState<OrbitRaceStanding[]>([]);
  const [rivals, setRivals] = useState<RivalWithShield[]>([]);
  const [selfEntry, setSelfEntry] = useState<PublicLeaderboardEntry | null>(null);
  const [selfXpSummary, setSelfXpSummary] = useState<XpSummaryPayload | null>(null);
  const [dailyCapXp, setDailyCapXp] = useState(160);
  const [selectedRivalId, setSelectedRivalId] = useState<string | null>(null);

  // Single-depth Flight Plan preview sheet (never auto-adds until Confirm)
  const [planOpen, setPlanOpen] = useState(false);
  const [draftBlocks, setDraftBlocks] = useState<FlightPlanBlock[]>([]);

  // Phase 10: Binary Stars & Constellation Cup
  const [binaryPairs, setBinaryPairs] = useState<BinaryStarView[]>([]);
  const [binaryCandidates, setBinaryCandidates] = useState<BinaryStarCandidate[]>([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [cup, setCup] = useState<ConstellationCupSnapshot | null>(null);
  const [collabBusy, setCollabBusy] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You are offline. Reconnect to load live Orbit Race standings and rivals.');
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/orbiter/summary', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('Could not load Orbit Race data.');
      const data = (await res.json()) as OrbiterSummaryApiResponse;
      if (!data.ok) throw new Error('Could not load Orbit Race data.');
      setWeekCountdown(data.weekCountdown);
      setStandings(Array.isArray(data.standings) ? data.standings : []);
      setRivals(Array.isArray(data.rivals) ? data.rivals : []);
      setSelfEntry(data.selfEntry ?? null);
      setSelfXpSummary(data.selfXpSummary ?? null);
      setDailyCapXp(data.dailyCapXp || 160);
      setSelectedRivalId((prev) => {
        if (prev && data.rivals.some((r) => r.libraryId === prev)) return prev;
        return data.rivals[0]?.libraryId ?? null;
      });
      // Load Constellation Cup (public) and Binary Stars (signed-in) in parallel
      const [cupRes, binaryRes] = await Promise.allSettled([
        fetchConstellationCup(),
        data.selfLibraryId ? fetchBinaryStars() : Promise.resolve({ pairs: [], candidates: [] }),
      ]);
      if (cupRes.status === 'fulfilled') setCup(cupRes.value);
      if (binaryRes.status === 'fulfilled') {
        setBinaryPairs(binaryRes.value.pairs);
        setBinaryCandidates(binaryRes.value.candidates);
        setSelectedCandidateId((prev) =>
          prev && binaryRes.value.candidates.some((c) => c.libraryId === prev)
            ? prev
            : binaryRes.value.candidates[0]?.libraryId ?? '',
        );
      }
    } catch {
      setError('Could not load live Orbit Race standings right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handlePairBinaryStar = async (targetLibraryId: string) => {
    if (!targetLibraryId) return;
    setCollabBusy(`pair-${targetLibraryId}`);
    try {
      await requestOrAcceptBinaryStar(targetLibraryId);
      const refreshed = await fetchBinaryStars();
      setBinaryPairs(refreshed.pairs);
      setBinaryCandidates(refreshed.candidates);
      setSelectedCandidateId(refreshed.candidates[0]?.libraryId ?? '');
      onNotify?.('Binary Star updated', undefined, 'emerald');
    } catch (err) {
      onNotify?.('Binary Star error', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setCollabBusy(null);
    }
  };

  const handleNudgePartner = async (partnerId: string, partnerName: string) => {
    setCollabBusy(`nudge-${partnerId}`);
    try {
      await sendBinaryStarNudge(partnerId);
      setBinaryPairs((prev) =>
        prev.map((p) => (p.partnerId === partnerId ? { ...p, nudgedToday: true } : p)),
      );
      onNotify?.('Gentle nudge sent', `Sent one daily check-in to ${partnerName}.`, 'emerald');
    } catch (err) {
      onNotify?.('Could not nudge', err instanceof Error ? err.message : 'Try again.', 'amber');
    } finally {
      setCollabBusy(null);
    }
  };

  const handleRemoveBinaryStar = async (partnerId: string) => {
    setCollabBusy(`rm-${partnerId}`);
    try {
      await removeBinaryStar(partnerId);
      const refreshed = await fetchBinaryStars();
      setBinaryPairs(refreshed.pairs);
      setBinaryCandidates(refreshed.candidates);
      setSelectedCandidateId(refreshed.candidates[0]?.libraryId ?? '');
      onNotify?.('Binary Star removed', undefined, 'indigo');
    } catch (err) {
      onNotify?.('Error', err instanceof Error ? err.message : 'Could not remove.', 'amber');
    } finally {
      setCollabBusy(null);
    }
  };

  const activeRival = useMemo(
    () => rivals.find((r) => r.libraryId === selectedRivalId) ?? rivals[0] ?? null,
    [rivals, selectedRivalId],
  );

  const selfSeasonXp = selfXpSummary?.seasonXp ?? selfEntry?.xp ?? localFallbackXp;
  const selfWeeklyXp = selfEntry?.weeklyXp ?? 0;

  const planPreview = useMemo(() => {
    if (!activeRival) return null;
    return buildFlightPlan({
      selfXp: selfSeasonXp,
      rivalXp: activeRival.xp,
      rivalId: activeRival.libraryId,
      rivalName: activeRival.name,
      existingTasks,
      workSchedule: workSchedule ?? null,
    });
  }, [activeRival, selfSeasonXp, existingTasks, workSchedule]);

  const openFlightPlan = () => {
    if (!planPreview) return;
    setDraftBlocks(planPreview.blocks);
    setPlanOpen(true);
  };

  const updateBlockTime = (blockId: string, nextTime: string) => {
    setDraftBlocks((prev) =>
      prev.map((block) =>
        block.id === blockId
          ? {
              ...block,
              time: nextTime,
              clash: detectBlockClashes(nextTime, block.durationMinutes, existingTasks),
            }
          : block,
      ),
    );
  };

  const handleConfirmPlan = () => {
    if (draftBlocks.length === 0) return;
    onConfirmFlightPlan(
      draftBlocks.map((b) => ({
        title: b.title,
        time: b.time,
        durationMinutes: b.durationMinutes,
        kind: b.kind,
      })),
    );
    setPlanOpen(false);
    onNotify?.(
      'Flight Plan added to Timetable',
      `${draftBlocks.length} catch-up blocks scheduled.`,
      'emerald',
    );
  };

  const anyDraftClash = draftBlocks.some((b) => b.clash.hasClash);
  const myStanding = selfEntry
    ? standings.find((s) => s.entry.libraryId === selfEntry.libraryId) ?? null
    : null;

  return (
    <div data-testid="orbiter-panel" className="flex flex-col gap-5">
      {/* Error / Loading States */}
      {error && (
        <div role="alert" className="themed-card rounded-2xl p-4 flex items-center justify-between gap-3">
          <p className="text-[13px] text-[#A63A2B] dark:text-[#F2A391]">{error}</p>
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="min-h-[44px] px-3 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[12.5px] font-semibold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Section 1: Orbit Race (Weekly League) */}
      <section aria-label="Orbit Race weekly league" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Orbit Race · Weekly League</span>
            </p>
            <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5">
              7-Day Ledger Standings
            </h2>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5">
              Scored strictly from verified ledger XP (cap {dailyCapXp} XP/day). Resets Monday 00:00 UTC.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              data-testid="orbit-week-countdown"
              className="font-mono text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#F5DC9B]"
            >
              {weekCountdown.label}
            </span>
            <button
              type="button"
              aria-label="Refresh Orbit Race"
              onClick={() => void loadSummary()}
              disabled={loading}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#E8DFD1] inline-flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </div>

        {myStanding && (
          <div className="rounded-xl bg-[#1D4A2E]/8 dark:bg-[#D9B568]/10 border border-[#1D4A2E]/20 dark:border-[#D9B568]/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
            <span className="font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              Your orbit: #{myStanding.rank} · {myStanding.division}
            </span>
            <span className="font-mono font-semibold text-[#1D4A2E] dark:text-[#F5CE6B] tabular-nums">
              {myStanding.weeklyXp} 7d XP
              {myStanding.gapToNextAbove > 0 ? ` · ${myStanding.gapToNextAbove} XP behind #${myStanding.rank - 1}` : ' · Leading'}
            </span>
          </div>
        )}

        {loading && standings.length === 0 ? (
          <p className="text-[13px] text-[#6E6050] dark:text-[#A99F92] py-4">Loading weekly Orbit Race...</p>
        ) : standings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#BFAD85]/55 dark:border-white/15 p-5 text-center">
            <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">No racers yet this week</p>
            <p className="text-[12px] text-[#6E6050] dark:text-[#A99F92] mt-1">
              Sign in and complete tasks or focus sessions to start the weekly Orbit Race.
            </p>
          </div>
        ) : (
          <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
            {standings.slice(0, 10).map((row) => (
              <div
                key={row.entry.libraryId}
                data-testid="orbit-race-row"
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg font-mono text-[12px] font-bold inline-flex items-center justify-center shrink-0 ${
                      row.rank === 1
                        ? 'bg-[#F5CE6B] text-[#1D1504]'
                        : 'bg-[#EFE8DA] dark:bg-[#1E222A] text-[#4F4337] dark:text-[#E8DFD1]'
                    }`}
                  >
                    #{row.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                      {row.entry.name}
                      {row.entry.isSelf ? ' (You)' : ''}
                    </p>
                    <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                      {row.division}
                      {row.zone === 'promote' ? ' · Promotion zone' : row.zone === 'focus' ? ' · Keep pace' : ''}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-[13px] font-bold text-[#1D4A2E] dark:text-[#FFE7A3] tabular-nums shrink-0">
                  {row.weeklyXp} XP
                </span>
              </div>
            ))}
          </div>
        )}
        {standings.length > 0 && standings.length < 6 && (
          <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
            Open Orbit is active with {standings.length} real {standings.length === 1 ? 'member' : 'members'}. Apex, Rising, and Voyager divisions unlock automatically at 6 active racers.
          </p>
        )}
      </section>

      {/* Section 2: Rival Orbiter & Flight Plan */}
      <section aria-label="Rival Orbiter" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Rival Orbiter · Head-to-Head</span>
            </p>
            <h2 className="font-display text-[22px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] leading-tight mt-0.5">
              Track Rivals &amp; Build a Flight Plan
            </h2>
          </div>
          <button
            type="button"
            onClick={onJumpToRanks}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[12.5px] font-semibold text-[#1C261F] dark:text-[#E8DFD1] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>Find Rivals</span>
          </button>
        </div>

        {rivals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#BFAD85]/55 dark:border-white/15 p-6 text-center flex flex-col items-center gap-2">
            <Navigation className="w-6 h-6 text-[#8E6747] dark:text-[#D9B568]" aria-hidden="true" />
            <p className="text-[14px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
              No rivals followed yet
            </p>
            <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] max-w-md">
              Follow another Voyager on Constellation Ranks to compare progress side-by-side and generate a clash-checked catch-up Flight Plan.
            </p>
          </div>
        ) : (
          <>
            {/* Rival Picker */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {rivals.map((rival) => {
                const active = activeRival?.libraryId === rival.libraryId;
                return (
                  <button
                    key={rival.libraryId}
                    type="button"
                    data-testid={`orbiter-rival-${rival.libraryId}`}
                    onClick={() => setSelectedRivalId(rival.libraryId)}
                    className={`min-h-[44px] px-3.5 rounded-xl text-[12.5px] font-semibold shrink-0 cursor-pointer border transition-colors ${
                      active
                        ? 'bg-[#1D4A2E] text-[#FAF6EE] border-[#1D4A2E] dark:bg-[#D9B568] dark:text-[#17110A] dark:border-[#D9B568]'
                        : 'bg-[#FAF6EE] dark:bg-[#161B25] text-[#4F4337] dark:text-[#C8BCAE] border-[#BFAD85]/45 dark:border-white/10'
                    }`}
                  >
                    {rival.name}
                  </button>
                );
              })}
            </div>

            {activeRival && planPreview && (
              <div className="rounded-2xl bg-[#FAF6EE] dark:bg-[#161B25] border border-[#BFAD85]/40 dark:border-white/10 p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-[19px] font-semibold text-[#1C261F] dark:text-[#F4ECE0]">
                      You vs {activeRival.name}
                    </p>
                    <p className="text-[12px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                      {activeRival.libraryId} · {activeRival.batchTitle}
                    </p>
                  </div>
                  {activeRival.orbitShieldActive && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[11px] font-semibold text-[#5E5144] dark:text-[#D9B568]">
                      <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                      Orbit Shield on
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
                  <div className="rounded-xl bg-white/70 dark:bg-black/25 p-2.5">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6E6050] dark:text-[#9A8F82]">Season XP Gap</span>
                    <span className="font-mono font-bold text-[#1C261F] dark:text-[#FFE7A3]">
                      {selfSeasonXp - activeRival.xp >= 0 ? `+${selfSeasonXp - activeRival.xp}` : selfSeasonXp - activeRival.xp} XP
                    </span>
                  </div>
                  <div className="rounded-xl bg-white/70 dark:bg-black/25 p-2.5">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6E6050] dark:text-[#9A8F82]">7d Orbit XP</span>
                    <span className="font-mono font-bold text-[#1C261F] dark:text-[#7CE0A6]">
                      {selfWeeklyXp} vs {activeRival.weeklyXp ?? 0}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white/70 dark:bg-black/25 p-2.5">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6E6050] dark:text-[#9A8F82] inline-flex items-center gap-1">
                      <Flame className="w-3 h-3" aria-hidden="true" />
                      Streak
                    </span>
                    <span className="font-mono font-bold text-[#1C261F] dark:text-[#FFBE9F]">
                      {selfEntry?.activeStreak ?? 0}d vs {activeRival.activeStreak}d
                    </span>
                  </div>
                  <div className="rounded-xl bg-white/70 dark:bg-black/25 p-2.5">
                    <span className="block text-[10px] uppercase tracking-wider text-[#6E6050] dark:text-[#9A8F82] inline-flex items-center gap-1">
                      <Timer className="w-3 h-3" aria-hidden="true" />
                      Focus
                    </span>
                    <span className="font-mono font-bold text-[#1C261F] dark:text-[#9ED3FF]">
                      {selfEntry?.focusMinutes ?? 0}m vs {activeRival.focusMinutes}m
                    </span>
                  </div>
                </div>

                {activeRival.orbitShieldActive && (
                  <p className="text-[11.5px] text-[#6E6050] dark:text-[#A99F92]">
                    {activeRival.name} has Orbit Shield enabled — their Transmissions and Stardust Notes stay hidden from rivals, while Flares remain visible.
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#8E6747]/15 dark:border-white/10">
                  <p className="text-[12.5px] text-[#4F4337] dark:text-[#C8BCAE]">
                    {planPreview.alreadyAhead
                      ? `You are currently ahead of ${activeRival.name}. Preview a maintenance Flight Plan to hold your lead.`
                      : `${planPreview.xpGap} XP behind — ~${planPreview.maxPaceDays}d at 160 XP/day cap (${planPreview.steadyPaceDays}d steady).`}
                  </p>
                  <button
                    type="button"
                    data-testid="open-flight-plan-btn"
                    onClick={openFlightPlan}
                    className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Navigation className="w-4 h-4" aria-hidden="true" />
                    <span>Build Flight Plan</span>
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Section 3: Binary Stars (Mutual Accountability, max 2 partners) */}
      <section aria-label="Binary Stars" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Binary Stars · Mutual Partners ({binaryPairs.length}/2)</span>
          </p>
          <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5">
            Pair with up to 2 Voyagers for a shared streak and 1 gentle nudge per day.
          </p>
        </div>

        {!selfEntry ? (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            Sign in with your Library ID to request or accept Binary Star partners.
          </p>
        ) : (
          <>
            {binaryPairs.length > 0 && (
              <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
                {binaryPairs.map((pair) => (
                  <div key={pair.pairKey} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                        {pair.partnerName}
                      </p>
                      <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                        {pair.status === 'active'
                          ? `Mutual · Shared streak ${pair.sharedStreak}d`
                          : pair.direction === 'incoming'
                            ? 'Incoming request — accept to pair'
                            : 'Request sent — waiting for mutual accept'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pair.direction === 'incoming' && (
                        <button
                          type="button"
                          disabled={collabBusy === `pair-${pair.partnerId}`}
                          onClick={() => void handlePairBinaryStar(pair.partnerId)}
                          className="min-h-[38px] px-3 rounded-lg bg-[#1D4A2E] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Accept
                        </button>
                      )}
                      {pair.status === 'active' && (
                        <button
                          type="button"
                          disabled={pair.nudgedToday || collabBusy === `nudge-${pair.partnerId}`}
                          onClick={() => void handleNudgePartner(pair.partnerId, pair.partnerName)}
                          className="min-h-[38px] px-3 rounded-lg bg-[#EFE8DA] dark:bg-[#1E222A] text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{pair.nudgedToday ? 'Nudged today' : 'Nudge'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Remove Binary Star ${pair.partnerName}`}
                        disabled={collabBusy === `rm-${pair.partnerId}`}
                        onClick={() => void handleRemoveBinaryStar(pair.partnerId)}
                        className="w-9 h-9 rounded-lg text-[#A63A2B] dark:text-[#F2A391] hover:bg-[#FBEAE5] dark:hover:bg-[#331B17] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {binaryPairs.length < 2 && binaryCandidates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <select
                  aria-label="Choose a Binary Star partner"
                  value={selectedCandidateId}
                  onChange={(e) => setSelectedCandidateId(e.target.value)}
                  className="themed-input flex-1 min-w-[180px] min-h-[42px] px-3 rounded-xl text-[13px]"
                >
                  {binaryCandidates.map((c) => (
                    <option key={c.libraryId} value={c.libraryId}>
                      {c.name} ({c.activeStreak}d streak)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedCandidateId || collabBusy !== null}
                  onClick={() => void handlePairBinaryStar(selectedCandidateId)}
                  className="library-blue-btn min-h-[42px] px-3.5 rounded-xl text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Send Request
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Section 4: Constellation Cup (Average Weekly XP per Active Member) */}
      <section aria-label="Constellation Cup" className="themed-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6E6050] dark:text-[#D9B568] inline-flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Constellation Cup · Inter-Universe</span>
          </p>
          <p className="text-[12.5px] text-[#5E5144] dark:text-[#A99F92] mt-0.5">
            {cup?.unlocked
              ? 'Scored by average 7-day XP per active member.'
              : `Unlocks at ${cup?.minUniverses ?? 4} eligible Universes with ${cup?.minActivePerUniverse ?? 5}+ active members each (${cup?.eligibleCount ?? 0}/${cup?.minUniverses ?? 4} ready).`}
          </p>
        </div>

        {cup && cup.standings.length > 0 ? (
          <div className="flex flex-col divide-y divide-[#8E6747]/12 dark:divide-white/10">
            {cup.standings.slice(0, 6).map((row) => (
              <div key={row.universeId} className="py-2 flex items-center justify-between gap-2 text-[13px]">
                <div className="min-w-0">
                  <p className="font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                    #{row.rank} {row.name}
                  </p>
                  <p className="text-[11px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                    {row.activeMembers}/{cup.minActivePerUniverse} active · {row.topic}
                  </p>
                </div>
                <span className="font-mono font-bold text-[#1D4A2E] dark:text-[#FFE7A3] tabular-nums shrink-0">
                  {row.avgWeeklyXp} avg XP
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-[#6E6050] dark:text-[#A99F92]">
            No Universes qualify yet. Create or grow active Universes to compete for the Cup.
          </p>
        )}
      </section>

      {/* Single-Depth Flight Plan Preview Sheet */}
      {planOpen && activeRival && planPreview && (
        <OverlaySheet
          open={planOpen}
          onClose={() => setPlanOpen(false)}
          title={`Flight Plan vs ${activeRival.name}`}
          subtitle={
            planPreview.alreadyAhead
              ? 'Preview maintenance blocks before adding to your Timetable.'
              : `${planPreview.xpGap} XP gap · ${planPreview.maxPaceDays}d at 160 XP/day cap. Nothing is added until you confirm.`
          }
        >
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            {anyDraftClash && (
              <div
                role="alert"
                className="rounded-xl bg-[#A63A2B]/12 border border-[#A63A2B]/35 px-3.5 py-2.5 flex items-start gap-2 text-[12.5px] text-[#A63A2B] dark:text-[#F5A89C]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  One or more suggested times overlap your current Timetable. Adjust the start time below or confirm anyway.
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {draftBlocks.map((block) => (
                <div
                  key={block.id}
                  data-testid="flight-plan-block"
                  className={`rounded-xl p-3 border flex flex-col gap-2 ${
                    block.clash.hasClash
                      ? 'border-[#A63A2B]/45 bg-[#A63A2B]/6'
                      : 'border-[#BFAD85]/40 dark:border-white/10 bg-[#FAF6EE] dark:bg-[#161B25]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#1C261F] dark:text-[#F4ECE0] truncate">
                        {block.title}
                      </p>
                      <p className="text-[11.5px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                        {block.durationMinutes} min · est. +{block.estimatedXp} XP
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11.5px] font-mono shrink-0">
                      <Clock className="w-3.5 h-3.5 text-[#6E6050]" aria-hidden="true" />
                      <input
                        type="time"
                        aria-label={`Start time for ${block.title}`}
                        value={block.time}
                        onChange={(e) => updateBlockTime(block.id, e.target.value)}
                        className="themed-input min-h-[38px] px-2 rounded-lg text-[12px]"
                      />
                    </label>
                  </div>
                  {block.clash.hasClash && (
                    <p className="text-[11.5px] text-[#A63A2B] dark:text-[#F5A89C]">
                      Overlaps: {block.clash.clashTitles.join(', ')}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[#8E6747]/15 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-mono text-[#6E6050] dark:text-[#A99F92]">
                Est. total: +{draftBlocks.reduce((s, b) => s + b.estimatedXp, 0)} XP today
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlanOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#EFE8DA] dark:bg-[#1E222A] text-[13px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="confirm-flight-plan-btn"
                  onClick={handleConfirmPlan}
                  className="library-dark-btn min-h-[44px] px-4 rounded-xl text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Confirm &amp; Add</span>
                </button>
              </div>
            </div>
          </div>
        </OverlaySheet>
      )}
    </div>
  );
}
