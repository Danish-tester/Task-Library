export type UniverseVisibility = 'open' | 'sealed';
export type UniverseRole = 'keeper' | 'voyager';
export type UniverseMemberStatus = 'active' | 'pending';
export type UniverseTopic =
  | 'Exam Prep'
  | 'Morning Club'
  | 'Coding Sprint'
  | 'Fitness'
  | 'Reading'
  | 'General';

export const UNIVERSE_TOPICS: UniverseTopic[] = [
  'Exam Prep',
  'Morning Club',
  'Coding Sprint',
  'Fitness',
  'Reading',
  'General',
];

export interface UniverseStarterTemplate {
  id: string;
  label: string;
  topic: UniverseTopic;
  icon: string;
  description: string;
  rules: string;
  firstQuestTitle: string;
}

export const UNIVERSE_STARTER_TEMPLATES: UniverseStarterTemplate[] = [
  {
    id: 'exam-prep',
    label: 'Exam Prep',
    topic: 'Exam Prep',
    icon: 'book',
    description: 'Focused study blocks, past papers, and calm daily accountability.',
    rules: 'Share honest progress, help with questions kindly, zero spam.',
    firstQuestTitle: 'Complete 2 focused study blocks',
  },
  {
    id: 'morning-club',
    label: 'Morning Club',
    topic: 'Morning Club',
    icon: 'sunrise',
    description: 'Start the day early with a single deep-work session before distractions.',
    rules: 'Check in gently, respect every timezone, keep discussions concise.',
    firstQuestTitle: 'Finish 1 morning focus block before noon',
  },
  {
    id: 'coding-sprint',
    label: 'Coding Sprint',
    topic: 'Coding Sprint',
    icon: 'code',
    description: 'Daily shipping, problem solving, and steady technical progress.',
    rules: 'Share what you built or debugged today; constructive feedback only.',
    firstQuestTitle: 'Complete 45 minutes of coding focus',
  },
  {
    id: 'fitness',
    label: 'Fitness',
    topic: 'Fitness',
    icon: 'flame',
    description: 'Consistent movement, hydration, and realistic weekly training habits.',
    rules: 'Celebrate consistency over intensity; encourage rest days.',
    firstQuestTitle: 'Log 30 minutes of movement',
  },
  {
    id: 'reading',
    label: 'Reading',
    topic: 'Reading',
    icon: 'star',
    description: 'Quiet pages every day across nonfiction, literature, and study texts.',
    rules: 'Keep spoilers marked clearly and stay welcoming to slow readers.',
    firstQuestTitle: 'Read 20 focused pages today',
  },
];

export interface UniverseSummary {
  universeId: string;
  name: string;
  icon: string;
  topic: UniverseTopic;
  tags: string[];
  visibility: UniverseVisibility;
  description: string;
  rules: string;
  firstQuestTitle: string;
  keeperId: string;
  maxMembers: number;
  memberCount: number;
  activeTodayCount: number;
  level: number;
  createdAt: string;
  updatedAt: string;
  myRole: UniverseRole | null;
  myStatus: UniverseMemberStatus | null;
}

export interface UniverseInvite {
  code: string;
  universeId: string;
  createdBy: string;
  expiresAt: string;
  maxUses: number;
  usesCount: number;
  revoked: boolean;
  createdAt: string;
}

export interface UniverseDetail extends UniverseSummary {
  members: Array<{
    userId: string;
    displayName: string;
    role: UniverseRole;
    joinedAt: string;
  }>;
  pendingRequests?: Array<{
    userId: string;
    displayName: string;
    requestedAt: string;
  }>;
  invites?: UniverseInvite[];
}

async function parseResponse<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(payload.error || `Request failed (${res.status}).`);
  }
  return payload;
}

