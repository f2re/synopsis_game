import { useLayoutEffect, useRef } from 'react';
import type { AvatarProfile } from '../../api';
import { paintHero, type HeroPose } from '../../../../../assets/source/characters/hero-r15/paintHero.mjs';

interface Props {
  avatar: AvatarProfile;
  direction?: 'left' | 'right' | 'up' | 'down';
  pose?: HeroPose;
  className?: string;
  seated?: boolean;
  portrait?: boolean;
  fitting?: boolean;
}

export function LiveHero({ avatar, direction = 'down', pose = 'idle', className, seated, portrait, fitting }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(avatar);
  useLayoutEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    const start = performance.now();
    const draw = () => {
      window.clearTimeout(timer);
      const { lowPower, reducedMotion } = document.documentElement.dataset;
      const animate = !portrait && !fitting && reducedMotion !== "true" && lowPower !== "true" && !motion.matches && !document.hidden;
      const tick = animate ? Math.floor((performance.now() - start) / 125) : 0;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.save();
      if (portrait) ctx.translate(-28, -2);
      if (direction === 'left') { ctx.translate(112, 0); ctx.scale(-1, 1); }
      paintHero(ctx, avatar, direction, pose, tick, Boolean(seated));
      ctx.restore();
      if (animate) timer = window.setTimeout(draw, 125);
    };
    draw();
    if (portrait || fitting) return;
    const observer = new MutationObserver(draw);
    observer.observe(document.documentElement, { attributeFilter: ["data-low-power","data-reduced-motion"] });
    motion.addEventListener('change', draw);
    document.addEventListener('visibilitychange', draw);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      motion.removeEventListener('change', draw);
      document.removeEventListener('visibilitychange', draw);
    };
  }, [key, direction, pose, seated, portrait]);

  return <canvas ref={ref} className={className} width={portrait ? 56 : 112} height={portrait ? 56 : seated ? 96 : 144}
    role={fitting ? 'img' : undefined} aria-hidden={!fitting} aria-label={fitting ? 'Примерка одежды' : undefined}
    data-avatar-direction={fitting ? direction : undefined} data-avatar-key={portrait ? undefined : key} data-pose={pose}
    data-avatar-renderer={fitting ? 'editor-static' : undefined} data-avatar-frame={fitting ? '0' : undefined}
    style={{ imageRendering: 'pixelated', ...(fitting ? { width: 224, height: 288, left: 'calc(50% - 112px)',
      top: 'calc(var(--fitting-rug-y) - 280px)', transformOrigin: '112px 280px' } : {}) }} />;
}
