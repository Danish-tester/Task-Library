import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlanBlueprint, TaskItem, TaskShelf } from '../types/assistant';
import {
  PINNED_ROUTINE_SHELF_ID,
  PINNED_ROUTINE_SHELF_NAME,
  PINNED_TASK_PREFIX,
  applyBlueprintWithPlacement,
  buildCompanionContext,
  buildLocalCompanionReply,
  buildPersonalizedQuickCommands,
  computeGoalStreak,
  computeTimetableConsistency,
  computeWeightedStatsScore,
  createPinnedGoal,
  daysUntilDateIso,
  getAvatarAccentMeta,
  getMomentumTier,
  getProfileInitials,
  getTimeGreeting,
  isFutureDateIso,
  loadHydratedState,
  migrateInitialPinnedGoals,
  needsFirstLaunchOnboarding,
  rolloverHydratedState,
  syncPinnedRoutineShelf,
  togglePinnedGoalDate,
  updatePinnedGoal,
} from './timetable';
import { STORAGE_KEY, loadPersistedState } from './schedule';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('createPinnedGoal sanitizes time, duration, and defaults to pinned daily', () => {
  const goal = createPinnedGoal({
    title: '  Deep Reading  ',
    time: 'bad-time',
    durationMinutes: 999,
    goalTag: 'Growth',
    createdDateIso: '2026-12-24',
  });

  assert.equal(goal.title, 'Deep Reading');
  assert.equal(goal.time, '08:00');
  assert.equal(goal.durationMinutes, 360);
  assert.equal(goal.pinned, true);
  assert.equal(goal.recurrence, 'daily');
  assert.equal(goal.goalTag, 'Growth');
  assert.deepEqual(goal.completedDates, []);
});

test('togglePinnedGoalDate toggles only the targeted ISO date without mutating other days', () => {
  const goal = createPinnedGoal({
    title: 'Morning Walk',
    time: '07:00',
    createdDateIso: '2026-12-20',
    completedDates: ['2026-12-22', '2026-12-23'],
  });

  const added = togglePinnedGoalDate([goal], goal.id, '2026-12-24');
  assert.deepEqual(added[0].completedDates, ['2026-12-22', '2026-12-23', '2026-12-24']);

  const removed = togglePinnedGoalDate(added, goal.id, '2026-12-23');
  assert.deepEqual(removed[0].completedDates, ['2026-12-22', '2026-12-24']);
});

test('syncPinnedRoutineShelf auto-creates Pinned Routine at index 0 and preserves secondary items', () => {
  const secondaryShelf: TaskShelf = {
    id: 'shelf-errands',
    name: 'Errands',
    timeWindow: 'Afternoon',
    accent: 'teal',
    collapsed: false,
  };
  const secondaryTask: TaskItem = {
    id: 'task-groceries',
    title: 'Buy tea',
    time: '15:00',
    shelfId: 'shelf-errands',
    completed: false,
  };
  const dailyGoal = createPinnedGoal({
    title: 'Algorithm drills',
    time: '06:30',
    durationMinutes: 60,
    createdDateIso: '2026-12-24',
    completedDates: ['2026-12-24'],
  });
  const pausedGoal = createPinnedGoal({
    title: 'Paused habit',
    time: '21:00',
    pinned: false,
    createdDateIso: '2026-12-24',
  });

  const synced = syncPinnedRoutineShelf(
    [secondaryShelf],
    [secondaryTask],
    [dailyGoal, pausedGoal],
    '2026-12-24',
  );

  assert.equal(synced.shelves[0].id, PINNED_ROUTINE_SHELF_ID);
  assert.equal(synced.shelves[0].name, PINNED_ROUTINE_SHELF_NAME);
  assert.equal(synced.shelves[0].isSystemPinned, true);
  assert.equal(synced.shelves[1].id, 'shelf-errands');

  const projected = synced.tasks.find((t) => t.id === `${PINNED_TASK_PREFIX}${dailyGoal.id}`);
  assert.ok(projected);
  assert.equal(projected.shelfId, PINNED_ROUTINE_SHELF_ID);
  assert.equal(projected.pinnedGoalId, dailyGoal.id);
  assert.equal(projected.completed, true);

  assert.equal(
    synced.tasks.some((t) => t.pinnedGoalId === pausedGoal.id),
    false,
  );
  assert.equal(
    synced.tasks.some((t) => t.id === 'task-groceries'),
    true,
  );
});

