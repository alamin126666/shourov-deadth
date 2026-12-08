import React, { useEffect, useRef } from 'react';

interface FlameParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 'flame' | 'ember';
  hueShift: number;
}

function spawnPerimeterParticle(w: number, h: number): FlameParticle {
  // Perimeter padding offset: panel sits inside canvas with ~12% margin on each side
  const padX = w * 0.11;
  const padY = h * 0.14;
  const innerW = w - padX * 2;
  const innerH = h - padY * 2;

  const sideRoll = Math.random();
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (sideRoll < 0.3) {
    // Left side (scythe & reaper flames)
    x = padX + (Math.random() - 0.3) * innerW * 0.12;
    y = padY + Math.random() * innerH;
    vx = -0.25 - Math.random() * 0.55;
    vy = -0.8 - Math.random() * 1.3;
  } else if (sideRoll < 0.58) {
    // Bottom edge (chains & lower crest flames)
    x = padX + Math.random() * innerW;
    y = padY + innerH - (Math.random() - 0.35) * innerH * 0.14;
    vx = (Math.random() - 0.5) * 0.65;
    vy = -0.9 - Math.random() * 1.4;
  } else if (sideRoll < 0.82) {
    // Right side (crystals & chains)
    x = padX + innerW - (Math.random() - 0.3) * innerW * 0.12;
    y = padY + Math.random() * innerH;
    vx = 0.25 + Math.random() * 0.55;
    vy = -0.85 - Math.random() * 1.3;
  } else {
    // Top edge (crown, wings & top scythe arc)
    x = padX + Math.random() * innerW;
    y = padY + (Math.random() - 0.35) * innerH * 0.12;
    vx = (Math.random() - 0.5) * 0.6;
    vy = -1.0 - Math.random() * 1.5;
  }

  const isEmber = Math.random() < 0.28;
  return {
    x,
    y,
    vx,
    vy: isEmber ? vy * 1.25 : vy,
    size: isEmber ? 1.3 + Math.random() * 2.2 : 10 + Math.random() * 16,
    life: 0,
    maxLife: isEmber ? 32 + Math.random() * 28 : 26 + Math.random() * 22,
    kind: isEmber ? 'ember' : 'flame',
    hueShift: Math.random(),
  };
}

/**
 * Live electric-blue flame perimeter. Renders on a device-pixel-ratio aware
 * canvas with a pre-baked glow sprite, so it stays razor-sharp on HD screens
 * while using a single drawImage per flame (smooth 60fps, no gradient churn).
 */
export const AnimatedBlueFlames: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Pre-render the flame glow once — far cheaper than allocating a radial
    // gradient for every particle on every frame.
    const SPRITE_SIZE = 128;
    const sprite = document.createElement('canvas');
    sprite.width = SPRITE_SIZE;
    sprite.height = SPRITE_SIZE;
    const spriteCtx = sprite.getContext('2d');
    if (!spriteCtx) return;

    const glow = spriteCtx.createRadialGradient(
      SPRITE_SIZE / 2,
      SPRITE_SIZE / 2,
      0,
      SPRITE_SIZE / 2,
      SPRITE_SIZE / 2,
      SPRITE_SIZE / 2
    );
    glow.addColorStop(0, 'rgba(224, 242, 254, 0.95)');
    glow.addColorStop(0.3, 'rgba(125, 211, 252, 0.62)');
    glow.addColorStop(0.62, 'rgba(37, 99, 235, 0.3)');
    glow.addColorStop(1, 'rgba(30, 58, 138, 0)');
    spriteCtx.fillStyle = glow;
    spriteCtx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);

    let width = 0;
    let height = 0;
    let particles: FlameParticle[] = [];

    const targetCount = () => {
      const base = Math.round((width * height) / 1300);
      return Math.max(active ? 46 : 20, Math.min(active ? 98 : 40, base));
    };

    const seedParticles = () => {
      particles = [];
      const count = targetCount();
      for (let i = 0; i < count; i++) {
        const p = spawnPerimeterParticle(width, height);
        p.life = Math.random() * p.maxLife;
        particles.push(p);
      }
    };

    const resize = () => {
      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      if (cssW === width && cssH === height) return;
      width = cssW;
      height = cssH;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seedParticles();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 1;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      const want = targetCount();
      while (particles.length < want) {
        particles.push(spawnPerimeterParticle(width, height));
      }
      if (particles.length > want) {
        particles.length = want;
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles[i] = spawnPerimeterParticle(width, height);
          continue;
        }

        const progress = p.life / p.maxLife;
        const alpha =
          progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.2) / 0.8);

        // Organic flame curl
        p.x += p.vx + Math.sin(tick * 0.12 + p.hueShift * 10) * 0.4;
        p.y += p.vy;

        if (p.kind === 'ember') {
          ctx.globalAlpha = alpha * 0.95;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - progress * 0.4), 0, Math.PI * 2);
          ctx.fillStyle = '#bae6fd';
          ctx.fill();
        } else {
          const radius = p.size * (1 - progress * 0.52);
          const drawW = radius * 2.1;
          const drawH = radius * 3.0;
          ctx.globalAlpha = alpha * 0.6;
          ctx.drawImage(sprite, p.x - drawW / 2, p.y - drawH / 2, drawW, drawH);
        }

        if (p.x < -70 || p.x > width + 70 || p.y < -90 || p.y > height + 70) {
          particles[i] = spawnPerimeterParticle(width, height);
        }
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [active]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute -inset-[13%] h-[126%] w-[126%]"
    />
  );
};
