import assert from 'node:assert/strict';
import test from 'node:test';
import { getStationPixelSurface } from '../../runtime/worldPixelSurface.ts';
import { R09_ENTRANCES, r09Viewport, r09Pan, r09EntranceTargets, r09InteractionLayout, r09PhaseStyle, r09CloudOffset } from './r09SceneModel.ts';

test('portrait overview frames the entire painting below the HUD on request', () => {
  for (const [w, h] of [[390,844],[320,568]]) for (const dpr of [1,2]) {
    const v = r09Viewport(w*dpr,h*dpr,dpr,'overview');
    assert.equal(v.mode, 'overview');
    assert.deepEqual(v.visibleSourceBounds, [0,0,512,288]);
    assert.ok(v.offsetX >= 0 && v.offsetX + 512 * v.zoom <= v.bufferWidth + .5);
    assert.ok(v.offsetY >= v.safeTop * dpr - .5 && v.offsetY + 288 * v.zoom <= v.bufferHeight - v.safeBottom * dpr + .5);
    const targets = r09EntranceTargets(v);
    if (w >= 390) assert.ok(targets.some(({ id }) => id === 'lab'));
    for (const [index, target] of targets.entries()) {
      assert.ok(targets.slice(index + 1).every((other) =>
        Math.abs(other.x - target.x) >= target.width || Math.abs(other.y - target.y) >= target.height));
    }
    assert.equal(v.canPanLeft || v.canPanRight, false);
  }
});
test('the default station covers every pixel center at wide and narrow sizes', () => {
  for (const [w, h] of [[1914,934],[1910,934],[1366,768],[390,844],[844,390],[320,568],[1024,768],[2560,1440]]) {
    for (const dpr of [1,2]) {
      const v = r09Viewport(w*dpr,h*dpr,dpr);
      assert.equal(v.mode, w < h ? 'detail' : 'overview');
      assert.ok(v.offsetX <= .5 && v.offsetX + 512 * v.zoom >= v.bufferWidth - .5);
      assert.ok(v.offsetY <= .5 && v.offsetY + 288 * v.zoom >= v.bufferHeight - .5);
    }
  }
});
test('the wide start keeps the dome, plaza and aerology in one proportionate frame', () => {
  for (const width of [1914,1910]) {
    const v = r09Viewport(width,934);
    assert.equal(v.zoom, width / 512);
    assert.ok(v.offsetY + 22 * v.zoom >= 82);
    const foregroundEdge = v.offsetY + 224 * v.zoom;
    assert.ok(Math.abs(foregroundEdge % 1 - .5) > .01);
    assert.ok(v.visibleSourceBounds[2] > 511.9);
    assert.equal(v.canPanLeft || v.canPanRight, false);
    const present = r09EntranceTargets(v).map(({ id }) => id);
    for (const id of ['radar', 'lab', 'codepost', 'archive']) assert.ok(present.includes(id));
  }
});
test('detail covers every supported buffer with a whole or half backing-pixel scale', () => {
  for (const [w, h] of [[1366,768],[390,844],[844,390],[320,568],[2560,1440]]) for (const dpr of [1,2]) {
    const v = r09Viewport(w*dpr,h*dpr,dpr,'detail');
    assert.ok(Number.isInteger(v.zoom * 2));
    const [x,y,vw,vh]=v.visibleSourceBounds;
    const visibleTop=y+v.safeTop*dpr/v.zoom;
    const visibleBottom=y+vh-v.safeBottom*dpr/v.zoom;
    assert.ok(x>=-.5 && x+vw<=512.5 && visibleTop>=-.5 && visibleBottom<=288.5);
  }
});
test('all six real entrances remain reachable through the panorama at every viewport', () => {
  for (const quay of [false,true]) for (const [w,h] of [[1366,768],[390,844],[844,390],[320,568]]) for (const dpr of [1,2]) {
    const seen=new Set<string>(); let v=r09Viewport(w*dpr,h*dpr,dpr,'detail',undefined,quay);
    for(let i=0;i<10 && v.canPanLeft;i++)v=r09Pan(v,'left',quay);
    for(let i=0;i<16;i++) {
      for(const box of r09EntranceTargets(v,quay)) {
        seen.add(box.id); assert.ok(box.width>=44 && box.height>=44);
        assert.ok(box.x>=0 && box.y>=0 && box.x+box.width<=w && box.y+box.height<=h);
      }
      if(!v.canPanRight)break; v=r09Pan(v,'right',quay);
    }
    assert.deepEqual([...seen].sort(),R09_ENTRANCES.map(x=>x.id).sort(),`${w}x${h} DPR${dpr}`);
  }
});
test('panning is bounded, deterministic and does not alter authored entrances', () => {
  const initial=r09Viewport(780,1688,2,'detail'); let v=initial;
  for(let i=0;i<100;i++)v=r09Pan(v,'right');
  assert.equal(v.canPanRight,false); assert.deepEqual(v,r09Pan(v,'right'));
  assert.deepEqual(initial,r09Viewport(780,1688,2,'detail'));
  assert.equal(R09_ENTRANCES.find(x=>x.id==='archive')?.x,317);
});
test('local light hierarchy and clouds retain still pose and wrap outside the scene', () => {
  assert.ok(r09PhaseStyle('night',false).lights>r09PhaseStyle('day',false).lights);
  assert.equal(r09PhaseStyle('night',true).stars,0);
  assert.equal(r09CloudOffset(16000,354,31,true),0);
  assert.equal(r09CloudOffset(0,354,31,false),0);
  let lastX=354;
  for(let ms=0;ms<1_200_000;ms+=1000) {
    const x=354+r09CloudOffset(ms,354,31,false);
    assert.ok(Number.isInteger(x) && x>=-31 && x<512);
    if(x<lastX)assert.ok(lastX>=511 && x+31<=1, 'wrap is outside visible sky');
    lastX=x;
  }
});

