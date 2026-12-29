import type { VoicePreset } from '../types/assistant';
import { fetchSoftFemaleTts } from './assistantApi';

export interface SpeakOptions {
  onStart?: () => void;
  onEnd?: () => void;
  onUnsupported?: () => void;
}

export interface AiSpeakOptions {
  onLoading?: () => void;
  onStart?: () => void;
  onEnd?: () => void;
  onAiError?: (message: string) => void;
  onUnsupported?: () => void;
}

let activeTimer: number | null = null;
let activeAudio: HTMLAudioElement | null = null;
let activeRequestToken = 0;

const ttsCache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 24;

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopSpeaking(): void {
  activeRequestToken += 1;

  if (activeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeTimer);
    activeTimer = null;
  }

  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio.onended = null;
      activeAudio.onerror = null;
    } catch {
      // Ignore cleanup errors
    }
    activeAudio = null;
  }

  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }
}

export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (activeTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeTimer);
    activeTimer = null;
  }
  if (isSpeechSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel errors
    }
  }

  if (!isSpeechSupported()) {
    options.onUnsupported?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    const utterance = new window.SpeechSynthesisUtterance(text);
    const voices = synth.getVoices();
    const preferredVoice =
      voices.find(
        (voice) =>
          voice.lang.startsWith('en') &&
          /female|samantha|victoria|karen|zira|aria|jenny|natural/i.test(voice.name),
      ) ||
      voices.find((voice) => voice.lang.startsWith('en') && voice.localService) ||
      voices.find((voice) => voice.lang.startsWith('en'));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }
    utterance.rate = 0.98;
    utterance.pitch = 1.06;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeTimer !== null) {
        window.clearTimeout(activeTimer);
        activeTimer = null;
      }
      options.onEnd?.();
    };

    utterance.onstart = () => {
      options.onStart?.();
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    options.onStart?.();
    synth.speak(utterance);

    const fallbackMs = Math.min(Math.max(text.length * 65, 2200), 9000);
    activeTimer = window.setTimeout(finish, fallbackMs);
    return true;
  } catch {
    options.onUnsupported?.();
    return false;
  }
}

export async function speakWithSoftFemaleAi(
  text: string,
  voicePreset: VoicePreset,
  options: AiSpeakOptions = {},
): Promise<void> {
  stopSpeaking();
  const token = activeRequestToken;
  const cacheKey = `${voicePreset}::${text}`;

  try {
    let audioDataUrl = ttsCache.get(cacheKey);
    if (!audioDataUrl) {
      options.onLoading?.();
      const response = await fetchSoftFemaleTts({ text, voicePreset });
      if (token !== activeRequestToken) {
        return;
      }
      audioDataUrl = response.audioDataUrl;
      if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
      }
      ttsCache.set(cacheKey, audioDataUrl);
    }

    if (token !== activeRequestToken) {
      return;
    }

    const audio = new Audio(audioDataUrl);
    activeAudio = audio;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      options.onEnd?.();
    };

    audio.onended = finish;
    audio.onerror = () => {
      if (finished) return;
      finished = true;
      if (activeAudio === audio) {
        activeAudio = null;
      }
      options.onAiError?.('Audio playback failed; using browser voice fallback.');
      speakText(text, {
        onStart: options.onStart,
        onEnd: options.onEnd,
        onUnsupported: options.onUnsupported,
      });
    };

    options.onStart?.();
    await audio.play();
  } catch (err) {
    if (token !== activeRequestToken) {
      return;
    }
    const message =
      err instanceof Error ? err.message : 'Soft AI voice unavailable right now.';
    options.onAiError?.(message);
    speakText(text, {
      onStart: options.onStart,
      onEnd: options.onEnd,
      onUnsupported: options.onUnsupported,
    });
  }
}
