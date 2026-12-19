import Phaser from 'phaser';
import type { IncomingDamageKind } from '../../domain/combat/HitResolver';
import {
  getBeamTelegraphRatio,
  isBeamActive,
  isPuddleElectrified,
  type SkyAlertState,
} from '../../domain/world/SkyAlertSystem';
import { GOTHIC_PALETTE, GOTHIC_TILE } from '../vfx/GothicTileIndices';
import type { HazardTileSegment, LoadedRoom } from './RoomLoader';

export type HazardSourceKind = 'electrified_puddle' | 'orbital_beam' | 'radiation_grate';

export interface HazardDamageEvent {
  readonly source: HazardSourceKind;
  readonly rawDamage: number;
  readonly effectiveDamage: number;
  readonly damageKind: IncomingDamageKind;
  readonly parryable: false;
  readonly knockbackX: number;
  readonly x: number;
  readonly y: number;
  readonly radiationMitigatedRatio?: number;
}

export interface HazardTickContext {
  readonly skyAlert: SkyAlertState;
  readonly playerRect: Phaser.Geom.Rectangle;
  readonly playerCenterX: number;
  readonly playerCenterY: number;
  readonly playerRadiationResist: number;
  readonly playerAlive?: boolean;
  readonly astrolabeTier?: 0 | 1 | 2 | 3;
  readonly conduitSurgeActive?: boolean;
  readonly onHazardDamage?: (event: HazardDamageEvent) => void;
  readonly onBeamFiredAudio?: () => void;
  readonly onPuddleDischargeAudio?: () => void;
}

export interface HazardTickResult {
  readonly events: readonly HazardDamageEvent[];
  readonly puddlesElectrified: boolean;
  readonly orbitalBeamActive: boolean;
  readonly orbitalBeamTelegraphRatio: number;
  readonly orbitalBeamWorldX: number;
  readonly playerInPuddle: boolean;
  readonly playerInRadiation: boolean;
  readonly playerInBeam: boolean;
}

export interface HazardControllerConfig {
  readonly puddleRawDamage?: number;
  readonly puddleTickCooldownFrames?: number;
  readonly beamRawDamage?: number;
  readonly beamWidthPx?: number;
  readonly beamTickCooldownFrames?: number;
  readonly radiationRawDamage?: number;
  readonly radiationTickCooldownFrames?: number;
  readonly disableOrbitalBeamInIndoor?: boolean;
}

const DEFAULT_CONFIG: Required<HazardControllerConfig> = {
  puddleRawDamage: 10,
  puddleTickCooldownFrames: 36,
  beamRawDamage: 26,
  beamWidthPx: 56,
  beamTickCooldownFrames: 24,
  radiationRawDamage: 10,
  radiationTickCooldownFrames: 45,
  disableOrbitalBeamInIndoor: false,
};

/**
 * Fixed-step 60Hz room environmental hazard controller.
 *
 * Handles:
 * - SkyAlert `gaze` / `pruning` electrified puddle discharges (visual arcs + tile swap + damage tick).
 * - SkyAlert `pruning` 4s orbital beam cycle (ground reticle tracking near player during telegraph -> vertical thermal beam collider).
 * - Cursed radiation grates (e.g., H01 drain hatch teaser) mitigated by `playerRadiationResist` (5%..55%).
 * - B01 brass conduit rail visual tile-swap sync for Auriel Phase 2 `hallowed_rail_surge`.
 */
export class HazardController {
  private readonly scene: Phaser.Scene;
  private readonly room: LoadedRoom;
  private readonly cfg: Required<HazardControllerConfig>;
  private readonly overlayGraphics: Phaser.GameObjects.Graphics;

  private tickCount = 0;
  private puddleDamageCooldown = 0;
  private beamDamageCooldown = 0;
  private radiationDamageCooldown = 0;

  private puddlesVisualElectrified = false;
  private conduitsVisualSurging = false;