test('signs share door focus and never steal taps from an adjacent entrance or the dock', () => {
  for (const [width, height] of [[1366,768],[844,390],[1440,1000],[390,844],[320,568],[568,320],[640,360],[1920,1080]]) {
    for (const dpr of [1, 1.25, 1.5, 2]) for (const mode of ['overview', 'detail'] as const) {
      let v = r09Viewport(width * dpr, height * dpr, dpr, mode, 0);
      for (let step = 0; step < 16; step++) {
        const layout = r09InteractionLayout(v);
        assert.equal(new Set(layout.map(t => t.id)).size, layout.length, 'one keyboard stop per building');
        const boxes = layout.filter(t => !t.signOnly).map(({ x, y, width, height }) => ({ x, y, width, height }));
        const panelLeft = width - (v.canPanLeft || v.canPanRight ? 176 : 76);
        const panelBottom = height <= 600 ? 118 : 128;
        assert.ok(boxes.every(b => b.y >= panelBottom || b.x + b.width <= panelLeft), 'doors clear camera controls');
        boxes.push({ x: panelLeft, y: 0, width: width - panelLeft, height: panelBottom });
        for (const t of layout) {
          if (!t.sign) { assert.ok(!t.signOnly); continue; }
          const left = t.x + t.sign.x - t.sign.width / 2, top = t.y + t.sign.y - 22;
          assert.ok(t.sign.width >= 44 && left >= 0 && left + t.sign.width <= width);
          assert.ok(top >= v.safeTop && top + 44 <= height - v.safeBottom);
          assert.ok(boxes.every(b => b.x >= left + t.sign!.width || b.x + b.width <= left ||
            b.y >= top + 44 || b.y + b.height <= top), `${t.id} at ${width} × ${height}, DPR ${dpr}`);
          boxes.push({ x: left, y: top, width: t.sign.width, height: 44 });
        }
        if (!v.canPanRight) break;
        v = r09Pan(v, 'right');
      }
    }
  }
});

test('desktop and short landscape offer all six labeled facades, even above a cropped doorway', () => {
  for (const [width, height] of [[1366,768],[844,390],[1920,1080]]) {
    const layout = r09InteractionLayout(r09Viewport(width, height));
    assert.equal(layout.length, R09_ENTRANCES.length);
    assert.ok(layout.every(t => t.sign && !t.sign.compact));
    assert.equal(Boolean(layout.find(t => t.id === 'archive')?.signOnly), width === 844);
  }
});

