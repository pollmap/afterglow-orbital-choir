import Phaser from 'phaser';
import { GOTHIC_PALETTE } from '../vfx/GothicTileIndices';

export type LiftStopId = 'top' | 'mid' | 'bottom';

export interface LiftShaftSpec {
  readonly liftId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly cageWidth: number;
  readonly cageHeight: number;
  readonly speedPxPerSec: number;
  readonly stops: Readonly<Record<LiftStopId, { readonly y: number; readonly labelKo: string }>>;
  readonly unlocksFlag: string;
  readonly defaultStop: LiftStopId;
}

export interface LiftControlInput {
  readonly interactJustPressed?: boolean;
  readonly upJustPressed?: boolean;
  readonly downJustPressed?: boolean;
  readonly upHeld?: boolean;
  readonly downHeld?: boolean;
}

export interface LiftCallbacks {
  readonly onUnlockFlag?: (flagName: string) => void;
  readonly onLiftMove?: (durationSec: number, fromStop: LiftStopId, toStop: LiftStopId) => void;
  readonly onStopReached?: (stop: LiftStopId) => void;
}

export interface LiftSnapshot {
  readonly currentStop: LiftStopId;
  readonly targetStop: LiftStopId;
  readonly isMoving: boolean;
  readonly cageY: number;
  readonly playerOnCage: boolean;
  readonly promptTextKo: string | null;
}

const STOP_ORDER: readonly LiftStopId[] = ['top', 'mid', 'bottom'];

/**
 * Manages the 2-stop vertical Gothic freight elevator in `L08_SHORTCUT_LIFT` (`1280x1920`).
 *
 * Uses a Phaser 4.3 kinematic immovable Arcade Physics platform (`setDirectControl(true)`)
 * paired with smooth vertical rider seating so ascending and descending 1408px feels
 * rock-solid with zero bounce or tunnel-through.
 */
export class LiftController {
  private readonly scene: Phaser.Scene;
  public readonly spec: LiftShaftSpec;
  private readonly callbacks: LiftCallbacks;

  private readonly deckZone: Phaser.GameObjects.Zone;
  public readonly deckBody: Phaser.Physics.Arcade.Body;
  private readonly cageGraphics: Phaser.GameObjects.Graphics;
  private readonly shaftUiGraphics: Phaser.GameObjects.Graphics;
  private readonly stopLabels: Phaser.GameObjects.Text[] = [];
  private readonly colliders: Phaser.Physics.Arcade.Collider[] = [];

  private currentStop: LiftStopId;
  private targetStop: LiftStopId;
  private isMoving = false;
  private cageTopY: number;
  private startedRideFromTop = false;
  private unlockedEmitted = false;
  private lastPlayerOnCage = false;
  private destroyed = false;

  constructor(
    scene: Phaser.Scene,
    spec: LiftShaftSpec,
    options: { initialStop?: LiftStopId; alreadyUnlocked?: boolean; callbacks?: LiftCallbacks } = {},
  ) {
    this.scene = scene;
    this.spec = spec;
    this.callbacks = options.callbacks ?? {};
    this.unlockedEmitted = Boolean(options.alreadyUnlocked);

    const startStop: LiftStopId = options.initialStop ?? spec.defaultStop;
    this.currentStop = startStop;
    this.targetStop = startStop;
    this.cageTopY = spec.stops[startStop].y;

    // Create Phaser 4 Arcade Physics dynamic immovable kinematic deck
    this.deckZone = scene.add.zone(
      spec.centerX,
      this.cageTopY + spec.cageHeight * 0.5,
      spec.cageWidth,
      spec.cageHeight,
    );
    scene.physics.add.existing(this.deckZone, false);
    this.deckBody = this.deckZone.body as Phaser.Physics.Arcade.Body;
    this.deckBody.setImmovable(true);
    this.deckBody.setAllowGravity(false);
    this.deckBody.setDirectControl(true);
    this.deckBody.setFriction(1, 0);
    // One-way top deck so the player can never get crushed or snagged on edges
    this.deckBody.checkCollision.down = false;
    this.deckBody.checkCollision.left = false;
    this.deckBody.checkCollision.right = false;
    this.deckBody.checkCollision.up = true;

    this.shaftUiGraphics = scene.add.graphics().setDepth(3);
    this.cageGraphics = scene.add.graphics().setDepth(6);

    // Diegetic gilded brass station plaques mounted beside each stop
    for (const stopId of STOP_ORDER) {
      const stop = spec.stops[stopId];
      const label = scene.add
        .text(spec.centerX, stop.y - 108, stop.labelKo, {
          fontFamily: '"Cinzel", "Noto Serif KR", Georgia, serif',
          fontSize: '13px',
          color: GOTHIC_PALETTE.css.ivoryText,
          backgroundColor: '#090b10aa',
          padding: { left: 8, right: 8, top: 3, bottom: 3 },
        })
        .setOrigin(0.5, 0.5)
        .setDepth(4);
      this.stopLabels.push(label);
    }

    this.renderShaftIndicators(0);
    this.renderCage(0);
  }

