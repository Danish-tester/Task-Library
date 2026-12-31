import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDataDir } from './accessStore.ts';

export const MAX_SHARED_BOOKS = 100;
export const MAX_BOOK_TASKS = 12;
export const MAX_CAPSULES_PER_USER = 30;

export interface SharedBookTask {
  title: string;
  time: string;
  durationMinutes: number;
}

export interface SharedBookRecord {
  bookId: string;
  title: string;
  topic: string;
  description: string;
  authorId: string;
  authorName: string;
  tasks: SharedBookTask[];
  borrowCount: number;
  createdAt: string;
}

export interface TimeCapsuleRecord {
  capsuleId: string;
  ownerId: string;
  title: string;
  body: string;
  unlockDateIso: string; // YYYY-MM-DD UTC
  createdAt: string;
}

export interface TimeCapsuleView {
  capsuleId: string;
  title: string;
  unlockDateIso: string;
  unlocked: boolean;
  body: string; // Empty string while locked!
  createdAt: string;
}

interface AtlasExtrasState {
  version: 1;
  books: SharedBookRecord[];
  capsules: TimeCapsuleRecord[];
}

export type AtlasResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: string };

function emptyState(): AtlasExtrasState {
  return { version: 1, books: [], capsules: [] };
}

function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[<>]/g, '').replace(/\s+/g, ' ').slice(0, max);
}

