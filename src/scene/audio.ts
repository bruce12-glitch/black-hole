import type { GravitySample, RcsThrusterState } from '../sim/physics';

export class SpaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private rcsGain: GainNode | null = null;
  private tidalGain: GainNode | null = null;
  private tidalOsc: OscillatorNode | null = null;
  private ringTickCooldown = 0;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.32, this.ctx.currentTime, 0.08);
    }
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.32;
      master.connect(ctx.destination);
      this.masterGain = master;

      // 1. Main ion drive smooth sub-bass oscillator
      const engOsc = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engOsc.frequency.value = 54;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 180;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.02;
      engOsc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      engOsc.start();
      this.engineOsc = engOsc;
      this.engineGain = engGain;

      // 2. Cold-gas RCS thruster filtered white noise
      const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < out.length; i++) {
        out[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const rcsFilter = ctx.createBiquadFilter();
      rcsFilter.type = 'bandpass';
      rcsFilter.frequency.value = 1650;
      rcsFilter.Q.value = 1.4;

      const rcsGain = ctx.createGain();
      rcsGain.gain.value = 0;
      noiseSrc.connect(rcsFilter);
      rcsFilter.connect(rcsGain);
      rcsGain.connect(master);
      noiseSrc.start();
      this.rcsGain = rcsGain;

      // 3. Black hole gravitational tidal sub-resonance
      const tidalOsc = ctx.createOscillator();
      tidalOsc.type = 'triangle';
      tidalOsc.frequency.value = 34;
      const tidalFilter = ctx.createBiquadFilter();
      tidalFilter.type = 'lowpass';
      tidalFilter.frequency.value = 95;
      const tidalGain = ctx.createGain();
      tidalGain.gain.value = 0;
      tidalOsc.connect(tidalFilter);
      tidalFilter.connect(tidalGain);
      tidalGain.connect(master);
      tidalOsc.start();
      this.tidalOsc = tidalOsc;
      this.tidalGain = tidalGain;
    } catch {
      // Headless or restricted audio contexts fail cleanly without disrupting flight
    }
  }

  public update(rcs: RcsThrusterState, gravity: GravitySample, dt: number, paused: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.rcsGain || !this.tidalGain || !this.tidalOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    if (paused || this.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.rcsGain.gain.setTargetAtTime(0, now, 0.06);
      this.tidalGain.gain.setTargetAtTime(0, now, 0.1);
      return;
    }

    const targetEngGain = 0.02 + rcs.mainThrottle * 0.14 + rcs.boostFlame * 0.14;
    const targetEngFreq = 50 + rcs.mainThrottle * 36 + rcs.boostFlame * 48;
    this.engineGain.gain.setTargetAtTime(targetEngGain, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(targetEngFreq, now, 0.08);

    const targetRcsGain = rcs.anyRcsActive ? 0.16 : 0;
    this.rcsGain.gain.setTargetAtTime(targetRcsGain, now, 0.04);

    const targetTidalGain = gravity.tidalPull * 0.28 + gravity.redShift * 0.22;
    const targetTidalFreq = 32 + gravity.tidalPull * 24;
    this.tidalGain.gain.setTargetAtTime(targetTidalGain, now, 0.12);
    this.tidalOsc.frequency.setTargetAtTime(targetTidalFreq, now, 0.12);

    // Subtle ice crystal micro-impact ticks inside gas giant rings
    this.ringTickCooldown = Math.max(0, this.ringTickCooldown - dt);
    if (gravity.insideGasGiantRings && this.ringTickCooldown <= 0) {
      this.ringTickCooldown = 0.12 + Math.random() * 0.25;
      this.triggerMicroPing(1400 + Math.random() * 1800, 0.04 * gravity.ringDensity);
    }
  }

  public playWarpRecovery(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.85);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  private triggerMicroPing(freq: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
