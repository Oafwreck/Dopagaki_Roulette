import { createItemId, getAutoSegmentColor } from '../data/presets';
import type {
  ChargeRank,
  CutinTier,
  DopagakiLevel,
  EffectRank,
  GachaPlan,
  GachaPullSlot,
  OrbTier,
  PullMode,
  RouletteItem,
} from '../types/roulette';

export const MAX_ITEMS = 64;
export const MIN_ENABLED_ITEMS = 2;
export const TEN_PULL_COUNT = 10;

export type RngFn = () => number;

export function secureRandom(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
}

export function getChargeRank(chargeLevel: number): ChargeRank {
  if (chargeLevel >= 92) return 'rainbow';
  if (chargeLevel >= 72) return 'gold';
  if (chargeLevel >= 48) return 'red';
  if (chargeLevel >= 24) return 'green';
  return 'blue';
}

export function getActiveItems(items: RouletteItem[]): RouletteItem[] {
  return items.filter((item) => item.enabled && item.weight > 0);
}

export function pickWeightedItem(
  activeItems: RouletteItem[],
  rng: RngFn = secureRandom
): RouletteItem {
  if (activeItems.length === 0) {
    throw new Error('Cannot draw from an empty active item list.');
  }
  const totalWeight = activeItems.reduce((sum, item) => sum + item.weight, 0);
  const roll = Math.min(0.999999999999, Math.max(0, rng())) * totalWeight;

  let acc = 0;
  for (let i = 0; i < activeItems.length; i += 1) {
    acc += activeItems[i].weight;
    if (roll < acc) {
      return activeItems[i];
    }
  }
  return activeItems[activeItems.length - 1];
}

export interface CreateGachaPlanOptions {
  items: RouletteItem[];
  mode: PullMode;
  autoExclude: boolean;
  chargeLevel: number;
  level: DopagakiLevel;
  feverActive: boolean;
  rng?: RngFn;
}

