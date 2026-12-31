import type { SoundPackId } from '../types/assistant';

export interface SoundPackMeta {
  id: SoundPackId;
  label: string;
  description: string;
}

export const SOUND_PACKS: SoundPackMeta[] = [
  { id: 'wood', label: 'Wood', description: 'Warm marimba & latch tones' },
  { id: 'soft', label: 'Soft', description: 'Gentle low-pass chimes' },
  { id: 'crisp', label: 'Crisp', description: 'Bright clean bell ticks' },
  { id: 'retro', label: 'Retro', description: 'Playful 8-bit bleeps' },
];

export function isValidSoundPack(value: unknown): value is SoundPackId {
  return value === 'wood' || value === 'soft' || value === 'crisp' || value === 'retro';
}

let sharedAudioCtx: AudioContext | null = null;
let sharedNoiseBuffer: AudioBuffer | null = null;
let isMusicPlayingForDucking = false;
let activeSoundPack: SoundPackId = 'wood';
let audioUnlocked = false;

export function setSfxPack(pack: SoundPackId): void {
  activeSoundPack = isValidSoundPack(pack) ? pack : 'wood';
}

export function getSfxPack(): SoundPackId {
  return activeSoundPack;
}

function isPageHidden(): boolean {
  return typeof document !== 'undefined' && document.hidden;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || isPageHidden()) {
    return null;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio on the first user gesture so SFX fire reliably on mobile Android.
 */
export function unlockSfxAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx) {
      audioUnlocked = true;
    }
  } catch {
    // Ignore audio initialization failures
  }
}

/**
 * Ducks UI sound effects while background royalty-free music is actively playing.
 */
export function setSfxMusicPlaying(playing: boolean): void {
  isMusicPlayingForDucking = playing;
}

function getDuckMultiplier(): number {
  return isMusicPlayingForDucking ? 0.35 : 1;
}

interface ToneOptions {
  frequency: number;
  endFrequency?: number;
  durationSec: number;
  peakVolume: number;
  delaySec?: number;
  type?: OscillatorType;
  filterCutoffHz?: number;
}

function playTone(opts: ToneOptions): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + (opts.delaySec ?? 0);
  const end = start + opts.durationSec;
  const attack = Math.min(0.012, opts.durationSec * 0.22);
  const volume = Math.max(0.002, opts.peakVolume * getDuckMultiplier());

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type ?? 'sine';
  osc.frequency.setValueAtTime(opts.frequency, start);
  if (opts.endFrequency && opts.endFrequency !== opts.frequency) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFrequency), end);
  }

  gain.gain.setValueAtTime(0.0008, start);
  gain.gain.linearRampToValueAtTime(volume, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0008, end);

  if (opts.filterCutoffHz) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterCutoffHz, start);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(end + 0.025);
}

type CueKind =
  | 'tap'
  | 'navTab'
  | 'filter'
  | 'toggle'
  | 'sheetOpen'
  | 'sheetClose'
  | 'add'
  | 'complete'
  | 'uncheck'
  | 'goalPin'
  | 'messageSend'
  | 'messageReply'
  | 'focusStart'
  | 'focusPause'
  | 'themeSwitch'
  | 'undo'
  | 'delete'
  | 'timerEnd'
  | 'alert'
  | 'blocked';

