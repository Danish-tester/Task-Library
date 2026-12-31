export interface MemberCardGalaxy {
  universeId: string;
  name: string;
  icon: string;
  role: 'keeper' | 'voyager';
}

export interface MemberCardPayload {
  libraryId: string;
  name: string;
  bio: string;
  mainGoal: string;
  avatarAccent: 'slate' | 'walnut' | 'emerald' | 'brass' | 'coral';
  saturnAvatar: 'classic' | 'astro' | 'scholar' | 'cozy';
  rank: number;
  xp: number;
  weeklyXp: number;
  allTimeXp: number;
  legacyLevel: number;
  legacyTitle: string;
  batchTitle: string;
  batchRoman: string;
  activeStreak: number;
  focusMinutes: number;
  tasksCompleted: number;
  followersCount: number;
  followingCount: number;
  joinedGalaxies: MemberCardGalaxy[];
  isSelf: boolean;
  isFollowing: boolean;
  followsYou: boolean;
  orbitShieldActive: boolean;
  binaryStarStatus: 'none' | 'pending_out' | 'pending_in' | 'active';
}

export async function fetchMemberCard(libraryId: string): Promise<MemberCardPayload> {
  const res = await fetch(`/api/members/${encodeURIComponent(libraryId)}/card`, {
    credentials: 'include',
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    card?: MemberCardPayload;
  };
  if (!res.ok || !data.card) {
    throw new Error(data.error || 'Could not load member card.');
  }
  return data.card;
}
