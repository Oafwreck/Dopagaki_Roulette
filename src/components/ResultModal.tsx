import React, { useEffect, useRef } from 'react';
import type { EffectRank, RouletteItem } from '../types/roulette';

interface ResultModalProps {
  winner: RouletteItem;
  effectRank: EffectRank;
  combo: number;
  feverGauge: number;
  canSpinAgain: boolean;
  canExcludeWinner: boolean;
  onPullSingleAgain: () => void;
  onPullTenAgain: () => void;
  onExcludeAndClose: () => void;
  onClose: () => void;
}

const EFFECT_LABEL: Record<EffectRank, string> = {
  NORMAL: 'NORMAL SUMMON',
  CHANCE: 'CHANCE',
  SUPER_HOT: '激アツ召喚!!',
  PROMOTION: '虹オーブ大昇格!!',
  KAKUTEI: 'SSR 確定降臨!!',
  REVIVAL: '復活書き換え逆転!!',
};

export const ResultModal: React.FC<ResultModalProps> = ({
  winner,
  effectRank,
  combo,
  feverGauge,
  canSpinAgain,
  canExcludeWinner,
  onPullSingleAgain,
  onPullTenAgain,
  onExcludeAndClose,
  onClose,
}) => {
  const primaryRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryRef.current?.focus();
  }, []);

  const badgeText = winner.isSsr
    ? `★ SSR // ${EFFECT_LABEL[effectRank]}`
    : `${EFFECT_LABEL[effectRank]}`;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="result-winner-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`holo-card-modal ${winner.isSsr ? 'ssr' : ''}`}>
        <div className="holo-shimmer" aria-hidden="true" />
        <div className="modal-top-bar" aria-hidden="true" />

        <div className="holo-card-frame" style={{ borderColor: winner.isSsr ? undefined : winner.color }}>
          <div className="modal-badge">{badgeText}</div>
          <div className="holo-emblem" style={{ background: winner.isSsr ? undefined : winner.color }}>
            {winner.isSsr ? 'SSR' : 'GET'}
          </div>
          <h2 id="result-winner-heading" className="modal-winner">
            {winner.isSsr ? `★ ${winner.label}` : winner.label}
          </h2>
          <p className="modal-meta">
            演出: {effectRank} / COMBO {String(combo).padStart(2, '0')} / FEVER {feverGauge}%
          </p>
        </div>

        <div className="modal-actions">
          <div className="modal-primary-row">
            <button
              ref={primaryRef}
              type="button"
              className="modal-primary"
              disabled={!canSpinAgain}
              onClick={onPullSingleAgain}
            >
              {canSpinAgain ? 'もう1回召喚 (Space)' : '有効項目不足'}
            </button>
            <button
              type="button"
              className="modal-ten-btn"
              disabled={!canSpinAgain}
              onClick={onPullTenAgain}
            >
              10連召喚
            </button>
          </div>

          <div className="modal-secondary-row">
            <button
              type="button"
              className="modal-secondary"
              disabled={!canExcludeWinner}
              onClick={onExcludeAndClose}
            >
              この項目を除外
            </button>
            <button type="button" className="modal-secondary" onClick={onClose}>
              閉じる（Esc）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
