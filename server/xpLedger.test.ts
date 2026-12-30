import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { DAILY_ACTIVITY_XP_CAP, XpLedgerStore } from './xpLedger.ts';

function makeTempLedger() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xp-ledger-test-'));
  const file = path.join(dir, 'xp-ledger.json');
  return {
    ledger: new XpLedgerStore(file),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('recordActivityEvent deduplicates identical eventId and never double-awards XP', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const now = new Date('2026-12-30T10:00:00.000Z');
    const first = ledger.recordActivityEvent({
      eventId: 'task_done_1',
      userId: 'LIB-ABCD-12',
      kind: 'task_completed',
      now,
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.duplicate, false);
    assert.equal(first.awardedXp, 10);

    const replay = ledger.recordActivityEvent({
      eventId: 'task_done_1',
      userId: 'LIB-ABCD-12',
      kind: 'task_completed',
      now,
    });
    assert.equal(replay.ok, true);
    if (!replay.ok) return;
    assert.equal(replay.duplicate, true);
    assert.equal(replay.awardedXp, 0);
    assert.equal(replay.summary.seasonXp, 10);
    assert.equal(replay.summary.legacyXp, 10);
  } finally {
    cleanup();
  }
});

test('recordActivityEvent enforces strict 160 XP/day server cap', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const now = new Date('2026-12-30T12:00:00.000Z');
    let awardedTotal = 0;
    for (let i = 0; i < 20; i += 1) {
      const res = ledger.recordActivityEvent({
        eventId: `goal_${i}`,
        userId: 'LIB-CAPS-01',
        kind: 'goal_completed', // 18 XP each -> 9th hits 160 cap (144 + 16), 10th+ gets 0
        now,
      });
      assert.equal(res.ok, true);
      if (res.ok) awardedTotal += res.awardedXp;
    }
    assert.equal(awardedTotal, DAILY_ACTIVITY_XP_CAP);
    const summary = ledger.getSummary('LIB-CAPS-01', now);
    assert.equal(summary.todayXp, DAILY_ACTIVITY_XP_CAP);
    assert.equal(summary.remainingToday, 0);
    assert.equal(summary.seasonXp, DAILY_ACTIVITY_XP_CAP);
  } finally {
    cleanup();
  }
});

test('advanceSeason resets seasonXp to 0 while preserving legacyXp permanently', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const day1 = new Date('2026-12-30T09:00:00.000Z');
    ledger.recordActivityEvent({
      eventId: 'focus_s1',
      userId: 'LIB-SEAS-01',
      kind: 'focus_minutes',
      minutes: 60, // 30 XP
      now: day1,
    });
    assert.equal(ledger.getSummary('LIB-SEAS-01', day1).seasonXp, 30);

    // Season 2 starts after Season 1 event
    const s2Start = '2027-01-01T00:00:00.000Z';
    ledger.advanceSeason(2, s2Start);
    const afterReset = ledger.getSummary('LIB-SEAS-01', new Date('2027-01-01T01:00:00.000Z'));
    assert.equal(afterReset.seasonNumber, 2);
    assert.equal(afterReset.seasonXp, 0);
    assert.equal(afterReset.legacyXp, 30);

    // New Season 2 event only adds to Season 2 while Legacy accumulates both
    ledger.recordActivityEvent({
      eventId: 'task_s2',
      userId: 'LIB-SEAS-01',
      kind: 'task_completed',
      now: new Date('2027-01-01T02:00:00.000Z'),
    });
    const afterS2 = ledger.getSummary('LIB-SEAS-01', new Date('2027-01-01T03:00:00.000Z'));
    assert.equal(afterS2.seasonXp, 10);
    assert.equal(afterS2.legacyXp, 40);
  } finally {
    cleanup();
  }
});

test('migrateLegacyMembers preserves existing season and prior-season XP and runs idempotently', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const members = [
      { libraryId: 'LIB-OLD1-01', xp: 240, allTimeXp: 640 },
      { libraryId: 'LIB-OLD2-02', xp: 0, allTimeXp: 0 },
    ];
    const first = ledger.migrateLegacyMembers(members, 'v1_test_migration', 3, '2026-12-01T00:00:00.000Z');
    assert.equal(first.alreadyApplied, false);
    assert.equal(first.migratedCount, 2);
    assert.equal(first.totalMigratedXp, 640);

    const m1 = ledger.getSummary('LIB-OLD1-01');
    assert.equal(m1.seasonXp, 240);
    assert.equal(m1.legacyXp, 640);

    const second = ledger.migrateLegacyMembers(members, 'v1_test_migration', 3, '2026-12-01T00:00:00.000Z');
    assert.equal(second.alreadyApplied, true);
    assert.equal(second.totalMigratedXp, 0);
    assert.equal(ledger.getSummary('LIB-OLD1-01').legacyXp, 640);
  } finally {
    cleanup();
  }
});

test('isolates users and rejects malformed event IDs or backdated day dodging', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const bad = ledger.recordActivityEvent({
      eventId: 'bad id with spaces!!',
      userId: 'LIB-USER-01',
      kind: 'task_completed',
    });
    assert.equal(bad.ok, false);

    const now = new Date('2026-12-30T15:00:00.000Z');
    const backdated = ledger.recordActivityEvent({
      eventId: 'evt_backdate',
      userId: 'LIB-USER-01',
      kind: 'task_completed',
      dayIso: '2020-01-01',
      now,
    });
    assert.equal(backdated.ok, true);
    if (backdated.ok && backdated.event) {
      assert.equal(backdated.event.dayIso, '2026-12-30');
    }
    assert.equal(ledger.getSummary('LIB-USER-02', now).seasonXp, 0);
  } finally {
    cleanup();
  }
});

test('computeWeeklyXpByUser sums only capped activity XP in the trailing 7 UTC days', () => {
  const { ledger, cleanup } = makeTempLedger();
  try {
    const today = new Date('2026-12-30T12:00:00.000Z');
    const sixDaysAgo = new Date('2026-12-24T12:00:00.000Z');
    const sevenDaysAgo = new Date('2026-12-23T12:00:00.000Z');

    ledger.recordActivityEvent({
      eventId: 'w_today',
      userId: 'LIB-WEEK-01',
      kind: 'task_completed', // 10 XP
      now: today,
    });
    ledger.recordActivityEvent({
      eventId: 'w_day6',
      userId: 'LIB-WEEK-01',
      kind: 'goal_completed', // 18 XP
      now: sixDaysAgo,
    });
    ledger.recordActivityEvent({
      eventId: 'w_day7_old',
      userId: 'LIB-WEEK-01',
      kind: 'streak_day', // 15 XP (outside 7-day window)
      now: sevenDaysAgo,
    });
    // Admin adjustment and migration must not inflate weekly activity board
    ledger.recordAdminAdjustment({
      userId: 'LIB-WEEK-01',
      xpDelta: 500,
      now: today,
    });
    ledger.migrateLegacyMembers([{ libraryId: 'LIB-WEEK-02', xp: 300, allTimeXp: 900 }], 'mig_wk');

    const map = ledger.getWeeklyXpMap(today);
    assert.equal(map['LIB-WEEK-01'], 28);
    assert.equal(map['LIB-WEEK-02'] ?? 0, 0);
  } finally {
    cleanup();
  }
});
