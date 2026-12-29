import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildEveningWrapUp,
  buildFirstStepGoalBreakdown,
  buildMorningNote,
  detectComebackPlan,
  extractMemoryUpdatesFromMessage,
  formatAllDoneMessage,
  formatFiveMinuteReminder,
  formatPersonalizedGreeting,
  mergeExtractedMemory,
  sanitizeSaturnMemory,
  shouldConfirmCompanionActions,
} from './saturnMemory.ts';
import type { CompanionContextSnapshot } from './timetable.ts';

function makeContext(overrides: Partial<CompanionContextSnapshot> = {}): CompanionContextSnapshot {
  return {
    activeDateIso: '2026-12-26',
    currentTimeLabel: '09:00',
    userName: 'Danish',
    mainGoal: 'Study DSA',
    motto: '',
    weightedScore: 70,
    todayFocusMinutes: 25,
    shelfCount: 2,
    totalTasks: 3,
    completedTasks: 1,
    overduePinnedTitles: [],
    nextPinnedTitle: 'Morning Review',
    secondaryPendingTitles: ['Read Chapter 4'],
    allTasks: [
      { id: 't1', title: 'Morning Review', time: '09:00', completed: true, shelfName: 'Study' },
      { id: 't2', title: 'Solve 2 array problems', time: '10:30', completed: false, shelfName: 'Study' },
      { id: 't3', title: 'Evening walk', time: '18:00', completed: false, shelfName: 'Health' },
    ],
    pinnedSummaries: [],
    openGaps: [{ start24: '11:00', end24: '12:30', durationMinutes: 90, label: '11:00 AM – 12:30 PM' }],
    scheduleIssues: [],
    customTemplates: [],
    workSchedule: {
      enabled: true,
      label: 'College',
      startTime: '09:00',
      endTime: '15:00',
      activeDays: [1, 2, 3, 4, 5],
      commuteMinutes: 30,
      isBusyToday: true,
      totalFreeMinutes: 240,
    },
    weeklyReviewNotes: {},
    ...overrides,
  } as CompanionContextSnapshot;
}

test('sanitizeSaturnMemory normalizes invalid shapes and preserves valid notes', () => {
  const empty = sanitizeSaturnMemory(null);
  assert.equal(empty.enabled, true);
  assert.deepEqual(empty.notes, []);

  const cleaned = sanitizeSaturnMemory({
    enabled: false,
    whyItMatters: '  Build a calm routine  ',
    bestFocusTime: 'invalid-slot',
    motivators: 'Tea and quiet desk',
    distractions: 'Short videos',
    notes: [
      { id: 'n1', text: 'Prefers short checklists', updatedAt: 100 },
      { id: 'n2', text: '   ', updatedAt: 200 },
    ],
  });
  assert.equal(cleaned.enabled, false);
  assert.equal(cleaned.whyItMatters, 'Build a calm routine');
  assert.equal(cleaned.bestFocusTime, '');
  assert.equal(cleaned.motivators, 'Tea and quiet desk');
  assert.equal(cleaned.distractions, 'Short videos');
  assert.equal(cleaned.notes?.length, 1);
  assert.equal(cleaned.notes?.[0].text, 'Prefers short checklists');
});

test('extractMemoryUpdatesFromMessage saves only explicit user statements', () => {
  assert.equal(extractMemoryUpdatesFromMessage('What is on my schedule today?'), null);

  const callMe = extractMemoryUpdatesFromMessage('Please call me Danish.');
  assert.equal(callMe?.name, 'Danish');

  const focus = extractMemoryUpdatesFromMessage('I focus best in the night.');
  assert.equal(focus?.bestFocusTime, 'night');

  const eveningAlias = extractMemoryUpdatesFromMessage('I study best in the evening');
  assert.equal(eveningAlias?.bestFocusTime, 'night');

  const motiv = extractMemoryUpdatesFromMessage('What motivates me is finishing early.');
  assert.equal(motiv?.motivators, 'finishing early');

  const distract = extractMemoryUpdatesFromMessage('I get distracted by phone notifications.');
  assert.equal(distract?.distractions, 'phone notifications');

  const note = extractMemoryUpdatesFromMessage('Remember that Fridays are lighter days.');
  assert.equal(note?.note, 'Fridays are lighter days');

  const merged = mergeExtractedMemory(undefined, {
    name: 'Danish',
    bestFocusTime: 'morning',
    note: 'Take a 5m stretch break',
    labels: ['Call you "Danish"'],
  });
  assert.equal(merged.name, 'Danish');
  assert.equal(merged.bestFocusTime, 'morning');
  assert.equal(merged.saturnMemory?.bestFocusTime, 'morning');
  assert.equal(merged.saturnMemory?.notes?.length, 1);
});