function playCueForPack(cue: CueKind, pack: SoundPackId): void {
  if (pack === 'soft') {
    switch (cue) {
      case 'tap':
        playTone({ frequency: 420, durationSec: 0.13, peakVolume: 0.042, type: 'sine', filterCutoffHz: 900 });
        return;
      case 'navTab':
        playTone({ frequency: 360, endFrequency: 440, durationSec: 0.11, peakVolume: 0.042, type: 'sine', filterCutoffHz: 980 });
        return;
      case 'filter':
        playTone({ frequency: 540, endFrequency: 480, durationSec: 0.085, peakVolume: 0.036, type: 'sine', filterCutoffHz: 1100 });
        return;
      case 'toggle':
        playTone({ frequency: 330, endFrequency: 495, durationSec: 0.11, peakVolume: 0.044, type: 'sine', filterCutoffHz: 950 });
        return;
      case 'sheetOpen':
        playTone({ frequency: 349, endFrequency: 440, durationSec: 0.22, peakVolume: 0.05, type: 'sine', filterCutoffHz: 980 });
        return;
      case 'sheetClose':
        playTone({ frequency: 415, endFrequency: 311, durationSec: 0.17, peakVolume: 0.044, type: 'sine', filterCutoffHz: 850 });
        return;
      case 'add':
        playTone({ frequency: 523, durationSec: 0.18, peakVolume: 0.055, type: 'sine', filterCutoffHz: 1150, delaySec: 0 });
        playTone({ frequency: 659, durationSec: 0.22, peakVolume: 0.046, type: 'sine', filterCutoffHz: 1200, delaySec: 0.07 });
        return;
      case 'complete':
        playTone({ frequency: 523, durationSec: 0.22, peakVolume: 0.06, type: 'sine', filterCutoffHz: 1200, delaySec: 0 });
        playTone({ frequency: 659, durationSec: 0.3, peakVolume: 0.055, type: 'sine', filterCutoffHz: 1200, delaySec: 0.11 });
        return;
      case 'uncheck':
        playTone({ frequency: 440, endFrequency: 349, durationSec: 0.14, peakVolume: 0.042, type: 'sine', filterCutoffHz: 880 });
        return;
      case 'goalPin':
        playTone({ frequency: 440, durationSec: 0.16, peakVolume: 0.048, type: 'sine', filterCutoffHz: 1100, delaySec: 0 });
        playTone({ frequency: 554, durationSec: 0.18, peakVolume: 0.046, type: 'sine', filterCutoffHz: 1150, delaySec: 0.07 });
        playTone({ frequency: 659, durationSec: 0.24, peakVolume: 0.044, type: 'sine', filterCutoffHz: 1200, delaySec: 0.14 });
        return;
      case 'messageSend':
        playTone({ frequency: 392, endFrequency: 587, durationSec: 0.14, peakVolume: 0.046, type: 'sine', filterCutoffHz: 1150 });
        return;
      case 'messageReply':
        playTone({ frequency: 523, durationSec: 0.18, peakVolume: 0.046, type: 'sine', filterCutoffHz: 1100, delaySec: 0 });
        playTone({ frequency: 784, durationSec: 0.24, peakVolume: 0.04, type: 'sine', filterCutoffHz: 1250, delaySec: 0.09 });
        return;
      case 'focusStart':
        playTone({ frequency: 349, durationSec: 0.28, peakVolume: 0.052, type: 'sine', filterCutoffHz: 960, delaySec: 0 });
        playTone({ frequency: 523, durationSec: 0.34, peakVolume: 0.048, type: 'sine', filterCutoffHz: 1100, delaySec: 0.12 });
        return;
      case 'focusPause':
        playTone({ frequency: 440, endFrequency: 311, durationSec: 0.24, peakVolume: 0.046, type: 'sine', filterCutoffHz: 850 });
        return;
      case 'themeSwitch':
        playTone({ frequency: 294, durationSec: 0.22, peakVolume: 0.05, type: 'sine', filterCutoffHz: 900, delaySec: 0 });
        playTone({ frequency: 440, durationSec: 0.28, peakVolume: 0.045, type: 'sine', filterCutoffHz: 1100, delaySec: 0.09 });
        playTone({ frequency: 587, durationSec: 0.34, peakVolume: 0.038, type: 'sine', filterCutoffHz: 1200, delaySec: 0.17 });
        return;
      case 'undo':
        playTone({ frequency: 392, endFrequency: 311, durationSec: 0.2, peakVolume: 0.05, type: 'sine', filterCutoffHz: 900 });
        return;
      case 'delete':
        playTone({ frequency: 246, endFrequency: 185, durationSec: 0.22, peakVolume: 0.055, type: 'sine', filterCutoffHz: 700 });
        return;
      case 'timerEnd':
        playTone({ frequency: 587, durationSec: 0.52, peakVolume: 0.065, type: 'sine', filterCutoffHz: 1300, delaySec: 0 });
        playTone({ frequency: 880, durationSec: 0.58, peakVolume: 0.055, type: 'sine', filterCutoffHz: 1300, delaySec: 0.28 });
        return;
      case 'alert':
        playTone({ frequency: 493, durationSec: 0.32, peakVolume: 0.06, type: 'sine', filterCutoffHz: 1100, delaySec: 0 });
        playTone({ frequency: 659, durationSec: 0.38, peakVolume: 0.06, type: 'sine', filterCutoffHz: 1100, delaySec: 0.18 });
        return;
      case 'blocked':
        playTone({ frequency: 260, durationSec: 0.12, peakVolume: 0.045, type: 'sine', filterCutoffHz: 680, delaySec: 0 });
        playTone({ frequency: 220, durationSec: 0.16, peakVolume: 0.045, type: 'sine', filterCutoffHz: 600, delaySec: 0.1 });
        return;
    }
  }

  if (pack === 'crisp') {
    switch (cue) {
      case 'tap':
        playTone({ frequency: 1240, endFrequency: 980, durationSec: 0.055, peakVolume: 0.045, type: 'sine' });
        return;
      case 'navTab':
        playTone({ frequency: 940, endFrequency: 1180, durationSec: 0.06, peakVolume: 0.04, type: 'sine' });
        return;
      case 'filter':
        playTone({ frequency: 1480, endFrequency: 1320, durationSec: 0.042, peakVolume: 0.036, type: 'sine' });
        return;
      case 'toggle':
        playTone({ frequency: 880, endFrequency: 1320, durationSec: 0.058, peakVolume: 0.044, type: 'triangle' });
        return;
      case 'sheetOpen':
        playTone({ frequency: 880, endFrequency: 1175, durationSec: 0.095, peakVolume: 0.05, type: 'sine' });
        return;
      case 'sheetClose':
        playTone({ frequency: 1175, endFrequency: 784, durationSec: 0.085, peakVolume: 0.042, type: 'sine' });
        return;
      case 'add':
        playTone({ frequency: 1046, durationSec: 0.09, peakVolume: 0.055, type: 'triangle', delaySec: 0 });
        playTone({ frequency: 1318, durationSec: 0.11, peakVolume: 0.05, type: 'sine', delaySec: 0.055 });
        return;
      case 'complete':
        playTone({ frequency: 1046, durationSec: 0.11, peakVolume: 0.06, type: 'sine', delaySec: 0 });
        playTone({ frequency: 1568, durationSec: 0.18, peakVolume: 0.06, type: 'sine', delaySec: 0.07 });
        return;
      case 'uncheck':
        playTone({ frequency: 988, endFrequency: 659, durationSec: 0.08, peakVolume: 0.042, type: 'triangle' });
        return;
      case 'goalPin':
        playTone({ frequency: 1046, durationSec: 0.07, peakVolume: 0.048, type: 'sine', delaySec: 0 });
        playTone({ frequency: 1318, durationSec: 0.08, peakVolume: 0.048, type: 'sine', delaySec: 0.05 });
        playTone({ frequency: 1568, durationSec: 0.15, peakVolume: 0.05, type: 'sine', delaySec: 0.1 });
        return;
      case 'messageSend':
        playTone({ frequency: 988, endFrequency: 1568, durationSec: 0.085, peakVolume: 0.045, type: 'sine' });
        return;
      case 'messageReply':
        playTone({ frequency: 1175, durationSec: 0.09, peakVolume: 0.048, type: 'sine', delaySec: 0 });
        playTone({ frequency: 1760, durationSec: 0.14, peakVolume: 0.042, type: 'sine', delaySec: 0.065 });
        return;
      case 'focusStart':
        playTone({ frequency: 784, durationSec: 0.12, peakVolume: 0.055, type: 'triangle', delaySec: 0 });
        playTone({ frequency: 1175, durationSec: 0.18, peakVolume: 0.052, type: 'sine', delaySec: 0.08 });
        return;
      case 'focusPause':
        playTone({ frequency: 988, endFrequency: 659, durationSec: 0.12, peakVolume: 0.046, type: 'triangle' });
        return;
      case 'themeSwitch':
        playTone({ frequency: 659, durationSec: 0.09, peakVolume: 0.046, type: 'sine', delaySec: 0 });
        playTone({ frequency: 988, durationSec: 0.11, peakVolume: 0.044, type: 'sine', delaySec: 0.06 });
        playTone({ frequency: 1318, durationSec: 0.17, peakVolume: 0.04, type: 'sine', delaySec: 0.12 });
        return;
      case 'undo':
        playTone({ frequency: 740, endFrequency: 520, durationSec: 0.1, peakVolume: 0.048, type: 'triangle' });
        return;
      case 'delete':
        playTone({ frequency: 520, endFrequency: 240, durationSec: 0.12, peakVolume: 0.052, type: 'triangle' });
        return;
      case 'timerEnd':
        playTone({ frequency: 1318, durationSec: 0.24, peakVolume: 0.065, type: 'sine', delaySec: 0 });
        playTone({ frequency: 1318, durationSec: 0.24, peakVolume: 0.06, type: 'sine', delaySec: 0.2 });
        playTone({ frequency: 1760, durationSec: 0.34, peakVolume: 0.06, type: 'sine', delaySec: 0.42 });
        return;
      case 'alert':
        playTone({ frequency: 988, durationSec: 0.14, peakVolume: 0.06, type: 'sine', delaySec: 0 });
        playTone({ frequency: 1318, durationSec: 0.2, peakVolume: 0.06, type: 'sine', delaySec: 0.11 });
        return;
      case 'blocked':
        playTone({ frequency: 620, durationSec: 0.07, peakVolume: 0.045, type: 'triangle', delaySec: 0 });
        playTone({ frequency: 440, durationSec: 0.09, peakVolume: 0.045, type: 'triangle', delaySec: 0.08 });
        return;
    }
  }

  if (pack === 'retro') {
    switch (cue) {
      case 'tap':
        playTone({ frequency: 660, durationSec: 0.055, peakVolume: 0.032, type: 'square', filterCutoffHz: 2200 });
        return;
      case 'navTab':
        playTone({ frequency: 523, endFrequency: 659, durationSec: 0.055, peakVolume: 0.028, type: 'square', filterCutoffHz: 2000 });
        return;
      case 'filter':
        playTone({ frequency: 784, durationSec: 0.04, peakVolume: 0.026, type: 'square', filterCutoffHz: 2100 });
        return;
      case 'toggle':
        playTone({ frequency: 440, durationSec: 0.04, peakVolume: 0.028, type: 'square', filterCutoffHz: 1900, delaySec: 0 });
        playTone({ frequency: 660, durationSec: 0.05, peakVolume: 0.028, type: 'square', filterCutoffHz: 2100, delaySec: 0.035 });
        return;
      case 'sheetOpen':
        playTone({ frequency: 440, durationSec: 0.05, peakVolume: 0.03, type: 'square', filterCutoffHz: 2100, delaySec: 0 });
        playTone({ frequency: 587, durationSec: 0.06, peakVolume: 0.03, type: 'square', filterCutoffHz: 2100, delaySec: 0.05 });
        return;
      case 'sheetClose':
        playTone({ frequency: 587, durationSec: 0.045, peakVolume: 0.028, type: 'square', filterCutoffHz: 1850, delaySec: 0 });
        playTone({ frequency: 392, durationSec: 0.055, peakVolume: 0.028, type: 'square', filterCutoffHz: 1850, delaySec: 0.045 });
        return;
      case 'add':
        playTone({ frequency: 523, durationSec: 0.055, peakVolume: 0.032, type: 'square', filterCutoffHz: 2400, delaySec: 0 });
        playTone({ frequency: 659, durationSec: 0.06, peakVolume: 0.032, type: 'square', filterCutoffHz: 2400, delaySec: 0.055 });
        playTone({ frequency: 784, durationSec: 0.08, peakVolume: 0.032, type: 'square', filterCutoffHz: 2400, delaySec: 0.11 });
        return;
      case 'complete':
        playTone({ frequency: 523, durationSec: 0.06, peakVolume: 0.034, type: 'square', filterCutoffHz: 2400, delaySec: 0 });
        playTone({ frequency: 659, durationSec: 0.06, peakVolume: 0.034, type: 'square', filterCutoffHz: 2400, delaySec: 0.06 });
        playTone({ frequency: 784, durationSec: 0.06, peakVolume: 0.034, type: 'square', filterCutoffHz: 2400, delaySec: 0.12 });
        playTone({ frequency: 1046, durationSec: 0.13, peakVolume: 0.036, type: 'square', filterCutoffHz: 2600, delaySec: 0.18 });
        return;
      case 'uncheck':
        playTone({ frequency: 493, endFrequency: 330, durationSec: 0.08, peakVolume: 0.028, type: 'square', filterCutoffHz: 1700 });
        return;
      case 'goalPin':
        playTone({ frequency: 587, durationSec: 0.055, peakVolume: 0.03, type: 'square', filterCutoffHz: 2300, delaySec: 0 });
        playTone({ frequency: 880, durationSec: 0.09, peakVolume: 0.032, type: 'square', filterCutoffHz: 2500, delaySec: 0.055 });
        return;
      case 'messageSend':
        playTone({ frequency: 523, endFrequency: 880, durationSec: 0.075, peakVolume: 0.028, type: 'square', filterCutoffHz: 2200 });
        return;
      case 'messageReply':
        playTone({ frequency: 659, durationSec: 0.055, peakVolume: 0.028, type: 'square', filterCutoffHz: 2200, delaySec: 0 });
        playTone({ frequency: 988, durationSec: 0.09, peakVolume: 0.03, type: 'square', filterCutoffHz: 2400, delaySec: 0.055 });
        return;
      case 'focusStart':
        playTone({ frequency: 392, durationSec: 0.07, peakVolume: 0.03, type: 'square', filterCutoffHz: 2000, delaySec: 0 });
        playTone({ frequency: 523, durationSec: 0.07, peakVolume: 0.03, type: 'square', filterCutoffHz: 2200, delaySec: 0.07 });
        playTone({ frequency: 784, durationSec: 0.12, peakVolume: 0.032, type: 'square', filterCutoffHz: 2400, delaySec: 0.14 });
        return;
      case 'focusPause':
        playTone({ frequency: 523, durationSec: 0.06, peakVolume: 0.028, type: 'square', filterCutoffHz: 1800, delaySec: 0 });
        playTone({ frequency: 349, durationSec: 0.09, peakVolume: 0.028, type: 'square', filterCutoffHz: 1600, delaySec: 0.065 });
        return;
      case 'themeSwitch':
        playTone({ frequency: 330, durationSec: 0.06, peakVolume: 0.028, type: 'square', filterCutoffHz: 1800, delaySec: 0 });
        playTone({ frequency: 493, durationSec: 0.06, peakVolume: 0.028, type: 'square', filterCutoffHz: 2000, delaySec: 0.06 });
        playTone({ frequency: 659, durationSec: 0.11, peakVolume: 0.03, type: 'square', filterCutoffHz: 2200, delaySec: 0.12 });
        return;
      case 'undo':
        playTone({ frequency: 523, endFrequency: 330, durationSec: 0.11, peakVolume: 0.03, type: 'square', filterCutoffHz: 1800 });
        return;
      case 'delete':
        playTone({ frequency: 310, endFrequency: 120, durationSec: 0.15, peakVolume: 0.032, type: 'square', filterCutoffHz: 1500 });
        return;
      case 'timerEnd':
        playTone({ frequency: 784, durationSec: 0.09, peakVolume: 0.035, type: 'square', filterCutoffHz: 2400, delaySec: 0 });
        playTone({ frequency: 1046, durationSec: 0.09, peakVolume: 0.035, type: 'square', filterCutoffHz: 2400, delaySec: 0.11 });
        playTone({ frequency: 1318, durationSec: 0.16, peakVolume: 0.035, type: 'square', filterCutoffHz: 2400, delaySec: 0.22 });
        return;
      case 'alert':
        playTone({ frequency: 659, durationSec: 0.09, peakVolume: 0.032, type: 'square', filterCutoffHz: 2200, delaySec: 0 });
        playTone({ frequency: 880, durationSec: 0.11, peakVolume: 0.032, type: 'square', filterCutoffHz: 2200, delaySec: 0.11 });
        return;
      case 'blocked':
        playTone({ frequency: 210, durationSec: 0.07, peakVolume: 0.034, type: 'square', filterCutoffHz: 1200, delaySec: 0 });
        playTone({ frequency: 165, durationSec: 0.11, peakVolume: 0.034, type: 'square', filterCutoffHz: 1100, delaySec: 0.08 });
        return;
    }
  }

  // Default: 'wood' — warm resonant marimba / wooden latch tones
  switch (cue) {
    case 'tap':
      playTone({ frequency: 520, endFrequency: 310, durationSec: 0.095, peakVolume: 0.056, type: 'triangle', filterCutoffHz: 1400 });
      return;
    case 'navTab':
      playTone({ frequency: 392, endFrequency: 494, durationSec: 0.085, peakVolume: 0.052, type: 'triangle', filterCutoffHz: 1350 });
      return;
    case 'filter':
      playTone({ frequency: 620, endFrequency: 440, durationSec: 0.06, peakVolume: 0.044, type: 'triangle', filterCutoffHz: 1550 });
      return;
    case 'toggle':
      playTone({ frequency: 360, endFrequency: 540, durationSec: 0.075, peakVolume: 0.052, type: 'triangle', filterCutoffHz: 1450 });
      return;
    case 'sheetOpen':
      playTone({ frequency: 392, endFrequency: 493, durationSec: 0.14, peakVolume: 0.06, type: 'triangle', filterCutoffHz: 1500 });
      return;
    case 'sheetClose':
      playTone({ frequency: 466, endFrequency: 311, durationSec: 0.11, peakVolume: 0.052, type: 'triangle', filterCutoffHz: 1200 });
      return;
    case 'add':
      playTone({ frequency: 587, endFrequency: 523, durationSec: 0.11, peakVolume: 0.065, type: 'triangle', filterCutoffHz: 1600, delaySec: 0 });
      playTone({ frequency: 784, durationSec: 0.14, peakVolume: 0.056, type: 'sine', filterCutoffHz: 1850, delaySec: 0.06 });
      return;
    case 'complete':
      playTone({ frequency: 523, endFrequency: 440, durationSec: 0.14, peakVolume: 0.075, type: 'triangle', filterCutoffHz: 1650, delaySec: 0 });
      playTone({ frequency: 784, durationSec: 0.22, peakVolume: 0.078, type: 'sine', filterCutoffHz: 1900, delaySec: 0.09 });
      return;
    case 'uncheck':
      playTone({ frequency: 440, endFrequency: 294, durationSec: 0.1, peakVolume: 0.052, type: 'triangle', filterCutoffHz: 1150 });
      return;
    case 'goalPin':
      playTone({ frequency: 440, durationSec: 0.11, peakVolume: 0.06, type: 'triangle', filterCutoffHz: 1550, delaySec: 0 });
      playTone({ frequency: 659, durationSec: 0.18, peakVolume: 0.064, type: 'sine', filterCutoffHz: 1850, delaySec: 0.065 });
      return;
    case 'messageSend':
      playTone({ frequency: 349, endFrequency: 587, durationSec: 0.11, peakVolume: 0.054, type: 'triangle', filterCutoffHz: 1500 });
      return;
    case 'messageReply':
      playTone({ frequency: 523, durationSec: 0.13, peakVolume: 0.056, type: 'triangle', filterCutoffHz: 1550, delaySec: 0 });
      playTone({ frequency: 740, durationSec: 0.19, peakVolume: 0.05, type: 'sine', filterCutoffHz: 1850, delaySec: 0.08 });
      return;
    case 'focusStart':
      playTone({ frequency: 330, durationSec: 0.18, peakVolume: 0.065, type: 'triangle', filterCutoffHz: 1300, delaySec: 0 });
      playTone({ frequency: 494, durationSec: 0.26, peakVolume: 0.062, type: 'sine', filterCutoffHz: 1600, delaySec: 0.1 });
      return;
    case 'focusPause':
      playTone({ frequency: 440, endFrequency: 277, durationSec: 0.16, peakVolume: 0.055, type: 'triangle', filterCutoffHz: 1100 });
      return;
    case 'themeSwitch':
      playTone({ frequency: 262, durationSec: 0.16, peakVolume: 0.06, type: 'triangle', filterCutoffHz: 1200, delaySec: 0 });
      playTone({ frequency: 392, durationSec: 0.18, peakVolume: 0.058, type: 'sine', filterCutoffHz: 1550, delaySec: 0.07 });
      playTone({ frequency: 523, durationSec: 0.24, peakVolume: 0.052, type: 'sine', filterCutoffHz: 1800, delaySec: 0.14 });
      return;
    case 'undo':
      playTone({ frequency: 330, endFrequency: 247, durationSec: 0.15, peakVolume: 0.065, type: 'triangle', filterCutoffHz: 1100 });
      return;
    case 'delete':
      playTone({ frequency: 220, endFrequency: 110, durationSec: 0.19, peakVolume: 0.075, type: 'triangle', filterCutoffHz: 850 });
      return;
    case 'timerEnd':
      playTone({ frequency: 659, durationSec: 0.36, peakVolume: 0.082, type: 'triangle', filterCutoffHz: 1700, delaySec: 0 });
      playTone({ frequency: 988, durationSec: 0.44, peakVolume: 0.074, type: 'sine', filterCutoffHz: 1900, delaySec: 0.26 });
      return;
    case 'alert':
      playTone({ frequency: 587.33, durationSec: 0.26, peakVolume: 0.072, type: 'triangle', filterCutoffHz: 1600, delaySec: 0 });
      playTone({ frequency: 880, durationSec: 0.32, peakVolume: 0.075, type: 'sine', filterCutoffHz: 1850, delaySec: 0.15 });
      return;
    case 'blocked':
      playTone({ frequency: 240, endFrequency: 160, durationSec: 0.1, peakVolume: 0.062, type: 'triangle', filterCutoffHz: 780, delaySec: 0 });
      playTone({ frequency: 190, endFrequency: 130, durationSec: 0.12, peakVolume: 0.056, type: 'triangle', filterCutoffHz: 680, delaySec: 0.09 });
      return;
  }
}

