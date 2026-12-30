import type { DailyHistoryRecord } from '../types/assistant';
import type { ArchivedSeason, BatchId } from './leaderboard';

export interface SeasonAtlasSummary {
  archivedCount: number;
  currentSeasonNumber: number;
  totalChampionsRecorded: number;
  myPodiums: Array<{
    seasonNumber: number;
    seasonLabel: string;
    rank: number;
    xp: number;
    batchTitle: string;
  }>;
  uniqueChampionNames: string[];
}

export interface CeremonyNotice {
  key: string;
  kind: 'new_season' | 'tier_up';
  title: string;
  detail: string;
}

export interface StarMapNode {
  dateIso: string;
  label: string;
  x: number; // 0..100 SVG viewBox percent
  y: number; // 0..100 SVG viewBox percent
  completedTasks: number;
  focusMinutes: number;
  intensity: number; // 0..1
  unlocked: boolean;
}

export interface ChapterCardSnapshot {
  name: string;
  libraryId?: string;
  seasonLabel: string;
  batchTitle: string;
  seasonXp: number;
  legacyLevel: number;
  activeStreak: number;
  focusMinutes: number;
  tasksCompleted: number;
  generatedDateIso: string;
}

const TIER_RANK_ORDER: Record<BatchId, number> = {
  learner: 0,
  batch_7: 1,
  batch_6: 2,
  batch_5: 3,
  batch_4: 4,
  batch_3: 5,
  batch_2: 6,
  batch_1: 7,
};

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSeasonAtlas(
  pastSeasons: readonly ArchivedSeason[],
  currentSeasonNumber: number,
  myLibraryId?: string | null,
): SeasonAtlasSummary {
  const uniqueNames = new Set<string>();
  const myPodiums: SeasonAtlasSummary['myPodiums'] = [];
  let totalChampionsRecorded = 0;

  for (const season of pastSeasons) {
    for (const champ of season.champions) {
      totalChampionsRecorded += 1;
      uniqueNames.add(champ.name);
      if (myLibraryId && champ.libraryId === myLibraryId && champ.rank <= 3) {
        myPodiums.push({
          seasonNumber: season.number,
          seasonLabel: season.label,
          rank: champ.rank,
          xp: champ.xp,
          batchTitle: champ.batchTitle,
        });
      }
    }
  }

  return {
    archivedCount: pastSeasons.length,
    currentSeasonNumber,
    totalChampionsRecorded,
    myPodiums,
    uniqueChampionNames: Array.from(uniqueNames),
  };
}

export function getCeremonyNotice(params: {
  seasonNumber: number;
  seasonLabel: string;
  tierId: BatchId;
  tierTitle: string;
  lastSeenSeason: number | null;
  lastSeenTier: BatchId | null;
}): CeremonyNotice | null {
  if (params.lastSeenSeason !== null && params.seasonNumber > params.lastSeenSeason) {
    return {
      key: `season:${params.seasonNumber}`,
      kind: 'new_season',
      title: `New Season Begun — ${params.seasonLabel}`,
      detail: 'Past podiums are sealed in the Hall of Constellations. Your Legacy Level carries forward.',
    };
  }
  if (
    params.lastSeenTier !== null &&
    TIER_RANK_ORDER[params.tierId] > TIER_RANK_ORDER[params.lastSeenTier]
  ) {
    return {
      key: `tier:${params.seasonNumber}:${params.tierId}`,
      kind: 'tier_up',
      title: `Ascended to ${params.tierTitle}`,
      detail: `Your verified Season ${params.seasonNumber} XP unlocked the ${params.tierTitle} tier.`,
    };
  }
  return null;
}

function isoDateDaysAgo(daysAgo: number, now = new Date()): string {
  const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo));
  return dt.toISOString().slice(0, 10);
}

/** Projects the last 28 real days into a calm spiral-arc SVG constellation. */
export function buildStarMapNodes(params: {
  history: readonly DailyHistoryRecord[];
  todayDateIso: string;
  todayCompletedTasks: number;
  todayFocusMinutes: number;
  now?: Date;
}): StarMapNode[] {
  const byDate = new Map<string, { tasks: number; focus: number }>();
  for (const h of params.history) {
    byDate.set(h.dateIso, {
      tasks: Math.max(0, h.completedTasks ?? 0),
      focus: Math.max(0, h.focusMinutes ?? 0),
    });
  }
  byDate.set(params.todayDateIso, {
    tasks: Math.max(0, params.todayCompletedTasks),
    focus: Math.max(0, params.todayFocusMinutes),
  });

  const days = 28;
  const nodes: StarMapNode[] = [];
  for (let idx = 0; idx < days; idx++) {
    const daysAgo = days - 1 - idx;
    const dateIso = isoDateDaysAgo(daysAgo, params.now);
    const stat = byDate.get(dateIso) ?? { tasks: 0, focus: 0 };
    const col = idx % 7;
    const row = Math.floor(idx / 7);
    // Gentle organic vertical offset per node so it reads like a constellation map, not a rigid table
    const wobbleX = ((idx * 17) % 5) - 2;
    const wobbleY = ((idx * 13) % 7) - 3;
    const x = 10 + col * 13.3 + wobbleX;
    const y = 16 + row * 22 + wobbleY;
    const rawScore = stat.tasks * 18 + stat.focus;
    const unlocked = rawScore > 0;
    const intensity = unlocked ? Math.min(1, 0.35 + rawScore / 150) : 0;
    const label = new Date(`${dateIso}T12:00:00Z`).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
    nodes.push({
      dateIso,
      label,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      completedTasks: stat.tasks,
      focusMinutes: stat.focus,
      intensity: Math.round(intensity * 100) / 100,
      unlocked,
    });
  }
  return nodes;
}

