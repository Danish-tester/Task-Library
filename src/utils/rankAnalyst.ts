import type { SaturnStyle } from '../types/assistant';
import {
  DAILY_XP_CAP,
  XP_LEDGER_FORMULA,
  computeLegacyLevel,
  getNextBatchTier,
  resolveBatchForXp,
  type DynamicBatchThresholds,
} from './leaderboard';
import type { XpSummaryPayload } from './leaderboardClient';

export interface RankSnapshotForSaturn {
  seasonXp: number;
  legacyXp: number;
  todayXp: number;
  remainingToday: number;
  dailyCap: number;
  batchTitle: string;
  batchRoman: string;
  legacyLevel: number;
  legacyTitle: string;
  weeklyXp: number;
  orbitRank: number | null;
  orbitDivision: string;
  nextTierTitle: string | null;
  xpToNextTier: number;
  seasonCountdownLabel: string;
  weekCountdownLabel: string;
  topRivalName?: string | null;
  topRivalGapXp?: number | null;
}

export interface RankAnalysisReport {
  snapshot: RankSnapshotForSaturn;
  daysToNextTierAtCap: number;
  daysToNextTierSteady: number;
  headline: string;
  nextBestMove: string;
  suggestedFocusMinutes: number;
  promptSummary: string;
}

export function buildRankAnalysisReport(input: {
  xpSummary: XpSummaryPayload | null;
  fallbackSeasonXp: number;
  fallbackLegacyXp?: number;
  weeklyXp: number;
  orbitRank: number | null;
  orbitDivision?: string;
  seasonCountdownLabel: string;
  weekCountdownLabel: string;
  dynamicThresholds?: DynamicBatchThresholds | null;
  topRival?: { name: string; xp: number } | null;
  openGapsCount?: number;
}): RankAnalysisReport {
  const seasonXp = Math.max(0, Math.floor(input.xpSummary?.seasonXp ?? input.fallbackSeasonXp));
  const legacyXp = Math.max(
    seasonXp,
    Math.floor(input.xpSummary?.legacyXp ?? input.fallbackLegacyXp ?? seasonXp),
  );
  const dailyCap = input.xpSummary?.dailyCap ?? DAILY_XP_CAP;
  const todayXp = Math.max(0, Math.floor(input.xpSummary?.todayXp ?? 0));
  const remainingToday = Math.max(0, input.xpSummary?.remainingToday ?? dailyCap - todayXp);
  const weeklyXp = Math.max(0, Math.floor(input.weeklyXp));

  const batch = resolveBatchForXp(seasonXp, input.dynamicThresholds);
  const nextInfo = getNextBatchTier(seasonXp, input.dynamicThresholds);
  const legacy = computeLegacyLevel(legacyXp);

  const daysToNextTierAtCap =
    nextInfo.next && nextInfo.remainingXp > 0
      ? Math.ceil(nextInfo.remainingXp / dailyCap)
      : 0;
  const daysToNextTierSteady =
    nextInfo.next && nextInfo.remainingXp > 0
      ? Math.ceil(nextInfo.remainingXp / 100)
      : 0;

  const topRivalGapXp = input.topRival ? Math.round(input.topRival.xp - seasonXp) : null;

  const snapshot: RankSnapshotForSaturn = {
    seasonXp,
    legacyXp,
    todayXp,
    remainingToday,
    dailyCap,
    batchTitle: batch.title,
    batchRoman: batch.roman,
    legacyLevel: legacy.level,
    legacyTitle: legacy.title,
    weeklyXp,
    orbitRank: input.orbitRank,
    orbitDivision: input.orbitDivision || 'Open Orbit',
    nextTierTitle: nextInfo.next?.title ?? null,
    xpToNextTier: nextInfo.remainingXp,
    seasonCountdownLabel: input.seasonCountdownLabel,
    weekCountdownLabel: input.weekCountdownLabel,
    topRivalName: input.topRival?.name ?? null,
    topRivalGapXp,
  };

  let headline = `${batch.batchNumber ? `Batch ${batch.roman} · ${batch.title}` : batch.title} (${seasonXp} Season XP · Legacy Lv.${legacy.level})`;
  if (input.orbitRank !== null) {
    headline += ` · Orbit Race #${input.orbitRank}`;
  }

  let nextBestMove: string;
  let suggestedFocusMinutes = 0;

  if (input.xpSummary && remainingToday <= 0) {
    nextBestMove = `Daily ledger cap reached (${todayXp}/${dailyCap} XP). Protect your streak today and rest — your next XP window opens at 00:00 UTC.`;
  } else if (nextInfo.next) {
    const focusXpBudget = Math.min(remainingToday, nextInfo.remainingXp, XP_LEDGER_FORMULA.focusMaxPerEventXp);
    suggestedFocusMinutes = Math.max(25, Math.min(50, Math.ceil((focusXpBudget * XP_LEDGER_FORMULA.focusMinutesPerXp) / 5) * 5));
    nextBestMove = `${nextInfo.remainingXp} XP to ${nextInfo.next.title} (~${daysToNextTierAtCap}d at cap). A ${suggestedFocusMinutes}m focus block earns +${Math.min(remainingToday, Math.floor(suggestedFocusMinutes / XP_LEDGER_FORMULA.focusMinutesPerXp))} XP today.`;
  } else {
    suggestedFocusMinutes = 25;
    nextBestMove = `You hold the top tier (${batch.title}). Keep a steady rhythm to defend your #1 Orbit Race position (${input.weekCountdownLabel}).`;
  }

  const parts = [
    `Season: ${seasonXp} XP (${batch.title}, ${input.seasonCountdownLabel})`,
    `Daily Ledger: ${todayXp}/${dailyCap} XP (${remainingToday} left today UTC)`,
    `Legacy: Lv.${legacy.level} ${legacy.title} (${legacyXp} all-time XP)`,
    `Orbit Race: ${input.orbitRank !== null ? `#${input.orbitRank} in ${snapshot.orbitDivision}` : 'unranked'} (${weeklyXp} 7d XP, ${input.weekCountdownLabel})`,
  ];
  if (nextInfo.next) {
    parts.push(`Next Tier: ${nextInfo.next.title} in ${nextInfo.remainingXp} XP (~${daysToNextTierAtCap}d at cap)`);
  }
  if (input.topRival && topRivalGapXp !== null) {
    parts.push(
      topRivalGapXp > 0
        ? `Rival ${input.topRival.name}: ${topRivalGapXp} XP ahead (~${Math.ceil(topRivalGapXp / dailyCap)}d at cap)`
        : `Rival ${input.topRival.name}: you lead by ${Math.abs(topRivalGapXp)} XP`,
    );
  }
  if (typeof input.openGapsCount === 'number') {
    parts.push(`Open Timetable gaps today: ${input.openGapsCount}`);
  }

  return {
    snapshot,
    daysToNextTierAtCap,
    daysToNextTierSteady,
    headline,
    nextBestMove,
    suggestedFocusMinutes,
    promptSummary: parts.join(' | '),
  };
}

