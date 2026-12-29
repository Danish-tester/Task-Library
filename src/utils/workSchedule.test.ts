import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TaskItem, TaskShelf, WorkSchedule } from '../types/assistant';
import {
  DEFAULT_WORK_SCHEDULE,
  WORK_SCHEDULE_PRESETS,
  computeDailyFreeSummary,
  doesTimeOverlapBusyWindow,
  formatWeekdaySummary,
  getEffectiveBusyIntervalMinutes,
  isWorkScheduleActiveOnDate,
  sanitizeWorkSchedule,
} from './workSchedule';
import {
  buildLocalGoalBlueprint,
  detectScheduleIssues,
  findDayTimeGaps,
  findNextAvailableGapStart,
} from './planner';
import { buildCompanionContext, buildLocalCompanionReply } from './timetable';

const COLLEGE_SCHEDULE: WorkSchedule = {
  enabled: true,
  label: 'College',
  startTime: '09:00',
  endTime: '16:00',
  commuteBufferMinutes: 30,
  windDownTime: '22:30',
  activeWeekdays: [1, 2, 3, 4, 5],
};

// Wednesday, Dec 23, 2026 at 07:30 AM local
const WEDNESDAY_MORNING = new Date(2026, 11, 23, 7, 30, 0, 0);
// Sunday, Dec 27, 2026 at 09:00 AM local
const SUNDAY_MORNING = new Date(2026, 11, 27, 9, 0, 0, 0);

const SAMPLE_SHELVES: TaskShelf[] = [
  { id: 's1', name: 'Study', timeWindow: 'Evening', accent: 'indigo', collapsed: false },
];

describe('workSchedule utilities', () => {
  it('provides School, College, and Office presets', () => {
    const ids = WORK_SCHEDULE_PRESETS.map((p) => p.id);
    assert.deepEqual(ids, ['school', 'college', 'office']);
  });

  it('sanitizes invalid times and clamps commute buffer', () => {
    const cleaned = sanitizeWorkSchedule({
      enabled: true,
      label: '  Office  ',
      startTime: '17:00',
      endTime: '09:00', // inverted
      commuteBufferMinutes: 250,
      windDownTime: '23:00',
      activeWeekdays: [1, 3, 3, 5, 9],
    });
    assert.ok(cleaned);
    assert.equal(cleaned.label, 'Office');
    assert.equal(cleaned.commuteBufferMinutes, 120);
    assert.deepEqual(cleaned.activeWeekdays, [1, 3, 5]);
    assert.equal(cleaned.endTime, '21:00');
  });

  it('detects active weekdays vs days off', () => {
    assert.equal(isWorkScheduleActiveOnDate(COLLEGE_SCHEDULE, WEDNESDAY_MORNING), true);
    assert.equal(isWorkScheduleActiveOnDate(COLLEGE_SCHEDULE, SUNDAY_MORNING), false);
    assert.equal(
      isWorkScheduleActiveOnDate({ ...DEFAULT_WORK_SCHEDULE, enabled: false }, WEDNESDAY_MORNING),
      false,
    );
  });

  it('applies commute buffer before and after core busy hours', () => {
    const interval = getEffectiveBusyIntervalMinutes(COLLEGE_SCHEDULE, WEDNESDAY_MORNING);
    assert.ok(interval);
    assert.equal(interval.startTime24, '08:30');
    assert.equal(interval.endTime24, '16:30');
    assert.equal(interval.durationMinutes, 480);
    assert.equal(doesTimeOverlapBusyWindow('10:00', 30, interval), true);
    assert.equal(doesTimeOverlapBusyWindow('08:15', 30, interval), true);
    assert.equal(doesTimeOverlapBusyWindow('16:30', 30, interval), false);
  });

  it('computes free/rest summary cleanly and formats weekdays', () => {
    const workDay = computeDailyFreeSummary(COLLEGE_SCHEDULE, WEDNESDAY_MORNING);
    assert.equal(workDay.activeToday, true);
    assert.equal(workDay.freeBeforeMinutes, 90); // 07:00 to 08:30
    assert.equal(workDay.freeAfterMinutes, 360); // 16:30 to 22:30
    assert.equal(workDay.totalFreeMinutes, 450);
    assert.match(workDay.formattedSummary, /College/);

    const offDay = computeDailyFreeSummary(COLLEGE_SCHEDULE, SUNDAY_MORNING);
    assert.equal(offDay.activeToday, false);
    assert.equal(offDay.busyMinutes, 0);
    assert.equal(formatWeekdaySummary([1, 2, 3, 4, 5]), 'Mon – Fri');
    assert.equal(formatWeekdaySummary([1, 2, 3, 4, 5, 6]), 'Mon – Sat');
  });
});

describe('planner integration with working day schedule', () => {
  it('subtracts busy hours and respects windDownTime in findDayTimeGaps', () => {
    const timeline = findDayTimeGaps([], WEDNESDAY_MORNING, 30, COLLEGE_SCHEDULE);
    assert.equal(timeline.windowEndMinutes, 22 * 60 + 30);
    // No free gap should overlap 08:30–16:30
    const overlap = timeline.gaps.some((g) => g.startMinutes < 16 * 60 + 30 && g.endMinutes > 8 * 60 + 30);
    assert.equal(overlap, false);
    assert.ok(timeline.gaps.some((g) => g.startTime24 === '16:30'));
  });

  it('skips busy hours in findNextAvailableGapStart', () => {
    const midCollege = new Date(2026, 11, 23, 11, 10, 0, 0);
    const nextSlot = findNextAvailableGapStart([], midCollege, undefined, COLLEGE_SCHEDULE);
    assert.equal(nextSlot, '16:30');
  });

  it('flags tasks during busy hours and suggests free evening slot', () => {
    const tasks: TaskItem[] = [
      { id: 't1', title: 'Read notes', time: '11:00', shelfId: 's1', completed: false },
      { id: 't2', title: 'Evening sketch', time: '18:00', shelfId: 's1', completed: false },
    ];
    const issues = detectScheduleIssues(tasks, SAMPLE_SHELVES, WEDNESDAY_MORNING, COLLEGE_SCHEDULE);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].kind, 'busy');
    assert.equal(issues[0].suggestedTime, '16:30');
    assert.match(issues[0].reason, /College/);
  });

  it('keeps local goal blueprint blocks outside busy hours', () => {
    const midCollege = new Date(2026, 11, 23, 10, 0, 0, 0);
    const bp = buildLocalGoalBlueprint(
      'Revise physics',
      60,
      midCollege,
      SAMPLE_SHELVES,
      [],
      COLLEGE_SCHEDULE,
    );
    const times = bp.shelves[0].tasks.map((t) => t.time);
    assert.ok(times.every((t) => t >= '16:30'));
  });
});

describe('companion grounding with working day schedule', () => {
  it('injects working schedule summary into companion context and replies', () => {
    const ctx = buildCompanionContext({
      pinnedGoals: [],
      tasks: [],
      shelves: SAMPLE_SHELVES,
      activeDateIso: '2026-12-23',
      now: WEDNESDAY_MORNING,
      userProfile: {
        name: 'Danish',
        mainGoal: 'Ship my best project',
        workSchedule: COLLEGE_SCHEDULE,
      },
    });
    assert.ok(ctx.workSchedule);
    assert.equal(ctx.workSchedule.label, 'College');
    assert.equal(ctx.workSchedule.activeToday, true);
    assert.equal(ctx.workSchedule.totalFreeMinutes, 450);

    const reply = buildLocalCompanionReply('How much free time do I have today?', ctx);
    assert.match(reply, /College/);
    assert.match(reply, /22:30/);
  });
});
