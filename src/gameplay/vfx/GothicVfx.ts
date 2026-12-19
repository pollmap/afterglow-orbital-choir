import Phaser from 'phaser';
import { GOTHIC_PALETTE } from './GothicTileIndices';

export type GothicClassId =
  | 'wayfarer_knight'
  | 'choir_cleric'
  | 'star_reader'
  | 'inquisitor'
  | 'leaden_penitent'
  | 'excommunicated_blade';

export type RigAttackPhase = 'none' | 'startup' | 'active' | 'recovery';
export type RigAttackKind = 'light' | 'heavy' | 'guard_counter';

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
  | 'rite_veil_step';

export interface GothicCharacterRigState {
  x: number;
  y: number;
  classId: string;
  facing: 1 | -1;
  timeSec: number;
  vx?: number;
  vy?: number;
  onGround?: boolean;
  attackPhase?: RigAttackPhase;
  attackKind?: RigAttackKind;
  /** 0..1 normalized progress within the current attack phase */
  attackProgress?: number;
  isGuarding?: boolean;
  isDeflecting?: boolean;
  isDodging?: boolean;
  isHurt?: boolean;
  hasPoiseBuff?: boolean;
  /** 0..1 interference charge gauge fill */
  interferenceRatio?: number;
  /** 'center' assumes y is midpoint of a 68px character; 'bottom' places feet at y */
  anchor?: 'center' | 'bottom';
  scale?: number;
}

export interface AurielDualRigState {
  x: number;
  y: number;
  facing: 1 | -1;
  timeSec: number;
  /** 0..1 remaining golden angelic Veil integrity */
  veilRatio: number;
  veilBroken: boolean;
  phase?: 1 | 2;
  attackId?: string | null;
  attackPhase?: RigAttackPhase;
  attackProgress?: number;
  isStaggered?: boolean;
  isHurt?: boolean;
  anchor?: 'center' | 'bottom';
  scale?: number;
}

export interface StandardEnemyRigState {
  x: number;
  y: number;
  enemyId: 'causeway_watcher' | 'cathedral_sentinel' | string;
  facing: 1 | -1;
  timeSec: number;
  veilRatio: number;
  veilBroken: boolean;
  attackPhase?: RigAttackPhase;
  attackProgress?: number;
  isStaggered?: boolean;
  isHurt?: boolean;
  anchor?: 'center' | 'bottom';
}

export interface RiteVfxOptions {
  rangePx?: number;
  aoeRadiusPx?: number;
  originX?: number;
  originY?: number;
}

export interface VeilBreakBurstOptions {
  isBoss?: boolean;
  shardCount?: number;
  shakeCamera?: boolean;
}

interface ClassVisualStyle {
  cloakDark: number;
  cloakMid: number;
  cloakTrim: number;
  armorDark: number;
  armorLight: number;
  weaponBlade: number;
  weaponAccent: number;
  slashColor: number;
  slashCore: number;
  reachPx: number;
}

const CLASS_STYLES: Record<GothicClassId, ClassVisualStyle> = {
  wayfarer_knight: {
    cloakDark: 0x262d38,
    cloakMid: 0x3b4554,
    cloakTrim: 0x8f7748,
    armorDark: 0x47515e,
    armorLight: 0xbac6d4,
    weaponBlade: 0xdce4ee,
    weaponAccent: 0xc89d42,
    slashColor: 0xcbd5e1,
    slashCore: 0xf8fafc,
    reachPx: 76,
  },
  choir_cleric: {
    cloakDark: 0x3a2a28,
    cloakMid: 0x7a232e,
    cloakTrim: 0xe6c886,
    armorDark: 0x5c5346,
    armorLight: 0xe7dcc2,
    weaponBlade: 0xdcb45c,
    weaponAccent: 0xfff0c2,
    slashColor: 0xf3d078,
    slashCore: 0xfff8e1,
    reachPx: 70,
  },
  star_reader: {
    cloakDark: 0x162236,
    cloakMid: 0x223857,
    cloakTrim: 0x38bdf8,
    armorDark: 0x334155,
    armorLight: 0x94a3b8,
    weaponBlade: 0xbae6fd,
    weaponAccent: 0xd4a359,
    slashColor: 0x38bdf8,
    slashCore: 0xe0f7ff,
    reachPx: 84,
  },
  inquisitor: {
    cloakDark: 0x24171c,
    cloakMid: 0x5c1a24,
    cloakTrim: 0xd4a359,
    armorDark: 0x38343a,
    armorLight: 0xa69b8d,
    weaponBlade: 0xd6d3ce,
    weaponAccent: 0xd4a359,
    slashColor: 0xe5a94c,
    slashCore: 0xfff2cc,
    reachPx: 102,
  },
  leaden_penitent: {
    cloakDark: 0x1a1e24,
    cloakMid: 0x2c333d,
    cloakTrim: 0x6b7785,
    armorDark: 0x39414c,
    armorLight: 0x8d99a8,
    weaponBlade: 0x9aa6b5,
    weaponAccent: 0x55606e,
    slashColor: 0x94a3b8,
    slashCore: 0xe2e8f0,
    reachPx: 96,
  },
  excommunicated_blade: {
    cloakDark: 0x1b1526,
    cloakMid: 0x33244a,
    cloakTrim: 0xa78bfa,
    armorDark: 0x262433,
    armorLight: 0x7e7694,
    weaponBlade: 0xc4b5fd,
    weaponAccent: 0x38bdf8,
    slashColor: 0xa78bfa,
    slashCore: 0xf3e8ff,
    reachPx: 62,
  },
};

function resolveClassId(raw: string): GothicClassId {
  if (raw in CLASS_STYLES) {
    return raw as GothicClassId;
  }
  return 'wayfarer_knight';
}

/**
 * Draws an articulated multi-part Dark Medieval Gothic character silhouette directly onto a Graphics object.
 * Supports all 6 canonical V4.0 starting classes with distinct helm/hood, physics-swaying cloak,
 * articulated run/jump/guard/attack posture, weapon geometry, and luminous slash smear arcs.
 */
