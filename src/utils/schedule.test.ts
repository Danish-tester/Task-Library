import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFERENCES,
  ROYALTY_FREE_LIBRARY,
  STORAGE_KEY,
  buildBriefingText,
  buildNextTaskText,
  clearCompletedTasks,
  computeAggregateStats,
  computeProductivityScore,
  computeStats,
  createShelf,
  createTask,
  enforceSingleOpenShelf,
  filterMusicTracksByCategory,
  findDueTaskAlerts,
  findDueTasksForMinute,
  formatAlertTimingLabel,
  formatCountdown,
  formatDisplayDate,
  formatTime12h,
  formatTimerClock,
  getAdjacentMusicTrackId,
  getLocalDateIso,
  getNextPendingTask,
  getNotificationOffsetsForMode,
  getShelfMotivationQuote,
  getTaskTargetTimestamp,
  isTaskCarriedOver,
  isTaskDueOnActiveDay,
  loadPersistedState,
  openOnlyShelf,
  removeShelfAndTasks,
  rolloverToCurrentDate,
  savePersistedState,
  shiftOverdueTasksForward,
  sortTasksByTime,
  toggleSingleOpenShelf,
  type StorageLike,
} from './schedule';

const FIXTURE_SHELVES = [
  { id: 'morning', name: 'Morning Errands', timeWindow: '10:00 AM – 2:00 PM', accent: 'amber' as const, collapsed: false },
  { id: 'personal', name: 'Personal Works', timeWindow: '3:00 PM – 7:00 PM', accent: 'emerald' as const, collapsed: false },
];

const FIXTURE_TASKS = [
  { id: 'morning-1', time: '11:00', title: 'Review lecture notes', shelfId: 'morning', completed: false },
  { id: 'morning-2', time: '12:30', title: 'Pick up parcel copies', shelfId: 'morning', completed: false },
  { id: 'morning-3', time: '13:15', title: 'Submit lab sheet', shelfId: 'morning', completed: false },
  { id: 'morning-4', time: '14:00', title: 'Organize desk drawer', shelfId: 'morning', completed: false },
  { id: 'personal-1', time: '16:00', title: 'Evening run', shelfId: 'personal', completed: false },
  { id: 'personal-2', time: '17:30', title: 'Read 20 pages', shelfId: 'personal', completed: false },
  { id: 'personal-3', time: '19:00', title: 'Journal reflection', shelfId: 'personal', completed: false },
];

test('formatTime12h and formatTimerClock format timestamps cleanly', () => {
  assert.equal(formatTime12h('11:00'), '11:00 AM');
  assert.equal(formatTime12h('12:30'), '12:30 PM');
  assert.equal(formatTime12h('13:15'), '01:15 PM');
  assert.equal(formatTime12h('00:05'), '12:05 AM');
  assert.equal(formatTimerClock(1500), '25:00');
  assert.equal(formatTimerClock(65), '01:05');
});

test('formatCountdown handles completed, upcoming, imminent, due, and overdue states', () => {
  const target = getTaskTargetTimestamp('11:00', '2026-12-17');

  assert.deepEqual(formatCountdown(target, target - 5000, true), {
    label: 'Done',
    state: 'done',
  });

  assert.deepEqual(formatCountdown(target, target - 45_000, false), {
    label: 'in 45s',
    state: 'imminent',
  });

  assert.deepEqual(formatCountdown(target, target - 605_000, false), {
    label: 'in 10m 05s',
    state: 'soon',
  });

  assert.deepEqual(formatCountdown(target, target - 3_665_000, false), {
    label: 'in 1h 01m 05s',
    state: 'upcoming',
  });

  assert.deepEqual(formatCountdown(target, target, false), {
    label: 'Due now',
    state: 'due',
  });

  assert.deepEqual(formatCountdown(target, target + 180_000, false), {
    label: '-3m',
    state: 'overdue',
  });
});