const lastCueAtMap = new Map<CueKind, number>();
let activeCueCount = 0;
const CUE_COOLDOWN_MS = 65;
const MAX_CONCURRENT_CUES = 4;

function safePlay(cue: CueKind, enabled: boolean): void {
  if (!enabled) return;
  const nowMs = Date.now();
  const prevMs = lastCueAtMap.get(cue) ?? 0;
  if (nowMs - prevMs < CUE_COOLDOWN_MS) return;
  if (activeCueCount >= MAX_CONCURRENT_CUES) return;
  lastCueAtMap.set(cue, nowMs);
  activeCueCount += 1;
  window.setTimeout(() => {
    activeCueCount = Math.max(0, activeCueCount - 1);
  }, 240);
  try {
    playCueForPack(cue, activeSoundPack);
  } catch {
    // Ignore synthesis failures
  }
}

export function playSoundPackPreview(pack: SoundPackId, enabled: boolean = true): void {
  if (!enabled) return;
  const nowMs = Date.now();
  const prevMs = lastCueAtMap.get('complete') ?? 0;
  if (nowMs - prevMs < CUE_COOLDOWN_MS) return;
  lastCueAtMap.set('complete', nowMs);
  try {
    playCueForPack('complete', pack);
  } catch {
    // Ignore synthesis failures
  }
}