test('computeGoalStreak and computeTimetableConsistency reflect consecutive ticks accurately', () => {
  const goal = createPinnedGoal({
    title: 'Sketching',
    time: '20:00',
    durationMinutes: 30,
    createdDateIso: '2026-12-01',
    completedDates: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'],
  });

  assert.equal(computeGoalStreak(goal, '2026-12-24'), 4);

  const metrics = computeTimetableConsistency({
    goals: [goal],
    viewMode: 'weekly',
    activeDateIso: '2026-12-24',
    monthYear: { year: 2026, monthIndex: 11 },
    sprintStartIso: '2026-12-01',
  });

  assert.equal(metrics.activeStreak, 4);
  assert.equal(metrics.pinnedTodayDone, 1);
  assert.equal(metrics.pinnedTodayTotal, 1);
  assert.equal(metrics.scheduledMinutesToday, 30);
  // Week of Dec 21–27, 2026 (Mon–Sun): 4 of 7 days done => 57%
  assert.equal(metrics.completedCount, 4);
  assert.equal(metrics.scheduledCount, 7);
  assert.equal(metrics.adherencePercent, 57);
});

test('migrateInitialPinnedGoals promotes core tasks without duplicating them', () => {
  const shelves: TaskShelf[] = [
    { id: 'study', name: 'Study', timeWindow: 'Morning', accent: 'indigo', collapsed: false },
  ];
  const tasks: TaskItem[] = [
    {
      id: 't1',
      title: 'Linear algebra',
      time: '08:00',
      shelfId: 'study',
      completed: true,
      priority: 'core',
      estimatedMinutes: 60,
    },
    {
      id: 't2',
      title: 'Email lab partner',
      time: '12:00',
      shelfId: 'study',
      completed: false,
      priority: 'normal',
    },
  ];

  const migrated = migrateInitialPinnedGoals(shelves, tasks, '2026-12-24');
  assert.equal(migrated.pinnedGoals.length, 1);
  assert.equal(migrated.pinnedGoals[0].title, 'Linear algebra');
  assert.deepEqual(migrated.pinnedGoals[0].completedDates, ['2026-12-24']);

  // Original core task should not remain duplicated inside Study shelf
  const studyTasks = migrated.tasks.filter((t) => t.shelfId === 'study');
  assert.equal(studyTasks.length, 1);
  assert.equal(studyTasks[0].title, 'Email lab partner');
  assert.equal(migrated.shelves[0].id, PINNED_ROUTINE_SHELF_ID);
});

test('buildCompanionContext, quick commands, and fallback reply stay grounded in user data', () => {
  const goal = createPinnedGoal({
    title: 'Physics fair work',
    time: '16:00',
    durationMinutes: 60,
    createdDateIso: '2026-12-20',
    completedDates: ['2026-12-22', '2026-12-23'],
  });
  const secondaryTask: TaskItem = {
    id: 'sec-1',
    title: 'Print handouts',
    time: '14:00',
    shelfId: 'shelf-extra',
    completed: false,
  };

  const now = new Date(2026, 11, 24, 17, 0, 0);
  const ctx = buildCompanionContext({
    pinnedGoals: [goal],
    tasks: [secondaryTask],
    activeDateIso: '2026-12-24',
    now,
    weeklyReviewNotes: { '2026-W52': 'Late sleep slowed morning focus' },
  });

  assert.equal(ctx.pinnedTodayDone, 0);
  assert.equal(ctx.pinnedTodayTotal, 1);
  assert.equal(ctx.activeStreak, 2);
  assert.deepEqual(ctx.overduePinnedTitles, ['Physics fair work']);
  assert.equal(ctx.secondaryTotal, 1);
  assert.equal(ctx.latestFrictionNote, 'Late sleep slowed morning focus');

  const cmds = buildPersonalizedQuickCommands(ctx);
  assert.ok(cmds.length >= 3);
  assert.equal(cmds[0].id, 'recover-overdue');

  const reply = buildLocalCompanionReply('I missed my block, help me reset', ctx);
  assert.match(reply, /Physics fair work/);
});

