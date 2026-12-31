import type { DailyHistoryRecord, PinnedGoal, TaskItem } from '../types/assistant';

export const COSMIC_MOMENTS_STORAGE_KEY = 'task_library_cosmic_moments_v1';

export type CosmicGuideId =
  | 'shelves'
  | 'timetable'
  | 'universes'
  | 'focus'
  | 'orbiter'
  | 'saturn'
  | 'keepers'
  | 'books';

export type CosmicVisualPreset =
  | 'shelves'
  | 'timetable'
  | 'universes'
  | 'focus'
  | 'orbiter'
  | 'saturn'
  | 'star_ignition'
  | 'planet_forge'
  | 'eclipse_apogee';

export interface MilestonePlanet {
  id: string;
  order: number;
  name: string;
  label: string;
  requirement: string;
  category: 'streak' | 'tasks' | 'focus';
  threshold: number;
  currentValue: number;
  unlocked: boolean;
  progress: number; // 0..1
  orbitRadius: number;
  bodyRadius: number;
  orbitSpeed: number;
  orbitTilt: number;
  ringed?: boolean;
  hasMoon?: boolean;
  palette: {
    base: string;
    band: string;
    accent: string;
    metalness: number;
    roughness: number;
  };
}

export interface StellarStateSnapshot {
  completedToday: number;
  totalToday: number;
  luminosity: number; // 0..1
  luminosityPct: number; // 0..100
  activeStreak: number;
  lifetimeTasks: number;
  lifetimeFocusMinutes: number;
  unlockedCount: number;
  planets: MilestonePlanet[];
  nextPlanet: MilestonePlanet | null;
}

export interface CosmicMoment {
  id: string;
  kind: 'guide' | 'celebration';
  priority: number; // higher plays first when queued
  visualPreset: CosmicVisualPreset;
  eyebrow: string;
  title: string;
  motto: string;
  detail?: string;
  statLabel?: string;
  statValue?: string;
  highlights?: Array<{ label: string; value: string }>;
  guideId?: CosmicGuideId;
  planetId?: string;
  accentHex?: string;
  shareableText?: string;
  primaryLabel?: string;
  secondaryLabel?: string;
}

export interface CosmicMomentsMemory {
  version: 1;
  initialized: boolean;
  seenGuides: Record<string, boolean>;
  celebratedMilestones: Record<string, boolean>;
  unlockedPlanetIds: Record<string, boolean>;
  lastAllDoneDateIso: string | null;
  bestFocusSessionMinutes: number;
  guidesDisabled: boolean;
}

export const EMPTY_COSMIC_MEMORY: CosmicMomentsMemory = {
  version: 1,
  initialized: false,
  seenGuides: {},
  celebratedMilestones: {},
  unlockedPlanetIds: {},
  lastAllDoneDateIso: null,
  bestFocusSessionMinutes: 0,
  guidesDisabled: false,
};

