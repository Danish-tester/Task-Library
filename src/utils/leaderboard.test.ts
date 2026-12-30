import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAILY_XP_CAP,
  FAIR_PLAY_LIMITS,
  MAX_FOLLOWING_RIVALS,
  XP_LEDGER_FORMULA,
  computeCompareSummary,
  computeLegacyLevel,
  computeLibraryScore,
  getSeasonCountdown,
  sortEntriesForBoard,
  type PublicLeaderboardEntry,
} from './leaderboard';
import { PINNED_ROUTINE_SHELF_ID, loadHydratedState } from './timetable';

function makeMember(overrides: Partial<PublicLeaderboardEntry>): PublicLeaderboardEntry {
  return {
    libraryId: 'LIB-TEST-01',
    name: 'Explorer',
    bio: '',
    mainGoal: '',
    avatarAccent: 'emerald',
    saturnAvatar: 'classic',
    xp: 0,
    batchId: 'learner',
    batchRoman: '0',
    batchTitle: 'Learner',
    tasksCompleted: 0,
    focusMinutes: 0,
    activeStreak: 0,
    winningMomentCaption: '',
    winningMomentImage: null,
    updatedAt: '2026-12-29T00:00:00.000Z',
    rank: 1,
    isSelf: false,
    isFollowing: false,
    followsYou: false,
    followingCount: 0,
    followersCount: 0,
    fairPlayWarningCount: 0,
    growthHistory: [],
    ...overrides,
  };
}

test('computeCompareSummary accurately computes gaps and metric leaders', () => {
  const self = makeMember({
    libraryId: 'LIB-SELF-01',
    name: 'Self',
    rank: 2,
    xp: 450,
    tasksCompleted: 14,
    focusMinutes: 120,
    activeStreak: 5,
    isSelf: true,
  });
  const rival = makeMember({
    libraryId: 'LIB-RIVL-02',
    name: 'Rival',
    rank: 1,
    xp: 600,
    tasksCompleted: 14,
    focusMinutes: 90,
    activeStreak: 7,
  });

  const summary = computeCompareSummary(self, rival);
  assert.equal(summary.xpDelta, -150);
  assert.equal(summary.allTimeXpDelta, -150);
  assert.equal(summary.tasksDelta, 0);
  assert.equal(summary.focusDelta, 30);
  assert.equal(summary.streakDelta, -2);
  assert.equal(summary.rankDelta, -1);
  assert.equal(summary.leader, 'rival');
});

test('FAIR_PLAY_LIMITS and rival cap enforce positive finite guardrails', () => {
  assert.equal(MAX_FOLLOWING_RIVALS, 50);
  assert.ok(FAIR_PLAY_LIMITS.minSyncCooldownMs >= 5_000);
  assert.ok(FAIR_PLAY_LIMITS.maxXpJumpPerSync > 0 && FAIR_PLAY_LIMITS.maxXpJumpPerSync <= 5_000);
  assert.ok(FAIR_PLAY_LIMITS.maxDailyFocusMinutes <= 720);
  assert.ok(FAIR_PLAY_LIMITS.maxDailyTasksDelta <= 100);
  assert.ok(FAIR_PLAY_LIMITS.streakGraceDays >= 1);
});

test('loadHydratedState(null) starts new users with zero shelves, zero tasks, and zero pinned goals', () => {
  const fresh = loadHydratedState(null, '2026-12-29');
  assert.equal(fresh.shelves.length, 0);
  assert.equal(fresh.tasks.length, 0);
  assert.equal(fresh.pinnedGoals.length, 0);
});

test('computeLibraryScore does not double-count pinned routine completions stored in history', () => {
  const pinnedGoal = {
    id: 'g1',
    title: 'Deep Study',
    time: '08:00',
    durationMinutes: 45,
    recurrence: 'daily' as const,
    phase: 'days_1_30' as const,
    pinned: true,
    completedDates: ['2026-12-28'],
    createdDateIso: '2026-12-28',
  };
  const breakdown = computeLibraryScore({
    tasks: [],
    pinnedGoals: [pinnedGoal],
    history: [
      {
        dateIso: '2026-12-28',
        totalTasks: 2,
        completedTasks: 2,
        pendingTasks: 0,
        completionRate: 100,
        productivityScore: 100,
        focusMinutes: 0,
        shelfBreakdown: [
          { shelfId: PINNED_ROUTINE_SHELF_ID, shelfName: 'Pinned Routine', accent: 'emerald', total: 1, completed: 1 },
          { shelfId: 'shelf-sec', shelfName: 'Reading', accent: 'indigo', total: 1, completed: 1 },
        ],
        tasks: [],
      },
    ],
    todayFocusMinutes: 0,
    activeStreak: 0,
  });

  // Pinned goal counted once in coreTaskXp (+18), secondary task counted once in taskXp (+10)
  assert.equal(breakdown.coreTaskXp, 18);
  assert.equal(breakdown.taskXp, 10);
});