export function drawGothicCharacterRig(
  g: Phaser.GameObjects.Graphics,
  state: GothicCharacterRigState,
): void {
  const cls = resolveClassId(state.classId);
  const style = CLASS_STYLES[cls];
  const f = state.facing;
  const s = state.scale ?? 1;
  const vx = state.vx ?? 0;
  const vy = state.vy ?? 0;
  const onGround = state.onGround ?? true;
  const phase = state.attackPhase ?? 'none';
  const kind = state.attackKind ?? 'light';
  const prog = Phaser.Math.Clamp(state.attackProgress ?? 0, 0, 1);
  const t = state.timeSec;

  const feetY = state.anchor === 'bottom' ? state.y : state.y + 34 * s;
  const speedRatio = Phaser.Math.Clamp(Math.abs(vx) / 230, 0, 1);
  const breath = Math.sin(t * 3.1) * 1.4 * s;
  const runCycle = onGround ? Math.sin(t * 14.5) * speedRatio : 0;
  const dodgeLean = state.isDodging ? 10 * f * s : 0;
  const attackLean =
    phase === 'startup'
      ? -6 * f * s
      : phase === 'active'
        ? 9 * f * s
        : phase === 'recovery'
          ? 4 * f * s
          : 0;
  const forwardLean = (vx * 0.025) * s + dodgeLean + attackLean;
  const isHeavyClass = cls === 'leaden_penitent';
  const bodyScaleW = isHeavyClass ? 1.24 : cls === 'excommunicated_blade' ? 0.9 : 1.0;

  const hipX = state.x + forwardLean * 0.35;
  const hipY = feetY - 24 * s + (state.isDodging ? 6 * s : 0) + Math.abs(runCycle) * 2 * s;
  const shoulderX = state.x + forwardLean * 0.78;
  const shoulderY = hipY - 22 * s + breath;
  const headX = shoulderX + 1.5 * f * s;
  const headY = shoulderY - 12 * s;

  const baseAlpha = state.isDodging ? 0.55 : 1;
  const hurtFlash = state.isHurt ? 1 : 0;

  // 0. Poise / Iron Vow obsidian aura or high Interference subtle glow
  if (state.hasPoiseBuff) {
    g.lineStyle(2.4 * s, GOTHIC_PALETTE.tarnishedGold, 0.72);
    g.strokeEllipse(state.x, feetY - 32 * s, 46 * s, 66 * s);
    g.fillStyle(0x1f2430, 0.24);
    g.fillEllipse(state.x, feetY - 32 * s, 44 * s, 64 * s);
  }
  const intRatio = Phaser.Math.Clamp(state.interferenceRatio ?? 0, 0, 1);
  if (intRatio >= 0.65) {
    const glowCol = intRatio >= 0.9 ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
    g.lineStyle(1.4 * s, glowCol, (intRatio - 0.55) * 0.75);
    g.strokeCircle(shoulderX, shoulderY + 6 * s, (20 + Math.sin(t * 14) * 3) * s);
  }

  // 1. Physics-swaying tattered Gothic cloak (drawn behind legs & torso)
  const cloakDrag = (-vx * 0.14 - f * 10) * s;
  const cloakLift = onGround ? 0 : Phaser.Math.Clamp(-vy * 0.035, -14, 18) * s;
  const windWave1 = Math.sin(t * 5.8) * (4 + speedRatio * 7) * s;
  const windWave2 = Math.cos(t * 7.1 + 0.8) * (5 + speedRatio * 9) * s;
  const cloakTailX = shoulderX + cloakDrag * 1.45 + windWave2;
  const cloakTailY = feetY - 6 * s - cloakLift;

  g.fillStyle(hurtFlash ? 0xffffff : style.cloakDark, 0.95 * baseAlpha);
  g.beginPath();
  g.moveTo(shoulderX - 7 * f * s, shoulderY - 2 * s);
  g.lineTo(shoulderX + 6 * f * s, shoulderY + 2 * s);
  g.lineTo(hipX + cloakDrag * 0.5 + 5 * f * s, hipY + 12 * s);
  g.lineTo(cloakTailX + 8 * f * s, cloakTailY - 4 * s);
  g.lineTo(cloakTailX - 8 * f * s + windWave1 * 0.5, cloakTailY + 3 * s);
  g.lineTo(shoulderX + cloakDrag * 0.75 - 10 * f * s, hipY + 2 * s);
  g.closePath();
  g.fillPath();

  // Secondary inner cloak fold + gilded/violet hem highlight
  g.fillStyle(style.cloakMid, 0.82 * baseAlpha);
  g.beginPath();
  g.moveTo(shoulderX - 5 * f * s, shoulderY);
  g.lineTo(shoulderX + 2 * f * s, shoulderY + 4 * s);
  g.lineTo(cloakTailX + 2 * f * s, cloakTailY - 3 * s);
  g.lineTo(cloakTailX - 6 * f * s, cloakTailY + 1 * s);
  g.closePath();
  g.fillPath();

  g.lineStyle(1.4 * s, style.cloakTrim, 0.75 * baseAlpha);
  g.lineBetween(cloakTailX - 7 * f * s, cloakTailY + 1 * s, cloakTailX + 7 * f * s, cloakTailY - 4 * s);

  // Excommunicated Blade extra split assassin scarf streaming behind
  if (cls === 'excommunicated_blade') {
    g.lineStyle(3.2 * s, style.cloakTrim, 0.85 * baseAlpha);
    g.beginPath();
    g.moveTo(shoulderX - 3 * f * s, shoulderY - 3 * s);
    g.lineTo(shoulderX + cloakDrag * 1.15, shoulderY + 4 * s + windWave1);
    g.lineTo(shoulderX + cloakDrag * 1.85, shoulderY + 12 * s + windWave2);
    g.strokePath();
  }

  // 2. Articulated Legs & Greaves
  const stride = 11 * s * runCycle;
  const airLegOffset = onGround ? 0 : (vy < 0 ? -5 : 4) * s;
  const backFootX = hipX - stride - 4 * f * s;
  const backFootY = feetY + (onGround ? Math.max(0, -runCycle) * -4 * s : airLegOffset);
  const frontFootX = hipX + stride + 5 * f * s;
  const frontFootY = feetY + (onGround ? Math.max(0, runCycle) * -4 * s : -airLegOffset * 0.6);

  // Back leg
  g.lineStyle(5.5 * bodyScaleW * s, style.armorDark, baseAlpha);
  g.lineBetween(hipX - 2 * f * s, hipY, (hipX + backFootX) * 0.5 + 3 * f * s, (hipY + backFootY) * 0.5);
  g.lineBetween((hipX + backFootX) * 0.5 + 3 * f * s, (hipY + backFootY) * 0.5, backFootX, backFootY - 2 * s);
  // Front leg
  g.lineStyle(6 * bodyScaleW * s, hurtFlash ? 0xffffff : style.armorLight, baseAlpha);
  g.lineBetween(hipX + 2 * f * s, hipY, (hipX + frontFootX) * 0.5 + 4 * f * s, (hipY + frontFootY) * 0.5);
  g.lineBetween((hipX + frontFootX) * 0.5 + 4 * f * s, (hipY + frontFootY) * 0.5, frontFootX, frontFootY - 2 * s);
  // Sabatons / Boots
  g.fillStyle(0x1b2029, baseAlpha);
  g.fillRect(backFootX - 4 * s, backFootY - 4 * s, 9 * s, 4 * s);
  g.fillRect(frontFootX - 4 * s, frontFootY - 4 * s, 10 * s, 4 * s);

  // 3. Torso Cuirass / Tunic + Pauldrons
  const torsoW = 15 * bodyScaleW * s;
  g.fillStyle(hurtFlash ? 0xffffff : style.armorDark, baseAlpha);
  g.fillRoundedRect(shoulderX - torsoW * 0.5, shoulderY, torsoW, 24 * s, 4 * s);
  // Breastplate ridge & liturgical belt
  g.fillStyle(style.armorLight, 0.85 * baseAlpha);
  g.fillRoundedRect(shoulderX - torsoW * 0.36 + f * s, shoulderY + 2 * s, torsoW * 0.68, 13 * s, 3 * s);
  g.fillStyle(style.cloakTrim, baseAlpha);
  g.fillRect(hipX - torsoW * 0.52, hipY - 3 * s, torsoW * 1.04, 3.5 * s);

  // Class-specific shoulder accent
  if (cls === 'leaden_penitent') {
    // Bulky riveted leaden layered pauldrons
    g.fillStyle(style.armorLight, baseAlpha);
    g.fillEllipse(shoulderX - 3 * f * s, shoulderY + 3 * s, 18 * s, 12 * s);
    g.lineStyle(1.6 * s, 0x1b2029, baseAlpha);
    g.strokeEllipse(shoulderX - 3 * f * s, shoulderY + 3 * s, 18 * s, 12 * s);
  } else if (cls === 'star_reader') {
    // Orbiting brass astrolabe shoulder ring!
    const ringX = shoulderX - 10 * f * s;
    const ringY = shoulderY - 4 * s + Math.sin(t * 2.6) * 2 * s;
    g.lineStyle(1.5 * s, GOTHIC_PALETTE.tarnishedGold, 0.9 * baseAlpha);
    g.strokeCircle(ringX, ringY, 8 * s);
    g.fillStyle(GOTHIC_PALETTE.telemetryCyan, 0.9 * baseAlpha);
    g.fillCircle(ringX + Math.cos(t * 3.5) * 8 * s, ringY + Math.sin(t * 3.5) * 4 * s, 2 * s);
  } else if (cls === 'choir_cleric') {
    // Liturgical gold-bordered stole hanging down front
    g.fillStyle(style.cloakMid, baseAlpha);
    g.fillRect(shoulderX + 2 * f * s - 2.5 * s, shoulderY + 3 * s, 5 * s, 26 * s);
    g.fillStyle(style.cloakTrim, baseAlpha);
    g.fillRect(shoulderX + 2 * f * s - 1 * s, shoulderY + 6 * s, 2 * s, 20 * s);
  } else {
    // Standard forged pauldron
    g.fillStyle(style.armorLight, baseAlpha);
    g.fillEllipse(shoulderX - 1 * f * s, shoulderY + 2 * s, 11 * s, 7 * s);
  }

  // 4. Class-distinct Head / Helm / Hood Silhouette
  drawClassHeadgear(g, cls, headX, headY, f, s, style, baseAlpha, hurtFlash > 0);

  // 5. Off-hand Gear (Shield / Censer / Second Curved Dagger)
  const offHandX = shoulderX + (state.isGuarding || state.isDeflecting ? 15 : 8) * f * s;
  const offHandY = shoulderY + (state.isGuarding || state.isDeflecting ? 7 : 12) * s;
  if (cls === 'wayfarer_knight' || state.isGuarding || state.isDeflecting) {
    const shieldCol = state.isDeflecting
      ? GOTHIC_PALETTE.radiantGold
      : state.isGuarding
        ? GOTHIC_PALETTE.telemetryCyan
        : style.armorLight;
    g.fillStyle(style.armorDark, baseAlpha);
    g.fillRoundedRect(offHandX - 4 * s, offHandY - 12 * s, 8 * s, 24 * s, 3 * s);
    g.lineStyle(2 * s, shieldCol, baseAlpha);
    g.strokeRoundedRect(offHandX - 4 * s, offHandY - 12 * s, 8 * s, 24 * s, 3 * s);
  } else if (cls === 'choir_cleric') {
    // Hanging glowing brass incense censer
    const sway = Math.sin(t * 4.5) * 4 * s;
    g.lineStyle(1.2 * s, GOTHIC_PALETTE.tarnishedGold, 0.85 * baseAlpha);
    g.lineBetween(offHandX, offHandY, offHandX + sway, offHandY + 13 * s);
    g.fillStyle(GOTHIC_PALETTE.radiantGold, baseAlpha);
    g.fillCircle(offHandX + sway, offHandY + 15 * s, 3.6 * s);
  } else if (cls === 'excommunicated_blade') {
    // Reverse-grip off-hand curved dagger
    g.lineStyle(2.4 * s, style.weaponBlade, baseAlpha);
    g.lineBetween(offHandX, offHandY, offHandX - 16 * f * s, offHandY + 6 * s);
  }

  // 6. Primary Weapon Arm, Weapon Silhouette & Luminous Slash Smear Arcs
  drawClassWeaponAndSlash(g, cls, shoulderX, shoulderY, f, s, style, phase, kind, prog, baseAlpha);
}

