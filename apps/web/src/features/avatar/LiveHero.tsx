import { useLayoutEffect, useRef, useState } from 'react';
import type { AvatarProfile } from '../../api';
import { paintHero, typingFrame, type HeroPose, type Sheets } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';
import { loadHero } from './heroArt';

interface Props {
  avatar: AvatarProfile;
  direction?: 'left' | 'right' | 'up' | 'down';
  pose?: HeroPose;
  className?: string;
  seated?: boolean;
  portrait?: boolean;
  fitting?: boolean;
  phase?: number;
  still?: boolean;
}

export function LiveHero({ avatar, direction = 'down', pose = 'idle', className, seated = false, portrait, fitting, phase = 0, still }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(avatar);
  const [failure, setFailure] = useState(false);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;
    let active = true;
    let timer: number | undefined;
    let sheets: Sheets | undefined;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const start = performance.now();
    const animated = !portrait && !still;
    canvas.dataset.artReady = 'false';
    const frame = ctx.createImageData(224, seated ? 192 : 288);
    let previous = -1;
    const draw = () => {
      window.clearTimeout(timer);
      if (!sheets || !active) return;
      const { lowPower, reducedMotion } = document.documentElement.dataset;
      const run = animated && reducedMotion !== 'true' && lowPower !== 'true' && !motion.matches && !document.hidden;
      const tick = run ? Math.floor((performance.now() - start) / 125) + phase : 0;
      const state = pose === 'walk' ? tick : Number(tick%33 >= 12 && tick%33 < 25) + 2*Number(tick%41 === 22 || tick%67 === 52)
        + (seated ? (pose === 'idle' ? 4*typingFrame(tick) : 0)
          : 4*Number(tick%61 >= 6 && tick%61 < 12) + 8*Number(tick%36 === 19));
      if (state !== previous) {
        previous = state;
        frame.data.set(paintHero(sheets, avatar, direction, pose, tick, seated));
        ctx.putImageData(frame, portrait ? -56 : 0, portrait ? -1 : 0);
        canvas.dataset.artReady = 'true';
        canvas.dataset.avatarFrame = String(tick);
      }
      if (run) timer = window.setTimeout(draw, 125);
    };
    const observer = animated ? new MutationObserver(draw) : null;
    if (observer) {
      observer.observe(document.documentElement, { attributeFilter: ['data-low-power','data-reduced-motion'] });
      motion.addEventListener('change', draw);
      document.addEventListener('visibilitychange', draw);
    }
    loadHero(avatar, direction, seated, pose, animated).then(value => {
      if (!active) return;
      sheets = value;
      draw();
      setFailure(false);
    }).catch(() => {
      if (!active) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      setFailure(true);
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      observer?.disconnect();
      motion.removeEventListener('change', draw);
      document.removeEventListener('visibilitychange', draw);
    };
  }, [key, direction, pose, seated, portrait, phase, still]);

  return <><canvas ref={ref} className={className} width={portrait ? 112 : 224} height={portrait ? 112 : seated ? 192 : 288}
    role={fitting ? 'img' : undefined} aria-hidden={!fitting} aria-label={fitting ? 'Примерка одежды' : undefined}
    data-avatar-direction={fitting ? direction : undefined} data-avatar-key={portrait ? undefined : key} data-pose={pose}
    data-avatar-renderer={fitting ? 'editor-static' : undefined}
    style={{ imageRendering: 'pixelated', ...(fitting ? { width: 224, height: 288, left: 'calc(50% - 112px)',
      top: 'calc(var(--fitting-rug-y) - 280px)', transformOrigin: '112px 280px' } : {}) }} />
    {failure && fitting && <span role="status">Не удалось загрузить рисунок. Повторите примерку.</span>}</>;
}
