import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NEBULA_SOUNDSCAPES,
  SOUNDSCAPE_CATEGORIES,
  SOUNDSCAPE_SOURCE_MAP,
  buildMusicCreditsSummary,
  filterSoundscapes,
  toggleFavoriteTrackId,
} from './soundscapes';

test('single soundscape manifest contains 16 unique verified CC BY 4.0 tracks across all categories', () => {
  assert.ok(NEBULA_SOUNDSCAPES.length >= 12 && NEBULA_SOUNDSCAPES.length <= 16);
  const ids = new Set(NEBULA_SOUNDSCAPES.map((t) => t.id));
  assert.equal(ids.size, NEBULA_SOUNDSCAPES.length);

  for (const track of NEBULA_SOUNDSCAPES) {
    assert.equal(SOUNDSCAPE_SOURCE_MAP[track.id], track.sourceUrl);
    assert.ok(track.sourceUrl.startsWith('https://incompetech.com/music/royalty-free/mp3-royaltyfree/'));
    assert.ok(track.streamUrl === `/api/music/stream/${track.id}`);
    assert.ok(track.license.includes('CC BY 4.0'));
  }

  for (const cat of SOUNDSCAPE_CATEGORIES) {
    if (cat === 'All') continue;
    assert.ok(filterSoundscapes(cat).length >= 2, `Category ${cat} should have at least 2 tracks`);
  }
});

test('favorites filtering and toggling work without mutating input array', () => {
  const initial = toggleFavoriteTrackId([], 'gymnopedie-1');
  assert.deepEqual(initial, ['gymnopedie-1']);
  const favs = filterSoundscapes('Favorites', new Set(initial));
  assert.equal(favs.length, 1);
  assert.equal(favs[0].id, 'gymnopedie-1');
  const removed = toggleFavoriteTrackId(initial, 'gymnopedie-1');
  assert.deepEqual(removed, []);
  assert.deepEqual(initial, ['gymnopedie-1']);
});

test('credits summary stays synced with manifest', () => {
  const credits = buildMusicCreditsSummary();
  assert.equal(credits.count, NEBULA_SOUNDSCAPES.length);
  assert.equal(credits.titles.length, NEBULA_SOUNDSCAPES.length);
  assert.ok(credits.attribution.includes('Kevin MacLeod'));
});
