'use strict';

// R11 rest and conversation exposure sheet. Editable project-owned R02 costumes
// in assets/manifests/characters.r01.json carry the original SpriteCook credits.
// Each entry is [hold in ms, head pose, arm pose, inhale]. First cel is static.
// The two observer takes occupy one strip. Choose one take at the start of a stop.
const observer = [
  // Lower the logbook and scan the sky. Read the last observation before turning.
  [210], [160, 'ahead', 1, true], [190, 'sky', 2, true], [530, 'sky', 2],
  [180, 'ahead', 1], [140, 'nod'], [350, 'read', 3], [180, 'read', 4],
  [180, 'nod'], [100, 'turn'], [180, 'front'], [100, 'turn'],
  // Keep the book close and shelter the eyes with a palm.
  [190], [130, 'nod', 5], [100, 'nod', 6], [100, 'ahead', 7],
  [160, 'ahead', 8, true], [490, 'sky', 9, true], [290, 'ahead', 8],
  [130, 'ahead', 7], [110, 'nod', 6], [120, 'nod', 5], [300, 'nod'],
  [100, 'turn'], [180, 'front'], [100, 'turn'],
];

const vera = [
  // Glance up from the catalogue, then write two short lines by the lantern.
  [620], [310, 'ahead', 0, true], [670, 'ahead'], [170, 'nod', 1],
  [250, 'read', 2], [130, 'read', 3], [160, 'read', 4], [120, 'read', 5],
  [310, 'read', 6], [140, 'read', 3], [160, 'read', 7], [130, 'read', 8],
  [190, 'read', 9], [300, 'read', 2], [210, 'nod', 1], [510],
  [530, 'turn'], [220, 'turn', 0, true], [380, 'ahead', 0, true], [490],
];

const workers = [
  // Listen and nod, then return to a separate quiet loop.
  [80], [130, 'nod'], [160, 'read'], [140, 'nod'], [240],
  [470], [480, 'ahead', 0, true], [410, 'ahead'], [500],
  [190, 'nod'], [490, 'read'], [150, 'nod'], [410], [400, 'rest', 0, true],
];

const talk = [
  [90], [110, 'nod', 1], [120, 'nod', 2], [150, 'speak', 3],
  [210, 'speak', 4], [130, 'ahead', 2], [120, 'ahead', 1], [120],
];

module.exports = {
  observer: { idle: observer },
  vera: { idle: vera, talk },
  'map-worker': { idle: workers, talk },
  'field-worker': { idle: workers, talk },
  'shift-worker': { idle: workers, talk },
};
