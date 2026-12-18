import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlConsole } from './components/ControlConsole';
import { EffectOverlays } from './components/EffectOverlays';
import { SkipForwardIcon } from './components/Icons';
import { ParticleCanvas } from './components/ParticleCanvas';
import { ResultModal } from './components/ResultModal';
import { RouletteWheel } from './components/RouletteWheel';
import { TopBar } from './components/TopBar';
import {
  createItemId,
  getAutoSegmentColor,
  materializePresetItems,
} from './data/presets';
import { audioEngine } from './engine/audio';
import {
  buildWheelSegments,
  createSpinPlan,
  getChargeRank,
  getSegmentAtWheelAngle,
  MAX_ITEMS,
  MIN_ENABLED_ITEMS,
} from './engine/lottery';
import {
  loadPersistedState,
  MAX_HISTORY,
  parseImportJson,
  savePersistedState,
  serializeExportJson,
} from './engine/storage';
import type {
  AppSettings,
  ChargeRank,
  CutinTier,
  DopagakiLevel,
  HistoryEntry,
  RouletteItem,
  RoulettePreset,
  SpinPhase,
  SpinPlan,
} from './types/roulette';

const CHARGE_META: Record<ChargeRank, { color: string; bg: string; label: string }> = {
  blue: { color: '#22D3EE', bg: '#22D3EE', label: 'CHARGE LV.1 // BLUE' },
  green: { color: '#22C55E', bg: '#22C55E', label: 'CHARGE LV.2 // GREEN' },
  red: { color: '#FF2E63', bg: '#FF2E63', label: 'CHARGE LV.3 // RED HOT' },
  gold: { color: '#FFB800', bg: '#FFB800', label: 'CHARGE LV.4 // GOLD' },
  rainbow: {
    color: '#FFFFFF',
    bg: 'linear-gradient(90deg, #FF2E63, #FFB800, #22C55E, #22D3EE, #A855F7)',
    label: 'MAX OVERDRIVE // RAINBOW!!',
  },
};

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

