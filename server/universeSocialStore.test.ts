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

test('Stories and Stardust Notes expire at 48h while permanent photo Posts stay and support threads', () => {
  const { store, advanceMs, cleanup } = makeTempStore();
  try {
    const imgUrl = '/api/media/m_0123456789abcdef.jpg';
    const post = store.createTransmission({
      universeId: 'uni_1',
      authorId: 'LIB-A1',
      authorName: 'Amina',
      authorRole: 'keeper',
      kind: 'update',
      text: 'Desk check-in for finals',
      imageUrl: imgUrl,
      permanent: true,
    });
    assert.equal(post.ok, true);
    if (!post.ok) return;
    assert.equal(post.data.imageUrl, imgUrl);
    assert.equal(post.data.permanent, true);

    const c1 = store.addComment({
      universeId: 'uni_1',
      postId: post.data.id,
      authorId: 'LIB-B2',
      authorName: 'Bilal',
      text: 'Clean setup!',
    });
    assert.equal(c1.ok, true);
    if (c1.ok) {
      const reply = store.addComment({
        universeId: 'uni_1',
        postId: post.data.id,
        authorId: 'LIB-A1',
        authorName: 'Amina',
        text: 'Thanks!',
        replyToId: c1.data.comments[0].id,
      });
      assert.equal(reply.ok, true);
      if (reply.ok) {
        assert.equal(reply.data.comments[1].replyToId, c1.data.comments[0].id);
      }
    }

    const flare = store.createFlare({
      universeId: 'uni_1',
      authorId: 'LIB-A1',
      authorName: 'Amina',
      text: 'Morning sprint done',
      imageUrl: imgUrl,
    });
    assert.equal(flare.ok, true);
    const note = store.setStardustNote({
      universeId: 'uni_1',
      userId: 'LIB-A1',
      displayName: 'Amina',
      text: 'Studying calculus',
    });
    assert.equal(note.ok, true);

    // At 47h59m everything is visible
    advanceMs(CONTENT_TTL_MS - 60_000);
    const before = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-B2' });
    assert.equal(before.transmissions.length, 1);
    assert.equal(before.flares.length, 1);
    assert.equal(before.notes.length, 1);
    assert.equal(before.ttlHours, 48);

    // Past 48h Stories & Notes expire while permanent photo Post stays
    advanceMs(120_000);
    const after = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-B2' });
    assert.equal(after.transmissions.length, 1);
    assert.equal(after.transmissions[0].comments.length, 2);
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

test('default posts expire in 48h with media cleanup, and Keepers are author-only capped at 20 across Galaxies', () => {
  const deletedUrls: string[] = [];
  let nowMs = Date.parse('2026-12-30T10:00:00.000Z');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-keeper-test-'));
  const filePath = path.join(dir, 'social.json');
  const store = new UniverseSocialStore(filePath, () => nowMs, (url) => {
    deletedUrls.push(url);
  });

  try {
    const imgUrl = '/api/media/m_abcdef0123456789.jpg';
    const ephemeral = store.createTransmission({
      universeId: 'uni_1',
      authorId: 'LIB-K1',
      authorName: 'Zain',
      authorRole: 'voyager',
      kind: 'update',
      text: 'Auto-expires in 48h',
      imageUrl: imgUrl,
    });
    assert.equal(ephemeral.ok, true);
    if (!ephemeral.ok) return;
    assert.equal(ephemeral.data.permanent, false);
    assert.ok(ephemeral.data.expiresAt);

    // Non-author cannot keep
    const forbidden = store.toggleKeeper({
      universeId: 'uni_1',
      postId: ephemeral.data.id,
      actorId: 'LIB-OTHER',
      keep: true,
    });
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.status, 403);

    // Advance past 48h — post pruned and media cleaned up
    nowMs += CONTENT_TTL_MS + 1000;
    const afterExpiry = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-K1' });
    assert.equal(afterExpiry.transmissions.length, 0);
    assert.ok(deletedUrls.includes(imgUrl));

    // Create 20 Keepers across two Galaxies
    for (let i = 0; i < 20; i++) {
      const dayOffset = Math.floor(i / 8);
      nowMs = Date.parse('2027-01-02T10:00:00.000Z') + dayOffset * 86_400_000 + i * 10_000;
      const post = store.createTransmission({
        universeId: i % 2 === 0 ? 'uni_1' : 'uni_2',
        authorId: 'LIB-K1',
        authorName: 'Zain',
        authorRole: 'voyager',
        kind: 'update',
        text: `Keeper ${i + 1}`,
        permanent: true,
      });
      assert.equal(post.ok, true);
    }

    // 21st Keeper rejected with 409
    nowMs += 86_400_000;
    const post21 = store.createTransmission({
      universeId: 'uni_2',
      authorId: 'LIB-K1',
      authorName: 'Zain',
      authorRole: 'voyager',
      kind: 'update',
      text: 'Normal post first',
    });
    assert.equal(post21.ok, true);
    if (!post21.ok) return;

    const overCap = store.toggleKeeper({
      universeId: 'uni_2',
      postId: post21.data.id,
      actorId: 'LIB-K1',
      keep: true,
    });
    assert.equal(overCap.ok, false);
    assert.equal(overCap.status, 409);

    const feedCheck = store.getFeed({ universeId: 'uni_1', viewerId: 'LIB-K1' });
    assert.equal(feedCheck.keeperCount, 20);
    assert.equal(feedCheck.keeperLimit, 20);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