export function playTapSfx(enabled: boolean): void { safePlay('tap', enabled); }
export function playNavTabSfx(enabled: boolean): void { safePlay('navTab', enabled); }
export function playFilterSfx(enabled: boolean): void { safePlay('filter', enabled); }
export function playToggleSfx(enabled: boolean): void { safePlay('toggle', enabled); }
export function playSheetOpenSfx(enabled: boolean): void { safePlay('sheetOpen', enabled); }
export function playSheetCloseSfx(enabled: boolean): void { safePlay('sheetClose', enabled); }
export function playAddSfx(enabled: boolean): void { safePlay('add', enabled); }
export function playCompleteSfx(enabled: boolean): void { safePlay('complete', enabled); }
export function playUncheckSfx(enabled: boolean): void { safePlay('uncheck', enabled); }
export function playGoalPinSfx(enabled: boolean): void { safePlay('goalPin', enabled); }
export function playMessageSendSfx(enabled: boolean): void { safePlay('messageSend', enabled); }
export function playMessageReplySfx(enabled: boolean): void { safePlay('messageReply', enabled); }
export function playFocusStartSfx(enabled: boolean): void { safePlay('focusStart', enabled); }
export function playFocusPauseSfx(enabled: boolean): void { safePlay('focusPause', enabled); }
export function playThemeSwitchSfx(enabled: boolean): void { safePlay('themeSwitch', enabled); }
export function playUndoSfx(enabled: boolean): void { safePlay('undo', enabled); }
export function playDeleteSfx(enabled: boolean): void { safePlay('delete', enabled); }
export function playTimerEndSfx(enabled: boolean): void { safePlay('timerEnd', enabled); }
export function playBlockedSfx(enabled: boolean): void { safePlay('blocked', enabled); }

