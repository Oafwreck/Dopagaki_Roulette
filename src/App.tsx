import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ControlConsole } from './components/ControlConsole';
import { EffectOverlays } from './components/EffectOverlays';
import { GachaPortal } from './components/GachaPortal';
import { SkipForwardIcon } from './components/Icons';
import { ParticleCanvas } from './components/ParticleCanvas';
import { ResultModal } from './components/ResultModal';
import { TenPullGrid } from './components/TenPullGrid';
import { TopBar } from './components/TopBar';
import {
  createItemId,
  getAutoSegmentColor,
  materializePresetItems,
} from './data/presets';
import { audioEngine } from './engine/audio';
import {
  createGachaPlan,
  getActiveItems,
  getChargeRank,
  MAX_ITEMS,
  MIN_ENABLED_ITEMS,
  TEN_PULL_COUNT,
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
  GachaPhase,
  GachaPlan,
  GachaPullSlot,
  HistoryEntry,
  OrbTier,
  PullMode,
  RouletteItem,
  RoulettePreset,
} from './types/roulette';

const CHARGE_META: Record<ChargeRank, { bg: string; label: string }> = {
  blue: { bg: '#22D3EE', label: 'CHARGE LV.1 // BLUE' },
  green: { bg: '#22C55E', label: 'CHARGE LV.2 // GREEN' },
  red: { bg: '#FF2E63', label: 'CHARGE LV.3 // RED HOT' },
  gold: { bg: '#FFB800', label: 'CHARGE LV.4 // GOLD' },
  rainbow: {
    bg: 'linear-gradient(90deg, #FF2E63, #FFB800, #22C55E, #22D3EE, #A855F7)',
    label: 'MAX OVERDRIVE // RAINBOW!!',
  },
};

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

  // Gacha FSM & HUD state
  const [phase, setPhase] = useState<GachaPhase>('IDLE');
  const [chargingMode, setChargingMode] = useState<PullMode>('single');
  const [chargeLevel, setChargeLevel] = useState<number>(0);
  const [combo, setCombo] = useState<number>(0);
  const [feverGauge, setFeverGauge] = useState<number>(0);
  const [feverRemaining, setFeverRemaining] = useState<number>(0);

  // Active summoning visuals
  const [currentOrb, setCurrentOrb] = useState<OrbTier | null>(null);
  const [fakeItem, setFakeItem] = useState<RouletteItem | null>(null);
  const [tenSlots, setTenSlots] = useState<GachaPullSlot[]>([]);
  const [promotingSlotIndex, setPromotingSlotIndex] = useState<number | null>(null);
  const [senbareVisible, setSenbareVisible] = useState(false);
  const [puchunStage, setPuchunStage] = useState<'hidden' | 'dark' | 'reveal'>('hidden');
  const [cutinVisible, setCutinVisible] = useState(false);
  const [cutinTier, setCutinTier] = useState<CutinTier>('none');
  const [cutinText, setCutinText] = useState('');
  const [feverBannerText, setFeverBannerText] = useState<string | null>(null);
  const [shaking, setShaking] = useState(false);
  const [particleBurst, setParticleBurst] = useState<{ key: number; isSsr: boolean }>({
    key: 0,
    isSsr: false,
  });
  const [activeSingleResult, setActiveSingleResult] = useState<{
    winner: RouletteItem;
    plan: GachaPlan;
  } | null>(null);

  // Refs for cancellation-safe FSM
  const phaseRef = useRef<GachaPhase>('IDLE');
  const activePlanRef = useRef<GachaPlan | null>(null);
  const runIdRef = useRef(0);
  const committedRunIdRef = useRef<number>(-1);
  const timersRef = useRef<number[]>([]);
  const chargeIntervalRef = useRef<number | null>(null);
  const chargeLevelRef = useRef(0);
  const chargingModeRef = useRef<PullMode>('single');
  const lastChargeRankRef = useRef<ChargeRank>('blue');
  const spaceChargingRef = useRef(false);

  const activeItems = useMemo(() => getActiveItems(items), [items]);
  const enabledCount = activeItems.length;
  const excludedCount = items.length - enabledCount;
  const totalWeight = useMemo(
    () => activeItems.reduce((sum, item) => sum + item.weight, 0),
    [activeItems]
  );
  const ssrProbability = useMemo(() => {
    if (totalWeight <= 0) return 0;
    const ssrWeight = activeItems
      .filter((item) => item.isSsr)
      .reduce((sum, item) => sum + item.weight, 0);
    return (ssrWeight / totalWeight) * 100;
  }, [activeItems, totalWeight]);

  const canPull = enabledCount >= MIN_ENABLED_ITEMS;
  const tenPullLabelCount = settings.autoExclude
    ? Math.min(TEN_PULL_COUNT, enabledCount)
    : TEN_PULL_COUNT;
  const isAnimatingPhase =
    phase === 'PRE_NOTICE' ||
    phase === 'SUMMONING' ||
    phase === 'ORB_IMPACT' ||
    phase === 'ORB_PROMOTING' ||
    phase === 'FAKE_REVEAL' ||
    phase === 'REVIVAL';
  const isBusy = phase !== 'IDLE' && phase !== 'RESULT' && phase !== 'TEN_PULL_GRID';
  const chargeRank = getChargeRank(chargeLevel);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    audioEngine.setMuted(settings.muted);
    audioEngine.setVolume(settings.volume);
  }, [settings.muted, settings.volume]);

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

  useEffect(() => {
    return () => {
      clearScheduledWork();
      if (chargeIntervalRef.current !== null) {
        window.clearInterval(chargeIntervalRef.current);
      }
    };
  }, [clearScheduledWork]);

  const resetVisualOverlays = useCallback(() => {
    setSenbareVisible(false);
    setPuchunStage('hidden');
    setCutinVisible(false);
    setShaking(false);
    setCurrentOrb(null);
    setFakeItem(null);
    setPromotingSlotIndex(null);
  }, []);

  const commitPlanOutcome = useCallback(
    (plan: GachaPlan, runId: number) => {
      if (committedRunIdRef.current === runId) return;
      committedRunIdRef.current = runId;

      setCombo((c) => c + plan.slots.length);
      if (feverRemaining > 0) {
        const nextRem = Math.max(0, feverRemaining - 1);
        setFeverRemaining(nextRem);
        setFeverGauge(nextRem > 0 ? 100 : 0);
      } else {
        const baseGain =
          plan.mode === 'ten'
            ? 45
            : plan.hasSsrWin
            ? 50
            : settings.level === 3
            ? 30
            : 22;
        const ssrBonus = plan.mode === 'ten' ? plan.ssrWinCount * 20 : 0;
        const nextGauge = feverGauge + baseGain + ssrBonus;
        if (nextGauge >= 100) {
          setFeverGauge(100);
          setFeverRemaining(3);
          setFeverBannerText('FEVER TIME 突入!!（3召喚継続）');
          window.setTimeout(() => setFeverBannerText(null), 2200);
        } else {
          setFeverGauge(nextGauge);
        }
      }

      const now = Date.now();
      const newEntries: HistoryEntry[] = plan.slots.map((slot, idx) => ({
        id: `hist-${now.toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now + idx,
        itemId: slot.item.id,
        label: slot.item.label,
        isSsr: slot.item.isSsr,
        effectRank:
          plan.mode === 'ten'
            ? slot.promotesOnReveal
              ? 'PROMOTION'
              : slot.item.isSsr
              ? 'KAKUTEI'
              : 'NORMAL'
            : plan.effectRank,
        excluded: settings.autoExclude,
      }));
      setHistory((prev) => [...newEntries.reverse(), ...prev].slice(0, MAX_HISTORY));

      if (settings.autoExclude) {
        const wonIds = new Set(plan.slots.map((slot) => slot.item.id));
        setItems((prev) =>
          prev.map((item) => (wonIds.has(item.id) ? { ...item, enabled: false } : item))
        );
      }
    },
    [feverRemaining, feverGauge, settings.autoExclude, settings.level]
  );

  const finishSingleResult = useCallback(
    (plan: GachaPlan, runId: number) => {
      clearScheduledWork();
      resetVisualOverlays();
      const winner = plan.slots[0].item;
      setPhase('RESULT');
      activePlanRef.current = null;

      if (winner.isSsr) {
        audioEngine.playWinSsr();
      } else {
        audioEngine.playWinNormal();
      }
      setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: winner.isSsr }));
      commitPlanOutcome(plan, runId);
      setActiveSingleResult({ winner, plan });
    },
    [clearScheduledWork, resetVisualOverlays, commitPlanOutcome]
  );

  const enterTenPullGrid = useCallback(
    (plan: GachaPlan, runId: number, autoRevealAll: boolean) => {
      clearScheduledWork();
      resetVisualOverlays();
      setPhase('TEN_PULL_GRID');
      commitPlanOutcome(plan, runId);

      const preparedSlots = plan.slots.map((slot) => ({
        ...slot,
        revealed: autoRevealAll,
      }));
      setTenSlots(preparedSlots);

      if (autoRevealAll) {
        if (plan.hasSsrWin) {
          audioEngine.playWinSsr();
        } else {
          audioEngine.playWinNormal();
        }
        setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: plan.hasSsrWin }));
      }
    },
    [clearScheduledWork, resetVisualOverlays, commitPlanOutcome]
  );

  const launchSummon = useCallback(
    (mode: PullMode, finalChargeLevel: number) => {
      if (!canPull) return;
      if (
        phaseRef.current !== 'IDLE' &&
        phaseRef.current !== 'CHARGING' &&
        phaseRef.current !== 'RESULT' &&
        phaseRef.current !== 'TEN_PULL_GRID'
      ) {
        return;
      }

      audioEngine.unlock();
      clearScheduledWork();
      resetVisualOverlays();
      setActiveSingleResult(null);
      setTenSlots([]);

      const runId = runIdRef.current + 1;
      runIdRef.current = runId;

      const plan = createGachaPlan({
        items,
        mode,
        autoExclude: settings.autoExclude,
        chargeLevel: finalChargeLevel,
        level: settings.level,
        feverActive: feverRemaining > 0,
      });
      activePlanRef.current = plan;

      const startSummonSequence = () => {
        if (runIdRef.current !== runId) return;
        setPhase('SUMMONING');
        audioEngine.playSummonLaunch();

        if (plan.cutinTier !== 'none' && !plan.singlePromotesOrb && !plan.revival) {
          schedule(
            () => {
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
              schedule(() => setCutinVisible(false), 920, runId);
            },
            260,
            runId
          );
        }

        const summonDuration = settings.level === 1 ? 680 : 980;

        if (plan.mode === 'ten') {
          schedule(() => audioEngine.playTenPullShower(plan.slots.length), 240, runId);
          schedule(() => enterTenPullGrid(plan, runId, false), summonDuration + 320, runId);
          return;
        }

        // Single-pull orb drop -> optional promotion / revival -> hologram card result
        const slot = plan.slots[0];
        schedule(
          () => {
            setPhase('ORB_IMPACT');
            setCurrentOrb(slot.initialOrb);
            audioEngine.playOrbImpact(slot.initialOrb);
            triggerShake(runId);

            if (plan.singlePromotesOrb) {
              schedule(
                () => {
                  setPhase('ORB_PROMOTING');
                  setCurrentOrb('rainbow');
                  setCutinTier('rainbow');
                  setCutinText('大昇格!! 虹オーブ変化!!');
                  setCutinVisible(true);
                  audioEngine.playOrbPromote();
                  triggerShake(runId);
                  schedule(() => setCutinVisible(false), 920, runId);
                  schedule(() => finishSingleResult(plan, runId), 1120, runId);
                },
                840,
                runId
              );
            } else if (plan.revival && plan.fakeItem) {
              schedule(
                () => {
                  setCurrentOrb(null);
                  setFakeItem(plan.fakeItem);
                  setPhase('FAKE_REVEAL');
                  audioEngine.playCardFlip(false);

                  schedule(
                    () => {
                      setPhase('REVIVAL');
                      setCutinTier('rainbow');
                      setCutinText('まだだ!! 書き換え発動!!');
                      setCutinVisible(true);
                      audioEngine.playRevival();
                      triggerShake(runId);
                      schedule(() => setCutinVisible(false), 880, runId);
                      schedule(() => finishSingleResult(plan, runId), 980, runId);
                    },
                    820,
                    runId
                  );
                },
                720,
                runId
              );
            } else {
              schedule(() => finishSingleResult(plan, runId), settings.level === 1 ? 700 : 980, runId);
            }
          },
          summonDuration,
          runId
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
            startSummonSequence();
          },
          1220,
          runId
        );
      } else if (plan.senbare) {
        setPhase('PRE_NOTICE');
        setSenbareVisible(true);
        audioEngine.playSenbare();
        triggerShake(runId);
        schedule(() => setSenbareVisible(false), 1100, runId);
        schedule(startSummonSequence, 380, runId);
      } else {
        startSummonSequence();
      }
    },
    [
      canPull,
      clearScheduledWork,
      resetVisualOverlays,
      items,
      settings.autoExclude,
      settings.level,
      feverRemaining,
      schedule,
      triggerShake,
      enterTenPullGrid,
      finishSingleResult,
    ]
  );

  const handleSkip = useCallback(() => {
    const plan = activePlanRef.current;
    if (!plan) return;
    const currentRun = runIdRef.current;
    runIdRef.current += 1;
    if (plan.mode === 'ten') {
      enterTenPullGrid(plan, currentRun, true);
    } else {
      finishSingleResult(plan, currentRun);
    }
  }, [enterTenPullGrid, finishSingleResult]);

  // Ten-pull slot interactions
  const handleRevealSlot = useCallback(
    (slotIndex: number) => {
      const target = tenSlots[slotIndex];
      if (!target || target.revealed || promotingSlotIndex === slotIndex) return;
      audioEngine.unlock();

      if (target.promotesOnReveal) {
        const runId = runIdRef.current;
        setPromotingSlotIndex(slotIndex);
        audioEngine.playOrbPromote();
        triggerShake(runId);
        setCutinTier('rainbow');
        setCutinText('昇格!! 虹オーブ変化!!');
        setCutinVisible(true);
        schedule(() => setCutinVisible(false), 760, runId);
        schedule(
          () => {
            setPromotingSlotIndex(null);
            setTenSlots((prev) =>
              prev.map((s) => (s.slotIndex === slotIndex ? { ...s, revealed: true } : s))
            );
            setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: true }));
          },
          480,
          runId
        );
        return;
      }

      audioEngine.playCardFlip(target.item.isSsr);
      setTenSlots((prev) =>
        prev.map((s) => (s.slotIndex === slotIndex ? { ...s, revealed: true } : s))
      );
      if (target.item.isSsr) {
        setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: true }));
      }
    },
    [tenSlots, promotingSlotIndex, schedule, triggerShake]
  );

  const handleRevealAllSlots = useCallback(() => {
    const unrevealed = tenSlots.filter((s) => !s.revealed);
    if (unrevealed.length === 0) return;
    audioEngine.unlock();
    const hasPromo = unrevealed.some((s) => s.promotesOnReveal);
    const hasSsr = unrevealed.some((s) => s.item.isSsr);

    setPromotingSlotIndex(null);
    setTenSlots((prev) => prev.map((s) => ({ ...s, revealed: true })));

    if (hasPromo) {
      audioEngine.playOrbPromote();
      triggerShake(runIdRef.current);
      setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: true }));
    } else if (hasSsr) {
      audioEngine.playWinSsr();
      setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: true }));
    } else {
      audioEngine.playWinNormal();
      setParticleBurst((prev) => ({ key: prev.key + 1, isSsr: false }));
    }
  }, [tenSlots, triggerShake]);

  // Hold-to-charge handlers (supports both single and 10-pull)
  const beginCharge = useCallback(
    (mode: PullMode) => {
      if (!canPull) return;
      if (phaseRef.current !== 'IDLE' && phaseRef.current !== 'TEN_PULL_GRID') return;

      audioEngine.unlock();
      setChargingMode(mode);
      chargingModeRef.current = mode;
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
    },
    [canPull]
  );

  const releaseCharge = useCallback(() => {
    if (chargeIntervalRef.current !== null) {
      window.clearInterval(chargeIntervalRef.current);
      chargeIntervalRef.current = null;
    }
    if (phaseRef.current !== 'CHARGING') return;
    const finalCharge = chargeLevelRef.current;
    const mode = chargingModeRef.current;
    setChargeLevel(0);
    chargeLevelRef.current = 0;
    launchSummon(mode, finalCharge);
  }, [launchSummon]);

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

      if (e.key === 'Escape') {
        if (activeSingleResult) {
          e.preventDefault();
          setActiveSingleResult(null);
          setPhase('IDLE');
          return;
        }
        if (phaseRef.current === 'TEN_PULL_GRID') {
          e.preventDefault();
          setTenSlots([]);
          setPhase('IDLE');
          return;
        }
      }

      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setSettings((prev) => ({ ...prev, muted: !prev.muted }));
        return;
      }

      if (e.code === 'Space') {
        if (activeSingleResult) {
          e.preventDefault();
          if (canPull) {
            launchSummon('single', 0);
          } else {
            setActiveSingleResult(null);
            setPhase('IDLE');
          }
          return;
        }
        if (isAnimatingPhase) {
          e.preventDefault();
          handleSkip();
          return;
        }
        if (phaseRef.current === 'TEN_PULL_GRID') {
          e.preventDefault();
          if (tenSlots.some((s) => !s.revealed)) {
            handleRevealAllSlots();
          } else if (canPull) {
            launchSummon('ten', 0);
          }
          return;
        }
        if (phaseRef.current === 'IDLE' && !e.repeat && canPull) {
          e.preventDefault();
          spaceChargingRef.current = true;
          beginCharge('single');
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
  }, [
    activeSingleResult,
    canPull,
    isAnimatingPhase,
    tenSlots,
    launchSummon,
    handleSkip,
    handleRevealAllSlots,
    beginCharge,
    releaseCharge,
  ]);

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
    a.download = `dopagaki-gacha-${new Date().toISOString().slice(0, 10)}.json`;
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
          setSettings((prev) => ({ ...prev, volume, muted: volume === 0 }));
        }}
      />

      {settings.level === 3 && (
        <div className="ticker-bar" aria-hidden="true">
          <div className="ticker-track">
            DOPAGAKI GACHA OVERDRIVE // 虹オーブ大昇格＆書き換え復活搭載 // 長押しチャージで単発も10連も限界突破 // FEVER TIME 継続中テンションMAX //
          </div>
        </div>
      )}

      <main className="workspace">
        <section className="stage" aria-label="ガチャ召喚ステージ">
          <ParticleCanvas
            burstKey={particleBurst.key}
            isSsr={particleBurst.isSsr}
            level={settings.level}
            safeMode={settings.safeMode}
          />

          <div className="hud-bar">
            <div className="hud-box">
              <span className="hud-label">PULLS</span>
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

          {phase === 'TEN_PULL_GRID' ? (
            <TenPullGrid
              slots={tenSlots}
              promotingSlotIndex={promotingSlotIndex}
              canPullAgain={canPull}
              onRevealSlot={handleRevealSlot}
              onRevealAll={handleRevealAllSlots}
              onPullTenAgain={() => launchSummon('ten', 0)}
              onClose={() => {
                setTenSlots([]);
                setPhase('IDLE');
              }}
            />
          ) : (
            <GachaPortal
              activeItems={activeItems}
              phase={phase}
              chargeLevel={chargeLevel}
              chargeRank={chargeRank}
              currentOrb={currentOrb}
              fakeItem={fakeItem}
              senbareGlow={senbareVisible}
              feverActive={feverRemaining > 0}
              safeMode={settings.safeMode}
              excludedCount={excludedCount}
              onRestoreExcluded={handleRestoreExcluded}
            />
          )}

          <div className="stage-actions">
            <div className="spin-row">
              <button
                type="button"
                className={`spin-btn ${
                  phase === 'CHARGING' && chargingMode === 'single'
                    ? `charging rank-${chargeRank}`
                    : ''
                }`}
                disabled={!canPull || isAnimatingPhase}
                aria-busy={isAnimatingPhase}
                onPointerDown={() => beginCharge('single')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (phase === 'IDLE' || phase === 'TEN_PULL_GRID') && canPull) {
                    e.preventDefault();
                    launchSummon('single', 0);
                  }
                }}
              >
                <div
                  className="spin-charge-fill"
                  style={{
                    width:
                      phase === 'CHARGING' && chargingMode === 'single' ? `${chargeLevel}%` : '0%',
                    background: chargeStyle.bg,
                  }}
                />
                <span className="spin-main-text">
                  {phase === 'CHARGING' && chargingMode === 'single'
                    ? chargeLevel >= 92
                      ? 'RAINBOW MAX!!'
                      : `CHARGE ${chargeLevel}%`
                    : '1回召喚'}
                </span>
                <span className="spin-sub-text">
                  {phase === 'CHARGING' && chargingMode === 'single'
                    ? chargeStyle.label
                    : '単発 / 長押しチャージ'}
                </span>
              </button>

              <button
                type="button"
                className={`spin-btn ten-btn ${
                  phase === 'CHARGING' && chargingMode === 'ten'
                    ? `charging rank-${chargeRank}`
                    : ''
                }`}
                disabled={!canPull || isAnimatingPhase}
                aria-busy={isAnimatingPhase}
                onPointerDown={() => beginCharge('ten')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (phase === 'IDLE' || phase === 'TEN_PULL_GRID') && canPull) {
                    e.preventDefault();
                    launchSummon('ten', 0);
                  }
                }}
              >
                <div
                  className="spin-charge-fill"
                  style={{
                    width:
                      phase === 'CHARGING' && chargingMode === 'ten' ? `${chargeLevel}%` : '0%',
                    background: chargeStyle.bg,
                  }}
                />
                <span className="spin-main-text">
                  {phase === 'CHARGING' && chargingMode === 'ten'
                    ? chargeLevel >= 92
                      ? 'RAINBOW MAX!!'
                      : `CHARGE ${chargeLevel}%`
                    : `${tenPullLabelCount}連召喚`}
                </span>
                <span className="spin-sub-text">
                  {phase === 'CHARGING' && chargingMode === 'ten'
                    ? chargeStyle.label
                    : 'オーブ一斉降臨＆昇格'}
                </span>
              </button>

              {isAnimatingPhase && (
                <button type="button" className="skip-btn" onClick={handleSkip}>
                  <SkipForwardIcon size={16} />
                  <span>スキップ</span>
                </button>
              )}
            </div>

            <div className={`stage-hint ${!canPull ? 'error' : ''}`}>
              {!canPull
                ? '有効項目を2件以上にしてください'
                : 'Space長押しで単発チャージ / 演出中Spaceでスキップ / Mでミュート'}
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

      {activeSingleResult && phase === 'RESULT' && (
        <ResultModal
          winner={activeSingleResult.winner}
          effectRank={activeSingleResult.plan.effectRank}
          combo={combo}
          feverGauge={feverGauge}
          canSpinAgain={canPull}
          canExcludeWinner={
            Boolean(items.find((i) => i.id === activeSingleResult.winner.id && i.enabled))
          }
          onPullSingleAgain={() => launchSummon('single', 0)}
          onPullTenAgain={() => launchSummon('ten', 0)}
          onExcludeAndClose={() => {
            handleExcludeById(activeSingleResult.winner.id);
            setActiveSingleResult(null);
            setPhase('IDLE');
          }}
          onClose={() => {
            setActiveSingleResult(null);
            setPhase('IDLE');
          }}
        />
      )}
    </div>
  );
};

export default App;