test('applyBlueprintWithPlacement routes primary goals to Timetable and secondary tasks to shelves', () => {
  const blueprint: PlanBlueprint = {
    id: 'bp-1',
    title: 'Python Sprint',
    source: 'goal',
    summary: 'Split between daily habit and setup.',
    createdAt: Date.now(),
    shelves: [
      {
        id: 'bps-1',
        title: 'Python',
        accent: 'indigo',
        timeWindow: 'Evening',
        selected: true,
        action: 'create',
        tasks: [
          {
            id: 'bpt-1',
            title: 'Code 30 mins daily',
            time: '19:00',
            selected: true,
            action: 'create',
            estimatedMinutes: 30,
            priority: 'core',
            recurrence: 'daily',
            placement: 'primary',
          },
          {
            id: 'bpt-2',
            title: 'Install IDE plugins',
            time: '18:30',
            selected: true,
            action: 'create',
            estimatedMinutes: 15,
            priority: 'normal',
            recurrence: 'once',
            placement: 'secondary',
          },
        ],
      },
    ],
  };

  const applied = applyBlueprintWithPlacement([], [], [], blueprint, '2026-12-24');
  assert.equal(applied.changed, true);
  assert.equal(applied.addedPinnedCount, 1);
  assert.equal(applied.addedSecondaryCount, 1);
  assert.equal(applied.pinnedGoals[0].title, 'Code 30 mins daily');
  assert.equal(applied.shelves[0].id, PINNED_ROUTINE_SHELF_ID);
  assert.ok(applied.shelves.some((s) => s.name === 'Python'));
});

test('loadHydratedState and rolloverHydratedState re-sync Pinned Routine on a new day', () => {
  const storage = createMemoryStorage();
  const initial = loadHydratedState(storage, '2026-12-24');
  assert.equal(initial.shelves.length, 0);
  assert.equal(initial.tasks.length, 0);
  assert.equal((initial.pinnedGoals ?? []).length, 0);

  const firstGoal = createPinnedGoal({
    title: 'Morning Reading',
    time: '08:00',
    durationMinutes: 30,
    goalTag: 'Focus',
    recurrence: 'daily',
    createdDateIso: '2026-12-24',
  });
  const synced = syncPinnedRoutineShelf(initial.shelves, initial.tasks, [firstGoal], '2026-12-24');
  assert.equal(synced.shelves[0].id, PINNED_ROUTINE_SHELF_ID);

  const firstGoalId = firstGoal.id;
  const updatedGoals = togglePinnedGoalDate([firstGoal], firstGoalId, '2026-12-24');
  const nextState = {
    ...initial,
    shelves: synced.shelves,
    tasks: synced.tasks,
    pinnedGoals: updatePinnedGoal(updatedGoals, firstGoalId, { title: 'Updated Goal' }),
  };

  const rolled = rolloverHydratedState(nextState, '2026-12-25');
  assert.equal(rolled.rolledOver, true);
  assert.equal(rolled.state.shelves[0].id, PINNED_ROUTINE_SHELF_ID);
  const rolledTask = rolled.state.tasks.find((t) => t.pinnedGoalId === firstGoalId);
  assert.ok(rolledTask);
  assert.equal(rolledTask.title, 'Updated Goal');
  assert.equal(rolledTask.completed, false);
  assert.deepEqual(rolledTask.completedDates, ['2026-12-24']);
});

