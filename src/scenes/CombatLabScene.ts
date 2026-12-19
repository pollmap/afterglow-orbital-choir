import Phaser from 'phaser';
import { isHitboxActive, type AttackWindow } from '../domain/combat/AttackTimeline';
import { InputBuffer } from '../domain/combat/InputBuffer';
import {
  addInterference,
  createInterferenceState,
  openGuardCounterWindow,
  resolveDeflect,
  spendInterference,
  tickInterferenceTimers,
  type InterferenceState,
} from '../domain/combat/InterferenceCharge';
import {
  applyVeilDamage,
  createVeilState,
  tickVeilState,
  type VeilState,
} from '../domain/combat/VeilBreakSystem';
import {
  createSkyAlertState,
  cycleSkyStageDebug,
  tickSkyAlert,
  type SkyAlertState,
} from '../domain/world/SkyAlertSystem';
import classesData from '../data/progression/starting-classes.json';
import weaponsData from '../data/combat/weapons-and-rites.json';
import diagnosticTiers from '../data/lore/astrolabe-diagnostic-tiers.json';

interface WeaponAttackSpec extends AttackWindow {
  damage: number;
  postureDamage: number;
  veilDamage: number;
  staminaCost: number;
  interferenceGain: number;
}

interface WeaponDef {
  id: string;
  mythName: string;
  techName: string;
  reachPx: number;
  lightAttack: WeaponAttackSpec;
  heavyAttack: WeaponAttackSpec;
  guardCounter: WeaponAttackSpec;
}

interface RiteDef {
  id: string;
  mythName: string;
  techName: string;
  interferenceCost: number;
  veilDamage: number;
  healAmount: number;
}

interface ClassDef {
  id: string;
  nameKo: string;
  nameEn: string;
  baseHp: number;
  baseMaxInterference: number;
  veilBreakMultiplier: number;
  startingWeaponId: string;
  startingRiteId: string;
  tintHex: string;
}

const CLASSES = classesData.classes as unknown as ClassDef[];
const WEAPONS = weaponsData.weapons as unknown as WeaponDef[];
const RITES = weaponsData.ritesAndMiracles as unknown as RiteDef[];

