import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_COSMIC_MEMORY,
  computeStellarSnapshot,
  detectNewPlanetUnlocks,
  formatFocusHoursCompact,
  seedMemoryFromSnapshot,
  sortMomentQueue,
  createGuideMoment,
  createPlanetMoment,
} from './stellarProgression.ts';
import type { TaskItem } from '../types/assistant.ts';

function makeTask(id: string, completed: boolean): TaskItem {
  return {
    id,
    title: `Task ${id}`,
    time: '09:00',
    shelfId: 's1',
    completed,
    priority: 'normal',
    recurrence: 'once',
    estimatedMinutes: 30,
  };
}

test('computeStellarSnapshot computes luminosity and unlocks milestone planets accurately', () => {
  const snap = computeStellarSnapshot({
    tasks: [makeTask('1', true), makeTask('2', true), makeTask('3', false)],
    pinnedGoals: [],
    history: [
      {
        dateIso: '2026-12-28',
        completedTasks: 48,
        pendingTasks: 2,
        totalTasks: 50,
        completionRate: 96,
        productivityScore: 94,
        focusMinutes: 1500,
        shelfBreakdown: [],
        tasks: [],
      },
    ],
    todayFocusMinutes: 60,
    activeStreak: 7,
  });

  assert.equal(snap.completedToday, 2);
  assert.equal(snap.totalToday, 3);
  assert.equal(snap.luminosityPct, 67);
  assert.equal(snap.lifetimeTasks, 50);
  assert.equal(snap.lifetimeFocusMinutes, 1560);

  const unlockedIds = snap.planets.filter((p) => p.unlocked).map((p) => p.id);
  assert.ok(unlockedIds.includes('ignition-3d'));
  assert.ok(unlockedIds.includes('cadence-7d'));
  assert.ok(unlockedIds.includes('tasks-50'));
  assert.ok(unlockedIds.includes('focus-25h'));
  assert.ok(!unlockedIds.includes('discipline-14d'));
  assert.ok(!unlockedIds.includes('focus-50h'));
  assert.equal(snap.nextPlanet?.id, 'discipline-14d');
});

test('seedMemoryFromSnapshot prevents replaying already-earned planet modals on first load', () => {
  const snap = computeStellarSnapshot({
    tasks: [makeTask('1', true)],
    pinnedGoals: [],
    history: [],
    todayFocusMinutes: 0,
    activeStreak: 4,
  });

  const seeded = seedMemoryFromSnapshot(EMPTY_COSMIC_MEMORY, snap, '2026-12-31');
  assert.equal(seeded.initialized, true);
  assert.equal(detectNewPlanetUnlocks(seeded, snap).length, 0);

  const nextSnap = computeStellarSnapshot({
    tasks: [makeTask('1', true)],
    pinnedGoals: [],
    history: [],
    todayFocusMinutes: 0,
    activeStreak: 7,
  });
  const newlyUnlocked = detectNewPlanetUnlocks(seeded, nextSnap);
  assert.equal(newlyUnlocked.length, 1);
  assert.equal(newlyUnlocked[0].id, 'cadence-7d');
});

test('sortMomentQueue prioritizes planet unlocks ahead of first-visit guides', () => {
  const snap = computeStellarSnapshot({
    tasks: [],
    pinnedGoals: [],
    history: [],
    todayFocusMinutes: 0,
    activeStreak: 3,
  });
  const guide = createGuideMoment('timetable');
  const planet = createPlanetMoment(snap.planets[0]);
  const sorted = sortMomentQueue([guide, planet]);
  assert.equal(sorted[0].id, planet.id);
  assert.equal(sorted[1].id, guide.id);
});

test('formatFocusHoursCompact formats cleanly', () => {
  assert.equal(formatFocusHoursCompact(0), '0m');
  assert.equal(formatFocusHoursCompact(45), '45m');
  assert.equal(formatFocusHoursCompact(120), '2h');
  assert.equal(formatFocusHoursCompact(135), '2h 15m');
});
