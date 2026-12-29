import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PersistedAssistantState } from '../types/assistant';
import { DEFAULT_PREFERENCES, createShelf, createTask } from './schedule';
import {
  PINNED_ROUTINE_SHELF_ID,
  buildCompanionContext,
  buildLocalCompanionReply,
  buildPersonalizedQuickCommands,
  createPinnedGoal,
  parseValidCompanionMessages,
  syncPinnedRoutineShelf,
} from './timetable';
import {
  applyCompanionActions,
  parseLocalCompanionActions,
  sanitizeCompanionActions,
} from './companionActions';

function buildFixtureState(activeDateIso = '2026-12-24'): PersistedAssistantState {
  const studyShelf = createShelf('Deep Study', 'Morning', 'indigo');
  const errandsShelf = createShelf('Errands', 'Afternoon', 'amber');
  const g1 = createPinnedGoal({
    title: 'Morning Walk',
    time: '07:00',
    durationMinutes: 30,
    recurrence: 'daily',
    phase: 'days_1_30',
    pinned: true,
    createdDateIso: '2026-12-20',
  });
  g1.completedDates = ['2026-12-22', '2026-12-23'];

  const g2 = createPinnedGoal({
    title: 'Deep Reading',
    time: '20:00',
    durationMinutes: 45,
    recurrence: 'daily',
    phase: 'days_1_30',
    pinned: true,
    createdDateIso: '2026-12-20',
  });

  const t1 = createTask('Review physics notes', '08:00', studyShelf.id, {
    estimatedMinutes: 45,
    priority: 'core',
    recurrence: 'once',
    completedDates: [],
  });
  const t2 = createTask('Buy groceries', '17:30', errandsShelf.id, {
    estimatedMinutes: 30,
    priority: 'normal',
    recurrence: 'once',
    completedDates: [],
  });

  const synced = syncPinnedRoutineShelf([studyShelf, errandsShelf], [t1, t2], [g1, g2], activeDateIso);
  return {
    activeDateIso,
    todayFocusMinutes: 25,
    shelves: synced.shelves,
    tasks: synced.tasks,
    pinnedGoals: [g1, g2],
    companionMessages: [],
    history: [
      {
        dateIso: '2026-12-23',
        totalTasks: 5,
        completedTasks: 4,
        pendingTasks: 1,
        completionRate: 80,
        productivityScore: 84,
        focusMinutes: 60,
        shelfBreakdown: [],
        tasks: [],
      },
    ],
    customTemplates: [],
    weeklyReviewNotes: { 'week-2026-12-21': 'Too sleepy after 9pm.' },
    userProfile: {
      name: 'Ali',
      mainGoal: 'Finish exams calmly',
      motto: 'Small steps daily',
      avatarAccent: 'emerald',
      dailyFocusTargetMinutes: 90,
      onboardingCompleted: true,
      createdAt: '2026-12-20',
    },
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

describe('sanitizeCompanionActions', () => {
  it('filters invalid types, bad times, bad dates, and caps length at 12', () => {
    const raw = [
      { type: 'unknown_hack', payload: 'x' },
      { type: 'add_task', title: 'Valid task', time24: '09:30', estimatedMinutes: 999 },
      { type: 'add_task', title: 'Bad time', time24: '25:99' },
      { type: 'tick_goal_date', title: 'Morning Walk', dateIso: 'not-a-date' },
      { type: 'navigate', target: 'monthly' },
      { type: 'navigate', target: 'hacked_screen' },
      { type: 'pin_goal', title: 'Breathwork', time24: '06:45', durationMinutes: 2 },
    ];
    const clean = sanitizeCompanionActions(raw);
    assert.equal(clean.length, 3);
    assert.equal(clean[0].type, 'add_task');
    if (clean[0].type === 'add_task') {
      assert.equal(clean[0].estimatedMinutes, 240);
    }
    assert.equal(clean[1].type, 'navigate');
    assert.equal(clean[2].type, 'pin_goal');
    if (clean[2].type === 'pin_goal') {
      assert.equal(clean[2].durationMinutes, 5);
    }

    const tooMany = Array.from({ length: 20 }, (_, i) => ({
      type: 'create_shelf',
      name: `Shelf ${i}`,
    }));
    assert.equal(sanitizeCompanionActions(tooMany).length, 12);
  });
});

describe('applyCompanionActions', () => {
  const now = new Date('2026-12-24T12:00:00');

  it('creates and deletes custom shelves while protecting Pinned Routine', () => {
    const state = buildFixtureState();
    const created = applyCompanionActions({
      state,
      actions: [{ type: 'create_shelf', name: 'Evening Calm', accent: 'teal' }],
      now,
    });
    assert.equal(created.didMutate, true);
    assert.ok(created.nextState.shelves.some((s) => s.name === 'Evening Calm'));

    const protectedDel = applyCompanionActions({
      state: created.nextState,
      actions: [{ type: 'delete_shelf', shelfId: PINNED_ROUTINE_SHELF_ID }],
      now,
    });
    assert.equal(protectedDel.didMutate, false);
    assert.ok(protectedDel.nextState.shelves.some((s) => s.id === PINNED_ROUTINE_SHELF_ID));
    assert.ok(protectedDel.skippedSummaries.some((s) => s.includes('protected')));

    const deleted = applyCompanionActions({
      state: created.nextState,
      actions: [{ type: 'delete_shelf', shelfName: 'Evening Calm' }],
      now,
    });
    assert.equal(deleted.didMutate, true);
    assert.ok(!deleted.nextState.shelves.some((s) => s.name === 'Evening Calm'));
  });

  it('adds, completes, reschedules, and deletes tasks seamlessly', () => {
    const state = buildFixtureState();
    const added = applyCompanionActions({
      state,
      actions: [
        { type: 'add_task', title: 'Email mentor', time24: '15:00', shelfName: 'Errands' },
      ],
      now,
    });
    assert.equal(added.didMutate, true);
    assert.ok(added.nextState.tasks.some((t) => t.title === 'Email mentor'));

    const completed = applyCompanionActions({
      state: added.nextState,
      actions: [{ type: 'complete_task', title: 'Email mentor' }],
      now,
    });
    assert.equal(
      completed.nextState.tasks.find((t) => t.title === 'Email mentor')?.completed,
      true,
    );

    const moved = applyCompanionActions({
      state: completed.nextState,
      actions: [{ type: 'reschedule_task', title: 'Email mentor', time24: '16:30', shelfName: 'Deep Study' }],
      now,
    });
    const movedTask = moved.nextState.tasks.find((t) => t.title === 'Email mentor');
    assert.equal(movedTask?.time, '16:30');
    assert.equal(
      moved.nextState.shelves.find((s) => s.id === movedTask?.shelfId)?.name,
      'Deep Study',
    );

    const removed = applyCompanionActions({
      state: moved.nextState,
      actions: [{ type: 'delete_task', title: 'Email mentor' }],
      now,
    });
    assert.ok(!removed.nextState.tasks.some((t) => t.title === 'Email mentor'));
  });

  it('pins, updates, ticks past dates, blocks future dates, and syncs Pinned Routine', () => {
    const state = buildFixtureState();

    // Pin new goal
    const pinned = applyCompanionActions({
      state,
      actions: [
        { type: 'pin_goal', title: 'Spanish Practice', time24: '06:30', durationMinutes: 20 },
      ],
      now,
    });
    assert.equal(pinned.didMutate, true);
    assert.ok(pinned.nextState.pinnedGoals?.some((g) => g.title === 'Spanish Practice'));
    assert.ok(
      pinned.nextState.tasks.some(
        (t) => t.shelfId === PINNED_ROUTINE_SHELF_ID && t.title === 'Spanish Practice',
      ),
    );

    // Tick past date (allowed!)
    const pastTick = applyCompanionActions({
      state: pinned.nextState,
      actions: [
        { type: 'tick_goal_date', title: 'Morning Walk', dateIso: '2026-12-21', completed: true },
      ],
      now,
    });
    assert.equal(pastTick.didMutate, true);
    const walk = pastTick.nextState.pinnedGoals?.find((g) => g.title === 'Morning Walk');
    assert.ok(walk?.completedDates.includes('2026-12-21'));

    // Tick future date (STRICTLY BLOCKED!)
    const futureTick = applyCompanionActions({
      state: pastTick.nextState,
      actions: [
        { type: 'tick_goal_date', title: 'Morning Walk', dateIso: '2026-12-25', completed: true },
      ],
      now,
    });
    assert.equal(futureTick.didMutate, false);
    assert.equal(futureTick.mutatingKind, 'blocked');
    assert.equal(futureTick.blockedFutureAttempt?.dateIso, '2026-12-25');
    assert.ok(
      !futureTick.nextState.pinnedGoals
        ?.find((g) => g.title === 'Morning Walk')
        ?.completedDates.includes('2026-12-25'),
    );
  });

  it('recovers overdue goals and secondary tasks into later open slots', () => {
    const state = buildFixtureState();
    const res = applyCompanionActions({
      state,
      actions: [{ type: 'recover_past_goals', includeSecondary: true }],
      now, // 12:00 PM — Morning Walk (07:00) and Review physics notes (08:00) are overdue
    });
    assert.equal(res.didMutate, true);
    const walk = res.nextState.pinnedGoals?.find((g) => g.title === 'Morning Walk');
    const phys = res.nextState.tasks.find((t) => t.title === 'Review physics notes');
    assert.ok(walk && walk.time >= '12:00', `expected walk >= 12:00, got ${walk?.time}`);
    assert.ok(phys && phys.time >= '12:00', `expected phys >= 12:00, got ${phys?.time}`);
  });

  it('saves reflection notes, updates profile, handles navigation and blueprint requests', () => {
    const state = buildFixtureState();
    const res = applyCompanionActions({
      state,
      actions: [
        { type: 'update_review_note', text: 'Move reading before dinner.' },
        { type: 'update_profile', mainGoal: 'Ace December finals', dailyFocusTargetMinutes: 120 },
        { type: 'navigate', target: 'monthly' },
        { type: 'propose_blueprint', goal: '30-day fitness restart', timeframeMinutes: 60 },
      ],
      now,
    });
    assert.equal(res.didMutate, true);
    assert.ok(Object.values(res.nextState.weeklyReviewNotes ?? {}).includes('Move reading before dinner.'));
    assert.equal(res.nextState.userProfile?.mainGoal, 'Ace December finals');
    assert.equal(res.nextState.userProfile?.dailyFocusTargetMinutes, 120);
    assert.equal(res.navigation?.windowTab, 'planner');
    assert.equal(res.navigation?.timetableViewMode, 'monthly');
    assert.equal(res.proposeBlueprint?.goal, '30-day fitness restart');
  });
});

describe('parseLocalCompanionActions & enriched context', () => {
  const now = new Date('2026-12-24T12:00:00');

  it('parses common offline fallback commands accurately', () => {
    const state = buildFixtureState();
    assert.equal(parseLocalCompanionActions('create shelf Journal', state, now)[0]?.type, 'create_shelf');
    assert.equal(parseLocalCompanionActions('open monthly timetable', state, now)[0]?.type, 'navigate');
    assert.equal(parseLocalCompanionActions('recover overdue goals', state, now)[0]?.type, 'recover_past_goals');
    const pin = parseLocalCompanionActions('pin Sketching at 6:30 pm', state, now);
    assert.equal(pin[0]?.type, 'pin_goal');
    if (pin[0]?.type === 'pin_goal') {
      assert.equal(pin[0].time24, '18:30');
    }
    const tickTom = parseLocalCompanionActions('tick Morning Walk tomorrow', state, now);
    assert.equal(tickTom[0]?.type, 'tick_goal_date');
    if (tickTom[0]?.type === 'tick_goal_date') {
      assert.equal(tickTom[0].dateIso, '2026-12-25');
    }
  });

  it('builds enriched full-data companion context and persists appliedActions', () => {
    const state = buildFixtureState();
    const ctx = buildCompanionContext({
      pinnedGoals: state.pinnedGoals ?? [],
      tasks: state.tasks,
      shelves: state.shelves,
      history: state.history,
      todayFocusMinutes: state.todayFocusMinutes,
      activeDateIso: state.activeDateIso,
      now,
      weeklyReviewNotes: state.weeklyReviewNotes,
      userProfile: state.userProfile,
    });
    assert.equal(ctx.shelves?.length, 3); // Deep Study, Errands, Pinned Routine
    assert.equal(ctx.historySummary?.length, 1);
    assert.equal(ctx.reviewNotes?.length, 1);
    assert.ok(ctx.pinnedSummaries.some((p) => (p.missedPastDates?.length ?? 0) > 0));
    const cmds = buildPersonalizedQuickCommands(ctx);
    assert.ok(cmds.length >= 2);
    const histReply = buildLocalCompanionReply('how is my history?', ctx);
    assert.ok(histReply.includes('1 recent day'));

    const parsedMsgs = parseValidCompanionMessages([
      {
        id: 'm1',
        role: 'assistant',
        text: 'Done!',
        timestamp: 12345,
        appliedActions: ['Created shelf: Journal'],
      },
    ]);
    assert.deepEqual(parsedMsgs[0]?.appliedActions, ['Created shelf: Journal']);
  });
});
