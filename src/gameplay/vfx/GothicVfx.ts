import Phaser from 'phaser';
import { GOTHIC_PALETTE, VFX_SHEET_ASSETS } from './GothicTileIndices';

export type GothicClassId =
  | 'wayfarer_knight'
  | 'choir_cleric'
  | 'star_reader'
  | 'inquisitor'
  | 'leaden_penitent'
  | 'excommunicated_blade';

export type RigAttackPhase = 'none' | 'startup' | 'active' | 'recovery';
export type RigAttackKind = 'light' | 'heavy' | 'guard_counter' | 'plunge' | 'riposte';

export type GothicRiteVisualKind =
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

export interface RiteVfxOptions {
  readonly originX?: number;
  readonly originY?: number;
  readonly aoeRadiusPx?: number;
  readonly rangePx?: number;
}

export interface VeilBreakBurstOptions {
  readonly isBoss?: boolean;
  readonly shardCount?: number;
  readonly shakeCamera?: boolean;
}

interface ShardEffect {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  life: number;
  maxLife: number;
  color: number;
  edgeColor: number;
  kind: 'shard' | 'spark' | 'ember' | 'dust' | 'mote';
}

interface HaloEffect {
  x: number;
  y: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  color: number;
  coreColor: number;
  alpha: number;
}

interface RingEffect {
  x: number;
  y: number;
  startR: number;
  endR: number;
  life: number;
  maxLife: number;
  color: number;
  lineWidth: number;
  fillAlpha: number;
}

interface BeamEffect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  life: number;
  maxLife: number;
  color: number;
  coreColor: number;
}

/**
 * Manages sprite-driven + particle Dark Gothic combat & Rite VFX:
 * - Animated VFX sprites (`vfx:slash`, `vfx:parry_burst`, `vfx:riposte_flash`, `vfx:plunge_shockwave`)
 * - Veil-Break golden-glass polygon explosions + cyan particle bursts
 * - Camera micro-shake (respecting `reduceShake`) and Riposte zoom punch
 * - All 10 canonical Rite visuals
 */
