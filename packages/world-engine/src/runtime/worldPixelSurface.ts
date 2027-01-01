export function getWorldPixelSurface(width: number, height: number, deviceRatio: number) {
  // Keep HiDPI where the backing store fits the pixel budget. At integer
  // device ratios a 1× backing still scales to an even physical pixel grid.
  const deviceScale = Math.min(2, Math.max(1, deviceRatio || 1));
  const ratio = width * height * deviceScale ** 2 <= 2_000_000 ? deviceScale : 1;
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)), ratio };
}

export function snapWorldPixelZoom(available: number): number {
  return available >= 1 ? Math.floor(available) : 1 / Math.ceil(1 / available);
}

/**
 * A fractional OS scale needs a physical-pixel backing store. Falling back to
 * one CSS pixel at 125% would re-sample each texel a second time in the browser.
 * Over budget, give each backing pixel an integer block of display pixels;
 * for example 1920×1080 CSS at 150% fits into 960×540 with 3× display blocks.
 */
export function getStationPixelSurface(width: number, height: number, deviceRatio: number, detail = false) {
  if (width < 1000 || height < 600 || !(deviceRatio >= 1 && deviceRatio < 2)) {
    return getWorldPixelSurface(width, height, deviceRatio);
  }
  const physicalWidth = width * deviceRatio;
  const physicalHeight = height * deviceRatio;
  const minBlock = Math.ceil(Math.sqrt(physicalWidth * physicalHeight / 2_000_000));
  const preferred = Math.ceil(Math.max(physicalWidth / 1024, physicalHeight / 576));
  const canUseNative = physicalWidth >= preferred * 1024 * .9 && physicalHeight >= preferred * 576 * .9
    && physicalWidth % preferred === 0 && physicalHeight % preferred === 0;
  // A 16:9 overview such as 1366×768 already needs a fractional fit. Keep
  // the *composite* at native art pitch so boots, props and paving are sampled
  // together, once, by the pixelated canvas. Allow half a CSS pixel of aspect
  // rounding. Leave integral fits, OS scaling and the detail camera intact.
  if (!detail && deviceRatio === 1 && !canUseNative && width >= 1024 && Math.abs(height - width * 9 / 16) <= .5) {
    return { width: 1024, height: 576, ratio: 1024 / width };
  }
  if (deviceRatio === 1 && !canUseNative) return getWorldPixelSurface(width, height, deviceRatio);
  // At 1920×1080 the overview is lossless at 960×540. A 3× close-up needs
  // the full framebuffer: 1.5 backing pixels doubled by CSS would alternate
  // between 2 and 4 physical pixels. Keep detail bounded to one Full HD frame.
  const detailBlock = Math.ceil(Math.sqrt(physicalWidth * physicalHeight / (1920 * 1080)));
  const block = canUseNative ? (detail ? detailBlock : preferred) : minBlock;
  const ratio = deviceRatio / block;
  return { width: Math.round(width * ratio), height: Math.round(height * ratio), ratio };
}
