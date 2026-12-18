import type { ChargeRank, CutinTier, OrbTier } from '../types/roulette';

class DopagakiAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.6;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.applyGain();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyGain(): void {
    if (!this.masterGain || !this.ctx) return;
    const gain = this.muted ? 0 : Math.max(0, Math.min(1, this.volume));
    this.masterGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015);
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyGain();
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.2,
    delay = 0,
    endFreq?: number
  ): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(duration: number, gainPeak = 0.14, delay = 0, filterFreq = 2200): void {
    if (this.muted || this.volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playUiClick(): void {
    this.playTone(640, 0.045, 'triangle', 0.12, 0, 920);
  }

  public playItemAdd(): void {
    this.playTone(523.25, 0.07, 'sine', 0.14, 0, 659.25);
    this.playTone(783.99, 0.09, 'triangle', 0.13, 0.045);
  }

  public playChargeTick(chargeLevel: number): void {
    const baseFreq = 240 + chargeLevel * 7.8;
    this.playTone(baseFreq, 0.06, 'sawtooth', 0.08, 0, baseFreq * 1.15);
  }

  public playChargeRankUp(rank: ChargeRank): void {
    const rankFreqs: Record<ChargeRank, number[]> = {
      blue: [440, 554],
      green: [523, 659],
      red: [659, 880],
      gold: [784, 1046, 1318],
      rainbow: [880, 1174, 1568, 2093],
    };
    rankFreqs[rank].forEach((f, idx) => {
      this.playTone(f, 0.14, 'triangle', 0.15, idx * 0.045);
    });
  }

  public playSummonLaunch(): void {
    // 召喚ポータル起動ライザー
    this.playTone(180, 0.42, 'sawtooth', 0.13, 0, 960);
    this.playTone(360, 0.36, 'triangle', 0.12, 0.08, 1440);
    this.playNoiseBurst(0.24, 0.1, 0.05, 1600);
  }

  public playOrbImpact(tier: OrbTier): void {
    // 光球オーブ着弾インパクト
    this.playTone(120, 0.24, 'sine', 0.28, 0, 38);
    this.playNoiseBurst(0.16, 0.18, 0, 1200);
    if (tier === 'rainbow') {
      [784, 1046, 1318, 1568].forEach((f, i) => {
        this.playTone(f, 0.3, 'triangle', 0.16, 0.04 + i * 0.04);
      });
    } else if (tier === 'gold') {
      this.playTone(659, 0.22, 'triangle', 0.16, 0.03, 988);
    } else {
      this.playTone(440, 0.18, 'sine', 0.14, 0.03, 554);
    }
  }

  public playOrbPromote(): void {
    // バキッ！雷撃＋虹昇格
    this.playNoiseBurst(0.22, 0.25, 0, 4200);
    this.playTone(220, 0.18, 'sawtooth', 0.2, 0.02, 1680);
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093].forEach((f, i) => {
      this.playTone(f, 0.34, 'triangle', 0.17, 0.12 + i * 0.045);
    });
  }

  public playTenPullShower(count: number): void {
    const n = Math.min(10, Math.max(1, count));
    for (let i = 0; i < n; i += 1) {
      const f = 520 + i * 75;
      this.playTone(f, 0.11, 'triangle', 0.11, i * 0.055, f * 1.3);
    }
  }

  public playCardFlip(isSsr: boolean): void {
    this.playNoiseBurst(0.07, 0.1, 0, 3200);
    if (isSsr) {
      this.playWinSsr();
    } else {
      this.playTone(587, 0.12, 'triangle', 0.14, 0, 880);
    }
  }

  public playSenbare(): void {
    this.playTone(1318, 0.09, 'sine', 0.24, 0, 2637);
    this.playTone(1975, 0.22, 'triangle', 0.22, 0.07, 3136);
    this.playTone(2637, 0.26, 'sine', 0.18, 0.13, 3520);
  }

  public playPuchun(): void {
    this.playTone(480, 0.22, 'sawtooth', 0.24, 0, 36);
    this.playNoiseBurst(0.12, 0.18, 0.02);
  }

  public playPuchunReveal(): void {
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, idx) => {
      this.playTone(freq, 0.55, 'triangle', 0.16, idx * 0.045);
    });
  }

  public playCutin(tier: CutinTier): void {
    if (tier === 'none') return;
    if (tier === 'rainbow') {
      [587, 740, 880, 1175, 1480].forEach((f, i) => {
        this.playTone(f, 0.28, 'triangle', 0.17, i * 0.035);
      });
      return;
    }
    const base = tier === 'gold' ? 784 : tier === 'red' ? 659 : tier === 'green' ? 523 : 440;
    this.playTone(base, 0.12, 'sawtooth', 0.15, 0, base * 1.45);
    this.playTone(base * 1.5, 0.22, 'triangle', 0.16, 0.08);
  }

  public playRevival(): void {
    this.playNoiseBurst(0.2, 0.24, 0, 3400);
    this.playTone(320, 0.36, 'sawtooth', 0.2, 0.04, 1320);
    this.playTone(640, 0.36, 'triangle', 0.18, 0.16, 1760);
  }

  public playWinNormal(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.22, 'triangle', 0.17, idx * 0.075);
    });
    this.playNoiseBurst(0.14, 0.11, 0.16);
  }

  public playWinSsr(): void {
    const arp = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
    arp.forEach((f, idx) => {
      this.playTone(f, 0.32, 'triangle', 0.18, idx * 0.055);
      this.playTone(f * 0.5, 0.35, 'sawtooth', 0.07, idx * 0.055);
    });
    this.playNoiseBurst(0.28, 0.18, 0.1);
    this.playNoiseBurst(0.32, 0.15, 0.34);
  }
}

export const audioEngine = new DopagakiAudioEngine();