  /** Attaches the player (or any dynamic physics GameObject) to collide with and ride the lift deck. */
  public attachRider(
    rider: Phaser.Types.Physics.Arcade.GameObjectWithDynamicBody,
    processCallback?: Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
  ): Phaser.Physics.Arcade.Collider {
    const collider = this.scene.physics.add.collider(
      rider,
      this.deckZone,
      undefined,
      processCallback,
    );
    this.colliders.push(collider);
    return collider;
  }

  public getCurrentStop(): LiftStopId {
    return this.currentStop;
  }

  public getTargetStop(): LiftStopId {
    return this.targetStop;
  }

  public getIsMoving(): boolean {
    return this.isMoving;
  }

  public getCageTopY(): number {
    return this.cageTopY;
  }

  /** Commands the elevator cage to travel smoothly to `stop`. Returns true if movement started. */
  public commandToStop(stop: LiftStopId): boolean {
    if (this.destroyed) return false;
    const destY = this.spec.stops[stop].y;
    if (Math.abs(destY - this.cageTopY) < 2) {
      this.currentStop = stop;
      this.targetStop = stop;
      this.isMoving = false;
      return false;
    }

    const fromStop = this.currentStop;
    if (fromStop === 'top' && stop !== 'top') {
      this.startedRideFromTop = true;
      this.emitUnlockIfNeeded();
    }

    this.targetStop = stop;
    this.isMoving = true;

    const distancePx = Math.abs(destY - this.cageTopY);
    const durationSec = Math.max(0.6, distancePx / Math.max(60, this.spec.speedPxPerSec));
    this.callbacks.onLiftMove?.(durationSec, fromStop, stop);
    return true;
  }

  /** Moves one stop up (-1) or down (+1). */
  public stepStop(direction: -1 | 1): boolean {
    const baseStop = this.isMoving ? this.targetStop : this.currentStop;
    const idx = STOP_ORDER.indexOf(baseStop);
    const nextIdx = Phaser.Math.Clamp(idx + direction, 0, STOP_ORDER.length - 1);
    if (nextIdx === idx) return false;
    return this.commandToStop(STOP_ORDER[nextIdx]);
  }

  /** Calls the lift cage to whichever stop is closest to the player's current Y coordinate. */
  public callToNearestStop(playerY: number): boolean {
    const nearest = this.findNearestStop(playerY);
    if (nearest === 'top') {
      this.emitUnlockIfNeeded();
    }
    return this.commandToStop(nearest);
  }

  public findNearestStop(worldY: number): LiftStopId {
    let best: LiftStopId = 'top';
    let bestDist = Number.POSITIVE_INFINITY;
    for (const stopId of STOP_ORDER) {
      const d = Math.abs(worldY - this.spec.stops[stopId].y);
      if (d < bestDist) {
        bestDist = d;
        best = stopId;
      }
    }
    return best;
  }

