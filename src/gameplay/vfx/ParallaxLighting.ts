import Phaser from 'phaser';
import { GOTHIC_PALETTE } from './GothicTileIndices';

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
 * 5-Layer 2.5D Dark Medieval Gothic Parallax, Phaser 4 Lights2D, and SkyAlert Weather Controller.
 *
 * Depth layout:
 * - Layer 0 (scroll 0.03, depth -90): Storm-lit obsidian sky, distant Golden Seraph silhouette,
 *   concentric orbital ring, distant White Spire citadel, Tier 2/3 cyan telemetry wireframe shift.
 * - Layer 1 (scroll 0.14, depth -70): Distant gothic flying buttresses & belltower silhouettes.
 * - Layer 2 (scroll 0.35, depth -50): Midground cathedral nave arches & volumetric stained-glass shafts.
 * - Layer 3 (scroll 1.00, Phaser 4 Lights2D): Dynamic point lights (warm torches/altars + player lantern)
 *   over normal-mapped world tilemaps and sprites.
 * - Layer 4 (scroll 1.22, depth 45): Dark foreground hanging iron chains & cathedral pillar framing.
 * - Weather overlay (depth 50): Dynamic SkyAlert (`grace` ash embers, `gaze` storm rain + lightning,
 *   `pruning` crimson atmospheric haze + orbital target laser telegraph & blinding thermal column).
 */
export class ParallaxLightingController {
  private readonly scene: Phaser.Scene;
  private worldWidth: number;
  private worldHeight: number;
  private indoor: boolean;

  private readonly viewW: number;
  private readonly viewH: number;

  // Layer 0..2 & 4 graphics objects
  private readonly layer0Sky: Phaser.GameObjects.Graphics;
  private readonly layer1Buttress: Phaser.GameObjects.Graphics;
  private readonly layer2Nave: Phaser.GameObjects.Graphics;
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
  private telemetryBlend = 0;
  private skyStage: ParallaxSkyStage = 'grace';
  private orbitalBeamActive = false;
  private beamTelegraphRatio = 0;
  private beamWorldX = 640;
  private customBeamX = false;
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
    this.worldHeight = Math.max(this.viewH, config.worldHeight ?? this.viewH);
    this.indoor = config.indoor ?? false;
    this.beamWorldX = this.viewW * 0.55;

    // Layer 0: Scroll 0.03 — Sky + Golden Seraph + White Spire (screen-anchored subtle parallax)
    this.layer0Sky = scene.add.graphics().setDepth(-90).setScrollFactor(0.03, 0.02);

    // Layer 1: Scroll 0.14 — Distant gothic flying buttresses & belltowers
    this.layer1Buttress = scene.add.graphics().setDepth(-70).setScrollFactor(0.14, 0.08);

    // Layer 2: Scroll 0.35 — Midground cathedral nave arches & glowing stained-glass light shafts
    this.layer2Nave = scene.add.graphics().setDepth(-50).setScrollFactor(0.35, 0.2);

    // Layer 4: Scroll 1.22 — Foreground hanging iron chains & dark cathedral pillar edges
    this.layer4Foreground = scene.add.graphics().setDepth(45).setScrollFactor(1.22, 1.04);

