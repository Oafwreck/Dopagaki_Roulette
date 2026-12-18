import React from 'react';
import type { CutinTier } from '../types/roulette';

interface EffectOverlaysProps {
  senbareVisible: boolean;
  puchunStage: 'hidden' | 'dark' | 'reveal';
  cutinVisible: boolean;
  cutinTier: CutinTier;
  cutinText: string;
  feverBannerText: string | null;
}

export const EffectOverlays: React.FC<EffectOverlaysProps> = ({
  senbareVisible,
  puchunStage,
  cutinVisible,
  cutinTier,
  cutinText,
  feverBannerText,
}) => {
  return (
    <>
      <div
        className={`senbare-banner ${senbareVisible ? 'show' : ''}`}
        role="status"
        aria-live="polite"
      >
        先バレ発生!! 激アツ!!
      </div>

      {feverBannerText && (
        <div className="fever-banner" role="status" aria-live="polite">
          {feverBannerText}
        </div>
      )}

      <div className="cutin-overlay" aria-hidden={!cutinVisible}>
        <div
          className={`cutin-band ${cutinTier !== 'none' ? `tier-${cutinTier}` : ''} ${
            cutinVisible ? 'show' : ''
          }`}
        >
          <div className="cutin-title">{cutinText}</div>
        </div>
      </div>

      <div
        className={`puchun-veil ${puchunStage !== 'hidden' ? 'active' : ''} ${
          puchunStage === 'reveal' ? 'reveal' : ''
        }`}
        aria-hidden={puchunStage === 'hidden'}
      >
        <div className="puchun-slit">
          <span className="puchun-slit-inner">神域突入 // SSR確定</span>
        </div>
      </div>
    </>
  );
};