test('desktop overview and details preserve all entrances at fractional desktop scale', () => {
  for (const [w, h] of [[1366,768],[1536,864],[1920,1080],[2560,1440]]) {
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const { width, height, ratio } = getStationPixelSurface(w, h, dpr);
      const view = r09Viewport(width, height, ratio);
      const ids = R09_ENTRANCES.map(entry => entry.id).sort();
      assert.equal(view.mode, 'overview');
      assert.deepEqual(r09EntranceTargets(view).map(target => target.id).sort(), ids);
      assert.ok(r09InteractionLayout(view).every(target => target.sign && !target.sign.compact));
      assert.ok(view.visibleSourceBounds[2] >= .9 * 512 && view.visibleSourceBounds[3] >= .9 * 288);
      if (dpr === 1 && [1366,1536,2560].includes(w)) {
        assert.deepEqual([width, height, view.zoom], [1024,576,2]);
        assert.equal(width / ratio, w);
        assert.ok(Math.abs(height / ratio - h) <= .5);
        assert.deepEqual(view.visibleSourceBounds, [0,0,512,288]);
      } else {
        assert.ok(Number.isInteger(dpr / ratio), 'Do not resample CSS pixels by a fractional OS scale');
      }
      const seen = new Set<string>();
      const close = getStationPixelSurface(w, h, dpr, true);
      let detail = r09Viewport(close.width, close.height, close.ratio, 'detail', 0);
      for (let i = 0; i < 10; i++) {
        for (const target of r09EntranceTargets(detail)) seen.add(target.id);
        if (!detail.canPanRight) break;
        detail = r09Pan(detail, 'right');
      }
      assert.deepEqual([...seen].sort(), ids, w + ' detail at DPR ' + dpr);
    }
  }
});

test('native pitches for desktop output use whole physical pixels with no viewport stretching', () => {
  assert.deepEqual(getStationPixelSurface(1920, 1080, 1), { width: 960, height: 540, ratio: .5 });
  for (const [w,h,dpr,step,mode] of [
    [1366,768,1,2,'detail'], [1920,1080,1,2,'overview'], [2560,1440,1,3,'detail'],
    [1536,864,1.25,2,'overview'], [1920,1080,1.5,3,'overview'], [2560,1440,1.5,4,'overview'],
    [1920,1080,1,3,'detail'], [1536,864,1.25,3,'detail'], [1920,1080,1.5,4,'detail'], [2560,1440,1.5,6,'detail'],
  ] as const) {
    const { width, height, ratio } = getStationPixelSurface(w,h,dpr, mode === 'detail');
    const v = r09Viewport(width, height, ratio, mode);
    assert.equal(width / ratio, w);
    assert.equal(height / ratio, h);
    assert.equal(v.zoom / 2 * dpr / ratio, step);
    assert.ok(Number.isInteger(v.offsetX) && Number.isInteger(v.offsetY));
    assert.equal(v.zoom % 2, 0);
  }
});

test('the archive pair and their contact shadows clear the console in desktop close-ups', () => {
  for (const [w, h, dpr] of [[1366,768,1], [1920,1080,1], [2560,1440,1], [1536,864,1.25], [1920,1080,1.5]]) {
    const { width, height, ratio } = getStationPixelSurface(w, h, dpr, true);
    const view = r09Viewport(width, height, ratio, 'detail');
    const footY = (view.offsetY + 222 * view.zoom) / ratio;
    assert.ok(footY <= h - view.safeBottom - 8, w + ' at DPR ' + dpr);
  }
});

test('quay keeps all six labels above the dock without reducing them to markers', () => {
  for (const [w,h] of [[844,390],[1024,560],[1280,720],[1366,768],[1672,941],[1920,1080]]) {
    for (const dpr of [1,2]) {
      const v = r09Viewport(w*dpr,h*dpr,dpr,'overview',undefined,true);
      const layout = r09InteractionLayout(v,true);
      assert.equal(layout.filter(t => t.sign && !t.sign.compact).length, 6, w+' at '+dpr);
    }
  }
});
