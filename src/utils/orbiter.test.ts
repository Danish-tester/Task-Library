import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TaskItem } from '../types/assistant';
import type { PublicLeaderboardEntry } from './leaderboard';
import {
  buildFlightPlan,
  buildOrbitRaceStandings,
  detectBlockClashes,
  getOrbitWeekCountdown,
} from './orbiter';

function makeEntry(overrides: Partial<PublicLeaderboardEntry>): PublicLeaderboardEntry {
  return {
    rank: 1,
    libraryId: 'LIB-TEST-01',
    name: 'Explorer',
    bio: '',
    mainGoal: '',
    avatarAccent: 'emerald',
    saturnAvatar: 'classic',
    xp: 0,
    allTimeXp: 0,
    weeklyXp: 0,
    batchId: 'learner',
    batchRoman: '—',
    batchTitle: 'Learner',
    tasksCompleted: 0,
    focusMinutes: 0,
    activeStreak: 0,
    winningMomentCaption: '',
    winningMomentImage: null,
    updatedAt: '2026-12-30T00:00:00.000Z',
    ...overrides,
  };
}

function makeTask(id: string, title: string, time: string, estimatedMinutes = 30, completed = false): TaskItem {
  return {
    id,
    title,
    time,
    estimatedMinutes,
    completed,
    shelfId: 'shelf-1',
    recurrence: 'once',
    priority: 'normal',
  };
}

test('getOrbitWeekCountdown counts down to next Monday 00:00 UTC', () => {
  // Wednesday Dec 30 2026 12:00 UTC -> Monday Jan 4 2027 00:00 UTC (4d 12h)
  const wed = getOrbitWeekCountdown(new Date('2026-12-30T12:00:00.000Z'));
  assert.equal(wed.endsAtIso, '2027-01-04T00:00:00.000Z');
  assert.equal(wed.daysLeft, 4);
  assert.equal(wed.hoursLeft, 12);
  assert.equal(wed.label, '4d 12h left');

  // Sunday Jan 3 2027 23:15 UTC -> Monday Jan 4 2027 00:00 UTC
  const sun = getOrbitWeekCountdown(new Date('2027-01-03T23:15:00.000Z'));
  assert.equal(sun.endsAtIso, '2027-01-04T00:00:00.000Z');
  assert.equal(sun.daysLeft, 0);
  assert.equal(sun.hoursLeft, 0);
  assert.equal(sun.label, 'Resetting soon');
});

test('buildOrbitRaceStandings uses Open Orbit below 6 members and Apex/Rising/Voyager at 6+', () => {
  const small = buildOrbitRaceStandings([
    makeEntry({ libraryId: 'LIB-A1-01', name: 'Amina', weeklyXp: 40 }),
    makeEntry({ libraryId: 'LIB-B2-02', name: 'Bilal', weeklyXp: 110 }),
  ]);
  assert.deepEqual(small.map((s) => s.entry.name), ['Bilal', 'Amina']);
  assert.equal(small[0].division, 'Open Orbit');
  assert.equal(small[1].gapToNextAbove, 70);

  const large = buildOrbitRaceStandings([
    makeEntry({ libraryId: 'LIB-1-01', name: 'One', weeklyXp: 300 }),
    makeEntry({ libraryId: 'LIB-2-02', name: 'Two', weeklyXp: 260 }),
    makeEntry({ libraryId: 'LIB-3-03', name: 'Three', weeklyXp: 200 }),
    makeEntry({ libraryId: 'LIB-4-04', name: 'Four', weeklyXp: 160 }),
    makeEntry({ libraryId: 'LIB-5-05', name: 'Five', weeklyXp: 90 }),
    makeEntry({ libraryId: 'LIB-6-06', name: 'Six', weeklyXp: 30 }),
  ]);
  assert.equal(large[0].division, 'Apex Orbit');
  assert.equal(large[0].zone, 'promote');
  assert.equal(large[2].division, 'Rising Orbit');
  assert.equal(large[5].division, 'Voyager Orbit');
  assert.equal(large[5].zone, 'focus');
});

test('detectBlockClashes flags overlapping incomplete tasks and ignores completed/adjacent ones', () => {
  const tasks = [
    makeTask('t1', 'Math Review', '14:00', 60, false),
    makeTask('t2', 'Done Reading', '16:00', 60, true),
  ];
  const overlap = detectBlockClashes('14:30', 30, tasks);
  assert.equal(overlap.hasClash, true);
  assert.equal(overlap.clashTitles.length, 1);

  const adjacent = detectBlockClashes('15:00', 30, tasks);
  assert.equal(adjacent.hasClash, false);

  const overCompleted = detectBlockClashes('16:15', 30, tasks);
  assert.equal(overCompleted.hasClash, false);
});

test('buildFlightPlan computes days at 160 XP/day cap and respects ahead state', () => {
  const ahead = buildFlightPlan({
    selfXp: 500,
    rivalXp: 400,
    rivalId: 'LIB-RIV-01',
    rivalName: 'Nadia',
    existingTasks: [],
    now: new Date('2026-12-30T10:00:00.000Z'),
  });
  assert.equal(ahead.alreadyAhead, true);
  assert.equal(ahead.xpGap, 0);
  assert.equal(ahead.maxPaceDays, 0);

  const behind = buildFlightPlan({
    selfXp: 200,
    rivalXp: 550,
    rivalId: 'LIB-RIV-01',
    rivalName: 'Nadia',
    existingTasks: [makeTask('t1', 'Busy Block', '18:00', 60, false)],
    now: new Date('2026-12-30T10:00:00.000Z'),
  });
  assert.equal(behind.alreadyAhead, false);
  assert.equal(behind.xpGap, 350);
  assert.equal(behind.maxPaceDays, 3); // ceil(350 / 160)
  assert.equal(behind.steadyPaceDays, 4); // ceil(350 / 100)
  assert.equal(behind.blocks.length, 3);
  assert.ok(behind.totalPlannedXp > 0);
});