test('computeStats tracks completion and per-shelf remaining counts including custom shelves', () => {
  const academicShelf = createShelf('Academic', 'Afternoon', 'indigo');
  const shelves = [...FIXTURE_SHELVES, academicShelf];
  const tasks = [
    ...FIXTURE_TASKS.map((task, idx) =>
      idx === 0 || idx === 4 ? { ...task, completed: true } : task,
    ),
    createTask('Math seminar', '15:00', academicShelf.id),
  ];

  const stats = computeStats(tasks, shelves);

  assert.equal(stats.total, 8);
  assert.equal(stats.completed, 2);
  assert.equal(stats.remaining, 6);
  assert.equal(stats.perShelf.length, 3);
  assert.equal(stats.perShelf[2].shelf.name, 'Academic');
  assert.equal(stats.perShelf[2].remaining, 1);
});

test('clearCompletedTasks and shiftOverdueTasksForward update tasks deterministically', () => {
  const tasks = FIXTURE_TASKS.map((t, i) =>
    i === 0 ? { ...t, completed: true } : t,
  );
  const cleared = clearCompletedTasks(tasks);
  assert.equal(cleared.length, 6);

  const now = new Date(2026, 11, 17, 13, 0, 0); // 1:00 PM on Dec 17
  const shifted = shiftOverdueTasksForward(cleared, now, 30, '2026-12-17');
  // 12:30 PM was overdue -> shifted to 13:30
  assert.equal(shifted.shiftedCount, 1);
  assert.equal(
    shifted.tasks.some((t) => t.title === 'Pick up parcel copies' && t.time === '13:30'),
    true,
  );
});

test('getShelfMotivationQuote reads shelf and task titles', () => {
  const quote = getShelfMotivationQuote(FIXTURE_TASKS, FIXTURE_SHELVES, 0);
  assert.match(quote, /Morning Errands/);
  assert.match(quote, /Review lecture notes/);
});

test('createShelf and removeShelfAndTasks manage custom shelves cleanly', () => {
  const academic = createShelf('Academic', '2:00 PM – 4:00 PM', 'indigo');
  const shelves = [...FIXTURE_SHELVES, academic];
  const academicTask = createTask('Read research paper', '14:30', academic.id);
  const tasks = [...FIXTURE_TASKS, academicTask];

  const removed = removeShelfAndTasks(shelves, tasks, academic.id);
  assert.equal(removed.shelves.length, 2);
  assert.equal(removed.tasks.length, 7);
});

test('sortTasksByTime sorts tasks chronologically', () => {
  const unsorted = [FIXTURE_TASKS[4], FIXTURE_TASKS[0], FIXTURE_TASKS[2]];
  const sorted = sortTasksByTime(unsorted);
  assert.deepEqual(
    sorted.map((t) => t.time),
    ['11:00', '13:15', '16:00'],
  );
});

test('findDueTasksForMinute triggers only on active date matching incomplete tasks once', () => {
  const dec17At1100 = new Date(2026, 11, 17, 11, 0, 12);
  const dec16At1100 = new Date(2026, 11, 16, 11, 0, 12);
  const notified = new Set<string>();

  assert.equal(findDueTasksForMinute(FIXTURE_TASKS, dec16At1100, notified, '2026-12-17').length, 0);

  const due = findDueTasksForMinute(FIXTURE_TASKS, dec17At1100, notified, '2026-12-17');
  assert.equal(due.length, 1);
  assert.equal(due[0].id, 'morning-1');

  notified.add('morning-1@11:00');
  assert.equal(findDueTasksForMinute(FIXTURE_TASKS, dec17At1100, notified, '2026-12-17').length, 0);
});

test('briefing and next task builders produce concise summaries across custom shelves', () => {
  const briefing = buildBriefingText(FIXTURE_TASKS, FIXTURE_SHELVES);
  assert.match(briefing, /7 of 7 tasks remaining/);
  assert.match(briefing, /4 in Morning Errands and 3 in Personal Works/);

  const target = getTaskTargetTimestamp('11:00', '2026-12-17');
  const nextText = buildNextTaskText(FIXTURE_TASKS, target - 120_000);
  assert.match(nextText, /Review lecture notes/);
});

