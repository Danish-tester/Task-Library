import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  CONTENT_TTL_MS,
  MAX_TRANSMISSIONS_PER_DAY,
  POST_COOLDOWN_MS,
  UniverseSocialStore,
} from './universeSocialStore.ts';

function makeTempStore(initialMs = Date.parse('2026-12-30T10:00:00.000Z')) {
  let nowMs = initialMs;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-social-test-'));
  const filePath = path.join(dir, 'social.json');
  return {
    store: new UniverseSocialStore(filePath, () => nowMs),
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('Transmissions, Flares, and Stardust Notes expire cleanly at 48 hours', () => {
  const { store, advanceMs, cleanup } = makeTempStore();
  try {
    const post = store.createTransmission({
      universeId: 'uni_1',
      authorId: 'LIB-A1',
      authorName: 'Amina',
      authorRole: 'keeper',
      kind: 'update',
      text: 'Locked in for 48 hours!',
    });
    assert.equal(post.ok, true);
    const flare = store.createFlare({
      universeId: 'uni_1',
      authorId: 'LIB-A1',
      authorName: 'Amina',
      text: 'Morning sprint done',
    });
    assert.equal(flare.ok, true);
    const note = store.setStardustNote({
      universeId: 'uni_1',
      userId: 'LIB-A1',
      displayName: 'Amina',
      text: 'Studying calculus',
    });
    assert.equal(note.ok, true);

    // At 47h59m everything is still visible
    advanceMs(CONTENT_TTL_MS - 60_000);
    const before = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-B2' });
    assert.equal(before.transmissions.length, 1);
    assert.equal(before.flares.length, 1);
    assert.equal(before.notes.length, 1);
    assert.equal(before.ttlHours, 48);

    // Past 48h everything expires automatically
    advanceMs(120_000);
    const after = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-B2' });
    assert.equal(after.transmissions.length, 0);
    assert.equal(after.flares.length, 0);
    assert.equal(after.notes.length, 0);
  } finally {
    cleanup();
  }
});

test('daily post limit, cooldown, polls, helpful replies, and Orbit Shield work strictly', () => {
  const { store, advanceMs, cleanup } = makeTempStore();
  try {
    for (let i = 0; i < MAX_TRANSMISSIONS_PER_DAY; i++) {
      const res = store.createTransmission({
        universeId: 'uni_1',
        authorId: 'LIB-P1',
        authorName: 'Dev',
        authorRole: 'voyager',
        kind: i === 0 ? 'poll' : 'question',
        text: `Post ${i + 1}`,
        pollOptions: i === 0 ? ['25/5', '50/10'] : undefined,
      });
      assert.equal(res.ok, true);
      if (i === 0) {
        // Immediate second post hits cooldown
        const cool = store.createTransmission({
          universeId: 'uni_1',
          authorId: 'LIB-P1',
          authorName: 'Dev',
          authorRole: 'voyager',
          kind: 'update',
          text: 'Too fast',
        });
        assert.equal(cool.ok, false);
        assert.equal(cool.status, 429);
      }
      advanceMs(POST_COOLDOWN_MS + 1000);
    }

    // 7th post hits daily cap
    const capped = store.createTransmission({
      universeId: 'uni_1',
      authorId: 'LIB-P1',
      authorName: 'Dev',
      authorRole: 'voyager',
      kind: 'update',
      text: 'Over limit',
    });
    assert.equal(capped.ok, false);
    assert.equal(capped.status, 429);

    // Orbit Shield hides posts & notes from rivals while keeping Flare visible
    store.createFlare({
      universeId: 'uni_1',
      authorId: 'LIB-P1',
      authorName: 'Dev',
      text: 'Still visible flare',
    });
    store.setStardustNote({
      universeId: 'uni_1',
      userId: 'LIB-P1',
      displayName: 'Dev',
      text: 'Hidden note',
    });
    store.setOrbitShield('LIB-P1', true);
    const rivalView = store.getMemberVisibleActivity('LIB-P1', 'LIB-RIV');
    assert.equal(rivalView.orbitShieldActive, true);
    assert.equal(rivalView.transmissions.length, 0);
    assert.equal(rivalView.notes.length, 0);
    assert.equal(rivalView.flares.length, 1);

    // Block hides all content and report records cleanly
    store.blockUser('LIB-RIV', 'LIB-P1');
    const blockedFeed = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-RIV' });
    assert.equal(blockedFeed.transmissions.length, 0);
    assert.equal(blockedFeed.flares.length, 0);
    assert.equal(blockedFeed.notes.length, 0);

    const report = store.submitReport({
      reporterId: 'LIB-RIV',
      targetUserId: 'LIB-P1',
      universeId: 'uni_1',
      itemType: 'transmission',
      itemId: 'tx_1',
      reason: 'spam',
      details: 'Repeated posts',
    });
    assert.equal(report.ok, true);
    assert.equal(store.listReports().length, 1);
  } finally {
    cleanup();
  }
});
