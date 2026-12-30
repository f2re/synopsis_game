import { normalizeR01Weather } from './r01Environment';
import Phaser from 'phaser';
import { worldBridge } from '../../bridge/WorldBridge';

/** Only the courtyard between the reference HUD and footer is projected.
 * The entrances and account controls live in the accessible DOM layer. */
export class SunsetStation extends Phaser.Scene {
  constructor() { super('hub'); }
  preload() {
    this.load.image('courtyard', '/scenes/station.webp');
  }
  create() {
    if (!this.textures.exists('courtyard')) {
      worldBridge.emit('world:load_error', { scene: 'hub', message: 'Не удалось открыть панораму' });
      return;
    }
    const texture = this.textures.get('courtyard');
    texture.add('square', 0, 0, 84, 1672, 716);
    texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const square = this.add.image(0, 0, 'courtyard', 'square').setOrigin(0);
    const drops = this.add.graphics();
    let weather = normalizeR01Weather(this.registry.get('ui.weather'));
    let phase = 0;
    const paint = () => {
      const { width, height } = this.scale;
      drops.clear();
      if (weather.mode !== 'rain') return;
      drops.fillStyle(0x0c204b, 0.24).fillRect(0, 0, width, height);
      drops.lineStyle(1.4, 0xcceaff, 0.44);
      for (let i = 1; i <= 144; i++) {
        const x = (i * .618034 + 1 - phase * .1) % 1 * width;
        const y = (i * .31623 + phase) % 1 * height;
        drops.lineBetween(x, y, x - 3, y + 11);
      }
    };
    const fit = () => { square.setDisplaySize(this.scale.width, this.scale.height); paint(); };
    const off = worldBridge.on('ui:weather', value => {
      weather = normalizeR01Weather(value);
      paint();
    });
    this.events.once('shutdown', off);
    this.time.addEvent({ delay: 50, loop: true, callback: () => {
      if (!weather.animate) return;
      phase = (phase + .04) % 10;
      paint();
    } });
    fit();
    this.scale.on('resize', fit);
    this.events.once('shutdown', () => this.scale.off('resize', fit));
    worldBridge.notifySceneReady('hub');
  }
}
