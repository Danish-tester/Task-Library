import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AMBIENT_SOUNDS,
  SATURN_AVATARS,
  deriveSaturnMood,
  getMoodLabelAndLine,
  resolveTapReaction,
  sanitizeAmbientSoundId,
  sanitizeAmbientVolume,
  sanitizeSaturnAvatar,
} from './saturnPet.ts';

test('sanitizers accept valid avatar/ambient values and fall back safely', () => {
  assert.equal(sanitizeSaturnAvatar('astro'), 'astro');
  assert.equal(sanitizeSaturnAvatar('scholar'), 'scholar');
  assert.equal(sanitizeSaturnAvatar('cozy'), 'cozy');
  assert.equal(sanitizeSaturnAvatar('unknown'), 'classic');
  assert.equal(sanitizeSaturnAvatar(null), 'classic');

  assert.equal(sanitizeAmbientSoundId('rain'), 'rain');
  assert.equal(sanitizeAmbientSoundId('orbit'), 'orbit');
  assert.equal(sanitizeAmbientSoundId('thunder'), 'off');

  assert.equal(sanitizeAmbientVolume(0.75), 0.75);
  assert.equal(sanitizeAmbientVolume(2), 1);
  assert.equal(sanitizeAmbientVolume(-1), 0);
  assert.equal(sanitizeAmbientVolume(Number.NaN), 0.35);

  assert.equal(SATURN_AVATARS.length, 4);
  assert.equal(AMBIENT_SOUNDS.length, 6);
});

test('deriveSaturnMood tracks reactions, focus, late night, and real progress', () => {
  const base = {
    totalTasks: 6,
    completedTasks: 0,
    activeStreak: 1,
    overdueCount: 0,
    hour: 10,
    isFocusRunning: false,
    isLateNightDarkOak: false,
  };

  assert.equal(deriveSaturnMood(base), 'calm');
  assert.equal(deriveSaturnMood({ ...base, completedTasks: 4 }), 'happy');
  assert.equal(deriveSaturnMood({ ...base, completedTasks: 6 }), 'excited');
  assert.equal(
    deriveSaturnMood({ ...base, completedTasks: 3, activeStreak: 7 }),
    'proud',
  );
  assert.equal(deriveSaturnMood({ ...base, isFocusRunning: true }), 'focused');
  assert.equal(deriveSaturnMood({ ...base, isLateNightDarkOak: true }), 'sleepy');
  assert.equal(deriveSaturnMood({ ...base, hour: 23 }), 'sleepy');
  assert.equal(deriveSaturnMood({ ...base, isChatting: true }), 'curious');

  // Immediate interactive reactions override ambient mood
  assert.equal(deriveSaturnMood({ ...base, activeReaction: 'dizzy' }), 'dizzy');
  assert.equal(deriveSaturnMood({ ...base, activeReaction: 'pout' }), 'pouty');
  assert.equal(deriveSaturnMood({ ...base, activeReaction: 'stroke' }), 'shy');
  assert.equal(deriveSaturnMood({ ...base, activeReaction: 'play' }), 'playful');
  assert.equal(deriveSaturnMood({ ...base, activeReaction: 'treat' }), 'happy');
});

test('resolveTapReaction escalates tap -> flip -> dizzy -> pout cleanly', () => {
  const first = resolveTapReaction(0, 5000);
  assert.equal(first.reaction, 'tap');
  assert.equal(first.nextMood, 'happy');
  assert.equal(first.nextCount, 1);

  const double = resolveTapReaction(1, 320);
  assert.equal(double.reaction, 'flip');
  assert.equal(double.nextMood, 'playful');
  assert.equal(double.nextCount, 2);

  const dizzy = resolveTapReaction(3, 250);
  assert.equal(dizzy.reaction, 'dizzy');
  assert.equal(dizzy.nextMood, 'dizzy');

  const pout = resolveTapReaction(5, 220);
  assert.equal(pout.reaction, 'pout');
  assert.equal(pout.nextMood, 'pouty');

  // After window expires, resets gently to happy tap
  const reset = resolveTapReaction(6, 3000);
  assert.equal(reset.reaction, 'tap');
  assert.equal(reset.nextCount, 1);
  assert.equal(reset.resetWindow, true);
});

test('getMoodLabelAndLine returns distinct buddy and mentor phrasing', () => {
  const buddy = getMoodLabelAndLine('pouty', 'buddy');
  const mentor = getMoodLabelAndLine('pouty', 'mentor');
  assert.equal(buddy.label, 'Pouty');
  assert.notEqual(buddy.line, mentor.line);
});
