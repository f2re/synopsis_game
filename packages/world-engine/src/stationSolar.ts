import { HubTimeOfDay } from './scenes/hub/HubTimeOfDay';
import station from './assets/hub/r01-approval.json';

/** Same authored location and clock as the station, without loading Phaser
 * when a reader opens an interior directly. */
export function stationSolarPhase(date: Date) {
  return new HubTimeOfDay(station.scene.world_location).calculateSolarPhase(date);
}