  public isPlayerOnCage(playerBody: Phaser.Physics.Arcade.Body): boolean {
    const px = playerBody.center.x;
    const halfW = this.spec.cageWidth * 0.5 + 8;
    if (Math.abs(px - this.spec.centerX) > halfW) return false;
    const feetY = playerBody.bottom;
    return feetY >= this.cageTopY - 14 && feetY <= this.cageTopY + 26;
  }

  public isPlayerNearCallButton(playerX: number, playerY: number): LiftStopId | null {
    const distFromShaftCenter = Math.abs(playerX - this.spec.centerX);
    if (distFromShaftCenter < this.spec.cageWidth * 0.45 || distFromShaftCenter > 290) {
      return null;
    }
    for (const stopId of STOP_ORDER) {
      const sy = this.spec.stops[stopId].y;
      if (Math.abs(playerY - (sy - 32)) <= 64) {
        return stopId;
      }
    }
    return null;
  }

  public getPromptText(playerBody: Phaser.Physics.Arcade.Body): string | null {
    if (this.isMoving) {
      return `화물 승강기 운행 중 → ${this.spec.stops[this.targetStop].labelKo}`;
    }

    if (this.isPlayerOnCage(playerBody)) {
      if (this.currentStop === 'top') {
        return '[S / E] 화물 승강기 하강 — 중층 L04 / 하층 H01';
      }
      if (this.currentStop === 'mid') {
        return '[W] 상층 L07  |  [S / E] 하층 H01 승강기 조작';
      }
      return '[W / E] 화물 승강기 상승 — 중층 L04 / 상층 L07';
    }

    const nearStop = this.isPlayerNearCallButton(playerBody.center.x, playerBody.center.y);
    if (nearStop && nearStop !== this.currentStop) {
      return `[E] 화물 승강기 호출 (${this.spec.stops[nearStop].labelKo})`;
    }
    return null;
  }

  /**
   * Advances elevator motion at fixed or frame delta, carries the player cleanly vertically,
   * handles E / W / S stop controls & call levers, and updates Gothic visuals.
   */
  public update(
    timeMs: number,
    deltaMs: number,
    playerBody: Phaser.Physics.Arcade.Body | null,
    input: LiftControlInput = {},
  ): LiftSnapshot {
    if (this.destroyed) {
      return {
        currentStop: this.currentStop,
        targetStop: this.targetStop,
        isMoving: false,
        cageY: this.cageTopY,
        playerOnCage: false,
        promptTextKo: null,
      };
    }

    const dt = Math.min(0.05, Math.max(0, deltaMs / 1000));
    const onCage = playerBody ? this.isPlayerOnCage(playerBody) : false;
    this.lastPlayerOnCage = onCage;

    // 1. Handle Player Controls (on-board stop selector OR landing call button)
    if (playerBody) {
      if (onCage && !this.isMoving) {
        if (input.upJustPressed) {
          this.stepStop(-1);
        } else if (input.downJustPressed) {
          this.stepStop(1);
        } else if (input.interactJustPressed) {
          if (input.upHeld && this.currentStop !== 'top') {
            this.stepStop(-1);
          } else if (input.downHeld && this.currentStop !== 'bottom') {
            this.stepStop(1);
          } else if (this.currentStop === 'top') {
            this.commandToStop('mid');
          } else if (this.currentStop === 'mid') {
            this.commandToStop('bottom');
          } else {
            this.commandToStop('mid');
          }
        }
      } else if (input.interactJustPressed) {
        const nearStop = this.isPlayerNearCallButton(playerBody.center.x, playerBody.center.y);
        if (nearStop && nearStop !== this.currentStop) {
          this.commandToStop(nearStop);
        }
      }
    }

    // 2. Smooth constant-speed kinematic vertical step + seamless rider carry
    const prevTopY = this.cageTopY;
    if (this.isMoving) {
      const destY = this.spec.stops[this.targetStop].y;
      const diff = destY - this.cageTopY;
      const maxStep = this.spec.speedPxPerSec * dt;

      if (Math.abs(diff) <= maxStep) {
        this.cageTopY = destY;
        this.currentStop = this.targetStop;
        this.isMoving = false;

        if (this.startedRideFromTop || this.currentStop === 'mid' || this.currentStop === 'bottom') {
          this.emitUnlockIfNeeded();
        }
        this.scene.cameras.main?.shake(90, 0.0018);
        this.callbacks.onStopReached?.(this.currentStop);
      } else {
        this.cageTopY += Math.sign(diff) * maxStep;
      }
    }

    const deltaY = this.cageTopY - prevTopY;
    this.deckZone.setPosition(this.spec.centerX, this.cageTopY + this.spec.cageHeight * 0.5);

    // Explicitly carry standing rider vertically so downward rides stay glued without jitter
    if (playerBody && onCage && deltaY !== 0 && playerBody.velocity.y >= -15) {
      const riderObj = playerBody.gameObject as unknown as { y?: number } | null;
      if (riderObj && typeof riderObj.y === 'number') {
        riderObj.y += deltaY;
      }
      playerBody.y += deltaY;
      if (deltaY > 0 && playerBody.velocity.y < 0) {
        playerBody.velocity.y = 0;
      }
    }

    const timeSec = timeMs * 0.001;
    this.renderShaftIndicators(timeSec);
    this.renderCage(timeSec);

    return {
      currentStop: this.currentStop,
      targetStop: this.targetStop,
      isMoving: this.isMoving,
      cageY: this.cageTopY,
      playerOnCage: this.lastPlayerOnCage,
      promptTextKo: playerBody ? this.getPromptText(playerBody) : null,
    };
  }

