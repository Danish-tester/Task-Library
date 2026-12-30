import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChapterCardSvg,
  buildSeasonAtlas,
  buildStarMapNodes,
  getCeremonyNotice,
  isCapsuleUnlocked,
} from './seasonAtlas.ts';

test('buildSeasonAtlas tracks archived counts, unique champions, and personal podium finishes', () => {
  const atlas = buildSeasonAtlas(
    [
      {
        number: 1,
        label: 'Season 1 — October 2026',
        startedAt: '2026-10-01T00:00:00Z',
        endedAt: '2026-10-31T23:59:59Z',
        totalMembers: 4,
        champions: [
          { rank: 1, libraryId: 'LIB-A', name: 'Amina', xp: 1400, batchTitle: 'Sovereign' },
          { rank: 2, libraryId: 'LIB-B', name: 'Bilal', xp: 980, batchTitle: 'Vanguard' },
        ],
      },
      {
        number: 2,
        label: 'Season 2 — November 2026',
        startedAt: '2026-11-01T00:00:00Z',
        endedAt: '2026-11-30T23:59:59Z',
        totalMembers: 5,
        champions: [
          { rank: 1, libraryId: 'LIB-B', name: 'Bilal', xp: 1800, batchTitle: 'Conqueror' },
        ],
      },
    ],
    3,
    'LIB-B',
  );
  assert.equal(atlas.archivedCount, 2);
  assert.equal(atlas.totalChampionsRecorded, 3);
  assert.deepEqual(atlas.uniqueChampionNames, ['Amina', 'Bilal']);
  assert.equal(atlas.myPodiums.length, 2);
  assert.equal(atlas.myPodiums[1].rank, 1);
});

test('getCeremonyNotice fires on new season or tier upgrade only', () => {
  assert.equal(
    getCeremonyNotice({
      seasonNumber: 3,
      seasonLabel: 'Season 3',
      tierId: 'batch_5',
      tierTitle: 'Archivist',
      lastSeenSeason: 2,
      lastSeenTier: 'batch_5',
    })?.kind,
    'new_season',
  );
  assert.equal(
    getCeremonyNotice({
      seasonNumber: 3,
      seasonLabel: 'Season 3',
      tierId: 'batch_4',
      tierTitle: 'Vanguard',
      lastSeenSeason: 3,
      lastSeenTier: 'batch_5',
    })?.kind,
    'tier_up',
  );
  assert.equal(
    getCeremonyNotice({
      seasonNumber: 3,
      seasonLabel: 'Season 3',
      tierId: 'batch_5',
      tierTitle: 'Archivist',
      lastSeenSeason: 3,
      lastSeenTier: 'batch_4',
    }),
    null,
  );
});

test('buildStarMapNodes returns 28 nodes and marks active days unlocked', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const nodes = buildStarMapNodes({
    history: [
      {
        dateIso: '2026-12-28',
        completedTasks: 3,
        pendingTasks: 1,
        totalTasks: 4,
        focusMinutes: 50,
        completionRate: 75,
        productivityScore: 75,
        tasks: [],
        shelfBreakdown: [],
      },
    ],
    todayDateIso: '2026-12-30',
    todayCompletedTasks: 2,
    todayFocusMinutes: 25,
    now,
  });
  assert.equal(nodes.length, 28);
  assert.equal(nodes.find((n) => n.dateIso === '2026-12-28')?.unlocked, true);
  assert.equal(nodes.find((n) => n.dateIso === '2026-12-30')?.unlocked, true);
  assert.equal(nodes.find((n) => n.dateIso === '2026-12-29')?.unlocked, false);
});

test('buildChapterCardSvg XML-escapes user fields safely', () => {
  const svg = buildChapterCardSvg({
    name: 'Amina <script>&"test"',
    libraryId: 'LIB-1',
    seasonLabel: 'Season 3',
    batchTitle: 'Archivist',
    seasonXp: 420,
    legacyLevel: 3,
    activeStreak: 7,
    focusMinutes: 180,
    tasksCompleted: 14,
    generatedDateIso: '2026-12-30',
  });
  assert.ok(svg.includes('&lt;script&gt;&amp;&quot;test&quot;'));
  assert.ok(!svg.includes('<script>'));
});

test('isCapsuleUnlocked compares UTC calendar dates cleanly', () => {
  const now = new Date('2026-12-30T07:00:00Z');
  assert.equal(isCapsuleUnlocked('2026-12-29', now), true);
  assert.equal(isCapsuleUnlocked('2026-12-30', now), true);
  assert.equal(isCapsuleUnlocked('2026-12-31', now), false);
});
