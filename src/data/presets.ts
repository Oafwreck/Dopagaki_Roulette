import type { RouletteItem, RoulettePreset } from '../types/roulette';

export const SEGMENT_PALETTE = [
  '#0EA5E9', // Electric Cyan
  '#E11D74', // Neon Magenta
  '#7C3AED', // Hyper Violet
  '#10B981', // Cyber Emerald
  '#EA580C', // Blaze Orange
  '#2563EB', // Cobalt Blue
  '#DC2626', // Crimson Rose
  '#0D9488', // Teal Pulse
] as const;

export const SSR_COLOR = '#F59E0B';

export const BUILTIN_PRESETS: RoulettePreset[] = [
  {
    id: 'builtin-lunch',
    name: '今日の飯（激戦区）',
    builtin: true,
    items: [
      { label: '焼肉（特上）', weight: 1, isSsr: true, color: SSR_COLOR },
      { label: 'ラーメン', weight: 2, isSsr: false, color: SEGMENT_PALETTE[0] },
      { label: '寿司', weight: 1, isSsr: false, color: SEGMENT_PALETTE[1] },
      { label: 'カレー', weight: 2, isSsr: false, color: SEGMENT_PALETTE[2] },
      { label: 'ハンバーガー', weight: 1, isSsr: false, color: SEGMENT_PALETTE[3] },
      { label: 'コンビニ飯', weight: 2, isSsr: false, color: SEGMENT_PALETTE[4] },
    ],
  },
  {
    id: 'builtin-batsu',
    name: '配信・パーティー罰ゲーム',
    builtin: true,
    items: [
      { label: '全員にジュース奢り', weight: 1, isSsr: true, color: SSR_COLOR },
      { label: '3分間 語尾に「にゃん」', weight: 2, isSsr: false, color: SEGMENT_PALETTE[1] },
      { label: '全力モノマネ披露', weight: 2, isSsr: false, color: SEGMENT_PALETTE[2] },
      { label: '次1回ハイテンション縛り', weight: 2, isSsr: false, color: SEGMENT_PALETTE[0] },
      { label: 'スクワット10回', weight: 2, isSsr: false, color: SEGMENT_PALETTE[3] },
      { label: 'セーフ（免除）', weight: 3, isSsr: false, color: SEGMENT_PALETTE[7] },
    ],
  },
  {
    id: 'builtin-task',
    name: '今すぐやるタスク',
    builtin: true,
    items: [
      { label: '神集中 45分ブースト', weight: 1, isSsr: true, color: SSR_COLOR },
      { label: 'まず5分だけ着手', weight: 3, isSsr: false, color: SEGMENT_PALETTE[0] },
      { label: '机の上を片付ける', weight: 2, isSsr: false, color: SEGMENT_PALETTE[3] },
      { label: '水を飲んで深呼吸', weight: 2, isSsr: false, color: SEGMENT_PALETTE[5] },
      { label: '重いタスクを1つ分解', weight: 2, isSsr: false, color: SEGMENT_PALETTE[2] },
      { label: '10分休憩して再始動', weight: 2, isSsr: false, color: SEGMENT_PALETTE[4] },
    ],
  },
  {
    id: 'builtin-gacha',
    name: '擬似ガチャ（SSR 確率体験）',
    builtin: true,
    items: [
      { label: 'SSR 神引きピックアップ', weight: 5, isSsr: true, color: SSR_COLOR },
      { label: 'SR 超レア', weight: 15, isSsr: false, color: SEGMENT_PALETTE[2] },
      { label: 'R レア', weight: 30, isSsr: false, color: SEGMENT_PALETTE[0] },
      { label: 'N ノーマル', weight: 50, isSsr: false, color: SEGMENT_PALETTE[5] },
    ],
  },
];

let idCounter = 0;

export function createItemId(): string {
  idCounter += 1;
  return `item-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function getAutoSegmentColor(index: number, isSsr: boolean): string {
  if (isSsr) return SSR_COLOR;
  return SEGMENT_PALETTE[index % SEGMENT_PALETTE.length];
}

export function materializePresetItems(preset: RoulettePreset): RouletteItem[] {
  return preset.items.map((seed, index) => ({
    id: createItemId(),
    label: seed.label,
    weight: Math.max(1, Math.min(100, Math.round(seed.weight))),
    isSsr: Boolean(seed.isSsr),
    color: seed.color ?? getAutoSegmentColor(index, Boolean(seed.isSsr)),
    enabled: true,
  }));
}
