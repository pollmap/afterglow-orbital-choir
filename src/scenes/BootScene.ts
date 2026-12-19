import Phaser from 'phaser';
import worldGraphData from '../data/world/world-graph.json';
import {
  BIOME_TILESET_MAP,
  BOSS_ANIM_SPECS,
  BOSS_SPRITESHEET_ASSETS,
  ENEMY_ANIM_SPECS,
  ENEMY_SPRITESHEET_ASSETS,
  getBossAnimKey,
  getEnemyAnimKey,
  getNpcAnimKey,
  getPlayerAnimKey,
  GOTHIC_PALETTE,
  GOTHIC_SPRITE_ASSETS,
  GOTHIC_TILESET_META,
  NPC_SPRITESHEET_ASSETS,
  PARALLAX_BG_ASSETS,
  PLAYER_ANIM_SPECS,
  PLAYER_SPRITESHEET_ASSETS,
  PORTRAIT_ASSETS,
  RITE_ICON_ASSETS,
  TITLE_KEY_ART_ASSET,
  UI_ICON_ASSETS,
  VFX_SHEET_ASSETS,
  WEAPON_ICON_ASSETS,
  WORLD_PROP_ASSETS,
} from '../gameplay/vfx/GothicTileIndices';

export const BOOT_SCENE_KEY = 'BootScene' as const;
export const TITLE_CLASS_SELECT_SCENE_KEY = 'TitleClassSelectScene' as const;
export const COMBAT_LAB_SCENE_KEY = 'CombatLab' as const;

interface WorldRoomEntry {
  readonly id: string;
  readonly verticalSliceActive?: boolean;
  readonly campaignActive?: boolean;
  readonly mapFile?: string;
}

interface PreloadMapEntry {
  readonly roomId: string;
  readonly mapKey: string;
  readonly mapPath: string;
}

const CAMPAIGN_PRELOAD_MAPS: readonly PreloadMapEntry[] = (
  worldGraphData.rooms as readonly WorldRoomEntry[]
)
  .filter((room): room is WorldRoomEntry & { readonly mapFile: string } =>
    Boolean((room.campaignActive || room.verticalSliceActive) && room.mapFile),
  )
  .map((room) => {
    const stem = room.mapFile.replace(/\.json$/i, '');
    return {
      roomId: room.id,
      mapKey: `map_${stem}`,
      mapPath: `maps/${room.mapFile}`,
    };
  });

/**
 * BootScene — Preloads all 6 normal-mapped biome tilesets + `gothic_stone_32`,
 * 6 player class spritesheets, 13 weapon icons, 6 enemy spritesheets, 5 boss spritesheets,
 * 7 NPC spritesheets, 8 portraits, 6x3 parallax backgrounds + title key art + world map backdrop,
 * 6 world props, 5 VFX sheets, UI icons, and all 17 Tiled JSON maps (`map_H01`..`map_C01`),
 * registers all canonical Phaser 4.3 animations, and waits for bundled Gothic fonts
 * before launching `CombatLabScene` (`?scene=lab`) or `TitleClassSelectScene`.
 */
export class BootScene extends Phaser.Scene {
  private chromeFrame: Phaser.GameObjects.Graphics | null = null;
  private barFill: Phaser.GameObjects.Graphics | null = null;
  private titleText: Phaser.GameObjects.Text | null = null;
  private subtitleText: Phaser.GameObjects.Text | null = null;
  private statusText: Phaser.GameObjects.Text | null = null;
  private barX = 0;
  private barY = 0;
  private barWidth = 0;
  private barHeight = 0;
  private lastProgress = 0;

  constructor() {
    super({ key: BOOT_SCENE_KEY });
  }

  public init(): void {
    this.chromeFrame = null;
    this.barFill = null;
    this.titleText = null;
    this.subtitleText = null;
    this.statusText = null;
    this.lastProgress = 0;
  }

