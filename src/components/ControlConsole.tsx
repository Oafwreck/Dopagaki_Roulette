import React, { useMemo, useRef, useState } from 'react';
import { BUILTIN_PRESETS } from '../data/presets';
import { formatBulkItemsText, MAX_ITEMS, parseBulkItemsText } from '../engine/lottery';
import type { HistoryEntry, RouletteItem, RoulettePreset } from '../types/roulette';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CloseIcon,
  DownloadIcon,
  PlusIcon,
  RotateCcwIcon,
  UploadIcon,
} from './Icons';

type ConsoleTab = 'items' | 'presets' | 'history';

interface ControlConsoleProps {
  items: RouletteItem[];
  customPresets: RoulettePreset[];
  history: HistoryEntry[];
  autoExclude: boolean;
  isBusy: boolean;
  notice: { type: 'error' | 'info'; text: string } | null;
  onDismissNotice: () => void;
  onToggleAutoExclude: () => void;
  onAddItem: (label: string) => void;
  onUpdateItem: (id: string, patch: Partial<RouletteItem>) => void;
  onMoveItem: (index: number, direction: -1 | 1) => void;
  onDeleteItem: (id: string) => void;
  onRestoreExcluded: () => void;
  onApplyBulkItems: (items: RouletteItem[]) => void;
  onLoadPreset: (preset: RoulettePreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onClearHistory: () => void;
  onExcludeById: (itemId: string) => void;
  onExportJson: () => void;
  onImportJsonText: (rawText: string) => void;
}

const timeFormatter = new Intl.DateTimeFormat('ja-JP', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function formatTime(ts: number): string {
  return timeFormatter.format(new Date(ts));
}

export const ControlConsole: React.FC<ControlConsoleProps> = ({
  items,
  customPresets,
  history,
  autoExclude,
  isBusy,
  notice,
  onDismissNotice,
  onToggleAutoExclude,
  onAddItem,
  onUpdateItem,
  onMoveItem,
  onDeleteItem,
  onRestoreExcluded,
  onApplyBulkItems,
  onLoadPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onClearHistory,
  onExcludeById,
  onExportJson,
  onImportJsonText,
}) => {
  const [activeTab, setActiveTab] = useState<ConsoleTab>('items');
  const [newLabel, setNewLabel] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [presetName, setPresetName] = useState('');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const enabledCount = useMemo(() => items.filter((i) => i.enabled).length, [items]);
  const excludedCount = items.length - enabledCount;
  const bulkPreview = useMemo(() => parseBulkItemsText(bulkText), [bulkText]);

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) return;
    onAddItem(trimmed);
    setNewLabel('');
  };

  const openBulkEdit = () => {
    setBulkText(formatBulkItemsText(items));
    setBulkMode(true);
  };