test('loadPersistedState migrates legacy v1 storage, archives prior day, and persists history', () => {
  const store = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => {
      store.set(key, val);
    },
  };

  store.set(
    STORAGE_KEY,
    JSON.stringify({
      activeDateIso: '2026-12-17',
      shelves: [
        {
          id: 'town',
          name: 'Town',
          timeWindow: 'Morning',
          accent: 'amber',
          collapsed: false,
        },
      ],
      tasks: [
        {
          id: 'town-1',
          time: '11:00',
          title: 'Legacy task',
          group: 'town',
          completed: true,
        },
      ],
      preferences: {
        soundEnabled: false,
        notificationsEnabled: true,
        collapsedGroups: { town: true, personal: false },
      },
    }),
  );

  // Loading on Dec 19 auto-archives legacy Dec 17 record and resets completion for Dec 19
  const migrated = loadPersistedState(mockStorage, '2026-12-19');
  assert.equal(migrated.activeDateIso, '2026-12-19');
  assert.equal(migrated.history.length, 1);
  assert.equal(migrated.history[0].dateIso, '2026-12-17');
  assert.equal(migrated.history[0].completedTasks, 1);
  assert.equal(migrated.tasks[0].completed, false);
  assert.equal(migrated.preferences.voicePreset, DEFAULT_PREFERENCES.voicePreset);
  assert.equal(migrated.preferences.selectedTrackId, DEFAULT_PREFERENCES.selectedTrackId);
  assert.equal(migrated.preferences.focusMinutes, 25);

  const academic = createShelf('Academic', 'Evening', 'indigo');
  savePersistedState(mockStorage, {
    activeDateIso: '2026-12-19',
    todayFocusMinutes: 25,
    shelves: [...migrated.shelves, academic],
    tasks: [...migrated.tasks, createTask('Lecture prep', '19:00', academic.id)],
    history: migrated.history,
    preferences: {
      soundEnabled: true,
      notificationsEnabled: false,
      voicePreset: 'zephyr',
      selectedTrackId: 'ambiment',
      focusMinutes: 45,
    },
  });

  const reloaded = loadPersistedState(mockStorage, '2026-12-19');
  assert.equal(reloaded.preferences.voicePreset, 'zephyr');
  assert.equal(reloaded.preferences.selectedTrackId, 'ambiment');
  assert.equal(reloaded.preferences.focusMinutes, 45);
  assert.equal(reloaded.todayFocusMinutes, 25);
  assert.equal(reloaded.history.length, 1);
});

test('royalty-free music library filters by category and cycles tracks cleanly', () => {
  assert.equal(filterMusicTracksByCategory('All').length, ROYALTY_FREE_LIBRARY.length);
  const calmTracks = filterMusicTracksByCategory('Calm');
  assert.equal(calmTracks.every((t) => t.category === 'Calm'), true);
  assert.equal(calmTracks.length >= 2, true);

  assert.equal(getAdjacentMusicTrackId(calmTracks[0].id, 'next', calmTracks), calmTracks[1].id);
  assert.equal(getAdjacentMusicTrackId(calmTracks[0].id, 'prev', calmTracks), calmTracks[calmTracks.length - 1].id);
});

test('computeProductivityScore, rolloverToCurrentDate, and computeAggregateStats track streaks accurately', () => {
  assert.equal(formatDisplayDate('2026-12-19'), 'Sat, Dec 19, 2026');
  assert.equal(getLocalDateIso(new Date(2026, 11, 19, 8, 5, 0)), '2026-12-19');

  assert.equal(computeProductivityScore(0, 7, 0).score, 0);
  assert.equal(computeProductivityScore(7, 7, 0).score, 100);
  assert.equal(computeProductivityScore(7, 7, 50).label, 'Peak Flow');
  assert.equal(computeProductivityScore(4, 7, 25).score, 62); // 57.1 + 5 bonus

  const customShelf = createShelf('Study', 'Night', 'indigo');
  const day1State = {
    activeDateIso: '2026-12-17',
    todayFocusMinutes: 25,
    shelves: [...FIXTURE_SHELVES, customShelf],
    tasks: [
      { id: 't1', time: '09:00', title: 'Morning walk', shelfId: 'personal', completed: true },
      { id: 't2', time: '14:00', title: 'Read chapter', shelfId: customShelf.id, completed: false },
    ],
    history: [],
    preferences: DEFAULT_PREFERENCES,
  };

  // Same-day rollover is a no-op
  const noop = rolloverToCurrentDate(day1State, '2026-12-17');
  assert.equal(noop.rolledOver, false);

  // Midnight rollover into Dec 18 archives Dec 17, keeps shelves, resets checkmarks
  const rolled18 = rolloverToCurrentDate(day1State, '2026-12-18');
  assert.equal(rolled18.rolledOver, true);
  assert.equal(rolled18.state.activeDateIso, '2026-12-18');
  assert.equal(rolled18.state.todayFocusMinutes, 0);
  assert.equal(rolled18.state.shelves.length, 3);
  assert.equal(rolled18.state.tasks.every((t) => !t.completed), true);
  assert.equal(rolled18.state.history.length, 1);
  assert.equal(rolled18.state.history[0].dateIso, '2026-12-17');
  assert.equal(rolled18.state.history[0].completedTasks, 1);
  assert.equal(rolled18.state.history[0].totalTasks, 2);
  assert.equal(rolled18.state.history[0].focusMinutes, 25);

  // Complete both tasks on Dec 18 -> streak should be 2 days!
  const dec18Done = {
    ...rolled18.state,
    tasks: rolled18.state.tasks.map((t) => ({ ...t, completed: true })),
  };
  const agg = computeAggregateStats(
    dec18Done.activeDateIso,
    dec18Done.shelves,
    dec18Done.tasks,
    0,
    dec18Done.history,
  );
  assert.equal(agg.todayScore, 100);
  assert.equal(agg.streakDays, 2);
  assert.equal(agg.totalCompletedAllTime, 3);
  assert.equal(agg.totalTasksAllTime, 4);
  assert.equal(agg.overallCompletionRate, 75);
});

