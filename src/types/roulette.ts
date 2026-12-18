export type DopagakiLevel = 1 | 2 | 3;

export type ChargeRank = 'blue' | 'green' | 'red' | 'gold' | 'rainbow';

export type CutinTier = 'none' | 'blue' | 'green' | 'red' | 'gold' | 'rainbow';

export type EffectRank =
  | 'NORMAL'
  | 'CHANCE'
  | 'SUPER_HOT'
  | 'PROMOTION'
  | 'KAKUTEI'
  | 'REVIVAL';

export type OrbTier = 'blue' | 'gold' | 'rainbow';

export type PullMode = 'single' | 'ten';

export type GachaPhase =
  | 'IDLE'
  | 'CHARGING'
  | 'PRE_NOTICE'
  | 'SUMMONING'
  | 'ORB_IMPACT'
  | 'ORB_PROMOTING'
  | 'FAKE_REVEAL'
  | 'REVIVAL'
  | 'TEN_PULL_GRID'
  | 'RESULT';

export interface RouletteItem {
  id: string;
  label: string;
  weight: number;
  isSsr: boolean;
  color: string;
  enabled: boolean;
}

export interface PresetItemSeed {
  label: string;
  weight: number;
  isSsr: boolean;
  color?: string;
}

export interface RoulettePreset {
  id: string;
  name: string;
  builtin?: boolean;
  items: PresetItemSeed[];
}

export interface HistoryEntry {
  id: string;
  timestamp: number;
  itemId: string;
  label: string;
  isSsr: boolean;
  effectRank: EffectRank;
  excluded: boolean;
}

export interface AppSettings {
  level: DopagakiLevel;
  safeMode: boolean;
  muted: boolean;
  volume: number;
  autoExclude: boolean;
}

export interface GachaPullSlot {
  slotIndex: number;
  item: RouletteItem;
  initialOrb: OrbTier;
  finalOrb: OrbTier;
  promotesOnReveal: boolean;
  revealed: boolean;
}

export interface GachaPlan {
  mode: PullMode;
  slots: GachaPullSlot[];
  hasAnySsrConfigured: boolean;
  hasSsrWin: boolean;
  ssrWinCount: number;
  chargeLevel: number;
  chargeRank: ChargeRank;
  effectRank: EffectRank;
  senbare: boolean;
  puchun: boolean;
  cutinTier: CutinTier;
  cutinText: string;
  singlePromotesOrb: boolean;
  revival: boolean;
  fakeItem: RouletteItem | null;
}

export interface PersistedStateV1 {
  schemaVersion: 1;
  items: RouletteItem[];
  customPresets: RoulettePreset[];
  history: HistoryEntry[];
  settings: AppSettings;
}

export interface ExportPayloadV1 {
  schemaVersion: 1;
  exportedAt: string;
  items: RouletteItem[];
  customPresets: RoulettePreset[];
}
