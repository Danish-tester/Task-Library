import type { AmbientSoundId } from '../types/assistant';

let ambientCtx: AudioContext | null = null;
let ambientSource: AudioBufferSourceNode | OscillatorNode | null = null;
let ambientFilter: BiquadFilterNode | null = null;
let ambientGain: GainNode | null = null;
let activeLayerId: AmbientSoundId = 'off';

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ambientCtx) ambientCtx = new Ctor();
  if (ambientCtx.state === 'suspended') {
    void ambientCtx.resume().catch(() => {});
  }
  return ambientCtx;
}

export function stopAmbientLayer(): void {
  if (ambientSource) {
    try {
      ambientSource.stop();
      ambientSource.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
    ambientSource = null;
  }
  if (ambientFilter) {
    try {
      ambientFilter.disconnect();
    } catch {
      // Ignore
    }
    ambientFilter = null;
  }
  if (ambientGain) {
    try {
      ambientGain.disconnect();
    } catch {
      // Ignore
    }
    ambientGain = null;
  }
  activeLayerId = 'off';
}

/**
 * Starts a subtle secondary procedural Web Audio layer so users can mix
 * at most two layers total (1 licensed CC BY 4.0 track + 1 gentle ambience bed).
 */
export function setAmbientLayer(layer: AmbientSoundId, volume = 0.25): void {
  const clamped = Math.max(0, Math.min(1, volume));
  if (layer === 'off' || clamped <= 0.005) {
    stopAmbientLayer();
    return;
  }

  if (layer === activeLayerId && ambientGain && ambientCtx) {
    ambientGain.gain.setTargetAtTime(clamped * 0.14, ambientCtx.currentTime, 0.12);
    return;
  }

  stopAmbientLayer();
  const ctx = getContext();
  if (!ctx) return;

  try {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(clamped * 0.14, ctx.currentTime + 0.35);

    const filter = ctx.createBiquadFilter();

    if (layer === 'orbit') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(108, ctx.currentTime);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, ctx.currentTime);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      ambientSource = osc;
    } else {
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 2;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Brown/pink flavored noise for rain, fireplace, night, or soft room tone
        lastOut = (lastOut + 0.04 * white) / 1.04;
        data[i] = layer === 'rain' ? white * 0.32 : lastOut * 2.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      if (layer === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1250, ctx.currentTime);
        filter.Q.setValueAtTime(0.55, ctx.currentTime);
      } else if (layer === 'fireplace') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(360, ctx.currentTime);
      } else if (layer === 'night') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, ctx.currentTime);
      } else {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, ctx.currentTime);
      }

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      ambientSource = src;
    }

    ambientFilter = filter;
    ambientGain = gain;
    activeLayerId = layer;
  } catch {
    stopAmbientLayer();
  }
}
