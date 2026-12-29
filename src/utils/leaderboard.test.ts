import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATCH_TIERS,
  checkLocalNameAvailability,
  computeDynamicBatchThresholds,
  computeLibraryScore,
  computeMonthlySeasonLabel,
  generateLibraryId,
  getNextBatchTier,
  isSafeWinningImageDataUrl,
  isValidLibraryId,
  normalizeUniqueName,
  resolveBatchForXp,
  validatePasswordStrength,
} from './leaderboard.ts';

test('Batches 1-7 + Learner hierarchy resolves cleanly across XP thresholds', () => {
  assert.equal(BATCH_TIERS.length, 8);
  assert.equal(resolveBatchForXp(0).title, 'Learner');
  assert.equal(resolveBatchForXp(80).batchNumber, 7);
  assert.equal(resolveBatchForXp(80).title, 'Explorer');
  assert.equal(resolveBatchForXp(220).batchNumber, 6);
  assert.equal(resolveBatchForXp(450).batchNumber, 5);
  assert.equal(resolveBatchForXp(760).batchNumber, 4);
  assert.equal(resolveBatchForXp(1200).batchNumber, 3);
  assert.equal(resolveBatchForXp(1750).batchNumber, 2);
  assert.equal(resolveBatchForXp(1750).title, 'Conqueror');
  assert.equal(resolveBatchForXp(2600).batchNumber, 1);
  assert.equal(resolveBatchForXp(2600).title, 'Noble');

  const prog = getNextBatchTier(100);
  assert.equal(prog.next?.batchNumber, 6);
  assert.equal(prog.remainingXp, 100);
  assert.equal(getNextBatchTier(3000).next, null);
  assert.equal(getNextBatchTier(3000).progressPct, 100);
});

test('computeLibraryScore weighs core tasks, focus minutes, streak multipliers, and caps inflation', () => {
  const low = computeLibraryScore({
    tasks: [],
    pinnedGoals: [],
    history: [],
    todayFocusMinutes: 0,
    activeStreak: 0,
  });
  assert.equal(low.totalXp, 0);
  assert.equal(low.batch.id, 'learner');

  const strong = computeLibraryScore({
    tasks: [
      { id: '1', time: '08:00', title: 'Core', shelfId: 'a', completed: true, priority: 'core' },
      { id: '2', time: '09:00', title: 'Side', shelfId: 'a', completed: true, priority: 'normal' },
    ],
    pinnedGoals: [
      {
        id: 'g1',
        title: 'Study',
        time: '08:00',
        durationMinutes: 60,
        recurrence: 'daily',
        phase: 'days_1_30',
        pinned: true,
        completedDates: ['2026-12-25', '2026-12-26', '2026-12-27'],
        createdDateIso: '2026-12-20',
      },
    ],
    history: [
      {
        dateIso: '2026-12-28',
        totalTasks: 4,
        completedTasks: 4,
        pendingTasks: 0,
        completionRate: 100,
        productivityScore: 95,
        focusMinutes: 90,
        shelfBreakdown: [],
        tasks: [],
      },
    ],
    todayFocusMinutes: 60,
    activeStreak: 7,
  });
  assert.ok(strong.totalXp >= 700, `expected >= 700 XP, got ${strong.totalXp}`);
  assert.ok(strong.streakXp > 7 * 35); // streak multiplier applied
  assert.equal(strong.focusXp, (60 + 90) * 2);

  // Anti-spam check: extreme focus minutes are capped safely
  const spam = computeLibraryScore({
    tasks: [],
    pinnedGoals: [],
    history: [],
    todayFocusMinutes: 999999,
    activeStreak: 9999,
  });
  assert.equal(spam.focusXp, 360 * 2);
});

test('generateLibraryId produces valid unique IDs and checks unique names case-insensitively', () => {
  const idA = generateLibraryId();
  const idB = generateLibraryId();
  assert.ok(isValidLibraryId(idA), `invalid ID ${idA}`);
  assert.ok(isValidLibraryId(idB), `invalid ID ${idB}`);
  assert.notEqual(idA, idB);

  const records = [
    {
      libraryId: idA,
      name: 'Danish',
      canonicalName: normalizeUniqueName('  Danish  '),
      createdAt: '2026-12-29T00:00:00Z',
      lastLoginAt: '2026-12-29T00:00:00Z',
    },
  ];
  assert.equal(checkLocalNameAvailability(records, 'danish').available, false);
  assert.equal(checkLocalNameAvailability(records, 'danish', idA).available, true);
  assert.equal(checkLocalNameAvailability(records, 'Amina').available, true);
});

test('isSafeWinningImageDataUrl allows only safe raster base64 images and blocks SVG/XSS', () => {
  assert.equal(isSafeWinningImageDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeWinningImageDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeWinningImageDataUrl('data:image/webp;base64,UklGRhIAAABXRUJQ'), true);
  assert.equal(isSafeWinningImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeWinningImageDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeWinningImageDataUrl('https://evil.example/x.png'), false);
});

test('computeDynamicBatchThresholds keeps baselines under 6 users and scales monotonically at 6+ users', () => {
  const small = computeDynamicBatchThresholds([100, 400, 2600]);
  assert.equal(small.isScaled, false);
  assert.equal(small.thresholds.batch_1, 2500);
  assert.equal(small.thresholds.batch_2, 1650);

  const large = computeDynamicBatchThresholds([8000, 7200, 6500, 5200, 4000, 3200, 2400, 1800, 1100, 600, 300, 100]);
  assert.equal(large.isScaled, true);
  assert.ok(large.thresholds.batch_1 >= 2500);
  assert.ok(large.thresholds.batch_1 > large.thresholds.batch_2);
  assert.ok(large.thresholds.batch_2 > large.thresholds.batch_3);
  assert.ok(large.thresholds.batch_3 > large.thresholds.batch_4);
  assert.ok(large.thresholds.batch_4 > large.thresholds.batch_5);
  assert.ok(large.thresholds.batch_5 > large.thresholds.batch_6);
  assert.ok(large.thresholds.batch_6 > large.thresholds.batch_7);
  assert.equal(resolveBatchForXp(2600, large).id === 'batch_1', false);

  const nextProg = getNextBatchTier(3500, large);
  assert.ok(nextProg.next !== null);
  assert.ok(nextProg.remainingXp > 0);
});

test('computeMonthlySeasonLabel formats UTC month key and title cleanly', () => {
  const result = computeMonthlySeasonLabel(new Date('2026-12-15T12:00:00Z'));
  assert.equal(result.monthKey, '2026-12');
  assert.equal(result.monthTitle, 'December 2026');
});

test('validatePasswordStrength enforces minimum and maximum bounds', () => {
  assert.equal(validatePasswordStrength('').ok, false);
  assert.equal(validatePasswordStrength('12345').ok, false);
  assert.equal(validatePasswordStrength('123456').ok, true);
  assert.equal(validatePasswordStrength('a'.repeat(101)).ok, false);
});
