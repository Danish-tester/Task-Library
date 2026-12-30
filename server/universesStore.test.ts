import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { UniversesStore } from './universesStore.ts';

function makeTempStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-uni-test-'));
  const filePath = path.join(dir, 'universes.json');
  return {
    store: new UniversesStore(filePath),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
}

test('Open Universe allows instant join and discover filtering by topic and goal', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const created = store.createUniverse({
      keeperId: 'LIB-AAAA-01',
      keeperName: 'Amina',
      name: 'Morning Focus Club',
      topic: 'Morning Club',
      tags: ['Dawn', 'Exam'],
      visibility: 'open',
      description: 'Quiet 6am study sprint for maths',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    const uniId = created.data.universeId;
    assert.equal(created.data.myRole, 'keeper');
    assert.equal(created.data.myStatus, 'active');

    const joined = store.joinOrRequest({
      universeId: uniId,
      userId: 'LIB-BBBB-02',
      displayName: 'Rohan',
    });
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    assert.equal(joined.data.status, 'active');
    assert.equal(joined.data.universe.memberCount, 2);

    const found = store.listDiscover({
      viewerId: 'LIB-CCCC-03',
      topic: 'Morning Club',
      query: 'dawn',
    });
    assert.equal(found.length, 1);
    assert.equal(found[0].universeId, uniId);

    const nonKeeper = store.getDetail(uniId, 'LIB-BBBB-02');
    assert.equal(nonKeeper.ok, true);
    if (nonKeeper.ok) {
      assert.equal(nonKeeper.data.pendingRequests, undefined);
      assert.equal(nonKeeper.data.invites, undefined);
    }
  } finally {
    cleanup();
  }
});

test('Sealed Universe enforces Keeper approval even with a valid expiring invite code', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const created = store.createUniverse({
      keeperId: 'LIB-KEEP-01',
      keeperName: 'Zara',
      name: 'Sealed Coding Sprint',
      topic: 'Coding Sprint',
      visibility: 'sealed',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const uniId = created.data.universeId;

    // Non-keeper cannot create invite
    const deniedInvite = store.createInvite({ universeId: uniId, actorId: 'LIB-INTR-09' });
    assert.equal(deniedInvite.ok, false);
    assert.equal(deniedInvite.status, 403);

    const invite = store.createInvite({
      universeId: uniId,
      actorId: 'LIB-KEEP-01',
      expiresInDays: 3,
      maxUses: 1,
    });
    assert.equal(invite.ok, true);
    if (!invite.ok) return;

    // Join using valid invite code STILL stays pending on Sealed Universe
    const reqJoin = store.joinOrRequest({
      userId: 'LIB-VOYA-02',
      displayName: 'Dev',
      inviteCode: invite.data.code,
    });
    assert.equal(reqJoin.ok, true);
    if (!reqJoin.ok) return;
    assert.equal(reqJoin.data.status, 'pending');

    // Second use exceeds maxUses=1
    const exhausted = store.joinOrRequest({
      userId: 'LIB-VOYA-03',
      displayName: 'Nia',
      inviteCode: invite.data.code,
    });
    assert.equal(exhausted.ok, false);
    assert.equal(exhausted.status, 409);

    // Non-keeper cannot accept request
    const deniedAccept = store.decideRequest({
      universeId: uniId,
      actorId: 'LIB-VOYA-02',
      targetUserId: 'LIB-VOYA-02',
      decision: 'accept',
    });
    assert.equal(deniedAccept.ok, false);
    assert.equal(deniedAccept.status, 403);

    // Keeper accepts request -> now active Voyager
    const accepted = store.decideRequest({
      universeId: uniId,
      actorId: 'LIB-KEEP-01',
      targetUserId: 'LIB-VOYA-02',
      decision: 'accept',
    });
    assert.equal(accepted.ok, true);
    if (!accepted.ok) return;
    assert.equal(accepted.data.memberCount, 2);
    assert.equal(accepted.data.pendingRequests?.length, 0);

    // Member cannot remove Keeper
    const badRemove = store.removeMember({
      universeId: uniId,
      actorId: 'LIB-VOYA-02',
      targetUserId: 'LIB-KEEP-01',
    });
    assert.equal(badRemove.ok, false);
    assert.equal(badRemove.status, 403);
  } finally {
    cleanup();
  }
});

test('Member can cancel pending request and Keeper can close empty Universe cleanly', () => {
  const { store, cleanup } = makeTempStore();
  try {
    const created = store.createUniverse({
      keeperId: 'LIB-OWNR-01',
      keeperName: 'Owner',
      name: 'Reading Room',
      topic: 'Reading',
      visibility: 'sealed',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const uniId = created.data.universeId;

    store.joinOrRequest({ universeId: uniId, userId: 'LIB-USER-02', displayName: 'Reader' });
    const cancelled = store.leaveOrCancel(uniId, 'LIB-USER-02');
    assert.equal(cancelled.ok, true);

    const closed = store.leaveOrCancel(uniId, 'LIB-OWNR-01');
    assert.equal(closed.ok, true);
    assert.equal(store.getDetail(uniId, 'LIB-OWNR-01').ok, false);
  } finally {
    cleanup();
  }
});
