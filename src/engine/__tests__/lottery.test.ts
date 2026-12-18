import { describe, expect, it } from 'vitest';
import {
  buildWheelSegments,
  createSpinPlan,
  formatBulkItemsText,
  getSegmentAtWheelAngle,
  parseBulkItemsText,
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

describe('lottery engine', () => {
  it('respects weighted probability distribution over 20,000 draws regardless of charge', () => {
    const rng = createSeededRng(42);
    const counts: Record<string, number> = { 'ssr-1': 0, 'n-1': 0, 'n-2': 0 };
    const trials = 20000;

    for (let i = 0; i < trials; i += 1) {
      const plan = createSpinPlan({
        items: sampleItems,
        currentAngleRad: 0,
        chargeLevel: i % 2 === 0 ? 100 : 0,
        level: 3,
        feverActive: i % 3 === 0,
        rng,
      });
      counts[plan.winner.id] += 1;
    }

    // Expected: 10%, 30%, 60%
    expect(counts['ssr-1'] / trials).toBeGreaterThan(0.085);
    expect(counts['ssr-1'] / trials).toBeLessThan(0.115);
    expect(counts['n-1'] / trials).toBeGreaterThan(0.28);
    expect(counts['n-1'] / trials).toBeLessThan(0.32);
    expect(counts['n-2'] / trials).toBeGreaterThan(0.58);
    expect(counts['n-2'] / trials).toBeLessThan(0.62);
  });

  it('never fires SSR-guaranteed effects (puchun / revival / rainbow cutin) on NORMAL wins', () => {
    const rng = createSeededRng(1337);
    let normalCount = 0;
    let ssrGuaranteedSeen = 0;

    for (let i = 0; i < 5000; i += 1) {
      const plan = createSpinPlan({
        items: sampleItems,
        currentAngleRad: i * 0.37,
        chargeLevel: 100,
        level: 3,
        feverActive: true,
        rng,
      });
      if (!plan.winner.isSsr) {
        normalCount += 1;
        expect(plan.puchun).toBe(false);
        expect(plan.revival).toBe(false);
        expect(plan.cutinTier).not.toBe('rainbow');
      } else if (plan.puchun || plan.revival || plan.cutinTier === 'rainbow') {
        ssrGuaranteedSeen += 1;
      }
    }

    expect(normalCount).toBeGreaterThan(3000);
    expect(ssrGuaranteedSeen).toBeGreaterThan(100);
  });

  it('lands accurately inside the winner segment and fakes neighbor segment on revival', () => {
    const rng = createSeededRng(2026);
    const segments = buildWheelSegments(sampleItems);
    let revivalChecked = 0;

    for (let i = 0; i < 1200; i += 1) {
      const plan = createSpinPlan({
        items: sampleItems,
        currentAngleRad: i * 1.13,
        chargeLevel: 50,
        level: 2,
        feverActive: false,
        rng,
      });

      const landed = getSegmentAtWheelAngle(segments, plan.targetAngleRad);
      expect(landed?.item.id).toBe(plan.winner.id);

      if (plan.revival && plan.fakeStopAngleRad !== null) {
        revivalChecked += 1;
        const fakeLanded = getSegmentAtWheelAngle(segments, plan.fakeStopAngleRad);
        expect(fakeLanded?.item.id).not.toBe(plan.winner.id);
        expect(plan.targetAngleRad).toBeGreaterThan(plan.fakeStopAngleRad);
      }
    }

    expect(revivalChecked).toBeGreaterThan(5);
  });

  it('disables puchun and revival when no SSR items exist', () => {
    const rng = createSeededRng(99);
    const normalOnly: RouletteItem[] = [
      { id: 'a', label: 'A', weight: 1, isSsr: false, color: '#0EA5E9', enabled: true },
      { id: 'b', label: 'B', weight: 1, isSsr: false, color: '#E11D74', enabled: true },
    ];

    for (let i = 0; i < 300; i += 1) {
      const plan = createSpinPlan({
        items: normalOnly,
        currentAngleRad: 0,
        chargeLevel: 100,
        level: 3,
        feverActive: true,
        rng,
      });
      expect(plan.hasAnySsr).toBe(false);
      expect(plan.puchun).toBe(false);
      expect(plan.revival).toBe(false);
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
