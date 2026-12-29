export type SaturnAvatarVariant = 'classic' | 'astro' | 'scholar' | 'cozy';

export type SaturnMood =
  | 'calm'
  | 'happy'
  | 'excited'
  | 'curious'
  | 'shy'
  | 'playful'
  | 'proud'
  | 'sleepy'
  | 'pouty'
  | 'dizzy'
  | 'focused'
  | 'startled';

export type SaturnReaction =
  | 'none'
  | 'yawn'
  | 'tap'
  | 'stroke'
  | 'taskDone'
  | 'allDone'
  | 'focus'
  | 'peek'
  | 'nightcap'
  | 'nap'
  | 'wake'
  | 'flip'
  | 'dizzy'
  | 'play'
  | 'treat'
  | 'wave'
  | 'pout'
  | 'startled';

export type AmbientSoundId = 'off' | 'rain' | 'fireplace' | 'night' | 'library' | 'orbit';

export interface SaturnAvatarMeta {
  id: SaturnAvatarVariant;
  name: string;
  tagline: string;
  swatchPrimary: string;
  swatchAccent: string;
}

export interface SaturnMoodMeta {
  id: SaturnMood;
  label: string;
  badgeTone: string;
  buddyLine: string;
  mentorLine: string;
}

export interface AmbientSoundMeta {
  id: AmbientSoundId;
  label: string;
  hint: string;
}

export const SATURN_AVATARS: SaturnAvatarMeta[] = [
  {
    id: 'classic',
    name: 'Brass',
    tagline: 'Honey gold & emerald moon',
    swatchPrimary: '#E8B85B',
    swatchAccent: '#4FA975',
  },
  {
    id: 'astro',
    name: 'Astro',
    tagline: 'Sky goggles & icy rings',
    swatchPrimary: '#4D7EA8',
    swatchAccent: '#7BDFF2',
  },
  {
    id: 'scholar',
    name: 'Scholar',
    tagline: 'Round glasses & sage bands',
    swatchPrimary: '#5D8A66',
    swatchAccent: '#E8C677',
  },
  {
    id: 'cozy',
    name: 'Cozy',
    tagline: 'Knit scarf & rose clouds',
    swatchPrimary: '#D98C6C',
    swatchAccent: '#F6E4C8',
  },
];

export const AMBIENT_SOUNDS: AmbientSoundMeta[] = [
  { id: 'off', label: 'Off', hint: 'Silence' },
  { id: 'rain', label: 'Rain', hint: 'Window drizzle' },
  { id: 'fireplace', label: 'Hearth', hint: 'Crackling fire' },
  { id: 'night', label: 'Night', hint: 'Soft crickets' },
  { id: 'library', label: 'Study', hint: 'Clock & pages' },
  { id: 'orbit', label: 'Orbit', hint: 'Cosmic hum' },
];

export const SATURN_MOODS: Record<SaturnMood, SaturnMoodMeta> = {
  calm: {
    id: 'calm',
    label: 'Calm',
    badgeTone: 'text-[#1D4A2E] dark:text-[#86D4A5]',
    buddyLine: 'Floating steady beside your shelves.',
    mentorLine: 'Clear sky. Ready for the next block.',
  },
  happy: {
    id: 'happy',
    label: 'Happy',
    badgeTone: 'text-[#1B5B35] dark:text-[#7CE0A2]',
    buddyLine: 'Ooh, I love spending time with you!',
    mentorLine: 'Good momentum today. Keep going.',
  },
  excited: {
    id: 'excited',
    label: 'Excited',
    badgeTone: 'text-[#9B6316] dark:text-[#F6CD76]',
    buddyLine: 'Rings at max sparkle! You crushed it!',
    mentorLine: 'Strong finish. Take a moment to enjoy it.',
  },
  curious: {
    id: 'curious',
    label: 'Curious',
    badgeTone: 'text-[#215978] dark:text-[#88CBEB]',
    buddyLine: 'Ooh, what are we tackling next?',
    mentorLine: 'Watching your next move carefully.',
  },
  shy: {
    id: 'shy',
    label: 'Blushing',
    badgeTone: 'text-[#A2403F] dark:text-[#F2A6A2]',
    buddyLine: 'Hehe… okay, one more gentle pet!',
    mentorLine: 'Appreciated. Let us stay grounded.',
  },
  playful: {
    id: 'playful',
    label: 'Playful',
    badgeTone: 'text-[#8C5B12] dark:text-[#F2CA74]',
    buddyLine: 'Whoosh! Catch my moon if you can!',
    mentorLine: 'Light energy keeps focus fresh.',
  },
  proud: {
    id: 'proud',
    label: 'Proud',
    badgeTone: 'text-[#195331] dark:text-[#7CE2A6]',
    buddyLine: 'Look at that streak shining!',
    mentorLine: 'Consistent work compounds quietly.',
  },
  sleepy: {
    id: 'sleepy',
    label: 'Sleepy',
    badgeTone: 'text-[#4B5878] dark:text-[#AEC0EB]',
    buddyLine: 'Yawn… cozy lantern hours now.',
    mentorLine: 'Rest protects tomorrow’s clarity.',
  },
  pouty: {
    id: 'pouty',
    label: 'Pouty',
    badgeTone: 'text-[#8E4332] dark:text-[#EEA08E]',
    buddyLine: 'Hmph! Too many boops… give me a treat?',
    mentorLine: 'Easy now. A gentle tap works better.',
  },
  dizzy: {
    id: 'dizzy',
    label: 'Dizzy',
    badgeTone: 'text-[#6A4C8A] dark:text-[#CCB0EC]',
    buddyLine: 'Whoa… my rings are spinning sideways!',
    mentorLine: 'Hold still a second—re-centering orbit.',
  },
  focused: {
    id: 'focused',
    label: 'Focused',
    badgeTone: 'text-[#1A4D38] dark:text-[#7DD4B0]',
    buddyLine: 'Headphones on. Quiet orbit active.',
    mentorLine: 'Deep work window. I will keep watch.',
  },
  startled: {
    id: 'startled',
    label: 'Surprised',
    badgeTone: 'text-[#9A5218] dark:text-[#F7BE7C]',
    buddyLine: 'Eep! You popped out of nowhere!',
    mentorLine: 'Caught me mid-orbit. What is the plan?',
  },
};

