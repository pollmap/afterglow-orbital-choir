/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Pure Web Audio API dark gothic orchestral/choir/pipe-organ BGM sequencer
 * & layered spatial combat/UI sound synthesizer.
 * Zero external audio files, suspended-context BGM queuing, synchronous telemetry.
 */

export type AudioSkyStage = 'grace' | 'gaze' | 'pruning';

export type MusicTrackId =
  | 'title'
  | 'bellwether'
  | 'causeway'
  | 'cistern'
  | 'cloister'
  | 'meridian'
  | 'spire'
  | 'boss_p1'
  | 'boss_p2_veil_break'
  | 'victory';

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
  | 'rite_veil_step'
  | 'rite_cistern_ward'
  | 'rite_prism_volley'
  | 'rite_sunburst_cleave'
  | 'rite_abyssal_choir';

export interface BgmTransitionRecord {
  readonly track: MusicTrackId;
  readonly timestampMs: number;
}

export interface AudioTelemetrySnapshot {
  readonly currentBgm: MusicTrackId | null;
  readonly bgmTransitions: readonly BgmTransitionRecord[];
  readonly lastSfx: string | null;
  readonly sfxCount: number;
  readonly sfxHistory: readonly string[];
  readonly muted: boolean;
  readonly contextState: string;
}

interface AmbientBedNodes {
  windSrc: AudioBufferSourceNode;
  windGain: GainNode;
  rainSrc: AudioBufferSourceNode;
  rainGain: GainNode;
  alarmOsc: OscillatorNode;
  alarmLfo: OscillatorNode;
  alarmGain: GainNode;
}

interface TrackVoiceSpec {
  readonly stepSec: number;
  readonly bassRootsHz: readonly number[];
  readonly chordsHz: readonly (readonly number[])[];
  readonly ostinatoHz: readonly number[];
  readonly vowel: 'oh' | 'ah';
  readonly filterHz: number;
  readonly bellOnBarStart: boolean;
  readonly percussion: 'none' | 'slow_pulse' | 'boss_timpani';
  readonly telemetryPulse: boolean;
  readonly gainLevel: number;
}