export const COSMIC_GUIDE_CONTENT: Record<CosmicGuideId, Omit<CosmicMoment, 'id' | 'kind' | 'priority'>> = {
  shelves: {
    guideId: 'shelves',
    visualPreset: 'shelves',
    eyebrow: 'First Visit · Shelves',
    title: 'Your Daily Archive',
    motto: 'Every completed block sharpens your central star.',
    highlights: [
      { label: 'Focus', value: 'Keep active shelves crisp and collapsible.' },
      { label: 'Luminosity', value: 'Each checked task brightens today’s star core.' },
      { label: 'Momentum', value: 'Tap any row to edit timing or pin it to Timetable.' },
    ],
    primaryLabel: 'Enter Shelves',
  },
  timetable: {
    guideId: 'timetable',
    visualPreset: 'timetable',
    eyebrow: 'First Visit · Timetable',
    title: 'The Living Observatory',
    motto: 'Consistency builds orbit—watch planets lock in around your star.',
    highlights: [
      { label: 'Unified View', value: 'All today’s tasks and pinned goals appear together.' },
      { label: '8 Planets', value: 'Streaks, task totals, and focus hours forge permanent orbits.' },
      { label: 'Plan Books', value: 'Borrow schedules from peers and edit your personal copy freely.' },
    ],
    primaryLabel: 'Explore Observatory',
  },
  universes: {
    guideId: 'universes',
    visualPreset: 'universes',
    eyebrow: 'First Visit · Galaxies',
    title: 'Shared Orbits & Rivalry',
    motto: 'Compete beside people who pull your pace upward.',
    highlights: [
      { label: '48h Transmissions', value: 'Posts auto-clear after 48 hours to keep feeds clean.' },
      { label: '20 Keepers', value: 'Pin up to 20 permanent posts across all your Galaxies.' },
      { label: 'Member Cards', value: 'Tap any member ID to inspect streaks or open in Orbiter.' },
    ],
    primaryLabel: 'Enter Galaxies',
  },
  focus: {
    guideId: 'focus',
    visualPreset: 'focus',
    eyebrow: 'First Visit · Focus',
    title: 'Quiet Deep Work',
    motto: 'Uninterrupted hours build the densest gravity.',
    highlights: [
      { label: 'Silent Timer', value: 'Lock onto one active task with zero visual clutter.' },
      { label: 'Hour Milestones', value: 'Focus minutes count straight toward 25h and 50h planets.' },
      { label: '48h Proof', value: 'Share finished blocks straight to your Galaxy feed.' },
    ],
    primaryLabel: 'Begin Session',
  },
  orbiter: {
    guideId: 'orbiter',
    visualPreset: 'orbiter',
    eyebrow: 'First Visit · Orbiter',
    title: 'Quiet Rival Scouting',
    motto: 'Measure the gap precisely—then close it calmly.',
    highlights: [
      { label: 'Side-by-Side', value: 'Track score gaps, active streaks, and daily pace.' },
      { label: 'Direct Lock', value: 'Open any Member Card and jump straight into their readout.' },
      { label: 'Binary Star', value: 'Pair with one committed partner for shared accountability.' },
    ],
    primaryLabel: 'Open Scouting',
  },
  saturn: {
    guideId: 'saturn',
    visualPreset: 'saturn',
    eyebrow: 'First Visit · Saturn 🪐',
    title: 'Executive Briefing',
    motto: 'Grounded answers drawn from your real tasks, rivals, and schedule.',
    highlights: [
      { label: 'Context Aware', value: 'Reads your active shelves, streak, and rank snapshot.' },
      { label: 'Lean & Fast', value: 'Compact summaries keep replies sharp and responsive.' },
      { label: 'Voice Ready', value: 'Ask for your next move or a crisp daily debrief.' },
    ],
    primaryLabel: 'Consult Saturn',
  },
  keepers: {
    guideId: 'keepers',
    visualPreset: 'eclipse_apogee',
    eyebrow: 'Feature · Keepers',
    title: 'Permanent Archive',
    motto: 'Choose only the twenty moments worth keeping past 48 hours.',
    highlights: [
      { label: 'Strict Cap', value: '20 Keepers total per user across every Galaxy.' },
      { label: 'Author Only', value: 'Toggle Keep on your own posts to exempt them from expiry.' },
    ],
    primaryLabel: 'Got It',
  },
  books: {
    guideId: 'books',
    visualPreset: 'shelves',
    eyebrow: 'Feature · Plan Books',
    title: 'Borrowed Schedules',
    motto: 'Start from proven routines and tailor your own copy privately.',
    highlights: [
      { label: 'Personal Copy', value: 'Edits stay on your shelves without changing the original.' },
      { label: 'Author Control', value: 'Edit or remove any Book you publish anytime.' },
    ],
    primaryLabel: 'Got It',
  },
};