export function buildChapterCardSvg(snap: ChapterCardSnapshot): string {
  const safeName = escapeXml(snap.name.slice(0, 32) || 'Voyager');
  const safeId = escapeXml(snap.libraryId ? `ID: ${snap.libraryId}` : 'Task Library Explorer');
  const safeSeason = escapeXml(snap.seasonLabel.slice(0, 36));
  const safeTier = escapeXml(snap.batchTitle.slice(0, 24));
  const safeDate = escapeXml(snap.generatedDateIso);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="800" height="440" viewBox="0 0 800 440">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#11161F"/>
      <stop offset="55%" stop-color="#182230"/>
      <stop offset="100%" stop-color="#0E121A"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#F5CE6B"/>
      <stop offset="100%" stop-color="#D9B568"/>
    </linearGradient>
  </defs>
  <rect width="800" height="440" rx="28" fill="url(#bg)"/>
  <rect x="20" y="20" width="760" height="400" rx="20" fill="none" stroke="#D9B568" stroke-opacity="0.35" stroke-width="1.5"/>
  <circle cx="690" cy="110" r="64" fill="#D9B568" fill-opacity="0.08"/>
  <ellipse cx="690" cy="110" rx="92" ry="20" transform="rotate(-14 690 110)" fill="none" stroke="#F5CE6B" stroke-opacity="0.45" stroke-width="2"/>
  <text x="56" y="76" fill="#D9B568" font-family="system-ui, sans-serif" font-size="13" font-weight="700" letter-spacing="2">TASK LIBRARY · CHAPTER CARD</text>
  <text x="56" y="132" fill="#F4ECE0" font-family="Georgia, serif" font-size="42" font-weight="700">${safeName}</text>
  <text x="56" y="164" fill="#B0A28E" font-family="monospace" font-size="14">${safeId} · ${safeSeason}</text>
  <rect x="56" y="192" width="180" height="36" rx="10" fill="url(#gold)"/>
  <text x="146" y="216" text-anchor="middle" fill="#17110A" font-family="system-ui, sans-serif" font-size="14" font-weight="700">${safeTier} · Lv ${Math.max(1, Math.floor(snap.legacyLevel))}</text>
  <line x1="56" y1="262" x2="744" y2="262" stroke="#FFFFFF" stroke-opacity="0.12"/>
  <text x="56" y="302" fill="#9A8F82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5">SEASON XP</text>
  <text x="56" y="340" fill="#FFE7A3" font-family="monospace" font-size="34" font-weight="700">${Math.max(0, Math.floor(snap.seasonXp)).toLocaleString('en-US')}</text>
  <text x="240" y="302" fill="#9A8F82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5">STREAK</text>
  <text x="240" y="340" fill="#FFBE9F" font-family="monospace" font-size="34" font-weight="700">${Math.max(0, Math.floor(snap.activeStreak))}d</text>
  <text x="410" y="302" fill="#9A8F82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5">FOCUS</text>
  <text x="410" y="340" fill="#9ED3FF" font-family="monospace" font-size="34" font-weight="700">${Math.max(0, Math.floor(snap.focusMinutes))}m</text>
  <text x="580" y="302" fill="#9A8F82" font-family="system-ui, sans-serif" font-size="12" letter-spacing="1.5">TASKS</text>
  <text x="580" y="340" fill="#7CE0A6" font-family="monospace" font-size="34" font-weight="700">${Math.max(0, Math.floor(snap.tasksCompleted))}</text>
  <text x="56" y="394" fill="#8C8070" font-family="monospace" font-size="12">Snapshot recorded ${safeDate}</text>
</svg>`;
}

export function isCapsuleUnlocked(unlockDateIso: string, now = new Date()): boolean {
  const todayUtc = now.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(unlockDateIso) && unlockDateIso <= todayUtc;
}