const TRACK_SPECS: Readonly<Record<MusicTrackId, TrackVoiceSpec>> = {
  title: {
    stepSec: 0.72,
    bassRootsHz: [65.41, 61.74, 58.27, 49.0], // C2 -> B1 -> Bb1 -> G1
    chordsHz: [
      [130.81, 155.56, 196.0], // Cm
      [123.47, 146.83, 196.0], // G/B
      [116.54, 146.83, 174.61], // Bb
      [98.0, 123.47, 146.83], // G
    ],
    ostinatoHz: [261.63, 311.13, 392.0, 311.13, 293.66, 261.63, 233.08, 196.0],
    vowel: 'oh',
    filterHz: 780,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.34,
  },
  bellwether: {
    stepSec: 0.75,
    bassRootsHz: [73.42, 65.41, 69.3, 55.0], // D2 -> C2 -> C#2/A1 -> A1
    chordsHz: [
      [146.83, 174.61, 220.0], // Dm
      [130.81, 164.81, 196.0], // C
      [116.54, 146.83, 174.61], // Bb
      [110.0, 138.59, 164.81], // A
    ],
    ostinatoHz: [293.66, 349.23, 440.0, 349.23, 329.63, 293.66, 261.63, 220.0],
    vowel: 'oh',
    filterHz: 720,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.3,
  },
  causeway: {
    stepSec: 0.6,
    bassRootsHz: [65.41, 65.41, 69.3, 58.27],
    chordsHz: [
      [130.81, 155.56, 196.0],
      [130.81, 164.81, 207.65],
      [138.59, 164.81, 207.65],
      [116.54, 146.83, 174.61],
    ],
    ostinatoHz: [261.63, 311.13, 392.0, 415.3, 392.0, 311.13, 277.18, 261.63],
    vowel: 'oh',
    filterHz: 860,
    bellOnBarStart: true,
    percussion: 'slow_pulse',
    telemetryPulse: false,
    gainLevel: 0.32,
  },
  cistern: {
    stepSec: 0.8,
    bassRootsHz: [55.0, 58.27, 51.91, 49.0], // Deep A1 Phrygian
    chordsHz: [
      [110.0, 130.81, 164.81],
      [116.54, 146.83, 174.61],
      [103.83, 130.81, 155.56],
      [98.0, 123.47, 146.83],
    ],
    ostinatoHz: [220.0, 233.08, 261.63, 220.0, 196.0, 174.61, 164.81, 146.83],
    vowel: 'oh',
    filterHz: 560,
    bellOnBarStart: false,
    percussion: 'slow_pulse',
    telemetryPulse: false,
    gainLevel: 0.33,
  },
  cloister: {
    stepSec: 0.68,
    bassRootsHz: [82.41, 77.78, 73.42, 65.41], // E2 ethereal minor
    chordsHz: [
      [164.81, 196.0, 246.94], // Em
      [155.56, 196.0, 233.08], // Eb+
      [146.83, 185.0, 220.0], // D
      [130.81, 164.81, 196.0], // C
    ],
    ostinatoHz: [329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 369.99, 329.63],
    vowel: 'ah',
    filterHz: 1120,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.31,
  },
  meridian: {
    stepSec: 0.56,
    bassRootsHz: [61.74, 65.41, 58.27, 55.0], // B1 -> C2 -> Bb1 -> A1
    chordsHz: [
      [123.47, 146.83, 185.0],
      [130.81, 164.81, 196.0],
      [116.54, 146.83, 174.61],
      [110.0, 138.59, 164.81],
    ],
    ostinatoHz: [246.94, 293.66, 369.99, 293.66, 261.63, 329.63, 293.66, 246.94],
    vowel: 'ah',
    filterHz: 940,
    bellOnBarStart: true,
    percussion: 'slow_pulse',
    telemetryPulse: false,
    gainLevel: 0.33,
  },
  spire: {
    stepSec: 0.54,
    bassRootsHz: [73.42, 69.3, 65.41, 58.27],
    chordsHz: [
      [146.83, 174.61, 220.0, 277.18],
      [138.59, 174.61, 207.65, 261.63],
      [130.81, 155.56, 196.0, 246.94],
      [116.54, 146.83, 174.61, 220.0],
    ],
    ostinatoHz: [293.66, 349.23, 440.0, 554.37, 440.0, 392.0, 349.23, 293.66],
    vowel: 'ah',
    filterHz: 1180,
    bellOnBarStart: true,
    percussion: 'slow_pulse',
    telemetryPulse: false,
    gainLevel: 0.35,
  },
  boss_p1: {
    stepSec: 0.36,
    bassRootsHz: [65.41, 65.41, 69.3, 61.74], // Urgent C minor / Phrygian ostinato
    chordsHz: [
      [130.81, 155.56, 196.0],
      [130.81, 155.56, 207.65],
      [138.59, 164.81, 207.65],
      [123.47, 146.83, 196.0],
    ],
    ostinatoHz: [261.63, 311.13, 392.0, 311.13, 415.3, 392.0, 311.13, 246.94],
    vowel: 'ah',
    filterHz: 1350,
    bellOnBarStart: true,
    percussion: 'boss_timpani',
    telemetryPulse: false,
    gainLevel: 0.4,
  },
  boss_p2_veil_break: {
    stepSec: 0.28,
    bassRootsHz: [60.0, 63.5, 60.0, 56.7], // 60Hz mechanical/orbital tension
    chordsHz: [
      [120.0, 146.83, 180.0, 233.08],
      [127.0, 155.56, 190.5, 246.94],
      [120.0, 142.8, 180.0, 220.0],
      [113.4, 138.59, 174.61, 207.65],
    ],
    ostinatoHz: [480.0, 587.33, 720.0, 622.25, 480.0, 554.37, 698.46, 440.0],
    vowel: 'ah',
    filterHz: 1850,
    bellOnBarStart: true,
    percussion: 'boss_timpani',
    telemetryPulse: true,
    gainLevel: 0.42,
  },
  victory: {
    stepSec: 0.78,
    bassRootsHz: [73.42, 82.41, 87.31, 98.0], // Resolving D minor -> G major cathedral cadence
    chordsHz: [
      [146.83, 174.61, 220.0],
      [164.81, 196.0, 246.94],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ],
    ostinatoHz: [293.66, 349.23, 440.0, 587.33, 523.25, 493.88, 440.0, 392.0],
    vowel: 'oh',
    filterHz: 960,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.34,
  },
};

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
  private limiterNode: DynamicsCompressorNode | null = null;
  private bgmBus: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private dryBus: GainNode | null = null;
  private reverbBus: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambience: AmbientBedNodes | null = null;

  private muted = false;
  private masterVolume = 0.72;
  private skyStage: AudioSkyStage = 'grace';
  private ambienceStarted = false;
  private disposed = false;

  // BGM state & suspended-context queue
  private desiredTrack: MusicTrackId | null = null;
  private activePlayingTrack: MusicTrackId | null = null;
  private currentTrackGain: GainNode | null = null;
  private readonly fadingGains = new Set<GainNode>();
  private readonly activeBgmNodes = new Set<AudioNode>();
  private bgmStepTimer: number | null = null;
  private bgmStepIndex = 0;
  private stateChangeBoundCtx: AudioContext | null = null;
  private stateChangeListener: (() => void) | null = null;

  // Cue debounce timestamps (ms)
  private lastUiHoverAtMs = -1000;
  private lastFootstepAtMs = -1000;

  // Telemetry state
  private currentBgmTelemetry: MusicTrackId | null = null;
  private readonly bgmTransitions: BgmTransitionRecord[] = [];
  private lastSfx: string | null = null;
  private sfxCount = 0;
  private readonly sfxHistory: string[] = [];

  constructor() {
    this.syncTelemetry();
  }

  public getZoneMusicTrack(zone: string): MusicTrackId {
    const norm = zone.trim().toUpperCase();
    switch (norm) {
      case 'BELLWETHER':
        return 'bellwether';
      case 'OUTER_CAUSEWAY':
      case 'CAUSEWAY':
        return 'causeway';
      case 'SUNKEN_CISTERN':
      case 'CISTERN':
        return 'cistern';
      case 'GLASS_CLOISTER':
      case 'CLOISTER':
        return 'cloister';
      case 'ASH_MERIDIAN':
      case 'MERIDIAN':
        return 'meridian';
      case 'WHITE_SPIRE':
      case 'SPIRE':
        return 'spire';
      default:
        return 'bellwether';
    }
  }

  public getTelemetrySnapshot(): AudioTelemetrySnapshot {
    return {
      currentBgm: this.currentBgmTelemetry,
      bgmTransitions: [...this.bgmTransitions],
      lastSfx: this.lastSfx,
      sfxCount: this.sfxCount,
      sfxHistory: [...this.sfxHistory],
      muted: this.muted,
      contextState: this.ctx ? this.ctx.state : 'uninitialized',
    };
  }

  private syncTelemetry(): void {
    if (typeof window === 'undefined') return;
    (window as unknown as { __AFTERGLOW_AUDIO__?: AudioTelemetrySnapshot }).__AFTERGLOW_AUDIO__ =
      Object.freeze(this.getTelemetrySnapshot());
  }

  private recordSfx(name: string): void {
    this.lastSfx = name;
    this.sfxCount += 1;
    this.sfxHistory.push(name);
    if (this.sfxHistory.length > 50) {
      this.sfxHistory.splice(0, this.sfxHistory.length - 50);
    }
    this.syncTelemetry();
  }

  private nowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }

  private isContextSuspended(ctx: AudioContext): boolean {
    const st = ctx.state as string;
    return st === 'suspended' || st === 'interrupted';
  }

  private onContextRunning(): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    if (!this.ambienceStarted) {
      this.ensureAmbienceBed();
      this.applySkyAmbienceLevels();
    }
    if (this.desiredTrack && this.activePlayingTrack !== this.desiredTrack) {
      this.startBgmLoop(this.desiredTrack, 0.8);
    }
    this.syncTelemetry();
  }

  private attachStateChangeListener(ctx: AudioContext): void {
    if (this.stateChangeBoundCtx === ctx) return;
    if (this.stateChangeBoundCtx && this.stateChangeListener) {
      this.stateChangeBoundCtx.removeEventListener('statechange', this.stateChangeListener);
    }
    const listener = (): void => {
      if (this.disposed) return;
      this.syncTelemetry();
      if (ctx.state === 'running') {
        this.onContextRunning();
      }
    };
    ctx.addEventListener('statechange', listener);
    this.stateChangeBoundCtx = ctx;
    this.stateChangeListener = listener;
  }

  /**
   * Lazily initializes or resumes the AudioContext.
   * Auto-starts ambience bed and any queued BGM track once `ctx.state === 'running'`.
   */
  public unlock(): boolean {
    if (this.disposed) return false;
    try {
      if (!this.ctx) {
        const Ctor = resolveAudioContextCtor();
        if (!Ctor) {
          this.syncTelemetry();
          return false;
        }
        this.ctx = new Ctor();
        this.setupGraph(this.ctx);
        this.attachStateChangeListener(this.ctx);
      }
      if (this.isContextSuspended(this.ctx)) {
        void this.ctx.resume().then(() => {
          this.onContextRunning();
        }).catch(() => {
          // Headless / autoplay-restricted contexts stay silently suspended.
        });
      }
      if (this.ctx.state === 'running') {
        this.onContextRunning();
      } else {
        this.syncTelemetry();
      }
      return this.ctx.state === 'running';
    } catch {
      this.syncTelemetry();
      return false;
    }
  }

  /** Attaches gesture/gamepad/visibility listeners to unlock & recover AudioContext cleanly. */
  public attachAutoUnlock(): () => void {
    if (typeof window === 'undefined') return () => undefined;

    let gpTimer: number | null = null;
    const stopGamepadPoll = (): void => {
      if (gpTimer !== null) {
        window.clearInterval(gpTimer);
        gpTimer = null;
      }
    };

    const handler = (): void => {
      if (this.disposed) return;
      if (this.ctx && this.ctx.state === 'running') {
        if (!this.ambienceStarted) {
          this.onContextRunning();
        }
        stopGamepadPoll();
        return;
      }
      this.unlock();
      if (this.ctx && this.ctx.state === 'running') {
        stopGamepadPoll();
      }
    };

    const onVisibility = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        handler();
      }
    };

    const events = [
      'pointerdown',
      'pointerup',
      'touchstart',
      'touchend',
      'keydown',
      'gamepadconnected',
    ] as const;
    for (const evt of events) {
      window.addEventListener(evt, handler, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility, { passive: true });
    }

    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      gpTimer = window.setInterval(() => {
        if (this.disposed || (this.ctx && this.ctx.state === 'running' && this.ambienceStarted)) {
          stopGamepadPoll();
          return;
        }
        try {
          const pads = navigator.getGamepads();
          for (const pad of pads) {
            if (!pad) continue;
            if (pad.buttons.some((b) => b.pressed)) {
              handler();
              break;
            }
          }
        } catch {
          // Ignore restricted gamepad access
        }
      }, 220);
    }

    return () => {
      stopGamepadPoll();
      for (const evt of events) {
        window.removeEventListener(evt, handler);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
    this.syncTelemetry();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyMasterGain();
    this.syncTelemetry();
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clamp01(volume);
    this.applyMasterGain();
    this.syncTelemetry();
  }

  public getMasterVolume(): number {
    return this.masterVolume;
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

    if (typeof ctx.createDynamicsCompressor === 'function') {
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 10;
      limiter.ratio.value = 4;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.14;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      this.limiterNode = limiter;
    } else {
      master.connect(ctx.destination);
    }
    this.masterGain = master;

    // Synthesized dark cathedral stereo convolution impulse response (2.1s cavernous decay)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createCathedralImpulse(ctx, 2.1, 3.2);
    const wetReturn = ctx.createGain();
    wetReturn.gain.value = 0.42;
    convolver.connect(wetReturn);
    wetReturn.connect(master);
    this.reverbBus = convolver;
    this.reverbReturn = wetReturn;

    // SFX dry bus
    const dry = ctx.createGain();
    dry.gain.value = 0.88;
    dry.connect(master);
    this.dryBus = dry;

    // BGM bus with warm lowpass/ducking filter + cathedral reverb send
    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = 1100;
    bgmFilter.Q.value = 0.7;

    const bgmBus = ctx.createGain();
    bgmBus.gain.value = 0.85;
    bgmBus.connect(bgmFilter);
    bgmFilter.connect(master);

    const bgmWet = ctx.createGain();
    bgmWet.gain.value = 0.36;
    bgmFilter.connect(bgmWet);
    bgmWet.connect(convolver);

    this.bgmFilter = bgmFilter;
    this.bgmBus = bgmBus;

    // Ambience bus
    const ambBus = ctx.createGain();
    ambBus.gain.value = 0.78;
    ambBus.connect(master);
    const ambWet = ctx.createGain();
    ambWet.gain.value = 0.28;
    ambBus.connect(ambWet);
    ambWet.connect(convolver);
    this.ambienceBus = ambBus;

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
        const t = i / length;
        const alpha = 0.32 - t * 0.24;
        lp = lp + alpha * (white - lp);
        const env = Math.pow(1 - t, decay);
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  /**
   * Transitions procedural BGM to `trackId` with crossfade (`fadeSec`).
   * Queues `desiredTrack` safely if `AudioContext` is suspended and always updates telemetry synchronously.
   */
  public setMusicState(trackId: MusicTrackId, fadeSec = 1.2): void {
    if (this.disposed) return;

    const changed = this.currentBgmTelemetry !== trackId;
    this.desiredTrack = trackId;
    this.currentBgmTelemetry = trackId;
    if (changed) {
      this.bgmTransitions.push({ track: trackId, timestampMs: Date.now() });
      if (this.bgmTransitions.length > 100) {
        this.bgmTransitions.splice(0, this.bgmTransitions.length - 100);
      }
    }

    if (!this.ctx) {
      this.unlock();
    } else {
      this.attachStateChangeListener(this.ctx);
    }

    this.syncTelemetry();

    if (!this.ctx || this.ctx.state !== 'running') {
      return;
    }

    if (this.activePlayingTrack !== trackId) {
      this.startBgmLoop(trackId, Math.max(0.05, fadeSec));
    }
  }

  private clearBgmTimer(): void {
    if (this.bgmStepTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmStepTimer);
      this.bgmStepTimer = null;
    }
  }

  private startBgmLoop(trackId: MusicTrackId, fadeSec: number): void {
    if (this.disposed || !this.ctx || !this.bgmBus || !this.bgmFilter) return;
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const spec = TRACK_SPECS[trackId];

    // Crossfade out previous BGM track gain
    if (this.currentTrackGain) {
      const oldGain = this.currentTrackGain;
      this.fadingGains.add(oldGain);
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
        oldGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // Ignore ramp edge cases
      }
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          this.fadingGains.delete(oldGain);
          try {
            oldGain.disconnect();
          } catch {
            // Safe no-op
          }
        }, Math.round((fadeSec + 0.15) * 1000));
      }
    }

    this.clearBgmTimer();

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(spec.gainLevel, now + fadeSec);
    trackGain.connect(this.bgmBus);
    this.currentTrackGain = trackGain;
    this.activePlayingTrack = trackId;
    this.bgmStepIndex = 0;

    try {
      this.bgmFilter.frequency.setTargetAtTime(spec.filterHz, now, Math.min(0.8, fadeSec * 0.6));
    } catch {
      // Safe no-op
    }

    // Immediate first bar + periodic step sequencer
    this.scheduleBgmStep(trackId, trackGain, spec);
    if (typeof window !== 'undefined') {
      const intervalMs = Math.max(180, Math.round(spec.stepSec * 1000));
      this.bgmStepTimer = window.setInterval(() => {
        if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
        if (this.activePlayingTrack !== trackId || this.currentTrackGain !== trackGain) return;
        this.scheduleBgmStep(trackId, trackGain, spec);
      }, intervalMs);
    }
  }

  private trackBgmNode(node: AudioNode, lifetimeMs: number): void {
    this.activeBgmNodes.add(node);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        this.activeBgmNodes.delete(node);
        try {
          node.disconnect();
        } catch {
          // Safe no-op
        }
      }, lifetimeMs);
    }
  }

  private scheduleBgmStep(
    _trackId: MusicTrackId,
    trackGain: GainNode,
    spec: TrackVoiceSpec,
  ): void {
    if (!this.ctx || this.disposed) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const step = this.bgmStepIndex;
    this.bgmStepIndex += 1;

    const barIndex = Math.floor(step / 4) % spec.bassRootsHz.length;
    const beatInBar = step % 4;
    const stepDur = spec.stepSec;

    try {
      // 1. Pipe organ bass pedal + choir formant + string ensemble at start of each 4-beat bar
      if (beatInBar === 0) {
        const barDur = stepDur * 4.15;
        const rootHz = spec.bassRootsHz[barIndex] ?? 65.41;
        const chord = spec.chordsHz[barIndex] ?? [130.81, 155.56, 196.0];

        // Pipe organ pedal (fundamental + octave + fifth)
        for (const [ratio, amp] of [
          [1, 0.28],
          [2, 0.14],
          [1.5, 0.08],
        ] as const) {
          const organOsc = ctx.createOscillator();
          const organGain = ctx.createGain();
          organOsc.type = ratio === 1 ? 'sawtooth' : 'triangle';
          organOsc.frequency.setValueAtTime(rootHz * ratio, now);
          organGain.gain.setValueAtTime(0.0001, now);
          organGain.gain.linearRampToValueAtTime(amp, now + 0.18);
          organGain.gain.setValueAtTime(amp * 0.85, now + barDur * 0.72);
          organGain.gain.exponentialRampToValueAtTime(0.0001, now + barDur);
          organOsc.connect(organGain);
          organGain.connect(trackGain);
          organOsc.start(now);
          organOsc.stop(now + barDur + 0.06);
          this.trackBgmNode(organOsc, Math.round((barDur + 0.2) * 1000));
        }

        // Detuned gothic string ensemble + vowel formant choir pad
        const f1Freq = spec.vowel === 'ah' ? 680 : 460;
        const f2Freq = spec.vowel === 'ah' ? 1140 : 820;
        const formant1 = ctx.createBiquadFilter();
        formant1.type = 'bandpass';
        formant1.frequency.setValueAtTime(f1Freq, now);
        formant1.Q.value = 2.1;

        const formant2 = ctx.createBiquadFilter();
        formant2.type = 'bandpass';
        formant2.frequency.setValueAtTime(f2Freq, now);
        formant2.Q.value = 2.6;

        const choirOut = ctx.createGain();
        choirOut.gain.setValueAtTime(0.0001, now);
        choirOut.gain.linearRampToValueAtTime(0.24, now + 0.42);
        choirOut.gain.exponentialRampToValueAtTime(0.0001, now + barDur);
        formant1.connect(choirOut);
        formant2.connect(choirOut);
        choirOut.connect(trackGain);

        for (const freq of chord) {
          for (const detune of [-7, 7]) {
            const strOsc = ctx.createOscillator();
            strOsc.type = 'sawtooth';
            strOsc.frequency.setValueAtTime(freq, now);
            strOsc.detune.setValueAtTime(detune, now);
            strOsc.connect(formant1);
            strOsc.connect(formant2);
            strOsc.start(now);
            strOsc.stop(now + barDur + 0.06);
            this.trackBgmNode(strOsc, Math.round((barDur + 0.2) * 1000));
          }
        }

        if (spec.bellOnBarStart && barIndex % 2 === 0) {
          const bellOsc = ctx.createOscillator();
          const bellGain = ctx.createGain();
          bellOsc.type = 'sine';
          bellOsc.frequency.setValueAtTime(rootHz * 6, now);
          bellGain.gain.setValueAtTime(0.0001, now);
          bellGain.gain.linearRampToValueAtTime(0.09, now + 0.015);
          bellGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(2.4, barDur));
          bellOsc.connect(bellGain);
          bellGain.connect(trackGain);
          bellOsc.start(now);
          bellOsc.stop(now + barDur);
          this.trackBgmNode(bellOsc, Math.round((barDur + 0.15) * 1000));
        }
      }

      // 2. Melodic ostinato / arpeggio pulse on every step
      const ostFreq = spec.ostinatoHz[step % spec.ostinatoHz.length] ?? 261.63;
      const ostOsc = ctx.createOscillator();
      const ostGain = ctx.createGain();
      ostOsc.type = spec.telemetryPulse ? 'square' : 'triangle';
      ostOsc.frequency.setValueAtTime(ostFreq, now);
      ostGain.gain.setValueAtTime(0.0001, now);
      ostGain.gain.linearRampToValueAtTime(spec.telemetryPulse ? 0.075 : 0.095, now + 0.03);
      ostGain.gain.exponentialRampToValueAtTime(0.0001, now + stepDur * 0.92);
      ostOsc.connect(ostGain);
      ostGain.connect(trackGain);
      ostOsc.start(now);
      ostOsc.stop(now + stepDur + 0.04);
      this.trackBgmNode(ostOsc, Math.round((stepDur + 0.15) * 1000));

      // 3. Boss timpani / slow liturgical pulse
      if (
        (spec.percussion === 'boss_timpani' && (beatInBar === 0 || beatInBar === 2 || beatInBar === 3)) ||
        (spec.percussion === 'slow_pulse' && beatInBar === 0)
      ) {
        const drumOsc = ctx.createOscillator();
        const drumGain = ctx.createGain();
        drumOsc.type = 'sine';
        const hitAmp = beatInBar === 0 ? 0.28 : 0.16;
        drumOsc.frequency.setValueAtTime(beatInBar === 0 ? 112 : 92, now);
        drumOsc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
        drumGain.gain.setValueAtTime(0.0001, now);
        drumGain.gain.linearRampToValueAtTime(hitAmp, now + 0.005);
        drumGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        drumOsc.connect(drumGain);
        drumGain.connect(trackGain);
        drumOsc.start(now);
        drumOsc.stop(now + 0.24);
        this.trackBgmNode(drumOsc, 350);
      }

      // 4. Boss P2 Veil-Break 60Hz telemetry pulse arpeggio
      if (spec.telemetryPulse) {
        const pulseOsc = ctx.createOscillator();
        const pulseGain = ctx.createGain();
        pulseOsc.type = 'sawtooth';
        pulseOsc.frequency.setValueAtTime(step % 2 === 0 ? 60 : 120, now);
        pulseGain.gain.setValueAtTime(0.0001, now);
        pulseGain.gain.linearRampToValueAtTime(0.095, now + 0.012);
        pulseGain.gain.exponentialRampToValueAtTime(0.0001, now + stepDur * 0.65);
        pulseOsc.connect(pulseGain);
        pulseGain.connect(trackGain);
        pulseOsc.start(now);
        pulseOsc.stop(now + stepDur * 0.7);
        this.trackBgmNode(pulseOsc, Math.round((stepDur + 0.15) * 1000));
      }
    } catch {
      // Safe no-op
    }
  }

  private ready(): AudioContext | null {
    if (this.disposed || this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.dryBus || !this.reverbBus) return null;
    if (this.isContextSuspended(this.ctx)) {
      void this.ctx.resume().then(() => {
        this.onContextRunning();
      }).catch(() => {});
      return null;
    }
    return this.ctx.state === 'running' ? this.ctx : null;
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
    this.recordSfx('bell_toll');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const baseFreq = 196 * Math.max(0.4, Math.min(2.2, pitchMultiplier));
      const partials: ReadonlyArray<readonly [number, number, number]> = [
        [0.5, 0.24, 3.2],
        [1.0, 0.32, 2.7],
        [1.183, 0.22, 2.2],
        [1.506, 0.16, 1.8],
        [2.0, 0.14, 1.5],
        [2.756, 0.08, 1.0],
      ];

      const bellOut = ctx.createGain();
      bellOut.gain.setValueAtTime(0.68, now);
      this.route(bellOut, 0.85);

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
    this.recordSfx(`slash_${weight}`);
    this.playSlashInternal(weight, 1.0);
  }

  /**
   * Pitch-stepped 3-hit combo slash whoosh + metallic harmonic.
   */
  public playComboSlash(comboStep: 1 | 2 | 3, weight: 'light' | 'heavy'): void {
    this.recordSfx(`combo_slash_${comboStep}_${weight}`);
    const pitchMult = comboStep === 1 ? 1.0 : comboStep === 2 ? 1.16 : 1.34;
    this.playSlashInternal(weight, pitchMult);
  }

  private playSlashInternal(weight: 'light' | 'heavy', pitchMult: number): void {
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
      filter.frequency.setValueAtTime((weight === 'heavy' ? 920 : 1900) * pitchMult, now);
      filter.frequency.exponentialRampToValueAtTime((weight === 'heavy' ? 210 : 480) * pitchMult, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(weight === 'heavy' ? 0.42 : 0.26, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      this.route(gain, 0.22);
      src.start(now);
      src.stop(now + dur + 0.03);

      const ring = ctx.createOscillator();
      const ringGain = ctx.createGain();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime((weight === 'heavy' ? 320 : 780) * pitchMult, now);
      ring.frequency.exponentialRampToValueAtTime((weight === 'heavy' ? 110 : 340) * pitchMult, now + dur * 0.8);
      ringGain.gain.setValueAtTime(weight === 'heavy' ? 0.11 : 0.06, now);
      ringGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.85);
      ring.connect(ringGain);
      this.route(ringGain, 0.18);
      ring.start(now);
      ring.stop(now + dur);
    } catch {
      // Safe no-op
    }
  }

  /** Rising brass/steel resonance hum while charging heavy attack. */
  public playHeavyCharge(): void {
    this.recordSfx('heavy_charge');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc2.type = 'triangle';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.42);
      osc2.frequency.setValueAtTime(165, now);
      osc2.frequency.exponentialRampToValueAtTime(330, now + 0.42);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(340, now);
      lp.frequency.exponentialRampToValueAtTime(1150, now + 0.42);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      this.route(g, 0.36);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.48);
      osc2.stop(now + 0.48);
    } catch {
      // Safe no-op
    }
  }

  /** High-speed air whistle + cavernous stone slam sub-thud. */
  public playPlungeImpact(): void {
    this.recordSfx('plunge_impact');
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;

      const slam = ctx.createOscillator();
      const sg = ctx.createGain();
      slam.type = 'sine';
      slam.frequency.setValueAtTime(140, now);
      slam.frequency.exponentialRampToValueAtTime(32, now + 0.38);
      sg.gain.setValueAtTime(0.58, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      slam.connect(sg);
      this.route(sg, 0.52);
      slam.start(now);
      slam.stop(now + 0.44);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.frequency.exponentialRampToValueAtTime(180, now + 0.32);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.42, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      src.connect(bp);
      bp.connect(ng);
      this.route(ng, 0.45);
      src.start(now);
      src.stop(now + 0.36);
    } catch {
      // Safe no-op
    }
  }

  /** Layered deep bell toll + piercing steel crunch + sub-bass boom on Riposte. */
  public playRiposte(): void {
    this.recordSfx('riposte');
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;

      // Sub-bass boom
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(155, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.55);
      sg.gain.setValueAtTime(0.65, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
      sub.connect(sg);
      this.route(sg, 0.58);
      sub.start(now);
      sub.stop(now + 0.6);

      // Piercing steel crunch
      const steel = ctx.createOscillator();
      const stg = ctx.createGain();
      steel.type = 'triangle';
      steel.frequency.setValueAtTime(2140, now);
      steel.frequency.exponentialRampToValueAtTime(760, now + 0.36);
      stg.gain.setValueAtTime(0.24, now);
      stg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
      steel.connect(stg);
      this.route(stg, 0.62);
      steel.start(now);
      steel.stop(now + 0.4);

      // Cathedral bell undertone (without double-counting telemetry if we invoke directly)
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(146.83, now);
      bg.gain.setValueAtTime(0.28, now);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      bell.connect(bg);
      this.route(bg, 0.8);
      bell.start(now);
      bell.stop(now + 1.45);
    } catch {
      // Safe no-op
    }
  }

  /** Low resonant posture-shatter impact. */
  public playStaggerBoom(): void {
    this.recordSfx('stagger_boom');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.45);
      g.gain.setValueAtTime(0.5, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      osc.connect(g);
      this.route(g, 0.6);
      osc.start(now);
      osc.stop(now + 0.5);
    } catch {
      // Safe no-op
    }
  }

  /** Surface-aware footstep SFX (debounced to avoid rapid WebAudio node spam). */
  public playFootstep(surface: 'stone' | 'metal' | 'water'): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastFootstepAtMs < 140) return;
    this.lastFootstepAtMs = nowMs;

    this.recordSfx(`footstep_${surface}`);
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      if (surface === 'metal') {
        filter.frequency.setValueAtTime(1320, now);
        filter.Q.value = 3.2;
      } else if (surface === 'water') {
        filter.frequency.setValueAtTime(980, now);
        filter.Q.value = 1.1;
      } else {
        filter.frequency.setValueAtTime(420, now);
        filter.Q.value = 1.5;
      }

      const g = ctx.createGain();
      const dur = surface === 'water' ? 0.12 : 0.065;
      g.gain.setValueAtTime(surface === 'water' ? 0.14 : 0.11, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(g);
      this.route(g, surface === 'metal' ? 0.28 : 0.15);
      src.start(now);
      src.stop(now + dur + 0.02);
    } catch {
      // Safe no-op
    }
  }

  public playUiHover(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastUiHoverAtMs < 65) return;
    this.lastUiHoverAtMs = nowMs;

    this.recordSfx('ui_hover');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.045);
      g.gain.setValueAtTime(0.06, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(g);
      this.route(g, 0.12);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // Safe no-op
    }
  }

  public playUiConfirm(): void {
    this.recordSfx('ui_confirm');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      for (const [freq, delay] of [
        [523.25, 0],
        [783.99, 0.045],
      ] as const) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.11, now + delay);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.18);
        osc.connect(g);
        this.route(g, 0.28);
        osc.start(now + delay);
        osc.stop(now + delay + 0.2);
      }
    } catch {
      // Safe no-op
    }
  }

  public playEquipSwap(): void {
    this.recordSfx('equip_swap');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.09);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g);
      this.route(g, 0.3);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // Safe no-op
    }
  }

  public playLevelUp(): void {
    this.recordSfx('level_up');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = [293.66, 440.0, 587.33, 880.0];
      chord.forEach((freq, idx) => {
        const start = now + idx * 0.07;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.16, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
        osc.connect(g);
        this.route(g, 0.7);
        osc.start(start);
        osc.stop(start + 0.75);
      });
    } catch {
      // Safe no-op
    }
  }

  public playFastTravel(): void {
    this.recordSfx('fast_travel');
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const sweep = ctx.createOscillator();
      const g = ctx.createGain();
      sweep.type = 'sine';
      sweep.frequency.setValueAtTime(220, now);
      sweep.frequency.exponentialRampToValueAtTime(880, now + 0.38);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
      sweep.connect(g);
      this.route(g, 0.72);
      sweep.start(now);
      sweep.stop(now + 0.55);
    } catch {
      // Safe no-op
    }
  }

  /**
   * Impact strike feedback (amplified metallic crunch & low punch on critical hits).
   */
  public playHit(isCrit: boolean): void {
    this.recordSfx(isCrit ? 'hit_crit' : 'hit_normal');
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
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
    this.recordSfx('deflect');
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

  /** Damped heavy iron guard block. */
  public playGuardBlock(): void {
    this.recordSfx('guard_block');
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

  /** Quick dodge cloak/wind whoosh. */
  public playDodge(): void {
    this.recordSfx('dodge');
    this.playDodgeInternal();
  }

  private playDodgeInternal(): void {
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

  /** Iconic V4.0 Veil-Break audio signature. */
  public playVeilBreak(): void {
    this.recordSfx('veil_break');
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;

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

  /** Procedural Rite & Miracle cast audio for all starting & unlockable rites. */
  public playRite(kind: GothicRiteAudioKind): void {
    this.recordSfx(`rite_${kind}`);
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      switch (kind) {
        case 'pulse':
        case 'rite_bell_pulse':
        case 'rite_abyssal_choir': {
          const ping = ctx.createOscillator();
          const g = ctx.createGain();
          ping.type = 'sine';
          ping.frequency.setValueAtTime(kind === 'rite_abyssal_choir' ? 660 : 880, now);
          ping.frequency.exponentialRampToValueAtTime(240, now + 0.3);
          g.gain.setValueAtTime(0.22, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
          ping.connect(g);
          this.route(g, 0.65);
          ping.start(now);
          ping.stop(now + 0.34);
          break;
        }
        case 'heal':
        case 'rite_golden_mend': {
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
        case 'rite_starlight_lance':
        case 'rite_prism_volley': {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(kind === 'rite_prism_volley' ? 1780 : 1560, now);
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
        case 'rite_veil_shatter':
        case 'rite_sunburst_cleave': {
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
        case 'rite_iron_vow':
        case 'rite_cistern_ward': {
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
          this.playDodgeInternal();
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

  /** Enemy attack telegraph lock-on warning chime. */
  public playEnemyTelegraph(): void {
    this.recordSfx('enemy_telegraph');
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

  /** Boss Phase 2 transition: 60Hz dark gothic pipe-organ swell + metallic relay engagement. */
  public playBossPhase2(): void {
    this.recordSfx('boss_phase2');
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
    } catch {
      // Safe no-op
    }
  }

  /** Heavy iron cargo lift / Firelink shortcut elevator rumble + chain click. */
  public playLiftMove(): void {
    this.recordSfx('lift_move');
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

  /** Astrolabe diagnostic tier unlock chime arpeggio. */
  public playTierUnlock(): void {
    this.recordSfx('tier_unlock');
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

  /** Sets the continuous SkyAlert environmental ambience bed. */
  public setSkyAmbience(stage: AudioSkyStage): void {
    this.skyStage = stage;
    this.syncTelemetry();
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.ensureAmbienceBed();
    this.applySkyAmbienceLevels();
  }

  private ensureAmbienceBed(): void {
    if (this.ambienceStarted || !this.ctx || !this.noiseBuffer || !this.ambienceBus) return;
    try {
      const ctx = this.ctx;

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
      windGain.connect(this.ambienceBus);
      windSrc.start();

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
      rainGain.connect(this.ambienceBus);
      rainSrc.start();

      const alarmOsc = ctx.createOscillator();
      alarmOsc.type = 'triangle';
      alarmOsc.frequency.value = 92;
      const alarmModGain = ctx.createGain();
      alarmModGain.gain.value = 0.5;
      const alarmLfo = ctx.createOscillator();
      alarmLfo.type = 'sine';
      alarmLfo.frequency.value = 0.5;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 0.45;
      alarmLfo.connect(lfoDepth);
      lfoDepth.connect(alarmModGain.gain);

      const alarmGain = ctx.createGain();
      alarmGain.gain.value = 0.0001;
      alarmOsc.connect(alarmModGain);
      alarmModGain.connect(alarmGain);
      alarmGain.connect(this.ambienceBus);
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
    this.clearBgmTimer();
    try {
      if (this.stateChangeBoundCtx && this.stateChangeListener) {
        this.stateChangeBoundCtx.removeEventListener('statechange', this.stateChangeListener);
      }
      this.stateChangeBoundCtx = null;
      this.stateChangeListener = null;

      for (const node of this.activeBgmNodes) {
        try {
          if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
            (node as AudioScheduledSourceNode).stop();
          }
          node.disconnect();
        } catch {
          // Ignore already-stopped nodes
        }
      }
      this.activeBgmNodes.clear();

      for (const g of this.fadingGains) {
        try {
          g.disconnect();
        } catch {
          // Ignore
        }
      }
      this.fadingGains.clear();
      this.currentTrackGain?.disconnect();
      this.currentTrackGain = null;
      this.activePlayingTrack = null;

      if (this.ambience) {
        this.ambience.windSrc.stop();
        this.ambience.rainSrc.stop();
        this.ambience.alarmOsc.stop();
        this.ambience.alarmLfo.stop();
        this.ambience = null;
      }
      this.ambienceBus?.disconnect();
      this.bgmFilter?.disconnect();
      this.bgmBus?.disconnect();
      this.reverbReturn?.disconnect();
      this.reverbBus?.disconnect();
      this.dryBus?.disconnect();
      this.masterGain?.disconnect();
      this.limiterNode?.disconnect();
      this.limiterNode = null;
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close().catch(() => {});
      }
    } catch {
      // Safe no-op
    } finally {
      this.ctx = null;
      this.ambienceStarted = false;
      this.syncTelemetry();
    }
  }
}