function drawClassHeadgear(
  g: Phaser.GameObjects.Graphics,
  cls: GothicClassId,
  hx: number,
  hy: number,
  f: 1 | -1,
  s: number,
  style: ClassVisualStyle,
  alpha: number,
  hurt: boolean,
): void {
  const fillCol = hurt ? 0xffffff : style.armorLight;
  switch (cls) {
    case 'wayfarer_knight': {
      // Gothic sallet/kettle helm + visor slit + pilgrim hood wrap
      g.fillStyle(style.cloakDark, alpha);
      g.fillCircle(hx - 2 * f * s, hy + 2 * s, 9 * s);
      g.fillStyle(fillCol, alpha);
      g.fillCircle(hx, hy, 8.2 * s);
      g.fillTriangle(hx - 10 * f * s, hy + 3 * s, hx + 9 * f * s, hy + 1 * s, hx - 2 * f * s, hy - 8 * s);
      g.fillStyle(0x0b0e14, alpha);
      g.fillRect(hx + (f > 0 ? 2 : -8) * s, hy - 1 * s, 6 * s, 2.2 * s);
      break;
    }
    case 'choir_cleric': {
      // Tall pointed gothic mitre / choir hood with gold cross filigree
      g.fillStyle(hurt ? 0xffffff : style.armorLight, alpha);
      g.fillTriangle(hx - 8 * s, hy + 6 * s, hx + 8 * s, hy + 6 * s, hx - 1 * f * s, hy - 15 * s);
      g.fillStyle(0x161215, alpha);
      g.fillCircle(hx + 2 * f * s, hy + 1 * s, 5 * s);
      g.lineStyle(1.4 * s, GOTHIC_PALETTE.radiantGold, alpha);
      g.lineBetween(hx, hy - 12 * s, hx, hy - 3 * s);
      break;
    }
    case 'star_reader': {
      // Wide-brimmed scholar's gothic hood & visor lenses
      g.fillStyle(hurt ? 0xffffff : style.cloakMid, alpha);
      g.fillTriangle(hx - 11 * f * s, hy + 6 * s, hx + 11 * f * s, hy + 5 * s, hx - 3 * f * s, hy - 11 * s);
      g.fillStyle(0x0d131f, alpha);
      g.fillCircle(hx + 2 * f * s, hy + 1 * s, 5.2 * s);
      // Faint cyan astrolabe monocle glint
      g.fillStyle(GOTHIC_PALETTE.telemetryCyanBright, 0.9 * alpha);
      g.fillCircle(hx + 4.5 * f * s, hy, 1.8 * s);
      break;
    }
    case 'inquisitor': {
      // Pointed tall iron inquisitor capotain helm + crimson band
      g.fillStyle(0x191418, alpha);
      g.fillCircle(hx, hy + 1 * s, 7.5 * s);
      g.fillStyle(hurt ? 0xffffff : style.cloakDark, alpha);
      g.fillRect(hx - 11 * s, hy - 4 * s, 22 * s, 3 * s);
      g.fillTriangle(hx - 7 * s, hy - 4 * s, hx + 7 * s, hy - 4 * s, hx, hy - 17 * s);
      g.fillStyle(GOTHIC_PALETTE.liturgicalCrimson, alpha);
      g.fillRect(hx - 6 * s, hy - 6 * s, 12 * s, 2.5 * s);
      g.fillStyle(GOTHIC_PALETTE.radiantGold, alpha);
      g.fillRect(hx + (f > 0 ? 2 : -6) * s, hy, 4 * s, 1.8 * s);
      break;
    }
    case 'leaden_penitent': {
      // Massive riveted leaden greathelm with vertical T-slit visor
      g.fillStyle(hurt ? 0xffffff : style.armorLight, alpha);
      g.fillRoundedRect(hx - 9 * s, hy - 11 * s, 18 * s, 19 * s, { tl: 7 * s, tr: 7 * s, bl: 3 * s, br: 3 * s });
      g.lineStyle(1.6 * s, 0x1a1e24, alpha);
      g.strokeRoundedRect(hx - 9 * s, hy - 11 * s, 18 * s, 19 * s, { tl: 7 * s, tr: 7 * s, bl: 3 * s, br: 3 * s });
      g.fillStyle(0x0b0e14, alpha);
      g.fillRect(hx + (f > 0 ? 0 : -7) * s, hy - 3 * s, 7 * s, 2.2 * s);
      g.fillRect(hx + (f > 0 ? 3 : -4) * s, hy - 3 * s, 2 * s, 8 * s);
      break;
    }
    case 'excommunicated_blade': {
      // Sleek shadowed assassin cowl with sharp swept hood peak
      g.fillStyle(hurt ? 0xffffff : style.cloakMid, alpha);
      g.fillTriangle(hx - 12 * f * s, hy + 4 * s, hx + 8 * f * s, hy + 5 * s, hx - 5 * f * s, hy - 10 * s);
      g.fillCircle(hx, hy, 7.2 * s);
      g.fillStyle(0x0a0812, alpha);
      g.fillCircle(hx + 2.5 * f * s, hy + 1 * s, 4.8 * s);
      g.fillStyle(0xc4b5fd, 0.9 * alpha);
      g.fillCircle(hx + 4.5 * f * s, hy, 1.5 * s);
      break;
    }
  }
}