export function sanitizeSaturnAvatar(raw: unknown): SaturnAvatarVariant {
  if (raw === 'classic' || raw === 'astro' || raw === 'scholar' || raw === 'cozy') {
    return raw;
  }
  return 'classic';
}

export function sanitizeAmbientSoundId(raw: unknown): AmbientSoundId {
  if (
    raw === 'off' ||
    raw === 'rain' ||
    raw === 'fireplace' ||
    raw === 'night' ||
    raw === 'library' ||
    raw === 'orbit'
  ) {
    return raw;
  }
  return 'off';
}

export function sanitizeAmbientVolume(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0.35;
  return Math.max(0, Math.min(1, Number(raw.toFixed(2))));
}

export interface DeriveSaturnMoodInput {
  totalTasks: number;
  completedTasks: number;
  activeStreak: number;
  overdueCount: number;
  hour: number;
  isFocusRunning: boolean;
  isLateNightDarkOak: boolean;
  isChatting?: boolean;
  isSpeaking?: boolean;
  activeReaction?: SaturnReaction;
}

export function deriveSaturnMood(input: DeriveSaturnMoodInput): SaturnMood {
  const {
    totalTasks,
    completedTasks,
    activeStreak,
    overdueCount,
    hour,
    isFocusRunning,
    isLateNightDarkOak,
    isChatting = false,
    isSpeaking = false,
    activeReaction = 'none',
  } = input;

  // Immediate interactive reactions take top priority
  if (activeReaction === 'dizzy') return 'dizzy';
  if (activeReaction === 'pout') return 'pouty';
  if (activeReaction === 'startled') return 'startled';
  if (activeReaction === 'stroke') return 'shy';
  if (activeReaction === 'play' || activeReaction === 'flip') return 'playful';
  if (activeReaction === 'treat' || activeReaction === 'tap' || activeReaction === 'wave') {
    return 'happy';
  }
  if (activeReaction === 'allDone') return 'excited';
  if (activeReaction === 'taskDone') return 'proud';
  if (activeReaction === 'yawn' || activeReaction === 'nap' || activeReaction === 'nightcap') {
    return 'sleepy';
  }
  if (activeReaction === 'wake') return 'curious';
  if (activeReaction === 'focus' || isFocusRunning) return 'focused';

  if (isChatting || isSpeaking) return 'curious';
  if (isLateNightDarkOak || hour >= 23 || hour < 5) return 'sleepy';

  const ratio = totalTasks > 0 ? completedTasks / totalTasks : 0;
  if (totalTasks > 0 && completedTasks >= totalTasks) return 'excited';
  if (activeStreak >= 5 && ratio >= 0.5) return 'proud';
  if (ratio >= 0.6) return 'happy';
  if (overdueCount >= 3 && completedTasks === 0) return 'curious';
  if (hour >= 21) return 'sleepy';

  return 'calm';
}

export interface TapResolution {
  reaction: SaturnReaction;
  nextMood: SaturnMood;
  nextCount: number;
  resetWindow: boolean;
  durationMs: number;
}

export function resolveTapReaction(
  tapsInWindow: number,
  elapsedSinceLastMs: number,
  wasDizzyOrPouty: boolean = false,
): TapResolution {
  const withinWindow = elapsedSinceLastMs >= 0 && elapsedSinceLastMs <= 1850;
  const count = withinWindow ? tapsInWindow + 1 : 1;

  if (count >= 6 || (wasDizzyOrPouty && count >= 3)) {
    return {
      reaction: 'pout',
      nextMood: 'pouty',
      nextCount: count,
      resetWindow: false,
      durationMs: 2400,
    };
  }
  if (count >= 4) {
    return {
      reaction: 'dizzy',
      nextMood: 'dizzy',
      nextCount: count,
      resetWindow: false,
      durationMs: 2100,
    };
  }
  if (count === 2) {
    return {
      reaction: 'flip',
      nextMood: 'playful',
      nextCount: count,
      resetWindow: false,
      durationMs: 920,
    };
  }
  return {
    reaction: 'tap',
    nextMood: 'happy',
    nextCount: count,
    resetWindow: !withinWindow,
    durationMs: 1050,
  };
}

export function getMoodLabelAndLine(
  mood: SaturnMood,
  style: 'buddy' | 'mentor' = 'buddy',
): { label: string; line: string; badgeTone: string } {
  const meta = SATURN_MOODS[mood] ?? SATURN_MOODS.calm;
  return {
    label: meta.label,
    line: style === 'mentor' ? meta.mentorLine : meta.buddyLine,
    badgeTone: meta.badgeTone,
  };
}

export function reactionToDurationMs(reaction: SaturnReaction): number {
  switch (reaction) {
    case 'pout':
      return 3200;
    case 'dizzy':
      return 2800;
    case 'allDone':
      return 2600;
    case 'treat':
      return 2600;
    case 'play':
      return 2400;
    case 'stroke':
      return 2200;
    case 'wave':
      return 2100;
    case 'yawn':
      return 1600;
    case 'flip':
      return 1350;
    case 'taskDone':
      return 1600;
    case 'startled':
      return 1250;
    case 'tap':
      return 1350;
    case 'wake':
      return 900;
    default:
      return 0;
  }
}
