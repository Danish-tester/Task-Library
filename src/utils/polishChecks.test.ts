import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTask,
  getLocalDateIso,
  getNextPendingTask,
  getTaskTargetTimestamp,
  loadPersistedState,
  parseBackupJson,
  savePersistedState,
  type StorageLike,
} from './schedule.ts';

test('getNextPendingTask skips finished time blocks and keeps active/upcoming ones', () => {
  const dateIso = '2026-12-26';
  const morning = createTask('Morning walk', '08:00', 'shelf-morning', { estimatedMinutes: 30 });
  const midday = createTask('Deep study', '12:00', 'shelf-study', { estimatedMinutes: 60 });
  const evening = createTask('Evening read', '20:00', 'shelf-evening', { estimatedMinutes: 30 });
  const tasks = [morning, midday, evening];

  // Backward-compatible without nowMs
  assert.equal(getNextPendingTask(tasks)?.id, morning.id);

  // At 08:45 (after 08:00-08:30 ended), picks 12:00
  const afterMorningMs = getTaskTargetTimestamp('08:45', dateIso);
  assert.equal(getNextPendingTask(tasks, afterMorningMs, dateIso)?.id, midday.id);

  // At 12:40 (inside 12:00-13:00 active block), still picks 12:00
  const duringMiddayMs = getTaskTargetTimestamp('12:40', dateIso);
  assert.equal(getNextPendingTask(tasks, duringMiddayMs, dateIso)?.id, midday.id);

  // At 21:00 (after every block finished), returns null
  const afterAllMs = getTaskTargetTimestamp('21:00', dateIso);
  assert.equal(getNextPendingTask(tasks, afterAllMs, dateIso), null);
});

test('savePersistedState reports quota exceeded cleanly without throwing', () => {
  const initial = loadPersistedState(null, '2026-12-26');
  const fullStorage: StorageLike = {
    getItem: () => null,
    setItem: () => {
      const err = new Error('Storage quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
  const result = savePersistedState(fullStorage, initial);
  assert.deepEqual(result, { ok: false, reason: 'quota' });

  const genericFailStorage: StorageLike = {
    getItem: () => null,
    setItem: () => {
      throw new Error('Permission denied');
    },
  };
  const unknownResult = savePersistedState(genericFailStorage, initial);
  assert.deepEqual(unknownResult, { ok: false, reason: 'unknown' });
});

test('parseBackupJson validates, rejects corrupted files, and migrates valid backups', () => {
  const todayIso = '2026-12-26';

  assert.equal(parseBackupJson('', todayIso).ok, false);
  assert.equal(parseBackupJson('not json {{{', todayIso).ok, false);
  assert.equal(parseBackupJson('["array"]', todayIso).ok, false);
  assert.equal(parseBackupJson('{"hello":"world"}', todayIso).ok, false);

  const valid = parseBackupJson(
    JSON.stringify({
      activeDateIso: '2026-12-20',
      shelves: [
        { id: 's-1', name: 'Reading', accent: 'emerald', timeWindow: 'Evening', collapsed: false },
      ],
      tasks: [
        {
          id: 't-1',
          title: 'Read <script>alert(1)</script> chapter 4 — résumé ✨',
          time: '19:30',
          shelfId: 's-1',
          completed: false,
          estimatedMinutes: 30,
        },
      ],
      preferences: {
        soundEnabled: false,
        liteEffects: true,
        themeMode: 'dark',
      },
    }),
    todayIso,
  );

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.state.preferences.soundEnabled, false);
    assert.equal(valid.state.preferences.liteEffects, true);
    assert.equal(valid.state.preferences.themeMode, 'dark');
    assert.equal(valid.state.shelves[0]?.name, 'Reading');
    assert.equal(valid.state.tasks[0]?.title.includes('résumé'), true);
    assert.equal(valid.state.activeDateIso, todayIso);
  }
});

test('getLocalDateIso handles midnight boundary dates in local time safely', () => {
  const early = new Date(2026, 11, 26, 0, 1, 0);
  const late = new Date(2026, 11, 26, 23, 59, 0);
  assert.equal(getLocalDateIso(early), '2026-12-26');
  assert.equal(getLocalDateIso(late), '2026-12-26');
});
