/**
 * Procedural Web Audio tactical sound synthesizer with per-channel throttling,
 * shared white-noise buffer, reusable voice helpers, and clean AudioContext disposal.
 */
export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastShotTime = new Map<string, number>();

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public dispose(): void {
    this.lastShotTime.clear();
    this.noiseBuffer = null;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private canPlay(key: string, minIntervalMs: number): boolean {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    const now = performance.now();
    const prev = this.lastShotTime.get(key) ?? 0;
    if (now - prev < minIntervalMs) return false;
    this.lastShotTime.set(key, now);
    return true;
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    duration: number,
    delay = 0,
    filterLowpassHz?: number
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(10, endFreq), t + duration);
    }
    gain.gain.setValueAtTime(peakGain, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    if (filterLowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterLowpassHz, t);
      osc.connect(filter).connect(gain).connect(ctx.destination);
    } else {
      osc.connect(gain).connect(ctx.destination);
    }
    osc.start(t);
    osc.stop(t + duration + 0.015);
  }

  private playNoise(
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    duration: number,
    q = 1
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peakGain, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.015);
  }

  public playVulcan(): void {
    if (!this.canPlay('vulcan', 65)) return;
    const jitter = 0.92 + Math.random() * 0.16;
    this.playTone('sawtooth', 190 * jitter, 52, 0.08, 0.058);
    this.playNoise('bandpass', 1600 * jitter, 1600 * jitter, 0.075, 0.045, 1.4);
  }

  public playHowitzer(): void {
    if (!this.canPlay('howitzer', 180)) return;
    const jitter = 0.94 + Math.random() * 0.12;
    this.playTone('triangle', 130 * jitter, 32, 0.22, 0.25);
    this.playNoise('lowpass', 700, 140, 0.16, 0.23);
  }

  public playRailgun(): void {
    if (!this.canPlay('railgun', 180)) return;
    const jitter = 0.96 + Math.random() * 0.08;
    this.playTone('sawtooth', 1250 * jitter, 110, 0.14, 0.23);
    this.playTone('sine', 160, 42, 0.18, 0.2);
  }

  public playCryo(): void {
    if (!this.canPlay('cryo', 180)) return;
    this.playTone('sine', 780, 340, 0.08, 0.21);
  }

  public playExplosion(heavy = false): void {
    if (!this.canPlay(heavy ? 'heavyExp' : 'exp', heavy ? 110 : 90)) return;
    const dur = heavy ? 0.5 : 0.29;
    this.playNoise('lowpass', heavy ? 520 : 880, 65, heavy ? 0.28 : 0.16, dur);
    this.playTone('sine', heavy ? 95 : 120, 24, heavy ? 0.26 : 0.14, dur);
  }

  public playBuild(): void {
    if (!this.canPlay('build', 80)) return;
    this.playTone('triangle', 220, 286, 0.12, 0.085, 0);
    this.playTone('triangle', 330, 429, 0.12, 0.085, 0.075);
  }

  public playUpgrade(): void {
    if (!this.canPlay('upgrade', 90)) return;
    this.playTone('triangle', 330, 330, 0.11, 0.13, 0);
    this.playTone('triangle', 440, 440, 0.11, 0.13, 0.06);
    this.playTone('triangle', 587, 587, 0.11, 0.14, 0.12);
  }

  public playSell(): void {
    if (!this.canPlay('sell', 90)) return;
    this.playTone('sine', 440, 240, 0.1, 0.12);
  }

  public playWaveStart(): void {
    if (!this.canPlay('wave', 400) || !this.ctx) return;
    const now = this.ctx.currentTime;
    for (const freq of [146.8, 220]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(520, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(filter).connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.74);
    }
  }

  public playBaseHit(): void {
    if (!this.canPlay('baseHit', 180)) return;
    this.playTone('sawtooth', 175, 98, 0.16, 0.26);
  }

  public playVictory(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const notes = [392, 493.88, 587.33, 783.99];
    for (let i = 0; i < notes.length; i++) {
      this.playTone('triangle', notes[i], notes[i], 0.14, 0.39, i * 0.11);
    }
  }

  public playDefeat(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const notes = [293.66, 261.63, 220, 174.61];
    for (let i = 0; i < notes.length; i++) {
      this.playTone('sawtooth', notes[i], notes[i], 0.11, 0.41, i * 0.16, 480);
    }
  }
}