export const PLANET_BLUEPRINTS: Array<{
  id: string;
  order: number;
  name: string;
  label: string;
  requirement: string;
  category: 'streak' | 'tasks' | 'focus';
  threshold: number;
  orbitRadius: number;
  bodyRadius: number;
  orbitSpeed: number;
  orbitTilt: number;
  ringed?: boolean;
  hasMoon?: boolean;
  palette: MilestonePlanet['palette'];
}> = [
  {
    id: 'ignition-3d',
    order: 1,
    name: 'Mercury I',
    label: 'Ignition',
    requirement: '3-day streak',
    category: 'streak',
    threshold: 3,
    orbitRadius: 1.55,
    bodyRadius: 0.12,
    orbitSpeed: 0.42,
    orbitTilt: 0.08,
    palette: { base: '#C9C4BA', band: '#9A9387', accent: '#E8E3D8', metalness: 0.18, roughness: 0.82 },
  },
  {
    id: 'cadence-7d',
    order: 2,
    name: 'Vespera II',
    label: 'Cadence',
    requirement: '7-day streak',
    category: 'streak',
    threshold: 7,
    orbitRadius: 2.05,
    bodyRadius: 0.16,
    orbitSpeed: 0.31,
    orbitTilt: -0.06,
    palette: { base: '#D8C7A4', band: '#A9926A', accent: '#F2E9D5', metalness: 0.25, roughness: 0.72 },
  },
  {
    id: 'tasks-50',
    order: 3,
    name: 'Monolith III',
    label: 'Momentum',
    requirement: '50 completed tasks',
    category: 'tasks',
    threshold: 50,
    orbitRadius: 2.6,
    bodyRadius: 0.19,
    orbitSpeed: 0.24,
    orbitTilt: 0.05,
    hasMoon: true,
    palette: { base: '#BFC3C8', band: '#7D828A', accent: '#ECEAE3', metalness: 0.35, roughness: 0.62 },
  },
  {
    id: 'discipline-14d',
    order: 4,
    name: 'Aurelia IV',
    label: 'Discipline',
    requirement: '14-day streak',
    category: 'streak',
    threshold: 14,
    orbitRadius: 3.18,
    bodyRadius: 0.21,
    orbitSpeed: 0.19,
    orbitTilt: -0.09,
    palette: { base: '#D6B97A', band: '#9A7D43', accent: '#F5E7C3', metalness: 0.68, roughness: 0.36 },
  },
  {
    id: 'tasks-100',
    order: 5,
    name: 'Solstice V',
    label: 'Century',
    requirement: '100 completed tasks',
    category: 'tasks',
    threshold: 100,
    orbitRadius: 3.78,
    bodyRadius: 0.25,
    orbitSpeed: 0.15,
    orbitTilt: 0.04,
    hasMoon: true,
    palette: { base: '#EAE4D7', band: '#B5AA96', accent: '#FFFFFF', metalness: 0.15, roughness: 0.78 },
  },
  {
    id: 'focus-25h',
    order: 6,
    name: 'Meridian VI',
    label: 'Deep Work',
    requirement: '25 focus hours',
    category: 'focus',
    threshold: 1500,
    orbitRadius: 4.42,
    bodyRadius: 0.24,
    orbitSpeed: 0.12,
    orbitTilt: -0.05,
    palette: { base: '#98A0AA', band: '#5D646E', accent: '#D6B97A', metalness: 0.58, roughness: 0.42 },
  },
  {
    id: 'orbit-30d',
    order: 7,
    name: 'Chronos VII',
    label: 'Full Orbit',
    requirement: '30-day streak',
    category: 'streak',
    threshold: 30,
    orbitRadius: 5.05,
    bodyRadius: 0.27,
    orbitSpeed: 0.095,
    orbitTilt: 0.07,
    hasMoon: true,
    palette: { base: '#D2C09A', band: '#8C7448', accent: '#FAF3E1', metalness: 0.45, roughness: 0.5 },
  },
  {
    id: 'focus-50h',
    order: 8,
    name: 'Saturnus VIII',
    label: 'Mastery',
    requirement: '50 focus hours',
    category: 'focus',
    threshold: 3000,
    orbitRadius: 5.85,
    bodyRadius: 0.34,
    orbitSpeed: 0.072,
    orbitTilt: -0.11,
    ringed: true,
    hasMoon: true,
    palette: { base: '#DFC58A', band: '#9E7E41', accent: '#F8EED3', metalness: 0.62, roughness: 0.34 },
  },
];

export function computeStellarSnapshot(params: {
  tasks: TaskItem[];
  pinnedGoals: PinnedGoal[];
  history: DailyHistoryRecord[];
  todayFocusMinutes: number;
  activeStreak: number;
}): StellarStateSnapshot {
  const { tasks, pinnedGoals, history, todayFocusMinutes, activeStreak } = params;

  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safePinned = Array.isArray(pinnedGoals) ? pinnedGoals : [];
  const safeHistory = Array.isArray(history) ? history : [];

  const completedToday = safeTasks.filter((t) => t?.completed).length;
  const totalToday = Math.max(safeTasks.length, safePinned.length > 0 ? safeTasks.length : 0);
  const luminosity = totalToday === 0 ? 0.08 : Math.min(1, Math.max(0.08, completedToday / totalToday));
  const luminosityPct = totalToday === 0 ? 0 : Math.round((completedToday / totalToday) * 100);

  const lifetimeTasks =
    completedToday + safeHistory.reduce((sum, h) => sum + Math.max(0, h?.completedTasks || 0), 0);
  const lifetimeFocusMinutes =
    Math.max(0, Number.isFinite(todayFocusMinutes) ? todayFocusMinutes : 0) +
    safeHistory.reduce((sum, h) => sum + Math.max(0, h?.focusMinutes || 0), 0);

  const planets: MilestonePlanet[] = PLANET_BLUEPRINTS.map((bp) => {
    const currentValue =
      bp.category === 'streak'
        ? activeStreak
        : bp.category === 'tasks'
          ? lifetimeTasks
          : lifetimeFocusMinutes;
    const progress = Math.min(1, Math.max(0, currentValue / bp.threshold));
    return {
      ...bp,
      currentValue,
      unlocked: currentValue >= bp.threshold,
      progress,
    };
  });

  const unlockedCount = planets.filter((p) => p.unlocked).length;
  const nextPlanet = planets.find((p) => !p.unlocked) ?? null;

  return {
    completedToday,
    totalToday,
    luminosity,
    luminosityPct,
    activeStreak,
    lifetimeTasks,
    lifetimeFocusMinutes,
    unlockedCount,
    planets,
    nextPlanet,
  };
}

