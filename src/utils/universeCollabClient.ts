export type ShelfItemKind = 'note' | 'routine' | 'link';

export interface OrbitPresenceRecord {
  universeId: string;
  userId: string;
  displayName: string;
  taskLabel: string;
  minutesRemaining: number;
  lastPingMs: number;
}

export interface OrbitSessionRecord {
  sessionId: string;
  universeId: string;
  title: string;
  startAtIso: string;
  durationMinutes: number;
  createdById: string;
  createdByName: string;
  rsvpUserIds: string[];
  createdAt: string;
}

export interface QuestContribution {
  userId: string;
  displayName: string;
  minutes: number;
}

export interface UniverseLevelInfo {
  level: number;
  totalMinutes: number;
  currentFloorMinutes: number;
  nextLevelMinutes: number;
  progressPct: number;
}

export interface QuestSnapshot {
  weekKey: string;
  targetMinutes: number;
  totalMinutes: number;
  progressPct: number;
  contributions: QuestContribution[];
  universeLevel: UniverseLevelInfo;
}

export interface UniverseShelfItem {
  itemId: string;
  universeId: string;
  kind: ShelfItemKind;
  title: string;
  body: string;
  url?: string;
  addedById: string;
  addedByName: string;
  createdAt: string;
}

export interface UniverseBoardRow {
  rank: number;
  userId: string;
  displayName: string;
  role: 'keeper' | 'voyager';
  weeklyXp: number;
  isSelf: boolean;
}

export interface UniverseCollabSnapshot {
  activeOrbit: OrbitPresenceRecord[];
  sessions: OrbitSessionRecord[];
  quest: QuestSnapshot;
  shelf: UniverseShelfItem[];
  board: UniverseBoardRow[];
}

export interface BinaryStarView {
  pairKey: string;
  partnerId: string;
  partnerName: string;
  status: 'pending' | 'active';
  direction: 'incoming' | 'outgoing' | 'mutual';
  sharedStreak: number;
  nudgedToday: boolean;
}

export interface BinaryStarCandidate {
  libraryId: string;
  name: string;
  activeStreak: number;
  isFollowing: boolean;
}

export interface ConstellationCupStanding {
  universeId: string;
  name: string;
  topic: string;
  activeMembers: number;
  totalMembers: number;
  totalWeeklyXp: number;
  avgWeeklyXp: number;
  eligible: boolean;
  rank: number;
}

export interface ConstellationCupSnapshot {
  unlocked: boolean;
  minUniverses: number;
  minActivePerUniverse: number;
  eligibleCount: number;
  standings: ConstellationCupStanding[];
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

export async function fetchUniverseCollab(universeId: string): Promise<UniverseCollabSnapshot> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/collab`, {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not load Universe collaboration tools.'));
  const data = (await res.json()) as { ok: true } & UniverseCollabSnapshot;
  return {
    activeOrbit: Array.isArray(data.activeOrbit) ? data.activeOrbit : [],
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    quest: data.quest,
    shelf: Array.isArray(data.shelf) ? data.shelf : [],
    board: Array.isArray(data.board) ? data.board : [],
  };
}

export async function pingStudyOrbit(
  universeId: string,
  payload: { taskLabel: string; minutesRemaining: number },
): Promise<OrbitPresenceRecord[]> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/orbit/ping`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not join Study Orbit.'));
  const data = (await res.json()) as { activeOrbit?: OrbitPresenceRecord[] };
  return Array.isArray(data.activeOrbit) ? data.activeOrbit : [];
}

export async function leaveStudyOrbit(universeId: string): Promise<OrbitPresenceRecord[]> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/orbit/leave`, {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not leave Study Orbit.'));
  const data = (await res.json()) as { activeOrbit?: OrbitPresenceRecord[] };
  return Array.isArray(data.activeOrbit) ? data.activeOrbit : [];
}

export async function createOrbitSession(
  universeId: string,
  payload: { title: string; startAtIso: string; durationMinutes: number },
): Promise<OrbitSessionRecord> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/sessions`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not schedule Orbit Session.'));
  const data = (await res.json()) as { session: OrbitSessionRecord };
  return data.session;
}

export async function toggleOrbitSessionRsvp(
  universeId: string,
  sessionId: string,
): Promise<OrbitSessionRecord> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/sessions/${encodeURIComponent(sessionId)}/rsvp`,
    { method: 'POST', credentials: 'same-origin' },
  );
  if (!res.ok) throw new Error(await parseError(res, 'Could not update RSVP.'));
  const data = (await res.json()) as { session: OrbitSessionRecord };
  return data.session;
}

export async function deleteOrbitSession(universeId: string, sessionId: string): Promise<void> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/sessions/${encodeURIComponent(sessionId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  );
  if (!res.ok) throw new Error(await parseError(res, 'Could not cancel Orbit Session.'));
}

export async function logUniverseQuestMinutes(
  universeId: string,
  minutes: number,
): Promise<QuestSnapshot> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/quest/log`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minutes }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not log quest focus minutes.'));
  const data = (await res.json()) as { quest: QuestSnapshot };
  return data.quest;
}

export async function addUniverseShelfItem(
  universeId: string,
  payload: { kind: ShelfItemKind; title: string; body: string; url?: string },
): Promise<UniverseShelfItem> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/shelf`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not add item to Universe Shelf.'));
  const data = (await res.json()) as { item: UniverseShelfItem };
  return data.item;
}

export async function deleteUniverseShelfItem(universeId: string, itemId: string): Promise<void> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/shelf/${encodeURIComponent(itemId)}`,
    { method: 'DELETE', credentials: 'same-origin' },
  );
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove shelf item.'));
}

export async function fetchBinaryStars(): Promise<{
  pairs: BinaryStarView[];
  candidates: BinaryStarCandidate[];
}> {
  const res = await fetch('/api/binary-stars', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not load Binary Stars.'));
  const data = (await res.json()) as {
    pairs?: BinaryStarView[];
    candidates?: BinaryStarCandidate[];
  };
  return {
    pairs: Array.isArray(data.pairs) ? data.pairs : [],
    candidates: Array.isArray(data.candidates) ? data.candidates : [],
  };
}

export async function requestOrAcceptBinaryStar(targetLibraryId: string): Promise<void> {
  const res = await fetch('/api/binary-stars', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetLibraryId }),
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not update Binary Star pair.'));
}

export async function sendBinaryStarNudge(partnerId: string): Promise<void> {
  const res = await fetch(`/api/binary-stars/${encodeURIComponent(partnerId)}/nudge`, {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not send nudge.'));
}

export async function removeBinaryStar(partnerId: string): Promise<void> {
  const res = await fetch(`/api/binary-stars/${encodeURIComponent(partnerId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not remove Binary Star partner.'));
}

export async function fetchConstellationCup(): Promise<ConstellationCupSnapshot> {
  const res = await fetch('/api/constellation-cup', {
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseError(res, 'Could not load Constellation Cup.'));
  const data = (await res.json()) as { ok: true } & ConstellationCupSnapshot;
  return {
    unlocked: Boolean(data.unlocked),
    minUniverses: data.minUniverses,
    minActivePerUniverse: data.minActivePerUniverse,
    eligibleCount: data.eligibleCount,
    standings: Array.isArray(data.standings) ? data.standings : [],
  };
}
