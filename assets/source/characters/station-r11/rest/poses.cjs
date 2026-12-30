'use strict';

// Pixel parts on the 32×48 costume grid. Every pose is composed afresh from
// the same first Aseprite cel. The positions below are local to that cel.
// Dots preserve the layer underneath, blanks cut out the old silhouette.
const palette = {
  // k outline, d shade, c fabric, l piping, s skin, t skin shadow, p paper,
  // f paper fold, u ink, a brass. Keep the same inks as each walking costume.
  observer: ['191c28','2f2e40','536790','90aec7','e6a775','ab734f','ebdab4','a99786','3c2b28','db9951','a27350'],
  vera: ['191928','572b32','93463e','d58863','ebbb93','aa785f','fae1ad','b89871','433034','e3a754'],
  'map-worker': ['171921','36474d','4f7777','8fb7ab','efb98d','b98368','f2dfb6','ac9a78','3c2b29','c17742'],
  'field-worker': ['23262e','524a39','97825a','cfaf74','e7af80','9d7256','ebddbc','9e895f','3c261f','cc9150'],
  'shift-worker': ['182227','2d393f','456577','87aabc','f1b58a','b98566','efddbc','c8b498','362b29','cf9150'],
};

// Consolidate the almost-identical colours in the archival R02 cel into
// separate knit, hair, glasses, skin and trouser ramps.
function veraCostume(data) {
  const ramp = {
    '191928': '000000 0a0914 060002 000009 130303 140b10',
    '331c22': '250b0b 2d1312 331c1a 392525',
    '572b32': '461f1f 4a2222 4b2424 532828 52302b',
    '93463e': '63322e 64342f 61312d 62312d 61302d 5e302d 602f2c',
    '252b41': '1d2236 212437 171827',
    '454963': '33374b 313649 343a4e 33394d 2e3344 333341',
    '70564d': '644c40 413c42',
    '998071': '7f6554',
    'aa785f': 'a38167',
    'ebbb93': 'dbb08b cba180',
    'fae1ad': 'e0c3a2',
  };
  const map = new Map();
  for (const [target, keys] of Object.entries(ramp)) {
    for (const c of keys.split(' ')) map.set(parseInt(c + 'ff', 16), parseInt(target + 'ff', 16));
  }
  for (let i = 0; i < data.length; i += 4) {
    const c = data.readUInt32BE(i);
    if (map.has(c)) data.writeUInt32BE(map.get(c), i);
  }
  return data;
}

