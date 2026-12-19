import Phaser from 'phaser';
import {
  GOTHIC_PALETTE,
  PARALLAX_BG_ASSETS,
  resolveZoneParallaxSlug,
} from './GothicTileIndices';

export type ParallaxSkyStage = 'grace' | 'gaze' | 'pruning';
export type AstrolabeVisualTier = 0 | 1 | 2 | 3;

export interface LightableTarget {
  setLighting(enable: boolean): unknown;
}

export interface TorchLightOptions {
  radius?: number;
  color?: number;
  intensity?: number;
  flicker?: boolean;
  glowRadius?: number;
  glowAlpha?: number;
}

export interface ParallaxLightingConfig {
  worldWidth?: number;
  worldHeight?: number;
  ambientColor?: number;
  enableVignette?: boolean;
  playerLightRadius?: number;
  playerLightIntensity?: number;
  indoor?: boolean;
  zone?: string;
}

export interface ParallaxUpdateState {
  playerX?: number;
  playerY?: number;
  astrolabeTier?: AstrolabeVisualTier;
  skyStage?: ParallaxSkyStage;
  orbitalBeamActive?: boolean;
  beamTelegraphRatio?: number;
  beamWorldX?: number;
}

interface ManagedLightEntry {
  light: Phaser.GameObjects.Light | null;
  glow: Phaser.GameObjects.PointLight | Phaser.GameObjects.Arc | null;
  baseIntensity: number;
  baseGlowIntensity: number;
  baseRadius: number;
  flicker: boolean;
  phase: number;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

/**
 * Safely enables Phaser 4.3 dynamic lighting on a Game Object or TilemapLayer.
 * Never activates lighting when WebGL or `scene.lights.active` is unavailable,
 * preventing Canvas-fallback objects from rendering solid black.
 */
export function applyPhaser4LightingSafe<T extends LightableTarget>(
  scene: Phaser.Scene,
  target: T | null | undefined,
  enabled = true,
): T | null | undefined {
  if (!target) return target;
  if (scene.renderer.type !== Phaser.WEBGL) return target;
  if (enabled && !scene.lights.active) {
    scene.lights.enable().setAmbientColor(GOTHIC_PALETTE.ambientGothicLight);
  }
  if (scene.lights.active || !enabled) {
    target.setLighting(enabled);
  }
  return target;
}

/**
 * 6-Zone Multi-Layer 2.5D Dark Medieval Gothic Parallax, Phaser 4 Lights2D, and SkyAlert Controller.
 *
 * Depth layout:
 * - Sky (`bg_<zone>_sky` Image, depth -95, scroll 0): Zone horizon key backdrop.
 * - Far (`bg_<zone>_far` TileSprite, depth -75, scroll 0.14): Distant buttresses & towers.
 * - Mid (`bg_<zone>_mid` TileSprite, depth -55, scroll 0.35): Midground arches & structures.
 * - World + Lights2D (depth 0..38): Normal-mapped tilemaps & sprites with dynamic point lights.
 * - Foreground framing (depth 45, scroll 1.22): Subtle dark cathedral framing chains/pillars.
 * - Weather & Orbital Beam (depth 48..50): SkyAlert ash/storm rain/lightning + crimson orbital beam.
 */
export class ParallaxLightingController {
  private readonly scene: Phaser.Scene;
  private worldWidth: number;
  private indoor: boolean;
  private zoneSlug: string;

  private viewW: number;
  private viewH: number;

  // Texture-backed 6-zone parallax layers + framing/weather overlays
  private skyImage: Phaser.GameObjects.Image | null = null;
  private farTile: Phaser.GameObjects.TileSprite | null = null;
  private midTile: Phaser.GameObjects.TileSprite | null = null;
  private farTileScaleX = 1;
  private midTileScaleX = 1;

  private readonly layer4Foreground: Phaser.GameObjects.Graphics;
  private readonly weatherLayer: Phaser.GameObjects.Graphics;
  private readonly beamLayer: Phaser.GameObjects.Graphics;