export function loadCosmicMemory(): CosmicMomentsMemory {
  if (typeof window === 'undefined') return { ...EMPTY_COSMIC_MEMORY };
  try {
    const raw = window.localStorage.getItem(COSMIC_MOMENTS_STORAGE_KEY);
    if (!raw) return { ...EMPTY_COSMIC_MEMORY };
    const parsed = JSON.parse(raw) as Partial<CosmicMomentsMemory>;
    if (!parsed || typeof parsed !== 'object') return { ...EMPTY_COSMIC_MEMORY };
    return {
      version: 1,
      initialized: Boolean(parsed.initialized),
      seenGuides: parsed.seenGuides && typeof parsed.seenGuides === 'object' ? parsed.seenGuides : {},
      celebratedMilestones:
        parsed.celebratedMilestones && typeof parsed.celebratedMilestones === 'object'
          ? parsed.celebratedMilestones
          : {},
      unlockedPlanetIds:
        parsed.unlockedPlanetIds && typeof parsed.unlockedPlanetIds === 'object'
          ? parsed.unlockedPlanetIds
          : {},
      lastAllDoneDateIso:
        typeof parsed.lastAllDoneDateIso === 'string' ? parsed.lastAllDoneDateIso : null,
      bestFocusSessionMinutes:
        typeof parsed.bestFocusSessionMinutes === 'number' && Number.isFinite(parsed.bestFocusSessionMinutes)
          ? parsed.bestFocusSessionMinutes
          : 0,
      guidesDisabled: Boolean(parsed.guidesDisabled),
    };
  } catch {
    return { ...EMPTY_COSMIC_MEMORY };
  }
}

export function saveCosmicMemory(memory: CosmicMomentsMemory): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COSMIC_MOMENTS_STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Ignore storage quota failures cleanly
  }
}

export function createGuideMoment(guideId: CosmicGuideId): CosmicMoment {
  const meta = COSMIC_GUIDE_CONTENT[guideId];
  return {
    id: `guide:${guideId}`,
    kind: 'guide',
    priority: 10,
    ...meta,
  };
}

export function createPlanetMoment(planet: MilestonePlanet): CosmicMoment {
  return {
    id: `planet:${planet.id}`,
    kind: 'celebration',
    priority: 100,
    visualPreset: planet.ringed ? 'saturn' : 'planet_forge',
    eyebrow: `Orbit ${planet.order} of 8 Unlocked`,
    title: `${planet.name} — ${planet.label}`,
    motto: `Earned through ${planet.requirement}. It now orbits your star permanently.`,
    statLabel: planet.category === 'focus' ? 'Total Focus' : planet.category === 'streak' ? 'Current Streak' : 'Tasks Completed',
    statValue:
      planet.category === 'focus'
        ? `${Math.floor(planet.currentValue / 60)}h`
        : String(planet.currentValue),
    planetId: planet.id,
    accentHex: planet.palette.accent,
    shareableText: `Unlocked ${planet.name} (${planet.label}) in Task Library — ${planet.requirement}.`,
    primaryLabel: 'Admire & Continue',
  };
}

export function createApogeeMoment(params: {
  dateIso: string;
  completedCount: number;
  streak: number;
}): CosmicMoment {
  return {
    id: `apogee:${params.dateIso}`,
    kind: 'celebration',
    priority: 85,
    visualPreset: 'eclipse_apogee',
    eyebrow: 'Daily Apogee · 100%',
    title: 'Full Star Luminosity',
    motto: 'Every block planned for today is complete. Rest with clarity.',
    statLabel: 'Completed Today',
    statValue: `${params.completedCount}/${params.completedCount}`,
    highlights: [
      { label: 'Active Streak', value: `${Math.max(1, params.streak)} days` },
      { label: 'Status', value: 'Core at full brightness' },
    ],
    shareableText: `Hit 100% luminosity today (${params.completedCount} tasks completed, ${Math.max(1, params.streak)}d streak).`,
    primaryLabel: 'Complete Day',
  };
}