  const applyBulkEdit = () => {
    if (bulkPreview.length < 2) return;
    onApplyBulkItems(bulkPreview);
    setBulkMode(false);
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSaveCustomPreset(trimmed);
    setPresetName('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJsonText(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <aside className="console" aria-label="ガチャ排出設定パネル">
      {notice && (
        <div
          className={`alert-banner ${notice.type === 'info' ? 'info' : ''}`}
          role="alert"
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="alert-close"
            aria-label="通知を閉じる"
            onClick={onDismissNotice}
          >
            <CloseIcon size={14} />
          </button>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="パネル切替">
        <button
          type="button"
          className="tab-btn"
          role="tab"
          aria-selected={activeTab === 'items'}
          onClick={() => setActiveTab('items')}
        >
          項目 ({enabledCount}/{items.length})
        </button>
        <button
          type="button"
          className="tab-btn"
          role="tab"
          aria-selected={activeTab === 'presets'}
          onClick={() => setActiveTab('presets')}
        >
          プリセット
        </button>
        <button
          type="button"
          className="tab-btn"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => {
            setActiveTab('history');
            setConfirmClearHistory(false);
          }}
        >
          履歴 ({history.length})
        </button>
      </div>

      {activeTab === 'items' && (
        <>
          <div className="console-toolbar">
            <label className="check-label">
              <input
                type="checkbox"
                checked={autoExclude}
                onChange={onToggleAutoExclude}
              />
              <span>当選後に自動除外</span>
            </label>

            <div className="toolbar-actions">
              {excludedCount > 0 && (
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={isBusy}
                  onClick={onRestoreExcluded}
                >
                  <RotateCcwIcon size={13} />
                  <span>除外戻す ({excludedCount})</span>
                </button>
              )}
              {!bulkMode ? (
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={isBusy}
                  onClick={openBulkEdit}
                >
                  一括編集
                </button>
              ) : (
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setBulkMode(false)}
                >
                  戻る
                </button>
              )}
            </div>
          </div>

          <div className="console-body">
            {bulkMode ? (
              <div className="bulk-panel">
                <div className="bulk-help">
                  1行1項目で入力。先頭に <code>*</code> で SSR 指定、末尾に <code>:重み</code>（1〜100）を指定できます。<br />
                  例: <code>*焼肉:2</code> / <code>ラーメン:3</code> / <code>寿司</code>
                </div>
                <textarea
                  className="bulk-textarea"
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setBulkMode(false);
                  }}
                  aria-label="一括項目入力"
                  placeholder="*特上焼肉:1&#10;ラーメン:2&#10;カレー:2"
                />
                <div className="bulk-footer">
                  <span className="preset-meta">
                    認識件数: {bulkPreview.length} 件（2件以上で適用可）
                  </span>
                  <div className="toolbar-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => setBulkMode(false)}
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="primary-sm"
                      disabled={bulkPreview.length < 2 || isBusy}
                      onClick={applyBulkEdit}
                    >
                      一括適用
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              items.map((item, idx) => (
                <div
                  key={item.id}
                  className={`item-row ${item.isSsr ? 'is-ssr' : ''} ${
                    !item.enabled ? 'disabled-item' : ''
                  }`}
                >
                  <label
                    className="color-picker-wrap"
                    style={{ background: item.color }}
                    title="セグメント色を変更"
                  >
                    <input
                      type="color"
                      className="color-picker-input"
                      value={item.color}
                      disabled={isBusy}
                      aria-label={`${item.label} の色`}
                      onChange={(e) => onUpdateItem(item.id, { color: e.target.value })}
                    />
                  </label>

                  <input
                    type="text"
                    className="item-input"
                    value={item.label}
                    maxLength={40}
                    autoComplete="off"
                    disabled={isBusy}
                    aria-label="項目名"
                    onChange={(e) => onUpdateItem(item.id, { label: e.target.value })}
                    onBlur={(e) => {
                      const trimmed = e.target.value.trim();
                      if (!trimmed) {
                        onUpdateItem(item.id, { label: `項目 ${idx + 1}` });
                      } else if (trimmed !== item.label) {
                        onUpdateItem(item.id, { label: trimmed });
                      }
                    }}
                  />

                  <input
                    type="number"
                    className="weight-input"
                    min={1}
                    max={100}
                    value={item.weight}
                    disabled={isBusy}
                    aria-label={`${item.label} の重み`}
                    title="抽選重み (1〜100)"
                    onChange={(e) => {
                      const n = Number.parseInt(e.target.value, 10);
                      if (Number.isFinite(n)) {
                        onUpdateItem(item.id, { weight: Math.max(1, Math.min(100, n)) });
                      }
                    }}
                  />

                  <button
                    type="button"
                    className={`ssr-btn ${item.isSsr ? 'active' : ''}`}
                    disabled={isBusy}
                    aria-pressed={item.isSsr}
                    title="SSR（激アツ当たり枠）切替"
                    onClick={() => onUpdateItem(item.id, { isSsr: !item.isSsr })}
                  >
                    ★SSR
                  </button>

                  <div className="order-btns">
                    <button
                      type="button"
                      className="mini-icon-btn"
                      disabled={isBusy || idx === 0}
                      aria-label="上へ移動"
                      onClick={() => onMoveItem(idx, -1)}
                    >
                      <ArrowUpIcon />
                    </button>
                    <button
                      type="button"
                      className="mini-icon-btn"
                      disabled={isBusy || idx === items.length - 1}
                      aria-label="下へ移動"
                      onClick={() => onMoveItem(idx, 1)}
                    >
                      <ArrowDownIcon />
                    </button>
                  </div>

                  {item.enabled ? (
                    <button
                      type="button"
                      className="mini-icon-btn danger"
                      disabled={isBusy}
                      aria-label={`${item.label} を削除`}
                      title="項目を削除"
                      onClick={() => onDeleteItem(item.id)}
                    >
                      <CloseIcon size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="mini-icon-btn"
                      disabled={isBusy}
                      aria-label={`${item.label} を復帰`}
                      title="除外を解除"
                      onClick={() => onUpdateItem(item.id, { enabled: true })}
                    >
                      <RotateCcwIcon size={14} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="console-footer">
            <form className="add-row" onSubmit={handleQuickAdd}>
              <input
                type="text"
                className="add-input"
                value={newLabel}
                maxLength={40}
                autoComplete="off"
                disabled={isBusy || items.length >= MAX_ITEMS}
                placeholder={
                  items.length >= MAX_ITEMS
                    ? `項目数の上限（${MAX_ITEMS}件）に達しました`
                    : '新しい項目名を入力（Enterで追加）…'
                }
                aria-label="新しい項目名"
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <button
                type="submit"
                className="primary-sm"
                disabled={isBusy || !newLabel.trim() || items.length >= MAX_ITEMS}
              >
                <PlusIcon size={14} />
                <span>追加</span>
              </button>
            </form>

            <div className="io-row">
              <button type="button" className="ghost-btn" onClick={onExportJson}>
                <DownloadIcon size={14} />
                <span>JSON 出力</span>
              </button>
              <button
                type="button"
                className="ghost-btn"
                disabled={isBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                <UploadIcon size={14} />
                <span>JSON 読込</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </div>
          </div>
        </>
      )}

      {activeTab === 'presets' && (
        <>
          <div className="console-body">
            <form className="add-row" onSubmit={handleSavePreset}>
              <input
                type="text"
                className="add-input"
                value={presetName}
                maxLength={40}
                autoComplete="off"
                placeholder="現在の項目をカスタム保存…"
                aria-label="カスタムプリセット名"
                onChange={(e) => setPresetName(e.target.value)}
              />
              <button
                type="submit"
                className="primary-sm"
                disabled={!presetName.trim() || items.length < 2}
              >
                保存
              </button>
            </form>

            {customPresets.length > 0 && (
              <>
                <div className="hud-label" style={{ marginTop: 6 }}>
                  カスタムプリセット
                </div>
                {customPresets.map((preset) => (
                  <div key={preset.id} className="preset-card">
                    <div className="preset-top">
                      <span className="preset-name">{preset.name}</span>
                      <span className="preset-meta">{preset.items.length} 項目</span>
                    </div>
                    <div className="preset-actions">
                      <button
                        type="button"
                        className="primary-sm"
                        style={{ height: 32, flex: 1 }}
                        disabled={isBusy}
                        onClick={() => {
                          onLoadPreset(preset);
                          setActiveTab('items');
                        }}
                      >
                        読み込む
                      </button>
                      <button
                        type="button"
                        className="ghost-btn danger"
                        onClick={() => onDeleteCustomPreset(preset.id)}
                      >
                        削除
                      </button>
                    </div>
                  </div>
                ))}
              </>
            )}

            <div className="hud-label" style={{ marginTop: 6 }}>
              標準プリセット
            </div>
            {BUILTIN_PRESETS.map((preset) => {
              const ssrCount = preset.items.filter((i) => i.isSsr).length;
              return (
                <div key={preset.id} className="preset-card">
                  <div className="preset-top">
                    <span className="preset-name">{preset.name}</span>
                    <span className="preset-meta">
                      {preset.items.length} 項目 / SSR {ssrCount}
                    </span>
                  </div>
                  <div className="preset-meta">
                    {preset.items.map((x) => (x.isSsr ? `★${x.label}` : x.label)).join(' / ')}
                  </div>
                  <div className="preset-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      style={{ flex: 1 }}
                      disabled={isBusy}
                      onClick={() => {
                        onLoadPreset(preset);
                        setActiveTab('items');
                      }}
                    >
                      このプリセットを適用
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {activeTab === 'history' && (
        <>
          <div className="console-toolbar">
            <span className="preset-meta">直近 100 件を保存</span>
            {history.length > 0 && (
              <div className="toolbar-actions">
                {!confirmClearHistory ? (
                  <button
                    type="button"
                    className="ghost-btn danger"
                    onClick={() => setConfirmClearHistory(true)}
                  >
                    履歴をクリア
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => setConfirmClearHistory(false)}
                    >
                      やめる
                    </button>
                    <button
                      type="button"
                      className="ghost-btn danger"
                      onClick={() => {
                        onClearHistory();
                        setConfirmClearHistory(false);
                      }}
                    >
                      本当に全削除
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="console-body">
            {history.length === 0 ? (
              <div className="empty-box">
                まだ召喚履歴がありません。<br />
                1回召喚または10連召喚を押して最初のガチャを始めましょう。
              </div>
            ) : (
              history.map((entry) => {
                const targetItem = items.find((i) => i.id === entry.itemId);
                const canExclude = Boolean(targetItem && targetItem.enabled);
                return (
                  <div
                    key={entry.id}
                    className={`history-row ${entry.isSsr ? 'is-ssr' : ''}`}
                  >
                    <div className="history-main">
                      <span className="history-label">
                        {entry.isSsr ? `★ ${entry.label}` : entry.label}
                      </span>
                      <div className="history-meta">
                        <span>{formatTime(entry.timestamp)}</span>
                        <span className={`rank-tag ${entry.isSsr ? 'ssr' : ''}`}>
                          {entry.effectRank}
                        </span>
                      </div>
                    </div>
                    {canExclude && (
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={isBusy}
                        onClick={() => onExcludeById(entry.itemId)}
                      >
                        除外
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </aside>
  );
};
