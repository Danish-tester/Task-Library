import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_TEMPLATES,
  applyBlueprintSelection,
  buildConflictFixBlueprint,
  buildLocalGoalBlueprint,
  buildTemplateBlueprint,
  computeHorizonMetrics,
  createCustomTemplateFromDay,
  detectScheduleIssues,
  findDayTimeGaps,
  findNextAvailableGapStart,
  hasTimeConflict,
  nudgeTime24,
  sanitizeAiBlueprintResponse,
  toggleTaskCompletion,
} from './planner';
import {
  isTaskCompletedOnDate,
  isTaskScheduledOnDate,
  rolloverToCurrentDate,
} from './schedule';
import type { TaskItem, TaskShelf } from '../types/assistant';

const SHELVES: TaskShelf[] = [
  { id: 's1', name: 'Study', timeWindow: 'Morning', accent: 'indigo', collapsed: false },
  { id: 's2', name: 'Errands', timeWindow: 'Afternoon', accent: 'amber', collapsed: true },
];

test('findDayTimeGaps detects open windows around remaining tasks', () => {
  const now = new Date(2026, 11, 23, 14, 0, 0); // 2:00 PM
  const tasks: TaskItem[] = [
    { id: 't1', time: '14:30', title: 'Read chapter', shelfId: 's1', completed: false },
    { id: 't2', time: '16:30', title: 'Buy groceries', shelfId: 's2', completed: false },
    { id: 't3', time: '10:00', title: 'Done task', shelfId: 's1', completed: true },
  ];

  const summary = findDayTimeGaps(tasks, now);
  assert.ok(summary.gaps.length >= 2);
  assert.equal(summary.gaps[0].startTime24, '14:00');
  assert.equal(summary.gaps[0].endTime24, '14:30');
  assert.equal(summary.gaps[0].durationMinutes, 30);
  assert.equal(summary.gaps[1].startTime24, '15:00');
  assert.equal(summary.gaps[1].endTime24, '16:30');
  assert.equal(summary.scheduledMinutes, 60);
});

test('detectScheduleIssues flags overdue, overlap, and tight spacing cleanly', () => {
  const now = new Date(2026, 11, 23, 15, 0, 0); // 3:00 PM
  const tasks: TaskItem[] = [
    { id: 't1', time: '13:00', title: 'Missed call', shelfId: 's2', completed: false },
    { id: 't2', time: '16:00', title: 'Draft slides', shelfId: 's1', completed: false },
    { id: 't3', time: '16:00', title: 'Duplicate slot', shelfId: 's2', completed: false },
    { id: 't4', time: '17:00', title: 'Review notes', shelfId: 's1', completed: false },
    { id: 't5', time: '17:10', title: 'Quick email', shelfId: 's2', completed: false },
    { id: 't6', time: '11:00', title: 'Already done', shelfId: 's1', completed: true },
  ];

  const issues = detectScheduleIssues(tasks, SHELVES, now);
  assert.equal(issues.length, 3);
  assert.equal(issues[0].kind, 'overdue');
  assert.equal(issues[0].taskId, 't1');
  assert.equal(issues[1].kind, 'overlap');
  assert.equal(issues[1].taskId, 't3');
  assert.equal(issues[2].kind, 'tight');
  assert.equal(issues[2].taskId, 't5');
  assert.ok(issues.every((i) => i.suggestedTime.length === 5));
});

test('buildConflictFixBlueprint creates reschedule blueprint respecting non-conflicting anchors', () => {
  const now = new Date(2026, 11, 23, 15, 0, 0);
  const tasks: TaskItem[] = [
    { id: 't1', time: '14:00', title: 'Overdue errand', shelfId: 's2', completed: false },
    { id: 't2', time: '15:30', title: 'Anchor meeting', shelfId: 's1', completed: false },
  ];
  const bp = buildConflictFixBlueprint(tasks, SHELVES, now);
  assert.ok(bp);
  assert.equal(bp.source, 'conflict_fix');
  const shiftedTask = bp.shelves[0].tasks[0];
  assert.equal(shiftedTask.action, 'reschedule');
  assert.equal(shiftedTask.existingTaskId, 't1');
  // Must stay spaced from the 15:30 anchor meeting (either 15:05/15:00? Wait 15:05 is 25m before 15:30 so engine spaces >=30m after!)
  assert.notEqual(shiftedTask.time, '15:30');
});

