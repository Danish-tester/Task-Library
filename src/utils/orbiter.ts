import type { TaskItem, WorkSchedule } from '../types/assistant';
import { DAILY_XP_CAP, XP_LEDGER_FORMULA, type PublicLeaderboardEntry } from './leaderboard';
import { findDayTimeGaps, minutesToTime24, time24ToMinutes } from './planner';

export interface OrbitWeekCountdown {
  endsAtIso: string;
  daysLeft: number;
  hoursLeft: number;
  label: string;
}

export type OrbitZone = 'promote' | 'stay' | 'focus';

export interface OrbitRaceStanding {
  rank: number;
  entry: PublicLeaderboardEntry;
  weeklyXp: number;
  division: string;
  zone: OrbitZone;
  gapToNextAbove: number;
}

export interface BlockClashInfo {
  hasClash: boolean;
  clashTitles: string[];
}

export interface FlightPlanBlock {
  id: string;
  title: string;
  kind: 'focus' | 'goal' | 'task';
  time: string;
  durationMinutes: number;
  estimatedXp: number;
  clash: BlockClashInfo;
}

export interface FlightPlanPreview {
  rivalName: string;
  rivalId: string;
  xpGap: number;
  alreadyAhead: boolean;
  dailyCapXp: number;
  maxPaceDays: number;
  steadyPaceDays: number;
  blocks: FlightPlanBlock[];
  totalPlannedXp: number;
  hasAnyClash: boolean;
}

/**
 * Computes countdown to next Monday 00:00 UTC (weekly Orbit Race reset).
 */
export function getOrbitWeekCountdown(now = new Date()): OrbitWeekCountdown {
  const day = now.getUTCDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const daysUntilMonday = day === 0 ? 1 : 8 - day;
  const endMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + daysUntilMonday,
    0,
    0,
    0,
    0,
  );
  const diffMs = Math.max(0, endMs - now.getTime());
  const totalHours = Math.floor(diffMs / (60 * 60 * 1000));
  const daysLeft = Math.floor(totalHours / 24);
  const hoursLeft = totalHours % 24;
  const label =
    daysLeft > 0
      ? `${daysLeft}d ${hoursLeft}h left`
      : hoursLeft > 0
        ? `${hoursLeft}h left`
        : 'Resetting soon';
  return {
    endsAtIso: new Date(endMs).toISOString(),
    daysLeft,
    hoursLeft,
    label,
  };
}

/**
 * Ranks real members for the weekly Orbit Race by trailing 7-day ledger XP.
 * Uses Open Orbit until at least 6 members exist so small beta communities stay honest.
 */
export function buildOrbitRaceStandings(
  members: readonly PublicLeaderboardEntry[],
): OrbitRaceStanding[] {
  const sorted = [...members].sort((a, b) => {
    const wa = Math.max(0, Math.floor(a.weeklyXp ?? 0));
    const wb = Math.max(0, Math.floor(b.weeklyXp ?? 0));
    if (wb !== wa) return wb - wa;
    if (b.activeStreak !== a.activeStreak) return b.activeStreak - a.activeStreak;
    return a.name.localeCompare(b.name);
  });

  const total = sorted.length;
  const tiered = total >= 6;
  const promoCutoff = Math.max(1, Math.ceil(total * 0.25));
  const focusCutoff = Math.max(promoCutoff + 1, Math.floor(total * 0.75));

  return sorted.map((entry, idx) => {
    const rank = idx + 1;
    const weeklyXp = Math.max(0, Math.floor(entry.weeklyXp ?? 0));
    const aboveXp = idx > 0 ? Math.max(0, Math.floor(sorted[idx - 1].weeklyXp ?? 0)) : weeklyXp;
    const gapToNextAbove = idx > 0 ? Math.max(0, aboveXp - weeklyXp) : 0;

    let division = 'Open Orbit';
    let zone: OrbitZone = 'stay';

    if (tiered) {
      if (rank <= promoCutoff) {
        division = 'Apex Orbit';
        zone = 'promote';
      } else if (rank <= focusCutoff) {
        division = 'Rising Orbit';
        zone = 'stay';
      } else {
        division = 'Voyager Orbit';
        zone = 'focus';
      }
    }

    return {
      rank,
      entry: { ...entry, rank },
      weeklyXp,
      division,
      zone,
      gapToNextAbove,
    };
  });
}

/**
 * Checks whether a proposed [startTime, startTime + durationMinutes) block overlaps
 * any incomplete task already scheduled today.
 */
