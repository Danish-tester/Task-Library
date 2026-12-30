import type { MusicCategory, MusicTrackId, RoyaltyFreeTrack } from '../types/assistant';

export const FAVORITE_TRACKS_STORAGE_KEY = 'library_favorite_tracks_v1';

export const SOUNDSCAPE_CATEGORIES: MusicCategory[] = [
  'All',
  'Deep Work',
  'Calm',
  'Nature',
  'Lo-fi',
  'Sleep',
];

export interface SoundscapeEntry extends RoyaltyFreeTrack {
  sourceUrl: string;
  attributionUrl: string;
}

/**
 * Single verified manifest of 16 royalty-free CC BY 4.0 tracks (Incompetech).
 * Drives the server streaming proxy, Focus Sanctuary player, and About → Credits.
 */
export const NEBULA_SOUNDSCAPES: readonly SoundscapeEntry[] = [
  {
    id: 'gymnopedie-1',
    title: 'Gymnopedie No. 1',
    artist: 'Kevin MacLeod (Satie)',
    moodTag: 'Gentle Solo Piano',
    category: 'Calm',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/gymnopedie-1',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Gymnopedie%20No%201.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100787',
  },
  {
    id: 'ambiment',
    title: 'Ambiment',
    artist: 'Kevin MacLeod',
    moodTag: 'Warm Ambient Synth',
    category: 'Deep Work',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/ambiment',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Ambiment.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100630',
  },
  {
    id: 'deliberate-thought',
    title: 'Deliberate Thought',
    artist: 'Kevin MacLeod',
    moodTag: 'Steady Analytical Flow',
    category: 'Deep Work',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/deliberate-thought',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Deliberate%20Thought.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'floating-cities',
    title: 'Floating Cities',
    artist: 'Kevin MacLeod',
    moodTag: 'Wide Atmospheric Pulse',
    category: 'Deep Work',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/floating-cities',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Floating%20Cities.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'midnight-tale',
    title: 'Midnight Tale',
    artist: 'Kevin MacLeod',
    moodTag: 'Quiet Late-Night Focus',
    category: 'Deep Work',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/midnight-tale',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Midnight%20Tale.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'relaxing-piano',
    title: 'Relaxing Piano Music',
    artist: 'Kevin MacLeod',
    moodTag: 'Calm Study Keys',
    category: 'Calm',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/relaxing-piano',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Relaxing%20Piano%20Music.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'meditation-impromptu-01',
    title: 'Meditation Impromptu 01',
    artist: 'Kevin MacLeod',
    moodTag: 'Still Breath & Pad',
    category: 'Calm',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/meditation-impromptu-01',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Meditation%20Impromptu%2001.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'morning-stroll',
    title: 'Morning',
    artist: 'Kevin MacLeod',
    moodTag: 'Open Dawn Acoustic',
    category: 'Nature',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/morning-stroll',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Morning.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'with-the-sea',
    title: 'With the Sea',
    artist: 'Kevin MacLeod',
    moodTag: 'Coastal Drift & Harp',
    category: 'Nature',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/with-the-sea',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/With%20the%20Sea.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'almost-bliss',
    title: 'Almost Bliss',
    artist: 'Kevin MacLeod',
    moodTag: 'Soft Meadow Breeze',
    category: 'Nature',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/almost-bliss',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Almost%20Bliss.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'porch-swing',
    title: 'Porch Swing Days',
    artist: 'Kevin MacLeod',
    moodTag: 'Slower Acoustic Strums',
    category: 'Lo-fi',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/porch-swing',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Porch%20Swing%20Days%20-%20slower.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'fluidscape',
    title: 'Fluidscape',
    artist: 'Kevin MacLeod',
    moodTag: 'Mellow Lo-Fi Flow',
    category: 'Lo-fi',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/fluidscape',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Fluidscape.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'clean-soul',
    title: 'Clean Soul',
    artist: 'Kevin MacLeod',
    moodTag: 'Soft Chill Groove',
    category: 'Lo-fi',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/clean-soul',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Clean%20Soul.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'deep-relaxation',
    title: 'Deep Relaxation',
    artist: 'Kevin MacLeod',
    moodTag: 'Harp & Electric Piano',
    category: 'Sleep',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/deep-relaxation',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Deep%20Relaxation.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'ethereal-relaxation',
    title: 'Ethereal Relaxation',
    artist: 'Kevin MacLeod',
    moodTag: 'Strings & Tongue Drum',
    category: 'Sleep',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/ethereal-relaxation',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Ethereal%20Relaxation.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
  {
    id: 'meditation-impromptu-02',
    title: 'Meditation Impromptu 02',
    artist: 'Kevin MacLeod',
    moodTag: 'Slow Night Wind-Down',
    category: 'Sleep',
    license: 'CC BY 4.0 · Incompetech',
    streamUrl: '/api/music/stream/meditation-impromptu-02',
    sourceUrl: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Meditation%20Impromptu%2002.mp3',
    attributionUrl: 'https://incompetech.com/music/royalty-free/',
  },
];

export const SOUNDSCAPE_SOURCE_MAP: Record<string, string> = Object.fromEntries(
  NEBULA_SOUNDSCAPES.map((track) => [track.id, track.sourceUrl]),
);

export const SOUNDSCAPE_TRACK_LIST: RoyaltyFreeTrack[] = NEBULA_SOUNDSCAPES.map(
  ({ sourceUrl: _sourceUrl, attributionUrl: _attributionUrl, ...track }) => track,
);

export function filterSoundscapes(
  category: MusicCategory | 'Favorites',
  favoriteIds: ReadonlySet<MusicTrackId> = new Set(),
): RoyaltyFreeTrack[] {
  if (category === 'All') return SOUNDSCAPE_TRACK_LIST;
  if (category === 'Favorites') {
    return SOUNDSCAPE_TRACK_LIST.filter((track) => favoriteIds.has(track.id));
  }
  return SOUNDSCAPE_TRACK_LIST.filter((track) => track.category === category);
}

export function loadFavoriteTrackIds(): MusicTrackId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validIds = new Set<string>(NEBULA_SOUNDSCAPES.map((t) => t.id));
    return parsed.filter((id): id is MusicTrackId => typeof id === 'string' && validIds.has(id));
  } catch {
    return [];
  }
}

export function toggleFavoriteTrackId(
  current: readonly MusicTrackId[],
  trackId: MusicTrackId,
): MusicTrackId[] {
  const exists = current.includes(trackId);
  const next = exists ? current.filter((id) => id !== trackId) : [...current, trackId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FAVORITE_TRACKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function buildMusicCreditsSummary(): {
  count: number;
  titles: string[];
  attribution: string;
} {
  return {
    count: NEBULA_SOUNDSCAPES.length,
    titles: NEBULA_SOUNDSCAPES.map((t) => t.title),
    attribution:
      'Music by Kevin MacLeod (incompetech.com). Licensed under Creative Commons: By Attribution 4.0 License (https://creativecommons.org/licenses/by/4.0/).',
  };
}
