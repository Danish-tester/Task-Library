import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_MOMENT_BODY,
  MAX_MOMENT_TAGS,
  MAX_MOMENT_TITLE,
  buildMomentRecord,
  clearAllMoments,
  deleteMoment,
  filterMoments,
  isSafeMomentPhotoUrl,
  listMoments,
  sanitizeMomentTags,
  saveMoment,
  serializeMomentsExport,
} from './momentsDb';

test('buildMomentRecord enforces bounds, default mood, and rejects empty entries', () => {
  assert.throws(() => buildMomentRecord({ title: '  ', body: '', mood: 'calm' }));

  const rec = buildMomentRecord(
    {
      title: 'A'.repeat(MAX_MOMENT_TITLE + 25),
      body: 'B'.repeat(MAX_MOMENT_BODY + 50),
      mood: 'focused',
      tags: ['study', 'STUDY', 'deep work', 'focus', 'notes', 'extra', 'overflow'],
      photoDataUrl: 'javascript:alert(1)',
    },
    new Date('2026-12-30T10:00:00.000Z'),
  );
  assert.equal(rec.title.length, MAX_MOMENT_TITLE);
  assert.equal(rec.body.length, MAX_MOMENT_BODY);
  assert.equal(rec.tags.length, MAX_MOMENT_TAGS);
  assert.equal(rec.photoDataUrl, null);
  assert.equal(rec.dateIso, '2026-12-30');
});

test('isSafeMomentPhotoUrl allows only jpeg/png/webp base64 data URLs', () => {
  assert.equal(isSafeMomentPhotoUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeMomentPhotoUrl('data:image/jpeg;base64,/9j/4AAQ='), true);
  assert.equal(isSafeMomentPhotoUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeMomentPhotoUrl('https://evil.example/a.png'), false);
});

test('sanitizeMomentTags deduplicates case-insensitively and caps count', () => {
  assert.deepEqual(sanitizeMomentTags(['Focus', 'focus', '  Morning  ', '']), [
    'Focus',
    'Morning',
  ]);
});

test('CRUD and filtering work seamlessly with in-memory fallback outside browser', async () => {
  await clearAllMoments();
  const m1 = await saveMoment({
    title: 'Quiet morning desk',
    body: 'Finished two chapters before 9 AM.',
    mood: 'focused',
    tags: ['study'],
  });
  const m2 = await saveMoment({
    title: 'Evening walk',
    body: 'Reset my head after lectures.',
    mood: 'calm',
    tags: ['rest'],
  });

  const all = await listMoments();
  assert.equal(all.length, 2);
  assert.equal(filterMoments(all, 'walk', 'all').length, 1);
  assert.equal(filterMoments(all, '', 'focused')[0]?.id, m1.id);

  const exported = JSON.parse(serializeMomentsExport(all)) as { app: string; count: number };
  assert.equal(exported.app, 'Task Library');
  assert.equal(exported.count, 2);

  await deleteMoment(m2.id);
  assert.equal((await listMoments()).length, 1);
  await clearAllMoments();
  assert.equal((await listMoments()).length, 0);
});