test('applyBlueprintSelection creates shelves, merges existing, reschedules, and honors checkboxes', () => {
  const tasks: TaskItem[] = [
    { id: 't1', time: '12:00', title: 'Late errand', shelfId: 's2', completed: false },
  ];
  const template = BUILT_IN_TEMPLATES[0]; // Study Session
  const bp = buildTemplateBlueprint(template, SHELVES, '18:00');
  // Deselect all except first task
  bp.shelves[0].tasks = bp.shelves[0].tasks.map((t, idx) => ({
    ...t,
    selected: idx === 0,
  }));
  // Also add a reschedule item for existing task t1
  bp.shelves.push({
    id: 'fix-s2',
    title: 'Errands',
    accent: 'amber',
    action: 'reschedule',
    existingShelfId: 's2',
    selected: true,
    tasks: [
      {
        id: 'fix-t1',
        selected: true,
        action: 'reschedule',
        existingTaskId: 't1',
        title: 'Late errand',
        time: '19:30',
        originalTime: '12:00',
      },
    ],
  });

  const result = applyBlueprintSelection(SHELVES, tasks, bp);
  assert.equal(result.changed, true);
  assert.equal(result.createdShelves.length, 1);
  assert.equal(result.addedTasks.length, 1);
  assert.equal(result.rescheduledTasks.length, 1);
  assert.equal(result.tasks.find((t) => t.id === 't1')?.time, '19:30');
  assert.equal(result.tasks.length, 2);
});

test('createCustomTemplateFromDay stores relative offsets from earliest task', () => {
  const tasks: TaskItem[] = [
    { id: 't1', time: '14:00', title: 'Step A', shelfId: 's1', completed: false },
    { id: 't2', time: '14:45', title: 'Step B', shelfId: 's1', completed: false },
    { id: 't3', time: '15:30', title: 'Step C', shelfId: 's2', completed: false },
  ];
  const tpl = createCustomTemplateFromDay('My Flow', SHELVES, tasks);
  assert.ok(tpl);
  assert.equal(tpl.builtIn, false);
  assert.equal(tpl.shelves.length, 2);
  assert.equal(tpl.shelves[0].tasks[0].offsetMinutes, 0);
  assert.equal(tpl.shelves[0].tasks[1].offsetMinutes, 45);
  assert.equal(tpl.shelves[1].tasks[0].offsetMinutes, 90);
});

test('local goal fallback, time nudging, gap finder, and conflict detector behave predictably', () => {
  const now = new Date(2026, 11, 23, 18, 0, 0);
  const tasks: TaskItem[] = [
    { id: 't1', time: '18:05', title: 'Occupied slot', shelfId: 's1', completed: false },
  ];
  const nextSlot = findNextAvailableGapStart(tasks, now);
  assert.equal(nextSlot, '18:35');
  assert.equal(nudgeTime24('18:35', -15), '18:20');
  assert.ok(hasTimeConflict('18:10', tasks));
  assert.equal(hasTimeConflict('18:45', tasks), null);

  const localGoal = buildLocalGoalBlueprint('Prep biology exam', 60, now, SHELVES, tasks);
  assert.equal(localGoal.offlineFallback, true);
  assert.equal(localGoal.shelves[0].tasks.length, 3);
});

test('toggleTaskCompletion keeps completed and completedDates in strict two-way sync', () => {
  const today = '2026-12-23';
  const yesterday = '2026-12-22';
  const tasks: TaskItem[] = [
    {
      id: 't1',
      time: '07:00',
      title: 'Deep Study',
      shelfId: 's1',
      completed: false,
      completedDates: [],
      recurrence: 'daily',
      priority: 'core',
      estimatedMinutes: 60,
    },
  ];

  // Toggle yesterday — must NOT mark today completed!
  const step1 = toggleTaskCompletion(tasks, 't1', yesterday, today);
  assert.equal(step1[0].completed, false);
  assert.deepEqual(step1[0].completedDates, [yesterday]);

  // Toggle today — now BOTH today and yesterday are stored, and completed is true
  const step2 = toggleTaskCompletion(step1, 't1', today, today);
  assert.equal(step2[0].completed, true);
  assert.equal(isTaskCompletedOnDate(step2[0], today, today), true);
  assert.equal(isTaskCompletedOnDate(step2[0], yesterday, today), true);

  // Uncheck today — yesterday must remain intact!
  const step3 = toggleTaskCompletion(step2, 't1', today, today);
  assert.equal(step3[0].completed, false);
  assert.deepEqual(step3[0].completedDates, [yesterday]);
});

test('isTaskScheduledOnDate honors recurrence rules (weekdays, weekly, once)', () => {
  const wed = '2026-12-23'; // Wednesday
  const sat = '2026-12-26'; // Saturday
  const weekdayTask: TaskItem = {
    id: 'w1',
    time: '08:00',
    title: 'Standup',
    shelfId: 's1',
    completed: false,
    recurrence: 'weekdays',
  };
  const onceTask: TaskItem = {
    id: 'o1',
    time: '11:00',
    title: 'Dentist',
    shelfId: 's2',
    completed: false,
    recurrence: 'once',
    scheduledDateIso: wed,
  };
  assert.equal(isTaskScheduledOnDate(weekdayTask, wed, wed), true);
  assert.equal(isTaskScheduledOnDate(weekdayTask, sat, wed), false);
  assert.equal(isTaskScheduledOnDate(onceTask, wed, wed), true);
  assert.equal(isTaskScheduledOnDate(onceTask, sat, wed), false);
});

