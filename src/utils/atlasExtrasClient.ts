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

export interface TimeCapsuleView {
  capsuleId: string;
  title: string;
  unlockDateIso: string;
  unlocked: boolean;
  body: string;
  createdAt: string;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) return data.error.trim();
  } catch {
    // ignore parse error
  }
  return fallback;
}

export async function fetchSharedBooks(sort: 'recent' | 'popular' = 'popular'): Promise<SharedBookRecord[]> {
  const res = await fetch(`/api/books?sort=${encodeURIComponent(sort)}`, {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not load shared routines.'));
  const data = (await res.json()) as { books?: SharedBookRecord[] };
  return Array.isArray(data.books) ? data.books : [];
}

export async function publishSharedBook(payload: {
  title: string;
  topic: string;
  description: string;
  tasks: SharedBookTask[];
}): Promise<SharedBookRecord> {
  const res = await fetch('/api/books', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not publish routine book.'));
  const data = (await res.json()) as { book: SharedBookRecord };
  return data.book;
}

export async function borrowSharedBook(bookId: string): Promise<SharedBookRecord> {
  const res = await fetch(`/api/books/${encodeURIComponent(bookId)}/borrow`, {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not borrow routine.'));
  const data = (await res.json()) as { book: SharedBookRecord };
  return data.book;
}

export async function updateSharedBook(
  bookId: string,
  patch: { title?: string; topic?: string; description?: string; tasks?: SharedBookTask[] },
): Promise<SharedBookRecord> {
  const res = await fetch(`/api/books/${encodeURIComponent(bookId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not update routine book.'));
  const data = (await res.json()) as { book: SharedBookRecord };
  return data.book;
}

export async function deleteSharedBook(bookId: string): Promise<void> {
  const res = await fetch(`/api/books/${encodeURIComponent(bookId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove routine book.'));
}

export async function fetchTimeCapsules(): Promise<TimeCapsuleView[]> {
  const res = await fetch('/api/time-capsules', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not load Time Capsules.'));
  const data = (await res.json()) as { capsules?: TimeCapsuleView[] };
  return Array.isArray(data.capsules) ? data.capsules : [];
}

export async function createTimeCapsule(payload: {
  title: string;
  body: string;
  unlockDateIso: string;
}): Promise<TimeCapsuleView> {
  const res = await fetch('/api/time-capsules', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not seal Time Capsule.'));
  const data = (await res.json()) as { capsule: TimeCapsuleView };
  return data.capsule;
}

export async function deleteTimeCapsule(capsuleId: string): Promise<void> {
  const res = await fetch(`/api/time-capsules/${encodeURIComponent(capsuleId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not delete Time Capsule.'));
}
