import { BUILTIN_PRESETS, createItemId, getAutoSegmentColor, materializePresetItems } from '../data/presets';
import type {
  AppSettings,
  DopagakiLevel,
  EffectRank,
  ExportPayloadV1,
  HistoryEntry,
  PersistedStateV1,
  RouletteItem,
  RoulettePreset,
} from '../types/roulette';
import { MAX_ITEMS } from './lottery';

export const STORAGE_KEY = 'dopagaki_roulette_state_v1';
export const MAX_HISTORY = 100;

export function detectReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function createDefaultSettings(): AppSettings {
  return {
    level: 2,
    safeMode: detectReducedMotion(),
    muted: false,
    volume: 0.6,
    autoExclude: false,
  };
}

export function createDefaultState(): PersistedStateV1 {
  return {
    schemaVersion: 1,
    items: materializePresetItems(BUILTIN_PRESETS[0]),
    customPresets: [],
    history: [],
    settings: createDefaultSettings(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeColor(value: unknown, index: number, isSsr: boolean): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim();
  }
  return getAutoSegmentColor(index, isSsr);
}

export function sanitizeItems(raw: unknown): RouletteItem[] | null {
  if (!Array.isArray(raw)) return null;
  const result: RouletteItem[] = [];
  for (let i = 0; i < raw.length && result.length < MAX_ITEMS; i += 1) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    const rawLabel = typeof entry.label === 'string' ? entry.label.trim().slice(0, 40) : '';
    if (!rawLabel) continue;
    const rawWeight = typeof entry.weight === 'number' ? Math.round(entry.weight) : 1;
    const weight = Number.isFinite(rawWeight) ? Math.max(1, Math.min(100, rawWeight)) : 1;
    const isSsr = Boolean(entry.isSsr);
    result.push({
      id: typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : createItemId(),
      label: rawLabel,
      weight,
      isSsr,
      color: sanitizeColor(entry.color, result.length, isSsr),
      enabled: entry.enabled === undefined ? true : Boolean(entry.enabled),
    });
  }
  return result.length > 0 ? result : null;
}

export function sanitizePresets(raw: unknown): RoulettePreset[] {
  if (!Array.isArray(raw)) return [];
  const presets: RoulettePreset[] = [];
  for (let i = 0; i < raw.length && presets.length < 30; i += 1) {
    const entry = raw[i];
    if (!isRecord(entry)) continue;
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 40) : '';
    if (!name || !Array.isArray(entry.items)) continue;
    const sanitized = sanitizeItems(entry.items);
    if (!sanitized || sanitized.length < 2) continue;
    presets.push({
      id:
        typeof entry.id === 'string' && entry.id.trim()
          ? entry.id.trim()
          : `preset-${Date.now().toString(36)}-${i}`,
      name,
      builtin: false,
      items: sanitized.map(({ label, weight, isSsr, color }) => ({
        label,
        weight,
        isSsr,
        color,
      })),
    });
  }
  return presets;
}

const VALID_EFFECT_RANKS: ReadonlySet<string> = new Set([
  'NORMAL',
  'CHANCE',
  'SUPER_HOT',
  'PROMOTION',
  'KAKUTEI',
  'REVIVAL',
]);

function sanitizeHistory(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: HistoryEntry[] = [];
  for (let i = 0; i < raw.length && entries.length < MAX_HISTORY; i += 1) {
    const item = raw[i];
    if (!isRecord(item)) continue;
    if (typeof item.label !== 'string' || !item.label.trim()) continue;
    const rank =
      typeof item.effectRank === 'string' && VALID_EFFECT_RANKS.has(item.effectRank)
        ? (item.effectRank as EffectRank)
        : 'NORMAL';
    entries.push({
      id: typeof item.id === 'string' && item.id ? item.id : `hist-${i}-${Date.now()}`,
      timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now(),
      itemId: typeof item.itemId === 'string' ? item.itemId : '',
      label: item.label.trim().slice(0, 40),
      isSsr: Boolean(item.isSsr),
      effectRank: rank,
      excluded: Boolean(item.excluded),
    });
  }
  return entries;
}

function sanitizeSettings(raw: unknown): AppSettings {
  const defaults = createDefaultSettings();
  if (!isRecord(raw)) return defaults;
  const level: DopagakiLevel = raw.level === 1 || raw.level === 2 || raw.level === 3 ? raw.level : defaults.level;
  const volume =
    typeof raw.volume === 'number' && Number.isFinite(raw.volume)
      ? Math.max(0, Math.min(1, raw.volume))
      : defaults.volume;
  return {
    level,
    safeMode: typeof raw.safeMode === 'boolean' ? raw.safeMode : defaults.safeMode,
    muted: typeof raw.muted === 'boolean' ? raw.muted : defaults.muted,
    volume,
    autoExclude: typeof raw.autoExclude === 'boolean' ? raw.autoExclude : defaults.autoExclude,
  };
}

export interface LoadStateResult {
  state: PersistedStateV1;
  warning: string | null;
}

export function loadPersistedState(storage?: Pick<Storage, 'getItem'>): LoadStateResult {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) {
    return { state: createDefaultState(), warning: null };
  }

  try {
    const rawText = store.getItem(STORAGE_KEY);
    if (!rawText) {
      return { state: createDefaultState(), warning: null };
    }
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed) || parsed.schemaVersion !== 1) {
      return {
        state: createDefaultState(),
        warning: '保存データの形式が古いか破損していたため、初期状態へ復元しました。',
      };
    }

    const items = sanitizeItems(parsed.items);
    if (!items) {
      return {
        state: createDefaultState(),
        warning: '保存されていた項目データが不正だったため、初期プリセットへ復元しました。',
      };
    }

    return {
      state: {
        schemaVersion: 1,
        items,
        customPresets: sanitizePresets(parsed.customPresets),
        history: sanitizeHistory(parsed.history),
        settings: sanitizeSettings(parsed.settings),
      },
      warning: null,
    };
  } catch {
    return {
      state: createDefaultState(),
      warning: '保存データの読み込みに失敗したため、初期状態へ復元しました。',
    };
  }
}

export function savePersistedState(
  state: PersistedStateV1,
  storage?: Pick<Storage, 'setItem'>
): boolean {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function serializeExportJson(
  items: RouletteItem[],
  customPresets: RoulettePreset[]
): string {
  const payload: ExportPayloadV1 = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    items,
    customPresets,
  };
  return JSON.stringify(payload, null, 2);
}

export type ParseImportResult =
  | { ok: true; items: RouletteItem[]; customPresets: RoulettePreset[] }
  | { ok: false; error: string };

export function parseImportJson(rawText: string): ParseImportResult {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!isRecord(parsed)) {
      return { ok: false, error: 'JSON ルートはオブジェクトである必要があります。' };
    }
    if (parsed.schemaVersion !== 1) {
      return {
        ok: false,
        error: '対応していない JSON スキーマバージョンです（schemaVersion: 1 が必要）。',
      };
    }
    const items = sanitizeItems(parsed.items);
    if (!items || items.length < 2) {
      return {
        ok: false,
        error: '有効な項目データが 2 件以上含まれていません。',
      };
    }
    const customPresets = sanitizePresets(parsed.customPresets);
    return { ok: true, items, customPresets };
  } catch {
    return { ok: false, error: 'JSON の構文エラーのため読み込めませんでした。' };
  }
}
