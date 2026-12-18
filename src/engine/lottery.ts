import { createItemId, getAutoSegmentColor } from '../data/presets';
import type {
  ChargeRank,
  CutinTier,
  DopagakiLevel,
  EffectRank,
  RouletteItem,
  SpinPlan,
  WheelSegment,
} from '../types/roulette';

const TWO_PI = Math.PI * 2;
const POINTER_ANGLE = -Math.PI / 2; // 12 o'clock

export const MAX_ITEMS = 64;
export const MIN_ENABLED_ITEMS = 2;

export type RngFn = () => number;

export function secureRandom(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
}

export function normalizeAngle(angle: number): number {
  const mod = angle % TWO_PI;
  return mod < 0 ? mod + TWO_PI : mod;
}

export function getChargeRank(chargeLevel: number): ChargeRank {
  if (chargeLevel >= 92) return 'rainbow';
  if (chargeLevel >= 72) return 'gold';
  if (chargeLevel >= 48) return 'red';
  if (chargeLevel >= 24) return 'green';
  return 'blue';
}

export function buildWheelSegments(items: RouletteItem[]): WheelSegment[] {
  const active = items.filter((item) => item.enabled && item.weight > 0);
  const totalWeight = active.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) return [];

  let cursor = 0;
  return active.map((item) => {
    const probability = item.weight / totalWeight;
    const spanAngle = probability * TWO_PI;
    const segment: WheelSegment = {
      item,
      startAngle: cursor,
      endAngle: cursor + spanAngle,
      spanAngle,
      probability,
    };
    cursor += spanAngle;
    return segment;
  });
}

export function getSegmentAtWheelAngle(
  segments: WheelSegment[],
  wheelAngle: number
): WheelSegment | null {
  if (segments.length === 0) return null;
  const localPointer = normalizeAngle(POINTER_ANGLE - wheelAngle);
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (localPointer >= seg.startAngle && localPointer < seg.endAngle) {
      return seg;
    }
  }
  return segments[segments.length - 1];
}

export function pickWeightedWinner(
  segments: WheelSegment[],
  rng: RngFn = secureRandom
): { segment: WheelSegment; index: number } {
  if (segments.length === 0) {
    throw new Error('Cannot draw from an empty segment list.');
  }
  const totalWeight = segments.reduce((sum, seg) => sum + seg.item.weight, 0);
  const roll = Math.min(0.999999999999, Math.max(0, rng())) * totalWeight;

  let acc = 0;
  for (let i = 0; i < segments.length; i += 1) {
    acc += segments[i].item.weight;
    if (roll < acc) {
      return { segment: segments[i], index: i };
    }
  }
  const lastIndex = segments.length - 1;
  return { segment: segments[lastIndex], index: lastIndex };
}

/**
 * Compute target wheelAngle (rotating clockwise / increasing angle)
 * so that `localTarget` lands directly under the 12 o'clock pointer.
 */
export function computeClockwiseTargetAngle(
  currentAngle: number,
  localTarget: number,
  minFullTurns: number
): number {
  const desiredMod = normalizeAngle(POINTER_ANGLE - localTarget);
  const currentMod = normalizeAngle(currentAngle);
  const deltaMod = normalizeAngle(desiredMod - currentMod);
  return currentAngle + minFullTurns * TWO_PI + deltaMod;
}

export interface CreateSpinPlanOptions {
  items: RouletteItem[];
  currentAngleRad: number;
  chargeLevel: number;
  level: DopagakiLevel;
  feverActive: boolean;
  rng?: RngFn;
}