function drawClassWeaponAndSlash(
  g: Phaser.GameObjects.Graphics,
  cls: GothicClassId,
  sx: number,
  sy: number,
  f: 1 | -1,
  s: number,
  style: ClassVisualStyle,
  phase: RigAttackPhase,
  kind: RigAttackKind,
  prog: number,
  alpha: number,
): void {
  const handX = sx + (phase === 'active' ? 14 : phase === 'startup' ? -6 : 9) * f * s;
  const handY = sy + (phase === 'startup' ? 2 : phase === 'active' ? 10 : 12) * s;

  // Compute weapon angle in radians (0 = pointing right when facing=1)
  let localAngle = -0.55; // idle ready stance
  if (cls === 'leaden_penitent') localAngle = -2.25; // greatsword resting back over shoulder
  if (cls === 'inquisitor') localAngle = -0.9;

  if (phase === 'startup') {
    localAngle = Phaser.Math.Linear(-1.4, -2.35, prog);
  } else if (phase === 'active') {
    localAngle = Phaser.Math.Linear(-1.7, 0.85, prog);
    if (cls === 'star_reader') {
      localAngle = 0.02; // piercing rapier lunge!
    }
  } else if (phase === 'recovery') {
    localAngle = Phaser.Math.Linear(0.85, -0.45, prog);
  }

  const worldAngle = f === 1 ? localAngle : Math.PI - localAngle;
  const cosA = Math.cos(worldAngle);
  const sinA = Math.sin(worldAngle);

  // Front weapon arm
  g.lineStyle(4.6 * s, style.armorLight, alpha);
  g.lineBetween(sx + 2 * f * s, sy + 4 * s, handX, handY);

  // Draw distinct class weapon silhouette
  const weaponLen =
    cls === 'inquisitor'
      ? 68 * s
      : cls === 'leaden_penitent'
        ? 58 * s
        : cls === 'star_reader'
          ? 52 * s
          : cls === 'excommunicated_blade'
            ? 28 * s
            : 44 * s;
  const lungeExt = cls === 'star_reader' && phase === 'active' ? 20 * s : 0;
  const gripX = handX + cosA * lungeExt;
  const gripY = handY + sinA * lungeExt;
  const tipX = gripX + cosA * weaponLen;
  const tipY = gripY + sinA * weaponLen;
  const perpX = -sinA;
  const perpY = cosA;

  switch (cls) {
    case 'wayfarer_knight': {
      // Steel longsword + brass crossguard
      g.lineStyle(3.4 * s, style.weaponBlade, alpha);
      g.lineBetween(gripX, gripY, tipX, tipY);
      g.lineStyle(2.6 * s, style.weaponAccent, alpha);
      g.lineBetween(gripX + perpX * 7 * s, gripY + perpY * 7 * s, gripX - perpX * 7 * s, gripY - perpY * 7 * s);
      break;
    }
    case 'choir_cleric': {
      // Flanged golden-brass cathedral mace
      g.lineStyle(3.2 * s, 0x5c4632, alpha);
      g.lineBetween(gripX - cosA * 6 * s, gripY - sinA * 6 * s, tipX, tipY);
      g.fillStyle(style.weaponBlade, alpha);
      g.fillCircle(tipX, tipY, 7.5 * s);
      g.lineStyle(2 * s, style.weaponAccent, alpha);
      g.strokeCircle(tipX, tipY, 7.5 * s);
      break;
    }
    case 'star_reader': {
      // Slender astral rapier with ornate basket hilt
      g.lineStyle(2.0 * s, style.weaponBlade, alpha);
      g.lineBetween(gripX, gripY, tipX, tipY);
      g.lineStyle(1.8 * s, style.weaponAccent, alpha);
      g.strokeCircle(gripX + cosA * 3 * s, gripY + sinA * 3 * s, 5 * s);
      break;
    }
    case 'inquisitor': {
      // Long 102px cathedral halberd (shaft + crescent axe head + spear tip)
      g.lineStyle(3.2 * s, 0x4a3b32, alpha);
      g.lineBetween(gripX - cosA * 22 * s, gripY - sinA * 22 * s, tipX, tipY);
      // Spear tip
      g.lineStyle(2.6 * s, style.weaponBlade, alpha);
      g.lineBetween(tipX - cosA * 8 * s, tipY - sinA * 8 * s, tipX + cosA * 12 * s, tipY + sinA * 12 * s);
      // Crescent halberd axe blade
      const axeBaseX = tipX - cosA * 10 * s;
      const axeBaseY = tipY - sinA * 10 * s;
      g.fillStyle(style.weaponBlade, alpha);
      g.fillTriangle(
        axeBaseX,
        axeBaseY,
        axeBaseX + perpX * 14 * f * s - cosA * 6 * s,
        axeBaseY + perpY * 14 * f * s - sinA * 6 * s,
        axeBaseX + perpX * 12 * f * s + cosA * 10 * s,
        axeBaseY + perpY * 12 * f * s + sinA * 10 * s,
      );
      break;
    }
    case 'leaden_penitent': {
      // Massive broad notched leaden greatsword
      g.fillStyle(style.weaponBlade, alpha);
      g.beginPath();
      g.moveTo(gripX + perpX * 4.5 * s, gripY + perpY * 4.5 * s);
      g.lineTo(tipX + perpX * 5.2 * s, tipY + perpY * 5.2 * s);
      g.lineTo(tipX + cosA * 10 * s, tipY + sinA * 10 * s);
      g.lineTo(tipX - perpX * 5.2 * s, tipY - perpY * 5.2 * s);
      g.lineTo(gripX - perpX * 4.5 * s, gripY - perpY * 4.5 * s);
      g.closePath();
      g.fillPath();
      g.lineStyle(3.2 * s, style.weaponAccent, alpha);
      g.lineBetween(gripX + perpX * 9 * s, gripY + perpY * 9 * s, gripX - perpX * 9 * s, gripY - perpY * 9 * s);
      break;
    }
    case 'excommunicated_blade': {
      // Curved wafer-edge dagger with cyan edge glint
      g.lineStyle(3 * s, style.weaponBlade, alpha);
      g.lineBetween(gripX, gripY, tipX, tipY);
      g.lineStyle(1.4 * s, GOTHIC_PALETTE.telemetryCyanBright, 0.9 * alpha);
      g.lineBetween(gripX + cosA * 8 * s, gripY + sinA * 8 * s, tipX, tipY);
      break;
    }
  }

  // Distinct Luminous Slash Smear Arcs during Active frames!
  if (phase === 'active') {
    const smearRadius = style.reachPx * (kind === 'heavy' ? 1.12 : kind === 'guard_counter' ? 1.06 : 0.92) * s;
    const smearColor =
      kind === 'guard_counter'
        ? GOTHIC_PALETTE.telemetryCyan
        : kind === 'heavy'
          ? GOTHIC_PALETTE.radiantGold
          : style.slashColor;

    if (cls === 'star_reader') {
      // Piercing starlight thrust cone
      const startX = gripX;
      const startY = gripY;
      const endX = startX + f * smearRadius;
      g.fillStyle(smearColor, 0.34);
      g.fillTriangle(startX, startY - 9 * s, startX, startY + 9 * s, endX, startY);
      g.lineStyle(3.2 * s, style.slashCore, 0.92);
      g.lineBetween(startX, startY, endX, startY);
    } else {
      // Sweeping gothic crescent slash arc
      const arcStart = f === 1 ? -1.45 : Math.PI + 1.45;
      const arcEnd = f === 1 ? 0.85 : Math.PI - 0.85;
      const counterClockwise = f === -1;
      const thick = kind === 'heavy' ? 16 * s : kind === 'guard_counter' ? 13 * s : 9 * s;
      g.lineStyle(thick, smearColor, 0.42);
      g.beginPath();
      g.arc(sx + 6 * f * s, sy + 10 * s, smearRadius * 0.78, arcStart, arcEnd, counterClockwise);
      g.strokePath();

      g.lineStyle(thick * 0.36, style.slashCore, 0.92);
      g.beginPath();
      g.arc(sx + 6 * f * s, sy + 10 * s, smearRadius * 0.84, arcStart, arcEnd, counterClockwise);
      g.strokePath();

      // Excommunicated Blade gets twin cross-slash trail
      if (cls === 'excommunicated_blade') {
        g.lineStyle(4 * s, GOTHIC_PALETTE.telemetryCyanBright, 0.78);
        g.beginPath();
        g.arc(sx + 10 * f * s, sy + 12 * s, smearRadius * 0.64, arcStart * 0.8, arcEnd * 1.05, counterClockwise);
        g.strokePath();
      }
    }
  }
}

