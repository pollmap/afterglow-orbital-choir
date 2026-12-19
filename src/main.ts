import Phaser from 'phaser';
import './style.css';
import './ui/styles/gothic-hud.css';
import { BootScene } from './scenes/BootScene';
import { TitleClassSelectScene } from './scenes/TitleClassSelectScene';
import { RoomScene } from './scenes/RoomScene';
import { CombatLabScene } from './scenes/CombatLabScene';

const debugPhysics = new URLSearchParams(window.location.search).get('hitboxes') === '1';

function getViewportDimensions(): { viewportW: number; viewportH: number } {
  const rawW = window.visualViewport?.width ?? window.innerWidth;
  const rawH = window.visualViewport?.height ?? window.innerHeight;
  return {
    viewportW: Math.max(1, Math.round(rawW || 1280)),
    viewportH: Math.max(1, Math.round(rawH || 720)),
  };
}

function computeResponsiveGameSize(
  viewportW: number,
  viewportH: number,
): { width: number; height: number } {
  if (viewportW >= viewportH) {
    return { width: 1280, height: 720 };
  }
  const logicalW = 720;
  const logicalH = Math.min(
    1560,
    Math.max(960, Math.round(720 * (viewportH / Math.max(1, viewportW)))),
  );
  return { width: logicalW, height: logicalH };
}

const initialViewport = getViewportDimensions();
const initialGameSize = computeResponsiveGameSize(
  initialViewport.viewportW,
  initialViewport.viewportH,
);

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: initialGameSize.width,
  height: initialGameSize.height,
  backgroundColor: '#0d0c11',
  input: {
    activePointers: 4,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  render: {
    antialias: true,
    pixelArt: false,
    roundPixels: true,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 1250 },
      debug: debugPhysics,
      fixedStep: true,
      fps: 60,
    },
  },
  scene: [BootScene, TitleClassSelectScene, RoomScene, CombatLabScene],
};

const game = new Phaser.Game(config);

let gameDestroyed = false;
let scaleRefreshQueued = false;
const applyResponsiveScale = (): void => {
  if (gameDestroyed) return;
  const { viewportW, viewportH } = getViewportDimensions();
  const nextSize = computeResponsiveGameSize(viewportW, viewportH);
  if (game.scale.width !== nextSize.width || game.scale.height !== nextSize.height) {
    game.scale.setGameSize(nextSize.width, nextSize.height);
  }
  game.scale.refresh();
};

const scheduleScaleRefresh = (): void => {
  if (scaleRefreshQueued || gameDestroyed) return;
  scaleRefreshQueued = true;
  requestAnimationFrame(() => {
    scaleRefreshQueued = false;
    applyResponsiveScale();
  });
};

game.events.once(Phaser.Core.Events.DESTROY, () => {
  gameDestroyed = true;
});

window.addEventListener('resize', scheduleScaleRefresh);
window.addEventListener('orientationchange', scheduleScaleRefresh);
window.visualViewport?.addEventListener('resize', scheduleScaleRefresh);

import.meta.hot?.dispose(() => {
  gameDestroyed = true;
  window.removeEventListener('resize', scheduleScaleRefresh);
  window.removeEventListener('orientationchange', scheduleScaleRefresh);
  window.visualViewport?.removeEventListener('resize', scheduleScaleRefresh);
  game.destroy(true);
});
