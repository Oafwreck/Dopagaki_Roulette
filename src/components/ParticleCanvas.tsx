import React, { useEffect, useRef } from 'react';
import type { DopagakiLevel } from '../types/roulette';

interface ParticleCanvasProps {
  burstKey: number;
  isSsr: boolean;
  level: DopagakiLevel;
  safeMode: boolean;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  life: number;
  maxLife: number;
}

const NORMAL_COLORS = ['#22D3EE', '#38BDF8', '#22C55E', '#E11D74', '#F4F7FF'];
const SSR_COLORS = ['#FFB800', '#FDE047', '#FF2E63', '#22D3EE', '#A855F7', '#22C55E'];

export const ParticleCanvas: React.FC<ParticleCanvasProps> = ({
  burstKey,
  isSsr,
  level,
  safeMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey === 0) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 560;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const count = safeMode ? 20 : level === 1 ? 30 : level === 2 ? 90 : 160;
    const palette = isSsr ? SSR_COLORS : NORMAL_COLORS;
    const originX = width / 2;
    const originY = height * 0.45;
    const speedScale = safeMode ? 0.5 : isSsr ? 1.2 : 1;

    const particles: ConfettiParticle[] = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = (2.2 + Math.random() * 7.8) * speedScale;
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (safeMode ? 1.5 : 3.5),
        size: 5 + Math.random() * 6,
        color: palette[Math.floor(Math.random() * palette.length)],
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.25,
        life: 0,
        maxLife: safeMode ? 85 : 95 + Math.random() * 55,
      };
    });

    let rafId = 0;
    const render = () => {
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      let alive = false;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) continue;
        alive = true;

        p.x += p.vx;
        p.y += p.vy;
        p.vy += safeMode ? 0.08 : 0.19;
        p.vx *= 0.99;
        p.rotation += p.vRot;

        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
      ctx.restore();

      if (alive) {
        rafId = window.requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [burstKey, isSsr, level, safeMode]);

  return <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true" />;
};