/**
 * Draws the dual-layer Boss Rig for Auriel, Warden of the Gate (WARDEN-04):
 * - Underlayer: dark-steel mechanical hydraulic servo chassis + ribbed pistons + pulsing cyan optical core.
 * - Overlayer: golden armored archangel + spiked radiant halo + multi-feather golden wings + judgment blade.
 * - As `veilRatio` falls or `veilBroken` becomes true, the golden Veil fractures and vanishes to expose WARDEN-04!
 */
export function drawAurielDualRig(
  g: Phaser.GameObjects.Graphics,
  state: AurielDualRigState,
): void {
  const f = state.facing;
  const s = state.scale ?? 1;
  const t = state.timeSec;
  const veilRatio = state.veilBroken ? 0 : Phaser.Math.Clamp(state.veilRatio, 0, 1);
  const phase2 = state.phase === 2;
  const hover = Math.sin(t * 2.4) * (state.veilBroken ? 2.5 : 5.5) * s;
  const staggerDrop = state.isStaggered ? 14 * s : 0;

  const baseY = (state.anchor === 'bottom' ? state.y : state.y + 62 * s) + staggerDrop;
  const cx = state.x;
  const chestY = baseY - 66 * s + hover;
  const headY = chestY - 32 * s;

  const attackPhase = state.attackPhase ?? 'none';
  const attackProg = Phaser.Math.Clamp(state.attackProgress ?? 0, 0, 1);
  const attackId = state.attackId ?? null;

  // -------------------------------------------------------------------------
  // Boss Attack Telegraph Overlays (Readable BEFORE impact!)
  // -------------------------------------------------------------------------
  if (attackPhase === 'startup' && attackId) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 28);
    if (attackId === 'judgment_gate_slam') {
      // Vertical golden judgment seal descending over strike zone
      const zoneX = cx + 68 * f * s;
      g.lineStyle(3 * s, GOTHIC_PALETTE.crimsonHazard, 0.45 + attackProg * 0.5);
      g.strokeRect(zoneX - 42 * s, baseY - 180 * s, 84 * s, 180 * s);
      g.fillStyle(GOTHIC_PALETTE.radiantGold, 0.14 * pulse);
      g.fillRect(zoneX - 38 * s, baseY - 180 * s, 76 * s, 180 * s);
    } else if (attackId === 'hallowed_rail_surge') {
      // Phase 2 glowing brass floor conduit surge warning across arena ground
      const surgeCol = state.veilBroken ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
      g.fillStyle(surgeCol, 0.25 + 0.25 * pulse);
      g.fillRect(cx - 260 * s, baseY - 12 * s, 520 * s, 12 * s);
      g.lineStyle(2.5 * s, GOTHIC_PALETTE.telemetryCyanBright, 0.75 * pulse);
      g.lineBetween(cx - 260 * s, baseY - 6 * s, cx + 260 * s, baseY - 6 * s);
    } else if (attackId === 'sanctified_thrust') {
      // Chest aperture flare sighting line
      g.lineStyle(2.5 * s, GOTHIC_PALETTE.crimsonHazard, 0.65 + 0.3 * pulse);
      g.lineBetween(cx, chestY, cx + 220 * f * s, chestY + 8 * s);
    }
  }

  // -------------------------------------------------------------------------
  // LAYER A: Underlying Dark-Steel Mechanical Servo Skeleton (WARDEN-04)
  // -------------------------------------------------------------------------
  // Mechanical skeletal wing struts (behind torso)
  for (const side of [-1, 1] as const) {
    const strutAngle = side * (0.45 + Math.sin(t * 2.1) * 0.08);
    const sx0 = cx + side * 14 * s;
    const sy0 = chestY - 8 * s;
    const sx1 = sx0 + side * 66 * s;
    const sy1 = sy0 - 44 * s + Math.sin(strutAngle) * 12 * s;
    g.lineStyle(4.5 * s, GOTHIC_PALETTE.servoSteelDark, 1);
    g.lineBetween(sx0, sy0, sx1, sy1);
    g.lineStyle(2 * s, GOTHIC_PALETTE.servoSteelLight, 0.85);
    g.lineBetween(sx0, sy0 + 4 * s, sx1 - side * 12 * s, sy1 + 18 * s);
    // Servo radiator vent fins along mechanical wing frame
    for (let fin = 0; fin < 4; fin += 1) {
      const ft = (fin + 1) / 4.5;
      const fx = Phaser.Math.Linear(sx0, sx1, ft);
      const fy = Phaser.Math.Linear(sy0, sy1, ft);
      g.lineStyle(2.2 * s, GOTHIC_PALETTE.servoSteelMid, 0.95);
      g.lineBetween(fx, fy, fx + side * 18 * s, fy + 24 * s);
    }
  }

  // Hydraulic mechanical legs & piston ankles
  for (const legSide of [-1, 1] as const) {
    const lx = cx + legSide * 15 * s;
    g.lineStyle(8.5 * s, GOTHIC_PALETTE.servoSteelDark, 1);
    g.lineBetween(lx, chestY + 26 * s, lx + legSide * 4 * s, baseY - 26 * s);
    g.lineBetween(lx + legSide * 4 * s, baseY - 26 * s, lx + legSide * 2 * s, baseY - 4 * s);
    // Chrome hydraulic piston rods
    g.lineStyle(2.5 * s, GOTHIC_PALETTE.servoSteelLight, 0.9);
    g.lineBetween(lx - legSide * 2 * s, chestY + 28 * s, lx + legSide * 1 * s, baseY - 24 * s);
    // Heavy industrial foot clamp
    g.fillStyle(GOTHIC_PALETTE.servoSteelMid, 1);
    g.fillRect(lx - 8 * s, baseY - 8 * s, 18 * s, 8 * s);
  }

  // Dark-steel armored machine torso chassis
  g.fillStyle(state.isHurt ? 0xffffff : GOTHIC_PALETTE.servoSteelDark, 1);
  g.fillRoundedRect(cx - 22 * s, chestY - 18 * s, 44 * s, 46 * s, 6 * s);
  g.lineStyle(2 * s, GOTHIC_PALETTE.servoSteelLight, 0.8);
  g.strokeRoundedRect(cx - 22 * s, chestY - 18 * s, 44 * s, 46 * s, 6 * s);

  // Articulated shoulder servo drums
  g.fillStyle(GOTHIC_PALETTE.servoSteelMid, 1);
  g.fillCircle(cx - 26 * s, chestY - 10 * s, 10 * s);
  g.fillCircle(cx + 26 * s, chestY - 10 * s, 10 * s);

  // Steel sensor cranium beneath helmet
  g.fillStyle(GOTHIC_PALETTE.servoSteelMid, 1);
  g.fillRoundedRect(cx - 11 * s, headY - 13 * s, 22 * s, 24 * s, 5 * s);

  // Exposed pulsing Cyan Optical Cores (3 chest apertures + faceplate optical sensor!)
  const corePulse = 0.78 + 0.22 * Math.sin(t * (state.veilBroken ? 18 : 6));
  const coreAlpha = state.veilBroken ? 1 : Math.max(0.2, 1 - veilRatio * 0.85);
  if (state.veilBroken) {
    // Blinding cyan halo around exposed mechanical core
    g.fillStyle(GOTHIC_PALETTE.telemetryCyan, 0.24 * corePulse);
    g.fillCircle(cx, chestY, 30 * s);
  }
  for (const offsetY of [-7, 2, 11]) {
    g.fillStyle(GOTHIC_PALETTE.telemetryCyan, coreAlpha * corePulse);
    g.fillCircle(cx + 3 * f * s, chestY + offsetY * s, 4.2 * s);
    g.fillStyle(GOTHIC_PALETTE.telemetryCyanBright, coreAlpha);
    g.fillCircle(cx + 3 * f * s, chestY + offsetY * s, 2 * s);
  }
  // Optical visor eye on servo skull
  g.fillStyle(GOTHIC_PALETTE.telemetryCyanBright, coreAlpha * corePulse);
  g.fillCircle(cx + 5 * f * s, headY - 2 * s, 3 * s);

  // -------------------------------------------------------------------------
  // LAYER B: Outer Golden Archangel Veil (Fades & Fractures with veilRatio!)
  // -------------------------------------------------------------------------
  if (veilRatio > 0.02) {
    const va = Phaser.Math.Clamp(veilRatio * 1.18, 0.2, 1);
    const wingBeat = Math.sin(t * 2.8) * 9 * s;
    const goldPrimary = phase2 ? 0xf5b942 : GOTHIC_PALETTE.tarnishedGold;
    const goldBright = phase2 ? 0xffe49e : GOTHIC_PALETTE.radiantGold;

    // Radiant spiked golden halo behind head
    const haloRot = t * 0.35;
    g.lineStyle(2.8 * s, goldBright, 0.82 * va);
    g.strokeCircle(cx, headY - 2 * s, 23 * s);
    for (let ray = 0; ray < 8; ray += 1) {
      const a = haloRot + (ray * Phaser.Math.TAU) / 8;
      g.lineStyle(2 * s, goldBright, 0.72 * va);
      g.lineBetween(
        cx + Math.cos(a) * 23 * s,
        headY - 2 * s + Math.sin(a) * 23 * s,
        cx + Math.cos(a) * 34 * s,
        headY - 2 * s + Math.sin(a) * 34 * s,
      );
    }

    // Multi-feather sweeping golden archangel wings (6 sculpted feathers per side!)
    for (const side of [-1, 1] as const) {
      for (let fIdx = 0; fIdx < 6; fIdx += 1) {
        const spread = fIdx / 5;
        const fx0 = cx + side * (16 + spread * 8) * s;
        const fy0 = chestY - (14 - spread * 16) * s;
        const len = (92 - spread * 28) * s;
        const ang = (-0.72 + spread * 0.92) + (wingBeat / 80);
        const fx1 = fx0 + side * Math.cos(ang) * len;
        const fy1 = fy0 + Math.sin(ang) * len;
        const width = (11 - spread * 2.5) * s;

        g.fillStyle(fIdx % 2 === 0 ? goldBright : goldPrimary, (0.76 - spread * 0.14) * va);
        g.fillTriangle(
          fx0,
          fy0 - width * 0.4,
          fx0,
          fy0 + width * 0.6,
          fx1,
          fy1,
        );
        g.lineStyle(1 * s, GOTHIC_PALETTE.ivoryHighlight, 0.48 * va);
        g.lineBetween(fx0, fy0, fx1, fy1);
      }
    }

    // Gilded archangel cuirass & cathedral liturgical tabard
    g.fillStyle(state.isHurt ? 0xffffff : goldPrimary, 0.94 * va);
    g.fillRoundedRect(cx - 23 * s, chestY - 19 * s, 46 * s, 44 * s, 7 * s);
    g.lineStyle(2 * s, goldBright, 0.85 * va);
    g.strokeRoundedRect(cx - 23 * s, chestY - 19 * s, 46 * s, 44 * s, 7 * s);

    // Ornate gilded pauldrons
    g.fillStyle(goldBright, 0.92 * va);
    g.fillEllipse(cx - 26 * s, chestY - 10 * s, 22 * s, 16 * s);
    g.fillEllipse(cx + 26 * s, chestY - 10 * s, 22 * s, 16 * s);

    // Ivory & gold liturgical tabard draping between greaves
    const clothSway = Math.sin(t * 3.2) * 4 * s;
    g.fillStyle(GOTHIC_PALETTE.ivoryHighlight, 0.88 * va);
    g.beginPath();
    g.moveTo(cx - 11 * s, chestY + 22 * s);
    g.lineTo(cx + 11 * s, chestY + 22 * s);
    g.lineTo(cx + 14 * s + clothSway, baseY - 10 * s);
    g.lineTo(cx - 14 * s + clothSway, baseY - 10 * s);
    g.closePath();
    g.fillPath();
    g.lineStyle(2 * s, goldPrimary, 0.9 * va);
    g.lineBetween(cx, chestY + 24 * s, cx + clothSway, baseY - 14 * s);

    // Crowned gilded archangel helmet
    g.fillStyle(state.isHurt ? 0xffffff : goldBright, 0.95 * va);
    g.fillRoundedRect(cx - 12 * s, headY - 15 * s, 24 * s, 26 * s, 8 * s);
    // Dark vertical T-visor slit
    g.fillStyle(0x141210, 0.95 * va);
    g.fillRect(cx + (f > 0 ? 1 : -9) * s, headY - 4 * s, 8 * s, 3 * s);
    g.fillRect(cx + (f > 0 ? 4 : -6) * s, headY - 4 * s, 2.5 * s, 12 * s);

    // Progressive Veil Fracture Glitch Cracks when veilRatio < 0.7!
    if (veilRatio < 0.72) {
      const crackIntensity = 1 - veilRatio / 0.72;
      g.lineStyle(1.8 * s, GOTHIC_PALETTE.telemetryCyanBright, 0.45 + crackIntensity * 0.5);
      g.beginPath();
      g.moveTo(cx - 16 * s, chestY - 12 * s);
      g.lineTo(cx - 4 * s, chestY - 2 * s);
      g.lineTo(cx + 8 * s, chestY - 10 * s);
      g.lineTo(cx + 15 * s, chestY + 8 * s);
      g.strokePath();
    }
  } else {
    // Veil Broken: flickering residual digital cyan/gold fracture arcs over raw WARDEN-04 steel
    const jitter = Math.sin(t * 42) * 3 * s;
    g.lineStyle(1.6 * s, GOTHIC_PALETTE.telemetryCyanBright, 0.7);
    g.lineBetween(cx - 24 * s, chestY - 16 * s + jitter, cx + 22 * s, chestY + 14 * s - jitter);
    g.lineStyle(1.4 * s, GOTHIC_PALETTE.radiantGold, 0.45);
    g.strokeCircle(cx, headY - 2 * s, 24 * s);
  }

  // -------------------------------------------------------------------------
  // Auriel Great Judgment Blade (Golden when veiled, raw dark-steel/cyan edge when broken)
  // -------------------------------------------------------------------------
  let swordAngle = 0.55;
  if (attackPhase === 'startup') swordAngle = Phaser.Math.Linear(-0.6, -2.1, attackProg);
  else if (attackPhase === 'active') swordAngle = Phaser.Math.Linear(-1.7, 1.05, attackProg);
  else if (attackPhase === 'recovery') swordAngle = Phaser.Math.Linear(1.05, 0.45, attackProg);

  const worldSwordAngle = f === 1 ? swordAngle : Math.PI - swordAngle;
  const handX = cx + 24 * f * s;
  const handY = chestY + 6 * s;
  const bladeLen = 88 * s;
  const tipX = handX + Math.cos(worldSwordAngle) * bladeLen;
  const tipY = handY + Math.sin(worldSwordAngle) * bladeLen;
  const bladeCol = state.veilBroken ? GOTHIC_PALETTE.servoSteelLight : GOTHIC_PALETTE.radiantGold;
  const edgeCol = state.veilBroken ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.ivoryHighlight;

  g.lineStyle(7 * s, bladeCol, 1);
  g.lineBetween(handX, handY, tipX, tipY);
  g.lineStyle(2.2 * s, edgeCol, 0.95);
  g.lineBetween(handX, handY, tipX, tipY);

  if (attackPhase === 'active') {
    const arcCol = state.veilBroken ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold;
    const arcStart = f === 1 ? -1.55 : Math.PI + 1.55;
    const arcEnd = f === 1 ? 0.95 : Math.PI - 0.95;
    g.lineStyle(18 * s, arcCol, 0.36);
    g.beginPath();
    g.arc(cx + 12 * f * s, chestY + 6 * s, 96 * s, arcStart, arcEnd, f === -1);
    g.strokePath();
  }
}