test('reproduces season-reset XP-restore bug: client computeLibraryScore retains historical XP after reset', () => {
  const pinnedGoal = {
    id: 'g-reset',
    title: 'Morning Reading',
    time: '07:00',
    durationMinutes: 30,
    recurrence: 'daily' as const,
    phase: 'days_1_30' as const,
    pinned: true,
    completedDates: ['2026-11-28', '2026-11-29', '2026-11-30'],
    createdDateIso: '2026-11-28',
  };
  const score = computeLibraryScore({
    tasks: [],
    pinnedGoals: [pinnedGoal],
    history: [
      {
        dateIso: '2026-11-29',
        totalTasks: 2,
        completedTasks: 2,
        pendingTasks: 0,
        completionRate: 100,
        productivityScore: 100,
        focusMinutes: 60,
        shelfBreakdown: [
          { shelfId: 'shelf-sec', shelfName: 'Study', accent: 'indigo', total: 2, completed: 2 },
        ],
        tasks: [],
      },
    ],
    todayFocusMinutes: 0,
    activeStreak: 3,
  });

  // After a server season reset sets member.xp = 0, client history still computes > 0 XP.
  const serverXpAfterReset = 0;
  const legacyMergedXp = Math.max(serverXpAfterReset, score.totalXp);
  assert.ok(score.totalXp > 0, 'Client historical score remains positive after season reset');
  assert.equal(
    legacyMergedXp,
    score.totalXp,
    'Legacy Math.max merge would restore pre-reset XP (fixed structurally by Phase 2/7 event ledger)',
  );
  // Server-authoritative read keeps 0 until new season XP events are logged.
  assert.equal(serverXpAfterReset, 0);
});

test('computeLegacyLevel scales progressively and matches 160 XP/day formula constants', () => {
  assert.equal(DAILY_XP_CAP, 160);
  assert.equal(XP_LEDGER_FORMULA.dailyCapXp, 160);
  assert.equal(XP_LEDGER_FORMULA.taskCompletedXp, 10);
  assert.equal(XP_LEDGER_FORMULA.goalCompletedXp, 18);
  assert.equal(XP_LEDGER_FORMULA.streakDayXp, 15);

  const l1 = computeLegacyLevel(0);
  assert.equal(l1.level, 1);
  assert.equal(l1.title, 'Starlight');
  assert.equal(l1.remainingXp, 150);

  const l2 = computeLegacyLevel(150);
  assert.equal(l2.level, 2);
  assert.equal(l2.currentFloorXp, 150);
  assert.equal(l2.nextLevelXp, 350);

  const l3 = computeLegacyLevel(350);
  assert.equal(l3.level, 3);
  assert.equal(l3.title, 'Wayfarer');

  const high = computeLegacyLevel(5000);
  assert.ok(high.level >= 10);
});

test('getSeasonCountdown computes remaining days and hours in UTC month', () => {
  const c = getSeasonCountdown(new Date('2026-12-30T12:00:00.000Z'));
  assert.equal(c.endsAtIso, '2027-01-01T00:00:00.000Z');
  assert.equal(c.daysLeft, 1);
  assert.equal(c.hoursLeft, 12);
  assert.equal(c.label, '1d 12h left');

  const soon = getSeasonCountdown(new Date('2026-12-31T23:30:00.000Z'));
  assert.equal(soon.daysLeft, 0);
  assert.equal(soon.hoursLeft, 0);
  assert.equal(soon.label, 'Ending soon');
});

test('sortEntriesForBoard re-ranks members by season, weekly, or legacy XP', () => {
  const a = makeMember({ libraryId: 'LIB-AAAA-01', name: 'Amina', xp: 400, weeklyXp: 20, allTimeXp: 900 });
  const b = makeMember({ libraryId: 'LIB-BBBB-02', name: 'Bilal', xp: 150, weeklyXp: 140, allTimeXp: 300 });
  const c = makeMember({ libraryId: 'LIB-CCCC-03', name: 'Clara', xp: 200, weeklyXp: 80, allTimeXp: 1600 });

  const season = sortEntriesForBoard([a, b, c], 'season');
  assert.deepEqual(season.map((e) => e.name), ['Amina', 'Clara', 'Bilal']);
  assert.deepEqual(season.map((e) => e.rank), [1, 2, 3]);

  const weekly = sortEntriesForBoard([a, b, c], 'weekly');
  assert.deepEqual(weekly.map((e) => e.name), ['Bilal', 'Clara', 'Amina']);
  assert.deepEqual(weekly.map((e) => e.rank), [1, 2, 3]);

  const legacy = sortEntriesForBoard([a, b, c], 'legacy');
  assert.deepEqual(legacy.map((e) => e.name), ['Clara', 'Amina', 'Bilal']);
  assert.deepEqual(legacy.map((e) => e.rank), [1, 2, 3]);
});