  private emitUnlockIfNeeded(): void {
    if (this.unlockedEmitted) return;
    this.unlockedEmitted = true;
    this.callbacks.onUnlockFlag?.(this.spec.unlocksFlag);
  }

  private renderShaftIndicators(timeSec: number): void {
    const g = this.shaftUiGraphics;
    g.clear();

    const leftX = this.spec.x;
    const rightX = this.spec.x + this.spec.width;
    const shaftTop = this.spec.y - 160;
    const shaftBottom = this.spec.stops.bottom.y;

    // Guide rails running the full height of the 1920px shaft
    g.fillStyle(GOTHIC_PALETTE.ironDark, 0.9);
    g.fillRect(leftX + 2, shaftTop, 5, shaftBottom - shaftTop);
    g.fillRect(rightX - 7, shaftTop, 5, shaftBottom - shaftTop);
    g.fillStyle(GOTHIC_PALETTE.brassConduit, 0.45);
    g.fillRect(leftX + 4, shaftTop, 1.5, shaftBottom - shaftTop);
    g.fillRect(rightX - 5, shaftTop, 1.5, shaftBottom - shaftTop);

    // Stop alignment markers & glowing indicator lamps
    const pulse = 0.72 + 0.28 * Math.sin(timeSec * 4.5);
    for (const stopId of STOP_ORDER) {
      const sy = this.spec.stops[stopId].y;
      const isCurrent = !this.isMoving && this.currentStop === stopId;
      const isTarget = this.isMoving && this.targetStop === stopId;
      const lampCol = isCurrent
        ? GOTHIC_PALETTE.radiantGold
        : isTarget
          ? GOTHIC_PALETTE.telemetryCyanBright
          : GOTHIC_PALETTE.stoneMid;

      g.fillStyle(GOTHIC_PALETTE.ironDark, 0.95);
      g.fillRect(leftX - 24, sy - 42, 16, 26);
      g.fillRect(rightX + 8, sy - 42, 16, 26);

      g.fillStyle(lampCol, (isCurrent || isTarget ? 0.92 : 0.45) * pulse);
      g.fillCircle(leftX - 16, sy - 29, 4.5);
      g.fillCircle(rightX + 16, sy - 29, 4.5);
    }
  }

