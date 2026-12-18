import React from 'react';
import type { GachaPullSlot } from '../types/roulette';

interface TenPullGridProps {
  slots: GachaPullSlot[];
  promotingSlotIndex: number | null;
  canPullAgain: boolean;
  onRevealSlot: (slotIndex: number) => void;
  onRevealAll: () => void;
  onPullTenAgain: () => void;
  onClose: () => void;
}

export const TenPullGrid: React.FC<TenPullGridProps> = ({
  slots,
  promotingSlotIndex,
  canPullAgain,
  onRevealSlot,
  onRevealAll,
  onPullTenAgain,
  onClose,
}) => {
  const revealedCount = slots.filter((s) => s.revealed).length;
  const allRevealed = revealedCount === slots.length;
  const ssrCount = slots.filter((s) => s.revealed && s.item.isSsr).length;

  return (
    <div className="ten-pull-panel" aria-label="10連召喚結果">
      <div className="ten-pull-header">
        <div className="ten-pull-title-wrap">
          <span className="ten-pull-badge">{slots.length}連召喚</span>
          <span className="ten-pull-status">
            {allRevealed
              ? `全開封完了 / SSR ${ssrCount}体`
              : `オーブをタップして開封（${revealedCount}/${slots.length}）`}
          </span>
        </div>

        {!allRevealed ? (
          <button type="button" className="primary-sm" onClick={onRevealAll}>
            すべて一括開封
          </button>
        ) : (
          <div className="ten-pull-done-actions">
            <button
              type="button"
              className="primary-sm gold-action"
              disabled={!canPullAgain}
              onClick={onPullTenAgain}
            >
              もう10連引く
            </button>
            <button type="button" className="ghost-btn" onClick={onClose}>
              ポータルへ戻る
            </button>
          </div>
        )}
      </div>

      <div className="ten-pull-grid">
        {slots.map((slot) => {
          const isPromoting = promotingSlotIndex === slot.slotIndex;
          if (!slot.revealed) {
            const displayOrb = isPromoting ? 'rainbow' : slot.initialOrb;
            return (
              <button
                key={slot.slotIndex}
                type="button"
                className={`ten-slot-orb orb-${displayOrb} ${isPromoting ? 'promoting' : ''}`}
                onClick={() => onRevealSlot(slot.slotIndex)}
                aria-label={`${slot.slotIndex + 1}枠目のオーブを開封`}
              >
                <span className="ten-slot-num">#{slot.slotIndex + 1}</span>
                <span className={`mini-orb-sphere orb-${displayOrb}`} aria-hidden="true">
                  {isPromoting ? '昇格!' : displayOrb === 'rainbow' ? 'SSR' : displayOrb === 'gold' ? 'SR+' : 'N'}
                </span>
                <span className="ten-slot-tap">{isPromoting ? '虹変化!!' : 'TAP'}</span>
              </button>
            );
          }

          return (
            <div
              key={slot.slotIndex}
              className={`ten-slot-card ${slot.item.isSsr ? 'is-ssr' : `tier-${slot.finalOrb}`}`}
            >
              <div className="ten-card-bar" style={{ background: slot.item.isSsr ? undefined : slot.item.color }} />
              <div className="ten-card-top">
                <span className="ten-slot-num">#{slot.slotIndex + 1}</span>
                <span className={`ten-card-rarity ${slot.item.isSsr ? 'ssr' : ''}`}>
                  {slot.item.isSsr ? '★SSR' : slot.finalOrb === 'gold' ? 'SR' : 'N'}
                </span>
              </div>
              <div className="ten-card-name" title={slot.item.label}>
                {slot.item.label}
              </div>
              {slot.promotesOnReveal && <span className="ten-promoted-tag">昇格!!</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
};