function drawPose(name, costume, action, beat) {
  const [, head = 'rest', arm = 0, inhale = false] = beat;
  const nod = head === 'nod', down = head === 'read', ahead = head === 'ahead';
  const turn = head === 'turn', front = head === 'front', speak = head === 'speak';
  const sky = head === 'sky';
  const colors = Object.fromEntries(palette[name].map((hex, i) =>
    ['kdclstpfuab'[i], parseInt(hex + 'ff', 16)]));
  colors[' '] = 0;
  const cel = Buffer.alloc(32 * 48 * 4);
  function put(x, y, rgba) {
    if (x < 0 || x > 31 || y < 0 || y >= 46 || rgba === undefined) throw Error('R11 pose outside palette or box');
    cel.writeUInt32BE(rgba, (y * 32 + x) * 4);
  }
  function stamp(x, y, ...rows) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== '.') put(x + i, y + j, colors[row[i]]);
    });
  }
  const lift = inhale ? -1 : 0;
  const neck = {observer: 11, vera: 13, 'field-worker': 10, 'map-worker': 11, 'shift-worker': 13}[name];
  // The hem, legs and shoes stay fixed. Compress the upper folds on inhaling.
  function copy(from, to, dx, dy) {
    for (let y = from; y <= to; y++) for (let x = 0; x < 32; x++) {
      const c = costume.readUInt32BE((y * 32 + x) * 4);
      if (c) put(x + dx, y + dy, c);
    }
  }
  copy(19 + lift, 45, 0, 0);
  copy(neck, 18, 0, lift);
  const x = down ? 1 : turn || front ? -1 : 0;
  const y = sky ? -1 : lift + (down || nod ? 1 : 0);
  // The near side of the jaw moves first. Gaze leads the tilt of the head.
  if (sky) stamp(14, 9, 'ttss', 'tssu');
  copy(0, neck - 1, x, y);
  const eye = (i, j, ...rows) => stamp(x + i, y + j, ...rows);
  const shoulder = (i, j, ...rows) => stamp(i, j + lift, ...rows);

  switch (name) {
    case 'observer': {
      if (front) {
        stamp(12, 6, 'utsssstu', 'tsksskst', 'utsssstu', '.tsttst ', '..tttu. ');
      } else {
        eye(14, 7, turn ? 'skss' : sky ? 'sssks' : down ? 'sstts' : 'ssks', down ? 'tsukp' : 'tsssp');
        eye(17, 9, 'tu');
        if (sky) eye(16, 6, 'ssst', 'ksst');
      }
      stamp(10, 43, 'ubuu...kubuu', 'kuuuk..kuuuuk', '.kkk....kkkkk');
      shoulder(10, 13, 'll..p..k', 'c..cc.l..l', '.....dccc');
      stamp(11, 24, 'cllccdk', '..dk.dd', '.ccccld');
      // Keep the radio log close as the elbow relaxes.
      shoulder(15, 17, 'cccdkkk ', 'cccdcdkk', 'dddcdddk', 'cccdcdkk', 'ccddcddk', 'kkcccddk');
      const drop = [0, 1, 2, -1, -1][arm] ?? 0;
      const shift = arm === 3 || arm === 4 ? 1 : 0;
      shoulder(16 + shift, 16 + drop, '..kkkkk', '.ufpppk', '.upppfk', '.ufffsk', '.uuuutk', '...kkk');
      shoulder(8, 18 + drop, 'ccdkd', 'clcccdkk', 'cccclcckss', 'dccccddktst', '.kddddkkku');
      // Carry the log across the chest as the shoulders turn. The spine and
      // both thumbs stay still when the route mirrors the frontal silhouette.
      if (turn || front) {
        shoulder(8, 16, '.cclcccccclccck ', '.cccdcccdccclck ', 'kcccdcccdccccck ',
          'klcccdccdccclck ', 'kclcccdcdcccdck ', 'kdccccddcccdcdk ', '.kdddddccdddddk ', '..kkkccdcddkkk  ');
        if (front) {
          shoulder(8, 16, '.lcckkkkkkkkccl.', '.ccckpfppfpkccc.', 'kccckppppppkccck',
            'klcckuffffukcclk', 'kclsstuuuutsslck', 'kdcdttkkkkttdcdk', '.kddkkcccckkddk.');
        } else {
          shoulder(14, 16, '.kkkkkk', 'kpfpppk', 'kppppfk', 'kufffuk', 'stuuuts', 'ttkkktk');
          shoulder(8, 19, 'klcccld....kcck', 'kclccsst..utssk', 'kdcccdttkkttcdk', '.kddddkccckddk ');
        }
      }
      if (arm === 4) shoulder(16, 16, '....k', '...a', '..a', '.s');
      if (arm >= 5) {
        // Far sleeve arcs outward, palm flat over the brow.
        const shelter = [
          [21, 16, 'kcddk', 'kdccdk', 'kccdck', 'kscdck', 'ksstkk'],
          [21, 13, '..ukk', '.ksstk', '.ksssk', '.kddck', 'kddcck', 'kcccdk', 'kdddk'],
          [20, 9, '.kssuk', '..tssk', '...kcck', '...klck', '...kcck', '..kccdk', '.kcccdk', '.kccdk', '.kddk'],
          [17, 6, '..kuuk', '.kssssk', '...ttsdk', '.....klck', '......kcck', '......kcck',
            '......kcck', '.....kccdk', '.....kccdk', '....kccdk', '....kddk'],
          [16, 5, '.kuuuk', '.pssssk', '...ttsdk', '.....klck', '......kcck', '......kcck',
            '......kcck', '......kcck', '......kcck', '.....kccdk', '.....kccdk', '....kdddk'],
        ];
        const [sx, sy, ...arc] = shelter[arm - 5];
        shoulder(sx + (arm === 9 ? 1 : 0), sy - (arm >= 8 ? 1 : 0), ...arc);
      }
      break;
    }
    case 'vera': {
      eye(10, 3, '.ffl', 't.l');
      eye(13, 7, '.ttssts', 'uuuuuuu', 'upkupku', '.tsssps', '..ssstu');
      if (down || nod) eye(14, 9, 'fkufku');
      if (ahead || turn) eye(14, 9, 'kpukpu');
      shoulder(9, 13, '..lfp', 'cll.fpp', 'lc...dff');
      stamp(11, 43, '.ukk..ukk', '.ufuk.ufuu', '.kkk....kkk');
      stamp(6, 20, ' kcccd', ' kdccd', '   ddc', '    dd', '    kc', '    kc', '    kd', '    kk', '    kk', '     kk', '     kk', '     kk', '     k', '     k');
      // Erase the original hanging hand and hold the notebook with the far one.
      stamp(21, 21, 'k  ', 'k  ', 'k  ', 'k  ', 'k  ', 'k  ', '   ', '   ', '   ', '   ', '   ', '   ');
      // While showing the archive entrance, tuck the notebook into the
      // near arm. Free the opposite hand before opening the palm.
      const greet = action === 'talk' && arm > 0;
      const pen = greet ? 0 : arm;
      const raise = pen === 0 ? 0 : pen === 1 ? -1 : -2;
      shoulder(13, 19 + raise, '..kkkuuuuk', '.kuppfpppk', '.kuppfuupk', '.kuppfpppk', '.kuppfufsk',
        '.kufufffsk', '.kuuuuutuk', '..kkkkkkk');
      const [px, py] = [[11, 24], [11, 22], [11, 20], [12, 19], [13, 19],
        [14, 19], [15, 19], [12, 21], [13, 21], [14, 21]][pen];
      shoulder(6, 18, '..lcdd', '.klccd', '.kcccd', '.kdccd', '..kddd');
      shoulder(7, py - 3, '.ccc', 'kccccc', 'klcccccd', '.kddddd', '..kkk');
      shoulder(px - 2, py - 1, 'lcuk', 'cckssu', 'ddktst', '.kkku');
      shoulder(px + 1, py - 3, '...k', '..a', '.a', 's');
      if (greet) {
        shoulder(21, 22, 'pk', 'pk', 'fk', 'uk');
        const wave = [
          [21, 18, 'lck', 'ccdk', 'kccuk', '.kcssk', '.kdstk', '..kkk'],
          [21, 16, '....ukk', '...kssk', 'lcklstk', 'ccclcdk', 'kcccdk', '.kddk', '..kk'],
          [21, 13, '....kk', '...kssk', '...ksstk', '...klstk', '...klcdk',
            'lc.klcdk', 'ccclcdk', 'kcccdk', '.kddk', '..kk'],
          // Bend the elbow so the palm clears the lantern behind the steps.
          [21, 11, '...kk', '..kpsk', '..kssk', '..ksstk', '...kttk', '...klck', '...klcdk',
            'lc.klcdk', 'ccclcdk', 'kcccdk', '.kddk', '..kk'],
        ];
        shoulder(...wave[arm - 1]);
      }
      break;
    }
    case 'map-worker': {
      eye(13, 7, '.usssu', down ? 'sssttu' : 'sssksp', down ? 'tssksp' : 'tssssp', speak ? '.stuu' : '.ttsu');
      stamp(10, 44, 'uauk  uuauk', 'kkk   kkkkk');
      shoulder(9, 13, 'cll', 'lc..c');
      // A folded map pivots on the left forearm. On the open page the line
      // follows the fold; hand and paper rise together toward the colleague.
      const dx = [0, 1, 2, 3, 3][arm], dy = [0, 0, -1, -2, -1][arm];
      shoulder(12, 15, 'cdckppddk  ', 'cccdpfcck  ', 'dcdkppcck  ', 'ccdkppcck  ',
        'dddkffcck  ', 'dddkkkcck  ', 'ddckddcck  ', 'ccckddcck  ', 'ccckddcck  ');
      shoulder(12 + dx, 15 + dy, '.kkk..kkkkk', '.kppkkppffk', '.kppffppfuk',
        '.kppffpffsk', '.kfpllfpfsk', '.kflpffpfuk', '.kppfffufk', '.kpppfukk', '..kkuk');
      shoulder(7, 17 + dy, 'lcdd', 'cclccd', 'cccclccd', 'dcccccdk', 'kddddkk');
      shoulder(10 + dx, 19 + dy, 'ccdksst', 'ccckss', 'dddkut');
      break;
    }
    case 'field-worker':
    case 'shift-worker': {
      const field = name === 'field-worker';
      if (field) {
        eye(14, 6, '..ussuk', '.stssks', '.ttsssp', speak ? '..tstu' : '..tstt');
        if (down || nod) eye(17, 7, 'tku');
        stamp(17, 44, '.kuuauk ', '.kkkkkk');
        shoulder(10, 13, 'cll.d...dd', 'cc.....dkk', '.cc..ccc');
        shoulder(15, 17, 'llc', 'cck');
        stamp(10, 24, '..kkp', '...da', '.cdc');
      } else {
        eye(15, 8, '.tsssu', down ? 'ssstts' : 'ssskss', down ? 'tssukp' : 'tssssp', speak ? '.tsuu' : '.tsss');
        stamp(18, 44, 'kuuuuk', 'kkkkkk');
        shoulder(11, 15, 'clc..pk', 'c..cckp', '...ddkp');
        shoulder(14, 19, 'clc', 'cdc');
      }
      if (arm) {
        const origin = field ? 21 : 20;
        for (let j = 17; j <= 29; j++) stamp(origin, j, 'k   ');
        // The elbow stays behind the wrist. The raised hand opens from a
        // loose fist into a finger pointing at the other worker's map.
        const reply = [
          ['cdk', 'ccdk', 'dcck', 'dccdk', 'kdcck', '.kcck', '.kccdk', '..kddk',
            '..ksstk', '...ustk', '....uk'],
          ['cdk', 'ccdk', 'dcck', 'dccdk', 'kdccckuk', '.kccdkssk', '..kddkstk', '....kkuk'],
          ['cdk....ku', 'ccdk.ksstk', 'dccdkdstk', 'dccclcdk', 'kccccdk', '.kdddk'],
          ['cdk...kus', 'ccdk.ksstk', 'dccdkdstk', 'dcccccdk', 'kccccdk', '.kdddk'],
        ];
        shoulder(origin, 17, ...reply[arm - 1]);
      }
      break;
    }
    default: throw Error('Unknown R11 role ' + name);
  }
  return cel;
}

module.exports = { drawPose, veraCostume };