  private renderCage(timeSec: number): void {
    const g = this.cageGraphics;
    g.clear();

    const cx = this.spec.centerX;
    const halfW = this.spec.cageWidth * 0.5;
    const left = cx - halfW;
    const right = cx + halfW;
    const topY = this.cageTopY;
    const deckH = this.spec.cageHeight;
    const frameH = 128;
    const roofY = topY - frameH;

    // Twin heavy iron hoist chains extending from cage crown to shaft ceiling
    g.lineStyle(3, GOTHIC_PALETTE.ironDark, 0.95);
    g.lineBetween(cx - 56, 32, cx - 56, roofY);
    g.lineBetween(cx + 56, 32, cx + 56, roofY);
    g.lineStyle(1.2, GOTHIC_PALETTE.ironHighlight, 0.65);
    g.lineBetween(cx - 55, 32, cx - 55, roofY);
    g.lineBetween(cx + 57, 32, cx + 57, roofY);

    // Back iron scissor-lattice cage screen (translucent so player stays crisp)
    g.lineStyle(1.8, GOTHIC_PALETTE.ironDark, 0.65);
    for (let x = left + 16; x < right - 12; x += 28) {
      g.lineBetween(x, roofY + 14, x + 28, topY);
      g.lineBetween(x + 28, roofY + 14, x, topY);
    }

    // Side gothic stanchions & pointed overhead arch gantry
    g.fillStyle(GOTHIC_PALETTE.ironDark, 0.96);
    g.fillRect(left, roofY, 8, frameH + deckH);
    g.fillRect(right - 8, roofY, 8, frameH + deckH);
    g.fillRect(left, roofY, this.spec.cageWidth, 10);

    // Tarnished brass cornice molding & hoist cross-beam
    g.lineStyle(2, GOTHIC_PALETTE.tarnishedGold, 0.85);
    g.strokeRect(left + 1, roofY + 1, this.spec.cageWidth - 2, 9);
    g.lineBetween(cx - 56, roofY, cx, roofY - 18);
    g.lineBetween(cx + 56, roofY, cx, roofY - 18);

    // Hanging warm Gothic brass lantern lamp inside cage center
    const lanternFlicker = 0.78 + 0.22 * Math.sin(timeSec * 8.1);
    const lanternCol = this.isMoving ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.amberTorch;
    g.fillStyle(lanternCol, 0.18 * lanternFlicker);
    g.fillCircle(cx, roofY + 26, 26);
    g.fillStyle(lanternCol, 0.92 * lanternFlicker);
    g.fillCircle(cx, roofY + 26, 5);

    // Heavy riveted steel platform floor deck
    g.fillStyle(GOTHIC_PALETTE.ironDark, 1);
    g.fillRect(left - 2, topY, this.spec.cageWidth + 4, deckH);
    g.fillStyle(GOTHIC_PALETTE.ironHighlight, 0.92);
    g.fillRect(left - 2, topY, this.spec.cageWidth + 4, 4);
    g.fillStyle(GOTHIC_PALETTE.tarnishedGold, 0.85);
    g.fillRect(left + 4, topY + 4, this.spec.cageWidth - 8, 2);

    // Brass rivets along deck beam
    g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.9);
    for (let rx = left + 14; rx <= right - 14; rx += 24) {
      g.fillCircle(rx, topY + 13, 2);
    }

    // Central brass pedestal control wheel on cage deck
    g.fillStyle(GOTHIC_PALETTE.brassConduit, 0.95);
    g.fillRect(cx - 5, topY - 28, 10, 28);
    g.lineStyle(2, this.lastPlayerOnCage ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.tarnishedGold, 0.95);
    g.strokeCircle(cx, topY - 30, 8);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const c of this.colliders) {
      c.destroy();
    }
    this.colliders.length = 0;
    for (const label of this.stopLabels) {
      label.destroy();
    }
    this.stopLabels.length = 0;
    this.cageGraphics.destroy();
    this.shaftUiGraphics.destroy();
    this.deckZone.destroy();
  }
}
