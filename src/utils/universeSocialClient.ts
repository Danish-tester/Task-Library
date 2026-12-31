export type TransmissionKind = 'update' | 'question' | 'poll' | 'achievement' | 'quest';
export type ReactionKind = 'spark' | 'orbit' | 'salute' | 'calm';
export type ReportReason = 'spam' | 'harassment' | 'impersonation' | 'other';
export type ReportItemType = 'transmission' | 'comment' | 'flare' | 'note' | 'user';

export interface PollOption {
  text: string;
  voterIds: string[];
}

export interface TransmissionComment {
  id: string;
  authorId: string;
  authorName: string;
  text: string;
  isHelpful: boolean;
  replyToId?: string;
  createdAt: string;
}

export interface TransmissionItem {
  id: string;
  universeId: string;
  authorId: string;
  authorName: string;
  authorRole: 'keeper' | 'voyager';
  kind: TransmissionKind;
  text: string;
  imageUrl?: string;
  permanent?: boolean;
  pollOptions?: PollOption[];
  reactions: Record<ReactionKind, string[]>;
  comments: TransmissionComment[];
  createdAt: string;
  expiresAt: string | null;
}

export interface FlareItem {
  id: string;
  universeId: string;
  authorId: string;
  authorName: string;
  text: string;
  imageUrl?: string;
  accent: 'emerald' | 'brass' | 'indigo' | 'coral';
  seenBy: string[];
  createdAt: string;
  expiresAt: string;
}

export interface StardustNoteItem {
  userId: string;
  displayName: string;
  universeId: string;
  text: string;
  createdAt: string;
  expiresAt: string;
}

export interface UniverseFeedPayload {
  transmissions: TransmissionItem[];
  flares: FlareItem[];
  notes: StardustNoteItem[];
  ttlHours: number;
  remainingPostsToday: number;
  remainingFlaresToday: number;
  keeperCount?: number;
  keeperLimit?: number;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

export function formatExpiryRemaining(expiresAtIso: string): string {
  const msLeft = Date.parse(expiresAtIso) - Date.now();
  if (!Number.isFinite(msLeft) || msLeft <= 0) return 'Expiring';
  const hours = Math.floor(msLeft / 3_600_000);
  if (hours >= 1) return `${hours}h left`;
  const mins = Math.max(1, Math.floor(msLeft / 60_000));
  return `${mins}m left`;
}

export async function fetchUniverseFeed(
  universeId: string,
  filter = 'all',
  signal?: AbortSignal,
): Promise<UniverseFeedPayload> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/feed?filter=${encodeURIComponent(filter)}`,
    { credentials: 'include', signal },
  );
  return parseJson<UniverseFeedPayload>(res);
}

export async function postTransmission(
  universeId: string,
  input: {
    kind: TransmissionKind;
    text: string;
    imageUrl?: string;
    permanent?: boolean;
    pollOptions?: string[];
  },
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(input),
    },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function deleteTransmission(universeId: string, postId: string): Promise<void> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}`,
    { method: 'DELETE', credentials: 'include' },
  );
  await parseJson<{ deleted: boolean }>(res);
}

export async function toggleTransmissionKeeper(
  universeId: string,
  postId: string,
  keep?: boolean,
): Promise<{ transmission: TransmissionItem; keeperCount: number; keeperLimit: number }> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/keep`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(typeof keep === 'boolean' ? { keep } : {}),
    },
  );
  return parseJson<{ transmission: TransmissionItem; keeperCount: number; keeperLimit: number }>(res);
}

export async function toggleTransmissionReaction(
  universeId: string,
  postId: string,
  reaction: ReactionKind,
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/react`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ reaction }),
    },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function voteTransmissionPoll(
  universeId: string,
  postId: string,
  optionIndex: number,
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/vote`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ optionIndex }),
    },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function addTransmissionComment(
  universeId: string,
  postId: string,
  text: string,
  replyToId?: string,
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(replyToId ? { text, replyToId } : { text }),
    },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function markReplyHelpful(
  universeId: string,
  postId: string,
  commentId: string,
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}/helpful`,
    { method: 'POST', credentials: 'include' },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function deleteTransmissionComment(
  universeId: string,
  postId: string,
  commentId: string,
): Promise<TransmissionItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/transmissions/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE', credentials: 'include' },
  );
  const data = await parseJson<{ transmission: TransmissionItem }>(res);
  return data.transmission;
}

export async function postFlare(
  universeId: string,
  input: { text: string; imageUrl?: string; accent: FlareItem['accent'] },
): Promise<FlareItem> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/flares`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(input),
    },
  );
  const data = await parseJson<{ flare: FlareItem }>(res);
  return data.flare;
}

export async function markFlareSeen(universeId: string, flareId: string): Promise<void> {
  await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/flares/${encodeURIComponent(flareId)}/seen`,
    { method: 'POST', credentials: 'include' },
  );
}

export async function deleteFlare(universeId: string, flareId: string): Promise<void> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/flares/${encodeURIComponent(flareId)}`,
    { method: 'DELETE', credentials: 'include' },
  );
  await parseJson<{ deleted: boolean }>(res);
}

export async function updateStardustNote(
  universeId: string,
  text: string,
): Promise<StardustNoteItem | null> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/note`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text }),
    },
  );
  const data = await parseJson<{ note: StardustNoteItem | null }>(res);
  return data.note;
}

export async function blockVoyager(targetUserId: string): Promise<void> {
  const res = await fetch('/api/safety/blocks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ targetUserId }),
  });
  await parseJson<{ blocked: string[] }>(res);
}

export async function reportContent(input: {
  targetUserId: string;
  universeId: string;
  itemType: ReportItemType;
  itemId: string;
  reason: ReportReason;
  details: string;
}): Promise<void> {
  const res = await fetch('/api/safety/reports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchOrbitShield(): Promise<boolean> {
  const res = await fetch('/api/safety/orbit-shield', { credentials: 'include' });
  if (res.status === 401) return false;
  const data = await parseJson<{ hidePostsFromRivals: boolean }>(res);
  return Boolean(data.hidePostsFromRivals);
}

export async function updateOrbitShield(hidePostsFromRivals: boolean): Promise<boolean> {
  const res = await fetch('/api/safety/orbit-shield', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ hidePostsFromRivals }),
  });
  const data = await parseJson<{ hidePostsFromRivals: boolean }>(res);
  return Boolean(data.hidePostsFromRivals);
}
