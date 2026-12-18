import { describe, expect, it } from 'vitest';
import {
  createDefaultState,
  loadPersistedState,
  parseImportJson,
  savePersistedState,
  serializeExportJson,
  STORAGE_KEY,
} from '../storage';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('storage engine', () => {
  it('saves and restores persisted state cleanly', () => {
    const storage = createMemoryStorage();
    const state = createDefaultState();
    state.settings.level = 3;
    state.settings.safeMode = true;
    state.settings.muted = true;

    expect(savePersistedState(state, storage)).toBe(true);
    const loaded = loadPersistedState(storage);
    expect(loaded.warning).toBeNull();
    expect(loaded.state.settings.level).toBe(3);
    expect(loaded.state.settings.safeMode).toBe(true);
    expect(loaded.state.settings.muted).toBe(true);
    expect(loaded.state.items.length).toBe(state.items.length);
  });

  it('recovers safely with warning when stored JSON is corrupted', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{invalid-json');

    const loaded = loadPersistedState(storage);
    expect(loaded.warning).not.toBeNull();
    expect(loaded.state.items.length).toBeGreaterThanOrEqual(2);
  });

  it('recovers safely when schemaVersion is unsupported', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 99, items: [] }));

    const loaded = loadPersistedState(storage);
    expect(loaded.warning).not.toBeNull();
    expect(loaded.state.schemaVersion).toBe(1);
  });

  it('exports and imports valid JSON payloads and rejects invalid ones', () => {
    const state = createDefaultState();
    const exported = serializeExportJson(state.items, state.customPresets);

    const okResult = parseImportJson(exported);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.items.length).toBe(state.items.length);
    }

    const tooFew = parseImportJson(
      JSON.stringify({
        schemaVersion: 1,
        items: [{ id: 'only-1', label: 'ひとつだけ', weight: 1, isSsr: false }],
      })
    );
    expect(tooFew.ok).toBe(false);

    const badJson = parseImportJson('not json');
    expect(badJson.ok).toBe(false);
  });
});