// Backwards-compatible aliases used across existing components
export function playSoftClick(enabled: boolean): void { playTapSfx(enabled); }
export function playCompletionChime(enabled: boolean): void { playCompleteSfx(enabled); }
export function playScheduleAlert(enabled: boolean): void { safePlay('alert', enabled); }

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (sharedNoiseBuffer && sharedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return sharedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.45);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.08 * white) / 1.08;
    data[i] = last * 3.1;
  }
  sharedNoiseBuffer = buffer;
  return buffer;
}

function scheduleLatchClick(ctx: AudioContext, startTime: number, level: number): void {
  const duck = getDuckMultiplier();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1460, startTime);
  osc.frequency.exponentialRampToValueAtTime(420, startTime + 0.032);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(level * duck, startTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.036);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + 0.04);
}

function scheduleWoodCreak(
  ctx: AudioContext,
  startTime: number,
  duration: number,
  startFreq: number,
  peakFreq: number,
  endFreq: number,
  level: number,
): void {
  const duck = getDuckMultiplier();
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(7.5, startTime);
  filter.frequency.setValueAtTime(startFreq, startTime);
  filter.frequency.exponentialRampToValueAtTime(peakFreq, startTime + duration * 0.45);
  filter.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(level * duck, startTime + duration * 0.22);
  gain.gain.exponentialRampToValueAtTime(level * 0.45 * duck, startTime + duration * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  noise.start(startTime);
  noise.stop(startTime + duration + 0.02);
}

function scheduleWoodThud(ctx: AudioContext, startTime: number, level: number): void {
  const duck = getDuckMultiplier();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(128, startTime);
  osc.frequency.exponentialRampToValueAtTime(48, startTime + 0.11);

  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(level * duck, startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.125);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + 0.14);
}

