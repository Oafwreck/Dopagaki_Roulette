import React, { useEffect, useRef } from 'react';
import type {
  ChargeRank,
  GachaPhase,
  OrbTier,
  RouletteItem,
} from '../types/roulette';

interface GachaPortalProps {
  activeItems: RouletteItem[];
  phase: GachaPhase;
  chargeLevel: number;
  chargeRank: ChargeRank;
  currentOrb: OrbTier | null;
  fakeItem: RouletteItem | null;
  senbareGlow: boolean;
  feverActive: boolean;
  safeMode: boolean;
  excludedCount: number;
  onRestoreExcluded: () => void;
}

const LED_COUNT = 24;

const CHARGE_RGB: Record<ChargeRank, string> = {
  blue: '#22D3EE',
  green: '#22C55E',
  red: '#FF2E63',
  gold: '#FFB800',
  rainbow: '#FDE047',
};

const ORB_COLORS: Record<OrbTier, { core: string; mid: string; glow: string; label: string }> = {
  blue: {
    core: '#E0F2FE',
    mid: '#0EA5E9',
    glow: 'rgba(34, 211, 238, 0.78)',
    label: 'BLUE ORB',
  },
  gold: {
    core: '#FEF9C3',
    mid: '#F59E0B',
    glow: 'rgba(255, 184, 0, 0.85)',
    label: 'GOLD ORB // 激アツ',
  },
  rainbow: {
    core: '#FFFFFF',
    mid: '#FF2E63',
    glow: 'rgba(255, 184, 0, 0.95)',
    label: 'RAINBOW ORB // SSR確定!!',
  },
};

function getLedClass(
  index: number,
  tick: number,
  phase: GachaPhase,
  chargeRank: ChargeRank,
  currentOrb: OrbTier | null,
  senbareGlow: boolean,
  feverActive: boolean,
  safeMode: boolean
): string {
  if (senbareGlow || phase === 'REVIVAL') {
    return index % 2 === 0 ? 'lit-red' : 'lit-gold';
  }
  if (phase === 'ORB_PROMOTING' || currentOrb === 'rainbow') {
    const cycle = ['lit-red', 'lit-gold', 'lit-green', 'lit-blue', 'lit-violet'];
    return cycle[(index + (safeMode ? 0 : tick)) % cycle.length];
  }
  if (phase === 'CHARGING') {
    if (safeMode) return `lit-${chargeRank === 'rainbow' ? 'gold' : chargeRank}`;
    if ((index + tick) % 2 !== 0) return '';
    if (chargeRank === 'rainbow') {
      const cycle = ['lit-red', 'lit-gold', 'lit-green', 'lit-blue', 'lit-violet'];
      return cycle[(index + tick) % cycle.length];
    }
    return `lit-${chargeRank}`;
  }
  if (phase === 'SUMMONING' || phase === 'ORB_IMPACT') {
    if (safeMode) return currentOrb === 'gold' ? 'lit-gold' : 'lit-blue';
    const lit = (index - tick + LED_COUNT * 100) % 3 === 0;
    if (!lit) return '';
    return currentOrb === 'gold' || feverActive ? 'lit-gold' : 'lit-blue';
  }
  if (feverActive) {
    if (safeMode) return index % 2 === 0 ? 'lit-gold' : '';
    const cycle = ['lit-gold', 'lit-red', 'lit-blue'];
    return cycle[(index + tick) % cycle.length];
  }
  return index % 3 === 0 ? 'lit-blue' : '';
}

