import { describe, expect, it } from 'vitest';
import {
  createGachaPlan,
  formatBulkItemsText,
  parseBulkItemsText,
  TEN_PULL_COUNT,
} from '../lottery';
import type { RouletteItem } from '../../types/roulette';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const sampleItems: RouletteItem[] = [
  { id: 'ssr-1', label: 'SSR 焼肉', weight: 1, isSsr: true, color: '#F59E0B', enabled: true },
  { id: 'n-1', label: 'ラーメン', weight: 3, isSsr: false, color: '#0EA5E9', enabled: true },
  { id: 'n-2', label: 'カレー', weight: 6, isSsr: false, color: '#7C3AED', enabled: true },
];

describe('gacha lottery engine', () => {
  it('respects weighted probability distribution over 20,000 single draws regardless of charge', () => {
    const rng = createSeededRng(42);
    const counts: Record<string, number> = { 'ssr-1': 0, 'n-1': 0, 'n-2': 0 };
    const trials = 20000;

    for (let i = 0; i < trials; i += 1) {
      const plan = createGachaPlan({
        items: sampleItems,
        mode: 'single',
        autoExclude: false,
        chargeLevel: i % 2 === 0 ? 100 : 0,
        level: 3,
        feverActive: i % 3 === 0,
        rng,
      });
      expect(plan.slots).toHaveLength(1);
      counts[plan.slots[0].item.id] += 1;
    }

    expect(counts['ssr-1'] / trials).toBeGreaterThan(0.085);
    expect(counts['ssr-1'] / trials).toBeLessThan(0.115);
    expect(counts['n-1'] / trials).toBeGreaterThan(0.28);
    expect(counts['n-1'] / trials).toBeLessThan(0.32);
    expect(counts['n-2'] / trials).toBeGreaterThan(0.58);
    expect(counts['n-2'] / trials).toBeLessThan(0.62);
  });

  it('never fires SSR-guaranteed effects (puchun / revival / rainbow orb or cutin) on non-SSR pulls', () => {
    const rng = createSeededRng(1337);
    let nonSsrDraws = 0;
    let ssrGuaranteedSeen = 0;

    for (let i = 0; i < 4000; i += 1) {
      const mode = i % 4 === 0 ? 'ten' : 'single';
      const plan = createGachaPlan({
        items: sampleItems,
        mode,
        autoExclude: false,
        chargeLevel: 100,
        level: 3,
        feverActive: true,
        rng,
      });

      if (!plan.hasSsrWin) {
        nonSsrDraws += 1;
        expect(plan.puchun).toBe(false);
        expect(plan.revival).toBe(false);
        expect(plan.singlePromotesOrb).toBe(false);
        expect(plan.cutinTier).not.toBe('rainbow');
        plan.slots.forEach((slot) => {
          expect(slot.initialOrb).not.toBe('rainbow');
          expect(slot.finalOrb).not.toBe('rainbow');
          expect(slot.promotesOnReveal).toBe(false);
        });
      } else {
        if (plan.puchun || plan.revival || plan.singlePromotesOrb || plan.cutinTier === 'rainbow') {
          ssrGuaranteedSeen += 1;
        }
        plan.slots.forEach((slot) => {
          if (slot.item.isSsr) {
            expect(slot.finalOrb).toBe('rainbow');
          } else {
            expect(slot.finalOrb).not.toBe('rainbow');
            expect(slot.promotesOnReveal).toBe(false);
          }
        });
      }
    }

    expect(nonSsrDraws).toBeGreaterThan(2000);
    expect(ssrGuaranteedSeen).toBeGreaterThan(100);
  });

  it('supports 10-pull with and without autoExclude cleanly', () => {
    const rng = createSeededRng(2026);
    // Without autoExclude: always draws 10 even with 3 items
    const repeatPlan = createGachaPlan({
      items: sampleItems,
      mode: 'ten',
      autoExclude: false,
      chargeLevel: 50,
      level: 2,
      feverActive: false,
      rng,
    });
    expect(repeatPlan.slots).toHaveLength(TEN_PULL_COUNT);

    // With autoExclude: draws unique items up to available pool size
    const uniquePlan = createGachaPlan({
      items: sampleItems,
      mode: 'ten',
      autoExclude: true,
      chargeLevel: 50,
      level: 2,
      feverActive: false,
      rng,
    });
    expect(uniquePlan.slots).toHaveLength(sampleItems.length);
    const uniqueIds = new Set(uniquePlan.slots.map((s) => s.item.id));
    expect(uniqueIds.size).toBe(sampleItems.length);
  });

  it('disables SSR-specific guarantees when no SSR items are configured', () => {
    const rng = createSeededRng(99);
    const normalOnly: RouletteItem[] = [
      { id: 'a', label: 'A', weight: 1, isSsr: false, color: '#0EA5E9', enabled: true },
      { id: 'b', label: 'B', weight: 1, isSsr: false, color: '#E11D74', enabled: true },
    ];

    for (let i = 0; i < 300; i += 1) {
      const plan = createGachaPlan({
        items: normalOnly,
        mode: i % 2 === 0 ? 'single' : 'ten',
        autoExclude: false,
        chargeLevel: 100,
        level: 3,
        feverActive: true,
        rng,
      });
      expect(plan.hasAnySsrConfigured).toBe(false);
      expect(plan.puchun).toBe(false);
      expect(plan.revival).toBe(false);
      expect(plan.singlePromotesOrb).toBe(false);
      expect(plan.cutinTier).not.toBe('rainbow');
    }
  });

  it('parses and formats bulk text shorthand accurately', () => {
    const raw = `
      *特上焼肉:2
      ラーメン:3
      ★神引き
      カレー:999

      寿司:0
    `;
    const parsed = parseBulkItemsText(raw);
    expect(parsed).toHaveLength(5);

    expect(parsed[0]).toMatchObject({ label: '特上焼肉', weight: 2, isSsr: true });
    expect(parsed[1]).toMatchObject({ label: 'ラーメン', weight: 3, isSsr: false });
    expect(parsed[2]).toMatchObject({ label: '神引き', weight: 1, isSsr: true });
    expect(parsed[3]).toMatchObject({ label: 'カレー', weight: 100, isSsr: false });
    expect(parsed[4]).toMatchObject({ label: '寿司', weight: 1, isSsr: false });

    const formatted = formatBulkItemsText(parsed);
    expect(formatted).toBe('*特上焼肉:2\nラーメン:3\n*神引き\nカレー:100\n寿司');
  });
});
