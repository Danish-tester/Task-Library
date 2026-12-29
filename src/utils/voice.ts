export interface VoiceDescriptor {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

const FEMALE_VOICE_PATTERNS = [
  'female',
  'woman',
  'google uk english female',
  'google us english',
  'samantha',
  'victoria',
  'karen',
  'tessa',
  'moira',
  'fiona',
  'veena',
  'allison',
  'ava',
  'susan',
  'kate',
  'serena',
  'martha',
  'nicky',
  'shelley',
  'sandy',
  'kathy',
  'princess',
  'zira',
  'aria',
  'jenny',
  'hazel',
  'libby',
  'sonia',
  'natasha',
  'clara',
  'emma',
  'olivia',
  'amy',
  'joanna',
  'kendra',
  'kimberly',
  'salli',
  'ivy',
  'ruth',
  'kore',
  'aoede',
  'zephyr',
];

const MALE_VOICE_PATTERNS = [
  'male',
  'daniel',
  'david',
  'mark',
  'alex',
  'fred',
  'george',
  'ryan',
  'guy',
  'oliver',
  'arthur',
  'thomas',
  'eddy',
  'reed',
  'rocko',
  'grandpa',
  'aaron',
  'albert',
  'bruce',
  'junior',
  'ralph',
  'rishi',
  'microsoft',
];

export function scoreVoiceForFemaleEnglish(voice: VoiceDescriptor): number {
  const nameLower = voice.name.toLowerCase();
  const langLower = voice.lang.toLowerCase();

  let score = 0;

  if (langLower.startsWith('en')) {
    score += 100;
  } else {
    return -100;
  }

  const isExplicitFemale = FEMALE_VOICE_PATTERNS.some((pattern) =>
    nameLower.includes(pattern),
  );
  const isExplicitMale = MALE_VOICE_PATTERNS.some((pattern) => {
    if (pattern === 'male') {
      return /\bmale\b/.test(nameLower);
    }
    if (pattern === 'microsoft') {
      // Microsoft has both male (David/Mark) and female (Zira/Aria/Jenny) voices;
      // only penalize if not matched as female above.
      return false;
    }
    return new RegExp(`\\b${pattern}\\b`).test(nameLower);
  });

  if (isExplicitFemale) {
    score += 200;
  }
  if (isExplicitMale && !isExplicitFemale) {
    score -= 120;
  }
  if (nameLower.includes('natural') || nameLower.includes('neural')) {
    score += 30;
  }
  if (voice.localService) {
    score += 10;
  }

  return score;
}

export function selectFemaleEnglishVoice<T extends VoiceDescriptor>(
  voices: T[],
): { voice: T | null; isMatchedFemale: boolean } {
  if (!voices || voices.length === 0) {
    return { voice: null, isMatchedFemale: false };
  }

  let bestVoice: T | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const score = scoreVoiceForFemaleEnglish(voice);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  if (!bestVoice || bestScore < 0) {
    return { voice: null, isMatchedFemale: false };
  }

  return {
    voice: bestVoice,
    isMatchedFemale: bestScore >= 200,
  };
}
