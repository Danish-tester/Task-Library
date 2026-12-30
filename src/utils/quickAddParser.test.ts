import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAddText } from './quickAddParser';

test('parses natural-language Quick Add task with tomorrow, time, and duration', () => {
  const parsed = parseQuickAddText('Revise maths tomorrow 7pm 45m');
  assert.equal(parsed.title, 'Revise maths');
  assert.equal(parsed.dayHint, 'tomorrow');
  assert.equal(parsed.time24, '19:00');
  assert.equal(parsed.durationMinutes, 45);
  assert.equal(parsed.recurrence, null);
});

test('parses 12-hour minutes, hours, and recurrence keywords', () => {
  const parsed = parseQuickAddText('Deep reading 6:30am 1h weekdays');
  assert.equal(parsed.title, 'Deep reading');
  assert.equal(parsed.time24, '06:30');
  assert.equal(parsed.durationMinutes, 60);
  assert.equal(parsed.recurrence, 'weekdays');
});

test('parses 24-hour time and preserves plain titles cleanly', () => {
  const timed = parseQuickAddText('System design 19:15 30 mins daily');
  assert.equal(timed.title, 'System design');
  assert.equal(timed.time24, '19:15');
  assert.equal(timed.durationMinutes, 30);
  assert.equal(timed.recurrence, 'daily');

  const plain = parseQuickAddText('Call mentor');
  assert.equal(plain.title, 'Call mentor');
  assert.equal(plain.time24, null);
  assert.equal(plain.durationMinutes, null);
  assert.equal(plain.matchedTokens.length, 0);
});