test('single-open wooden cabinet helpers keep at most one cabinet open at a time', () => {
  const threeOpen = [
    { id: 'a', name: 'Town', timeWindow: '', accent: 'amber' as const, collapsed: false },
    { id: 'b', name: 'Personal', timeWindow: '', accent: 'emerald' as const, collapsed: false },
    { id: 'c', name: 'Study', timeWindow: '', accent: 'indigo' as const, collapsed: false },
  ];

  const enforced = enforceSingleOpenShelf(threeOpen);
  assert.deepEqual(enforced.map((s) => s.collapsed), [false, true, true]);

  const toggledB = toggleSingleOpenShelf(enforced, 'b');
  assert.deepEqual(toggledB.map((s) => s.collapsed), [true, false, true]);

  const closedB = toggleSingleOpenShelf(toggledB, 'b');
  assert.deepEqual(closedB.map((s) => s.collapsed), [true, true, true]);

  const openedC = openOnlyShelf(closedB, 'c');
  assert.deepEqual(openedC.map((s) => s.collapsed), [true, true, false]);
});

test('stats never reset backward in time or when non-legacy activeDateIso is missing', () => {
  const todayState = {
    activeDateIso: '2026-12-23',
    todayFocusMinutes: 50,
    shelves: FIXTURE_SHELVES,
    tasks: FIXTURE_TASKS.map((t, i) => ({ ...t, completed: i < 3 })),
    history: [],
    preferences: DEFAULT_PREFERENCES,
  };

  // Backward clock/timezone shift MUST be a strict no-op
  const backward = rolloverToCurrentDate(todayState, '2026-12-22');
  assert.equal(backward.rolledOver, false);
  assert.equal(backward.state.todayFocusMinutes, 50);
  assert.equal(backward.state.tasks.filter((t) => t.completed).length, 3);
  assert.equal(backward.state.history.length, 0);

  // Invalid calendar date MUST be a strict no-op
  const invalid = rolloverToCurrentDate(todayState, '2026-02-31');
  assert.equal(invalid.rolledOver, false);
  assert.equal(invalid.state.todayFocusMinutes, 50);

  // Reloading a non-legacy save missing activeDateIso preserves today's progress
  const store = new Map<string, string>();
  const mockStorage: StorageLike = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => store.set(key, val),
  };
  store.set(
    STORAGE_KEY,
    JSON.stringify({
      todayFocusMinutes: 25,
      shelves: FIXTURE_SHELVES,
      tasks: FIXTURE_TASKS.map((t, i) => ({ ...t, completed: i < 2 })),
      history: [],
      preferences: DEFAULT_PREFERENCES,
    }),
  );
  const reloaded = loadPersistedState(mockStorage, '2026-12-23');
  assert.equal(reloaded.activeDateIso, '2026-12-23');
  assert.equal(reloaded.todayFocusMinutes, 25);
  assert.equal(reloaded.tasks.filter((t) => t.completed).length, 2);

  // Reloading a save slightly ahead of local date adjusts date without wiping today's stats
  store.set(
    STORAGE_KEY,
    JSON.stringify({
      activeDateIso: '2026-12-24',
      todayFocusMinutes: 40,
      shelves: FIXTURE_SHELVES,
      tasks: FIXTURE_TASKS.map((t, i) => ({ ...t, completed: i < 4 })),
      history: [],
      preferences: DEFAULT_PREFERENCES,
    }),
  );
  const adjusted = loadPersistedState(mockStorage, '2026-12-23');
  assert.equal(adjusted.activeDateIso, '2026-12-23');
  assert.equal(adjusted.todayFocusMinutes, 40);
  assert.equal(adjusted.tasks.filter((t) => t.completed).length, 4);
  assert.equal(adjusted.history.length, 0);
});

