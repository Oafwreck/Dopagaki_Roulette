import React from 'react';
import type { AppSettings, DopagakiLevel } from '../types/roulette';
import { BoltIcon, ShieldIcon, VolumeMutedIcon, VolumeOnIcon } from './Icons';

interface TopBarProps {
  settings: AppSettings;
  feverRemaining: number;
  onChangeLevel: (level: DopagakiLevel) => void;
  onToggleSafeMode: () => void;
  onToggleMute: () => void;
  onChangeVolume: (volume: number) => void;
}

const LEVELS: { value: DopagakiLevel; label: string }[] = [
  { value: 1, label: 'Lv.1 ライト' },
  { value: 2, label: 'Lv.2 ドパガキ' },
  { value: 3, label: 'Lv.3 脳破壊' },
];

export const TopBar: React.FC<TopBarProps> = ({
  settings,
  feverRemaining,
  onChangeLevel,
  onToggleSafeMode,
  onToggleMute,
  onChangeVolume,
}) => {
  const volumePercent = Math.round(settings.volume * 100);

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <BoltIcon size={16} />
        </div>
        <span className="brand-title">DOPAGAKI ROULETTE</span>
        {feverRemaining > 0 && (
          <span className="fever-pill">FEVER 残り{feverRemaining}回</span>
        )}
      </div>

      <div className="topbar-controls">
        <div className="level-group" role="radiogroup" aria-label="ドパガキ度">
          {LEVELS.map((lv) => (
            <button
              key={lv.value}
              type="button"
              role="radio"
              aria-checked={settings.level === lv.value}
              data-level={lv.value}
              className="level-btn"
              onClick={() => onChangeLevel(lv.value)}
            >
              {lv.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`icon-toggle ${settings.safeMode ? 'safe-active' : ''}`}
          aria-pressed={settings.safeMode}
          onClick={onToggleSafeMode}
          title="点滅・激しい揺れ軽減（セーフモード）"
        >
          <ShieldIcon size={16} />
          <span>{settings.safeMode ? 'セーフ: ON' : 'セーフ: OFF'}</span>
        </button>

        <button
          type="button"
          className={`icon-toggle ${settings.muted ? 'mute-active' : ''}`}
          aria-pressed={settings.muted}
          aria-label="ミュート切替"
          onClick={onToggleMute}
          title="ミュート切替（Mキー）"
        >
          {settings.muted ? <VolumeMutedIcon size={16} /> : <VolumeOnIcon size={16} />}
          <span>{settings.muted ? 'ミュート' : '音ON'}</span>
        </button>

        <div className="vol-wrap" aria-label="音量調整">
          <input
            type="range"
            className="vol-slider"
            min={0}
            max={100}
            value={volumePercent}
            aria-label="音量"
            aria-valuetext={`${volumePercent}%`}
            onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
          />
          <span className="vol-value">{volumePercent}%</span>
        </div>
      </div>
    </header>
  );
};