  private beamWorldX: number;
  private beamTrackingInitialized = false;
  private prevBeamActive = false;
  private prevDischargePulse = false;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    room: LoadedRoom,
    config: HazardControllerConfig = {},
  ) {
    this.scene = scene;
    this.room = room;
    const zoneRadDefault = room.zone === 'SUNKEN_CISTERN' ? 12 : DEFAULT_CONFIG.radiationRawDamage;
    const zoneBeamDefault =
      room.zone === 'WHITE_SPIRE'
        ? 32
        : room.zone === 'ASH_MERIDIAN'
          ? 29
          : DEFAULT_CONFIG.beamRawDamage;
    this.cfg = {
      ...DEFAULT_CONFIG,
      radiationRawDamage: zoneRadDefault,
      beamRawDamage: zoneBeamDefault,
      ...config,
    };
    this.beamWorldX = room.defaultSpawn.x;
    this.overlayGraphics = scene.add.graphics().setDepth(24);
  }

  public getOrbitalBeamWorldX(): number {
    return this.beamWorldX;
  }

  /** Synchronizes Auriel Phase 2 brass floor conduit tiles between dormant (GID 8) and surging (GID 24). */
  public setConduitSurgeActive(active: boolean): void {
    if (this.destroyed || this.conduitsVisualSurging === active) return;
    this.conduitsVisualSurging = active;
    this.swapSegmentsTile(
      this.room.conduitRails,
      active ? GOTHIC_TILE.BRASS_CONDUIT_SURGE : GOTHIC_TILE.BRASS_CONDUIT_RAIL,
    );
  }

  /**
   * Advances environmental hazards by exactly one 60Hz simulation tick.
   */
  public stepTick(context: HazardTickContext): HazardTickResult {
    if (this.destroyed) {
      return {
        events: [],
        puddlesElectrified: false,
        orbitalBeamActive: false,
        orbitalBeamTelegraphRatio: 0,
        orbitalBeamWorldX: this.beamWorldX,
        playerInPuddle: false,
        playerInRadiation: false,
        playerInBeam: false,
      };
    }

    this.tickCount += 1;
    if (this.puddleDamageCooldown > 0) this.puddleDamageCooldown -= 1;
    if (this.beamDamageCooldown > 0) this.beamDamageCooldown -= 1;
    if (this.radiationDamageCooldown > 0) this.radiationDamageCooldown -= 1;

    if (context.conduitSurgeActive !== undefined) {
      this.setConduitSurgeActive(context.conduitSurgeActive);
    }

    const playerAlive = context.playerAlive !== false;
    const events: HazardDamageEvent[] = [];

    // -----------------------------------------------------------------------
    // 1. SkyAlert Gaze / Pruning — Electrified Puddle Discharge
    // -----------------------------------------------------------------------
    const puddlesElectrified = isPuddleElectrified(context.skyAlert);
    if (puddlesElectrified !== this.puddlesVisualElectrified) {
      this.puddlesVisualElectrified = puddlesElectrified;
      this.swapSegmentsTile(
        this.room.puddleZones,
        puddlesElectrified ? GOTHIC_TILE.PUDDLE_ELECTRIFIED : GOTHIC_TILE.PUDDLE_WATER,
      );
    }

    // Periodic discharge pulse every 90 ticks (1.5s), surging strongly for 26 ticks
    const dischargePhase = this.tickCount % 90;
    const isDischargeBurst = puddlesElectrified && dischargePhase < 26;
    if (isDischargeBurst && !this.prevDischargePulse && this.room.puddleZones.length > 0) {
      context.onPuddleDischargeAudio?.();
    }
    this.prevDischargePulse = isDischargeBurst;

    let playerInPuddle = false;
    if (puddlesElectrified && this.room.puddleZones.length > 0) {
      for (const puddle of this.room.puddleZones) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(context.playerRect, puddle.rect)) {
          playerInPuddle = true;
          break;
        }
      }

      if (playerAlive && playerInPuddle && isDischargeBurst && this.puddleDamageCooldown <= 0) {
        const evt: HazardDamageEvent = {
          source: 'electrified_puddle',
          rawDamage: this.cfg.puddleRawDamage,
          effectiveDamage: this.cfg.puddleRawDamage,
          damageKind: 'physical',
          parryable: false,
          knockbackX: 0,
          x: context.playerCenterX,
          y: context.playerRect.bottom - 8,
        };
        events.push(evt);
        context.onHazardDamage?.(evt);
        this.puddleDamageCooldown = this.cfg.puddleTickCooldownFrames;
      }
    }

    // -----------------------------------------------------------------------
    // 2. SkyAlert Pruning — 4s Orbital Thermal Beam Cycle (Telegraph -> Fire)
    // -----------------------------------------------------------------------
    const beamAllowed = !this.cfg.disableOrbitalBeamInIndoor || !this.room.indoor;
    const inPruning = beamAllowed && context.skyAlert.stage === 'pruning';
    const orbitalBeamActive = inPruning && isBeamActive(context.skyAlert);
    const orbitalBeamTelegraphRatio = inPruning ? getBeamTelegraphRatio(context.skyAlert) : 0;

    if (!this.beamTrackingInitialized) {
      this.beamWorldX = Phaser.Math.Clamp(context.playerCenterX, 96, this.room.widthInPixels - 96);
      this.beamTrackingInitialized = true;
    }

    if (inPruning && !orbitalBeamActive) {
      // Smoothly track near player during early telegraph (0..0.78), then lock onto ground coordinate
      // during final 0.22 (approx 0.65s) so attentive players can cleanly dodge out of the reticle!
      if (orbitalBeamTelegraphRatio < 0.78) {
        const trackSpeedPxPerTick = 3.2;
        const targetX = Phaser.Math.Clamp(context.playerCenterX, 96, this.room.widthInPixels - 96);
        const dx = targetX - this.beamWorldX;
        if (Math.abs(dx) <= trackSpeedPxPerTick) {
          this.beamWorldX = targetX;
        } else {
          this.beamWorldX += Math.sign(dx) * trackSpeedPxPerTick;
        }
      }
    }

    if (orbitalBeamActive && !this.prevBeamActive) {
      this.scene.cameras.main?.shake(180, 0.005);
      context.onBeamFiredAudio?.();
    }
    this.prevBeamActive = orbitalBeamActive;

    let playerInBeam = false;
    if (orbitalBeamActive) {
      const halfW = this.cfg.beamWidthPx * 0.5;
      const beamCollider = new Phaser.Geom.Rectangle(
        this.beamWorldX - halfW,
        0,
        this.cfg.beamWidthPx,
        this.room.heightInPixels,
      );
      playerInBeam = Phaser.Geom.Intersects.RectangleToRectangle(context.playerRect, beamCollider);

      if (playerAlive && playerInBeam && this.beamDamageCooldown <= 0) {
        const knockDir = context.playerCenterX >= this.beamWorldX ? 1 : -1;
        const evt: HazardDamageEvent = {
          source: 'orbital_beam',
          rawDamage: this.cfg.beamRawDamage,
          effectiveDamage: this.cfg.beamRawDamage,
          damageKind: 'orbital_beam',
          parryable: false,
          knockbackX: knockDir * 240,
          x: this.beamWorldX,
          y: context.playerCenterY,
        };
        events.push(evt);
        context.onHazardDamage?.(evt);
        this.beamDamageCooldown = this.cfg.beamTickCooldownFrames;
      }
    }

    // -----------------------------------------------------------------------
    // 3. Cursed Radiation Grate Teaser (e.g. H01 Drain Hatch)
    // -----------------------------------------------------------------------
    let playerInRadiation = false;
    if (this.room.radiationZones.length > 0) {
      for (const rad of this.room.radiationZones) {
        if (Phaser.Geom.Intersects.RectangleToRectangle(context.playerRect, rad.rect)) {
          playerInRadiation = true;
          break;
        }
      }

      if (playerAlive && playerInRadiation && this.radiationDamageCooldown <= 0) {
        const resist = Phaser.Math.Clamp(
          Number.isFinite(context.playerRadiationResist) ? context.playerRadiationResist : 0,
          0,
          0.9,
        );
        const effectiveDamage = Math.max(1, Math.round(this.cfg.radiationRawDamage * (1 - resist)));
        const evt: HazardDamageEvent = {
          source: 'radiation_grate',
          rawDamage: this.cfg.radiationRawDamage,
          effectiveDamage,
          damageKind: 'radiation',
          parryable: false,
          knockbackX: 0,
          x: context.playerCenterX,
          y: context.playerRect.bottom - 10,
          radiationMitigatedRatio: resist,
        };
        events.push(evt);
        context.onHazardDamage?.(evt);
        this.radiationDamageCooldown = this.cfg.radiationTickCooldownFrames;
      }
    }

    // -----------------------------------------------------------------------
    // 4. Render Diegetic Hazard VFX Overlay
    // -----------------------------------------------------------------------
    this.renderOverlays({
      puddlesElectrified,
      isDischargeBurst,
      inPruning,
      orbitalBeamActive,
      orbitalBeamTelegraphRatio,
      groundY: Math.min(this.room.heightInPixels - 32, context.playerRect.bottom),
      astrolabeTier: context.astrolabeTier ?? 0,
    });

    return {
      events,
      puddlesElectrified,
      orbitalBeamActive,
      orbitalBeamTelegraphRatio,
      orbitalBeamWorldX: this.beamWorldX,
      playerInPuddle,
      playerInRadiation,
      playerInBeam,
    };
  }

  private swapSegmentsTile(segments: readonly HazardTileSegment[], newGid: number): void {
    const layer = this.room.hazardsLayer;
    if (!layer || segments.length === 0) return;
    for (const seg of segments) {
      for (let i = 0; i < seg.tileCount; i += 1) {
        layer.putTileAt(newGid, seg.tileX + i, seg.tileY);
      }
    }
  }

  private renderOverlays(state: {
    puddlesElectrified: boolean;
    isDischargeBurst: boolean;
    inPruning: boolean;
    orbitalBeamActive: boolean;
    orbitalBeamTelegraphRatio: number;
    groundY: number;
    astrolabeTier: number;
  }): void {
    const g = this.overlayGraphics;
    g.clear();
    const t = this.tickCount / 60;

    // A. Electrified puddle cyan-blue crackle arcs
    if (state.puddlesElectrified) {
      for (const puddle of this.room.puddleZones) {
        const baseAlpha = state.isDischargeBurst ? 0.88 : 0.34;
        const surfaceY = puddle.y + 8;

        g.fillStyle(GOTHIC_PALETTE.telemetryCyan, state.isDischargeBurst ? 0.24 : 0.08);
        g.fillRect(puddle.x, surfaceY - 8, puddle.width, 16);

        // Jagged lightning zigzag running across puddle surface
        const steps = Math.max(4, Math.floor(puddle.width / 18));
        g.lineStyle(state.isDischargeBurst ? 2.2 : 1.2, GOTHIC_PALETTE.telemetryCyanBright, baseAlpha);
        g.beginPath();
        for (let i = 0; i <= steps; i += 1) {
          const px = puddle.x + (puddle.width * i) / steps;
          const jitter =
            i === 0 || i === steps
              ? 0
              : Math.sin(this.tickCount * 1.9 + i * 2.7 + puddle.tileX) * (state.isDischargeBurst ? 8 : 3.5);
          const py = surfaceY - 2 + jitter;
          if (i === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.strokePath();

        if (state.isDischargeBurst) {
          // Rising spark needles
          for (let s = 0; s < 3; s += 1) {
            const sx = puddle.x + ((this.tickCount * 23 + s * 61) % Math.max(16, puddle.width));
            const h = 10 + ((this.tickCount + s * 7) % 14);
            g.lineStyle(1.4, GOTHIC_PALETTE.ivoryHighlight, 0.8);
            g.lineBetween(sx, surfaceY, sx + Math.sin(t * 25 + s) * 6, surfaceY - h);
          }
        }
      }
    }

    // B. Cursed radiation grate rising verdigris-green miasma wisps
    for (const rad of this.room.radiationZones) {
      const floorY = rad.tileY * this.room.tileSize;
      const pulse = 0.55 + 0.35 * Math.sin(t * 3.8 + rad.tileX);
      g.fillStyle(GOTHIC_PALETTE.radiationGreen, 0.14 * pulse);
      g.fillRect(rad.x, floorY - 26, rad.width, 28);

      for (let i = 0; i < 6; i += 1) {
        const phase = ((t * 0.75 + i * 0.19) % 1);
        const wx = rad.x + ((i + 0.5) / 6) * rad.width + Math.sin(t * 3.1 + i * 2.1) * 5;
        const wy = floorY - phase * 38;
        const alpha = (1 - phase) * 0.65;
        g.fillStyle(GOTHIC_PALETTE.radiationGreen, alpha);
        g.fillCircle(wx, wy, 2.2 + (1 - phase) * 2.2);
      }
    }

    // C. Auriel Phase 2 energized brass conduit rail visual crackle
    if (this.conduitsVisualSurging) {
      const surgePulse = 0.7 + 0.3 * Math.sin(t * 24);
      for (const rail of this.room.conduitRails) {
        const floorY = rail.tileY * this.room.tileSize;
        g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.22 * surgePulse);
        g.fillRect(rail.x, floorY - 16, rail.width, 20);
        g.lineStyle(2.4, GOTHIC_PALETTE.telemetryCyanBright, 0.82 * surgePulse);
        g.lineBetween(rail.x + 2, floorY - 2, rail.x + rail.width - 2, floorY - 2);
      }
    }

    // D. SkyAlert Pruning Orbital Beam — Ground Warning Reticle & Vertical Thermal Column
    if (state.inPruning) {
      const bx = this.beamWorldX;
      const roomH = this.room.heightInPixels;

      if (state.orbitalBeamActive) {
        const halfW = this.cfg.beamWidthPx * 0.5;
        const flicker = 0.88 + 0.12 * Math.sin(t * 48);

        // Outer crimson thermal halo + golden core + blinding white center
        g.fillStyle(GOTHIC_PALETTE.orbitalBeamEdge, 0.28 * flicker);
        g.fillRect(bx - halfW * 1.45, 0, this.cfg.beamWidthPx * 1.45, roomH);
        g.fillStyle(GOTHIC_PALETTE.crimsonHazard, 0.48 * flicker);
        g.fillRect(bx - halfW, 0, this.cfg.beamWidthPx, roomH);
        g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.78 * flicker);
        g.fillRect(bx - halfW * 0.55, 0, this.cfg.beamWidthPx * 0.55, roomH);
        g.fillStyle(GOTHIC_PALETTE.orbitalBeamCore, 0.96);
        g.fillRect(bx - 7, 0, 14, roomH);

        // Scorching ground impact ring
        g.fillStyle(GOTHIC_PALETTE.orbitalBeamCore, 0.82 * flicker);
        g.fillEllipse(bx, state.groundY, this.cfg.beamWidthPx * 2.1, 20);
        g.lineStyle(2.5, GOTHIC_PALETTE.orbitalBeamEdge, 0.85);
        g.strokeEllipse(bx, state.groundY, this.cfg.beamWidthPx * 2.5 + Math.sin(t * 36) * 8, 28);
      } else {
        // Ground target lock warning reticle tightening as telegraphRatio -> 1.0
        const r = Phaser.Math.Clamp(state.orbitalBeamTelegraphRatio, 0, 1);
        const locked = r >= 0.78;
        const spread = (1 - r) * 38;
        const alpha = 0.3 + r * 0.65;
        const reticleColor = locked
          ? GOTHIC_PALETTE.orbitalBeamEdge
          : state.astrolabeTier >= 2
            ? GOTHIC_PALETTE.telemetryCyanBright
            : GOTHIC_PALETTE.radiantGold;

        // Vertical sighting laser thread
        g.lineStyle(locked ? 2.4 : 1.4, GOTHIC_PALETTE.orbitalBeamEdge, alpha);
        g.lineBetween(bx, 0, bx, state.groundY);

        // Converging side bracket rails
        g.lineStyle(1.4, reticleColor, alpha * 0.85);
        g.lineBetween(bx - spread - 6, 0, bx - spread - 6, state.groundY);
        g.lineBetween(bx + spread + 6, 0, bx + spread + 6, state.groundY);

        // Ground warning reticle oval + danger zone fill
        const zoneW = this.cfg.beamWidthPx + spread * 1.4;
        g.fillStyle(GOTHIC_PALETTE.orbitalBeamEdge, 0.1 + r * 0.22);
        g.fillEllipse(bx, state.groundY, zoneW, 14);
        g.lineStyle(locked ? 2.6 : 1.6, reticleColor, alpha);
        g.strokeEllipse(bx, state.groundY, zoneW, 14);
      }
    }
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.overlayGraphics.destroy();
  }
}
