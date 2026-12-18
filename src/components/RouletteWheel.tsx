import React, { useEffect, useRef } from 'react';
import type { ChargeRank, SpinPhase, WheelSegment } from '../types/roulette';

interface RouletteWheelProps {
  segments: WheelSegment[];
  wheelAngle: number;
  phase: SpinPhase;
  chargeRank: ChargeRank;
  senbareGlow: boolean;
  feverActive: boolean;
  heartbeatZoom: boolean;
  pointerTick: boolean;
  safeMode: boolean;
  excludedCount: number;
  onRestoreExcluded: () => void;
}

const LED_COUNT = 24;

function getLedClass(
  index: number,
  tick: number,
  phase: SpinPhase,
  chargeRank: ChargeRank,
  senbareGlow: boolean,
  feverActive: boolean,
  safeMode: boolean
): string {
  if (senbareGlow) {
    return index % 2 === 0 ? 'lit-red' : 'lit-gold';
  }
  if (phase === 'CHARGING') {
    if (safeMode) return `lit-${chargeRank === 'rainbow' ? 'gold' : chargeRank}`;
    const active = (index + tick) % 2 === 0;
    if (!active) return '';
    if (chargeRank === 'rainbow') {
      const cycle = ['lit-red', 'lit-gold', 'lit-green', 'lit-blue', 'lit-violet'];
      return cycle[(index + tick) % cycle.length];
    }
    return `lit-${chargeRank}`;
  }
  if (phase === 'SPINNING' || phase === 'SLOWDOWN' || phase === 'REVIVAL_SPIN') {
    if (safeMode) return index % 3 === 0 ? 'lit-blue' : '';
    const lit = (index - tick + LED_COUNT * 100) % 4 === 0;
    if (!lit) return '';
    return feverActive ? 'lit-gold' : 'lit-blue';
  }
  if (feverActive) {
    if (safeMode) return index % 2 === 0 ? 'lit-gold' : '';
    const cycle = ['lit-gold', 'lit-red', 'lit-blue'];
    return cycle[(index + tick) % cycle.length];
  }
  return index % 3 === 0 ? 'lit-blue' : '';
}

export const RouletteWheel: React.FC<RouletteWheelProps> = ({
  segments,
  wheelAngle,
  phase,
  chargeRank,
  senbareGlow,
  feverActive,
  heartbeatZoom,
  pointerTick,
  safeMode,
  excludedCount,
  onRestoreExcluded,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [ledTick, setLedTick] = React.useState(0);

  // LED chase interval (disabled in safeMode or idle non-fever)
  useEffect(() => {
    if (safeMode) return undefined;
    const isActive =
      phase === 'CHARGING' ||
      phase === 'SPINNING' ||
      phase === 'SLOWDOWN' ||
      phase === 'REVIVAL_SPIN' ||
      feverActive;
    if (!isActive) return undefined;

    const intervalMs = phase === 'CHARGING' ? 110 : phase === 'SPINNING' ? 95 : 180;
    const timer = window.setInterval(() => {
      setLedTick((t) => (t + 1) % LED_COUNT);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [phase, feverActive, safeMode]);

  // Draw Canvas 2D wheel
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const displaySize = canvas.clientWidth || 440;
    const pixelSize = Math.round(displaySize * dpr);
    if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
      canvas.width = pixelSize;
      canvas.height = pixelSize;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    const cx = displaySize / 2;
    const cy = displaySize / 2;
    const radius = displaySize / 2 - 4;

    ctx.clearRect(0, 0, displaySize, displaySize);

    if (segments.length === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#12162A';
      ctx.fill();
      ctx.restore();
      return;
    }

    const count = segments.length;
    const hubRadius = Math.max(22, radius * 0.135);
    const scaleFactor = Math.max(0.66, Math.min(1, radius / 215));
    const baseFontSize =
      (count <= 6 ? 17.5 : count <= 12 ? 14.5 : count <= 20 ? 12 : count <= 32 ? 10 : 8.5) *
      scaleFactor;
    const outerInset = 14;
    const innerClearance = 12;
    const maxTextWidth = Math.max(36, radius - hubRadius - outerInset - innerClearance);

    segments.forEach((seg) => {
      const start = wheelAngle + seg.startAngle;
      const end = wheelAngle + seg.endAngle;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();

      if (seg.item.isSsr) {
        const grad = ctx.createRadialGradient(cx, cy, radius * 0.14, cx, cy, radius);
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.55, '#F59E0B');
        grad.addColorStop(1, '#B45309');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = seg.item.color;
      }
      ctx.fill();

      ctx.lineWidth = count > 24 ? 1.5 : 2.5;
      ctx.strokeStyle = '#07080F';
      ctx.stroke();

      // Segment Label (dynamically scaled so text never overlaps center hub)
      if (seg.spanAngle >= 0.08) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + seg.spanAngle / 2);
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';

        const prefix = seg.item.isSsr ? '★ ' : '';
        const maxChars = count <= 10 ? 12 : count <= 20 ? 9 : 7;
        const raw = seg.item.label;
        const clipped = raw.length > maxChars ? `${raw.slice(0, maxChars - 1)}…` : raw;
        const text = `${prefix}${clipped}`;

        let fontSize = baseFontSize;
        ctx.font = `800 ${fontSize}px "Noto Sans JP", sans-serif`;
        const measured = ctx.measureText(text).width;
        if (measured > maxTextWidth && measured > 0) {
          fontSize = Math.max(9, fontSize * (maxTextWidth / measured));
          ctx.font = `800 ${fontSize}px "Noto Sans JP", sans-serif`;
        }

        ctx.lineWidth = fontSize >= 13 ? 3.8 : 2.8;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(7, 8, 15, 0.92)';
        ctx.strokeText(text, radius - outerInset, 0, maxTextWidth);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(text, radius - outerInset, 0, maxTextWidth);
        ctx.restore();
      }
    });

    // Rim pegs at segment boundaries
    segments.forEach((seg) => {
      const a = wheelAngle + seg.startAngle;
      const px = cx + Math.cos(a) * (radius - 5);
      const py = cy + Math.sin(a) * (radius - 5);
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#07080F';
      ctx.stroke();
    });

    // Center Hub
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0F1221';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = feverActive ? '#FFB800' : '#4A588E';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = senbareGlow ? '#FF2E63' : feverActive ? '#FFB800' : '#22D3EE';
    ctx.fill();

    ctx.restore();
  }, [segments, wheelAngle, feverActive, senbareGlow]);

  const bezelClass = senbareGlow
    ? 'bezel-ring hot-glow'
    : feverActive
    ? 'bezel-ring gold-glow'
    : 'bezel-ring';

  return (
    <div className={`wheel-stage ${heartbeatZoom ? 'heartbeat-zoom' : ''}`}>
      <div className={`pointer ${pointerTick ? 'tick' : ''}`} aria-hidden="true">
        <svg width="34" height="38" viewBox="0 0 34 38">
          <path d="M17 36 L3 6 Q17 0 31 6 Z" fill="#FFB800" stroke="#07080F" strokeWidth="3" />
          <circle cx="17" cy="11" r="4" fill="#07080F" />
        </svg>
      </div>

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
              senbareGlow,
              feverActive,
              safeMode
            );
            return (
              <div
                key={i}
                className={`led-dot ${litClass}`}
                style={{ left, top }}
              />
            );
          })}
        </div>

        <canvas
          ref={canvasRef}
          className="wheel-canvas"
          aria-label="ルーレット盤面"
        />

        {segments.length < 2 && (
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
  );
};