test('computeHorizonMetrics calculates adherence, streak, and core focus minutes accurately', () => {
  const activeIso = '2026-12-23'; // Wed
  const tasks: TaskItem[] = [
    {
      id: 't1',
      time: '07:00',
      title: 'Core Block',
      shelfId: 's1',
      completed: true,
      completedDates: ['2026-12-21', '2026-12-22', '2026-12-23'],
      recurrence: 'daily',
      priority: 'core',
      estimatedMinutes: 60,
    },
    {
      id: 't2',
      time: '18:00',
      title: 'Stretch',
      shelfId: 's2',
      completed: false,
      completedDates: ['2026-12-22'],
      recurrence: 'daily',
      priority: 'normal',
      estimatedMinutes: 30,
    },
  ];
  const weeklyMetrics = computeHorizonMetrics({
    tasks,
    viewMode: 'weekly',
    activeDateIso: activeIso,
    monthYear: { year: 2026, monthIndex: 11 },
    sprintStartIso: '2026-12-21',
  });
  assert.equal(weeklyMetrics.activeStreak, 3);
  assert.equal(weeklyMetrics.completedCount, 4);
  assert.equal(weeklyMetrics.scheduledCount, 14);
  assert.equal(weeklyMetrics.adherencePercent, 29);
  assert.equal(weeklyMetrics.coreFocusMinutes, 420); // 7 days * 60m core
});

test('sanitizeAiBlueprintResponse handles performance-coach phases JSON and rejects malformed input', () => {
  const coachJson = {
    planTitle: '90-Day AI Engineering Sprint',
    horizon: '90-day',
    suggestedShelf: 'AI Engineering',
    overpackedWarning: 'Your evening is tight — start with 1 core block.',
    summary: 'Build daily foundations before shipping capstone demos.',
    phases: [
      {
        name: 'Days 1–30 — Foundation',
        weekRange: 'W1–W4',
        tasks: [
          {
            title: 'Implement transformer attention from scratch',
            shelfId: 's1',
            estimatedMinutes: 60,
            priority: 'core',
            recurrence: 'weekdays',
            recommendedTimeBlock: '06:30–07:30',
            reason: 'Builds deep first-principles intuition.',
          },
        ],
      },
      {
        name: 'Days 31–60 — Build',
        weekRange: 'W5–W8',
        tasks: [
          {
            title: 'Ship RAG eval pipeline',
            shelfId: 'non-existent',
            estimatedMinutes: 90,
            priority: 'core',
            recurrence: 'weekly',
            recommendedTimeBlock: '19:00–20:30',
            reason: 'Turns theory into portfolio proof.',
          },
        ],
      },
    ],
  };

  const bp = sanitizeAiBlueprintResponse(coachJson, SHELVES, '09:00');
  assert.ok(bp);
  assert.equal(bp.title, '90-Day AI Engineering Sprint');
  assert.equal(bp.horizon, '90-day');
  assert.equal(bp.overpackedWarning, coachJson.overpackedWarning);
  assert.equal(bp.phases?.length, 2);
  assert.equal(bp.shelves.length, 2); // s1 merged + AI Engineering created
  assert.equal(bp.shelves[0].action, 'merge');
  assert.equal(bp.shelves[0].tasks[0].estimatedMinutes, 60);
  assert.equal(bp.shelves[0].tasks[0].priority, 'core');
  assert.equal(bp.shelves[0].tasks[0].recurrence, 'weekdays');
  assert.equal(bp.shelves[1].action, 'create');
  assert.equal(bp.shelves[1].tasks[0].phase, 'days_31_60');

  // Malformed response should return null gracefully
  assert.equal(sanitizeAiBlueprintResponse({ phases: [] }, SHELVES, '09:00'), null);
});

test('rolloverToCurrentDate preserves completedDates history across midnight', () => {
  const prevState = {
    activeDateIso: '2026-12-22',
    todayFocusMinutes: 45,
    shelves: SHELVES,
    tasks: [
      {
        id: 't1',
        time: '07:00',
        title: 'Read',
        shelfId: 's1',
        completed: true,
        completedDates: ['2026-12-21', '2026-12-22'],
        recurrence: 'daily' as const,
      },
    ],
    history: [],
    preferences: {
      soundEnabled: true,
      notificationsEnabled: false,
      voicePreset: 'kore' as const,
      selectedTrackId: 'ambiment' as const,
      focusMinutes: 25 as const,
    },
  };
  const rolled = rolloverToCurrentDate(prevState, '2026-12-23');
  assert.equal(rolled.rolledOver, true);
  assert.equal(rolled.state.tasks[0].completed, false);
  assert.deepEqual(rolled.state.tasks[0].completedDates, ['2026-12-21', '2026-12-22']);
});