export async function discoverUniverses(params: {
  query?: string;
  topic?: string;
  visibility?: string;
  sort?: 'active' | 'new' | 'for_you';
  goal?: string;
}): Promise<UniverseSummary[]> {
  const sp = new URLSearchParams();
  if (params.query?.trim()) sp.set('q', params.query.trim());
  if (params.topic && params.topic !== 'All') sp.set('topic', params.topic);
  if (params.visibility && params.visibility !== 'all') sp.set('visibility', params.visibility);
  if (params.sort) sp.set('sort', params.sort);
  if (params.goal?.trim()) sp.set('goal', params.goal.trim());
  const res = await fetch(`/api/universes?${sp.toString()}`, { credentials: 'include' });
  const data = await parseResponse<{ universes: UniverseSummary[] }>(res);
  return data.universes ?? [];
}

export async function fetchMyUniverses(): Promise<{
  joined: UniverseSummary[];
  pending: UniverseSummary[];
}> {
  const res = await fetch('/api/universes/mine', { credentials: 'include' });
  if (res.status === 401) return { joined: [], pending: [] };
  const data = await parseResponse<{ joined: UniverseSummary[]; pending: UniverseSummary[] }>(res);
  return { joined: data.joined ?? [], pending: data.pending ?? [] };
}

export async function fetchUniverseDetail(universeId: string): Promise<UniverseDetail> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}`, {
    credentials: 'include',
  });
  const data = await parseResponse<{ universe: UniverseDetail }>(res);
  return data.universe;
}

export async function createUniverse(input: {
  name: string;
  icon: string;
  topic: UniverseTopic;
  tags: string[];
  visibility: UniverseVisibility;
  description: string;
  rules: string;
  firstQuestTitle: string;
}): Promise<UniverseDetail> {
  const res = await fetch('/api/universes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(input),
  });
  const data = await parseResponse<{ universe: UniverseDetail }>(res);
  return data.universe;
}

export async function joinUniverse(
  universeId: string,
  inviteCode?: string,
): Promise<{ status: UniverseMemberStatus; universe: UniverseSummary }> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(inviteCode ? { inviteCode } : {}),
  });
  return parseResponse<{ status: UniverseMemberStatus; universe: UniverseSummary }>(res);
}

export async function joinUniverseByCode(
  inviteCode: string,
): Promise<{ status: UniverseMemberStatus; universe: UniverseSummary }> {
  const res = await fetch('/api/universes/join-by-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ inviteCode }),
  });
  return parseResponse<{ status: UniverseMemberStatus; universe: UniverseSummary }>(res);
}

export async function leaveOrCancelUniverse(universeId: string): Promise<void> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/leave`, {
    method: 'DELETE',
    credentials: 'include',
  });
  await parseResponse<{ removed: boolean }>(res);
}

export async function decideUniverseRequest(
  universeId: string,
  memberId: string,
  decision: 'accept' | 'decline',
): Promise<UniverseDetail> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/requests/${encodeURIComponent(memberId)}/decision`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ decision }),
    },
  );
  const data = await parseResponse<{ universe: UniverseDetail }>(res);
  return data.universe;
}

export async function removeUniverseMember(
  universeId: string,
  memberId: string,
): Promise<UniverseDetail> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    },
  );
  const data = await parseResponse<{ universe: UniverseDetail }>(res);
  return data.universe;
}

export async function createUniverseInvite(
  universeId: string,
  expiresInDays = 7,
  maxUses = 10,
): Promise<UniverseInvite> {
  const res = await fetch(`/api/universes/${encodeURIComponent(universeId)}/invites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ expiresInDays, maxUses }),
  });
  const data = await parseResponse<{ invite: UniverseInvite }>(res);
  return data.invite;
}

export async function revokeUniverseInvite(universeId: string, code: string): Promise<void> {
  const res = await fetch(
    `/api/universes/${encodeURIComponent(universeId)}/invites/${encodeURIComponent(code)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    },
  );
  await parseResponse<{ revoked: boolean }>(res);
}