  // Phaser 4 WebGL Lights2D + optional camera vignette
  public readonly isWebGlLightingEnabled: boolean;
  private playerLight: Phaser.GameObjects.Light | null = null;
  private playerLanternGlow: Phaser.GameObjects.PointLight | Phaser.GameObjects.Arc | null = null;
  private readonly roomLights: ManagedLightEntry[] = [];
  private vignetteFilter: Phaser.Filters.Vignette | null = null;

  // Visual state
  private astrolabeTier: AstrolabeVisualTier = 0;
  private skyStage: ParallaxSkyStage = 'grace';
  private orbitalBeamActive = false;
  private beamTelegraphRatio = 0;
  private reduceShake = false;
  private playerPos = new Phaser.Math.Vector2(220, 560);

  // Weather simulation state
  private readonly embers: EmberParticle[] = [];
  private readonly rainDrops: RainDrop[] = [];
  private lightningAlpha = 0;
  private nextLightningMs = 2600;
  private internalCycleMs = 0;
  private prevBeamActive = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene, config: ParallaxLightingConfig = {}) {
    this.scene = scene;
    this.viewW = scene.scale.width || 1280;
    this.viewH = scene.scale.height || 720;
    this.worldWidth = Math.max(this.viewW, config.worldWidth ?? this.viewW * 2);
    this.indoor = config.indoor ?? false;
    this.zoneSlug = resolveZoneParallaxSlug(config.zone ?? 'BELLWETHER');

    this.createOrUpdateParallaxSprites(this.zoneSlug);

    // Layer 4: Foreground dark cathedral chains & silhouettes
    this.layer4Foreground = scene.add.graphics().setDepth(45).setScrollFactor(1.22, 1.04);

    // Dynamic Weather & Full-Sky Atmospheric Bloom layers (HazardController renders the authoritative beam/reticle)
    this.beamLayer = scene.add.graphics().setDepth(48).setScrollFactor(0, 0);
    this.weatherLayer = scene.add.graphics().setDepth(50).setScrollFactor(0, 0);

    // Layer 3: Phaser 4.3 WebGL Lights2D (with safe Canvas degradation)
    this.isWebGlLightingEnabled = scene.renderer.type === Phaser.WEBGL;
    if (this.isWebGlLightingEnabled) {
      const ambient = config.ambientColor ?? GOTHIC_PALETTE.ambientGothicLight;
      scene.lights.enable().setAmbientColor(ambient);
      const pRadius = config.playerLightRadius ?? 260;
      const pIntensity = config.playerLightIntensity ?? 1.45;
      this.playerLight = scene.lights.addLight(
        this.playerPos.x,
        this.playerPos.y - 24,
        pRadius,
        GOTHIC_PALETTE.amberTorch,
        pIntensity,
        pRadius * 0.18,
      );
      this.playerLanternGlow = scene.add
        .pointlight(this.playerPos.x, this.playerPos.y - 28, GOTHIC_PALETTE.amberTorch, 42, 0.12, 0.24)
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.ADD);

      if (config.enableVignette !== false && scene.cameras.main?.filters) {
        this.vignetteFilter = scene.cameras.main.filters.external.addVignette(
          0.5,
          0.5,
          0.74,
          0.38,
          GOTHIC_PALETTE.obsidianDeep,
        );
      }
    } else {
      this.playerLanternGlow = scene.add
        .circle(this.playerPos.x, this.playerPos.y - 28, 26, GOTHIC_PALETTE.amberTorch, 0.045)
        .setDepth(4);
    }

    this.initWeatherPools();
    this.applyAtmosphericTints();
    this.drawLayer4ForegroundSilhouettes(0);

