import type { AmbientSoundId } from '../utils/saturnPet';

interface AmbientSession {
  id: Exclude<AmbientSoundId, 'off'>;
  stop: () => void;
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private current: AmbientSession | null = null;
  private currentId: AmbientSoundId = 'off';
  private volume = 0.35;
  private mutedByVisibility = false;
  private visibilityListenerBound = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.visibilityListenerBound && typeof document !== 'undefined') {
      this.visibilityListenerBound = true;
      document.addEventListener('visibilitychange', () => {
        this.mutedByVisibility = document.hidden;
        this.syncGain();
      });
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number, kind: 'pink' | 'brown'): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.2;
      }
      return buffer;
    }

    // Paul Kellet pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private syncGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target =
      this.currentId === 'off' || this.mutedByVisibility
        ? 0
        : Math.max(0, Math.min(0.42, this.volume * 0.36));
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, 0.16);
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.syncGain();
  }

  public setAmbient(id: AmbientSoundId, enabled: boolean, volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    const effectiveId: AmbientSoundId = enabled ? id : 'off';

    if (effectiveId === 'off') {
      this.currentId = 'off';
      if (this.current) {
        const old = this.current;
        this.current = null;
        this.syncGain();
        window.setTimeout(() => old.stop(), 320);
      }
      return;
    }

    if (this.currentId === effectiveId && this.current) {
      this.syncGain();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (this.current) {
      const old = this.current;
      this.current = null;
      old.stop();
    }

    this.currentId = effectiveId;
    this.current = this.buildSession(ctx, this.masterGain, effectiveId);
    this.syncGain();
  }

  public stop(): void {
    this.currentId = 'off';
    if (this.current) {
      const old = this.current;
      this.current = null;
      old.stop();
    }
    this.syncGain();
  }

  private buildSession(
    ctx: AudioContext,
    dest: AudioNode,
    id: Exclude<AmbientSoundId, 'off'>,
  ): AmbientSession {
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.001, ctx.currentTime);
    bus.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.45);
    bus.connect(dest);

    const stopCallbacks: Array<() => void> = [];
    const timers: number[] = [];

    const addLoopNoise = (kind: 'pink' | 'brown', seconds = 3.2): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, seconds, kind);
      src.loop = true;
      src.start();
      stopCallbacks.push(() => {
        try {
          src.stop();
          src.disconnect();
        } catch {
          // ignore
        }
      });
      return src;
    };

    if (id === 'rain') {
      const src = addLoopNoise('pink', 4);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 260;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 600;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();
      stopCallbacks.push(() => {
        try {
          lfo.stop();
        } catch {
          // ignore
        }
      });

      const body = ctx.createGain();
      body.gain.value = 0.85;
      src.connect(hp);
      hp.connect(lp);
      lp.connect(body);
      body.connect(bus);

      // Gentle window-pane drip pings
      const dripTimer = window.setInterval(() => {
        if (ctx.state !== 'running' || document.hidden) return;
        if (Math.random() > 0.55) return;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const base = 780 + Math.random() * 680;
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 0.62, t + 0.08);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.11);
      }, 650);
      timers.push(dripTimer);
    } else if (id === 'fireplace') {
      const rumble = addLoopNoise('brown', 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 380;
      const g = ctx.createGain();
      g.gain.value = 1.1;
      rumble.connect(lp);
      lp.connect(g);
      g.connect(bus);

      const crackleNoise = this.createNoiseBuffer(ctx, 0.08, 'pink');
      const crackleTimer = window.setInterval(() => {
        if (ctx.state !== 'running' || document.hidden) return;
        if (Math.random() > 0.62) return;
        const t = ctx.currentTime;
        const pop = ctx.createBufferSource();
        pop.buffer = crackleNoise;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1400 + Math.random() * 2600;
        bp.Q.value = 2.4;
        const pg = ctx.createGain();
        const peak = 0.08 + Math.random() * 0.16;
        pg.gain.setValueAtTime(0.001, t);
        pg.gain.linearRampToValueAtTime(peak, t + 0.004);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.045 + Math.random() * 0.03);
        pop.connect(bp);
        bp.connect(pg);
        pg.connect(bus);
        pop.start(t);
        pop.stop(t + 0.09);
      }, 320);
      timers.push(crackleTimer);
    } else if (id === 'night') {
      const breeze = addLoopNoise('brown', 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      const bg = ctx.createGain();
      bg.gain.value = 0.55;
      breeze.connect(lp);
      lp.connect(bg);
      bg.connect(bus);

      // Gentle rhythmic crickets
      const cricketTimer = window.setInterval(() => {
        if (ctx.state !== 'running' || document.hidden) return;
        const t = ctx.currentTime;
        const freq = Math.random() > 0.5 ? 3680 : 3980;
        const chirps = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < chirps; i++) {
          const offset = i * 0.075;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t + offset);
          g.gain.setValueAtTime(0.0005, t + offset);
          g.gain.linearRampToValueAtTime(0.022, t + offset + 0.014);
          g.gain.exponentialRampToValueAtTime(0.0005, t + offset + 0.056);
          osc.connect(g);
          g.connect(bus);
          osc.start(t + offset);
          osc.stop(t + offset + 0.065);
        }
      }, 1650);
      timers.push(cricketTimer);
    } else if (id === 'library') {
      const room = addLoopNoise('brown', 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const rg = ctx.createGain();
      rg.gain.value = 0.48;
      room.connect(lp);
      lp.connect(rg);
      rg.connect(bus);

      // Soft wooden study clock tick
      let tickFlip = false;
      const tickTimer = window.setInterval(() => {
        if (ctx.state !== 'running' || document.hidden) return;
        tickFlip = !tickFlip;
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(tickFlip ? 920 : 760, t);
        osc.frequency.exponentialRampToValueAtTime(220, t + 0.025);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.03, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.032);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.04);
      }, 1000);
      timers.push(tickTimer);

      // Occasional distant soft page turn
      const pageBuf = this.createNoiseBuffer(ctx, 0.35, 'pink');
      const pageTimer = window.setInterval(() => {
        if (ctx.state !== 'running' || document.hidden) return;
        if (Math.random() > 0.32) return;
        const t = ctx.currentTime;
        const ps = ctx.createBufferSource();
        ps.buffer = pageBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, t);
        bp.frequency.exponentialRampToValueAtTime(900, t + 0.28);
        bp.Q.value = 1.6;
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.001, t);
        pg.gain.linearRampToValueAtTime(0.06, t + 0.06);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        ps.connect(bp);
        bp.connect(pg);
        pg.connect(bus);
        ps.start(t);
        ps.stop(t + 0.34);
      }, 4800);
      timers.push(pageTimer);
    } else if (id === 'orbit') {
      // Warm cosmic Saturn drone chord (F2, C3, G3, A3) with gentle breathing LFO
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 540;
      lp.connect(bus);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.09;
      lfoGain.gain.value = 190;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();
      stopCallbacks.push(() => {
        try {
          lfo.stop();
        } catch {
          // ignore
        }
      });

      const freqs = [87.31, 130.81, 196.0, 220.0];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f + (idx % 2 === 0 ? -0.35 : 0.35);
        og.gain.value = idx === 0 ? 0.22 : 0.08;
        osc.connect(og);
        og.connect(lp);
        osc.start();
        stopCallbacks.push(() => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        });
      });

      // Soft starlight shimmer bed
      const air = addLoopNoise('pink', 4);
      const airBp = ctx.createBiquadFilter();
      airBp.type = 'bandpass';
      airBp.frequency.value = 980;
      airBp.Q.value = 0.7;
      const airGain = ctx.createGain();
      airGain.gain.value = 0.06;
      air.connect(airBp);
      airBp.connect(airGain);
      airGain.connect(bus);
    }

    return {
      id,
      stop: () => {
        timers.forEach((t) => window.clearInterval(t));
        const now = ctx.currentTime;
        bus.gain.cancelScheduledValues(now);
        bus.gain.setTargetAtTime(0.0001, now, 0.08);
        window.setTimeout(() => {
          stopCallbacks.forEach((cb) => cb());
          try {
            bus.disconnect();
          } catch {
            // ignore
          }
        }, 280);
      },
    };
  }
}

export const ambientAudio = new AmbientAudioEngine();