/**
 * Deterministic local reply for rank / XP / Orbit Race questions (works offline too).
 */
export function analyzeRankQuestion(
  question: string,
  snap: RankSnapshotForSaturn,
  style: SaturnStyle = 'buddy',
): string {
  const lower = question.toLowerCase();
  const isMentor = style === 'mentor';

  if (/\b(rival|catch|behind|ahead|flight plan|orbiter)\b/.test(lower) && snap.topRivalName && typeof snap.topRivalGapXp === 'number') {
    if (snap.topRivalGapXp > 0) {
      const days = Math.ceil(snap.topRivalGapXp / snap.dailyCap);
      return isMentor
        ? `You trail ${snap.topRivalName} by ${snap.topRivalGapXp} Season XP. At the ${snap.dailyCap} XP/day ledger cap that is ~${days} day${days === 1 ? '' : 's'} of steady work. Open Universes → Orbiter to preview a clash-checked Flight Plan.`
        : `${snap.topRivalName} is ${snap.topRivalGapXp} XP ahead right now — totally reachable in about ${days} day${days === 1 ? '' : 's'} at the ${snap.dailyCap} XP/day cap! Check Universes → Orbiter for a Flight Plan.`;
    }
    const lead = Math.abs(snap.topRivalGapXp);
    return isMentor
      ? `You lead ${snap.topRivalName} by ${lead} Season XP. Keep completing core goals and focus sprints to hold your orbit.`
      : `Nice work — you're ${lead} XP ahead of ${snap.topRivalName}! Stay steady to protect your spot.`;
  }

  if (/\b(cap|left today|remaining|daily)\b/.test(lower)) {
    if (snap.remainingToday <= 0) {
      return isMentor
        ? `You have reached today's ${snap.dailyCap} XP ledger cap (${snap.todayXp}/${snap.dailyCap}). Rest well — your next earning window resets at 00:00 UTC.`
        : `You maxed out today's ${snap.dailyCap}/${snap.dailyCap} XP cap! Time to protect your energy until the 00:00 UTC reset.`;
    }
    return isMentor
      ? `Today's ledger stands at ${snap.todayXp}/${snap.dailyCap} XP, leaving ${snap.remainingToday} XP available. Tasks earn +10, Goals +18, Streak +15, and Focus +1 XP per 2 minutes.`
      : `You've earned ${snap.todayXp}/${snap.dailyCap} XP today with ${snap.remainingToday} XP still open before 00:00 UTC. A 50-minute Focus session adds +25 XP!`;
  }

  if (/\b(legacy|all[- ]?time|level)\b/.test(lower)) {
    return `Your Legacy Level is Lv.${snap.legacyLevel} (${snap.legacyTitle}) with ${snap.legacyXp.toLocaleString()} all-time XP. Unlike monthly Season XP, Legacy Level never resets.`;
  }

  const nextLine = snap.nextTierTitle
    ? `${snap.xpToNextTier} XP from ${snap.nextTierTitle} (~${Math.ceil(snap.xpToNextTier / snap.dailyCap)}d at cap)`
    : `currently holding the top tier (${snap.batchTitle})`;
  const orbitLine = snap.orbitRank !== null ? `Orbit Race #${snap.orbitRank} (${snap.weeklyXp} 7d XP)` : `${snap.weeklyXp} 7d XP in Orbit Race`;

  return isMentor
    ? `Rank check: ${snap.batchTitle} at ${snap.seasonXp} Season XP (${nextLine}). Today's ledger is ${snap.todayXp}/${snap.dailyCap} XP, Legacy is Lv.${snap.legacyLevel} (${snap.legacyTitle}), and you sit at ${orbitLine}. Season ends in ${snap.seasonCountdownLabel}.`
    : `Here's your cosmic snapshot: ${snap.batchTitle} (${snap.seasonXp} XP, ${nextLine}), ${snap.todayXp}/${snap.dailyCap} XP today, Legacy Lv.${snap.legacyLevel} (${snap.legacyTitle}), and ${orbitLine}. You've got ${snap.seasonCountdownLabel} left this season!`;
}