test('notification modes trigger Normal (5m, due) and Rapid (5m, 3m, 2m, 1m, due) alerts accurately', () => {
  assert.deepEqual(getNotificationOffsetsForMode('normal'), [5, 0]);
  assert.deepEqual(getNotificationOffsetsForMode('rapid'), [5, 3, 2, 1, 0]);

  const tasks = [
    { id: 't-alert', time: '18:00', title: 'Study session', shelfId: 'personal', completed: false },
    { id: 't-done', time: '18:00', title: 'Finished task', shelfId: 'personal', completed: true },
  ];

  // Normal mode checks 5m before and on-time only
  const normalNotified = new Set<string>();
  const at1755 = new Date(2026, 11, 23, 17, 55, 10);
  const at1757 = new Date(2026, 11, 23, 17, 57, 10);
  const at1800 = new Date(2026, 11, 23, 18, 0, 10);

  const normal5 = findDueTaskAlerts(tasks, at1755, normalNotified, '2026-12-23', 'normal');
  assert.equal(normal5.length, 1);
  assert.equal(normal5[0].offsetMinutes, 5);
  assert.equal(formatAlertTimingLabel(normal5[0].offsetMinutes, normal5[0].task.time), 'In 5 min · 06:00 PM');
  normalNotified.add(normal5[0].key);
  // Deduplicated on same minute
  assert.equal(findDueTaskAlerts(tasks, at1755, normalNotified, '2026-12-23', 'normal').length, 0);
  // Normal mode stays silent at 3 min before
  assert.equal(findDueTaskAlerts(tasks, at1757, normalNotified, '2026-12-23', 'normal').length, 0);
  // Normal mode alerts at assigned time
  const normalDue = findDueTaskAlerts(tasks, at1800, normalNotified, '2026-12-23', 'normal');
  assert.equal(normalDue.length, 1);
  assert.equal(normalDue[0].offsetMinutes, 0);
  assert.equal(formatAlertTimingLabel(0, '18:00'), 'Due now · 06:00 PM');

  // Rapid mode checks 5, 3, 2, 1, and 0 minutes before
  const rapidNotified = new Set<string>();
  const rapidOffsetsHit: number[] = [];
  for (const min of [54, 55, 56, 57, 58, 59, 60]) {
    const hour = min === 60 ? 18 : 17;
    const minute = min === 60 ? 0 : min;
    const now = new Date(2026, 11, 23, hour, minute, 5);
    const alerts = findDueTaskAlerts(tasks, now, rapidNotified, '2026-12-23', 'rapid');
    for (const a of alerts) {
      rapidNotified.add(a.key);
      rapidOffsetsHit.push(a.offsetMinutes);
    }
  }
  assert.deepEqual(rapidOffsetsHit, [5, 3, 2, 1, 0]);
});