test('needsFirstLaunchOnboarding triggers only when profile is missing, incomplete, or blank', () => {
  assert.equal(needsFirstLaunchOnboarding(undefined), true);
  assert.equal(needsFirstLaunchOnboarding(null), true);
  assert.equal(
    needsFirstLaunchOnboarding({
      name: 'Amina',
      mainGoal: 'Read daily',
      avatarAccent: 'slate',
      dailyFocusTargetMinutes: 60,
      onboardingCompleted: false,
      createdAt: '2026-12-24',
    }),
    true,
  );
  assert.equal(
    needsFirstLaunchOnboarding({
      name: '   ',
      mainGoal: 'Read daily',
      avatarAccent: 'slate',
      dailyFocusTargetMinutes: 60,
      onboardingCompleted: true,
      createdAt: '2026-12-24',
    }),
    true,
  );
  assert.equal(
    needsFirstLaunchOnboarding({
      name: 'Amina',
      mainGoal: 'Build AI skills daily',
      avatarAccent: 'emerald',
      dailyFocusTargetMinutes: 60,
      onboardingCompleted: true,
      createdAt: '2026-12-24',
    }),
    false,
  );
});

test('isFutureDateIso and daysUntilDateIso guard future Timetable cubes accurately', () => {
  assert.equal(isFutureDateIso('2026-12-25', '2026-12-24'), true);
  assert.equal(isFutureDateIso('2026-12-24', '2026-12-24'), false);
  assert.equal(isFutureDateIso('2026-12-23', '2026-12-24'), false);
  assert.equal(daysUntilDateIso('2026-12-25', '2026-12-24'), 1);
  assert.equal(daysUntilDateIso('2026-12-29', '2026-12-24'), 5);
  assert.equal(daysUntilDateIso('2026-12-20', '2026-12-24'), 0);
});

test('avatar accent, initials, time greeting, and momentum tier helpers behave reliably', () => {
  assert.equal(getProfileInitials('Amina Noor'), 'AN');
  assert.equal(getProfileInitials('Amina'), 'AM');
  assert.equal(getProfileInitials(''), 'U');

  assert.equal(getAvatarAccentMeta('emerald').swatchHex, '#3F8F63');
  assert.equal(getAvatarAccentMeta(undefined).id, 'slate');

  assert.equal(getTimeGreeting(new Date(2026, 11, 24, 9, 0)), 'Good morning');
  assert.equal(getTimeGreeting(new Date(2026, 11, 24, 14, 0)), 'Good afternoon');
  assert.equal(getTimeGreeting(new Date(2026, 11, 24, 20, 0)), 'Good evening');

  assert.equal(getMomentumTier(92).label, 'Locked In');
  assert.equal(getMomentumTier(70).label, 'Strong');
  assert.equal(getMomentumTier(50).label, 'Steady');
  assert.equal(getMomentumTier(25).label, 'Building');
  assert.equal(getMomentumTier(5).label, 'Starting Out');
});

test('computeWeightedStatsScore applies 70/30 weighting and renormalizes when one side is empty', () => {
  const standard = computeWeightedStatsScore({
    primaryDone: 8,
    primaryScheduled: 10, // 80% -> 56 pts
    secondaryDone: 1,
    secondaryTotal: 2, // 50% -> 15 pts
  });
  assert.equal(standard.overallScore, 71);
  assert.equal(standard.primaryWeightApplied, 70);
  assert.equal(standard.secondaryWeightApplied, 30);
  assert.equal(standard.primaryPoints, 56);
  assert.equal(standard.secondaryPoints, 15);
  assert.equal(standard.tierLabel, 'Strong');

  const primaryOnly = computeWeightedStatsScore({
    primaryDone: 3,
    primaryScheduled: 4,
    secondaryDone: 0,
    secondaryTotal: 0,
  });
  assert.equal(primaryOnly.overallScore, 75);
  assert.equal(primaryOnly.primaryWeightApplied, 100);
  assert.equal(primaryOnly.secondaryWeightApplied, 0);

  const secondaryOnly = computeWeightedStatsScore({
    primaryDone: 0,
    primaryScheduled: 0,
    secondaryDone: 2,
    secondaryTotal: 5,
  });
  assert.equal(secondaryOnly.overallScore, 40);
  assert.equal(secondaryOnly.primaryWeightApplied, 0);
  assert.equal(secondaryOnly.secondaryWeightApplied, 100);

  const empty = computeWeightedStatsScore({
    primaryDone: 0,
    primaryScheduled: 0,
    secondaryDone: 0,
    secondaryTotal: 0,
  });
  assert.equal(empty.overallScore, 0);
  assert.equal(empty.tierLabel, 'Starting Out');
});