function easeOutBackSoft(t: number): number {
  const c1 = 1.1;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export const App: React.FC = () => {
  const initialLoad = useMemo(() => loadPersistedState(), []);

  const [items, setItems] = useState<RouletteItem[]>(initialLoad.state.items);
  const [customPresets, setCustomPresets] = useState<RoulettePreset[]>(
    initialLoad.state.customPresets
  );
  const [history, setHistory] = useState<HistoryEntry[]>(initialLoad.state.history);
  const [settings, setSettings] = useState<AppSettings>(initialLoad.state.settings);
  const [notice, setNotice] = useState<{ type: 'error' | 'info'; text: string } | null>(
    initialLoad.warning ? { type: 'error', text: initialLoad.warning } : null
  );

  // Spin & HUD state
  const [phase, setPhase] = useState<SpinPhase>('IDLE');
  const [wheelAngle, setWheelAngle] = useState<number>(0);
  const [chargeLevel, setChargeLevel] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [feverGauge, setFeverGauge] = useState<number>(0);
  const [feverRemaining, setFeverRemaining] = useState<number>(0);

  // Visual effect state
  const [senbareVisible, setSenbareVisible] = useState(false);
  const [puchunStage, setPuchunStage] = useState<'hidden' | 'dark' | 'reveal'>('hidden');
  const [cutinVisible, setCutinVisible] = useState(false);
  const [cutinTier, setCutinTier] = useState<CutinTier>('none');
  const [cutinText, setCutinText] = useState('');
  const [feverBannerText, setFeverBannerText] = useState<string | null>(null);
  const [heartbeatZoom, setHeartbeatZoom] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [pointerTick, setPointerTick] = useState(false);
  const [particleBurst, setParticleBurst] = useState<{ key: number; isSsr: boolean }>({
    key: 0,
    isSsr: false,
  });
  const [activeResult, setActiveResult] = useState<{
    winner: RouletteItem;
    plan: SpinPlan;
  } | null>(null);

  // Refs for cancellation-safe FSM & animation
  const wheelAngleRef = useRef(0);
  const phaseRef = useRef<SpinPhase>('IDLE');
  const activePlanRef = useRef<SpinPlan | null>(null);
  const runIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const rafRef = useRef<number | null>(null);
  const chargeIntervalRef = useRef<number | null>(null);
  const chargeLevelRef = useRef(0);
  const lastChargeRankRef = useRef<ChargeRank>('blue');
  const lastPegIdRef = useRef<string | null>(null);
  const pointerTickTimerRef = useRef<number | null>(null);
  const spaceChargingRef = useRef(false);

  const segments = useMemo(() => buildWheelSegments(items), [items]);
  const enabledCount = segments.length;
  const excludedCount = items.length - enabledCount;
  const ssrProbability = useMemo(() => {
    return segments
      .filter((s) => s.item.isSsr)
      .reduce((acc, s) => acc + s.probability * 100, 0);
  }, [segments]);

  const canSpin = enabledCount >= MIN_ENABLED_ITEMS;
  const isSpinningPhase =
    phase === 'PRE_NOTICE' ||
    phase === 'SPINNING' ||
    phase === 'SLOWDOWN' ||
    phase === 'FAKE_STOP' ||
    phase === 'REVIVAL_SPIN';
  const isBusy = phase !== 'IDLE' && phase !== 'RESULT';
  const chargeRank = getChargeRank(chargeLevel);

  // Keep refs synced
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Audio settings sync
  useEffect(() => {
    audioEngine.setMuted(settings.muted);
    audioEngine.setVolume(settings.volume);
  }, [settings.muted, settings.volume]);

  // Persist to localStorage
  useEffect(() => {
    savePersistedState({
      schemaVersion: 1,
      items,
      customPresets,
      history,
      settings,
    });
  }, [items, customPresets, history, settings]);

  const clearScheduledWork = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const schedule = useCallback((fn: () => void, ms: number, runId: number) => {
    const id = window.setTimeout(() => {
      if (runIdRef.current !== runId) return;
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  const triggerShake = useCallback(
    (runId: number) => {
      if (settings.safeMode) return;
      setShaking(false);
      window.requestAnimationFrame(() => {
        if (runIdRef.current !== runId) return;
        setShaking(true);
        schedule(() => setShaking(false), 380, runId);
      });
    },
    [settings.safeMode, schedule]
  );

  const triggerPointerBounce = useCallback(() => {
    setPointerTick(true);
    if (pointerTickTimerRef.current !== null) {
      window.clearTimeout(pointerTickTimerRef.current);
    }
    pointerTickTimerRef.current = window.setTimeout(() => {
      setPointerTick(false);
    }, 65);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearScheduledWork();
      if (chargeIntervalRef.current !== null) {
        window.clearInterval(chargeIntervalRef.current);
      }
      if (pointerTickTimerRef.current !== null) {
        window.clearTimeout(pointerTickTimerRef.current);
      }
    };
  }, [clearScheduledWork]);

  const resetVisualOverlays = useCallback(() => {
    setSenbareVisible(false);
    setPuchunStage('hidden');
    setCutinVisible(false);
    setHeartbeatZoom(false);
    setShaking(false);
  }, []);

  const completeSpin = useCallback(
    (plan: SpinPlan) => {
      clearScheduledWork();
      resetVisualOverlays();

      wheelAngleRef.current = plan.targetAngleRad;
      setWheelAngle(plan.targetAngleRad);
      setPhase('RESULT');
      activePlanRef.current = null;

      if (plan.winner.isSsr) {
        audioEngine.playWinSsr();
      } else {
        audioEngine.playWinNormal();
      }

      setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: plan.winner.isSsr }));

      setCombo((c) => c + 1);
      if (feverRemaining > 0) {
        const nextRem = Math.max(0, feverRemaining - 1);
        setFeverRemaining(nextRem);
        setFeverGauge(nextRem > 0 ? 100 : 0);
      } else {
        const gain = plan.winner.isSsr ? 50 : settings.level === 3 ? 30 : 22;
        const nextGauge = feverGauge + gain;
        if (nextGauge >= 100) {
          setFeverGauge(100);
          setFeverRemaining(3);
          setFeverBannerText('FEVER TIME 突入!!（3スピン継続）');
          window.setTimeout(() => setFeverBannerText(null), 2200);
        } else {
          setFeverGauge(nextGauge);
        }
      }

      const entry: HistoryEntry = {
        id: `hist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        itemId: plan.winner.id,
        label: plan.winner.label,
        isSsr: plan.winner.isSsr,
        effectRank: plan.effectRank,
        excluded: settings.autoExclude,
      };
      setHistory((prev) => [entry, ...prev].slice(0, MAX_HISTORY));

      if (settings.autoExclude) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === plan.winner.id ? { ...item, enabled: false } : item
          )
        );
      }

      setActiveResult({ winner: plan.winner, plan });
    },
    [
      clearScheduledWork,
      resetVisualOverlays,
      feverRemaining,
      feverGauge,
      settings.autoExclude,
      settings.level,
    ]
  );

  const runWheelAnimation = useCallback(
    (
      fromAngle: number,
      toAngle: number,
      durationMs: number,
      easingFn: (t: number) => number,
      runId: number,
      onProgress: (t: number, angle: number) => void,
      onDone: () => void
    ) => {
      const startTime = performance.now();
      let prevAngle = fromAngle;

      const step = (now: number) => {
        if (runIdRef.current !== runId) return;
        const rawT = Math.min(1, (now - startTime) / durationMs);
        const eased = easingFn(rawT);
        const current = fromAngle + (toAngle - fromAngle) * eased;

        const speed = Math.abs(current - prevAngle);
        prevAngle = current;

        wheelAngleRef.current = current;
        setWheelAngle(current);

        // Peg tick detection
        const seg = getSegmentAtWheelAngle(segments, current);
        if (seg && seg.item.id !== lastPegIdRef.current) {
          lastPegIdRef.current = seg.item.id;
          audioEngine.playPegTick(Math.min(1, speed * 5.5));
          triggerPointerBounce();
        }

        onProgress(rawT, current);

        if (rawT < 1) {
          rafRef.current = window.requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          onDone();
        }
      };

      rafRef.current = window.requestAnimationFrame(step);
    },
    [segments, triggerPointerBounce]
  );

  const launchSpin = useCallback(
    (finalChargeLevel: number) => {
      if (!canSpin) return;
      if (phaseRef.current !== 'IDLE' && phaseRef.current !== 'CHARGING' && phaseRef.current !== 'RESULT') {
        return;
      }

      audioEngine.unlock();
      clearScheduledWork();
      resetVisualOverlays();
      setActiveResult(null);

      const runId = runIdRef.current + 1;
      runIdRef.current = runId;

      const plan = createSpinPlan({
        items,
        currentAngleRad: wheelAngleRef.current,
        chargeLevel: finalChargeLevel,
        level: settings.level,
        feverActive: feverRemaining > 0,
      });
      activePlanRef.current = plan;
      lastPegIdRef.current = getSegmentAtWheelAngle(segments, wheelAngleRef.current)?.item.id ?? null;

      const startMainSpin = () => {
        if (runIdRef.current !== runId) return;
        setPhase('SPINNING');

        const mainTarget = plan.revival && plan.fakeStopAngleRad !== null
          ? plan.fakeStopAngleRad
          : plan.targetAngleRad;

        const totalDuration =
          settings.level === 1 ? 2600 : settings.level === 3 ? 3500 : 3800;

        let slowdownEntered = false;
        let cutinFired = false;
        let lastHeartbeatTime = 0;

        runWheelAnimation(
          plan.startAngleRad,
          mainTarget,
          totalDuration,
          easeOutQuint,
          runId,
          (t) => {
            if (!slowdownEntered && t >= 0.44) {
              slowdownEntered = true;
              setPhase('SLOWDOWN');
            }
            if (!cutinFired && t >= 0.48 && plan.cutinTier !== 'none') {
              cutinFired = true;
              setCutinTier(plan.cutinTier);
              setCutinText(plan.cutinText);
              setCutinVisible(true);
              audioEngine.playCutin(plan.cutinTier);
              if (
                plan.cutinTier === 'red' ||
                plan.cutinTier === 'gold' ||
                plan.cutinTier === 'rainbow'
              ) {
                triggerShake(runId);
              }
              schedule(() => setCutinVisible(false), 980, runId);
            }
            if (plan.heartbeatSlowdown && t >= 0.62 && t < 0.96) {
              setHeartbeatZoom(true);
              const now = performance.now();
              if (now - lastHeartbeatTime > 520) {
                lastHeartbeatTime = now;
                audioEngine.playHeartbeat();
              }
            }
          },
          () => {
            setHeartbeatZoom(false);
            if (plan.revival && plan.fakeStopAngleRad !== null) {
              setPhase('FAKE_STOP');
              schedule(
                () => {
                  setPhase('REVIVAL_SPIN');
                  setCutinTier('rainbow');
                  setCutinText('まだだ!! 復活逆転!!');
                  setCutinVisible(true);
                  audioEngine.playRevival();
                  triggerShake(runId);
                  schedule(() => setCutinVisible(false), 950, runId);

                  runWheelAnimation(
                    plan.fakeStopAngleRad!,
                    plan.targetAngleRad,
                    1080,
                    easeOutBackSoft,
                    runId,
                    () => {},
                    () => completeSpin(plan)
                  );
                },
                880,
                runId
              );
            } else {
              completeSpin(plan);
            }
          }
        );
      };

      // PRE_NOTICE phase (Puchun / Senbare)
      if (plan.puchun) {
        setPhase('PRE_NOTICE');
        setPuchunStage('dark');
        audioEngine.playPuchun();
        schedule(
          () => {
            setPuchunStage('reveal');
            audioEngine.playPuchunReveal();
            triggerShake(runId);
          },
          520,
          runId
        );
        schedule(
          () => {
            setPuchunStage('hidden');
            startMainSpin();
          },
          1220,
          runId
        );
      } else if (plan.senbare) {
        setPhase('PRE_NOTICE');
        setSenbareVisible(true);
        audioEngine.playSenbare();
        triggerShake(runId);
        schedule(() => setSenbareVisible(false), 1150, runId);
        schedule(startMainSpin, 420, runId);
      } else {
        startMainSpin();
      }
    },
    [
      canSpin,
      clearScheduledWork,
      resetVisualOverlays,
      items,
      settings.level,
      feverRemaining,
      segments,
      runWheelAnimation,
      triggerShake,
      schedule,
      completeSpin,
    ]
  );

  const handleSkip = useCallback(() => {
    const plan = activePlanRef.current;
    if (!plan) return;
    runIdRef.current += 1;
    completeSpin(plan);
  }, [completeSpin]);

  // Hold-to-charge handlers
  const beginCharge = useCallback(() => {
    if (!canSpin || phaseRef.current !== 'IDLE') return;
    audioEngine.unlock();
    setPhase('CHARGING');
    chargeLevelRef.current = 8;
    lastChargeRankRef.current = 'blue';
    setChargeLevel(8);
    audioEngine.playChargeTick(8);

    if (chargeIntervalRef.current !== null) {
      window.clearInterval(chargeIntervalRef.current);
    }
    chargeIntervalRef.current = window.setInterval(() => {
      const next = Math.min(100, chargeLevelRef.current + 4);
      chargeLevelRef.current = next;
      setChargeLevel(next);

      const rank = getChargeRank(next);
      if (rank !== lastChargeRankRef.current) {
        lastChargeRankRef.current = rank;
        audioEngine.playChargeRankUp(rank);
      } else if (next < 100 && next % 8 === 0) {
        audioEngine.playChargeTick(next);
      }
    }, 45);
  }, [canSpin]);

  const releaseCharge = useCallback(() => {
    if (chargeIntervalRef.current !== null) {
      window.clearInterval(chargeIntervalRef.current);
      chargeIntervalRef.current = null;
    }
    if (phaseRef.current !== 'CHARGING') return;
    const finalCharge = chargeLevelRef.current;
    setChargeLevel(0);
    chargeLevelRef.current = 0;
    launchSpin(finalCharge);
  }, [launchSpin]);

  useEffect(() => {
    const onGlobalPointerUp = () => {
      if (phaseRef.current === 'CHARGING') {
        releaseCharge();
      }
    };
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerUp);
    return () => {
      window.removeEventListener('pointerup', onGlobalPointerUp);
      window.removeEventListener('pointercancel', onGlobalPointerUp);
    };
  }, [releaseCharge]);

  // Global keyboard shortcuts
  useEffect(() => {
    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return;

      if (e.key === 'Escape' && activeResult) {
        e.preventDefault();
        setActiveResult(null);
        setPhase('IDLE');
        return;
      }

      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, muted: !prev.muted }));
        return;
      }

      if (e.code === 'Space') {
        if (activeResult) {
          e.preventDefault();
          if (canSpin) {
            launchSpin(0);
          } else {
            setActiveResult(null);
            setPhase('IDLE');
          }
          return;
        }
        if (isSpinningPhase) {
          e.preventDefault();
          handleSkip();
          return;
        }
        if (phaseRef.current === 'IDLE' && !e.repeat && canSpin) {
          e.preventDefault();
          spaceChargingRef.current = true;
          beginCharge();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceChargingRef.current) {
        e.preventDefault();
        spaceChargingRef.current = false;
        releaseCharge();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeResult, canSpin, isSpinningPhase, launchSpin, handleSkip, beginCharge, releaseCharge]);

  // Item & preset mutations
  const handleAddItem = (label: string) => {
    if (items.length >= MAX_ITEMS) return;
    audioEngine.unlock();
    audioEngine.playItemAdd();
    setItems((prev) => [
      ...prev,
      {
        id: createItemId(),
        label: label.slice(0, 40),
        weight: 1,
        isSsr: false,
        color: getAutoSegmentColor(prev.length, false),
        enabled: true,
      },
    ]);
  };

  const handleUpdateItem = (id: string, patch: Partial<RouletteItem>) => {
    audioEngine.playUiClick();
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    audioEngine.playUiClick();
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleDeleteItem = (id: string) => {
    audioEngine.playUiClick();
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRestoreExcluded = () => {
    audioEngine.playItemAdd();
    setItems((prev) => prev.map((item) => ({ ...item, enabled: true })));
  };

  const handleApplyBulkItems = (nextItems: RouletteItem[]) => {
    audioEngine.playItemAdd();
    setItems(nextItems);
    setNotice({ type: 'info', text: `${nextItems.length} 件の項目を一括反映しました。` });
  };

  const handleLoadPreset = (preset: RoulettePreset) => {
    audioEngine.playItemAdd();
    setItems(materializePresetItems(preset));
    setNotice({ type: 'info', text: `プリセット「${preset.name}」を読み込みました。` });
  };

  const handleSaveCustomPreset = (name: string) => {
    audioEngine.playItemAdd();
    const newPreset: RoulettePreset = {
      id: `preset-${Date.now().toString(36)}`,
      name: name.slice(0, 40),
      builtin: false,
      items: items.map(({ label, weight, isSsr, color }) => ({
        label,
        weight,
        isSsr,
        color,
      })),
    };
    setCustomPresets((prev) => [newPreset, ...prev].slice(0, 30));
    setNotice({ type: 'info', text: `カスタムプリセット「${newPreset.name}」を保存しました。` });
  };

  const handleDeleteCustomPreset = (id: string) => {
    audioEngine.playUiClick();
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleExcludeById = (itemId: string) => {
    audioEngine.playUiClick();
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, enabled: false } : item))
    );
  };

  const handleExportJson = () => {
    const json = serializeExportJson(items, customPresets);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dopagaki-roulette-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ type: 'info', text: 'JSON ファイルをエクスポートしました。' });
  };

  const handleImportJsonText = (rawText: string) => {
    const parsed = parseImportJson(rawText);
    if (!parsed.ok) {
      setNotice({ type: 'error', text: parsed.error });
      return;
    }
    audioEngine.playItemAdd();
    setItems(parsed.items);
    if (parsed.customPresets.length > 0) {
      setCustomPresets(parsed.customPresets);
    }
    setNotice({
      type: 'info',
      text: `${parsed.items.length} 件の項目をインポートしました。`,
    });
  };

  const chargeStyle = CHARGE_META[chargeRank];
  const spinMainText =
    phase === 'CHARGING'
      ? chargeLevel >= 92
        ? 'RAINBOW MAX!!'
        : `CHARGING ${chargeLevel}%`
      : isSpinningPhase
      ? 'SPINNING...'
      : 'PUSH / SPIN';

  const spinSubText =
    phase === 'CHARGING'
      ? chargeStyle.label
      : isSpinningPhase
      ? 'Spaceキーまたは右ボタンでスキップ可能'
      : 'クリック即回転 / 長押しでチャージ昇格';

  const shellClasses = [
    'app-shell',
    settings.level === 3 ? 'level-3' : '',
    feverRemaining > 0 ? 'fever-active' : '',
    settings.safeMode ? 'safe-mode' : '',
    shaking ? 'shaking' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClasses}>
      <TopBar
        settings={settings}
        feverRemaining={feverRemaining}
        onChangeLevel={(level: DopagakiLevel) => {
          audioEngine.unlock();
          audioEngine.playUiClick();
          setSettings((prev) => ({ ...prev, level }));
        }}
        onToggleSafeMode={() => {
          audioEngine.playUiClick();
          setSettings((prev) => ({ ...prev, safeMode: !prev.safeMode }));
        }}
        onToggleMute={() => {
          setSettings((prev) => ({ ...prev, muted: !prev.muted }));
        }}
        onChangeVolume={(volume: number) => {
          setSettings((prev) => ({ ...prev, volume, muted: volume === 0 ? true : false }));
        }}
      />

      {settings.level === 3 && (
        <div className="ticker-bar" aria-hidden="true">
          <div className="ticker-track">
            DOPAGAKI OVERDRIVE ACTIVE // SSR期待度連動システム稼働中 // 長押しチャージで虹昇格を狙え // FEVER TIME 継続中テンションMAX // DOPAGAKI OVERDRIVE ACTIVE //
          </div>
        </div>
      )}

      <main className="workspace">
        <section className="stage" aria-label="ルーレットステージ">
          <ParticleCanvas
            burstKey={particleBurst.key}
            isSsr={particleBurst.isSsr}
            level={settings.level}
            safeMode={settings.safeMode}
          />

          <div className="hud-bar">
            <div className="hud-box">
              <span className="hud-label">COMBO</span>
              <span className="hud-value combo">{String(combo).padStart(2, '0')}</span>
            </div>

            <div className={`hud-box ${feverRemaining > 0 ? 'fever-lit' : ''}`}>
              <div className="fever-head">
                <span className="hud-label">
                  {feverRemaining > 0 ? `FEVER TIME (残り${feverRemaining})` : 'FEVER GAUGE'}
                </span>
                <span className="fever-pct">{feverGauge}%</span>
              </div>
              <div
                className="fever-track"
                role="progressbar"
                aria-label="FEVERゲージ"
                aria-valuenow={feverGauge}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className={`fever-fill ${feverGauge >= 100 ? 'max' : ''}`}
                  style={{ width: `${feverGauge}%` }}
                />
              </div>
            </div>

            <div className="hud-box">
              <span className="hud-label">SSR 確率</span>
              <span className="hud-value ssr">
                {ssrProbability > 0 ? `${ssrProbability.toFixed(1)}%` : 'OFF'}
              </span>
            </div>
          </div>

          <RouletteWheel
            segments={segments}
            wheelAngle={wheelAngle}
            phase={phase}
            chargeRank={chargeRank}
            senbareGlow={senbareVisible}
            feverActive={feverRemaining > 0}
            heartbeatZoom={heartbeatZoom}
            pointerTick={pointerTick}
            safeMode={settings.safeMode}
            excludedCount={excludedCount}
            onRestoreExcluded={handleRestoreExcluded}
          />

          <div className="stage-actions">
            <div className="spin-row">
              <button
                type="button"
                className={`spin-btn ${phase === 'CHARGING' ? `charging rank-${chargeRank}` : ''}`}
                disabled={!canSpin || isSpinningPhase}
                aria-busy={isSpinningPhase}
                onPointerDown={beginCharge}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && phase === 'IDLE' && canSpin) {
                    e.preventDefault();
                    launchSpin(0);
                  }
                }}
              >
                <div
                  className="spin-charge-fill"
                  style={{
                    width: `${chargeLevel}%`,
                    background: chargeStyle.bg,
                  }}
                />
                <span className="spin-main-text">{spinMainText}</span>
                <span className="spin-sub-text">{spinSubText}</span>
              </button>

              {isSpinningPhase && (
                <button
                  type="button"
                  className="skip-btn"
                  onClick={handleSkip}
                >
                  <SkipForwardIcon size={16} />
                  <span>スキップ</span>
                </button>
              )}
            </div>

            <div className={`stage-hint ${!canSpin ? 'error' : ''}`}>
              {!canSpin
                ? '有効項目を2件以上にしてください'
                : 'ショートカット: Space長押しでチャージ / 回転中Spaceでスキップ / Mでミュート'}
            </div>
          </div>
        </section>

        <ControlConsole
          items={items}
          customPresets={customPresets}
          history={history}
          autoExclude={settings.autoExclude}
          isBusy={isBusy}
          notice={notice}
          onDismissNotice={() => setNotice(null)}
          onToggleAutoExclude={() => {
            audioEngine.playUiClick();
            setSettings((prev) => ({ ...prev, autoExclude: !prev.autoExclude }));
          }}
          onAddItem={handleAddItem}
          onUpdateItem={handleUpdateItem}
          onMoveItem={handleMoveItem}
          onDeleteItem={handleDeleteItem}
          onRestoreExcluded={handleRestoreExcluded}
          onApplyBulkItems={handleApplyBulkItems}
          onLoadPreset={handleLoadPreset}
          onSaveCustomPreset={handleSaveCustomPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onClearHistory={() => {
            audioEngine.playUiClick();
            setHistory([]);
          }}
          onExcludeById={handleExcludeById}
          onExportJson={handleExportJson}
          onImportJsonText={handleImportJsonText}
        />
      </main>

      <EffectOverlays
        senbareVisible={senbareVisible}
        puchunStage={puchunStage}
        cutinVisible={cutinVisible}
        cutinTier={cutinTier}
        cutinText={cutinText}
        feverBannerText={feverBannerText}
      />

      {activeResult && phase === 'RESULT' && (
        <ResultModal
          winner={activeResult.winner}
          effectRank={activeResult.plan.effectRank}
          combo={combo}
          feverGauge={feverGauge}
          canSpinAgain={canSpin}
          canExcludeWinner={
            Boolean(items.find((i) => i.id === activeResult.winner.id && i.enabled))
          }
          onSpinAgain={() => launchSpin(0)}
          onExcludeAndClose={() => {
            handleExcludeById(activeResult.winner.id);
            setActiveResult(null);
            setPhase('IDLE');
          }}
          onClose={() => {
            setActiveResult(null);
            setPhase('IDLE');
          }}
        />
      )}
    </div>
  );
};

export default App;
