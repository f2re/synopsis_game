import { memo, useEffect, useRef } from 'react';

const plates = [
  '/hub/distant-ridges/horizon.png',
  '/hub/characters/field-worker-sit.png',
  '/hub/characters/map-worker-sit.png',
  '/hub/characters/shift-worker-sit.png',
  '/hub/r09/night-foliage-left-front-shrub.png',
  '/ui/icons/icon_map_cartography_32.png',
  '/ui/icons/icon_weather_variable_32.png',
  '/ui/icons/icon_analytics_trend_32.png',
  '/ui/icons/icon_doc_kn01_code_32.png',
  '/ui/icons/icon_trophy_gold_32.png',
];

type Paint = string | CanvasGradient;

// The two grandstands share the same geometry but have different light rigs,
// spectators and banners. Nothing here represents a participant or a score.
function paintStadium(canvas: HTMLCanvasElement, images: HTMLImageElement[], cup: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width = Math.ceil(canvas.clientWidth / 2);
  const h = canvas.height = Math.ceil(canvas.clientHeight / 2);
  if (!w || !h) return;
  ctx.imageSmoothingEnabled = false;
  let seed = 26063;
  const random = (n: number) => {
    seed = (seed * 16807) % 2147483647;
    return seed % n;
  };
  const box = (x: number, y: number, width: number, height: number, color: Paint) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
  };
  const glow = (x: number, y: number, r: number, color: string) => {
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r);
    halo.addColorStop(0, color);
    halo.addColorStop(1, 'transparent');
    box(x - r, y - r, r * 2, r * 2, halo);
  };
  const sprite = (id: number, x: number, y: number) => {
    const img = images[id];
    if (img?.naturalWidth) ctx.drawImage(img, Math.round(x), Math.round(y));
  };
  const beam = (x: number, y: number, length: number, thickness: number) => {
    box(x, y, length, thickness, '#05091d');
    box(x, y, length, 1, '#6981b2');
    box(x, y + 2, length, 2, '#26335b');
    for (let i = 2; i < length - 2; i += 13) box(x + i, y + 2, 1, 1, '#8893ad');
  };

  // Mountain lake behind the structure. Maintain the plate's 16:9 composition.
  const skyW = Math.max(w, Math.ceil(h * 1.5));
  const skyH = Math.round(skyW * 9 / 16);
  const shore = Math.round(h * 0.49);
  box(0, 0, w, h, '#384588');
  if (images[0]?.naturalWidth) {
    ctx.drawImage(images[0], Math.round((w - skyW) / 2), shore - Math.round(skyH * 0.62), skyW, skyH);
  }
  const dusk = ctx.createLinearGradient(0, 0, 0, h);
  dusk.addColorStop(0, '#0b1752');
  dusk.addColorStop(.28, cup ? '#64469d' : '#a34c91');
  dusk.addColorStop(.46, cup ? '#46489a' : '#ff9463');
  dusk.addColorStop(.57, '#5965a4');
  dusk.addColorStop(.83, '#0d154b');
  ctx.globalCompositeOperation = 'multiply';
  box(0, 0, w, h, dusk);
  ctx.globalCompositeOperation = 'source-over';
  const sunset = ctx.createLinearGradient(0, 0, 0, shore + 28);
  sunset.addColorStop(0, '#274cff00');
  sunset.addColorStop(.5, '#6535cc55');
  sunset.addColorStop(.82, cup ? '#5150aa40' : '#ff795078');
  sunset.addColorStop(.92, cup ? '#9773ee44' : '#ffb14244');
  sunset.addColorStop(1, '#4e78ed33');
  box(0, 0, w, shore + 28, sunset);
  const sun = Math.round(w * .892);
  if (cup) {
    // Tournament night. Small lit windows follow the far shore on both sides.
    for (let i=0; i<180; ++i) box(random(w), random(shore-16), 1, 1, '#c7ddff99');
    for (let x=0; x<w; x+=8+random(8)) {
      const height = 4+random(16);
      box(x, shore-height, 8, height, '#121939');
      for (let row=2;row<height;row+=3) {
        box(x+2, shore-row, 1, 1, random(3) ? '#ffd089' : '#739aff');
        if (random(2)) box(x+5, shore-row, 1, 1, '#ffc563');
      }
      for (let j=1; j<height; j+=3) box(x+random(4), shore+j, 4, 1, '#ffb9557a');
    }
  }
  glow(sun, shore - 22, 94, cup ? '#5b98ffb0' : '#ff9452ba');
  for (let j = -11; j <= 11; j++) {
    const radius = Math.round(Math.sqrt(126 - j * j));
    box(sun - radius, shore - 32 + j, radius * 2, 1, cup ? '#cdeeff' : '#ffed9c');
  }
  for (let i = 0; i < 156; i++) box(sun - 14 + random(26), shore + random(72), random(11), 1, cup ? '#87bbff88' : '#ffba7377');

  const floor = Math.round(h * .83);
  box(0, floor, w, h - floor, '#111e43');
  for (let i = 0; i < 5; i++) {
    beam(0, floor + 9 * i, w, 9);
    for (let j = 0; j < w; j += 35) box(j + 7, floor + 9 * i + 4, 14, 1, i % 2 ? '#fbbc73' : '#56698f');
  }

  const middle = Math.round(w / 2);
  for (let i = 0; i < 4; i++) {
    beam(middle - 26 - i * 16, floor - 5 + i * 4, 52 + i * 32, 5);
    box(middle - 25 - i * 16, floor - 5 + i * 4, 50 + i * 32, 1, '#ffd98c');
  }
  glow(middle, floor - 15, 62, '#fa864497');
  sprite(9, middle - 16, floor - 33);

  for (const red of [false, true]) {
    ctx.save();
    if (red) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    const rail = red ? '#ff7663' : '#54c8ff';
    const fabric = red ? '#761936' : '#0b3e8e';
    const pole = Math.round(w * .146);
    for (const x of [3, pole, pole * 2]) {
      box(x, 0, 6, floor, '#050a20');
      box(x + 2, 0, 1, floor, '#465282');
      box(x + 5, 0, 1, floor, '#994b5b');
      for (let j = 0; j < floor; j += 43) beam(x - 1, j, 8, 5);
    }
    beam(0, 2, w / 2 + 1, 8);
    beam(0, 21, w / 2 + 1, 6);
    for (let j = 0; j < w / 2; j += 26) {
      for (let k = 0; k < 13; k++) {
        box(j + k, 9 + k, 3, 1, '#0f1030');
        box(j + k + 12, 21 - k, 3, 1, '#0f1030');
      }
    }
    for (let i = 0; i < 2; i++) {
      const x = Math.round(w * (.034 + i * .062));
      const y = Math.round(h * .19) + i * 14;
      const height = Math.round(h * .163);
      for (const dx of [-16, 16]) {
        box(x + dx, 26, 2, y - 26, '#04081a');
        box(x + dx, y - 7, 2, 5, '#c77c44');
      }
      for (let k = -19; k <= 19; k++) {
        const bottom = height - Math.round(Math.abs(k) / 2);
        box(x + k, y, 1, bottom + 2, '#090c29');
        box(x + k, y + 2, 1, bottom - 2, Math.abs(k) === 17 ? rail : fabric);
        box(x + k, y + bottom - 2, 1, 2, rail);
      }
      box(x - 15, y + 1, 5, height - 11, '#ffffff0e');
      beam(x - 22, y - 3, 45, 6);
      sprite((red ? 7 : 5) + i, x - 16, y + height / 2 - 18);
      box(x - 9, y + height - 12, 19, 1, '#eece8a');
      box(x - 2, y + height - 9, 5, 1, rail);
    }
    // Two tiers of operators with individual desks and scope displays.
    for (let tier = 0; tier < 2; tier++) {
      const y = Math.round(h * (.62 + tier * .15));
      const length = Math.round(w * (.24 - tier * .048));
      box(0, y - 15, length, 65, '#0a0c26');
      beam(0, y - 19, length, 7);
      let operator = random(3);
      for (let x = -2; x < length - 15; x += 32 + random(7)) {
        operator = (operator + 1 + random(2)) % 3;
        sprite(1 + operator, x, y - 37 + random(4));
        box(x + 16, y - 13, 18, 14, '#05091d');
        box(x + 17, y - 13, 16, 1, '#6286b1');
        box(x + 9, y - 2, 9, 2, '#ffbc75');
        box(x + 10, y - 2, 7, 1, '#ffffc3');
        box(x + 19, y - 10, 13, 8, '#17427a');
        for (let k = 0; k < 7; k++) box(x + 20 + random(8), y - 9 + random(6), 3, 1, '#77beff');
        box(x + 5, y + 7, 24, 3, '#293f6f');
        box(x + 6, y + 7, 9, 1, rail);
        for (let k = 0; k < 4; k++) box(x + 17 + k * 3, y + 8, 1, 1, '#ffd483');
        glow(x + 22, y - 6, 24, '#1881ff55');
      }
      beam(0, y, length, 6);
      box(0, y + 1, length, 1, rail);
      beam(0, y + 15, length, 8);
      for (let x = 8; x < length; x += 38) {
        box(x, y + 17, 12, 2, '#ffefab');
        glow(x + 6, y + 18, 23, '#ffac555e');
      }
    }
    for (let x = -6; x < w * .15; x += 9) {
      sprite(4, x, floor - 11 + random(7));
      box(x + 6, floor - 3, 1, 1, '#cf9a65');
    }
    for (let x = 10; x < w * .18; x += 44) {
      box(x - 2, floor - 14, 5, 17, '#101326');
      box(x - 4, floor - 15, 9, 8, '#373254');
      box(x - 3, floor - 14, 7, 4, '#ffdf91');
      box(x - 2, floor - 14, 5, 3, '#fffde0');
      glow(x, floor - 10, 28, '#ffa535b3');
    }
    for (let j = 0; j < 6; j++) {
      const x = 15 + Math.round(j * w * .077);
      const light = j % 2 === 0 ? '#fff0b0' : rail;
      box(x - 3, 25, 7, 6, '#040923');
      box(x - 5, 29, 11, 7, '#081232');
      box(x - 3, 32, 7, 5, light);
      glow(x, 36, 28, light + 'aa');
      const shaft = ctx.createLinearGradient(0, 37, 0, h * .53);
      shaft.addColorStop(0, light + '50');
      shaft.addColorStop(1, light + '00');
      for (let y = 37; y < h * .53; y++) box(x - 4 + (y - 37) * .15, y, 8 + (y - 37) * .35, 1, shaft);
    }
    ctx.restore();
  }

  // Rim-lit silhouettes along the edge of the apron.
  for (let row = 0; row < 2; row++) {
    for (let x = -9; x < w; x += 18 + random(10)) {
      const y = h - 30 - random(12) + row * 21 - Math.round(12 * Math.abs(x * 2 / w - 1));
      const rim = x < w / 2 ? '#4d79c7' : '#cf645e';
      const coat = ['#02091e', '#07091d', '#0e1031', '#0b112a'][random(2) + (row ? 0 : 2)];
      box(x - 5, y, 10, 17, coat);
      box(x - 8, y + 3, 16, 10, coat);
      const hair = random(2) ? '#11132d' : '#20122a';
      box(x - 6, y + 1, 12, 8, hair);
      for (let i = 0; i < 4; i++) {
        const offset = random(4);
        box(x - 6 + i * 3, y - offset, 4, 4 + offset, hair);
        box(x - 6 + i * 3, y - offset, 3, 1, rim);
      }
      box(x - 8, y + 3, 1, 6, rim);
      if (random(5) === 0) {
        box(x + 5, y + 2, 6, 6, hair);
        box(x + 10, y + 5, 4, 9, hair);
        box(x + 12, y + 4, 1, 5, rim);
      }
      box(x - 11, y + 16, 23, 36, coat);
      box(x - 14, y + 19, 29, 32, coat);
      box(x + 5, y + 16, 6, 1, rim);
      box(x - 7, y + 17, 13, 1, '#242442');
      box(x - 10, y + 19, 2, 7, '#1b2240');
      for (let dy = 0; dy < 5; dy++) box(x - 6 - dy, y + 16 + dy, 1, 1, rim);
      if (random(4) === 0) {
        for (let k = 0; k < 20; k++) {
          box(x - 12 - k / 3, y + 22 - k, 5, 1, coat);
          box(x - 12 - k / 3, y + 22 - k, 1, 1, rim);
        }
        box(x - 19, y - 3, 6, 8, '#241729');
        for (let finger = 0; finger < 3; finger++) box(x - 19 + finger * 2, y - 6, 1, 7, '#381e2d');
        box(x - 19, y - 6, 1, 8, rim);
      } else if (random(3) === 0) {
        const color = random(2) ? '#ffc95e' : rim;
        box(x + 12, y - 6, 4, 26, coat);
        box(x + 13, y - 19, 2, 14, color);
        glow(x + 14, y - 11, 14, color + '77');
      }
    }
  }
}

export const Stadium = memo(function Stadium({ cup }: { cup: boolean }) {
  const surface = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = surface.current!;
    const images = plates.map(src => {
      const image = new Image();
      image.src = src;
      return image;
    });
    let live = true;
    const draw = () => { if (live) paintStadium(canvas, images, cup); };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    void Promise.allSettled(images.map(img => img.decode())).then(draw);
    return () => { live = false; observer.disconnect(); };
  }, [cup]);
  return <canvas ref={surface} className="arena-stadium" aria-hidden="true" />;
});