    // Dynamic Weather & Orbital Beam layers
    this.beamLayer = scene.add.graphics().setDepth(48).setScrollFactor(1, 1);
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
        .pointlight(this.playerPos.x, this.playerPos.y - 28, GOTHIC_PALETTE.amberTorch, 56, 0.24, 0.14)
        .setDepth(18);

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
      // Graceful Canvas fallback: subtle additive lantern halo circle
      this.playerLanternGlow = scene.add
        .circle(this.playerPos.x, this.playerPos.y - 28, 44, GOTHIC_PALETTE.amberTorch, 0.08)
        .setDepth(18);
    }

    this.initWeatherPools();
    this.rebuildStaticParallaxGeometry();
    this.redrawLayer0Sky(0);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroy();
    });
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

  /** Re-configures parallax span when loading a room with different dimensions. */
  public configureRoom(worldWidth: number, worldHeight: number, indoor = false): void {
    this.worldWidth = Math.max(this.viewW, worldWidth);
    this.worldHeight = Math.max(this.viewH, worldHeight);
    this.indoor = indoor;
    this.rebuildStaticParallaxGeometry();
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
    const glowRadius = options.glowRadius ?? 48;
    const glowAlpha = options.glowAlpha ?? 0.32;

    let light: Phaser.GameObjects.Light | null = null;
    let glow: Phaser.GameObjects.PointLight | Phaser.GameObjects.Arc | null = null;

    if (this.isWebGlLightingEnabled && this.scene.lights.active) {
      // Leave room for the player lantern within shader maxLights budget
      const maxBudget = Math.max(2, this.scene.lights.maxLights - 1);
      if (this.scene.lights.getLightCount() < maxBudget) {
        light = this.scene.lights.addLight(x, y, radius, color, intensity, radius * 0.14);
      }
      glow = this.scene.add.pointlight(x, y, color, glowRadius, glowAlpha, 0.12).setDepth(16);
    } else {
      glow = this.scene.add.circle(x, y, glowRadius * 0.7, color, glowAlpha * 0.35).setDepth(16);
    }

    this.roomLights.push({
      light,
      glow,
      baseIntensity: intensity,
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

  public setPlayerPosition(x: number, y: number): void {
    this.playerPos.set(x, y);
  }

  /** Returns the current world X coordinate of the SkyAlert pruning orbital beam. */
  public getOrbitalBeamWorldX(): number {
    return this.beamWorldX;
  }

  /** Rebuilds static architectural silhouettes for Layers 1, 2, and 4. */
  private rebuildStaticParallaxGeometry(): void {
    this.drawLayer1Buttresses();
    this.drawLayer2NaveArches();
    this.drawLayer4ForegroundSilhouettes();
  }

  private drawLayer1Buttresses(): void {
    const g = this.layer1Buttress;
    g.clear();
    const spanW = Math.ceil(this.worldWidth * 0.22) + this.viewW + 320;
    const baseY = this.viewH + 40;

    // Distant horizon mist ridge
    g.fillStyle(0x131720, 0.85);
    g.fillRect(-120, this.viewH * 0.56, spanW + 240, this.viewH * 0.55);

    // Repeating gothic cathedral skyline: belltowers, pointed gables, flying buttresses
    const segmentW = 260;
    const count = Math.ceil(spanW / segmentW) + 2;
    for (let i = -1; i < count; i += 1) {
      const bx = i * segmentW;
      const tall = i % 2 === 0;
      const towerH = tall ? 310 : 230;
      const towerW = tall ? 76 : 58;
      const topY = baseY - towerH - 95;

      // Tower body silhouette
      g.fillStyle(0x121620, 0.94);
      g.fillRect(bx + 24, topY, towerW, towerH + 100);

      // Pointed gothic spire roof
      g.fillTriangle(
        bx + 20,
        topY,
        bx + 24 + towerW * 0.5,
        topY - (tall ? 96 : 64),
        bx + 28 + towerW,
        topY,
      );

      // Flying buttress ribs connecting adjacent towers
      g.lineStyle(5, 0x161b26, 0.9);
      g.beginPath();
      g.moveTo(bx + 24 + towerW, topY + 46);
      g.lineTo(bx + segmentW + 24, topY + 128);
      g.moveTo(bx + 24 + towerW, topY + 96);
      g.lineTo(bx + segmentW + 24, topY + 178);
      g.strokePath();

      // Viaduct arched gallery connecting silhouettes
      g.fillStyle(0x151a24, 0.92);
      g.fillRect(bx + 24 + towerW, baseY - 210, segmentW - towerW, 210);
      g.fillStyle(0x0b0f17, 0.72);
      for (let a = 0; a < 3; a += 1) {
        const ax = bx + 38 + towerW + a * 54;
        g.fillRoundedRect(ax, baseY - 180, 28, 72, { tl: 14, tr: 14, bl: 0, br: 0 });
      }

      // Faint warm amber spire belfry lantern slits
      const lampColor = this.skyStage === 'pruning' ? GOTHIC_PALETTE.crimsonHazard : GOTHIC_PALETTE.amberTorch;
      g.fillStyle(lampColor, 0.58);
      g.fillRect(bx + 24 + towerW * 0.5 - 3, topY + 26, 6, 18);
      if (tall) {
        g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.35);
        g.fillRect(bx + 24 + towerW * 0.5 - 12, topY + 62, 5, 12);
        g.fillRect(bx + 24 + towerW * 0.5 + 7, topY + 62, 5, 12);
      }
    }
  }

  private drawLayer2NaveArches(): void {
    const g = this.layer2Nave;
    g.clear();
    const spanW = Math.ceil(this.worldWidth * 0.45) + this.viewW + 400;
    const archSpacing = 220;
    const count = Math.ceil(spanW / archSpacing) + 2;

    const shaftColor =
      this.astrolabeTier >= 2
        ? GOTHIC_PALETTE.telemetryCyan
        : this.skyStage === 'pruning'
          ? GOTHIC_PALETTE.crimsonHazard
          : GOTHIC_PALETTE.amberShaft;
    const shaftAlpha = this.indoor ? 0.085 : 0.06;

    for (let i = -1; i < count; i += 1) {
      const x = i * archSpacing;

      // Angled volumetric light shaft streaming through high lancet stained-glass window
      g.fillStyle(shaftColor, shaftAlpha);
      g.beginPath();
      g.moveTo(x + 76, 86);
      g.lineTo(x + 144, 86);
      g.lineTo(x + 250, this.viewH + 40);
      g.lineTo(x + 128, this.viewH + 40);
      g.closePath();
      g.fillPath();

      // Secondary inner core shaft beam
      g.fillStyle(GOTHIC_PALETTE.radiantGold, shaftAlpha * 0.6);
      g.beginPath();
      g.moveTo(x + 96, 94);
      g.lineTo(x + 124, 94);
      g.lineTo(x + 206, this.viewH + 40);
      g.lineTo(x + 162, this.viewH + 40);
      g.closePath();
      g.fillPath();

      // Midground ribbed cathedral column
      const colHeight = Math.max(this.viewH, this.worldHeight) + 120;
      g.fillStyle(0x161a24, 0.88);
      g.fillRect(x, 0, 34, colHeight);
      g.fillStyle(0x232937, 0.55);
      g.fillRect(x + 4, 0, 5, colHeight);
      g.fillStyle(0x0c0e14, 0.7);
      g.fillRect(x + 26, 0, 8, colHeight);

      // Pointed cathedral vault arch connecting column i to i+1
      g.lineStyle(12, 0x171b26, 0.9);
      g.beginPath();
      g.moveTo(x + 18, 178);
      g.lineTo(x + archSpacing * 0.5, 42);
      g.lineTo(x + archSpacing + 16, 178);
      g.strokePath();

      // Subtle gilded stone tracery rim inside arch
      g.lineStyle(2, 0x3b3634, 0.55);
      g.beginPath();
      g.moveTo(x + 24, 184);
      g.lineTo(x + archSpacing * 0.5, 54);
      g.lineTo(x + archSpacing + 10, 184);
      g.strokePath();

      // Recessed lancet window glowing softly in nave wall
      g.fillStyle(shaftColor, 0.16);
      g.fillRoundedRect(x + 86, 108, 48, 136, { tl: 24, tr: 24, bl: 2, br: 2 });
      g.lineStyle(2, 0x11141c, 0.85);
      g.strokeRoundedRect(x + 86, 108, 48, 136, { tl: 24, tr: 24, bl: 2, br: 2 });
      g.lineBetween(x + 110, 108, x + 110, 244);
      g.lineBetween(x + 86, 174, x + 134, 174);
    }
  }

  private drawLayer4ForegroundSilhouettes(swayRad = 0): void {
    const g = this.layer4Foreground;
    g.clear();
    const spanW = Math.ceil(this.worldWidth * 1.25) + 480;

    // Sparse, wide-spaced dark foreground pillars & hanging iron chains framing depth
    const pillarStep = 760;
    const fgHeight = Math.max(this.viewH, this.worldHeight) + 140;
    for (let x = -40; x < spanW; x += pillarStep) {
      // Dark foreground edge column silhouette (low opacity so combat stays crisp)
      g.fillStyle(GOTHIC_PALETTE.obsidianDeep, 0.72);
      g.fillRect(x, -40, 44, fgHeight);
      g.fillStyle(0x1f2430, 0.35);
      g.fillRect(x + 40, -40, 4, fgHeight);

      // Hanging foreground iron chains swaying gently in cathedral draft
      for (const offset of [210, 490]) {
        const anchorX = x + offset;
        const chainLen = offset === 210 ? 156 : 112;
        const links = Math.floor(chainLen / 16);
        g.lineStyle(2.5, 0x0b0d13, 0.78);
        for (let k = 0; k < links; k += 1) {
          const t = k / links;
          const lx = anchorX + Math.sin(swayRad + offset * 0.01) * (14 * t * t);
          const ly = k * 16;
          if (k % 2 === 0) {
            g.strokeRoundedRect(lx - 4, ly, 8, 13, 3);
          } else {
            g.lineBetween(lx, ly, lx, ly + 14);
          }
        }
        // Small wrought-iron censer hook at bottom of longer chain
        if (offset === 210) {
          const tipX = anchorX + Math.sin(swayRad + offset * 0.01) * 14;
          g.fillStyle(0x0d1016, 0.85);
          g.fillTriangle(tipX - 8, chainLen, tipX + 8, chainLen, tipX, chainLen + 14);
        }
      }
    }
  }

  /**
   * Draws Layer 0: storm-lit obsidian sky, drifting clouds, Golden Seraph holographic silhouette,
   * concentric orbital ring, distant White Spire citadel, and Tier 2/3 cyan wireframe telemetry shift.
   */
  private redrawLayer0Sky(timeSec: number): void {
    const g = this.layer0Sky;
    g.clear();

    const w = this.viewW + 260;
    const h = this.viewH + 80;
    const ox = -80;

    // 1. Storm-lit obsidian sky vertical bands
    const topCol =
      this.skyStage === 'pruning'
        ? 0x17080d
        : this.skyStage === 'gaze'
          ? 0x09111b
          : GOTHIC_PALETTE.obsidianSkyTop;
    const midCol =
      this.skyStage === 'pruning'
        ? 0x2b1018
        : this.skyStage === 'gaze'
          ? 0x132030
          : GOTHIC_PALETTE.obsidianSkyMid;
    const lowCol =
      this.skyStage === 'pruning'
        ? 0x3a161c
        : this.skyStage === 'gaze'
          ? 0x1c2b3a
          : GOTHIC_PALETTE.obsidianSkyHorizon;

    g.fillStyle(topCol, 1);
    g.fillRect(ox, -40, w, h * 0.42);
    g.fillStyle(midCol, 0.92);
    g.fillRect(ox, h * 0.32, w, h * 0.36);
    g.fillStyle(lowCol, 0.92);
    g.fillRect(ox, h * 0.58, w, h * 0.5);

    // 2. Drifting storm cloud bands
    for (let i = 0; i < 6; i += 1) {
      const drift = ((timeSec * (4 + i * 1.4) + i * 240) % (w + 300)) - 180;
      const cy = 62 + i * 44;
      g.fillStyle(this.skyStage === 'pruning' ? 0x3d1920 : 0x1c2431, 0.28 + (i % 2) * 0.08);
      g.fillEllipse(drift, cy, 380 + (i % 3) * 90, 46 + (i % 2) * 18);
    }

    // 3. Faint orbital ring & Golden Seraph silhouette above the distant White Spire
    const seraphX = this.viewW * 0.62;
    const seraphY = this.viewH * 0.25 + Math.sin(timeSec * 0.8) * 5;
    const pulse = 0.85 + 0.15 * Math.sin(timeSec * 1.9);

    // Subtle color shift from Warm Tarnished Gold (Tier 0/1) -> Cold Telemetry Cyan (Tier 2/3)
    const isHighTier = this.telemetryBlend > 0.35;
    const ringColor = isHighTier ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
    const seraphColor =
      this.skyStage === 'pruning'
        ? GOTHIC_PALETTE.crimsonHazard
        : isHighTier
          ? GOTHIC_PALETTE.telemetryCyanBright
          : GOTHIC_PALETTE.radiantGold;

    // Distant downward volumetric god-rays behind the Seraph
    g.fillStyle(seraphColor, 0.045 * pulse);
    for (const spread of [-150, -55, 55, 150]) {
      g.beginPath();
      g.moveTo(seraphX - 18, seraphY + 12);
      g.lineTo(seraphX + 18, seraphY + 12);
      g.lineTo(seraphX + spread + 70, this.viewH * 0.86);
      g.lineTo(seraphX + spread - 70, this.viewH * 0.86);
      g.closePath();
      g.fillPath();
    }

    // Concentric orbital astrolabe ring framing the Seraph
    const ringR = 128;
    g.lineStyle(1.4, ringColor, (0.18 + this.telemetryBlend * 0.32) * pulse);
    g.strokeCircle(seraphX, seraphY, ringR);
    g.lineStyle(1, ringColor, (0.11 + this.telemetryBlend * 0.24) * pulse);
    g.strokeCircle(seraphX, seraphY, ringR * 0.74);

    // Orbital ring degree tick marks (more legible in gaze/pruning or Tier 2/3)
    const tickAlpha = 0.14 + this.telemetryBlend * 0.42 + (this.skyStage !== 'grace' ? 0.15 : 0);
    g.lineStyle(1, ringColor, tickAlpha);
    const rot = timeSec * 0.08;
    for (let i = 0; i < 24; i += 1) {
      const a = rot + (i * Phaser.Math.TAU) / 24;
      const r0 = i % 3 === 0 ? ringR - 9 : ringR - 4;
      const r1 = i % 3 === 0 ? ringR + 9 : ringR + 4;
      g.lineBetween(
        seraphX + Math.cos(a) * r0,
        seraphY + Math.sin(a) * r0,
        seraphX + Math.cos(a) * r1,
        seraphY + Math.sin(a) * r1,
      );
    }

    // Golden Seraph four-winged silhouette (upper wings + lower pinions + robed core)
    const seraphAlpha = 0.22 + (1 - this.telemetryBlend * 0.4) * 0.16;
    g.fillStyle(seraphColor, seraphAlpha * pulse);
    // Upper left & right wings
    g.fillTriangle(seraphX - 6, seraphY - 6, seraphX - 148, seraphY - 82, seraphX - 46, seraphY + 12);
    g.fillTriangle(seraphX + 6, seraphY - 6, seraphX + 148, seraphY - 82, seraphX + 46, seraphY + 12);
    // Lower sweeping pinions
    g.fillTriangle(seraphX - 6, seraphY + 6, seraphX - 118, seraphY + 46, seraphX - 28, seraphY + 26);
    g.fillTriangle(seraphX + 6, seraphY + 6, seraphX + 118, seraphY + 46, seraphX + 28, seraphY + 26);
    // Robed central figure & luminous hooded head
    g.fillEllipse(seraphX, seraphY + 8, 22, 68);
    g.fillCircle(seraphX, seraphY - 26, 9);

    // 4. Tier 2/3 Cold Cyan Wireframe Scanlines & Relay Satellite Vectors
    if (this.telemetryBlend > 0.04) {
      const tb = this.telemetryBlend;
      // Subtle horizontal holographic scanlines across Seraph dome
      g.lineStyle(1, GOTHIC_PALETTE.telemetryCyan, 0.14 * tb);
      for (let sy = seraphY - 96; sy <= seraphY + 86; sy += 7) {
        const wobble = Math.sin(timeSec * 3 + sy * 0.1) * 4;
        g.lineBetween(seraphX - 154 + wobble, sy, seraphX + 154 + wobble, sy);
      }

      // Wireframe triangular facets over the Seraph silhouette (reveals orbital hologram!)
      g.lineStyle(1.2, GOTHIC_PALETTE.telemetryCyanBright, 0.36 * tb);
      g.strokeTriangle(seraphX, seraphY - 34, seraphX - 144, seraphY - 80, seraphX - 42, seraphY + 14);
      g.strokeTriangle(seraphX, seraphY - 34, seraphX + 144, seraphY - 80, seraphX + 42, seraphY + 14);

      // Flanking orbital relay satellite nodes casting triangulation vectors toward the Seraph
      const satLeftX = seraphX - 310;
      const satLeftY = seraphY - 46 + Math.sin(timeSec * 0.6) * 4;
      const satRightX = seraphX + 295;
      const satRightY = seraphY - 32 + Math.cos(timeSec * 0.6) * 4;

      g.lineStyle(1, GOTHIC_PALETTE.telemetryCyan, 0.24 * tb);
      g.lineBetween(satLeftX, satLeftY, seraphX - 36, seraphY - 12);
      g.lineBetween(satLeftX, satLeftY, seraphX + 18, seraphY + 42);
      g.lineBetween(satRightX, satRightY, seraphX + 36, seraphY - 12);
      g.lineBetween(satRightX, satRightY, seraphX - 18, seraphY + 42);

      g.fillStyle(GOTHIC_PALETTE.telemetryCyanBright, 0.65 * tb);
      g.fillCircle(satLeftX, satLeftY, 3);
      g.fillCircle(satRightX, satRightY, 3);
      g.lineStyle(1.5, GOTHIC_PALETTE.telemetryCyan, 0.55 * tb);
      g.lineBetween(satLeftX - 11, satLeftY - 3, satLeftX + 11, satLeftY + 3);
      g.lineBetween(satRightX - 11, satRightY + 3, satRightX + 11, satRightY - 3);
    }

    // 5. Distant White Spire Citadel silhouette directly beneath the Golden Seraph
    const citadelBaseY = this.viewH * 0.66;
    g.fillStyle(0x1b212d, 0.94);
    // Main gothic cathedral nave mass
    g.fillRect(seraphX - 96, citadelBaseY - 72, 192, 92);
    // Central twin White Spires
    g.fillTriangle(seraphX - 46, citadelBaseY - 72, seraphX - 24, citadelBaseY - 196, seraphX - 2, citadelBaseY - 72);
    g.fillTriangle(seraphX + 2, citadelBaseY - 72, seraphX + 24, citadelBaseY - 210, seraphX + 46, citadelBaseY - 72);
    // Flanking lesser pinnacles
    g.fillTriangle(seraphX - 88, citadelBaseY - 64, seraphX - 72, citadelBaseY - 138, seraphX - 56, citadelBaseY - 64);
    g.fillTriangle(seraphX + 56, citadelBaseY - 64, seraphX + 72, citadelBaseY - 144, seraphX + 88, citadelBaseY - 64);
    // Ringed citadel rampart curtain wall
    g.fillStyle(0x161b25, 0.95);
    g.fillRect(seraphX - 160, citadelBaseY - 22, 320, 44);
    // Warm golden rim-light on spire peaks catching the Seraph's radiance
    g.lineStyle(1.5, seraphColor, 0.35 * pulse);
    g.lineBetween(seraphX - 24, citadelBaseY - 196, seraphX - 2, citadelBaseY - 72);
    g.lineBetween(seraphX + 24, citadelBaseY - 210, seraphX + 2, citadelBaseY - 72);
  }

  private updateWeatherAndBeam(timeMs: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    const wg = this.weatherLayer;
    const bg = this.beamLayer;
    wg.clear();
    bg.clear();

    // Update floating ash embers (always gentle in grace; hotter crimson embers in pruning)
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

    // Gaze & Pruning: diagonal storm rain + blue-white lightning flicker
    if (this.skyStage === 'gaze' || this.skyStage === 'pruning') {
      const rainTint =
        this.skyStage === 'pruning' ? 0xc7a3ad : GOTHIC_PALETTE.rainSilver;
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

      // Blue-white lightning flicker during gaze (and subtle arc flicker in pruning)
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

    // Pruning: crimson atmospheric haze + orbital target laser telegraph & blinding thermal column
    if (this.skyStage === 'pruning') {
      const hazePulse = 0.14 + 0.06 * Math.sin(timeMs * 0.0045);
      wg.fillStyle(GOTHIC_PALETTE.pruningHaze, hazePulse);
      wg.fillRect(0, 0, this.viewW, this.viewH);

      // Compute sweeping X coordinate in world space (unless caller overrides)
      this.internalCycleMs = (this.internalCycleMs + deltaMs) % 4000;
      const cam = this.scene.cameras.main;
      const camLeft = cam ? cam.scrollX : 0;
      if (!this.customBeamX) {
        const sweepT = 0.18 + 0.64 * (0.5 + 0.5 * Math.sin(timeMs * 0.00075));
        this.beamWorldX = camLeft + this.viewW * sweepT;
      }

      const active = this.orbitalBeamActive;
      const ratio = active ? 1 : this.beamTelegraphRatio > 0 ? this.beamTelegraphRatio : this.internalCycleMs / 3000;
      const bx = this.beamWorldX;
      const beamTop = (cam ? cam.scrollY : 0) - 40;
      const beamBottom = beamTop + this.viewH + 80;

      if (active) {
        // Blinding thermal orbital column!
        if (!this.prevBeamActive && cam) {
          cam.shake(160, 0.0045);
        }
        const flicker = 0.9 + 0.1 * Math.sin(timeMs * 0.06);
        bg.fillStyle(GOTHIC_PALETTE.orbitalBeamEdge, 0.24 * flicker);
        bg.fillRect(bx - 64, beamTop, 128, beamBottom - beamTop);
        bg.fillStyle(GOTHIC_PALETTE.crimsonHazard, 0.42 * flicker);
        bg.fillRect(bx - 34, beamTop, 68, beamBottom - beamTop);
        bg.fillStyle(GOTHIC_PALETTE.radiantGold, 0.72 * flicker);
        bg.fillRect(bx - 16, beamTop, 32, beamBottom - beamTop);
        bg.fillStyle(GOTHIC_PALETTE.orbitalBeamCore, 0.96);
        bg.fillRect(bx - 7, beamTop, 14, beamBottom - beamTop);

        // Ground scorch flare & thermal shock rings
        const flareY = beamBottom - 110;
        bg.fillStyle(GOTHIC_PALETTE.orbitalBeamCore, 0.75 * flicker);
        bg.fillEllipse(bx, flareY, 146, 26);
        bg.lineStyle(2.5, GOTHIC_PALETTE.orbitalBeamEdge, 0.7);
        bg.strokeEllipse(bx, flareY, 174 + Math.sin(timeMs * 0.05) * 14, 34);
      } else {
        // Sweeping orbital target laser telegraph sightline tightening before discharge
        const clampedRatio = Phaser.Math.Clamp(ratio, 0, 1);
        const guideSpread = (1 - clampedRatio) * 34;
        const laserAlpha = 0.25 + clampedRatio * 0.65;
        bg.lineStyle(1.5 + clampedRatio * 2.5, GOTHIC_PALETTE.orbitalBeamEdge, laserAlpha);
        bg.lineBetween(bx, beamTop, bx, beamBottom);

        // Converging telemetry brackets
        const bracketColor =
          this.astrolabeTier >= 2 ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
        bg.lineStyle(1.2, bracketColor, laserAlpha * 0.8);
        bg.lineBetween(bx - guideSpread - 2, beamTop, bx - guideSpread - 2, beamBottom);
        bg.lineBetween(bx + guideSpread + 2, beamTop, bx + guideSpread + 2, beamBottom);

        // Target lock reticle near ground plane
        const reticleY = beamBottom - 120;
        bg.lineStyle(1.6, GOTHIC_PALETTE.orbitalBeamEdge, laserAlpha);
        bg.strokeEllipse(bx, reticleY, 18 + guideSpread * 2.4, 8 + guideSpread * 0.4);
      }
      this.prevBeamActive = active;
    } else {
      this.prevBeamActive = false;
    }
  }

  /**
   * Advances parallax sky telemetry, lighting flicker, foreground chain sway, and SkyAlert weather.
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
      if (state.beamWorldX !== undefined) {
        this.beamWorldX = state.beamWorldX;
        this.customBeamX = true;
      } else {
        this.customBeamX = false;
      }
    }

    // Smoothly blend Tier 0/1 gilded myth -> Tier 2/3 cyan wireframe telemetry
    const targetTelemetry = this.astrolabeTier >= 3 ? 1 : this.astrolabeTier === 2 ? 0.65 : 0;
    const blendStep = Math.min(1, deltaMs / 450);
    this.telemetryBlend += (targetTelemetry - this.telemetryBlend) * blendStep;

    // Redraw static mid-layers if tier or sky stage changed dramatically
    if (prevStage !== this.skyStage || (prevTier < 2) !== (this.astrolabeTier < 2)) {
      this.drawLayer1Buttresses();
      this.drawLayer2NaveArches();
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
    this.redrawLayer0Sky(timeSec);
    this.drawLayer4ForegroundSilhouettes(Math.sin(timeSec * 1.15) * 0.65);

    // Update Player Lantern Light + Torch Flickers (Layer 3 Lights2D)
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
        entry.glow.intensity = 0.3 * f;
      }
    }

    this.updateWeatherAndBeam(timeMs, deltaMs);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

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

    this.layer0Sky.destroy();
    this.layer1Buttress.destroy();
    this.layer2Nave.destroy();
    this.layer4Foreground.destroy();
    this.beamLayer.destroy();
    this.weatherLayer.destroy();
  }
}
