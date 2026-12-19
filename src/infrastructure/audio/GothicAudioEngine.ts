/**
 * AFTERGLOW: ORBITAL CHOIR V4.0 — GILDED ENCLOSURE
 * Hybrid Cathedral Audio Engine:
 * - Preloads 16 offline-rendered 22.05kHz PCM .wav SFX + `bgm_title.wav` on unlock.
 * - Lazily fetches active/transitioning `bgm_<track>.wav` stems with AbortController cleanup.
 * - Smoothly crossfades seamless AudioBufferSourceNode BGM loops (0.65s gain ramp),
 *   falling back silently to refined Web Audio synthesis if a buffer hasn't decoded yet.
 * - Preserves synchronous `AudioTelemetrySnapshot` (`window.__AFTERGLOW_AUDIO__`).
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

export type SfxAssetId =
  | 'sfx_bell_toll'
  | 'sfx_sword_swing'
  | 'sfx_sword_heavy'
  | 'sfx_plunge_impact'
  | 'sfx_riposte_boom'
  | 'sfx_stagger_boom'
  | 'sfx_hit_flesh'
  | 'sfx_parry_clang'
  | 'sfx_guard_block'
  | 'sfx_dodge_whoosh'
  | 'sfx_float_chime'
  | 'sfx_footstep'
  | 'sfx_heal'
  | 'sfx_veil_break'
  | 'sfx_rite_pulse'
  | 'sfx_ui_confirm';

const PRELOAD_SFX_IDS: readonly SfxAssetId[] = [
  'sfx_bell_toll',
  'sfx_sword_swing',
  'sfx_sword_heavy',
  'sfx_plunge_impact',
  'sfx_riposte_boom',
  'sfx_stagger_boom',
  'sfx_hit_flesh',
  'sfx_parry_clang',
  'sfx_guard_block',
  'sfx_dodge_whoosh',
  'sfx_float_chime',
  'sfx_footstep',
  'sfx_heal',
  'sfx_veil_break',
  'sfx_rite_pulse',
  'sfx_ui_confirm',
];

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
  readonly wavGainLevel: number;
}

const TRACK_SPECS: Readonly<Record<MusicTrackId, TrackVoiceSpec>> = {
  title: {
    stepSec: 0.72,
    bassRootsHz: [65.41, 61.74, 58.27, 49.0],
    chordsHz: [
      [130.81, 155.56, 196.0],
      [123.47, 146.83, 196.0],
      [116.54, 146.83, 174.61],
      [98.0, 123.47, 146.83],
    ],
    ostinatoHz: [261.63, 311.13, 392.0, 311.13, 293.66, 261.63, 233.08, 196.0],
    vowel: 'oh',
    filterHz: 780,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.34,
    wavGainLevel: 0.56,
  },
  bellwether: {
    stepSec: 0.75,
    bassRootsHz: [73.42, 65.41, 69.3, 55.0],
    chordsHz: [
      [146.83, 174.61, 220.0],
      [130.81, 164.81, 196.0],
      [116.54, 146.83, 174.61],
      [110.0, 138.59, 164.81],
    ],
    ostinatoHz: [293.66, 349.23, 440.0, 349.23, 329.63, 293.66, 261.63, 220.0],
    vowel: 'oh',
    filterHz: 720,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.3,
    wavGainLevel: 0.52,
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
    wavGainLevel: 0.54,
  },
  cistern: {
    stepSec: 0.8,
    bassRootsHz: [55.0, 58.27, 51.91, 49.0],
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
    wavGainLevel: 0.54,
  },
  cloister: {
    stepSec: 0.68,
    bassRootsHz: [82.41, 77.78, 73.42, 65.41],
    chordsHz: [
      [164.81, 196.0, 246.94],
      [155.56, 196.0, 233.08],
      [146.83, 185.0, 220.0],
      [130.81, 164.81, 196.0],
    ],
    ostinatoHz: [329.63, 392.0, 493.88, 587.33, 493.88, 392.0, 369.99, 329.63],
    vowel: 'ah',
    filterHz: 1120,
    bellOnBarStart: true,
    percussion: 'none',
    telemetryPulse: false,
    gainLevel: 0.31,
    wavGainLevel: 0.52,
  },
  meridian: {
    stepSec: 0.56,
    bassRootsHz: [61.74, 65.41, 58.27, 55.0],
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
    wavGainLevel: 0.55,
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
    wavGainLevel: 0.56,
  },
  boss_p1: {
    stepSec: 0.36,
    bassRootsHz: [65.41, 65.41, 69.3, 61.74],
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
    wavGainLevel: 0.62,
  },
  boss_p2_veil_break: {
    stepSec: 0.28,
    bassRootsHz: [60.0, 63.5, 60.0, 56.7],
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
    wavGainLevel: 0.64,
  },
  victory: {
    stepSec: 0.78,
    bassRootsHz: [73.42, 82.41, 87.31, 98.0],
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
    wavGainLevel: 0.58,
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

function resolveAudioFileUrl(filename: string): string {
  const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  const base = !envBase || envBase === '/' ? './' : envBase.endsWith('/') ? envBase : `${envBase}/`;
  return `${base}assets/audio/${filename}`;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampRange(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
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

  // Decoded WAV caches & abort-safe lazy fetch tracking
  private readonly bgmBuffers = new Map<MusicTrackId, AudioBuffer>();
  private readonly sfxBuffers = new Map<SfxAssetId, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly activeAbortControllers = new Set<AbortController>();
  private preloadedCoreAudio = false;

  // BGM state & suspended-context queue
  private desiredTrack: MusicTrackId | null = null;
  private activePlayingTrack: MusicTrackId | null = null;
  private activePlayingIsWav = false;
  private currentTrackGain: GainNode | null = null;
  private currentBgmSource: AudioBufferSourceNode | null = null;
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

  private preloadCoreAssets(): void {
    if (this.disposed || this.preloadedCoreAudio || !this.ctx) return;
    if (typeof window === 'undefined' || typeof fetch !== 'function') return;
    this.preloadedCoreAudio = true;

    void this.ensureBgmLoaded('title');
    for (const sfxId of PRELOAD_SFX_IDS) {
      void this.ensureSfxLoaded(sfxId);
    }
  }

  private fetchAndDecodeWav(filename: string): Promise<AudioBuffer | null> {
    if (this.disposed || !this.ctx) return Promise.resolve(null);
    if (typeof window === 'undefined' || typeof fetch !== 'function') return Promise.resolve(null);

    const existing = this.pendingLoads.get(filename);
    if (existing) return existing;

    const ctx = this.ctx;
    const controller = new AbortController();
    this.activeAbortControllers.add(controller);

    const task = (async (): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(resolveAudioFileUrl(filename), {
          signal: controller.signal,
          cache: 'force-cache',
        });
        if (this.disposed || controller.signal.aborted || !res.ok) {
          return null;
        }
        const raw = await res.arrayBuffer();
        if (this.disposed || controller.signal.aborted || !this.ctx || this.ctx !== ctx || ctx.state === 'closed') {
          return null;
        }
        const decoded = await ctx.decodeAudioData(raw);
        if (this.disposed || controller.signal.aborted) {
          return null;
        }
        return decoded;
      } catch {
        // Swallow AbortError, offline/file-scheme fetch rejections, and decode races cleanly.
        return null;
      } finally {
        this.activeAbortControllers.delete(controller);
        this.pendingLoads.delete(filename);
      }
    })();

    this.pendingLoads.set(filename, task);
    return task;
  }

  private ensureSfxLoaded(sfxId: SfxAssetId): Promise<AudioBuffer | null> {
    const cached = this.sfxBuffers.get(sfxId);
    if (cached) return Promise.resolve(cached);
    return this.fetchAndDecodeWav(`${sfxId}.wav`).then((buf) => {
      if (buf && !this.disposed) {
        this.sfxBuffers.set(sfxId, buf);
      }
      return buf;
    });
  }

  private ensureBgmLoaded(trackId: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.bgmBuffers.get(trackId);
    if (cached) return Promise.resolve(cached);
    return this.fetchAndDecodeWav(`bgm_${trackId}.wav`).then((buf) => {
      if (buf && !this.disposed) {
        this.bgmBuffers.set(trackId, buf);
        if (
          this.desiredTrack === trackId &&
          this.ctx?.state === 'running' &&
          (!this.activePlayingIsWav || this.activePlayingTrack !== trackId)
        ) {
          this.startBgmLoop(trackId, 0.65);
        }
      }
      return buf;
    });
  }

  private playDecodedBuffer(
    sfxId: SfxAssetId,
    options: {
      gain?: number;
      playbackRate?: number;
      wetAmount?: number;
      delaySec?: number;
      bandpassHz?: number;
      bandpassQ?: number;
    } = {},
  ): boolean {
    const ctx = this.ready();
    if (!ctx) return false;
    const buffer = this.sfxBuffers.get(sfxId);
    if (!buffer) return false;

    try {
      const now = ctx.currentTime + (options.delaySec ?? 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(clampRange(options.playbackRate ?? 1.0, 0.35, 2.5), now);

      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(clampRange(options.gain ?? 0.72, 0.01, 1.5), now);

      if (options.bandpassHz) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(options.bandpassHz, now);
        bp.Q.value = options.bandpassQ ?? 1.4;
        src.connect(bp);
        bp.connect(gainNode);
      } else {
        src.connect(gainNode);
      }

      this.route(gainNode, options.wetAmount ?? 0.16);
      src.start(now);
      return true;
    } catch {
      return false;
    }
  }

  private onContextRunning(): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    this.preloadCoreAssets();
    if (!this.ambienceStarted) {
      this.ensureAmbienceBed();
      this.applySkyAmbienceLevels();
    }
    if (this.desiredTrack && this.activePlayingTrack !== this.desiredTrack) {
      this.startBgmLoop(this.desiredTrack, 0.65);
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
   * Preloads the 16 SFX WAVs + `bgm_title` and auto-starts ambience & queued BGM once running.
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
        this.preloadCoreAssets();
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

    // Dark cathedral convolution impulse response (2.1s cavernous decay)
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createCathedralImpulse(ctx, 2.1, 3.2);
    const wetReturn = ctx.createGain();
    wetReturn.gain.value = 0.36;
    convolver.connect(wetReturn);
    wetReturn.connect(master);
    this.reverbBus = convolver;
    this.reverbReturn = wetReturn;

    // SFX dry bus
    const dry = ctx.createGain();
    dry.gain.value = 0.9;
    dry.connect(master);
    this.dryBus = dry;

    // BGM bus with warm high-shelf/lowpass filter + subtle cathedral glue send
    const bgmFilter = ctx.createBiquadFilter();
    bgmFilter.type = 'lowpass';
    bgmFilter.frequency.value = 8200;
    bgmFilter.Q.value = 0.65;

    const bgmBus = ctx.createGain();
    bgmBus.gain.value = 0.88;
    bgmBus.connect(bgmFilter);
    bgmFilter.connect(master);

    const bgmWet = ctx.createGain();
    bgmWet.gain.value = 0.16;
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
   * Transitions BGM to `trackId` with smooth crossfade (`0.65s` default gain ramp).
   * Lazily fetches `bgm_<trackId>.wav`, queues `desiredTrack` safely if suspended,
   * and updates telemetry synchronously.
   */
  public setMusicState(trackId: MusicTrackId, fadeSec = 0.65): void {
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

    if (this.ctx) {
      void this.ensureBgmLoaded(trackId);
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
    const decodedBgm = this.bgmBuffers.get(trackId);
    const prevSource = this.currentBgmSource;

    // Crossfade out previous BGM track gain & schedule source stop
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
      if (prevSource) {
        try {
          prevSource.stop(now + fadeSec + 0.08);
        } catch {
          // Ignore already stopped source
        }
      }
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          this.fadingGains.delete(oldGain);
          try {
            oldGain.disconnect();
          } catch {
            // Safe no-op
          }
          if (prevSource) {
            this.activeBgmNodes.delete(prevSource);
            try {
              prevSource.disconnect();
            } catch {
              // Safe no-op
            }
          }
        }, Math.round((fadeSec + 0.16) * 1000));
      }
    }

    this.clearBgmTimer();
    this.currentBgmSource = null;

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0001, now);
    const targetGain = decodedBgm ? spec.wavGainLevel : spec.gainLevel;
    trackGain.gain.linearRampToValueAtTime(targetGain, now + fadeSec);
    trackGain.connect(this.bgmBus);
    this.currentTrackGain = trackGain;
    this.activePlayingTrack = trackId;
    this.bgmStepIndex = 0;

    if (decodedBgm) {
      this.activePlayingIsWav = true;
      try {
        this.bgmFilter.frequency.setTargetAtTime(
          Math.max(5800, spec.filterHz * 5.8),
          now,
          Math.min(0.4, fadeSec * 0.5),
        );
      } catch {
        // Safe no-op
      }
      try {
        const src = ctx.createBufferSource();
        src.buffer = decodedBgm;
        src.loop = true;
        src.connect(trackGain);
        src.start(now);
        this.currentBgmSource = src;
        this.activeBgmNodes.add(src);
      } catch {
        this.activePlayingIsWav = false;
      }
      return;
    }

    // Fallback: refined filtered Web Audio synthesis while WAV is fetching/decoding
    this.activePlayingIsWav = false;
    void this.ensureBgmLoaded(trackId);
    try {
      this.bgmFilter.frequency.setTargetAtTime(spec.filterHz, now, Math.min(0.8, fadeSec * 0.6));
    } catch {
      // Safe no-op
    }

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
      if (beatInBar === 0) {
        const barDur = stepDur * 4.15;
        const rootHz = spec.bassRootsHz[barIndex] ?? 65.41;
        const chord = spec.chordsHz[barIndex] ?? [130.81, 155.56, 196.0];

        // Warm pipe organ pedal (triangle/sine dominant so fallback never sounds harsh)
        for (const [ratio, amp] of [
          [1, 0.24],
          [2, 0.12],
          [1.5, 0.06],
        ] as const) {
          const organOsc = ctx.createOscillator();
          const organGain = ctx.createGain();
          organOsc.type = 'triangle';
          organOsc.frequency.setValueAtTime(rootHz * ratio, now);
          organGain.gain.setValueAtTime(0.0001, now);
          organGain.gain.linearRampToValueAtTime(amp, now + 0.22);
          organGain.gain.setValueAtTime(amp * 0.85, now + barDur * 0.72);
          organGain.gain.exponentialRampToValueAtTime(0.0001, now + barDur);
          organOsc.connect(organGain);
          organGain.connect(trackGain);
          organOsc.start(now);
          organOsc.stop(now + barDur + 0.06);
          this.trackBgmNode(organOsc, Math.round((barDur + 0.2) * 1000));
        }

        // Formant-filtered gothic choir pad
        const f1Freq = spec.vowel === 'ah' ? 680 : 460;
        const f2Freq = spec.vowel === 'ah' ? 1140 : 820;
        const formant1 = ctx.createBiquadFilter();
        formant1.type = 'bandpass';
        formant1.frequency.setValueAtTime(f1Freq, now);
        formant1.Q.value = 2.4;

        const formant2 = ctx.createBiquadFilter();
        formant2.type = 'bandpass';
        formant2.frequency.setValueAtTime(f2Freq, now);
        formant2.Q.value = 2.8;

        const choirOut = ctx.createGain();
        choirOut.gain.setValueAtTime(0.0001, now);
        choirOut.gain.linearRampToValueAtTime(0.22, now + 0.45);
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
          bellGain.gain.linearRampToValueAtTime(0.08, now + 0.02);
          bellGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(2.4, barDur));
          bellOsc.connect(bellGain);
          bellGain.connect(trackGain);
          bellOsc.start(now);
          bellOsc.stop(now + barDur);
          this.trackBgmNode(bellOsc, Math.round((barDur + 0.15) * 1000));
        }
      }

      // Soft melodic celesta/bell arpeggio (triangle/sine, no harsh square waves)
      const ostFreq = spec.ostinatoHz[step % spec.ostinatoHz.length] ?? 261.63;
      const ostOsc = ctx.createOscillator();
      const ostGain = ctx.createGain();
      ostOsc.type = 'triangle';
      ostOsc.frequency.setValueAtTime(ostFreq, now);
      ostGain.gain.setValueAtTime(0.0001, now);
      ostGain.gain.linearRampToValueAtTime(0.075, now + 0.03);
      ostGain.gain.exponentialRampToValueAtTime(0.0001, now + stepDur * 0.92);
      ostOsc.connect(ostGain);
      ostGain.connect(trackGain);
      ostOsc.start(now);
      ostOsc.stop(now + stepDur + 0.04);
      this.trackBgmNode(ostOsc, Math.round((stepDur + 0.15) * 1000));

      // Timpani / liturgical pulse
      if (
        (spec.percussion === 'boss_timpani' && (beatInBar === 0 || beatInBar === 2 || beatInBar === 3)) ||
        (spec.percussion === 'slow_pulse' && beatInBar === 0)
      ) {
        const drumOsc = ctx.createOscillator();
        const drumGain = ctx.createGain();
        drumOsc.type = 'sine';
        const hitAmp = beatInBar === 0 ? 0.24 : 0.14;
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

      if (spec.telemetryPulse) {
        const pulseOsc = ctx.createOscillator();
        const pulseGain = ctx.createGain();
        pulseOsc.type = 'triangle';
        pulseOsc.frequency.setValueAtTime(step % 2 === 0 ? 60 : 120, now);
        pulseGain.gain.setValueAtTime(0.0001, now);
        pulseGain.gain.linearRampToValueAtTime(0.08, now + 0.014);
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
   * 1. Cathedral Bell toll (`sfx_bell_toll.wav` + pitch scaling).
   */
  public playBellToll(pitchMultiplier = 1.0): void {
    this.recordSfx('bell_toll');
    const rate = clampRange(pitchMultiplier, 0.4, 2.2);
    if (this.playDecodedBuffer('sfx_bell_toll', { gain: 0.78, playbackRate: rate, wetAmount: 0.35 })) {
      return;
    }
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const baseFreq = 196 * rate;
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
      for (const [ratio, amp, dur] of partials) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(baseFreq * ratio, now);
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
   * 2. Weapon swing (`sfx_sword_swing` / `sfx_sword_heavy`).
   */
  public playSlash(weight: 'light' | 'heavy'): void {
    this.recordSfx(`slash_${weight}`);
    this.playSlashInternal(weight, 1.0);
  }

  /**
   * 3. Pitch-stepped 3-hit combo slash (`sfx_sword_swing` / `sfx_sword_heavy` + combo pitch).
   */
  public playComboSlash(comboStep: 1 | 2 | 3, weight: 'light' | 'heavy'): void {
    this.recordSfx(`combo_slash_${comboStep}_${weight}`);
    const pitchMult = comboStep === 1 ? 1.0 : comboStep === 2 ? 1.14 : 1.28;
    this.playSlashInternal(weight, pitchMult);
  }

  private playSlashInternal(weight: 'light' | 'heavy', pitchMult: number): void {
    const asset: SfxAssetId = weight === 'heavy' ? 'sfx_sword_heavy' : 'sfx_sword_swing';
    if (
      this.playDecodedBuffer(asset, {
        gain: weight === 'heavy' ? 0.78 : 0.62,
        playbackRate: pitchMult,
        wetAmount: 0.14,
      })
    ) {
      return;
    }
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
    } catch {
      // Safe no-op
    }
  }

  /**
   * 4. Rising brass/steel resonance hum while charging heavy attack (`sfx_sword_heavy` + charge harmonic layer).
   */
  public playHeavyCharge(): void {
    this.recordSfx('heavy_charge');
    this.playDecodedBuffer('sfx_sword_heavy', { gain: 0.28, playbackRate: 0.68, wetAmount: 0.24 });
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'triangle';
      osc2.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.42);
      osc2.frequency.setValueAtTime(165, now);
      osc2.frequency.exponentialRampToValueAtTime(330, now + 0.42);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(360, now);
      lp.frequency.exponentialRampToValueAtTime(1250, now + 0.42);

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.16, now + 0.14);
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

  /**
   * 5. High-speed plunge slam (`sfx_plunge_impact.wav`).
   */
  public playPlungeImpact(): void {
    this.recordSfx('plunge_impact');
    if (this.playDecodedBuffer('sfx_plunge_impact', { gain: 0.88, wetAmount: 0.28 })) {
      return;
    }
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
    } catch {
      // Safe no-op
    }
  }

  /**
   * 6. Critical Riposte execution (`sfx_riposte_boom.wav`).
   */
  public playRiposte(): void {
    this.recordSfx('riposte');
    if (this.playDecodedBuffer('sfx_riposte_boom', { gain: 0.9, wetAmount: 0.3 })) {
      return;
    }
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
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
    } catch {
      // Safe no-op
    }
  }

  /**
   * 7. Low resonant posture-shatter impact (`sfx_stagger_boom.wav`).
   */
  public playStaggerBoom(): void {
    this.recordSfx('stagger_boom');
    if (this.playDecodedBuffer('sfx_stagger_boom', { gain: 0.86, wetAmount: 0.28 })) {
      return;
    }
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

  /**
   * 8. Surface-aware footstep SFX (`sfx_footstep.wav` + stone/metal/water resonant filter).
   */
  public playFootstep(surface: 'stone' | 'metal' | 'water'): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastFootstepAtMs < 140) return;
    this.lastFootstepAtMs = nowMs;

    this.recordSfx(`footstep_${surface}`);
    const jitter = 0.96 + ((this.sfxCount % 5) * 0.02);
    const played =
      surface === 'metal'
        ? this.playDecodedBuffer('sfx_footstep', {
            gain: 0.34,
            playbackRate: 1.24 * jitter,
            bandpassHz: 1320,
            bandpassQ: 2.6,
            wetAmount: 0.22,
          })
        : surface === 'water'
          ? this.playDecodedBuffer('sfx_footstep', {
              gain: 0.38,
              playbackRate: 0.84 * jitter,
              bandpassHz: 880,
              bandpassQ: 1.0,
              wetAmount: 0.2,
            })
          : this.playDecodedBuffer('sfx_footstep', {
              gain: 0.32,
              playbackRate: jitter,
              wetAmount: 0.12,
            });
    if (played) return;

    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(surface === 'metal' ? 1320 : surface === 'water' ? 980 : 420, now);
      filter.Q.value = surface === 'metal' ? 3.2 : surface === 'water' ? 1.1 : 1.5;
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

  /**
   * 9. Subtle UI hover click (`sfx_ui_confirm` at soft gain & elevated pitch).
   */
  public playUiHover(): void {
    const nowMs = this.nowMs();
    if (nowMs - this.lastUiHoverAtMs < 65) return;
    this.lastUiHoverAtMs = nowMs;

    this.recordSfx('ui_hover');
    if (
      this.playDecodedBuffer('sfx_ui_confirm', {
        gain: 0.18,
        playbackRate: 1.38,
        wetAmount: 0.1,
      })
    ) {
      return;
    }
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

  /**
   * 10. UI confirm chime (`sfx_ui_confirm.wav`).
   */
  public playUiConfirm(): void {
    this.recordSfx('ui_confirm');
    if (this.playDecodedBuffer('sfx_ui_confirm', { gain: 0.56, playbackRate: 1.0, wetAmount: 0.18 })) {
      return;
    }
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

  /**
   * 11. Equipment swap click (`sfx_ui_confirm` + subtle glass latch pitch).
   */
  public playEquipSwap(): void {
    this.recordSfx('equip_swap');
    const wavPlayed = this.playDecodedBuffer('sfx_ui_confirm', {
      gain: 0.5,
      playbackRate: 0.84,
      wetAmount: 0.2,
    });
    if (wavPlayed) {
      this.playDecodedBuffer('sfx_guard_block', { gain: 0.18, playbackRate: 1.45, wetAmount: 0.1 });
      return;
    }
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

  /**
   * 12. Level up blessing (`sfx_float_chime` + `sfx_bell_toll` shimmer).
   */
  public playLevelUp(): void {
    this.recordSfx('level_up');
    const c = this.playDecodedBuffer('sfx_float_chime', { gain: 0.65, playbackRate: 1.0, wetAmount: 0.28 });
    const b = this.playDecodedBuffer('sfx_bell_toll', { gain: 0.38, playbackRate: 1.48, wetAmount: 0.36 });
    if (c || b) return;
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [293.66, 440.0, 587.33, 880.0].forEach((freq, idx) => {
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

  /**
   * 13. Fast travel warp (`sfx_float_chime` + `sfx_bell_toll` shimmer).
   */
  public playFastTravel(): void {
    this.recordSfx('fast_travel');
    const c = this.playDecodedBuffer('sfx_float_chime', { gain: 0.62, playbackRate: 1.18, wetAmount: 0.35 });
    const b = this.playDecodedBuffer('sfx_bell_toll', { gain: 0.44, playbackRate: 1.25, wetAmount: 0.38 });
    if (c || b) return;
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
   * 14. Hit feedback (`sfx_hit_flesh` + crit metallic ring).
   */
  public playHit(isCrit: boolean): void {
    this.recordSfx(isCrit ? 'hit_crit' : 'hit_normal');
    const hitPlayed = this.playDecodedBuffer('sfx_hit_flesh', {
      gain: isCrit ? 0.86 : 0.64,
      playbackRate: isCrit ? 0.9 : 1.04,
      wetAmount: isCrit ? 0.24 : 0.14,
    });
    if (hitPlayed) {
      if (isCrit) {
        this.playDecodedBuffer('sfx_parry_clang', { gain: 0.34, playbackRate: 1.18, wetAmount: 0.3 });
      }
      return;
    }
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
    } catch {
      // Safe no-op
    }
  }

  /**
   * 15. Precision parry deflect (`sfx_parry_clang.wav`).
   */
  public playDeflect(): void {
    this.recordSfx('deflect');
    if (this.playDecodedBuffer('sfx_parry_clang', { gain: 0.82, wetAmount: 0.28 })) {
      return;
    }
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const clangOut = ctx.createGain();
      clangOut.gain.value = 0.55;
      this.route(clangOut, 0.52);
      for (const [f, amp, dur] of [
        [1820, 0.28, 0.42],
        [2690, 0.22, 0.36],
        [3540, 0.16, 0.28],
      ] as const) {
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
   * 16. Damped iron guard block (`sfx_guard_block.wav`).
   */
  public playGuardBlock(): void {
    this.recordSfx('guard_block');
    if (this.playDecodedBuffer('sfx_guard_block', { gain: 0.72, wetAmount: 0.18 })) {
      return;
    }
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(gain);
      this.route(gain, 0.25);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch {
      // Safe no-op
    }
  }

  /**
   * 17. Dodge whoosh (`sfx_dodge_whoosh.wav` + soft `sfx_float_chime` when airborne/buoyant).
   */
  public playDodge(buoyant = false): void {
    this.recordSfx('dodge');
    this.playDodgeInternal(buoyant);
  }

  private playDodgeInternal(buoyant = false): void {
    const whoosh = this.playDecodedBuffer('sfx_dodge_whoosh', { gain: 0.64, wetAmount: 0.14 });
    if (buoyant) {
      this.playDecodedBuffer('sfx_float_chime', { gain: 0.22, playbackRate: 1.25, wetAmount: 0.28 });
    }
    if (whoosh) return;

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
   * 18. Iconic V4.0 Veil-Break audio signature (`sfx_veil_break.wav`).
   */
  public playVeilBreak(): void {
    this.recordSfx('veil_break');
    if (this.playDecodedBuffer('sfx_veil_break', { gain: 0.88, wetAmount: 0.34 })) {
      return;
    }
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
    } catch {
      // Safe no-op
    }
  }

  /**
   * 19. Rite & Miracle cast audio (`sfx_rite_pulse` / `sfx_float_chime` / `sfx_veil_break` / `sfx_heal` + per-rite synth accent).
   */
  public playRite(kind: GothicRiteAudioKind): void {
    this.recordSfx(`rite_${kind}`);
    const ctx = this.ready();

    switch (kind) {
      case 'pulse':
      case 'rite_bell_pulse':
      case 'rite_abyssal_choir': {
        this.playDecodedBuffer('sfx_rite_pulse', {
          gain: 0.78,
          playbackRate: kind === 'rite_abyssal_choir' ? 0.82 : 1.0,
          wetAmount: 0.3,
        });
        this.playDecodedBuffer('sfx_bell_toll', {
          gain: 0.28,
          playbackRate: kind === 'rite_abyssal_choir' ? 0.72 : 1.15,
          wetAmount: 0.34,
        });
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          const ping = ctx.createOscillator();
          const g = ctx.createGain();
          ping.type = 'sine';
          ping.frequency.setValueAtTime(kind === 'rite_abyssal_choir' ? 660 : 880, now);
          ping.frequency.exponentialRampToValueAtTime(240, now + 0.3);
          g.gain.setValueAtTime(0.12, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
          ping.connect(g);
          this.route(g, 0.5);
          ping.start(now);
          ping.stop(now + 0.34);
        } catch {
          // Safe no-op
        }
        return;
      }
      case 'heal':
      case 'rite_golden_mend': {
        if (this.playDecodedBuffer('sfx_heal', { gain: 0.8, wetAmount: 0.32 })) {
          return;
        }
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          [293.66, 440, 587.33].forEach((freq, i) => {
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
        } catch {
          // Safe no-op
        }
        return;
      }
      case 'projectile':
      case 'rite_starlight_lance':
      case 'rite_prism_volley': {
        this.playDecodedBuffer('sfx_float_chime', {
          gain: 0.58,
          playbackRate: kind === 'rite_prism_volley' ? 1.32 : 1.15,
          wetAmount: 0.28,
        });
        this.playDecodedBuffer('sfx_rite_pulse', { gain: 0.4, playbackRate: 1.36, wetAmount: 0.22 });
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(kind === 'rite_prism_volley' ? 1780 : 1560, now);
          osc.frequency.exponentialRampToValueAtTime(620, now + 0.24);
          g.gain.setValueAtTime(0.16, now);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
          osc.connect(g);
          this.route(g, 0.48);
          osc.start(now);
          osc.stop(now + 0.28);
        } catch {
          // Safe no-op
        }
        return;
      }
      case 'aoe_shatter':
      case 'rite_veil_shatter':
      case 'rite_sunburst_cleave': {
        const vb = this.playDecodedBuffer('sfx_veil_break', {
          gain: 0.72,
          playbackRate: kind === 'rite_sunburst_cleave' ? 0.88 : 1.0,
          wetAmount: 0.3,
        });
        const rp = this.playDecodedBuffer('sfx_rite_pulse', { gain: 0.52, playbackRate: 0.85, wetAmount: 0.25 });
        if (vb || rp) return;
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          const boom = ctx.createOscillator();
          const bg = ctx.createGain();
          boom.type = 'triangle';
          boom.frequency.setValueAtTime(145, now);
          boom.frequency.exponentialRampToValueAtTime(42, now + 0.45);
          bg.gain.setValueAtTime(0.38, now);
          bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
          boom.connect(bg);
          this.route(bg, 0.65);
          boom.start(now);
          boom.stop(now + 0.5);
        } catch {
          // Safe no-op
        }
        return;
      }
      case 'poise_buff':
      case 'rite_iron_vow':
      case 'rite_cistern_ward': {
        const gb = this.playDecodedBuffer('sfx_guard_block', { gain: 0.68, playbackRate: 0.78, wetAmount: 0.24 });
        const rp = this.playDecodedBuffer('sfx_rite_pulse', {
          gain: 0.52,
          playbackRate: kind === 'rite_cistern_ward' ? 0.88 : 0.96,
          wetAmount: 0.3,
        });
        if (gb || rp) return;
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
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
        } catch {
          // Safe no-op
        }
        return;
      }
      case 'blink_slash':
      case 'rite_veil_step': {
        this.playDodgeInternal(true);
        this.playDecodedBuffer('sfx_sword_swing', { gain: 0.52, playbackRate: 1.24, delaySec: 0.04, wetAmount: 0.2 });
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          const zip = ctx.createOscillator();
          const zg = ctx.createGain();
          zip.type = 'sine';
          zip.frequency.setValueAtTime(520, now);
          zip.frequency.exponentialRampToValueAtTime(1920, now + 0.14);
          zg.gain.setValueAtTime(0.14, now);
          zg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
          zip.connect(zg);
          this.route(zg, 0.4);
          zip.start(now);
          zip.stop(now + 0.2);
        } catch {
          // Safe no-op
        }
        return;
      }
    }
  }

  /**
   * 20. Enemy attack telegraph warning (`sfx_float_chime` swell + low telegraph synth).
   */
  public playEnemyTelegraph(): void {
    this.recordSfx('enemy_telegraph');
    this.playDecodedBuffer('sfx_float_chime', {
      gain: 0.36,
      playbackRate: 1.38,
      bandpassHz: 1120,
      bandpassQ: 1.6,
      wetAmount: 0.28,
    });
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
      g.gain.linearRampToValueAtTime(0.14, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      this.route(g, 0.4);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch {
      // Safe no-op
    }
  }

  /**
   * 21. Boss Phase 2 transition (`sfx_stagger_boom` + brass choir organ swell).
   */
  public playBossPhase2(): void {
    this.recordSfx('boss_phase2');
    this.playDecodedBuffer('sfx_stagger_boom', { gain: 0.85, playbackRate: 0.78, wetAmount: 0.36 });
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
      this.route(lp, 0.75);

      for (const f of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.09, now + 0.35);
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

  /**
   * 22. Heavy iron cargo lift rumble + gear clunk (`sfx_guard_block` + filtered rumble).
   */
  public playLiftMove(): void {
    this.recordSfx('lift_move');
    this.playDecodedBuffer('sfx_guard_block', { gain: 0.54, playbackRate: 0.74, wetAmount: 0.28 });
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
      g.gain.linearRampToValueAtTime(0.28, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
      src.connect(lp);
      lp.connect(g);
      this.route(g, 0.42);
      src.start(now);
      src.stop(now + 0.75);
    } catch {
      // Safe no-op
    }
  }

  /**
   * 23. Astrolabe diagnostic tier unlock chime (`sfx_float_chime` + `sfx_bell_toll` shimmer).
   */
  public playTierUnlock(): void {
    this.recordSfx('tier_unlock');
    const c = this.playDecodedBuffer('sfx_float_chime', { gain: 0.66, playbackRate: 1.12, wetAmount: 0.34 });
    const b = this.playDecodedBuffer('sfx_bell_toll', { gain: 0.46, playbackRate: 1.36, wetAmount: 0.38 });
    if (c || b) return;
    const ctx = this.ready();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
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

    // Abort all in-flight audio fetches cleanly
    for (const controller of this.activeAbortControllers) {
      try {
        controller.abort();
      } catch {
        // Safe no-op
      }
    }
    this.activeAbortControllers.clear();
    this.pendingLoads.clear();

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
      this.currentBgmSource = null;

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
      this.activePlayingIsWav = false;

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
