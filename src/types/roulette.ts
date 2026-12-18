export type DopagakiLevel = 1 | 2 | 3;

export type ChargeRank = 'blue' | 'green' | 'red' | 'gold' | 'rainbow';

export type CutinTier = 'none' | 'blue' | 'green' | 'red' | 'gold' | 'rainbow';

export type EffectRank = 'NORMAL' | 'CHANCE' | 'SUPER_HOT' | 'KAKUTEI' | 'REVIVAL';

export type SpinPhase =
  | 'IDLE'
  | 'CHARGING'
  | 'PRE_NOTICE'
  | 'SPINNING'
  | 'SLOWDOWN'
  | 'FAKE_STOP'
  | 'REVIVAL_SPIN'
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

export interface WheelSegment {
  item: RouletteItem;
  startAngle: number;
  endAngle: number;
  spanAngle: number;
  probability: number;
}

export interface SpinPlan {
  winner: RouletteItem;
  winnerIndex: number;
  hasAnySsr: boolean;
  chargeLevel: number;
  chargeRank: ChargeRank;
  effectRank: EffectRank;
  senbare: boolean;
  puchun: boolean;
  cutinTier: CutinTier;
  cutinText: string;
  heartbeatSlowdown: boolean;
  revival: boolean;
  startAngleRad: number;
  targetAngleRad: number;
  fakeStopAngleRad: number | null;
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
