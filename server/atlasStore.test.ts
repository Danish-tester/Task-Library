import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AtlasExtrasStore } from './atlasStore.ts';

function withTempStore(run: (store: AtlasExtrasStore) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-extras-'));
  try {
    run(new AtlasExtrasStore(path.join(dir, 'atlas-extras.json')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('Borrow a Book supports publish, borrow counter, and author-only delete', () => {
  withTempStore((store) => {
    const pub = store.publishBook({
      authorId: 'LIB-A',
      authorName: 'Amina',
      title: 'Morning Deep Work',
      topic: 'Exam Prep',
      description: 'Three crisp blocks before noon.',
      tasks: [
        { title: 'Review flashcards', time: '07:00', durationMinutes: 25 },
        { title: 'Practice problems', time: '07:30', durationMinutes: 50 },
      ],
    });
    assert.equal(pub.ok, true);
    if (!pub.ok) return;

    const borrowed = store.borrowBook(pub.data.bookId);
    assert.equal(borrowed.ok, true);
    if (borrowed.ok) assert.equal(borrowed.data.borrowCount, 1);

    const denied = store.deleteBook(pub.data.bookId, 'LIB-B');
    assert.equal(denied.ok, false);
    if (!denied.ok) assert.equal(denied.status, 403);

    const okDel = store.deleteBook(pub.data.bookId, 'LIB-A');
    assert.equal(okDel.ok, true);
    assert.equal(store.listBooks().length, 0);
  });
});

test('Time Capsule keeps body server-sealed until unlockDateIso', () => {
  withTempStore((store) => {
    const now = new Date('2026-12-30T08:00:00Z');
    const bad = store.createCapsule({
      ownerId: 'LIB-A',
      title: 'Too soon',
      body: 'Hello today',
      unlockDateIso: '2026-12-30',
      now,
    });
    assert.equal(bad.ok, false);

    const created = store.createCapsule({
      ownerId: 'LIB-A',
      title: 'Exam Day Note',
      body: 'Remember how hard you prepared.',
      unlockDateIso: '2027-01-15',
      now,
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    assert.equal(created.data.unlocked, false);
    assert.equal(created.data.body, '');

    const before = store.listCapsules('LIB-A', new Date('2027-01-14T23:59:59Z'));
    assert.equal(before[0].unlocked, false);
    assert.equal(before[0].body, '');

    const after = store.listCapsules('LIB-A', new Date('2027-01-15T00:00:00Z'));
    assert.equal(after[0].unlocked, true);
    assert.equal(after[0].body, 'Remember how hard you prepared.');

    assert.equal(store.listCapsules('LIB-B', new Date('2027-02-01T00:00:00Z')).length, 0);
  });
});