test('personal wording helpers support names and neutral fallbacks', () => {
  assert.equal(formatPersonalizedGreeting('Danish', new Date(2026, 11, 26, 8, 30)), 'Good morning, Danish');
  assert.equal(formatPersonalizedGreeting('', new Date(2026, 11, 26, 14, 0)), 'Good afternoon');
  assert.equal(formatPersonalizedGreeting('Danish', new Date(2026, 11, 26, 19, 15)), 'Good evening, Danish');

  assert.equal(formatAllDoneMessage('Danish'), 'All done for today, Danish. Enjoy your rest.');
  assert.equal(formatAllDoneMessage(null), 'All done for today. Enjoy your rest.');

  assert.equal(
    formatFiveMinuteReminder('Read Chapter 4'),
    '5 minutes to Read Chapter 4. Ready when you are.',
  );
});

test('shouldConfirmCompanionActions guards deletes, bulk actions, and multi-item updates', () => {
  assert.equal(
    shouldConfirmCompanionActions([{ type: 'add_task', title: 'Read', time24: '10:00' }]).needsConfirm,
    false,
  );
  assert.equal(
    shouldConfirmCompanionActions([{ type: 'delete_task', title: 'Old task' }]).needsConfirm,
    true,
  );
  assert.equal(
    shouldConfirmCompanionActions([{ type: 'recover_past_goals' }]).needsConfirm,
    true,
  );
  assert.equal(
    shouldConfirmCompanionActions([
      { type: 'add_task', title: 'A', time24: '10:00' },
      { type: 'add_task', title: 'B', time24: '11:00' },
    ]).needsConfirm,
    true,
  );
});

test('morning note, evening wrap-up, comeback help, and first-step breakdown return clear guidance', () => {
  const ctx = makeContext();
  const morning = buildMorningNote(ctx, new Date(2026, 11, 26, 9, 0), 'buddy');
  assert.equal(morning.kind, 'morning');
  assert.equal(morning.greeting, 'Good morning, Danish');
  assert.equal(morning.freeTimeLabel, '4h free');
  assert.deepEqual(morning.topTasks, ['Solve 2 array problems', 'Evening walk']);

  const evening = buildEveningWrapUp(ctx, new Date(2026, 11, 26, 19, 0), 'mentor');
  assert.equal(evening.kind, 'evening');
  assert.equal(evening.doneCount, 1);
  assert.deepEqual(evening.doneTitles, ['Morning Review']);
  assert.match(evening.reflectionPrompt, /weekly reflection/i);

  assert.equal(detectComebackPlan(ctx), null);
  const comeback = detectComebackPlan(
    makeContext({
      overduePinnedTitles: ['Deep Study'],
      pinnedSummaries: [
        {
          id: 'g1',
          title: 'Deep Study',
          time: '09:00',
          streak: 0,
          doneToday: false,
          missedPastDates: ['2026-12-24', '2026-12-25'],
        } as CompanionContextSnapshot['pinnedSummaries'][number],
      ],
    }),
  );
  assert.equal(comeback?.needed, true);
  assert.equal(comeback?.missedDays, 2);
  assert.equal(comeback?.suggestedMinutes, 15);
  assert.equal(comeback?.suggestedSlotLabel, '11:00 AM – 12:30 PM');

  const firstStep = buildFirstStepGoalBreakdown('Finish thesis outline', ctx);
  assert.equal(firstStep.minutes, 15);
  assert.match(firstStep.firstStep, /Finish thesis outline/);
});