    scene.scale.on(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroy();
    });
  }

  public resize(w: number, h: number): void {
    if (this.destroyed) return;
    const safeW = Math.max(1, Math.round(Number.isFinite(w) ? w : this.viewW));
    const safeH = Math.max(1, Math.round(Number.isFinite(h) ? h : this.viewH));
    this.handleScaleResize({ width: safeW, height: safeH } as Phaser.Structs.Size);
  }

  private handleScaleResize = (gameSize?: Phaser.Structs.Size): void => {
    if (this.destroyed) return;
    const nextW = Math.max(1, Math.round(gameSize?.width ?? this.scene.scale.width ?? 1280));
    const nextH = Math.max(1, Math.round(gameSize?.height ?? this.scene.scale.height ?? 720));
    this.viewW = nextW;
    this.viewH = nextH;
    this.worldWidth = Math.max(this.viewW, this.worldWidth);

    this.layoutParallaxSprites();

    for (const e of this.embers) {
      e.x = ((e.x % this.viewW) + this.viewW) % this.viewW;
      e.y = ((e.y % this.viewH) + this.viewH) % this.viewH;
    }
    const rainSpan = this.viewW + 220;
    for (const drop of this.rainDrops) {
      drop.x = ((drop.x % rainSpan) + rainSpan) % rainSpan;
      drop.y = ((drop.y % this.viewH) + this.viewH) % this.viewH;
    }

    this.weatherLayer.clear();
    this.beamLayer.clear();
    this.drawLayer4ForegroundSilhouettes(0);
  };

  private getParallaxBundle(slug: string): { skyKey: string; farKey: string; midKey: string } {
    const entries = Object.values(PARALLAX_BG_ASSETS);
    const exact = entries.find((b) => b.skyKey === `bg_${slug}_sky`);
    return (
      exact ??
      PARALLAX_BG_ASSETS.BELLWETHER ?? {
        skyKey: `bg_${slug}_sky`,
        farKey: `bg_${slug}_far`,
        midKey: `bg_${slug}_mid`,
      }
    );
  }

  private createOrUpdateParallaxSprites(slug: string): void {
    const bundle = this.getParallaxBundle(slug);

    if (this.scene.textures.exists(bundle.skyKey)) {
      if (!this.skyImage) {
        this.skyImage = this.scene.add
          .image(0, 0, bundle.skyKey)
          .setOrigin(0, 0)
          .setDepth(-95)
          .setScrollFactor(0, 0);
      } else {
        this.skyImage.setTexture(bundle.skyKey);
      }
    }

    if (this.scene.textures.exists(bundle.farKey)) {
      if (!this.farTile) {
        this.farTile = this.scene.add
          .tileSprite(0, 0, this.viewW, this.viewH, bundle.farKey)
          .setOrigin(0, 0)
          .setDepth(-75)
          .setScrollFactor(0, 0);
      } else {
        this.farTile.setTexture(bundle.farKey);
      }
    }

    if (this.scene.textures.exists(bundle.midKey)) {
      if (!this.midTile) {
        this.midTile = this.scene.add
          .tileSprite(0, 0, this.viewW, this.viewH, bundle.midKey)
          .setOrigin(0, 0)
          .setDepth(-55)
          .setScrollFactor(0, 0);
      } else {
        this.midTile.setTexture(bundle.midKey);
      }
    }

    this.layoutParallaxSprites(bundle);
  }

  private layoutParallaxSprites(
    bundle: { skyKey: string; farKey: string; midKey: string } = this.getParallaxBundle(this.zoneSlug),
  ): void {
    if (this.skyImage && this.scene.textures.exists(bundle.skyKey)) {
      const texImg = this.scene.textures.get(bundle.skyKey).getSourceImage() as {
        width?: number;
        height?: number;
      };
      const w = Math.max(1, texImg?.width ?? this.viewW);
      const h = Math.max(1, texImg?.height ?? this.viewH);
      const coverScale = Math.max(this.viewW / w, this.viewH / h);
      this.skyImage.setScale(coverScale);
      this.skyImage.setPosition((this.viewW - w * coverScale) * 0.5, (this.viewH - h * coverScale) * 0.5);
    }

    if (this.farTile && this.scene.textures.exists(bundle.farKey)) {
      const texImg = this.scene.textures.get(bundle.farKey).getSourceImage() as {
        width?: number;
        height?: number;
      };
      const h = Math.max(1, texImg?.height ?? this.viewH);
      const scale = Math.max(0.1, this.viewH / h);
      this.farTileScaleX = scale;
      this.farTile.setSize(this.viewW, this.viewH);
      this.farTile.setTileScale(scale, scale);
    }

    if (this.midTile && this.scene.textures.exists(bundle.midKey)) {
      const texImg = this.scene.textures.get(bundle.midKey).getSourceImage() as {
        width?: number;
        height?: number;
      };
      const h = Math.max(1, texImg?.height ?? this.viewH);
      const scale = Math.max(0.1, this.viewH / h);
      this.midTileScaleX = scale;
      this.midTile.setSize(this.viewW, this.viewH);
      this.midTile.setTileScale(scale, scale);
    }
  }

  private applyAtmosphericTints(): void {
    const baseDark = this.indoor ? 0x7b7888 : 0xffffff;
    let tint = baseDark;
    if (this.skyStage === 'pruning') {
      tint = this.indoor ? 0x995866 : 0xd88c99;
    } else if (this.skyStage === 'gaze') {
      tint = this.indoor ? 0x6f7b92 : 0xaab9d4;
    } else if (this.astrolabeTier >= 2) {
      tint = this.indoor ? 0x748f9c : 0xc3e1ec;
    }

    this.skyImage?.setTint(tint);
    this.farTile?.setTint(tint);
    this.midTile?.setTint(this.indoor ? 0x9a96a6 : tint);
    this.farTile?.setAlpha(this.indoor ? 0.65 : 0.92);
    this.midTile?.setAlpha(this.indoor ? 0.72 : 0.96);
  }

  private initWeatherPools(): void {
    this.embers.length = 0;
    for (let i = 0; i < 42; i += 1) {
      const seed = (i * 9301 + 49297) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 7 + 131) % 233280) / 233280;
      const r3 = ((seed * 13 + 71) % 233280) / 233280;
      this.embers.push({
        x: r1 * this.viewW,
        y: r2 * this.viewH,
        vx: -10 - r3 * 16,
        vy: -14 - r2 * 26,
        size: 1.2 + r3 * 2.1,
        alpha: 0.28 + r1 * 0.52,
        phase: r2 * Phaser.Math.TAU,
      });
    }

    this.rainDrops.length = 0;
    for (let i = 0; i < 115; i += 1) {
      const seed = (i * 4999 + 12347) % 233280;
      const r1 = seed / 233280;
      const r2 = ((seed * 11 + 89) % 233280) / 233280;
      const r3 = ((seed * 19 + 41) % 233280) / 233280;
      this.rainDrops.push({
        x: r1 * (this.viewW + 220),
        y: r2 * this.viewH,
        len: 18 + r3 * 28,
        speed: 640 + r3 * 340,
        alpha: 0.16 + r2 * 0.34,
      });
    }
  }

  public setReduceShake(reduce: boolean): void {
    this.reduceShake = Boolean(reduce);
  }

  /** Switches active zone parallax artwork (`bellwether`, `causeway`, `cistern`, `cloister`, `meridian`, `spire`). */
  public setZone(zone: string): void {
    const slug = resolveZoneParallaxSlug(zone);
    if (slug === this.zoneSlug) return;
    this.zoneSlug = slug;
    this.createOrUpdateParallaxSprites(slug);
    this.applyAtmosphericTints();
  }

  /** Re-configures parallax span & optional zone when loading a room with different dimensions. */
  public configureRoom(worldWidth: number, _worldHeight: number, indoor = false, zone?: string): void {
    this.worldWidth = Math.max(this.viewW, worldWidth);
    this.indoor = indoor;
    if (zone) {
      this.zoneSlug = resolveZoneParallaxSlug(zone);
      this.createOrUpdateParallaxSprites(this.zoneSlug);
    }
    this.applyAtmosphericTints();
    this.drawLayer4ForegroundSilhouettes(0);
  }

  /** Safely turns on Phaser 4 Lights2D shading on any lit tilemap layer, sprite, or graphic. */
  public applyLightingSafe<T extends LightableTarget>(
    target: T | null | undefined,
    enabled = true,
  ): T | null | undefined {
    return applyPhaser4LightingSafe(this.scene, target, enabled);
  }

  /** Registers a warm torch or cathedral altar light (respecting WebGL maxLights & Canvas fallback). */
  public addTorchLight(
    x: number,
    y: number,
    options: TorchLightOptions = {},
  ): Phaser.GameObjects.Light | null {
    const radius = options.radius ?? 230;
    const color = options.color ?? GOTHIC_PALETTE.amberTorch;
    const intensity = options.intensity ?? 1.85;
    const flicker = options.flicker ?? true;
    const glowRadius = Math.min(44, options.glowRadius ?? 36);
    const glowAlpha = Math.min(0.18, (options.glowAlpha ?? 0.22) * 0.52);

    let light: Phaser.GameObjects.Light | null = null;
    let glow: Phaser.GameObjects.PointLight | Phaser.GameObjects.Arc | null = null;

    if (this.isWebGlLightingEnabled && this.scene.lights.active) {
      const maxBudget = Math.max(2, this.scene.lights.maxLights - 1);
      if (this.scene.lights.getLightCount() < maxBudget) {
        light = this.scene.lights.addLight(x, y, radius, color, intensity, radius * 0.14);
      }
      glow = this.scene.add
        .pointlight(x, y, color, glowRadius, glowAlpha, 0.24)
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.ADD);
    } else {
      glow = this.scene.add
        .circle(x, y, glowRadius * 0.48, color, glowAlpha * 0.32)
        .setDepth(4);
    }

    this.roomLights.push({
      light,
      glow,
      baseIntensity: intensity,
      baseGlowIntensity: glowAlpha,
      baseRadius: radius,
      flicker,
      phase: (x * 0.031 + y * 0.017) % Phaser.Math.TAU,
    });
    return light;
  }

  /** Registers a subtle cold-cyan astrolabe relay light (used on Relay Anchors / Terminals). */
  public addCyanRelayLight(x: number, y: number, radius = 190): Phaser.GameObjects.Light | null {
    return this.addTorchLight(x, y, {
      radius,
      color: GOTHIC_PALETTE.telemetryCyan,
      intensity: 1.5,
      flicker: false,
      glowRadius: 42,
      glowAlpha: 0.28,
    });
  }

  /** Removes room-specific torches/shrine lights on room transition while preserving the player lantern. */
  public clearRoomLights(): void {
    for (const entry of this.roomLights) {
      if (entry.light && this.isWebGlLightingEnabled) {
        this.scene.lights.removeLight(entry.light);
      }
      entry.glow?.destroy();
    }
    this.roomLights.length = 0;
  }

  public setAstrolabeTier(tier: AstrolabeVisualTier): void {
    this.astrolabeTier = tier;
  }

  public setSkyAlert(
    stage: ParallaxSkyStage,
    orbitalBeamActive?: boolean,
    beamTelegraphRatio?: number,
  ): void {
    this.skyStage = stage;
    if (orbitalBeamActive !== undefined) {
      this.orbitalBeamActive = orbitalBeamActive;
    }
    if (beamTelegraphRatio !== undefined) {
      this.beamTelegraphRatio = Phaser.Math.Clamp(beamTelegraphRatio, 0, 1);
    }
  }

  private drawLayer4ForegroundSilhouettes(chainSwayDeg: number): void {
    const g = this.layer4Foreground;
    g.clear();

    const span = Math.max(this.viewW * 1.35, this.worldWidth * 1.25);
    const chainStep = 460;
    const swayOffset = Math.sin(chainSwayDeg) * 4;

    g.fillStyle(0x050408, 0.86);
    for (let x = 140; x < span; x += chainStep) {
      const chainLen = 84 + ((x * 13) % 70);
      g.lineStyle(2.5, 0x09070d, 0.9);
      g.lineBetween(x, -10, x + swayOffset, chainLen);
      g.fillCircle(x + swayOffset, chainLen, 5);
      for (let linkY = 12; linkY < chainLen; linkY += 14) {
        const lx = x + (linkY / chainLen) * swayOffset;
        g.strokeEllipse(lx, linkY, 5, 9);
      }
    }
  }

  private updateWeatherAndBeam(timeMs: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    const wg = this.weatherLayer;
    const bg = this.beamLayer;
    wg.clear();
    bg.clear();

    if (this.skyStage === 'grace' || this.skyStage === 'pruning') {
      const emberColor =
        this.skyStage === 'pruning' ? GOTHIC_PALETTE.crimsonHazard : GOTHIC_PALETTE.amberTorch;
      for (const e of this.embers) {
        e.x += (e.vx + Math.sin(timeMs * 0.002 + e.phase) * 14) * dt;
        e.y += e.vy * dt;
        if (e.y < -12) {
          e.y = this.viewH + 10;
          e.x = (e.x + this.viewW * 0.37) % this.viewW;
        }
        if (e.x < -12) e.x = this.viewW + 10;
        const flicker = 0.65 + 0.35 * Math.sin(timeMs * 0.006 + e.phase);
        wg.fillStyle(emberColor, e.alpha * flicker);
        wg.fillCircle(e.x, e.y, e.size);
        wg.fillStyle(GOTHIC_PALETTE.ivoryHighlight, e.alpha * flicker * 0.55);
        wg.fillCircle(e.x, e.y, e.size * 0.45);
      }
    }

    if (this.skyStage === 'gaze' || this.skyStage === 'pruning') {
      const rainTint = this.skyStage === 'pruning' ? 0xc7a3ad : GOTHIC_PALETTE.rainSilver;
      for (const drop of this.rainDrops) {
        drop.x -= drop.speed * 0.28 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > this.viewH + 40) {
          drop.y = -30;
          drop.x = (drop.x + this.viewW + 180) % (this.viewW + 220);
        }
        if (drop.x < -40) drop.x += this.viewW + 220;
        wg.lineStyle(1.2, rainTint, drop.alpha);
        wg.lineBetween(drop.x, drop.y, drop.x - drop.len * 0.28, drop.y + drop.len);
      }

      if (this.skyStage === 'gaze') {
        this.nextLightningMs -= deltaMs;
        if (this.nextLightningMs <= 0) {
          this.lightningAlpha = 0.34;
          this.nextLightningMs = 3200 + ((Math.floor(timeMs) * 17) % 3400);
        }
      }
      if (this.lightningAlpha > 0.005) {
        wg.fillStyle(GOTHIC_PALETTE.lightningFlash, this.lightningAlpha);
        wg.fillRect(0, 0, this.viewW, this.viewH);
        this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.4);
      }
    } else {
      this.lightningAlpha = 0;
    }

    if (this.skyStage === 'pruning') {
      const hazePulse = 0.14 + 0.06 * Math.sin(timeMs * 0.0045);
      wg.fillStyle(GOTHIC_PALETTE.pruningHaze, hazePulse);
      wg.fillRect(0, 0, this.viewW, this.viewH);

      this.internalCycleMs = (this.internalCycleMs + deltaMs) % 4000;
      const cam = this.scene.cameras.main;

      const active = this.orbitalBeamActive;
      const ratio = active
        ? 1
        : this.beamTelegraphRatio > 0
          ? this.beamTelegraphRatio
          : this.internalCycleMs / 3000;

      // Subtle full-sky atmospheric bloom/flash only (HazardController renders the authoritative beam/reticle)
      if (active) {
        if (!this.prevBeamActive && cam && !this.reduceShake) {
          cam.shake(160, 0.0045);
        }
        const flicker = 0.86 + 0.14 * Math.sin(timeMs * 0.06);
        bg.fillStyle(GOTHIC_PALETTE.orbitalBeamEdge, 0.09 * flicker);
        bg.fillRect(0, 0, this.viewW, this.viewH * 0.52);
        bg.fillStyle(GOTHIC_PALETTE.radiantGold, 0.075 * flicker);
        bg.fillRect(0, 0, this.viewW, this.viewH * 0.22);
      } else {
        const clampedRatio = Phaser.Math.Clamp(ratio, 0, 1);
        const skyGlowColor =
          this.astrolabeTier >= 2 ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.orbitalBeamEdge;
        bg.fillStyle(skyGlowColor, 0.025 + clampedRatio * 0.045);
        bg.fillRect(0, 0, this.viewW, this.viewH * 0.34);
      }
      this.prevBeamActive = active;
    } else {
      this.prevBeamActive = false;
    }
  }

  /**
   * Advances parallax camera sync, atmospheric tints, lighting flicker, foreground chain sway, and SkyAlert.
   */
  public update(timeMs: number, deltaMs: number, state?: ParallaxUpdateState): void {
    if (this.destroyed) return;

    const prevStage = this.skyStage;
    const prevTier = this.astrolabeTier;

    if (state) {
      if (state.playerX !== undefined && state.playerY !== undefined) {
        this.playerPos.set(state.playerX, state.playerY);
      }
      if (state.astrolabeTier !== undefined) {
        this.astrolabeTier = state.astrolabeTier;
      }
      if (state.skyStage !== undefined) {
        this.skyStage = state.skyStage;
      }
      if (state.orbitalBeamActive !== undefined) {
        this.orbitalBeamActive = state.orbitalBeamActive;
      }
      if (state.beamTelegraphRatio !== undefined) {
        this.beamTelegraphRatio = Phaser.Math.Clamp(state.beamTelegraphRatio, 0, 1);
      }
    }

    // Sync far & mid parallax TileSprites to main camera scroll
    const cam = this.scene.cameras?.main;
    const scrollX = cam ? cam.scrollX : 0;
    const scrollY = cam ? cam.scrollY : 0;
    if (this.farTile) {
      this.farTile.tilePositionX = (scrollX * 0.14) / this.farTileScaleX;
      this.farTile.tilePositionY = Math.max(0, scrollY * 0.05);
    }
    if (this.midTile) {
      this.midTile.tilePositionX = (scrollX * 0.35) / this.midTileScaleX;
      this.midTile.tilePositionY = Math.max(0, scrollY * 0.12);
    }

    if (prevStage !== this.skyStage || (prevTier < 2) !== (this.astrolabeTier < 2)) {
      this.applyAtmosphericTints();
      if (this.isWebGlLightingEnabled && this.scene.lights.active) {
        const ambient =
          this.skyStage === 'pruning'
            ? 0x321c22
            : this.skyStage === 'gaze'
              ? 0x1e2532
              : GOTHIC_PALETTE.ambientGothicLight;
        this.scene.lights.setAmbientColor(ambient);
      }
    }

    const timeSec = timeMs * 0.001;
    this.drawLayer4ForegroundSilhouettes(Math.sin(timeSec * 1.15) * 0.65);

    const lanternPulse = 1 + Math.sin(timeSec * 7.2) * 0.06 + Math.sin(timeSec * 13.7) * 0.03;
    if (this.playerLight) {
      this.playerLight.setPosition(this.playerPos.x, this.playerPos.y - 24);
      this.playerLight.setIntensity(1.45 * lanternPulse);
    }
    if (this.playerLanternGlow) {
      this.playerLanternGlow.setPosition(this.playerPos.x, this.playerPos.y - 28);
    }

    for (const entry of this.roomLights) {
      if (!entry.flicker) continue;
      const f =
        1 +
        Math.sin(timeSec * 8.4 + entry.phase) * 0.09 +
        Math.sin(timeSec * 17.3 + entry.phase * 1.9) * 0.045;
      if (entry.light) {
        entry.light.setIntensity(entry.baseIntensity * f);
        entry.light.setRadius(entry.baseRadius * (0.97 + (f - 1) * 0.25));
      }
      if (entry.glow instanceof Phaser.GameObjects.PointLight) {
        entry.glow.intensity = entry.baseGlowIntensity * f;
      }
    }

    this.updateWeatherAndBeam(timeMs, deltaMs);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.scene.scale?.off(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    this.clearRoomLights();
    if (this.playerLight && this.isWebGlLightingEnabled) {
      this.scene.lights.removeLight(this.playerLight);
      this.playerLight = null;
    }
    this.playerLanternGlow?.destroy();
    this.playerLanternGlow = null;

    if (this.vignetteFilter && this.scene.cameras.main?.filters) {
      this.scene.cameras.main.filters.external.remove(this.vignetteFilter, true);
      this.vignetteFilter = null;
    }

    this.skyImage?.destroy();
    this.skyImage = null;
    this.farTile?.destroy();
    this.farTile = null;
    this.midTile?.destroy();
    this.midTile = null;

    this.layer4Foreground.destroy();
    this.beamLayer.destroy();
    this.weatherLayer.destroy();
  }
}