export function createSpinPlan(options: CreateSpinPlanOptions): SpinPlan {
  const rng = options.rng ?? secureRandom;
  const segments = buildWheelSegments(options.items);
  if (segments.length < MIN_ENABLED_ITEMS) {
    throw new Error('有効な項目が2件以上必要です。');
  }

  const { segment: winnerSegment, index: winnerIndex } = pickWeightedWinner(segments, rng);
  const winner = winnerSegment.item;
  const hasAnySsr = segments.some((seg) => seg.item.isSsr);
  const chargeLevel = Math.max(0, Math.min(100, Math.round(options.chargeLevel)));
  const chargeRank = getChargeRank(chargeLevel);

  let senbare = false;
  let puchun = false;
  let revival = false;
  let heartbeatSlowdown = false;
  let cutinTier: CutinTier = 'none';
  let cutinText = '';
  let effectRank: EffectRank = 'NORMAL';

  const isLight = options.level === 1;
  const isMax = options.level === 3;

  if (hasAnySsr) {
    if (winner.isSsr) {
      // SSR当選時: 高期待度演出＆確定演出を抽選
      senbare = rng() < (isLight ? 0.45 : isMax ? 0.78 : 0.65);
      puchun = !isLight && rng() < (isMax ? 0.28 : 0.2);

      if (puchun) {
        effectRank = 'KAKUTEI';
        cutinTier = 'rainbow';
        cutinText = '確定!! SSR 降臨';
        heartbeatSlowdown = true;
      } else {
        // プチュンなし時は復活逆転または虹/金/赤カットイン
        revival = !isLight && segments.length >= 2 && rng() < (isMax ? 0.3 : 0.25);
        if (revival) {
          effectRank = 'REVIVAL';
          cutinTier = rng() < 0.5 ? 'red' : 'blue';
          cutinText = cutinTier === 'red' ? '激アツ!!' : 'CHANCE';
          heartbeatSlowdown = true;
        } else {
          const tierRoll = rng();
          if (tierRoll < 0.32) {
            effectRank = 'KAKUTEI';
            cutinTier = 'rainbow';
            cutinText = '確定!! SSR 降臨';
          } else if (tierRoll < 0.7) {
            effectRank = 'SUPER_HOT';
            cutinTier = 'gold';
            cutinText = '超激アツ!!';
          } else {
            effectRank = 'SUPER_HOT';
            cutinTier = 'red';
            cutinText = '激アツ!!';
          }
          heartbeatSlowdown = rng() < 0.75;
        }
      }
    } else {
      // NORMAL当選時: 確定演出（プチュン・復活・虹カットイン）は絶対に0%
      senbare = rng() < (isLight ? 0.04 : 0.08);
      puchun = false;
      revival = false;
      heartbeatSlowdown = rng() < (senbare ? 0.6 : 0.22);

      const cutinRoll = rng();
      if (senbare || cutinRoll < 0.14) {
        effectRank = 'SUPER_HOT';
        cutinTier = 'red';
        cutinText = '激アツ!?';
      } else if (cutinRoll < 0.42) {
        effectRank = 'CHANCE';
        cutinTier = 'green';
        cutinText = 'EXPECT UP';
      } else if (cutinRoll < 0.68 || isMax) {
        effectRank = 'CHANCE';
        cutinTier = 'blue';
        cutinText = 'CHANCE';
      } else {
        effectRank = 'NORMAL';
        cutinTier = 'none';
        cutinText = '';
      }
    }
  } else {
    // SSR 項目が 0 件の場合: 汎用盛り上げモード（確定/復活/ガセなし）
    puchun = false;
    revival = false;
    const hypeBoost = chargeLevel >= 72 || options.feverActive || isMax;
    senbare = !isLight && (chargeLevel >= 92 || rng() < (hypeBoost ? 0.3 : 0.12));
    heartbeatSlowdown = rng() < (hypeBoost ? 0.55 : 0.25);

    if (chargeLevel >= 92) {
      effectRank = 'SUPER_HOT';
      cutinTier = 'gold';
      cutinText = 'MAX OVERDRIVE!!';
    } else if (chargeLevel >= 48 || options.feverActive) {
      effectRank = 'SUPER_HOT';
      cutinTier = 'red';
      cutinText = options.feverActive ? 'FEVER SPIN!!' : 'HOT SPIN!!';
    } else if (chargeLevel >= 24 || rng() < 0.45) {
      effectRank = 'CHANCE';
      cutinTier = 'green';
      cutinText = 'GOOD SPIN';
    } else {
      effectRank = 'NORMAL';
      cutinTier = 'none';
      cutinText = '';
    }
  }

  // 当選セグメント内の停止位置を算出（境界から最低15%内側にして視認性を保証）
  const innerOffset = 0.18 + rng() * 0.64;
  const winnerLocalTarget = winnerSegment.startAngle + winnerSegment.spanAngle * innerOffset;

  const baseTurns = isLight ? 4 : isMax ? 7 : 5;
  const chargeBonusTurns = Math.floor(chargeLevel / 30);
  const fullTurns = baseTurns + chargeBonusTurns;

  let fakeStopAngleRad: number | null = null;
  let targetAngleRad: number;

  if (revival) {
    // 隣セグメント（当選セグメント直後の領域）に一度仮停止し、時計回りに再始動して当選セグメント中央へ突入
    const neighborIndex = (winnerIndex + 1) % segments.length;
    const neighborSeg = segments[neighborIndex];
    const fakeLocal = normalizeAngle(
      neighborSeg.startAngle + Math.min(neighborSeg.spanAngle * 0.28, 0.24)
    );
    fakeStopAngleRad = computeClockwiseTargetAngle(options.currentAngleRad, fakeLocal, fullTurns);
    // 仮停止位置からさらに時計回りへ押し込み（境界を乗り越えて本命中央へ）
    const centerLocal = winnerSegment.startAngle + winnerSegment.spanAngle * 0.5;
    targetAngleRad = computeClockwiseTargetAngle(fakeStopAngleRad, centerLocal, 0);
    // 角度差が小さすぎる場合（極細セグメント等）でも明確な押し込み距離を確保
    if (targetAngleRad - fakeStopAngleRad < 0.12) {
      targetAngleRad += TWO_PI;
    }
  } else {
    targetAngleRad = computeClockwiseTargetAngle(
      options.currentAngleRad,
      winnerLocalTarget,
      fullTurns
    );
  }

  return {
    winner,
    winnerIndex,
    hasAnySsr,
    chargeLevel,
    chargeRank,
    effectRank,
    senbare,
    puchun,
    cutinTier,
    cutinText,
    heartbeatSlowdown,
    revival,
    startAngleRad: options.currentAngleRad,
    targetAngleRad,
    fakeStopAngleRad,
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