function cleanTime24(raw: unknown): string {
  if (typeof raw !== 'string') return '09:00';
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return '09:00';
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export class AtlasExtrasStore {
  private readonly filePath: string;
  private state: AtlasExtrasState;

  constructor(customFilePath?: string) {
    this.filePath = customFilePath ?? path.join(getDataDir(), 'atlas-extras.json');
    this.state = this.loadFromDisk();
  }

  private ensureDir(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private loadFromDisk(): AtlasExtrasState {
    try {
      if (!fs.existsSync(this.filePath)) return emptyState();
      const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<AtlasExtrasState>;
      return {
        version: 1,
        books: Array.isArray(raw.books) ? raw.books : [],
        capsules: Array.isArray(raw.capsules) ? raw.capsules : [],
      };
    } catch {
      return emptyState();
    }
  }

  private saveToDisk(): void {
    this.ensureDir();
    const tmp = `${this.filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.filePath);
  }

  // --- Borrow a Book (Real shared routines) ---
  listBooks(sort: 'recent' | 'popular' = 'popular'): SharedBookRecord[] {
    const copy = [...this.state.books];
    copy.sort((a, b) => {
      if (sort === 'popular' && b.borrowCount !== a.borrowCount) {
        return b.borrowCount - a.borrowCount;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    return copy;
  }

  publishBook(input: {
    authorId: string;
    authorName: string;
    title: unknown;
    topic: unknown;
    description: unknown;
    tasks: unknown;
  }): AtlasResult<SharedBookRecord> {
    if (this.state.books.length >= MAX_SHARED_BOOKS) {
      return { ok: false, status: 400, error: 'Shared routine shelf is full (max 100 books).' };
    }
    const title = cleanText(input.title, 70);
    if (title.length < 3) {
      return { ok: false, status: 400, error: 'Give your routine book a title (3+ characters).' };
    }
    const topic = cleanText(input.topic, 32) || 'Study';
    const description = cleanText(input.description, 220);
    if (!Array.isArray(input.tasks) || input.tasks.length === 0) {
      return { ok: false, status: 400, error: 'Include at least 1 task to publish a routine.' };
    }
    const tasks: SharedBookTask[] = [];
    for (const rawTask of input.tasks.slice(0, MAX_BOOK_TASKS)) {
      if (!rawTask || typeof rawTask !== 'object') continue;
      const t = rawTask as Record<string, unknown>;
      const tTitle = cleanText(t.title, 80);
      if (tTitle.length < 2) continue;
      const rawDur = typeof t.durationMinutes === 'number' ? t.durationMinutes : Number(t.durationMinutes);
      const durationMinutes = Number.isFinite(rawDur) ? Math.max(5, Math.min(240, Math.round(rawDur))) : 30;
      tasks.push({
        title: tTitle,
        time: cleanTime24(t.time),
        durationMinutes,
      });
    }
    if (tasks.length === 0) {
      return { ok: false, status: 400, error: 'Include at least 1 valid task title.' };
    }
    const book: SharedBookRecord = {
      bookId: `bk_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      topic,
      description,
      authorId: input.authorId,
      authorName: cleanText(input.authorName, 28) || 'Voyager',
      tasks,
      borrowCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.state.books = [book, ...this.state.books];
    this.saveToDisk();
    return { ok: true, status: 201, data: book };
  }

  borrowBook(bookId: string): AtlasResult<SharedBookRecord> {
    const book = this.state.books.find((b) => b.bookId === bookId);
    if (!book) return { ok: false, status: 404, error: 'Routine book not found.' };
    book.borrowCount += 1;
    this.saveToDisk();
    return { ok: true, status: 200, data: book };
  }

  updateBook(
    bookId: string,
    actorId: string,
    patch: { title?: unknown; topic?: unknown; description?: unknown; tasks?: unknown },
  ): AtlasResult<SharedBookRecord> {
    const book = this.state.books.find((b) => b.bookId === bookId);
    if (!book) return { ok: false, status: 404, error: 'Routine book not found.' };
    if (book.authorId !== actorId) {
      return { ok: false, status: 403, error: 'Only the author can edit this routine book.' };
    }
    if (patch.title !== undefined) {
      const nextTitle = cleanText(patch.title, 70);
      if (nextTitle.length < 3) {
        return { ok: false, status: 400, error: 'Give your routine book a title (3+ characters).' };
      }
      book.title = nextTitle;
    }
    if (patch.topic !== undefined) {
      book.topic = cleanText(patch.topic, 32) || book.topic;
    }
    if (patch.description !== undefined) {
      book.description = cleanText(patch.description, 220);
    }
    if (patch.tasks !== undefined) {
      if (!Array.isArray(patch.tasks) || patch.tasks.length === 0) {
        return { ok: false, status: 400, error: 'Include at least 1 task.' };
      }
      const nextTasks: SharedBookTask[] = [];
      for (const rawTask of patch.tasks.slice(0, MAX_BOOK_TASKS)) {
        if (!rawTask || typeof rawTask !== 'object') continue;
        const t = rawTask as Record<string, unknown>;
        const tTitle = cleanText(t.title, 80);
        if (tTitle.length < 2) continue;
        const rawDur =
          typeof t.durationMinutes === 'number' ? t.durationMinutes : Number(t.durationMinutes);
        const durationMinutes = Number.isFinite(rawDur)
          ? Math.max(5, Math.min(240, Math.round(rawDur)))
          : 30;
        nextTasks.push({
          title: tTitle,
          time: cleanTime24(t.time),
          durationMinutes,
        });
      }
      if (nextTasks.length === 0) {
        return { ok: false, status: 400, error: 'Include at least 1 valid task title.' };
      }
      book.tasks = nextTasks;
    }
    this.saveToDisk();
    return { ok: true, status: 200, data: book };
  }

  deleteBook(bookId: string, actorId: string): AtlasResult<{ deleted: boolean }> {
    const idx = this.state.books.findIndex((b) => b.bookId === bookId);
    if (idx === -1) return { ok: false, status: 404, error: 'Routine book not found.' };
    if (this.state.books[idx].authorId !== actorId) {
      return { ok: false, status: 403, error: 'Only the author can remove this routine book.' };
    }
    this.state.books.splice(idx, 1);
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }

  // --- Time Capsules (Server-sealed until UTC unlockDateIso) ---
  listCapsules(ownerId: string, now = new Date()): TimeCapsuleView[] {
    const todayUtc = now.toISOString().slice(0, 10);
    return this.state.capsules
      .filter((c) => c.ownerId === ownerId)
      .sort((a, b) => a.unlockDateIso.localeCompare(b.unlockDateIso))
      .map((c) => {
        const unlocked = c.unlockDateIso <= todayUtc;
        return {
          capsuleId: c.capsuleId,
          title: c.title,
          unlockDateIso: c.unlockDateIso,
          unlocked,
          body: unlocked ? c.body : '',
          createdAt: c.createdAt,
        };
      });
  }

  createCapsule(input: {
    ownerId: string;
    title: unknown;
    body: unknown;
    unlockDateIso: unknown;
    now?: Date;
  }): AtlasResult<TimeCapsuleView> {
    const existingCount = this.state.capsules.filter((c) => c.ownerId === input.ownerId).length;
    if (existingCount >= MAX_CAPSULES_PER_USER) {
      return { ok: false, status: 400, error: `You can keep up to ${MAX_CAPSULES_PER_USER} Time Capsules.` };
    }
    const title = cleanText(input.title, 70);
    if (title.length < 2) {
      return { ok: false, status: 400, error: 'Give your Time Capsule a short title.' };
    }
    const body = typeof input.body === 'string' ? input.body.trim().slice(0, 600) : '';
    if (body.length < 5) {
      return { ok: false, status: 400, error: 'Write at least 5 characters to your future self.' };
    }
    const rawDate = typeof input.unlockDateIso === 'string' ? input.unlockDateIso.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return { ok: false, status: 400, error: 'Choose a valid unlock date (YYYY-MM-DD).' };
    }
    const now = input.now ?? new Date();
    const todayUtc = now.toISOString().slice(0, 10);
    if (rawDate <= todayUtc) {
      return { ok: false, status: 400, error: 'Pick a future UTC date to seal your Time Capsule.' };
    }
    const maxDate = new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()))
      .toISOString()
      .slice(0, 10);
    if (rawDate > maxDate) {
      return { ok: false, status: 400, error: 'Unlock date can be up to 1 year ahead.' };
    }
    const record: TimeCapsuleRecord = {
      capsuleId: `cap_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      ownerId: input.ownerId,
      title,
      body,
      unlockDateIso: rawDate,
      createdAt: now.toISOString(),
    };
    this.state.capsules = [record, ...this.state.capsules];
    this.saveToDisk();
    return {
      ok: true,
      status: 201,
      data: {
        capsuleId: record.capsuleId,
        title: record.title,
        unlockDateIso: record.unlockDateIso,
        unlocked: false,
        body: '',
        createdAt: record.createdAt,
      },
    };
  }

  deleteCapsule(capsuleId: string, ownerId: string): AtlasResult<{ deleted: boolean }> {
    const idx = this.state.capsules.findIndex((c) => c.capsuleId === capsuleId);
    if (idx === -1) return { ok: false, status: 404, error: 'Time Capsule not found.' };
    if (this.state.capsules[idx].ownerId !== ownerId) {
      return { ok: false, status: 403, error: 'You can only remove your own Time Capsules.' };
    }
    this.state.capsules.splice(idx, 1);
    this.saveToDisk();
    return { ok: true, status: 200, data: { deleted: true } };
  }
}