export class GothicVfxManager {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly shards: ShardEffect[] = [];
  private readonly rings: RingEffect[] = [];
  private readonly beams: BeamEffect[] = [];
  private readonly halos: HaloEffect[] = [];
  private readonly activeSprites = new Set<Phaser.GameObjects.Sprite>();
  private moteSequence = 0;
  private reduceShake = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene, depth = 38) {
    this.scene = scene;
    this.gfx = scene.add.graphics().setDepth(depth);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroy();
    });
  }

  public setReduceShake(reduce: boolean): void {
    this.reduceShake = Boolean(reduce);
  }

  public isReduceShake(): boolean {
    return this.reduceShake;
  }

  public shakeCamera(durationMs: number, intensity: number): void {
    if (this.destroyed || this.reduceShake) return;
    const cam = this.scene.cameras?.main;
    if (cam) {
      cam.shake(durationMs, intensity);
    }
  }

  private spawnVfxSprite(
    textureKey: string,
    animKey: string,
    x: number,
    y: number,
    options: {
      readonly scale?: number;
      readonly flipX?: boolean;
      readonly angleDeg?: number;
      readonly tint?: number;
      readonly depth?: number;
      readonly alpha?: number;
    } = {},
  ): Phaser.GameObjects.Sprite | null {
    if (this.destroyed) return null;
    if (!this.scene.textures.exists(textureKey) || !this.scene.anims.exists(animKey)) {
      return null;
    }
    const sprite = this.scene.add.sprite(x, y, textureKey);
    sprite.setDepth(options.depth ?? 40);
    if (options.scale !== undefined) sprite.setScale(options.scale);
    if (options.flipX !== undefined) sprite.setFlipX(options.flipX);
    if (options.angleDeg !== undefined) sprite.setAngle(options.angleDeg);
    if (options.tint !== undefined) sprite.setTint(options.tint);
    if (options.alpha !== undefined) sprite.setAlpha(options.alpha);
    this.activeSprites.add(sprite);

    sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      this.activeSprites.delete(sprite);
      if (sprite.scene) sprite.destroy();
    });
    sprite.play(animKey);
    return sprite;
  }

  private spawnParticleBurst(
    textureKey: string,
    x: number,
    y: number,
    count: number,
    options: {
      readonly speedMin?: number;
      readonly speedMax?: number;
      readonly gravityY?: number;
      readonly scaleStart?: number;
      readonly scaleEnd?: number;
      readonly lifespan?: number;
      readonly depth?: number;
    } = {},
  ): void {
    if (this.destroyed || !this.scene.textures.exists(textureKey)) return;
    const emitter = this.scene.add.particles(x, y, textureKey, {
      speed: { min: options.speedMin ?? 110, max: options.speedMax ?? 260 },
      angle: { min: 0, max: 360 },
      gravityY: options.gravityY ?? 420,
      scale: { start: options.scaleStart ?? 0.55, end: options.scaleEnd ?? 0.05 },
      rotate: { min: 0, max: 360 },
      lifespan: options.lifespan ?? 520,
      alpha: { start: 1, end: 0 },
      emitting: false,
    });
    emitter.setDepth(options.depth ?? 41);
    emitter.explode(count);
    this.scene.time.delayedCall((options.lifespan ?? 520) + 120, () => {
      if (emitter.scene) emitter.destroy();
    });
  }

  /** Plays sprite-driven slash arc (`vfx:slash`) along facing direction with directional flare & sparks. */
  public triggerSlashArc(
    x: number,
    y: number,
    facing: 1 | -1 = 1,
    kind: RigAttackKind = 'light',
    tintHex?: number,
  ): void {
    if (this.destroyed) return;
    const isHeavy = kind === 'heavy' || kind === 'riposte' || kind === 'plunge';
    const isCounter = kind === 'guard_counter';
    const scale = isHeavy ? 1.38 : isCounter ? 1.24 : 1.08;
    const angleDeg = kind === 'heavy' ? -8 * facing : isCounter ? 6 * facing : 0;
    this.spawnVfxSprite(VFX_SHEET_ASSETS.slash.key, VFX_SHEET_ASSETS.slash.animKey, x, y, {
      scale,
      flipX: facing === -1,
      angleDeg,
      tint: tintHex,
      depth: 40,
    });

    const flareColor =
      tintHex ??
      (kind === 'riposte'
        ? GOTHIC_PALETTE.telemetryCyanBright
        : isHeavy || isCounter
          ? GOTHIC_PALETTE.radiantGold
          : GOTHIC_PALETTE.ivoryHighlight);
    const arcReach = isHeavy ? 54 : isCounter ? 46 : 36;
    this.beams.push({
      x0: x - facing * 12,
      y0: y - (isHeavy ? 20 : 12),
      x1: x + facing * arcReach,
      y1: y + (isHeavy ? 18 : 10),
      width: isHeavy ? 6.5 : 4,
      life: 0,
      maxLife: isHeavy ? 0.16 : 0.11,
      color: flareColor,
      coreColor: 0xffffff,
    });

    const sparkCount = isHeavy || isCounter ? 8 : 4;
    for (let i = 0; i < sparkCount; i += 1) {
      const spread = -0.65 + (i / Math.max(1, sparkCount - 1)) * 1.3;
      const baseAngle = facing === 1 ? spread : Math.PI - spread;
      const spd = (isHeavy ? 170 : 120) + ((i * 43) % 110);
      this.shards.push({
        x: x + facing * 18,
        y: y + ((i % 3) - 1) * 8,
        vx: Math.cos(baseAngle) * spd,
        vy: Math.sin(baseAngle) * spd - 24,
        rot: baseAngle,
        vRot: 0,
        size: isHeavy ? 4.5 : 3.2,
        life: 0,
        maxLife: 0.15 + (i % 3) * 0.04,
        color: i % 2 === 0 ? flareColor : GOTHIC_PALETTE.telemetryCyanBright,
        edgeColor: 0xffffff,
        kind: 'spark',
      });
    }
  }

  /** Spawns a fading cloak/silhouette afterimage for dodges and veil-step dashes. */
  public triggerDodgeAfterimage(
    x: number,
    y: number,
    textureKey: string,
    frame?: string | number,
    facing: 1 | -1 = 1,
    tintHex: number = GOTHIC_PALETTE.telemetryCyanBright,
  ): void {
    if (this.destroyed || !this.scene.textures.exists(textureKey)) return;
    const ghost = this.scene.add.sprite(x, y, textureKey, frame);
    ghost.setOrigin(0.5, 0.92);
    ghost.setDepth(23);
    ghost.setFlipX(facing === -1);
    ghost.setTint(tintHex);
    ghost.setAlpha(0.5);
    this.activeSprites.add(ghost);

    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scaleX: 1.07,
      scaleY: 0.96,
      duration: 210,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.activeSprites.delete(ghost);
        if (ghost.scene) ghost.destroy();
      },
    });
  }

  /** Spawns soft drifting golden/cyan buoyancy motes around floating pilgrims or relics. */
  public triggerBuoyancyMotes(
    x: number,
    y: number,
    count = 2,
    spreadX = 22,
    facing: 1 | -1 = 1,
  ): void {
    if (this.destroyed) return;
    const safeCount = Math.max(1, Math.min(8, Math.round(count)));
    for (let i = 0; i < safeCount; i += 1) {
      this.moteSequence += 1;
      const seed = this.moteSequence;
      const frac = ((seed * 37) % 100) / 100 - 0.5;
      const isCyan = seed % 3 === 0;
      this.shards.push({
        x: x + frac * spreadX - facing * 4,
        y: y - 4 - (seed % 4) * 4,
        vx: -facing * (8 + (seed % 12)) + frac * 18,
        vy: -28 - (seed % 5) * 9,
        rot: seed * 0.9,
        vRot: 2.2,
        size: 2.4 + (seed % 3) * 0.8,
        life: 0,
        maxLife: 0.48 + (seed % 3) * 0.12,
        color: isCyan ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.radiantGold,
        edgeColor: GOTHIC_PALETTE.ivoryHighlight,
        kind: 'mote',
      });
    }
  }

  /** Renders translucent air/floor halo, drifting motes, and optional soft glide afterimage. */
  public triggerBuoyancyGlide(
    x: number,
    y: number,
    facing: 1 | -1 = 1,
    floatRatio = 1,
    options: {
      readonly textureKey?: string;
      readonly frame?: string | number;
      readonly spawnAfterimage?: boolean;
    } = {},
  ): void {
    if (this.destroyed) return;
    const clampedRatio = Phaser.Math.Clamp(floatRatio, 0, 1);

    this.halos.push({
      x,
      y: y - 3,
      rx: 20 + clampedRatio * 9,
      ry: 6 + clampedRatio * 2.5,
      life: 0,
      maxLife: 0.14,
      color: GOTHIC_PALETTE.radiantGold,
      coreColor: GOTHIC_PALETTE.telemetryCyanBright,
      alpha: 0.18 + clampedRatio * 0.14,
    });

    this.triggerBuoyancyMotes(x, y - 4, clampedRatio > 0.4 ? 2 : 1, 24, facing);

    if (
      options.spawnAfterimage &&
      options.textureKey &&
      this.scene.textures.exists(options.textureKey)
    ) {
      const ghost = this.scene.add.sprite(x, y, options.textureKey, options.frame);
      ghost.setOrigin(0.5, 0.92);
      ghost.setDepth(22);
      ghost.setFlipX(facing === -1);
      ghost.setTint(
        clampedRatio > 0.5 ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.telemetryCyanBright,
      );
      ghost.setAlpha(0.24);
      this.activeSprites.add(ghost);

      this.scene.tweens.add({
        targets: ghost,
        alpha: 0,
        scaleX: 1.04,
        scaleY: 0.97,
        duration: 165,
        ease: 'Sine.easeOut',
        onComplete: () => {
          this.activeSprites.delete(ghost);
          if (ghost.scene) ghost.destroy();
        },
      });
    }
  }

  /** Emits stone dust plumes & rubble chips on heavy landings or plunge impacts. */
  public triggerLandingDust(x: number, y: number, heavy = false): void {
    if (this.destroyed) return;
    const puffCount = heavy ? 12 : 6;
    for (let i = 0; i < puffCount; i += 1) {
      const dir = i % 2 === 0 ? -1 : 1;
      const lane = Math.floor(i / 2);
      const vx = dir * ((heavy ? 85 : 48) + lane * (heavy ? 32 : 22));
      this.shards.push({
        x: x + dir * (6 + lane * 5),
        y: y - 3 - (i % 3) * 2,
        vx,
        vy: -16 - (i % 4) * 10,
        rot: 0,
        vRot: 0,
        size: (heavy ? 9 : 6) + (i % 4) * 2.5,
        life: 0,
        maxLife: (heavy ? 0.42 : 0.28) + (i % 3) * 0.06,
        color: i % 3 === 0 ? GOTHIC_PALETTE.stoneLight : GOTHIC_PALETTE.stoneMid,
        edgeColor: GOTHIC_PALETTE.ivoryHighlight,
        kind: 'dust',
      });
    }
    if (heavy) {
      for (let i = 0; i < 8; i += 1) {
        const dir = i % 2 === 0 ? -1 : 1;
        this.shards.push({
          x: x + dir * (8 + (i % 4) * 6),
          y: y - 4,
          vx: dir * (70 + (i % 4) * 42),
          vy: -140 - (i % 3) * 55,
          rot: i * 0.8,
          vRot: dir * 7,
          size: 4 + (i % 3),
          life: 0,
          maxLife: 0.36 + (i % 3) * 0.06,
          color: GOTHIC_PALETTE.stoneLight,
          edgeColor: GOTHIC_PALETTE.tarnishedGold,
          kind: 'shard',
        });
      }
    }
  }

  /** Signature V4.0 Veil-Break explosion with golden shards + cyan particle burst + micro-shake. */
  public triggerVeilBreakBurst(x: number, y: number, options: VeilBreakBurstOptions = {}): void {
    if (this.destroyed) return;
    const isBoss = options.isBoss ?? true;
    const count = options.shardCount ?? (isBoss ? 34 : 18);

    // High-contrast core flash + concentric cyan/gold fracture rings
    this.rings.push({
      x,
      y,
      startR: 4,
      endR: isBoss ? 86 : 52,
      life: 0,
      maxLife: 0.18,
      color: GOTHIC_PALETTE.ivoryHighlight,
      lineWidth: 3,
      fillAlpha: 0.42,
    });
    this.rings.push({
      x,
      y,
      startR: 12,
      endR: isBoss ? 165 : 98,
      life: 0,
      maxLife: 0.42,
      color: GOTHIC_PALETTE.telemetryCyanBright,
      lineWidth: isBoss ? 6 : 4,
      fillAlpha: 0.24,
    });
    this.rings.push({
      x,
      y,
      startR: 20,
      endR: isBoss ? 205 : 124,
      life: 0,
      maxLife: 0.56,
      color: GOTHIC_PALETTE.radiantGold,
      lineWidth: 3.5,
      fillAlpha: 0,
    });

    const beamSpan = isBoss ? 92 : 58;
    this.beams.push({
      x0: x - beamSpan,
      y0: y - beamSpan * 0.65,
      x1: x + beamSpan,
      y1: y + beamSpan * 0.65,
      width: isBoss ? 10 : 6,
      life: 0,
      maxLife: 0.24,
      color: GOTHIC_PALETTE.telemetryCyanBright,
      coreColor: 0xffffff,
    });
    this.beams.push({
      x0: x - beamSpan * 0.8,
      y0: y + beamSpan * 0.75,
      x1: x + beamSpan * 0.8,
      y1: y - beamSpan * 0.75,
      width: isBoss ? 8 : 5,
      life: 0,
      maxLife: 0.26,
      color: GOTHIC_PALETTE.radiantGold,
      coreColor: GOTHIC_PALETTE.ivoryHighlight,
    });

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Phaser.Math.TAU + ((i * 37) % 10) * 0.04;
      const speed = (isBoss ? 175 : 125) + ((i * 73) % 245);
      const isCyan = i % 3 === 0;
      this.shards.push({
        x: x + Math.cos(angle) * 10,
        y: y + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 95,
        rot: angle,
        vRot: (i % 2 === 0 ? 1 : -1) * (5 + (i % 7)),
        size: (isBoss ? 8.5 : 6) + (i % 6),
        life: 0,
        maxLife: 0.55 + (i % 5) * 0.1,
        color: isCyan ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold,
        edgeColor: isCyan ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.ivoryHighlight,
        kind: i % 4 === 0 ? 'spark' : 'shard',
      });
    }

    this.spawnParticleBurst('particle_shard_gold', x, y, isBoss ? 24 : 13, {
      speedMin: 130,
      speedMax: isBoss ? 340 : 220,
      gravityY: 520,
      scaleStart: isBoss ? 0.68 : 0.48,
      lifespan: 620,
      depth: 41,
    });
    this.spawnParticleBurst('particle_spark_cyan', x, y, isBoss ? 18 : 10, {
      speedMin: 140,
      speedMax: isBoss ? 310 : 210,
      gravityY: 220,
      scaleStart: 0.55,
      lifespan: 480,
      depth: 41,
    });
    this.spawnParticleBurst('particle_ember', x, y, isBoss ? 10 : 5, {
      speedMin: 80,
      speedMax: 190,
      gravityY: -120,
      scaleStart: 0.5,
      lifespan: 540,
      depth: 41,
    });

    if (options.shakeCamera !== false) {
      this.shakeCamera(isBoss ? 260 : 150, isBoss ? 0.0085 : 0.0045);
    }
  }

  /** High-contrast metallic spark burst + parry burst sprite on precision Deflect. */
  public triggerDeflectSparks(x: number, y: number, facing: 1 | -1 = 1): void {
    if (this.destroyed) return;
    this.triggerParryRing(x, y);

    this.beams.push({
      x0: x - 20 * facing,
      y0: y - 24,
      x1: x + 26 * facing,
      y1: y + 24,
      width: 6,
      life: 0,
      maxLife: 0.16,
      color: GOTHIC_PALETTE.radiantGold,
      coreColor: 0xffffff,
    });

    for (let i = 0; i < 18; i += 1) {
      const spread = -1.1 + (i / 17) * 2.2;
      const baseAngle = facing === 1 ? spread : Math.PI - spread;
      const speed = 155 + ((i * 59) % 215);
      this.shards.push({
        x,
        y,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed - 60,
        rot: baseAngle,
        vRot: 0,
        size: 5 + (i % 4),
        life: 0,
        maxLife: 0.24 + (i % 4) * 0.05,
        color: i % 3 === 0 ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.radiantGold,
        edgeColor: GOTHIC_PALETTE.ivoryHighlight,
        kind: 'spark',
      });
    }
    this.spawnParticleBurst('particle_spark_cyan', x, y, 8, {
      speedMin: 120,
      speedMax: 240,
      gravityY: 180,
      scaleStart: 0.45,
      lifespan: 300,
    });
  }

  /** Concentric metallic chime ring + `vfx:parry_burst` sprite on Parry / Deflect. */
  public triggerParryRing(x: number, y: number): void {
    if (this.destroyed) return;
    this.spawnVfxSprite(VFX_SHEET_ASSETS.parryBurst.key, VFX_SHEET_ASSETS.parryBurst.animKey, x, y, {
      scale: 1.15,
      depth: 42,
    });
    this.rings.push({
      x,
      y,
      startR: 8,
      endR: 72,
      life: 0,
      maxLife: 0.24,
      color: GOTHIC_PALETTE.radiantGold,
      lineWidth: 4,
      fillAlpha: 0.14,
    });
    this.rings.push({
      x,
      y,
      startR: 6,
      endR: 48,
      life: 0,
      maxLife: 0.19,
      color: GOTHIC_PALETTE.telemetryCyanBright,
      lineWidth: 2.2,
      fillAlpha: 0,
    });
    this.shakeCamera(85, 0.0032);
  }

  /**
   * Critical Riposte finisher: `vfx:riposte_flash` sprite, gold/cyan burst,
   * micro-shake, and camera zoom punch (`zoomTo(1.12, 90)` -> `zoomTo(1.0, 180)`).
   */
  public triggerRiposteStrike(x: number, y: number, facing: 1 | -1 = 1): void {
    if (this.destroyed) return;
    this.spawnVfxSprite(
      VFX_SHEET_ASSETS.riposteFlash.key,
      VFX_SHEET_ASSETS.riposteFlash.animKey,
      x,
      y,
      {
        scale: 1.35,
        flipX: facing === -1,
        depth: 43,
      },
    );
    this.triggerHitFlash(x, y, true, facing);
    this.rings.push({
      x,
      y,
      startR: 14,
      endR: 110,
      life: 0,
      maxLife: 0.34,
      color: GOTHIC_PALETTE.radiantGold,
      lineWidth: 4,
      fillAlpha: 0.14,
    });
    this.beams.push({
      x0: x - 54 * facing,
      y0: y - 34,
      x1: x + 62 * facing,
      y1: y + 34,
      width: 9,
      life: 0,
      maxLife: 0.22,
      color: GOTHIC_PALETTE.radiantGold,
      coreColor: 0xffffff,
    });
    this.spawnParticleBurst('particle_shard_gold', x, y, 16, {
      speedMin: 160,
      speedMax: 320,
      gravityY: 420,
      scaleStart: 0.6,
      lifespan: 540,
      depth: 42,
    });
    this.spawnParticleBurst('particle_spark_cyan', x, y, 12, {
      speedMin: 160,
      speedMax: 290,
      gravityY: 160,
      scaleStart: 0.52,
      lifespan: 420,
      depth: 42,
    });
    this.shakeCamera(180, 0.0075);

    const cam = this.scene.cameras?.main;
    if (cam) {
      cam.zoomTo(1.12, 90, 'Sine.easeOut');
      this.scene.time.delayedCall(95, () => {
        if (!this.destroyed && cam.scene) {
          cam.zoomTo(1.0, 180, 'Sine.easeInOut');
        }
      });
    }
  }

  /** Plunge impact AoE (`vfx:plunge_shockwave` sprite + ground ring + sparks + camera shake). */
  public triggerPlungeShockwave(x: number, y: number, radiusPx = 96): void {
    if (this.destroyed) return;
    this.spawnVfxSprite(
      VFX_SHEET_ASSETS.plungeShockwave.key,
      VFX_SHEET_ASSETS.plungeShockwave.animKey,
      x,
      y - 12,
      {
        scale: Math.max(1.0, radiusPx / 64),
        depth: 42,
      },
    );
    this.rings.push({
      x,
      y: y - 4,
      startR: 16,
      endR: radiusPx,
      life: 0,
      maxLife: 0.34,
      color: GOTHIC_PALETTE.radiantGold,
      lineWidth: 5,
      fillAlpha: 0.2,
    });
    this.rings.push({
      x,
      y: y - 4,
      startR: 8,
      endR: radiusPx * 0.72,
      life: 0,
      maxLife: 0.24,
      color: GOTHIC_PALETTE.telemetryCyanBright,
      lineWidth: 2.5,
      fillAlpha: 0,
    });
    this.spawnParticleBurst('particle_shard_gold', x, y - 6, 12, {
      speedMin: 120,
      speedMax: 250,
      gravityY: 500,
      scaleStart: 0.5,
      lifespan: 440,
      depth: 41,
    });
    this.triggerLandingDust(x, y, true);
    this.shakeCamera(160, 0.006);
  }

  /** Directional hit flash spark pop + subtle micro-shake. */
  public triggerHitFlash(x: number, y: number, isCrit = false, facing: 1 | -1 = 1): void {
    if (this.destroyed) return;
    const count = isCrit ? 14 : 8;
    const primaryCol = isCrit ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.ivoryHighlight;
    const secondaryCol = isCrit ? GOTHIC_PALETTE.crimsonHazard : GOTHIC_PALETTE.telemetryCyanBright;

    this.rings.push({
      x,
      y,
      startR: 6,
      endR: isCrit ? 64 : 36,
      life: 0,
      maxLife: isCrit ? 0.24 : 0.15,
      color: primaryCol,
      lineWidth: isCrit ? 4.5 : 2.5,
      fillAlpha: isCrit ? 0.22 : 0.1,
    });

    const slashLen = isCrit ? 46 : 28;
    this.beams.push({
      x0: x - slashLen * 0.5 * facing,
      y0: y - slashLen * 0.45,
      x1: x + slashLen * 0.65 * facing,
      y1: y + slashLen * 0.45,
      width: isCrit ? 8 : 4.5,
      life: 0,
      maxLife: 0.14,
      color: secondaryCol,
      coreColor: 0xffffff,
    });
    if (isCrit) {
      this.beams.push({
        x0: x - slashLen * 0.42 * facing,
        y0: y + slashLen * 0.42,
        x1: x + slashLen * 0.5 * facing,
        y1: y - slashLen * 0.42,
        width: 5.5,
        life: 0,
        maxLife: 0.16,
        color: primaryCol,
        coreColor: 0xffffff,
      });
    }

    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Phaser.Math.TAU;
      const spd = (isCrit ? 150 : 95) + ((i * 47) % 130);
      this.shards.push({
        x,
        y,
        vx: Math.cos(a) * spd + facing * 40,
        vy: Math.sin(a) * spd - 30,
        rot: a,
        vRot: 6,
        size: isCrit ? 6 : 4,
        life: 0,
        maxLife: 0.2 + (i % 3) * 0.05,
        color: i % 2 === 0 ? primaryCol : secondaryCol,
        edgeColor: 0xffffff,
        kind: 'spark',
      });
    }
    this.shakeCamera(isCrit ? 110 : 65, isCrit ? 0.004 : 0.002);
  }

  /** Triggers visual effects for all 10 canonical Rites & Miracles. */
  public triggerRiteEffect(
    kind: GothicRiteVisualKind,
    x: number,
    y: number,
    facing: 1 | -1 = 1,
    options: RiteVfxOptions = {},
  ): void {
    if (this.destroyed) return;

    switch (kind) {
      case 'pulse':
      case 'rite_bell_pulse': {
        const radius = options.aoeRadiusPx ?? 145;
        this.rings.push({
          x,
          y,
          startR: 12,
          endR: radius,
          life: 0,
          maxLife: 0.36,
          color: GOTHIC_PALETTE.radiantGold,
          lineWidth: 5,
          fillAlpha: 0.14,
        });
        this.rings.push({
          x,
          y,
          startR: 6,
          endR: radius * 0.78,
          life: 0,
          maxLife: 0.28,
          color: GOTHIC_PALETTE.telemetryCyanBright,
          lineWidth: 2.4,
          fillAlpha: 0,
        });
        break;
      }

      case 'heal':
      case 'rite_golden_mend': {
        this.rings.push({
          x,
          y,
          startR: 10,
          endR: 68,
          life: 0,
          maxLife: 0.48,
          color: GOTHIC_PALETTE.radiantGold,
          lineWidth: 3.5,
          fillAlpha: 0.2,
        });
        this.beams.push({
          x0: x,
          y0: y + 34,
          x1: x,
          y1: y - 74,
          width: 28,
          life: 0,
          maxLife: 0.45,
          color: GOTHIC_PALETTE.radiantGold,
          coreColor: GOTHIC_PALETTE.ivoryHighlight,
        });
        for (let i = 0; i < 14; i += 1) {
          this.shards.push({
            x: x - 24 + ((i * 19) % 48),
            y: y + 26 - (i % 5) * 8,
            vx: (i % 2 === 0 ? 1 : -1) * (10 + (i % 15)),
            vy: -75 - (i % 5) * 22,
            rot: 0,
            vRot: 0,
            size: 3.5 + (i % 3),
            life: 0,
            maxLife: 0.55 + (i % 4) * 0.08,
            color: GOTHIC_PALETTE.radiantGold,
            edgeColor: GOTHIC_PALETTE.ivoryHighlight,
            kind: 'ember',
          });
        }
        break;
      }

      case 'projectile':
      case 'rite_starlight_lance':
      case 'rite_prism_volley': {
        const range = options.rangePx ?? 380;
        const spreadCount = kind === 'rite_prism_volley' ? 3 : 1;
        this.rings.push({
          x: x + 16 * facing,
          y,
          startR: 4,
          endR: 34,
          life: 0,
          maxLife: 0.22,
          color: GOTHIC_PALETTE.telemetryCyanBright,
          lineWidth: 2.8,
          fillAlpha: 0.16,
        });
        for (let lane = 0; lane < spreadCount; lane += 1) {
          const offsetY = spreadCount === 1 ? 0 : (lane - 1) * 18;
          this.beams.push({
            x0: x + 14 * facing,
            y0: y,
            x1: x + range * facing,
            y1: y + offsetY,
            width: spreadCount === 1 ? 11 : 7,
            life: 0,
            maxLife: 0.28,
            color: lane === 1 ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.telemetryCyan,
            coreColor: 0xf0fdff,
          });
        }
        for (let i = 0; i < 10; i += 1) {
          const dist = 24 + (i / 10) * range;
          this.shards.push({
            x: x + dist * facing,
            y: y + ((i % 3) - 1) * 5,
            vx: facing * 65,
            vy: (i % 2 === 0 ? 1 : -1) * 38,
            rot: 0,
            vRot: 4,
            size: 4,
            life: 0,
            maxLife: 0.24,
            color: GOTHIC_PALETTE.telemetryCyanBright,
            edgeColor: 0xffffff,
            kind: 'spark',
          });
        }
        break;
      }

      case 'aoe_shatter':
      case 'rite_veil_shatter':
      case 'rite_sunburst_cleave':
      case 'rite_abyssal_choir': {
        const radius = options.aoeRadiusPx ?? 145;
        const primary =
          kind === 'rite_sunburst_cleave'
            ? GOTHIC_PALETTE.radiantGold
            : kind === 'rite_abyssal_choir'
              ? GOTHIC_PALETTE.crimsonHazard
              : GOTHIC_PALETTE.telemetryCyan;
        const secondary =
          kind === 'rite_abyssal_choir'
            ? GOTHIC_PALETTE.telemetryCyanBright
            : GOTHIC_PALETTE.radiantGold;
        this.rings.push({
          x,
          y,
          startR: 16,
          endR: radius,
          life: 0,
          maxLife: 0.34,
          color: primary,
          lineWidth: 6.5,
          fillAlpha: 0.22,
        });
        this.rings.push({
          x,
          y,
          startR: 10,
          endR: radius * 1.15,
          life: 0,
          maxLife: 0.44,
          color: secondary,
          lineWidth: 3.2,
          fillAlpha: 0,
        });
        for (let i = 0; i < 20; i += 1) {
          const a = (i / 20) * Phaser.Math.TAU;
          const spd = 140 + (i % 5) * 42;
          this.shards.push({
            x: x + Math.cos(a) * 14,
            y: y + Math.sin(a) * 14,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd - 45,
            rot: a,
            vRot: 8,
            size: 7 + (i % 4),
            life: 0,
            maxLife: 0.42,
            color: i % 2 === 0 ? primary : secondary,
            edgeColor: 0xffffff,
            kind: 'shard',
          });
        }
        this.spawnParticleBurst('particle_spark_cyan', x, y, 10, {
          speedMin: 110,
          speedMax: 240,
          gravityY: 200,
          scaleStart: 0.45,
          lifespan: 380,
        });
        this.shakeCamera(150, 0.005);
        break;
      }

      case 'poise_buff':
      case 'rite_iron_vow':
      case 'rite_cistern_ward': {
        const ringColor =
          kind === 'rite_cistern_ward'
            ? GOTHIC_PALETTE.telemetryCyan
            : GOTHIC_PALETTE.tarnishedGold;
        this.rings.push({
          x,
          y,
          startR: 54,
          endR: 26,
          life: 0,
          maxLife: 0.34,
          color: ringColor,
          lineWidth: 5,
          fillAlpha: 0.24,
        });
        this.beams.push({
          x0: x - 18,
          y0: y - 28,
          x1: x - 26,
          y1: y + 36,
          width: 4,
          life: 0,
          maxLife: 0.3,
          color: ringColor,
          coreColor: GOTHIC_PALETTE.ivoryHighlight,
        });
        this.beams.push({
          x0: x + 18,
          y0: y - 28,
          x1: x + 26,
          y1: y + 36,
          width: 4,
          life: 0,
          maxLife: 0.3,
          color: ringColor,
          coreColor: GOTHIC_PALETTE.ivoryHighlight,
        });
        break;
      }

      case 'blink_slash':
      case 'rite_veil_step': {
        const ox = options.originX ?? x - facing * (options.rangePx ?? 140);
        const oy = options.originY ?? y;
        this.beams.push({
          x0: ox,
          y0: oy,
          x1: x,
          y1: y,
          width: 14,
          life: 0,
          maxLife: 0.24,
          color: 0xa78bfa,
          coreColor: GOTHIC_PALETTE.telemetryCyanBright,
        });
        this.beams.push({
          x0: x - 28,
          y0: y - 24,
          x1: x + 32,
          y1: y + 24,
          width: 6,
          life: 0,
          maxLife: 0.2,
          color: GOTHIC_PALETTE.telemetryCyanBright,
          coreColor: 0xffffff,
        });
        this.beams.push({
          x0: x - 28,
          y0: y + 24,
          x1: x + 32,
          y1: y - 24,
          width: 6,
          life: 0,
          maxLife: 0.2,
          color: 0xc4b5fd,
          coreColor: 0xffffff,
        });
        this.rings.push({
          x,
          y,
          startR: 8,
          endR: 62,
          life: 0,
          maxLife: 0.22,
          color: 0xa78bfa,
          lineWidth: 3.5,
          fillAlpha: 0.12,
        });
        for (let i = 0; i < 8; i += 1) {
          const t = i / 7;
          this.shards.push({
            x: Phaser.Math.Linear(ox, x, t),
            y: Phaser.Math.Linear(oy, y, t) + ((i % 2 === 0 ? -1 : 1) * 6),
            vx: -facing * (25 + (i % 3) * 14),
            vy: -14 - (i % 3) * 10,
            rot: 0,
            vRot: 0,
            size: 4.5,
            life: 0,
            maxLife: 0.24,
            color: i % 2 === 0 ? GOTHIC_PALETTE.telemetryCyanBright : 0xc4b5fd,
            edgeColor: 0xffffff,
            kind: 'ember',
          });
        }
        break;
      }
    }
  }

  /** Steps and redraws all active VFX primitives. Call once per frame from Scene `update()`. */
  public update(deltaMs: number): void {
    if (this.destroyed) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const g = this.gfx;
    g.clear();

    for (let i = this.halos.length - 1; i >= 0; i -= 1) {
      const h = this.halos[i]!;
      h.life += dt;
      if (h.life >= h.maxLife) {
        this.halos.splice(i, 1);
        continue;
      }
      const p = h.life / h.maxLife;
      const alpha = h.alpha * (1 - p);
      const scale = 0.92 + p * 0.22;
      g.fillStyle(h.color, alpha * 0.55);
      g.fillEllipse(h.x, h.y, h.rx * 2 * scale, h.ry * 2 * scale);
      g.lineStyle(1.4, h.coreColor, alpha * 0.95);
      g.strokeEllipse(h.x, h.y, h.rx * 1.45 * scale, h.ry * 1.45 * scale);
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const r = this.rings[i]!;
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.rings.splice(i, 1);
        continue;
      }
      const p = r.life / r.maxLife;
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const radius = Phaser.Math.Linear(r.startR, r.endR, easeOut);
      const alpha = 1 - p;
      if (r.fillAlpha > 0) {
        g.fillStyle(r.color, r.fillAlpha * alpha);
        g.fillCircle(r.x, r.y, radius);
      }
      g.lineStyle(Math.max(1, r.lineWidth * alpha), r.color, alpha);
      g.strokeCircle(r.x, r.y, radius);
    }

    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const b = this.beams[i]!;
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.beams.splice(i, 1);
        continue;
      }
      const alpha = 1 - b.life / b.maxLife;
      g.lineStyle(Math.max(1, b.width * alpha), b.color, alpha * 0.72);
      g.lineBetween(b.x0, b.y0, b.x1, b.y1);
      g.lineStyle(Math.max(1, b.width * 0.36 * alpha), b.coreColor, alpha);
      g.lineBetween(b.x0, b.y0, b.x1, b.y1);
    }

    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const p = this.shards[i]!;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.shards.splice(i, 1);
        continue;
      }
      if (p.kind === 'shard') {
        p.vy += 460 * dt;
      } else if (p.kind === 'spark') {
        p.vx *= 1 - 2.6 * dt;
        p.vy = p.vy * (1 - 2.2 * dt) + 210 * dt;
      } else if (p.kind === 'dust') {
        p.vx *= 1 - 3.8 * dt;
        p.vy -= 18 * dt;
      } else if (p.kind === 'mote') {
        p.vx = p.vx * (1 - 1.2 * dt) + Math.sin(p.rot + p.life * 8) * 16 * dt;
        p.vy -= 16 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      const alpha = 1 - p.life / p.maxLife;
      if (p.kind === 'shard') {
        const c = Math.cos(p.rot);
        const s = Math.sin(p.rot);
        const sz = p.size;
        g.fillStyle(p.color, alpha * 0.92);
        g.beginPath();
        g.moveTo(p.x + c * sz, p.y + s * sz);
        g.lineTo(p.x - s * sz * 0.52, p.y + c * sz * 0.52);
        g.lineTo(p.x - c * sz * 0.8, p.y - s * sz * 0.8);
        g.lineTo(p.x + s * sz * 0.42, p.y - c * sz * 0.42);
        g.closePath();
        g.fillPath();
        g.lineStyle(1, p.edgeColor, alpha);
        g.strokePath();
      } else if (p.kind === 'spark') {
        const tailX = p.x - p.vx * 0.025;
        const tailY = p.y - p.vy * 0.025;
        g.lineStyle(2, p.color, alpha);
        g.lineBetween(tailX, tailY, p.x, p.y);
        g.fillStyle(p.edgeColor, alpha);
        g.fillCircle(p.x, p.y, 1.8);
      } else if (p.kind === 'dust') {
        const r = p.size * (0.7 + (1 - alpha) * 0.65);
        g.fillStyle(p.color, alpha * 0.44);
        g.fillEllipse(p.x, p.y, r * 1.45, r * 0.9);
        g.fillStyle(p.edgeColor, alpha * 0.16);
        g.fillCircle(p.x, p.y - r * 0.15, r * 0.42);
      } else if (p.kind === 'mote') {
        const r = p.size * (0.65 + alpha * 0.55);
        g.fillStyle(p.color, alpha * 0.42);
        g.fillCircle(p.x, p.y, r * 1.85);
        g.fillStyle(p.edgeColor, alpha * 0.9);
        g.fillCircle(p.x, p.y, r * 0.65);
      } else {
        g.fillStyle(p.color, alpha * 0.85);
        g.fillCircle(p.x, p.y, p.size * alpha);
        g.fillStyle(p.edgeColor, alpha);
        g.fillCircle(p.x, p.y, p.size * 0.4 * alpha);
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.shards.length = 0;
    this.rings.length = 0;
    this.beams.length = 0;
    this.halos.length = 0;
    for (const sprite of this.activeSprites) {
      this.scene.tweens?.killTweensOf(sprite);
      if (sprite.scene) sprite.destroy();
    }
    this.activeSprites.clear();
    this.gfx.destroy();
  }
}