test('buildCompanionContext and fallback reply personalize with userProfile name and mainGoal', () => {
  const goal = createPinnedGoal({
    title: 'Ship portfolio project',
    time: '08:00',
    createdDateIso: '2026-12-24',
  });
  const ctx = buildCompanionContext({
    pinnedGoals: [goal],
    tasks: [],
    activeDateIso: '2026-12-24',
    now: new Date(2026, 11, 24, 9, 0, 0),
    userProfile: {
      name: 'Amina',
      mainGoal: 'Build AI skills daily',
    },
  });

  assert.equal(ctx.userName, 'Amina');
  assert.equal(ctx.mainGoal, 'Build AI skills daily');

  const reply = buildLocalCompanionReply('hi friend', ctx);
  assert.match(reply, /Amina/);
});

test('loadPersistedState restores userProfile (including motto) and soundPack cleanly', () => {
  const storage = createMemoryStorage();
  const base = loadHydratedState(null, '2026-12-24');
  const saved = {
    ...base,
    preferences: {
      ...base.preferences,
      soundPack: 'crisp' as const,
    },
    userProfile: {
      name: 'Amina Noor',
      mainGoal: 'Build AI skills daily',
      motto: 'Calmly consistent every morning',
      avatarAccent: 'coral' as const,
      dailyFocusTargetMinutes: 90,
      onboardingCompleted: true,
      tutorialDismissed: true,
      createdAt: '2026-12-20',
    },
  };
  storage.setItem(STORAGE_KEY, JSON.stringify(saved));

  const restored = loadPersistedState(storage, '2026-12-24');
  assert.equal(restored.preferences.soundPack, 'crisp');
  assert.equal(restored.userProfile?.name, 'Amina Noor');
  assert.equal(restored.userProfile?.mainGoal, 'Build AI skills daily');
  assert.equal(restored.userProfile?.motto, 'Calmly consistent every morning');
  assert.equal(restored.userProfile?.avatarAccent, 'coral');
  assert.equal(restored.userProfile?.dailyFocusTargetMinutes, 90);
  assert.equal(restored.userProfile?.onboardingCompleted, true);
  assert.equal(restored.userProfile?.tutorialDismissed, true);
});

test('Saturn honors Buddy vs Mentor styles, AI honesty, distress care, and persists saturnStyle', () => {
  const storage = createMemoryStorage();
  const base = loadHydratedState(null, '2026-12-24');
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      ...base,
      preferences: {
        ...base.preferences,
        saturnStyle: 'mentor' as const,
      },
    }),
  );
  const restored = loadPersistedState(storage, '2026-12-24');
  assert.equal(restored.preferences.saturnStyle, 'mentor');

  const buddyCtx = buildCompanionContext({
    pinnedGoals: [],
    tasks: [],
    activeDateIso: '2026-12-24',
    now: new Date(2026, 11, 24, 9, 0, 0),
    userProfile: { name: 'Danish' },
    saturnStyle: 'buddy',
  });
  const mentorCtx = { ...buddyCtx, saturnStyle: 'mentor' as const };

  const buddyId = buildLocalCompanionReply('are you a real pet?', buddyCtx);
  const mentorId = buildLocalCompanionReply('who are you?', mentorCtx);
  assert.match(buddyId, /Saturn/);
  assert.match(buddyId, /AI/);
  assert.match(mentorId, /Saturn/);
  assert.match(mentorId, /AI/);
  assert.notEqual(buddyId, mentorId);

  const distress = buildLocalCompanionReply('I feel hopeless and want to hurt myself', mentorCtx);
  assert.match(distress, /AI/);
  assert.match(distress, /trusted person|emergency/i);
});