test('rollover retires completed once tasks, carries over unfinished once tasks, keeps empty shelves, and skips unscheduled weekday tasks', () => {
  const shelf = createShelf('Reading', 'Evening', 'emerald');
  const emptyShelf = createShelf('Notes', 'Anytime', 'slate');

  // 2026-12-26 is Saturday; 2026-12-25 is Friday
  const fridayState = {
    activeDateIso: '2026-12-25',
    todayFocusMinutes: 15,
    shelves: [shelf, emptyShelf],
    tasks: [
      {
        id: 'once-done',
        time: '09:00',
        title: 'Submit form',
        shelfId: shelf.id,
        completed: true,
        recurrence: 'once' as const,
        scheduledDateIso: '2026-12-25',
      },
      {
        id: 'once-open',
        time: '11:00',
        title: 'Buy notebook',
        shelfId: shelf.id,
        completed: false,
        recurrence: 'once' as const,
        scheduledDateIso: '2026-12-25',
      },
      {
        id: 'weekday-only',
        time: '15:00',
        title: 'Standup prep',
        shelfId: shelf.id,
        completed: true,
        recurrence: 'weekdays' as const,
      },
      {
        id: 'daily-task',
        time: '20:00',
        title: 'Journal',
        shelfId: shelf.id,
        completed: true,
        recurrence: 'daily' as const,
      },
    ],
    history: [],
    preferences: DEFAULT_PREFERENCES,
  };

  // Roll over from Friday Dec 25 -> Saturday Dec 26
  const rolledSat = rolloverToCurrentDate(fridayState, '2026-12-26');
  assert.equal(rolledSat.rolledOver, true);
  // Empty secondary shelf survives rollover
  assert.equal(rolledSat.state.shelves.length, 2);
  assert.ok(rolledSat.state.shelves.some((s) => s.id === emptyShelf.id));

  // Completed one-time task is archived in Friday history AND retired from active tasks
  assert.equal(rolledSat.state.history.length, 1);
  assert.equal(rolledSat.state.history[0].totalTasks, 4);
  assert.equal(rolledSat.state.history[0].completedTasks, 3);
  assert.equal(rolledSat.state.tasks.some((t) => t.id === 'once-done'), false);

  // Unfinished one-time task carries over unchecked and is flagged as carried over
  const carried = rolledSat.state.tasks.find((t) => t.id === 'once-open');
  assert.ok(carried);
  assert.equal(carried.completed, false);
  assert.equal(carried.scheduledDateIso, '2026-12-25');
  assert.equal(isTaskCarriedOver(carried, '2026-12-26'), true);
  assert.equal(isTaskDueOnActiveDay(carried, '2026-12-26'), true);

  // Weekday task stays on shelf, resets completed to false, and is NOT due on Saturday
  const weekday = rolledSat.state.tasks.find((t) => t.id === 'weekday-only');
  assert.ok(weekday);
  assert.equal(weekday.completed, false);
  assert.deepEqual(weekday.completedDates, ['2026-12-25']);
  assert.equal(isTaskDueOnActiveDay(weekday, '2026-12-26'), false);

  // Daily task resets unchecked and preserves history
  const daily = rolledSat.state.tasks.find((t) => t.id === 'daily-task');
  assert.ok(daily);
  assert.equal(daily.completed, false);
  assert.deepEqual(daily.completedDates, ['2026-12-25']);
  assert.equal(isTaskDueOnActiveDay(daily, '2026-12-26'), true);

  // Alerts and nextPendingTask ignore the unscheduled weekday task on Saturday
  const satMorning = new Date(2026, 11, 26, 14, 55, 0);
  assert.equal(
    findDueTaskAlerts(rolledSat.state.tasks, satMorning, new Set(), '2026-12-26', 'normal').length,
    0,
  );
  const nextOnSat = getNextPendingTask(rolledSat.state.tasks, satMorning.getTime(), '2026-12-26');
  assert.equal(nextOnSat?.id, 'daily-task');

  // Saturday -> Sunday archive should exclude the unscheduled weekday-only task from totalTasks
  const satDone = {
    ...rolledSat.state,
    tasks: rolledSat.state.tasks.map((t) =>
      t.id === 'once-open' || t.id === 'daily-task' ? { ...t, completed: true } : t,
    ),
  };
  const rolledSun = rolloverToCurrentDate(satDone, '2026-12-27');
  const satRecord = rolledSun.state.history.find((h) => h.dateIso === '2026-12-26');
  assert.ok(satRecord);
  assert.equal(satRecord.totalTasks, 2);
  assert.equal(satRecord.completedTasks, 2);
  assert.equal(satRecord.completionRate, 100);
  // Now completed carried-over one-time task is retired on Sunday
  assert.equal(rolledSun.state.tasks.some((t) => t.id === 'once-open'), false);
});

