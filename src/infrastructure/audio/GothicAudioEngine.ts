/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Pure Web Audio API procedural sound & ambience synthesizer.
 * Zero external audio files, lazy first-gesture AudioContext unlock,
 * synthesized dark cathedral convolution reverb, safe in headless Chromium.
 */

export type AudioSkyStage = 'grace' | 'gaze' | 'pruning';

export type GothicRiteAudioKind =
  | 'pulse'
  | 'heal'
  | 'projectile'
  | 'aoe_shatter'
  | 'poise_buff'
  | 'blink_slash'
  | 'rite_bell_pulse'
  | 'rite_golden_mend'
  | 'rite_starlight_lance'
  | 'rite_veil_shatter'
  | 'rite_iron_vow'
  | 'rite_veil_step';

interface AmbientBedNodes {
  windSrc: AudioBufferSourceNode;
  windGain: GainNode;
  rainSrc: AudioBufferSourceNode;
  rainGain: GainNode;
  alarmOsc: OscillatorNode;
  alarmLfo: OscillatorNode;
  alarmGain: GainNode;
}

type AudioContextConstructor = typeof AudioContext;

function resolveAudioContextCtor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextConstructor;
    webkitAudioContext?: AudioContextConstructor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class GothicAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambience: AmbientBedNodes | null = null;

  private muted = false;
  private masterVolume = 0.72;
  private skyStage: AudioSkyStage = 'grace';
  private ambienceStarted = false;
  private disposed = false;

  /**
   * Lazily initializes or resumes the AudioContext.
   * Safe to invoke from any click/keydown handler or before playing a sound.
   */
  public unlock(): boolean {
    if (this.disposed) return false;
    try {
      if (!this.ctx) {
        const Ctor = resolveAudioContextCtor();
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.setupGraph(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Headless / autoplay-restricted contexts stay silently suspended.
        });
      }
      if (!this.ambienceStarted && this.ctx.state === 'running') {
        this.ensureAmbienceBed();
        this.applySkyAmbienceLevels();
      }
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  /** Attaches a one-time window pointerdown/keydown listener to unlock audio cleanly on first gesture. */
  public attachAutoUnlock(): () => void {
    if (typeof window === 'undefined') return () => undefined;
    const handler = (): void => {
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        this.ensureAmbienceBed();
        this.applySkyAmbienceLevels();
        window.removeEventListener('pointerdown', handler);
        window.removeEventListener('keydown', handler);
      }
    };
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyMasterGain();
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    this.applyMasterGain();
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const target = this.muted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.025);
    } catch {
      // Ignore closed/suspended context errors
    }
  }

  private setupGraph(ctx: AudioContext): void {
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.masterVolume;
    master.connect(ctx.destination);
    this.masterGain = master;

    const dry = ctx.createGain();
    dry.gain.value = 0.88;
    dry.connect(master);
    this.dryBus = dry;

    // Synthesized dark cathedral stereo convolution impulse response (2.1s cavernous decay)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createCathedralImpulse(ctx, 2.1, 3.2);
    const wetReturn = ctx.createGain();
    wetReturn.gain.value = 0.42;
    convolver.connect(wetReturn);
    wetReturn.connect(master);
    this.reverbBus = convolver;
    this.reverbReturn = wetReturn;

    // Reusable deterministic 2-second white noise buffer
    this.noiseBuffer = this.createNoiseBuffer(ctx, 2.0);
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x5f3759df;
    for (let i = 0; i < length; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private createCathedralImpulse(ctx: AudioContext, durationSec: number, decay: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = impulse.getChannelData(ch);
      let seed = ch === 0 ? 0x13579bdf : 0x2468ace1;
      let lp = 0;
      for (let i = 0; i < length; i += 1) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = (seed / 0xffffffff) * 2 - 1;
        // Dark gothic stone damping: progressively low-pass early-to-late tail
        const t = i / length;
        const alpha = 0.32 - t * 0.24;
        lp = lp + alpha * (white - lp);
        const env = Math.pow(1 - t, decay);
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  private ready(): AudioContext | null {
    if (this.disposed || this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.dryBus || !this.reverbBus) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
      return null;
    }
    return this.ctx;
  }

  private route(node: AudioNode, wetAmount = 0.35): void {
    if (!this.ctx || !this.dryBus || !this.reverbBus) return;
    node.connect(this.dryBus);
    if (wetAmount > 0) {
      const send = this.ctx.createGain();
      send.gain.value = wetAmount;
      node.connect(send);
      send.connect(this.reverbBus);
    }
  }

  /**
   * FM Cathedral Bell toll routed heavily through dark convolution reverb.
   */
  public playBellToll(pitchMultiplier = 1.0): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const baseFreq = 196 * Math.max(0.4, Math.min(2.2, pitchMultiplier)); // G3 cathedral bronze
      // Classical minor-third cathedral bell partial series
      const partials: ReadonlyArray<readonly [number, number, number]> = [
        [0.5, 0.24, 3.2], // Hum tone
        [1.0, 0.32, 2.7], // Prime
        [1.183, 0.22, 2.2], // Minor third tierce
        [1.506, 0.16, 1.8], // Quint
        [2.0, 0.14, 1.5], // Nominal
        [2.756, 0.08, 1.0], // High metallic shimmer
      ];

      const bellOut = ctx.createGain();
      bellOut.gain.setValueAtTime(0.68, now);
      this.route(bellOut, 0.85);

      // Subtle FM clapper modulation on prime
      const modOsc = ctx.createOscillator();
      const modGain = ctx.createGain();
      modOsc.frequency.setValueAtTime(baseFreq * 2.41, now);
      modGain.gain.setValueAtTime(baseFreq * 1.4, now);
      modGain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);
      modOsc.connect(modGain);
      modOsc.start(now);
      modOsc.stop(now + 0.4);

      for (const [ratio, amp, dur] of partials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * ratio, now);
        if (ratio === 1.0 || ratio === 2.0) {
          modGain.connect(osc.frequency);
        }
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(amp, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(bellOut);
        osc.start(now);
        osc.stop(now + dur + 0.05);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Weapon swing whoosh + subtle steel air-cut resonance.
   */
  public playSlash(weight: 'light' | 'heavy'): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      const dur = weight === 'heavy' ? 0.28 : 0.14;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = weight === 'heavy' ? 1.8 : 2.6;
      filter.frequency.setValueAtTime(weight === 'heavy' ? 920 : 1900, now);
      filter.frequency.exponentialRampToValueAtTime(weight === 'heavy' ? 210 : 480, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(weight === 'heavy' ? 0.42 : 0.26, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      this.route(gain, 0.22);
      src.start(now);
      src.stop(now + dur + 0.03);

      // Subtle blade ring overtone
      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(weight === 'heavy' ? 320 : 780, now);
      ring.frequency.exponentialRampToValueAtTime(weight === 'heavy' ? 110 : 340, now + dur * 0.8);
      ringGain.gain.setValueAtTime(weight === 'heavy' ? 0.1 : 0.05, now);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.85);
      ring.connect(ringGain);
      this.route(ringGain, 0.18);
      ring.start(now);
      ring.stop(now + dur);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Impact strike feedback (amplified metallic crunch & low punch on critical hits).
   */
  public playHit(isCrit: boolean): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      // Low body impact thud
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(isCrit ? 165 : 135, now);
      osc.frequency.exponentialRampToValueAtTime(isCrit ? 36 : 46, now + (isCrit ? 0.22 : 0.12));
      g.gain.setValueAtTime(isCrit ? 0.46 : 0.3, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (isCrit ? 0.24 : 0.13));
      osc.connect(g);
      this.route(g, isCrit ? 0.35 : 0.18);
      osc.start(now);
      osc.stop(now + 0.26);

      // Crisp armor-cut noise snap
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isCrit ? 1400 : 950, now);
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isCrit ? 0.32 : 0.2, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      src.connect(bp);
      bp.connect(ng);
      this.route(ng, 0.2);
      src.start(now);
      src.stop(now + 0.11);

      if (isCrit) {
        // High crystalline crit chime accent
        const chime = ctx.createOscillator();
        const cg = ctx.createGain();
        chime.type = 'triangle';
        chime.frequency.setValueAtTime(1760, now);
        chime.frequency.exponentialRampToValueAtTime(1320, now + 0.28);
        cg.gain.setValueAtTime(0.16, now);
        cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
        chime.connect(cg);
        this.route(cg, 0.55);
        chime.start(now);
        chime.stop(now + 0.32);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * High metallic steel-on-steel precision Deflect ring clang.
   */
  public playDeflect(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const clangOut = ctx.createGain();
      clangOut.gain.value = 0.55;
      this.route(clangOut, 0.52);

      const freqs: ReadonlyArray<readonly [number, number, number]> = [
        [1820, 0.28, 0.42],
        [2690, 0.22, 0.36],
        [3540, 0.16, 0.28],
        [4620, 0.1, 0.2],
      ];
      for (const [f, amp, dur] of freqs) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = f > 3000 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 0.96, now + dur);
        gain.gain.setValueAtTime(amp, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(clangOut);
        osc.start(now);
        osc.stop(now + dur + 0.03);
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Damped heavy iron guard block.
   */
  public playGuardBlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(640, now);
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(lp);
      lp.connect(gain);
      this.route(gain, 0.25);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Quick dodge cloak/wind whoosh.
   */
  public playDodge(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(680, now);
      lp.frequency.exponentialRampToValueAtTime(240, now + 0.15);
      lp.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      src.connect(lp);
      lp.connect(gain);
      this.route(gain, 0.14);
      src.start(now);
      src.stop(now + 0.18);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Iconic V4.0 Veil-Break audio signature:
   * 1) Crystalline glass-shatter noise burst + staggered high-frequency shard tinkles
   * 2) Descending mechanical servo whine (WARDEN-04 hologram collapse)
   * 3) Deep cavernous sub-bass impact drop!
   */
  public playVeilBreak(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;

      // 1a. Highpass glass shatter burst
      const shatterSrc = ctx.createBufferSource();
      shatterSrc.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, now);
      const shatterGain = ctx.createGain();
      shatterGain.gain.setValueAtTime(0.46, now);
      shatterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      shatterSrc.connect(hp);
      hp.connect(shatterGain);
      this.route(shatterGain, 0.65);
      shatterSrc.start(now);
      shatterSrc.stop(now + 0.46);

      // 1b. Staggered crystalline golden-glass shard tinkles
      const shardFreqs = [3420, 4280, 5190, 3890, 6120, 4740, 5680, 3150];
      shardFreqs.forEach((freq, idx) => {
        const delay = idx * 0.032;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + delay);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + delay + 0.16);
        g.gain.setValueAtTime(0.09, now + delay);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.17);
        osc.connect(g);
        this.route(g, 0.72);
        osc.start(now + delay);
        osc.stop(now + delay + 0.19);
      });

      // 2. Descending mechanical servo power-down whine
      const servo = ctx.createOscillator();
      const servoFilter = ctx.createBiquadFilter();
      const servoGain = ctx.createGain();
      servo.type = 'sawtooth';
      servo.frequency.setValueAtTime(1420, now + 0.03);
      servo.frequency.exponentialRampToValueAtTime(170, now + 0.68);
      servoFilter.type = 'bandpass';
      servoFilter.frequency.setValueAtTime(1500, now + 0.03);
      servoFilter.frequency.exponentialRampToValueAtTime(280, now + 0.68);
      servoFilter.Q.value = 3.8;
      servoGain.gain.setValueAtTime(0.001, now);
      servoGain.gain.linearRampToValueAtTime(0.24, now + 0.06);
      servoGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      servo.connect(servoFilter);
      servoFilter.connect(servoGain);
      this.route(servoGain, 0.45);
      servo.start(now + 0.02);
      servo.stop(now + 0.75);

      // 3. Sub-bass impact drop
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.55);
      subGain.gain.setValueAtTime(0.62, now);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      sub.connect(subGain);
      this.route(subGain, 0.55);
      sub.start(now);
      sub.stop(now + 0.64);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Procedural Rite & Miracle cast audio for all 6 V4.0 starting classes.
   */
  public playRite(kind: GothicRiteAudioKind): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      switch (kind) {
        case 'pulse':
        case 'rite_bell_pulse': {
          this.playBellToll(1.35);
          const ping = ctx.createOscillator();
          const g = ctx.createGain();
          ping.type = 'sine';
          ping.frequency.setValueAtTime(880, now);
          ping.frequency.exponentialRampToValueAtTime(320, now + 0.25);
          g.gain.setValueAtTime(0.18, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
          ping.connect(g);
          this.route(g, 0.6);
          ping.start(now);
          ping.stop(now + 0.3);
          break;
        }
        case 'heal':
        case 'rite_golden_mend': {
          // Warm cathedral choral triad swell (D4 - A4 - D5)
          const notes = [293.66, 440, 587.33];
          notes.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const g = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now + i * 0.05);
            g.gain.setValueAtTime(0.001, now + i * 0.05);
            g.gain.linearRampToValueAtTime(0.12, now + i * 0.05 + 0.14);
            g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
            osc.connect(g);
            this.route(g, 0.78);
            osc.start(now + i * 0.05);
            osc.stop(now + 0.9);
          });
          break;
        }
        case 'projectile':
        case 'rite_starlight_lance': {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(1560, now);
          osc.frequency.exponentialRampToValueAtTime(620, now + 0.24);
          g.gain.setValueAtTime(0.24, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
          osc.connect(g);
          this.route(g, 0.55);
          osc.start(now);
          osc.stop(now + 0.28);
          break;
        }
        case 'aoe_shatter':
        case 'rite_veil_shatter': {
          const boom = ctx.createOscillator();
          const bg = ctx.createGain();
          boom.type = 'sawtooth';
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(980, now);
          lp.frequency.exponentialRampToValueAtTime(140, now + 0.45);
          boom.frequency.setValueAtTime(145, now);
          boom.frequency.exponentialRampToValueAtTime(42, now + 0.45);
          bg.gain.setValueAtTime(0.38, now);
          bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
          boom.connect(lp);
          lp.connect(bg);
          this.route(bg, 0.65);
          boom.start(now);
          boom.stop(now + 0.5);
          break;
        }
        case 'poise_buff':
        case 'rite_iron_vow': {
          // Grounding anvil strike + low brass hum
          const anvil = ctx.createOscillator();
          const ag = ctx.createGain();
          anvil.type = 'triangle';
          anvil.frequency.setValueAtTime(420, now);
          anvil.frequency.exponentialRampToValueAtTime(110, now + 0.36);
          ag.gain.setValueAtTime(0.3, now);
          ag.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
          anvil.connect(ag);
          this.route(ag, 0.6);
          anvil.start(now);
          anvil.stop(now + 0.42);
          break;
        }
        case 'blink_slash':
        case 'rite_veil_step': {
          this.playDodge();
          const zip = ctx.createOscillator();
          const zg = ctx.createGain();
          zip.type = 'sine';
          zip.frequency.setValueAtTime(520, now);
          zip.frequency.exponentialRampToValueAtTime(1920, now + 0.14);
          zg.gain.setValueAtTime(0.2, now);
          zg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          zip.connect(zg);
          this.route(zg, 0.45);
          zip.start(now);
          zip.stop(now + 0.2);
          break;
        }
      }
    } catch {
      // Safe no-op
    }
  }

  /**
   * Enemy attack telegraph lock-on warning chime.
   */
  public playEnemyTelegraph(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(990, now + 0.16);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      this.route(g, 0.45);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Auriel Phase 2 transition: 60Hz dark gothic pipe-organ swell + metallic relay engagement.
   */
  public playBossPhase2(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = [60, 120, 142.8, 180, 240];
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, now);
      lp.frequency.linearRampToValueAtTime(1450, now + 0.9);
      lp.frequency.exponentialRampToValueAtTime(380, now + 2.2);
      this.route(lp, 0.85);

      for (const f of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.1, now + 0.35);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
        osc.connect(g);
        g.connect(lp);
        osc.start(now);
        osc.stop(now + 2.4);
      }
      this.playBellToll(0.75);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Heavy iron cargo lift / Firelink shortcut elevator rumble + chain click.
   */
  public playLiftMove(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(220, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      src.connect(lp);
      lp.connect(g);
      this.route(g, 0.45);
      src.start(now);
      src.stop(now + 0.75);

      // Metallic chain latch clack
      const clack = ctx.createOscillator();
      const cg = ctx.createGain();
      clack.type = 'square';
      clack.frequency.setValueAtTime(310, now);
      clack.frequency.exponentialRampToValueAtTime(125, now + 0.08);
      cg.gain.setValueAtTime(0.16, now);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
      clack.connect(cg);
      this.route(cg, 0.3);
      clack.start(now);
      clack.stop(now + 0.1);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Astrolabe diagnostic tier unlock: brass cathedral chime arpeggio shifting into cyan telemetry harmonics.
   */
  public playTierUnlock(): void {
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [392, 523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const start = now + i * 0.095;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = i >= 3 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.16, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.75);
        osc.connect(g);
        this.route(g, 0.75);
        osc.start(start);
        osc.stop(start + 0.8);
      });
    } catch {
      // Safe no-op
    }
  }

  /**
   * Sets the continuous SkyAlert environmental ambience bed:
   * - `grace`: low cavernous cathedral wind drone
   * - `gaze`: filtered artificial rainstorm hiss + wind
   * - `pruning`: storm hiss + slow ominous low orbital alarm pulse
   */
  public setSkyAmbience(stage: AudioSkyStage): void {
    this.skyStage = stage;
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.ensureAmbienceBed();
    this.applySkyAmbienceLevels();
  }

  private ensureAmbienceBed(): void {
    if (this.ambienceStarted || !this.ctx || !this.noiseBuffer || !this.dryBus) return;
    try {
      const ctx = this.ctx;

      // 1. Low cavernous wind bed
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 185;
      windFilter.Q.value = 2.4;
      const windGain = ctx.createGain();
      windGain.gain.value = 0.0001;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      this.route(windGain, 0.45);
      windSrc.start();

      // 2. Filtered rain hiss bed
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1650;
      rainFilter.Q.value = 0.65;
      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0001;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      this.route(rainGain, 0.25);
      rainSrc.start();

      // 3. Low orbital pruning alarm pulse (AM-modulated 92Hz tone)
      const alarmOsc = ctx.createOscillator();
      alarmOsc.type = 'triangle';
      alarmOsc.frequency.value = 92;
      const alarmModGain = ctx.createGain();
      alarmModGain.gain.value = 0.5;
      const alarmLfo = ctx.createOscillator();
      alarmLfo.type = 'sine';
      alarmLfo.frequency.value = 0.5; // 2-second slow ominous orbital pulse
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.45;
      alarmLfo.connect(lfoDepth);
      lfoDepth.connect(alarmModGain.gain);

      const alarmGain = ctx.createGain();
      alarmGain.gain.value = 0.0001;
      alarmOsc.connect(alarmModGain);
      alarmModGain.connect(alarmGain);
      this.route(alarmGain, 0.5);
      alarmOsc.start();
      alarmLfo.start();

      this.ambience = {
        windSrc,
        windGain,
        rainSrc,
        rainGain,
        alarmOsc,
        alarmLfo,
        alarmGain,
      };
      this.ambienceStarted = true;
    } catch {
      // Safe no-op in headless/restricted environments
    }
  }

  private applySkyAmbienceLevels(): void {
    if (!this.ctx || !this.ambience) return;
    try {
      const now = this.ctx.currentTime;
      const windLevel = this.skyStage === 'grace' ? 0.055 : 0.085;
      const rainLevel = this.skyStage === 'grace' ? 0.0001 : this.skyStage === 'gaze' ? 0.068 : 0.05;
      const alarmLevel = this.skyStage === 'pruning' ? 0.075 : 0.0001;

      this.ambience.windGain.gain.setTargetAtTime(windLevel, now, 0.35);
      this.ambience.rainGain.gain.setTargetAtTime(rainLevel, now, 0.35);
      this.ambience.alarmGain.gain.setTargetAtTime(alarmLevel, now, 0.35);
    } catch {
      // Safe no-op
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      if (this.ambience) {
        this.ambience.windSrc.stop();
        this.ambience.rainSrc.stop();
        this.ambience.alarmOsc.stop();
        this.ambience.alarmLfo.stop();
        this.ambience = null;
      }
      this.reverbReturn?.disconnect();
      this.reverbBus?.disconnect();
      this.dryBus?.disconnect();
      this.masterGain?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // Safe no-op
    } finally {
      this.ctx = null;
      this.ambienceStarted = false;
    }
  }
}
