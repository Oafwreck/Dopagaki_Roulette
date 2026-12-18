import React, { useEffect, useRef } from 'react';
import type { EffectRank, RouletteItem } from '../types/roulette';

interface ResultModalProps {
  winner: RouletteItem;
  effectRank: EffectRank;
  combo: number;
  feverGauge: number;
  canSpinAgain: boolean;
  canExcludeWinner: boolean;
  onSpinAgain: () => void;
  onExcludeAndClose: () => void;
  onClose: () => void;
}

const EFFECT_LABEL: Record<EffectRank, string> = {
  NORMAL: 'NORMAL',
  CHANCE: 'CHANCE',
  SUPER_HOT: '激アツ!!',
  KAKUTEI: 'SSR 確定!!',
  REVIVAL: '復活逆転!!',
};

export const ResultModal: React.FC<ResultModalProps> = ({
  winner,
  effectRank,
  combo,
  feverGauge,
  canSpinAgain,
  canExcludeWinner,
  onSpinAgain,
  onExcludeAndClose,
  onClose,
}) => {
  const primaryRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryRef.current?.focus();
  }, []);

  const badgeText = winner.isSsr
    ? `SSR 確定 // ${EFFECT_LABEL[effectRank]}`
    : `RESULT // ${EFFECT_LABEL[effectRank]}`;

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
      <div className={`modal-card ${winner.isSsr ? 'ssr' : ''}`}>
        <div className="modal-top-bar" aria-hidden="true" />
        <div className="modal-badge">{badgeText}</div>
        <h2 id="result-winner-heading" className="modal-winner">
          {winner.isSsr ? `★ ${winner.label}` : winner.label}
        </h2>
        <p className="modal-meta">
          演出ランク: {effectRank} / COMBO: {String(combo).padStart(2, '0')} / FEVER {feverGauge}%
        </p>

        <div className="modal-actions">
          <button
            ref={primaryRef}
            type="button"
            className="modal-primary"
            disabled={!canSpinAgain}
            onClick={onSpinAgain}
          >
            {canSpinAgain ? 'もう一回回す（Space）' : '有効項目が不足しています'}
          </button>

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