/**
 * Helper rig drawer for standard Vertical Slice enemies (`causeway_watcher` and `cathedral_sentinel`)
 * showing golden angelic/gothic disguise vs exposed dark-steel cyan-core machine on Veil-Break.
 */
export function drawGothicEnemyRig(
  g: Phaser.GameObjects.Graphics,
  state: StandardEnemyRigState,
): void {
  const f = state.facing;
  const t = state.timeSec;
  const baseY = state.anchor === 'bottom' ? state.y : state.y + 36;
  const cx = state.x;
  const veiled = !state.veilBroken && state.veilRatio > 0.02;

  if (state.enemyId === 'causeway_watcher') {
    // Floating stone-eye cherub / VIGIL optical surveyor drone
    const bobY = baseY - 46 + Math.sin(t * 3.4) * 5;
    // Mechanical surveyor mast & lens underneath
    g.fillStyle(state.isHurt ? 0xffffff : GOTHIC_PALETTE.servoSteelDark, 1);
    g.fillCircle(cx, bobY, 16);
    g.lineStyle(2, GOTHIC_PALETTE.servoSteelLight, 0.9);
    g.strokeCircle(cx, bobY, 16);
    g.fillStyle(state.attackPhase === 'startup' ? GOTHIC_PALETTE.crimsonHazard : GOTHIC_PALETTE.telemetryCyanBright, 1);
    g.fillCircle(cx + 6 * f, bobY, 5.5);

    if (veiled) {
      // Disguised stone/gold cherub wings & ornate eye cowl
      const va = Phaser.Math.Clamp(state.veilRatio * 1.2, 0.25, 1);
      g.fillStyle(GOTHIC_PALETTE.tarnishedGold, 0.88 * va);
      g.fillTriangle(cx - 10, bobY - 4, cx - 34, bobY - 22 + Math.sin(t * 7) * 5, cx - 18, bobY + 8);
      g.fillTriangle(cx + 10, bobY - 4, cx + 34, bobY - 22 + Math.sin(t * 7) * 5, cx + 18, bobY + 8);
      g.lineStyle(2.5, GOTHIC_PALETTE.radiantGold, 0.85 * va);
      g.strokeCircle(cx, bobY, 19);
    }

    if (state.attackPhase === 'startup') {
      g.lineStyle(1.8, GOTHIC_PALETTE.crimsonHazard, 0.78);
      g.lineBetween(cx + 8 * f, bobY, cx + 190 * f, bobY + 12);
    }
    return;
  }

  // Cathedral Sentinel / MENDER shield custodian
  const torsoY = baseY - 44;
  // Steel frame
  g.fillStyle(state.isHurt ? 0xffffff : GOTHIC_PALETTE.servoSteelDark, 1);
  g.fillRoundedRect(cx - 16, torsoY - 14, 32, 46, 5);
  g.fillStyle(GOTHIC_PALETTE.telemetryCyan, state.veilBroken ? 1 : 0.35);
  g.fillCircle(cx + 4 * f, torsoY, 4.5);

  if (veiled) {
    const va = Phaser.Math.Clamp(state.veilRatio * 1.2, 0.25, 1);
    g.fillStyle(GOTHIC_PALETTE.tarnishedGold, 0.9 * va);
    g.fillRoundedRect(cx - 17, torsoY - 16, 34, 42, 6);
    g.lineStyle(2, GOTHIC_PALETTE.radiantGold, 0.85 * va);
    g.strokeCircle(cx, torsoY - 24, 10);
  }
  // Heavy sanctuary tower shield
  const shieldCol =
    state.attackPhase === 'startup'
      ? GOTHIC_PALETTE.amberTorch
      : veiled
        ? GOTHIC_PALETTE.radiantGold
        : GOTHIC_PALETTE.servoSteelLight;
  g.fillStyle(0x232832, 1);
  g.fillRoundedRect(cx + (f > 0 ? 12 : -24), torsoY - 14, 12, 46, 3);
  g.lineStyle(2.4, shieldCol, 1);
  g.strokeRoundedRect(cx + (f > 0 ? 12 : -24), torsoY - 14, 12, 46, 3);
}