export class CombatLabScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private enemy!: Phaser.GameObjects.Rectangle;
  private arenaBg!: Phaser.GameObjects.Rectangle;

  private classIndex = 0;
  private activeClass: ClassDef = CLASSES[0]!;
  private activeWeapon: WeaponDef = WEAPONS[0]!;
  private activeRite: RiteDef = RITES[0]!;

  private playerHp = 110;
  private playerMaxHp = 110;
  private healCharges = 3;
  private enemyHp = 150;
  private enemyPosture = 100;
  private enemyVeil: VeilState = createVeilState(100, 180);
  private skyAlert: SkyAlertState = createSkyAlertState(0);
  private interference: InterferenceState = createInterferenceState(100);
  private readonly inputBuffer = new InputBuffer(8);
  private astrolabeTier: 0 | 1 | 3 = 0;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyJ!: Phaser.Input.Keyboard.Key;
  private keyK!: Phaser.Input.Keyboard.Key;
  private keyL!: Phaser.Input.Keyboard.Key;
  private keyQ!: Phaser.Input.Keyboard.Key;
  private keyR!: Phaser.Input.Keyboard.Key;
  private keyM!: Phaser.Input.Keyboard.Key;
  private keyN!: Phaser.Input.Keyboard.Key;
  private keyF1!: Phaser.Input.Keyboard.Key;
  private keyF2!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private keyReset!: Phaser.Input.Keyboard.Key;
  private classKeys: Phaser.Input.Keyboard.Key[] = [];

  private attackFrame = -1;
  private attackKind: 'light' | 'heavy' | 'guard_counter' = 'light';
  private currentAttack: WeaponAttackSpec = WEAPONS[0]!.lightAttack;
  private simulationTick = 0;
  private combatAccumulatorMs = 0;
  private hitStopTicks = 0;
  private dodgeCooldownUntil = 0;
  private dodgeInvulnUntil = 0;
  private attackHasHit = false;
  private facing = 1;

  private titleText!: Phaser.GameObjects.Text;
  private enemyLabel!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private enemyHpText!: Phaser.GameObjects.Text;
  private debugHitbox?: Phaser.GameObjects.Rectangle;
  private isDeflecting = false;
  private deflectUntil = 0;

  constructor() {
    super('CombatLab');
  }

  private getPlayerBody(): Phaser.Physics.Arcade.Body {
    const body = this.player.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      throw new Error('Player Arcade.Body is not initialized');
    }
    return body;
  }

  private applyClass(idx: number): void {
    const chosen = CLASSES[idx] ?? CLASSES[0]!;
    this.classIndex = idx;
    this.activeClass = chosen;
    this.activeWeapon = WEAPONS.find((w) => w.id === chosen.startingWeaponId) ?? WEAPONS[0]!;
    this.activeRite = RITES.find((r) => r.id === chosen.startingRiteId) ?? RITES[0]!;
    this.playerMaxHp = chosen.baseHp;
    this.playerHp = chosen.baseHp;
    this.interference = createInterferenceState(chosen.baseMaxInterference);
    this.currentAttack = this.activeWeapon.lightAttack;
    this.attackFrame = -1;
    this.debugHitbox?.setVisible(false);
    if (this.player) {
      this.player.setTint(Phaser.Display.Color.HexStringToColor(chosen.tintHex).color);
    }
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0e14');
    this.physics.world.setBounds(0, 0, 1280, 720);
    this.physics.world.gravity.y = 1250;

    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xe2e8f0, 1).fillRect(0, 0, 34, 68);
    g.generateTexture('player-placeholder', 34, 68);
    g.clear();
    g.fillStyle(0x333c44, 1).fillRect(0, 0, 1280, 44);
    g.generateTexture('floor-placeholder', 1280, 44);
    g.destroy();

    this.arenaBg = this.add.rectangle(640, 330, 1280, 660, 0x11151c).setStrokeStyle(1, 0x3b3428);
    this.titleText = this.add.text(30, 22, '', {
      fontFamily: 'monospace',
      fontSize: '17px',
      color: '#e6d5a9',
      letterSpacing: 2,
    });
    this.add.text(
      30,
      50,
      'V4.0 GILDED ENCLOSURE LAB — [1-6] CLASSES · VEIL-BREAK (GOLDEN SERAPH -> STEEL CORE) · [N/F2] SKY ALERT',
      { fontFamily: 'monospace', fontSize: '11px', color: '#8a949e' },
    );

    const platforms = this.physics.add.staticGroup();
    platforms.create(640, 698, 'floor-placeholder').refreshBody();
    platforms.create(470, 560, 'floor-placeholder').setScale(0.28, 0.25).refreshBody();
    platforms.create(920, 480, 'floor-placeholder').setScale(0.22, 0.25).refreshBody();

    this.player = this.physics.add.sprite(180, 580, 'player-placeholder');
    this.player.setCollideWorldBounds(true);
    this.player.setDragX(1450);
    this.player.setMaxVelocity(260, 950);
    this.getPlayerBody().setSize(26, 60).setOffset(4, 6);
    this.physics.add.collider(this.player, platforms);

    // Starts disguised in golden angelic Veil; shatters to cold dark steel + cyan core on Veil-Break
    this.enemy = this.add.rectangle(900, 614, 54, 76, 0xc89d42).setStrokeStyle(3, 0xfef08a);
    this.enemy.setOrigin(0.5, 0.5);
    this.enemyLabel = this.add.text(790, 554, '', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#f3d58d',
    });

    const kb = this.input.keyboard;
    if (!kb) throw new Error('Keyboard input plugin unavailable');

    kb.addCapture([
      Phaser.Input.Keyboard.KeyCodes.SPACE,
      Phaser.Input.Keyboard.KeyCodes.F1,
      Phaser.Input.Keyboard.KeyCodes.F2,
      Phaser.Input.Keyboard.KeyCodes.TAB,
    ]);

    this.cursors = kb.createCursorKeys();
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);
    this.keyL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.keyQ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.keyR = kb.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.keyM = kb.addKey(Phaser.Input.Keyboard.KeyCodes.M);
    this.keyN = kb.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.keyF1 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F1);
    this.keyF2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F2);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
    this.keyReset = kb.addKey(Phaser.Input.Keyboard.KeyCodes.BACKSPACE);

    this.classKeys = [
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.ONE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.TWO),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.THREE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FOUR),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.FIVE),
      kb.addKey(Phaser.Input.Keyboard.KeyCodes.SIX),
    ];

    this.statusText = this.add.text(30, 88, '', {
      fontFamily: 'monospace',
      fontSize: '13px',
      color: '#e2d8c0',
      lineSpacing: 6,
    });
    this.enemyHpText = this.add.text(30, 660, '', {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: '#d9b26f',
    });

    this.add.text(
      30,
      622,
      '[1-6] CLASS  A/D MOVE  SPACE JUMP  J LIGHT/GC  K HEAVY  L DEFLECT  Q RITE  R HEAL  M/F1 ASTROLABE  N/F2 SKY  BACKSPACE RESET',
      { fontFamily: 'monospace', fontSize: '11px', color: '#94a3b8' },
    );

    this.applyClass(0);
    this.refreshVisuals();
  }

  private refreshVisuals(): void {
    const tierInfo = diagnosticTiers.tiers[String(this.astrolabeTier) as '0' | '1' | '3'];
    const bossEntry = diagnosticTiers.entries[1]!;
    const enemyTitle =
      this.enemyVeil.isBroken || this.astrolabeTier >= 3
        ? bossEntry.tier3.title
        : this.astrolabeTier === 1
          ? bossEntry.tier1.title
          : bossEntry.tier0.title;

    this.titleText.setText(`AFTERGLOW V4.0 // ${tierInfo.label}`);
    this.enemyLabel.setText(enemyTitle);

    if (this.enemyVeil.isBroken) {
      // Mechanical steel core + cyan optical glow exposed
      this.enemy.setFillStyle(0x1e293b).setStrokeStyle(3, 0x38bdf8);
      this.enemyLabel.setColor('#38bdf8');
    } else {
      // Golden angelic cathedral armor facade
      this.enemy.setFillStyle(0xc89d42).setStrokeStyle(3, 0xfef08a);
      this.enemyLabel.setColor('#f3d58d');
    }

    if (this.skyAlert.stage === 'pruning') {
      this.arenaBg.setFillStyle(this.skyAlert.orbitalBeamActive ? 0x2b1418 : 0x1a1116);
    } else if (this.skyAlert.stage === 'gaze') {
      this.arenaBg.setFillStyle(0x0f1a24);
    } else {
      this.arenaBg.setFillStyle(0x11151c);
    }
  }

  update(_time: number, delta: number): void {
    for (let i = 0; i < this.classKeys.length; i++) {
      if (Phaser.Input.Keyboard.JustDown(this.classKeys[i]!)) {
        this.applyClass(i);
      }
    }

    const left = this.keyA.isDown || this.cursors.left.isDown;
    const right = this.keyD.isDown || this.cursors.right.isDown;

    if (!this.interference.isOverloaded && this.simulationTick > this.dodgeInvulnUntil) {
      if (left) {
        this.player.setAccelerationX(-1900);
        this.facing = -1;
      } else if (right) {
        this.player.setAccelerationX(1900);
        this.facing = 1;
      } else {
        this.player.setAccelerationX(0);
      }
    } else if (this.interference.isOverloaded) {
      this.player.setAccelerationX(0);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keySpace)) this.inputBuffer.push('jump', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyJ)) this.inputBuffer.push('light_attack', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyK)) this.inputBuffer.push('heavy_attack', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyL)) this.inputBuffer.push('deflect', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyShift)) this.inputBuffer.push('dodge', this.simulationTick);
    if (Phaser.Input.Keyboard.JustDown(this.keyQ)) this.inputBuffer.push('signal_art', this.simulationTick);

    if (Phaser.Input.Keyboard.JustDown(this.keyR) && this.healCharges > 0 && this.playerHp < this.playerMaxHp) {
      this.healCharges -= 1;
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 35);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyF1) || Phaser.Input.Keyboard.JustDown(this.keyM)) {
      this.astrolabeTier = this.astrolabeTier === 0 ? 1 : this.astrolabeTier === 1 ? 3 : 0;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyF2) || Phaser.Input.Keyboard.JustDown(this.keyN)) {
      this.skyAlert = cycleSkyStageDebug(this.skyAlert);
    }

    this.combatAccumulatorMs += Math.min(delta, 100);
    const fixedTickMs = 1000 / 60;
    while (this.combatAccumulatorMs >= fixedTickMs) {
      this.combatAccumulatorMs -= fixedTickMs;
      this.stepCombatTick();
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyReset)) {
      this.applyClass(this.classIndex);
      this.healCharges = 3;
      this.enemyHp = 150;
      this.enemyPosture = 100;
      this.enemyVeil = createVeilState(100, 180);
      this.skyAlert = createSkyAlertState(0);
      this.inputBuffer.clear();
      this.enemy.setAlpha(1);
    }

    this.refreshVisuals();

    const weaponName = this.astrolabeTier >= 3 ? this.activeWeapon.techName : this.activeWeapon.mythName;
    const riteName = this.astrolabeTier >= 3 ? this.activeRite.techName : this.activeRite.mythName;
    const veilTag = this.enemyVeil.isBroken
      ? `VEIL BROKEN (${this.enemyVeil.brokenRemainingFrames}f — 1.5x CORE EXPOSED)`
      : `GOLDEN VEIL ${this.enemyVeil.currentIntegrity}/${this.enemyVeil.maxIntegrity}`;
    const skyTag =
      this.skyAlert.stage === 'pruning'
        ? this.skyAlert.orbitalBeamActive
          ? 'PRUNING [ORBITAL BEAM!]'
          : 'PRUNING (천벌)'
        : this.skyAlert.stage === 'gaze'
          ? 'GAZE (응시의 식 · 폭우)'
          : 'GRACE (은총)';

    this.enemyHpText.setText(
      `TARGET HP: ${this.enemyHp}  |  POSTURE: ${this.enemyPosture}  |  ${veilTag}  |  TICK: ${this.simulationTick}`,
    );
    this.statusText.setText([
      `CLASS [${this.classIndex + 1}/6]: ${this.activeClass.nameKo} (${this.activeClass.nameEn})  |  HP: ${this.playerHp}/${this.playerMaxHp}  HEAL: ${this.healCharges}`,
      `WEAPON: ${weaponName}  |  RITE (Q): ${riteName} (-${this.activeRite.interferenceCost})`,
      `FAITH / INTERFERENCE: ${this.interference.current}/${this.interference.max}  ${this.interference.isOverloaded ? '[OVERLOAD STUN!]' : ''}  |  SKY: ${skyTag}`,
      `GUARD COUNTER: ${this.interference.guardCounterWindowFrames > 0 ? `${this.interference.guardCounterWindowFrames}f READY (PRESS J)` : 'NONE'}  |  ATTACK: ${this.attackFrame < 0 ? (this.isDeflecting ? 'DEFLECT' : 'IDLE') : `${this.attackKind.toUpperCase()} f${this.attackFrame}`}`,
    ]);
  }

  private stepCombatTick(): void {
    this.simulationTick += 1;
    if (this.hitStopTicks > 0) {
      this.hitStopTicks -= 1;
      return;
    }

    this.interference = tickInterferenceTimers(this.interference);
    this.enemyVeil = tickVeilState(this.enemyVeil);
    this.skyAlert = tickSkyAlert(this.skyAlert);

    if (this.simulationTick > this.deflectUntil) this.isDeflecting = false;
    if (this.simulationTick === this.dodgeInvulnUntil) this.player.setAlpha(1);

    const body = this.getPlayerBody();

    if (!this.interference.isOverloaded) {
      const canAct = this.attackFrame < 0;
      const action = this.inputBuffer.consume(this.simulationTick, (act) => {
        if (act === 'jump') return body.blocked.down;
        if (act === 'dodge') return canAct && this.simulationTick >= this.dodgeCooldownUntil;
        return canAct;
      });

      if (action === 'jump') {
        this.player.setVelocityY(-500);
      } else if (action === 'dodge') {
        this.player.setVelocityX(this.facing * 470);
        this.player.setAlpha(0.55);
        this.dodgeInvulnUntil = this.simulationTick + 8;
        this.dodgeCooldownUntil = this.simulationTick + 22;
      } else if (action === 'deflect') {
        this.isDeflecting = true;
        this.deflectUntil = this.simulationTick + 6;
        const dist = Math.abs(this.player.x - this.enemy.x);
        if (dist < 140) {
          const res = resolveDeflect(this.interference, 24);
          this.interference = res.next;
          this.enemyPosture = Math.max(0, this.enemyPosture - res.outcome.bonusPostureDamage);
          const veilHit = applyVeilDamage(
            this.enemyVeil,
            Math.round((38 + res.outcome.dischargedAmount * 0.6) * this.activeClass.veilBreakMultiplier),
          );
          this.enemyVeil = veilHit.next;
          this.hitStopTicks = veilHit.justBroke ? 7 : res.outcome.hitStopFrames;
        } else {
          this.interference = openGuardCounterWindow(this.interference, 20);
        }
      } else if (action === 'signal_art') {
        const spent = spendInterference(this.interference, this.activeRite.interferenceCost);
        if (spent.ok) {
          this.interference = spent.next;
          if (this.activeRite.healAmount > 0) {
            this.playerHp = Math.min(this.playerMaxHp, this.playerHp + this.activeRite.healAmount);
          }
          if (this.activeRite.veilDamage > 0) {
            const veilHit = applyVeilDamage(
              this.enemyVeil,
              Math.round(this.activeRite.veilDamage * this.activeClass.veilBreakMultiplier),
            );
            this.enemyVeil = veilHit.next;
            if (veilHit.justBroke) this.hitStopTicks = 6;
          }
        }
      } else if (action === 'light_attack' || action === 'heavy_attack') {
        if (action === 'light_attack' && this.interference.guardCounterWindowFrames > 0) {
          this.attackKind = 'guard_counter';
          this.currentAttack = this.activeWeapon.guardCounter;
        } else if (action === 'heavy_attack') {
          this.attackKind = 'heavy';
          this.currentAttack = this.activeWeapon.heavyAttack;
        } else {
          this.attackKind = 'light';
          this.currentAttack = this.activeWeapon.lightAttack;
        }
        this.attackFrame = 0;
        this.attackHasHit = false;
      }
    }

    if (this.attackFrame < 0) return;

    const active = isHitboxActive(this.currentAttack, this.attackFrame);
    if (active) {
      const reach = this.activeWeapon.reachPx;
      const w = this.attackKind === 'heavy' ? Math.round(reach * 1.15) : reach;
      const px = this.player.x + this.facing * Math.round(w * 0.62);
      const hitbox = new Phaser.Geom.Rectangle(px - w / 2, this.player.y - 36, w, 54);
      const boxColor =
        this.attackKind === 'guard_counter' ? 0xfbbf24 : this.attackKind === 'heavy' ? 0xf97316 : 0x38bdf8;
      if (!this.debugHitbox) {
        this.debugHitbox = this.add
          .rectangle(px, this.player.y - 9, w, 54, boxColor, 0.22)
          .setStrokeStyle(2, boxColor);
      } else {
        this.debugHitbox.setSize(w, 54).setFillStyle(boxColor, 0.22).setStrokeStyle(2, boxColor);
      }
      this.debugHitbox.setPosition(px, this.player.y - 9).setVisible(true);

      const enemyBounds = this.enemy.getBounds();
      if (!this.attackHasHit && Phaser.Geom.Intersects.RectangleToRectangle(hitbox, enemyBounds) && this.enemyHp > 0) {
        const veilOutcome = applyVeilDamage(
          this.enemyVeil,
          Math.round(this.currentAttack.veilDamage * this.activeClass.veilBreakMultiplier),
        );
        this.enemyVeil = veilOutcome.next;
        this.enemyHp = Math.max(0, Math.round(this.enemyHp - this.currentAttack.damage * veilOutcome.damageMultiplier));
        this.enemyPosture = Math.max(0, this.enemyPosture - this.currentAttack.postureDamage);
        if (this.enemyPosture === 0) this.enemyPosture = 100;

        const added = addInterference(this.interference, this.currentAttack.interferenceGain);
        this.interference = added.next;
        if (added.triggeredOverload) {
          this.playerHp = Math.max(
            1,
            Math.round(this.playerHp - this.playerMaxHp * this.interference.overloadSelfDamageRatio),
          );
        }
        this.hitStopTicks = veilOutcome.justBroke ? 7 : this.attackKind === 'light' ? 3 : 5;
        this.attackHasHit = true;
        this.enemy.setAlpha(this.enemyHp > 0 ? 0.65 : 0.2);
      }
    } else if (this.debugHitbox) {
      this.debugHitbox.setVisible(false);
    }

    this.attackFrame += 1;
    if (
      this.attackFrame >=
      this.currentAttack.startupFrames + this.currentAttack.activeFrames + this.currentAttack.recoveryFrames
    ) {
      this.attackFrame = -1;
      this.debugHitbox?.setVisible(false);
    }
  }
}
