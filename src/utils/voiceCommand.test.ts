import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_SHELVES, DEFAULT_TASKS } from './schedule';
import { applyVoicePlanActions } from './voiceCommand';

describe('applyVoicePlanActions', () => {
  it('creates a new shelf and links planned tasks case-insensitively', () => {
    const result = applyVoicePlanActions(
      DEFAULT_SHELVES,
      DEFAULT_TASKS,
      [
        {
          type: 'create_shelf',
          name: 'Study Block',
          timeWindow: 'Evening',
          accent: 'indigo',
        },
        {
          type: 'add_task',
          title: 'Review calculus notes',
          time24: '19:00',
          shelfName: 'study block',
        },
        {
          type: 'add_task',
          title: 'Practice problem set',
          time24: '20:15',
          shelfName: 'STUDY BLOCK',
        },
      ],
      '18:30',
    );

    assert.equal(result.changed, true);
    assert.equal(result.createdShelves.length, 1);
    assert.equal(result.addedTasks.length, 2);

    const newShelf = result.createdShelves[0];
    assert.equal(newShelf.name, 'Study Block');
    assert.equal(newShelf.accent, 'indigo');
    assert.equal(
      result.addedTasks.every((task) => task.shelfId === newShelf.id),
      true,
    );
    assert.equal(
      result.shelves.find((s) => s.id === newShelf.id)?.collapsed,
      false,
    );
    assert.deepEqual(result.summaryLabels, [
      'Created shelf "Study Block"',
      'Added 2 tasks',
    ]);
  });

  it('reuses an existing shelf without creating duplicates', () => {
    const result = applyVoicePlanActions(
      DEFAULT_SHELVES,
      DEFAULT_TASKS,
      [
        {
          type: 'create_shelf',
          name: 'town works',
        },
        {
          type: 'add_task',
          title: 'Pick up dry cleaning',
          time24: '15:00',
          shelfName: 'Town Works',
        },
      ],
      '14:00',
    );

    assert.equal(result.createdShelves.length, 0);
    assert.equal(result.shelves.length, DEFAULT_SHELVES.length);
    assert.equal(result.addedTasks.length, 1);
    assert.equal(result.addedTasks[0].shelfId, 'town');
  });

  it('auto-creates a shelf when add_task references a brand-new shelf name', () => {
    const result = applyVoicePlanActions(
      DEFAULT_SHELVES,
      DEFAULT_TASKS,
      [
        {
          type: 'add_task',
          title: 'Morning jog',
          time24: 'bad-time',
          shelfName: 'Fitness',
        },
      ],
      '07:00',
    );

    assert.equal(result.createdShelves.length, 1);
    assert.equal(result.createdShelves[0].name, 'Fitness');
    assert.equal(result.addedTasks.length, 1);
    assert.equal(result.addedTasks[0].time, '07:00');
    assert.equal(result.addedTasks[0].shelfId, result.createdShelves[0].id);
  });

  it('completes a matching pending task via partial title match', () => {
    const result = applyVoicePlanActions(
      DEFAULT_SHELVES,
      DEFAULT_TASKS,
      [
        {
          type: 'complete_task',
          title: 'Physics fair',
        },
      ],
      '16:00',
    );

    assert.equal(result.changed, true);
    assert.equal(result.completedTasks.length, 1);
    assert.equal(result.completedTasks[0].id, 'personal-1');
    assert.equal(
      result.tasks.find((t) => t.id === 'personal-1')?.completed,
      true,
    );
    assert.deepEqual(result.summaryLabels, ['Done: "Physics fair work"']);
  });

  it('returns changed=false when no actions apply', () => {
    const result = applyVoicePlanActions(DEFAULT_SHELVES, DEFAULT_TASKS, [], '18:00');
    assert.equal(result.changed, false);
    assert.equal(result.summaryLabels.length, 0);
    assert.equal(result.shelves.length, DEFAULT_SHELVES.length);
    assert.equal(result.tasks.length, DEFAULT_TASKS.length);
  });
});
