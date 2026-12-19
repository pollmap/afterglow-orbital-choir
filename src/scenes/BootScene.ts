import Phaser from 'phaser';
import worldGraphData from '../data/world/world-graph.json';
import {
  GOTHIC_PALETTE,
  GOTHIC_SPRITE_ASSETS,
  GOTHIC_TILESET_META,
} from '../gameplay/vfx/GothicTileIndices';

export const BOOT_SCENE_KEY = 'BootScene' as const;
export const TITLE_CLASS_SELECT_SCENE_KEY = 'TitleClassSelectScene' as const;
export const COMBAT_LAB_SCENE_KEY = 'CombatLab' as const;

interface WorldRoomEntry {
  readonly id: string;
  readonly verticalSliceActive?: boolean;
  readonly mapFile?: string;
}

interface PreloadMapEntry {
  readonly roomId: string;
  readonly mapKey: string;
  readonly mapPath: string;
}

const VERTICAL_SLICE_PRELOAD_MAPS: readonly PreloadMapEntry[] = (
  worldGraphData.rooms as readonly WorldRoomEntry[]
)
  .filter((room): room is WorldRoomEntry & { readonly mapFile: string } =>
    Boolean(room.verticalSliceActive && room.mapFile),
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
 * BootScene — Preloads the normal-mapped Gothic tileset, all 8 procedural sprite/decal
 * textures, and all 10 Vertical Slice Tiled JSON maps (`map_H01`..`map_L08`), then routes
 * to `CombatLabScene` (`?scene=lab`) or `TitleClassSelectScene` (default).
 */
export class BootScene extends Phaser.Scene {
  private barFill: Phaser.GameObjects.Graphics | null = null;
  private statusText: Phaser.GameObjects.Text | null = null;
  private barX = 0;
  private barY = 0;
  private barWidth = 0;
  private barHeight = 0;

  constructor() {
    super({ key: BOOT_SCENE_KEY });
  }

  public init(): void {
    this.barFill = null;
    this.statusText = null;
  }

  public preload(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#0d0c11');

    this.buildLoadingChrome(width, height);

    const onProgress = (value: number): void => {
      this.renderProgressBar(value);
      if (this.statusText) {
        const pct = Math.round(Phaser.Math.Clamp(value, 0, 1) * 100);
        this.statusText.setText(`성소의 석판을 불러오는 중... ${pct}%`);
      }
    };

    const onFileProgress = (file: Phaser.Loader.File): void => {
      if (this.statusText && file?.key) {
        const pct = Math.round(Phaser.Math.Clamp(this.load.progress, 0, 1) * 100);
        this.statusText.setText(`성소의 석판을 불러오는 중... ${pct}%`);
      }
    };

    const onLoadError = (file: Phaser.Loader.File): void => {
      console.warn(`[BootScene] Failed to load asset: ${file?.key ?? 'unknown'} (${file?.url ?? ''})`);
    };

    this.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
    this.load.on(Phaser.Loader.Events.FILE_PROGRESS, onFileProgress);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
      this.load.off(Phaser.Loader.Events.FILE_PROGRESS, onFileProgress);
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onLoadError);
    });

    // 1. Phaser 4.3 tileset image + tangent-space normal map tuple
    if (!this.textures.exists(GOTHIC_TILESET_META.textureKey)) {
      this.load.image(GOTHIC_TILESET_META.textureKey, [
        GOTHIC_TILESET_META.imagePath,
        GOTHIC_TILESET_META.normalMapPath,
      ]);
    }

    // 2. All 8 generated Gothic sprite / decal textures
    for (const asset of Object.values(GOTHIC_SPRITE_ASSETS)) {
      if (!this.textures.exists(asset.key)) {
        this.load.image(asset.key, asset.path);
      }
    }

    // 3. All 10 Vertical Slice Tiled Orthogonal JSON maps (`map_H01`..`map_L08`)
    for (const entry of VERTICAL_SLICE_PRELOAD_MAPS) {
      if (!this.cache.tilemap.exists(entry.mapKey)) {
        this.load.tilemapTiledJSON(entry.mapKey, entry.mapPath);
      }
    }
  }

  public create(): void {
    this.renderProgressBar(1);
    if (this.statusText) {
      this.statusText.setText('성소의 문이 열립니다...');
    }

    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const requestedScene = params?.get('scene')?.toLowerCase();

    if (requestedScene === 'lab') {
      this.scene.start(COMBAT_LAB_SCENE_KEY);
      return;
    }

    this.scene.start(TITLE_CLASS_SELECT_SCENE_KEY);
  }

  private buildLoadingChrome(width: number, height: number): void {
    const cx = width * 0.5;
    const cy = height * 0.5;

    this.barWidth = Math.min(460, Math.round(width * 0.44));
    this.barHeight = 14;
    this.barX = Math.round(cx - this.barWidth * 0.5);
    this.barY = Math.round(cy + 26);

    const frame = this.add.graphics();

    // Subtle gothic diamond crest above title
    frame.lineStyle(1.5, 0xb89352, 0.85);
    frame.beginPath();
    frame.moveTo(cx, cy - 118);
    frame.lineTo(cx + 16, cy - 98);
    frame.lineTo(cx, cy - 78);
    frame.lineTo(cx - 16, cy - 98);
    frame.closePath();
    frame.strokePath();
    frame.lineStyle(1, 0xd4a24c, 0.5);
    frame.lineBetween(cx - 140, cy - 98, cx - 26, cy - 98);
    frame.lineBetween(cx + 26, cy - 98, cx + 140, cy - 98);

    // Outer tarnished brass bar frame + dark obsidian well
    frame.fillStyle(0x09080d, 1);
    frame.fillRect(this.barX - 4, this.barY - 4, this.barWidth + 8, this.barHeight + 8);
    frame.lineStyle(1.5, 0xb89352, 0.9);
    frame.strokeRect(this.barX - 4, this.barY - 4, this.barWidth + 8, this.barHeight + 8);
    frame.lineStyle(1, 0x7c6134, 0.55);
    frame.strokeRect(this.barX - 8, this.barY - 8, this.barWidth + 16, this.barHeight + 16);

    this.barFill = this.add.graphics();
    this.renderProgressBar(0);

    this.add
      .text(cx, cy - 42, '잔광 — 천궁의 울타리', {
        fontFamily: "'Cinzel', 'Gowun Batang', 'Noto Serif KR', Georgia, serif",
        fontSize: '30px',
        color: '#e8dfd0',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    this.add
      .text(cx, cy - 8, 'AFTERGLOW · GILDED ENCLOSURE', {
        fontFamily: "'Cinzel', Georgia, serif",
        fontSize: '13px',
        color: GOTHIC_PALETTE.css.tarnishedGold,
      })
      .setOrigin(0.5);

    this.statusText = this.add
      .text(cx, this.barY + 34, '성소의 석판을 불러오는 중... 0%', {
        fontFamily: "'Noto Serif KR', 'Malgun Gothic', Georgia, serif",
        fontSize: '13px',
        color: '#b3a796',
      })
      .setOrigin(0.5);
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
