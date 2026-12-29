import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterTasksBySearchAndStatus,
  formatHeaderDateShort,
  formatShortClock12h,
  getBookStatus,
  getNextFilterMode,
  getWeekStripDays,
} from './libraryHelpers';

test('getWeekStripDays returns Monday through Sunday with active date highlighted', () => {
  // 2026-12-23 is Wednesday
  const days = getWeekStripDays('2026-12-23');
  assert.equal(days.length, 7);
  assert.equal(days[0].dayShort, 'Mon');
  assert.equal(days[0].dateIso, '2026-12-21');
  assert.equal(days[2].isToday, true);
  assert.equal(days[2].dayNumber, 23);
  assert.equal(days[6].dayShort, 'Sun');
  assert.equal(days[6].dateIso, '2026-12-27');
});

test('formatHeaderDateShort and formatShortClock12h match Library header format', () => {
  assert.equal(formatHeaderDateShort('2026-12-21'), 'Mon, Dec 21');
  assert.equal(formatShortClock12h(new Date(2026, 11, 21, 16, 58, 0)), '4:58 PM');
  assert.equal(formatShortClock12h(new Date(2026, 11, 21, 0, 5, 0)), '12:05 AM');
});

test('getBookStatus classifies completed, overdue, and upcoming tasks accurately', () => {
  const baseMs = new Date(2026, 11, 21, 16, 58, 0).getTime();

  const late = getBookStatus(
    { id: '1', time: '16:00', title: 'Call', shelfId: 's1', completed: false },
    '2026-12-21',
    baseMs,
  );
  assert.equal(late.status, 'overdue');
  assert.equal(late.label, 'Overdue');
  assert.equal(late.deltaText, '58m late');

  const done = getBookStatus(
    { id: '2', time: '16:00', title: 'Read', shelfId: 's1', completed: true },
    '2026-12-21',
    baseMs,
  );
  assert.equal(done.status, 'completed');

  const ahead = getBookStatus(
    { id: '3', time: '17:20', title: 'Walk', shelfId: 's1', completed: false },
    '2026-12-21',
    baseMs,
  );
  assert.equal(ahead.status, 'upcoming');
  assert.equal(ahead.deltaText, 'in 22m');
});

test('filterTasksBySearchAndStatus and getNextFilterMode filter cleanly', () => {
  const sample = [
    { id: '1', time: '10:00', title: 'Maths revision', shelfId: 'a', completed: false },
    { id: '2', time: '11:00', title: 'Buy vegetables', shelfId: 'a', completed: true },
    { id: '3', time: '12:00', title: 'Call dentist', shelfId: 'a', completed: false },
  ];

  assert.equal(filterTasksBySearchAndStatus(sample, '', 'all').length, 3);
  assert.equal(filterTasksBySearchAndStatus(sample, '', 'open').length, 2);
  assert.equal(filterTasksBySearchAndStatus(sample, '', 'done').length, 1);
  assert.equal(filterTasksBySearchAndStatus(sample, 'maths', 'open').length, 1);
  assert.equal(getNextFilterMode('all'), 'open');
  assert.equal(getNextFilterMode('open'), 'done');
  assert.equal(getNextFilterMode('done'), 'all');
});