export const GachaPortal: React.FC<GachaPortalProps> = ({
  activeItems,
  phase,
  chargeLevel,
  chargeRank,
  currentOrb,
  fakeItem,
  senbareGlow,
  feverActive,
  safeMode,
  excludedCount,
  onRestoreExcluded,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ledTick, setLedTick] = React.useState(0);

  const ssrItems = activeItems.filter((item) => item.isSsr);
  const pickupText =
    ssrItems.length > 0
      ? ssrItems
          .slice(0, 2)
          .map((i) => `★ ${i.label}`)
          .join(' / ') + (ssrItems.length > 2 ? ` 他${ssrItems.length - 2}種` : '')
      : `全 ${activeItems.length} 項目から均等・重み抽選`;

  useEffect(() => {
    if (safeMode) return undefined;
    const active =
      phase === 'CHARGING' ||
      phase === 'SUMMONING' ||
      phase === 'ORB_IMPACT' ||
      phase === 'ORB_PROMOTING' ||
      phase === 'REVIVAL' ||
      feverActive;
    if (!active) return undefined;

    const ms = phase === 'CHARGING' || phase === 'SUMMONING' ? 90 : 140;
    const timer = window.setInterval(() => {
      setLedTick((t) => (t + 1) % LED_COUNT);
    }, ms);
    return () => window.clearInterval(timer);
  }, [phase, feverActive, safeMode]);

  // 60fps Cyber Summon Portal Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    let rot1 = 0;
    let rot2 = 0;
    let pulse = 0;

    const sparks = Array.from({ length: 28 }, (_, i) => ({
      angle: (i / 28) * Math.PI * 2,
      dist: 0.28 + (i % 7) * 0.1,
      speed: 0.008 + (i % 5) * 0.0035,
      size: 1.8 + (i % 3) * 1.1,
    }));

    const drawFrame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvas.clientWidth || 420;
      const px = Math.round(size * dpr);
      if (canvas.width !== px || canvas.height !== px) {
        canvas.width = px;
        canvas.height = px;
      }

      const cx = size / 2;
      const cy = size / 2;
      const r = size / 2 - 6;

      const speedMult = safeMode
        ? 0.25
        : phase === 'CHARGING'
        ? 2.2 + chargeLevel * 0.055
        : phase === 'SUMMONING' || phase === 'ORB_PROMOTING' || phase === 'REVIVAL'
        ? 4.6
        : phase === 'ORB_IMPACT'
        ? 2.4
        : feverActive
        ? 1.5
        : 0.7;

      rot1 += 0.008 * speedMult;
      rot2 -= 0.013 * speedMult;
      pulse += 0.05 * (safeMode ? 0.35 : 1);

      const accent = senbareGlow
        ? '#FF2E63'
        : phase === 'ORB_PROMOTING' || currentOrb === 'rainbow'
        ? `hsl(${(pulse * 48) % 360}, 95%, 60%)`
        : phase === 'CHARGING'
        ? chargeRank === 'rainbow'
          ? `hsl(${(pulse * 64) % 360}, 95%, 62%)`
          : CHARGE_RGB[chargeRank]
        : currentOrb === 'gold' || feverActive
        ? '#FFB800'
        : '#22D3EE';

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      // Deep radial space backdrop
      const bgGrad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
      bgGrad.addColorStop(0, 'rgba(34, 211, 238, 0.16)');
      bgGrad.addColorStop(0.45, '#0B0F1F');
      bgGrad.addColorStop(1, '#06070D');
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = bgGrad;
      ctx.fill();

      // Concentric cyber circuit rings
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot1);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 2;
      ctx.setLineDash([18, 10, 4, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
      ctx.stroke();

      // Outer geometric ticks
      ctx.setLineDash([]);
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72);
        ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      ctx.restore();

      // Counter-rotating inner octagon / hex portal
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot2);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const px0 = Math.cos(a) * r * 0.6;
        const py0 = Math.sin(a) * r * 0.6;
        if (i === 0) ctx.moveTo(px0, py0);
        else ctx.lineTo(px0, py0);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([8, 8]);
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Vertical summon beam during SUMMONING / ORB_IMPACT / ORB_PROMOTING
      if (phase === 'SUMMONING' || phase === 'ORB_IMPACT' || phase === 'ORB_PROMOTING') {
        const beamW = phase === 'ORB_PROMOTING' ? r * 0.62 : r * 0.34;
        const beamGrad = ctx.createLinearGradient(cx - beamW, 0, cx + beamW, 0);
        beamGrad.addColorStop(0, 'transparent');
        beamGrad.addColorStop(0.5, accent);
        beamGrad.addColorStop(1, 'transparent');
        ctx.save();
        ctx.globalAlpha = phase === 'ORB_PROMOTING' ? 0.52 : 0.34;
        ctx.fillStyle = beamGrad;
        ctx.fillRect(cx - beamW, 0, beamW * 2, size);
        ctx.restore();
      }

      // Converging / orbiting energy particles
      if (!safeMode) {
        ctx.save();
        sparks.forEach((sp) => {
          if (phase === 'CHARGING' || phase === 'SUMMONING') {
            sp.dist -= sp.speed * 1.9;
            if (sp.dist < 0.08) sp.dist = 0.92;
          } else {
            sp.angle += sp.speed;
          }
          const sx = cx + Math.cos(sp.angle) * r * sp.dist;
          const sy = cy + Math.sin(sp.angle) * r * sp.dist;
          ctx.beginPath();
          ctx.arc(sx, sy, sp.size, 0, Math.PI * 2);
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.72;
          ctx.fill();
        });
        ctx.restore();
      }

      // Lightning crack rays on ORB_PROMOTING or REVIVAL
      if ((phase === 'ORB_PROMOTING' || phase === 'REVIVAL') && !safeMode) {
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = 0.85;
        for (let b = 0; b < 6; b += 1) {
          const baseA = (b / 6) * Math.PI * 2 + pulse * 0.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let seg = 1; seg <= 4; seg += 1) {
            const d = (r * 0.88 * seg) / 4;
            const jitter = ((b * 17 + seg * 31) % 2 === 0 ? 1 : -1) * 14;
            ctx.lineTo(
              cx + Math.cos(baseA) * d + Math.sin(baseA) * jitter,
              cy + Math.sin(baseA) * d - Math.cos(baseA) * jitter
            );
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Center core glow when idle/charging
      if (!currentOrb && phase !== 'FAKE_REVEAL') {
        const coreR = r * (0.16 + Math.sin(pulse) * 0.015 + (phase === 'CHARGING' ? chargeLevel * 0.0014 : 0));
        const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR * 1.9);
        coreGrad.addColorStop(0, '#FFFFFF');
        coreGrad.addColorStop(0.35, accent);
        coreGrad.addColorStop(1, 'transparent');
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 1.9, 0, Math.PI * 2);
        ctx.fillStyle = coreGrad;
        ctx.fill();
      }

      ctx.restore();

      if (!safeMode) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [phase, chargeLevel, chargeRank, currentOrb, senbareGlow, feverActive, safeMode]);

  const bezelClass =
    senbareGlow || phase === 'REVIVAL'
      ? 'bezel-ring hot-glow'
      : currentOrb === 'rainbow' || phase === 'ORB_PROMOTING'
      ? 'bezel-ring rainbow-glow'
      : feverActive || currentOrb === 'gold'
      ? 'bezel-ring gold-glow'
      : 'bezel-ring';

  const orbMeta = currentOrb ? ORB_COLORS[currentOrb] : null;

  return (
    <div className="portal-wrap">
      <div className="pickup-strip" aria-label="ピックアップ情報">
        <span className="pickup-badge">{ssrItems.length > 0 ? 'PICKUP SSR' : 'GACHA POOL'}</span>
        <span className="pickup-text">{pickupText}</span>
      </div>

      <div className={`wheel-stage ${phase === 'ORB_PROMOTING' ? 'heartbeat-zoom' : ''}`}>
        <div className={bezelClass}>
          <div className="led-layer" aria-hidden="true">
            {Array.from({ length: LED_COUNT }, (_, i) => {
              const rad = (i / LED_COUNT) * Math.PI * 2 - Math.PI / 2;
              const left = `${50 + Math.cos(rad) * 48.3}%`;
              const top = `${50 + Math.sin(rad) * 48.3}%`;
              const litClass = getLedClass(
                i,
                ledTick,
                phase,
                chargeRank,
                currentOrb,
                senbareGlow,
                feverActive,
                safeMode
              );
              return <div key={i} className={`led-dot ${litClass}`} style={{ left, top }} />;
            })}
          </div>

          <canvas ref={canvasRef} className="wheel-canvas" aria-label="サイバー召喚ポータル" />

          {/* Idle / Charging status center label */}
          {phase === 'IDLE' && activeItems.length >= 2 && (
            <div className="portal-center-badge" aria-hidden="true">
              <span className="portal-core-title">GATE READY</span>
              <span className="portal-core-sub">単発 or 10連で召喚</span>
            </div>
          )}

          {phase === 'CHARGING' && (
            <div className={`portal-center-badge charging rank-${chargeRank}`}>
              <span className="portal-core-title">ENERGY {chargeLevel}%</span>
              <span className="portal-core-sub">離して召喚発動!!</span>
            </div>
          )}

          {/* Dropped Energy Orb */}
          {currentOrb &&
            orbMeta &&
            (phase === 'ORB_IMPACT' || phase === 'ORB_PROMOTING') && (
              <div
                className={`summon-orb orb-${currentOrb} ${
                  phase === 'ORB_PROMOTING' ? 'promoting' : 'impact'
                }`}
                style={{ boxShadow: `0 0 46px ${orbMeta.glow}` }}
                role="status"
                aria-live="polite"
              >
                <div className="summon-orb-ring" />
                <span className="summon-orb-text">
                  {phase === 'ORB_PROMOTING' ? '昇格!!' : currentOrb === 'rainbow' ? 'SSR' : currentOrb === 'gold' ? 'SR+' : 'N'}
                </span>
                <span className="summon-orb-sub">{orbMeta.label}</span>
              </div>
            )}

          {/* Fake NORMAL reveal right before Revival shatter */}
          {(phase === 'FAKE_REVEAL' || phase === 'REVIVAL') && fakeItem && (
            <div
              className={`fake-reveal-card ${phase === 'REVIVAL' ? 'shattering' : ''}`}
              role="status"
              aria-live="polite"
            >
              <span className="fake-card-tag">NORMAL</span>
              <span className="fake-card-name">{fakeItem.label}</span>
              {phase === 'REVIVAL' && <span className="fake-card-crack">REWRITING!!</span>}
            </div>
          )}

          {activeItems.length < 2 && (
            <div className="wheel-empty-overlay">
              <div className="wheel-empty-title">有効な項目が2件以上必要です</div>
              <div className="wheel-empty-desc">
                右パネルから項目を追加するか、除外した項目を戻してください。
              </div>
              {excludedCount > 0 && (
                <button type="button" className="primary-sm" onClick={onRestoreExcluded}>
                  除外項目（{excludedCount}件）をすべて戻す
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