  public preload(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#0d0c11');

    // Ensure all relative `assets/...` and `maps/...` paths resolve safely on both root `/` and `/subpath/` hosts
    const envBase = import.meta.env?.BASE_URL;
    const baseUrl = !envBase || envBase === '/' ? './' : envBase;
    this.load.setBaseURL(baseUrl);

    this.buildLoadingChrome(width, height);

    const onResize = (gameSize?: Phaser.Structs.Size): void => {
      const w = Math.max(1, Math.round(gameSize?.width ?? this.scale.width ?? 1280));
      const h = Math.max(1, Math.round(gameSize?.height ?? this.scale.height ?? 720));
      this.layoutLoadingChrome(w, h);
    };

    const onProgress = (value: number): void => {
      this.lastProgress = Phaser.Math.Clamp(value, 0, 1);
      this.renderProgressBar(this.lastProgress);
      if (this.statusText) {
        const pct = Math.round(this.lastProgress * 100);
        this.statusText.setText(`성소의 석판을 불러오는 중... ${pct}%`);
      }
    };

    const onFileProgress = (file: Phaser.Loader.File): void => {
      if (this.statusText && file?.key) {
        this.lastProgress = Phaser.Math.Clamp(this.load.progress, 0, 1);
        const pct = Math.round(this.lastProgress * 100);
        this.statusText.setText(`성소의 석판을 불러오는 중... ${pct}%`);
      }
    };

    const onLoadError = (file: Phaser.Loader.File): void => {
      console.warn(`[BootScene] Failed to load asset: ${file?.key ?? 'unknown'} (${file?.url ?? ''})`);
    };

    this.scale.on(Phaser.Scale.Events.RESIZE, onResize, this);
    this.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
    this.load.on(Phaser.Loader.Events.FILE_PROGRESS, onFileProgress);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize, this);
      this.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      this.load.off(Phaser.Loader.Events.FILE_PROGRESS, onFileProgress);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    });

    // 1. Base shared gothic tileset + all 6 biome tilesets (diffuse + normal map tuple)
    if (!this.textures.exists(GOTHIC_TILESET_META.textureKey)) {
      this.load.image(GOTHIC_TILESET_META.textureKey, [
        GOTHIC_TILESET_META.imagePath,
        GOTHIC_TILESET_META.normalMapPath,
      ]);
    }
    for (const biome of Object.values(BIOME_TILESET_MAP)) {
      if (!this.textures.exists(biome.key)) {
        this.load.image(biome.key, [biome.imagePath, biome.normalMapPath]);
      }
    }

    // 2. Core sprites & decals
    for (const asset of Object.values(GOTHIC_SPRITE_ASSETS)) {
      if (!this.textures.exists(asset.key)) {
        this.load.image(asset.key, asset.path);
      }
    }

    // 3. 6 Player class spritesheets (96x96 + _n.png)
    for (const playerAsset of Object.values(PLAYER_SPRITESHEET_ASSETS)) {
      if (!this.textures.exists(playerAsset.key)) {
        this.load.spritesheet({
          key: playerAsset.key,
          url: playerAsset.imagePath,
          normalMap: playerAsset.normalMapPath,
          frameConfig: {
            frameWidth: playerAsset.frameWidth,
            frameHeight: playerAsset.frameHeight,
          },
        });
      }
    }

    // 4. 13 Weapon icons (64x64)
    for (const weaponAsset of Object.values(WEAPON_ICON_ASSETS)) {
      if (!this.textures.exists(weaponAsset.key)) {
        this.load.image(weaponAsset.key, weaponAsset.path);
      }
    }

    // 5. 6 Zone enemy spritesheets (96x96 + _n.png)
    for (const enemyAsset of Object.values(ENEMY_SPRITESHEET_ASSETS)) {
      if (!this.textures.exists(enemyAsset.key)) {
        this.load.spritesheet({
          key: enemyAsset.key,
          url: enemyAsset.imagePath,
          normalMap: enemyAsset.normalMapPath,
          frameConfig: {
            frameWidth: enemyAsset.frameWidth,
            frameHeight: enemyAsset.frameHeight,
          },
        });
      }
    }

    // 6. 5 Campaign boss spritesheets (160x160 + _n.png)
    for (const bossAsset of Object.values(BOSS_SPRITESHEET_ASSETS)) {
      if (!this.textures.exists(bossAsset.key)) {
        this.load.spritesheet({
          key: bossAsset.key,
          url: bossAsset.imagePath,
          normalMap: bossAsset.normalMapPath,
          frameConfig: {
            frameWidth: bossAsset.frameWidth,
            frameHeight: bossAsset.frameHeight,
          },
        });
      }
    }

    // 7. 7 NPC spritesheets (64x96 x 4f) & 8 Portraits (128x128)
    for (const npcAsset of Object.values(NPC_SPRITESHEET_ASSETS)) {
      if (!this.textures.exists(npcAsset.key)) {
        this.load.spritesheet(npcAsset.key, npcAsset.imagePath, {
          frameWidth: npcAsset.frameWidth,
          frameHeight: npcAsset.frameHeight,
        });
      }
    }
    for (const portraitAsset of Object.values(PORTRAIT_ASSETS)) {
      if (!this.textures.exists(portraitAsset.key)) {
        this.load.image(portraitAsset.key, portraitAsset.path);
      }
    }

    // 8. 6-Zone 3-layer parallax backgrounds + title key art + UI icons & world map backdrop
    for (const bg of Object.values(PARALLAX_BG_ASSETS)) {
      if (!this.textures.exists(bg.skyKey)) this.load.image(bg.skyKey, bg.skyPath);
      if (!this.textures.exists(bg.farKey)) this.load.image(bg.farKey, bg.farPath);
      if (!this.textures.exists(bg.midKey)) this.load.image(bg.midKey, bg.midPath);
    }
    if (!this.textures.exists(TITLE_KEY_ART_ASSET.key)) {
      this.load.image(TITLE_KEY_ART_ASSET.key, TITLE_KEY_ART_ASSET.path);
    }
    for (const uiAsset of Object.values(UI_ICON_ASSETS)) {
      if (!this.textures.exists(uiAsset.key)) {
        this.load.image(uiAsset.key, uiAsset.path);
      }
    }
    for (const riteAsset of Object.values(RITE_ICON_ASSETS)) {
      if (!this.textures.exists(riteAsset.key)) {
        this.load.image(riteAsset.key, riteAsset.path);
      }
    }

    // 9. 6 World prop sprites (`prop_shortcut_lever` as 44x64 spritesheet)
    if (!this.textures.exists(WORLD_PROP_ASSETS.relic.key)) {
      this.load.image(WORLD_PROP_ASSETS.relic.key, WORLD_PROP_ASSETS.relic.path);
    }
    if (!this.textures.exists(WORLD_PROP_ASSETS.tablet.key)) {
      this.load.image(WORLD_PROP_ASSETS.tablet.key, WORLD_PROP_ASSETS.tablet.path);
    }
    if (!this.textures.exists(WORLD_PROP_ASSETS.l07Console.key)) {
      this.load.image(WORLD_PROP_ASSETS.l07Console.key, WORLD_PROP_ASSETS.l07Console.path);
    }
    if (!this.textures.exists(WORLD_PROP_ASSETS.weaponPickup.key)) {
      this.load.image(WORLD_PROP_ASSETS.weaponPickup.key, WORLD_PROP_ASSETS.weaponPickup.path);
    }
    if (!this.textures.exists(WORLD_PROP_ASSETS.ritePickup.key)) {
      this.load.image(WORLD_PROP_ASSETS.ritePickup.key, WORLD_PROP_ASSETS.ritePickup.path);
    }
    if (!this.textures.exists(WORLD_PROP_ASSETS.shortcutLever.key)) {
      this.load.spritesheet(WORLD_PROP_ASSETS.shortcutLever.key, WORLD_PROP_ASSETS.shortcutLever.path, {
        frameWidth: WORLD_PROP_ASSETS.shortcutLever.frameWidth,
        frameHeight: WORLD_PROP_ASSETS.shortcutLever.frameHeight,
      });
    }

    // 10. 5 Combat VFX spritesheets
    for (const vfxAsset of Object.values(VFX_SHEET_ASSETS)) {
      if (!this.textures.exists(vfxAsset.key)) {
        this.load.spritesheet(vfxAsset.key, vfxAsset.path, {
          frameWidth: vfxAsset.frameWidth,
          frameHeight: vfxAsset.frameHeight,
        });
      }
    }

    // 11. All 17 Campaign Tiled Orthogonal JSON maps (`map_H01`..`map_C01`)
    for (const entry of CAMPAIGN_PRELOAD_MAPS) {
      if (!this.cache.tilemap.exists(entry.mapKey)) {
        this.load.tilemapTiledJSON(entry.mapKey, entry.mapPath);
      }
    }
  }

  public async create(): Promise<void> {
    this.registerAllAnimations();

    this.renderProgressBar(1);
    if (this.statusText) {
      this.statusText.setText('성소의 문이 열립니다...');
    }

    // Wait for locally bundled gothic fonts with a 2.5s safety timeout so boot never hangs
    if (typeof document !== 'undefined' && document.fonts) {
      try {
        await Promise.race([
          Promise.all([
            document.fonts.ready,
            document.fonts.load('16px AfterglowSerif'),
            document.fonts.load('16px AfterglowSans'),
          ]),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      } catch {
        // Proceed cleanly with system fallback if font loading rejects
      }
    }

    if (!this.sys.isActive()) return;

    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const requestedScene = params?.get('scene')?.toLowerCase();

    if (requestedScene === 'lab') {
      this.scene.start(COMBAT_LAB_SCENE_KEY);
      return;
    }

    this.scene.start(TITLE_CLASS_SELECT_SCENE_KEY);
  }

  private getSpriteFrameCount(textureKey: string): number {
    if (!this.textures.exists(textureKey)) return 0;
    const tex = this.textures.get(textureKey);
    return Math.max(0, tex.frameTotal - 1);
  }

  private registerAllAnimations(): void {
    // 1. Player classes: `${classId}:${anim}`
    for (const playerAsset of Object.values(PLAYER_SPRITESHEET_ASSETS)) {
      const frameCount = this.getSpriteFrameCount(playerAsset.key);
      if (frameCount <= 0) continue;
      for (const spec of PLAYER_ANIM_SPECS) {
        const animKey = getPlayerAnimKey(playerAsset.id, spec.name);
        if (!this.anims.exists(animKey) && spec.start < frameCount) {
          this.anims.create({
            key: animKey,
            frames: this.anims.generateFrameNumbers(playerAsset.key, {
              start: spec.start,
              end: Math.min(spec.end, frameCount - 1),
            }),
            frameRate: spec.frameRate,
            repeat: spec.repeat,
          });
        }
      }
    }

    // 2. Standard enemies: `${enemyId}:${anim}`
    for (const enemyAsset of Object.values(ENEMY_SPRITESHEET_ASSETS)) {
      const frameCount = this.getSpriteFrameCount(enemyAsset.key);
      if (frameCount <= 0) continue;
      for (const spec of ENEMY_ANIM_SPECS) {
        const animKey = getEnemyAnimKey(enemyAsset.id, spec.name);
        if (!this.anims.exists(animKey) && spec.start < frameCount) {
          this.anims.create({
            key: animKey,
            frames: this.anims.generateFrameNumbers(enemyAsset.key, {
              start: spec.start,
              end: Math.min(spec.end, frameCount - 1),
            }),
            frameRate: spec.frameRate,
            repeat: spec.repeat,
          });
        }
      }
    }

    // 3. Bosses: `${bossId}:${anim}`
    for (const bossAsset of Object.values(BOSS_SPRITESHEET_ASSETS)) {
      const frameCount = this.getSpriteFrameCount(bossAsset.key);
      if (frameCount <= 0) continue;
      for (const spec of BOSS_ANIM_SPECS) {
        const animKey = getBossAnimKey(bossAsset.id, spec.name);
        if (!this.anims.exists(animKey) && spec.start < frameCount) {
          this.anims.create({
            key: animKey,
            frames: this.anims.generateFrameNumbers(bossAsset.key, {
              start: spec.start,
              end: Math.min(spec.end, frameCount - 1),
            }),
            frameRate: spec.frameRate,
            repeat: spec.repeat,
          });
        }
      }
    }

    // 4. NPCs: `npc:${npcId}:idle`
    for (const npcAsset of Object.values(NPC_SPRITESHEET_ASSETS)) {
      const frameCount = this.getSpriteFrameCount(npcAsset.key);
      if (frameCount <= 0) continue;
      const animKey = getNpcAnimKey(npcAsset.id);
      if (!this.anims.exists(animKey)) {
        this.anims.create({
          key: animKey,
          frames: this.anims.generateFrameNumbers(npcAsset.key, {
            start: 0,
            end: Math.min(3, frameCount - 1),
          }),
          frameRate: 4,
          repeat: -1,
        });
      }
    }

    // 5. Combat VFX sheets: `vfx:*`
    for (const vfxAsset of Object.values(VFX_SHEET_ASSETS)) {
      const frameCount = this.getSpriteFrameCount(vfxAsset.key);
      if (frameCount <= 0) continue;
      if (!this.anims.exists(vfxAsset.animKey)) {
        this.anims.create({
          key: vfxAsset.animKey,
          frames: this.anims.generateFrameNumbers(vfxAsset.key, {
            start: 0,
            end: Math.min(vfxAsset.frameCount - 1, frameCount - 1),
          }),
          frameRate: vfxAsset.frameRate,
          repeat: vfxAsset.repeat,
        });
      }
    }
  }

  private buildLoadingChrome(width: number, height: number): void {
    this.chromeFrame = this.add.graphics();
    this.barFill = this.add.graphics();

    this.titleText = this.add
      .text(0, 0, '잔광 — 천궁의 울타리', {
        fontFamily: "'AfterglowSerif', 'Noto Serif KR', Georgia, serif",
        fontSize: '30px',
        color: '#e8dfd0',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.subtitleText = this.add
      .text(0, 0, 'AFTERGLOW · GILDED ENCLOSURE', {
        fontFamily: "'AfterglowSerif', Georgia, serif",
        fontSize: '13px',
        color: GOTHIC_PALETTE.css.tarnishedGold,
      })
      .setOrigin(0.5);

    this.statusText = this.add
      .text(0, 0, '성소의 석판을 불러오는 중... 0%', {
        fontFamily: "'AfterglowSans', 'AfterglowSerif', sans-serif",
        fontSize: '13px',
        color: '#b3a796',
      })
      .setOrigin(0.5);

    this.layoutLoadingChrome(width, height);
  }

  private layoutLoadingChrome(width: number, height: number): void {
    if (!this.chromeFrame) return;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const isPortrait = width < height;
    const wrapW = Math.max(220, Math.round(width - 48));

    this.barWidth = Math.min(460, Math.max(200, Math.round(width * (isPortrait ? 0.68 : 0.56))));
    this.barHeight = 14;
    this.barX = Math.round(cx - this.barWidth * 0.5);
    this.barY = Math.round(cy + 26);

    const frame = this.chromeFrame;
    frame.clear();

    // Subtle gothic diamond crest above title
    const wingSpan = Math.min(140, Math.round(width * 0.22));
    frame.lineStyle(1.5, 0xb89352, 0.85);
    frame.beginPath();
    frame.moveTo(cx, cy - 118);
    frame.lineTo(cx + 16, cy - 98);
    frame.lineTo(cx, cy - 78);
    frame.lineTo(cx - 16, cy - 98);
    frame.closePath();
    frame.strokePath();
    frame.lineStyle(1, 0xd4a24c, 0.5);
    frame.lineBetween(cx - wingSpan, cy - 98, cx - 26, cy - 98);
    frame.lineBetween(cx + 26, cy - 98, cx + wingSpan, cy - 98);

    // Outer tarnished brass bar frame + dark obsidian well
    frame.fillStyle(0x09080d, 1);
    frame.fillRect(this.barX - 4, this.barY - 4, this.barWidth + 8, this.barHeight + 8);
    frame.lineStyle(1.5, 0xb89352, 0.9);
    frame.strokeRect(this.barX - 4, this.barY - 4, this.barWidth + 8, this.barHeight + 8);
    frame.lineStyle(1, 0x7c6134, 0.55);
    frame.strokeRect(this.barX - 8, this.barY - 8, this.barWidth + 16, this.barHeight + 16);

    this.titleText?.setWordWrapWidth(wrapW).setAlign('center').setPosition(cx, cy - 42);
    this.subtitleText?.setWordWrapWidth(wrapW).setAlign('center').setPosition(cx, cy - 8);
    this.statusText?.setWordWrapWidth(wrapW).setAlign('center').setPosition(cx, this.barY + 34);
    this.renderProgressBar(this.lastProgress);
  }

  private renderProgressBar(progress: number): void {
    if (!this.barFill) return;
    const ratio = Phaser.Math.Clamp(progress, 0, 1);
    const fillW = Math.max(0, Math.round(this.barWidth * ratio));
    this.barFill.clear();
    if (fillW > 0) {
      this.barFill.fillStyle(0xd4a24c, 0.95);
      this.barFill.fillRect(this.barX, this.barY, fillW, this.barHeight);
      this.barFill.fillStyle(0xf4d68c, 0.65);
      this.barFill.fillRect(this.barX, this.barY, fillW, 3);
    }
  }
}
