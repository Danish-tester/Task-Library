import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  MAX_BINARY_STARS,
  MAX_SHELF_ITEMS,
  STUDY_ORBIT_TTL_MS,
  UniverseCollabStore,
  computeConstellationCup,
  computeUniverseLevel,
  validateHttpsUrl,
} from './universeCollabStore.ts';

function makeTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uni-collab-test-'));
  const file = path.join(dir, 'collab.json');
  return {
    store: new UniverseCollabStore(file),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('Study Orbit prunes stale focus heartbeats cleanly after TTL', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const t0 = 1_700_000_000_000;
    store.setFocusPresence({
      universeId: 'uni_1',
      userId: 'LIB-A-01',
      displayName: 'Amina',
      taskLabel: 'Biology Notes',
      minutesRemaining: 25,
      nowMs: t0,
    });
    assert.equal(store.listActiveOrbit('uni_1', t0 + 60_000).length, 1);
    assert.equal(store.listActiveOrbit('uni_1', t0 + STUDY_ORBIT_TTL_MS + 1000).length, 0);
  } finally {
    cleanup();
  }
});

test('Universe Shelf enforces Keeper role, https:// URL validation, and max 20 items', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const denied = store.addShelfItem({
      universeId: 'uni_1',
      actorId: 'LIB-V-01',
      actorName: 'Voyager',
      isKeeper: false,
      kind: 'note',
      title: 'Test',
      body: 'Body',
    });
    assert.equal(denied.ok, false);
    assert.equal(denied.status, 403);

    assert.equal(validateHttpsUrl('javascript:alert(1)'), null);
    assert.equal(validateHttpsUrl('http://example.com'), null);
    assert.ok(validateHttpsUrl('https://example.com/guide'));

    const badLink = store.addShelfItem({
      universeId: 'uni_1',
      actorId: 'LIB-K-01',
      actorName: 'Keeper',
      isKeeper: true,
      kind: 'link',
      title: 'Bad Link',
      body: '',
      url: 'http://insecure.example.com',
    });
    assert.equal(badLink.ok, false);

    for (let i = 0; i < MAX_SHELF_ITEMS; i += 1) {
      const ok = store.addShelfItem({
        universeId: 'uni_1',
        actorId: 'LIB-K-01',
        actorName: 'Keeper',
        isKeeper: true,
        kind: 'note',
        title: `Note ${i + 1}`,
        body: 'Helpful tip',
      });
      assert.equal(ok.ok, true);
    }
    const overflow = store.addShelfItem({
      universeId: 'uni_1',
      actorId: 'LIB-K-01',
      actorName: 'Keeper',
      isKeeper: true,
      kind: 'note',
      title: 'Too many',
      body: 'Over limit',
    });
    assert.equal(overflow.ok, false);
    assert.equal(overflow.status, 400);
  } finally {
    cleanup();
  }
});

test('Quest minutes increment weekly progress and permanent Universe Level', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const now = new Date('2026-12-30T10:00:00.000Z');
    store.logQuestMinutes({
      universeId: 'uni_1',
      userId: 'LIB-A-01',
      displayName: 'Amina',
      minutes: 120,
      now,
    });
    store.logQuestMinutes({
      universeId: 'uni_1',
      userId: 'LIB-B-02',
      displayName: 'Bilal',
      minutes: 180,
      now,
    });
    const q = store.getQuestSnapshot('uni_1', now);
    assert.equal(q.totalMinutes, 300);
    assert.equal(q.progressPct, 100);
    assert.equal(q.universeLevel.level, 2);
    assert.equal(computeUniverseLevel(300).level, 2);
  } finally {
    cleanup();
  }
});

test('Binary Stars limits to 2 partners, activates mutually, and allows 1 gentle nudge per UTC day', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const req1 = store.requestOrAcceptBinaryStar({
      userId: 'LIB-A-01',
      userName: 'Amina',
      targetId: 'LIB-B-02',
      targetName: 'Bilal',
    });
    assert.equal(req1.ok, true);
    if (req1.ok) assert.equal(req1.data.status, 'pending');

    // Mutual accept activates
    const acc1 = store.requestOrAcceptBinaryStar({
      userId: 'LIB-B-02',
      userName: 'Bilal',
      targetId: 'LIB-A-01',
      targetName: 'Amina',
    });
    assert.equal(acc1.ok, true);
    if (acc1.ok) assert.equal(acc1.data.status, 'active');

    const day1 = new Date('2026-12-30T10:00:00.000Z');
    assert.equal(store.sendGentleNudge({ fromUserId: 'LIB-A-01', toUserId: 'LIB-B-02', now: day1 }).ok, true);
    const dup = store.sendGentleNudge({ fromUserId: 'LIB-A-01', toUserId: 'LIB-B-02', now: day1 });
    assert.equal(dup.ok, false);
    assert.equal(dup.status, 429);

    // Second partner allowed; third rejected
    assert.equal(
      store.requestOrAcceptBinaryStar({
        userId: 'LIB-A-01',
        userName: 'Amina',
        targetId: 'LIB-C-03',
        targetName: 'Clara',
      }).ok,
      true,
    );
    const third = store.requestOrAcceptBinaryStar({
      userId: 'LIB-A-01',
      userName: 'Amina',
      targetId: 'LIB-D-04',
      targetName: 'Dawud',
    });
    assert.equal(third.ok, false);
    assert.equal(MAX_BINARY_STARS, 2);

    const list = store.listBinaryStars('LIB-A-01', { 'LIB-A-01': 7, 'LIB-B-02': 4 }, day1);
    const b = list.find((item) => item.partnerId === 'LIB-B-02');
    assert.equal(b?.sharedStreak, 4);
    assert.equal(b?.nudgedToday, true);
  } finally {
    cleanup();
  }
});

test('Constellation Cup scores by average weekly XP per active member and unlocks only at 4x5', () => {
  const locked = computeConstellationCup({
    universes: [
      { universeId: 'u1', name: 'Alpha', topic: 'Coding', memberIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
    ],
    weeklyXpMap: { a1: 50, a2: 50, a3: 50, a4: 50, a5: 50 },
  });
  assert.equal(locked.unlocked, false);
  assert.equal(locked.eligibleCount, 1);

  const unlocked = computeConstellationCup({
    universes: [
      { universeId: 'u1', name: 'Small But Mighty', topic: 'Coding', memberIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
      { universeId: 'u2', name: 'Big Crowd', topic: 'Exam Prep', memberIds: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'] },
      { universeId: 'u3', name: 'Dawn', topic: 'Morning', memberIds: ['c1', 'c2', 'c3', 'c4', 'c5'] },
      { universeId: 'u4', name: 'Readers', topic: 'Reading', memberIds: ['d1', 'd2', 'd3', 'd4', 'd5'] },
    ],
    weeklyXpMap: {
      a1: 120, a2: 120, a3: 120, a4: 120, a5: 120, // avg 120
      b1: 90, b2: 90, b3: 90, b4: 90, b5: 90, b6: 90, // avg 90 (more total XP, lower avg!)
      c1: 80, c2: 80, c3: 80, c4: 80, c5: 80,
      d1: 60, d2: 60, d3: 60, d4: 60, d5: 60,
    },
  });
  assert.equal(unlocked.unlocked, true);
  assert.equal(unlocked.eligibleCount, 4);
  assert.equal(unlocked.standings[0].name, 'Small But Mighty');
  assert.equal(unlocked.standings[0].avgWeeklyXp, 120);
});