// ---------------------------------------------------------------------------
// Active Pooled Combat & Rite VFX Manager (Phaser 4.3 Native)
// ---------------------------------------------------------------------------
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
  kind: 'shard' | 'spark' | 'ember';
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
 * Manages transient Dark Gothic combat & Rite VFX:
 * Veil-Break golden-glass polygon explosions, metallic deflect sparks, parry rings,
 * hit flashes, and all 6 canonical starting-class Rite visual casts.
 */
export class GothicVfxManager {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly shards: ShardEffect[] = [];
  private readonly rings: RingEffect[] = [];
  private readonly beams: BeamEffect[] = [];
  private destroyed = false;

  constructor(scene: Phaser.Scene, depth = 38) {
    this.scene = scene;
    this.gfx = scene.add.graphics().setDepth(depth);

    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.destroy();
    });
  }

  /**
   * Signature V4.0 Veil-Break explosion:
   * Radial burst of faceted golden-glass polygon shards + blinding cyan core flare + camera shake!
   */
  public triggerVeilBreakBurst(x: number, y: number, options: VeilBreakBurstOptions = {}): void {
    if (this.destroyed) return;
    const isBoss = options.isBoss ?? true;
    const count = options.shardCount ?? (isBoss ? 30 : 16);

    // Expanding cyan core exposure flare + golden veil shatter shockwave
    this.rings.push({
      x,
      y,
      startR: 12,
      endR: isBoss ? 155 : 95,
      life: 0,
      maxLife: 0.42,
      color: GOTHIC_PALETTE.telemetryCyanBright,
      lineWidth: isBoss ? 6 : 4,
      fillAlpha: 0.22,
    });
    this.rings.push({
      x,
      y,
      startR: 20,
      endR: isBoss ? 195 : 120,
      life: 0,
      maxLife: 0.56,
      color: GOTHIC_PALETTE.radiantGold,
      lineWidth: 3,
      fillAlpha: 0,
    });

    // Radial burst of spinning golden-glass shards + cyan optical sparks
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Phaser.Math.TAU + ((i * 37) % 10) * 0.04;
      const speed = (isBoss ? 170 : 120) + ((i * 73) % 240);
      this.shards.push({
        x: x + Math.cos(angle) * 10,
        y: y + Math.sin(angle) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 95,
        rot: angle,
        vRot: ((i % 2 === 0 ? 1 : -1) * (5 + (i % 7))),
        size: (isBoss ? 8 : 6) + (i % 6),
        life: 0,
        maxLife: 0.55 + (i % 5) * 0.1,
        color: i % 4 === 0 ? GOTHIC_PALETTE.telemetryCyan : GOTHIC_PALETTE.radiantGold,
        edgeColor: i % 4 === 0 ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.ivoryHighlight,
        kind: i % 4 === 0 ? 'spark' : 'shard',
      });
    }

    // Optional texture-backed particle emitter burst if `particle_shard_gold` is preloaded
    if (this.scene.textures.exists('particle_shard_gold')) {
      const emitter = this.scene.add.particles(x, y, 'particle_shard_gold', {
        speed: { min: 130, max: isBoss ? 340 : 220 },
        angle: { min: 0, max: 360 },
        gravityY: 520,
        scale: { start: isBoss ? 0.65 : 0.45, end: 0.05 },
        rotate: { min: 0, max: 360 },
        lifespan: 620,
        alpha: { start: 1, end: 0 },
        emitting: false,
      });
      emitter.setDepth(39);
      emitter.explode(isBoss ? 22 : 12);
      this.scene.time.delayedCall(720, () => {
        if (!emitter.scene) return;
        emitter.destroy();
      });
    }

    if (options.shakeCamera !== false && this.scene.cameras.main) {
      this.scene.cameras.main.shake(isBoss ? 260 : 150, isBoss ? 0.0085 : 0.0045);
    }
  }

  /** High-contrast metallic spark burst + parry clash ring on precision Deflect. */
  public triggerDeflectSparks(x: number, y: number, facing: 1 | -1 = 1): void {
    if (this.destroyed) return;
    this.triggerParryRing(x, y);

    for (let i = 0; i < 16; i += 1) {
      const spread = -1.1 + (i / 15) * 2.2;
      const baseAngle = facing === 1 ? spread : Math.PI - spread;
      const speed = 150 + ((i * 59) % 210);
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
  }

  /** Concentric double metallic chime ring on successful Parry / Deflect. */
  public triggerParryRing(x: number, y: number): void {
    if (this.destroyed) return;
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
  }

  /** Directional hit flash spark pop (amplified crimson-gold burst on critical hits). */
  public triggerHitFlash(x: number, y: number, isCrit = false, facing: 1 | -1 = 1): void {
    if (this.destroyed) return;
    const count = isCrit ? 14 : 8;
    const primaryCol = isCrit ? GOTHIC_PALETTE.radiantGold : GOTHIC_PALETTE.ivoryHighlight;
    const secondaryCol = isCrit ? GOTHIC_PALETTE.crimsonHazard : GOTHIC_PALETTE.telemetryCyanBright;

    this.rings.push({
      x,
      y,
      startR: 6,
      endR: isCrit ? 58 : 34,
      life: 0,
      maxLife: isCrit ? 0.24 : 0.15,
      color: primaryCol,
      lineWidth: isCrit ? 4.5 : 2.5,
      fillAlpha: isCrit ? 0.16 : 0.08,
    });

    // Crisp diagonal slash cross flash
    const slashLen = isCrit ? 42 : 26;
    this.beams.push({
      x0: x - slashLen * 0.5 * facing,
      y0: y - slashLen * 0.45,
      x1: x + slashLen * 0.65 * facing,
      y1: y + slashLen * 0.45,
      width: isCrit ? 7 : 4,
      life: 0,
      maxLife: 0.14,
      color: secondaryCol,
      coreColor: 0xffffff,
    });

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
  }

  /**
   * Triggers visual effects for all 6 canonical V4.0 Rites & Miracles:
   * - Bell Pulse (`pulse` / `rite_bell_pulse`)
   * - Golden Mend (`heal` / `rite_golden_mend`)
   * - Starlight Lance (`projectile` / `rite_starlight_lance`)
   * - Veil Shatter (`aoe_shatter` / `rite_veil_shatter`)
   * - Iron Vow (`poise_buff` / `rite_iron_vow`)
   * - Veil Step (`blink_slash` / `rite_veil_step`)
   */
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
            vx: ((i % 2 === 0 ? 1 : -1) * (10 + (i % 15))),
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
      case 'rite_starlight_lance': {
        const range = options.rangePx ?? 380;
        // Astrolabe muzzle ring + piercing starlight beam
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
        this.beams.push({
          x0: x + 14 * facing,
          y0: y,
          x1: x + range * facing,
          y1: y,
          width: 11,
          life: 0,
          maxLife: 0.28,
          color: GOTHIC_PALETTE.telemetryCyan,
          coreColor: 0xf0fdff,
        });
        for (let i = 0; i < 10; i += 1) {
          const dist = 24 + (i / 10) * range;
          this.shards.push({
            x: x + dist * facing,
            y: y + ((i % 3) - 1) * 5,
            vx: facing * 65,
            vy: ((i % 2 === 0 ? 1 : -1) * 38),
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
      case 'rite_veil_shatter': {
        const radius = options.aoeRadiusPx ?? 135;
        this.rings.push({
          x,
          y,
          startR: 16,
          endR: radius,
          life: 0,
          maxLife: 0.34,
          color: GOTHIC_PALETTE.telemetryCyan,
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
          color: GOTHIC_PALETTE.radiantGold,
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
            color: i % 2 === 0 ? GOTHIC_PALETTE.telemetryCyanBright : GOTHIC_PALETTE.radiantGold,
            edgeColor: 0xffffff,
            kind: 'shard',
          });
        }
        if (this.scene.cameras.main) {
          this.scene.cameras.main.shake(150, 0.005);
        }
        break;
      }

      case 'poise_buff':
      case 'rite_iron_vow': {
        // Obsidian iron grounding shield ring + downward brass grounding bolts
        this.rings.push({
          x,
          y,
          startR: 54,
          endR: 26,
          life: 0,
          maxLife: 0.34,
          color: GOTHIC_PALETTE.tarnishedGold,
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
          color: GOTHIC_PALETTE.tarnishedGold,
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
          color: GOTHIC_PALETTE.tarnishedGold,
          coreColor: GOTHIC_PALETTE.ivoryHighlight,
        });
        break;
      }

      case 'blink_slash':
      case 'rite_veil_step': {
        const ox = options.originX ?? x - facing * (options.rangePx ?? 140);
        const oy = options.originY ?? y;
        // Shadow-violet blink streak from origin to destination + twin X slash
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

    // Update & render expanding/contracting rings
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

    // Update & render lance beams / slash flashes / blink streaks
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

    // Update & render golden-glass shards, sparks & embers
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
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;

      const alpha = 1 - p.life / p.maxLife;
      if (p.kind === 'shard') {
        // Spinning 4-point faceted golden-glass polygon shard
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
    this.gfx.destroy();
  }
}
