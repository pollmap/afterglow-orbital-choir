import Phaser from 'phaser';
import './style.css';
import './ui/styles/gothic-hud.css';
import { BootScene } from './scenes/BootScene';
import { TitleClassSelectScene } from './scenes/TitleClassSelectScene';
import { RoomScene } from './scenes/RoomScene';
import { CombatLabScene } from './scenes/CombatLabScene';

const debugPhysics = new URLSearchParams(window.location.search).get('debug') === '1';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#0d0c11',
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

import.meta.hot?.dispose(() => {
  game.destroy(true);
});