export function createFocusMoment(params: {
  minutes: number;
  todayFocusMinutes: number;
  isPersonalBest: boolean;
}): CosmicMoment {
  return {
    id: `focus:${Date.now()}`,
    kind: 'celebration',
    priority: params.isPersonalBest ? 75 : 55,
    visualPreset: params.isPersonalBest ? 'star_ignition' : 'focus',
    eyebrow: params.isPersonalBest ? 'Personal Record · Focus' : 'Deep Work Complete',
    title: `${params.minutes} Minutes Sealed`,
    motto: params.isPersonalBest
      ? 'A new single-session benchmark for your observatory.'
      : 'Quiet effort compounds faster than noise.',
    statLabel: 'Today’s Focus',
    statValue: `${params.todayFocusMinutes}m`,
    shareableText: `Sealed a ${params.minutes}m uninterrupted focus block (${params.todayFocusMinutes}m today).`,
    primaryLabel: 'Return to Library',
  };
}

export function createKeeperMoment(params: { count: number; limit: number }): CosmicMoment {
  const isFull = params.count >= params.limit;
  return {
    id: isFull ? 'milestone:keepers-full' : 'milestone:first-keeper',
    kind: 'celebration',
    priority: 65,
    visualPreset: isFull ? 'eclipse_apogee' : 'saturn',
    eyebrow: isFull ? 'Archive Full · 20/20' : 'First Keeper Saved',
    title: isFull ? 'Twenty Permanent Stars' : 'Saved Beyond 48 Hours',
    motto: isFull
      ? 'Your personal archive is full. Unkeep one to make room for a sharper milestone.'
      : 'This transmission is now exempt from the 48-hour horizon.',
    statLabel: 'Keepers Used',
    statValue: `${params.count}/${params.limit}`,
    primaryLabel: 'Continue',
  };
}

export function createFirstTaskMoment(title: string): CosmicMoment {
  return {
    id: 'milestone:first-task',
    kind: 'celebration',
    priority: 45,
    visualPreset: 'star_ignition',
    eyebrow: 'First Spark',
    title: 'Your Star Is Lit',
    motto: `"${title}" marked complete. Every daily step keeps your system bright.`,
    statLabel: 'First Milestone',
    statValue: '1 Task',
    primaryLabel: 'Keep Momentum',
  };
}

export function createFirstGalaxyMoment(galaxyName: string): CosmicMoment {
  return {
    id: 'milestone:first-galaxy',
    kind: 'celebration',
    priority: 50,
    visualPreset: 'universes',
    eyebrow: 'Orbit Joined',
    title: galaxyName,
    motto: 'Shared accountability multiplies consistency. Show up quietly and keep your pace.',
    primaryLabel: 'Enter Galaxy',
  };
}

/**
 * Pure helper to seed existing user state without spamming modals on initial upgrade.
 */
export function seedMemoryFromSnapshot(
  memory: CosmicMomentsMemory,
  snapshot: StellarStateSnapshot,
  activeDateIso: string,
): CosmicMomentsMemory {
  if (memory.initialized) return memory;
  const nextUnlocked: Record<string, boolean> = { ...memory.unlockedPlanetIds };
  const nextMilestones: Record<string, boolean> = { ...memory.celebratedMilestones };

  for (const p of snapshot.planets) {
    if (p.unlocked) {
      nextUnlocked[p.id] = true;
      nextMilestones[`planet:${p.id}`] = true;
    }
  }
  if (snapshot.lifetimeTasks > 0) {
    nextMilestones['milestone:first-task'] = true;
  }
  const allDoneToday = snapshot.totalToday > 0 && snapshot.completedToday >= snapshot.totalToday;
  return {
    ...memory,
    initialized: true,
    unlockedPlanetIds: nextUnlocked,
    celebratedMilestones: nextMilestones,
    lastAllDoneDateIso: allDoneToday ? activeDateIso : memory.lastAllDoneDateIso,
  };
}

export function detectNewPlanetUnlocks(
  memory: CosmicMomentsMemory,
  snapshot: StellarStateSnapshot,
): MilestonePlanet[] {
  return snapshot.planets.filter((p) => p.unlocked && !memory.unlockedPlanetIds[p.id]);
}

export function sortMomentQueue(queue: CosmicMoment[]): CosmicMoment[] {
  return [...queue].sort((a, b) => b.priority - a.priority);
}

export function formatFocusHoursCompact(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}