export function playCabinetOpenSfx(enabled: boolean, lite: boolean = false): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    scheduleLatchClick(ctx, now, 0.085);
    if (!lite) {
      scheduleWoodCreak(ctx, now + 0.085, 0.29, 310, 660, 410, 0.095);
    }
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playCabinetCloseSfx(enabled: boolean, lite: boolean = false): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (lite) {
      scheduleWoodThud(ctx, now, 0.09);
      return;
    }
    scheduleWoodCreak(ctx, now + 0.02, 0.25, 480, 390, 260, 0.055);
    scheduleWoodThud(ctx, now + 0.34, 0.14);
    scheduleLatchClick(ctx, now + 0.385, 0.055);
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playPurrSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    playTone({
      frequency: 118,
      endFrequency: 132,
      durationSec: 0.16,
      peakVolume: 0.04,
      type: 'sine',
      filterCutoffHz: 340,
    });
    playTone({
      frequency: 136,
      endFrequency: 112,
      durationSec: 0.22,
      delaySec: 0.14,
      peakVolume: 0.032,
      type: 'sine',
      filterCutoffHz: 300,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

let lastBlipAt = 0;

export function playVoiceBlipSfx(enabled: boolean, pitchIndex: number = 0): void {
  if (!enabled || !audioUnlocked || !sharedAudioCtx || sharedAudioCtx.state !== 'running') {
    return;
  }
  const nowMs = Date.now();
  if (nowMs - lastBlipAt < 75) return;
  lastBlipAt = nowMs;
  try {
    const scale = [392, 440, 494, 523, 587];
    const baseFreq = scale[Math.abs(pitchIndex) % scale.length];
    playTone({
      frequency: baseFreq,
      endFrequency: baseFreq * 1.04,
      durationSec: 0.055,
      peakVolume: 0.022,
      type: 'sine',
      filterCutoffHz: 1100,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playLampClickSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    scheduleLatchClick(ctx, ctx.currentTime, 0.11);
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playStarlightChimeSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      playTone({
        frequency: freq,
        durationSec: 0.52,
        delaySec: idx * 0.09,
        peakVolume: 0.032 - idx * 0.004,
        type: 'sine',
        filterCutoffHz: 2600,
      });
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playWelcomeAmbientSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 196,
      durationSec: 1.4,
      peakVolume: 0.026,
      type: 'sine',
      filterCutoffHz: 620,
    });
    playTone({
      frequency: 293.66,
      durationSec: 1.6,
      delaySec: 0.12,
      peakVolume: 0.022,
      type: 'sine',
      filterCutoffHz: 780,
    });
    playTone({
      frequency: 392,
      durationSec: 1.8,
      delaySec: 0.28,
      peakVolume: 0.018,
      type: 'sine',
      filterCutoffHz: 940,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnFlipSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 260,
      endFrequency: 780,
      durationSec: 0.18,
      peakVolume: 0.04,
      type: 'triangle',
      filterCutoffHz: 2200,
    });
    playTone({
      frequency: 660,
      endFrequency: 988,
      durationSec: 0.16,
      delaySec: 0.15,
      peakVolume: 0.032,
      type: 'sine',
      filterCutoffHz: 2600,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnDizzySfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    const wobble = [480, 360, 520, 330, 440, 290];
    wobble.forEach((f, idx) => {
      playTone({
        frequency: f,
        endFrequency: idx % 2 === 0 ? f * 0.78 : f * 1.18,
        durationSec: 0.12,
        delaySec: idx * 0.095,
        peakVolume: 0.034 - idx * 0.003,
        type: 'sine',
        filterCutoffHz: 1800,
      });
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnTreatSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    // Playful tiny crunch ticks + bright happy sparkle chime
    playTone({
      frequency: 640,
      endFrequency: 420,
      durationSec: 0.055,
      peakVolume: 0.035,
      type: 'triangle',
      filterCutoffHz: 1900,
    });
    playTone({
      frequency: 720,
      endFrequency: 480,
      durationSec: 0.055,
      delaySec: 0.11,
      peakVolume: 0.032,
      type: 'triangle',
      filterCutoffHz: 2000,
    });
    [587.33, 739.99, 880, 1174.66].forEach((freq, idx) => {
      playTone({
        frequency: freq,
        durationSec: 0.28,
        delaySec: 0.24 + idx * 0.055,
        peakVolume: 0.03 - idx * 0.003,
        type: 'sine',
        filterCutoffHz: 2800,
      });
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnChirpSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 520,
      endFrequency: 780,
      durationSec: 0.08,
      peakVolume: 0.035,
      type: 'sine',
      filterCutoffHz: 2400,
    });
    playTone({
      frequency: 700,
      endFrequency: 980,
      durationSec: 0.1,
      delaySec: 0.085,
      peakVolume: 0.03,
      type: 'sine',
      filterCutoffHz: 2600,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnShySfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 392,
      endFrequency: 466,
      durationSec: 0.14,
      peakVolume: 0.028,
      type: 'sine',
      filterCutoffHz: 1100,
    });
    playTone({
      frequency: 493.88,
      endFrequency: 523.25,
      durationSec: 0.18,
      delaySec: 0.12,
      peakVolume: 0.024,
      type: 'sine',
      filterCutoffHz: 1200,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnHuffSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 240,
      endFrequency: 148,
      durationSec: 0.16,
      peakVolume: 0.038,
      type: 'triangle',
      filterCutoffHz: 620,
    });
    playTone({
      frequency: 196,
      endFrequency: 132,
      durationSec: 0.18,
      delaySec: 0.16,
      peakVolume: 0.026,
      type: 'sine',
      filterCutoffHz: 480,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnWaveSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    [440, 554.37, 659.25].forEach((f, idx) => {
      playTone({
        frequency: f,
        endFrequency: f * 1.03,
        durationSec: 0.14,
        delaySec: idx * 0.06,
        peakVolume: 0.028,
        type: 'sine',
        filterCutoffHz: 2100,
      });
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnYawnSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 360,
      endFrequency: 210,
      durationSec: 0.45,
      peakVolume: 0.025,
      type: 'sine',
      filterCutoffHz: 740,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

export function playSaturnStartledSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 420,
      endFrequency: 960,
      durationSec: 0.085,
      peakVolume: 0.038,
      type: 'triangle',
      filterCutoffHz: 2600,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

/**
 * Shimmering harmonic bell + fifth overtone when a Star Mapping node ignites.
 */
export function playCosmicNodeIgniteSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 587.33, // D5
      endFrequency: 587.33,
      durationSec: 0.24,
      peakVolume: 0.034,
      type: 'sine',
      filterCutoffHz: 3200,
    });
    playTone({
      frequency: 880, // A5 crystalline fifth
      endFrequency: 884,
      durationSec: 0.34,
      delaySec: 0.045,
      peakVolume: 0.024,
      type: 'sine',
      filterCutoffHz: 4200,
    });
    playTone({
      frequency: 1174.66, // D6 starlight glint
      endFrequency: 1174.66,
      durationSec: 0.42,
      delaySec: 0.085,
      peakVolume: 0.014,
      type: 'sine',
      filterCutoffHz: 5200,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

/**
 * Silky filtered frequency glide when switching tabs or Star Mapping horizons (Week/Month/90-Day).
 */
export function playCosmicWarpSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 196,
      endFrequency: 392,
      durationSec: 0.14,
      peakVolume: 0.02,
      type: 'sine',
      filterCutoffHz: 980,
    });
    playTone({
      frequency: 587.33,
      endFrequency: 440,
      durationSec: 0.16,
      delaySec: 0.04,
      peakVolume: 0.012,
      type: 'triangle',
      filterCutoffHz: 1800,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

/**
 * Resonant deep-space sonar ping when opening Orbiter or asking Saturn to analyze a rival.
 */
export function playCosmicPulseSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    playTone({
      frequency: 329.63, // E4
      endFrequency: 332,
      durationSec: 0.42,
      peakVolume: 0.032,
      type: 'sine',
      filterCutoffHz: 1600,
    });
    playTone({
      frequency: 659.25, // E5 echo
      endFrequency: 659.25,
      durationSec: 0.36,
      delaySec: 0.09,
      peakVolume: 0.018,
      type: 'sine',
      filterCutoffHz: 2600,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}

/**
 * Grand ascending celestial chord arpeggio for planet unlocks & Daily Apogee celebrations.
 */
export function playCosmicUnlockFanfareSfx(enabled: boolean): void {
  if (!enabled) return;
  try {
    unlockSfxAudio();
    // Dmaj9 celestial bloom: D4, A4, C#5, E5, F#5, A5
    const notes = [293.66, 440, 554.37, 659.25, 739.99, 880];
    notes.forEach((freq, idx) => {
      playTone({
        frequency: freq,
        endFrequency: freq * 1.003,
        durationSec: 0.65 + idx * 0.08,
        delaySec: idx * 0.065,
        peakVolume: Math.max(0.014, 0.032 - idx * 0.0025),
        type: 'sine',
        filterCutoffHz: 3600,
      });
    });
    // High harmonic shimmer tail
    playTone({
      frequency: 1479.98, // F#6
      endFrequency: 1479.98,
      durationSec: 0.85,
      delaySec: 0.38,
      peakVolume: 0.011,
      type: 'sine',
      filterCutoffHz: 5800,
    });
  } catch {
    // Ignore audio synthesis failures
  }
}