export function createGachaPlan(options: CreateGachaPlanOptions): GachaPlan {
  const rng = options.rng ?? secureRandom;
  const initialActive = getActiveItems(options.items);
  if (initialActive.length < MIN_ENABLED_ITEMS) {
    throw new Error('有効な項目が2件以上必要です。');
  }

  const hasAnySsrConfigured = initialActive.some((item) => item.isSsr);
  const chargeLevel = Math.max(0, Math.min(100, Math.round(options.chargeLevel)));
  const chargeRank = getChargeRank(chargeLevel);
  const isLight = options.level === 1;
  const isMax = options.level === 3;

  const drawCount =
    options.mode === 'single'
      ? 1
      : options.autoExclude
      ? Math.min(TEN_PULL_COUNT, initialActive.length)
      : TEN_PULL_COUNT;

  const pool = [...initialActive];
  const drawnItems: RouletteItem[] = [];

  for (let i = 0; i < drawCount; i += 1) {
    const picked = pickWeightedItem(pool, rng);
    drawnItems.push(picked);
    if (options.autoExclude) {
      const idx = pool.findIndex((candidate) => candidate.id === picked.id);
      if (idx >= 0) {
        pool.splice(idx, 1);
      }
      if (pool.length === 0) break;
    }
  }

  const ssrWinCount = drawnItems.filter((item) => item.isSsr).length;
  const hasSsrWin = ssrWinCount > 0;

  // Build orb tiers per slot (strictly preserving SSR-guaranteed rainbow law)
  const slots: GachaPullSlot[] = drawnItems.map((item, slotIndex) => {
    if (hasAnySsrConfigured) {
      if (item.isSsr) {
        // SSR slot: either starts rainbow, or starts blue/gold and promotes to rainbow on reveal!
        const shouldPromote = !isLight && rng() < (options.mode === 'ten' ? 0.45 : 0.42);
        const initialOrb: OrbTier = shouldPromote
          ? rng() < 0.55
            ? 'gold'
            : 'blue'
          : 'rainbow';
        return {
          slotIndex,
          item,
          initialOrb,
          finalOrb: 'rainbow',
          promotesOnReveal: shouldPromote,
          revealed: false,
        };
      }
      // NORMAL slot: never rainbow, never promotes to rainbow
      const isGoldFakeout = rng() < (isMax ? 0.28 : 0.18);
      const orb: OrbTier = isGoldFakeout ? 'gold' : 'blue';
      return {
        slotIndex,
        item,
        initialOrb: orb,
        finalOrb: orb,
        promotesOnReveal: false,
        revealed: false,
      };
    }

    // No SSR items configured: general hype mode (no rainbow SSR guarantee claims)
    const highOrb: OrbTier =
      chargeLevel >= 72 || options.feverActive || rng() < 0.35 ? 'gold' : 'blue';
    return {
      slotIndex,
      item,
      initialOrb: highOrb,
      finalOrb: highOrb,
      promotesOnReveal: false,
      revealed: false,
    };
  });

  // Overall dramatic staging flags
  let senbare = false;
  let puchun = false;
  let revival = false;
  let fakeItem: RouletteItem | null = null;
  let singlePromotesOrb = false;
  let cutinTier: CutinTier = 'none';
  let cutinText = '';
  let effectRank: EffectRank = 'NORMAL';

  if (hasAnySsrConfigured) {
    if (hasSsrWin) {
      senbare = rng() < (isLight ? 0.45 : isMax ? 0.8 : 0.68);
      puchun = !isLight && rng() < (isMax ? 0.28 : 0.22);

      if (puchun) {
        effectRank = 'KAKUTEI';
        cutinTier = 'rainbow';
        cutinText =
          options.mode === 'ten' ? `神域開放!! SSR ${ssrWinCount}体確定!!` : '確定!! SSR 降臨';
      } else if (
        options.mode === 'single' &&
        !isLight &&
        initialActive.some((item) => !item.isSsr) &&
        rng() < (isMax ? 0.28 : 0.22)
      ) {
        // Single-pull dramatic fake NORMAL card -> shatter -> SSR revival!
        revival = true;
        effectRank = 'REVIVAL';
        const nonSsrPool = initialActive.filter((item) => !item.isSsr);
        fakeItem = nonSsrPool[Math.floor(rng() * nonSsrPool.length)];
        // Make initial orb look non-rainbow so the revival hits harder
        slots[0].initialOrb = rng() < 0.5 ? 'blue' : 'gold';
        slots[0].promotesOnReveal = false;
        cutinTier = 'blue';
        cutinText = 'SUMMONING...';
      } else if (options.mode === 'single' && slots[0].promotesOnReveal) {
        singlePromotesOrb = true;
        effectRank = 'PROMOTION';
        cutinTier = 'rainbow';
        cutinText = '大昇格!! 虹オーブ変化!!';
      } else {
        const tierRoll = rng();
        if (tierRoll < 0.36) {
          effectRank = 'KAKUTEI';
          cutinTier = 'rainbow';
          cutinText = options.mode === 'ten' ? '虹ゲート開放!! SSR確定!!' : '確定!! SSR 降臨';
        } else if (tierRoll < 0.72) {
          effectRank = 'SUPER_HOT';
          cutinTier = 'gold';
          cutinText = '超激アツ!! 金雷降臨!!';
        } else {
          effectRank = 'SUPER_HOT';
          cutinTier = 'red';
          cutinText = '激アツ!! 高期待度!!';
        }
      }
    } else {
      // No SSR won: strictly 0% for puchun, revival, rainbow cutin, or rainbow promotion
      senbare = rng() < (isLight ? 0.04 : 0.08);
      puchun = false;
      revival = false;
      singlePromotesOrb = false;

      const cutinRoll = rng();
      if (senbare || cutinRoll < 0.14) {
        effectRank = 'SUPER_HOT';
        cutinTier = 'red';
        cutinText = '激アツ!?';
      } else if (cutinRoll < 0.44) {
        effectRank = 'CHANCE';
        cutinTier = 'green';
        cutinText = 'EXPECT UP';
      } else if (cutinRoll < 0.7 || isMax) {
        effectRank = 'CHANCE';
        cutinTier = 'blue';
        cutinText = 'SUMMON CHANCE';
      } else {
        effectRank = 'NORMAL';
        cutinTier = 'none';
        cutinText = '';
      }
    }
  } else {
    // SSR 0件モード（汎用盛り上げ）
    puchun = false;
    revival = false;
    singlePromotesOrb = false;
    const hype = chargeLevel >= 72 || options.feverActive || isMax;
    senbare = !isLight && (chargeLevel >= 92 || rng() < (hype ? 0.28 : 0.1));

    if (chargeLevel >= 92) {
      effectRank = 'SUPER_HOT';
      cutinTier = 'gold';
      cutinText = 'MAX OVERDRIVE!!';
    } else if (chargeLevel >= 48 || options.feverActive) {
      effectRank = 'SUPER_HOT';
      cutinTier = 'red';
      cutinText = options.feverActive ? 'FEVER SUMMON!!' : 'HOT SUMMON!!';
    } else if (chargeLevel >= 24 || rng() < 0.45) {
      effectRank = 'CHANCE';
      cutinTier = 'green';
      cutinText = 'SUMMON READY';
    }
  }

  return {
    mode: options.mode,
    slots,
    hasAnySsrConfigured,
    hasSsrWin,
    ssrWinCount,
    chargeLevel,
    chargeRank,
    effectRank,
    senbare,
    puchun,
    cutinTier,
    cutinText,
    singlePromotesOrb,
    revival,
    fakeItem,
  };
}

/**
 * 一括テキスト記法パーサー
 * 例:
 *   *焼肉:2    -> label="焼肉", weight=2, isSsr=true
 *   ラーメン:3 -> label="ラーメン", weight=3, isSsr=false
 *   寿司       -> label="寿司", weight=1, isSsr=false
 */
export function parseBulkItemsText(rawText: string): RouletteItem[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const parsed: RouletteItem[] = [];
  for (let i = 0; i < lines.length && parsed.length < MAX_ITEMS; i += 1) {
    let line = lines[i];
    let isSsr = false;
    if (line.startsWith('*') || line.startsWith('★')) {
      isSsr = true;
      line = line.slice(1).trim();
    }

    let weight = 1;
    const colonMatch = line.match(/^(.*?)[:：]\s*(\d+)\s*$/);
    if (colonMatch) {
      const candidateLabel = colonMatch[1].trim();
      const parsedWeight = Number.parseInt(colonMatch[2], 10);
      if (candidateLabel.length > 0 && Number.isFinite(parsedWeight)) {
        line = candidateLabel;
        weight = Math.max(1, Math.min(100, parsedWeight));
      }
    }

    const cleanLabel = line.slice(0, 40).trim();
    if (!cleanLabel) continue;

    parsed.push({
      id: createItemId(),
      label: cleanLabel,
      weight,
      isSsr,
      color: getAutoSegmentColor(parsed.length, isSsr),
      enabled: true,
    });
  }

  return parsed;
}

export function formatBulkItemsText(items: RouletteItem[]): string {
  return items
    .map((item) => {
      const prefix = item.isSsr ? '*' : '';
      const suffix = item.weight !== 1 ? `:${item.weight}` : '';
      return `${prefix}${item.label}${suffix}`;
    })
    .join('\n');
}
