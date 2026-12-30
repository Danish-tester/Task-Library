export type StarlightMood = 'radiant' | 'calm' | 'focused' | 'tired' | 'heavy';

export interface MomentMoodMeta {
  id: StarlightMood;
  label: string;
  subtitle: string;
  dotColor: string;
}

export const STARLIGHT_MOODS: readonly MomentMoodMeta[] = [
  { id: 'radiant', label: 'Radiant', subtitle: 'Energized', dotColor: '#D99B2B' },
  { id: 'calm', label: 'Calm', subtitle: 'Steady', dotColor: '#2D6E48' },
  { id: 'focused', label: 'Focused', subtitle: 'Clear', dotColor: '#346B8A' },
  { id: 'tired', label: 'Tired', subtitle: 'Low energy', dotColor: '#7B6D5F' },
  { id: 'heavy', label: 'Heavy', subtitle: 'Stressed', dotColor: '#A63A2B' },
];

export interface MomentPage {
  id: string;
  dateIso: string; // YYYY-MM-DD
  title: string;
  body: string;
  mood: StarlightMood;
  tags: string[];
  photoDataUrl?: string | null;
  createdAt: string; // ISO-8601
  updatedAt: string; // ISO-8601
}

export interface MomentDraftInput {
  id?: string;
  dateIso?: string;
  title: string;
  body: string;
  mood: StarlightMood;
  tags?: string[];
  photoDataUrl?: string | null;
}

export const MOMENTS_DB_NAME = 'task_library_moments_v1';
export const MOMENTS_DB_VERSION = 1;
export const MOMENTS_STORE_NAME = 'moments';
export const MAX_MOMENT_TITLE = 80;
export const MAX_MOMENT_BODY = 4000;
export const MAX_MOMENT_TAGS = 5;
export const MAX_MOMENT_TAG_LEN = 24;
export const MAX_MOMENT_PHOTO_BYTES = 240_000;

const VALID_MOODS = new Set<StarlightMood>(['radiant', 'calm', 'focused', 'tired', 'heavy']);
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidMomentMood(mood: unknown): mood is StarlightMood {
  return typeof mood === 'string' && VALID_MOODS.has(mood as StarlightMood);
}

export function isSafeMomentPhotoUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > MAX_MOMENT_PHOTO_BYTES * 1.45) return false;
  return SAFE_PHOTO_RE.test(value);
}

export function sanitizeMomentTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ').slice(0, MAX_MOMENT_TAG_LEN);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_MOMENT_TAGS) break;
  }
  return out;
}

export function buildMomentRecord(input: MomentDraftInput, now = new Date()): MomentPage {
  const iso = now.toISOString();
  const dateIso =
    typeof input.dateIso === 'string' && DATE_ISO_RE.test(input.dateIso)
      ? input.dateIso
      : iso.slice(0, 10);
  const title = input.title.trim().slice(0, MAX_MOMENT_TITLE);
  const body = input.body.trim().slice(0, MAX_MOMENT_BODY);
  if (!title && !body) {
    throw new Error('Write a short title or reflection before saving.');
  }
  const mood: StarlightMood = isValidMomentMood(input.mood) ? input.mood : 'calm';
  const tags = sanitizeMomentTags(input.tags);
  const photoDataUrl =
    input.photoDataUrl && isSafeMomentPhotoUrl(input.photoDataUrl) ? input.photoDataUrl : null;
  const id =
    input.id && /^[a-zA-Z0-9_-]{4,80}$/.test(input.id)
      ? input.id
      : `mom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    dateIso,
    title: title || 'Untitled Moment',
    body,
    mood,
    tags,
    photoDataUrl,
    createdAt: iso,
    updatedAt: iso,
  };
}

export function filterMoments(
  items: readonly MomentPage[],
  query: string,
  moodFilter: StarlightMood | 'all',
): MomentPage[] {
  const q = query.trim().toLowerCase();
  return [...items]
    .filter((m) => {
      if (moodFilter !== 'all' && m.mood !== moodFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)) ||
        m.dateIso.includes(q)
      );
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function serializeMomentsExport(items: readonly MomentPage[]): string {
  return JSON.stringify(
    {
      app: 'Task Library',
      kind: 'moment_pages_backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      count: items.length,
      moments: items,
    },
    null,
    2,
  );
}

// --- IndexedDB Persistence with Automatic In-Memory Fallback ---
const memoryFallback = new Map<string, MomentPage>();

function canUseIndexedDb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openMomentsDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(MOMENTS_DB_NAME, MOMENTS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MOMENTS_STORE_NAME)) {
        const store = db.createObjectStore(MOMENTS_STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_date', 'dateIso', { unique: false });
        store.createIndex('by_updated', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open Moments storage.'));
  });
}

export async function listMoments(): Promise<MomentPage[]> {
  if (!canUseIndexedDb()) {
    return Array.from(memoryFallback.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }
  try {
    const db = await openMomentsDatabase();
    return await new Promise<MomentPage[]>((resolve, reject) => {
      const tx = db.transaction(MOMENTS_STORE_NAME, 'readonly');
      const store = tx.objectStore(MOMENTS_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as MomentPage[]) : [];
        rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        resolve(rows);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to load Moments.'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return Array.from(memoryFallback.values()).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }
}

export async function saveMoment(draft: MomentDraftInput): Promise<MomentPage> {
  const existingRows = await listMoments();
  const existing = draft.id ? existingRows.find((r) => r.id === draft.id) : undefined;
  const built = buildMomentRecord(draft);
  const record: MomentPage = existing
    ? { ...built, id: existing.id, createdAt: existing.createdAt, updatedAt: new Date().toISOString() }
    : built;

  if (!canUseIndexedDb()) {
    memoryFallback.set(record.id, record);
    return record;
  }

  try {
    const db = await openMomentsDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MOMENTS_STORE_NAME, 'readwrite');
      tx.objectStore(MOMENTS_STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not save Moment on this device.'));
      };
    });
    return record;
  } catch {
    memoryFallback.set(record.id, record);
    return record;
  }
}

export async function deleteMoment(id: string): Promise<void> {
  memoryFallback.delete(id);
  if (!canUseIndexedDb()) return;
  try {
    const db = await openMomentsDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MOMENTS_STORE_NAME, 'readwrite');
      tx.objectStore(MOMENTS_STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not delete Moment.'));
      };
    });
  } catch {
    // Already cleared from fallback
  }
}

export async function clearAllMoments(): Promise<void> {
  memoryFallback.clear();
  if (!canUseIndexedDb()) return;
  try {
    const db = await openMomentsDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MOMENTS_STORE_NAME, 'readwrite');
      tx.objectStore(MOMENTS_STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not clear Moments.'));
      };
    });
  } catch {
    // Already cleared from fallback
  }
}