export function detectBlockClashes(
  startTime: string,
  durationMinutes: number,
  existingTasks: readonly TaskItem[],
): BlockClashInfo {
  const start = time24ToMinutes(startTime);
  const dur = Math.max(5, Math.min(240, Math.round(durationMinutes)));
  const end = Math.min(24 * 60, start + dur);
  const clashTitles: string[] = [];

  for (const task of existingTasks) {
    if (task.completed) continue;
    const tStart = time24ToMinutes(task.time);
    const tDur = Math.max(5, Math.min(240, Math.round(task.estimatedMinutes ?? 30)));
    const tEnd = Math.min(24 * 60, tStart + tDur);
    if (start < tEnd && end > tStart) {
      clashTitles.push(`${task.title} (${task.time})`);
    }
  }

  return {
    hasClash: clashTitles.length > 0,
    clashTitles,
  };
}

function clampClockMinutes(mins: number): string {
  const safe = Math.max(6 * 60, Math.min(22 * 60 + 30, Math.round(mins / 15) * 15));
  return minutesToTime24(safe);
}

/**
 * Builds a catch-up Flight Plan targeting a rival's Season XP under the 160 XP/day cap.
 * Preview only — nothing is added to Timetable until the user confirms.
 */
export function buildFlightPlan(input: {
  selfXp: number;
  rivalXp: number;
  rivalId: string;
  rivalName: string;
  existingTasks: readonly TaskItem[];
  workSchedule?: WorkSchedule | null;
  now?: Date;
}): FlightPlanPreview {
  const selfXp = Math.max(0, Math.floor(input.selfXp));
  const rivalXp = Math.max(0, Math.floor(input.rivalXp));
  const xpGap = Math.max(0, rivalXp - selfXp);
  const alreadyAhead = selfXp >= rivalXp;
  const maxPaceDays = xpGap > 0 ? Math.ceil(xpGap / DAILY_XP_CAP) : 0;
  const steadyPaceDays = xpGap > 0 ? Math.ceil(xpGap / 100) : 0;
  const now = input.now ?? new Date();

  const timeline = findDayTimeGaps([...input.existingTasks], now, 30, input.workSchedule ?? null);
  const freeStarts = timeline.gaps.flatMap((g) => {
    const slots: number[] = [];
    let cursor = g.startMinutes;
    while (cursor + 30 <= g.endMinutes && slots.length < 4) {
      slots.push(cursor);
      cursor += 60;
    }
    return slots;
  });

  const fallbackBase = Math.max(now.getHours() * 60 + 30, 18 * 60);
  const slot1 = clampClockMinutes(freeStarts[0] ?? fallbackBase);
  const slot2 = clampClockMinutes(freeStarts[1] ?? (freeStarts[0] !== undefined ? freeStarts[0] + 60 : fallbackBase + 60));
  const slot3 = clampClockMinutes(freeStarts[2] ?? (freeStarts[1] !== undefined ? freeStarts[1] + 45 : fallbackBase + 115));

  const templateBlocks: Array<Omit<FlightPlanBlock, 'clash'>> = [
    {
      id: 'fp_focus_1',
      title: `Deep Focus Sprint vs ${input.rivalName}`,
      kind: 'focus',
      time: slot1,
      durationMinutes: 50,
      estimatedXp: Math.floor(50 / XP_LEDGER_FORMULA.focusMinutesPerXp),
    },
    {
      id: 'fp_goal_1',
      title: 'Priority Goal Check-in',
      kind: 'goal',
      time: slot2,
      durationMinutes: 30,
      estimatedXp: XP_LEDGER_FORMULA.goalCompletedXp,
    },
    {
      id: 'fp_task_1',
      title: 'Quick Catch-up Task',
      kind: 'task',
      time: slot3,
      durationMinutes: 25,
      estimatedXp: XP_LEDGER_FORMULA.taskCompletedXp,
    },
  ];

  const blocks: FlightPlanBlock[] = templateBlocks.map((b) => ({
    ...b,
    clash: detectBlockClashes(b.time, b.durationMinutes, input.existingTasks),
  }));

  return {
    rivalName: input.rivalName,
    rivalId: input.rivalId,
    xpGap,
    alreadyAhead,
    dailyCapXp: DAILY_XP_CAP,
    maxPaceDays,
    steadyPaceDays,
    blocks,
    totalPlannedXp: blocks.reduce((sum, b) => sum + b.estimatedXp, 0),
    hasAnyClash: blocks.some((b) => b.clash.hasClash),
  };
}
